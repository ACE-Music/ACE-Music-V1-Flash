// Where one listens to Radio: the scenes there are, and the small window that changes them.
//
// A scene is a module like radio-scene.js. It has two arrangements of what is in its picture (`WIDE`
// and `TALL`), says how much of it a window shows (`fit`), may have pictures to load (`pictures`),
// and draws itself (`Scene`). What it prints, its display and what one can touch there are those of
// the cassette, unless it brings its own `Prints`, `Display` or `Hands`.
import {$, el, store, stored} from "/dom.js";
import {t} from "/i18n.js";
import * as cassette from "/radio-scene.js";

const PLACES = {cassette: async () => cassette, record: () => import("/radio-record.js"), booth: () => import("/radio-booth.js"), console: () => import("/radio-console.js"), cartoon: () => import("/radio-cartoon.js")};
/** The one that was chosen last. */
export const chosen = () => Object.hasOwn(PLACES, stored("radio-place")) ? stored("radio-place") : "cassette";
/** A scene that does not come leaves one with the first. */
export async function placeOf(name) {
  try { return [name, await PLACES[name]()]; } catch (error) { console.warn("Radio's picture", error); return ["cassette", cassette]; }
}

export class Places {
  /** `view` is shown somewhere else with `go(name)`. */
  constructor(view) { this.view = view; }
  get shown() { return !$("radio-places").hidden; }
  show(open = !this.shown) {
    $("radio-places").hidden = !open;
    $("radio-style").setAttribute("aria-expanded", String(open));
    if (!open) return;
    $("radio-pictures").replaceChildren(...Object.keys(PLACES).map((name, i, all) => {
      const one = el("button", {type: "button"}, el("i"), el("span", {}, t(`radio.place.${name}`)));
      one.style.setProperty("--at", i / (all.length - 1));          // its part of radio-places.webp
      one.setAttribute("aria-pressed", String(name === chosen()));
      one.onclick = () => {
        store("radio-place", name);
        for (const other of $("radio-pictures").children) other.setAttribute("aria-pressed", String(other === one));
        this.view.go(name);
      };
      return one;
    }));
    $("radio-pictures").querySelector("[aria-pressed=true]").focus({preventScroll: true});
  }
}
