// The booth where there is no WebGL: the pictures of the lamps mixed by the processor each time the light
// changes, as in radio-still.js, and what moves laid over them. radio-booth.js is what others see.
import {deep, fit, label, turns} from "/radio-booth.js";
import {Still as Cassette} from "/radio-still.js";

const LAMPS = ["window", "neon", "lamp", "set", "city"], WHOLE = Math.PI * 2;
const film = (x) => Math.min(1, Math.max(0, (x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14))) ** .4545;
const colour = (rgb, by = 1) => `rgb(${rgb.map((value) => Math.round(film(value * by) * 255)).join(" ")})`;

export class Still extends Cassette {
  constructor(canvas) {
    super(canvas);
    Object.assign(this, {tone: {low: 0, mid: 0, high: 0, squeeze: 0, space: 0, volume: 1}, stations: [], song: {id: "", part: 0, playing: false, row: -1, rows: 5}});
  }
  dress(mood, look) {
    this.mood = {...mood, set: deep(mood.words, 1)};
    const {images} = this, wide = images.window.width >> 1, high = images.window.height >> 1, cover = Object.assign(document.createElement("canvas"), {width: wide, height: high}).getContext("2d", {willReadFrequently: true});
    cover.drawImage(images.edge, 0, 0, wide, high);
    const edge = cover.getImageData(0, 0, wide, high).data;
    this.base = this.mix(LAMPS.map((name) => (g) => g.drawImage(images[name], 0, 0, wide, high)), wide, high, (at, c) => Math.max(0, 1 - edge[at * 4] / 127) * (mood.top[c] * .5 + mood.low[c] * .04));
    this.keys = this.strip(images.keys);
    this.cap = images.cross && this.strip(images.cross);
    this.look = look;
    this.disc();
  }
  label(image) { if (image !== (this.cover ?? null)) { this.cover = image; this.disc(); } }
  disc() { label((this.print ??= Object.assign(document.createElement("canvas"), {width: 256, height: 256})).getContext("2d"), this.look, this.cover); }
  picture() {}
  words() {}
  wind(seconds) { this.turnL += Math.max(-.4, Math.min(.4, seconds)) * WHOLE * 33.3 / 60; }
  draw() {
    const {canvas, g, layout, mood, tone, song} = this, width = canvas.clientWidth, height = canvas.clientHeight, scale = Math.min(devicePixelRatio || 1, 2);
    if (!width || !this.base) return;
    if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) { canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale); }
    const {one, room} = fit(layout, width, height), {sheet, eye, knob, knobs, keyStrip, crossStrip, dial, gear: {left, right, pads, pads2, caps, ladders, cross, now, rows, row}} = layout;
    g.setTransform(one * scale, 0, 0, one * scale, -room[0] * one * scale, -room[1] * one * scale);
    g.drawImage(this.base, ...sheet);
    /** Draw on a plane that lies `z` nearer, around a point of it. */
    const on = (x, y, z, draw) => { const near = eye[2] / (eye[2] - z); g.save(); g.translate(eye[0] + (x - eye[0]) * near, eye[1] + (y - eye[1]) * near); g.scale(near, near); draw(); g.restore(); };
    const plate = (x, y, wide, high, round) => { g.beginPath(); g.roundRect(x - wide, y - high, wide * 2, high * 2, round); g.fill(); }, line = (style, wide, a, b) => { g.strokeStyle = style; g.lineWidth = wide; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); }, ring = (style, wide, r, part = 1) => { g.strokeStyle = style; g.lineWidth = wide; g.beginPath(); g.arc(0, 0, r, -WHOLE / 4, part * WHOLE - WHOLE / 4); g.stroke(); };
    // Keys that are down, and the crossfader at the player that is on.
    const part = caps[2] / 3, per = this.keys.width / keyStrip[2];
    on(caps[0], caps[1], 3.6, () => this.down.forEach((down, i) => { if (down) { g.globalAlpha = down * .5; g.fillStyle = colour(mood.words, .5); plate((i - 2.5) * part, 0, part / 2 - .7, caps[3], 1.6); g.globalAlpha = 1; } }));
    this.down.forEach((down, i) => { const near = eye[2] / (eye[2] - 3.6), x = eye[0] + (caps[0] + (i - 3) * part - eye[0]) * near, y = keyStrip[1]; if (down > .5) { g.globalAlpha = .6; g.drawImage(this.keys, (x - keyStrip[0]) * per, 0, part * per, this.keys.height, x, y, part, keyStrip[3]); g.globalAlpha = 1; } });
    if (this.cap) { const wide = this.cap.width / crossStrip[2]; g.drawImage(this.cap, (-6.2 - crossStrip[0]) * wide, (cross - 18.4 - crossStrip[1]) * wide, 12.4 * wide, 30 * wide, -31.2, cross - 18.4, 12.4, 30); }
    // The wheels: the ring of light, the print, how far the song is, and the mark that goes round.
    for (const [[x, y, size], bright, turn] of [[left, song.playing ? 1 : .4, this.turnL], [right, .3, 0]]) {
      if (!size) continue;
      on(x, y, 12.1 * size, () => {
        g.scale(size, size);
        g.save(); g.beginPath(); g.arc(0, 0, 17.6, 0, WHOLE); g.clip(); g.globalAlpha = .7; g.drawImage(this.print, -17.6, -17.6, 35.2, 35.2); g.restore();
        ring(colour(mood.words, .12), 1.6, 23.9);
        if (song.id && x === left[0]) ring(colour(mood.words, .9), 1.6, 23.9, Math.min(1, song.part));
        g.rotate(turn);
        line("#fff", 1.3, [0, -26.5], [0, -20.2]);
        g.globalAlpha = .6; line("#fff", 1.8, [0, -66], [0, -36]);
      });
      if (x === left[0]) on(x, y, 6.3 * size, () => { g.scale(size, size); g.shadowColor = colour(mood.words); g.shadowBlur = 12 * one * scale * bright; ring(colour(deep(mood.words, bright)), 3.6, 95.85); });
    }
    const hues = [mood.one, mood.two, mood.one, mood.three, mood.two, mood.one, mood.two, mood.two];
    for (const [x, y, step, count] of [pads, pads2]) for (let i = 0; i < count * 2; i++) on(x + i % 2 * step, y + (i >> 1) * 18.2, 2.8, () => { g.fillStyle = colour(deep(hues[i], .3 + .4 * this.push * (i % 3 ? 0 : 1))); plate(0, 0, 7.9, 7.9, 2.1); });
    // The meters, the knobs, the station and its lamps, the needle.
    this.levels.forEach((level, side) => { const lit = (level + 23) / 26.4 * 15; for (let i = 0; i < 15; i++) if (i < lit) on(side ? ladders[0] : -ladders[0], ladders[1] + 34.4 - i * 5.05, -.4, () => { g.fillStyle = colour(i > 12 ? mood.one : i > 9 ? mood.three : mood.words); plate(0, 0, 2.7, 1.75, .3); }); });
    const set = turns(tone);
    for (const {name, x, y} of knobs) on(x, y, 11, () => { g.rotate(set[name]); line("#f4efe6", 1.4, [0, -2.4], [0, -7.3]); });
    on(...knob, 13.5, () => { g.rotate(this.turn); line("#ff7a30", 2, [0, -5], [0, -13.8]); });
    for (const turn of this.stations) { const near = Math.abs(turn - this.turn) < .04; g.fillStyle = near ? "#ff7a30" : colour(mood.dial, .4); g.beginPath(); g.arc(knob[0] + 25.6 * Math.sin(turn), knob[1] - 25.6 * Math.cos(turn), 1, 0, WHOLE); g.fill(); }
    g.globalCompositeOperation = "screen";
    for (const [[x, y, wide, high], by] of [[dial, .05], [now, .03], [rows, .03]]) { g.fillStyle = colour(mood.dial, by); plate(x, y, wide, high, 1.6); }
    if (song.row >= 0) { g.fillStyle = colour(mood.words, .1); plate(rows[0], row[0] - row[1] + (song.row + .5) * 2 * row[1] / song.rows, rows[2] - 1.6, row[1] / song.rows - .3, 1.2); }
    g.globalCompositeOperation = "source-over";
    line("#ff6a30", .7, [this.needle, dial[1] - dial[3] + 1], [this.needle, dial[1] + dial[3] - 1]);
  }
}
