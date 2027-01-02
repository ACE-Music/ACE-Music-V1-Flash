// Another picture for Radio: an attic room in the evening, drawn with a pen. A radio-gramophone with a
// horn plays, and the pet of this person dances to it under the window. Everything is drawn here, in
// the colours of the station, on a sheet where one unit is a pixel of a window 1440 wide; what does not
// move is kept as a picture. radio-view.js says what there is to show, as it does for radio-scene.js.
import {$} from "/dom.js";
import {beatAt, rhythmOf} from "/desktop-mini.js";
import {LIVELY, PET_IDS, drawPet, levelOf, petNow, readTimes} from "/pets.js";
import {Hands as Plain, within} from "/radio-hands.js";
import {blend, crescent, css, curve, dice, grain, hatch, ink, lab, oval, poly, puffy, solid, strength, sway, tone, turn, wash} from "/radio-ink.js";

const FONT = `ui-rounded,"SF Pro Rounded","Hiragino Maru Gothic ProN","Yuanti SC","Arial Rounded MT Bold","Segoe UI Variable Text","Segoe UI","PingFang SC","Microsoft YaHei",sans-serif`;
const WHOLE = 2 * Math.PI, RPM = 33.333;

/** Where everything is. */
export const WIDE = {
  rows: 5, sheet: [-280, -190, 2000, 1290], view: [1440, 790, 720, 450],
  room: {vp: [610, 430], left: 225, right: 1125, knee: 335, floor: 642, ridge: [650, 62]},
  window: [610, 392, 188], pet: [588, 752, 2.55], rug: [592, 764, 292, 62], lamp: [236, 748], shelf: [-90, 482, 252, 322],
  string: {hooks: [[-60, 96], [430, 74], [960, 78], [1500, 104]], sag: 40, from: 66, to: 1374},
  device: [812, 574, 578, 232], horn: [1085, 352, 152], words: [1017, 640, 174, 32], knob: [1280, 640, 37], keys: [1101, 727, 264, 30],
  list: [284, 688, 112, 92, -.035], backs: [42, 500, 38, 134], mug: [112, 482], card: [224, 184, 5], leaves: [[18, 1010, 1.12, -1], [1496, 1006, 1.16, 1]], size: 1,
};
/** The same room on a phone that is held upright. Its units are smaller, so what one reads is larger by `size`; the string is longer than the window and moves under the needle. */
export const TALL = {
  rows: 3, sheet: [-300, -200, 1240, 1900], view: [640, 1290, 320, 692],
  room: {vp: [330, 462], left: 8, right: 622, knee: 356, floor: 762, ridge: [352, 92]},
  window: [412, 408, 152], pet: [196, 820, 2.3], rug: [214, 824, 262, 50], lamp: [96, 744, .86],
  string: {hooks: [[-700, 120], [-60, 128], [330, 112], [720, 132], [1400, 120]], sag: 26, from: 330, to: 0},
  device: [20, 890, 600, 250], horn: [474, 688, 118], words: [236, 960, 196, 37], knob: [532, 960, 42], keys: [320, 1060, 282, 39],
  list: [320, 1268, 286, 101, -.008], card: [340, 120, 3], leaves: [], size: 1.52,
};

/** What the kept things are called here. */
export const KEPT = "radio.records";

/** What can be seen, and how many pixels one unit has. */
export function fit({view: [wide, high, x, y], sheet}, width, height) {
  const one = Math.max(Math.min(width / wide, height / high), width / sheet[2], height / sheet[3]), w = width / one, h = height / one;
  const into = (middle, size, from, all) => Math.min(from + all - size, Math.max(from, middle - size / 2));
  return {one, room: [into(x, w, sheet[0], sheet[2]), into(y, h, sheet[1], sheet[3]), w, h], alone: false};
}

// ---- The colours of an evening ----
/** Lightness is the same in every evening, so that the picture stays as calm and its words as legible; hue and strength are the station's. */
export function palette({print, light}, lamp = true) {
  const c = Object.fromEntries(Object.entries(light).map(([name, [hex]]) => [name, lab(hex)])), prints = print.map(lab);
  const night = turn(c.top, c.low, .2, true), pale = prints.reduce((a, b) => b[0] > a[0] ? b : a), apart = (one, two) => Math.hypot(one[1] - two[1], one[2] - two[2]);
  const wall = tone(night, .4, .066), [shell, other] = prints.filter((one) => one !== pale || strength(one) > .09).sort((a, b) => apart(b, wall) * strength(b) - apart(a, wall) * strength(a)).concat(prints);
  const wood = tone(blend(lab("#9a5a34"), night, .14), .42, .07), paper = blend(tone(pale, .9, .045), tone(c.lamp, .9, .06), .45);
  const flame = (part) => blend(c.lamp, lab("#ffb050"), part), most = ([, a, b]) => b > .06 && a < .05 && a > -.05 ? .78 : .62;      // yellow has to be light to be yellow
  const dim = (colour, by = 1) => lamp ? colour : blend([colour[0] * (1 - .3 * by), colour[1] * .8, colour[2] * .8], tone(night, colour[0] * .6, .05), .3 * by);
  const all = {
    wall, wallLow: tone(night, .34, .06), slope: tone(night, .31, .056), slopeLit: tone(night, .36, .06), deep: tone(night, .24, .05), seam: tone(night, .255, .05), beam: tone(blend(wood, night, .32), .27, .045), beamLit: tone(blend(wood, night, .28), .35, .05),
    wood, woodLow: tone(wood, .31, .06), woodLit: tone(wood, .5, .08), floor: tone(blend(wood, night, .18), .34, .055), floorLit: tone(blend(wood, night, .12), .385, .06), trim: tone(blend(paper, wood, .35), .7, .05), trimLow: tone(blend(paper, wood, .6), .53, .05),
    paper, paperLow: tone(blend(paper, shell, .2), .775, .055), shell: tone(shell, within(shell[0], .58, .82), .17), shellLow: tone(shell, within(shell[0], .58, .82) - .15, .14), shellLit: tone(shell, within(shell[0], .58, .82) + .1, .13),
    tag: tone(blend(pale, c.lamp, .5), .77, .055),
    other: tone(other, within(other[0], .42, most(other)), .13), otherLow: tone(other, within(other[0], .42, most(other)) - .12, .11),
  };
  for (const name of Object.keys(all)) all[name] = dim(all[name]);
  return Object.assign(all, {
    lit: lamp, rain: light.window[1] < 3.05, sun: light.window[1] > 5, night, ink: tone(night, .17, .04), shadow: tone(night, .2, .05), skyTop: tone(c.top, .44, .11), skyLow: tone(turn(c.low, c.window, .3, true), .76, .13), city: tone(blend(c.top, c.low, .4), .36, .08), cityNear: tone(c.top, .2, .05),
    lamp: tone(flame(.2), .89, .1), glow: tone(flame(.3), .8, .12), window: tone(c.window, .8, .09), dial: tone(c.dial, .84, .13), words: tone(c.words, .88, .15), glass: tone(night, .19, .04), one: tone(c.one, .82, .15), two: tone(c.two, .82, .15), three: tone(c.three, .84, .13),
  });
}

// ---- What does not move ----
const paint = (g, d, fill) => { g.fillStyle = fill; g.fill(new Path2D(d)); };
/** Light in flat steps, as it is painted on a cel: rings that were cut by hand. */
function halo(g, x, y, sizes, colour, alpha) {
  g.save();
  g.globalCompositeOperation = "lighter";
  sizes.forEach((r, i) => paint(g, oval(x, y, r * (1 + .02 * sway(i + x)), r * (1 - .02 * sway(i + y))), css(colour, alpha)));
  g.restore();
}
/** Gives back what the pen does here: it comes after the light. */
function attic(g, p, {room: {vp: [vx, vy], left, right, knee, floor, ridge}}) {
  const out = ([x, y], s = 5) => [vx + (x - vx) * s, vy + (y - vy) * s], mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const pen = [], line = (...given) => pen.push(() => ink(g, ...given)), kl = [left, knee], kr = [right, knee], fl = [left, floor], fr = [right, floor], seam = css(p.ink, .34);
  paint(g, poly(ridge, out(ridge), out(kl), kl), css(p.slope));
  paint(g, poly(ridge, out(ridge), out(kr), kr), css(p.slopeLit));
  paint(g, poly(kl, out(kl), out(fl), fl), css(p.wallLow));
  paint(g, poly(kr, out(kr), out(fr), fr), css(blend(p.wall, p.wallLow, .4)));
  paint(g, poly(ridge, kr, fr, fl, kl), css(p.wall));
  // Boards along the slopes; here and there one is a little darker.
  for (const [side, n] of [[kl, 6], [kr, 7]]) for (let i = 0; i < n; i++) {
    const a = mix(ridge, side, i / n), b = mix(ridge, side, (i + 1) / n);
    if (i % 3 === 1) paint(g, poly(a, out(a), out(b), b), css(p.deep, .28));
    if (i) line(`M${a}L${out(a, 3)}`, seam, 3.2, {shake: 1.6, seed: i, ends: .5, step: 14});
  }
  for (let x = left + 74, i = 0; x < right; x += 88, i++) { const top = x < ridge[0] ? ridge[1] + (knee - ridge[1]) * (ridge[0] - x) / (ridge[0] - left) : ridge[1] + (knee - ridge[1]) * (x - ridge[0]) / (right - ridge[0]); line(`M${x} ${top}L${x + 2 * sway(i)} ${floor}`, css(p.ink, .26), 2.6, {shake: 1.4, seed: i * 3, ends: .6, step: 12}); }
  // The floor: boards that run to where one looks.
  const roll = dice(41), planks = [];
  for (let x = left; x < right; x += 92) planks.push(x);
  paint(g, poly(fl, out(fl), out(fr), fr), css(p.floor));
  g.save();
  g.clip(new Path2D(poly(fl, out(fl), out(fr), fr)));
  for (const x of planks) { const a = [x, floor], b = [x + 92, floor]; if (roll() > .55) paint(g, poly(a, out(a), out(b), b), css(p.floorLit, .5)); }
  g.restore();
  for (const x of planks) { line(`M${x} ${floor}L${out([x, floor], 2.6)}`, css(p.ink, .36), 2.8, {shake: 1.5, seed: x, ends: .7, step: 14}); const s = 1.12 + roll() * .9, a = out([x, floor], s), b = out([x + 92, floor], s); line(`M${a}L${b}`, css(p.ink, .36), 2.4, {seed: x}); }
  // The foot of the wall, and the edges where the planes meet.
  paint(g, poly([left, floor - 24], [right, floor - 24], fr, fl), css(p.trimLow, .55));
  for (const [a, b] of [[fl, fr], [kl, out(kl, 3)], [kr, out(kr, 3)], [fl, out(fl, 3)], [fr, out(fr, 3)], [kl, fl], [kr, fr], [ridge, kl], [ridge, kr], [[left, floor - 24], [right, floor - 24]]]) line(`M${a}L${b}`, css(p.ink, .62), 3.6, {shake: 1.5, ends: .6, step: 12, seed: a[0]});
  // Two rafters that carry the roof.
  for (const [s, wide] of [[1.34, .09], [2.02, .16]]) {
    const o = [[fl, kl], [kl, ridge], [ridge, kr], [kr, fr]];
    for (const [i, [a, b]] of o.entries()) {
      const d = poly(out(a, s), out(b, s), out(b, s + wide), out(a, s + wide));
      paint(g, d, css(i > 1 ? p.beamLit : p.beam));
      paint(g, poly(out(a, s), out(b, s), out(b, s + wide * .3), out(a, s + wide * .3)), css(p.ink, .35));
    }
    for (const at of [s, s + wide]) for (const [a, b] of o) line(`M${out(a, at)}L${out(b, at)}`, css(p.ink, .6), 4, {shake: 1.8, ends: .8, step: 12, seed: at});
  }
  return pen;
}
/** The four panes of the round window. */
const panes = ([x, y, r], bar = 6) => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => { const e = Math.sqrt(r * r - bar * bar), k = .5523 * r; return `M${x + a * bar} ${y + b * bar}L${x + a * e} ${y + b * bar}C${x + a * e} ${y + b * (bar + k * .97)} ${x + a * (bar + k * .97)} ${y + b * e} ${x + a * bar} ${y + b * e}Z`; }).join("");
function outside(g, p, {window: [x, y, r]}) {
  g.save();
  g.clip(new Path2D(oval(x, y, r)));
  const sky = g.createLinearGradient(0, y - r, 0, y + r * .7);
  sky.addColorStop(0, css(p.skyTop)); sky.addColorStop(.3, css(turn(p.skyTop, p.skyLow, .3, true))); sky.addColorStop(.6, css(turn(p.skyTop, p.skyLow, .62, true))); sky.addColorStop(1, css(p.skyLow));
  g.fillStyle = sky;
  g.fillRect(x - r, y - r, 2 * r, 2 * r);
  const s = r / 188, to = ([a, b]) => [x + a * s, y + b * s], cloud = (points, colour) => paint(g, curve(points.map(to), true), colour);
  const disc = p.sun ? [88, 6, 46] : [80, -72, 36], light = p.sun ? tone(p.glow, .93, .1) : tone(p.window, .95, .04);
  halo(g, ...to(disc), [disc[2] * 2.5 * s, disc[2] * 1.65 * s], tone(p.sun ? p.glow : p.window, .5, .1), .3);
  solid(g, oval(...to(disc), disc[2] * s), {fill: css(light), shade: css(blend(light, p.skyLow, .4)), by: [-7 * s, -6 * s]});
  if (!p.sun) for (const [a, b, c] of [[94, -82, 6], [70, -56, 4], [66, -86, 3]]) paint(g, oval(...to([a, b]), c * s, c * s * .8), css(blend(light, p.skyLow, .45)));
  if (!p.rain && !p.sun) for (const [a, b, c] of [[-120, -98, 2.6], [-70, -128, 2], [-36, -84, 1.7], [-142, -52, 1.8], [-22, -150, 2.4], [30, -118, 1.8], [138, -58, 2.2], [40, -160, 1.6], [-94, -70, 1.5]]) paint(g, `M${to([a, b - 2.4 * c])}Q${to([a, b])} ${to([a + 2.4 * c, b])}Q${to([a, b])} ${to([a, b + 2.4 * c])}Q${to([a, b])} ${to([a - 2.4 * c, b])}Q${to([a, b])} ${to([a, b - 2.4 * c])}Z`, css(light, .9));
  cloud([[-200, -20], [-150, -44], [-118, -36], [-92, -62], [-48, -52], [-20, -30], [12, -32], [30, -14], [-40, -6], [-120, -2]], css(tone(blend(p.skyLow, p.window, .35), .7, .1), .55));
  cloud([[30, -28], [70, -44], [104, -34], [150, -46], [200, -24], [200, -10], [110, -12]], css(tone(blend(p.skyLow, p.window, .3), .78, .1), .7));
  cloud([[-60, 34], [-10, 14], [40, 24], [84, 8], [140, 26], [200, 20], [200, 46], [60, 50]], css(tone(blend(p.skyLow, p.window, .5), .84, .1), .5));
  // Roofs: the far ones pale, the near ones dark, a few windows where somebody is still awake.
  const roofs = (points, colour) => paint(g, poly(...points.map(to)), colour);
  roofs([[-200, 200], [-200, 62], [-168, 62], [-150, 34], [-132, 62], [-120, 62], [-120, 46], [-82, 46], [-82, 78], [-50, 78], [-50, 30], [-44, 30], [-38, 4], [-32, 30], [-26, 30], [-26, 78], [20, 78], [20, 50], [66, 50], [66, 74], [92, 74], [116, 42], [140, 74], [200, 74], [200, 200]], css(blend(p.city, p.skyLow, .42)));
  roofs([[-200, 200], [-200, 104], [-160, 84], [-118, 112], [-112, 112], [-112, 92], [-98, 92], [-98, 120], [-60, 136], [-10, 104], [40, 134], [60, 118], [60, 96], [76, 96], [76, 108], [100, 92], [150, 122], [200, 100], [200, 200]], css(p.city));
  // Somebody sits on the chimney, when it is dry.
  if (!p.rain) paint(g, `M${to([62, 97])}L${to([61, 80])}Q${to([61, 72])} ${to([63, 68])}L${to([62, 58])}L${to([67, 62])}L${to([71, 62])}L${to([75, 57])}L${to([75, 67])}Q${to([78, 76])} ${to([77, 97])}Z`, css(p.city));
  const roll = dice(97);
  for (const [a, b] of [[-150, 74], [-108, 60], [-96, 66], [32, 62], [46, 62], [46, 76], [-172, 106], [-150, 110], [-12, 128], [4, 132], [98, 112], [116, 118], [176, 122]]) paint(g, puffy(...to([a, b]), 7 * s, 9 * s, 1.5 * s, .4), css([p.two, p.glow, p.one][Math.floor(roll() * 3)], .9));
  g.restore();
}
function frame(g, p, {window: [x, y, r]}) {
  const edge = css(p.ink), ring = oval(x, y, r + 27, r + 26, 0, 16);
  const whole = new Path2D(ring);
  whole.addPath(new Path2D(oval(x, y, r)));
  g.fillStyle = css(p.trim);
  g.fill(whole, "evenodd");
  g.save();
  g.clip(whole, "evenodd");
  crescent(g, new Path2D(oval(x, y, r + 27)), -8, -10, css(p.trimLow));
  paint(g, oval(x + 5, y + 6, r + 7), css(p.ink, .28));
  g.restore();
  for (const [dx, dy] of [[0, 1], [1, 0]]) { const bar = poly([x - 6 - dx * (r - 2), y - 6 - dy * (r - 2)], [x + 6 + dx * (r - 2), y - 6 - dy * (r - 2)], [x + 6 + dx * (r - 2), y + 6 + dy * (r - 2)], [x - 6 - dx * (r - 2), y + 6 + dy * (r - 2)]); paint(g, bar, css(p.trim)); paint(g, dx ? poly([x - r, y + 1], [x + r, y + 1], [x + r, y + 6], [x - r, y + 6]) : poly([x + 1, y - r], [x + 6, y - r], [x + 6, y + r], [x + 1, y + r]), css(p.trimLow)); }
  for (const d of panes([x, y, r]).split(/(?<=Z)/)) ink(g, d, edge, 4.4, {light: .4});
  ink(g, ring, edge, 6, {light: .5});
  for (const a of [.4, 1.25, 1.97, 2.75, 3.55, 4.4, 5.1, 5.95]) ink(g, `M${x + (r + 5) * Math.cos(a)} ${y + (r + 5) * Math.sin(a)}L${x + (r + 22) * Math.cos(a)} ${y + (r + 22) * Math.sin(a)}`, css(p.ink, .55), 2.4, {seed: a});
}
/** The lamp is on the left: what stands on the right loses its light towards the corner. */
function dusk(g, p, d, {device: [x, y, w, h]}) {
  const fill = g.createLinearGradient(x + w * .15, y - h * .66, x + w * 1.15, y + h);
  fill.addColorStop(0, css(p.shadow, 0)); fill.addColorStop(1, css(p.shadow, p.lit ? .44 : .3));
  paint(g, d, fill);
}
function rug(g, p, {rug: [x, y, rx, ry]}) {
  const edge = css(p.ink);
  paint(g, oval(x + 8, y + 9, rx + 10, ry + 5), css(p.shadow, .4));
  for (let i = 0; i < 64; i++) { const a = i / 64 * WHOLE, c = Math.cos(a), s = Math.sin(a); ink(g, `M${x + (rx - 3) * c} ${y + (ry - 2) * s}L${x + (rx + 15 + 3 * sway(i)) * c} ${y + (ry + 7) * s + 2}`, css(p.paperLow), 4.5, {seed: i, ends: .7, shake: .4}); }
  [[1, p.shell], [.86, p.paperLow], [.72, p.other], [.5, p.paperLow], [.42, p.shell]].forEach(([part, colour], i) => solid(g, oval(x + sway(i * 2) * 2, y - (1 - part) * 3, rx * part, ry * part, 0, 16), {fill: css(blend(colour, p.floor, .22)), line: css(p.ink, i ? .5 : 1), w: i ? 2.4 : 4.6, light: .5}));
  for (let i = 0; i < 24; i++) { const a = (i + .5) / 24 * WHOLE, d = .79; paint(g, oval(x + rx * d * Math.cos(a), y - .6 + ry * d * Math.sin(a), 6.5, 3), css(blend(p.shell, p.floor, .22))); }
}
function shelf(g, p, {shelf: [x, y, w, h]}) {
  const edge = css(p.ink), inside = 14;
  paint(g, poly([x + w - 4, y + 10], [x + w + 58, y + 62], [x + w + 58, y + h - 6], [x + w - 4, y + h]), css(p.shadow, .36));
  solid(g, puffy(x, y, w, h, 9, 2), {fill: css(p.wood), shade: css(p.woodLow), by: [-8, -6], glow: css(p.woodLit, .8), lit: [-7, 8], line: edge, w: 5.4});
  for (const [top, high] of [[y + inside, h * .435], [y + inside * 2 + h * .435, h * .43]]) solid(g, puffy(x + inside, top, w - 2 * inside, high, 5, 1), {fill: css(p.deep), shade: css(p.ink, .4), by: [0, -400], line: edge, w: 4, light: .3, on: (g) => paint(g, poly([x, top], [x + w, top], [x + w, top + 26], [x, top + 40]), css(p.ink, .5))});
  // Books, and some records lying below.
  const floor = y + inside + h * .435 - 3;
  let left = x + 20;
  for (const [wide, high, colour, band, lean = 0] of [[30, 104, p.other, p.paperLow], [24, 92, p.paperLow, p.shell], [34, 112, p.shellLow, p.paperLow], [22, 84, p.otherLow, p.shell, .13]]) {
    g.save(); g.translate(left + lean * 90, floor); g.rotate(lean);
    solid(g, puffy(0, -high, wide, high, 4, 1.5), {fill: css(colour), shade: css(p.ink, .28), by: [-7, 0], line: edge, w: 4, on: (g) => { paint(g, poly([0, -high + 14], [wide, -high + 14], [wide, -high + 23], [0, -high + 23]), css(band)); paint(g, poly([0, -18], [wide, -18], [wide, -13], [0, -13]), css(band)); }});
    g.restore();
    left += wide + 1;
  }
  const low = y + h - inside - 4, colours = [p.shellLow, p.paperLow, p.otherLow, p.trimLow, p.other, p.shell, p.paperLow, p.otherLow, p.shellLow];
  for (let i = 0; i < 9; i++) { g.save(); g.translate(x + w - 30 - i * 13, low); g.rotate(-.1 - .012 * i); solid(g, puffy(-12, -112 - 5 * sway(i * 3), 12, 112 + 5 * sway(i * 3), 2, 0), {fill: css(blend(colours[i], p.deep, .25)), shade: css(p.ink, .3), by: [-4, 0], line: edge, w: 3.4}); g.restore(); }
}
function lampOf(g, p, {lamp: [x, y, size = 1]}) {
  g.save(); g.translate(x, y); g.scale(size, size); g.translate(-x, -y);
  const edge = css(p.ink), on = p.lit, shade = `M${x - 34} ${y - 488}Q${x} ${y - 496} ${x + 36} ${y - 488}C${x + 42} ${y - 448} ${x + 72} ${y - 404} ${x + 100} ${y - 380}Q${x + 2} ${y - 350} ${x - 98} ${y - 378}C${x - 68} ${y - 406} ${x - 42} ${y - 448} ${x - 34} ${y - 488}Z`;
  paint(g, oval(x + 16, y + 6, 76, 15), css(p.shadow, .5));
  solid(g, oval(x, y - 2, 58, 15), {fill: css(p.woodLow), glow: css(p.woodLit), lit: [3, 6], line: edge, w: 4.6});
  solid(g, puffy(x - 6, y - 372, 12, 366, 5, 0), {fill: css(p.wood), shade: css(p.woodLow), by: [-5, 0], line: edge, w: 4, light: .5});
  for (const at of [-26, -40]) solid(g, oval(x, y + at, 12, 7), {fill: css(p.shellLow), line: edge, w: 3.6});
  if (on) solid(g, oval(x + 1, y - 366, 25, 20), {fill: css(tone(p.lamp, .97, .05)), line: css(p.glow), w: 2});
  solid(g, shade, {fill: css(on ? p.lamp : p.paperLow), shade: on ? null : css(p.trimLow), by: [-22, -6], line: edge, w: 5.6, on: (g) => {
    if (on) { const light = g.createRadialGradient(x, y - 384, 12, x, y - 400, 128); light.addColorStop(0, css(tone(p.lamp, .985, .03))); light.addColorStop(.42, css(tone(p.lamp, .92, .09))); light.addColorStop(1, css(tone(p.glow, .7, .14))); g.fillStyle = light; g.fillRect(x - 120, y - 520, 240, 180); }
    for (const t of [-.62, -.22, .2, .6]) ink(g, `M${x + 34 * t} ${y - 492}Q${x + 46 * t} ${y - 430} ${x + 104 * t} ${y - 356}`, css(on ? tone(p.glow, .7, .12) : p.trimLow, .7), 2.6, {seed: t * 9});
    ink(g, `M${x - 110} ${y - 388}Q${x + 2} ${y - 360} ${x + 112} ${y - 390}`, css(p.shell), 9, {ends: 1, shake: .5});
  }});
  ink(g, `M${x - 34} ${y - 487}Q${x} ${y - 480} ${x + 36} ${y - 487}`, edge, 3);
  solid(g, oval(x, y - 500, 9, 8), {fill: css(p.shellLow), line: edge, w: 3.6});
  ink(g, `M${x + 44} ${y - 366}q3 22 1 38`, edge, 2.6);
  solid(g, oval(x + 45, y - 322, 5.5, 7), {fill: css(p.shell), line: edge, w: 3});
  g.restore();
}
function mug(g, p, [x, y]) {
  const edge = css(p.ink);
  solid(g, `M${x + 19} ${y - 42}q24-4 22 13q-3 16-24 14`, {fill: "transparent", line: edge, w: 11, light: 0});
  ink(g, `M${x + 19} ${y - 42}q24-4 22 13q-3 16-24 14`, css(p.paper), 4.5, {ends: 1, light: 0});
  solid(g, `M${x - 26} ${y - 52}L${x + 24} ${y - 52}C${x + 25} ${y - 30} ${x + 24} ${y - 12} ${x + 17} ${y}Q${x - 2} ${y + 5} ${x - 20} ${y}C${x - 27} ${y - 12} ${x - 28} ${y - 30} ${x - 26} ${y - 52}Z`, {fill: css(p.paper), shade: css(p.paperLow), by: [10, -3], line: edge, w: 4.6, on: (g) => paint(g, poly([x - 40, y - 30], [x + 40, y - 30], [x + 40, y - 18], [x - 40, y - 18]), css(p.shell))});
  solid(g, oval(x - 1, y - 52, 25, 6.5), {fill: css(p.woodLow), line: edge, w: 3.8, light: .3});
}
const PETALS = 9, TILT = -.1;
const petal = ([x, y], a, far) => { const u = .93 * far * Math.cos(a), v = far * Math.sin(a); return [x + u * Math.cos(TILT) - v * Math.sin(TILT), y + u * Math.sin(TILT) + v * Math.cos(TILT)]; };
const flower = (at, r, deep) => curve(Array.from({length: PETALS * 4}, (_, i) => petal(at, (i / 4 + .1) / PETALS * WHOLE, r * (1 - deep * [1, .22, 0, .22][i % 4]))), true, .16);
/** The cabinet of the gramophone. What turns and swells on it is drawn live. */
function cabinet(g, p, {device: [x, y, w, h], words, keys, knob}) {
  const edge = css(p.ink), r = 44;
  paint(g, oval(x + w * .54, y + h + 20, w * .56, 24), css(p.shadow, .55));
  for (const at of [.13, .87]) solid(g, `M${x + w * at - 30} ${y + h - 12}L${x + w * at + 30} ${y + h - 12}Q${x + w * at + 28} ${y + h + 28} ${x + w * at} ${y + h + 28}Q${x + w * at - 28} ${y + h + 28} ${x + w * at - 30} ${y + h - 12}Z`, {fill: css(p.woodLow), glow: css(p.wood), lit: [-10, 4], line: edge, w: 5});
  // Its top, seen a little from above.
  const top = `M${x + 20} ${y + 16}C${x + 30} ${y - 22} ${x + 44} ${y - 52} ${x + 74} ${y - 54}L${x + w - 74} ${y - 54}C${x + w - 46} ${y - 52} ${x + w - 32} ${y - 20} ${x + w - 20} ${y + 16}Z`;
  solid(g, top, {fill: css(p.shellLit), line: edge, w: 5, light: .5, on: (g) => paint(g, poly([x, y - 12], [x + w, y - 12], [x + w, y + 30], [x, y + 30]), css(p.shell, .6))});
  solid(g, puffy(x, y, w, h, r, 7), {fill: css(p.shell), shade: css(p.shellLow), by: [-16, -18], glow: css(p.shellLit), lit: [7, 8], line: edge, w: 6.4});
  // The face: one plate with the display and the knob, and the bed of the keys.
  const px = x + 20, pw = w - 40, pt = words[1] - words[3] - 15, ph = words[3] * 2 + 30;
  solid(g, puffy(px, pt, pw, ph, 24, 3), {fill: css(p.paper), shade: css(p.paperLow), by: [-7, -7], line: edge, w: 4.6});
  solid(g, puffy(keys[0] - keys[2] - 8, keys[1] - keys[3] - 7, keys[2] * 2 + 16, keys[3] * 2 + 16, 16, 2), {fill: css(p.shellLow), shade: css(p.ink, .55), by: [0, 900], line: edge, w: 4.4, light: .2});
  solid(g, puffy(words[0] - words[2] - 7, words[1] - words[3] - 5, words[2] * 2 + 14, words[3] * 2 + 10, 15, 2), {fill: css(p.glass), glow: css(p.ink), lit: [6, 7], line: edge, w: 5, light: .3});
  paint(g, oval(knob[0] + 5, knob[1] + 7, knob[2] + 5, knob[2] + 4), css(p.ink, .3));
  for (let i = 0; i <= 10; i++) { const a = (-225 + 27 * i) * Math.PI / 180; ink(g, `M${knob[0] + (knob[2] + 7) * Math.cos(a)} ${knob[1] + (knob[2] + 7) * Math.sin(a)}l${7 * Math.cos(a)} ${7 * Math.sin(a)}`, css(p.ink, .7), 2.4, {ends: .8, shake: .2}); }
  g.fillStyle = css(p.ink, .75);
  g.font = `800 10.500px ${FONT}`;
  g.textAlign = "center";
  [..."ACE MUSIC"].forEach((sign, i) => g.fillText(sign, x + w / 2 - 50 + i * 11.5, y + h - 11));
  dusk(g, p, puffy(x, y, w, h, r, 7), {device: [x, y, w, h]}); dusk(g, p, top, {device: [x, y, w, h]});
  if (p.lit) ink(g, `M${x + 9} ${y + h - 46}Q${x + 3} ${y + h / 2} ${x + 9} ${y + 42}Q${x + 14} ${y + 14} ${x + 44} ${y + 9}L${x + 150} ${y + 7}`, css(p.lamp, .8), 5, {ends: .1});
  hatch(g, x + w - 26, y + h - 58, 5, [-3, 9], [14, -9], css(p.ink, .5), 2.4);
}
/** Leaves close to the eye, dark against the room. */
function leaves(g, p, x, y, s, way = 1) {
  const edge = css(p.ink), leaf = (ax, ay, turn, size) => {
    g.save(); g.translate(x + ax * s * way, y + ay * s); g.scale(way * size * s, size * s); g.rotate(turn);
    const d = "M0 0C-40-20-66-70-52-128C-46-120-40-112-30-106C-36-128-34-150-18-176C-14-164-8-152 0-146C6-166 16-186 34-196C34-178 34-164 30-152C44-160 58-162 72-158C66-142 56-130 46-122C58-122 68-118 76-110C62-58 36-18 0 0Z";
    solid(g, d, {fill: css(p.cityNear), glow: css(p.slopeLit), lit: [7, 6], line: edge, w: 4, on: (g) => { ink(g, "M0 0C6-50 10-110 24-176", css(p.slopeLit, .8), 3); for (const l of ["M5-44Q-20-58-44-92", "M9-90Q-8-108-26-132", "M7-50Q34-62 58-104", "M12-96Q30-108 46-128"]) ink(g, l, css(p.slopeLit, .6), 2.2); }});
    g.restore();
  };
  ink(g, `M${x} ${y + 60 * s}Q${x - 30 * s * way} ${y - 40 * s} ${x - 66 * s * way} ${y - 70 * s}M${x + 20 * s * way} ${y + 60 * s}Q${x + 10 * s * way} ${y - 90 * s} ${x + 6 * s * way} ${y - 150 * s}`, edge, 9 * s);
  leaf(-58, -52, -.95, .9); leaf(4, -130, -.18, 1.02); leaf(-20, 30, -1.5, .8);
}
const ROOMS = {
  back(g, p, at) {
    const pen = attic(g, p, at);
    const [lx, ly, size = 1] = at.lamp;
    if (p.lit) {
      g.save(); g.translate(lx, ly); g.scale(size, size); g.translate(-lx, -ly);
      // The lamp on the slopes and the wall behind it. Above and below it is stronger, as far as the shade lets it: there its edge is hard.
      const warm = (base, part, L, alpha) => css(tone(blend(turn(base, p.glow, part), blend(base, p.glow, part), .4), L, .1), alpha), fade = (fill, base, stops) => { stops.forEach(([at_, part, L, alpha]) => fill.addColorStop(at_, warm(base, part, L, alpha))); return fill; };
      const round = (y, r, base, stops) => fade(g.createRadialGradient(lx, y, 0, lx, y, r), base, stops), bed = `M${lx - 34} ${ly - 490}C${lx - 66} ${ly - 570} ${lx - 120} ${ly - 670} ${lx - 230} ${ly - 860}L${lx + 236} ${ly - 860}C${lx + 124} ${ly - 670} ${lx + 70} ${ly - 570} ${lx + 36} ${ly - 490}Z`;
      g.fillStyle = round(ly - 400, 620, p.wall, [[0, .7, .68, .85], [.3, .55, .58, .7], [.62, .28, .46, .42], [1, .1, .4, 0]]);
      g.fillRect(-900, -900, 3000, 2400);
      paint(g, bed, round(ly - 430, 400, p.wall, [[0, .85, .84, .8], [.35, .7, .7, .55], [1, .4, .5, 0]]));
      paint(g, `M${lx - 98} ${ly - 378}C${lx - 176} ${ly - 290} ${lx - 236} ${ly - 190} ${lx - 300} ${ly + 30}L${lx + 330} ${ly + 30}C${lx + 250} ${ly - 190} ${lx + 184} ${ly - 300} ${lx + 100} ${ly - 380}Z`, round(ly - 380, 440, p.wall, [[0, .8, .8, .7], [.5, .6, .62, .45], [1, .3, .5, .12]]));
      g.save(); g.clip(new Path2D(poly([-900, ly + (at.room.floor - ly) / size], [2400, ly + (at.room.floor - ly) / size], [2400, 2400], [-900, 2400]))); g.translate(0, ly); g.scale(1, .26); g.translate(0, -ly);
      g.fillStyle = round(ly, 620, p.floor, [[0, .5, .58, .75], [.5, .4, .5, .55], [1, .2, .4, 0]]);
      g.fillRect(-900, -3000, 3000, 9000);
      g.restore();
      g.restore();
    }
    for (const line of pen) line();
    const [x, y, r] = at.window;
    paint(g, oval(x + 9, y + 12, r + 27), css(p.shadow, .45));
    outside(g, p, at);
    frame(g, p, at);
    rug(g, p, at);
    if (at.shelf) { shelf(g, p, at); mug(g, p, at.mug); }
    lampOf(g, p, at);
    // The shadow of the horn on the wall, as far to the right as the lamp is to the left.
    const [hx, hy, hr] = at.horn, cast = new Path2D(flower([hx + hr * .36, hy + hr * .2], hr * 1.03, .085));
    g.save(); g.clip(new Path2D(poly([-900, -900], [2600, -900], [2600, at.device[1]], [-900, at.device[1]])));
    g.fillStyle = css(p.shadow, p.lit ? .38 : .2); g.fill(cast);
    g.restore();
    cabinet(g, p, at);
  },
  front(g, p, at) { for (const one of at.leaves) leaves(g, p, ...one); },
};

// ---- What one reads ----
/** Text in a width, smaller where it has to be, then cut. */
function write(g, text, x, y, size, width, weight = 700, least = .72) {
  let now = size;
  do { g.font = `${weight} ${now}px ${FONT}`; now -= size * .04; } while (g.measureText(text).width > width && now > size * least);
  const signs = [...text];
  while (signs.length > 1 && g.measureText(text).width > width) { signs.pop(); text = `${signs.join("").trimEnd()}…`; }
  g.fillText(text, x, y);
}
/** The words on the display, in the measure of radio-scene.js: 240 by 40, but written and not made of dots. */
export class Display {
  constructor(sharp = 4) { this.sharp = sharp; this.data = Object.assign(document.createElement("canvas"), {width: 240 * sharp, height: 40 * sharp}); this.g = this.data.getContext("2d"); }
  measure(title) { this.g.font = `800 18px ${FONT}`; return this.g.measureText(title).width; }
  draw({title, run = 0, left = "", right = "", chosen = false, liked = null}) {
    const {g, sharp} = this, size = this.measure(title);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, 9999, 9999);
    g.scale(sharp, sharp);
    g.globalAlpha = 1;
    g.fillStyle = "#fff";
    g.textAlign = "left";
    if (size <= 238) g.fillText(title, 1, 17); else for (let x = 1 - run % (size + 44); x < 240; x += size + 44) g.fillText(title, x, 17);
    g.font = `600 11px ${FONT}`;
    g.globalAlpha = .8;
    g.fillText(left, 1, 35.5);
    let end = 239;
    if (liked !== null) {
      const heart = new Path2D("M7 12.500C2 9 .8 6.5 1.2 4.300C1.700 1.8 5 1.2 7 4C9 1.2 12.3 1.8 12.8 4.300C13.200 6.5 12 9 7 12.500Z");
      g.save(); g.translate(225, 25); g.strokeStyle = "#fff"; g.lineWidth = 1.3; g.lineJoin = "round"; if (liked) g.fill(heart); g.stroke(heart); g.restore();
      end -= 20;
    }
    const from = end - g.measureText(right).width;
    if (chosen && right) { g.beginPath(); g.roundRect(from - 4, 25, end - from + 8, 14, 5); g.fill(); g.globalCompositeOperation = "destination-out"; g.globalAlpha = 1; }
    g.fillText(right, from, 35.5);
    g.globalCompositeOperation = "source-over";
    return from / 240;
  }
}
const bright = (hex) => lab(hex)[0];
export const HEAD = 40, ROW = 27, SPINE = [134, 38];
/** Everything of paper: the sleeve with the songs of this side, and the backs of the records that were kept. */
export class Prints {
  constructor({card} = WIDE, sharp = 3) { this.sharp = sharp; this.size = card; this.canvas = Object.assign(document.createElement("canvas"), {width: card[0] * sharp, height: (card[1] + 3 * SPINE[1]) * sharp}); }
  piece(top, [wide, high], draw) { const g = this.canvas.getContext("2d"); g.save(); g.scale(this.sharp, this.sharp); g.translate(0, top); g.clearRect(0, 0, this.size[0], high); g.beginPath(); g.rect(0, 0, wide, high); g.clip(); draw(g, wide, high); g.restore(); }
  sticker() { /* the label in the middle of the record has only its colours */ }
  blank() { /* neither has that of a new one */ }
  card({print: [paper, band, stripe]}, {title, side, rows}) {
    this.piece(0, this.size, (g, wide, high) => {
      const dark = bright(paper) < .5, text = "#1d1b26";
      g.fillStyle = dark ? "#efe6d2" : paper; g.fillRect(0, 0, wide, high);
      if (!dark) { g.fillStyle = "rgb(255 250 238 / .5)"; g.fillRect(0, 0, wide, high); }
      g.fillStyle = band; g.fillRect(0, 0, wide, HEAD - 7);
      g.fillStyle = stripe; g.fillRect(0, HEAD - 7, wide, 4);
      g.fillStyle = bright(band) > .68 ? text : "#fffaf0";
      g.textAlign = "left";
      g.font = `900 21px ${FONT}`; g.fillText(side, 13, 24.5);
      write(g, title, 36, 23, 15, wide - 48, 800);
      for (let i = 0; i < this.size[2]; i++) {
        const y = HEAD + (i + 1) * ROW, row = rows[i];
        ink(g, `M10 ${y}Q${wide / 2} ${y + sway(i) * 1.5} ${wide - 10} ${y}`, "rgb(29 27 38 / .25)", 1.5, {seed: i * 5, shake: .5});
        if (!row) continue;
        g.fillStyle = text;
        g.globalAlpha = row.on ? 1 : .74;
        if (row.on) g.fill(new Path2D(`M11 ${y - 16.5}Q11 ${y - 18} 12.5 ${y - 17}L19.500 ${y - 12.5}Q20.500 ${y - 11.5} 19.5 ${y - 10.5}L12.500 ${y - 6}Q11 ${y - 5} 11 ${y - 6.5}Z`));
        g.textAlign = "right"; g.font = `${row.on ? 800 : 600} 11.500px ${FONT}`; g.fillText(row.length, wide - 12, y - 7);
        g.textAlign = "left"; write(g, row.title, 26, y - 7, 13.5, wide - 82, row.on ? 800 : 600, .85);
        g.globalAlpha = 1;
      }
    });
  }
  backs(tapes) {
    for (let i = 0; i < 3; i++) this.piece(this.size[1] + i * SPINE[1], SPINE, (g, wide, high) => {
      const tape = tapes[i], [paper, band, stripe] = tape?.look.print ?? ["#b8ab95", "#8d8676", "#8d8676"];
      g.fillStyle = paper; g.fillRect(0, 0, wide, high);
      g.fillStyle = band; g.fillRect(0, 0, 15, high);
      g.fillStyle = stripe; g.fillRect(15, 0, 4, high);
      if (!tape) return;
      g.fillStyle = bright(paper) > .6 ? "#1d1b26" : "#fff8ea";
      g.textAlign = "left"; g.textBaseline = "middle";
      write(g, tape.name, 26, high / 2 + 1, 15, wide - 34, 800, .7);
    });
  }
}

const KEYS = [  // what stands on them, on a sheet of 24 by 24
  "M12 6.200A5.800 5.8 0 1 1 11.9 6.200Z", "M12 6.500V17.500L4.500 12ZM20 6.500V17.500L12.500 12Z", "M7.500 5.500V18.500L18.500 12Z", "M4 6.500V17.500L11.500 12ZM12 6.500V17.500L19.500 12Z", "M5 9.500H16.500M13.500 6L17 9.500M19 14.500H7.500M10.500 18L7 14.5", "M12 5.500L19 13.500H5ZM5 16H19V18.300H5Z"].map((d) => new Path2D(d));

export class Scene {
  constructor(canvas, {pet: mine} = {}) {
    const {pet = {id: PET_IDS[0], look: {}}, choices} = mine?.() || {}, level = levelOf(readTimes()[pet.id] || 0), now = petNow(pet, choices, level), {id, shiny} = now, look = {...now.look, size: "l"};
    this.zest = now.dance === "still" ? 0 : LIVELY[now.dance] || 1;
    this.canvas = canvas;
    this.g = canvas.getContext("2d", {alpha: false});
    Object.assign(this, {side: 1800, at: 0, marks: [], down: Array(6).fill(0), levels: [-60, -60], turn: 0, needle: 0, push: 0, slide: [0, 1], power: 0, time: 0, beat: 0, mood: null, angle: 0, past: [], waves: [], swell: 0, speed: 0, pushed: 0, then: 0, labels: [], off: []});
    this.grain = grain();
    this.wash = wash();
    this.calm = matchMedia("(prefers-reduced-motion: reduce)");
    // The pet lies over the canvas with the styles it has everywhere; what is nearer than it is a picture of its own.
    this.stage = document.createElement("div");
    this.stage.setAttribute("aria-hidden", "true");
    this.stage.style.cssText = "position:absolute;inset:0;overflow:hidden;pointer-events:none";
    this.near = document.createElement("canvas");
    this.near.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
    const host = this.host = document.createElement("div"), place = host.attachShadow({mode: "open"});
    host.style.cssText = "position:absolute;transform-origin:0 0";
    place.innerHTML = `<link rel="stylesheet" href="/pets.css"><style>svg{display:block;width:100%;height:100%;overflow:visible}.ground{fill:rgb(0 0 0/.34)}.still *{animation:none!important}</style><div data-mood="idle" style="width:100%;height:100%">${drawPet(id, {prefix: "scene", level, shiny, look})}</div>`;
    this.pet = place.lastElementChild;
    this.stage.append(host, this.near);
    canvas.after(this.stage);
  }
  arrange(layout) { this.layout = layout; this.sized = null; this.names = null; }
  /** The evening of a station. The room goes over into it. */
  dress(mood, look) {
    const lamp = mood.lamp.some((value) => value > 0), key = JSON.stringify([look.print, look.light, lamp]);
    if (key === this.dressed) return;
    this.dressed = key;
    this.before = this.rooms ? {rooms: this.rooms, p: this.p} : null;
    this.look = look;
    this.p = palette(look, lamp);
    this.mixed = this.before ? 0 : 1;
    this.rooms = null;
  }
  ease(part) { this.mixed = this.mixed > .99 ? 1 : this.mixed + (1 - this.mixed) * part; if (this.mixed === 1) this.before = null; }
  picture(_, source) { this.prints = source; }
  words(written) { this.written = written; }
  wind(seconds) { this.angle = (this.angle + seconds * RPM / 60 * WHOLE) % WHOLE; }

  // ---- The string of lights with the stations ----
  /** Puts the stations on the string, slow ones first, and says where each one hangs. */
  hang(names) {
    const {g, layout: {string: {from, to}, size}} = this, n = names.length, step = Math.max(size > 1 ? 130 : n > 14 ? 122 : 98, (to - from) / Math.max(1, n - 1)), room = (2 * step - 14) / size - 24;
    const short = (name) => { if (g.measureText(name).width <= room) return name; let text = name; while (text && g.measureText(`${text}…`).width > room) text = text.slice(0, -1); return `${text.trimEnd()}…`; };
    g.font = `700 13.500px ${FONT}`;
    this.names = names.map((name, i) => ({name, text: short(name), x: from + i * step, long: (i % 2 ? 62 : 22) * size, wide: (g.measureText(short(name)).width + 24) * size}));
    this.far = (n - 1) * step;
    return this.names;
  }
  /** A string that is longer than the window is drawn along until the needle is in the middle. */
  get pan() { const {view, layout: {string: {from, to}}} = this; if (!view || from + this.far <= Math.max(to, view.room[0] + view.room[2] - 60)) return 0; const [x, , wide] = view.room; return within(x + wide / 2 - this.needle, x + wide - 66 * this.layout.size - from - this.far, x + 66 * this.layout.size - from); }
  /** Where the tag of a station hangs now: middle and half size, or null when it is out of the window. */
  tag(i) { const {names, pan, view: {room}, layout: {size}} = this, {x, long, wide} = names[i], now = x + pan; return now + wide / 2 < room[0] || now - wide / 2 > room[0] + room[2] ? null : [now, this.cord(now) + long / 2 + 15 * size, wide / 2, long / 2 + 15 * size]; }
  /** How high the cord is there. */
  cord(x) {
    const {hooks, sag} = this.layout.string, i = Math.max(1, hooks.findIndex(([at]) => at > x)), [a, b] = [hooks[i - 1], hooks[i]], t = (x - a[0]) / (b[0] - a[0]);
    return a[1] + (b[1] - a[1]) * t + 4 * sag * t * (1 - t);
  }

  paint(layer, w, h) {
    const {layout, p, view: {one, room}, scale} = this, canvas = Object.assign(document.createElement("canvas"), {width: w, height: h}), g = canvas.getContext("2d");
    g.setTransform(one * scale, 0, 0, one * scale, -room[0] * one * scale, -room[1] * one * scale);
    ROOMS[layer](g, p, layout);
    if (layer === "back") {
      // The edges of the picture are darker, and there is paper under the paint.
      const [x, y, wide, high] = room, edge = g.createRadialGradient(0, 0, .56, 0, 0, 1.28);
      edge.addColorStop(0, css(p.shadow, 0)); edge.addColorStop(1, css(tone(p.night, .14, .04), .62));
      g.translate(x + wide * .48, y + high * .52); g.scale(wide / 2, high / 2);
      g.fillStyle = edge;
      g.fillRect(-2, -2, 4, 4);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = .1;
      g.globalCompositeOperation = "soft-light";
      g.imageSmoothingQuality = "high";
      g.drawImage(this.wash, 0, 0, w, h);
      g.globalCompositeOperation = "source-over";
      g.fillStyle = g.createPattern(this.grain, "repeat");
      g.globalAlpha = .3;
      g.fillRect(0, 0, w, h);
    }
    return canvas;
  }
  draw() {
    const {g, canvas, layout} = this, width = canvas.clientWidth, height = canvas.clientHeight;
    let {p} = this;
    if (!width || !p || !layout) return;
    const scale = this.scale = Math.min(devicePixelRatio || 1, 2), w = Math.round(width * scale), h = Math.round(height * scale);
    if (this.sized !== `${w} ${h}`) {
      this.sized = `${w} ${h}`;
      this.glass = null;
      this.view = fit(layout, width, height);
      for (const one of [canvas, this.near]) { one.width = w; one.height = h; }
      this.rooms = this.before = null;
      this.mixed = 1;
      const {one, room} = this.view, [x, y, size] = layout.pet;
      Object.assign(this.host.style, {left: `${(x - 88 * size - room[0]) * one}px`, top: `${(y - 164 * size - room[1]) * one}px`, width: `${176 * size * one}px`, height: `${196 * size * one}px`});
    }
    if (!this.rooms) { this.rooms = {back: this.paint("back", w, h), front: this.paint("front", w, h)}; const n = this.near.getContext("2d"); n.clearRect(0, 0, w, h); n.drawImage(this.rooms.front, 0, 0); this.host.style.filter = p.lit ? "" : "brightness(.74) saturate(.86)"; }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    if (this.before && this.mixed < 1) { g.drawImage(this.before.rooms.back, 0, 0); g.globalAlpha = this.mixed; }
    g.drawImage(this.rooms.back, 0, 0);
    g.globalAlpha = 1;
    if (this.before && this.mixed < 1) { const old = this.before.p, part = this.mixed; p = Object.fromEntries(Object.entries(p).map(([name, value]) => [name, Array.isArray(value) ? blend(old[name], value, part) : value])); }
    const {one, room} = this.view;
    g.setTransform(one * scale, 0, 0, one * scale, -room[0] * one * scale, -room[1] * one * scale);
    this.spring();
    this.weather(g, p);
    this.papers(g, p);
    this.record(g, p);
    this.horn(g, p);
    this.front(g, p);
    this.steam(g, p);
    this.garland(g, p);
    this.dance();
  }
  // ---- What moves ----
  /** Behind the glass: rain that falls and drops that run, or a cat whose tail thinks about it. */
  weather(g, p) {
    const {layout: {window: [x, y, r]}, time} = this, s = r / 188;
    g.save();
    g.clip(this.glass ??= new Path2D(panes(this.layout.window)));
    if (p.rain) {
      const rain = css(tone(p.window, .93, .04), .5), drop = css(tone(p.window, .95, .04), .8);
      for (let i = 0; i < 46; i++) { const fast = 520 + 260 * sway(i * 9.1), px = x + r * sway(i * 3.3 + .5) * 1.1, py = y - r + (time * fast + 900 * (sway(i * 5.7) + 1)) % (2 * r + 60) - 30; paint(g, `M${px} ${py}L${px + 1.9} ${py}L${px - 3.4} ${py + 26}L${px - 4} ${py + 26}Z`, rain); }
      for (let i = 0; i < 9; i++) { const t = (time * (.05 + .03 * (sway(i * 4.1) + 1)) + i * .37) % 1, px = x + r * .86 * sway(i * 7.7 + .5), stop = t + .03 * Math.sin(t * 40), py = y - r + 2 * r * stop; paint(g, oval(px + 2 * Math.sin(t * 30), py, 3, 4.4, 0, 8), drop); paint(g, poly([px - .8, py - 34], [px + .8, py - 34], [px + 1.6, py], [px - 1.6, py]), css(tone(p.window, .93, .04), .2)); }
    } else {
      const flick = Math.max(0, Math.sin(time * .9)) ** 6 * Math.sin(time * 9) * .7, [a, b] = [x + 76 * s, y + 95 * s];
      ink(g, curve([[a, b], [a + 9 * s, b - 2 * s], [a + (13 + 5 * flick) * s, b - 11 * s], [a + (11 + 12 * flick) * s, b - 20 * s]]), css(p.city), 5 * s, {ends: .7, light: 0, shake: 0, step: 4});
    }
    g.restore();
  }
  papers(g, p) {
    const {prints, layout: {list: [x, y, a, b, turn], backs, card}} = this, edge = css(p.ink);
    if (!prints) return;
    const sharp = prints.width / card[0];
    g.save();
    g.translate(x, y); g.rotate(turn);
    paint(g, puffy(-a + 9, -b + 12, 2 * a, 2 * b, 5, 1), css(p.shadow, .45));
    g.drawImage(prints, 0, 0, card[0] * sharp, card[1] * sharp, -a, -b, 2 * a, 2 * b);
    g.globalCompositeOperation = "multiply"; paint(g, puffy(-a, -b, 2 * a, 2 * b, 3, 0), css(p.lit ? [.95, .01, .035] : tone(p.night, .66, .05))); g.globalCompositeOperation = "source-over";
    ink(g, puffy(-a, -b, 2 * a, 2 * b, 4, 1), edge, 5);
    g.restore();
    if (!backs) return;
    const [bx, by, bw, bh] = backs;
    for (let i = 0; i < 3; i++) {
      g.save();
      g.translate(bx + i * (bw + 1) + [0, 0, 1][i], by + [3, 0, 7][i]);
      g.save(); g.translate(bw, 0); g.rotate(Math.PI / 2); g.drawImage(prints, 0, (card[1] + i * SPINE[1]) * sharp, SPINE[0] * sharp, SPINE[1] * sharp, 0, 0, bh, bw); g.restore();
      g.globalCompositeOperation = "multiply"; paint(g, puffy(0, 0, bw, bh, 3, 0), css(p.lit ? [.88, .012, .035] : tone(p.night, .6, .05))); g.globalCompositeOperation = "source-over";
      paint(g, poly([bw - 7, 0], [bw, 0], [bw, bh], [bw - 7, bh]), css(p.ink, .25));
      ink(g, puffy(0, 0, bw, bh, 5, 1), edge, 4.2);
      g.restore();
    }
  }
  record(g, p) {
    const {layout: {device: [x, y, w]}, slide: [up, open], angle} = this, edge = css(p.ink), rx = w * .315, ry = 27 * Math.abs(open), cx = x + w * .375, cy = y - 27 + up * 3 - 2.5 * this.swell;
    paint(g, oval(x + w * .375 + 3, y - 18, w * .325, 29), css(p.ink, .5));
    solid(g, oval(x + w * .375, y - 21, w * .32, 29), {fill: css(p.paperLow), line: edge, w: 4});
    solid(g, oval(cx, cy + 4, rx, ry), {fill: css(p.ink), line: edge, w: 4});
    solid(g, oval(cx, cy, rx, ry), {fill: css(tone(p.night, .22, .03)), line: edge, w: 3.4, on: (g) => {
      g.save(); g.translate(cx, cy); g.scale(1, ry / rx || .01);
      for (const r of [.9, .79, .68, .57, .46]) { g.strokeStyle = css(p.slopeLit, .5); g.lineWidth = 2; g.beginPath(); g.arc(0, 0, rx * r, 0, WHOLE); g.stroke(); }
      // The light lies still on the grooves, the label goes round.
      g.fillStyle = css(p.window, .3); for (const a of [.35, .35 + Math.PI]) { g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, rx, a, a + .34); g.fill(); }
      const wobble = [p.shell, p.paper, p.other, p.paper];
      wobble.forEach((colour, i) => { g.fillStyle = css(colour); g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, rx * .36, angle + i * WHOLE / 4, angle + (i + 1) * WHOLE / 4 + .01); g.fill(); });
      g.restore();
    }});
    solid(g, oval(cx, cy - 1, rx * .36, ry * .36), {fill: "transparent", line: edge, w: 2.6});
    paint(g, oval(cx, cy - 3, 5, 3), edge);
    // The arm goes inwards with the side.
    const part = within(this.at / this.side, 0, 1), px = x + w * .775, py = y - 30, tx = cx + rx * (.86 - .42 * part), ty = cy + ry * .2 - 4 - (up ? 24 : 0);
    solid(g, oval(px, py + 4, 20, 9), {fill: css(p.shellLow), line: edge, w: 4});
    ink(g, `M${px} ${py - 8}Q${(px + tx) / 2} ${py - 32} ${tx + 8} ${ty - 7}`, edge, 9.5, {ends: 1, light: 0, shake: .3});
    ink(g, `M${px} ${py - 8}Q${(px + tx) / 2} ${py - 32} ${tx + 8} ${ty - 7}`, css(p.trim), 3.8, {ends: 1, light: 0, shake: .3});
    solid(g, oval(px, py - 8, 9, 8), {fill: css(p.trim), line: edge, w: 3.6});
    solid(g, puffy(tx - 7, ty - 11, 22, 11, 4, 1), {fill: css(p.shell), line: edge, w: 3.4});
  }
  /** The horn has weight: a stroke of the bass throws it forward, it swings back a little too far, and a strong one sends a wave through the room. */
  spring() {
    const {push, time, past, waves} = this, gone = within(time - this.then, 0, .1);
    this.then = time;
    if (push > .63 && push > this.pushed + .25) waves.push(time);
    this.waves = waves.filter((from) => time - from < .55);
    this.pushed = push;
    for (let i = 0; i < 4; i++) { this.speed += ((push - this.swell) * 520 - this.speed * 15) * gone / 4; this.swell += this.speed * gone / 4; }
    past.unshift(this.swell);
    past.length = Math.min(past.length, 9);
  }
  horn(g, p) {
    const {layout: {horn: [x0, y0, r0], device: [x, y, w]}, past, time, waves} = this, edge = css(p.ink), lag = (i) => past[Math.min(past.length - 1, i)] ?? 0, out = lag(2), r = r0 * (1 + .1 * out), hx = x0 - r0 * .07 * out, hy = y0 - r0 * .035 * out, nx = x + w * .9, ny = y - 30;
    // The neck: points along its middle with how thick it is there.
    const k = r0 / 152, way = [[nx, ny, 17 * k], [nx + 9 * k, ny - 58 * k, 18 * k], [nx - 2 * k, ny - 124 * k, 22 * k], [nx - 46 * k, ny - 172 * k, 31 * k], [hx + r0 * .56, hy + r0 * .06, 52 * k], [hx + r0 * .3, hy, 74 * k]], left = [], right = [];
    way.forEach(([ax, ay, t], i) => {
      const [bx, by] = way[Math.min(way.length - 1, i + 1)], [cx, cy] = way[Math.max(0, i - 1)], l = Math.hypot(bx - cx, by - cy), ox = (by - cy) / l, oy = -(bx - cx) / l, s = t * (1 + .3 * lag(Math.round(i * .5)) * [0, 1, 1.3, 1, .3, 0][i]);
      left.push([ax + ox * s, ay + oy * s]); right.unshift([ax - ox * s, ay - oy * s]);
    });
    solid(g, curve(left) + curve(right).replace("M", "L") + "Z", {fill: css(p.shell), shade: css(p.shellLow), by: [-11, -9], line: edge, w: 5.6});
    dusk(g, p, curve(left) + curve(right).replace("M", "L") + "Z", this.layout);
    solid(g, puffy(nx - 27, ny - 8, 54, 22, 9, 2), {fill: css(p.trim), shade: css(p.trimLow), by: [-6, -6], line: edge, w: 4.4});
    // The bell: nine petals around the throat.
    const at = (a, far) => petal([hx, hy], a, far);
    // Its back, seen where it goes over into the neck.
    solid(g, `M${at(-1.15, r * .93)}Q${hx + r * 1.14} ${hy - r * .42} ${hx + r0 * .9} ${hy + r0 * .1}Q${hx + r * .98} ${hy + r * .52} ${at(1.12, r * .93)}Z`, {fill: css(p.shellLow), line: edge, w: 5});
    const deep = .085 + .035 * lag(4), mouth = flower([hx, hy], r, deep), tx = hx + r * .16, ty = hy + r * .03;
    solid(g, mouth, {fill: css(p.paper), line: edge, w: 6.4, on: (g) => {
      crescent(g, new Path2D(oval(hx - r * .02, hy - r * .02, r * .98, r * 1.02)), -r * .13, -r * .16, css(p.paperLow, .95));
      solid(g, oval(hx + r * .07, hy + r * .015, r * .63, r * .68, TILT), {fill: css(blend(p.paperLow, p.shell, .55))});
      solid(g, oval(hx + r * .12, hy + r * .025, r * .42, r * .46, TILT), {fill: css(p.shellLow)});
      for (let i = 0; i < PETALS; i++) { const a = (i + .1) / PETALS * WHOLE, [ax, ay] = at(a, r * .93), [bx, by] = at(a + .1, r * .36); ink(g, `M${ax} ${ay}Q${(ax + bx) / 2 + 5 * Math.sin(a)} ${(ay + by) / 2 - 5 * Math.cos(a)} ${bx + r * .1} ${by}`, css(blend(p.shellLow, p.ink, .35)), 3.4, {seed: i, ends: .2}); }
      solid(g, oval(tx, ty, r * (.22 + .05 * out), r * (.25 + .055 * out), TILT), {fill: css(p.ink), glow: css(p.shellLow, .8), lit: [-5, -5]});
    }});
    ink(g, flower([hx, hy], r * .9, deep + .015), css(p.shell), 5, {light: .3, seed: 5});
    ink(g, curve([at(3.74, r * .938), at(3.88, r * .955), at(4, r * .95)]), css([.99, .002, .01], .85), 5, {ends: .1, shake: 0});
    ink(g, curve([at(4.09, r * .94), at(4.13, r * .935)]), css([.99, .002, .01], .85), 4.5, {ends: .8, shake: 0});
    dusk(g, p, mouth, this.layout);
    for (const from of waves) for (const late of [0, .09]) {
      const t = (time - from - late) / .44, far = r0 * (1.14 + .5 * t ** .7);
      if (t > 0 && t < 1) ink(g, curve([2.62, 2.86, 3.1, 3.34, 3.58].map((a) => petal([x0, y0], a, far))), css(p.paper, .95 * (1 - t) ** 1.2), (late ? 5 : 8) * (1 - .4 * t), {ends: .08, shake: 0, light: 0});
    }
  }
  front(g, p) {
    const {layout: {words: [wx, wy, ww, wh], keys: [kx, ky, kw, kh], knob: [nx, ny, nr], size}, power, written, turn, down} = this, edge = css(p.ink);
    if (written) {
      const seen = this.sheet ??= document.createElement("canvas"), s = seen.getContext("2d"), {width, height} = written;
      seen.width = width; seen.height = height;
      s.drawImage(written, 0, 0); s.globalCompositeOperation = "source-in"; s.fillStyle = css(p.words); s.fillRect(0, 0, width, height);
      g.globalAlpha = power; g.drawImage(seen, wx - ww + 10, wy - wh + 3, 2 * ww - 20, (2 * ww - 20) / 6); g.globalAlpha = 1;
      g.save(); g.globalCompositeOperation = "screen"; paint(g, poly([wx - ww + 26, wy - wh - 3], [wx - ww + 64, wy - wh - 3], [wx - ww + 24, wy + wh + 3], [wx - ww - 6, wy + wh + 3]), css(p.window, .09)); g.restore();
    }
    solid(g, oval(nx, ny, nr), {fill: css(p.shell), shade: css(p.shellLow), by: [-8, -9], glow: css(p.shellLit), lit: [4, 5], line: edge, w: 5.2});
    solid(g, oval(nx, ny, nr * .66), {fill: css(p.shellLit, .55)});
    ink(g, `M${nx + Math.sin(turn) * 10} ${ny - Math.cos(turn) * 10}L${nx + Math.sin(turn) * (nr - 8)} ${ny - Math.cos(turn) * (nr - 8)}`, edge, 6, {ends: .8, shake: 0});
    ink(g, curve([[nx - nr * .7, ny - nr * .1], [nx - nr * .56, ny - nr * .5], [nx - nr * .2, ny - nr * .72]]), css([.99, .002, .01], .75), 4.5, {ends: .1, shake: 0});
    dusk(g, p, oval(nx, ny, nr), this.layout);
    const wide = 2 * kw / 6;
    down.forEach((low, i) => {
      const x = kx - kw + i * wide + 3, y = ky - kh + 7 * low, h = 2 * kh - 2, tone_ = i ? p.paper : p.shell, under = i ? p.paperLow : p.shellLow;
      paint(g, puffy(x, ky - kh + 8, wide - 6, h, 12, 1), css(blend(under, p.ink, .45)));
      solid(g, puffy(x, y, wide - 6, h - 6, 12, 1.5), {fill: css(low > .5 ? blend(tone_, p.dial, .35) : tone_), shade: css(under), by: [-4, -5], line: edge, w: 4.2});
      g.globalAlpha = this.off[i] ? .38 : 1;
      g.save(); g.translate(x + wide / 2 - 3, y + (h - 6) * .36); g.scale(1.06 * size, 1.06 * size); g.translate(-12, -12); g.fillStyle = g.strokeStyle = edge; g.lineWidth = 2.6; g.lineCap = g.lineJoin = "round";
      if (i === 4) g.stroke(KEYS[i]); else { g.fill(KEYS[i]); g.lineWidth = 1.6; g.stroke(KEYS[i]); }
      g.restore();
      g.fillStyle = edge; g.textAlign = "center"; write(g, this.labels[i] ?? "", x + wide / 2 - 3, y + (h - 6) * .83, 12.5 * size, wide - 12, 800);
      g.globalAlpha = 1;
      dusk(g, p, puffy(x, y, wide - 6, h - 6, 12, 1.5), this.layout);
    });
  }
  steam(g, p) {
    const {layout: {mug}, time} = this;
    if (!mug) return;
    const [x, y] = mug;
    for (const [i, off] of [0, .5].entries()) {
      const t = (time * .16 + off) % 1, a = Math.min(1, t * 4) * (1 - t) ** 1.3 * .8, high = 46 + 50 * t, from = y - 62 - 64 * t, s = (k) => 11 * Math.sin(k * 3.4 + time * .9 + i * 2.4) * (.3 + .7 * k);
      ink(g, curve(Array.from({length: 6}, (_, k) => [x - 2 + i * 9 - 5 + s(k / 5), from - high * k / 5])), css(p.paper, a), 8 - 4 * t, {ends: .1, shake: 0, light: 0});
    }
  }
  garland(g, p) {
    const {layout: {string: {hooks}, size}, names, needle, power, time, pan, view: {room}} = this, edge = css(p.ink), line = [];
    for (let x = hooks[0][0]; x <= hooks.at(-1)[0]; x += 30) line.push([x, this.cord(x)]);
    ink(g, curve(line), edge, 4.4, {ends: 1, light: 0, shake: .4, step: 10});
    if (!names) return;
    const inks = [p.two, p.one, p.glow, p.three], loose = Math.floor((sway(Math.floor(time / 7) * 3.7) * .5 + .5) * names.length), jump = time % 7 < .55 && Math.sin(time * 70) > -.2 ? .25 : 1;
    names.forEach(({text, x: own, long: below, wide: whole}, i) => {
      const x = own + pan, long = below / size, wide = whole / size;
      if (x < room[0] - whole || x > room[0] + room[2] + whole) return;
      const y = this.cord(x), near = Math.exp(-(((own - needle) / 34) ** 2)), faint = (.62 + .1 * sway(i * 7 + time * .7)) * power * (i === loose ? jump : 1), on = Math.max(near, faint), colour = blend(inks[i % 4], p.lamp, near * .6), swing = .035 * sway(time * .5 + i * 3.1);
      g.save(); g.translate(x, y); g.rotate(swing); g.scale(size, size);
      // Its light on what is behind, the thread and the tag, then the bulb.
      halo(g, 0, 15, [36 + 18 * near, 22 + 10 * near], tone(colour, .42, .13), .3 * on + .18 * near);
      ink(g, `M0 8L0 ${long}`, edge, 2.4, {ends: 1, shake: 0});
      const tag = puffy(-wide / 2, long, wide, 27, 7, 1.5);
      g.save(); g.translate(3, 5); paint(g, tag, css(p.ink, .4)); g.restore();
      solid(g, tag, {fill: css(blend(p.tag, tone(p.lamp, .93, .07), near)), line: edge, w: 3.8});
      g.fillStyle = edge; g.textAlign = "center"; write(g, text, 0, long + 18.3, 13.5, wide - 18, near > .5 ? 800 : 700);
      solid(g, oval(0, 15, 7.5, 10), {fill: css(tone(colour, .55 + .4 * on, .15)), glow: css(tone(colour, .97, .05), .7 * on), lit: [-5, -6], line: edge, w: 3.2});
      solid(g, puffy(-5, 0, 10, 8, 3, 0), {fill: css(p.woodLow), line: edge, w: 3});
      g.restore();
    });
  }
  /** The pet looks there: a point of the window. */
  watch(x, y) {
    const {view: {one, room}, layout: {pet: [px, py, size]}} = this, dx = x - (px - room[0]) * one, dy = y - (py - 64 * size - room[1]) * one, far = Math.hypot(dx, dy) || 1, reach = Math.min(1, far / 190);
    this.pet.style.setProperty("--look-x", `${(4 * reach * dx / far).toFixed(1)}px`);
    this.pet.style.setProperty("--look-y", `${(5 * reach * dy / far).toFixed(1)}px`);
  }
  /** Holds the dance on the beats, as mini.js does: `rhythm` is the time from beat to beat and the place in them. */
  dance() {
    const {pet, rhythm, push} = this, mood = rhythm ? "play" : "idle";
    if (pet.dataset.mood !== mood) pet.dataset.mood = mood;
    pet.classList.toggle("still", this.calm.matches);
    pet.style.setProperty("--beat", mood === "play" ? push.toFixed(2) : 0);
    pet.style.setProperty("--zest", (this.zest * (.75 + .6 * this.beat)).toFixed(2));
    if (!rhythm || performance.now() - (this.held ?? 0) < 900) return;
    this.held = performance.now();
    pet.style.setProperty("--tempo", `${rhythm.tempo.toFixed(4)}s`);
    const bar = 4 * rhythm.tempo * 1000, at = ((rhythm.beat % 4) + 4) % 4 * rhythm.tempo * 1000;
    for (const movement of pet.getAnimations({subtree: true})) {
      if (!movement.animationName?.startsWith("dance-")) continue;
      const off = (((movement.currentTime || 0) - at) % bar + bar) % bar;
      if (Math.min(off, bar - off) > 25) movement.currentTime = at + bar;
    }
  }
  end() { this.stage.remove(); }
}

/** What one touches: the string of lights in place of a scale, a card that lies askew, and a pet that looks at the pointer. */
export class Hands extends Plain {
  constructor(view) {
    super(view);
    this.heard = new Map();          // song: how much of it was listened to, and its beats
    this.watch = ({clientX, clientY}) => this.scene?.view && this.scene.watch(clientX, clientY);
    addEventListener("pointermove", this.watch);
  }
  end() { removeEventListener("pointermove", this.watch); $("radio-list").style.transform = ""; }
  fit() {
    const {words: [wx, wy, ww, wh], knob: [nx, ny, nr], keys, string, size} = this.layout, {one, room} = this.view.room, wide = ww - 10, high = wide / 6;
    Object.assign($("radio-glass").style, {left: 0, top: `${(string.hooks[1][1] - 12 - room[1]) * one}px`, width: "100%", height: `${160 * size * one}px`});
    this.put($("radio-words"), [wx, wy - wh + 3 + high, wide, high]);
    this.put($("radio-knob"), [nx, ny, nr, nr]);
    this.put($("radio-keys"), keys);
    this.songs();
    this.scale();
  }
  songs() {
    const {list: [x, y, a, b, turn], card: [wide, , rows], backs} = this.layout, k = 2 * a / wide, down = (HEAD + rows * ROW / 2) * k - b;
    this.put($("radio-list"), [x - down * Math.sin(turn), y + down * Math.cos(turn), a - 6, rows * ROW * k / 2]).style.transform = `rotate(${turn}rad)`;
    if (backs) this.put($("radio-stack"), [backs[0] + 1.5 * (backs[2] + 1), backs[1] + backs[3] / 2, 1.5 * (backs[2] + 1), backs[3] / 2 + 7]);
  }
  spine(i) { const {backs} = this.layout; return backs && [backs[0] + i * (backs[2] + 1) + backs[2] / 2, backs[1] + backs[3] / 2, backs[2] / 2, backs[3] / 2]; }
  /** The stations hang where the scene has room for them; how far apart their speeds are does not matter. */
  scale() {
    const {scene, layout} = this, ready = scene?.layout === layout;
    this.hung = ready ? scene.hang(this.stations.map((station) => this.view.name(station))) : null;
    this.names = ready ? this.named() : [];
    $("radio-scale").style.width = "100%";
    $("radio-scale").replaceChildren(...this.names);
    this.moved = null;
  }
  get long() { return Boolean(this.scene?.pan); }
  /** From one station to the next the light goes evenly. */
  at(bpm) {
    const {hung, stations, view: {room: {one}}} = this;
    if (!hung) return 0;
    const i = Math.max(0, stations.findLastIndex((station) => station.bpm <= bpm)), next = stations[i + 1];
    return one * (hung[i].x + (next ? within((bpm - stations[i].bpm) / (next.bpm - stations[i].bpm || 1), 0, 1) * (hung[i + 1].x - hung[i].x) : 0));
  }
  from(pixels) {
    const {hung, stations, view: {room: {one}}} = this, x = pixels / one;
    if (!hung) return this.view.bpm;
    const i = Math.max(0, hung.findLastIndex((one) => one.x <= x)), next = hung[i + 1];
    return stations[i].bpm + (next ? within((x - hung[i].x) / (next.x - hung[i].x), 0, 1) * (stations[i + 1].bpm - stations[i].bpm) : 0);
  }
  hit(x) { const {one, room} = this.view.room; return this.from(x + (room[0] - (this.scene?.pan ?? 0)) * one); }
  point(bpm) { if (this.scene) Object.assign(this.scene, {needle: this.at(bpm) / this.view.room.one, turn: (bpm - 105) * this.degrees * Math.PI / 180}); }
  show() {
    const {scene} = this, keys = [...$("radio-keys").children];
    if (scene) Object.assign(scene, {labels: keys.map((key) => key.textContent.trim()), off: keys.map((key) => key.disabled)});
  }
  move(scene, {sounding}) {
    const {radio} = this.view, song = radio.current?.id, {position, frontier} = radio.position, sound = Math.round(48000 * frontier), known = this.heard.get(song);
    // The pet dances to the beats. A song still being made is listened to again when there is much more of it.
    if (sounding && song && !this.listening && sound >= 12 * 48000 && sound > 1.6 * (known?.sound ?? 0)) {
      this.listening = true;
      this.heard.set(song, {...known, sound});
      rhythmOf(song, sound).then((beats) => { if (beats.all.length > 8) this.heard.set(song, {sound, beats}); }, (error) => console.warn("No beats were found", error)).finally(() => { this.listening = false; });
    }
    scene.rhythm = sounding && !this.view.calm ? known?.beats ? beatAt(known.beats, position) : {tempo: 60 / radio.station.bpm, beat: position * radio.station.bpm / 60} : null;
    if (scene.rhythm?.tempo < .34) scene.rhythm = {tempo: scene.rhythm.tempo * 2, beat: scene.rhythm.beat / 2};
    // The buttons go along with the tags.
    if (!this.hung || this.moved === scene.pan || !scene.view) return;
    this.moved = scene.pan;
    const top = parseFloat($("radio-glass").style.top);
    this.names.forEach((name, i) => { const box = scene.tag(i); name.hidden = !box; if (box) { this.put(name, box); name.style.top = `${parseFloat(name.style.top) - top}px`; } });
  }
}
