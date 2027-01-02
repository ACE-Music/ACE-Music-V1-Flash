// Radio plays in two ways. Auto: choose a station and listen. What was written for it before plays at
// once, new songs follow as they are made, and all that is heard is recorded on a blank tape. Or put a
// tape in: an album, a playlist, songs picked from the library (radio-tapes.js), or one that was recorded.
//
// The stream is Spin's, and so are the stations: the mixes it comes with and those somebody saved.
// This is where the next song comes from and where the songs lie; radio-view.js is what one sees.
import {t, language} from "/i18n.js";
import {Spin, store, stored} from "/spin.js";
import {GENRES, PRESETS, VOICES, emptyMix, presetMix, usualBpm} from "/spin-mix.js";

/** A side of the usual tape, in seconds. */
export const SIDE = 1800;
const DONE = ["complete", "stopped"];
const SPARE = 90;                    // what is left of a side is too short for another song
const SIDES = [1800, 2700, 3600];    // of the tapes one can buy: C60, C90 and C120
const HEARD = 120;                   // songs that are remembered, to begin with others
const REELS = 12;                    // recorded tapes that stay without a name
/** How many songs are recorded on a blank tape; 0 is without an end. */
export const COUNTS = [5, 10, 20, 0];

/** Where every song lies: no song is cut in two. Sides are counted on, two to a tape. */
export function lay(songs, side = SIDE) {
  let at = 0, face = 0;
  return songs.map(({length = 0, turned}) => {
    if (at && (turned || at >= side - SPARE)) { face++; at = 0; }
    const place = {side: face, start: at, length};
    at += length;
    return place;
  });
}
/** The shortest tape that holds them all. */
export function sideFor(songs) {
  const fits = (side) => (lay(songs, side).at(-1)?.side ?? 0) < 2;
  let side = SIDES.find(fits) ?? 3600;
  while (!fits(side)) side += 900;
  return side;
}
/** The stations, slow ones first. Where one stands on the scale is its speed. */
export function stations(saved = []) {
  const all = [
    ...Object.keys(PRESETS).map((id) => ({id, mix: presetMix(id, language)})),
    ...saved.map((mix) => ({id: `own:${mix.parts.map((one) => one.name).join("+")}`, own: true, mix})),
  ].map((one) => ({...one, bpm: one.mix.bpm ?? usualBpm(one.mix).at})).sort((a, b) => a.bpm - b.bpm);
  // Two of one speed stand beside each other, or only one of them could be found.
  all.forEach((one, i) => { if (i) one.bpm = Math.max(one.bpm, all[i - 1].bpm + 2); });
  return all;
}
/** How the descriptions of a station's songs begin. */
export function openings({mix}) {
  const {lead} = usualBpm(mix);
  return Object.hasOwn(GENRES, lead) ? GENRES[lead].styles : lead ? [lead] : [];
}

export class Radio extends Spin {
  /**
   * Beside what Spin needs of the page: mixes() (those saved in Spin), seek(part), playlists(),
   * list(name) (makes a playlist and gives its ID), put(list, song) and drop(list).
   */
  recall() {
    this.mix = emptyMix(language);
    this.saved = [];
    this.tags = [];
    this.keep = true;            // a tape that is not kept leaves its songs in the library
    this.station = null;
    this.list = null;            // the tape in the deck, when one was put in: {id, name, songs}
    this.side = SIDE;
    this.before = [];            // songs of the station that were written before
    this.reels = Array.isArray(stored("radio-reels")) ? stored("radio-reels") : [];      // recorded: {id, station, made, songs}, the newest first
    this.taping = new Map();     // those this station records on, by the number of the tape
    this.limit = COUNTS.includes(stored("radio-count")) ? stored("radio-count") : 10;
    this.played = Array.isArray(stored("radio-heard")) ? stored("radio-heard") : [];
    this.lyrics = stored("radio-lyrics") !== false;
    this.timed = new Set();      // the songs whose lyrics were asked for
    this.missing = "";           // what is needed to hear the lyrics, found with the song `lacking`
  }
  get stations() { return stations(this.page.mixes()); }
  /** As many songs are recorded as were wanted. */
  get filled() { return !this.list && this.limit > 0 && this.songs.length >= this.limit; }
  get writes() { return !this.list && !this.filled && this.page.ready(); }
  /** Nothing follows the song that is on. */
  get ends() { return this.last && !this.next && (this.filled || !this.writes && !this.before.length); }
  get over() { return super.over && !this.before.length; }
  get last() { return this.at >= this.songs.length - 1; }
  /** Where the song that is on lies. */
  get place() { return lay(this.songs, this.side)[this.at] ?? {side: 0, start: 0, length: 0}; }
  get tape() { return Math.floor(this.place.side / 2); }
  /** Nothing more fits on this side, or the tape has no more. */
  get full() {
    const {side, start, length} = this.place, following = lay(this.songs, this.side)[this.at + 1];
    return following ? following.side !== side : Boolean(this.list) || start + length >= this.side - SPARE;
  }

  // ---- What is put in ----
  /** Another station: the music stops, as it does on a radio, and its own begins. */
  async tune(station, fresh) {
    if (!fresh && this.on && !this.list && this.station?.id === station.id) return;
    const turn = await this.insert(() => { this.station = station; this.mix = station.mix; this.side = this.limit > 10 ? SIDES[1] : SIDE; this.list = null; });
    store("radio-station", station.id);
    const found = await this.search(station).catch(() => []);
    await (this.looking = this.fit(found));
    if (this.turned !== turn) return;
    this.before = found;
    await this.onward(turn);
  }
  /** Record again: a blank tape goes in where there is a recorded one, and the station goes on. */
  async auto() {
    if (this.list || this.filled || !this.songs.length) await this.fresh(); else if (!this.on) await this.toggle();
  }
  /** Another number of songs for a tape, also for the one that is recorded now. */
  count(limit) {
    this.limit = limit;
    store("radio-count", limit);
    this.view.show();
  }
  /** The same station on a new tape. */
  fresh() { return this.tune(this.station, true); }
  /** A tape that has songs on it, from the first to the last. */
  async open(list) {
    const turn = await this.insert(() => { this.list = list; });
    let rows = [];
    try {
      for (let at = 0; at < list.songs.length; at += 100) {
        const {sessions} = await this.page.api(`/api/sessions?${new URLSearchParams({songs: list.songs.slice(at, at + 100), limit: 100})}`);
        rows.push(...sessions);
      }
    } catch (error) { if (this.turned === turn) this.fail(error); return; }
    if (this.turned !== turn) return;
    const known = new Map(rows.filter((row) => ["complete", "stopped"].includes(row.status)).map((row) => [row.id, row]));
    this.songs = list.songs.filter((id) => known.has(id)).map((id) => ({...this.finished(known.get(id)), turned: id === list.side_b}));
    this.side = sideFor(this.songs);
    if (this.songs.length) await this.onward(turn); else this.stop();
  }
  /** What was in the deck comes out. Gives a mark that is out of date once something else goes in. */
  async insert(change) {
    const turn = this.turned = Symbol("tape"), {current} = this;
    this.page.prepare();         // inside the click, or the browser keeps the sound off
    this.discard(this.next);
    this.page.pause();
    this.release(current).catch(() => {});
    this.view.hold();
    change();
    this.songs = [];
    this.at = -1;
    this.next = null;
    this.before = [];
    this.past = [];
    this.news = [];
    this.taping = new Map();
    this.used = this.mix;
    this.edit++;
    this.fault = "";
    this.ending = this.turning = false;
    this.start();
    this.view.insert();
    return turn;
  }
  /** Begin to play, once what an earlier station had begun is over. */
  async onward(turn) {
    while (this.busy && this.turned === turn) await new Promise((done) => { setTimeout(done, 40); });
    if (this.turned === turn && this.at < 0) await this.advance();
    this.view.show();
  }
  finished(row) { return {id: row.id, status: "complete", audible: true, length: row.seconds, title: row.title, news: [], version: {id: row.id, song: row}}; }

  // ---- Where the next song comes from ----
  /** Songs written for this station before: the ones not heard for longest, and of those the liked ones. */
  async search(station) {
    const workspace = await this.page.workspace(), found = new Map();
    await Promise.all(openings(station).map(async (style) => {
      const {sessions} = await this.page.api(`/api/sessions?${new URLSearchParams({workspace, q: style, sort: "liked", limit: 100})}`);
      for (const row of sessions) if (row.status === "complete" && !(row.rating < 0) && row.caption.includes(style)) found.set(row.id, row);
    }));
    const heard = (row) => this.played.indexOf(row.id);
    return [...found.values()].sort((a, b) => heard(a) - heard(b) || (b.rating || 0) - (a.rating || 0) || b.updated - a.updated);
  }
  /** Read the first of them, and leave out those with another voice, or none, in the same style. */
  async fit(before) {
    const voice = VOICES[this.mix.voice.type];
    while (before.length && !before[0].audible) {
      const version = await this.page.api(`/api/sessions/${before[0].id}`).catch(() => null);
      if (version?.options?.caption?.includes(voice)) before[0] = {...this.finished(before[0]), version}; else before.shift();
    }
  }
  async older() {
    await this.looking;
    const song = this.filled ? null : this.before.shift() ?? null;
    this.looking = this.fit(this.before);
    return song;
  }
  async prepare() {
    if (!this.writes) throw new Error(t("spin.unready"));
    await super.prepare();
  }
  async advance() {
    if (!this.on) return;
    const ended = this.position.state === "ended", nothing = this.ends;
    // At the end of the side, if that was asked for, and when there is nothing more to play.
    if (ended && this.ending && this.full || nothing && (this.list || this.songs.length)) {
      if (ended || !this.songs.length) this.stop();
      return;
    }
    await super.advance();
  }
  /** One that is finished is there the next time this station is chosen. */
  discard(song) { if (song?.status !== "complete") super.discard(song); }

  // ---- The lyrics ----
  /** How long the next song may still wait to be begun, in seconds. */
  get spare() { return this.position.frontier - this.position.position - (this.wait ?? 30); }
  /** The lyrics are heard before the next song is written, if there is time for both. */
  get held() { return Boolean(this.hearing) && this.spare > 15; }
  async tick() {
    this.hear();
    await super.tick();
  }
  /** Have the lyrics of what plays, and then of what follows, in time with the singing. They are kept with the songs. */
  async hear() {
    const {current, next, page} = this;
    if (!page.hear || !this.on || !this.lyrics || this.missing || this.hearing || this.ordering || [current, next].some((one) => one && !DONE.includes(one.status))) return;
    const song = [current, this.songs[this.at + 1], next, this.before[0]].find((one) => one && DONE.includes(one.status) && !this.timed.has(one.id));
    if (!song || this.writes && !next && this.last && this.spare < 45) return;
    this.hearing = song.id;
    this.timed.add(song.id);
    try { this.missing = await page.hear(song.id) ?? ""; } catch { /* without them the title stays */ } finally { this.hearing = null; }
    if (this.missing) { this.timed.delete(song.id); this.lacking = song.id; this.view.show(); }
  }
  /** With the lyrics, or only the titles. */
  sing(on) {
    this.lyrics = on;
    this.missing = "";
    store("radio-lyrics", on);
    this.hear();
  }

  // ---- The tape ----
  play(song) {
    song.turned ??= this.turning;
    this.turning = false;
    if (!song.version.options) { this.fetch(song); return; }
    super.play(song);
    this.played = [...this.played.filter((id) => id !== song.id), song.id].slice(-HEARD);
    store("radio-heard", this.played);
    if (!this.list) this.record(this.tape, song);
  }
  /** A song of a tape is read when it is its turn. */
  async fetch(song) {
    this.loading = true;
    this.position = {state: "waiting", position: 0, frontier: 0};
    this.view.show();
    try { song.version = await this.page.api(`/api/sessions/${song.id}`); } catch (error) {
      if (error.status === 404) this.lost(song.id); else this.fail(error);
      return;
    }
    if (this.on && this.current === song) this.play(song);
  }
  /** Onto the tape that is recorded, and onto its playlist once it has a name. A song that is played again keeps its place. */
  record(tape, song) {
    let reel = this.taping.get(tape);
    if (!reel) {
      reel = {id: `reel-${Date.now().toString(36)}`, station: this.station.id, made: Date.now(), songs: []};
      this.taping.set(tape, reel);
      this.reels.unshift(reel);
    }
    if (reel.songs.includes(song.id)) return;
    reel.songs.push(song.id);
    this.remember();
    if (reel.list) this.page.put(reel.list, song.id).catch(() => { reel.list = ""; });      // the playlist was deleted meanwhile
  }
  remember() {
    this.reels = this.reels.filter((one) => !one.list || [...this.taping.values()].includes(one)).slice(0, REELS);
    store("radio-reels", this.reels);
  }
  heard(state, position, frontier) {
    const {current} = this;
    if (!current) return;        // the song before is still in the player
    if (this.view.winding && this.due && state === "paused") state = "playing";      // the tape is wound until the next song is there
    if (this.on && frontier > (current.length || 0)) current.length = frontier;
    super.heard(state, position, frontier);
  }
  /** The key that plays and pauses. After a stop it goes on with what comes next. */
  async toggle() {
    if (this.on) { if (this.view.winding) this.due = false; await this.page.toggle(); return; }     // Play while it winds: on from here
    this.fault = "";
    if (!this.songs.length) { if (this.list) await this.open(this.list); else if (this.station) await this.tune(this.station); return; }
    const ended = this.position.state === "ended";
    if (!ended) { this.replay(this.at); return; }
    if ((this.list || this.filled) && this.last) { this.replay(0); return; }
    this.page.prepare();
    this.start();
    await this.advance();
  }
  stop() { this.ending = false; super.stop(); }
  back() {
    if (!this.on) return;
    if (this.position.position > 4 || this.at < 1) { this.page.seek(0); if (this.view.winding) this.page.toggle(); } else super.back();
  }
  /** To the other side: its first song, or a new one where nothing lies yet. */
  async flip() {
    const places = lay(this.songs, this.side), {side} = this.place, other = places.findIndex((one) => one.side === (side ^ 1));
    if (other >= 0) { this.replay(other); return; }
    if (this.filled || !this.writes && !this.before.length || !this.on) return;
    this.at = this.songs.length - 1;       // forward from here is a new song
    this.turning = true;
    await this.advance();
  }
  /** Give a recorded tape a name. It is a playlist from then on, and what is still recorded on it goes along. */
  async name(reel, name) {
    if (reel.list) return;
    const list = reel.list = await this.page.list(name, this.stations.find(({id, own}) => id === reel.station && !own)?.id ?? "lofi");
    for (const song of [...reel.songs]) await this.page.put(list, song);
    this.remember();
    this.view.show();
  }
  /** The tape that is recorded now. */
  get reel() { return this.list ? null : this.taping.get(this.tape) ?? null; }
  get lastStation() { const id = stored("radio-station"), all = this.stations; return all.find((one) => one.id === id) ?? all.find((one) => one.id === "citypop") ?? all[0]; }
}
