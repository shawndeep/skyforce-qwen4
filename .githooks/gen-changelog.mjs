'use strict';
/* ============================================================
   gen-changelog.mjs — baut js/changelog.js aus der Git-Historie.

   Laeuft automatisch als Git-post-commit-Hook (.githooks/post-commit),
   der die erzeugte Datei per Amend in den frischen Commit hineinzieht.
   Auch von Hand startbar (aus dem Repo-Root oderueberall her):

     node .githooks/gen-changelog.mjs

   Pro Commit wird die GAME_VERSION bestimmt, die ZU DIESEM COMMIT gilt
   (aus dem js/version.js-Diff). Commits vor der Einfuehrung der
   Versionierung (noch ohne version.js) entfallen. Mehrere Commits mit
   derselben Version (z. B. --no-verify ohne Versions-Hochzahlung)
   werden zusammengefasst: es zaehlt die Meldung des neuesten.

   Dateformat (js/changelog.js, newest first):
     const GAME_CHANGELOG = [
       { v: '0.1.113', d: '2026-12-23', m: 'Commit-Meldung' },
       ... ];
   ============================================================ */

import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_ENTRIES = 100;   // Groesse der changelog.js begrenzen (Popup zeigt
                           // ohnehin nur die Aenderungen seit der letzten Sitzung)
const HERE = dirname(fileURLToPath(import.meta.url));   // <repo>/.githooks
const ROOT = join(HERE, '..');
const OUT = join(HERE, '..', 'js', 'changelog.js');

function git(args) {
  return execFileSync('git', ['-C', ROOT, ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
}

/* 1) Welche Version gilt pro Commit? Nur Commits, die js/version.js
      angefasst haben, bringen eine neue Version. Der Diff-Log laeuft
      newest-first; `cur` ist die jeweils zuletzt gesehene Version. */
const versionAt = new Map();
let cur = null;
const diffs = git(['log', '--format=C%x1f%H', '--no-ext-diff', '--unified=0', '--', 'js/version.js']);
for (const chunk of diffs.split(/^C\x1f/m).slice(1)) {
  const nl = chunk.indexOf('\n');
  const sha = chunk.slice(0, nl === -1 ? chunk.length : nl).trim();
  if (!sha) continue;
  const plus = chunk.match(/^\+.*GAME_VERSION\s*=\s*'([^']*)'/gm);
  if (plus && plus.length) {
    const v = plus[plus.length - 1].match(/GAME_VERSION\s*=\s*'([^']*)'/);
    if (v) cur = v[1];   // letzte +Zeile des Diff = neuer Wert
  }
  versionAt.set(sha, cur);
}

/* 2) Alle Commits (newest-first): Hash, Datum, Betreffzeile — und nur
      die mit bekannter Version aufnehmen; gleiche Version = nur die
      neueste Meldung behalten */
const log = git(['log', '--format=%H%x1f%aI%x1f%s']);
const entries = [];
let prevV = null;
for (const line of log.split('\n')) {
  if (!line.trim()) continue;
  const parts = line.split('\x1f');
  if (parts.length < 3) continue;
  const v = versionAt.get(parts[0]);
  if (!v) continue;                 // vor der Versionierung
  if (v === prevV) continue;        // gleiche Version: neueste zaehlt
  entries.push({ v, d: parts[1].slice(0, 10), m: parts[2] });
  prevV = v;
  if (entries.length >= MAX_ENTRIES) break;
}

/* 3) Datei schreiben (JSON.stringify escaped die Meldung sicher —
      Anfuehrungszeichen, Backslashes etc. in Commit-Meldungen) */
const out = [];
out.push("'use strict';");
out.push('/* ============================================================');
out.push('   changelog.js — AENDERUNGS-Historie des Spiels (neueste zuerst).');
out.push('');
out.push('   AUTO-GENERIERT von .githooks/gen-changelog.mjs (post-commit-Hook) —');
out.push('   nicht von Hand editieren! Inhalt = Commit-Meldungen, gruppiert');
out.push('   nach GAME_VERSION. Das Spiel zeigt beim Start ein Popup mit den');
out.push('   Aenderungen seit der letzten gespielten Version (save.lastVersion).');
out.push('   ============================================================ */');
out.push('');
out.push('const GAME_CHANGELOG = [');
for (const e of entries) {
  out.push('  { v: ' + JSON.stringify(e.v) + ', d: ' + JSON.stringify(e.d) + ', m: ' + JSON.stringify(e.m) + ' },');
}
out.push('];');
out.push('');

writeFileSync(OUT, out.join('\n'), 'utf8');
console.log('changelog.js aktualisiert: ' + entries.length + ' Eintraege (max. ' + MAX_ENTRIES + ').');