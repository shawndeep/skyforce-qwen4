'use strict';
/* ============================================================
   records.js — lokale Bestenliste (Top 10)
   Reine Datenlogik, kein DOM. Gespeichert wird die Liste im
   Save-Objekt unter `scores`.
   Wird direkt nach config.js geladen (braucht nur dortige Utils).
   ============================================================ */

const RECORDS_MAX = 10;          // maximale Listen-Laenge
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
//  n fehlt bei alten Eintraegen und ist dann ebenfalls leer)
function normalizeScoreEntry(obj) {
  if (!obj || typeof obj !== 'object') return null;
  if (obj.v !== 1) return null;
  const sNum = (typeof obj.s === 'number' || typeof obj.s === 'string') ? Number(obj.s) : NaN;
  if (!isFinite(sNum) || sNum < 0) return null;
  const s = Math.floor(sNum);
  const wNum = (typeof obj.w === 'number' || typeof obj.w === 'string') ? Number(obj.w) : 0;
  const w = (isFinite(wNum) && wNum >= 0) ? Math.floor(wNum) : 0;
  // Jet-ID und Datum nur defensive bereinigen (beschaedigte Saves koennen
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
