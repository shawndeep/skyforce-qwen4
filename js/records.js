'use strict';
/* ============================================================
   records.js — lokale Bestenliste (Top 10) + Score-Codes
   Reine Datenlogik, kein DOM. Gespeichert wird die Liste im
   Save-Objekt unter `scores`; jeder Eintrag ist als teilbarer
   Score-Code (Praefix SF1- + base64url-JSON) exportierbar.
   Wird direkt nach config.js geladen (braucht nur dortige Utils).
   ============================================================ */

const RECORDS_MAX = 10;          // maximale Listen-Laenge
const SCORE_CODE_PREFIX = 'SF1-'; // erkennbares Format-Kennzeichen
const NAME_MAX = 12;             // max. Laenge des Spielernamens

/* ---------- Einträge ---------- */

// Spieler-Name bereinigen: Steuerzeichen entfernen, Trimmen, auf NAME_MAX
// Zeichen kuerzen. Alle sichtbaren Zeichen sind erlaubt (Umlaute, Emoji ...).
function cleanPlayerName(name) {
  if (typeof name !== 'string') return '';
  return name.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, NAME_MAX);
}

// Ein Eintrag hat die Form { v: 1, s: Score, w: Welle, j: Jet-ID, d: 'JJJJ-MM-TT', n: Name }
// (d ist bei migrierten Alt-Saves leer und wird als „—" gerendert;
//  n fehlt bei alten Eintraegen/Codes und ist dann ebenfalls leer)
function normalizeScoreEntry(obj) {
  if (!obj || typeof obj !== 'object') return null;
  if (obj.v !== 1) return null;
  const sNum = (typeof obj.s === 'number' || typeof obj.s === 'string') ? Number(obj.s) : NaN;
  if (!isFinite(sNum) || sNum < 0) return null;
  const s = Math.floor(sNum);
  const wNum = (typeof obj.w === 'number' || typeof obj.w === 'string') ? Number(obj.w) : 0;
  const w = (isFinite(wNum) && wNum >= 0) ? Math.floor(wNum) : 0;
  // Jet-ID und Datum nur defensive bereinigen (importierte Codes koennen
  // beliebigen Muell enthalten) — unbekannte Felder bleiben erhalten.
  // Das Datum wird nur als vollstaendiges ISO-Datum uebernommen, sonst leer
  // (wird als „—" gerendert; fehlende Datumseingaben verlieren Gleichstaende)
  const j = (typeof obj.j === 'string') ? obj.j.replace(/[^\w .\-]/g, '').slice(0, 24) : '';
  const dRaw = (typeof obj.d === 'string') ? obj.d.trim() : '';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(dRaw) ? dRaw : '';
  const n = cleanPlayerName(obj.n);
  return { v: 1, s: s, w: w, j: j, d: d, n: n };
}

function makeScoreEntry(score, wave, jet, date, name) {
  return normalizeScoreEntry({ v: 1, s: score, w: wave, j: jet || '', d: date || '', n: name || '' });
}

// Heutiges Datum als 'JJJJ-MM-TT' (lokale Zeit) — fuer neue Einträge
function todayStamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

// Sortiervergleich: Score absteigend; Gleichstand -> älteres Datum gewinnt
// (fehlendes Datum gilt als spaetestes und verliert den Gleichstand)
function compareScoreEntries(a, b) {
  if (a.s !== b.s) return b.s - a.s;
  const da = a.d || '9999-99-99';
  const db = b.d || '9999-99-99';
  if (da === db) return 0;
  return (da < db) ? -1 : 1;
}

function sortScores(list) {
  list.sort(compareScoreEntries);
}

// Neuen Eintrag in die Liste einreihen (Liste wird an Ort und Stelle veraendert).
// Rueckgabe: { rank, inserted, dup } — rank 0 = nicht in den Top 10,
// dup = exaktes Duplikat (gleicher Score/Welle/Jet/Datum) existiert schon.
function insertScoreEntry(list, entry) {
  const e = normalizeScoreEntry(entry);
  if (!e || !Array.isArray(list)) return { rank: 0, inserted: false, dup: false };
  // Exakte Duplikate nicht doppelt fuehren — bestehenden Rang melden
  for (let i = 0; i < list.length; i++) {
    const o = list[i];
    if (o.s === e.s && o.w === e.w && o.j === e.j && o.d === e.d) {
      return { rank: i + 1, inserted: false, dup: true };
    }
  }
  // Einfuegeposition suchen (Liste ist sortiert)
  let pos = list.length;
  for (let i = 0; i < list.length; i++) {
    if (compareScoreEntries(e, list[i]) < 0) { pos = i; break; }
  }
  list.splice(pos, 0, e);
  while (list.length > RECORDS_MAX) list.pop();
  const rank = pos + 1;
  return { rank: (rank <= RECORDS_MAX) ? rank : 0, inserted: rank <= RECORDS_MAX, dup: false };
}

/* ---------- Score-Codes (base64url, UTF-8-sicher) ---------- */

function _bytesToB64url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  // split/join statt /\//g: der Strukturcheck (check.js) versteht
  // Regex-Literale mit doppeltem Schrägstrich nicht
  return btoa(bin).replace(/\+/g, '-').split('/').join('_').replace(/=+$/, '');
}

function _b64urlToString(b64) {
  let s = b64.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}

// Ein Eintrag -> teilbarer Code, z. B. 'SF1-eyJ2IjoxLCJzIjo...'
function makeScoreCode(entry) {
  const e = normalizeScoreEntry(entry);
  if (!e) return '';
  return SCORE_CODE_PREFIX + _bytesToB64url(JSON.stringify(e));
}

// Code -> Eintrag (null bei ungültigem Format). Prefix case-insensitiv,
// Whitespace wird ignoriert; ohne Prefix wird ebenfalls versucht.
function parseScoreCode(code) {
  if (typeof code !== 'string') return null;
  let s = code.trim();
  if (s.slice(0, SCORE_CODE_PREFIX.length).toUpperCase() === SCORE_CODE_PREFIX) {
    s = s.slice(SCORE_CODE_PREFIX.length);
  }
  s = s.replace(/\s+/g, '');
  if (!s) return null;
  let obj;
  try {
    obj = JSON.parse(_b64urlToString(s));
  } catch (err) {
    return null;
  }
  return normalizeScoreEntry(obj);
}
