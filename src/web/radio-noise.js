// The sounds of the machine itself: keys, winding, and the hiss between two stations. They are made
// here, from noise, and are as loud as the player is set.
export class Mechanism {
  constructor(volume) { this.volume = volume; }
  /** Only inside a click may a page begin to sound. */
  wake() {
    if (this.audio) { this.audio.resume(); return; }
    try {
      const audio = this.audio = new AudioContext(), noise = this.noise = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate), data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.hissing = this.steady(2600, .5);
      this.motor = this.steady(900, 6);
    } catch { /* without it the machine is silent */ }
  }
  band(hz, q) {
    const {audio} = this, source = audio.createBufferSource(), filter = audio.createBiquadFilter(), gain = audio.createGain();
    source.buffer = this.noise;
    filter.type = "bandpass";
    filter.frequency.value = hz;
    filter.Q.value = q;
    source.connect(filter).connect(gain).connect(audio.destination);
    return {source, gain: gain.gain};
  }
  steady(hz, q) {
    const {source, gain} = this.band(hz, q);
    gain.value = 0;
    source.loop = true;
    source.start();
    return gain;
  }
  hiss(much) { this.hissing?.setTargetAtTime(much * .05 * this.volume(), this.audio.currentTime, .03); }
  whirr(on) { this.motor?.setTargetAtTime(on ? .12 * this.volume() : 0, this.audio.currentTime, .05); }
  /** A key or a tape that goes home: a click, and the weight behind it. */
  clunk(force) {
    const {audio} = this, loud = force * this.volume();
    if (!audio || !loud) return;
    const now = audio.currentTime, {source, gain} = this.band(2100, 1.1), tone = audio.createOscillator(), body = audio.createGain();
    gain.setValueAtTime(.34 * loud, now);
    gain.exponentialRampToValueAtTime(.0008, now + .045);
    source.start(now);
    source.stop(now + .06);
    tone.frequency.setValueAtTime(170, now);
    tone.frequency.exponentialRampToValueAtTime(70, now + .07);
    body.gain.setValueAtTime(.3 * loud, now);
    body.gain.exponentialRampToValueAtTime(.0008, now + .1);
    tone.connect(body).connect(audio.destination);
    tone.start(now);
    tone.stop(now + .12);
  }
}
