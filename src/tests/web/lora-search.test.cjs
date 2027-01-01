// LoRAs found on Hugging Face, in the window that loads one: what is listed, when somebody is
// asked, and that a download ends in the form with its trigger word.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = (name) => fs.readFileSync(path.resolve(__dirname, '../../web', name), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '');
const MINE = { repository: 'maker/warm-lora', file: 'best/adapter_model.safetensors', model: 'flash', slot: 'dit_lora', trigger: 'wrm', path: '/models/lora/maker/warm-lora/best/adapter_model.safetensors' };
const FOUND = { loras: [{ repository: 'a/rock-lora', downloads: 1200 }, { repository: 'b/jazz-lora', downloads: 7 }] };
const FILES = { repository: 'a/rock-lora', trigger: 'rck', files: [{ file: 'rock.safetensors', bytes: 9e6 }, { file: 'old/rock.safetensors', bytes: 8e6 }] };
const idle = { installed: [], install: null };
const busy = (done, checking = false) => ({ installed: [], install: { ...FILES, file: 'rock.safetensors', status: 'running', bytes: checking ? 0 : 9e6, bytes_done: done, checking } });

function page(replies = {}) {
  const nodes = new Map(), asked = [], used = [];
  const element = () => ({ children: [], classList: { add(name) { this[name] = true; }, remove(name) { delete this[name]; } },
    append(...list) { this.children.push(...list); }, replaceChildren(...list) { this.children = list; } });
  const $ = (id) => { if (!nodes.has(id)) nodes.set(id, { value: '', ...element() }); return nodes.get(id); };
  const ctx = vm.createContext({ document: { getElementById: $, createElement: element }, setTimeout: (next) => setImmediate(next), Intl, language: 'en',
    size: (bytes) => `${bytes / 1e6} MB`, t: (key, values) => key + (values ? ` ${Object.values(values).join(' ')}` : ''), serverText: (text) => `said: ${text}` });
  vm.runInContext(`{${read('steady.js')}\n${read('lora-search.js').replace(/^const \$ = .*$/m, 'const $ = (id) => document.getElementById(id);')}\nObject.assign(globalThis, {LoraSearch, repositoryOf, loraName});}`, ctx);
  const answers = { '/api/loras': [idle], '/api/loras/search': [FOUND], ...replies };
  const finder = new ctx.LoraSearch({ use: (one) => used.push(one), ask: async (url, body) => {
    asked.push(body ? [url, JSON.parse(JSON.stringify(body))] : url);
    const queue = answers[url], answer = queue.length > 1 ? queue.shift() : queue[0];
    if (answer instanceof Error) throw answer;
    return answer;
  } });
  const words = (node) => typeof node === 'string' ? node : [node.textContent, ...(node.children || []).map(words)].filter(Boolean).join(' ');
  return { $, ctx, finder, asked, used, rows: () => $('lora-found').children.map(words), row: (n) => $('lora-found').children[n], note: () => $('lora-found-note').textContent };
}
const refused = (message, status) => Object.assign(new Error(message), { status });

test('every part of the page that the module uses is there once', () => {
  const html = fs.readFileSync(path.resolve(__dirname, '../../web/index.html'), 'utf8');
  for (const [, id] of read('lora-search.js').matchAll(/\$\("([^"]+)"\)/g)) assert.equal(html.split(`id="${id}"`).length, 2, id);
});

test('a repository is told apart from words, and a LoRA has the name the program gives it', () => {
  const { ctx } = page();
  for (const text of ['a/rock-lora', ' https://huggingface.co/a/rock-lora/tree/main ']) assert.equal(ctx.repositoryOf(text), 'a/rock-lora');
  for (const text of ['rock', 'hip hop / rap', '']) assert.equal(ctx.repositoryOf(text), '');
  assert.equal(ctx.loraName({ repository: 'a/rock', file: 'adapter_model.safetensors' }), 'rock');
  assert.equal(ctx.loraName({ repository: 'a/rock', file: 'best/adapter_model.safetensors' }), 'best');
  assert.equal(ctx.loraName({ repository: 'a/rock', file: 'best/loud.safetensors' }), 'loud');
});

test('Hugging Face is asked once, when somebody searches, and typing asks nobody', async () => {
  const { $, finder, asked, rows, note } = page({ '/api/loras': [{ ...idle, installed: [MINE] }] });
  await finder.start();
  assert.deepEqual([asked, rows()], [['/api/loras'], ['best lora.here']]);
  await $('lora-search').onfocus();
  await $('lora-search').onfocus();
  assert.deepEqual(asked, ['/api/loras', '/api/loras/search']);
  assert.deepEqual(rows(), ['best lora.here', 'rock-lora a ↓ 1,200', 'jazz-lora b ↓ 7']);
  const type = (text) => { $('lora-search').value = text; $('lora-search').oninput(); return rows(); };
  assert.deepEqual(type('JAZZ lora'), ['jazz-lora b ↓ 7']);
  assert.deepEqual(type('warm'), ['best lora.here']);
  assert.deepEqual([type('polka'), note()], [[], 'language_providers.nothing']);
  // One that the list does not have can be named.
  assert.deepEqual([type('c/new-one'), note()], [['new-one c'], '']);
  assert.deepEqual(type('a/rock-lora'), ['rock-lora a ↓ 1,200']);
  assert.equal(asked.length, 2);
});

test('a file is checked, downloaded and put into the form with its trigger word', async () => {
  const done = { ...MINE, repository: 'a/rock-lora', file: 'rock.safetensors', slot: 'lora', trigger: 'rck', path: '/rock.safetensors' };
  const files = '/api/loras/files?repository=a%2Frock-lora';
  const { $, finder, asked, used, rows, row, note } = page({ [files]: [FILES],
    '/api/loras': [idle, busy(0, true), busy(3e6), { installed: [done], install: { ...busy(9e6).install, status: 'complete', done } }] });
  const shown = [];
  Object.defineProperty($('lora-fetched'), 'value', { set: (value) => shown.push(value) });
  await finder.start();
  await $('lora-search').onfocus();
  await row(0).onclick();
  assert.match(rows()[1], /^rock\.safetensors pictures\.install 9 MB old\/rock\.safetensors pictures\.install 8 MB a\/rock-lora ↗$/);
  await row(1).children[0].onclick();
  assert.deepEqual(asked.filter((one) => Array.isArray(one)), [['/api/loras', { install: { repository: 'a/rock-lora', file: 'rock.safetensors' } }]]);
  assert.deepEqual(shown, [0, 1 / 3]);
  assert.deepEqual(used, [done]);
  assert.equal(note(), 'lora.trigger rck');
  assert.equal($('lora-fetch').hidden, true);
  assert.equal(row(0).ariaCurrent, 'true');
  // The same file below its repository is used from here now, and not downloaded again.
  assert.match(rows()[2], /^rock\.safetensors prompts\.use old\/rock\.safetensors pictures\.install/);
  await row(2).children[0].onclick();
  assert.deepEqual([used.length, asked.filter((one) => Array.isArray(one)).length], [2, 1]);
});

test('a LoRA that does not fit says why, and nothing is put into the form', async () => {
  const failed = { installed: [], install: { ...busy(0).install, status: 'failed', error: 'no target' } };
  const { $, finder, used, note } = page({ '/api/loras': [idle, busy(0, true), failed, { ...failed, install: { ...failed.install, status: 'cancelled' } }] });
  await finder.start();
  await finder.get('a/rock-lora', 'rock.safetensors');
  assert.deepEqual([note(), used, $('lora-found-note').classList.error], ['said: no target', [], true]);
  await finder.get('a/rock-lora', 'rock.safetensors');
  assert.deepEqual([note(), used], ['', []]);
});

test('a download that runs is shown when the window opens, and is not followed after it closed', async () => {
  const running = page({ '/api/loras': [busy(3e6), { installed: [MINE], install: { ...busy(9e6).install, status: 'complete', done: MINE } }] });
  await running.finder.start();
  assert.deepEqual(running.used, [MINE]);
  // One that ended before the window opened is only in the list.
  const over = page({ '/api/loras': [{ installed: [MINE], install: { status: 'complete', file: 'x', repository: 'a/b', done: MINE } }] });
  await over.finder.start();
  assert.deepEqual([over.used, over.rows()], [[], ['best lora.here']]);
  const closed = page({ '/api/loras': [busy(3e6)] });
  const following = closed.finder.start();
  closed.finder.leave();
  await following;
  assert.equal(closed.asked.length, 1);
});

test('a hub that does not answer is told, and is asked again with the next search', async () => {
  const files = '/api/loras/files?repository=a%2Frock-lora';
  const { $, finder, rows, note, row } = page({ '/api/loras/search': [refused('Could not reach it', 400), FOUND], [files]: [refused('HTTP 401', 400)] });
  await finder.start();
  await $('lora-search').onfocus();
  assert.equal(note(), 'said: Could not reach it');
  await $('lora-search').onfocus();
  assert.deepEqual([rows().length, note()], [2, '']);
  await row(0).onclick();
  assert.deepEqual([rows().length, note()], [2, 'said: HTTP 401']);
  const old = page({ '/api/loras': [refused('not found', 404)] });
  await old.finder.start();
  assert.equal(old.note(), 'settings.upstream');
});
