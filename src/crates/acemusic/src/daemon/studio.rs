//! Cached audio playback and OGG/M4A export routes.

use super::{App, api::Reply, new_id, valid_id};
use anyhow::{Context, Result, bail};
use axum::http::HeaderMap;
use serde_json::{Value, json};
use std::{
    fs,
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    process::Stdio,
    sync::Arc,
};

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
) -> Result<Option<Reply>> {
    if method != "GET" || !path.starts_with("/api/studio/audio/") {
        return Ok(None);
    }
    let Some(rest) = path.strip_prefix("/api/studio/audio/") else {
        return Ok(None);
    };
    let Some((id, fmt)) = rest.split_once('/') else {
        return Ok(None);
    };
    if !valid_id(id) {
        return Ok(None);
    }

    if fmt == "playback" {
        let job = app.get_session(id)?;
        if job.samples == 0 {
            bail!("This version has no audio yet");
        }
        let dir = app.root.join(id);
        let cache = dir.join("studio-cache.mp3");
        if is_cache_fresh(&dir, &cache) {
            return Ok(Some(file_with_range(cache, "audio/mpeg", headers)?));
        }
        let raw = dir.join("audio.f32");
        if let Ok(meta) = fs::metadata(&raw) {
            let expected = job.samples.saturating_mul(8);
            if meta.len() >= expected && expected > 0 {
                if meta.len() == expected {
                    return Ok(Some(Reply::file(raw, "application/octet-stream", false)));
                }
                let mut f = fs::File::open(&raw)?;
                let mut buf = vec![0u8; expected as usize];
                f.read_exact(&mut buf)?;
                let mut reply = Reply::json(Value::Null)?;
                reply.status = 200;
                reply.media = "application/octet-stream".into();
                reply.body = buf;
                return Ok(Some(reply));
            }
        }
    }

    if matches!(fmt, "ogg" | "m4a" | "wav" | "mp3" | "flac" | "playback") {
        let fmt = if fmt == "playback" { "mp3" } else { fmt };
        let dir = app.root.join(id);
        let cache = dir.join(format!("studio-cache.{fmt}"));
        if !is_cache_fresh(&dir, &cache) {
            if matches!(fmt, "ogg" | "m4a") {
                let wav = ensure_full_wav(app, id)?;
                let tmp = dir.join(format!("studio-cache.{}.{fmt}", new_id()));
                let mut cmd = std::process::Command::new("ffmpeg");
                cmd.args(["-y", "-i"])
                    .arg(&wav)
                    .args(if fmt == "ogg" {
                        ["-c:a", "libvorbis", "-q:a", "6"]
                    } else {
                        ["-c:a", "aac", "-b:a", "192k"]
                    })
                    .arg(&tmp);
                let status = cmd
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .status()
                    .context("ffmpeg is required for ogg/m4a transcoding")?;
                if !status.success() || !tmp.is_file() {
                    let _ = fs::remove_file(&tmp);
                    bail!("ffmpeg transcoding to {fmt} failed");
                }
                fs::rename(&tmp, &cache)?;
            } else {
                let job = app.get_session(id)?;
                if job.samples == 0 {
                    bail!("This version has no audio yet");
                }
                let tmp_name = format!("studio-cache.{}.{fmt}", new_id());
                app.engine().call(
                    "export",
                    json!({"id": id, "samples": job.samples, "format": fmt, "file": tmp_name}),
                )?;
                let tmp = dir.join(&tmp_name);
                if !cache.is_file() {
                    fs::rename(&tmp, &cache)?;
                } else {
                    let _ = fs::remove_file(&tmp);
                }
            }
        }
        let media = match fmt {
            "mp3" => "audio/mpeg",
            "wav" => "audio/wav",
            "flac" => "audio/flac",
            "ogg" => "audio/ogg",
            "m4a" => "audio/mp4",
            _ => "application/octet-stream",
        };
        return Ok(Some(file_with_range(cache, media, headers)?));
    }

    Ok(None)
}
