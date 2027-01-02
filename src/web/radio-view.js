// What one sees of Radio: a radio-cassette at night in the light of the station, the scale with its
// needle, the tape that turns as a real one does, and keys that stay down. The picture is made by
// radio-scene.js; here is what it shows, and what one touches, which lies over it.
import {$, el, store, stored, whileHeld} from "/dom.js";
import {t, language} from "/i18n.js";
import {clock} from "/numbers.js";
import {nameOf} from "/spin-view.js";
import {COUNTS, lay} from "/radio.js";
import {Display, lightOf, lookOf, Prints, ROWS} from "/radio-art.js";
import * as cassette from "/radio-scene.js";
import {Hands, LOW, within} from "/radio-hands.js";
import {Mechanism} from "/radio-noise.js";
import {Drawer} from "/radio-tapes.js";
import {Maker} from "/radio-make.js";
import {chosen, placeOf, Places} from "/radio-places.js";
import {coverOf} from "/albums-art.js";
import {fill, Lit} from "/full-screen.js";

const button = (...children) => el("button", {type: "button"}, ...children);
const calm = matchMedia("(prefers-reduced-motion: reduce)");
export const stationName = ({id, own, mix}) => own ? (mix.parts.length ? mix.parts.slice(0, 2).map(nameOf).join(" · ") : t("spin.custom")) : t(`spin.preset.${id}`);

export class RadioView {
  constructor(radio) {
    this.radio = radio;
    this.bpm = 105;              // where the needle stands
    this.shown = 0;              // how far the tape is wound in the picture
    this.turning = 0;            // how fast the reels turn, from 0 to 1
    this.usual = 0;              // the bass of the last half second
    this.room = {one: 3, room: [0, 0]};
    this.noise = new Mechanism(() => Number(radio.page.volume.value) / Number(radio.page.volume.max || 1));
    this.drawer = new Drawer(this, stationName);
    this.maker = new Maker(this);
    this.screen = new Lit();
    this.places = new Places(this);
    this.furnish("cassette", cassette);
    this.build();
  }
  get hidden() { return $("radio").hidden; }
  get calm() { return calm.matches; }
  get layout() { const {TALL, WIDE} = this.place; return innerWidth < innerHeight * 1.1 ? TALL : WIDE; }
  /** What is printed is made for the size it has in the picture. */
  get prints() {
    const {layout} = this;
    if (this.paper?.layout !== layout) this.paper = {layout, prints: new (this.place.Prints ?? Prints)(layout)};
    return this.paper.prints;
  }
  name(station) { return stationName(station); }
  /** Another scene, with what belongs to it. */
  furnish(name, place) {
    this.hands?.end();
    Object.assign(this, {placed: name, place});
    const kept = $("radio-tapes").lastElementChild;
    kept.textContent = t(kept.dataset.i18n = place.KEPT ?? "radio.tapes");
    this.paper = null;
    this.display = new (place.Display ?? Display)();
    this.hands = new (place.Hands ?? Hands)(this);
  }

  // ---- Opening and closing ----
  open() {
    if (this.hidden) this.from = document.activeElement;
    $("radio").hidden = false;
    document.body.classList.add("radio-shown");
    const {radio} = this;
    if (!radio.station) { radio.station = radio.lastStation; radio.mix = radio.station.mix; }
    if (!radio.list) this.bpm = radio.station.bpm;
    this.go(chosen());
    $("radio-close").focus();
  }
  /** Another picture to listen in. */
  async go(name) {
    const turn = this.going = Symbol("go");
    $("radio").dataset.ready = "false";
    const [found, place] = await placeOf(name);
    if (this.going !== turn || this.hidden) return;
    if (place !== this.place) { this.leave(); this.furnish(found, place); }
    this.fit();
    this.dress();
    this.show();
    await this.start().catch((error) => { console.warn("Radio's picture", error); });
  }
  /** The picture goes, and the graphics card has its memory back. */
  leave() {
    this.starting = null;
    const {scene} = this;
    this.scene = null;
    scene?.end();
  }
  /** The picture is made anew each time Radio opens. */
  async start() {
    const {layout, place} = this, turn = this.starting = Symbol("start"), images = await place.pictures?.(layout);
    if (this.starting !== turn || this.hidden) return;
    const fresh = () => { const old = $("radio-scene"), canvas = old.cloneNode(); old.replaceWith(canvas); return canvas; };
    let canvas = fresh(), scene;
    try { scene = new place.Scene(canvas, this.radio.page); } catch (error) {
      console.warn("Radio without WebGL", error);
      const {Still} = await (place.still?.() ?? import("/radio-still.js"));
      if (this.starting !== turn || this.hidden) return;
      scene = new Still(canvas = fresh());
    }
    scene.arrange(layout, images);
    canvas.addEventListener("webglcontextlost", () => { if (this.scene === scene) { this.scene = null; setTimeout(() => { if (!this.hidden) this.start().catch(console.warn); }, 800); } });
    this.scene?.end();
    this.scene = scene;
    this.printed = null;
    this.hands.forget();
    this.hands.fit();
    this.dress();
    this.show();
    scene.ease(1);
    this.point();
    $("radio").dataset.ready = "true";
    this.run();
  }
  close() {
    this.shelf(false);
    this.make(false);
    this.full(false);
    this.noise.hiss(0);
    this.noise.whirr(false);
    this.rate = null;
    this.going = null;
    this.places.show(false);
    this.leave();
    $("radio").hidden = true;
    $("radio").dataset.ready = "false";
    document.body.classList.remove("radio-shown");
    if (this.radio.songs.length && !this.radio.list) this.radio.page.left?.();
    (this.from?.isConnected ? this.from : $("radio-open")).focus();
  }

  // ---- Full screen ----
  /** The whole screen. What lies over the picture steps aside until somebody moves. */
  full(on = !this.whole) {
    if (Boolean(this.whole) === on) return;
    this.whole = on;
    fill(on, () => this.whole);
    this.screen.keep(on);
    $("radio-full").title = t(on ? "score.exit_fullscreen" : "score.fullscreen");
    $("radio-full").setAttribute("aria-label", $("radio-full").title);
    this.touched();
  }
  touched() {
    clearTimeout(this.resting);
    delete $("radio").dataset.still;
    if (this.whole) this.resting = setTimeout(() => {
      if (this.drawer.shown || this.maker.shown || this.places.shown || !this.radio.on || !this.radio.page.playing() || document.querySelector("dialog[open]")) { this.touched(); return; }
      document.activeElement?.blur?.();
      $("radio").dataset.still = "true";
    }, 2600);
  }

  // ---- Where things are ----
  /** Puts what one touches over its picture. */
  fit() {
    const {layout, place} = this, {alone} = this.room = place.fit(layout, innerWidth, innerHeight), {dataset, style} = $("radio");
    this.stations = this.radio.stations;
    style.setProperty("--mm", `${this.room.one}px`);
    style.setProperty("--rows", layout.rows ?? ROWS);
    Object.assign(dataset, {place: this.placed, tall: String(layout === place.TALL), alone: String(alone)});
    this.hands.fit();
    this.point();
    if (this.scene && this.scene.layout !== layout) this.start().catch(console.warn);
  }

  // ---- The scale ----
  nearest(bpm = this.bpm) { return this.stations.reduce((best, one) => Math.abs(one.bpm - bpm) < Math.abs(best.bpm - bpm) ? one : best); }
  /** Needle, knob and names, wherever the dial is. */
  point() {
    const {hands} = this, near = this.nearest(), off = Math.abs(near.bpm - this.bpm), glass = $("radio-glass");
    hands.point(this.bpm);
    this.stale = true;
    hands.names.forEach((name, i) => name.setAttribute("aria-current", String(off < .6 && this.stations[i] === near)));
    glass.setAttribute("aria-valuemin", LOW);
    glass.setAttribute("aria-valuemax", hands.high);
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
        if (moved()) { this.moving = true; this.bpm = within(this.bpm + move(now, last), LOW, this.hands.high); this.point(); }
        last = now;
      }, (now) => { if (moved()) this.settle(); else if (now.type === "pointerup") tap?.(now); });
    };
  }

  // ---- The tape ----
  get title() { const {list, station} = this.radio; return list?.label ?? list?.name ?? stationName(station); }
  /** The light, and what is printed, for the station or the playlist in the deck. */
  dress() {
    const {radio, scene} = this, {list, station} = radio, light = this.look = lookOf(list ? list.print || list.id : station.id);
    this.face = radio.place.side;
    const {style} = $("radio"), mood = lightOf(light, this.lit);
    scene?.dress(mood, light);
    const {words: [words], dial: [dial]} = light.light;
    for (const [name, colour] of Object.entries({"--radio-words": words, "--radio-dial": dial, "--radio-scale": `color-mix(in srgb,${dial},#fff 34%)`})) style.setProperty(name, colour);
    this.printed = null;
    this.print();
  }
  /** The cover of the album in the deck, as soon as it is there. */
  picture(list) {
    const address = list ? coverOf(list) : "";
    if (address && this.cover?.address !== address) {
      const image = new Image();
      this.cover = {address, image};
      image.onload = () => { if (this.cover.image === image && !this.hidden) this.print(); };
      image.src = address;
    }
    return address && this.cover.image.naturalWidth ? this.cover.image : null;
  }
  /** The sticker, the card and the backs of the newest tapes. The scene gets them when one of them has changed. */
  print() {
    const {radio, prints, look} = this, {list, side} = radio, face = this.face % 2 ? "B" : "A", {title} = this;
    const note = list && !list.reel ? t("spin.songs.count", {count: list.songs.length}) : new Intl.DateTimeFormat(language, {dateStyle: "medium"}).format(list?.reel.made).replace(/[\u200e\u200f]/g, "");
    const kept = (radio.page.playlists?.() ?? []).filter((one) => one.songs.length).slice(-3), tapes = [null, null, null, ...kept].slice(-3), rows = this.rows ?? [];      // the newest, beside the set
    const key = JSON.stringify([Boolean(this.picture(list)), title, note, face, side, rows, tapes.map((one) => one && [one.id, one.name]), language]);
    if (key === this.printed) return;
    this.printed = key;
    prints[list && !list.reel ? "sticker" : "blank"](look, {picture: this.picture(list), title, note, side: face, minutes: Math.round(side / 30)});
    prints.card(look, {title, side: face, rows});
    prints.backs(tapes.map((one) => one && {name: one.name, look: lookOf(one.print || one.id)}));
    this.scene?.picture("prints", prints.canvas);
    $("radio-stack").replaceChildren(...tapes.flatMap((one, i) => {
      if (!one) return [];
      const back = button(one.name);
      back.onclick = () => radio.open(one);
      this.hands.back(back, i);
      return [back];
    }));
    this.stale = true;
  }
  /** Moves the tape in the picture: how far up it is, in millimetres, and how far it is turned. */
  async slide(from, to, duration, ease) {
    const begun = performance.now(), turn = this.inserting;
    for (let part = calm.matches ? 1 : 0; ; ) {
      if (this.scene) this.scene.slide = from.map((value, i) => value + (to[i] - value) * ease(part));
      this.stale = true;
      if (part === 1 || this.inserting !== turn) return;
      await new Promise(requestAnimationFrame);
      part = within((performance.now() - begun) / duration, 0, 1);
    }
  }
  /** One tape comes out and another goes in. */
  async insert() {
    if (this.hidden) { this.show(); return; }
    const turn = this.inserting = Symbol("insert"), [away, back] = this.layout.change ?? [360, 460];
    this.show();
    this.noise.clunk(.5);
    await this.scene?.park?.(true);
    if (this.inserting !== turn) return;
    await this.slide([0, 1], [-74, 1], away, (part) => part ** 2.4);
    if (this.inserting !== turn) return;
    this.shown = 0;
    this.dress();
    this.show();
    await this.slide([-74, 1], [0, 1], back, (part) => 1 - (1 - part) ** 3);
    if (this.inserting !== turn) return;
    this.scene?.park?.(false);
    this.inserting = null;
    this.noise.clunk(1);
  }
  async turnOver() {
    const turn = this.inserting = Symbol("turn"), [, , up, down] = this.layout.change ?? [0, 0, 220, 260];
    this.noise.clunk(.5);
    await this.scene?.park?.(true);
    if (this.inserting !== turn) return;
    await this.slide([0, 1], [0, .02], up, (part) => 1 - Math.cos(part * Math.PI / 2));
    if (this.inserting !== turn) return;
    this.shown = this.radio.place.start;
    this.dress();
    await this.slide([0, .02], [0, 1], down, (part) => Math.sin(part * Math.PI / 2));
    if (this.inserting !== turn) return;
    this.scene?.park?.(false);
    this.inserting = null;
    this.noise.clunk(1);
  }

  // ---- Every frame ----
  run() {
    cancelAnimationFrame(this.frame);
    let before = performance.now();
    const step = (now) => {
      if (this.hidden || !this.scene) return;
      this.frame = requestAnimationFrame(step);
      const gone = (now - before) / 1000;
      // Thirty pictures in a second are enough; without movement one is, unless something has changed.
      if (gone < .03 || calm.matches && !this.stale && gone < 1) return;
      before = now;
      this.move(Math.min(.1, gone));
    };
    this.frame = requestAnimationFrame(step);
  }
  move(gone) {
    const {radio, scene} = this, {page} = radio, {start, length} = radio.place, side = Math.max(radio.side, start + length);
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
    this.stale = false;
    this.shown = within(this.shown + by, 0, side);
    Object.assign(scene, {side, at: this.shown, marks: lay(radio.songs, radio.side).filter((one, i) => one.side === radio.place.side && one.start && i <= radio.at).map((one) => one.start)});
    scene.wind(this.rate ? Math.sign(by) * gone * 22 : by);
    // The needles have the weight of real ones: a third of a second to where they belong.
    const loud = sounding && page.levels?.() || [-60, -60], quick = calm.matches ? 1 : Math.min(1, gone * 7.5);
    scene.levels = scene.levels.map((now, i) => now + (within(loud[i] + 13, -40, 3.4) - now) * quick);
    scene.beat = within((scene.levels[0] + 16) / 16, 0, 1);
    // The cones go out with every stroke of the bass and fall back more slowly.
    const bass = sounding ? page.beat?.() ?? 0 : 0, stroke = within((bass - this.usual - .02) * 5, 0, 1) * .8 + bass * .25;
    this.usual += (bass - this.usual) * Math.min(1, gone * 2.2);
    scene.push = calm.matches ? 0 : Math.max(stroke, scene.push * Math.exp(-gone * 13));
    scene.time += calm.matches ? 0 : gone;
    scene.power += (1 - scene.power) * (calm.matches ? 1 : Math.min(1, gone * 2.6));
    scene.ease(calm.matches ? 1 : Math.min(1, gone * (this.switched > performance.now() ? 11 : 2.4)));
    // Keys go down quickly and come back.
    for (const [i, key] of [...$("radio-keys").children].entries()) {
      const goal = key === this.held || key.getAttribute("aria-pressed") === "true" || key.getAttribute("aria-expanded") === "true" ? 1 : 0, now = scene.down[i], next = Math.abs(goal - now) < .01 ? goal : now + (goal - now) * Math.min(1, gone * 26);
      if (next !== now) { scene.down[i] = next; key.style.setProperty("--down", next.toFixed(2)); this.stale = true; }
    }
    this.hands.move(scene, {gone, sounding, loud, bass});
    const line = !this.words?.said && radio.lyrics && radio.on && radio.sounding ? page.line?.(radio.position.position) : null;
    this.hands.write(gone, line?.text ?? this.words?.title ?? "", line);
    scene.draw();
  }

  // ---- The page ----
  /** From the player, many times a second. */
  time() {
    if (this.hidden) return;
    const {position, frontier} = this.radio.position, {radio} = this, {side, start, length} = radio.place, on = radio.songs.length > 0 && radio.at >= 0;
    const time = on && frontier ? `${clock(position)} / ${clock(length || frontier)}` : "";
    if ($("radio-time").textContent !== time) $("radio-time").textContent = time;
    const left = Math.max(1, Math.ceil((Math.max(radio.side, start + length) - start - position) / 60)), face = side % 2 ? "B" : "A";
    // A tape of songs has sides, one that is recorded gets as many songs as were wanted.
    const rest = !on ? "" : radio.list ? t(radio.ending ? "radio.ending" : "radio.left", {side: face, count: left}) : t("radio.count", {at: radio.at + 1, count: radio.limit || "∞"});
    if ($("radio-left").textContent !== rest) $("radio-left").textContent = rest;
    if (this.words) Object.assign(this.words, {left: time, right: rest, chosen: Boolean(radio.ending)});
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
    // What is needed for the lyrics is said once, when it is found missing.
    if (radio.missing && !this.need && song?.id === radio.lacking) { this.need = stored("radio-need") ? 1 : performance.now() + 9000; store("radio-need", "true"); }
    $("radio-lyrics").setAttribute("aria-pressed", String(radio.lyrics && !radio.missing));
    const say = radio.fault || (radio.missing && performance.now() < this.need ? radio.missing : "") || (radio.on && !radio.sounding && (song || radio.ordering) ? t("spin.remixing") : "");
    if ($("radio-say").textContent !== say) $("radio-say").textContent = say;
    $("radio-now").hidden = !song;
    this.words = {said: Boolean(say), title: say || title, left: "", right: "", chosen: false, liked: song ? rating > 0 : null};
    $("radio-like").setAttribute("aria-pressed", String(rating > 0));
    $("radio-left").setAttribute("aria-pressed", String(Boolean(radio.ending)));
    $("radio-left").title = radio.list ? "" : t("radio.count.title");
    $("radio-auto").setAttribute("aria-pressed", String(radio.on && !radio.list && !(radio.filled && !radio.last)));
    $("radio").dataset.tape = String(Boolean(radio.list));
    $("radio-back").disabled = !radio.on || !song;
    $("radio-next").disabled = !radio.on || radio.ends;
    $("radio-flip").disabled = !song || Boolean(radio.list || radio.filled) && !lay(radio.songs, radio.side).some((one) => one.side === (side ^ 1));
    this.songs(writing);
    this.hands.show();
    this.time();
  }
  /** The songs of this side around the one that is on, and that the next one is being written. */
  songs(writing) {
    const {radio} = this, places = lay(radio.songs, radio.side), {side} = radio.place;
    const all = radio.songs.map((song, index) => ({song, index})).filter(({index}) => places[index].side === side), at = all.findIndex(({index}) => index === radio.at);
    const most = this.layout.rows ?? ROWS, from = within(at - 2, 0, Math.max(0, all.length - most)), shown = all.slice(from, from + most);
    const rows = shown.map(({song, index}) => ({title: song.version?.song?.title || song.title || "…", length: song.length ? clock(song.length) : "", on: index === radio.at}));
    if (radio.on && radio.last && writing && radio.at >= 0 && rows.length < most) rows.push({title: t("spin.next.due"), length: ""});
    const key = JSON.stringify([rows, shown.map(({index}) => index), language]);
    if (key !== this.listed) {
      this.listed = key;
      this.rows = rows;
      $("radio-list").replaceChildren(...rows.map(({title, length, on}, i) => {
        if (!shown[i]) return el("li", {}, el("span", {}, title));
        const play = button(el("span", {dir: "auto"}, title), el("span", {}, length));
        if (on) play.setAttribute("aria-current", "true");
        play.onclick = () => radio.replay(shown[i].index);
        return el("li", {}, play);
      }));
    }
    this.print();
  }
  waiting() { this.show(); }
  changed() {}
  /** What a song without words is called. */
  call(mix, place) { return `${this.title} #${place}`; }

  /** The drawer with the tapes. */
  shelf(open) {
    if (open) this.drawer.open(); else if (this.drawer.shown) this.drawer.close(); else return;
    this.raise($("radio-shelf"));
  }
  /** The card of an album one makes (`true`) or changes (the album), or nothing. */
  make(list) {
    if (list) { this.shelf(false); this.maker.open(list === true ? null : list); } else if (this.maker.shown) this.maker.close().catch((error) => this.radio.page.problem(error.message)); else return;
    this.raise($("radio-make"));
  }
  /** The picture goes up, so that one sees the deck and its keys above what lies open. */
  raise(sheet) {
    const {keys} = this.layout, {one, room} = this.room, low = (keys[1] + keys[3] - room[1]) * one + 14, free = innerHeight - sheet.offsetHeight;
    $("radio").style.setProperty("--up", `${sheet.hidden ? 0 : Math.round(within(low - free, 0, innerHeight - free))}px`);
  }
  /** The lamp on the desk. Without it the set, the neon and the city are the light. */
  lamp(on) {
    this.lit = on;
    this.switched = performance.now() + 500;
    $("radio-lamp").setAttribute("aria-pressed", String(on));
    store("radio-lamp", String(on));
    if (this.look) this.dress();
  }

  build() {
    const {radio} = this, {page} = radio;
    this.lamp(stored("radio-lamp") !== "false");
    $("radio-style").onclick = (event) => { event.stopPropagation(); this.noise.clunk(.5); this.places.show(); };
    $("radio-open").onclick = () => this.open();
    $("radio-close").onclick = () => this.close();
    $("radio-lyrics").setAttribute("aria-pressed", String(this.radio.lyrics));
    $("radio-lyrics").onclick = () => { const {radio} = this; this.noise.clunk(.5); this.need = 0; store("radio-need", ""); radio.sing(!radio.lyrics || Boolean(radio.missing)); this.show(); };
    $("radio-lamp").onclick = () => { this.noise.clunk(.6); this.lamp(!this.lit); };
    $("radio").addEventListener("pointerdown", () => this.noise.wake(), {capture: true});
    for (const key of $("radio-keys").children) key.addEventListener("pointerdown", () => { if (!key.disabled) { this.held = key; this.noise.clunk(.8); } });
    for (const end of ["pointerup", "pointercancel"]) addEventListener(end, () => { this.held = null; });
    $("radio-play").onclick = () => radio.toggle();
    $("radio-back").onclick = () => radio.back();
    $("radio-next").onclick = () => radio.advance();
    $("radio-flip").onclick = () => radio.flip();
    $("radio-auto").onclick = () => radio.auto();
    $("radio-like").onclick = () => { const song = page.active(); if (song) page.rate(song.id, song.song?.rating > 0 ? 0 : 1); };
    $("radio-left").onclick = () => {
      if (radio.list) { radio.ending = !radio.ending; this.show(); return; }
      const fits = COUNTS.filter((count) => !count || count >= radio.songs.length);
      radio.count(fits[(fits.indexOf(radio.limit) + 1) % fits.length]);
    };
    $("radio-tapes").onclick = (event) => { event.stopPropagation(); this.make(false); this.shelf($("radio-shelf").hidden); };
    $("radio").addEventListener("click", (event) => { if (this.places.shown && !event.target.closest("#radio-places")) this.places.show(false); if (this.drawer.shown && !event.target.closest("#radio-shelf,#radio-keys,#radio-glass,#radio-knob")) this.shelf(false); if (this.maker.shown && event.target.closest("#radio-scene,#radio-set") && !event.target.closest("#radio-keys,#radio-glass,#radio-knob")) this.make(false); });
    $("radio-full").onclick = () => this.full();
    for (const name of ["pointermove", "pointerdown", "keydown"]) $("radio").addEventListener(name, () => { if (this.whole) this.touched(); });
    document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) this.full(false); });
    document.addEventListener("visibilitychange", () => { if (this.whole && !document.hidden) this.screen.keep(true); });
    const glass = $("radio-glass"), knob = $("radio-knob"), along = (by) => { const {hands, bpm} = this; return hands.from(hands.at(bpm) + by) - bpm; };
    this.drag(glass, (now, last) => along((now.clientX - last.clientX) * (this.hands.long ? -1 : 1)), (now) => {
      const name = this.hands.names.findIndex((one) => document.elementsFromPoint(now.clientX, now.clientY).includes(one));
      this.glide((name >= 0 ? this.stations[name] : this.nearest(this.hands.hit(now.clientX - glass.getBoundingClientRect().left))).bpm);
    });
    this.drag(knob, (now, last) => {
      const box = knob.getBoundingClientRect(), angle = (event) => Math.atan2(event.clientY - box.top - box.height / 2, event.clientX - box.left - box.width / 2);
      const turn = (angle(now) - angle(last) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
      return turn * 180 / Math.PI / this.hands.degrees;
    });
    let rolling;
    for (const node of [glass, knob]) node.addEventListener("wheel", (event) => {
      event.preventDefault();
      cancelAnimationFrame(this.gliding);
      this.moving = true;
      this.bpm = within(this.bpm + (event.deltaY + event.deltaX) * .03, LOW, this.hands.high);
      this.point();
      clearTimeout(rolling);
      rolling = setTimeout(() => this.settle(), 260);
    }, {passive: false});
    // A button that was reached with the Tab key is pressed by the space bar, as everywhere.
    const pressed = (event) => Boolean(event.target.matches?.("#radio button:focus-visible"));
    addEventListener("keyup", (event) => { if (event.key === " " && !this.hidden && !pressed(event)) event.preventDefault(); });
    document.addEventListener("keydown", (event) => {
      if (this.hidden || document.querySelector("dialog[open]")) return;
      if (event.key === "Escape") { if (this.places.shown) { this.places.show(false); $("radio-style").focus(); } else if (this.drawer.shown) this.shelf(false); else if (this.maker.shown) this.make(false); else if (this.whole) this.full(false); else this.close(); return; }
      if (this.drawer.shown || this.maker.shown || this.places.shown || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.code === "KeyF") { if (!event.repeat) this.full(); return; }
      if (event.key === " ") { if (pressed(event)) return; event.preventDefault(); if (!event.repeat) { this.noise.clunk(.8); radio.toggle(); } return; }
      const step = {ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1}[event.key];
      if (step) { event.preventDefault(); this.beside(step); }
    });
    addEventListener("resize", () => { if (!this.hidden) { this.shelf(false); this.fit(); this.printed = null; this.print(); if (this.maker.shown) this.raise($("radio-make")); } });
  }
}
