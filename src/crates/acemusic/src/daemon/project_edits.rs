//! Changes to a project in the words of an editor: cut here, move that after this one, take it
//! out and close the gap. An agent sends a few of them together; all are made or none, and it is
//! told what became of every clip it named. Times are seconds, or the place of another clip.
//!
//! These are the operations of the page (`src/web/project-edit.js`). Where the page would quietly
//! find another place for a clip under a person's hand, an agent hears what is in the way.
use super::new_id;
use anyhow::{Context, Result, bail, ensure};
use serde_json::{Map, Value, json};
use std::collections::{BTreeMap, BTreeSet, HashMap};

const RATE: f64 = 48000.0;
const SHORTEST: u64 = 2400;
/// Seconds as an agent reads them have three decimals; edges this near to each other are meant to touch.
const NEAR: u64 = 480;
/// How many changes one request may hold.
const MOST: usize = 500;
/// The program of a code clip.
const CODE: usize = 200_000;

/// Numbers a clip may have, with their limits.
const LOOKS: [(&str, f64, f64); 10] = [
    ("volume", 0.0, 4.0),
    ("x", -4.0, 4.0),
    ("y", -4.0, 4.0),
    ("scale", 0.01, 20.0),
    ("angle", -3600.0, 3600.0),
    ("opacity", 0.0, 1.0),
    ("bright", 0.0, 4.0),
    ("contrast", 0.0, 4.0),
    ("color", 0.0, 4.0),
    ("speed", 0.25, 4.0),
];
/// What a sound has no use for.
const PICTURE_ONLY: [&str; 12] = [
    "x", "y", "scale", "angle", "opacity", "bright", "contrast", "color", "fit", "enter", "crop",
    "behind",
];
/// Words a clip may have.
const CHOICES: [(&str, &[&str]); 2] = [
    ("fit", &["fill", "whole"]),
    ("enter", &["dissolve", "slide", "rise", "wipe", "zoom"]),
];
const STYLES: [&str; 7] = [
    "title", "caption", "outline", "sing", "neon", "serif", "type",
];

/// What the changes did.
#[derive(Default)]
pub(super) struct Done {
    /// The names given with `as`, and the ids they stand for.
    pub made: BTreeMap<String, Vec<String>>,
    /// Clips and tracks the request named: somebody else's newer change to one is a conflict.
    pub named: BTreeSet<String>,
    pub notes: Vec<String>,
}

/// Finds what a source needs to be played: the length of a song, the address of a file.
pub(super) type Resolve<'a> = &'a dyn Fn(&Value) -> Result<Value>;

struct Desk<'a> {
    project: &'a mut Value,
    resolve: Resolve<'a>,
    done: Done,
}

fn whole(clip: &Value, field: &str) -> u64 {
    clip[field].as_u64().unwrap_or(0)
}
fn end(clip: &Value) -> u64 {
    whole(clip, "start") + whole(clip, "length")
}
fn speed(clip: &Value) -> f64 {
    clip["speed"].as_f64().unwrap_or(1.0)
}
fn seconds(samples: u64) -> f64 {
    (samples as f64 / RATE * 1000.0).round() / 1000.0
}
fn samples(seconds: f64) -> u64 {
    (seconds.max(0.0) * RATE).round() as u64
}

/// What a clip's source is decides the kind of track it lies on.
pub(super) fn track_kind(source: &Value) -> Option<&'static str> {
    Some(match source["kind"].as_str()? {
        "text" => "text",
        "theme" | "image" | "video" | "code" => "picture",
        "song" | "stem" | "audio" => "sound",
        _ => return None,
    })
}
/// The length of a source that has an end of its own.
fn total(clip: &Value) -> Option<u64> {
    let ends = matches!(
        clip["source"]["kind"].as_str(),
        Some("video" | "song" | "stem" | "audio")
    );
    clip["source"]["length"].as_u64().filter(|_| ends)
}

/// Fades never meet inside a clip.
fn fit_fades(clip: &mut Value) {
    let length = whole(clip, "length");
    let (rise, fall) = (whole(clip, "fadeIn"), whole(clip, "fadeOut"));
    if rise + fall > length {
        clip["fadeIn"] = json!(rise.min(length));
        clip["fadeOut"] = json!(fall.min(length - rise.min(length)));
    }
}

/// Keys keep their place in the picture when the start of the clip moves.
fn shift_keys(clip: &mut Value, by: i64) {
    for list in clip["keys"]
        .as_object_mut()
        .into_iter()
        .flat_map(|keys| keys.values_mut())
    {
        for key in list.as_array_mut().into_iter().flatten() {
            key[0] = json!(key[0].as_i64().unwrap_or(0) + by);
        }
    }
}

impl Desk<'_> {
    fn clips(&self) -> &Vec<Value> {
        self.project["clips"].as_array().unwrap()
    }
    fn clips_mut(&mut self) -> &mut Vec<Value> {
        self.project["clips"].as_array_mut().unwrap()
    }
    fn tracks(&self) -> &Vec<Value> {
        self.project["tracks"].as_array().unwrap()
    }
    fn clip(&self, id: &str) -> &Value {
        self.clips().iter().find(|clip| clip["id"] == id).unwrap()
    }
    fn clip_mut(&mut self, id: &str) -> &mut Value {
        self.clips_mut()
            .iter_mut()
            .find(|clip| clip["id"] == id)
            .unwrap()
    }
    fn track(&self, id: &str) -> &Value {
        self.tracks()
            .iter()
            .find(|track| track["id"] == id)
            .unwrap()
    }
    fn row(&self, track: &str) -> Vec<&Value> {
        let mut row: Vec<_> = self
            .clips()
            .iter()
            .filter(|clip| clip["track"] == track)
            .collect();
        row.sort_by_key(|clip| whole(clip, "start"));
        row
    }

    /// The ids behind a name: an id, the beginning of one, or `$name` for something made before.
    fn find(&mut self, list: &str, name: &Value) -> Result<Vec<String>> {
        if let Some(names) = name.as_array() {
            let mut found = Vec::new();
            for name in names {
                for id in self.find(list, name)? {
                    if !found.contains(&id) {
                        found.push(id);
                    }
                }
            }
            ensure!(!found.is_empty(), "Name at least one of the {list}");
            return Ok(found);
        }
        let name = name
            .as_str()
            .filter(|name| !name.is_empty())
            .with_context(|| format!("Name one of the {list} by its id"))?;
        if let Some(made) = name.strip_prefix('$') {
            return self
                .done
                .made
                .get(made)
                .cloned()
                .with_context(|| format!("Nothing was made as '{made}' before this"));
        }
        let all: Vec<&str> = self.project[list]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|item| item["id"].as_str())
            .collect();
        let found: Vec<&str> = match all.iter().find(|id| **id == name) {
            Some(id) => vec![id],
            None => all.into_iter().filter(|id| id.starts_with(name)).collect(),
        };
        let kind = &list[..list.len() - 1];
        let id = match found[..] {
            [id] => id.to_owned(),
            [] => bail!("There is no {kind} {name}; read the project again"),
            _ => bail!("More than one {kind} begins with {name}"),
        };
        self.done.named.insert(format!("{list}/{id}"));
        Ok(vec![id])
    }
    fn one(&mut self, list: &str, name: &Value) -> Result<String> {
        let found = self.find(list, name)?;
        ensure!(found.len() == 1, "Name one of the {list}, not several");
        Ok(found.into_iter().next().unwrap())
    }

    /// The clips an operation is about, with those that move together with them.
    fn chosen(&mut self, op: &Value) -> Result<Vec<String>> {
        let name = if op["clips"].is_null() {
            &op["clip"]
        } else {
            &op["clips"]
        };
        let mut ids = self.find("clips", name)?;
        if op["alone"] != true {
            let links: Vec<Value> = ids
                .iter()
                .map(|id| self.clip(id)["link"].clone())
                .filter(|link| !link.is_null())
                .collect();
            let more: Vec<String> = self
                .clips()
                .iter()
                .filter(|clip| links.contains(&clip["link"]))
                .filter_map(|clip| clip["id"].as_str())
                .filter(|id| !ids.iter().any(|known| known == id))
                .map(str::to_owned)
                .collect();
            ids.extend(more);
        }
        for id in &ids {
            self.open_track(self.clip(id)["track"].as_str().unwrap_or(""))?;
        }
        Ok(ids)
    }
    fn open_track(&self, id: &str) -> Result<()> {
        ensure!(
            self.track(id)["locked"] != true,
            "Track {id} is locked; leave it as it is"
        );
        Ok(())
    }

    /// A time: seconds, `1:02.5`, `end`, `after:CLIP` or `before:CLIP`.
    fn time(&mut self, value: &Value) -> Result<u64> {
        if let Some(number) = value.as_f64() {
            ensure!(
                (0.0..=360_000.0).contains(&number),
                "{number} s is not a time of a film"
            );
            return Ok(samples(number));
        }
        let text = value
            .as_str()
            .context("A time is needed: seconds, 'end', 'after:CLIP' or 'before:CLIP'")?;
        if text == "end" {
            return Ok(self.clips().iter().map(end).max().unwrap_or(0));
        }
        if let Some((side, id)) = text.split_once(':')
            && matches!(side, "after" | "before")
        {
            let ids = self.find("clips", &json!(id))?;
            let clips = ids.iter().map(|id| self.clip(id));
            return Ok(if side == "after" {
                clips.map(end).max()
            } else {
                clips.map(|clip| whole(clip, "start")).min()
            }
            .unwrap());
        }
        let mut sum = 0.0;
        for part in text.trim_end_matches('s').split(':') {
            let part: f64 = part
                .trim()
                .parse()
                .ok()
                .filter(|part: &f64| part.is_finite() && *part >= 0.0)
                .with_context(|| format!("'{text}' is not a time"))?;
            sum = sum * 60.0 + part;
        }
        self.time(&json!(sum))
    }

    /// Place a clip exactly beside a neighbour that it nearly touches.
    fn settle(&mut self, id: &str) {
        let clip = self.clip(id).clone();
        let (start, stop) = (whole(&clip, "start"), end(&clip));
        let row = self.row(clip["track"].as_str().unwrap());
        let others = || row.iter().filter(|other| other["id"] != id);
        let before = others()
            .map(|other| end(other))
            .find(|at| at.abs_diff(start) <= NEAR);
        let start = before.unwrap_or(start);
        let after = others()
            .map(|other| whole(other, "start"))
            .find(|at| at.abs_diff(stop) <= NEAR);
        let mut length = after.map_or(whole(&clip, "length"), |at| at.saturating_sub(start));
        if let Some(total) = total(&clip) {
            let left = total.saturating_sub(whole(&clip, "from")) as f64 / speed(&clip);
            length = length.min(left as u64);
        }
        if length >= SHORTEST {
            let clip = self.clip_mut(id);
            clip["start"] = json!(start);
            clip["length"] = json!(length);
        }
    }

    /// Refuse a clip that lies on another one, and say where there is room.
    fn clear(&self, ids: &[String]) -> Result<()> {
        for id in ids {
            let clip = self.clip(id);
            let track = clip["track"].as_str().unwrap();
            let row = self.row(track);
            let Some(other) = row.iter().find(|other| {
                other["id"] != id.as_str()
                    && whole(other, "start") < end(clip)
                    && end(other) > whole(clip, "start")
            }) else {
                continue;
            };
            let length = whole(clip, "length");
            let mut free = end(other);
            for next in row.iter().filter(|next| next["id"] != id.as_str()) {
                if end(next) > free && whole(next, "start") < free + length {
                    free = end(next);
                }
            }
            bail!(
                "Clip {id} ({}–{} s) would lie on clip {} ({}–{} s) of track {track}. The next free place there for {} s is {} s; or choose another track, or none for a new one",
                seconds(whole(clip, "start")),
                seconds(end(clip)),
                other["id"].as_str().unwrap_or(""),
                seconds(whole(other, "start")),
                seconds(end(other)),
                seconds(length),
                seconds(free)
            );
        }
        Ok(())
    }

    fn name(&mut self, op: &Value, ids: Vec<String>) -> Result<()> {
        if let Some(name) = op["as"].as_str() {
            ensure!(
                !name.is_empty() && !name.contains([':', '$']) && name.len() <= 60,
                "'{name}' cannot be a name"
            );
            self.done.made.insert(name.into(), ids);
        }
        Ok(())
    }

    fn new_track(&mut self, kind: &str, name: &str) -> String {
        let id = new_id()[..12].to_owned();
        let mut track = json!({"id": id, "kind": kind, "name": name, "locked": false});
        let more = if kind == "sound" {
            json!({"volume": 1, "pan": 0, "mute": false, "solo": false})
        } else {
            json!({"hidden": false})
        };
        track
            .as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        let rank = |track: &Value| match track["kind"].as_str() {
            Some("text") => 0,
            Some("picture") => 1,
            _ => 2,
        };
        let own = rank(&track);
        let tracks = self.project["tracks"].as_array_mut().unwrap();
        // Texts above pictures above sounds; a new picture track lies over the others.
        let at = if own == 2 {
            tracks.len()
        } else {
            tracks
                .iter()
                .position(|other| rank(other) >= own)
                .unwrap_or(tracks.len())
        };
        tracks.insert(at, track);
        id
    }

    fn free(&self, track: &str, start: u64, length: u64) -> bool {
        self.row(track)
            .iter()
            .all(|clip| whole(clip, "start") + NEAR >= start + length || end(clip) <= start + NEAR)
    }

    /// Set the looks, the fades and the words of a clip.
    fn dress(&mut self, id: &str, op: &Map<String, Value>, known: &[&str]) -> Result<()> {
        let mut clip = self.clip(id).clone();
        let is_text = clip["source"]["kind"] == "text";
        for (name, value) in op {
            let name = name.as_str();
            if known.contains(&name) {
                continue;
            }
            if value.is_null() {
                clip.as_object_mut().unwrap().remove(name);
                continue;
            }
            if name == "speed" {
                ensure!(
                    total(&clip).is_some(),
                    "Clip {id} has no speed: only songs, sounds and videos do"
                );
            }
            if let Some((_, low, high)) = LOOKS.iter().find(|(field, ..)| *field == name) {
                let number = value
                    .as_f64()
                    .filter(|value| value >= low && value <= high)
                    .with_context(|| format!("'{name}' is a number from {low} to {high}"))?;
                if name == "speed" {
                    // It shows the same part of its source in less or more time.
                    clip["length"] = json!(
                        ((whole(&clip, "length") as f64 * speed(&clip) / number) as u64)
                            .max(SHORTEST)
                    );
                }
                clip[name] = json!(number);
            } else if let Some((_, words)) = CHOICES.iter().find(|(field, _)| *field == name) {
                ensure!(
                    value.as_str().is_some_and(|value| words.contains(&value)),
                    "'{name}' is one of {}",
                    words.join(", ")
                );
                clip[name] = value.clone();
            } else if matches!(name, "fadeIn" | "fadeOut") {
                let time = value
                    .as_f64()
                    .filter(|time| (0.0..=600.0).contains(time))
                    .with_context(|| format!("'{name}' is a number of seconds"))?;
                clip[name] = json!(samples(time));
            } else if name == "behind" {
                clip[name] = json!(value == true);
            } else if name == "crop" {
                let sides = value.as_array().filter(|sides| {
                    sides.len() == 4
                        && sides.iter().all(|side| {
                            side.as_f64()
                                .is_some_and(|side| (0.0..0.95).contains(&side))
                        })
                });
                ensure!(
                    sides.is_some(),
                    "'crop' is four parts of the picture: left, top, right, bottom"
                );
                clip[name] = value.clone();
            } else if name == "keys" {
                clip[name] = keys(value)?;
            } else if is_text
                && matches!(name, "text" | "style" | "align" | "look")
                && (name != "look" || value.is_object())
            {
                let words: &[&str] = match name {
                    "style" => &STYLES,
                    "align" => &["left", "center", "right"],
                    _ => &[],
                };
                ensure!(
                    words.is_empty() || value.as_str().is_some_and(|value| words.contains(&value)),
                    "'{name}' is one of {}",
                    words.join(", ")
                );
                ensure!(
                    name == "look" || value.as_str().is_some_and(|text| text.len() <= 4000),
                    "'{name}' is a text"
                );
                if name == "text" {
                    // The times of the words belong to the words that were there.
                    clip["source"].as_object_mut().unwrap().remove("words");
                }
                clip["source"][name] = value.clone();
            } else if name == "code" && clip["source"]["kind"] == "code" {
                clip["source"]["code"] = code(value)?;
            } else {
                bail!("A clip of {} has no '{name}'", clip["source"]["kind"]);
            }
        }
        fit_fades(&mut clip);
        *self.clip_mut(id) = clip;
        Ok(())
    }

    fn place(&mut self, op: &Value) -> Result<()> {
        let wanted = &op["source"];
        let mut source = (self.resolve)(wanted)?;
        let kind = track_kind(&source).context(
            "'source' needs a kind: song, stem, audio, video, image, theme, text or code",
        )?;
        if source["kind"] == "code" {
            source["code"] = code(&source["code"])?;
        }
        let end_of_all = json!("end");
        let start = self.time(if op["start"].is_null() {
            &end_of_all
        } else {
            &op["start"]
        })?;
        let from = op["from"].as_f64().map_or(0, samples);
        let speed = op["speed"].as_f64().unwrap_or(1.0).clamp(0.25, 4.0);
        let left = source["length"]
            .as_u64()
            .map(|total| (total.saturating_sub(from) as f64 / speed) as u64);
        ensure!(
            left != Some(0),
            "The source ends before {} s",
            seconds(from)
        );
        let given = op["length"].as_f64().map(samples);
        let mut length = given.or(left).unwrap_or(5 * RATE as u64);
        if let Some(left) = left.filter(|left| *left < length) {
            if length - left > NEAR {
                self.done.notes.push(format!(
                    "The source has only {} s left after {} s, so the clip is that long",
                    seconds(left),
                    seconds(from)
                ));
            }
            length = left;
        }
        let track = if op["track"].is_null() || op["track"] == "new" {
            let mut home: Vec<String> = self
                .tracks()
                .iter()
                .filter(|track| track["kind"] == kind && track["locked"] != true)
                .filter_map(|track| track["id"].as_str().map(str::to_owned))
                .collect();
            if kind == "picture" {
                home.reverse();
            }
            let free = home
                .into_iter()
                .find(|id| op["track"] != "new" && self.free(id, start, length));
            free.unwrap_or_else(|| self.new_track(kind, op["track_name"].as_str().unwrap_or("")))
        } else {
            let id = self.one("tracks", &op["track"])?;
            self.open_track(&id)?;
            ensure!(
                self.track(&id)["kind"] == kind,
                "{} belongs on a {kind} track, and {id} is a {} track",
                source["kind"],
                self.track(&id)["kind"]
            );
            id
        };
        let id = new_id()[..12].to_owned();
        let mut made = vec![id.clone()];
        let sound = source["kind"] == "video" && source["sound"] == true && op["silent"] != true;
        source.as_object_mut().unwrap().remove("sound");
        let mut clip = json!({"id": id, "track": track, "start": start, "length": length, "from": from, "source": source});
        if speed != 1.0 {
            clip["speed"] = json!(speed);
        }
        self.clips_mut().push(clip);
        self.settle(&id);
        self.clear(&made)?;
        self.dress(
            &id,
            op.as_object().unwrap(),
            &[
                "op",
                "source",
                "start",
                "length",
                "from",
                "speed",
                "track",
                "track_name",
                "as",
                "silent",
            ],
        )?;
        if sound {
            // A video brings its sound along, on a track below; the two move together.
            let link = new_id()[..12].to_owned();
            self.clip_mut(&id)["link"] = json!(link);
            let clip = self.clip(&id).clone();
            let (start, length) = (whole(&clip, "start"), whole(&clip, "length"));
            let home = self
                .tracks()
                .iter()
                .filter(|track| track["kind"] == "sound" && track["locked"] != true)
                .filter_map(|track| track["id"].as_str())
                .find(|id| self.free(id, start, length))
                .map(str::to_owned);
            let home = home.unwrap_or_else(|| self.new_track("sound", ""));
            let mut heard = clip["source"].clone();
            heard["kind"] = json!("audio");
            let other = new_id()[..12].to_owned();
            let mut below = json!({"id": other, "track": home, "start": start, "length": length, "from": from, "source": heard, "link": link});
            if speed != 1.0 {
                below["speed"] = json!(speed);
            }
            self.clips_mut().push(below);
            self.clear(std::slice::from_ref(&other))?;
            made.push(other);
        }
        self.name(op, made)
    }

    fn split(&mut self, op: &Value) -> Result<()> {
        let at = self.time(&op["at"])?;
        let ids = self.chosen(op)?;
        let (mut right, mut links) = (Vec::new(), HashMap::new());
        for id in &ids {
            let clip = self.clip(id).clone();
            let (start, stop) = (whole(&clip, "start"), end(&clip));
            if at < start + SHORTEST || at + SHORTEST > stop {
                // Of a video and its sound, one may end earlier.
                if ids.len() > 1 {
                    continue;
                }
                bail!(
                    "Clip {id} lies from {} to {} s; {} s is not inside it",
                    seconds(start),
                    seconds(stop),
                    seconds(at)
                );
            }
            let done = at - start;
            let mut second = clip.clone();
            let other = new_id()[..12].to_owned();
            second["id"] = json!(other);
            second["start"] = json!(at);
            second["length"] = json!(stop - at);
            second["from"] =
                json!(whole(&clip, "from") + (done as f64 * speed(&clip)).round() as u64);
            second.as_object_mut().unwrap().remove("fadeIn");
            second.as_object_mut().unwrap().remove("enter");
            if let Some(link) = clip["link"].as_str() {
                let link = links
                    .entry(link.to_owned())
                    .or_insert_with(|| new_id()[..12].to_owned());
                second["link"] = json!(link);
            }
            shift_keys(&mut second, -(done as i64));
            let first = self.clip_mut(id);
            first["length"] = json!(done);
            first.as_object_mut().unwrap().remove("fadeOut");
            fit_fades(first);
            fit_fades(&mut second);
            self.clips_mut().push(second);
            right.push(other);
        }
        ensure!(
            !right.is_empty(),
            "None of these clips lies under {} s",
            seconds(at)
        );
        self.name(op, right)
    }

    fn shift(&mut self, op: &Value) -> Result<()> {
        let ids = self.chosen(op)?;
        let lead = ids[0].clone();
        let first = whole(self.clip(&lead), "start");
        let to = match (&op["to"], op["by"].as_f64()) {
            (Value::Null, Some(by)) => {
                let to = first as f64 + by * RATE;
                ensure!(to >= -(NEAR as f64), "The clip would begin before the film");
                to.max(0.0).round() as u64
            }
            (Value::Null, None) if !op["track"].is_null() => first,
            (to, _) => self.time(to)?,
        };
        let by = to as i64 - first as i64;
        for id in &ids {
            let start = whole(self.clip(id), "start") as i64 + by;
            ensure!(start >= 0, "Clip {id} would begin before the film");
            self.clip_mut(id)["start"] = json!(start);
        }
        if !op["track"].is_null() {
            let kind = self.track(self.clip(&lead)["track"].as_str().unwrap())["kind"].clone();
            let track = if op["track"] == "new" {
                self.new_track(kind.as_str().unwrap(), "")
            } else {
                self.one("tracks", &op["track"])?
            };
            self.open_track(&track)?;
            ensure!(
                self.track(&track)["kind"] == kind,
                "Clip {lead} belongs on a {} track",
                kind.as_str().unwrap_or("")
            );
            self.clip_mut(&lead)["track"] = json!(track);
        }
        if ids.len() == 1 {
            self.settle(&lead);
        }
        self.clear(&ids)
    }

    fn trim(&mut self, op: &Value) -> Result<()> {
        ensure!(
            !op["start"].is_null() || !op["end"].is_null(),
            "Say the new 'start' or 'end' of the clip"
        );
        let ids = self.chosen(op)?;
        let (from, to) = (whole(self.clip(&ids[0]), "start"), end(self.clip(&ids[0])));
        let start = if op["start"].is_null() {
            from
        } else {
            self.time(&op["start"])?
        };
        let stop = if op["end"].is_null() {
            to
        } else {
            self.time(&op["end"])?
        };
        ensure!(
            stop >= start + SHORTEST,
            "A clip lasts at least {} s",
            seconds(SHORTEST)
        );
        for id in &ids {
            let mut clip = self.clip(id).clone();
            // Only edges that lie together move together.
            let new_start = if whole(&clip, "start") == from {
                start
            } else {
                whole(&clip, "start")
            };
            let new_end = if end(&clip) == to { stop } else { end(&clip) };
            if new_end < new_start + SHORTEST {
                continue;
            }
            let moved = new_start as i64 - whole(&clip, "start") as i64;
            if let Some(total) = total(&clip) {
                let place =
                    whole(&clip, "from") as i64 + (moved as f64 * speed(&clip)).round() as i64;
                ensure!(
                    place >= -(NEAR as i64),
                    "The source of clip {id} begins at {} s of the film; it cannot start earlier",
                    seconds(
                        whole(&clip, "start")
                            .saturating_sub((whole(&clip, "from") as f64 / speed(&clip)) as u64)
                    )
                );
                clip["from"] = json!(place.max(0));
                let last = new_start
                    + ((total.saturating_sub(place.max(0) as u64)) as f64 / speed(&clip)) as u64;
                ensure!(
                    new_end <= last + NEAR,
                    "The source of clip {id} ends at {} s of the film; it cannot last longer",
                    seconds(last)
                );
                clip["length"] = json!(new_end.min(last) - new_start);
            } else {
                clip["length"] = json!(new_end - new_start);
            }
            clip["start"] = json!(new_start);
            shift_keys(&mut clip, -moved);
            fit_fades(&mut clip);
            *self.clip_mut(id) = clip;
        }
        if op["ripple"] == true {
            // What follows keeps its distance to the new end, and the clip its start.
            let (cut_front, by) = (start as i64 - from as i64, stop as i64 - to as i64);
            let tracks: Vec<Value> = ids
                .iter()
                .map(|id| self.clip(id)["track"].clone())
                .collect();
            for clip in self.clips_mut() {
                let own = ids.iter().any(|id| clip["id"] == id.as_str());
                let at = whole(clip, "start") as i64;
                if own && at == start as i64 {
                    clip["start"] = json!(at - cut_front);
                } else if !own && tracks.contains(&clip["track"]) && at >= to as i64 {
                    clip["start"] = json!(at + by - cut_front);
                }
            }
        } else if ids.len() == 1 {
            self.settle(&ids[0]);
        }
        self.clear(&ids)
    }

    fn remove(&mut self, op: &Value) -> Result<()> {
        let ids = self.chosen(op)?;
        let gone: Vec<Value> = ids.iter().map(|id| self.clip(id).clone()).collect();
        self.clips_mut()
            .retain(|clip| !ids.iter().any(|id| clip["id"] == id.as_str()));
        if op["ripple"] == true {
            for clip in self.clips_mut() {
                let by: u64 = gone
                    .iter()
                    .filter(|other| {
                        other["track"] == clip["track"]
                            && whole(other, "start") < whole(clip, "start")
                    })
                    .map(|other| whole(other, "length"))
                    .sum();
                clip["start"] = json!(whole(clip, "start") - by);
            }
        }
        Ok(())
    }

    /// Open (or, with a negative length, close) room on every open track, or those named.
    fn gap(&mut self, op: &Value) -> Result<()> {
        let at = self.time(&op["at"])?;
        let by = op["length"]
            .as_f64()
            .filter(|by| by.abs() <= 36_000.0 && *by != 0.0)
            .context(
                "'length' is the number of seconds to open, or to close when it is negative",
            )?;
        let by = (by * RATE).round() as i64;
        let tracks: Vec<String> = if op["tracks"].is_null() {
            self.tracks()
                .iter()
                .filter(|track| track["locked"] != true)
                .filter_map(|track| track["id"].as_str().map(str::to_owned))
                .collect()
        } else {
            self.find("tracks", &op["tracks"])?
        };
        let mut moved = Vec::new();
        for track in &tracks {
            self.open_track(track)?;
            for clip in self.clips_mut() {
                let start = whole(clip, "start");
                if clip["track"] == track.as_str() && start + NEAR >= at {
                    let to = start as i64 + by;
                    ensure!(
                        to >= 0,
                        "There is not so much room before {} s",
                        seconds(at)
                    );
                    clip["start"] = json!(to);
                    moved.push(clip["id"].as_str().unwrap().to_owned());
                }
            }
        }
        self.clear(&moved)
    }

    fn set_track(&mut self, op: &Value) -> Result<()> {
        if let Some(kind) = op["add"].as_str() {
            ensure!(
                matches!(kind, "text" | "picture" | "sound"),
                "A track is for text, picture or sound"
            );
            let id = self.new_track(kind, "");
            self.name(op, vec![id.clone()])?;
            return self.tune(&id, op);
        }
        let id = self.one("tracks", &op["track"])?;
        if op["remove"] == true {
            self.open_track(&id)?;
            let kind = self.track(&id)["kind"].clone();
            ensure!(
                kind == "text"
                    || self
                        .tracks()
                        .iter()
                        .filter(|track| track["kind"] == kind)
                        .count()
                        > 1,
                "The last {} track stays",
                kind.as_str().unwrap_or("")
            );
            self.clips_mut().retain(|clip| clip["track"] != id.as_str());
            self.project["tracks"]
                .as_array_mut()
                .unwrap()
                .retain(|track| track["id"] != id.as_str());
            return Ok(());
        }
        self.tune(&id, op)
    }
    fn tune(&mut self, id: &str, op: &Value) -> Result<()> {
        let sound = self.track(id)["kind"] == "sound";
        let mut track = self.track(id).clone();
        for (name, value) in op.as_object().unwrap() {
            let range = match (name.as_str(), sound) {
                ("op" | "add" | "track" | "as", _) => continue,
                ("name", _) => {
                    let text = value.as_str().context("'name' is a text")?;
                    track["name"] = json!(text.chars().take(40).collect::<String>());
                    continue;
                }
                ("mute" | "solo", true) | ("hidden", false) => {
                    track[name] = json!(value == true);
                    continue;
                }
                ("eq", true) => {
                    let bands = value.as_array().filter(|bands| {
                        bands.len() == 3
                            && bands.iter().all(|band| {
                                band.as_f64()
                                    .is_some_and(|band| (-12.0..=12.0).contains(&band))
                            })
                    });
                    ensure!(
                        bands.is_some(),
                        "'eq' is three numbers of dB from -12 to 12: low, middle, high"
                    );
                    track["eq"] = value.clone();
                    continue;
                }
                ("volume", true) => 0.0..=4.0,
                ("pan", true) => -1.0..=1.0,
                ("squeeze" | "space", true) => 0.0..=1.0,
                _ => bail!("Track {id} has no '{name}'"),
            };
            let number = value
                .as_f64()
                .filter(|value| range.contains(value))
                .with_context(|| {
                    format!(
                        "'{name}' is a number from {} to {}",
                        range.start(),
                        range.end()
                    )
                })?;
            track[name] = json!(number);
        }
        let at = self
            .tracks()
            .iter()
            .position(|other| other["id"] == id)
            .unwrap();
        self.project["tracks"][at] = track;
        Ok(())
    }

    fn set_project(&mut self, op: &Value) -> Result<()> {
        for (name, value) in op.as_object().unwrap() {
            match name.as_str() {
                "op" => {}
                "shape" => {
                    let (width, height) = match value.as_str() {
                        Some("16:9") => (1920, 1080),
                        Some("9:16") => (1080, 1920),
                        Some("1:1") => (1080, 1080),
                        _ => bail!("'shape' is one of 16:9, 9:16, 1:1"),
                    };
                    self.project["width"] = json!(width);
                    self.project["height"] = json!(height);
                }
                "name" => {
                    let text = value.as_str().context("'name' is a text")?;
                    self.project["name"] = json!(text.chars().take(80).collect::<String>());
                }
                "fps" => {
                    ensure!(
                        [24, 25, 30, 50, 60].iter().any(|fps| *value == json!(fps)),
                        "'fps' is one of 24, 25, 30, 50, 60"
                    );
                    self.project["fps"] = value.clone();
                }
                "volume" => {
                    ensure!(
                        value.as_f64().is_some_and(|v| (0.0..=4.0).contains(&v)),
                        "'volume' is a number from 0 to 4"
                    );
                    self.project["volume"] = value.clone();
                }
                _ => bail!("A project has no '{name}'"),
            }
        }
        Ok(())
    }

    fn set(&mut self, op: &Value) -> Result<()> {
        // A look belongs to the clips named, not to the sound linked to them.
        let mut own = op.clone();
        own["alone"] = json!(op["speed"].is_null());
        let ids = self.chosen(&own)?;
        for id in &ids {
            if !op["source"].is_null() {
                let mut source = (self.resolve)(&op["source"])?;
                ensure!(
                    track_kind(&source) == track_kind(&self.clip(id)["source"]),
                    "The new source belongs on another kind of track"
                );
                source.as_object_mut().unwrap().remove("sound");
                let clip = self.clip_mut(id);
                clip["source"] = source;
                clip["from"] = json!(0);
                if let Some(total) = total(clip) {
                    let left = (total as f64 / speed(clip)) as u64;
                    if left < whole(clip, "length") {
                        clip["length"] = json!(left);
                        self.done.notes.push(format!(
                            "The new source is shorter: clip {id} now lasts {} s",
                            seconds(left)
                        ));
                    }
                }
            }
            // A name can stand for a video and its sound: looks are for the picture of the two.
            let mut skipped = vec!["op", "clip", "clips", "source", "as", "alone"];
            if ids.len() > 1 && track_kind(&self.clip(id)["source"]) == Some("sound") {
                skipped.extend(PICTURE_ONLY);
            }
            self.dress(id, op.as_object().unwrap(), &skipped)?;
        }
        self.clear(&ids)
    }

    fn act(&mut self, op: &Value) -> Result<()> {
        ensure!(op.is_object(), "A change is an object with 'op'");
        match op["op"].as_str().unwrap_or("") {
            "place" => self.place(op),
            "split" => self.split(op),
            "move" => self.shift(op),
            "trim" => self.trim(op),
            "remove" => self.remove(op),
            "set" => self.set(op),
            "gap" => self.gap(op),
            "track" => self.set_track(op),
            "project" => self.set_project(op),
            other => bail!(
                "There is no change '{other}': use place, split, move, trim, remove, set, gap, track or project"
            ),
        }
    }
}

fn code(value: &Value) -> Result<Value> {
    let text = value
        .as_str()
        .filter(|text| !text.trim().is_empty())
        .context("A code clip needs its program in 'code'")?;
    ensure!(
        text.len() <= CODE,
        "The program of a clip has at most {CODE} characters"
    );
    Ok(json!(text))
}

/// `{"scale": [[0, 1], [2.5, 1.2]]}` with seconds after the start of the clip.
fn keys(value: &Value) -> Result<Value> {
    let mut out = Map::new();
    for (name, list) in value
        .as_object()
        .context("'keys' has a list of [seconds, value] for each name")?
    {
        let (_, low, high) = LOOKS
            .iter()
            .find(|(field, ..)| field == name && name != "speed")
            .with_context(|| format!("'{name}' cannot change over time"))?;
        let mut row = Vec::new();
        for key in list
            .as_array()
            .filter(|list| !list.is_empty() && list.len() <= 2000)
            .with_context(|| format!("The keys of '{name}' are a list of [seconds, value]"))?
        {
            let (time, value) = key[0]
                .as_f64()
                .zip(key[1].as_f64())
                .filter(|(time, value)| {
                    (0.0..=36_000.0).contains(time) && value >= low && value <= high
                })
                .with_context(|| {
                    format!(
                        "A key of '{name}' is [seconds, value] with a value from {low} to {high}"
                    )
                })?;
            row.push((samples(time), value));
        }
        row.sort_by_key(|(time, _)| *time);
        row.dedup_by_key(|(time, _)| *time);
        out.insert(name.clone(), json!(row));
    }
    Ok(Value::Object(out))
}

/// Make the changes to `project`, all or none; the error says which one could not be made.
pub(super) fn run(project: &mut Value, ops: &Value, resolve: Resolve) -> Result<Done> {
    let list = ops
        .as_array()
        .filter(|list| !list.is_empty() && list.len() <= MOST)
        .with_context(|| format!("'ops' is a list of 1 to {MOST} changes"))?;
    let mut next = project.clone();
    let mut desk = Desk {
        project: &mut next,
        resolve,
        done: Done::default(),
    };
    for (index, op) in list.iter().enumerate() {
        if let Err(error) = desk.act(op) {
            bail!(
                "Change {} ({}): {error:#}. Nothing was changed",
                index + 1,
                op["op"].as_str().unwrap_or("?")
            );
        }
    }
    let done = desk.done;
    *project = next;
    Ok(done)
}

/// What makes `to` out of `from`, as a patch; null when nothing differs.
pub(super) fn diff(from: &Value, to: &Value) -> Value {
    let mut patch = json!({});
    for field in super::projects::FIELDS {
        if from[field] != to[field] {
            patch["set"][field] = to[field].clone();
        }
    }
    let none = Vec::new();
    for name in ["tracks", "clips"] {
        let (old, new) = (
            from[name].as_array().unwrap_or(&none),
            to[name].as_array().unwrap_or(&none),
        );
        let before: HashMap<&str, &Value> = old
            .iter()
            .filter_map(|item| Some((item["id"].as_str()?, item)))
            .collect();
        let after: BTreeSet<&str> = new.iter().filter_map(|item| item["id"].as_str()).collect();
        for item in new {
            let id = item["id"].as_str().unwrap_or("");
            if before.get(id).is_none_or(|old| *old != item) {
                patch[name][id] = item.clone();
            }
        }
        for id in before.keys().filter(|id| !after.contains(*id)) {
            patch[name][*id] = Value::Null;
        }
    }
    let order = |project: &Value| -> Vec<Value> {
        project["tracks"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|track| track["id"].clone())
            .collect()
    };
    if order(from) != order(to) {
        patch["order"] = json!(order(to));
    }
    if patch == json!({}) {
        Value::Null
    } else {
        patch
    }
}

/// A clip in few words: times in seconds, and only what is not as usual.
pub(super) fn row(clip: &Value) -> Value {
    let mut out = json!({"id": clip["id"], "start": seconds(whole(clip, "start")), "end": seconds(end(clip))});
    let source = &clip["source"];
    out["kind"] = source["kind"].clone();
    match source["kind"].as_str().unwrap_or("") {
        "text" => {
            out["text"] = source["text"].clone();
            out["style"] = source["style"].clone();
        }
        "theme" => out["theme"] = source["id"].clone(),
        "code" => {
            out["name"] = source["name"].clone();
            out["code"] = json!(format!(
                "{} characters",
                source["code"].as_str().unwrap_or("").len()
            ));
        }
        "stem" => out["stem"] = source["stem"].clone(),
        _ => out["name"] = source["name"].clone(),
    }
    if whole(clip, "from") > 0 {
        out["from"] = json!(seconds(whole(clip, "from")));
    }
    for name in ["fadeIn", "fadeOut"] {
        if whole(clip, name) > 0 {
            out[name] = json!(seconds(whole(clip, name)));
        }
    }
    for name in LOOKS
        .iter()
        .map(|(name, ..)| *name)
        .chain(["fit", "enter", "behind", "crop", "link"])
    {
        let usual = matches!(
            name,
            "volume" | "scale" | "opacity" | "bright" | "contrast" | "color" | "speed"
        ) && clip[name].as_f64() == Some(1.0)
            || matches!(name, "x" | "y" | "angle") && clip[name].as_f64() == Some(0.0);
        if !clip[name].is_null() && !usual {
            out[name] = clip[name].clone();
        }
    }
    if let Some(keys) = clip["keys"].as_object() {
        for (name, list) in keys {
            out["keys"][name] = list
                .as_array()
                .into_iter()
                .flatten()
                .map(|key| json!([key[0].as_i64().unwrap_or(0) as f64 / RATE, key[1]]))
                .collect();
        }
    }
    out.as_object_mut()
        .unwrap()
        .retain(|_, value| !value.is_null());
    out
}

/// The whole project for an agent: its tracks from the topmost, each with its clips in order.
pub(super) fn outline(project: &Value) -> Value {
    let none = Vec::new();
    let clips = project["clips"].as_array().unwrap_or(&none);
    let length = clips.iter().map(end).max().unwrap_or(0);
    let mut notes = Vec::new();
    let mut shown: Vec<(u64, u64)> = Vec::new();
    let tracks: Vec<Value> = project["tracks"]
        .as_array()
        .unwrap_or(&none)
        .iter()
        .map(|track| {
            let mut own: Vec<&Value> = clips
                .iter()
                .filter(|clip| clip["track"] == track["id"])
                .collect();
            own.sort_by_key(|clip| whole(clip, "start"));
            if track["kind"] == "picture" && track["hidden"] != true {
                shown.extend(own.iter().map(|clip| (whole(clip, "start"), end(clip))));
            }
            let mut out = track.clone();
            out.as_object_mut().unwrap().retain(|name, value| {
                matches!(name.as_str(), "id" | "kind")
                    || !(value.is_null()
                        || *value == false
                        || *value == ""
                        || (name == "volume" && value.as_f64() == Some(1.0))
                        || (name == "pan" && value.as_f64() == Some(0.0)))
            });
            out["clips"] = own.into_iter().map(row).collect();
            out
        })
        .collect();
    // Where nothing is seen the film is black: said, because no list of clips shows it.
    shown.sort_unstable();
    let mut at = 0;
    if !shown.is_empty() {
        for (start, stop) in shown.into_iter().chain([(length, length)]) {
            if start > at + NEAR {
                notes.push(format!(
                    "No picture from {} to {} s",
                    seconds(at),
                    seconds(start)
                ));
            }
            at = at.max(stop);
        }
    }
    json!({"name": project["name"], "width": project["width"], "height": project["height"], "fps": project["fps"],
        "volume": project["volume"], "length": seconds(length), "tracks": tracks, "notes": notes})
}

#[cfg(test)]
mod tests {
    use super::*;

    fn resolve(source: &Value) -> Result<Value> {
        let mut source = source.clone();
        if source["kind"] == "video" {
            source["length"] = json!(480_000);
            source["sound"] = json!(true);
        }
        Ok(source)
    }
    fn start() -> Value {
        json!({"version": 1, "name": "", "width": 1920, "height": 1080, "fps": 30, "volume": 1,
            "tracks": [{"id": "pic", "kind": "picture"}, {"id": "snd", "kind": "sound"}], "clips": []})
    }
    fn film() -> (Value, Done) {
        let mut project = start();
        let done = run(&mut project, &json!([
            {"op": "place", "source": {"kind": "video", "name": "a"}, "start": 0, "length": 4, "as": "a"},
            {"op": "place", "source": {"kind": "video", "name": "b"}, "start": "after:$a", "length": 4, "as": "b"},
            {"op": "place", "source": {"kind": "text", "text": "Hello"}, "start": 1, "length": 2, "y": 0.3, "as": "t"},
        ]), &resolve).unwrap();
        (project, done)
    }
    fn spans(project: &Value, track: &str) -> Vec<(f64, f64, f64)> {
        let mut found: Vec<_> = project["clips"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|clip| clip["track"] == track)
            .map(|clip| {
                (
                    seconds(whole(clip, "start")),
                    seconds(end(clip)),
                    seconds(whole(clip, "from")),
                )
            })
            .collect();
        found.sort_by(|a, b| a.0.total_cmp(&b.0));
        found
    }

    #[test]
    fn a_film_is_built_and_cut_in_one_request() {
        let (mut project, done) = film();
        assert_eq!(done.made["a"].len(), 2, "a video brings its sound");
        assert_eq!(spans(&project, "pic"), [(0.0, 4.0, 0.0), (4.0, 8.0, 0.0)]);
        assert_eq!(spans(&project, "snd"), [(0.0, 4.0, 0.0), (4.0, 8.0, 0.0)]);
        let a = &done.made["a"][0];
        // Cut a, take the middle out, and what follows moves up with its sound.
        let done = run(&mut project, &json!([
            {"op": "split", "clip": a, "at": 1, "as": "rest"},
            {"op": "split", "clip": "$rest", "at": 2, "as": "tail"},
            {"op": "remove", "clip": "$rest", "ripple": true},
            {"op": "set", "clip": "$tail", "fadeIn": 0.5, "enter": "slide", "keys": {"scale": [[0, 1], [1, 1.2]]}},
        ]), &resolve).unwrap();
        assert_eq!(done.made["tail"].len(), 2);
        for track in ["pic", "snd"] {
            assert_eq!(
                spans(&project, track),
                [(0.0, 1.0, 0.0), (1.0, 3.0, 2.0), (3.0, 7.0, 0.0)]
            );
        }
        let view = outline(&project);
        assert_eq!(view["length"], 7.0);
        assert_eq!(view["tracks"][0]["clips"][0]["text"], "Hello");
        assert_eq!(view["tracks"][1]["clips"][1]["fadeIn"], 0.5);
        assert_eq!(
            view["tracks"][1]["clips"][1]["keys"]["scale"],
            json!([[0.0, 1.0], [1.0, 1.2]])
        );
    }

    #[test]
    fn what_cannot_be_done_says_why_and_changes_nothing() {
        let (mut project, done) = film();
        let (a, b) = (done.made["a"][0].clone(), done.made["b"][0].clone());
        let before = project.clone();
        for (op, says) in [
            (
                json!({"op": "move", "clip": a, "to": 3}),
                "next free place there for 4 s is 8 s",
            ),
            (
                json!({"op": "split", "clip": b, "at": 1}),
                "None of these clips",
            ),
            (json!({"op": "trim", "clip": b, "end": 60}), "ends at 14 s"),
            (
                json!({"op": "trim", "clip": b, "start": 1}),
                "begins at 4 s",
            ),
            (json!({"op": "set", "clip": a, "opacity": 3}), "from 0 to 1"),
            (
                json!({"op": "set", "clip": a, "sparkle": 3}),
                "no 'sparkle'",
            ),
            (json!({"op": "remove", "clip": "nope"}), "no clip nope"),
            (
                json!({"op": "place", "source": {"kind": "text", "text": "x"}, "track": "snd"}),
                "text track",
            ),
            (
                json!({"op": "place", "source": {"kind": "code"}}),
                "needs its program",
            ),
            (json!({"op": "wish"}), "There is no change 'wish'"),
        ] {
            let error = run(
                &mut project,
                &json!([{"op": "project", "name": "New"}, op]),
                &resolve,
            )
            .err()
            .unwrap()
            .to_string();
            assert!(
                error.contains(says) && error.starts_with("Change 2"),
                "{error}"
            );
        }
        assert_eq!(project, before);
        project["tracks"][1]["locked"] = json!(true);
        let id = project["tracks"][1]["id"].clone();
        assert!(
            run(
                &mut project,
                &json!([{"op": "remove", "clip": a}]),
                &resolve
            )
            .err()
            .unwrap()
            .to_string()
            .contains(&format!("Track {} is locked", id.as_str().unwrap()))
        );
    }

    #[test]
    fn rounded_seconds_meet_exactly() {
        let mut project = start();
        run(&mut project, &json!([
            {"op": "place", "source": {"kind": "theme", "id": "ocean"}, "start": 0, "length": 3.33337},
            {"op": "place", "source": {"kind": "theme", "id": "city"}, "start": 3.333, "length": 2, "track": "pic"},
        ]), &resolve).unwrap();
        let clips = project["clips"].as_array().unwrap();
        assert_eq!(end(&clips[0]), whole(&clips[1], "start"));
        assert_eq!(outline(&project)["notes"], json!([]));
        run(
            &mut project,
            &json!([{"op": "gap", "at": 3.333, "length": 2}]),
            &resolve,
        )
        .unwrap();
        assert_eq!(
            outline(&project)["notes"],
            json!(["No picture from 3.333 to 5.333 s"])
        );
        run(
            &mut project,
            &json!([{"op": "gap", "at": 5.333, "length": -2}]),
            &resolve,
        )
        .unwrap();
        assert_eq!(outline(&project)["notes"], json!([]));
    }

    #[test]
    fn a_patch_is_what_differs() {
        let (project, _) = film();
        assert_eq!(diff(&project, &project), Value::Null);
        let mut next = project.clone();
        let id = next["clips"][0]["id"].as_str().unwrap().to_owned();
        next["clips"].as_array_mut().unwrap().remove(0);
        next["name"] = json!("Film");
        let mut clips = json!({});
        clips[&id] = Value::Null;
        assert_eq!(
            diff(&project, &next),
            json!({"set": {"name": "Film"}, "clips": clips})
        );
    }
}
