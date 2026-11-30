/**
 * showOverrides.js
 *
 * Episodes the feed gives no way to place, named by hand.
 *
 * The classifier reads the media file name and the episode title, and that is
 * all there is. Most episodes carry the show's name in one or the other, and
 * those are the ones the rules in showClassifier.js are for. A few carry it in
 * neither: a cut published under its own title, an interview named after the
 * guest, something lifted from the video channel. For those, no rule can be
 * written that does not also swallow episodes of other shows - which is how
 * everything unrecognised once ended up labelled Alarm.
 *
 * So they are listed. One line per episode, keyed by the media file name,
 * which is the one thing about an episode that does not get retyped. Compared
 * without regard to case, for the same reason the airtime offsets are: a key
 * copied straight out of the feed keeps its capitals, and a lookup that
 * misses returns nothing and is indistinguishable from not having bothered.
 *
 * The values are rawValues of the `Show` enum in the iOS app. A value that is
 * not one of them puts the episode somewhere the app will read as "ostalo",
 * which is exactly what this file exists to prevent, so check it against the
 * enum rather than against memory.
 */

"use strict";

const OVERRIDES = {
  // Nepopularno mišljenje normally says so in both the title and the file
  // name ("Nepopularno mišljenje 016", 2026-11-19-..._Nepopularno_mišljenje_
  // Lazar_Dinić.mp3). This one is an interview published under its own title
  // and named after the guests, with a _yt suffix - nothing in it says which
  // show it belongs to.
  "2026-11-11-sava_zgo_yt.mp3": "nepopularnoMisljenje",
};

/** Lowercased once, so every lookup does not have to lowercase the keys. */
const BY_LOWER_NAME = new Map(
    Object.entries(OVERRIDES).map(([name, show]) => [name.toLowerCase(), show]),
);

/**
 * The show this episode was assigned by hand, if it was.
 * @param {string} fileName Media file name, with or without its path.
 * @return {string|null} A Show rawValue, or null when there is no entry.
 */
function overrideFor(fileName) {
  const name = String(fileName || "").split("/").pop().toLowerCase();
  return BY_LOWER_NAME.get(name) || null;
}

module.exports = {overrideFor, OVERRIDES};
