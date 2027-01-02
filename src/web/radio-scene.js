// Radio's picture: a radio-cassette on a desk at night. The set, the desk and what stands on it are
// drawn beforehand (src/tools/radio), one picture for each lamp, so that every station mixes its own
// light. What moves is added here in millimetres: the reels, the needles, the display, the keys, the
// city behind the window. The tape is a real one: 4.76 cm in a second, 16 µm thick, hubs 42.5 mm apart.
/** This scene has a deck with a door and a tape that winds: radio-change.js opens it, and radio-deck.js is heard. */
export const DECK = true;
const SPEED = 47.6, THICK = 0.016, HUB = 11, WIDEST = 24.6;
export const MARKS = 14;
/** How thick the winding is with so many seconds of tape on it, on a tape with a side of this length. */
export function radius(seconds, side) {
  const thick = Math.min(THICK, (WIDEST * WIDEST - HUB * HUB) * Math.PI / (side * SPEED));
  return Math.sqrt(HUB * HUB + Math.max(0, seconds) * SPEED * thick / Math.PI);
}

/** How the light is written in the pictures: as √(L / (L + K)). */
const K = {window: .0399, neon: .0456, lamp: .0502, set: .05, city: .1671};
/** Where everything is, in millimetres on the front plate: middles and halves, and the corners and sizes of the pictures of what moves. */
export const WIDE = {
  name: "radio", sheet: [-250, -150, 780, 400], keyStrip: [4, 132.5, 268, 29], bayStrip: [13, 56, 108, 72], coneStrip: [-106, 52, 104, 104], redStrip: [-2, 126, 65, 40], eye: [136, -58, 660], view: [556, 300, 134, 52], close: [440, 205, 84, 78],
  dial: [82, 26.5, 185, 17.5], bay: [67, 92], words: [201, 65.5, 66, 12.5], left: [155.5, 107.5], right: [200.5, 107.5], knob: [246.5, 107.5], keys: [138, 147, 130, 10.5], cones: [-54, 104, 50, -54],
  floor: 166, sill: 99, stack: 352, mug: -174, k: K,
};
/** The same set standing upright, for a phone: two smaller loudspeakers, and no instruments. */
export const TALL = {
  name: "radio-tall", sheet: [-60, -90, 270, 430], keyStrip: [5, 215.5, 140, 29], bayStrip: [21, 80, 108, 72], coneStrip: [10, 158, 130, 58], redStrip: [3, 212, 40, 34], eye: [75, -30, 660], view: [166, 356, 75, 124],
  dial: [75, 24.5, 68, 15.5], words: [75, 58.5, 68, 12.5], bay: [75, 116], left: [9999, 0], right: [9999, 0], knob: [9999, 0], keys: [75, 230, 68, 10.5], cones: [38.5, 187, 27, 111.5],
  floor: 249, sill: 166, k: K,
};
export const STICKER = [89.4, 41.6], CARD = [103.2, 64.2], SPINE = [102.4, 12.2], FINE = 12;   // what is printed, and how finely
export const DOTS = [240, 40];
/** How far the door opens, in degrees, and how high a tape has to be to have left it, in millimetres. */
export const AJAR = 28, CLEAR = 70.5;
/* The parts of the open deck in the light of the station, each at its place on one sheet; the tape is 127 by 79 mm: its front, its upper edge below, its two ends beside. */
export const SHEET = [1664, 888], AT = {tape: [0, 0, 1016, 632], door: [1016, 0, 645, 442], well: [1016, 442, 614, 406], hold: [0, 632, 372, 255]}, BLUR = 5;             // five pictures of a fast tape in one
const at4 = (at) => `vec4(${at.join("., ")}.)`;
export const SPAN = [127, 79], FINER = 8;            // of the tape on the sheet, in millimetres, and pixels for one of them
const LIGHTS = ["cWindow", "cNeon", "cLamp", "cSet", "cCity"];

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
/* One tape: what is wound on it, and what is printed. Places on it are in millimetres from the middle of the bay, as it lies there. */
const TAPE = `
#define HUBS 21.25
uniform float angleL, angleR, rL, rR, marks[${MARKS}], rush;
uniform vec3 hub, oxide, lining;
float fill(float d){ return clamp(.5 - d / px, 0., 1.); }
/* One winding: thousands of edges, so the light lies across it as it does on a record. Where it was wound less evenly it is brighter, and that goes round with it; wound fast, one sees only rings. */
vec3 winding(vec2 v, float r, float a, float full){
  float d = length(v), s = sin(a), c0 = cos(a); vec2 n = v / max(d, .01), w = vec2(c0 * n.x + s * n.y, -s * n.x + c0 * n.y);
  float fine = noise(vec2(d * 9. + .5 * w.y, 1.)) * .5 + noise(vec2(d * 31. + .9 * w.y, 5.)) * .3 + noise(vec2(d * 2.1 + .3 * w.y, 9.)) * .4, patches = mix(noise(w * 2.6 + vec2(d * .22, 3.)) * noise(w * 6.1 + vec2(7., d * .5)), .25, rush);
  float along = abs(dot(n, normalize(vec2(-.42, -.9)))), across = abs(dot(n, normalize(vec2(.94, -.34)))); vec3 c = oxide * (.42 + .5 * fine + .9 * patches) + vec3(.34, .3, .27) * (pow(along, 14.) + .55 * pow(across, 30.)) * (.2 + .5 * fine + .9 * patches);
  if (full > .5) for (int i = 0; i < ${MARKS}; i++) if (marks[i] > ${HUB}. && marks[i] < r - .12) c = mix(c, hub, .8 * smoothstep(px * .9 + .08, px * .2, abs(d - marks[i])));
  return c * mix(1., .45, smoothstep(r - .45, r, d));
}
/* The window between the hubs: q on its glass, v where the tape runs. */
vec3 wound(vec3 col, vec2 q, vec2 v, vec3 sheen){
  float w = box(q + vec2(0., 2.6), vec2(11.55, 5.55), 1.2); if (w > 0.) return col;
  vec2 a = v - vec2(-HUBS, -2.6), b = v - vec2(HUBS, -2.6); float l = length(a) - rL, r = length(b) - rR;
  vec3 c = lining * (.5 + .5 * smoothstep(0., 2.6, min(l, r))); c = mix(c, winding(a, rL, angleL, 0.), fill(l)); c = mix(c, winding(b, rR, angleR, 1.), fill(r));
  float scale = max(abs(fract(q.x / 2.1 + .5) - .5) * 2.1 - .1, abs(q.y + 7.1 - .35) - .75); c = mix(c, vec3(.75), .8 * fill(scale));
  return mix(col, col * 1.25 * c + .015 * sheen * smoothstep(.0, 1., sin(q.x * .5 + q.y * .32 + 1.) * .5 + .1), fill(w));
}
float paper(vec2 q){ vec2 s = abs(q) - vec2(45.6, 27.4); return max(max(box(q + vec2(0., 7.3), vec2(44.6, 20.7), 1.1), -box(q + vec2(0., 2.6), vec2(32., 7.2), 7.2)), 2.1 - length(s)); }
`;
/* Parts that were put into the light of the station beforehand (`Scene.parts`): light as √(L / (L + .08)), and how much they cover. */
export const PARTS = `
uniform vec2 sheets;
uniform vec4 atTape;
vec3 open_(vec3 y){ y *= y; return y * .08 / (1.004 - y); }
vec4 part(sampler2D parts, vec4 at, vec2 u){ vec4 c = texture2D(parts, (at.xy + clamp(u, .0015, .9985) * at.zw) / sheets); return vec4(open_(c.rgb), c.a); }
/* A tape anywhere: \`to\` leads from the picture to its front, \`e\` is the eye as the tape sees it, \`soft\` a pixel on it. What is not its front is an edge, nine millimetres deep. */
vec4 cassette(sampler2D parts, mat3 to, vec3 e, vec2 p, float soft){
  vec3 h = to * vec3(p, 1.); if (h.z <= 0.) return vec4(0.); vec2 q = h.xy / h.z, s = (q - e.xy) / (e.z + 3.), half_ = vec2(50.2, 31.9); float first = box(q, half_, 2.4);
  if (first > 24.) return vec4(0.);
  /* The edge: how near the line of sight comes to the outline on its way through the thickness. */
  float a = 0., b = 9., near = first; for (int i = 0; i < 6; i++) { float l = mix(a, b, .38), r = mix(a, b, .62), dl = box(q + s * l, half_, 2.4), dr = box(q + s * r, half_, 2.4); near = min(near, min(dl, dr)); if (dl < dr) b = r; else a = l; }
  near = min(near, box(q + s * 9., half_, 2.4)); float all = clamp(.5 - near / soft, 0., 1.), front = clamp(.5 - first / soft, 0., 1.); if (all <= 0.) return vec4(0.);
  vec4 c = vec4(0.);
  if (front > 0.) { vec2 i = clamp(q, -half_ + .25, half_ - .25); c = part(parts, atTape, vec2(i.x + 51.5, i.y + 33.5) / vec2(127., 79.)); }
  if (front < 1.) {
    float t = 0.; for (int i = 0; i < 5; i++) t += max(box(q + s * t, half_, 2.4), 0.) / max(length(s), .02); vec2 at = q + s * min(t, 9.), u;
    if (half_.y - abs(at.y) < half_.x - abs(at.x)) { float d = clamp((half_.y * sign(at.y) - q.y) / (abs(s.y) < .001 ? .001 : s.y), .1, 8.9); u = vec2(clamp(q.x + s.x * d, -49.8, 49.8) + 51.5, 67. + 10. - d); }
    else { float d = clamp((half_.x * sign(at.x) - q.x) / (abs(s.x) < .001 ? .001 : s.x), .1, 8.9); u = vec2((at.x > 0. ? 103. : 115.) + 10. - d, clamp(q.y + s.y * d, -31.5, 31.5) + 33.5); }
    vec4 edge_ = part(parts, atTape, u / vec2(127., 79.)); c = mix(vec4(edge_.rgb, 1.), c, front);
  }
  return vec4(c.rgb, c.a * all);
}
`;
const SET = `${COMMON}
uniform float px;
${TAPE}${PARTS}
uniform float push, k[5], down[6], turn, needle, seen, ajar, joined, blank, record, count;
uniform vec2 level, bay, left, right, knob, card;
uniform mat3 toDoor, toHold, toTape[${BLUR + 1}];
uniform vec3 tapeEye[${BLUR + 1}], dim;
uniform vec2 shade[12];
uniform vec3 soft;
uniform vec4 redStrip;
uniform vec3 eye, cWindow, cNeon, cLamp, cSet, cCity, cDial, cWords;
uniform vec4 sheet, keyStrip, bayStrip, coneStrip, cones, dial, words, keys, room;
uniform float floorY, stack, mug;
uniform sampler2D window, neon, lamp, set, city, edge, pressed, white, cone, hubs, back, prints, dots, parts, well;
vec3 lWindow, lNeon, lLamp, lSet, lCity;   // the lamps as they are here: something may stand before them
float seg(vec2 p, vec2 a, vec2 b){ p -= a; b -= a; return length(p - b * clamp(dot(p, b) / dot(b, b), 0., 1.)); }
vec2 plane(vec2 p, float z){ return eye.xy + (p - eye.xy) * (eye.z - z) / eye.z; }
vec3 un(vec3 y, float k){ y *= y; return y * k / (1.004 - y); }
vec3 light(vec2 p){
  vec2 u = (p - sheet.xy) / sheet.zw;
  return un(texture2D(window, u).rgb, k[0]) * lWindow + un(texture2D(neon, u).rgb, k[1]) * lNeon + un(texture2D(lamp, u).rgb, k[2]) * lLamp + un(texture2D(set, u).rgb, k[3]) * lSet + un(texture2D(city, u).rgb, k[4]) * lCity;
}
/* A part of the picture in another state: its five lamps one below the other. */
vec3 strip(sampler2D s, vec4 at, vec2 p, float rows){
  vec2 u = clamp((p - at.xy) / at.zw, .004, .996); u.y *= rows;
  return un(texture2D(s, u).rgb, k[0]) * lWindow + un(texture2D(s, u + vec2(0., rows)).rgb, k[1]) * lNeon + un(texture2D(s, u + vec2(0., 2. * rows)).rgb, k[2]) * lLamp + un(texture2D(s, u + vec2(0., 3. * rows)).rgb, k[3]) * lSet + un(texture2D(s, u + vec2(0., 4. * rows)).rgb, k[4]) * lCity;
}
vec3 print(vec2 q, vec2 size, float y){ vec3 c = texture2D(prints, (vec2(0., y) + clamp(q + size * .5, .1, 999.)) / vec2(${CARD[0]}, ${(STICKER[1] + CARD[1] + 3 * SPINE[1]).toFixed(1)})).rgb; return c * c; }
/* A hub behind its hole with the spindle that turns it: 48 pictures of a third of a turn, one going over into the next. The plastic has the colour of the tape, the spindle is steel. */
vec3 reel(vec2 v, float a, float row){
  vec2 u = clamp((v + 6.) / 12., .008, .992), down_ = vec2(0., .1); vec3 sum = vec3(0.); float many = rush > 0. ? 10. : 2., f = fract(a / 2.0943951) * 48., i = floor(f);
  /* Wound fast, it is seen in many places at once. */
  for (int j = 0; j < 10; j++) { if (float(j) >= many) break; float n = float(j), here = rush > 0. ? floor(f + (n / 10. - .5) * rush * 48.) : i + n;
    vec2 at = vec2((mod(here, 48.) + u.x) / 48., (u.y + row) * .1); sum += (un(texture2D(hubs, at).rgb, k[0]) * lWindow + un(texture2D(hubs, at + down_).rgb, k[1]) * lNeon + un(texture2D(hubs, at + 2. * down_).rgb, k[2]) * lLamp + un(texture2D(hubs, at + 3. * down_).rgb, k[3]) * lSet + un(texture2D(hubs, at + 4. * down_).rgb, k[4]) * lCity) * (rush > 0. ? .1 : j == 0 ? 1. - fract(f) : fract(f)); }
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
/* How much of a lamp a thing hides whose shadow has these four corners. */
float hidden(vec2 p, vec2 a, vec2 b, vec2 c, vec2 d, float soft){
  vec2 e0 = normalize(b - a), e1 = normalize(c - b), e2 = normalize(d - c), e3 = normalize(a - d), n = vec2(1., -1.);
  float far = max(max(dot(p - a, e0.yx * n), dot(p - b, e1.yx * n)), max(dot(p - c, e2.yx * n), dot(p - d, e3.yx * n))); return smoothstep(soft, -soft, far);
}
/* The tape as it lies in the closed deck: its sticker, the hubs behind their holes, the two windings behind the window. */
vec3 resting(vec3 col, vec2 from){
  if (blank > 0.) col = mix(col, strip(white, bayStrip, from, 1. / 6.), blank * fill(box(from - bay, vec2(53.4, 35.4), 3.)));
  vec2 q = plane(from, -3.15) - bay;
  col *= mix(vec3(1.), print(q + vec2(0., 7.3), vec2(${STICKER}), 0.) * 1.2, fill(paper(q)));
  vec2 h = vec2(abs(q.x) - HUBS, q.y + 2.6);
  if (length(h) < 5.9) { bool l = q.x < 0.; vec2 v = from - bay - vec2(l ? -HUBS : HUBS, -2.6); float own = length(plane(from, -6.) - bay - vec2(l ? -HUBS : HUBS, -2.6)); col = mix(col, reel(v, l ? angleL : angleR, l ? 0. : 5.) * mix(vec3(1.), hub * 1.25, smoothstep(3.2, 3.5, own)), fill(length(h) - 5.5)); }
  return wound(col, q, plane(from, -6.6) - bay, lWindow + lLamp);
}
void main(){
  vec2 p = mm; vec3 col, room_ = vec3(0.); vec2 from = p; float door = box(p - bay, vec2(52.3, 34.), 2.6), hole = box(p - bay, vec2(58., 38.), 4.);
  lWindow = cWindow; lNeon = cNeon; lLamp = cLamp; lSet = cSet; lCity = cCity;
  /* A tape in the air takes light from what is behind it, and so does the open door from what is around it. */
  if (dim.x + dim.y + dim.z > 0.) { lWindow *= 1. - dim.x * hidden(p, shade[0], shade[1], shade[2], shade[3], soft.x); lNeon *= 1. - dim.y * hidden(p, shade[4], shade[5], shade[6], shade[7], soft.y); lLamp *= 1. - dim.z * hidden(p, shade[8], shade[9], shade[10], shade[11], soft.z); }
  vec2 about = (p - bay + vec2(97., 54.)) / vec2(196., 134.);
  if (ajar > 0. && hole > -1. && about.x > 0. && about.y > 0. && about.x < 1. && about.y < 1.) {
    vec2 u = vec2((2. + clamp(about.x, .004, .996)) / 3., clamp(about.y, .004, .996) / 6.), d = vec2(0., 1. / 6.);
    lWindow *= mix(vec3(1.), 2. * texture2D(well, u).rgb, ajar); lNeon *= mix(vec3(1.), 2. * texture2D(well, u + d).rgb, ajar); lLamp *= mix(vec3(1.), 2. * texture2D(well, u + 2. * d).rgb, ajar); lSet *= mix(vec3(1.), 2. * texture2D(well, u + 3. * d).rgb, ajar); lCity *= mix(vec3(1.), 2. * texture2D(well, u + 4. * d).rgb, ajar);
  }
  /* The cones: they come out with the bass, which is seen by what lies nearer and by another light on them. */
  vec2 w0 = vec2(abs(p.x - cones.x) < abs(p.x - cones.w) ? cones.x : cones.w, cones.y), c1 = p - w0; float far1 = length(c1) / cones.z;
  if (far1 < .88) from = w0 + c1 * (1. - .045 * push * smoothstep(.84, .6, far1));
  col = light(from);
  if (far1 < .88) col = mix(col, strip(cone, coneStrip, from, .2), push);
  /* Keys that are down. */
  if (box2(p, keys, 2.) < 0.) { float w = (keys.z - 1.2) / 3., i = floor((p.x - keys.x + keys.z - 1.2) / w), d = 0.; for (int j = 0; j < 6; j++) if (float(j) == i) d = down[j]; if (d > 0.) col = mix(col, strip(pressed, keyStrip, p, .2), d); }
  /* The lamp in the red key while it records: its light on the keys and the plate, and the lens itself. */
  if (record > 0.) {
    vec2 u = (p - redStrip.xy) / redStrip.zw, edge_ = min(u, 1. - u);
    if (edge_.x > 0. && edge_.y > 0.) { float l = texture2D(white, vec2(u.x, (5. + clamp(u.y, .01, .99)) / 6.)).r; l *= l; col += vec3(1., .055, .018) * record * 1.5 * l * .05 / (1.004 - l) * smoothstep(0., .12, edge_.x) * smoothstep(0., .12, edge_.y); }
    vec2 lens = p - vec2(keys.x - keys.z + 1.2 + (keys.z - 1.2) / 6., keys.y - 1.2); float r = length(lens) / 2.3; if (r < 1.6) { float glass = fill((r - 1.) * 2.3); col = mix(col, vec3(1.7, .16, .05) * record * (.5 + 1.7 * exp(-3.2 * r * r)) + vec3(.9, .5, .4) * .5 * record * exp(-dot(lens + vec2(.7, .9), lens + vec2(.7, .9)) * 6.), glass * min(1., record * 3.)); }
  }
  if (door < 0. && joined < 1.) col = resting(col, from);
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
  /* The open deck, layer by layer: what is in it, what holds the tape, the tape, and the door with its glass. */
  if (joined > 0.) {
    vec3 deep = col; float in_ = fill(hole); if (in_ > 0.) deep = mix(deep, part(parts, AT_WELL, (p - bay + vec2(59., 39.)) / vec2(118., 78.)).rgb, in_);
    vec3 h = toHold * vec3(p, 1.); vec2 u = (h.xy / h.z + vec2(62., 44.)) / vec2(124., 85.); if (u.x > 0. && u.y > 0. && u.x < 1. && u.y < 1.) { vec4 c = part(parts, AT_HOLD, u); deep = deep * (1. - c.a) + c.rgb; }
    if (count > 0.) { float when = rnd(gl_FragCoord.xy + fract(time) * 37.); vec4 sum = vec4(0.); for (int i = 0; i < ${BLUR}; i++) { if (float(i) >= count) break; vec4 c = cassette(parts, toTape[i] + (toTape[i + 1] - toTape[i]) * when, mix(tapeEye[i], tapeEye[i + 1], when), p, px); sum += vec4(c.rgb * c.a, c.a); } sum /= count; deep = deep * (1. - sum.a) + sum.rgb; }
    h = toDoor * vec3(p, 1.); u = (h.xy / h.z + vec2(62., 44.)) / vec2(124., 85.); if (u.x > 0. && u.y > 0. && u.x < 1. && u.y < 1.) { vec4 c = part(parts, AT_DOOR, u); deep = deep * (1. - c.a) + c.rgb; }
    col = mix(col, deep, joined);
  }
  /* Steam. */
  if (mug > -900.) { vec2 s = p - vec2(mug - 1., 62.); float up = -s.y / 120.; if (up > -.06 && up < 1. && abs(s.x) < 46.) { float sway = 13. * up * (noise(vec2(up * 3.2 - time * .22, 3.)) - .5) * 2., wide = 11. + 20. * up; float n1 = noise(vec2((s.x + sway) * .075, s.y * .045 + time * .33)), n2 = noise(vec2((s.x + sway * 1.6) * .16 + 7., s.y * .09 + time * .5)); float w = smoothstep(.42, .95, n1 * .7 + n2 * .45) * exp(-pow((s.x + sway) / wide, 2.) * 2.) * smoothstep(-.06, .08, up) * smoothstep(1., .25, up); col += w * (.1 * cWindow * .35 + .05 * cLamp + .05 * cNeon + .1 * cCity); } }
  vec2 c = (p - room.xy) / room.zw - .5; col *= 1. - .62 * dot(c, c) * 1.3;
  col = film(col); col += (rnd(gl_FragCoord.xy + fract(time) * 61.) - .5) * .028; gl_FragColor = vec4(col, 1.);
}`.replaceAll("AT_WELL", at4(AT.well)).replaceAll("AT_HOLD", at4(AT.hold)).replaceAll("AT_DOOR", at4(AT.door));

/** What of a tape is not printed, in linear light. */
export const plastic = ({hub, oxide, print}) => ({hub: linear(hub), oxide: linear(oxide, 1.5), lining: linear(print[0], .5)});
export const linear = (hex, by = 1) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2 * by);
const LAMPS = ["window", "neon", "lamp", "set", "city"];
const PICTURES = ["window", "neon", "lamp", "set", "city", "edge", "keys", "white", "cone", "hubs"];
/** What is needed only when the deck opens: the door, what is behind it, and the two kinds of tape, in three positions in the deck and in five in the air, where nothing is as fine. */
const TAPES = ["tape", "blank", "tape-air", "blank-air"], MOVING = ["door", "well", ...TAPES];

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
export const pictures = ({name}, names = PICTURES) => load(Object.fromEntries(names.map((one) => [one, `${["hubs", ...TAPES].includes(one) ? "radio" : name}-${one}`])));      // tapes and hubs are alike in both

/** The pictures for the open deck. */
export const moving = (layout) => pictures(layout, MOVING);

/** What can be seen, in millimetres, and how many pixels one of them has: the set in the middle, the room as far as the window goes. In a small window only the set. */
export function fit({view, close = view, sheet}, width, height) {
  const small = Math.min(width / view[0], height / view[1]) < 2.1, [wide, high, x, y] = small ? close : view;
  const one = Math.max(Math.min(width / wide, height / high), width / sheet[2], height / sheet[3]), w = width / one, h = height / one;
  const into = (middle, size, from, all) => Math.min(from + all - size, Math.max(from, middle - size / 2));
  return {one, room: [into(x, w, sheet[0], sheet[2]), into(y, h, sheet[1], sheet[3]), w, h], alone: small && close !== view};
}

/* One layer of the deck, or the surface of a tape, in the light of the station: it is a little of each of the positions it was drawn in. */
const MIX = `
uniform sampler2D from;
uniform float columns, near[7], k[5];
uniform vec3 lamps[5];
vec3 un(vec3 y, float k){ y *= y; return y * k / (1.004 - y); }
vec4 lit(vec2 u){
  u = clamp(u, .0016, .9984); vec4 sum = vec4(0.);
  for (int i = 0; i < 7; i++) { float w = near[i]; if (w > 0.) { float x = (float(i) + u.x) / columns; for (int l = 0; l < 5; l++) sum.rgb += w * un(texture2D(from, vec2(x, (float(l) + u.y) / 6.)).rgb, k[l]) * lamps[l]; sum.a += w * texture2D(from, vec2(x, (5. + u.y) / 6.)).r; } }
  return sum;
}
vec4 kept(vec3 c, float a){ return vec4(sqrt(max(c, 0.) / (max(c, 0.) + .08)), a); }`;
const LAYER = `precision highp float;
varying vec2 mm;
${MIX.trim()}
void main(){ vec4 c = lit(mm); gl_FragColor = kept(c.rgb, c.a); }`;
/* The surface of a tape with what is printed on it. */
const SKIN = `${COMMON}
const float px = ${1 / FINER};
uniform vec3 e;
uniform vec4 sticker;
uniform sampler2D label;${MIX}${TAPE}
vec2 at(vec2 q, float z){ return e.xy + (q - e.xy) * (e.z - z) / (e.z + 3.); }
void main(){
  vec4 c = lit(mm / vec2(${SPAN.join("., ")}.)); vec2 q = mm - vec2(51.5, 33.5);
  if (mm.x < 103. && mm.y < 67.) {
    vec2 s = at(q, -3.15); vec3 ink = texture2D(label, sticker.xy + clamp((s + vec2(0., 7.3)) / vec2(${STICKER}) + .5, .001, .999) * sticker.zw).rgb; c.rgb *= mix(vec3(1.), ink * ink * 1.2, fill(paper(s)));
    c.rgb *= mix(vec3(1.), hub * 1.25, fill(length(vec2(abs(q.x) - HUBS, q.y + 2.6)) - 5.5)); c.rgb = wound(c.rgb, s, at(q, -6.6), lamps[0] + lamps[2]);
  }
  gl_FragColor = kept(c.rgb, c.a);
}`;
const nothing = Array(7).fill(0);

/** What the picture of the set and the flight of a tape have in common. */
export class Stage {
  begin(canvas, options) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext("webgl", {antialias: false, depth: false, ...options});
    if (!gl) throw new Error("WebGL is missing");
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.units = {};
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
  texture(sampler, unit) {
    const {gl} = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, this.units[sampler] = Object.assign(gl.createTexture(), {unit}));
    for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
  }
  /** Prepare to mix parts: `size` of the sheet they are put on, `unit` of the sheet, and the unit that takes turns with what they are made of. */
  parts(size, unit, turns) {
    const {gl} = this;
    this.texture("parts", unit);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size[0], size[1], 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    this.sheet = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sheet);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.units.parts, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.turns = turns;
    this.sources = {};
    this.layer = this.program(LAYER);
    gl.uniform1i(this.place(this.layer, "from"), turns);
    this.skin = this.program(SKIN);
    gl.uniform1i(this.place(this.skin, "from"), turns);
  }
  /** What parts are made of. */
  source(name, image) {
    const {gl} = this;
    this.texture(name, this.turns);
    this.sources[name] = this.units[name];
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
  }
  /** Puts one part on the sheet: `near` is how much of each position, `values` what a tape needs beside it. */
  lay(name, columns, [x, y, wide, high], near, mood, values) {
    const {gl} = this, program = values ? this.skin : this.layer, {label, ...others} = values ?? {};
    gl.activeTexture(gl.TEXTURE0 + this.turns);
    gl.bindTexture(gl.TEXTURE_2D, this.sources[name]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sheet);
    gl.viewport(x, y, wide, high);
    gl.useProgram(program);
    gl.uniform3fv(this.place(program, "lamps"), LIGHTS.flatMap((one) => mood[one]));
    gl.uniform1fv(this.place(program, "k"), LAMPS.map((one) => K[one]));
    if (values) gl.uniform1i(this.place(program, "label"), label);
    this.give(program, {columns, near: [...near, ...nothing].slice(0, 7), room: values ? [0, SPAN[1], SPAN[0], -SPAN[1]] : [0, 1, 1, -1], ...others});
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  /** The memory of the graphics card goes back while nobody looks. */
  end() { this.gl.getExtension("WEBGL_lose_context")?.loseContext(); }
}
/** The lamps by the names the shaders have for them. */
export const lampsOf = (mood, power = 1) => ({cWindow: mood.window, cNeon: mood.neon, cLamp: mood.lamp, cSet: mood.set.map((value) => value * power), cCity: mood.city});

export class Scene extends Stage {
  /** What another picture replaces: what draws the set, what draws the small picture behind it, and the pictures they read. "parts" is the sheet on which the open deck is put together. */
  static set = SET;
  static city = CITY;
  static samplers = ["window", "neon", "lamp", "set", "city", "edge", "pressed", "white", "cone", "hubs", "back", "prints", "dots", "parts", "well"];
  constructor(canvas) {
    super();
    const {set, city, samplers} = this.constructor;
    this.begin(canvas, {alpha: false, powerPreference: "low-power"});
    const {gl} = this;
    if (gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) < samplers.length) throw new Error("WebGL is missing");
    this.city = city && this.program(city);
    this.set = this.program(set);
    for (const [unit, sampler] of samplers.entries()) {
      if (sampler === "parts") this.parts(SHEET, unit, samplers.length); else this.texture(sampler, unit);
      gl.useProgram(this.set);
      gl.uniform1i(this.place(this.set, sampler), unit);
    }
    if (this.sheet) this.give(this.set, {sheets: SHEET, atTape: AT.tape});
    this.small = gl.createFramebuffer();
    Object.assign(this, {turnL: 0, turnR: 0, side: 1800, at: 0, marks: [], down: Array(6).fill(0), levels: [0, 0], turn: 0, needle: 0, push: 0, slide: [0, 1], power: 0, time: 0, beat: 0, mood: null, blank: 0, record: 0, rush: 0, shake: 0, deck: null, shadow: null});
  }
  /** Another arrangement, with its pictures. */
  arrange(layout, images) {
    this.layout = layout;
    for (const [name, image] of Object.entries(images)) this.picture(name === "keys" ? "pressed" : name, image);
    this.ready = false;
    this.gl.useProgram(this.set);
    const {sheet, keyStrip, bayStrip, coneStrip, redStrip, cones, eye, dial, bay, words, left, right, knob, keys, floor, stack, mug, k} = layout;
    this.give(this.set, {sheet, keyStrip, bayStrip, coneStrip, redStrip, cones, eye, dial, bay, words, left, right, knob, keys, floorY: floor, stack: stack ?? 0, mug: mug ?? -999, card: [(stack ?? 0) - 1.5, floor - 86.9]});
    this.gl.uniform1fv(this.place(this.set, "k"), LAMPS.map((name) => k[name]));
  }
  /** The pictures of the open deck; without them the deck stays closed. */
  equip(images) {
    this.picture("well", images.well);
    for (const name of MOVING) this.source(name, images[name]);
    this.ready = true;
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
    room[1] += this.shake;         // when the door falls to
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
    const lamps = lampsOf(mood, this.power), reels = {angleL: this.turnL % whole, angleR: this.turnR % whole, rL: radius(side - this.at, side), rR: radius(this.at, side), rush: this.rush}, deck = this.ready ? this.deck : null, {shadow} = this;
    const marks = Float32Array.from({length: MARKS}, (_, i) => this.marks[i] ? radius(this.marks[i], side) : 0);
    if (deck?.joined) {
      // The parts first: as they lie now, in the light as it is now.
      const {open, near, places} = deck, dark = {cWindow: .25 + .75 * open, cNeon: .25 + .75 * open, cLamp: .2 + .8 * open, cSet: .6 + .4 * open, cCity: open}, deep = Object.fromEntries(Object.entries(lamps).map(([name, colour]) => [name, times(colour, Math.min(1, dark[name]))]));
      const part = Math.min(1, open) * 2;
      this.lay("well", 3, AT.well, [1 - deck.away, deck.away], deep);
      this.lay("door", 5, AT.door, [Math.max(0, 1 - part), 1 - Math.abs(part - 1), Math.max(0, part - 1)], lamps);
      this.lay("door", 5, AT.hold, [0, 0, 0, 1 - part / 2, part / 2], lamps);
      if (places.length) this.lay(deck.white ? "blank" : "tape", 3, AT.tape, near, lamps, {...reels, marks, ...tape, e: places[0].eye, sticker: [0, 0, STICKER[0] / CARD[0], STICKER[1] / (STICKER[1] + CARD[1] + 3 * SPINE[1])], label: this.units.prints.unit});
      gl.viewport(0, 0, w, h);
      gl.useProgram(this.set);
      if (places.length) { gl.uniformMatrix3fv(this.place(this.set, "toTape"), false, places.flatMap((one) => one.to)); gl.uniform3fv(this.place(this.set, "tapeEye"), places.flatMap((one) => one.eye)); }
      gl.uniformMatrix3fv(this.place(this.set, "toDoor"), false, deck.door);
      gl.uniformMatrix3fv(this.place(this.set, "toHold"), false, deck.hold);
    }
    if (shadow) gl.uniform2fv(this.place(this.set, "shade"), shadow.corners);
    this.give(this.set, {
      room, time: this.time % 1000, px: room[2] / w, ...reels, turn: this.turn, push: this.push, needle: this.needle, seen: this.power,
      level: this.levels.map(angle), down: this.down, ...tape, ...lamps, cDial: mood.dial, cWords: mood.words,
      blank: this.blank, record: this.record, ajar: Math.min(1, deck?.open ?? 0), joined: deck?.joined ?? 0, count: deck?.count ?? 0, dim: shadow?.dim ?? [0, 0, 0], soft: shadow?.soft ?? [1, 1, 1],
    });
    gl.uniform1fv(this.place(this.set, "marks"), marks);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
