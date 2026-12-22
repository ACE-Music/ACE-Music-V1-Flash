//! Partial audio patching routes for "Regenerate from point".

use super::{App, api::Reply, new_id, valid_id};
use anyhow::{Context, Result, bail};
use axum::http::HeaderMap;
use serde_json::{Value, json};
use std::{
    fs,
    io::{Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    process::Stdio,
    sync::Arc,
    time::{SystemTime, UNIX_EPOCH},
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

fn parse_range_header(headers: &HeaderMap, total_len: u64) -> Option<(u64, u64)> {
    let raw = headers.get("range")?.to_str().ok()?;
    let spec = raw.strip_prefix("bytes=")?;
    let (start_s, end_s) = spec.split_once('-')?;
    if total_len == 0 {
        return None;
    }
    if start_s.is_empty() {
        let suffix: u64 = end_s.parse().ok()?;
        if suffix == 0 {
            return None;
        }
        let start = total_len.saturating_sub(suffix);
        return Some((start, total_len - 1));
    }
    let start: u64 = start_s.parse().ok()?;
    let end = if end_s.is_empty() {
        total_len - 1
    } else {
        end_s.parse::<u64>().ok()?.min(total_len - 1)
    };
    if start <= end && start < total_len {
        Some((start, end))
    } else {
        None
    }
}

fn file_with_range(path: PathBuf, media: &str, headers: &HeaderMap) -> Result<Reply> {
    let meta = fs::metadata(&path)?;
    let total = meta.len();
    if let Some((start, end)) = parse_range_header(headers, total) {
        let count = (end - start + 1) as usize;
        let mut f = fs::File::open(&path)?;
        f.seek(SeekFrom::Start(start))?;
        let mut buf = vec![0u8; count];
        f.read_exact(&mut buf)?;
        let mut reply = Reply::json(Value::Null)?;
        reply.status = 206;
        reply.media = media.into();
        reply.body = buf;
        reply.extra_headers = vec![
            ("Accept-Ranges".into(), "bytes".into()),
            (
                "Content-Range".into(),
                format!("bytes {start}-{end}/{total}"),
            ),
        ];
        return Ok(reply);
    }
    let mut reply = Reply::file(path, media, false);
    reply.extra_headers = vec![("Accept-Ranges".into(), "bytes".into())];
    Ok(reply)
}

pub(super) fn dispatch(
    app: &Arc<App>,
    method: &str,
    path: &str,
    headers: &HeaderMap,
    data: &Value,
) -> Result<Option<Reply>> {
    if !path.starts_with("/api/studio") {
        return Ok(None);
    }

    if method == "GET" && let Some(rest) = path.strip_prefix("/api/studio/audio/patch/") {
        let Some((dst_id, patch_id)) = rest.split_once('/') else {
            bail!("Not found");
        };
        if !valid_id(dst_id) || !valid_id(patch_id) {
            bail!("Not found");
        }
        let wav = app
            .root
            .join(dst_id)
            .join("studio-patches")
            .join(format!("{patch_id}.wav"));
        if !wav.is_file() {
            bail!("Not found");
        }
        return Ok(Some(file_with_range(wav, "audio/wav", headers)?));
    }

    if method == "POST" && path == "/api/studio/audio/patch" {
        let dst_id = data["dst_id"].as_str().unwrap_or("").trim();
        let src_id = data["src_id"].as_str().unwrap_or(dst_id).trim();
        if !valid_id(dst_id) || !valid_id(src_id) {
            bail!("Invalid session id");
        }
        let dst_wav = ensure_full_wav(app, dst_id)?;
        let src_wav = if src_id == dst_id {
            dst_wav.clone()
        } else {
            ensure_full_wav(app, src_id)?
        };
        let patch_id = format!(
            "p{}",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_millis())
                .unwrap_or(0)
        );
        let patch_dir = app.root.join(dst_id).join("studio-patches");
        fs::create_dir_all(&patch_dir)?;
        let out_wav = patch_dir.join(format!("{patch_id}.wav"));
        let mut info = run_studio_python(
            "audio_patch",
            &json!({
                "dst_wav": dst_wav,
                "src_wav": src_wav,
                "out_wav": out_wav,
                "dst_start": data["dst_start"].as_f64().unwrap_or(0.0),
                "dst_end": data["dst_end"].as_f64().unwrap_or(0.0),
                "src_start": data["src_start"].as_f64().or_else(|| data["dst_start"].as_f64()).unwrap_or(0.0),
                "src_end": data.get("src_end").and_then(Value::as_f64),
                "offset_ms": data["offset_ms"].as_f64().unwrap_or(0.0),
                "crossfade_ms": data["crossfade_ms"].as_f64().unwrap_or(30.0),
                "gain_db": data["gain_db"].as_f64().unwrap_or(0.0),
                "match_loudness": data["match_loudness"].as_bool().unwrap_or(false),
            }),
        )?;
        if let Ok(entries) = fs::read_dir(&patch_dir) {
            let mut files: Vec<(SystemTime, PathBuf)> = entries
                .filter_map(Result::ok)
                .map(|e| e.path())
                .filter(|p| p.extension().and_then(|s| s.to_str()) == Some("wav"))
                .filter_map(|p| {
                    fs::metadata(&p)
                        .and_then(|m| m.modified())
                        .ok()
                        .map(|t| (t, p))
                })
                .collect();
            files.sort_by_key(|a| std::cmp::Reverse(a.0));
            for (_, stale) in files.into_iter().skip(12) {
                let _ = fs::remove_file(stale);
            }
        }
        if let Some(obj) = info.as_object_mut() {
            obj.insert("patch_id".into(), json!(patch_id));
            obj.insert("dst_id".into(), json!(dst_id));
            obj.insert("src_id".into(), json!(src_id));
            obj.insert(
                "url".into(),
                json!(format!("/api/studio/audio/patch/{dst_id}/{patch_id}")),
            );
        }
        return Ok(Some(Reply::json(info)?));
    }

    Ok(None)
}
