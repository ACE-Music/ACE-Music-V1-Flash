// Spin: songs that keep coming. The listener picks ingredients; each new song is a recipe made
// from them, sent to the same service and played by the same player as any other song.
//
// The next song is begun as late as the machine allows, so a change to the ingredients reaches
// the first song that is not begun yet, and no more than one song is ever made ahead.
import {t, language, serverText} from "/i18n.js";
import {WORDS, SUBJECTS, dice, shuffled, writeLyrics} from "/spin-words.js";

const $ = (id) => document.getElementById(id);

// `near` are the styles that mix well; `bpm` is the range the energy slider moves in.
export const GENRES = {
  pop: {bpm: [84, 128], near: ["citypop", "rnb", "funk"], styles: ["Modern pop, bright piano, tight bass, clean drums, stacked harmonies", "Dance pop, plucked synths, punchy kick, big hook", "Acoustic pop, strummed guitar, handclaps, warm bass"]},
  citypop: {bpm: [92, 122], near: ["funk", "pop", "synthwave"], styles: ["City pop, slap bass, electric piano, clean chorus guitar, brass stabs", "Late 80s city pop, glossy FM keys, groovy bass, saxophone solo", "Modern city pop, disco guitar, analog synths, silky strings"]},
  rnb: {bpm: [64, 104], near: ["hiphop", "lofi", "jazz"], styles: ["Contemporary R&B, warm Rhodes, deep sub bass, crisp trap hats", "Neo soul, laid-back drums, jazzy guitar chords, round bass", "90s R&B, silky keys, swinging drum machine, layered harmonies"]},
  hiphop: {bpm: [76, 148], near: ["rnb", "lofi", "funk"], styles: ["Boom bap hip hop, dusty drums, jazz piano sample, upright bass", "Melodic hip hop, airy pads, 808 bass, sharp hats", "Funky hip hop, chopped guitar, live drums, horn hits"]},
  lofi: {bpm: [66, 90], near: ["jazz", "rnb", "ambient"], styles: ["Lo-fi hip hop, tape hiss, mellow Rhodes, soft boom bap drums", "Lo-fi beats, nylon guitar loop, vinyl crackle, brushed snare", "Lo-fi jazz, muted trumpet, dusty piano, sleepy bass"]},
  house: {bpm: [116, 128], near: ["funk", "synthwave", "pop"], styles: ["Deep house, warm chords, rolling bass line, four-on-the-floor kick", "French house, filtered disco loop, pumping bass", "Melodic house, wide pads, plucked arpeggio, driving kick"]},
  synthwave: {bpm: [84, 124], near: ["house", "citypop", "rock"], styles: ["Synthwave, gated drums, analog bass arpeggio, neon leads", "Dreamy retrowave, wide pads, chorus guitar, slow gated snare", "Dark synthwave, distorted bass, pulsing sequencer, huge toms"]},
  rock: {bpm: [88, 172], near: ["folk", "synthwave", "pop"], styles: ["Indie rock, jangly guitars, driving bass, live drums", "Alternative rock, distorted guitars, pounding drums, soaring chorus", "Soft rock, clean electric guitar, organ, steady backbeat"]},
  folk: {bpm: [72, 126], near: ["rock", "pop", "jazz"], styles: ["Indie folk, fingerpicked acoustic guitar, upright bass, soft harmonies", "Folk pop, banjo, stomps and claps, glockenspiel", "Country folk, acoustic guitar, fiddle, brushed drums"]},
  jazz: {bpm: [68, 184], near: ["lofi", "rnb", "funk"], styles: ["Swing jazz, walking upright bass, brushed drums, piano trio, muted trumpet", "Bossa nova, nylon guitar, soft shaker, flute", "Smooth jazz, tenor saxophone, electric piano, fretless bass"]},
  funk: {bpm: [92, 120], near: ["citypop", "hiphop", "house"], styles: ["Funk, slap bass, wah guitar, tight horns, syncopated drums", "Disco funk, octave bass, string stabs, four-on-the-floor", "Modern funk, talkbox, squelchy synth bass, crisp claps"]},
  ambient: {bpm: [58, 92], near: ["lofi", "jazz", "synthwave"], styles: ["Ambient, slow evolving pads, felt piano, distant bells", "Cinematic ambient, warm strings, soft piano, deep drones", "Ambient electronica, granular textures, gentle pulse, airy choir"]},
};
export const MOODS = {
  happy: "joyful and sunny", chill: "relaxed and warm", dreamy: "dreamy and floating", sad: "bittersweet and tender",
  brave: "confident and uplifting", dark: "moody and mysterious",
};
const VOICES = {any: "", female: "expressive female vocals", male: "warm male vocals", duet: "male and female duet vocals", none: "instrumental, no vocals"};
const SUNG = {zh: "sung in Mandarin", en: "sung in English"};
export const LIMITS = {genres: 3, moods: 2, subjects: SUBJECTS.length};

export const defaults = (locale) => ({genres: ["citypop"], moods: [], subjects: [], voice: "any", words: locale === "zh" ? "zh" : "en", extra: "", energy: 0.5, variety: 0.4, keep: true, picture: true});

/** Saved ingredients may come from another version: keep only what this one knows. */
export function readSettings(saved, locale) {
  const base = defaults(locale);
  if (!saved || typeof saved !== "object") return base;
  const some = (list, known, limit) => Array.isArray(list) ? list.filter((item) => known.includes(item)).slice(0, limit) : [];
  const level = (value, otherwise) => typeof value === "number" && value >= 0 && value <= 1 ? value : otherwise;
  const genres = some(saved.genres, Object.keys(GENRES), LIMITS.genres);
  return {
    genres: genres.length ? genres : base.genres,
    moods: some(saved.moods, Object.keys(MOODS), LIMITS.moods),
    subjects: some(saved.subjects, SUBJECTS, LIMITS.subjects),
    voice: Object.hasOwn(VOICES, saved.voice) ? saved.voice : base.voice,
    words: Object.hasOwn(WORDS, saved.words) ? saved.words : base.words,
    extra: typeof saved.extra === "string" ? saved.extra.slice(0, 200) : "",
    energy: level(saved.energy, base.energy), variety: level(saved.variety, base.variety), keep: saved.keep !== false, picture: saved.picture !== false,
  };
}

/** One song's description and words. `past` are the recipes before it, the latest last. */
export function recipe(settings, seed, past = []) {
  const roll = dice(seed), pick = (list) => list[Math.floor(roll() * list.length)];
  const fresh = (list, used) => { const left = list.filter((item) => !used.includes(item)); return left.length ? left : list; };
  const last = past.at(-1);
  let genre = pick(fresh(settings.genres, last ? [last.home] : []));
  const home = genre;
  // More variety: first a touch of a neighbouring style, then now and then a song in that style.
  // The first song is always in a chosen style.
  if (roll() < settings.variety * 0.35 && last) genre = pick(GENRES[genre].near);
  const others = [...new Set([...settings.genres, ...GENRES[genre].near])].filter((item) => item !== genre);
  const touch = roll() < settings.variety * 0.7 ? pick(others) : null;
  const {bpm: [low, high], styles} = GENRES[genre];
  const usedStyles = past.filter((song) => song.genre === genre).slice(-2).map((song) => song.style);
  const style = pick(fresh(styles.map((_, index) => index), usedStyles));
  const drift = (roll() * 2 - 1) * (0.06 + 0.22 * settings.variety);
  const bpm = Math.round(low + (high - low) * Math.min(1, Math.max(0, settings.energy + drift)));
  const feel = settings.energy < 0.34 ? "gentle, sparse arrangement" : settings.energy < 0.67 ? "steady groove" : "energetic, full arrangement";
  const moods = (settings.moods.length ? settings.moods : [pick(fresh(Object.keys(MOODS), last ? last.moods : []))]);
  const sung = settings.voice !== "none";
  const chosen = settings.subjects.length ? settings.subjects : SUBJECTS;
  const subject = sung ? pick(fresh(chosen, past.slice(-Math.min(3, chosen.length - 1) || past.length).map((song) => song.subject))) : null;
  const caption = [
    styles[style], touch && `a touch of ${GENRES[touch].styles[0].split(",")[0].toLowerCase()}`, settings.extra.trim(),
    moods.map((mood) => MOODS[mood]).join(", "), feel, VOICES[settings.voice], sung && SUNG[settings.words], `${bpm} BPM`,
  ].filter(Boolean).join(", ");
  return {seed, home, genre, touch, style, moods, subject, bpm, caption, lyrics: sung ? writeLyrics(settings.words, subject, roll) : ""};
}

/** Whether to begin the next song: when the rest of this one is about as long as making a song takes. */
export function timeForNext({made, left, making}) {
  if (!made) return false;                     // one song at a time; this one is still being made
  return making == null || left <= making * 1.3 + 12;
}

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const SETTLED = ["complete", "stopped", "failed"];

export class Spin {
  /**
   * What it needs of the page: api(path, data), ready(), prepare(), play(version), active(),
   * playing(), whole(), toggle(), pause(), workspace(), listed(id), rate(id, rating), remove(id),
   * and film(), the module that draws, loaded when it is first wanted.
   */
  constructor(page) {
    this.page = page;
    this.on = false;
    this.songs = [];             // everything this spin has played, the current one included
    this.at = -1;
    this.next = null;            // the song made ahead
    this.past = [];
    this.making = null;          // seconds the last song took to make
    this.position = {state: "paused", position: 0, frontier: 0};
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem("spin") || "null"); } catch { /* storage may be unavailable */ }
    this.settings = readSettings(saved, language);
    this.plan();
    this.build();
  }
  get current() { return this.songs[this.at] ?? null; }

  plan() { this.upcoming = recipe(this.settings, Math.floor(Math.random() * 2 ** 31), this.past); }

  change(values) {
    Object.assign(this.settings, values);
    try { localStorage.setItem("spin", JSON.stringify(this.settings)); } catch { /* storage may be unavailable */ }
    this.plan();
    this.show();
  }

  // ---- The stream ----
  async order() {
    const made = this.upcoming;
    const song = {recipe: made, begun: performance.now(), id: null, status: "queued"};
    this.past = [...this.past, made].slice(-12);
    this.plan();
    const {caption, lyrics, seed} = made;
    const version = await this.page.api("/api/sessions", {caption, lyrics, seed, abc: false, music: true, streaming: true, batch: 1, workspace: await this.page.workspace()});
    Object.assign(song, {id: version.id, status: version.status, version});
    return song;
  }

  async start() {
    if (this.on || !this.page.ready()) return;
    this.page.prepare();         // inside the click, or the browser keeps the sound off
    this.on = true;
    this.due = false;
    this.fault = "";
    this.show();
    this.timer = setInterval(() => this.tick(), 1000);
    await this.advance();
  }

  stop() {
    if (!this.on) return;
    this.on = false;
    clearInterval(this.timer);
    this.page.pause();
    const left = [this.next, this.current].filter((song) => song && !SETTLED.includes(song.status));
    this.next = null;
    this.dropFilm();
    for (const song of left) this.page.api(`/api/sessions/${song.id}/stop`, {}).catch(() => {});
    this.show();
  }

  /** Another song was opened by hand: the listener has left the stream. */
  shown(id) {
    if (!this.on || this.opening) return;
    const index = this.songs.findIndex((song) => song.id === id);
    if (index >= 0) { this.at = index; this.due = false; this.show(); return; }     // one of its own songs
    const next = this.next;
    this.on = false;
    clearInterval(this.timer);
    this.next = null;
    this.dropFilm();
    if (next && !SETTLED.includes(next.status)) this.page.api(`/api/sessions/${next.id}/stop`, {}).catch(() => {});
    this.show();
  }

  play(song) {
    this.opening = true;
    try { this.page.play(song.version); } finally { this.opening = false; }
    this.position = {state: "waiting", position: 0, frontier: 0};
    if (!this.clipping) $("spin-clip-status").textContent = "";
    this.show();
  }

  /** On to the next song: one already played, the one made ahead, or a new one. */
  async advance() {
    if (!this.on || this.busy) return;
    this.busy = true;
    this.due = false;
    try {
      if (this.at < this.songs.length - 1) { this.at++; this.play(this.current); return; }
      const leaving = this.current;
      let song = this.next;
      this.next = null;
      // A skipped song need not be finished: the machine is free for the next one.
      if (leaving && !SETTLED.includes(leaving.status) && !(await this.liked(leaving))) {
        await this.page.api(`/api/sessions/${leaving.id}/stop`, {}).catch(() => {});
        leaving.status = "stopped";
      }
      song ??= await this.order();
      if (!this.on) { this.page.api(`/api/sessions/${song.id}/stop`, {}).catch(() => {}); return; }
      this.songs.push(song);
      this.at = this.songs.length - 1;
      this.play(song);
      this.tidy();
    } catch (error) { this.fail(error); } finally { this.busy = false; }
  }
  back() {
    if (!this.on || this.at < 1) return;
    this.at--;
    this.play(this.current);
  }

  fail(error) {
    this.fault = serverText(error.message);
    this.stop();
    this.show();
  }

  async liked(song) {
    const saved = await this.page.api(`/api/sessions/${song.id}`);
    song.status = saved.status;
    song.version = {...song.version, ...saved};
    return saved.song?.rating > 0 || this.page.listed(song.id);
  }

  /** With "keep only liked songs", a song goes once two others have played after it. */
  async tidy() {
    if (this.settings.keep) return;
    for (const song of this.songs.slice(0, Math.max(0, this.songs.length - 3))) {
      try {
        if (song === this.current || song === this.clipping || await this.liked(song) || !SETTLED.includes(song.status) || this.settings.keep) continue;
        if (await this.page.remove(song.id)) {
          const index = this.songs.indexOf(song);
          this.songs.splice(index, 1);
          if (index < this.at) this.at--;
        }
      } catch { /* it stays in the library */ }
    }
    this.show();
  }

  async refresh(song) {
    if (!song || SETTLED.includes(song.status)) return;
    const saved = await this.page.api(`/api/sessions/${song.id}`);
    const before = song.status;
    song.status = saved.status;
    song.version = {...song.version, ...saved};
    if (saved.status === "complete" && before !== "complete") this.making = (performance.now() - song.begun) / 1000;
  }

  async tick() {
    if (!this.on || this.busy || this.ticking) return;
    if (this.due) { this.advance(); return; }
    this.ticking = true;
    try {
      const song = this.current;
      await Promise.all([this.refresh(song), this.refresh(this.next)]);
      if (!this.on || this.busy || song !== this.current) return;
      const broken = [song, this.next].some((one) => one?.status === "failed");
      if (broken) throw new Error(t("spin.failed"));
      const {position, frontier} = this.position;
      const newest = this.at === this.songs.length - 1;
      if (newest && !this.next && this.page.playing() && song?.status !== "paused" &&
          timeForNext({made: SETTLED.includes(song?.status) && frontier > 0 && this.page.whole(), left: frontier - position, making: this.making})) {
        this.busy = true;
        try { this.next = await this.order(); } finally { this.busy = false; }
        if (!this.on) this.page.api(`/api/sessions/${this.next.id}/stop`, {}).catch(() => {});
      }
      this.show();
    } catch (error) { this.fail(error); } finally { this.ticking = false; }
  }

  /** From the player, many times a second. */
  heard(state, position, frontier) {
    if (!this.on) return;
    const ended = state === "ended" && this.position.state !== "ended" && frontier > 0;
    this.position = {state, position, frontier};
    if (!$("spin").hidden) this.time();
    this.film?.hear(position, state === "playing");
    // The song can end in the moment the next one is being ordered; the next tick moves on then.
    if (ended) { this.due = true; this.advance(); }
  }

  // ---- The moving picture ----
  /** A song can be read for a picture once it is made; the one on, once the page has fetched all of it. */
  readable(song) { return song?.status === "complete" && (song !== this.current || (this.page.whole() && this.position.frontier > 0)); }

  async picture() {
    const seen = !$("spin").hidden && this.settings.picture;
    this.film?.rest(!seen);
    if (!this.on || !seen || this.filmless) return;
    try {
      if (!this.film) {
        if (this.loading) return;
        this.loading = true;
        const {SpinFilm} = await this.page.film();
        if (!this.on) return;
        this.film = new SpinFilm($("spin-picture"), {latency: this.page.latency});
        this.film.hear(this.position.position, this.position.state === "playing");
      }
      this.film.follow(this.current, this.next, (song) => this.readable(song));
    } catch (error) { console.warn("Spin's picture", error); this.filmless = true; }     // the cover does as well
    finally { this.loading = false; }
  }
  dropFilm() { this.film?.close(); this.film = null; }

  /** The best seconds of the song that is on, as a tall video. Listening goes on meanwhile. */
  async clip() {
    const song = this.current;
    if (this.clipping || !this.readable(song)) return;
    this.clipping = song;
    const say = (text) => { $("spin-clip-status").textContent = text; }, from = performance.now();
    say(t("visuals.exporting", {percent: 0}));
    this.show();
    try {
      const {saveClip} = await this.page.film();
      const bytes = await saveClip(song, {result: this.film?.read.get(song.id)?.result, progress: (done) => say(t("visuals.exporting", {percent: Math.floor(done * 100)}))});
      const link = $("spin-clip-file");
      link.href = `/api/sessions/${song.id}/video`;
      link.click();
      say(t("visuals.done", {size: Math.max(1, Math.round(bytes / 1e6)), time: clock((performance.now() - from) / 1000)}));
    } catch (error) { say(t("visuals.failed", {error: error.message})); }
    this.clipping = null;
    this.show();
  }

  // ---- The page ----
  build() {
    const chips = (box, names, key, limit) => {
      for (const name of names) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.value = name;
        button.dataset.i18n = `spin.${key}.${name}`;
        button.textContent = t(button.dataset.i18n);
        button.onclick = () => {
          const chosen = this.settings[box];
          if (chosen.includes(name)) {
            if (box === "genres" && chosen.length === 1) return;      // a song has some style
            this.change({[box]: chosen.filter((item) => item !== name)});
          } else this.change({[box]: [...chosen, name].slice(-limit)});
        };
        $(`spin-${box}`).append(button);
      }
    };
    chips("genres", Object.keys(GENRES), "genre", LIMITS.genres);
    chips("moods", Object.keys(MOODS), "mood", LIMITS.moods);
    chips("subjects", SUBJECTS, "subject", LIMITS.subjects);
    for (const name of ["voice", "words"]) $(`spin-${name}`).onchange = (event) => this.change({[name]: event.target.value});
    for (const name of ["energy", "variety"]) $(`spin-${name}`).oninput = (event) => this.change({[name]: Number(event.target.value) / 100});
    $("spin-extra").oninput = (event) => this.change({extra: event.target.value});
    $("spin-moving").onchange = (event) => this.change({picture: event.target.checked});
    $("spin-clip").onclick = () => this.clip();
    $("spin-liked").onchange = (event) => this.change({keep: !event.target.checked});
    $("spin-shuffle").onclick = () => {
      const roll = Math.random;
      this.change({genres: shuffled(Object.keys(GENRES), roll).slice(0, 1 + Math.floor(roll() * 2)), moods: shuffled(Object.keys(MOODS), roll).slice(0, 1), subjects: [], energy: Math.round(roll() * 100) / 100});
    };
    $("spin-open").onclick = () => this.open();
    $("spin-close").onclick = () => this.close();
    $("spin").onkeydown = (event) => { if (event.key === "Escape") this.close(); };
    $("spin-go").onclick = () => this.on ? this.stop() : this.start();
    $("spin-play").onclick = () => this.page.toggle();
    $("spin-next").onclick = () => this.advance();
    $("spin-back").onclick = () => this.back();
    $("spin-like").onclick = () => { const song = this.page.active(); if (song) this.page.rate(song.id, song.song?.rating > 0 ? 0 : 1); };
  }
  open() { $("spin").hidden = false; document.body.classList.add("spin-shown"); this.show(); $("spin-close").focus(); }
  close() { $("spin").hidden = true; document.body.classList.remove("spin-shown"); this.picture(); $("spin-open").focus(); }

  time() {
    const {position, frontier} = this.position;
    $("spin-bar").style.setProperty("--played", `${frontier ? 100 * position / frontier : 0}%`);
    const playing = this.page.playing();
    if ($("spin-play").getAttribute("aria-pressed") !== String(playing)) $("spin-play").setAttribute("aria-pressed", String(playing));
  }

  show() {
    $("spin-open").dataset.on = String(this.on);
    if ($("spin").hidden) return;
    const {settings} = this, ready = this.page.ready(), active = this.on ? this.page.active() : null;
    for (const box of ["genres", "moods", "subjects"]) {
      for (const button of $(`spin-${box}`).children) button.setAttribute("aria-pressed", String(settings[box].includes(button.dataset.value)));
    }
    const sung = settings.voice !== "none";
    $("spin-subject-row").hidden = $("spin-words-row").hidden = !sung;
    $("spin-voice").value = settings.voice;
    $("spin-words").value = settings.words;
    $("spin-energy").value = Math.round(settings.energy * 100);
    $("spin-variety").value = Math.round(settings.variety * 100);
    if (document.activeElement !== $("spin-extra")) $("spin-extra").value = settings.extra;
    $("spin-liked").checked = !settings.keep;
    $("spin-moving").checked = settings.picture;
    $("spin-stage").dataset.picture = String(settings.picture);
    $("spin-go").textContent = t(this.on ? "spin.stop" : "spin.start");
    $("spin-go").disabled = !this.on && !ready;
    $("spin").dataset.on = String(this.on);
    $("spin-transport").hidden = !this.on;
    $("spin-back").disabled = this.at < 1;
    $("spin-like").setAttribute("aria-pressed", String(active?.song?.rating > 0));
    const song = this.on ? this.current : null;
    $("spin-title").textContent = song ? active?.song?.title || song.version.song?.title || "" : t("spin.title");
    $("spin-caption").textContent = song ? song.recipe.caption : t("spin.intro");
    const cover = active?.song?.cover;
    $("spin-cover").hidden = !cover;
    if (cover && $("spin-cover").getAttribute("src") !== cover) $("spin-cover").src = cover;
    $("spin-lyrics").textContent = song ? song.recipe.lyrics.replace(/^\[.*\]\n?/gm, "").trim() : "";
    // What happens next, in the service's own terms: nothing is promised that is not begun.
    $("spin-status").textContent = this.fault || (!ready && !this.on ? t("spin.unready") :
      !this.on ? "" : !this.position.frontier ? t("now.waiting") : this.next ? t(this.next.status === "complete" ? "spin.next.ready" : "spin.next.making") : t("spin.next.open"));
    $("spin-status").dataset.fault = String(Boolean(this.fault));
    $("spin-upcoming").textContent = this.upcoming.caption;
    $("spin-clip").disabled = Boolean(this.clipping) || !this.readable(this.current);
    this.time();
    this.picture();
  }
}
