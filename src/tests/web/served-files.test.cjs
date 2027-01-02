// The service answers only for the page files listed in web_files.rs. A module missing there
// is a 404, and one failed import stops the whole page.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const src = path.resolve(__dirname, '../..');
const web = path.join(src, 'web');
const listed = fs.readFileSync(path.join(src, 'crates/acemusic/src/daemon/web_files.rs'), 'utf8');

test('every module and worker the page loads is served', () => {
  const wanted = new Set();
  for (const file of fs.readdirSync(web).filter((name) => /\.(js|html)$/.test(name) && name !== 'abcjs.js')) {
    const text = fs.readFileSync(path.join(web, file), 'utf8');
    for (const match of text.matchAll(/(?:from\s*|import\s*\(?\s*|new Worker\(|addModule\(|<script[^>]*\ssrc=)["']\/?([\w.-]+\.js)["']/g)) wanted.add(match[1]);
  }
  assert.ok(wanted.has('player.js') && wanted.has('score-worker.js') && wanted.has('worklet.js'));
  for (const name of fs.readdirSync(path.join(web, 'words'))) wanted.add(`words/${name}`);
  for (const name of wanted) assert.ok(listed.includes(`    "${name}"\n`) || listed.includes(`"/${name}",`), `${name} is not in web_files.rs`);
});

test('every picture of Radio is there and served', () => {
  const names = fs.readFileSync(path.join(web, 'radio-scene.js'), 'utf8').match(/const PICTURES = \[([^\]]+)\]/)[1].match(/\w+/g);
  assert.ok(names.length > 5);
  for (const set of ['radio', 'radio-tall']) for (const name of names.filter((one) => set === 'radio' || one !== 'hubs')) {
    assert.ok(listed.includes(`    "${set}-${name}.webp"\n`), `${set}-${name}.webp is not in web_files.rs`);
    assert.ok(fs.existsSync(path.join(web, `${set}-${name}.webp`)), `${set}-${name}.webp`);
  }
});

test('text that must not be selected says so to Safari as well, which the Mac app is drawn by', () => {
  for (const file of fs.readdirSync(web).filter((name) => name.endsWith('.css'))) {
    const text = fs.readFileSync(path.join(web, file), 'utf8');
    for (const [, before, value] of text.matchAll(/(.{0,32})(?<!-)user-select:\s*(\w+)/g)) assert.ok(before.endsWith(`-webkit-user-select:${value}; `), `${file}: user-select:${value}`);
  }
});
