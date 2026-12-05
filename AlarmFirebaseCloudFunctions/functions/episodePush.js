const {createHash} = require("node:crypto");

/**
 * Select recent publications; URL is also the app's episode identity.
 * @param {Array} items Parsed feed items.
 * @param {number} now Current epoch time in milliseconds.
 * @return {Array} Unique recent episodes, oldest first.
 */
function recentEpisodes(items, now = Date.now()) {
  const unique = new Map();
  for (const item of items) {
    const url = item.enclosure && item.enclosure.url;
    const published = Date.parse(item.isoDate || item.pubDate);
    if (!url || !url.startsWith("https://") || !Number.isFinite(published) ||
        published > now || now - published > 24 * 60 * 60 * 1000) continue;
    const id = createHash("sha256").update(url).digest("hex");
    unique.set(id, {id, url, title: (item.title || "Nova epizoda").slice(0, 180), published});
  }
  return [...unique.values()].sort((a, b) => a.published - b.published);
}
module.exports = {recentEpisodes};
