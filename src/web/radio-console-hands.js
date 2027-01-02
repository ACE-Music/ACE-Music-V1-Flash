// What one touches on the mixing desk (radio-console.js). It lies on the slope, in the same perspective as the
// picture. The six faders with red caps are ordinary sliders nobody sees: five of the page's tone, and its volume.
import {$, el} from "/dom.js";
import {t} from "/i18n.js";
import {DOTS} from "/radio-scene.js";
import {Hands as Plain} from "/radio-hands.js";
import {FADERS, reading} from "/tone-panel.js";

const WORDS = [...FADERS.map(({word}) => word), "now.volume"], LYING = ["glass", "words", "knob", "keys", "list"];
const SAID = 1400;       // milliseconds for which the tape shows how far a fader is, after it was moved

export class Hands extends Plain {
  constructor(view) {
    super(view);
    const {tone, volume} = view.radio.page, loud = this.loud = el("input", {type: "range", min: 0, max: 100, step: 1}), set = (value) => { loud.value = volume.value = value; volume.dispatchEvent(new Event("input")); };
    loud.setAttribute("aria-label", t("now.volume"));
    loud.oninput = () => set(loud.value);
    loud.ondblclick = () => { set(100); this.tell(5); };
    this.sliders = [...tone.faders("radio-console"), loud];
    // The page keeps its faders for the next time, without what is added to them here.
    const {signal} = this.gone = new AbortController();
    for (const [i, node] of this.sliders.entries()) {
      node.classList.add("radio-fader");
      node.addEventListener("input", () => this.tell(i), {signal});
      // They have the arrow keys for themselves, which choose a station elsewhere.
      node.addEventListener("keydown", (event) => { if (/^(Arrow|Page|Home|End)/.test(event.key)) event.stopPropagation(); }, {signal});
    }
    // Beside the others: the perspective is only for the children of the set.
    $("radio-list").before(...this.sliders);
    tone.show();
  }
  end() {
    this.gone.abort();
    for (const node of this.sliders) node.remove();
    for (const name of LYING) $(`radio-${name}`).style.transform = "";
    Object.assign($("radio-set").style, {perspective: "", perspectiveOrigin: ""});
  }
  tell(i) { this.said = {i, until: performance.now() + SAID}; this.view.stale = true; }
  forget() { super.forget(); this.taped = this.inked = null; }

  // ---- Where things are ----
  /** Lays a node on the slope: its middle and half its size there, how far above it, and how it is turned. */
  lay(node, [x, s, wide, high, up = 0, turn = 0]) {
    const {one, room} = this.view.room, {angle, top, back} = this.layout.lean, a = angle * Math.PI / 180, y = top + Math.cos(a) * s - Math.sin(a) * up, z = back + Math.sin(a) * s + Math.cos(a) * up;
    for (const [name, value] of Object.entries({left: x - wide - room[0], top: y - high - room[1], width: 2 * wide, height: 2 * high})) node.style[name] = `${value * one}px`;
    node.style.transform = `translateZ(${z * one}px) rotateX(${angle}deg) rotateZ(${turn}rad)`;
    return node;
  }
  fit() {
    const {dial, words, knob, keyRow, eye, faders} = this.layout, {one, room} = this.view.room;
    Object.assign($("radio-set").style, {perspective: `${eye[2] * one}px`, perspectiveOrigin: `${(eye[0] - room[0]) * one}px ${(eye[1] - room[1]) * one}px`});
    for (const [name, box] of Object.entries({glass: dial, words, knob, keys: keyRow})) this.lay($(`radio-${name}`), box);
    faders.forEach(({x, top, bottom, width, cap, up}, i) => this.lay(this.sliders[i], [x, (top + bottom) / 2, width / 2, (bottom - top + cap) / 2, up]).style.setProperty("--cap", `${cap * one}px`));
    // A long word is written smaller, so that it has room on its key.
    for (const word of $("radio-keys").querySelectorAll("span")) {
      word.style.fontSize = "";
      const size = parseFloat(getComputedStyle(word).fontSize), part = word.clientWidth / word.scrollWidth;
      if (part < 1) word.style.fontSize = `${Math.max(7.2, size * part * .98)}px`;
    }
    this.songs();
    this.scale();
  }
  songs() { this.lay($("radio-list"), this.layout.list); }
  /** The kept tapes are in the drawer alone. */
  spine() { return null; }

  // ---- Every frame ----
  move(scene, {gone, sounding, loud}) {
    const {view, sliders} = this, {page} = view.radio, {value} = page.tone, volume = Number(page.volume.value), {until, i} = this.said ?? {};
    if (sliders[5].value !== page.volume.value) sliders[5].value = page.volume.value;
    if (sliders[5].ariaValueText !== `${volume}%`) sliders[5].ariaValueText = `${volume}%`;
    scene.tone = {on: value.on, ...Object.fromEntries(FADERS.map((one) => [one.name, one.get(value) / one.max])), volume: volume / 100};
    scene.hear(sounding ? page.spectrum?.() : null, loud, gone, view.calm);
    // What is written on the tape over the faders, and how far the one is that is being moved.
    const names = WORDS.map(t);
    if (until > performance.now()) { names[i] = i < 5 ? `${reading(FADERS[i], FADERS[i].get(value))}${FADERS[i].min ? " dB" : ""}` : `${volume}%`; view.stale = true; }
    const key = names.join("\n");
    if (key !== this.taped) { this.taped = key; view.prints.names(names); scene.picture("prints", view.prints.canvas); view.stale = true; }
    if (scene.goal !== this.inked) { this.inked = scene.goal; for (const [name, colour] of Object.entries(scene.inks)) $("radio").style.setProperty(`--ink-${name}`, colour); }
    // Set in the panel, or in another window: the picture follows at once, even where nothing else moves.
    const stands = JSON.stringify(scene.tone);
    if (stands !== this.stands) { this.stands = stands; view.stale = true; }
  }
}
