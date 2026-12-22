// Music videos of a library song: choose themes, watch them with the song, save an MP4.
// Everything is drawn from the song by the graphics card (visuals-gl.js); no video model runs.
import {language, serverText, t} from "/i18n.js";
import {inspectABC} from "/score.js";
import {withoutChords} from "/studio.js";
import {exportFilm, encoders} from "/visuals-export.js";
import {Film, PALETTES, RATIOS, frameSize, planCuts} from "/visuals-gl.js";
import {THEMES} from "/visuals-themes.js";

const $ = (id) => document.getElementById(id);
const RATE = 48000;
const PREVIEW = 720;        // the shorter side of the preview, in pixels
const SHUFFLED = 5;         // themes in a random mix
const SPRITE = 8;           // pictures in a row of visuals-themes.jpg
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const megabytes = (bytes) => new Intl.NumberFormat(language, {maximumFractionDigits: 0}).format(Math.max(1, bytes / 1e6));
const reason = async (response) => serverText((await response.json().catch(() => ({}))).error || response.statusText);

/** Different themes in random order. */
export function shuffled(ids, count, random = Math.random) {
  const left = [...ids], out = [];
  while (left.length && out.length < count) out.push(...left.splice(Math.floor(random() * left.length), 1));
  return out;
}

/** The latent as the service sends it, or null. */
export function latentOf(data) {
  if (!data?.latent) return null;
  const {rows, frames, data: encoded} = data.latent;
  return {rows, frames, data: Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))};
}

/**
 * The part of a song worth sharing: `length` seconds from the section that stands out most in
 * loudness from what comes before it, starting just ahead of its first beat.
 */
export function highlight(song, length) {
  const {duration, level, perSecond, sections, beat, phase} = song;
  if (length >= duration) return {from: 0, to: duration};
  const mean = (from, to) => { let sum = 0, count = 0; for (let f = Math.max(0, Math.floor(from * perSecond)); f < Math.min(level.length, to * perSecond); f += 5) { sum += level[f]; count++; } return sum / (count || 1); };
  let best = -1, start = 0;
  for (const time of sections) {
    if (time + length > duration - 1) continue;
    const score = mean(time, time + length) + 0.6 * Math.max(0, mean(time, time + 6) - mean(time - 6, time));
    if (score > best) { best = score; start = time; }
  }
  const from = start ? Math.max(0, phase + Math.round((start - phase) / beat) * beat - 0.12) : 0;
  return {from, to: from + length};
}

export class Visuals {
  constructor({onOpen} = {}) {
    this.onOpen = onOpen;
    this.picks = [THEMES[0].id];
    this.position = 0;
    this.buildPanel();
    $("visuals-close").onclick = () => this.close();
    $("visuals-play").onclick = () => this.toggle();
    $("visuals-view").onclick = () => this.toggle();
    $("visuals-export").onclick = () => this.job ? this.job.abort() : this.export();
    $("visuals-shuffle").onclick = () => { this.picks = shuffled(THEMES.map(({id}) => id), SHUFFLED); this.picked(); };
    $("visuals-style").onchange = () => { this.style = $("visuals-style").value || null; if (this.film) { this.film.style = this.style; this.show(); } };
    $("visuals-facts").onchange = () => { if (!this.film) return; this.film.facts = this.facts(); this.film.drawCards(); this.show(); };
    $("visuals-length").onchange = () => { this.cutTo(); if (this.song) this.seek(this.range.from); };
    $("visuals-name").oninput = () => {
      if (!this.film) return;
      this.film.title = $("visuals-name").value.trim();
      this.film.drawCards();
      if (!this.playing && this.song) { this.position = this.range.from + (this.range.to - this.range.from <= 60 ? 1.2 : 2.8); this.show(); }   // where the title stands
    };
    const wave = $("visuals-wave");
    wave.onpointerdown = (event) => { if (this.song) this.seek((event.offsetX / wave.clientWidth) * this.song.duration); };
    wave.onkeydown = (event) => {
      const step = {ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5}[event.key];
      if (step && this.song) { event.preventDefault(); this.seek(this.now() + step); }
    };
    addEventListener("keydown", (event) => {
      if ($("visuals").hidden || event.target.matches("input,select,textarea")) return;
      if (event.key === "Escape") this.close();
      else if (event.key === " " && !event.target.matches("button,a")) { event.preventDefault(); this.toggle(); }
    });
    new ResizeObserver(() => this.drawWave()).observe(wave);
  }

  // ---- the choices beside the picture ----

  buildPanel() {
    const button = (text, act) => Object.assign(document.createElement("button"), {type: "button", textContent: text, onclick: act});
    // Texts carry their key, so a change of the page's language reaches them too.
    const label = (kind, key, settings) => {
      const node = Object.assign(document.createElement(kind), settings, {textContent: t(key)});
      node.dataset.i18n = key;
      return node;
    };
    $("visuals-ratio").replaceChildren(...Object.keys(RATIOS).map((ratio) => {
      const choice = button(ratio, () => { this.ratio = ratio; this.mark(); this.resize(); });
      choice.dataset.ratio = ratio; choice.dir = "ltr";
      return choice;
    }));
    this.ratio = "16:9";
    this.palette = null;
    $("visuals-palettes").replaceChildren(...[null, ...Object.keys(PALETTES)].map((name) => {
      const choice = button("", () => {
        this.palette = name; this.mark();
        if (this.film) { this.film.palette = name; this.show(); }
      });
      choice.dataset.palette = name || "";
      if (!name) choice.append(label("span", "visuals.colors.own"));
      else {
        choice.title = t(`visuals.palette.${name}`);
        choice.setAttribute("aria-label", choice.title);
        choice.dataset.i18nAttr = `title:visuals.palette.${name};aria-label:visuals.palette.${name}`;
        choice.append(...PALETTES[name].map((color) => { const chip = document.createElement("i"); chip.style.background = color; return chip; }));
      }
      return choice;
    }));
    const groups = new Map();
    THEMES.forEach((theme, i) => {
      if (!groups.has(theme.group)) {
        const title = label("h3", `visuals.group.${theme.group}`);
        const grid = Object.assign(document.createElement("div"), {className: "visuals-grid"});
        $("visuals-themes").append(title, grid);
        groups.set(theme.group, grid);
      }
      const tile = button("", () => this.pick(theme.id)), picture = document.createElement("i"), order = document.createElement("b");
      picture.style.backgroundPosition = `${(i % SPRITE) / (SPRITE - 1) * 100}% ${Math.floor(i / SPRITE) / (Math.ceil(THEMES.length / SPRITE) - 1) * 100}%`;
      tile.dataset.theme = theme.id;
      tile.append(picture, label("span", `visuals.theme.${theme.id}`), order);
      groups.get(theme.group).append(tile);
    });
    this.mark();
  }

  /** Show what is chosen. */
  mark() {
    for (const tile of $("visuals-themes").querySelectorAll("button")) {
      const place = this.picks.indexOf(tile.dataset.theme);
      tile.setAttribute("aria-pressed", place >= 0);
      tile.lastChild.textContent = place >= 0 && this.picks.length > 1 ? place + 1 : "";
    }
    for (const choice of $("visuals-ratio").children) choice.setAttribute("aria-pressed", choice.dataset.ratio === this.ratio);
    for (const choice of $("visuals-palettes").children) choice.setAttribute("aria-pressed", choice.dataset.palette === (this.palette || ""));
  }

  pick(id) {
    const place = this.picks.indexOf(id);
    if (place < 0) this.picks.push(id);
    else if (this.picks.length > 1) this.picks.splice(place, 1);
    this.picked(place < 0 ? id : null);
  }

  /** The themes changed: plan the film again, and show the new one where it comes in. */
  picked(added = this.picks[0]) {
    this.mark();
    if (!this.song) return;
    this.film.cuts = planCuts(this.song, this.picks, this.range);
    const cut = this.film.cuts.find(({theme}) => theme === added), {from, to} = this.range, short = to - from <= 60;
    if (cut && !this.playing) this.position = Math.min(to - (short ? 2.5 : 6), Math.max(from + (short ? 2.8 : 6.5), cut.time + 3));
    this.show();
  }

  /** The whole song, or its best part of the chosen length. */
  cutTo() {
    if (!this.song) return;
    const length = Number($("visuals-length").value);
    this.range = this.film.range = length ? highlight(this.song, length) : {from: 0, to: this.song.duration};
    this.film.cuts = planCuts(this.song, this.picks, this.range);
  }

  /** What made the song, for the line at the foot of the picture; empty when switched off or unknown. */
  facts() {
    const {tokens = 0, seed, seconds} = this.made || {};
    if (!$("visuals-facts").checked || !tokens) return "";
    const number = new Intl.NumberFormat(language);
    return [t("visuals.facts.tokens", {count: number.format(tokens)}), seed == null ? "" : `seed ${seed}`,
      // Worth saying only when the song took less time to make than it plays.
      seconds > 0 && seconds < this.song.duration ? t("visuals.facts.speed", {length: clock(this.song.duration), time: clock(seconds)}) : ""].filter(Boolean).join("  ·  ");
  }

  // ---- the song ----

  shows(id) { return !$("visuals").hidden && this.id === id; }

  async open(song) {
    this.close(false);
    const id = this.id = song.id;
    $("visuals-title").textContent = $("visuals-name").value = song.song?.title || "";
    $("visuals").hidden = false;
    document.body.classList.add("studio-open");
    this.onOpen?.();
    if (location.hash !== `#video=${id}`) history.replaceState(null, "", `#video=${id}`);
    const canvas = document.createElement("canvas");
    $("visuals-view").replaceChildren(canvas);
    try { this.film = new Film(canvas); } catch (error) {
      this.status(error.message === "WebGL 2" ? t("visuals.no_webgl") : error.message);
      return;
    }
    this.film.title = song.song?.title?.trim() || "";
    this.film.palette = this.palette;
    this.film.style = this.style || null;
    this.film.resize(this.ratio, PREVIEW, 1);
    canvas.addEventListener("webglcontextlost", () => { if (this.id === id && this.film) this.status(t("visuals.lost")); });
    this.status(t("visuals.reading"));
    try {
      const get = async (path) => {
        const response = await fetch(`/api/sessions/${id}/${path}`);
        if (!response.ok) throw new Error(await reason(response));
        return response;
      };
      // What the model wrote makes the Flash scene show the real thing; a film needs only the audio.
      const written = get("visuals").then((response) => response.json()).catch(() => ({}));
      const saved = get("video?info=1").then((response) => response.json()).catch(() => ({}));
      const bytes = await (await get("wav")).arrayBuffer();
      const recording = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(bytes);
      const model = await written;
      if (this.id !== id) return;
      const latent = latentOf(model), score = this.score(model.abc);
      const measured = await this.measure(recording, {width: this.film.widest, bpm: Number(song.options?.bpm) || 0, notes: score?.notes || [], latent});
      if (this.id !== id) return;
      this.recording = recording;
      const samples = recording.getChannelData(0), {shift, slope} = measured;
      this.film.setSong(measured, {
        tokens: model.tokens, latent, pcm: (time) => samples[Math.round(time * RATE)] || 0,
        // The score is shown only when the recording follows it, each note at the time it is heard.
        score: measured.notes && score ? {text: score.text, of: score.of, marks: score.marks.map((mark) => ({...mark, time: mark.time * (1 + slope) + shift}))} : null,
        facts: {caption: song.options?.caption?.trim().replace(/\s+/g, " "), title: song.song?.title || "", seed: song.options?.seed},
      });
      this.made = {tokens: model.tokens?.length, seed: song.options?.seed, seconds: model.seconds};
      await this.film.ready;
      if (this.id !== id) return;
      this.song = measured;
      this.cutTo();
      this.film.facts = this.facts();
      this.film.drawCards();
      this.position = Math.min(this.range.from + 8, (this.range.from + this.range.to) / 2);
      $("visuals-play").disabled = $("visuals-export").disabled = false;
      $("visuals-wave").setAttribute("aria-valuemax", Math.round(measured.duration));
      this.status("");
      this.show();
      this.position = this.range.from;
      this.drawWave();
      this.showSaved((await saved).video);
    } catch (error) { if (this.id === id) this.status(error.message); }
  }

  /** The written score: its notes in seconds, and which characters of the text are which note. */
  score(abc) {
    try {
      const text = withoutChords(abc), model = inspectABC(text, true);
      if (!model) return null;
      const marks = model.tracks.flatMap((voice) => voice.notes.map(({at, char, end, pitches}, i) => ({time: at * model.scale, char, end, rest: !pitches?.length, length: ((voice.notes[i + 1]?.at ?? at) - at) * model.scale})))
        .sort((x, y) => x.char - y.char), of = {};
      marks.forEach((mark, i) => { for (let c = mark.char; c < mark.end; c++) of[c] = i; });
      return {text, marks, of, notes: model.notes.filter((note) => Number.isFinite(note.pitch)).map(({time, length, pitch, track}) => ({time, length, pitch, track}))};
    } catch { return null; }
  }

  measure(recording, options) {
    const channels = Array.from({length: recording.numberOfChannels}, (_, c) => recording.getChannelData(c).slice());
    const worker = new Worker("/visuals-worker.js", {type: "module"});
    return new Promise((resolve, reject) => {
      worker.onmessage = ({data}) => data.song ? resolve(data.song) : reject(new Error(data.error));
      worker.onerror = (event) => reject(new Error(event.message || t("visuals.unreadable")));
      worker.postMessage({channels, rate: recording.sampleRate, options}, channels.map((channel) => channel.buffer));
    }).finally(() => worker.terminate());
  }

  close(leave = true) {
    this.job?.abort();
    this.pause();
    this.id = this.song = this.recording = this.range = this.made = null;
    this.position = 0;
    this.film?.close();
    this.film = null;
    $("visuals-view").replaceChildren();
    $("visuals-play").disabled = $("visuals-export").disabled = true;
    $("visuals-saved").hidden = true;
    $("visuals").hidden = true;
    this.status("");
    document.body.classList.remove("studio-open");
    if (leave && location.hash.startsWith("#video=")) history.replaceState(null, "", location.pathname + location.search);
  }

  status(text) { $("visuals-status").textContent = text; }

  // ---- playing ----

  now() {
    if (!this.playing) return this.position;
    const heard = this.context.currentTime - this.began - (this.context.outputLatency || 0);
    return Math.max(this.range.from, Math.min(this.range.to, this.position + heard));
  }

  toggle() { if (this.song && !this.job) this.playing ? this.pause() : this.play(); }

  async play() {
    this.onOpen?.();   // only one player sounds at a time
    this.context ||= new AudioContext({latencyHint: "playback"});
    await this.context.resume();
    if (!this.song || this.playing || this.job) return;
    if (this.position >= this.range.to - 0.05 || this.position < this.range.from) this.position = this.range.from;
    const source = this.source = new AudioBufferSourceNode(this.context, {buffer: this.recording});
    source.connect(this.context.destination);
    source.onended = () => { this.pause(); this.position = this.range?.to || 0; };
    this.began = this.context.currentTime;
    source.start(0, this.position, this.range.to - this.position);
    this.playing = true;
    this.times = [];
    $("visuals-play").dataset.icon = "pause";
    requestAnimationFrame((time) => this.frame(time));
  }

  pause() {
    if (!this.playing) return;
    this.position = this.now();
    this.playing = false;
    this.source.onended = null;
    this.source.stop();
    $("visuals-play").dataset.icon = "play";
  }

  seek(time) {
    if (this.job) return;
    const playing = this.playing;
    this.pause();
    this.position = Math.max(this.range.from, Math.min(this.range.to - 0.1, time));
    if (playing) this.play(); else this.show();
  }

  frame(time) {
    if (!this.playing) return;
    requestAnimationFrame((next) => this.frame(next));
    this.show();
    // Draw fewer pixels when the graphics card cannot keep up. The file is not affected.
    if (this.last && !document.hidden) this.times.push(time - this.last);
    this.last = time;
    if (this.times.length < 90) return;
    const middle = this.times.sort((a, b) => a - b)[45], {film} = this;
    this.times = [];
    if (middle > 24 && film.scale > 0.5 && this.cost() > 11) film.resize(this.ratio, PREVIEW, Math.max(0.5, film.scale - 0.15));
  }

  /** Milliseconds to draw one frame, including the graphics card's part. */
  cost() {
    const {gl} = this.film, pixel = new Uint8Array(4), from = performance.now();
    for (let i = 0; i < 3; i++) { this.film.draw(this.now()); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); }
    return (performance.now() - from) / 3;
  }

  resize() {
    if (!this.film) return;
    this.film.resize(this.ratio, PREVIEW);
    if (this.song) this.show();
  }

  show() {
    if (!this.song || this.job) return;
    try { this.film.draw(this.now()); } catch (error) { this.pause(); this.status(error.message); }
    this.drawWave();
  }

  drawWave() {
    const canvas = $("visuals-wave"), ratio = devicePixelRatio || 1;
    const width = canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio)), height = canvas.height = Math.round(canvas.clientHeight * ratio);
    const {song} = this;
    if (!song) { $("visuals-clock").textContent = "0:00 / 0:00"; return; }
    const page = canvas.getContext("2d"), time = this.now(), step = Math.max(2, Math.round(3 * ratio));
    for (let x = 0; x < width; x += step) {
      const at = x / width, level = Math.max(ratio, song.wave[Math.floor(at * song.wave.length)] * height * 0.94);
      const when = at * song.duration, inside = !this.range || (when >= this.range.from && when <= this.range.to);
      page.fillStyle = !inside ? "#2c2e35" : when <= time ? "#ff8f3f" : "#565a66";
      page.fillRect(x, (height - level) / 2, step - ratio, level);
    }
    page.fillStyle = "rgb(255 255 255 / .55)";
    for (const start of song.sections.slice(1)) page.fillRect(start / song.duration * width, 0, ratio, height);
    $("visuals-clock").textContent = `${clock(time)} / ${clock(song.duration)}`;
    canvas.setAttribute("aria-valuenow", Math.round(time));
    canvas.setAttribute("aria-valuetext", clock(time));
  }

  // ---- the file ----

  showSaved(bytes) {
    const link = $("visuals-saved");
    link.hidden = !bytes;
    if (!bytes) return;
    link.href = `/api/sessions/${this.id}/video`;
    link.textContent = t("visuals.saved", {size: megabytes(bytes)});
  }

  async export() {
    this.pause();
    const {film, recording, id} = this, [short, fps] = $("visuals-quality").value.split("x").map(Number);
    const [width, height] = frameSize(this.ratio, short), job = this.job = new AbortController(), {signal} = job;
    const panel = $("visuals").querySelector(".visuals-panel"), scale = film.scale;
    const post = async (query, body) => {
      const response = await fetch(`/api/sessions/${id}/video?${query}`, {method: "POST", body, headers: {"Content-Type": "application/octet-stream"}});
      if (!response.ok) throw new Error(await reason(response));
    };
    panel.inert = true;
    $("visuals-export").textContent = t("visuals.cancel");
    $("visuals-play").disabled = $("visuals-quality").disabled = $("visuals-length").disabled = true;
    const from = performance.now();
    let message = "";
    try {
      if (!await encoders({width, height, fps})) throw new Error(t("visuals.no_encoder"));
      film.resize(this.ratio, short, 1);
      const channels = [0, recording.numberOfChannels - 1].map((c) => recording.getChannelData(c));
      const file = await exportFilm({
        film, channels, fps, signal, range: this.range, send: (at, bytes) => post(`at=${at}`, bytes),
        progress: (done) => {
          const left = done > 0.03 ? (performance.now() - from) / 1000 * (1 - done) / done : 0;
          this.status(left ? t("visuals.exporting_left", {percent: Math.floor(done * 100), time: clock(left)}) : t("visuals.exporting", {percent: Math.floor(done * 100)}));
          this.position = this.range.from + done * (this.range.to - this.range.from);
          this.drawWave();
        },
      });
      await post(`finish=${file.bytes}`);
      message = t("visuals.done", {size: megabytes(file.bytes), time: clock((performance.now() - from) / 1000)});
      this.showSaved(file.bytes);
      $("visuals-saved").click();
    } catch (error) {
      if (!signal.aborted) message = t("visuals.failed", {error: error.message});
      post("cancel=1").catch(() => {});
    }
    this.job = null;
    panel.inert = false;
    $("visuals-export").textContent = t("visuals.export");
    $("visuals-quality").disabled = $("visuals-length").disabled = false;
    if (this.id !== id) return;
    $("visuals-play").disabled = false;
    this.position = this.range.from;
    film.resize(this.ratio, PREVIEW, scale);
    this.show();
    this.status(message);
  }
}
