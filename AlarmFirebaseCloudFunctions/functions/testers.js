/**
 * Sign-ups for the Android closed test.
 *
 * The form is a page on markostajic.com that is linked from nowhere. It asks
 * for one thing - the Google account email the tester uses on Google Play -
 * because that is all Play Console needs to let somebody into a closed track.
 *
 *     testers/{email}   {email, createdAt}
 *
 * The address is the document id, so signing up twice is the same sign-up.
 * The list comes back out as a CSV with one address per line and no header,
 * which is the shape Play Console's "Upload CSV" takes for an email list.
 *
 * The export is behind a key held in Secret Manager (TESTERS_EXPORT_KEY): the
 * addresses are personal data and the URL of a function is not a secret. A
 * wrong key answers 404 so the endpoint does not advertise itself.
 *
 * Testers send feedback from a second page next to the form:
 *
 *     feedback/{auto id}   {kind, message, device, email, createdAt}
 *
 * and it comes out through feedbackCsv with the same key, newest first. That
 * file has a header and a byte-order mark so Excel and Numbers read the
 * Serbian letters correctly.
 */
const functions = require("firebase-functions");
const {defineSecret} = require("firebase-functions/params");
const {initializeApp, getApps} = require("firebase-admin/app");
const {getFirestore, FieldValue} = require("firebase-admin/firestore");
if (!getApps().length) initializeApp();

const EXPORT_KEY = defineSecret("TESTERS_EXPORT_KEY");
const ORIGINS = ["https://markostajic.com", "https://www.markostajic.com"];
const EMAIL = /^[^\s@/]+@[^\s@/]+\.[^\s@/]{2,}$/;

/**
 * The address as it will be stored, or "" when it is not one.
 *
 * Lower-cased, because Google treats addresses that way and a tester who types
 * a capital letter the second time should not be on the list twice. No slash,
 * because it becomes a Firestore document id.
 * @param {*} sent Whatever arrived in the request body.
 * @return {string} A usable address, or "".
 */
function testerEmail(sent) {
  if (typeof sent !== "string") return "";
  const email = sent.trim().toLowerCase();
  return email.length <= 254 && EMAIL.test(email) ? email : "";
}

/**
 * The CSV Play Console takes: one address per line, no header.
 * @param {string[]} emails Addresses, in the order they should appear.
 * @return {string} The file's contents.
 */
function playCsv(emails) {
  return emails.length ? emails.join("\n") + "\n" : "";
}

exports.testerSignup = functions.https.onRequest({cors: ORIGINS, maxInstances: 2}, async (req, res) => {
  if (req.method !== "POST") return res.status(405).send("Method not allowed");
  const body = req.body || {};
  // A field no person can see: if it is filled in, a bot filled it in. Told
  // it worked, so it has no reason to try again.
  if (body.website) return res.status(200).json({ok: true});

  const email = testerEmail(body.email);
  if (!email) return res.status(400).json({error: "email"});

  try {
    await getFirestore().collection("testers").doc(email)
        .create({email, createdAt: FieldValue.serverTimestamp()});
  } catch (error) {
    // ALREADY_EXISTS: already on the list, which is what they asked for.
    if (error.code !== 6) {
      console.error("Error saving tester:", error);
      return res.status(500).json({error: "unavailable"});
    }
  }
  res.status(200).json({ok: true});
});

exports.testersCsv = functions.https.onRequest({secrets: [EXPORT_KEY], maxInstances: 1}, async (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!keyMatches(req.query.key)) return res.status(404).send("Not found");
  try {
    const snapshot = await getFirestore().collection("testers").orderBy("createdAt").get();
    res.set("Content-Type", "text/csv; charset=utf-8");
    res.set("Content-Disposition", "attachment; filename=\"dm-testers.csv\"");
    res.status(200).send(playCsv(snapshot.docs.map((doc) => doc.get("email"))));
  } catch (error) {
    console.error("Error exporting testers:", error);
    res.status(500).send("Export failed");
  }
});

/**
 * Whether the key in the link is the export key.
 *
 * Both sides trimmed: a key pasted into `secrets:set` from `openssl … | pbcopy`
 * carries the newline with it, and a key copied out of a terminal often
 * carries a space.
 * @param {*} sent The key from the query string.
 * @return {boolean} True when it matches.
 */
function keyMatches(sent) {
  const expected = String(EXPORT_KEY.value() || "").trim();
  return typeof sent === "string" && expected.length > 0 && sent.trim() === expected;
}

const KINDS = ["bug", "idea", "praise"];

/**
 * A feedback entry as it will be stored, or null when there is nothing to store.
 *
 * Only the message is required. The kind falls back to "bug" because that is
 * what most testers write about; phone and email are optional and simply
 * dropped when they are not usable, rather than failing the whole entry over them.
 * @param {object} body The request body.
 * @return {object|null} The fields to save, or null.
 */
function feedbackEntry(body) {
  const source = body || {};
  const message = typeof source.message === "string" ? source.message.trim().slice(0, 4000) : "";
  if (!message) return null;
  const kind = KINDS.indexOf(source.kind) !== -1 ? source.kind : "bug";
  const device = typeof source.device === "string" ? source.device.trim().slice(0, 100) : "";
  return {kind, message, device, email: testerEmail(source.email)};
}

/**
 * Rows as a CSV with a header, every field quoted.
 * @param {string[]} header Column names.
 * @param {Array<Array<*>>} rows One array of values per row.
 * @return {string} The file's contents.
 */
function quotedCsv(header, rows) {
  const quote = (value) => `"${String(value === undefined || value === null ? "" : value).replace(/"/g, "\"\"")}"`;
  return [header].concat(rows).map((row) => row.map(quote).join(",")).join("\n") + "\n";
}

exports.testerFeedback = functions.https.onRequest({cors: ORIGINS, maxInstances: 2}, async (req, res) => {
  if (req.method !== "POST") return res.status(405).send("Method not allowed");
  const body = req.body || {};
  if (body.website) return res.status(200).json({ok: true});

  const entry = feedbackEntry(body);
  if (!entry) return res.status(400).json({error: "message"});

  try {
    await getFirestore().collection("feedback").add({...entry, createdAt: FieldValue.serverTimestamp()});
  } catch (error) {
    console.error("Error saving feedback:", error);
    return res.status(500).json({error: "unavailable"});
  }
  res.status(200).json({ok: true});
});

exports.feedbackCsv = functions.https.onRequest({secrets: [EXPORT_KEY], maxInstances: 1}, async (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!keyMatches(req.query.key)) return res.status(404).send("Not found");
  try {
    const snapshot = await getFirestore().collection("feedback").orderBy("createdAt", "desc").get();
    const rows = snapshot.docs.map((doc) => {
      const data = doc.data();
      const created = data.createdAt ? data.createdAt.toDate().toISOString() : "";
      return [created, data.kind, data.message, data.device, data.email];
    });
    res.set("Content-Type", "text/csv; charset=utf-8");
    res.set("Content-Disposition", "attachment; filename=\"dm-feedback.csv\"");
    res.status(200).send("\ufeff" + quotedCsv(["created_at", "kind", "message", "device", "email"], rows));
  } catch (error) {
    console.error("Error exporting feedback:", error);
    res.status(500).send("Export failed");
  }
});

exports.testerEmail = testerEmail;
exports.playCsv = playCsv;
exports.feedbackEntry = feedbackEntry;
exports.quotedCsv = quotedCsv;
