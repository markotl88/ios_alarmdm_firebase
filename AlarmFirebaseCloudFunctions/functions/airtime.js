"use strict";

const {airtimeOffset} = require("./airtimeOffsets");

/**
 * When an episode was broadcast.
 *
 * The feed only carries pubDate — when the file appeared — but publishing is
 * automated and happens as soon as the show ends, so subtracting the running
 * time lands on the moment it started. Measured over 288 Alarm episodes from
 * 2023 on, that estimate falls between 06:58 and 07:03 for 99% of them: a five
 * minute spread across a year and a half.
 *
 * It is computed per episode rather than from a schedule on purpose. A schedule
 * has to be maintained, is wrong whenever the show starts late, and says
 * nothing at all on a day with no show. This says nothing on those days either
 * — but it says it by producing no answer, rather than a confident wrong one.
 *
 * Only meaningful for the full cut. The "bez muzike" version has the music
 * removed, so its running time no longer matches the clock and the same
 * subtraction lands three quarters of an hour late.
 */

/**
 * Reads an iTunes duration as seconds: "2:14:55", "44:10" or "612".
 *
 * @param {string} duration the raw itunes:duration value
 * @return {number} seconds, or 0 when it cannot be read
 */
function durationInSeconds(duration) {
  if (!duration) return 0;
  const parts = String(duration).split(":").map((part) => Number(part.trim()));
  if (parts.some((part) => !Number.isFinite(part))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0];
  return 0;
}

/**
 * @param {object} episode
 * @param {string} episode.pubDate raw pubDate from the feed
 * @param {string} episode.duration iTunes duration
 * @param {boolean} episode.withMusic full cut, not the music-free one
 * @param {string} episode.fileName media file name, for a measured correction
 * @return {Date|null} when the broadcast started, or null when unknown
 */
function airedAt({pubDate, duration, withMusic, fileName}) {
  if (!withMusic || !pubDate) return null;

  const published = new Date(pubDate);
  if (isNaN(published.getTime())) return null;

  const seconds = durationInSeconds(duration);
  // A ten minute floor: anything shorter is a clip or a jingle, and
  // subtracting it from the publish time means nothing.
  if (seconds < 600) return null;

  // pubDate is the upload, and uploading follows the end of the recording by
  // a pause that is never zero and never the same twice — so this lands late
  // unless someone has measured that episode. See airtimeOffsets.js.
  const offset = airtimeOffset(fileName);

  return new Date(published.getTime() - (seconds - offset) * 1000);
}

module.exports = {airedAt, durationInSeconds};
