//! LoRAs of other people, found on Hugging Face and downloaded from the page.
//!
//! The list is made of everything published for the model that runs: most repositories name the
//! model they are based on, the others have it in their name. Before a file is downloaded its
//! header is read, and the engine says whether it fits. It lies in `lora/OWNER/NAME` of the
//! models folder, with a note beside it of where it came from and of its trigger word.
use super::{App, engine::ExecutionError, pictures::models_root};
use acemusic::fetch::{self, Cancelled, Hub, Progress, RemoteFile, Source};
use anyhow::{Context, Result, bail};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
        mpsc,
    },
    time::{Duration, Instant},
};

const FOLDER: &str = "lora";
const NOTE: &str = ".acemusic.json";
const WEIGHTS: &str = ".safetensors";
/// Only PEFT's own file has its settings beside it.
const PEFT: &str = "adapter_model.safetensors";
const PEFT_CONFIG: &str = "adapter_config.json";

/// How the LoRAs of a model are found.
struct Family {
    name: &'static str,
    /// The checkpoints they are made for. Their accounts were renamed, so both names are asked for
    /// and only what follows the account is compared.
    bases: &'static [&'static str],
    /// What the name of a repository has in it that does not say its base, and what it has not.
    called: &'static [&'static str],
    never: &'static [&'static str],
    words: &'static [&'static str],
}

const FAMILIES: [Family; 5] = [
    Family {
        name: "flash",
        bases: &["ACE-Music/ACE-Music-V1-Flash"],
        called: &["ace-music-v1-flash", "ace-music-flash"],
        never: &[],
        words: &["ACE-Music Flash lora"],
    },
    Family {
        name: "yue2",
        bases: &["m-a-p/YuE2-3B", "Comfy-Org/YuE2"],
        called: &["yue2"],
        never: &[],
        words: &["yue2 lora"],
    },
    Family {
        name: "ace-step-1.0",
        bases: &["ACE-Music/ACE-Step-v1-3.5B", "ACE-Step/ACE-Step-v1-3.5B"],
        called: &["ace-step", "acestep"],
        never: &["1.5", "v15", "xl"],
        words: &["ace-step lora", "acestep lora"],
    },
    Family {
        name: "ace-step-1.5",
        bases: &[
            "ACE-Music/Ace-Step1.5",
            "ACE-Step/Ace-Step1.5",
            "ACE-Music/acestep-v15-turbo",
            "ACE-Music/acestep-v15-sft",
            "ACE-Step/acestep-v15-sft",
            "ACE-Music/acestep-v15-base",
        ],
        called: &["ace-step", "acestep"],
        never: &["xl", "v1-"],
        words: &["acestep lora", "ace-step lora"],
    },
    Family {
        name: "ace-step-1.5-xl",
        bases: &[
            "ACE-Music/Ace-Step1.5",
            "ACE-Step/Ace-Step1.5",
            "ACE-Music/acestep-v15-xl-turbo",
            "ACE-Step/acestep-v15-xl-turbo",
            "ACE-Music/acestep-v15-xl-sft",
            "ACE-Step/acestep-v15-xl-sft",
            "ACE-Music/acestep-v15-xl-base",
            "ACE-Step/acestep-v15-xl-base",
        ],
        called: &["xl"],
        never: &[],
        words: &["acestep lora", "ace-step lora"],
    },
];
/// The page all sizes of ACE-Step 1.5 share: which one is meant is in the name of the LoRA.
const SHARED: &str = "ace-step1.5";

impl Family {
    /// Whether what the hub tells of a repository is a LoRA for this model.
    fn has(&self, found: &Value) -> bool {
        let id = found["id"].as_str().unwrap_or_default().to_lowercase();
        let id = id.replace("1-5", "1.5");
        let tags: Vec<String> = found["tags"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|tag| Some(tag.as_str()?.to_lowercase()))
            .collect();
        // Whole models with a LoRA merged into them have the tag of one, and the engine takes no
        // LoKr, LoHa or DoRA.
        let other = ["base_model:merge:", "base_model:quantized:"]
            .iter()
            .any(|relation| tags.iter().any(|tag| tag.starts_with(relation)))
            || ["lokr", "loha", "-dora"]
                .iter()
                .any(|kind| id.contains(kind));
        let adapter = id.contains("lora")
            || tags.iter().any(|tag| {
                tag == "lora" || tag == "peft" || tag.starts_with("base_model:adapter:")
            });
        let named = || {
            self.called.iter().any(|word| id.contains(word))
                && !self.never.iter().any(|word| id.contains(word))
        };
        let mut bases = tags
            .iter()
            .filter_map(|tag| tag.strip_prefix("base_model:"))
            .filter_map(|base| base.rsplit('/').next())
            .peekable();
        adapter
            && !other
            && if bases.peek().is_none() {
                named()
            } else {
                bases.any(|base| {
                    self.bases.iter().any(|own| {
                        own.rsplit('/')
                            .next()
                            .is_some_and(|own| own.eq_ignore_ascii_case(base))
                    }) && (base != SHARED || id.contains("xl") == self.name.ends_with("xl"))
                })
            }
    }

    fn questions(&self) -> Vec<String> {
        let question = |name: &str, value: &str| {
            url::form_urlencoded::Serializer::new(String::new())
                .append_pair(name, value)
                .append_pair("sort", "downloads")
                .append_pair("limit", "500")
                .finish()
        };
        let bases = self.bases.iter().map(|base| format!("base_model:{base}"));
        bases
            .map(|base| question("filter", &base))
            .chain(self.words.iter().map(|words| question("search", words)))
            .collect()
    }

    /// Every LoRA published for this model, the most downloaded first, and whether every
    /// question was answered: one that takes long is not waited for.
    fn published(&self, hub: &Hub) -> Result<(Vec<Value>, bool)> {
        let questions = self.questions();
        let (asked, began) = (questions.len(), Instant::now());
        let (sender, answers) = mpsc::channel();
        for question in questions {
            let (hub, sender) = (hub.clone(), sender.clone());
            std::thread::spawn(move || {
                let _ = sender.send(hub.search(&question));
            });
        }
        drop(sender);
        let (mut found, mut answered, mut failure) = (HashMap::new(), 0, None);
        loop {
            let patience = Duration::from_secs(if answered > 0 { 10 } else { 60 });
            match answers.recv_timeout(patience.saturating_sub(began.elapsed())) {
                Ok(Ok(repositories)) => {
                    answered += 1;
                    for one in repositories.into_iter().filter(|one| self.has(one)) {
                        found.insert(one["id"].as_str().unwrap_or_default().to_string(), one);
                    }
                }
                Ok(Err(error)) => failure = Some(error),
                Err(_) => break,
            }
        }
        if answered == 0 {
            return Err(failure.unwrap_or_else(|| anyhow::anyhow!("Hugging Face did not answer")));
        }
        let count = |one: &Value, name: &str| one[name].as_u64().unwrap_or(0);
        let mut found: Vec<Value> = found
            .into_values()
            .filter(|one| repository(one["id"].as_str().unwrap_or_default()).is_ok())
            .map(|one| {
                json!({"repository": one["id"], "downloads": count(&one, "downloads"),
                       "likes": count(&one, "likes")})
            })
            .collect();
        found.sort_by_key(|one| {
            let times = std::cmp::Reverse((count(one, "downloads"), count(one, "likes")));
            (times, one["repository"].as_str().map(str::to_string))
        });
        Ok((found, answered == asked))
    }
}

/// The LoRAs of the model that runs, which is none for a model that takes no LoRA.
fn family(app: &App) -> Result<&'static Family> {
    let info = app.info.lock().unwrap();
    let xl = info["step_dit"]
        .as_str()
        .is_some_and(|dit| dit.starts_with("xl-"));
    let name = match info["model"].as_str().unwrap_or_default() {
        "ace-step-1.5" if xl => "ace-step-1.5-xl",
        name => name,
    };
    FAMILIES
        .iter()
        .find(|family| family.name == name)
        .context("This model does not take LoRA adapters")
}

/// `OWNER/NAME`, or the address of its page.
fn repository(text: &str) -> Result<String> {
    let text = text.trim();
    let path = text
        .strip_prefix("https://")
        .and_then(|address| address.split_once('/'))
        .map_or(text, |(_, path)| path);
    let parts: Vec<&str> = path.split('/').take(2).collect();
    let fine = |part: &&str| {
        (1..=96).contains(&part.len())
            && !part.starts_with('.')
            && part
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
    };
    if parts.len() != 2 || !parts.iter().all(fine) {
        bail!("Give a Hugging Face repository as OWNER/NAME");
    }
    Ok(parts.join("/"))
}

// ── The trigger word ──────────────────────────────────────────────────────

/// A trigger word as somebody wrote it, without the marks around it, if it can be one.
fn word(text: &str) -> Option<String> {
    let text = text.split("<br").next()?.trim_matches(|c: char| {
        c.is_whitespace() || matches!(c, '`' | '*' | '"' | '\'' | '“' | '”' | ',' | '.' | ':')
    });
    let known = text.to_lowercase();
    let fine = (2..=80).contains(&text.len())
        && text.chars().any(char::is_alphabetic)
        && !text.contains(['\n', '<', '>', '{', '|'])
        && !known.contains("trigger")
        && !known.ends_with(WEIGHTS)
        && !["none", "null", "n/a", "no"].contains(&known.as_str());
    fine.then(|| text.to_string())
}

/// What programs that train write into the file.
fn trigger_of_file(header: &Value) -> Option<String> {
    ["trigger_word", "trigger", "modelspec.trigger_phrase"]
        .iter()
        .find_map(|name| word(header["__metadata__"][*name].as_str()?))
}

/// What the page of a LoRA says its trigger word is: in the field Hugging Face has for it, else
/// in the first sentence that names one.
fn trigger_of_page(page: &str) -> Option<String> {
    let page = page.replace("&#x60;", "`");
    let (card, text) = page
        .strip_prefix("---")
        .and_then(|rest| rest.split_once("\n---"))
        .unwrap_or(("", &page));
    if let Some(found) = card
        .lines()
        .find_map(|line| word(line.strip_prefix("instance_prompt:")?))
    {
        return Some(found);
    }
    let quoted = |text: &str| {
        let (_, rest) = text.split_once('`')?;
        word(rest.split_once('`')?.0)
    };
    // Tables and quotations are about something else.
    let lines: Vec<&str> = text
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty() && !line.starts_with(['|', '>']))
        .collect();
    for (number, line) in lines.iter().enumerate() {
        let lower = line.to_lowercase();
        let Some(at) = lower.find("trigger") else {
            continue;
        };
        if lower.contains("no trigger")
            || lower[..at].contains("without")
            || lower.len() != line.len()
        {
            continue;
        }
        // "You should use `NAME` to trigger", the sentence of Hugging Face's own template.
        if let Some(found) = line[..at]
            .strip_suffix("to ")
            .and_then(|before| quoted(before.trim_start_matches(|c| c != '`')))
        {
            return Some(found);
        }
        let after = &line[at..];
        let near = after.char_indices().nth(70).map_or(after, |(end, _)| {
            let end = after[end..]
                .find('`')
                .map_or(after.len(), |more| end + more + 1);
            &after[..end]
        });
        if near.find('`').is_some_and(|first| first < 60)
            && let Some(found) = quoted(near)
        {
            return Some(found);
        }
        // "## Trigger word", with the word below.
        let below = lines
            .get(number + 1)
            .filter(|below| !below.to_lowercase().contains("no trigger"));
        if line.starts_with('#') {
            if let Some(found) = below.and_then(|below| quoted(below)) {
                return Some(found);
            }
            continue;
        }
        let Some((name, said)) = after.split_once(':') else {
            continue;
        };
        let name = name.to_lowercase();
        if ["word", "token", "tag", "phrase"]
            .iter()
            .any(|one| name.contains(one))
        {
            let short = |text: &str| word(text).filter(|found| found.split(' ').count() <= 3);
            let alone = said
                .trim_matches(['*', ' '])
                .trim_end_matches("<br>")
                .is_empty();
            let said = if alone { below.copied() } else { Some(said) };
            if let Some(found) = said.and_then(short) {
                return Some(found);
            }
        }
    }
    None
}

// ── What lies on this computer ────────────────────────────────────────────

fn note(file: &Path) -> PathBuf {
    let mut name = file.file_name().unwrap_or_default().to_os_string();
    name.push(NOTE);
    file.with_file_name(name)
}

fn read_note(file: &Path) -> Option<Value> {
    serde_json::from_slice(&fs::read(note(file)).ok()?).ok()
}

/// Every LoRA that was downloaded here, in the order of their names.
fn installed(root: &Path) -> Vec<Value> {
    let (mut folders, mut found) = (vec![root.join(FOLDER)], Vec::new());
    while let Some(folder) = folders.pop() {
        for entry in fs::read_dir(folder).into_iter().flatten().flatten() {
            let path = entry.path();
            if entry.file_type().is_ok_and(|kind| kind.is_dir()) {
                folders.push(path);
            } else if path.to_string_lossy().ends_with(WEIGHTS)
                && let Some(mut one) = read_note(&path)
            {
                one["path"] = json!(path);
                found.push(one);
            }
        }
    }
    found.sort_by_key(|one| one["path"].as_str().map(str::to_lowercase));
    found
}

/// The trigger word of a LoRA on this computer, wherever it came from.
fn trigger_here(path: &Path) -> Option<String> {
    let file = if path.is_dir() {
        path.join(PEFT)
    } else {
        path.to_path_buf()
    };
    match read_note(&file) {
        Some(note) => note["trigger"].as_str().map(str::to_string),
        None => trigger_of_file(&fetch::tensors(fs::File::open(file).ok()?).ok()?),
    }
}

/// The path of the LoRA a slot holds, as the service was started.
fn loaded(app: &App, slot: &str) -> Option<PathBuf> {
    app.info.lock().unwrap()[slot].is_object().then_some(())?;
    let given = app.launch_options[slot.replace('_', "-")].as_str();
    let saved = app.settings.lock().unwrap();
    given
        .or(saved["launch"][slot].as_str())
        .map(|path| match path.strip_prefix("~/") {
            Some(rest) => std::env::home_dir().unwrap_or_default().join(rest),
            None => path.into(),
        })
}

// ── Downloads ─────────────────────────────────────────────────────────────

#[derive(Default)]
pub(super) struct Loras {
    install: Mutex<Option<Install>>,
    /// What was found for a model, and when: typing in the search asks nobody.
    found: Mutex<HashMap<&'static str, (Instant, Value)>>,
}

struct Install {
    cancel: Arc<AtomicBool>,
    repository: String,
    file: String,
    status: &'static str,
    progress: Progress,
    error: Option<String>,
    /// What is used: its path, its slot and its trigger word.
    done: Value,
}

impl Loras {
    /// The service is closing.
    pub(super) fn stop(&self) {
        if let Some(install) = &*self.install.lock().unwrap() {
            install.cancel.store(true, Ordering::Release);
        }
    }

    fn change(&self, change: impl FnOnce(&mut Install)) {
        if let Some(install) = &mut *self.install.lock().unwrap() {
            change(install);
        }
    }
}

/// `GET /api/loras`: those downloaded for this model, the trigger words of those in use, and the
/// download that runs or the last one.
pub(super) fn overview(app: &App) -> Result<Value> {
    let model = family(app).ok().map(|family| family.name);
    let installed: Vec<Value> = installed(&models_root(app)?)
        .into_iter()
        .filter(|one| model.is_some_and(|model| one["model"] == model))
        .collect();
    let triggers: Vec<String> = acemusic::settings::LORA_SLOTS
        .iter()
        .filter_map(|(slot, _)| trigger_here(&loaded(app, slot)?))
        .collect();
    let install = app.loras.install.lock().unwrap();
    let install = install.as_ref().map(|one| {
        json!({
            "repository": one.repository,
            "file": one.file,
            "status": one.status,
            "error": one.error,
            "checking": one.progress.checking,
            "bytes": one.progress.bytes,
            "bytes_done": one.progress.bytes_done,
            "done": one.done,
        })
    });
    Ok(json!({"installed": installed, "triggers": triggers, "install": install}))
}

fn hub(repository: &str) -> Hub {
    let mut hub = Hub::new(Source::HuggingFace, None);
    hub.repository = repository.into();
    hub
}

/// `GET /api/loras/search`: every LoRA published for the model that runs.
pub(super) fn search(app: &App) -> Result<Value> {
    const FRESH: Duration = Duration::from_secs(600);
    let family = family(app)?;
    let known = app.loras.found.lock().unwrap();
    if let Some((_, loras)) = known
        .get(family.name)
        .filter(|(since, _)| since.elapsed() < FRESH)
    {
        return Ok(json!({"loras": loras}));
    }
    drop(known);
    let (loras, complete) = family.published(&hub(""))?;
    let loras = json!(loras);
    if complete {
        let found = (Instant::now(), loras.clone());
        app.loras.found.lock().unwrap().insert(family.name, found);
    }
    Ok(json!({"loras": loras}))
}

fn page(hub: &Hub) -> String {
    hub.text("README.md", 256 << 10).unwrap_or_default()
}

/// `GET /api/loras/files?repository=OWNER/NAME`: the files to choose from and the trigger word.
pub(super) fn files(query: &HashMap<String, String>) -> Result<Value> {
    let name = repository(query.get("repository").map_or("", String::as_str))?;
    let hub = hub(&name);
    let (files, page) = std::thread::scope(|scope| {
        let page = scope.spawn(|| page(&hub));
        (hub.list(), page.join().unwrap_or_default())
    });
    let files: Vec<Value> = choices(files?)
        .into_iter()
        .map(|file| json!({"file": file.path, "bytes": file.size}))
        .collect();
    Ok(json!({"repository": name, "files": files, "trigger": trigger_of_page(&page)}))
}

/// The files of a repository that can be LoRAs, those of its first level first.
fn choices(files: Vec<RemoteFile>) -> Vec<RemoteFile> {
    let mut files: Vec<_> = files
        .into_iter()
        .filter(|file| file.path.ends_with(WEIGHTS))
        .collect();
    files.sort_by_key(|file| file.path.matches('/').count());
    files
}

/// `POST /api/loras`: `{install: {repository, file}}` downloads one, `{cancel: true}` stops.
pub(super) fn configure(app: &Arc<App>, data: &Value) -> Result<Value> {
    if data["cancel"] == true {
        app.loras.stop();
    } else if let Some(wanted) = data["install"].as_object() {
        let text = |name: &str| wanted.get(name).and_then(Value::as_str).unwrap_or_default();
        let (name, file) = (repository(text("repository"))?, text("file").to_string());
        if !file.ends_with(WEIGHTS) {
            bail!("A LoRA is a {WEIGHTS} file");
        }
        start(app, name, file)?;
    } else {
        bail!("Give install or cancel");
    }
    overview(app)
}

fn start(app: &Arc<App>, repository: String, file: String) -> Result<()> {
    let (family, root) = (family(app)?, models_root(app)?);
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut install = app.loras.install.lock().unwrap();
        // Asked for twice, for example from two open pages: both follow the one download.
        if install.as_ref().is_some_and(|one| one.status == "running") {
            return Ok(());
        }
        *install = Some(Install {
            cancel: cancel.clone(),
            repository: repository.clone(),
            file: file.clone(),
            status: "running",
            progress: Progress {
                checking: true,
                ..Progress::default()
            },
            error: None,
            done: Value::Null,
        });
    }
    let app = app.clone();
    std::thread::spawn(move || {
        let result = bring(
            &hub(&repository),
            &file,
            family.name,
            &root,
            &cancel,
            &mut |progress| app.loras.change(|one| one.progress = progress.clone()),
            |header, config| fits(&app, header, config),
        );
        app.loras.change(|one| match result {
            Ok(done) => (one.status, one.done) = ("complete", done),
            Err(error) if error.is::<Cancelled>() => one.status = "cancelled",
            Err(error) => (one.status, one.error) = ("failed", Some(format!("{error:#}"))),
        });
    });
    Ok(())
}

/// The slot a LoRA belongs in, from the engine, which knows the weights of its model.
fn fits(app: &App, header: &Value, config: &Value) -> Result<String> {
    let asked = json!({"header": header, "config": config});
    match app.engine().call("examine_lora", asked) {
        Ok(reply) => Ok(reply["slot"].as_str().unwrap_or("lora").into()),
        Err(error) => match error.downcast_ref::<ExecutionError>() {
            Some(said) if said.invalid => {
                bail!("This LoRA does not fit the model in use: {}", said.message)
            }
            // Without its models the engine cannot tell. It checks again when the LoRA is loaded.
            _ => Ok("lora".into()),
        },
    }
}

/// Check a file, download it with its settings, and write down what it is.
fn bring(
    hub: &Hub,
    file: &str,
    model: &str,
    root: &Path,
    cancel: &AtomicBool,
    progress: &mut dyn FnMut(&Progress),
    fits: impl FnOnce(&Value, &Value) -> Result<String>,
) -> Result<Value> {
    let listed = hub.list()?;
    let config = match file.rsplit_once('/') {
        Some((folder, PEFT)) => Some(format!("{folder}/{PEFT_CONFIG}")),
        None if file == PEFT => Some(PEFT_CONFIG.into()),
        _ => None,
    };
    let wanted: Vec<RemoteFile> = listed
        .into_iter()
        .filter(|one| one.path == file || Some(&one.path) == config.as_ref())
        .collect();
    if !wanted.iter().any(|one| one.path == file) {
        bail!("{} has no file {file}", hub.repository);
    }
    let settings = match config.filter(|config| wanted.iter().any(|one| one.path == *config)) {
        Some(config) => serde_json::from_str(&hub.text(&config, 1 << 20)?)
            .with_context(|| format!("{config} could not be read"))?,
        None => json!({}),
    };
    let header = hub.tensors(file)?;
    let slot = fits(&header, &settings)?;
    let trigger = trigger_of_file(&header).or_else(|| trigger_of_page(&page(hub)));
    if cancel.load(Ordering::Acquire) {
        return Err(Cancelled.into());
    }
    let folder = hub
        .repository
        .split('/')
        .fold(root.join(FOLDER), |path, part| path.join(part));
    fetch::download(hub, &wanted, &folder, cancel, progress)?;
    let path = file.split('/').fold(folder, |path, part| path.join(part));
    let mut about = json!({"repository": hub.repository, "file": file, "model": model,
                           "slot": slot, "trigger": trigger});
    fs::write(note(&path), serde_json::to_vec_pretty(&about)?)?;
    about["path"] = json!(path);
    Ok(about)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        io::{BufRead, BufReader, Write},
        net::TcpListener,
    };

    /// A hub: a body for each path, and 404 for every other. Returns its address and what was asked of it.
    fn serve_site(pages: Vec<(String, Vec<u8>)>) -> (String, Arc<Mutex<Vec<String>>>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = format!("http://{}", listener.local_addr().unwrap());
        let asked = Arc::new(Mutex::new(Vec::new()));
        let seen = asked.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let mut stream = stream.unwrap();
                let mut lines = BufReader::new(stream.try_clone().unwrap()).lines();
                let first = lines.next().and_then(Result::ok).unwrap_or_default();
                while lines.next().is_some_and(|line| !line.unwrap().is_empty()) {}
                let path = first.split(' ').nth(1).unwrap_or_default().to_string();
                let page = pages.iter().find(|(name, _)| *name == path);
                seen.lock().unwrap().push(path);
                let (status, body) = page.map_or((404, &[][..]), |(_, body)| (200, body));
                let _ = write!(
                    stream,
                    "HTTP/1.1 {status} x\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                    body.len()
                );
                let _ = stream.write_all(body);
            }
        });
        (address, asked)
    }

    fn of(name: &str) -> &'static Family {
        FAMILIES.iter().find(|family| family.name == name).unwrap()
    }

    fn models_of(id: &str, tags: &[&str]) -> Vec<&'static str> {
        let found = json!({"id": id, "tags": tags});
        let families = FAMILIES.iter().filter(|family| family.has(&found));
        families.map(|family| family.name).collect()
    }

    #[test]
    fn a_lora_is_listed_for_the_model_it_was_made_for() {
        let adapter = "base_model:adapter:ACE-Music/Ace-Step1.5";
        for (id, tags, models) in [
            // As its tags say, whichever of the two accounts they name.
            ("a/song-lora", &["lora", adapter][..], &["ace-step-1.5"][..]),
            ("a/song-XL", &[adapter], &["ace-step-1.5-xl"]),
            (
                "a/b",
                &["base_model:ACE-Step/acestep-v15-xl-sft", "peft"],
                &["ace-step-1.5-xl"],
            ),
            (
                "str8bored/JAY_1",
                &["lora", "base_model:ACE-Music/acestep-v15-base"],
                &["ace-step-1.5"],
            ),
            ("a/b", &["lora", "base_model:m-a-p/YuE2-3B"], &["yue2"]),
            (
                "ivnvalex/memeshuggah",
                &["base_model:adapter:ACE-Music/ACE-Music-V1-Flash"],
                &["flash"],
            ),
            (
                "a/old",
                &["lora", "base_model:ACE-Step/ACE-Step-v1-3.5B"],
                &["ace-step-1.0"],
            ),
            // By its name where it does not say its base. Which ACE-Step it is may stay open.
            ("a/yue2-rock-lora", &[], &["yue2"]),
            (
                "You-chan/citypop-ace-step-lora",
                &[],
                &["ace-step-1.0", "ace-step-1.5"],
            ),
            ("2600A/ace-step-v1-5-turbo-lora", &[], &["ace-step-1.5"]),
            ("a/acestep15xlsft-lora-piano", &[], &["ace-step-1.5-xl"]),
            ("a/ACE-Step-v1-chinese-rap-LoRA", &[], &["ace-step-1.0"]),
            // Another model, a whole one, and kinds the engine does not take.
            (
                "a/YuE2-merge",
                &[
                    "lora",
                    "base_model:m-a-p/YuE2-3B",
                    "base_model:merge:m-a-p/YuE2-3B",
                ],
                &[],
            ),
            ("a/acestep1.5-lokr", &["lora"], &[]),
            (
                "Yue-2003/lab2-pikmin-lora-yue2",
                &["lora", "base_model:CompVis/stable-diffusion-v1-4"],
                &[],
            ),
            ("a/yue2-4bit", &["base_model:quantized:m-a-p/YuE2-3B"], &[]),
        ] {
            assert_eq!(models_of(id, tags), models, "{id} {tags:?}");
        }
    }

    #[test]
    fn every_question_is_asked_and_the_answers_become_one_list() {
        let family = of("yue2");
        let one = |id: &str, downloads: u64| json!({"id": id, "downloads": downloads, "likes": 1, "tags": ["lora", "base_model:m-a-p/YuE2-3B"]});
        let answers = [
            json!([one("a/few", 3), one("b/many", 70)]),
            json!([one("b/many", 70)]),
            json!([one("c/none", 0), {"id": "d/other", "tags": []}, one("..//x", 9)]),
        ];
        let pages = family
            .questions()
            .into_iter()
            .map(|question| format!("/api/models?{question}"));
        let pages: Vec<_> = pages
            .zip(answers.iter().map(|answer| answer.to_string().into_bytes()))
            .collect();
        assert_eq!(
            pages[0].0,
            "/api/models?filter=base_model%3Am-a-p%2FYuE2-3B&sort=downloads&limit=500"
        );
        let site = |pages| {
            let (endpoint, _) = serve_site(pages);
            Hub {
                endpoint,
                token: None,
                ..hub("")
            }
        };
        let (found, complete) = family.published(&site(pages.clone())).unwrap();
        let names: Vec<_> = found.iter().map(|one| &one["repository"]).collect();
        assert_eq!(names, ["b/many", "a/few", "c/none"]);
        assert!(complete);
        // One that is not answered leaves the others. Without any answer the reason is told.
        let (found, complete) = family.published(&site(pages[..1].to_vec())).unwrap();
        assert_eq!((found.len(), complete), (2, false));
        assert!(family.published(&site(vec![])).is_err());
    }

    #[test]
    fn a_repository_is_a_name_or_the_address_of_its_page() {
        for text in [
            "ivnvalex/memeshuggah",
            " https://huggingface.co/ivnvalex/memeshuggah/tree/main ",
        ] {
            assert_eq!(repository(text).unwrap(), "ivnvalex/memeshuggah");
        }
        for text in [
            "",
            "name",
            "../x",
            "a/..",
            "a/b c",
            "https://huggingface.co/a",
        ] {
            assert!(repository(text).is_err(), "{text}");
        }
    }

    #[test]
    fn the_trigger_word_is_read_from_the_page_of_a_lora() {
        for (page, trigger) in [
            (
                "---\nbase_model: x\ninstance_prompt: afroNaijaOldaStyle\n---\n# A",
                Some("afroNaijaOldaStyle"),
            ),
            (
                "---\ninstance_prompt: null\n---\nTrigger word: `frycpn`",
                Some("frycpn"),
            ),
            ("- **Trigger word:** `frycpn`\n", Some("frycpn")),
            (
                "Trigger word: **`ys_ambient`** (put it first in the caption).",
                Some("ys_ambient"),
            ),
            ("- Trigger word: russian_pop\n", Some("russian_pop")),
            ("Trigger Word: deathmetal", Some("deathmetal")),
            (
                "Trigger word is \"`hoppouai, `\" at the start. It *can* run without it.",
                Some("hoppouai"),
            ),
            (
                "You should use `Rain techno` to trigger the image generation.",
                Some("Rain techno"),
            ),
            (
                "Trigger it by starting the prompt with **`ado_vocal`**.",
                Some("ado_vocal"),
            ),
            (
                "The **trigger word is still `arabmaqamrock`** (the carrier's `x`).",
                Some("arabmaqamrock"),
            ),
            (
                "## Trigger word\n\n`jpstyle26`\n\nExample:",
                Some("jpstyle26"),
            ),
            (
                "Trigger word in caption is:<br>\nambient_dream1<br>",
                Some("ambient_dream1"),
            ),
            (
                "### Trigger and starting settings\n\nUse **`sv_dreampop`** in the style prompt.",
                Some("sv_dreampop"),
            ),
            // What only looks like one.
            (
                "## Trigger word\n\n**No trigger word**: run it with `cot=off`.",
                None,
            ),
            (
                "Plain prompts work without any trigger. Each has a tag (`<artist>_style`).",
                None,
            ),
            (
                "> a 2x2 test (`trigger word off/on` x `LoRA weights off/on`)",
                None,
            ),
            ("| LoRA | Trigger | Download |\n| --- | --- | --- |", None),
            ("Remove the prefix trigger token. Use `1.0`.", None),
            (
                "For [1.5](https://x) (`acestep-v15-turbo`), tuned on songs that trigger joy.",
                None,
            ),
            (
                "### Trigger Tags\nInclude these tags in your captioning to wake it.",
                None,
            ),
            (
                "[Strength](#strength) and [Trigger token](#trigger-token).",
                None,
            ),
            ("", None),
        ] {
            assert_eq!(trigger_of_page(page).as_deref(), trigger, "{page}");
        }
    }

    fn safetensors(header: &Value) -> Vec<u8> {
        let header = header.to_string().into_bytes();
        let size = (header.len() as u64).to_le_bytes();
        [&size[..], &header, b"weights"].concat()
    }

    #[test]
    fn a_lora_is_checked_then_downloaded_with_a_note() {
        let root = tempfile::tempdir().unwrap();
        let header = json!({"x.lora_A": {"dtype": "F32", "shape": [1, 2], "data_offsets": [0, 7]}});
        let (weights, config) = (safetensors(&header), br#"{"lora_alpha": 8}"#.to_vec());
        let listing = json!([
            {"type": "file", "path": "best/adapter_model.safetensors", "size": weights.len()},
            {"type": "file", "path": "best/adapter_config.json", "size": config.len()},
            {"type": "file", "path": "adapter_config.json", "size": 3},
            {"type": "directory", "path": "best"},
        ]);
        let at = |path: &str| format!("/a/rock/resolve/main/{path}");
        let (endpoint, asked) = serve_site(vec![
            (
                "/api/models/a/rock/tree/main?recursive=true".into(),
                listing.to_string().into_bytes(),
            ),
            (at("best/adapter%5Fmodel%2Esafetensors"), weights.clone()),
            (at("best/adapter%5Fconfig%2Ejson"), config),
            (at("README%2Emd"), b"Trigger word: `rck`".to_vec()),
        ]);
        let hub = Hub {
            endpoint,
            token: None,
            ..hub("a/rock")
        };
        let go = AtomicBool::new(false);
        let file = "best/adapter_model.safetensors";
        let bring = |file, fits: &dyn Fn(&Value, &Value) -> Result<String>| {
            bring(&hub, file, "flash", root.path(), &go, &mut |_| (), fits)
        };
        // One that does not fit is not downloaded, and no folder is made for it.
        let refused = bring(file, &|_, _| bail!("no")).unwrap_err();
        assert_eq!(refused.to_string(), "no");
        assert!(!root.path().join(FOLDER).exists());
        assert!(bring("best/x.safetensors", &|_, _| unreachable!()).is_err());

        let done = bring(file, &|found, config| {
            assert_eq!((found, &config["lora_alpha"]), (&header, &json!(8)));
            Ok("dit_lora".into())
        })
        .unwrap();
        let path = root
            .path()
            .join("lora/a/rock/best/adapter_model.safetensors");
        assert_eq!(fs::read(&path).unwrap(), weights);
        assert!(path.with_file_name(PEFT_CONFIG).is_file());
        // As paths: Windows writes them with other separators.
        assert_eq!(Path::new(done["path"].as_str().unwrap()), path);
        assert_eq!(
            (&done["slot"], &done["trigger"]),
            (&json!("dit_lora"), &json!("rck"))
        );
        assert_eq!(installed(root.path()), [done]);
        assert_eq!(trigger_here(&path).as_deref(), Some("rck"));
        assert_eq!(trigger_here(path.parent().unwrap()).as_deref(), Some("rck"));
        let other = at("adapter%5Fconfig%2Ejson");
        assert!(!asked.lock().unwrap().contains(&other));

        // Stopped before the weights were asked for.
        go.store(true, Ordering::Release);
        assert!(
            bring(file, &|_, _| Ok("lora".into()))
                .unwrap_err()
                .is::<Cancelled>()
        );
    }

    #[test]
    fn a_file_of_somebody_else_tells_its_trigger_word_itself() {
        let root = tempfile::tempdir().unwrap();
        let path = root.path().join("mine.safetensors");
        let metadata = json!({"__metadata__": {"trigger_word": "jpstyle26"}});
        fs::write(&path, safetensors(&metadata)).unwrap();
        assert_eq!(trigger_here(&path).as_deref(), Some("jpstyle26"));
        fs::write(&path, b"\xff\xff\xff\xff\xff\xff\xff\xffxx").unwrap();
        assert_eq!(trigger_here(&path), None);
        // It was not downloaded here, so it is not in the list.
        assert!(installed(root.path()).is_empty());
    }

    #[test]
    fn files_of_the_first_level_are_offered_first() {
        let file = |path: &str| RemoteFile {
            path: path.into(),
            size: 1,
            sha256: None,
            git_oid: None,
        };
        let files = ["epoch_10/a.safetensors", "README.md", "best.safetensors"].map(file);
        let names: Vec<_> = choices(files.into())
            .into_iter()
            .map(|file| file.path)
            .collect();
        assert_eq!(names, ["best.safetensors", "epoch_10/a.safetensors"]);
    }
}
