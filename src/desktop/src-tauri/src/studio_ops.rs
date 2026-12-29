//! Sanitized desktop diagnostics export.

use serde_json::{Value, json};
use std::{
    fs,
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};

const SENSITIVE_QUERY_KEYS: &[&str] = &[
    "token",
    "access_token",
    "api_key",
    "apikey",
    "key",
    "secret",
    "password",
    "auth",
];

/// Redacts userinfo credentials and sensitive query tokens in a URL string.
pub fn sanitize_url(raw: &str) -> String {
    let Ok(mut parsed) = url::Url::parse(raw.trim()) else {
        return raw.to_string();
    };
    if !parsed.username().is_empty() || parsed.password().is_some() {
        let _ = parsed.set_username("***");
        let _ = parsed.set_password(Some("***"));
    }
    let pairs: Vec<(String, String)> = parsed
        .query_pairs()
        .map(|(k, v)| {
            let lower = k.to_ascii_lowercase();
            if SENSITIVE_QUERY_KEYS.contains(&lower.as_str()) && !v.is_empty() {
                (k.into_owned(), "***".to_string())
            } else {
                (k.into_owned(), v.into_owned())
            }
        })
        .collect();
    if !pairs.is_empty() {
        parsed.query_pairs_mut().clear().extend_pairs(pairs);
    }
    parsed.to_string()
}

/// Replaces occurrences of the user's home directory path with `~`.
pub fn redact_home_path(raw: &str, home: Option<&str>) -> String {
    let Some(home_dir) = home.filter(|s| !s.is_empty()) else {
        return raw.to_string();
    };
    let trimmed = home_dir.trim_end_matches(['/', '\\']);
    if trimmed.is_empty() {
        return raw.to_string();
    }
    let mut out = raw.replace(trimmed, "~");
    let fwd = trimmed.replace('\\', "/");
    if fwd != trimmed {
        out = out.replace(&fwd, "~");
    }
    out
}

pub fn sanitize_env_value(key: &str, val: &str, home: Option<&str>) -> String {
    let url_redacted = if key.contains("PROXY")
        || key.contains("ENDPOINT")
        || key.contains("URL")
        || val.contains("://")
    {
        sanitize_url(val)
    } else {
        val.to_string()
    };
    redact_home_path(&url_redacted, home)
}

pub fn build_diagnostics_report<'a>(
    env_vars: impl IntoIterator<Item = (&'a str, String)>,
    home: Option<&str>,
) -> Value {
    let mut env_summary = serde_json::Map::new();
    for (key, val) in env_vars {
        env_summary.insert(key.into(), json!(sanitize_env_value(key, &val, home)));
    }
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    json!({
        "generated_at": ts,
        "version": env!("CARGO_PKG_VERSION"),
        "os": std::env::consts::OS,
        "arch": std::env::consts::ARCH,
        "env": env_summary,
    })
}

pub fn export_diagnostics(dest: &Path) -> anyhow::Result<Value> {
    let home = std::env::var("HOME")
        .or_else(|_| std::env::var("USERPROFILE"))
        .ok();
    let keys = [
        "HTTP_PROXY",
        "HTTPS_PROXY",
        "ACEMUSIC_MODEL_SOURCE",
        "ACEMUSIC_PYTHON",
        "HF_ENDPOINT",
        "UV_INDEX_URL",
    ];
    let vars: Vec<(&str, String)> = keys
        .into_iter()
        .filter_map(|k| std::env::var(k).ok().map(|v| (k, v)))
        .collect();
    let report = build_diagnostics_report(vars, home.as_deref());
    fs::write(dest, serde_json::to_vec_pretty(&report)?)?;
    Ok(json!({"path": dest.to_string_lossy(), "ok": true}))
}

#[cfg(test)]
mod tests {
    use super::{build_diagnostics_report, redact_home_path, sanitize_url};

    #[test]
    fn redacts_proxy_credentials() {
        assert_eq!(
            sanitize_url("http://alice:s3cr3t@127.0.0.1:7890"),
            "http://***:***@127.0.0.1:7890/"
        );
        assert_eq!(
            sanitize_url("http://127.0.0.1:7890"),
            "http://127.0.0.1:7890/"
        );
    }

    #[test]
    fn redacts_url_tokens() {
        assert_eq!(
            sanitize_url("https://mirror.example.com/hf?token=hf_secret123&rev=main"),
            "https://mirror.example.com/hf?token=***&rev=main"
        );
        assert_eq!(
            sanitize_url("https://idx.example.com/simple?api_key=abc999"),
            "https://idx.example.com/simple?api_key=***"
        );
    }

    #[test]
    fn redacts_home_path() {
        assert_eq!(
            redact_home_path(r"C:\Users\alice\.acemusic\python.exe", Some(r"C:\Users\alice\")),
            r"~\.acemusic\python.exe"
        );
        assert_eq!(
            redact_home_path("/home/alice/.cache/uv", Some("/home/alice")),
            "~/.cache/uv"
        );
    }

    #[test]
    fn report_redacts_proxy_token_and_home() {
        let report = build_diagnostics_report(
            [
                ("HTTPS_PROXY", "http://bob:hunter2@127.0.0.1:7890".to_string()),
                ("HF_ENDPOINT", "https://hf.example.com?token=my_secret_tok".to_string()),
                ("ACEMUSIC_PYTHON", "/home/bob/.venv/bin/python".to_string()),
            ],
            Some("/home/bob"),
        );
        let serialized = report.to_string();
        assert!(!serialized.contains("hunter2"));
        assert!(!serialized.contains("my_secret_tok"));
        assert!(!serialized.contains("/home/bob"));
        assert_eq!(report["env"]["HTTPS_PROXY"], "http://***:***@127.0.0.1:7890/");
        assert_eq!(report["env"]["HF_ENDPOINT"], "https://hf.example.com/?token=***");
        assert_eq!(report["env"]["ACEMUSIC_PYTHON"], "~/.venv/bin/python");
    }
}
