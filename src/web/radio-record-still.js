// The record player of Radio where there is no WebGL: its pictures, mixed by the processor each time the light
// changes, with the record, the arm and the hands laid over them. radio-record.js is what others see.
import {DOTS} from "/radio-scene.js";
import {Still as Cassette} from "/radio-still.js";
import {ARM, DISC, FIRST, SHEET, SONGS, SUN, SWEEP, Scene, begin, COVERS, fit, groove, handAt, LABEL, roomOf} from "/radio-record.js";

const WHOLE = Math.PI * 2, film = (x) => Math.min(1, Math.max(0, (x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14))) ** .4545;
const colour = (rgb, by = 1) => `rgb(${rgb.map((value) => Math.round(film(value * by) * 255)).join(" ")})`;
const sheetOf = (wide, high) => Object.assign(document.createElement("canvas"), {width: wide, height: high});
/** What falls on the record from where it lies down to the plate, for one millimetre of height. */
const SLANT = [SUN[0] / SUN[2], SUN[1] / SUN[2]];

export class Still extends Cassette {
  constructor(canvas) { super(canvas); Object.assign(this, begin()); }
  /** The lamps under the names the cassette has for its own: two suns with half the light each, and the soft light of the room. */
  arrange(layout, images) {
    const {sun, lamp, set, soft} = layout.k;
    Object.assign(this, {layout: {...layout, k: {window: sun, neon: sun, lamp, set, city: soft}}, images});
    this.shape = layout;
  }
  dress(mood) {
    const room = this.room = roomOf(mood), {images} = this, half = room.sun.map((value) => value / 2), wide = images.sun.width >> 1, high = images.sun.height >> 1;
    this.mood = {window: half, neon: half, lamp: room.lamp, set: room.set, city: room.soft};
    this.base = this.mix(["sun", "sway", "lamp", "set", "soft"].map((name) => (g) => g.drawImage(images[name], 0, 0, wide, high)), wide, high);
    this.keys = this.strip(images.keys);
    this.empty = this.strip(images.empty);
    // The arm has three lamps and its cover; the cone has two.
    const none = () => {}, {width, height} = images.arm, w = width / 2, h = height / 16, row = (at) => (g) => g.drawImage(images.arm, at[0] * w, at[1] * h, w, h, 0, 0, w, h);
    this.arms = Array.from({length: 8}, (_, i) => {
      const at = [i >> 2, i % 4 * 4], arm = this.mix([row(at), none, row([at[0], at[1] + 1]), none, row([at[0], at[1] + 2])], w, h), cover = sheetOf(w, h).getContext("2d", {willReadFrequently: true}), g = arm.getContext("2d");
      row([at[0], at[1] + 3])(cover);
      const seen = cover.getImageData(0, 0, w, h).data, picture = g.getImageData(0, 0, w, h);
      for (let n = 3; n < seen.length; n += 4) picture.data[n] = seen[n - 3];
      g.putImageData(picture, 0, 0);
      const shade = sheetOf(w, h), s = shade.getContext("2d");
      s.drawImage(arm, 0, 0);
      s.globalCompositeOperation = "source-in";
      s.fillRect(0, 0, w, h);
      return {arm, shade};
    });
    const cone = images.cone, tall = cone.height / 2, part = (at) => (g) => g.drawImage(cone, 0, at * tall, cone.width, tall, 0, 0, cone.width, tall);
    this.cone = this.mix([none, none, part(0), none, part(1)], cone.width, tall);
  }
  ease() { /* the light changes at once */ }
  /** The sleeves lie on each other, so they are put together before they take the light of the paper below them. */
  picture(_, source) {
    const {sheet, eye, sleeves} = this.shape, fine = 3, paper = sheetOf(sheet[2] * fine, sheet[3] * fine), g = paper.getContext("2d"), scale = source.width / SHEET[0];
    this.prints = source;
    this.sleeves = paper;
    g.scale(fine, fine);
    g.translate(-sheet[0], -sheet[1]);
    for (let i = 3; i >= 0; i--) {
      const [x, y, turn, z] = sleeves[i], near = eye[2] / (eye[2] - z), from = i ? [COVERS[0] + (3 - i) * COVERS[2], ...COVERS.slice(1)] : SONGS, [left, top, wide, high, dense] = from;
      g.save();
      g.translate(eye[0] + (x - eye[0]) * near, eye[1] + (y - eye[1]) * near);
      g.scale(near, near);
      g.rotate(turn);
      g.fillStyle = "#fff";
      g.fillRect(-157.1, -157.1, 314.2, 314.2);
      g.drawImage(source, left * scale, top * scale, wide * scale, high * scale, -157.5, -157.5, wide / dense, high / dense);
      g.restore();
    }
  }
  draw() {
    const {canvas, g, shape: layout, room: light} = this, width = canvas.clientWidth, height = canvas.clientHeight, scale = Math.min(devicePixelRatio || 1, 2);
    if (!width || !this.base) return;
    this.move();
    if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) { canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale); }
    const {one, room} = fit(layout, width, height), {sheet, eye, dial, words, pitch, knob, keys, keyStrip, ox, vu, spk} = layout, [away, flat] = this.slide, gone = -away / 74, raised = 12.7 + 46 * Math.min(1, 4 * gone) + 60 * (1 - flat);
    const set = () => g.setTransform(one * scale, 0, 0, one * scale, -room[0] * one * scale, -room[1] * one * scale);
    set();
    g.drawImage(this.base, ...sheet);
    /** Draw on a plane that lies `z` nearer, around its middle. */
    const on = (x, y, z, draw, blend = "source-over", alpha = 1) => { const near = eye[2] / (eye[2] - z); g.save(); g.globalCompositeOperation = blend; g.globalAlpha = alpha; g.translate(eye[0] + (x - eye[0]) * near, eye[1] + (y - eye[1]) * near); g.scale(near, near); draw(); g.restore(); };
    const ring = (r, way = false) => g.arc(0, 0, r, 0, WHOLE, way), line = (colours, wide, ...points) => { g.strokeStyle = colours; g.lineWidth = wide; g.beginPath(); for (const [x, y] of points) g.lineTo(x, y); g.stroke(); };
    const part = keys[2] / 3, per = this.keys.width / keyStrip[2], top = keys[1] - keys[3], tall = keys[3] * 2;
    this.down.forEach((down, i) => { const x = keys[0] - keys[2] + i * part; g.globalAlpha = down; if (down) g.drawImage(this.keys, (x - keyStrip[0]) * per, (top - keyStrip[1]) * per, part * per, tall * per, x, top, part, tall); });
    g.globalAlpha = 1;
    if (this.sleeves) { g.globalCompositeOperation = "multiply"; g.drawImage(this.sleeves, ...sheet); g.globalCompositeOperation = "source-over"; }
    if (spk[2] > 1) {
      g.save();
      g.beginPath();
      for (let row = -12; row <= 12; row++) g.roundRect(spk[0] - 105, spk[1] + row * 6.48 - 1.4, 210, 2.9, 1.4);
      g.clip();
      g.globalCompositeOperation = "lighter";
      g.globalAlpha = .6 + .4 * this.push;
      g.drawImage(this.cone, 358, 114, 216, 166);
      g.restore();
    }
    const x = DISC[0] + ox, y = DISC[1], moving = away !== 0 || flat !== 1;
    // The dots on the rim: dark between them.
    on(x, y, 6.7, () => { g.setLineDash([2.465, 2.9]); g.lineDashOffset = -this.turned * 153.7; g.strokeStyle = "#000"; g.lineWidth = 3; g.beginPath(); ring(153.7); g.stroke(); }, "source-over", this.speed > .5 ? .4 : .8);
    if (moving) {
      g.save();
      on(x, y, 10.7, () => { g.beginPath(); ring(151); });
      g.clip();
      g.drawImage(this.empty, 12 + ox, 11, 308, 308);
      g.restore();
      on(x - 470 * gone - SLANT[0] * (raised - 10), y - SLANT[1] * (raised - 10), 0, () => { g.scale(Math.max(.04, flat), 1); g.beginPath(); ring(148); g.fill(); }, "multiply", .5);
    }
    // The record out of the picture, where it is now, and what is printed on it, which turns.
    on(x - 470 * gone, y, raised, () => {
      g.scale(Math.max(.02, flat), 1);
      if (moving) {
        const near = eye[2] / (eye[2] - 12.7), wide = this.base.width / sheet[2];
        g.save();
        g.beginPath();
        ring(150);
        g.clip();
        g.drawImage(this.base, (eye[0] + (x - 150 - eye[0]) * near - sheet[0]) * wide, (eye[1] + (y - 150 - eye[1]) * near - sheet[1]) * wide, 300 * near * wide, 300 * near * wide, -150, -150, 300, 300);
        g.restore();
      }
      for (const at of this.marks) { const r = groove(at / this.side); g.globalAlpha = .7; g.strokeStyle = "#000"; g.lineWidth = 1.2; g.beginPath(); ring(r); g.stroke(); g.globalAlpha = .18; g.strokeStyle = "#fff"; g.lineWidth = .3; g.beginPath(); ring(r + .9); g.stroke(); }
      g.globalAlpha = 1;
      if (!this.prints) return;
      g.beginPath();
      ring(49.7);
      g.moveTo(3.7, 0);
      ring(3.7, true);
      g.clip();
      g.rotate(this.turned);
      g.globalCompositeOperation = "multiply";
      const fine = this.prints.width / SHEET[0];
      g.drawImage(this.prints, LABEL[0] * fine, LABEL[1] * fine, LABEL[2] * fine, LABEL[3] * fine, -50, -50, 100, 100);
    });
    // The arm: the nearest of its pictures, turned the rest of the way; its shadow lies further from the sun.
    const near = Math.min(7, Math.max(0, Math.round((this.arm - FIRST) / SWEEP * 7))), {arm, shade} = this.arms[near], sin = Math.sin(this.arm), cos = Math.cos(this.arm), turn = () => g.transform(-sin, cos, -cos, -sin, 0, 0);
    on(ARM[0] + ox - SLANT[0] * 9, ARM[1] - SLANT[1] * 9, 13, () => { turn(); g.drawImage(shade, -62, -30, 288, 52); }, "multiply", .45);
    on(ARM[0] + ox, ARM[1], 22.3, () => { turn(); g.drawImage(arm, -62, -30, 288, 52); });
    this.levels.forEach((level, i) => {
      const angle = handAt(level, vu[6]);
      g.save();
      g.beginPath();
      g.rect(vu[0] - vu[2] + .8, vu[1] - vu[3] + .8, 2 * vu[2] - 1.6, 2 * vu[3] - 1.6);
      g.clip();
      on(vu[0], vu[1] + vu[4], -2, () => line(i ? "#8a2a10" : "#14110f", .6, [0, 0], [Math.sin(angle) * vu[5], -Math.cos(angle) * vu[5]]));
      g.restore();
    });
    if (knob[2]) on(knob[0], knob[1], 13.2, () => { g.rotate(this.turn); g.lineCap = "round"; line("#a33a1c", 1.2, [0, -18.5], [0, -26.2]); });
    const glow = (at, [cx, cy, wide, high], rgb, by) => { const shine = g.createRadialGradient(at, cy + high, 0, at, cy + high, high * 4); shine.addColorStop(0, colour(rgb, by)); shine.addColorStop(1, "transparent"); g.save(); g.globalCompositeOperation = "screen"; g.beginPath(); g.roundRect(cx - wide, cy - high, wide * 2, high * 2, 1.6); g.clip(); g.fillStyle = shine; g.fillRect(cx - wide, cy - high, wide * 2, high * 2); g.restore(); };
    for (let at = -2; at <= 2; at++) glow(dial[0] + at * 56, dial, light.dial, .05);
    line("#ff6a30", .7, [this.needle, dial[1] - dial[3] + 1], [this.needle, dial[1] + dial[3] - 1]);
    if (this.dots) {
      const text = sheetOf(...DOTS), t = text.getContext("2d");
      t.putImageData(this.dots, 0, 0);
      t.globalCompositeOperation = "source-in";
      t.fillStyle = colour(light.words, 1.3);
      t.fillRect(0, 0, ...DOTS);
      on(words[0], words[1], -3.5, () => g.drawImage(text, -DOTS[0] * pitch / 2, -DOTS[1] * pitch / 2, DOTS[0] * pitch, DOTS[1] * pitch));
    }
  }
}
for (const name of ["wind", "park", "move"]) Still.prototype[name] = Scene.prototype[name];
