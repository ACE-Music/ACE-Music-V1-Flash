const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '../../..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

test('lyrics assistant controls stay hidden when disabled (off means off)', () => {
  const html = read('src/web/index.html');
  assert.match(html, /<button[^>]*id="lyrics-assist"[^>]*\bhidden\b/);
  assert.match(html, /<div[^>]*id="llm-fields"[^>]*\bhidden\b/);
  assert.match(html, /<dialog[^>]*id="llm-consent-dialog"/);

  const js = read('src/web/app.js');
  assert.match(js, /\$\("lyrics-assist"\)\.hidden=!state\.enabled/);
  assert.match(js, /\$\("llm-fields"\)\.hidden=!state\.enabled/);
  assert.match(js, /\$\("llm-api-key"\)\.value=""/);
  assert.match(js, /askLlmConsent\(.*host/);
});
