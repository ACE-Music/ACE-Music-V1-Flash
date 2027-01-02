// The rooms of the reverb, made of noise: what one hears after a click in them, in two channels. Noise has no
// note of its own, so nothing rings. Its lows, mids and highs die away each at their own pace, as in air and on
// walls, and every room is as loud as the sound that goes in, however long it lasts.

/**
 * `rise` is how long the sound of the room takes to be there; `early` are the walls one hears one by one before
 * (how many, from when to when, and how loud); `low` and `high` say how long the lows and the highs last beside
 * the mids; `from` and `to` are the lowest and the highest it gives back. In seconds, hertz and parts.
 */
const ROOMS = {
  room: {rise: 0.004, early: [14, 0.004, 0.038, 0.35], low: 0.9, high: 0.6, from: 130, to: 9000},
  hall: {rise: 0.045, early: [12, 0.016, 0.085, 0.12], low: 1.15, high: 0.5, from: 100, to: 7000},
  plate: {rise: 0.0015, early: null, low: 0.7, high: 0.8, from: 180, to: 13000},
};
const LOWS = 350, HIGHS = 3500;      // the mids are between them
const TAIL = 1.15, LONGEST = 7;      // a room ends 69 dB below its beginning; seconds of noise kept at most

/** The same numbers from -1 to 1 each time, so that a room always sounds the same. */
function dice(seed) {
  return () => { seed = (seed + 0x6D2B79F5) | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 2147483648 - 1; };
}
/** A filter as a function of its samples (a headset on a call has fewer of them than some frequencies need): all below is cut, all above, or from there on it is `gain` decibels louder. */
function filter(rate, kind, frequency, q = Math.SQRT1_2, gain = 0) {
  const w = 2 * Math.PI * Math.min(frequency / rate, 0.45), c = Math.cos(w), s = Math.sin(w) / (2 * q), A = 10 ** (gain / 40), r = 2 * Math.sqrt(A) * s;
  const [b0, b1, b2, a0, a1, a2] = kind === "shelf" ? [A * (A + 1 + (A - 1) * c + r), -2 * A * (A - 1 + (A + 1) * c), A * (A + 1 + (A - 1) * c - r), A + 1 - (A - 1) * c + r, 2 * (A - 1 - (A + 1) * c), A + 1 - (A - 1) * c - r]
    : kind === "above" ? [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + s, -2 * c, 1 - s] : [(1 + c) / 2, -1 - c, (1 + c) / 2, 1 + s, -2 * c, 1 - s];
  const n0 = b0 / a0, n1 = b1 / a0, n2 = b2 / a0, d1 = a1 / a0, d2 = a2 / a0;
  let p = 0, t = 0;
  return (x) => { const y = n0 * x + p; p = n1 * x - d1 * y + t; t = n2 * x - d2 * y; return y; };
}
const both = (...filters) => (x) => { for (const one of filters) x = one(x); return x; };
/** Cut twice as steeply: the two parts of a noise have as much power as all of it. */
const steep = (rate, kind, frequency) => both(filter(rate, kind, frequency, 0.5412), filter(rate, kind, frequency, 1.3066));

/** What the ear makes of a sound (the K curve of BS.1770) when music goes through it, which has less the higher it is. */
function heard(rate) {
  const ear = both(filter(rate, "shelf", 1681.97, 0.7072, 4), filter(rate, "below", 38.13, 0.5003)), dull = 1 - Math.exp(-2 * Math.PI * 1200 / rate);
  let p0 = 0, p1 = 0, p2 = 0, soft = 0;
  return (x) => {
    p0 = 0.99765 * p0 + x * 0.099046; p1 = 0.963 * p1 + x * 0.2965164; p2 = 0.57 * p2 + x * 1.0526913;
    const pink = p0 + p1 + p2 + x * 0.1848;
    soft += dull * (pink - soft);
    return ear(soft + 0.35 * (pink - soft));
  };
}
function power(data, rate, count = data.length, rest = 0) {
  const ear = heard(rate);
  let sum = 0;
  for (let i = 0; i < count + rest; i++) sum += ear(i < count ? data[i] : 0) ** 2;
  return sum;
}

/** The noise of a room before it dies away: lows, mids and highs of both sides. It is made once, as far as it is needed. */
class Noise {
  constructor({from, to}, rate) {
    this.rate = rate; this.made = 0;
    const colour = () => both(filter(rate, "below", from), filter(rate, "above", to));
    this.sides = [1, 2].map((side) => [both(steep(rate, "above", LOWS), colour()), both(steep(rate, "below", LOWS), steep(rate, "above", HIGHS), colour()), both(steep(rate, "below", HIGHS), colour())]
      .map((shape, i) => ({shape, next: dice(side * 10 + i), data: new Float32Array(LONGEST * rate)})));
    this.reach(rate);
    /** How loud a sample of each is, on average. */
    this.loud = [0, 1, 2].map((i) => (power(this.sides[0][i].data, rate, rate) + power(this.sides[1][i].data, rate, rate)) / (2 * rate));
  }
  reach(length) {
    for (const {shape, next, data} of this.sides.flat()) for (let i = this.made; i < length; i++) data[i] = shape(next());
    this.made = Math.max(this.made, length);
  }
}
const noises = new Map();
let last = {};      // the sound and its picture ask for the same room

/** What a click sounds like in a room in which the mids take `decay` seconds to fall by 60 dB. */
export function impulse(kind, decay, rate) {
  const wanted = `${kind} ${decay} ${rate}`;
  if (last.wanted !== wanted) last = {wanted, sides: made(kind, decay, rate)};
  return last.sides;
}
function made(kind, decay, rate) {
  const {rise, early, low, high, from, to} = ROOMS[kind], length = Math.min(LONGEST * rate, Math.ceil((decay * TAIL + rise) * rate)), end = Math.round(length * 0.9), key = `${kind} ${rate}`;
  if (!noises.has(key)) noises.set(key, new Noise(ROOMS[kind], rate));
  const noise = noises.get(key), fall = [low, 1, high].map((times) => Math.exp(-6.9078 / (decay * times * rate))), grow = Math.exp(-2.5 / (rise * rate));
  noise.reach(length);
  const [fl, fm, fh] = fall;
  let loud = 0;
  const sides = noise.sides.map(([lows, mids, highs], side) => {
    const data = new Float32Array(length), {loud: [pl, pm, ph]} = noise;
    let l = 1, m = 1, h = 1, missing = 1;
    for (let i = 0; i < length; i++) {
      let here = 1 - missing;
      if (i > end) here *= 0.5 + 0.5 * Math.cos(Math.PI * (i - end) / (length - end));
      data[i] = here * (l * lows.data[i] + m * mids.data[i] + h * highs.data[i]);
      loud += here * here * (l * l * pl + m * m * pm + h * h * ph);
      l *= fl; m *= fm; h *= fh; missing *= grow;
    }
    if (early) {
      // Each wall gives back a short rustle and not a click: many clicks would sound like a comb.
      const [count, first, last, gain] = early, next = dice(50 + side), wide = Math.round(0.0022 * rate), walls = new Float32Array(Math.ceil((last + 0.05) * rate)), colour = both(filter(rate, "below", from), filter(rate, "above", to));
      for (let n = 0; n < count; n++) {
        const t = first * (last / first) ** ((n + 0.5 + 0.45 * next()) / count), at = Math.round(t * rate);
        for (let k = 0; k < wide; k++) walls[at + k] += gain * (first / t) ** 0.6 * next() * Math.exp(-5 * k / wide);
      }
      // A short room has them as loud beside its noise as a long one.
      const part = Math.sqrt(decay * rate);
      for (let i = 0; i < walls.length; i++) walls[i] = part * colour(walls[i]) * 0.1;
      for (let i = 0; i < Math.min(length, walls.length); i++) data[i] += walls[i];
      loud += power(walls, rate, walls.length, rate / 4);
    }
    return data;
  });
  const gain = Math.sqrt(2 * power([1], rate, 1, rate / 2) / loud);
  for (const data of sides) for (let i = 0; i < length; i++) data[i] *= gain;
  return sides;
}
