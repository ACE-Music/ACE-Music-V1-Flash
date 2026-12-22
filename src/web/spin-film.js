// Spin's moving picture: the music videos' film, drawn along with the song the page is playing.
// A song is read once it is finished; the one made ahead is read before it is played.
import {dice, shuffled} from "/spin-words.js";
import {Film, RATIOS, planCuts} from "/visuals-gl.js";
import {factsLine, highlight, readSong, writeVideo} from "/visuals-song.js";

const SHORT = 720;          // the shorter side of the picture, in pixels
const RATE = 30;            // pictures a second: the graphics card may be making the next song
const CLIP = 15;            // seconds of a clip to share
const THEMES_A_SONG = 3;

/** Themes that suit a style and a mood. */
export const LOOKS = {
  pop: ["liquid", "kaleido", "pads", "rhythm", "clouds", "ball"], citypop: ["city", "cassette", "record", "train", "synth", "ocean"],
  rnb: ["liquid", "rain", "record", "jelly", "piano", "glass"], hiphop: ["pads", "radio", "pixel", "city", "term", "cassette"],
  lofi: ["rain", "cassette", "radio", "train", "record", "ripple"], house: ["tunnel", "rhythm", "kaleido", "glass", "digits", "fflow"],
  synthwave: ["synth", "tunnel", "scope", "city", "orbit", "pixel"], rock: ["fire", "scope", "orbit", "blackhole", "mirror", "tunnel"],
  folk: ["dunes", "flower", "paper", "lantern", "clouds", "ripple"], jazz: ["record", "piano", "lantern", "rain", "radio", "path"],
  funk: ["pads", "ball", "synth", "kaleido", "rhythm", "cassette"], ambient: ["aurora", "galaxy", "ocean", "jelly", "ripple", "crystal"],
};
export const MOOD_LOOKS = {
  happy: ["kaleido", "ball"], chill: ["ocean", "clouds"], dreamy: ["aurora", "jelly"], sad: ["rain", "ripple"], brave: ["fire", "fflow"], dark: ["blackhole", "tunnel"],
};

/** The themes of a song. The recipe's seed decides them, so a song looks the same when it comes back. */
export function looksOf({genre, moods = [], seed}) {
  const pool = [...new Set([...(LOOKS[genre] || LOOKS.pop), ...moods.flatMap((name) => MOOD_LOOKS[name])])];
  return shuffled(pool, dice(seed)).slice(0, THEMES_A_SONG);
}

/** The time in the song between the player's reports, which are too far apart for a picture. */
export class Follower {
  constructor() { this.time = 0; this.seen = 0; this.going = false; }
  at(now) { return this.going ? this.time + Math.min(1, (now - this.seen) / 1000) : this.time; }
  hear(position, going, now) {
    const guess = this.at(now), off = position - guess;
    // Small differences are the reports' own unevenness: lean towards them. A jump is a jump.
    this.time = going && this.going && Math.abs(off) < 0.2 ? guess + off * 0.1 : position;
    this.seen = now;
    this.going = going;
  }
}

/** The film's shape nearest to a box. */
export const ratioFor = (width, height) => Object.keys(RATIOS).sort((a, b) => {
  const far = (name) => Math.abs(Math.log(width / height * RATIOS[name][1] / RATIOS[name][0]));
  return far(a) - far(b);
})[0];

export class SpinFilm {
  /** `box` holds the picture; `latency()` is how much later than reported the sound is heard. */
  constructor(box, {latency = () => 0} = {}) {
    this.box = box;
    this.latency = latency;
    this.clock = new Follower();
    this.read = new Map();       // id → {song, result}: the song on and the one after it
    this.canvas = document.createElement("canvas");
    this.film = new Film(this.canvas);
    box.replaceChildren(this.canvas);
    this.canvas.addEventListener("webglcontextlost", () => { if (!this.closed) this.failed = true; box.dataset.shown = "false"; });
    this.sizes = new ResizeObserver(() => this.fit());
    this.sizes.observe(box);
    this.fit();
    this.times = [];
  }

  fit() {
    const {clientWidth: width, clientHeight: height} = this.box;
    if (!width || !height) return;
    const ratio = ratioFor(width, height);
    if (ratio !== this.film.ratio) { this.film.resize(ratio, SHORT, this.film.scale); this.still(); }
  }

  /** Read a finished song, once. */
  load(song) {
    if (!this.read.has(song.id)) {
      const entry = {song, picks: looksOf(song.recipe)};
      entry.done = readSong(song.version, this.film.widest).then((result) => { entry.result = result; return entry; });
      entry.done.catch(() => {});      // the cover stays where the song cannot be read
      this.read.set(song.id, entry);
    }
    return this.read.get(song.id).done;
  }

  /** `current` is on, `next` is made ahead or null; `ready(song)` tells whether one may be read. */
  follow(current, next, ready) {
    const wanted = [current, next].filter(Boolean);
    for (const id of this.read.keys()) if (!wanted.some((song) => song.id === id)) this.read.delete(id);
    // One after the other: the song on comes first.
    const missing = wanted.find((song) => !this.read.get(song.id)?.result);
    if (missing && ready(missing)) this.load(missing);
    const entry = this.read.get(current?.id);
    if (entry?.result && this.on !== entry) {
      this.on = entry;
      const {measured, model} = entry.result;
      this.film.setSong(measured, model);
      this.film.range = {from: 0, to: measured.duration};
      this.film.cuts = planCuts(measured, entry.picks);
    } else if (!entry?.result) this.on = null;
    this.box.dataset.shown = String(Boolean(this.on) && !this.failed);
  }

  hear(position, going) {
    this.clock.hear(position, going, performance.now());
    if (going) this.run(); else this.still();
  }

  run() {
    if (this.running || this.closed) return;
    this.running = true;
    this.last = 0;
    const step = (now) => {
      if (this.closed || this.resting || !this.clock.going) { this.running = false; return; }
      requestAnimationFrame(step);
      if (now - this.last < 1000 / RATE - 4) return;
      if (this.last && !document.hidden) this.times.push(now - this.last);
      this.last = now;
      this.draw();
      if (this.times.length >= 60) this.ease();
    };
    requestAnimationFrame(step);
  }

  /** Fewer pixels when the graphics card cannot keep up. */
  ease() {
    const middle = this.times.sort((a, b) => a - b)[30];
    this.times = [];
    if (middle > 45 && this.film.scale > 0.4) this.film.resize(this.film.ratio, SHORT, Math.max(0.4, this.film.scale - 0.2));
  }

  still() { if (!this.running) this.draw(); }
  draw() {
    if (!this.on || this.closed || this.failed || this.resting) return;
    const {duration} = this.on.result.measured;
    try { this.film.draw(Math.max(0, Math.min(duration - 0.05, this.clock.at(performance.now()) - this.latency())), {plain: true}); }
    catch (error) { console.warn("Spin's picture", error); this.failed = true; this.box.dataset.shown = "false"; }
  }

  /** Nothing is drawn while nobody can see it. */
  rest(resting) {
    if (this.resting === resting) return;
    this.resting = resting;
    if (resting) this.box.dataset.shown = "false";      // follow() brings the picture back
    else if (this.clock.going) this.run();
    else this.still();
  }

  close() {
    this.closed = true;
    this.sizes.disconnect();
    this.read.clear();
    this.on = null;
    this.box.dataset.shown = "false";
    this.box.replaceChildren();
    this.film.close();
  }
}

/** Save the song's best seconds as a tall video. It has a film of its own, so what is on goes on. */
export async function saveClip(song, {result = null, progress}) {
  const film = new Film(document.createElement("canvas"));
  try {
    const {recording, measured, model, made} = result || await readSong(song.version, film.widest);
    film.title = model.facts.title.trim();
    film.facts = factsLine(made, measured.duration);
    film.resize("9:16", SHORT, 1);
    film.setSong(measured, model);
    const range = film.range = highlight(measured, CLIP);
    film.cuts = planCuts(measured, looksOf(song.recipe), range);
    await film.ready;
    return await writeVideo({id: song.id, film, recording, ratio: "9:16", short: 1080, fps: 30, range, signal: null, progress});
  } finally { film.close(); }
}
