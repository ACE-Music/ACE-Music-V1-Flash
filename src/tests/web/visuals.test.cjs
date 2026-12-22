// The parts of the music videos that need no graphics card, encoder or browser.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const web = path.resolve(__dirname, '../../web');
const cache = new Map();

// Load a page module with its "/name.js" imports resolved; `stubs` replace whole modules.
function load(name, stubs = {}) {
  if (cache.has(name)) return cache.get(name);
  const url = (file) => stubs[file] ? 'data:text/javascript,' + encodeURIComponent(stubs[file]) : source(file);
  const source = (file) => {
    const text = fs.readFileSync(path.join(web, file), 'utf8').replace(/from "\/([\w-]+\.js)"/g, (_, other) => `from ${JSON.stringify(url(other))}`);
    return 'data:text/javascript;base64,' + Buffer.from(text).toString('base64');
  };
  cache.set(name, import(source(name)));
  return cache.get(name);
}

const RATE = 48000;
// Clicks on every beat over a held note, louder on the bar.
function rhythm(bpm, seconds, offset = 0) {
  const samples = new Float32Array(RATE * seconds), beat = 60 / bpm;
  for (let k = 0; offset + k * beat < seconds; k++) {
    const start = Math.round((offset + k * beat) * RATE);
    for (let i = 0; i < 2400 && start + i < samples.length; i++) {
      samples[start + i] += (k % 4 ? 0.5 : 0.8) * Math.exp(-i / 400) * Math.sin(i * 0.02 * (k % 2 ? 9 : 1));
    }
  }
  return samples;
}

test('the tempo and the first beat are found from the sound', async () => {
  const { analyse } = await load('visuals-analysis.js');
  for (const [bpm, offset] of [[92, 0.2], [120, 0.31], [140, 0.05]]) {
    const song = analyse([rhythm(bpm, 30, offset)], RATE);
    assert.ok(Math.abs(60 / song.beat - bpm) < 0.5, `${bpm} read as ${60 / song.beat}`);
    const off = ((song.phase - offset) % song.beat + song.beat) % song.beat;
    assert.ok(Math.min(off, song.beat - off) < 0.05, `first beat ${off} s away`);
    assert.equal(song.raw.length, song.frames * song.bands);
    assert.equal(song.sections[0], 0);
  }
});

test('a silent or very short recording still gives a film', async () => {
  const { analyse } = await load('visuals-analysis.js');
  const { planCuts } = await load('visuals-gl.js');
  for (const seconds of [0.5, 3, 20]) {
    const song = analyse([new Float32Array(RATE * seconds)], RATE);
    for (const line of [song.bass, song.level, song.strength]) assert.ok(line.every(Number.isFinite));
    assert.ok(song.beat > 0.3 && song.beat < 1 && song.phase >= 0);
    assert.equal(planCuts(song, ['xmas'])[0].time, 0);
  }
});

test('the written melody prefers the singer, and a score of another length is not used', async () => {
  const { staffStep, writtenMelody } = await load('visuals-analysis.js');
  assert.deepEqual([64, 65, 67, 71, 72, 76].map(staffStep), [10, 11, 12, 14, 15, 17]);
  assert.equal(staffStep(40), staffStep(64), 'a low voice is written an octave up');
  const grid = { beat: 1, phase: 0, duration: 4 };
  const notes = [{ time: 0, length: 1, pitch: 64, track: 0 }, { time: 0, length: 1, pitch: 76, track: 1 }, { time: 1, length: 3, pitch: 67, track: 1 }, { time: 1, length: 3, pitch: 72, track: 1 }];
  assert.deepEqual([...writtenMelody(notes, 8, grid)], [10, 0, 15, 0, 0, 0, 0, 0]);
  assert.equal(writtenMelody(notes, 8, { ...grid, duration: 60 }), null);
  assert.equal(writtenMelody([], 8, grid), null);
});

test('every chosen theme appears, in order, and only a Flash film gets the V1 ending', async () => {
  const { planCuts, frameSize } = await load('visuals-gl.js');
  const song = { sections: [0, 40], duration: 120, beat: 0.5, phase: 0 };
  const picks = ['xmas', 'city', 'rain', 'ink'], cuts = planCuts(song, picks);
  assert.deepEqual([...new Set(cuts.map((cut) => cut.theme))], picks);
  assert.ok(cuts.every((cut, i) => !i || cut.time > cuts[i - 1].time));
  assert.equal(planCuts(song, ['fflow']).at(-1).theme, 'fneon');
  assert.notEqual(planCuts(song, ['fflow', 'ink']).at(-1).theme, 'fneon');
  assert.deepEqual([frameSize('16:9', 1080), frameSize('9:16', 720), frameSize('1:1', 1080)], [[1920, 1080], [720, 1280], [1080, 1080]]);
});

test('every theme has a shader, a palette and a name', async () => {
  const { THEMES, ENDING, SCENES, CITY } = await load('visuals-themes.js');
  assert.equal(THEMES.length, 32);
  const names = fs.readFileSync(path.join(web, 'i18n.js'), 'utf8');
  for (const theme of [...THEMES, ENDING]) {
    const source = theme.id === 'city' ? CITY.fragment : SCENES[theme.id];
    assert.ok(source.trim().startsWith('#version 300 es'), theme.id);
    assert.equal(theme.palette.length, 4);
    if (theme !== ENDING) assert.ok(names.includes(`"visuals.theme.${theme.id}"`) && names.includes(`"visuals.group.${theme.group}"`), theme.id);
  }
  // A long comment folded over two lines once became code.
  for (const [id, source] of Object.entries(SCENES)) assert.ok(!/^\s+[a-z]+ [a-z]+ [a-z]+ [a-z]+ /m.test(source.replace(/\/\/.*/g, '')), id);
});

// Boxes of an MP4 file as {type, at, body}, going into those that hold others.
function boxes(bytes, at = 0, end = bytes.length, out = []) {
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  while (at < end) {
    let size = view.getUint32(at), head = 8;
    const type = Buffer.from(bytes.subarray(at + 4, at + 8)).toString();
    if (size === 1) { size = Number(view.getBigUint64(at + 8)); head = 16; }
    out.push({ type, at, head, size, body: new DataView(bytes.buffer, bytes.byteOffset + at + head, size - head) });
    if (['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts'].includes(type)) boxes(bytes, at + head, at + size, out);
    at += size;
  }
  assert.equal(at, end, 'boxes fill the file');
  return out;
}

test('an MP4 file points at every picture and sound where they were written', async () => {
  const { Mp4Writer, join } = await load('visuals-mp4.js');
  const pieces = [], writer = new Mp4Writer((bytes) => pieces.push(bytes));
  writer.track('video', { clock: 30000 });
  writer.track('audio', { clock: 48000, skip: 2112 });
  const media = [];
  const add = (name, size, fields) => { const bytes = new Uint8Array(size).fill(media.length + 1); media.push({ name, bytes }); writer.add(name, bytes, fields); };
  // Picture 3 was left out by the encoder: the one before stays twice as long.
  for (const [i, time] of [0, 1000, 2000, 4000].entries()) {
    add('video', 50 + i, { time, length: 1000, key: i === 0 });
    add('audio', 20 + i, { time: i * 1024, length: 1024 });
    add('audio', 30 + i, { time: i * 1024 + 512, length: 1024 });
  }
  const patch = writer.finish({ video: { codec: 'avc1.640028', width: 1920, height: 1080, description: new Uint8Array([1, 100, 0, 40]) },
    audio: { codec: 'mp4a.40.2', rate: 48000, channels: 2, description: new Uint8Array([0x11, 0x90]) } });
  const file = join(pieces);
  file.set(patch.bytes, patch.at);
  const all = boxes(file), of = (type) => all.filter((box) => box.type === type).map((box) => box.body);
  assert.deepEqual(all.slice(0, 3).map((box) => box.type), ['ftyp', 'mdat', 'moov']);
  assert.equal(of('trak').length, 2);
  for (const [t, name] of ['video', 'audio'].entries()) {
    const sizes = of('stsz')[t], chunks = of('stco')[t], perChunk = name === 'video' ? 1 : 2;
    let sample = 0;
    const mine = media.filter((entry) => entry.name === name);
    for (let c = 0; c < chunks.getUint32(4); c++) {
      let at = chunks.getUint32(8 + 4 * c);
      for (let k = 0; k < perChunk; k++, sample++) {
        const size = sizes.getUint32(12 + 4 * sample);
        assert.deepEqual(file.subarray(at, at + size), mine[sample].bytes);
        at += size;
      }
    }
    assert.equal(sample, mine.length);
  }
  const lengths = of('stts')[0];
  assert.deepEqual([4, 8, 12, 16, 20, 24, 28].map((at) => lengths.getUint32(at)), [3, 2, 1000, 1, 2000, 1, 1000]);
  assert.equal(of('ctts').length, 0);
  assert.deepEqual([of('stss')[0].getUint32(4), of('stss')[0].getUint32(8)], [1, 1]);
  assert.equal(of('elst')[0].getUint32(12), 2112, 'the encoder\'s silence is not played');
});

test('pictures sent out of order are put back by their times', async () => {
  const { pictureLengths, runs } = await load('visuals-mp4.js');
  assert.deepEqual(pictureLengths({ times: [0, 3000, 1000, 2000], lengths: [1000, 1000, 1000, 1000] }), [1000, 1000, 1000, 1000]);
  assert.deepEqual(runs([5, 5, 7, 5]), [[2, 5], [1, 7], [1, 5]]);
});

test('a random mix never repeats a theme, and the latent arrives as it was sent', async () => {
  const { shuffled, latentOf } = await load('visuals.js', {
    'i18n.js': 'export const t = (key) => key, serverText = (text) => text, language = "en";',
    'score.js': 'export const inspectABC = () => null;', 'studio.js': 'export const withoutChords = (abc) => abc;',
  });
  const ids = ['a', 'b', 'c', 'd'];
  assert.deepEqual(shuffled(ids, 3, () => 0), ['a', 'b', 'c']);
  assert.equal(new Set(shuffled(ids, 9)).size, 4);
  assert.deepEqual(ids, ['a', 'b', 'c', 'd']);
  assert.equal(latentOf({ latent: null }), null);
  const { rows, frames, data } = latentOf({ latent: { rows: 2, frames: 2, data: Buffer.from([0, 9, 200, 255]).toString('base64') } });
  assert.deepEqual([rows, frames, ...data], [2, 2, 0, 9, 200, 255]);
});
