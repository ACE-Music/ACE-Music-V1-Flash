// Read only submitted frames. A hungry transport holds its exact cursor.
//
// A tape needs a moment to come up to its speed, and to stand still. With `spin`, the seconds for that, play and
// pause sound like one; without it, and once it has its speed, the samples go out as they came.
const RISE = .32;                      // the speed at which the head hears the first of it
const LANDING = 4800;                  // frames until it lies on whole samples again
const paceOf = ({from, to, frames, done}) => to ? 1 - (1 - from) * (1 - done / frames) ** 3 : from * (1 - done / frames) ** 1.6;

class StreamPlayer extends AudioWorkletProcessor {
  constructor() {
    super();
    this.chunks = [];
    this.position = 0;
    this.play = false;
    this.finished = false;
    this.state = "paused";
    this.cursor = 0;
    this.report = 0;
    this.turn = null;                  // while its speed changes
    this.later = [];                   // plays and pauses that wait for their moment, in its order
    this.left = null;                  // the song before, which still runs down
    this.port.onmessage = ({data}) => {
      if (data.kind === "chunk") this.chunks.push(data);
      if (data.kind === "play") { if (data.at && data.at > currentTime) this.later.push(data); else { this.later = []; this.change(data); } }
      if (data.kind === "seek") { this.position = data.position; this.cursor = 0; }
      if (data.kind === "end") this.finished = true;
      if (data.kind === "reset") {
        if (data.spin && this.sounding) this.left = {chunks: this.chunks, position: this.position, cursor: this.cursor, turn: this.slowing(data.spin)};
        this.chunks = []; this.position = 0; this.cursor = 0; this.finished = false; this.play = false; this.turn = null; this.later = [];
        this.state = "paused"; this.port.postMessage({state: "paused", position: 0});
      }
    };
  }
  get sounding() { return this.play && this.state !== "buffering"; }
  change({value, spin = 0}) {
    if (value) {
      if (!this.play || this.turn?.to === 0) this.turn = spin ? {from: this.turn ? paceOf(this.turn) : RISE, to: 1, frames: Math.round(spin * sampleRate), done: 0, fade: !this.turn} : null;
      this.play = true;
    } else if (spin && this.sounding && this.turn?.to !== 0) this.turn = this.slowing(spin);
    else if (!spin || !this.sounding) { this.play = false; this.turn = null; }
  }
  slowing(spin) { return {from: this.turn?.frames ? paceOf(this.turn) : 1, to: 0, frames: Math.round(spin * sampleRate), done: 0}; }
  sample(position, channel, tape = this) {
    let chunk = tape.chunks[tape.cursor];
    while (chunk && position >= chunk.end) chunk = tape.chunks[++tape.cursor];
    if (!chunk) return undefined;
    if (position < chunk.start) return undefined;
    return chunk.samples[(position - chunk.start) * 2 + channel];
  }
  /** Beside the cursor, without moving it; what is not there is silence. */
  beside(tape, position, channel) {
    for (const chunk of [tape.chunks[tape.cursor], tape.chunks[tape.cursor - 1], tape.chunks[tape.cursor + 1]]) if (chunk && position >= chunk.start && position < chunk.end) return chunk.samples[(position - chunk.start) * 2 + channel];
    return 0;
  }
  /** One frame of a tape that is not at its speed, added to the output. False once there is nothing to hear. */
  bend(tape, turn, channels, i) {
    const frame = Math.floor(tape.position), part = tape.position - frame, landing = !turn.frames;
    if (this.sample(frame, 0, tape) === undefined) return false;
    const pace = landing ? turn.pace : paceOf(turn), loud = landing ? 1 : pace ** .6 * (turn.fade ? Math.min(1, turn.done / 144) : 1);
    for (let c = 0; c < channels.length; c++) {
      const side = Math.min(c, 1), a = this.beside(tape, frame - 1, side), b = this.sample(frame, side, tape), d = this.beside(tape, frame + 1, side), e = this.beside(tape, frame + 2, side);
      const slope = (d - a) / 2, next = (e - b) / 2;
      channels[c][i] += loud * (((2 * (b - d) + slope + next) * part + 3 * (d - b) - 2 * slope - next) * part * part + slope * part + b);
    }
    tape.position += pace * 48000 / sampleRate;
    turn.done++;
    return true;
  }
  /** What comes after a change of speed: whole samples, a little later, or standing still. */
  settle() {
    const {turn} = this;
    if (turn.frames) {
      if (turn.done < turn.frames) return;
      if (!turn.to) { this.play = false; this.turn = null; this.position = Math.round(this.position); this.port.postMessage({state: "paused", position: this.position}); return; }
      this.turn = sampleRate === 48000 ? {to: 1, left: LANDING, pace: 1 + (Math.ceil(this.position) - this.position) / LANDING, done: 0} : null;
    } else if (--turn.left <= 0) { this.position = Math.round(this.position); this.turn = null; }
  }
  process(_inputs, outputs) {
    const channels = outputs[0];
    if (!channels.length) return true;
    const count = channels[0].length;
    let begin = 0;
    if (this.later.length && currentTime + count / sampleRate > this.later[0].at) {
      const next = this.later.shift();
      if (next.value) begin = Math.min(count - 1, Math.max(0, Math.round((next.at - currentTime) * sampleRate)));
      this.change(next);
    }
    const atEnd = this.finished && this.position >= (this.chunks.at(-1)?.end ?? 0);
    let state = this.play ? "buffering" : atEnd ? "ended" : "paused";
    const stride = 48000 / sampleRate;
    if (this.play) {
      for (let i = begin; i < count; i++) {
        if (this.turn) {
          // Running down is a pause for the page: it was asked for.
          const paused = this.turn.to === 0;
          if (!this.bend(this, this.turn, channels, i)) { state = this.finished ? "ended" : paused ? "paused" : "buffering"; if (this.finished || paused) { this.play = false; this.turn = null; } break; }
          state = paused ? "paused" : "playing";
          this.settle();
          if (!this.play) break;
          continue;
        }
        const frame = Math.floor(this.position);
        const left = this.sample(frame, 0);
        if (left === undefined) {
          state = this.finished ? "ended" : "buffering";
          if (this.finished) this.play = false;
          break;
        }
        for (let c = 0; c < channels.length; c++) channels[c][i] = this.sample(frame, Math.min(c, 1));
        this.position += stride;
        state = "playing";
      }
    }
    if (this.left) for (let i = 0; i < count; i++) if (this.left.turn.done >= this.left.turn.frames || !this.bend(this.left, this.left.turn, channels, i)) { this.left = null; break; }
    // The page needs the position about ten times a second (36 blocks of 128 frames); more
    // often only makes it redraw the player for nothing.
    if (state !== this.state || (state === "playing" && ++this.report >= 36)) {
      this.port.postMessage({state, position: this.position});
      this.state = state; this.report = 0;
    }
    return true;
  }
}
registerProcessor("ace-stream-player", StreamPlayer);
