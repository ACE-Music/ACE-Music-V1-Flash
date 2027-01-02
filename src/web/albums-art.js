// The sleeve of an album: the print of a tape (radio-art.js), laid out for a square, a tape's box or a card, with the name on it.
import {bright, lookOf} from "/radio-art.js";
const FONT = `"Avenir Next","Segoe UI Variable Text","Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif`;
const round = (g, x, y, r, ink) => { g.fillStyle = ink; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
/** Each motif fills `w` by `h`, in units of a hundredth of the sleeve's width. */
const MOTIFS = {
  bars(g, [, b, c], w, h) { for (let i = 0, y = 4; y < h; i++) { const thick = 1.2 + i * 1.15; g.fillStyle = i % 2 ? c : b; g.fillRect(0, y, w, thick); y += thick + 6.4 - i * .18; } },
  sun(g, [a, b, c], w, h) {
    const sea = h * .8, r = w * .33;
    round(g, w / 2, sea - r * .78, r, b);
    g.fillStyle = a;
    for (let i = 0; i < 6; i++) g.fillRect(0, sea - r * .72 + i * r * .17, w, .9 + i * .62);
    g.fillStyle = c; g.fillRect(0, sea, w, h - sea);
    g.fillStyle = a; for (let i = 0; i < 3; i++) g.fillRect(0, sea + 2.2 + i * 4.6, w, .55);
  },
  rings(g, [a, b, c], w, h) { for (let r = Math.hypot(w / 2, h) * .98, i = 0; r > 3; r -= 6.6, i++) round(g, w / 2, h * .96, r, [b, a, c, a][i % 4]); },
  waves(g, [, b, c], w, h) {
    g.lineWidth = 2.5; const step = 7.1;
    for (let i = 0; i * step < h + 8; i++) { g.strokeStyle = i % 3 === 1 ? c : b; g.beginPath(); for (let x = -2; x < w + 3; x++) g.lineTo(x, 5 + i * step + 3.4 * Math.sin(x * .095 + i * .55)); g.stroke(); }
  },
  tiles(g, [, b, c], w, h) {
    let seed = 752321; const size = w / 6, roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let y = 0; y * size < h; y++) for (let x = 0; x < 6; x++) {
      g.fillStyle = roll() > .5 ? b : c; if (roll() > .88) continue;
      const turn = Math.floor(roll() * 4), left = x * size + (turn % 2) * size, top = y * size + (turn > 1 ? size : 0), from = [0, .5, 1.5, 1][turn] * Math.PI;
      g.beginPath(); g.moveTo(left, top); g.arc(left, top, size, from, from + Math.PI / 2); g.fill();
    }
  },
  slant(g, [, b, c], w, h) {
    g.save(); g.transform(1, 0, -.62, 1, 0, 0);
    for (const [x, width, ink] of [[18, 17, c], [41, 10, b], [56, 5.5, c], [66, 3.4, b], [74, 1.8, c], [100, 24, b], [130, 8, c]]) { g.fillStyle = ink; g.fillRect(x, 0, width, h); }
    g.restore();
  },
  dots(g, [, b, c], w, h) { for (let y = 0; y * 4.6 < h + 4; y++) for (let x = 0; x < 23; x++) { const left = x * 5 + (y % 2) * 2.5 - 2, top = 3 + y * 4.6; round(g, left, top, .5 + 1.95 * Math.abs(Math.sin(left * .045 + .5)) * (.35 + .65 * top / h), x > 14 - y * .45 ? c : b); } },
  peaks(g, [, b, c], w, h) { for (const [x, width, height, ink] of [[14, 62, .62, c], [66, 78, .82, b], [34, 52, .4, b], [92, 56, .5, c]]) { g.fillStyle = ink; g.beginPath(); g.moveTo(x - width / 2, h); g.lineTo(x, h * (1 - height)); g.lineTo(x + width / 2, h); g.fill(); } },
};
export function write(g, text, x, y, size, width, weight = 700, least = .6) {
  let now = size;
  do { g.font = `${weight} ${now}px ${FONT}`; now -= size * .04; } while (g.measureText(text).width > width && now > size * least);
  const signs = [...text];
  while (signs.length > 1 && g.measureText(text).width > width) { signs.pop(); text = `${signs.join("").trimEnd()}…`; }
  g.fillText(text, x, y);
}
const images = new Map();
export const load = (src) => images.get(src) ?? images.set(src, new Promise((done) => { const image = new Image(); image.onload = () => done(image); image.src = src; })).get(src);
/** A sleeve of `px` by `px * tall` pixels. Without a name only the motif. */
export async function sleeve({name = "", artist = "", print, id = "", cover}, px, tall = 1) {
  const canvas = document.createElement("canvas"), g = canvas.getContext("2d"), h = 100 * tall, {kind, print: inks} = lookOf(print || id), [paper, , stripe] = inks;
  canvas.width = px; canvas.height = Math.round(px * tall);
  g.scale(px / 100, px / 100);
  g.textBaseline = "alphabetic";
  const light = bright(paper) > .5, ink = light ? "#17171a" : "#f6f3ea", strip = !name || cover && tall === 1 ? 0 : tall > 1 ? h - 100 : 23;
  g.fillStyle = paper; g.fillRect(0, 0, 100, h);
  g.save(); g.beginPath(); g.rect(0, strip, 100, h - strip); g.clip(); g.translate(0, strip);
  if (cover) { const image = await load(cover); g.imageSmoothingQuality = "high"; g.drawImage(image, 0, 0, 100, 100); } else MOTIFS[kind](g, inks, 100, h - strip);
  g.restore();
  if (strip) {
    g.fillStyle = inks[1]; g.fillRect(0, strip - .9, 100, .9);
    g.fillStyle = stripe; g.fillRect(0, strip - 1.8, 100, .9);
    g.fillStyle = ink;
    const size = tall > 1 ? 11.5 : 10.4;
    write(g, name, 7, tall > 1 ? strip / 2 + (artist ? 1 : 3.4) : artist ? 12.4 : 14.8, size, 86);
    if (artist) { g.globalAlpha = .72; write(g, artist, 7.3, tall > 1 ? strip / 2 + 9.5 : 18.2, 4.3, 86, 500); g.globalAlpha = 1; }
  }
  // Paper: a little grain, so that flat colours do not look like a screen.
  const data = g.getImageData(0, 0, canvas.width, canvas.height); let seed = 99;
  for (let i = 0; i < data.data.length; i += 4) { seed = (seed * 16807) % 2147483647; const by = (seed / 2147483647 - .5) * 9; for (let k = 0; k < 3; k++) data.data[i + k] += by; }
  g.putImageData(data, 0, 0);
  return canvas;
}

/** The same print lying, for the card in the box on the desk: `wide` by `high` in millimetres. */
export function lying(g, {name, artist = "", print}, wide, high) {
  const {kind, print: inks} = lookOf(print), [paper, second, stripe] = inks, ink = bright(paper) > .5 ? "#17171a" : "#f6f3ea", strip = 15;
  g.fillStyle = paper; g.fillRect(0, 0, wide, high);
  g.save(); g.beginPath(); g.rect(0, strip, wide, high - strip); g.clip(); g.translate(0, strip); MOTIFS[kind](g, inks, wide, high - strip); g.restore();
  g.fillStyle = second; g.fillRect(0, strip - .5, wide, .5); g.fillStyle = stripe; g.fillRect(0, strip - 1, wide, .5);
  g.fillStyle = ink; write(g, name, 6, artist ? 7.8 : 9.8, 7, wide - 12);
  if (artist) { g.globalAlpha = .72; write(g, artist, 6.2, 11.9, 3, wide - 12, 500); g.globalAlpha = 1; }
}
