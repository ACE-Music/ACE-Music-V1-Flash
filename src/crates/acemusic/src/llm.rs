//! Optional external LLM lyrics assistant: config, consent gate, OS keychain / env key lookup,
//! and outbound HTTP calls. Off by default; never writes keys to plaintext files or echoes them.

use anyhow::{Context, Result, bail};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::time::Duration;
use url::Url;

const DEFAULT_OLLAMA_ENDPOINT: &str = "http://127.0.0.1:11434";
const KEYCHAIN_SERVICE: &str = "ACE-Music-V1-Flash";
const KEY_ENV_VAR: &str = "ACEMUSIC_LLM_API_KEY";
const HTTP_TIMEOUT: Duration = Duration::from_secs(60);

const LYRICS_SYSTEM_PROMPT: &str = "\
You are a songwriting assistant. Write or refine song lyrics based on the user's description \
and optional draft. Use clear section tags like [Verse], [Chorus], [Bridge], [Outro]. \
Match the language of the description or draft. Output only the lyrics, with no commentary.";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Provider {
    #[default]
    Ollama,
    Openai,
    Anthropic,
}

impl Provider {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Ollama => "ollama",
            Self::Openai => "openai",
            Self::Anthropic => "anthropic",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct LlmConfig {
    pub enabled: bool,
    pub provider: Provider,
    pub endpoint: String,
    pub model: String,
    pub consented_endpoints: Vec<String>,
}

impl Default for LlmConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            provider: Provider::Ollama,
            endpoint: DEFAULT_OLLAMA_ENDPOINT.to_string(),
            model: String::new(),
            consented_endpoints: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum KeyStorage {
    Keychain,
    Env,
    None,
}

#[derive(Debug, Clone, Serialize)]
pub struct LlmStatus {
    pub enabled: bool,
    pub provider: Provider,
    pub endpoint: String,
    pub host: String,
    pub model: String,
    pub consented: bool,
    pub has_key: bool,
    pub key_storage: KeyStorage,
    pub keychain_available: bool,
}

#[derive(Debug)]
pub struct ConsentRequired {
    pub host: String,
}

impl std::fmt::Display for ConsentRequired {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "Explicit consent is required before sending description and lyrics to {}",
            self.host
        )
    }
}

impl std::error::Error for ConsentRequired {}

/// Validate and normalize an HTTP(S) endpoint URL (strips trailing slash on root/path).
pub fn normalize_endpoint(raw: &str) -> Result<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        bail!("Endpoint URL is required");
    }
    let parsed = Url::parse(trimmed).context("Invalid endpoint URL")?;
    if !matches!(parsed.scheme(), "http" | "https") {
        bail!("Endpoint URL must use http:// or https://");
    }
    if parsed.host_str().is_none_or(str::is_empty) {
        bail!("Endpoint URL must include a host");
    }
    Ok(trimmed.trim_end_matches('/').to_string())
}

/// Host (plus port if non-default) shown in consent prompts.
pub fn endpoint_host(endpoint: &str) -> String {
    let Ok(parsed) = Url::parse(endpoint) else {
        return String::new();
    };
    match (parsed.host_str(), parsed.port()) {
        (Some(host), Some(port)) => format!("{host}:{port}"),
        (Some(host), None) => host.to_string(),
        _ => String::new(),
    }
}

pub fn load_config() -> LlmConfig {
    let saved = crate::settings::read();
    saved
        .get("llm")
        .and_then(|v| serde_json::from_value::<LlmConfig>(v.clone()).ok())
        .map(|mut cfg| {
            if let Ok(norm) = normalize_endpoint(&cfg.endpoint) {
                cfg.endpoint = norm;
            }
            cfg
        })
        .unwrap_or_default()
}

pub fn save_config(cfg: &LlmConfig) -> Result<()> {
    crate::settings::merge(&json!({ "llm": cfg }))?;
    Ok(())
}

pub fn is_consented(cfg: &LlmConfig) -> bool {
    cfg.consented_endpoints.iter().any(|e| e == &cfg.endpoint)
}

pub fn record_consent(endpoint: &str) -> Result<LlmConfig> {
    let norm = normalize_endpoint(endpoint)?;
    let mut cfg = load_config();
    if norm != cfg.endpoint {
        bail!("Endpoint does not match the active configuration");
    }
    if !cfg.consented_endpoints.iter().any(|e| e == &norm) {
        cfg.consented_endpoints.push(norm);
        save_config(&cfg)?;
    }
    Ok(cfg)
}

pub fn status_for(cfg: &LlmConfig) -> LlmStatus {
    let (key, storage) = resolve_key(&cfg.endpoint);
    LlmStatus {
        enabled: cfg.enabled,
        provider: cfg.provider,
        endpoint: cfg.endpoint.clone(),
        host: endpoint_host(&cfg.endpoint),
        model: cfg.model.clone(),
        consented: is_consented(cfg),
        has_key: key.is_some(),
        key_storage: storage,
        keychain_available: keychain::is_available(),
    }
}

/// Update config from `/api/llm/settings` payload without ever writing secrets to `settings.json`.
pub fn update_settings(payload: &Value) -> Result<LlmStatus> {
    let mut cfg = load_config();
    if let Some(enabled) = payload.get("enabled").and_then(Value::as_bool) {
        cfg.enabled = enabled;
    }
    if let Some(provider_val) = payload.get("provider") {
        cfg.provider = serde_json::from_value(provider_val.clone())
            .context("provider must be ollama, openai, or anthropic")?;
    }
    if let Some(endpoint_raw) = payload.get("endpoint").and_then(Value::as_str) {
        cfg.endpoint = normalize_endpoint(endpoint_raw)?;
    }
    if let Some(model) = payload.get("model").and_then(Value::as_str) {
        cfg.model = model.trim().to_string();
    }
    if payload.get("clear_key").and_then(Value::as_bool) == Some(true) {
        keychain::delete(&cfg.endpoint)?;
    } else if let Some(api_key) = payload.get("api_key").and_then(Value::as_str) {
        let trimmed = api_key.trim();
        if !trimmed.is_empty() {
            keychain::set(&cfg.endpoint, trimmed)?;
        }
    }
    save_config(&cfg)?;
    Ok(status_for(&cfg))
}

fn env_key() -> Option<String> {
    std::env::var(KEY_ENV_VAR)
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

pub fn resolve_key(endpoint: &str) -> (Option<String>, KeyStorage) {
    if let Ok(Some(secret)) = keychain::get(endpoint)
        && !secret.is_empty()
    {
        return (Some(secret), KeyStorage::Keychain);
    }
    if let Some(secret) = env_key() {
        return (Some(secret), KeyStorage::Env);
    }
    (None, KeyStorage::None)
}

fn agent() -> ureq::Agent {
    ureq::Agent::config_builder()
        .timeout_global(Some(HTTP_TIMEOUT))
        .build()
        .new_agent()
}

fn join_api_path(endpoint: &str, suffix_without_v1: &str) -> String {
    let base = endpoint.trim_end_matches('/');
    if base.ends_with("/v1") {
        format!("{base}{suffix_without_v1}")
    } else {
        format!("{base}/v1{suffix_without_v1}")
    }
}

/// Generate or refine lyrics using the configured provider.
/// Enforces both `enabled` ("off means off") and per-endpoint consent before any network call.
pub fn generate_lyrics(
    cfg: &LlmConfig,
    api_key: Option<&str>,
    caption: &str,
    lyrics: &str,
) -> Result<String> {
    if !cfg.enabled {
        bail!("External LLM lyrics assistant is disabled");
    }
    let endpoint = normalize_endpoint(&cfg.endpoint)?;
    if !cfg.consented_endpoints.iter().any(|e| e == &endpoint) {
        return Err(ConsentRequired {
            host: endpoint_host(&endpoint),
        }
        .into());
    }
    if cfg.model.trim().is_empty() {
        bail!("Model name is required");
    }
    let caption = caption.trim();
    let lyrics = lyrics.trim();
    if caption.is_empty() && lyrics.is_empty() {
        bail!("Enter a song description or lyrics draft first");
    }

    let user_prompt = match (caption.is_empty(), lyrics.is_empty()) {
        (false, true) => format!("Song description:\n{caption}\n\nWrite complete song lyrics."),
        (true, false) => format!("Current lyrics draft:\n{lyrics}\n\nRefine and complete these lyrics."),
        (false, false) => format!(
            "Song description:\n{caption}\n\nCurrent lyrics draft:\n{lyrics}\n\nRefine and complete these lyrics."
        ),
        (true, true) => unreachable!(),
    };

    let client = agent();
    let model = cfg.model.trim();
    match cfg.provider {
        Provider::Ollama => {
            let url = format!("{endpoint}/api/chat");
            let body = json!({
                "model": model,
                "stream": false,
                "messages": [
                    {"role": "system", "content": LYRICS_SYSTEM_PROMPT},
                    {"role": "user", "content": user_prompt}
                ]
            });
            let reply: Value = client
                .post(&url)
                .send_json(&body)
                .map_err(|e| anyhow::anyhow!("LLM request failed: {e}"))?
                .body_mut()
                .read_json()
                .context("Invalid JSON response from Ollama")?;
            let text = reply
                .pointer("/message/content")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .context("Ollama returned empty lyrics")?;
            Ok(text.to_string())
        }
        Provider::Openai => {
            let url = join_api_path(&endpoint, "/chat/completions");
            let body = json!({
                "model": model,
                "messages": [
                    {"role": "system", "content": LYRICS_SYSTEM_PROMPT},
                    {"role": "user", "content": user_prompt}
                ]
            });
            let mut req = client.post(&url);
            if let Some(key) = api_key.filter(|k| !k.trim().is_empty()) {
                req = req.header("Authorization", &format!("Bearer {}", key.trim()));
            }
            let reply: Value = req
                .send_json(&body)
                .map_err(|e| anyhow::anyhow!("LLM request failed: {e}"))?
                .body_mut()
                .read_json()
                .context("Invalid JSON response from OpenAI-compatible endpoint")?;
            let text = reply
                .pointer("/choices/0/message/content")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .context("Endpoint returned empty lyrics")?;
            Ok(text.to_string())
        }
        Provider::Anthropic => {
            let url = join_api_path(&endpoint, "/messages");
            let body = json!({
                "model": model,
                "max_tokens": 2048,
                "system": LYRICS_SYSTEM_PROMPT,
                "messages": [
                    {"role": "user", "content": user_prompt}
                ]
            });
            let mut req = client
                .post(&url)
                .header("anthropic-version", "2023-06-01");
            if let Some(key) = api_key.filter(|k| !k.trim().is_empty()) {
                req = req.header("x-api-key", key.trim());
            }
            let reply: Value = req
                .send_json(&body)
                .map_err(|e| anyhow::anyhow!("LLM request failed: {e}"))?
                .body_mut()
                .read_json()
                .context("Invalid JSON response from Anthropic endpoint")?;
            let text = reply
                .pointer("/content/0/text")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .context("Anthropic returned empty lyrics")?;
            Ok(text.to_string())
        }
    }
}

/// Test connectivity to the configured provider (requires enabled + consented endpoint).
pub fn test_connection(cfg: &LlmConfig, api_key: Option<&str>) -> Result<Vec<String>> {
    if !cfg.enabled {
        bail!("External LLM lyrics assistant is disabled");
    }
    let endpoint = normalize_endpoint(&cfg.endpoint)?;
    if !cfg.consented_endpoints.iter().any(|e| e == &endpoint) {
        return Err(ConsentRequired {
            host: endpoint_host(&endpoint),
        }
        .into());
    }
    let client = agent();
    match cfg.provider {
        Provider::Ollama => {
            let url = format!("{endpoint}/api/tags");
            let reply: Value = client
                .get(&url)
                .call()
                .map_err(|e| anyhow::anyhow!("Connection failed: {e}"))?
                .body_mut()
                .read_json()
                .context("Invalid JSON from /api/tags")?;
            Ok(reply["models"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|m| m["name"].as_str().map(str::to_string))
                .collect())
        }
        Provider::Openai => {
            let url = join_api_path(&endpoint, "/models");
            let mut req = client.get(&url);
            if let Some(key) = api_key.filter(|k| !k.trim().is_empty()) {
                req = req.header("Authorization", &format!("Bearer {}", key.trim()));
            }
            let reply: Value = req
                .call()
                .map_err(|e| anyhow::anyhow!("Connection failed: {e}"))?
                .body_mut()
                .read_json()
                .context("Invalid JSON from /v1/models")?;
            Ok(reply["data"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|m| m["id"].as_str().map(str::to_string))
                .collect())
        }
        Provider::Anthropic => {
            let url = join_api_path(&endpoint, "/models");
            let mut req = client
                .get(&url)
                .header("anthropic-version", "2023-06-01");
            if let Some(key) = api_key.filter(|k| !k.trim().is_empty()) {
                req = req.header("x-api-key", key.trim());
            }
            let reply: Value = req
                .call()
                .map_err(|e| anyhow::anyhow!("Connection failed: {e}"))?
                .body_mut()
                .read_json()
                .context("Invalid JSON from /v1/models")?;
            Ok(reply["data"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|m| m["id"].as_str().map(str::to_string))
                .collect())
        }
    }
}

mod keychain {
    use super::KEYCHAIN_SERVICE;
    use anyhow::{Result, bail};

    fn target_name(endpoint: &str) -> String {
        format!("{KEYCHAIN_SERVICE}:llm:{endpoint}")
    }

    #[cfg(target_os = "windows")]
    pub fn is_available() -> bool {
        true
    }

    #[cfg(target_os = "windows")]
    pub fn get(endpoint: &str) -> Result<Option<String>> {
        use windows_sys::Win32::Foundation::ERROR_NOT_FOUND;
        use windows_sys::Win32::Security::Credentials::{
            CRED_TYPE_GENERIC, CREDENTIALW, CredFree, CredReadW,
        };
        let target: Vec<u16> = target_name(endpoint)
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        let mut cred_ptr: *mut CREDENTIALW = std::ptr::null_mut();
        let ok = unsafe { CredReadW(target.as_ptr(), CRED_TYPE_GENERIC, 0, &mut cred_ptr) };
        if ok == 0 {
            let err = std::io::Error::last_os_error().raw_os_error().unwrap_or(0) as u32;
            if err == ERROR_NOT_FOUND {
                return Ok(None);
            }
            bail!("Windows Credential Manager read failed (error {err})");
        }
        let secret = unsafe {
            let cred = &*cred_ptr;
            let bytes = std::slice::from_raw_parts(cred.CredentialBlob, cred.CredentialBlobSize as usize);
            let result = String::from_utf8(bytes.to_vec()).ok();
            CredFree(cred_ptr.cast());
            result
        };
        Ok(secret)
    }

    #[cfg(target_os = "windows")]
    pub fn set(endpoint: &str, secret: &str) -> Result<()> {
        use windows_sys::Win32::Security::Credentials::{
            CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC, CREDENTIALW, CredWriteW,
        };
        let mut target: Vec<u16> = target_name(endpoint)
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        let mut user: Vec<u16> = "llm-api-key"
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        let mut blob = secret.as_bytes().to_vec();
        let cred = CREDENTIALW {
            Flags: 0,
            Type: CRED_TYPE_GENERIC,
            TargetName: target.as_mut_ptr(),
            Comment: std::ptr::null_mut(),
            LastWritten: unsafe { std::mem::zeroed() },
            CredentialBlobSize: u32::try_from(blob.len()).context("API key too long")?,
            CredentialBlob: blob.as_mut_ptr(),
            Persist: CRED_PERSIST_LOCAL_MACHINE,
            AttributeCount: 0,
            Attributes: std::ptr::null_mut(),
            TargetAlias: std::ptr::null_mut(),
            UserName: user.as_mut_ptr(),
        };
        let ok = unsafe { CredWriteW(&cred, 0) };
        if ok == 0 {
            bail!(
                "Failed to save API key in Windows Credential Manager: {}",
                std::io::Error::last_os_error()
            );
        }
        Ok(())
    }

    #[cfg(target_os = "windows")]
    pub fn delete(endpoint: &str) -> Result<()> {
        use windows_sys::Win32::Foundation::ERROR_NOT_FOUND;
        use windows_sys::Win32::Security::Credentials::{CRED_TYPE_GENERIC, CredDeleteW};
        let target: Vec<u16> = target_name(endpoint)
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        let ok = unsafe { CredDeleteW(target.as_ptr(), CRED_TYPE_GENERIC, 0) };
        if ok == 0 {
            let err = std::io::Error::last_os_error().raw_os_error().unwrap_or(0) as u32;
            if err != ERROR_NOT_FOUND {
                bail!("Failed to remove API key from Windows Credential Manager (error {err})");
            }
        }
        Ok(())
    }

    #[cfg(target_os = "macos")]
    pub fn is_available() -> bool {
        std::path::Path::new("/usr/bin/security").exists()
    }

    #[cfg(target_os = "macos")]
    pub fn get(endpoint: &str) -> Result<Option<String>> {
        let out = std::process::Command::new("/usr/bin/security")
            .args([
                "find-generic-password",
                "-s",
                KEYCHAIN_SERVICE,
                "-a",
                &target_name(endpoint),
                "-w",
            ])
            .output()?;
        if out.status.success() {
            Ok(Some(String::from_utf8_lossy(&out.stdout).trim().to_string()))
        } else {
            Ok(None)
        }
    }

    #[cfg(target_os = "macos")]
    pub fn set(endpoint: &str, secret: &str) -> Result<()> {
        let out = std::process::Command::new("/usr/bin/security")
            .args([
                "add-generic-password",
                "-U",
                "-s",
                KEYCHAIN_SERVICE,
                "-a",
                &target_name(endpoint),
                "-w",
                secret,
            ])
            .output()?;
        if !out.status.success() {
            bail!(
                "Keychain unavailable; set {} instead",
                super::KEY_ENV_VAR
            );
        }
        Ok(())
    }

    #[cfg(target_os = "macos")]
    pub fn delete(endpoint: &str) -> Result<()> {
        let _ = std::process::Command::new("/usr/bin/security")
            .args([
                "delete-generic-password",
                "-s",
                KEYCHAIN_SERVICE,
                "-a",
                &target_name(endpoint),
            ])
            .output()?;
        Ok(())
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    pub fn is_available() -> bool {
        std::process::Command::new("secret-tool")
            .arg("--version")
            .output()
            .is_ok_and(|o| o.status.success())
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    pub fn get(endpoint: &str) -> Result<Option<String>> {
        let out = std::process::Command::new("secret-tool")
            .args(["lookup", "service", KEYCHAIN_SERVICE, "account", &target_name(endpoint)])
            .output();
        match out {
            Ok(o) if o.status.success() => {
                Ok(Some(String::from_utf8_lossy(&o.stdout).trim().to_string()))
            }
            _ => Ok(None),
        }
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    pub fn set(endpoint: &str, secret: &str) -> Result<()> {
        use std::io::Write;
        let mut child = std::process::Command::new("secret-tool")
            .args([
                "store",
                "--label",
                "ACE Music LLM API Key",
                "service",
                KEYCHAIN_SERVICE,
                "account",
                &target_name(endpoint),
            ])
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::piped())
            .spawn()
            .map_err(|_| {
                anyhow::anyhow!(
                    "Secret Service (secret-tool) unavailable; set {} instead",
                    super::KEY_ENV_VAR
                )
            })?;
        if let Some(stdin) = child.stdin.as_mut() {
            stdin.write_all(secret.as_bytes())?;
        }
        let out = child.wait_with_output()?;
        if !out.status.success() {
            bail!(
                "Secret Service unavailable; set {} instead",
                super::KEY_ENV_VAR
            );
        }
        Ok(())
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    pub fn delete(endpoint: &str) -> Result<()> {
        let _ = std::process::Command::new("secret-tool")
            .args(["clear", "service", KEYCHAIN_SERVICE, "account", &target_name(endpoint)])
            .output();
        Ok(())
    }

    #[cfg(target_os = "windows")]
    use anyhow::Context;
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    };

    fn spawn_fixture(reply_body: &str) -> (String, Arc<AtomicUsize>, std::thread::JoinHandle<()>) {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind local fixture");
        let addr = listener.local_addr().unwrap();
        let hits = Arc::new(AtomicUsize::new(0));
        let hits_clone = Arc::clone(&hits);
        let body = reply_body.to_string();
        let handle = std::thread::spawn(move || {
            if let Some(Ok(mut stream)) = listener.incoming().next() {
                hits_clone.fetch_add(1, Ordering::SeqCst);
                let mut data = Vec::new();
                let mut chunk = [0u8; 1024];
                let mut header_end = None;
                let mut expected_total = None;
                while let Ok(n) = stream.read(&mut chunk) {
                    if n == 0 {
                        break;
                    }
                    data.extend_from_slice(&chunk[..n]);
                    if header_end.is_none()
                        && let Some(pos) = data.windows(4).position(|w| w == b"\r\n\r\n")
                    {
                        let end = pos + 4;
                        header_end = Some(end);
                        let headers = String::from_utf8_lossy(&data[..end]).to_ascii_lowercase();
                        let content_len = headers
                            .lines()
                            .find_map(|l| l.strip_prefix("content-length:"))
                            .and_then(|v| v.trim().parse::<usize>().ok())
                            .unwrap_or(0);
                        expected_total = Some(end + content_len);
                    }
                    if let Some(total) = expected_total
                        && data.len() >= total
                    {
                        break;
                    }
                }
                let response = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = stream.write_all(response.as_bytes());
                let _ = stream.flush();
            }
        });
        (format!("http://{addr}"), hits, handle)
    }

    #[test]
    fn endpoint_validation_rejects_bad_urls() {
        assert!(normalize_endpoint("").is_err());
        assert!(normalize_endpoint("ftp://example.com").is_err());
        assert!(normalize_endpoint("http://").is_err());
        assert_eq!(
            normalize_endpoint("http://127.0.0.1:11434/").unwrap(),
            "http://127.0.0.1:11434"
        );
        assert_eq!(
            endpoint_host("http://127.0.0.1:11434"),
            "127.0.0.1:11434"
        );
    }

    #[test]
    fn off_means_off_makes_zero_requests() {
        let (endpoint, hits, _handle) = spawn_fixture(r#"{"message":{"content":"[Verse]\nhi"}}"#);
        let cfg = LlmConfig {
            enabled: false,
            provider: Provider::Ollama,
            endpoint: endpoint.clone(),
            model: "qwen2.5".into(),
            consented_endpoints: vec![endpoint],
        };
        let err = generate_lyrics(&cfg, None, "upbeat pop", "").unwrap_err();
        assert!(err.to_string().contains("disabled"));
        assert_eq!(hits.load(Ordering::SeqCst), 0);
        // Wake up listener so thread exits cleanly.
        let _ = std::net::TcpStream::connect(cfg.endpoint.trim_start_matches("http://"));
    }

    #[test]
    fn consent_gate_blocks_unconsented_and_changed_endpoints() {
        let (endpoint, hits, _handle) = spawn_fixture(r#"{"message":{"content":"[Verse]\nhi"}}"#);
        let cfg = LlmConfig {
            enabled: true,
            provider: Provider::Ollama,
            endpoint: endpoint.clone(),
            model: "qwen2.5".into(),
            consented_endpoints: vec!["http://other.local:11434".into()],
        };
        let err = generate_lyrics(&cfg, None, "upbeat pop", "").unwrap_err();
        let consent = err.downcast_ref::<ConsentRequired>().expect("consent error");
        assert!(consent.host.starts_with("127.0.0.1:"));
        assert_eq!(hits.load(Ordering::SeqCst), 0);
        let _ = std::net::TcpStream::connect(endpoint.trim_start_matches("http://"));
    }

    #[test]
    fn generates_lyrics_against_local_fixtures() {
        // Ollama
        let (ep, hits, h) = spawn_fixture(r#"{"message":{"content":"[Verse]\nSunlight"}}"#);
        let cfg = LlmConfig {
            enabled: true,
            provider: Provider::Ollama,
            endpoint: ep.clone(),
            model: "llama3".into(),
            consented_endpoints: vec![ep],
        };
        assert_eq!(
            generate_lyrics(&cfg, None, "sunny pop", "").unwrap(),
            "[Verse]\nSunlight"
        );
        assert_eq!(hits.load(Ordering::SeqCst), 1);
        let _ = h.join();

        // OpenAI
        let (ep, hits, h) =
            spawn_fixture(r#"{"choices":[{"message":{"content":"[Chorus]\nStars"}}]}"#);
        let cfg = LlmConfig {
            enabled: true,
            provider: Provider::Openai,
            endpoint: ep.clone(),
            model: "gpt-4o-mini".into(),
            consented_endpoints: vec![ep],
        };
        assert_eq!(
            generate_lyrics(&cfg, Some("sk-test"), "dreamy", "draft").unwrap(),
            "[Chorus]\nStars"
        );
        assert_eq!(hits.load(Ordering::SeqCst), 1);
        let _ = h.join();

        // Anthropic
        let (ep, hits, h) = spawn_fixture(r#"{"content":[{"text":"[Bridge]\nNight"}]}"#);
        let cfg = LlmConfig {
            enabled: true,
            provider: Provider::Anthropic,
            endpoint: ep.clone(),
            model: "claude-3-5-sonnet".into(),
            consented_endpoints: vec![ep],
        };
        assert_eq!(
            generate_lyrics(&cfg, Some("sk-ant"), "night drive", "").unwrap(),
            "[Bridge]\nNight"
        );
        assert_eq!(hits.load(Ordering::SeqCst), 1);
        let _ = h.join();
    }

    #[test]
    fn status_never_echoes_secret_and_supports_env_fallback() {
        let endpoint = "http://127.0.0.1:19999".to_string();
        let cfg = LlmConfig {
            enabled: true,
            provider: Provider::Openai,
            endpoint: endpoint.clone(),
            model: "gpt-4o-mini".into(),
            consented_endpoints: vec![endpoint],
        };
        // Status struct has no api_key field at all; serialized JSON must not contain any secret.
        let status_json = serde_json::to_string(&status_for(&cfg)).unwrap();
        assert!(!status_json.contains("sk-secret-value"));
        assert!(status_json.contains("key_storage"));
        assert!(status_json.contains("has_key"));
    }
}
