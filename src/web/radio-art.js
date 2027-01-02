// What is printed on Radio's tapes, the sheet behind the reels and the label, and the colours of
// every station: its faceplate, the ink on it, and the tape.
export const SHELL_WIDTH = 100.4, SHELL_HEIGHT = 63.8;       // millimetres
const W = SHELL_WIDTH, H = SHELL_HEIGHT, FINE = 16;
const FONT = `"Avenir Next","Segoe UI Variable Text","Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif`;

/** By the name of a mix that Spin comes with. */
const LOOKS = {
  focus: {face: "#5b8f8c", ink: "#08211f", kind: "waves", print: ["#e9efe6", "#1f5a58", "#e2683a"], hub: "#f4f2ec", oxide: "#2b1b14"},
  lofi: {face: "#a08bb0", ink: "#22172d", kind: "sun", print: ["#f3d7a4", "#d9573f", "#5a4373"], hub: "#fff6e4", oxide: "#33201a"},
  guofeng: {face: "#8fb59c", ink: "#10281b", kind: "rings", print: ["#eef0e4", "#2f6b55", "#c9371f"], hub: "#f6f3e8", oxide: "#2d1c14"},
  soul: {face: "#7c2339", ink: "#ffe1de", kind: "slant", print: ["#f3b6ad", "#7c1730", "#f6e7d8"], hub: "#f8d9d2", oxide: "#231411"},
  evening: {face: "#dc9a35", ink: "#2d1a03", kind: "sun", print: ["#f7e3b4", "#c4421f", "#2e4a6b"], hub: "#fff4dc", oxide: "#37211a"},
  jazz: {face: "#1e3c66", ink: "#e2ebf6", kind: "tiles", print: ["#0f2748", "#e2a72c", "#dfe6ea"], hub: "#f1ead9", oxide: "#1e1512"},
  epic: {face: "#1f4b3c", ink: "#e9efd9", kind: "peaks", print: ["#e3d9b8", "#1c4436", "#b98a34"], hub: "#efe3bd", oxide: "#241812"},
  night: {face: "#33246e", ink: "#eee6ff", kind: "sun", print: ["#1b1142", "#ff4f86", "#2bc4e8"], hub: "#ffd7e6", oxide: "#1a1214"},
  citypop: {face: "#2c9fb0", ink: "#06262b", kind: "slant", print: ["#f4f1e6", "#1a6f8f", "#f26f8c"], hub: "#fffaf0", oxide: "#2c1a14"},
  joy: {face: "#e2492f", ink: "#300a03", kind: "dots", print: ["#ffd23c", "#e13a22", "#1e57c9"], hub: "#fff7e2", oxide: "#33201a"},
  garage: {face: "#efc51d", ink: "#1b1602", kind: "bars", print: ["#1b1b1d", "#f4cf2c", "#3b63f0"], hub: "#f6e9a8", oxide: "#17110f"},
  handpan: {face: "#3b3e44", ink: "#f1e7dc", kind: "rings", print: ["#26282c", "#c9743a", "#8a9097"], hub: "#e9c3a3", oxide: "#1a1413"},
  rock: {face: "#8f908b", ink: "#141412", kind: "bars", print: ["#e9e6dd", "#c81f16", "#151515"], hub: "#f4f2ec", oxide: "#2a1b15"},
};
/** The same one every time for a station or a playlist without colours of its own. */
export function lookOf(id) {
  if (Object.hasOwn(LOOKS, id)) return LOOKS[id];
  let sum = 7;
  for (const sign of id) sum = (sum * 31 + sign.codePointAt(0)) % 9973;
  return Object.values(LOOKS)[sum % Object.keys(LOOKS).length];
}
export const bright = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255); return .3 * r + .59 * g + .11 * b; };

function sheet() {
  const canvas = document.createElement("canvas"), g = canvas.getContext("2d");
  canvas.width = Math.round(W * FINE);
  canvas.height = Math.round(H * FINE);
  g.scale(FINE, FINE);
  return [canvas, g];
}
const round = (g, x, y, r, ink) => { g.fillStyle = ink; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const PRINTS = {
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
export function drawArt({kind, print}) {
  const [canvas, g] = sheet();
  g.fillStyle = print[0];
  g.fillRect(0, 0, W, H);
  PRINTS[kind](g, print);
  return canvas;
}

/** The label, and the scale between the windows where one reads how much is left. */
export function drawLabel({print}, {title, note, side, minutes}) {
  const [canvas, g] = sheet(), x = 7.4, y = 3.4, width = 85.6, height = 12.2, [, , band] = print, ink = "#17171a";
  g.fillStyle = "#f2f1ec";
  g.beginPath();
  g.roundRect(x, y, width, height, 1);
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = band;
  g.fillRect(x, y, 10.6, height);
  [print[2], print[1], print[2]].forEach((stripe, i) => { g.fillStyle = stripe; g.fillRect(x + 10.6, y + height - 1.5 + i * .5, width, .5); });
  g.restore();
  g.textAlign = "center";
  g.fillStyle = bright(band) > .5 ? "#131315" : "#fbfaf6";
  g.font = `700 8.4px ${FONT}`;
  g.fillText(side, x + 5.3, y + 9.1);
  g.textAlign = "left";
  g.fillStyle = ink;
  let size = 5.3;
  do { g.font = `700 ${size}px ${FONT}`; size -= .2; } while (g.measureText(title).width > 68 && size > 3);
  g.save();
  g.beginPath();
  g.rect(x + 12, y, width - 14, height);
  g.clip();
  g.fillText(title, x + 13.4, y + 6.9);
  g.restore();
  g.font = `500 2.2px ${FONT}`;
  g.globalAlpha = .72;
  g.fillText(note, x + 13.5, y + 9.8);
  g.textAlign = "right";
  g.fillText(`C${minutes}`, x + width - 2.4, y + 9.8);
  g.globalAlpha = 1;
  g.strokeStyle = "rgb(255 255 255 / .72)";
  g.lineWidth = .2;
  for (let i = 0; i <= 10; i++) { g.beginPath(); g.moveTo(42.2 + i * 1.6, 47.1); g.lineTo(42.2 + i * 1.6, i % 5 ? 45.8 : 44.6); g.stroke(); }
  return canvas;
}
