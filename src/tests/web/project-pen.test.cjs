// The pen: a mask of any shape, point by point.
const assert = require('node:assert/strict');
const test = require('node:test');
const { WORDS, page } = require('./modules.cjs');

const load = page({'/i18n.js': WORDS}), shapes = load('project-effects.js'), pen = load('project-pen.js');
const drop = [[0, -0.4], [0.4, 0.1, 0, -0.2, 0, 0.2], [-0.4, 0.1, 0, 0.2, 0, -0.2]];

test('a point put on the line leaves the shape as it is', async () => {
  const {insertPoint} = await pen, {bent} = await shapes;
  const outline = (points) => points.flatMap((one, i) => Array.from({length: 400}, (_, k) => bent(one, points[(i + 1) % points.length], k / 400)));
  const before = outline(drop);
  for (const [i, at] of [[0, 0.3], [1, 0.5], [2, 0.8]]) {
    const more = insertPoint(drop, i, at);
    assert.equal(more.length, 4);
    for (const [x, y] of outline(more)) assert.ok(before.some(([u, v]) => Math.hypot(x - u, y - v) < 0.004), `${x}, ${y}`);
  }
  assert.deepEqual(insertPoint([[0, 0], [1, 0], [0, 1]], 0, 0.5)[1], [0.5, 0], 'on a straight line it is a corner');
});

test('the graphics card gets no more corners than it has room for', async () => {
  const {cornersOf, newMask} = await shapes;
  assert.deepEqual(cornersOf([[0, 0], [1, 0], [0, 1]]), [[0, 0], [1, 0], [0, 1]]);
  assert.ok(cornersOf(drop).length > 50);
  const many = Array.from({length: 40}, (_, i) => [Math.cos(i), Math.sin(i), 0.01, 0, -0.01, 0]);
  assert.ok(cornersOf(many).length <= 80 && cornersOf(many).length >= 40);
  assert.deepEqual([newMask('pen').points, newMask('pen').closed, newMask('circle').points], [[], false, undefined]);
});
