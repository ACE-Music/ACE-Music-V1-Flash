// The moment in which the tape is changed: the door of the deck, the tape that leaves it and the one
// that comes, and winding. `Deck` is what the page speaks with; it tells when something is heard.
// radio-scene.js draws the deck; a tape in the air is drawn here, on a picture of its own, because it
// flies over the drawer too. Everything is in millimetres of the front plate; z comes towards us.
import {AJAR, BLUR, CLEAR, COMMON, fit, FINER, lampsOf, MARKS, moving, PARTS, plastic, radius, SPAN, Stage} from "/radio-scene.js";

/** When something is heard, in milliseconds from the press of the key. */
export const HEARD = {key: 0, pop: 70, out: 300, in: 1330, close: 1580, slack: 1650, play: 1860};
/** What the page does on the way: the new tape leaves its place in the drawer, the old one is in its own, the drawer may go down, and the music may be told when to begin. */
export const SEEN = {take: 620, put: 960, drawer: 1120, ready: 1780};
const LIFT = 190, FLY = [470, 960], COME = [620, 1150], SLIDE = [1160, 1330], SHUT = [1390, 1580], DONE = 2050;
/** The same tape turned over. */
export const OVER = {key: 0, pop: 70, out: 300, take: 660, in: 1210, close: 1460, slack: 1530, ready: 1660, play: 1740};
const ASLANT = 76;                             // degrees
const HURRY = 9;                               // times as fast, once somebody has pressed something
const UP = 2.5;                                // the tape stands a little out of the door that has sprung open
const SAMPLES = 8, SHUTTER = 13;              // pictures of a fast tape in one, and for how many milliseconds the film is open
const TURN = Math.PI / 180;

const within = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const part = (now, [from, to]) => within((now - from) / (to - from));
const mix = (a, b, by) => a + (b - a) * by;
const smooth = (x) => x * x * (3 - 2 * x);

// ---- Where things are ----
/* A thing in the room: its axes, and where its middle is at the height z = 0 of the closed deck. */
const along = ({x, y, z, o}, a, b, c) => [0, 1, 2].map((i) => o[i] + x[i] * a + y[i] * b + z[i] * c);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** The door turns about its lower edge. */
export function doorAt(angle, [x, y]) {
  const c = Math.cos(angle * TURN), s = Math.sin(angle * TURN), up = -37.7, deep = 1.5;
  return {x: [1, 0, 0], y: [0, c, -s], z: [0, s, c], o: [x, y + 37.7 + c * up + s * deep, -1.5 - s * up + c * deep]};
}
/** In the door, so many millimetres above its place. */
const lifted = (door, lift) => ({...door, o: along(door, 0, -lift, -Math.min(1, lift / 20))});
/** Turned about x, then y, then z. */
function axes(rx, ry, rz) {
  const [a, b, c] = [rx, ry, rz].map((one) => [Math.cos(one * TURN), Math.sin(one * TURN)]);
  const turn = ([x, y, z]) => { [y, z] = [a[0] * y + a[1] * z, -a[1] * y + a[0] * z]; [x, z] = [b[0] * x + b[1] * z, -b[1] * x + b[0] * z]; return [c[0] * x - c[1] * y, c[1] * x + c[0] * y, z]; };
  return {x: turn([1, 0, 0]), y: turn([0, 1, 0]), z: turn([0, 0, 1])};
}
const onto = ([x, y, z], eye) => { const near = eye[2] / (eye[2] - z); return [eye[0] + (x - eye[0]) * near, eye[1] + (y - eye[1]) * near]; };
/** From the picture to the plane z = `height` of a thing: what the shader multiplies with. */
export function towards(place, height, eye) {
  const {x, y} = place, o = along(place, 0, 0, height), on = (v, axis) => v[axis] - eye[axis] * v[2] / eye[2], far = (v) => -v[2] / eye[2];
  const [a, b, c, d, e, f, g, h, i] = [on(x, 0), on(y, 0), on(o, 0), on(x, 1), on(y, 1), on(o, 1), far(x), far(y), 1 + far(o)];
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, all = a * A + b * B + c * C;
  // The inverse, column by column.
  return [A, B, C, c * h - b * i, a * i - c * g, b * g - a * h, b * f - c * e, c * d - a * f, a * e - b * d].map((value) => value / all);
}
/** The eye as the thing sees it. */
const seenFrom = (place, eye) => { const d = eye.map((value, i) => value - place.o[i]); return [dot(d, place.x), dot(d, place.y), dot(d, place.z)]; };
const view = (place, eye) => ({to: towards(place, -3, eye), eye: seenFrom(place, eye)});

// ---- The light on a tape ----
/* In the deck it was drawn in three positions: closed, in the open door, and above it. */
const resting = (open, lift) => { const up = within(lift / 66), ajar = within(open); return [1 - ajar, ajar * (1 - up), ajar * up]; };
/* In the air in five: above the door, facing us, turned to the right and to the left, leaning back. */
function lying({z: [nx, ny]}) {
  const parts = [Math.max(0, ny) / .47, 0, Math.max(0, nx) / .707, Math.max(0, -nx) / .707, Math.max(0, -ny) / .574], sum = parts.reduce((a, b) => a + b, 0);
  if (sum > 1) return parts.map((one) => one / sum);
  parts[1] = 1 - sum;
  return parts;
}
/* What a tape in the air keeps from the set: the four corners of its shadow for the three large lamps, how much, and how soft. */
const BEFORE = [[[-470, -230, 560], 330, 260], [[590, -40, 210], 70, 210], [[-10, -360, 300], 48, 48]];
function shade(places) {
  const place = places.find(({o}) => o[2] > 2);
  if (!place) return null;
  const corners = [[-50, -32], [50, -32], [50, 32], [-50, 32]].map(([a, b]) => along(place, a, b, -7)), high = corners.reduce((sum, one) => sum + one[2], 0) / 4, all = {corners: [], dim: [], soft: []};
  if (high < 1) return null;
  for (const [lamp, wide, tall] of BEFORE) {
    for (const [x, y, z] of corners) { const far = lamp[2] / Math.max(20, lamp[2] - z); all.corners.push(lamp[0] + (x - lamp[0]) * far, lamp[1] + (y - lamp[1]) * far); }
    const spread = high / Math.max(20, lamp[2] - high), w = wide * spread, h = tall * spread;
    all.dim.push(.94 * Math.min(1, 50 / Math.max(1, w)) * Math.min(1, 32 / Math.max(1, h)) * within(high / 12));
    all.soft.push(Math.max(1.5, Math.min(w, h) * .9 + (w + h) * .1));
  }
  return all;
}

// ---- The way through the air ----
/* Through its points without a corner: each has a time and values, and may say how fast it is passed. */
function track(points, now) {
  let i = points.findIndex((one) => one.at > now) - 1;
  if (i === -1) return points[0];
  if (i < 0) i = points.length - 2;
  const a = points[i], b = points[i + 1], long = b.at - a.at, t = within((now - a.at) / long), before = points[i - 1], after = points[i + 2];
  const pace = (one, left, right, key) => one.pace?.[key] ?? (left && right ? (right[key] - left[key]) / (right.at - left.at) : 0);
  return Object.fromEntries(Object.keys(a).filter((key) => typeof a[key] === "number").map((key) => {
    const va = pace(a, before, b, key) * long, vb = pace(b, a, after, key) * long;
    return [key, (2 * t ** 3 - 3 * t * t + 1) * a[key] + (t ** 3 - 2 * t * t + t) * va + (3 * t * t - 2 * t ** 3) * b[key] + (t ** 3 - t * t) * vb];
  }));
}
/** A tape by the middle of its front in the picture: x and y there, z, how it is turned, and how far the eye has gone in front of it. */
function flying({x, y, z, rx, ry, rz, front}, eye) {
  const from = [mix(eye[0], x, front), mix(eye[1], y, front), eye[2]], way = (from[2] - z) / from[2], turned = axes(rx, ry, rz), o = [from[0] + (x - from[0]) * way, from[1] + (y - from[1]) * way, z].map((value, i) => value + 3 * turned.z[i]);
  return {...turned, o, from};
}
/** The same of a tape that is still in the door. */
function held(place, angle, eye) { const o = along(place, 0, 0, -3), [x, y] = onto(o, eye); return {x, y, z: o[2], rx: angle, ry: 0, rz: 0, front: 0}; }

// ---- The picture of the flight ----
const AIR = `${COMMON}
uniform float px;
${PARTS}
uniform vec4 room, lens;
uniform vec3 fall;

uniform mat3 toTape[${SAMPLES + 1}];
uniform vec3 tapeEye[${SAMPLES + 1}];
uniform vec2 shade[4];
uniform float count, seen;
uniform sampler2D parts;
vec3 film(vec3 x){ return pow(clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0., 1.), vec3(.4545)); }
void main(){
  /* Between two moments every pixel looks at another time, so that one sees a blur and not a row of tapes. */
  float when = rnd(gl_FragCoord.xy + fract(time) * 37.); vec4 sum = vec4(0.);
  for (int i = 0; i < ${SAMPLES}; i++) { if (float(i) >= count) break; vec4 c = cassette(parts, toTape[i] + (toTape[i + 1] - toTape[i]) * when, mix(tapeEye[i], tapeEye[i + 1], when), mm, px); sum += vec4(c.rgb * c.a, c.a); } sum /= count;
  vec3 col = sum.rgb / max(sum.a, .001); vec2 c = (mm - lens.xy) / lens.zw - .5; col *= 1. - .62 * dot(c, c) * 1.3; col = film(col) + (rnd(gl_FragCoord.xy + fract(time) * 61.) - .5) * .028;
  /* Its shadow on the drawer, which begins at fall.x. */
  float dark = 0.; if (mm.y > fall.x && fall.y > 0.) { vec2 m = .25 * (shade[0] + shade[1] + shade[2] + shade[3]), e0 = normalize(shade[1] - shade[0]), e1 = normalize(shade[2] - shade[1]), n = vec2(1., -1.);
    float far = max(abs(dot(mm - m, e0.yx * n)) - .5 * abs(dot(shade[3] - shade[0], e0.yx * n)), abs(dot(mm - m, e1.yx * n)) - .5 * abs(dot(shade[1] - shade[0], e1.yx * n))); dark = fall.y * smoothstep(fall.z, -fall.z, far); }
  gl_FragColor = vec4(clamp(col, 0., 1.) * sum.a, sum.a + (1. - sum.a) * dark) * seen;
}`;
const HALVES = [[0, 0, SPAN[0] * FINER, SPAN[1] * FINER], [0, SPAN[1] * FINER, SPAN[0] * FINER, SPAN[1] * FINER]], BOTH = [SPAN[0] * FINER, 2 * SPAN[1] * FINER];

class Air extends Stage {
  constructor(canvas, images) {
    super();
    this.begin(canvas, {alpha: true, premultipliedAlpha: true});
    const {gl} = this;
    this.air = this.program(AIR);
    this.parts(BOTH, 0, 1);
    gl.useProgram(this.air);
    gl.uniform1i(this.place(this.air, "parts"), 0);
    for (const name of ["tape", "blank", "tape-air", "blank-air"]) this.source(name, images[name]);
    for (const i of [0, 1]) this.texture(`label${i}`, 2 + i);
  }
  /** What is printed on the tape in this half of the sheet. */
  label(i, paper) { this.picture(`label${i}`, paper); }
  /** The surface of a tape on its half of the sheet, in this light. */
  dye(i, tape, near, eye, lamps) {
    const {side = 1800, at = 0, look, white} = tape, colours = plastic(look);
    this.lay(`${white ? "blank" : "tape"}${near.length > 3 ? "-air" : ""}`, near.length, HALVES[i], near, lamps, {...colours, e: eye, angleL: 0, angleR: 0, rL: radius(side - at, side), rR: radius(at, side), rush: 0, marks: new Float32Array(MARKS), sticker: [0, 0, 1, 1], label: 2 + i});
  }
  leave() { this.canvas.remove(); this.end(); }
  size(width, height) {
    const {canvas, gl} = this, scale = Math.min(devicePixelRatio || 1, 2, Math.sqrt(5.6e6 / (width * height))), w = Math.round(width * scale), h = Math.round(height * scale);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    return [w, h];
  }
  clear() { const {gl} = this; gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
  /** One tape in as many places as it was in while the film was open. */
  show(i, seenAt, {room, lens, w, h, time, seen, fall, shadow, box}) {
    const {gl} = this, views = [...seenAt], count = Math.max(1, views.length - 1), one = w / room[2], [left, top, right, bottom] = box.map((value, j) => (value - room[j % 2]) * one);
    while (views.length <= count) views.push(views[0]);
    gl.viewport(0, 0, w, h);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(Math.floor(left), Math.floor(h - bottom), Math.max(1, Math.ceil(right - left)), Math.max(1, Math.ceil(bottom - top)));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.air);
    gl.uniformMatrix3fv(this.place(this.air, "toTape"), false, views.flatMap(({to}) => to));
    gl.uniform3fv(this.place(this.air, "tapeEye"), views.flatMap(({eye}) => eye));
    gl.uniform2fv(this.place(this.air, "shade"), shadow);
    this.give(this.air, {room, lens, px: room[2] / w, time, count, seen, fall, sheets: BOTH, atTape: HALVES[i]});
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
  }
}
// ---- The deck ----
/**
 * What the page speaks with. `picture()` is the scene that is shown, `layout()` its arrangement, `host` the element the flight is
 * drawn in, above the drawer. `tell(name, ms, all)` is called when something is heard (`HEARD`) or can be done (`SEEN`), and with
 * "plan" and all the times to come when a movement begins, so that sounds can be set beforehand. `calm()`: less motion is wanted. `cover()` is where the drawer begins, for the shadow on it.
 * `audio()` is the context its sounds are played in, if there is one: a movement keeps to that clock.
 * A tape is {label, white, look, side, at}: the canvas of its sticker, whether it is a blank one, its colours, and how far it is wound.
 * The page calls `step` before every picture it draws.
 */
export class Deck {
  constructor({picture, layout, host, tell = () => {}, calm = () => false, cover = () => Infinity, audio = () => null}) { Object.assign(this, {picture, layout, host, tell, calm, cover, audio}); this.rest(); }
  rest() { Object.assign(this, {act: null, angle: 0, speed: 0, goal: 0, joined: 0, race: 0, racing: 0, hurried: 1, places: [], flights: [], held: null, gone: 0, away: false, pressed: false, pulse: null, drawn: false}); }
  /** Something moves: the page draws as often as the screen shows. */
  get busy() { return Boolean(this.act || this.race || this.racing || this.pulse || this.drawn || Math.abs(this.goal * AJAR - this.angle) > .01 || Math.abs(this.speed) > .2 || this.joined > 0 && !this.goal); }
  /** A tape is in the air: it is drawn in every picture of the screen, because the set may go up or down below it. */
  get flies() { return this.drawn; }
  /** Whether it can move as it should: with WebGL, its pictures, and unless less motion is wanted. */
  get able() { return Boolean(this.picture()?.ready && this.air) && !this.calm(); }
  /** Loads what moves. Until it is here, tapes are changed with a cross-fade. */
  async load() {
    const scene = this.picture();
    if (!scene?.equip || scene.ready || this.loading === scene) return;
    this.loading = scene;
    const images = await moving(scene.layout);
    if (this.picture() !== scene) return;
    scene.equip(images);
    this.air?.leave();
    const canvas = Object.assign(document.createElement("canvas"), {className: "radio-air"});
    canvas.setAttribute("aria-hidden", "true");
    this.air = new Air(canvas, images);
    this.host.append(canvas);
  }
  /** What is under way is over at once. */
  drop() { this.act?.stop(false); this.air?.clear(); this.rest(); }
  /** Radio is closed. */
  end() { this.act?.stop(false); this.air?.leave(); this.air = this.loading = null; this.rest(); }

  // ---- What the page calls ----
  /** The key is down, and the door springs open with the tape in it. */
  open() {
    if (!this.able || this.goal) return Promise.resolve(false);
    return this.play({key: 0, pop: HEARD.pop}, HEARD.out, null, (name) => { if (name === "pop") this.goal = 1; });
  }
  /** The door is pressed home with the tape in it. */
  close() {
    if (!this.goal || this.act?.shuts) return Promise.resolve(false);
    const long = SHUT[1] - SHUT[0], slack = long + HEARD.slack - HEARD.close, done = this.play({close: long, slack}, slack + 190, (now) => this.shut(now, [0, long], slack));
    this.act.shuts = true;
    return done;
  }
  /**
   * One tape for another. `where` is the rectangle of the tape in the drawer: one for both, or {from, to}; without it they go and
   * come below the picture. A rectangle with `edge` is the back of a tape in the rack. True when it was done, false when it was not.
   */
  async change(from, to, where) {
    if (this.act) { this.hurry(); await this.act.over; }
    if (!this.able) return this.fade();
    const places = {from: where?.from ?? null, to: where?.to ?? null}, ahead = this.goal && this.angle > AJAR * .9 ? HEARD.out - 40 : 0;
    if (where?.width) places.from = places.to = where;
    this.carry(from, to);
    return this.play({...HEARD, ...SEEN}, DONE, (now) => this.swap(now, from, to, places), (name) => { if (name === "pop") this.goal = 1; }, ahead);
  }
  /** The same tape with its other side to us. */
  async turn(from, to) {
    if (this.act) { this.hurry(); await this.act.over; }
    if (!this.able) return this.fade();
    this.carry(from, to);
    return this.play(OVER, OVER.play + 190, (now) => this.over(now, from, to), (name) => { if (name === "pop") this.goal = 1; });
  }
  /** Fast winding: 1 for forward, -1 for back. It goes on until it is switched off. */
  wind(direction, on) { this.racing = on && !this.calm() ? direction : 0; }
  /** Somebody has pressed something: what is left happens at once, and is told anew. Once the music has its moment, it stays as it is. */
  hurry() {
    const {act} = this;
    if (!act || this.hurried > 1 || act.sure) return;
    this.hurried = HURRY;
    Object.assign(act, {real: 0, from: this.audio()?.currentTime});
    this.tell("plan", 0, Object.fromEntries(act.all.map(([name, at]) => [name, Math.max(0, (at - act.now) / HURRY)])));
  }

  // ---- How it goes ----
  carry(from, to) { this.air.label(0, from.label); this.air.label(1, to.label); }
  /** `script` says when what is told, `draw(ms)` puts everything where it is then. `ahead`: the first of it has happened already. */
  play(script, long, draw, told = () => {}, ahead = 0) {
    this.act?.stop(false);
    const all = Object.entries(script).map(([name, at]) => [name, at - ahead]).filter(([, at]) => at >= 0).sort((a, b) => a[1] - b[1]), act = this.act = {all: [...all], long: long - ahead, draw, told, ahead, now: 0, real: 0, from: this.audio()?.currentTime};
    Object.assign(this, {fell: false, landed: false, taken: 0, opened: null, pressed: false, hurried: 1});
    act.over = new Promise((resolve) => { act.stop = (whole) => { if (this.act === act) { this.act = null; this.pressed = false; } resolve(whole); }; });
    this.tell("plan", 0, Object.fromEntries(all));
    return act.over;
  }
  /** A cross-fade: what was seen goes, what is there now comes. */
  async fade() {
    const scene = this.picture(), canvas = scene?.canvas;
    this.tell("plan", 0, {in: 0, close: 140, play: 260});
    this.tell("ready", 0);
    let before;
    if (canvas?.width) {
      scene.draw();
      before = Object.assign(document.createElement("canvas"), {width: canvas.width, height: canvas.height, className: "radio-before"});
      before.getContext("2d").drawImage(canvas, 0, 0);
      canvas.after(before);
      getComputedStyle(before).translate;       // from here on it goes up and down with the picture
    }
    for (const name of ["take", "put", "drawer", "in"]) this.tell(name, 0);
    scene?.ease(1);
    await before?.animate({opacity: [1, 0]}, {duration: 320, easing: "ease-in-out", fill: "forwards"}).finished.catch(() => {});
    before?.remove();
    this.tell("close", 140);
    this.tell("play", 260);
    return true;
  }
  /** Goes on by so many milliseconds, before the picture is drawn. */
  step(gone) {
    const scene = this.picture();
    if (!scene?.equip) return;
    const {act} = this;
    if (act) {
      // The sound of a page that has just begun to sound comes up late. What one sees waits for it, or makes up for it.
      const audio = this.audio();
      if (act.from !== undefined && audio?.state === "running") gone = within(gone + ((audio.currentTime - act.from) * 1000 - act.real - gone) * .3, gone * .4, gone * 1.6);
      act.real += gone;
    }
    const quick = gone * this.hurried;
    // Winding: the motor needs a moment to come up, and the brake is quicker.
    this.race += (this.racing - this.race) * (1 - Math.exp(-gone / (this.racing ? 95 : 42)));
    if (!this.racing && Math.abs(this.race) < .015) this.race = 0;
    scene.rush = Math.abs(this.race) > .06 ? within(Math.abs(this.race) * .62) : 0;
    if (this.race) scene.wind(this.race * gone / 1000 * 24);
    Object.assign(this, {places: [], flights: [], held: null, gone: 0, away: false});
    if (act) {
      act.now += quick;
      while (act.all.length && act.all[0][1] <= act.now) { const [name, at] = act.all.shift(); act.told(name); this.tell(name, at); if (name === "ready") act.sure = true; }
    }
    // The door hangs on a spring with a damper.
    if (!this.pressed) for (let left = Math.min(60, quick); left > 0; left -= 4) { const t = Math.min(4, left) / 1000; this.speed += ((this.goal * AJAR - this.angle) * 620 - this.speed * 31) * t; this.angle += this.speed * t; }
    if (this.angle < 0 || !this.goal && !this.pressed && this.angle < .02) { this.angle = 0; this.speed = 0; }
    if (Math.abs(this.goal * AJAR - this.angle) < .01 && Math.abs(this.speed) < .2) { this.angle = this.goal * AJAR; this.speed = 0; }
    act?.draw?.(Math.min(act.now, act.long) + act.ahead);
    if (!this.places.length && !this.away) this.places = [Math.min(UP, this.angle * .1)];
    // While the key goes down, the closed deck becomes the one that can move: nothing may be seen of it.
    this.joined = this.goal || this.angle || act && !act.shuts && act.now < 40 ? Math.min(1, this.joined + gone / 55) : Math.max(0, this.joined - gone / 90);
    scene.shake = this.pulse ? this.knock(quick) : 0;
    this.put(scene);
    if (act && act.now >= act.long) act.stop(true);
  }
  /** The set takes the blow of the door. */
  knock(gone) { const {pulse} = this; pulse.now += gone; if (pulse.now > 240) { this.pulse = null; return 0; } return pulse.hard * Math.exp(-pulse.now / 52) * Math.sin(pulse.now / 11.5); }
  /** A hand presses the door home, faster and faster. */
  shut(now, [from, to], slack) {
    const t = part(now, [from, to]);
    if (now < from) return;
    Object.assign(this, {pressed: true, goal: 0, speed: 0, opened: this.opened ?? this.angle});
    this.angle = this.opened * (1 - t ** 1.9);
    if (t === 1 && !this.fell) { this.fell = true; this.pulse = {now: 0, hard: -.55}; }
    // The hubs take up what hung loose.
    const scene = this.picture(), turned = smooth(part(now, [slack, slack + 130])), by = turned - this.taken;
    this.taken = turned;
    scene.turnR -= by * 52 * TURN;
    scene.turnL -= by * 9 * TURN;
  }
  /** Into and out of the door. Gives its upper edge as the tape sees it there, in the picture. */
  hold(now, off, on, power, from, to) {
    this.held = now < off[1] ? [0, from] : [1, to];
    const {eye, bay} = this.layout(), leaving = (at) => UP + (CLEAR - UP) * part(at, off) ** power, landing = (at) => CLEAR * (1 - part(at, on) ** 1.45);
    if (now < off[0]) this.places = [Math.min(UP, this.angle * .1)]; else if (now < off[1]) this.places = this.film(now, leaving); else if (now >= on[0] && now < on[1]) this.places = this.film(now, landing); else if (now >= on[1]) {
      this.places = [.7 * Math.exp(-(now - on[1]) / 26) * Math.abs(Math.cos((now - on[1]) / 17))];
      if (!this.landed) { this.landed = true; if (!this.pressed) this.speed += 62; }      // the door gives way under the weight
    } else this.away = true;
    this.gone = smooth(part(now, off)) - smooth(part(now, on));
    return held(lifted(doorAt(this.angle, bay), CLEAR), this.angle, eye);
  }
  /** One goes, the other comes. */
  swap(now, from, to, where) {
    const off = [HEARD.out, HEARD.out + LIFT], edge = this.hold(now, off, SLIDE, 1.7, from, to);
    if (now >= SHUT[0]) this.shut(now, SHUT, HEARD.slack);
    if (now >= off[1] && now < FLY[1]) this.flights.push([0, from, now, this.leave(edge, this.spot(where.from, -1)), where.from ? 1 - smooth(part(now, [FLY[1] - 70, FLY[1]])) : 1]);
    if (now >= COME[0] && now < SLIDE[0]) this.flights.push([1, to, now, this.arrive(edge, this.spot(where.to, 1)), where.to ? smooth(part(now, [COME[0], COME[0] + 50])) : 1]);
  }
  /** Out, around, and in again. */
  over(now, from, to) {
    const off = [OVER.out, OVER.out + LIFT], on = [OVER.in - 170, OVER.in], way = [off[1], on[0]], edge = this.hold(now, off, on, 1.5, from, to);
    if (now >= OVER.close - 190) this.shut(now, [OVER.close - 190, OVER.close], OVER.slack);
    if (now < way[0] || now >= way[1]) return;
    // Past the middle the other side is to us: the same tape, seen from there.
    // Exactly from the side there is nothing to draw it by: there it goes over from one to the other, both seen a little aslant.
    const other = part(now, way) > .5, at = (time) => { const t = part(time, way), up = Math.sin(t * Math.PI), ry = 180 * smooth(t); return {...edge, y: edge.y - 3 * up, z: edge.z + 46 * up, rx: edge.rx * (1 - .8 * up), ry: other ? Math.max(-ASLANT, ry - 180) : Math.min(ASLANT, ry), rz: -3 * up}; };
    this.flights.push([Number(other), other ? to : from, now, at, 1]);
  }
  /** Where the tape was in the door while the film was open, latest first. */
  film(now, lift) { const first = lift(now), last = lift(now - SHUTTER); return Math.abs(first - last) > .5 ? Array.from({length: BLUR + 1}, (_, i) => mix(first, last, i / BLUR)) : [first]; }
  /** The page as the picture sees it: the picture itself may have gone up to make room for the drawer. */
  seen() {
    const {host} = this, {canvas, shake} = this.picture(), {one, room} = fit(this.layout(), host.clientWidth, host.clientHeight), lens = [...room], up = host.getBoundingClientRect().top - canvas.getBoundingClientRect().top;
    lens[1] += shake;
    return {one, lens, room: [room[0], lens[1] + up / one, room[2], room[3]]};
  }
  /** A rectangle of the page as the place of a tape, lying, standing, or with its back to us; without one, below the page. */
  spot(box, side) {
    const {eye, bay} = this.layout(), {one, room} = this.view;
    if (!box) return {x: bay[0] + side * 46, y: room[1] + room[3] + 74, z: 150, rx: -24, ry: side * -16, rz: side * 9, front: 0};
    const long = Math.max(box.width, box.height) / one;
    return {x: room[0] + (box.left + box.width / 2) / one, y: room[1] + (box.top + box.height / 2) / one, z: eye[2] * (1 - 100.4 / Math.max(8, long)), rx: box.edge ? 74 : 0, ry: 0, rz: box.height > box.width ? -90 : 0, front: 1};
  }
  /** From the edge of the door to its place: it goes on as it was lifted, comes nearer, and turns to where it goes. */
  leave(edge, spot) {
    const from = HEARD.out + LIFT, to = FLY[1], side = Math.sign(spot.x - edge.x) || 1, near = this.layout().stack ? 1 : .45;       // a small window is soon full
    const points = [{...edge, at: from, pace: {y: -.34, z: .16, rx: 0, x: 0, ry: 0, rz: 0, front: 0}},
      {x: mix(edge.x, spot.x, .24), y: edge.y - 6, z: Math.max(edge.z, spot.z) + 52 * near, rx: 2, ry: side * 17, rz: side * 5 + spot.rz * .18, front: .12, at: mix(from, to, .36)},
      {...spot, at: to, pace: {x: (spot.x - edge.x) * .0006, y: .07, z: 0, rx: 0, ry: 0, rz: 0, front: 0}}];
    return (time) => track(points, within(time, from, to));
  }
  /** Out of its place towards us, turning its face to us, and over the door. */
  arrive(edge, spot) {
    const [from, to] = COME, side = Math.sign(edge.x - spot.x) || -1, near = this.layout().stack ? 1 : .45;
    const points = [{...spot, at: from, pace: {x: 0, y: -.12, z: .2, rx: 0, ry: 0, rz: 0, front: 0}},
      {x: mix(spot.x, edge.x, .2), y: mix(spot.y, edge.y, .3), z: Math.max(edge.z, spot.z) + 84 * near, rx: -16, ry: side * 46, rz: spot.rz * .62 + side * 5, front: .55, at: mix(from, to, .36)},
      {x: mix(spot.x, edge.x, .86), y: edge.y - 7, z: edge.z + 46 * near, rx: 4, ry: side * 13, rz: spot.rz * .06 - side * 2, front: .05, at: mix(from, to, .74)},
      {...edge, at: to, pace: {x: 0, y: .03, z: -.05, rx: 0, ry: 0, rz: 0, front: 0}}];
    return (time) => track(points, within(time, from, to));
  }
  /** The page as it is now, asked for once in a picture. */
  get view() { return this.looked ??= this.seen(); }

  /** Hands everything to the pictures. */
  put(scene) {
    const {eye, bay} = this.layout(), {air, flights} = this, open = this.angle / AJAR;
    if (!this.joined && !flights.length) { scene.deck = scene.shadow = this.looked = null; if (this.drawn) { air?.clear(); this.drawn = false; } return; }
    const door = doorAt(this.angle, bay), views = this.places.map((lift) => view(lifted(door, lift), eye));
    const count = Math.max(1, views.length - 1) * Math.sign(views.length);
    scene.deck = {open, joined: this.joined, away: this.gone, near: resting(open, this.places[0] ?? 0), white: scene.blank > .5, count, places: Array.from({length: views.length && BLUR + 1}, (_, i) => views[Math.min(i, views.length - 1)]), door: towards(door, 2, eye), hold: towards(door, -7, eye)};
    // What one reads on the scale lies over the picture of the set. A tape that stands out of the door is before it, and so it is drawn here once more.
    const {dial} = this.layout(), over = this.held && this.places[0] > 14;
    if (!flights.length && !over) { scene.shadow = this.looked = null; if (this.drawn) { air.clear(); this.drawn = false; } return; }
    const {lens, room, one} = this.view, lamps = lampsOf(scene.mood, scene.power), [w, h] = air.size(this.host.clientWidth, this.host.clientHeight), shelf = Math.min(1e5, this.cover()), all = {room, lens, w, h, time: scene.time % 1000};
    air.clear();
    this.drawn = true;
    const none = {seen: 1, shadow: Array(8).fill(0), fall: [1e5, 0, 1]}, corners = (z, wide, high) => [[-wide, -high], [wide, -high], [wide, high], [-wide, high]].map(([a, b]) => [a, b, z]);
    const around = (places, from) => { const points = places.flatMap((at) => [...corners(-2, 51, 33), ...corners(-12, 51, 33)].map((p) => onto(along(at, ...p), from ?? at.from))), xs = points.map(([x]) => x), ys = points.map(([, y]) => y); return [Math.min(...xs) - 2, Math.min(...ys) - 2, Math.max(...xs) + 2, Math.max(...ys) + 2]; };
    if (over) {
      const box = around(this.places.map((lift) => lifted(door, lift)), eye);
      air.dye(...this.held, scene.deck.near, views[0].eye, lamps);
      air.show(this.held[0], views, {...all, ...none, box: [box[0], box[1], box[2], dial[1] + dial[3] + 4]});
    }
    const tapes = flights.map(([i, tape, now, way, seen]) => {
      const poses = Array.from({length: SAMPLES + 1}, (_, j) => way(now - SHUTTER * j / SAMPLES)), places = poses.map((pose) => flying(pose, eye)), first = poses[0], last = poses.at(-1);
      return {i, tape, seen, places, z: first.z, fast: Math.hypot(first.x - last.x, first.y - last.y, (first.z - last.z) * .3) + Math.abs(first.rz - last.rz) * .5 + Math.abs(first.ry - last.ry) * .4};
    }).sort((a, b) => a.z - b.z);
    scene.shadow = shade(tapes.map(({places}) => places[0]));
    for (const {i, tape, seen, places, fast} of tapes) {
      const many = fast < .35 ? 1 : fast < 2 ? 4 : SAMPLES, used = many === 1 ? [places[0]] : places.filter((_, j) => j % (SAMPLES / many) === 0), [place] = places, [left, top, right, bottom] = around(used);
      air.dye(i, tape, lying(place), seenFrom(place, place.from), lamps);
      // The drawer lies a hand behind the tape: the shadow falls down and a little to the side.
      const far = within((place.o[2] + 40) / 200, .06, 1), drop = [6 + 16 * far, 8 + 40 * far], blurred = 4 + 26 * far, shadow = corners(-7, 50, 32).flatMap((p) => { const [x, y] = onto(along(place, ...p), place.from); return [x + drop[0], y + drop[1]]; });
      air.show(i, used.map((at) => view(at, at.from)), {...all, seen, box: [left, top, right + drop[0] + blurred, bottom + drop[1] + blurred], shadow, fall: [room[1] + shelf / one, .62 * (1 - .5 * far), blurred]});
    }
    this.looked = null;
  }
}
