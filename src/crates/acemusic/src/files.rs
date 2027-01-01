//! How a file of ours is written: whole beside its place, then moved there in one step. Who reads
//! it meanwhile reads the earlier one, and a full disk or a computer that goes off leaves that.
use std::{
    fs::{self, File, OpenOptions},
    io::{self, Write},
    path::Path,
    thread,
    time::{Duration, Instant},
};
use tempfile::TempPath;

/// How long Windows may hold a file that somebody reads, a virus scanner for example.
const FILE: Duration = Duration::from_millis(500);
/// How long it may hold a folder, for what is open in it: a song that is exported, the files of a
/// program that has just ended.
pub const FOLDER: Duration = Duration::from_secs(3);

/// Write a file. Its folder has to be there: made here, that of a deleted song would come back.
pub fn write(path: &Path, bytes: impl AsRef<[u8]>) -> io::Result<()> {
    fill(path, |file| file.write_all(bytes.as_ref()))
}

/// Write a file with what `write` puts into it. An error of it leaves the earlier file.
pub fn fill<E: From<io::Error>>(
    path: &Path,
    write: impl FnOnce(&mut File) -> Result<(), E>,
) -> Result<(), E> {
    replace(path, |next| create(next, false, write))
}

/// Write a file that only this user can read, from its first byte on.
pub fn write_private(path: &Path, bytes: &[u8]) -> io::Result<()> {
    replace(path, |next| {
        create(next, true, |file| file.write_all(bytes))
    })
}

/// Write a file where there is none. One that somebody put there meanwhile stays.
pub fn write_new(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let next = beside(path)?;
    create(&next, false, |file| file.write_all(bytes))?;
    next.persist_noclobber(path).map_err(|error| error.error)?;
    keep_name(path)
}

/// Put the file that `make` leaves at the path it is given in the place of another.
pub fn replace<E: From<io::Error>>(
    path: &Path,
    make: impl FnOnce(&Path) -> Result<(), E>,
) -> Result<(), E> {
    let next = beside(path)?;
    make(&next)?;
    patiently(FILE, || fs::rename(&next, path))?;
    Ok(keep_name(path)?)
}

/// Move a folder to a name that is free, as soon as nothing in it is open any more.
pub fn move_folder(from: &Path, to: &Path) -> io::Result<()> {
    patiently(FOLDER, || fs::rename(from, to))
}

/// Windows refuses to move or remove what is open or has just been closed: an export reads it, a
/// program ends, a virus scanner looks. Ask again until `patience` is over.
pub fn patiently(patience: Duration, mut act: impl FnMut() -> io::Result<()>) -> io::Result<()> {
    // In use, a part of it locked, a folder with a file that is still going.
    const HELD: [i32; 3] = [32, 33, 145];
    let since = Instant::now();
    loop {
        match act() {
            Err(error)
                if cfg!(windows)
                    && (error.kind() == io::ErrorKind::PermissionDenied
                        || error
                            .raw_os_error()
                            .is_some_and(|code| HELD.contains(&code)))
                    && since.elapsed() < patience =>
            {
                thread::sleep(Duration::from_millis(25));
            }
            done => return done,
        }
    }
}

/// A path for the file while it is written, removed with what is there when it goes out of use.
/// Its name is short and its own: one made of a long name could be too long for the disk.
fn beside(path: &Path) -> io::Result<TempPath> {
    let name = format!(".acemusic-{}.tmp", uuid::Uuid::new_v4().simple());
    TempPath::try_from_path(path.with_file_name(name))
}

fn create<E: From<io::Error>>(
    path: &Path,
    private: bool,
    write: impl FnOnce(&mut File) -> Result<(), E>,
) -> Result<(), E> {
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, if private { 0o600 } else { 0o666 });
    #[cfg(not(unix))]
    let _ = private;
    let mut file = options.open(path)?;
    write(&mut file)?;
    // Before it gets its name, so that a name never leads to a part of a file.
    Ok(as_far_as_possible(file.sync_all())?)
}

/// The name has to last as the file does.
fn keep_name(path: &Path) -> io::Result<()> {
    #[cfg(unix)]
    if let Some(folder) = path.parent() {
        let here = folder.as_os_str().is_empty();
        // Written to without being read, a folder cannot be opened. The file is there all the same.
        if let Ok(folder) = File::open(if here { Path::new(".") } else { folder }) {
            return as_far_as_possible(folder.sync_all());
        }
    }
    #[cfg(not(unix))]
    let _ = path;
    Ok(())
}

/// A network drive or a memory card that does not know how to sync is not a failure.
fn as_far_as_possible(synced: io::Result<()>) -> io::Result<()> {
    #[cfg(unix)]
    const UNKNOWN: [i32; 2] = [libc::ENOTTY, libc::EBADF];
    #[cfg(not(unix))]
    const UNKNOWN: [i32; 2] = [1, 50];
    match synced {
        Err(error)
            if matches!(
                error.kind(),
                io::ErrorKind::Unsupported | io::ErrorKind::InvalidInput
            ) || error
                .raw_os_error()
                .is_some_and(|code| UNKNOWN.contains(&code)) =>
        {
            Ok(())
        }
        synced => synced,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use anyhow::{Result, bail};

    fn names(folder: &Path) -> Vec<String> {
        let entries = fs::read_dir(folder).unwrap().map(Result::unwrap);
        let mut names: Vec<_> = entries
            .map(|entry| entry.file_name().into_string().unwrap())
            .collect();
        names.sort();
        names
    }

    #[test]
    fn a_file_is_replaced_whole_or_not_at_all() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("song.json");
        write(&path, "one").unwrap();
        let broken = fill(&path, |file| {
            file.write_all(b"half")?;
            // The earlier one is there until the new one is whole.
            assert_eq!(fs::read(&path)?, b"one");
            assert_eq!(names(folder.path()).len(), 2);
            bail!("The service ended")
        });
        assert_eq!(broken.unwrap_err().to_string(), "The service ended");
        assert_eq!(fs::read(&path).unwrap(), b"one");
        write(&path, "two").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"two");
        assert_eq!(names(folder.path()), ["song.json"]);
    }

    #[test]
    fn the_longest_name_a_disk_takes_can_be_written() {
        let folder = tempfile::tempdir().unwrap();
        let name = format!("{}.flac", "a".repeat(250));
        write(&folder.path().join(&name), "sound").unwrap();
        assert_eq!(names(folder.path()), [name]);
    }

    #[test]
    fn a_folder_that_is_gone_does_not_come_back() {
        let folder = tempfile::tempdir().unwrap();
        let song = folder.path().join("deleted");
        let error = write(&song.join("song.json"), "{}").unwrap_err();
        assert_eq!(error.kind(), io::ErrorKind::NotFound);
        assert!(!song.exists());
    }

    #[test]
    fn a_new_file_does_not_take_the_place_of_another() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("recipe.json");
        write_new(&path, b"ours").unwrap();
        let error = write_new(&path, b"other").unwrap_err();
        assert_eq!(error.kind(), io::ErrorKind::AlreadyExists);
        assert_eq!(fs::read(&path).unwrap(), b"ours");
        assert_eq!(names(folder.path()), ["recipe.json"]);
    }

    #[cfg(unix)]
    #[test]
    fn only_a_private_file_is_closed_to_others() {
        use std::os::unix::fs::PermissionsExt;
        let folder = tempfile::tempdir().unwrap();
        let mode = |name: &str| {
            let data = fs::metadata(folder.path().join(name)).unwrap();
            data.permissions().mode() & 0o777
        };
        fs::write(folder.path().join("plain"), "").unwrap();
        write(&folder.path().join("ours"), "").unwrap();
        write_private(&folder.path().join("keys"), b"").unwrap();
        // One that was open to all is not any more.
        fs::write(folder.path().join("older"), "").unwrap();
        write_private(&folder.path().join("older"), b"").unwrap();
        assert_eq!(mode("ours"), mode("plain"));
        assert_eq!((mode("keys"), mode("older")), (0o600, 0o600));
    }
}
