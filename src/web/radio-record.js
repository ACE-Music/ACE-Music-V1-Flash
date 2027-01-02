// Radio as a record player: a compact stereo of the early sixties on an oak table, in the low sun that
// comes through a blind and the leaves of a palm. As the cassette of radio-scene.js it is drawn
// beforehand (src/tools/radio/record/), one picture for each lamp, and the page mixes the light of the
// station. What moves is added here in millimetres of the plate: the record, which turns under a light
// that stands still, the arm with its shadow, the cone, the hands of the instrument, the keys, the leaves.
import {$} from "/dom.js";
import {PRINTS, WRITTEN, bright, write} from "/radio-art.js";
import {Hands as Plain} from "/radio-hands.js";
import {DOTS} from "/radio-scene.js";

/** How the light is written in the pictures: as √(L / (L + K)). */
const K = {sun: .4311, lamp: .1226, set: 1.1529, soft: .2352};
/** What falls on white paper: the numbers printed by layers.py. */
const PAPER = {sun: .4507, lamp: .3904, soft: .3199};
/** The angles of the arm in its strip, from the first to the last one, and where it rests. */
export const FIRST = -10 * Math.PI / 180, SWEEP = 44.6 * Math.PI / 180, REST = -9.5 * Math.PI / 180;
/** 33⅓ turns in a minute, in radians a second. */
const TURN = 100 / 3 / 60 * 2 * Math.PI;
/** The stylus: from the first groove to the last. The arm turns about ARM and is LONG; the middle of the record is at DISC. */
const OUTER = 146.2, INNER = 62, LONG = 206, MARKS = 14;
export const ARM = [313, 47], DISC = [166, 165];
export const groove = (part) => OUTER + (INNER - OUTER) * Math.min(1, Math.max(0, part));
/** The angle of the arm when the stylus is at this part of the side, as on a real one: two sides and the way to the middle are known. */
export function armAt(part) {
  const dx = DISC[0] - ARM[0], dy = DISC[1] - ARM[1], far = Math.hypot(dx, dy), r = groove(part);
  return Math.atan2(-dx, dy) - Math.acos((far * far + LONG * LONG - r * r) / (2 * far * LONG));
}

/**
 * Where everything is, as in radio-scene.js. Beside what the cassette has: `pitch` of the dots on the display, `knob` with its
 * radius, `list` and `backs` (middle, half size, height) for what is touched on the sleeves, `rows` and `columns` of the songs,
 * `scale` (the lines of names on the dial, in millimetres), `change` (how long a record takes to leave and to come, and the two
 * halves of turning it over, in milliseconds). `ox`, `vu`, `spk` and `sleeves` are read by this file alone.
 */
export const WIDE = {
  name: "radio-record", sheet: [-150, -120, 960, 600], eye: [331, 430, 950], view: [720, 450, 331, 197], close: [690, 352, 331, 167],
  dial: [504, 37, 143.4, 19.4], words: [436, 86, 76, 14], pitch: .6, knob: [618, 166, 29], keys: [504, 305, 144, 11.5], keyStrip: [356, 288, 296, 34],
  list: [520.5, 391.3, 146, 26.2, -82.2], backs: [[98.5, 393, 52, 36, -91.9], [204.5, 386, 52, 40, -88.7], [310.5, 391, 52, 36, -85.5]], rows: 8, columns: 2,
  scale: {line: 6.7, lines: 4}, degrees: 2.6, change: [620, 760, 420, 460],
  ox: 0, vu: [586, 86, 62, 14, 98.5, 102.5, 25], spk: [466, 197, 106, 81], k: K,
  sleeves: [[521, 499.5, -.014, -82.2], [415, 508, .034, -85.5], [309, 502, -.030, -88.7], [203, 511, .050, -91.9]],
};
/** Upright, for a phone: the same turntable with the controls below it, and the sleeve with the songs below the set. */
export const TALL = {
  name: "radio-record-tall", sheet: [-122, -90, 512, 760], eye: [277, 430, 950], view: [312, 690, 134, 295],
  dial: [134, 360, 149.2, 25.2], words: [109, 417, 125, 23], pitch: 1, knob: [9999, 0, 0], keys: [134, 469, 150, 19], keyStrip: [-20, 446, 308, 46],
  list: [121.7, 581, 146, 70, -82.2], rows: 5, columns: 1, scale: {line: 11.5, lines: 2}, degrees: 2.6, change: [620, 760, 420, 460],
  ox: -54, vu: [263, 417, 21, 23, 27, 36.5, 24], spk: [9999, 0, 1, 1], k: K,
  sleeves: [[121.7, 665.5, .006, -82.2], [9999, 0, 0, -80], [9999, 0, 0, -80], [9999, 0, 0, -80]],
};

const VERTEX = `attribute vec2 at; varying vec2 mm; uniform vec4 room;
void main(){ gl_Position = vec4(at, 0., 1.); mm = room.xy + vec2(at.x * .5 + .5, .5 - at.y * .5) * room.zw; }`;
/** The sheet with everything that is printed: the songs, the label and three covers; x, y, width and height in its pixels, and pixels for a millimetre. */
export const SHEET = [2044, 1620], SONGS = [0, 0, 1575, 900, 5], LABEL = [0, 900, 700, 700, 7], COVERS = [700, 900, 448, 720, 4];
export const SUN = [.7776, .3142, .5446];
const f = (value) => Number(value).toFixed(5);
const SET = `precision highp float;
varying vec2 mm;
uniform sampler2D sun, sway, lamp, set, soft, pressed, cone, arm, empty, light, prints, dots, dust;
uniform float px, time, leaves, k[4], seen, turned, smear, spin, frame, lift, push, needle, pitch, ox, knobTurn, moving, floorY, marks[${MARKS}], down[6];
uniform vec2 swing, level;
uniform vec3 eye, knob, cSun, cLamp, cSet, cSoft, cDial, cWords;
uniform vec4 sheet, keyStrip, keys, dial, words, vu, hands, spk, disc, room, sleeves[4];
float rnd(vec2 p){ p = fract(p * vec2(.1031, .11369)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x * 7.13); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(rnd(i), rnd(i + vec2(1., 0.)), f.x), mix(rnd(i + vec2(0., 1.)), rnd(i + vec2(1., 1.)), f.x), f.y); }
float box(vec2 p, vec2 h, float r){ vec2 q = abs(p) - h + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float fill(float d){ return clamp(.5 - d / px, 0., 1.); }
vec2 rot(vec2 p, float a){ float c = cos(a), s = sin(a); return vec2(c * p.x + s * p.y, -s * p.x + c * p.y); }
/* Where the ray through p meets the plane that lies z nearer. */
vec2 plane(vec2 p, float z){ return eye.xy + (p - eye.xy) * (eye.z - z) / eye.z; }
vec3 un(vec3 y, float k){ y *= y; return y * k / (1.004 - y); }
/* The light at a place, by lamp: shadows of what moves are laid on each of them. */
struct Lit { vec3 sun, lamp, set, soft; };
Lit base(vec2 p){
  vec2 u = (p - sheet.xy) / sheet.zw;
  return Lit(mix(un(texture2D(sun, u).rgb, k[0]), un(texture2D(sway, u).rgb, k[0]), leaves), un(texture2D(lamp, u).rgb, k[1]), un(texture2D(set, u).rgb, k[2]), un(texture2D(soft, u).rgb, k[3]));
}
/* A part of the picture in another state: its five lamps one below the other. */
Lit strip(sampler2D s, vec4 at, vec2 p){
  vec2 u = clamp((p - at.xy) / at.zw, .004, .996); u.y *= .2; const vec2 d = vec2(0., .2);
  return Lit(mix(un(texture2D(s, u).rgb, k[0]), un(texture2D(s, u + d).rgb, k[0]), leaves), un(texture2D(s, u + 2. * d).rgb, k[1]), un(texture2D(s, u + 3. * d).rgb, k[2]), un(texture2D(s, u + 4. * d).rgb, k[3]));
}
Lit mixed(Lit a, Lit b, float t){ return Lit(mix(a.sun, b.sun, t), mix(a.lamp, b.lamp, t), mix(a.set, b.set, t), mix(a.soft, b.soft, t)); }
/* How much of the sun comes through the blind and the leaves to a place of the turntable, which lies z high. */
const vec2 SLANT = vec2(${f(SUN[0] / SUN[2])}, ${f(SUN[1] / SUN[2])});
float through(vec2 t, float z){
  vec2 u = clamp((t - SLANT * z - vec2(-70., -80.)) / vec2(460., 420.), .003, .997); u.y /= 3.;
  float a = texture2D(light, u).r, b = texture2D(light, u + vec2(0., .33333)).r; return mix(a * a, b * b, leaves);
}
float warmth(vec2 t){ vec2 u = clamp((t - vec2(-70., -80.)) / vec2(460., 420.), .003, .997); float y = texture2D(light, vec2(u.x, (u.y + 2.) / 3.)).r; return y * y; }
/* The shadow of the arm: how near the ray o + t·d passes to its parts. In the measures of the arm: x from its axis to the stylus. */
float rod(vec3 o, vec3 d, vec3 a, vec3 b, float r, float wide, bool flat_){
  vec3 u = b - a, w = o - a; float B = dot(d, u), C = dot(u, u), D = dot(d, w), E = dot(u, w), s = (E - B * D) / max(C - B * B, .001), q = clamp(s, 0., 1.), t = max(0., q * B - D);
  float away_ = flat_ ? max(length(w + d * max(0., s * B - D) - u * s) - r, abs(s - .5) * sqrt(C) - .5 * sqrt(C)) : length(w + d * t - u * q) - r;
  return smoothstep(-1., 1., away_ / (wide * t + .18 + px * .5));
}
vec2 head(vec2 q){ q -= vec2(165.8, -17.9); return vec2(.91355 * q.x + .40674 * q.y, -.40674 * q.x + .91355 * q.y); }
float shadow(vec3 o, vec3 d, float wide){
  float v = rod(o, d, vec3(0., 0., 24.5), vec3(165.5, -17.9, 22.3), 3.1, wide, false);
  v = min(v, rod(o, d, vec3(-50.7, 5.47, 24.5), vec3(-20.4, 2.2, 24.5), 12.2, wide, true));
  v = min(v, rod(o, d, vec3(152.1, -16.4, 22.4), vec3(163., -17.6, 22.4), 4.9, wide, true));
  v = min(v, rod(o, d, vec3(206.5, -8.5, 22.3), vec3(220.1, -14.5, 25.), 1., wide, false));
  float t = (22.1 - o.z) / d.z; vec2 h = head(o.xy + d.xy * t); float e = wide * t + .18 + px * .5;
  float s = min(max(box(h - vec2(28., 0.), vec2(23.5, 8.8), 2.6), (abs(h.y) - 8.8 + (10. - h.x) * .42) * .92), box(h - vec2(4., 0.), vec2(6., 3.6), 1.2));
  for (int i = 0; i < 3; i++) { float z = 14.2 + 3.2 * float(i); s = min(s, box(head(o.xy + d.xy * (z - o.z) / d.z) - vec2(36., 0.), vec2(10.5, 7.3), .6)); }
  return min(v, smoothstep(-1., 1., s / e));
}
vec3 sheetAt(vec4 at, vec2 q){ vec3 c = texture2D(prints, (at.xy + clamp(q, vec2(1.), at.zw - 1.)) / vec2(${SHEET.map(f)})).rgb; return c * c; }
vec3 film(vec3 x){ return pow(clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0., 1.), vec3(.4545)); }
void main(){
  vec2 p = mm, o = vec2(ox, 0.), C = vec2(${DISC.map(f)}) + o; Lit l = base(p);
  /* Keys that are down. */
  if (box(p - keys.xy, keys.zw, 2.) < 0.) { float w = keys.z / 3., i = floor((p.x - keys.x + keys.z) / w), d = 0.; for (int j = 0; j < 6; j++) if (float(j) == i) d = down[j]; if (d > 0.) l = mixed(l, strip(pressed, keyStrip, p), d); }
  /* The record, which can be lifted off, turned over and laid down again. q: where on it we are. */
  float high = 12.7 + disc.w; vec2 q = plane(p, high) - C - disc.xy; q.x /= max(disc.z, .02); float r = length(q), on = fill((r - 150.3) * max(disc.z, .2));
  if (moving > .5) {
    l = mixed(l, strip(empty, vec4(12. + ox, 11., 308., 308.), p), fill(length(plane(p, 10.7) - C) - 151.));
    vec2 far = plane(p, p.y < 0. ? -95. : 0.) + SLANT * (high + (p.y < 0. ? 95. : 0.)) - C - disc.xy; far.x /= max(disc.z, .05);
    l.sun *= mix(1., mix(.12, 1., smoothstep(-3., 3., (length(far) - 150.) * max(disc.z, .1))), min(1., disc.w / 12.)); l.soft *= mix(1., mix(.5, 1., smoothstep(-30., 40., length((plane(p, 0.) - C - disc.xy) / vec2(max(disc.z, .1), 1.)) - 150.)), min(1., disc.w / 30.));
    /* The light on it is that of its place on the platter; but there the pin stands in its hole, and has a shadow. */
    if (on > 0.) { Lit home = base(eye.xy + (C + q * max(1., 15. / max(r, .1)) - eye.xy) * eye.z / (eye.z - 12.7)); l = mixed(l, home, on); }
  }
  /* The shadow of the arm, on the record, on the plate and on the table. It takes the light that comes straight, not what the room gives back. */
  vec2 t = p - o;
  if (t.x > -60. && t.x < 400. && t.y < 330. && on * disc.w < 14.) {
    float z = on > .5 ? high : length(plane(p, 6.) - C) < 156. ? 7. : p.y < 0. ? -95. : 0.; vec2 at = plane(p, z) - o, a = at - vec2(${ARM.map(f)}); vec3 s = vec3(-swing.x * a.x + swing.y * a.y, -swing.y * a.x - swing.x * a.y, z - lift);
    vec3 d = vec3(${SUN.map(f)}), e = vec3(-105., 395., 400.) - vec3(at, z); e /= length(e);
    float glossy = on > .5 && r > 49.7 ? .02 : .09, g = through(at, z), v = shadow(s, vec3(-swing.x * d.x + swing.y * d.y, -swing.y * d.x - swing.x * d.y, d.z), .004);
    l.sun *= (g * v + glossy) / (g + glossy);
    l.lamp *= mix(glossy, 1., shadow(s, vec3(-swing.x * e.x + swing.y * e.y, -swing.y * e.x - swing.x * e.y, e.z), .1));
    l.soft *= mix(.5, 1., shadow(s, vec3(-swing.x * -.34 + swing.y * -.16, -swing.y * -.34 - swing.x * -.16, .927), .55));
  }
  /* The dots on the rim. In the flicker of their own lamp they stand still; in daylight they run into each other. */
  vec2 rim = plane(p, 6.7) - C; float ring = length(rim);
  if (ring > 150.5 && ring < 157. && on < 1.) {
    float w = 6.2831853 / 180., a = atan(rim.y, rim.x), band = smoothstep(151.3, 151.9, ring) * smoothstep(156.1, 155.5, ring), dot_ = smoothstep(.5, -.5, box(vec2((mod(a + 9. * w, w) - .5 * w) * ring, ring - 153.7), vec2(1.45, 1.5), .45) / max(px, .25));
    float still = mix(1., mix(.07, 1., dot_), band * (1. - on)), blurred = mix(1., mix(.07, .6, smoothstep(1.9, 1.2, abs(ring - 153.7))), band * (1. - on)), day = mix(still, blurred, spin); l.sun *= day; l.lamp *= day; l.soft *= day; l.set *= still;
  }
  vec3 col = l.sun * cSun + l.lamp * cLamp + l.set * cSet + l.soft * cSoft;
  if (on > 0.) {
    vec2 own = rot(q, turned);
    if (r > 49.7) {
      /* The grooves are not the same all round: that goes with the record, the light over it does not. */
      float m = .8 + .24 * noise(own * .045 + 7.) + .17 * noise(own * .13 + 3.); m *= 1. + .5 * (noise(vec2(r * .9, atan(own.y, own.x) * 1.4 + 9.)) - .5) * smoothstep(61., 66., r);
      /* Between two songs the record is smooth: it shows the dark of the room, and a thin line at its edge. */
      for (int i = 0; i < ${MARKS}; i++) if (marks[i] > 1.) { float e = r - marks[i]; m *= mix(1., .24, smoothstep(.75 + px * .5, .5 - px * .2, abs(e))); m *= 1. + .9 * exp(-pow((e - .95) / (.22 + px * .3), 2.)); }
      col *= mix(1., m, on);
    } else if (r < 51.) {
      vec3 c = vec3(0.); for (int i = 0; i < 5; i++) c += sheetAt(vec4(${LABEL.slice(0, 4).map(f)}), (rot(own, smear * (float(i) - 2.)) + 50.) * ${f(LABEL[4])}) / 5.;
      float pin = length(plane(p, 19.3) - C) - 3.6; col *= mix(vec3(1.), c * 1.2, fill(r - 49.7) * (moving > .5 ? 1. : fill(3.75 - r) * fill(-pin)));
      if (moving > .5) col = mix(col, vec3(.004), fill((r - 3.6) * max(disc.z, .2)));
    }
    /* Dust and hairs lie on it and turn with it. */
    float speck = 0.; for (int i = 0; i < 3; i++) speck += texture2D(dust, rot(own, smear * .5 * (float(i) - 1.)) / 300.6 + .5).r / 3.;
    col += on * speck * .5 * (through(q + ${`vec2(${DISC.map(f)})`}, 12.7) * ${f(PAPER.sun)} * cSun + warmth(q + ${`vec2(${DISC.map(f)})`}) * ${f(PAPER.lamp)} * cLamp + ${f(PAPER.soft)} * cSoft);
  }
  /* The cone in the dark behind the slots: it comes out with the bass. */
  vec2 sp = p - spk.xy;
  if (abs(sp.x) < spk.z + 1. && abs(sp.y) < spk.w + 1.) {
    vec2 back = plane(p, -2.4) - spk.xy; float row = floor(sp.y / 6.48 + .5) * 6.48, row2 = floor(back.y / 6.48 + .5) * 6.48, open = fill(box(vec2(sp.x, sp.y - row), vec2(106., 1.85), 1.85)) * fill(box(vec2(back.x, back.y - row2), vec2(106., 1.85), 1.85));
    vec2 mid = vec2(464.9, 192.5) - vec2(358., 114.), v = p - vec2(358., 114.); float d = length(v - mid); v = mid + (v - mid) * (1. - .05 * push * smoothstep(68., 50., d)); v = clamp(v / vec2(216., 166.), .004, .996); v.y *= .5;
    vec3 deep = un(texture2D(cone, v).rgb, k[1]) * cLamp * .5 + un(texture2D(cone, v + vec2(0., .5)).rgb, k[3]) * (cSoft * .62 + cSun * .11); col += open * deep * (1. + .5 * push);
  }
  /* The sleeves: the songs of this side, and the newest records that were kept. Each lies on the next; their edges have lost some ink. */
  if (p.y > floorY) {
    float free = 1.;
    for (int i = 0; i < 4; i++) {
      vec4 s = sleeves[i]; vec2 v = rot(plane(p, s.w) - s.xy, s.z); float d = box(v, vec2(157.1), .8), a = free * fill(d);
      if (a > 0.) {
        float own_ = float(i), worn = clamp((exp(d / .55) * .8 + (.6 * noise(v * .22 + 50. + own_) + .4 * noise(v * .9 + 90. + own_)) * .66 - .7) / .14, 0., 1.) * .45;
        vec3 c = i == 0 ? sheetAt(vec4(${SONGS.slice(0, 4).map(f)}), (v + 157.5) * ${f(SONGS[4])}) : sheetAt(vec4(${f(COVERS[0])} + (3. - own_) * ${f(COVERS[2])}, ${COVERS.slice(1, 4).map(f)}), (v + 157.5) * ${f(COVERS[4])});
        c = mix(c * (i == 0 ? 1.2 : 1.), vec3(.9, .86, .78), worn); col *= mix(vec3(1.), c, a);
      }
      free *= 1. - fill(d - .4);
    }
  }
  /* The instrument: two hands that turn about a point far below its window. */
  float window_ = box(plane(p, -.4) - vu.xy, vu.zw - .6, 1.6);
  if (window_ < 0.) {
    for (int i = 0; i < 2; i++) {
      float a = i == 0 ? level.y : level.x; vec2 to = vec2(sin(a), -cos(a)), from = vu.xy + vec2(0., hands.x), s = plane(p, -3.2) - from + vec2(1.3, -.2), n = plane(p, i == 0 ? -1.7 : -2.1) - from;
      col *= 1. - .4 * clamp(1. - length(s - to * clamp(dot(s, to), 0., hands.y)) / .9, 0., 1.);
      float d = length(n - to * clamp(dot(n, to), 0., hands.y)) - .32; col = mix(col, (i == 0 ? vec3(.5, .045, .011) : vec3(.014, .013, .013)) * (max(col.r, max(col.g, col.b)) + .12), fill(d));
    }
  }
  /* The mark on the knob. */
  vec2 n = rot(plane(p, 13.2) - knob.xy, knobTurn); float mark = length(n - vec2(0., clamp(n.y, -26.2, -18.5))) - .6; col = mix(col, col * vec3(.5, .09, .03) + cSoft * vec3(.03, .006, .002) + .003, fill(mark));
  /* The scale: lamps behind a dark glass, and the needle in front of them. */
  float g = box(plane(p, -.4) - dial.xy, dial.zw, 1.6);
  if (g < 0.) {
    vec2 b = plane(p, -12.6) - dial.xy; float wash = 0.; for (int i = -2; i <= 2; i++) { float x = (b.x - float(i) * 56.) / 36.; wash += exp(-x * x); }
    float near = (p.x - needle) / 26., up = b.y / dial.w; wash = (.35 + .65 * wash) * (.16 + .84 * pow(clamp(up * .5 + .5, 0., 1.), 1.5)) + .9 * exp(-near * near) * (.3 + .7 * smoothstep(-1.1, .85, up));
    col = mix(col, min(col, .25) * .5 + cDial * seen * .075 * wash, fill(g + .2));
    float at = abs(plane(p, -3.).x - needle); col = mix(col, vec3(2.4, .3, .06) * seen, fill(at - .34) * fill(g + .2)); col += vec3(1., .1, .015) * seen * (.2 * exp(-at / 1.1) + .035 * exp(-at / 7.)) * fill(g);
  }
  /* The display: a lattice of glowing dots, the dark ones just visible. */
  float v = box(plane(p, -.5) - words.xy, words.zw - .5, 1.6);
  if (v < 0.) {
    vec2 w = plane(p, -3.5) - words.xy, at = w / pitch + vec2(${DOTS.map(f)}) * .5, cell = floor(at), e = (fract(at) - .5) * pitch; float inside = step(0., at.x) * step(0., at.y) * step(at.x, ${DOTS[0]}.) * step(at.y, ${DOTS[1]}.);
    vec4 lit = texture2D(dots, (cell + .5) / vec2(${DOTS.map(f)})), halo = texture2D(dots, clamp(at / vec2(${DOTS.map(f)}), 0., 1.)); float soft_ = max(px, .06), dot_ = smoothstep(.4 * pitch + soft_ * .5, .4 * pitch - soft_ * .5, max(abs(e.x), abs(e.y)));
    dot_ = mix(dot_, .6, smoothstep(.5, .9, px / pitch));
    col = mix(col, min(col, .25) * .3 + cWords * seen * (inside * dot_ * (.011 + 1.35 * lit.r) + .2 * halo.g * inside), fill(v + .3));
  }
  /* What the lamps give to the air and the glass around them. */
  col += seen * (cWords * .016 * exp(-max(box(p - words.xy, words.zw, 2.), 0.) / 7.) + cDial * .014 * exp(-max(box(p - dial.xy, dial.zw, 2.), 0.) / 9.)) + cSet * .012 * exp(-max(box(p - vu.xy, vu.zw, 2.), 0.) / 8.);
  /* The arm, which was drawn at eight angles; one goes over into the next. Blind and leaves pass over it as over the record. */
  vec2 top = plane(p, 22.3 + lift) - o, a = top - vec2(${ARM.map(f)}), u = (vec2(-swing.x * a.x + swing.y * a.y, -swing.y * a.x - swing.x * a.y) + vec2(62., 30.)) / vec2(288., 52.);
  if (u.x > 0. && u.x < 1. && u.y > 0. && u.y < 1. && on * disc.w < 14.) {
    u = clamp(u, .006, .994); float i0 = min(floor(frame), 6.), part = clamp(frame - i0, 0., 1.), cover = 0.; vec3 s = vec3(0.), w = vec3(0.), e = vec3(0.);
    for (int j = 0; j < 2; j++) {
      float i = i0 + float(j), by = j == 0 ? 1. - part : part, col_ = i > 3.5 ? 1. : 0.; vec2 at = vec2((u.x + col_) * .5, ((i - 4. * col_) * 4. + u.y) / 16.); const vec2 d = vec2(0., .0625);
      s += by * un(texture2D(arm, at).rgb, k[0]); w += by * un(texture2D(arm, at + d).rgb, k[1]); e += by * un(texture2D(arm, at + 2. * d).rgb, k[3]); cover += by * texture2D(arm, at + 3. * d).r;
    }
    col = col * (1. - cover) + s * cSun * mix(.1, 1., through(top, 23.)) + w * cLamp + e * cSoft;
  }
  vec2 c = (p - room.xy) / room.zw - .5; col *= 1. - .8 * dot(c, c);
  col = film(col); col += (rnd(gl_FragCoord.xy + fract(time) * 61.) - .5) * .022; gl_FragColor = vec4(col, 1.);
}`;

const calm = matchMedia("(prefers-reduced-motion: reduce)"), between = (from, to, x) => Math.min(1, Math.max(0, (x - from) / (to - from)));
const light = ([r, g, b]) => .3 * r + .59 * g + .11 * b;
/**
 * What this room makes of the lamps of a station: the window is the sun, or at night the light of the street, and the neon and the
 * sky are the soft light of the room. Without the lamp the page also gives less of the window and the sky; here the warm lamp goes
 * out, and enough of the others is left to read by.
 */
export function roomOf(mood) {
  const lamp = mood.lamp.some(Boolean), window = mood.window.map((value) => lamp ? value : value / .3), top = mood.top.map((value) => lamp ? value : value / .6), low = light(mood.low) / (lamp ? 1 : .55);
  const day = between(.12, .32, low), strong = .24 / Math.sqrt(light(window)) * (1 - day) + .5 * day;
  const sun = window.map((value) => value * strong), soft = mood.neon.map((value, i) => value * .15 + top[i] * (3 - .3 * day) + mood.city[i] * (.08 + .08 * day));
  const white = sun.map((value, i) => value * PAPER.sun + soft[i] * PAPER.soft), dim = lamp ? 1 : Math.max(.62, .19 / (.6 * light(white) + .4 * Math.max(...white)));
  return {sun: sun.map((value) => value * dim), lamp: mood.lamp.map((value) => value * .62), set: mood.set, dial: mood.dial, words: mood.words, soft: soft.map((value) => value * dim)};
}

const PICTURES = ["sun", "sway", "lamp", "set", "soft", "keys"], SHARED = ["arm", "light", "empty", "cone"];
/** The pictures of one arrangement, ready to be drawn. The turntable is the same in both. */
export async function pictures({name}) {
  return Object.fromEntries(await Promise.all([...PICTURES, ...SHARED].map(async (one) => {
    const image = new Image();
    image.src = `/${SHARED.includes(one) ? WIDE.name : name}-${one}.webp`;
    await image.decode();
    return [one, image];
  })));
}
/** What can be seen, in millimetres, and how many pixels one of them has. In a small window only the set. */
export function fit({view, close = view, sheet}, width, height) {
  const small = Math.min(width / view[0], height / view[1]) < 1.45, [wide, high, x, y] = small ? close : view;
  const one = Math.max(Math.min(width / wide, height / high), width / sheet[2], height / sheet[3]), w = width / one, h = height / one;
  const into = (middle, size, from, all) => Math.min(from + all - size, Math.max(from, middle - size / 2));
  return {one, room: [into(x, w, sheet[0], sheet[2]), into(y, h, sheet[1], sheet[3]), w, h], alone: small && close !== view};
}

/** The angle of a hand of the instrument, whose scale goes from -20 to 3 dB. */
export function handAt(db, spread) {
  const part = 10 ** ((Math.min(3.4, Math.max(-40, db)) - 3) / 20), low = 10 ** (-23 / 20);
  return (-spread + 2 * spread * (part - low) / (1 - low)) * Math.PI / 180;
}

/** The name of the key that opens the drawer. */
export const KEPT = "radio.records";
/** What one touches: the songs and the newest records lie on sleeves, and display and knob have a size of their own. */
export class Hands extends Plain {
  fit() {
    const {layout: {words: [x, y], pitch, knob}, view} = this;
    view.prints.arrange(this.layout, view.room.one * Math.min(devicePixelRatio || 1, 2));
    super.fit();
    this.put($("radio-words"), [x, y, DOTS[0] * pitch / 2, DOTS[1] * pitch / 2], -3.5);
    this.put($("radio-knob"), [...knob, knob[2]], 8);
  }
  songs() {
    const {list} = this.layout;
    this.put($("radio-list"), list, list[4]);
    this.put($("radio-stack"), [this.view.room.room[0], this.view.room.room[1], 0, 0]);
  }
  spine(i) { return this.layout.backs?.[i]; }
}

/** What is printed: the label, the sleeve with the songs of this side, the covers of the newest records that were kept. */
export class Prints {
  constructor() {
    this.canvas = document.createElement("canvas");
    this.minutes = 30;
    this.arrange(WIDE, 4);
  }
  /** Which arrangement it is for, and how many pixels of the screen a millimetre has: much finer print would flicker when it turns. */
  arrange({rows, columns}, pixels) {
    Object.assign(this, {rows, columns, scale: Math.min(1.25, Math.max(.4, pixels / 4))});
    Object.assign(this.canvas, {width: Math.round(SHEET[0] * this.scale), height: Math.round(SHEET[1] * this.scale)});
  }
  piece([x, y, wide, high, fine], draw) {
    const g = this.canvas.getContext("2d");
    g.save();
    g.scale(this.scale, this.scale);
    g.beginPath();
    g.rect(x, y, wide, high);
    g.clip();
    g.translate(x, y);
    g.scale(fine, fine);
    g.textBaseline = "alphabetic";
    draw(g, wide / fine, high / fine);
    g.restore();
  }
  pattern(g, kind, print, x, y, scale) { g.save(); g.translate(x, y); g.scale(scale, scale); PRINTS[kind](g, print); g.restore(); }
  third(g, x, y, size) {
    g.textAlign = "left";
    write(g, "33", x, y, size, 99, 600);
    const wide = g.measureText("33").width;
    write(g, "1", x + wide + .07 * size, y - .3 * size, size * .5, 9, 600);
    write(g, "3", x + wide + .42 * size, y + .03 * size, size * .5, 9, 600);
    g.lineWidth = .055 * size;
    g.strokeStyle = g.fillStyle;
    g.beginPath();
    g.moveTo(x + wide + .2 * size, y + .03 * size);
    g.lineTo(x + wide + .58 * size, y - .7 * size);
    g.stroke();
  }
  /** The label, 100 mm across; that of an album has its cover. */
  sticker({kind, print}, {title, side, minutes, picture}) {
    this.minutes = minutes;
    this.piece(LABEL, (g) => {
      const [paper, band, stripe] = print, ink = bright(paper) < .5 ? "#f4efe2" : "#17171a";
      g.fillStyle = paper;
      g.fillRect(0, 0, 100, 100);
      if (picture) g.drawImage(picture, 0, -24, 100, 100); else this.pattern(g, kind, print, 0, -4, 1);
      g.fillStyle = paper;
      g.fillRect(0, 42, 100, 58);
      g.fillStyle = kind === "slant" ? band : stripe;
      g.fillRect(0, 41.4, 100, 1.1);
      g.fillStyle = ink;
      g.textAlign = "center";
      write(g, title, 50, 70.5, 7.8, 74);
      write(g, side, 20, 55.5, 11.5, 20);
      g.letterSpacing = ".5px";
      write(g, "ACE MUSIC", 50, 78.2, 3.7, 40, 600);
      g.letterSpacing = "0px";
      this.third(g, 72, 54.6, 5.6);
    });
  }
  /** That of a record one makes oneself: white, and written by hand. */
  blank({print: [, band]}, {title, note, side, minutes}) {
    this.minutes = minutes;
    this.piece(LABEL, (g) => {
      g.fillStyle = "#f1eee4";
      g.fillRect(0, 0, 100, 100);
      g.strokeStyle = band;
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(50, 50, 45.6, 0, 7);
      g.stroke();
      g.fillStyle = band;
      g.textAlign = "center";
      write(g, side, 20, 53.8, 11.5, 20);
      write(g, "ACE MUSIC", 50, 20, 3.7, 40, 600);
      this.third(g, 72, 52.6, 5.6);
      g.fillStyle = "rgb(40 50 90 / .3)";
      for (const [y, half] of [[32, 30], [72, 34], [82, 24]]) g.fillRect(50 - half, y, 2 * half, .25);
      g.fillStyle = "#23305c";
      g.textAlign = "center";
      write(g, title, 50, 70.2, 9.4, 66, 700, .6, WRITTEN);
      write(g, note, 50, 80.4, 5.6, 46, 400, .6, WRITTEN);
    });
  }
  /** The sleeve, 315 mm wide. `rows`: title, length and whether it plays. */
  card({kind, print}, {title, side, rows}) {
    const {columns = 2, rows: most = 8, minutes} = this, lines = most / columns;
    this.piece(SONGS, (g, wide, high) => {
      const [, band, stripe] = print, ink = "#14161d";
      g.fillStyle = "#ece6d6";
      g.fillRect(0, 0, wide, high);
      let top = 2.5, line = 28, size = 12.5;
      if (columns > 1) {
        top = 22.5; line = 13.1; size = 8;
        g.save();
        g.beginPath();
        g.rect(0, 77, wide, high);      // below the last line
        g.clip();
        this.pattern(g, kind, print, 0, 82, 3.15);
        g.restore();
        g.fillStyle = band;
        g.fillRect(0, 0, wide, 19.5);
        g.fillStyle = stripe;
        g.fillRect(0, 19.5, wide, 1.5);
        g.fillStyle = bright(band) > .5 ? "#131315" : "#fbfaf6";
        write(g, side, 11, 15.2, 15, 20);
        write(g, title, 27, 13.9, 11.4, 215);
        this.third(g, 256, 13.5, 6.4);
        g.textAlign = "right";
        write(g, `${minutes} min`, 304, 13.5, 6.4, 30, 600);
      }
      const step = (wide - 11) / columns, room = step - 12;
      for (let i = 0; i < most; i++) {
        const x = 11 + Math.floor(i / lines) * step, y = top + (i % lines + 1) * line, row = rows[i], base = y - line * .16;
        g.fillStyle = "#b3ab9b";
        g.fillRect(x, y + line * .045, room, .3);
        if (!row) continue;
        g.fillStyle = ink;
        if (row.on) { const a = size * .78; g.beginPath(); g.moveTo(x + .3, base - a); g.lineTo(x + .3 + a * .8, base - a * .5); g.lineTo(x + .3, base); g.fill(); }
        g.textAlign = "right";
        write(g, row.length, x + room, base, size * .86, 40, row.on ? 700 : 600);
        g.textAlign = "left";
        write(g, row.title, x + size * 1.25, base, size, room - size * 4.8, row.on ? 700 : 600, .8);
      }
    });
  }
  /** The covers, the newest one last. Their left parts are what can be seen. */
  backs(records) {
    const [x, y, wide, high, fine] = COVERS;
    for (let i = 0; i < 3; i++) this.piece([x + i * wide, y, wide, high, fine], (g, w, h) => {
      const record = records[i];
      if (!record) {       // a plain one of brown paper
        g.fillStyle = "#b09672";
        g.fillRect(0, 0, w, h);
        return;
      }
      const {kind, print} = record.look, [paper] = print;
      g.fillStyle = paper;
      g.fillRect(0, 0, w, h);
      this.pattern(g, kind, print, ["sun", "rings"].includes(kind) ? -46 : 0, kind === "rings" ? 72 : 21, kind === "sun" ? 2 : 2.2);
      g.fillStyle = paper;
      g.fillRect(0, 0, w, 21);
      g.fillStyle = bright(paper) > .5 ? "#17171a" : "#f6f3ea";
      write(g, record.name, 9, 14.6, 9.6, 88);
    });
  }
}
/** What lies on a record that is played: specks, hairs and fine scratches, mostly along the grooves. */
function dusty(size = 1024) {
  const canvas = Object.assign(document.createElement("canvas"), {width: size, height: size}), g = canvas.getContext("2d");
  let seed = 41;
  const roll = () => (seed = seed * 16807 % 2147483647) / 2147483647, place = () => { const a = roll() * 6.283, r = Math.sqrt(.03 + .97 * roll()) * size * .497; return [a, r, size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r]; };
  g.fillStyle = "#000";
  g.fillRect(0, 0, size, size);
  g.strokeStyle = g.fillStyle = "#fff";
  g.lineCap = "round";
  for (let i = 0; i < 620; i++) { const [, , x, y] = place(); g.globalAlpha = .1 + .7 * roll() ** 3; g.beginPath(); g.arc(x, y, .5 + .75 * roll() ** 2, 0, 7); g.fill(); }
  for (let i = 0; i < 90; i++) { const [a, r] = place(); g.globalAlpha = .05 + .13 * roll(); g.lineWidth = .7; g.beginPath(); g.ellipse(size / 2 + 5 * (roll() - .5), size / 2, r, r * (1 + .02 * (roll() - .5)), 0, a, a + .1 + .5 * roll()); g.stroke(); }
  for (let i = 0; i < 10; i++) { const [a, , x, y] = place(), long = 9 + 20 * roll(), turn = a + roll() * 3, bend = (roll() - .5) * long; g.globalAlpha = .2 + .22 * roll(); g.lineWidth = .8; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(turn) * long * .5 - Math.sin(turn) * bend, y + Math.sin(turn) * long * .5 + Math.cos(turn) * bend, x + Math.cos(turn) * long, y + Math.sin(turn) * long); g.stroke(); }
  return canvas;
}

/** What the page sets, and where the record and the arm are. */
export const begin = () => ({side: 1800, at: 0, marks: [], down: Array(6).fill(0), levels: [0, 0], turn: 0, needle: 0, push: 0, slide: [0, 1], power: 0, time: 0, beat: 0, mood: null,
  turned: .35, speed: 0, step: 0, arm: REST, lift: 0, parked: false, before: 0});
/** The same without WebGL. */
export const still = () => import("/radio-record-still.js");

const SAMPLERS = ["sun", "sway", "lamp", "set", "soft", "pressed", "cone", "arm", "empty", "light", "prints", "dots", "dust"];
export class Scene {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext("webgl", {alpha: false, antialias: false, depth: false, powerPreference: "low-power"});
    if (!gl || gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) < SAMPLERS.length) throw new Error("WebGL is missing");
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const program = this.program = gl.createProgram();
    for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, SET]]) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, "at");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.places = {};
    SAMPLERS.forEach((sampler, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
      for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
      gl.uniform1i(this.place(sampler), unit);
    });
    this.picture("dust", dusty());
    Object.assign(this, begin());
  }
  place(name) { return this.places[name] ??= this.gl.getUniformLocation(this.program, name); }
  give(values) {
    const {gl} = this;
    for (const [name, value] of Object.entries(values)) {
      const at = this.place(name);
      if (typeof value === "number") gl.uniform1f(at, value); else gl[`uniform${value.length}fv`](at, value);
    }
  }
  picture(sampler, source) {
    const {gl} = this;
    gl.activeTexture(gl.TEXTURE0 + SAMPLERS.indexOf(sampler));
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
  }
  /** Another arrangement, with its pictures. */
  arrange(layout, images) {
    this.layout = layout;
    for (const [name, image] of Object.entries(images)) this.picture(name === "keys" ? "pressed" : name, image);
    const {gl} = this, {sheet, keyStrip, eye, dial, words, pitch, knob, keys, ox, vu, spk, sleeves, k} = layout;
    this.give({sheet, keyStrip, eye, dial, words, pitch, knob, keys, ox, vu: vu.slice(0, 4), hands: [vu[4], vu[5], 0, 0], spk, floorY: eye[1] + (sleeves[0][1] - 160 - eye[1]) / 1.1 - 4});
    gl.uniform4fv(this.place("sleeves"), sleeves.flat());
    gl.uniform1fv(this.place("k"), [k.sun, k.lamp, k.set, k.soft]);
  }
  /** The light of a station; it comes gradually. */
  dress(mood) { this.goal = roomOf(mood); }
  words(points) {
    const {gl} = this;
    gl.activeTexture(gl.TEXTURE0 + SAMPLERS.indexOf("dots"));
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, DOTS[0], DOTS[1], 0, gl.RGBA, gl.UNSIGNED_BYTE, points);
  }
  /** Colours go over into each other in linear light. */
  ease(part) {
    const now = this.mood, goal = this.goal;
    this.mood = !now ? goal : Object.fromEntries(Object.entries(goal).map(([name, colour]) => [name, colour.map((value, i) => now[name][i] + (value - now[name][i]) * part)]));
  }
  /** So many seconds were played. While a place further on is looked for the record turns as always. */
  wind(seconds) { this.played = Math.min(.1, Math.abs(seconds)); }
  /** The arm goes to its rest, or back to the record. It is there when the promise is kept. */
  park(away) {
    this.parked = away;
    if (calm.matches) return null;
    const end = performance.now() + 2500;
    return new Promise((done) => { const look = () => { if (performance.now() > end || (away ? this.arm < armAt(0) - .07 : !this.lift)) done(); else requestAnimationFrame(look); }; look(); });
  }
  /** The record turns, and the arm follows the groove. For a longer way it is lifted, swung over and lowered again. */
  move() {
    const now = performance.now(), gone = Math.min(.1, (now - this.before) / 1000);
    this.before = now;
    const played = this.played ?? 0, resting = this.parked || this.at < .05, goal = resting ? REST : armAt(this.at / this.side), off = goal - this.arm;
    this.played = 0;
    this.speed = gone ? Math.min(1, played / gone) : 0;
    this.step = calm.matches ? 0 : played * TURN;
    this.turned = (this.turned + this.step) % (2 * Math.PI);
    if (calm.matches) { this.arm = goal; this.lift = 0; return; }
    if (Math.abs(off) > .006) {
      this.lift = Math.min(1, this.lift + gone * 5);
      if (this.lift > .6) this.arm += Math.sign(off) * Math.min(Math.abs(off), gone * Math.min(1.5, .12 + 5 * Math.abs(off)));
    } else { this.arm = goal; this.lift = Math.max(0, this.lift - gone * 4); }
  }
  draw() {
    const {gl, canvas, side, mood, layout} = this, width = canvas.clientWidth, height = canvas.clientHeight, scale = Math.min(devicePixelRatio || 1, 2, Math.sqrt(5.6e6 / (width * height))), w = Math.round(width * scale), h = Math.round(height * scale);
    if (!w || !mood || !layout) return;
    this.move();
    const {room} = fit(layout, width, height), [away, flat] = this.slide, gone = -away / 74, spread = layout.vu[6];
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    this.give({
      room, time: calm.matches ? 0 : this.time % 1000, px: room[2] / w, leaves: .5 + .3 * Math.sin(this.time * .37) + .17 * Math.sin(this.time * .91 + 1.3), seen: this.power,
      turned: this.turned, smear: Math.min(.008, this.step * .07), spin: between(.3, .9, this.speed), swing: [Math.sin(this.arm), Math.cos(this.arm)], frame: (this.arm - FIRST) / SWEEP * 7, lift: 5 * this.lift * this.lift * (3 - 2 * this.lift),
      moving: Number(away !== 0 || flat !== 1), disc: [-470 * gone, 0, flat, 46 * Math.min(1, 4 * gone) + 60 * (1 - flat)], push: this.push, needle: this.needle, knobTurn: this.turn, level: this.levels.map((db) => handAt(db, spread)),
      cSun: mood.sun, cLamp: mood.lamp, cSet: mood.set.map((value) => value * this.power), cSoft: mood.soft, cDial: mood.dial, cWords: mood.words,
    });
    gl.uniform1fv(this.place("down"), this.down);
    gl.uniform1fv(this.place("marks"), Float32Array.from({length: MARKS}, (_, i) => this.marks[i] ? groove(this.marks[i] / side) : 0));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  /** The memory of the graphics card goes back while nobody looks. */
  end() { this.gl.getExtension("WEBGL_lose_context")?.loseContext(); }
}
