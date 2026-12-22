#!/bin/sh
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || { echo "Install Node.js from https://nodejs.org first."; exit 1; }
[ -d node_modules ] || npm install || exit 1
npm start
