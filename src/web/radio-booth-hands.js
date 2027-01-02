// What one touches and reads in the DJ booth: real words on its screens instead of a display of dots, the
// song that follows on the second player, and the knobs of the mixer, which set the tone of the page.
import {$, el, whileHeld} from "/dom.js";
import {t} from "/i18n.js";
import {clock} from "/numbers.js";
import {ROWS} from "/radio-art.js";
import {Hands as Plain, within} from "/radio-hands.js";
import {FADERS, reading} from "/tone-panel.js";

const SCREEN = -1.8;         // how far the screens lie below the plates
const REACH = 170;           // pixels the pointer goes from one end of a knob to the other
const SMALLEST = 8;          // pixels of a letter

/** How wide the words in it are, also where they are cut off. */
function wide(node) { const range = document.createRange(); range.selectNodeContents(node); return range.getBoundingClientRect().width; }
/** A long name in a small place gets smaller letters. */
function shrink(label, over) {
  label.style.fontSize = "";
  for (let size = parseFloat(getComputedStyle(label).fontSize); size > SMALLEST && over() > 0; size -= .5) label.style.fontSize = `${size - .5}px`;
}

export class Hands extends Plain {
  constructor(view) {
    super(view);
    const {page} = view.radio, text = (id, ...children) => el("p", {id}, ...children);
    this.line = text("radio-line", el("span", {dir: "auto"}));
    this.line.setAttribute("aria-hidden", "true");
    $("radio-words").append(this.line);
    $("radio-like").append($("spin-like").firstElementChild.cloneNode(true));
    this.screens = {
      head: text("radio-head", el("b", {dir: "auto"})),
      bpm: text("radio-bpm", el("b"), el("span", {}, "BPM")),
      dial: text("radio-tune"),
      next: text("radio-coming", el("span"), el("b", {dir: "auto"}), el("i")),
    };
    this.screens.dial.setAttribute("aria-hidden", "true");      // the scale has this name already
    this.mixer = el("div", {id: "radio-mixer"});
    $("radio-list").after(...Object.values(this.screens), this.mixer);
    const say = (one) => { const said = reading(one, one.get(page.tone.value)); return one.min ? `${said} dB` : said; };
    this.knobs = [
      ...page.tone.faders("radio").map((node, i) => this.knob({node, name: FADERS[i].name, word: FADERS[i].word, usual: 0, read: () => say(FADERS[i])})),
      this.knob({node: this.volume(page.volume), name: "volume", word: "now.volume", usual: 100, read: () => `${page.volume.value}%`}),
    ];
    page.tone.show();        // the faders are new, and get their values
    this.mixer.append(...this.knobs.map(({part}) => part));
  }
  end() {
    $("radio-like").replaceChildren();
    for (const node of [this.line, this.mixer, ...Object.values(this.screens)]) node.remove();
    for (const label of $("radio-keys").querySelectorAll("span")) label.style.fontSize = "";
  }

  // ---- Where things are ----
  fit() {
    const {dial, words, knob, keys, texts, knobs, under} = this.layout;
    this.put($("radio-glass"), dial);
    this.put($("radio-words"), words, SCREEN);
    this.put($("radio-knob"), [...knob, 18, 18], 8);
    this.put($("radio-keys"), [keys[0], keys[1], keys[2] - 1.2, keys[3]]);
    this.put($("radio-list"), texts.list, SCREEN);
    this.screens.dial.textContent = t("radio.dial");
    this.screens.next.firstChild.textContent = t("radio.next");
    for (const [name, node] of Object.entries(this.screens)) {
      node.hidden = !texts[name];
      if (texts[name]) this.put(node, texts[name], name === "dial" ? 0 : SCREEN).style.maxWidth = `${innerWidth - parseFloat(node.style.left) - 12}px`;
    }
    const room = Math.min(15, ...knobs.slice(1).map(({x}, i) => Math.abs(x - knobs[i].x) || 30).map((apart) => apart / 2 - 1));      // no name touches the next
    for (const {name, x, y, r} of knobs) {
      const {part, label, show} = this.knobs.find((one) => one.name === name);
      this.put(part, [x, y, r + 5, r + 3], 6);
      this.put(label, [x, y + under, room, 2.6]);
      for (const at of ["left", "top"]) label.style[at] = `${parseFloat(label.style[at]) - parseFloat(part.style[at])}px`;
      show();
      shrink(label, () => label.firstChild.offsetWidth - label.clientWidth - 2);
    }
    const names = this.knobs.map(({label}) => label), size = Math.min(...names.map((label) => parseFloat(getComputedStyle(label).fontSize)));
    for (const label of names) label.style.fontSize = `${size}px`;
    for (const label of $("radio-keys").querySelectorAll("span")) shrink(label, () => wide(label) - label.parentElement.clientWidth + 7);
    this.scale();
    this.forget();
  }
  /** There is no stack of tapes. */
  back() {}

  // ---- The knobs ----
  /** The volume of the page, in a slider of its own. */
  volume(volume) {
    const node = el("input", {type: "range", min: 0, max: 100, step: 1});
    node.setAttribute("aria-label", t("now.volume"));
    node.oninput = () => { volume.value = node.value; volume.dispatchEvent(new Event("input")); };
    return node;
  }
  /** A slider for the keyboard and for who cannot see it. The pointer turns it, up and to the right for more; the picture shows it. */
  knob({node, name, word, usual, read}) {
    const text = el("span"), label = el("b", {}, text), part = el("div", {className: "radio-real"}, node, label), {volume} = this.view.radio.page;
    let held = false, told = false, rest;
    const show = () => { if (name === "volume" && !held) node.value = volume.value; text.textContent = held || told ? read() : t(word); };
    // While it is turned its value stands in place of its name, and a moment longer.
    const tell = () => { told = true; clearTimeout(rest); show(); rest = setTimeout(() => { told = false; show(); }, 900); this.view.stale = true; };
    const set = (value) => { node.value = value; node.dispatchEvent(new Event("input")); };
    part.dataset.name = name;
    node.addEventListener("input", tell);
    node.addEventListener("keydown", (event) => { if (event.key.startsWith("Arrow")) event.stopPropagation(); });      // they would choose another station
    part.onpointerdown = (event) => {
      if (event.button) return;
      event.preventDefault();
      node.focus({preventScroll: true, focusVisible: false});
      let last = event, value = node.valueAsNumber;
      held = true;
      show();
      whileHeld(event, (now) => {
        value = within(value + (now.clientX - last.clientX + last.clientY - now.clientY) * (node.max - node.min) / REACH, Number(node.min), Number(node.max));
        last = now;
        if (Math.abs(value - node.valueAsNumber) >= node.step / 2) set(value);
      }, () => { held = false; tell(); });
    };
    part.ondblclick = () => set(usual);
    part.addEventListener("wheel", (event) => { event.preventDefault(); set(node.valueAsNumber - Math.sign(event.deltaY + event.deltaX) * (node.max - node.min) / 48); }, {passive: false});
    return {part, label, name, show};
  }

  // ---- What the screens say ----
  point(bpm) {
    super.point(bpm);
    if (this.scene) this.scene.stations = this.stations.map((station) => (station.bpm - 105) * this.degrees * Math.PI / 180);
  }
  /** The song that comes after the one that is on, as far as it is known. */
  get following() { const {radio} = this.view; return radio.songs[radio.at + 1] ?? radio.next ?? radio.before[0]; }
  show() {
    const {view, following, screens: {head, bpm, next}} = this, {radio} = view, put = (node, text) => { if (node.textContent !== text) node.textContent = text; };
    const title = following && (following.version?.song?.title || following.title) || (following || radio.on && radio.writes && !radio.ends ? t("spin.remixing") : "");
    put(head.firstChild, view.title);
    put(bpm.firstChild, radio.list ? "" : String(Math.round(radio.station.bpm)));
    put(next.childNodes[1], title);
    put(next.lastChild, following?.length ? clock(following.length) : "");
    bpm.dataset.empty = String(Boolean(radio.list));
    next.dataset.empty = String(!title);
    this.scene?.label?.(radio.list ? view.picture(radio.list) : null);
  }
  forget() { this.said = null; }
  /** The line that is sung, or the title. What is too long runs through, a line in the time it is sung. */
  write(gone, title, line) {
    const span = this.line.firstChild;
    if (title !== this.said) { this.said = span.textContent = title; this.run = line ? -14 : -50; this.over = span.offsetWidth - this.line.clientWidth; }
    if (this.over <= 0 || this.view.calm) { span.style.transform = ""; return; }
    this.run += gone * (line ? Math.max(40, (this.over + 14) / Math.max(.8, (line.end - line.start) * .7)) : 40);
    if (!line && this.run > this.over + 60) this.run = -50;
    span.style.transform = `translateX(${-within(this.run, 0, this.over)}px)`;
  }
  /** The scene shows how the knobs stand, and mixes the song that is on with the one that follows. */
  move(scene, {sounding}) {
    const {view, following} = this, {radio} = view, {page, current} = radio, {position, frontier} = radio.position, length = radio.place.length || frontier, {on, eq, squeeze, space} = page.tone.value, [low, mid, high] = eq.map((value) => value / FADERS[0].max);
    this.mixer.dataset.off = String(!on);
    scene.tone = {low, mid, high, squeeze, space, volume: Number(page.volume.value) / 100};
    scene.song = {
      id: current?.id ?? "", part: length ? position / length : 0, left: length - position, playing: sounding,
      next: Boolean(following && (following.audible || following.version || following.status === "complete")),
      row: (view.rows ?? []).findIndex((row) => row.on), rows: this.layout.rows ?? ROWS,
    };
    scene.hear?.(current ? page.peaks?.() : null, length);
  }
}
