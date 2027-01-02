// Spin's pictures without a graphics card: a picture belongs to its mix, what was kept is read, the die stays where it is good, and the way down has no end.
const test = require('node:test'), assert = require('node:assert/strict'), { WORDS, page } = require('./modules.cjs');
const load = page({ '/dom.js': 'export const $ = () => null;', '/i18n.js': WORDS, '/ask.js': 'export const entered = async () => null;' });
globalThis.localStorage = { saved: {}, getItem(key) { return this.saved[key] ?? null; }, setItem(key, value) { this.saved[key] = value; } };
const kept = (key) => JSON.parse(localStorage.getItem(key)), numbers = (value) => JSON.stringify(value, (_, one) => typeof one === 'number' && !Number.isFinite(one) ? 'NOT A NUMBER' : one);
const jazz = { kind: 'genre', name: 'jazz', level: 0.5 }, pop = { kind: 'genre', name: 'pop', level: 0.5 };

test('a picture belongs to its mix: it is saved with it, changed with it and taken away', async () => {
  const { Spin } = await load('spin.js'), { emptyMix, presetMix, readMix, readShape } = await load('spin-mix.js');
  const mix = { ...emptyMix('en'), parts: [jazz] }, shape = readShape({ style: 'temple', twist: 0.2 }), other = readShape({ style: 'echo' });
  localStorage.saved = { 'spin-saved': JSON.stringify([{ ...mix, parts: [pop] }]) };
  const spin = new Spin({ view: () => ({ show() {} }), ready: () => true, prepare() {} });
  Object.assign(spin, { advance: async () => {}, tick() {} });
  assert.ok(!('shape' in spin.saved[0]), 'a mix that was saved before has none');
  spin.begin({ ...mix, shape });
  clearInterval(spin.timer);
  assert.deepEqual(spin.mix.shape, shape);
  spin.bookmark();
  const { edit } = spin;
  spin.picture(other);
  assert.deepEqual([kept('spin-saved')[0].shape, kept('spin-mix').shape, readMix(kept('spin-saved')[0], 'en').shape], [other, other, other]);
  assert.deepEqual([spin.edit, spin.news, spin.bookmarked()], [edit, [], 0], 'no song is made anew for a picture');
  spin.apply({ ...mix, parts: [jazz, pop] });
  assert.deepEqual([spin.mix.shape, spin.bookmarked()], [other, -1], 'other ingredients, the same picture');
  spin.picture(shape);
  assert.deepEqual(kept('spin-saved')[0].shape, other, 'the mix that was saved is another one now');
  spin.begin(structuredClone(spin.saved[0]));
  spin.picture(null);
  assert.ok(!('shape' in spin.mix) && !('shape' in kept('spin-saved')[0]), 'as the mix again');
  // One that comes with the program is not changed: what was chosen for it is remembered beside.
  spin.begin(presetMix('lofi', 'en'));
  spin.picture(shape);
  assert.deepEqual([kept('spin-shape'), 'shape' in presetMix('lofi', 'en'), kept('spin-saved').some((one) => one.shape)], [{ lofi: shape }, false, false]);
});

test('a picture changes neither the songs nor the stations of Radio', async () => {
  const { emptyMix, pictured, readShape, recipe, changes } = await load('spin-mix.js'), { stations } = await load('radio.js');
  const mix = { ...emptyMix('en'), parts: [jazz, pop] }, drawn = pictured(mix, readShape({ style: 'pearls' }));
  assert.deepEqual([recipe(drawn, 7), changes(mix, drawn)], [recipe(mix, 7), []]);
  const plain = ({ mix: { shape, ...rest }, ...one }) => ({ ...one, mix: rest });
  assert.deepEqual(stations([drawn]).map(plain), stations([mix]).map(plain));
});

test('a shape that was kept is read, and nonsense is not', async () => {
  const { LEAST, SHAPE, readShape } = await load('spin-mix.js'), { STYLES } = await load('spin-fractal.js');
  assert.deepEqual(Object.keys(LEAST), Object.keys(STYLES));
  assert.equal(readShape(null), null);
  for (const style of ['plasma', 'toString', null, 7]) assert.equal(readShape({ style }), null);
  assert.deepEqual(readShape({ style: 'vortex' }), SHAPE);
  for (const style of Object.keys(STYLES)) {
    const read = readShape({ style, form: [9, 'x'], folds: 99, twist: -3, deep: null, hue: 'red' });
    assert.deepEqual([read.form, read.folds, read.twist, read.deep, read.hue], [[1, 0], 12, 0, .5, 0]);
    assert.equal(readShape({ style, folds: 0 }).folds, LEAST[style]);
  }
});

test('the die throws another style each time, and only shapes that can be drawn', async () => {
  const { readShape } = await load('spin-mix.js'), { thrown } = await load('spin-shape.js'), seen = new Set();
  let style = 'vortex';
  for (let count = 0; count < 400; count++) { const shape = thrown(style); assert.notEqual(shape.style, style); assert.deepEqual(readShape(shape), shape); style = shape.style; seen.add(style); }
  assert.equal(seen.size, 6);
});

test('the slider of the colours rests on palettes that go together, and never leaves the screen', async () => {
  const { TINTS, tinted } = await load('spin-fractal.js'), mine = [[.05, .02, .14], [.23, .17, .88], [1, .18, .57], [1, .71, .25]], stops = TINTS.length + 1;
  for (const hue of [0, 1, .2 / stops, 1 - .2 / stops]) assert.equal(tinted(mine, hue), mine, 'those of the mix at both ends');
  TINTS.forEach((palette, index) => { for (const beside of [-.2, 0, .2]) assert.equal(tinted(mine, (index + 1 + beside) / stops), palette); });
  for (let hue = 0; hue < 1; hue += .01) for (const value of tinted(mine, hue).flat()) assert.ok(value >= 0 && value <= 1);
});

test('no style comes to an end, loses its way or jumps back', async () => {
  const { LEAST } = await load('spin-mix.js'), { STYLES } = await load('spin-fractal.js');
  for (const [name, style] of Object.entries(STYLES)) {
    if (!style.text) continue;
    const sent = {}, gl = new Proxy({}, { get: (_, call) => (at, ...values) => { sent[at] = values; } }), at = new Proxy({}, { get: (_, key) => key });
    const way = style.begin?.({ flow: 3.3, spin: 1 }) ?? { far: 3.3, turn: 1 }, go = style.move ?? ((one, far, turn) => { one.far += far; one.turn += turn; });
    for (let count = 0; count < 20000; count++) {
      const x = Math.sin(count * .01), y = Math.cos(count * .007), size = Math.exp(Math.sin(count * .003));
      const shape = { form: [x * (style.reach ?? 1), y * (style.reach ?? 1)], folds: Math.max(LEAST[name], 1 + (count >> 9) % 12), twist: style.twist(.5 + .5 * y), deep: style.deep(.5 - .5 * x), view: [size * Math.cos(x), size * Math.sin(x), 0, 0] };
      go.call(style, way, .04 * (x + .6), .01 * y, shape, 1 / 60);          // also backwards, as by hand
      style.set(gl, at, way, shape);
    }
    assert.ok(!numbers([way, sent]).includes('NOT A NUMBER'), `${name} loses its way`);
    assert.deepEqual(Object.keys(sent).sort(), [...style.uniforms].sort(), `${name} sends what its picture reads`);
    if (way.stand) for (const value of way.stand) assert.ok(Math.abs(value) < 60, 'the kaleidoscope stays near the first picture');
  }
});
