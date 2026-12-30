#!/bin/zsh
# Builds Next Up for Mac (Apple Silicon + Intel)
set -e; cd "$(dirname "$0")"; V=1.5.0
[ -x node_modules/.bin/bun ] || npm i --no-save --silent --prefix . bun@1.5.0
A="Next Up.app/Contents"; mkdir -p out "$A/MacOS" "$A/Resources" ic.iconset
[ -f out/eng-x64 -a out/eng-x64 -nt server.mjs ] || for a in arm64 x64; do node_modules/.bin/bun build --compile --minify --target=bun-darwin-$a server.mjs --outfile out/eng-$a >/dev/null; done
lipo -create out/eng-arm64 out/eng-x64 -output "$A/MacOS/nextup-engine"
for a in arm64 x86_64; do swiftc -O -target $a-apple-macos11.0 NextUp.swift -o out/w-$a; done
lipo -create out/w-arm64 out/w-x86_64 -output "$A/MacOS/NextUp"
for s in 16 32 128 256 512; do sips -z $s $s icon.png --out ic.iconset/icon_${s}x$s.png >/dev/null; sips -z $((s*2)) $((s*2)) icon.png --out ic.iconset/icon_${s}x$s@2x.png >/dev/null; done; iconutil -c icns ic.iconset -o "$A/Resources/AppIcon.icns"
cat > "$A/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>CFBundleDisplayName</key><string>Next Up</string><key>CFBundleName</key><string>Next Up</string><key>CFBundleExecutable</key><string>NextUp</string><key>CFBundleIdentifier</key><string>net.stocktap.nextup</string><key>CFBundleIconFile</key><string>AppIcon</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleShortVersionString</key><string>$V</string><key>CFBundleVersion</key><string>$V</string><key>LSMinimumSystemVersion</key><string>11.0</string><key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict><key>NSHighResolutionCapable</key><true/></dict></plist>
P
codesign --force -s - "$A/MacOS/nextup-engine"; codesign --force -s - "Next Up.app"; codesign --verify --deep --strict "Next Up.app"
ditto -c -k --keepParent "Next Up.app" Next-Up-for-Mac.zip; ls -la Next-Up-for-Mac.zip; echo BUILD OK
