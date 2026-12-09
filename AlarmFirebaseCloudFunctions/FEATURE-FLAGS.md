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

## Enrolling a device

1. Ostalo → tap **Verzija** seven times.
2. **Kopiraj install id** appears under it. The second line also shows which
   group the backend currently puts this install in, so the step after this one
   can be checked without a cable.
3. Add the id to `a.ids` in `config/flags`.
4. Reopen the app. Flags are re-read on every return to the foreground, and the
   answer is cached for five minutes.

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

Taking a flag back works the same way and leaves nothing behind. `radio` is
checked in `RadioCaster.isConfigured`, which every control that mentions the
radio goes through, and again before the app follows a handover at launch - so
revoking it removes the section in settings, the button in the player and the
swipe action on an episode row together, address in the defaults or not. No
gesture and no leftover setting reaches past it.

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
