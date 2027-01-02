// What one sees of Radio: a radio-cassette at night in the light of the station, the scale with its
// needle, the tape that turns as a real one does, and keys that stay down. The picture is made by
// radio-scene.js; here is what it shows, and what one touches, which lies over it.
import {$, el, store, stored, whileHeld} from "/dom.js";
import {t, language} from "/i18n.js";
import {clock} from "/numbers.js";
import {nameOf} from "/spin-view.js";
import {COUNTS, lay} from "/radio.js";
import {bright, CARD_ROW, CARD_TOP, Display, lightOf, lookOf, Prints, ROWS} from "/radio-art.js";
import {CARD, DOTS, fit, pictures, Scene, TALL, WIDE} from "/radio-scene.js";
import {Mechanism} from "/radio-noise.js";
import {Drawer} from "/radio-tapes.js";
import {coverOf} from "/albums-art.js";
import {fill, Lit} from "/full-screen.js";

const button = (...children) => el("button", {type: "button"}, ...children);
const within = (value, low, high) => Math.min(high, Math.max(low, value));
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const LOW = 50, HIGH = 160;            // of the scale, in beats per minute; faster stations make it longer
const MARGIN = 40;                     // pixels beside the scale
const GAP = 10;                        // between the names on it
const DEGREES = 5.2;                   // the knob turns this far for one beat per minute
// Figures as they are engraved on instruments: one stroke with round ends.
const FIGURES = ["M1 3a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0z", "M2 2.2 4.5 0v12", "M1 3a3 3 0 0 1 6 0c0 3-6 5.5-6 9h6", "M1.2 2A3 3 0 1 1 4 6a3 3 0 1 1-3 4", "M5.5 12V0L.8 8.5H7.2", "M6.5 0H1.8L1.4 5.2A3.3 3.3 0 1 1 1 10",
  "M6.2 1A3 3 0 0 0 1 3v6a3 3 0 1 0 3-3 3 3 0 0 0-3 3", "M1 0h6L3 12", "M4 6a3 3 0 1 1 0-6 3 3 0 0 1 0 6 3 3 0 1 0 0 6 3 3 0 0 0 0-6", "M1.8 11A3 3 0 0 0 7 9V3a3 3 0 1 0-3 3 3 3 0 0 0 3-3"];
const figure = (value, x, y, size) => {
  const text = String(value), wide = text.length * 9 - 1;
  return [...text].map((one, i) => `<path transform="translate(${x + (i * 9 - wide / 2) * size} ${y}) scale(${size})" d="${FIGURES[one]}" stroke-width="${1.15 / size}"/>`).join("");
};
export const stationName = ({id, own, mix}) => own ? (mix.parts.length ? mix.parts.slice(0, 2).map(nameOf).join(" · ") : t("spin.custom")) : t(`spin.preset.${id}`);

export class RadioView {
  constructor(radio) {
    this.radio = radio;
    this.bpm = 105;              // where the needle stands
    this.shown = 0;              // how far the tape is wound in the picture
    this.turning = 0;            // how fast the reels turn, from 0 to 1
    this.usual = 0;              // the bass of the last half second
    this.room = {one: 3, room: [0, 0]};
    this.prints = new Prints();
    this.display = new Display();
    this.noise = new Mechanism(() => Number(radio.page.volume.value) / Number(radio.page.volume.max || 1));
    this.drawer = new Drawer(this, stationName);
    this.screen = new Lit();
    this.build();
  }
  get hidden() { return $("radio").hidden; }
  get layout() { return innerWidth < innerHeight * 1.1 ? TALL : WIDE; }

  // ---- Opening and closing ----
  open() {
    if (this.hidden) this.from = document.activeElement;
    $("radio").hidden = false;
    document.body.classList.add("radio-shown");
    const {radio} = this;
    if (!radio.station) { radio.station = radio.lastStation; radio.mix = radio.station.mix; }
    if (!radio.list) this.bpm = radio.station.bpm;
    this.dress();
    this.fit();
    this.show();
    this.start().catch((error) => { console.warn("Radio's picture", error); });
    $("radio-close").focus();
  }
  /** The picture is made anew each time Radio opens, so that the graphics card has its memory back in between. */
  async start() {
    const {layout} = this, turn = this.starting = Symbol("start"), images = await pictures(layout);
    if (this.starting !== turn || this.hidden) return;
    const fresh = () => { const old = $("radio-scene"), canvas = old.cloneNode(); old.replaceWith(canvas); return canvas; };
    let canvas = fresh(), scene;
    try { scene = new Scene(canvas); } catch (error) {
      console.warn("Radio without WebGL", error);
      const {Still} = await import("/radio-still.js");
      if (this.starting !== turn || this.hidden) return;
      scene = new Still(canvas = fresh());
    }
    scene.arrange(layout, images);
    canvas.addEventListener("webglcontextlost", () => { if (this.scene === scene) { this.scene = null; setTimeout(() => { if (!this.hidden) this.start().catch(console.warn); }, 800); } });
    this.scene = scene;
    this.printed = this.written = null;
    this.dress();
    this.show();
    scene.ease(1);
    this.point();
    $("radio").dataset.ready = "true";
    this.run();
  }
  close() {
    this.shelf(false);
    this.full(false);
    this.noise.hiss(0);
    this.noise.whirr(false);
    this.rate = null;
    this.starting = null;
    const {scene} = this;
    this.scene = null;
    scene?.end();
    $("radio").hidden = true;
    $("radio").dataset.ready = "false";
    document.body.classList.remove("radio-shown");
    if (this.radio.songs.length && !this.radio.list) this.radio.page.left?.();
    (this.from?.isConnected ? this.from : $("radio-open")).focus();
  }

  // ---- Full screen ----
  /** The whole screen. What lies over the picture steps aside until somebody moves. */
  full(on = !this.whole) {
    if (Boolean(this.whole) === on) return;
    this.whole = on;
    fill(on, () => this.whole);
    this.screen.keep(on);
    $("radio-full").title = t(on ? "score.exit_fullscreen" : "score.fullscreen");
    $("radio-full").setAttribute("aria-label", $("radio-full").title);
    this.touched();
  }
  touched() {
    clearTimeout(this.resting);
    delete $("radio").dataset.still;
    if (this.whole) this.resting = setTimeout(() => {
      if (this.drawer.shown || !this.radio.on || !this.radio.page.playing() || document.querySelector("dialog[open]")) { this.touched(); return; }
      document.activeElement?.blur?.();
      $("radio").dataset.still = "true";
    }, 2600);
  }

  // ---- Where things are ----
  /** Puts what one touches over its picture. */
  fit() {
    const {layout} = this, {eye, dial, words, knob, keys, floor, stack, view} = layout, {one, room, alone} = this.room = fit(layout, innerWidth, innerHeight);
    const put = (node, [x, y, wide, high], z = 0) => {
      const near = eye[2] / (eye[2] - z), left = eye[0] + (x - wide - eye[0]) * near, top = eye[1] + (y - high - eye[1]) * near;
      for (const [name, value] of Object.entries({left: left - room[0], top: top - room[1], width: 2 * wide * near, height: 2 * high * near})) node.style[name] = `${value * one}px`;
    };
    $("radio").style.setProperty("--mm", `${one}px`);
    put($("radio-glass"), dial);
    put($("radio-words"), [words[0], words[1], DOTS[0] / 4, DOTS[1] / 4], -3.5);
    put($("radio-knob"), [...knob, 18, 18], 8);
    put($("radio-keys"), [keys[0], keys[1], keys[2] - 1.2, keys[3]]);
    $("radio").dataset.tall = String(layout === TALL);
    $("radio").dataset.alone = String(alone);
    if (this.scene && this.scene.layout !== layout) this.start().catch(console.warn);
    // Upright there is no box with a card: the songs are written on the desk below the set.
    if (!stack) { put($("radio-list"), [view[2], floor + 32, 70, 22]); this.scale(); return; }
    put($("radio-list"), [stack - 1.5, floor - 86.9 - CARD[1] / 2 + CARD_TOP + ROWS * CARD_ROW / 2, 49, ROWS * CARD_ROW / 2], -15.6);
    this.putBack = (node, i) => put(node, [stack + [0, 2.4, -1.8][i], floor - 8.45 - 17.25 * i, 51, 6.2], 2);
    put($("radio-stack"), [stack, floor - 26, 54, 26], 2);
    this.scale();
  }

  // ---- The scale ----
  get high() { return Math.max(HIGH, Math.ceil((this.stations.at(-1).bpm + 5) / 10) * 10); }
  at(bpm) { return MARGIN + (bpm - LOW) / (this.high - LOW) * (this.width - 2 * MARGIN); }
  scale() {
    const box = {width: $("radio-glass").clientWidth, height: $("radio-glass").clientHeight}, base = box.height - 3;
    this.stations = this.radio.stations;
    const lines = within(Math.floor((box.height - 30) / 17), 1, 3);
    this.width = box.width * lines < 2200 ? 4500 / lines : box.width;        // a small one shows a part, and moves under the needle
    let marks = "";
    for (let bpm = LOW; bpm <= this.high; bpm += 2) {
      const ten = bpm % 10 === 0, x = this.at(bpm);
      marks += `<path d="M${x} ${base - 14}v${ten ? -8 : -4}" stroke-width="${ten ? 1.3 : .8}" opacity="${ten ? .95 : .55}"/>`;
      if (bpm % 20 === 0) marks += figure(bpm, x, base - 11, .76);
    }
    const scale = $("radio-scale"), rows = Array(lines).fill(null), step = Math.min(25, (box.height - 32) / lines);
    scale.style.width = `${this.width}px`;
    scale.innerHTML = `<svg>${marks}</svg>`;
    this.names = this.stations.map((station) => {
      const name = button(stationName(station)), x = this.at(station.bpm);
      name.tabIndex = -1;
      name.dir = "auto";
      name.style.left = `${x}px`;
      scale.append(name);
      const wide = name.offsetWidth, turn = (one) => { one.name.dataset.side = "left"; one.from = one.x - one.wide; one.end = one.x; };
      const place = {name, x, wide, from: x, end: x + wide};
      // Near the right edge the name stands to the left of its dot.
      if (place.end > this.width - 8) turn(place);
      const fits = (last) => !last || last.end + GAP <= place.from;
      // In the first row with room. Where there is none, a name before it goes to the left of its dot, or is cut short.
      let row = rows.findIndex(fits);
      if (row < 0) {
        row = rows.findIndex((last) => last.from === last.x && last.x + GAP <= place.from && last.x - last.wide >= last.before + GAP);
        if (row >= 0) turn(rows[row]);
      }
      if (row < 0) {
        row = rows.reduce((best, last, i) => last.end < rows[best].end ? i : best, 0);
        rows[row].name.dataset.cut = "";
        rows[row].name.style.maxWidth = `${Math.max(16, place.from - rows[row].from - 4)}px`;
      }
      place.before = rows[row]?.end ?? 0;
      rows[row] = place;
      name.style.top = `${3 + row * step}px`;
      return name;
    });
    this.point();
  }
  nearest(bpm = this.bpm) { return this.stations.reduce((best, one) => Math.abs(one.bpm - bpm) < Math.abs(best.bpm - bpm) ? one : best); }
  get long() { return this.width > $("radio-glass").clientWidth + 1; }
  /** Needle, knob and names, wherever the dial is. */
  point() {
    const x = this.at(this.bpm), near = this.nearest(), off = Math.abs(near.bpm - this.bpm), glass = $("radio-glass"), {dial} = this.layout;
    $("radio-scale").style.transform = this.long ? `translateX(${glass.clientWidth / 2 - x}px)` : "";
    if (this.scene) Object.assign(this.scene, {needle: this.long ? dial[0] : dial[0] - dial[2] + x / this.room.one, turn: (this.bpm - 105) * DEGREES * Math.PI / 180});
    this.stale = true;
    this.names.forEach((name, i) => name.setAttribute("aria-current", String(off < .6 && this.stations[i] === near)));
    glass.setAttribute("aria-valuemin", LOW);
    glass.setAttribute("aria-valuemax", this.high);
    glass.setAttribute("aria-valuenow", Math.round(this.bpm));
    glass.setAttribute("aria-valuetext", stationName(near));
    this.noise.hiss(this.moving ? Math.min(1, off / 2) : 0);
  }
  glide(bpm) {
    cancelAnimationFrame(this.gliding);
    const from = this.bpm, begun = performance.now(), last = calm.matches ? 1 : Math.min(700, 220 + Math.abs(bpm - from) * 14);
    this.moving = true;
    const step = (now) => {
      const part = within((now - begun) / last, 0, 1);
      this.bpm = from + (bpm - from) * (1 - (1 - part) ** 3);
      if (part === 1) this.moving = false;
      this.point();
      if (part < 1) this.gliding = requestAnimationFrame(step); else this.settle();
    };
    this.gliding = requestAnimationFrame(step);
  }
  /** Between two stations the needle goes to the nearer one. */
  settle() {
    const station = this.nearest();
    if (Math.abs(station.bpm - this.bpm) > .01) { this.glide(station.bpm); return; }
    this.moving = false;
    this.point();
    this.radio.tune(station);
  }
  beside(step) {
    const near = this.stations.indexOf(this.nearest(this.wanted ?? this.bpm)), next = this.stations[within(near + step, 0, this.stations.length - 1)];
    this.wanted = next.bpm;      // keys pressed quickly count from where the needle is going
    clearTimeout(this.forgetting);
    this.forgetting = setTimeout(() => { this.wanted = null; this.glide(next.bpm); }, 180);
    cancelAnimationFrame(this.gliding);
    this.bpm = next.bpm;
    this.point();
  }
  drag(node, move, tap) {
    node.onpointerdown = (event) => {
      if (event.button) return;
      cancelAnimationFrame(this.gliding);
      let last = event, far = 0;
      const moved = () => far > 4;
      whileHeld(event, (now) => {
        far += Math.abs(now.clientX - last.clientX) + Math.abs(now.clientY - last.clientY);
        if (moved()) { this.moving = true; this.bpm = within(this.bpm + move(now, last), LOW, this.high); this.point(); }
        last = now;
      }, (now) => { if (moved()) this.settle(); else if (now.type === "pointerup") tap?.(now); });
    };
  }

  // ---- The tape ----
  get title() { const {list, station} = this.radio; return list?.label ?? list?.name ?? stationName(station); }
  /** The light, and what is printed, for the station or the playlist in the deck. */
  dress() {
    const {radio, scene} = this, {list, station} = radio, light = this.look = lookOf(list ? list.print || list.id : station.id);
    this.face = radio.place.side;
    const {style} = $("radio"), mood = lightOf(light, this.lit);
    scene?.dress(mood, light);
    const {words: [words], dial: [dial]} = light.light;
    for (const [name, colour] of Object.entries({"--radio-words": words, "--radio-dial": dial, "--radio-scale": `color-mix(in srgb,${dial},#fff 34%)`})) style.setProperty(name, colour);
    this.printed = null;
    this.print();
  }
  /** The cover of the album in the deck, as soon as it is there. */
  picture(list) {
    const address = list ? coverOf(list) : "";
    if (address && this.cover?.address !== address) {
      const image = new Image();
      this.cover = {address, image};
      image.onload = () => { if (this.cover.image === image && !this.hidden) this.print(); };
      image.src = address;
    }
    return address && this.cover.image.naturalWidth ? this.cover.image : null;
  }
  /** The sticker, the card and the backs of the newest tapes. The scene gets them when one of them has changed. */
  print() {
    const {radio, prints, look} = this, {list, side} = radio, face = this.face % 2 ? "B" : "A", {title} = this;
    const note = list && !list.reel ? t("spin.songs.count", {count: list.songs.length}) : new Intl.DateTimeFormat(language, {dateStyle: "medium"}).format(list?.reel.made).replace(/[\u200e\u200f]/g, "");
    const kept = (radio.page.playlists?.() ?? []).filter((one) => one.songs.length).slice(-3), tapes = [null, null, null, ...kept].slice(-3), rows = this.rows ?? [];      // the newest, beside the set
    const key = JSON.stringify([Boolean(this.picture(list)), title, note, face, side, rows, tapes.map((one) => one && [one.id, one.name]), language]);
    if (key === this.printed) return;
    this.printed = key;
    prints[list && !list.reel ? "sticker" : "blank"](look, {picture: this.picture(list), title, note, side: face, minutes: Math.round(side / 30)});
    prints.card(look, {title, side: face, rows});
    prints.backs(tapes.map((one) => one && {name: one.name, look: lookOf(one.print || one.id)}));
    this.scene?.picture("prints", prints.canvas);
    $("radio-stack").replaceChildren(...tapes.flatMap((one, i) => {
      if (!one) return [];
      const back = button(one.name);
      back.onclick = () => radio.open(one);
      this.putBack?.(back, i);
      for (const at of ["left", "top"]) back.style[at] = `${parseFloat(back.style[at]) - parseFloat($("radio-stack").style[at])}px`;
      return [back];
    }));
    this.stale = true;
  }
  /** Moves the tape in the picture: how far up it is, in millimetres, and how far it is turned. */
  async slide(from, to, duration, ease) {
    const begun = performance.now(), turn = this.inserting;
    for (let part = calm.matches ? 1 : 0; ; ) {
      if (this.scene) this.scene.slide = from.map((value, i) => value + (to[i] - value) * ease(part));
      this.stale = true;
      if (part === 1 || this.inserting !== turn) return;
      await new Promise(requestAnimationFrame);
      part = within((performance.now() - begun) / duration, 0, 1);
    }
  }
  /** One tape comes out and another goes in. */
  async insert() {
    if (this.hidden) { this.show(); return; }
    const turn = this.inserting = Symbol("insert");
    this.show();
    this.noise.clunk(.5);
    await this.slide([0, 1], [-74, 1], 360, (part) => part ** 2.4);
    if (this.inserting !== turn) return;
    this.shown = 0;
    this.dress();
    this.show();
    await this.slide([-74, 1], [0, 1], 460, (part) => 1 - (1 - part) ** 3);
    if (this.inserting !== turn) return;
    this.inserting = null;
    this.noise.clunk(1);
  }
  async turnOver() {
    const turn = this.inserting = Symbol("turn");
    this.noise.clunk(.5);
    await this.slide([0, 1], [0, .02], 220, (part) => 1 - Math.cos(part * Math.PI / 2));
    if (this.inserting !== turn) return;
    this.shown = this.radio.place.start;
    this.dress();
    await this.slide([0, .02], [0, 1], 260, (part) => Math.sin(part * Math.PI / 2));
    if (this.inserting !== turn) return;
    this.inserting = null;
    this.noise.clunk(1);
  }

  // ---- Every frame ----
  run() {
    cancelAnimationFrame(this.frame);
    let before = performance.now();
    const step = (now) => {
      if (this.hidden || !this.scene) return;
      this.frame = requestAnimationFrame(step);
      const gone = (now - before) / 1000;
      // Thirty pictures in a second are enough; without movement one is, unless something has changed.
      if (gone < .03 || calm.matches && !this.stale && gone < 1) return;
      before = now;
      this.move(Math.min(.1, gone));
    };
    this.frame = requestAnimationFrame(step);
  }
  move(gone) {
    const {radio, scene} = this, {page} = radio, {start, length} = radio.place, side = Math.max(radio.side, start + length);
    const sounding = radio.on && radio.sounding && radio.position.state === "playing";
    const speed = this.turning + ((sounding ? 1 : 0) - this.turning) * Math.min(1, gone * 9);
    this.turning = speed < .002 ? 0 : speed;
    const wanted = start + (radio.on || radio.songs.length ? radio.position.position : 0), behind = wanted - this.shown;
    let by = this.turning * gone;
    // A jump winds the tape there, and the reels turn as far.
    if (!this.inserting && Math.abs(behind) > 2) {
      this.rate ??= Math.max(260, Math.abs(behind) * 1.6);
      by = calm.matches ? behind : Math.sign(behind) * Math.min(Math.abs(behind), this.rate * gone);
      this.noise.whirr(true);
    } else if (this.rate) { this.rate = null; this.noise.whirr(false); this.noise.clunk(.7); } else if (!this.inserting && this.turning) by = within(by + behind * .05, 0, gone * 2);
    this.stale = false;
    this.shown = within(this.shown + by, 0, side);
    Object.assign(scene, {side, at: this.shown, marks: lay(radio.songs, radio.side).filter((one, i) => one.side === radio.place.side && one.start && i <= radio.at).map((one) => one.start)});
    scene.wind(this.rate ? Math.sign(by) * gone * 22 : by);
    // The needles have the weight of real ones: a third of a second to where they belong.
    const loud = sounding && page.levels?.() || [-60, -60], quick = calm.matches ? 1 : Math.min(1, gone * 7.5);
    scene.levels = scene.levels.map((now, i) => now + (within(loud[i] + 13, -40, 3.4) - now) * quick);
    scene.beat = within((scene.levels[0] + 16) / 16, 0, 1);
    // The cones go out with every stroke of the bass and fall back more slowly.
    const bass = sounding ? page.beat?.() ?? 0 : 0, stroke = within((bass - this.usual - .02) * 5, 0, 1) * .8 + bass * .25;
    this.usual += (bass - this.usual) * Math.min(1, gone * 2.2);
    scene.push = calm.matches ? 0 : Math.max(stroke, scene.push * Math.exp(-gone * 13));
    scene.time += calm.matches ? 0 : gone;
    scene.power += (1 - scene.power) * (calm.matches ? 1 : Math.min(1, gone * 2.6));
    scene.ease(calm.matches ? 1 : Math.min(1, gone * (this.switched > performance.now() ? 11 : 2.4)));
    // Keys go down quickly and come back.
    for (const [i, key] of [...$("radio-keys").children].entries()) {
      const goal = key === this.held || key.getAttribute("aria-pressed") === "true" || key.getAttribute("aria-expanded") === "true" ? 1 : 0, now = scene.down[i], next = Math.abs(goal - now) < .01 ? goal : now + (goal - now) * Math.min(1, gone * 26);
      if (next !== now) { scene.down[i] = next; key.style.setProperty("--down", next.toFixed(2)); this.stale = true; }
    }
    this.write(gone);
    scene.draw();
  }
  /** The line that is sung, or the title. What is too long runs through the display, a line in the time it is sung. */
  write(gone) {
    const {display, radio} = this, {left, right, chosen, liked, said} = this.words ?? {}, line = !said && radio.lyrics && radio.on && radio.sounding ? radio.page.line?.(radio.position.position) : null;
    const title = line?.text ?? this.words?.title ?? "", size = display.measure(title), long = size > DOTS[0] && !calm.matches;
    if (title !== this.running) { this.running = title; this.run_ = line ? -14 : -40; }
    const pace = line ? Math.max(26, (size - DOTS[0] + 14) / Math.max(.8, (line.end - line.start) * .7)) : 26;
    this.run_ = long ? (line ? Math.min(size - DOTS[0], this.run_ + gone * pace) : this.run_ + gone * pace) : line ? -14 : -40;
    const run = Math.max(0, Math.round(this.run_)), key = JSON.stringify([title, left, right, chosen, liked, long && run]);
    if (key === this.written) return;
    if (long && !line && run > size + 44) this.run_ = -40;
    this.written = key;
    const from = display.draw({title, run, left, right, chosen, liked});
    this.scene.words(display.data);
    Object.assign($("radio-left").style, {left: `${from * 100 - 2}%`, width: `${(liked === null ? 100 : 91) - from * 100 + 2}%`});
    $("radio-time").style.left = "0";
  }

  // ---- The page ----
  /** From the player, many times a second. */
  time() {
    if (this.hidden) return;
    const {position, frontier} = this.radio.position, {radio} = this, {side, start, length} = radio.place, on = radio.songs.length > 0 && radio.at >= 0;
    const time = on && frontier ? `${clock(position)} / ${clock(length || frontier)}` : "";
    if ($("radio-time").textContent !== time) $("radio-time").textContent = time;
    const left = Math.max(1, Math.ceil((Math.max(radio.side, start + length) - start - position) / 60)), face = side % 2 ? "B" : "A";
    // A tape of songs has sides, one that is recorded gets as many songs as were wanted.
    const rest = !on ? "" : radio.list ? t(radio.ending ? "radio.ending" : "radio.left", {side: face, count: left}) : t("radio.count", {at: radio.at + 1, count: radio.limit || "∞"});
    if ($("radio-left").textContent !== rest) $("radio-left").textContent = rest;
    if (this.words) Object.assign(this.words, {left: time, right: rest, chosen: Boolean(radio.ending)});
    const playing = String(radio.on && radio.page.playing());
    if ($("radio-play").getAttribute("aria-pressed") !== playing) $("radio-play").setAttribute("aria-pressed", playing);
  }
  show() {
    const {radio} = this, {page} = radio;
    $("radio-open").dataset.on = String(radio.on);
    page.ahead?.(radio.due ? "due" : radio.next?.audible ? "ready" : radio.next ? "writing" : "");
    if (this.hidden || !radio.station) return;
    const song = radio.current, active = radio.on && song ? page.active() : null, rating = active?.song?.rating;
    const {side} = radio.place;
    if (song && !this.inserting && this.face !== undefined && side !== this.face) { if (Math.floor(side / 2) === Math.floor(this.face / 2)) this.turnOver(); else this.insert(); }
    const title = song ? active?.song?.title || song.version?.song?.title || song.title || "" : this.title;
    if ($("radio-song").textContent !== title) $("radio-song").textContent = title;
    const writing = radio.ordering || radio.next && !radio.next.audible || radio.busy;
    // What is needed for the lyrics is said once, when it is found missing.
    if (radio.missing && !this.need && song?.id === radio.lacking) { this.need = stored("radio-need") ? 1 : performance.now() + 9000; store("radio-need", "true"); }
    $("radio-lyrics").setAttribute("aria-pressed", String(radio.lyrics && !radio.missing));
    const say = radio.fault || (radio.missing && performance.now() < this.need ? radio.missing : "") || (radio.on && !radio.sounding && (song || radio.ordering) ? t("spin.remixing") : "");
    if ($("radio-say").textContent !== say) $("radio-say").textContent = say;
    $("radio-now").hidden = !song;
    this.words = {said: Boolean(say), title: say || title, left: "", right: "", chosen: false, liked: song ? rating > 0 : null};
    $("radio-like").setAttribute("aria-pressed", String(rating > 0));
    $("radio-left").setAttribute("aria-pressed", String(Boolean(radio.ending)));
    $("radio-left").title = radio.list ? "" : t("radio.count.title");
    $("radio-auto").setAttribute("aria-pressed", String(radio.on && !radio.list && !(radio.filled && !radio.last)));
    $("radio").dataset.tape = String(Boolean(radio.list));
    $("radio-back").disabled = !radio.on || !song;
    $("radio-next").disabled = !radio.on || radio.ends;
    $("radio-flip").disabled = !song || Boolean(radio.list || radio.filled) && !lay(radio.songs, radio.side).some((one) => one.side === (side ^ 1));
    this.songs(writing);
    this.time();
  }
  /** The songs of this side around the one that is on, and that the next one is being written. */
  songs(writing) {
    const {radio} = this, places = lay(radio.songs, radio.side), {side} = radio.place;
    const all = radio.songs.map((song, index) => ({song, index})).filter(({index}) => places[index].side === side), at = all.findIndex(({index}) => index === radio.at);
    const from = within(at - 2, 0, Math.max(0, all.length - ROWS)), shown = all.slice(from, from + ROWS);
    const rows = shown.map(({song, index}) => ({title: song.version?.song?.title || song.title || "…", length: song.length ? clock(song.length) : "", on: index === radio.at}));
    if (radio.on && radio.last && writing && radio.at >= 0 && rows.length < ROWS) rows.push({title: t("spin.next.due"), length: ""});
    const key = JSON.stringify([rows, shown.map(({index}) => index), language]);
    if (key !== this.listed) {
      this.listed = key;
      this.rows = rows;
      $("radio-list").replaceChildren(...rows.map(({title, length, on}, i) => {
        if (!shown[i]) return el("li", {}, el("span", {}, title));
        const play = button(el("span", {dir: "auto"}, title), el("span", {}, length));
        if (on) play.setAttribute("aria-current", "true");
        play.onclick = () => radio.replay(shown[i].index);
        return el("li", {}, play);
      }));
    }
    this.print();
  }
  waiting() { this.show(); }
  changed() {}
  /** What a song without words is called. */
  call(mix, place) { return `${this.title} #${place}`; }

  /** The drawer with the tapes. */
  shelf(open) {
    if (open) this.drawer.open(); else if (this.drawer.shown) this.drawer.close(); else return;
    // The picture goes up, so that one sees the deck and its keys above the drawer.
    const {keys} = this.layout, {one, room} = this.room, low = (keys[1] + keys[3] - room[1]) * one + 14, free = innerHeight - $("radio-shelf").offsetHeight;
    $("radio").style.setProperty("--up", `${open ? Math.round(within(low - free, 0, innerHeight - free)) : 0}px`);
  }
  /** The lamp on the desk. Without it the set, the neon and the city are the light. */
  lamp(on) {
    this.lit = on;
    this.switched = performance.now() + 500;
    $("radio-lamp").setAttribute("aria-pressed", String(on));
    store("radio-lamp", String(on));
    if (this.look) this.dress();
  }

  build() {
    const {radio} = this, {page} = radio;
    this.lamp(stored("radio-lamp") !== "false");
    $("radio-open").onclick = () => this.open();
    $("radio-close").onclick = () => this.close();
    $("radio-lyrics").setAttribute("aria-pressed", String(this.radio.lyrics));
    $("radio-lyrics").onclick = () => { const {radio} = this; this.noise.clunk(.5); this.need = 0; store("radio-need", ""); radio.sing(!radio.lyrics || Boolean(radio.missing)); this.show(); };
    $("radio-lamp").onclick = () => { this.noise.clunk(.6); this.lamp(!this.lit); };
    $("radio").addEventListener("pointerdown", () => this.noise.wake(), {capture: true});
    for (const key of $("radio-keys").children) key.addEventListener("pointerdown", () => { if (!key.disabled) { this.held = key; this.noise.clunk(.8); } });
    for (const end of ["pointerup", "pointercancel"]) addEventListener(end, () => { this.held = null; });
    $("radio-play").onclick = () => radio.toggle();
    $("radio-back").onclick = () => radio.back();
    $("radio-next").onclick = () => radio.advance();
    $("radio-flip").onclick = () => radio.flip();
    $("radio-auto").onclick = () => radio.auto();
    $("radio-like").onclick = () => { const song = page.active(); if (song) page.rate(song.id, song.song?.rating > 0 ? 0 : 1); };
    $("radio-left").onclick = () => {
      if (radio.list) { radio.ending = !radio.ending; this.show(); return; }
      const fits = COUNTS.filter((count) => !count || count >= radio.songs.length);
      radio.count(fits[(fits.indexOf(radio.limit) + 1) % fits.length]);
    };
    $("radio-tapes").onclick = (event) => { event.stopPropagation(); this.shelf($("radio-shelf").hidden); };
    $("radio").addEventListener("click", (event) => { if (this.drawer.shown && !event.target.closest("#radio-shelf,#radio-keys,#radio-glass,#radio-knob")) this.shelf(false); });
    $("radio-full").onclick = () => this.full();
    for (const name of ["pointermove", "pointerdown", "keydown"]) $("radio").addEventListener(name, () => { if (this.whole) this.touched(); });
    document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) this.full(false); });
    document.addEventListener("visibilitychange", () => { if (this.whole && !document.hidden) this.screen.keep(true); });
    const glass = $("radio-glass"), knob = $("radio-knob"), perPixel = () => (this.high - LOW) / (this.width - 2 * MARGIN);
    this.drag(glass, (now, last) => (now.clientX - last.clientX) * (this.long ? -1 : 1) * perPixel(), (now) => {
      const name = this.names.findIndex((one) => document.elementsFromPoint(now.clientX, now.clientY).includes(one));
      const box = glass.getBoundingClientRect(), x = now.clientX - box.left - (this.long ? box.width / 2 - this.at(this.bpm) : 0);
      this.glide((name >= 0 ? this.stations[name] : this.nearest(LOW + (x - MARGIN) * perPixel())).bpm);
    });
    this.drag(knob, (now, last) => {
      const box = knob.getBoundingClientRect(), angle = (event) => Math.atan2(event.clientY - box.top - box.height / 2, event.clientX - box.left - box.width / 2);
      const turn = (angle(now) - angle(last) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
      return turn * 180 / Math.PI / DEGREES;
    });
    let rolling;
    for (const node of [glass, knob]) node.addEventListener("wheel", (event) => {
      event.preventDefault();
      cancelAnimationFrame(this.gliding);
      this.moving = true;
      this.bpm = within(this.bpm + (event.deltaY + event.deltaX) * .03, LOW, this.high);
      this.point();
      clearTimeout(rolling);
      rolling = setTimeout(() => this.settle(), 260);
    }, {passive: false});
    // A button that was reached with the Tab key is pressed by the space bar, as everywhere.
    const pressed = (event) => Boolean(event.target.matches?.("#radio button:focus-visible"));
    addEventListener("keyup", (event) => { if (event.key === " " && !this.hidden && !pressed(event)) event.preventDefault(); });
    document.addEventListener("keydown", (event) => {
      if (this.hidden || document.querySelector("dialog[open]")) return;
      if (event.key === "Escape") { if (this.drawer.shown) this.shelf(false); else if (this.whole) this.full(false); else this.close(); return; }
      if (this.drawer.shown || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.code === "KeyF") { if (!event.repeat) this.full(); return; }
      if (event.key === " ") { if (pressed(event)) return; event.preventDefault(); if (!event.repeat) { this.noise.clunk(.8); radio.toggle(); } return; }
      const step = {ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1}[event.key];
      if (step) { event.preventDefault(); this.beside(step); }
    });
    addEventListener("resize", () => { if (!this.hidden) { this.shelf(false); this.fit(); this.printed = null; this.print(); } });
  }
}
