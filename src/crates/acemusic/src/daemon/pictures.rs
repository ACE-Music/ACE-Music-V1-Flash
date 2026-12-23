//! Pictures and video clips for a song, drawn by a stable-diffusion.cpp process (`acemusic::pictures`).
//!
//! The process exists only while it draws and one picture is drawn at a time. Songs come
//! first: a picture waits while the models work, and when a song, a Studio task or a
//! benchmark starts, the picture being drawn is given up and drawn again afterwards.
//! The music models stay loaded throughout.
//!
//! A song keeps its pictures in `pictures/`, listed in `pictures/pictures.json`. Drawing
//! never changes the cover; choosing a picture copies it to where an uploaded cover goes.
//! A clip is kept in the same list with `"kind": "video"`, for the song's music video. It can
//! also come from an online service (`acemusic::online`), which uses nothing of this computer
//! and waits for nothing.
use super::{
    App, api::Reply, new_id, saved_settings, store::now, store::write_json, write_settings,
};
use acemusic::{
    fetch::{Cancelled, Progress},
    online,
    pictures::{self, Drawing, Ready},
};
use anyhow::{Context, Result, bail, ensure};
use serde_json::{Value, json};
use std::{
    collections::VecDeque,
    fs,
    io::Read,
    path::{Path, PathBuf},
    process::{Child, ChildStdout, Stdio},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicUsize, Ordering},
    },
    time::Duration,
};

const FOLDER: &str = "pictures";
const LIST: &str = "pictures.json";

#[derive(Default)]
pub(super) struct Pictures(Mutex<State>, AtomicUsize);

/// While this lives, no picture is drawn.
pub(super) struct Hold<'a>(&'a Pictures);

impl Drop for Hold<'_> {
    fn drop(&mut self) {
        self.0.1.fetch_sub(1, Ordering::AcqRel);
    }
}

#[derive(Default)]
struct State {
    install: Option<Install>,
    drawing: Option<Task>,
    /// Why the last drawing of a song ended early: song ID and message.
    failed: Option<(String, String)>,
}

struct Install {
    /// The model, or the engine version when `engine` is set.
    id: String,
    engine: bool,
    progress: Progress,
    cancel: Arc<AtomicBool>,
    status: &'static str,
    error: Option<String>,
}

struct Task {
    song: String,
    video: bool,
    /// Made by an online service: it does not wait for the models here.
    online: bool,
    total: usize,
    done: usize,
    part: f64,
    cancelled: bool,
    /// The running process. Taking it out and stopping it is how a picture is interrupted.
    child: Option<Child>,
}

impl Task {
    fn interrupt(&mut self) {
        if let Some(mut child) = self.child.take() {
            let _ = child.kill();
            let _ = child.wait();
            self.part = 0.0;
        }
    }
}

impl Pictures {
    /// Free the GPU for work that comes first. The caller has already marked that work as
    /// running, so the picture is not started again before it ends.
    pub(super) fn make_way(&self) {
        if let Some(task) = &mut self.0.lock().unwrap().drawing {
            task.interrupt();
        }
    }

    /// Make way for work that nothing else marks as running, such as a transcription.
    pub(super) fn hold(&self) -> Hold<'_> {
        self.1.fetch_add(1, Ordering::AcqRel);
        self.make_way();
        Hold(self)
    }

    /// Stop drawing for this song: it was asked to, or the song is being deleted.
    pub(super) fn forget(&self, song: &str) {
        if let Some(task) = &mut self.0.lock().unwrap().drawing
            && task.song == song
        {
            task.cancelled = true;
            task.interrupt();
        }
    }

    /// The service is closing.
    pub(super) fn stop(&self) {
        let mut state = self.0.lock().unwrap();
        if let Some(install) = &state.install {
            install.cancel.store(true, Ordering::Release);
        }
        if let Some(task) = &mut state.drawing {
            task.cancelled = true;
            task.interrupt();
        }
    }
}

fn models_root(app: &App) -> Result<PathBuf> {
    Ok(PathBuf::from(
        app.settings.lock().unwrap()["models"]
            .as_str()
            .context("Missing models directory")?,
    ))
}

fn valid_name(name: &str) -> bool {
    name.len() == 12 && name.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

/// The part of `/api/sessions/{id}/` that names a picture route.
pub(super) fn valid_action(action: &str) -> bool {
    match action.strip_prefix(FOLDER) {
        Some("" | "/cancel" | "/original") => true,
        Some(rest) => rest
            .strip_prefix('/')
            .and_then(|rest| {
                rest.strip_suffix(".jpg")
                    .or_else(|| rest.strip_suffix(".webm"))
                    .or_else(|| rest.strip_suffix(".mp4"))
                    .or_else(|| rest.strip_suffix("/use"))
                    .or_else(|| rest.strip_suffix("/delete"))
            })
            .is_some_and(valid_name),
        None => false,
    }
}

/// The setting that holds the chosen model of each kind.
fn setting(video: bool) -> &'static str {
    if video {
        "video_model"
    } else {
        "picture_model"
    }
}

/// The model drawings use when a request names none: the chosen one while it can draw, else
/// the recommended one, else any that can. With none, the recommended one to download.
fn chosen(models: &Path, video: bool) -> String {
    let saved = saved_settings()[setting(video)].as_str().map(String::from);
    let ready = pictures::installed(models, video);
    let has = |id: &str| {
        ready.iter().any(|found| found == id)
            || video && online::model(id).is_some_and(|model| online::has_key(&model.provider))
    };
    let recommended = pictures::recommended(video);
    match saved.filter(|id| has(id)) {
        Some(id) => id,
        None if has(recommended) => recommended.into(),
        None => ready.into_iter().next().unwrap_or(recommended.into()),
    }
}

/// The file of an entry of a song's list.
fn file_of(entry: &Value) -> String {
    let kind = match (&entry["kind"], &entry["format"]) {
        (kind, format) if kind == "video" && format == "mp4" => "mp4",
        (kind, _) if kind == "video" => "webm",
        _ => "jpg",
    };
    format!("{}.{kind}", entry["name"].as_str().unwrap_or_default())
}

/// What this computer can draw with, for the page and the command line.
pub(super) fn overview(app: &App) -> Result<Value> {
    let root = models_root(app)?;
    let mut models = pictures::catalog()
        .models
        .iter()
        .map(|(id, model)| {
            let mut card = pictures::card(model);
            card["id"] = json!(id);
            card["download"] = json!(pictures::download_bytes(id, &root)?);
            card["installed"] = json!(model.present(&root));
            Ok(card)
        })
        .collect::<Result<Vec<_>>>()?;
    let mut problems = vec![];
    for (id, model) in pictures::own(&root) {
        let model = match model {
            Ok(model) => model,
            Err(error) => {
                problems.push(format!("{error:#}"));
                continue;
            }
        };
        models.push(
            json!({"id": id, "family": id, "title": model.name, "name": model.name,
            "license": model.license, "steps": model.settings.steps, "tags": [], "own": true,
            "recommended": false, "download": 0, "installed": true,
            "video": model.settings.clip.map(|clip| pictures::clip_card(&clip))}),
        );
    }
    models.extend(online::cards());
    let reason = pictures::unsupported();
    let state = app.pictures.0.lock().unwrap();
    Ok(json!({
        "supported": reason.is_none(),
        "reason": reason,
        "engine": pictures::engine().is_some(),
        "versions": pictures::versions(),
        "version": pictures::version(),
        "recommended_version": pictures::catalog().pin,
        "model": chosen(&root, false),
        "video_model": chosen(&root, true),
        "video_chosen": saved_settings()[setting(true)].is_string(),
        "models": models,
        "providers": online::providers(),
        // Clips take too long on a Mac's GPU to suggest gigabytes for them.
        "slow_video": cfg!(target_os = "macos"),
        "problems": problems,
        "styles": pictures::STYLES,
        "install": state.install.as_ref().map(|install| json!({
            "model": (!install.engine).then_some(&install.id),
            "version": install.engine.then_some(&install.id),
            "status": install.status,
            "error": install.error,
            "checking": install.progress.checking,
            "bytes": install.progress.bytes,
            "bytes_done": install.progress.bytes_done,
        })),
        "drawing": state.drawing.as_ref().map(|task| &task.song),
    }))
}

/// `GET /api/pictures/versions`: the newest published engine versions for this computer.
/// GitHub is asked only here, when the user looks for them.
pub(super) fn published() -> Result<Value> {
    let list: Vec<_> = pictures::releases()?
        .iter()
        .map(|release| release.card())
        .collect();
    Ok(json!({"versions": list, "recommended": pictures::catalog().pin}))
}

/// `POST /api/pictures`: `install` fetches a model and `install_version` an engine version,
/// `cancel` stops either; `model` and `version` choose among the installed ones; `provider`
/// and `key` keep the key of an online service, and an empty key removes it.
pub(super) fn configure(app: &Arc<App>, data: &Value) -> Result<Value> {
    let root = models_root(app)?;
    if data["cancel"] == true {
        if let Some(install) = &app.pictures.0.lock().unwrap().install {
            install.cancel.store(true, Ordering::Release);
        }
    } else if let Some(id) = data["install"].as_str() {
        pictures::model(id)?;
        if let Some(reason) = pictures::unsupported() {
            bail!(reason);
        }
        start_install(app, id, false, root)?;
    } else if let Some(tag) = data["install_version"].as_str() {
        start_install(app, tag, true, root)?;
    } else if let Some(provider) = data["provider"].as_str() {
        online::save_key(provider, data["key"].as_str().context("Give the key")?)?;
    } else if let Some((id, model)) = data["model"]
        .as_str()
        .and_then(|id| Some((id, online::model(id)?)))
    {
        ensure!(
            online::has_key(&model.provider),
            "Enter an API key for {} first",
            model.provider().name
        );
        write_settings(&json!({setting(true): id}))?;
    } else if let Some(id) = data["model"].as_str() {
        let video = pictures::ready(id, &root)?.settings.clip.is_some();
        write_settings(&json!({setting(video): id}))?;
    } else if let Some(id) = data["version"].as_str() {
        pictures::use_version(id)?;
    } else {
        bail!("Give install, install_version, cancel, model, version, or provider and key");
    }
    overview(app)
}

fn start_install(app: &Arc<App>, id: &str, engine: bool, root: PathBuf) -> Result<()> {
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut state = app.pictures.0.lock().unwrap();
        if state
            .install
            .as_ref()
            .is_some_and(|install| install.status == "running")
        {
            bail!("Another picture download is running");
        }
        state.install = Some(Install {
            id: id.into(),
            engine,
            progress: Progress::default(),
            cancel: cancel.clone(),
            status: "running",
            error: None,
        });
    }
    let app = app.clone();
    let id = id.to_owned();
    std::thread::spawn(move || {
        let mut follow = |progress: &Progress| {
            if let Some(install) = &mut app.pictures.0.lock().unwrap().install {
                install.progress = progress.clone();
            }
        };
        // A new engine version never becomes the one in use by itself.
        let result = if engine {
            pictures::install_version(&id, &cancel, &mut follow)
        } else {
            pictures::install(&id, &root, &cancel, &mut follow)
        };
        if result.is_ok()
            && !engine
            && let Err(error) = pictures::model(&id)
                .and_then(|model| write_settings(&json!({setting(model.video()): id})))
        {
            eprintln!("Could not save the picture model: {error:#}");
        }
        if let Some(install) = &mut app.pictures.0.lock().unwrap().install {
            (install.status, install.error) = match result {
                Ok(()) => ("complete", None),
                Err(error) if error.is::<Cancelled>() => ("cancelled", None),
                Err(error) => ("failed", Some(format!("{error:#}"))),
            };
        }
    });
    Ok(())
}

fn list(folder: &Path) -> Vec<Value> {
    fs::read(folder.join(LIST))
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

/// A song's drawn pictures for the library, those asked for together in one entry.
pub(super) fn drawn(directory: &Path, id: &str) -> Vec<Value> {
    let mut entries: Vec<Value> = vec![];
    for picture in list(&directory.join(FOLDER)) {
        let Some(name) = picture["name"].as_str() else {
            continue;
        };
        let one = json!({"name": name, "url": format!("/api/sessions/{id}/pictures/{}", file_of(&picture))});
        let media = if picture["kind"] == "video" {
            "video"
        } else {
            "image"
        };
        let batch = picture["batch"].as_str().unwrap_or(name);
        if let Some(entry) = entries.iter_mut().find(|entry| entry["batch"] == batch) {
            entry["pictures"].as_array_mut().unwrap().push(one);
            continue;
        }
        let model = picture["model"].as_str().unwrap_or_default();
        let known = online::model(model).map_or_else(
            || pictures::model(model).map_or(model.to_owned(), |model| model.name()),
            |model| model.name(),
        );
        entries.push(
            json!({"media": media, "batch": batch, "pictures": [one], "caption": picture["scene"],
            "style": picture["style"], "model": model, "model_name": known, "updated": picture["created"]}),
        );
    }
    entries
}

/// The song's pictures, the running drawing and a suggestion for the next one.
fn song_state(app: &App, id: &str, turn: usize) -> Result<Value> {
    let job = app.store.lock().unwrap().get(id)?;
    let words = |key: &str| job.options[key].as_str().unwrap_or_default();
    let title = job.public()["song"]["title"]
        .as_str()
        .unwrap_or_default()
        .to_owned();
    let scene = pictures::suggest(&title, words("caption"), words("lyrics"), turn);
    let mut drawn = list(&app.root.join(id).join(FOLDER));
    for picture in &mut drawn {
        picture["url"] = json!(format!("/api/sessions/{id}/pictures/{}", file_of(picture)));
    }
    let mut value = json!({
        "suggestion": {
            "scene": {"en": scene.en, "zh": scene.zh},
            "style": pictures::style_for(words("caption")),
        },
        "pictures": drawn,
        "used": job.song["cover_picture"],
        "custom": job.song["cover_upload"].is_string(),
        "status": "idle",
    });
    let state = app.pictures.0.lock().unwrap();
    if let Some(task) = state.drawing.as_ref().filter(|task| task.song == id) {
        value["status"] = json!(if task.online || task.child.is_some() {
            "drawing"
        } else {
            "waiting"
        });
        value["done"] = json!(task.done);
        value["total"] = json!(task.total);
        value["kind"] = json!(if task.video { "video" } else { "image" });
        value["progress"] = json!((task.done as f64 + task.part) / task.total as f64);
    } else if let Some((_, error)) = state.failed.as_ref().filter(|(song, _)| song == id) {
        value["error"] = json!(error);
    }
    Ok(value)
}

pub(super) fn route(
    app: &Arc<App>,
    method: &str,
    id: &str,
    action: &str,
    turn: usize,
    data: &Value,
) -> Result<Reply> {
    let folder = app.root.join(id).join(FOLDER);
    let rest = action
        .strip_prefix(FOLDER)
        .unwrap_or_default()
        .trim_start_matches('/');
    if method == "GET" {
        if !rest.is_empty() {
            let path = folder.join(rest);
            ensure!(path.is_file(), "Not found");
            let kind = match rest.rsplit('.').next() {
                Some("webm") => "video/webm",
                Some("mp4") => "video/mp4",
                _ => "image/jpeg",
            };
            return Ok(Reply::file(path, kind, false));
        }
        return Reply::json(song_state(app, id, turn)?);
    }
    // Every change below is for a song of the library.
    app.store.lock().unwrap().get(id)?;
    match rest.split_once('/').unwrap_or((rest, "")) {
        ("", "") => start(app, id, data)?,
        ("cancel", "") => {
            app.pictures.forget(id);
        }
        ("original", "") => app.set_cover(id, None, None)?,
        (name, "use") => {
            let bytes = fs::read(folder.join(format!("{name}.jpg"))).context("Not found")?;
            app.set_cover(id, Some(("jpg", &bytes)), Some(name))?;
        }
        (name, "delete") => {
            let _admission = app.admission.lock().unwrap();
            let mut drawn = list(&folder);
            drawn.retain(|picture| picture["name"] != name);
            write_json(&folder.join(LIST), &drawn)?;
            for kind in ["jpg", "webm", "mp4"] {
                let _ = fs::remove_file(folder.join(format!("{name}.{kind}")));
            }
        }
        _ => bail!("Not found"),
    }
    Reply::json(song_state(app, id, turn)?)
}

/// One picture of a request, as it is recorded beside the song.
struct Plan {
    scene: String,
    prompt: String,
    image: Option<PathBuf>,
    size: (u32, u32),
    seed: u32,
}

/// What draws a request: a model on this computer, or one of an online service.
enum Maker {
    Here(Ready),
    Online(&'static online::Model),
}

impl Maker {
    fn seconds(&self) -> Option<f64> {
        match self {
            Self::Here(ready) => ready.settings.clip.map(|clip| clip.seconds()),
            Self::Online(model) => Some(model.seconds.into()),
        }
    }
}

fn start(app: &Arc<App>, id: &str, data: &Value) -> Result<()> {
    let root = models_root(app)?;
    let job = app.store.lock().unwrap().get(id)?;
    let words = |key: &str| job.options[key].as_str().unwrap_or_default();
    let video = match &data["kind"] {
        Value::Null => false,
        kind if kind == "image" => false,
        kind if kind == "video" => true,
        _ => bail!("kind must be image or video"),
    };
    let model = match &data["model"] {
        Value::Null => chosen(&root, video),
        value => value
            .as_str()
            .context("model must be the ID of a picture model")?
            .to_owned(),
    };
    let maker = match online::model(&model) {
        Some(model) => {
            ensure!(
                online::has_key(&model.provider),
                "Enter an API key for {} first",
                model.provider().name
            );
            Maker::Online(model)
        }
        None => {
            if let Some(reason) = pictures::unsupported() {
                bail!(reason);
            }
            Maker::Here(pictures::ready(&model, &root)?)
        }
    };
    let (name, makes_video) = match &maker {
        Maker::Here(ready) => (ready.name.clone(), ready.settings.clip.is_some()),
        Maker::Online(model) => (model.name(), true),
    };
    ensure!(
        makes_video == video,
        "{name} makes {}",
        if video {
            "pictures, not video"
        } else {
            "video, not pictures"
        }
    );
    ensure!(
        matches!(maker, Maker::Online(_)) || pictures::engine().is_some(),
        "Install the picture engine first"
    );
    let style = data["style"]
        .as_str()
        .unwrap_or_else(|| pictures::style_for(words("caption")))
        .to_owned();
    ensure!(
        pictures::STYLES.contains(&style.as_str()),
        "Unknown style: {style}"
    );
    let count = match &data["count"] {
        Value::Null => 4,
        value => value
            .as_u64()
            .filter(|count| (1..=8).contains(count))
            .context("count must be a number from 1 to 8")?,
    } as usize;
    let usual = if video { "wide" } else { "square" };
    let (shape, width, height) = match data["shape"].as_str().unwrap_or(usual) {
        "square" => (0, 1024, 1024),
        "wide" => (1, 1280, 720),
        "tall" => (-1, 720, 1280),
        other => bail!("Unknown shape: {other}"),
    };
    let (width, height) = match &maker {
        // With pictures to begin with, each clip takes the shape of its own.
        Maker::Online(model) if data["from"].is_null() => model.fit(shape)?,
        Maker::Online(_) => (width, height),
        Maker::Here(ready) => match ready.settings.clip {
            Some(clip) => clip.fit(shape),
            None => ready.fit(width, height),
        },
    };
    // Pictures of this song that the clips begin with, one after the other.
    let begin: Vec<(PathBuf, String, (u32, u32))> = match &data["from"] {
        Value::Null => vec![],
        from => {
            ensure!(video, "Only a video begins with a picture");
            let names = from
                .as_array()
                .filter(|names| (1..=8).contains(&names.len()));
            let drawn = list(&app.root.join(id).join(FOLDER));
            names
                .context("from must list 1 to 8 pictures of this song")?
                .iter()
                .map(|name| {
                    let picture = drawn
                        .iter()
                        .find(|one| one["name"] == *name && one["kind"] != "video")
                        .context("This song has no such picture")?;
                    let path = app.root.join(id).join(FOLDER).join(file_of(picture));
                    ensure!(path.is_file(), "This song has no such picture");
                    let scene = picture["scene"].as_str().unwrap_or_default();
                    let side = |key: &str| picture[key].as_u64().unwrap_or(1024).max(1) as f64;
                    let (w, h) = (side("width"), side("height"));
                    let scale = 720.0 / w.min(h);
                    let size = ((w * scale) as u32, (h * scale) as u32);
                    Ok((path, scene.to_owned(), size))
                })
                .collect::<Result<_>>()?
        }
    };
    let described: String = data["scene"]
        .as_str()
        .unwrap_or_default()
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect();
    ensure!(
        described.chars().count() <= 600,
        "Describe the picture in 600 characters or fewer"
    );
    let title = job.public()["song"]["title"]
        .as_str()
        .unwrap_or_default()
        .to_owned();
    let seed = data["seed"].as_u64().map(|seed| seed as u32);
    // Square pictures are covers to choose from. The other shapes are for a music video and
    // follow the song.
    let scenes: Vec<String> = match described.trim() {
        "" if !begin.is_empty() => {
            let scenes = begin.iter().map(|(_, scene, _)| scene.clone());
            scenes.cycle().take(count).collect()
        }
        "" if shape == 0 && !video => (0..count)
            .map(|turn| pictures::suggest(&title, words("caption"), words("lyrics"), turn))
            .map(|scene| scene.en.clone())
            .collect(),
        "" => {
            let along = pictures::along(&title, words("caption"), words("lyrics"), count);
            let scenes = along.iter().map(|scene| scene.en.clone());
            scenes.cycle().take(count).collect()
        }
        text => vec![text.to_owned(); count],
    };
    let mut plans: VecDeque<Plan> = scenes
        .into_iter()
        .enumerate()
        .map(|(index, scene)| {
            Plan {
                prompt: match video {
                    true => pictures::compose_clip(&style, &scene, words("caption"), index),
                    false => pictures::compose(&style, &scene, words("caption")),
                }
                .expect("the style was checked"),
                image: (!begin.is_empty()).then(|| begin[index % begin.len()].0.clone()),
                size: match (&maker, begin.is_empty()) {
                    (Maker::Online(_), false) => begin[index % begin.len()].2,
                    _ => (width, height),
                },
                scene,
                // 31 bits, which the engine reads as a positive number.
                seed: seed.map_or_else(rand::random::<u32>, |seed| seed.wrapping_add(index as u32))
                    & 0x7fff_ffff,
            }
        })
        .collect();
    {
        let mut state = app.pictures.0.lock().unwrap();
        ensure!(
            state.drawing.is_none(),
            "Wait for the pictures being drawn to finish"
        );
        state.failed = None;
        state.drawing = Some(Task {
            song: id.into(),
            video,
            online: matches!(maker, Maker::Online(_)),
            total: count,
            done: 0,
            part: 0.0,
            cancelled: false,
            child: None,
        });
    }
    let app = app.clone();
    let song = id.to_owned();
    // Pictures asked for together stay together in a music video.
    let batch = new_id()[..12].to_owned();
    std::thread::spawn(move || {
        let folder = app.root.join(&song).join(FOLDER);
        let result = (|| -> Result<()> {
            fs::create_dir_all(&folder)?;
            let mut maker = maker;
            while let Some(plan) = plans.pop_front() {
                let name = new_id()[..12].to_owned();
                let kind = match (&maker, video) {
                    (Maker::Online(_), _) => "mp4",
                    (_, true) => "webm",
                    (_, false) => "jpg",
                };
                let output = folder.join(format!("{name}.part.{kind}"));
                let drawn = match &mut maker {
                    Maker::Online(model) => online::make(
                        model,
                        &online::Request {
                            prompt: &plan.prompt,
                            shape,
                            image: plan.image.as_deref(),
                            output: &output,
                        },
                        |part| {
                            let mut state = app.pictures.0.lock().unwrap();
                            let Some(task) = &mut state.drawing else {
                                return false;
                            };
                            task.part = part;
                            !task.cancelled && !app.closing.load(Ordering::Acquire)
                        },
                    ),
                    Maker::Here(ready) => draw_here(&app, ready, &plan, &output),
                };
                if !matches!(drawn, Ok(true)) {
                    let _ = fs::remove_file(&output);
                    return drawn.map(|_| ());
                }
                let _admission = app.admission.lock().unwrap();
                fs::rename(&output, folder.join(format!("{name}.{kind}")))?;
                let mut drawn = list(&folder);
                let mut entry = json!({"name": name, "scene": plan.scene, "style": style, "model": model,
                    "seed": plan.seed, "batch": batch, "width": plan.size.0, "height": plan.size.1, "created": now()});
                if let Some(seconds) = maker.seconds() {
                    entry["kind"] = json!("video");
                    entry["format"] = json!(kind);
                    entry["seconds"] = json!(seconds);
                }
                drawn.insert(0, entry);
                write_json(&folder.join(LIST), &drawn)?;
                if let Some(task) = &mut app.pictures.0.lock().unwrap().drawing {
                    task.done += 1;
                    task.part = 0.0;
                }
            }
            Ok(())
        })();
        let mut state = app.pictures.0.lock().unwrap();
        state.drawing = None;
        if let Err(error) = result {
            eprintln!("Drawing a picture: {error:#}");
            state.failed = Some((song, format!("{error:#}")));
        }
    });
    Ok(())
}

/// Draw one picture of a request. The model keeps the guard it turned out to need.
fn draw_here(app: &App, ready: &mut Ready, plan: &Plan, output: &Path) -> Result<bool> {
    let (width, height) = plan.size;
    let once = |model: &Ready| {
        draw(
            app,
            &Drawing {
                model,
                prompt: &plan.prompt,
                width,
                height,
                seed: plan.seed,
                image: plan.image.as_deref(),
                output,
            },
        )
    };
    let drawn = once(ready);
    // This GPU overflowed: the rest of the pictures are drawn with the guard.
    if matches!(drawn, Ok(true))
        && pictures::blank(output, width, height)
        && let Some(guarded) = ready.guarded()
    {
        eprintln!(
            "{} drew an empty picture; drawing it again with smaller intermediate values",
            ready.name
        );
        *ready = guarded;
        return once(ready);
    }
    drawn
}

/// Whether nothing that comes first is using the models.
fn idle(app: &App) -> bool {
    !app.assigned.load(Ordering::Acquire)
        && app.pictures.1.load(Ordering::Acquire) == 0
        && app.separations.idle()
        && !app.profiles.lock().unwrap().active()
        && app.info.lock().unwrap()["readiness"] != "warming"
}

/// Draw one picture, as often as it takes. False when the request was cancelled.
fn draw(app: &App, drawing: &Drawing) -> Result<bool> {
    let settings = &drawing.model.settings;
    let (steps, video) = (settings.steps, settings.clip.is_some());
    loop {
        // Free memory is read right before each start: a song may have changed it.
        let hardware = idle(app).then(acemusic::hardware::detect);
        let output = {
            // Checked and started under one lock: `make_way` either finds the process or
            // is called after its caller made `idle` false.
            let mut state = app.pictures.0.lock().unwrap();
            let task = state.drawing.as_mut().context("No drawing")?;
            if task.cancelled || app.closing.load(Ordering::Acquire) {
                return Ok(false);
            }
            match hardware.filter(|_| idle(app)) {
                None => None,
                Some(hardware) => {
                    let mut child = pictures::command(drawing, &hardware)?
                        .stdin(Stdio::null())
                        .stdout(Stdio::piped())
                        .stderr(Stdio::null())
                        .spawn()
                        .context("The picture engine could not be started")?;
                    let output = child.stdout.take();
                    task.child = Some(child);
                    output
                }
            }
        };
        let Some(output) = output else {
            std::thread::sleep(Duration::from_millis(200));
            continue;
        };
        let errors = follow(app, output, steps, video);
        let child = {
            let mut state = app.pictures.0.lock().unwrap();
            state.drawing.as_mut().and_then(|task| task.child.take())
        };
        // An interrupted process was already taken: wait for the turn again, or stop.
        let Some(mut child) = child else {
            continue;
        };
        let status = child.wait()?;
        if status.success() && fs::metadata(drawing.output).is_ok_and(|file| file.len() > 0) {
            return Ok(true);
        }
        bail!(
            "The {} could not be drawn: {}",
            if video { "video" } else { "picture" },
            errors.unwrap_or_else(|| status.to_string())
        );
    }
}

/// How much of the work the bars drawn so far stand for. Reading the text and the last
/// decoding take a share too: for a picture a small one, for a clip about half.
struct Share {
    steps: u32,
    video: bool,
    sampled: bool,
}

impl Share {
    fn of(&mut self, line: &str) -> Option<f64> {
        if line.contains("sample completed") {
            self.sampled = true;
        }
        let (done, total) = pictures::bar(line)?;
        let part = f64::from(done) / f64::from(total);
        match (self.video, self.sampled) {
            (false, _) => (total == self.steps).then_some(0.15 + 0.7 * part),
            (true, false) => (total == self.steps).then_some(0.05 + 0.4 * part),
            (true, true) => Some(0.45 + 0.53 * part),
        }
    }
}

/// Read the process's output to its end, keeping the page's progress and the last error.
fn follow(app: &App, mut output: ChildStdout, steps: u32, video: bool) -> Option<String> {
    let mut share = Share {
        steps,
        video,
        sampled: false,
    };
    let mut error = None;
    let mut line = Vec::new();
    let mut buffer = [0; 4096];
    while let Ok(count) = output.read(&mut buffer) {
        if count == 0 {
            break;
        }
        let mut part = None;
        for &byte in &buffer[..count] {
            // Progress bars redraw one line. A bar can arrive without its end, so what is
            // held is also looked at after every read.
            if matches!(byte, b'\n' | b'\r') {
                let text = String::from_utf8_lossy(&line);
                if let Some(message) = text.strip_prefix("[E] ") {
                    let message = message.split(" --- ").next().unwrap_or(message);
                    error = Some(message.chars().take(300).collect());
                }
                part = share.of(&text).or(part);
                line.clear();
            } else if line.len() < 4096 {
                line.push(byte);
            }
        }
        part = share.of(&String::from_utf8_lossy(&line)).or(part);
        if let Some(part) = part
            && let Some(task) = &mut app.pictures.0.lock().unwrap().drawing
        {
            // A second pass over the noise begins its bar again; the page's never goes back.
            task.part = task.part.max(part);
        }
    }
    error
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_clip_spends_half_its_time_after_the_steps() {
        let mut clip = Share {
            steps: 3,
            video: true,
            sampled: false,
        };
        assert_eq!(clip.of("  |==>   | 40/825 - 3.24it/s"), None);
        assert_eq!(clip.of("  |==>   | 3/3 - 3.24it/s").unwrap(), 0.05 + 0.4);
        assert_eq!(clip.of("[I] sample completed in 5.43 s"), None);
        assert_eq!(clip.of("  |==>   | 9/18 - 1.1s/it").unwrap(), 0.45 + 0.265);
        let mut picture = Share {
            steps: 4,
            video: false,
            sampled: false,
        };
        assert_eq!(picture.of("  |==>   | 4/4 - 3.24it/s").unwrap(), 0.15 + 0.7);
    }

    #[test]
    fn only_known_picture_routes_exist() {
        for action in [
            "pictures",
            "pictures/cancel",
            "pictures/original",
            "pictures/0123456789ab.jpg",
            "pictures/0123456789ab.webm",
            "pictures/0123456789ab.mp4",
            "pictures/0123456789ab/use",
            "pictures/0123456789ab/delete",
        ] {
            assert!(valid_action(action), "{action}");
        }
        for action in [
            "pictures/",
            "pictures/../x.jpg",
            "pictures/pictures.json",
            "pictures/0123456789AB.jpg",
            "pictures/0123456789ab/cover",
            "picturesque",
        ] {
            assert!(!valid_action(action), "{action}");
        }
    }
}
