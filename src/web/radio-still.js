// Radio's picture where there is no WebGL: the same pictures of the lamps, mixed by the processor
// each time the light changes, and what moves laid over them. radio-scene.js is what others see.
import {CARD, DOTS, fit, plastic, radius, SPINE, STICKER} from "/radio-scene.js";

const LAMPS = ["window", "neon", "lamp", "set", "city"], HUBS = 21.25, WHOLE = Math.PI * 2;
const film = (x) => Math.min(1, Math.max(0, (x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14))) ** .4545;
const FILM = Uint8ClampedArray.from({length: 4096}, (_, i) => film((i / 1024) ** 2) * 255);
const colour = (rgb, by = 1) => `rgb(${rgb.map((value) => Math.round(film(value * by) * 255)).join(" ")})`;
const sheetOf = (wide, high) => Object.assign(document.createElement("canvas"), {width: wide, height: high});

export class Still {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext("2d");
    Object.assign(this, {turnL: 0, turnR: 0, side: 1800, at: 0, marks: [], down: Array(6).fill(0), levels: [0, 0], turn: 0, needle: 0, push: 0, blank: 0, record: 0, power: 0, time: 0, beat: 0});
  }
  arrange(layout, images) { Object.assign(this, {layout, images}); }
  /** The five pictures of one part in the light of the station; `rows` of them lie one below the other, from `from` on. */
  mix(sources, wide, high, back) {
    const lamps = LAMPS.map((name, l) => {
      const canvas = sheetOf(wide, high), g = canvas.getContext("2d", {willReadFrequently: true}), {layout: {k}, mood} = this;
      sources[l](g);
      return {data: g.getImageData(0, 0, wide, high).data, tables: mood[name].map((by) => Float32Array.from({length: 256}, (_, i) => { const y = (i / 255) ** 2; return y * k[name] / (1.004 - y) * by; }))};
    });
    const canvas = sheetOf(wide, high), g = canvas.getContext("2d"), image = g.createImageData(wide, high), {data} = image;
    for (let i = 0; i < data.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        let sum = back ? back(i / 4, c) : 0;
        for (const {data: one, tables} of lamps) sum += tables[c][one[i + c]];
        data[i + c] = FILM[Math.min(4095, Math.sqrt(sum) * 1024) | 0];
      }
      data[i + 3] = 255;
    }
    g.putImageData(image, 0, 0);
    return canvas;
  }
  strip(image, rows = 5, from = 0) {
    const high = image.height / rows;
    return this.mix(LAMPS.map((_, l) => (g) => g.drawImage(image, 0, (from + l) * high, image.width, high, 0, 0, image.width, high)), image.width, high);
  }
  dress(mood, look) {
    Object.assign(this, {mood, tape: plastic(look)});
    const {images} = this, wide = images.window.width >> 1, high = images.window.height >> 1, cover = sheetOf(wide, high).getContext("2d", {willReadFrequently: true});
    cover.drawImage(images.edge, 0, 0, wide, high);
    const edge = cover.getImageData(0, 0, wide, high).data, linear = (c, h) => mood.top[c] + (mood.low[c] - mood.top[c]) * h * h;
    this.base = this.mix(LAMPS.map((name) => (g) => g.drawImage(images[name], 0, 0, wide, high)), wide, high, (at, c) => (1 - edge[at * 4] / 255) * linear(c, Math.min(1, Math.floor(at / wide) / high * 1.6)));
    this.keys = this.strip(images.keys);
    this.cone = this.strip(images.cone);
    this.white = this.strip(images.white, 6);
    // What the lamp in the red key gives to the plate and the keys.
    const glow = this.glow = sheetOf(images.white.width, images.white.height / 6), g = glow.getContext("2d");
    g.drawImage(images.white, 0, -5 * glow.height);
    g.globalCompositeOperation = "multiply";
    g.fillStyle = "#ff3a1c";
    g.fillRect(0, 0, glow.width, glow.height);
    this.hubs = [0, 5].map((from) => this.strip(images.hubs, 10, from));
  }
  ease() { /* the light changes at once */ }
  picture(_, source) { this.prints = source; }
  words(points) { this.dots = new ImageData(Uint8ClampedArray.from(points, (value, i) => i % 4 < 3 ? 255 : points[i - 3]), ...DOTS); }
  wind(seconds) { this.turnL -= seconds * 47.6 / radius(this.side - this.at, this.side); this.turnR -= seconds * 47.6 / radius(this.at, this.side); }
  draw() {
    const {canvas, g, layout, mood, tape} = this, width = canvas.clientWidth, height = canvas.clientHeight, scale = Math.min(devicePixelRatio || 1, 2);
    if (!width || !this.base) return;
    if (canvas.width !== Math.round(width * scale)) { canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale); }
    const {one, room} = fit(layout, width, height), {sheet, eye, bay, dial, words, knob, keys, keyStrip, coneStrip, stack, floor} = layout;
    g.setTransform(one * scale, 0, 0, one * scale, -room[0] * one * scale, -room[1] * one * scale);
    g.drawImage(this.base, ...sheet);
    /** Draw on a plane that lies `z` nearer, around its middle. */
    const on = (x, y, z, draw, blend = "source-over") => { const near = eye[2] / (eye[2] - z); g.save(); g.globalCompositeOperation = blend; g.translate(eye[0] + (x - eye[0]) * near, eye[1] + (y - eye[1]) * near); g.scale(near, near); draw(); g.restore(); };
    const disc = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, WHOLE); g.fill(); }, line = (colours, wide, ...points) => { g.strokeStyle = colours; g.lineWidth = wide; g.beginPath(); for (const [x, y] of points) g.lineTo(x, y); g.stroke(); };
    g.globalAlpha = this.push;
    g.drawImage(this.cone, ...coneStrip);
    const part = (keys[2] * 2 - 2.4) / 6, per = this.keys.width / keyStrip[2], top = keys[1] - keys[3], tall = keys[3] * 2;
    this.down.forEach((down, i) => { const x = keys[0] - keys[2] + 1.2 + i * part; g.globalAlpha = down; if (down) g.drawImage(this.keys, (x - keyStrip[0]) * per, (top - keyStrip[1]) * per, part * per, tall * per, x, top, part, tall); });
    if (this.record) {
      g.globalAlpha = this.record;
      g.globalCompositeOperation = "screen";
      g.drawImage(this.glow, ...layout.redStrip);
      g.globalCompositeOperation = "source-over";
      g.fillStyle = "#ff6a4a";
      disc(keys[0] - keys[2] + 1.2 + part / 2, keys[1] - 1.2, 2.3);
    }
    g.globalAlpha = this.blank;
    if (this.blank) { g.save(); g.beginPath(); g.roundRect(bay[0] - 53.4, bay[1] - 35.4, 106.8, 70.8, 3); g.clip(); g.drawImage(this.white, ...layout.bayStrip); g.restore(); }
    g.globalAlpha = 1;
    // The prints take the light of the white paper below them.
    const sizes = [[STICKER, 0], [CARD, STICKER[1]], ...[0, 1, 2].map((i) => [SPINE, STICKER[1] + CARD[1] + i * SPINE[1]])], dense = this.prints ? this.prints.width / CARD[0] : 1;
    const print = (i) => { const [[wide, high], y] = sizes[i]; if (this.prints) g.drawImage(this.prints, 0, y * dense, wide * dense, high * dense, -wide / 2, -high / 2, wide, high); };
    on(...bay, -3.15, () => {
      g.beginPath();
      g.roundRect(-44.6, -28, 89.2, 41.4, 1.1);
      g.roundRect(-32, -9.8, 64, 14.4, 7.2);
      g.clip("evenodd");
      g.translate(0, -7.3);
      print(0);
    }, "multiply");
    if (stack) {
      on(stack - 1.5, floor - 86.9, -15.6, () => print(1), "multiply");
      for (const i of [0, 1, 2]) on(stack + [0, 2.4, -1.8][i], floor - 8.45 - 17.25 * i, 2, () => print(2 + i), "multiply");
    }
    on(...bay, -5, () => {
      g.beginPath();
      g.roundRect(-11.5, -8.1, 23, 11, 1.2);
      g.clip();
      g.globalCompositeOperation = "multiply";
      g.fillStyle = colour(tape.lining, 2);
      g.fillRect(-12, -9, 24, 13);
      g.globalCompositeOperation = "source-over";
      g.fillStyle = colour(tape.oxide, .5);
      disc(-HUBS, -2.6, radius(this.side - this.at, this.side));
      disc(HUBS, -2.6, radius(this.at, this.side));
    });
    const frame = this.hubs[0].height;
    [this.turnL, this.turnR].forEach((turn, i) => {
      const third = WHOLE / 3, at = Math.floor(((turn % third) + third) % third / third * 48) % 48, x = bay[0] + (i ? HUBS : -HUBS), y = bay[1] - 2.6;
      on(x, y, -3, () => { g.beginPath(); g.arc(0, 0, 5.4, 0, WHOLE); g.setTransform(one * scale, 0, 0, one * scale, -room[0] * one * scale, -room[1] * one * scale); g.clip(); g.drawImage(this.hubs[i], at * frame, 0, frame, frame, x - 6, y - 6, 12, 12); });
    });
    this.levels.forEach((level, i) => {
      const low = 10 ** (-23 / 20), share = 10 ** ((Math.min(3.4, Math.max(-40, level)) - 3) / 20), angle = (-41 + 82 * (share - low) / (1 - low)) * Math.PI / 180, [x, y] = i ? layout.right : layout.left;
      on(x, y + 15.5, -6, () => { line("#0c0b0a", .34, [0, 0], [Math.sin(angle) * 23, -Math.cos(angle) * 23]); g.beginPath(); g.rect(-20, -20, 40, 21.4); g.clip(); g.fillStyle = "#171411"; disc(0, 0, 5); });
    });
    on(...knob, 15.4, () => { g.rotate(this.turn); g.lineCap = "round"; line("#d8663a", 1.1, [0, -10.5], [0, -15.2]); });
    const glow = (x, [cx, cy, wide, high], rgb, by) => { const light = g.createRadialGradient(x, cy + high, 0, x, cy + high, high * 5); light.addColorStop(0, colour(rgb, by)); light.addColorStop(1, "transparent"); g.save(); g.globalCompositeOperation = "screen"; g.beginPath(); g.roundRect(cx - wide, cy - high, wide * 2, high * 2, 2); g.clip(); g.fillStyle = light; g.fillRect(cx - wide, cy - high, wide * 2, high * 2); g.restore(); };
    for (let x = dial[0] - dial[2] + 30; x < dial[0] + dial[2]; x += 52) glow(x, dial, mood.dial, .05);
    line("#ff6a30", .6, [this.needle, dial[1] - dial[3] + 1], [this.needle, dial[1] + dial[3] - 1]);
    if (this.dots) {
      const text = sheetOf(...DOTS), t = text.getContext("2d");
      t.putImageData(this.dots, 0, 0);
      t.globalCompositeOperation = "source-in";
      t.fillStyle = colour(mood.words, 1.3);
      t.fillRect(0, 0, ...DOTS);
      on(words[0], words[1], -3.5, () => g.drawImage(text, -DOTS[0] / 4, -DOTS[1] / 4, DOTS[0] / 2, DOTS[1] / 2));
    }
  }
  end() { /* nothing is held */ }
}
