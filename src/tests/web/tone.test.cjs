const assert = require('node:assert/strict');
const test = require('node:test');
const { page, WORDS } = require('./modules.cjs');

// Elements and sound nodes that only remember what was done with them.
class Element {
  constructor(tag) { Object.assign(this, { tag, children: [], dataset: {}, attributes: {}, listeners: {} }); }
  append(...children) { this.children.push(...children.filter((child) => child instanceof Element)); }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(kind, act) { this.listeners[kind] = act; }
  closest() { return null; }
  get valueAsNumber() { return Number(this.value); }
}
const links = [], values = [];
const param = (value) => ({ value, setTargetAtTime(next) { values.push(next); this.value = next; }, setValueAtTime(next) { this.value = next; }, linearRampToValueAtTime(next) { this.value = next; }, cancelScheduledValues() {} });
for (const kind of ['Gain', 'BiquadFilter', 'DynamicsCompressor', 'Convolver', 'WaveShaper']) globalThis[`${kind}Node`] = class {
  constructor(context, set = {}) { this.kind = kind; for (const name of ['gain', 'threshold', 'ratio']) this[name] = param(set[name] ?? 1); }
  connect(to) { links.push([this, to]); }
  disconnect(to) { for (let i = links.length; i--;) if (links[i][0] === this && (!to || links[i][1] === to)) links.splice(i, 1); }
};
globalThis.AudioBuffer = class { constructor({ length }) { this.length = length; } getChannelData() { return new Float32Array(this.length); } };
const kept = {};
Object.assign(globalThis, { document: { createElement: (tag) => new Element(tag) }, localStorage: { getItem: (key) => kept[key] ?? null, setItem: (key, value) => { kept[key] = value; } } });
const load = page({ '/i18n.js': WORDS });

/** The kinds of the nodes on the way from one to another. */
function way(from, to) {
  if (from === to) return [[]];
  return links.filter(([one]) => one === from).flatMap(([, next]) => way(next, to).map((rest) => [next.kind, ...rest]));
}
const settle = () => new Promise((done) => { setTimeout(done, 230); });

test('without a tone the sound passes as it is, and each part is there only while it is used', async () => {
  const { Tone, FLAT } = await load('tone.js'), tone = new Tone({ currentTime: 0, sampleRate: 100 });
  const parts = () => way(tone.input, tone.output).map((line) => line.filter((kind) => kind !== 'Gain'));
  tone.set(FLAT);
  assert.deepEqual(parts(), [[]]);
  tone.set({ ...FLAT, eq: [0, 0, 3] });
  await settle();
  assert.deepEqual(parts(), [['BiquadFilter', 'BiquadFilter', 'BiquadFilter', 'DynamicsCompressor', 'WaveShaper']]);
  tone.set({ ...FLAT, squeeze: 0.5, space: 0.2 });
  await settle();
  assert.deepEqual(parts(), [['DynamicsCompressor', 'DynamicsCompressor', 'WaveShaper'], ['DynamicsCompressor', 'Convolver', 'DynamicsCompressor', 'WaveShaper']]);
  tone.set({ on: false, eq: [5, 5, 5], squeeze: 1, space: 1 });
  await settle();
  assert.deepEqual(parts(), [[]]);
});

test('the tone is the same everywhere, is kept by the browser, and a damaged one is none', async () => {
  const { PageTone, FADERS, reading } = await load('tone-panel.js'), tone = new PageTone(), here = tone.faders('here'), there = tone.faders('there'), button = new Element('button');
  tone.button(button);
  assert.equal(button.attributes['aria-pressed'], 'false');
  here[0].value = 4; here[0].oninput();
  there[4].value = 0.25; there[4].oninput();
  assert.deepEqual([there[0].value, here[4].value], [4, 0.25]);
  assert.deepEqual(JSON.parse(kept['playback-tone']), { on: true, eq: [4, 0, 0], squeeze: 0, space: 0.25 });
  assert.equal(button.attributes['aria-pressed'], 'true');
  assert.equal(tone.faders('here'), here);
  tone.change({ on: false });
  assert.equal(button.attributes['aria-pressed'], 'false');
  here[1].value = -3; here[1].oninput();
  assert.ok(tone.value.on, 'moving a fader turns the tone on');
  here[1].ondblclick();
  assert.deepEqual(new PageTone().value, { on: true, eq: [4, 0, 0], squeeze: 0, space: 0.25 });
  for (const broken of ['', '{', 'null', '{"eq":"x","space":9,"squeeze":null}', '{"eq":[99,"a"]}']) {
    kept['playback-tone'] = broken;
    const { on, eq, squeeze, space } = new PageTone().value;
    assert.ok(on && eq.length === 3 && eq.every((value) => Math.abs(value) <= 12) && squeeze === 0 && space <= 1, broken);
  }
  assert.deepEqual([reading(FADERS[0], 3), reading(FADERS[0], -3), reading(FADERS[0], 0), reading(FADERS[3], 0.4)], ['+3', '−3', '0', '40%']);
});
