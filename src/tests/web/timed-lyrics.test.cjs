// The lyrics of a song in time with its sound: which line is lit, where a click goes, and what the
// buttons offer while a model listens.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { plain, read } = require('./modules.cjs');

const TEXT = '[Verse]\nHello there\n\n[Chorus] Again\nNobody sang this';
const LINES = [{ row: 1, text: 'Hello there', start: 0.5, end: 2 }, { row: 3, text: 'Again', start: 65, end: 67 }];
const turn = () => new Promise((done) => setImmediate(done));

function page({ replies = [], setup = null, shown = false, tools = { asr: { 'qwen3-asr': { available: true } } } } = {}) {
  const kept = new Map(shown ? [['lyric-times', 'shown']] : []), localStorage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) };
  const nodes = new Map(), calls = [], errors = [], seeks = [], waits = [];
  const element = () => {
    const attributes = new Map();
    return {
      children: [], scrolls: 0, top: 10, style: {}, dataset: {}, value: '', attributes, remove() { this.gone = true; },
      replaceChildren(...list) { this.children = list; }, append(...list) { this.children.push(...list); },
      focus() { document.activeElement = this; }, blur() { if (document.activeElement === this) { document.activeElement = null; this.onblur?.(); } },
      setAttribute(name, value) { attributes.set(name, value); }, removeAttribute(name) { attributes.delete(name); }, get lit() { return attributes.has('aria-current'); },
      contains(other) { return other === this; }, getBoundingClientRect() { return { top: this.top, bottom: this.top + 20 }; }, getClientRects() { return [{ top: this.top + 30, bottom: this.top + 50 }]; }, scrollIntoView() { this.scrolls += 1; },
    };
  };
  const $ = (id) => { if (!nodes.has(id)) nodes.set(id, element()); return nodes.get(id); };
  const document = { getElementById: $, activeElement: null, createTextNode: (text) => ({ textContent: text }), createElement: element };
  const selection = { isCollapsed: true };
  const ctx = vm.createContext({ URLSearchParams, localStorage, document, language: 'en', ResizeObserver: class { observe() {} }, innerHeight: 800, getSelection: () => selection, setTimeout: (done) => { waits.push(done); return done; }, clearTimeout: (done) => { if (waits.includes(done)) waits.splice(waits.indexOf(done), 1); }, t: (key, values) => [key, ...Object.values(values || {})].join(' '), serverText: (text) => `said: ${text}` });
  vm.runInContext(`{${plain('steady.js', 'dom.js', 'numbers.js', 'studio.js', 'timed-lyrics.js')}\nObject.assign(globalThis, {TimedLyrics, pieces, seconds});}`, ctx);
  const api = async (url, body) => {
    calls.push(body === undefined ? url : [url, { ...body }]);
    if (url.endsWith('/stems')) return { json: async () => ({ tools, engine: true }) };
    if (url.endsWith('.lrc')) return { text: async () => '[00:00.50]Hello there' };
    const reply = replies.length > 1 ? replies.shift() : replies[0];
    if (reply instanceof Error) throw reply;
    return { json: async () => reply };
  };
  const saved = [], heard = [], pauses = [], view = new ctx.TimedLyrics({ api, setup, hear: (at) => { heard.push(at); }, pause: () => pauses.push(true), position: () => 12.3456, seek: (at) => seeks.push(at), save: (...file) => saved.push(file), fail: (error) => errors.push(error.message) });
  return { $, ctx, view, calls, errors, seeks, saved, heard, pauses, document, run: () => waits.splice(0).forEach((done) => done()), selection, tick: async () => { await turn(); waits.splice(0).forEach((done) => done()); await turn(); }, text: () => $('song-lyrics').children.map(({ textContent }) => textContent).join('') };
}
const UNTIMED = [{ row: 4, text: 'Nobody sang this' }];
const known = { lines: LINES, untimed: UNTIMED, sung: 3, track: 'mix', source: 'mix', model: 'qwen3-asr', job: null };
const SECTIONS = [{ row: 0, text: 'Verse', start: 0.5, end: 60 }, { row: 3, text: 'Chorus', start: 60, end: 80 }];
const none = { ...known, lines: [], untimed: [...LINES, ...UNTIMED].map(({ row, text }) => ({ row, text })), track: null, model: null };
const song = { id: 'a', status: 'complete' };

test('every part of the page that the module uses is there once', () => {
  const html = fs.readFileSync(path.resolve(__dirname, '../../web/index.html'), 'utf8'), module = read('timed-lyrics.js');
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id);
  for (const [, id] of module.matchAll(/\$\("([^"]+)"\)/g)) assert.equal(ids.filter((other) => other === id).length, 1, id);
  assert.deepEqual(ids.filter((id, at) => ids.indexOf(id) !== at), []);
});

test('the lyrics stay the same text, and lines with a time are pieces of their own', () => {
  const { ctx } = page(), parts = [...ctx.pieces(TEXT, LINES)];
  assert.equal(parts.map((part) => part.text ?? part).join(''), TEXT);
  assert.deepEqual(parts.filter((part) => part.line).map(({ text, line }) => [text, line.start]), [['Hello there', 0.5], ['[Chorus] Again', 65]]);
  // Words that were changed since are not taken for the old ones.
  assert.deepEqual([...ctx.pieces('[Verse]\nOther words', LINES)], ['[Verse]\nOther words']);
  assert.deepEqual([...ctx.pieces('', LINES)], []);
  // The tag of a section is a piece of its own, also before words in the same row.
  const both = [...ctx.pieces(TEXT, LINES, SECTIONS)];
  assert.equal(both.map((part) => part.text ?? part).join(''), TEXT);
  assert.deepEqual(both.filter((part) => part.text).map(({ text, line, section }) => [text, (line || section).start]), [['[Verse]', 0.5], ['Hello there', 0.5], ['[Chorus]', 60], [' Again', 65]]);
  const odd = '[[Chorus\u200b]] la\n【副歌】';
  assert.deepEqual([...ctx.pieces(odd, [], [{ row: 0, text: 'Chorus' }, { row: 1, text: '副歌' }, { row: 9, text: 'x' }])].map((part) => part.text ?? part), ['[[Chorus\u200b]]', ' la\n', '【副歌】']);
});

test('a section is lit while it lasts, and a click on its tag goes to its beginning', async () => {
  const { $, view, seeks } = page({ replies: [{ ...known, sections: SECTIONS }], shown: true });
  view.show(song, TEXT);
  await turn();
  const [verse, , chorus, again] = $('song-lyrics').children.filter(({ className }) => className?.startsWith('sung'));
  assert.deepEqual([verse.className, verse.dataset.at, again.dataset.at], ['sung section-tag', '0:00 – 1:00', '1:05.00']);
  const lit = (at) => { view.follow(at, true); return [verse.lit, chorus.lit, again.lit]; };
  assert.deepEqual([lit(0.1), lit(30), lit(61), lit(66), lit(90)], [[false, false, false], [true, false, false], [false, true, false], [false, true, true], [false, false, true]]);
  $('song-lyrics').onclick({ target: chorus });
  // Beside the lines it has a time too, unless its first line stands in the same row.
  const marks = () => $('lyrics-times').children.filter(({ className }) => className === 'quiet tag-time' );
  assert.deepEqual(marks().map(({ textContent, style }) => [textContent, style.top]), [['0:00', '40px']]);
  marks()[0].onclick();
  assert.deepEqual(seeks, [60, 0.5]);
  const [old] = marks();
  view.draw();
  assert.equal(old.gone, true);
});

test('the times are out of sight until they are wanted, and the page remembers it', async () => {
  const { $, ctx, view } = page({ replies: [known] });
  view.show(song, TEXT);
  await turn();
  const state = () => [$('lyrics-show').attributes.get('aria-pressed'), $('lyrics-times').hidden, $('lyrics-sheet').className, $('timed-lyrics-note').hidden, $('lyrics-again').hidden];
  assert.deepEqual([$('lyrics-show').hidden, ...state()], [false, 'false', true, '', true, true]);
  assert.equal($('song-lyrics').children.find(({ className }) => className === 'sung').dataset.at, '0:00.50', 'the pointer shows it');
  $('lyrics-show').onclick();
  assert.deepEqual(state(), ['true', false, 'timed', false, false]);
  assert.equal(ctx.localStorage.getItem('lyric-times'), 'shown');
  $('lyrics-show').onclick();
  assert.deepEqual(state(), ['false', true, '', true, true]);
  // That most of the song was missed is said at once.
  const poor = page({ replies: [{ ...known, lines: [LINES[0]], sung: 22 }] });
  poor.view.show(song, TEXT);
  await turn();
  assert.deepEqual([poor.$('timed-lyrics-said').textContent, poor.$('lyrics-again').hidden], ['lyrics.heard.mix qwen3-asr 1 22', false]);
});

test('an answer that did not come is asked for again when the song is shown again', async () => {
  const gone = Object.assign(new Error('Starting'), { status: 503 }), { $, view, calls } = page({ replies: [gone, known] });
  view.show(song, TEXT);
  await turn();
  assert.equal($('lyrics-show').hidden, true);
  view.show(song, TEXT);
  await turn();
  assert.deepEqual([calls.length, $('lyrics-show').hidden], [2, false]);
});

test('the line that is sung is lit, and the page follows somebody who reads', async () => {
  const { $, view, text } = page({ replies: [known] });
  view.show(song, TEXT);
  await turn();
  assert.equal(text(), TEXT);
  const [first, second] = $('song-lyrics').children.filter(({ className }) => className === 'sung');
  view.follow(0.1, true);
  assert.deepEqual([first.lit, second.lit], [false, false]);
  view.follow(1, true);
  assert.deepEqual([first.lit, second.lit, first.scrolls], [true, false, 0]);
  view.follow(66, true);
  assert.deepEqual([first.lit, second.lit, second.scrolls], [false, true, 1]);
  second.top = 2000;
  view.follow(1, true);
  assert.deepEqual([first.lit, first.scrolls], [true, 0], 'the lyrics are out of sight: the page stays');
  assert.deepEqual([$('lyrics-sync').hidden, $('lyrics-save').hidden, $('lyrics-stop').hidden, $('timed-lyrics-note').hidden], [true, false, true, true], 'what was heard is there: nothing asks for it again');
});

test('a time is read as people write it', () => {
  const { ctx: { seconds } } = page();
  assert.deepEqual(['1:05.25', '65,25', '01:05', ' 19.3 ', '2：03', ''].map(seconds), [65.25, 65.25, 65, 19.3, 123, null]);
  for (const wrong of ['soon', '1:2:3', '-4', '1:']) assert.ok(Number.isNaN(seconds(wrong)), wrong);
});

// The fields of the lines, and what a hand does with them.
function times({ $, calls }) {
  const rows = () => $('lyrics-times').children, field = (at) => rows()[at].children[0];
  const press = (at, key) => field(at).onkeydown({ key, preventDefault() {}, stopPropagation() {} });
  return {
    rows, field, press, mark: (at) => rows()[at].children[1].children[2], arrow: (at, down) => rows()[at].children[1].children[down ? 1 : 0],
    write(at, text) { field(at).focus(); field(at).value = text; press(at, 'Enter'); },
    sent: () => calls.filter(([url]) => url === '/api/sessions/a/timed-lyrics/edit').map(([, { lines }]) => lines.map(({ row, start }) => [row, start])).flat(),
  };
}

test('every line has its time at the left, and a new one is written, marked or taken back', async () => {
  const entered = { ...known, lines: [{ ...LINES[0], start: 0.75, entered: true }, { ...LINES[1], estimated: true }] };
  const it = page({ replies: [known, entered], shown: true }), { $, view, errors, heard, document } = it, { rows, field, press, mark, write, sent } = times(it);
  view.show(song, TEXT);
  await turn();
  const before = rows();
  assert.deepEqual([$('lyrics-times').hidden, $('lyrics-sheet').className], [false, 'timed']);
  assert.deepEqual([0, 1, 2].map((at) => field(at).value), ['0:00.50', '1:05.00', ''], 'the line nobody heard has an empty one');
  assert.deepEqual([rows()[0].style.top, rows()[2].className], ['40px', 'line-time empty'], 'the middle of its line');

  write(0, '0.75');
  await turn();
  assert.deepEqual([sent(), heard], [[[1, 0.75]], [0.75]]);
  assert.deepEqual([field(0).value, rows()[0].className, rows()[1].className], ['0:00.75', 'line-time entered', 'line-time estimated']);
  assert.equal($('timed-lyrics-said').textContent, 'lyrics.heard.mix qwen3-asr 2 3 lyrics.estimated 1');
  assert.equal(rows(), before, 'the fields stay, so the focus does');

  // A time that stays is heard again; what is no time, or is given up, is neither heard nor sent.
  press(0, 'Enter');
  field(0).onclick();
  write(0, 'soon');
  field(0).focus();
  field(0).value = '9';
  press(0, 'Escape');
  assert.deepEqual([sent().length, heard, field(0).value, document.activeElement], [1, [0.75, 0.75, 0.75], '0:00.75', null]);

  // Leaving a field keeps the time in silence.
  field(0).focus();
  field(0).value = '1,5';
  field(0).blur();
  write(0, '');
  mark(2).onclick();
  await turn();
  assert.deepEqual(sent().slice(1), [[1, 1.5], [1, null], [4, 12.35]]);
  assert.deepEqual([heard.length, errors], [3, []]);
});

test('a time moves by small steps, and its line is heard once it stays', async () => {
  const it = page({ replies: [known], shown: true }), { view, heard, document, tick } = it, { field, press, arrow, sent } = times(it);
  view.show(song, TEXT);
  await turn();
  const down = { button: 0, preventDefault() {} };
  arrow(0).onpointerdown(down);
  arrow(0).onpointerup();
  press(0, 'ArrowUp');
  press(0, 'ArrowUp');
  press(0, 'ArrowDown');
  assert.deepEqual([field(0).value, document.activeElement === field(0), heard, sent()], ['0:00.70', true, [], []], 'not while it moves');
  await tick();
  assert.deepEqual([heard, sent()], [[0.7], [[1, 0.7]]]);

  // Held down, it goes on until it is let go.
  arrow(1, true).onpointerdown(down);
  it.run();
  it.run();
  assert.equal(field(1).value, '1:04.70');
  arrow(1, true).onpointerup();
  await tick();
  assert.deepEqual([heard.at(-1), sent().at(-1)], [64.7, [3, 64.7]]);

  // It stays between the lines around it.
  field(0).focus();
  field(0).value = '1:04.95';
  press(0, 'ArrowUp');
  assert.equal(field(0).value, '1:04.99');
  field(0).value = '0:00.02';
  press(0, 'ArrowDown');
  assert.equal(field(0).value, '0:00.00');
  press(2, 'ArrowUp');
  assert.equal(field(2).value, '', 'a line without a time has nothing to move');
});

test('a line that is heard stops after it, and a song that plays goes on', async () => {
  const it = page({ replies: [known], shown: true }), { view, heard, pauses } = it, { press } = times(it);
  view.show(song, TEXT);
  await turn();
  const hear = () => { press(0, 'Enter'); view.follow(0.5, true); };
  hear();
  view.follow(1.9, true);
  assert.equal(pauses.length, 0);
  view.follow(2.05, true);
  assert.equal(pauses.length, 1, 'to the end of the line');
  view.follow(2.05, false);
  // The place the song was at before may still be told once.
  press(0, 'Enter');
  view.follow(50, true);
  view.follow(0.6, true);
  view.follow(2.1, true);
  assert.equal(pauses.length, 2);
  view.follow(2.1, false);
  // Somebody who goes elsewhere or presses play hears the song.
  hear();
  view.follow(66, true);
  view.follow(1, true);
  view.follow(3, true);
  hear();
  view.follow(3, true);
  assert.deepEqual([pauses.length, heard.length], [2, 4]);
});

test('a time the service refuses goes back, and what is being written stays', async () => {
  const it = page({ replies: [known, new Error('Not before the line above'), known], shown: true }), { view, errors } = it, { field } = times(it);
  view.show(song, TEXT);
  await turn();
  field(1).focus();
  field(1).value = '0:00.10';
  view.draw();
  assert.equal(field(1).value, '0:00.10');
  field(1).blur();
  await turn();
  assert.deepEqual([errors, field(1).value], [['Not before the line above'], '1:05.00']);
});

test('the words of the moment are told without tags, and nothing in a pause', async () => {
  const { view } = page({ replies: [known] });
  assert.equal(view.words(1), '');
  view.show(song, TEXT);
  assert.equal(view.words(1), '');
  await turn();
  assert.deepEqual([0.1, 1, 2.1, 30, 66, 67.1].map((at) => view.words(at)), ['', 'Hello there', '', '', 'Again', '']);
  view.show({ id: 'b', status: 'complete' }, TEXT);
  assert.equal(view.words(1), '', 'not those of the song before');

  // A breath between two lines is no pause.
  const near = page({ replies: [{ ...known, lines: [LINES[0], { ...LINES[1], start: 5 }] }] });
  near.view.show(song, TEXT);
  await turn();
  assert.equal(near.view.words(4), 'Hello there');
});

test('a click on a line goes there, but marking or editing words does not', async () => {
  const { $, view, seeks, selection } = page({ replies: [known] });
  view.show(song, TEXT);
  await turn();
  const box = $('song-lyrics'), [, line] = box.children.filter(({ className }) => className === 'sung');
  box.onclick({ target: line });
  box.onclick({ target: {} });
  selection.isCollapsed = false;
  box.onclick({ target: line });
  selection.isCollapsed = true;
  box.isContentEditable = true;
  box.onclick({ target: line });
  assert.deepEqual(seeks, [65]);
});

test('a song is listened to when somebody asks, with its progress', async () => {
  const at = (status, fraction) => ({ ...none, job: { status, progress: { fraction } } });
  const { $, view, calls, tick, errors } = page({ replies: [none, at('running'), at('running', 0.4), { ...known, job: { status: 'complete' } }] });
  view.show(song, TEXT);
  await turn();
  assert.deepEqual([$('lyrics-sync').hidden, $('lyrics-sync').textContent, $('lyrics-save').hidden, $('lyrics-times').hidden, $('timed-lyrics-note').hidden], [false, 'lyrics.sync', true, true, true]);
  $('lyrics-sync').onclick();
  await turn();
  await turn();
  assert.deepEqual(calls.slice(1, 3), ['/api/sessions/a/stems', ['/api/sessions/a/timed-lyrics', {}]]);
  assert.deepEqual([$('lyrics-sync').textContent, $('lyrics-sync').disabled, $('lyrics-stop').hidden], ['lyrics.syncing 40%', true, false]);
  $('lyrics-stop').onclick();
  assert.deepEqual(calls.at(-1), ['/api/sessions/a/stems/cancel', {}]);
  await tick();
  assert.deepEqual([$('lyrics-sync').hidden, $('lyrics-save').hidden, $('lyrics-stop').hidden, $('timed-lyrics-note').hidden, $('lyrics-again').hidden], [true, false, true, false, false], 'what came of it is said');
  assert.deepEqual(errors, []);
});

test('a missing model, a failure and words that were not heard are said', async () => {
  const missing = page({ replies: [none], tools: { asr: {} }, setup() {} });
  missing.view.show(song, TEXT);
  await turn();
  missing.$('lyrics-sync').onclick();
  await turn();
  assert.deepEqual([missing.$('timed-lyrics-note').hidden, missing.$('timed-lyrics-said').textContent, missing.$('lyrics-setup').hidden], [false, 'studio.no_asr', false]);
  assert.equal(missing.calls.length, 2, 'nothing was started');

  const failed = page({ replies: [none, none, { ...none, job: { status: 'failed', error: 'No room' } }] });
  failed.view.show(song, TEXT);
  await turn();
  failed.$('lyrics-sync').onclick();
  await turn();
  await turn();
  assert.deepEqual(failed.errors, ['said: No room']);

  // A voice under the music may be heard once it is alone; after that nothing better can be told.
  for (const [track, words] of [['mix', 'lyrics.unheard.mix'], ['vocals', 'lyrics.unheard']]) {
    const before = { ...none, source: track }, unheard = page({ replies: [before, before, { ...before, track, job: { status: 'complete' } }] });
    unheard.view.show(song, TEXT);
    await turn();
    unheard.$('lyrics-sync').onclick();
    await turn();
    await turn();
    assert.equal(unheard.$('timed-lyrics-said').textContent, words);
    assert.equal(unheard.$('lyrics-setup').hidden, true);
    unheard.$('lyrics-show').onclick();
    assert.deepEqual([unheard.$('lyrics-show').hidden, unheard.$('lyrics-times').hidden], [false, false], 'every line can be given a time by hand');
  }
});

test('songs without lyrics or sound are not asked about, and an answer that comes late is dropped', async () => {
  const { $, view, calls, text } = page({ replies: [known] });
  view.show(null, '');
  view.show({ id: 'b', status: 'running' }, TEXT);
  view.show({ id: 'c', status: 'complete' }, '', 'No lyrics');
  assert.deepEqual([calls.length, text(), $('lyrics-sync').hidden], [0, 'No lyrics', true]);
  view.show(song, TEXT);
  view.show({ id: 'd', status: 'complete' }, 'Other');
  await turn();
  assert.equal(text(), 'Other');
  assert.equal(calls.length, 2);

  const written = page({ replies: [{ ...none, source: null }] });
  written.view.show(song, TEXT);
  await turn();
  assert.equal(written.$('lyrics-sync').hidden, true, 'a score alone has no singing');
});

test('the file is saved with the words of the service, and words being written are left alone', async () => {
  const { $, view, saved, document, text } = page({ replies: [known] });
  view.show(song, TEXT);
  await turn();
  await $('lyrics-save').onclick();
  await turn();
  assert.deepEqual(saved.map(([words, { id }]) => [words, id]), [['[00:00.50]Hello there', 'a']]);
  document.activeElement = $('song-lyrics');
  view.show(song, 'Written since');
  assert.equal(text(), TEXT);
});

test('a line stays until the next one begins, and is gone in a pause', async () => {
  const lines = [...LINES, { row: 4, text: 'Nobody sang this', start: 67.5, end: 70 }], { view } = page({ replies: [{ ...known, lines }] });
  view.show(song, TEXT);
  await turn();
  await turn();
  assert.deepEqual({ ...view.line(1) }, { text: 'Hello there', start: 0.5, end: 2 });
  assert.equal(view.line(30), null);
  assert.deepEqual({ ...view.line(67.2) }, { text: 'Again', start: 65, end: 67.5 });
  assert.equal(view.words(67.2), 'Again');
});

test('the lyrics of a song that follows are put in time before it plays, once', async () => {
  const asked = page({ replies: [none, { ...none, job: { status: 'running' } }, known] }), done = asked.view.ahead('b');
  for (let i = 0; i < 6; i++) await asked.tick();
  assert.equal(await done, '');
  assert.deepEqual(asked.calls.slice(0, 3).map((call) => Array.isArray(call) ? call[0] + ' started' : call), ['/api/sessions/b/timed-lyrics', '/api/sessions/b/stems', '/api/sessions/b/timed-lyrics started']);
  const there = page({ replies: [known] });
  assert.equal(await there.view.ahead('b'), '');
  assert.equal(there.calls.length, 1, 'what is kept with the song is not made again');
  const words = page({ replies: [{ ...none, sung: 0 }] });
  assert.equal(await words.view.ahead('b'), '');
  assert.equal(words.calls.length, 1, 'a song without words has nothing to hear');
  const missing = page({ replies: [none], tools: { asr: {} } });
  assert.match(await missing.view.ahead('b'), /\S/);
  assert.ok(!missing.calls.some(Array.isArray), 'nothing is begun without a recognizer');
});
