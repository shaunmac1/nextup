#!/usr/bin/env node
// Next Up: a free "what to play next" pop-up for Virtual DJ, Serato, Traktor and rekordbox.
// Your library, play history and lists stay on your computer. The song on now is sent to stocktap.net to pick the matching crate card.
// MIT licence. https://github.com/shaunmac1/nextup
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { detect, toCam, traktorBroadcast } from './sources.mjs';
import PAGE_HTML from './index.html' with { type: 'text' };
import { spawn } from 'node:child_process';

const HOME = os.homedir();
const HERE = path.dirname(process.execPath);
const ANY = process.argv.includes('--any'); // test: use the last night in your history
const PORT = +(process.env.NEXTUP_PORT || 8787);
const BOOT = Date.now();
const DEMO = process.argv.includes('--demo');

// ---------- find your DJ software ----------
const DATA = process.env.NEXTUP_DATA || path.join(HOME, 'Documents', 'Next Up'); fs.mkdirSync(DATA, { recursive: true });
// first run of the Mac app: bring over lists saved by older versions in Documents
if (process.env.NEXTUP_MOVE_FROM) for (const n of ['never.json', 'prepare.json', 'requests.json', 'rated.json']) try { if (!fs.existsSync(path.join(DATA, n))) fs.copyFileSync(path.join(process.env.NEXTUP_MOVE_FROM, n), path.join(DATA, n)); } catch {}
const LOG = path.join(DATA, 'next-up-log.txt'); try { fs.writeFileSync(LOG, `Next Up 1.5.0 ${process.platform} ${new Date().toString()}\n`); } catch {}
{ const o = console.log; console.log = (...x) => { try { o(...x); } catch {} try { fs.appendFileSync(LOG, x.join(' ') + '\n'); } catch {} }; }
process.on('uncaughtException', e => { console.log('Problem: ' + (e && e.stack || e)); });
const find = () => detect({ demo: DEMO ? path.join(HERE, 'demo') : null, helper: path.join(HERE, 'rekordbox-helper.py') });
const SOURCES = find(); let VDJ = null;
const found = () => { console.log('Found: ' + SOURCES.map(s => s.name + ' (' + s.root + ')').join(', ')); VDJ = (SOURCES.find(s => s.name === 'Virtual DJ') || {}).root || null; };
const ymdL = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// A night runs past midnight: until 6am it still counts as yesterday's set.
const nightOf = () => ymdL(new Date(Date.now() - 6 * 36e5));
const mins = t => { const m = /^(\d\d):(\d\d)/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };

// ---------- helpers ----------
const norm = x => String(x || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/\(.*?\)|\[.*?\]/g, '').replace(/\b(feat|ft|featuring)\b.*$/, '').replace(/&/g, 'and')
  .replace(/[^a-z0-9 ]/g, '').trim().replace(/^the /, '').replace(/\s+/g, ' ').trim();
const keyOf = (a, t) => (norm(a).split(' ')[0] || '') + '|' + norm(String(t).replace(/'/g, '')).replace(/ /g, '');
// A second opinion on the key: what the file's own tag says, or a key written in its name ("Tuya 7A 132"). Only a real clash is worth a warning.
const nameKey = x => { const m = /(?:^|[\s_(\[-])(1[0-2]|0?[1-9])([AB])(?=$|[\s_)\].-])/.exec(String(x || '')); return m ? +m[1] + m[2] : null; };
const secondKey = r => (r.tag && toCam(r.tag)) || nameKey(String(r.p || '').split(/[\\/]/).pop().replace(/\.[a-z0-9]{2,5}$/i, '')) || nameKey(r.t);
const keyDoubt = v => v && v.cam && v.tag && camOk(v.cam, v.tag) === 0 ? v.tag : '';
const REMIXY = /remix|edit|mix\b|bootleg|rework|mashup|acapella|instrumental|intro|extended|dub|vip/i;

// ---------- library (all your DJ programs together) ----------
let ALT = new Map();   // every file you have of a song
let LIB = [], byKey = new Map(), EXTRA_LIB = [];
const NOTMUSIC = /^(xlsx?|csv|pdf|docx?|txt|rtf|jpe?g|png|gif|webp|svg|heic|html?|zip|rar|dmg|exe|json|xml|m3u8?|pptx?|js|css|vdjsample)$/i;
function loadLibrary() {
  const songs = new Map(); ALT = new Map();
  const rows = SOURCES.flatMap(src => { try { return src.library(); } catch (e) { console.log(src.name + ' library: ' + e.message); return []; } }).concat(EXTRA_LIB);
  for (const r of rows) {
    if (!r.t) continue; const ext = (/\.([a-z0-9]{1,8})$/i.exec(r.p || '') || [])[1];
    if (ext && r.local !== false && NOTMUSIC.test(ext)) continue;   // documents and pictures aren't songs
    if (/^vdjcache$/i.test(ext || '')) r.local = false;   // a saved copy of a streaming song
    const k = keyOf(r.a, r.t);
    const s = { k, a: r.a, t: r.t, bpm: r.bpm || null, cam: r.cam ? toCam(r.cam) : null, tag: secondKey(r), p: r.p || '', local: r.local !== false, remix: REMIXY.test(r.t + ' ' + String(r.p || '').split(/[\\/]/).pop()), genre: r.genre || '', plays: r.plays || 0, len: r.len || 0 };
    const v = { p: s.p, t: s.t, bpm: s.bpm, cam: s.cam, tag: s.tag, len: s.len, local: s.local };
    const old = songs.get(k);   // keep one entry per song: prefer the original, local file, analysed
    if (!old || (old.remix && !s.remix) || (!old.local && s.local) || (!old.bpm && s.bpm)) { if (old) { s.plays += old.plays; s.bpm ||= old.bpm; if (!s.cam) { s.cam = old.cam; s.tag = old.tag; } } songs.set(k, s); }
    if (s.local && s.p) { const l = ALT.get(k); if (!l) ALT.set(k, [v]); else if (l.length < 12 && !l.some(o => o.p === s.p)) (s.remix ? l.push(v) : l.unshift(v)); }
    if (old && songs.get(k) === s) {} else if (old) { old.plays += s.plays; old.bpm ||= s.bpm; if (!old.cam) { old.cam = s.cam; old.tag = s.tag; } }
  }
  LIB = [...songs.values()]; byKey = new Map(LIB.map(s => [s.k, s]));
  console.log(`Library: ${LIB.length} songs (${LIB.filter(s => s.bpm).length} with BPM, ${LIB.filter(s => s.cam).length} with key)`);
}

// ---------- crates: every list you keep in Virtual DJ, plus playlists in your Music folder ----------
// Songs you don't own (SoundCloud and other streaming) come along too, but only show when you pick the crate they're in.
let CRATES = [], CSONG = new Map(), cratesSig = '';
const deX = s => String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&amp;/g, '&');
const ONLINE = p => /^(netsearch|td|bp|sc|https?):/i.test(p);
function crateFiles() {
  const out = [], walk = (dir, root, deep, ok, left = { n: 6000 }) => { let l = []; try { l = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of l) { if (e.name.startsWith('.') || out.length >= 3000 || left.n-- <= 0) continue; const p = path.join(dir, e.name); if (e.isDirectory()) { if (deep > 0) walk(p, root, deep - 1, ok, left); } else if (ok.test(e.name) && !/^Next Up - /.test(e.name)) out.push([p, root]); } };
  if (VDJ) { walk(path.join(VDJ, 'MyLists'), path.join(VDJ, 'MyLists'), 4, /\.(vdjfolder|m3u8?)$/i); walk(path.join(VDJ, 'Playlists'), path.join(VDJ, 'Playlists'), 4, /\.m3u8?$/i); walk(path.join(VDJ, 'Folders'), path.join(VDJ, 'Folders'), 4, /\.vdjfolder$/i); }
  if (!DEMO) { const M = process.env.NEXTUP_MUSIC || path.join(HOME, 'Music'); walk(M, M, 5, /\.m3u8?$/i); }
  return out;
}
function readCrate(f) {
  const txt = fs.readFileSync(f, 'utf8').replace(/^\ufeff/, ''), out = [];
  if (/\.vdjfolder$/i.test(f)) { for (const m of txt.matchAll(/<song\b[^>]*>/gi)) { const g = n => deX((m[0].match(new RegExp('\\s' + n + '="([^"]*)"', 'i')) || [])[1]); out.push({ p: g('path'), a: g('artist'), t: g('title'), bpm: parseFloat(g('bpm')) || null, cam: g('key') }); } return out; }
  let a = '', t = '';
  for (const raw of txt.split(/\r?\n/)) { const l = raw.trim(); if (!l) continue;
    if (/^#EXTVDJ:/i.test(l)) { a = deX((l.match(/<artist>(.*?)<\/artist>/i) || [])[1]); t = deX((l.match(/<title>(.*?)<\/title>/i) || [])[1]); continue; }
    if (/^#EXTINF:/i.test(l) && !t) { const x = l.replace(/^#EXTINF:[^,]*,/i, ''), i = x.indexOf(' - '); if (i > 0) { a = x.slice(0, i).trim(); t = x.slice(i + 3).trim(); } continue; }
    if (l[0] === '#') continue;
    out.push({ p: ONLINE(l) ? l : path.resolve(path.dirname(f), l), a, t }); a = t = ''; }
  return out;
}
function loadCrates(force) {
  const files = crateFiles(), sig = files.map(([f]) => { try { return f + fs.statSync(f).mtimeMs; } catch { return f; } }).join('|') + LIB.length; if (!force && sig === cratesSig) return; cratesSig = sig;
  const byPath = new Map(); for (const [k, l] of ALT) for (const v of l) byPath.set(v.p.normalize('NFC'), k); for (const s of LIB) if (s.p) byPath.set(s.p.normalize('NFC'), s.k);
  const C = [], N = new Map(), names = new Set();
  for (const [f, root] of files) { let rows = []; try { rows = readCrate(f); } catch (e) { console.log('Crate ' + f + ': ' + e.message); continue; }
    const keys = []; for (const r of rows) { let k = byPath.get(String(r.p || '').normalize('NFC')); if (!k) { let { a, t } = r; if (!t && r.p && !ONLINE(r.p)) { const b = r.p.split(/[\\/]/).pop().replace(/\.[^.]+$/, ''), i = b.indexOf(' - '); a = i > 0 ? b.slice(0, i) : ''; t = i > 0 ? b.slice(i + 3) : b; } if (!t) continue; k = keyOf(a, t);
        if (!byKey.has(k) && !N.has(k)) N.set(k, { k, a: a || '', t, bpm: r.bpm || null, cam: toCam(r.cam), tag: null, p: r.p || '', local: false, remix: false, genre: '', plays: 0, len: 0, crateOnly: true }); }
      if (!keys.includes(k)) keys.push(k); }
    if (!keys.length) continue; const rel = path.relative(root, f).replace(/\.[^.]+$/, '').split(/[\\/]/), name = rel.pop(), group = rel.join(' › '); const id = group + '/' + name; if (names.has(id)) continue; names.add(id);
    C.push({ id, name, group, keys, n: keys.length, own: keys.filter(k => (byKey.get(k) || {}).local).length }); }
  C.sort((x, y) => x.group.localeCompare(y.group, 'en', { numeric: true }) || x.name.localeCompare(y.name, 'en', { numeric: true })); CRATES = C; CSONG = N;
  console.log(`Crates: ${C.length} lists, ${N.size} songs in them you don't own`);
}
const anySong = k => byKey.get(k) || CSONG.get(k);

// ---------- history: plays, last played, your own transitions ----------
const MANUAL_F = path.join(DATA, 'playing-now.json');
let MANUAL = (() => { try { return JSON.parse(fs.readFileSync(MANUAL_F, 'utf8')); } catch { return { date: '', plays: [] }; } })();
let SESSIONS = [], HISTORY = new Map(), OWN = new Map(), histAt = 0;
function allSessions() {
  const S = SOURCES.flatMap(src => { try { return src.sessions(); } catch { return []; } });
  if (MANUAL.plays.length) S.push({ date: MANUAL.date, plays: MANUAL.plays, manual: true });
  return S;
}
function loadHistory() {
  SESSIONS = allSessions();
  const H = new Map(), P = new Map();
  for (const ses of SESSIONS) { let prev = null;
    for (const p of ses.plays) { const k = keyOf(p.a, p.t); const o = H.get(k) || { n: 0, last: null }; o.n++; if (!o.last || ses.date > o.last) o.last = ses.date; H.set(k, o);
      if (prev && prev !== k) { const row = P.get(prev) || new Map(); row.set(k, (row.get(k) || 0) + 1); P.set(prev, row); }
      prev = k; } }
  HISTORY = H; OWN = P; histAt = Date.now();
}
// tonight = every play from the most recent night, from whichever program you're using (plus any you tapped "Playing now")
function tonight() {
  const S = allSessions().filter(s => s.plays.length);
  if (!S.length) return { date: null, plays: [] };
  const date = S.map(s => s.date).sort().pop();
  const plays = S.filter(s => s.date === date).flatMap(s => { let day = 0, prev = null;
    return s.plays.map((p, i) => { const m = mins(p.time); if (m !== null) { if (s.manual) day = m < 360 ? 1 : 0; else if (prev !== null && prev - m > 720) day++; prev = m; } return { ...p, _t: m === null ? -1 : day * 1440 + m, _o: i, _m: s.manual ? 1 : 0 }; }); });
  plays.sort((x, y) => x._t - y._t || x._m - y._m || x._o - y._o);
  const out = []; for (const p of plays) { const l = out[out.length - 1]; if (!l || keyOf(l.a, l.t) !== keyOf(p.a, p.t)) out.push(p); }
  return { date, plays: out };
}

// songs DJs mash together, from your own "A vs B" files
let MASH = new Map();
function loadMash() {
  const flat = x => norm(x).replace(/ /g, ''); const cand = LIB.map(s => [s.k, flat(s.t)]).filter(([, f]) => f.length >= 6);
  const M = new Map();
  for (const s of LIB) { const fn = s.p.split(/[\\/]/).pop(); if (!/ vs\.? | x | mashup /i.test(fn)) continue;
    const f = flat(fn); const inside = [...new Set(cand.filter(([, c]) => f.includes(c)).map(([k]) => k))];
    for (const a of inside) for (const b of inside) if (a !== b) { const row = M.get(a) || new Map(); row.set(b, (row.get(b) || 0) + 1); M.set(a, row); } }
  MASH = M;
}

// ---------- mixing maths ----------
function camOk(a, b) { if (!a || !b) return null; const na = parseInt(a), nb = parseInt(b), la = a.slice(-1), lb = b.slice(-1); if (a === b) return 2; const d = Math.abs(na - nb); if (la === lb && (d === 1 || d === 11)) return 1; if (na === nb) return 1; return 0; }
function bpmD(a, b) { if (!a || !b) return null; return Math.min(...[b, b * 2, b / 2].map(x => Math.abs(x - a) / a)); }
function signedBpm(a, b) { if (!a || !b) return null; let best = b - a; for (const x of [b * 2, b / 2]) if (Math.abs(x - a) < Math.abs(best)) best = x - a; return Math.round(best); }
function keyText(a, b) { const k = camOk(a, b); if (k === null) return null; if (k === 2) return 'Same key'; if (k === 1) { const na = parseInt(a), nb = parseInt(b); return na === nb ? 'Mood switch' : ((nb - na + 12) % 12 === 1 ? '+1 key' : '−1 key'); } return 'Key clash'; }
const SLOW = /ballad|slow|love song|soundtrack|classical/i, HIGH = /house|dance|edm|techno|trance|club|electro|disco|dnb|drum/i;
function en(s) { if (SLOW.test(s.genre)) return 1; let e = s.bpm ? (s.bpm >= 122 ? 3.2 : s.bpm >= 110 ? 2.8 : s.bpm >= 95 ? 2.3 : s.bpm >= 80 ? 2 : 1.6) : 2.4; if (HIGH.test(s.genre)) e += .5; return Math.min(4, e); }
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function playedLine(k) { const h = HISTORY.get(k), s = byKey.get(k); if (!h) return s && s.plays ? (s.plays === 1 ? 'Played once' : `Played ${s.plays}×`) : 'Not played yet'; const d = h.last ? `${+h.last.slice(8)} ${MONTHS[+h.last.slice(5, 7) - 1]}` : '';
  return (h.n === 1 ? 'Played once' : `Played ${h.n}×`) + (d ? ` · last ${d}` : ''); }
const daysAgo = k => { const h = HISTORY.get(k); return h && h.last ? (Date.now() - Date.parse(h.last)) / 864e5 : 999; };
function where(s) {
  if (s.local) { const rel = s.p.startsWith(HOME) ? s.p.slice(HOME.length + 1) : s.p; const parts = rel.split(/[\\/]/); const file = parts.pop();
    return { kind: 'folder', label: parts.slice(-3).join(' › ') || 'Music', file }; }
  const svc = /^netsearch:\/\/sc/i.test(s.p) ? 'SoundCloud' : /^netsearch:\/\/td/i.test(s.p) ? 'TIDAL' : /^netsearch:\/\/bp/i.test(s.p) ? 'Beatport' : ONLINE(s.p) ? 'Streaming' : ''; if (!svc) return { kind: 'gone', label: 'Not on this computer' };
  return { kind: 'sc', label: svc + ' (online)' };
}

// ---------- saved lists ----------
const F = n => path.join(DATA, n); const rd = (n, d) => { try { return JSON.parse(fs.readFileSync(F(n), 'utf8')); } catch { return d; } };
let BANS = new Set(rd('never.json', [])), PREP = rd('prepare.json', []), MUST = rd('requests.json', []), RATED = rd('rated.json', {}); const SKIP = new Set();
const X = t => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const vdjList = () => { if (!VDJ || !fs.existsSync(path.join(VDJ, 'MyLists'))) return;
  const rows = PREP.map(anySong).filter(s => s && s.p).map((s, i) => `\t<song path="${X(s.p)}"${s.bpm ? ` bpm="${s.bpm}"` : ''} artist="${X(s.a)}" title="${X(s.t)}" idx="${i}" />`);
  fs.writeFileSync(path.join(VDJ, 'MyLists', 'Next Up - Shortlist.vdjfolder'), `<?xml version="1.0" encoding="UTF-8"?>\n<VirtualFolder noDuplicates="no">\n${rows.join('\n')}\n</VirtualFolder>\n`); };
const save = () => { try { save_(); } catch (e) { console.log('Could not save: ' + e.message); } try { vdjList(); } catch (e) { console.log('Virtual DJ list: ' + e.message); } };
const save_ = () => { fs.writeFileSync(F('rated.json'), JSON.stringify(RATED)); fs.writeFileSync(F('never.json'), JSON.stringify([...BANS])); fs.writeFileSync(F('prepare.json'), JSON.stringify(PREP)); fs.writeFileSync(F('requests.json'), JSON.stringify(MUST));
  const lines = ['#EXTM3U']; for (const k of PREP) { const s = anySong(k); if (s) lines.push(`#EXTVDJ:<artist>${s.a}</artist><title>${s.t}</title>`, s.p); }
  const m3u = lines.join('\n') + '\n'; try { fs.writeFileSync(path.join(DATA, 'Next Up - Shortlist.m3u'), m3u); } catch {}
  if (VDJ) try { fs.mkdirSync(path.join(VDJ, 'Playlists'), { recursive: true }); fs.writeFileSync(path.join(VDJ, 'Playlists/Next Up - Shortlist.m3u'), m3u); } catch {} };
const flat = x => String(x).toLowerCase().replace(/[^a-z0-9 ]/g, '');
const findSong = q => { const w = flat(q).split(/\s+/).filter(Boolean); return w.length ? LIB.filter(s => w.every(x => flat(s.a + ' ' + s.t).includes(x))).sort((a, b) => b.plays - a.plays)[0] : null; };

// ---------- the suggestions ----------
// You often own a song several times (original, intro edit, remix) at different speeds. These keep the BPM, key and file all from the SAME version.
const exact = t => String(t).toLowerCase().replace(/[^a-z0-9]/g, '');
const asVersion = (s, v) => v.bpm && (v.bpm !== s.bpm || v.p !== s.p) ? { ...s, t: v.t, bpm: v.bpm, cam: v.cam, tag: v.tag, p: v.p } : s;
const closest = (s, bpm) => { const l = (ALT.get(s.k) || []).filter(v => v.bpm); if (!bpm || l.length < 2) return s; let b = l.find(v => v.p === s.p) || l[0]; for (const v of l) if (bpmD(bpm, v.bpm) < bpmD(bpm, b.bpm) - .005) b = v; return asVersion(s, b); };
const LONGMIX = s => s.len > 600 || /^(mastermix|dmc|various artists?)$/i.test(s.a.trim()) || /\b(mega ?mix|hit ?mix|mini ?mix|monster ?jam|dj set|grandmaster|in the mix|remixes (&|and) productions)\b/i.test(s.t);
const XMAS = s => /christmas|\bx-?mas\b|santa\b(?!na)|sleigh|jingle bell|rudolph|mistletoe|let it snow|winter wonderland|feliz navidad|snowman|fairytale of new york|driving home for/i.test(s.t) || /christmas|xmas/i.test(s.genre);
const xmasTime = () => { const d = new Date(), m = d.getMonth() + 1, n = d.getDate(); return m === 12 ? n <= 26 : m === 11 && n >= 15; };
function asSong(a, t, x = {}) { const k = keyOf(a, t), own = anySong(k); if (own) { const e = exact(t), v = (ALT.get(k) || []).find(o => exact(o.t) === e); return v ? asVersion(own, v) : own; } return { k, a, t, bpm: x.bpm || null, cam: x.cam ? toCam(x.cam) : null, genre: '', p: '', local: false, plays: 0, unknown: !x.bpm }; }
function state(o = {}) {
  const dir = o.dir || 'keep', n = o.n || 8, tab = o.tab || 'proven', range = o.range || 9, q = (o.q || '').toLowerCase().trim(), clean = !!o.clean;
  if (Date.now() - histAt > 60000) loadHistory();
  const { date, plays } = tonight();
  const today = ymdL();
  const live = DEMO || ANY || date === today || date === nightOf();
  if ((!plays.length || !live) && o.crate && !q) { const c = CRATES.find(c => c.id === o.crate); if (c) return { live, dir, sources: SOURCES.map(s => s.name), now: null, played: 0, next: [], counts: {}, reqs: [], preps: [], crate: c.name, found: c.keys.map(anySong).filter(s => s && !BANS.has(s.k)).map(s => ({ k: s.k, a: s.a, t: s.t, bpm: s.bpm, cam: s.cam, keyq: keyDoubt(s), prep: PREP.includes(s.k), p: s.p, why: where(s).label })) }; }
  if (!plays.length || !live) return { live, dir, sources: SOURCES.map(s => s.name), now: null, played: 0, next: [], counts: {}, reqs: [], preps: [],
    found: q ? LIB.filter(s => (s.a + ' ' + s.t).toLowerCase().includes(q)).sort((a, b) => b.plays - a.plays).slice(0, 30).map(s => ({ k: s.k, a: s.a, t: s.t, bpm: s.bpm, cam: s.cam })) : [] };
  const crateOf = o.crate ? CRATES.find(c => c.id === o.crate) : null, inCrate = crateOf ? crateOf.keys.map(anySong).filter(Boolean) : null;
  const last = plays[plays.length - 1], prevP = plays[plays.length - 2];
  const now = asSong(last.a, last.t, last), played = new Set(plays.map(p => keyOf(p.a, p.t)));
  const ownRow = OWN.get(now.k) || new Map(), mashRow = MASH.get(now.k) || new Map();
  const topPlays = LIB.reduce((m, s) => Math.max(m, s.plays + (HISTORY.get(s.k)?.n || 0)), 1);
  let pool = (inCrate || LIB).filter(s => s.k !== now.k && !played.has(s.k) && !SKIP.has(s.k) && !BANS.has(s.k) && !(now.a && norm(s.a) === norm(now.a)));
  // the same song under another name ("Spice Girls - Wannabe (Official Video)") isn't a next track
  const heard = plays.slice(-40).map(p => [norm(String(p.t).split(' - ').pop()).replace(/ /g, ''), norm(p.a).split(' ')[0]]).filter(([t]) => t.length >= 4);
  if (q) { const w = flat(q).split(/\s+/).filter(Boolean); pool = LIB.filter(s => s.k !== now.k && w.every(x => flat(s.a + ' ' + s.t).includes(x))); }   // searching looks through everything you own, any speed
  else pool = pool.filter(s => { const f = s.f ||= norm(s.a + ' ' + s.t).replace(/ /g, ''); return !heard.some(([t, a]) => f.includes(t) && f.includes(a)); });
  if (clean) pool = pool.filter(s => !/explicit|dirty/i.test(s.t + ' ' + s.p));
  if (!q) { const mixNow = LONGMIX(now), xm = xmasTime() || XMAS(now);   // whole megamixes and out-of-season Christmas songs aren't a next track, unless that's what's on or you always follow with it
    pool = pool.filter(s => (mixNow || !LONGMIX(s) || ownRow.get(s.k) > 1) && (xm || !XMAS(s))); }
  pool = pool.map(s => closest(s, now.bpm));
  if (now.bpm && !q) pool = pool.filter(s => s.bpm ? bpmD(now.bpm, s.bpm) * 100 <= range : range >= 12);
  const scored = pool.map(s => {
    let sc = 0; const why = []; const d = bpmD(now.bpm, s.bpm), k = camOk(now.cam, s.cam);
    if (d !== null) { if (d <= .03) { sc += 30 + (dir === 'keep' ? 14 * (1 - d / .03) : 0); why.push(`${now.bpm}→${s.bpm} BPM, easy blend`); } else if (d <= .06) { sc += dir === 'keep' ? 12 : 20; why.push(`${now.bpm}→${s.bpm} BPM`); } else sc += dir === 'keep' ? -8 : 5; }
    if (k !== null) { if (k === 2) { sc += 25; why.push('same key'); } else if (k === 1) { sc += 20; why.push('keys match'); } else sc -= 10; }
    if (now.genre && s.genre && norm(now.genre) === norm(s.genre)) { sc += 10; why.push(s.genre + ' again'); }
    const de = en(s) - en(now), db = now.bpm && s.bpm ? signedBpm(now.bpm, s.bpm) : 0;
    const clash = k === 0;
    const L = (db || 0) / 2 - 3 * ((SLOW.test(s.genre) ? 1 : 0) - (SLOW.test(now.genre) ? 1 : 0));   // tempo change drives Build / Cool down; ballads count as a big drop
    let wrongWay = false;   // when you ask to Build or Cool down, tracks that don't move that way lose most of their pull
    if (dir === 'up') { if (L < -1) { sc -= 30; wrongWay = true; } else if (L < 1 || clash) { sc -= 12; wrongWay = true; } else { sc += 18 + 1.5 * Math.min(L, 8); why.push('lifts the energy'); } }
    else if (dir === 'down') { if (L > 1) { sc -= 30; wrongWay = true; } else if (L > -1 || clash) { sc -= 12; wrongWay = true; } else { sc += 18 + 1.5 * Math.min(-L, 8); why.push('brings it down'); } }
    else sc -= 14 * Math.max(0, Math.abs(de) - .4);
    const rt = RATED[now.k + '>' + s.k] || 0;
    if (rt > 0) { sc += 25; why.unshift('you rated this mix 👍'); } else if (rt < 0) sc -= 60;
    const oc = ownRow.get(s.k) || 0, mc = mashRow.get(s.k) || 0;
    if (oc) { sc += Math.min(35, 15 + 5 * oc) * (wrongWay ? .4 : 1); why.unshift(`you've played this next ${oc}×`); }
    if (mc) { sc += 12; why.unshift('mashed together in your library'); }
    if (q) { if (played.has(s.k)) why.unshift('already played tonight'); if (flat(s.t).startsWith(flat(q))) sc += 40; }
    const req = MUST.includes(s.k) && sc > 0 && k !== 0; if (req) { sc += 60; why.unshift('REQUEST'); }
    const pop = s.plays + (HISTORY.get(s.k)?.n || 0); const da = daysAgo(s.k);
    const proven = 30 * Math.log1p(pop) / Math.log1p(topPlays) + (da < 21 ? -12 : da < 999 ? 4 : 0);
    return { s, why, oc, mc, req, pop, sc: tab === 'discover' ? sc + (pop <= 1 ? 10 : -30) : sc + proven };
  });
  const seenT = new Set(), baseT = t => flat(String(t).replace(/\(.*?\)|\[.*?\]/g, '').split(' - ').pop()).replace(/ +/g, ' ').trim();
  const uniq = x => { const b = (q ? norm(x.s.a) : '') + baseT(x.s.t); if (seenT.has(b)) return false; seenT.add(b); return true; };
  let list = scored.filter(x => tab === 'discover' ? x.pop <= 1 : (x.pop >= 2 || x.oc || x.req)).sort((a, b) => b.sc - a.sc).filter(uniq).slice(0, n);
  if (list.length < n) list = list.concat(scored.filter(x => !list.includes(x)).sort((a, b) => b.sc - a.sc).filter(uniq).slice(0, n - list.length));   // new library: top up with the best of the rest
  const out = list.map(x => ({ online: !x.s.local, keyq: keyDoubt(x.s), k: x.s.k, a: x.s.a, t: x.s.t, bpm: x.s.bpm, cam: x.s.cam, dbpm: signedBpm(now.bpm, x.s.bpm), key: keyText(now.cam, x.s.cam), compat: camOk(now.cam, x.s.cam),
    hist: playedLine(x.s.k), own: x.oc, mash: x.mc, req: MUST.includes(x.s.k), prep: PREP.includes(x.s.k), ex: '', why: x.why.join(' · ') || 'fits the mix', where: where(x.s), p: x.s.p }));
  // Requests: does it mix in now, or which one track gets you there?
  const fitsPair = (a, b) => camOk(a.cam, b.cam) !== 0 && (!a.bpm || !b.bpm || bpmD(a.bpm, b.bpm) * 100 <= Math.max(range, 6));
  const route = r => { if (fitsPair(now, r)) return { fits: true };
    const via = LIB.filter(s => s.k !== r.k && s.k !== now.k && !played.has(s.k) && !BANS.has(s.k) && !SKIP.has(s.k) && fitsPair(now, s) && fitsPair(s, r))
      .sort((x, y) => (camOk(now.cam, y.cam) + camOk(y.cam, r.cam) - camOk(now.cam, x.cam) - camOk(x.cam, r.cam)) || (y.plays - x.plays))[0];
    return via ? { fits: false, via: { k: via.k, a: via.a, t: via.t, bpm: via.bpm, cam: via.cam } } : { fits: false }; };
  const deck = p => { const s = asSong(p.a, p.t, p); return { a: p.a, t: p.t, bpm: s.bpm, cam: s.cam, time: p.time }; };
  const prev = prevP ? deck(prevP) : null, nowD = { ...deck(last), banned: BANS.has(now.k) };
  const fit = prev ? { bpm: prev.bpm && nowD.bpm ? Math.abs(signedBpm(prev.bpm, nowD.bpm)) : null, ok: camOk(prev.cam, nowD.cam) !== 0 && (!prev.bpm || !nowD.bpm || bpmD(prev.bpm, nowD.bpm) <= .06) } : null;
  const arc = plays.slice(-30).map(p => { const x = asSong(p.a, p.t); return x.unknown ? null : Math.round(en(x) * 10) / 10; });
  const rate = prevP ? RATED[keyOf(prevP.a, prevP.t) + '>' + now.k] || 0 : 0;
  return { live, dir, sources: SOURCES.map(s => s.name), clean, now: nowD, prev, fit, rate, arc, played: plays.length, next: out,
    counts: { proven: scored.filter(x => x.pop >= 2 || x.oc).length, discover: scored.filter(x => x.pop <= 1).length },
    reqs: MUST.map(k => byKey.get(k)).filter(Boolean).map(s => ({ k: s.k, a: s.a, t: s.t, done: played.has(s.k), ...(played.has(s.k) ? {} : route(s)) })),
    set: plays.slice(-40).map(p => ({ a: p.a, t: p.t, time: p.time || '' })).reverse(),
    preps: PREP.map(anySong).filter(Boolean).map(s => ({ k: s.k, a: s.a, t: s.t })) };
}

// ---------- web server ----------
const PAGE = () => PAGE_HTML;
const VIDEO = /\.(mp4|mov|avi|mkv|m4v|wmv|webm)$/i;
const seen = new Map();   // does the file still exist? remembered for a minute so slow drives aren't hammered
const there = p => { const c = seen.get(p); if (c && Date.now() - c.at < 6e4) return c.ok; let ok = false; try { ok = fs.existsSync(p); } catch {} seen.set(p, { ok, at: Date.now() }); return ok; };
const FILE = x => { const s = byKey.get(x.k); if (!s || !s.local) return ''; const vs = ALT.get(x.k) || [], same = vs.filter(v => !x.bpm || !v.bpm || Math.abs(v.bpm - x.bpm) < 1), all = [...new Set([...(x.p && same.some(v => v.p === x.p) ? [x.p] : []), ...same.map(v => v.p)])], any = [...all, ...vs.map(v => v.p)];
  return all.find(p => !VIDEO.test(p) && there(p)) || all.find(there) || any.find(there) || s.p; };   // an audio file loads quicker than a video
// Leave out songs whose file has gone. If nothing can be found (music drive unplugged), show them all so the DJ knows why.
const versions = k => (ALT.get(k) || []).filter(v => there(v.p)).map(v => ({ file: v.p, t: v.t, bpm: v.bpm, cam: v.cam, keyq: keyDoubt(v), len: Math.round(v.len || 0), video: VIDEO.test(v.p) }));
const playable = (list, n) => { for (const x of list) { x.file = FILE(x); delete x.p; x.vers = (ALT.get(x.k) || []).length; if (x.keyq) x.why += ` · KEY CHECK: your DJ software says ${x.cam}, the file says ${x.keyq}. Use your ears`; } const ok = list.filter(x => !x.file || there(x.file)); return (ok.some(x => x.file) || !list.some(x => x.file) ? ok : list).slice(0, n); };
var LASTHIT = Date.now();
function start(open) {
found(); loadLibrary(); loadHistory(); loadMash(); loadCrates(true);
const TK = SOURCES.find(s => s.name === 'Traktor'); if (TK && !DEMO) { traktorBroadcast(TK); console.log('Traktor: turn on Broadcast (Preferences > Broadcasting, server 127.0.0.1 port 8000) for live tracks.'); }
const RB = SOURCES.find(s => s.name === 'rekordbox'); if (RB) RB.libraryFromHelper().then(r => { if (r) { EXTRA_LIB = r; loadLibrary(); } });
setInterval(() => { try { loadLibrary(); loadMash(); loadCrates(true); } catch {} }, 15 * 60e3);
http.createServer((req, res) => {
  LASTHIT = Date.now();
  const U = new URL(req.url, 'http://x'), P = U.searchParams, k = P.get('k') || '';
  const mine = /^(::1|127\.|::ffff:127\.)/.test(req.socket.remoteAddress || '');
  if (U.pathname === '/win' && mine) { try { const N = Math.min(30, +P.get('n') || 12), d = state({ n: N * 3, tab: P.get('tab'), range: 9, q: P.get('q'), clean: P.get('clean') === '1', dir: P.get('dir') || 'keep', crate: P.get('crate') || '' });
      d.next = playable(d.next || [], N); d.found = playable(d.found || [], P.get('crate') ? 500 : 12);
      res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ version: "1.5.0", songs: LIB.length, ...d })); } catch (e) { console.log('win: ' + e.stack); res.writeHead(500); return res.end('{}'); } }
  if (U.pathname === '/crates') { try { loadCrates(); } catch (e) { console.log('Crates: ' + e.message); } res.writeHead(mine ? 200 : 403, { 'content-type': 'application/json' }); return res.end(JSON.stringify(mine ? { crates: CRATES.map(({ id, name, group, n, own }) => ({ id, name, group, n, own })) } : {})); }
  if (U.pathname === '/versions') { res.writeHead(mine ? 200 : 403, { 'content-type': 'application/json' }); return res.end(JSON.stringify(mine ? { versions: versions(k) } : {})); }   // file paths: this computer only
  const json = o => { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
  if (U.pathname === '/api') { try { return json({ boot: BOOT, ...state({ n: Math.min(20, +P.get('n') || 8), tab: P.get('tab'), range: +P.get('range') || 9, q: P.get('q'), clean: P.get('clean') === '1', dir: ['up','down','keep'].includes(P.get('dir')) ? P.get('dir') : 'keep' }) }); } catch (e) { return json({ error: String(e) }); } }
  if (U.pathname === '/rate') { const { plays } = tonight(); if (plays.length > 1) { const a = plays[plays.length - 2], b = plays[plays.length - 1]; const key = keyOf(a.a, a.t) + '>' + keyOf(b.a, b.t); const v = +P.get('v'); if (v) RATED[key] = v; else delete RATED[key]; save(); } return json({ ok: true }); }
  if (U.pathname === '/playing') { const s = anySong(k); if (s) { const d = nightOf(); if (MANUAL.date !== d) MANUAL = { date: d, plays: [] }; const t = new Date();
      MANUAL.plays.push({ time: `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`, a: s.a, t: s.t }); try { fs.writeFileSync(MANUAL_F, JSON.stringify(MANUAL)); } catch (e) { console.log('Could not save: ' + e.message); } histAt = 0; } return json({ ok: !!s }); }
  if (U.pathname === '/skip') { SKIP.add(k); return json({ ok: true }); }
  if (U.pathname === '/ban') { BANS.add(k); save(); return json({ ok: true }); }
  if (U.pathname === '/prep' || U.pathname === '/must') { if (anySong(k)) { const L = U.pathname === '/prep' ? PREP : MUST; const i = L.indexOf(k); i >= 0 ? L.splice(i, 1) : L.push(k); save(); } return json({ ok: true }); }
  if (U.pathname === '/addreq') { const s = findSong(P.get('q') || ''); if (s && !MUST.includes(s.k)) { MUST.push(s.k); save(); } return json({ ok: !!s, name: s ? s.a + ' - ' + s.t : '' }); }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(PAGE());
}).on('error', e => { if (e.code === 'EADDRINUSE') openWindow(true); else throw e; }).listen(PORT, '0.0.0.0', () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
  console.log(`Next Up is running: http://localhost:${PORT}`);
  for (const ip of ips) console.log(`On your phone (same Wi-Fi): http://${ip}:${PORT}`);
  if (open) openWindow();
  if (process.argv.includes('--test')) { console.log(JSON.stringify(state({ n: 5 }), null, 1).slice(0, 3000)); process.exit(0); }
});
}

// ---------- app mode: open a window, wait for DJ software if it isn't there yet, quit when closed ----------
function openWindow(already) {
  const url = `http://localhost:${PORT}`;
  if (process.env.NEXTUP_NO_OPEN) { if (already) process.exit(0); return; }
  if (process.platform === 'win32') {
    const edge = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean).map(p => path.join(p, 'Microsoft', 'Edge', 'Application', 'msedge.exe')).find(p => fs.existsSync(p));
    if (edge) spawn(edge, [`--app=${url}`, '--window-size=420,960'], { detached: true, stdio: 'ignore' }).unref();
    else spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  } else if (process.platform === 'darwin') spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
  else spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
  if (already) setTimeout(() => process.exit(0), 1500);
}
if (SOURCES.length) start(true);
else {
  console.log('Could not find Virtual DJ, Serato, Traktor or rekordbox yet. Waiting.');
  const msg = `<!doctype html><meta charset=utf-8><meta http-equiv=refresh content=5><title>Next Up</title><body style="font-family:system-ui;background:#141018;color:#eee;padding:28px;line-height:1.5"><h2 style="color:#ff3d8b">Next Up couldn't find your DJ software</h2><p>Open <b>Virtual DJ, Serato, Traktor or rekordbox</b> on this computer and play a track. Leave this window open: it keeps looking and will start by itself.</p><p style="opacity:.7">Still stuck? Send us the file <b>next-up-log.txt</b> from Documents \\ Next Up.</p></body>`;
  const wait = http.createServer((q, r) => { LASTHIT = Date.now(); r.writeHead(200, { 'content-type': 'text/html; charset=utf-8', connection: 'close' }); r.end(msg); });
  wait.on('error', e => { if (e.code === 'EADDRINUSE') openWindow(true); else throw e; }).listen(PORT, '127.0.0.1', () => openWindow());
  const look = setInterval(() => { const f = find(); if (!f.length) return; clearInterval(look); SOURCES.push(...f); wait.close(() => start(false)); wait.closeAllConnections?.(); }, 4000);
}
const PARENT = +process.env.NEXTUP_PARENT || 0;
if (PARENT) setInterval(() => { try { process.kill(PARENT, 0); } catch { process.exit(0); } }, 3e3);
// a covered window can be put to sleep by Windows, so wait 2 hours there before deciding it was closed
const IDLE = process.platform === 'win32' ? 2 * 36e5 : 180e3;
if (!process.env.NEXTUP_NO_OPEN) setInterval(() => { if (Date.now() - LASTHIT > IDLE) process.exit(0); }, 15e3);
