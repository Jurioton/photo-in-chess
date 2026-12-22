#!/bin/bash
# Signs the app and adds it to the GitHub release of the version in package.json. Runs on GitHub; see README.md.
# Needs KEY, "password:key file in base64".
set -euo pipefail
name=Photo-in-Chess-Android.apk
owner=f23422f8d5f4b5418ad0793daa6699ae997af1fa84b7631ea156e592a65c2106   # the key every version is signed with
tag="v$(node -p "require('./package.json').version")"

if ! files=$(gh release view "$tag" --json assets --jq '.assets[].name'); then
  echo "::notice::There is no release $tag yet. This runs again when the desktop apps have made it."; exit 0
fi
if grep -qx "$name" <<< "$files"; then echo "$tag already has the Android app."; exit 0; fi
if [ -z "${KEY:-}" ]; then echo "::error::The secret ANDROID_SIGNING_KEY is missing, so the Android app can't be signed."; exit 1; fi

tools=$(ls -d "$ANDROID_HOME"/build-tools/3[5-9]* | sort -V | tail -1)
dir=$(mktemp -d); trap 'rm -rf "$dir"' EXIT; umask 077
printf %s "${KEY%%:*}" > "$dir/password"; printf %s "${KEY#*:}" | base64 -d > "$dir/key.jks"
"$tools/zipalign" -P 16 -f 4 "$1" "$dir/aligned.apk"
"$tools/apksigner" sign --ks "$dir/key.jks" --ks-pass "file:$dir/password" --out "$dir/$name" "$dir/aligned.apk"
"$tools/apksigner" verify --print-certs "$dir/$name" | tee "$dir/certs"
grep -q "SHA-256 digest: $owner" "$dir/certs" || { echo "::error::That is not the key the app is always signed with."; exit 1; }
gh release upload "$tag" "$dir/$name"
