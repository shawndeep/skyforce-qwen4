'use strict';
/* ============================================================
   leaderboard.js — Client zur globalen Highscore-Liste
   Spricht den Cloudflare Worker (siehe leaderboard/worker.js).
   Ist CONFIG.LEADERBOARD_API leer, ist das ganze Feature
   deaktiviert: available() liefert false und die UI blendet
   alle globalen Elemente aus — das Spiel bleibt voll lokal.
   ============================================================ */

const LEADERBOARD_TIMEOUT = 8000;   // ms bis Zeitueberschreitung

const Leaderboard = {
  // Laeuft ein Server? (URL in config.js gesetzt und nicht leer)
  available() {
    return !!(CONFIG && CONFIG.LEADERBOARD_API && String(CONFIG.LEADERBOARD_API).length > 0);
  },

  // Voll-URL fuer einen Pfad bauen (Schragstriche am Basis-Ende entfernen)
  _url(path) {
    let base = String(CONFIG.LEADERBOARD_API);
    while (base.length > 0 && base.charAt(base.length - 1) === '/') {
      base = base.slice(0, -1);
    }
    return base + path;
  },

  // Fetch mit Timeout + deutsche Fehlermeldungen.
  _request(method, path, body) {
    const ctrl = new AbortController();
    const timer = setTimeout(function () { ctrl.abort(); }, LEADERBOARD_TIMEOUT);
    const opts = { method: method, signal: ctrl.signal };
    if (body) {
      opts.headers = { 'Content-Type': 'application/json' };
      opts.body = JSON.stringify(body);
    }
    return fetch(this._url(path), opts).then(function (res) {
      clearTimeout(timer);
      if (!res.ok) {
        const e = new Error('Server nicht erreichbar (Status ' + res.status + ').');
        e.status = res.status;
        throw e;
      }
      return res.json();
    }).catch(function (err) {
      clearTimeout(timer);
      if (err && err.status) throw err;              // Server-Meldung durchreichen
      if (err && err.name === 'AbortError') {
        throw new Error('Zeitüberschreitung — bitte später erneut versuchen.');
      }
      throw new Error('Keine Verbindung zum Bestenlisten-Server.');
    });
  },

  // Top-100-Liste laden. Rueckgabe: Array von Eintraegen.
  fetchTop() {
    return this._request('GET', '/scores').then(function (data) {
      if (!data || data.ok !== true || !Array.isArray(data.list)) {
        throw new Error('Unerwartete Server-Antwort.');
      }
      return data.list;
    });
  },

  // Ein Eintrag { s, w, j, d, n } einreichen. Rueckgabe: { rank, dup }.
  submit(entry) {
    return this._request('POST', '/score', entry).then(function (data) {
      if (!data || data.ok !== true) {
        throw new Error('Der Server hat die Einreichung abgelehnt.');
      }
      return data;
    });
  },
};