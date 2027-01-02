// Radio: its stations, which song comes next, and where the songs lie on the tape.
const assert = require('node:assert/strict');
const test = require('node:test');
const { WORDS, page } = require('./modules.cjs');

globalThis.localStorage = { saved: {}, getItem(key) { return this.saved[key] ?? null; }, setItem(key, value) { this.saved[key] = value; } };
globalThis.Path2D ??= class {};          // what the scenes are drawn with
globalThis.matchMedia ??= () => ({ matches: false });
const load = page({ '/i18n.js': WORDS }), turns = (count = 30) => new Promise((done) => { const step = () => count-- ? setImmediate(step) : done(); step(); });
const CITY = 'City pop, slap bass, electric piano, clean chorus guitar, brass stabs, expressive female vocals';
const LOFI = 'Lo-fi hip hop, tape hiss, mellow Rhodes, soft boom bap drums, instrumental, no vocals';

/** Radio on a page with these songs in its library. */
async function radio(songs = [], { ready = true, mixes = [], paid = false, recognizer = null } = {}) {
  localStorage.saved = {};
  const { Radio } = await load('radio.js');
  const library = new Map(songs.map((song, index) => [song.id, { status: 'complete', rating: 0, updated: index, seconds: 200, title: song.id, caption: CITY, ...song }]));
  const calls = [], played = [], kept = new Map(), prints = [], failure = (status) => Object.assign(new Error('gone'), { status });
  const view = { hidden: false, inserted: 0, show() {}, time() {}, changed() {}, waiting() {}, hold() {}, insert() { this.inserted++; } };
  const host = {
    ready: () => host.model, paid: () => paid, mixes: () => mixes, model: ready, sounding: false,
    prepare() {}, problem() {}, workspace: async () => 'spin', listed: () => false, view: () => view, rename() {},
    play(version) { played.push(version.id); host.sounding = true; }, pause() { host.sounding = false; }, playing: () => host.sounding, toggle() { host.sounding = !host.sounding; },
    seek: (part) => calls.push(`seek ${part}`), remove: async (id) => library.delete(id),
    list: async (name, print) => { kept.set(name, []); prints.push(print); return name; }, put: async (list, song) => { kept.get(list).push(song); }, drop: async (list) => { kept.delete(list); },
    async api(path, data) {
      const url = new URL(path, 'http://page'), [, , , id, action] = url.pathname.split('/');
      if (data && !id) {
        const song = { id: `new${calls.filter((one) => one === 'order').length + 1}`, status: 'running', rating: 0, updated: 99, seconds: 0, title: 'new', caption: data.caption };
        calls.push('order');
        library.set(song.id, song);
        return { id: song.id, status: song.status, options: data, song };
      }
      if (!id) {
        const rows = [...library.values()].filter((one) => url.searchParams.has('songs') ? url.searchParams.get('songs').split(',').includes(one.id) : one.caption.includes(url.searchParams.get('q')));
        return { sessions: rows.sort((a, b) => b.rating - a.rating), more: false };
      }
      const song = library.get(id);
      if (!song) throw failure(404);
      if (action === 'stop') { calls.push(`stop ${id}`); song.status = 'stopped'; return {}; }
      if (action === 'events') return { events: [] };
      calls.push(`read ${id}`);
      return { id, status: song.status, options: { caption: song.caption }, song: { title: song.title, rating: song.rating } };
    },
  };
  if (recognizer) host.hear = (id) => { calls.push(`hear ${id}`); return recognizer(id); };
  const one = new Radio(host), station = (id) => one.stations.find((other) => other.id === id);
  test.after(() => clearInterval(one.timer));
  /** The song that is on is heard to its end. */
  const end = async (seconds = library.get(played.at(-1)).seconds) => { one.heard('playing', seconds - 1, seconds); one.heard('ended', seconds, seconds); await turns(); };
  return { one, host, view, library, calls, played, kept, prints, station, end, hear: (at = 1, of = 200) => one.heard('playing', at, of) };
}

test('the stations are the mixes of Spin in the order of their speed, each to be found on the scale', async () => {
  const { stations, openings } = await load('radio.js'), { PRESETS, emptyMix } = await load('spin-mix.js');
  const own = { ...emptyMix('en'), parts: [{ kind: 'genre', name: 'rock', level: 0.5 }], bpm: 190 }, all = stations([own]);
  assert.equal(all.length, Object.keys(PRESETS).length + 1);
  for (const [i, one] of all.entries()) if (i) assert.ok(one.bpm - all[i - 1].bpm >= 2, one.id);
  assert.deepEqual([all.at(-1).own, all.at(-1).bpm], [true, 190]);
  // Songs of one station are told from those of another by the way their description begins.
  const begins = all.filter((one) => !one.own).map((one) => openings(one));
  assert.ok(begins.every((styles) => styles.length));
  assert.equal(new Set(begins.flat()).size, begins.flat().length);
});

test('no song is cut in two, and a side that is turned over early stays as it is', async () => {
  const { lay, sideFor } = await load('radio.js'), songs = (...lengths) => lengths.map((length) => ({ length }));
  assert.deepEqual(lay(songs(1000, 700, 300, 200), 1800).map(({ side, start }) => [side, start]), [[0, 0], [0, 1000], [0, 1700], [1, 0]]);
  assert.deepEqual(lay(songs(1000, 711, 300), 1800).map(({ side }) => side), [0, 0, 1], 'less than a minute and a half is left');
  assert.deepEqual(lay([{ length: 200 }, { length: 200, turned: true }, { length: 200 }]).map(({ side, start }) => [side, start]), [[0, 0], [1, 0], [1, 200]]);
  assert.deepEqual([sideFor(songs(200)), sideFor(Array(12).fill({ length: 200 })), sideFor(Array(24).fill({ length: 200 })), sideFor(Array(60).fill({ length: 200 }))], [1800, 1800, 2700, 6300]);
});

test('a station begins with songs it has, the liked ones first, while a new one is written', async () => {
  const { one, view, library, calls, played, station, hear, end } = await radio([{ id: 'a' }, { id: 'liked', rating: 1 }, { id: 'b' }, { id: 'bad', rating: -1 }, { id: 'calm', caption: LOFI },
    { id: 'instrumental', rating: 1, caption: CITY.replace('expressive female vocals', 'instrumental, no vocals') }]);
  await one.tune(station('citypop'));
  assert.deepEqual([played, view.inserted, calls.includes('order')], [['liked'], 1, false]);
  hear();
  await one.tick();
  assert.equal(calls.filter((call) => call === 'order').length, 1, 'the new one is made while the first is heard');
  await end();
  assert.deepEqual(played, ['liked', 'b']);
  // The new song comes as soon as it can be heard, before the older ones that are left.
  Object.assign(library.get('new1'), { status: 'complete', seconds: 180 });
  hear();
  await one.tick();
  await end();
  assert.deepEqual(played, ['liked', 'b', 'new1']);
  await end();
  assert.deepEqual(played, ['liked', 'b', 'new1', 'a']);
  one.stop();
  // What was heard lately is the last to come back.
  await one.tune(station('citypop'));
  assert.equal(played.at(-1), 'liked');
  assert.deepEqual(one.before.map((song) => song.id), ['b', 'new1', 'a']);
});

test('without a model the songs that are there play, and then it is over', async () => {
  const { one, played, calls, station, end, hear } = await radio([{ id: 'a' }, { id: 'b' }], { ready: false });
  await one.tune(station('citypop'));
  hear();
  await one.tick();
  await end();
  hear();
  assert.deepEqual([played, one.on], [['b', 'a'], true]);
  await one.advance();
  assert.deepEqual([played.length, one.on], [2, true], 'Next has nothing to go to');
  await end();
  assert.deepEqual([one.on, calls.includes('order'), one.fault], [false, false, '']);
  await one.tune(station('rock'));
  assert.deepEqual([one.on, one.fault], [false, 'spin.unready']);
});

test('another station takes the tape out; only a song that was never finished is deleted', async () => {
  const { one, library, calls, played, station, hear } = await radio([{ id: 'a' }, { id: 'calm', caption: LOFI }]);
  await one.tune(station('citypop'));
  hear();
  await one.tick();
  await one.tune(station('lofi'));
  assert.deepEqual([played, one.songs.length, calls.includes('stop new1')], [['a', 'calm'], 1, true]);
  await one.sweep();
  assert.equal(library.has('new1'), false);
  hear();
  await one.tick();
  library.get('new2').status = 'complete';
  await one.tick();
  await one.tune(station('citypop'));
  await one.sweep();
  assert.equal(library.has('new2'), true, 'it is there the next time this station is chosen');
  await one.tune(station('citypop'));
  assert.equal(played.length, 3, 'the station that is on goes on');
});

test('what is heard is recorded, and a tape that gets a name is a playlist, with what follows on it', async () => {
  const { one, kept, prints, station, hear, end } = await radio([{ id: 'a', seconds: 1500 }, { id: 'b', seconds: 1720 }, { id: 'c', seconds: 1750 }, { id: 'd', seconds: 100 }], { ready: false });
  await one.tune(station('citypop'));
  hear();
  const { reel } = one;
  assert.deepEqual([reel.songs, reel.station, one.reels.length], [['d'], 'citypop', 1]);
  await one.name(reel, 'My tape');
  assert.deepEqual([...kept], [['My tape', ['d']]]);
  assert.deepEqual(prints, ['citypop'], 'it keeps the colours of its station');
  await end();
  await end();
  one.replay(0);
  assert.deepEqual([...kept], [['My tape', ['d', 'c', 'b']]], 'a song heard twice is on it once');
  one.replay(2);
  assert.deepEqual([one.place.side, one.tape], [1, 0]);
  await end();
  assert.deepEqual([one.place.side, one.tape, one.reel.list, one.reel.songs], [2, 1, undefined, ['a']], 'the next tape has no name');
  assert.deepEqual(one.reels.map((tape) => tape.songs.length), [1, 3]);
  await one.fresh();
  assert.deepEqual([one.reel, one.reels.length, one.on], [one.reels[0], 2, true], 'the one with a name is a playlist now');
});

test('what was recorded can be heard again, and is not recorded once more', async () => {
  const { one, station, hear, end, played } = await radio([{ id: 'a' }, { id: 'b' }], { ready: false });
  await one.tune(station('citypop'));
  hear();
  await end();
  const [reel] = one.reels;
  await one.open(reel);
  await end();
  assert.deepEqual([played, one.reels, one.reel], [['b', 'a', 'b', 'a'], [reel], null]);
  await one.auto();
  assert.deepEqual([one.list, one.on], [null, true], 'the red key goes back to the station');
});

test('a tape gets as many songs as were wanted, and then it is over', async () => {
  const { one, station, hear, end, played, calls } = await radio(Array.from({ length: 12 }, (_, i) => ({ id: `s${i}` })));
  assert.equal(one.limit, 10);
  one.count(5);
  await one.tune(station('citypop'));
  hear();
  for (let i = 0; i < 4; i++) { assert.equal(one.filled, false); await end(); }
  const orders = calls.filter((call) => call === 'order').length;
  assert.deepEqual([one.filled, one.ends, one.reel.songs.length, played.length], [true, true, 5, 5]);
  await end();
  assert.deepEqual([one.on, played.length, calls.filter((call) => call === 'order').length], [false, 5, orders], 'nothing more is written');
  await one.toggle();
  assert.deepEqual([one.on, one.at, one.reels.length], [true, 0, 1], 'the key plays what was recorded');
  one.count(10);
  assert.equal(one.ends, false, 'there is room again');
  one.count(5);
  await one.auto();
  assert.deepEqual([one.songs.length, one.reels.length], [1, 2], 'the red key takes a blank one');
  one.count(0);
  assert.equal(one.filled, false);
});

test('tapes are picked from the songs there are', async () => {
  const { picks } = await load('radio-tapes.js'), now = 1e9;
  const songs = Array.from({ length: 8 }, (_, i) => ({ id: `s${i}`, status: 'complete', seconds: 180, rating: i < 5 ? 1 : i === 7 ? -1 : 0, updated: now - (i < 4 ? 30 * 86400 : 60), caption: i < 5 ? 'Late 80s city pop, glossy FM keys' : 'Indie rock' }));
  const tapes = picks(songs, [{ id: 'citypop', name: 'City' }, { id: 'rock', name: 'Rock' }], now);
  assert.deepEqual(tapes.map((one) => [one.id, one.songs.length]), [['pick-liked', 5], ['pick-citypop', 5]]);
  assert.ok(tapes[0].print !== 'citypop', 'it looks like none of the others');
  assert.deepEqual(picks([], [], now), []);
});

test('a tape of the library plays from its first song to its last', async () => {
  const { one, host, played, calls, end } = await radio([{ id: 'a' }, { id: 'b' }, { id: 'half', status: 'running' }, { id: 'c' }]);
  await one.open({ id: 'list', name: 'Evenings', songs: ['c', 'gone', 'half', 'a', 'b'] });
  assert.deepEqual([played, one.songs.map((song) => song.id), calls], [['c'], ['c', 'a', 'b'], ['read c']]);
  host.model = false;
  await end();
  one.back();
  assert.deepEqual(played, ['c', 'a', 'c']);
  await end();
  await end();
  await end();
  assert.deepEqual([played.slice(-2), one.on, calls.includes('order')], [['a', 'b'], false, false]);
  await one.toggle();
  assert.deepEqual([played.at(-1), one.on], ['c', true]);
});

test('a song of a tape that was deleted meanwhile is passed over', async () => {
  const { one, library, played, end } = await radio([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
  await one.open({ id: 'list', name: 'Evenings', songs: ['a', 'b', 'c'] });
  library.delete('b');
  await end();
  assert.deepEqual([played, one.songs.length], [['a', 'c'], 2]);
});

test('the other side has its own first song, and its key goes back and forth', async () => {
  const { one, played, station, hear, host } = await radio([{ id: 'a' }, { id: 'b' }, { id: 'c' }], { ready: false });
  await one.tune(station('citypop'));
  hear();
  await one.flip();
  assert.deepEqual([played, one.place.side], [['c', 'b'], 1]);
  hear();
  await one.advance();
  assert.deepEqual([played.at(-1), one.place.side], ['a', 1]);
  await one.flip();
  assert.deepEqual([played.at(-1), one.place.side], ['c', 0]);
  await one.flip();
  assert.equal(played.at(-1), 'b');
  // Back: first to the start of the song, then to the song before.
  hear(10);
  const calls = [];
  host.seek = (part) => calls.push(part);
  one.back();
  assert.deepEqual([calls, played.at(-1)], [[0], 'b']);
});

test('it stops after this side when that was asked for, and goes on with the next', async () => {
  const { one, played, station, end } = await radio([{ id: 'a', seconds: 300 }, { id: 'b', seconds: 900 }, { id: 'c', seconds: 850 }], { ready: false });
  await one.tune(station('citypop'));
  one.ending = true;
  await end();
  assert.deepEqual([played, one.on], [['c', 'b'], true], 'there was room for another song');
  await end();
  assert.deepEqual([one.on, one.ending], [false, false]);
  await one.toggle();
  assert.deepEqual([played.at(-1), one.place.side], ['a', 1]);
});

test('songs that cost money are not ordered while nobody looks; older ones go on', async () => {
  const { one, view, calls, played, station, hear, end } = await radio([{ id: 'a' }, { id: 'b' }], { paid: true });
  await one.tune(station('citypop'));
  view.hidden = true;
  hear(199);
  await one.tick();
  await end();
  assert.deepEqual([played, calls.includes('order')], [['b', 'a'], false]);
  await end();
  assert.deepEqual([one.on, calls.includes('order')], [false, false]);
});

test('the lyrics are heard before the next song is written, and then those of what follows', async () => {
  let done;
  const { one, calls, station, hear, end } = await radio([{ id: 'a' }, { id: 'b' }], { recognizer: () => new Promise((resolve) => { done = resolve; }) });
  await one.tune(station('citypop'));
  hear();
  await one.tick();
  assert.deepEqual([calls.filter((call) => /hear|order/.test(call)), one.held], [['hear b'], true], 'one of the two at a time');
  hear(160);
  assert.equal(one.held, false, 'the music never waits for the lyrics');
  hear(2);
  done('');
  await turns();
  await one.tick();
  done('');
  await turns();
  await one.tick();
  assert.deepEqual(calls.filter((call) => /hear|order/.test(call)), ['hear b', 'hear a', 'order'], 'what plays, what follows, and then a new one');
  await end();
  await one.tick();
  assert.deepEqual([one.current.id, calls.filter((call) => /hear/.test(call)).length], ['a', 2], 'each once, and none while a song is written');
});

test('what is missing for the lyrics is said once, and without them the music goes on', async () => {
  const { one, calls, station, hear } = await radio([{ id: 'a' }, { id: 'b' }], { ready: false, recognizer: async () => 'install it' });
  await one.tune(station('citypop'));
  hear();
  await one.tick();
  await turns();
  await one.tick();
  assert.deepEqual([one.missing, calls.filter((call) => /hear/.test(call))], ['install it', ['hear b']]);
  one.sing(true);
  await turns();
  assert.equal(calls.filter((call) => /hear/.test(call)).length, 2, 'the button asks again');
  one.sing(false);
  await one.tick();
  assert.deepEqual([one.lyrics, one.missing, localStorage.saved['radio-lyrics'], calls.filter((call) => /hear/.test(call)).length], [false, '', 'false', 2]);
});

test('a recognizer that fails is not asked for the same song again', async () => {
  const { one, calls, station, hear } = await radio([{ id: 'a' }, { id: 'b' }], { ready: false, recognizer: async () => { throw new Error('gone'); } });
  await one.tune(station('citypop'));
  hear();
  for (let i = 0; i < 5; i++) { await one.tick(); await turns(); }
  assert.deepEqual([one.missing, calls.filter((call) => /hear/.test(call))], ['', ['hear b', 'hear a']]);
});

test('a tape winds as a real one does: both reels together always hold the same tape', async () => {
  const { radius } = await load('radio-scene.js');
  const area = (at, side) => radius(at, side) ** 2 + radius(side - at, side) ** 2;
  for (const side of [1800, 2700]) for (const at of [0, 300, side / 2, side]) assert.ok(Math.abs(area(at, side) - area(0, side)) < 1e-6, `${at} of ${side}`);
  assert.ok(radius(1800, 1800) > radius(900, 1800) && radius(0, 1800) > 10, 'an empty reel is its hub');
  assert.ok(radius(1800, 1800) + radius(0, 1800) < 42.5, 'a full reel leaves room for the other');
});

/** The deck of the cassette without its pictures, and what it has told. Time goes on by hand. */
async function deck(clock = {}) {
  const { Deck, HEARD, SEEN, OVER } = await load('radio-change.js'), { WIDE } = await load('radio-scene.js'), heard = [], plans = [];
  const scene = { ready: true, equip() {}, wind() {}, turnL: 0, turnR: 0 };
  const one = new Deck({ picture: () => scene, layout: () => WIDE, host: {}, audio: () => clock.audio, tell: (name, at, all) => { if (name === 'plan') plans.push(all); else heard.push([name, one.now]); } });
  Object.assign(one, { now: 0, air: { label() {}, leave() {} }, put() {}, spot: () => ({ x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, front: 0 }) });
  const step = (ms, by = 16) => { for (let left = ms; left > 0; left -= by) { one.now += by; if (clock.audio) clock.audio.currentTime += (clock.pace ?? 1) * by / 1000; one.step(by); } };
  return { one, heard, plans, step, times: { ...HEARD, ...SEEN }, OVER };
}
const TAPE = { label: {}, white: 1, look: null, side: 1800, at: 0 };

test('a tape is changed by one plan: what is told beforehand happens at its time', async () => {
  const { one, heard, plans, step, times, OVER } = await deck(), done = one.change(TAPE, TAPE);
  await turns(3);
  assert.deepEqual(plans, [times], 'the sounds have all times before anything moves');
  step(2200);
  assert.equal(await done, true);
  assert.deepEqual(heard.map(([name]) => name), Object.keys(times).sort((a, b) => times[a] - times[b]));
  for (const [name, at] of heard) assert.ok(at >= times[name] && at - times[name] <= 32, `${name} is ${at - times[name]} ms late`);
  // With the door open already, as it is beside the drawer, it is over sooner; the other side comes by a plan of its own.
  one.open(); step(900);
  one.change(TAPE, TAPE); await turns(3);
  assert.ok(!('pop' in plans.at(-1)) && plans.at(-1).play === times.play - 260);
  step(2200);
  one.turn(TAPE, TAPE); await turns(3);
  assert.deepEqual(plans.at(-1).in, OVER.in);
});

test('a press ends a change at once, and the sounds are told where the rest falls now', async () => {
  const { one, heard, plans, step } = await deck(), done = one.change(TAPE, TAPE);
  await turns(3);
  step(800);
  one.hurry();
  const [, rest] = plans, from = one.now;
  assert.deepEqual(Object.keys(rest), ['put', 'drawer', 'in', 'close', 'slack', 'ready', 'play'], 'what has been heard is not heard again');
  assert.ok(Object.values(rest).every((at) => at < 130));
  step(300);
  assert.equal(await done, true);
  for (const [name, at] of heard.slice(-7)) assert.ok(Math.abs(at - from - rest[name]) <= 32, name);
  one.hurry();
  assert.equal(plans.length, 2, 'nothing is left to hurry');
  // Radio is closed in the middle: nothing more is told, and whoever waits goes on.
  const again = one.change(TAPE, TAPE), before = heard.length;
  await turns(3);
  step(400);
  one.end();
  assert.equal(await again, false);
  assert.ok(heard.length > before && !heard.slice(before).some(([name]) => name === 'in'));
});

test('a sound that comes up late is waited for', async () => {
  const clock = { audio: { currentTime: 5, state: 'suspended' }, pace: 0 }, { one, heard, step, times } = await deck(clock);
  one.change(TAPE, TAPE);
  await turns(3);
  step(128);                                     // the picture has begun, the sound has not
  Object.assign(clock, { pace: 1 }); clock.audio.state = 'running';
  step(2400);
  for (const [name, at] of heard) if (times[name] > 600) assert.ok(Math.abs(at - 128 - times[name]) <= 32, `${name}: ${at - 128} and not ${times[name]}`);
});

test('the sounds of a plan fall on their moments, and what is called off is not heard', async () => {
  const { Sounds, TIMES } = await load('radio-deck.js'), { HEARD } = await load('radio-change.js'), one = new Sounds(() => 1), made = [];
  one.audio = { currentTime: 10 };
  one.sound = (name, at, pan, force, skip = 0) => { const source = { name, falls: at - skip + TIMES[name === 'eject' ? 'key' : name].lands, stop() { this.stopped = true; } }; made.push(source); return source; };
  const begins = one.plan(HEARD);
  // The press itself is heard with the finger; everything else has the time to fall where it is seen.
  for (const { name, falls } of made) if (name !== 'eject') assert.ok(Math.abs(falls - 10 - HEARD[name] / 1000) < .002, `${name} falls at ${falls - 10}`);
  assert.ok(begins > made.at(-1).falls && begins - made.at(-1).falls < .05, 'the music begins right after Play');
  one.audio.currentTime = 11;
  one.plan({ in: 20, play: 90 });
  assert.deepEqual(made.slice(0, 7).filter(({ stopped }) => stopped).map(({ name }) => name), ['in', 'close', 'slack', 'play']);
  assert.ok(Math.abs(made[7].falls - 11.02) < .002, 'a knock that comes soon begins in its middle');
  one.plan();
  assert.equal(made.at(-1).stopped, true);
});

test('the music never waits for a picture nobody sees', async () => {
  const { RadioView } = await load('radio-view.js'), { Sounds } = await load('radio-deck.js'), { Deck } = await load('radio-change.js');
  const view = (page) => Object.assign(Object.create(RadioView.prototype), {
    noise: new Sounds(() => 1), radio: { place: { side: 0, start: 40 } }, seen: performance.now(), done: [],
    deck: { drop() { page.done.push('deck'); } }, shelf() {}, dress() {}, show() {},
  }, page);
  const kept = globalThis.document;
  try {
    // A tape is changed while the window is behind another one: it is in the deck at once.
    globalThis.document = { hidden: true, getElementById: () => ({ hidden: false }) };
    const page = { done: [] }, behind = view(page);
    await behind.insert();
    assert.equal(behind.inserting, null);
    assert.equal(behind.shown, 40);
    assert.deepEqual(page.done, ['deck'], 'nothing of a change before is left in the picture');
    // The same when the picture has stood still for a while, without a word of the browser.
    globalThis.document.hidden = false;
    assert.equal(behind.unseen, false);
    behind.seen -= 2000;
    assert.equal(behind.unseen, true);
    // Radio is closed in the middle: who waits for the tape goes on.
    const closed = view({ done: [] });
    closed.inserting = Symbol('tape');
    closed.ready = new Promise((resolve) => { closed.loaded = resolve; });
    const waits = closed.lead();
    globalThis.document.getElementById = () => ({ hidden: true });
    closed.skip();
    assert.equal(await waits, 0);
  } finally { globalThis.document = kept; }
  // A press of a key before the page may sound says nothing, and breaks nothing.
  const silent = new Sounds(() => 1);
  silent.clunk(.5); silent.key('flip'); silent.plan({ in: 20, play: 90 });
  assert.equal(silent.now, 0);
  const dropped = Object.assign(Object.create(Deck.prototype), { act: { stop() { this.over = true; } }, air: { clear() { this.cleared = true; } } }), { act, air } = dropped;
  dropped.drop();
  assert.ok(act.over && air.cleared && !dropped.act && !dropped.goal);
});

test('only the cassette has a deck that opens, also among the scenes that are made from it', async () => {
  const { placeOf } = await load('radio-places.js');
  for (const name of ['cassette', 'record', 'booth', 'console', 'cartoon']) assert.equal(Boolean((await placeOf(name))[1].DECK), name === 'cassette', name);
  const { one } = await deck();
  one.picture = () => null;                      // what the view gives in a scene without one
  await one.load();
  assert.equal(one.able, false);
  assert.equal(await one.open(), false);
});

test('the set is whole on every screen, and nothing beside the picture is seen', async () => {
  const { fit, WIDE, TALL } = await load('radio-scene.js');
  for (const [wide, high] of [[1440, 900], [1920, 1080], [3440, 1440], [1280, 720], [900, 620], [390, 844], [768, 1024], [320, 568]]) {
    const layout = wide < high * 1.1 ? TALL : WIDE, { one, room: [x, y] } = fit(layout, wide, high), [left, top, across, down] = layout.sheet, { keys } = layout;
    assert.ok(x >= left - 1e-6 && y >= top - 1e-6 && x + wide / one <= left + across + 1e-6 && y + high / one <= top + down + 1e-6, `${wide} × ${high} shows the edge of the picture`);
    assert.ok(keys[0] - keys[2] >= x && keys[0] + keys[2] <= x + wide / one && keys[1] + keys[3] <= y + high / one, `${wide} × ${high} has all its keys`);
  }
});

test('every scene has all its keys on every screen, and one that does not exist is the first', async () => {
  const { chosen, placeOf } = await load('radio-places.js');
  for (const name of ['cassette', 'record', 'booth', 'console', 'cartoon']) {
    const [found, place] = await placeOf(name);
    assert.equal(found, name);
    for (const [wide, high] of [[1440, 900], [3440, 1440], [900, 620], [390, 844], [768, 1024], [320, 568]]) {
      const layout = wide < high * 1.1 ? place.TALL : place.WIDE, { one, room: [x, y] } = place.fit(layout, wide, high), { keys } = layout;
      assert.ok(one > 0 && keys[0] - keys[2] >= x - 1e-6 && keys[0] + keys[2] <= x + wide / one + 1e-6 && keys[1] + keys[3] <= y + high / one + 1e-6, `${name}, ${wide} × ${high} has all its keys`);
    }
  }
  delete localStorage.saved['radio-place'];
  assert.equal(chosen(), 'cassette');
  localStorage.setItem('radio-place', 'constructor');
  assert.equal(chosen(), 'cassette', 'a scene that does not exist is the first');
  localStorage.setItem('radio-place', 'cartoon');
  assert.equal(chosen(), 'cartoon');
  delete localStorage.saved['radio-place'];
});

/** The card of an album in front of a library that keeps what it is told. */
async function card(library) {
  const { Maker } = await load('radio-make.js'), told = [];
  const lists = () => library, find = (id) => library.find((one) => one.id === id);
  const page = {
    playlists: lists, playlist: (id) => find(id)?.songs,
    async list(name, print) { library.push({ id: 'new', name, print, songs: [] }); return 'new'; },
    async change(action, { id, ...rest }) {
      told.push(action);
      const list = find(id);
      if (action === 'add_song') list.songs.push(rest.song);
      if (action === 'remove_song') list.songs = list.songs.filter((song) => song !== rest.song);
      if (action === 'order_playlist') list.songs = rest.songs;
      if (action === 'rename_playlist') list.name = rest.name;
      if (action === 'edit_playlist') for (const [key, value] of Object.entries(rest)) if (value === null) delete list[key]; else list[key] = value;
    },
  };
  const songs = (...ids) => ids.map((id) => ({ id, title: `Song ${id}`, seconds: 200 })), maker = Object.create(Maker.prototype, {
    page: { value: page }, sides: { writable: true, value: [[], []] },
  });
  Object.assign(maker, { id: null, print: 'night', name: { value: '' }, artist: { value: '' }, rows: new Map(songs('a', 'b', 'c', 'd').map((one) => [one.id, one])) });
  return { maker, told, songs };
}

test('an album made in Radio is kept as it lies on its card', async () => {
  const library = [], { maker, told, songs } = await card(library);
  await maker.keep();
  assert.deepEqual(library, [], 'nothing is made before there is a song');
  maker.sides = [songs('b'), []];
  await maker.keep();
  assert.deepEqual(library, [{ id: 'new', name: 'Song b', print: 'night', songs: ['b'], album: true }], 'called like its first song until it has a name');
  maker.sides = [songs('a', 'b'), songs('c', 'd')];
  Object.assign(maker, { name: { value: ' Night ' }, artist: { value: 'South Bank' } });
  await maker.keep();
  assert.deepEqual(library, [{ id: 'new', name: 'Night', print: 'night', songs: ['a', 'b', 'c', 'd'], album: true, artist: 'South Bank', side_b: 'c' }]);
  told.length = 0;
  await maker.keep();
  assert.deepEqual(told, [], 'nothing has changed');
  library[0].cover = 'own.jpg';
  maker.sides = [songs('a'), songs('d')];
  await maker.keep();
  assert.deepEqual([library[0].songs, library[0].side_b, library[0].cover], [['a', 'd'], 'd', 'own.jpg']);
  Object.assign(maker, { print: 'rock', plain: true });
  await maker.keep();
  assert.deepEqual([library[0].print, library[0].cover], ['rock', undefined], 'a print that is chosen takes the place of the picture');
});

test('songs go onto side A until it is full, and side B begins where the album says', async () => {
  const { sideOf } = await load('radio-make.js'), long = { seconds: 900 };
  assert.deepEqual([sideOf([[], []], 2400), sideOf([[long], []], 300), sideOf([[long, long], []], 200), sideOf([[long], [long]], 200)], [0, 0, 1, 1]);
  const { one } = await radio([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
  await one.open({ id: 'list', name: 'Night', songs: ['a', 'b', 'c'], side_b: 'b' });
  await turns();
  const { lay } = await load('radio.js');
  assert.deepEqual(lay(one.songs, one.side).map(({ side }) => side), [0, 1, 1]);
});
