//! Pictures drawn on this computer with stable-diffusion.cpp: the pinned engine and models,
//! how they are installed, and the command that draws one picture.
//!
//! `assets/pictures.json` pins the engine release and every model file by size and SHA-256.
//! The engine goes into a private folder of this program and the weights into `sd.cpp/` in
//! the models folder. A request only names a model of the catalog, never a path or a program.
use crate::fetch::{self, Cancelled, Hub, Progress, RemoteFile, Source};
use anyhow::{Context, Result, anyhow, bail, ensure};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    env, fs,
    io::{self, Read, Write},
    path::{Path, PathBuf},
    process::Command,
    sync::{
        LazyLock,
        atomic::{AtomicBool, Ordering},
    },
};

mod scenes;
pub use scenes::{STYLES, Scene, along, compose, style_for, suggest};

/// A program to use instead of the pinned engine, for a computer it has no build for.
/// Read from the environment the service was started with.
pub const ENGINE_VARIABLE: &str = "ACEMUSIC_SD_CLI";
const EXECUTABLE: &str = if cfg!(windows) {
    "sd-cli.exe"
} else {
    "sd-cli"
};
const GIB: f64 = (1u64 << 30) as f64;

#[derive(Deserialize)]
pub struct Catalog {
    pub pin: String,
    engine: BTreeMap<String, Archive>,
    pub models: BTreeMap<String, Model>,
}

#[derive(Deserialize)]
struct Archive {
    url: String,
    size: u64,
    sha256: String,
    /// The oldest macOS the published build starts on.
    macos: Option<u32>,
}

#[derive(Deserialize)]
pub struct Model {
    pub name: String,
    pub license: String,
    pub page: String,
    pub steps: u32,
    #[serde(default)]
    pub recommended: bool,
    /// A licence condition the page has to say before the download.
    pub terms: Option<String>,
    /// False for a model that draws blank pictures with Metal's tensor operations.
    #[serde(default = "yes")]
    metal_tensor: bool,
    files: BTreeMap<String, Weight>,
}

#[derive(Deserialize)]
struct Weight {
    repository: String,
    revision: String,
    file: String,
    size: u64,
    sha256: String,
}

fn yes() -> bool {
    true
}

static CATALOG: LazyLock<Catalog> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../assets/pictures.json")).expect("the pinned catalog")
});

pub fn catalog() -> &'static Catalog {
    &CATALOG
}

pub fn model(id: &str) -> Result<&'static Model> {
    CATALOG
        .models
        .get(id)
        .with_context(|| format!("Unknown picture model: {id}"))
}

pub fn recommended() -> &'static str {
    CATALOG
        .models
        .iter()
        .find(|(_, model)| model.recommended)
        .map(|(id, _)| id.as_str())
        .expect("one model is recommended")
}

impl Weight {
    fn remote(&self) -> RemoteFile {
        RemoteFile {
            path: self.file.clone(),
            size: self.size,
            sha256: Some(self.sha256.clone()),
            git_oid: None,
        }
    }
}

pub fn weights_folder(models: &Path) -> PathBuf {
    models.join("sd.cpp")
}

impl Model {
    pub fn size(&self) -> u64 {
        self.files.values().map(|file| file.size).sum()
    }

    /// Bytes still to fetch. Two models can share a text encoder, which is kept once.
    pub fn remaining(&self, models: &Path) -> u64 {
        let files: Vec<_> = self.files.values().map(Weight::remote).collect();
        fetch::preview_bytes(&weights_folder(models), &files)
    }

    pub fn present(&self, models: &Path) -> bool {
        self.remaining(models) == 0
    }

    fn install(
        &'static self,
        models: &Path,
        cancel: &AtomicBool,
        progress: &mut dyn FnMut(&Progress),
    ) -> Result<()> {
        let total = self.size();
        let mut before = 0;
        for weight in self.files.values() {
            let mut hub = Hub::new(Source::HuggingFace, None);
            hub.repository = weight.repository.clone();
            // The revision carries the remote subfolder; only the file name is kept here.
            hub.revision = &weight.revision;
            fetch::download(
                &hub,
                &[weight.remote()],
                &weights_folder(models),
                cancel,
                &mut |step| {
                    let mut all = step.clone();
                    all.bytes = total;
                    all.bytes_done = before + step.bytes_done.min(weight.size);
                    progress(&all);
                },
            )?;
            before += weight.size;
        }
        Ok(())
    }
}

fn engine_root() -> PathBuf {
    env::var_os("HOME")
        .or_else(|| env::var_os("USERPROFILE"))
        .map(PathBuf::from)
        .unwrap_or_default()
        .join(".local/share/acemusic/sdcpp")
}

fn chosen_engine() -> Option<PathBuf> {
    env::var_os(ENGINE_VARIABLE)
        .filter(|value| !value.is_empty())
        .map(PathBuf::from)
}

/// The engine to draw with, when there is one.
pub fn engine() -> Option<PathBuf> {
    chosen_engine()
        .or_else(|| Some(engine_root().join(&CATALOG.pin).join(EXECUTABLE)))
        .filter(|path| path.is_file())
}

#[cfg(target_os = "macos")]
fn macos_major() -> Option<u32> {
    static FOUND: std::sync::OnceLock<Option<u32>> = std::sync::OnceLock::new();
    *FOUND.get_or_init(|| {
        let output = Command::new("/usr/bin/sw_vers")
            .arg("-productVersion")
            .output()
            .ok()?;
        String::from_utf8(output.stdout)
            .ok()?
            .split('.')
            .next()?
            .trim()
            .parse()
            .ok()
    })
}

#[cfg(not(target_os = "macos"))]
fn macos_major() -> Option<u32> {
    None
}

fn archive() -> Result<&'static Archive> {
    let platform = format!("{}-{}", env::consts::OS, env::consts::ARCH);
    let archive = CATALOG.engine.get(&platform).with_context(|| {
        format!("There is no picture engine for this computer ({platform}). Set ACEMUSIC_SD_CLI to your own sd-cli")
    })?;
    if let (Some(needed), Some(found)) = (archive.macos, macos_major()) {
        ensure!(
            found >= needed,
            "Drawing pictures needs macOS {needed} or later. Set ACEMUSIC_SD_CLI to your own sd-cli"
        );
    }
    Ok(archive)
}

/// Why this computer cannot draw pictures, or `None` when it can.
pub fn unsupported() -> Option<String> {
    if engine().is_some() {
        return None;
    }
    archive().err().map(|error| error.to_string())
}

/// The macOS version the engine needs, when this Mac has an older one.
pub fn needs_macos() -> Option<u32> {
    let needed = CATALOG
        .engine
        .get(&format!("{}-{}", env::consts::OS, env::consts::ARCH))?
        .macos?;
    (engine().is_none() && macos_major()? < needed).then_some(needed)
}

/// The catalog's models that are complete in this folder.
pub fn installed(models: &Path) -> Vec<&'static str> {
    CATALOG
        .models
        .iter()
        .filter(|(_, model)| model.present(models))
        .map(|(id, _)| id.as_str())
        .collect()
}

/// What Setup offers and shows before a download: the engine and every model.
pub fn cards() -> serde_json::Value {
    let models: serde_json::Map<_, _> = CATALOG
        .models
        .iter()
        .map(|(id, model)| {
            let card = serde_json::json!({
                "name": model.name, "license": model.license, "page": model.page,
                "terms": model.terms, "recommended": model.recommended, "size": model.size(),
            });
            (id.clone(), card)
        })
        .collect();
    serde_json::json!({
        "pin": CATALOG.pin, "supported": unsupported().is_none(),
        "needs_macos": needs_macos(), "models": models,
    })
}

/// Several models chosen together in Setup. Files they share are counted and kept once.
pub struct Selection(Vec<&'static str>);

impl Selection {
    pub fn new(ids: &[String]) -> Result<Self> {
        let mut chosen = Vec::new();
        for id in ids {
            let (id, _) = CATALOG
                .models
                .get_key_value(id)
                .with_context(|| format!("Unknown picture model: {id}"))?;
            if !chosen.contains(&id.as_str()) {
                chosen.push(id.as_str());
            }
        }
        // Before anything is fetched, not after gigabytes of weights.
        if let (false, Some(reason)) = (chosen.is_empty(), unsupported()) {
            bail!(reason);
        }
        Ok(Self(chosen))
    }

    /// Bytes of the engine while it is missing.
    pub fn engine_bytes(&self) -> Result<u64> {
        if self.0.is_empty() || engine().is_some() {
            return Ok(0);
        }
        Ok(archive()?.size)
    }

    /// Each model with the bytes of its files not counted for an earlier one: all, and
    /// those still to fetch.
    pub fn sizes(&self, models: &Path) -> Vec<(&'static str, u64, u64)> {
        let mut seen = std::collections::HashSet::new();
        self.0
            .iter()
            .map(|&id| {
                let files: Vec<_> = CATALOG.models[id]
                    .files
                    .values()
                    .filter(|file| seen.insert(&file.file))
                    .map(Weight::remote)
                    .collect();
                let left = fetch::preview_bytes(&weights_folder(models), &files);
                (id, files.iter().map(|file| file.size).sum(), left)
            })
            .collect()
    }

    pub fn install(
        &self,
        models: &Path,
        cancel: &AtomicBool,
        progress: &mut dyn FnMut(&Progress),
    ) -> Result<()> {
        for id in &self.0 {
            install(id, models, cancel, progress)?;
        }
        Ok(())
    }

    /// The model to draw with after the installation: the one already in use when it was
    /// chosen again, else the recommended one, else the first.
    pub fn preferred(&self, saved: Option<&str>) -> Option<&'static str> {
        let chosen = |id: &str| self.0.iter().copied().find(|found| *found == id);
        saved
            .and_then(chosen)
            .or_else(|| chosen(recommended()))
            .or_else(|| self.0.first().copied())
    }
}

/// Bytes an installation of `id` downloads, engine included.
pub fn download_bytes(id: &str, models: &Path) -> Result<u64> {
    let engine = if engine().is_some() {
        0
    } else {
        archive().map_or(0, |archive| archive.size)
    };
    Ok(engine + model(id)?.remaining(models))
}

pub fn install(
    id: &str,
    models: &Path,
    cancel: &AtomicBool,
    progress: &mut dyn FnMut(&Progress),
) -> Result<()> {
    let model = model(id)?;
    if engine().is_none() {
        install_engine(archive()?, &engine_root(), cancel, progress)?;
    }
    model.install(models, cancel, progress)
}

fn install_engine(
    archive: &Archive,
    root: &Path,
    cancel: &AtomicBool,
    progress: &mut dyn FnMut(&Progress),
) -> Result<()> {
    fs::create_dir_all(root)?;
    let staging = root.join(format!(".{}", uuid::Uuid::new_v4().simple()));
    fs::create_dir(&staging)?;
    let result = (|| {
        let zip = staging.join("engine.zip");
        fetch_archive(archive, &zip, cancel, progress)?;
        let folder = staging.join("engine");
        unpack(&zip, &folder)?;
        ensure!(
            folder.join(EXECUTABLE).is_file(),
            "The picture engine's archive holds no {EXECUTABLE}"
        );
        let target = root.join(&CATALOG.pin);
        if target.exists() {
            // Left without its program, or it would have been used.
            fs::rename(&target, staging.join("previous"))?;
        }
        fs::rename(folder, target)?;
        Ok(())
    })();
    let _ = fs::remove_dir_all(&staging);
    result
}

fn not_downloaded(error: &dyn std::error::Error) -> anyhow::Error {
    anyhow!("The picture engine could not be downloaded: {error}")
}

fn fetch_archive(
    archive: &Archive,
    target: &Path,
    cancel: &AtomicBool,
    progress: &mut dyn FnMut(&Progress),
) -> Result<()> {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_connect(Some(std::time::Duration::from_secs(20)))
        .timeout_recv_response(Some(std::time::Duration::from_secs(30)))
        .proxy(fetch::proxy())
        .build()
        .into();
    let mut response = agent
        .get(&archive.url)
        .call()
        .map_err(|error| not_downloaded(&error))?;
    let mut reader = response.body_mut().as_reader();
    let mut file = fs::File::create(target)?;
    let mut hash = Sha256::new();
    let mut state = Progress {
        file: format!("sd.cpp · {}", CATALOG.pin),
        files: 1,
        bytes: archive.size,
        ..Progress::default()
    };
    let mut buffer = vec![0; 1 << 16];
    loop {
        if cancel.load(Ordering::Acquire) {
            return Err(Cancelled.into());
        }
        let count = reader
            .read(&mut buffer)
            .map_err(|error| not_downloaded(&error))?;
        if count == 0 {
            break;
        }
        state.bytes_done += count as u64;
        ensure!(
            state.bytes_done <= archive.size,
            "The picture engine is larger than published"
        );
        hash.update(&buffer[..count]);
        file.write_all(&buffer[..count])?;
        progress(&state);
    }
    ensure!(
        format!("{:x}", hash.finalize()) == archive.sha256,
        "The picture engine's checksum does not match"
    );
    Ok(())
}

/// The release archives are flat. Only plain file names are taken from them, and the
/// server program is left out: nothing here starts it.
fn unpack(zip: &Path, folder: &Path) -> Result<()> {
    fs::create_dir(folder)?;
    let mut archive = zip::ZipArchive::new(fs::File::open(zip)?)?;
    for index in 0..archive.len() {
        let mut entry = archive.by_index(index)?;
        if entry.is_dir() {
            continue;
        }
        let path = entry
            .enclosed_name()
            .context("The picture engine's archive names a file outside its folder")?;
        let name = path
            .file_name()
            .and_then(|name| name.to_str())
            .context("Unusable file name in the picture engine's archive")?
            .to_owned();
        ensure!(
            !entry.is_symlink(),
            "The picture engine's archive holds a link"
        );
        if name.starts_with("sd-server") || name.starts_with("start-server") {
            continue;
        }
        let target = folder.join(&name);
        let mut output = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&target)?;
        io::copy(&mut entry, &mut output)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = if name == EXECUTABLE { 0o755 } else { 0o644 };
            fs::set_permissions(&target, fs::Permissions::from_mode(mode))?;
        }
    }
    Ok(())
}

/// One picture to draw.
pub struct Drawing<'a> {
    pub model: &'a str,
    pub prompt: &'a str,
    pub width: u32,
    pub height: u32,
    pub seed: u32,
    pub output: &'a Path,
}

/// GPU memory a picture may use, in GiB. The music models stay loaded, so only what is free
/// counts, less a reserve; the engine splits its work to stay inside. FLUX.2 klein drew in
/// 2.2 GiB on an H100 in the time it takes with 3.4.
pub fn memory_budget(free_bytes: Option<u64>) -> Option<f64> {
    free_bytes.map(|free| ((free as f64 / GIB - 1.0) * 10.0).floor().max(20.0) / 10.0)
}

pub fn command(
    drawing: &Drawing,
    models: &Path,
    hardware: &crate::hardware::Hardware,
) -> Result<Command> {
    let engine = engine().context("Install the picture engine first")?;
    let model = model(drawing.model)?;
    if !model.present(models) {
        bail!("Download {} first", model.name);
    }
    let mut command = Command::new(engine);
    for (option, file) in &model.files {
        command
            .arg(format!("--{option}"))
            .arg(weights_folder(models).join(&file.file));
    }
    command.args(["--cfg-scale", "1.0", "--sampling-method", "euler"]);
    for (option, value) in [
        ("--steps", model.steps),
        ("--width", drawing.width),
        ("--height", drawing.height),
        ("--seed", drawing.seed),
    ] {
        command.arg(option).arg(value.to_string());
    }
    if !hardware.unified_memory {
        // Weights wait in system memory and visit the GPU one part at a time.
        command.arg("--offload-to-cpu");
        if let Some(budget) = memory_budget(hardware.gpu().and_then(|gpu| gpu.free_bytes)) {
            command.args(["--max-vram", &budget.to_string()]);
        }
    }
    if cfg!(target_os = "macos") && !model.metal_tensor {
        command.env("GGML_METAL_TENSOR_DISABLE", "1");
    }
    command
        .arg("--prompt")
        .arg(drawing.prompt)
        .arg("--output")
        .arg(drawing.output);
    Ok(command)
}

/// The step a progress line has reached: `|====>   | 2/4 - 3.24it/s` gives (2, 4). Loading
/// draws the same bar over its tensors, so only a bar over `steps` counts.
pub fn step(line: &str, steps: u32) -> Option<u32> {
    let (_, rest) = line.rsplit_once('|')?;
    let (done, rest) = rest.split_once('/')?;
    let total: u32 = rest
        .split(|c: char| !c.is_ascii_digit())
        .next()?
        .parse()
        .ok()?;
    let done: u32 = done.trim().parse().ok()?;
    (total == steps && done <= total).then_some(done)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_catalog_is_pinned_and_names_only_plain_files() {
        assert_eq!(recommended(), "flux2-klein");
        let digest = |text: &str| text.len() == 64 && text.bytes().all(|b| b.is_ascii_hexdigit());
        for archive in CATALOG.engine.values() {
            assert!(digest(&archive.sha256) && archive.url.contains(&CATALOG.pin));
        }
        let mut names = BTreeMap::new();
        for (id, model) in &CATALOG.models {
            assert!(crate::settings::valid_audiocpp_id(id));
            for part in ["diffusion-model", "llm", "vae"] {
                let file = &model.files[part];
                assert!(digest(&file.sha256));
                assert_eq!(file.revision.split('/').next().unwrap().len(), 40);
                assert!(!file.file.contains(['/', '\\']));
                // Two models may share a file, never a name for different files.
                assert_eq!(
                    names.entry(&file.file).or_insert(&file.sha256),
                    &&file.sha256
                );
            }
        }
    }

    #[test]
    fn models_chosen_together_count_a_shared_file_once() {
        let folder = env::temp_dir().join(format!("acemusic-sizes-{}", uuid::Uuid::new_v4()));
        let shared = CATALOG.models["flux2-klein"].files["llm"].size;
        assert_eq!(
            CATALOG.models["z-image-turbo"].files["llm"].size, shared,
            "both read the same text encoder"
        );
        let both = Selection(vec!["flux2-klein", "z-image-turbo"]);
        let sizes = both.sizes(&folder);
        let alone = CATALOG.models["z-image-turbo"].size();
        assert_eq!(sizes[1], ("z-image-turbo", alone - shared, alone - shared));
        assert!(installed(&folder).is_empty());
        assert!(Selection::new(&["../flux2-klein".into()]).is_err());
        // The model in use stays when it is chosen again, else the recommended one is used.
        assert_eq!(both.preferred(Some("z-image-turbo")), Some("z-image-turbo"));
        assert_eq!(both.preferred(Some("flux3-klein")), Some("flux2-klein"));
        assert_eq!(
            Selection(vec!["flux3-klein"]).preferred(None),
            Some("flux3-klein")
        );
        assert_eq!(Selection(vec![]).preferred(Some("flux2-klein")), None);
    }

    #[test]
    fn progress_counts_sampling_steps_only() {
        assert_eq!(step("  |=====>    | 2/4 -   3.24it/s", 4), Some(2));
        assert_eq!(step("  |#####     | 28/298 -   1.42GB/s", 4), None);
        assert_eq!(step("[I] sampling started: steps=4", 4), None);
    }

    #[test]
    fn a_picture_leaves_the_music_models_their_memory() {
        let gib = |value: u64| Some(value << 30);
        assert_eq!(memory_budget(gib(24)), Some(23.0));
        assert_eq!(memory_budget(gib(1)), Some(2.0));
        assert_eq!(memory_budget(None), None);
    }

    #[test]
    fn unpacking_keeps_files_inside_and_leaves_the_server_out() {
        let folder = env::temp_dir().join(format!("acemusic-zip-{}", uuid::Uuid::new_v4()));
        fs::create_dir(&folder).unwrap();
        let write = |name: &str, entries: &[&str]| {
            let path = folder.join(name);
            let mut zip = zip::ZipWriter::new(fs::File::create(&path).unwrap());
            for entry in entries {
                zip.start_file(*entry, zip::write::SimpleFileOptions::default())
                    .unwrap();
                zip.write_all(b"x").unwrap();
            }
            zip.finish().unwrap();
            path
        };
        let good = write("good.zip", &[EXECUTABLE, "sd-server", "lib.so"]);
        unpack(&good, &folder.join("good")).unwrap();
        assert!(folder.join("good").join(EXECUTABLE).is_file());
        assert!(!folder.join("good/sd-server").exists());
        let bad = write("bad.zip", &["../../outside"]);
        assert!(unpack(&bad, &folder.join("bad")).is_err());
        fs::remove_dir_all(folder).unwrap();
    }
}
