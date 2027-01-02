// What shapes the sound of a track of the editor: three bands, a compressor and a room. What the page plays
// elsewhere goes through effects.js.

export const BANDS = [{type: "lowshelf", frequency: 180}, {type: "peaking", frequency: 1400, Q: 0.7}, {type: "highshelf", frequency: 6500}];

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
