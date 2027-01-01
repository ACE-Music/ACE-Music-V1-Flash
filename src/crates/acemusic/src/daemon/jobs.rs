//! Downloads that go on in the background. Each part of the service that fetches something has a
//! `Job` for it: one at a time, which can be stopped, with how far it has come and how it ended
//! for whoever looks. What a page is told of it is the part's own.
use acemusic::fetch::{Cancelled, Progress};
use anyhow::Result;
use serde_json::{Value, json};
use std::{
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    thread::{self, JoinHandle},
};

/// The download that runs, or the last one.
pub(super) struct Job<T = ()>(Arc<Mutex<Option<State<T>>>>);

pub(super) struct State<T> {
    /// What is downloaded, as its part of the service needs it.
    pub about: T,
    /// `running`, `complete`, `cancelled` or `failed`.
    pub status: &'static str,
    pub error: Option<String>,
    pub progress: Progress,
    cancel: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

/// A download for the one who does the work.
pub(super) struct Work<T> {
    job: Job<T>,
    pub cancel: Arc<AtomicBool>,
}

impl<T> Default for Job<T> {
    fn default() -> Self {
        Self(Arc::default())
    }
}

impl<T> State<T> {
    /// Whether it was asked to end. It may wait for an answer a little longer.
    pub fn stopped(&self) -> bool {
        self.cancel.load(Ordering::Acquire)
    }

    fn goes_on(&self) -> bool {
        self.status == "running" && !self.stopped()
    }

    /// How far it has come, in the fields that replies have for it, after those of `about`.
    pub fn shown(&self, mut about: Value) -> Value {
        about["status"] = json!(self.status);
        about["error"] = json!(self.error);
        about["checking"] = json!(self.progress.checking);
        about["bytes"] = json!(self.progress.bytes);
        about["bytes_done"] = json!(self.progress.bytes_done);
        about
    }
}

impl<T> Work<T> {
    pub fn change(&self, act: impl FnOnce(&mut State<T>)) {
        let mut state = self.job.0.lock().unwrap();
        // After a stop another may have taken the place of this one.
        let mine = |state: &&mut State<T>| Arc::ptr_eq(&state.cancel, &self.cancel);
        if let Some(state) = state.as_mut().filter(mine) {
            act(state);
        }
    }

    pub fn follow(&self, progress: &Progress) {
        self.change(|state| state.progress = progress.clone());
    }
}

impl<T> Job<T> {
    /// What `read` makes of the last download, or nothing when there was none.
    pub fn look<R>(&self, read: impl FnOnce(&State<T>) -> R) -> Option<R> {
        self.0.lock().unwrap().as_ref().map(read)
    }

    /// Ask the download to end. What arrived is kept for the next time.
    pub fn stop(&self) {
        self.look(|state| state.cancel.store(true, Ordering::Release));
    }

    /// Whether one runs that nobody has stopped.
    pub fn runs(&self) -> bool {
        self.look(State::goes_on) == Some(true)
    }
}

impl<T: Send + 'static> Job<T> {
    /// Begin `work` in the background, unless a download runs; whether it was begun. One that was
    /// stopped is no hindrance: the new one waits for its end, because both may write the same
    /// files.
    pub fn begin(
        &self,
        about: T,
        progress: Progress,
        work: impl FnOnce(&Work<T>) -> Result<()> + Send + 'static,
    ) -> bool {
        let mut state = self.0.lock().unwrap();
        if state.as_ref().is_some_and(State::goes_on) {
            return false;
        }
        let before = state.take().and_then(|state| state.thread);
        let cancel = Arc::new(AtomicBool::new(false));
        let mine = Work {
            job: Job(self.0.clone()),
            cancel: cancel.clone(),
        };
        let thread = thread::spawn(move || {
            if let Some(before) = before {
                let _ = before.join();
            }
            let done = match mine.cancel.load(Ordering::Acquire) {
                true => Err(Cancelled.into()),
                false => work(&mine),
            };
            mine.change(|state| {
                (state.status, state.error) = match done {
                    Ok(()) => ("complete", None),
                    Err(error) if error.is::<Cancelled>() || state.stopped() => ("cancelled", None),
                    Err(error) => ("failed", Some(format!("{error:#}"))),
                }
            });
        });
        *state = Some(State {
            about,
            status: "running",
            error: None,
            progress,
            cancel,
            thread: Some(thread),
        });
        true
    }
}

#[cfg(test)]
pub(super) mod tests {
    use super::*;
    use anyhow::{anyhow, bail};
    use std::{sync::mpsc, time::Duration};

    impl<T> Job<T> {
        /// How the download ended, once it has.
        pub fn ended(&self) -> (&'static str, Option<String>) {
            for _ in 0..2000 {
                let now = self.look(|state| (state.status, state.error.clone()));
                match now.expect("a download") {
                    ("running", _) => thread::sleep(Duration::from_millis(10)),
                    ended => return ended,
                }
            }
            panic!("the download never ends");
        }
    }

    #[test]
    fn one_can_be_stopped_and_the_next_waits_for_its_end() {
        let job = Job::<&str>::default();
        let (news, heard) = mpsc::channel();
        // One that is told when it may end, however long ago it was stopped: it waits for an answer.
        let slow = |name: &'static str, end: Result<()>| {
            let (news, (go, may)) = (news.clone(), mpsc::channel::<()>());
            let begun = job.begin(name, Progress::default(), move |work| {
                let step = |bytes_done| Progress {
                    bytes: 4,
                    bytes_done,
                    ..Progress::default()
                };
                let stopped = || work.cancel.load(Ordering::Acquire);
                work.follow(&step(1));
                news.send((name, "began", stopped())).unwrap();
                let _ = may.recv();
                work.follow(&step(3));
                news.send((name, "ended", stopped())).unwrap();
                end
            });
            begun.then_some(go)
        };
        let next = || heard.recv_timeout(Duration::from_secs(20)).unwrap();
        let shown = || job.look(|state| state.shown(json!({"name": state.about})));
        assert_eq!(shown(), None);

        let first = slow("first", Ok(())).unwrap();
        assert_eq!(next(), ("first", "began", false));
        assert_eq!(
            shown().unwrap(),
            json!({"name": "first", "status": "running", "error": null, "checking": false,
                "bytes": 4, "bytes_done": 1})
        );
        assert!(slow("no", Ok(())).is_none());

        job.stop();
        assert!(!job.runs());
        let second = slow("second", Err(anyhow!("No network"))).unwrap();
        assert!(job.runs());
        assert_eq!(shown().unwrap()["bytes_done"], 0);
        assert!(heard.recv_timeout(Duration::from_millis(100)).is_err());
        first.send(()).unwrap();
        assert_eq!(next(), ("first", "ended", true));
        // What the first still told is not told of the second.
        assert_eq!(next(), ("second", "began", false));
        assert_eq!(shown().unwrap()["bytes_done"], 1);
        second.send(()).unwrap();
        assert_eq!(next(), ("second", "ended", false));
        assert_eq!(job.ended(), ("failed", Some("No network".into())));
    }

    #[test]
    fn whatever_goes_wrong_after_a_stop_is_no_failure() {
        let job = Job::<()>::default();
        // One that has begun and waits to be told that it may end.
        let waits = |error| {
            let ((go, may), (news, heard)) = (mpsc::channel::<()>(), mpsc::channel());
            let begun = job.begin((), Progress::default(), move |_| {
                news.send(())?;
                may.recv()?;
                Err(error)
            });
            assert!(begun);
            heard.recv().unwrap();
            go
        };
        for error in [anyhow!("The connection is gone"), Cancelled.into()] {
            let go = waits(error);
            job.stop();
            go.send(()).unwrap();
            assert_eq!(job.ended(), ("cancelled", None));
        }
        // One that is stopped while it waits for the one before it does nothing at all.
        let go = waits(anyhow!("The connection is gone"));
        job.stop();
        assert!(job.begin((), Progress::default(), |_| bail!("It was begun")));
        job.stop();
        go.send(()).unwrap();
        assert_eq!(job.ended(), ("cancelled", None));
    }
}
