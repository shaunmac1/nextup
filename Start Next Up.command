#!/bin/zsh
# Mac: double-click to start Next Up in a window that floats over Virtual DJ.
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Next Up needs Node.js: download it free from https://nodejs.org then double-click this again."; read; exit 1; }
lsof -ti tcp:8787 | xargs kill 2>/dev/null
node server.mjs &
sleep 2
if [ ! -x ./NextUpWindow ]; then swiftc -O float.swift -o NextUpWindow 2>/dev/null || open http://localhost:8787; fi
[ -x ./NextUpWindow ] && ./NextUpWindow
wait
