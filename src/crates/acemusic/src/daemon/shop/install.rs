//! The downloads. Pictures, writing models and the audio encoder have theirs, which the page
//! follows where they are used; music models and those of audio.cpp are downloaded here. New files
//! beside the others are no matter for the service, which holds the folder of the models for
//! reading. A file that would have to be replaced stays, and the user is sent to Setup.
use super::super::{
    App, audiocpp, encoder,
    jobs::{self, Job, Work},
    local_ai,
    pictures::{self, models_root},
    write_settings,
};
use super::list::{Model, SHEET, Way, missing};
use acemusic::{
    addons::Addons,
    audio_catalog, audio_engine,
    audio_install::Asset,
    audio_models,
    fetch::{self, Flash, Progress},
    llama, runtime,
};
use anyhow::{Context, Result, bail, ensure};
use serde_json::{Value, json};
use std::{
    path::{Path, PathBuf},
    sync::{Arc, atomic::Ordering},
};

/// The downloads of music models, and those for audio.cpp. One of each at a time: the parts of
/// music models share folders, and what audio.cpp runs shares the engine.
#[derive(Default)]
pub(in crate::daemon) struct Shop {
    music: Job<Install>,
    audio: Job<Install>,
}

/// The downloads of which one runs at a time.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
enum Lane {
    #[default]
    Music,
    Audio,
    Pictures,
    Writing,
    Encoder,
}

fn lane(way: &Way) -> Option<Lane> {
    Some(match way {
        Way::Flash | Way::Parts(..) | Way::Cover => Lane::Music,
        Way::Audio => Lane::Audio,
        Way::Picture => Lane::Pictures,
        Way::Writer => Lane::Writing,
        Way::Encoder => Lane::Encoder,
        Way::Songs(_) | Way::Clips => return None,
    })
}

struct Install {
    id: String,
    /// What is set up after the download.
    text: String,
    /// Parts come from several repositories, so what is there is counted instead of what comes.
    parts: Option<(Addons, PathBuf)>,
}

/// How far a download has come.
#[derive(Clone, Debug, Default, PartialEq)]
pub(in crate::daemon) struct State {
    lane: Lane,
    pub id: String,
    /// `running`, `complete`, `cancelled` or `failed`.
    pub status: String,
    /// It was asked to end, so another can begin.
    stopped: bool,
    pub bytes: u64,
    pub done: u64,
    /// What arrived is compared with its checksum.
    pub checking: bool,
    /// What is set up after the download.
    pub text: String,
    pub error: Option<String>,
}

impl State {
    fn of<T>(lane: Lane, id: &str, job: &jobs::State<T>) -> Self {
        Self {
            lane,
            id: id.into(),
            status: job.status.into(),
            stopped: job.stopped(),
            bytes: job.progress.bytes,
            done: job.progress.bytes_done,
            checking: job.progress.checking,
            text: String::new(),
            error: job.error.clone(),
        }
    }

    pub fn running(&self) -> bool {
        self.status == "running"
    }

    pub fn shown(&self) -> Value {
        json!({"id": self.id, "status": self.status, "bytes": self.bytes, "bytes_done": self.done,
            "checking": self.checking, "text": self.text, "error": self.error})
    }
}

impl Install {
    fn seen(lane: Lane, job: &jobs::State<Self>) -> State {
        let about = &job.about;
        let mut state = State::of(lane, &about.id, job);
        state.text.clone_from(&about.text);
        if let Some((parts, root)) = &about.parts {
            state.bytes = parts.bytes();
            state.done = state.bytes.saturating_sub(missing(*parts, root));
        }
        state
    }
}

impl Shop {
    fn all(&self) -> [(Lane, &Job<Install>); 2] {
        [(Lane::Music, &self.music), (Lane::Audio, &self.audio)]
    }

    /// The service is closing.
    pub(in crate::daemon) fn stop(&self) {
        for (_, job) in self.all() {
            job.stop();
        }
    }
}

/// Every download that runs, and the last ones.
pub(in crate::daemon) fn states(app: &App) -> Vec<State> {
    let jobs = app.shop.all();
    let mut all: Vec<_> = jobs
        .iter()
        .filter_map(|(lane, job)| job.look(|job| Install::seen(*lane, job)))
        .collect();
    let picture = app.pictures.install().look(|job| {
        let model = !job.about.engine;
        model.then(|| State::of(Lane::Pictures, &job.about.id, job))
    });
    if let Some(mut state) = picture.flatten() {
        if acemusic::pictures::engine().is_none() {
            state.bytes += rest(app, |root| {
                Some(acemusic::pictures::model(&state.id).ok()?.remaining(root))
            });
        }
        all.push(state);
    }
    let encoder = |job: &jobs::State<()>| State::of(Lane::Encoder, super::list::ENCODER, job);
    all.extend(app.encoder.look(encoder));
    let pull = app.local_ai.pull.look(|job| {
        // Once it is there, or nobody wants it any more, there is nothing to tell.
        let told = ["running", "failed"].contains(&job.status);
        told.then(|| State {
            // As `/api/language` tells it, which has no word for this.
            checking: false,
            ..State::of(Lane::Writing, &job.about, job)
        })
    });
    if let Some(mut state) = pull.flatten() {
        if let Ok(model) = llama::model(&state.id)
            && state.bytes < model.size()
        {
            state.bytes += rest(app, |root| Some(model.remaining(root)));
        }
        all.push(state);
    }
    all
}

/// What is still to come of a model while the program that runs it is downloaded, which is first.
fn rest(app: &App, remaining: impl FnOnce(&Path) -> Option<u64>) -> u64 {
    let root = models_root(app).ok();
    root.and_then(|root| remaining(&root)).unwrap_or(0)
}

pub(in crate::daemon) fn state(app: &App, id: &str) -> Option<State> {
    states(app).into_iter().find(|state| state.id == id)
}

/// Whether the download of this model runs. Another one in its place is an error.
pub(in crate::daemon) fn running(app: &App, model: &Model) -> Result<bool> {
    let lane = lane(&model.way);
    let states = states(app);
    let Some(state) = states
        .iter()
        .find(|state| state.running() && !state.stopped && Some(state.lane) == lane)
    else {
        return Ok(false);
    };
    ensure!(
        state.id == model.id,
        "{} is still being downloaded. {} can follow when it is done",
        state.id,
        model.name
    );
    Ok(true)
}

/// Bytes to download, with the program that runs the model. Where only the hub knows them it is
/// asked, which also shows whether it gives the model at all.
pub(in crate::daemon) fn cost(app: &App, model: &Model) -> Result<u64> {
    let root = models_root(app)?;
    let bytes = match &model.way {
        Way::Flash => {
            let flash = Flash::wanted(&root, None, None).map_err(|error| said(model, error))?;
            fetch::preview_bytes(&root, &flash.files)
        }
        Way::Audio => {
            let ids = std::slice::from_ref(&model.id);
            let mut bytes = engine()?.map_or(0, |engine| engine.size);
            bytes += graphics().map_or(0, |engine| engine.size);
            for one in audio_models::select(&root, ids)? {
                bytes += one.preview()?.2;
            }
            for one in audio_catalog::select(&root, ids)? {
                bytes += one.missing().map_err(|error| said(model, error))?;
            }
            bytes
        }
        _ => model.bytes.context("Its size is not known")?,
    };
    if let Ok(free) = fs2::available_space(&root) {
        ensure!(
            bytes <= free,
            "{} needs {}, and the disk with the models has {} free",
            model.name,
            size(bytes),
            size(free)
        );
    }
    Ok(bytes)
}

/// The audio.cpp that has to be downloaded first. A user's own is left alone.
fn engine() -> Result<Option<Asset>> {
    if audiocpp::external() {
        return Ok(None);
    }
    audio_engine::pending()
}

/// The second engine, for a graphics card, where there is one.
fn graphics() -> Option<Asset> {
    (!audiocpp::external())
        .then(acemusic::audio_install::graphics_pending)
        .flatten()
}

/// Bytes as they are read.
pub(in crate::daemon) fn size(bytes: u64) -> String {
    match bytes as f64 {
        0.0 => "0 MB".into(),
        bytes if bytes >= 1e9 => format!("{:.1} GB", bytes / 1e9),
        bytes => format!("{:.0} MB", (bytes / 1e6).max(1.0)),
    }
}

/// Download a model, or go on following the download of it that runs.
pub(in crate::daemon) fn start(app: &Arc<App>, model: &Model) -> Result<()> {
    ensure!(
        !app.closing.load(Ordering::Acquire),
        "Service is shutting down"
    );
    if model.installed || running(app, model)? {
        return Ok(());
    }
    if let Some(reason) = &model.reason {
        bail!("{} cannot run here: {reason}", model.name);
    }
    match &model.way {
        Way::Picture => pictures::configure(app, &json!({"install": model.id})).map(drop),
        Way::Writer => local_ai::configure(app, &json!({"pull": model.id, "keep": true})).map(drop),
        Way::Encoder => encoder::configure(app, &json!({"install": true})).map(drop),
        Way::Songs(_) | Way::Clips => bail!(
            "{} runs online. Enter the key of its provider in Settings",
            model.name
        ),
        Way::Flash | Way::Parts(..) | Way::Cover | Way::Audio => begin(app, model),
    }
}

/// Stop the download of a model. What arrived is kept for the next time.
pub(in crate::daemon) fn cancel(app: &Arc<App>, id: &str) -> Result<()> {
    let state = state(app, id).filter(State::running);
    match state
        .with_context(|| format!("{id} is not being downloaded"))?
        .lane
    {
        Lane::Music => app.shop.music.stop(),
        Lane::Audio => app.shop.audio.stop(),
        Lane::Pictures => app.pictures.install().stop(),
        Lane::Writing => app.local_ai.pull.stop(),
        Lane::Encoder => app.encoder.stop(),
    }
    Ok(())
}

fn begin(app: &Arc<App>, model: &Model) -> Result<()> {
    let root = models_root(app)?;
    let job = match lane(&model.way) {
        Some(Lane::Music) => &app.shop.music,
        Some(Lane::Audio) => &app.shop.audio,
        _ => bail!("Nothing to download"),
    };
    let about = Install {
        id: model.id.clone(),
        text: String::new(),
        parts: match &model.way {
            Way::Parts(parts, _) => Some((*parts, root.clone())),
            Way::Cover => Some((SHEET, root.clone())),
            _ => None,
        },
    };
    let (app, model) = (app.clone(), model.clone());
    let begun = job.begin(about, Progress::default(), move |job| {
        let done = work(&app, job, &model, &root);
        job.change(|job| job.about.text.clear());
        done.map_err(|error| match error.is::<fetch::Cancelled>() {
            true => error,
            false => said(&model, error),
        })
    });
    // Two asked at the same moment.
    ensure!(begun, "Another download has just begun");
    Ok(())
}

fn work(app: &App, job: &Work<Install>, model: &Model, root: &Path) -> Result<()> {
    let cancel = &*job.cancel;
    let mut follow = |step: &Progress| {
        job.change(|job| {
            // While a file is checked the numbers are the file's own.
            if !step.checking {
                job.progress = step.clone();
            }
            job.progress.checking = step.checking;
        });
    };
    let mut log = |line: &str| {
        job.change(|job| {
            job.progress.checking = false;
            job.about.text = line.into();
        });
    };
    match &model.way {
        Way::Flash => {
            let flash = Flash::wanted(root, None, None)?;
            fetch::download(&flash.hub, &flash.files, root, cancel, &mut follow)?;
            runtime::Profile::Flash.prepare_until(cancel, &mut log)?;
        }
        Way::Parts(parts, _) => parts.setup(root, None, cancel, &mut follow, &mut log)?,
        Way::Cover => {
            SHEET.setup(root, None, cancel, &mut follow, &mut log)?;
            write_settings(&json!({"sheetsage2": root.join("sheetsage2")}))?;
        }
        Way::Audio => {
            let (first, second) = (engine()?, graphics());
            if first.is_some() || second.is_some() {
                // The model follows, so its bytes are still to come.
                let bytes = cost(app, model)?;
                let mut follow = |step: &Progress| {
                    follow(&Progress {
                        bytes,
                        ..step.clone()
                    })
                };
                if let Some(engine) = first {
                    audio_engine::install(&engine, cancel, &mut follow)
                        .context("Installing audio.cpp")?;
                }
                if second.is_some()
                    && let Err(error) = audio_engine::add_graphics(cancel, &mut follow)
                {
                    // The models run without it, and the next start of the app tries again.
                    if error.is::<acemusic::fetch::Cancelled>() {
                        return Err(error);
                    }
                    eprintln!("The audio.cpp engine for graphics cards: {error:#}");
                }
            }
            let ids = std::slice::from_ref(&model.id);
            for one in audio_models::select(root, ids)? {
                one.install(None, cancel, &mut follow)?;
            }
            for one in audio_catalog::select(root, ids)? {
                one.install(None, cancel, &mut follow)?;
            }
            if model.kind == "singing" {
                runtime::add_singing(cancel, &mut log)?;
            }
            // Who downloads a model wants to use it; a music model is changed on its own.
            if model.kind != "music" {
                audiocpp::choose(root, &model.id)?;
            }
        }
        _ => bail!("Nothing to download"),
    }
    Ok(())
}

/// Why a download failed, for somebody who can do something about it.
fn said(model: &Model, error: anyhow::Error) -> anyhow::Error {
    let name = &model.name;
    if error.is::<fetch::ModelsInUse>() {
        return anyhow::anyhow!(
            "{name} was downloaded, but the service uses files that it replaces. Download it once more in Setup, which stops the service for that"
        );
    }
    if let Some(refused) = error.downcast_ref::<fetch::Refused>() {
        return anyhow::anyhow!(
            "Hugging Face gives {} only to accounts that accepted its terms, or not at all. The user can accept them at https://huggingface.co/{} and download {name} in Setup, where a token can be entered",
            refused.repository,
            refused.repository
        );
    }
    if let Some(command) = error.downcast_ref::<runtime::CommandFailed>() {
        let last = command.output.len().saturating_sub(5);
        return anyhow::anyhow!(
            "{name} was downloaded, but its Python packages could not be set up: {}",
            command.output[last..].join("\n")
        );
    }
    anyhow::anyhow!("{error:#}")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn model() -> Model {
        Model::new("yue2", "YuE2", "music", Way::Flash)
    }

    #[test]
    fn a_failure_says_what_the_user_can_do() {
        let held = anyhow::Error::new(fetch::ModelsInUse).context("Preparing YuE2");
        assert!(said(&model(), held).to_string().contains("Setup"));
        let refused = anyhow::Error::new(fetch::Refused {
            endpoint: "https://huggingface.co".into(),
            repository: "a/b".into(),
            status: 401,
            token: false,
        });
        let text = said(&model(), refused).to_string();
        assert!(text.contains("https://huggingface.co/a/b") && text.contains("token"));
        let failed = anyhow::Error::new(runtime::CommandFailed {
            status: "exit code: 1".into(),
            output: (0..30).map(|n| format!("line {n}")).collect(),
        });
        let text = said(&model(), failed).to_string();
        assert!(text.contains("line 29") && !text.contains("line 20"));
        assert_eq!(
            said(&model(), anyhow::anyhow!("disk").context("Preparing")).to_string(),
            "Preparing: disk"
        );
    }

    #[test]
    fn sizes_are_read_at_a_glance() {
        assert_eq!(size(10_301_629_120), "10.3 GB");
        assert_eq!(size(62_000_000), "62 MB");
        assert_eq!((size(3), size(0)), ("1 MB".into(), "0 MB".into()));
    }

    #[test]
    fn the_parts_of_a_model_count_as_they_arrive() {
        let root = tempfile::tempdir().unwrap();
        let job = Job::default();
        let about = Install {
            id: "sheetsage2".into(),
            text: String::new(),
            parts: Some((SHEET, root.path().into())),
        };
        job.begin(about, Progress::default(), |_| Ok(()));
        let seen = job.look(|job| Install::seen(Lane::Music, job)).unwrap();
        assert_eq!((seen.bytes, seen.done), (SHEET.bytes(), 0));
    }
}
