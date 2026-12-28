// What a language model writes for the song form is read while it is still being written.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.resolve(__dirname, '../../web/local-ai.js'), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '');
const ctx = vm.createContext({t: () => '', language: 'en', serverText: (text) => text});
vm.runInContext(`${source}\nthis.written = written; this.TOOLS = TOOLS;`, ctx);
const written = (text) => ({...ctx.written(text)});

test('the description and the lyrics are told apart', () => {
  assert.deepEqual(written('Warm folk, 90 BPM.\n---\n[Verse]\nA\n\n\n\n[Chorus]\nB\n'), {caption: 'Warm folk, 90 BPM.', lyrics: '[Verse]\nA\n\n[Chorus]\nB', complete: true});
  assert.deepEqual(written('**Description:** Soft\npiano\n\n---\n\nLyrics:\n[Verse]\nA'), {caption: 'Soft piano', lyrics: '[Verse]\nA', complete: true});
  assert.deepEqual(written('Techno.\n---\n'), {caption: 'Techno.', lyrics: '', complete: true});
});

test('what is not finished yet reads as far as it goes', () => {
  assert.deepEqual(written('Warm fo'), {caption: 'Warm fo', lyrics: '', complete: false});
  assert.equal(written('Warm folk.\n--').caption, 'Warm folk.');
});

test('every step the service can take has its words', () => {
  const service = fs.readFileSync(path.resolve(__dirname, '../../crates/acemusic/src/daemon/local_ai.rs'), 'utf8');
  const list = /let wanted: [\s\S]*?\n    \};/.exec(service)[0];
  // The tools that change the timeline are shown as one.
  const names = new Set(['edit_project', ...[...list.matchAll(/"([a-z_]+)"/g)].map(([, name]) => name)]);
  assert.deepEqual([...names].sort(), [...ctx.TOOLS].sort());
  const words = fs.readFileSync(path.resolve(__dirname, '../../web/i18n.js'), 'utf8');
  for (const name of names) assert.ok(words.includes(`"helper.step.${name}"`), name);
  const suggested = /SUGGESTED[\s\S]*?\];/.exec(fs.readFileSync(path.resolve(__dirname, '../../crates/acemusic/src/language.rs'), 'utf8'))[0];
  for (const [, id] of suggested.matchAll(/"([^"]+)"/g)) assert.ok(words.includes(`"helper.for.${id}"`), id);
});
