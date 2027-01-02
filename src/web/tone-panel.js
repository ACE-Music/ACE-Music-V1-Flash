// The tone of everything the page plays: set once, for the player, Spin, Radio and the small window, and
// kept by the browser. The sound follows at once. The editor has the tones of its tracks instead.
import {el, store, stored} from "/dom.js";
import {t} from "/i18n.js";
import {FLAT, Tone, isFlat} from "/tone.js";

const LOUDEST = 12;      // decibels a band is raised or lowered at most
/** What can be set, in the order of the panel: its word, its limits, and where its value is. */
export const FADERS = [
  ...["low", "mid", "high"].map((name, i) => ({name, word: `project.eq.${name}`, min: -LOUDEST, max: LOUDEST, step: 1, get: ({eq}) => eq[i], put: (tone, value) => ({eq: tone.eq.with(i, value)})})),
  ...["squeeze", "space"].map((name) => ({name, word: `project.${name}`, min: 0, max: 1, step: 0.01, get: (tone) => tone[name], put: (_, value) => ({[name]: value})})),
];
/** How a value is read: decibels, or a part of all there is. */
export const reading = ({min}, value) => min ? `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value)}` : `${Math.round(value * 100)}%`;

const within = (value, min, max) => Math.min(max, Math.max(min, Number(value) || 0));
function read() {
  try {
    const kept = JSON.parse(stored("playback-tone")) ?? {};
    return {on: kept.on !== false, eq: FLAT.eq.map((_, i) => within(kept.eq?.[i], -LOUDEST, LOUDEST)), squeeze: within(kept.squeeze, 0, 1), space: within(kept.space, 0, 1)};
  } catch { return FLAT; }
}

export class PageTone {
  constructor() {
    this.value = read();
    this.ways = [];          // where sound goes through
    this.places = {};
    this.buttons = [];
  }
  /** For the output of a player: the sound goes in at `input` and comes out of `output`. */
  way(context) {
    const way = new Tone(context);
    way.set(this.value);
    this.ways.push(way);
    return way;
  }
  change(part) {
    this.value = {...this.value, ...part};
    store("playback-tone", JSON.stringify(this.value));
    for (const way of this.ways) way.set(this.value);
    this.show();
  }
  /** The faders for a place where they are shown, always the same ones there. They move together everywhere, and moving one turns the tone on. */
  faders(place) { return this.places[place] ??= FADERS.map((one) => this.fader(one)); }
  fader({name, word, min, max, step, put}) {
    const node = el("input", {type: "range", className: "tone-fader", min, max, step}), set = (value) => this.change({...put(this.value, value), on: true});
    node.dataset.fader = name;
    node.setAttribute("aria-label", t(word));
    node.oninput = () => set(node.valueAsNumber);
    node.ondblclick = () => set(0);
    return node;
  }
  show() {
    const {value} = this;
    for (const faders of Object.values(this.places)) for (const [i, node] of faders.entries()) {
      const one = FADERS[i], now = one.get(value), said = reading(one, now);
      if (node.valueAsNumber !== now) node.value = now;
      node.setAttribute("aria-valuetext", one.min ? `${said} dB` : said);
      const text = node.closest(".tone-strip")?.querySelector("output");
      if (text) text.textContent = said;
    }
    for (const button of this.buttons) button.setAttribute("aria-pressed", String(!isFlat(value)));
    if (this.node) { this.node.querySelector("[type=checkbox]").checked = value.on; this.node.dataset.on = String(value.on); this.reset.disabled = isFlat({...value, on: true}); }
  }

  // ---- The panel ----
  button(node) {
    node.setAttribute("aria-haspopup", "dialog");
    node.onclick = (event) => { event.stopPropagation(); if (this.from === node) this.close(); else this.open(node); };
    this.buttons.push(node);
    this.show();
  }
  /** Above the button that opened it, or below where there is no room. It is not modal: the music is set while it plays. */
  open(from) {
    this.close();
    this.node ??= this.build();
    for (const word of this.node.querySelectorAll("[data-word]")) word.textContent = t(word.dataset.word);      // the language may have changed
    this.from = from;
    from.setAttribute("aria-expanded", "true");
    document.body.append(this.node);
    this.node.show();
    this.show();
    const {left, width, top, bottom} = from.getBoundingClientRect(), {offsetWidth: wide, offsetHeight: high} = this.node, edge = 12;
    this.node.style.left = `${Math.max(edge, Math.min(innerWidth - wide - edge, left + width / 2 - wide / 2))}px`;
    this.node.style.top = `${top - high - 10 > edge ? top - high - 10 : Math.min(innerHeight - high - edge, bottom + 10)}px`;
  }
  close() {
    if (!this.from) return;
    this.from.setAttribute("aria-expanded", "false");
    this.from = null;
    this.node.close();
  }
  build() {
    const on = el("input", {type: "checkbox", onchange: () => this.change({on: on.checked})});
    const word = (key) => { const node = el("span", {textContent: t(key)}); node.dataset.word = key; return node; };
    this.reset = el("button", {type: "button", className: "quiet", onclick: () => this.change(FLAT)}, word("project.reset"));
    const node = el("dialog", {id: "tone"}, el("div", {className: "tone-head"}, el("label", {className: "switch"}, on, word("project.tone")), this.reset),
      el("div", {className: "tone-strips", dir: "ltr"}, ...this.faders("panel").map((fader, i) => el("label", {className: `tone-strip${FADERS[i].min ? " middle" : ""}`}, el("output"), fader, word(FADERS[i].word)))));
    node.setAttribute("aria-label", t("project.tone"));
    document.addEventListener("keydown", (event) => {      // before Spin or Radio, which Escape would close
      const {from} = this;
      if (!from || event.key !== "Escape") return;
      event.stopPropagation();
      this.close();
      from.focus({preventScroll: true});
    }, {capture: true});
    document.addEventListener("pointerdown", (event) => { if (this.from && !node.contains(event.target) && !this.from.contains(event.target)) this.close(); }, {capture: true});
    addEventListener("resize", () => this.close());
    return node;
  }
}
