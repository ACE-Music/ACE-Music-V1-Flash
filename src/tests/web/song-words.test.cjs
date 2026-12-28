// The words of a new song: read while they are written, offered as tags, and sent by the simple form.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = (name) => fs.readFileSync(path.resolve(__dirname, '../../web', name), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '');
const words = read('spin-words.js') + read('spin-mix.js');

function context() {
  const nodes = new Map();
  const $ = (id) => {
    if (!nodes.has(id)) nodes.set(id, { value: '', textContent: '', dataset: {}, classList: { add(name) { this[name] = true; }, remove(name) { delete this[name]; } }, reportValidity() { this.reported = true; } });
    return nodes.get(id);
  };
  const ctx = vm.createContext({ t: (key) => key, language: 'en', serverText: (text) => text, document: { getElementById: $ }, setTimeout: (done) => done() });
  // Spin's lists are spread over two files that share helpers by name.
  vm.runInContext(`{${words}\nObject.assign(globalThis, {GENRES, INSTRUMENTS, VIBES, SUBJECTS, shuffled});}`, ctx);
  vm.runInContext(`{${read('song-words.js').replace(/^const \$ = .*$/m, 'const $ = (id) => document.getElementById(id);')}\nObject.assign(globalThis, {written, suggest, tagged, SongWords});}`, ctx);
  return Object.assign(ctx, { $ });
}
const ctx = context();
const written = (text) => ({ ...ctx.written(text) });

test('the description and the lyrics are told apart', () => {
  assert.deepEqual(written('Warm folk, 90 BPM.\n---\n[Verse]\nA\n\n\n\n[Chorus]\nB\n'), { caption: 'Warm folk, 90 BPM.', lyrics: '[Verse]\nA\n\n[Chorus]\nB', complete: true });
  assert.deepEqual(written('**Description:** Soft\npiano\n\n---\n\nLyrics:\n[Verse]\nA'), { caption: 'Soft piano', lyrics: '[Verse]\nA', complete: true });
  assert.deepEqual(written('Techno.\n---\n'), { caption: 'Techno.', lyrics: '', complete: true });
});

test('what is not finished yet reads as far as it goes', () => {
  assert.deepEqual(written('Warm fo'), { caption: 'Warm fo', lyrics: '', complete: false });
  assert.equal(written('Warm folk.\n--').caption, 'Warm folk.');
});

test('tags go with the genre that is written and never repeat what is there', () => {
  const name = (kind, key) => key;
  let seed = 1;
  const roll = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let round = 0; round < 40; round++) {
    const text = 'citypop, female, bass', tags = [...ctx.suggest(text, name, roll)];
    assert.equal(tags.length, 7);
    assert.equal(new Set(tags).size, 7);
    for (const tag of tags) assert.ok(!text.includes(tag), tag);
    const [low, high] = ctx.GENRES.citypop.bpm, tempo = Number(/^(\d+) BPM$/.exec(tags[0])[1]);
    assert.ok(tempo >= low && tempo <= high);
    assert.ok(!tags.some((tag) => ['male', 'duet'].includes(tag) || tag in ctx.GENRES));
  }
  assert.ok(![...ctx.suggest('citypop, 104 BPM', name, roll)].some((tag) => / BPM$/.test(tag)));
  assert.ok([...ctx.suggest('', name, roll)].filter((tag) => tag in ctx.GENRES).length >= 3);
});

test('a tag is added the way the language separates words', () => {
  assert.equal(ctx.tagged('', '钢琴', 'zh'), '钢琴');
  assert.equal(ctx.tagged('民谣 ', '钢琴', 'zh'), '民谣，钢琴');
  assert.equal(ctx.tagged('民谣，', '钢琴', 'zh'), '民谣，钢琴');
  assert.equal(ctx.tagged('Folk.', 'Piano', 'en'), 'Folk. Piano');
  assert.equal(ctx.tagged('フォーク', 'ピアノ', 'ja'), 'フォーク、ピアノ');
});

function writer({ chosen = { name: 'Small', edits: true }, sings = true, quiet = false, answers = [] } = {}) {
  const page = context(), asked = [], fields = { caption: { value: '' }, lyrics: { value: '' } };
  page.$('form').dataset.mode = 'simple';
  page.$('form').elements = { ...fields, plan_caption: { value: '' } };
  page.$('idea-instrumental').checked = quiet;
  const self = Object.assign(Object.create(page.SongWords.prototype), {
    sings, before: {}, helper: { models: { chosen }, refresh: async () => {} }, show() {}, tags() {},
    ask: async (path, data) => { if (data) asked.push(data); return answers.shift() || { state: '' }; },
  });
  return { page, self, asked, fields };
}
const said = (text) => ({ state: '', draft: '', messages: [{ role: 'user', text: 'idea' }, { role: 'assistant', text }] });

test('one idea becomes a song, and the advanced form shows it unless it holds words of its own', async () => {
  const { page, self, asked, fields } = writer({ answers: [{ state: 'thinking', revision: 1 }, { state: 'writing', revision: 2, draft: 'Folk.\n---\n[Ver' }, said('Folk.\n---\n[Verse]\nSnow'), said('Rock.\n---\n[Verse]\nFire'), said('Jazz.\n---\n[Verse]\nRain')] });
  page.$('idea').value = ' snow ';
  assert.deepEqual({ ...await self.song() }, { caption: 'Folk.', lyrics: '[Verse]\nSnow' });
  assert.deepEqual(asked.map(({ place, text, want }) => [place, text, want]), [['write', 'snow', undefined]]);
  await self.song();
  assert.deepEqual([fields.caption.value, fields.lyrics.value], ['Rock.', '[Verse]\nFire']);
  fields.lyrics.value = 'My own';
  await self.song();
  assert.deepEqual([fields.caption.value, fields.lyrics.value], ['Rock.', 'My own']);
});

test('an instrumental needs no model, and a cover keeps the words of its song', async () => {
  const quiet = writer({ chosen: null, quiet: true });
  quiet.page.$('idea').value = 'rain on a roof';
  assert.deepEqual({ ...await quiet.self.song() }, { caption: 'rain on a roof', lyrics: '[Instrumental]' });
  assert.equal(quiet.asked.length, 0);
  assert.equal(quiet.self.blocked, false);
  const none = writer({ chosen: null });
  none.page.$('idea').value = 'rain';
  assert.equal(none.self.blocked, true);
  assert.equal(await none.self.song(), null);
  const cover = writer({ answers: [said('Slow jazz.')] });
  cover.page.$('idea').value = 'as jazz';
  assert.deepEqual({ ...await cover.self.song('[Verse]\nOld') }, { caption: 'Slow jazz.', lyrics: '[Verse]\nOld' });
  assert.deepEqual([cover.asked[0].want, cover.asked[0].lyrics], ['description', '[Verse]\nOld']);
});

test('nothing is made of a failed, an empty or a stopped answer', async () => {
  const failed = writer({ answers: [{ state: '', error: 'Too long' }] });
  failed.page.$('idea').value = 'x';
  assert.equal(await failed.self.song(), null);
  assert.equal(failed.page.$('idea-note').textContent, 'Too long');
  const empty = writer({ answers: [said('Only a description.')] });
  empty.page.$('idea').value = 'x';
  assert.equal(await empty.self.song(), null);
  assert.equal(empty.page.$('idea-note').textContent, 'words.none');
  const blank = writer();
  assert.equal(await blank.self.song(), null);
  assert.equal(blank.page.$('idea').reported, true);
  // Stopped while it was writing the lyrics: what stood there comes back.
  const { self, fields } = writer({ answers: [{ state: 'writing', revision: 1, draft: '[Verse]\nHalf' }, said('[Verse]\nHalf')] });
  fields.lyrics.value = '[Verse]\nMine';
  const ask = self.ask;
  self.ask = async (path, data) => { if (!data) self.stopped = true; return ask(path, data); };
  await self.fill('lyrics', { text: 'shorter' }, (text) => text);
  assert.equal(fields.lyrics.value, '[Verse]\nMine');
});

test('lyrics are changed only by a model that can', async () => {
  const able = writer({ answers: [said('[Verse]\nNew')] });
  able.fields.lyrics.value = '[Verse]\nOld';
  await able.self.lyric('shorter');
  assert.equal(able.asked[0].lyrics, '[Verse]\nOld');
  assert.equal(able.fields.lyrics.value, '[Verse]\nNew');
  const anew = writer({ chosen: { name: 'ACE-Step 1.5', edits: false }, answers: [said('[Verse]\nNew')] });
  Object.assign(anew.fields.caption, { value: 'folk about snow' });
  anew.fields.lyrics.value = '[Verse]\nOld';
  await anew.self.lyric('');
  assert.deepEqual([anew.asked[0].text, anew.asked[0].lyrics], ['folk about snow', undefined]);
});

test('a speech model that was loaded before the page has no help for songs', () => {
  const app = read('app.js'), told = [];
  const slice = (start, end) => app.slice(app.indexOf(start), app.indexOf(end, app.indexOf(start)));
  const page = vm.createContext({
    SongWords: class { model(facts) { told.push({ ...facts }); } }, setupPrompts() {}, localAi: {}, api() {}, songWords: null,
    lastInfo: { model: 'audiocpp', audio_kind: 'tts', readiness: 'ready' },
  });
  vm.runInContext(slice('function wordsFor(', 'function showModelReadiness(') + slice('songWords=new SongWords(', 'const providers='), page);
  assert.deepEqual(told, [{ music: false, sings: false, name: 'audiocpp' }]);
});
