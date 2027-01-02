// What every file of the page uses.
const assert = require('node:assert/strict');
const test = require('node:test');
const { page } = require('./modules.cjs');

const dom = page()('dom.js');

/** A page whose address is not secure has no clipboard; a field that is selected is copied there. */
function insecure(copied, {dialog = null, works = true} = {}) {
  const field = {style: {}, append() {}, select() { this.selected = true; }, setSelectionRange() {}, remove() { this.gone = true; }};
  const place = {append(node) { this.held = node; }};
  const before = {navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator'), document: globalThis.document};
  Object.defineProperty(globalThis, 'navigator', {value: {}, configurable: true});
  globalThis.document = {
    body: dialog ? {} : place, querySelectorAll: () => dialog ? [{}, place] : [], createElement: () => field,
    execCommand: (name) => { assert.equal(name, 'copy'); assert.equal(place.held, field); assert.ok(field.selected); if (works) copied.push(field.value); return works; },
  };
  return {field, back() { Object.defineProperty(globalThis, 'navigator', before.navigator); globalThis.document = before.document; }};
}

test('text is copied where the browser gives the page no clipboard', async () => {
  const {copyText} = await dom;
  for (const dialog of [null, true]) {                   // behind a dialog nothing can be selected
    const copied = [], page = insecure(copied, {dialog});
    try { await copyText('two\nlines'); } finally { page.back(); }
    assert.deepEqual(copied, ['two\nlines']);
    assert.ok(page.field.gone);
  }
  const page = insecure([], {works: false});
  try { await assert.rejects(copyText('words')); } finally { page.back(); }
  assert.ok(page.field.gone);
});
