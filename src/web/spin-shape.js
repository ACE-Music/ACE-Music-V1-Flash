// What a hand makes of Spin's picture, which is part of the mix. Draw on the picture to change it, pinch or
// turn the wheel to go deeper, turn two fingers (or hold Shift) to turn it. The controls are the styles, the
// sliders, a die, and what somebody kept. There is one set of them: it stands among the ingredients while
// one mixes, and in a panel of its own under the player of a phone. Everything is seen at once.
import {$} from "/dom.js";
import {t, language} from "/i18n.js";
import {entered} from "/ask.js";
import {store, stored} from "/spin.js";
import {LEAST, MIRRORS, SHAPE, readShape} from "/spin-mix.js";
import {FIRST, STYLES, TINTS, tinted} from "/spin-fractal.js";
import {lookOf, rgb} from "/spin-swirl.js";

const KEPT = 12;                      // as many as there can be saved mixes
const STEPS = 20;                     // that can be taken back
const FACES = "/spin-styles.webp";    // every style once, in greys, in the order of STYLES
const SLIDERS = {folds: "spin.shape.folds", twist: "spin.shape.twist", deep: "spin.shape.deep", speed: "spin.tempo", beat: "spin.shape.beat", hue: "spin.shape.hue"};
const within = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const make = (tag, className = "", text = "") => { const node = document.createElement(tag); node.className = className; if (tag === "button") node.type = "button"; node.textContent = text; return node; };

// Where each style is at its best. The die stays there, and still hardly ever throws the same twice.
const GOOD = {
  vortex: {folds: [3, 4, 5, 6, 7, 8, 10], far: [.1, .6], twist: [.15, .95], deep: [.25, .9]},
  kaleido: {folds: [3, 4, 5, 6, 7, 8, 9, 12], far: [0, 1], twist: [.25, .75], deep: [.35, .85]},
  canyon: {folds: [1, 1, 1, 1, 1, 3, 5, 6, 8], spots: [[-1, -1], [-1, -.5], [-.95, .6], [-.75, -.5], [-.75, 0], [-.5, .6], [-.25, .5], [0, .8], [.25, -1], [.25, -.4], [.5, .5], [.75, .2], [1, -1], [1, 0]], twist: [.2, .8], deep: [.35, .8]},
  temple: {folds: [1, 1, 1, 2, 3, 5, 6, 8], far: [.1, .9], twist: [.2, .8], deep: [.25, .7]},
  pearls: {folds: [1, 1, 1, 1, 1, 2, 6, 9], far: [.25, .7], twist: [.35, .65], deep: [.2, .7]},
  echo: {folds: [3, 3, 4, 4, 5, 6, 7, 8], far: [0, .85], twist: [0, 1], deep: [.1, .95]},
};
export function thrown(style, chance = Math.random) {
  const styles = Object.keys(GOOD).filter((one) => one !== style), next = styles[Math.floor(chance() * styles.length)], {folds, far, spots, twist, deep} = GOOD[next];
  const among = ([low, high]) => Math.round((low + (high - low) * chance()) * 100) / 100, way = chance() * 2 * Math.PI, length = among(spots ? [0, .08] : far), from = spots?.[Math.floor(chance() * spots.length)] ?? [0, 0];
  return {...SHAPE, style: next, form: [within(from[0] + Math.cos(way) * length, -1), within(from[1] + Math.sin(way) * length, -1)], folds: folds[Math.floor(chance() * folds.length)], twist: among(twist), deep: among(deep), hue: chance() < .5 ? 0 : Math.round(100 * (1 + Math.floor(chance() * TINTS.length)) / (TINTS.length + 1)) / 100};
}

export class ShapePanel {
  /** `view` is the screen of Spin. */
  constructor(view) {
    this.view = view;
    this.before = [];            // what was there before the die, or another picture, took its place
    this.saved = (Array.isArray(stored("spin-shapes")) ? stored("spin-shapes") : []).slice(0, KEPT).flatMap((one) => { const shape = readShape(one?.shape); return shape ? [{name: String(one.name || ""), face: String(one.face || ""), shape}] : []; });
    this.build();
    this.hand();
  }
  get swirl() { return this.view.swirl; }
  /** What is being mixed, or else what plays. Without a shape the ingredients decide. */
  get shape() { const {mixing, spin} = this.view; return (mixing ? mixing.shape : spin.mix.shape) ?? null; }
  /** The controls can be seen. */
  get shown() { const {sheet, adding} = this.view; return sheet?.id === "spin-shape" || adding?.tab === "picture"; }
  /** The picture of the player lies free, and its controls stand beside or under it. */
  get free() { const {view} = this, {sheet} = view; return view.place === "player" && (sheet ? sheet.id === "spin-shape" : view.docked && view.dock.tab === "picture"); }

  set(shape, hand = false) {
    const {view} = this, wanted = shape && JSON.stringify(readShape(shape)) !== JSON.stringify(SHAPE) ? shape : null;
    if (view.mixing) { view.mixing.shape = wanted; view.usable(); } else view.spin.picture(wanted);
    this.seen = JSON.stringify(wanted);
    this.swirl?.shape(shape ?? SHAPE, hand);
    this.draw();
  }
  change(part, hand = true) { this.set({...SHAPE, ...this.shape, ...part}, hand); }
  /** Another picture altogether, which can be taken back. */
  replace(shape) { if (JSON.stringify(shape) === JSON.stringify(this.shape)) return; this.before = [...this.before, this.shape].slice(-STEPS); this.set(shape); }

  /** Called whenever the page shows itself anew: the picture of the mix that is on, and the controls as they are. */
  follow() {
    const {free, swirl} = this, picture = $("spin-swirl"), key = JSON.stringify(this.shape);
    if (this.seen !== key) { this.seen = key; swirl.shape(this.shape ?? SHAPE); }
    $("spin").dataset.shaping = String(free);
    $("spin-shape-open").setAttribute("aria-pressed", String(free));
    for (const [box, on] of [[picture, free], [$("spin-live"), this.view.mixing]]) {
      if (on) Object.assign(box, {tabIndex: 0, role: "application", ariaLabel: t("spin.tab.picture"), ariaHidden: "false"});
      else { for (const name of ["tabindex", "role", "aria-label"]) box.removeAttribute(name); box.ariaHidden = "true"; }
    }
    this.draw();
  }

  // ---- The hand on the picture ----
  hand() {
    const box = $("spin"), fingers = new Map(), {view} = this;
    const onDisc = (event) => view.mixing && event.target.closest("#spin-live");
    const onPicture = (event) => this.swirl && !view.plain && (onDisc(event) || view.place === "player" && (!view.sheet || this.free) && !event.target.closest("button,a,input,label,details,h3,#spin-bar,.spin-layer"));
    const place = () => this.swirl.box.getBoundingClientRect(), size = () => { const {width, height} = place(); return Math.min(width, height) / 2; };
    // The disc of a mix turns; it rests while it is held, and is drawn on as it lies.
    const lies = (x, y) => { const {a, b} = new DOMMatrix(getComputedStyle(this.swirl.canvas).transform); return [x * a + y * b, y * a - x * b]; };
    const held = () => ({...SHAPE, ...this.shape});
    const grow = (far) => { if (held().style === "kaleido") this.change({zoom: within(held().zoom + far, -.6, 1.2)}); else this.swirl.dive(far); };
    const draw = (...way) => { const {form} = held(), [x, y] = lies(...way), reach = STYLES[held().style].reach ?? 1.2; this.change({form: [within(form[0] + x / size() / reach, -1, 1), within(form[1] - y / size() / reach, -1, 1)]}); };
    const turn = (angle) => this.change({turn: held().turn + angle});
    const about = () => { const {left, top, width, height} = place(); return [left + width / 2, top + height * this.swirl.centre]; };
    const angle = (x, y) => Math.atan2(y - about()[1], x - about()[0]);
    const nearest = (by) => by - 2 * Math.PI * Math.round(by / (2 * Math.PI));

    box.addEventListener("pointerdown", (event) => {
      if (event.button || !onPicture(event)) return;
      fingers.set(event.pointerId, [event.clientX, event.clientY]);
      box.setPointerCapture(event.pointerId);
      box.dataset.held = "true";
    });
    box.addEventListener("pointermove", (event) => {
      const before = fingers.get(event.pointerId);
      if (!before) return;
      const now = [event.clientX, event.clientY], other = [...fingers].find(([id]) => id !== event.pointerId)?.[1];
      fingers.set(event.pointerId, now);
      if (other) {
        const way = ([x, y]) => [x - other[0], y - other[1]], [x, y] = way(now), [u, v] = way(before);
        grow(Math.log(Math.max(20, Math.hypot(x, y)) / Math.max(20, Math.hypot(u, v))));
        turn(nearest(Math.atan2(y, x) - Math.atan2(v, u)));
        draw((now[0] - before[0]) / 2, (now[1] - before[1]) / 2);
      } else if (event.shiftKey) turn(nearest(angle(...now) - angle(...before)));
      else if (now[0] !== before[0] || now[1] !== before[1]) draw(now[0] - before[0], now[1] - before[1]);
    });
    const end = (event) => { if (fingers.delete(event.pointerId) && !fingers.size) delete box.dataset.held; };
    for (const kind of ["pointerup", "pointercancel"]) box.addEventListener(kind, end);
    box.addEventListener("wheel", (event) => {
      if (!onPicture(event)) return;
      const table = event.target.closest(".spin-table"), stage = $("spin-stage");
      if (!event.ctrlKey && !this.free && !onDisc(event) && [table, stage].some((one) => one && one.scrollHeight > one.clientHeight + 1)) return;       // it is there to be scrolled
      event.preventDefault();
      // A pinch on a trackpad arrives as a wheel with Ctrl.
      grow(-within(event.deltaY * (event.deltaMode ? 18 : 1), -120, 120) * (event.ctrlKey ? .012 : .0022));
    }, {passive: false});
    // Safari, and the desktop app on a Mac, tell of a trackpad in their own way.
    let last = {scale: 1, rotation: 0};
    box.addEventListener("gesturestart", (event) => { if (!onPicture(event)) return; event.preventDefault(); last = event; });
    box.addEventListener("gesturechange", (event) => {
      if (!onPicture(event) || fingers.size) return;
      event.preventDefault();
      grow(Math.log(event.scale / last.scale));
      turn((event.rotation - last.rotation) * Math.PI / 180);
      last = {scale: event.scale, rotation: event.rotation};
    });
    // With the keys, once the picture itself was reached with Tab.
    const keys = (event) => {
      const step = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[event.key];
      if (step && event.shiftKey && step[0]) turn(step[0] * .12); else if (step) draw(step[0] * 24, step[1] * 24);
      else if (event.key === "+" || event.key === "=") grow(.15); else if (event.key === "-") grow(-.15); else return;
      event.preventDefault();
    };
    for (const name of ["spin-swirl", "spin-live"]) $(name).addEventListener("keydown", keys);
  }

  // ---- The panel ----
  build() {
    const box = $("spin-sliders"), {view} = this;
    for (const [name, words] of Object.entries(SLIDERS)) {
      const pill = make("div", "spin-pill spin-level"), label = make("span");
      label.dataset.i18n = words;
      label.textContent = t(words);
      pill.append(label, ...(name === "folds" ? [make("b")] : []));
      pill.setAttribute("role", "slider");
      pill.dataset.part = name;
      const to = (value) => {
        const {folds} = {...SHAPE, ...this.shape}, least = this.least, part = within(value);
        if (name === "folds") { const wanted = Math.round(least + part * (MIRRORS - least)); if (wanted !== folds) this.change({folds: wanted}); return; }
        // It rests where the picture is as it was meant.
        const rest = name === "hue" ? null : .5;
        this.change({[name]: rest !== null && Math.abs(part - rest) < .03 ? rest : Math.round(part * 1000) / 1000});
      };
      const rtl = () => document.dir === "rtl";
      view.pad(pill, (x) => to(rtl() ? 1 - x : x), (x, y) => { const by = x * (rtl() ? -1 : 1) + y; to(this.level(name) + by * (name === "folds" ? 1 / (MIRRORS - this.least) : .05)); });
      box.append(pill);
    }
    $("spin-shape-open").onclick = () => this.open();
    $("spin-shape-close").onclick = () => view.cancel();
    $("spin-shape-dice").onclick = ({currentTarget: die}) => { die.dataset.thrown = String(die.dataset.thrown !== "true"); this.replace({...thrown((this.shape ?? SHAPE).style), speed: this.shape?.speed ?? .5, beat: this.shape?.beat ?? .5}); };
    $("spin-shape-undo").onclick = () => this.set(this.before.pop());
    $("spin-shape-plain").onclick = () => this.replace(null);
    $("spin-shape-save").onclick = () => this.keep();
  }
  get least() { return LEAST[(this.shape ?? SHAPE).style]; }
  level(name) { const shape = this.shape ?? SHAPE; return name === "folds" ? (Math.max(shape.folds, this.least) - this.least) / (MIRRORS - this.least) : shape[name]; }

  /** From the player, and back: a tab of the ingredients that stand beside it, or a panel under it. */
  open() {
    const {view} = this, {dock} = view;
    if (!view.docked) { if (this.free) view.cancel(); else { view.raise("spin-shape", {done: () => {}}); $("spin-stage").inert = false; this.mount(); view.show(); } return; }
    [dock.tab, dock.last] = this.free ? [dock.last ?? "genre", null] : ["picture", dock.tab];
    view.offer();
  }
  /** Where the controls stand: among the ingredients, or in their own panel. */
  mount() {
    const among = this.view.adding?.tab === "picture", controls = $("spin-shaping"), place = $(among ? "spin-add" : "spin-shape"), there = !controls.hidden && controls.parentNode === place;
    if (controls.parentNode !== place) if (among) $("spin-offers").after(controls); else place.append(controls);
    controls.hidden = !this.shown;
    if (this.shown && !there) this.faces();
  }
  /** A sheet was put away. */
  closed() { if ($("spin-shape").contains(document.activeElement)) $("spin-shape-open").focus(); }
  /** Another mix: what was there before is of no use, and its ingredients are seen first. */
  anew() { const {dock} = this.view; this.before = []; if (dock.tab === "picture") [dock.tab, dock.last] = [dock.last ?? "genre", null]; }

  /** The discs: the styles in the colours of the mix, then what was kept. */
  faces() {
    const disc = (face, name, shape) => {
      const button = make("button", "spin-face"), label = make("span", "", name);
      label.dir = "auto";
      button.append(face, label);
      button.onclick = () => this.replace(shape());
      return button;
    };
    const row = $("spin-faces");
    const styles = this.swirl?.able ? Object.keys(STYLES) : ["vortex"];
    row.replaceChildren(...styles.map((style) => {
      const face = Object.assign(make("canvas"), {width: 144, height: 144});
      const button = disc(face, t(`spin.style.${style}`), () => style === (this.shape ?? SHAPE).style ? this.shape : {...SHAPE, ...FIRST[style], style, speed: this.shape?.speed ?? .5, beat: this.shape?.beat ?? .5, hue: this.shape?.hue ?? 0});
      button.dataset.style = style;
      return button;
    }), ...this.saved.map((one, index) => {
      const cell = make("div", "spin-face-own"), face = Object.assign(make("img"), {src: one.face.startsWith("data:image/") ? one.face : "", alt: ""}), button = disc(face, one.name, () => one.shape), drop = make("button", "spin-forget", "×");
      button.dataset.kept = index;
      drop.title = t("prompts.delete");
      drop.setAttribute("aria-label", `${t("prompts.delete")}: ${one.name}`);
      drop.onclick = () => { this.saved.splice(index, 1); store("spin-shapes", this.saved); this.faces(); this.draw(); };
      cell.append(button, drop);
      return cell;
    }));
    this.painted = "";
  }
  /** The greys of a style become the colours of the mix, turned as the slider has them. */
  async paint() {
    const {hue} = this.shape ?? SHAPE, colours = tinted(lookOf(this.view.mix).colours.map(rgb), hue), key = JSON.stringify(colours);
    if (this.painted === key) return;
    this.painted = key;
    this.greys ??= (async () => {
      const picture = new Image();
      picture.src = FACES;
      await picture.decode();
      const sheet = Object.assign(document.createElement("canvas"), {width: picture.width, height: picture.height}), pen = sheet.getContext("2d", {willReadFrequently: true});
      pen.drawImage(picture, 0, 0);
      return pen;
    })();
    const pen = await this.greys.catch(() => null);
    if (!pen || this.painted !== key) return;
    const table = new Uint8ClampedArray(256 * 3);
    for (let tone = 0; tone < 256; tone++) { const x = tone / 255 * 3, at = Math.min(2, Math.floor(x)); for (let part = 0; part < 3; part++) table[tone * 3 + part] = 255 * (colours[at][part] + (colours[at + 1][part] - colours[at][part]) * (x - at)); }
    for (const canvas of $("spin-faces").querySelectorAll("canvas")) {
      const side = canvas.width, data = pen.getImageData(Object.keys(STYLES).indexOf(canvas.parentNode.dataset.style) * side, 0, side, side), {data: dots} = data;
      for (let at = 0; at < dots.length; at += 4) { const tone = dots[at] * 3; dots[at] = table[tone]; dots[at + 1] = table[tone + 1]; dots[at + 2] = table[tone + 2]; }
      canvas.getContext("2d").putImageData(data, 0, 0);
    }
  }

  draw() {
    if (!this.shown) return;
    const shape = this.shape ?? SHAPE, same = (other) => JSON.stringify(readShape(other)) === JSON.stringify(readShape(shape)), kept = this.saved.findIndex((one) => same(one.shape));
    for (const pill of $("spin-sliders").children) {
      const name = pill.dataset.part, level = this.level(name), folds = Math.max(shape.folds, this.least);
      pill.style.setProperty("--level", level);
      for (const [key, value] of Object.entries({label: t(SLIDERS[name]), valuemin: name === "folds" ? this.least : 0, valuemax: name === "folds" ? MIRRORS : 100, valuenow: name === "folds" ? folds : Math.round(level * 100)})) pill.setAttribute(`aria-${key}`, String(value));
      if (name === "folds") pill.lastChild.textContent = folds > 1 ? new Intl.NumberFormat(language).format(folds) : "";
    }
    for (const button of $("spin-faces").querySelectorAll(".spin-face")) {
      const on = kept >= 0 ? Number(button.dataset.kept) === kept : button.dataset.style === shape.style;
      if (on && button.getAttribute("aria-pressed") !== "true") button.scrollIntoView({block: "nearest", inline: "nearest"});
      button.setAttribute("aria-pressed", String(on));
    }
    $("spin-shape-plain").disabled = !this.shape;
    $("spin-shape-undo").disabled = !this.before.length;
    $("spin-shape-save").disabled = !this.shape || kept >= 0;
    this.paint();
  }

  async keep() {
    const {shape} = this, face = this.swirl.small(112), name = (await entered(t("library.name"), t(`spin.style.${shape.style}`)))?.trim();
    if (!name) return;
    this.saved = [{name: name.slice(0, 40), face, shape}, ...this.saved].slice(0, KEPT);
    store("spin-shapes", this.saved);
    this.faces();
    this.draw();
  }
}
