// The picture of a project at any time: its tracks of pictures, texts and effects laid over each
// other, from the lowest to the topmost. An effect changes everything under it. Watching it and writing the file draw with the same
// code; the file waits for the exact frame of every video, the screen shows the last one read.
import {RATE, endOf, onTrack, sourceAt, valueAt} from "/project-edit.js";
import {paintText, textKey} from "/project-text.js";
import {BLENDS, Below, Effects, MASK, MASK_NAMES, effectOf, programOf, setMask} from "/project-effects.js";
import {Joins} from "/project-joins.js";

const SOON = 2;              // seconds before a video is on screen that it is opened
const STEP = 2;              // a jump forward shorter than this reads on instead of seeking
const PICTURES = 24;         // pictures and texts kept on the graphics card
const LARGEST = 4096;

/** The look of a clip that has none. x and y are parts of the frame, scale is that of the whole frame. */
export const LOOK = {x: 0, y: 0, scale: 1, angle: 0, opacity: 1};

const TAU = Math.PI * 2, out = (x) => 1 - (1 - x) ** 3;
/** How far a clip is from its place while it comes in or goes out, at `x` from 0 (away) to 1 (there). `way` is -1 when it goes. */
function coming(kind, x, way) {
  const e = out(x), rest = 1 - e;
  if (kind === "soft") return {shown: x, scale: 0.88 + 0.12 * e};
  if (kind === "grow") return {shown: Math.min(1, x * 3), scale: Math.max(0.001, e)};
  if (kind === "shrink") return {shown: Math.min(1, x * 2), scale: 1 + rest};
  if (kind === "toleft") return {x: rest * way};
  if (kind === "toright") return {x: -rest * way};
  if (kind === "toup") return {y: rest * way};
  if (kind === "todown") return {y: -rest * way};
  if (kind === "spin") return {shown: Math.min(1, x * 2), scale: 0.3 + 0.7 * e, angle: -rest * way * Math.PI};
  if (kind === "pop") { const y = x - 1; return {shown: Math.min(1, x * 4), scale: Math.max(0.001, 1 + 2.7 * y * y * y + 1.7 * y * y)}; }
  return {shown: x};
}
/** The movement that goes on all the time a clip is there; `length` is how long it takes to begin again. */
function going({id, length = 2 * RATE}, at) {
  const x = at / Math.max(1, length), wave = Math.sin(x * TAU);
  if (id === "sway") return {angle: wave * 0.12};
  if (id === "breathe") return {scale: 1 + 0.05 * wave};
  if (id === "shake") return {x: Math.sin(x * TAU * 7) * 0.006, y: Math.cos(x * TAU * 9) * 0.008};
  if (id === "turn") return {angle: x % 1 * TAU};
  if (id === "float") return {y: wave * 0.025};
  if (id === "blink") return {shown: 0.5 + 0.5 * Math.cos(x * TAU)};
  return {};
}
/** Where the movements of a clip have it `at` samples after its start, beside its own place. */
export function moveOf(clip, at) {
  const all = {shown: 1, x: 0, y: 0, scale: 1, angle: 0}, add = ({shown = 1, x = 0, y = 0, scale = 1, angle = 0}) => { all.shown *= shown; all.x += x; all.y += y; all.scale *= scale; all.angle += angle; };
  if (clip.fadeIn && at < clip.fadeIn) add(coming(clip.enter, Math.max(0, at) / clip.fadeIn, 1));
  if (clip.fadeOut && clip.length - at < clip.fadeOut) add(coming(clip.leave, Math.max(0, clip.length - at) / clip.fadeOut, -1));
  if (clip.loop) add(going(clip.loop, Math.max(0, at)));
  return all;
}

/**
 * What is on screen at `time`: layers from the lowest to the topmost. Around a cut with a transition
 * there are both clips, the earlier one marked `from` and the later one `to`: the transition lies
 * half before the cut and half after it, and each clip goes on in its source for as long as it takes.
 */
export function layersAt(project, time) {
  const layers = [], tracks = project.tracks.filter(({kind, hidden}) => kind !== "sound" && !hidden);
  for (const track of tracks.reverse()) {
    const row = onTrack(project, track.id).filter(({source, off}) => !off && source.kind !== "pending");
    const joined = (clip, i) => clip.join && i && endOf(row[i - 1]) === clip.start && Math.abs(time - clip.start) * 2 < clip.join.length;
    const layer = (clip, more) => { const at = time - clip.start, move = moveOf(clip, at); return {clip, at: clip.source.kind === "video" ? at : Math.max(0, at), shown: move.shown, move, ...more}; };
    const cut = track.kind === "picture" ? row.findIndex(joined) : -1;
    if (cut > 0) {
      const {join, start} = row[cut];
      layers.push(layer(row[cut - 1], {part: "from"}), layer(row[cut], {part: "to", join: join.id, x: (time - start) / join.length + 0.5}));
      continue;
    }
    const clip = row.find((one) => one.start <= time && time < endOf(one));
    if (clip) layers.push(layer(clip));
  }
  return layers;
}

/** The second of its source a clip shows `at` samples after its start; before its first frame and after its last, that one stays. */
export function placeOf(clip, at) {
  const {length} = clip.source, place = Math.max(0, (clip.from || 0) + sourceAt(clip, at));
  return (length ? Math.min(place, length - 1) : place) / RATE;
}

/** Where a picture of `width` by `height` lies in a frame, in pixels of the frame, and how much of it is seen. */
export function boxOf(clip, at, width, height, frame) {
  const crop = clip.crop || [0, 0, 0, 0], w = width * Math.max(0.01, 1 - crop[0] - crop[2]), h = height * Math.max(0.01, 1 - crop[1] - crop[3]);
  const grown = clip.fit === "whole" || clip.source.kind === "text" ? Math.min(frame.width / w, frame.height / h) : Math.max(frame.width / w, frame.height / h);
  const scale = (clip.source.kind === "text" ? 1 : grown) * valueAt(clip, "scale", at, 1);
  return {
    width: w * scale, height: h * scale, crop, angle: valueAt(clip, "angle", at, 0) * Math.PI / 180,
    x: frame.width * (0.5 + valueAt(clip, "x", at, 0)), y: frame.height * (0.5 + valueAt(clip, "y", at, 0)), opacity: valueAt(clip, "opacity", at, 1),
  };
}

/** Reads the frames of one video in order, and jumps when asked for one elsewhere. */
class Frames {
  constructor(open, arrived) { this.arrived = arrived; this.wanted = null; this.now = null; this.next = null; this.round = 0; this.ready = open.then((sink) => { this.sink = sink; }); this.ready.catch(() => {}); }

  /** The frame for `time` if it is read already, else the last one; the right one is on its way. */
  want(time) {
    this.wanted = time;
    if (!this.holds(time) && !this.reading) this.follow();
    return this.now;
  }
  holds(time) { return this.now && this.now.timestamp <= time + 1e-4 && (this.next ? this.next.timestamp > time + 1e-4 : this.done); }

  follow() {
    this.reading = this.read().catch((error) => { this.error = error; }).finally(() => {
      this.reading = null;
      if (this.wanted !== null && !this.holds(this.wanted) && !this.error && !this.closed) this.follow();
    });
    return this.reading;
  }

  /** Read until the frame for the time wanted last is there: what was asked for before it is skipped. */
  async read() {
    await this.ready;
    for (;;) {
      const time = this.wanted;
      if (this.closed || this.holds(time)) break;
      if (!this.frames || !this.now || time < this.now.timestamp - 1e-4 || time > (this.next || this.now).timestamp + STEP) {
        await this.frames?.return();
        this.drop();
        // The sound of a video can begin before its first picture, which is shown until its time.
        this.frames = this.sink.samples(time);
        this.done = false;
        let {value} = await this.frames.next();
        if (!value) { value = await this.sink.getSample(1e9) || await this.sink.getSample(0); this.done = true; if (!value) throw new Error("no frame"); }
        this.now = value;
        this.first = this.now.timestamp > time;
        if (!this.done) await this.advance();
        if (this.closed) { this.drop(); return; }
        this.arrived();
        if (this.first && this.wanted === time) { this.done ||= !this.next; break; }
        continue;
      }
      while (this.next && this.next.timestamp <= time + 1e-4) { this.now.close(); this.now = this.next; this.next = null; await this.advance(); if (this.closed) { this.drop(); return; } }
      this.arrived();
      break;
    }
  }
  async advance() { const {value, done} = await this.frames.next(); this.next = value || null; if (done) this.done = true; }

  /** The exact frame, for the file. */
  async exact(time) {
    this.wanted = time;
    while (!this.holds(time) && !(this.first && this.now?.timestamp > time)) { await (this.reading || this.follow()); if (this.error) throw this.error; if (this.first && this.now?.timestamp > time) break; }
    return this.now;
  }
  drop() { this.now?.close(); this.next?.close(); this.now = this.next = null; this.first = false; }
  close() { this.closed = true; this.frames?.return(); if (!this.reading) this.drop(); }
}

/** The same for a browser, or a file, whose frames cannot be read one by one: a player that is moved along. */
class Player {
  constructor(url, arrived) {
    this.arrived = arrived;
    this.video = Object.assign(document.createElement("video"), {muted: true, playsInline: true, preload: "auto", src: url});
    this.ready = new Promise((resolve, reject) => { this.video.onloadeddata = resolve; this.video.onerror = () => reject(new Error("unreadable")); });
    this.ready.catch(() => {});
    this.count = 0;
  }
  frame() { return this.video.readyState >= 2 ? {element: this.video, displayWidth: this.video.videoWidth, displayHeight: this.video.videoHeight, rotation: 0, timestamp: this.count} : null; }
  want(time, playing) {
    const {video} = this;
    if (playing) { this.count++; if (video.paused) video.play().catch(() => {}); if (Math.abs(video.currentTime - time) > 0.2 && !video.seeking) video.currentTime = time; }
    else { if (!video.paused) video.pause(); if (Math.abs(video.currentTime - time) > 0.01 && this.asked !== time) { this.asked = time; this.exact(time).then(() => this.arrived(), () => {}); } }
    return this.frame();
  }
  async exact(time) {
    await this.ready;
    const {video} = this;
    video.pause();
    if (Math.abs(video.currentTime - time) > 0.002) await new Promise((resolve) => {
      const timer = setTimeout(resolve, 5000);
      video.addEventListener("seeked", () => { clearTimeout(timer); resolve(); }, {once: true});
      video.currentTime = time;
    });
    this.count++;
    return this.frame();
  }
  close() { this.video.pause(); this.video.removeAttribute("src"); this.video.load(); }
}

/** The files a project shows: what they are, and readers for those on screen. */
export class Files {
  constructor(arrived, {media = () => import("/mediabunny.js")} = {}) { this.arrived = arrived; this.media = media; this.inputs = new Map(); this.images = new Map(); this.readers = new Map(); }

  /** {width, height, seconds, sound, sink?} of a video. */
  video(url) {
    if (!this.inputs.has(url)) this.inputs.set(url, this.probe(url));
    return this.inputs.get(url);
  }
  async probe(url) {
    const {ALL, Input, UrlSource, VideoSampleSink} = await this.media();
    try {
      const input = new Input({source: new UrlSource(url), formats: ALL}), track = await input.getPrimaryVideoTrack(), sound = await input.getPrimaryAudioTrack();
      const seconds = await input.computeDuration();
      if (!track) return {seconds, sound: Boolean(sound)};
      if ("VideoDecoder" in globalThis && await track.canDecode()) return {width: await track.getDisplayWidth(), height: await track.getDisplayHeight(), seconds, sound: Boolean(sound), sink: () => new VideoSampleSink(track)};
    } catch { /* the browser's own player may know the format */ }
    const player = new Player(url, () => {});
    try { await player.ready; const {videoWidth: width, videoHeight: height, duration: seconds} = player.video; return {width, height, seconds, sound: true}; } finally { player.close(); }
  }

  image(url) {
    let entry = this.images.get(url);
    if (!entry) {
      entry = {element: null};
      this.images.set(url, entry);
      entry.ready = (async () => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(response.statusText);
        const full = await createImageBitmap(await response.blob()), scale = Math.min(1, LARGEST / Math.max(full.width, full.height));
        entry.element = scale < 1 ? await createImageBitmap(full, {resizeWidth: Math.round(full.width * scale), resizeHeight: Math.round(full.height * scale), resizeQuality: "high"}) : full;
        if (scale < 1) full.close();
        this.arrived();
      })();
      entry.ready.catch((error) => { entry.error = error; });
    }
    return entry;
  }

  reader(clip) {
    // A program is its own address: when it is changed, another one runs.
    const url = clip.source.url || clip.source.code;
    let entry = this.readers.get(clip.id);
    if (entry?.url === url) return entry;
    if (entry) this.drop(clip.id, entry);
    // The next clip of the same video goes on with the reader of the one that has ended.
    for (const [id, old] of this.readers) if (old.url === url && old.idle) { this.readers.delete(id); old.idle = false; this.readers.set(clip.id, old); return old; }
    entry = {url, idle: false, reader: null};
    if (clip.source.kind === "code") {
      entry.ready = import("/project-code.js").then(({Program}) => { if (!entry.closed) { entry.reader = new Program(url, this.arrived); this.arrived(); } });
      entry.ready.catch((error) => { entry.error = error; });
      this.readers.set(clip.id, entry);
      return entry;
    }
    entry.ready = this.video(url).then((facts) => {
      if (entry.closed) return;
      entry.reader = facts.sink ? new Frames(Promise.resolve(facts.sink()), this.arrived) : new Player(url, this.arrived);
      this.arrived();
    });
    entry.ready.catch((error) => { entry.error = error; });
    this.readers.set(clip.id, entry);
    return entry;
  }

  /** Open the videos that are on screen or soon will be, and close the others. */
  tend(project, time, playing, shown) {
    const near = new Set(shown.map(({clip}) => clip.id));
    for (const [id, entry] of this.readers) entry.idle = !near.has(id);
    if (playing) for (const clip of project.clips) if (clip.source.kind === "video" && !near.has(clip.id) && clip.start > time && clip.start - time < SOON * RATE) {
      near.add(clip.id);
      this.reader(clip).reader?.want(placeOf(clip, 0), false);
    }
    for (const [id, entry] of this.readers) if (!near.has(id)) this.drop(id, entry);
  }
  drop(id, entry) { this.readers.delete(id); entry.closed = true; entry.reader?.close(); }
  close() { for (const [id, entry] of this.readers) this.drop(id, entry); for (const {element} of this.images.values()) element?.close?.(); this.images.clear(); this.inputs.clear(); }
}

const VERTEX = `#version 300 es
uniform vec4 uBox; uniform vec2 uFrame; uniform float uAngle; uniform vec4 uCrop; uniform int uTurn;
out vec2 vAt; out vec2 vPlace;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1), p = (q - .5) * uBox.zw;
  float s = sin(uAngle), c = cos(uAngle);
  vec2 at = uBox.xy + vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  vPlace = at / uFrame;
  vec2 t = mix(uCrop.xy, 1. - uCrop.zw, q);
  vAt = uTurn == 1 ? vec2(t.y, 1. - t.x) : uTurn == 2 ? 1. - t : uTurn == 3 ? vec2(1. - t.y, t.x) : t;
  gl_Position = vec4(vPlace.x * 2. - 1., 1. - vPlace.y * 2., 0, 1);
}`;
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uPicture, uBelow; uniform float uOpacity; uniform vec2 uFrame; uniform vec3 uLight; uniform float uBlur; uniform int uBlend;
in vec2 vAt; in vec2 vPlace; out vec4 color;
${MASK}
vec3 mixed(vec3 b, vec3 s) {
  if (uBlend == 1) return 1. - (1. - b) * (1. - s);
  if (uBlend == 2) return min(b + s, 1.);
  if (uBlend == 3) return max(b, s);
  if (uBlend == 4) return b * s;
  if (uBlend == 5) return min(b, s);
  if (uBlend == 6) return mix(2. * b * s, 1. - 2. * (1. - b) * (1. - s), step(.5, b));
  if (uBlend == 7) return mix(b - (1. - 2. * s) * b * (1. - b), b + (2. * s - 1.) * (sqrt(b) - b), step(.5, s));
  return abs(b - s);
}
void main() {
  vec4 c = uBlur > 0. ? textureLod(uPicture, vAt, uBlur) : texture(uPicture, vAt);
  vec3 rgb = c.a > 0. ? c.rgb / c.a : c.rgb;
  rgb = (rgb * uLight.x - .5) * uLight.y + .5;
  rgb = mix(vec3(dot(rgb, vec3(.2126, .7152, .0722))), rgb, uLight.z);
  rgb = clamp(rgb, 0., 1.);
  if (uBlend > 0) rgb = mixed(textureLod(uBelow, vec2(vPlace.x, 1. - vPlace.y), 0.).rgb, rgb);
  color = vec4(rgb * c.a, c.a) * uOpacity * masked(vPlace * uFrame);
}`;

/** Draws a project into a canvas. `scene` has what is made while drawing: themes, and the sound programs move to. */
export class Screen {
  constructor(canvas, {files, scene = null} = {}) {
    this.canvas = canvas; this.files = files; this.scene = scene; this.textures = new Map(); this.pages = new Map();
    canvas.addEventListener("webglcontextlost", (event) => event.preventDefault());
    canvas.addEventListener("webglcontextrestored", () => { this.textures.clear(); this.prepare(); files.arrived(); });
    this.prepare();
  }

  prepare() {
    const gl = this.gl = this.canvas.getContext("webgl2", {alpha: false, antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance"});
    if (!gl) throw new Error("WebGL 2");
    Object.assign(this, programOf(gl, VERTEX, FRAGMENT, ["uBox", "uFrame", "uAngle", "uCrop", "uTurn", "uOpacity", "uLight", "uBlur", "uPicture", "uBelow", "uBlend", ...MASK_NAMES]));
    // What reads the picture below is made when the first effect or blend needs it.
    this.below = this.effects = this.joins = null;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.clearColor(0, 0, 0, 1);
  }

  /** `width` is that of the drawing; the project's own when the file is written. */
  resize(project, width = project.width) {
    const height = Math.max(2, Math.round(width * project.height / project.width / 2) * 2);
    width = Math.max(2, Math.round(width / 2) * 2);
    if (this.canvas.width !== width || this.canvas.height !== height) { this.canvas.width = width; this.canvas.height = height; }
    [this.width, this.height] = [width, height]; this.fps = project.fps;
  }

  /** What a layer shows: {element, width, height, key, stamp, turn}, or null while it is on its way. */
  source({clip, at}, playing) {
    const {source} = clip;
    if (source.kind === "image") { const {element} = this.files.image(source.url); return element && {element, width: element.width, height: element.height, key: source.url, stamp: 0, blur: true}; }
    if (source.kind === "text") {
      const key = textKey(clip, at, this.height);
      let page = this.pages.get(key);
      if (!page) {
        page = paintText(clip, at, this.width, this.height);
        this.pages.set(key, page);
        if (this.pages.size > PICTURES) this.pages.delete(this.pages.keys().next().value);
      }
      return {element: page, width: page.width, height: page.height, key: `text ${clip.id}`, stamp: key};
    }
    if (source.kind === "theme") { const element = this.scene?.theme(clip, at, this); return element && {element, width: element.width, height: element.height, key: `theme ${clip.id}`, stamp: element.stamp ?? at}; }
    if (source.kind === "code") {
      const told = !this.exactFrames && this.scene?.moment(clip, at, this, this.fps), frame = this.exactFrames?.get(clip.id) ?? (told && this.files.reader(clip).reader?.want(told));
      return frame && this.frameSource(clip, frame);
    }
    const frame = this.exactFrames?.get(clip.id) ?? this.files.reader(clip).reader?.want(placeOf(clip, at), playing);
    return frame && this.frameSource(clip, frame);
  }
  frameSource(clip, frame) {
    const flat = frame.rotation % 180 === 0;
    return {frame, element: frame.element, width: frame.displayWidth ?? frame.codedWidth, height: frame.displayHeight ?? frame.codedHeight, key: `video ${clip.id}`, stamp: `${frame.timestamp} ${clip.source.url || ""}`, turn: (frame.rotation || 0) / 90, flat};
  }

  texture({key, stamp, element, frame, blur}) {
    const {gl} = this;
    let entry = this.textures.get(key);
    if (entry) this.textures.delete(key);
    else {
      entry = {texture: gl.createTexture()};
      gl.bindTexture(gl.TEXTURE_2D, entry.texture);
      for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.LINEAR);
      for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    }
    this.textures.set(key, entry);
    gl.bindTexture(gl.TEXTURE_2D, entry.texture);
    if (entry.stamp !== stamp) {
      const shown = element || frame.toVideoFrame();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, shown);
      if (!element) shown.close();
      if (blur) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
      entry.stamp = stamp;
    }
    if (this.textures.size > PICTURES) { const [old, {texture}] = this.textures.entries().next().value; gl.deleteTexture(texture); this.textures.delete(old); }
  }

  /** Let an effect change what is drawn so far. Returns whether the song it moves to has been read. */
  change({clip, at, shown}, frame) {
    const {gl} = this, {source} = clip, effect = effectOf(source.id), opacity = valueAt(clip, "opacity", at, 1);
    if (!effect || !(shown * opacity > 0)) return true;
    const moves = source.beat ?? effect.beat, sound = moves && this.scene?.songOf(clip) ? this.scene.sound(clip, at) : undefined;
    this.below ||= new Below(gl); this.effects ||= new Effects(gl);
    this.below.take(frame.width, frame.height, ["blur", "glow"].includes(source.id));
    this.effects.draw({id: source.id, amount: valueAt(clip, "amount", at, 0.6), shown: shown * opacity, seconds: at / RATE, beat: sound ? sound.beat : null, light: this.light(clip, at), mask: clip.mask}, frame.width, frame.height);
    return sound !== null;
  }
  light(clip, at) { return ["bright", "contrast", "color"].map((name) => valueAt(clip, name, at, 1)); }

  /** Draw the project at `time`. Returns whether everything on screen was there. */
  draw(project, time, {playing = false, exact = null} = {}) {
    const {gl} = this, frame = {width: this.width, height: this.height}, layers = layersAt(project, time);
    this.exactFrames = exact;
    if (!exact) this.files.tend(project, time, playing, layers);
    gl.viewport(0, 0, frame.width, frame.height);
    const ground = parseInt((project.background || "#000000").slice(1), 16);
    gl.clearColor((ground >> 16) / 255, (ground >> 8 & 255) / 255, (ground & 255) / 255, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    let whole = true, from = true;
    this.boxes = [];
    for (const layer of layers) {
      if (layer.part) { this.joins ||= new Joins(gl); this.joins.begin(layer.part === "from" ? 0 : 1, frame.width, frame.height); }
      const there = this.layer(layer, frame, playing);
      whole = there && whole;
      if (layer.part === "from") from = there;
      // While one of the two is on its way, the other is shown alone: half of a transition is dark.
      if (layer.part === "to") this.joins.end(layer.join, !there ? 0 : !from ? 1 : Math.max(0, Math.min(1, layer.x)), frame.width, frame.height);
    }
    return whole;
  }

  /** Draw one layer. Returns whether it was there. */
  layer(layer, frame, playing) {
    const {gl, at: to} = this, {clip, at, move} = layer;
    if (clip.source.kind === "effect") {
      this.boxes.push({id: clip.id, effect: true, x: frame.width / 2, y: frame.height / 2, width: frame.width, height: frame.height, angle: 0});
      return this.change(layer, frame);
    }
    // In a transition a clip is drawn on a page of its own, where nothing is below it.
    const source = this.source(layer, playing), blend = layer.part ? 0 : Math.max(0, BLENDS.indexOf(clip.blend));
    if (!source) return false;
    gl.useProgram(this.program);
    if (blend) { this.below ||= new Below(gl); gl.activeTexture(gl.TEXTURE1); this.below.take(frame.width, frame.height, false); gl.activeTexture(gl.TEXTURE0); }
    this.texture(source);
    gl.uniform2f(to.uFrame, frame.width, frame.height);
    gl.uniform1i(to.uPicture, 0); gl.uniform1i(to.uBelow, 1); gl.uniform1i(to.uBlend, blend);
    const still = boxOf(clip, at, source.width, source.height, frame);
    const box = {...still, x: still.x + move.x * frame.width, y: still.y + move.y * frame.height, width: still.width * move.scale, height: still.height * move.scale, angle: still.angle + move.angle};
    this.boxes.push({id: clip.id, ...box});
    setMask(gl, to, clip.mask, box);
    const light = this.light(clip, at);
    // A picture that is shown whole can lie on a soft, enlarged copy of itself.
    const quads = clip.behind && clip.fit === "whole" && !clip.keys ? [{...boxOf({...clip, fit: "fill", scale: 1.12, x: 0, y: 0, angle: 0}, at, source.width, source.height, frame), soft: true}, box] : [box];
    for (const quad of quads) {
      if (quad.soft) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
      gl.uniform4f(to.uBox, quad.x, quad.y, quad.width, quad.height);
      const [a, b, c, d] = quad.crop;
      gl.uniform4f(to.uCrop, clip.flipX ? 1 - c : a, clip.flipY ? 1 - d : b, clip.flipX ? 1 - a : c, clip.flipY ? 1 - b : d);
      gl.uniform1f(to.uAngle, quad.angle);
      gl.uniform1i(to.uTurn, source.turn || 0);
      gl.uniform1f(to.uOpacity, quad.opacity * layer.shown);
      gl.uniform1f(to.uBlur, quad.soft ? 5.5 : 0);
      const dim = quad.soft ? 0.55 : 1;
      gl.uniform3f(to.uLight, light[0] * dim, light[1], light[2]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    return true;
  }

  /** Read every picture and frame on screen at `time`, then draw it: for the file. */
  async drawExact(project, time) {
    const frames = new Map(), layers = layersAt(project, time);
    this.files.tend(project, time, true, layers);
    await Promise.all(layers.map(async ({clip, at}) => {
      if (clip.source.kind === "image") { const entry = this.files.image(clip.source.url); await entry.ready; }
      if (clip.source.kind === "effect" && (clip.source.beat ?? effectOf(clip.source.id)?.beat) && this.scene?.songOf(clip)) await this.scene.entry(clip).ready;
      if (!["video", "code"].includes(clip.source.kind)) return;
      if (clip.source.kind === "code" && this.scene.songOf(clip)) await this.scene.entry(clip).ready;
      const entry = this.files.reader(clip);
      await entry.ready;
      if (clip.source.kind === "code") {
        try { frames.set(clip.id, await entry.reader.exact(this.scene.moment(clip, at, this, project.fps))); }
        catch (error) { throw new Error(`Clip ${clip.id}${clip.source.name ? ` (${clip.source.name})` : ""}: ${error.message}`); }
        return;
      }
      frames.set(clip.id, await entry.reader.exact(placeOf(clip, at)));
    }));
    if (!this.draw(project, time, {exact: frames})) throw new Error("incomplete");
  }

  /** The topmost clip at a place of the frame, both from 0 to 1. */
  hit(x, y) {
    for (const box of (this.boxes || []).toReversed()) {
      if (box.effect) continue;                                  // it lies over everything, so it is chosen on the timeline
      const dx = x * this.width - box.x, dy = y * this.height - box.y, s = Math.sin(-box.angle), c = Math.cos(-box.angle);
      if (Math.abs(dx * c - dy * s) <= box.width / 2 && Math.abs(dx * s + dy * c) <= box.height / 2) return box.id;
    }
    return null;
  }

  close() { this.gl.getExtension("WEBGL_lose_context")?.loseContext(); this.textures.clear(); this.pages.clear(); }
}
