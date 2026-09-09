/**
 * compareClassifiers.js — not deployed, a bench for the feed.
 *
 * Runs the old inline if/else from index.js and the new classifier over every
 * episode in a local feed copy and reports how they differ.
 *
 *   node tools/compareClassifiers.js ../testing.xml
 *
 * It lives outside functions/ so it is neither linted by the predeploy hook nor
 * bundled into the deployed function.
 */
"use strict";
const fs = require("fs");
const {classifyEpisode} = require("../functions/showClassifier");

/** The classification that shipped, lifted verbatim from index.js. */
function oldClassify(fileNameRaw, title) {
  const fileName = (fileNameRaw || "").toLowerCase();
  if (fileName.endsWith("bm.mp3")) return "alarmSaDaskomIMladjom";
  if (fileName.includes("-ljp") || fileName.includes("2020-09-17-125_64") ||
      fileName.includes("2020-09-17-124_64")) return "ljudiIzPodzemlja";
  if (fileName.includes("-nio")) return "naIviciOfsajda";
  if (fileName.includes("rastrojavanje")) return "rastrojavanje";
  if (fileName.includes("večernja_škola") || fileName.includes("vecernja_skola") ||
      fileName.includes("večernjaškolarokenrola") ||
      fileName.includes("vecernjaskolarokenrola")) return "vecernjaSkolaRokenrola";
  if (fileName.includes("sportski_pozdrav") ||
      (title || "").toLowerCase().includes("sportski pozdrav")) return "sportskiPozdrav";
  if (fileName.includes("tople_ljucke_price")) return "topleLjuckePrice";
  if (fileName.startsWith("msdss")) return "mozemoSamoDaSeSlikamo";
  if (fileName.startsWith("pup") || (title || "").includes("PUP")) return "punaUstaPoezije";
  if (fileName.includes("unutrasnja_emigracija") ||
      (title || "").toLowerCase().includes("unutrasnja_emigracija")) return "unutrasnjaEmigracija";
  if (fileName.includes("provizorni_podnevni_program")) return "provizorniPodnevniProgram";
  return "alarmSaDaskomIMladjom";
}

const path = process.argv[2] || "../testing.xml";
const raw = fs.readFileSync(path, "utf8");
const items = raw.match(/<item>[\s\S]*?<\/item>/g) || [];

const oldCounts = {}; const newCounts = {}; const moved = {};
for (const item of items) {
  const titleMatch = item.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/);
  const urlMatch = item.match(/<enclosure[^>]*url="([^"]+)"/);
  const title = titleMatch ? titleMatch[1].trim() : "";
  const url = urlMatch ? urlMatch[1] : "";
  const fileName = decodeURIComponent(url.split("/").pop() || "");

  const before = oldClassify(fileName, title);
  const after = classifyEpisode({title, fileName}).showType;
  oldCounts[before] = (oldCounts[before] || 0) + 1;
  newCounts[after] = (newCounts[after] || 0) + 1;
  if (before !== after) {
    const key = `${before} -> ${after}`;
    (moved[key] = moved[key] || []).push(title.slice(0, 44));
  }
}

console.log(`feed: ${path} (${items.length} epizoda)\n`);
const keys = [...new Set([...Object.keys(oldCounts), ...Object.keys(newCounts)])].sort();
console.log("show".padEnd(28) + "staro".padStart(7) + "novo".padStart(8) + "   razlika");
console.log("-".repeat(58));
for (const k of keys) {
  const a = oldCounts[k] || 0; const b = newCounts[k] || 0;
  const d = b - a;
  console.log(k.padEnd(28) + String(a).padStart(7) + String(b).padStart(8) +
    (d ? String(d > 0 ? `   +${d}` : `   ${d}`) : ""));
}
console.log("\npremesteno:");
Object.entries(moved).sort((a, b) => b[1].length - a[1].length).forEach(([k, list]) => {
  console.log(`  ${String(list.length).padStart(5)}  ${k}`);
  list.slice(0, 2).forEach((t) => console.log(`           npr. ${t}`));
});
