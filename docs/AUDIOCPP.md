# Optional audio.cpp backend

The recommended automatic backend stays selected until you change it. Use [audio.cpp](https://github.com/0xShug0/audio.cpp) for local text-to-audio models. The composer groups installed models by task. Choose a model and confirm the restart when the service is idle. Only one model runs at a time.

| Task | Example | Composer |
| --- | --- | --- |
| Music | Flash Q4 | Description, lyrics if supported, sampling and streaming controls |
| Text to speech | Supertonic 3 | Text, voice, speed and steps |
| Sound effects | MOSS-SoundEffect v2 | Sound description, exclusions, steps, guidance and length |

The app keeps drafts separate by task. The library and export formats are shared. The adapter converts audio to 48 kHz stereo. For covers, LoRA, editable scores and retakes, switch back to the appropriate native model. Transcription and voice cloning need different inputs and are outside this adapter. [Stem separation](#stem-separation) runs beside the selected model.

## Desktop setup

Setup offers Metal on Apple silicon and a portable CPU engine on Windows and Linux. Install a separate compatible build for CUDA. The app checks the engine against the SHA-256 in its distribution. The engine and model weights have separate licenses. [Model packages and licenses](catalog/models.md)

Follow the [model guide](MODELS.md#install-and-switch) to install a model from its card. Setup shows the combined size when known. For other repositories it checks the files when you start the download. If a lookup fails, check access to Hugging Face and click **Retry**. The source build below is optional.

## Install from the project checkout

Use Python 3.11 or newer, Git, CMake 3.20 or newer, Ninja and a C++ toolchain for your GPU. Point `--models` at the folder in Settings. For NVIDIA, change `metal` to `cuda` and install the CUDA development tools. Each `--add` is optional. Review the model licenses and [download sizes](../src/tools/audiocpp/catalog.json) first.

~~~sh
python3 src/tools/audiocpp/install.py --backend metal --models "$HOME/Downloads/ace_music_weights" --add flash-q4 --add supertonic --add moss-sfx
~~~

The installer compiles the [pinned revision](https://github.com/0xShug0/audio.cpp/commit/d6a633d1fdc0c5f88f9df385750b305dadf95528), checks model SHA-256 hashes and preserves existing recipes. Flash also has `flash-q8` and `flash-f16`. The bundled Supertonic recipe uses CPU. An opt-in [Flash patch](../src/tools/audiocpp/natural-duration.patch) lets the model plan and end a full song when you leave duration blank. Builds without this capability require an explicit Flash duration. Other families have their own defaults.

## Update or roll back

Set `COMMIT` to a trusted full 40-character upstream Git commit. Building a revision runs third-party code. The app never fetches an update to this engine automatically.

~~~sh
python3 src/tools/audiocpp/install.py --backend metal --revision "$COMMIT"
~~~

Builds live side by side in `~/.local/share/acemusic/audiocpp/<first 12 characters>`. In Settings, expand **Advanced → Inference backend**, choose **audio.cpp**, then expand **audio.cpp version**. Select the build and model, save and restart. To roll back, select `d6a633d1fdc0`. Use `--build-id` for a second configuration of a revision. A custom build must support the model, its device, `/v1/models?include_params=true` and the requested task endpoint. Missing capabilities can limit available controls.

## Add a compatible model

Create `MODELS/audio.cpp/<id>.json`. Use 1–64 ASCII letters, digits, hyphens or underscores for the ID. Paths are relative to the recipe directory or absolute. The local file may point to a GGUF or a model folder. Use `--families` at build time for a custom comma-separated list of upstream family IDs.

~~~json
{
  "family": "moss_soundeffect",
  "kind": "sfx",
  "backend": "metal",
  "path": "moss-soundeffect-v2-q8_0.gguf"
}
~~~

Use `kind` of `music`, `tts`, `sfx`, `sep` ([stem separation](#stem-separation)), or `midi`, `svc` or `svs` ([Studio tools](#studio-tools)) and `mode` of `offline` (default) or `streaming`. For a family supporting several tasks, create one recipe per task. Only text-input models compatible with the server request format work. The UI exposes a validated subset of the model's parameters. A new family may need its own input mapping.

## Stem separation

A separation model splits a library song, generated or uploaded, into stems. It never replaces the generation model: for each song the service starts a private audio.cpp server with the separation recipe, sends it the song at the model's input rate, and stops it when the stems are back. The stems are stored with the song as 48 kHz stereo Opus at about 200 kbit/s; a download converts a stem to the song's download format. Open them in the page's [Studio](APP.md#the-studio), or use `acemusic separate SONG -o DIR`.

| `--add` | Family | Stems | Download | License |
| --- | --- | --- | --- | --- |
| `htdemucs` | `htdemucs` | drums, bass, other, vocals | 62 MB | MIT |
| `htdemucs-6s` | `htdemucs_6stems` | the four above, guitar, piano | 42 MB | MIT |
| `bs-roformer-sw` | `bs_roformer` | bass, drums, other, vocals, guitar, piano | 188 MB | Unclear: not stated by the checkpoint's publisher |
| `bs-roformer` | `bs_roformer` | vocals and the accompaniment | 173 MB | Apache-2.0 as listed by the GGUF repository; source undocumented |
| `mel-roformer` | `mel_band_roformer` | as the checkpoint defines | 252 MB | MIT |
| `dbs` | `dbs` | music, effects, speech (for film and video soundtracks) | 19 MB | Apache-2.0 |

The page and the command show each license where the model is chosen. Measured on an Apple M5 Max (48 GB, Metal, pinned build, Q8 weights) with a 172 s song: HTDemucs took 7.8 s with a peak memory of 2.0 GB; BS-RoFormer-SW took 34.7 s and 4.0 GB. A 240 s song took 10.9 s and 51.4 s. Only these two were run; the others are listed from their packages.

A separation recipe has `kind` `sep` and an optional `sample_rate`, the rate the model reads (default 44100). Any audio.cpp family with the `sep` task works this way, including later ones: create its recipe and it appears in the Studio's model list. An optional `license` string is shown beside the model; without one the app shows the family's license when it knows it. A separation recipe is never offered as the generation model.

Stems that would peak above full scale are all stored at the same lower level, recorded as `scale`; multiplied by `1 / scale`, they add up to the song again. On the 172 s song the sum of the stems matched the mix at 31.2 dB SNR (HTDemucs) and 31.5 dB (BS-RoFormer-SW) before encoding, the models' own residual. Stored as Opus, the four HTDemucs stems add up to the mix at 22.4 dB SNR: Opus keeps what is heard, not the exact waveform.

## Studio tools

The Studio runs three more kinds of audio.cpp model on a song's tracks. Like separation, each runs in a private audio.cpp server for one task and never replaces the generation model, and only one such model runs at a time.

| `--add` | Family | Kind | Download | License |
| --- | --- | --- | --- | --- |
| `rosvot` | `rosvot` | `midi`: the notes a voice sings | 456 MB | Apache-2.0 (checkpoints), MIT (code) |
| `muscriptor` | `muscriptor` | `midi`: instruments and drums | 412 MB | CC-BY-NC-4.0 (non-commercial) |
| `dettato` | `dettato` | `midi`: instruments and drums | 75 MB | Apache-2.0 |
| `sheetsage2-cpp` | `sheetsage2` | `midi`: melody and chords | 2708 MB | CC-BY-NC-4.0 (non-commercial) |
| `soulx-svc` | `soulx_singer` | `svc`: voice conversion | 1594 MB | Apache-2.0 |
| `seed-vc` | `seed_vc` | `svc`: voice conversion | 3121 MB | GPL-3.0 |
| `soulx-svs` | `soulx_singer` | `svs`: singing synthesis | 1174 MB | Apache-2.0 |

A recipe has `kind` `midi`, `svc` or `svs`, an optional `sample_rate` and an optional `license`; any family with that task appears in the Studio's lists. The [App guide](APP.md#the-studio) describes how they are used. The license applies to what the model makes. Singing synthesis reads the notes with ROSVOT, so it needs both models, and it reads Mandarin lyrics with the Python package pypinyin. The desktop app adds pypinyin to its environments when it downloads `soulx-svs`, or at the first singing task; in a checkout, install `acemusic[singing]`.

- **Transcription** writes a MIDI file per track. ROSVOT reads at most about 160 s at once, so longer tracks are cut into pieces of up to 150 s at quiet moments and joined.
- **Voice conversion** takes the loudest 30 s of the reference voice. Seed-VC keeps the timing only within about 25 s, so it works in 25 s windows that overlap by 10 ms and skips silent ones; SoulX-Singer converts the whole track in one pass. The result is brought to the level of the original vocal.
- **Singing synthesis** reads the vocal's notes and word positions with ROSVOT, spreads the new lyrics over them phrase by phrase, and sings them with SoulX-Singer in the voice of one 6 to 16 s phrase of the reference. Lyrics are Mandarin plus vocables such as oh, yeah or la.

Measured on an Apple M5 Max (48 GB, Metal, build `d6a633d1fdc0`) with the 172 s song, one model at a time:

| Task | Model | Track | Time | Peak memory |
| --- | --- | --- | --- | --- |
| Transcription | ROSVOT | vocals | 38.8 s | 1.7 GB |
| Transcription | MuScriptor small | other | 12.7 s | 1.1 GB |
| Transcription | dettato | drums | 17.6 s | 4.1 GB |
| Transcription | dettato | the whole song | 17.9 s | 4.2 GB |
| Voice conversion | SoulX-Singer | vocals | 171.5 s | 2.6 GB on a 60 s clip |
| Voice conversion | Seed-VC | vocals | 437 s | not measured |
| Singing synthesis | ROSVOT and SoulX-Singer | vocals | 163 to 169 s | not measured |

Times through the service include loading the model. `sheetsage2-cpp` and the larger MuScriptor packages were not run.

## CLI and API

~~~sh
acemusic serve --models "$HOME/Downloads/ace_music_weights" --audiocpp flash-q4
~~~

`--audiocpp-version ID` selects a build. A launch flag locks the model picker for that service. For a trusted external build, set `ACEMUSIC_AUDIOCPP_SERVER` to its absolute executable path. It takes precedence over the installed versions. Query `GET /api/info` for `audio_kind`, `audiocpp_fields` and capabilities. For a service running `moss-sfx`, send this to `POST /api/sessions`.

~~~json
{"caption":"Rain on a wooden roof","audiocpp_options":{"num_steps":100,"negative_prompt":"voices"}}
~~~

The service owns a private child process. Streaming recipes use the event endpoint even when live playback is off. Pausing discards the child process. Resuming replays the seed and checks the previous samples before appending. If a build or model produces different audio, start a new generation.
