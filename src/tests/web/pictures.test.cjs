// What the cover window shows in each state, without a browser or a picture model.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '../../..');
const source = fs.readFileSync(path.join(root, 'src/web/pictures.js'), 'utf8')
  .replace(/from "\/i18n\.js"/, 'from "data:text/javascript,export const t=(k)=>k,serverText=(x)=>x,language=%27en%27;"');
const module_ = import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('the window offers the next step that is possible', async () => {
  const { stage } = await module_;
  const overview = { supported: true, engine: true, models: [{ installed: true }], install: null };
  const idle = { status: 'idle' };
  assert.equal(stage(overview, idle), 'ready');
  assert.equal(stage(overview, { status: 'waiting' }), 'drawing');
  assert.equal(stage({ ...overview, engine: false }, idle), 'install');
  assert.equal(stage({ ...overview, models: [{ installed: false }] }, idle), 'install');
  assert.equal(stage({ ...overview, install: { status: 'running' } }, idle), 'installing');
  assert.equal(stage({ ...overview, install: { status: 'failed' } }, idle), 'ready');
  assert.equal(stage({ ...overview, supported: false }, idle), 'unsupported');
});

test('sizes read as the hub writes them', async () => {
  const { size } = await module_;
  assert.equal(size(5293871164), '5.3 GB');
  assert.equal(size(48797770), '49 MB');
});

test('every model and style of the service has a name on the page, and a sample', () => {
  const texts = read('src/web/i18n.js');
  const catalog = JSON.parse(read('src/crates/acemusic/assets/pictures.json'));
  for (const [id, model] of Object.entries(catalog.models)) {
    assert.ok(texts.includes(`"pictures.about.${id}"`), id);
    if (model.terms) assert.ok(texts.includes(`"pictures.terms.${model.terms}"`), model.terms);
  }
  const { styles } = JSON.parse(read('src/crates/acemusic/assets/picture-scenes.json'));
  for (const style of Object.keys(styles)) assert.ok(texts.includes(`"pictures.style.${style}"`), style);
  assert.ok(fs.statSync(path.join(root, 'src/web/pictures-styles.jpg')).size < 200_000);
});
