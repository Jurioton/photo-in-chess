# The Android app

All four parts of Photo in chess games, on an Android phone (Android 10 or newer). The folders it makes open in the other versions, and theirs open here.

The app is a page that does all the work on the phone, inside a small Java wrapper that gives it the phone's files. It asks for no permissions. It has no internet access, so it can't send a photo anywhere.

- Games and parts are saved in **Download → Photo in chess games**, each in a folder of its own.
- Photos are saved in **Pictures → Photo in chess games**.
- To send games to someone, use **Share as .zip**.

## What is where

```text
page/          the page, for a phone. Its text and buttons are kept here, apart from frontend/
make-page.js   puts page/ together with the shared code in ../backend/lib and ../shared
app/           the Java wrapper
test/          tries the whole app on a phone or an emulator
publish.sh     signs the app and adds it to the GitHub release
```

A change in `backend/lib`, `shared` or `frontend/password.js` reaches this app at its next build. A change in the rest of `frontend` has to be made in `page/` too.

## Build it

With Node.js 22, Java 17 and the Android SDK:

```sh
cd android
./gradlew assembleDebug
```

GitHub does the same after every push that touches the app, and tries it on Android 12 and Android 15 emulators ([android.yml](../.github/workflows/android.yml)).

## Release it

Raise `version` in the main `package.json` and merge that to `main`. GitHub makes the release with the desktop apps, then builds this app, tries it, signs it and adds `Photo-in-Chess-Android.apk` to the same release. It never replaces an app that is already there.

Every version must be signed with the same key, or phones refuse the update. The owner keeps that key. GitHub has it as a repository secret called `ANDROID_SIGNING_KEY`: the key's password, a colon, and the key file in base64, all on one line. Without the secret, `publish.sh` stops and says so.
