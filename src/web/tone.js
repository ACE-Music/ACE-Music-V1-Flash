// What shapes a sound: three bands, a compressor and a room. The tracks of the editor are made of these
// parts, and so is the tone of everything else the page plays, which tone-panel.js sets.

const BANDS = [{type: "lowshelf", frequency: 180}, {type: "peaking", frequency: 1400, Q: 0.7}, {type: "highshelf", frequency: 6500}];

/** The bands and the compressor, if they are used, in the order of the sound. */
export const shapers = (context, {eq, squeeze}) => [
  ...eq.some(Boolean) ? BANDS.map((band) => new BiquadFilterNode(context, band)) : [],
  ...squeeze > 0 ? [new DynamicsCompressorNode(context, {attack: 0.008, release: 0.18, knee: 12})] : [],
];
/** Gives them their values; `slide(parameter, value)` does it. */
export function setShapers(nodes, {eq, squeeze}, slide) {
  if (eq.some(Boolean)) eq.forEach((value, i) => slide(nodes[i].gain, value));
  if (squeeze > 0) { const node = nodes.at(-1); slide(node.threshold, -36 * squeeze); slide(node.ratio, 1 + 5 * squeeze); }
}
/** The same room each time, so that a file sounds like what was heard. */
export function room(context) {
  const length = Math.round(context.sampleRate * 1.8), buffer = new AudioBuffer({length, numberOfChannels: 2, sampleRate: context.sampleRate});
  let seed = 1;
  for (let c = 0; c < 2; c++) { const data = buffer.getChannelData(c); for (let i = 0; i < length; i++) { seed = (seed * 16807) % 2147483647; data[i] = (seed / 1073741824 - 1) * Math.exp(-i / length * 6.5) * Math.min(1, i / 400); } }
  return new ConvolverNode(context, {buffer});
}

/** Nothing is changed. The bands are in decibels, the compressor and the room from 0 to 1. */
export const FLAT = {on: true, eq: [0, 0, 0], squeeze: 0, space: 0};
export const isFlat = ({on, eq, squeeze, space}) => !on || !eq.some(Boolean) && !squeeze && !space;

const FADE = 0.03, CEILING = 0.92;
/** What a song gains by its tone must not overload the output: loud moments are held back, and what still goes over is bent, not cut. */
function guard(context) {
  const hold = new DynamicsCompressorNode(context, {threshold: -1.5, knee: 0, ratio: 20, attack: 0.001, release: 0.1});
  // The node makes everything louder by itself, by 0.6 of what it takes from full scale; that is taken back. The curve reaches to twice full scale.
  const level = new GainNode(context, {gain: 0.5 * 10 ** (-0.6 * 1.425 / 20)}), room = 1 - CEILING;
  const curve = Float32Array.from({length: 4097}, (_, i) => { const x = (i - 2048) / 1024, over = Math.abs(x) - CEILING; return over <= 0 ? x : Math.sign(x) * (CEILING + room * Math.tanh(over / room)); });
  return [hold, level, new WaveShaperNode(context, {curve})];
}

/** The tone of all that goes through it. Without one the sound passes as it is, sample by sample. */
export class Tone {
  constructor(context) {
    this.context = context;
    this.input = new GainNode(context); this.output = new GainNode(context);
  }

  set(tone) {
    const {context} = this, flat = isFlat(tone), {eq, squeeze, space} = flat ? FLAT : tone, parts = `${eq.some(Boolean)}${squeeze > 0}${space > 0}`;
    const fresh = parts !== this.parts;
    if (fresh) { this.parts = parts; this.way(flat ? null : tone); }
    const slide = (param, value) => { if (fresh) param.value = value; else param.setTargetAtTime(value, context.currentTime, 0.012); };
    setShapers(this.nodes, {eq, squeeze}, slide);
    if (space > 0) slide(this.send.gain, space);
  }

  /** Other parts are used from now on: the sound goes over from the old way to a new one, without a click. */
  way(tone) {
    const {context, input, output, leave} = this, now = context.currentTime, made = new Set();
    const enter = new GainNode(context), fade = new GainNode(context, {gain: leave ? 0 : 1});
    const line = (...nodes) => nodes.reduce((from, to) => { from.connect(to); made.add(from).add(to); return to; });
    this.nodes = tone ? shapers(context, tone) : [];
    if (tone) {
      const mix = new GainNode(context);
      const shaped = [enter, ...this.nodes].at(-1);
      line(enter, ...this.nodes, mix, ...guard(context), fade);
      if (tone.space > 0) line(shaped, this.send = new GainNode(context), room(context), mix);
    } else line(enter, fade);
    fade.connect(output);
    input.connect(enter);
    if (leave) { fade.gain.setValueAtTime(0, now); fade.gain.linearRampToValueAtTime(1, now + FADE); leave(now); }
    this.leave = (now) => {
      fade.gain.cancelScheduledValues(now); fade.gain.setValueAtTime(fade.gain.value, now); fade.gain.linearRampToValueAtTime(0, now + FADE);
      setTimeout(() => { input.disconnect(enter); made.forEach((node) => node.disconnect()); }, 200);
    };
  }
}
