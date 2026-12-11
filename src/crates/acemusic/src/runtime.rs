//! Prepare an application-owned Python environment using uv, shared by both clients.
//!
//! Setup never starts models. Environments are keyed by the bundled source revision:
//! an upgrade cannot replace packages underneath a running inference process.
use anyhow::{Context, Result, bail};
use flate2::read::GzDecoder;
use fs2::FileExt;
use std::{
    env, fs,
    io::{BufRead, BufReader},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::mpsc,
    thread,
    time::Duration,
};

const ARCHIVE: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/runtime.tar.gz"));
const REVISION: &str = env!("ACEMUSIC_RUNTIME_REVISION");
// Setup installs with `uv sync --frozen`. A uv older than the one that wrote uv.lock reads
// its format revision as stale and stops every installation: uv 0.12.22 and later write
// revision 5, which uv.lock has. CI checks uv.lock with this version (desktop.yml, `lock`).
const UV_VERSION: &str = "0.13.12";

/// Installation location shared by the GUI and terminal, independent of cwd/Conda.
pub fn root() -> PathBuf {
    if let Some(path) = env::var_os("ACEMUSIC_RUNTIME_DIR") {
        return std::path::absolute(&path).unwrap_or_else(|_| PathBuf::from(path));
    }
    let home = env::var_os("HOME")
        .or_else(|| env::var_os("USERPROFILE"))
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    let data = if cfg!(windows) {
        env::var_os("LOCALAPPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(|| home.join("AppData/Local"))
    } else if cfg!(target_os = "macos") {
        home.join("Library/Application Support")
    } else {
        env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| home.join(".local/share"))
    };
    data.join("acemusic/runtime")
}

fn environment(root: &Path) -> PathBuf {
    root.join(REVISION).join("venv")
}

/// The interpreter of a virtual environment or a conda environment.
///
/// A venv keeps its interpreter in `bin/` or `Scripts/`. Conda puts the base interpreter at
/// the root of the environment on Windows and in `bin/` elsewhere; it does not use
/// `Scripts/python.exe` for the one it activates, so the layout has to be probed rather
/// than assumed.
pub fn environment_python(environment: &Path) -> Option<PathBuf> {
    let candidates = if cfg!(windows) {
        ["Scripts/python.exe", "python.exe"]
    } else {
        ["bin/python", "python"]
    };
    candidates
        .iter()
        .map(|relative| environment.join(relative))
        .find(|python| python.is_file())
}

fn interpreter(environment: &Path) -> PathBuf {
    environment.join(if cfg!(windows) {
        "Scripts/python.exe"
    } else {
        "bin/python"
    })
}

fn ready_at(root: &Path) -> Option<PathBuf> {
    let python = interpreter(&environment(root));
    let marker = root.join(REVISION).join("ready");
    (python.is_file() && fs::read_to_string(marker).ok().as_deref() == Some(REVISION))
        .then_some(python)
}

pub fn ready_python() -> Option<PathBuf> {
    ready_at(&root())
}

/// The interpreter the user already activated or keeps beside the checkout.
///
/// A checkout runs its own code, so its own environment comes before a managed runtime that
/// holds an installed snapshot of that code - and before uv is asked to build one. Installers
/// disagree on the variable they set (`VIRTUAL_ENV` for venv and uv, `CONDA_PREFIX` for
/// conda, which sets neither of the others), so all of them are read. Without this a conda
/// session looked like "no environment at all" and every command started a full uv download.
pub fn checkout_python() -> Option<PathBuf> {
    let cwd = env::current_dir().ok()?;
    let checkout = cwd.ancestors().find(|p| p.join("acemusic").is_dir())?;
    for variable in ["VIRTUAL_ENV", "CONDA_PREFIX"] {
        if let Some(prefix) = env::var_os(variable)
            && let Some(python) = environment_python(Path::new(&prefix))
        {
            return Some(python);
        }
    }
    environment_python(&checkout.join(".venv"))
}

/// Keep explicit developer interpreter choices and source checkouts. Native
/// installations take precedence over an unrelated activated environment once their
/// managed runtime is ready.
pub fn prepare_for_launch(progress: impl FnMut(&str)) -> Result<Option<PathBuf>> {
    if env::var_os("ACEMUSIC_PYTHON").is_some() || checkout_python().is_some() {
        return Ok(None);
    }
    if let Some(python) = ready_python() {
        return Ok(Some(python));
    }
    // Earlier wheels installed the native program beside Python. Keep those
    // working environments usable, including a symlink to the installed CLI.
    if env::current_exe()
        .ok()
        .and_then(|p| p.canonicalize().ok())
        .is_some_and(|exe| {
            exe.parent().is_some_and(|directory| {
                directory
                    .join(if cfg!(windows) {
                        "python.exe"
                    } else {
                        "python"
                    })
                    .is_file()
            })
        })
    {
        return Ok(None);
    }
    ensure(progress).map(Some)
}

/// Do not inherit Python import overrides from a caller's shell or notebook.
pub fn isolate(command: &mut Command) {
    for key in ["PYTHONHOME", "PYTHONPATH", "VIRTUAL_ENV", "CONDA_PREFIX"] {
        command.env_remove(key);
    }
    command.env("PYTHONNOUSERSITE", "1").env("PYTHONUTF8", "1");
}

/// Child console windows are not useful inside a desktop setup screen on Windows.
pub fn quiet_console(command: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }
    #[cfg(not(windows))]
    let _ = command;
}

/// Stream both pipes while the child runs, so dependency downloads cannot deadlock
/// behind a full stderr buffer and the desktop can show the same output as the CLI.
pub fn run(command: &mut Command, progress: &mut impl FnMut(&str)) -> Result<()> {
    quiet_console(command);
    let mut child = command
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .context("Could not start the requested program")?;
    let (sender, receiver) = mpsc::channel();
    let readers: Vec<Box<dyn std::io::Read + Send>> = vec![
        Box::new(child.stdout.take().context("Missing setup stdout")?),
        Box::new(child.stderr.take().context("Missing setup stderr")?),
    ];
    for reader in readers {
        let sender = sender.clone();
        thread::spawn(move || {
            for line in BufReader::new(reader).lines() {
                match line {
                    Ok(line) => {
                        let _ = sender.send(line);
                    }
                    Err(_) => break,
                }
            }
        });
    }
    drop(sender);
    for line in receiver {
        progress(&line);
    }
    let status = child.wait()?;
    if !status.success() {
        bail!(
            "Command failed ({status}). See the output above; retry after fixing the reported error."
        );
    }
    Ok(())
}

fn uv_compatible(program: &Path) -> bool {
    let mut command = Command::new(program);
    quiet_console(&mut command);
    let Ok(output) = command.arg("--version").output() else {
        return false;
    };
    if !output.status.success() {
        return false;
    }
    let text = String::from_utf8_lossy(&output.stdout);
    let Some(version) = text
        .strip_prefix("uv ")
        .and_then(|s| s.split_whitespace().next())
    else {
        return false;
    };
    at_least(version, UV_VERSION)
}

/// Whether a uv version ("0.13.12") is the minimum one or newer.
fn at_least(version: &str, minimum: &str) -> bool {
    let parts = |text: &str| -> Vec<u32> {
        text.split('.')
            .take(3)
            .filter_map(|s| s.parse().ok())
            .collect()
    };
    let (version, minimum) = (parts(version), parts(minimum));
    version.len() == 3 && version >= minimum
}

fn find_uv(root: &Path, progress: &mut impl FnMut(&str)) -> Result<PathBuf> {
    let name = if cfg!(windows) { "uv.exe" } else { "uv" };
    if let Some(path) = env::var_os("ACEMUSIC_UV") {
        let path = PathBuf::from(path);
        if !uv_compatible(&path) {
            bail!("ACEMUSIC_UV must point to uv {UV_VERSION} or newer");
        }
        return Ok(path);
    }
    let mut candidates: Vec<PathBuf> = env::var_os("PATH")
        .map(|paths| env::split_paths(&paths).map(|p| p.join(name)).collect())
        .unwrap_or_default();
    // A GUI launched by Finder does not normally inherit the user's terminal PATH.
    if let Some(home) = env::var_os("HOME").or_else(|| env::var_os("USERPROFILE")) {
        candidates.push(PathBuf::from(home).join(".local/bin").join(name));
    }
    let private = root.join("tools").join(name);
    candidates.push(private.clone());
    for candidate in candidates {
        if uv_compatible(&candidate) {
            progress(&format!("Using uv: {}", candidate.display()));
            return Ok(candidate);
        }
    }
    progress("Installing uv for ACE Music (shell configuration stays unchanged)…");
    let extension = if cfg!(windows) { "ps1" } else { "sh" };
    let url = format!("https://astral.sh/uv/{UV_VERSION}/install.{extension}");
    let script = ureq::get(&url)
        .call()
        .context("Could not download the official uv installer")?
        .body_mut()
        .read_to_string()?;
    let installer = root.join(format!("install-uv.{extension}"));
    fs::write(&installer, script)?;
    let mut command = if cfg!(windows) {
        let mut command = Command::new("powershell.exe");
        command.args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
        ]);
        command
    } else {
        Command::new("sh")
    };
    command
        .arg(&installer)
        .env("UV_UNMANAGED_INSTALL", root.join("tools"));
    run(&mut command, progress)?;
    fs::remove_file(installer)?;
    if !uv_compatible(&private) {
        bail!("uv installation did not produce a usable executable");
    }
    Ok(private)
}

fn extras(os: &str, arch: &str) -> Result<Vec<&'static str>> {
    match (os, arch) {
        ("macos", "aarch64") => Ok(vec!["mlx"]),
        ("windows", "x86_64") => Ok(vec!["vllm"]),
        ("linux", "x86_64") => Ok(vec!["pytorch", "vllm"]),
        _ => bail!(
            "Automatic setup supports Apple silicon and Windows/Linux x64 with NVIDIA GPUs. For another backend, prepare its environment and set ACEMUSIC_PYTHON."
        ),
    }
}

/// The interpreter the managed environment is created with.
///
/// The Windows and Linux dependency set is the CUDA one, whose Windows vLLM wheel is CPython
/// 3.13 x64 only; that is also the platform limit `pyproject.toml` declares for Windows.
const MANAGED_PYTHON: &str = "3.13";

/// What an AMD GPU means for automatic setup.
///
/// Automatic setup installs the CUDA environment, which no AMD card can use. On Windows there
/// is no vLLM build at all, so the language model runs on the captured-graph runtime
/// (`--lm-backend nanovllm`) with the ROCm build of PyTorch, whose Windows wheels are CPython
/// 3.14 x64 — outside the locked Windows resolution. Neither combination can be prepared by
/// `uv sync --frozen`, so setup stops before downloading several GB and names the two manual
/// steps instead of reporting an environment that cannot start the card.
fn refuse_cuda_for_amd(os: &str, vendor: Option<&str>) -> Result<()> {
    if vendor != Some("amd") {
        return Ok(());
    }
    if os == "windows" {
        bail!(
            "Automatic setup installs the NVIDIA CUDA environment, but this computer's GPU is an AMD \
             Radeon. On Windows the language model runs on the captured-graph runtime \
             (--lm-backend nanovllm) and the DiT and decoder on PyTorch, both from the ROCm build of \
             PyTorch (torch 2.14.0+rocm10.1.0, CPython 3.14 x64), which the locked Windows \
             resolution does not carry. Prepare that environment, then point ACEMUSIC_PYTHON at its \
             interpreter; see the AMD GPU sections of docs/INSTALL.md."
        );
    }
    bail!(
        "Automatic setup installs the NVIDIA CUDA environment, but this computer's GPU is an AMD \
         Radeon. Install the ROCm build of vLLM and the package into your own environment, then \
         point ACEMUSIC_PYTHON at its interpreter; see the AMD GPU sections of docs/INSTALL.md."
    );
}

/// What a Moore Threads GPU means for automatic setup.
///
/// Automatic setup installs the locked NVIDIA CUDA environment, which no MUSA card can use.
/// The MUSA build of PyTorch, vLLM and MATE is published on Moore Threads' own wheel index and
/// does not follow this project's lock, so setup stops before downloading several GB and names
/// the document that has the manual steps.
fn refuse_musa(name: Option<&str>) -> Result<()> {
    let Some(name) = name else {
        return Ok(());
    };
    bail!(
        "Automatic setup installs the NVIDIA CUDA environment, but this computer's GPU is a \
         Moore Threads card ({name}). Its PyTorch, vLLM and MATE packages come from Moore \
         Threads' own wheel index, which this installer does not use. Prepare that environment \
         with pip, then point ACEMUSIC_PYTHON at its interpreter; the steps are in docs/MUSA.md."
    );
}

pub fn ensure(mut progress: impl FnMut(&str)) -> Result<PathBuf> {
    let root = root();
    let extras = extras(env::consts::OS, env::consts::ARCH)?;
    let hardware = crate::hardware::detect();
    refuse_musa(hardware.musa().map(|gpu| gpu.name.as_str()))?;
    refuse_cuda_for_amd(env::consts::OS, hardware.gpu().map(|gpu| gpu.vendor))?;
    // The Windows and Linux environment is the CUDA one: several GB that only an NVIDIA
    // GPU can use. Check before downloading it on an AMD or GPU-less machine.
    if extras.contains(&"vllm") && hardware.gpus.is_empty() {
        let looked = if cfg!(windows) {
            "nvidia-smi did not answer and no AMD adapter is among the display adapters"
        } else {
            "nvidia-smi did not answer and no AMD card is in /sys/class/drm"
        };
        bail!(
            "Automatic setup installs the NVIDIA CUDA environment, but no GPU was found: {looked}. \
             With an AMD GPU the language model runs on the captured-graph runtime \
             (--lm-backend nanovllm) and the audio models on the ROCm build of PyTorch: set \
             ACEMUSIC_PYTHON to the interpreter that has PyTorch, then pass --lm-backend \
             nanovllm. Other devices use the C++ backend from a source checkout."
        );
    }
    fs::create_dir_all(&root)?;
    let lock = fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .write(true)
        .open(root.join("setup.lock"))?;
    // A second GUI or terminal waits for the first setup and then reuses its result.
    let mut announced = false;
    loop {
        match lock.try_lock_exclusive() {
            Ok(()) => break,
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                if !announced {
                    progress("Waiting for the other environment setup to finish…");
                    announced = true;
                }
                thread::sleep(Duration::from_millis(200));
            }
            Err(error) => return Err(error.into()),
        }
    }
    if let Some(python) = ready_at(&root) {
        progress("Python environment is ready; reusing installed dependencies.");
        return Ok(python);
    }
    let directory = root.join(REVISION);
    // An install can finish without its marker being saved (the client was closed, the disk
    // was full). The environment is then complete, so check it before asking uv to sync.
    let existing = interpreter(&environment(&root));
    if existing.is_file() && validate_python(&existing, &directory, &extras).is_ok() {
        fs::write(directory.join("ready"), REVISION)?;
        progress(
            "Existing Python environment verified; restored its ready marker without reinstalling.",
        );
        return Ok(existing);
    }
    let uv = find_uv(&root, &mut progress)?;
    let project = directory.join("project");
    fs::create_dir_all(&project)?;
    tar::Archive::new(GzDecoder::new(ARCHIVE)).unpack(&project)?;
    progress(&format!(
        "Preparing Python {MANAGED_PYTHON} and the inference dependencies…"
    ));
    let mut sync = Command::new(uv);
    isolate(&mut sync);
    sync.current_dir(&project)
        .args([
            "sync",
            "--python",
            MANAGED_PYTHON,
            "--managed-python",
            "--no-dev",
            "--no-editable",
        ])
        .env("UV_PROJECT_ENVIRONMENT", environment(&root))
        .env("UV_PYTHON_INSTALL_DIR", root.join("python"))
        .env("UV_PYTHON_DOWNLOADS", "automatic");
    // Published clients install exactly the dependency set tested with their sources: the
    // packages and the URLs uv.lock names. --frozen takes them as they are. --locked would
    // first resolve again with the user's own uv configuration, and a PyPI mirror set as
    // the default index there (common in China) makes that resolution slow and then fails
    // it, because the lock names pypi.org. CI checks that uv.lock matches pyproject.toml.
    sync.arg("--frozen");
    for extra in &extras {
        sync.args(["--extra", extra]);
    }
    run(&mut sync, &mut progress)?;
    let python = interpreter(&environment(&root));
    validate_python(&python, &directory, &extras)?;
    progress("Python environment verified.");
    // Only successful installs are reusable. A failed/interrupted setup is retried.
    fs::write(directory.join("ready"), REVISION)?;
    progress("Environment ready. Models will load when the service starts.");
    Ok(python)
}

/// Check an environment without loading a model or allocating GPU memory: the executor and
/// its core dependencies import, and the packages of this platform's backends are installed.
fn validate_python(python: &Path, directory: &Path, extras: &[&str]) -> Result<()> {
    let mut packages = Vec::new();
    if extras.contains(&"mlx") {
        packages.extend(["mlx", "mlx_lm", "mlx_dspark"]);
    }
    if extras.contains(&"pytorch") || extras.contains(&"vllm") {
        packages.push("torch");
    }
    if extras.contains(&"vllm") {
        packages.push("vllm");
    }
    let code = format!(
        "import acemusic.engine, numpy, scipy, soundfile, transformers, importlib.util\n\
         missing = [name for name in {packages:?} if importlib.util.find_spec(name) is None]\n\
         assert not missing, 'missing backend packages: ' + ', '.join(missing)"
    );
    let mut check = Command::new(python);
    isolate(&mut check);
    quiet_console(&mut check);
    let output = check
        .current_dir(directory)
        .args(["-I", "-c", &code])
        .output()?;
    if !output.status.success() {
        bail!(
            "Python environment verification failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        );
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_uv_older_than_the_lock_file_needs_is_not_used() {
        // uv.lock is format revision 5, written by uv 0.12.22 and later.
        assert!(at_least(UV_VERSION, "0.12.22"));
        for older in ["0.9.27", "0.12.21", "0.8.13"] {
            assert!(!at_least(older, UV_VERSION), "{older}");
        }
        assert!(at_least(UV_VERSION, UV_VERSION));
        assert!(at_least("0.14.0", UV_VERSION));
        assert!(at_least("1.0.0", UV_VERSION));
        assert!(!at_least("0.13", UV_VERSION));
        let lock = include_str!("../../../../uv.lock");
        assert!(lock.lines().any(|line| line == "revision = 5"));
    }

    #[test]
    fn platform_dependencies_preserve_existing_backend_choices() {
        assert_eq!(extras("macos", "aarch64").unwrap(), ["mlx"]);
        assert_eq!(extras("windows", "x86_64").unwrap(), ["vllm"]);
        assert_eq!(extras("linux", "x86_64").unwrap(), ["pytorch", "vllm"]);
        assert!(extras("macos", "x86_64").is_err());
    }

    #[test]
    fn an_amd_gpu_refuses_the_cuda_environment() {
        // The managed environment is the CUDA one; an AMD card cannot use it, and the locked
        // Windows resolution has no ROCm PyTorch. Setup must say so before downloading, naming
        // the runtime that does work there.
        let windows = refuse_cuda_for_amd("windows", Some("amd"))
            .unwrap_err()
            .to_string();
        assert!(windows.contains("--lm-backend nanovllm"), "{windows}");
        assert!(windows.contains("ACEMUSIC_PYTHON"), "{windows}");
        let linux = refuse_cuda_for_amd("linux", Some("amd"))
            .unwrap_err()
            .to_string();
        assert!(linux.contains("ROCm"), "{linux}");
        // NVIDIA, Apple silicon and an unknown vendor keep the automatic setup.
        for vendor in [Some("nvidia"), Some("apple"), Some("intel"), None] {
            assert!(refuse_cuda_for_amd("windows", vendor).is_ok());
            assert!(refuse_cuda_for_amd("linux", vendor).is_ok());
        }
    }

    #[test]
    fn a_musa_gpu_refuses_the_cuda_environment() {
        // The MUSA wheels come from Moore Threads' own index and do not follow this project's
        // lock, so setup must stop before downloading the CUDA environment and name the
        // document with the manual steps.
        let message = refuse_musa(Some("MTT S5000")).unwrap_err().to_string();
        assert!(message.contains("MTT S5000"), "{message}");
        assert!(message.contains("ACEMUSIC_PYTHON"), "{message}");
        assert!(message.contains("docs/MUSA.md"), "{message}");
        // Every other machine keeps the automatic setup.
        assert!(refuse_musa(None).is_ok());
    }

    #[test]
    fn the_managed_interpreter_matches_the_locked_windows_resolution() {
        // `[tool.uv] environments` in pyproject.toml limits the Windows resolution to 3.13; a
        // different value here would leave `uv sync --frozen` no Windows packages to install.
        assert_eq!(MANAGED_PYTHON, "3.13");
    }

    #[test]
    fn readiness_requires_both_verified_marker_and_interpreter() {
        let root = env::temp_dir().join(format!("acemusic-runtime-{}", uuid::Uuid::new_v4()));
        let python = interpreter(&environment(&root));
        fs::create_dir_all(python.parent().unwrap()).unwrap();
        fs::write(&python, b"fixture").unwrap();
        assert!(ready_at(&root).is_none());
        fs::write(root.join(REVISION).join("ready"), "old revision").unwrap();
        assert!(ready_at(&root).is_none());
        fs::write(root.join(REVISION).join("ready"), REVISION).unwrap();
        assert_eq!(ready_at(&root), Some(python.clone()));
        fs::remove_file(python).unwrap();
        assert!(ready_at(&root).is_none());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn bundled_project_is_python_only_and_contains_web_and_engine() {
        let mut archive = tar::Archive::new(GzDecoder::new(ARCHIVE));
        let mut names = Vec::new();
        for entry in archive.entries().unwrap() {
            let mut entry = entry.unwrap();
            let name = entry.path().unwrap().to_string_lossy().into_owned();
            if name == "pyproject.toml" {
                let mut text = String::new();
                std::io::Read::read_to_string(&mut entry, &mut text).unwrap();
                assert!(!text.contains("setuptools-rust"));
            }
            assert!(!name.contains("__pycache__") && !name.ends_with(".safetensors"));
            names.push(name);
        }
        assert!(names.iter().any(|n| n == "acemusic/engine.py"));
        assert!(names.iter().any(|n| n == "acemusic/data/examples.json"));
        // The page is compiled into this program; the Python environment does not need it.
        assert!(!names.iter().any(|n| n.starts_with("web/")));
    }
}
