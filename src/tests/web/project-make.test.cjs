// Which models the editor offers for what is made on its timeline.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const web = path.resolve(__dirname, '../../web');
const url = (text) => 'data:text/javascript;base64,' + Buffer.from(text).toString('base64');
const stub = {'/i18n.js': 'export const t = (key) => key, serverText = (text) => text;', '/pictures.js': 'export const size = String;', '/project-edit.js': fs.readFileSync(path.join(web, 'project-edit.js'), 'utf8')};
const make = import(url(Object.entries(stub).reduce((text, [name, body]) => text.replace(`"${name}"`, JSON.stringify(url(body))), fs.readFileSync(path.join(web, 'project-make.js'), 'utf8'))));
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
