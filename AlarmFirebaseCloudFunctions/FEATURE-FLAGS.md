# Feature flags

Two features ship dark and are turned on per device: notifications (`push`) and
the radio on the local network (`radio`). Project: `dasko-i-mladja`.

Not an experiment. Nothing is randomised, nothing is measured and there is no
account: a list of anonymous install ids, and a default for everyone else. What
it buys is the two things a release cannot do — giving a feature to one phone
before all of them, and giving it to all of them afterwards without another
release.

The app makes up a UUID on first launch and keeps it in `UserDefaults` under
`installId`. Not the IDFA, not the device id, not the FCM token: nothing that
identifies a person, nothing that survives a reinstall, nothing of use anywhere
else. `GET getFlags?id=<install id>` answers with that install's flags.

## The document

Firestore, `config/flags`:

```
a: {ids: ["<install id>", …], push: true,  radio: true }
b: {                          push: false, radio: false}
```

Group `b` needs no `ids` — it is everyone who is not in `a`. Only an explicit
`true` turns a feature on, so a missing document, a missing group, a mistyped
value and an `ids` field that is not a list all read as off: the worst case is
the app exactly as it shipped. Features the document names but the app does not
know are ignored, and a feature the app knows but the document omits is off.

`firestore.rules` denies all direct client access; only the Admin SDK inside the
function reads this.

The Android app (`com.msorg.daskoimladja`) reads the same document and only the
`push` flag. Its install id is a UUID in the `flags` shared preferences, kept out
of Auto Backup so it does not outlive the install.

## Enrolling a device

1. Ostalo → tap **Verzija** seven times (same on Android).
2. **Kopiraj install id** appears under it. The second line also shows which
   group the backend currently puts this install in, so the step after this one
   can be checked without a cable.
3. Add the id to `a.ids` in `config/flags`.
4. Reopen the app. Flags are re-read on every return to the foreground, and the
   endpoint uses Cache-Control: no-store; the app retains its last successful answer for offline use.

The row is deliberately not debug-only: the phone that matters most is this app
installed from the App Store, where a debug-only row would not exist. It is
safe to leave findable, because the id does nothing until it is in the list -
which is also why the gesture no longer reveals the radio itself.

## Giving a feature to everybody

Set it on group `b`. No release, no review, no build number. Notifications are
meant to go this way once they have been watched on one phone for a while.

The radio is not. There is one of them in the world, it is one person's own
hardware, and `radio` is expected to stay on exactly one id in `a.ids` forever.
Everyone else would get a button whose only possible outcome is an error.

## Taking a flag back

Both flags are meant to survive being revoked, because hiding a row is not the
same as switching a feature off.

`radio` is checked in `RadioCaster.client`, which every request to the radio is
made through - sending, checking, taking back, asking where it got to - so it
stops all of them at once, including a status timer left running from before.
`isConfigured` reads the same thing, so the section in settings, the button in
the player and the swipe action on an episode row go together, address left in
the defaults or not. RadioCaster watches the flag, so a player already on screen
loses the button rather than keeping a dead one.

Checking at the start of an operation is not enough on its own, because an
operation is a request, a wait, and a decision made on the answer: access can
go away in the middle, and by then the work is holding its own client. So each
one carries a generation, the revocation bumps it and cancels what is in
flight, and nothing acts on an answer from before. A flag switched off and
straight back on does not revive what was in the air in between either.

What revoking does not do is silence the radio: it is still playing what it was
handed, and the app simply stops having anything to say about it.

`push` is kept apart from what the person asked for. The stored switches stay
as they were; the effective permission is the switch *and* the flag, so
revoking unsubscribes from both topics, stops showing a banner in the
foreground, and stops auto-init, while giving the flag back gives the feature
back as it was rather than as new. Without this, a device that had notifications
on and then lost the flag would keep receiving them with no switch left to turn
them off. Notifications already sent cannot be recalled.

The unsubscribe is the part that matters, and it needs an FCM token, which needs
an APNs token - so a launch that finds a subscription still standing registers
for one even though the feature is off, finishes the teardown, and only then
stops. `push.subscribed` is written before subscribing and cleared after a clean
teardown, so an unsubscribe interrupted by the app being killed is retried on
the next launch rather than left behind forever. Registering is not
unregistering: nothing here touches the APNs registration other parts of the app
depend on.

## Validation

```sh
npm --prefix functions run lint
node --test functions/featureFlags.test.js
```

The rules live in `functions/featureFlags.js` with no Firebase imports, so the
tests exercise them without an emulator: enrolment, the default group, handing a
feature to the default group, every shape of broken document, and which ids are
looked up at all.

## Deployment

```sh
firebase deploy --only functions:getFlags
```

A Firestore database must exist in the project first (the same one episode push
needs). Until `config/flags` is created the function answers correctly anyway:
everyone is in `b` and everything is off.
