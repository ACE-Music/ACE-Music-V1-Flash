//! A program that ends when the service ends, also when that was killed.
use anyhow::{Context, Result};
use std::process::Child;
#[cfg(unix)]
use std::process::{Command, Stdio};

pub(super) struct Watch {
    #[cfg(unix)]
    watcher: Child,
    #[cfg(windows)]
    _job: super::windows_job::JobObject,
}

impl Watch {
    /// Watch `child`. One that cannot be watched is ended.
    pub(super) fn over(child: &mut Child) -> Result<Self> {
        let watch = Self::begin(child);
        if watch.is_err() {
            let _ = child.kill();
            let _ = child.wait();
        }
        watch.context("The program could not be watched")
    }

    #[cfg(unix)]
    fn begin(child: &Child) -> Result<Self> {
        // Its input ends with this service, however that ends.
        let watcher = Command::new("/bin/sh")
            .args(["-c", "cat >/dev/null; kill \"$0\" 2>/dev/null"])
            .arg(child.id().to_string())
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()?;
        Ok(Self { watcher })
    }

    #[cfg(windows)]
    fn begin(child: &Child) -> Result<Self> {
        let _job = super::windows_job::JobObject::attach(child)?;
        Ok(Self { _job })
    }

    /// Stop watching, before the program is waited for: it is known only by its number, which
    /// another one may have after that.
    pub(super) fn end(&mut self) {
        #[cfg(unix)]
        {
            let _ = self.watcher.kill();
            let _ = self.watcher.wait();
        }
    }
}

impl Drop for Watch {
    fn drop(&mut self) {
        self.end();
    }
}
