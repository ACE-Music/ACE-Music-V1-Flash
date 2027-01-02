// The sleeve of an album: the print of a tape (radio-art.js), laid out for a square, a tape's box or a card, with the name on it.
import {bright, lookOf, NAMES} from "/radio-art.js";
/** The prints there are, by the names of their looks. */
export const PRINTS = NAMES;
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
export const load = (src) => images.get(src) ?? images.set(src, new Promise((done, lost) => { const image = new Image(); image.onload = () => done(image); image.onerror = lost; image.src = src; })).get(src);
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

/** Where the picture of an album is, if it has one of its own. */
export const coverOf = ({id, cover}) => cover ? `/api/library/cover?id=${id}&v=${cover}` : "";
/** The print whose colours are nearest to those of a picture: the light in the room and the back of the box go with it. */
export function nearest(image) {
  const size = 20, canvas = document.createElement("canvas"), g = canvas.getContext("2d", {willReadFrequently: true});
  canvas.width = canvas.height = size;
  g.drawImage(image, 0, 0, size, size);
  const {data} = g.getImageData(0, 0, size, size), hex = (text) => [1, 3, 5].map((i) => parseInt(text.slice(i, i + 2), 16));
  const far = (colours) => {
    let sum = 0;
    // What is colourful counts most.
    for (let i = 0; i < data.length; i += 4) { const own = [data[i], data[i + 1], data[i + 2]]; sum += (20 + Math.max(...own) - Math.min(...own)) * Math.min(...colours.map((other) => Math.hypot(...other.map((value, k) => value - own[k])))); }
    return sum;
  };
  return NAMES.map((name) => [far(lookOf(name).print.map(hex)), name]).sort((a, b) => a[0] - b[0])[0][1];
}

const made = new Map();
/** Lay the sleeve of an album on a canvas of the page. One that was drawn before is there at once. */
export function draw(node, {id, name, artist, print, cover}, px, tall = 1) {
  const picture = coverOf({id, cover}), key = JSON.stringify([id && !print ? id : "", name, artist, print, picture, px, tall]);
  if (!made.has(key)) {
    if (made.size > 200) made.clear();
    made.set(key, sleeve({id, name, artist, print, cover: picture}, px, tall));
  }
  made.get(key).then((from) => { node.width = from.width; node.height = from.height; node.getContext("2d").drawImage(from, 0, 0); }).catch(() => made.delete(key));
}
