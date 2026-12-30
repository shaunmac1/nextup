// Readers for each DJ program. Each returns songs (library) and sessions (play history).
// Only reads files on your own computer. Nothing is uploaded.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { execFile, execFileSync } from 'node:child_process';

const HOME = os.homedir();
const exists = p => { try { return fs.existsSync(p); } catch { return false; } };
const ls = d => { try { return fs.readdirSync(d); } catch { return []; } };
const mtime = p => { try { return fs.statSync(p).mtimeMs; } catch { return 0; } };
const WIN = process.platform === 'win32';
const volumes = () => process.platform === 'darwin' ? ls('/Volumes').map(v => path.join('/Volumes', v)) : WIN ? [...'DEFGHIJKLMNOPQRSTUVWXYZ'].map(l => l + ':\\').filter(exists) : [];
// Windows: read one text value from the registry (read-only)
// Next Up's own window looks these up and passes them in, so nothing has to flash a black command box on screen
const GIVEN = (() => { try { return JSON.parse(process.env.NEXTUP_FOLDERS || ''); } catch { return null; } })();
const reg = (key, name) => { if (!WIN) return ''; if (GIVEN) return GIVEN[name] || ''; try { const o = execFileSync('reg', ['query', key, '/v', name], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 });
  const m = o.match(/REG_(?:EXPAND_)?SZ\s+(.+?)\s*$/m); return m ? m[1].replace(/%([^%]+)%/g, (x, v) => process.env[v] || x) : ''; } catch { return ''; } };
const SHELL = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders';
const uniqP = a => [...new Set(a.filter(Boolean))];
// Documents and Music can be moved, or live inside OneDrive
const DOCS = uniqP([reg(SHELL, 'Personal'), path.join(HOME, 'Documents'), process.env.OneDrive && path.join(process.env.OneDrive, 'Documents'), path.join(HOME, 'OneDrive/Documents')]);
const MUSIC = uniqP([reg(SHELL, 'My Music'), path.join(HOME, 'Music'), process.env.OneDrive && path.join(process.env.OneDrive, 'Music'), path.join(HOME, 'OneDrive/Music')]);

// ---------- keys: Camelot, musical (Am, F#m, Bbmaj, A minor) or Open Key (1m, 8d) ----------
const MUS = { 'Abm':'1A','G#m':'1A','B':'1B','Ebm':'2A','D#m':'2A','F#':'2B','Gb':'2B','Bbm':'3A','A#m':'3A','Db':'3B','C#':'3B','Fm':'4A','Ab':'4B','G#':'4B','Cm':'5A','Eb':'5B','D#':'5B','Gm':'6A','Bb':'6B','A#':'6B','Dm':'7A','F':'7B','Am':'8A','C':'8B','Em':'9A','G':'9B','Bm':'10A','D':'10B','F#m':'11A','Gbm':'11A','A':'11B','C#m':'12A','Dbm':'12A','E':'12B','Cb':'1B','Fb':'12B','E#':'7B','B#':'8B' };
export function toCam(k) {
  if (k === null || k === undefined) return null; let s = String(k).trim(); if (!s) return null;
  let m = s.match(/^(\d{1,2})\s*([ABab])$/); if (m && +m[1] >= 1 && +m[1] <= 12) return +m[1] + m[2].toUpperCase();
  m = s.match(/^(\d{1,2})\s*([dmDM])$/); if (m && +m[1] >= 1 && +m[1] <= 12) return (((+m[1] + 6) % 12) + 1) + (m[2].toLowerCase() === 'm' ? 'A' : 'B');
  s = s.replace(/♯/g, '#').replace(/♭/g, 'b').replace(/\s+/g, '');
  m = s.match(/^([A-Ga-g])([#b]?)(m|min|minor|maj|major)?$/i); if (!m) return null;
  const root = m[1].toUpperCase() + m[2], minor = /^m(in(or)?)?$/i.test(m[3] || '') && !/^maj/i.test(m[3] || '');
  return MUS[root + (minor ? 'm' : '')] || null;
}
// Traktor MUSICAL_KEY VALUE: 0-11 major C..B, 12-23 minor Cm..Bm
const TK = ['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'];
const traktorKey = v => (v === '' || isNaN(v)) ? null : toCam(TK[(+v) % 12] + (+v >= 12 ? 'm' : ''));

const unesc = s => String(s || '').replace(/&amp;/g, '&').replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d));
const attr = (b, tag, name) => { const m = b.match(new RegExp('<' + tag + '\\b[^>]*?\\s' + name + '="([^"]*)"')); return m ? unesc(m[1]) : ''; };
const ymd = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const hm = ms => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const bpmOk = b => b > 50 && b < 220 ? Math.round(b) : null;
export function fromFilename(p) {
  let fn = String(p).split(/[\\/]/).pop().replace(/\.[a-z0-9]{2,4}$/i, '').replace(/^(onlymp3\.to|y2mate\.com|ytmp3\S*)\s*-\s*/i, '').replace(/-[A-Za-z0-9_-]{11}-\d+k-\d+$/, '');
  const parts = fn.split(/\s+-\s+/).map(s => s.trim()).filter(s => s && !/^\d{1,3}$/.test(s));
  return parts.length >= 2 ? [parts[parts.length - 2], parts[parts.length - 1]] : ['', parts[0] || ''];
}

// =====================================================================
// Virtual DJ: database.xml + History/tracklist.txt
// =====================================================================
export function vdj(opts = {}) {
  // Newer Windows installs keep everything in AppData\\Local\\VirtualDJ, older ones in Documents\\VirtualDJ. If both exist, use the one touched last.
  const has = p => p && exists(path.join(p, 'database.xml'));
  const fresh = p => Math.max(mtime(path.join(p, 'database.xml')), mtime(path.join(p, 'History/tracklist.txt')));
  const set = opts.demo || process.env.VDJ_HOME || reg('HKCU\\Software\\VirtualDJ', 'HomeFolder');
  const usual = [path.join(HOME, 'Library/Application Support/VirtualDJ'), process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'VirtualDJ'), ...DOCS.map(d => path.join(d, 'VirtualDJ'))].filter(has);
  const root = has(set) ? set : usual.sort((x, y) => fresh(y) - fresh(x))[0]; if (!root) return null;
  const HIST = path.join(root, 'History/tracklist.txt');
  return {
    name: 'Virtual DJ', root, playlistDir: path.join(root, 'Playlists'),
    library() {
      const dbs = [path.join(root, 'database.xml')]; if (!opts.demo) for (const v of volumes()) { const f = path.join(v, 'VirtualDJ/database.xml'); if (exists(f)) dbs.push(f); }
      const out = [];
      for (const db of dbs) { let txt = ''; try { txt = fs.readFileSync(db, 'utf8'); } catch { continue; }
        for (const m of txt.matchAll(/<Song\b[\s\S]*?<\/Song>/g)) { const b = m[0], p = attr(b, 'Song', 'FilePath');
          let a = attr(b, 'Tags', 'Author'), t = attr(b, 'Tags', 'Title'); if (!a || !t) [a, t] = fromFilename(p);
          if (!t || /\.vdjsample$/i.test(p)) continue;
          const raw = parseFloat(attr(b, 'Scan', 'Bpm')); const bpm = raw > 0 ? bpmOk(raw < 2 ? 60 / raw : raw) : null;
          out.push({ a, t, p, bpm, cam: toCam(attr(b, 'Scan', 'Key') || attr(b, 'Tags', 'Key')), tag: attr(b, 'Scan', 'Key') ? toCam(attr(b, 'Tags', 'Key')) : null, genre: attr(b, 'Tags', 'Genre'), plays: +attr(b, 'Infos', 'PlayCount') || 0, len: +attr(b, 'Infos', 'SongLength') || 0, local: !/^(netsearch|td|bp)/i.test(p) }); } }
      return out;
    },
    sessions() {
      let txt = ''; try { txt = fs.readFileSync(HIST, 'utf8'); } catch { return []; }
      const S = []; let cur = null;
      for (const l of txt.split(/\r?\n/)) {
        const h = l.match(/^VirtualDJ History (\d{4})\/(\d{2})\/(\d{2})/); if (h) { cur = { date: `${h[1]}-${h[2]}-${h[3]}`, plays: [] }; S.push(cur); continue; }
        const m = l.match(/^(\d\d:\d\d) : (.+)$/); if (!m || !cur) continue;
        let x = m[2].replace(/^(onlymp3\.to|y2mate\.com|ytmp3\S*)\s*-\s*/i, '').replace(/-[A-Za-z0-9_-]{11}-\d+k-\d+$/, '').replace(/\((official|lyric)[^)]*\)/ig, '').trim();
        const i = x.indexOf(' - '); if (i < 0) continue;
        cur.plays.push({ time: m[1], a: x.slice(0, i).trim(), t: x.slice(i + 3).trim() });
      }
      return S;
    },
    watch: [HIST]
  };
}

// =====================================================================
// Serato: _Serato_/database V2 + _Serato_/History/Sessions/*.session
// Binary "chunks": 4-byte tag, 4-byte big-endian length, data. Text is UTF-16 big-endian.
// =====================================================================
const u16be = b => { const s = Buffer.from(b); for (let i = 0; i + 1 < s.length; i += 2) { const x = s[i]; s[i] = s[i + 1]; s[i + 1] = x; } return s.toString('utf16le').replace(/\0+$/, ''); };
function chunks(buf, from = 0, to = buf.length) {
  const out = []; let i = from;
  while (i + 8 <= to) { const tag = buf.toString('latin1', i, i + 4), len = buf.readUInt32BE(i + 4); if (i + 8 + len > to) break; out.push({ tag, s: i + 8, e: i + 8 + len }); i += 8 + len; }
  return out;
}
export function seratoSession(buf) {      // -> [{row, title, artist, path, bpm, key, start, played, deck}]
  const rows = new Map();
  for (const o of chunks(buf)) { if (o.tag !== 'oent') continue;
    for (const a of chunks(buf, o.s, o.e)) { if (a.tag !== 'adat') continue;
      const r = {}; let i = a.s;
      while (i + 8 <= a.e) { const id = buf.readUInt32BE(i), len = buf.readUInt32BE(i + 4), d = buf.subarray(i + 8, i + 8 + len); i += 8 + len;
        const int = () => len >= 4 ? d.readUInt32BE(0) : len === 1 ? d[0] : 0;
        if (id === 1) r.row = int(); else if (id === 2) r.path = u16be(d); else if (id === 6) r.title = u16be(d); else if (id === 7) r.artist = u16be(d);
        else if (id === 9) r.genre = u16be(d); else if (id === 15) r.bpm = int(); else if (id === 28) r.start = int(); else if (id === 31) r.deck = int();
        else if (id === 45) r.playtime = int(); else if (id === 50) r.played = int(); else if (id === 51) r.key = u16be(d); }
      if (r.row !== undefined) rows.set(r.row, { ...(rows.get(r.row) || {}), ...r }); } }   // later writes update a row
  return [...rows.values()];
}
export function seratoLibrary(buf) {
  const out = [];
  for (const o of chunks(buf)) { if (o.tag !== 'otrk') continue; const r = {};
    for (const c of chunks(buf, o.s, o.e)) { const v = () => u16be(buf.subarray(c.s, c.e));
      if (c.tag === 'pfil') r.p = v(); else if (c.tag === 'tsng') r.t = v(); else if (c.tag === 'tart') r.a = v(); else if (c.tag === 'tbpm') r.bpm = parseFloat(v());
      else if (c.tag === 'tkey') r.key = v(); else if (c.tag === 'tgen') r.genre = v(); }
    if (r.p || r.t) out.push(r); }
  return out;
}
export function serato(opts = {}) {
  const root = opts.root || [process.env.SERATO_HOME, ...MUSIC.map(d => path.join(d, '_Serato_'))].filter(Boolean).find(p => exists(path.join(p, 'database V2')) || exists(path.join(p, 'History')));
  if (!root) return null;
  const SES = path.join(root, 'History/Sessions');
  return {
    name: 'Serato', root,
    library() {
      const dbs = [[root, path.join(root, 'database V2')]]; for (const v of volumes()) { const f = path.join(v, '_Serato_/database V2'); if (exists(f)) dbs.push([v, f]); }
      const out = [];
      for (const [base, f] of dbs) { let buf; try { buf = fs.readFileSync(f); } catch { continue; }
        for (const r of seratoLibrary(buf)) { let a = r.a, t = r.t; if (!a || !t) [a, t] = fromFilename(r.p || '');
          // Serato stores paths without the leading slash, relative to the drive the database is on
          const p = !r.p ? '' : WIN ? (/^[A-Za-z]:/.test(r.p) ? r.p : path.join(base === root ? path.parse(root).root : base, r.p.replace(/^[\\/]+/, ''))) : path.isAbsolute(r.p) ? r.p : (base === root ? '/' : base + '/') + r.p.replace(/^\/+/, '');
          out.push({ a, t, p, bpm: bpmOk(r.bpm), cam: toCam(r.key), genre: r.genre || '', plays: 0, local: true }); } }
      return out;
    },
    sessions() {
      const S = [];
      for (const f of ls(SES).filter(f => f.endsWith('.session')).sort((x, y) => mtime(path.join(SES, x)) - mtime(path.join(SES, y)))) {
        let buf; try { buf = fs.readFileSync(path.join(SES, f)); } catch { continue; }
        const rows = seratoSession(buf).filter(r => (r.played === undefined || r.played) && (r.title || r.path)).sort((x, y) => (x.start || 0) - (y.start || 0) || x.row - y.row);
        if (!rows.length) continue;
        const ms0 = rows[0].start ? rows[0].start * 1000 : mtime(path.join(SES, f));
        S.push({ date: ymd(ms0), plays: rows.map(r => { let a = r.artist, t = r.title; if (!a || !t) [a, t] = fromFilename(r.path || ''); return { time: r.start ? hm(r.start * 1000) : '', a, t, bpm: bpmOk(r.bpm), cam: toCam(r.key) }; }) });
      }
      return S;
    },
    watch: [SES]
  };
}

// =====================================================================
// Traktor: collection.nml + History/history_*.nml, and live "Broadcast" (Icecast) metadata
// =====================================================================
function traktorEntries(txt) {
  const out = [];
  for (const m of txt.matchAll(/<ENTRY\b[\s\S]*?<\/ENTRY>/g)) { const b = m[0];
    const a = attr(b, 'ENTRY', 'ARTIST'), t = attr(b, 'ENTRY', 'TITLE');
    const p = (attr(b, 'LOCATION', 'DIR') + attr(b, 'LOCATION', 'FILE')).replace(/\/:/g, '/');
    const vol = attr(b, 'LOCATION', 'VOLUME');
    const kv = attr(b, 'MUSICAL_KEY', 'VALUE');
    out.push({ a, t, p, vol, bpm: bpmOk(parseFloat(attr(b, 'TEMPO', 'BPM'))), cam: traktorKey(kv) || toCam(attr(b, 'INFO', 'KEY')), genre: attr(b, 'INFO', 'GENRE'),
      plays: +attr(b, 'INFO', 'PLAYCOUNT') || 0, date: attr(b, 'EXTENDEDDATA', 'STARTDATE'), secs: +attr(b, 'EXTENDEDDATA', 'STARTTIME') || null, key: attr(b, 'PRIMARYKEY', 'KEY') }); }
  return out;
}
export function traktor(opts = {}) {
  const docs = DOCS.map(d => path.join(d, 'Native Instruments'));
  const dirs = opts.root ? [opts.root] : [process.env.TRAKTOR_HOME, ...docs.flatMap(d => ls(d).filter(x => /^Traktor/i.test(x)).map(x => path.join(d, x)))].filter(Boolean);
  const root = dirs.filter(d => exists(path.join(d, 'collection.nml'))).sort((x, y) => mtime(path.join(y, 'collection.nml')) - mtime(path.join(x, 'collection.nml')))[0];
  if (!root) return null;
  const HD = path.join(root, 'History'); const live = [];
  const src = {
    name: 'Traktor', root, live,
    library() {
      let txt = ''; try { txt = fs.readFileSync(path.join(root, 'collection.nml'), 'utf8'); } catch { return []; }
      return traktorEntries(txt.split(/<PLAYLISTS>/)[0]).map(e => { let a = e.a, t = e.t; if (!a || !t) [a, t] = fromFilename(e.p);
        const p = WIN && /^[A-Za-z]:$/.test(e.vol) ? path.normalize(e.vol + e.p) : process.platform === 'darwin' && e.vol && !e.p.startsWith('/Users') ? '/Volumes/' + e.vol + e.p : e.p;
        return { a, t, p, bpm: e.bpm, cam: e.cam, genre: e.genre, plays: e.plays, local: true }; });
    },
    sessions() {
      const S = [];
      for (const f of ls(HD).filter(f => /^history_.*\.nml$/i.test(f)).sort()) {
        let txt = ''; try { txt = fs.readFileSync(path.join(HD, f), 'utf8'); } catch { continue; }
        const m = f.match(/history_(\d{4})_(\d{2})_(\d{2})/); const date = m ? `${m[1]}-${m[2]}-${m[3]}` : ymd(mtime(path.join(HD, f)));
        const plays = traktorEntries(txt.split(/<PLAYLISTS>/)[0]).map(e => { let a = e.a, t = e.t; if (!a || !t) [a, t] = fromFilename(e.p);
          return { time: e.secs !== null ? `${String(Math.floor(e.secs / 3600) % 24).padStart(2, '0')}:${String(Math.floor(e.secs / 60) % 60).padStart(2, '0')}` : '', a, t, bpm: e.bpm, cam: e.cam }; });
        if (plays.length) S.push({ date, plays });
      }
      if (live.length) { const d = ymd(Date.now()); return S.filter(x => x.date !== d).concat({ date: d, plays: live.slice(), live: true }); }
      return S;
    },
    watch: [HD]
  };
  return src;
}
// Traktor's Broadcast sends an Ogg Vorbis stream to an Icecast server. We pretend to be that server
// on this computer and read the ARTIST/TITLE that Traktor puts at the start of each track.
export function vorbisComments(buf) {
  const out = []; let i = 0;
  while ((i = buf.indexOf('\x03vorbis', i, 'latin1')) >= 0) {
    try { let j = i + 7; const vl = buf.readUInt32LE(j); j += 4 + vl; const n = buf.readUInt32LE(j); j += 4; const c = {};
      for (let k = 0; k < n && k < 64; k++) { const l = buf.readUInt32LE(j); j += 4; const s = buf.toString('utf8', j, j + l); j += l; const e = s.indexOf('='); if (e > 0) c[s.slice(0, e).toUpperCase()] = s.slice(e + 1); }
      out.push({ c, end: j }); } catch { break; }
    i += 7;
  }
  return out;
}
export function traktorBroadcast(src, port = +(process.env.NEXTUP_ICECAST_PORT || 8000), onTrack = () => {}) {
  const srv = net.createServer(sock => {
    let head = Buffer.alloc(0), ok = false, tail = Buffer.alloc(0);
    sock.on('data', d => {
      if (!ok) { head = Buffer.concat([head, d]); const e = head.indexOf('\r\n\r\n'); if (e < 0) { if (head.length > 16384) sock.destroy(); return; }
        ok = true; sock.write('HTTP/1.0 200 OK\r\n\r\n'); d = head.subarray(e + 4); }
      tail = Buffer.concat([tail, d]); if (tail.length > 262144) tail = tail.subarray(tail.length - 65536);
      const found = vorbisComments(tail);
      for (const f of found) { const a = f.c.ARTIST || '', t = f.c.TITLE || ''; if (!t) continue; const last = src.live[src.live.length - 1];
        if (!last || last.a !== a || last.t !== t) { src.live.push({ time: hm(Date.now()), a, t }); onTrack(a, t); } }
      if (found.length) tail = tail.subarray(found[found.length - 1].end);
    });
    sock.on('error', () => {});
  });
  srv.on('error', e => console.log(`Traktor broadcast: could not listen on port ${port} (${e.code}).`));
  srv.listen(port, '127.0.0.1');
  return srv;
}

// =====================================================================
// rekordbox: library from the XML export; live history needs the optional helper (rekordbox-helper.py)
// =====================================================================
const fileUrl = u => { try { return decodeURIComponent(String(u).replace(/^file:\/\/localhost/, '').replace(/^file:\/\//, '')).replace(/^\/([A-Za-z]:)/, '$1'); } catch { return String(u); } };
export function rekordbox(opts = {}) {
  const xml = opts.xml || [process.env.REKORDBOX_XML, ...[...DOCS, ...MUSIC].flatMap(d => [path.join(d, 'rekordbox/rekordbox.xml'), path.join(d, 'rekordbox.xml')]), path.join(HOME, 'Desktop/rekordbox.xml')].filter(Boolean).find(exists);
  const helper = opts.helper && fs.existsSync(opts.helper) ? opts.helper : null;   // path to rekordbox-helper.py, used if Python + pyrekordbox are installed
  const hasRB = exists(path.join(HOME, 'Library/Pioneer/rekordbox')) || exists(path.join(HOME, 'AppData/Roaming/Pioneer/rekordbox'));
  if (!xml && !hasRB) return null;
  const cache = { lib: null, ses: [], at: 0, busy: false, ok: null };
  const runHelper = (args) => new Promise(res => execFile(process.platform === 'win32' ? 'python' : 'python3', [helper, ...args], { timeout: 60000, maxBuffer: 64 << 20, windowsHide: true }, (e, out) => { if (e) return res(null); try { res(JSON.parse(out)); } catch { res(null); } }));
  const refresh = async () => { if (!helper || cache.busy || cache.ok === false) return; cache.busy = true;
    const r = await runHelper(['history']); cache.busy = false; if (!r) { if (cache.ok === null) { cache.ok = false; console.log('rekordbox: live history off (install Python + pyrekordbox to turn it on). Tap "Playing now" instead.'); } return; }
    cache.ok = true; cache.ses = r; cache.at = Date.now(); };
  const src = {
    name: 'rekordbox', root: xml || 'rekordbox', manualHint: true,
    library() {
      const out = [];
      if (xml) { let txt = ''; try { txt = fs.readFileSync(xml, 'utf8'); } catch {}
        for (const m of txt.split(/<PLAYLISTS>/)[0].matchAll(/<TRACK\b[^>]*?(?:\/>|>)/g)) { const b = m[0].replace(/^<TRACK/, '<T');
          let a = attr(b, 'T', 'Artist'), t = attr(b, 'T', 'Name'); const p = fileUrl(attr(b, 'T', 'Location')); if (!a || !t) [a, t] = fromFilename(p);
          if (t) out.push({ a, t, p, bpm: bpmOk(parseFloat(attr(b, 'T', 'AverageBpm'))), cam: toCam(attr(b, 'T', 'Tonality')), genre: attr(b, 'T', 'Genre'), plays: +attr(b, 'T', 'PlayCount') || 0, local: !/^(https?|tidal|beatport)/i.test(p) }); } }
      return out;
    },
    sessions() { refresh(); return cache.ses; },
    async libraryFromHelper() { if (!helper) return null; const r = await runHelper(['library']); return r && r.length ? r : null; },
    watch: []
  };
  return src;
}

export function detect(opts = {}) {
  if (opts.demo) return [vdj({ demo: opts.demo })].filter(Boolean);
  const want = (process.env.NEXTUP_SOFTWARE || '').toLowerCase();
  const all = [['vdj', vdj], ['serato', serato], ['traktor', traktor], ['rekordbox', () => rekordbox({ helper: opts.helper })]];
  return all.filter(([k]) => !want || want.split(',').includes(k)).map(([, f]) => f()).filter(Boolean);
}
