//! The music model and the folders of the service. Both are settings read at its start, so a change
//! of either saves them and starts the service again. A model that does not load gives way to the
//! one before it (`acemusic::settings::ModelSwitch`).
use super::{App, write_settings};
use acemusic::music::{self, Source};
use anyhow::{Context, Result, bail};
use serde_json::{Value, json};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::atomic::Ordering,
};

/// `GET /api/models/installed`: the music models that can be used at once.
pub(super) fn installed(app: &App) -> Result<Value> {
    // Recheck the service's directory on demand. A user can add weights
    // while this process is running. Never accept a path from the page.
    let root = PathBuf::from(
        app.settings.lock().unwrap()["models"]
            .as_str()
            .context("Missing models directory")?,
    );
    let found = acemusic::models::inspect(&root, None);
    let flash = if app.launch["recommended"]["runtime"] == "mlx" {
        found.mlx_ready(app.launch_options["bits"].as_str())
    } else {
        !found.precisions.is_empty()
    };
    // Setup may prepare a shared environment on first launch. A quick
    // switch must already pass the service's runtime checks.
    let step15 =
        if !found.step15.is_empty() && acemusic::runtime::Profile::Step15.preferred().available() {
            found.step15
        } else {
            Vec::new()
        };
    let mut inventory = json!({
        "flash": flash && found.dit && found.decoder,
        "step15": step15,
        "api": acemusic::online::songs(),
    });
    // Those that come in one form; of the others there is a list of what is installed.
    for model in music::ALL {
        if let (Source::Parts { check, .. }, Some(name)) = (model.source, model.flag) {
            let launch = json!({"model": model.id});
            inventory[name] = json!(check(&root, &launch, model.profile.preferred()).is_ok());
        }
    }
    super::audiocpp::inventory(&mut inventory, &root);
    Ok(inventory)
}

/// Whether the model of a launch can be used from this folder.
fn check(app: &App, launch: &Value, models: &Path, changing: bool) -> Result<()> {
    let model = music::of(launch);
    match model.source {
        Source::Parts { check, .. } => check(models, launch, model.profile.preferred())?,
        Source::AudioCpp => {
            let named = |field: &str| launch[field].as_str();
            super::audiocpp::resolve(
                models,
                named("audiocpp").context("Choose an audio.cpp model")?,
                named("audiocpp_version").unwrap_or(super::audiocpp::PIN),
            )?;
        }
        // Nothing to look for in the folder of the models.
        Source::Online => {
            if changing && !acemusic::online::songs_ready() {
                bail!("Enter an ACE Music API key first");
            }
        }
        Source::Flash if changing && app.launch["recommended"]["runtime"] == "mlx" => {
            let found = acemusic::models::inspect(models, None);
            if !found.mlx_ready(app.launch_options["bits"].as_str()) {
                bail!(
                    "The models directory must contain an MLX language model, drafter, dit and decoder"
                );
            }
        }
        Source::Flash => {
            if !acemusic::plan::Precision::ALL
                .into_iter()
                .map(|precision| precision.directory())
                .chain(acemusic::fetch::MLX_FOLDERS)
                .any(|name| models.join(name).is_dir())
                || !models.join("dit").is_dir()
                || !models.join("decoder").is_dir()
            {
                bail!("The models directory must contain the lm, dit and decoder folders");
            }
        }
    }
    Ok(())
}

/// `POST /api/settings`: check the folders and the launch choices, save them and begin anew with
/// them. `leaving` runs when nothing can go wrong any more, just before the service ends; no song
/// can be ordered meanwhile.
pub(super) fn change(app: &App, data: &Value, leaving: impl FnOnce()) -> Result<()> {
    let _admission = app.admission.lock().unwrap();
    if app.profiles.lock().unwrap().active() {
        bail!("A performance profile is running");
    }
    // A settings request arriving after shutdown must not turn that exit
    // into a restart or change the saved directories during cleanup.
    if app.closing.load(Ordering::Acquire) {
        bail!("Service is shutting down");
    }
    let expand = |name: &str| -> Result<PathBuf> {
        let path = data
            .get(name)
            .with_context(|| format!("'{name}'"))?
            .as_str()
            .context("expected str, bytes or os.PathLike object")?;
        Ok(if path == "~" {
            crate::service::home()
        } else if let Some(relative) = path.strip_prefix("~/") {
            crate::service::home().join(relative)
        } else {
            PathBuf::from(path)
        })
    };
    let mut models = expand("models")?;
    // The folder around the models is a usual slip. One without any is taken as it is: they can
    // be downloaded into it.
    if app.settings.lock().unwrap()["models"]
        .as_str()
        .map(Path::new)
        != Some(&models)
        && let Some(holder) = acemusic::models::holder(&models)
    {
        models = holder;
    }
    let audio = expand("audio")?;
    let mut launch = data
        .get("launch")
        .filter(|value| !value.is_null())
        .map(acemusic::settings::checked_launch)
        .transpose()?;
    // Older clients may only edit the directories or Flash tuning.
    if let Some(next) = &mut launch {
        for key in music::fields() {
            if next.get(key).is_none()
                && let Some(saved) = app.launch["saved"].get(key)
            {
                next[key] = saved.clone();
            }
        }
    }
    let requested = if app.launch["model_source"] == "cli" {
        &app.launch
    } else {
        launch.as_ref().unwrap_or(&app.launch)
    };
    let selection = requested.clone();
    let requested = &selection;
    let changing_model = !music::same(requested, &app.launch);
    // An omitted adapter keeps the current one during unrelated settings edits.
    // Changing model drops it. Explicit null always unloads, even after file deletion.
    let edits = |slot: &str| data["launch"].get(slot).is_some();
    let edit_lora = edits("lora") || edits("dit_lora");
    if edit_lora && app.launch["model_source"] == "cli" {
        bail!("This service uses command-line model settings. Restart it with --lora");
    }
    if let Some(next) = &mut launch {
        for (slot, strength) in acemusic::settings::LORA_SLOTS {
            if !changing_model && !edits(slot) {
                for key in [slot, strength] {
                    if let Some(saved) = app.launch["saved"].get(key) {
                        next[key] = saved.clone();
                    }
                }
            } else if let Some(path) = next[slot].as_str() {
                let path = path
                    .strip_prefix("~/")
                    .map(|p| crate::service::home().join(p))
                    .unwrap_or_else(|| PathBuf::from(path));
                if !path.is_absolute()
                    || !(path.is_dir()
                        || (path.is_file() && path.extension().is_some_and(|e| e == "safetensors")))
                {
                    bail!("Choose an existing local LoRA .safetensors file or adapter folder");
                }
                next[slot] = json!(crate::service::canonical(path)?);
            }
        }
    }
    check(app, requested, &models, changing_model)?;
    let changing_model = changing_model || edit_lora;
    if !app.current_group()?.is_empty() {
        bail!("A song is being generated; change the directories when it has finished");
    }
    fs::create_dir_all(&audio)?;
    let mut values = json!({"models":crate::service::canonical(models)?,"audio":crate::service::canonical(audio)?});
    // The launch choices are optional: a request without them leaves them as saved.
    if let Some(checked) = launch {
        let next_depth = checked["loop_depth"].as_u64().unwrap_or(2);
        // The existing store restores songs on restart, but never replays its queue.
        if (changing_model || app.launch["loop_depth"] != next_depth)
            && app
                .store
                .lock()
                .unwrap()
                .jobs()?
                .iter()
                .any(|job| job.enqueued)
        {
            if changing_model {
                bail!("Wait for queued songs to finish before changing models");
            }
            bail!("Wait for queued songs to finish before changing loop depth");
        }
        values["launch"] = checked;
    }
    // The card is one of the computer and not of a model, so it lies beside the launch choices.
    // A request without it leaves it, null gives the choice back to us.
    if let Some(card) = data.get("gpu") {
        values["gpu"] = match card.as_u64() {
            Some(index) => json!(
                acemusic::hardware::known()
                    .choices()
                    .iter()
                    .find(|gpu| u64::from(gpu.index) == index)
                    .and_then(|gpu| gpu.cuda_uuid.as_ref())
                    .with_context(|| format!("No graphics card {index} to choose here"))?
            ),
            None if card.is_null() => Value::Null,
            None => bail!("Invalid value for gpu"),
        };
    }
    if changing_model && app.info.lock().unwrap()["readiness"] == "ready" {
        // The old directories may have been provided on the command line.
        let previous = json!({"models":app.launch_options["models"],
            "audio":app.launch_options["out"], "launch":app.launch["saved"]});
        acemusic::settings::ModelSwitch::save(&values, &previous)?;
    } else {
        write_settings(&values)?;
    }
    leaving();
    app.restart.store(true, Ordering::Release);
    app.closing.store(true, Ordering::Release);
    Ok(())
}
