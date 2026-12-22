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
# The start screen shows the sample photo, so it has thousands of colours. A blank or broken one has a few.
python3 - "$2/release-build.png" <<'END'
import sys
from PIL import Image
colours = len(Image.open(sys.argv[1]).convert('RGB').getcolors(1 << 24))
print(colours, 'colours on the start screen')
sys.exit(colours < 5000)
END
echo 'The release build works.'
