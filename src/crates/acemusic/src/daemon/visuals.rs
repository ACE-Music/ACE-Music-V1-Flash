//! The music video of a song: what the model wrote, for the page to draw, and the file the
//! page encodes. The page sends the file in pieces, so neither side holds all of it.
use super::{App, api::Reply, new_id};
use anyhow::{Context, Result, bail, ensure};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    fs,
    io::{ErrorKind, Seek, SeekFrom, Write},
    path::Path,
};

/// The last film exported from the song, and the one being written.
const VIDEO: &str = "video.mp4";
const PARTIAL: &str = "video-partial.mp4";

/// The largest piece the page may send at once.
pub(super) const PIECE_LIMIT: usize = 16 << 20;

/// The tokens, latent and score behind a song's audio. A recording from elsewhere has none.
pub(super) fn model_data(
    app: &App,
    id: &str,
    checkpoint: Option<&str>,
    elapsed: f64,
) -> Result<Reply> {
    let file = format!("visuals-{}.json", new_id());
    app.engine().call(
        "visuals",
        json!({"id": id, "checkpoint": checkpoint, "seconds": elapsed, "file": file}),
    )?;
    Ok(Reply::file(
        app.root.join(id).join(file),
        "application/json; charset=utf-8",
        true,
    ))
}

/// Delete what an export left behind when its page was closed. Called while none can run.
pub(super) fn clear(root: &Path) {
    for entry in fs::read_dir(root).into_iter().flatten().flatten() {
        let _ = fs::remove_file(entry.path().join(PARTIAL));
    }
}

/// The exported film's size and when it was made, in seconds.
pub(super) fn made(directory: &Path) -> Option<(u64, f64)> {
    let file = fs::metadata(directory.join(VIDEO)).ok()?;
    let made = file.modified().ok()?.duration_since(std::time::UNIX_EPOCH);
    Some((file.len(), made.ok()?.as_secs_f64()))
}

/// The size of the exported film, or null.
pub(super) fn exported(directory: &Path) -> Value {
    fs::metadata(directory.join(VIDEO)).map_or(Value::Null, |file| json!(file.len()))
}

/// `POST video?at=N` stores a piece at byte N, `?finish=N` publishes a file of N bytes and
/// `?cancel=1` drops an unfinished one. A piece at 0 starts a new file.
pub(super) fn receive(
    directory: &Path,
    query: &HashMap<String, String>,
    body: &[u8],
) -> Result<Value> {
    let partial = directory.join(PARTIAL);
    if query.contains_key("cancel") {
        if let Err(error) = fs::remove_file(&partial)
            && error.kind() != ErrorKind::NotFound
        {
            return Err(error.into());
        }
        return Ok(json!({"cancelled": true}));
    }
    let number = |key: &str| -> Result<Option<u64>> {
        query
            .get(key)
            .map(|value| value.parse().with_context(|| format!("'{key}'")))
            .transpose()
    };
    if let Some(size) = number("finish")? {
        let written = fs::metadata(&partial).map_or(0, |file| file.len());
        ensure!(
            size > 0 && written == size,
            "The video file is incomplete; export it again"
        );
        fs::rename(&partial, directory.join(VIDEO))?;
        return Ok(json!({"video": size}));
    }
    let Some(at) = number("at")? else {
        bail!("Not found");
    };
    ensure!(
        !body.is_empty(),
        "The video file is incomplete; export it again"
    );
    let mut file = if at == 0 {
        fs::File::create(&partial)?
    } else {
        let file = fs::OpenOptions::new().write(true).open(&partial);
        let file = file.context("The video file is incomplete; export it again")?;
        // Pieces arrive in order; only the size field near the start is written twice.
        ensure!(
            at <= file.metadata()?.len(),
            "The video file is incomplete; export it again"
        );
        file
    };
    file.seek(SeekFrom::Start(at))?;
    file.write_all(body)?;
    Ok(json!({"at": at + body.len() as u64}))
}

/// The exported film, to download or to play.
pub(super) fn film(directory: &Path) -> Result<Reply> {
    let path = directory.join(VIDEO);
    ensure!(path.is_file(), "Export the video first");
    Ok(Reply::file(path, "video/mp4", false))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn query(key: &str, value: &str) -> HashMap<String, String> {
        HashMap::from([(key.into(), value.into())])
    }

    #[test]
    fn a_film_is_published_only_when_every_piece_arrived() {
        let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let folder = &root.join("song");
        fs::create_dir_all(folder).unwrap();
        assert!(film(folder).is_err());
        assert!(exported(folder).is_null());
        // A piece without its start, a gap and a short file are refused.
        assert!(receive(folder, &query("at", "3"), b"abc").is_err());
        receive(folder, &query("at", "0"), b"abcd").unwrap();
        assert!(receive(folder, &query("at", "5"), b"x").is_err());
        assert!(receive(folder, &query("finish", "6"), b"").is_err());
        receive(folder, &query("at", "4"), b"ef").unwrap();
        receive(folder, &query("at", "1"), b"B").unwrap();
        assert!(exported(folder).is_null());
        receive(folder, &query("finish", "6"), b"").unwrap();
        assert_eq!(fs::read(folder.join(VIDEO)).unwrap(), b"aBcdef");
        assert_eq!(exported(folder), json!(6));
        // A cancelled export leaves the finished film alone.
        receive(folder, &query("at", "0"), b"zz").unwrap();
        receive(folder, &query("cancel", "1"), b"").unwrap();
        receive(folder, &query("cancel", "1"), b"").unwrap();
        assert!(!folder.join(PARTIAL).exists());
        // A closed page cancels nothing; the next start does.
        receive(folder, &query("at", "0"), b"zz").unwrap();
        clear(&root);
        assert!(!folder.join(PARTIAL).exists());
        assert_eq!(exported(folder), json!(6));
        fs::remove_dir_all(root).unwrap();
    }
}
