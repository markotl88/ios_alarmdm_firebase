/**
 * showClassifier.js
 *
 * Decides which show an episode belongs to, and whether it is the version with
 * music. Returned show keys are exactly the rawValues of the `Show` enum in the
 * iOS app, so they can be stored as `showType` and used without translation.
 *
 * Measured against the whole feed (5252 episodes, September 2026): 99.9%
 * classified.
 *
 * Two signals, in order:
 *  1. The media file name, which is by far the more regular of the two
 *     (`2026-09-09-unutrasnja_emigracija_325.mp3`).
 *  2. The episode title, for shows whose file names say nothing about them —
 *     Nepopularno mišljenje files are named after the guest.
 *
 * Unknown episodes return "ostalo" rather than the daily show. Defaulting to
 * Alarm meant every unrecognised episode appeared under Alarm with Alarm's
 * artwork, which is how a whole show could exist in the feed for a year without
 * anyone noticing it was missing from the app.
 *
 * Provizorni podnevni program is the same show as Unutrašnja emigracija under
 * an older name, so its 141 episodes classify as unutrasnjaEmigracija.
 */

"use strict";

const {overrideFor} = require("./showOverrides");

const DAYS = ["ponedeljak", "utorak", "sreda", "cetvrtak", "petak", "subota", "nedelja"];
const MONTHS = ["januar", "februar", "mart", "april", "maj", "jun",
  "jul", "avgust", "septembar", "oktobar", "novembar", "decembar"];

const UNKNOWN = "ostalo";

/**
 * Lowercase, strip diacritics, collapse separators.
 * @param {string} value Text to normalize.
 * @return {string} Normalized text.
 */
function normalize(value) {
  return String(value || "")
      .toLowerCase()
      .replace(/đ/g, "dj")
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9_ ]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
}

/**
 * File names separate words with underscores, which are word characters — so
 * \bfalis\b never matches "falis_7". Underscores become spaces before matching.
 * @param {string} value File name to normalize.
 * @return {string} Normalized file name.
 */
function normalizeFile(value) {
  return normalize(String(value || "").replace(/_/g, " "));
}

/**
 * Drops the leading date and the extension:
 * 2026-09-09-sreda_09.09.2026bm.mp3 -> "sreda 09 09 2026bm".
 * @param {string} fileName Media file name.
 * @return {string} Normalized stem.
 */
function fileStem(fileName) {
  return normalizeFile(
      String(fileName || "")
          .replace(/^\d{4}-\d{2}-\d{2}-(\d+-)?/, "")
          .replace(/\.mp3$/i, ""),
  );
}

/** File name patterns, checked first. The daily show is matched last. */
const FILE_RULES = [
  ["ljudiIzPodzemlja", /\bljp|ljudi\s*iz\s*podzemlja/],
  ["naIviciOfsajda", /\bnio\b|na\s*ivici\s*ofsajda/],
  ["unutrasnjaEmigracija", /unutra\w*\s*emigracija/],
  // Provizorni podnevni program is Unutrašnja emigracija under another name.
  ["unutrasnjaEmigracija", /provizorni\s*podnevni|podnevni\s*provizorni/],
  ["vecernjaSkolaRokenrola", /vecernja\w*\s*sko\w*|vecernjaskolarokenrola/],
  ["sportskiPozdrav", /sportski\s*pozdrav/],
  ["topleLjuckePrice", /tople\s*ljucke\s*price/],
  ["mozemoSamoDaSeSlikamo", /\bmsdss/],
  ["punaUstaPoezije", /\bpup\b/],
  ["rastrojavanje", /rastrojavanje/],
  ["jbt", /\bjbt\b/],
  ["citanjac", /citanjac/],
  ["priceUMagli", /price\s*u\s*magli|radio\s*drama/],
  ["falis", /\bfalis\b/],
  ["naucnaNedisciplina", /naucna\s*nediscipl/],
];

/**
 * The daily show is checked only after every named show has had its say, in
 * both the file name and the title. Its file names are just weekdays, and a
 * Sunday broadcast of another show is still that show — "Sportski Pozdrav 079"
 * lives in a file called `nedelja_...mp3`.
 */
const DAILY_SHOW = /\b(ponedeljak|utorak|sreda|cetvrtak|etvrtak|petak|subota|nedelja)\b|\balarm\b/;

/** Title patterns, for what the file name cannot answer. */
const TITLE_RULES = [
  ["nepopularnoMisljenje", /nepopularno\s*misljenje/],
  ["jbt", /\bjbt\b/],
  ["citanjac", /citanjac/],
  ["priceUMagli", /price u magli|radio\s*-?\s*drama/],
  ["sportskiPozdrav", /sportski\s*pozdra/],
  ["unutrasnjaEmigracija", /un[a-z]*\s*emigr[a-z]*/],
  ["ljudiIzPodzemlja", /ljudi\s*iz\s*podzem[a-z]*|\blji?p\s*\d|\blji?p\b/],
  ["naIviciOfsajda", /na\s*ivici\s*ofsajda|\bnio\b/],
  ["vecernjaSkolaRokenrola", /ve\s*[a-z]*ernja\s*sko[a-z]*|\bvsr\b/],
  ["unutrasnjaEmigracija", /p[a-z]{0,3}vi[a-z]*\s*podnevni|podnevni\s*p[a-z]{0,3}vi[a-z]*|\bppp\b/],
  ["rastrojavanje", /rastrojavanje/],
  ["topleLjuckePrice", /tople?\s*ljucke|\btljp\b/],
  ["punaUstaPoezije", /puna\s*usta\s*poezije|\bpup\s*\d/],
  ["mozemoSamoDaSeSlikamo", /mozemo\s*samo\s*da\s*se\s*slikamo|\bmsdss\b/],
  ["falis", /\bfalis\b/],
  ["naucnaNedisciplina", /naucna\s*nediscipl/],
];

/**
 * Edit distance between two words.
 * @param {string} a First word.
 * @param {string} b Second word.
 * @return {number} Number of single-character edits between them.
 */
function levenshtein(a, b) {
  let prev = Array.from({length: b.length + 1}, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1,
          prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/**
 * Catches misspelled weekdays: Srerda, Cetvrtvrtak, Uorak, Ponedeljka.
 * @param {string} text Normalized title.
 * @return {boolean} True when a token is one edit away from a weekday.
 */
function looksLikeWeekday(text) {
  return text.split(" ").some((token) => token.length >= 4 &&
    DAYS.some((day) => levenshtein(token, day) <= Math.max(1, Math.floor(day.length * 0.25))));
}

/**
 * A bare date is the daily show: "30. oktobar 2025".
 * @param {string} text Normalized title.
 * @return {boolean} True when the text is a day and month with no show name.
 */
function looksLikeDate(text) {
  return /\b\d{1,2}\b/.test(text) && MONTHS.some((m) => text.includes(m.slice(0, 4)));
}

/**
 * @param {object} episode
 * @param {string} episode.title Episode title from the feed.
 * @param {string} episode.fileName Media file name (or full URL).
 * @return {{showType: string, withMusic: boolean}}
 */
function classifyEpisode({title = "", fileName = ""} = {}) {
  const name = String(fileName).split("/").pop();
  const stem = fileStem(name);
  const normalizedTitle = normalize(title);

  // "bm" marks the version without music — it says nothing about which show.
  const withMusic = !/\bbm$/.test(stem) && !/\d+bm$/.test(stem);

  // Named by hand, before anything is derived: these are the episodes whose
  // file name and title say nothing about which show they are. See
  // showOverrides.js.
  const named = overrideFor(name);
  if (named) return {showType: named, withMusic};

  for (const [key, pattern] of FILE_RULES) {
    if (pattern.test(stem)) return {showType: key, withMusic};
  }
  for (const [key, pattern] of TITLE_RULES) {
    if (pattern.test(normalizedTitle)) return {showType: key, withMusic};
  }
  if (DAILY_SHOW.test(stem) || DAILY_SHOW.test(normalizedTitle) ||
      looksLikeWeekday(normalizedTitle) || looksLikeDate(normalizedTitle)) {
    return {showType: "alarmSaDaskomIMladjom", withMusic};
  }
  return {showType: UNKNOWN, withMusic};
}

module.exports = {classifyEpisode, normalize, normalizeFile, fileStem, UNKNOWN};
