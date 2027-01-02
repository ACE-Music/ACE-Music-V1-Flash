// Captions: what of a project is listened to, and how the lines come onto the timeline.
const assert = require('node:assert/strict');
const test = require('node:test');
const { WORDS, page } = require('./modules.cjs');

const hear = page({'/project-sound.js': 'export const render = 0;', '/studio.js': 'export const encodeWav = 0;'})('project-hear.js');
const RATE = 48000;

test('speech is looked for in videos and sounds, songs only for lyrics', async () => {
  const {voices} = await hear;
  const clip = (id, track, source, more) => ({id, track, start: 0, length: RATE, source, ...more});
  const project = {tracks: [{id: 'p', kind: 'picture'}, {id: 's', kind: 'sound'}, {id: 'm', kind: 'sound', mute: true}], clips: [
    clip('film', 'p', {kind: 'video'}, {own: true}), clip('silent', 'p', {kind: 'video'}), clip('voice', 's', {kind: 'audio'}), clip('off', 's', {kind: 'audio'}, {off: true}),
    clip('muted', 'm', {kind: 'audio'}), clip('song', 's', {kind: 'song', id: 'a'}), clip('vocals', 's', {kind: 'stem', id: 'a', stem: 'vocals'}), clip('drums', 's', {kind: 'stem', id: 'a', stem: 'drums'})]};
  const ids = (...given) => voices(project, ...given).map(({id}) => id);
  assert.deepEqual(ids(), ['film', 'voice']);
  assert.deepEqual(ids(true), ['vocals'], 'the voice alone is easier to understand');
  assert.deepEqual(ids(false, new Set(['voice'])), ['voice']);
});

test('the sound keeps its tones and its times at a third of the samples', async () => {
  const {thinned} = await hear, level = (hz) => { const tone = Float32Array.from({length: RATE}, (_, i) => Math.sin(2 * Math.PI * hz * i / RATE)), out = thinned([tone, tone]); assert.equal(out.length, 16000); return Math.sqrt(out.slice(1000, 15000).reduce((sum, v) => sum + v * v, 0) / 14000); };
  assert.ok(Math.abs(level(1000) - Math.SQRT1_2) < 0.01);
  assert.ok(level(12000) < 0.01, 'what the new rate cannot hold is gone, and does not come back as another tone');
  const click = new Float32Array(RATE); click[24000] = 1;
  const out = thinned([click, click]);
  assert.equal(out.indexOf(Math.max(...out)), 8000);
});

test('lines become texts that do not overlap and look alike', async () => {
  const {captionClips, captionsWith} = await hear;
  const clips = captionClips([{start: 1, end: 3, text: 'one'}, {start: 2.5, end: 4, text: 'two'}, {start: 5, end: 6, text: ''}]);
  assert.deepEqual(clips.map(({start, length}) => [start / RATE, length / RATE]), [[1, 1.5], [2.5, 1.5]]);
  const project = {tracks: [{id: 't', kind: 'text'}, {id: 'u', kind: 'text'}], clips: [...clips.map((clip, i) => ({...clip, id: `c${i}`, track: 't'})), {id: 'x', track: 'u', source: {kind: 'text', caption: true}}, {id: 'y', track: 't', source: {kind: 'text'}}]};
  assert.deepEqual(captionsWith(project, project.clips[0]).map(({id}) => id), ['c0', 'c1']);
  assert.deepEqual(captionsWith(project, project.clips[3]).map(({id}) => id), ['y']);
});

// The editor's captions with a service that answers as `songs` say.
async function editor(songs, project, { asr = { 'qwen3-asr': { available: true } } } = {}) {
  const calls = [], said = [];
  globalThis.document ??= { getElementById: () => null };
  const load = page({ '/i18n.js': WORDS, '/project-sound.js': 'export const render = 0;', '/project-lanes.js': 'export const clock = 0;', '/request.js': 'export const ask = (...given) => globalThis.asked(...given);' });
  globalThis.asked = async (path, body) => {
    calls.push(body ? `POST ${path}` : path);
    const [, , , id, ...what] = path.split('/'), song = songs[id];
    if (what.join('/') === 'stems') return { tools: { asr }, engine: true, stems: song.stems };
    if (what[0] === 'stems') return song.heard;
    if (path.startsWith('/api/projects')) return { models: {}, engine: false };
    return Array.isArray(song.timed) ? song.timed.length > 1 && body === undefined ? song.timed.shift() : song.timed[0] : song.timed;
  };
  const model = await load('project-edit.js'), { Captions } = await load('project-captions.js');
  const it = { id: 'p', project: project(model), say: (text) => said.push(text), fail: (error) => said.push(error.message), commit(next) { this.project = next; }, panel: {}, sounds: {} };
  return { it, model, calls, said, captions: new Captions(it), texts: () => it.project.clips.filter(({ source }) => source.kind === 'text') };
}
const LINES = [{ row: 1, text: 'one two', start: 1, end: 3, words: [[1, 'one'], [2, 'two']] }, { row: 2, text: 'three', start: 3.5, end: 5, words: [[3.5, 'three']] }];
const timed = { lines: LINES, sung: 2, track: 'mix', source: 'mix', job: null };
const withSong = (more = {}, source = {}) => (model) => model.place(model.newProject(), { kind: 'song', id: 'a', name: 'Song', length: 60 * RATE, ...source }, { start: 10 * RATE, ...more }).project;

test('the lyrics of a song come with the times of its page, and are brought up to date in their place', async () => {
  const { it, calls, said, captions, texts } = await editor({ a: { timed } }, withSong());
  await captions.make('lyrics');
  assert.deepEqual(calls, ['/api/sessions/a/timed-lyrics'], 'nothing is listened to');
  assert.deepEqual(texts().map(({ start, source }) => [start / RATE, source.text, source.style, source.song]), [[11, 'one two', 'sing', 'a'], [13.5, 'three', 'sing', 'a']]);
  assert.deepEqual(texts()[0].source.words, [[0, 'one'], [RATE, 'two']]);
  assert.equal(said.at(-1), 'project.lyrics.done 2');

  // A line moved on the song's page moves here too; the look and the place somebody chose stay.
  const [first] = texts(), { track } = first;
  it.project = { ...it.project, clips: it.project.clips.map((clip) => clip.source.kind === 'text' ? { ...clip, y: 0.1, source: { ...clip.source, style: 'neon', look: { size: 0.1 } } } : clip) };
  LINES[1].start = 4;
  await captions.make('lyrics', [it.project.clips.find(({ source }) => source.kind === 'song').id], { clear: false });
  LINES[1].start = 3.5;
  assert.deepEqual(texts().map(({ start, y, track: home, source }) => [start / RATE, y, home === track, source.style, source.look.size]), [[11, 0.1, true, 'neon', 0.1], [14, 0.1, true, 'neon', 0.1]]);
  assert.equal(it.project.tracks.filter(({ kind }) => kind === 'text').length, 1);
});

test('lyrics lie where a song that is cut and faster plays them', async () => {
  const { captions, texts } = await editor({ a: { timed } }, withSong({ from: 1.5 * RATE, speed: 2, length: 4 * RATE }));
  await captions.make('lyrics');
  assert.deepEqual(texts().map(({ start, from, source }) => [start / RATE, from / RATE, source.text, source.words[0][0]]), [[10, 0.25, 'one two', 0], [11, 0, 'three', 0]]);
});

test('a song without times is listened to once, on its own page too', async () => {
  const none = { ...timed, lines: [], track: null }, songs = { a: { timed: [none, { ...timed, job: { status: 'complete' } }] } }, { calls, captions, texts } = await editor(songs, withSong());
  await captions.make('lyrics');
  assert.deepEqual(calls, ['/api/sessions/a/timed-lyrics', '/api/sessions/a/stems', 'POST /api/sessions/a/timed-lyrics', '/api/sessions/a/timed-lyrics']);
  assert.equal(texts().length, 2);
  // Without a model the editor says what is missing, as for captions.
  const missing = await editor({ a: { timed: none } }, withSong(), { asr: {} });
  await missing.captions.make('lyrics');
  assert.equal(missing.texts().length, 0);
  assert.ok(missing.captions.missing);
});

test('an upload has the words heard in its voice, and another voice its own', async () => {
  const silent = { lines: [], sung: 0, track: null, source: 'vocals', job: null }, heard = { lines: [{ start: 1, end: 2, text: 'la la' }], words: [{ word: 'la', start: 1, end: 1.5 }, { word: 'la', start: 1.5, end: 2 }] };
  const upload = await editor({ a: { timed: silent, heard, stems: [{ name: 'drums', lyrics: false }, { name: 'vocals', lyrics: true }] } }, withSong());
  await upload.captions.make('lyrics');
  assert.deepEqual(upload.texts().map(({ source }) => [source.text, source.words.length]), [['la la', 2]]);
  const other = await editor({ a: { timed: { ...timed, source: 'vocals' } } }, withSong({}, { kind: 'stem', stem: 'vocals-sung' })), [{ id }] = other.it.project.clips;
  await other.captions.make('lyrics', [id], { given: heard, clear: false });
  assert.deepEqual(other.texts().map(({ source }) => source.text), ['la la']);
});
