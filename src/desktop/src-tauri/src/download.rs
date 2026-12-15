//! Native Save As for the existing HTTP exports. Keep dialogs off the UI thread.
use crate::menu_text::Current;
use anyhow::{Context, Result};
use std::{collections::HashMap, path::PathBuf, sync::Mutex, time::Duration};
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

#[derive(Default)]
pub struct LastDownload(pub Mutex<Option<PathBuf>>);

/// Only intercept the music service's audio links. The optional title stays
/// in the fragment so the server never receives it as part of the request.
pub fn audio_export(url: &url::Url, origin: &url::Origin) -> Option<(url::Url, String)> {
    if &url.origin() != origin || url.query().is_some() {
        return None;
    }
    let (id, format) = url.path().strip_prefix("/api/sessions/")?.split_once('/')?;
    if id.len() != 32
        || !id.bytes().all(|b| b.is_ascii_hexdigit())
        || !matches!(format, "flac" | "mp3" | "wav")
    {
        return None;
    }
    let title = url::form_urlencoded::parse(url.fragment().unwrap_or_default().as_bytes())
        .find(|(key, _)| key == "title")
        .map(|(_, value)| value.into_owned())
        .unwrap_or_default();
    let safe: String = title
        .chars()
        .take(60)
        .map(|c| {
            if c.is_control() || r#"/\:*?"<>|"#.contains(c) {
                '_'
            } else {
                c
            }
        })
        .collect();
    let stem = safe.trim_matches([' ', '.']);
    let base = stem
        .split('.')
        .next()
        .unwrap_or_default()
        .trim_end()
        .to_ascii_uppercase();
    let reserved = matches!(base.as_str(), "CON" | "AUX" | "PRN" | "NUL")
        || ["COM", "LPT"].iter().any(|prefix| {
            base.strip_prefix(prefix)
                .is_some_and(|tail| tail.len() == 1 && tail.as_bytes()[0].is_ascii_digit())
        });
    let name = if stem.is_empty() || reserved {
        format!("acemusic-{}.{format}", &id[..8])
    } else {
        format!("{stem}.{format}")
    };
    let mut source = url.clone();
    source.set_fragment(None);
    Some((source, name))
}

pub fn save(app: tauri::AppHandle, url: url::Url, suggested: String) {
    std::thread::spawn(move || {
        let labels = app.state::<Current>().0.lock().unwrap().clone();
        if let Err(error) = save_file(&app, &url, &suggested, &labels) {
            let text = labels["save_failed"].replace("{error}", &format!("{error:#}"));
            app.dialog()
                .message(text)
                .title("ACE Music")
                .blocking_show();
        }
    });
}

/// Ask where to save, then receive the file there. `labels` word the errors in the desktop
/// language.
fn save_file(
    app: &tauri::AppHandle,
    url: &url::Url,
    suggested: &str,
    labels: &HashMap<String, String>,
) -> Result<()> {
    let Some(selected) = app
        .dialog()
        .file()
        .set_file_name(suggested)
        .blocking_save_file()
    else {
        return Ok(());
    };
    let destination = selected
        .into_path()
        .context(labels["save_local_path"].clone())?;
    receive(url, &destination, labels)?;
    *app.state::<LastDownload>().0.lock().unwrap() = Some(destination);
    Ok(())
}

fn receive(
    url: &url::Url,
    destination: &std::path::Path,
    labels: &HashMap<String, String>,
) -> Result<()> {
    let parent = destination
        .parent()
        .context(labels["save_no_folder"].clone())?;
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(300)))
        .proxy(None)
        .build()
        .into();
    let mut response = agent.get(url.as_str()).call()?;
    // Only replace the selected file after the full response has been received.
    let mut temporary = tempfile::NamedTempFile::new_in(parent)?;
    let length = response
        .headers()
        .get("content-length")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse::<u64>().ok());
    let copied = std::io::copy(&mut response.body_mut().as_reader(), &mut temporary)?;
    if length.is_some_and(|length| length != copied) {
        anyhow::bail!(labels["save_incomplete"].clone());
    }
    temporary.as_file().sync_all()?;
    temporary.persist(destination)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};

    #[test]
    fn audio_navigation_does_no_work_until_confirmation() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        listener.set_nonblocking(true).unwrap();
        let service: url::Url = format!("http://{}/", listener.local_addr().unwrap())
            .parse()
            .unwrap();
        let session = service
            .join("api/sessions/0123456789abcdef0123456789abcdef/")
            .unwrap();
        let labels = crate::menu_text::for_languages(["en".into()]);
        let directory = tempfile::tempdir().unwrap();
        for format in ["flac", "wav", "mp3"] {
            let link = session
                .join(&format!("{format}#title=Test+%2F+%E6%AD%8C"))
                .unwrap();
            let (source, name) = audio_export(&link, &service.origin()).unwrap();
            assert_eq!(name, format!("Test _ 歌.{format}"));
            assert_eq!(source, session.join(format).unwrap());
            assert_eq!(
                listener.accept().unwrap_err().kind(),
                std::io::ErrorKind::WouldBlock
            );
            // Only the confirmed path calls receive. Count the request on the wire.
            let destination = directory.path().join(&name);
            std::thread::scope(|scope| {
                let worker = scope.spawn(|| receive(&source, &destination, &labels));
                let deadline = std::time::Instant::now() + Duration::from_secs(5);
                let mut stream = loop {
                    match listener.accept() {
                        Ok((stream, _)) => break stream,
                        Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                            assert!(std::time::Instant::now() < deadline, "no export request");
                            std::thread::sleep(Duration::from_millis(5));
                        }
                        Err(error) => panic!("{error}"),
                    }
                };
                stream.set_nonblocking(false).unwrap();
                stream
                    .set_read_timeout(Some(Duration::from_secs(5)))
                    .unwrap();
                let mut request = [0; 2048];
                let size = stream.read(&mut request).unwrap();
                assert!(request[..size].starts_with(format!("GET {} ", source.path()).as_bytes()));
                stream
                    .write_all(
                        b"HTTP/1.1 200 OK\r\nContent-Length: 3\r\nConnection: close\r\n\r\nabc",
                    )
                    .unwrap();
                worker.join().unwrap().unwrap();
            });
            assert_eq!(
                listener.accept().unwrap_err().kind(),
                std::io::ErrorKind::WouldBlock
            );
            assert_eq!(std::fs::read(destination).unwrap(), b"abc");
        }
        for path in [
            "pcm",
            "mp3/extra",
            "wav?other=true",
            "../bad/wav",
            "https://example.org/api/sessions/0123456789abcdef0123456789abcdef/mp3",
        ] {
            assert!(audio_export(&session.join(path).unwrap(), &service.origin()).is_none());
        }
        for path in ["mp3", "mp3#title=NUL", "mp3#title=.."] {
            assert_eq!(
                audio_export(&session.join(path).unwrap(), &service.origin())
                    .unwrap()
                    .1,
                "acemusic-01234567.mp3"
            );
        }
    }

    fn response(body: &'static [u8]) -> url::Url {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut request = [0; 2048];
            assert!(stream.read(&mut request).unwrap() > 0);
            stream.write_all(body).unwrap();
        });
        format!("http://{address}/audio").parse().unwrap()
    }

    #[test]
    fn interrupted_download_preserves_the_existing_file() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("song.flac");
        std::fs::write(&path, b"original audio").unwrap();
        let url =
            response(b"HTTP/1.1 200 OK\r\nContent-Length: 20\r\nConnection: close\r\n\r\npartial");
        let labels = crate::menu_text::for_languages(["en".into()]);
        assert!(receive(&url, &path, &labels).is_err());
        assert_eq!(std::fs::read(path).unwrap(), b"original audio");
        assert_eq!(std::fs::read_dir(directory.path()).unwrap().count(), 1);
    }

    #[test]
    fn successful_download_replaces_only_the_selected_file() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("score 中文.abc");
        std::fs::write(&path, b"old score").unwrap();
        let url = response(b"HTTP/1.1 200 OK\r\nContent-Length: 3\r\nConnection: close\r\n\r\nX:1");
        receive(&url, &path, &crate::menu_text::for_languages(["en".into()])).unwrap();
        assert_eq!(std::fs::read(path).unwrap(), b"X:1");
    }
}
