// The music models as the page sees them, an entry each in MODELS, and the generation settings that
// follow from it. Code that serves every model asks the entry (`modelOf`) for what it needs to know,
// and not for the name of a model. What the service knows of the same models is in music.rs.
//
// A new model is an entry here. What it can do and is not said counts as no:
//   name       what it is called, by what is loaded or chosen of it. `label` alone is enough; `brief` is for
//              narrow places, `title` says what else was chosen, `full` also where it comes from and `short`
//              leaves that to the heading above. `path` is the way from words to sound
//   source     the heading it stands under in the list of models, where that is not ACE Music
//   picture    its picture there, where the settings have none
//   options    what a song can be asked for, each with its limits. A row of the settings in index.html names
//              its option in `data-has`; a new option is a row there and its name in the entries of the
//              models that have it
//   installed  what there is of it to use, by what the service found
//   kind       what a choice of it makes, where that is not music
//   sings      whether it sings, where that depends on what is loaded
//   cover      how it makes a cover: of a `score`, with the length for that of the score, or of the `recording`
//   remix, clips, spin   covers that are changed, another song's singer or sound, and Spin
//   inputs     its requests can be kept in a file
//   edition    the page carries its badge beside the name of the program
//   online     it runs elsewhere and every song costs money
//   whole      its songs cannot be continued or changed in part
//   packets    what it sends of a song can be played at once: there is no event of a decoder to wait for
//   fields     it says itself what a song can be asked for
//   apart      options of its songs that do not mean what they mean in the form
//   lora       what to search for, and whether a second one for the DiT fits
//   panel      its part of the settings; `show` fills it, `install` is the command it names and when that is done
//   recipe     what is saved of the settings for it. Only Flash has settings for the hardware instead
//   setup      what Setup is asked to add, `note` the line under the folders, `profile` how it makes a song

const seconds = (min, max, step = 1) => ({min, max, step});
// Whole songs take -1 for a length of the model's choice, as their own programs do.
const whole = (min, max) => ({duration: {...seconds(-1, max), auto: true}, seed: {}, max_duration: seconds(min, max)});
// The length of a cover for that of its score.
const hundredths = (length) => Math.round(length * 100) / 100;
const within = (min, max) => (length) => Math.min(max, Math.max(min, Math.ceil(length)));
const sound = ["sampler", "steps", "cfg_scale"];

// audio.cpp names its models by file. The few that read badly are written out.
const KOKORO = {"cpp-tts-kokoro_82m_q8_0": "Kokoro 82M · Q8_0", "cpp-tts-kokoro_82m_bf16": "Kokoro 82M · BF16"};
const FILES = {
  supertonic: "Supertonic 3", "moss-sfx": "MOSS SoundEffect v2", "flash-q4": "Flash · Q4", "flash-q8": "Flash · Q8", "flash-f16": "Flash · F16",
  ...KOKORO,
};
const fileName = (id) => FILES[id] || id.replace(/^cpp-(tts|sfx|music)-/, "").replaceAll("_", " ")
  .replace(/\b[a-z]/g, (letter) => letter.toUpperCase()).replace(/\bTts\b/g, "TTS");

const stepRecipe = ($) => ({
  step_lm: $("launch-step-lm").value,
  step_vae: $("launch-step-vae").value,
  step_dit: ($("launch-step-size").value === "4B" ? "xl-" : "") + $("launch-step-variant").value,
});

// In the order in which they are offered.
export const MODELS = {
  flash: {
    name: () => ({label: "Flash", path: "Flash LM → DiT → Decoder"}),
    options: {
      output: {}, duration: seconds(0.08, 600, 0.01), streaming: {on: true, always: true},
      plan: {}, bpm: {}, keyscale: {}, timesignature: {}, language: {},
      sampler: {}, steps: {}, cfg_scale: {}, redo: {},
      seed: {}, concurrency: {}, max_duration: seconds(0.08, 600, 0.01), score_batch: {}, sampling: {},
    },
    installed: (found) => found.flash ? [{}] : [],
    cover: () => ({score: true, length: hundredths}),
    remix: true, clips: true, spin: true, inputs: true, edition: true,
    lora: {search: () => "ACE-Music-V1-Flash LoRA", dit: (info) => info?.audio_backend !== "cpp"},
    panel: "launch-flash",
    setup: () => ({add: "flash"}),
  },
  yue2: {
    name: () => ({label: "YuE2", path: "YuE2 AR → NAR → VAE"}),
    options: {...whole(1, 360), yue2_cot: {}},
    installed: (found) => found.yue2 ? [{}] : [],
    cover: () => ({score: true, length: within(1, 360)}),
    whole: true, profile: "profile.whole",
    lora: {search: () => "YuE2 LoRA"},
    panel: "launch-native", install: {line: "native-install", done: (found) => found.yue2_ready},
    recipe: () => ({}),
    setup: () => ({add: "yue2"}),
    note: () => "YuE2 · yue2/ + yue2/vae/",
  },
  "ace-step-1.5": {
    name: ({step_lm, step_dit, step_vae}, t) => {
      const xl = step_dit?.startsWith("xl-"), variant = step_dit?.endsWith("sft") ? "SFT" : "Turbo";
      const brief = xl ? "ACE-Step 1.5 XL" : "ACE-Step 1.5", label = step_dit ? `${brief} · ${variant}` : brief;
      const vae = {official: `${t("settings.official")} VAE`, scragvae: "ScragVAE"}[step_vae];
      return {
        label, brief, title: [label, step_lm && `${step_lm} LM`, vae].filter(Boolean).join(" · "),
        path: `${step_lm ? `${step_lm} LM` : "LM"} → ${step_dit ? `${xl ? "4B" : "2B"} ${variant} DiT` : "DiT"} → ${step_vae === "scragvae" ? "ScragVAE" : "VAE"}`,
      };
    },
    options: {...whole(10, 600), streaming: {on: false}, bpm: {}, keyscale: {}, timesignature: {}, think: {}},
    installed: (found) => found.step15.map(([step_lm, step_dit, step_vae]) => ({step_lm, step_dit, step_vae})),
    cover: () => ({recording: true}),
    whole: true, packets: true, apart: sound, profile: "profile.whole",
    // XL adapters are published separately and cannot load on the smaller DiT.
    lora: {search: ({step_dit}) => step_dit?.startsWith("xl-") ? `acestep-1.5-${step_dit} LoRA` : "ACE-Step-v1.5 LoRA"},
    panel: "launch-step",
    show($, found) {
      const dit = found.step_dit || found.saved?.step_dit || "xl-sft";
      $("launch-step-lm").value = found.step_lm || found.saved?.step_lm || "4B";
      $("launch-step-vae").value = found.step_vae || found.saved?.step_vae || "official";
      $("launch-step-size").value = dit.startsWith("xl-") ? "4B" : "2B";
      $("launch-step-variant").value = dit.endsWith("turbo") ? "turbo" : "sft";
    },
    install: {
      line: "step-install",
      done: (found, {step_lm, step_dit, step_vae}) => step_lm === found.step_lm && step_dit === found.step_dit && step_vae === (found.step_vae || "official"),
      command: ({step_lm, step_dit, step_vae}) => `acemusic setup --model ace-step-1.5 --step-lm ${step_lm} --step-dit ${step_dit}${step_vae === "scragvae" ? " --step-vae scragvae" : ""}`,
    },
    recipe: stepRecipe,
    setup: stepRecipe,
    note: () => "ACE-Step 1.5 · step15/",
  },
  "ace-step-1.0": {
    name: () => ({label: "ACE-Step 1.0", path: "UMT5 → DiT → MusicDCAE + Vocoder"}),
    options: whole(10, 240),
    installed: (found) => found.step10 ? [{}] : [],
    cover: () => ({}),
    whole: true, apart: sound, profile: "profile.whole",
    lora: {search: () => "ACE-Step-v1 LoRA"},
    panel: "launch-step10", install: {line: "step10-install", done: (found) => found.step10_ready},
    recipe: () => ({}),
    setup: () => ({add: "step10"}),
    note: () => "ACE-Step 1.0 · step10/",
  },
  "acemusic-api": {
    name: ({api_model}) => {
      const short = api_model === "acemusic1.1-preview" ? "V1.1 Preview" : "V1";
      return {label: `${short} API`, short, path: "ACE Music API"};
    },
    source: "ACE Music API",
    picture: ({api_model}) => api_model === "acemusic1.1-preview" ? "/v1.1.webp" : "/v1.webp",
    // The service draws its own seed. A song waits its turn there, so what there is of it plays at once.
    options: {duration: whole(10, 360).duration, streaming: {on: true}},
    installed: (found) => (found.api?.models || []).map((api_model) => ({api_model})),
    cover: (info) => ({score: info.supports_score === true, length: within(30, 360)}),
    online: true, spin: true, whole: true, packets: true, apart: sound,
    recipe: () => ({}),
    setup: () => ({add: "flash"}),
    note: ($, t) => t("online.songs"),
  },
  // One of the models of audio.cpp. They say themselves what they take, and get their rows from `audioRows`.
  audiocpp: {
    name: ({audiocpp, family}) => {
      const id = audiocpp || "audio.cpp", label = fileName(id);
      return {label, full: `${label} · audio.cpp`, path: !KOKORO[id] && family || "audio.cpp"};
    },
    source: "audio.cpp",
    options(info) {
      const {duration, seed} = whole(1, info.duration_max || 600);
      return {
        seed,
        ...info.supports_duration && {duration: {...duration, first: info.duration_default}},
        ...info.streaming === true && {streaming: {on: false}},
      };
    },
    installed({audiocpp: catalog}, launch) {
      if (!catalog?.versions.length) return [];
      // Keep the user's explicit build when switching tasks. Without a pin,
      // a custom build needs one deliberate choice in Advanced settings first.
      const version = catalog.versions.includes("external") ? "external" :
        launch.audiocpp_version || launch.saved?.audiocpp_version || catalog.recommended;
      if (!catalog.versions.includes(version)) return [];
      return (catalog.supported?.[version] || Object.keys(catalog.models)).map((audiocpp) => ({audiocpp}));
    },
    kind: ({audiocpp}, found) => found.audiocpp.models[audiocpp],
    sings: (info) => Boolean(info.supports_lyrics),
    cover: () => ({}),
    whole: true, fields: true,
    recipe: ($) => ({audiocpp: $("audio-recipe").value, audiocpp_version: $("audio-build").value}),
    setup: () => null,
    note: ($) => `audio.cpp · ${$("audio-recipe").value}`,
  },
};
// A song or a service can be newer than this page.
const UNKNOWN = {options: {}, cover: () => ({score: true, length: hundredths}), lora: {search: () => undefined}};
const entries = new Map(Object.entries(MODELS));

/** The name of the model of a launch, a song or a report of the service. Flash goes without one. */
export const modelId = (info) => info?.model || "flash";
/** Its entry. */
export const modelOf = (info) => entries.get(modelId(info)) || UNKNOWN;

/** What it is called, in every length; null for a model the page does not know. */
export function modelName(info, t) {
  const name = modelOf(info).name?.(info, t);
  if (!name) return null;
  const {label, title = label} = name;
  return {brief: label, title, full: title, short: title, ...name};
}

/** What can be used, each with what is saved to choose it: complete models on this computer, and those that run
 * online. In particular, an installed language model of 1.5 is never paired with a DiT or VAE that would have to be downloaded. */
export function installedChoices(found, launch) {
  if (launch.model_source === "cli") return [];
  return Object.entries(MODELS).flatMap(([model, {installed}]) => installed(found, launch).map((choice) => ({model, ...choice})));
}

/** What a choice makes: music, speech or effects. */
export function kindOf(choice, found) {
  const {kind} = modelOf(choice);
  return kind ? kind(choice, found) : "music";
}

/** The options of the model that is loaded, by name, each with its limits. */
export function modelOptions(info) {
  const {options: known} = modelOf(info);
  if (typeof known === "function") return known(info);
  const options = {...known};
  // What the program it runs in cannot do is not offered.
  if (!options.streaming?.always && info?.streaming !== true) delete options.streaming;
  if (info?.audio_backend === "pytorch") delete options.cfg_scale;
  if (options.steps && info?.hissyfilter) options.hissyfilter = {};
  if (options.steps && info?.frame_filter) options.frame_filter = {};
  return options;
}

// Where an option of an audio.cpp model stands and what it is called. Those that say what is
// spoken or heard are part of the form; one that is not known here goes with the advanced ones.
const AUDIO = {
  voice_id: ["form", "task.voice"], instruct: ["form", "create.tone"], speed: ["form", "task.speed"],
  language: ["form", "meta.language"], negative_prompt: ["form", "task.negative"],
  generate_score: ["result", "task.score"], enable_thinking: ["plan", "task.thinking"],
  num_inference_steps: ["sound", "task.steps"], num_steps: ["sound", "task.steps"],
  guidance_scale: ["sound", "compose.cfg"], sampler_mode: ["sound", "compose.sampler"],
  temperature: ["more", "sampling.temperature"], top_k: ["more", "sampling.top_k"], loop_depth: ["more", "settings.loop_depth"],
  stream_chunk_policy: ["more", "task.window"], stream_frames_per_event: ["more", "task.frames"],
};

// Where the tone is made of words that only the model knows, they are chosen: a list for each group
// of them, by its name, and what a word is called here.
const WORDS = {
  voice: "task.voice", female: "spin.voice.female", male: "spin.voice.male",
  age: "task.age", child: "task.age.child", teenager: "task.age.teenager", "young adult": "task.age.young",
  "middle-aged": "task.age.middle", elderly: "task.age.elderly",
  pitch: "spin.pitch", "very low pitch": "spin.pitch.0", "low pitch": "spin.pitch.1", "moderate pitch": "spin.pitch.2",
  "high pitch": "spin.pitch.3", "very high pitch": "spin.pitch.4",
  delivery: "create.tone", whisper: "task.whisper", accent: "task.accent",
};
const ACCENTS = {
  "american accent": "en-US", "british accent": "en-GB", "australian accent": "en-AU", "canadian accent": "en-CA", "indian accent": "en-IN",
  "chinese accent": "zh", "japanese accent": "ja", "korean accent": "ko", "portuguese accent": "pt", "russian accent": "ru",
};
/** What a word of a model is called; the dialects of Chinese keep their own names. */
export function wordName(word, t, language) {
  if (WORDS[word]) return t(WORDS[word]);
  return ACCENTS[word] ? new Intl.DisplayNames(language, {type: "language"}).of(ACCENTS[word]) : word;
}

/** The rows for the fields a model of audio.cpp offers. */
export function audioRows(fields) {
  return Object.entries(fields || {}).flatMap(([key, spec]) => {
    const [group, label] = AUDIO[key] || ["more", ""];
    if (spec.words) return Object.entries(spec.words).map(([name, values]) => ({key, spec: {type: "word", values}, group, label: WORDS[name], name}));
    return {key, spec, group, label, name: key.replaceAll("_", " ")};
  });
}

/** Whether a field holds something else than the model starts with. */
export function changed(field, first) {
  if (field.type === "radio") return field.checked && !field.defaultChecked;
  if (field.type === "checkbox") return field.checked !== Boolean(first);
  return field.value.trim() !== String(first ?? "");
}
