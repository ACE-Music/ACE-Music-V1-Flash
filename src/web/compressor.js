// The compressor of the page, in the thread of the sound. The one browsers have makes everything louder by an
// amount of its own, takes less than its ratio says and begins above its threshold, so that no number of it is
// true. This one follows the highest sample of both sides: a tone of a known level comes out as the numbers say.
const KNEE = 6;           // decibels round the threshold in which it sets in softly
const PIECE = 32;         // samples the highest of which is kept
const HOLD = 0.01;        // seconds a peak is held, so that a low tone is not taken for silence between its waves
const TOLD = 0.01;        // seconds between two reports to the panel, while it is open
const DB = 20 / Math.LN10;

class Compressor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [["threshold", -18, -60, 0], ["ratio", 2, 1, 100], ["attack", 0.01, 0.00005, 1], ["release", 0.18, 0.001, 5], ["makeup", 0, -40, 40]]
      .map(([name, defaultValue, minValue, maxValue]) => ({name, defaultValue, minValue, maxValue, automationRate: "k-rate"}));
  }
  constructor() {
    super();
    this.peaks = new Float32Array(Math.ceil(HOLD * sampleRate / PIECE));
    this.at = 0;          // the piece that is heard, in `peaks`
    this.held = 0;        // the highest of the pieces before it
    this.taken = 0;       // decibels it takes now
    this.most = 0; this.count = 0;
    this.port.onmessage = ({data}) => { Object.assign(this, data); this.most = this.count = 0; };      // `told`: there is a panel; `over`: this is not needed any more
  }
  /** What is to be taken from a sample this high. */
  goal(peak, threshold, part) {
    const above = DB * Math.log(peak + 1e-9) - threshold;
    return above <= -KNEE / 2 ? 0 : above >= KNEE / 2 ? above * part : (above + KNEE / 2) ** 2 / (2 * KNEE) * part;
  }
  process([input], [output], {threshold: [threshold], ratio: [ratio], attack: [attack], release: [release], makeup: [makeup]}) {
    const [left, right = left] = input, [a, b] = output, count = a.length, part = 1 - 1 / ratio;
    const up = 1 - Math.exp(-1 / (attack * sampleRate)), down = 1 - Math.exp(-1 / (release * sampleRate));
    const from = this.louder ?? makeup, step = (makeup - from) / count;
    this.louder = makeup;
    for (let start = 0; start < count; start += PIECE) {
      let {held, taken} = this, peak = 0, goal = this.goal(held, threshold, part);
      for (let i = start; i < start + PIECE; i++) {
        const l = left ? left[i] : 0, r = left ? right[i] : 0, high = Math.max(Math.abs(l), Math.abs(r));
        if (high > peak) { peak = high; if (high > held) { held = high; goal = this.goal(high, threshold, part); } }
        taken += (goal - taken) * (goal > taken ? up : down);
        const gain = Math.exp((from + step * (i + 1) - taken) / DB);
        a[i] = l * gain; b[i] = r * gain;
      }
      this.taken = taken < 1e-6 ? 0 : taken;
      this.most = Math.max(this.most, taken);
      this.peaks[this.at] = peak;
      this.at = (this.at + 1) % this.peaks.length;
      this.held = Math.max(...this.peaks);
    }
    if (this.told && (this.count += count) >= TOLD * sampleRate) { this.port.postMessage(this.most); this.most = this.count = 0; }
    return !this.over;
  }
}
registerProcessor("ace-compressor", Compressor);
