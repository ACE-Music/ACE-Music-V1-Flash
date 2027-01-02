//! Albums. An album is a playlist with a mark: the list keeps its ID and its songs, and what
//! belongs to the album lies beside them. Without the mark it is a playlist again, and nothing
//! that was set is lost.
use super::{App, api::Reply, library::string, new_id};
use anyhow::{Context, Result, bail};
use serde_json::{Value, json};
use std::{fs, path::Path};

/// The folder with the covers of albums, beside the songs. It has no song of its own in it.
const COVERS: &str = "albums";

/// A playlist of the library.
pub(super) fn find<'a>(library: &'a mut Value, id: &Value) -> Result<&'a mut Value> {
    library["playlists"]
        .as_array_mut()
        .context("Invalid playlists")?
        .iter_mut()
        .find(|list| list["id"] == *id)
        .context("Unknown playlist")
}

/// Bring the songs into the order of `wanted`. This only moves them: a song that is not in the
/// list does not come in, and one that `wanted` does not know, added meanwhile, stays at the end.
pub(super) fn order(list: &mut Value, wanted: &Value) -> Result<()> {
    let wanted = wanted.as_array().context("songs must be a list of IDs")?;
    let songs = list["songs"].as_array_mut().context("Invalid playlist")?;
    let place = |song: &Value| wanted.iter().position(|id| id == song);
    songs.sort_by_key(|song| place(song).unwrap_or(usize::MAX));
    Ok(())
}

/// Set what makes a playlist an album: the mark, the artist, the print of its cover, the song that
/// begins side B. `null` takes a thing away.
pub(super) fn edit(list: &mut Value, changes: &Value) -> Result<()> {
    let changes = changes.as_object().context("Give what changes")?;
    let list = list.as_object_mut().context("Invalid playlist")?;
    for (name, value) in changes {
        let good = match (name.as_str(), value) {
            ("action" | "id", _) => continue,
            ("album", Value::Bool(_)) => true,
            ("artist", Value::String(artist)) => artist.chars().count() <= 200,
            ("print" | "side_b", Value::String(word)) => {
                (1..=40).contains(&word.len())
                    && word.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
            }
            // A picture comes by its own route; here it is only taken away.
            ("album" | "artist" | "print" | "side_b" | "cover", Value::Null) => {
                list.remove(name);
                continue;
            }
            _ => false,
        };
        if !good {
            bail!("Invalid {name} of a playlist");
        }
        list.insert(name.clone(), value.clone());
    }
    Ok(())
}

/// Remove the covers that no playlist has any more.
pub(super) fn sweep(root: &Path, library: &Value) {
    let used = |name: &str| {
        let lists = library["playlists"].as_array();
        lists.is_none_or(|lists| lists.iter().any(|list| list["cover"] == name))
    };
    for file in fs::read_dir(root.join(COVERS))
        .into_iter()
        .flatten()
        .flatten()
    {
        if !file.file_name().to_str().is_some_and(used) {
            let _ = fs::remove_file(file.path());
        }
    }
}

impl App {
    /// Give a playlist a picture of its own as its cover.
    pub(super) fn set_album_cover(
        &self,
        id: &str,
        extension: &str,
        picture: &[u8],
    ) -> Result<Value> {
        let _admission = self.admission.lock().unwrap();
        let store = self.store.lock().unwrap();
        let mut library = store.library()?;
        let list = find(&mut library, &json!(id))?;
        let name = format!("{}.{extension}", new_id());
        fs::create_dir_all(self.root.join(COVERS))?;
        acemusic::files::write(&self.root.join(COVERS).join(&name), picture)?;
        list["cover"] = json!(name);
        store.put_document("library", &library)?;
        sweep(&self.root, &library);
        Ok(library)
    }

    pub(super) fn album_cover(&self, id: &str) -> Result<Reply> {
        let mut library = self.store.lock().unwrap().library()?;
        let name = string(&find(&mut library, &json!(id))?["cover"]).to_owned();
        let path = self.root.join(COVERS).join(&name);
        // The name comes from a file that other programs can write.
        if Path::new(&name).file_name().is_none_or(|own| own != &*name) || !path.is_file() {
            bail!("Not found");
        }
        let media = match path.extension().and_then(|kind| kind.to_str()) {
            Some("jpg") => "image/jpeg",
            Some("webp") => "image/webp",
            _ => "image/png",
        };
        Ok(Reply::file(path, media, false))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn list() -> Value {
        json!({"id": "a1", "name": "Night", "songs": ["x", "y", "z"]})
    }

    #[test]
    fn an_order_moves_songs_and_neither_adds_nor_loses_one() {
        let mut mix = list();
        order(&mut mix, &json!(["z", "x", "y"])).unwrap();
        assert_eq!(mix["songs"], json!(["z", "x", "y"]));
        // One was deleted elsewhere, and another came in, since the page was read.
        order(&mut mix, &json!(["y", "gone", "x"])).unwrap();
        assert_eq!(mix["songs"], json!(["y", "x", "z"]));
        assert!(order(&mut mix, &json!("y")).is_err());
    }

    #[test]
    fn an_album_is_a_playlist_with_a_mark() {
        let mut night = list();
        let set = json!({"action": "edit_playlist", "id": "other", "album": true,
            "artist": "南岸录音社", "print": "stripes", "side_b": "y"});
        edit(&mut night, &set).unwrap();
        assert_eq!(
            night,
            json!({"id": "a1", "name": "Night", "songs": ["x", "y", "z"], "album": true,
                "artist": "南岸录音社", "print": "stripes", "side_b": "y"})
        );
        // Without the mark it is a playlist, and marked again it is the same album.
        edit(&mut night, &json!({"album": false})).unwrap();
        assert_eq!(night["artist"], "南岸录音社");
        edit(
            &mut night,
            &json!({"album": null, "artist": null, "print": null, "side_b": null}),
        )
        .unwrap();
        assert_eq!(night, list());
    }

    #[test]
    fn what_is_no_part_of_an_album_is_refused() {
        for wrong in [
            json!({"album": "yes"}),
            json!({"artist": "x".repeat(201)}),
            json!({"print": "../x"}),
            json!({"cover": "other.png"}),
            json!({"songs": []}),
            json!({"name": null}),
        ] {
            assert!(edit(&mut list(), &wrong).is_err(), "{wrong}");
        }
    }

    #[test]
    fn a_cover_goes_with_its_album() {
        let root = tempfile::tempdir().unwrap();
        fs::create_dir(root.path().join(COVERS)).unwrap();
        for name in ["kept.png", "left.png"] {
            fs::write(root.path().join(COVERS).join(name), b"picture").unwrap();
        }
        sweep(
            root.path(),
            &json!({"playlists": [{"id": "a1", "cover": "kept.png"}]}),
        );
        let left = fs::read_dir(root.path().join(COVERS)).unwrap();
        let left = left
            .map(|file| file.unwrap().file_name())
            .collect::<Vec<_>>();
        assert_eq!(left, ["kept.png"]);
        sweep(&root.path().join("nothing here"), &json!({}));
    }
}
