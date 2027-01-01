//! `/api/language/providers`: the providers of online language models in Settings, and pi, which
//! speaks with them.
use super::{App, jobs::Job, pi};
use acemusic::{fetch::Progress, language_providers};
use anyhow::{Context, Result, anyhow, bail, ensure};
use serde_json::{Value, json};
use std::sync::{Arc, atomic::Ordering};

const BUSY: &str = "pi is already being downloaded";

/// `GET /api/language/providers`
pub(super) fn overview(app: &App) -> Result<Value> {
    let (catalogue, starting) = pi::catalogue_so_far();
    let mut all = language_providers::overview(&catalogue);
    all["pi"] = acemusic::pi::card();
    all["pi"]["starting"] = json!(starting);
    all["pi"]["error"] = json!(pi::failure());
    all["pi"]["job"] = card(&app.pi);
    Ok(all)
}

/// What the page shows of the installation; null for none. One that was stopped is not shown any
/// more, although it may wait for an answer a little longer.
fn card(job: &Job) -> Value {
    let shown = job.look(|job| {
        (!job.stopped()).then(|| {
            json!({"running": job.status == "running", "done": job.progress.bytes_done,
                "total": job.progress.bytes, "error": job.error})
        })
    });
    json!(shown.flatten())
}

fn install(job: &Job) -> Result<()> {
    let begun = job.begin((), Progress::default(), |work| {
        acemusic::pi::install(&work.cancel, &mut |step| work.follow(step))?;
        // The one before it may still run, and its folder can go only after that.
        pi::changed();
        acemusic::pi::remove_older();
        Ok(())
    });
    ensure!(begun, BUSY);
    Ok(())
}

fn uninstall(job: &Job, remove: impl Fn() -> Result<()>) -> Result<()> {
    ensure!(!job.runs(), BUSY);
    let mut gone = Ok(());
    // A page that looks at its models meanwhile may have started it again.
    for _ in 0..3 {
        pi::changed();
        gone = remove();
        if gone.is_ok() {
            break;
        }
    }
    pi::changed();
    // What the last installation came to is of no interest now.
    job.stop();
    gone
}

/// `POST /api/language/providers`. `gone` says whether nobody waits for the answer any more.
pub(super) fn configure(app: &Arc<App>, data: &Value, gone: impl Fn() -> bool) -> Result<Value> {
    let mut more = None;
    if data["install"] == true {
        install(&app.pi)?;
    } else if data["stop"] == true {
        app.pi.stop();
    } else if data["uninstall"] == true {
        uninstall(&app.pi, acemusic::pi::remove)?;
    } else if data["retry"] == true {
        // After a failure pi is not started for a while; this is somebody who has seen why.
        pi::changed();
    } else if data["save"].is_object() {
        more = Some(("saved", json!(language_providers::save(&data["save"])?)));
    } else if let Some(id) = data["remove"].as_str() {
        language_providers::remove(id)?;
    } else if let Some(id) = data["find"].as_str() {
        more = Some(("found", json!(language_providers::find(id)?)));
    } else if let Some(id) = data["test"]["id"].as_str() {
        let model = data["test"]["model"].as_str().context("Choose a model")?;
        let stopped = || app.closing.load(Ordering::Acquire) || gone();
        let (said, took) = pi::try_out(id, model, stopped)
            .map_err(|error| anyhow!(language_providers::without_keys(&format!("{error:#}"))))?;
        let seconds = (took.as_secs_f64() * 10.0).round() / 10.0;
        more = Some(("tested", json!({"seconds": seconds, "said": said})));
    } else {
        bail!("Choose a provider");
    }
    let mut all = overview(app)?;
    if let Some((name, value)) = more {
        all[name] = value;
    }
    Ok(all)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{cell::Cell, sync::mpsc};

    #[test]
    fn a_removal_waits_for_no_installation_that_was_stopped() {
        let job = Job::default();
        let ((go, may), (news, heard)) = (mpsc::channel::<()>(), mpsc::channel());
        assert_eq!(card(&job), Value::Null);
        job.begin((), Progress::default(), move |work| {
            work.change(|job| (job.progress.bytes_done, job.progress.bytes) = (1, 4));
            news.send(())?;
            may.recv()?;
            bail!("No network")
        });
        heard.recv().unwrap();
        assert_eq!(
            card(&job),
            json!({"running": true, "done": 1, "total": 4, "error": null})
        );
        let removed = Cell::new(0);
        let remove = || {
            removed.set(removed.get() + 1);
            Ok(())
        };
        assert_eq!(uninstall(&job, remove).unwrap_err().to_string(), BUSY);
        assert_eq!(install(&job).unwrap_err().to_string(), BUSY);
        assert_eq!(removed.get(), 0);
        // Stopped, it is gone for the page although it still waits.
        job.stop();
        assert_eq!(card(&job), Value::Null);
        uninstall(&job, remove).unwrap();
        go.send(()).unwrap();
        assert_eq!(job.ended().0, "cancelled");
        assert_eq!((removed.get(), card(&job)), (1, Value::Null));

        // What went wrong stays to be read until something else is done.
        job.begin((), Progress::default(), |_| bail!("No network"));
        job.ended();
        assert_eq!(
            card(&job),
            json!({"running": false, "done": 0, "total": 0, "error": "No network"})
        );
        uninstall(&job, remove).unwrap();
        assert_eq!((removed.get(), card(&job)), (2, Value::Null));

        // One that is still in use is tried again, and then told.
        let tried = Cell::new(0);
        let held = || {
            tried.set(tried.get() + 1);
            bail!("in use")
        };
        assert_eq!(uninstall(&job, held).unwrap_err().to_string(), "in use");
        assert_eq!(tried.get(), 3);
    }
}
