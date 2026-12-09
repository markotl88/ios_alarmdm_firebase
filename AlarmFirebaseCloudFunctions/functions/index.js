/**
 * Import function triggers from their respective submodules:
 *
 * const {onCall} = require("firebase-functions/v2/https");
 * const {onDocumentWritten} = require("firebase-functions/v2/firestore");
 *
 * See a full list of supported triggers at https://firebase.google.com/docs/functions
 */

const functions = require("firebase-functions");
const Parser = require("rss-parser");
const {initializeApp, getApps} = require("firebase-admin/app");
const {getFirestore} = require("firebase-admin/firestore");
const {airedAt} = require("./airtime");
const {classifyEpisode} = require("./showClassifier");
const {flagsFor, installId} = require("./featureFlags");
const parser = new Parser();
if (!getApps().length) initializeApp();

// RSS feed URL
const RSS_FEED_URL = "https://podcast.daskoimladja.com/feed.xml";
const LIVESTREAM_URL = "https://stream.daskoimladja.com/proxy/daskomladja/stream";

// Cloud Function to fetch and paginate podcasts with Show filtering
exports.getPodcasts = functions.https.onRequest(async (req, res) => {
  try {
    // Parse the RSS feed
    const feed = await parser.parseURL(RSS_FEED_URL);

    // Parse the query parameters (in snake_case)
    const queryDate = req.query.date ? new Date(req.query.date) : null;
    const isBefore = req.query.is_before === "true"; // boolean flag
    const showQuery = req.query.show; // Allow filtering by show

    // Pagination setup
    const page = parseInt(req.query.page) || 1;
    const pageSize = 100; // Set to 100 items per page
    const start = (page - 1) * pageSize;
    const end = start + pageSize;

    // Convert feed.items to the structure of the Podcast model with 'Show' filtering
    let podcasts = feed.items.map((item) => {
      try {
        const podcastUrl = item.enclosure ? item.enclosure.url : "";
        const title = item.title || "";
        const fileName = podcastUrl ? podcastUrl.split("/").pop().toLowerCase() : "";

        // Show and music variant are derived in showClassifier.js, which reads
        // both the file name and the title. See that file for why unknown
        // episodes return "ostalo" instead of defaulting to the daily show.
        const {showType, withMusic} = classifyEpisode({title, fileName});

        // Publishing is automated and immediate, so the publish time minus the
        // running time is when the broadcast started. See airtime.js for the
        // measurement behind that, and for why it is not a schedule.
        const duration = item.itunes && item.itunes.duration ? item.itunes.duration : "";
        const airDate = airedAt({pubDate: item.pubDate, duration, withMusic, fileName});

        return {
          id: item.guid || item.link || item.title || "", // Use title or other fields if guid is not available
          title: title,
          subtitle: item.contentSnippet || "", // This will serve as a subtitle
          timestamp: item.pubDate || "", // The published date
          podcastUrl: podcastUrl,
          duration: item.itunes && item.itunes.duration ? item.itunes.duration : "", // iTunes duration if available
          lengthInBytes: item.enclosure ? parseFloat(item.enclosure.length || 0) : 0, // The length in bytes from enclosure
          itunesDuration: item.itunes && item.itunes.duration ? item.itunes.duration : "", // iTunes duration
          fileUrl: podcastUrl,
          createdDate: item.pubDate ? new Date(item.pubDate) : null, // Convert pubDate to Date object
          showType: showType, // The derived Show type from the logic
          withMusic: withMusic, // Whether the podcast includes music or not
          airedAt: airDate, // When it went out live, or null when not derivable
        };
      } catch (err) {
        console.error("Error processing podcast item:", err);
        return null; // Return null to filter out problematic items
      }
    }).filter((item) => item !== null); // Filter out null items

    // Filter podcasts by the show if the 'show' query parameter is provided
    if (showQuery) {
      podcasts = podcasts.filter((podcast) => podcast.showType === showQuery);
    }

    // Check if queryDate is a valid date
    if (queryDate && !isNaN(queryDate.getTime())) {
      // Filter podcasts based on the date and isBefore flag
      podcasts = podcasts.filter((podcast) => {
        if (podcast.createdDate) {
          if (isBefore) {
            return podcast.createdDate < queryDate;
          } else {
            return podcast.createdDate > queryDate;
          }
        }
        return false; // Exclude podcasts without a valid date
      });
    } else if (queryDate) {
      // If queryDate is invalid, return an error
      return res.status(400).json({
        error: "Invalid date format. Please use a valid ISO 8601 date format.",
      });
    }

    // Paginate the filtered podcast items
    const paginatedItems = podcasts.slice(start, end);

    // Return paginated items as JSON
    res.status(200).json({
      page: page,
      pageSize: pageSize,
      totalItems: podcasts.length,
      totalPages: Math.ceil(podcasts.length / pageSize),
      podcasts: paginatedItems,
    });
  } catch (error) {
    console.error("Error fetching RSS feed:", error);
    res.status(500).send("Error fetching podcast feed");
  }
});

/**
 * How many episodes there are of each show.
 *
 * The app needs this to know which shows exist at all. It cannot work it out
 * from getPodcasts: that is paginated, and page one is the last hundred
 * episodes - a few weeks, six or seven shows. A show that last published in
 * 2024 is just as real, and asking per show would mean parsing this feed once
 * per show.
 *
 * Counted with the same classifier the episodes themselves go through, so a
 * show is listed here exactly when at least one episode would be filed under
 * it - including "ostalo", which is a row in the app like any other.
 */
exports.getShows = functions.https.onRequest(async (req, res) => {
  try {
    const feed = await parser.parseURL(RSS_FEED_URL);

    const counts = {};
    for (const item of feed.items) {
      const podcastUrl = item.enclosure ? item.enclosure.url : "";
      const fileName = podcastUrl ? podcastUrl.split("/").pop().toLowerCase() : "";
      const {showType} = classifyEpisode({title: item.title || "", fileName});
      counts[showType] = (counts[showType] || 0) + 1;
    }

    // The answer changes when an episode is published, which is a few times a
    // day at most, and every caller gets the same one - so let it be cached
    // rather than parsing five thousand items for each phone that opens.
    res.set("Cache-Control", "public, max-age=1800, s-maxage=1800");
    res.status(200).json({
      totalItems: feed.items.length,
      shows: Object.entries(counts)
          .map(([showType, episodes]) => ({showType, episodes}))
          .sort((a, b) => b.episodes - a.episodes),
    });
  } catch (error) {
    console.error("Error counting shows:", error);
    res.status(500).send("Error fetching podcast feed");
  }
});

// Cloud Function to handle 'getLivestreamUrl' request
exports.getLivestreamUrl = functions.https.onRequest((req, res) => {
  try {
    // Respond with the livestream URL
    res.status(200).json({
      success: true,
      url: LIVESTREAM_URL,
    });
  } catch (error) {
    console.error("Error fetching livestream URL:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch livestream URL",
    });
  }
});

/**
 * Cloud Function to tell one install which features it gets.
 *
 * GET /getFlags?id=<install id>. The rules, the document shape and why a bad
 * value reads as off are all in featureFlags.js.
 *
 * Not cached, by anything, anywhere.
 *
 * `private, max-age=300` was the first answer and it was the wrong one: it
 * keeps nothing in between from holding the answer, but it tells the phone to
 * hold it too, and URLSession obliges. A device enrolled a minute after it
 * last asked went on being told it was in the default group, with nothing on
 * screen to say why. The app keeps its own copy of the last answer in
 * UserDefaults, which is the cache that was actually wanted - this one only
 * has to be true when it is asked.
 */
exports.getFlags = functions.https.onRequest(async (req, res) => {
  try {
    const snapshot = await getFirestore().doc("config/flags").get();
    res.set("Cache-Control", "no-store");
    res.status(200).json(flagsFor(snapshot.exists ? snapshot.data() : null, installId(req.query.id)));
  } catch (error) {
    // Deliberately not an empty answer with a 200: a phone that already knows
    // its flags should keep them rather than be told everything is off.
    console.error("Error reading feature flags:", error);
    res.set("Cache-Control", "no-store");
    res.status(503).send("Feature flags unavailable");
  }
});

// Notification delivery has its own schedule; reading the catalog never sends pushes.
exports.notifyNewEpisodes = require("./pushNotifications").notifyNewEpisodes;

// Closed-test sign-ups from the form on markostajic.com, and their export for Play Console.
const testers = require("./testers");
exports.testerSignup = testers.testerSignup;
exports.testersCsv = testers.testersCsv;
exports.testerFeedback = testers.testerFeedback;
exports.feedbackCsv = testers.feedbackCsv;
