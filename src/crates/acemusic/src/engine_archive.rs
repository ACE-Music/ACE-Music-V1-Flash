//! A published build of an engine that runs beside the music models: what it needs of this
//! computer, its download with a pinned size and checksum, and a first start that shows a
//! missing system library before gigabytes of weights are fetched for it.
use crate::fetch::{self, Progress};
use anyhow::{Context, Result, anyhow, bail, ensure};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{self, Write},
    path::Path,
    process::Command,
    sync::atomic::AtomicBool,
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

/// Start the engine once: a missing system library shows now, with its name.
///
/// `engine` begins the sentences somebody reads: "The picture engine".
pub fn try_start(engine: &str, program: &Path) -> Result<()> {
    let mut command = Command::new(program);
    crate::runtime::quiet_console(&mut command);
    let output = command
        .arg("--version")
        .stdin(std::process::Stdio::null())
        .output()
        .with_context(|| format!("{engine} could not be started"))?;
    if output.status.success() {
        return Ok(());
    }
    let errors = String::from_utf8_lossy(&output.stderr);
    let reason = errors
        .lines()
        .find(|line| !line.trim().is_empty())
        .map_or_else(
            || output.status.to_string(),
            |line| {
                // "/long/path/sd-cli: error while loading shared libraries: ..."
                line.split_once(": ")
                    .map_or(line, |(_, rest)| rest)
                    .trim()
                    .into()
            },
        );
    bail!("{engine} does not start on this computer: {reason}")
}

fn not_downloaded(engine: &str, error: &dyn std::error::Error) -> anyhow::Error {
    anyhow!("{engine} could not be downloaded: {error}")
}

/// A connection that sends nothing for this long is given up.
const STALL: std::time::Duration = std::time::Duration::from_secs(45);

/// Fetch `archive` to `target`. `name` is what the progress calls it.
pub fn fetch_archive(
    engine: &str,
    name: &str,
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
    let response = agent
        .get(&archive.url)
        .call()
        .map_err(|error| not_downloaded(engine, &error))?;
    let mut file = fs::File::create(target)?;
    let mut hash = Sha256::new();
    let mut state = Progress {
        file: name.into(),
        files: 1,
        bytes: archive.size,
        ..Progress::default()
    };
    fetch::pump(response, STALL, cancel, &mut |piece| {
        state.bytes_done += piece.len() as u64;
        ensure!(
            state.bytes_done <= archive.size,
            "{engine} is larger than published"
        );
        hash.update(piece);
        file.write_all(piece)?;
        progress(&state);
        Ok(())
    })
    .map_err(|error| match error.downcast::<io::Error>() {
        Ok(error) => not_downloaded(engine, &error),
        Err(error) => error,
    })?;
    ensure!(
        format!("{:x}", hash.finalize()) == archive.sha256,
        "{engine}: the checksum does not match"
    );
    Ok(())
}
