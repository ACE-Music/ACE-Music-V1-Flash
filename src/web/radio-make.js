// Making an album in Radio. Its card lies open below the set: songs of the library go onto the two
// sides, by dragging them or with their button, and the album gets a name and a cover. Every change is
// kept at once, as in the library, and the order on the page is the order of the album.
import {$, el} from "/dom.js";
import {t} from "/i18n.js";
import {clock} from "/numbers.js";
import {OUT} from "/albums.js";
import {coverOf, draw, PRINTS} from "/albums-art.js";
import {bright, lookOf} from "/radio-art.js";
import {lay, SIDE, sideFor} from "/radio.js";

const sign = (path) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${path}"/></svg>`, PLUS = sign("M8 3v10M3 8h10"), THERE = sign("m3.5 8.5 3 3 6-7");
const pictureOf = (id) => `/api/sessions/${id}/cover`, sum = (songs) => songs.reduce((all, {seconds}) => all + seconds, 0);

/** Which side the next song goes onto: the second once it has begun, or when the first has no room. */
export const sideOf = ([first, second], seconds) => second.length || first.length && sum(first) + seconds > SIDE ? 1 : 0;

export class Maker {
  constructor(view) {
    this.view = view;
    this.rows = new Map();       // every song that is known here, by its ID: {id, title, seconds}
    this.build();
  }
  get page() { return this.view.radio.page; }
  get shown() { return !$("radio-make").hidden; }
  /** The album as the library has it. */
  get list() { return this.page.playlists().find(({id}) => id === this.id); }
  /** What lies on the two sides. */
  get sides() { return this.lists.map((list) => [...list.children].map((node) => this.rows.get(node.dataset.song))); }

  /** An album to change, or nothing for a new one. */
  async open(list) {
    this.id = list?.id ?? null;
    this.fresh = !list;
    this.print = list?.print ?? PRINTS[Math.floor(Math.random() * PRINTS.length)];
    this.name.value = list?.name ?? "";
    this.artist.value = list?.artist ?? "";
    this.search.value = "";
    for (const side of this.lists) side.replaceChildren();
    $("radio-make").hidden = false;
    this.show();
    try {
      await Promise.all([this.find(), list && this.fill(list)]);
    } catch (error) { this.page.problem(error.message); }
    if (this.shown) this.search.focus({preventScroll: true});
  }
  async close() {
    $("radio-make").hidden = true;
    const {id, fresh} = this, empty = !this.sides.flat().length;
    await this.saving;
    if (fresh && id && empty) await this.page.drop(id);
  }
  /** The songs an album has already, on the sides they are on. */
  async fill(list) {
    const found = new Map();
    for (let at = 0; at < list.songs.length; at += 100) for (const row of await this.ask({songs: list.songs.slice(at, at + 100), limit: 100})) found.set(row.id, row);
    if (this.id !== list.id) return;
    const songs = list.songs.filter((id) => found.has(id)), laid = songs.map((id) => ({length: found.get(id).seconds, turned: id === list.side_b}));
    lay(laid, sideFor(laid)).forEach(({side}, i) => this.lists[Math.min(side, 1)].append(this.row(songs[i])));
    this.show();
  }
  async ask(query) {
    const {sessions} = await this.page.api(`/api/sessions?${new URLSearchParams({kind: "music", ...query})}`);
    const rows = sessions.filter((one) => ["complete", "stopped"].includes(one.status) && one.seconds > 0);
    for (const {id, title, caption, seconds} of rows) this.rows.set(id, {id, title: title || caption, seconds});
    return rows;
  }
  /** The songs to choose from. */
  async find() {
    const turn = this.asked = Symbol("search"), rows = await this.ask({q: this.search.value.trim(), limit: 100});
    if (this.asked !== turn) return;
    this.found.replaceChildren(...rows.map(({id}) => {
      const {title, seconds} = this.rows.get(id), node = el("li", {draggable: true}, el("img", {src: pictureOf(id), alt: "", loading: "lazy", draggable: false, onerror() { this.style.visibility = "hidden"; }}), el("b", {dir: "auto"}, title), el("time", {}, clock(seconds)));
      const put = el("button", {type: "button"});
      put.onclick = () => { if (this.node(id)) this.node(id).remove(); else this.lists[sideOf(this.sides, seconds)].append(this.row(id)); this.changed(); };
      node.dataset.song = id;
      node.append(put);
      return node;
    }));
    this.mark();
  }
  node(id) { return this.lists.flatMap((list) => [...list.children]).find((one) => one.dataset.song === id); }
  /** A song on the card. */
  row(id) {
    const {title, seconds} = this.rows.get(id), node = el("li", {draggable: true}, el("i"), el("b", {dir: "auto"}, title), el("time", {}, clock(seconds))), out = el("button", {type: "button", innerHTML: OUT});
    node.dataset.song = id;
    out.setAttribute("aria-label", `${t("library.take_off")}: ${title}`);
    out.onclick = () => { const next = node.nextElementSibling ?? node.previousElementSibling; node.remove(); next?.querySelector("button").focus(); this.changed(); };
    node.append(out);
    return node;
  }

  // ---- What one sees ----
  mark() {
    for (const node of this.found.children) {
      const on = Boolean(this.node(node.dataset.song)), put = node.lastElementChild;
      node.toggleAttribute("data-in", on);
      put.innerHTML = on ? THERE : PLUS;
      put.setAttribute("aria-pressed", String(on));
      put.setAttribute("aria-label", `${t("radio.make.add")}: ${this.rows.get(node.dataset.song).title}`);
    }
  }
  show() {
    const {sides, list} = this, all = sides.flat(), [paper, band, stripe] = lookOf(this.print).print;
    const side = sideFor(sides.flatMap((songs, face) => songs.map(({seconds}, i) => ({length: seconds, turned: face === 1 && !i})))), {style} = $("radio-make");
    for (const [name, value] of Object.entries({"--paper": paper, "--band": band, "--stripe": stripe, "--on": bright(band) > .5 ? "#131315" : "#fbfaf6"})) style.setProperty(name, value);
    sides.forEach((songs, i) => {
      const free = Math.max(0, side - sum(songs));
      this.free[i].textContent = t("radio.make.left", {count: Math.floor(free / 60)});
      this.lists[i].parentNode.style.setProperty("--used", `${100 - 100 * free / side}%`);
    });
    this.name.placeholder = all[0]?.title ?? t("library.name");
    this.done.disabled = !all.length;
    const cover = list && coverOf(list);
    $("make-prints").replaceChildren(...PRINTS.map((print) => {
      const paper = el("canvas", {width: 1, height: 1}), pick = el("button", {type: "button"}, paper);
      draw(paper, {print}, 128);
      pick.setAttribute("aria-label", print);
      pick.setAttribute("aria-pressed", String(!cover && print === this.print));
      pick.onclick = () => { this.print = print; this.plain = true; this.changed(); $("make-prints").children[PRINTS.indexOf(print)].focus({preventScroll: true}); };
      return pick;
    }), this.own(cover));
    this.mark();
  }
  /** A picture of one's own, or that of a song: the window the library has for it. */
  own(cover) {
    const node = el("button", {type: "button", className: "own", title: t("library.cover"), disabled: !this.sides.flat().length});
    if (cover) node.append(el("img", {src: cover, alt: ""})); else node.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3" width="12" height="10" rx="2"/><path d="m2.5 11 3.4-3.4 2.6 2.6 2-2 3 3"/><circle cx="10.6" cy="6" r=".9"/></svg>';
    node.setAttribute("aria-label", t("library.cover"));
    node.setAttribute("aria-pressed", String(Boolean(cover)));
    node.onclick = async () => {
      await this.saving;
      if (!this.list) return;
      await this.page.dress(this.list);          // until the window is closed
      if (!this.shown) return;
      this.print = this.list.print;
      this.show();
    };
    return node;
  }

  // ---- What is kept ----
  changed() {
    this.show();
    this.again = true;
    this.saving ??= (async () => {
      try { while (this.again) { this.again = false; await this.keep(); } } catch (error) { this.page.problem(error.message); } finally { this.saving = null; }
      if (this.shown) this.show();
    })();
  }
  /** Bring the library to what is seen here. */
  async keep() {
    const {page} = this, [first, second] = this.sides.map((songs) => songs.map(({id}) => id)), songs = [...first, ...second];
    if (!this.id && !songs.length) return;
    const name = this.name.value.trim() || this.list?.name || this.rows.get(songs[0]).title, artist = this.artist.value.trim() || null, {print, plain} = this;
    const id = this.id ??= await page.list(name, print), had = page.playlist(id) ?? [];
    for (const song of had) if (!songs.includes(song)) await page.change("remove_song", {id, song});
    for (const song of songs) if (!had.includes(song)) await page.change("add_song", {id, song});
    if (page.playlist(id).join() !== songs.join()) await page.change("order_playlist", {id, songs});
    if (this.list.name !== name) await page.change("rename_playlist", {id, name});
    const wanted = {album: true, artist, print, side_b: first.length && second.length ? second[0] : null, ...plain && {cover: null}};
    if (Object.entries(wanted).some(([key, value]) => (this.list[key] ?? null) !== value)) await page.change("edit_playlist", {id, ...wanted});
    if (plain) this.plain = false;
  }

  // ---- Moving songs ----
  /** A song that is held lies at its new place already; let go elsewhere, it goes back. */
  drags() {
    let held = null, back = null;
    const lay = ({target, clientY}) => {
      const list = target.closest(".make-side")?.querySelector("ol");
      if (!list || !held) return;
      const below = [...list.children].find((one) => one !== held && clientY < one.getBoundingClientRect().top + one.offsetHeight / 2) ?? null;
      if (held.parentNode !== list || held.nextElementSibling !== below) list.insertBefore(held, below);
    };
    const root = $("radio-make");
    root.addEventListener("dragstart", (event) => {
      const node = event.target.closest?.("li"), id = node?.dataset.song;
      if (!id) return;
      event.dataTransfer.effectAllowed = "copyMove";
      event.dataTransfer.setData("text/plain", this.rows.get(id).title);
      held = this.node(id) ?? this.row(id);
      back = held.parentNode ? {list: held.parentNode, next: held.nextElementSibling} : null;
      requestAnimationFrame(() => { if (held) held.dataset.held = ""; });
    });
    root.addEventListener("dragover", (event) => { if (!held || !event.target.closest(".make-side")) return; event.preventDefault(); lay(event); });
    root.addEventListener("drop", (event) => { if (!held || !event.target.closest(".make-side")) return; event.preventDefault(); delete held.dataset.held; held = null; this.changed(); });
    root.addEventListener("dragend", () => {
      if (!held) return;
      delete held.dataset.held;
      if (back) back.list.insertBefore(held, back.next); else held.remove();
      held = null;
    });
    // The same with Alt and the arrow keys.
    root.addEventListener("keydown", (event) => {
      const step = {ArrowUp: -1, ArrowDown: 1}[event.key], node = event.target.closest(".make-side li"), side = this.lists.indexOf(node?.parentNode), focus = event.target;
      if (!event.altKey || !step || !node) return;
      event.preventDefault();
      const other = step < 0 ? node.previousElementSibling : node.nextElementSibling;
      if (other) other[step < 0 ? "before" : "after"](node); else if (side === (step < 0 ? 1 : 0)) this.lists[1 - side][step < 0 ? "append" : "prepend"](node); else return;
      focus.focus();
      this.changed();
    });
  }

  build() {
    const field = (id, word, type = "text") => { const node = el("input", {id, type, autocomplete: "off", dir: "auto", maxLength: 200}); node.dataset.i18nAttr = `placeholder:${word};aria-label:${word}`; node.placeholder = t(word); node.setAttribute("aria-label", t(word)); return node; };
    this.search = field("make-search", "project.songs.search", "search");
    this.name = field("make-name", "library.name");
    this.artist = field("make-artist", "library.artist");
    this.found = el("ol", {id: "make-found"});
    this.lists = [el("ol"), el("ol")];
    this.free = [el("span"), el("span")];
    this.done = el("button", {id: "make-done", type: "button"}, t("spin.done"));
    this.done.dataset.i18n = "spin.done";
    const side = (i) => el("section", {className: "make-side"}, el("header", {}, el("b", {}, "AB"[i]), this.free[i]), el("i"), this.lists[i]);
    $("radio-make").replaceChildren(
      el("div", {className: "make-songs"}, this.search, this.found),
      el("div", {className: "make-card"}, el("div", {className: "make-names"}, this.name, this.artist), side(0), side(1)),
      el("div", {className: "make-print"}, el("div", {id: "make-prints"}), this.done),
    );
    let waiting;
    this.search.oninput = () => { clearTimeout(waiting); waiting = setTimeout(() => this.find().catch((error) => this.page.problem(error.message)), 200); };
    for (const name of [this.name, this.artist]) { name.onchange = () => this.changed(); name.onkeydown = (event) => { if (event.key === "Enter") name.blur(); }; }
    // It is in the deck then.
    this.done.onclick = async () => { await this.saving; const {list} = this; this.view.make(false); if (list) this.view.radio.open(list); };
    this.drags();
  }
}
