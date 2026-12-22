#!/bin/bash
# Installs the release build, signed with a key made on the spot, and checks that it starts and shows its page.
set -euo pipefail
tools=$(ls -d "$ANDROID_HOME"/build-tools/3[5-9]* | sort -V | tail -1); app=com.jurioton.photoinchess; dir=$(mktemp -d)
keytool -genkeypair -keystore "$dir/key" -storepass testing -alias test -keyalg RSA -dname CN=Test
"$tools/zipalign" -P 16 -f 4 "$1" "$dir/aligned.apk"
"$tools/apksigner" sign --ks "$dir/key" --ks-pass pass:testing --out "$dir/app.apk" "$dir/aligned.apk"
adb uninstall $app; adb install "$dir/app.apk"
adb shell am start -W -n $app/.MainActivity; sleep 12
adb exec-out screencap -p > "$2/release-build.png"
adb shell uiautomator dump /sdcard/screen.xml || true     # it can report being stopped after it has finished
adb shell cat /sdcard/screen.xml > "$dir/screen.xml"
grep -q '451 × 300 is now 451 × 300' "$dir/screen.xml" && echo 'The release build works.'
