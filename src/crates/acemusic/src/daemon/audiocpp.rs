//! Only execute installed builds from the user's private engine directory.
//! A model recipe, API request or settings file cannot provide an executable path.
use acemusic::settings::valid_audiocpp_id;
use anyhow::{Context, Result, bail};
use serde_json::{Value, json};
use std::{
    collections::BTreeMap,
    env, fs,
    path::{Path, PathBuf},
};

pub use acemusic::audio_install::PIN;
use acemusic::audio_install::{directory, executable, manifest_path};

struct Recipe {
    family: String,
    kind: String,
    backend: String,
    /// Separation recipes only: the license line shown where the model is chosen.
    license: Option<String>,
}

/// Separation models never become the generation engine; they run for one song at a time.
pub const SEPARATION: &str = "sep";
/// Track tools run on a library song, one task at a time: separation, transcription to
/// MIDI, singing voice conversion and singing synthesis. None becomes the engine.
pub const TOOLS: [&str; 4] = [SEPARATION, "midi", "svc", "svs"];

fn is_tool(kind: &str) -> bool {
    TOOLS.contains(&kind)
}

pub fn tool_name(kind: &str) -> &'static str {
    match kind {
        SEPARATION => "separation",
        "midi" => "transcription",
        "svc" => "voice conversion",
        "svs" => "singing synthesis",
        _ => "audio.cpp",
    }
}

/// License lines for the track-tool families of the pinned build, from audio.cpp's
/// docs/model_licenses.md. A recipe's own `license` takes precedence.
fn family_license(family: &str) -> &'static str {
    match family {
        "htdemucs" | "htdemucs_6stems" => "MIT (Meta Demucs)",
        "mel_band_roformer" => "MIT",
        "dbs" | "mossformer2" | "dettato" | "soulx_singer" => "Apache-2.0",
        "bs_roformer" => "Unclear: weight license not stated by the checkpoint's publisher",
        "tf_gridnet" => "Unclear: weight license not stated (ESPnet code is Apache-2.0)",
        "rosvot" => "Apache-2.0 (checkpoints), MIT (code)",
        "muscriptor" | "sheetsage2" => "CC-BY-NC-4.0 (non-commercial)",
        "seed_vc" => "GPL-3.0",
        "rvc" => "MIT base models; bundled voices have no documented license",
        _ => "Check the model card before using its output",
    }
}

// Only inspect small local manifests. Discovery must never start model processes.
fn manifest(path: &Path) -> Option<Value> {
    let meta = path.metadata().ok()?;
    if !meta.is_file() || meta.len() > 65536 {
        return None;
    }
    serde_json::from_slice(&fs::read(path).ok()?).ok()
}

fn recipe(path: &Path) -> Option<(String, Recipe)> {
    if path.extension()? != "json" {
        return None;
    }
    let id = path.file_stem()?.to_str()?;
    let data = manifest(path)?;
    let family = data["family"].as_str()?;
    let kind = data["kind"].as_str().unwrap_or("music");
    let backend = data["backend"].as_str()?;
    let weights = data["path"].as_str()?;
    if !valid_audiocpp_id(id)
        || family.is_empty()
        || family.len() > 80
        || !family
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
        || !(matches!(kind, "music" | "tts" | "sfx") || is_tool(kind))
        || !matches!(backend, "cpu" | "metal" | "cuda" | "hip" | "vulkan")
        || weights.is_empty()
        || data
            .get("sample_rate")
            .is_some_and(|rate| !rate.as_u64().is_some_and(|r| (8000..=192000).contains(&r)))
    {
        return None;
    }
    let license = is_tool(kind).then(|| {
        data["license"]
            .as_str()
            .filter(|text| !text.is_empty() && text.len() <= 200)
            .unwrap_or_else(|| family_license(family))
            .to_owned()
    });
    let file = path.parent()?.join(weights);
    if !(file.is_dir() || file.extension().is_some_and(|e| e == "gguf") && file.is_file()) {
        return None;
    }
    Some((
        id.to_owned(),
        Recipe {
            family: family.into(),
            kind: kind.into(),
            backend: backend.into(),
            license,
        },
    ))
}

fn compatible(build: Option<&Value>, recipe: &Recipe) -> bool {
    // External builds report capabilities when the private server starts.
    let Some(build) = build else { return true };
    (recipe.backend == "cpu" || build["backend"] == recipe.backend)
        && build["families"]
            .as_str()
            .is_some_and(|names| names.split(',').any(|s| s == recipe.family))
}

fn versions() -> Vec<String> {
    if env::var_os("ACEMUSIC_AUDIOCPP_SERVER").is_some() {
        return vec!["external".into()];
    }
    let mut builds = Vec::new();
    if let Ok(files) = fs::read_dir(directory()) {
        for entry in files.flatten() {
            if let Some(id) = entry.file_name().to_str()
                && id != "external"
                && valid_audiocpp_id(id)
                && executable(id).is_file()
            {
                builds.push(id.to_owned());
            }
        }
    }
    if !builds.iter().any(|id| id == PIN) && executable(PIN).is_file() {
        builds.push(PIN.to_owned());
    }
    builds.sort_by_key(|v| (v != PIN, v.clone()));
    builds
}

/// Installed recipes of one kind, or with `None` the generation recipes (no track tools).
fn recipes(models: &Path, kind: Option<&str>) -> BTreeMap<String, Recipe> {
    fs::read_dir(models.join("audio.cpp"))
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|entry| recipe(&entry.path()))
        .filter(|(_, r)| match kind {
            Some(kind) => r.kind == kind,
            None => !is_tool(&r.kind),
        })
        .collect()
}

pub fn inventory(value: &mut Value, models: &Path) {
    let builds = versions();
    let recipes = recipes(models, None);
    if builds.is_empty() && recipes.is_empty() {
        return;
    }
    let mut supported = BTreeMap::new();
    for id in &builds {
        let build = if id == "external" {
            None
        } else {
            manifest(&manifest_path(id))
        };
        let names: Vec<_> = recipes
            .iter()
            .filter(|(_, r)| compatible(build.as_ref(), r))
            .map(|(id, _)| id)
            .collect();
        supported.insert(id, names);
    }
    let kinds: BTreeMap<_, _> = recipes.iter().map(|(id, r)| (id, &r.kind)).collect();
    value["audiocpp"] =
        json!({"versions":builds, "models":kinds, "supported":supported, "recommended":PIN});
}

/// Installed separation models, each with its license and whether an installed build runs it.
/// The installed models of one track tool, with license and whether a build runs them.
pub fn tools(models: &Path, kind: &str) -> Value {
    let builds: Vec<_> = versions()
        .into_iter()
        .map(|id| {
            let build = (id != "external")
                .then(|| manifest(&manifest_path(&id)))
                .flatten();
            (id, build)
        })
        .collect();
    let mut list = serde_json::Map::new();
    for (id, item) in recipes(models, Some(kind)) {
        let runnable = builds
            .iter()
            .any(|(_, build)| compatible(build.as_ref(), &item));
        list.insert(
            id,
            json!({"family": item.family, "backend": item.backend, "license": item.license, "available": runnable}),
        );
    }
    Value::Object(list)
}

pub fn separators(models: &Path) -> Value {
    tools(models, SEPARATION)
}

/// Everything the executor needs to run one track-tool model: its recipe with an
/// absolute weights path, the server executable and the license to record.
pub fn resolve_tool(models: &Path, id: &str, kind: &str, preferred: Option<&str>) -> Result<Value> {
    if !valid_audiocpp_id(id) || !is_tool(kind) {
        bail!("Invalid audio.cpp model ID");
    }
    let path = models.join("audio.cpp").join(format!("{id}.json"));
    let (_, selected) = recipe(&path)
        .filter(|(_, r)| r.kind == kind)
        .with_context(|| {
            format!(
                "Choose an installed audio.cpp {} model in MODELS/audio.cpp",
                tool_name(kind)
            )
        })?;
    let builds = versions();
    let version = if builds.iter().any(|v| v == "external") {
        "external".to_owned()
    } else {
        let mut order: Vec<&str> = preferred.into_iter().collect();
        order.push(PIN);
        order.extend(builds.iter().map(String::as_str));
        order
            .into_iter()
            .find(|v| {
                builds.iter().any(|b| b == v)
                    && compatible(manifest(&manifest_path(v)).as_ref(), &selected)
            })
            .context("Install an audio.cpp engine build that includes this model and device")?
            .to_owned()
    };
    let (version, server) = resolve_build(&selected, &version)?;
    let data = manifest(&path).context("Unreadable audio.cpp recipe")?;
    let weights = path
        .parent()
        .context("Invalid recipe path")?
        .join(data["path"].as_str().unwrap_or_default());
    let mut config = json!({
        "family": selected.family,
        "kind": kind,
        "backend": selected.backend,
        "mode": "offline",
        "path": weights.to_str().context("Invalid model path")?,
        "sample_rate": data["sample_rate"].as_u64().unwrap_or(44100),
    });
    if data["session_options"].is_object() {
        config["session_options"] = data["session_options"].clone();
    }
    Ok(json!({
        "recipe": config,
        "server": server,
        "version": version,
        "license": selected.license,
        "family": selected.family,
    }))
}

pub fn resolve_separator(models: &Path, id: &str, preferred: Option<&str>) -> Result<Value> {
    resolve_tool(models, id, SEPARATION, preferred)
}

pub fn resolve(models: &Path, id: &str, version: &str) -> Result<(String, String, String)> {
    if !valid_audiocpp_id(id) {
        bail!("Invalid audio.cpp model ID");
    }
    let (_, selected) = recipe(&models.join("audio.cpp").join(format!("{id}.json")))
        .filter(|(_, r)| !is_tool(&r.kind))
        .context("Choose an installed audio.cpp model in MODELS/audio.cpp")?;
    let (version, server) = resolve_build(&selected, version)?;
    Ok((id.into(), version, server))
}

/// The executable of one installed build that can run this recipe.
fn resolve_build(selected: &Recipe, version: &str) -> Result<(String, String)> {
    let (version, path) = if let Some(path) = env::var_os("ACEMUSIC_AUDIOCPP_SERVER") {
        ("external", PathBuf::from(path))
    } else {
        if !valid_audiocpp_id(version) || version == "external" {
            bail!("Invalid audio.cpp build ID");
        }
        let build = manifest(&manifest_path(version));
        if !compatible(build.as_ref(), selected) {
            bail!("Choose a build with support for this audio.cpp model and device");
        }
        let server = executable(version);
        if version == PIN
            && let Some(asset) = acemusic::audio_install::asset()?
        {
            asset
                .verify(&server)
                .context("Install the pinned audio.cpp engine in Setup")?;
        }
        (version, server)
    };
    if !path.is_absolute() || !path.is_file() {
        bail!(
            "Missing audio.cpp server. Install build {version} or select another installed build"
        );
    }
    let server: String = path.to_str().context("Invalid audio.cpp path")?.into();
    Ok((version.into(), server))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn discovery_skips_missing_weights_and_unrelated_files() {
        let root = env::temp_dir().join(format!("ace-audiocpp-{}", super::super::new_id()));
        let folder = root.join("audio.cpp");
        fs::create_dir_all(&folder).unwrap();
        let cfg = json!({"path":"voice.gguf","family":"supertonic","backend":"cpu","kind":"tts"});
        for name in ["speech.json", "bad.name.json", "speech.ini"] {
            fs::write(folder.join(name), cfg.to_string()).unwrap();
        }
        assert!(recipe(&folder.join("speech.json")).is_none());
        fs::write(folder.join("voice.gguf"), []).unwrap();
        let mut found = json!({});
        inventory(&mut found, &root);
        assert_eq!(found["audiocpp"]["models"], json!({"speech":"tts"}));
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn separation_recipes_are_listed_apart_and_never_launch_as_the_engine() {
        let root = env::temp_dir().join(format!("ace-audiocpp-sep-{}", super::super::new_id()));
        let folder = root.join("audio.cpp");
        fs::create_dir_all(&folder).unwrap();
        fs::write(folder.join("stems.gguf"), []).unwrap();
        let cfg = json!({"path":"stems.gguf","family":"htdemucs","backend":"metal","kind":"sep"});
        fs::write(folder.join("demucs.json"), cfg.to_string()).unwrap();
        let custom = json!({"path":"stems.gguf","family":"deformer","backend":"cpu","kind":"sep",
            "license":"CC-BY-4.0","sample_rate":48000});
        fs::write(folder.join("deformer.json"), custom.to_string()).unwrap();
        let broken = json!({"path":"stems.gguf","family":"htdemucs","backend":"cpu","kind":"sep","sample_rate":100});
        fs::write(folder.join("broken.json"), broken.to_string()).unwrap();
        let mut found = json!({});
        inventory(&mut found, &root);
        // Installed builds still list; separation recipes are not generation models.
        assert!(found["audiocpp"]["models"]["demucs"].is_null());
        let list = separators(&root);
        assert_eq!(list["demucs"]["license"], "MIT (Meta Demucs)");
        assert_eq!(list["deformer"]["license"], "CC-BY-4.0");
        assert!(list["broken"].is_null());
        assert!(resolve(&root, "demucs", PIN).is_err());
        assert!(resolve_separator(&root, "missing", None).is_err());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn inventory_filters_by_compiled_families_and_device() {
        let build = json!({"backend":"cuda","families":"ace_music,supertonic"});
        let mut selected = Recipe {
            family: "supertonic".into(),
            kind: "tts".into(),
            backend: "cpu".into(),
            license: None,
        };
        assert!(compatible(Some(&build), &selected));
        selected.backend = "metal".into();
        assert!(!compatible(Some(&build), &selected));
        selected.backend = "cuda".into();
        selected.family = "moss_soundeffect".into();
        assert!(!compatible(Some(&build), &selected));
    }

    #[test]
    fn checked_launch_rejects_paths_and_native_overrides_win() {
        use acemusic::{runtime::uses_audiocpp, settings::checked_launch};
        let mut launch =
            json!({"mode":"auto","model":"audiocpp","audiocpp":"speech","audiocpp_version":PIN});
        assert_eq!(checked_launch(&launch).unwrap(), launch);
        assert!(uses_audiocpp(&json!({}), &launch));
        assert!(!uses_audiocpp(&json!({"model":"flash"}), &launch));
        assert!(!uses_audiocpp(&json!({"backend":"cpp"}), &launch));
        for name in ["", "dir/model", "..", "../bin", "an id"] {
            launch["audiocpp_version"] = json!(name);
            assert!(checked_launch(&launch).is_err());
            assert!(resolve(Path::new("."), name, PIN).is_err());
        }
    }
}
