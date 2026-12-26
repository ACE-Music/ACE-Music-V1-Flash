// The editor: a project of many tracks with sound, pictures, themes and texts. project-edit.js holds
// what a change means, project-sound.js and project-picture.js play and draw it, project-lanes.js is
// its timeline, project-save.js keeps it. This file joins them and has the panels around them.
import {serverText, t} from "/i18n.js";
import {History, RATE, SHAPES, addTrack, clipOf, endOf, lengthOf, newId, newProject, onTrack, paste, place, remove, removeTrack, setClips, setSpeed, setTrack, split, together, trackOf, unlink} from "/project-edit.js";
import {Playback, Sounds, render} from "/project-sound.js";
import {Files, Screen} from "/project-picture.js";
import {lyricClips} from "/project-text.js";
import {Lanes, clock} from "/project-lanes.js";
import {Keeper, createProject, deleteProject, listProjects} from "/project-save.js";
import {trackLabel as stemName} from "/studio.js";
import {Panel, icon} from "/project-panel.js";

const PIECE = 8 << 20;
const ENDINGS = {jpeg: "jpg", m4v: "mp4", oga: "ogg"};
const KIND = {png: "image", jpg: "image", webp: "image", gif: "image", avif: "image", mp4: "video", webm: "video", mov: "video", mkv: "video", wav: "audio", mp3: "audio", m4a: "audio", aac: "audio", ogg: "audio", opus: "audio", flac: "audio"};
export const ACCEPTED = Object.keys(KIND).map((ending) => `.${ending}`).join();

const el = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };
const get = async (path, body) => {
  const response = await fetch(path, body === undefined ? {} : {method: "POST", body: JSON.stringify(body), headers: {"Content-Type": "application/json"}}).catch(() => { throw new Error(t("error.service_gone")); });
  if (!response.ok) throw new Error(serverText((await response.json().catch(() => ({}))).error || response.statusText));
  return response.json();
};

export class Editor {
  constructor({problem = () => {}, onOpen = () => {}, onClose = () => {}} = {}) {
    Object.assign(this, {problem, onOpen, onClose, project: null, selected: new Set(), track: null, snap: true, loop: null, strips: new Map(), copies: []});
    this.build();
  }

  // ---- the page ----

  build() {
    const button = (name, title, act, props = {}) => el("button", {type: "button", className: "tool", title, innerHTML: icon(name), onclick: act, ...props, ariaLabel: title});
    this.root = el("section", {id: "project", hidden: true, ariaLabel: t("project.title")});
    this.name = el("input", {type: "text", className: "project-name", maxLength: 80, placeholder: t("project.untitled"), ariaLabel: t("project.name")});
    this.name.onchange = () => this.commit({...this.project, name: this.name.value.trim()}, t("project.note.name"));
    this.name.onkeydown = (event) => { if (event.key === "Enter") this.name.blur(); };
    this.state = el("span", {className: "project-state", role: "status"});
    this.undo = button("undo", t("visuals.undo"), () => this.step(-1)); this.redo = button("redo", t("visuals.redo"), () => this.step(1));
    this.save = el("button", {type: "button", className: "primary", textContent: t("project.export"), onclick: () => this.askExport()});
    const top = el("header", {className: "project-top"}, button("back", t("project.back"), () => this.close()), this.name, this.state, el("i", {className: "gap"}), this.undo, this.redo, this.save);
    this.stage = el("div", {className: "project-stage"});
    this.canvas = el("canvas", {ariaLabel: t("project.picture")}); this.stage.append(this.canvas);
    this.frame = el("i", {className: "project-frame", hidden: true}); this.stage.append(this.frame);
    this.toast = el("p", {className: "project-toast", role: "status"}); this.stage.append(this.toast);
    this.playing = button("play", t("studio.play"), () => this.toggle(), {className: "round"});
    this.clock = el("span", {className: "figures"});
    this.cut = button("split", t("visuals.split"), () => this.split());
    this.bin = button("bin", t("project.remove"), () => this.remove());
    this.magnet = button("magnet", t("project.snap"), () => { this.snap = !this.snap; this.magnet.ariaPressed = this.snap; }); this.magnet.ariaPressed = true;
    this.looping = button("loop", t("project.loop"), () => this.setLoop(this.loop ? null : this.around()));
    const bar = el("div", {className: "project-bar"}, this.playing, this.clock, el("i", {className: "rule"}), this.cut, this.bin, this.looping, this.magnet, el("i", {className: "gap"}),
      button("minus", t("visuals.farther"), () => this.lanes.zoomTo(this.lanes.zoom / 1.5)), button("fit", t("project.fit"), () => this.lanes.fit()), button("plus", t("visuals.closer"), () => this.lanes.zoomTo(this.lanes.zoom * 1.5)));
    this.time = el("div", {className: "lanes"});
    this.shelf = el("aside", {className: "project-shelf"}); this.facts = el("aside", {className: "project-facts"});
    this.root.append(top, this.shelf, this.stage, this.facts, el("div", {className: "project-deck"}, bar, this.time));
    this.input = el("input", {type: "file", multiple: true, accept: ACCEPTED, hidden: true, onchange: () => { this.addFiles([...this.input.files]); this.input.value = ""; }});
    this.root.append(this.input);
    document.body.append(this.root);
    this.panel = new Panel(this);
    this.canvas.onpointerdown = (event) => this.hold(event);
    this.root.onkeydown = (event) => this.key(event);
    this.root.tabIndex = -1;
    new ResizeObserver(() => this.redraw(true)).observe(this.stage);
  }

  say(text, lasting = false) { clearTimeout(this.quiet); this.toast.textContent = text || ""; if (text && !lasting) this.quiet = setTimeout(() => { this.toast.textContent = ""; }, 5000); }
  fail(error) { if (error?.name !== "AbortError") this.say(serverText(error?.message || String(error))); }

  async open(id) {
    this.onOpen();
    if (this.project) await this.close(true);
    this.root.hidden = false; document.documentElement.classList.add("project-open");
    this.say(t("project.opening"), true);
    try {
      this.id = id;
      this.keeper = new Keeper(id, {changed: (project, changes, lost) => this.taken(project, changes, lost), state: (state, error) => { this.state.textContent = t(`project.state.${state}`); this.state.dataset.state = state; if (error) this.fail(error); }});
      const project = await this.keeper.open();
      this.sounds = new Sounds();
      this.files = new Files(() => this.redraw());
      this.playback = new Playback(this.sounds, {ended: () => this.show(), failed: (error) => this.fail(error), waiting: (on) => this.root.toggleAttribute("data-waiting", on)});
      this.themes = new Map();
      this.screen = new Screen(this.canvas, {files: this.files, theme: (clip, at) => this.theme(clip, at)});
      this.lanes = new Lanes(this.time, {
        state: () => ({project: this.project, selected: this.selected, time: this.playback.time, loop: this.loop, snap: this.snap}),
        act: {change: (next, done) => done ? this.commit(next, t("project.note.move")) : this.preview(next), select: (ids) => this.select(ids), seek: (time) => this.seek(time), loop: (range) => this.setLoop(range), head: (track, node) => this.panel.head(track, node), drop: (event, time, track) => this.drop(event, time, track)},
        label: (clip) => this.label(clip), shape: (source, again) => this.sounds.shape(source, again), strip: (clip, draw, room) => this.strip(clip, draw, room),
      });
      this.history = new History(); this.selected = new Set(); this.track = null; this.loop = null;
      this.project = project; this.kept = project;
      this.show(true);
      this.lanes.fit();
      this.say("");
      history.replaceState(null, "", `#project=${id}`);
      this.root.focus({preventScroll: true});
      this.tick();
    } catch (error) { this.fail(error); }
  }

  async close(again = false) {
    cancelAnimationFrame(this.ticking);
    this.making?.abort();
    this.playback?.close();
    await this.keeper?.close();
    this.screen?.close(); this.files?.close(); this.lanes?.close();
    for (const {film} of this.themes?.values() || []) film?.close();
    // A lost context stays lost on its canvas.
    const fresh = el("canvas", {ariaLabel: t("project.picture")});
    fresh.onpointerdown = (event) => this.hold(event);
    this.canvas.replaceWith(fresh); this.canvas = fresh;
    this.time.replaceChildren(); this.strips.clear();
    this.project = this.keeper = this.playback = this.screen = this.files = this.lanes = null;
    if (again) return;
    this.root.hidden = true; document.documentElement.classList.remove("project-open");
    history.replaceState(null, "", location.pathname + location.search);
    this.onClose();
  }

  pause() { if (this.playback?.playing) { this.playback.pause(); this.show(); } }

  // ---- changes ----

  /** Show a project that is not kept yet: a clip while it is dragged. */
  preview(next) { this.project = next; this.playback.set(next); this.lanes.draw(); this.redraw(); }

  /** Keep a change. `merge` joins the steps of one slider. */
  commit(next, note, merge = null) {
    if (!next) return;
    const before = this.kept;
    if (this.history.add(before, next, merge)) this.keeper.save(next, note);
    this.kept = this.project = next;
    this.show();
  }

  step(by) {
    const next = this.history.move(this.kept, by);
    if (!next) { this.show(); return; }
    this.kept = this.project = next;
    this.keeper.save(next, t(by < 0 ? "visuals.undo" : "visuals.redo"));
    this.show();
  }

  /** Others have changed the project. */
  taken(project, changes, lost) {
    this.kept = this.project = project;
    this.show();
    const last = changes.at(-1);
    if (lost) this.say(t("project.lost"));
    else if (last) {
      this.say(t("project.changed", {name: last.by, note: last.note || t("project.note.other")}));
      for (const id of Object.keys(last.patch.clips || {})) this.lanes.nodes.get(id)?.animate?.([{outline: "2px solid #4ade80"}, {outline: "2px solid transparent"}], 1800);
    }
  }

  select(ids, track = null) { this.selected = ids; this.track = track; this.panel.facts(); this.lanes.draw(); this.bar(); this.outline(); }

  show(first = false) {
    const {project} = this;
    for (const id of this.selected) if (!clipOf(project, id)) this.selected.delete(id);
    if (document.activeElement !== this.name) this.name.value = project.name;
    this.playback.set(project);
    this.panel.facts(); if (first) this.panel.shelf();
    this.bar(); this.lanes.draw(); this.redraw(first);
  }

  bar() {
    const {playing, length} = this.playback;
    this.undo.disabled = !this.history.canUndo; this.redo.disabled = !this.history.canRedo;
    if (this.playing.dataset.icon !== String(playing)) { this.playing.dataset.icon = String(playing); this.playing.innerHTML = icon(playing ? "pause" : "play"); this.playing.title = this.playing.ariaLabel = t("studio.play"); }
    this.bin.disabled = !this.selected.size; this.cut.disabled = this.save.disabled = !length; this.playing.disabled = !length;
    this.looping.ariaPressed = Boolean(this.loop);
    this.clock.textContent = `${clock(this.playback.time)} / ${clock(length, 0)}`;
  }

  // ---- time ----

  tick() {
    this.ticking = requestAnimationFrame(() => {
      if (!this.project) return;
      if (this.playback.playing) {
        const {time} = this.playback;
        this.lanes.mark(time); this.lanes.follow(time); this.bar(); this.panel.meters();
        this.screen.draw(this.project, time, {playing: true});
      } else if (this.stale) { this.stale = false; this.paint(); }
      this.tick();
    });
  }

  redraw(size = false) { if (!this.project) return; if (size) this.fitCanvas(); this.stale = true; }
  paint() { this.screen.draw(this.project, this.playback.time); this.outline(); }

  fitCanvas() {
    const {clientWidth, clientHeight} = this.stage, {width, height} = this.project, scale = Math.min((clientWidth - 40) / width, (clientHeight - 24) / height);
    if (!(scale > 0)) return;
    const wide = Math.round(width * scale);
    this.canvas.style.width = `${wide}px`; this.canvas.style.height = `${Math.round(height * scale)}px`;
    this.screen.resize(this.project, Math.min(width, wide * Math.min(2, devicePixelRatio || 1)));
  }

  async toggle() { if (this.playback.playing) this.playback.pause(); else if (this.playback.length) await this.playback.play(this.playback.at >= this.playback.length ? 0 : undefined); this.panel.meters(); this.bar(); this.redraw(); }
  seek(time) { this.playback.seek(time); this.lanes.mark(this.playback.time); this.bar(); this.redraw(); }
  setLoop(range) { this.loop = range && range.to > range.from ? range : null; this.playback.setLoop(this.loop); this.bar(); this.lanes.draw(); }
  /** What a loop is set around: the selected clips, or four seconds from here. */
  around() {
    const clips = this.project.clips.filter(({id}) => this.selected.has(id)), {time} = this.playback;
    return clips.length ? {from: Math.min(...clips.map(({start}) => start)), to: Math.max(...clips.map(endOf))} : {from: time, to: Math.min(this.playback.length, time + 4 * RATE)};
  }

  // ---- edits ----

  split() {
    const {time} = this.playback, chosen = this.selected.size ? together(this.project, this.selected) : null, {project, right} = split(this.project, time, chosen);
    if (!right.size) { this.say(t("project.split.none")); return; }
    if (this.selected.size) this.selected = new Set(right);
    this.commit(project, t("project.note.split"));
  }
  /** Drop what lies before (-1) or after (1) the playhead of the clips under it. */
  chop(side) {
    const {time} = this.playback, ids = this.selected.size ? together(this.project, this.selected) : null, {project, right} = split(this.project, time, ids);
    if (!right.size) return;
    const left = new Set(project.clips.filter((clip) => endOf(clip) === time && [...right].some((id) => clipOf(project, id).track === clip.track)).map(({id}) => id));
    this.commit(remove(project, side < 0 ? left : right, {ripple: side < 0}), t("project.note.split"));
  }
  remove(ripple = false) { if (this.selected.size) this.commit(remove(this.project, together(this.project, this.selected), {ripple}), t("project.note.remove")); }
  copy() { this.copies = this.project.clips.filter(({id}) => together(this.project, this.selected).has(id)); }
  paste(time = this.playback.time) { if (!this.copies.length) return; const {project, ids} = paste(this.project, this.copies, time); this.selected = ids; this.commit(project, t("project.note.add")); }
  change(change, merge) { this.commit(setClips(this.project, this.selected, change), t("project.note.look"), merge && `${merge} ${[...this.selected].join()}`); }
  speed(value) { let next = this.project; for (const id of together(this.project, this.selected)) next = setSpeed(next, id, value); this.commit(next, t("project.note.speed"), `speed ${[...this.selected].join()}`); }
  unlink() { this.commit(unlink(this.project, this.selected), t("project.note.look")); }
  setTrack(id, change, merge) { this.commit(setTrack(this.project, id, change), t("project.note.track"), merge && `${merge} ${id}`); }
  addTrack(kind) { this.commit(addTrack(this.project, kind).project, t("project.note.track")); }
  removeTrack(id) { const next = removeTrack(this.project, id); if (next === this.project) this.say(t("project.track.last")); else { this.track = null; this.commit(next, t("project.note.track")); } }
  shape(name) { const [width, height] = SHAPES[name]; this.commit({...this.project, width, height}, t("project.note.shape")); this.redraw(true); }

  add(source, options = {}) {
    const {project, clip} = place(this.project, source, {start: this.playback.time, ...options});
    this.selected = new Set([clip.id]);
    this.commit(project, t("project.note.add"));
    return clip;
  }

  // ---- what there is to add ----

  label({source}) {
    if (source.kind === "text") return source.text.replace(/\s+/g, " ") || t("project.text");
    if (source.kind === "theme") return t(`visuals.theme.${source.id}`);
    if (source.kind === "stem") return `${stemName(source.stem)} · ${source.name || ""}`;
    return source.name || t(`project.kind.${source.kind}`);
  }

  async addSong(song, options) {
    const source = await songSource(song);
    if (!this.project.name && !this.project.clips.length) this.project = {...this.project, name: source.name};
    this.add(source, options);
  }

  /** Put a song's stems, each on a track of its own, in the place of its clips. */
  async stems(clip) {
    const state = await get(`/api/sessions/${clip.source.id}/stems`);
    if (!state.stems?.length) { this.say(t("project.stems.none")); return; }
    let next = this.project;
    const at = next.tracks.findIndex(({id}) => id === clip.track), ids = new Set(), tracks = [];
    for (const stem of state.stems.filter(({derived}) => !derived)) {
      const made = addTrack(next, "sound", {name: stemName(stem.name)}), {id, start, length, from, source, track, link, ...more} = clip;
      next = made.project;
      const put = place(next, {kind: "stem", id: source.id, stem: stem.name, name: source.name, url: stem.url, gain: 1 / (state.scale || 1), length: source.length}, {...more, start, length, from, track: made.track.id});
      next = put.project; ids.add(put.clip.id); tracks.push(made.track.id);
    }
    next = remove(next, new Set([clip.id]));
    // The stems lie where the song was; its own track goes when nothing else is on it.
    const own = trackOf(next, clip.track), rest = next.tracks.filter(({id}) => !tracks.includes(id));
    rest.splice(at, 0, ...tracks.map((id) => trackOf(next, id)));
    next = {...next, tracks: rest.filter(({id}) => id !== own.id || onTrack(next, id).length)};
    this.selected = new Set();
    this.commit(next, t("project.note.stems"));
  }

  async lyrics(clip) {
    const state = await get(`/api/sessions/${clip.source.id}/stems`), names = (state.stems || []).map(({name}) => name).filter((name) => name.startsWith("vocals"));
    let found = null;
    for (const name of names) { found = await get(`/api/sessions/${clip.source.id}/stems/${name}/lyrics`).catch(() => null); if (found?.lines?.length) break; }
    if (!found?.lines?.length) { this.say(t("project.lyrics.none")); return; }
    const made = addTrack(this.project, "text", {name: t("project.lyrics")});
    let next = made.project;
    for (const {source, ...more} of lyricClips(found, clip)) next = place(next, source, {...more, y: 0.34, track: made.track.id}).project;
    this.commit(next, t("project.lyrics"));
  }

  async addFiles(files, options = {}) {
    let time = options.start ?? this.playback.time;
    for (const file of files) {
      const last = file.name.toLowerCase().split(".").pop(), ending = ENDINGS[last] || last, kind = KIND[ending];
      if (!kind) { this.say(t("project.file.unknown", {name: file.name})); continue; }
      const name = `${Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("")}.${ending}`, address = `/api/projects/${this.id}/media?file=${name}`;
      const post = async (query, body) => { const response = await fetch(`${address}&${query}`, {method: "POST", body}); if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || response.statusText); };
      try {
        for (let at = 0; at < file.size; at += PIECE) { this.say(t("project.file.adding", {name: file.name, percent: Math.round(at / file.size * 100)}), true); await post(`at=${at}`, file.slice(at, at + PIECE)); }
        await post(`finish=${file.size}`);
        const clip = await this.addMedia({url: address, kind, name: file.name}, {...options, start: time});
        time = endOf(clip);
        this.say("");
      } catch (error) { post("cancel=1").catch(() => {}); this.fail(error); }
    }
    this.panel.shelf();
  }

  /** Put a file on the timeline; a video brings its sound along on a track below. */
  async addMedia({url, kind, name, length}, {start = this.playback.time, track} = {}) {
    if (kind === "image") return this.add({kind, url, name}, {start, track});
    let facts = {};
    if (!length) { facts = await this.files.video(url).catch(() => ({})); length = Math.round((facts.seconds || 0) * RATE); }
    if (!length) throw new Error(t("visuals.media.unreadable"));
    if (kind === "audio" || !facts.width) return this.add({kind: "audio", url, name, length}, {start, track});
    const link = facts.sound ? newId() : undefined, {project, clip} = place(this.project, {kind, url, name, length, width: facts.width, height: facts.height}, {start, track, ...link && {link}});
    const next = link ? place(project, {kind: "audio", url, name, length}, {start: clip.start, link}).project : project;
    this.selected = new Set([clip.id]);
    this.commit(next, t("project.note.add"));
    return clip;
  }

  drop(event, start, track) {
    const kept = event.dataTransfer.getData("application/x-ace-source");
    if (kept) this.panel.put(JSON.parse(kept), {start, track});
    else if (event.dataTransfer.files.length) this.addFiles([...event.dataTransfer.files], {start, track});
  }

  // ---- themes ----

  /** The song a theme moves to: the one it names, or the first that plays while it is seen. */
  songOf(clip) {
    const songs = this.project.clips.filter(({source}) => source.kind === "song" || source.kind === "stem");
    return songs.find((one) => one.start < endOf(clip) && endOf(one) > clip.start) || songs[0] || null;
  }

  theme(clip, at) {
    const song = this.songOf(clip), key = song?.source.id || "";
    let entry = this.themes.get(key);
    if (!entry) {
      this.themes.set(key, entry = {film: null});
      entry.ready = (async () => {
        const [{Film}, {readSong, silentSong}] = await Promise.all([import("/visuals-gl.js"), import("/visuals-song.js")]);
        const film = new Film(document.createElement("canvas"));
        try {
          const read = key ? await readSong({id: key, options: (await get(`/api/sessions/${key}`)).options}, film.widest) : await silentSong(film.widest);
          film.setSong(read.measured, read.model);
          await film.ready;
          entry.film = film;
          this.redraw();
        } catch (error) { film.close(); throw error; }
      })();
      entry.ready.catch((error) => { entry.error = error; this.fail(error); });
    }
    const {film} = entry;
    if (!film) return null;
    const ratio = Object.keys(SHAPES).find((name) => SHAPES[name][0] === this.project.width) || "16:9", short = Math.min(this.screen.width, this.screen.height);
    if (film.ratio !== ratio || Math.abs(film.short - short) > 1) film.resize(ratio, Math.round(short / 2) * 2);
    const seconds = (time) => Math.max(0, song ? (time - song.start) * (song.speed || 1) + song.from : time) / RATE, start = seconds(clip.start);
    film.palette = clip.source.palette || null;
    film.cuts = [{time: start, theme: clip.source.id, shot: clip.source.shot || 0, hard: true, end: seconds(endOf(clip))}];
    film.draw(Math.min(seconds(clip.start + at), film.song.duration - 0.01), {plain: true});
    // One film draws every theme, so what it shows is told from what it showed for another clip.
    film.canvas.stamp = `${clip.id} ${at} ${film.width}`;
    return film.canvas;
  }

  // ---- small pictures on the timeline ----

  strip(clip, draw, {left, right, from, to, height, zoom, again}) {
    const {source} = clip, wide = height * (source.width && source.height ? Math.min(2.4, source.width / source.height) : 1.6);
    if (source.kind === "theme") {
      const sheet = this.sheet ||= (() => { const image = new Image(); image.src = "/visuals-themes.jpg"; image.onload = again; return image; })(), index = this.panel.themeIndex(source.id);
      if (!sheet.complete || !sheet.naturalWidth || index < 0) return;
      const w = sheet.naturalWidth / 8, h = sheet.naturalHeight / 6;
      for (let x = left + Math.floor((from - left) / wide) * wide; x < to; x += wide) draw.drawImage(sheet, index % 8 * w, Math.floor(index / 8) * h, w, h, x, 0, wide, height);
      return;
    }
    if (source.kind === "image") {
      const {element} = this.files.image(source.url);
      if (!element) return;
      const w = height * element.width / element.height;
      for (let x = left + Math.floor((from - left) / w) * w; x < to; x += w) draw.drawImage(element, x, 0, w, height);
      return;
    }
    // A frame is read once for each step of the video and kept small.
    let strip = this.strips.get(source.url);
    if (!strip) this.strips.set(source.url, strip = {shots: new Map(), asked: new Set()});
    const speed = clip.speed || 1, step = Math.max(1, 2 ** Math.round(Math.log2(wide / zoom * speed)));
    for (let x = left + Math.floor((from - left) / wide) * wide; x < to; x += wide) {
      const second = Math.floor((clip.from / RATE + Math.max(0, x - left) / zoom * speed) / step) * step, shot = strip.shots.get(second) || [...strip.shots.entries()].filter(([at]) => Math.abs(at - second) <= step * 4).sort((a, b) => Math.abs(a[0] - second) - Math.abs(b[0] - second))[0]?.[1];
      if (shot) draw.drawImage(shot, x, 0, wide, height);
      if (!strip.asked.has(second)) { strip.asked.add(second); this.shoot(source, strip, second, again); }
    }
  }

  shoot(source, strip, second, again) {
    strip.queue = (strip.queue || Promise.resolve()).then(async () => {
      if (!this.files) return;
      const facts = await this.files.video(source.url);
      strip.sink ??= facts.sink?.() || null;
      if (!strip.sink) return;
      const sample = await strip.sink.getSample(second);
      if (!sample) return;
      const page = Object.assign(document.createElement("canvas"), {height: 104, width: Math.round(104 * sample.displayWidth / sample.displayHeight)});
      sample.draw(page.getContext("2d"), 0, 0, page.width, page.height);
      sample.close();
      strip.shots.set(second, page);
      if (strip.shots.size > 240) strip.shots.delete(strip.shots.keys().next().value);
      again();
    }).catch(() => {});
  }

  // ---- hands on the picture ----

  /** The outline of the one selected picture or text. */
  outline() {
    const [id] = this.selected, box = this.selected.size === 1 && !this.playback?.playing && this.screen?.boxes?.find((one) => one.id === id);
    this.frame.hidden = !box;
    if (!box) return;
    const scale = this.canvas.clientWidth / this.screen.width;
    Object.assign(this.frame.style, {left: `${this.canvas.offsetLeft + box.x * scale}px`, top: `${this.canvas.offsetTop + box.y * scale}px`, width: `${box.width * scale}px`, height: `${box.height * scale}px`, transform: `translate(-50%,-50%) rotate(${box.angle}rad)`});
  }

  hold(event) {
    if (!this.project || event.button) return;
    const box = this.canvas.getBoundingClientRect(), id = this.screen.hit((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
    this.root.focus({preventScroll: true});
    if (!id) { this.select(new Set()); return; }
    if (!this.selected.has(id)) this.select(new Set([id]));
    const clip = clipOf(this.project, id), before = this.project;
    if (trackOf(before, clip.track).locked) return;
    let next = null;
    const on = (last) => {
      let x = (clip.x || 0) + (last.clientX - event.clientX) / box.width, y = (clip.y || 0) + (last.clientY - event.clientY) / box.height;
      if (!next && Math.hypot(last.clientX - event.clientX, last.clientY - event.clientY) < 4) return;
      // The middle of the frame holds a picture that comes near it.
      if (this.snap && !last.altKey) { if (Math.abs(x) < 0.012) x = 0; if (Math.abs(y) < 0.012) y = 0; }
      next = setClips(before, new Set([id]), {x, y});
      this.project = next; this.paint();
    };
    const off = () => { removeEventListener("pointermove", on); removeEventListener("pointerup", off); removeEventListener("pointercancel", off); if (next) this.commit(next, t("project.note.look")); };
    addEventListener("pointermove", on); addEventListener("pointerup", off); addEventListener("pointercancel", off);
  }

  key(event) {
    if (event.target.matches("input:not([type=range]),textarea,select") || document.querySelector("dialog[open]")) return;
    const command = event.metaKey || event.ctrlKey, key = event.key.toLowerCase(), frame = Math.round(RATE / this.project.fps);
    const act = command ? {z: () => this.step(event.shiftKey ? 1 : -1), y: () => this.step(1), c: () => this.copy(), x: () => { this.copy(); this.remove(); }, v: () => this.paste(), d: () => { this.copy(); this.paste(Math.max(...this.copies.map(endOf))); }, a: () => this.select(new Set(this.project.clips.map(({id}) => id)))}[key]
      : {" ": () => this.toggle(), s: () => this.split(), q: () => this.chop(-1), w: () => this.chop(1), n: () => this.magnet.click(), l: () => this.looping.click(), delete: () => this.remove(event.shiftKey), backspace: () => this.remove(event.shiftKey),
        arrowleft: () => this.seek(this.playback.time - (event.shiftKey ? 5 * RATE : frame)), arrowright: () => this.seek(this.playback.time + (event.shiftKey ? 5 * RATE : frame)), home: () => this.seek(0), end: () => this.seek(this.playback.length), "+": () => this.lanes.zoomTo(this.lanes.zoom * 1.4), "=": () => this.lanes.zoomTo(this.lanes.zoom * 1.4), "-": () => this.lanes.zoomTo(this.lanes.zoom / 1.4), escape: () => this.select(new Set())}[key];
    if (!act || (key === " " && event.target.matches("button"))) return;
    event.preventDefault();
    act();
  }

  // ---- files out ----

  askExport() { this.panel.exports(); }

  async export({kind, short = 1080, range = null}) {
    this.playback.pause(); this.bar();
    const abort = this.making = new AbortController(), {signal} = abort, project = this.project, from = range?.from || 0, to = range?.to || lengthOf(project);
    const says = (part, share) => this.panel.progress(t(part), share);
    let film = null, files = null;
    try {
      const channels = await render(project, this.sounds, {from, to, signal, progress: (share) => says("project.export.sound", kind === "wav" ? share : share * 0.08)});
      if (kind === "wav") { const {encodeWav} = await import("/studio.js"); this.give(URL.createObjectURL(new Blob([encodeWav(channels, RATE)], {type: "audio/wav"})), `${project.name || "mix"}.wav`); return true; }
      const {encoders, exportFilm} = await import("/visuals-export.js"), scale = short / Math.min(project.width, project.height), even = (value) => Math.round(value * scale / 2) * 2;
      const width = even(project.width), height = even(project.height), {fps} = project;
      if (!await encoders({width, height, fps})) throw new Error(t("visuals.no_encoder"));
      files = new Files(() => {});
      const canvas = document.createElement("canvas"), screen = new Screen(canvas, {files, theme: (clip, at) => this.theme(clip, at)}), held = this.screen;
      this.screen = screen;
      screen.resize(project, width);
      for (const clip of project.clips) if (clip.source.kind === "theme") { this.theme(clip, 0); await this.themes.get(this.songOf(clip)?.source.id || "")?.ready; }
      film = {canvas, width: screen.width, height: screen.height, gl: screen.gl, prepare: (seconds) => screen.drawExact(project, from + Math.round(seconds * RATE)), draw() {}, close: () => { screen.close(); this.screen = held; }};
      const post = async (query, body) => { const response = await fetch(`/api/projects/${this.id}/film?${query}`, {method: "POST", body}); if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || response.statusText); };
      try {
        const made = await exportFilm({film, channels, fps, signal, send: (at, bytes) => post(`at=${at}`, bytes), progress: (share) => says("project.export.picture", 0.08 + share * 0.92)});
        await post(`finish=${made.bytes}`);
      } catch (error) { post("cancel=1").catch(() => {}); throw error; }
      this.give(`/api/projects/${this.id}/film`, `${project.name || "video"}.mp4`);
      return true;
    } catch (error) { this.fail(error); return false; } finally { film?.close(); files?.close(); this.making = null; this.redraw(true); }
  }

  give(url, name) { const link = el("a", {href: url, download: name}); document.body.append(link); link.click(); link.remove(); if (url.startsWith("blob:")) setTimeout(() => URL.revokeObjectURL(url), 60_000); }
}

/** A song as a source of a clip. The library's list says how long it is; for a single song its events do. */
async function songSource({id, title, seconds, song}) {
  let length = Math.round((seconds || 0) * RATE);
  if (!length) for (const {samples} of (await get(`/api/sessions/${id}/events?since=0`)).events) length = Math.max(length, samples || 0);
  if (!length) throw new Error(t("project.song.empty"));
  return {kind: "song", id, name: title || song?.title || "", length};
}

/** A new project with a song on it, or an empty one. Returns its id. */
export async function startProject(song) {
  let project = newProject();
  if (song) { const source = await songSource(song); project = {...place(project, source).project, name: source.name}; }
  return createProject(project);
}
export {deleteProject, listProjects};
