// The editor's projects: what a change does to the tracks and clips.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const file = path.resolve(__dirname, '../../web/project-edit.js');
const model = import('data:text/javascript;base64,' + fs.readFileSync(file).toString('base64'));
const S = 48000;
const song = (seconds = 100) => ({kind: 'song', id: 'a', length: seconds * S});
const video = (seconds = 10) => ({kind: 'video', url: '/api/projects/a/media?file=b.mp4', length: seconds * S});
const spans = (m, project, track) => m.onTrack(project, track).map((clip) => [clip.start / S, m.endOf(clip) / S, clip.from / S]);
/** No two clips of a track may ever share a moment. */
function sound(m, project) {
  for (const {id} of project.tracks) {
    const row = m.onTrack(project, id);
    row.forEach((clip, i) => { assert.ok(clip.length >= m.SHORTEST && clip.start >= 0 && Number.isInteger(clip.start)); if (i) assert.ok(clip.start >= m.endOf(row[i - 1]), 'clips overlap'); });
  }
}

test('a clip goes where there is room and never covers another', async () => {
  const m = await model;
  let project = m.newProject();
  const [picture, first] = project.tracks.map(({id}) => id);
  ({project} = m.place(project, song(20), {start: 0}));
  ({project} = m.place(project, song(20), {start: 10 * S}));
  assert.deepEqual(project.tracks.map(({kind}) => kind), ['picture', 'sound', 'sound']);
  assert.deepEqual(spans(m, project, first), [[0, 20, 0]]);
  // Beyond the first clip the first track is free again.
  ({project} = m.place(project, song(5), {start: 20 * S}));
  assert.equal(m.onTrack(project, first).length, 2);
  // A picture track over the first one, below the texts.
  ({project} = m.place(project, video(), {start: 0}));
  ({project} = m.place(project, video(), {start: 0}));
  ({project} = m.place(project, {kind: 'text', text: 'Hi'}, {start: 0}));
  assert.deepEqual(project.tracks.map(({kind}) => kind), ['text', 'picture', 'picture', 'sound', 'sound']);
  assert.equal(project.tracks[2].id, picture);
  sound(m, project);
});

test('a cut, a trim and a speed keep the picture where it was in its source', async () => {
  const m = await model;
  let {project, clip} = m.place(m.newProject(), video(10), {start: 2 * S, link: 'x', fadeIn: S, fadeOut: S});
  let right;
  ({project, right} = m.split(project, 6 * S, new Set()));
  assert.deepEqual(spans(m, project, clip.track), [[2, 6, 0], [6, 12, 4]]);
  const [a, b] = m.onTrack(project, clip.track);
  assert.deepEqual([a.fadeIn, a.fadeOut, b.fadeIn, b.fadeOut], [S, undefined, undefined, S]);
  assert.ok(right.has(b.id) && a.link !== b.link);
  assert.equal(m.split(project, 6 * S).project, project);   // on an edge there is nothing to cut
  // The start goes no further back than the clip before it, the end no further than the source.
  project = m.trim(project, b.id, 'start', 3 * S);
  assert.deepEqual(spans(m, project, clip.track)[1], [6, 12, 4]);
  project = m.trim(project, b.id, 'start', 8 * S);
  project = m.trim(project, b.id, 'end', 99 * S);
  assert.deepEqual(spans(m, project, clip.track)[1], [8, 12, 6]);
  project = m.trim(project, b.id, 'start', 0);
  assert.deepEqual(spans(m, project, clip.track)[1], [6, 12, 4]);
  project = m.setSpeed(project, b.id, 2);
  assert.deepEqual(spans(m, project, clip.track)[1], [6, 9, 4]);
  project = m.trim(project, b.id, 'end', 99 * S);
  assert.deepEqual(spans(m, project, clip.track)[1], [6, 9, 4]);
  assert.deepEqual(m.onTrack(m.split(project, 7 * S).project, clip.track).at(-1).from, 6 * S);
  sound(m, project);
});

test('clips move together, and a clip without room gets a track', async () => {
  const m = await model;
  let project = m.newProject(), a, b, c;
  ({project, clip: a} = m.place(project, video(4), {start: 0, link: 'x'}));
  ({project, clip: b} = m.place(project, song(4), {start: 0, link: 'x'}));
  ({project, clip: c} = m.place(project, video(4), {start: 6 * S}));
  const pair = m.together(project, new Set([a.id]));
  assert.equal(pair.size, 2);
  let next = m.move(project, pair, S, {lead: a.id});
  assert.deepEqual([m.clipOf(next, a.id).start, m.clipOf(next, b.id).start], [S, S]);
  assert.equal(m.clipOf(m.move(project, pair, -9 * S), a.id).start, 0);
  next = m.move(project, pair, 5 * S, {lead: a.id});            // onto c
  assert.equal(next.tracks.length, project.tracks.length + 1);
  assert.notEqual(m.clipOf(next, a.id).track, a.track);
  assert.equal(m.move(project, new Set([c.id]), 0, {lead: c.id, to: b.track}).clips.find(({id}) => id === c.id).track, c.track);   // a video is no sound
  // Changing places inside a group is no collision.
  assert.equal(m.clipOf(m.move(project, new Set([a.id, c.id]), 5 * S, {lead: a.id}), c.id).start, 11 * S);
  sound(m, next);
});

test('a locked track does not change', async () => {
  const m = await model;
  let {project, clip} = m.place(m.newProject(), video(4));
  project = m.setTrack(project, clip.track, {locked: true});
  const ids = new Set([clip.id]);
  for (const next of [m.move(project, ids, S), m.trim(project, clip.id, 'end', S), m.split(project, 2 * S).project, m.remove(project, ids), m.setSpeed(project, clip.id, 2)]) assert.equal(next, project);
  const {project: more, clip: other} = m.place(project, video(4), {start: 9 * S, track: clip.track});
  assert.notEqual(other.track, clip.track);
  sound(m, more);
});

test('taking out with and without closing the gap, and copies', async () => {
  const m = await model;
  let project = m.newProject(), list = [];
  for (let i = 0; i < 3; i++) { let clip; ({project, clip} = m.place(project, video(2), {start: i * 2 * S})); list.push(clip); }
  const ids = new Set([list[1].id]);
  assert.deepEqual(spans(m, m.remove(project, ids), list[0].track), [[0, 2, 0], [4, 6, 0]]);
  assert.deepEqual(spans(m, m.remove(project, ids, {ripple: true}), list[0].track), [[0, 2, 0], [2, 4, 0]]);
  const {project: more, ids: put} = m.paste(project, list.slice(1), 6 * S);
  assert.equal(put.size, 2);
  assert.deepEqual(spans(m, more, list[0].track).slice(3), [[6, 8, 0], [8, 10, 0]]);
  sound(m, more);
});

test('solo wins over mute, and an edge catches the nearest time', async () => {
  const m = await model;
  let project = m.addTrack(m.newProject(), 'sound').project;
  const [a, b] = project.tracks.filter(({kind}) => kind === 'sound');
  assert.equal(m.heard(project).length, 2);
  project = m.setTrack(project, a.id, {mute: true});
  assert.deepEqual(m.heard(project).map(({id}) => id), [b.id]);
  assert.deepEqual(m.heard(m.setTrack(project, a.id, {solo: true})).map(({id}) => id), [a.id]);
  // The end of what is moved can catch as well as its start.
  assert.deepEqual(m.catchOn([0, 100], 55, [0, 50, 160], 10), {by: 50, at: 50});
  assert.deepEqual(m.catchOn([0, 100], 57, [0, 50, 160], 5), {by: 60, at: 160});
  assert.deepEqual(m.catchOn([0], 30, [0, 50], 5), {by: 30, at: null});
});

test('steps are taken back and made again', async () => {
  const m = await model;
  const first = m.newProject(), second = m.place(first, video()).project, history = new m.History(first);
  assert.equal(history.add(first), false);
  history.add(second);
  assert.equal(history.move(-1), first);
  assert.equal(history.move(-1), null);
  assert.equal(history.move(1), second);
  history.move(-1);
  history.add({...first, name: 'x'});
  assert.ok(!history.canRedo && history.canUndo);
});

test('a saved project comes back the same, and a damaged one safely', async () => {
  const m = await model;
  let {project, clip} = m.place(m.newProject({name: 'Film', ratio: '9:16'}), video(4), {start: S});
  assert.deepEqual(m.readProject(JSON.parse(JSON.stringify(project))), project);
  assert.equal(m.readProject({version: 2}), null);
  const bad = {...project, tracks: project.tracks.slice(0, 1), clips: [...project.clips, {...clip}, {...clip, id: 'over'}, {...clip, id: 'far', start: 9 * S, source: {kind: 'video', url: 'https://example.com/x.mp4'}}, {id: 'none'}, null]};
  const read = m.readProject(bad);
  assert.equal(read.clips.length, 1);
  assert.deepEqual(read.tracks.map(({kind}) => kind), ['picture', 'sound']);
  sound(m, read);
});

test('a thousand random changes never make two clips overlap', async () => {
  const m = await model;
  let seed = 7;
  const random = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  let project = m.newProject();
  for (let i = 0; i < 1000; i++) {
    const clip = project.clips[random(Math.max(1, project.clips.length))], ids = new Set(clip ? [clip.id] : []), time = random(60 * S);
    const what = random(8);
    if (!clip || what === 0) project = m.place(project, random(2) ? video(1 + random(9)) : song(1 + random(30)), {start: time}).project;
    else if (what === 1) project = m.move(project, ids, time - 30 * S, {lead: clip.id, to: project.tracks[random(project.tracks.length)].id});
    else if (what === 2) project = m.trim(project, clip.id, random(2) ? 'start' : 'end', time);
    else if (what === 3) project = m.split(project, time).project;
    else if (what === 4) project = m.remove(project, ids, {ripple: Boolean(random(2))});
    else if (what === 5) project = m.setSpeed(project, clip.id, 0.5 + random(4) / 2);
    else if (what === 6) project = m.paste(project, [clip], time).project;
    else project = m.move(project, new Set(project.clips.slice(0, 3).map(({id}) => id)), time - 30 * S, {lead: clip.id});
    sound(m, project);
    if (project.clips.length > 40) project = m.remove(project, new Set(project.clips.slice(0, 20).map(({id}) => id)));
  }
  for (const clip of project.clips) assert.ok(clip.from + clip.length * (clip.speed || 1) <= clip.source.length + 4, 'past the end of its source');
});
