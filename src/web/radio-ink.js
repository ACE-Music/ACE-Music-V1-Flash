// A pen and a few pots of paint for a canvas: shapes are paths as in SVG, their outline is a line that
// presses where the shadow is and nearly lets go where the light falls, and every form has one
// shadow and one light of its own. The pets of pets.js are drawn by the same rules.

// ---- Colours: lightness, and two axes of hue (OKLab), so that a colour can be made darker and stay itself ----
export const lab = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
};
export const css = ([L, a, b], alpha = 1) => {
  const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
  const out = [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s]
    .map((v) => Math.round(255 * Math.min(1, Math.max(0, v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055))));
  return alpha === 1 ? `rgb(${out.join(" ")})` : `rgb(${out.join(" ")} / ${alpha})`;
};
export const blend = (one, two, part) => one.map((value, i) => value + (two[i] - value) * part);
export const strength = ([, a, b]) => Math.hypot(a, b);
/** The same hue in another lightness, as strong as that allows but no stronger than `most`. */
export const tone = (colour, L, most = .2) => { const now = strength(colour), by = now ? Math.min(most, now / Math.max(colour[0], .08) * L) / now : 0; return [L, colour[1] * by, colour[2] * by]; };

/** From one colour to another the way a painter goes: around the wheel, not through the grey in its middle; in a sky never through green. */
export const turn = (one, two, part, sky = false) => {
  const [a, b] = [one, two].map((c) => Math.atan2(c[2], c[1]));
  let way = strength(one) < .012 ? 0 : ((b - a) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
  if (sky && way < 0 && a + 2 * Math.PI * (a < 2.5) > 2.5 && a + 2 * Math.PI * (a < 2.5) + way < 2.1) way += 2 * Math.PI;
  const angle = b - way * (1 - part), far = strength(one) + (strength(two) - strength(one)) * part;
  return [one[0] + (two[0] - one[0]) * part, far * Math.cos(angle), far * Math.sin(angle)];
};

// ---- Shapes ----
const n1 = (value) => Math.round(value * 10) / 10;
/** A smooth line through points, open or closed. `tight` is 1/6 for a round one, less for a tense one. */
export function curve(points, closed = false, tight = 1 / 6) {
  const at = (i) => closed ? points[(i + points.length) % points.length] : points[Math.min(points.length - 1, Math.max(0, i))], n = points.length - (closed ? 0 : 1);
  let d = `M${n1(points[0][0])} ${n1(points[0][1])}`;
  for (let i = 0; i < n; i++) { const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; d += `C${n1(b[0] + (c[0] - a[0]) * tight)} ${n1(b[1] + (c[1] - a[1]) * tight)} ${n1(c[0] - (e[0] - b[0]) * tight)} ${n1(c[1] - (e[1] - b[1]) * tight)} ${n1(c[0])} ${n1(c[1])}`; }
  return d + (closed ? "Z" : "");
}
export const oval = (x, y, rx, ry = rx, turn = 0, n = 12) => curve(Array.from({length: n}, (_, i) => { const a = i / n * 2 * Math.PI, u = rx * Math.cos(a), v = ry * Math.sin(a); return [x + u * Math.cos(turn) - v * Math.sin(turn), y + u * Math.sin(turn) + v * Math.cos(turn)]; }), true, .1755);
export const poly = (...points) => `M${points.map(([x, y]) => `${n1(x)} ${n1(y)}`).join("L")}Z`;
/** A box that was drawn by somebody: its sides swell, its corners are soft. */
export function puffy(x, y, w, h, r, swell = 4) {
  const s = swell;
  return `M${x + r} ${y}Q${x + w / 2} ${y - s} ${x + w - r} ${y}Q${x + w} ${y} ${x + w} ${y + r}Q${x + w + s} ${y + h / 2} ${x + w} ${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}Q${x + w / 2} ${y + h + s} ${x + r} ${y + h}Q${x} ${y + h} ${x} ${y + h - r}Q${x - s} ${y + h / 2} ${x} ${y + r}Q${x} ${y} ${x + r} ${y}Z`;
}

/** The points of a path, a few pixels apart. Knows M L H V C Q Z, large letters and small ones. */
export function trace(d, step = 6) {
  const signs = d.match(/[a-z]|-?(?:\d*\.)?\d+/gi), lines = [];
  let i = 0, now = "", x = 0, y = 0, line = null;
  const next = () => Number(signs[i++]), put = (px, py) => line.points.push([px, py]);
  while (i < signs.length) {
    if (/[a-z]/i.test(signs[i])) now = signs[i++];
    const small = now === now.toLowerCase(), ox = small ? x : 0, oy = small ? y : 0, from = [x, y];
    switch (now.toUpperCase()) {
      case "M": x = ox + next(); y = oy + next(); lines.push(line = {points: [[x, y]], closed: false}); now = small ? "l" : "L"; break;
      case "Z": line.closed = true; { const [a, b] = line.points[0], far = Math.hypot(a - x, b - y), n = Math.ceil(far / step); for (let k = 1; k <= n; k++) put(x + (a - x) * k / n, y + (b - y) * k / n); [x, y] = [a, b]; } break;
      case "L": case "H": case "V": {
        const kind = now.toUpperCase(); if (kind !== "V") x = ox + next(); if (kind !== "H") y = oy + next();
        const n = Math.max(1, Math.ceil(Math.hypot(x - from[0], y - from[1]) / step)); for (let k = 1; k <= n; k++) put(from[0] + (x - from[0]) * k / n, from[1] + (y - from[1]) * k / n); break;
      }
      default: {
        let c = [ox + next(), oy + next(), ox + next(), oy + next()];
        if (now.toUpperCase() === "C") c.push(ox + next(), oy + next()); else c = [from[0] + (c[0] - from[0]) * 2 / 3, from[1] + (c[1] - from[1]) * 2 / 3, c[2] + (c[0] - c[2]) * 2 / 3, c[3] + (c[1] - c[3]) * 2 / 3, c[2], c[3]];
        [x, y] = c.slice(4);
        const n = Math.max(2, Math.ceil((Math.hypot(c[0] - from[0], c[1] - from[1]) + Math.hypot(c[2] - c[0], c[3] - c[1]) + Math.hypot(x - c[2], y - c[3])) / step));
        for (let k = 1; k <= n; k++) { const t = k / n, u = 1 - t, a = u * u * u, b = 3 * u * u * t, e = 3 * u * t * t, f = t * t * t; put(a * from[0] + b * c[0] + e * c[2] + f * x, a * from[1] + b * c[1] + e * c[3] + f * y); }
      }
    }
  }
  return lines;
}
const hash = (n) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
/** Smooth noise along a line, from -1 to 1. */
export const sway = (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return (hash(i) + (hash(i + 1) - hash(i)) * u) * 2 - 1; };
export const dice = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Draws a path with the pen. `w` is the width of the line where it presses; `light` how far it lets go on
    the side of the light; a line with ends begins and leaves thin. */
export function ink(g, d, colour, w = 4, {light = .72, shake = .9, ends = .25, step = 6, seed = 1} = {}) {
  g.strokeStyle = colour;
  g.lineCap = g.lineJoin = "round";
  for (const {points, closed} of trace(d, step)) {
    const n = points.length;
    if (n < 2) continue;
    let area = 0, far = 0;
    if (closed) for (let i = 1; i < n; i++) area += points[i - 1][0] * points[i][1] - points[i][0] * points[i - 1][1];
    const way = area < 0 ? -1 : 1, along = [0];
    for (let i = 1; i < n; i++) along.push(far += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    const own = seed + points[0][0] * .13 + points[0][1] * .07, begin = [], hand = shake * Math.min(1, far / 260);   // a small thing is drawn from the wrist, without a tremble
    const at = (i) => { const k = closed && i === n - 1 ? 0 : i, [x, y] = points[k], s = along[k]; return [x + hand * sway(s / 46 + own), y + hand * sway(s / 53 + own + 40)]; };
    const press = (t, s) => w * (1 - light * .33) * (1 + .16 * sway(s / 31 + own + 9)) * (ends + (1 - ends) * Math.min(1, Math.sin(Math.PI * t) ** .6 * 1.25));
    if (!closed) {
      // A line with two ends is one shape, so that it may be translucent.
      const over = [], under = [];
      g.fillStyle = colour;
      g.beginPath();
      for (let i = 0; i < n; i++) {
        const [x, y] = at(i), [ax, ay] = points[Math.max(0, i - 1)], [bx, by] = points[Math.min(n - 1, i + 1)], long = Math.hypot(bx - ax, by - ay) || 1, half = Math.max(.5, press(along[i] / (far || 1), along[i])) / 2, ox = (by - ay) / long * half, oy = -(bx - ax) / long * half;
        over.push([x + ox, y + oy]); under.push([x - ox, y - oy]);
        if (i === 0 || i === n - 1) { begin.push([x, y, half]); }
      }
      const [[x0, y0, r0], [x1, y1, r1]] = begin, first = Math.atan2(over[0][1] - y0, over[0][0] - x0), last = Math.atan2(under[n - 1][1] - y1, under[n - 1][0] - x1);
      for (const [x, y] of over) g.lineTo(x, y);
      g.arc(x1, y1, r1, last + Math.PI, last);
      for (const [x, y] of under.reverse()) g.lineTo(x, y);
      g.arc(x0, y0, r0, first + Math.PI, first);
      g.fill();
      continue;
    }
    let last = at(0), width = -1;
    for (let i = 1; i < n; i++) {
      const to = at(i), [ax, ay] = points[i - 1], [bx, by] = points[i], long = Math.hypot(bx - ax, by - ay) || 1;
      // How much this piece of the edge looks away from the light, which comes from above on the left.
      const away = way * ((by - ay) * .55 - (bx - ax) * .83) / long;
      const now = Math.max(.5, Math.round(w * (1 - light * (.5 - .5 * away)) * (1 + .16 * Math.min(1, far / 160) * sway(along[i] / 31 + own + 9)) * 5) / 5);
      if (now !== width) { if (width > 0) g.stroke(); g.beginPath(); g.moveTo(...last); g.lineWidth = width = now; }
      g.lineTo(...to);
      last = to;
    }
    g.stroke();
  }
}
/** The part of a shape that its copy, moved by this much, leaves open: the shadow on the far side of a round thing. */
export function crescent(g, shape, dx, dy, colour) {
  const rest = new Path2D();
  rest.rect(-4000, -4000, 9000, 9000);
  rest.addPath(shape, new DOMMatrix([1, 0, 0, 1, dx, dy]));
  g.fillStyle = colour;
  g.fill(rest, "evenodd");
}
/** A thing: its colour, the shadow on the side away from the light, the light on the other, what is `on` it, its line. */
export function solid(g, d, {fill, shade, by = [-9, -11], glow, lit = [5, 6], line, w = 4, on, ...pen}) {
  const shape = new Path2D(d);
  g.fillStyle = fill;
  g.fill(shape);
  if (shade || glow || on) {
    g.save();
    g.clip(shape);
    if (shade) crescent(g, shape, ...by, shade);
    if (glow) crescent(g, shape, ...lit, glow);
    on?.(g);
    g.restore();
  }
  if (line) ink(g, d, line, w, pen);
}
/** A few short strokes side by side, where somebody darkened a corner with the pen. */
export function hatch(g, x, y, n, [dx, dy], [lx, ly], colour, w = 2) {
  for (let i = 0; i < n; i++) { const s = 1 - Math.abs(i / (n - 1 || 1) - .4) * .7; ink(g, `M${x + dx * i} ${y + dy * i}l${lx * s} ${ly * s}`, colour, w, {seed: i * 3.7, shake: .5}); }
}
/** Paint that did not dry evenly: a few large soft spots, to be drawn very large. */
export function wash(wide = 44, high = 28, seed = 3) {
  const canvas = Object.assign(document.createElement("canvas"), {width: wide, height: high}), g = canvas.getContext("2d"), image = g.createImageData(wide, high), roll = dice(seed);
  for (let i = 0; i < image.data.length; i += 4) { const v = roll(); image.data[i] = image.data[i + 1] = image.data[i + 2] = v > .5 ? 255 : 0; image.data[i + 3] = Math.abs(v - .5) * 255; }
  g.putImageData(image, 0, 0);
  return canvas;
}
/** Paper: a tile of fine grain, laid over everything as thin black and white. */
export function grain(size = 220, seed = 7) {
  const canvas = Object.assign(document.createElement("canvas"), {width: size, height: size}), g = canvas.getContext("2d"), image = g.createImageData(size, size), roll = dice(seed);
  for (let i = 0; i < image.data.length; i += 4) { const v = roll() + roll() - 1; image.data[i] = image.data[i + 1] = image.data[i + 2] = v > 0 ? 255 : 0; image.data[i + 3] = Math.abs(v) * 30; }
  g.putImageData(image, 0, 0);
  return canvas;
}
