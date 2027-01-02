// Radio as a DJ booth in a club: two players, the mixer between them and the long screen with the
// stations behind. As the cassette of radio-scene.js it is drawn beforehand (src/tools/radio/booth/),
// one picture for each lamp; the page mixes the light of the station and adds what moves, in
// millimetres of the plates of the gear: the wheels, the ring of light, the pads, the meters, the
// crossfader, and the knobs, which are real. Texts are the page's own and lie over it (radio-booth.css).
import * as cassette from "/radio-scene.js";
import {PRINTS} from "/radio-art.js";

/** How the light is written in the pictures: as √(L / (L + K)). */
const K = {window: .134, neon: .3516, lamp: .0986, set: .0309, city: .0546};
/** How far a knob is turned from its middle to its end. */
const TURN = .75 * Math.PI;
/** The knobs of the mixer, in the order of the picture. */
const REAL = [["high", -54, 167.5], ["mid", -54, 200], ["low", -54, 232.5], ["volume", 54, 167.5], ["squeeze", 54, 200], ["space", 54, 232.5]];

/** What its last key is called, and what one touches here. */
export const KEPT = "spin.playlists";
export {Hands} from "/radio-booth-hands.js";
/** The same without WebGL. */
export const still = () => import("/radio-booth-still.js");

/**
 * Where everything is, as in radio-scene.js: `dial`, `keys` and `knob` as they are seen; the rest on the plates. Beside what
 * the cassette has: `words` with its own size, `texts` (the other words on the screens: middle and half size), `knobs` (what
 * sets the tone: name, middle, radius; the name stands `under` it), `degrees` (how far the knob of the stations turns for one
 * beat per minute), and `gear`, which only the scene reads.
 */
export const WIDE = {
  name: "radio-booth", k: K, sheet: [-460, -60, 920, 480], eye: [0, 600, 600], view: [616, 385, 0, 184.5], close: [512, 376, -46, 185],
  keyStrip: [-298, 340, 212, 29], knobStrip: [-67, 145, 134, 99], crossStrip: [-26, 317, 58, 48],
  dial: [0, 53.8, 210, 17.8], words: [-204.5, 109, 82, 11], knob: [0, 282], keys: [-192.6, 354.6, 105, 10.9], degrees: 2.45, under: 11.9,
  texts: {bpm: [-106, 109.4, 14, 10.9], dial: [0, 249, 34, 3], next: [189.5, 112.6, 96.5, 13.5], head: [0, 101.6, 67, 4.2], list: [0, 126.2, 68.5, 19.5]},
  knobs: REAL.map(([name, x, y]) => ({name, x, y, r: 7.9})),
  gear: {bar: [0, 64.5, 206, 17.5], left: [-226, 238, 1], right: [226, 238, 1], pads: [-96.8, 272, -18.2, 4], pads2: [96.8, 272, 18.2, 4], caps: [-191.5, 356, 103.2, 10.1], ladders: [8.5, 197], cross: 345.5,
    wave: [-189.5, 126.8, 96.5, 4.4], now: [-189.5, 114.5, 100.1, 17.6], next: [189.5, 114.5, 100.1, 17.6], rows: [0, 122, 70.6, 25.1], row: [126.2, 19.5]},
};
/** The same gear standing upright, for a phone: one player, and the knobs in a row under it. */
export const TALL = {
  name: "radio-booth-tall", k: K, sheet: [-150, -20, 300, 430], eye: [0, 600, 600], view: [180, 390, 0, 195],
  keyStrip: [-90, 280, 180, 29], knobStrip: [-88, 246, 176, 31], crossStrip: [0, 0, 1, 1],
  dial: [0, 41.8, 85.6, 16.8], words: [-13.5, 97, 67.5, 11], knob: [61.5, 155], keys: [0, 293.6, 89.3, 10.9], degrees: 2.45, under: 11.9,
  texts: {bpm: [69, 97, 12, 11], dial: [61.5, 187.3, 30, 3], list: [0, 348.5, 81, 33]},
  knobs: REAL.map(([name], i) => ({name, x: -75 + 30 * i, y: 266, r: 7.9})),
  gear: {bar: [0, 53, 84, 16.5], left: [-29, 184, .58], right: [0, 0, 0], pads: [52.4, 203, 18.2, 3], pads2: [0, 0, 0, 0], caps: [0, 295.5, 87.6, 10.1], ladders: [0, -9999], cross: -9999,
    wave: [0, 112.6, 80, 3.8], now: [0, 101.5, 83.6, 16.1], next: [0, -9999, 1, 1], rows: [0, 348.5, 83.6, 34.6], row: [348.5, 33]},
};

/** As fit of radio-scene.js. In a narrow window the second player goes out of the picture bit by bit, so that the rest stays large enough for a hand. */
export function fit(layout, width, height) {
  const {view, close, sheet} = layout, one = Math.min(height / view[1], Math.max(width / view[0], Math.min(2.1, width / (close ?? view)[0])));
  if (!close) return cassette.fit(layout, width, height);
  const aside = Math.min(1, Math.max(0, (view[0] - width / one) / (view[0] - close[0])));
  return {...cassette.fit({view: [width / one, height / one, aside * close[2], view[3]], sheet}, width, height), alone: false};
}
const VERTEX = `attribute vec2 at; varying vec2 mm; uniform vec4 room;
void main(){ gl_Position = vec4(at, 0., 1.); mm = room.xy + vec2(at.x * .5 + .5, .5 - at.y * .5) * room.zw; }`;
const COMMON = `precision highp float;
varying vec2 mm;
uniform float time;
float rnd(vec2 p){ p = fract(p * vec2(.1031, .11369)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x * 7.13); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(rnd(i), rnd(i + vec2(1., 0.)), f.x), mix(rnd(i + vec2(0., 1.)), rnd(i + vec2(1., 1.)), f.x), f.y); }
float box(vec2 p, vec2 h, float r){ vec2 q = abs(p) - h + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
`;
/* The floor of the club beyond the booth, far out of focus, drawn small: light between people, and small lamps that drift. */
const CLUB = `${COMMON}
uniform vec3 top, low, one, two, three;
uniform float beat;
void main(){
  vec2 p = mm; float h = clamp((38. - p.y) / 90., 0., 1.); vec3 c = low * (.045 - .035 * h) + top * .35;
  for (int i = 0; i < 5; i++) { float n = float(i), x = -265. + 149. * n + 16. * sin(time * .11 + n * 2.), w = 48. + 24. * rnd(vec2(n, 3.)); vec2 d = vec2((p.x - x - (p.y - 20.) * .5) / w, (p.y - 6.) / 40.); c += (i == 0 || i == 3 ? one : i == 4 ? three : two) * (.022 + .03 * rnd(vec2(n, 8.))) * (1. + .5 * beat) * exp(-dot(d, d)); }
  for (int i = 0; i < 120; i++) {
    float n = float(i), a = rnd(vec2(n, 1.3)), b = rnd(vec2(n, 2.7)), s = rnd(vec2(n, 3.9)), pick = rnd(vec2(n, 7.1)), r = 2.6 + 8.4 * s * s;
    vec2 at = vec2(-470. + 940. * a + 7. * sin(time * (.05 + .08 * b) + n), 38. - 100. * b); float d = length(p - at) / r;
    if (d < 1.2) c += (pick < .42 ? one : pick < .76 ? two : three) * smoothstep(1.15, .85, d) * (.6 + .4 * smoothstep(.2, .95, d)) * (.05 + 1.5 * pow(rnd(vec2(n, 11.3)), 3.5)) * (1. - .86 * pow(s, .6)) * .8 * (.7 + .3 * sin(time * (.15 + .5 * b) + n * 2.4)) * (1. + .5 * beat * a);
  }
  gl_FragColor = vec4(sqrt(c / (c + 1.)), 1.);
}`;
const GEAR = `${COMMON}
uniform float px, k[5], down[6], lit[6], turns[6], stations[24], turnL, turnR, mark, needle, seen, played, flip, beat, push, crossAt, crossY;
uniform vec2 level, ring, knobAt[6], station, row, ladders, swing;
uniform vec3 eye, cWindow, cNeon, cLamp, cSet, cCity, cDial, cWords, cOne, cTwo, cThree, cRing, cWhite, wheelL, wheelR, padTone[16];
uniform vec4 sheet, keyStrip, knobStrip, crossStrip, room, bar, padsL, padsR, caps, wave, now, following, rows;
uniform sampler2D window, neon, lamp, set, city, edge, pressed, white, fader, back, art, peaks;
float fill(float d){ return clamp(.5 - d / px, 0., 1.); }
vec2 plane(vec2 p, float z){ return eye.xy + (p - eye.xy) * (eye.z - z) / eye.z; }
vec2 seenAt(vec2 p, float z){ return eye.xy + (p - eye.xy) * eye.z / (eye.z - z); }
vec2 turned(vec2 p, float a){ float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
vec3 un(vec3 y, float k){ y *= y; return y * k / (1.004 - y); }
/* What each lamp gives here: the two stage lights make pools that swing, rings and pads have colours of their own. */
vec3 w0, w1, w2, w3, w4;
vec3 light(vec2 p){
  vec2 u = (p - sheet.xy) / sheet.zw;
  return un(texture2D(window, u).rgb, k[0]) * w0 + un(texture2D(neon, u).rgb, k[1]) * w1 + un(texture2D(lamp, u).rgb, k[2]) * w2 + un(texture2D(set, u).rgb, k[3]) * w3 + un(texture2D(city, u).rgb, k[4]) * w4;
}
/* A part of the picture in another state: its five lamps one below the other. */
vec3 strip(sampler2D s, vec4 at, vec2 p){
  vec2 u = clamp((p - at.xy) / at.zw, .004, .996); u.y *= .2;
  return un(texture2D(s, u).rgb, k[0]) * w0 + un(texture2D(s, u + vec2(0., .2)).rgb, k[1]) * w1 + un(texture2D(s, u + vec2(0., .4)).rgb, k[2]) * w2 + un(texture2D(s, u + vec2(0., .6)).rgb, k[3]) * w3 + un(texture2D(s, u + vec2(0., .8)).rgb, k[4]) * w4;
}
float over(vec2 p){ return clamp(texture2D(edge, (p - sheet.xy) / sheet.zw).r * 2. - 1., 0., 1.); }
vec3 padColour(int n){ vec3 c = vec3(0.); for (int i = 0; i < 16; i++) if (i == n) c = padTone[i]; return c; }
/* A knob. Its mark and its grooves go round and its light stays: a groove leans the surface, and what leans shows the light of the surface beside it. */
vec3 knob(vec3 col, vec2 p, vec2 c, float R, float h, float turn, float grooves, float lean, bool painted){
  vec2 a = p - c, b = (eye.xy - p) / eye.z, top = a + b * h, dir = vec2(sin(turn), -cos(turn)); float flat_ = R - .05 * h;
  if (length(top) < flat_ - .7) {
    float line = max(abs(top.x * dir.y - top.y * dir.x) - .72, 2.2 - dot(top, dir));
    return painted ? mix(col, strip(white, knobStrip, p), fill(line)) : col;
  }
  /* Where the side is met: the nearest point of the cylinder on the way to the eye. */
  float bb = dot(b, b), ab = dot(a, b), q = ab * ab - bb * (dot(a, a) - R * R); if (q < 0.) return col;
  float z = (sqrt(q) - ab) / bb; if (z < 1.4 || z > h + .8) return col; z = min(z, h);
  vec2 at = (a + b * z) / R; float own = atan(at.y, at.x) - turn, shown = smoothstep(1.4, 3., z) * smoothstep(h - .1, h - 2., z), g = cos(own * grooves);
  float d = lean * sin(own * grooves) * shown; vec2 to = normalize(eye.xy - c); float away = acos(clamp(dot(at, to), -1., 1.)); d *= smoothstep(1.35, .9, away + abs(d));
  vec2 from = seenAt(c + turned(at, d) * R, z); vec3 shade = light(from) * (1. - .34 * shown * (.5 - .5 * g));
  if (!painted) return shade;
  float line = max(abs(at.x * dir.y - at.y * dir.x) * R - .72, max(-dot(at, dir), 2.4 - z)); return mix(shade, strip(white, knobStrip, p), fill(line));
}
/* A wheel. The dips of its rim come round every twentieth of a turn: two of them lie beside where one is now, each is fetched from there, and one goes over into the other. */
vec3 wheel(vec3 col, vec2 p, vec3 w, float turn, float bright){
  float s = w.z; vec2 q = plane(p, 9. * s) - w.xy; float r = length(q) / s; if (r > 95. || r < 28.) return col;
  if (r > 75.6) {
    float z = 9.; for (int i = 0; i < 2; i++) { z = 11. - 3.6 * clamp((r - 76.) / 17., 0., 1.); q = plane(p, z * s) - w.xy; r = length(q) / s; }
    if (r > 93.4 || r < 75.6) return col;
    float part = fract(turn / .31415927), a = part * .31415927; vec2 one = seenAt(w.xy + turned(q, -a), z * s), two = seenAt(w.xy + turned(q, .31415927 - a), z * s);
    float u = 1. - part, v = part; if (w.x > 0.) { u *= 1.001 - over(one); v *= 1.001 - over(two); } float sum = u + v; if (sum < .02) return col;
    vec2 n = turned(q / (r * s), -turn); return (light(one) * u + light(two) * v) / sum * (.84 + .34 * noise(n * 4. + vec2(3., r * .1)));
  }
  q = (plane(p, 12. * s) - w.xy) / s; float l = length(q); if (l > 75.1 || l < 30.4) return col;
  /* Traces of fingers and fine scratches in the steel. They turn; the two fans of light do not. */
  vec2 o = turned(q, -turn), n = o / l; float smear = smoothstep(.44, .8, noise(n * 2.3 + vec2(l * .33, 3.)) * .6 + noise(n * 5.3 + vec2(7., l * .71)) * .4);
  col *= 1.06 - .36 * smear;
  for (int i = 0; i < 5; i++) { float j = float(i), t = j * 2.4 + .6; vec2 m = vec2(cos(t), sin(t)) * (38. + 7.3 * j), e = vec2(cos(t * 3.1 + 1.), sin(t * 3.1 + 1.)), v = o - m; float along = dot(v, e), d = abs(dot(v, vec2(-e.y, e.x)) + along * along * .004); vec2 f = turned(vec2(-e.y, e.x), turn); col *= 1. + 1.6 * smoothstep(.16 + px * .6, 0., d) * smoothstep(11., 4., abs(along)) * (.15 + pow(abs(dot(f, vec2(.6, .8))), 6.)); }
  float line = max(abs(o.x) - .9, abs(o.y + 51.) - 15.); return mix(col, bright * (.2 * w0 + .1 * w1 + .08 * w2 + .06 * w4) + .03 * col, fill(line * s) * .92);
}
/* The glass in the middle of a wheel: the print of the station, how far the song is, and the mark that goes round. */
vec3 middle(vec2 p, vec3 w, float turn, float bright, float part){
  vec2 q = (plane(p, 12.1 * w.z) - w.xy) / w.z; float l = length(q), one = px / w.z; if (l > 27.4) return vec3(0.);
  vec2 a = vec2(q.x / max(flip, .02), q.y); vec3 c = texture2D(art, clamp(a / 35.2 + .5, 0., 1.)).rgb; c = c * c * .36 * bright * clamp(.5 - (length(a) - 17.6) * min(flip, 1.) / one, 0., 1.) * step(abs(q.x), 17.7);
  float band = clamp(.5 - (abs(l - 23.9) - .8) / one, 0., 1.), gone = fract(atan(q.x, -q.y) / 6.2831853); c += cWords * band * (.1 + (part >= 0. ? .85 * step(gone, part) : 0.)) * bright;
  vec2 o = turned(q, -turn); return c + cWhite * 1.9 * bright * clamp(.5 - max(abs(o.x) - .68, abs(o.y + 23.4) - 3.2) / one, 0., 1.);
}
/* Rubber pads, lit from below. */
vec3 pads(vec2 p, vec4 w, int first){
  if (w.w < 1.) return vec3(0.); vec2 q = plane(p, 2.8) - w.xy, n = vec2(clamp(floor(q.x / w.z + .5), 0., 1.), clamp(floor(q.y / 18.2 + .5), 0., w.w - 1.)); q -= n * vec2(w.z, 18.2);
  float d = box(q, vec2(7.9), 2.1); if (d > 30.) return vec3(0.); vec3 c = padColour(first + int(n.x + 2. * n.y));
  return c * (fill(d + .2) * (.2 + .95 * exp(-dot(q, q) / 32.)) + step(0., d) * (.1 * exp(-d / 1.6) + .022 * exp(-d / 6.)));
}
/* What pads give to the metal round them: the nearest counts. */
${[["L", 0], ["R", 8]].map(([side, first]) => `vec4 near${side}(vec2 p, vec4 w){
  if (w.w < 1.) return vec4(0.); vec2 m = w.xy + .5 * vec2(w.z, 18.2 * (w.w - 1.)); float d = box(p - m, vec2(18.2, 9.1 * w.w), 2.); if (d > 8.) return vec4(0.);
  vec3 sum = vec3(0.); float all = 0.; for (int i = 0; i < 8; i++) { if (float(i) >= 2. * w.w) break; vec2 at = w.xy + vec2(mod(float(i), 2.) * w.z, floor(float(i) * .5) * 18.2); float e = max(box(p - at, vec2(7.5), 2.), 0.), v = 1. / (e * e + .15); sum += v * padTone[i + ${first}]; all += v; }
  return vec4(sum / all, smoothstep(8., 0., d));
}`).join("\n")}
vec3 glowRing(vec2 p, vec3 w, float power){
  vec2 q = plane(p, 6.3 * w.z) - w.xy; float d = (length(q) / w.z - 95.85) , e = d * w.z, in_ = clamp(.5 - (abs(d) - 1.85) * w.z / px, 0., 1.);
  return cRing * power * (in_ * (1.15 + .35 * (1. - d * d / 3.4)) + .1 * exp(-abs(e) / 1.6) + .026 * exp(-e * e / 50.) + .005 * exp(-e * e / 1150.));
}
vec3 film(vec3 x){ return pow(clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0., 1.), vec3(.4545)); }
void main(){
  vec2 p = mm; float both = smoothstep(25., -25., p.x), hood = over(p), cover = clamp(texture2D(edge, (p - sheet.xy) / sheet.zw).r * 2., 0., 1.); if (wheelR.z == 0.) both = 1.;
  /* The lamps. */
  vec2 a = (p - swing) / (wheelR.z > 0. ? vec2(235., 185.) : vec2(165., 235.)), b = (p - vec2(-swing.x + 20., swing.y)) / (wheelR.z > 0. ? vec2(220., 200.) : vec2(170., 240.));
  float pa = length(a), pb = length(b); w0 = cWindow * (.13 + .87 * exp(-pa * pa * pa)) * (1. + .2 * push); w1 = cNeon * (.22 + .78 * exp(-pb * pb * pb)) * (1. + .3 * push); w2 = cLamp; w4 = cCity;
  vec4 pl = nearL(p, padsL), pr = nearR(p, padsR); w3 = cRing * mix(ring.y, ring.x, both); w3 = mix(w3, pl.rgb * .6, pl.a); w3 = mix(w3, pr.rgb * .6, pr.a); w3 *= seen;
  vec3 col = light(p);
  /* The crossfader: its cap, and its shadow as a part of the light it lies in. */
  if (crossY > -999. && abs(p.y - crossY + 4.) < 25. && abs(p.x - crossAt) < 30.) {
    vec2 q = p - vec2(crossAt, 0.); vec3 cap = strip(fader, crossStrip, q); vec2 c0 = plane(p, 15.4) - vec2(crossAt, crossY), c1 = plane(p, 4.) - vec2(crossAt, crossY); float in_ = fill(max(abs(c0.x) - 5.8, max(-c0.y - 11.2, c1.y - 11.2)));
    vec2 rim = abs(q - crossStrip.xy - .5 * crossStrip.zw) - .5 * crossStrip.zw; col = mix(col * mix(clamp((cap + .006) / (light(q) + .006), 0., 1.), vec3(1.), smoothstep(-6., -1., max(rim.x, rim.y))), cap, in_);
  }
  /* Keys that are down, and the light in them. */
  vec2 kq = plane(p, 3.6) - caps.xy; vec3 shine = vec3(0.);
  if (box(kq, caps.zw + .6, 2.) < 0.) {
    float wide = caps.z / 3., i = clamp(floor((kq.x + caps.z) / wide), 0., 5.), d = 0., on = 0.; for (int j = 0; j < 6; j++) if (float(j) == i) { d = down[j]; on = lit[j]; }
    if (d > 0.) col = mix(col, strip(pressed, keyStrip, p), d);
    vec2 u = vec2(kq.x + caps.z - (i + .5) * wide, kq.y); float v = box(u, vec2(wide * .5 - .7, caps.w), 1.6);
    shine += (i < .5 ? cOne * 1.6 : cWords) * on * fill(v) * (1. - .55 * u.x * u.x * 4. / (wide * wide)) * (1. - .4 * u.y * u.y / 100.) * (.45 + .55 * smoothstep(0., -2.4, v));
  }
  /* The wheels. */
  if (hood < .98) {
    vec3 was = col; if (wheelL.z > 0.) col = wheel(col, p, wheelL, turnL, 1.); if (wheelR.z > 0.) col = wheel(col, p, wheelR, turnR, 1.); col = mix(col, was, hood);
    shine += middle(p, wheelL, turnL, 1., played); if (wheelR.z > 0.) shine += middle(p, wheelR, turnR, .3 + .7 * ring.y, -1.);
  }
  /* The knobs that set the tone. A small lamp over a band says that it stands in its middle. Then the one for the station, with a lamp at every station round it. */
  for (int i = 0; i < 6; i++) {
    vec2 q = p - knobAt[i]; if (abs(q.x) < 10. && q.y > -18. && q.y < 10.) col = knob(col, p, knobAt[i], 7.9, 11., turns[i], 14., .2, true);
    if (i < 3) { float d = length(q + vec2(0., 9.7 + 11. * (eye.y - p.y) / eye.z)), on = smoothstep(.04, .01, abs(turns[i])); if (d < 7.) { col *= 1. - .7 * fill(d - .95); shine += cDial * (fill(d - .7) * (.1 + 1.3 * on) + on * .09 * exp(-d / 1.3)); } }
  }
  vec2 sq = p - station; if (abs(sq.x) < 30. && abs(sq.y) < 30.) {
    col = knob(col, p, station, 15.2, 13.5, mark, 46., .1, false);
    vec2 top = plane(p, 13.) - station, dir = vec2(sin(mark), -cos(mark)); float line = max(abs(top.x * dir.y - top.y * dir.x) - 1., abs(dot(top, dir) - 9.4) - 4.4); vec3 orange = vec3(2.4, .34, .05) * seen; col = mix(col, orange, fill(line)); shine += orange * (.1 * exp(-max(line, 0.) / 1.2));
    float body = length(plane(p, 12.) - station); if (body > 15.) { float l = length(sq); if (abs(l - 25.6) < 5.) for (int i = 0; i < 24; i++) { if (stations[i] > 90.) break; vec2 at = 25.6 * vec2(sin(stations[i]), -cos(stations[i])); float d = length(p - station - at), on = smoothstep(.055, .02, abs(stations[i] - mark)); col *= 1. - .8 * fill(d - 1.25); shine += fill(d - .95) * mix(cDial * .34, orange * 1.1, on) * seen + orange * on * (.13 * exp(-d / 1.7)); } }
  }
  /* The ring of light, and the pads. */
  shine += glowRing(p, wheelL, ring.x) * step(.01, wheelL.z); if (wheelR.z > 0.) shine += glowRing(p, wheelR, ring.y);
  shine += pads(p, padsL, 0) + pads(p, padsR, 8);
  /* The meters: fifteen lamps each. */
  vec2 m = plane(p, -.4) - ladders; if (abs(m.y) < 42. && abs(p.x) < 20.) { float s = p.x < 0. ? level.x : level.y, n = clamp(floor((34.4 - m.y) / 5.05 + .5), 0., 14.); vec2 q = vec2(abs(p.x) - ladders.x, m.y - 34.4 + n * 5.05); float d = box(q, vec2(2.7, 1.75), .3), on = clamp(s - n, 0., 1.); vec3 tone = n > 12.5 ? cOne * 1.5 : n > 9.5 ? cThree * 1.1 : cWords * .95; shine += tone * (fill(d) * (.008 + on) + on * .05 * exp(-max(d, 0.) / 1.5)); }
  /* The long screen and its needle. */
  float g = box(plane(p, 11.8) - bar.xy, bar.zw - .6, 2.); vec2 bq = plane(p, 11.8) - bar.xy; float at = abs(p.x - needle);
  if (g < 0.) { shine += cDial * fill(g) * (.018 + .055 * exp(-at * at / 1150.) + .035 * pow(clamp(bq.y / bar.w, 0., 1.), 2.)); shine += vec3(2.6, .32, .07) * fill(at - .36) * fill(g + 1.) + vec3(1., .1, .015) * (.16 * exp(-at / 1.1) + .03 * exp(-at / 7.)) * fill(g); }
  /* The screens: a little light behind the words, the song as it sounded, the row of the one that is on. */
  vec2 s = plane(p, -1.8); float d = box(s - now.xy, now.zw, 1.6); shine += cWords * .012 * (fill(d) + .35 * exp(-max(d, 0.) / 7.) * step(0., d)); d = box(s - following.xy, following.zw, 1.6); shine += cWords * .007 * fill(d); d = box(s - rows.xy, rows.zw, 1.6); shine += cWords * .01 * (fill(d) + .3 * exp(-max(d, 0.) / 7.) * step(0., d));
  vec2 v = s - wave.xy; if (abs(v.x) < wave.z + 1. && abs(v.y) < wave.w + 1.6) {
    float u = v.x / wave.z * .5 + .5, n = floor(u * 160.), peak = texture2D(peaks, vec2((n + .5) / 160., .5)).r, x = (fract(u * 160.) - .5) * wave.z / 80.; float here = (played - u) * 2. * wave.z, high = .25 + wave.w * peak;
    if (u > 0. && u < 1.) shine += mix(cWords * .8, cOne * 1.1, smoothstep(.7, .86, peak)) * (here > 0. ? 1. : .2) * fill(max(abs(x) - wave.z / 80. * .32, abs(v.y) - high)) * (peak > 0. ? 1. : .5);
    if (played > 0.) shine += cWhite * 2. * fill(max(abs(here) - .3, abs(v.y) - wave.w - 1.));
  }
  if (row.y > 0.) { d = box(s - vec2(rows.x, row.x), vec2(rows.z - 1.6, row.y), 1.2); shine += cWords * .1 * fill(d); }
  col += shine * seen * (1. - hood);
  /* The club behind, light in the haze, and the edge of the picture. */
  vec3 far = texture2D(back, (p - room.xy) / room.zw).rgb; far *= far; far = far / (1.004 - far); col += far * (1. - cover);
  float smoke = .35 + 2.2 * noise(p * vec2(.008, .011) + vec2(time * .018, 3.)) * noise(p * vec2(.021, .024) + vec2(5., time * .03));
  for (int i = 0; i < 4; i++) { float j = float(i); vec2 o = i == 0 ? vec2(-430., -190.) : i == 1 ? vec2(-180., -260.) : i == 2 ? vec2(430., -150.) : vec2(330., -260.), e = i == 0 ? vec2(.52, .854) : i == 1 ? vec2(-.02, 1.) : i == 2 ? vec2(-.6, .8) : vec2(-.25, .97); e = turned(e, .05 * sin(time * (.13 + .03 * j) + j * 2.)); vec2 r = p - o; float along = dot(r, e), side = (r.x * e.y - r.y * e.x) / max(along, 1.) / (i == 0 ? .13 : i == 2 ? .11 : .05); col += (i < 2 ? cWindow : cNeon) * (i == 0 ? .034 : i == 1 ? .014 : i == 2 ? .035 : .026) * (1. + .5 * push) * exp(-pow(abs(side), 2.6)) * exp(-along / 420.) * smoke; }
  vec2 c = (p - room.xy) / room.zw - .5; col *= 1. - .5 * (c.x * c.x * 1.25 + c.y * c.y * .9) * 1.5;
  col = film(max(col - .0035, 0.)); col += (rnd(gl_FragCoord.xy + fract(time) * 61.) - .5) * .018; gl_FragColor = vec4(col, 1.);
}`;

/** What shines itself has more colour than what it lights. */
export const deep = (colour, by) => { const top = Math.max(...colour); return colour.map((value) => value * (value / top) ** .7 * by); };
const LAMPS = ["window", "neon", "lamp", "set", "city"];
const PICTURES = {WIDE: [...LAMPS, "edge", "keys", "knobs", "cross"], TALL: [...LAMPS, "edge", "keys", "knobs"]};
const SAMPLERS = ["window", "neon", "lamp", "set", "city", "edge", "pressed", "white", "fader", "back", "art", "peaks"];

/** The words of its screens are written in styles of their own, which come with the pictures. */
let styles;
const style = () => new Promise((done) => { const link = Object.assign(document.createElement("link"), {rel: "stylesheet", href: "/radio-booth.css"}); link.onload = link.onerror = done; document.head.append(link); });

/** The pictures of one arrangement, ready to be drawn. */
export async function pictures(layout) {
  const {name} = layout;
  await (styles ??= style());
  return Object.fromEntries(await Promise.all(PICTURES[layout === TALL ? "TALL" : "WIDE"].map(async (one) => {
    const image = new Image();
    image.src = `/${name}-${one}.webp`;
    await image.decode();
    return [one, image];
  })));
}

/** The print of a station, or a cover, on a sheet of 256 points that is 35.2 mm wide in the middle of a wheel. */
export function label(g, {print, kind}, cover) {
  const one = 256 / 52;
  g.setTransform(one, 0, 0, one, 128 - 50.2 * one, 128 - 30 * one);
  g.fillStyle = print[0];
  g.fillRect(0, 0, 101, 64);
  PRINTS[kind](g, print);
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (cover) { const {naturalWidth: w, naturalHeight: h} = cover, side = Math.min(w, h); g.drawImage(cover, (w - side) / 2, (h - side) / 2, side, side, 0, 0, 256, 256); }
}
/** How far every knob of the tone is turned. */
export const turns = ({low, mid, high, squeeze, space, volume}) => Object.fromEntries(Object.entries({low, mid, high, squeeze: squeeze * 2 - 1, space: space * 2 - 1, volume: volume * 2 - 1}).map(([name, value]) => [name, value * TURN]));
const within = (value, low, high) => Math.min(high, Math.max(low, value));
/** The songs of a mix change as they do in a club: the other player runs up, and the crossfader goes over. Seconds before the end. */
const OVERLAP = 7;
/** Which pads are lit with a beat, one after the other. */
const PATTERN = [[0, 3, 6], [1, 4, 7], [2, 5], [0, 5, 6], [3, 4], [1, 2, 7]];

export class Scene {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext("webgl", {alpha: false, antialias: false, depth: false, powerPreference: "low-power"});
    if (!gl || gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) < SAMPLERS.length) throw new Error("WebGL is missing");
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.club = this.program(CLUB);
    this.gear = this.program(GEAR);
    this.units = {};
    for (const [unit, sampler] of SAMPLERS.entries()) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, this.units[sampler] = Object.assign(gl.createTexture(), {unit}));
      for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
      for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, sampler === "peaks" ? gl.NEAREST : gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array(3));
      gl.uniform1i(this.place(this.gear, sampler), unit);
    }
    this.small = gl.createFramebuffer();
    this.calm = matchMedia("(prefers-reduced-motion: reduce)");
    // What the page sets before each picture, as for the cassette.
    Object.assign(this, {side: 1800, at: 0, marks: [], down: Array(6).fill(0), levels: [-40, -40], turn: 0, needle: 0, push: 0, slide: [0, 1], power: 0, time: 0, beat: 0, mood: null});
    // And what only this one has: the tone, the stations on the knob, and the song.
    Object.assign(this, {tone: {low: 0, mid: 0, high: 0, squeeze: 0, space: 0, volume: 1}, stations: [], song: {id: "", part: 0, left: 0, playing: false, next: false, row: -1, rows: 5}});
    Object.assign(this, {turnL: 0, turnR: 0, speed: [0, 0], cross: -1, rings: [0, 0], pads: new Float32Array(16), step: 0, strokes: 0, skip: 0, heard: null, drawn: performance.now()});
  }
  program(text) {
    const {gl} = this, program = gl.createProgram();
    for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, text]]) {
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
    program.places = {};
    return program;
  }
  place(program, name) { return program.places[name] ??= this.gl.getUniformLocation(program, name); }
  give(program, values) {
    const {gl} = this;
    for (const [name, value] of Object.entries(values)) {
      const at = this.place(program, name);
      if (typeof value === "number") gl.uniform1f(at, value); else gl[`uniform${value.length}fv`](at, value);
    }
  }
  upload(sampler, source) {
    const {gl} = this;
    gl.activeTexture(gl.TEXTURE0 + this.units[sampler].unit);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
  }
  /** The prints of a cassette are not seen here. */
  picture() {}
  words() {}
  /** Another arrangement, with its pictures. */
  arrange(layout, images) {
    this.layout = layout;
    for (const [name, image] of Object.entries(images)) this.upload({keys: "pressed", knobs: "white", cross: "fader"}[name] ?? name, image);
    const {gl, gear} = this, {sheet, keyStrip, knobStrip, crossStrip, eye, knob, knobs, gear: {bar, left, right, pads, pads2, caps, ladders, cross, wave, now, next, rows}} = layout;
    gl.useProgram(gear);
    this.give(gear, {sheet, keyStrip, knobStrip, crossStrip, eye, station: knob, bar, wheelL: left, wheelR: right, padsL: pads, padsR: pads2, caps, ladders, crossY: cross, wave, now, following: next, rows});
    gl.uniform1fv(this.place(gear, "k"), LAMPS.map((name) => this.layout.k[name]));
    gl.uniform2fv(this.place(gear, "knobAt"), knobs.flatMap(({x, y}) => [x, y]));
  }
  /** The light of a station; it comes gradually. */
  dress(mood, look) {
    this.goal = mood;
    if (look === this.look) return;
    this.look = look;
    this.disc();
  }
  /** What lies in the middle of both wheels: the print of the station, or the cover of the album that plays. */
  label(image) { if (image !== (this.cover ?? null)) { this.cover = image; this.disc(); } }
  disc() {
    this.sheet ??= Object.assign(document.createElement("canvas"), {width: 256, height: 256});
    label(this.sheet.getContext("2d"), this.look, this.cover);
    this.upload("art", this.sheet);
  }
  /** The loudness of the song so far, a hundred to a second as the player has it, over its whole length. */
  hear(peaks, seconds) {
    const key = `${seconds}:${Math.floor((peaks?.length ?? 0) / 100)}`;
    if (key === this.heard) return;
    this.heard = key;
    const bars = new Uint8Array(160), all = Math.max(1, seconds * 100);
    for (let i = 0; i < 160; i++) { let most = 0; for (let j = Math.floor(i * all / 160); j < Math.min(peaks?.length ?? 0, (i + 1) * all / 160); j++) most = Math.max(most, peaks[j]); bars[i] = Math.min(255, most * 290); }
    const {gl} = this;
    gl.activeTexture(gl.TEXTURE0 + this.units.peaks.unit);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 160, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, bars);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  }
  /** Move on by so many seconds of the song: a wheel turns 33 times in a minute, and back when the song goes back. */
  wind(seconds) { if (!this.calm.matches) this.turnL += within(seconds, -.4, .4) * Math.PI * 2 * 33.3 / 60; }
  /** Colours go over into each other in linear light. */
  ease(part) {
    const now = this.mood, goal = this.goal;
    this.mood = !now ? goal : Object.fromEntries(Object.entries(goal).map(([name, colour]) => [name, colour.map((value, i) => now[name][i] + (value - now[name][i]) * part)]));
  }
  /** What the mixer does by itself: the change of songs, the ring of light and the pads. */
  play(gone) {
    const {song} = this, still = this.calm.matches, quick = (rate) => still ? 1 : Math.min(1, gone * rate), now = performance.now();
    if (song.id !== this.song_) { if (this.song_ && song.id && this.cross < .5) this.skip = now + 450; this.song_ = song.id; }
    const over = !still && song.playing && (now < this.skip || song.next && song.left > 0 && song.left < OVERLAP);
    this.cross += within((over ? 1 : -1) - this.cross, -gone * (over ? now < this.skip ? 5 : .32 : 2.4), gone * (over ? now < this.skip ? 5 : .32 : 2.4));
    this.speed[1] += ((over ? 1 : 0) - this.speed[1]) * quick(over ? 3 : 1.6);
    if (!still) this.turnR += this.speed[1] * gone * Math.PI * 2 * 33.3 / 60;
    const goal = [song.playing ? .78 + .3 * this.beat : .3, .1 + .75 * this.speed[1]];
    this.rings = this.rings.map((value, i) => value + (goal[i] - value) * quick(9));
    // A stroke of the bass lights some of the pads; they fade.
    if (this.push > .5 && this.struck < .35) { this.step = (this.step + 1) % PATTERN.length; for (const i of PATTERN[this.step]) { this.pads[i] = 1; if (this.speed[1] > .3) this.pads[8 + i] = 1; } }
    this.struck = this.push;
    for (let i = 0; i < 16; i++) this.pads[i] = Math.max(0, this.pads[i] - gone * 2.1);
  }
  draw() {
    const {gl, canvas, mood, song, tone} = this, width = canvas.clientWidth, height = canvas.clientHeight, scale = Math.min(devicePixelRatio || 1, 2, Math.sqrt(5.6e6 / (width * height))), w = Math.round(width * scale), h = Math.round(height * scale);
    if (!w || !mood || !this.layout) return;
    const now = performance.now(), gone = Math.min(.1, (now - this.drawn) / 1000);
    this.drawn = now;
    this.play(gone);
    const {room} = fit(this.layout, width, height), less = scale < 1.5 ? 2 : 3, sw = Math.ceil(w / less), sh = Math.ceil(h / less), times = (colour, by) => colour.map((value) => value * by);
    if (canvas.width !== w || canvas.height !== h || !this.sized) {
      canvas.width = w; canvas.height = h; this.sized = true;
      gl.activeTexture(gl.TEXTURE0 + this.units.back.unit);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, sw, sh, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.small);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.units.back, 0);
    }
    // Only the upper part shows the club; it is read from its lower edge, so it is drawn upside down.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.small);
    gl.viewport(0, 0, sw, sh);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, sw, Math.ceil(within((56 - room[1]) / room[3], 0, 1) * sh));
    gl.useProgram(this.club);
    this.give(this.club, {room: [room[0], room[1] + room[3], room[2], -room[3]], time: this.time, beat: this.push, top: mood.top, low: mood.low, one: mood.one, two: mood.two, three: mood.three});
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    const {gear} = this, whole = Math.PI * 2, most = Math.max(...mood.words), row = this.layout.gear.row, tall = this.layout === TALL;
    gl.useProgram(gear);
    const hues = [mood.one, mood.two, mood.one, mood.three, mood.two, mood.one, mood.two, mood.two];
    const pads = hues.flatMap((hue, i) => deep(hue, .3 + .75 * this.pads[i])).concat([mood.two, mood.two, mood.one, mood.two, mood.three, mood.two, mood.one, mood.one].flatMap((hue, i) => deep(hue, .1 + .6 * this.pads[8 + i])));
    const lamps = (db) => within((db + 23) / 26.4 * 15, 0, 15), set = turns(tone);
    const swing = tall ? [-34 + 16 * Math.sin(this.time * .17), 190 + 14 * Math.sin(this.time * .11)] : [-205 + 26 * Math.sin(this.time * .17), 225 + 16 * Math.sin(this.time * .11)];
    this.give(gear, {
      room, time: this.time % 1000, px: room[2] / w, turnL: this.turnL % whole, turnR: this.turnR % whole, mark: this.turn, needle: this.needle, seen: this.power, beat: this.beat, push: this.push, swing,
      played: song.id ? song.part : 0, flip: Math.max(.02, Math.abs(this.slide[1]) * (1 - Math.min(1, Math.abs(this.slide[0]) / 74))), level: this.levels.map(lamps), ring: this.rings, crossAt: this.cross * 25,
      row: song.row >= 0 ? [row[0] - row[1] + (song.row + .5) * 2 * row[1] / song.rows, row[1] / song.rows - .3] : [0, 0],
      cWindow: mood.window, cNeon: times(mood.neon, 1.15), cLamp: times(mood.lamp, .75), cSet: mood.set, cCity: mood.city, cDial: mood.dial, cWords: mood.words, cOne: mood.one, cTwo: mood.two, cThree: mood.three, cRing: deep(mood.words, 1.5), cWhite: mood.words.map((value) => .7 + .3 * value / most),
    });
    gl.uniform3fv(this.place(gear, "padTone"), pads);
    gl.uniform1fv(this.place(gear, "down"), this.down);
    gl.uniform1fv(this.place(gear, "lit"), this.down.map((down, i) => .05 + (i ? .33 : .09) * down));
    gl.uniform1fv(this.place(gear, "turns"), this.layout.knobs.map(({name}) => set[name]));
    gl.uniform1fv(this.place(gear, "stations"), Float32Array.from({length: 24}, (_, i) => this.stations[i] ?? 99));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  /** The memory of the graphics card goes back while nobody looks. */
  end() { this.gl.getExtension("WEBGL_lose_context")?.loseContext(); }
}
