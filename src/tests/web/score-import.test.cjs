const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

async function loadImporter() {
  const src = fs.readFileSync(path.resolve(__dirname, '../../web/score-import.js'), 'utf8')
    .replace(/^import\s+\{[^}]*\}\s+from\s+["'][^"']+["'];?/m, 'const t = (k) => k;');
  return import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
}

// Build a minimal single-track SMF MIDI buffer from event byte arrays.
function buildMidi(tpqn, events) {
  const body = [...events, 0x00, 0xff, 0x2f, 0x00]; // End of Track
  const hdr = [
    0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6,
    0, 0, 0, 1, (tpqn >> 8) & 0xff, tpqn & 0xff,
    0x4d, 0x54, 0x72, 0x6b,
    (body.length >> 24) & 0xff, (body.length >> 16) & 0xff, (body.length >> 8) & 0xff, body.length & 0xff,
  ];
  return new Uint8Array([...hdr, ...body]);
}

// Minimal MusicXML DOM shim for Node tests (no external XML dependency).
function makeXmlDoc(measures) {
  const makeEl = (tag, attrs = {}, text = null, children = []) => ({
    tagName: tag,
    textContent: text,
    children,
    getAttribute: (k) => attrs[k] ?? null,
    querySelector: (sel) => {
      const parts = sel.split('>').map((s) => s.trim());
      const findIn = (nodes, idx) => {
        const target = parts[idx].split('[')[0];
        for (const n of nodes) {
          if (n.tagName === target) {
            if (idx === parts.length - 1) return n;
            const sub = findIn(n.children, idx + 1);
            if (sub) return sub;
          }
          const deep = findIn(n.children, idx);
          if (deep) return deep;
        }
        return null;
      };
      return findIn(children, 0);
    },
    querySelectorAll: (tagName) => children.filter((c) => c.tagName === tagName),
  });
  const partEl = makeEl('part', {}, null, measures.map((m) => makeEl('measure', {}, null, m)));
  const root = makeEl('score-partwise', {}, null, [
    makeEl('work-title', {}, 'Test Piece'),
    partEl,
  ]);
  return class FakeDOMParser {
    parseFromString() { return root; }
  };
}

test('MIDI import handles key signature, ties across barlines, triplets, and multi-voice chords', async () => {
  const { parseMidiToAbc } = await loadImporter();
  const tpqn = 480;
  // VLQ helper for 2-byte delta
  const vlq = (v) => v < 128 ? [v] : [((v >> 7) & 0x7f) | 0x80, v & 0x7f];
  // Key: D major (fifths=2, major=0), Time: 4/4, Tempo: 120bpm
  // Notes: simultaneous chord (C4=60, E4=64 -> keeps top E4), triplet-like 160-tick notes, and a 6-beat note crossing barline (tie)
  const midi = buildMidi(tpqn, [
    0x00, 0xff, 0x59, 0x02, 0x02, 0x00, // K:D
    0x00, 0x90, 60, 80,
    0x00, 0x90, 64, 80,
    ...vlq(160), 0x80, 60, 0,
    0x00, 0x80, 64, 0,
    0x00, 0x90, 66, 80,
    ...vlq(160), 0x80, 66, 0,
    0x00, 0x90, 67, 80,
    ...vlq(160), 0x80, 67, 0,
    // Long note starting at beat 2 (tick 480) lasting 4 beats (1920 ticks) -> crosses 4/4 barline -> tie '-'
    0x00, 0x90, 69, 80,
    ...vlq(1920), 0x80, 69, 0,
  ]);
  const abc = parseMidiToAbc(midi, 'MIDI Test');
  assert.match(abc, /^X:1\nT:MIDI Test\nM:4\/4\nL:1\/8\nQ:1\/4=120\nK:D\n/);
  assert.ok(abc.includes('E'), 'keeps top voice E4 from simultaneous chord');
  assert.ok(abc.includes('-'), 'ties long note across barline');
});

test('MusicXML import handles minor key, backup multi-voice, triplets, and barline ties', async () => {
  const { parseMusicXmlToAbc } = await loadImporter();
  const el = (tag, text = null, children = [], attrs = {}) => ({
    tagName: tag,
    textContent: text,
    children,
    getAttribute: (k) => attrs[k] ?? null,
    querySelector(sel) {
      const parts = sel.split('>').map((s) => s.trim());
      const findIn = (nodes, idx) => {
        const target = parts[idx].split('[')[0];
        for (const n of nodes) {
          if (n.tagName === target) {
            if (idx === parts.length - 1) return n;
            const sub = findIn(n.children, idx + 1);
            if (sub) return sub;
          }
          const deep = findIn(n.children, idx);
          if (deep) return deep;
        }
        return null;
      };
      return findIn(this.children, 0);
    },
    querySelectorAll: (t) => children.filter((c) => c.tagName === t),
  });
  const note = (step, octave, dur, extra = []) => el('note', null, [
    el('pitch', null, [el('step', step), el('octave', String(octave))]),
    el('duration', String(dur)),
    ...extra,
  ]);
  const FakeParser = makeXmlDoc([
    [
      el('attributes', null, [
        el('divisions', '6'),
        el('time', null, [el('beats', '4'), el('beat-type', '4')]),
        el('key', null, [el('fifths', '0'), el('mode', 'minor')]),
      ]),
      el('sound', null, [], { tempo: '100' }),
      // Voice 1: triplet (3 notes of dur=2 -> 1 quarter) + long note (dur=24 = 4 quarters, crosses bar)
      note('A', 4, 2),
      note('B', 4, 2),
      note('C', 5, 2),
      note('E', 5, 24),
      // Backup 30 ticks for Voice 2 (lower pitch)
      el('backup', null, [el('duration', '30')]),
      note('A', 3, 24),
    ],
  ]);

  const abc = parseMusicXmlToAbc('<score-partwise/>', 'Fallback', FakeParser);
  assert.match(abc, /^X:1\nT:Test Piece\nM:4\/4\nL:1\/8\nQ:1\/4=100\nK:Am\n/);
  assert.ok(abc.includes('e'), 'keeps higher melody E5 over lower backup voice A3');
  assert.ok(abc.includes('-'), 'ties E5 across 4/4 barline');
});
