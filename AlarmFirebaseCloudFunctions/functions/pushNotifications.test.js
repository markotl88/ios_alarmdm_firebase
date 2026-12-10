/* eslint-disable require-jsdoc -- Test doubles only. */
const {test} = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const {recentEpisodes} = require("./episodePush");

// Run the actual scheduled handler against transactional in-memory persistence.
// This verifies first-run behavior and retry leases without contacting FCM.
const harness = () => {
  const records = new Map();
  const sent = [];
  let items = [];
  let fail = false;
  const timestamp = (n) => ({toMillis: () => n});
  const db = {
    doc: (path) => ({path, update: async (value) => records.set(path, {...records.get(path), ...value})}),
    runTransaction: async (fn) => fn({
      get: async (ref) => ({exists: records.has(ref.path), data: () => records.get(ref.path)}),
      create: (ref, value) => records.set(ref.path, value),
      set: (ref, value) => records.set(ref.path, value),
    }),
  };
  const dependencies = {
    "firebase-functions/v2/scheduler": {onSchedule: (_, handler) => handler},
    "firebase-admin/app": {getApps: () => [1]},
    "firebase-admin/firestore": {getFirestore: () => db, Timestamp: {
      now: () => timestamp(Date.now()), fromMillis: timestamp,
    }},
    "firebase-admin/messaging": {getMessaging: () => ({send: async (message) => {
      if (fail) throw new Error("FCM unavailable");
      sent.push(message);
      return "message-id";
    }})},
    "rss-parser": class {
      async parseURL() {
        return {items};
      }
    },
    "./episodePush": {recentEpisodes},
    "./showClassifier": {classifyEpisode: () => ({showType: "alarmSaDaskomIMladjom"})},
  };
  const exports = {};
  vm.runInNewContext(fs.readFileSync(require.resolve("./pushNotifications"), "utf8"), {
    require: (name) => dependencies[name], exports, Date,
  });
  return {records, sent, timestamp, run: exports.notifyNewEpisodes,
    feed: (value) => {
      items = value;
    }, failing: (value) => {
      fail = value;
    }};
};
const episode = () => ({title: "Nova", enclosure: {url: "https://example.com/new.mp3"},
  pubDate: new Date(Date.now() - 60000).toISOString()});

test("first run seeds baseline without broadcasting archive", async () => {
  const h = harness();
  h.feed([episode()]);
  await h.run();
  assert.ok(h.records.has("pushState/episodes"));
  assert.equal(h.sent.length, 0);
});
test("new episode sends once across repeated invocations", async () => {
  const h = harness();
  h.records.set("pushState/episodes", {startedAt: h.timestamp(Date.now() - 120000)});
  h.feed([episode()]);
  await h.run();
  await h.run();
  assert.equal(h.sent.length, 1);
  assert.equal(h.sent[0].condition, "'ios_episodes' in topics || 'android_episodes' in topics");
  assert.equal(h.sent[0].android.notification.channelId, "new_episodes");
  assert.equal(h.sent[0].data.kind, "episode");
});
test("failed send is retried only after the reservation expires", async () => {
  const h = harness();
  h.records.set("pushState/episodes", {startedAt: h.timestamp(Date.now() - 120000)});
  h.feed([episode()]);
  h.failing(true);
  await assert.rejects(h.run(), /FCM unavailable/);
  h.failing(false);
  await h.run();
  assert.equal(h.sent.length, 0);
  for (const [key, value] of h.records) {
    if (key.startsWith("pushEpisodes/")) value.leaseUntil = h.timestamp(0);
  }
  await h.run();
  assert.equal(h.sent.length, 1);
});
test("empty feed cannot establish baseline", async () => {
  const h = harness();
  await assert.rejects(h.run(), /Empty feed/);
  assert.equal(h.records.size, 0);
});
