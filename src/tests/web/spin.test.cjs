// Spin's recipes, template lyrics and the stream of songs, with a page that answers at once.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');
const os = require('node:os');

const web = path.resolve(__dirname, '../../web');
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'spin-test-'));
test.after(() => fs.rmSync(folder, { recursive: true, force: true }));
const words = path.join(folder, 'spin-words.mjs');
fs.copyFileSync(path.join(web, 'spin-words.js'), words);
fs.writeFileSync(path.join(folder, 'i18n.mjs'), 'export const t = (key) => key; export const language = "en"; export const serverText = (text) => text;');
fs.writeFileSync(path.join(folder, 'spin.mjs'), fs.readFileSync(path.join(web, 'spin.js'), 'utf8')
  .replace('"/i18n.js"', '"./i18n.mjs"').replace('"/spin-words.js"', '"./spin-words.mjs"'));
const load = (name) => import(pathToFileURL(path.join(folder, name)).href);

const elements = new Map();
function element() {
  return { dataset: {}, style: { setProperty() {} }, children: [], attributes: {}, hidden: false, value: '', textContent: '',
    append(child) { this.children.push(child); }, setAttribute(name, value) { this.attributes[name] = value; }, getAttribute(name) { return this.attributes[name]; }, focus() {}, click() {} };
}
globalThis.document = { getElementById: (id) => elements.get(id) ?? (elements.set(id, element()), elements.get(id)), createElement: element, body: { classList: { add() {}, remove() {} } }, activeElement: null };
globalThis.localStorage = { saved: {}, getItem(key) { return this.saved[key] ?? null; }, setItem(key, value) { this.saved[key] = value; } };

test('every subject has enough lines to fill a song, and no line is written twice', async () => {
  const { WORDS, SUBJECTS } = await load('spin-words.mjs');
  for (const [language, bank] of Object.entries(WORDS)) {
    assert.deepEqual(Object.keys(bank), SUBJECTS);
    const lines = Object.values(bank).flat().flatMap((group) => [...group.v, ...group.c, ...group.b]);
    assert.equal(new Set(lines).size, lines.length, language);
    for (const group of Object.values(bank).flat()) assert.ok(group.v.length >= 6 && group.c.length >= 5 && group.b.length === 2);
    for (const pair of Object.values(bank)) assert.equal(pair.length, 2);
  }
});

test('a song has two verses, one chorus three times and a bridge, and the seed decides it', async () => {
  const { WORDS, SUBJECTS, dice, writeLyrics } = await load('spin-words.mjs');
  for (const language of Object.keys(WORDS)) for (const subject of SUBJECTS) for (let seed = 0; seed < 20; seed++) {
    const text = writeLyrics(language, subject, dice(seed)), parts = text.split('\n\n').map((part) => part.split('\n'));
    assert.deepEqual(parts.map(([tag]) => tag), ['[Verse 1]', '[Chorus]', '[Verse 2]', '[Chorus]', '[Bridge]', '[Final Chorus]', '[Outro]']);
    assert.deepEqual(parts[1], parts[3]);
    assert.deepEqual(parts[1].slice(1), parts[5].slice(1));
    assert.equal(new Set([...parts[0], ...parts[2]]).size, 10, 'the verses repeat no line');
    assert.equal(text, writeLyrics(language, subject, dice(seed)));
  }
  assert.notEqual(writeLyrics('en', 'sea', dice(1)), writeLyrics('en', 'sea', dice(2)));
});

test('recipes follow the ingredients', async () => {
  const { recipe, readSettings, GENRES, MOODS } = await load('spin.mjs');
  const base = readSettings(null, 'en');
  const make = (changes, count = 200) => { const past = []; for (let seed = 0; seed < count; seed++) past.push(recipe({ ...base, ...changes }, seed, past.slice(-12))); return past; };
  for (const song of make({ genres: ['jazz'], moods: ['sad'], variety: 0, energy: 0 })) {
    assert.equal(song.genre, 'jazz');
    assert.equal(song.touch, null);
    assert.ok(song.bpm <= 78, `${song.bpm}`);
    assert.ok(song.caption.includes(MOODS.sad) && song.caption.includes('sung in English'));
  }
  const wide = make({ genres: ['jazz'], variety: 1 });
  assert.ok(new Set(wide.map((song) => song.genre)).size > 2);
  for (const song of wide) assert.ok(song.bpm >= GENRES[song.genre].bpm[0] && song.bpm <= GENRES[song.genre].bpm[1]);
  for (let seed = 0; seed < 100; seed++) assert.equal(recipe({ ...base, genres: ['jazz'], variety: 1 }, seed).genre, 'jazz');
  const two = make({ genres: ['rock', 'house'], variety: 0 });
  two.slice(1).forEach((song, i) => assert.notEqual(song.home, two[i].home, 'two styles take turns'));
  const songs = make({});
  songs.slice(3).forEach((song, i) => assert.ok(!songs.slice(i, i + 3).some((before) => before.subject === song.subject)));
  for (const song of make({ voice: 'none' }, 20)) { assert.equal(song.lyrics, ''); assert.ok(/instrumental/.test(song.caption) && !/sung in/.test(song.caption)); }
  assert.ok(make({ extra: ' erhu ' }, 1)[0].caption.includes(', erhu, '));
});

test('ingredients saved by another version are read as far as they are known', async () => {
  const { readSettings, defaults } = await load('spin.mjs');
  assert.deepEqual(readSettings('nonsense', 'zh'), defaults('zh'));
  const read = readSettings({ genres: ['jazz', 'polka', 'rock', 'pop', 'funk'], moods: 'sad', voice: 'toString', words: 'fr', energy: 7, variety: 0, extra: 5 }, 'en');
  assert.deepEqual([read.genres, read.moods, read.voice, read.words, read.energy, read.variety, read.extra, read.keep], [['jazz', 'rock', 'pop'], [], 'any', 'en', 0.5, 0, '', true]);
});

test('the next song is begun only when the current one is made and time is short', async () => {
  const { timeForNext } = await load('spin.mjs');
  assert.equal(timeForNext({ made: false, left: 0, making: 10 }), false);
  assert.equal(timeForNext({ made: true, left: 100, making: null }), true);
  assert.equal(timeForNext({ made: true, left: 100, making: 30 }), false);
  assert.equal(timeForNext({ made: true, left: 50, making: 30 }), true);
});

class Still { follow() {} hear() {} rest() {} close() {} }
async function stream(settings = {}, film = { SpinFilm: Still }) {
  const { Spin } = await load('spin.mjs');
  localStorage.saved = { spin: JSON.stringify(settings) };
  const saved = new Map(), played = [], removed = [], lists = new Set();
  let active = null, playing = false, order = 0;
  const page = {
    api: async (url, data) => {
      if (url === '/api/sessions') { const song = { id: `s${++order}`, status: 'running', song: { rating: 0, title: `t${order}` }, sent: data }; saved.set(song.id, song); return { ...song }; }
      const [, id, action] = /sessions\/(\w+)(?:\/(\w+))?$/.exec(url);
      if (action === 'stop') saved.get(id).status = 'stopped';
      return structuredClone(saved.get(id));
    },
    ready: () => true, prepare() {}, workspace: async () => 'w', active: () => active, playing: () => playing, whole: () => true, film: async () => film, latency: () => 0, toggle() {}, pause() { playing = false; },
    play(version) { active = version; playing = true; played.push(version.id); spin.shown(version.id); },
    listed: (id) => lists.has(id), rate() {}, remove: async (id) => { removed.push(id); saved.delete(id); return true; },
  };
  const spin = new Spin(page);
  const finish = (id) => { saved.get(id).status = 'complete'; };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
  return { spin, page, saved, played, removed, lists, finish, settle };
}

test('songs follow one another, one at most is made ahead, and changes reach the next one', async () => {
  const { spin, page, saved, played, finish, settle } = await stream({ genres: ['pop'] });
  await spin.start();
  try {
    assert.deepEqual(played, ['s1']);
    assert.deepEqual([saved.get('s1').sent.workspace, saved.get('s1').sent.streaming, saved.get('s1').sent.batch], ['w', true, 1]);
    spin.heard('playing', 5, 100);
    await spin.tick();
    assert.equal(saved.size, 1, 'nothing is begun while a song is being made');
    spin.change({ genres: ['jazz'], variety: 0 });
    finish('s1');
    page.whole = () => false;
    spin.heard('playing', 5, 10);
    await spin.tick(); await spin.tick();
    page.whole = () => true;
    assert.equal(saved.size, 1, 'the page has fetched 10 s of a song of 200 s: there is time left');
    spin.heard('playing', 195, 200);
    await spin.tick(); await spin.tick();
    assert.equal(saved.size, 2, 'one song ahead, not two');
    assert.equal(spin.next.recipe.genre, 'jazz');
    spin.heard('ended', 200, 200); spin.heard('ended', 200, 0);     // the player reports once more after its reset
    await settle();
    assert.deepEqual(played, ['s1', 's2']);
    spin.back();
    assert.deepEqual(played, ['s1', 's2', 's1']);
    await spin.advance();
    assert.deepEqual(played, ['s1', 's2', 's1', 's2']);
    assert.equal(saved.size, 2, 'going back and forth makes nothing');
    spin.shown('s1');                       // opened from the library by hand
    assert.equal(spin.on, true);
    assert.equal(spin.current.id, 's1');
    await spin.advance();
    assert.equal(played.at(-1), 's2');
  } finally { spin.stop(); }
  assert.equal(saved.get('s2').status, 'stopped', 'the unfinished song is not left running');
});

test('a song that ends while the next one is being ordered is still followed', async () => {
  const { spin, played, finish } = await stream();
  await spin.start();
  try {
    finish('s1');
    spin.busy = true;
    spin.heard('playing', 99, 100); spin.heard('ended', 100, 100);
    assert.deepEqual(played, ['s1']);
    spin.busy = false;
    await spin.tick(); await new Promise((resolve) => setTimeout(resolve, 5));
    assert.deepEqual(played, ['s1', 's2']);
  } finally { spin.stop(); }
});

test('only songs without a like and in no playlist are deleted, and only when asked', async () => {
  for (const keep of [true, false]) {
    const { spin, saved, removed, lists, finish, settle } = await stream({ keep });
    await spin.start();
    try {
      for (let n = 1; n <= 6; n++) {
        finish(`s${n}`);
        if (n === 1) saved.get('s1').song.rating = 1;
        if (n === 2) lists.add('s2');
        await spin.advance(); await settle();
      }
      assert.deepEqual(removed, keep ? [] : ['s3', 's4']);
      assert.equal(spin.current.id, 's7');
    } finally { spin.stop(); }
  }
});

test('opening another song ends the stream; a failure ends it with its reason', async () => {
  const { spin, saved, played, finish } = await stream();
  await spin.start();
  finish('s1');
  spin.heard('playing', 99, 100);
  await spin.tick();
  spin.shown('elsewhere');
  assert.equal(spin.on, false);
  assert.equal(saved.get('s2').status, 'stopped');
  await spin.start();
  saved.get(played.at(-1)).status = 'failed';
  await spin.tick();
  assert.equal(spin.on, false);
  assert.equal(spin.fault, 'spin.failed');
});

test('songs are read for the picture once they are whole, the next one ahead of time', async () => {
  const reads = [], calls = [];
  class SpinFilm {
    follow(current, next, ready) { for (const song of [current, next]) if (song && ready(song) && !reads.includes(song.id)) reads.push(song.id); }
    hear() {} rest(resting) { calls.push(resting); } close() { calls.push('close'); }
  }
  const { spin, page, saved, finish, settle } = await stream({}, { SpinFilm });
  await spin.start();
  try {
    page.whole = () => false;
    finish('s1');
    spin.heard('playing', 5, 10);
    await spin.tick(); await settle();
    assert.deepEqual(reads, [], 'the page is still fetching the song');
    page.whole = () => true;
    spin.heard('playing', 95, 100);
    await spin.tick(); await settle();
    assert.deepEqual(reads, ['s1']);
    finish('s2');
    await spin.tick(); await spin.tick(); await settle();
    assert.deepEqual(reads, ['s1', 's2']);
    spin.change({ picture: false });
    assert.equal(calls.at(-1), true, 'switched off, it rests');
    assert.equal(saved.size, 2);
  } finally { spin.stop(); }
  assert.equal(spin.film, null);
  assert.ok(calls.includes('close'));
});

test('a clip is saved from the song that was on, which is not deleted meanwhile', async () => {
  let done, taken = null;
  const saveClip = (song) => { taken = song.id; return new Promise((resolve) => { done = resolve; }); };
  const { spin, removed, finish, settle } = await stream({ keep: false, picture: false }, { saveClip });
  await spin.start();
  try {
    await spin.clip();
    assert.equal(taken, null, 'an unfinished song has no clip');
    finish('s1');
    spin.heard('playing', 50, 100);
    await spin.tick();
    const saving = spin.clip();
    await settle();
    for (let n = 1; n <= 4; n++) { finish(`s${n}`); await spin.advance(); await settle(); }
    assert.equal(taken, 's1');
    assert.ok(!removed.includes('s1') && removed.includes('s2'));
    done(3e6); await saving;
    assert.equal(spin.clipping, null);
    assert.equal(document.getElementById('spin-clip-file').href, '/api/sessions/s1/video');
    assert.equal(document.getElementById('spin-clip-status').textContent, 'visuals.done');
    finish('s5'); await spin.advance();
    assert.equal(document.getElementById('spin-clip-status').textContent, '', 'the note goes with the next song');
  } finally { spin.stop(); }
});
