// Radio's other picture: the mixing desk of a studio at night. Like the radio-cassette it is drawn beforehand
// (src/tools/radio), one picture for each lamp, and what moves is added here: the needles and the lights, each
// with its own band of the sound, the cones, the display, the keys, the sheet with the songs, and six faders with
// red caps, which set the tone and the volume of the page. Most of it lies on a slope: a place there is given as
// (x, s), in millimetres across the desk and down the slope.
import {bright, FONT, ROWS, write} from "/radio-art.js";
import {COMMON, DOTS, linear, load, Scene as Drawn} from "/radio-scene.js";
export {fit} from "/radio-scene.js";
export {Hands} from "/radio-console-hands.js";
/** Without WebGL. */
export const still = () => import("/radio-console-still.js");

const LEAN = 31, C = Math.cos(LEAN * Math.PI / 180), S = Math.sin(LEAN * Math.PI / 180), TOP = -34, BACK = -6;   // the slope begins under the meters
export const TRAVEL = [137.5, 177.5], MID = 157.5;             // where a cap stands at all and at nothing, and in the pictures of the caps
export const CAP = [-9, -15, 18, 31], CAP_UP = 7, SHADE = [-17, -30, 42, 60];     // the pieces with a cap and with its shadow, from its slot and its middle
export const METERS = 15, LIGHTS = 14, NAMES = ["low", "mid", "high", "squeeze", "space", "volume"];
const HAND = `"Bradley Hand","Segoe Print","Ink Free","Hannotate SC","HanziPen SC","Kaiti SC","KaiTi","PingFang SC","Hiragino Sans",cursive`;
const SHEET = 1024;                                     // what is written on paper and tape, in pixels

/** How the light is written in the pictures: as √(L / (L + K)). `FAR` is for the four kinds of lamps in the room behind the glass. Written by facts.py. */
const K = {window: .0479, neon: .0697, lamp: .0632, set: .1096, city: .01}, FAR = [.0173, .0595, .3571, .0145];
/** Where everything is. `dial`, `words`, `knob`, `keyRow` and `paper` lie on the slope: their middle, half their size, and how far above it. */
export const WIDE = {
  name: "radio-console", sheet: [-354, -180, 780, 400], eye: [36, -20, 660], view: [525, 328, 36, 15], close: [414, 250, 54, 39], lean: {angle: LEAN, top: TOP, back: BACK},
  dial: [0, 21, 136.4, 16], words: [0, 56.5, 60, 10.9, -3.5], knob: [108, 55.5, 17, 17, 9], keyRow: [0, 90.5, 136.5, 11.6, 5], paper: [207, 65.5, 49, 37, -.03], lies: 15.8, head: 15.5, line: 11.4,
  pitch: 36, slot: -3.5, ladder: 11.5, small: 3.5, master: 144, middle: 36, meters: 57.6, far: 0, arm: 1, leaves: [150, -16],
  keyStrip: [-153.565, 31.739, 300.87, 30.87], paperStrip: [155.565, -23.913, 127.826, 88.261], coneStrips: [[-204.435, -159.565, 109.565, 73.478], [166.87, -159.565, 109.565, 73.478]], cones: [[-149.78, -104.74, 53.78], [221.78, -104.74, 53.78]],
  ink: {window: [.0859, .0817, .0723], neon: [.021, .0199, .0176], lamp: [.1184, .1125, .0993], set: [.0029, .0027, .0023], city: [.0, .0, .0]},
};
/** Upright, for a phone: three meters, closer faders, and the sheet with the songs on the leather below them. */
export const TALL = {
  name: "radio-console-tall", sheet: [-140, -148, 280, 430], eye: [0, -20, 660], view: [166, 366, 0, 67], lean: WIDE.lean,
  dial: [0, 21, 73.4, 16], words: [0, 56.5, 60, 10.9, -3.5], knob: [9999, 0, 0, 0, 0], keyRow: [0, 90.5, 73.5, 11.6, 5], paper: [0, 236, 62, 30.5, .008], lies: 7.8, head: 9.6, line: 10.1,
  pitch: 23, slot: -1.8, ladder: 8.7, small: 2.4, master: 81, middle: 0, meters: 54, far: 36, arm: 0, leaves: [0, 78],
  keyStrip: [-81.6, 31.6, 163.2, 31.2], paperStrip: [-82.4, 163.6, 164.4, 88.0], coneStrips: [[-140.0, -148.0, 95.2, 62.0], [44.8, -148.0, 95.2, 62.0]], cones: [[-99.41, -104.74, 53.78], [99.41, -104.74, 53.78]],
  ink: {window: [.0868, .0826, .0731], neon: [.0237, .0225, .0199], lamp: [.1067, .1013, .0894], set: [.003, .0028, .0024], city: [.0, .0, .0]},
};
/** Where a place of the slope is seen, and how much larger for being nearer: `x` across, `s` down the slope, `up` above it. */
export function seen({eye}, x, s, up = 0) {
  const y = TOP + C * s - S * up, near = eye[2] / (eye[2] - BACK - S * s - C * up);
  return [eye[0] + (x - eye[0]) * near, eye[1] + (y - eye[1]) * near, near];
}
for (const one of [WIDE, TALL]) {
  const [x, s, wide, high, turn] = one.paper, below = one.head + ROWS * one.line / 2 - high;
  one.list = [x - Math.sin(turn) * below, s + Math.cos(turn) * below, wide - 3, ROWS * one.line / 2, one.lies, turn];
  // For the page, which puts the keys above what it opens: where they are seen.
  const [left, top] = seen(one, one.keyRow[0] - one.keyRow[2], one.keyRow[1] - one.keyRow[3], one.keyRow[4]), [, low] = seen(one, 0, one.keyRow[1] + one.keyRow[3], one.keyRow[4]);
  one.keys = [one.keyRow[0], (top + low) / 2, one.keyRow[0] - left, (low - top) / 2];
  one.k = K;
  one.faders = NAMES.map((name, j) => ({name, x: (j - 2.5) * one.pitch + one.slot, top: TRAVEL[0], bottom: TRAVEL[1], width: Math.min(30, one.pitch - 1), cap: 20.6, up: 6}));
}

const SET = `${COMMON}
#define C ${C.toFixed(6)}
#define S ${S.toFixed(6)}
uniform float px, push, k[5], far[4], down[6], stand[6], turn, needle, seen, beat, moving, pitch, slot, ladder, small, master, middle, meters, lies, farX, arm, keyW, cellH, sheetH;
uniform vec2 slide, leaves;
uniform vec3 eye, cWindow, cNeon, cLamp, cSet, cCity, cDial, cWords, cFar0, cFar1, cFar2, cFar3, coneL, coneR;
uniform vec4 sheet, keyStrip, paperStrip, coneStripL, coneStripR, dial, words, keys, room, paper, knob;
uniform float paperTurn;
uniform sampler2D window, neon, lamp, set, city, edge, pressed, bare, cone, caps, shade, behind, prints, dots, signals;
float fill(float d){ return clamp(.5 - d / px, 0., 1.); }
float seg(vec2 p, vec2 a, vec2 b){ p -= a; b -= a; return length(p - b * clamp(dot(p, b) / dot(b, b), 0., 1.)); }
vec2 flat_(float z){ return eye.xy + (mm - eye.xy) * (eye.z - z) / eye.z; }
/* Where the eye meets the plane that lies so far above the slope, and the other way round. */
vec2 deck(vec2 p, float up){
  float t = (up + S * (eye.y - ${TOP.toFixed(1)}) - C * (eye.z - ${BACK.toFixed(1)})) / (-S * (p.y - eye.y) - C * eye.z), y = eye.y + (p.y - eye.y) * t, z = eye.z * (1. - t);
  return vec2(eye.x + (p.x - eye.x) * t, (y - ${TOP.toFixed(1)}) * C + (z - ${BACK.toFixed(1)}) * S);
}
vec2 seenAt(vec2 q, float up){ float y = ${TOP.toFixed(1)} + C * q.y - S * up, z = ${BACK.toFixed(1)} + S * q.y + C * up, near = eye.z / (eye.z - z); return eye.xy + (vec2(q.x, y) - eye.xy) * near; }
vec3 un(vec3 y, float k){ y *= y; return y * k / (1.004 - y); }
vec3 left1 = vec3(1.); vec2 left2 = vec2(1.);      /* what the caps of the faders leave of each lamp */
vec3 light(vec2 p){
  vec2 u = (p - sheet.xy) / sheet.zw;
  return un(texture2D(window, u).rgb, k[0]) * cWindow * left1.x + un(texture2D(neon, u).rgb, k[1]) * cNeon * left1.y + un(texture2D(lamp, u).rgb, k[2]) * cLamp * left1.z + un(texture2D(set, u).rgb, k[3]) * cSet * left2.x + un(texture2D(city, u).rgb, k[4]) * cCity * left2.y;
}
/* A piece of the picture in another state: its lamps one below the other, \`rows\` of them. */
vec3 lamps(sampler2D s, vec2 u, float rows, float gain){
  float one = 1. / rows; u = vec2(u.x, clamp(u.y, .004, .996) * one);
  return un(texture2D(s, u).rgb, k[0]) * cWindow * (1. + .035 * gain) + un(texture2D(s, u + vec2(0., one)).rgb, k[1]) * cNeon + un(texture2D(s, u + vec2(0., 2. * one)).rgb, k[2]) * cLamp * (1. + .11 * gain) + un(texture2D(s, u + vec2(0., 3. * one)).rgb, k[3]) * cSet * (1. + .26 * gain) + un(texture2D(s, u + vec2(0., 4. * one)).rgb, k[4]) * cCity * (1. + .1 * gain);
}
vec3 strip(sampler2D s, vec4 at, vec2 p){ return lamps(s, clamp((p - at.xy) / at.zw, .003, .997), 5., 0.); }
vec4 signal(float i, float row){ return texture2D(signals, vec2((i + .5) / 32., (row + .5) * .25)); }
vec2 turned(vec2 q, float a){ float c = cos(a), s = sin(a); return vec2(c * q.x + s * q.y, -s * q.x + c * q.y); }
vec3 tint(float code){ return code < .5 ? cSet : code < 1.5 ? vec3(1., .1, .03) : cWords; }
/* A button of milky plastic with a lamp in it. */
vec3 lit(vec3 col, vec2 q, vec2 h, float on, float code){
  float d = box(q, h, .7), in_ = fill(d); vec3 c = tint(code) * on * seen;
  return col * (1. - .5 * in_ * min(1., on * 2.)) + c * (in_ * (.4 + .5 * exp(-dot(q, q) / 5.)) + .1 * exp(-max(d, 0.) / 1.6) + .016 * exp(-max(d, 0.) / 7.));
}
vec3 film(vec3 x){ return pow(clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0., 1.), vec3(.4545)); }
void main(){
  vec2 p = mm, from = p, d0 = deck(p, 0.); vec3 col; bool slope = d0.y > 0. && p.y > -34.;
  /* The shadows of the caps that are moved. */
  if (slope && d0.y > 106. && d0.y < 194.) for (int j = 0; j < 6; j++) {
    vec2 r = (d0 - vec2((float(j) - 2.5) * pitch + slot, stand[j]) - vec2(${SHADE[0]}., ${SHADE[1]}.)) / vec2(${SHADE[2]}., ${SHADE[3]}.);
    if (r.x > .01 && r.x < .99 && r.y > .01 && r.y < .99) { vec2 u = vec2((r.x + float(j)) / 6., r.y * .5); float on = smoothstep(193.5, 190.5, d0.y); left1 *= mix(vec3(1.), texture2D(shade, u).rgb * 1.2, on); left2 *= mix(vec2(1.), texture2D(shade, u + vec2(0., .5)).rg * 1.2, on); }
  }
  /* The cones come out with the bass: what lies nearer is larger, and has another light. */
  bool above = p.y < -86.5; vec3 w0 = p.x < middle ? coneL : coneR; vec2 c1 = p - w0.xy; float out_ = length(c1) / w0.z, own = above && out_ < .9 ? push * (arm > .5 ? smoothstep(12., 19., seg(p, vec2(166., -129.), vec2(181., -99.))) : 1.) : 0.;
  if (own > 0.) from = w0.xy + c1 * (1. - .03 * own * smoothstep(.86, .6, out_));
  col = light(from);
  if (own > 0.) { vec4 at = p.x < middle ? coneStripL : coneStripR; vec2 u = clamp((from - at.xy) / at.zw, .006, .994); u.x = u.x * .5 + (p.x < middle ? 0. : .5); col = mix(col, lamps(cone, u, 5., 0.), own * smoothstep(.9, .84, out_)); }
  /* The sheet with the songs; another one comes when another tape is put in, and it is turned for the other side. */
  vec2 r = turned(deck(p, lies) - paper.xy, paperTurn); float cut = box(r, paper.zw, .4);
  if (moving > .5) {
    vec2 q = r - leaves * slide.x; q.x /= max(slide.y, .02); cut = box(q, paper.zw - .6, .4); bool was = all(greaterThan(p, paperStrip.xy)) && all(lessThan(p, paperStrip.xy + paperStrip.zw));
    if (was) { vec2 e = min(p - paperStrip.xy, paperStrip.xy + paperStrip.zw - p); col = mix(col, strip(bare, paperStrip, p), smoothstep(0., 3., min(e.x, e.y))); }
    col *= 1. - .45 * smoothstep(7., 0., cut); col = mix(col, light(seenAt(paper.xy + turned(q, -paperTurn), lies)), fill(cut)); r = q;
  }
  if (cut < 1.) { vec3 c = texture2D(prints, clamp((r / paper.zw * .5 + .5) * vec2(1., sheetH), vec2(.002), vec2(.998, sheetH - .002))).rgb; col *= mix(vec3(1.), c * c * 1.12, fill(cut + .4)); }
  if (p.y < -33. && p.y > -86.) {
    /* The needles: one for each band, behind its own glass. */
    float i = clamp(floor((mm.x - middle) / meters + .5), -7., 7.); vec2 at = vec2(middle + i * meters, -58.5); vec4 v = signal(i + 7., 0.); float part = (v.r * 65280. + v.g * 255.) / 65535. * 1.25 - .1, a = radians(-136. + 92. * part); vec2 to = vec2(cos(a), sin(a));
    vec2 q = flat_(-9.6) - at; float cover = min(11.6 - q.y, length(q - vec2(0., 13.6)) - 4.2), free = fill(box(flat_(-5.4) - at, vec2(24.3, 16.9), 2.)) * (1. - fill(cover));
    col *= 1. - .45 * smoothstep(1.2, 0., seg(flat_(-13.9) - at - vec2(.4, 1.7), vec2(0., 15.), vec2(0., 15.) + to * 24.4)) * free;
    col = mix(col, vec3(.01) + .01 * cSet, fill(seg(flat_(-11.5) - at, vec2(0., 15.), vec2(0., 15.) + to * 25.) - .24) * free);
  }
  if (slope) {
    /* Keys that are down; a lamp lights them from below. */
    vec2 q = deck(p, 5.); float kx = floor(q.x / keyW + 3.), on = 0.;
    if (abs(q.y - keys.y) < 12.6 && kx > -.5 && kx < 5.5) { for (int j = 0; j < 6; j++) if (float(j) == kx) on = down[j]; if (on > 0.) { vec2 c = q - vec2((kx - 2.5) * keyW, keys.y); col = mix(col, strip(pressed, keyStrip, p), on); col += on * seen * cSet * .28 * exp(-c.x * c.x / (keyW * keyW * .15) - c.y * c.y / 110.) * smoothstep(.5, -.5, box(c, vec2(keyW * .5 - .8, 11.), 1.5)); } }
    /* The scale: lamps behind a dark glass, and the needle in front of them. */
    vec2 g0 = deck(p, .3); float g = box(g0 - dial.xy, dial.zw - .3, 1.2);
    if (g < 1.) {
      vec2 b = deck(p, -11.6) - dial.xy; float wash = 0.; for (int i = -2; i <= 2; i++) { float x = (b.x - float(i) * 54.) / 34.; wash += exp(-x * x); }
      float near = (g0.x - needle) / 24.; wash = (.35 + .65 * wash) * (.14 + .86 * smoothstep(-15., 16., b.y)) + .9 * exp(-near * near) * (.3 + .7 * smoothstep(-18., 15., b.y));
      float in_ = fill(g + .2), at = abs(deck(p, -2.).x - needle); col = mix(col, col * .6 + cDial * seen * .075 * wash, in_); col = mix(col, vec3(2.4, .3, .06) * seen, fill(at - .34) * in_); col += vec3(1., .1, .015) * seen * (.2 * exp(-at / 1.1) + .035 * exp(-at / 7.)) * in_;
    }
    /* The display: a lattice of glowing dots, the dark ones just visible. */
    vec2 w = deck(p, .1) - words.xy; float v = box(w, vec2(words.z + 6.3 - step(master, 100.) * 4., 13.2), 1.2);
    if (v < .5) {
      vec2 at = ((deck(p, -3.5) - words.xy) / words.zw * .5 + .5) * vec2(${DOTS}), cell = floor(at), f = (fract(at) - .5) * .5; float inside = step(0., at.x) * step(0., at.y) * step(at.x, ${DOTS[0]}.) * step(at.y, ${DOTS[1]}.), in_ = fill(v + .3);
      vec4 on = texture2D(dots, (cell + .5) / vec2(${DOTS})), halo = texture2D(dots, clamp(at / vec2(${DOTS}), 0., 1.)); float soft = max(px, .06), dot_ = mix(smoothstep(.2 + soft * .5, .2 - soft * .5, max(abs(f.x), abs(f.y))), .6, smoothstep(.25, .45, px));
      col = mix(col, col * .35 + cWords * seen * (inside * dot_ * (.011 + 1.35 * on.r) + .2 * halo.g * inside), in_);
    }
    /* The mark on the knob that chooses the station. */
    if (knob.x < 999.) { vec2 n = turned(deck(p, 16.) - knob.xy, turn); col *= 1. - .93 * fill(seg(n, vec2(0., -5.6), vec2(0., -10.2)) - .55); vec2 c = deck(p, 4.6) - vec2(-101.6, 62.5); if (abs(c.x) < 30. && abs(c.y) < 20.) col = lit(col, c, vec2(4.6, 3.7), .9, 0.); }
    if (d0.y > 104.) {
      /* What is written on the tape over the six faders. */
      vec2 t = deck(p, .25); float j = floor(t.x / pitch + 3.);
      if (abs(t.y - 115.3) < 5.1 && j > -.5 && j < 5.5) { vec2 u = vec2(fract(t.x / pitch), (t.y - 110.2) / 10.2); vec3 c = texture2D(prints, vec2((u.x + mod(j, 3.)) / 3., 1. - cellH * (2. - floor(j / 3.) - u.y))).rgb; col = (col + .04 * seen * cSet * smoothstep(5.1, 3.6, abs(t.y - 115.3))) * c * c; }      /* a lamp under it, so that they can be read in the dark */
      /* Lights beside every fader, and the buttons above them. */
      vec2 l = deck(p, -.25); float i = floor(l.x / pitch), lx = l.x - (i + .5) * pitch - ladder; vec4 now = signal(i + 16., 1.);
      float cell = (186. - l.y) / ${(44 / LIGHTS).toFixed(5)}, n = floor(cell), high = now.r * ${LIGHTS}.; vec3 c = n < 10. ? cWords * .5 : n < 12. ? vec3(1., .42, .06) * .9 : vec3(1.1, .08, .03); float in_ = step(0., n) * step(n, ${LIGHTS - 1}.);
      col += c * seen * in_ * (fill(max(abs(lx) - 1.5, (abs(fract(cell) - .5) - .36) * 3.14)) * (.03 + .97 * clamp(high - n, 0., 1.)) + clamp(high - cell + .5, 0., 1.) * (.1 * exp(-max(abs(lx) - 1.5, 0.) / 1.2) + .018 * exp(-abs(lx) / 6.)));
      vec2 b = deck(p, 4.2); i = floor(b.x / pitch); lx = b.x - (i + .5) * pitch - ladder; now = signal(i + 16., 1.);
      if (b.y > 118. && b.y < 146.) { float code = floor(now.a * 255. + .5), second = floor(code / 4.); col = lit(col, vec2(lx, b.y - 127.1), vec2(small, 2.7), now.g, code - 4. * second); col = lit(col, vec2(lx, b.y - 135.5), vec2(small, 2.7), now.b, second); }
    } else if (abs(d0.x) > master) {
      vec2 b = deck(p, 4.2); float a = abs(b.x) - master, n = floor(a / 36.), lx = (a - (n + .5) * 36.) * sign(b.x), i = b.x < 0. ? 15. - n : 16. + n; vec4 now = signal(i, 2.), code = floor(signal(i, 3.) * 255. + .5); bool r_ = lx > 0.; lx = abs(lx) - 7.;
      if (b.y < 62.) col = lit(col, vec2(lx, b.y - 32.4), vec2(3.5, 3.1), r_ ? now.g : now.r, r_ ? code.g : code.r); else col = lit(col, vec2(lx, b.y - 99.6), vec2(3.5, 3.1), r_ ? now.a : now.b, r_ ? code.a : code.b);
    }
    /* The caps themselves. */
    vec2 h = deck(p, ${CAP_UP.toFixed(1)});
    if (h.y > 118. && h.y < 200.) for (int j = 0; j < 6; j++) {
      vec2 r = (h - vec2((float(j) - 2.5) * pitch + slot, stand[j]) - vec2(${CAP[0]}., ${CAP[1]}.)) / vec2(${CAP[2]}., ${CAP[3]}.);
      if (r.x > .01 && r.x < .99 && r.y > .01 && r.y < .99) { vec2 u = vec2((r.x + float(j)) / 6., r.y); col = mix(col, lamps(caps, u, 6., (${MID} - stand[j]) * .05), texture2D(caps, vec2(u.x, (5. + u.y) / 6.)).g); }
    }
    col += seen * (cWords * .012 * exp(-max(v, 0.) / 7.) + cDial * .01 * exp(-max(g, 0.) / 9.));
  }
  /* The recording room behind the glass: what light there is, spots along the wall, a lamp and bulbs, an accent. */
  float cover = texture2D(edge, (p - sheet.xy) / sheet.zw).r;
  if (cover < .999) {
    vec2 u = clamp((p + vec2(farX + 420., 205.)) / vec2(912., 128.), vec2(.002), vec2(.998, .99)) * vec2(1., .25);
    col += (1. - cover) * (un(texture2D(behind, u).rgb, far[0]) * cFar0 + un(texture2D(behind, u + vec2(0., .25)).rgb, far[1]) * cFar1 * (1. + .3 * beat) + un(texture2D(behind, u + vec2(0., .5)).rgb, far[2]) * cFar2 + un(texture2D(behind, u + vec2(0., .75)).rgb, far[3]) * cFar3 * (1. + .5 * beat));
  }
  vec2 c = (p - room.xy) / room.zw - .5; col *= 1. - .8 * dot(c, c);
  col = film(col); col += (rnd(gl_FragCoord.xy + fract(time) * 61.) - .5) * .022; gl_FragColor = vec4(col, 1.);
}`;

const PICTURES = ["window", "neon", "lamp", "set", "city", "edge", "keys", "bare", "cone", "caps", "shade"];
let styles;
const style = () => new Promise((done) => { const link = Object.assign(document.createElement("link"), {rel: "stylesheet", href: "/radio-console.css"}); link.onload = link.onerror = done; document.head.append(link); });
/** The pictures of one arrangement, and the room behind the glass, which both have; and once, the styles of what lies over them. */
export async function pictures({name}) {
  await (styles ??= style());
  return load({...Object.fromEntries(PICTURES.map((one) => [one, `${name}-${one}`])), behind: "radio-console-room"});
}

// ---- What the needles and the lights show ----
const OCTAVES = Array.from({length: 11}, (_, i) => 20 * 2 ** i), within = (value, low, high) => Math.min(high, Math.max(low, value));
/** Of the meters, in octaves from 20 Hz; the outer ones show both sides. */
const METER = {wide: ["L", "R", .7, 1.7, 2.65, 3.65, 4.65, 5.65, 6.65, 7.65, 8.65, 9.6, 5, "L", "R"], tall: ["L", "R", "L", "R", "L", "R", 2.65, 5.65, 8.65, "L", "R", "L", "R", "L", "R"]};
/** Of the channels, by what is written on their tape: rooms, toms, overheads, kick, snare, hat and bass left of the red faders, strings, brass, sax, voices and effects right of them. */
const CHANNEL = [4.6, 4.8, 2.7, 3.2, 8.6, 1.6, 3.8, 9.1, 2.1, null, null, null, null, null, null, 6.2, 5.7, 5.5, 5.9, 5.2, 6.6, 7.2, 7.6, 0];
export const film = (x) => within((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0, 1) ** .4545;
export const chance = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

export class Scene extends Drawn {
  static set = SET;
  static city = null;
  static samplers = ["window", "neon", "lamp", "set", "city", "edge", "pressed", "bare", "cone", "caps", "shade", "behind", "prints", "dots", "signals"];
  /** What it has beside the fields of the cassette. `tone` is set by its Hands: where the faders stand, from -1 to 1 for the bands and from 0 to 1 for the others. */
  static begin() { return {tone: {on: true, low: 0, mid: 0, high: 0, squeeze: 0, space: 0, volume: 1}, bands: Array(OCTAVES.length).fill(-60), usual: Array(OCTAVES.length).fill(-45), meters: Array(METERS).fill(-40), lights: Array(24).fill(0)}; }
  /** The light in the recording room: what there is, spots along the wall, the lamp and the bulbs, which stay on when the lamp of the desk is off, and an accent. */
  static far({low, top, one, two}, look) { const both = (a, by, b, also) => a.map((value, i) => value * by + b[i] * also); return {K: FAR, light: [both(low, 3, top, 2), both(one, .75, low, .75), linear(look.light.lamp[0], .96), two.map((value) => value * 1.6)]}; }
  constructor(canvas) {
    super(canvas);
    const {gl} = this;
    Object.assign(this, Scene.begin(), {stand: null, signals: new Uint8Array(32 * 4 * 4)});
    gl.activeTexture(gl.TEXTURE0 + this.units.signals.unit);
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.NEAREST);
    this.sharp = gl.getExtension("EXT_texture_filter_anisotropic");
  }
  /** Paper is seen much smaller than it is written, and at an angle. */
  picture(sampler, source) {
    super.picture(sampler, source);
    if (sampler !== "prints") return;
    const {gl, sharp} = this;
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (sharp) gl.texParameteri(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  }
  arrange(layout, images) {
    this.layout = layout;
    for (const [name, image] of Object.entries(images)) this.picture({keys: "pressed"}[name] ?? name, image);
    this.gl.useProgram(this.set);
    const {sheet, eye, dial, words, knob, keyRow, paper, keyStrip, paperStrip, coneStrips, cones, pitch, slot, ladder, small, master, middle, meters, lies, far, arm, leaves} = layout;
    this.give(this.set, {sheet, eye, dial: dial.slice(0, 4), words: words.slice(0, 4), knob: knob.slice(0, 4), keys: keyRow.slice(0, 4), paper: paper.slice(0, 4), paperTurn: paper[4], keyStrip, paperStrip, coneStripL: coneStrips[0], coneStripR: coneStrips[1], coneL: cones[0], coneR: cones[1],
      pitch, slot, ladder, small, master, middle, meters, lies, farX: far, arm, leaves, keyW: keyRow[2] / 3, sheetH: paper[3] / paper[2], cellH: 10.2 / pitch / 3});
    this.gl.uniform1fv(this.place(this.set, "k"), ["window", "neon", "lamp", "set", "city"].map((name) => K[name]));
    this.gl.uniform1fv(this.place(this.set, "far"), FAR);
    this.furnish();
  }
  /** Some buttons are lit on a desk that is in use; which ones does not change. */
  furnish() {
    const {signals, layout} = this, {master} = layout;
    signals.fill(0);
    for (let i = 0; i < 32; i++) {
      const n = i - 16, at = (row) => (row * 32 + i) * 4, [upper, lower] = [chance(i * 7 + 5), chance(i * 7 + 6)], colours = [chance(i * 5 + 1), chance(i * 5 + 2)].map((one) => Math.floor(one * 3));
      if (n < -3 || n > 2) { signals[at(1) + 1] = upper < .3 ? 230 : 0; signals[at(1) + 2] = lower < .3 ? 230 : 0; signals[at(1) + 3] = colours[0] + 4 * colours[1]; }
      const x = (n < 0 ? 15 - i : n) * 36 + master + 18, [px, ps, wide, high] = layout.paper;
      for (let b = 0; b < 4; b++) {
        const own = (n < 0 ? -x : x) + (b % 2 ? 7 : -7), s = b < 2 ? 32.4 : 99.6, hidden = Math.abs(own - px) < wide + 5 && Math.abs(s - ps) < high + 5;
        signals[at(2) + b] = !hidden && chance(i * 11 + b) < .24 ? 230 : 0;
        signals[at(3) + b] = Math.floor(chance(i * 13 + b) * 3);
      }
    }
  }
  dress(mood, look) {
    const {light: [far0, far1, far2, far3]} = Scene.far(mood, look);
    this.goal = {...mood, far0, far1, far2, far3};
  }
  /** The colours of the words on the keys, dark where the keys are bright enough, else as if lit from behind: on the red key, on the others, and on one that is down. */
  get inks() {
    const {layout, goal} = this, lit = (key, lamp) => [0, 1, 2].map((i) => Object.entries(key).reduce((sum, [name, part]) => sum + part[i] * goal[name][i], lamp * goal.set[i]));
    const bright = (light) => light.reduce((sum, value, i) => sum + film(value) ** 2.2 * [.2126, .7152, .0722][i], .05);
    const ink = (light) => { const y = bright(light); return y / .054 > Math.min(4.6, .89 / y) ? "#120d0a" : "#fff1de"; };
    return {red: "#fff4e8", key: ink(lit(layout.ink, 0)), down: ink(lit(layout.ink, .22))};
  }
  /** What is heard: the spectrum before the tone (`bins` from -85 to -15 dB, each `width` hertz wide) or nothing, both sides in decibels, and how long ago it was asked last. */
  hear(spectrum, sides, gone, calm = false) {
    this.calm = calm;
    const {bands, usual, tone, meters, lights} = this, quick = calm ? 1 : Math.min(1, gone * 7.5), slow = Math.min(1, gone * .25);
    for (let b = 0; b < OCTAVES.length; b++) {
      let sum = 1e-9;
      if (spectrum) { const {bins, width} = spectrum, from = Math.max(1, Math.round(OCTAVES[b] * .707 / width)), to = Math.max(from + 1, Math.round(OCTAVES[b] * 1.414 / width)); for (let i = from; i < to && i < bins.length; i++) if (bins[i]) sum += 10 ** ((bins[i] * 70 / 255 - 85) / 10); }
      bands[b] = 10 * Math.log10(sum) + 8;
      if (bands[b] > -75) usual[b] += (bands[b] - usual[b]) * slow;
    }
    // What the tone does to a band: its shelves turn at 180 and 6500 Hz, its bell is at 1400 Hz.
    const shelf = (octave) => !tone.on ? 0 : 12 * (tone.low * within((3.2 - octave) / 2.4 + .5, 0, 1) + tone.mid * Math.exp(-(((octave - 6.1) / 1.5) ** 2)) + tone.high * within((octave - 8.3) / 2.4 + .5, 0, 1));
    // A needle stands near the middle of its scale for what is usual in its band, and moves around it.
    const level = (octave) => { const i = within(Math.round(octave), 0, 10), at = bands[i]; return at < -75 ? -40 : within(at - usual[i] - 6 + within((usual[i] + 30) * .3, -5, 4) + shelf(octave), -40, 3.4); };
    (this.layout.arm ? METER.wide : METER.tall).forEach((one, i) => { const goal = typeof one === "number" ? level(one) : within((sides?.[one === "L" ? 0 : 1] ?? -60) + 13, -40, 3.4); meters[i] += (goal - meters[i]) * quick; });
    const up = (i, goal) => { lights[i] = calm ? goal : goal > lights[i] ? lights[i] + (goal - lights[i]) * Math.min(1, gone * 30) : Math.max(goal, lights[i] - gone * 1.1); }, part = (value) => within((value + 26) / 31, 0, 1);
    const loud = part(Math.max(...(sides ?? [-60])) + 10);
    CHANNEL.forEach((one, i) => { if (one !== null) up(i, one ? part(level(one) - 1 - 6 * chance(i)) : 0); });
    // The lights beside the red faders show what each of them has to do with.
    [part(level(2.3)), part(level(6.1)), part(level(9)), (tone.on && tone.squeeze) * loud, (tone.on && tone.space) * Math.max(loud, (this.tail = Math.max(loud, (this.tail ?? 0) - gone * .5))), loud * tone.volume].forEach((goal, j) => up(9 + j, goal));
  }
  draw() {
    const {gl, mood, layout, signals, meters, lights, tone} = this, size = this.size();
    if (!size) return;
    const {w, h, room} = size, now = performance.now(), gone = within((now - (this.before ?? now)) / 1000, 0, .1), goals = NAMES.map((name, j) => { const part = j < 3 ? .5 + tone[name] / 2 : tone[name]; return TRAVEL[1] + (TRAVEL[0] - TRAVEL[1]) * within(part, 0, 1); });
    this.before = now;
    this.stand = this.stand?.map((at, j) => Math.abs(goals[j] - at) < .05 || this.calm ? goals[j] : at + (goals[j] - at) * Math.min(1, gone * 22)) ?? goals;
    const low = 10 ** (-23 / 20);
    meters.forEach((db, i) => { const value = Math.round(within(((10 ** ((db - 3) / 20) - low) / (1 - low) + .1) / 1.25, 0, 1) * 65535); signals[i * 4] = value >> 8; signals[i * 4 + 1] = value & 255; });
    lights.forEach((level, i) => { signals[(32 + i + 4) * 4] = Math.round(level * 255); });
    // The button above a red fader is lit when it changes something; the one above the volume when nothing is heard.
    NAMES.forEach((name, j) => { const at = (32 + 13 + j) * 4; signals[at + 1] = (name === "volume" ? !tone.volume : tone.on && tone[name]) ? 230 : 0; signals[at + 3] = name === "volume" ? 1 : 2; });
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.set);
    gl.activeTexture(gl.TEXTURE0 + this.units.signals.unit);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 32, 4, 0, gl.RGBA, gl.UNSIGNED_BYTE, signals);
    this.give(this.set, {
      room, time: this.time % 1000, px: room[2] / w, turn: this.turn, push: this.push, needle: this.needle, seen: this.power, beat: this.beat, slide: [Math.abs(this.slide[0]) / 74, this.slide[1]], moving: Number(this.slide[0] !== 0 || this.slide[1] !== 1),
      cWindow: mood.window, cNeon: mood.neon, cLamp: mood.lamp, cSet: mood.set.map((value) => value * this.power), cCity: mood.city, cDial: mood.dial, cWords: mood.words,
      cFar0: mood.far0, cFar1: mood.far1, cFar2: mood.far2, cFar3: mood.far3,
    });
    gl.uniform1fv(this.place(this.set, "down"), this.down);
    gl.uniform1fv(this.place(this.set, "stand"), this.stand);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

/** What is written on paper and tape, on one sheet: the songs of this side above, six pieces of tape at its lower edge. */
export class Prints {
  constructor(layout) { this.layout = layout; this.canvas = Object.assign(document.createElement("canvas"), {width: SHEET, height: SHEET}); }
  // There is no tape to be seen.
  sticker() {}
  blank() {}
  backs() {}
  /** `rows`: title, length and whether it plays. */
  card({print: [, band, stripe]}, {title, side, rows}) {
    const {layout: {paper, head, line: row}, canvas} = this, g = canvas.getContext("2d"), wide = paper[2] * 2, high = paper[3] * 2, big = row * .48, edge = wide * .05;
    g.save();
    g.scale(SHEET / wide, SHEET / wide);
    g.fillStyle = "#fff";
    g.fillRect(0, 0, wide, high);
    g.textBaseline = "middle";
    g.fillStyle = band;
    g.fillRect(edge, head * .3, wide - 2 * edge, head * .7);
    g.fillStyle = stripe;
    g.fillRect(edge, head - .5, wide - 2 * edge, 1);
    g.fillStyle = bright(band) > .5 ? "#131315" : "#fbfaf6";
    g.font = `700 ${head * .56}px ${FONT}`;
    g.fillText(side, edge * 1.8, head * .67);
    write(g, title, edge * 1.8 + head * .62, head * .66, head * .4, wide - 3.6 * edge - head * .62);
    for (const [i, {title: name, length, on}] of rows.entries()) {
      const y = head + (i + .54) * row;
      g.fillStyle = on ? "#14172a" : "#34354a";
      if (on) { g.beginPath(); g.moveTo(edge * 1.1, y - big * .36); g.lineTo(edge * 1.1 + big * .6, y); g.lineTo(edge * 1.1, y + big * .36); g.fill(); }
      g.textAlign = "right";
      g.font = `${on ? 700 : 600} ${big * .84}px ${FONT}`;
      g.fillText(length, wide - edge * 1.3, y);
      g.textAlign = "left";
      // Chinese and Japanese signs have thinner strokes than Latin letters of the same weight.
      write(g, name, edge * 1.1 + big, y, big, wide - 2.4 * edge - big - (length ? big * 2.9 : 0), on || /[\u2e80-\uffef]/.test(name) ? 700 : 600, .8);
      g.fillStyle = "#b9b4a6";
      if (i < ROWS - 1) g.fillRect(edge, y + row * .47, wide - 2 * edge, .16);
    }
    g.restore();
  }
  /** What the six faders are called, by hand. */
  names(words) {
    const {layout: {pitch}, canvas} = this, g = canvas.getContext("2d"), cell = SHEET / 3, k = cell / pitch, high = 10.2 * k;
    for (const [j, text] of words.entries()) {
      g.save();
      g.translate(j % 3 * cell, SHEET - high * (2 - Math.floor(j / 3)));
      g.fillStyle = "#fff";
      g.fillRect(0, 0, cell, high);
      g.translate(cell / 2, high / 2);
      g.rotate(-.035 + .05 * chance(j + 3));
      g.scale(k, k);
      g.fillStyle = "#08080e";
      g.textAlign = "center";
      g.textBaseline = "middle";
      // A long name is written narrower before it is written smaller.
      const big = pitch > 30 ? 7.4 : 6.2, room = pitch - (pitch > 30 ? 4 : 1.6);
      g.font = `700 ${big}px ${HAND}`;
      const narrow = Math.max(.74, Math.min(1, room / g.measureText(text).width));
      g.scale(narrow, 1);
      write(g, text, 0, .3, big, room / narrow, 700, .5, HAND);
      g.restore();
    }
  }
}
