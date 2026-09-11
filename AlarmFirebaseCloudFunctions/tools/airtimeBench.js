/**
 * airtimeBench.js — not deployed, a bench for the feed.
 *
 * Runs airedAt() over every episode in a local feed copy and reports, per show
 * and per cut, how tightly the estimated broadcast start clusters. A tight
 * cluster means publishing is automated and the estimate can be trusted; a
 * wide one means it cannot.
 *
 *   node tools/airtimeBench.js ../testing.xml [firstYear]
 *
 * It lives outside functions/ so it is neither linted by the predeploy hook nor
 * bundled into the deployed function.
 */
"use strict";
const fs = require("fs");
const {classifyEpisode} = require("../functions/showClassifier");
const {airedAt} = require("../functions/airtime");

const path = process.argv[2] || "../testing.xml";
const firstYear = Number(process.argv[3] || 2023);
const raw = fs.readFileSync(path, "utf8");
const items = raw.match(/<item>[\s\S]*?<\/item>/g) || [];

const field = (block, tag) => {
  const match = block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  return match ? match[1].trim() : "";
};
const hhmm = (minutes) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(Math.round(minutes % 60)).padStart(2, "0")}`;

const groups = new Map();

for (const block of items) {
  const pubDate = field(block, "pubDate");
  const duration = field(block, "itunes:duration");
  const enclosure = block.match(/<enclosure[^>]*url="([^"]+)"/);
  if (!enclosure) continue;

  const fileName = decodeURIComponent(enclosure[1].split("/").pop());
  const {showType, withMusic} = classifyEpisode({title: field(block, "title"), fileName});

  const published = new Date(pubDate);
  if (isNaN(published.getTime()) || published.getFullYear() < firstYear) continue;

  // Both cuts are reported: the music-free one is expected to be late, and
  // seeing that in the output is the point.
  const aired = airedAt({pubDate, duration, withMusic: true});
  if (!aired) continue;

  // The feed carries its own UTC offset, so read the clock back in local terms.
  const offset = pubDate.match(/([+-])(\d{2})(\d{2})\s*$/);
  const shift = offset ? (offset[1] === "-" ? -1 : 1) * (Number(offset[2]) * 60 + Number(offset[3])) : 0;
  const local = (aired.getUTCHours() * 60 + aired.getUTCMinutes() + shift + 1440) % 1440;

  const key = `${showType}|${withMusic ? "sa muzikom" : "bez muzike"}`;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(local);
}

console.log(`feed: ${path}, od ${firstYear}. godine\n`);
console.log(`${"emisija".padEnd(24)}${"varijanta".padEnd(12)}${"n".padStart(5)}  ${"median".padStart(7)}  ${"10–90 pct".padStart(14)}  ±20min`);

[...groups.entries()]
    .filter(([, values]) => values.length >= 20)
    .sort((a, b) => b[1].length - a[1].length)
    .forEach(([key, values]) => {
      values.sort((a, b) => a - b);
      const median = values[Math.floor(values.length / 2)];
      const p10 = values[Math.floor(values.length * 0.1)];
      const p90 = values[Math.floor(values.length * 0.9)];
      const within = values.filter((v) => Math.abs(v - median) <= 20).length / values.length;
      const [show, cut] = key.split("|");
      console.log(
          `${show.padEnd(24)}${cut.padEnd(12)}${String(values.length).padStart(5)}  ` +
        `${hhmm(median).padStart(7)}  ${(hhmm(p10) + "–" + hhmm(p90)).padStart(14)}  ` +
        `${(within * 100).toFixed(0).padStart(4)}%`);
    });
