# A small made-up music library, so the real app can be tested without anybody's music
import sys, os, wave, math, struct, datetime
H = sys.argv[1]; V = sys.argv[2]; M = os.path.join(H, 'm')
for d in (M, V + '/History', V + '/MyLists/Weddings', H + '/Music/ALL CRATES'): os.makedirs(d, exist_ok=True)
def tone(path, hz, secs=60, loud=(30, 50)):
    w = wave.open(path, 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(44100); out = bytearray()
    for i in range(secs * 44100): v = .6 if loud[0] <= i / 44100 < loud[1] else .05; out += struct.pack('<hh', *[int(32767 * v * math.sin(2 * math.pi * hz * i / 44100))] * 2)
    w.writeframes(bytes(out)); w.close()
songs = [('Test One', 'Art One', 'Test One', 'Am', 'F#m', 126), ('Same Song', 'Bob', 'Same Song', 'Am', 'Am', 126), ('Same Song (Intro Edit)', 'Bob', 'Same Song (Intro Edit)', 'Am', 'C', 127), ('Fine', 'Zed', 'Fine', 'Am', 'Em', 126), ('Now', 'Now', 'Now', 'Am', '', 126)]
X = '<?xml version="1.0"?><VirtualDJ_Database>'
for i, (f, a, t, k, tag, bpm) in enumerate(songs):
    p = os.path.join(M, f + '.wav'); tone(p, 330 + 110 * i); X += f'<Song FilePath="{p}" FileSize="1"><Tags Author="{a}" Title="{t}" Key="{tag}"/><Infos SongLength="60" PlayCount="{9 - i}"/><Scan Bpm="{60 / bpm:.6f}" Key="{k}"/></Song>'
open(V + '/database.xml', 'w').write(X + '</VirtualDJ_Database>'); d = datetime.datetime.now()
open(V + '/History/tracklist.txt', 'w').write(f'VirtualDJ History {d:%Y/%m/%d}\n------\n{d:%H:%M} : Now - Now\n')
open(V + '/MyLists/Weddings/First Dance & More.vdjfolder', 'w').write(f'<?xml version="1.0"?><VirtualFolder><song path="netsearch://sc123" artist="Cloud Act" title="Online &amp; Free" bpm="126" key="Am" idx="0"/><song path="{M}/Fine.wav" artist="Zed" title="Fine" idx="1"/></VirtualFolder>')
open(H + '/Music/ALL CRATES/Party.m3u', 'w').write(f'#EXTM3U\n#EXTVDJ:<artist>Bob</artist><title>Same Song</title>\n{M}/Same Song.wav\n#EXTINF:200,Nobody - Not Owned\n/gone/x.mp3\n')
