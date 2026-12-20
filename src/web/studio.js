// Studio: the stems of one library song on a shared timeline.
// Separation runs in the service (audio.cpp); this page mixes, transcribes and exports.
import {inspectABC} from "/score.js";
import {t, serverText} from "/i18n.js";

const $ = (id) => document.getElementById(id);
const BUCKETS = 2400;   // waveform resolution shared by every row
const COLORS = {vocals:"#f472b6", drums:"#fbbf24", bass:"#34d399", other:"#60a5fa", guitar:"#f97316",
  piano:"#a78bfa", instrumental:"#38bdf8", dialog:"#f472b6", music:"#60a5fa", effects:"#fbbf24"};
const color = (name, index) => COLORS[name] || ["#22d3ee","#e879f9","#facc15","#4ade80"][index % 4];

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

/** Notes an audio.cpp transcription wrote, every part on one roll: {time, length, pitch, part}. */
export function partNotes(result) {
  return (result?.parts || []).flatMap((part, index) => (part.notes || [])
    .map(([start, end, pitch]) => ({time: start, length: end - start, pitch, part: index})));
}

// The transcription model each kind of track starts with; the first installed one wins.
// "sheetsage2" is the SheetSage2 score set up in Settings, the others are audio.cpp families.
export const DEFAULT_TRANSCRIBERS = {
  vocals: ["rosvot", "muscriptor", "dettato"],
  drums: ["dettato", "muscriptor"],
  mix: ["sheetsage2", "dettato", "muscriptor"],
  other: ["muscriptor", "dettato", "sheetsage2"],
};

/** The transcriber to preselect for a track: by its kind, among the models offered. */
export function defaultTranscriber(track, offered) {
  const kind = /^vocal|^singing|^lead/.test(track) ? "vocals" : track === "drums" ? "drums" : track === "mix" ? "mix" : "other";
  for (const family of DEFAULT_TRANSCRIBERS[kind]) {
    const found = offered.find((model) => model.family === family && model.available);
    if (found) return found.id;
  }
  return offered.find((model) => model.available)?.id || "";
}

/** A single-track Standard MIDI File of notes in seconds (120 BPM, 960 ticks a second). */
export function writeMidi(notes) {
  const events = [];
  for (const note of notes) {
    const on = Math.round(note.time * 960), off = Math.max(on + 1, Math.round((note.time + note.length) * 960));
    events.push([on, 1, note.pitch], [off, 0, note.pitch]);
  }
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const track = [0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20];   // 500000 µs per quarter note
  const length = (value) => {
    const bytes = [value & 0x7f];
    while ((value >>= 7)) bytes.unshift((value & 0x7f) | 0x80);
    return bytes;
  };
  let last = 0;
  for (const [tick, on, pitch] of events) {
    track.push(...length(tick - last), on ? 0x90 : 0x80, pitch, on ? 96 : 0);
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

// ---- Page ----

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

async function request(path, options) {
  const response = await fetch(path, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(serverText(body.error || response.statusText));
  return body;
}

export class Studio {
  constructor({onOpen, onClose} = {}) {
    this.onOpen = onOpen; this.onClose = onClose;
    this.tracks = []; this.source = "original"; this.offset = 0; this.playing = false;
    this.detail = null; this.detailView = "both";
    this.bind();
  }

  bind() {
    $("studio-close").onclick = () => this.close();
    $("studio-separate").onclick = () => this.separate();
    $("studio-cancel").onclick = () => request(`/api/sessions/${this.id}/stems/cancel`, {method: "POST"}).catch(() => {});
    $("studio-model").onchange = () => this.showLicense();
    $("studio-play").onclick = () => this.playing ? this.pause() : this.play();
    for (const button of document.querySelectorAll("#studio-source button")) {
      button.onclick = () => this.setSource(button.dataset.source);
    }
    for (const button of document.querySelectorAll("#studio-detail-tabs button")) {
      button.onclick = () => { this.detailView = button.dataset.view; this.drawDetail(); };
    }
    $("studio-export-mix").onclick = () => this.exportMix();
    $("studio-export-midi").onclick = () => this.exportScore("midi");
    $("studio-export-abc").onclick = () => this.exportScore("abc");
    $("studio-transcribe").onclick = () => this.transcribe();
    $("studio-midi-model").onchange = () => this.showMidiLicense();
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
    $("studio-ruler").onclick = (event) => this.seekAt(event, $("studio-ruler"));
    $("studio-detail-canvas").onclick = (event) => this.seekAt(event, $("studio-detail-canvas"));
    document.addEventListener("keydown", (event) => {
      if ($("studio").hidden || $("studio-voice").open || event.target.closest("input,select,textarea")) return;
      if (event.code === "Space") { event.preventDefault(); this.playing ? this.pause() : this.play(); }
      if (event.key === "Escape") this.close();
    });
    new ResizeObserver(() => this.drawAll()).observe($("studio-tracks"));
  }

  async open(song) {
    this.close(false);
    this.id = song.id; this.title = song.song?.title || song.id.slice(0, 8);
    $("studio-title").textContent = this.title;
    $("studio").hidden = false;
    document.body.classList.add("studio-open");
    this.onOpen?.();
    if (location.hash !== `#studio=${this.id}`) history.replaceState(null, "", `#studio=${this.id}`);
    this.context ||= new AudioContext({latencyHint: "playback"});
    this.status(t("studio.loading"));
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
    this.pause();
    clearTimeout(this.timer);
    this.tracks = []; this.original = null; this.detail = null; this.state = null;
    if ($("studio")) { $("studio").hidden = true; $("studio-detail").hidden = true; }
    document.body.classList.remove("studio-open");
    if (notify) {
      if (location.hash.startsWith("#studio=")) history.replaceState(null, "", location.pathname + location.search);
      this.onClose?.();
    }
  }

  status(text) { $("studio-status").textContent = text || ""; }

  async refresh() {
    const id = this.id;
    const state = await request(`/api/sessions/${id}/stems`);
    if (this.id !== id) return;
    this.state = state;
    this.showModels(state);
    const running = state.status === "running";
    const working = state.job?.status === "running";
    $("studio-separate").disabled = running || working || !Object.values(state.models || {}).some((m) => m.available);
    $("studio-cancel").hidden = !running && !working;
    $("studio-transcribe").disabled = working;
    $("studio-empty").hidden = state.status === "complete" || this.tracks.length > 0;
    if (running) {
      this.status(t("studio.separating", {model: state.model}));
      this.timer = setTimeout(() => this.refresh().catch((e) => this.status(e.message)), 1000);
      return;
    }
    if (working) {
      if (state.status === "complete" && !this.tracks.length) await this.loadStems(state);
      this.status(t(`studio.job_${state.job.kind}`, {model: state.job.model, track: state.job.track}));
      this.timer = setTimeout(() => this.refresh().catch((e) => this.status(e.message)), 2000);
      this.watching = state.job.started;
      return;
    }
    // A failed or cancelled run that left earlier stems reports itself beside them.
    const attempt = state.last_attempt || state;
    let message = t("studio.done", {model: state.model, seconds: state.seconds});
    const job = state.job;
    if (job && job.started === this.watching) {
      // The task this page was waiting for has just ended.
      this.watching = null;
      if (job.status === "complete") message = t(`studio.job_${job.kind}_done`, {track: job.output || job.track, seconds: job.seconds});
      else if (job.status === "failed") message = t("studio.failed", {error: serverText(job.error || "")});
      else if (job.status === "cancelled") message = t("studio.cancelled");
      if (job.kind === "midi" && this.detail?.name === job.track) { this.detail.notes = null; this.detail.abc = null; this.loadScore(this.detail); }
    }
    if (attempt.status === "failed") message = t("studio.failed", {error: attempt.error || ""});
    else if (attempt.status === "cancelled") message = t("studio.cancelled");
    else if (state.status === "none") message = Object.keys(state.models || {}).length ? t("studio.ready") : t("studio.no_models");
    if (state.status === "complete") await this.loadStems(state);
    else this.renderTracks();
    if (this.id === id) this.status(message);
    if (this.detail) this.showMidiModels(this.detail);
  }

  showModels(state) {
    const select = $("studio-model");
    const current = select.value || state.model;
    select.replaceChildren(...Object.entries(state.models || {}).map(([id, model]) => {
      const option = new Option(model.available ? id : `${id} · ${t("studio.no_engine")}`, id);
      option.disabled = !model.available;
      return option;
    }));
    if ([...select.options].some((o) => o.value === current)) select.value = current;
    select.hidden = !select.options.length;
    this.showLicense();
  }

  showLicense() {
    const model = this.state?.models?.[$("studio-model").value];
    $("studio-license").textContent = model ? t("studio.license", {license: model.license}) : "";
  }

  async separate() {
    const model = $("studio-model").value;
    if (!model) return;
    this.pause();
    try {
      await request(`/api/sessions/${this.id}/stems`, {method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({model})});
      await this.refresh();
    } catch (error) { this.status(error.message); }
  }

  async loadStems(state) {
    const id = this.id;
    const loaded = new Map(this.tracks.map((track) => [track.url, track]));
    for (const stem of state.stems) {
      // Notes written since the track loaded are read again when its detail opens.
      const track = loaded.get(`${stem.url}?v=${state.finished || 0}`);
      if (track && stem.notes && !track.hasNotes) Object.assign(track, {hasNotes: true, notes: null, abc: null});
    }
    this.status(t("studio.loading"));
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
      return {name: stem.name, url, export: stem.export, buffer, level, peaks: peaks(channels),
        color: stem.derived ? color(stem.derived.from, index) : color(stem.name, index), derived: stem.derived || null,
        volume: 1, mute: false, solo: false, selected: false, hasScore: stem.score, hasNotes: stem.notes, abc: null, notes: null};
    }));
    if (this.id !== id) return;
    this.tracks = tracks;
    if (this.detail && !tracks.includes(this.detail)) {
      this.detail = null;
      $("studio-detail").hidden = true;
    }
    this.sections = sectionSpans(state.sections, this.duration);
    this.renderTracks();
    if (this.playing) this.restart();
  }

  // ---- Mixer ----

  renderTracks() {
    const list = $("studio-tracks");
    const rows = [this.row({name: t("studio.original"), original: true, peaks: this.originalPeaks, color: "#9ca3af"})];
    this.tracks.forEach((track) => rows.push(this.row(track)));
    list.replaceChildren(...rows);
    $("studio-source").hidden = !this.tracks.length;
    $("studio-exports").hidden = !this.tracks.length;
    this.updateSource();
    this.drawAll();
  }

  row(track) {
    const row = document.createElement("div");
    row.className = "studio-row" + (track.original ? " original" : "");
    row.style.setProperty("--stem", track.color);
    const head = document.createElement("div");
    head.className = "studio-head";
    const canvas = document.createElement("canvas");
    canvas.className = "studio-wave";
    canvas.onclick = (event) => this.seekAt(event, canvas);
    track.canvas = canvas;
    if (track.original) {
      const name = document.createElement("strong");
      name.textContent = track.name;
      head.append(name);
      row.append(head, canvas);
      this.originalCanvas = canvas;
      return row;
    }
    const pick = Object.assign(document.createElement("input"), {type: "checkbox", checked: track.selected});
    pick.setAttribute("aria-label", t("studio.select", {name: track.name}));
    pick.onchange = () => { track.selected = pick.checked; this.mix(); };
    const name = document.createElement("button");
    name.type = "button"; name.className = "studio-name"; name.textContent = track.name;
    name.title = t("studio.open_detail");
    name.onclick = () => this.openDetail(track);
    const toggle = (key, label, title) => {
      const button = document.createElement("button");
      button.type = "button"; button.className = "studio-toggle " + key; button.textContent = label;
      button.title = title; button.setAttribute("aria-pressed", String(track[key]));
      button.onclick = () => { track[key] = !track[key]; button.setAttribute("aria-pressed", String(track[key])); this.mix(); };
      return button;
    };
    const volume = Object.assign(document.createElement("input"), {type: "range", min: 0, max: 1.5, step: 0.01, value: track.volume});
    volume.setAttribute("aria-label", t("studio.volume", {name: track.name}));
    volume.oninput = () => { track.volume = Number(volume.value); this.mix(); };
    // A stem downloads in the format chosen beside the song's Download link.
    const save = Object.assign(document.createElement("a"), {className: "quiet studio-save", href: `${track.export}.flac`,
      textContent: "↓"});
    save.onclick = () => {
      const format = document.getElementById("download-format")?.value || "flac";
      save.href = `${track.export}.${format}`;
    };
    save.title = t("studio.download", {name: track.name});
    save.setAttribute("aria-label", save.title);
    const more = document.createElement("button");
    more.type = "button"; more.className = "studio-more quiet"; more.textContent = "⋯";
    more.title = t("studio.more", {name: track.name});
    more.setAttribute("aria-label", more.title);
    more.setAttribute("aria-haspopup", "menu");
    more.onclick = () => this.menu(track, more);
    head.append(pick, name, toggle("solo", "S", t("studio.solo")), toggle("mute", "M", t("studio.mute")), volume, save, more);
    row.append(head, canvas);
    if (track.derived) {
      // Where a Studio track came from, over its waveform; the license is on the name.
      const from = document.createElement("span");
      from.className = "studio-derived";
      from.textContent = t(`studio.derived_${track.derived.kind}`, {from: track.derived.from, model: track.derived.model});
      name.title = `${t("studio.open_detail")} · ${t("studio.license_output", {license: track.derived.license || ""})}`;
      row.append(from);
    }
    return row;
  }

  // The actions of one track: transcription, and for a vocal, a new voice or new words.
  menu(track, anchor) {
    const open = this.menuFor === track && document.querySelector(".studio-menu");
    for (const menu of document.querySelectorAll(".studio-menu")) menu.remove();
    this.menuFor = null;
    if (open) return;
    this.menuFor = track;
    const menu = document.createElement("div");
    menu.className = "studio-menu"; menu.setAttribute("role", "menu");
    const item = (label, action) => {
      const button = document.createElement("button");
      button.type = "button"; button.setAttribute("role", "menuitem"); button.textContent = label;
      button.onclick = (event) => { event.stopPropagation(); menu.remove(); action(); };
      menu.append(button);
    };
    item(t("studio.menu_midi"), () => this.openDetail(track));
    const vocal = /^vocal/.test(track.derived?.from || track.name);
    if (vocal && !track.derived) {
      item(t("studio.menu_sing"), () => this.openVoice(track, "svs"));
      item(t("studio.menu_convert"), () => this.openVoice(track, "svc"));
    }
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

  async openVoice(track, kind) {
    this.voiceTrack = track; this.voiceKind = kind;
    const tools = this.state?.tools?.[kind] || {};
    $("studio-voice-title").textContent = t(kind === "svs" ? "studio.menu_sing" : "studio.menu_convert");
    $("studio-voice-intro").textContent = t(kind === "svs" ? "studio.voice_intro_svs" : "studio.voice_intro_svc");
    const models = $("studio-voice-model");
    models.replaceChildren(...Object.entries(tools).map(([id, model]) => {
      const option = new Option(model.available ? id : `${id} · ${t("studio.no_engine")}`, id);
      option.disabled = !model.available;
      return option;
    }));
    // SoulX-Singer comes first: it keeps the timing of the vocal over a whole song in one pass.
    const usable = Object.entries(tools).filter(([, model]) => model.available);
    const preferred = usable.find(([, model]) => /soulx/.test(model.family || "")) || usable[0];
    if (preferred) models.value = preferred[0];
    $("studio-voice-run").disabled = !usable.length;
    $("studio-voice-note").textContent = models.options.length ? "" : t(`studio.no_${kind}`);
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
        $("studio-voice-lyrics").value = current.options?.lyrics || current.song?.lyrics || "";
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
    $("studio-voice-reference-lyrics-row").hidden = !upload || this.voiceKind !== "svs";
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
    const gains = stemGains(this.tracks, "stems");
    const tracks = this.tracks.map((track, i) => ({name: track.name, volume: Math.min(2, gains[i])}))
      .filter((track) => track.volume > 0);
    if (!tracks.length) return this.status(t("studio.nothing_selected"));
    this.status(t("studio.saving"));
    try {
      const song = await request(`/api/sessions/${this.id}/stems/save`, {method: "POST",
        headers: {"Content-Type": "application/json"}, body: JSON.stringify({tracks})});
      this.status(t("studio.saved", {title: song.song?.title || song.id.slice(0, 8)}));
      document.dispatchEvent(new CustomEvent("library-changed"));
    } catch (error) { this.status(error.message); }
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
      this.frame = requestAnimationFrame(tick);
    };
    tick();
  }

  start() {
    const ctx = this.context;
    this.master ||= ctx.createGain();
    this.master.connect(ctx.destination);
    const at = ctx.currentTime + 0.05;
    this.nodes = [];
    const add = (buffer, gain) => {
      const node = ctx.createBufferSource();
      node.buffer = buffer;
      const level = ctx.createGain();
      level.gain.value = gain;
      node.connect(level).connect(this.master);
      node.start(at, Math.min(this.offset, buffer.duration));
      this.nodes.push({node, level});
    };
    add(this.original, 0);
    for (const track of this.tracks) add(track.buffer, 0);
    this.startedAt = at - this.offset;
    this.mix(true);
  }

  stopNodes() {
    for (const {node, level} of this.nodes || []) { try { node.stop(); } catch {} level.disconnect(); }
    this.nodes = [];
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
    const gains = stemGains(this.tracks, this.source).map((gain, i) => stems ? gain * this.tracks[i].level : 0);
    const levels = [stems ? 0 : 1, ...gains];
    const now = this.context.currentTime;
    this.nodes.forEach(({level}, i) => {
      if (immediate) level.gain.value = levels[i];
      else level.gain.setTargetAtTime(levels[i], now, 0.015);
    });
  }

  seekAt(event, element) {
    if (!this.duration) return;
    const box = element.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    const span = element.id === "studio-detail-canvas" ? this.detailSpan() : [0, this.duration];
    this.offset = span[0] + ratio * (span[1] - span[0]);
    if (this.playing) { this.stopNodes(); this.start(); }
    this.drawCursor();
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

  drawWave(canvas, data, fill, from = 0, to = 1, alpha = 1) {
    if (!canvas || !data) return;
    const ctx = canvas.getContext("2d");
    const {width, height} = canvas, mid = height / 2;
    const buckets = data.length / 2;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = fill;
    for (let x = 0; x < width; x++) {
      const b = Math.min(buckets - 1, Math.floor((from + (to - from) * x / width) * buckets));
      const low = data[2 * b], high = data[2 * b + 1];
      ctx.fillRect(x, mid - high * mid * 0.95, 1, Math.max(1, (high - low) * mid * 0.95));
    }
    ctx.globalAlpha = 1;
  }

  drawSections(ctx, width, height, labels) {
    for (const [i, span] of (this.sections || []).entries()) {
      const x = span.start / this.duration * width;
      ctx.fillStyle = i % 2 ? "rgb(255 255 255 / .03)" : "rgb(255 255 255 / 0)";
      ctx.fillRect(x, 0, (span.end - span.start) / this.duration * width, height);
      ctx.fillStyle = "rgb(255 255 255 / .18)";
      ctx.fillRect(x, 0, 1, height);
      if (labels) {
        ctx.fillStyle = "#d4d4d4";
        ctx.font = `${11 * (devicePixelRatio || 1)}px system-ui`;
        ctx.fillText(span.label, x + 4 * (devicePixelRatio || 1), height - 6 * (devicePixelRatio || 1));
      }
    }
  }

  drawAll() {
    if ($("studio").hidden || !this.duration) return;
    const ruler = $("studio-ruler"), r = this.fit(ruler);
    r.clearRect(0, 0, ruler.width, ruler.height);
    this.drawSections(r, ruler.width, ruler.height, true);
    r.fillStyle = "#6b7280";
    r.font = `${10 * (devicePixelRatio || 1)}px system-ui`;
    const step = this.duration > 240 ? 30 : this.duration > 60 ? 15 : 5;
    for (let s = 0; s < this.duration; s += step) {
      const x = s / this.duration * ruler.width;
      r.fillRect(x, 0, 1, ruler.height * 0.3);
      r.fillText(time(s), x + 3, ruler.height * 0.45);
    }
    const rows = [{canvas: this.originalCanvas, peaks: this.originalPeaks, color: "#9ca3af"}, ...this.tracks];
    for (const track of rows) {
      if (!track.canvas) continue;
      const ctx = this.fit(track.canvas);
      ctx.clearRect(0, 0, track.canvas.width, track.canvas.height);
      this.drawSections(ctx, track.canvas.width, track.canvas.height, false);
      this.drawWave(track.canvas, track.peaks, track.color);
    }
    this.drawDetail();
    this.drawCursor();
  }

  drawCursor() {
    if (!this.duration) return;
    const position = this.position();
    $("studio-clock").textContent = `${time(position)} / ${time(this.duration)}`;
    const ratio = position / this.duration;
    $("studio-cursor").style.left = `calc(var(--studio-head) + (100% - var(--studio-head)) * ${ratio})`;
    if (this.detail) this.drawDetail();
  }

  // ---- Detail: recording, notes or both ----

  openDetail(track) {
    this.detail = track;
    $("studio-detail").hidden = false;
    $("studio-detail-name").textContent = track.name;
    $("studio-detail-name").style.color = track.color;
    $("studio-transcribe").hidden = false;
    $("studio-transcribe").disabled = this.state?.job?.status === "running";
    $("studio-detail-note").textContent = "";
    this.showMidiModels(track, true);
    $("studio-detail").scrollIntoView({block: "nearest"});
    this.loadScore(track);
    this.drawDetail();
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
      const label = model.score ? t("studio.sheetsage_score") : model.available ? model.id : `${model.id} · ${t("studio.no_engine")}`;
      const option = new Option(label, model.id);
      option.disabled = !model.available;
      return option;
    }));
    select.value = choose || !offered.some((m) => m.id === current) ? defaultTranscriber(track.name, offered) : current;
    $("studio-transcribe").disabled ||= !select.value;
    if (!offered.length) $("studio-detail-note").textContent = t("studio.no_midi");
    this.showMidiLicense();
  }

  showMidiLicense() {
    const model = this.midiModels().find((m) => m.id === $("studio-midi-model").value);
    $("studio-midi-license").textContent = model ? t("studio.license_output", {license: model.license}) : "";
  }

  async loadScore(track) {
    if (track.notes?.length || track.abc) return this.showScore(track);
    if (track.hasNotes) {
      try {
        const result = await request(`/api/sessions/${this.id}/stems/${track.name}/notes`);
        track.notes = partNotes(result);
        track.midi = `/api/sessions/${this.id}/stems/${track.name}/notes.mid`;
        track.notesModel = result.model;
        return this.showScore(track);
      } catch { /* fall back to a SheetSage2 score */ }
    }
    try {
      const result = await request(`/api/sessions/${this.id}/stems/${track.name}/score`);
      track.abc = result.abc || null;
      track.notes = stemNotes(result);
    } catch { track.abc = null; }
    this.showScore(track);
  }

  showScore(track) {
    if (track !== this.detail) return;
    const has = Boolean(track.abc);
    $("studio-export-midi").disabled = !track.notes?.length;
    $("studio-export-abc").disabled = !has;
    $("studio-export-abc").hidden = !has;
    if ((has || track.midi) && !track.notes?.length) $("studio-detail-note").textContent = t("studio.no_notes");
    else if (track.notesModel) $("studio-detail-note").textContent = t("studio.notes_from", {model: track.notesModel, count: track.notes.length});
    this.drawDetail();
  }

  async transcribe() {
    const track = this.detail;
    if (!track) return;
    const model = $("studio-midi-model").value;
    if (model && model !== "sheetsage2") {
      // audio.cpp transcription runs as a task of the song; refresh() reports it and reloads the notes.
      $("studio-transcribe").disabled = true;
      try {
        await request(`/api/sessions/${this.id}/stems/${track.name}/notes`, {method: "POST",
          headers: {"Content-Type": "application/json"}, body: JSON.stringify({model})});
        Object.assign(track, {hasNotes: true, notes: null, abc: null, midi: null});
        clearTimeout(this.timer);
        await this.refresh();
      } catch (error) {
        $("studio-detail-note").textContent = error.message;
        $("studio-transcribe").disabled = false;
      }
      return;
    }
    $("studio-transcribe").disabled = true;
    $("studio-detail-note").textContent = t("studio.transcribing");
    try {
      const result = await request(`/api/sessions/${this.id}/stems/${track.name}/score`, {method: "POST"});
      track.abc = result.abc || null;
      track.notes = stemNotes(result);
      $("studio-detail-note").textContent = track.notes.length ? "" : t("studio.no_notes");
    } catch (error) {
      $("studio-detail-note").textContent = error.message;
      $("studio-transcribe").disabled = false;
    }
    this.showScore(track);
  }

  // The detail view follows the playhead in a 20-second window.
  detailSpan() {
    const width = Math.min(20, this.duration || 20);
    const start = Math.max(0, Math.min((this.duration || 0) - width, this.position() - width * 0.25));
    return [start, start + width];
  }

  drawDetail() {
    const track = this.detail;
    if (!track || $("studio-detail").hidden) return;
    for (const button of document.querySelectorAll("#studio-detail-tabs button")) {
      button.setAttribute("aria-selected", String(button.dataset.view === this.detailView));
    }
    const canvas = $("studio-detail-canvas"), ctx = this.fit(canvas);
    const {width, height} = canvas;
    ctx.clearRect(0, 0, width, height);
    const [from, to] = this.detailSpan();
    const span = to - from;
    if (this.detailView !== "notes") {
      this.drawWave(canvas, peaks([track.buffer.getChannelData(0).subarray(
        Math.floor(from * track.buffer.sampleRate), Math.floor(to * track.buffer.sampleRate))], width),
      track.color, 0, 1, this.detailView === "both" ? 0.35 : 1);
    }
    const notes = (track.notes || []).filter((n) => n.time + n.length > from && n.time < to);
    if (this.detailView !== "recording" && notes.length) {
      const pitches = notes.map((n) => n.pitch);
      const low = Math.min(...pitches) - 2, high = Math.max(...pitches) + 2;
      const row = height / (high - low + 1);
      ctx.fillStyle = "rgb(255 255 255 / .05)";
      for (let p = low; p <= high; p++) if ([1, 3, 6, 8, 10].includes(((p % 12) + 12) % 12)) ctx.fillRect(0, (high - p) * row, width, row);
      ctx.fillStyle = track.color;
      for (const note of notes) {
        const x = (note.time - from) / span * width;
        ctx.fillRect(x, (high - note.pitch) * row + 1, Math.max(2, note.length / span * width - 1), Math.max(2, row - 2));
      }
    }
    const x = (this.position() - from) / span * width;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x, 0, Math.max(1, devicePixelRatio || 1), height);
  }

  // ---- Export ----

  async exportMix() {
    const chosen = this.tracks.filter((_, i) => stemGains(this.tracks, "stems")[i] > 0);
    if (!chosen.length) return this.status(t("studio.nothing_selected"));
    this.status(t("studio.rendering"));
    const gains = stemGains(this.tracks, "stems");
    const first = this.tracks[0].buffer;
    const offline = new OfflineAudioContext(2, first.length, first.sampleRate);
    this.tracks.forEach((track, i) => {
      if (!gains[i]) return;
      const node = offline.createBufferSource();
      node.buffer = track.buffer;
      const level = offline.createGain();
      level.gain.value = gains[i] * track.level;
      node.connect(level).connect(offline.destination);
      node.start();
    });
    const rendered = await offline.startRendering();
    const channels = [rendered.getChannelData(0), rendered.getChannelData(1)];
    const peak = channels.reduce((m, data) => data.reduce((a, v) => Math.max(a, Math.abs(v)), m), 0);
    if (peak > 1) channels.forEach((data) => { for (let i = 0; i < data.length; i++) data[i] /= peak; });
    const part = chosen.length === this.tracks.length ? t("studio.all_stems") : chosen.map((track) => track.name).join("+");
    download(fileName(this.title, part, "wav"), encodeWav(channels, rendered.sampleRate), "audio/wav");
    this.status(peak > 1 ? t("studio.exported_normalized") : t("studio.exported"));
  }

  exportScore(kind) {
    const track = this.detail;
    if (kind === "midi" && track?.midi) {
      // The model's own MIDI file, with every part it found.
      return Object.assign(document.createElement("a"), {href: track.midi, download: fileName(this.title, track.name, "mid")}).click();
    }
    if (!track?.abc) return;
    if (kind === "abc") return download(fileName(this.title, track.name, "abc"), track.abc, "text/vnd.abc");
    download(fileName(this.title, track.name, "mid"), writeMidi(track.notes || []), "audio/midi");
  }
}
