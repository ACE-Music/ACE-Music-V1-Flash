//! The music models, an entry each: what this program has to know of a model to offer it, check
//! it, start it and go on with a song of it. What a model computes is in Python (`SongModel`).
//!
//! A new model is an entry in `ALL`. The rest of the program asks the entry for what it needs to
//! know, and not for the name of a model.
use crate::{
    addons::{
        API_MODEL, API_VERSIONS, Addons, DEFAULT_DIT, DEFAULT_LM, DEFAULT_VAE, STEP_DITS, STEP_LMS,
        STEP_MODEL, STEP_VAES, STEP10_MODEL, Step15, check_step10, check_yue2,
    },
    audio_install,
    runtime::Profile,
};
use anyhow::Result;
use serde_json::{Value, json};
use std::path::Path;

pub struct Music {
    /// In the settings, the requests and the songs it made.
    pub id: &'static str,
    /// For people.
    pub name: &'static str,
    pub source: Source,
    /// The Python environment it runs in.
    pub profile: Profile,
    /// What the user chooses of it, in the order the model program is told.
    pub choices: &'static [Choice],
    /// What selects it in the model program where no choice does, and says whether it is there in
    /// the list of what is installed.
    pub flag: Option<&'static str>,
    /// What is said to launch options of the models that run in Python, which this one does not
    /// have. A saved choice of it gives way to `--backend`.
    pub alone: Option<&'static str>,
    /// The networks that take a LoRA, or what is said to somebody who gives one.
    pub loras: Result<&'static [&'static str], &'static str>,
    /// What it can do without when it does not start, in this order.
    pub without: &'static [Without],
    /// Whether a language model is part of it, whose program and precision can be chosen.
    pub language_model: bool,
    /// Whether it holds all the memory it needs once it is warm, unless its parts take turns.
    pub holds_memory: bool,
    pub skills: &'static [Skill],
    /// How it makes a cover, by what its service reports.
    pub cover: fn(&Value) -> Cover,
    /// The line of the log at its start, by the report of the launch. Flash has its plan there.
    pub summary: Option<fn(&Value) -> String>,
    /// Its name and what it makes, for the program's own assistant: by the launch, and by what the
    /// service reports.
    pub told: fn(&Value, &Value) -> (String, String),
    pub card: Card,
}

/// Where a model comes from.
#[derive(Clone, Copy)]
pub enum Source {
    /// The folders `lm`, `dit` and `decoder`, in the precision that fits the computer.
    Flash,
    /// Parts that Setup brings (`addons.rs`).
    Parts {
        /// Those of a launch.
        of: fn(&Value) -> Result<Addons>,
        /// Whether they are there and can run in an environment.
        check: fn(&Path, &Value, Profile) -> Result<()>,
    },
    /// One of the models that audio.cpp runs.
    AudioCpp,
    /// Made online and paid for with the user's own key.
    Online,
}

pub struct Choice {
    /// In the settings and the songs. The option of the command line has `-` in place of `_`.
    pub field: &'static str,
    /// What is meant where none was made.
    pub usual: &'static str,
    /// What can be chosen; empty where it is the name of something installed.
    pub values: &'static [&'static str],
    /// What has to be chosen again before a stopped song goes on, as the message names it.
    pub resume: Option<&'static str>,
    /// Songs made before there was this choice do not say it.
    pub later: bool,
    /// It is about the program that runs the model: neither a song nor the model program is told.
    pub engine: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Without {
    /// The language model decodes alone.
    Drafter,
    /// The parts take turns on the graphics card.
    Resident,
    /// The language model in the smallest precision that is installed.
    Precision,
}

/// What only some of the models can do.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Skill {
    /// Work from a plan that was edited.
    Plan,
    /// Make the audio of a song again from the score of another.
    Remix,
    /// Take a part of a song again.
    Retake,
    /// Take an uploaded song in, so that it can be edited.
    Encode,
    /// Sing with the voice or in the style of another song.
    Reference,
    /// Leave out thinking before a song.
    NoThink,
    /// Write the words of a song.
    Words,
    /// Make a cover of its own songs from what was computed for them.
    Checkpoint,
}

pub enum Cover {
    /// It makes none, and why.
    None(&'static str),
    /// From the recording itself.
    Recording,
    /// From the score of a recording. This gives the length of the cover for that of the score.
    Score(fn(f64) -> f64),
}

/// How it is offered in the list of models.
pub struct Card {
    pub about: &'static str,
    pub license: &'static str,
    pub commercial: &'static str,
    pub page: &'static str,
}

const NO_CARD: Card = Card {
    about: "",
    license: "",
    commercial: "unknown",
    page: "",
};
const ONE_LORA: Result<&[&str], &str> = Ok(&["lora"]);
const NEEDS_FLASH: &str = "remix_song, retake_song and replace_part need Flash";

impl Choice {
    const USUAL: Self = Self {
        field: "",
        usual: "",
        values: &[],
        resume: None,
        later: false,
        engine: false,
    };

    /// Its name on the command line.
    pub fn option(&self) -> String {
        self.field.replace('_', "-")
    }

    /// What a launch or a song says.
    pub fn of<'a>(&self, launch: &'a Value) -> &'a str {
        launch[self.field].as_str().unwrap_or(self.usual)
    }
}

pub static FLASH: Music = Music {
    id: "flash",
    name: "ACE Music V1 Flash",
    source: Source::Flash,
    profile: Profile::Flash,
    choices: &[],
    flag: None,
    alone: None,
    loras: Ok(&["lora", "dit_lora"]),
    without: &[Without::Drafter, Without::Resident, Without::Precision],
    language_model: true,
    holds_memory: true,
    skills: &[
        Skill::Plan,
        Skill::Remix,
        Skill::Retake,
        Skill::Encode,
        Skill::Reference,
    ],
    cover: |_| Cover::Score(hundredths),
    summary: None,
    told: |_, _| {
        (
            "Flash".into(),
            "songs up to 600 s, covers, remixes, retakes and replaced parts".into(),
        )
    },
    card: Card {
        about: "The default for a wide range of genres, detailed prompts and experimental sounds. It plays while it is made.",
        page: "https://huggingface.co/ACE-Music/ACE-Music-V1-Flash",
        // Its terms are those of the family in the catalogue of audio.cpp.
        ..NO_CARD
    },
};

pub static STEP15: Music = Music {
    id: STEP_MODEL,
    name: "ACE-Step 1.5",
    source: Source::Parts {
        of: |launch| {
            Ok(Addons {
                step: Step15::from_launch(launch)?,
                ..Default::default()
            })
        },
        check: |root, launch, profile| match Step15::from_launch(launch)? {
            Some(recipe) => recipe.check_in(root, profile),
            None => Ok(()),
        },
    },
    profile: Profile::Step15,
    choices: &[
        Choice {
            field: "step_lm",
            usual: DEFAULT_LM,
            values: &STEP_LMS,
            resume: Some("ACE-Step LM and DiT"),
            ..Choice::USUAL
        },
        Choice {
            field: "step_dit",
            usual: DEFAULT_DIT,
            values: &STEP_DITS,
            resume: Some("ACE-Step LM and DiT"),
            ..Choice::USUAL
        },
        Choice {
            field: "step_vae",
            usual: DEFAULT_VAE,
            values: &STEP_VAES,
            resume: Some("ACE-Step VAE"),
            later: true,
            ..Choice::USUAL
        },
    ],
    flag: None,
    alone: None,
    loras: ONE_LORA,
    without: &[Without::Resident],
    language_model: true,
    holds_memory: false,
    skills: &[Skill::NoThink, Skill::Words, Skill::Checkpoint],
    cover: |_| Cover::Recording,
    summary: Some(|report| {
        let text = |name: &str| report[name].as_str().unwrap_or_default();
        format!(
            "ACE-Step 1.5 · {} LM · {} DiT",
            text("step_lm"),
            text("step_dit")
        )
    }),
    told: |launch, _| {
        let text = |name: &str| launch[name].as_str().unwrap_or_default();
        (
            format!("ACE-Step 1.5 ({}, {})", text("step_dit"), text("step_lm")),
            format!("songs of 10 to 600 s and covers straight from a recording; {NEEDS_FLASH}"),
        )
    },
    card: Card {
        about: "For covers from a recording and new arrangements, and for songs.",
        license: "MIT",
        commercial: "yes",
        page: "https://huggingface.co/ACE-Music/Ace-Step1.5",
    },
};

pub static YUE2: Music = Music {
    id: "yue2",
    name: "YuE2",
    source: Source::Parts {
        of: |_| {
            Ok(Addons {
                yue2: true,
                ..Default::default()
            })
        },
        check: |root, _, _| check_yue2(root),
    },
    profile: Profile::Yue2,
    choices: &[],
    flag: Some("yue2"),
    alone: None,
    loras: ONE_LORA,
    without: &[],
    language_model: true,
    holds_memory: false,
    skills: &[],
    cover: |_| Cover::Score(|seconds| seconds.ceil().clamp(1.0, 360.0)),
    summary: Some(|_| "YuE2 · AR + NAR + VAE".into()),
    told: |_, _| {
        (
            "YuE2".into(),
            format!("songs up to 360 s and covers; {NEEDS_FLASH}"),
        )
    },
    card: Card {
        about: "Mandarin pop with melody and chords, melody alone or no score. On a graphics card it needs 8 GB.",
        license: "CC-BY-NC-4.0",
        commercial: "no",
        page: "https://huggingface.co/m-a-p/YuE2-3B",
    },
};

pub static STEP10: Music = Music {
    id: STEP10_MODEL,
    name: "ACE-Step 1.0",
    source: Source::Parts {
        of: |_| {
            Ok(Addons {
                step10: true,
                ..Default::default()
            })
        },
        check: |root, _, _| check_step10(root),
    },
    profile: Profile::Step10,
    choices: &[],
    flag: Some("step10"),
    alone: None,
    loras: ONE_LORA,
    without: &[],
    language_model: false,
    holds_memory: false,
    skills: &[],
    cover: |_| Cover::None("ACE-Step 1.0 does not support covers"),
    summary: Some(|_| "ACE-Step 1.0 · UMT5 + DiT + MusicDCAE".into()),
    told: |_, _| {
        (
            "ACE-Step 1.0".into(),
            format!("new songs of 10 to 240 s, no covers; {NEEDS_FLASH}"),
        )
    },
    card: Card {
        about: "Makes songs directly from tags and lyrics, without a music language model.",
        license: "Apache-2.0",
        commercial: "yes",
        page: "https://huggingface.co/ACE-Music/ACE-Step-v1-3.5B",
    },
};

pub static API: Music = Music {
    id: API_MODEL,
    name: "ACE Music API",
    source: Source::Online,
    // It loads nothing, so any environment will do (`runtime::Launch`).
    profile: Profile::Flash,
    choices: &[Choice {
        field: "api_model",
        usual: API_VERSIONS[0],
        values: &API_VERSIONS,
        // A song was ordered with its own version, and any key of the account can fetch it.
        ..Choice::USUAL
    }],
    flag: None,
    alone: Some("The ACE Music API loads no local model; use --model flash with these options"),
    loras: Err("The ACE Music API does not take local LoRA adapters"),
    without: &[],
    language_model: false,
    holds_memory: false,
    skills: &[],
    cover: |info| {
        if info["supports_score"] == true {
            Cover::Score(|seconds| seconds.ceil().clamp(30.0, 360.0))
        } else {
            Cover::None("Covers with the ACE Music API require its V1.1 Preview model")
        }
    },
    summary: Some(|report| {
        let version = report["api_model"].as_str().unwrap_or_default();
        format!("ACE Music API · {version} · songs are made online and billed to your key")
    }),
    told: |launch, _| {
        let (version, covers) = if launch["api_model"] == API_VERSIONS[1] {
            ("V1.1 Preview", " and covers")
        } else {
            ("V1", ", no covers")
        };
        (
            format!("ACE Music {version}"),
            format!("songs of 30 to 360 s{covers}; {NEEDS_FLASH}"),
        )
    },
    card: Card {
        about: "Songs made online by the ACE Music API and billed per song. It needs no graphics card.",
        ..NO_CARD
    },
};

pub static AUDIO_CPP: Music = Music {
    id: "audiocpp",
    name: "audio.cpp",
    source: Source::AudioCpp,
    profile: Profile::AudioCpp,
    choices: &[
        Choice {
            field: "audiocpp",
            resume: Some("audio.cpp model"),
            ..Choice::USUAL
        },
        Choice {
            field: "audiocpp_version",
            usual: audio_install::PIN,
            resume: Some("audio.cpp model"),
            engine: true,
            ..Choice::USUAL
        },
    ],
    flag: None,
    alone: Some("Use --model flash to override a saved audio.cpp backend with native options"),
    loras: Err("Select the recommended backend to use a LoRA"),
    without: &[],
    language_model: false,
    holds_memory: false,
    skills: &[],
    cover: |_| Cover::None("Switch to the recommended backend to use Cover"),
    summary: Some(|report| {
        format!(
            "audio.cpp · {} · {}",
            report["audiocpp"], report["audiocpp_version"]
        )
    }),
    told: |launch, info| {
        (
            launch["audiocpp"].as_str().unwrap_or_default().into(),
            match info["audio_kind"].as_str() {
                Some("tts") => "speech and no songs: use_model changes to one for songs".into(),
                Some("sfx") => "sounds and no songs: use_model changes to one for songs".into(),
                _ => format!("new songs, no covers; {NEEDS_FLASH}"),
            },
        )
    },
    card: NO_CARD,
};

/// In the order they are offered.
pub static ALL: [&Music; 6] = [&FLASH, &STEP15, &YUE2, &STEP10, &API, &AUDIO_CPP];

/// A name that this version does not know, as another one may have written it: nothing that only
/// some models can do is possible with it.
static UNKNOWN: Music = Music {
    id: "",
    name: "",
    source: Source::Flash,
    profile: Profile::Flash,
    choices: &[],
    flag: None,
    alone: None,
    loras: ONE_LORA,
    without: &[],
    language_model: false,
    holds_memory: false,
    skills: &[],
    cover: |_| Cover::Score(hundredths),
    summary: None,
    told: |_, _| (String::new(), String::new()),
    card: NO_CARD,
};

/// The length of a score is told in hundredths of a second.
fn hundredths(seconds: f64) -> f64 {
    (seconds * 100.0).round_ties_even() / 100.0
}

pub fn find(id: &str) -> Option<&'static Music> {
    ALL.into_iter().find(|model| model.id == id)
}

/// The model of a launch, of a song's options or of what the service reports. Where none is said
/// it is Flash.
pub fn of(value: &Value) -> &'static Music {
    match value["model"].as_str() {
        Some(id) => find(id).unwrap_or(&UNKNOWN),
        None => &FLASH,
    }
}

/// Every choice of every model.
pub fn choices() -> impl Iterator<Item = &'static Choice> {
    ALL.into_iter().flat_map(|model| model.choices)
}

/// The fields of the saved launch that say which model it is.
pub fn fields() -> impl Iterator<Item = &'static str> {
    std::iter::once("model").chain(choices().map(|choice| choice.field))
}

/// Whether the command line names a music model, by itself or by one of its choices.
pub fn named(given: impl Fn(&str) -> bool) -> bool {
    given("model") || given("commands") || choices().any(|choice| given(&choice.option()))
}

/// The model to start: the one that the options of the command line name, else the saved one.
pub fn asked(options: &Value, saved: &Value) -> &'static Music {
    let given = |name: &str| !options[name].is_null();
    if given("model") {
        return of(options);
    }
    let chosen = |model: &&Music| model.choices.iter().any(|one| given(&one.option()));
    if let Some(model) = ALL.into_iter().find(chosen) {
        return model;
    }
    let saved = of(saved);
    let gives_way = saved.alone.is_some() && (given("backend") || given("lm-backend"));
    if given("commands") || gives_way {
        return &FLASH;
    }
    saved
}

/// Whether two launches load the same.
pub fn same(one: &Value, other: &Value) -> bool {
    let model = of(one);
    model.id == of(other).id
        && model
            .choices
            .iter()
            .all(|choice| choice.of(one) == choice.of(other))
}

impl Music {
    pub fn online(&self) -> bool {
        matches!(self.source, Source::Online)
    }

    /// Whether it stays on the card after a song, if its parts do not take turns there.
    pub fn stays(&self, staged: bool) -> bool {
        match self.source {
            Source::Flash => true,
            Source::Parts { .. } => !staged,
            _ => false,
        }
    }

    pub fn can(&self, skill: Skill) -> bool {
        self.skills.contains(&skill)
    }

    /// Whether it runs on PyTorch, which leaves out older cards.
    pub fn needs_pytorch(&self) -> bool {
        matches!(self.source, Source::Flash | Source::Parts { .. })
    }

    pub fn does_without(&self, one: Without) -> bool {
        self.without.contains(&one)
    }

    /// What Setup has to bring for a launch of it, which is nothing for most.
    pub fn parts(&self, launch: &Value) -> Result<Addons> {
        match self.source {
            Source::Parts { of, .. } => of(launch),
            _ => Ok(Default::default()),
        }
    }

    /// What is started: the choices of the command line, else the saved ones, else the usual.
    pub fn launch(&self, options: &Value, saved: &Value) -> Value {
        // Another model of audio.cpp does not ask for the build of the saved one.
        let anew = options[self.id].is_string();
        let mut launch = json!({"model": self.id});
        for choice in self.choices {
            let kept = if choice.engine && anew {
                choice.usual
            } else {
                choice.of(saved)
            };
            launch[choice.field] = json!(options[choice.option()].as_str().unwrap_or(kept));
        }
        launch
    }

    /// What the model program is told to load.
    pub fn arguments(&self, launch: &Value) -> Vec<String> {
        let flag = self.flag.map(|name| format!("--{name}"));
        let mut arguments: Vec<String> = flag.into_iter().collect();
        for choice in self.choices.iter().filter(|choice| !choice.engine) {
            arguments.extend([format!("--{}", choice.option()), choice.of(launch).into()]);
        }
        arguments
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_launch_is_the_same_while_its_model_and_its_choices_are() {
        let step = json!({"model": "ace-step-1.5"});
        // What was not chosen is the usual one, and what other models have does not count.
        let said = json!({"model": "ace-step-1.5", "step_lm": "4B", "step_dit": "xl-sft",
            "step_vae": "official", "api_model": "acemusic1.1-preview", "loop_depth": 3});
        assert!(same(&step, &said));
        assert!(!same(
            &step,
            &json!({"model": "ace-step-1.5", "step_vae": "scragvae"})
        ));
        assert!(same(
            &json!({}),
            &json!({"model": "flash", "step_lm": "0.6B"})
        ));
        assert!(!same(&json!({}), &json!({"model": "yue2"})));
        let speech = json!({"model": "audiocpp", "audiocpp": "a", "audiocpp_version": "1"});
        assert!(!same(
            &speech,
            &json!({"model": "audiocpp", "audiocpp": "b", "audiocpp_version": "1"})
        ));
        assert!(!same(
            &speech,
            &json!({"model": "audiocpp", "audiocpp": "a", "audiocpp_version": "2"})
        ));
    }

    #[test]
    fn the_command_line_comes_before_what_was_saved() {
        let step = json!({"model": "ace-step-1.5", "step_lm": "0.6B", "step_dit": "turbo"});
        let id = |options: Value, saved: &Value| asked(&options, saved).id;
        assert_eq!(id(json!({}), &json!({})), "flash");
        assert_eq!(id(json!({}), &step), "ace-step-1.5");
        assert_eq!(id(json!({"backend": "pytorch"}), &step), "ace-step-1.5");
        assert_eq!(id(json!({"commands": "a"}), &step), "flash");
        assert_eq!(id(json!({"model": "yue2"}), &step), "yue2");
        assert_eq!(id(json!({"audiocpp": "a"}), &step), "audiocpp");
        assert_eq!(
            id(json!({"step-vae": "scragvae"}), &json!({})),
            "ace-step-1.5"
        );
        for alone in [
            json!({"model": "audiocpp", "audiocpp": "a"}),
            json!({"model": "acemusic-api"}),
        ] {
            assert_eq!(id(json!({}), &alone), alone["model"]);
            assert_eq!(id(json!({"lm-backend": "vllm"}), &alone), "flash");
        }

        let launch = STEP15.launch(&json!({"step-dit": "sft"}), &step);
        assert_eq!(
            launch,
            json!({"model": "ace-step-1.5", "step_lm": "0.6B",
            "step_dit": "sft", "step_vae": "official"})
        );
        assert_eq!(
            STEP15.arguments(&launch),
            [
                "--step-lm",
                "0.6B",
                "--step-dit",
                "sft",
                "--step-vae",
                "official"
            ]
        );
    }

    #[test]
    fn a_named_model_of_audio_cpp_runs_in_the_recommended_build() {
        let saved = json!({"model": "audiocpp", "audiocpp": "a", "audiocpp_version": "old"});
        let version = |options: Value| {
            let launch = AUDIO_CPP.launch(&options, &saved);
            launch["audiocpp_version"].as_str().unwrap().to_owned()
        };
        assert_eq!(version(json!({})), "old");
        assert_eq!(version(json!({"audiocpp": "b"})), audio_install::PIN);
        assert_eq!(
            version(json!({"audiocpp": "b", "audiocpp-version": "new"})),
            "new"
        );
        assert_eq!(AUDIO_CPP.arguments(&saved), ["--audiocpp", "a"]);
    }

    #[test]
    fn every_model_says_what_the_others_say() {
        for model in ALL {
            assert_eq!(of(&json!({"model": model.id})).id, model.id);
            assert!(!model.name.is_empty() && !(model.told)(&json!({}), &json!({})).1.is_empty());
            for choice in model.choices {
                assert!(choice.values.is_empty() || choice.values.contains(&choice.usual));
            }
            let parts = model.parts(&json!({"model": model.id})).unwrap();
            assert_eq!(parts.any(), matches!(model.source, Source::Parts { .. }));
            // Without one of these the model program would load Flash.
            assert!(model.id == "flash" || !model.arguments(&json!({})).is_empty());
        }
        // A song of a later version of this program can be heard, and not worked on.
        let later = of(&json!({"model": "flash-2"}));
        assert!(later.id != "flash" && !later.can(Skill::Retake) && !later.online());
    }
}
