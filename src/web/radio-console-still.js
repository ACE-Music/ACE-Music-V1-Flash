// The mixing desk where there is no WebGL: the same pictures of the lamps, mixed by the processor each time the
// light changes, as in radio-still.js, and what moves laid over them. radio-console.js is what others see.
import {DOTS, fit} from "/radio-scene.js";
import {Still as Cassette} from "/radio-still.js";
import {CAP, LIGHTS, METERS, NAMES, Scene, SHADE, TRAVEL, film, seen} from "/radio-console.js";

const WHOLE = Math.PI * 2, LAMPS = ["window", "neon", "lamp", "set", "city"];
const colour = (rgb, by = 1) => `rgb(${rgb.map((value) => Math.round(film(value * by) * 255)).join(" ")})`;
const sheetOf = (wide, high) => Object.assign(document.createElement("canvas"), {width: wide, height: high});

export class Still extends Cassette {
  constructor(canvas) {
    super(canvas);
    Object.assign(this, Scene.begin());
  }
  hear(...heard) { Scene.prototype.hear.apply(this, heard); }
  get inks() { return Object.getOwnPropertyDescriptor(Scene.prototype, "inks").get.call(this); }
  picture(name, source) { this.prints = source; this.sheets = null; }
  wind() { /* there is no tape to be seen */ }
  dress(mood, look) {
    this.goal = this.mood = mood;
    const {images, layout: {sheet, far}} = this, wide = images.window.width >> 1, high = images.window.height >> 1, read = (draw, w = wide, h = high) => { const g = sheetOf(w, h).getContext("2d", {willReadFrequently: true}); draw(g); return g.getImageData(0, 0, w, h).data; };
    // Behind the glass the same room as elsewhere, a little simpler.
    const edge = read((g) => g.drawImage(images.edge, 0, 0, wide, high)), {behind} = images, per = sheet[2] / wide, rows = behind.height / 4, room = [0, 1, 2, 3].map((i) => read((g) => g.drawImage(behind, sheet[0] + far + 420, i * rows + Math.max(0, sheet[1] + 205), sheet[2], rows, 0, Math.max(0, -sheet[1] - 205) / per, wide, rows / per)));
    const {K, light} = Scene.far(mood, look), glow = K.map((k) => Float32Array.from({length: 256}, (_, i) => { const y = (i / 255) ** 2; return y * k / (1.004 - y); }));
    this.base = this.mix(LAMPS.map((name) => (g) => g.drawImage(images[name], 0, 0, wide, high)), wide, high, (at, c) => { const open = 1 - edge[at * 4] / 255; return open < .01 ? 0 : open * room.reduce((sum, one, i) => sum + glow[i][one[at * 4 + c]] * light[i][c], 0); });
    this.keys = this.strip(images.keys);
    // The caps with their outlines, and their shadows as black that is more or less dense.
    this.caps = this.strip(images.caps, 6);
    const {width, height} = this.caps, caps = this.caps.getContext("2d"), cap = caps.getImageData(0, 0, width, height), cover = read((g) => g.drawImage(images.caps, 0, 5 * height, width, height, 0, 0, width, height), width, height);
    for (let i = 3; i < cap.data.length; i += 4) cap.data[i] = cover[i - 2];
    caps.putImageData(cap, 0, 0);
    const {width: w, height: h} = images.shade, dark = this.shade = sheetOf(w, h / 2), shadow = new ImageData(w, h / 2), left = read((g) => g.drawImage(images.shade, 0, 0), w, h / 2);
    for (let i = 0; i < left.length; i += 4) shadow.data[i + 3] = 255 * (1 - Math.min(1, (.3 * left[i] + .1 * left[i + 1] + .6 * left[i + 2]) / 255 * 1.2) ** .4545);
    dark.getContext("2d").putImageData(shadow, 0, 0);
    this.sheets = null;
  }
  /** A flat piece on the slope, line by line, as the perspective has it. */
  flat(g, source, [sx, sy, sw, sh], [x, s, wide, high], up, over = .15) {
    const lines = Math.max(1, Math.round(high * 2.5)), {layout} = this;
    for (let i = 0; i < lines; i++) { const [left, top, near] = seen(layout, x, s + i / lines * high, up), low = seen(layout, x, s + (i + 1) / lines * high, up)[1]; g.drawImage(source, sx, sy + i / lines * sh, sw, sh / lines, left, top, wide * near, low - top + over); }
  }
  /** Paper and tape with what is written on them, in the place they have in the picture. */
  written() {
    const {layout, prints} = this, {sheet, paper: [x, s, wide, high, turn], lies, pitch} = layout, fine = 3, all = sheetOf(sheet[2] * fine, sheet[3] * fine), g = all.getContext("2d"), one = prints.width / 2 / wide, cell = prints.width / 3, tall = 10.2 / pitch * cell;
    g.setTransform(fine, 0, 0, fine, -sheet[0] * fine, -sheet[1] * fine);
    const [mx, my] = seen(layout, x, s, lies);
    g.save(); g.translate(mx, my); g.rotate(turn); g.translate(-mx, -my); this.flat(g, prints, [0, 0, prints.width, 2 * high * one], [x - wide, s - high, 2 * wide, 2 * high], lies); g.restore();
    for (let j = 0; j < 6; j++) this.flat(g, prints, [j % 3 * cell, prints.height - tall * (2 - Math.floor(j / 3)), cell, tall], [(j - 3) * pitch, 110.2, pitch, 10.2], .25);
    return all;
  }
  draw() {
    const {canvas, g, layout, mood, tone, lights, meters} = this, width = canvas.clientWidth, height = canvas.clientHeight, scale = Math.min(devicePixelRatio || 1, 2);
    if (!width || !this.base) return;
    if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) { canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale); }
    const {one, room} = fit(layout, width, height), {sheet, dial, words, knob, keyRow, keyStrip, pitch, slot, ladder} = layout, at = (x, s, up) => seen(layout, x, s, up), line = (style, wide, a, b) => { g.strokeStyle = style; g.lineWidth = wide; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); };
    g.setTransform(one * scale, 0, 0, one * scale, -room[0] * one * scale, -room[1] * one * scale);
    g.drawImage(this.base, ...sheet);
    if (this.prints) { g.globalCompositeOperation = "multiply"; g.drawImage(this.sheets ??= this.written(), ...sheet); g.globalCompositeOperation = "source-over"; }
    // The needles, each behind its glass.
    const low = 10 ** (-23 / 20), near = (z) => layout.eye[2] / (layout.eye[2] - z);
    for (let i = 0; i < METERS; i++) {
      const share = ((10 ** ((meters[i] - 3) / 20) - low) / (1 - low)), a = (-136 + 92 * Math.max(-.1, share)) * Math.PI / 180, k = near(-11.5), x = layout.eye[0] + (layout.middle + (i - 7) * layout.meters - layout.eye[0]) * k, y = layout.eye[1] + (-43.5 - layout.eye[1]) * k;
      g.save(); g.beginPath(); g.rect(x - 23, y - 31, 46, 27.5); g.clip(); line("#0c0b0a", .5, [x, y], [x + Math.cos(a) * 25, y + Math.sin(a) * 25]); g.restore();
    }
    // Keys that are down, the needle of the scale, the mark of the knob and the display.
    const part = keyRow[2] / 3, per = this.keys.width / keyStrip[2];
    this.down.forEach((down, i) => { if (!down) return; const [x] = at((i - 3) * part, keyRow[1], keyRow[4]), [end] = at((i - 2) * part, keyRow[1], keyRow[4]); g.globalAlpha = down; g.drawImage(this.keys, (x - keyStrip[0]) * per, 0, (end - x) * per, this.keys.height, x, keyStrip[1], end - x, keyStrip[3]); });
    g.globalAlpha = 1;
    line("#ff6a30", .7, at(this.needle, dial[1] - dial[3] + 1, .3), at(this.needle, dial[1] + dial[3] - 1, .3));
    if (knob[0] < 999) { const mark = (r) => at(knob[0] + Math.sin(this.turn) * r, knob[1] - Math.cos(this.turn) * r, 16); g.lineCap = "round"; line("#15120f", 1.1, mark(5.6), mark(10.2)); g.lineCap = "butt"; }
    if (this.dots) {
      const text = sheetOf(...DOTS), t = text.getContext("2d");
      t.putImageData(this.dots, 0, 0);
      t.globalCompositeOperation = "source-in";
      t.fillStyle = colour(mood.words, 1.3);
      t.fillRect(0, 0, ...DOTS);
      this.flat(g, text, [0, 0, ...DOTS], [words[0] - words[2], words[1] - words[3], 2 * words[2], 2 * words[3]], words[4]);
    }
    // The lights beside the faders, then the red caps with their shadows.
    lights.forEach((level, i) => { const x = (i - 11.5) * pitch + ladder; for (let n = 0; n < Math.round(level * LIGHTS); n++) { const s = 186 - (n + .86) * 44 / LIGHTS, [left, top, k] = at(x - 1.5, s); g.fillStyle = n < 10 ? colour(mood.words, .9) : n < 12 ? "#ffb04a" : "#ff5a3a"; g.fillRect(left, top, 3 * k, 2 * k); } });
    const wide = this.caps.width / 6, shade = this.shade.width / 6;
    NAMES.forEach((name, j) => {
      const stand = TRAVEL[1] + (TRAVEL[0] - TRAVEL[1]) * (j < 3 ? .5 + tone[name] / 2 : tone[name]), x = (j - 2.5) * pitch + slot;
      this.flat(g, this.shade, [j * shade, 0, shade, this.shade.height], [x + SHADE[0], stand + SHADE[1], SHADE[2], SHADE[3]], 0, 0);
      this.flat(g, this.caps, [j * wide, 0, wide, this.caps.height], [x + CAP[0], stand + CAP[1], CAP[2], CAP[3]], 7);
    });
  }
}
