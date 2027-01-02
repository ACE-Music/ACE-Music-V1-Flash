// Playlists and albums in the library: which lie above the songs, and the order of their songs.
const assert = require('node:assert/strict');
const test = require('node:test');

const { page, read, WORDS } = require('./modules.cjs');

const nodes = new Map();
const node = (tag = 'div') => {
  const heard = {};
  return {
    tag, dataset: {}, children: [], style: {}, heard,
    append(...more) { this.children.push(...more); }, replaceChildren(...more) { this.children = more; }, before() {}, insertAdjacentHTML() {}, setAttribute() {},
    addEventListener(name, work) { heard[name] = work; },
  };
};
globalThis.document = {
  createElement: node, querySelector: () => node(),
  getElementById: (id) => { if (!nodes.has(id)) nodes.set(id, node()); return nodes.get(id); },
};
globalThis.requestAnimationFrame = (work) => work();

const load = page({
  '/i18n.js': WORDS, '/ask.js': 'export const entered = async () => null;', '/numbers.js': 'export const minutes = String;',
  '/albums-art.js': 'export const draw = () => {}, nearest = () => "night", PRINTS = ["night", "rock"];',
  '/dom.js': 'export const $ = (id) => document.getElementById(id), el = (tag, changes = {}, ...inside) => { const node = Object.assign(document.createElement(tag), changes); node.append(...inside.filter((one) => one != null && one !== false)); return node; };',
});
const LISTS = [
  { id: 'p', name: 'Rain', songs: ['a'] },
  { id: 'q', name: 'City Lights', artist: 'South Bank', album: true, songs: ['a', 'b', 'c'] },
];

async function library(opened = '') {
  const { Albums } = await load('albums.js'), done = [];
  nodes.clear();
  const albums = new Albums({ lists: () => LISTS, opened: () => opened, change: async (...what) => { done.push(what); }, open() {}, problem(text) { throw new Error(text); }, dragged: 'song' });
  return { albums, done, list: nodes.get('history-list') };
}

test('albums lie first, and the search finds a name or an artist', async () => {
  const { albums } = await library(), names = (row) => row?.children.map((tile) => tile.title) ?? null;
  assert.deepEqual(names(albums.shelf()), ['City Lights', 'Rain']);
  assert.deepEqual(names(albums.shelf({ query: 'south' })), ['City Lights']);
  assert.equal(albums.shelf({ query: 'nothing' }), null);
  assert.equal(albums.shelf({ kind: 'video' }), null, 'they hold songs alone');
  assert.equal((await library('q')).albums.shelf(), null, 'one of them is open');
});

/** Three songs in a list that can be moved. */
function songs(list) {
  const rows = ['a', 'b', 'c'].map((session) => ({ dataset: { session } }));
  const put = (row, at) => { rows.splice(rows.indexOf(row), 1); rows.splice(at(), 0, row); };
  for (const row of rows) Object.assign(row, {
    closest: () => row, focus() {}, getBoundingClientRect: () => ({ top: 0, height: 40 }),
    after: (other) => put(other, () => rows.indexOf(row) + 1), before: (other) => put(other, () => rows.indexOf(row)),
  });
  const beside = (step) => ({ get() { return rows[rows.indexOf(this) + step] ?? null; } });
  for (const row of rows) Object.defineProperties(row, { nextSibling: beside(1), previousSibling: beside(-1), nextElementSibling: beside(1), previousElementSibling: beside(-1) });
  list.querySelectorAll = () => rows;
  list.insertBefore = (row, next) => put(row, () => next ? rows.indexOf(next) : rows.length);
  const fire = (name, target, more = {}) => list.heard[name]({ target, preventDefault() {}, dataTransfer: {}, ...more });
  return { rows: [...rows], fire, order: () => rows.map((row) => row.dataset.session).join('') };
}

test('a song that is dragged to another place stays there, and one let go elsewhere goes back', async () => {
  const { done, list } = await library('q'), { rows: [a, , c], fire, order } = songs(list);
  fire('dragstart', a);
  fire('dragover', c, { clientY: 30 });
  assert.equal(order(), 'bca');
  fire('drop', a);
  fire('dragend', a);
  assert.deepEqual(done, [['order_playlist', { id: 'q', songs: ['b', 'c', 'a'] }]]);
  fire('dragstart', a);
  fire('dragover', c, { clientY: 5 });
  assert.equal(order(), 'bac');
  fire('dragend', a);
  assert.deepEqual([order(), done.length], ['bca', 1]);
});

test('Alt and the arrow keys move a song, and songs of the whole library stay where they are', async () => {
  const { done, list } = await library('q'), { rows: [a, b], fire, order } = songs(list);
  fire('keydown', b, { key: 'ArrowUp', altKey: true });
  fire('keydown', b, { key: 'ArrowUp', altKey: true });
  assert.deepEqual([order(), done.length], ['bac', 1]);
  fire('keydown', a, { key: 'ArrowDown' });
  assert.equal(order(), 'bac');
  const whole = await library(), there = songs(whole.list);
  there.fire('keydown', there.rows[0], { key: 'ArrowDown', altKey: true });
  there.fire('dragstart', there.rows[0]);
  there.fire('dragover', there.rows[2], { clientY: 30 });
  assert.deepEqual([there.order(), whole.done.length], ['abc', 0]);
});

test('a playlist goes on with its next song, in its own order', () => {
  const text = read('app.js').match(/^function playOn\(\) \{[\s\S]*?^\}/m)[0], played = [];
  const run = (following, active) => new Function('collections', 'following', 'active', 'openSong', `${text} playOn();`)({ playlists: LISTS }, following, active && { id: active }, (...what) => played.push(what));
  run('q', 'a'); run('q', 'c'); run('', 'a'); run('q', 'z'); run('q', null);
  assert.deepEqual(played, [['b', true]]);
});
