'use strict';
/* ============================================================
   worker.js — Globale Highscore-Liste fuer Sky Force
   Cloudflare Worker + KV-Speicher (Free-Tier, keine Accounts).

   Endpunkte:
     GET  /scores  -> { ok: true, list: [...] }   Top-100-Liste
     POST /score   -> { ok: true, rank, dup }     Einreichen
     OPTIONS *     -> CORS-Preflight

   Missbrauch-Schutz (bestmoeglich ohne Konto):
     - IP wird nur als gekuerzter SHA-256-Fingerabdruck gespeichert
     - Rate-Limit pro IP: max. 5 Submits pro Minute
     - Score-Cap, Feld-Whitelist, Namensbereinigung, Wellen-Cap
     - Ehrliche Grenze: Scores sind selbst gemeldet (kein Server-Autoritaet)
   ============================================================ */

const TOP_MAX = 100;          // maximale Listen-Laenge
const NAME_MAX = 12;          // max. Namenslaenge
const SCORE_MAX = 9999999;    // hartes Score-Limit
const WAVE_MAX = 9999;        // hartes Wellen-Limit
const JET_MAX = 40;           // max. Jet-ID-Laenge
const RATE_WINDOW_MS = 60000; // Rate-Limit-Fenster (1 Minute)
const RATE_MAX = 5;           // Submits pro IP/Fenster

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

// JSON-Antwort mit CORS-Headern.
function json(body, status) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, CORS),
  });
}

// Name bereinigen: Steuerzeichen (Zeichencode < 32 und DEL 127) verwerfen,
// trimmen, auf NAME_MAX kuerzen. Umlaute und Emoji bleiben erhalten.
// Bewusst ohne Regex/Escape-Sequenzen — nur Zeichencodes.
function cleanName(name) {
  if (typeof name !== 'string') return '';
  var out = '';
  for (var i = 0; i < name.length; i++) {
    var c = name.charCodeAt(i);
    if (c >= 32 && c !== 127) out += name.charAt(i);
  }
  return out.trim().slice(0, NAME_MAX);
}

// 'JJJJ-MM-TT' pruefen — ohne Regex, nur Zeichencodes (45 = '-', 48..57 = Ziffern).
function validDate(s) {
  if (typeof s !== 'string' || s.length !== 10) return false;
  for (var i = 0; i < 10; i++) {
    var c = s.charCodeAt(i);
    if (i === 4 || i === 7) {
      if (c !== 45) return false;
    } else if (c < 48 || c > 57) {
      return false;
    }
  }
  return true;
}

// Heutiges Datum als 'JJJJ-MM-TT' (UTC-Tag, fuer die Anzeige egal).
function todayStamp() {
  var d = new Date();
  var mm = String(d.getMonth() + 1);
  var dd = String(d.getDate());
  if (mm.length < 2) mm = '0' + mm;
  if (dd.length < 2) dd = '0' + dd;
  return String(d.getFullYear()) + '-' + mm + '-' + dd;
}

// Jet-ID bereinigen: nur a-z A-Z 0-9 _ - erlaubt (Zeichencodes).
function cleanJet(id) {
  if (typeof id !== 'string') return 'wildkatze';
  var out = '';
  for (var i = 0; i < id.length && out.length < JET_MAX; i++) {
    var c = id.charCodeAt(i);
    var ok = (c >= 97 && c <= 122) || (c >= 65 && c <= 90) ||
             (c >= 48 && c <= 57) || c === 45 || c === 95;
    if (ok) out += id.charAt(i);
  }
  return out || 'wildkatze';
}

// Rohe Client-Daten pruefen und in eine sichere Form bringen.
// Eintrag: { s: Score, w: Welle, j: Jet-ID, d: 'JJJJ-MM-TT', n: Name }
function cleanEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  var s = Number(raw.s);
  if (!isFinite(s) || s < 0 || s > SCORE_MAX) return null;
  s = Math.floor(s);
  var w = Number(raw.w);
  if (!isFinite(w) || w < 0 || w > WAVE_MAX) w = 0;
  w = Math.floor(w);
  return {
    s: s,
    w: w,
    j: cleanJet(raw.j),
    d: validDate(raw.d) ? raw.d : todayStamp(),
    n: cleanName(raw.n),
  };
}

// Sortiervergleich: Score absteigend, bei Gleichstand aelterer Eintrag vorn.
function cmpEntries(a, b) {
  if (b.s !== a.s) return b.s - a.s;
  if (a.d < b.d) return -1;
  if (a.d > b.d) return 1;
  return 0;
}

// IP-Header als gekuerzten Hex-Fingerabdruck (keine Klartext-IP gespeichert).
async function ipHash(request) {
  var ip = request.headers.get('CF-Connecting-IP') || 'unbekannt';
  var buf = new TextEncoder().encode(ip);
  var digest = await crypto.subtle.digest('SHA-256', buf);
  var bytes = new Uint8Array(digest);
  var hex = '';
  for (var i = 0; i < 8; i++) {
    var h = bytes[i].toString(16);
    if (h.length < 2) h = '0' + h;
    hex += h;
  }
  return hex;
}

// Rate-Limit pruefen; bei erlaubtem Submit den Zaehler erhoehen.
// Gibt true zurueck, wenn die IP das Limit ueberschritten hat.
async function rateLimited(kv, hash) {
  var key = 'rl:' + hash;
  var now = Date.now();
  var raw = await kv.get(key);
  var win = 0;
  var count = 0;
  if (raw) {
    var parts = raw.split(':');
    win = parseInt(parts[0], 10);
    count = parseInt(parts[1], 10);
    if (!isFinite(win) || !isFinite(count)) { win = 0; count = 0; }
  }
  if (!(now - win < RATE_WINDOW_MS)) { win = now; count = 0; }
  if (count >= RATE_MAX) return true;
  count++;
  // KV verlangt expirationTtl >= 60 Sekunden.
  var ttl = Math.ceil((win + RATE_WINDOW_MS - now) / 1000) + 10;
  if (ttl < 60) ttl = 60;
  await kv.put(key, String(win) + ':' + String(count), { expirationTtl: ttl });
  return false;
}

// Gespeicherte Liste robust laden (leer oder defekt -> []).
async function loadList(kv) {
  var raw = await kv.get('top');
  if (!raw) return [];
  var list;
  try { list = JSON.parse(raw); } catch (e) { return []; }
  if (!Array.isArray(list)) return [];
  return list;
}

// GET /scores — Top-100-Liste ausliefern.
async function getScores(env) {
  var list = await loadList(env.LEADERBOARD);
  return json({ ok: true, list: list });
}

// POST /score — Eintrag pruefen, einhaengen, sortieren, speichern.
async function submitScore(request, env) {
  var hash = await ipHash(request);
  if (await rateLimited(env.LEADERBOARD, hash)) {
    return json({ ok: false, error: 'rate' }, 429);
  }
  var raw;
  try { raw = await request.json(); } catch (e) {
    return json({ ok: false, error: 'bad' }, 400);
  }
  var entry = cleanEntry(raw);
  if (!entry || entry.s <= 0) return json({ ok: false, error: 'bad' }, 400);
  if (!entry.n) entry.n = 'Anonym';

  var list = await loadList(env.LEADERBOARD);

  // Duplikat (identischer Score + Welle + Jet + Datum)? Bestehenden Rang melden.
  for (var i = 0; i < list.length; i++) {
    var e = list[i];
    if (e && e.s === entry.s && e.w === entry.w && e.j === entry.j && e.d === entry.d) {
      return json({ ok: true, rank: i + 1, dup: true });
    }
  }

  list.push(entry);
  list.sort(cmpEntries);
  if (list.length > TOP_MAX) list.length = TOP_MAX;
  await env.LEADERBOARD.put('top', JSON.stringify(list));

  var rank = 0;
  for (var k = 0; k < list.length; k++) {
    if (list[k] === entry) { rank = k + 1; break; }
  }
  return json({ ok: true, rank: rank, dup: false });
}

export default {
  async fetch(request, env) {
    var path = new URL(request.url).pathname;

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }
    if (request.method === 'GET' && (path === '/' || path === '/scores')) {
      return getScores(env);
    }
    if (request.method === 'POST' && path === '/score') {
      return submitScore(request, env);
    }
    return json({ ok: false, error: 'notfound' }, 404);
  },
};