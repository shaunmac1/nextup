# Next Up for Virtual DJ

**A free pop-up that tells you what to play next, while you're playing.** It sits on top of Virtual DJ, watches what you're playing, and shows the best tracks to follow it from **your own library**, with the key, the BPM, why it fits and which folder it's in.

Free and open source. No account, no subscription, and nothing leaves your computer.

<p align="center"><img src="demo.gif" width="380" alt="Next Up suggesting tracks next to Virtual DJ"></p>

## What it does

- **Follows your set live.** Every time a track starts in Virtual DJ, the suggestions update.
- **Mixable picks.** Camelot key matching (same key, ±1, mood switch) and BPM within your tempo range, including half and double time.
- **Your proven transitions.** "You've played this next 6×", taken from your own Virtual DJ history.
- **Proven or Discover.** Proven shows the floor fillers you rely on. Discover finds good tracks you own but hardly ever play.
- **Forgotten gems first.** Tracks you've hammered lately drop down; ones you haven't played for months come up.
- **Where to find it.** It shows the folder and file name, or the streaming service (SoundCloud, TIDAL, Beatport).
- **Requests / Must Play.** Type in what someone asked for. It jumps up the list the moment it fits the mix.
- **Prepare list.** Tap **P** and the track lands in a Virtual DJ playlist called *Next Up - Prepare*.
- **Not tonight / Never.** Hide a track for the night, or for good. If a "Never" track gets played anyway, the deck turns red.
- **Clean only**, **tempo slider**, **search**, and a **Booth red** theme for dark booths.
- **Works on your phone** over the same Wi-Fi.

## Install (2 minutes)

1. Install **Node.js** (free) from <https://nodejs.org>.
2. Download this project (green **Code** button → **Download ZIP**) and unzip it.
3. Start it:
   - **Mac:** double-click **Start Next Up.command**. The first time, it builds a small window that floats on top of Virtual DJ.
   - **Windows:** double-click **Start Next Up (Windows).bat**.
4. Play a track in Virtual DJ.

Want to look first? Run `node server.mjs --demo` and open <http://localhost:8787>.

**Tip:** Next Up is only as good as your library's BPM and key data. In Virtual DJ, select your folders and run **Analyze** (BPM + key) once.

## How it finds your stuff

It reads Virtual DJ's own files, read-only:

| What | Where (Mac) | Where (Windows) |
|---|---|---|
| Your library, BPM, key, play counts | `~/Library/Application Support/VirtualDJ/database.xml` | `Documents\VirtualDJ\database.xml` |
| What's playing + your history | `…/VirtualDJ/History/tracklist.txt` | `Documents\VirtualDJ\History\tracklist.txt` |

External drives with their own `VirtualDJ/database.xml` are included on Mac. Different location? Set `VDJ_HOME` to the folder that holds `database.xml`.

The only thing it writes is your Requests, Prepare and Never lists (into `data/`), plus the *Next Up - Prepare* playlist.

## FAQ

**Does it work with Serato / rekordbox / Traktor?** Not yet, only Virtual DJ. If you want to add another one, pull requests are very welcome.

**Does it send my data anywhere?** No. It runs on your own computer, with no accounts and no tracking.

**Why is a track missing BPM or key?** Virtual DJ hasn't analysed it. Run Analyze on that folder.

## Contributing

Ideas, bug reports and pull requests are all welcome. Good first ones: Serato history support, energy levels from your own floor ratings, and a Windows always-on-top window.

Made by a pub landlord and DJ in the North East of England, for the booth. MIT licence.
