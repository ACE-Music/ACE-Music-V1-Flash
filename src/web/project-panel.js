// The panels around the timeline: what can be added on the left, what is selected on the right,
// the head of each track, and the window that writes the file.
import {serverText, t} from "/i18n.js";
import {KINDS, RATE, SHAPES, clipOf, lengthOf, onTrack, trackOf} from "/project-edit.js";
import {STYLES} from "/project-text.js";
import {clock, hueOf} from "/project-lanes.js";
import {STYLES as STYLED} from "/visuals-real.js";
import {PALETTES} from "/visuals-gl.js";
import {THEMES} from "/visuals-themes.js";

const PATHS = {
  back: '<path d="M10 3 5 8l5 5"/>', play: '<path class="solid" d="M5 3.2v9.6L12.8 8z"/>', pause: '<path class="solid" d="M4.5 3.5h2.4v9H4.5zM9.1 3.5h2.4v9H9.1z"/>',
  undo: '<path d="M6 3.5 3 6.5l3 3M3.4 6.5h5.8a3.3 3.3 0 0 1 0 6.6H6.5"/>', redo: '<path d="m10 3.5 3 3-3 3M12.6 6.5H6.8a3.3 3.3 0 0 0 0 6.6h2.7"/>',
  split: '<path d="M8 2v12M5.5 5 3 8l2.5 3M10.5 5 13 8l-2.5 3"/>', bin: '<path d="M3 4.5h10M6.2 4.5V3h3.6v1.5M4.3 4.5l.6 8.5h6.2l.6-8.5"/>',
  magnet: '<path d="M3.5 3v5a4.5 4.5 0 0 0 9 0V3h-3v5a1.5 1.5 0 0 1-3 0V3zM3.5 5.5h3M9.5 5.5h3"/>', loop: '<path d="M4 6h7a2 2 0 0 1 2 2v0a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2M6 4 4 6l2 2"/>',
  minus: '<path d="M3.5 8h9"/>', plus: '<path d="M8 3.5v9M3.5 8h9"/>', fit: '<path d="M2.5 4v8M13.5 4v8M4.5 8h7M6 6.3 4.5 8 6 9.7M10 6.3 11.5 8 10 9.7"/>',
  eye: '<path d="M1.8 8S4 4 8 4s6.2 4 6.2 4S12 12 8 12 1.8 8 1.8 8z"/><circle cx="8" cy="8" r="1.7"/>', closed: '<path d="M2 6.5C3.3 8.6 5.4 10 8 10s4.7-1.4 6-3.5M4 9l-1 1.7M8 10v2M12 9l1 1.7"/>',
  lock: '<rect x="4" y="7.2" width="8" height="5.8" rx="1.5"/><path d="M5.6 7V5.2a2.4 2.4 0 0 1 4.8 0V7"/>', close: '<path d="m4 4 8 8M12 4l-8 8"/>',
  down: '<path d="m3.5 6 4.5 4.5L12.5 6"/>', make: '<path d="M8 2.2l1.5 4.3L13.8 8l-4.3 1.5L8 13.8 6.5 9.5 2.2 8l4.3-1.5z"/>', songs: '<path d="M6 12V3.8l7-1.4v8.2"/><circle cx="4.3" cy="12" r="1.8"/><circle cx="11.3" cy="10.6" r="1.8"/>',
  files: '<path d="M2 4.2h4l1.4 1.6H14v7H2z"/>', text: '<path d="M3 5V3.2h10V5M8 3.2v9.6M6.2 12.8h3.6"/>', themes: '<rect x="2.2" y="3" width="11.6" height="10" rx="2"/><path d="m2.6 11.2 3.3-3.4 2.5 2.5 2-2 3 3"/>',
  facts: '<path d="M2 4.7h6.2M12.3 4.7H14M2 11.3h1.7M7.8 11.3H14"/><circle cx="10.2" cy="4.7" r="2"/><circle cx="5.7" cy="11.3" r="2"/>',
  left: '<path d="M3 4h10M3 8h6M3 12h8"/>', center: '<path d="M3 4h10M5 8h6M4 12h8"/>', right: '<path d="M3 4h10M7 8h6M5 12h8"/>',
};
export const icon = (name) => `<svg viewBox="0 0 16 16" aria-hidden="true">${PATHS[name]}</svg>`;
const el = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children.filter((child) => child !== null && child !== undefined)); return node; };
const decibels = (value) => value <= 0.001 ? "−∞" : `${value >= 1 ? "+" : "−"}${Math.abs(20 * Math.log10(value)).toFixed(1)}`.replace("+0.0", "0.0").replace("−0.0", "0.0");
// The middle of a volume slider is full level, its end twice that.
const toSlider = (value) => value <= 1 ? Math.sqrt(value) * 0.75 : 0.75 + (value - 1) * 0.25, fromSlider = (at) => at <= 0.75 ? (at / 0.75) ** 2 : 1 + (at - 0.75) / 0.25;
const ENTER = ["dissolve", "slide", "rise", "wipe", "zoom"];
/** What a program looks like: rings that open on the beat. */
const SAMPLE = `function draw(canvas, at) {
  const page = canvas.getContext("2d"), {width, height, sound} = at;
  page.fillStyle = "#0b0d14";
  page.fillRect(0, 0, width, height);
  for (let i = 0; i < 9; i++) {
    const open = (i + at.time * 0.6) % 9;
    page.beginPath();
    page.arc(width / 2, height / 2, open * height * (0.07 + 0.03 * sound.bass), 0, 7);
    page.lineWidth = height * (0.004 + 0.02 * sound.beat);
    page.strokeStyle = \`hsl(\${210 + i * 14} 90% 65% / \${1 - open / 9})\`;
    page.stroke();
  }
}`;
const TABS = ["make", "songs", "files", "text", "themes"];

export class Panel {
  constructor(editor) { this.editor = editor; this.tab = "make"; this.heads = new Map(); this.songs = null; }

  // ---- what can be added ----

  shelf() {
    const {shelf} = this.editor, tabs = el("div", {className: "project-tabs", role: "tablist"}), body = this.body = el("div", {className: "project-list"});
    for (const name of TABS) tabs.append(el("button", {type: "button", role: "tab", ariaSelected: name === this.tab, textContent: t(`project.tab.${name}`), onclick: () => this.show(name)}));
    shelf.replaceChildren(tabs, body);
    this[`${this.tab}Tab`](body);
  }

  show(name) { this.tab = name; this.shelf(); }

  /** A small picture of a source: the frame of a video moves while the pointer is on it. */
  small(source) {
    if (source.kind === "image") return el("img", {src: source.url, alt: "", loading: "lazy"});
    if (source.kind !== "video") return el("i", {className: "swatch", style: `--hue:${hueOf({source})}`});
    const video = el("video", {src: `${source.url}#t=0.1`, muted: true, loop: true, playsInline: true, preload: "metadata", tabIndex: -1});
    video.onpointerenter = () => { video.play().catch(() => {}); };
    video.onpointerleave = () => { video.pause(); video.currentTime = 0.1; };
    return video;
  }
  /** Hear a sound before it is on the timeline. One plays at a time. */
  hear(source) {
    const button = el("button", {type: "button", className: "project-hear", title: t("studio.play"), ariaLabel: `${t("studio.play")}: ${source.name || ""}`, innerHTML: icon("play")});
    button.onclick = (event) => {
      event.stopPropagation();
      const was = this.heard;
      was?.audio.pause();
      if (was?.button === button) return;
      const audio = new Audio(source.url), end = () => { button.innerHTML = icon("play"); if (this.heard?.audio === audio) this.heard = null; };
      this.editor.pause();
      audio.onpause = audio.onended = end;
      audio.onplay = () => { button.innerHTML = icon("pause"); };
      this.heard = {audio, button};
      audio.play().catch((error) => { end(); this.editor.fail(error); });
    };
    return button;
  }

  makeTab(body) { this.editor.maker.tab(body); }

  item({title, detail, picture, source, className = ""}) {
    const node = el("button", {type: "button", className: `project-item ${className}`, draggable: true}, picture || "", el("span", {}, el("b", {textContent: title}), detail ? el("small", {textContent: detail}) : ""));
    node.title = title;
    node.onclick = () => this.put(source);
    node.ondragstart = (event) => { event.dataTransfer.setData("application/x-ace-source", JSON.stringify(source)); event.dataTransfer.effectAllowed = "copy"; };
    return node;
  }

  /** Add what a person clicked or dropped. */
  async put(source, options = {}) {
    const {editor} = this;
    try {
      if (source.kind === "song") await editor.addSong(source.song, options);
      else if (source.kind === "file") await editor.addMedia(source.file, options);
      else if (source.kind === "text") editor.add({kind: "text", text: t("project.text.new"), style: source.style}, {...source.style === "title" ? {} : {y: 0.34}, ...options});
      else editor.add(source, options);
      editor.sheet(null);
    } catch (error) { editor.fail(error); }
  }

  async songsTab(body) {
    const search = el("input", {type: "search", placeholder: t("project.songs.search"), ariaLabel: t("project.songs.search"), value: this.wanted || ""}), list = el("div", {className: "project-items"});
    body.append(search, list);
    const load = async () => {
      this.wanted = search.value.trim();
      try {
        const reply = await fetch(`/api/sessions?offset=0&sort=newest${this.wanted ? `&query=${encodeURIComponent(this.wanted)}` : ""}`), {sessions = []} = await reply.json();
        if (this.tab !== "songs") return;
        const ready = sessions.filter(({status, seconds}) => ["complete", "stopped"].includes(status) && seconds > 0);
        list.replaceChildren(...ready.map((song) => this.item({title: song.title || t("project.untitled"), detail: clock(song.seconds * RATE, 0), className: "with-cover",
          picture: el("img", {src: song.cover, alt: "", loading: "lazy"}), source: {kind: "song", song: {id: song.id, title: song.title, seconds: song.seconds}}})));
        if (!ready.length) list.append(el("p", {className: "hint", textContent: t("project.songs.none")}));
      } catch (error) { list.replaceChildren(el("p", {className: "hint", textContent: serverText(error.message)})); }
    };
    let soon;
    search.oninput = () => { clearTimeout(soon); soon = setTimeout(load, 250); };
    await load();
  }

  async filesTab(body) {
    const {editor} = this, seen = new Map(), list = el("div", {className: "project-items"});
    const show = () => {
      list.replaceChildren(...[...seen.values()].reverse().map((source) => el("div", {className: "project-file"}, this.item({title: source.name || t(`project.kind.${source.kind}`), detail: source.length ? clock(source.length, 0) : t(`project.kind.${source.kind}`), source: {kind: "file", file: source}, className: "with-cover",
        picture: this.small(source)}), source.kind === "audio" ? this.hear(source) : null)));
    };
    for (const {source} of editor.project.clips) if (source.url?.includes("/media?file=") && !(seen.get(source.url)?.kind === "video")) seen.set(source.url, source);
    body.append(el("button", {type: "button", className: "project-add", textContent: t("project.files.add"), onclick: () => editor.input.click()}), el("p", {className: "hint", textContent: t("project.files.hint")}), list);
    show();
    // Also what agents have brought, and earlier tries, that lie on no track.
    const {files} = await editor.maker.ask("files").catch(() => ({files: []}));
    for (const file of files) if (file.url) seen.set(file.url, file);
    show();
  }

  textTab(body) {
    const grid = el("div", {className: "project-grid two"});
    for (const style of Object.keys(STYLES)) grid.append(this.item({title: t(`project.style.${style}`), source: {kind: "text", style}, className: `style ${style}`, picture: el("em", {textContent: "Aa"})}));
    body.append(grid, el("p", {className: "hint", textContent: t("project.text.hint")}));
  }

  themesTab(body) {
    const grid = el("div", {className: "project-grid"});
    for (const {id} of THEMES) grid.append(this.item({title: t(`visuals.theme.${id}`), source: {kind: "theme", id}, className: "theme", picture: el("i", {style: `background-position:${this.themeIndex(id) % 8 / 7 * 100}% ${Math.floor(this.themeIndex(id) / 8) / 5 * 100}%`})}));
    body.append(el("button", {type: "button", className: "project-add", textContent: t("project.code.add"), onclick: () => this.put({kind: "code", code: SAMPLE, name: ""})}), grid);
  }
  themeIndex(id) { return THEMES.findIndex((theme) => theme.id === id); }

  // ---- what is selected ----

  slider(name, value, {min = 0, max = 1, step = 0.01, shown = (v) => v.toFixed(2), reset, on}) {
    const output = el("output", {textContent: shown(value)}), input = el("input", {type: "range", min, max, step, value});
    input.oninput = () => { output.textContent = shown(Number(input.value)); this.sliding = true; on(Number(input.value)); this.sliding = false; };
    if (reset !== undefined) input.ondblclick = () => { input.value = reset; input.oninput(); };
    return el("label", {className: "project-slider"}, el("span", {textContent: name}), output, input);
  }
  volume(name, value, on) { return this.slider(name, toSlider(value), {step: 0.005, reset: 0.75, shown: (at) => `${decibels(fromSlider(at))} dB`, on: (at) => on(fromSlider(at))}); }
  choice(name, value, options, on) { const node = el("div", {className: "segment small", role: "group", ariaLabel: name}); for (const [id, text] of options) node.append(el("button", {type: "button", ariaPressed: id === value, title: text, ...PATHS[text] ? {innerHTML: icon(text)} : {textContent: text}, onclick: () => on(id)})); return el("div", {className: "project-choice"}, el("span", {textContent: name}), node); }
  group(title, ...children) { return el("section", {}, el("h3", {textContent: title}), ...children); }
  act(text, on) { return el("button", {type: "button", className: "quiet", textContent: text, onclick: on}); }

  facts() {
    const {editor} = this, {facts, project, selected} = editor;
    editor.docked();
    if (this.sliding || !project) return;                       // the slider in hand is not replaced
    if (facts.contains(document.activeElement) && document.activeElement.matches("textarea")) return;
    const clips = [...selected].map((id) => clipOf(project, id)).filter(Boolean), track = editor.track && trackOf(project, editor.track);
    facts.replaceChildren(...clips.length ? this.clipFacts(clips) : track ? this.trackFacts(track) : this.projectFacts());
  }

  projectFacts() {
    const {editor} = this, {project} = editor, ratio = Object.keys(SHAPES).find((name) => SHAPES[name].join() === [project.width, project.height].join());
    return [this.group(t("project.shape"), this.choice(t("visuals.ratio"), ratio, Object.keys(SHAPES).map((name) => [name, name]), (name) => editor.shape(name)),
      this.choice(t("project.fps"), project.fps, [24, 30, 60].map((fps) => [fps, String(fps)]), (fps) => editor.commit({...project, fps}, t("project.note.shape")))),
    this.group(t("project.mix"), this.volume(t("project.volume.all"), project.volume, (volume) => editor.commit({...editor.project, volume}, t("project.note.track"), "master"))),
    this.group(t("project.tracks"), el("div", {className: "project-row"}, ...KINDS.map((kind) => this.act(t(`project.track.add.${kind}`), () => editor.addTrack(kind))))),
    el("details", {className: "project-keys"}, el("summary", {textContent: t("project.keys.title")}), el("dl", {}, ...t("project.keys").split("\n").flatMap((line) => { const [key, act] = line.split("|"); return [el("dt", {textContent: key}), el("dd", {textContent: act})]; })))];
  }

  trackFacts(track) {
    const {editor} = this, sound = track.kind === "sound", set = (name) => (value) => editor.setTrack(track.id, {[name]: value}, name);
    const name = el("input", {type: "text", value: track.name, placeholder: this.trackName(track), maxLength: 40, ariaLabel: t("project.track.name")});
    name.onchange = () => editor.setTrack(track.id, {name: name.value.trim()});
    const out = [this.group(t(`project.track.${track.kind}`), name)];
    const db = (value) => `${value > 0 ? "+" : ""}${value.toFixed(1)} dB`, eq = track.eq || [0, 0, 0], percent = (value) => `${Math.round(value * 100)}%`;
    if (sound) out.push(this.group(t("project.mix"), this.volume(t("project.volume"), track.volume ?? 1, set("volume")),
      this.slider(t("project.pan"), track.pan || 0, {min: -1, max: 1, reset: 0, shown: (v) => Math.abs(v) < 0.01 ? "C" : `${v < 0 ? "L" : "R"} ${Math.round(Math.abs(v) * 100)}`, on: set("pan")})),
    this.group(t("project.tone"), ...["low", "mid", "high"].map((band, i) => this.slider(t(`project.eq.${band}`), eq[i], {min: -12, max: 12, step: 0.5, reset: 0, shown: db, on: (value) => editor.setTrack(track.id, {eq: (trackOf(editor.project, track.id).eq || [0, 0, 0]).with(i, value)}, `eq${i}`)})),
      this.slider(t("project.squeeze"), track.squeeze || 0, {reset: 0, shown: percent, on: set("squeeze")}), this.slider(t("project.space"), track.space || 0, {reset: 0, shown: percent, on: set("space")})));
    out.push(el("div", {className: "project-row"}, this.act(t("project.track.remove"), () => editor.removeTrack(track.id))));
    return out;
  }

  clipFacts(clips) {
    const {editor} = this, [clip] = clips, one = clips.length === 1, kind = clip.source.kind, seconds = (v) => `${v.toFixed(1)} s`;
    const aloud = () => this.act(t("project.make.aloud"), () => editor.maker.aloud(clips));
    if (!one) return [this.group(t("project.selected", {count: clips.length}), el("div", {className: "project-row"}, clips.every(({source}) => source.kind === "text") ? aloud() : null, this.act(t("project.copy"), () => { editor.copy(); editor.paste(lengthOf(editor.project)); }), this.act(t("project.remove"), () => editor.remove()), this.act(t("project.remove.close"), () => editor.remove(true)))), ...clips.every(({source}) => source.kind === "theme") ? this.looks(clips) : []];
    const track = trackOf(editor.project, clip.track), sound = track.kind === "sound", row = onTrack(editor.project, clip.track), before = row[row.indexOf(clip) - 1], joined = before && before.start + before.length === clip.start;
    const longest = Math.min(10, clip.length / RATE), change = (name, scale = 1) => (value) => editor.change({[name]: scale === 1 ? value : Math.round(value * scale)}, name);
    const fades = [this.slider(t(joined && !sound ? "project.join" : "project.fade.in"), (clip.fadeIn || 0) / RATE, {max: longest, step: 0.1, reset: 0, shown: seconds, on: change("fadeIn", RATE)}),
      this.slider(t("project.fade.out"), (clip.fadeOut || 0) / RATE, {max: longest, step: 0.1, reset: 0, shown: seconds, on: change("fadeOut", RATE)})];
    const speed = () => this.slider(t("project.speed"), clip.speed || 1, {min: 0.25, max: 3, step: 0.05, reset: 1, shown: (v) => `${v.toFixed(2)}×`, on: (value) => editor.speed(value)});
    const title = el("h3", {className: "project-what", textContent: editor.label(clip)}), out = [title];
    if (clip.source.made) out.push(editor.maker.facts(clip));
    if (kind === "pending") return [...out, el("div", {className: "project-row"}, this.act(t("project.remove"), () => editor.remove()))];
    if (kind === "text") {
      const text = el("textarea", {value: clip.source.text, rows: 3, ariaLabel: t("project.text"), dir: "auto"});
      text.oninput = () => editor.commit({...editor.project, clips: editor.project.clips.map((other) => other.id === clip.id ? {...other, source: {...other.source, text: text.value}} : other)}, t("project.note.text"), `text ${clip.id}`);
      const put = (change) => { const {source} = clipOf(editor.project, clip.id); editor.change({source: {...source, ...change}}); };
      const styles = el("div", {className: "project-grid two"});
      for (const style of Object.keys(STYLES)) styles.append(el("button", {type: "button", className: `project-item style ${style}`, ariaPressed: (clip.source.style || "title") === style, onclick: () => put({style})}, el("em", {textContent: "Aa"}), el("span", {}, el("b", {textContent: t(`project.style.${style}`)}))));
      out.push(text, this.choice(t("project.align"), clip.source.align || "center", [["left", "left"], ["center", "center"], ["right", "right"]], (align) => put({align})), styles, el("div", {className: "project-row"}, aloud()));
    }
    if (kind === "theme") out.push(...this.looks(clips));
    if (kind === "code") {
      const code = el("textarea", {value: clip.source.code, rows: 10, ariaLabel: t("project.code"), spellcheck: false, dir: "ltr", className: "code"});
      code.onchange = () => { const {source} = clipOf(editor.project, clip.id); editor.commit({...editor.project, clips: editor.project.clips.map((other) => other.id === clip.id ? {...other, source: {...source, code: code.value}} : other)}, t("project.code")); };
      out.push(code, el("p", {className: "hint", textContent: t("project.code.hint")}));
    }
    if (sound) {
      out.push(this.group(t("project.sound"), this.volume(t("project.volume"), clip.volume ?? 1, change("volume")), ...fades, speed()));
      if (kind === "song") out.push(el("div", {className: "project-row"}, this.act(t("project.stems"), () => editor.stems(clip).catch((error) => editor.fail(error))), this.act(t("project.lyrics.add"), () => editor.lyrics(clip).catch((error) => editor.fail(error)))));
    } else {
      const part = (v) => `${Math.round(v * 100)}%`;
      out.push(this.group(t("project.place"),
        kind === "text" || kind === "theme" ? null : this.choice(t("visuals.clip.fit"), clip.fit || "fill", [["fill", t("visuals.fit.fill")], ["whole", t("visuals.fit.whole")]], (fit) => editor.change({fit})),
        this.slider(t("project.scale"), clip.scale ?? 1, {min: 0.1, max: 3, reset: 1, shown: part, on: change("scale")}), this.slider(t("project.angle"), clip.angle || 0, {min: -180, max: 180, step: 1, reset: 0, shown: (v) => `${v}°`, on: change("angle")}),
        this.slider(t("project.opacity"), clip.opacity ?? 1, {reset: 1, shown: part, on: change("opacity")})));
      out.push(this.group(t("project.time"), joined ? this.choice(t("project.enter"), clip.enter || "dissolve", ENTER.map((name) => [name, t(`project.enter.${name}`)]), (enter) => editor.change({enter, fadeIn: clip.fadeIn || Math.min(RATE, clip.length / 2)})) : null, ...fades, kind === "video" ? speed() : null));
      if (kind !== "text") out.push(this.group(t("project.light"), ...["bright", "contrast", "color"].map((name) => this.slider(t(`project.${name}`), clip[name] ?? 1, {max: 2, reset: 1, shown: part, on: change(name)}))));
    }
    if (clip.link) out.push(el("div", {className: "project-row"}, this.act(t("project.unlink"), () => editor.unlink())));
    return out;
  }

  /** The colors and the filter of themes. */
  looks(clips) {
    const {editor} = this, [{source: {palette, filter = ""}}] = clips, ids = new Set(clips.map(({id}) => id));
    const put = (change) => editor.commit({...editor.project, clips: editor.project.clips.map((clip) => ids.has(clip.id) ? {...clip, source: {...clip.source, ...change}} : clip)}, t("project.note.look"));
    const colors = el("div", {className: "project-palettes", role: "group", ariaLabel: t("visuals.colors")});
    for (const name of [undefined, ...Object.keys(PALETTES)]) {
      const title = t(name ? `visuals.palette.${name}` : "visuals.colors.own");
      colors.append(el("button", {type: "button", title, ariaLabel: title, ariaPressed: name === palette, onclick: () => put({palette: name})}, ...name ? PALETTES[name].map((color) => el("i", {style: `background:${color}`})) : [el("span", {textContent: title})]));
    }
    const filters = el("select", {ariaLabel: t("visuals.style"), onchange: (event) => put({filter: event.target.value || undefined})}, ...["", ...STYLED].map((name) => new Option(t(`visuals.style.${name || "none"}`), name, false, name === filter)));
    return [this.group(t("visuals.colors"), colors), this.group(t("visuals.style"), filters)];
  }

  // ---- the heads of the tracks ----

  trackName(track) {
    if (track.name) return track.name;
    const same = this.editor.project.tracks.filter(({kind}) => kind === track.kind), i = same.findIndex(({id}) => id === track.id);
    // The lowest picture track is the first one, as the topmost sound track is.
    return `${t(`project.track.${track.kind}`)} ${track.kind === "sound" ? i + 1 : same.length - i}`;
  }

  head(track, node) {
    const {editor} = this, press = (title, on, act, inside) => el("button", {type: "button", title, ariaLabel: title, ariaPressed: on, onclick: act, ...inside});
    const name = el("button", {type: "button", className: "tl-name", textContent: this.trackName(track), title: this.trackName(track), onclick: () => editor.select(new Set(), track.id)});
    node.replaceChildren(name);
    if (track.kind === "sound") {
      const solos = editor.project.tracks.some(({solo}) => solo);
      node.append(press(t("project.mute"), track.mute, () => editor.setTrack(track.id, {mute: !track.mute}), {textContent: "M", className: `tl-key${solos && !track.solo ? " silenced" : ""}`}),
        // With Alt only this track is heard.
        press(t("project.solo"), track.solo, (event) => editor.commit({...editor.project, tracks: editor.project.tracks.map((other) => other.id === track.id ? {...other, solo: !track.solo} : event.altKey && other.solo ? {...other, solo: false} : other)}, t("project.note.track")), {textContent: "S", className: "tl-key solo"}));
      const level = el("input", {type: "range", min: 0, max: 1, step: 0.005, value: toSlider(track.volume ?? 1), title: t("project.volume"), ariaLabel: t("project.volume")}), meter = el("i", {className: "tl-meter"});
      const was = track.volume ?? 1;
      level.oninput = () => { const next = fromSlider(Number(level.value)); editor.playback.set({...editor.project, tracks: editor.project.tracks.map((other) => other.id === track.id ? {...other, volume: next} : other)}); };
      level.onchange = () => editor.setTrack(track.id, {volume: fromSlider(Number(level.value))});
      level.ondblclick = () => { if (was !== 1) editor.setTrack(track.id, {volume: 1}); };
      node.append(el("div", {className: "tl-level"}, level, meter));
      this.heads.set(track.id, meter);
    } else node.append(press(t("project.hide"), track.hidden, () => editor.setTrack(track.id, {hidden: !track.hidden}), {innerHTML: icon(track.hidden ? "closed" : "eye"), className: "tl-key"}));
    node.append(press(t("project.lock"), track.locked, () => editor.setTrack(track.id, {locked: !track.locked}), {innerHTML: icon("lock"), className: "tl-key lock"}));
  }

  meters() {
    const {playback} = this.editor;
    for (const [id, node] of this.heads) {
      if (!node.isConnected) { this.heads.delete(id); continue; }
      const level = playback.playing ? playback.desk?.level(id) || 0 : 0, shown = level <= 0.001 ? 0 : Math.max(0, 1 + 20 * Math.log10(level) / 54);
      const next = Math.max(shown, (node.level || 0) - 0.03);
      if (Math.abs(next - (node.level || 0)) > 0.004 || !next) { node.level = playback.playing ? next : 0; node.style.transform = `scaleX(${Math.min(1, node.level)})`; node.toggleAttribute("data-hot", level > 1); }
    }
  }

  // ---- the file ----

  exports() {
    const {editor} = this, dialog = this.dialog = el("dialog", {className: "project-export"}), pictures = editor.project.clips.some(({track}) => trackOf(editor.project, track).kind !== "sound");
    let kind = pictures ? "mp4" : "wav", short = 1080;
    const choices = el("div", {className: "project-choices"}), go = el("button", {type: "button", className: "primary", textContent: t("project.export")}), leave = el("button", {type: "button", textContent: t("song.cancel")});
    const part = editor.loop && el("label", {className: "check"}, el("input", {type: "checkbox"}), el("span", {textContent: t("project.export.loop", {from: clock(editor.loop.from), to: clock(editor.loop.to)})}));
    const unmade = editor.project.clips.filter(({source}) => source.kind === "pending").length;
    const draw = () => choices.replaceChildren(this.choice(t("project.export.kind"), kind, [["mp4", "MP4"], ["wav", "WAV"]], (next) => { kind = next; draw(); }), ...kind === "mp4" ? [this.choice(t("visuals.quality"), short, [720, 1080, 2160].map((size) => [size, size === 2160 ? "4K" : `${size}p`]), (next) => { short = next; draw(); })] : []);
    draw();
    this.bar = el("progress", {max: 1, value: 0, hidden: true}); this.said = el("p", {className: "hint", role: "status"});
    leave.onclick = () => { if (editor.making) editor.making.abort(); else dialog.close(); };
    go.onclick = async () => {
      go.disabled = true; this.bar.hidden = false; choices.inert = true;
      const done = await editor.export({kind, short, range: part?.querySelector("input").checked ? editor.loop : null});
      go.disabled = false; this.bar.hidden = true; choices.inert = false;
      this.said.textContent = done ? t("project.export.done") : "";
      if (done) leave.textContent = t("project.close");
      else dialog.close();
    };
    dialog.oncancel = (event) => { if (editor.making) { event.preventDefault(); editor.making.abort(); } };
    dialog.onclose = () => dialog.remove();
    dialog.append(el("h2", {textContent: t("project.export")}), choices, part || "", unmade ? el("p", {className: "hint", textContent: t("project.export.unmade", {count: unmade})}) : "", this.bar, this.said, el("div", {className: "project-row end"}, leave, go));
    editor.root.append(dialog);
    dialog.showModal();
  }
  progress(text, share) { if (this.bar) { this.bar.value = share; this.said.textContent = `${text} ${Math.round(share * 100)}%`; } }
}
