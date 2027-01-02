// What one sees of Radio: a faceplate in the colours of the station, the scale with its needle, the
// tape that turns as a real one does, and keys that stay down.
import {$, el, store, stored, whileHeld} from "/dom.js";
import {t, language} from "/i18n.js";
import {clock} from "/numbers.js";
import {nameOf} from "/spin-view.js";
import {lay} from "/radio.js";
import {bright, drawArt, drawLabel, lookOf} from "/radio-art.js";
import {PlainTape, Tape} from "/radio-tape.js";
import {Mechanism} from "/radio-noise.js";

const button = (...children) => el("button", {type: "button"}, ...children);
const within = (value, low, high) => Math.min(high, Math.max(low, value));
const calm = matchMedia("(prefers-reduced-motion: reduce)"), phone = matchMedia("(max-width:820px)");
const LOW = 50, HIGH = 160;            // of the scale, in beats per minute; faster stations make it longer
const MARGIN = 46;                     // pixels beside the scale
const ROWS = 3, GAP = 14;              // of the names on it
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
    this.light = [30, -18];
    this.noise = new Mechanism(() => Number(radio.page.volume.value) / Number(radio.page.volume.max || 1));
    this.build();
  }
  get hidden() { return $("radio").hidden; }
  get night() { return $("radio").dataset.night === "true"; }

  // ---- Opening and closing ----
  open() {
    if (this.hidden) this.from = document.activeElement;
    $("radio").hidden = false;
    document.body.classList.add("radio-shown");
    if (!this.tape) {
      try { this.tape = new Tape($("radio-tape")); } catch (error) {
        console.warn("Radio's picture", error);
        // A canvas that was asked for WebGL gives nothing else.
        const canvas = $("radio-tape").cloneNode();
        $("radio-tape").replaceWith(canvas);
        this.tape = new PlainTape(canvas);
      }
      this.paint();
    }
    const {radio} = this;
    if (!radio.station) { radio.station = radio.lastStation; radio.mix = radio.station.mix; }
    if (!radio.list) this.bpm = radio.station.bpm;
    this.scale();
    this.dress();
    this.show();
    this.run();
    $("radio-close").focus();
  }
  close() {
    this.shelf(false);
    this.noise.hiss(0);
    this.noise.whirr(false);
    this.rate = null;
    $("radio").hidden = true;
    document.body.classList.remove("radio-shown");
    if (this.radio.songs.length) this.radio.page.left?.();
    (this.from?.isConnected ? this.from : $("radio-open")).focus();
  }

  // ---- The scale ----
  get high() { return Math.max(HIGH, Math.ceil((this.stations.at(-1).bpm + 5) / 10) * 10); }
  at(bpm) { return MARGIN + (bpm - LOW) / (this.high - LOW) * (this.width - 2 * MARGIN); }
  scale() {
    const box = $("radio-glass").getBoundingClientRect(), base = box.height - 18;
    this.stations = this.radio.stations;
    this.width = phone.matches ? 1500 : box.width;
    let marks = "";
    for (let bpm = LOW; bpm <= this.high; bpm += 2) {
      const ten = bpm % 10 === 0, x = this.at(bpm);
      marks += `<path d="M${x} ${base - 15}v${ten ? -11 : -5}" stroke-width="${ten ? 1.4 : .8}" opacity="${ten ? .95 : .55}"/>`;
      if (bpm % 20 === 0) marks += figure(bpm, x, base - 9, .92);
    }
    const scale = $("radio-scale"), rows = Array(ROWS).fill(null), step = Math.min(26, (box.height - 66) / ROWS);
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
      name.style.top = `${12 + row * step}px`;
      return name;
    });
    this.point();
  }
  nearest(bpm = this.bpm) { return this.stations.reduce((best, one) => Math.abs(one.bpm - bpm) < Math.abs(best.bpm - bpm) ? one : best); }
  /** Needle, knob and names, wherever the dial is. */
  point() {
    const x = this.at(this.bpm), near = this.nearest(), off = Math.abs(near.bpm - this.bpm), glass = $("radio-glass");
    $("radio-scale").style.transform = phone.matches ? `translateX(${glass.clientWidth / 2 - x}px)` : "";
    glass.style.setProperty("--at", phone.matches ? "50%" : `${x}px`);
    $("radio-knob").style.setProperty("--turn", `${(this.bpm - 105) * DEGREES}deg`);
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
  get title() { return this.radio.list?.name ?? stationName(this.radio.station); }
  /** The colours and what is printed, for the station or the playlist in the deck. */
  dress() {
    const {radio, tape} = this, {list, side, station} = radio, {side: face} = radio.place;
    this.look = lookOf(list ? radio.origin(list.id) || list.id : station.id);
    const note = list ? t("spin.songs.count", {count: list.songs.length}) : new Intl.DateTimeFormat(language, {dateStyle: "medium"}).format().replace(/[\u200e\u200f]/g, "");
    this.face = face;
    tape.dress(this.look);
    tape.paint("art", drawArt(this.look));
    tape.paint("over", drawLabel(this.look, {title: this.title, note, side: face % 2 ? "B" : "A", minutes: Math.round(side / 30)}));
    const style = $("radio").style, {face: paint, ink, print} = this.look;
    style.setProperty("--radio-face", this.night ? `color-mix(in oklab,${paint},#050506 82%)` : paint);
    style.setProperty("--radio-ink", this.night ? `color-mix(in oklab,${bright(paint) > .2 ? paint : print[1]},#fff 60%)` : ink);
    this.stale = true;
  }
  async slide(frames, duration, easing) { if (!calm.matches) await $("radio-tape").animate(frames, {duration, easing, fill: "both"}).finished.catch(() => {}); }
  /** One tape comes out and another goes in. */
  async insert() {
    if (this.hidden) { this.show(); return; }
    const turn = this.inserting = Symbol("insert"), out = "translateY(-175%) translateZ(160px) rotateX(16deg)";
    this.show();
    this.noise.clunk(.5);
    await this.slide([{transform: "none"}, {transform: "translateY(-9%) translateZ(90px) rotateX(9deg)", offset: .35}, {transform: out}], 420, "cubic-bezier(.5,0,.9,.5)");
    if (this.inserting !== turn) return;
    this.shown = 0;
    this.dress();
    await this.slide([{transform: out}, {transform: "translateY(-5%) translateZ(70px) rotateX(7deg)", offset: .72}, {transform: "none"}], 560, "cubic-bezier(.15,.7,.3,1)");
    if (this.inserting !== turn) return;
    this.inserting = null;
    this.noise.clunk(1);
  }
  async turnOver() {
    const turn = this.inserting = Symbol("turn"), up = "translateZ(150px)";
    this.noise.clunk(.5);
    await this.slide([{transform: "none"}, {transform: `${up} rotateY(90deg)`}], 240, "ease-in");
    if (this.inserting !== turn) return;
    this.shown = this.radio.place.start;
    this.dress();
    await this.slide([{transform: `${up} rotateY(-90deg)`}, {transform: "none"}], 240, "ease-out");
    if (this.inserting !== turn) return;
    this.inserting = null;
    this.noise.clunk(1);
  }

  // ---- Every frame ----
  run() {
    cancelAnimationFrame(this.frame);
    let before = performance.now();
    const step = (now) => {
      if (this.hidden) return;
      this.frame = requestAnimationFrame(step);
      const gone = Math.min(.1, (now - before) / 1000);
      // Without movement once a second is enough to see where the tape is.
      if (calm.matches && gone < .1 && !this.stale && now - before < 1000) return;
      before = now;
      this.move(gone);
    };
    this.frame = requestAnimationFrame(step);
  }
  move(gone) {
    const {radio, tape} = this, {start, length} = radio.place, side = Math.max(radio.side, start + length);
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
    const lamp = tape.lamp + ((this.night ? 0 : 1) - tape.lamp) * Math.min(1, gone * 7), lit = [0, 1].map((i) => tape.light[i] + (this.light[i] - tape.light[i]) * .07);
    const still = !by && Math.abs(lamp - tape.lamp) < .002 && Math.abs(lit[0] - tape.light[0]) + Math.abs(lit[1] - tape.light[1]) < .02 && side === tape.side;
    if (still && !this.stale && tape.width === tape.canvas.clientWidth) return;
    this.stale = false;
    this.shown = within(this.shown + by, 0, side);
    Object.assign(tape, {lamp, light: lit, side, at: this.shown, width: tape.canvas.clientWidth});
    tape.marks = lay(radio.songs, radio.side).filter((one, i) => one.side === radio.place.side && one.start && i <= radio.at).map((one) => one.start);
    tape.wind(this.rate ? Math.sign(by) * gone * 22 : by);
    tape.draw();
  }

  // ---- The page ----
  /** From the player, many times a second. */
  time() {
    if (this.hidden) return;
    const {position, frontier} = this.radio.position, {radio} = this, {side, start, length} = radio.place, on = radio.songs.length > 0 && radio.at >= 0;
    const time = on && frontier ? `${clock(position)} / ${clock(length || frontier)}` : "";
    if ($("radio-time").textContent !== time) $("radio-time").textContent = time;
    const left = Math.max(1, Math.ceil((Math.max(radio.side, start + length) - start - position) / 60)), face = side % 2 ? "B" : "A";
    const rest = on ? t(radio.ending ? "radio.ending" : "radio.left", {side: face, count: left}) : "";
    if ($("radio-left").textContent !== rest) $("radio-left").textContent = rest;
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
    const say = radio.fault || (radio.on && !radio.sounding && (song || radio.ordering) ? t("spin.remixing") : "");
    $("radio-say").textContent = say;
    $("radio-say").hidden = !say;
    $("radio-now").hidden = !song;
    $("radio-like").setAttribute("aria-pressed", String(rating > 0));
    $("radio-left").setAttribute("aria-pressed", String(Boolean(radio.ending)));
    const kept = Boolean(radio.list || radio.kept.get(radio.tape));
    $("radio-keep").setAttribute("aria-pressed", String(kept));
    $("radio-keep").disabled = !song || Boolean(radio.list);
    $("radio-back").disabled = !radio.on || !song;
    $("radio-next").disabled = !radio.on || radio.last && !radio.writes && !radio.before.length;
    $("radio-flip").disabled = !song || Boolean(radio.list) && !lay(radio.songs, radio.side).some((one) => one.side === (side ^ 1));
    this.songs(writing);
    this.time();
  }
  /** The songs of this side around the one that is on, and that the next one is being written. */
  songs(writing) {
    const {radio} = this, places = lay(radio.songs, radio.side), {side} = radio.place;
    const all = radio.songs.map((song, index) => ({song, index})).filter(({index}) => places[index].side === side), at = all.findIndex(({index}) => index === radio.at);
    const from = within(at - 2, 0, Math.max(0, all.length - 5)), rows = all.slice(from, from + 5);
    const more = radio.on && radio.last && writing && radio.at >= 0 && rows.length < 5;
    const title = (song) => song.version?.song?.title || song.title || "…", long = (song) => song.length ? clock(song.length) : "";
    const key = JSON.stringify([rows.map(({song, index}) => [title(song), long(song), index === radio.at]), more, language]);
    if (key === this.listed) return;
    this.listed = key;
    $("radio-list").replaceChildren(...rows.map(({song, index}) => {
      const play = button(el("span", {dir: "auto"}, title(song)), el("span", {}, long(song)));
      if (index === radio.at) play.setAttribute("aria-current", "true");
      play.onclick = () => radio.replay(index);
      return el("li", {}, play);
    }), ...(more ? [el("li", {}, t("spin.next.due"))] : []));
  }
  waiting() { this.show(); }
  changed() {}
  /** What a song without words is called. */
  call(mix, place) { return `${this.title} #${place}`; }

  /** The drawer with the tapes that were kept: every playlist of the library. */
  shelf(open) {
    $("radio-shelf").hidden = !open;
    $("radio-tapes").setAttribute("aria-expanded", String(open));
    if (!open) return;
    const {radio} = this, lists = radio.page.playlists().filter((one) => one.songs.length);
    $("radio-spines").replaceChildren(...lists.map((list) => {
      const spine = button(el("span", {}, list.name), el("small", {}, String(list.songs.length))), {print: [paper, band, stripe]} = lookOf(radio.origin(list.id) || list.id);
      for (const [key, value] of Object.entries({"--paper": paper, "--band": band, "--stripe": stripe, "--text": bright(paper) > .5 ? "#17171a" : "#f6f3ea"})) spine.style.setProperty(key, value);
      spine.style.height = `${86 - list.name.length * 3 % 5}%`;
      spine.setAttribute("aria-label", `${list.name}, ${t("spin.songs.count", {count: list.songs.length})}`);
      spine.setAttribute("aria-current", String(radio.list?.id === list.id));
      spine.onclick = () => { this.shelf(false); radio.open(list); };
      return spine;
    }), ...(lists.length ? [] : [el("p", {}, t("radio.empty"))]));
    $("radio-spines").querySelector("button")?.focus();
  }
  lamp(on) {
    $("radio").dataset.night = String(!on);
    $("radio-lamp").setAttribute("aria-pressed", String(on));
    store("radio-lamp", String(on));
    if (this.look) this.dress();
  }
  /** The grain of the paint. */
  paint() {
    const canvas = el("canvas"), g = canvas.getContext("2d"), size = canvas.width = canvas.height = 220, dots = g.createImageData(size, size);
    for (let i = 0; i < dots.data.length; i += 4) { dots.data.fill(Math.random() > .5 ? 255 : 0, i, i + 3); dots.data[i + 3] = Math.random() * 11; }
    g.putImageData(dots, 0, 0);
    $("radio").style.setProperty("--radio-grain", `url(${canvas.toDataURL()})`);
  }

  build() {
    const {radio} = this, {page} = radio;
    this.lamp(stored("radio-lamp") !== "false");
    $("radio-open").onclick = () => this.open();
    $("radio-close").onclick = () => this.close();
    $("radio-lamp").onclick = () => { this.noise.clunk(.6); this.lamp(this.night); };
    $("radio").addEventListener("pointerdown", () => this.noise.wake(), {capture: true});
    for (const key of $("radio-keys").children) key.addEventListener("pointerdown", () => { if (!key.disabled) this.noise.clunk(.8); });
    $("radio-play").onclick = () => radio.toggle();
    $("radio-back").onclick = () => radio.back();
    $("radio-next").onclick = () => radio.advance();
    $("radio-flip").onclick = () => radio.flip();
    $("radio-keep").onclick = () => radio.keepTape(`${this.title} ${new Intl.DateTimeFormat(language, {dateStyle: "short"}).format()}`).catch((error) => page.problem(error.message));
    $("radio-like").onclick = () => { const song = page.active(); if (song) page.rate(song.id, song.song?.rating > 0 ? 0 : 1); };
    $("radio-left").onclick = () => { radio.ending = !radio.ending; this.show(); };
    $("radio-tapes").onclick = (event) => { event.stopPropagation(); this.shelf($("radio-shelf").hidden); };
    $("radio").addEventListener("click", (event) => { if (!$("radio-shelf").hidden && !event.target.closest("#radio-shelf")) this.shelf(false); });
    const glass = $("radio-glass"), knob = $("radio-knob"), perPixel = () => (this.high - LOW) / (this.width - 2 * MARGIN);
    this.drag(glass, (now, last) => (now.clientX - last.clientX) * (phone.matches ? -1 : 1) * perPixel(), (now) => {
      const name = this.names.findIndex((one) => document.elementsFromPoint(now.clientX, now.clientY).includes(one));
      const box = glass.getBoundingClientRect(), x = now.clientX - box.left - (phone.matches ? box.width / 2 - this.at(this.bpm) : 0);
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
    $("radio").addEventListener("pointermove", (event) => {
      const box = $("radio-tape").getBoundingClientRect(), x = (event.clientX - box.left) / box.width * 114 - 7, y = (event.clientY - box.top) / box.height * 78 - 7;
      this.light = [within(x, -50, 150) * .5 + 14, within(y, -60, 90) * .28 - 22];
    });
    // A button that was reached with the Tab key is pressed by the space bar, as everywhere.
    const pressed = (event) => Boolean(event.target.matches?.("#radio button:focus-visible"));
    addEventListener("keyup", (event) => { if (event.key === " " && !this.hidden && !pressed(event)) event.preventDefault(); });
    document.addEventListener("keydown", (event) => {
      if (this.hidden || document.querySelector("dialog[open]")) return;
      if (event.key === "Escape") { if ($("radio-shelf").hidden) this.close(); else this.shelf(false); return; }
      if (!$("radio-shelf").hidden || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === " ") { if (pressed(event)) return; event.preventDefault(); if (!event.repeat) { this.noise.clunk(.8); radio.toggle(); } return; }
      const step = {ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1}[event.key];
      if (step) { event.preventDefault(); this.beside(step); }
    });
    addEventListener("resize", () => { if (!this.hidden) { this.scale(); this.stale = true; } });
  }
}
