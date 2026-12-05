# Episode push delivery

Prepared, not deployed. Project: `dasko-i-mladja`.

`functions/pushNotifications.js` exports `notifyNewEpisodes`, a second-generation
scheduled function in `us-central1`, checking the public RSS feed every 15 minutes.
Only the `ios_episodes` topic receives automatic messages. Manual announcements
are sent through Firebase Console to `ios_announcements`.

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

The project currently has no Firestore database. The following creates a persistent
database plus a scheduled Cloud Function and Cloud Scheduler job; Firebase/Google
Cloud usage may incur charges.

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
