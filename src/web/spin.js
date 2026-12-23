// Spin: new songs one after another, made from ingredients that can be changed while listening.
// This is the stream; spin-view.js is what one sees of it, spin-mix.js what a mix is.
//
// One song at most is made ahead. A change to the mix never touches the song that is on: what
// was made ahead is thrown away, and the next song is begun again from the new mix at once.
import {t, language, serverText} from "/i18n.js";
import {changes, emptyMix, readMix, recipe, useOf} from "/spin-mix.js";

const SETTLED = ["complete", "stopped", "failed"];
const KEPT = 12;                     // mixes that can be saved

/** Whether to begin the next song: at once after a change, or when this one is nearly over. */
export function timeForNext({made, left, making, eager}) {
  if (!made) return false;                     // one song at a time; this one is still being made
  return eager || making == null || left <= making * 1.3 + 12;
}

const stored = (key) => { try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; } };
const store = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage may be unavailable */ } };

export class Spin {
  /**
   * What it needs of the page: api(path, data), ready(), prepare(), play(version), active(),
   * playing(), whole(), toggle(), pause(), workspace(), listed(id), playlist(id), score(id),
   * rate(id, rating), remove(id), film() (the module that saves clips) and view(spin).
   */
  constructor(page) {
    this.page = page;
    this.on = false;
    this.songs = [];             // everything this spin has played, the current one included
    this.at = -1;
    this.next = null;            // the song made ahead
    this.waste = [];             // songs made ahead that nobody will hear
    this.past = [];
    this.heardFor = 0;           // seconds of music in this spin
    this.making = null;          // seconds the last song took to make
    this.news = [];              // how the mix differs from it
    this.edit = 0;               // counts the changes, to tell songs of an older mix
    this.sources = new Map();    // songs of the library that are ingredients
    this.position = {state: "paused", position: 0, frontier: 0};
    this.mix = readMix(stored("spin-mix"), language);
    this.used = this.mix;        // the mix of the newest song heard
    this.saved = (Array.isArray(stored("spin-saved")) ? stored("spin-saved") : []).slice(0, KEPT).map((one) => readMix(one, language));
    this.keep = stored("spin-keep") !== false;
    this.view = page.view(this);
  }
  get current() { return this.songs[this.at] ?? null; }

  // ---- The mix ----
  /** The listener is done changing ingredients. */
  apply(mix) {
    if (!changes(this.mix, mix).length) return;
    this.mix = {...mix, preset: ""};
    store("spin-mix", this.mix);
    if (this.on) {
      this.news = changes(this.used, mix);     // against the last song that was heard, however many steps it took
      this.edit++;
      this.eager = true;
      this.touched = performance.now();
      this.discard(this.next);
      this.next = null;
      this.tick();
    }
    this.view.show();
  }

  /** Start with this mix, or go over to it at once. */
  async begin(mix) {
    if (!this.on && !this.page.ready()) return;
    this.page.prepare();         // inside the click, or the browser keeps the sound off
    this.mix = structuredClone(mix);
    store("spin-mix", this.mix);
    this.past = [];
    this.news = [];
    this.edit++;
    this.used = this.mix;
    this.eager = false;
    this.fault = "";
    if (this.on) {
      this.discard(this.next);
      this.next = null;
      this.at = this.songs.length - 1;       // forward from here is a new song
      this.view.show();
      await this.advance();
      return;
    }
    this.on = true;
    this.due = false;
    this.sources.clear();        // read again: a song may have been changed, or have its score by now
    this.heardFor = 0;
    this.timer = setInterval(() => this.tick(), 1000);
    this.view.show();
    await this.advance();
  }

  bookmarked() { return this.saved.findIndex((one) => !changes(one, this.mix).length); }
  bookmark() {
    const index = this.bookmarked();
    if (index >= 0) this.saved.splice(index, 1); else this.saved = [structuredClone(this.mix), ...this.saved].slice(0, KEPT);
    store("spin-saved", this.saved);
    this.view.show();
  }
  forget(index) { this.saved.splice(index, 1); store("spin-saved", this.saved); this.view.show(); }
  setKeep(keep) { this.keep = keep; store("spin-keep", keep); this.view.show(); }

  // ---- The stream ----
  /** The library song the next one is made from: one of the mix's, in turn, or null. */
  async source() {
    const music = this.mix.parts.filter((one) => one.kind === "music");
    if (!music.length) return null;
    const turn = this.turn = (this.turn ?? -1) + 1, chosen = music[turn % music.length];
    let id = chosen.name;
    if (chosen.list) {
      const songs = this.page.playlist(id);
      if (!songs?.length) return null;
      id = songs[Math.floor(turn / music.length) % songs.length];
    }
    let source = this.sources.get(id);
    if (!source) {
      const found = await this.page.api(`/api/sessions/${id}`).catch((error) => { if (error.status !== 404) throw error; });
      if (!found) return null;               // deleted since it was added: the rest of the mix goes on
      const {options = {}, song = {}} = found;
      const text = (one) => typeof one === "string" ? one.trim() : "";
      this.sources.set(id, source = {title: song.title || "", caption: text(options.caption), lyrics: text(options.lyrics)});
    }
    // Only a cover needs the melody. Without it the words stay and the tune is new.
    if (useOf(chosen.level) === "cover" && !source.asked) {
      source.asked = true;                   // once: it takes long, or asks to install something
      const score = await this.page.score(id).catch(() => null);
      if (score) { source.abc = score.abc; source.seconds = Math.round(score.seconds * 100) / 100; }
    }
    return {...source, level: chosen.level};
  }

  async order() {
    const begun = performance.now(), mix = structuredClone(this.mix), {news, edit} = this;
    const made = recipe(mix, Math.floor(Math.random() * 2 ** 31), this.past, await this.source());
    const {caption, lyrics, seed, score, duration} = made;
    const version = await this.page.api("/api/sessions", {caption, lyrics, seed, abc: Boolean(score), music: true, streaming: true, batch: 1,
      ...(score ? {score, duration} : {}), workspace: await this.page.workspace()});
    // Without words a song would be called by the start of its description, as would the one after it.
    const title = !/^\s*[^[\s]/m.test(lyrics) && this.view.call?.(mix, this.songs.length + 1);
    if (title) { version.song = {...version.song, title}; this.page.rename(version.id, title); }
    return {recipe: made, mix, news, edit, begun, id: version.id, status: version.status, version};
  }

  halt(song) {
    if (song && !SETTLED.includes(song.status)) this.page.api(`/api/sessions/${song.id}/stop`, {}).catch(() => {});
  }
  /** A song made ahead that nobody has heard and nobody will: it does not fill the library. */
  discard(song) {
    if (!song) return;
    this.halt(song);
    this.waste.push(song);
  }
  /** Songs that are still stopping cannot be removed yet: look again until they can. */
  sweepLater(times = 40) {
    setTimeout(async () => {
      await this.sweep();
      if (this.waste.length && !this.on && times > 1) this.sweepLater(times - 1);
    }, 1500);
  }
  async sweep() {
    for (const song of [...this.waste]) {
      try {
        if (!SETTLED.includes((await this.page.api(`/api/sessions/${song.id}`)).status)) continue;
        await this.page.remove(song.id);
      } catch { /* it stays in the library */ }
      this.waste = this.waste.filter((one) => one !== song);
    }
  }

  stop() {
    if (!this.on) return;
    this.on = false;
    this.until = null;
    clearInterval(this.timer);
    this.page.pause();
    this.halt(this.current);
    this.discard(this.next);
    this.next = null;
    this.news = [];
    this.sweepLater();
    this.view.show();
  }

  /** Another song was opened by hand: the listener has left the stream. */
  shown(id) {
    if (!this.on || this.opening) return;
    const index = this.songs.findIndex((song) => song.id === id);
    if (index >= 0) { this.at = index; this.due = false; this.view.show(); return; }     // one of its own songs
    this.on = false;
    this.until = null;
    clearInterval(this.timer);
    this.discard(this.next);
    this.next = null;
    this.news = [];
    this.sweepLater();
    this.view.show();
  }

  /** One of its songs was deleted somewhere else. */
  lost(id) {
    if (this.next?.id === id) { this.next = null; return; }
    const index = this.songs.findIndex((song) => song.id === id), heard = index === this.at;
    if (index < 0) return;
    this.songs.splice(index, 1);
    if (index <= this.at) this.at--;
    if (this.on && heard) { this.due = true; this.advance(); } else this.view.show();
  }

  play(song) {
    this.opening = true;
    try { this.page.play(song.version); } finally { this.opening = false; }
    this.position = {state: "waiting", position: 0, frontier: 0};
    this.view.changed();
    this.view.show();
  }
  /** From the history. */
  replay(index) {
    if (!this.songs[index]) return;
    if (!this.on) { this.on = true; this.timer = setInterval(() => this.tick(), 1000); this.page.prepare(); }
    this.at = index;
    this.due = false;
    this.play(this.current);
  }

  /** On to the next song: one already played, the one made ahead, or a new one. */
  async advance() {
    if (!this.on) return;
    // Asked for while the next song is being ordered: it plays as soon as that is done.
    if (this.ordering) { this.due = true; this.view.waiting(); return; }
    if (this.busy) return;
    this.busy = true;
    this.due = false;
    let failure;
    try {
      // After a change, forward is a song with that change, not one from before it.
      if (this.at < this.songs.length - 1 && !this.news.length) { this.at++; this.play(this.current); return; }
      const leaving = this.current;
      let song = this.next;
      this.next = null;
      // A skipped song need not be finished: the machine is free for the next one.
      if (leaving && !SETTLED.includes(leaving.status) && !(await this.liked(leaving)) && !SETTLED.includes(leaving.status)) {
        await this.page.api(`/api/sessions/${leaving.id}/stop`, {}).catch(() => {});
        leaving.status = "stopped";
        // Nothing of it was made, so there is nothing to go back to.
        if (!this.position.frontier) { this.songs.splice(this.songs.indexOf(leaving), 1); this.waste.push(leaving); }
      }
      while (!song) {
        this.view.waiting();
        const made = await this.order();
        // Another mix was chosen meanwhile: the next song is made from that one.
        if (this.on && made.edit !== this.edit) this.discard(made); else song = made;
      }
      if (!this.on) { this.discard(song); this.sweepLater(); return; }
      this.due = false;            // the song before may have ended while this one was ordered
      this.taken(song);
      this.songs.push(song);
      this.at = this.songs.length - 1;
      this.play(song);
      this.tidy();
    } catch (error) { failure = error; } finally { this.busy = false; }
    if (failure) this.fail(failure);      // no longer busy: the view goes back to the discs, where it says why
  }
  /** The change has reached a song. A later change, made meanwhile, is still open. */
  taken(song) {
    this.past = [...this.past, song.recipe].slice(-12);
    this.used = song.mix;
    this.news = changes(song.mix, this.mix);
    if (song.edit === this.edit) this.eager = false;
  }
  back() {
    if (!this.on || this.at < 1) return;
    this.at--;
    this.play(this.current);
  }

  fail(error) {
    this.fault = serverText(error.message);
    this.stop();
    this.view.show();
  }

  async liked(song) {
    const saved = await this.page.api(`/api/sessions/${song.id}`);
    song.status = saved.status;
    song.version = {...song.version, ...saved};
    return saved.song?.rating > 0 || this.page.listed(song.id);
  }

  /** With "keep only liked songs", a song goes once two others have played after it. */
  async tidy() {
    if (this.keep) return;
    for (const song of this.songs.slice(0, Math.max(0, this.songs.length - 3))) {
      try {
        if (song === this.current || song === this.clipping || await this.liked(song) || !SETTLED.includes(song.status) || this.keep) continue;
        if (await this.page.remove(song.id)) {
          const index = this.songs.indexOf(song);
          this.songs.splice(index, 1);
          if (index < this.at) this.at--;
        }
      } catch { /* it stays in the library */ }
    }
    this.view.show();
  }

  async refresh(song) {
    if (!song || SETTLED.includes(song.status)) return;
    let saved;
    try { saved = await this.page.api(`/api/sessions/${song.id}`); }
    catch (error) { if (error.status !== 404) throw error; this.lost(song.id); return; }
    const before = song.status;
    song.status = saved.status;
    song.version = {...song.version, ...saved};
    if (saved.status === "complete" && before !== "complete") this.making = (performance.now() - song.begun) / 1000;
  }

  async tick() {
    if (this.on && this.until && Date.now() >= this.until) { this.stop(); return; }
    if (!this.on || this.busy || this.ticking) return;
    if (this.due) { this.advance(); return; }
    this.ticking = true;
    try {
      const song = this.current;
      await Promise.all([this.refresh(song), this.refresh(this.next), this.waste.length && this.sweep()]);
      if (!this.on || this.busy || song !== this.current) return;
      if ([song, this.next].some((one) => one?.status === "failed")) throw new Error(t("spin.failed"));
      const {position, frontier} = this.position;
      const newest = this.at === this.songs.length - 1;
      const choosing = this.eager && performance.now() - this.touched < (this.page.quiet ?? 0);
      if (!choosing && (newest || this.eager) && !this.next && this.page.playing() && song?.status !== "paused" &&
          timeForNext({made: SETTLED.includes(song?.status) && frontier > 0 && (this.eager || this.page.whole()), left: frontier - position, making: this.making, eager: this.eager})) {
        this.busy = this.ordering = true;
        let next;
        try { next = await this.order(); } finally { this.busy = this.ordering = false; }
        // Changed or stopped while it was being ordered: it is out of date already.
        if (!this.on || next.edit !== this.edit) { this.discard(next); if (!this.on) this.sweepLater(); }
        else { this.next = next; this.eager = false; }
      }
      this.view.show();
      if (this.due) this.advance();
    } catch (error) { this.fail(error); } finally { this.ticking = false; }
  }

  /** From the player, many times a second. */
  heard(state, position, frontier) {
    if (!this.on) return;
    const ended = state === "ended" && this.position.state !== "ended" && frontier > 0;
    const gone = position - this.position.position;
    if (gone > 0 && gone < 2) this.heardFor += gone;
    this.position = {state, position, frontier};
    this.view.time();
    // The song can end in the moment the next one is being ordered; the next tick moves on then.
    if (ended) { this.due = true; this.advance(); }
  }

  /** Stop by itself after so many minutes; 0 is never. */
  sleep(minutes) { this.until = minutes && this.on ? Date.now() + minutes * 60000 : null; this.view.show(); }

  /** The best seconds of the song that is on, as a tall video. Listening goes on meanwhile. */
  clippable() { return !this.clipping && this.current?.status === "complete"; }
  async clip(progress) {
    const song = this.current;
    if (!this.clippable()) return null;
    this.clipping = song;
    try {
      const {saveClip} = await this.page.film();
      return {song, bytes: await saveClip(song, {progress})};
    } finally { this.clipping = null; }
  }
}
export {emptyMix};
