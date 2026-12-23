// What a music video needs to know about a recording, measured once before the first frame:
// loudness by band, tempo, sections, and a melody to write on the staff. Pure functions of
// the samples, so the same song always gives the same film. Runs in visuals-worker.js.

const FRAME = 2048, BANDS = 64;
const LOWEST = 35, HIGHEST = 15000;   // Hz covered by the bands
const MIDDLE_C = 60, PITCHES = 25;    // the melody is looked for from C4 to C6
const STEP = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];   // staff step of each semitone, sharps on the lower note

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const hann = (size) => Float32Array.from({length: size}, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / size));

/** An in-place FFT of one fixed power-of-two size. */
export function transform(size) {
  const cos = new Float64Array(size / 2), sin = new Float64Array(size / 2);
  for (let i = 0; i < size / 2; i++) {
    cos[i] = Math.cos(2 * Math.PI * i / size);
    sin[i] = -Math.sin(2 * Math.PI * i / size);
  }
  return (re, im) => {
    for (let i = 1, j = 0; i < size; i++) {
      let bit = size >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        [re[i], re[j]] = [re[j], re[i]];
        [im[i], im[j]] = [im[j], im[i]];
      }
    }
    for (let span = 2; span <= size; span <<= 1) {
      const half = span >> 1, stride = size / span;
      for (let start = 0; start < size; start += span) {
        for (let k = 0; k < half; k++) {
          const a = start + k, b = a + half, c = cos[k * stride], s = sin[k * stride];
          const x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
          re[b] = re[a] - x; im[b] = im[a] - y;
          re[a] += x; im[a] += y;
        }
      }
    }
  };
}

/** A fast rise and a slow fall, then a Gaussian: movement that follows the music without shaking. */
function calm(line, fall, width) {
  const count = line.length;
  let held = 0;
  for (let i = 0; i < count; i++) line[i] = held = Math.max(line[i], held * fall + line[i] * (1 - fall));
  const kernel = Array.from({length: width * 4 + 1}, (_, i) => Math.exp(-0.5 * ((i - width * 2) / width) ** 2));
  const total = kernel.reduce((sum, value) => sum + value);
  const before = line.slice();
  for (let i = 0; i < count; i++) {
    let sum = 0;
    for (let k = 0; k < kernel.length; k++) sum += kernel[k] * before[clamp(i + k - width * 2, 0, count - 1)];
    line[i] = sum / total;
  }
}

/** The loudness of every band over the song, as measured and smoothed, and the onsets. */
function measureBands(left, right, rate, frames, perSecond) {
  const fft = transform(FRAME), window = hann(FRAME);
  const edges = Array.from({length: BANDS + 1}, (_, i) => LOWEST * (HIGHEST / LOWEST) ** (i / BANDS) * FRAME / rate);
  const re = new Float32Array(FRAME), im = new Float32Array(FRAME);
  const levels = new Float32Array(frames * BANDS), peak = new Float32Array(BANDS).fill(1e-6);
  for (let f = 0; f < frames; f++) {
    const start = Math.round(f / perSecond * rate) - FRAME / 2;
    for (let i = 0; i < FRAME; i++) {
      re[i] = ((left[start + i] || 0) + (right[start + i] || 0)) * 0.5 * window[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let b = 0; b < BANDS; b++) {
      const low = Math.floor(edges[b]), high = Math.max(low + 1, Math.ceil(edges[b + 1]));
      let top = 0;
      for (let i = low; i < high; i++) top = Math.max(top, Math.hypot(re[i], im[i]));
      const level = levels[f * BANDS + b] = Math.log1p(top * 1.5);
      peak[b] = Math.max(peak[b], level);
    }
  }
  const loudest = Math.max(...peak);
  const scaled = (f, b) => levels[f * BANDS + b] / (peak[b] * 0.6 + loudest * 0.4);
  const mean = (from, to) => Float32Array.from({length: frames}, (_, f) => {
    let sum = 0;
    for (let b = from; b < to; b++) sum += scaled(f, b);
    return sum / (to - from);
  });
  const bass = mean(0, 16), mid = mean(18, 42), high = mean(44, BANDS);
  const level = bass.map((value, f) => (value + mid[f] + high[f]) / 3);
  const flux = new Float32Array(frames);
  const raw = new Uint8Array(frames * BANDS), smooth = new Uint8Array(frames * BANDS);
  for (let b = 0; b < BANDS; b++) {
    const line = new Float32Array(frames);
    for (let f = 0; f < frames; f++) {
      raw[b * frames + f] = line[f] = Math.min(255, 255 * scaled(f, b));
      if (f) flux[f] += Math.max(0, levels[f * BANDS + b] - levels[(f - 1) * BANDS + b]) * (b < 20 ? 1.6 : 1);
    }
    calm(line, 0.93, 3);
    smooth.set(line, b * frames);
  }
  calm(bass, 0.955, 4); calm(mid, 0.965, 6); calm(high, 0.95, 4); calm(level, 0.98, 14);
  return {levels, raw, smooth, bass, mid, high, level, flux};
}

/**
 * Seconds per beat and the time of the first one. `bpm` is a tempo the song was written with:
 * it breaks a tie between readings of the rhythm and never overrules a clear one.
 */
export function findBeat(flux, perSecond, bpm = 0) {
  const frames = flux.length, reach = Math.round(perSecond * 0.4);
  // Onsets against their surroundings, so that a loud chorus does not outvote a quiet verse.
  const onset = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0, count = 0;
    for (let k = Math.max(0, f - reach); k <= Math.min(frames - 1, f + reach); k++) { sum += Math.sqrt(flux[k]); count++; }
    onset[f] = Math.max(0, Math.sqrt(flux[f]) - sum / count);
  }
  for (let f = frames - 2; f > 0; f--) onset[f] = (onset[f - 1] + 2 * onset[f] + onset[f + 1]) / 4;
  const repeats = (lag) => {
    const whole = Math.floor(lag), part = lag - whole;
    let sum = 0;
    for (let f = whole + 1; f < frames; f++) sum += onset[f] * (onset[f - whole] * (1 - part) + onset[f - whole - 1] * part);
    return sum / Math.max(1, frames - whole);
  };
  const written = [0.25, 0.5, 1, 2, 4].map((n) => bpm ? 60 / bpm * n * perSecond : 0);
  let best = 0, beat = perSecond * 0.5;
  for (let lag = Math.round(perSecond * 0.32); lag <= Math.round(perSecond * 0.95); lag += 0.2) {
    let score = 0.6 * repeats(lag) + 0.4 * repeats(lag * 2) + repeats(lag * 4) + repeats(lag * 8);
    score *= Math.exp(-0.5 * (Math.log2(lag / perSecond / 0.5) / 1.1) ** 2);
    if (written.some((value) => Math.abs(lag / value - 1) < 0.02)) score *= 1.4;
    if (score > best) { best = score; beat = lag; }
  }
  const at = (x) => { const i = Math.floor(x); return i < frames - 1 ? onset[i] + (onset[i + 1] - onset[i]) * (x - i) : 0; };
  const comb = (lag, first) => {
    let sum = 0;
    for (let x = first; x < frames - 1; x += lag) sum += at(x) + 0.3 * at(x + lag / 2);
    return sum;
  };
  let first = 0;
  best = 0;
  // A coarse search over every phase, then a fine one around its answer.
  for (const [range, step, shift, around] of [[0.6, 0.02, 1, null], [0.03, 0.004, 0.25, 2]]) {
    const beatWas = beat, firstWas = first;
    for (let lag = beatWas - range; lag <= beatWas + range; lag += step) {
      const from = around ? Math.max(0, firstWas - around) : 0, to = around ? firstWas + around : lag;
      for (let phase = from; phase < to; phase += shift) {
        const score = comb(lag, phase);
        if (score > best) { best = score; beat = lag; first = phase; }
      }
    }
  }
  return {beat: beat / perSecond, phase: (first / perSecond) % (beat / perSecond)};
}

const DRIFT_STEP = 2;   // seconds between two readings of how far the beat has moved

/** How far the beat has moved from an even count at `time`, in seconds. */
export function driftAt({drift}, time) {
  if (!drift?.length) return 0;
  const at = clamp(time / DRIFT_STEP, 0, drift.length - 1), low = Math.floor(at), high = Math.min(drift.length - 1, low + 1);
  return drift[low] + (drift[high] - drift[low]) * (at - low);
}

/**
 * A model does not play to a click: over minutes the beat moves away from an even count. The
 * smoothest line through the best offset of each stretch of the song, one reading every DRIFT_STEP.
 */
export function followBeat(strength, perSecond, duration, beat, phase) {
  const count = Math.max(1, Math.ceil(duration / DRIFT_STEP) + 1), step = 0.01, reach = Math.round(beat / step), wide = 2 * reach + 1;
  const score = (time, offset) => {
    let sum = 0;
    for (let k = Math.max(0, Math.ceil((time - 8 - phase) / beat)); phase + k * beat < time + 8; k++) {
      const at = Math.round((phase + k * beat + offset) * perSecond), near = 1 - Math.abs(phase + k * beat - time) / 9;
      sum += near * Math.max(strength[at] || 0, 0.8 * (strength[at - 1] || 0), 0.8 * (strength[at + 1] || 0));
    }
    return sum;
  };
  const back = [];
  let sums = Float64Array.from({length: wide}, (_, i) => -Math.abs(i - reach) * step * 4);
  for (let n = 0; n < count; n++) {
    const next = new Float64Array(wide), from = new Int16Array(wide);
    for (let i = 0; i < wide; i++) {
      let best = -Infinity;
      for (let j = Math.max(0, i - 2); j <= Math.min(wide - 1, i + 2); j++) {
        const value = sums[j] - Math.abs(i - j) * 0.25;
        if (value > best) { best = value; from[i] = j; }
      }
      next[i] = best + score(n * DRIFT_STEP, (i - reach) * step);
    }
    sums = next;
    back.push(from);
  }
  let at = sums.indexOf(Math.max(...sums));
  const drift = new Float32Array(count);
  for (let n = count - 1; n >= 0; n--) { drift[n] = (at - reach) * step; at = back[n][at]; }
  return drift.map((_, n) => { let sum = 0, all = 0; for (let k = -2; k <= 2; k++) if (n + k >= 0 && n + k < count) { sum += drift[n + k]; all++; } return sum / all; });
}

/** Every beat of the song, in seconds. */
export function beatTimes(song) {
  const out = [];
  for (let k = 0; k < 20000; k++) {
    const even = song.phase + k * song.beat, time = even + driftAt(song, even);
    if (time >= song.duration) break;
    if (time >= 0) out.push(time);
  }
  return out;
}

export const LANES = 6;

/**
 * The notes of the rhythm game: one for every hit that can be heard, at the time it is heard. A
 * hit goes to a lane by its sound, low to high, and a sung note by its pitch, so the same drum
 * always falls in the same lane. A long sung note is held.
 */
export function gameNotes({strength, perSecond, raw, bands, frames, duration, beat, notes}) {
  const heard = [], reach = Math.round(perSecond * 1.5);
  for (let f = 2; f < frames - 2; f++) {
    const value = strength[f];
    if (value < 0.16 || value < strength[f - 1] || value <= strength[f + 1]) continue;
    let sum = 0, count = 0;
    for (let k = Math.max(0, f - reach); k <= Math.min(frames - 1, f + reach); k++) { sum += strength[k]; count++; }
    if (value < sum / count * 1.7) continue;
    // Between two readings the top of a parabola is closer than either.
    const a = strength[f - 1], b = strength[f + 1], bend = a - 2 * value + b, part = bend ? clamp((a - b) / (2 * bend), -0.5, 0.5) : 0;
    let low = 0, all = 0;
    for (let band = 0; band < bands; band++) {
      const rise = Math.max(0, raw[band * frames + Math.min(frames - 1, f + 2)] - raw[band * frames + f - 2]);
      low += rise * band; all += rise;
    }
    const time = (f + part) / perSecond;
    if (time > 0.3 && time < duration - 0.3) heard.push({time, strength: value, sound: all ? low / all : 0, hold: 0});
  }
  const singer = notes?.length ? Math.min(...notes.map((note) => note.track || 0)) : 0;
  for (const note of notes || []) {
    if ((note.track || 0) !== singer) continue;
    const hit = heard.find(({time}) => Math.abs(time - note.time) < 0.06);
    if (!hit) continue;
    hit.pitch = note.pitch;
    if (note.length > beat * 0.9) hit.hold = Math.min(1.1, note.length * 0.9);
  }
  // The strongest first, so that a passage too dense to play loses its weakest hits.
  const gap = Math.max(0.115, Math.min(0.2, beat * 0.24)), kept = [];
  const taken = new Set(), slot = (time) => Math.floor(time / gap);
  for (const hit of [...heard].sort((x, y) => y.strength - x.strength)) {
    const at = slot(hit.time);
    if ([-1, 0, 1].some((k) => taken.has(at + k) && kept.some((other) => Math.abs(other.time - hit.time) < gap))) continue;
    taken.add(at); kept.push(hit);
  }
  kept.sort((x, y) => x.time - y.time);
  for (const key of ["sound", "pitch"]) {
    const group = kept.filter((hit) => (hit.pitch === undefined) === (key === "sound")), order = group.map((hit) => hit[key]).sort((x, y) => x - y);
    for (const hit of group) hit.lane = Math.min(LANES - 1, Math.floor(order.indexOf(hit[key]) / order.length * LANES));
  }
  kept.forEach((hit, i) => {
    // Nothing falls on a lane that is still held.
    for (let k = i - 1; k >= 0 && kept[k].time > hit.time - 1.2; k--) if (kept[k].hold && kept[k].lane === hit.lane && kept[k].time + kept[k].hold > hit.time - 0.05) hit.lane = (hit.lane + 3) % LANES;
  });
  return kept.map(({time, lane, hold, strength}) => ({time, lane, hold, strength}));
}

/** The game's notes by when they fall: one place for every tenth of a second, as time, lane + 1, hold and strength. */
export function gameTable(notes, duration, widest = 8192) {
  const count = clamp(Math.ceil(duration * 10), 1, widest), out = new Float32Array(count * 4);
  for (const {time, lane, hold, strength} of notes) {
    const at = Math.min(count - 1, Math.floor(time / duration * count)) * 4;
    if (!out[at + 1] || strength > out[at + 3]) out.set([time, lane + 1, hold, strength], at);
  }
  return out;
}

/** Where the music changes most between the bars before and after. The first section starts at 0. */
function findSections(levels, perSecond, duration, beat, phase) {
  const frames = levels.length / BANDS, bar = beat * 4;
  const index = (time) => clamp(Math.round(time * perSecond), 0, frames - 1);
  const mean = (from, to, band) => {
    let sum = 0, count = 0;
    for (let f = index(from); f < index(to); f += 3) { sum += levels[f * BANDS + band]; count++; }
    return sum / (count || 1);
  };
  const changes = [];
  for (let time = phase + bar * 2; time < duration - Math.max(bar * 2, 11); time += beat) {
    let change = 0;
    for (let b = 0; b < BANDS; b += 2) change += (mean(time, time + bar * 1.5, b) - mean(time - bar * 1.5, time, b)) ** 2;
    changes.push([time, change]);
  }
  changes.sort((a, b) => b[1] - a[1]);
  const apart = Math.max(5, bar * 2), wanted = Math.max(4, Math.round(duration / 17)), sections = [0];
  for (const [time] of changes) {
    if (sections.length >= wanted) break;
    if (time > apart * 0.7 && sections.every((other) => Math.abs(other - time) > apart)) sections.push(time);
  }
  return sections.sort((a, b) => a - b);
}

/** A MIDI pitch as the staff step the shaders draw: 10 is the lowest line; 0 means no note. */
export function staffStep(pitch) {
  let shown = Math.round(pitch);
  while (shown < MIDDLE_C) shown += 12;
  while (shown > MIDDLE_C + PITCHES - 1) shown -= 12;
  return 8 + 7 * (Math.floor(shown / 12) - 5) + STEP[shown % 12];
}

/** The leading voice on every half beat, from the recording alone. */
function findMelody(left, right, rate, {beat, phase, drift, strength, perSecond, count}) {
  const size = 8192, fft = transform(size), window = hann(size), half = beat / 2;
  const heard = [];
  let loudest = 0;
  for (let k = 0; k < count; k++) {
    const re = new Float32Array(size), im = new Float32Array(size), start = Math.round((phase + k * half + driftAt({drift}, phase + k * half) + 0.02) * rate);
    for (let i = 0; i < size; i++) re[i] = ((left[start + i] || 0) + (right[start + i] || 0)) * window[i];
    fft(re, im);
    const magnitude = (hertz) => {
      const center = hertz * size / rate;
      let top = 0;
      for (let i = Math.floor(center - 0.6); i <= Math.ceil(center + 0.6); i++) top = Math.max(top, Math.hypot(re[i], im[i]));
      return Math.sqrt(top);
    };
    // A sung note has overtones above it and little an octave below.
    const pitches = Float32Array.from({length: PITCHES}, (_, i) => {
      const hertz = 440 * 2 ** ((MIDDLE_C + i - 69) / 12);
      return magnitude(hertz) * (1 + 0.012 * i) + 0.45 * magnitude(2 * hertz) + 0.25 * magnitude(3 * hertz) - 0.35 * magnitude(hertz / 2);
    });
    const top = Math.max(0, ...pitches);
    heard.push({pitches, top});
    loudest = Math.max(loudest, top);
  }
  // The smoothest line through the strong pitches: a leap has to be worth it.
  const from = [];
  let scores = new Float32Array(PITCHES);
  heard.forEach(({pitches}, k) => {
    const next = new Float32Array(PITCHES), back = new Uint8Array(PITCHES);
    for (let i = 0; i < PITCHES; i++) {
      let best = -Infinity;
      for (let j = 0; j < PITCHES; j++) {
        const score = scores[j] - (k ? Math.min(9, Math.abs(i - j)) * 0.018 * loudest : 0);
        if (score > best) { best = score; back[i] = j; }
      }
      next[i] = best + pitches[i];
    }
    scores = next;
    from.push(back);
  });
  let at = scores.indexOf(Math.max(...scores));
  const line = [];
  for (let k = count - 1; k >= 0; k--) { line[k] = at + MIDDLE_C; at = from[k][at]; }
  const melody = new Uint8Array(count);
  let last = 0, held = 0;
  heard.forEach(({top}, k) => {
    if (top < loudest * 0.3) { last = 0; return; }
    const time = phase + k * half + driftAt({drift}, phase + k * half);
    const near = strength.subarray(Math.max(0, Math.round((time - 0.05) * perSecond)), Math.round((time + 0.09) * perSecond));
    const hit = near.reduce((a, b) => Math.max(a, b), 0);
    if (line[k] !== last ? hit > 0.1 || held > 1 : hit > 0.45 && held > 0) {
      melody[k] = staffStep(line[k]);
      last = line[k]; held = 0;
    } else held++;
  });
  return melody;
}

const LOW_NOTE = 40, NOTES = 52, NOTE_RATE = 50;   // the pitches a score is compared on, and how often

/** How strongly each pitch sounds at each moment, against that pitch's own average. */
function hearPitches(left, right, rate) {
  const size = 4096, hop = rate / NOTE_RATE, frames = Math.floor(left.length / hop), fft = transform(size), window = hann(size);
  const heard = new Float32Array(frames * NOTES), re = new Float32Array(size), im = new Float32Array(size);
  for (let f = 0; f < frames; f++) {
    const start = Math.round(f * hop - size / 2);
    for (let i = 0; i < size; i++) { re[i] = ((left[start + i] || 0) + (right[start + i] || 0)) * window[i]; im[i] = 0; }
    fft(re, im);
    let sum = 0;
    for (let p = 0; p < NOTES; p++) {
      const bin = 440 * 2 ** ((LOW_NOTE + p - 69) / 12) * size / rate, at = (n) => { const k = Math.round(bin * n); return Math.log1p(Math.hypot(re[k], im[k])); };
      sum += heard[f * NOTES + p] = at(1) + 0.5 * at(2);
    }
    for (let p = 0; p < NOTES; p++) heard[f * NOTES + p] -= sum / NOTES;
  }
  for (let p = 0; p < NOTES; p++) {
    let mean = 0, spread = 0;
    for (let f = 0; f < frames; f++) mean += heard[f * NOTES + p] / frames;
    for (let f = 0; f < frames; f++) spread += (heard[f * NOTES + p] - mean) ** 2 / frames;
    for (let f = 0; f < frames; f++) heard[f * NOTES + p] = (heard[f * NOTES + p] - mean) / (Math.sqrt(spread) + 0.05);
  }
  return {heard, frames};
}

/**
 * Put the notes of a written score where the recording sings them. A model starts its score up
 * to some seconds away from the audio and may drift from it, so the written times alone are
 * wrong. Returns the notes at their heard times, with
 * the shift and drift that were found, or null when the recording does not follow them.
 */
export function alignNotes(notes, left, right, rate) {
  const used = notes.filter(({pitch}) => pitch >= LOW_NOTE && pitch < LOW_NOTE + NOTES);
  if (used.length < 12) return null;
  const {heard, frames} = hearPitches(left, right, rate);
  // How much louder the note's pitch is while it is held than just before it.
  const fit = (list, lag) => {
    let sum = 0;
    for (const {time, length, pitch} of list) {
      const start = Math.round((time + lag) * NOTE_RATE), end = Math.min(start + 25, Math.max(start + 3, Math.round((time + length + lag) * NOTE_RATE)));
      const at = (f) => f >= 0 && f < frames ? heard[f * NOTES + pitch - LOW_NOTE] : 0;
      let held = 0, before = 0;
      for (let f = start + 1; f < end; f++) held += at(f);
      for (let f = start - 6; f < start - 1; f++) before += at(f);
      sum += held / (end - start - 1) - before / 10;
    }
    return sum / list.length;
  };
  const best = (list, from, to) => {
    let top = -Infinity, lag = 0;
    for (let k = Math.round(from * 50); k <= Math.round(to * 50); k++) { const score = fit(list, k / 50); if (score > top) { top = score; lag = k / 50; } }
    return {top, lag};
  };
  const {top, lag} = best(used, -4, 4);
  const other = Math.max(best(used, -4, lag - 0.3).top, best(used, lag + 0.3, 4).top);
  if (top < 0.5 || top < other * 1.6) return null;
  // The same again for each stretch of the song, then the straight line through the answers.
  const points = [];
  for (let from = 0, end = used.at(-1).time; from < end; from += 20) {
    const part = used.filter(({time}) => time >= from && time < from + 20);
    if (part.length < 8) continue;
    const near = best(part, lag - 0.4, lag + 0.4);
    if (near.top > top * 0.5) points.push([from + 10, near.lag]);
  }
  let slope = 0, middle = 0, level = lag;
  if (points.length > 2) {
    middle = points.reduce((sum, [x]) => sum + x, 0) / points.length;
    level = points.reduce((sum, [, y]) => sum + y, 0) / points.length;
    slope = points.reduce((sum, [x, y]) => sum + (x - middle) * (y - level), 0) / points.reduce((sum, [x]) => sum + (x - middle) ** 2, 0);
  }
  const heardAt = (time) => time + level + slope * (time - middle);
  return {notes: notes.map((note) => ({...note, time: heardAt(note.time)})), shift: level - slope * middle, slope};
}

/**
 * The melody of aligned notes on the half-beat grid: the highest note that starts in each half
 * beat, from the first voice that has one there, which is the singer's.
 */
export function writtenMelody(notes, count, {beat, phase, drift}) {
  const melody = new Uint8Array(count), chosen = [];
  for (const note of notes) {
    const k = Math.round((note.time - driftAt({drift}, note.time) - phase) / (beat / 2)), voice = note.track || 0, other = chosen[k];
    if (k < 0 || k >= count || (other && (other.voice < voice || (other.voice === voice && other.pitch >= note.pitch)))) continue;
    chosen[k] = {voice, pitch: note.pitch};
    melody[k] = staffStep(note.pitch);
  }
  return melody;
}

/** The outline of the recording in `count` columns, the loudest at 1. */
export function outline(samples, count) {
  const columns = Float32Array.from({length: count}, (_, i) => {
    let top = 0;
    for (let j = Math.floor(i / count * samples.length), end = Math.floor((i + 1) / count * samples.length); j < end; j += 3) {
      top = Math.max(top, Math.abs(samples[j]));
    }
    return top;
  });
  const loudest = Math.max(1e-6, ...columns);
  return columns.map((value) => value / loudest);
}

/** Everything a film reads. `width` is the widest texture the graphics card takes. */
export function analyse([left, right = left], rate, {width = 8192, bpm = 0, notes = []} = {}) {
  const duration = left.length / rate;
  const frames = Math.max(8, Math.min(8192, width, Math.ceil(duration * 50))), perSecond = frames / duration;
  const {levels, raw, smooth, bass, mid, high, level, flux} = measureBands(left, right, rate, frames, perSecond);
  const {beat, phase} = findBeat(flux, perSecond, bpm);
  const loud = Float32Array.from(flux).sort()[Math.floor(frames * 0.98)] || 1;
  const strength = flux.map((value) => Math.min(1, value / loud));
  const drift = followBeat(strength, perSecond, duration, beat, phase);
  const count = clamp(Math.floor((duration - phase) / (beat / 2)), 1, Math.min(4096, width));
  const aligned = notes.length ? alignNotes(notes, left, right, rate) : null;
  const melody = aligned && writtenMelody(aligned.notes, count, {beat, phase, drift});
  const song = {
    duration, frames, perSecond, bands: BANDS, raw, smooth, bass, mid, high, level, strength, beat, phase, drift,
    sections: findSections(levels, perSecond, duration, beat, phase),
    melody: melody || findMelody(left, right, rate, {beat, phase, drift, strength, perSecond, count}),
    notes: aligned?.notes || null, shift: aligned?.shift || 0, slope: aligned?.slope || 0,
    wave: outline(left, Math.min(4096, width)),
  };
  song.game = gameTable(gameNotes(song), duration, width);
  return song;
}
