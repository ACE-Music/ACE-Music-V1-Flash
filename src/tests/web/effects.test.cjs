const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const { page, read, WORDS } = require('./modules.cjs');

// Elements and sound nodes that only remember what was done with them.
class Element {
  constructor(tag) { Object.assign(this, { tag, children: [], dataset: {}, attributes: {}, listeners: {} }); }
  append(...children) { this.children.push(...children.filter((child) => child instanceof Element)); }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(kind, act) { this.listeners[kind] = act; }
  closest() { return null; }
  get valueAsNumber() { return Number(this.value); }
}
const links = [];
const param = (value) => ({ value, setTargetAtTime(next) { this.value = next; }, setValueAtTime(next) { this.value = next; }, cancelScheduledValues() {} });
for (const kind of ['Gain', 'BiquadFilter', 'DynamicsCompressor', 'Convolver', 'WaveShaper', 'Delay']) globalThis[`${kind}Node`] = class {
  constructor(context, set = {}) { this.kind = kind; for (const name of ['gain', 'frequency', 'Q', 'threshold', 'ratio', 'attack', 'release', 'delayTime']) this[name] = param(set[name] ?? 1); }
  connect(to) { links.push([this, to]); return to; }
  disconnect(to) { for (let i = links.length; i--;) if (links[i][0] === this && (!to || links[i][1] === to)) links.splice(i, 1); }
};
globalThis.AudioBuffer = class { copyToChannel() {} };
const kept = {};
Object.assign(globalThis, { document: { createElement: (tag) => new Element(tag) }, localStorage: { getItem: (key) => kept[key] ?? null, setItem: (key, value) => { kept[key] = value; } } });
const load = page({ '/i18n.js': WORDS });

/** The kinds of the nodes on the way from one to another. */
function way(from, to) {
  if (from === to) return [[]];
  return links.filter(([one]) => one === from).flatMap(([, next]) => way(next, to).map((rest) => [next.kind, ...rest]));
}
const settle = (time = 1100) => new Promise((done) => { setTimeout(done, time); });
const near = (value, wanted, most, text) => assert.ok(Math.abs(value - wanted) <= most, `${text ?? ''} ${value} and not ${wanted}`);

test('without a setting the sound passes as it is, and each part is there only while it is used', async () => {
  const { Effects, PLAIN } = await load('effects.js'), effects = new Effects({ currentTime: 0, sampleRate: 8000 });
  const parts = () => way(effects.input, effects.output).map((line) => line.filter((kind) => kind !== 'Gain').join(' ')), change = (act) => { const one = structuredClone(PLAIN); act(one); return one; };
  effects.set(PLAIN);
  assert.deepEqual(parts(), ['']);
  effects.set(change(({ eq }) => { eq.bands[5].g = 3; }));
  await settle();
  const bands = Array(5).fill('BiquadFilter').join(' '), guard = 'DynamicsCompressor WaveShaper', straight = '';
  assert.deepEqual(parts(), [straight, `${bands} ${guard}`]);
  assert.equal(effects.straight.gain.value, 0);
  effects.set(change(({ eq }) => { Object.assign(eq.bands[0], { on: true, slope: 3 }); }));
  await settle();
  assert.deepEqual(parts(), [straight, `${Array(8).fill('BiquadFilter').join(' ')} ${guard}`]);
  effects.set(change(({ comp, reverb }) => { comp.on = reverb.on = true; }));
  await settle();
  assert.deepEqual(parts(), [straight, `DynamicsCompressor ${guard}`, `DynamicsCompressor Delay Convolver ${guard}`]);
  effects.set(change((one) => { one.on = false; one.eq.bands[1].g = 9; one.comp.on = true; }));
  await settle();
  assert.deepEqual(parts(), ['']);
  assert.equal(effects.straight.gain.value, 1);
});

test('the setting is the same everywhere, is kept by the browser, and a damaged one is none', async () => {
  const { PageTone, FADERS, reading } = await load('tone-panel.js'), { PLAIN, isPlain } = await load('effects.js');
  const tone = new PageTone(), here = tone.faders('here'), there = tone.faders('there'), button = new Element('button');
  tone.button(button);
  assert.equal(button.attributes['aria-pressed'], 'false');
  here[0].value = 4; here[0].oninput();
  there[4].value = 0.25; there[4].oninput();
  assert.deepEqual([there[0].value, here[4].value], [4, 0.25]);
  assert.deepEqual(tone.value, { on: true, eq: [4, 0, 0], squeeze: 0, space: 0.25 });
  assert.deepEqual([tone.setting.eq.bands[1].g, tone.setting.reverb.on, tone.setting.reverb.mix], [4, true, 0.25]);
  assert.equal(button.attributes['aria-pressed'], 'true');
  assert.equal(tone.faders('here'), here);
  tone.change({ on: false });
  assert.equal(button.attributes['aria-pressed'], 'false');
  here[1].value = -3; here[1].oninput();
  assert.ok(tone.value.on, 'moving a fader turns the effects on');
  here[1].ondblclick();
  assert.deepEqual(new PageTone().setting, tone.setting);
  for (const broken of ['', '{', 'null', '3', '{"eq":"x","reverb":9,"comp":null}', '{"eq":{"bands":[7,{"g":"loud","f":null}]}}']) {
    kept['playback-tone'] = broken;
    assert.deepEqual(new PageTone().setting, PLAIN, broken);
  }
  kept['playback-tone'] = '{"eq":{"bands":[{},{"g":99,"f":1}]},"reverb":{"on":true,"kind":"cave","mix":7}}';
  const { eq, reverb } = new PageTone().setting;
  assert.deepEqual([eq.bands[1].g, eq.bands[1].f, reverb.kind, reverb.mix], [12, 20, 'hall', 1]);
  assert.ok(isPlain(PLAIN));
  assert.deepEqual([reading(FADERS[0], 3), reading(FADERS[0], -3), reading(FADERS[0], 0), reading(FADERS[3], 0.4)], ['+3', '−3', '0', '40%']);
});

test('what was kept by the panel with five faders sounds as it did', async () => {
  const { PageTone } = await load('tone-panel.js'), { PLAIN } = await load('effects.js');
  kept['playback-tone'] = '{"on":false,"eq":[5,-2.5,3],"squeeze":0.5,"space":1}';
  const { on, eq, comp, reverb } = new PageTone().setting;
  assert.equal(on, false);
  // The same filters at the same places as the three bands of the editor, which it had.
  assert.deepEqual(eq.bands.map(({ g }) => g), [0, 5, 0, -2.5, 0, 3]);
  assert.deepEqual([1, 3, 5].map((i) => eq.bands[i].f), [180, 1400, 6500]);
  assert.ok(comp.on && comp.threshold < -10 && comp.makeup > 0);
  // Its room was 9 dB below the song, which stayed as loud.
  near(20 * Math.log10(Math.tan(reverb.mix * Math.PI / 2)), -9, 0.1, 'the room');
  kept['playback-tone'] = '{"on":true,"eq":[0,0,0],"squeeze":0,"space":0}';
  assert.deepEqual(new PageTone().setting, { ...PLAIN, reverb: { ...PLAIN.reverb, pre: 0 } });
});

test('a preset is known again, and the one fader of a machine finds its place', async () => {
  const { PRESETS, PLAIN, RANGES, amountOf, presetName, presetOf, setting, squeezed, within } = await load('effects.js');
  for (const id of Object.keys(PRESETS)) {
    const one = presetOf(id);
    assert.deepEqual(setting(JSON.parse(JSON.stringify(one))), one, `${id} is within the limits`);
    assert.equal(presetName(one), id);
  }
  const own = structuredClone(PLAIN); own.eq.bands[2].g = 1;
  assert.equal(presetName(own), null);
  for (const amount of [0.1, 0.5, 1]) {
    const comp = squeezed(amount);
    near(amountOf(comp), amount, 0.002);
    for (const [name, value] of Object.entries(comp)) assert.equal(within(value, RANGES[name]), value, name);
  }
});

test('the numbers of the compressor are true', () => {
  const rate = 48000; let Compressor;
  vm.runInNewContext(read('compressor.js'), { sampleRate: rate, AudioWorkletProcessor: class { port = { postMessage: (most) => { said.push(most); } }; }, registerProcessor: (name, one) => { assert.equal(name, 'ace-compressor'); Compressor = one; } });
  const said = [], set = (values) => Object.fromEntries(Object.entries(values).map(([name, value]) => [name, [value]])), db = (value) => 20 * Math.log10(value);
  /** The highest sample that comes out of a tone, at the end of a second. */
  const through = (level, values, sides = 2) => {
    const one = new Compressor(); one.port.onmessage({ data: { told: true } });
    let high = 0;
    for (let at = 0; at < rate; at += 128) {
      const tone = Float32Array.from({ length: 128 }, (_, i) => 10 ** (level / 20) * Math.sin(2 * Math.PI * 1000 * (at + i) / rate)), out = [new Float32Array(128), new Float32Array(128)];
      assert.equal(one.process([Array(sides).fill(tone)], [out], set({ attack: 0.005, release: 0.1, ...values })), true);
      if (at > rate * 0.9) high = Math.max(high, ...out[1]);
    }
    one.port.onmessage({ data: { over: true } });
    assert.equal(one.process([[]], [[new Float32Array(128), new Float32Array(128)]], set({ attack: 0.005, release: 0.1, ...values })), false, 'it ends when it is not needed');
    return db(high);
  };
  for (const [level, threshold, ratio, makeup] of [[-30, -24, 4, 0], [-12, -24, 4, 0], [0, -24, 4, 6], [-3, -18, 2, 0], [-6, -36, 20, 12]]) near(through(level, { threshold, ratio, makeup }), (level > threshold ? threshold + (level - threshold) / ratio : level) + makeup, 0.05, `${level} dB`);
  said.length = 0;
  through(-12, { threshold: -24, ratio: 4, makeup: 3 }, 1);
  near(said.at(-1), 9, 0.05, 'the panel is told what is taken');
});

test('a room dies away in the time that is set, and a long one is as loud as a short one', async () => {
  const { impulse } = await load('rooms.js'), { KINDS } = await load('effects.js');
  // A headset on a call has 16000 samples a second.
  for (const rate of [16000, 48000]) for (const kind of KINDS) {
    const loudness = [0.5, 1.5].map((decay) => {
      const [left, right] = impulse(kind, decay, rate), sum = (from, to) => { let all = 0; for (let i = Math.round(from * rate); i < to * rate; i++) all += left[i] ** 2; return all; };
      near(10 * Math.log10(sum(decay * 0.2, decay * 0.3) / sum(decay * 0.6, decay * 0.7)), 24, 5, `${kind} ${decay} s: decibels in four tenths of it`);      // 60 dB in all of it; the highs are faster
      let loud = 0, same = 0; left.forEach((value, i) => { loud += value ** 2 + right[i] ** 2; same += value * right[i]; });
      assert.ok(Math.abs(same / loud) < 0.1, 'both sides are their own');
      assert.equal(impulse(kind, decay, rate)[0], left, 'the same room is not made twice');
      return 10 * Math.log10(loud);
    });
    near(loudness[0], loudness[1], 1.5, `${kind}: how loud`);
  }
});

test('numbers are read as they are written, and in other ways too', async () => {
  const { VALUES } = await load('effects-panel.js'), { RANGES } = await load('effects.js'), { octaves, qOf } = await load('effects-graph.js');
  for (const [name, text, wanted] of [['f', '1.2k', 1200], ['f', '1,25 kHz', 1250], ['f', '80', 80], ['g', '−3', -3], ['g', '+4.5 dB', 4.5], ['slope', '24 dB/oct', 2], ['ratio', '4:1', 4], ['attack', '12 ms', 12], ['release', '0.3 s', 300], ['decay', '1,8', 1.8], ['pre', '24 ms', 24], ['mix', '16%', 0.16]]) near(VALUES[name].read(text), wanted, 1e-9, `${name} ${text}`);
  assert.ok(Number.isNaN(VALUES.g.read('loud')));
  for (const [name, { say, read: back, near: round }] of Object.entries(VALUES)) for (const value of RANGES[name]) near(round(back(say(value))), value, 1e-9, `${name} ${say(value)}`);
  for (const q of [0.3, 1, 8]) near(qOf(octaves(q)), q, 1e-9);
  near(octaves(Math.SQRT2), 1, 0.01, 'a Q of 1.41 is an octave wide');
});
