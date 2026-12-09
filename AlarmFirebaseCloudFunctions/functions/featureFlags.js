/**
 * Which features a given install gets.
 *
 * Not an experiment. There is no randomisation, nothing is measured, and no
 * account is involved: it is a list of anonymous install ids and a default, so
 * a feature can go to one phone first and to everybody later without a build
 * in between. The app asks for its own id and gets back booleans.
 *
 * The list lives in Firestore at config/flags rather than in this file, so
 * moving a device between the groups is an edit in the console and not a
 * deploy:
 *
 *     config/flags
 *       a: {ids: ["<install id>", …], push: true,  radio: true }
 *       b: {                          push: false, radio: false}
 *
 * Group b needs no ids - it is everyone who is not in a. A missing document, a
 * missing group or a missing feature all read as off, which is the app as it
 * shipped; only an explicit true turns anything on. No Firebase in here on
 * purpose: the rules are worth testing without one.
 */

/** The features this build knows about. Anything else in the document is ignored. */
const FEATURES = ["push", "radio"];

/** What the app sends: a UUID it made up on first launch. Nothing else is looked up. */
const INSTALL_ID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/**
 * The flags of one group, as booleans this build understands.
 *
 * Only `true` counts. A feature named in the console but given a string, a
 * number or nothing at all reads as off, because every way of getting this
 * document wrong should leave the app the way it shipped.
 * @param {object|undefined} group One group of the config/flags document.
 * @return {object} A boolean per known feature.
 */
function featuresOf(group) {
  const source = group || {};
  const flags = {};
  for (const feature of FEATURES) flags[feature] = source[feature] === true;
  return flags;
}

/**
 * Which group an install is in, and what that group gets.
 * @param {object|null} config The config/flags document, or null when there is none.
 * @param {string} id The install id, or "" when the caller sent none.
 * @return {{cohort: string, flags: object}} The group's name and its features.
 */
function flagsFor(config, id) {
  const document = config || {};
  const groupA = document.a || {};
  const ids = Array.isArray(groupA.ids) ? groupA.ids : [];
  const cohort = id && ids.indexOf(id) !== -1 ? "a" : "b";
  return {cohort, flags: featuresOf(document[cohort])};
}

/**
 * The id as it will be looked up: a UUID, or "" for anything else.
 *
 * Not an error, because the answer to a caller without an id is the default
 * group - which is also what the app falls back to on a failure.
 * @param {*} sent Whatever arrived in the query string.
 * @return {string} A usable install id, or "".
 */
function installId(sent) {
  return typeof sent === "string" && INSTALL_ID.test(sent) ? sent : "";
}

module.exports = {FEATURES, flagsFor, installId};
