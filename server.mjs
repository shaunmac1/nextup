#!/usr/bin/env node
// Next Up: a free "what to play next" pop-up for Virtual DJ, Serato, Traktor and rekordbox.
// Your library, play history and lists stay on your computer. The song on now is sent to stocktap.net to pick the matching crate card.
// MIT licence. https://github.com/shaunmac1/nextup
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { detect, toCam, traktorBroadcast } from './sources.mjs';

const HOME = os.homedir();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ANY = process.argv.includes('--any'); // test: use the last night in your history
const PORT = +(process.env.NEXTUP_PORT || 8787);
const BOOT = Date.now();
const DEMO = process.argv.includes('--demo');

// ---------- find your DJ software ----------
const SOURCES = detect({ demo: DEMO ? path.join(HERE, 'demo') : null, helper: path.join(HERE, 'rekordbox-helper.py') });
if (!SOURCES.length) { console.log('Could not find Virtual DJ, Serato, Traktor or rekordbox on this computer.\nSee the README for how to point Next Up at your library.'); process.exit(1); }
console.log('Found: ' + SOURCES.map(s => s.name).join(', '));
const VDJ = (SOURCES.find(s => s.name === 'Virtual DJ') || {}).root || null;
const DATA = path.join(HERE, 'data'); fs.mkdirSync(DATA, { recursive: true });
const ymdL = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// A night runs past midnight: until 6am it still counts as yesterday's set.
const nightOf = () => ymdL(new Date(Date.now() - 6 * 36e5));
const mins = t => { const m = /^(\d\d):(\d\d)/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };

// ---------- helpers ----------
const norm = x => String(x || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/\(.*?\)|\[.*?\]/g, '').replace(/\b(feat|ft|featuring)\b.*$/, '').replace(/&/g, 'and')
  .replace(/[^a-z0-9 ]/g, '').trim().replace(/^the /, '').replace(/\s+/g, ' ').trim();
const keyOf = (a, t) => (norm(a).split(' ')[0] || '') + '|' + norm(String(t).replace(/'/g, '')).replace(/ /g, '');
const REMIXY = /remix|edit|mix\b|bootleg|rework|mashup|acapella|instrumental|intro|extended|dub|vip/i;

// ---------- library (all your DJ programs together) ----------
let LIB = [], byKey = new Map(), EXTRA_LIB = [];
function loadLibrary() {
  const songs = new Map();
  const rows = SOURCES.flatMap(src => { try { return src.library(); } catch (e) { console.log(src.name + ' library: ' + e.message); return []; } }).concat(EXTRA_LIB);
  for (const r of rows) {
    if (!r.t) continue; const k = keyOf(r.a, r.t);
    const s = { k, a: r.a, t: r.t, bpm: r.bpm || null, cam: r.cam ? toCam(r.cam) : null, p: r.p || '', local: r.local !== false, remix: REMIXY.test(r.t + ' ' + String(r.p || '').split(/[\\/]/).pop()), genre: r.genre || '', plays: r.plays || 0 };
    const old = songs.get(k);   // keep one entry per song: prefer the original, local file, analysed
    if (!old || (old.remix && !s.remix) || (!old.local && s.local) || (!old.bpm && s.bpm)) { if (old) { s.plays += old.plays; s.bpm ||= old.bpm; s.cam ||= old.cam; } songs.set(k, s); }
    else { old.plays += s.plays; old.bpm ||= s.bpm; old.cam ||= s.cam; }
  }
  LIB = [...songs.values()]; byKey = new Map(LIB.map(s => [s.k, s]));
  console.log(`Library: ${LIB.length} songs (${LIB.filter(s => s.bpm).length} with BPM, ${LIB.filter(s => s.cam).length} with key)`);
}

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
  const svc = /^netsearch:\/\/sc/i.test(s.p) ? 'SoundCloud' : /^netsearch:\/\/td/i.test(s.p) ? 'TIDAL' : /^netsearch:\/\/bp/i.test(s.p) ? 'Beatport' : 'Streaming';
  return { kind: 'sc', label: svc + ' (online)' };
}

// ---------- saved lists ----------
const F = n => path.join(DATA, n); const rd = (n, d) => { try { return JSON.parse(fs.readFileSync(F(n), 'utf8')); } catch { return d; } };
let BANS = new Set(rd('never.json', [])), PREP = rd('prepare.json', []), MUST = rd('requests.json', []), RATED = rd('rated.json', {}); const SKIP = new Set();
const save = () => { fs.writeFileSync(F('rated.json'), JSON.stringify(RATED)); fs.writeFileSync(F('never.json'), JSON.stringify([...BANS])); fs.writeFileSync(F('prepare.json'), JSON.stringify(PREP)); fs.writeFileSync(F('requests.json'), JSON.stringify(MUST));
  const lines = ['#EXTM3U']; for (const k of PREP) { const s = byKey.get(k); if (s) lines.push(`#EXTVDJ:<artist>${s.a}</artist><title>${s.t}</title>`, s.p); }
  const m3u = lines.join('\n') + '\n'; try { fs.writeFileSync(path.join(DATA, 'Next Up - Shortlist.m3u'), m3u); } catch {}
  if (VDJ) try { fs.mkdirSync(path.join(VDJ, 'Playlists'), { recursive: true }); fs.writeFileSync(path.join(VDJ, 'Playlists/Next Up - Shortlist.m3u'), m3u); } catch {} };
const flat = x => String(x).toLowerCase().replace(/[^a-z0-9 ]/g, '');
const findSong = q => { const w = flat(q).split(/\s+/).filter(Boolean); return w.length ? LIB.filter(s => w.every(x => flat(s.a + ' ' + s.t).includes(x))).sort((a, b) => b.plays - a.plays)[0] : null; };

// ---------- the suggestions ----------
function asSong(a, t, x = {}) { const k = keyOf(a, t); return byKey.get(k) || { k, a, t, bpm: x.bpm || null, cam: x.cam ? toCam(x.cam) : null, genre: '', p: '', local: false, plays: 0, unknown: !x.bpm }; }
function state(o = {}) {
  const dir = o.dir || 'keep', n = o.n || 8, tab = o.tab || 'proven', range = o.range || 9, q = (o.q || '').toLowerCase().trim(), clean = !!o.clean;
  if (Date.now() - histAt > 60000) loadHistory();
  const { date, plays } = tonight();
  const today = ymdL();
  const live = DEMO || ANY || date === today || date === nightOf();
  if (!plays.length || !live) return { live, dir, sources: SOURCES.map(s => s.name), now: null, played: 0, next: [], counts: {}, reqs: [], preps: [],
    found: q ? LIB.filter(s => (s.a + ' ' + s.t).toLowerCase().includes(q)).sort((a, b) => b.plays - a.plays).slice(0, 8).map(s => ({ k: s.k, a: s.a, t: s.t, bpm: s.bpm, cam: s.cam })) : [] };
  const last = plays[plays.length - 1], prevP = plays[plays.length - 2];
  const now = asSong(last.a, last.t, last), played = new Set(plays.map(p => keyOf(p.a, p.t)));
  const ownRow = OWN.get(now.k) || new Map(), mashRow = MASH.get(now.k) || new Map();
  const topPlays = LIB.reduce((m, s) => Math.max(m, s.plays + (HISTORY.get(s.k)?.n || 0)), 1);
  let pool = LIB.filter(s => s.k !== now.k && !played.has(s.k) && !SKIP.has(s.k) && !BANS.has(s.k) && !(now.a && norm(s.a) === norm(now.a)));
  if (q) pool = pool.filter(s => (s.a + ' ' + s.t).toLowerCase().includes(q));
  if (clean) pool = pool.filter(s => !/explicit|dirty/i.test(s.t + ' ' + s.p));
  if (now.bpm) pool = pool.filter(s => s.bpm ? bpmD(now.bpm, s.bpm) * 100 <= range : range >= 12);
  const scored = pool.map(s => {
    let sc = 0; const why = []; const d = bpmD(now.bpm, s.bpm), k = camOk(now.cam, s.cam);
    if (d !== null) { if (d <= .03) { sc += 30; why.push(`${now.bpm}→${s.bpm} BPM, easy blend`); } else if (d <= .06) { sc += 20; why.push(`${now.bpm}→${s.bpm} BPM`); } else sc += 5; }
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
    const req = MUST.includes(s.k) && sc > 0 && k !== 0; if (req) { sc += 60; why.unshift('REQUEST'); }
    const pop = s.plays + (HISTORY.get(s.k)?.n || 0); const da = daysAgo(s.k);
    const proven = 30 * Math.log1p(pop) / Math.log1p(topPlays) + (da < 21 ? -12 : da < 999 ? 4 : 0);
    return { s, why, oc, mc, req, pop, sc: tab === 'discover' ? sc + (pop <= 1 ? 10 : -30) : sc + proven };
  });
  const seenT = new Set(), baseT = t => flat(String(t).replace(/\(.*?\)|\[.*?\]/g, '').split(' - ').pop()).replace(/ +/g, ' ').trim();
  const uniq = x => { const b = baseT(x.s.t); if (seenT.has(b)) return false; seenT.add(b); return true; };
  let list = scored.filter(x => tab === 'discover' ? x.pop <= 1 : (x.pop >= 2 || x.oc || x.req)).sort((a, b) => b.sc - a.sc).filter(uniq).slice(0, n);
  if (list.length < n) list = list.concat(scored.filter(x => !list.includes(x)).sort((a, b) => b.sc - a.sc).filter(uniq).slice(0, n - list.length));   // new library: top up with the best of the rest
  const out = list.map(x => ({ k: x.s.k, a: x.s.a, t: x.s.t, bpm: x.s.bpm, cam: x.s.cam, dbpm: signedBpm(now.bpm, x.s.bpm), key: keyText(now.cam, x.s.cam), compat: camOk(now.cam, x.s.cam),
    hist: playedLine(x.s.k), own: x.oc, mash: x.mc, req: MUST.includes(x.s.k), prep: PREP.includes(x.s.k), ex: '', why: x.why.join(' · ') || 'fits the mix', where: where(x.s) }));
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
    preps: PREP.map(k => byKey.get(k)).filter(Boolean).map(s => ({ k: s.k, a: s.a, t: s.t })) };
}

// ---------- web server ----------
const PAGE = () => fs.readFileSync(path.join(HERE, 'index.html'));
loadLibrary(); loadHistory(); loadMash();
const TK = SOURCES.find(s => s.name === 'Traktor'); if (TK && !DEMO) { traktorBroadcast(TK); console.log('Traktor: turn on Broadcast (Preferences > Broadcasting, server 127.0.0.1 port 8000) for live tracks.'); }
const RB = SOURCES.find(s => s.name === 'rekordbox'); if (RB) RB.libraryFromHelper().then(r => { if (r) { EXTRA_LIB = r; loadLibrary(); } });
setInterval(() => { try { loadLibrary(); loadMash(); } catch {} }, 15 * 60e3);
http.createServer((req, res) => {
  const U = new URL(req.url, 'http://x'), P = U.searchParams, k = P.get('k') || '';
  const json = o => { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
  if (U.pathname === '/api') { try { return json({ boot: BOOT, ...state({ n: Math.min(20, +P.get('n') || 8), tab: P.get('tab'), range: +P.get('range') || 9, q: P.get('q'), clean: P.get('clean') === '1', dir: ['up','down','keep'].includes(P.get('dir')) ? P.get('dir') : 'keep' }) }); } catch (e) { return json({ error: String(e) }); } }
  if (U.pathname === '/rate') { const { plays } = tonight(); if (plays.length > 1) { const a = plays[plays.length - 2], b = plays[plays.length - 1]; const key = keyOf(a.a, a.t) + '>' + keyOf(b.a, b.t); const v = +P.get('v'); if (v) RATED[key] = v; else delete RATED[key]; save(); } return json({ ok: true }); }
  if (U.pathname === '/playing') { const s = byKey.get(k); if (s) { const d = nightOf(); if (MANUAL.date !== d) MANUAL = { date: d, plays: [] }; const t = new Date();
      MANUAL.plays.push({ time: `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`, a: s.a, t: s.t }); fs.writeFileSync(MANUAL_F, JSON.stringify(MANUAL)); histAt = 0; } return json({ ok: !!s }); }
  if (U.pathname === '/skip') { SKIP.add(k); return json({ ok: true }); }
  if (U.pathname === '/ban') { BANS.add(k); save(); return json({ ok: true }); }
  if (U.pathname === '/prep' || U.pathname === '/must') { if (byKey.has(k)) { const L = U.pathname === '/prep' ? PREP : MUST; const i = L.indexOf(k); i >= 0 ? L.splice(i, 1) : L.push(k); save(); } return json({ ok: true }); }
  if (U.pathname === '/addreq') { const s = findSong(P.get('q') || ''); if (s && !MUST.includes(s.k)) { MUST.push(s.k); save(); } return json({ ok: !!s, name: s ? s.a + ' - ' + s.t : '' }); }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(PAGE());
}).listen(PORT, '0.0.0.0', () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
  console.log(`Next Up is running: http://localhost:${PORT}`);
  for (const ip of ips) console.log(`On your phone (same Wi-Fi): http://${ip}:${PORT}`);
  if (process.argv.includes('--test')) { console.log(JSON.stringify(state({ n: 5 }), null, 1).slice(0, 3000)); process.exit(0); }
});
