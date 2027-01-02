// What the cover window shows in each state, without a browser or a picture model.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { WORDS, page } = require('./modules.cjs');

const root = path.resolve(__dirname, '../../..');
const load = page({ '/i18n.js': WORDS, '/video-models.js': 'export class VideoModels{}', '/clip-frames.js': 'export class ClipFrames{}',
  '/style-guide.js': 'export const looksOnly=()=>false,styleGuide=()=>({});' });
const module_ = load('pictures.js');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('the window offers the next step that is possible', async () => {
  const { stage } = await module_;
  const overview = { supported: true, engine: true, models: [{ installed: true }], install: null };
  const idle = { status: 'idle' };
  assert.equal(stage(overview, idle), 'ready');
  assert.equal(stage({ ...overview, models: [{ installed: true, video: {} }] }, idle), 'install', 'a video model draws no covers');
  assert.equal(stage(overview, { status: 'waiting' }), 'drawing');
  assert.equal(stage({ ...overview, engine: false }, idle), 'install');
  assert.equal(stage({ ...overview, models: [{ installed: false }] }, idle), 'install');
  assert.equal(stage({ ...overview, install: { status: 'running' } }, idle), 'installing');
  assert.equal(stage({ ...overview, install: { status: 'failed' } }, idle), 'ready');
  // A new engine version arrives beside the one in use, which goes on drawing.
  assert.equal(stage({ ...overview, install: { status: 'running', version: 'master-2' } }, idle), 'ready');
  assert.equal(stage({ ...overview, supported: false }, idle), 'unsupported');
  // A clip can come from a service, on a computer that cannot draw at all.
  const bare = { ...overview, supported: false, engine: false };
  assert.equal(stage(bare, idle, { ready: true }), 'ready');
  assert.equal(stage(bare, idle, { ready: false }), 'models');
  assert.equal(stage(bare, { status: 'drawing' }, { ready: true }), 'drawing');
});

test('weights without their engine are not downloaded again', async () => {
  const { waiting } = await module_;
  const models = [{ id: 'a', installed: true }, { id: 'b' }, { id: 'mine', installed: true, own: true }];
  assert.equal(waiting({ engine: false, model: 'a', models }).id, 'a');
  for (const state of [{ engine: true, model: 'a' }, { engine: false, model: 'b' }, { engine: false, model: 'mine' }]) assert.equal(waiting({ ...state, models }), undefined);
});

test('sizes read as the hub writes them', async () => {
  const { size } = await load('numbers.js');
  assert.equal(size(5293871164), '5.3 GB');
  assert.equal(size(48797770), '49 MB');
});

const catalog = JSON.parse(read('src/crates/acemusic/assets/pictures.json'));

test('every image model can be found by its words, its use and its license', async () => {
  const { offered } = await module_;
  const models = Object.entries(catalog.models).map(([id, model]) => {
    const { about, ...family } = catalog.families[model.family];
    return { id, ...model, ...family, description: about };
  });
  const names = (query) => offered(models, query).map(([model]) => model.family);
  assert.equal(names('').length, Object.keys(catalog.families).length, 'one row a family, whatever its sizes');
  assert.equal(names('')[0], 'flux2-klein', 'the recommended one is first');
  assert.ok(names('flux').length >= 8);
  assert.deepEqual(names('ANIME non-commercial'), ['anima', 'anima-turbo']);
  assert.deepEqual(names('nothing like this'), []);
});

test('an update check offers the newest engine and the recommended one, never one that is installed', async () => {
  const { newer } = await module_;
  const found = ['master-3', 'master-2', 'master-1'].map((version) => ({ version }));
  const offer = (installed) => newer(found, installed, 'master-1').map((item) => item.version);
  assert.deepEqual(offer([]), ['master-3', 'master-1']);
  assert.deepEqual(offer(['master-1']), ['master-3']);
  assert.deepEqual(offer(['master-1', 'master-3']), []);
  assert.deepEqual(offer(['external']), []);
  assert.deepEqual(newer(undefined, [], 'master-1'), []);
});

test('every ability and style of the service has its words, and a sample', () => {
  const texts = read('src/web/i18n.js'), setup = read('src/desktop/launcher/strings.js');
  for (const { tags } of Object.values(catalog.families)) {
    for (const tag of tags) assert.ok(setup.includes(`"models.cap.${tag}"`), tag);
  }
  const { styles } = JSON.parse(read('src/crates/acemusic/assets/picture-scenes.json'));
  for (const style of Object.keys(styles)) assert.ok(texts.includes(`"pictures.style.${style}"`), style);
  assert.ok(fs.statSync(path.join(root, 'src/web/pictures-styles.jpg')).size < 200_000);
});

test('a clip without room beside the music models is made again when they may be closed', async () => {
  const nodes = new Map(), node = () => new Proxy({ value: '', textContent: '', hidden: false, style: {}, dataset: {}, children: [], classList: { toggle() {} } }, {
    get: (own, key) => key in own ? own[key] : key === 'querySelector' ? node : () => null });
  globalThis.fakeNode = (id) => { if (!nodes.has(id)) nodes.set(id, node()); return nodes.get(id); };
  globalThis.roomSaid = []; globalThis.roomAnswer = true;
  const { Pictures } = await page({ '/i18n.js': WORDS, '/dom.js': 'export const DESKTOP = false, $ = globalThis.fakeNode;',
    '/ask.js': 'export const confirmed = async (said) => { globalThis.roomSaid.push(said); return globalThis.roomAnswer; };',
    '/video-models.js': 'export class VideoModels{}', '/clip-frames.js': 'export class ClipFrames{}', '/style-guide.js': 'export const looksOnly=()=>false,styleGuide=()=>({close(){}});' })('pictures.js');
  const sent = [], problems = [], later = () => new Promise((done) => setTimeout(done));
  let looked = 0, state = { status: 'waiting', pictures: [] };
  const window_ = Object.assign(Object.create(Pictures.prototype), { id: 'song', video: true, overview: {}, maker: { lengths: [], show() {} }, frames: { body: {}, take() {} },
    song: { status: 'idle', pictures: [] }, problem: (said, retry) => problems.push([said, retry]), closed: () => { looked += 1; }, showStyles() {}, showList() {}, follow() {},
    ask: async (path, body) => { if (body) sent.push(body); return state; } });
  const turn = async (next) => { state = window_.song = next; window_.show(); await later(); };
  await window_.act(() => window_.draw());
  assert.ok(!('close_music' in sent[0]));
  // The engine ran out of memory: a question, not a fault to report. With a yes it is ordered again.
  state = { status: 'waiting', pictures: [] };
  window_.song = { status: 'idle', pictures: [], error: 'No room', can_close_music: true };
  window_.show();
  await later();
  assert.deepEqual([globalThis.roomSaid, problems, sent.length, sent[1]?.close_music], [['clips.close_music'], [], 2, true]);
  // The page looks at the models once, when they have been closed.
  assert.equal(looked, 0);
  await turn({ status: 'drawing', pictures: [], progress: 0, done: 0, total: 1, kind: 'video' });
  await turn({ status: 'drawing', pictures: [], progress: 0.5, done: 0, total: 1, kind: 'video' });
  assert.equal(looked, 1);
  // What else goes wrong is reported as before.
  await turn({ status: 'idle', pictures: [], error: 'Broken' });
  assert.deepEqual([problems.map(([said]) => said), globalThis.roomSaid.length], [['clips.failed Broken'], 1]);
});
