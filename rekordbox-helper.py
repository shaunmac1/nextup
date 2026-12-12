#!/usr/bin/env python3
"""Optional rekordbox helper for Next Up (beta).
Reads your own rekordbox library and play history from rekordbox's database on this computer,
using the open-source pyrekordbox package (pip install pyrekordbox). Prints JSON. Read only.
  python3 rekordbox-helper.py history   -> [{"date": "2026-12-12", "plays": [{"time","a","t","bpm","cam"}]}]
  python3 rekordbox-helper.py library   -> [{"a","t","p","bpm","cam","genre","plays","local"}]
"""
import json, os, sys


def name(x, attr="Name"):
    try:
        return getattr(x, attr) or ""
    except Exception:
        return ""


def song(c):
    bpm = (c.BPM or 0) / 100 if c.BPM else None
    return {
        "a": name(c.Artist), "t": c.Title or "", "p": c.FolderPath or "",
        "bpm": round(bpm) if bpm and 50 < bpm < 220 else None,
        "cam": name(c.Key, "ScaleName"), "genre": name(c.Genre),
        "plays": c.DJPlayCount or 0, "local": True,
    }


def main():
    from pyrekordbox import Rekordbox6Database
    db = Rekordbox6Database()
    what = sys.argv[1] if len(sys.argv) > 1 else "history"
    if what == "library":
        out = [song(c) for c in db.get_content() if c.Title]
    else:
        out = []
        hist = sorted(db.get_history().all(), key=lambda h: str(h.DateCreated or h.created_at))[-60:]
        for h in hist:
            rows = sorted(db.get_history_songs(HistoryID=h.ID).all(), key=lambda r: r.TrackNo or 0)
            plays = []
            for r in rows:
                c = r.Content
                if not c:
                    continue
                s = song(c)
                t = r.created_at
                plays.append({"time": t.strftime("%H:%M") if t else "", "a": s["a"], "t": s["t"], "bpm": s["bpm"], "cam": s["cam"]})
            if plays:
                d = str(h.DateCreated or (rows[0].created_at.date() if rows[0].created_at else ""))[:10]
                out.append({"date": d, "plays": plays})
    json.dump(out, sys.stdout)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        sys.stderr.write("rekordbox helper: %s\n" % e)
        sys.exit(1)
