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
 * Credentials, any one of:
 *   --key /path/to/service-account.json
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json
 *   gcloud auth application-default login   (only if gcloud is installed)
 *
 * The key comes from Firebase console → Project settings → Service accounts →
 * Generate new private key. Keep it outside this repository.
 *
 * Usage:
 *   node scripts/send-test-push.js <token> [--episode <showType>] [--link <url>]
 *                                          [--title t] [--body b] [--key path]
 *
 * Examples:
 *   node scripts/send-test-push.js "d4uF0z…" --key ~/keys/dasko-push.json
 *   node scripts/send-test-push.js "d4uF0z…" --episode unutrasnjaEmigracija
 *   node scripts/send-test-push.js "d4uF0z…" --link https://www.patreon.com/daskoimladja
 *
 * A --link push opens that page in the browser on tap. The app only opens
 * patreon.com, so this is for support campaigns and nothing else - including
 * the shows that have a Patreon but no page of their own in the app.
 *
 * The episode form is the one worth testing twice: once with the app open, to
 * see the banner, and once with the phone locked, to see that tapping it opens
 * that show's episode list and starts nothing.
 */

"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const admin = require("../functions/node_modules/firebase-admin");

const [, , token, ...rest] = process.argv;

if (!token || token.startsWith("--")) {
  console.error("usage: node scripts/send-test-push.js <token> [--episode <showType>] [--link <url>] [--title t] [--body b] [--key path]");
  process.exit(1);
}

if (token.startsWith("<") || token.length < 60) {
  console.error(`That does not look like a registration token: ${token}`);
  console.error("It is the long string the debug build logs as \"fcm token: …\", and shows under the switches in Ostalo → Obaveštenja.");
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
const link = flag("link");

if (show && link) {
  console.error("--episode and --link are two different taps; send one or the other.");
  process.exit(1);
}

// The allowlist in PushNotifications.swift, repeated here so a typo fails
// before the push rather than as a notification that does nothing on tap.
if (link && !/^https:\/\/(www\.)?patreon\.com\//.test(link)) {
  console.error(`The app opens patreon.com and nothing else, so it would ignore ${link}`);
  process.exit(1);
}

/** @return {string} The default title, by what the tap does. */
function defaultTitle() {
  if (show) return "Nova epizoda";
  if (link) return "Podrži emisiju";
  return "Proba";
}

/** @return {string} The default body, by what the tap does. */
function defaultBody() {
  if (show) return "Tap da otvoriš epizode ove emisije.";
  if (link) return "Tap vodi na Patreon.";
  return "Ako ovo vidiš, isporuka radi.";
}

const title = flag("title") || defaultTitle();
const body = flag("body") || defaultBody();

/**
 * Something to sign the request with.
 *
 * Checked before the send rather than after: applicationDefault() with no
 * credentials anywhere falls through to the metadata server, which exists
 * only inside Google Cloud, and the failure then reads "getaddrinfo ENOTFOUND
 * metadata.google.internal" - which says nothing about what is missing.
 * @return {object} A firebase-admin credential.
 */
function credential() {
  const keyPath = flag("key") || process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (keyPath) {
    const resolved = keyPath.startsWith("~")
      ? path.join(os.homedir(), keyPath.slice(1))
      : keyPath;
    if (!fs.existsSync(resolved)) {
      console.error(`No service account key at ${resolved}`);
      process.exit(1);
    }
    return admin.credential.cert(JSON.parse(fs.readFileSync(resolved, "utf8")));
  }

  const adc = path.join(os.homedir(), ".config", "gcloud", "application_default_credentials.json");
  if (fs.existsSync(adc)) return admin.credential.applicationDefault();

  console.error("No credentials. Either:");
  console.error("  1. Firebase console → Project settings → Service accounts → Generate new private key,");
  console.error("     save it outside this repository, and pass --key /path/to/that.json");
  console.error("  2. or, with gcloud installed: gcloud auth application-default login");
  console.error("");
  console.error("Neither is needed for a one-off: Firebase console → Messaging → step 1 → Send test message.");
  process.exit(1);
}

admin.initializeApp({credential: credential(), projectId: "dasko-i-mladja"});

let data = {kind: "announcement"};
if (show) data = {kind: "episode", showType: show};
else if (link) data = {kind: "link", url: link};

admin.messaging().send({
  token,
  notification: {title, body},
  data,
  // The Android app's two channels; an iOS token ignores this block.
  android: {notification: {channelId: show ? "new_episodes" : "announcements"}},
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
