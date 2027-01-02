// What one touches in the picture of Radio: where the scale, the keys, the songs and the kept tapes
// lie over it, and the needle on the scale. A scene that has more to turn or to show brings its own
// `Hands`, made from these; radio-view.js knows none of them by name.
import {$, el} from "/dom.js";
import {CARD_ROW, CARD_TOP, ROWS} from "/radio-art.js";
import {CARD, DOTS} from "/radio-scene.js";

export const within = (value, low, high) => Math.min(high, Math.max(low, value));
export const LOW = 50, HIGH = 160;     // of the scale, in beats per minute; faster stations make it longer
const MARGIN = 40;                     // pixels beside the scale
const GAP = 10;                        // between the names on it
const DEGREES = 5.2;                   // the knob turns this far for one beat per minute, where the picture does not say
// Figures as they are engraved on instruments: one stroke with round ends.
const FIGURES = ["M1 3a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0z", "M2 2.2 4.5 0v12", "M1 3a3 3 0 0 1 6 0c0 3-6 5.5-6 9h6", "M1.2 2A3 3 0 1 1 4 6a3 3 0 1 1-3 4", "M5.5 12V0L.8 8.5H7.2", "M6.5 0H1.8L1.4 5.2A3.3 3.3 0 1 1 1 10",
  "M6.2 1A3 3 0 0 0 1 3v6a3 3 0 1 0 3-3 3 3 0 0 0-3 3", "M1 0h6L3 12", "M4 6a3 3 0 1 1 0-6 3 3 0 0 1 0 6 3 3 0 1 0 0 6 3 3 0 0 0 0-6", "M1.8 11A3 3 0 0 0 7 9V3a3 3 0 1 0-3 3 3 3 0 0 0 3-3"];
const figure = (value, x, y, size) => {
  const text = String(value), wide = text.length * 9 - 1;
  return [...text].map((one, i) => `<path transform="translate(${x + (i * 9 - wide / 2) * size} ${y}) scale(${size})" d="${FIGURES[one]}" stroke-width="${1.15 / size}"/>`).join("");
};
/** A row for every name, beside its dot to the right or to the left, so that none is cut short. Null if there is no such way, or none is found soon. */
export function placeNames(names, rows, width) {
  let tries = 30000;
  const ends = Array(rows).fill(-GAP), plan = [];
  const place = (i) => {
    if (i === names.length) return true;
    for (const left of [false, true]) for (let row = 0; row < rows; row++) {
      const {x, wide} = names[i], from = left ? x - wide : x, end = left ? x : x + wide, before = ends[row];
      if (from < Math.max(4, before + GAP) || end > width || --tries < 0) continue;
      ends[row] = end;
      plan[i] = {row, left};
      if (place(i + 1)) return true;
      ends[row] = before;
    }
    return false;
  };
  return place(0) ? plan : null;
}

export class Hands {
  constructor(view) { this.view = view; this.names = []; }
  get layout() { return this.view.layout; }
  get scene() { return this.view.scene; }
  get stations() { return this.view.stations; }
  get degrees() { return this.layout.degrees ?? DEGREES; }

  // ---- Where things are ----
  /** Puts a node over its picture: middle and half size, in the measure of the picture, and how far it stands out of it. */
  put(node, [x, y, wide, high], z = 0) {
    const {eye} = this.layout, {one, room} = this.view.room, near = eye ? eye[2] / (eye[2] - z) : 1, [ex, ey] = eye ?? [0, 0], left = ex + (x - wide - ex) * near, top = ey + (y - high - ey) * near;
    for (const [name, value] of Object.entries({left: left - room[0], top: top - room[1], width: 2 * wide * near, height: 2 * high * near})) node.style[name] = `${value * one}px`;
    return node;
  }
  fit() {
    const {dial, words, knob, keys} = this.layout;
    this.put($("radio-glass"), dial);
    this.put($("radio-words"), [words[0], words[1], DOTS[0] / 4, DOTS[1] / 4], -3.5);
    this.put($("radio-knob"), [...knob, 18, 18], 8);
    this.put($("radio-keys"), [keys[0], keys[1], keys[2] - 1.2, keys[3]]);
    this.songs();
    this.scale();
  }
  /** The card with the songs, and the kept tapes beside it. */
  songs() {
    const {floor, stack, view: [, , middle]} = this.layout;
    // Upright there is no box with a card: the songs are written on the desk below the set.
    if (!stack) { this.put($("radio-list"), [middle, floor + 32, 70, 22]); return; }
    this.put($("radio-list"), [stack - 1.5, floor - 86.9 - CARD[1] / 2 + CARD_TOP + ROWS * CARD_ROW / 2, 49, ROWS * CARD_ROW / 2], -15.6);
    this.put($("radio-stack"), [stack, floor - 26, 54, 26], 2);
  }
  /** Where the back of one of the three newest tapes is, and how far in front. */
  spine(i) { const {stack, floor} = this.layout; return stack && [stack + [0, 2.4, -1.8][i], floor - 8.45 - 17.25 * i, 51, 6.2, 2]; }
  back(node, i) {
    const box = this.spine(i);
    node.hidden = !box;
    if (!box) return;
    this.put(node, box, box[4]);
    for (const at of ["left", "top"]) node.style[at] = `${parseFloat(node.style[at]) - parseFloat($("radio-stack").style[at])}px`;
  }

  // ---- The scale ----
  get high() { return Math.max(HIGH, Math.ceil((this.stations.at(-1).bpm + 5) / 10) * 10); }
  /** Where a speed is on the scale, in pixels, and what speed is there. */
  at(bpm) { return MARGIN + (bpm - LOW) / (this.high - LOW) * (this.width - 2 * MARGIN); }
  from(x) { return LOW + (x - MARGIN) / (this.width - 2 * MARGIN) * (this.high - LOW); }
  /** A small one shows a part of the scale, which moves under the needle. */
  get long() { return this.width > $("radio-glass").clientWidth + 1; }
  /** A button for every station, which the pointer finds; on the keyboard the scale is one thing. */
  named() {
    return this.stations.map((station) => el("button", {type: "button", tabIndex: -1, dir: "auto"}, this.view.name(station)));
  }
  scale() {
    // A scene may print the names in the measure of its picture: `line` is the height of a row, `lines` how many there are.
    const box = {width: $("radio-glass").clientWidth, height: $("radio-glass").clientHeight}, base = box.height - 3, {line = 0, lines: most = 3} = this.layout.scale ?? {}, {one} = this.view.room, printed = line * one > 10.4;
    const lines = printed ? most : within(Math.floor((box.height - 30) / (line ? 14 : 17)), 1, 3), scale = $("radio-scale"), rows = Array(lines).fill(null), step = printed ? line * one : Math.min(25, (box.height - 32) / lines), names = this.names = this.named();
    this.width = box.width * lines < 2200 && !(printed && lines > 2) ? 4500 / lines : box.width;
    scale.style.setProperty("--line", printed ? `${step}px` : "");
    scale.replaceChildren(...names);
    const sizes = names.map((name) => name.offsetWidth), planned = () => placeNames(this.stations.map(({bpm}, i) => ({x: this.at(bpm), wide: sizes[i]})), lines, this.width - 8);
    let plan = planned(), marks = "";
    while (!plan && line && this.width < 9000) { this.width *= 1.2; plan = planned(); }      // long names need a longer scale
    for (let bpm = LOW; bpm <= this.high; bpm += 2) {
      const ten = bpm % 10 === 0, x = this.at(bpm);
      marks += `<path d="M${x} ${base - 14}v${ten ? -8 : -4}" stroke-width="${ten ? 1.3 : .8}" opacity="${ten ? .95 : .55}"/>`;
      if (bpm % 20 === 0) marks += figure(bpm, x, base - 11, .76);
    }
    scale.style.width = `${this.width}px`;
    scale.insertAdjacentHTML("afterbegin", `<svg>${marks}</svg>`);
    names.forEach((name, i) => { name.style.left = `${this.at(this.stations[i].bpm)}px`; });
    names.forEach((name, i) => {
      const x = this.at(this.stations[i].bpm), wide = sizes[i], turn = (one) => { one.name.dataset.side = "left"; one.from = one.x - one.wide; one.end = one.x; };
      const place = {name, x, wide, from: x, end: x + wide};
      let row = plan?.[i].row;
      if (plan ? plan[i].left : place.end > this.width - 8) turn(place);
      if (!plan) {
        // In the first row with room. Where there is none, a name before it goes to the left of its dot, or is cut short.
        row = rows.findIndex((last) => !last || last.end + GAP <= place.from);
        if (row < 0) {
          row = rows.findIndex((last) => last.from === last.x && last.x + GAP <= place.from && last.x - last.wide >= last.before + GAP);
          if (row >= 0) turn(rows[row]);
        }
        if (row < 0) {
          row = rows.reduce((best, last, k) => last.end < rows[best].end ? k : best, 0);
          rows[row].name.dataset.cut = "";
          rows[row].name.style.maxWidth = `${Math.max(16, place.from - rows[row].from - 4)}px`;
        }
      }
      place.before = rows[row]?.end ?? 0;
      rows[row] = place;
      name.style.top = `${(printed ? one : 3) + row * step}px`;
    });
  }
  /** Needle, knob and the part of the scale that is seen, wherever the dial is. */
  point(bpm) {
    const x = this.at(bpm), {dial} = this.layout, {room} = this.view;
    $("radio-scale").style.transform = this.long ? `translateX(${$("radio-glass").clientWidth / 2 - x}px)` : "";
    if (this.scene) Object.assign(this.scene, {needle: this.long ? dial[0] : dial[0] - dial[2] + x / room.one, turn: (bpm - 105) * this.degrees * Math.PI / 180});
  }
  /** What speed a click on the scale means. */
  hit(x) { return this.from(x - (this.long ? $("radio-glass").clientWidth / 2 - this.at(this.view.bpm) : 0)); }

  // ---- Every frame ----
  /** The line that is sung, or the title, on a display of dots: what is too long runs through it, a line in the time it is sung. */
  write(gone, title, line) {
    const {view} = this, {display} = view, {left, right, chosen, liked} = view.words ?? {}, size = display.measure(title), long = size > DOTS[0] && !view.calm;
    if (title !== this.running) { this.running = title; this.run = line ? -14 : -40; }
    const pace = line ? Math.max(26, (size - DOTS[0] + 14) / Math.max(.8, (line.end - line.start) * .7)) : 26;
    this.run = long ? (line ? Math.min(size - DOTS[0], this.run + gone * pace) : this.run + gone * pace) : line ? -14 : -40;
    const run = Math.max(0, Math.round(this.run)), key = JSON.stringify([title, left, right, chosen, liked, long && run]);
    if (key === this.written) return;
    if (long && !line && run > size + 44) this.run = -40;
    this.written = key;
    const from = display.draw({title, run, left, right, chosen, liked});
    this.scene.words(display.data);
    Object.assign($("radio-left").style, {left: `${from * 100 - 2}%`, width: `${(liked === null ? 100 : 91) - from * 100 + 2}%`});
    $("radio-time").style.left = "0";
  }
  /** Everything is drawn anew: another picture, or another language. */
  forget() { this.written = null; }
  /** What the scene has beside the tape, the needles and the cones, and what it is told of the sound. */
  move() {}
  /** Another song, or the same one liked. */
  show() {}
  /** Another scene is chosen: what these hands put on the page goes. */
  end() {}
}
