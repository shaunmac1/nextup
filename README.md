# Next Up: what to play next, for Virtual DJ, Serato, Traktor and rekordbox

**A free pop-up that tells you what to play next, while you're playing.** It sits on top of your DJ software, watches what you're playing, and shows the best tracks to follow it from **your own library**, with the key, the BPM, why it fits and which folder it's in.

Free and open source. No account and no subscription. Your library, history and lists stay on your computer.

<p align="center"><a href="https://stocktap.net/nextup">stocktap.net/nextup</a></p>

<p align="center"><img src="https://stocktap.net/nextup/app.jpg" width="380" alt="Next Up showing the song on now, a request with a way in, and the next picks"></p>

## What it does

- **Follows your set live.** Every time a track starts, the suggestions update. Works with **Virtual DJ, Serato, Traktor and rekordbox** (see below).
- **Calm it, Hold it, or Lift it.** One tap tells it which way you want the floor to go, and the picks follow.
- **Rate your mixes.** 👍 a transition that worked and it comes up again next time; 👎 one that didn't and you'll never see it suggested again.
- **Tonight's energy line.** A small graph of how the night has gone so far.
- **Mixable picks.** Camelot key matching (same key, ±1, mood switch) and BPM within your tempo range, including half and double time.
- **Your own best mixes.** "You've followed this song with it 6×", taken from your own history.
- **Every pick says why.** "156→159 BPM, easy blend · same key", so you can trust it at a glance.
- **Floor fillers or Hidden gems.** Floor fillers are the tracks you rely on. Hidden gems are good tracks you own but hardly ever play.
- **Long-forgotten tracks first.** Tracks you've hammered lately drop down; ones you haven't played for months come up.
- **Where to find it.** It shows the folder and file name, or the streaming service (SoundCloud, TIDAL, Beatport).
- **Requests, with a way in.** Type in what someone asked for. If it mixes in now it jumps up the list. If it doesn't, Next Up tells you the one track to play first so it will, and you can shortlist that track with one tap.
- **Shortlist.** Tap **☆ Shortlist** (or press 1 to 9) and the track lands in a playlist called *Next Up - Shortlist* (inside Virtual DJ, and as an .m3u in `data/` you can import anywhere).
- **Tonight's set so far.** One tap shows everything you've played tonight, with times.
- **▶ On now.** Tap it to tell Next Up what you've just started, for when your software can't (see rekordbox below).
- **Skip tonight / Block.** Hide a track for the night, or for good. If a blocked track gets played anyway, the card warns you.
- **Settings:** clean versions only, BPM window, big text you can read from across the booth, and low-light colours for dark rooms.
- **Keyboard:** `/` search, `R` add a request, `1` to `9` shortlist a pick, `Esc` clear.
- **Works on your phone** over the same Wi-Fi.

## Install (2 minutes)

Nothing else to install on either one.

**Windows**

1. Download **[Next Up for Windows](https://github.com/shaunmac1/nextup/releases/latest/download/Next-Up-for-Windows.zip)**.
2. Right-click the zip, choose **Extract All**, then open **Next Up** from the new folder.
3. If a blue "Windows protected your PC" box shows, click **More info › Run anyway** (it's free, so it has no paid certificate).
4. It puts a Next Up icon on your desktop. Use that from now on.

**Mac** (Apple Silicon and Intel)

1. Download **[Next Up for Mac](https://github.com/shaunmac1/nextup/releases/latest/download/Next-Up-for-Mac.zip)** and double-click the zip.
2. Drag **Next Up** into **Applications** and open it.
3. The first time, go to **System Settings › Privacy & Security**, scroll down and click **Open Anyway**.

**Then:** play a track and your next songs show up. **Drag one onto a deck**, dropping it on the part with the song title. Star saves a song to a *Next Up - Shortlist* list, X hides it for tonight, and *On top* keeps the window in front of your DJ software.

The code for both apps is in `app/`. You can still run the browser version with Node.js: `node server.mjs`, or `node server.mjs --demo` to look round.

**Tip:** Next Up is only as good as your library's BPM and key data. In Virtual DJ, select your folders and run **Analyze** (BPM + key) once.

## How it finds your stuff

It reads your DJ software's own files, read-only, on your own computer:

| Software | Library, BPM, key | What's playing | Setup |
|---|---|---|---|
| **Virtual DJ** | `database.xml` | `History/tracklist.txt` | None |
| **Serato DJ** | `Music/_Serato_/database V2` | `_Serato_/History/Sessions` (written live) | None |
| **Traktor** | `Documents/Native Instruments/Traktor…/collection.nml` | **Broadcast** (live) or the History folder | Preferences › Broadcasting: Address `127.0.0.1`, Port `8000`, then switch Broadcast on |
| **rekordbox** *(beta)* | Your **rekordbox XML** export | Tap **▶ On now**, or the optional helper below | File › Export Collection in xml format, save as `Documents/rekordbox/rekordbox.xml` |

**rekordbox live history (optional, beta):** rekordbox locks its database. If you have Python, run `pip install pyrekordbox` and follow its one-time setup; Next Up will then use `rekordbox-helper.py` to read your history (rekordbox marks a track as played about a minute in).

External drives are included on Mac. Somewhere else? Set `VDJ_HOME`, `SERATO_HOME`, `TRAKTOR_HOME` or `REKORDBOX_XML`. Only want one program? Set `NEXTUP_SOFTWARE=serato` (or `vdj`, `traktor`, `rekordbox`).

The only things it writes are your requests, shortlist, blocked tracks and ratings (into `data/`), plus the *Next Up - Shortlist* playlist.

## FAQ

**Does it work with Serato / rekordbox / Traktor?** Yes. Virtual DJ, Serato and Traktor are fully live. rekordbox is in beta: the library works from its XML export, and you tap ▶ On now (or use the optional helper). If you use one of them, we'd love a bug report telling us how it went.

**Does it send my data anywhere?** Your library, play history, requests and ratings stay on your computer. One thing goes out: the artist, title, BPM and key of the song that's on now go to stocktap.net, so the StockTap Crates card at the bottom can show a crate that matches. No account, and no internet needed for the picks themselves.

**Why is a track missing BPM or key?** Your software hasn't analysed it. Run Analyze on that folder.

## Contributing

Ideas, bug reports and pull requests are all welcome. Good first ones: testing on Serato, Traktor and rekordbox libraries, Engine DJ and djay support, and a Windows always-on-top window.

Made by a pub landlord and DJ in the North East of England, for the booth. MIT licence.
