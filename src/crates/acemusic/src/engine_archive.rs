//! The installation of a program that runs beside the music models, the same for each of them: what
//! its published build needs of this computer, the download with a pinned size and checksum, a
//! first start that shows a missing system library before gigabytes of weights are fetched for it,
//! and one step that puts it into its place. Until then the one before it goes on working.
use crate::fetch::{self, Cancelled, Progress};
use crate::files::{FOLDER, move_folder, patiently};
use anyhow::{Context, Result, anyhow, ensure};
use serde::Deserialize;
use std::{
    fs,
    io::{self, Read},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::atomic::{AtomicBool, Ordering},
    thread,
    time::{Duration, Instant},
};

#[derive(Deserialize, Clone)]
pub struct Archive {
    pub url: String,
    pub size: u64,
    pub sha256: String,
    /// The oldest macOS the published build starts on.
    pub macos: Option<u32>,
    /// The oldest glibc it starts on: 38 for 2.38.
    pub glibc: Option<u32>,
}

impl Archive {
    /// The system this build needs, when this computer's is older.
    pub fn needs(&self) -> Option<String> {
        self.missing(macos_major(), glibc_minor())
    }

    pub(crate) fn missing(&self, macos: Option<u32>, glibc: Option<u32>) -> Option<String> {
        let older = |needed: Option<u32>, found: Option<u32>| {
            needed.zip(found).filter(|(needed, found)| found < needed)
        };
        older(self.macos, macos)
            .map(|(needed, _)| format!("macOS {needed}"))
            .or_else(|| {
                older(self.glibc, glibc).map(|(needed, _)| {
                    let ubuntu = if needed > 35 { "24.04" } else { "22.04" };
                    format!("Ubuntu {ubuntu} (glibc 2.{needed})")
                })
            })
    }
}

#[cfg(all(target_os = "linux", target_env = "gnu"))]
fn glibc_minor() -> Option<u32> {
    // SAFETY: returns a constant string of the C library.
    let version = unsafe { std::ffi::CStr::from_ptr(libc::gnu_get_libc_version()) };
    let mut parts = version.to_str().ok()?.split('.');
    let major: u32 = parts.next()?.parse().ok()?;
    let minor = parts.next()?.parse().ok()?;
    Some(if major > 2 { u32::MAX } else { minor })
}

#[cfg(not(all(target_os = "linux", target_env = "gnu")))]
fn glibc_minor() -> Option<u32> {
    None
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

/// How long an engine may take to say its version. A virus scanner reads all of it first.
const START: Duration = Duration::from_secs(120);
/// How long nothing was written to an installation's folder before it counts as left behind.
/// Until then another service may be at it.
pub(crate) const FORGOTTEN: Duration = Duration::from_secs(24 * 60 * 60);
/// More than any engine takes on the disk. What unpacks to more is something else.
const LARGEST: u64 = 4 << 30;

/// An engine that is published as an archive.
pub(crate) struct Engine {
    /// Begins the sentences somebody reads: "The picture engine".
    pub name: &'static str,
    /// What the progress calls it, before the release.
    pub project: &'static str,
    pub executable: &'static str,
    /// Where a file of the archive belongs, by the parts of its path, or nothing when it is left
    /// out.
    pub place: fn(&[&str]) -> Option<PathBuf>,
    /// What the first start needs beside `--version`, with a folder that is removed after it.
    pub prepare: fn(&mut Command, &Path),
    /// How a failure on the disk or of the archive is told.
    pub told: fn(anyhow::Error) -> anyhow::Error,
}

impl Engine {
    /// Bring the release `tag` into a folder of this name in `root`.
    pub fn install(
        &self,
        tag: &str,
        archive: &Archive,
        root: &Path,
        cancel: &AtomicBool,
        progress: &mut dyn FnMut(&Progress),
    ) -> Result<()> {
        let refused = |error: io::Error| (self.told)(error.into());
        let target = root.join(tag);
        let staging = Staging::beside(&target).map_err(refused)?;
        let packed = staging.0.join("packed");
        let name = format!("{} · {tag}", self.project);
        fetch_archive(self.name, &name, archive, &packed, cancel, progress)?;
        let zipped = archive.url.ends_with(".zip");
        let folder = self
            .unpack(&packed, zipped, &staging.0.join("unpacked"), cancel)
            .map_err(self.told)?;
        self.try_start(&folder.join(self.executable), &staging.0, START, cancel)?;
        if target.join(self.executable).is_file() {
            // Another service has installed it meanwhile.
            return Ok(());
        }
        staging.publish(&folder, &target).map_err(refused)
    }

    /// Unpack an archive into a new folder; the folder the program is in.
    pub(crate) fn unpack(
        &self,
        packed: &Path,
        zipped: bool,
        folder: &Path,
        cancel: &AtomicBool,
    ) -> Result<PathBuf> {
        let mut unpacking = Unpacking {
            engine: self,
            folder,
            room: LARGEST,
            cancel,
        };
        unpacking.run(packed, zipped)
    }

    /// Start it once: a missing system library shows now, with its name.
    pub(crate) fn try_start(
        &self,
        program: &Path,
        staging: &Path,
        patience: Duration,
        cancel: &AtomicBool,
    ) -> Result<()> {
        let fails =
            |reason: &str| anyhow!("{} does not start on this computer: {reason}", self.name);
        // A file and not a pipe: a program it leaves behind could keep that open.
        let said = staging.join("said");
        let mut command = Command::new(program);
        crate::runtime::quiet_console(&mut command);
        command
            .arg("--version")
            .current_dir(staging)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(fs::File::create(&said)?);
        (self.prepare)(&mut command, staging);
        let mut child = command.spawn().map_err(|error| fails(&error.to_string()))?;
        let since = Instant::now();
        let status = loop {
            if let Some(status) = child.try_wait()? {
                break status;
            }
            let stopped = cancel.load(Ordering::Relaxed);
            if stopped || since.elapsed() > patience {
                let _ = child.kill();
                let _ = child.wait();
                if stopped {
                    return Err(Cancelled.into());
                }
                return Err(fails("it does not answer"));
            }
            thread::sleep(Duration::from_millis(20));
        };
        if status.success() {
            return Ok(());
        }
        let said = String::from_utf8_lossy(&fs::read(&said)?).into_owned();
        // "/long/path/sd-cli: error while loading shared libraries: ..."
        let named = format!("{}: ", program.display());
        let reason = said
            .lines()
            .map(|line| line.trim().trim_start_matches(&named))
            .find(|line| !line.is_empty())
            .map_or_else(
                || status.to_string(),
                // "dyld[123]: Library not loaded: ..."
                |line| {
                    let dyld = line
                        .strip_prefix("dyld[")
                        .and_then(|rest| rest.split_once("]: "));
                    dyld.map_or(line, |(_, rest)| rest)
                        .chars()
                        .take(400)
                        .collect()
                },
            );
        Err(fails(&reason))
    }
}

/// A folder beside the place of an installation, in which it is made ready. It goes with what is
/// left in it, and so do those of installations that ended in the middle.
pub(crate) struct Staging(pub PathBuf);

impl Staging {
    pub fn beside(target: &Path) -> io::Result<Self> {
        let root = target.parent().unwrap_or(target);
        sweep(root, FORGOTTEN);
        let folder = root.join(format!(".{}", uuid::Uuid::new_v4().simple()));
        fs::create_dir_all(&folder)?;
        Ok(Self(folder))
    }

    /// Put `fresh` into its place. A folder that is there comes back when that fails.
    pub fn publish(&self, fresh: &Path, target: &Path) -> io::Result<()> {
        let previous = self.0.join("previous");
        let replaces = target.is_dir();
        if replaces {
            move_folder(target, &previous)?;
        }
        move_folder(fresh, target).inspect_err(|_| {
            if replaces {
                let _ = move_folder(&previous, target);
            }
        })
    }
}

impl Drop for Staging {
    fn drop(&mut self) {
        let _ = patiently(FOLDER, || fs::remove_dir_all(&self.0));
    }
}

/// Remove the folders of installations in `root` to which nothing was written for `age`.
pub(crate) fn sweep(root: &Path, age: Duration) {
    let old = |path: &Path| {
        let written = fs::metadata(path).and_then(|data| data.modified());
        written.is_ok_and(|time| time.elapsed().is_ok_and(|since| since >= age))
    };
    for entry in fs::read_dir(root).into_iter().flatten().flatten() {
        let name = entry.file_name();
        let ours = |id: &str| id.len() == 32 && uuid::Uuid::try_parse(id).is_ok();
        let ours = name
            .to_str()
            .and_then(|name| name.strip_prefix('.'))
            .is_some_and(ours);
        // A link leads to something that is not ours.
        if !ours || !entry.file_type().is_ok_and(|kind| kind.is_dir()) {
            continue;
        }
        let folder = entry.path();
        // A download changes the time of its file, not that of the folder.
        let mut inside = fs::read_dir(&folder).into_iter().flatten().flatten();
        if old(&folder) && inside.all(|entry| old(&entry.path())) {
            let _ = fs::remove_dir_all(folder);
        }
    }
}

struct Unpacking<'a> {
    engine: &'a Engine,
    folder: &'a Path,
    /// Bytes that may still be written.
    room: u64,
    cancel: &'a AtomicBool,
}

impl Unpacking<'_> {
    fn run(&mut self, packed: &Path, zipped: bool) -> Result<PathBuf> {
        fs::create_dir(self.folder)?;
        let packed = fs::File::open(packed)?;
        if zipped {
            let mut archive = zip::ZipArchive::new(packed)?;
            for index in 0..archive.len() {
                let mut entry = archive.by_index(index)?;
                if !entry.is_dir() {
                    let path = entry.name()?.into_owned();
                    if let Some(target) = self.place(&path)? {
                        ensure!(!entry.is_symlink(), self.wrong("holds a link"));
                        self.put(&target, &mut entry)?;
                    }
                }
            }
        } else {
            self.untar(packed)?;
        }
        // Some archives have a folder around everything.
        let inside: Vec<_> = fs::read_dir(self.folder)?.collect::<io::Result<_>>()?;
        let folder = match &inside[..] {
            [only] if only.path().is_dir() => only.path(),
            _ => self.folder.to_owned(),
        };
        let program = self.engine.executable;
        ensure!(
            folder.join(program).is_file(),
            self.wrong(&format!("holds no {program}"))
        );
        Ok(folder)
    }

    fn untar(&mut self, packed: fs::File) -> Result<()> {
        let mut archive = tar::Archive::new(flate2::read::GzDecoder::new(packed));
        let mut links = Vec::new();
        for entry in archive.entries()? {
            let mut entry = entry?;
            let kind = entry.header().entry_type();
            if kind.is_dir() {
                continue;
            }
            let path = entry.path()?.to_string_lossy().into_owned();
            let Some(target) = self.place(&path)? else {
                continue;
            };
            if kind.is_symlink() {
                // A library's shorter names: libllama.so -> libllama.so.1 -> libllama.so.1.2.0
                let to = entry.link_name()?.context("A link to nothing")?;
                let beside = to.components().count() == 1 && to.file_name().is_some();
                ensure!(beside, self.wrong("links to a file outside its folder"));
                links.push((to.into_owned(), target));
            } else {
                ensure!(kind.is_file(), self.wrong("holds more than files"));
                self.put(&target, &mut entry)?;
            }
        }
        links.iter().try_for_each(|(to, name)| link(to, name))
    }

    fn wrong(&self, how: &str) -> String {
        format!("{}'s archive {how}", self.engine.name)
    }

    /// Where a file of the archive belongs, or nothing when it is left out. No name leads out of
    /// the folder.
    fn place(&self, path: &str) -> Result<Option<PathBuf>> {
        // On Windows a colon names a drive or a second stream of a file.
        let parts: Vec<_> = path
            .split(['/', '\\'])
            .filter(|part| *part != ".")
            .collect();
        let inside = |part: &&str| !part.is_empty() && *part != ".." && !part.contains(':');
        ensure!(
            parts.iter().all(inside),
            self.wrong("names a file outside its folder")
        );
        Ok((self.engine.place)(&parts).map(|place| self.folder.join(place)))
    }

    fn put(&mut self, target: &Path, from: &mut impl Read) -> Result<()> {
        if self.cancel.load(Ordering::Relaxed) {
            return Err(Cancelled.into());
        }
        fs::create_dir_all(target.parent().context("A file without a folder")?)?;
        let mut output = fs::File::create_new(target)?;
        // One byte more than there is room for tells that it does not end there.
        let written = io::copy(&mut from.take(self.room + 1), &mut output)?;
        self.room = self
            .room
            .checked_sub(written)
            .with_context(|| self.wrong("holds more than an engine"))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let program = target.file_name() == Some(self.engine.executable.as_ref());
            let mode = if program { 0o755 } else { 0o644 };
            output.set_permissions(fs::Permissions::from_mode(mode))?;
        }
        Ok(())
    }
}

#[cfg(unix)]
fn link(to: &Path, name: &Path) -> Result<()> {
    Ok(std::os::unix::fs::symlink(to, name)?)
}

/// The archives for Windows are zip files, which hold no links.
#[cfg(not(unix))]
fn link(to: &Path, name: &Path) -> Result<()> {
    let (to, name) = (to.display(), name.display());
    Err(anyhow!("The archive holds a link: {name} to {to}"))
}

/// Fetch `archive` to `target`. `name` is what the progress calls it.
fn fetch_archive(
    engine: &str,
    name: &str,
    archive: &Archive,
    target: &Path,
    cancel: &AtomicBool,
    progress: &mut dyn FnMut(&Progress),
) -> Result<()> {
    fetch::fetch_file(
        &archive.url,
        name,
        archive.size,
        Some(&archive.sha256),
        target,
        cancel,
        progress,
    )
    .map_err(|error| {
        if error.is::<fetch::Cancelled>() {
            error
        } else {
            anyhow!("{engine} could not be downloaded: {error}")
        }
    })
}

/// Archives for the tests of the engines.
#[cfg(test)]
pub(crate) mod testing {
    use super::*;
    use sha2::{Digest, Sha256};
    use std::{env, io::Write};

    /// The names in a folder, or with `deep` the paths of all files under it.
    pub fn files(folder: &Path, deep: bool) -> Vec<String> {
        let mut found = Vec::new();
        for entry in fs::read_dir(folder).unwrap().map(Result::unwrap) {
            let name = entry.file_name().into_string().unwrap();
            if deep && entry.path().is_dir() {
                let inner = files(&entry.path(), true);
                found.extend(inner.iter().map(|inner| format!("{name}/{inner}")));
            } else {
                found.push(name);
            }
        }
        found.sort();
        found
    }

    /// Ends well whatever it is asked: a program of the system, or a script.
    pub fn harmless() -> Vec<u8> {
        if cfg!(windows) {
            fs::read(env::var_os("ComSpec").unwrap()).unwrap()
        } else {
            b"#!/bin/sh\nexit 0\n".into()
        }
    }

    /// An archive with these files.
    pub fn zipped(entries: &[(&str, &[u8])]) -> Vec<u8> {
        let mut zip = zip::ZipWriter::new(io::Cursor::new(Vec::new()));
        for (name, body) in entries {
            zip.start_file(*name, zip::write::SimpleFileOptions::default())
                .unwrap();
            zip.write_all(body).unwrap();
        }
        zip.finish().unwrap().into_inner()
    }

    pub fn tarred(entries: &[(&str, &[u8])], links: &[(&str, &str)]) -> Vec<u8> {
        let quick = flate2::Compression::fast();
        let mut tar = tar::Builder::new(flate2::write::GzEncoder::new(Vec::new(), quick));
        for (name, body) in entries {
            let mut header = tar::Header::new_gnu();
            // Written as it is: the crate refuses to pack a name that leads out.
            header.as_gnu_mut().unwrap().name[..name.len()].copy_from_slice(name.as_bytes());
            header.set_size(body.len() as u64);
            header.set_mode(0o644);
            header.set_cksum();
            tar.append(&header, *body).unwrap();
        }
        for (name, to) in links {
            let mut header = tar::Header::new_gnu();
            header.set_entry_type(tar::EntryType::Symlink);
            header.set_size(0);
            tar.append_link(&mut header, name, to).unwrap();
        }
        tar.into_inner().unwrap().finish().unwrap()
    }

    /// The files that an engine takes out of an archive.
    pub(crate) fn taken(engine: &Engine, packed: &[u8], zipped: bool) -> Result<Vec<String>> {
        let folder = tempfile::tempdir()?;
        let path = folder.path().join("packed");
        fs::write(&path, packed)?;
        let unpacked = folder.path().join("unpacked");
        let program = engine.unpack(&path, zipped, &unpacked, &AtomicBool::new(false))?;
        Ok(files(&program, true))
    }

    pub fn published(body: &[u8], url: String) -> Archive {
        let sum = Sha256::digest(body);
        Archive {
            url: format!("{url}/engine.zip"),
            size: body.len() as u64,
            sha256: sum.iter().map(|byte| format!("{byte:02x}")).collect(),
            macos: None,
            glibc: None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{testing::*, *};
    use crate::fetch::testing::serve;
    use std::io::Write;

    const PROGRAM: &str = if cfg!(windows) { "tool.exe" } else { "tool" };
    const TOOL: Engine = Engine {
        name: "The tool",
        project: "tool",
        executable: PROGRAM,
        place: |parts| Some(parts.iter().collect()),
        prepare: |command, staging| {
            command.env("TOOL_HOME", staging.join("home"));
        },
        told: |error| error,
    };

    #[cfg(unix)]
    fn start(program: &Path, patience: u64, cancel: bool) -> Result<()> {
        let patience = Duration::from_secs(patience);
        let staging = program.parent().unwrap();
        TOOL.try_start(program, staging, patience, &AtomicBool::new(cancel))
    }

    #[test]
    fn what_a_broken_off_installation_left_is_removed_and_nothing_else() {
        let folder = tempfile::tempdir().unwrap();
        let root = folder.path();
        sweep(&root.join("nothing"), Duration::ZERO);
        let staging = |last: char| format!(".0123456789abcdef0123456789abcde{last}");
        let (left, busy) = (staging('1'), staging('2'));
        let others = [".git", ".0123", "0123456789abcdef0123456789abcdef", "1.0.0"];
        for name in others.iter().chain([&&left[..], &&busy[..]]) {
            fs::create_dir_all(root.join(name).join("unpacked")).unwrap();
            fs::write(root.join(name).join("packed"), "data").unwrap();
        }
        // A file of this name is not a folder of ours.
        fs::write(root.join(staging('3')), "").unwrap();
        // Another service is writing to this one.
        let file = fs::File::options()
            .write(true)
            .open(root.join(&busy).join("packed"));
        let later = std::time::SystemTime::now() + FORGOTTEN;
        file.unwrap().set_modified(later).unwrap();
        let mut names = files(root, false);
        // An installation of today may still go on.
        sweep(root, FORGOTTEN);
        assert_eq!(files(root, false), names);
        sweep(root, Duration::ZERO);
        names.retain(|name| *name != left);
        assert_eq!(files(root, false), names);
    }

    #[test]
    fn an_archive_does_not_reach_out_of_its_folder() {
        for name in [
            "../tool",
            "theme/../../tool",
            "/tmp/tool",
            "docs/../../tool",
            "C:/tool",
            "tool:hidden",
            "a\\..\\..\\tool",
        ] {
            let entries = [(PROGRAM, &b"data"[..]), (name, b"data")];
            for (packed, zip) in [(zipped(&entries), true), (tarred(&entries, &[]), false)] {
                let error = taken(&TOOL, &packed, zip).unwrap_err().to_string();
                assert!(error.contains("outside its folder"), "{name}: {error}");
            }
        }
        let program = [(PROGRAM, &b"data"[..])];
        for to in ["/etc", "../etc", ".."] {
            let link = tarred(&program, &[("theme", to)]);
            let error = taken(&TOOL, &link, false).unwrap_err().to_string();
            assert!(error.contains("links to a file outside"), "{to}: {error}");
        }
        let error = taken(&TOOL, &zipped(&[("README.md", b"")]), true).unwrap_err();
        assert_eq!(
            error.to_string(),
            format!("The tool's archive holds no {PROGRAM}")
        );
    }

    #[test]
    fn unpacking_ends_where_there_is_no_room_and_when_it_is_cancelled() {
        let folder = tempfile::tempdir().unwrap();
        let packed = folder.path().join("packed");
        fs::write(&packed, zipped(&[(PROGRAM, b"data")])).unwrap();
        let run = |name: &str, room, cancel| {
            let mut unpacking = Unpacking {
                engine: &TOOL,
                folder: &folder.path().join(name),
                room,
                cancel: &AtomicBool::new(cancel),
            };
            unpacking.run(&packed, true)
        };
        let error = run("small", 3, false).unwrap_err().to_string();
        assert!(error.contains("holds more than"), "{error}");
        assert_eq!(files(&run("enough", 4, false).unwrap(), true), [PROGRAM]);
        assert!(run("stopped", 4, true).unwrap_err().is::<Cancelled>());
    }

    #[test]
    fn what_was_there_comes_back_when_its_successor_cannot_take_its_place() {
        let folder = tempfile::tempdir().unwrap();
        let target = folder.path().join("b1");
        fs::create_dir(&target).unwrap();
        fs::write(target.join("old"), "").unwrap();
        let staging = Staging::beside(&target).unwrap();
        let fresh = staging.0.join("fresh");
        staging.publish(&fresh, &target).unwrap_err();
        assert_eq!(files(&target, true), ["old"]);
        fs::create_dir(&fresh).unwrap();
        fs::write(fresh.join("new"), "").unwrap();
        staging.publish(&fresh, &target).unwrap();
        assert_eq!(files(&target, true), ["new"]);
        drop(staging);
        assert_eq!(files(folder.path(), false), ["b1"]);
    }

    #[test]
    fn an_engine_replaces_what_was_left_without_its_program() {
        let folder = tempfile::tempdir().unwrap();
        let root = folder.path();
        fs::create_dir_all(root.join("b2/theme")).unwrap();
        let program = harmless();
        let body = zipped(&[(PROGRAM, &program), ("theme/dark.json", b"{}")]);
        let archive = published(&body, serve(body.clone(), Duration::ZERO, 200));
        let mut told = Vec::new();
        TOOL.install("b2", &archive, root, &AtomicBool::new(false), &mut |step| {
            told.push(step.clone())
        })
        .unwrap();
        assert_eq!(told[0].file, "tool · b2");
        assert_eq!(told.last().unwrap().bytes_done, body.len() as u64);
        // Nothing of the download and the first start stays.
        assert_eq!(files(root, false), ["b2"]);
        let mut wanted = [PROGRAM, "theme/dark.json"];
        wanted.sort();
        assert_eq!(files(&root.join("b2"), true), wanted);
    }

    #[cfg(unix)]
    #[test]
    fn a_first_start_that_fails_says_why() {
        use std::os::unix::fs::PermissionsExt;
        let folder = tempfile::tempdir().unwrap();
        let program = folder.path().join(PROGRAM);
        let write = |body: &str| {
            fs::write(&program, format!("#!/bin/sh\n{body}\n")).unwrap();
            fs::set_permissions(&program, fs::Permissions::from_mode(0o755)).unwrap();
        };
        write("test \"$1\" = --version && test \"$TOOL_HOME\" = \"$PWD/home\"");
        // The system's folder for such files can be a link.
        let program = program.canonicalize().unwrap();
        start(&program, 60, false).unwrap();
        for (said, reason) in [
            (
                "$0: error while loading shared libraries: libm.so.6",
                "error while loading shared libraries: libm.so.6",
            ),
            (
                "dyld[42]: Library not loaded: @rpath/libx.dylib",
                "Library not loaded: @rpath/libx.dylib",
            ),
        ] {
            write(&format!("echo \"{said}\" >&2; exit 127"));
            let error = start(&program, 60, false).unwrap_err().to_string();
            let wanted = format!("The tool does not start on this computer: {reason}");
            assert_eq!(error, wanted);
        }
        // One that hangs is ended, and so is one that nobody waits for any more.
        write("exec sleep 60");
        let error = start(&program, 1, false).unwrap_err().to_string();
        assert!(error.ends_with("it does not answer"), "{error}");
        assert!(start(&program, 60, true).unwrap_err().is::<Cancelled>());
        fs::remove_file(&program).unwrap();
        let error = start(&program, 60, false).unwrap_err().to_string();
        assert!(error.starts_with("The tool does not start on"), "{error}");
    }

    #[test]
    fn a_silent_download_stops_when_asked() {
        let server = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", server.local_addr().unwrap());
        let (done, wait) = std::sync::mpsc::channel::<()>();
        let serving = thread::spawn(move || {
            let (mut stream, _) = server.accept().unwrap();
            let _ = stream.read(&mut [0; 4096]);
            stream
                .write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 100\r\n\r\n0123456789")
                .unwrap();
            let _ = wait.recv();
        });
        let folder = tempfile::tempdir().unwrap();
        let archive = published(&[0; 100], url);
        let cancel = AtomicBool::new(false);
        let error = TOOL
            .install("b1", &archive, folder.path(), &cancel, &mut |state| {
                if state.bytes_done == 10 {
                    cancel.store(true, Ordering::Release);
                }
            })
            .unwrap_err();
        assert!(error.is::<Cancelled>(), "{error}");
        assert!(files(folder.path(), false).is_empty());
        done.send(()).unwrap();
        serving.join().unwrap();
    }
}
