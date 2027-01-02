// The sounds of the cassette deck in Radio: its keys, the door, the tape going in and out, winding, and
// the hiss between two stations. Nothing is recorded. A key is worked out from what it is made of: parts
// knock against each other at their moments, and the steel plate, the housing, the cap of the key and the
// shell of the cassette ring as sheets of their size do. So no two presses are the same.
//
// Winding runs as long as it has to, and the song is heard in it: `Reel` keeps a small copy of what plays.

const RATE = 48000;
/** What a copy for winding holds of one second: enough for what is left to hear at many times the speed. */
export const LOW = 3000;
/** Seconds from the call to the moment one hears and sees, and until all is still. */
export const TIMES = {
  key: {lands: .025, ends: .32}, pop: {lands: .008, open: .27, ends: .5}, out: {lands: .012, ends: .36}, in: {lands: .17, ends: .44},
  close: {lands: .12, ends: .42}, slack: {lands: 0, ends: .28}, play: {lands: .037, music: .05, ends: .34}, wind: {least: .62}, unwind: {lands: .245, ends: .5},
};
const within = (value, low, high) => Math.min(high, Math.max(low, value));

// ---- What rings ----
/** The tones of a sheet held at its edges: [Hz, seconds until it is 60 dB quieter]. `stiff` is that of the material times its thickness. */
function sheet(stiff, wide, high, top, quiet) {
  const tones = [];
  for (let m = 1; m < 14; m++) for (let n = 1; n < 14; n++) {
    const hz = Math.PI / 2 * stiff * ((m / wide) ** 2 + (n / high) ** 2);
    if (hz < top) tones.push([hz, quiet(hz)]);
  }
  return tones;
}
const PARTS = {
  // A millimetre of steel behind the keys, screwed down and full of parts: it rings for some hundredths of a second, in many tones and none that stands out.
  plate: sheet(1.53, .206, .143, 7800, (hz) => .07 * (500 / hz) ** .45),
  housing: sheet(1.2, .235, .128, 2000, (hz) => .05 * (200 / hz) ** .4),
  cap: [[930, .022], [1480, .02], [2240, .016], [3150, .013], [4380, .01], [6100, .007]],
  latch: [[2710, .05], [3640, .042], [4980, .034], [6420, .026], [8350, .02], [10700, .014]],
  spring: Array.from({length: 18}, (_, i) => [1310 + 265 * i * (1 + .03 * i), .1 / (1 + i * .07)]),
  door: [[152, .1], [248, .085], [405, .07], [640, .05], [1010, .036], [1530, .028], [2260, .02], [3400, .014]],
  shell: [[410, .04], [735, .036], [1160, .03], [1690, .025], [2350, .021], [3120, .017], [4230, .013], [5650, .01], [7400, .007]],
  desk: [[82, .09], [121, .08], [174, .065], [231, .05]],
};
/** How much of each part is heard, and how much more of its high tones than of its low ones. */
const HEARD = {plate: [.2, .25], housing: [.4, -.1], cap: [.5, .1], latch: [.5, 0], spring: [.12, 0], door: [.5, -.1], shell: [.55, .1], desk: [.75, 0]};

/** The crack of a knock, where the tones of a part lie so close that they are a noise: [loud, seconds, lowest Hz]. It is bright at first and dull at last. */
const CRACK = {plate: [5.5, .0062, 1500], housing: [2.6, .006, 420], cap: [4.2, .0036, 1300], latch: [8, .0036, 2400], door: [3, .0068, 380], shell: [4.6, .0044, 1200], desk: [0], spring: [0]};

/** One sound: first what pushes on each part is written down, then the parts ring. */
class Take {
  constructor(seconds, random) {
    this.long = Math.ceil(seconds * RATE);
    this.random = random;
    this.pushed = new Map();
    this.air = new Float32Array(this.long);
    this.haste = 1 + .07 * (random() - .5);       // one press is a little quicker than another
  }
  near(value, by = .15) { return value * (1 + by * (this.random() * 2 - 1)); }
  on(part) { if (!this.pushed.has(part)) this.pushed.set(part, new Float32Array(this.long)); return this.pushed.get(part); }
  /** A knock. Hard things touch for a tenth of a millisecond and sound bright, soft ones for some milliseconds. */
  hit(part, at, force, touch = .0003, again = 0) {
    const push = this.on(part), wide = Math.max(2, this.near(touch) * RATE), from = Math.max(0, Math.round((at * this.haste + .0004 * (this.random() - .5)) * RATE)), loud = this.near(force) * Math.PI / 2 / wide;
    for (let i = 0; i < wide && from + i < push.length; i++) push[from + i] += loud * Math.sin(Math.PI * (i + .5) / wide);
    this.crack(from, this.near(force) * Math.min(1, .00035 / touch) ** .75, Math.min(13000, 4.2 / touch), ...CRACK[part]);
    // It bounces: every time sooner and softer.
    let wait = this.near(.009, .3), soft = force * .32;
    for (let i = 0, when = at; i < again; i++, wait *= .6, soft *= .5) this.hit(part, when += wait, soft, touch * 1.3);
    return this;
  }
  crack(from, force, bright, loud, slow, lowest) {
    const {air} = this, count = Math.min(air.length - from, Math.round(slow * 7 * RATE)), under = 1 - Math.exp(-2 * Math.PI * lowest / RATE);
    if (!loud) return;
    for (let i = 0, one = 0, two = 0, low = 0; i < count; i++) {
      const gone = Math.exp(-i / RATE / slow), a = 1 - Math.exp(-2 * Math.PI * (lowest * 1.4 + bright * gone ** .8) / RATE);
      one += a * (this.random() * 2 - 1 - one); two += a * (one - two); low += under * (two - low);
      air[from + i] += force * loud * gone * Math.min(1, (i + 1) / 5) * (two - low);
    }
  }
  /** The levers between a key and what it moves: small parts that touch one after another. */
  clatter(part, at, long, force, count, touch = .0002) { for (let i = 0; i < count; i++) this.hit(part, at + long * (i + this.random()) / count, force * (.4 + this.random()), touch); return this; }
  /** One thing slides along another: many small catches, more of them the faster it goes. */
  rub(part, at, long, force, many = 2600, shape = (x) => Math.sin(Math.PI * x)) {
    const push = this.on(part), from = Math.round(at * RATE), count = Math.round(long * RATE);
    let uneven = 1;
    for (let i = 0; i < count && from + i < push.length; i++) {
      if (i % 300 === 0) uneven = .25 + 1.5 * this.random() ** 2;
      const much = shape(i / count);
      if (this.random() < many * much / RATE) push[from + i] += uneven * force * (this.random() * 2 - 1);
    }
    return this;
  }
  /** Air that is moved, or tape over tape: noise between two frequencies. */
  rush(at, long, loud, low, high, shape = (x) => Math.sin(Math.PI * x) ** 2) {
    const {air} = this, from = Math.round(at * RATE), count = Math.round(long * RATE), a = 1 - Math.exp(-2 * Math.PI * high / RATE), b = 1 - Math.exp(-2 * Math.PI * low / RATE);
    let one = 0, two = 0, under = 0;
    for (let i = 0; i < count && from + i < air.length; i++) {
      one += a * (this.random() * 2 - 1 - one); two += a * (one - two); under += b * (two - under);
      air[from + i] += loud * shape(i / count) * (two - under);
    }
    return this;
  }
  /** A small motor turning up and down: the strokes of its three poles and what they sound like together. */
  motor(at, long, loud, hz, shape = (x) => Math.sin(Math.PI * x)) {
    const {air} = this, from = Math.round(at * RATE), count = Math.round(long * RATE), tones = [1, 2, 3, 4, 6, 7, 9, 12].map((n) => [n, this.random() * 6.3, 1 / n ** .7]);
    for (let i = 0, turn = 0; i < count && from + i < air.length; i++) {
      const much = shape(i / count);
      turn += 2 * Math.PI * hz * (.35 + .65 * much) / RATE;
      let sum = 0;
      for (const [n, begin, share] of tones) sum += share * Math.sin(turn * n + begin);
      air[from + i] += loud * much * sum;
    }
    return this;
  }
  /** The sound, `loud` at its loudest moment. */
  made(loud) {
    const sum = this.air.slice(), {random} = this;
    for (const [part, push] of this.pushed) {
      const [much, tilt] = HEARD[part];
      let first = push.findIndex(Boolean);
      if (first < 0) continue;
      for (const [hz, quiet] of PARTS[part]) {
        const angle = 2 * Math.PI * hz / RATE, fall = 10 ** (-3 / (quiet * RATE)), turn = 2 * fall * Math.cos(angle), back = fall * fall;
        // Where exactly it is struck decides how much of each tone is heard.
        const share = much * (hz / 1000) ** tilt * Math.sin(angle) * Math.exp(.6 * (random() + random() - 1)) * (random() < .5 ? -1 : 1);
        let one = 0, two = 0;
        for (let i = first; i < push.length; i++) { const now = push[i] * share + turn * one - back * two; two = one; one = now; sum[i] += now; }
      }
    }
    // Nothing so small moves air below 70 Hz. The end fades, whatever still rings.
    const over = Math.exp(-2 * Math.PI * 70 / RATE), end = Math.round(.03 * RATE);
    let before = 0, high = 0, most = 1e-9;
    for (let i = 0; i < sum.length; i++) { const now = sum[i]; high = over * (high + now - before); before = now; sum[i] = high * Math.min(1, (sum.length - 1 - i) / end); most = Math.max(most, Math.abs(sum[i])); }
    const gain = this.near(loud, .08) / most;
    for (let i = 0; i < sum.length; i++) sum[i] *= gain;
    return sum;
  }
}

// ---- What happens ----
// Every line is a moment: which part is struck, when, how hard, and for how long the two touch.
const ease = (x) => Math.sin(Math.PI * Math.min(1, x * 1.15)) ** 1.5;
const SOUNDS = {
  /** Play and Auto: down, the latch snaps, and the head goes up with the plate that carries it. */
  latch: (take) => take.hit("cap", .001, .22, .0016).rub("housing", .003, .014, .3, 5000)
    .hit("latch", .008, .62, .00012, 1).hit("plate", .009, .4, .0003).hit("housing", .0255, 1, .0011, 1).hit("desk", .026, 1, .003).hit("cap", .0257, .6, .0004).hit("plate", .0262, .85, .0005, 1).hit("latch", .0265, .35, .00012)
    .clatter("latch", .011, .013, .16, 3).clatter("plate", .03, .024, .22, 4).hit("spring", .01, 1.4, .0003).hit("cap", .108, .16, .0006).hit("latch", .109, .1, .0002).made(.3),
  /** Flip: down to a soft stop and up again, and nothing holds it. */
  flip: (take) => take.hit("cap", .001, .24, .0015).rub("housing", .003, .012, .25, 5000)
    .hit("housing", .0165, .75, .0016, 1).hit("cap", .0166, .6, .0006).hit("desk", .017, .5, .0035).hit("plate", .018, .2, .0006)
    .hit("spring", .078, 1.2, .0004).clatter("plate", .02, .02, .1, 2).clatter("cap", .09, .02, .16, 3).hit("cap", .086, .62, .0003, 2).hit("housing", .0865, .34, .0008).hit("latch", .087, .1, .0002).made(.24),
  /** Stop: the bar that held the others slides away, and springs throw them and the head back. */
  stop: (take) => take.hit("cap", .001, .24, .0015).hit("latch", .008, .7, .0001, 1).hit("spring", .0085, 2.4, .0002)
    .hit("plate", .0235, 1.15, .00025, 1).hit("housing", .024, .95, .0009, 1).hit("cap", .0245, .8, .0003).hit("desk", .0245, .8, .003).hit("cap", .0385, .62, .0003, 1).hit("latch", .0392, .35, .00012).hit("housing", .039, .3, .001).clatter("plate", .027, .04, .3, 5).clatter("latch", .03, .03, .14, 3).made(.34),
  /** The red one: a small lock gives way first, then twice the weight goes down. */
  record: (take) => take.hit("cap", .001, .28, .002).hit("latch", .009, .3, .00015).hit("cap", .0095, .3, .0005).rub("housing", .01, .018, .45, 5000)
    .hit("latch", .026, .7, .00014, 1).hit("plate", .027, .6, .0004).hit("housing", .045, 1.6, .0014, 1).hit("desk", .0455, 2.3, .004, 1).hit("plate", .0457, 1.1, .0005, 2).hit("latch", .046, .4, .00014)
    .hit("spring", .028, 1.3, .0003).hit("cap", .0452, .6, .0005).clatter("latch", .012, .013, .14, 2).clatter("plate", .03, .012, .2, 2).clatter("plate", .05, .035, .26, 4).made(.36),
  /** Next and Back: the latch, and a rubber wheel that is pushed between motor and hub. */
  wind: (take) => take.hit("cap", .001, .22, .0016).hit("latch", .008, .6, .00012, 1).hit("plate", .0088, .4, .0003).hit("housing", .0215, .8, .0011, 1).hit("cap", .0217, .55, .0004).hit("desk", .022, .6, .003)
    .hit("housing", .041, .3, .004).hit("spring", .009, 1, .0003).clatter("latch", .011, .01, .14, 2).clatter("plate", .026, .03, .2, 4).rub("shell", .037, .03, .07, 3000).made(.25),
  /** The tapes: down to where the lock of the door is. */
  eject: (take) => take.hit("cap", .001, .22, .0016).rub("housing", .003, .02, .35, 5000).hit("housing", .02, .7, .0014, 1).hit("cap", .0202, .5, .0005).hit("desk", .021, .5, .0035).hit("latch", .0235, .35, .00014).hit("cap", .1, .4, .0004, 1).hit("housing", .1005, .2, .0009).made(.22),
  /** A small switch, for the lamp. */
  lamp: (take) => take.hit("cap", .001, .2, .001).hit("latch", .006, .5, .00009).hit("cap", .0062, .7, .00025, 1).hit("housing", .0066, .3, .0008).made(.16),

  /** The lock lets go, a spring pushes, and a damper lets the door swing out slowly to its stop. */
  pop: (take) => {
    take.hit("latch", .002, .6, .00012).hit("spring", .003, 1.8, .0003).hit("door", .0075, 1, .0008, 1).hit("housing", .008, .55, .0012).hit("plate", .0035, .3, .0003);
    // The teeth of the damper, and the air behind the door.
    for (let at = .025, wait = .0042; at < .262; at += wait, wait *= 1.032) take.hit("door", at, .034, .0006);
    return take.rush(.015, .26, .09, 180, 900, (x) => Math.sin(Math.PI * x ** .6) ** 2).rub("door", .02, .24, .05, 1400, (x) => Math.sin(Math.PI * x ** .6))
      .hit("door", .268, .34, .0032).hit("housing", .269, .32, .004).hit("desk", .27, .35, .005).hit("door", .318, .1, .003).made(.28);
  },
  /** Two springs held the cassette; it slides up along its rails, and its hubs are loose again. */
  out: (take) => {
    take.hit("shell", .011, .8, .0004).hit("door", .0125, .4, .0008).hit("shell", .0215, .42, .0005).rub("shell", .02, .15, .17, 1500, (x) => ease(x) * (1 - .5 * x)).rush(.02, .16, .05, 1200, 7500, ease);
    for (let at = .05; at < .29; at += take.near(.047, .6)) take.hit("shell", at, .17 * Math.exp(-at * 4), .0004);
    return take.hit("door", .168, .2, .0016).made(.2);
  },
  /** Down along the rails, and home on two pins, one corner a little before the other. */
  in: (take) => {
    take.hit("shell", .008, .34, .0006).hit("shell", .037, .16, .0005).rub("shell", .01, .158, .17, 1700, (x) => .35 + .65 * x * x).rush(.01, .16, .05, 1200, 7500, (x) => x ** 1.5 * (1 - x) ** .3);
    for (let at = .03; at < .15; at += take.near(.038, .6)) take.hit("shell", at, .1, .0004);
    take.hit("shell", .17, 1.15, .0003, 1).hit("door", .1705, .8, .0009).hit("plate", .171, .35, .0004).hit("housing", .172, .8, .0015).hit("desk", .1725, .6, .003)
      .hit("shell", .1865, .7, .0003, 1).hit("latch", .1875, .14, .0002).hit("housing", .188, .35, .0015);
    for (let at = .2; at < .28; at += take.near(.03, .6)) take.hit("shell", at, .1, .0004);
    return take.made(.3);
  },
  /** The door falls shut with the weight of its glass: first the frame, then the lock. */
  close: (take) => take.rush(.0, .122, .13, 150, 800, (x) => x ** 2.2).rub("door", .01, .11, .06, 1200, (x) => x)
    .hit("door", .12, 1.3, .001, 2).hit("housing", .1205, 1.5, .0018, 1).hit("desk", .1215, 2.2, .0042, 1).hit("latch", .1275, .7, .00012, 1).hit("plate", .1285, .8, .0004, 1).hit("spring", .128, .9, .0003).hit("shell", .131, .3, .0005, 2).made(.38),
  /** The hubs turn until the tape is tight, slower and slower, and it pulls with a small tick. */
  slack: (take) => {
    take.motor(.0, .19, .02, 61, (x) => Math.sin(Math.PI * x ** .5) ** 1.3).rush(.005, .17, .085, 1100, 4800, (x) => Math.sin(Math.PI * x ** .45)).rub("shell", .0, .17, .12, 900, (x) => 1 - x);
    for (let at = .012, wait = .0085; at < .165; at += wait, wait *= 1.13) take.hit("shell", at, take.near(.3, .4), .0005);
    return take.hit("shell", .178, .55, .0004, 1).hit("housing", .179, .3, .0022).hit("latch", .18, .09, .0002).made(.13);
  },
  /** The key goes down by itself: a magnet pulls, then as Play, and the head and the roller meet the tape. */
  play: (take) => take.hit("desk", .004, .5, .004).hit("housing", .0045, .4, .0025).hit("latch", .018, .6, .00012, 1).hit("plate", .019, .45, .0003).hit("housing", .0365, 1.2, .0012, 1).hit("desk", .037, 1.5, .0035)
    .hit("cap", .0367, .65, .0004).hit("plate", .0372, 1, .0005, 1).hit("latch", .0375, .4, .00012).hit("spring", .02, 1.4, .0003).clatter("latch", .021, .014, .16, 3).clatter("plate", .041, .026, .24, 4).hit("shell", .052, .25, .0012).hit("housing", .054, .22, .004).made(.32),
  /** The brakes touch the hubs and the wheel falls back. */
  rest: (take) => take.rub("shell", .0, .05, .07, 5200, (x) => 1 - x).rush(.0, .055, .05, 900, 6000, (x) => 1 - x).hit("housing", .05, 1, .0026, 1).hit("desk", .0505, 1.7, .0045).hit("plate", .0525, .45, .0005, 1).hit("latch", .0535, .3, .00014).hit("shell", .0515, .5, .0006, 2).hit("spring", .054, .6, .0003).made(.3),
  /** The knob of the scale passes a station. */
  tick: (take) => take.hit("latch", .001, .25, .0001).hit("cap", .0012, .7, .0003).hit("housing", .0015, .25, .0009).made(.07),
};
const LONG = {lamp: .16, tick: .09, flip: .28, pop: .5, out: .36, in: .44, close: .42, slack: .28, rest: .3};

// ---- What the tape holds of the songs ----
const TAPS = 128, STEP = RATE / LOW;
const SIEVE = Float32Array.from({length: TAPS}, (_, i) => { const x = i - (TAPS - 1) / 2, edge = 2 * 1250 / RATE; return edge * Math.sin(Math.PI * edge * x) / (Math.PI * edge * x) * (.5 - .5 * Math.cos(2 * Math.PI * (i + .5) / TAPS)); });
/** The song that is on and the one before it, as what is left of them at many times the speed: one side, 3000 values for a second. */
export class Reel {
  constructor() { this.now = this.before = this.blank(); }
  blank() { return {low: new Float32Array(LOW * 240), long: 0, rest: new Float32Array(0)}; }
  /** Another song begins. The one before is still on the tape. */
  next() { if (this.now.long) this.before = this.now; this.now = this.blank(); }
  /** Samples as the player gets them, left and right in turn. */
  add(samples) {
    const {now} = this, {rest} = now, count = samples.length / 2, mono = new Float32Array(rest.length + count);
    mono.set(rest);
    for (let i = 0; i < count; i++) mono[rest.length + i] = .5 * (samples[2 * i] + samples[2 * i + 1]);
    const made = Math.max(0, Math.floor((mono.length - TAPS) / STEP) + 1);
    if (now.long + made > now.low.length) { const more = new Float32Array(Math.max(now.low.length * 2, now.long + made)); more.set(now.low); now.low = more; }
    for (let k = 0; k < made; k++) { let sum = 0; for (let i = 0, from = k * STEP; i < TAPS; i++) sum += mono[from + i] * SIEVE[i]; now.low[now.long + k] = sum; }
    now.long += made;
    now.rest = mono.slice(made * STEP);
  }
  /** What passes the head when it is wound from there: forwards to the end, or backwards to the beginning. */
  from(seconds, direction, {low, long} = this.now) {
    const at = within(Math.round(seconds * LOW), 0, long);
    return direction > 0 ? low.slice(at, long) : low.slice(0, at).reverse();
  }
  /** The last of it before the tape stands still: on into the beginning of the song that is on now, or back to it. */
  arrival(direction) {
    const {now, before} = this, begin = now.low.subarray(0, Math.min(now.long, Math.round((direction > 0 ? .35 : 4) * LOW))), gap = Math.round(.45 * LOW);
    if (direction < 0) { const back = new Float32Array(begin.length + Math.round(.12 * LOW)); back.set(begin.slice().reverse()); return back; }
    const end = before.low.subarray(Math.max(0, before.long - 3 * LOW), before.long), all = new Float32Array(end.length + gap + begin.length);
    all.set(end); all.set(begin, end.length + gap);
    return all;
  }
}

// ---- The deck ----
// How the motor comes up: [share of the speed, seconds]. The last is the pack getting thinner, as the hub turns on at its speed.
const COMING = [[.62, .1], [.38, .55], [.34, 13]], BRAKE = .042;
const pace = (gone) => gone <= 0 ? 0 : COMING.reduce((sum, [much, slow]) => sum + much * (1 - Math.exp(-gone / slow)), 0);

export class Sounds {
  /**
   * `volume` gives how loud the page is, from 0 to 1. `given` is the audio context of the player, or a function that
   * gives it: then the music can begin with the key to the millisecond. Without one the deck has its own.
   */
  constructor(volume, given = null, {random = Math.random, output = null} = {}) {
    Object.assign(this, {volume, given, random, output, ready: new Map(), takes: null});
    this.reel = new Reel();
  }
  /** Only inside a click may a page begin to sound. */
  wake() {
    if (this.audio) { if (this.audio.state === "suspended" && !this.offline) this.audio.resume(); return; }
    try {
      const audio = this.audio = (typeof this.given === "function" ? this.given() : this.given) ?? new AudioContext();
      this.offline = typeof OfflineAudioContext !== "undefined" && audio instanceof OfflineAudioContext;
      this.loud = new GainNode(audio, {gain: this.volume()});
      this.loud.connect(this.output ?? audio.destination);
      // The small room around the set: what comes back from the desk and the walls.
      const room = new ConvolverNode(audio, {buffer: this.room(), disableNormalization: true}), back = new GainNode(audio, {gain: .55});
      this.near = new GainNode(audio, {gain: 1.5});
      this.near.connect(this.loud);
      this.near.connect(room).connect(back).connect(this.loud);
      this.noises = [3.7, 5.3].map((seconds) => this.noise(seconds));
      if (!this.offline) for (const name of ["latch", "stop", "wind", "play"]) this.prepare(name);
    } catch (error) { console.warn("The deck is silent", error); this.audio = null; }
  }
  get now() { return this.audio?.currentTime ?? 0; }
  noise(seconds) {
    const buffer = this.audio.createBuffer(1, Math.round(seconds * this.audio.sampleRate), this.audio.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = this.random() * 2 - 1;
    return buffer;
  }
  room() {
    const {audio, random} = this, rate = audio.sampleRate, long = Math.round(.2 * rate), buffer = audio.createBuffer(2, long, rate);
    for (let side = 0; side < 2; side++) {
      const data = buffer.getChannelData(side);
      for (const [ms, much] of [[1.7, .3], [4.3 + side * 1.1, .2], [7.9 - side * 1.4, .16], [12.6 + side * 2.3, .12]]) data[Math.round(ms * rate / 1000)] += much;
      for (let i = Math.round(.009 * rate), soft = 0; i < long; i++) { soft += .34 * (random() * 2 - 1 - soft); data[i] += .05 * soft * Math.exp(-i / rate * 34) * Math.min(1, (long - i) / 400); }
    }
    return buffer;
  }
  /** Recordings in place of what is worked out: a name, and the takes of it (`deck-recorded.js`). Null for none. */
  record(takes) { this.takes = takes; this.ready.clear(); }
  /** One is always worked out ahead, so that a press is heard at once. */
  prepare(name) { setTimeout(() => { if (!this.ready.has(name)) this.ready.set(name, this.work(name)); }, 30); }
  work(name) {
    const takes = this.takes?.get(name);
    if (!takes) return SOUNDS[name](new Take(LONG[name] ?? .32, this.random));
    // Never the same one twice.
    takes.push(...takes.splice(0, 1 + Math.floor(this.random() * (takes.length - 1))));
    return takes.at(-1);
  }
  /** Plays one sound of the deck. `at` is a moment of the audio context, `pan` from -1 on the left to 1, `skip` what is left out of its beginning, in seconds. */
  sound(name, at = this.now, pan = 0, force = 1, skip = 0) {
    if (!this.audio || !this.volume()) return;
    this.level();
    const {audio} = this, data = this.ready.get(name) ?? this.work(name), buffer = audio.createBuffer(1, data.length, RATE);
    this.ready.delete(name);
    if (!this.offline) this.prepare(name);
    buffer.copyToChannel(data, 0);
    const source = new AudioBufferSourceNode(audio, {buffer, playbackRate: 1 + (this.takes?.has(name) ? .07 : .03) * (this.random() - .5)}), gain = new GainNode(audio, {gain: force}), side = new StereoPannerNode(audio, {pan});
    source.connect(gain).connect(side).connect(this.near);
    source.onended = () => side.disconnect();
    source.start(Math.max(at, audio.currentTime), skip);
    return source;
  }
  /** As loud as the page, also when that is changed while it winds. */
  level() { this.loud?.gain.setTargetAtTime(this.volume(), this.now, .012); }

  // ---- The moments ----
  /** "latch" (Play, Auto), "flip", "stop", "record" (the red one), "wind" (Next, Back), "eject" (the tapes) or "lamp". */
  key(kind = "latch", at, pan) { return this.sound(kind, at, pan); }
  pop(at) { this.sound("pop", at); }
  out(at) { this.sound("out", at); }
  in(at) { this.sound("in", at); }
  close(at) { this.sound("close", at); }
  slack(at) { this.sound("slack", at); }
  /** Play goes down by itself. Gives the seconds after which the music begins. */
  play(at) { this.sound("play", at); return TIMES.play.music; }
  /** The knob passes a station. */
  tick(at) { this.sound("tick", at); }

  /**
   * All sounds of a movement of the tape beforehand: for each name ("key", "pop", "out", "in", "close", "slack", "play") the
   * milliseconds from `at` when it is heard. What is left of the plan before is not heard any more; without `all` nothing else
   * comes. Gives the moment the music begins, on the clock of the sound, or 0.
   */
  plan(all = {}, at = this.audio ? this.now : 0) {
    for (const [source, begin] of this.planned ?? []) if (begin > this.now) source.stop();
    this.planned = [];
    if (!this.audio) return 0;
    for (const [name, ms] of Object.entries(all)) {
      if (!TIMES[name] || name === "wind" || name === "unwind") continue;
      // If there is no time for all of it, it begins in its middle: the knock falls where it is seen.
      const early = at + ms / 1000 - TIMES[name].lands, begin = Math.max(this.now, early), source = this.sound(name === "key" ? "eject" : name, begin, 0, 1, Math.min(begin - early, TIMES[name].lands));
      if (source) this.planned.push([source, begin]);
    }
    return all.play === undefined ? 0 : Math.max(this.now, at + all.play / 1000 - TIMES.play.lands) + TIMES.play.music;
  }

  /** As the deck was asked before: a click of this force, and winding without a song. */
  clunk(force) { this.key(force < .7 ? "lamp" : "latch"); }
  whirr(on) { if (on) { if (!this.winding) this.wind(); } else this.unwind(); }

  // ---- Winding ----
  /**
   * Winds until unwind(): 1 is forwards, -1 backwards. `tape` is what passes the head, from `reel.from`; after it the tape
   * is blank. `speed` is how many times faster than it plays, and `song` how loud it is heard. Called again while it winds, it goes on with another tape.
   */
  wind(direction = 1, tape = null, {at, speed = 14, song = 1, motor: whine = .5} = {}) {
    if (!this.audio) return;
    const begin = Math.max(at ?? 0, this.now);
    if (this.winding?.direction === direction) { this.thread(tape, begin); return; }
    if (this.winding) this.unwind(null, {at: begin, short: true});
    this.level();
    const {audio, noises, random} = this, t = begin, made = [];
    const node = (Kind, options) => { const one = new Kind(audio, options); made.push(one); return one; };
    const all = node(GainNode, {gain: 0}), moved = node(GainNode, {gain: 0}), fast = node(GainNode, {gain: 1});
    all.gain.setValueAtTime(0, t); all.gain.linearRampToValueAtTime(1, t + .012);
    // After a second it steps back: one may listen to it for as long as a song takes to be written.
    all.gain.setTargetAtTime(.36, t + .9, 1.5);
    moved.connect(all).connect(this.near);
    // One signal says how fast it turns, and everything follows it.
    const coming = COMING.map(([much, slow]) => { const one = node(ConstantSourceNode, {offset: 0}); one.offset.setValueAtTime(0, t); one.offset.setTargetAtTime(much, t, slow); one.connect(fast); return one; });
    const follow = (param, times, base = 0) => { const by = node(GainNode, {gain: times}); param.value = base; fast.connect(by).connect(param); };
    follow(moved.gain, 1);
    const wave = (hz, tones, {gain = 1, still = 0} = {}) => {
      const real = new Float32Array(tones.length + 1), imag = Float32Array.from([0, ...tones]), one = node(OscillatorNode, {frequency: 0, type: "custom", periodicWave: new PeriodicWave(audio, {real, imag, disableNormalization: true})}), much = node(GainNode, {gain});
      follow(one.frequency, hz, still);
      one.connect(much);
      return Object.assign(much, {tone: one});
    };
    const filter = (type, hz, Q, base = 0) => { const one = node(BiquadFilterNode, {type, Q}); follow(one.frequency, hz, base); return one; };
    // Forwards the full hub is on the left and turns slowly; backwards it is the other one, and a little faster.
    const back = direction < 0 ? 1.07 : 1, slow = 5.3 * back, quick = 8.9 * back;
    // The motor: three poles, twice in a turn, heard through the housing; and the wheel between motor and hub, which whines and is never quite steady.
    const motor = wave(58 * back, [.15, .12, .2, .12, .1, .6, .1, .08, .22, .06, .05, .42, .04, .03, .12, 0, 0, .2], {gain: .005 * whine}), wheel = wave(655 * back, [.3, 1, .12, .34, .05, .1, 0, .05], {gain: .015 * whine}), unsteady = wave(slow * 1.37, [1, .4], {gain: 11, still: .4});
    motor.connect(moved);
    unsteady.connect(wheel.tone.detune);
    wheel.connect(moved);
    // Tape over tape on both hubs: it brushes the shell once in each turn.
    const stream = (noise, hz, Q, turns, much, sway) => {
      const source = node(AudioBufferSourceNode, {buffer: noise, loop: true}), band = filter("bandpass", hz, Q, 180), swing = node(GainNode, {gain: 1 - sway}), by = wave(turns, [.8, .42, .2, .1], {gain: sway}), loud = node(GainNode, {gain: much});
      by.connect(swing.gain);
      source.connect(band).connect(swing).connect(loud).connect(moved);
      source.start(t, random() * 3);
    };
    stream(noises[0], 1250, .8, slow, .1, .42);
    stream(noises[1], 3700, .7, quick, .12, .5);
    stream(noises[0], 8600, .7, slow * 2, .05, .3);
    // The whistle of its edge.
    stream(noises[0], 2450 * back, 26, slow * 1.02, .16, .6);
    stream(noises[1], 3830 * back, 34, quick * .98, .12, .7);
    // The six teeth of the hubs are loose on the spindles.
    const teeth = wave(slow * 6, Array.from({length: 40}, (_, i) => .09 / (1 + i * .02)), {gain: .045}), rattle = node(BiquadFilterNode, {type: "bandpass", frequency: 1180, Q: 1.2}), second = node(BiquadFilterNode, {type: "peaking", frequency: 2380, Q: 3, gain: 10});
    teeth.connect(rattle).connect(second).connect(moved);
    // The song passes the head, which only just touches the tape.
    const heard = node(GainNode, {gain: 0}), low = node(BiquadFilterNode, {type: "highpass", frequency: 620, Q: .6}), high = filter("lowpass", 9500, .5, 700), touch = node(GainNode, {gain: .78}), loose = node(AudioBufferSourceNode, {buffer: noises[0], loop: true, playbackRate: .002}), shaky = node(GainNode, {gain: .5});
    loose.connect(shaky).connect(touch.gain);
    loose.start(t, random() * 3);
    heard.gain.value = .3 * song;
    // Loud strokes are bent, as a tape does it, so that a drum at this speed is no row of knocks.
    const bent = node(WaveShaperNode, {curve: Float32Array.from({length: 1025}, (_, i) => .2 * Math.tanh((i - 512) / 512 / .2))});
    heard.connect(low).connect(high).connect(bent).connect(touch).connect(moved);
    for (const one of made) if (one instanceof OscillatorNode || one instanceof ConstantSourceNode) one.start(t);
    this.winding = {direction, begin, speed, made, coming, all, heard, follow, threads: []};
    this.thread(tape, t);
    this.watch = this.offline ? null : setInterval(() => this.level(), 120);
  }
  /** Puts a tape in front of the head of a deck that winds. */
  thread(tape, at, skip = 0) {
    const {audio, winding} = this, fade = .018;
    for (const {gain} of winding.threads) { gain.gain.setValueAtTime(1, at); gain.gain.linearRampToValueAtTime(0, at + fade); }
    winding.threads = [];
    if (!tape?.length) return;
    const buffer = audio.createBuffer(1, tape.length, audio.sampleRate), data = buffer.getChannelData(0), edge = Math.min(60, tape.length >> 1);
    data.set(tape);
    for (let i = 0; i < edge; i++) { data[i] *= i / edge; data[tape.length - 1 - i] *= i / edge; }
    const source = new AudioBufferSourceNode(audio, {buffer, playbackRate: 0}), gain = new GainNode(audio, {gain: 0});
    winding.follow(source.playbackRate, winding.speed * LOW / audio.sampleRate);
    gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(1, at + fade);
    source.connect(gain).connect(winding.heard);
    source.start(at, skip / audio.sampleRate);
    winding.made.push(source, gain);
    winding.threads.push({source, gain});
  }
  /** How far the tape has come between two moments, in seconds of the song. */
  wound(from, to) {
    const {begin, speed} = this.winding;
    let sum = 0;
    for (let i = 0; i < 40; i++) sum += pace(from - begin + (to - from) * (i + .5) / 40);
    return sum / 40 * (to - from) * speed;
  }
  /**
   * Brakes, and the tape stands still with a thump. `arrival` is what passes the head last (`reel.arrival`).
   * Gives the seconds until then: that is when Play can go down.
   */
  unwind(arrival = null, {at, short = false} = {}) {
    const {winding} = this;
    if (!winding) return 0;
    this.winding = null;
    clearInterval(this.watch);
    const t = Math.max(at ?? 0, this.now), brake = t + (arrival?.length ? .11 : .01), slow = short ? .02 : BRAKE, still = brake + slow * 2.7;
    if (arrival?.length) {
      this.winding = winding;
      const far = this.wound(t, brake) + pace(brake - winding.begin) * slow * winding.speed;
      this.thread(arrival, t, Math.max(0, arrival.length - Math.round(far * LOW)));
      this.winding = null;
    }
    for (const one of winding.coming) one.offset.setTargetAtTime(0, brake, slow);
    winding.all.gain.setTargetAtTime(0, still, .02);
    const end = still + .16;
    for (const one of winding.made) one.stop?.(end);
    const clear = () => winding.made.forEach((one) => one.disconnect());
    winding.coming[0].onended = clear;
    if (!short) this.sound("rest", still - .05);
    return still - this.now;
  }
  /** Radio is closed: nothing goes on. */
  quiet() { this.plan(); if (this.winding) this.unwind(null, {short: true}); this.hiss(0); }

  // ---- Between two stations ----
  /** From 0 on a station to 1 between two: the noise of the air, and the whistle of a carrier that comes nearer. */
  hiss(much) {
    if (!this.audio) return;
    if (!this.hissing) {
      if (!much) return;
      const {audio, random} = this, buffer = audio.createBuffer(2, 7 * audio.sampleRate, audio.sampleRate);
      for (let side = 0; side < 2; side++) {
        const data = buffer.getChannelData(side), soft = 1 - Math.exp(-2 * Math.PI * 3200 / audio.sampleRate);
        let low = 0, sway = 1, to = 1, crack = 0;
        for (let i = 0; i < data.length; i++) {
          if (i % 2400 === 0) to = .55 + .6 * random();        // it comes and goes
          sway += (to - sway) * .0006;
          if (random() < 7 / audio.sampleRate) crack = (random() < .5 ? -1 : 1) * (.8 + 2.2 * random() ** 3);
          low += soft * (random() * 2 - 1 - low);
          data[i] = low * sway + crack;
          crack *= .9;
        }
        for (let i = 0; i < 2400; i++) { const part = i / 2400; data[i] = data[i] * part + data[data.length - 2400 + i] * (1 - part); }
      }
      const source = new AudioBufferSourceNode(audio, {buffer, loop: true, loopEnd: 7 - .05}), gain = new GainNode(audio, {gain: 0}), tone = new OscillatorNode(audio, {frequency: 900}), faint = new GainNode(audio, {gain: 0});
      source.connect(gain).connect(this.loud);
      tone.connect(faint).connect(this.loud);
      source.start(); tone.start();
      this.hissing = {gain: gain.gain, tone: tone.frequency, faint: faint.gain};
    }
    const {now} = this, {gain, tone, faint} = this.hissing;
    this.level();
    gain.setTargetAtTime(much * .11, now, .03);
    tone.setTargetAtTime(180 + 2600 * much, now, .05);
    faint.setTargetAtTime(.012 * much * (1 - much) * 4, now, .04);
  }
}
