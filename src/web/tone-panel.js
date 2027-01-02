// The equalizer and the effects of everything the page plays: set once, for the player, Spin, Radio and the
// small window, and kept by the browser. The sound follows at once. The editor sets the sound of its tracks itself.
import {el, store, stored} from "/dom.js";
import {t} from "/i18n.js";
import {Effects, PLAIN, RANGES, amountOf, isPlain, setting, squeezed} from "/effects.js";
import {EffectsPanel} from "/effects-panel.js";

const KEPT = "playback-tone";
// Machines have five controls for it, and turn these: a shelf, a bell and a shelf, how much is compressed, how much of the room is heard.
const LOW = 1, MID = 3, HIGH = 5, [LEAST, LOUDEST] = RANGES.g;
/** The five simple controls, in the order of a machine: its word, its limits, and its value in `PageTone.value`. */
export const FADERS = [
  ...["low", "mid", "high"].map((name, i) => ({name, word: `project.eq.${name}`, min: LEAST, max: LOUDEST, step: 0.5, get: ({eq}) => eq[i]})),
  ...["squeeze", "space"].map((name) => ({name, word: `project.${name}`, min: 0, max: 1, step: 0.01, get: (value) => value[name]})),
];
/** How a value is read: decibels, or a part of all there is. */
export const reading = ({min}, value) => min ? `${value > 0 ? "+" : value < 0 ? "−" : ""}${Number(Math.abs(value).toFixed(1))}` : `${Math.round(value * 100)}%`;

const bandsWith = (bands, i, change) => bands.map((one, k) => k === i ? {...one, ...change} : one);
const press = (comp, amount) => ({...comp, on: amount > 0, ...amount > 0 ? squeezed(amount) : {}});
/** What was kept before there were more than five controls. Its room was 9 dB softer than what went into it. */
function older({on, eq, squeeze, space}) {
  const number = (value, low, high) => Math.min(high, Math.max(low, Number(value) || 0)), amount = number(squeeze, 0, 1), mix = Math.atan(number(space, 0, 1) * 10 ** (-9 / 20)) * 2 / Math.PI;
  let {bands} = PLAIN.eq;
  [LOW, MID, HIGH].forEach((band, i) => { bands = bandsWith(bands, band, {g: number(eq?.[i], LEAST, LOUDEST)}); });
  return {on, eq: {on: true, bands}, comp: press(PLAIN.comp, amount), reverb: {...PLAIN.reverb, on: mix > 0, pre: 0, ...mix > 0 ? {mix} : {}}};
}
function read() {
  try {
    const kept = JSON.parse(stored(KEPT)) ?? {};
    return setting(Array.isArray(kept.eq) || "squeeze" in kept ? older(kept) : kept);
  } catch { return setting(null); }
}

export class PageTone {
  constructor() {
    this.setting = read();
    this.ways = [];          // where sound goes through
    this.places = {};
    this.buttons = [];
  }
  /** For the output of a player: the sound goes in at `input` and comes out of `output`. */
  way(context) {
    const way = new Effects(context);
    way.set(this.setting);
    if (this.panel?.from) way.watch(true);
    this.ways.push(way);
    return way;
  }
  /** Take over a part of a setting, or all of one. */
  change(part) {
    this.setting = setting({...this.setting, ...part});
    store(KEPT, JSON.stringify(this.setting));
    for (const way of this.ways) way.set(this.setting);
    this.show();
  }

  // ---- The five simple controls ----
  /** The setting as they see it: three decibels, and two parts from 0 to 1. A part that is off is at 0. */
  get value() {
    const {on, eq, comp, reverb} = this.setting;
    return {on, eq: [LOW, MID, HIGH].map((i) => eq.on && eq.bands[i].on ? eq.bands[i].g : 0), squeeze: comp.on ? amountOf(comp) : 0, space: reverb.on ? reverb.mix : 0};
  }
  put(name, value) {
    const {eq, comp, reverb} = this.setting, band = {low: LOW, mid: MID, high: HIGH}[name];
    this.change({on: true, ...band ? {eq: {on: true, bands: bandsWith(eq.bands, band, {on: true, g: value})}} : name === "squeeze" ? {comp: press(comp, value)} : {reverb: {...reverb, on: value > 0, ...value > 0 ? {mix: value} : {}}}});
  }
  /** The faders for a place where they are shown, always the same ones there. They move together everywhere, and moving one turns the effects on. */
  faders(place) { return this.places[place] ??= FADERS.map((one) => this.fader(one)); }
  fader({name, word, min, max, step}) {
    const node = el("input", {type: "range", className: "tone-fader", min, max, step});
    node.dataset.fader = name;
    node.setAttribute("aria-label", t(word));
    node.oninput = () => this.put(name, node.valueAsNumber);
    node.ondblclick = () => this.put(name, 0);
    return node;
  }
  show() {
    const {value} = this;
    for (const faders of Object.values(this.places)) for (const [i, node] of faders.entries()) {
      const one = FADERS[i], now = one.get(value), said = reading(one, now);
      if (node.valueAsNumber !== now) node.value = now;
      node.setAttribute("aria-valuetext", one.min ? `${said} dB` : said);
    }
    for (const button of this.buttons) button.setAttribute("aria-pressed", String(!isPlain(this.setting)));
    this.panel?.show();
  }

  // ---- The panel ----
  button(node) {
    node.setAttribute("aria-haspopup", "dialog");
    node.onclick = (event) => { event.stopPropagation(); this.panel ??= new EffectsPanel(this); if (this.panel.from === node) this.panel.close(); else this.panel.open(node); };
    this.buttons.push(node);
    this.show();
  }
}
