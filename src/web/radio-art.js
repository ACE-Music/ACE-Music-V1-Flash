// The light of every station on the desk, and what is printed on its tape: the sticker, the card in
// the box, the back of the box, and the words on the display of the set.
import {CARD, DOTS, FINE, SPINE, STICKER} from "/radio-scene.js";
const W = 100.4, H = 63.8;                                   // the sheet the prints are drawn for, in millimetres
export const FONT = `"Avenir Next","Segoe UI Variable Text","Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif`;

export const WRITTEN = `"Bradley Hand","Segoe Print","HanziPen SC","Hannotate SC","Kaiti SC",KaiTi,cursive`;
/** By the name of a mix that Spin comes with. Lamps: the window, neon from the right, the desk lamp, those in the set, the city behind. */
const LOOKS = {
  focus: {kind: "waves", print: ["#e9efe6", "#1f5a58", "#e2683a"], hub: "#f4f2ec", oxide: "#2b1b14",
    light: {window: ["#a4ccff", 4.6], neon: ["#2fd0bd", .7], lamp: ["#ffd2a0", 1.9], set: ["#ffc27a", 1], city: ["#5f9fd0", .6], top: ["#0a1a2c", 1], low: ["#3b7088", 1], one: ["#9fe8ff", 1.5], two: ["#ffcf8f", 1.6], three: ["#5fd8c0", 1.2], dial: ["#8fe8d8", 1], words: ["#8fffe0", 1]}},
  lofi: {kind: "sun", print: ["#f3d7a4", "#d9573f", "#5a4373"], hub: "#fff6e4", oxide: "#33201a",
    light: {window: ["#8f8cff", 2.9], neon: ["#ff5f9e", 1], lamp: ["#ffbb78", 3.1], set: ["#ffae58", 1.05], city: ["#8a6fff", .6], top: ["#120d2c", 1], low: ["#70406c", 1], one: ["#ff86b4", 1.5], two: ["#ffb45e", 1.9], three: ["#7a86ff", 1.4], dial: ["#ffb566", 1], words: ["#ffae5c", 1]}},
  guofeng: {kind: "rings", print: ["#eef0e4", "#2f6b55", "#c9371f"], hub: "#f6f3e8", oxide: "#2d1c14",
    light: {window: ["#b4dcc2", 4.2], neon: ["#e2543a", .55], lamp: ["#ffcf94", 2.3], set: ["#ffcb80", 1], city: ["#7fc8a4", .5], top: ["#0b201b", 1], low: ["#4f8068", 1], one: ["#ffd08c", 1.7], two: ["#ff7a52", 1.3], three: ["#bfe8cf", 1], dial: ["#ffdf9c", .9], words: ["#a8ffc4", 1]}},
  soul: {kind: "slant", print: ["#f3b6ad", "#7c1730", "#f6e7d8"], hub: "#f8d9d2", oxide: "#231411",
    light: {window: ["#b86a96", 2.2], neon: ["#ff2448", 1.9], lamp: ["#ffad6c", 2.9], set: ["#ff9a52", 1.1], city: ["#ff4a6a", .55], top: ["#16060e", 1], low: ["#6a1a2c", 1], one: ["#ff3d55", 1.7], two: ["#ff9a4a", 1.7], three: ["#ffd2b0", 1.1], dial: ["#ff8f5e", 1], words: ["#ff7452", 1.1]}},
  evening: {kind: "sun", print: ["#f7e3b4", "#c4421f", "#2e4a6b"], hub: "#fff4dc", oxide: "#37211a",
    light: {window: ["#ff9a56", 6.2], neon: ["#ff5a3c", .6], lamp: ["#ffc890", 1.1], set: ["#ffb35c", .95], city: ["#ff9a5c", .8], top: ["#3a2c56", 1], low: ["#f08a48", 1.1], one: ["#ffd27a", 1.7], two: ["#ff8a4a", 1.5], three: ["#fff0c8", 1.2], dial: ["#ffc46a", .95], words: ["#ffc25e", 1]}},
  jazz: {kind: "tiles", print: ["#0f2748", "#e2a72c", "#dfe6ea"], hub: "#f1ead9", oxide: "#1e1512",
    light: {window: ["#6a90e0", 2.7], neon: ["#2f6bff", 1.5], lamp: ["#ffbd72", 3.3], set: ["#ffb764", 1.05], city: ["#5a82e8", .6], top: ["#050a1a", 1], low: ["#1f3f74", 1], one: ["#ffc46a", 1.9], two: ["#6fa0ff", 1.4], three: ["#ffe7bf", 1.1], dial: ["#ffcb74", 1], words: ["#84d4ff", 1]}},
  epic: {kind: "peaks", print: ["#e3d9b8", "#1c4436", "#b98a34"], hub: "#efe3bd", oxide: "#241812",
    light: {window: ["#a0c4b4", 3.6], neon: ["#ffae32", 1], lamp: ["#ffcc84", 2.6], set: ["#ffc070", 1], city: ["#8ab89a", .5], top: ["#091613", 1], low: ["#3e6a54", 1], one: ["#ffcf7c", 1.8], two: ["#d8f0c0", 1.1], three: ["#ff9a4a", 1.2], dial: ["#ffd684", .95], words: ["#ffd88a", 1]}},
  night: {kind: "sun", print: ["#1b1142", "#ff4f86", "#2bc4e8"], hub: "#ffd7e6", oxide: "#1a1214",
    light: {window: ["#5f58ff", 3.1], neon: ["#ff2890", 2.6], lamp: ["#ff9ac0", .7], set: ["#ff9fc8", .9], city: ["#7a4cff", .8], top: ["#090520", 1], low: ["#5a1a80", 1], one: ["#ff4f9a", 1.9], two: ["#35d0ff", 1.7], three: ["#a06bff", 1.5], dial: ["#ff74b8", 1], words: ["#54eeff", 1.1]}},
  citypop: {kind: "slant", print: ["#f4f1e6", "#1a6f8f", "#f26f8c"], hub: "#fffaf0", oxide: "#2c1a14",
    light: {window: ["#52c4e6", 3.6], neon: ["#ff5f94", 1.7], lamp: ["#ffd29a", 1.7], set: ["#ffc88a", 1], city: ["#4ab8e0", .7], top: ["#06203a", 1], low: ["#2a90a8", 1], one: ["#ff8fb0", 1.7], two: ["#5fe6ff", 1.5], three: ["#ffe08a", 1.4], dial: ["#78ecff", .95], words: ["#70fcec", 1]}},
  joy: {kind: "dots", print: ["#ffd23c", "#e13a22", "#1e57c9"], hub: "#fff7e2", oxide: "#33201a",
    light: {window: ["#ffc878", 5.6], neon: ["#ff6a3c", .9], lamp: ["#ffe6b8", 1.5], set: ["#ffbf62", .95], city: ["#ffb870", .7], top: ["#2c4a70", 1], low: ["#f4a862", 1], one: ["#ffd84a", 1.7], two: ["#ff7a4a", 1.5], three: ["#8ad0ff", 1.3], dial: ["#ffd05a", .95], words: ["#ffdc4a", 1]}},
  garage: {kind: "bars", print: ["#1b1b1d", "#f4cf2c", "#3b63f0"], hub: "#f6e9a8", oxide: "#17110f",
    light: {window: ["#8fa8d8", 2.7], neon: ["#ffcc1f", 1.9], lamp: ["#ffdca0", 1.7], set: ["#ffc864", 1], city: ["#5a78ff", .6], top: ["#080b14", 1], low: ["#33406a", 1], one: ["#ffd21f", 1.8], two: ["#4a6bff", 1.7], three: ["#ffffff", 1], dial: ["#ffd84a", .95], words: ["#d4ff4a", 1]}},
  handpan: {kind: "rings", print: ["#26282c", "#c9743a", "#8a9097"], hub: "#e9c3a3", oxide: "#1a1413",
    light: {window: ["#bcb4b0", 3.1], neon: ["#d07a3c", 1], lamp: ["#ffb880", 2.9], set: ["#ffb066", 1.05], city: ["#b0a090", .5], top: ["#100e0e", 1], low: ["#5c483a", 1], one: ["#ffb070", 1.7], two: ["#d9c2a8", 1.1], three: ["#8fb0b8", 1.1], dial: ["#ffb67a", 1], words: ["#ffbc88", 1]}},
  rock: {kind: "bars", print: ["#e9e6dd", "#c81f16", "#151515"], hub: "#f4f2ec", oxide: "#2a1b15",
    light: {window: ["#9fb0c4", 3], neon: ["#ff2414", 2], lamp: ["#ffd4a8", 2.2], set: ["#ffb868", 1], city: ["#a0b0c8", .5], top: ["#090b0f", 1], low: ["#454c56", 1], one: ["#ff3a2a", 1.9], two: ["#ffffff", 1], three: ["#ffb45a", 1.6], dial: ["#ff7452", 1], words: ["#ff5c3e", 1.1]}},
};
/** The names of the looks. */
export const NAMES = Object.keys(LOOKS);
/** The same one every time for a station or a playlist without colours of its own. */
export function lookOf(id) {
  if (Object.hasOwn(LOOKS, id)) return LOOKS[id];
  let sum = 7;
  for (const sign of id) sum = (sum * 31 + sign.codePointAt(0)) % 9973;
  return Object.values(LOOKS)[sum % Object.keys(LOOKS).length];
}
const linear = ([hex, by]) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2 * by);
/** The lamps of a look. With the desk lamp out, the set, the neon and the city are what is left. */
export function lightOf({light}, lamp) {
  const mood = Object.fromEntries(Object.entries(light).map(([name, colour]) => [name, linear(colour)]));
  if (!lamp) { mood.lamp = mood.lamp.map(() => 0); mood.window = mood.window.map((value) => value * .3); mood.top = mood.top.map((value) => value * .6); mood.low = mood.low.map((value) => value * .55); }
  return mood;
}
export const bright = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255); return .3 * r + .59 * g + .11 * b; };

const round = (g, x, y, r, ink) => { g.fillStyle = ink; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
export const PRINTS = {
  bars(g, [, b, c]) { for (let i = 0; i < 7; i++) { g.fillStyle = i % 2 ? c : b; g.fillRect(0, 6 + i * 6.6, W, 1 + i * .72); } },
  // A low sun over water.
  sun(g, [a, b, c]) {
    round(g, 50.2, 30, 23, b);
    g.fillStyle = a;
    for (let i = 0; i < 6; i++) g.fillRect(0, 31 + i * 4, W, .7 + i * .48);
    g.fillStyle = c;
    g.fillRect(0, 47, W, 8);
  },
  rings(g, [a, b, c]) { for (let r = 74, i = 0; r > 3; r -= 5.2, i++) round(g, 50.2, 52, r, [b, a, c, a][i % 4]); },
  waves(g, [, b, c]) {
    g.lineWidth = 1.9;
    for (let i = 0; i < 9; i++) {
      g.strokeStyle = i % 3 === 1 ? c : b;
      g.beginPath();
      for (let x = -2; x < 104; x++) g.lineTo(x, 8 + i * 5.3 + 2.6 * Math.sin(x * .125 + i * .55));
      g.stroke();
    }
  },
  tiles(g, [, b, c]) {
    let seed = 752321;
    const size = 11.6, roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let y = 0; y < 5; y++) for (let x = 0; x < 9; x++) {
      g.fillStyle = roll() > .5 ? b : c;
      if (roll() > .86) continue;
      const turn = Math.floor(roll() * 4), left = x * size - 2 + (turn % 2) * size, top = 2.4 + y * size + (turn > 1 ? size : 0), from = [0, .5, 1.5, 1][turn] * Math.PI;
      g.beginPath();
      g.moveTo(left, top);
      g.arc(left, top, size, from, from + Math.PI / 2);
      g.fill();
    }
  },
  slant(g, [, b, c]) {
    g.save();
    g.transform(1, 0, -.62, 1, 0, 0);
    for (const [x, width, ink] of [[22, 15, c], [41, 9, b], [54, 5, c], [63, 3, b], [70, 1.6, c], [95, 20, b]]) { g.fillStyle = ink; g.fillRect(x, 0, width, H); }
    g.restore();
  },
  dots(g, [, b, c]) {
    for (let y = 0; y < 15; y++) for (let x = 0; x < 30; x++) {
      const left = x * 3.6 + (y % 2) * 1.8 - 2, top = 4 + y * 3.2;
      round(g, left, top, .35 + 1.25 * Math.abs(Math.sin(left * .05 + .4)) * (.4 + .6 * top / 50), x > 18 - y * .5 ? c : b);
    }
  },
  peaks(g, [, b, c]) {
    for (const [x, width, height, ink] of [[18, 40, 30, c], [62, 52, 40, b], [36, 34, 21, b], [90, 40, 26, c]]) {
      g.fillStyle = ink;
      g.beginPath();
      g.moveTo(x - width / 2, 52);
      g.lineTo(x, 52 - height);
      g.lineTo(x + width / 2, 52);
      g.fill();
    }
  },
};
/** Text in a width, smaller where it has to be, then cut. */
export function write(g, text, x, y, size, width, weight = 700, least = .6, font = FONT) {
  let now = size;
  do { g.font = `${weight} ${now}px ${font}`; now -= size * .04; } while (g.measureText(text).width > width && now > size * least);
  const signs = [...text];
  while (signs.length > 1 && g.measureText(text).width > width) { signs.pop(); text = `${signs.join("").trimEnd()}…`; }
  g.fillText(text, x, y);
}
/** Everything of paper on one sheet, in the order the scene looks for it: the sticker on the tape, the card in the box, three backs. */
export class Prints {
  constructor() {
    this.canvas = document.createElement("canvas");
    this.canvas.width = Math.round(CARD[0] * FINE);
    this.canvas.height = Math.round((STICKER[1] + CARD[1] + 3 * SPINE[1]) * FINE);
  }
  piece(top, [width, height], draw) {
    const g = this.canvas.getContext("2d");
    g.save();
    g.scale(FINE, FINE);
    g.translate(0, top);
    g.beginPath();
    g.rect(0, 0, CARD[0], height);
    g.clip();
    g.textBaseline = "alphabetic";
    draw(g, width, height);
    g.restore();
  }
  sticker({kind, print}, {title, note, side, minutes, picture}) {
    this.piece(0, STICKER, (g, wide, high) => {
      const ink = "#17171a", top = 2.6, strip = 12.4, band = print[2];
      g.fillStyle = print[0];
      g.fillRect(0, 0, wide, high);
      g.save();
      // The cover of an album, or the print.
      if (picture) g.drawImage(picture, 0, (high - wide) * .55, wide, wide); else { g.translate(-5.5, -4.5); PRINTS[kind](g, print); }
      g.restore();
      g.fillStyle = "#f2efe6";
      g.fillRect(0, top, wide, strip);
      g.fillStyle = band;
      g.fillRect(0, top, 13, strip);
      [print[2], print[1]].forEach((stripe, i) => { g.fillStyle = stripe; g.fillRect(13, top + strip - 1.5 + i * .75, wide, .75); });
      g.fillStyle = bright(band) > .5 ? "#131315" : "#fbfaf6";
      g.textAlign = "center";
      g.font = `700 9px ${FONT}`;
      g.fillText(side, 7.2, top + 9.4);
      g.textAlign = "left";
      g.fillStyle = ink;
      write(g, title, 16, top + 6.5, 5.4, 64);
      g.globalAlpha = .74;
      g.font = `500 2.5px ${FONT}`;
      g.fillText(note, 16.1, top + 9.9);
      g.textAlign = "right";
      g.fillText(`C${minutes}`, wide - 5.4, top + 9.9);
    });
  }
  /** That of a tape one records on: white, ruled, and written by hand. */
  blank({print: [, band, stripe]}, {title, note, side, minutes}) {
    this.piece(0, STICKER, (g, wide, high) => {
      g.fillStyle = "#f1eee4";
      g.fillRect(0, 0, wide, high);
      g.fillStyle = band;
      g.fillRect(0, 0, wide, 2.2);
      g.fillRect(0, high - 4.6, wide, 4.6);
      g.fillStyle = stripe;
      g.fillRect(0, 2.2, wide, .5);
      g.fillRect(0, high - 5.1, wide, .5);
      g.fillStyle = "rgb(40 50 90 / .3)";
      for (const y of [10.2, 15.6]) g.fillRect(5, y, wide - 10, .16);
      g.fillStyle = band;
      g.font = `700 8px ${FONT}`;
      g.textAlign = "center";
      g.fillText(side, 9.2, 12.4);
      g.textAlign = "left";
      g.fillStyle = "#23305c";
      write(g, title, 17, 9.1, 6.4, 62, 700, .6, WRITTEN);
      g.globalAlpha = .85;
      g.font = `400 4.2px ${WRITTEN}`;
      g.fillText(note, 17.2, 14.5);
      g.globalAlpha = .7;
      g.textAlign = "right";
      g.font = `500 2.5px ${FONT}`;
      g.fillText(`C${minutes}`, wide - 5.4, 14.4);
    });
  }
  /** `rows`: title, length and whether it plays. */
  card({print}, {title, side, rows}) {
    this.piece(STICKER[1], CARD, (g, wide, high) => {
      const ink = "#1a1d33", [paper, band, stripe] = print, dark = bright(paper) < .5;
      g.fillStyle = dark ? "#efe9dc" : paper;
      g.fillRect(0, 0, wide, high);
      if (!dark) { g.fillStyle = "rgb(255 252 244 / .55)"; g.fillRect(0, 0, wide, high); }
      g.fillStyle = band;
      g.fillRect(0, 0, wide, 13);
      g.fillStyle = stripe;
      g.fillRect(0, 13, wide, 1.2);
      g.fillStyle = bright(band) > .5 ? "#131315" : "#fbfaf6";
      g.font = `700 8.4px ${FONT}`;
      g.fillText(side, 5, 9.6);
      write(g, title, 15, 8.9, 6, wide - 21);
      g.fillStyle = ink;
      for (let i = 0; i < ROWS; i++) {
        const y = CARD_TOP + (i + 1) * CARD_ROW, row = rows[i];
        g.globalAlpha = .2;
        g.fillRect(4, y - .1, wide - 8, .2);
        if (!row) continue;
        g.globalAlpha = row.on ? 1 : .78;
        if (row.on) { g.beginPath(); g.moveTo(4.4, y - 6); g.lineTo(7.6, y - 4.1); g.lineTo(4.4, y - 2.2); g.fill(); }
        g.textAlign = "right";
        g.font = `${row.on ? 700 : 500} 4px ${FONT}`;
        g.fillText(row.length, wide - 5, y - 2.7);
        g.textAlign = "left";
        write(g, row.title, 9.6, y - 2.6, 4.7, wide - 30, row.on ? 700 : 500, .8);
      }
    });
  }
  /** The backs of the newest tapes that were kept, the upper one last. */
  backs(tapes) {
    for (let i = 0; i < 3; i++) this.piece(STICKER[1] + CARD[1] + i * SPINE[1], SPINE, (g, wide, high) => {
      const tape = tapes[i], [paper, band, stripe] = tape?.look.print ?? ["#d8cfbc", "#8d8676", "#8d8676"];
      g.fillStyle = paper;
      g.fillRect(0, 0, wide, high);
      g.fillStyle = band;
      g.fillRect(0, 0, tape ? 15 : 9, high);
      g.fillStyle = stripe;
      g.fillRect(tape ? 15 : 9, 0, 2, high);
      if (!tape) { g.globalAlpha = .28; g.fillStyle = "#17171a"; for (const y of [4.6, 8.4]) g.fillRect(17, y, wide - 23, .2); return; }
      g.fillStyle = bright(paper) > .5 ? "#17171a" : "#f6f3ea";
      write(g, tape.name, 21, 8.3, 6.2, wide - 27);
    });
  }
}
/** The sticker of one tape on a canvas of its own: `kind` is "sticker" or "blank". */
export function label(kind, look, words) {
  const prints = Object.create(Prints.prototype);
  prints.canvas = Object.assign(document.createElement("canvas"), {width: Math.round(STICKER[0] * FINE), height: Math.round(STICKER[1] * FINE)});
  prints[kind](look, words);
  return prints.canvas;
}
export const ROWS = 5, CARD_TOP = 14.4, CARD_ROW = 9.7;

/** The display: glowing dots. Red is how bright a dot is, green the light around it. */
export class Display {
  constructor() {
    this.canvas = document.createElement("canvas");
    [this.canvas.width, this.canvas.height] = DOTS;
    this.g = this.canvas.getContext("2d", {willReadFrequently: true});
  }
  /** How far the title reaches; longer ones run through. */
  measure(title) { this.g.font = `${/[\u2e80-\uffef]/.test(title) ? "400 19" : "600 19"}px ${FONT}`; return this.g.measureText(title).width; }
  /** `right` is marked when it is chosen; `liked` is null without a song. Returns where the right-hand words begin, as a part of the width. */
  draw({title, run = 0, left = "", right = "", chosen = false, liked = null}) {
    const {g} = this, [wide, high] = DOTS;
    g.globalCompositeOperation = "source-over";
    g.fillStyle = "#000";
    g.fillRect(0, 0, wide, high);
    g.fillStyle = "#fff";
    g.textBaseline = "alphabetic";
    g.textAlign = "left";
    const size = this.measure(title);
    if (size <= wide) g.fillText(title, 1, 18); else for (let x = 1 - run % (size + 44); x < wide; x += size + 44) g.fillText(title, x, 18);
    g.font = `500 13px ${FONT}`;
    g.globalAlpha = .82;
    g.fillText(left, 1, 37);
    let end = wide - 1;
    if (liked !== null) {
      g.save();
      g.translate(wide - 15, 24.5);
      const hand = new Path2D("M5.2 7 7.6 2.3c1 0 1.7.7 1.5 1.7L8.7 6.2h3.5c.9 0 1.5.8 1.3 1.6l-1 4.2c-.2.6-.7 1-1.3 1H5.2zM2.5 7h2.7v6H2.5z");
      if (liked) g.fill(hand); else { g.strokeStyle = "#fff"; g.lineWidth = 1.1; g.stroke(hand); }
      g.restore();
      end -= 21;
    }
    const from = end - g.measureText(right).width;
    if (chosen && right) { g.beginPath(); g.roundRect(from - 4, 25, end - from + 8, 15, 3); g.fill(); g.globalCompositeOperation = "destination-out"; g.globalAlpha = 1; }
    g.fillText(right, from, 37);
    g.globalCompositeOperation = "destination-over";
    g.fillStyle = "#000";
    g.fillRect(0, 0, wide, high);
    g.globalAlpha = 1;
    const {data} = g.getImageData(0, 0, wide, high), soft = new Float32Array(wide * high), part = new Float32Array(wide * high);
    for (let y = 0; y < high; y++) for (let x = 0, sum = 0; x < wide + 4; x++) { sum += (x < wide ? data[(y * wide + x) * 4] : 0) - (x >= 9 ? data[(y * wide + x - 9) * 4] : 0); if (x >= 4) part[y * wide + x - 4] = sum / 9; }
    for (let x = 0; x < wide; x++) for (let y = 0, sum = 0; y < high + 3; y++) { sum += (y < high ? part[y * wide + x] : 0) - (y >= 7 ? part[(y - 7) * wide + x] : 0); if (y >= 3) soft[(y - 3) * wide + x] = sum / 7; }
    for (let i = 0; i < soft.length; i++) data[i * 4 + 1] = soft[i];
    this.data = new Uint8Array(data.buffer);
    return from / wide;
  }
}
