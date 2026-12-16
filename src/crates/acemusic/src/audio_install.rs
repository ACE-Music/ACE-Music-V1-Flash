//! Shared lookup for the optional, pinned engine. Only a desktop bundle can
//! provide a fallback executable. Model directories never supply programs.
use std::{env, path::PathBuf};

pub const PIN: &str = "97ec89001d49";
const SERVER: &str = if cfg!(windows) {
    "audiocpp_server.exe"
} else {
    "audiocpp_server"
};

pub fn directory() -> PathBuf {
    env::var_os("HOME")
        .or_else(|| env::var_os("USERPROFILE"))
        .map(PathBuf::from)
        .unwrap_or_default()
        .join(".local/share/acemusic/audiocpp")
}

fn bundled() -> Option<PathBuf> {
    let exe = env::current_exe().ok()?;
    let parent = exe.parent()?;
    if cfg!(target_os = "macos") && parent.ends_with("Contents/MacOS") {
        let server = parent.join(SERVER);
        return server.is_file().then_some(server);
    }
    None
}

pub fn executable(version: &str) -> PathBuf {
    let installed = directory().join(version).join(SERVER);
    // Keep Setup and the service on the same full build even when an older
    // minimal build of this revision remains in the user's engine directory.
    if version == PIN
        && let Some(file) = bundled()
    {
        return file;
    }
    installed
}

pub fn manifest_path(version: &str) -> PathBuf {
    let server = executable(version);
    if let Some(parent) = server.parent()
        && parent.ends_with("Contents/MacOS")
    {
        return parent.join("../Resources/audiocpp/build.json");
    }
    server.with_file_name("build.json")
}
