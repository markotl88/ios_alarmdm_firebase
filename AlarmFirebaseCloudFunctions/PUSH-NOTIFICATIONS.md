# Episode push delivery

Project: `dasko-i-mladja`. The scheduled function already exists; the Android topic update is ready for targeted deployment.

`functions/pushNotifications.js` exports `notifyNewEpisodes`, a second-generation
scheduled function in `us-central1`, checking the public RSS feed every 15 minutes.
Automatic messages go to `ios_episodes` and `android_episodes` together, as one
message with a topic condition. Manual announcements are sent through Firebase
Console to `ios_announcements` and `android_announcements` (a console campaign
can target both with the same condition). Debug builds listen on `ios_dev_*` and
`android_dev_*`, which nothing sends to automatically.

Android has no APNs block to lean on: the `android` block names the
`new_episodes` channel, collapses a repeat of the same episode, and expires
after a day like `apns-expiration`.

The first invocation records a baseline and sends nothing. Old publications,
backfills, future dates, missing media and duplicate media URLs are excluded.
Firestore stores hashed media identifiers and delivery state, not device tokens.
`firestore.rules` denies all direct client access; the Admin SDK uses service IAM.

## Validation

```sh
npm --prefix functions run lint
node --test functions/episodePush.test.js functions/pushNotifications.test.js
```

Tests cover archive filtering, stable deduplication, first-run baseline, repeat
invocations, retry after failure, and empty-feed protection.

## Deployment after approval

The project already has its push function and Firestore-backed endpoints. For an existing project, update only the required functions. Database creation below is for a new project only; do not recreate an existing database. Firebase/Google Cloud usage may incur charges.

```sh
firebase firestore:databases:create '(default)' --location us-central1 --project dasko-i-mladja
firebase deploy --only firestore:rules,functions:notifyNewEpisodes --project dasko-i-mladja
```

Deploy only this new function and rules; do not redeploy unrelated existing APIs.
Confirm the first scheduled invocation creates `pushState/episodes` without sending
archive notifications. Complete the APNs key configuration and physical-device
verification described in the iOS repository before distributing 3.1.4.

Delivery is at least once in the failure window between FCM acceptance and the
Firestore update. The lease and APNs collapse ID limit duplicates but cannot
provide an atomic transaction across FCM and Firestore. More than 24 hours of
outage intentionally does not generate a backlog of old episode notifications.
