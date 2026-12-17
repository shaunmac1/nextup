# Next Up: what to play next, for Virtual DJ, Serato, Traktor and rekordbox

**A free pop-up that tells you what to play next, while you're playing.** It sits on top of your DJ software, watches what you're playing, and shows the best tracks to follow it from **your own library**, with the key, the BPM, why it fits and which folder it's in.

Free and open source. No account, no subscription, and nothing leaves your computer.

<p align="center"><a href="docs/nextup-demo.mp4"><img src="docs/video-poster.jpg" width="720" alt="Watch the 40-second Next Up video"></a><br><b><a href="docs/nextup-demo.mp4">▶ Watch the 40-second video</a></b> · <a href="https://stocktap.net/nextup">stocktap.net/nextup</a></p>

<p align="center"><img src="demo.gif" width="380" alt="Next Up suggesting tracks as you play"></p>

## What it does

- **Follows your set live.** Every time a track starts, the suggestions update. Works with **Virtual DJ, Serato, Traktor and rekordbox** (see below).
- **Build, Keep it, or Cool down.** One tap tells it which way you want the floor to go, and the picks follow.
- **Rate your mixes.** 👍 a transition that worked and it comes up again next time; 👎 one that didn't and you'll never see it suggested again.
- **Tonight's energy line.** A small graph of how the night has gone so far.
- **Mixable picks.** Camelot key matching (same key, ±1, mood switch) and BPM within your tempo range, including half and double time.
- **Your proven transitions.** "You've played this next 6×", taken from your own Virtual DJ history.
- **Proven or Discover.** Proven shows the floor fillers you rely on. Discover finds good tracks you own but hardly ever play.
- **Forgotten gems first.** Tracks you've hammered lately drop down; ones you haven't played for months come up.
- **Where to find it.** It shows the folder and file name, or the streaming service (SoundCloud, TIDAL, Beatport).
- **Requests / Must Play.** Type in what someone asked for. It jumps up the list the moment it fits the mix.
- **Prepare list.** Tap **P** and the track lands in a playlist called *Next Up - Prepare* (inside Virtual DJ, and as an .m3u in `data/` you can import anywhere).
- **▶ Playing now.** Tap it to tell Next Up what you've just started, for when your software can't (see rekordbox below).
- **Not tonight / Never.** Hide a track for the night, or for good. If a "Never" track gets played anyway, the deck turns red.
- **Clean only**, **tempo slider**, **search**, and a **Booth red** theme for dark booths.
- **Works on your phone** over the same Wi-Fi.

## Install (2 minutes)

**Mac: nothing else to install.**

1. Download **[Next Up for Mac](https://github.com/shaunmac1/nextup/releases/latest/download/Next-Up-for-Mac.zip)** and double-click the zip.
2. Drag **Next Up** into your **Applications** folder and open it.
3. The first time, your Mac will say it can't check the app (it's free, so it isn't signed with a paid Apple account). Click **Done**, then go to **System Settings › Privacy & Security**, scroll down and click **Open Anyway**. You only do this once.
4. Play a track. Next Up finds Virtual DJ, Serato, Traktor and rekordbox on its own and floats on top of your DJ software.

Works on Apple Silicon and Intel Macs. Your lists (Requests, Never, ratings) are kept in `Documents/Next Up`.

**Windows: one-click app coming soon.** Until then you can run it the old way: install **Node.js** (free) from <https://nodejs.org>, download this project (green **Code** button › **Download ZIP**), unzip it and double-click **Start Next Up (Windows).bat**.

Want to look first? Run `node server.mjs --demo` and open <http://localhost:8787>.

**Tip:** Next Up is only as good as your library's BPM and key data. In Virtual DJ, select your folders and run **Analyze** (BPM + key) once.

## How it finds your stuff

It reads your DJ software's own files, read-only, on your own computer:

| Software | Library, BPM, key | What's playing | Setup |
|---|---|---|---|
| **Virtual DJ** | `database.xml` | `History/tracklist.txt` | None |
| **Serato DJ** | `Music/_Serato_/database V2` | `_Serato_/History/Sessions` (written live) | None |
| **Traktor** | `Documents/Native Instruments/Traktor…/collection.nml` | **Broadcast** (live) or the History folder | Preferences › Broadcasting: Address `127.0.0.1`, Port `8000`, then switch Broadcast on |
| **rekordbox** *(beta)* | Your **rekordbox XML** export | Tap **▶ Playing now**, or the optional helper below | File › Export Collection in xml format, save as `Documents/rekordbox/rekordbox.xml` |

**rekordbox live history (optional, beta):** rekordbox locks its database. If you have Python, run `pip install pyrekordbox` and follow its one-time setup; Next Up will then use `rekordbox-helper.py` to read your history (rekordbox marks a track as played about a minute in).

External drives are included on Mac. Somewhere else? Set `VDJ_HOME`, `SERATO_HOME`, `TRAKTOR_HOME` or `REKORDBOX_XML`. Only want one program? Set `NEXTUP_SOFTWARE=serato` (or `vdj`, `traktor`, `rekordbox`).

The only things it writes are your Requests, Prepare, Never and ratings lists (into `data/`), plus the *Next Up - Prepare* playlist.

## FAQ

**Does it work with Serato / rekordbox / Traktor?** Yes. Virtual DJ, Serato and Traktor are fully live. rekordbox is in beta: the library works from its XML export, and you tap ▶ Playing now (or use the optional helper). If you use one of them, we'd love a bug report telling us how it went.

**Does it send my data anywhere?** No. It runs on your own computer, with no accounts and no tracking.

**Why is a track missing BPM or key?** Your software hasn't analysed it. Run Analyze on that folder.

## Contributing

Ideas, bug reports and pull requests are all welcome. Good first ones: testing on Serato, Traktor and rekordbox libraries, Engine DJ and djay support, and a Windows always-on-top window.

Made by a pub landlord and DJ in the North East of England, for the booth. MIT licence.
