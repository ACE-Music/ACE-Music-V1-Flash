//! The optional audio encoder, downloaded from the page on the first edit of an uploaded song.
//!
//! Its files are new to the models folder, so the service that holds the folder goes on
//! running, and the engine looks for them again with every upload it encodes.
use super::App;
use acemusic::{addons::Addons, fetch::Progress};
use anyhow::{Context, Result, bail};
use serde_json::{Value, json};
use std::{path::PathBuf, sync::Arc};

const PARTS: Addons = Addons {
    step10: false,
    yue2: false,
    sheetsage2: false,
    audio_encoder: true,
    step: None,
};

/// Each folder of the download reports its own bytes; the page shows one sum.
#[derive(Default)]
struct Tally {
    folder: String,
    before: u64,
    size: u64,
    here: u64,
}

impl Tally {
    fn follow(&mut self, progress: &Progress) {
        // While a file is checked the numbers are the file's own.
        if progress.checking {
            return;
        }
        let folder = progress
            .file
            .split('/')
            .take(2)
            .collect::<Vec<_>>()
            .join("/");
        let folder = if folder.starts_with("./") {
            "."
        } else {
            &folder
        };
        if self.folder != folder {
            self.before += self.size;
            self.folder = folder.into();
        }
        (self.size, self.here) = (progress.bytes, progress.bytes_done);
    }

    fn bytes(&self) -> u64 {
        self.before + self.here
    }
}

fn models_root(app: &App) -> Result<PathBuf> {
    Ok(PathBuf::from(
        app.settings.lock().unwrap()["models"]
            .as_str()
            .context("Missing models directory")?,
    ))
}

/// `GET /api/encoder`: what is still to download, and the download that runs.
pub(super) fn overview(app: &App) -> Result<Value> {
    let missing: u64 = PARTS
        .preview_by_directory(&models_root(app)?)
        .into_iter()
        .map(|(_, bytes)| bytes)
        .sum();
    Ok(json!({
        "installed": missing == 0,
        "download": missing,
        "install": app.encoder.look(|job| job.shown(json!({}))),
    }))
}

/// `POST /api/encoder`: `install` starts the download and `cancel` stops it.
pub(super) fn configure(app: &Arc<App>, data: &Value) -> Result<Value> {
    if data["cancel"] == true {
        app.encoder.stop();
    } else if data["install"] == true {
        start(app)?;
    } else {
        bail!("Give install or cancel");
    }
    overview(app)
}

fn start(app: &Arc<App>) -> Result<()> {
    let root = models_root(app)?;
    let whole = Progress {
        bytes: PARTS.bytes(),
        ..Progress::default()
    };
    // Asked for twice, for example from two open pages: both follow the one download.
    app.encoder.begin((), whole, move |work| {
        let mut tally = Tally::default();
        PARTS.download(&root, None, &work.cancel, &mut |progress| {
            tally.follow(progress);
            work.change(|job| {
                job.progress.checking = progress.checking;
                job.progress.bytes_done = tally.bytes();
            });
        })
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_folders_of_the_download_count_as_one() {
        let mut tally = Tally::default();
        let mut at = |file: &str, bytes_done, bytes, checking| {
            tally.follow(&Progress {
                file: file.into(),
                bytes_done,
                bytes,
                checking,
                ..Progress::default()
            });
            tally.bytes()
        };
        assert_eq!(at("audio-encoder/ms2/a.safetensors", 0, 60, true), 0);
        assert_eq!(at("audio-encoder/ms2/a.safetensors", 40, 100, false), 40);
        assert_eq!(at("audio-encoder/ms2/b.json", 100, 100, false), 100);
        assert_eq!(at("audio-encoder/tokenizer/c.json", 5, 50, false), 105);
        // A check in between changes nothing.
        assert_eq!(at("./lm/model.safetensors", 7, 900, true), 105);
        assert_eq!(at("./lm/model.safetensors", 0, 1000, false), 150);
        assert_eq!(at("./lm/loop/weights.safetensors", 1000, 1000, false), 1150);
    }
}
