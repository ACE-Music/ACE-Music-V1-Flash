//! Video models that run at an online service, with the user's own API key.
//!
//! `assets/online-videos.json` lists them, with the fields each service documents. Only the
//! written scene, the style and the chosen picture are sent, and only when somebody asks for
//! a clip with one of these models. Keys stay in `keys.json` beside the settings, readable by
//! this user alone; they are never shown again, logged or returned by the service.
use crate::{address::config_dir, fetch};
use anyhow::{Context, Result, bail, ensure};
use base64::{Engine, prelude::BASE64_STANDARD};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    collections::BTreeMap,
    env, fs,
    io::{self, Read, Write},
    path::{Path, PathBuf},
    sync::LazyLock,
    time::{Duration, Instant},
};

/// Between two questions about a clip, and how long one may take before it is given up.
const PAUSE: Duration = Duration::from_secs(2);
const LONGEST: Duration = Duration::from_secs(30 * 60);
/// Questions that may go unanswered in a row: the clip is paid for, so a short loss of the
/// network must not lose it.
const MISSED: u32 = 30;
const LARGEST: u64 = 1 << 30;

#[derive(Deserialize)]
struct Catalog {
    providers: BTreeMap<String, Provider>,
    models: BTreeMap<String, Model>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Provider {
    pub name: String,
    /// The environment variable the service's own tools read.
    env: String,
    /// Where a key is made, and what a clip costs.
    keys: String,
    prices: String,
    url: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Model {
    title: String,
    pub provider: String,
    pub seconds: u32,
    /// The model's name at the service; fal has another for clips that begin with a picture.
    text: String,
    image: Option<String>,
    image_field: Option<String>,
    #[serde(default = "yes")]
    square: bool,
    #[serde(default)]
    recommended: bool,
    input: Value,
}

fn yes() -> bool {
    true
}

static CATALOG: LazyLock<Catalog> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../assets/online-videos.json"))
        .expect("the list of online video models is valid")
});

/// One clip to make. `shape` is 0 for a square, 1 for a wide and -1 for a tall one; with a
/// picture the clip has the picture's shape.
pub struct Request<'a> {
    pub prompt: &'a str,
    pub shape: i8,
    pub image: Option<&'a Path>,
    pub output: &'a Path,
}

pub fn model(id: &str) -> Option<&'static Model> {
    CATALOG.models.get(id)
}

impl Model {
    pub fn provider(&self) -> &'static Provider {
        &CATALOG.providers[&self.provider]
    }

    pub fn name(&self) -> String {
        format!("{} · {}", self.title, self.provider().name)
    }

    /// The size of a clip in pixels, by its shape.
    pub fn fit(&self, shape: i8) -> Result<(u32, u32)> {
        ensure!(
            shape != 0 || self.square,
            "{} makes wide and tall video, not square",
            self.title
        );
        Ok(match shape {
            0 => (960, 960),
            1 => (1280, 720),
            _ => (720, 1280),
        })
    }
}

fn keys_path() -> PathBuf {
    config_dir().join("keys.json")
}

fn saved_keys() -> Value {
    fs::read(keys_path())
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .filter(Value::is_object)
        .unwrap_or_else(|| json!({}))
}

/// The key saved here, else the one in the environment.
fn key(provider: &str) -> Option<String> {
    let saved = saved_keys()[provider].as_str().map(String::from);
    saved
        .or_else(|| env::var(&CATALOG.providers[provider].env).ok())
        .map(|key| key.trim().to_owned())
        .filter(|key| !key.is_empty())
}

pub fn has_key(provider: &str) -> bool {
    key(provider).is_some()
}

/// Keep a provider's key; an empty one removes it.
pub fn save_key(provider: &str, key: &str) -> Result<()> {
    ensure!(
        CATALOG.providers.contains_key(provider),
        "Unknown video service"
    );
    let key = key.trim();
    ensure!(
        key.len() <= 500 && key.bytes().all(|b| b.is_ascii_graphic()),
        "This is not an API key"
    );
    let mut keys = saved_keys();
    let entries = keys.as_object_mut().expect("the keys are an object");
    if key.is_empty() {
        entries.remove(provider);
    } else {
        entries.insert(provider.into(), json!(key));
    }
    write_private(&keys_path(), &serde_json::to_vec(&keys)?).context("The key could not be saved")
}

/// Replace a file that only this user can read, from its first byte on.
fn write_private(path: &Path, bytes: &[u8]) -> io::Result<()> {
    fs::create_dir_all(path.parent().expect("the file has a folder"))?;
    let part = path.with_extension("part");
    let _ = fs::remove_file(&part);
    let mut options = fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let mut file = options.open(&part)?;
    file.write_all(bytes)?;
    file.sync_all()?;
    drop(file);
    fs::rename(&part, path)
}

/// The services as the page shows them. Of a key only its presence is told.
pub fn providers() -> Value {
    CATALOG
        .providers
        .iter()
        .map(|(id, provider)| {
            let saved = saved_keys()[id].is_string();
            json!({"id": id, "name": provider.name, "keys": provider.keys, "prices": provider.prices,
                "env": provider.env, "key": has_key(id), "saved": saved})
        })
        .collect()
}

/// The models beside those of this computer; one with a key counts as installed. The
/// recommended one leads, then the others of its service: one key opens them all.
pub fn cards() -> Vec<Value> {
    let mut models: Vec<_> = CATALOG.models.iter().collect();
    models.sort_by_key(|(_, model)| (model.provider != "fal", !model.recommended));
    models
        .into_iter()
        .map(|(id, model)| {
            let (width, height) = model.fit(1).expect("every model makes wide video");
            json!({
                "id": id, "family": id, "title": model.title, "name": model.name(),
                "license": model.provider().name, "tags": [], "recommended": model.recommended,
                "download": 0, "installed": has_key(&model.provider), "online": model.provider,
                "square": model.square,
                "video": {"seconds": model.seconds, "width": width, "height": height},
            })
        })
        .collect()
}

/// A provider's address. The tests set another.
fn address(provider: &Provider) -> String {
    env::var("ACEMUSIC_ONLINE_VIDEO").unwrap_or_else(|_| provider.url.clone())
}

fn agent(longest: u64) -> ureq::Agent {
    ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(longest)))
        .http_status_as_error(false)
        .proxy(fetch::proxy())
        .user_agent("acemusic")
        .build()
        .into()
}

/// Why a service refused, in its own words where it gives any.
fn reason(reply: &Value) -> Option<String> {
    let said = |value: &Value| value.as_str().map(String::from);
    said(&reply["error"]["message"])
        .or_else(|| said(&reply["error"]))
        .or_else(|| said(&reply["detail"]))
        .or_else(|| said(&reply["detail"][0]["msg"]))
        .or_else(|| said(&reply["message"]))
        .map(|text| text.chars().take(300).collect())
}

/// A service somebody has a key for.
struct Service {
    provider: &'static Provider,
    fal: bool,
    key: String,
    agent: ureq::Agent,
}

impl Service {
    /// Ask with the key. `Ok(Err(_))` is an answer that refuses; `Err` is no answer.
    fn call(&self, method: &str, url: &str, body: Option<&Value>) -> Result<Result<Value>> {
        let kind = if self.fal { "Key" } else { "Bearer" };
        let request = ureq::http::Request::builder()
            .method(method)
            .uri(url)
            .header("Authorization", format!("{kind} {}", self.key))
            .header("Content-Type", "application/json");
        let sent = match body {
            Some(body) => self.agent.run(request.body(serde_json::to_vec(body)?)?),
            None => self.agent.run(request.body(())?),
        };
        let mut reply = sent.map_err(|error| {
            anyhow::anyhow!("{} could not be reached: {error}", self.provider.name)
        })?;
        let status = reply.status().as_u16();
        let value: Value = reply.body_mut().read_json().unwrap_or(Value::Null);
        // Too many questions, or a fault of theirs that passes: like no answer.
        if status == 429 || status >= 500 {
            bail!("{} answered with error {status}", self.provider.name);
        }
        Ok(if (200..300).contains(&status) {
            Ok(value)
        } else {
            let said = reason(&value).unwrap_or_else(|| format!("error {status}"));
            // Some services repeat the key they refused.
            let said = said.replace(&self.key, "…");
            Err(match status {
                401 => anyhow::anyhow!("{} did not accept the API key", self.provider.name),
                _ => anyhow::anyhow!("{}: {said}", self.provider.name),
            })
        })
    }

    /// The addresses to follow a clip at: its state, its result and how to stop it.
    fn begin(&self, model: &Model, request: &Request) -> Result<Job> {
        let base = address(self.provider);
        let picture = request
            .image
            .map(|path| -> Result<String> {
                let bytes = fs::read(path).context("The picture could not be read")?;
                Ok(format!(
                    "data:image/jpeg;base64,{}",
                    BASE64_STANDARD.encode(bytes)
                ))
            })
            .transpose()?;
        let ratio = match request.shape {
            0 => "1:1",
            1 => "16:9",
            _ => "9:16",
        };
        let mut body = model.input.clone();
        if self.fal {
            body["prompt"] = json!(request.prompt);
            let name = match (&picture, &model.image, &model.image_field) {
                (Some(picture), Some(name), Some(field)) => {
                    body[field] = json!(picture);
                    name
                }
                _ => {
                    body["aspect_ratio"] = json!(ratio);
                    &model.text
                }
            };
            let reply = self.call("POST", &format!("{base}/{name}"), Some(&body))??;
            let link = |field: &str| {
                reply[field]
                    .as_str()
                    // The key goes to these addresses: only to the service's own.
                    .filter(|url| url.starts_with(&format!("{base}/")))
                    .map(String::from)
                    .with_context(|| format!("{} gave no clip to follow", self.provider.name))
            };
            return Ok(Job {
                state: link("status_url")?,
                result: Some(link("response_url")?),
                stop: ("PUT", link("cancel_url")?),
            });
        }
        body["model"] = json!(model.text);
        body["content"] = json!([{"type": "text", "text": request.prompt}]);
        match &picture {
            // A clip that begins with a picture always has the picture's shape.
            Some(picture) => body["content"].as_array_mut().unwrap().push(
                json!({"type": "image_url", "role": "first_frame", "image_url": {"url": picture}}),
            ),
            None => body["ratio"] = json!(ratio),
        }
        let tasks = format!("{base}/contents/generations/tasks");
        let reply = self.call("POST", &tasks, Some(&body))??;
        let id = reply["id"]
            .as_str()
            .filter(|id| id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-'))
            .with_context(|| format!("{} gave no clip to follow", self.provider.name))?;
        let task = format!("{tasks}/{id}");
        Ok(Job {
            state: task.clone(),
            result: None,
            stop: ("DELETE", task),
        })
    }

    /// Where the finished clip is, once it is finished.
    fn finished(&self, job: &Job, state: &Value) -> Result<Option<String>> {
        let failed = || {
            let said = reason(state).unwrap_or_else(|| "the clip was not made".into());
            anyhow::anyhow!("{}: {}", self.provider.name, said.replace(&self.key, "…"))
        };
        let status = state["status"].as_str().unwrap_or_default();
        let video = match (self.fal, status) {
            (true, "COMPLETED") if state["error"].is_string() => return Err(failed()),
            (true, "COMPLETED") => {
                let result = job.result.as_ref().expect("fal gives a result's address");
                self.patient(result)?["video"]["url"].clone()
            }
            (false, "succeeded") => state["content"]["video_url"].clone(),
            (false, "failed" | "cancelled" | "expired") => return Err(failed()),
            _ => return Ok(None),
        };
        let url = video.as_str().map(String::from);
        Ok(Some(url.with_context(|| {
            format!("{} gave no video", self.provider.name)
        })?))
    }

    /// Ask until there is an answer, as long as a short loss of the network lasts.
    fn patient(&self, url: &str) -> Result<Value> {
        let mut missed = 0;
        loop {
            match self.call("GET", url, None) {
                Ok(answer) => return answer,
                Err(error) if missed >= MISSED => return Err(error),
                Err(_) => missed += 1,
            }
            std::thread::sleep(PAUSE);
        }
    }

    /// Fetch the clip. Its address needs no key and gets none.
    fn save(&self, url: &str, output: &Path) -> Result<()> {
        ensure!(
            url.starts_with("https://") || env::var_os("ACEMUSIC_ONLINE_VIDEO").is_some(),
            "{} gave an address that is not secure",
            self.provider.name
        );
        let once = || -> Result<()> {
            let mut reply = agent(600).get(url).call()?;
            ensure!(reply.status().is_success(), "error {}", reply.status());
            let mut file = fs::File::create(output)?;
            let size = io::copy(
                &mut reply.body_mut().as_reader().take(LARGEST + 1),
                &mut file,
            )?;
            ensure!((1..=LARGEST).contains(&size), "it is empty or too large");
            Ok(())
        };
        once()
            .or_else(|_| {
                std::thread::sleep(PAUSE);
                once()
            })
            .with_context(|| {
                format!(
                    "The clip from {} could not be downloaded",
                    self.provider.name
                )
            })
    }
}

struct Job {
    state: String,
    result: Option<String>,
    stop: (&'static str, String),
}

/// Make one clip and save it as an MP4. `going` is told a share of the usual time and answers
/// whether to go on; false when it ended the work.
pub fn make(model: &Model, request: &Request, mut going: impl FnMut(f64) -> bool) -> Result<bool> {
    let provider = model.provider();
    let service = Service {
        provider,
        fal: model.provider == "fal",
        key: key(&model.provider)
            .with_context(|| format!("Enter an API key for {} first", provider.name))?,
        agent: agent(120),
    };
    if !going(0.0) {
        return Ok(false);
    }
    let job = service.begin(model, request)?;
    let begun = Instant::now();
    let stop = || {
        // It may be too late to stop it there; nothing here waits for it any more.
        let (method, url) = &job.stop;
        let _ = service.call(method, url, None);
    };
    let (mut missed, mut asked) = (0, Instant::now());
    loop {
        // No service tells how far a clip is: the bar nears its end and never reaches it.
        let time = begun.elapsed().as_secs_f64();
        if !going(0.95 * time / (time + 60.0)) {
            stop();
            return Ok(false);
        }
        if begun.elapsed() > LONGEST {
            stop();
            bail!("{} took more than 30 minutes", provider.name);
        }
        if asked.elapsed() < PAUSE {
            std::thread::sleep(Duration::from_millis(200));
            continue;
        }
        match service.call("GET", &job.state, None) {
            Ok(state) => {
                missed = 0;
                if let Some(url) = service.finished(&job, &state?)? {
                    service.save(&url, request.output)?;
                    return Ok(true);
                }
            }
            Err(error) if missed >= MISSED => return Err(error),
            Err(_) => missed += 1,
        }
        asked = Instant::now();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_model_names_a_service_and_every_id_can_be_chosen() {
        for (id, model) in &CATALOG.models {
            assert!(crate::settings::valid_audiocpp_id(id), "{id}");
            assert!(CATALOG.providers.contains_key(&model.provider), "{id}");
            assert_eq!(model.provider == "fal", model.image.is_some(), "{id}");
            assert_eq!(model.image.is_some(), model.image_field.is_some(), "{id}");
            assert!(
                crate::pictures::model(id).is_err(),
                "{id} is also a local model"
            );
        }
        let recommended = CATALOG.models.values().filter(|model| model.recommended);
        assert_eq!(recommended.count(), 1);
        assert_eq!(cards()[0]["id"], "fal-seedance-26-flash");
        for provider in CATALOG.providers.values() {
            for url in [&provider.url, &provider.keys, &provider.prices] {
                assert!(url.starts_with("https://"), "{url}");
            }
        }
    }

    #[test]
    fn a_refusal_is_told_in_the_words_of_the_service() {
        for (reply, said) in [
            (
                json!({"error": {"code": "x", "message": "No balance"}}),
                "No balance",
            ),
            (json!({"detail": "User is locked"}), "User is locked"),
            (
                json!({"detail": [{"loc": ["body"], "msg": "field required"}]}),
                "field required",
            ),
            (
                json!({"status": "COMPLETED", "error": "Timed out"}),
                "Timed out",
            ),
        ] {
            assert_eq!(reason(&reply).as_deref(), Some(said));
        }
        assert_eq!(reason(&Value::Null), None);
    }

    #[cfg(unix)]
    #[test]
    fn keys_can_be_read_by_this_user_alone() {
        use std::os::unix::fs::PermissionsExt;
        let folder = env::temp_dir().join(format!("acemusic-keys-{}", std::process::id()));
        let path = folder.join("keys.json");
        for text in ["one", "two"] {
            write_private(&path, text.as_bytes()).unwrap();
            assert_eq!(fs::read_to_string(&path).unwrap(), text);
            assert_eq!(
                fs::metadata(&path).unwrap().permissions().mode() & 0o777,
                0o600
            );
        }
        fs::remove_dir_all(folder).unwrap();
    }
}
