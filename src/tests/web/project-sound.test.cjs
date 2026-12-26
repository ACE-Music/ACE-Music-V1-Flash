// How the clips of a track become its sound.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const web = path.resolve(__dirname, '../../web');
const url = (text) => 'data:text/javascript;base64,' + Buffer.from(text).toString('base64');
const read = (name) => fs.readFileSync(path.join(web, name), 'utf8');
const edit = url(read('project-edit.js'));
const model = import(edit), sound = import(url(read('project-sound.js').replace('"/project-edit.js"', JSON.stringify(edit))));
const RATE = 48000;
const source = {kind: 'song', id: 'a', length: 10 * RATE};
/** A recording whose every sample tells its place. */
const ramp = async (_, from, count) => [0, 1].map((c) => Float32Array.from({length: count}, (_, i) => (from + i) / 1e6 * (c ? -1 : 1)));

test('a cut in a clip changes no sample', async () => {
  const m = await model, {mixBlock} = await sound;
  const {project, clip} = m.place(m.newProject(), source, {start: 1000, from: 500, fadeIn: 2000});
  const whole = await mixBlock(m.onTrack(project, clip.track), 0, 60000, ramp);
  const cut = m.split(m.split(project, 20000).project, 41234).project;
  assert.equal(cut.clips.length, 3);
  assert.deepEqual(await mixBlock(m.onTrack(cut, clip.track), 0, 60000, ramp), whole);
  // The same in stretches of any size.
  const parts = [];
  for (let at = 0; at < 60000; at += 7000) parts.push(...(await mixBlock(m.onTrack(cut, clip.track), at, Math.min(7000, 60000 - at), ramp))[0]);
  assert.deepEqual(Float32Array.from(parts), whole[0]);
  assert.equal(whole[0][999], 0);
  assert.ok(Math.abs(whole[0][30000] - 0.0295) < 1e-6);
});

test('ends without a fade are softened, silence is not mixed', async () => {
  const m = await model, {mixBlock} = await sound, ones = async (_, from, count) => [0, 1].map(() => new Float32Array(count).fill(1));
  const {project, clip} = m.place(m.newProject(), source, {start: 0, length: 10000}), row = m.onTrack(project, clip.track);
  const [left] = await mixBlock(row, 0, 12000, ones);
  assert.equal(left[0], 0);
  assert.equal(left[5000], 1);
  assert.ok(left[9999] < 0.05 && left[10000] === 0);
  assert.equal(await mixBlock(row, 10000, 5000, ones), null);
  const quiet = m.setClips(project, new Set([clip.id]), {volume: 0.5, fadeOut: 4000});
  const [soft] = await mixBlock(m.onTrack(quiet, clip.track), 0, 12000, ones);
  assert.equal(soft[5000], 0.5);
  assert.ok(Math.abs(soft[8000] - 0.5 * Math.SQRT1_2) < 1e-3);
});

test('a faster clip reaches further into its source, on the same line', async () => {
  const m = await model, {mixBlock} = await sound;
  let {project, clip} = m.place(m.newProject(), source, {start: 0, from: 48000, length: 96000});
  project = m.setSpeed(project, clip.id, 1.5);
  const row = m.onTrack(project, clip.track), [left, right] = await mixBlock(row, 24000, 12000, ramp);
  for (const i of [0, 777, 11999]) assert.ok(Math.abs(left[i] * 1e6 - (48000 + (24000 + i) * 1.5)) < 0.1 && Math.abs(left[i] + right[i]) < 1e-9);
});

test('pieces of a source are joined, kept and asked for once', async () => {
  const {Sounds} = await sound, sounds = new Sounds();
  let loads = 0;
  sounds.load = async (one, n) => { loads++; const length = Math.min(192000, one.length - n * 192000); return length > 0 ? ramp(one, n * 192000, length) : null; };
  const [a, b] = await Promise.all([sounds.read(source, 190000, 4000), sounds.read(source, 191000, 100)]);
  assert.equal(loads, 2);
  assert.deepEqual(a, await ramp(source, 190000, 4000));
  assert.deepEqual(b, await ramp(source, 191000, 100));
  // Before the start and after the end there is silence.
  const [c] = await sounds.read(source, -10, 20), [d] = await sounds.read(source, source.length - 5, 10);
  assert.ok(c.slice(0, 10).every((v) => v === 0) && Math.abs(c[15] - 5e-6) < 1e-9);
  assert.ok(d[4] > 0 && d.slice(5).every((v) => v === 0));
});
