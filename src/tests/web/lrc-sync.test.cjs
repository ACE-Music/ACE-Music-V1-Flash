const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

async function loadLrcSync() {
  const src = fs.readFileSync(path.join(__dirname, "../../web/lrc-sync.js"), "utf8");
  const url = `data:text/javascript;base64,${Buffer.from(src).toString("base64")}`;
  return import(url);
}

test("parseLyricsTimeline parses LRC timestamps, interpolates untagged lines, and applies offset", async () => {
  const { parseLyricsTimeline, findActiveLyricIndex } = await loadLrcSync();
  const raw = [
    "[00:05.00] First line",
    "Middle untagged",
    "[00:15.50] Last line",
  ].join("\n");

  const items = parseLyricsTimeline(raw, 60, { offset: 0.5, anchors: [] });
  assert.equal(items.length, 3);
  assert.equal(items[0].hasLrc, true);
  assert.equal(items[0].time, 5.5);
  assert.equal(items[2].time, 16);
  assert.ok(items[1].time > items[0].time && items[1].time < items[2].time);

  assert.equal(findActiveLyricIndex(items, 4.0), -1);
  assert.equal(findActiveLyricIndex(items, 5.4), 0);
  assert.equal(findActiveLyricIndex(items, 16.0), 2);
});

test("parseLyricsTimeline estimates plain text lines with anchors", async () => {
  const { parseLyricsTimeline } = await loadLrcSync();
  const raw = "[Verse]\nHello world\nSecond line\nThird line";
  const items = parseLyricsTimeline(raw, 100, { offset: 0, anchors: [{ idx: 2, time: 40 }] });
  assert.equal(items.length, 4);
  assert.equal(items[0].isTag, true);
  assert.equal(items[0].hasLrc, false);
  assert.equal(items[2].time, 40);
  assert.ok(items[1].time < 40 && items[3].time > 40);
});
