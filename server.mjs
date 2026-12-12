#!/usr/bin/env node
// Next Up: a free "what to play next" pop-up for Virtual DJ.
// Reads only your own Virtual DJ library and play history. Nothing leaves your computer.
// MIT licence. https://github.com/shaunmac1/nextup
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const HOME = os.homedir();
const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const PORT = +(process.env.NEXTUP_PORT || 8787);
const BOOT = Date.now();
const DEMO = process.argv.includes('--demo');

// ---------- find Virtual DJ ----------
const CANDIDATES = [process.env.VDJ_HOME,
  path.join(HOME, 'Library/Application Support/VirtualDJ'),   // Mac
  path.join(HOME, 'Documents/VirtualDJ'),                     // Windows + older Mac
  path.join(HOME, 'OneDrive/Documents/VirtualDJ')].filter(Boolean);
const VDJ = DEMO ? path.join(HERE, 'demo') : CANDIDATES.find(p => fs.existsSync(path.join(p, 'database.xml')));
if (!VDJ) { console.log('Could not find your Virtual DJ folder. Set VDJ_HOME to the folder that holds database.xml.'); process.exit(1); }
const HIST = path.join(VDJ, 'History/tracklist.txt');
const DATA = path.join(HERE, 'data'); fs.mkdirSync(DATA, { recursive: true });

// ---------- helpers ----------
const norm = x => String(x || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/\(.*?\)|\[.*?\]/g, '').replace(/\b(feat|ft|featuring)\b.*$/, '').replace(/&/g, 'and')
  .replace(/[^a-z0-9 ]/g, '').trim().replace(/^the /, '').replace(/\s+/g, ' ').trim();
const keyOf = (a, t) => (norm(a).split(' ')[0] || '') + '|' + norm(String(t).replace(/'/g, '')).replace(/ /g, '');
const CAM = { Abm:'1A','G#m':'1A',B:'1B',Ebm:'2A','D#m':'2A','F#':'2B',Gb:'2B',Bbm:'3A','A#m':'3A',Db:'3B','C#':'3B',Fm:'4A',Ab:'4B','G#':'4B',Cm:'5A',Eb:'5B','D#':'5B',Gm:'6A',Bb:'6B','A#':'6B',Dm:'7A',F:'7B',Am:'8A',C:'8B',Em:'9A',G:'9B',Bm:'10A',D:'10B','F#m':'11A',Gbm:'11A',A:'11B','C#m':'12A',Dbm:'12A',E:'12B' };
const unesc = s => String(s || '').replace(/&amp;/g, '&').replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d));
const attr = (b, tag, name) => { const m = b.match(new RegExp('<' + tag + '\\b[^>]*?\\s' + name + '="([^"]*)"')); return m ? unesc(m[1]) : ''; };
const REMIXY = /remix|edit|mix\b|bootleg|rework|mashup|acapella|instrumental|intro|extended|dub|vip/i;

// ---------- library ----------
let LIB = [], byKey = new Map();
function fromFilename(p) {
  let fn = p.split(/[\\/]/).pop().replace(/\.[a-z0-9]{2,4}$/i, '').replace(/^(onlymp3\.to|y2mate\.com|ytmp3\S*)\s*-\s*/i, '').replace(/-[A-Za-z0-9_-]{11}-\d+k-\d+$/, '');
  const parts = fn.split(/\s+-\s+/).map(s => s.trim()).filter(s => s && !/^\d{1,3}$/.test(s));
  return parts.length >= 2 ? [parts[parts.length - 2], parts[parts.length - 1]] : ['', parts[0] || ''];
}
function loadLibrary() {
  const dbs = [path.join(VDJ, 'database.xml')];
  if (!DEMO) for (const root of ['/Volumes']) try { for (const v of fs.readdirSync(root)) { const f = path.join(root, v, 'VirtualDJ/database.xml'); if (fs.existsSync(f)) dbs.push(f); } } catch {}
  const songs = new Map();
  for (const db of dbs) {
    let txt = ''; try { txt = fs.readFileSync(db, 'utf8'); } catch { continue; }
    for (const m of txt.matchAll(/<Song\b[\s\S]*?<\/Song>/g)) {
      const b = m[0], p = attr(b, 'Song', 'FilePath');
      let a = attr(b, 'Tags', 'Author'), t = attr(b, 'Tags', 'Title');
      if (!a || !t) [a, t] = fromFilename(p);
      if (!t || /\.vdjsample$/i.test(p)) continue;
      let bpm = null; const raw = parseFloat(attr(b, 'Scan', 'Bpm'));
      if (raw > 0) bpm = Math.round(raw < 2 ? 60 / raw : raw);
      const k = keyOf(a, t);
      const s = { k, a, t, bpm: bpm && bpm > 50 && bpm < 220 ? bpm : null, cam: CAM[attr(b, 'Scan', 'Key') || attr(b, 'Tags', 'Key')] || null,
        p, local: !/^(netsearch|td|bp)/i.test(p), remix: REMIXY.test(t + ' ' + p.split(/[\\/]/).pop()), genre: attr(b, 'Tags', 'Genre'),
        plays: +attr(b, 'Infos', 'PlayCount') || 0 };
      const old = songs.get(k);   // keep one entry per song: prefer the original, local file, analysed
      if (!old || (old.remix && !s.remix) || (!old.local && s.local) || (!old.bpm && s.bpm)) { if (old) s.plays += old.plays; songs.set(k, s); }
      else old.plays += s.plays;
    }
  }
  LIB = [...songs.values()]; byKey = new Map(LIB.map(s => [s.k, s]));
  console.log(`Library: ${LIB.length} songs (${LIB.filter(s => s.bpm).length} with BPM, ${LIB.filter(s => s.cam).length} with key)`);
}

// ---------- history: plays, last played, your own transitions ----------
function parseLine(l) {
  const m = l.match(/^(\d\d:\d\d) : (.+)$/); if (!m) return null;
  let x = m[2].replace(/^(onlymp3\.to|y2mate\.com|ytmp3\S*)\s*-\s*/i, '').replace(/-[A-Za-z0-9_-]{11}-\d+k-\d+$/, '').replace(/\((official|lyric)[^)]*\)/ig, '').trim();
  const i = x.indexOf(' - '); if (i < 0) return null;
  return { time: m[1], a: x.slice(0, i).trim(), t: x.slice(i + 3).trim() };
}
let HISTORY = new Map(), OWN = new Map(), histAt = 0;
function loadHistory() {
  let txt = ''; try { txt = fs.readFileSync(HIST, 'utf8'); } catch { return; }
  const H = new Map(), P = new Map(); let date = null, prev = null;
  for (const l of txt.split(/\r?\n/)) {
    const h = l.match(/^VirtualDJ History (\d{4})\/(\d{2})\/(\d{2})/); if (h) { date = `${h[1]}-${h[2]}-${h[3]}`; prev = null; continue; }
    const p = parseLine(l); if (!p) continue;
    const k = keyOf(p.a, p.t); const o = H.get(k) || { n: 0, last: null }; o.n++; o.last = date; H.set(k, o);
    if (prev && prev !== k) { const row = P.get(prev) || new Map(); row.set(k, (row.get(k) || 0) + 1); P.set(prev, row); }
    prev = k;
  }
  HISTORY = H; OWN = P; histAt = Date.now();
}
function tonight() {
  let txt = ''; try { txt = fs.readFileSync(HIST, 'utf8'); } catch { return { date: null, plays: [] }; }
  const lines = txt.split(/\r?\n/); let start = -1, date = null;
  for (let i = lines.length - 1; i >= 0; i--) { const m = lines[i].match(/^VirtualDJ History (\d{4}\/\d{2}\/\d{2})/); if (m) { start = i; date = m[1]; break; } }
  const plays = []; for (const l of lines.slice(start + 1)) { const p = parseLine(l); if (p) plays.push(p); }
  return { date, plays };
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
function playedLine(k) { const h = HISTORY.get(k), s = byKey.get(k); if (!h) return s && s.plays ? (s.plays === 1 ? 'Played once' : `Played ${s.plays}×`) : 'Never played'; const d = h.last ? `${+h.last.slice(8)} ${MONTHS[+h.last.slice(5, 7) - 1]}` : '';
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
let BANS = new Set(rd('never.json', [])), PREP = rd('prepare.json', []), MUST = rd('requests.json', []); const SKIP = new Set();
const save = () => { fs.writeFileSync(F('never.json'), JSON.stringify([...BANS])); fs.writeFileSync(F('prepare.json'), JSON.stringify(PREP)); fs.writeFileSync(F('requests.json'), JSON.stringify(MUST));
  const lines = ['#EXTM3U']; for (const k of PREP) { const s = byKey.get(k); if (s) lines.push(`#EXTVDJ:<artist>${s.a}</artist><title>${s.t}</title>`, s.p); }
  try { fs.mkdirSync(path.join(VDJ, 'Playlists'), { recursive: true }); fs.writeFileSync(path.join(VDJ, 'Playlists/Next Up - Prepare.m3u'), lines.join('\n') + '\n'); } catch {} };
const flat = x => String(x).toLowerCase().replace(/[^a-z0-9 ]/g, '');
const findSong = q => { const w = flat(q).split(/\s+/).filter(Boolean); return w.length ? LIB.filter(s => w.every(x => flat(s.a + ' ' + s.t).includes(x))).sort((a, b) => b.plays - a.plays)[0] : null; };

// ---------- the suggestions ----------
function asSong(a, t) { const k = keyOf(a, t); return byKey.get(k) || { k, a, t, bpm: null, cam: null, genre: '', p: '', local: false, plays: 0, unknown: true }; }
function state(o = {}) {
  const n = o.n || 8, tab = o.tab || 'proven', range = o.range || 9, q = (o.q || '').toLowerCase().trim(), clean = !!o.clean;
  if (Date.now() - histAt > 60000) loadHistory();
  const { date, plays } = tonight();
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '/');
  const live = DEMO || date === today;
  if (!plays.length || !live) return { live, now: null, played: 0, next: [], counts: {}, reqs: [], preps: [] };
  const last = plays[plays.length - 1], prevP = plays[plays.length - 2];
  const now = asSong(last.a, last.t), played = new Set(plays.map(p => keyOf(p.a, p.t)));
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
    sc -= 14 * Math.max(0, Math.abs(en(s) - en(now)) - .4);
    const oc = ownRow.get(s.k) || 0, mc = mashRow.get(s.k) || 0;
    if (oc) { sc += Math.min(35, 15 + 5 * oc); why.unshift(`you've played this next ${oc}×`); }
    if (mc) { sc += 12; why.unshift('mashed together in your library'); }
    const req = MUST.includes(s.k) && sc > 0; if (req) { sc += 60; why.unshift('REQUEST'); }
    const pop = s.plays + (HISTORY.get(s.k)?.n || 0); const da = daysAgo(s.k);
    const proven = 30 * Math.log1p(pop) / Math.log1p(topPlays) + (da < 21 ? -12 : da < 999 ? 4 : 0);
    return { s, why, oc, mc, req, pop, sc: tab === 'discover' ? sc + (pop <= 1 ? 10 : -30) : sc + proven };
  });
  const list = scored.filter(x => tab === 'discover' ? x.pop <= 1 : (x.pop >= 2 || x.oc || x.req)).sort((a, b) => b.sc - a.sc).slice(0, n);
  const out = list.map(x => ({ k: x.s.k, a: x.s.a, t: x.s.t, bpm: x.s.bpm, cam: x.s.cam, dbpm: signedBpm(now.bpm, x.s.bpm), key: keyText(now.cam, x.s.cam), compat: camOk(now.cam, x.s.cam),
    hist: playedLine(x.s.k), own: x.oc, mash: x.mc, req: MUST.includes(x.s.k), prep: PREP.includes(x.s.k), ex: '', why: x.why.join(' · ') || 'fits the mix', where: where(x.s) }));
  const deck = p => { const s = asSong(p.a, p.t); return { a: p.a, t: p.t, bpm: s.bpm, cam: s.cam, time: p.time }; };
  const prev = prevP ? deck(prevP) : null, nowD = { ...deck(last), banned: BANS.has(now.k) };
  const fit = prev ? { bpm: prev.bpm && nowD.bpm ? Math.abs(signedBpm(prev.bpm, nowD.bpm)) : null, ok: camOk(prev.cam, nowD.cam) !== 0 && (!prev.bpm || !nowD.bpm || bpmD(prev.bpm, nowD.bpm) <= .06) } : null;
  return { live, clean, now: nowD, prev, fit, played: plays.length, next: out,
    counts: { proven: scored.filter(x => x.pop >= 2 || x.oc).length, discover: scored.filter(x => x.pop <= 1).length },
    reqs: MUST.map(k => byKey.get(k)).filter(Boolean).map(s => ({ k: s.k, a: s.a, t: s.t, done: played.has(s.k) })),
    preps: PREP.map(k => byKey.get(k)).filter(Boolean).map(s => ({ k: s.k, a: s.a, t: s.t })) };
}

// ---------- web server ----------
const PAGE = () => fs.readFileSync(path.join(HERE, 'index.html'));
loadLibrary(); loadHistory(); loadMash();
setInterval(() => { try { loadLibrary(); loadMash(); } catch {} }, 15 * 60e3);
http.createServer((req, res) => {
  const U = new URL(req.url, 'http://x'), P = U.searchParams, k = P.get('k') || '';
  const json = o => { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
  if (U.pathname === '/api') { try { return json({ boot: BOOT, ...state({ n: Math.min(20, +P.get('n') || 8), tab: P.get('tab'), range: +P.get('range') || 9, q: P.get('q'), clean: P.get('clean') === '1' }) }); } catch (e) { return json({ error: String(e) }); } }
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
