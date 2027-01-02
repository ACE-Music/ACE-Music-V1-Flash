//! The web page's files, compiled into the program, and a version that changes when any of them does.
use axum::{
    body::Body,
    http::{Response, request::Parts},
};

/// Files of `src/web` by their names, which are their addresses too.
macro_rules! web {
    ($($name:literal)*) => {
        &[$((concat!("/", $name), include_bytes!(concat!("../../../../web/", $name)))),*]
    };
}

/// Every file the page is made of: those of `src/web`, then those that lie elsewhere.
const WEB: &[(&str, &[u8])] = web![
    "albums-art.js"
    "albums.js"
    "app.js"
    "ask.js"
    "assistant-cards.js"
    "assistant-text.js"
    "assistant.js"
    "assistants.js"
    "clip-frames.js"
    "compare.js"
    "compressor.js"
    "cover-score.js"
    "desktop-mini.js"
    "dom.js"
    "editor.js"
    "effects-graph.js"
    "effects-panel.js"
    "effects.js"
    "encoder.js"
    "full-screen.js"
    "i18n.js"
    "index.html"
    "input-files.js"
    "language-providers.js"
    "launch-settings.js"
    "local-ai.js"
    "logo.jpg"
    "lora-search.js"
    "lora-window.js"
    "make-video.html"
    "mini.css"
    "mini.html"
    "mini.js"
    "numbers.js"
    "passage.js"
    "pet-card.css"
    "pet-window.js"
    "pets.css"
    "pets.js"
    "pictures-styles.jpg"
    "pictures.js"
    "player.js"
    "profile.js"
    "project-adjust.js"
    "project-beats.js"
    "project-bin.js"
    "project-captions.js"
    "project-code.js"
    "project-color.js"
    "project-compound.js"
    "project-convert.js"
    "project-crew.js"
    "project-cuts.js"
    "project-edit.js"
    "project-effects.js"
    "project-export.js"
    "project-files.js"
    "project-hear.js"
    "project-joins.js"
    "project-keys.js"
    "project-lanes.js"
    "project-lines.js"
    "project-list.js"
    "project-loud.js"
    "project-make.js"
    "project-menu.js"
    "project-mixer.js"
    "project-models.js"
    "project-pace.js"
    "project-panel.js"
    "project-pen.js"
    "project-picture.js"
    "project-record.js"
    "project-recorder.js"
    "project-reverse.js"
    "project-save.js"
    "project-scene.js"
    "project-sound.js"
    "project-stage.html"
    "project-stage.js"
    "project-studio.js"
    "project-text.js"
    "project-type.js"
    "project.css"
    "project.js"
    "prompts.js"
    "providers.js"
    "radio-art.js"
    "radio-blank-air.webp"
    "radio-blank.webp"
    "radio-booth-city.webp"
    "radio-booth-cross.webp"
    "radio-booth-edge.webp"
    "radio-booth-hands.js"
    "radio-booth-keys.webp"
    "radio-booth-knobs.webp"
    "radio-booth-lamp.webp"
    "radio-booth-neon.webp"
    "radio-booth-set.webp"
    "radio-booth-still.js"
    "radio-booth-tall-city.webp"
    "radio-booth-tall-edge.webp"
    "radio-booth-tall-keys.webp"
    "radio-booth-tall-knobs.webp"
    "radio-booth-tall-lamp.webp"
    "radio-booth-tall-neon.webp"
    "radio-booth-tall-set.webp"
    "radio-booth-tall-window.webp"
    "radio-booth-window.webp"
    "radio-booth.css"
    "radio-booth.js"
    "radio-cartoon.js"
    "radio-change.js"
    "radio-city.webp"
    "radio-cone.webp"
    "radio-console-bare.webp"
    "radio-console-caps.webp"
    "radio-console-city.webp"
    "radio-console-cone.webp"
    "radio-console-edge.webp"
    "radio-console-hands.js"
    "radio-console-keys.webp"
    "radio-console-lamp.webp"
    "radio-console-neon.webp"
    "radio-console-room.webp"
    "radio-console-set.webp"
    "radio-console-shade.webp"
    "radio-console-still.js"
    "radio-console-tall-bare.webp"
    "radio-console-tall-caps.webp"
    "radio-console-tall-city.webp"
    "radio-console-tall-cone.webp"
    "radio-console-tall-edge.webp"
    "radio-console-tall-keys.webp"
    "radio-console-tall-lamp.webp"
    "radio-console-tall-neon.webp"
    "radio-console-tall-set.webp"
    "radio-console-tall-shade.webp"
    "radio-console-tall-window.webp"
    "radio-console-window.webp"
    "radio-console.css"
    "radio-console.js"
    "radio-deck.js"
    "radio-door.webp"
    "radio-edge.webp"
    "radio-hands.js"
    "radio-hubs.webp"
    "radio-ink.js"
    "radio-keys.webp"
    "radio-lamp.webp"
    "radio-make.js"
    "radio-neon.webp"
    "radio-places.js"
    "radio-places.webp"
    "radio-record-arm.webp"
    "radio-record-cone.webp"
    "radio-record-empty.webp"
    "radio-record-keys.webp"
    "radio-record-lamp.webp"
    "radio-record-light.webp"
    "radio-record-set.webp"
    "radio-record-soft.webp"
    "radio-record-still.js"
    "radio-record-sun.webp"
    "radio-record-sway.webp"
    "radio-record-tall-keys.webp"
    "radio-record-tall-lamp.webp"
    "radio-record-tall-set.webp"
    "radio-record-tall-soft.webp"
    "radio-record-tall-sun.webp"
    "radio-record-tall-sway.webp"
    "radio-record.css"
    "radio-record.js"
    "radio-scene.js"
    "radio-set.webp"
    "radio-still.js"
    "radio-tall-city.webp"
    "radio-tall-cone.webp"
    "radio-tall-door.webp"
    "radio-tall-edge.webp"
    "radio-tall-keys.webp"
    "radio-tall-lamp.webp"
    "radio-tall-neon.webp"
    "radio-tall-set.webp"
    "radio-tall-well.webp"
    "radio-tall-white.webp"
    "radio-tall-window.webp"
    "radio-tape-air.webp"
    "radio-tape.webp"
    "radio-tapes.js"
    "radio-view.js"
    "radio-well.webp"
    "radio-white.webp"
    "radio-window.webp"
    "radio.css"
    "radio.js"
    "report.js"
    "request.js"
    "rooms.js"
    "runtime-facts.js"
    "score-worker.js"
    "score.js"
    "selection.js"
    "song-options.js"
    "song-words.js"
    "spin-film.js"
    "spin-fractal.js"
    "spin-mix.js"
    "spin-shape.js"
    "spin-styles.webp"
    "spin-swirl.js"
    "spin-view.js"
    "spin-words.js"
    "spin.js"
    "stage-timeline.js"
    "steady.js"
    "step-examples.LICENSE"
    "step-examples.json"
    "studio-roll.js"
    "studio-synth.js"
    "studio.js"
    "style-guide.jpg"
    "style-guide.js"
    "style.css"
    "timed-lyrics.js"
    "tone-panel.js"
    "tone.js"
    "v1.1.webp"
    "v1.webp"
    "video-models.js"
    "visuals-analysis.js"
    "visuals-data.js"
    "visuals-edit.js"
    "visuals-export.js"
    "visuals-gl.js"
    "visuals-make.js"
    "visuals-media.js"
    "visuals-mp4.js"
    "visuals-pictures.js"
    "visuals-real.js"
    "visuals-song.js"
    "visuals-tab.js"
    "visuals-themes.jpg"
    "visuals-themes.js"
    "visuals-worker.js"
    "volume.js"
    "words.js"
    "words/ar.js"
    "words/de.js"
    "words/es.js"
    "words/fr.js"
    "words/hi.js"
    "words/ja.js"
    "words/ko.js"
    "words/pt-BR.js"
    "words/ru.js"
    "words/tr.js"
    "words/vi.js"
    "worklet.js"
];
const ELSEWHERE: &[(&str, &[u8])] = &[
    (
        "/abcjs.js",
        include_bytes!("../../../../web/vendor/abcjs-basic-min.js"),
    ),
    (
        "/ace-step.png",
        include_bytes!("../../../../desktop/launcher/ace-step.png"),
    ),
    (
        "/acemusic-api.png",
        include_bytes!("../../../../desktop/launcher/acemusic-api.png"),
    ),
    (
        "/examples.json",
        include_bytes!("../../../../../acemusic/data/examples.json"),
    ),
    (
        "/licenses.js",
        include_bytes!("../../../../desktop/launcher/licenses.js"),
    ),
    (
        "/locale.js",
        include_bytes!("../../../../desktop/launcher/locale.js"),
    ),
    (
        "/mediabunny.js",
        include_bytes!("../../../../web/vendor/mediabunny-read.min.js"),
    ),
    (
        "/model-picker.css",
        include_bytes!("../../../../desktop/launcher/model-picker.css"),
    ),
    (
        "/wsb.json",
        include_bytes!(concat!(env!("OUT_DIR"), "/wsb.json")),
    ),
    (
        "/yue-mark.svg",
        include_bytes!("../../../../desktop/launcher/yue-mark.svg"),
    ),
];

fn files() -> impl Iterator<Item = &'static (&'static str, &'static [u8])> {
    WEB.iter().chain(ELSEWHERE)
}

fn media(path: &str) -> &'static str {
    match path.rsplit_once('.').map(|(_, kind)| kind) {
        Some("js") => "text/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("json") => "application/json; charset=utf-8",
        Some("png") => "image/png",
        Some("svg") => "image/svg+xml",
        Some("webp") => "image/webp",
        Some("jpg") => "image/jpeg",
        Some("LICENSE") => "text/plain; charset=utf-8",
        _ => "text/html; charset=utf-8",
    }
}

/// A name for the page files this program serves, sent with every reply. A page that was
/// loaded from another build sees it change and asks to be reloaded; a restart or a
/// rebuild with the same page files keeps it.
pub(super) fn page_version() -> &'static str {
    use sha2::{Digest, Sha256};
    static VERSION: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    VERSION.get_or_init(|| {
        let mut hasher = Sha256::new();
        for (path, bytes) in files() {
            hasher.update(path.as_bytes());
            hasher.update((bytes.len() as u64).to_le_bytes());
            hasher.update(bytes);
        }
        hasher.finalize()[..8]
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect()
    })
}

/// The reply to a request for a file of the page. The browser keeps the file and asks each
/// time whether this program still has the same, so that only another version sends it again.
pub(super) fn page_file(parts: &Parts) -> Option<Response<Body>> {
    let path = match parts.uri.path() {
        "/" => "/index.html",
        "/index.html" => return None,
        path => path,
    };
    let (_, bytes) = files().find(|(name, _)| parts.method == "GET" && *name == path)?;
    let tag = format!("\"{}\"", page_version());
    let kept = parts
        .headers
        .get("if-none-match")
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| value.contains(&tag));
    let reply = Response::builder()
        .header("Cache-Control", "no-cache")
        .header("ETag", tag)
        .header("X-Page-Version", page_version());
    let reply = if kept {
        reply.status(304).body(Body::empty())
    } else {
        reply
            .header("Content-Type", media(path))
            .header("Content-Length", bytes.len())
            .body(Body::from(*bytes))
    };
    reply.ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ask(path: &str, tag: Option<&str>) -> Option<Response<Body>> {
        let mut request = axum::http::Request::get(path);
        if let Some(tag) = tag {
            request = request.header("If-None-Match", tag);
        }
        page_file(&request.body(()).unwrap().into_parts().0)
    }

    #[test]
    fn a_page_file_is_sent_once_for_each_version_of_the_page() {
        assert_eq!(page_version().len(), 16);
        let first = ask("/app.js", None).unwrap();
        let tag = first.headers()["etag"].to_str().unwrap();
        assert_eq!(first.status(), 200);
        assert_eq!(
            first.headers()["content-type"],
            "text/javascript; charset=utf-8"
        );
        assert_eq!(ask("/app.js", Some(tag)).unwrap().status(), 304);
        let weak = format!("W/{tag}");
        assert_eq!(ask("/app.js", Some(&weak)).unwrap().status(), 304);
        assert_eq!(ask("/app.js", Some("\"older\"")).unwrap().status(), 200);
        let page = ask("/", None).unwrap();
        assert_eq!(page.headers()["content-type"], "text/html; charset=utf-8");
        assert!(ask("/index.html", None).is_none());
        assert!(ask("/api/info", None).is_none());
    }
}
