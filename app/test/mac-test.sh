#!/bin/bash
# Runs the real Mac app against a pretend 16-output sound card and checks where the sound went
cd "$(dirname "$0")/.."; R="$PWD/results"; mkdir -p "$R"; F=0
ok(){ if [ "$1" = 1 ]; then echo "PASS  $2"; else echo "FAIL  $2   $3"; F=$((F+1)); fi; }
swiftc -O test/ears.swift -o ears && swiftc -O test/win.swift -o win || exit 9
T=/tmp/nu; rm -rf $T; mkdir -p $T; python3 test/fixture.py $T $T/VirtualDJ
A="$PWD/Next Up.app/Contents/MacOS/NextUp"; "$A" --outputs; C=$("$A" --outputs | grep -i "blackhole 16" | cut -f1); echo "card: $C"; [ -n "$C" ] || { echo "no test sound card"; exit 9; }
only(){ python3 -c "
import sys;v=[float(x) for x in sys.argv[1].split()[1:]];p=int(sys.argv[2])*2
print(1 if len(v)>=4 and all(v[i]>.02 for i in (p,p+1)) and all(v[i]<.0005 for i in range(len(v)) if i not in (p,p+1)) else 0)" "$1" $2; }
quiet(){ python3 -c "import sys;v=[float(x) for x in sys.argv[1].split()[1:]];print(1 if len(v)>1 and max(v)<.0005 else 0)" "$1"; }
for p in 1 0 5; do ./ears "$C" 3 > e.txt & sleep .5; "$A" --listen-test "$C" $p "$T/m/Fine.wav" 0 > o.txt; wait; echo "  pair $p: $(cat e.txt) $(cat o.txt)"; ok $(only "$(cat e.txt)" $p) "sound only comes out of outputs $((p*2+1)) and $((p*2+2))" "$(cat e.txt)"; done
B=$("$A" --listen-test "$C" 1 "$T/m/Fine.wav" -1 | awk '{print $3}'); ok $(python3 -c "print(1 if 27<=float('$B' or 0)<=33 else 0)") "finds the loud part (it starts at 30 seconds)" "$B"
"$A" --listen-test nope 1 "$T/m/Fine.wav" 0; ok $([ $? = 3 ] && echo 1 || echo 0) "refuses when the headphones aren't there"
"$A" --listen-test "$C" 40 "$T/m/Fine.wav" 0; ok $([ $? = 3 ] && echo 1 || echo 0) "refuses outputs that don't exist"
# the real window
defaults delete net.stocktap.nextup 2>/dev/null; defaults write net.stocktap.nextup phones "$C"; defaults write net.stocktap.nextup phonesPair -int 1
env VDJ_HOME=$T/VirtualDJ HOME=$T NEXTUP_MUSIC=$T/Music "$A" > app.log 2>&1 & sleep 9; W=($(./win)); echo "window ${W[*]}"; screencapture -x "$R/1-window.png"
X=$(python3 -c "print(int(${W[0]}+${W[2]}-66))"); Y=$(python3 -c "print(int(${W[1]}+28+78+21))")
./ears "$C" 5 > e.txt & sleep .7; cliclick m:$X,$Y w:300 dd:$X,$Y w:2500; screencapture -x "$R/2-listening.png"; cliclick du:$X,$Y; wait %2 2>/dev/null; sleep 3; echo "  $(cat e.txt)"; ok $(only "$(cat e.txt)" 1) "holding the headphone button plays in the headphones only" "$(cat e.txt)"
./ears "$C" 2 > e.txt; ok $(quiet "$(cat e.txt)") "letting go stops it" "$(cat e.txt)"
CX=$(python3 -c "print(int(${W[0]}+${W[2]}/2))"); CY=$(python3 -c "print(int(${W[1]}+28+64))"); cliclick c:$CX,$CY w:1500; screencapture -x "$R/3-crates.png"; cliclick kp:esc w:500
curl -s "http://127.0.0.1:8797/crates"; echo
kill %1 2>/dev/null; pkill -x NextUp; sleep 1; defaults delete net.stocktap.nextup phones; defaults write net.stocktap.nextup crate "Weddings/First Dance & More"
env VDJ_HOME=$T/VirtualDJ HOME=$T NEXTUP_MUSIC=$T/Music "$A" > app.log 2>&1 & sleep 8; screencapture -x "$R/4-crate-picked.png"
./ears "$C" 4 > e.txt & sleep .5; cliclick dd:$X,$Y w:1500; screencapture -x "$R/5-first-time.png"; cliclick du:$X,$Y kp:esc; sleep 4; ok $(quiet "$(cat e.txt)") "stays silent until you've picked your headphones" "$(cat e.txt)"
up(){ pgrep -x NextUp >/dev/null && echo 1 || echo 0; }
ok $(up) "Escape in a menu doesn't shut the app"
cliclick rc:$(python3 -c "print(int(${W[0]}+60))"),$Y w:1000 c:$CX,700 w:2500; ok $(up) "right-clicking a song then clicking away doesn't shut the app"
SX=$(python3 -c "print(int(${W[0]}+60))"); SY=$(python3 -c "print(int(${W[1]}+28+39))")
cliclick c:$SX,$SY w:400 t:zed w:2500; screencapture -x "$R/6-search.png"; cliclick kp:esc w:800 kp:esc w:1500; ok $(up) "Escape in the search box doesn't shut the app"; screencapture -x "$R/7-after-escape.png"
Y2=$(python3 -c "print($Y+42)"); X2=$(python3 -c "print(int(${W[0]}+60))"); cliclick rc:$X2,$Y2 w:1200; screencapture -x "$R/8-right-click-soundcloud.png"; cliclick t:"I'm playing" w:500 kp:return w:3000; screencapture -x "$R/9-practice.png"
N=$(curl -s --noproxy '*' "http://127.0.0.1:8797/win?n=20&dir=keep&tab=proven&q=&crate="); echo "$N" | cut -c1-400; ok $(python3 -c "import json,sys;print(1 if 'Online' in str((json.loads(sys.argv[1]).get('now') or {}).get('t')) else 0)" "$N") "a SoundCloud song can be set as playing, to practise"
curl -s --noproxy '*' "http://127.0.0.1:8797/crates"; echo
ok $(up) "still running at the end"; cliclick c:$((${W[0]}+14)),$((${W[1]}+14)) w:2500; ok $((1-$(up))) "the red button still closes it"; ok $(pgrep -x nextup-engine >/dev/null && echo 0 || echo 1) "nothing left running after that"; pkill -x NextUp; echo "$F failed"; exit $F
