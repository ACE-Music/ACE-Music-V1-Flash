// Which models the editor offers for what is made on its timeline.
const assert = require('node:assert/strict');
const test = require('node:test');
const { WORDS, page } = require('./modules.cjs');

const load = page({'/i18n.js': WORDS}), make = load('project-make.js');
const picture = (id, more = {}) => ({id, name: id, ...more}), video = (id, more = {}) => ({id, name: id, video: {seconds: 5, lengths: [5, 8]}, ...more});
const ids = (list) => list.map(({id, usable}) => usable ? id : `${id}?`);

test('models that are not installed or wait for a key are offered after those that are ready', async () => {
  const {choices} = await make;
  const models = [picture('big'), picture('mine', {installed: true}), picture('good', {recommended: true}), video('film'), video('sent', {online: true}), video('keyed', {online: true, installed: true})];
  const overview = {supported: true, engine: true, models};
  assert.deepEqual(ids(choices('picture', {}, overview)), ['mine', 'good?', 'big?']);
  assert.deepEqual(ids(choices('video', {}, overview)), ['keyed', 'film?', 'sent?']);
  assert.deepEqual(choices('video', {}, overview)[0].lengths, [5, 8]);
  // Where a clip takes too long, what runs online comes first.
  assert.deepEqual(ids(choices('video', {}, {...overview, slow_video: true})), ['keyed', 'sent?', 'film?']);
  // Installed, but nothing to run it with yet; and a computer that cannot run any.
  assert.deepEqual(ids(choices('picture', {}, {...overview, engine: false})), ['good?', 'big?', 'mine?']);
  assert.deepEqual(ids(choices('picture', {}, {...overview, supported: false})), []);
  assert.deepEqual(ids(choices('speech', {speech: [{id: 'voice'}]}, null)), ['voice']);
  assert.deepEqual(choices('picture', null, null), []);
});

test('a blank line begins the next clip', async () => {
  const {partsOf} = await make;
  assert.deepEqual(partsOf('One\nline\n\n  \nTwo\n'), ['One\nline', 'Two']);
});

test('the window of models has one entry for each family, and finds one by what it is good at', async () => {
  const {families, matching} = await load('project-models.js');
  const list = [{id: 'a-4', family: 'a', title: 'Alpha', variant: '4-bit', name: 'Alpha · 4-bit', description: 'Paints letters', group: 'here'}, {id: 'a-8', family: 'a', title: 'Alpha', variant: '8-bit', name: 'Alpha · 8-bit', group: 'here'}, {id: 'b', family: 'b', title: 'Beta', variant: '8-bit', name: 'Beta · 8-bit', license: 'MIT', group: 'more'}];
  const all = families(list);
  assert.deepEqual(all.map(({title, items}) => [title, items.length]), [['Alpha', 2], ['Beta · 8-bit', 1]]);
  assert.deepEqual(matching(all, 'LETTERS alpha').map(({title}) => title), ['Alpha']);
  assert.deepEqual(matching(all, 'mit').length, 1);
  assert.deepEqual(matching(all, 'nothing'), []);
});

test('clips without room beside the music models are made again after one question', async () => {
  let agreed = true;
  globalThis.sessionStorage = globalThis.localStorage = {getItem: () => null, setItem() {}};
  globalThis.roomAsked = () => agreed;
  const {Maker} = await page({'/i18n.js': WORDS, '/ask.js': 'export const confirmed = async (said) => { (globalThis.roomSaid ||= []).push(said); return globalThis.roomAsked(); };'})('project-make.js');
  const maker = new Maker({lanes: {nodes: []}, selected: new Set(), panel: {facts() {}}, fail(error) { throw error; }}), ordered = [], said = globalThis.roomSaid = [];
  const job = (clip, state, can) => ({clip, state, ...can && {can_close_music: true}});
  let jobs = [];
  maker.ask = async () => ({jobs});
  maker.order = async (body) => { ordered.push(body); };
  const look = async (...now) => { jobs = now; maker.take(now); await new Promise((done) => setTimeout(done)); };
  // One that had failed before the page was opened is no news.
  await look(job('a', 'failed', true));
  await look(job('a', 'failed', true), job('b', 'waiting'), job('c', 'waiting'), job('d', 'waiting'));
  await look(job('a', 'failed', true), job('b', 'failed', true), job('c', 'waiting'), job('d', 'failed'));
  assert.deepEqual(said, ['clips.close_music']);
  assert.deepEqual(ordered, [{items: [{clip: 'a'}, {clip: 'b'}], close_music: true}]);
  // Without a yes nothing is made, and it is asked once.
  agreed = false;
  await look(job('c', 'failed', true));
  await look(job('c', 'failed', true), job('e', 'waiting'));
  assert.deepEqual([said.length, ordered.length], [2, 1]);
});

test('a download is over when the service says so, not when one answer is missing', async (context) => {
  const {Maker} = await make, running = {install: {status: 'running', model: 'film'}}, body = {isConnected: true};
  const answers = [{ok: true, json: async () => running}, {ok: false, json: async () => ({error: 'starting'})}, new Error('offline'), {ok: true, json: async () => ({install: {status: 'done'}})}];
  let asked = 0, done = 0;
  context.mock.timers.enable({apis: ['setTimeout']});
  const before = globalThis.fetch;
  globalThis.fetch = async () => { asked++; const answer = answers.shift(); if (answer instanceof Error) throw answer; return answer; };
  const tab = Object.assign(Object.create(Maker.prototype), {kind: 'video', ready: {music: {ready: true}}, overview: running, editor: {panel: {tab: 'make'}}, tab: () => { done++; }});
  try {
    tab.follow(body);
    for (const over of [0, 0, 0, 1]) {
      context.mock.timers.tick(700);
      for (let n = 0; n < 8; n++) await Promise.resolve();
      assert.equal(done, over);
    }
    assert.equal(asked, 4);
    // What was known of the models stays when they cannot be asked for.
    globalThis.fetch = async () => { throw new Error('offline'); };
    Object.assign(tab, {ask: async () => ({}), editor: {}});
    await tab.load();
    assert.deepEqual(tab.overview, {install: {status: 'done'}});
  } finally { globalThis.fetch = before; }
});
