const {test} = require("node:test");
const assert = require("node:assert/strict");
const {recentEpisodes} = require("./episodePush");
const now = Date.parse("2026-12-02T12:00:00Z");
const item = (url, date) => ({title: "Episode", enclosure: {url}, pubDate: date});
test("ignores archive, invalid dates, future dates and missing media", () => {
  assert.deepEqual(recentEpisodes([
    item("https://example.com/old.mp3", "2026-11-01"),
    item("https://example.com/future.mp3", "2026-12-03"),
    item("https://example.com/bad.mp3", "bad"),
    {pubDate: "2026-12-02"},
    item("http://example.com/plain.mp3", "2026-12-02"),
  ], now), []);
});
test("deduplicates media and orders oldest first with stable identity", () => {
  const a = item("https://example.com/a.mp3", "2026-12-02T10:00:00Z");
  const b = item("https://example.com/b.mp3", "2026-12-02T11:00:00Z");
  const selected = recentEpisodes([b, a, a], now);
  assert.equal(selected.length, 2);
  assert.equal(selected[0].url, a.enclosure.url);
  assert.equal(selected[0].id, recentEpisodes([a], now)[0].id);
  assert.equal(selected[0].id.length, 64);
});
