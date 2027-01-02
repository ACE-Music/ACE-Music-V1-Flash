// The drawer of Radio, with everything that can be put into the deck. Albums stand with their fronts
// outward, and so does what is picked from the library; tapes that Radio has recorded are white, with
// a label written by hand; playlists show their backs.
import {$, el} from "/dom.js";
import {t, language} from "/i18n.js";
import {entered} from "/ask.js";
import {bright, lookOf} from "/radio-art.js";
import {draw} from "/albums-art.js";
import {COUNTS} from "/radio.js";

/** What the songs of a station are called in their descriptions, whoever wrote them. */
const STYLES = {
  focus: /ambient|氛围/i, lofi: /lo-?fi/i, guofeng: /chinese (style|ballad|folk)|guzheng|国风|古风|中国风/i, soul: /r&b|rnb|soul|灵魂/i, evening: /\bfolk\b|民谣/i, jazz: /jazz|bossa|爵士/i,
  epic: /cinematic|orchestra|史诗|管弦/i, night: /synthwave|retrowave|合成器浪潮/i, citypop: /city[ -]?pop|城市流行/i, joy: /\bpop\b|disco|流行/i, garage: /garage|车库/i, handpan: /\btrap\b|handpan|手碟/i, rock: /rock|摇滚/i,
};
const WEEK = 7 * 24 * 3600, FEW = 4, MANY = 16, BEST = 6;      // songs of a picked tape, and how many styles
/** Tapes made of the songs one has: the liked ones, those of this week, and the best of each style there is enough of. */
export function picks(songs, stations, now = Date.now() / 1000) {
  const good = songs.filter((one) => one.status === "complete" && !(one.rating < 0) && one.seconds > 20), tape = (id, name, print, all) => ({id: `pick-${id}`, name, print, songs: all.slice(0, MANY).map((one) => one.id)});
  const liked = good.filter((one) => one.rating > 0), fresh = good.filter((one) => now - one.updated < WEEK).sort((a, b) => b.updated - a.updated);
  const styles = stations.filter(({id}) => Object.hasOwn(STYLES, id)).map((one) => ({...one, all: good.filter(({caption}) => STYLES[one.id].test(caption))})).filter(({all}) => all.length >= FEW).sort((a, b) => b.all.length - a.all.length).slice(0, BEST);
  // The first two look like none of the others.
  const [one, two] = Object.keys(STYLES).reverse().filter((id) => !styles.some((style) => style.id === id));
  return [
    ...(liked.length >= FEW ? [tape("liked", t("radio.liked"), one, liked)] : []), ...(fresh.length >= FEW ? [tape("week", t("radio.week"), two, fresh)] : []),
    ...styles.map(({id, name, all}) => tape(id, t("radio.best", {name}), id, all)),
  ];
}

export class Drawer {
  /** `named(station)` is what a station is called. */
  constructor(view, named) {
    this.view = view;
    this.named = named;
    this.picked = [];
  }
  get radio() { return this.view.radio; }
  get shown() { const shelf = $("radio-shelf"); return !shelf.hidden && !shelf.dataset.goes; }

  /** Look for what can be picked, before anybody asks for it. */
  async look() {
    const {page, stations} = this.radio;
    const {sessions} = await page.api(`/api/sessions?${new URLSearchParams({kind: "music", sort: "liked", limit: 400})}`);
    this.picked = picks(sessions, stations.filter((one) => !one.own).map((one) => ({id: one.id, name: this.named(one)})));
    if (this.shown) this.fill();
  }
  open() {
    clearTimeout(this.going);
    delete $("radio-shelf").dataset.goes;
    $("radio-shelf").hidden = false;
    $("radio-tapes").setAttribute("aria-expanded", "true");
    this.fill();
    this.look().catch(() => { /* what is there already is enough */ });
    $("radio-spines").querySelector("button")?.focus({preventScroll: true});
  }
  close() {
    const shelf = $("radio-shelf");
    shelf.dataset.goes = "true";
    this.going = setTimeout(() => { shelf.hidden = true; delete shelf.dataset.goes; }, this.view.calm ? 0 : 500);
    $("radio-tapes").setAttribute("aria-expanded", "false");
  }
  /** Recorded ones are called by their station and the day. */
  reel(one) {
    const station = this.radio.stations.find(({id}) => id === one.station);
    const label = station ? this.named(station) : "Radio", day = new Intl.DateTimeFormat(language, {month: "short", day: "numeric"}).format(one.made);
    return {...one, label, day, name: `${label} ${day}`, print: one.station, reel: one};
  }

  fill() {
    const {radio} = this, lists = radio.page.playlists().filter((one) => one.songs.length), reels = radio.reels.filter((one) => !one.list && one.songs.length).map((one) => this.reel(one));
    const fronts = [...lists.filter((one) => one.album), ...this.picked], backs = lists.filter((one) => !one.album);
    const group = (word, tapes, make) => tapes.length ? el("section", {}, el("h3", {}, t(word)), el("div", {}, ...tapes.map(make))) : null;
    const held = document.activeElement?.dataset?.tape;
    const groups = [el("section", {}, el("h3", {}, t("radio.featured")), el("div", {}, this.make(), ...fronts.map((one) => this.front(one)))), group("radio.recorded", reels, (one) => this.white(one)), group("library.playlist", backs, (one) => this.back(one))];
    // Nothing has been heard yet: a white tape for every station.
    if (!fronts.length && !reels.length && !backs.length) groups.push(group("radio.auto", radio.stations.map((station) => ({id: station.id, name: this.named(station), print: station.id, station})), (one) => this.back(one, true)));
    else groups.push(group("radio.blank", [radio.station], (station) => this.blank(station)));
    $("radio-spines").replaceChildren(...groups.filter(Boolean));
    if (held) $("radio-spines").querySelector(`[data-tape="${CSS.escape(held)}"]`)?.focus({preventScroll: true});
  }
  /** What every tape in the drawer does. */
  tape(one, kind, ...children) {
    const {radio, view} = this, node = el("button", {type: "button", className: `tape ${kind}`}, ...children);
    node.dataset.tape = one.id;
    node.setAttribute("aria-label", one.songs ? `${one.name}, ${t("spin.songs.count", {count: one.songs.length})}` : one.name);
    const here = one.reel ? radio.reel === one.reel || radio.list?.id === one.id : radio.list?.id === one.id;
    node.setAttribute("aria-current", String(here));
    node.onclick = () => {
      view.picked = node;          // the tape is taken from here; the drawer goes down when it is in the air
      if (one.fresh) radio.fresh(); else if (one.station && !one.songs) radio.tune(one.station); else if (!here) radio.open(one); else if (!radio.on) radio.toggle();
      if (view.picked) { view.picked = null; view.shelf(false); }
    };
    return node;
  }
  /** A box with its front outward. */
  front(one) {
    const paper = el("canvas", {width: 1, height: 1});
    draw(paper, one, 424, 1.61);
    const node = this.tape(one, "case", paper);
    if (!one.album) return node;
    const change = el("button", {type: "button", className: "name"}, t("radio.make.change"));
    change.onclick = (event) => { event.stopPropagation(); this.view.make(one); };
    return el("div", {className: "recorded"}, node, change);
  }
  /** An empty case: an album one makes. */
  make() {
    const sign = el("span", {innerHTML: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5v11M2.5 8h11"/></svg>'}, el("b", {}, t("radio.make"))), node = el("button", {type: "button", className: "tape case empty"}, sign);
    node.dataset.tape = "make";
    node.onclick = (event) => { event.stopPropagation(); this.view.make(true); };
    return node;
  }
  /** A white one, as it came out of the deck. Naming it keeps it. */
  white(one) {
    const [, band, stripe] = lookOf(one.print).print, node = this.tape(one, "case white", el("span", {className: "label", dir: "auto"}, el("b", {}, one.label), el("small", {}, one.day)));
    node.style.setProperty("--band", band);
    node.style.setProperty("--stripe", stripe);
    const keep = el("button", {type: "button", className: "name"}, t("radio.name"));
    keep.onclick = async (event) => {
      event.stopPropagation();
      const name = await entered(t("library.name"), one.name);
      if (!name?.trim()) return;
      try { await this.radio.name(one.reel, name.trim()); } catch (error) { this.radio.page.problem(error.message); }
      this.fill();
    };
    return el("div", {className: "recorded"}, node, keep);
  }
  /** One without anything on it: the station goes on and is recorded there. */
  blank(station) {
    const sign = document.createElementNS("http://www.w3.org/2000/svg", "svg"), [, band, stripe] = lookOf(station.id).print;
    sign.setAttribute("viewBox", "0 0 16 16");
    sign.innerHTML = '<path d="M8 2.5v11M2.5 8h11"/>';
    const {radio} = this, many = (count) => count ? t("spin.songs.count", {count}) : t("radio.count.none");
    const node = this.tape({id: "blank", name: t("radio.auto"), fresh: true}, "case white blank", el("span", {className: "label"}, sign, el("b", {}, t("radio.auto")), el("small", {}, many(radio.limit))));
    node.style.setProperty("--band", band);
    node.style.setProperty("--stripe", stripe);
    // How many songs go onto it.
    const counts = COUNTS.map((count) => {
      const choice = el("button", {type: "button"}, String(count || "∞"));
      choice.setAttribute("aria-label", many(count));
      choice.setAttribute("aria-pressed", String(count === radio.limit));
      choice.onclick = (event) => { event.stopPropagation(); radio.count(count); this.fill(); };
      choice.dataset.tape = `count-${count}`;
      return choice;
    });
    const row = el("div", {className: "counts"}, ...counts);
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", t("radio.count.title"));
    return el("div", {className: "recorded"}, node, row);
  }
  /** A back, as they stand in a rack. */
  back(one, white = false) {
    const [paper, band, stripe] = lookOf(one.print || one.id).print, node = this.tape(one, white ? "back white" : "back", el("span", {dir: "auto"}, one.name), one.songs && el("small", {}, String(one.songs.length)));
    for (const [name, value] of Object.entries({"--paper": white ? "#efebe0" : paper, "--band": band, "--stripe": stripe, "--text": white || bright(paper) > .5 ? "#17171a" : "#f6f3ea"})) node.style.setProperty(name, value);
    node.style.height = `${96 - one.name.length * 3 % 5}%`;
    return node;
  }
}
