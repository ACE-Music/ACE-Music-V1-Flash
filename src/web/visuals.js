// Music videos of a library song: choose themes, watch them with the song, save an MP4.
// Everything is drawn from the song by the graphics card (visuals-gl.js); no video model runs.
import {serverText, t} from "/i18n.js";
import {Film, PALETTES, RATIOS, planCuts} from "/visuals-gl.js";
import {choose} from "/visuals-pictures.js";
import {clock, factsLine, highlight, megabytes, readSong, writeVideo} from "/visuals-song.js";
import {THEMES} from "/visuals-themes.js";

const $ = (id) => document.getElementById(id);
const PREVIEW = 720;        // the shorter side of the preview, in pixels
const SHUFFLED = 5;         // themes in a random mix
const SPRITE = 8;           // pictures in a row of visuals-themes.jpg

/** Different themes in random order. */
export function shuffled(ids, count, random = Math.random) {
  const left = [...ids], out = [];
  while (left.length && out.length < count) out.push(...left.splice(Math.floor(random() * left.length), 1));
  return out;
}

/** Where a theme's picture is in visuals-themes.jpg. */
export function thumbOf(id) {
  const i = THEMES.findIndex((theme) => theme.id === id);
  return `${(i % SPRITE) / (SPRITE - 1) * 100}% ${Math.floor(i / SPRITE) / (Math.ceil(THEMES.length / SPRITE) - 1) * 100}%`;
}

export class Visuals {
  /** `setup(song)` opens the cover window, where the picture model is downloaded. */
  constructor({onOpen, setup, onClose, problem} = {}) {
    Object.assign(this, {onOpen, setup, onClose, problem});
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
    // Pictures drawn or chosen in the cover window belong to this film too.
    $("pictures").addEventListener("close", () => this.refreshPictures());
    addEventListener("keydown", (event) => {
      if ($("visuals").hidden || document.querySelector("dialog[open]") || event.target.matches("input,select,textarea")) return;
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
      const choice = button(ratio, () => { this.ratio = ratio; this.mark(); this.resize(); this.showPictures(); });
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
    THEMES.forEach((theme) => {
      if (!groups.has(theme.group)) {
        const title = label("h3", `visuals.group.${theme.group}`);
        const grid = Object.assign(document.createElement("div"), {className: "visuals-grid"});
        $("visuals-themes").append(title, grid);
        if (theme.group === "own") {
          const draw = Object.assign(label("button", "visuals.pictures.draw"), {id: "visuals-draw", type: "button", onclick: () => this.drawPictures()});
          $("visuals-themes").append(draw, Object.assign(label("p", "visuals.pictures.hint"), {id: "visuals-draw-note", className: "hint"}));
        }
        groups.set(theme.group, grid);
      }
      const tile = button("", () => this.pick(theme.id)), picture = document.createElement("i"), order = document.createElement("b");
      picture.style.backgroundPosition = thumbOf(theme.id);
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
    return $("visuals-facts").checked ? factsLine(this.made, this.song?.duration) : "";
  }

  // ---- the song ----

  shows(id) { return !$("visuals").hidden && this.id === id; }

  /** `choice` is what the Visuals tab has chosen already: themes, shape and length. */
  async open(song, choice) {
    if (choice) { this.picks = choice.picks; this.ratio = choice.ratio; $("visuals-length").value = choice.length; this.mark(); }
    this.close(false);
    const id = this.id = song.id;
    this.opened = song;
    $("visuals-title").textContent = $("visuals-name").value = song.song?.title || "";
    this.from = document.activeElement;
    $("visuals").hidden = false;
    document.body.classList.add("studio-open");
    $("visuals-close").focus({preventScroll: true});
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
    canvas.addEventListener("webglcontextlost", () => {
      if (this.id !== id || !this.film) return;
      this.pause();
      $("visuals-play").disabled = $("visuals-export").disabled = true;
      this.status(t("visuals.lost"));
    });
    this.status(t("visuals.reading"));
    try {
      const saved = fetch(`/api/sessions/${id}/video?info=1`).then((response) => response.json()).catch(() => ({}));
      const read = await readSong(song, this.film.widest);
      if (this.id !== id) return;
      this.recording = read.recording;
      this.film.setSong(read.measured, read.model);
      this.made = read.made;
      await this.film.ready;
      this.cover = song.song?.cover;
      this.pictures = await this.readPictures().catch(() => null);
      if (this.id !== id) return;
      await this.showPictures();
      if (this.id !== id) return;
      this.song = read.measured;
      this.cutTo();
      this.film.facts = this.facts();
      this.film.drawCards();
      this.position = Math.min(this.range.from + 8, (this.range.from + this.range.to) / 2);
      $("visuals-play").disabled = $("visuals-export").disabled = this.lost();
      $("visuals-wave").setAttribute("aria-valuemax", Math.round(read.measured.duration));
      this.status(this.lost() ? t("visuals.lost") : "");
      this.show();
      this.position = this.range.from;
      this.drawWave();
      this.showSaved((await saved).video);
    } catch (error) { if (this.id === id) this.status(error.message); }
  }

  // ---- the song's own pictures, for the themes made of them ----

  async readPictures(body, path = "") {
    const response = await fetch(`/api/sessions/${this.id}/pictures${path}`, body && {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)});
    const reply = await response.json();
    if (!response.ok) throw new Error(serverText(reply.error));
    return reply;
  }

  async refreshPictures() {
    const {id} = this;
    if (!this.song || this.job) return;
    try {
      const [pictures, song] = await Promise.all([this.readPictures(), fetch(`/api/sessions/${id}`).then((response) => response.json())]);
      if (this.id !== id) return;
      this.pictures = pictures;
      this.cover = song.song?.cover || this.cover;
      if (!this.job) await this.showPictures();
    } catch { /* the pictures already shown stay */ }
  }

  /** Load the pictures that suit the film's shape. Those already shown stay when one does not load. */
  async showPictures() {
    const {film, id} = this;
    if (!film) return;
    const urls = choose(this.pictures?.pictures || [], {"16:9": 1, "9:16": -1}[this.ratio] || 0, this.cover);
    const key = urls.join();
    if (key !== this.pictured) {
      const images = (await Promise.all(urls.map(async (url) => { const image = new Image(); image.src = url; try { await image.decode(); return image; } catch { return null; } }))).filter(Boolean);
      if (this.id !== id || this.film !== film) return;
      this.pictured = key;
      film.setPictures(images);
      this.show();
    }
    this.followPictures();
  }

  /** The button under the picture themes, and the next look at a drawing that is running. */
  followPictures() {
    clearTimeout(this.drawing);
    const state = this.pictures, running = Boolean(state && state.status !== "idle"), note = $("visuals-draw-note");
    $("visuals-draw").dataset.i18n = running ? "pictures.stop" : "visuals.pictures.draw";
    $("visuals-draw").textContent = t($("visuals-draw").dataset.i18n);
    delete note.dataset.i18n;
    if (running) note.textContent = state.status === "waiting" ? t("pictures.waiting") : t("pictures.drawing", {n: Math.min(state.done + 1, state.total), total: state.total});
    else if (state?.error) note.textContent = t("pictures.failed", {error: serverText(state.error.replace(/^The picture could not be drawn: /, ""))});
    else { note.dataset.i18n = "visuals.pictures.hint"; note.textContent = t("visuals.pictures.hint"); }
    if (!running || $("visuals").hidden) return;
    const {id} = this;
    this.drawing = setTimeout(async () => {
      try {
        const next = await this.readPictures();
        if (this.id !== id) return;
        this.pictures = next;
        await this.showPictures();
      } catch { this.followPictures(); }
    }, 900);
  }

  async drawPictures() {
    if (!this.song || this.job) return;
    const {id} = this;
    try {
      if (this.pictures && this.pictures.status !== "idle") this.pictures = await this.readPictures({}, "/cancel");
      else {
        const response = await fetch("/api/pictures");
        if (!response.ok) throw new Error(t("error.request", {status: response.status}));
        const overview = await response.json();
        if (this.id !== id) return;
        if (!overview.supported || !overview.engine || !overview.models.some((model) => model.installed)) { this.setup?.(this.opened); return; }
        const shape = {"16:9": "wide", "9:16": "tall"}[this.ratio] || "square", style = this.pictures?.pictures[0]?.style;
        this.pictures = await this.readPictures({count: 6, shape, ...style && {style}});
        if (!this.picks.some((pick) => THEMES.find((theme) => theme.id === pick).group === "own")) { this.picks = ["still"]; this.picked("still"); }
      }
      if (this.id === id) await this.showPictures();
    } catch (error) {
      // A TypeError is a fetch that reached nobody.
      if (this.id === id) $("visuals-draw-note").textContent = error instanceof TypeError ? t("error.service_gone") : error.message;
    }
  }

  close(leave = true) {
    this.job?.abort();
    clearTimeout(this.drawing);
    this.pictures = this.pictured = this.cover = null;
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
    if (leave) this.onClose?.();
    if (leave) this.from?.focus?.({preventScroll: true});
    if (leave && location.hash.startsWith("#video=")) history.replaceState(null, "", location.pathname + location.search);
  }

  status(text) { $("visuals-status").textContent = text; }

  // ---- playing ----

  now() {
    if (!this.playing) return this.position;
    const heard = this.context.currentTime - this.began - (this.context.outputLatency || 0);
    return Math.max(this.range.from, Math.min(this.range.to, this.position + heard));
  }

  /** The graphics card stopped drawing; only opening the page again helps. */
  lost() { return Boolean(this.film?.gl.isContextLost()); }

  toggle() { if (this.song && !this.job && (this.playing || !this.lost())) this.playing ? this.pause() : this.play(); }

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
    this.last = 0;
    $("visuals-play").dataset.icon = "pause";
    this.drawn = requestAnimationFrame((time) => this.frame(time));
  }

  pause() {
    if (!this.playing) return;
    this.position = this.now();
    this.playing = false;
    cancelAnimationFrame(this.drawn);       // or a seek would leave this loop running beside its own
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
    this.drawn = requestAnimationFrame((next) => this.frame(next));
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
    const job = this.job = new AbortController(), {signal} = job;
    const panel = $("visuals").querySelector(".visuals-panel"), scale = film.scale;
    panel.inert = true;
    $("visuals-export").textContent = t("visuals.cancel");
    $("visuals-play").disabled = $("visuals-quality").disabled = $("visuals-length").disabled = true;
    const from = performance.now();
    let message = "";
    try {
      const bytes = await writeVideo({
        id, film, recording, ratio: this.ratio, short, fps, signal, range: this.range,
        progress: (done) => {
          const left = done > 0.03 ? (performance.now() - from) / 1000 * (1 - done) / done : 0;
          this.status(left ? t("visuals.exporting_left", {percent: Math.floor(done * 100), time: clock(left)}) : t("visuals.exporting", {percent: Math.floor(done * 100)}));
          this.position = this.range.from + done * (this.range.to - this.range.from);
          this.drawWave();
        },
      });
      message = t("visuals.done", {size: megabytes(bytes), time: clock((performance.now() - from) / 1000)});
      this.showSaved(bytes);
      $("visuals-saved").click();
    } catch (error) {
      if (!signal.aborted) this.problem?.(message = t("visuals.failed", {error: error.message}));
    }
    this.job = null;
    panel.inert = false;
    $("visuals-export").textContent = t("visuals.export");
    $("visuals-quality").disabled = $("visuals-length").disabled = false;
    if (this.id !== id) return;
    const lost = film.gl.isContextLost();
    $("visuals-play").disabled = $("visuals-export").disabled = lost;
    this.position = this.range.from;
    film.resize(this.ratio, PREVIEW, scale);
    this.show();
    this.status(message);
  }
}
