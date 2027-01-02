// What everything the page plays goes through before the volume: an equalizer, a compressor and a reverb.
// Here are their settings and the parts of Web Audio; tone-panel.js keeps the one setting of the page and
// effects-panel.js shows it. Without a setting the sound passes as it is, sample by sample.
import {BANDS} from "/tone.js";
import {impulse} from "/rooms.js";

const [LOW, MID, HIGH] = BANDS;      // where the tones of the editor lie
const band = (f, q = 0.71) => ({on: true, f, g: 0, q});
/**
 * A setting, and the one everything begins with. The bands are a cut of the lows, a shelf, three bells and a shelf:
 * hertz, decibels and Q. `slope` is how steep the cut is, in steps of 12 dB for each octave. The compressor has
 * decibels and milliseconds; the reverb seconds, milliseconds and the part of it that is heard.
 */
export const PLAIN = {
  on: true,
  eq: {on: true, bands: [{...band(30), on: false, slope: 1}, band(LOW.frequency), band(500, 1), band(MID.frequency, MID.Q), band(3500, 1), band(HIGH.frequency)]},
  comp: {on: false, threshold: -18, ratio: 2.5, attack: 10, release: 180, makeup: 4},
  reverb: {on: false, kind: "hall", decay: 1.8, pre: 20, mix: 0.2},
};
export const SHAPES = ["highpass", "lowshelf", "peaking", "peaking", "peaking", "highshelf"];
export const CUT = 0;
export const RANGES = {
  f: [20, 20000], g: [-12, 12], q: [0.1, 10], slope: [1, 4],
  threshold: [-48, 0], ratio: [1, 20], attack: [0.1, 200], release: [10, 2000], makeup: [0, 24],
  decay: [0.2, 6], pre: [0, 200], mix: [0, 1],
};
export const KINDS = ["room", "hall", "plate"];
export const within = (value, [min, max]) => Math.min(max, Math.max(min, value));
/** Whether a setting changes the sound at all. */
export const sounds = (one) => one.on && (one.slope > 0 || one.g !== 0);
export const isPlain = ({on, eq, comp, reverb}) => !on || !(eq.on && eq.bands.some(sounds)) && !comp.on && !(reverb.on && reverb.mix > 0);

/** A setting out of what was kept, whatever that is: what is missing or wrong is as in `base`. */
export function setting(kept, base = PLAIN) {
  const read = (from, usual) => Object.fromEntries(Object.entries(usual).map(([name, value]) => {
    const given = from?.[name];
    if (typeof value === "boolean") return [name, typeof given === "boolean" ? given : value];
    if (name === "kind") return [name, KINDS.includes(given) ? given : value];
    const number = given === null || given === undefined || given === "" ? NaN : Number(given);
    return [name, Number.isFinite(number) ? within(name === "slope" ? Math.round(number) : number, RANGES[name]) : value];
  }));
  return {
    on: kept?.on !== false,
    eq: {on: kept?.eq?.on !== false, bands: base.eq.bands.map((usual, i) => read(kept?.eq?.bands?.[i], usual))},
    comp: read(kept?.comp, base.comp), reverb: read(kept?.reverb, base.reverb),
  };
}

/**
 * Settings to begin with: what of each band, by its number, and of the other two parts is not as in PLAIN.
 * They are about as loud as the song itself, so that one hears what they do and not how loud they are.
 */
export const PRESETS = {
  flat: {},
  warm: {eq: {1: {g: 2.5}, 4: {g: -1.5, q: 0.7}, 5: {f: 8000, g: -3}}},
  bright: {eq: {2: {f: 350, g: -1.5, q: 0.8}, 4: {g: 1.5, q: 0.7}, 5: {f: 8000, g: 4}}},
  bass: {eq: {1: {f: 90, g: 5.5}, 2: {f: 300, g: -2, q: 0.9}}},
  vocal: {eq: {1: {f: 150, g: -3}, 2: {f: 400, g: -1.5}, 3: {f: 2400, g: 3, q: 0.8}, 4: {f: 4500, g: 1.5}}, comp: {threshold: -20, ratio: 2, attack: 15, release: 150, makeup: 6}},
  night: {eq: {1: {f: 120, g: -4}, 3: {f: 2400, g: 1}, 5: {g: -2}}, comp: {threshold: -32, ratio: 3, attack: 5, release: 300, makeup: 15.5}},
  small: {eq: {0: {on: true, f: 80, slope: 2}, 2: {f: 220, g: 3, q: 0.9}, 4: {f: 3000, g: 1.5}}, comp: {threshold: -18, ratio: 3, attack: 5, release: 120, makeup: 6.5}},
  live: {eq: {5: {g: -1}}, reverb: {kind: "hall", decay: 2.2, pre: 30, mix: 0.25}},
};
export function presetOf(id) {
  const {eq = {}, comp, reverb} = PRESETS[id];
  return {on: true, eq: {on: true, bands: PLAIN.eq.bands.map((usual, i) => ({...usual, ...eq[i]}))}, comp: {...PLAIN.comp, ...comp, on: Boolean(comp)}, reverb: {...PLAIN.reverb, ...reverb, on: Boolean(reverb)}};
}
/** The preset a setting is, if it is one. What is not heard does not count. */
export function presetName({eq, comp, reverb}) {
  const heard = (one) => JSON.stringify([one.eq.on ? one.eq.bands.filter(sounds) : [], one.comp.on && one.comp, one.reverb.on && one.reverb.mix > 0 && one.reverb]), wanted = heard({eq, comp, reverb});
  return Object.keys(PRESETS).find((id) => heard(presetOf(id)) === wanted) ?? null;
}

// ---- One number for the compressor ----
// The machines of Radio have one fader for it, from 0 to 1: a lower threshold, a higher ratio, and louder again,
// as much as music was with the browser's compressor that was here before.
/** What a compressor takes from a sound at full scale, in decibels. */
const most = ({threshold, ratio}) => -threshold * (1 - 1 / ratio);
export function squeezed(amount) {
  const threshold = -30 * amount ** 1.3, ratio = 1 + 5 * amount;
  return {threshold, ratio, makeup: 0.6 * most({threshold, ratio}) + 2.6 * amount * amount};
}
/** The fader of a compressor that was set by its own numbers: where it takes as much. */
export function amountOf(comp) {
  let low = 0, high = 1;
  for (let i = 0; i < 24; i++) { const middle = (low + high) / 2; if (most(squeezed(middle)) < most(comp)) low = middle; else high = middle; }
  return Math.round(high * 1000) / 1000;
}

// ---- The equalizer ----
/** The filters for a cut of this slope (0 without one) and the five other bands, in the order of the sound. */
export const filters = (context, slope) => SHAPES.flatMap((type, i) => Array.from({length: i === CUT ? slope : 1}, () => new BiquadFilterNode(context, {type})));
/** Gives them their values; `slide(parameter, value)` does it. A band that is off is at 0 dB. */
export function setFilters(nodes, bands, slide) {
  const {slope, f, q} = bands[CUT], slopes = nodes.length - bands.length + 1;
  nodes.forEach((node, i) => {
    if (i < slopes) {
      // Steeper cuts are several filters that are flat together. The Q of the browser's is in decibels here.
      const flat = 1 / (2 * Math.cos(Math.PI * (2 * i + 1) / (4 * slope)));
      slide(node.frequency, f); slide(node.Q, 20 * Math.log10(i === slopes - 1 ? flat * q * Math.SQRT2 : flat));
      return;
    }
    const one = bands[i - slopes + 1];
    slide(node.frequency, one.f); slide(node.gain, one.on ? one.g : 0);
    if (node.type === "peaking") slide(node.Q, one.q);
  });
}

// ---- The compressor ----
/** The page's own compressor (compressor.js), or the browser's where a page has no thread for sound, which is so without HTTPS on another computer. */
function compressor(context, own) {
  if (own) {
    const node = new AudioWorkletNode(context, "ace-compressor", {channelCount: 2, channelCountMode: "explicit", outputChannelCount: [2]}), at = (name) => node.parameters.get(name);
    let told = 0, read = true;
    node.port.onmessage = ({data}) => { told = read ? data : Math.max(told, data); read = false; };
    return {
      nodes: [node], watch: (on) => { node.port.postMessage({told: on}); told = 0; }, end: () => node.port.postMessage({over: true}),
      get taken() { read = true; return told; },
      set({threshold, ratio, attack, release, makeup}, slide) {
        slide(at("threshold"), threshold); slide(at("ratio"), ratio); slide(at("attack"), attack / 1000); slide(at("release"), release / 1000); slide(at("makeup"), makeup);
      },
    };
  }
  const node = new DynamicsCompressorNode(context, {knee: 0}), level = new GainNode(context);
  return {
    nodes: [node, level], watch: () => {}, end: () => {}, get taken() { return -node.reduction; },
    set(comp, slide) {
      slide(node.threshold, comp.threshold); slide(node.ratio, comp.ratio); slide(node.attack, comp.attack / 1000); slide(node.release, Math.min(1, comp.release / 1000));
      // The browser makes everything louder by 0.6 of what it takes from full scale; that is taken back.
      slide(level.gain, 10 ** ((comp.makeup - 0.6 * most(comp)) / 20));
    },
  };
}

// ---- The reverb ----
const AGAIN = 150, RING = 900;       // milliseconds between two rooms while one is being changed, and how long one still sounds
class Reverb {
  constructor(context) {
    this.context = context;
    this.input = new GainNode(context); this.output = new GainNode(context);
    this.dry = new GainNode(context); this.wet = new GainNode(context, {gain: 0});
    this.input.connect(this.dry).connect(this.output); this.wet.connect(this.output);
  }
  /** `mix` is a part of both: all in all it stays as loud, because a room has nothing in common with its sound. */
  set({on, kind, decay, pre, mix}, slide) {
    const part = on ? mix * Math.PI / 2 : 0;
    slide(this.dry.gain, mix === 1 && on ? 0 : Math.cos(part)); slide(this.wet.gain, Math.sin(part));
    clearTimeout(this.rest);
    if (on) this.room({kind, decay, pre}); else if (this.now) this.rest = setTimeout(() => this.leave(), 400);      // it costs something while it is there
  }
  /** Another room. The sound goes into the new one from now on, and the one before rings out. */
  room(wanted) {
    this.wanted = wanted;
    if (this.timer || this.now && Object.keys(wanted).every((name) => wanted[name] === this.now.room[name])) return;
    const {context, input, wet} = this, rate = context.sampleRate, [left, right] = impulse(wanted.kind, wanted.decay, rate), buffer = new AudioBuffer({length: left.length, numberOfChannels: 2, sampleRate: rate});
    buffer.copyToChannel(left, 0); buffer.copyToChannel(right, 1);
    const enter = new GainNode(context, {gain: 0}), fade = new GainNode(context), line = [input, enter, new DelayNode(context, {maxDelayTime: 0.25, delayTime: Math.round(wanted.pre / 1000 * rate) / rate}), new ConvolverNode(context, {buffer, disableNormalization: true}), fade, wet];
    line.reduce((from, to) => from.connect(to));
    turn(context, enter.gain, 1);
    if (this.now) { this.leave(); this.timer = setTimeout(() => { this.timer = 0; if (this.now) this.room(this.wanted); }, AGAIN); }
    this.now = {room: wanted, enter, fade, drop: () => { input.disconnect(enter); line.slice(1, -1).forEach((node) => node.disconnect()); }};
  }
  leave() {
    const {context, now: {enter, fade, drop}} = this;
    this.now = null;
    turn(context, enter.gain, 0); fade.gain.setTargetAtTime(0, context.currentTime + SETTLE, RING / 6000);
    setTimeout(drop, RING);
  }
  end() { clearTimeout(this.timer); clearTimeout(this.rest); this.now?.drop(); this.now = null; }
}

// ---- All of it ----
const SETTLE = 0.02, FADE = 0.008, GONE = 250, CEILING = 0.92;
/** Goes over to 0 or 1 without a click, and is exactly there in the end. What is new has a moment before, in which its filters and the guard find their level. */
function turn({currentTime}, param, to) {
  const at = currentTime + SETTLE;
  param.cancelScheduledValues(currentTime);
  param.setTargetAtTime(to, at, FADE); param.setValueAtTime(to, at + 20 * FADE);
}
/** What a song gains must not overload the output: loud moments are held back, and what still goes over is bent, not cut. */
function guard(context) {
  const hold = new DynamicsCompressorNode(context, {threshold: -1.5, knee: 0, ratio: 20, attack: 0.001, release: 0.1});
  // As above, the browser makes this louder. The curve reaches to twice full scale.
  const level = new GainNode(context, {gain: 0.5 * 10 ** (-0.6 * 1.425 / 20)}), room = 1 - CEILING;
  const curve = Float32Array.from({length: 4097}, (_, i) => { const x = (i - 2048) / 1024, over = Math.abs(x) - CEILING; return over <= 0 ? x : Math.sign(x) * (CEILING + room * Math.tanh(over / room)); });
  return [hold, level, new WaveShaperNode(context, {curve})];
}

/**
 * The way of the sound in one context, from `input` to `output`. It goes straight through, or through the
 * equalizer and the compressor (`front`, made anew when other parts are used), the reverb and the guard.
 */
export class Effects {
  constructor(context) {
    this.context = context;
    this.input = new GainNode(context); this.output = new GainNode(context); this.straight = new GainNode(context);
    this.input.connect(this.straight).connect(this.output);
  }

  /** `settled`: parts that are at zero go, too. While one is being moved they stay, so that passing zero changes nothing else. */
  set(now, settled = false) {
    this.now = now;
    clearTimeout(this.timer);
    const {context} = this, {on, eq, comp, reverb} = now, old = this.front, plain = isPlain(now), fresh = !this.begun;
    this.begun = true;
    if (on && comp.on && !this.own && context.audioWorklet && !this.failed) this.load();
    const cut = eq.bands[CUT], shaped = eq.on && eq.bands.some(sounds), stays = !settled && on && old, still = Boolean(stays && old.parts.eq && eq.on);
    if (plain && !still && !(stays && reverb.on)) { if (old) this.end(); return; }
    const parts = {eq: shaped || still, slope: cut.on && (shaped || still) ? cut.slope : 0, comp: comp.on && !this.loading, own: this.own};
    if (plain || parts.eq && !shaped) this.timer = setTimeout(() => this.set(this.now, true), 500);
    const slide = (param, value) => { if (old) param.setTargetAtTime(value, context.currentTime, 0.012); else param.value = value; };
    if (!old) this.start(fresh);
    this.reverb.set(reverb, slide);
    if (!old || JSON.stringify(parts) !== JSON.stringify(old.parts)) this.change(parts, !old);
    const {eqNodes, squeezer, made} = this.front, give = (param, value) => { if (made) param.value = value; else param.setTargetAtTime(value, context.currentTime, 0.012); };
    this.front.made = false;
    if (eqNodes.length) setFilters(eqNodes, eq.bands, give);
    squeezer?.set(comp, give);
  }
  /** The page's own compressor is fetched when it is first used. */
  load() {
    if (this.loading) return;
    this.loading = true;
    this.ready = this.context.audioWorklet.addModule("/compressor.js").then(() => { this.own = true; }, (error) => { console.warn("The browser's own compressor is used", error); this.failed = true; })
      .then(() => { this.loading = false; this.set(this.now); });
  }

  /** The reverb and the guard come into the way. */
  start(fresh) {
    const {context} = this, reverb = this.reverb = new Reverb(context), out = new GainNode(context, {gain: fresh ? 1 : 0});
    const back = [reverb.output, ...guard(context), out, this.output];
    back.reduce((from, to) => from.connect(to));
    this.back = {out, drop: () => back.slice(0, -1).forEach((node) => node.disconnect())};
    if (fresh) this.straight.gain.value = 0; else { turn(context, out.gain, 1); turn(context, this.straight.gain, 0); }
  }
  /** The sound goes straight through again. */
  end() {
    const {context, back, front, reverb} = this;
    this.front = this.back = this.reverb = null;
    turn(context, back.out.gain, 0); turn(context, this.straight.gain, 1);
    this.tell();
    setTimeout(() => { front.drop(); back.drop(); reverb.end(); }, GONE);
  }
  /** Another equalizer and compressor; the sound goes over from those before. */
  change(parts, first) {
    const {context, input, front: old} = this, enter = new GainNode(context), fade = new GainNode(context, {gain: first ? 1 : 0});
    const eqNodes = parts.eq ? filters(context, parts.slope) : [], squeezer = parts.comp ? compressor(context, parts.own) : null, line = [enter, ...eqNodes, ...squeezer?.nodes ?? [], fade];
    line.reduce((from, to) => from.connect(to));
    input.connect(enter); fade.connect(this.reverb.input);
    this.front = {parts, eqNodes, squeezer, made: true, fade, tap: eqNodes.at(-1) ?? enter, drop: () => { input.disconnect(enter); line.forEach((node) => node.disconnect()); squeezer?.end(); }};
    if (!first) { turn(context, fade.gain, 1); turn(context, old.fade.gain, 0); setTimeout(old.drop, GONE); }
    this.tell();
  }

  // ---- For the panel, while it is open ----
  /** Measures what comes out of the equalizer and goes into the compressor. */
  watch(on) {
    this.watched = on;
    if (on) this.meter ??= new AnalyserNode(this.context, {fftSize: 8192, smoothingTimeConstant: 0});
    this.tell();
  }
  tell() {
    const {meter, watched, front, tapped} = this, tap = watched ? front?.tap ?? this.input : null;
    front?.squeezer?.watch(Boolean(watched));
    if (tap === tapped) return;
    try { tapped?.disconnect(meter); } catch { /* it has gone with its parts */ }
    tap?.connect(meter);
    this.tapped = tap;
  }
  /** Whether anything comes through now. The page can have several players, of which one is heard. */
  get sounding() { const wave = this.wave ??= new Float32Array(1024); this.meter?.getFloatTimeDomainData(wave); return wave.some(Boolean); }
  /** Decibels the compressor has taken since this was asked last. */
  get taken() { return this.front?.squeezer?.taken ?? 0; }
}
