"use strict";

/**
 * Per-episode corrections to the derived broadcast start, in seconds.
 *
 * The chain is:
 *
 *     start -> running time -> end -> (a pause) -> upload, which is pubDate
 *
 * So pubDate minus the running time gives the start plus that pause, and the
 * pause is never zero and never the same twice. Measured over the 2023-24 feed
 * it varies by about 4 minutes for Alarm and 16 for Unutrašnja emigracija.
 *
 * Nothing available says when a recording began — not the feed, which carries
 * eleven tags and no timestamp beyond pubDate; not the file, which has no ID3
 * at all; not the HTTP headers, where Last-Modified is the same value again.
 * So there is nothing to derive this from. It is measured once per episode and
 * written here.
 *
 * The error is one-directional, which is worth keeping: the pause is always
 * positive, so an uncorrected bookmark always lands early and never late, and
 * whatever you are looking for is always ahead of where it dropped you. A
 * blanket correction would trade that for missing in both directions.
 *
 * Sign follows the broadcast, not the arithmetic:
 *
 *     the show began 2 minutes earlier than the estimate   ->  -120
 *     the show began 3 minutes 15 seconds later            ->  +195
 *
 * To measure one: open a bookmark caught on live radio, find where the moment
 * actually is, and take (real position - shown position). A bookmark sitting
 * five minutes early means the show began five minutes earlier than the
 * estimate, so the number is negative.
 *
 * Zero, the default, does not mean correct. It means not measured.
 *
 * Keys are matched without regard to case, so a name copied straight out of
 * the feed works as it appears there.
 */

/** Keyed by the media file name from the enclosure URL. */
const EPISODE_OFFSETS = {
  // Measured: a moment pressed at 00:38:45 was placed at 00:32:19, so the
  // broadcast began 386 seconds before the estimate — 11:02:41 rather than
  // 11:09:07. Alarm the same week needs nothing, which says the six and a half
  // minutes are this uploader's pause and not something about the show.
  "2026-09-11-Unutrasnja_emigracija_327.mp3": -386,
};

/**
 * Looked up without regard to case. The feed writes the name one way and
 * index.js lowercases it before anything else sees it, so a key copied
 * straight out of the feed would never match — which is exactly what happened
 * the first time.
 */
const NORMALISED = Object.fromEntries(
    Object.entries(EPISODE_OFFSETS).map(([name, offset]) => [name.toLowerCase(), offset]),
);

/**
 * @param {string} fileName media file name from the enclosure
 * @return {number} seconds to add to the derived start, 0 when not measured
 */
function airtimeOffset(fileName) {
  if (!fileName) return 0;
  const offset = NORMALISED[String(fileName).toLowerCase()];
  return Number.isFinite(offset) ? offset : 0;
}

module.exports = {airtimeOffset, EPISODE_OFFSETS};
