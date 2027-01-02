// The three pictures of the effects panel, as they move with the sound: the curve of the equalizer over the
// spectrum, the level against the threshold of the compressor, and the sound of the room dying away.
import {CUT, RANGES, filters, setFilters, sounds, within} from "/effects.js";
import {impulse} from "/rooms.js";

const LINE = "#262626", DIM = "#8e8e8e", TEXT = "#f6f6f6", SIGNAL = "47 91 255";
const FONT = '10px "Avenir Next","Segoe UI",sans-serif';
const db = (power) => 10 * Math.log10(power + 1e-20);

/** A canvas as large as it is shown, in whole pixels of the screen; `draw` uses the pixels of the page. */
class Picture {
  constructor(canvas) { this.canvas = canvas; this.page = canvas.getContext("2d"); }
  /** Whether the size is another one. */
  fit() {
    const {canvas} = this, width = canvas.clientWidth, height = canvas.clientHeight, fine = Math.min(3, devicePixelRatio || 1);
    if (width === this.width && height === this.height && fine === this.fine) return false;
    Object.assign(this, {width, height, fine}); canvas.width = Math.round(width * fine); canvas.height = Math.round(height * fine);
    return true;
  }
  clear() { const {page, fine} = this; page.setTransform(fine, 0, 0, fine, 0, 0); page.clearRect(0, 0, this.width, this.height); page.font = FONT; page.textBaseline = "middle"; }
  /** A line through points, `y` of each column; with `floor`, all between it and there. */
  trace(y, step, floor) {
    const {page} = this;
    page.beginPath(); page.moveTo(0, y[0]);
    for (let i = 1; i < y.length; i++) page.lineTo(i * step, y[i]);
    if (floor !== undefined) { page.lineTo((y.length - 1) * step, floor); page.lineTo(0, floor); page.closePath(); }
  }
}

// ---- The equalizer ----
const [LEAST, MOST] = RANGES.f, LOUDEST = RANGES.g[1], SEEN = 15;      // a little more than can be set is seen
const STEP = 2;                                                       // pixels between two points of a line
const SCALE = 15;                                                     // pixels below a picture, for the numbers of its scale
const TICKS = {20: "20", 50: "50", 100: "100", 200: "200", 500: "500", 1000: "1k", 2000: "2k", 5000: "5k", 10000: "10k", 20000: "20k"};
// A twelfth of an octave is one point of the spectrum. Music has less the higher it is; it is drawn level.
const WIDE = 2 ** (1 / 24), TILT = 1.5, TOP = -12, BOTTOM = -66, FALL = 32;

export class EqGraph extends Picture {
  constructor(canvas) { super(canvas); this.grid = document.createElement("canvas"); }
  x(f) { return Math.log(f / LEAST) / Math.log(MOST / LEAST) * this.width; }
  f(x) { return LEAST * (MOST / LEAST) ** (x / this.width); }
  get floor() { return this.height - SCALE; }
  y(g) { return this.floor * (0.5 - g / (2 * SEEN)); }
  g(y) { return (0.5 - y / this.floor) * 2 * SEEN; }
  /** How loud the band itself is at its own place: where its point is. */
  static level = (one, i) => i === CUT ? 20 * Math.log10(one.q) : one.g;

  fit() {
    if (!super.fit()) return false;
    const {width, height, floor, fine, grid} = this, page = grid.getContext("2d");
    this.at = Float32Array.from({length: Math.ceil(width / STEP) + 1}, (_, i) => Math.min(MOST, this.f(i * STEP)));
    this.shown = new Float32Array(this.at.length).fill(BOTTOM);
    grid.width = this.canvas.width; grid.height = this.canvas.height;
    page.scale(fine, fine); page.font = FONT; page.textBaseline = "middle"; page.lineWidth = 1;
    const line = (x0, y0, x1, y1, colour) => { page.strokeStyle = colour; page.beginPath(); page.moveTo(x0, y0); page.lineTo(x1, y1); page.stroke(); }, sharp = (value) => Math.round(value) + 0.5;
    for (let decade = 10; decade < MOST; decade *= 10) for (let n = 2; n <= 10; n++) { const f = decade * n; if (f < MOST) line(sharp(this.x(f)), 0, sharp(this.x(f)), floor, TICKS[f] ? LINE : "#181818"); }
    for (const g of [-12, -6, 0, 6, 12]) line(0, sharp(this.y(g)), width, sharp(this.y(g)), g ? "#1e1e1e" : "#3d3d3d");
    line(0, sharp(floor), width, sharp(floor), "#3d3d3d");
    page.fillStyle = DIM;
    const narrow = width < 420;
    for (const [f, text] of Object.entries(TICKS)) {
      if (narrow && ["50", "200", "2k", "5k", "20k"].includes(text)) continue;
      const x = this.x(Number(f)); page.textAlign = f === "20" ? "left" : f === "20000" ? "right" : "center";
      page.fillText(text, f === "20" ? 5 : f === "20000" ? width - 5 : x, height - 7);
    }
    page.textAlign = "right";
    for (const g of [-12, -6, 6, 12]) page.fillText(`${g > 0 ? "+" : "−"}${Math.abs(g)}`, width - 5, this.y(g));
    return true;
  }

  /** The curve of a setting, out of the same filters as the sound goes through, at the same sample rate. */
  curve(bands, chosen, rate) {
    if (this.rate !== rate) { this.rate = rate; this.look = new OfflineAudioContext(1, 1, rate); this.nodes = null; }
    const slope = bands[CUT].on ? bands[CUT].slope : 0;
    if (!this.nodes || this.slope !== slope) { this.nodes = filters(this.look, slope); this.slope = slope; }
    const {nodes} = this, at = this.at.map((f) => Math.min(f, rate / 2)), size = at.length, gain = new Float32Array(size), turn = new Float32Array(size), {all, own} = this.lines = {all: new Float32Array(size), own: new Float32Array(size)};
    setFilters(nodes, bands, (param, value) => { param.value = value; });
    nodes.forEach((node, n) => {
      node.getFrequencyResponse(at, gain, turn);
      const mine = chosen === CUT ? n < slope : n === slope + chosen - 1;
      for (let i = 0; i < size; i++) { const value = 20 * Math.log10(Math.max(gain[i], 1e-6)); all[i] += value; if (mine) own[i] += value; }
    });
    this.heard = bands.some(sounds);
  }

  /** What is playing, out of the numbers of an analyser. `seconds` since the last time. Says whether there is anything to be seen. */
  hear(meter, seconds) {
    const {at, shown} = this;
    let there = false, sums = null, width = 1;
    if (meter) {
      const bins = this.bins?.length === meter.frequencyBinCount ? this.bins : this.bins = new Float32Array(meter.frequencyBinCount);
      meter.getFloatFrequencyData(bins);
      width = meter.context.sampleRate / meter.fftSize;
      sums = this.sums?.length === bins.length + 1 ? this.sums : this.sums = new Float64Array(bins.length + 1);
      for (let i = 0; i < bins.length; i++) sums[i + 1] = sums[i] + (bins[i] > -140 ? 10 ** (bins[i] / 10) : 0);
    }
    const until = (f) => { const place = Math.min(f / width + 0.5, sums.length - 1), i = Math.floor(place); return sums[i] + (sums[Math.min(i + 1, sums.length - 1)] - sums[i]) * (place - i); };
    for (let i = 0; i < at.length; i++) {
      const f = at[i], now = sums ? db(until(f * WIDE) - until(f / WIDE)) + TILT * Math.log2(f / 1000) : -200, was = shown[i];
      shown[i] = Math.max(BOTTOM, now > was ? was + (now - was) * Math.min(1, seconds * 30) : Math.max(now, was - FALL * seconds));
      if (shown[i] > BOTTOM) there = true;
    }
    return there;
  }

  draw(on) {
    const {page, width, height, floor, shown, lines} = this;
    this.clear();
    page.drawImage(this.grid, 0, 0, width, height);
    const loud = Float32Array.from(shown, (value) => floor * (1 - (value - BOTTOM) / (TOP - BOTTOM)));
    page.save(); page.beginPath(); page.rect(0, 0, width, floor); page.clip();
    this.trace(loud, STEP, floor);
    const grey = page.createLinearGradient(0, 0, 0, floor);
    grey.addColorStop(0, "rgb(255 255 255 / .34)"); grey.addColorStop(1, "rgb(255 255 255 / .07)");
    page.fillStyle = grey; page.fill();
    const faint = on ? 1 : 0.35, y = (values) => Float32Array.from(values, (g) => within(this.y(g), [-9, height + 9])), all = y(lines.all), middle = this.y(0);
    this.trace(y(lines.own), STEP, middle); page.fillStyle = `rgb(${SIGNAL} / ${0.38 * faint})`; page.fill();
    page.globalAlpha = faint; page.lineWidth = 2; page.lineJoin = "round"; page.strokeStyle = TEXT; this.trace(all, STEP); page.stroke(); page.restore();
  }
}

/** How wide a bell of this Q is, in octaves between the places where it has half its decibels, and the other way round. */
export const octaves = (q) => 2 * Math.asinh(1 / (2 * q)) / Math.LN2;
export const qOf = (wide) => 1 / (2 * Math.sinh(Math.LN2 / 2 * wide));

// ---- The compressor ----
const PAST = 4, EVERY = 0.01, [QUIET] = RANGES.threshold, FIGURES = 28, METER = 20, TAKEN = 24;      // seconds to be seen, seconds of one value, decibels, pixels for the numbers and for the meter, decibels
export class LevelGraph extends Picture {
  constructor(canvas) { super(canvas); this.level = new Float32Array(PAST / EVERY + 2).fill(-200); this.taken = new Float32Array(this.level.length); this.count = 0; this.now = 0; }
  y(value) { return 4 + (this.height - 8) * within(value / QUIET, [0, 1]); }
  /** The highest samples since the last time, and what was taken from them. */
  hear(meter, taken, seconds) {
    if (meter) {
      const wave = this.wave?.length === meter.fftSize ? this.wave : this.wave = new Float32Array(meter.fftSize), piece = Math.round(EVERY * meter.context.sampleRate);
      meter.getFloatTimeDomainData(wave);
      this.left = Math.min((this.left ?? 0) + seconds, 0.12);
      const count = Math.floor(this.left / EVERY);
      this.left -= count * EVERY;
      for (let n = count; n > 0; n--) { let high = 0; for (let i = wave.length - n * piece, end = i + piece; i < end; i++) high = Math.max(high, Math.abs(wave[i])); this.add(20 * Math.log10(high + 1e-10), taken); }
    } else { this.add(-200, 0); this.left = 0; }
    this.now = taken > this.now ? taken : Math.max(taken, this.now - 30 * seconds);
  }
  add(level, taken) { const {count} = this; this.level[count % this.level.length] = level; this.taken[count % this.level.length] = taken; this.count++; if (level > QUIET || taken > 0.05) this.last = this.count; }
  /** Whether anything of what is seen moves. */
  get moving() { return this.count - (this.last ?? -1e9) < this.level.length + 30; }
  draw({on, threshold}) {
    const {page, width, height, level, taken, count} = this, size = level.length, wide = width - METER, step = wide / (size - 2), line = this.y(threshold);
    this.clear();
    page.lineWidth = 1;
    for (const value of [-12, -24, -36]) { page.strokeStyle = "#1e1e1e"; page.beginPath(); page.moveTo(FIGURES, Math.round(this.y(value)) + 0.5); page.lineTo(wide, Math.round(this.y(value)) + 0.5); page.stroke(); page.fillStyle = "#5c5c5c"; page.textAlign = "left"; page.fillText(`−${-value}`, 5, this.y(value)); }
    const past = (row, read) => Float32Array.from({length: size - 1}, (_, i) => read(row[(count + i + 1) % size])), shift = (this.left ?? 0) / EVERY * step;
    page.save(); page.beginPath(); page.rect(FIGURES, 0, wide - FIGURES, height); page.clip(); page.translate(-shift, 0);
    const loud = past(level, (value) => value <= QUIET ? height + 2 : this.y(value)), gone = past(taken, (value) => this.y(-value));
    this.trace(loud, step, height + 2); page.fillStyle = "rgb(255 255 255 / .2)"; page.fill();
    page.save(); page.beginPath(); page.rect(0, 0, width + 9, line); page.clip(); page.fillStyle = on ? "rgb(255 255 255 / .42)" : "rgb(255 255 255 / .1)"; this.trace(loud, step, height + 2); page.fill(); page.restore();
    if (on) { this.trace(gone, step, this.y(0)); page.fillStyle = `rgb(${SIGNAL} / .85)`; page.fill(); }
    page.restore();
    page.strokeStyle = on ? TEXT : DIM; page.setLineDash([4, 3]); page.beginPath(); page.moveTo(FIGURES, line); page.lineTo(wide, line); page.stroke(); page.setLineDash([]);
    // What is taken now, downwards.
    page.fillStyle = "#1e1e1e"; page.beginPath(); page.roundRect(width - 12, 4, 8, height - 8, 4); page.fill();
    if (on && this.now > 0.05) { page.save(); page.clip(); page.fillStyle = `rgb(${SIGNAL})`; page.fillRect(width - 12, 4, 8, (height - 8) * Math.min(1, this.now / TAKEN)); page.restore(); }
  }
}

// ---- The reverb ----
// Seconds and decibels to be seen; the first second has the most room. A room is some 30 dB below its sound in
// each moment, so that it ends here about when it has fallen by 60.
const LAST = 7, DEEP = -90, BAR = 3;
export class RoomGraph extends Picture {
  x(seconds) { return Math.sqrt(seconds / LAST) * this.width; }
  draw({on, kind, decay, pre, mix}) {
    const {page, width, height} = this, rate = 48000, sides = impulse(kind, decay, rate), floor = height - SCALE, high = (value) => floor * within(1 - value / DEEP, [0, 1]), faint = on ? 1 : 0.35;
    this.clear();
    page.textAlign = "center"; page.lineWidth = 1;
    for (const seconds of [0.1, 0.5, 1, 2, 4]) { const x = Math.round(this.x(seconds)) + 0.5; page.strokeStyle = LINE; page.beginPath(); page.moveTo(x, 0); page.lineTo(x, floor); page.stroke(); page.fillStyle = DIM; page.fillText(`${seconds}${seconds === 4 ? " s" : ""}`, x, height - 7); }
    const part = mix * Math.PI / 2, wet = db(Math.sin(part) ** 2), dry = db(Math.cos(part) ** 2), first = pre / 1000;
    page.fillStyle = `rgb(${SIGNAL} / ${0.9 * faint})`;
    for (let x = Math.ceil(this.x(first) / BAR) * BAR; x < width; x += BAR) {
      // What comes back in the time of this bar, for each hundredth of a second.
      const time = (place) => Math.round(((place / width) ** 2 * LAST - first) * rate), from = Math.max(0, time(x)), to = Math.min(time(x + BAR), sides[0].length);
      if (to <= from) continue;
      let sum = 0; const jump = Math.max(1, Math.floor((to - from) / 400));
      for (const data of sides) for (let i = from; i < to; i += jump) sum += data[i] * data[i];
      const tall = high(db(sum * jump / 2 / (to - from) * rate / 100) + wet);
      if (tall > 0.5) page.fillRect(x, floor - tall, BAR - 1, tall);
    }
    page.fillStyle = TEXT; page.globalAlpha = faint; page.fillRect(0, floor - high(dry), BAR - 1, high(dry)); page.globalAlpha = 1;
    page.strokeStyle = "#3d3d3d"; page.beginPath(); page.moveTo(0, floor + 0.5); page.lineTo(width, floor + 0.5); page.stroke();
  }
}
