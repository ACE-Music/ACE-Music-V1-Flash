//! Captions: what is said in a project, written down by a model on this computer.
//!
//! What is heard is the mix of the clips somebody speaks in, so the times of the words are
//! already those of the film. The page brings that sound itself and puts the lines on the
//! timeline, where they can be undone like any change; for an agent the stage makes the sound
//! and the service places the lines. The lyrics of a song are not heard again: they are its own,
//! with the times its page shows (timed_lyrics.rs).
use super::{
    App, api::Reply, audiocpp, new_id, project_make, project_pace, projects, stage, stems,
    timed_lyrics, visuals,
};
use anyhow::{Context, Result, ensure};
use serde_json::{Value, json};
use std::{fs, path::Path, sync::Arc};

/// Lines placed in one change; a long film takes several.
const LINES: usize = 400;
/// How the stems are called that somebody sings in, as in `sings` of project-hear.js.
const VOICES: [&str; 3] = ["vocal", "singing", "lead"];
/// Samples in a second of a project.
const RATE: f64 = 48000.0;

pub(super) fn route(app: &Arc<App>, method: &str, project: &str, data: &Value) -> Result<Reply> {
    let folder = app.projects().join(project);
    ensure!(folder.join(projects::FILE).is_file(), "Not found");
    let models = project_make::models(app)?;
    if method == "GET" {
        return Reply::json(json!({
            "models": audiocpp::tools(&models, "asr"), "engine": audiocpp::engine_installed(),
        }));
    }
    if let Some(job) = data["cancel"].as_str() {
        return Reply::json(app.engine().call("speak_cancel", json!({"job": job}))?);
    }
    let what = data["what"].as_str().unwrap_or("speech");
    ensure!(
        ["speech", "lyrics"].contains(&what),
        "'what' is speech or lyrics"
    );
    let language = &data["language"];
    ensure!(
        language.is_null()
            || language.as_str().is_some_and(|name| {
                (1..=32).contains(&name.len())
                    && name.bytes().all(|b| b.is_ascii_alphabetic() || b == b' ')
            }),
        "'language' is its English name, such as Chinese"
    );
    // An agent may name a clip by the beginning of its id.
    let mut clips = data["clips"].clone();
    if let Some(wanted) = clips.as_array_mut() {
        let saved = projects::read(&folder)?;
        for name in wanted {
            let short = name.as_str().filter(|name| name.len() > 3);
            let found = saved["project"]["clips"]
                .as_array()
                .into_iter()
                .flatten()
                .find(|clip| {
                    short.is_some_and(|short| {
                        clip["id"].as_str().is_some_and(|id| id.starts_with(short))
                    })
                })
                .with_context(|| format!("There is no clip {name}"))?;
            *name = found["id"].clone();
        }
    }
    let given = data["file"].as_str();
    if what == "lyrics" && given.is_none() && data["model"].is_null() {
        let saved = projects::read(&folder)?;
        if let Some(mut heard) = own_lyrics(app, &saved["project"], &clips)? {
            place(&folder, project, data, &mut heard)?;
            return Reply::json(heard);
        }
    }
    let model = match data["model"].as_str() {
        Some(model) => model.to_owned(),
        None => audiocpp::usual(&models, "asr")
            .context("Install a lyrics transcription model first: `acemusic download` lists them, and Settings, Models has them too")?,
    };
    let plan = audiocpp::resolve_tool(&models, &model, "asr", project_make::build(app).as_deref())?;
    let path = match given {
        Some(name) => {
            ensure!(
                visuals::media_kind(name) == Some("audio") && name.ends_with(".wav"),
                "'file' is a WAV file added to the project"
            );
            let path = visuals::media_path(&folder, name);
            ensure!(path.is_file(), "Not found");
            path
        }
        None => {
            let sound = stage::voice(project, &projects::read(&folder)?, what == "lyrics", &clips)?;
            ensure!(!sound.is_empty(), "Nobody can be heard in these clips");
            let path = visuals::media_path(&folder, &format!("{}.wav", new_id()));
            fs::create_dir_all(path.parent().unwrap())?;
            fs::write(&path, sound)?;
            path
        }
    };
    let job = data["job"].as_str().map_or_else(new_id, str::to_owned);
    let held = app.take_card();
    let heard = app.engine().call(
        "listen",
        json!({"job": job, "recipe": plan["recipe"], "server": plan["server"], "file": path, "language": language}),
    );
    drop(held);
    let _ = fs::remove_file(&path);
    let mut heard = heard?;
    heard["model"] = json!(model);
    if given.is_none() {
        place(&folder, project, data, &mut heard)?;
    }
    Reply::json(heard)
}

/// The lyrics of the songs in a project, in the time of the film, when everybody who sings in it is
/// a song with lyrics of its own. A song whose lyrics have no times yet is listened to for them,
/// as on its page. `None` leaves it to the recognizer, such as for an upload without lyrics.
fn own_lyrics(app: &Arc<App>, project: &Value, wanted: &Value) -> Result<Option<Value>> {
    let singers = singers(project, wanted);
    let mut lines = Vec::new();
    let mut model = Value::Null;
    for clip in &singers {
        let source = &clip["source"];
        let Some(song) = source["id"].as_str() else {
            return Ok(None);
        };
        let mut state = timed_lyrics::state(app, song)?;
        if state["sung"] == 0 {
            return Ok(None);
        }
        if state["lines"].as_array().is_none_or(Vec::is_empty) {
            let recognizer = audiocpp::usual(&project_make::models(app)?, "asr");
            if !state["track"].is_null() || recognizer.is_none() {
                return Ok(None);
            }
            stems::listen_out(app, song)?;
            state = timed_lyrics::state(app, song)?;
        }
        // Another voice may sing other words.
        if source["kind"] == "stem" && source["stem"] != state["source"] {
            return Ok(None);
        }
        lines.extend(shown(clip, &state["lines"]));
        model = state["model"].take();
    }
    if lines.is_empty() {
        return Ok(None);
    }
    lines.sort_by(|a, b| {
        let start = |line: &Value| line["start"].as_f64().unwrap_or(0.0);
        start(a).total_cmp(&start(b))
    });
    let text: Vec<&str> = lines
        .iter()
        .filter_map(|line| line["text"].as_str())
        .collect();
    Ok(Some(
        json!({"text": text.join("\n"), "lines": lines, "model": model}),
    ))
}

/// The clips somebody sings in and that are heard: of a song with stems the voice is enough.
fn singers(project: &Value, wanted: &Value) -> Vec<Value> {
    let list = |name: &str| project[name].as_array().cloned().unwrap_or_default();
    let tracks: Vec<Value> = (list("tracks").into_iter())
        .filter(|track| track["kind"] == "sound")
        .collect();
    let alone = tracks.iter().any(|track| track["solo"] == true);
    let heard = |clip: &Value| {
        tracks.iter().any(|track| {
            track["id"] == clip["track"]
                && if alone {
                    track["solo"] == true
                } else {
                    track["mute"] != true
                }
        })
    };
    let wanted = wanted.as_array();
    let clips: Vec<Value> = (list("clips").into_iter())
        .filter(|clip| clip["off"] != true && heard(clip))
        .filter(|clip| wanted.is_none_or(|ids| ids.contains(&clip["id"])))
        .filter(|clip| match clip["source"]["kind"].as_str() {
            // What is inside a compound clip is for the recognizer.
            Some("song" | "compound" | "compoundsound") => true,
            // Nobody sings in the drums.
            Some("stem") => (clip["source"]["stem"].as_str())
                .is_some_and(|stem| VOICES.iter().any(|voice| stem.starts_with(voice))),
            _ => false,
        })
        .collect();
    let voice = |clip: &Value| {
        clip["source"]["stem"]
            .as_str()
            .is_some_and(|stem| stem.starts_with("vocals"))
    };
    if clips.iter().any(voice) {
        clips.into_iter().filter(voice).collect()
    } else {
        clips
    }
}

/// The lines of a song that a clip plays, at the time of the film and for as long as they are
/// seen: until the next one, two seconds at most.
fn shown(clip: &Value, lines: &Value) -> Vec<Value> {
    let number = |name: &str| clip[name].as_f64().unwrap_or(0.0);
    let (begin, from, length) = (number("start"), number("from"), number("length"));
    let pace = project_pace::Pace::of(clip);
    let at =
        |seconds: &Value| begin + pace.played_at(seconds.as_f64().unwrap_or(0.0) * RATE - from);
    let lines = lines.as_array().map_or(&[][..], Vec::as_slice);
    (lines.iter().enumerate())
        .filter_map(|(index, line)| {
            let start = at(&line["start"]).max(begin);
            let next = lines
                .get(index + 1)
                .map_or(f64::MAX, |line| at(&line["start"]));
            let end = (at(&line["end"]) + 2.0 * RATE)
                .min(next)
                .min(begin + length);
            let words: Vec<Value> = (line["words"].as_array().into_iter().flatten())
                .map(|word| json!([(at(&word[0]) - start).round().max(0.0) as i64, word[1]]))
                .collect();
            (end - start >= RATE / 20.0).then(|| {
                json!({"start": start / RATE, "end": end / RATE, "text": line["text"],
                    "words": words, "song": clip["source"]["id"]})
            })
        })
        .collect()
}

/// Put the lines on a text track of their own, and with `clear` take the older ones away. Lyrics
/// of a song take the place of those it had there.
fn place(folder: &Path, project: &str, data: &Value, heard: &mut Value) -> Result<()> {
    let lines = heard["lines"].as_array().cloned().unwrap_or_default();
    ensure!(!lines.is_empty(), "No voice was heard");
    let by = projects::writer(data);
    let ops = written(&projects::read(folder)?["project"], &lines, data);
    for part in ops.chunks(LINES) {
        let change = json!({"ops": part, "by": by, "note": "Captions"});
        let done = projects::edits(folder, project, &change, &|source| Ok(source.clone()))?;
        heard["revision"] = done["revision"].clone();
    }
    Ok(())
}

/// The changes that put the lines there. Lyrics that take the place of older ones look like them
/// and lie where they did, as on the page (`withLyrics` of project-lines.js).
fn written(project: &Value, lines: &[Value], data: &Value) -> Vec<Value> {
    let list = |name: &str| project[name].as_array().into_iter().flatten();
    let locked = |clip: &Value| {
        list("tracks").any(|track| track["id"] == clip["track"] && track["locked"] == true)
    };
    let mut ops = Vec::new();
    let over = |clip: &Value, line: &Value| {
        let (start, length) = (clip["start"].as_f64(), clip["length"].as_f64());
        let (start, end) = (
            start.unwrap_or(0.0),
            start.unwrap_or(0.0) + length.unwrap_or(0.0),
        );
        clip["source"]["song"].is_string()
            && clip["source"]["song"] == line["song"]
            && start < line["end"].as_f64().unwrap_or(0.0) * RATE
            && end > line["start"].as_f64().unwrap_or(0.0) * RATE
    };
    let sung: Vec<&Value> = list("clips")
        .filter(|clip| !locked(clip) && lines.iter().any(|line| over(clip, line)))
        .collect();
    let old: Vec<&Value> = list("clips")
        .filter(|clip| data["clear"] == true && clip["source"]["caption"] == true)
        .chain(sung.iter().copied())
        .map(|clip| &clip["id"])
        .collect();
    if !old.is_empty() {
        ops.push(json!({"op": "remove", "clip": old}));
    }
    let first = new_id()[..12].to_owned();
    for (index, line) in lines.iter().enumerate() {
        let number = |name: &str| line[name].as_f64().unwrap_or(0.0);
        let mut op = json!({
            "op": "place", "start": number("start"),
            "length": ((number("end") - number("start")) * 1000.0).floor().max(100.0) / 1000.0,
            "source": {"kind": "text", "text": line["text"], "style": "caption", "caption": true}, "y": 0.34,
        });
        if line["song"].is_string() {
            op["source"] = json!({"kind": "text", "text": line["text"], "style": "sing",
                "words": line["words"], "song": line["song"]});
        }
        if let Some(first) = sung.first() {
            for (name, value) in first["source"].as_object().into_iter().flatten() {
                if !["kind", "text", "words", "song"].contains(&name.as_str()) {
                    op["source"][name] = value.clone();
                }
            }
            for name in ["x", "y", "scale", "angle", "opacity"] {
                if let Some(value) = first.get(name) {
                    op[name] = value.clone();
                }
            }
            op["track"] = first["track"].clone();
        } else if index == 0 {
            op["id"] = json!(first);
            op["track"] = json!("new");
            op["track_name"] = data["track_name"]
                .as_str()
                .map_or_else(|| json!("Captions"), |name| json!(name));
        } else {
            op["track"] = json!(format!("with:{first}"));
        }
        ops.push(op);
    }
    ops
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_lyrics_of_a_song_lie_where_its_clip_plays_them() {
        let lines = json!([
            {"start": 1.0, "end": 3.0, "text": "one two", "words": [[1.0, "one"], [2.0, "two"]]},
            {"start": 3.5, "end": 5.0, "text": "three", "words": [[3.5, "three"]]},
            {"start": 20.0, "end": 21.0, "text": "far", "words": [[20.0, "far"]]},
        ]);
        let clip = |speed: f64, length: f64| {
            json!({"start": 480_000, "from": 72_000, "length": length * RATE, "speed": speed,
                "source": {"kind": "song", "id": "s"}})
        };
        let found = |clip: &Value| -> Vec<(f64, f64, Value)> {
            (shown(clip, &lines).iter())
                .map(|line| {
                    let time =
                        |name: &str| (line[name].as_f64().unwrap() * 1000.0).round() / 1000.0;
                    (time("start"), time("end"), line["words"].clone())
                })
                .collect()
        };
        // The song lies at 10 s and is played from its second 1.5 on, as in the page's own test.
        assert_eq!(
            found(&clip(1.0, 8.0)),
            [
                (10.0, 12.0, json!([[0, "one"], [24_000, "two"]])),
                (12.0, 15.5, json!([[0, "three"]])),
            ]
        );
        // Twice as fast, everything comes in half the time.
        assert_eq!(found(&clip(2.0, 4.0))[1].0, 11.0);
    }

    #[test]
    fn newer_lyrics_take_the_place_and_the_look_of_the_older_ones() {
        let lines =
            [json!({"start": 1.0, "end": 3.0, "text": "one", "words": [[0, "one"]], "song": "s"})];
        let none = json!({"tracks": [], "clips": []});
        let fresh = written(&none, &lines, &Value::Null);
        assert_eq!(fresh.len(), 1);
        assert_eq!(fresh[0]["track"], "new");
        let text = |id: &str, track: &str, song: &str| {
            json!({"id": id, "track": track, "start": 48_000, "length": 96_000, "y": 0.1,
                "source": {"kind": "text", "text": "old", "style": "neon", "look": {"size": 0.1}, "song": song}})
        };
        let mut project = json!({
            "tracks": [{"id": "t"}, {"id": "u"}],
            "clips": [text("own1", "t", "s"), text("other", "u", "z")],
        });
        let ops = written(&project, &lines, &Value::Null);
        assert_eq!(ops[0], json!({"op": "remove", "clip": ["own1"]}));
        assert_eq!((&ops[1]["track"], &ops[1]["y"]), (&json!("t"), &json!(0.1)));
        assert_eq!(
            ops[1]["source"],
            json!({"kind": "text", "text": "one", "style": "neon", "look": {"size": 0.1},
                "words": [[0, "one"]], "song": "s"})
        );
        project["tracks"][0]["locked"] = json!(true);
        let ops = written(&project, &lines, &Value::Null);
        assert_eq!(
            (ops.len(), &ops[0]["track"]),
            (1, &json!("new")),
            "a locked track stays"
        );
    }

    #[test]
    fn who_sings_in_a_project() {
        let clip = |id: &str, track: &str, source: Value| json!({"id": id, "track": track, "source": source});
        let mut project = json!({
            "tracks": [{"id": "a", "kind": "sound"}, {"id": "b", "kind": "sound"}, {"id": "p", "kind": "picture"}],
            "clips": [
                clip("song", "a", json!({"kind": "song", "id": "s"})),
                clip("drums", "b", json!({"kind": "stem", "id": "s", "stem": "drums"})),
                clip("theme", "p", json!({"kind": "theme", "id": "tunnel"})),
                clip("speech", "b", json!({"kind": "audio"})),
            ],
        });
        let ids = |project: &Value, wanted: &Value| -> Vec<String> {
            (singers(project, wanted).iter())
                .map(|clip| clip["id"].as_str().unwrap().to_owned())
                .collect()
        };
        assert_eq!(ids(&project, &Value::Null), ["song"]);
        assert_eq!(ids(&project, &json!(["song"])), ["song"]);
        project["tracks"][0]["mute"] = json!(true);
        assert!(ids(&project, &Value::Null).is_empty());
        project["clips"][1]["source"]["stem"] = json!("vocals");
        project["tracks"][0]["mute"] = json!(false);
        assert_eq!(
            ids(&project, &Value::Null),
            ["drums"],
            "the voice alone is enough"
        );
        project["clips"][1]["off"] = json!(true);
        assert_eq!(ids(&project, &Value::Null), ["song"]);
    }
}
