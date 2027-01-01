//! pi (https://github.com/earendil-works/pi), the program that speaks with language models that
//! run online: which release this program works with, where it is, and its installation.
//!
//! `assets/pi.json` pins one release (`src/tools/pi/write_catalog.py` writes it). Every release has
//! a folder of its own and finds its other files beside its program, so they keep their places.
//! `daemon/pi.rs` starts it.
use crate::engine_archive::{Archive, Engine, FORGOTTEN, sweep};
use crate::fetch::{Cancelled, Progress};
use crate::files::{FOLDER, patiently};
use anyhow::{Context, Result, anyhow, bail};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    collections::BTreeMap,
    env, fs, io,
    path::{Path, PathBuf},
    process::Command,
    sync::{LazyLock, atomic::AtomicBool},
    time::Duration,
};

/// Names another pi than the installed one, for a computer without a build and for tests.
pub const VARIABLE: &str = "ACEMUSIC_PI";

const EXECUTABLE: &str = if cfg!(windows) { "pi.exe" } else { "pi" };
/// Most of its files, and nothing that is read while it runs for us.
const LEFT_OUT: [&str; 3] = ["docs", "examples", "CHANGELOG.md"];
/// How long a program that has just ended may keep its files.
const LEAVING: Duration = FOLDER;

const ENGINE: Engine = Engine {
    name: "pi",
    project: "pi",
    executable: EXECUTABLE,
    place,
    prepare,
    told: unusable,
};

#[derive(Deserialize)]
struct Catalog {
    pin: String,
    license: String,
    builds: BTreeMap<String, Archive>,
}

static CATALOG: LazyLock<Catalog> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../assets/pi.json")).expect("the pinned release")
});

fn root() -> PathBuf {
    env::var_os("HOME")
        .or_else(|| env::var_os("USERPROFILE"))
        .map(PathBuf::from)
        .unwrap_or_default()
        .join(".local/share/acemusic/pi")
}

/// Whether another pi than the installed one was named.
pub fn own() -> bool {
    env::var_os(VARIABLE).is_some_and(|path| !path.is_empty())
}

/// The pi to start, when there is one: the named one, the pinned release, or one that an earlier
/// ACE Music installed. That one goes on working until the pinned one is there.
pub fn program() -> Option<PathBuf> {
    env::var_os(VARIABLE)
        .filter(|path| !path.is_empty())
        .map(PathBuf::from)
        .or_else(|| {
            let root = root();
            Some(root.join(installed(&root)?).join(EXECUTABLE))
        })
}

/// "1.12.0" as numbers. Nothing else in the folder has such a name.
fn version(name: &str) -> Option<[u64; 3]> {
    let parts: Option<Vec<u64>> = name.split('.').map(|part| part.parse().ok()).collect();
    parts?.try_into().ok()
}

/// The names of the folders in `root`. A link leads to something that is not ours.
fn folders(root: &Path) -> impl Iterator<Item = String> {
    let entries = fs::read_dir(root).into_iter().flatten().flatten();
    entries
        .filter(|entry| entry.file_type().is_ok_and(|kind| kind.is_dir()))
        .filter_map(|entry| entry.file_name().into_string().ok())
}

/// The releases in `root` that have their program, the newest last.
fn releases(root: &Path) -> Vec<([u64; 3], String)> {
    let mut found: Vec<_> = folders(root)
        .filter_map(|name| Some((version(&name)?, name)))
        .filter(|(_, name)| root.join(name).join(EXECUTABLE).is_file())
        .collect();
    found.sort();
    found
}

fn has_pinned(root: &Path) -> bool {
    root.join(&CATALOG.pin).join(EXECUTABLE).is_file()
}

/// The release to use of those in `root`.
fn installed(root: &Path) -> Option<String> {
    if has_pinned(root) {
        return Some(CATALOG.pin.clone());
    }
    Some(releases(root).pop()?.1)
}

fn platform() -> String {
    format!("{}-{}", env::consts::OS, env::consts::ARCH)
}

fn archive() -> Result<&'static Archive> {
    let platform = platform();
    let archive = CATALOG.builds.get(&platform).with_context(|| {
        format!("There is no pi for this computer ({platform}). Set {VARIABLE} to your own")
    })?;
    if let Some(system) = archive.needs() {
        bail!("pi needs {system} or later. Set {VARIABLE} to your own");
    }
    Ok(archive)
}

/// What Settings show of it.
pub fn card() -> Value {
    let installed = installed(&root());
    let there = own() || installed.is_some();
    let build = CATALOG.builds.get(&platform());
    json!({"pin": CATALOG.pin, "installed": installed, "own": own(),
        "supported": there || archive().is_ok(),
        "needs_system": build.filter(|_| !there).and_then(Archive::needs),
        "size": build.map_or(0, |archive| archive.size)})
}

/// What Setup offers, in the fields of the models beside the music.
pub fn setup_card() -> Value {
    let card = card();
    json!({"pin": CATALOG.pin, "supported": card["supported"], "needs_system": card["needs_system"],
    "models": {"pi": {
        "family": "pi", "title": "pi", "variant": CATALOG.pin, "name": "pi",
        "license": CATALOG.license, "page": "https://github.com/earendil-works/pi",
        "recommended": true, "ranking": {}, "size": card["size"],
    }}})
}

/// Bytes of the pinned release while it is missing and no other pi was named.
pub fn missing_bytes() -> Result<u64> {
    if own() || has_pinned(&root()) {
        return Ok(0);
    }
    Ok(archive()?.size)
}

/// Bring the pinned release. The one before it stays: it may be answering somebody.
pub fn install(cancel: &AtomicBool, progress: &mut dyn FnMut(&Progress)) -> Result<()> {
    let root = root();
    if has_pinned(&root) {
        return Ok(());
    }
    ENGINE.install(&CATALOG.pin, archive()?, &root, cancel, progress)
}

/// Remove the releases beside the pinned one, after an installation. Only Windows keeps one that
/// is still at work whole. Elsewhere it would miss its files, so `tidy` removes it later.
pub fn remove_older() {
    if cfg!(windows) {
        clear(&root(), LEAVING);
    }
}

/// Remove what is of no use any more: the releases beside the pinned one, and what installations
/// left behind that ended in the middle. For the start of the service, before it starts a pi.
pub fn tidy() {
    let root = root();
    sweep(&root, FORGOTTEN);
    clear(&root, Duration::ZERO);
}

fn clear(root: &Path, patience: Duration) {
    if !has_pinned(root) {
        return;
    }
    for (_, name) in releases(root) {
        if name != CATALOG.pin {
            let _ = take_away(&root.join(name), patience);
        }
    }
}

/// Take every installed release away. A pi that runs is ended before this.
pub fn remove() -> Result<()> {
    remove_from(&root(), LEAVING)
}

fn remove_from(root: &Path, patience: Duration) -> Result<()> {
    let gone = releases(root)
        .into_iter()
        .try_for_each(|(_, name)| take_away(&root.join(name), patience))
        .and_then(|()| patiently(patience, || fs::remove_dir_all(root)));
    match gone {
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        // Windows keeps the file of a program that runs.
        Err(error) if cfg!(windows) && error.kind() == io::ErrorKind::PermissionDenied => {
            bail!("pi is still running. End it and try again")
        }
        gone => gone.map_err(|error| anyhow!("pi could not be removed: {error}")),
    }
}

/// Remove one release. Its program is the first to go: where that is not possible because it runs,
/// nothing it needs is missing.
fn take_away(folder: &Path, patience: Duration) -> io::Result<()> {
    patiently(patience, || fs::remove_file(folder.join(EXECUTABLE)))?;
    patiently(patience, || fs::remove_dir_all(folder))
}

/// Why an archive was not unpacked. What is wrong with it helps only whoever pins a release: it
/// matched its checksum, so it was published like this.
fn unusable(error: anyhow::Error) -> anyhow::Error {
    if error.is::<Cancelled>() {
        return error;
    }
    let of_the_system = |cause: &&io::Error| cause.raw_os_error().is_some();
    let mut causes = error.chain().filter_map(|cause| cause.downcast_ref());
    if let Some(cause) = causes.find(of_the_system) {
        return anyhow!("pi could not be unpacked: {cause}");
    }
    eprintln!("pi: {error:#}");
    anyhow!("The archive of pi is damaged")
}

/// The files keep their places around the program.
fn place(parts: &[&str]) -> Option<PathBuf> {
    // Two, for the folder that is around everything in the archives for macOS and Linux.
    let left_out = parts.iter().take(2).any(|part| LEFT_OUT.contains(part));
    (!left_out).then(|| parts.iter().collect())
}

fn prepare(command: &mut Command, staging: &Path) {
    command
        .env("PI_OFFLINE", "1")
        // Not into the settings of a pi the user works with.
        .env("PI_CODING_AGENT_DIR", staging.join("agent"));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine_archive::testing::*;
    use crate::fetch::testing::{Manner, serve, serve_so};
    use std::sync::atomic::Ordering;

    fn fetch(archive: &Archive, root: &Path) -> Result<()> {
        ENGINE.install(
            &CATALOG.pin,
            archive,
            root,
            &AtomicBool::new(false),
            &mut |_| {},
        )
    }

    /// The folder of one test, removed after it.
    struct Folder(PathBuf);
    impl Folder {
        fn new() -> Self {
            let path = env::temp_dir().join(format!("acemusic-pi-{}", uuid::Uuid::new_v4()));
            fs::create_dir_all(&path).unwrap();
            Self(path)
        }
        /// A release that lies there already.
        fn has(&self, release: &str) {
            let folder = self.0.join(release);
            fs::create_dir_all(&folder).unwrap();
            fs::write(folder.join(EXECUTABLE), "").unwrap();
        }
        fn names(&self) -> Vec<String> {
            files(&self.0, false)
        }
    }
    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn the_catalog_is_whole() {
        assert!(version(&CATALOG.pin).is_some());
        for system in ["macos", "linux", "windows"] {
            for processor in ["aarch64", "x86_64"] {
                let build = &CATALOG.builds[&format!("{system}-{processor}")];
                assert!(build.url.contains(&format!("/v{}/", CATALOG.pin)));
                assert_eq!(build.url.ends_with(".zip"), system == "windows");
                assert_eq!(build.sha256.len(), 64);
            }
        }
        let mac = &CATALOG.builds["macos-aarch64"];
        assert_eq!(mac.missing(Some(12), None).unwrap(), "macOS 13");
    }

    #[test]
    fn an_older_release_is_used_until_the_pinned_one_is_there() {
        let root = Folder::new();
        assert_eq!(installed(&root.0), None);
        for name in ["1.9.0", "1.10.2", ".1.11.0", "1.11", "notes"] {
            root.has(name);
        }
        fs::create_dir(root.0.join("1.11.9")).unwrap();
        assert_eq!(installed(&root.0).as_deref(), Some("1.10.2"));
        // Without the pinned one none of them goes.
        clear(&root.0, Duration::ZERO);
        assert_eq!(releases(&root.0).len(), 2);
        root.has(&CATALOG.pin);
        root.has("999.0.0");
        assert_eq!(installed(&root.0).as_ref(), Some(&CATALOG.pin));
        clear(&root.0, Duration::ZERO);
        // What is not a release stays.
        let mut left = [".1.11.0", "1.11", "1.11.9", CATALOG.pin.as_str(), "notes"];
        left.sort();
        assert_eq!(root.names(), left);
    }

    #[test]
    fn files_keep_their_folders_and_the_documentation_stays_out() {
        let wanted = |around: &str| -> Vec<(String, &[u8])> {
            [
                EXECUTABLE,
                "package.json",
                "theme/dark.json",
                "native/win32/a.node",
                "docs/index.md",
                "examples/a/docs.ts",
                "CHANGELOG.md",
            ]
            .map(|name| (format!("{around}{name}"), &b"data"[..]))
            .into()
        };
        let mut kept = [
            "native/win32/a.node",
            "package.json",
            EXECUTABLE,
            "theme/dark.json",
        ];
        kept.sort();
        for around in ["", "pi/", "./pi/", "./"] {
            let entries = wanted(around);
            let entries: Vec<_> = entries
                .iter()
                .map(|(name, body)| (&name[..], *body))
                .collect();
            assert_eq!(taken(&ENGINE, &zipped(&entries), true).unwrap(), kept);
            let tar = tarred(&entries, &[]);
            assert_eq!(taken(&ENGINE, &tar, false).unwrap(), kept);
        }
    }

    #[test]
    fn a_release_replaces_the_one_before_it() {
        let root = Folder::new();
        root.has("1.0.0");
        // What a removal left behind that broke off.
        fs::create_dir_all(root.0.join(&CATALOG.pin).join("theme")).unwrap();
        let program = harmless();
        let body = zipped(&[(EXECUTABLE, &program), ("theme/dark.json", b"{}")]);
        let archive = published(&body, serve(body.clone(), Duration::ZERO, 200));
        fetch(&archive, &root.0).unwrap();
        assert_eq!(installed(&root.0).as_ref(), Some(&CATALOG.pin));
        // The one before it may be at work. Nothing of the download and the first start stays.
        assert_eq!(root.names(), ["1.0.0", CATALOG.pin.as_str()]);
        clear(&root.0, Duration::ZERO);
        assert_eq!(root.names(), [CATALOG.pin.as_str()]);
        let folder = root.0.join(&CATALOG.pin);
        assert_eq!(files(&folder, true), [EXECUTABLE, "theme/dark.json"]);
        remove_from(&root.0, LEAVING).unwrap();
        assert!(!root.0.exists());
        remove_from(&root.0, LEAVING).unwrap();
    }

    #[test]
    fn the_older_release_stays_when_an_update_fails() {
        let root = Folder::new();
        root.has("1.0.0");
        let kept = |error: anyhow::Error| {
            assert_eq!(root.names(), ["1.0.0"], "{error}");
            error.to_string()
        };
        let body = zipped(&[(EXECUTABLE, b"not a program")]);
        let address = || serve(body.clone(), Duration::ZERO, 200);

        let mut other = published(&body, address());
        other.sha256 = "0".repeat(64);
        let error = kept(fetch(&other, &root.0).unwrap_err());
        assert!(error.starts_with("pi could not be downloaded: "), "{error}");

        let error = kept(fetch(&published(&body, address()), &root.0).unwrap_err());
        assert!(error.starts_with("pi does not start on this"), "{error}");

        let linked = tarred(&[(EXECUTABLE, b"data")], &[("theme", "/etc")]);
        let mut archive = published(&linked, serve(linked.clone(), Duration::ZERO, 200));
        archive.url = archive.url.replace(".zip", ".tar.gz");
        let error = kept(fetch(&archive, &root.0).unwrap_err());
        assert_eq!(error, "The archive of pi is damaged");
        let full = io::Error::from_raw_os_error(if cfg!(windows) { 112 } else { 28 });
        let error = unusable(anyhow::Error::from(full).context("somewhere")).to_string();
        assert!(error.starts_with("pi could not be unpacked: "), "{error}");
        assert_eq!(
            unusable(io::Error::other("corrupt").into()).to_string(),
            "The archive of pi is damaged"
        );

        let manner = Manner {
            delay: Duration::ZERO,
            status: 200,
            pace: Some(20),
        };
        let slow = published(&body, serve_so(body.clone(), manner));
        let cancel = AtomicBool::new(false);
        let error = ENGINE
            .install(&CATALOG.pin, &slow, &root.0, &cancel, &mut |step| {
                cancel.store(step.bytes_done > 0, Ordering::Relaxed)
            })
            .unwrap_err();
        assert!(error.is::<Cancelled>(), "{error}");
        kept(error);
    }

    #[cfg(windows)]
    #[test]
    fn a_release_that_runs_stays_whole() {
        let root = Folder::new();
        root.has("1.0.0");
        let folder = root.0.join("1.0.0");
        fs::write(folder.join("package.json"), "{}").unwrap();
        fs::write(folder.join(EXECUTABLE), harmless()).unwrap();
        let mut running = Command::new(folder.join(EXECUTABLE))
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::null())
            .spawn()
            .unwrap();
        let error = remove_from(&root.0, Duration::ZERO).unwrap_err();
        assert!(error.to_string().contains("still running"), "{error}");
        assert_eq!(files(&folder, true), ["package.json", EXECUTABLE]);
        running.kill().unwrap();
        running.wait().unwrap();
        remove_from(&root.0, LEAVING).unwrap();
        assert!(!root.0.exists());
    }
}
