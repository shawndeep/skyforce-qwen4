'use strict';
/* ============================================================
   version.js — einzige Quelle der Wahrheits für Versions-Infos
   Muss als ERSTES geladen werden (vor config.js)!

   GAME_VERSION wird bei jedem Commit automatisch vom Git-
   Pre-Commit-Hook (.githooks/pre-commit) hochgezählt: die
   Patch-Stelle (z. B. 0.1.5 -> 0.1.6) wird erhöht und diese
   Datei landet mit ge staged im selben Commit.

   Manuelle Pflege:
   - GAME_VERSION: Major/Minor bei Meilensteinen selbst setzen
                   (Patch zählt der Hook hoch)
   - GAME_PHASE:   'beta' solange Betaphase, '' beim Release
                   (das Suffix entfällt dann in der Anzeige)
   ============================================================ */

const GAME_VERSION = '0.1.112';
const GAME_PHASE = 'beta';

// Anzeigetext für Menü und Konsole, z. B. „v0.1.3 · Beta“
function gameVersionLabel() {
  let label = 'v' + GAME_VERSION;
  if (GAME_PHASE) {
    const p = GAME_PHASE.charAt(0).toUpperCase() + GAME_PHASE.slice(1);
    label += ' · ' + p;
  }
  return label;
}