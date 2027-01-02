// The panel of the equalizer, the compressor and the reverb. It lies over the player, Spin or Radio while the
// music plays, and holds nothing up: everything works at once, and a click beside it leaves it open. Nothing is
// measured or drawn while it is closed.
import {el, whileHeld} from "/dom.js";
import {EqGraph, LevelGraph, RoomGraph, octaves, qOf} from "/effects-graph.js";
import {CUT, KINDS, PLAIN, PRESETS, RANGES, presetName, presetOf, sounds, within} from "/effects.js";
import {t} from "/i18n.js";

const sign = (value, digits = 1) => { const text = Math.abs(value).toFixed(digits); return `${Number(text) === 0 ? "" : value > 0 ? "+" : "−"}${text}`; };
const three = (value) => Number(value.toPrecision(3)), tenth = (value) => Math.round(value * 10) / 10;
const time = (ms) => ms < 10 ? `${ms.toFixed(1)} ms` : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`;
/** "1.2k", "1,2 kHz", "−3" or "0.3 s" as a number; `unit` is a thousand where the sign means one. */
function typed(text, thousand = /k/i) {
  const found = text.replace(",", ".").replace("−", "-").match(/[-+]?\d*\.?\d+/);
  return found ? Number(found[0]) * (thousand.test(text) ? 1000 : 1) : NaN;
}
/**
 * What can be set: its word, how it is written, and how it is rounded to what is written. `even` ones go as the ear
 * goes, by the same part each time. `steps` is how many presses of a key there are from one end to the other.
 */
const ms = {even: true, steps: 50, say: time, near: three, read: (text) => typed(text, /\ds|[\d\s]s/)};
const decibels = {say: (value) => `${sign(value)} dB`, near: tenth, read: typed};
export const VALUES = {
  f: {word: "fx.frequency", even: true, steps: 120, say: (f) => f < 1000 ? `${Math.round(f)} Hz` : `${(f / 1000).toFixed(f < 9995 ? 2 : 1)} kHz`, near: three, read: typed},
  g: {word: "fx.gain", steps: 48, ...decibels},
  q: {even: true, steps: 50, say: (q) => q.toFixed(2), near: (q) => Math.round(q * 100) / 100, read: typed},
  slope: {word: "fx.slope", steps: 3, say: (slope) => `${slope * 12} dB/oct`, near: Math.round, read: (text) => typed(text) / 12},
  threshold: {word: "fx.threshold", steps: 96, ...decibels},
  ratio: {word: "fx.ratio", even: true, steps: 50, say: (ratio) => `${Number(ratio.toFixed(1))}:1`, near: tenth, read: typed},
  attack: {word: "fx.attack", ...ms}, release: {word: "fx.release", ...ms},
  makeup: {word: "fx.makeup", steps: 48, ...decibels},
  decay: {word: "fx.decay", even: true, steps: 50, say: (decay) => `${decay.toFixed(2)} s`, near: three, read: (text) => typed(text, /$^/)},
  pre: {word: "fx.pre", steps: 100, say: (pre) => `${Math.round(pre)} ms`, near: Math.round, read: (text) => typed(text, /[\d\s]s/)},
  mix: {word: "fx.mix", steps: 100, say: (mix) => `${Math.round(mix * 100)}%`, near: (mix) => Math.round(mix * 100) / 100, read: (text) => typed(text) / 100},
};
const partOf = (name, value) => { const [low, high] = RANGES[name]; return VALUES[name].even ? Math.log(value / low) / Math.log(high / low) : (value - low) / (high - low); };
const valueAt = (name, part) => { const [low, high] = RANGES[name], at = within(part, [0, 1]); return VALUES[name].near(VALUES[name].even ? low * (high / low) ** at : low + (high - low) * at); };
/** One step further, or back. `fine` is a tenth of one. */
function stepped(name, value, by, fine) {
  const next = valueAt(name, partOf(name, value) + by / VALUES[name].steps * (fine ? 0.1 : 1)), {near} = VALUES[name];
  return next === value && by ? within(near(value + Math.sign(by) * (near === Math.round ? 1 : near === tenth ? 0.1 : 0.01)), RANGES[name]) : next;
}

const SHAPED = [      // what each band does to the sound, as it is drawn on equalizers
  "M2 13.5C5 13.5 6 5 10.5 5H20", "M2 4.5H6C10 4.5 11 11.5 15 11.5H20", ...Array(3).fill("M2 11.5C7.5 11.5 8 4 11 4s3.5 7.5 9 7.5"), "M2 11.5H7C11 11.5 12 4.5 16 4.5H20",
];
const NAMES = ["fx.cut", "fx.low", "fx.bell", "fx.bell", "fx.bell", "fx.high"];
const svg = (path) => `<svg viewBox="0 0 22 16" aria-hidden="true"><path d="${path}"/></svg>`;
const DIAL = '<svg viewBox="0 0 40 40" aria-hidden="true"><path pathLength="100" d="M8.7 31.3A16 16 0 1 1 31.3 31.3"/><path pathLength="100" d="M8.7 31.3A16 16 0 1 1 31.3 31.3"/><line x1="20" y1="11" x2="20" y2="16"/></svg>';
const TURN = 220;      // pixels from one end of a knob or a number to the other

/** Something to be set: a number that is dragged up and down or typed, and a knob over it if it has one. */
class Value {
  /** `at` gives the name, which can be another one each time, `value` and `usual`; `put(name, value)` sets it. */
  constructor(panel, at, put, {knob = false} = {}) {
    Object.assign(this, {panel, at, put});
    this.field = el("input", {type: "text", inputMode: "text", autocomplete: "off", spellcheck: false});
    this.word = el("span");
    this.dial = knob ? el("span", {className: "fx-dial", tabIndex: 0, role: "slider", innerHTML: DIAL}) : null;
    this.node = el("div", {className: knob ? "fx-knob" : "fx-value"}, ...knob ? [this.dial, this.field, this.word] : [this.word, this.field]);
    for (const node of [this.dial, this.field].filter(Boolean)) this.hold(node);
    const {field} = this;
    field.onfocus = () => { field.select(); };
    field.oninput = () => { this.typing = true; };
    field.onblur = () => { this.enter(); this.show(); };
    field.onkeydown = (event) => {
      if (event.isComposing) return;
      if (event.key === "Enter") { this.enter(); this.show(); field.select(); }
      else if (event.key === "ArrowUp" || event.key === "ArrowDown") { this.enter(); this.key(event, event.key === "ArrowUp" ? 1 : -1); this.show(); field.select(); }
    };
    if (this.dial) this.dial.onkeydown = (event) => {
      const by = {ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10}[event.key];
      if (by) this.key(event, by); else if (event.key === "Home" || event.key === "End") { event.preventDefault(); this.set(RANGES[this.at().name][event.key === "Home" ? 0 : 1]); } else if (["Delete", "Backspace"].includes(event.key)) this.set(this.at().usual);
    };
    this.node.ondblclick = (event) => { if (event.target !== field || document.activeElement !== field) this.set(this.at().usual); };
    this.node.addEventListener("wheel", (event) => { event.preventDefault(); this.turned = (this.turned ?? 0) - event.deltaY; if (Math.abs(this.turned) < 12) return; this.set(stepped(this.at().name, this.at().value, Math.sign(this.turned), event.shiftKey)); this.turned = 0; }, {passive: false});
  }
  set(value) { this.put(this.at().name, value); }
  key(event, by) { event.preventDefault(); const {name, value} = this.at(); this.set(stepped(name, value, by, event.shiftKey)); }
  /** What was typed. Something that is no number changes nothing. */
  enter() {
    const {name} = this.at(), {read, near} = VALUES[name], {field} = this;
    if (!this.typing) return;
    this.typing = false;
    const given = read(field.value);
    if (Number.isFinite(given)) this.set(within(near(given), RANGES[name]));
  }
  /** Up and to the right is more. A number is typed into after a click that did not move. */
  hold(node) {
    node.addEventListener("pointerdown", (event) => {
      if (event.button || document.activeElement === this.field && node === this.field) return;
      event.preventDefault();
      const {clientX, clientY} = event, {name, value} = this.at(), from = partOf(name, value);
      let moved = false, last = 0, part = from;
      whileHeld(event, (now) => {
        const far = (now.clientX - clientX) - (now.clientY - clientY);
        if (!moved && Math.abs(far) < 3) return;
        moved = true;
        part += (far - last) / TURN * (now.shiftKey ? 0.1 : 1); last = far;
        this.set(valueAt(name, part));
      }, () => { if (!moved && node === this.field) node.focus(); });
      if (node === this.dial) node.focus({preventScroll: true, focusVisible: false});
    });
  }
  show() {
    const {name, value, off} = this.at(), {say, word} = VALUES[name], said = say(value), part = within(partOf(name, value), [0, 1]), {field, dial} = this;
    if (!this.typing) field.value = said;
    if (this.said === `${name} ${said} ${off}`) return;
    this.said = `${name} ${said} ${off}`;
    this.node.toggleAttribute("data-none", Boolean(off));
    const called = word ? t(word) : "Q";
    this.word.textContent = called; field.setAttribute("aria-label", called);
    if (!dial) return;
    const [, bow, line] = dial.firstChild.children;
    bow.style.strokeDasharray = `${part * 100} 200`; line.setAttribute("transform", `rotate(${-135 + 270 * part} 20 20)`);
    dial.setAttribute("aria-label", called); dial.setAttribute("aria-valuetext", said);
    const [low, high] = RANGES[name]; for (const [attribute, number] of [["min", low], ["max", high], ["now", value]]) dial.setAttribute(`aria-value${attribute}`, number);
  }
}

export class EffectsPanel {
  constructor(page) { this.page = page; this.chosen = 3; this.tab = "eq"; this.words = []; this.build(); }
  get setting() { return this.page.setting; }

  // ---- What is set ----
  set(part, change) { this.page.change({on: true, [part]: {...this.setting[part], ...change}}); }
  /** Whatever is done to a band, it is heard. */
  band(i, change) { this.chosen = i; this.set("eq", {on: true, bands: this.setting.eq.bands.map((one, k) => k === i ? {...one, on: true, ...change} : one)}); }

  // ---- What there is ----
  /** A text that is written each time the panel opens, because the language may have changed. */
  say(key, write) { this.words.push(() => write(t(key))); }
  word(key, tag = "span", set = {}) { const node = el(tag, set); this.say(key, (text) => { node.textContent = text; }); return node; }
  named(node, key) { this.say(key, (text) => { node.title = text; node.setAttribute("aria-label", text); }); return node; }

  build() {
    const {word} = this, close = this.named(el("button", {type: "button", className: "quiet glyph", innerHTML: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8"/></svg>', onclick: () => this.close(true)}), "project.close");
    this.sides = [false, true].map((on) => { const button = this.word(on ? "fx.after" : "fx.before", "button", {type: "button"}); button.onclick = () => this.page.change({on}); return button; });
    this.preset = this.named(el("select", {onchange: () => { if (PRESETS[this.preset.value]) this.page.change(presetOf(this.preset.value)); }}), "fx.presets");
    for (const id of Object.keys(PRESETS)) this.preset.append(this.word(`fx.preset.${id}`, "option", {value: id}));
    this.own = this.word("spin.custom", "option", {value: "", hidden: true}); this.preset.append(this.own);
    this.reset = this.word("project.reset", "button", {type: "button", className: "quiet"});
    this.reset.onclick = () => this.page.change(PLAIN);
    this.tabs = el("div", {className: "tabs", role: "tablist"});
    this.parts = {eq: this.equalizer(), comp: this.compressor(), reverb: this.reverb()};
    for (const [name, {node, title}] of Object.entries(this.parts)) {
      const tab = this.word(title, "button", {type: "button", role: "tab", onclick: () => this.show(this.tab = name)});
      tab.dataset.tab = name; this.tabs.append(tab); node.dataset.part = name;
    }
    this.node = el("dialog", {id: "effects"},
      el("div", {className: "fx-head"}, this.word("fx.title", "h2"), el("div", {className: "segment", role: "group"}, ...this.sides), el("span", {className: "fx-presets"}, this.preset, this.reset), close),
      this.tabs, ...Object.values(this.parts).map(({node}) => node));
    this.say("fx.title", (text) => this.node.setAttribute("aria-label", text));
    this.node.addEventListener("keydown", (event) => { if (event.key !== "Escape") event.stopPropagation(); });      // no key of it is one of the page behind
    document.addEventListener("keydown", (event) => {      // before Spin or Radio, which Escape would close
      if (!this.from || event.key !== "Escape") return;
      event.stopPropagation(); event.preventDefault();
      if (document.activeElement?.matches("#effects input")) document.activeElement.blur(); else this.close(true);
    }, {capture: true});
    addEventListener("resize", () => { if (this.from) this.place(); });
  }
  /** A part with its switch and its name; `more` stands beside them. */
  part(part, title, more, ...below) {
    const on = el("input", {type: "checkbox", role: "switch", onchange: () => this.page.change({on: true, [part]: {...this.setting[part], on: on.checked}})});
    this.say(title, (text) => on.setAttribute("aria-label", text));
    return {title, on, node: el("section", {className: "fx-part"}, el("header", {}, el("label", {className: "switch"}, on, this.word(title)), more), ...below)};
  }

  equalizer() {
    const canvas = el("canvas"), stage = el("div", {className: "fx-graph", dir: "ltr"}, canvas);
    this.graph = new EqGraph(canvas);
    this.points = NAMES.map((name, i) => { const point = el("span", {className: "fx-point", tabIndex: 0, role: "slider"}); this.say(name, (text) => point.setAttribute("aria-label", text)); point.onfocus = () => this.choose(i); point.onkeydown = (event) => this.pointKey(event, i); stage.append(point); return point; });
    this.grips = [-1, 1].map((side) => { const grip = el("span", {className: "fx-grip"}); grip.dataset.side = side; stage.append(grip); return grip; });
    stage.addEventListener("pointerdown", (event) => this.grab(event));
    stage.onpointermove = (event) => { stage.toggleAttribute("data-near", Boolean(this.near(event))); };
    stage.ondblclick = (event) => { const near = this.near(event); if (near) this.level(near.i); };
    stage.addEventListener("wheel", (event) => {
      event.preventDefault();
      const i = this.near(event)?.i ?? this.chosen, one = this.setting.eq.bands[i];
      if (i !== CUT && !NAMES[i].endsWith("bell")) return;
      this.band(i, {q: within(valueAt("q", partOf("q", one.q) - event.deltaY / (event.ctrlKey ? 300 : 1500)), this.qRange(i))});
    }, {passive: false});
    this.shapes = NAMES.map((name, i) => { const button = this.named(el("button", {type: "button", innerHTML: svg(SHAPED[i]), onclick: () => this.choose(i), ondblclick: () => this.level(i)}), name); return button; });
    this.bandOn = el("input", {type: "checkbox", role: "switch", onchange: () => this.band(this.chosen, {on: this.bandOn.checked})});
    this.bandName = el("span");
    const of = (name) => () => ({name, value: this.setting.eq.bands[this.chosen][name], usual: PLAIN.eq.bands[this.chosen][name], off: name === "q" && this.shelf}), put = (name, value) => this.band(this.chosen, {[name]: name === "q" ? within(value, this.qRange(this.chosen)) : value});
    this.numbers = [new Value(this, of("f"), put), new Value(this, () => of(this.chosen === CUT ? "slope" : "g")(), put), new Value(this, of("q"), put)];
    return this.part("eq", "fx.eq", el("div", {className: "segment fx-shapes", role: "group"}, ...this.shapes), stage,
      el("div", {className: "fx-row"}, el("label", {className: "switch"}, this.bandOn, this.bandName), ...this.numbers.map(({node}) => node)));
  }
  compressor() {
    const canvas = el("canvas"), stage = el("div", {className: "fx-graph fx-level", dir: "ltr"}, canvas), names = ["threshold", "ratio", "attack", "release", "makeup"], {part, knobs} = this.knobs("comp", names);
    this.levels = new LevelGraph(canvas);
    this.taken = this.named(el("output", {className: "figures"}), "fx.taken");
    stage.addEventListener("pointerdown", (event) => {
      if (event.button) return;
      event.preventDefault();
      const {clientY} = event, from = this.setting.comp.threshold;
      whileHeld(event, (now) => this.set("comp", {on: true, threshold: valueAt("threshold", partOf("threshold", from) - (now.clientY - clientY) / (this.levels.height - 8))}));
    });
    return {...this.part("comp", "fx.comp", this.taken, stage, part), knobs};
  }
  reverb() {
    const canvas = el("canvas"), {part, knobs} = this.knobs("reverb", ["decay", "pre", "mix"]);
    this.room = new RoomGraph(canvas);
    this.kinds = KINDS.map((kind) => { const button = this.word(`fx.${kind}`, "button", {type: "button", onclick: () => this.set("reverb", {on: true, kind})}); button.dataset.kind = kind; return button; });
    return {...this.part("reverb", "project.space", el("div", {className: "segment", role: "group"}, ...this.kinds), el("div", {className: "fx-graph fx-level", dir: "ltr"}, canvas), part), knobs};
  }
  knobs(part, names) {
    const knobs = names.map((name) => new Value(this, () => ({name, value: this.setting[part][name], usual: PLAIN[part][name]}), (_, value) => this.set(part, {on: true, [name]: value}), {knob: true}));
    return {knobs, part: el("div", {className: "fx-knobs"}, ...knobs.map(({node}) => node))};
  }

  // ---- The points of the curve ----
  get shelf() { return this.chosen !== CUT && !NAMES[this.chosen].endsWith("bell"); }
  /** The Q of the cut is how high it stands at its frequency, which has to stay in the picture. */
  qRange(i) { return i === CUT ? [0.25, 4] : RANGES.q; }
  choose(i) { if (this.chosen !== i) { this.chosen = i; this.show(); } }
  /** Back to 0; the cut goes away. */
  level(i) { const {g, q, on} = PLAIN.eq.bands[i]; this.band(i, i === CUT ? {on, q} : {g}); }
  spot(i) { const one = this.setting.eq.bands[i]; return [this.graph.x(one.f), this.graph.y(EqGraph.level(one, i))]; }
  /** What lies under the pointer: a grip of the chosen bell, or the nearest point. A finger needs more room. */
  near({clientX, clientY, pointerType}) {
    const box = this.graph.canvas.getBoundingClientRect(), x = clientX - box.left, y = clientY - box.top, reach = pointerType === "touch" ? 30 : 16;
    const far = (node) => Math.hypot(node.x - x, node.y - y), points = this.points.map((_, i) => { const [px, py] = this.spot(i); return {i, x: px, y: py}; }).sort((a, b) => far(a) - far(b));
    const grip = this.grips.map(({at}, k) => at && {i: this.chosen, side: k ? 1 : -1, ...at}).filter(Boolean).sort((a, b) => far(a) - far(b))[0];
    // Where several lie together, the chosen one is taken.
    const chosen = points.find(({i}) => i === this.chosen), best = far(chosen) < 10 ? chosen : points[0];
    if (grip && far(grip) < Math.min(reach, far(best))) return grip;
    return far(best) < reach ? best : null;
  }
  grab(event) {
    const near = event.button ? null : this.near(event);
    if (!near) return;
    event.preventDefault();
    const {i, side} = near, {clientX, clientY} = event, one = this.setting.eq.bands[i], {graph} = this, stage = graph.canvas.parentNode;
    this.choose(i); this.points[i].focus({preventScroll: true, focusVisible: false});
    let x = 0, y = 0, last = [clientX, clientY], moved = false, wide = octaves(one.q);
    const [x0, y0] = [graph.x(one.f), graph.y(EqGraph.level(one, i))];
    stage.toggleAttribute("data-held", true);
    whileHeld(event, (now) => {
      const fine = now.shiftKey ? 0.1 : 1, dx = (now.clientX - last[0]) * fine, dy = (now.clientY - last[1]) * fine;
      last = [now.clientX, now.clientY];
      if (!moved && Math.hypot(now.clientX - clientX, now.clientY - clientY) < 2) return;
      moved = true;
      if (side || now.altKey) {      // how wide it is
        wide = Math.max(0.05, side ? wide + 2 * side * dx / graph.width * Math.log2(RANGES.f[1] / RANGES.f[0]) : wide * 1.01 ** dy);
        if (!this.shelf) this.band(i, {q: within(valueAt("q", partOf("q", qOf(wide))), this.qRange(i))});
        return;
      }
      x += dx; y += dy;
      const g = within(graph.g(y0 + y), RANGES.g), f = valueAt("f", partOf("f", graph.f(x0 + x)));
      this.band(i, i === CUT ? {f, q: within(VALUES.q.near(10 ** (g / 20)), this.qRange(CUT))} : {f, g: tenth(g)});
    }, () => stage.toggleAttribute("data-held", false));
  }
  pointKey(event, i) {
    const {key, altKey, shiftKey} = event, one = this.setting.eq.bands[i], by = {ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1}[key];
    if (by) {
      event.preventDefault();
      const name = key === "ArrowLeft" || key === "ArrowRight" ? "f" : altKey || i === CUT ? "q" : "g";
      if (name !== "q" || !this.shelf) this.band(i, {[name]: name === "q" ? within(stepped(name, one.q, by, shiftKey), this.qRange(i)) : stepped(name, one[name], by, shiftKey)});
    } else if (["Delete", "Backspace", "0"].includes(key)) this.level(i);
    else if (key === " " || key === "Enter") { event.preventDefault(); this.band(i, {on: !one.on}); }
  }

  // ---- Showing it ----
  show() {
    if (!this.from) return;
    const {setting, chosen, graph} = this, {on, eq, comp, reverb} = setting, one = eq.bands[chosen];
    this.sides.forEach((button, i) => button.setAttribute("aria-pressed", String(on === Boolean(i))));
    this.preset.value = presetName(setting) ?? "";
    this.reset.disabled = JSON.stringify(setting) === JSON.stringify(PLAIN);
    for (const tab of this.tabs.children) { tab.setAttribute("aria-selected", String(tab.dataset.tab === this.tab)); tab.toggleAttribute("data-on", on && setting[tab.dataset.tab].on); }
    for (const [name, {node, on: box, knobs = []}] of Object.entries(this.parts)) {
      box.checked = setting[name].on; node.dataset.on = String(on && setting[name].on); node.toggleAttribute("data-front", name === this.tab);
      for (const knob of knobs) knob.show();
    }
    this.kinds.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.kind === reverb.kind)));
    this.shapes.forEach((button, i) => { button.setAttribute("aria-pressed", String(i === chosen)); button.toggleAttribute("data-set", sounds(eq.bands[i])); });
    this.bandOn.checked = one.on; this.bandName.textContent = t(NAMES[chosen]); this.bandOn.setAttribute("aria-label", t(NAMES[chosen]));
    for (const number of this.numbers) number.show();
    this.stale = true;
    if (graph.width) this.draw();
  }
  /** What only changes with the setting. */
  draw() {
    const {setting: {eq}, chosen, graph} = this, one = eq.bands[chosen];
    graph.curve(eq.bands, chosen, this.page.ways[0]?.context.sampleRate ?? 48000);
    this.points.forEach((point, i) => {
      const band = eq.bands[i], [x, y] = this.spot(i);
      point.style.transform = `translate(${x}px,${y}px)`;
      point.toggleAttribute("data-chosen", i === chosen); point.toggleAttribute("data-off", !band.on);
      point.setAttribute("aria-valuetext", [VALUES.f.say(band.f), i === CUT ? VALUES.slope.say(band.slope) : VALUES.g.say(band.g), ...NAMES[i] === "fx.low" || NAMES[i] === "fx.high" ? [] : [`Q ${VALUES.q.say(band.q)}`]].join(", "));
    });
    // The places where a bell has half its decibels, but never so near that they cannot be taken.
    const bell = NAMES[chosen] === "fx.bell", half = Math.max(16, graph.width * octaves(one.q) / 2 / Math.log2(RANGES.f[1] / RANGES.f[0]));
    this.grips.forEach((grip, k) => {
      const x = graph.x(one.f) + (k ? half : -half), y = graph.y(one.g / 2);
      grip.at = bell && x > 4 && x < graph.width - 4 ? {x, y} : null;
      grip.hidden = !grip.at; grip.style.transform = `translate(${x}px,${y}px)`;
    });
  }

  /** One picture: what plays is measured and drawn. Without a sound and without a change there is nothing to do. */
  frame(now) {
    if (!this.from) return;
    this.next = requestAnimationFrame((at) => this.frame(at));
    if (!this.from.getClientRects().length) { this.close(); return; }      // Spin or Radio has been left
    const seconds = Math.min(0.1, Math.max(0.001, (now - (this.last ?? now)) / 1000)), {graph, levels, room, setting: {on, eq, comp, reverb}} = this, small = this.node.hasAttribute("data-small"), seen = (part) => !small || this.tab === part;
    this.last = now;
    const ways = this.page.ways.filter(({context, meter}) => meter && context.state === "running"), way = ways.find((one) => one.sounding) ?? ways[0], taken = on && comp.on ? way?.taken ?? 0 : 0;
    let fresh = this.stale;
    for (const picture of [graph, levels, room]) if (picture.fit()) { fresh = true; if (picture === graph) this.draw(); }
    if (seen("eq")) { const there = graph.hear(way?.meter, seconds); if (there || this.there || fresh) graph.draw(on && eq.on); this.there = there; }
    if (seen("comp")) {
      levels.hear(way?.meter, taken, seconds);
      if (levels.moving || fresh) levels.draw({on: on && comp.on, threshold: comp.threshold});
      // A number that changes sixty times a second cannot be read.
      if (now - (this.told ?? 0) > 120) { this.told = now; const text = comp.on ? `${sign(-levels.now)} dB` : ""; if (this.taken.textContent !== text) this.taken.textContent = text; }
    }
    if (seen("reverb")) {
      const wanted = JSON.stringify([on, reverb, room.width, room.height, room.fine]);
      if (wanted !== this.drawn && now - (this.drawnAt ?? -1e9) > 60) { this.drawn = wanted; this.drawnAt = now; room.draw({...reverb, on: on && reverb.on}); }
    }
    this.stale = false;
  }

  // ---- Opening and closing ----
  open(from) {
    this.close();
    this.from = from;
    from.setAttribute("aria-expanded", "true");
    for (const write of this.words) write();
    for (const value of [...this.numbers, ...this.parts.comp.knobs, ...this.parts.reverb.knobs]) value.said = null;
    document.body.append(this.node);
    this.node.show();
    for (const way of this.page.ways) way.watch(true);
    this.show();
    this.place();
    this.drawn = null; this.last = null;
    this.frame(performance.now());
  }
  /** Above the button that opened it, or the whole player if it is there, or below it, and always whole. Where there is little room, one part is seen at a time. */
  place() {
    const {node, from} = this, edge = innerWidth < 500 ? 8 : 12, {left, width, bottom} = from.getBoundingClientRect(), {top} = (from.closest(".playbar") ?? from).getBoundingClientRect();
    node.toggleAttribute("data-small", innerWidth < 760 || innerHeight < 720);
    const {offsetWidth: wide, offsetHeight: high} = node, above = top - high - 10;
    node.style.left = `${Math.max(edge, Math.min(innerWidth - wide - edge, left + width / 2 - wide / 2))}px`;
    node.style.top = `${Math.max(edge, above >= edge ? above : Math.min(innerHeight - high - edge, bottom + 10))}px`;
  }
  close(back = false) {
    const {from} = this;
    if (!from) return;
    this.from = null;
    cancelAnimationFrame(this.next);
    for (const way of this.page.ways) way.watch(false);
    from.setAttribute("aria-expanded", "false");
    this.node.close();
    if (back) from.focus({preventScroll: true});
  }
}
