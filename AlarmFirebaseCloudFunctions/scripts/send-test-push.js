#!/usr/bin/env node
/**
 * Send one push to one device.
 *
 * A topic reaches every install subscribed to it. This takes a registration
 * token, which is one phone - the one that printed it in the log, or showed
 * it under the switches in a debug build.
 *
 * Outside functions/ on purpose: everything in there is uploaded on deploy,
 * and this has no business running in the cloud.
 *
 * Credentials, either one:
 *   gcloud auth application-default login
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json
 *
 * Usage:
 *   node scripts/send-test-push.js <token> [--episode <showType>] [--title t] [--body b]
 *
 * Examples:
 *   node scripts/send-test-push.js "d4uF0z…"
 *   node scripts/send-test-push.js "d4uF0z…" --episode unutrasnjaEmigracija
 *
 * The episode form is the one worth testing twice: once with the app open, to
 * see the banner, and once with the phone locked, to see that tapping it opens
 * that show's episode list and starts nothing.
 */

"use strict";

const admin = require("../functions/node_modules/firebase-admin");

const [, , token, ...rest] = process.argv;

if (!token || token.startsWith("--")) {
  console.error("usage: node scripts/send-test-push.js <token> [--episode <showType>] [--title t] [--body b]");
  process.exit(1);
}

/**
 * Reads --name value out of the remaining arguments.
 * @param {string} name Flag name without the dashes.
 * @return {string|undefined} Its value, when the flag is present.
 */
function flag(name) {
  const at = rest.indexOf(`--${name}`);
  return at === -1 ? undefined : rest[at + 1];
}

const show = flag("episode");
const title = flag("title") || (show ? "Nova epizoda" : "Proba");
const body = flag("body") ||
  (show ? "Tap da otvoriš epizode ove emisije." : "Ako ovo vidiš, isporuka radi.");

admin.initializeApp({
  credential: admin.credential.applicationDefault(),
  projectId: "dasko-i-mladja",
});

const data = show ? {kind: "episode", showType: show} : {kind: "announcement"};

admin.messaging().send({
  token,
  notification: {title, body},
  data,
  apns: {
    payload: {aps: {sound: "default"}},
    // Same episode twice is one notification rather than two.
    headers: show ? {"apns-collapse-id": `episode-${show}`} : {},
  },
}).then((id) => {
  console.log(`sent ${JSON.stringify(data)} -> ${id}`);
  process.exit(0);
}).catch((error) => {
  console.error(`not sent: ${error.message}`);
  // The two that actually happen: the token belongs to another Firebase app
  // (debug build, production plist, or the other way round), or no APNs key
  // has been uploaded for this app.
  process.exit(1);
});
