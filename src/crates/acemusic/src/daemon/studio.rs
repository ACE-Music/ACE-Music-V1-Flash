//! LRC forced lyrics alignment and persistence routes.

use super::{App, api::Reply, new_id, valid_id, write_atomic};
use anyhow::{Context, Result, bail};
use serde_json::{Value, json};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
    process::Stdio,
    sync::Arc,
};

fn run_studio_python(op: &str, payload: &Value) -> Result<Value> {
    let mut command = crate::service::python_command();
    command
        .args(["-m", "acemusic.studio", op])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = command
        .spawn()
        .context("Cannot start Python for Studio helper; set ACEMUSIC_PYTHON")?;
    if let Some(mut stdin) = child.stdin.take() {
        let encoded = serde_json::to_vec(payload)?;
        stdin.write_all(&encoded)?;
    }
    let output = child.wait_with_output()?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        if let Ok(err_json) = serde_json::from_slice::<Value>(&output.stderr)
            && let Some(msg) = err_json["error"].as_str()
        {
            bail!("{msg}");
        }
        let trimmed = stderr.trim();
        bail!(
            "{}",
            if trimmed.is_empty() {
                format!("Studio helper '{op}' failed with status {}", output.status)
            } else {
                trimmed.to_string()
            }
        );
    }
    serde_json::from_slice(&output.stdout).context("Invalid JSON from Studio helper")
}

fn is_cache_fresh(dir: &Path, cache: &Path) -> bool {
    let Ok(cache_mtime) = fs::metadata(cache).and_then(|m| m.modified()) else {
        return false;
    };
    if let Ok(src_mtime) = fs::metadata(dir.join("audio.f32")).and_then(|m| m.modified())
        && cache_mtime < src_mtime
    {
        return false;
    }
    true
}

fn ensure_full_wav(app: &Arc<App>, id: &str) -> Result<PathBuf> {
    let job = app.get_session(id)?;
    let dir = app.root.join(id);
    let cache = dir.join("studio-cache.wav");
    if is_cache_fresh(&dir, &cache) {
        return Ok(cache);
    }
    if job.samples == 0 {
        bail!("This version has no audio yet");
    }
    let tmp = format!("studio-cache.{}.wav", new_id());
    app.engine().call(
        "export",
        json!({"id": id, "samples": job.samples, "format": "wav", "file": tmp}),
    )?;
    let tmp_path = dir.join(&tmp);
    if !cache.is_file() {
        fs::rename(&tmp_path, &cache).or_else(|_| {
            fs::copy(&tmp_path, &cache)?;
            let _ = fs::remove_file(&tmp_path);
            Ok::<_, anyhow::Error>(())
        })?;
    } else {
        let _ = fs::remove_file(&tmp_path);
    }
    Ok(cache)
}

pub(super) fn dispatch(
    app: &Arc<App>,
    method: &str,
    path: &str,
    _headers: &axum::http::HeaderMap,
    data: &Value,
) -> Result<Option<Reply>> {
    if !path.starts_with("/api/studio") {
        return Ok(None);
    }

    if method == "GET" && let Some(id) = path.strip_prefix("/api/studio/session/") {
        if !valid_id(id) {
            bail!("Not found");
        }
        let _ = app.get_session(id)?;
        let dir = app.root.join(id);
        let lrc = fs::read_to_string(dir.join("lyrics.lrc")).ok();
        return Ok(Some(Reply::json(json!({ "lrc": lrc }))?));
    }

    let reply = match (method, path) {
        ("POST", "/api/studio/save-lyrics") => {
            let id = data["id"].as_str().unwrap_or("").trim();
            if !valid_id(id) {
                bail!("Invalid session id");
            }
            let _ = app.get_session(id)?;
            let lrc_path = app.root.join(id).join("lyrics.lrc");
            let lrc = data["lrc"].as_str().unwrap_or("");
            if lrc.trim().is_empty() {
                let _ = fs::remove_file(&lrc_path);
            } else {
                write_atomic(&lrc_path, |f| Ok(f.write_all(lrc.as_bytes())?))?;
            }
            Reply::json(json!({"ok": true}))?
        }
        ("POST", "/api/studio/align-lyrics") => {
            let id = data["id"].as_str().unwrap_or("").trim();
            if !valid_id(id) {
                bail!("Invalid session id");
            }
            let dir = app.root.join(id);
            if !dir.join("audio.f32").is_file() {
                let _ = ensure_full_wav(app, id)?;
            }
            let res = run_studio_python(
                "align_lyrics",
                &json!({
                    "version_dir": dir,
                    "raw_lyrics": data["lyrics"].as_str(),
                }),
            )?;
            Reply::json(res)?
        }
        _ => return Ok(None),
    };

    Ok(Some(reply))
}
