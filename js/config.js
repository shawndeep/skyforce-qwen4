'use strict';
/* ============================================================
   config.js — zentrale Konstanten + mathematische Utils
   Wird als erstes geladen. Alle folgenden Skripte dürfen auf
   CONFIG und die Helper-Funktionen zugreifen.
   ============================================================ */

const CONFIG = {
  // Logische Render-Auflösung (Hochformat, wie ein mobiler Shmup)
  W: 480,
  H: 800,
  MAX_DPR: 2,

  // Speicher-Schlüssel (localStorage)
  SAVE_KEY: 'skyfo…e-v1',

  // Globale Highscore-Liste (Cloudflare Worker + KV). Leer = Feature bleibt
  // komplett ausgeblendet und das Spiel laeuft rein lokal. Nach dem Deploy
  // (siehe leaderboard/README.md) die Worker-URL hier eintragen:
  //   LEADERBOARD_API: 'https://skyforce-leaderboard.DEIN-SUBDOMAIN.workers.dev',
  LEADERBOARD_API: 'https://skyforce-leaderboard.skyforce-leaderboard.workers.dev',

  // Spiel
  START_LIVES: 3,
  START_BOMBS: 2,
  PICKUP_SLOTS: 3,            // Slots pro Sammel-Pickup (Bombe/Laser/Schild); Pickup bei vollen Slots aktiviert direkt
  PLAYER_BASE_HP: 10,
  PLAYER_RADIUS: 13,
  PLAYER_SPEED: 340,        // px/s
  PLAYER_FOCUS_SPEED: 170,  // langsamer bei Shift
  PLAYER_FIRE_INTERVAL: 0.16,
  PLAYER_BULLET_SPEED: 620,
  PLAYER_BULLET_DMG: 1,
  RESPAWN_INVULN: 2.2,      // s Unverwundbarkeit nach Respawn
  CONTACT_DAMAGE: 2,        // Schaden bei Kollision mit Gegner
  CRITICAL_HP_FRAC: 0.30,   // HP-Anteil, unter dem der Funkspruch „Energieschild kritisch!" ausloest

  // Boss
  BOSS_EVERY: 5,            // alle X Wellen ein Boss
  BOSS_BASE_HP: 220,

  // Power-Up / Drop-Chancen (pro getötetem Gegner)
  DROP_CHANCE: 0.16,
  COIN_CHANCE: 0.55,
  MAGNET_BASE: 46,

  // Wingman-Pickup: eigener Wurf, ausserhalb der Crate-Tabelle —
  // ein begleitender Jet fliegt WINGMAN_DURATION Sekunden mit
  WINGMAN_CHANCE: 0.03,        // 3 % pro besiegtem Gegner
  WINGMAN_DURATION: 30,        // s Flugzeit (halbe Minute)
  WINGMAN_FIRE_INTERVAL: 0.24, // s zwischen Salven
  WINGMAN_BULLET_DMG: 3,       // Schaden pro Bolzen — staerker als jedes
                               // Spieler-Level; Trade-off fuer die 30 s

  // Laser-Pickup: eigener seltener Wurf (wie der Wingman) — jeder
  // Einsammeln füllt einen Slot (max. PICKUP_SLOTS); per Taste wird ein
  // Slot aufgebraucht und zündet für LASER_DURATION Sekunden eine dicke
  // Lasersäule senkrecht nach oben; ist ein Slot voll beim Pickup,
  // zündet er direkt
  LASER_CHANCE: 0.03,          // 3 % pro besiegtem Gegner
  LASER_DURATION: 5,           // s Aktivdauer pro Slot
  LASER_TICK: 0.15,            // s zwischen den Schadens-Ticks
  LASER_DMG: 30,               // Schaden pro Tick an normale Gegner (Sofort-Kill)
  LASER_BOSS_DMG: 6,           // Schaden pro Tick am Boss — durchschlägt den Schild
  LASER_HALF_W: 14,            // Halbbreite der Säule für die Trefferprüfung
  LASER_COLOR: '#49ff7d',      // Neon-Grün

  // Schild-Pickup: ebenfalls ein eigener seltener Wurf — jeder
  // Einsammeln füllt einen Slot (max. PICKUP_SLOTS); per Taste wird ein
  // Slot aufgebraucht und erzeugt für SHIELD_DURATION Sekunden eine
  // türkise Schutzblase: unverwundbar, feindliche Kugeln prallen ab; ist
  // ein Slot voll beim Pickup, entsteht sie direkt
  SHIELD_CHANCE: 0.03,         // 3 % pro besiegtem Gegner
  SHIELD_DURATION: 5,          // s Aktivdauer pro Slot
  SHIELD_RADIUS_MUL: 2.6,      // Fallback: Blasenradius = Spieler-Radius × Faktor, wenn ein Skin kein shieldMul hat
  SHIELD_COLOR: '#40e0d0',     // Türkis

  // Punkte
  SCORE_COIN: 10,
  SCORE_BOSS_BONUS: 5000,

  // Wellen
  WAVE_BREAK: 2.2,          // Pause zwischen Wellen (s)
};

/* ---------- Mathe / Utils ---------- */

function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function rand(a, b) {
  if (b === undefined) { b = a; a = 0; }
  return a + Math.random() * (b - a);
}
function randInt(a, b) { return Math.floor(rand(a, b + 1)); }
function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }
function chance(p) { return Math.random() < p; }

function dist2(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }
function circleHit(ax, ay, ar, bx, by, br) {
  const r = ar + br;
  return dist2(ax, ay, bx, by) <= r * r;
}
function angleTo(ax, ay, bx, by) { return Math.atan2(by - ay, bx - ax); }

// Kürzester Weg zwischen Winkeln (für Homing)
function angleLerp(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

function formatScore(n) {
  return String(Math.max(0, Math.floor(n))).padStart(6, '0');
}

// localStorage sicher nutzen (kann in manchen Kontexten werfen)
const Storage = {
  get(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch (e) { return fallback; }
  },
  set(key, value) {
    try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* ignorieren */ }
  },
};