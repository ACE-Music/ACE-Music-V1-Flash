//! Desktop uv/temp cache cleanup with explicit safety boundaries.

use serde::Serialize;
use std::{
    fs,
    path::{Component, Path, PathBuf},
};

#[derive(Serialize)]
pub struct CacheCleanReport {
    pub freed_bytes: u64,
    pub removed_paths: Vec<String>,
}

fn dir_size(path: &Path) -> u64 {
    let Ok(entries) = fs::read_dir(path) else {
        return fs::metadata(path).map(|m| m.len()).unwrap_or(0);
    };
    let mut total = 0u64;
    for entry in entries.filter_map(Result::ok) {
        let p = entry.path();
        if p.is_dir() {
            total = total.saturating_add(dir_size(&p));
        } else if let Ok(m) = fs::metadata(&p) {
            total = total.saturating_add(m.len());
        }
    }
    total
}

/// Ensures a candidate directory is strictly an expected uv/temp cache folder
/// and never inside `models` or song `library` directories.
pub fn is_safe_cache_dir(path: &Path) -> bool {
    let components: Vec<String> = path
        .components()
        .filter_map(|c| match c {
            Component::Normal(s) => Some(s.to_string_lossy().to_ascii_lowercase()),
            _ => None,
        })
        .collect();
    if components.len() < 2 {
        return false;
    }
    if components
        .iter()
        .any(|c| matches!(c.as_str(), "models" | "library" | "songs"))
    {
        return false;
    }
    let len = components.len();
    matches!(
        (components[len - 2].as_str(), components[len - 1].as_str()),
        ("uv", "cache") | (".cache", "uv") | ("acemusic", "tmp") | (".acemusic", "tmp")
    )
}

fn cache_candidates() -> Vec<PathBuf> {
    let mut out = Vec::new();
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        out.push(PathBuf::from(&local).join("uv").join("cache"));
        out.push(PathBuf::from(&local).join("acemusic").join("tmp"));
    }
    if let Ok(home) = std::env::var("HOME").or_else(|_| std::env::var("USERPROFILE")) {
        let h = PathBuf::from(home);
        out.push(h.join(".cache").join("uv"));
        out.push(h.join(".acemusic").join("tmp"));
    }
    out
}

pub fn clean_cache_in(candidates: &[PathBuf]) -> CacheCleanReport {
    let mut freed_bytes = 0u64;
    let mut removed_paths = Vec::new();
    for path in candidates {
        if path.exists() && is_safe_cache_dir(path) {
            let sz = dir_size(path);
            if fs::remove_dir_all(path).is_ok() {
                freed_bytes = freed_bytes.saturating_add(sz);
                removed_paths.push(path.to_string_lossy().into_owned());
            }
        }
    }
    CacheCleanReport {
        freed_bytes,
        removed_paths,
    }
}

pub fn clean_cache() -> CacheCleanReport {
    clean_cache_in(&cache_candidates())
}

#[cfg(test)]
mod tests {
    use super::{clean_cache_in, is_safe_cache_dir};
    use std::{
        fs,
        path::Path,
        time::{SystemTime, UNIX_EPOCH},
    };

    #[test]
    fn rejects_models_and_library_paths() {
        assert!(is_safe_cache_dir(Path::new("/home/u/.cache/uv")));
        assert!(is_safe_cache_dir(Path::new(r"C:\Users\u\AppData\Local\uv\cache")));
        assert!(is_safe_cache_dir(Path::new("/home/u/.acemusic/tmp")));

        assert!(!is_safe_cache_dir(Path::new("/home/u/models")));
        assert!(!is_safe_cache_dir(Path::new("/home/u/models/uv/cache")));
        assert!(!is_safe_cache_dir(Path::new("/home/u/library/acemusic/tmp")));
        assert!(!is_safe_cache_dir(Path::new("/home/u")));
    }

    #[test]
    fn cleans_only_cache_and_preserves_models_and_library() {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("acemusic-cache-test-{nanos}"));
        let cache = root.join(".cache").join("uv");
        let models = root.join("models");
        let library = root.join("library");
        fs::create_dir_all(&cache).unwrap();
        fs::create_dir_all(&models).unwrap();
        fs::create_dir_all(&library).unwrap();
        fs::write(cache.join("wheel.bin"), vec![1u8; 64]).unwrap();
        fs::write(models.join("weights.bin"), b"keep").unwrap();
        fs::write(library.join("song.flac"), b"keep").unwrap();

        let report = clean_cache_in(&[cache.clone(), models.clone(), library.clone()]);
        assert_eq!(report.freed_bytes, 64);
        assert_eq!(report.removed_paths.len(), 1);
        assert!(!cache.exists());
        assert!(models.join("weights.bin").is_file());
        assert!(library.join("song.flac").is_file());

        let _ = fs::remove_dir_all(&root);
    }
}
