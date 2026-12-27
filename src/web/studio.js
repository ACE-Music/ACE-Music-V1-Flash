// Studio: the stems of one library song on a shared timeline, and a piano roll for their notes.
// Separation, transcription and new voices run in the service (audio.cpp); this page mixes,
// edits notes, plays them with instruments that suit each track, and exports.
import {inspectABC} from "/score.js";
import {t, serverText} from "/i18n.js";
import {PianoRoll} from "/studio-roll.js";
import {NotePlayer, audition, instrumentFor, voice} from "/studio-synth.js";

const $ = (id) => document.getElementById(id);
const BUCKETS = 2400;   // waveform resolution shared by every row
const COLORS = {vocals:"#f472b6", drums:"#fbbf24", bass:"#34d399", other:"#60a5fa", guitar:"#fb923c",
  piano:"#a78bfa", instrumental:"#38bdf8", dialog:"#f472b6", music:"#60a5fa", effects:"#fbbf24"};
const color = (name, index) => COLORS[name] || ["#22d3ee","#e879f9","#facc15","#4ade80"][index % 4];
// A track made from another keeps its family's look in a neighbouring hue.
const DERIVED = {svc: ["#e879f9", "#c084fc"], svs: ["#fb7185", "#f0abfc"]};

/** A track's name as people read it: "vocals-soulx-singer" becomes "Vocals soulx singer". */
export const trackLabel = (name) => String(name || "").replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase());

// Line icons for each kind of track, drawn in the track's color.
const ICONS = {
  voice: '<path d="M8 2.5a2.2 2.2 0 0 1 2.2 2.2v3a2.2 2.2 0 0 1-4.4 0v-3A2.2 2.2 0 0 1 8 2.5z"/><path d="M4.2 7.4a3.8 3.8 0 0 0 7.6 0M8 11.2v2.3"/>',
  drums: '<ellipse cx="8" cy="6" rx="5" ry="2"/><path d="M3 6v4.2c0 1.1 2.2 2 5 2s5-.9 5-2V6M5 2.5l2 3M11 2.5l-2 3"/>',
  bass: '<path d="M12.8 2.6 9.3 6.1M10.8 1.8l2.9 2.9"/><path d="M9.3 6.1 6 9.4a2.6 2.6 0 1 1-1.9-.5L7.6 5.4"/><circle cx="4.6" cy="11.3" r=".6"/>',
  guitar: '<path d="M13 2.5 9 6.5"/><path d="M9 6.5c-1.6-.6-3.3.3-3.7 1.8-.9-.1-1.9.4-2.3 1.4-.7 1.8 1.6 4.1 3.4 3.4 1-.4 1.5-1.4 1.4-2.3 1.5-.4 2.4-2.1 1.8-3.7z"/><path d="M6.2 9.8l.8.8"/>',
  piano: '<rect x="2.5" y="3.5" width="11" height="9" rx="1.5"/><path d="M5.7 3.5v5M8 3.5v9M10.3 3.5v5"/>',
  keys: '<rect x="2.5" y="3.5" width="11" height="9" rx="1.5"/><path d="M5.7 3.5v5M8 3.5v9M10.3 3.5v5"/>',
  pad: '<path d="M2 8c1.2-3 2.4-3 3.6 0s2.4 3 3.6 0 2.4-3 3.6 0"/>',
  original: '<circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="1.4"/>',
};

// ---- Pure helpers (tested in src/tests/web/studio.test.cjs) ----

/** Min/max pairs of a mono or stereo recording for `buckets` columns. */
export function peaks(channels, buckets = BUCKETS) {
  const length = channels[0]?.length || 0;
  const out = new Float32Array(buckets * 2);
  if (!length) return out;
  const step = length / buckets;
  for (let b = 0; b < buckets; b++) {
    const from = Math.floor(b * step), to = Math.max(from + 1, Math.floor((b + 1) * step));
    let low = 0, high = 0;
    for (const data of channels) for (let i = from; i < to && i < length; i++) {
      const v = data[i];
      if (v < low) low = v; else if (v > high) high = v;
    }
    out[2 * b] = low; out[2 * b + 1] = high;
  }
  return out;
}

/**
 * The gain of every stem. Solo wins over everything; mute silences a stem; with
 * "stems" chosen and some stems selected, only the selected ones play.
 */
export function stemGains(tracks, source) {
  const soloed = tracks.some((track) => track.solo);
  const selected = tracks.some((track) => track.selected);
  return tracks.map((track) => {
    if (track.mute) return 0;
    if (soloed) return track.solo ? track.volume : 0;
    if (source === "stems" && selected && !track.selected) return 0;
    return track.volume;
  });
}

/** The mix as the editor takes it: what is not heard because other tracks are chosen is muted there. */
export function stemMix(tracks) {
  const soloed = tracks.some((track) => track.solo), selected = tracks.some((track) => track.selected);
  return tracks.map(({name, volume, mute, solo, selected: chosen}) => ({name, volume, mute: Boolean(mute || !soloed && selected && !chosen), solo: Boolean(solo)}));
}

/** How a save keeps what is heard. MIDI notes cannot go through the stem mix. */
export function saveChoice(tracks, gains) {
  const heard = [];
  tracks.forEach((track, index) => {
    const volume = Math.min(2, Number(gains[index]) || 0);
    if (volume > 0) heard.push({name: track.name, volume, midi: track.mode === "midi" && track.notes?.length > 0});
  });
  if (!heard.length) return {kind: "empty"};
  if (heard.some((track) => track.midi)) return {kind: "rendered"};
  return {kind: "stems", tracks: heard.map(({name, volume}) => ({name, volume}))};
}

/** A 16-bit PCM WAV file of planar float channels. */
export function encodeWav(channels, rate) {
  const count = channels.length, length = channels[0].length;
  const view = new DataView(new ArrayBuffer(44 + length * count * 2));
  const text = (at, value) => [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF"); view.setUint32(4, 36 + length * count * 2, true); text(8, "WAVE");
  text(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, count, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * count * 2, true); view.setUint16(32, count * 2, true);
  view.setUint16(34, 16, true); text(36, "data"); view.setUint32(40, length * count * 2, true);
  let at = 44;
  for (let i = 0; i < length; i++) for (let c = 0; c < count; c++) {
    const v = Math.max(-1, Math.min(1, channels[c][i]));
    view.setInt16(at, v < 0 ? v * 32768 : v * 32767, true);
    at += 2;
  }
  return new Uint8Array(view.buffer);
}

/** The written notes of a score: chord symbols would otherwise sound as accompaniment. */
export const withoutChords = (abc) => String(abc || "").replace(/"[^"\n]*"/g, "");

/** Notes of an ABC score in seconds, for the piano roll: {time, length, pitch}. */
export function rollNotes(abc) {
  const model = abc ? inspectABC(withoutChords(abc), true) : null;
  if (!model) return [];
  return model.notes.filter((note) => Number.isFinite(note.pitch))
    .map((note) => ({time: note.time, length: note.length, pitch: note.pitch}));
}

/** A stem's notes: SheetSage2's timed notes when it wrote them, else the score's. */
export function stemNotes(result) {
  if (Array.isArray(result?.notes) && result.notes.length) {
    return result.notes.map(([start, end, pitch]) => ({time: start, length: end - start, pitch}));
  }
  return rollNotes(result?.abc);
}

/** Notes an audio.cpp transcription wrote, every part on one roll: {time, length, pitch, velocity, part}. */
export function partNotes(result) {
  return (result?.parts || []).flatMap((part, index) => (part.notes || [])
    .map(([start, end, pitch, velocity]) => ({time: start, length: end - start, pitch, velocity: velocity ?? 100, part: index})));
}

/** The parts to save after editing: each part's notes as [start, end, pitch, velocity]. */
export function editedParts(notes, count) {
  const parts = Array.from({length: Math.max(1, count)}, () => ({notes: []}));
  for (const note of notes) {
    const part = parts[Math.min(parts.length - 1, note.part || 0)];
    part.notes.push([+note.time.toFixed(4), +(note.time + note.length).toFixed(4), note.pitch, note.velocity ?? 100]);
  }
  for (const part of parts) part.notes.sort((a, b) => a[0] - b[0] || a[2] - b[2]);
  return parts;
}

// The transcription model each kind of track starts with; the first installed one wins.
// "sheetsage2" is the SheetSage2 score set up in Settings, the others are audio.cpp families.
export const DEFAULT_TRANSCRIBERS = {
  vocals: ["rosvot", "muscriptor", "dettato"],
  drums: ["dettato", "muscriptor"],
  mix: ["sheetsage2", "dettato", "muscriptor"],
  other: ["muscriptor", "dettato", "sheetsage2"],
};

/** Whether a track is a voice: a vocal stem, or a voice made from one. */
export function isVocal(track) {
  return /^(vocal|singing|lead)/.test(track.derived?.from || track.name);
}

/** Lyrics lines as the words to sing: one line each, in time order. */
export function lyricsText(lines) {
  return (lines || []).map((line) => line.text.trim()).filter(Boolean).join("\n");
}

/** The index of the line sung at `at` seconds, or the last one begun, or -1. */
export function currentLine(lines, at) {
  let found = -1;
  for (let i = 0; i < (lines || []).length && lines[i].start <= at; i++) found = i;
  return found;
}

/**
 * What a running task's progress shows: percent (null while the step cannot count its
 * chunks), the step and its chunks, seconds elapsed, and seconds left once enough work
 * is timed to estimate it.
 */
export function progressView(progress) {
  if (!progress) return null;
  const fraction = typeof progress.fraction === "number" ? Math.min(1, Math.max(0, progress.fraction)) : null;
  const elapsed = Math.max(0, (progress.updated || 0) - (progress.started || 0));
  // An estimate needs some measured work: two chunks, a later piece, or a later step.
  const measured = (progress.done || 0) >= 2 || (progress.piece || 1) >= 2 || (progress.step_index || 0) > 0;
  // It is made from chunks of the audio counted in this step, never from a model's phases
  // nor before the step has counted anything, and only while the count moves: it is taken
  // at the last count and runs down from there, so it never grows while the page waits. A
  // count that has not moved for twice its usual time, or 10 s, shows the time elapsed
  // instead. A service without `advanced` counts as just moved.
  const advanced = typeof progress.advanced === "number" ? progress.advanced : progress.updated || 0;
  const since = Math.max(0, (progress.updated || 0) - advanced);
  const atCount = Math.max(0, advanced - (progress.started || 0));
  const perChunk = progress.done ? Math.max(0, advanced - (progress.step_started || progress.started || 0)) / progress.done : 0;
  const moving = since <= Math.max(10, 2 * perChunk);
  // `unit` is null while the current step has counted nothing yet; an older service sends none.
  const chunks = progress.unit === "chunk" || progress.unit === undefined;
  const left = fraction !== null && fraction >= 0.03 && fraction < 1 && measured && chunks && moving
    ? Math.max(0, atCount * (1 - fraction) / fraction - since)
    : null;
  return {
    percent: fraction === null ? null : Math.round(fraction * 100),
    step: progress.step || null,
    index: (progress.step_index || 0) + 1,
    count: (progress.steps || []).length,
    chunks: progress.total ? `${progress.done || 0}/${progress.total}` : "",
    pieces: progress.pieces ? `${progress.piece}/${progress.pieces}` : "",
    elapsed,
    left,
  };
}

/** "1:05" for seconds. */
export function clock(seconds) {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/**
 * Why a Studio tool cannot run, or null when one of its models can: "download" when no
 * model of that kind is installed, "engine" when no audio.cpp engine is installed, and
 * "build" when the installed engines do not include any of its models.
 */
export function readiness(models, engine) {
  const list = Object.values(models || {});
  if (!list.length) return "download";
  if (list.some((model) => model.available)) return null;
  if (engine === false || list.every((model) => model.reason === "engine")) return "engine";
  return "build";
}

/** The words for a reason from readiness(), for a tool kind ("sep", "midi", "svc", "svs", "asr"). */
export function readinessKey(reason, kind) {
  if (reason === "engine") return "studio.need_engine";
  if (reason === "build") return "studio.need_build";
  return kind === "sep" ? "studio.no_models" : `studio.no_${kind}`;
}

/**
 * "failed" or "cancelled" while the song's last separation ended that way and nothing has
 * happened since; null once a track task has ended after it, so that task's own message
 * is not covered by an old one.
 */
export function endedSeparation(state) {
  const attempt = state.last_attempt || state;
  if (attempt.status !== "failed" && attempt.status !== "cancelled") return null;
  const later = state.job?.finished && attempt.finished && state.job.finished > attempt.finished;
  return later ? null : attempt.status;
}

/** The short reason under a tool in a track's menu; the page says the rest once. */
export const MENU_REASONS = {engine: "studio.engine_missing", build: "studio.engine_wrong", download: "studio.not_downloaded"};

/** A model in a picker: its ID, and why it cannot run when it cannot. */
export function modelLabel(id, model, seconds = 0) {
  if (!model.available) return `${id} · ${t(model.reason === "build" ? "studio.wrong_build" : "studio.no_engine")}`;
  if (!model.slow) return id;
  // The service gives the measured pace where it knows it; a few seconds load the model.
  if (model.pace && seconds) {
    return `${id} · ${t("studio.slow_about", {minutes: Math.max(1, Math.round((5 + seconds * model.pace) / 60))})}`;
  }
  return `${id} · ${t("studio.slow")}`;
}

/** Separation models to preselect, in order: four stems quickly, then the best vocal split. */
export const DEFAULT_SEPARATORS = ["htdemucs", "bs-roformer"];

/** The separation model a song opens with when none was used on it yet. */
export function defaultSeparator(models) {
  const usable = Object.entries(models || {}).filter(([, model]) => model.available);
  for (const id of DEFAULT_SEPARATORS) if (usable.some(([key]) => key === id)) return id;
  for (const family of ["htdemucs", "bs_roformer", "mel_roformer"]) {
    const found = usable.find(([, model]) => model.family === family);
    if (found) return found[0];
  }
  return (usable.find(([, model]) => !model.slow) || usable[0] || [""])[0];
}

/** The transcriber to preselect for a track: by its kind, among the models offered. */
export function defaultTranscriber(track, offered) {
  const kind = /^vocal|^singing|^lead/.test(track) ? "vocals" : track === "drums" ? "drums" : track === "mix" ? "mix" : "other";
  for (const family of DEFAULT_TRANSCRIBERS[kind]) {
    const found = offered.find((model) => model.family === family && model.available);
    if (found) return found.id;
  }
  return offered.find((model) => model.available)?.id || "";
}

/**
 * A single-track Standard MIDI File of notes in seconds (120 BPM, 960 ticks a second).
 * A drum part plays on channel 10, as General MIDI expects.
 */
export function writeMidi(notes, {drums = false, drumParts = null} = {}) {
  const events = [];
  for (const note of notes) {
    const channel = drums || drumParts?.has(note.part || 0) ? 9 : 0;
    const on = Math.round(note.time * 960), off = Math.max(on + 1, Math.round((note.time + note.length) * 960));
    events.push([on, 1, note.pitch, note.velocity ?? 96, channel], [off, 0, note.pitch, 0, channel]);
  }
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const track = [0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20];   // 500000 µs per quarter note
  const length = (value) => {
    const bytes = [value & 0x7f];
    while ((value >>= 7)) bytes.unshift((value & 0x7f) | 0x80);
    return bytes;
  };
  let last = 0;
  for (const [tick, on, pitch, velocity, channel] of events) {
    track.push(...length(tick - last), (on ? 0x90 : 0x80) | channel, pitch, velocity);
    last = tick;
  }
  track.push(0x00, 0xff, 0x2f, 0x00);
  const word = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  return Uint8Array.from([0x4d, 0x54, 0x68, 0x64, ...word(6), 0, 0, 0, 1, 0x01, 0xe0,
    0x4d, 0x54, 0x72, 0x6b, ...word(track.length), ...track]);
}

/** Section spans from start markers: [{label, start, end}]. */
export function sectionSpans(sections, duration) {
  const list = (sections || []).filter((s) => s.start < duration).sort((a, b) => a.start - b.start);
  return list.map((s, i) => ({label: s.label, start: s.start, end: i + 1 < list.length ? list[i + 1].start : duration}));
}

/** The file name a download gets: the song title and the part, without characters file systems refuse. */
export function fileName(title, part, extension) {
  const clean = (value) => String(value || "").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return `${clean(title) || "acemusic"} - ${clean(part)}.${extension}`;
}

/** Snap choices for the roll: beat fractions when the song's tempo is known, else seconds. */
export function snapChoices(bpm) {
  if (bpm > 0) {
    const beat = 60 / bpm;
    return [[0, "off"], [beat / 4, "1/16"], [beat / 2, "1/8"], [beat, "1/4"], [beat * 4, "1/1"]];
  }
  return [[0, "off"], [0.05, "0.05 s"], [0.1, "0.1 s"], [0.25, "0.25 s"], [0.5, "0.5 s"]];
}

// ---- Page ----

// Text that follows the page's language: switching language retranslates [data-i18n].
function translate(node, key) {
  node.dataset.i18n = key;
  node.textContent = t(key);
}

function download(name, bytes, type) {
  const url = URL.createObjectURL(new Blob([bytes], {type}));
  const link = Object.assign(document.createElement("a"), {href: url, download: name});
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function time(seconds) {
  const s = Math.max(0, seconds || 0);
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}

function preciseTime(seconds) {
  const s = Math.max(0, seconds || 0);
  return `${time(s)}.${Math.floor((s % 1) * 10)}`;
}

async function request(path, options) {
  const response = await fetch(path, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(serverText(body.error || response.statusText));
  return body;
}

const element = (tag, props = {}, children = []) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

const icon = (kind) => {
  const span = element("span", {className: "stem-icon"});
  span.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true">${ICONS[kind] || ICONS.keys}</svg>`;
  return span;
};

export class Studio {
  /** `edit(song, mix)` takes the stems as they are heard to the editor. */
  constructor({onOpen, onClose, problem, edit} = {}) {
    this.edit = edit; this.onOpen = onOpen; this.onClose = onClose; this.problem = problem;
    this.tracks = []; this.source = "original"; this.offset = 0; this.playing = false;
    this.detail = null;
    this.roll = new PianoRoll($("studio-roll"), {
      onChange: () => this.notesChanged(),
      onSeek: (at) => this.seek(at),
      onAudition: (pitch) => this.audition(pitch),
      position: () => this.position(),
      duration: () => this.duration || 0,
    });
    this.bind();
  }

  bind() {
    $("studio-close").onclick = () => this.close();
    $("studio-separate").onclick = () => this.separate();
    $("studio-cancel").onclick = () => {
      // The task stops within a second or two; the next refresh shows "Cancelled".
      $("studio-cancel").disabled = true;
      request(`/api/sessions/${this.id}/stems/cancel`, {method: "POST"}).catch(() => { $("studio-cancel").disabled = false; });
    };
    $("studio-model").onchange = () => this.showLicense();
    $("studio-play").onclick = () => this.playing ? this.pause() : this.play();
    $("studio-rewind").onclick = () => this.seek(0);
    for (const button of document.querySelectorAll("#studio-source button")) {
      button.onclick = () => this.setSource(button.dataset.source);
    }
    for (const button of document.querySelectorAll("#studio-tool button")) {
      button.onclick = () => this.setTool(button.dataset.tool);
    }
    $("studio-snap").onchange = () => { this.roll.step = Number($("studio-snap").value) || 0; };
    $("studio-zoom-in").onclick = () => this.roll.zoom(1.5);
    $("studio-zoom-out").onclick = () => this.roll.zoom(1 / 1.5);
    $("studio-zoom-fit").onclick = () => this.roll.fit();
    $("studio-follow").onclick = () => this.setFollow(!this.roll.follow);
    $("studio-roll").addEventListener("follow", (event) => this.setFollow(event.detail));
    $("studio-dock-close").onclick = () => this.closeDetail();
    $("studio-export-mix").onclick = () => this.exportMix();
    $("studio-export-midi").onclick = () => this.exportScore("midi");
    $("studio-export-abc").onclick = () => this.exportScore("abc");
    $("studio-transcribe").onclick = () => this.transcribe();
    $("studio-save-notes").onclick = () => this.saveNotes();
    $("studio-revert").onclick = () => this.revertNotes();
    $("studio-midi-model").onchange = () => this.showMidiLicense();
    $("studio-lyrics-run").onclick = () => this.transcribeLyrics();
    $("studio-lyrics-use").onclick = () => this.detail && this.openVoice(this.detail, "svs", lyricsText(this.detail.lyrics?.lines));
    $("studio-lyrics-model").onchange = () => this.showLyricsNote();
    $("studio-edit").onclick = () => this.edit(this.song, stemMix(this.tracks));
    $("studio-save-version").onclick = () => this.saveVersion();
    $("studio-voice-cancel").onclick = () => $("studio-voice").close();
    $("studio-voice-form").onsubmit = (event) => { event.preventDefault(); this.runVoice(); };
    $("studio-voice-model").onchange = () => this.showVoiceLicense();
    $("studio-voice-song").onchange = () => this.showVoiceSource();
    document.addEventListener("click", (event) => {
      if (!event.target.closest(".studio-more,.studio-menu")) {
        for (const menu of document.querySelectorAll(".studio-menu")) menu.remove();
        this.menuFor = null;
      }
    });
    $("studio-ruler").onpointerdown = (event) => this.scrub(event, $("studio-ruler"));
    document.addEventListener("keydown", (event) => {
      if ($("studio").hidden || $("studio-voice").open || event.target.closest("input,select,textarea")) return;
      if (event.code === "Space") { event.preventDefault(); this.playing ? this.pause() : this.play(); }
      if (event.key === "Escape") { if (this.detail) this.closeDetail(); else this.close(); }
    });
    // Drag the dock's top edge to give the piano roll more or less room.
    $("studio-dock-handle").onpointerdown = (event) => {
      event.preventDefault();
      const start = event.clientY, from = $("studio-detail").offsetHeight;
      const move = (e) => {
        const height = Math.max(220, Math.min(innerHeight - 220, from + start - e.clientY));
        $("studio").style.setProperty("--dock", `${height}px`);
      };
      const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); };
      addEventListener("pointermove", move); addEventListener("pointerup", up);
    };
    new ResizeObserver(() => this.drawAll()).observe($("studio-tracks"));
  }

  async open(song) {
    this.close(false);
    this.song = song; this.id = song.id; this.title = song.song?.title || song.id.slice(0, 8);
    this.workspace = song.song?.workspace || "default";
    this.bpm = Number(song.options?.bpm || song.input?.bpm) || 0;
    $("studio-title").textContent = this.title;
    this.from = document.activeElement;
    $("studio").hidden = false;
    document.body.classList.add("studio-open");
    $("studio-close").focus?.({preventScroll: true});
    this.onOpen?.();
    if (location.hash !== `#studio=${this.id}`) history.replaceState(null, "", `#studio=${this.id}`);
    this.context ||= new AudioContext({latencyHint: "playback"});
    this.master ||= this.context.createGain();
    this.master.connect(this.context.destination);
    this.notePlayer ||= new NotePlayer(this.context, this.master);
    const snaps = $("studio-snap");
    snaps.replaceChildren(...snapChoices(this.bpm).map(([value, label]) =>
      new Option(label === "off" ? t("studio.snap_off") : label, String(value))));
    snaps.selectedIndex = this.bpm ? 1 : 2;
    this.roll.step = Number(snaps.value);
    // Nothing to choose until the service says what is installed and what this song has.
    $("studio-empty").hidden = true;
    $("studio-model").replaceChildren(Object.assign(new Option("…", ""), {disabled: true}));
    $("studio-license").textContent = "";
    $("studio-separate").disabled = true;
    this.status(t("studio.loading"), true);
    // The model list is small and the song is not: show the models while the audio loads.
    const id = this.id;
    request(`/api/sessions/${id}/stems`).then((state) => {
      if (this.id === id && !this.state) this.showModels(state, state);
    }, () => {});
    try {
      const response = await fetch(`/api/sessions/${this.id}/wav`);
      if (!response.ok) throw new Error(serverText((await response.json().catch(() => ({}))).error || response.statusText));
      this.original = await this.context.decodeAudioData(await response.arrayBuffer());
      this.originalPeaks = peaks([...Array(this.original.numberOfChannels)].map((_, c) => this.original.getChannelData(c)));
      this.duration = this.original.duration;
      await this.refresh();
    } catch (error) { this.status(error.message); }
  }

  close(notify = true) {
    if (notify && this.tracks.some((track) => track.dirty) && !confirm(t("studio.discard_edits"))) return;
    this.pause();
    clearTimeout(this.timer);
    this.tracks = []; this.original = null; this.detail = null; this.state = null;
    if ($("studio")) { $("studio").hidden = true; $("studio-detail").hidden = true; }
    this.status("");
    document.body.classList.remove("studio-open");
    if (notify) {
      this.from?.focus?.({preventScroll: true});
      if (location.hash.startsWith("#studio=")) history.replaceState(null, "", location.pathname + location.search);
      this.onClose?.();
    }
  }

  /** A message in the floating pill; `busy` adds a spinner and keeps it up until the next message. */
  status(text, busy = false, progress = null) {
    const toast = $("studio-status");
    clearTimeout(this.toastTimer);
    toast.replaceChildren();
    toast.hidden = !text;
    toast.classList.toggle("busy", Boolean(busy && text));
    const view = busy ? progressView(progress) : null;
    toast.classList.toggle("progress", Boolean(view));
    if (!view) {
      toast.textContent = text || "";
      if (text && !busy) this.toastTimer = setTimeout(() => { toast.hidden = true; }, 5000);
      return;
    }
    // A bar from chunks done; a step that cannot count them gets a moving stripe and the time.
    const label = document.createElement("span");
    label.className = "studio-toast-text";
    // A one-step task's message already says what it does.
    const step = view.count > 1 && view.step
      ? t("studio.progress_step", {index: view.index, count: view.count, name: t(`studio.step_${view.step}`)})
      : "";
    label.textContent = [text, step, view.pieces, view.chunks].filter(Boolean).join(" · ");
    const bar = document.createElement("span");
    bar.className = "studio-progress";
    bar.setAttribute("role", "progressbar");
    bar.setAttribute("aria-valuemin", "0");
    bar.setAttribute("aria-valuemax", "100");
    const fill = document.createElement("i");
    if (view.percent === null) bar.classList.add("unknown");
    else {
      fill.style.width = `${view.percent}%`;
      bar.setAttribute("aria-valuenow", String(view.percent));
    }
    bar.append(fill);
    const meta = document.createElement("span");
    meta.className = "studio-toast-meta";
    meta.textContent = [
      view.percent === null ? "" : `${view.percent}%`,
      view.left === null ? t("studio.progress_elapsed", {time: clock(view.elapsed)}) : t("studio.progress_left", {time: clock(view.left)}),
    ].filter(Boolean).join(" · ");
    toast.append(label, bar, meta);
  }

  async refresh() {
    const id = this.id;
    const state = await request(`/api/sessions/${id}/stems`);
    if (this.id !== id) return;
    this.state = state;
    this.showModels(state);
    const running = state.status === "running";
    const working = state.job?.status === "running";
    $("studio-separate").disabled = running || working || !Object.values(state.models || {}).some((m) => m.available);
    $("studio-separate").textContent = t(state.status === "complete" ? "studio.separate_again" : "studio.separate");
    $("studio-cancel").hidden = !running && !working;
    if ($("studio-cancel").hidden) $("studio-cancel").disabled = false;
    $("studio-transcribe").disabled = working;
    $("studio-lyrics-run").disabled = working || !Object.values(state.tools?.asr || {}).some((m) => m.available);
    $("studio-empty").hidden = state.status === "complete" || this.tracks.length > 0;
    if (running) {
      this.status(t("studio.separating", {model: state.model}), true, state.progress);
      this.timer = setTimeout(() => this.refresh().catch((e) => this.status(e.message)), 1000);
      return;
    }
    if (working) {
      if (state.status === "complete" && !this.tracks.length) await this.loadStems(state);
      this.status(t(`studio.job_${state.job.kind}`, {model: state.job.model, track: state.job.track}), true, state.job.progress);
      this.timer = setTimeout(() => this.refresh().catch((e) => this.status(e.message)), 1000);
      this.watching = state.job.started;
      return;
    }
    // A failed or cancelled run that left earlier stems reports itself beside them.
    const attempt = state.last_attempt || state;
    let message = "";
    const job = state.job;
    if (job && job.started === this.watching) {
      // The task this page was waiting for has just ended.
      this.watching = null;
      if (job.status === "complete") message = t(`studio.job_${job.kind}_done`, {track: job.output || job.track, seconds: job.seconds});
      else if (job.status === "failed") this.problem?.(message = t("studio.failed", {error: serverText(job.error || "")}));
      else if (job.status === "cancelled") message = t("studio.cancelled");
      if (job.kind === "midi") {
        const track = this.tracks.find((item) => item.name === job.track);
        if (track) Object.assign(track, {hasNotes: true, notes: null, abc: null, dirty: false});
      }
      if (job.kind === "asr" && job.status === "complete") {
        const track = this.tracks.find((item) => item.name === job.track);
        if (track) Object.assign(track, {hasLyrics: true, lyrics: null});
        message = t("studio.job_asr_done", {lines: job.lines, seconds: job.seconds});
      }
    }
    const ended = endedSeparation(state);
    if (ended === "failed") message = t("studio.failed", {error: attempt.error || ""});
    else if (ended === "cancelled") message = t("studio.cancelled");
    else if (state.status === "none") message = readiness(state.models, state.engine) ? "" : t("studio.ready");
    else if (!message && this.justSeparated) message = t("studio.done", {model: state.model, seconds: state.seconds});
    this.justSeparated = false;
    if (state.status === "complete") await this.loadStems(state);
    else this.renderTracks();
    if (this.id === id) this.status(message);
    if (this.detail) { this.showMidiModels(this.detail); this.loadScore(this.detail); this.showLyrics(this.detail); }
  }

  showModels(state, early = null) {
    const select = $("studio-model");
    const current = select.value || state.model;
    select.replaceChildren(...Object.entries(state.models || {}).map(([id, model]) => {
      const option = new Option(modelLabel(id, model, this.duration || state.duration || 0), id);
      option.disabled = !model.available;
      return option;
    }));
    const offered = (value) => [...select.options].some((o) => o.value === value && !o.disabled);
    select.value = offered(current) ? current : defaultSeparator(state.models);
    // Without an engine or a separation model, say so and offer the install, not a dead list.
    const reason = readiness(state.models, state.engine);
    select.hidden = !select.options.length || reason !== null;
    $("studio-separate").hidden = reason !== null;
    const setup = reason === "engine" || reason === "build";
    $("studio-setup-note").hidden = !setup;
    if (setup) {
      translate($("studio-setup-text"), reason === "engine" ? "studio.engine_missing" : "studio.engine_wrong");
      translate($("studio-setup"), "studio.install_engine");
      $("studio-setup").onclick = () => this.openSetup();
    }
    const text = $("studio-empty-text"), action = $("studio-empty-setup");
    translate(text, reason ? readinessKey(reason, "sep") : "studio.empty");
    action.hidden = !reason;
    $("studio-empty").classList.toggle("blocked", Boolean(reason));
    if (reason) {
      translate(action, setup ? "studio.install_engine" : "studio.get_models");
      action.onclick = () => this.openSetup();
    }
    this.showLicense(early);
  }

  /** Setup in the desktop app, on the Studio models and the engine they run on; elsewhere, how to install. */
  openSetup() {
    if (new URLSearchParams(location.search).get("client") === "desktop") location.assign("/__desktop/setup?task=studio");
    else this.status(t("studio.engine_hint"));
  }

  /** Why a track tool cannot run now, or null: see readiness(). */
  toolReason(kind) {
    const models = kind === "midi" ? Object.fromEntries(this.midiModels().map((model) => [model.id, model])) : this.state?.tools?.[kind];
    return readiness(models, this.state?.engine);
  }

  showLicense(state = null) {
    const model = $("studio-model").hidden ? null : (state || this.state)?.models?.[$("studio-model").value];
    $("studio-license").textContent = model ? t("studio.license", {license: model.license}) : "";
    $("studio-license").title = $("studio-license").textContent;
  }

  async separate() {
    const model = $("studio-model").value;
    if (!model) return;
    this.pause();
    try {
      await request(`/api/sessions/${this.id}/stems`, {method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({model})});
      this.justSeparated = true;
      await this.refresh();
    } catch (error) { this.status(error.message); }
  }

  async loadStems(state) {
    const id = this.id;
    const loaded = new Map(this.tracks.map((track) => [track.url, track]));
    for (const stem of state.stems) {
      // Notes written since the track loaded are read again.
      const track = loaded.get(`${stem.url}?v=${state.finished || 0}`);
      if (track && stem.notes && !track.hasNotes) Object.assign(track, {hasNotes: true, notes: null, abc: null});
      if (track && stem.lyrics && !track.hasLyrics) Object.assign(track, {hasLyrics: true, lyrics: null});
    }
    if (state.stems.some((stem) => !loaded.has(`${stem.url}?v=${state.finished || 0}`))) this.status(t("studio.loading"), true);
    const tracks = await Promise.all(state.stems.map(async (stem, index) => {
      const url = `${stem.url}?v=${state.finished || 0}`;
      if (loaded.has(url)) return loaded.get(url);
      // Stems are stored as Opus at a shared scale; a browser that cannot decode Opus gets a
      // WAV the service decodes, already at the song's level and loudness.
      let buffer, level = (state.gain || 1) / (state.scale || 1);
      try {
        buffer = await this.context.decodeAudioData(await (await fetch(url)).arrayBuffer());
      } catch {
        const response = await fetch(`${stem.export}.wav?v=${state.finished || 0}`);
        if (!response.ok) throw new Error(serverText((await response.json().catch(() => ({}))).error || response.statusText));
        buffer = await this.context.decodeAudioData(await response.arrayBuffer());
        level = 1;
      }
      const channels = [...Array(buffer.numberOfChannels)].map((_, c) => buffer.getChannelData(c));
      const base = stem.derived?.from || stem.name;
      return {name: stem.name, url, export: stem.export, buffer, level, peaks: peaks(channels),
        color: stem.derived ? DERIVED[stem.derived.kind]?.[index % 2] || color(base, index) : color(base, index), kind: instrumentFor(base), derived: stem.derived || null,
        volume: 1, mute: false, solo: false, selected: false, mode: "audio",
        hasScore: stem.score, hasNotes: stem.notes, abc: null, notes: null, parts: [], dirty: false,
        hasLyrics: stem.lyrics, lyrics: null};
    }));
    if (this.id !== id) return;
    this.tracks = tracks;
    if (this.detail && !tracks.includes(this.detail)) this.closeDetail(true);
    this.sections = sectionSpans(state.sections, this.duration);
    this.renderTracks();
    if (this.playing) this.restart();
    // Every track with notes shows them under its recording.
    await Promise.all(tracks.filter((track) => track.hasNotes && !track.notes).map((track) => this.loadNotes(track)));
    this.renderTracks();
  }

  async loadNotes(track) {
    try {
      const result = await request(`/api/sessions/${this.id}/stems/${track.name}/notes`);
      track.notes = partNotes(result);
      track.parts = result.parts || [];
      track.edited = Boolean(result.edited);
      track.midi = result.edited ? null : `/api/sessions/${this.id}/stems/${track.name}/notes.mid`;
      track.notesModel = result.model;
      track.voiced = result.vocal || null;
      track.notesSource = "model";
      track.dirty = false;
    } catch { track.notes = null; }
  }

  // ---- Mixer ----

  renderTracks() {
    const list = $("studio-tracks");
    const rows = [this.row({name: t("studio.original"), original: true, peaks: this.originalPeaks, color: "#9ca3af", kind: "original"})];
    this.tracks.forEach((track) => rows.push(this.row(track)));
    list.replaceChildren(...rows);
    $("studio-source").hidden = !this.tracks.length;
    $("studio-exports").hidden = !this.tracks.length;
    $("studio-empty").hidden = this.tracks.length > 0 || this.state?.status === "complete";
    this.updateSource();
    this.drawAll();
  }

  subtitle(track) {
    const parts = [];
    if (track.derived) parts.push(t(`studio.derived_${track.derived.kind}`, {from: track.derived.from, model: track.derived.model}));
    if (track.notes?.length) parts.push(t("studio.sub_notes", {count: track.notes.length}) + (track.dirty || track.edited ? ` · ${t("studio.edited")}` : ""));
    return parts.join(" · ") || t("studio.sub_audio");
  }

  row(track) {
    const row = element("div", {className: "studio-row" + (track.original ? " original" : "") + (track === this.detail ? " active" : "")});
    row.style.setProperty("--stem", track.color);
    const head = element("div", {className: "studio-head"});
    const lanes = element("div", {className: "studio-lanes"});
    const canvas = element("canvas", {className: "studio-wave"});
    track.canvas = canvas;
    lanes.append(canvas);
    if (track.original) {
      head.append(icon("original"), element("div", {className: "stem-title"}, [element("span", {className: "studio-name", textContent: track.name})]),
        element("span", {className: "stem-sub", textContent: t("studio.original_sub")}));
      row.append(head, lanes);
      canvas.onpointerdown = (event) => this.scrub(event, canvas);
      this.originalCanvas = canvas;
      return row;
    }
    row.onclick = (event) => { if (!event.target.closest("button,input,a,select")) this.openDetail(track); };
    const name = element("button", {type: "button", className: "studio-name", textContent: trackLabel(track.name), title: `${trackLabel(track.name)} · ${t("studio.open_detail")}`});
    name.onclick = () => this.openDetail(track);
    const sub = element("span", {className: "stem-sub", textContent: this.subtitle(track)});
    if (track.derived) sub.title = t("studio.license_output", {license: track.derived.license || ""});
    const toggle = (key, label, title) => {
      const button = element("button", {type: "button", className: "studio-toggle " + key, textContent: label, title});
      button.setAttribute("aria-pressed", String(track[key]));
      button.onclick = () => { track[key] = !track[key]; button.setAttribute("aria-pressed", String(track[key])); this.mix(); };
      return button;
    };
    // What this track plays: its recording, or its notes on an instrument that suits it.
    const monitor = element("div", {className: "stem-monitor", role: "group"});
    monitor.setAttribute("aria-label", t("studio.monitor", {name: track.name}));
    for (const mode of ["audio", "midi"]) {
      const button = element("button", {type: "button", textContent: t(`studio.monitor_${mode}`)});
      button.setAttribute("aria-pressed", String(track.mode === mode));
      if (mode === "midi" && !track.notes?.length) button.title = t("studio.midi_needs_notes", {name: track.name});
      button.onclick = () => this.setMode(track, mode);
      monitor.append(button);
    }
    const volume = element("input", {type: "range", className: "stem-volume", min: 0, max: 1.5, step: 0.01, value: track.volume});
    volume.setAttribute("aria-label", t("studio.volume", {name: track.name}));
    const fill = () => volume.style.setProperty("--fill", `${track.volume / 1.5 * 100}%`);
    fill();
    volume.oninput = () => { track.volume = Number(volume.value); fill(); this.mix(); };
    // A stem downloads in the format chosen beside the song's Download link.
    const save = element("a", {className: "studio-save", href: `${track.export}.flac`, textContent: "↓", title: t("studio.download", {name: track.name})});
    save.setAttribute("aria-label", save.title);
    save.onclick = () => { save.href = `${track.export}.${document.getElementById("download-format")?.value || "flac"}`; };
    const more = element("button", {type: "button", className: "studio-more", textContent: "⋯", title: t("studio.more", {name: track.name})});
    more.setAttribute("aria-label", more.title);
    more.setAttribute("aria-haspopup", "menu");
    more.onclick = () => this.menu(track, more);
    head.append(icon(track.kind), element("div", {className: "stem-title"}, [name, sub]),
      element("div", {className: "stem-controls"}, [toggle("mute", "M", t("studio.mute")), toggle("solo", "S", t("studio.solo")), monitor, volume, save, more]));
    if (track.notes?.length) {
      const midi = element("canvas", {className: "studio-midi-lane"});
      track.midiCanvas = midi;
      lanes.append(midi);
    } else track.midiCanvas = null;
    row.append(head, lanes);
    return row;
  }

  setMode(track, mode) {
    if (mode === "midi" && !track.notes?.length) {
      this.openDetail(track);
      this.status(t("studio.midi_needs_notes", {name: track.name}));
      return;
    }
    track.mode = mode;
    // Notes are heard in the stems mix, so choosing them switches to it.
    if (mode === "midi" && this.source !== "stems") this.setSource("stems");
    this.renderTracks();
    if (this.playing) this.restart(); else this.mix();
  }

  // The actions of one track: transcription, and for a vocal, a new voice or new words.
  menu(track, anchor) {
    const open = this.menuFor === track && document.querySelector(".studio-menu");
    for (const menu of document.querySelectorAll(".studio-menu")) menu.remove();
    this.menuFor = null;
    if (open) return;
    this.menuFor = track;
    const menu = element("div", {className: "studio-menu"});
    menu.setAttribute("role", "menu");
    const reasons = new Set();
    const item = (label, action, kind = null) => {
      // A tool that cannot run stays in the menu, disabled, with the reason under it.
      const reason = kind && this.toolReason(kind);
      const button = element("button", {type: "button", textContent: label});
      button.setAttribute("role", "menuitem");
      if (reason) {
        reasons.add(reason);
        button.disabled = true;
        button.append(element("small", {textContent: t(MENU_REASONS[reason])}));
      }
      button.onclick = (event) => { event.stopPropagation(); menu.remove(); action(); };
      menu.append(button);
    };
    item(t("studio.menu_midi"), () => this.openDetail(track), "midi");
    if (isVocal(track)) item(t("studio.menu_lyrics"), () => { this.openDetail(track); $("studio-lyrics-run").focus(); }, "asr");
    const vocal = /^vocal/.test(track.derived?.from || track.name);
    if (vocal && !track.derived) {
      item(t("studio.menu_sing"), () => this.openVoice(track, "svs"), "svs");
      item(t("studio.menu_convert"), () => this.openVoice(track, "svc"), "svc");
    }
    if (reasons.has("engine") || reasons.has("build")) item(t("studio.install_engine"), () => this.openSetup());
    else if (reasons.size) item(t("studio.get_models"), () => this.openSetup());
    if (track.derived) item(t("studio.menu_remove"), () => this.removeTrack(track));
    // In the page, not the row: rows clip what overflows them.
    const box = anchor.getBoundingClientRect();
    document.body.append(menu);
    menu.style.top = `${Math.min(box.bottom + 4, innerHeight - menu.offsetHeight - 8)}px`;
    menu.style.left = `${Math.max(8, Math.min(box.right - menu.offsetWidth, innerWidth - menu.offsetWidth - 8))}px`;
    menu.onkeydown = (event) => { if (event.key === "Escape") { event.stopPropagation(); menu.remove(); anchor.focus(); } };
    menu.querySelector("button")?.focus();
  }

  async removeTrack(track) {
    if (!confirm(t("studio.remove_confirm", {name: track.name}))) return;
    try {
      await request(`/api/sessions/${this.id}/stems/${track.name}/delete`, {method: "POST"});
      this.tracks = this.tracks.filter((item) => item !== track);
      await this.refresh();
    } catch (error) { this.status(error.message); }
  }

  // ---- New voice ----

  async openVoice(track, kind, lyrics = null) {
    this.voiceTrack = track; this.voiceKind = kind;
    const tools = this.state?.tools?.[kind] || {};
    $("studio-voice-title").textContent = t(kind === "svs" ? "studio.menu_sing" : "studio.menu_convert");
    $("studio-voice-intro").textContent = t(kind === "svs" ? "studio.voice_intro_svs" : "studio.voice_intro_svc");
    const models = $("studio-voice-model");
    models.replaceChildren(...Object.entries(tools).map(([id, model]) => {
      const option = new Option(modelLabel(id, model), id);
      option.disabled = !model.available;
      return option;
    }));
    // SoulX-Singer comes first: it keeps the timing of the vocal over a whole song in one pass.
    const usable = Object.entries(tools).filter(([, model]) => model.available);
    const preferred = usable.find(([, model]) => /soulx/.test(model.family || "")) || usable[0];
    if (preferred) models.value = preferred[0];
    $("studio-voice-run").disabled = !usable.length;
    const reason = this.toolReason(kind);
    $("studio-voice-note").textContent = reason ? t(readinessKey(reason, kind)) : "";
    this.showVoiceLicense();
    const songs = $("studio-voice-song");
    songs.replaceChildren(new Option(t("studio.voice_upload_option"), "upload"));
    $("studio-voice-lyrics-row").hidden = kind !== "svs";
    $("studio-voice-pitch").value = "0";
    $("studio-voice").showModal();
    try {
      const page = await request("/api/sessions?offset=0&source=1");
      for (const song of page.sessions || []) {
        if (song.id === this.id || song.status !== "complete") continue;
        songs.add(new Option(song.title || song.id.slice(0, 8), song.id));
      }
      // The first recent song with a vocal stem is the likely reference.
      for (const option of [...songs.options].slice(1, 12)) {
        if (await this.hasVocal(option.value)) { songs.value = option.value; break; }
      }
      if (kind === "svs") {
        const current = await request(`/api/sessions/${this.id}`);
        // Lyrics heard in this vocal stand in for a song written without lyrics, an upload say.
        if (!lyrics && !(current.options?.lyrics || current.song?.lyrics) && track.hasLyrics) {
          await this.loadLyrics(track);
          lyrics = lyricsText(track.lyrics?.lines);
        }
        $("studio-voice-lyrics").value = lyrics || current.options?.lyrics || current.song?.lyrics || "";
      }
    } catch (error) { $("studio-voice-note").textContent = error.message; }
    this.showVoiceSource();
  }

  showVoiceLicense() {
    const model = this.state?.tools?.[this.voiceKind]?.[$("studio-voice-model").value];
    $("studio-voice-license").textContent = model ? t("studio.license_output", {license: model.license}) : "";
  }

  async hasVocal(id) {
    try {
      const state = await request(`/api/sessions/${id}/stems`);
      return state.status === "complete" && state.stems.some((stem) => stem.name === "vocals");
    } catch { return false; }
  }

  async showVoiceSource() {
    const song = $("studio-voice-song").value, upload = song === "upload";
    $("studio-voice-upload-row").hidden = !upload;
    // A library song's own or transcribed words are used when this is left empty.
    $("studio-voice-reference-lyrics-row").hidden = this.voiceKind !== "svs";
    $("studio-voice-reference-lyrics").placeholder = upload ? "" : t("studio.voice_reference_lyrics_hint");
    const note = $("studio-voice-note");
    if (note.dataset.stems) { note.textContent = ""; delete note.dataset.stems; }
    if (!upload && !(await this.hasVocal(song)) && $("studio-voice-song").value === song) {
      note.textContent = t("studio.voice_needs_stems");
      note.dataset.stems = "1";
    }
  }

  async runVoice() {
    const note = $("studio-voice-note");
    const body = {model: $("studio-voice-model").value, pitch_shift: Number($("studio-voice-pitch").value) || 0};
    try {
      if ($("studio-voice-song").value === "upload") {
        const file = $("studio-voice-file").files[0];
        if (!file) { note.textContent = t("studio.voice_choose_file"); return; }
        note.textContent = t("studio.voice_uploading");
        const response = await fetch(`/api/sessions/${this.id}/stems/references`, {method: "POST", body: file});
        const uploaded = await response.json();
        if (!response.ok) throw new Error(serverText(uploaded.error || response.statusText));
        body.reference = {upload: uploaded.upload};
        if (this.voiceKind === "svs") body.reference.lyrics = $("studio-voice-reference-lyrics").value;
      } else {
        body.reference = {song: $("studio-voice-song").value, track: "vocals"};
        const words = $("studio-voice-reference-lyrics").value.trim();
        if (this.voiceKind === "svs" && words) body.reference.lyrics = words;
      }
      if (this.voiceKind === "svs") body.lyrics = $("studio-voice-lyrics").value;
      const action = this.voiceKind === "svs" ? "sing" : "convert";
      await request(`/api/sessions/${this.id}/stems/${this.voiceTrack.name}/${action}`, {method: "POST",
        headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)});
      $("studio-voice").close();
      clearTimeout(this.timer);
      await this.refresh();
    } catch (error) { note.textContent = error.message; }
  }

  // A Studio mix becomes a new song in the library: the tracks heard now, at their volumes.
  async saveVersion() {
    const choice = saveChoice(this.tracks, stemGains(this.tracks, "stems"));
    if (choice.kind === "empty") return this.status(t("studio.nothing_selected"));
    // One save at a time; the button says it is working until the song is in the library.
    const button = $("studio-save-version");
    if (button.disabled) return;
    button.disabled = true;
    button.classList.add("busy");
    this.status(t("studio.saving"), true);
    try {
      const song = choice.kind === "rendered" ? await this.uploadHeard() : await request(`/api/sessions/${this.id}/stems/save`, {method: "POST",
        headers: {"Content-Type": "application/json"}, body: JSON.stringify({tracks: choice.tracks})});
      const title = song.song?.title || song.id.slice(0, 8);
      this.status(t("studio.saved", {title}));
      document.dispatchEvent(new CustomEvent("library-changed"));
    } catch (error) { this.status(error.message); }
    finally { button.disabled = false; button.classList.remove("busy"); }
  }

  async uploadHeard() {
    const mix = await this.renderHeard();
    const response = await fetch("/api/library/upload", {method: "POST", body: mix.bytes, headers: {
      "Content-Type": "audio/wav",
      "X-Filename": encodeURIComponent(`${this.title || "mix"}.wav`),
      "X-Workspace": encodeURIComponent(this.workspace || "default"),
    }});
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(serverText(body.error || response.statusText));
    return body;
  }

  setSource(source) {
    this.source = source;
    this.updateSource();
    this.mix();
  }

  updateSource() {
    for (const button of document.querySelectorAll("#studio-source button")) {
      button.setAttribute("aria-pressed", String(button.dataset.source === this.source));
    }
  }

  // ---- Transport ----

  // One source per recording keeps every stem sample-aligned; switching only changes gains.
  play() {
    if (!this.original) return;
    this.context.resume();
    this.playing = true;
    $("studio-play").dataset.icon = "pause";
    this.start();
    const tick = () => {
      if (!this.playing) return;
      if (this.position() >= this.duration) { this.pause(); this.offset = 0; }
      this.drawCursor();
      this.markLyric();
      this.frame = requestAnimationFrame(tick);
    };
    tick();
  }

  start() {
    const ctx = this.context;
    const at = ctx.currentTime + 0.05;
    this.nodes = [];
    const add = (buffer) => {
      const node = ctx.createBufferSource();
      node.buffer = buffer;
      const level = ctx.createGain();
      level.gain.value = 0;
      node.connect(level).connect(this.master);
      node.start(at, Math.min(this.offset, buffer.duration));
      this.nodes.push({node, level});
    };
    add(this.original);
    for (const track of this.tracks) {
      add(track.buffer);
      if (!track.synth) { track.synth = ctx.createGain(); track.synth.connect(this.master); }
    }
    this.startedAt = at - this.offset;
    this.mix(true);
    this.notePlayer.start(() => this.position(), (songTime) => this.startedAt + songTime, () => this.noteSources());
  }

  /** The notes to play now: every part of every track heard as MIDI, on its own instrument. */
  noteSources() {
    if (this.source !== "stems") return [];
    const sources = [];
    for (const track of this.tracks) {
      if (track.mode !== "midi" || !track.notes?.length) continue;
      const count = Math.max(1, track.parts.length);
      for (let part = 0; part < count; part++) {
        const notes = count === 1 ? track.notes : track.notes.filter((note) => (note.part || 0) === part);
        sources.push({notes, instrument: instrumentFor(track.derived?.from || track.name, track.parts[part]), output: track.synth});
      }
    }
    return sources;
  }

  stopNodes() {
    this.notePlayer?.stop();
    for (const {node, level} of this.nodes || []) { try { node.stop(); } catch {} level.disconnect(); }
    this.nodes = [];
    // Notes already scheduled fade out instead of ringing on.
    for (const track of this.tracks) {
      if (!track.synth) continue;
      track.synth.disconnect();
      track.synth = null;
    }
  }

  restart() { this.offset = this.position(); this.stopNodes(); this.start(); }

  pause() {
    if (!this.playing) return;
    this.offset = this.position();
    this.playing = false;
    cancelAnimationFrame(this.frame);
    this.stopNodes();
    $("studio-play").dataset.icon = "play";
    this.drawCursor();
  }

  position() {
    return this.playing ? Math.min(this.duration, this.context.currentTime - this.startedAt) : this.offset;
  }

  mix(immediate = false) {
    if (!this.nodes?.length) return;
    const stems = this.source === "stems" && this.tracks.length;
    const gains = stemGains(this.tracks, this.source);
    const levels = [stems ? 0 : 1, ...this.tracks.map((track, i) => stems && track.mode === "audio" ? gains[i] * track.level : 0)];
    const now = this.context.currentTime;
    this.nodes.forEach(({level}, i) => {
      if (immediate) level.gain.value = levels[i];
      else level.gain.setTargetAtTime(levels[i], now, 0.015);
    });
    this.tracks.forEach((track, i) => {
      if (!track.synth) return;
      const value = stems && track.mode === "midi" ? gains[i] : 0;
      if (immediate) track.synth.gain.value = value; else track.synth.gain.setTargetAtTime(value, now, 0.015);
    });
  }

  seek(at) {
    if (!this.duration) return;
    this.offset = Math.max(0, Math.min(this.duration, at));
    if (this.playing) { this.stopNodes(); this.start(); }
    this.drawCursor();
    this.markLyric();
  }

  /** Press and drag on the ruler or the original waveform to move the playhead. */
  scrub(event, element) {
    if (!this.duration) return;
    const go = (e) => {
      const box = element.getBoundingClientRect();
      this.seek(Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * this.duration);
    };
    go(event);
    const up = () => { removeEventListener("pointermove", go); removeEventListener("pointerup", up); };
    addEventListener("pointermove", go); addEventListener("pointerup", up);
  }

  audition(pitch) {
    const track = this.detail;
    if (!track) return;
    this.context.resume();
    if (!this.auditionBus) { this.auditionBus = this.context.createGain(); this.auditionBus.gain.value = 0.8; this.auditionBus.connect(this.master); }
    audition(this.context, this.auditionBus, this.rollInstrument(track), pitch);
  }

  rollInstrument(track) {
    return instrumentFor(track.derived?.from || track.name, track.parts[this.part || 0]);
  }

  // ---- Drawing ----

  fit(canvas) {
    const ratio = devicePixelRatio || 1;
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio)), height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return ctx;
  }

  /** A mirrored waveform, brightest at its center line, in rounded bars. */
  drawWave(canvas, data, fill) {
    if (!canvas || !data) return;
    const ctx = canvas.getContext("2d");
    const {width, height} = canvas, mid = height / 2;
    const ratio = devicePixelRatio || 1;
    const buckets = data.length / 2;
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, `${fill}55`); gradient.addColorStop(0.5, fill); gradient.addColorStop(1, `${fill}55`);
    ctx.fillStyle = gradient;
    const bar = Math.max(1, Math.round(2 * ratio)), gap = Math.max(1, Math.round(ratio));
    for (let x = 0; x < width; x += bar + gap) {
      const from = Math.floor(x / width * buckets), to = Math.max(from + 1, Math.floor((x + bar) / width * buckets));
      let low = 0, high = 0;
      for (let b = from; b < to && b < buckets; b++) { low = Math.min(low, data[2 * b]); high = Math.max(high, data[2 * b + 1]); }
      const extent = Math.max(ratio, Math.max(high, -low) * mid * 0.92);
      ctx.fillRect(x, mid - extent, bar, extent * 2);
    }
  }

  /** A track's notes under its recording: a small piano roll of the whole song. */
  drawMidiLane(track) {
    const canvas = track.midiCanvas;
    if (!canvas || !track.notes?.length) return;
    const ctx = this.fit(canvas);
    const {width, height} = canvas, ratio = devicePixelRatio || 1;
    ctx.clearRect(0, 0, width, height);
    const pitches = track.notes.map((n) => n.pitch);
    const low = Math.min(...pitches), high = Math.max(...pitches);
    const span = Math.max(1, high - low), pad = 3 * ratio;
    ctx.fillStyle = track.color;
    ctx.globalAlpha = track.mode === "midi" ? 1 : 0.7;
    for (const note of track.notes) {
      const x = note.time / this.duration * width;
      const y = pad + (1 - (note.pitch - low) / span) * (height - pad * 2 - 2 * ratio);
      ctx.fillRect(x, y, Math.max(ratio, note.length / this.duration * width - ratio * 0.5), 2 * ratio);
    }
    ctx.globalAlpha = 1;
  }

  drawSections(ctx, width, height, labels) {
    const ratio = devicePixelRatio || 1;
    for (const [i, span] of (this.sections || []).entries()) {
      const x = span.start / this.duration * width;
      if (i % 2) { ctx.fillStyle = "rgb(255 255 255 / .025)"; ctx.fillRect(x, 0, (span.end - span.start) / this.duration * width, height); }
      ctx.fillStyle = "rgb(255 255 255 / .09)";
      ctx.fillRect(x, 0, Math.max(1, ratio * 0.5), height);
      if (labels) {
        ctx.fillStyle = "rgb(255 255 255 / .1)";
        ctx.beginPath(); ctx.roundRect(x + 3 * ratio, 2 * ratio, 18 * ratio, 13 * ratio, 4 * ratio); ctx.fill();
        ctx.fillStyle = "#e5e5ee";
        ctx.font = `600 ${10 * ratio}px system-ui, sans-serif`;
        ctx.fillText(span.label, x + 8 * ratio, 12.5 * ratio);
      }
    }
  }

  drawAll() {
    if ($("studio").hidden || !this.duration) return;
    const ratio = devicePixelRatio || 1;
    const ruler = $("studio-ruler"), r = this.fit(ruler);
    r.clearRect(0, 0, ruler.width, ruler.height);
    this.drawSections(r, ruler.width, ruler.height, true);
    r.font = `${10 * ratio}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    const step = this.duration > 240 ? 30 : this.duration > 60 ? 15 : 5;
    for (let s = 0; s < this.duration; s += step) {
      const x = s / this.duration * ruler.width;
      r.fillStyle = "rgb(255 255 255 / .28)";
      r.fillRect(x, ruler.height - 6 * ratio, Math.max(1, ratio * 0.5), 6 * ratio);
      r.fillStyle = "#7d8194";
      r.fillText(time(s), x + 3 * ratio, ruler.height - 8 * ratio);
    }
    const rows = [{canvas: this.originalCanvas, peaks: this.originalPeaks, color: "#9ca3af"}, ...this.tracks];
    for (const track of rows) {
      if (!track.canvas) continue;
      const ctx = this.fit(track.canvas);
      ctx.clearRect(0, 0, track.canvas.width, track.canvas.height);
      this.drawSections(ctx, track.canvas.width, track.canvas.height, false);
      ctx.globalAlpha = track.mode === "midi" ? 0.35 : 1;
      this.drawWave(track.canvas, track.peaks, track.color);
      ctx.globalAlpha = 1;
      this.drawMidiLane(track);
    }
    this.drawCursor();
  }

  drawCursor() {
    if (!this.duration) return;
    const position = this.position();
    $("studio-clock").replaceChildren(element("b", {textContent: preciseTime(position)}), element("small", {textContent: `/ ${time(this.duration)}`}));
    const ratio = position / this.duration;
    $("studio-cursor").style.left = `calc(var(--studio-head) + (100% - var(--studio-head)) * ${ratio})`;
    if (this.detail) this.roll.draw();
  }

  // ---- Piano roll ----

  openDetail(track) {
    if (this.detail && this.detail !== track && this.detail.dirty && !confirm(t("studio.discard_edits"))) return;
    if (this.detail && this.detail !== track && this.detail.dirty) this.discardEdits(this.detail);
    if (this.detail !== track) this.part = undefined;
    this.detail = track;
    const dock = $("studio-detail");
    dock.hidden = false;
    dock.style.setProperty("--stem", track.color);
    $("studio-detail-name").textContent = trackLabel(track.name);
    $("studio-transcribe").disabled = this.state?.job?.status === "running";
    for (const row of document.querySelectorAll(".studio-row")) row.classList.remove("active");
    track.canvas?.closest(".studio-row")?.classList.add("active");
    this.showMidiModels(track, true);
    this.loadScore(track);
    this.showLyrics(track, true);
    requestAnimationFrame(() => track.canvas?.closest(".studio-row")?.scrollIntoView({block: "nearest", behavior: "smooth"}));
  }

  closeDetail(force = false) {
    if (!force && this.detail?.dirty && !confirm(t("studio.discard_edits"))) return;
    if (this.detail?.dirty) this.discardEdits(this.detail);
    this.detail = null;
    $("studio-detail").hidden = true;
    for (const row of document.querySelectorAll(".studio-row")) row.classList.remove("active");
  }

  discardEdits(track) {
    Object.assign(track, {notes: null, dirty: false});
    if (track.hasNotes) this.loadNotes(track).then(() => this.renderTracks());
  }

  setTool(tool) {
    this.roll.tool = tool;
    for (const button of document.querySelectorAll("#studio-tool button")) button.setAttribute("aria-pressed", String(button.dataset.tool === tool));
  }

  setFollow(on) {
    this.roll.follow = on;
    $("studio-follow").setAttribute("aria-pressed", String(on));
    this.roll.draw();
  }

  /** The transcribers offered for a track: installed audio.cpp models, and SheetSage2 when set up. */
  midiModels() {
    const offered = Object.entries(this.state?.tools?.midi || {}).map(([id, model]) => ({id, ...model}));
    if (this.state?.transcription) offered.push({id: "sheetsage2", family: "sheetsage2", available: true,
      license: "CC-BY-NC-4.0 (non-commercial)", score: true});
    return offered;
  }

  showMidiModels(track, choose = false) {
    const select = $("studio-midi-model"), offered = this.midiModels();
    const current = select.value;
    select.replaceChildren(...offered.map((model) => {
      const label = model.score ? t("studio.sheetsage_score") : modelLabel(model.id, model);
      const option = new Option(label, model.id);
      option.disabled = !model.available;
      return option;
    }));
    select.value = choose || !offered.some((m) => m.id === current) ? defaultTranscriber(track.name, offered) : current;
    $("studio-transcribe").disabled ||= !select.value;
    const reason = this.toolReason("midi");
    if (reason) $("studio-detail-note").textContent = t(readinessKey(reason, "midi"));
    this.showMidiLicense();
  }

  showMidiLicense() {
    const model = this.midiModels().find((m) => m.id === $("studio-midi-model").value);
    $("studio-midi-license").textContent = model ? t("studio.license_output", {license: model.license}) : "";
  }

  async loadScore(track) {
    if (!track.notes && track.hasNotes) await this.loadNotes(track);
    if (!track.notes && !track.abc && track.hasScore) {
      try {
        const result = await request(`/api/sessions/${this.id}/stems/${track.name}/score`);
        track.abc = result.abc || null;
        track.notes = stemNotes(result).map((note) => ({...note, velocity: 100, part: 0}));
        track.notesSource = "score";
      } catch { track.abc = null; }
    }
    this.showScore(track);
  }

  showScore(track) {
    if (track !== this.detail) return;
    track.notes ||= [];
    // A transcription with several parts is edited one part at a time; the busiest comes first.
    const counts = track.parts.map((_, i) => track.notes.filter((note) => (note.part || 0) === i).length);
    if (!(this.part < Math.max(1, track.parts.length))) this.part = counts.length ? counts.indexOf(Math.max(...counts)) : 0;
    const parts = $("studio-parts");
    parts.hidden = track.parts.length < 2;
    parts.replaceChildren(...track.parts.map((part, i) => {
      const button = element("button", {type: "button", textContent: `${part.drums ? t("studio.part_drums") : part.name || t("studio.part", {n: i + 1})} · ${counts[i]}`});
      button.setAttribute("aria-pressed", String(i === this.part));
      button.onclick = () => { this.part = i; this.showScore(track); };
      return button;
    }));
    const drums = Boolean(track.parts[this.part]?.drums);
    $("studio-roll").classList.toggle("drums", drums);
    this.roll.emptyText = t("studio.no_notes_yet");
    const notes = track.parts.length > 1 ? track.notes.filter((note) => (note.part || 0) === this.part) : track.notes;
    this.roll.load({notes, color: track.color, drums, peaks: track.peaks, sections: this.sections});
    $("studio-export-midi").disabled = !track.notes.length;
    $("studio-export-abc").hidden = $("studio-export-abc").disabled = !track.abc;
    this.updateNoteButtons();
  }

  updateNoteButtons() {
    const track = this.detail;
    if (!track) return;
    const savable = track.notesSource === "model";
    $("studio-save-notes").disabled = !track.dirty || !savable;
    $("studio-save-notes").title = savable ? "" : t("studio.score_not_saved");
    $("studio-revert").hidden = !(track.edited || track.dirty) || !savable;
    let note = "";
    if (track.notes?.length) note = track.notesModel ? t("studio.notes_from", {model: track.notesModel, count: track.notes.length}) : t("studio.sub_notes", {count: track.notes.length});
    if (track.dirty) note += ` · ${t("studio.unsaved")}`;
    else if (track.edited) note += ` · ${t("studio.edited")}`;
    else if (track.voiced && track.notesSource === "model") note += ` · ${t("studio.vocal_filtered", {kept: track.voiced.kept, total: track.voiced.notes})}`;
    $("studio-detail-note").textContent = note;
  }

  notesChanged() {
    const track = this.detail;
    if (!track) return;
    // The roll holds one part; put it back among the others.
    const part = this.part || 0;
    for (const note of this.roll.notes) { note.part = part; note.velocity ??= 100; }
    if (track.parts.length > 1) {
      track.notes = [...track.notes.filter((note) => (note.part || 0) !== part), ...this.roll.notes].sort((a, b) => a.time - b.time);
    } else track.notes = this.roll.notes;
    track.dirty = true;
    this.updateNoteButtons();
    const row = track.canvas?.closest(".studio-row");
    const sub = row?.querySelector(".stem-sub");
    if (sub) sub.textContent = this.subtitle(track);
    if (!track.midiCanvas && track.notes.length) this.renderTracks(); else this.drawMidiLane(track);
    $("studio-export-midi").disabled = !track.notes.length;
  }

  async saveNotes() {
    const track = this.detail;
    if (!track?.dirty) return;
    $("studio-save-notes").disabled = true;
    try {
      const result = await request(`/api/sessions/${this.id}/stems/${track.name}/notes`, {method: "POST",
        headers: {"Content-Type": "application/json"}, body: JSON.stringify({parts: editedParts(track.notes, track.parts.length)})});
      track.parts = result.parts || track.parts;
      Object.assign(track, {dirty: false, edited: true, midi: null});
      this.status(t("studio.notes_saved"));
    } catch (error) { this.status(error.message); }
    this.updateNoteButtons();
    this.renderTracks();
  }

  async revertNotes() {
    const track = this.detail;
    if (!track || !confirm(t("studio.revert_confirm"))) return;
    try {
      if (track.edited) await request(`/api/sessions/${this.id}/stems/${track.name}/notes`, {method: "POST",
        headers: {"Content-Type": "application/json"}, body: JSON.stringify({revert: true})});
      await this.loadNotes(track);
      this.status(t("studio.notes_reverted"));
    } catch (error) { this.status(error.message); }
    this.renderTracks();
    this.showScore(track);
  }

  async transcribe() {
    const track = this.detail;
    if (!track) return;
    if (track.dirty && !confirm(t("studio.discard_edits"))) return;
    const model = $("studio-midi-model").value;
    $("studio-transcribe").disabled = true;
    if (model && model !== "sheetsage2") {
      // audio.cpp transcription runs as a task of the song; refresh() reports it and reloads the notes.
      try {
        await request(`/api/sessions/${this.id}/stems/${track.name}/notes`, {method: "POST",
          headers: {"Content-Type": "application/json"}, body: JSON.stringify({model})});
        Object.assign(track, {hasNotes: true, notes: null, abc: null, midi: null, dirty: false});
        clearTimeout(this.timer);
        await this.refresh();
      } catch (error) {
        this.status(error.message);
        $("studio-transcribe").disabled = false;
      }
      return;
    }
    this.status(t("studio.transcribing"), true);
    try {
      const result = await request(`/api/sessions/${this.id}/stems/${track.name}/score`, {method: "POST"});
      track.abc = result.abc || null;
      track.notes = stemNotes(result).map((note) => ({...note, velocity: 100, part: 0}));
      Object.assign(track, {notesSource: "score", dirty: false, hasScore: true});
      this.status(track.notes.length ? "" : t("studio.no_notes"));
    } catch (error) { this.status(error.message); }
    $("studio-transcribe").disabled = false;
    this.renderTracks();
    this.showScore(track);
  }

  // ---- Lyrics ----

  /** The lyrics panel beside a vocal's piano roll: the recognizers installed, and the lines heard. */
  async showLyrics(track, choose = false) {
    const panel = $("studio-lyrics");
    panel.hidden = !isVocal(track);
    if (panel.hidden) return;
    panel.style.setProperty("--stem", track.color);
    const select = $("studio-lyrics-model"), offered = Object.entries(this.state?.tools?.asr || {});
    const current = select.value;
    select.replaceChildren(...offered.map(([id, model]) => {
      const option = new Option(modelLabel(id, model), id);
      option.disabled = !model.available;
      return option;
    }));
    const usable = offered.filter(([, model]) => model.available);
    if (!choose && usable.some(([id]) => id === current)) select.value = current;
    else if (usable.length) select.value = (usable.find(([id]) => id === track.lyrics?.model) || usable[0])[0];
    select.hidden = !offered.length;
    $("studio-lyrics-run").disabled = !usable.length || this.state?.job?.status === "running";
    if (track.hasLyrics && !track.lyrics) await this.loadLyrics(track);
    if (track === this.detail) this.renderLyrics(track);
  }

  async loadLyrics(track) {
    try {
      track.lyrics = await request(`/api/sessions/${this.id}/stems/${track.name}/lyrics`);
    } catch { track.lyrics = null; }
  }

  renderLyrics(track) {
    const list = $("studio-lyrics-lines"), lines = track.lyrics?.lines || [];
    this.lyricIndex = -1;
    list.replaceChildren(...lines.map((line) => {
      const row = element("li", {}, [element("time", {textContent: time(line.start)}), element("span", {textContent: line.text})]);
      row.title = `${preciseTime(line.start)} – ${preciseTime(line.end)}`;
      row.onclick = () => this.seek(line.start + 0.01);
      return row;
    }));
    if (!lines.length) list.append(element("li", {}, [element("span", {className: "studio-fine", textContent: t("studio.lyrics_empty")})]));
    $("studio-lyrics-use").disabled = !lines.length || !Object.keys(this.state?.tools?.svs || {}).length;
    this.showLyricsNote();
    this.markLyric();
  }

  showLyricsNote() {
    const offered = this.state?.tools?.asr || {}, model = offered[$("studio-lyrics-model").value];
    const lyrics = this.detail?.lyrics;
    let note = "";
    const reason = this.toolReason("asr");
    if (reason) note = t(readinessKey(reason, "asr"));
    else if (lyrics?.lines?.length) note = t("studio.lyrics_lines", {n: lyrics.lines.length, model: lyrics.model});
    else if (model) note = t("studio.license_output", {license: model.license});
    const box = $("studio-lyrics-note");
    box.textContent = note;
    box.title = lyrics?.license ? t("studio.license_output", {license: lyrics.license}) : model ? t("studio.license_output", {license: model.license}) : "";
  }

  /** Highlights the line being sung and keeps it in view while the song plays. */
  markLyric() {
    const track = this.detail;
    if (!track?.lyrics?.lines?.length || $("studio-lyrics").hidden) return;
    const index = currentLine(track.lyrics.lines, this.position());
    if (index === this.lyricIndex) return;
    this.lyricIndex = index;
    const rows = $("studio-lyrics-lines").children;
    for (let i = 0; i < rows.length; i++) rows[i].classList.toggle("now", i === index);
    rows[index]?.scrollIntoView({block: "nearest"});
  }

  async transcribeLyrics() {
    const track = this.detail, model = $("studio-lyrics-model").value;
    if (!track || !model) return;
    $("studio-lyrics-run").disabled = true;
    try {
      await request(`/api/sessions/${this.id}/stems/${track.name}/lyrics`, {method: "POST",
        headers: {"Content-Type": "application/json"}, body: JSON.stringify({model})});
      clearTimeout(this.timer);
      await this.refresh();
    } catch (error) {
      this.status(error.message);
      $("studio-lyrics-run").disabled = false;
    }
  }

  // ---- Export ----

  async renderHeard() {
    const gains = stemGains(this.tracks, "stems");
    const chosen = this.tracks.filter((_, i) => gains[i] > 0);
    const first = this.tracks[0]?.buffer;
    if (!first || !chosen.length) throw new Error(t("studio.nothing_selected"));
    const offline = new OfflineAudioContext(2, first.length, first.sampleRate);
    this.tracks.forEach((track, i) => {
      if (!gains[i]) return;
      const level = offline.createGain();
      level.connect(offline.destination);
      if (track.mode === "midi" && track.notes?.length) {
        // Notes render with the same instruments the page plays them with.
        level.gain.value = gains[i];
        const count = Math.max(1, track.parts.length);
        for (const note of track.notes) {
          const instrument = instrumentFor(track.derived?.from || track.name, track.parts[Math.min(count - 1, note.part || 0)]);
          voice(offline, instrument, note, note.time, (note.velocity ?? 100) / 127).connect(level);
        }
        return;
      }
      const node = offline.createBufferSource();
      node.buffer = track.buffer;
      level.gain.value = gains[i] * track.level;
      node.connect(level);
      node.start();
    });
    const rendered = await offline.startRendering();
    const channels = [rendered.getChannelData(0), rendered.getChannelData(1)];
    const peak = channels.reduce((m, data) => data.reduce((a, v) => Math.max(a, Math.abs(v)), m), 0);
    if (peak > 1) channels.forEach((data) => { for (let i = 0; i < data.length; i++) data[i] /= peak; });
    const part = chosen.length === this.tracks.length ? t("studio.all_stems") : chosen.map((track) => track.name).join("+");
    return {bytes: encodeWav(channels, rendered.sampleRate), peak, part};
  }

  async exportMix() {
    const gains = stemGains(this.tracks, "stems");
    if (!this.tracks.some((_, i) => gains[i] > 0)) return this.status(t("studio.nothing_selected"));
    this.status(t("studio.rendering"), true);
    try {
      const mix = await this.renderHeard();
      download(fileName(this.title, mix.part, "wav"), mix.bytes, "audio/wav");
      this.status(mix.peak > 1 ? t("studio.exported_normalized") : t("studio.exported"));
    } catch (error) { this.status(error.message); }
  }

  exportScore(kind) {
    const track = this.detail;
    if (!track) return;
    if (kind === "midi" && track.midi && !track.dirty && !track.edited) {
      // The model's own MIDI file, with every part it found.
      return Object.assign(document.createElement("a"), {href: track.midi, download: fileName(this.title, track.name, "mid")}).click();
    }
    if (kind === "abc") return track.abc && download(fileName(this.title, track.name, "abc"), track.abc, "text/vnd.abc");
    const drumParts = new Set(track.parts.flatMap((part, i) => part.drums ? [i] : []));
    download(fileName(this.title, track.name, "mid"), writeMidi(track.notes || [], {drumParts}), "audio/midi");
  }
}
