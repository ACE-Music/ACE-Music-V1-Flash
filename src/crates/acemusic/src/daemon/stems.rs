//! Stems of a library song: separation through an audio.cpp `sep` model, the files the
//! Studio page plays and the score of each stem.
//!
//! `stems.json` beside the song records the last separation; the stems themselves live
//! in `stems/`. A new separation writes `stems-partial/` and replaces `stems/` only when
//! it has finished, so the page never sees a half-written set.
use super::{
    App,
    api::Reply,
    new_id, saved_settings,
    store::{now, write_json},
};
use anyhow::{Context, Result, bail};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    sync::Arc,
};

const STATE: &str = "stems.json";
const FOLDER: &str = "stems";
const PARTIAL: &str = "stems-partial";

/// Separations running in this process: song ID to whether a cancel was asked for.
#[derive(Default)]
pub(super) struct Running(std::sync::Mutex<HashMap<String, bool>>);

/// A stem name as the executor writes it: also a file name and a URL segment.
pub(super) fn valid_stem(name: &str) -> bool {
    let bytes = name.as_bytes();
    (1..=32).contains(&bytes.len())
        && bytes[0].is_ascii_alphanumeric()
        && bytes
            .iter()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || matches!(b, b'_' | b'-'))
}

/// The part of `/api/sessions/{id}/` that names a stem route.
pub(super) fn valid_action(action: &str) -> bool {
    let Some(rest) = action.strip_prefix("stems") else {
        return false;
    };
    let Some(rest) = rest.strip_prefix('/') else {
        return rest.is_empty();
    };
    if rest == "cancel" {
        return true;
    }
    rest.strip_suffix(".opus")
        .filter(|name| !name.contains('/'))
        .or_else(|| rest.strip_suffix("/score"))
        .or_else(|| export_format(rest).map(|(name, _)| name))
        .is_some_and(valid_stem)
}

/// `NAME/audio.FORMAT`: one track in a download format.
fn export_format(rest: &str) -> Option<(&str, &str)> {
    let (name, file) = rest.split_once('/')?;
    let format = file.strip_prefix("audio.")?;
    super::api::EXPORT_FORMATS
        .contains(&format)
        .then_some((name, format))
}

fn read_state(directory: &Path) -> Value {
    fs::read(directory.join(STATE))
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_else(|| json!({"status": "none"}))
}

/// The last separation of a song, as the page and the CLI read it.
fn state(app: &App, id: &str, directory: &Path) -> Value {
    let mut value = read_state(directory);
    let running = app.separations.0.lock().unwrap().contains_key(id);
    if value["status"] == "running" && !running {
        // The service stopped while this song was being separated.
        value["status"] = json!("failed");
        value["error"] = json!("The service stopped during separation. Separate again");
    }
    if let Some(stems) = value.get_mut("stems").and_then(Value::as_array_mut) {
        for stem in stems {
            let name = stem["name"].as_str().unwrap_or_default().to_owned();
            stem["url"] = json!(format!("/api/sessions/{id}/stems/{name}.opus"));
            stem["export"] = json!(format!("/api/sessions/{id}/stems/{name}/audio"));
            stem["score"] = json!(directory.join(FOLDER).join(format!("{name}.abc")).is_file());
        }
    }
    value
}

fn models_root(app: &App) -> Result<PathBuf> {
    Ok(PathBuf::from(
        app.settings.lock().unwrap()["models"]
            .as_str()
            .context("Missing models directory")?,
    ))
}

/// The tempo and metre the song was made with, for bar-aligned section markers.
fn metadata(app: &App, id: &str) -> Value {
    let store = app.store.lock().unwrap();
    let mut found = json!({});
    let mut since = 0;
    while let Ok(events) = store.events(id, since) {
        if events.is_empty() {
            break;
        }
        for event in events {
            since = event["seq"].as_u64().unwrap_or(since + 1);
            if event["event"] == "metadata" && event["metadata"].is_object() {
                found = event["metadata"].clone();
            }
        }
    }
    found
}

fn start(app: &Arc<App>, id: &str, directory: &Path, data: &Value) -> Result<Value> {
    let job = app.store.lock().unwrap().get(id)?;
    if !matches!(job.status.as_str(), "complete" | "stopped") || job.samples == 0 {
        bail!("Wait until the song has finished");
    }
    let root = models_root(app)?;
    let separators = super::audiocpp::separators(&root);
    let model = match data["model"].as_str() {
        Some(model) => model.to_owned(),
        // One installed model needs no choice.
        None => match separators
            .as_object()
            .map(|list| list.keys().collect::<Vec<_>>())
        {
            Some(names) if names.len() == 1 => names[0].clone(),
            Some(names) if names.is_empty() => {
                bail!("Install an audio.cpp separation model first")
            }
            _ => bail!("Choose a separation model"),
        },
    };
    let preferred = app.launch["audiocpp_version"]
        .as_str()
        .map(String::from)
        .or_else(|| {
            saved_settings()["launch"]["audiocpp_version"]
                .as_str()
                .map(String::from)
        });
    let plan = super::audiocpp::resolve_separator(&root, &model, preferred.as_deref())?;
    {
        let mut running = app.separations.0.lock().unwrap();
        if running.contains_key(id) {
            bail!("This song is already being separated");
        }
        running.insert(id.to_owned(), false);
    }
    let mut record = json!({
        "status": "running",
        "model": model,
        "family": plan["family"],
        "license": plan["license"],
        "version": plan["version"],
        "started": now(),
    });
    // A failed or cancelled run leaves the finished stems in place; keep their record.
    let mut previous = read_state(directory);
    if previous["status"] != "complete" {
        previous = Value::Null;
    } else if let Some(map) = previous.as_object_mut() {
        map.remove("last_attempt");
    }
    if let Err(error) = write_json(&directory.join(STATE), &record) {
        app.separations.0.lock().unwrap().remove(id);
        return Err(error);
    }
    let task = json!({
        "id": id,
        "samples": job.samples,
        "folder": PARTIAL,
        "recipe": plan["recipe"],
        "server": plan["server"],
        "metadata": metadata(app, id),
    });
    let worker = app.clone();
    let song = id.to_owned();
    let folder = directory.to_owned();
    std::thread::spawn(move || {
        let _ = fs::remove_dir_all(folder.join(PARTIAL));
        let result = worker.engine().call("separate", task);
        let cancelled = worker
            .separations
            .0
            .lock()
            .unwrap()
            .get(&song)
            .copied()
            .unwrap_or(false);
        record["finished"] = json!(now());
        match result {
            Ok(reply) if !cancelled => {
                let replaced = (|| -> Result<()> {
                    let target = folder.join(FOLDER);
                    if target.exists() {
                        let old = folder.join(format!("stems-old-{}", new_id()));
                        fs::rename(&target, &old)?;
                        let _ = fs::remove_dir_all(old);
                    }
                    fs::rename(folder.join(PARTIAL), &target)?;
                    Ok(())
                })();
                match replaced {
                    Ok(()) => {
                        record["status"] = json!("complete");
                        for key in ["stems", "scale", "sections", "seconds", "duration"] {
                            record[key] = reply[key].clone();
                        }
                    }
                    Err(error) => {
                        record["status"] = json!("failed");
                        record["error"] = json!(error.to_string());
                    }
                }
            }
            outcome => {
                let _ = fs::remove_dir_all(folder.join(PARTIAL));
                record["status"] = json!(if cancelled { "cancelled" } else { "failed" });
                if let Err(error) = outcome
                    && !cancelled
                {
                    record["error"] = json!(error.to_string());
                }
            }
        }
        if record["status"] != "complete" && previous.is_object() {
            let attempt = json!({"status": record["status"], "model": record["model"],
                "error": record["error"], "finished": record["finished"]});
            record = previous;
            record["last_attempt"] = attempt;
        }
        if folder.is_dir()
            && let Err(error) = write_json(&folder.join(STATE), &record)
        {
            eprintln!("Could not record the separation of {song}: {error}");
        }
        worker.separations.0.lock().unwrap().remove(&song);
    });
    Ok(state(app, id, directory))
}

fn score(app: &App, id: &str, directory: &Path, name: &str, transcribe: bool) -> Result<Value> {
    let cached = directory.join(FOLDER).join(format!("{name}.abc"));
    let timed = directory.join(FOLDER).join(format!("{name}.notes.json"));
    if let Ok(abc) = fs::read_to_string(&cached) {
        let notes = fs::read(&timed)
            .ok()
            .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok())
            .unwrap_or_else(|| json!([]));
        return Ok(json!({"abc": abc, "notes": notes, "source": "sheetsage2", "stem": name}));
    }
    if !transcribe {
        return Ok(json!({"abc": null, "stem": name}));
    }
    let file = directory.join(FOLDER).join(format!("{name}.flac"));
    if !file.is_file() {
        bail!("No stem {name}. Separate the song first");
    }
    let folder = saved_settings()["sheetsage2"]
        .as_str()
        .unwrap_or("")
        .to_owned();
    if folder.is_empty()
        || app
            .engine()
            .call("cover_check", json!({"folder": folder}))?["ready"]
            != true
    {
        bail!("Install SheetSage2 first");
    }
    let job = app.store.lock().unwrap().get(id)?;
    let result = app.engine().call(
        "score",
        json!({
            "id": id,
            "samples": job.samples,
            "folder": folder,
            "stem": format!("{FOLDER}/{name}.flac"),
        }),
    )?;
    let abc = result["abc"].as_str().unwrap_or_default();
    if directory.join(FOLDER).is_dir() {
        fs::write(&timed, serde_json::to_vec(&result["notes"])?)?;
        fs::write(&cached, abc)?;
    }
    Ok(json!({
        "abc": abc,
        "notes": result["notes"],
        "source": "sheetsage2",
        "stem": name,
        "transcribe_seconds": result["transcribe_seconds"],
    }))
}

/// One stem as a download, at the song's level and through the song's listening gain.
fn export(app: &App, id: &str, directory: &Path, name: &str, format: &str) -> Result<Reply> {
    let record = read_state(directory);
    let track = format!("{FOLDER}/{name}.opus");
    if record["status"] != "complete" || !directory.join(&track).is_file() {
        bail!("No stem {name}. Separate the song first");
    }
    let job = app.store.lock().unwrap().get(id)?;
    let filename = format!("export-{}.{format}", new_id());
    app.engine().call(
        "track_export",
        json!({
            "id": id,
            "samples": job.samples,
            "track": track,
            "scale": record["scale"],
            "gain": record["gain"],
            "format": format,
            "file": filename,
        }),
    )?;
    let mut reply = Reply::file(
        directory.join(filename),
        super::api::export_media(format),
        true,
    );
    let title = job.song["title"].as_str().unwrap_or(&id[..8]);
    let encoded = percent_encoding::utf8_percent_encode(
        &format!("{title} - {name}"),
        percent_encoding::NON_ALPHANUMERIC,
    )
    .to_string();
    reply.download = Some(format!(
        "attachment; filename=\"acemusic-{}-{name}.{format}\"; filename*=UTF-8''{encoded}.{format}",
        &id[..8]
    ));
    Ok(reply)
}

/// `/api/sessions/{id}/stems...` for a song in the library.
pub(super) fn route(
    app: &Arc<App>,
    method: &str,
    id: &str,
    action: &str,
    data: &Value,
) -> Result<Reply> {
    let directory = app.root.join(id);
    // Reject unknown songs the same way as the other song routes.
    app.store.lock().unwrap().get(id)?;
    let rest = action.strip_prefix("stems").unwrap_or_default();
    let rest = rest.strip_prefix('/').unwrap_or(rest);
    match (method, rest) {
        ("GET", "") => {
            let mut value = state(app, id, &directory);
            if let Ok(root) = models_root(app) {
                value["models"] = super::audiocpp::separators(&root);
            }
            value["transcription"] = json!(
                saved_settings()["sheetsage2"]
                    .as_str()
                    .is_some_and(|folder| !folder.is_empty())
            );
            Reply::json(value)
        }
        ("POST", "") => Reply::json(start(app, id, &directory, data)?),
        ("POST", "cancel") => {
            let asked = match app.separations.0.lock().unwrap().get_mut(id) {
                Some(flag) => {
                    *flag = true;
                    true
                }
                None => false,
            };
            if asked {
                app.engine().call("separate_cancel", json!({}))?;
            }
            Reply::json(json!({"cancelled": asked}))
        }
        (method, file) if file.ends_with(".opus") && !file.contains('/') && method == "GET" => {
            let path = directory.join(FOLDER).join(file);
            if !path.is_file() {
                bail!("Not found");
            }
            Ok(Reply::file(path, "audio/ogg", false))
        }
        (method, file) if method == "GET" && export_format(file).is_some() => {
            let (name, format) = export_format(file).unwrap();
            export(app, id, &directory, name, format)
        }
        (method, file) if file.ends_with("/score") => {
            let name = file.trim_end_matches("/score");
            Reply::json(score(app, id, &directory, name, method == "POST")?)
        }
        _ => bail!("Not found"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stem_routes_accept_only_plain_names() {
        for action in [
            "stems",
            "stems/cancel",
            "stems/vocals.opus",
            "stems/drums/score",
            "stems/other_2.opus",
            "stems/bass/audio.m4a",
            "stems/bass/audio.wav",
            "stems/bass/audio.opus",
        ] {
            assert!(valid_action(action), "{action}");
        }
        for action in [
            "stems/",
            "stemsx",
            "stems/../song.json",
            "stems/Vocals.opus",
            "stems/a b.opus",
            "stems/vocals.wav",
            "stems/vocals.flac",
            "stems/vocals/audio.aac",
            "stems/vocals/audio",
            "stems/../audio.wav",
            "stems/.opus",
            "stems/vocals/score/x",
            "stems/-x.opus",
        ] {
            assert!(!valid_action(action), "{action}");
        }
    }
}
