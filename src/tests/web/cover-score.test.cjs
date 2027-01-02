// The score of a cover out of a file with notes: seen and heard, with the track that is sung.
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { WEB, WORDS, page } = require('./modules.cjs');

globalThis.ABCJS = require(path.join(WEB, 'vendor/abcjs-basic-min.js'));
globalThis.ResizeObserver ||= class { observe() {} };
globalThis.devicePixelRatio ||= 1;
globalThis.Option = class { constructor(text, value, usual, selected) { Object.assign(this, { text, value: String(value), selected }); } };

const ABC = 'X:1\nM:4/4\nL:1/4\nQ:1/4=120\nK:C\n"C"C D E F|G4|\n';
const sent = [];
const SEND = 'export const send = (...request) => globalThis.sent(...request);';
globalThis.sent = async (address, body, { headers }) => {
  sent.push([address, body.name, headers['Content-Type']]);
  return { json: async () => ({ title: '', abc: ABC, seconds: 4, lyrics: 'la', parts: [{ name: 'Piano', notes: 9 }, { name: '', notes: 5 }], part: 1 }) };
};
const load = page({ '/i18n.js': WORDS, '/request.js': SEND, '/numbers.js': 'export const clock = (seconds) => String(Math.floor(seconds));' });

async function card() {
  const { CoverScore } = await load('cover-score.js'), told = [], handlers = {};
  const canvas = { clientWidth: 0, clientHeight: 0, addEventListener: (type, handler) => { handlers[type] = handler; }, getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 40 }) };
  const parts = { canvas, output: {}, '.glyph': {} }, tracks = { replaceChildren(...options) { this.options = options; } };
  const node = { querySelector: (name) => parts[name] }, row = { querySelector: () => tracks };
  const it = new CoverScore(node, row, { choose: (part) => told.push(part), hearing: () => told.push('hearing'), failed: assert.fail });
  return { it, node, row, tracks, told, handlers, parts };
}

test('files with notes are told from sound', async () => {
  const { isNotes } = await load('cover-score.js');
  assert.deepEqual(['a.mid', 'a.MIDI', 'a.kar', 'a.mxl', 'a.musicxml', 'a.xml', 'a.mp3', 'mid.wav', 'a.abc'].map((name) => isNotes({ name })),
    [true, true, true, true, true, true, false, false, false]);
});

test('a file is read by the service, and again for another track', async () => {
  const { readNotes } = await load('cover-score.js'), file = { name: 'My song.mid' };
  const cover = await readNotes(file);
  assert.deepEqual([cover.title, cover.abc, cover.seconds, cover.lyrics, cover.id, cover.direct], ['My song', ABC, 4, 'la', null, false]);
  assert.deepEqual(cover.notes, { file, parts: [{ name: 'Piano', notes: 9 }, { name: '', notes: 5 }], part: 1 });
  await readNotes(file, 0);
  assert.deepEqual(sent, [['/api/score', 'My song.mid', 'application/octet-stream'], ['/api/score?part=0', 'My song.mid', 'application/octet-stream']]);
});

test('the card shows the score and its tracks, and nothing for a song of the library', async () => {
  const { it, node, row, tracks, told } = await card(), { readNotes } = await load('cover-score.js');
  it.show(await readNotes({ name: 'a.mid' }));
  assert.deepEqual([node.hidden, row.hidden], [false, false]);
  assert.deepEqual(tracks.options.map(({ text, value, selected }) => [text, value, selected]), [['Piano', '0', false], ['reference.track.number 2', '1', true]]);
  assert.equal(it.strip.model.limit, 4);
  tracks.value = '0';
  tracks.onchange();
  assert.deepEqual(told, [0]);
  // A pasted score has no tracks to choose from.
  it.show({ id: null, abc: ABC });
  assert.deepEqual([node.hidden, row.hidden], [false, true]);
  for (const cover of [{ id: '1', abc: ABC }, { id: null, abc: '' }, null]) {
    it.show(cover);
    assert.deepEqual([node.hidden, row.hidden, it.strip.model], [true, true, null]);
  }
});

test('a click moves to its place and changes no note', async () => {
  const { it, handlers, parts } = await card();
  it.show({ id: null, abc: ABC });
  it.strip.draw = () => {};
  it.strip.duration = 4;
  handlers.pointerdown({ clientX: 50, clientY: 3 });
  assert.deepEqual([it.strip.position, parts.output.textContent, it.strip.edited], [2, '2', false]);
  // The same cover shown again goes on where it is.
  it.show({ id: null, abc: ABC });
  assert.equal(it.strip.position, 2);
});

test('what is sung stands out from the chords', async () => {
  const { it } = await card();
  it.show({ id: null, abc: ABC });
  const colors = (sung) => new Set(it.strip.model.notes.filter((note) => (note.startChar >= 0) === sung).map((note) => it.strip.color(note)));
  assert.deepEqual([colors(true).size, colors(false).size], [1, 1]);
  assert.notDeepEqual(colors(true), colors(false));
});
