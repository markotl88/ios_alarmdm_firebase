const {onSchedule} = require("firebase-functions/v2/scheduler");
const {initializeApp, getApps} = require("firebase-admin/app");
const {getFirestore, Timestamp} = require("firebase-admin/firestore");
const {getMessaging} = require("firebase-admin/messaging");
const Parser = require("rss-parser");
const {recentEpisodes} = require("./episodePush");
const {classifyEpisode} = require("./showClassifier");
if (!getApps().length) initializeApp();

// A dedicated collection is server-only; no installation tokens are stored here.
// First invocation establishes a baseline. Each following run reserves an episode
// before sending. A crash after FCM accepts a message can still cause a duplicate
// on retry: FCM offers no idempotency key. APNs collapse IDs reduce that window.
exports.notifyNewEpisodes = onSchedule({
  schedule: "every 15 minutes", timeZone: "Europe/Belgrade",
  region: "us-central1", timeoutSeconds: 120, memory: "256MiB",
  maxInstances: 1, retryCount: 0,
}, async () => {
  const feed = await new Parser({timeout: 30000}).parseURL("https://podcast.daskoimladja.com/feed.xml");
  if (!feed.items || !feed.items.length) throw new Error("Empty feed; baseline not changed");
  const episodes = recentEpisodes(feed.items);
  const db = getFirestore();
  const stateRef = db.doc("pushState/episodes");
  const baseline = await db.runTransaction(async (tx) => {
    const state = await tx.get(stateRef);
    if (state.exists) return state.data().startedAt.toMillis();
    const startedAt = Timestamp.now();
    tx.create(stateRef, {startedAt});
    return startedAt.toMillis();
  });
  for (const episode of episodes) {
    // Older publication dates are deliberately ignored, including backfills.
    if (episode.published <= baseline) continue;
    const ref = db.doc(`pushEpisodes/${episode.id}`);
    const reserved = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists) {
        const data = snap.data();
        if (data.sentAt || data.leaseUntil.toMillis() > Date.now()) return false;
      }
      tx.set(ref, {leaseUntil: Timestamp.fromMillis(Date.now() + 5 * 60 * 1000)});
      return true;
    });
    if (!reserved) continue;
    const {showType} = classifyEpisode({title: episode.title, fileName: episode.url.split("/").pop().toLowerCase()});
    // One message for both platforms, so a retry can never have reached
    // one of them and not the other. Each platform ignores the other's block.
    const messageId = await getMessaging().send({
      condition: "'ios_episodes' in topics || 'android_episodes' in topics",
      notification: {title: "Nova epizoda", body: episode.title},
      data: {kind: "episode", showType, episodeURL: episode.url},
      android: {
        collapseKey: episode.id,
        ttl: 86400 * 1000,
        notification: {channelId: "new_episodes", tag: episode.id},
      },
      apns: {
        headers: {"apns-collapse-id": episode.id, "apns-expiration": String(Math.floor(Date.now() / 1000) + 86400)},
        payload: {aps: {"sound": "default", "thread-id": "new-episodes"}},
      },
    });
    await ref.update({sentAt: Timestamp.now(), messageId});
  }
});
