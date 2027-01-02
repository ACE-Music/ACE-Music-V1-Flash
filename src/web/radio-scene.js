// Radio's picture: a radio-cassette on a desk at night. The set, the desk and what stands on it are
// drawn beforehand (src/tools/radio), one picture for each lamp, so that every station mixes its own
// light. What moves is added here in millimetres: the reels, the needles, the display, the keys, the
// city behind the window. The tape is a real one: 4.76 cm in a second, 16 µm thick, hubs 42.5 mm apart.
const SPEED = 47.6, THICK = 0.016, HUB = 11, WIDEST = 24.6, MARKS = 14;
/** How thick the winding is with so many seconds of tape on it, on a tape with a side of this length. */
export function radius(seconds, side) {
  const thick = Math.min(THICK, (WIDEST * WIDEST - HUB * HUB) * Math.PI / (side * SPEED));
  return Math.sqrt(HUB * HUB + Math.max(0, seconds) * SPEED * thick / Math.PI);
}

/** How the light is written in the pictures: as √(L / (L + K)). */
const K = {window: .0399, neon: .0456, lamp: .0502, set: .05, city: .1671};
/** Where everything is, in millimetres on the front plate: middles and halves, and the corners and sizes of the pictures of what moves. */
export const WIDE = {
  name: "radio", sheet: [-250, -150, 780, 400], keyStrip: [4, 132.5, 268, 29], bayStrip: [13, 56, 108, 72], coneStrip: [-106, 52, 104, 104], eye: [136, -58, 660], view: [556, 300, 134, 52], close: [440, 205, 84, 78],
  dial: [82, 26.5, 185, 17.5], bay: [67, 92], words: [201, 65.5, 66, 12.5], left: [155.5, 107.5], right: [200.5, 107.5], knob: [246.5, 107.5], keys: [138, 147, 130, 10.5], cones: [-54, 104, 50, -54],
  floor: 166, sill: 99, stack: 352, mug: -174, k: K,
};
/** The same set standing upright, for a phone: two smaller loudspeakers, and no instruments. */
export const TALL = {
  name: "radio-tall", sheet: [-60, -90, 270, 430], keyStrip: [5, 215.5, 140, 29], bayStrip: [21, 80, 108, 72], coneStrip: [10, 158, 130, 58], eye: [75, -30, 660], view: [166, 356, 75, 124],
  dial: [75, 24.5, 68, 15.5], words: [75, 58.5, 68, 12.5], bay: [75, 116], left: [9999, 0], right: [9999, 0], knob: [9999, 0], keys: [75, 230, 68, 10.5], cones: [38.5, 187, 27, 111.5],
  floor: 249, sill: 166, k: K,
};
export const STICKER = [89.4, 41.6], CARD = [103.2, 64.2], SPINE = [102.4, 12.2], FINE = 12;   // what is printed, and how finely
export const DOTS = [240, 40];

const VERTEX = `attribute vec2 at; varying vec2 mm; uniform vec4 room;
void main(){ gl_Position = vec4(at, 0., 1.); mm = room.xy + vec2(at.x * .5 + .5, .5 - at.y * .5) * room.zw; }`;
export const COMMON = `precision highp float;
varying vec2 mm;
uniform float time;
float rnd(vec2 p){ p = fract(p * vec2(.1031, .11369)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x * 7.13); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(rnd(i), rnd(i + vec2(1., 0.)), f.x), mix(rnd(i + vec2(0., 1.)), rnd(i + vec2(1., 1.)), f.x), f.y); }
float box(vec2 p, vec2 h, float r){ vec2 q = abs(p) - h + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
`;
/* The city, far out of focus, drawn small. */
const CITY = `${COMMON}
uniform vec3 top, low, one, two, three;
uniform float beat, sill;
void main(){
  vec2 p = mm - vec2(0., sill - 93.); float h = clamp((p.y + 150.) / 250., 0., 1.);
  vec3 c = mix(top, low, h * h * (.55 + .45 * h)) * (.92 + .16 * noise(p * .012 + time * .01));
  for (int i = 0; i < 11; i++) {
    float n = float(i), x = -250. + n * 72. + 30. * rnd(vec2(n, 2.)), w = 17. + 20. * rnd(vec2(n, 5.)), y = 18. - 112. * rnd(vec2(n, 9.));
    c = mix(c, mix(top, low, .55) * .34, .72 * smoothstep(9., -9., box(p - vec2(x, y + 150.), vec2(w, 150.), 3.)));
  }
  /* Small lights along the streets and in the towers, larger and fainter ones nearer, a few that drive by. */
  for (int i = 0; i < 130; i++) {
    float n = float(i), a = rnd(vec2(n, 1.3)), b = rnd(vec2(n, 2.7)), s = rnd(vec2(n, 3.9)), pick = rnd(vec2(n, 7.1)), r = 2.2 + 2.2 * s, lit = .1 + 1.3 * pow(rnd(vec2(n, 11.3)), 3.); vec2 at = vec2(-260. + 800. * a, 26. - 104. * pow(b, 2.3));
    if (i < 9) { at = vec2(-270. + mod(820. * a + time * (4. + 5. * s) * (i < 5 ? 1. : -1.), 820.), 2. - 9. * b); r = 3.4; lit = .8; }
    else if (i < 30) { at.y = 30. - 120. * b * b; r = 7. + 9. * s; lit = .04 + .2 * rnd(vec2(n, 5.5)); }
    float d = length(p - at) / r, soft = i < 30 && i > 8 ? .5 : .72; if (d < 1.3) c += (pick < .44 ? one : pick < .76 ? two : three) * smoothstep(1.28, soft, d) * (.62 + .38 * smoothstep(.2, .95, d)) * lit * (.55 + .45 * sin(time * (.12 + .4 * s) + n * 2.4)) * (1. + .6 * beat * s);
  }
  /* The frame of the window, as soft as the rest, and the sill. */
  float bar = smoothstep(9., 3., abs(p.x - 322.)) + smoothstep(9., 3., abs(p.x + 102.)) + smoothstep(7., 2.5, abs(p.y + 104.)); c *= 1. - .88 * clamp(bar, 0., 1.);
  c *= 1. - .93 * smoothstep(84., 93., p.y);
  gl_FragColor = vec4(sqrt(c / (c + 1.)), 1.);
}`;
const SET = `${COMMON}
#define HUBS 21.25
uniform float px, push, k[5], angleL, angleR, rL, rR, marks[${MARKS}], down[6], turn, needle, seen, moving;
uniform vec2 level, slide, bay, left, right, knob, card;
uniform vec3 eye, cWindow, cNeon, cLamp, cSet, cCity, cDial, cWords, hub, oxide, lining;
uniform vec4 sheet, keyStrip, bayStrip, coneStrip, cones, dial, words, keys, room;
uniform float floorY, stack, mug;
uniform sampler2D window, neon, lamp, set, city, edge, pressed, empty, cone, hubs, back, prints, dots;
float fill(float d){ return clamp(.5 - d / px, 0., 1.); }
float seg(vec2 p, vec2 a, vec2 b){ p -= a; b -= a; return length(p - b * clamp(dot(p, b) / dot(b, b), 0., 1.)); }
vec2 plane(vec2 p, float z){ return eye.xy + (p - eye.xy) * (eye.z - z) / eye.z; }
vec3 un(vec3 y, float k){ y *= y; return y * k / (1.004 - y); }
vec3 light(vec2 p){
  vec2 u = (p - sheet.xy) / sheet.zw;
  return un(texture2D(window, u).rgb, k[0]) * cWindow + un(texture2D(neon, u).rgb, k[1]) * cNeon + un(texture2D(lamp, u).rgb, k[2]) * cLamp + un(texture2D(set, u).rgb, k[3]) * cSet + un(texture2D(city, u).rgb, k[4]) * cCity;
}
/* A part of the picture in another state: its five lamps one below the other. */
vec3 strip(sampler2D s, vec4 at, vec2 p){
  vec2 u = clamp((p - at.xy) / at.zw, .004, .996); u.y *= .2;
  return un(texture2D(s, u).rgb, k[0]) * cWindow + un(texture2D(s, u + vec2(0., .2)).rgb, k[1]) * cNeon + un(texture2D(s, u + vec2(0., .4)).rgb, k[2]) * cLamp + un(texture2D(s, u + vec2(0., .6)).rgb, k[3]) * cSet + un(texture2D(s, u + vec2(0., .8)).rgb, k[4]) * cCity;
}
vec3 print(vec2 q, vec2 size, float y){ vec3 c = texture2D(prints, (vec2(0., y) + clamp(q + size * .5, .1, 999.)) / vec2(${CARD[0]}, ${(STICKER[1] + CARD[1] + 3 * SPINE[1]).toFixed(1)})).rgb; return c * c; }
/* One winding: thousands of edges, so the light lies across it as it does on a record. Where it was wound less evenly it is brighter, and that goes round with it. */
vec3 winding(vec2 v, float r, float a, float full){
  float d = length(v), s = sin(a), c0 = cos(a); vec2 n = v / max(d, .01), w = vec2(c0 * n.x + s * n.y, -s * n.x + c0 * n.y);
  float fine = noise(vec2(d * 9. + .5 * w.y, 1.)) * .5 + noise(vec2(d * 31. + .9 * w.y, 5.)) * .3 + noise(vec2(d * 2.1 + .3 * w.y, 9.)) * .4, patches = noise(w * 2.6 + vec2(d * .22, 3.)) * noise(w * 6.1 + vec2(7., d * .5));
  float along = abs(dot(n, normalize(vec2(-.42, -.9)))), across = abs(dot(n, normalize(vec2(.94, -.34)))); vec3 c = oxide * (.42 + .5 * fine + .9 * patches) + vec3(.34, .3, .27) * (pow(along, 14.) + .55 * pow(across, 30.)) * (.2 + .5 * fine + .9 * patches);
  if (full > .5) for (int i = 0; i < ${MARKS}; i++) if (marks[i] > ${HUB}. && marks[i] < r - .12) c = mix(c, hub, .8 * smoothstep(px * .9 + .08, px * .2, abs(d - marks[i])));
  return c * mix(1., .45, smoothstep(r - .45, r, d));
}
/* A hub behind its hole with the spindle that turns it: 48 pictures of a third of a turn, one going over into the next. The plastic has the colour of the tape, the spindle is steel. */
vec3 reel(vec2 v, float a, float row){
  float f = fract(a / 2.0943951) * 48., i = floor(f); vec2 u = clamp((v + 6.) / 12., .008, .992); vec3 sum = vec3(0.);
  for (int j = 0; j < 2; j++) { vec2 at = vec2((mod(i + float(j), 48.) + u.x) / 48., (u.y + row) * .1), down_ = vec2(0., .1); sum += (un(texture2D(hubs, at).rgb, k[0]) * cWindow + un(texture2D(hubs, at + down_).rgb, k[1]) * cNeon + un(texture2D(hubs, at + 2. * down_).rgb, k[2]) * cLamp + un(texture2D(hubs, at + 3. * down_).rgb, k[3]) * cSet + un(texture2D(hubs, at + 4. * down_).rgb, k[4]) * cCity) * (j == 0 ? 1. - fract(f) : fract(f)); }
  return sum;
}
vec3 meter(vec3 col, vec2 c, float a){
  vec2 r = mm - c; if (box(r, vec2(20., 17.), 2.6) > 0.) return col; vec2 pivot = vec2(0., 15.5), to = vec2(sin(a), -cos(a));
  vec2 s = plane(mm, -7.9) - c; col *= 1. - .42 * smoothstep(1.1, 0., seg(s - vec2(.5, 1.5), pivot, pivot + to * 22.6)) ;
  vec2 n = plane(mm, -6.) - c; float d = seg(n, pivot + to * 3., pivot + to * 23.1); col = mix(col, vec3(.012) + cSet * .008, fill(d - .17));
  float cap = length(n - pivot) - 5.; return mix(col, vec3(.015) + col * .06, fill(cap));
}
float box2(vec2 p, vec4 b, float r){ return box(p - b.xy, b.zw, r); }
vec3 film(vec3 x){ return pow(clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0., 1.), vec3(.4545)); }
void main(){
  vec2 p = mm; vec3 col, room_ = vec3(0.);
  /* The tape on its way into the deck or out of it, and when it turns over. */
  vec2 from = p; float door = box(p - bay, vec2(52.3, 34.), 2.6);
  if (moving > .5 && door < 1.) from = bay + vec2((p.x - bay.x) / max(slide.y, .02), p.y - bay.y - slide.x);
  /* The cones: they come out with the bass, which is seen by what lies nearer and by another light on them. */
  vec2 w0 = vec2(abs(p.x - cones.x) < abs(p.x - cones.w) ? cones.x : cones.w, cones.y), c1 = p - w0; float far1 = length(c1) / cones.z;
  if (far1 < .88) from = w0 + c1 * (1. - .045 * push * smoothstep(.84, .6, far1));
  col = light(from);
  if (far1 < .88) col = mix(col, strip(cone, coneStrip, from), push);
  if (moving > .5 && door < 1.) col = mix(mix(light(p), strip(empty, bayStrip, p), fill(door)), col, fill(door) * fill(box(plane(from, -4.) - bay, vec2(50.2, 31.9), 2.4)));
  /* Keys that are down. */
  if (box2(p, keys, 2.) < 0.) { float w = (keys.z - 1.2) / 3., i = floor((p.x - keys.x + keys.z - 1.2) / w), d = 0.; for (int j = 0; j < 6; j++) if (float(j) == i) d = down[j]; if (d > 0.) col = mix(col, strip(pressed, keyStrip, p), d); }
  /* The tape: its sticker, the hubs behind their holes, the two windings behind the window. */
  if (door < 0.) {
    vec2 q = plane(from, -3.15) - bay, s = abs(q) - vec2(45.6, 27.4); float sticker = max(max(box(q + vec2(0., 7.3), vec2(44.6, 20.7), 1.1), -box(q + vec2(0., 2.6), vec2(32., 7.2), 7.2)), 2.1 - length(s));
    col *= mix(vec3(1.), print(q + vec2(0., 7.3), vec2(${STICKER}), 0.) * 1.2, fill(sticker));
    vec2 h = vec2(abs(q.x) - HUBS, q.y + 2.6);
    if (length(h) < 5.9) { bool l = q.x < 0.; vec2 v = from - bay - vec2(l ? -HUBS : HUBS, -2.6); float own = length(plane(from, -6.) - bay - vec2(l ? -HUBS : HUBS, -2.6)); col = mix(col, reel(v, l ? angleL : angleR, l ? 0. : 5.) * mix(vec3(1.), hub * 1.25, smoothstep(3.2, 3.5, own)), fill(length(h) - 5.5)); }
    float w = box(q + vec2(0., 2.6), vec2(11.55, 5.55), 1.2);
    if (w < 0.) {
      vec2 v = plane(from, -6.6) - bay, a = v - vec2(-HUBS, -2.6), b = v - vec2(HUBS, -2.6); float l = length(a) - rL, r = length(b) - rR;
      vec3 c = lining * (.5 + .5 * smoothstep(0., 2.6, min(l, r))); c = mix(c, winding(a, rL, angleL, 0.), fill(l)); c = mix(c, winding(b, rR, angleR, 1.), fill(r));
      float scale = max(abs(fract(q.x / 2.1 + .5) - .5) * 2.1 - .1, abs(q.y + 7.1 - .35) - .75); c = mix(c, vec3(.75), .8 * fill(scale));
      col = mix(col, col * 1.25 * c + .015 * (cWindow + cLamp) * smoothstep(.0, 1., sin(q.x * .5 + q.y * .32 + 1.) * .5 + .1), fill(w));
    }
  }
  col = meter(col, left, level.x); col = meter(col, right, level.y);
  /* The mark on the knob. */
  vec2 n = plane(p, 15.4) - knob; n = vec2(cos(turn) * n.x + sin(turn) * n.y, -sin(turn) * n.x + cos(turn) * n.y); float mark = seg(n, vec2(0., -10.5), vec2(0., -15.2)) - .55; vec3 flat_ = .09 * cWindow + .05 * cLamp + .04 * cNeon + .03 * cSet;
  col = mix(col, flat_ * vec3(1., .3, .1) * 1.6 + vec3(.01), fill(mark));
  /* The scale: lamps behind a dark glass, and the needle in front of them. */
  float g = box2(plane(p, -.4), dial - vec4(0., 0., .7, .7), 2.);
  if (g < 0.) {
    vec2 b = plane(p, -12.6) - dial.xy; float wash = 0.; for (int i = -3; i <= 3; i++) { float x = (b.x - float(i) * 52.) / 34.; wash += exp(-x * x); }
    float near = (p.x - needle) / 26.; wash = (.35 + .65 * wash) * (.16 + .84 * smoothstep(-16., 17., b.y)) + .9 * exp(-near * near) * (.3 + .7 * smoothstep(-20., 16., b.y));
    col = mix(col, col * .6 + cDial * seen * .075 * wash, fill(g + .2));
    float at = abs(plane(p, -3.).x - needle); col = mix(col, vec3(2.4, .3, .06) * seen, fill(at - .32) * fill(g + .2)); col += vec3(1., .1, .015) * seen * (.2 * exp(-at / 1.1) + .035 * exp(-at / 7.)) * fill(g);
  }
  /* The display: a lattice of glowing dots, the dark ones just visible. */
  float v = box2(plane(p, -.5), words - vec4(0., 0., .5, .5), 2.);
  if (v < 0.) {
    vec2 q = plane(p, -3.5) - words.xy, at = q / .5 + vec2(${DOTS}) * .5, cell = floor(at); vec2 f = (fract(at) - .5) * .5; float inside = step(0., at.x) * step(0., at.y) * step(at.x, ${DOTS[0]}.) * step(at.y, ${DOTS[1]}.);
    vec4 lit = texture2D(dots, (cell + .5) / vec2(${DOTS})), halo = texture2D(dots, clamp(at / vec2(${DOTS}), 0., 1.)); float soft = max(px, .06), dot_ = smoothstep(.2 + soft * .5, .2 - soft * .5, max(abs(f.x), abs(f.y)));
    dot_ = mix(dot_, .6, smoothstep(.25, .45, px));
    col = mix(col, col * .35 + cWords * seen * (inside * dot_ * (.011 + 1.35 * lit.r) + .2 * halo.g * inside), fill(v + .3));
  }
  /* Paper: the card in the box, and the backs of the tapes in the stack. */
  if (stack > 0. && p.x > stack - 70.) {
    vec2 c = plane(p, -15.6) - card; float d = max(box(c, vec2(51.4, 31.9), .4), 2.5 - length(vec2(abs(c.x) - 50.5, c.y - 30.6))); col *= mix(vec3(1.), print(c, vec2(${CARD}), ${STICKER[1].toFixed(1)}) * 1.22, fill(d));
    for (int i = 0; i < 3; i++) {
      float j = float(i), t = i == 0 ? .03 : i == 1 ? -.055 : .018, sx = stack + (i == 0 ? 0. : i == 1 ? 2.4 : -1.8), co = cos(t), si = sin(t); vec3 o = eye - vec3(sx, floorY - 8.45 - 17.25 * j, -32.), e = vec3(p, 0.) - eye; o = vec3(co * o.x + si * o.z, o.y, -si * o.x + co * o.z); e = vec3(co * e.x + si * e.z, e.y, -si * e.x + co * e.z);
      vec2 r = (o + e * (34. - o.z) / e.z).xy; d = box(r, vec2(51.1, 6.05), .2); col *= mix(vec3(1.), print(r, vec2(${SPINE}), ${(STICKER[1] + CARD[1]).toFixed(1)} + j * ${SPINE[1]}) * 1.22, fill(d));
    }
  }
  /* What the lamps give to the air and the glass around them. */
  float dv = max(box2(p, words, 2.), 0.), dd = max(box2(p, dial, 2.), 0.); col += seen * (cWords * .016 * exp(-dv / 7.) + cDial * .014 * exp(-dd / 9.)) + cSet * .012 * (exp(-max(box(p - left, vec2(20.), 2.), 0.) / 8.) + exp(-max(box(p - right, vec2(20.), 2.), 0.) / 8.) + .8 * exp(-max(box(p - bay, vec2(52., 34.), 2.), 0.) / 8.));
  float cover = texture2D(edge, (p - sheet.xy) / sheet.zw).r; vec3 far = texture2D(back, (p - room.xy) / room.zw).rgb; far *= far; far = far / (1.004 - far); col += far * (1. - cover);
  /* Steam. */
  if (mug > -900.) { vec2 s = p - vec2(mug - 1., 62.); float up = -s.y / 120.; if (up > -.06 && up < 1. && abs(s.x) < 46.) { float sway = 13. * up * (noise(vec2(up * 3.2 - time * .22, 3.)) - .5) * 2., wide = 11. + 20. * up; float n1 = noise(vec2((s.x + sway) * .075, s.y * .045 + time * .33)), n2 = noise(vec2((s.x + sway * 1.6) * .16 + 7., s.y * .09 + time * .5)); float w = smoothstep(.42, .95, n1 * .7 + n2 * .45) * exp(-pow((s.x + sway) / wide, 2.) * 2.) * smoothstep(-.06, .08, up) * smoothstep(1., .25, up); col += w * (.1 * cWindow * .35 + .05 * cLamp + .05 * cNeon + .1 * cCity); } }
  vec2 c = (p - room.xy) / room.zw - .5; col *= 1. - .62 * dot(c, c) * 1.3;
  col = film(col); col += (rnd(gl_FragCoord.xy + fract(time) * 61.) - .5) * .028; gl_FragColor = vec4(col, 1.);
}`;

/** What of a tape is not printed, in linear light. */
export const plastic = ({hub, oxide, print}) => ({hub: linear(hub), oxide: linear(oxide, 1.5), lining: linear(print[0], .5)});
export const linear = (hex, by = 1) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2 * by);
const LAMPS = ["window", "neon", "lamp", "set", "city"];
const PICTURES = ["window", "neon", "lamp", "set", "city", "edge", "keys", "bay", "cone", "hubs"];

/** Pictures by name, ready to be drawn. */
export async function load(names) {
  return Object.fromEntries(await Promise.all(Object.entries(names).map(async ([one, file]) => {
    const image = new Image();
    image.src = `/${file}.webp`;
    await image.decode();
    return [one, image];
  })));
}
/** The pictures of one arrangement. */
export const pictures = ({name}) => load(Object.fromEntries(PICTURES.map((one) => [one, `${one === "hubs" ? "radio" : name}-${one}`])));      // the hubs turn alike in both

/** What can be seen, in millimetres, and how many pixels one of them has: the set in the middle, the room as far as the window goes. In a small window only the set. */
export function fit({view, close = view, sheet}, width, height) {
  const small = Math.min(width / view[0], height / view[1]) < 2.1, [wide, high, x, y] = small ? close : view;
  const one = Math.max(Math.min(width / wide, height / high), width / sheet[2], height / sheet[3]), w = width / one, h = height / one;
  const into = (middle, size, from, all) => Math.min(from + all - size, Math.max(from, middle - size / 2));
  return {one, room: [into(x, w, sheet[0], sheet[2]), into(y, h, sheet[1], sheet[3]), w, h], alone: small && close !== view};
}

export class Scene {
  /** What another picture replaces: what draws the set, what draws the small picture behind it, and the pictures they read. */
  static set = SET;
  static city = CITY;
  static samplers = ["window", "neon", "lamp", "set", "city", "edge", "pressed", "empty", "cone", "hubs", "back", "prints", "dots"];
  constructor(canvas) {
    const {set, city, samplers} = this.constructor;
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext("webgl", {alpha: false, antialias: false, depth: false, powerPreference: "low-power"});
    if (!gl || gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) < samplers.length) throw new Error("WebGL is missing");
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.city = city && this.program(city);
    this.set = this.program(set);
    this.units = {};
    for (const [unit, sampler] of samplers.entries()) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, this.units[sampler] = Object.assign(gl.createTexture(), {unit}));
      for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
      for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
      gl.uniform1i(this.place(this.set, sampler), unit);
    }
    this.small = gl.createFramebuffer();
    Object.assign(this, {turnL: 0, turnR: 0, side: 1800, at: 0, marks: [], down: Array(6).fill(0), levels: [0, 0], turn: 0, needle: 0, push: 0, slide: [0, 1], power: 0, time: 0, beat: 0, mood: null});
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
      if (typeof value === "number") gl.uniform1f(at, value); else if (value.length > 4) gl.uniform1fv(at, value); else gl[`uniform${value.length}fv`](at, value);
    }
  }
  picture(sampler, source) {
    const {gl} = this, {unit} = this.units[sampler];
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
  }
  /** Another arrangement, with its pictures. */
  arrange(layout, images) {
    this.layout = layout;
    for (const [name, image] of Object.entries(images)) this.picture({keys: "pressed", bay: "empty"}[name] ?? name, image);
    this.gl.useProgram(this.set);
    const {sheet, keyStrip, bayStrip, coneStrip, cones, eye, dial, bay, words, left, right, knob, keys, floor, stack, mug, k} = layout;
    this.give(this.set, {sheet, keyStrip, bayStrip, coneStrip, cones, eye, dial, bay, words, left, right, knob, keys, floorY: floor, stack: stack ?? 0, mug: mug ?? -999, card: [(stack ?? 0) - 1.5, floor - 86.9]});
    this.gl.uniform1fv(this.place(this.set, "k"), LAMPS.map((name) => k[name]));
  }
  /** The light of a station; it comes gradually. */
  dress(mood, look) { this.goal = mood; this.tape = plastic(look); }
  words(points) {
    const {gl} = this;
    gl.activeTexture(gl.TEXTURE0 + this.units.dots.unit);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, DOTS[0], DOTS[1], 0, gl.RGBA, gl.UNSIGNED_BYTE, points);
  }
  /** Move on by so many seconds of tape. */
  wind(seconds) {
    this.turnL -= seconds * SPEED / radius(this.side - this.at, this.side);
    this.turnR -= seconds * SPEED / radius(this.at, this.side);
  }
  /** Colours go over into each other in linear light. */
  ease(part) {
    const now = this.mood, goal = this.goal;
    this.mood = !now ? goal : Object.fromEntries(Object.entries(goal).map(([name, colour]) => [name, colour.map((value, i) => now[name][i] + (value - now[name][i]) * part)]));
  }
  /** The canvas as large as it is seen, and what it shows; nothing when there is nothing to draw. */
  size() {
    const {canvas, mood, layout} = this, width = canvas.clientWidth, height = canvas.clientHeight, scale = Math.min(devicePixelRatio || 1, 2, Math.sqrt(5.6e6 / (width * height))), w = Math.round(width * scale), h = Math.round(height * scale);
    if (!w || !mood || !layout) return null;
    const fresh = canvas.width !== w || canvas.height !== h || !this.sized;
    if (fresh) { canvas.width = w; canvas.height = h; this.sized = true; }
    return {w, h, fresh, room: fit(layout, width, height).room};
  }
  draw() {
    const size = this.size();
    if (!size) return;
    const {gl, side, mood, tape} = this, {w, h, fresh, room} = size, sw = Math.ceil(w / 4), sh = Math.ceil(h / 4), times = (colour, by) => colour.map((value) => value * by);
    if (fresh) {
      gl.activeTexture(gl.TEXTURE0 + this.units.back.unit);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, sw, sh, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.small);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.units.back, 0);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.small);
    gl.viewport(0, 0, sw, sh);
    gl.useProgram(this.city);
    // The small picture is read from its lower edge: it is drawn upside down.
    this.give(this.city, {room: [room[0], room[1] + room[3], room[2], -room[3]], time: this.time, beat: this.beat, sill: this.layout.sill, top: mood.top, low: mood.low, one: mood.one, two: mood.two, three: mood.three});
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.set);
    const whole = Math.PI * 2, angle = (db) => { const part = 10 ** ((Math.min(3.4, Math.max(-40, db)) - 3) / 20), low = 10 ** (-23 / 20); return (-41 + 82 * (part - low) / (1 - low)) * Math.PI / 180; };
    this.give(this.set, {
      room, time: this.time % 1000, px: room[2] / w, angleL: this.turnL % whole, angleR: this.turnR % whole, rL: radius(side - this.at, side), rR: radius(this.at, side), turn: this.turn, push: this.push, needle: this.needle, seen: this.power,
      level: this.levels.map(angle), slide: this.slide, moving: Number(this.slide[0] !== 0 || this.slide[1] !== 1), down: this.down, ...tape,
      cWindow: mood.window, cNeon: mood.neon, cLamp: mood.lamp, cSet: times(mood.set, this.power), cCity: mood.city, cDial: mood.dial, cWords: mood.words,
    });
    gl.uniform1fv(this.place(this.set, "marks"), Float32Array.from({length: MARKS}, (_, i) => this.marks[i] ? radius(this.marks[i], side) : 0));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  /** The memory of the graphics card goes back while nobody looks. */
  end() { this.gl.getExtension("WEBGL_lose_context")?.loseContext(); }
}
