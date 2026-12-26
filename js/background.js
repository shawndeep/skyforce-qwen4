'use strict';
/* ============================================================
   background.js — parallaxer Weltraum-Hintergrund
   - Farbverlauf + 3 Sternebenen (verschiedene Geschwindigkeit)
     + Staub-Sternschicht (~150 vorgerenderte 1-px-Sterne)
   - weiche Nebel-Blobs
   - Planeten-Flyby: alle ~3–5 Wellen zieht ein prozedural vorgerenderter
     Planet (Bänder, Kugelschattung, Atmo-Rand, optional Ring) weit hinten
     in Scrollrichtung abwärts vorbei (wie Sterne und Nebel) — gedämpft,
     hinter Nebel, Grid und Sternen
   - Sehr seltenes Enterprise-Flyby: nur alle ~8–14 Wellen zieht ein klein
     und blass gehaltener, prozedural gezeichneter Sternzerstörer (4 Varianten
     im Wechsel) mit leuchtenden Bussard-Trieben, Fensterreihen und Warp-Spuren
     weit hinten über den Himmel — wie ein ferner Besuch
   - dezentes, scrollendes Grid für Speed-Gefühl
   - Dimensionen: Nach jedem Bosssieg zieht der Himmel in eine neue
     Stimmung (6 Presets, zyklisch); der Palette-Wechsel versteckt
     sich im Dip-to-Black des Boss-Übergangs. Pro Dimension ein
     Signatur-Motiv (Glut, Plankton, Schlieren, Aurora, Void)
   - Gelegentlicher Komet, atmende Nebel-Blobs
   - Sternschnuppen (auch im schwarzen Boss-Moment) + Star-Warp
     beim Erscheinen des Bosses + Vignette + Gefahren-Puls bei
     1 Leben (zuletzt gezeichnet)
   - Boss-Himmel: NASA-Nebelbild (einziger Asset des Spiels)
     Bei Boss-Warnung/Kampf dunkelt der Nachthimmel zuerst ins
     Schwarze ("Dip to Black"), danach gleitet der Nebel langsam
     daraus hervor; nach dem Bosssieg läuft der Weg zurück
     (gespiegelte Kachel-Drift)
   ============================================================ */

// Star-Warp (Boss-Erscheinen und -Sieg): Rampe rein, ausgedehnter
// Halt, Rampe raus — dann sind die Sterne wieder "normal".
// WARP_TOTAL = 2,00 s: der Stauchungsmoment hält gut anderthalb Sekunden.
const WARP_ATK = 0.20;    // s — Einblenden der Stauchung
const WARP_HOLD = 1.60;   // s — volle Stauchung halten
const WARP_REL = 0.20;    // s — Ausblenden ("Zurückschnappen")
const WARP_TOTAL = WARP_ATK + WARP_HOLD + WARP_REL;

// Dimensionen: Nach jedem Bosssieg wandert der Himmel in eine neue
// Stimmung — 6 Presets, die zyklisch laufen. Der Wechsel wird in
// update() während des Dip-to-Black des Boss-Übergangs ausgeführt,
// damit der Palette-Crossfade nie als Hart-Cut sichtbar wird.
// Sternfarben, Staub-Sterne und der NASA-Boss-Nebel bleiben
// unangetastet — die Dimensionen stylingen nur den normalen Himmel.
const DIM_XFADE = 2.8;    // s — Dauer des Palette-Crossfades
const DIMENSIONS = [
  {
    name: 'Nachthimmel',                        // Basis: tiefes Nacht-Blau
    grad: ['#0a1230', '#070b1e', '#04060f'],
    blob: ['#1b3a6b', '#3a1b6b', '#0f4c5c', '#123a5c'],
    grid: '#35e0ff',
    sig: null,                                  // reiner Nachthimmel — nichts Extra
  },
  {
    name: 'Aschesfeld',                         // Glut-Rot, warme Asche
    grad: ['#2b110b', '#190a07', '#0c0403'],
    blob: ['#6b2a1b', '#6b4a1b', '#5c1b2a', '#4a2a12'],
    grid: '#ff7a3d',
    sig: 'embers',                              // langsam aufsteigende Glut-Funkchen
  },
  {
    name: 'Smaragd',                            // Teal, Bioluminiszenz
    grad: ['#0a2a22', '#061a16', '#030d0b'],
    blob: ['#1b6b4a', '#0f5c5c', '#2a6b3a', '#125c46'],
    grid: '#3affc0',
    sig: 'plankton',                            // driftende Plankton-Punkte
  },
  {
    name: 'Violetter Riss',                     // Violett-Magenta, Schlieren
    grad: ['#210a30', '#150720', '#0a0410'],
    blob: ['#4a1b6b', '#6b1b4a', '#3a1b7a', '#5c1266'],
    grid: '#b44aff',
    sig: 'wisps',                               // diagonale Nebel-Schlieren
  },
  {
    name: 'Gold-Aurora',                        // Gold mit grünem Schimmer
    grad: ['#2a220a', '#1a1506', '#0d0a03'],
    blob: ['#6b5a1b', '#6b4a12', '#5c6b1b', '#4a3a10'],
    grid: '#ffd23a',
    sig: 'aurora',                              // ruhige, prozedurale Lichtbänder
  },
  {
    name: 'Indigo-Tiefe',                       // tiefes Indigo, dunkle Leere
    grad: ['#101038', '#0a0a24', '#050512'],
    blob: ['#2a2a7a', '#3a1b6b', '#1b2a6b', '#22125c'],
    grid: '#6a6aff',
    sig: 'void',                                // fast schwarze driftende Wolken
  },
];

// Farb-Helfer für den Crossfade: Hex → RGB-Interpolation (alle
// Palettenfarben sind 6-stelliges Hex)
function hexRGB(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function lerpHex(a, b, t) {
  const A = hexRGB(a), B = hexRGB(b);
  return 'rgb(' + Math.round(A[0] + (B[0] - A[0]) * t) + ','
    + Math.round(A[1] + (B[1] - A[1]) * t) + ','
    + Math.round(A[2] + (B[2] - A[2]) * t) + ')';
}

/* ---------- Enterprise-Flyby: prozedurale Schiff-Zeichenhilfe ----------
   Alle Formen werden live gezeichnet (Box 300×120, Bug zeigt nach rechts,
   zentriert über translate(-150,-60)) — kein Vorrendern, der Durchzug
   dauert nur ~12 s. Bewusst ent-präfixt, weil poly() bereits in
   entities.js existiert. */
const ENT_WIN = '255,208,138';   // warmes Fensterlicht
const ENT_BNC = '127,231,255';   // BNC-Cyan (Heimantrieb + Warp-Spuren)

function entEll(g, x, y, rx, ry, c) {
  g.fillStyle = c;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
}
function entCir(g, x, y, r, c) { entEll(g, x, y, r, r, c); }
function entRR(g, x, y, w, h, r, c) {
  g.fillStyle = c;
  g.beginPath();
  if (g.roundRect) {
    g.roundRect(x, y, w, h, r);
  } else {
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  g.fill();
}
function entPoly(g, pts, c) {
  g.fillStyle = c;
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.closePath();
  g.fill();
}
function entCap(g, x, y, len, h, c) { entRR(g, x - len / 2, y - h / 2, len, h, h / 2, c); }
function entGlow(g, x, y, r, c) {
  const rg = g.createRadialGradient(x, y, 0, x, y, r);
  rg.addColorStop(0, c);
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rg;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}
/* Additiv zeichnen — lässt Glühen auf dunklem Grund richtig knallen */
function entAddOn(g) { const o = g.globalCompositeOperation; g.globalCompositeOperation = 'lighter'; return o; }
function entAddOff(g, o) { g.globalCompositeOperation = o; }

/* Fensterreihe: kleine warm leuchtende Punkte entlang des Rumpfes */
function entWinRow(g, x, y, n, dx) {
  const o = entAddOn(g);
  for (let i = 0; i < n; i++) {
    const wx = x + i * dx;
    entGlow(g, wx, y, 2.8, 'rgba(' + ENT_WIN + ',0.35)');
    g.fillStyle = 'rgba(' + ENT_WIN + ',0.95)';
    g.fillRect(wx - 0.8, y - 0.8, 1.6, 1.6);
  }
  entAddOff(g, o);
}

/* Triebwerksgondel: Bussard vorn (Varianten-Farbe rot/blau, weißer Kern),
   BNC hinten (Cyan, weißer Kern) */
function entNac(g, x, y, len, h, p) {
  entCap(g, x, y, len, h, p.h);
  entRR(g, x - len / 2 + 3, y - h / 2 + 1.5, len - 6, h * 0.24, h * 0.12, p.d); // dorsaler Streifen
  entEll(g, x + len / 2 - 1.5, y, h * 0.42, h * 0.5, p.b);                       // Bussard-Kappe
  const o = entAddOn(g);
  entGlow(g, x + len / 2 + 2, y, h * 1.7, 'rgba(' + p.bus + ',0.85)');
  entCir(g, x + len / 2 + 0.5, y, h * 0.2, 'rgba(255,244,228,0.95)');            // weiß-glühender Kern
  entGlow(g, x - len / 2 - 2, y, h * 1.4, 'rgba(' + p.bnc + ',0.85)');
  entCir(g, x - len / 2 - 0.5, y, h * 0.22, 'rgba(235,255,255,0.95)');
  entAddOff(g, o);
}

/* Warp-Spur: weiche Außenhülle + heller weiß-zianischer Kern (additiv) */
function entWarpTrail(g, x, y, len, h, alpha) {
  const o = entAddOn(g);
  let rg = g.createLinearGradient(x, y, x - len, y);
  rg.addColorStop(0, 'rgba(' + ENT_BNC + ',' + (0.5 * alpha) + ')');
  rg.addColorStop(1, 'rgba(' + ENT_BNC + ',0)');
  g.fillStyle = rg;
  g.beginPath();
  g.moveTo(x, y - h);
  g.quadraticCurveTo(x - len * 0.55, y - h * 1.7, x - len, y - 1);
  g.quadraticCurveTo(x - len * 0.55, y + h * 1.7, x, y + h);
  g.closePath();
  g.fill();
  rg = g.createLinearGradient(x, y, x - len * 0.85, y);
  rg.addColorStop(0, 'rgba(255,255,255,' + (0.85 * alpha) + ')');
  rg.addColorStop(0.3, 'rgba(190,240,255,' + (0.5 * alpha) + ')');
  rg.addColorStop(1, 'rgba(' + ENT_BNC + ',0)');
  g.fillStyle = rg;
  g.beginPath();
  g.moveTo(x, y - h * 0.35);
  g.quadraticCurveTo(x - len * 0.5, y - h * 0.65, x - len * 0.85, y);
  g.quadraticCurveTo(x - len * 0.5, y + h * 0.65, x, y + h * 0.35);
  g.closePath();
  g.fill();
  entAddOff(g, o);
}

/* Dünner Lichtstreifen hinter dem Schiff */
function entStreak(g, x, y, len, col) {
  const o = entAddOn(g);
  const rg = g.createLinearGradient(x, y, x - len, y);
  rg.addColorStop(0, col);
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  g.strokeStyle = rg;
  g.lineWidth = 1.4;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x - len, y);
  g.stroke();
  entAddOff(g, o);
}

/* ---------- Die vier Varianten (Box 300×120, Bug nach rechts) ---------- */

/* TOS NCC-1701: flache Scheibe, schlanke Gondeln, Bussard je nach Variante */
function entDrawTOS(g, p, pulse) {
  g.save(); g.translate(48, 6);
  entNac(g, 52, 70, 54, 9, p);
  entPoly(g, [[96, 60], [104, 64], [70, 76], [62, 72]], p.u);
  entRR(g, 74, 52, 74, 20, 9, p.h);
  entWinRow(g, 84, 62, 5, 12);
  entEll(g, 86, 52, 10, 4, p.l);
  entCir(g, 148, 62, 10, p.h);
  entCir(g, 149, 62, 4.5, p.b);
  entGlow(g, 150, 62, 9, 'rgba(' + p.bus + ',0.5)');
  entPoly(g, [[126, 34], [150, 34], [141, 58], [119, 58]], p.d);
  entPoly(g, [[126, 34], [132, 34], [124, 58], [119, 58]], p.l);
  entEll(g, 158, 31, 45, 13, p.u);
  entEll(g, 158, 27, 46, 14, p.h);
  entEll(g, 158, 20, 21, 7.5, p.l);
  g.strokeStyle = p.d; g.lineWidth = 1;
  g.beginPath(); g.moveTo(116, 27); g.lineTo(200, 27); g.stroke();
  for (let i = 0; i < 5; i++) entCir(g, 132 + i * 13, 31, 1.1, p.c);
  entNac(g, 46, 84, 64, 12, p);
  entWarpTrail(g, 12, 84, 72 * pulse, 4, 1);
  entWarpTrail(g, 23, 70, 52 * pulse, 3, 0.7);
  entStreak(g, 14, 80, 86 * pulse, 'rgba(190,240,255,0.35)');
  entStreak(g, 26, 67, 64 * pulse, 'rgba(190,240,255,0.25)');
  g.restore();
}

/* Galaxy-D: groß und rund, breite Fensterreihen, dicke Gondeln */
function entDrawGalaxy(g, p, pulse) {
  g.save(); g.translate(48, 6);
  entNac(g, 62, 84, 76, 11, p);
  entPoly(g, [[88, 76], [102, 80], [80, 94], [66, 90]], p.u);
  entRR(g, 60, 56, 102, 26, 12, p.h);
  entWinRow(g, 74, 69, 6, 13);
  entEll(g, 80, 57, 14, 4, p.l);
  entCir(g, 160, 69, 12, p.h);
  entCir(g, 161, 69, 5, p.b);
  entGlow(g, 162, 69, 10, 'rgba(' + p.bus + ',0.5)');
  entPoly(g, [[128, 42], [156, 42], [148, 60], [120, 60]], p.d);
  entEll(g, 160, 32, 54, 19, p.u);
  entEll(g, 160, 28, 55, 19, p.h);
  entEll(g, 160, 20, 27, 10, p.l);
  entEll(g, 134, 16, 7, 4, p.l);
  g.strokeStyle = p.d; g.lineWidth = 1;
  g.beginPath(); g.moveTo(110, 28); g.lineTo(212, 28); g.stroke();
  for (let i = 0; i < 6; i++) entCir(g, 124 + i * 14, 32, 1.1, p.c);
  entNac(g, 56, 97, 94, 15, p);
  entWarpTrail(g, 8, 97, 80 * pulse, 5, 1);
  entWarpTrail(g, 22, 84, 56 * pulse, 3.5, 0.7);
  entStreak(g, 10, 92, 92 * pulse, 'rgba(190,240,255,0.35)');
  entStreak(g, 24, 80, 68 * pulse, 'rgba(190,240,255,0.25)');
  g.restore();
}

/* Sovereign-E: schlanke Tropfen-Scheibe, langer Rücken, Bussard nach Variante */
function entDrawSov(g, p, pulse) {
  g.save(); g.translate(48, 6);
  entNac(g, 60, 80, 82, 9, p);
  g.strokeStyle = p.u; g.lineWidth = 5; g.lineCap = 'round';
  g.beginPath(); g.moveTo(86, 66); g.quadraticCurveTo(72, 82, 54, 88); g.stroke();
  entRR(g, 56, 48, 114, 20, 9, p.h);
  entWinRow(g, 68, 58, 7, 13);
  entPoly(g, [[70, 48], [150, 48], [144, 42], [78, 42]], p.d);
  entCir(g, 168, 58, 9, p.h);
  entCir(g, 169, 58, 4, p.b);
  entGlow(g, 170, 58, 8, 'rgba(' + p.bus + ',0.5)');
  entPoly(g, [[118, 34], [140, 34], [136, 52], [112, 52]], p.d);
  g.fillStyle = p.u;
  g.beginPath();
  g.moveTo(220, 29);
  g.bezierCurveTo(204, 13, 150, 11, 127, 23);
  g.bezierCurveTo(117, 29, 117, 33, 127, 37);
  g.bezierCurveTo(150, 47, 204, 45, 220, 29);
  g.closePath();
  g.fill();
  g.fillStyle = p.h;
  g.beginPath();
  g.moveTo(220, 27);
  g.bezierCurveTo(204, 11, 150, 9, 127, 21);
  g.bezierCurveTo(117, 27, 117, 31, 127, 35);
  g.bezierCurveTo(150, 45, 204, 43, 220, 27);
  g.closePath();
  g.fill();
  g.strokeStyle = p.l; g.lineWidth = 2;
  g.beginPath(); g.moveTo(212, 24); g.bezierCurveTo(198, 13, 152, 12, 131, 22); g.stroke();
  for (let i = 0; i < 5; i++) entCir(g, 140 + i * 15, 30, 1, p.c);
  entNac(g, 56, 91, 98, 11, p);
  entWarpTrail(g, 6, 91, 82 * pulse, 4.5, 1);
  entWarpTrail(g, 18, 80, 58 * pulse, 3.5, 0.7);
  entStreak(g, 8, 86, 90 * pulse, 'rgba(190,240,255,0.35)');
  entStreak(g, 20, 76, 66 * pulse, 'rgba(190,240,255,0.25)');
  g.restore();
}

/* SNW Constitution II: gestreckt, mit Bussard-Streben, Lichter nach Variante */
function entDrawSNW(g, p, pulse) {
  g.save(); g.translate(48, 6);
  entNac(g, 48, 72, 58, 9, p);
  entPoly(g, [[96, 60], [108, 64], [66, 84], [54, 78]], p.u);
  g.strokeStyle = p.u; g.lineWidth = 3; g.lineCap = 'round';
  g.beginPath(); g.moveTo(98, 62); g.quadraticCurveTo(60, 68, 26, 78); g.stroke();
  entRR(g, 72, 46, 82, 18, 8, p.h);
  entWinRow(g, 82, 55, 5, 12);
  entPoly(g, [[80, 46], [146, 46], [140, 40], [88, 40]], p.d);
  entCir(g, 152, 55, 7, p.h);
  entCir(g, 153, 55, 3, p.b);
  entGlow(g, 154, 55, 6, 'rgba(' + p.bus + ',0.5)');
  entPoly(g, [[124, 32], [146, 32], [140, 50], [118, 50]], p.d);
  entEll(g, 154, 27, 43, 12, p.u);
  entEll(g, 154, 24, 44, 13, p.h);
  entEll(g, 154, 18, 20, 7, p.l);
  g.strokeStyle = p.d; g.lineWidth = 1;
  g.beginPath(); g.moveTo(114, 24); g.lineTo(194, 24); g.stroke();
  for (let i = 0; i < 5; i++) entCir(g, 126 + i * 14, 27, 1, p.c);
  entNac(g, 44, 80, 70, 11, p);
  entWarpTrail(g, 8, 80, 72 * pulse, 4, 1);
  entWarpTrail(g, 18, 72, 50 * pulse, 3, 0.7);
  entStreak(g, 10, 76, 84 * pulse, 'rgba(190,240,255,0.35)');
  entStreak(g, 20, 68, 62 * pulse, 'rgba(190,240,255,0.25)');
  g.restore();
}

/* Paletten der vier Varianten im Wechsel: Rumpf in deckenden Hex-Farben
   (die Dimmung macht das globale Alpha in _drawShip), Bussard rot/blau je
   Variante — TOS + Sovereign rot, Galaxy + SNW blau. */
function entPal(b, bus) {
  return {
    h: '#a9bcd8', d: '#5f7195', u: '#39466b', l: '#e2ebfa', c: '#7fe7ff',
    b: b, bus: bus, bnc: ENT_BNC,
  };
}
const ENT_SHIPS = [
  { draw: entDrawTOS, pal: entPal('#ff8f73', '255,96,72') },     // TOS NCC-1701 — rot
  { draw: entDrawGalaxy, pal: entPal('#7fb8ff', '90,170,255') }, // Galaxy-D — blau
  { draw: entDrawSov, pal: entPal('#ff8f73', '255,96,72') },     // Sovereign-E — rot
  { draw: entDrawSNW, pal: entPal('#7fb8ff', '90,170,255') },    // SNW Constitution II — blau
];

// ---- Ende Enterprise-Flyby-Zeichenhilfe ----

class Background {
  constructor() {
    this.W = CONFIG.W;
    this.H = CONFIG.H;
    this.stars = [];
    this.blobs = [];
    this.gridOffset = 0;
    this.t = 0;
    this.speedMul = 1;
    // Boss-Himmel: p = Übergangs-Fortschritt (0 = Nachthimmel, 1 = Nebel);
    // skyVis/alpha sind die daraus abgeleiteten Sichtbarkeiten der zwei
    // Übergangs-Phasen (Dip-to-Black, siehe update())
    this.bossSky = { tile: null, p: 0, target: 0, alpha: 0, skyVis: 1, scroll: 0 };
    // Atmo-Details: Staub-Sterne (vorgerendert), Sternschnuppen,
    // Star-Warp beim Boss-Erscheinen, Vignette + Gefahren-Puls
    // (zuletzt gezeichnet)
    this.dust = null;
    this.dustOff = 0;
    this.shooters = [];
    this.shootT = rand(2.5, 5);   // erste Sternschnuppe kommt zügig
    this.warpT = 0;               // Restzeit des Star-Warps (0 = aus)
    this.warp = 0;                // Warp-Stärke 0..1 (Hüllkurve, s. update)
    this.danger = 0;              // Gefahren-Vignette 0..1 (geglättet)
    this.dangerTarget = 0;
    // Dimensionen: nach jedem Bosssieg wandert der Himmel weiter
    // (siehe DIMENSIONS); der Wechsel versteckt sich im Dip-to-Black
    this.dim = 0;                 // aktuelle Dimension (Index in DIMENSIONS)
    this.dimPrev = 0;             // die alte Dimension — nur während des Crossfades
    this.dimT = 1;                // Crossfade 0..1 (1 = ganz aktuelle Dim)
    this.dimPending = false;      // Boss besiegt — Wechsel wartet auf den dunklen Moment
    this._lastWave = 1;           // Wellen-Zähler (Run-Neustart → Reset auf Dim 0)
    // Signatur-Motiv pro Dimension (Glut, Plankton, Aurora, ...)
    this.sig = null;
    this.sigOld = null;           // ausgeblendetes vorheriges Motiv
    // Gelegentlicher Komet mit langem Schweif
    this.comet = null;
    this.cometT = rand(20, 40);   // erste Komet kommt zügig
    this._spriteCache = new Map();   // Farbe → vorgerenderter Blob-Sprite
    // Planeten-Flyby: alle ~3–5 Wellen zieht ein vorgerenderter Planet
    // weit hinten über den Himmel (Zündung über den Wellenzähler,
    // s. update()) — Zähler und Wartezähler, planet = aktueller Flyby
    this.planet = null;
    this.planetWave = 0;
    this.planetWait = randInt(3, 5);
    // Enterprise-Flyby: nur alle ~8–14 Wellen zieht zusätzlich ein prozedural
    // gezeichneter Sternzerstörer über den Himmel (eigener Zähler wie beim
    // Planeten, s. update()) — Varianten im Wechsel, ship = aktueller Flyby
    this.ship = null;
    this.shipIdx = 0;
    this.shipWave = 0;
    this.shipWait = randInt(8, 14);
    this.vignette = this._makeVignette('rgba(0,0,0,0)', 'rgba(0,0,0,0.10)', 'rgba(0,0,0,0.42)');
    this.vignetteDanger = this._makeVignette(
      'rgba(140,0,10,0)', 'rgba(190,15,20,0.10)', 'rgba(255,35,35,0.40)');
    this._loadBossSky();
    this._init();
  }

  _init() {
    // Sterne in 3 Tiefenschichten
    const layers = [
      { count: 40, z: 0.35, size: 1.0, alpha: 0.5 },
      { count: 30, z: 0.65, size: 1.6, alpha: 0.75 },
      { count: 18, z: 1.0, size: 2.3, alpha: 1.0 },
    ];
    for (const L of layers) {
      for (let i = 0; i < L.count; i++) {
        this.stars.push({
          x: rand(0, this.W),
          y: rand(0, this.H),
          z: L.z,
          size: L.size * rand(0.7, 1.3),
          alpha: L.alpha,
          tw: rand(0, Math.PI * 2),
          twSpeed: rand(1, 4),
          // Funkel-Tiefe pro Stern: manche fast konstant, manche stark
          // pulsierend — organische Varianz statt einheitlichem Wackeln
          twAmp: rand(0.4, 0.8),
          color: pick(['#ffffff', '#cfe8ff', '#ffe9c9', '#bfe3ff']),
        });
      }
    }
    // Nebel-Blobs — die Farbe trägt nur noch einen Index (0..3) in
    // die Blob-Palette der jeweiligen Dimension; der Sprite wird beim
    // Zeichnen über den Cache aufgelöst (Dimensions-Wechsel = andere
    // Farben, gleiche Formen). Jeder Blob atmet langsam (±10 % Deckkraft)
    for (let i = 0; i < 5; i++) {
      this.blobs.push({
        x: rand(0, this.W),
        y: rand(-this.H, this.H),
        r: rand(90, 190),
        speed: rand(8, 20),
        ci: randInt(0, 3),
        alpha: rand(0.25, 0.5),
        breathSpeed: rand(0.25, 0.55),
        breathPhase: rand(0, Math.PI * 2),
      });
    }
    this._initDust();
    // Signatur-Motiv der Start-Dimension
    this.sig = this._sigMake(DIMENSIONS[0].sig);
  }

  // Planeten-Flyby: prozeduraler Planet, einmalig bei der Zündung in
  // einen Offscreen-Canvas vorgerendert — Bänder, Turbulenzstreifen,
  // Kugelschattung (Licht von oben), Atmo-Rand und optional Ring
  // (~1/3 der Fälle). Die Querung selbst ist reine Translation, pro
  // Frame nur ein drawImage. Bewusst gedämpft: entsättigte Paletten und
  // globale Alpha unter 0,7 — der Planet ist Ferne, kein Spielpartner.
  _spawnPlanet() {
    const R = rand(34, 80);
    const P = pick([
      { base: ['#5b7a9e', '#42607f', '#6d88a8', '#37516e'], hi: '#8fa9c4', glow: '150,190,235' },  // Eis
      { base: ['#8a6a52', '#6e5140', '#9c7c60', '#5a4234'], hi: '#b39377', glow: '235,190,150' },  // Rost
      { base: ['#4e7d7a', '#3a6262', '#5f8f88', '#2e4f52'], hi: '#7fa8a2', glow: '150,225,215' },  // Teal
      { base: ['#6b5f8a', '#544a70', '#7d72a0', '#43395c'], hi: '#9c90bd', glow: '190,170,235' },  // Violett-Grau
    ]);
    const hasRing = chance(0.33);
    const ringRot = rand(-0.45, 0.45);
    const ringRx = R * rand(1.55, 1.95);
    const ringRy = ringRx * rand(0.2, 0.32);
    // Canvasgröße: Scheibe + Atmo-Glow, bei Ring bis zur Ring-Außenkante
    const pad = Math.ceil(R * 0.22) + 4;
    const half = Math.ceil(Math.max(R + pad, hasRing ? ringRx + 3 : 0)) + 2;
    const S = half * 2;
    const cx = half, cy = half;
    const c = document.createElement('canvas');
    c.width = S; c.height = S;
    const g = c.getContext('2d');

    // Ring-Hälften: die obere (hintere) Hälfte unter die Scheibe, die
    // untere (vordere) darüber — wirkt wie eine echte Umkreisung
    const ringHalf = (back) => {
      g.save();
      g.translate(cx, cy);
      g.rotate(ringRot);
      for (let i = 0; i < 3; i++) {
        const k = 1 - i * 0.16;
        g.beginPath();
        g.ellipse(0, 0, ringRx * k, ringRy * k, 0,
          back ? Math.PI : 0, back ? Math.PI * 2 : Math.PI);
        g.strokeStyle = P.hi;
        g.globalAlpha = (back ? 0.22 : 0.34) * (1 - i * 0.28);
        g.lineWidth = 2.4 - i * 0.7;
        g.stroke();
      }
      g.restore();
    };
    if (hasRing) ringHalf(true);

    // Scheibe: Grundverlauf + Bänder + Turbulenz, alles im Kreis geclippt
    g.save();
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.clip();
    const base = g.createLinearGradient(0, cy - R, 0, cy + R);
    base.addColorStop(0, P.base[2]);
    base.addColorStop(0.5, P.base[0]);
    base.addColorStop(1, P.base[3]);
    g.fillStyle = base;
    g.fillRect(cx - R, cy - R, R * 2, R * 2);
    const nB = randInt(5, 9);
    let by = cy - R;
    for (let i = 0; i < nB; i++) {
      const bh = (R * 2 / nB) * rand(0.7, 1.3);
      g.globalAlpha = rand(0.12, 0.3);
      g.fillStyle = i % 2 ? P.base[1] : P.base[2];
      g.fillRect(cx - R, by, R * 2, bh);
      by += bh;
      if (by >= cy + R) break;
    }
    // Turbulenz: wenige lange, flache Streifen in der hohen Farbe
    g.globalAlpha = 0.1;
    g.fillStyle = P.hi;
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.ellipse(cx + rand(-R * 0.3, R * 0.3), cy + rand(-R * 0.8, R * 0.8),
        R * rand(0.5, 0.95), R * rand(0.04, 0.1), 0, 0, Math.PI * 2);
      g.fill();
    }
    // Kugelschattung: heller Schein auf der Lichtseite (oben), dunkler
    // Verlauf zur gegenüberliegenden Seite, dazu Randabdunklung —
    // das ergibt zusammen die runde Anmutung
    g.globalAlpha = 1;
    const lit = g.createRadialGradient(
      cx + R * 0.5, cy - R * 0.55, 0, cx + R * 0.5, cy - R * 0.55, R * 1.5);
    lit.addColorStop(0, 'rgba(255,255,255,0.16)');
    lit.addColorStop(0.5, 'rgba(255,255,255,0.02)');
    lit.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lit;
    g.fillRect(cx - R, cy - R, R * 2, R * 2);
    const night = g.createRadialGradient(
      cx - R * 0.7, cy + R * 0.75, 0, cx - R * 0.7, cy + R * 0.75, R * 1.7);
    night.addColorStop(0, 'rgba(3,5,14,0.5)');
    night.addColorStop(0.6, 'rgba(3,5,14,0.12)');
    night.addColorStop(1, 'rgba(3,5,14,0)');
    g.fillStyle = night;
    g.fillRect(cx - R, cy - R, R * 2, R * 2);
    const limb = g.createRadialGradient(cx, cy, R * 0.8, cx, cy, R);
    limb.addColorStop(0, 'rgba(0,0,0,0)');
    limb.addColorStop(1, 'rgba(0,0,0,0.28)');
    g.fillStyle = limb;
    g.fillRect(cx - R, cy - R, R * 2, R * 2);
    g.restore();

    // Atmo-Rand: dünner Glumsaum direkt an der Scheibenkante
    const atmo = g.createRadialGradient(cx, cy, R * 0.96, cx, cy, R + pad);
    atmo.addColorStop(0, 'rgba(' + P.glow + ',0)');
    atmo.addColorStop(0.45, 'rgba(' + P.glow + ',0.28)');
    atmo.addColorStop(1, 'rgba(' + P.glow + ',0)');
    g.fillStyle = atmo;
    g.fillRect(0, 0, S, S);

    if (hasRing) ringHalf(false);

    // Start oberhalb der oberen Kante und zieht in Scrollrichtung
    // abwärts vorbei (wie Sterne und Nebel): x zufällig, Querung in
    // 22–32 s. Der Mitlauf mit der Welt wirkt wie ein echter Vorbeiflug
    // am Planeten statt als Deko-Aufkleber am Himmel
    const dur = rand(22, 32);
    this.planet = {
      sprite: c, half: half, ring: hasRing,
      x: rand(half * 0.4, this.W - half * 0.4),
      y: -half,
      vy: (this.H + half * 2) / dur,
      alpha: rand(0.42, 0.65),
    };
  }

  // Enterprise-Flyby: prozedural gezeichneter Sternzerstörer — keine
  // Vorrenderung, der ~18-s-Durchzug wird pro Frame live gezeichnet
  // (Blinklichter, Fenster und Warp-Spuren pulsieren dabei mit). Variante
  // im Wechsel (TOS → Galaxy → Sovereign → SNW). Klein, blass und langsam —
  // wirkt wie ein ferner Besuch in der Weite, kein Spielpartner.
  _spawnShip() {
    const dir = chance(0.5) ? 1 : -1;
    const dur = 18;          // s Querung (langsam = weit weg)
    const margin = 130;      // Start-/Endoffset außerhalb des Bildes
    const x0 = dir > 0 ? -margin : this.W + margin;
    const x1 = dir > 0 ? this.W + margin : -margin;
    this.ship = {
      variant: ENT_SHIPS[this.shipIdx % ENT_SHIPS.length],
      x: x0, x0: x0, x1: x1,
      y: rand(this.H * 0.12, this.H * 0.42),
      vx: (x1 - x0) / dur,
      alpha: rand(0.42, 0.56),   // blasser als der Planet → wirkt weiter weg
      scale: rand(0.15, 0.21),   // ~45–63 px breit → klein wie in der Ferne
      t: 0,
    };
    this.shipIdx++;
  }

  // Enterprise-Flyby zeichnen: Ein-/Ausblenden am Bildrand (fade über den
  // Fortschritt k), sanftes Auf und Ab, pulsierende Warp-Spuren. Bei
  // Recht-Links-Durchzug gespiegelt (negatives scale), damit der Bug
  // weist zeigt. Folgt dem Nachthimmel-Kanal (skyFade).
  _drawShip(ctx, skyFade) {
    const sh = this.ship;
    const k = clamp((sh.x - sh.x0) / (sh.x1 - sh.x0), 0, 1);
    const fade = Math.min(1, k * 6) * Math.min(1, (1 - k) * 6);
    const pulse = 0.9 + 0.3 * Math.sin(sh.t * 5);
    const y = sh.y + Math.sin(sh.t * 0.7) * 3;   // kaum wiegender Sinkflug — passt zur Ferne
    ctx.save();
    ctx.globalAlpha = sh.alpha * fade * skyFade;
    ctx.translate(sh.x, y);
    ctx.scale(sh.vx > 0 ? sh.scale : -sh.scale, sh.scale);
    ctx.translate(-150, -60);
    sh.variant.draw(ctx, sh.variant.pal, pulse);
    ctx.restore();
  }

  // Staub-Sterne: ~150 winzige 1-px-Sterne, einmalig in einen Offscreen-
  // Canvas vorgerendert — gefüllte Lücke zwischen den drei echten
  // Sternebenen. Gescrollt wird nur über einen Offset (zwei drawImage-
  // Aufrufe für nahtloses Wrapping), nicht sternweise. Langsame
  // Geschwindigkeit => wirkt als fernste Schicht.
  _initDust() {
    const c = document.createElement('canvas');
    c.width = this.W;
    c.height = this.H;
    const g = c.getContext('2d');
    for (let i = 0; i < 150; i++) {
      g.globalAlpha = rand(0.15, 0.5);
      g.fillStyle = pick(['#ffffff', '#cfe8ff', '#ffe9c9', '#bfe3ff']);
      const s = chance(0.85) ? 1 : 2;   // meist 1 px, einzelne 2 px
      g.fillRect((Math.random() * this.W) | 0, (Math.random() * this.H) | 0, s, s);
    }
    this.dust = c;
  }

  // Vignette: einmalig vorgerenderter radialer Verlauf — in der Mitte
  // klar (wo die Action ist), zu Rändern und Ecken dunkler. Wird
  // als ALLERLETZTES über den ganzen Himmel gezeichnet: gibt der
  // Szene den "fertigen" Look und macht das HUD lesbarer. Drei
  // Farb-Stopps als Parameter: schwarze Fassung (normal) und rote
  // Fassung (Gefahren-Puls bei 1 Leben) teilen sich die Geometrie.
  _makeVignette(cInner, cMid, cOuter) {
    const c = document.createElement('canvas');
    c.width = this.W;
    c.height = this.H;
    const g = c.getContext('2d');
    const cx = this.W / 2, cy = this.H / 2;
    const r0 = this.H * 0.28;
    const r1 = Math.hypot(cx, cy) * 1.02;   // Verlauf reicht in die Ecken
    const grad = g.createRadialGradient(cx, cy, r0, cx, cy, r1);
    grad.addColorStop(0, cInner);
    grad.addColorStop(0.55, cMid);
    grad.addColorStop(1, cOuter);
    g.fillStyle = grad;
    g.fillRect(0, 0, this.W, this.H);
    return c;
  }

  // Boss-Nebel laden und als Kachel vorrendern (Cover-Zuschnitt, zentriert,
  // auf Canvasgröße). Scheitert das Laden, bleibt der prozedurale Himmel —
  // das Spiel läuft ohne Bild genauso weiter (stiller Fallback).
  _loadBossSky() {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = this.W;
      c.height = this.H;
      const g = c.getContext('2d');
      const scale = Math.max(this.W / img.naturalWidth, this.H / img.naturalHeight);
      const sw = this.W / scale;   // sichtbarer Bildbereich im Original
      const sh = this.H / scale;
      g.drawImage(img,
        (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh,
        0, 0, this.W, this.H);
      this.bossSky.tile = c;
    };
    img.onerror = () => { /* kein Bild -> prozeduraler Himmel bleibt */ };
    img.src = 'assets/boss-nebula.webp';
  }

  // Boss-Himmel an/aus: nur das Ziel setzen — update() lässt p dann linear
  // laufen (Einblendung ~4,5 s mit Dip-to-Black, Ausblendung ~3,2 s).
  // Jede Ziel-Flanke zündet den Star-Warp: beim Erscheinen des Bosses
  // (0 -> 1) und beim Rückweg nach dem Bosssieg (1 -> 0) spannen sich
  // die Sterne für ~2 s zu kurzen Linien (nähere Sterne stärker),
  // werden leicht heller — und schnappen danach zurück.
  setBossSky(on) {
    const was = this.bossSky.target;
    const now = on ? 1 : 0;
    this.bossSky.target = now;
    if (now !== was) this.warpT = WARP_TOTAL;
  }

  // Bosssieg (Einmal-Hook aus game.js): merkt sich, dass der Himmel in
  // die nächste Dimension wandern soll. Ausgeführt wird der Wechsel in
  // update(), sobald der Dip-to-Black fast schwarz ist — so bleibt der
  // Palette-Crossfade verdeckt und wirkt wie eine echte Reise.
  bossDefeated() {
    this.dimPending = true;
  }

  // Blob-Sprite mit Cache: gleiche Farbe → immer derselbe
  // vorgerenderte Canvas (6 Dimensionen × 4 Farben bleiben winzig)
  _blobFor(color) {
    let s = this._spriteCache.get(color);
    if (!s) {
      s = this._makeBlob(color);
      this._spriteCache.set(color, s);
    }
    return s;
  }

  _makeBlob(color) {
    const c = document.createElement('canvas');
    const s = 128;
    c.width = s; c.height = s;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
    return c;
  }

  update(dt, speedMul, danger, wave) {
    this.speedMul = speedMul == null ? 1 : speedMul;
    this.t += dt;
    const mul = this.speedMul;

    // Gefahren-Vignette: game.js meldet "nur noch 1 Leben" als Ziel,
    // hier exponentiell geglättet (kein Harte-Kippen beim Treffer/Heilen)
    this.dangerTarget = danger ? 1 : 0;
    this.danger += (this.dangerTarget - this.danger) * Math.min(1, dt * 3);

    // Star-Warp-Hüllkurve (Zündung in setBossSky, beide Flanken):
    // 0 = aus, 1 = volle Stauchung. Einblenden (smoothstep), ~1,6 s
    // halten, ausblenden — das "Zurückschnappen" ist gewollt abrupt.
    if (this.warpT > 0) this.warpT = Math.max(0, this.warpT - dt);
    let warp = 0;
    if (this.warpT > 0) {
      const el = WARP_TOTAL - this.warpT;   // seit der Zündung vergangen
      if (el < WARP_ATK) {
        const u = el / WARP_ATK;
        warp = u * u * (3 - 2 * u);
      } else if (this.warpT > WARP_REL) {
        warp = 1;
      } else {
        warp = this.warpT / WARP_REL;
      }
    }
    this.warp = warp;

    // ── Dimensionen ────────────────────────────────────────────────
    // Run-Neustart (Wellen-Zähler fällt): harter Reset auf Dim 0
    if (wave != null && wave < this._lastWave) {
      this.dim = 0;
      this.dimPrev = 0;
      this.dimT = 1;
      this.dimPending = false;
      this.sig = this._sigMake(DIMENSIONS[0].sig);
      this.sigOld = null;
    }
    if (wave != null) this._lastWave = wave;
    // Boss besiegt → sobald der Himmel fast schwarz ist (p ≤ 0,45),
    // wird in die nächste Dimension überblendet — der Dip verdeckt
    // den Palette-Wechsel vollständig
    if (this.dimPending && this.bossSky.target === 0 && this.bossSky.p <= 0.45) {
      this.dimPending = false;
      this.dimPrev = this.dim;
      this.dim = (this.dim + 1) % DIMENSIONS.length;
      this.dimT = 0;
      this.sigOld = this.sig;
      this.sig = this._sigMake(DIMENSIONS[this.dim].sig);
    }
    if (this.dimT < 1) {
      this.dimT = Math.min(1, this.dimT + dt / DIM_XFADE);
      if (this.dimT >= 1) this.sigOld = null;   // alte Signatur ist ganz ausgeblendet
    }
    // Signatur-Motiv (aktiv + ausgeblendet) — gleiches dt*mul wie der Rest
    this._sigUpdate(this.sig, dt * mul, this.t);
    this._sigUpdate(this.sigOld, dt * mul, this.t);

    for (const s of this.stars) {
      // Während des Warps stürzen die Sterne etwas schneller nach
      // unten — verstärkt das Gefühl, dass der Raum selbst bebt
      s.y += (18 + 70 * s.z) * mul * dt * (1 + 1.6 * warp);
      s.tw += s.twSpeed * dt;
      if (s.y > this.H + 4) {
        s.y = -4;
        s.x = rand(0, this.W);
      }
    }
    for (const b of this.blobs) {
      b.y += b.speed * mul * dt;
      if (b.y - b.r > this.H) {
        b.y = -b.r;
        b.x = rand(0, this.W);
      }
    }
    this.gridOffset = (this.gridOffset + 60 * mul * dt) % 40;
    this.dustOff = (this.dustOff + 11 * mul * dt) % this.H;

    // Planeten-Flyby: über die Wellenzähler gezündet (4. Argument aus
    // game.js) — alle ~3–5 Wellen zieht einer in Scrollrichtung abwärts
    // am weitesten Hintergrund vorbei. Fällt die Welle (Run-Neustart),
    // wird der Zähler frisch gesetzt. Zündet der Timer sich während des
    // Boss-Himmels, wartet er, bis der Nachthimmel wieder da ist.
    // Läuft der Planet unten aus dem Bild, ist er weg.
    if (wave != null) {
      if (wave > this.planetWave) {
        this.planetWait -= wave - this.planetWave;
        this.planetWave = wave;
      } else if (wave < this.planetWave) {
        this.planetWave = wave;
        this.planetWait = randInt(3, 5);
      }
      if (!this.planet && this.planetWait <= 0 && this.bossSky.p < 0.02) {
        this._spawnPlanet();
        this.planetWait = randInt(3, 5);
      }
    }
    if (this.planet) {
      const pl = this.planet;
      pl.y += pl.vy * mul * dt;
      if (pl.y - pl.half > this.H) {
        this.planet = null;
      }
    }

    // Enterprise-Flyby: gleiche Wellenzähler-Logik wie der Planet (eigener
    // Zähler, damit beide Events unabhängig zünden), nur mit längerem
    // Intervall (~8–14 Wellen) — sie soll selten und fern wirken. Zündung
    // ebenfalls erst, wenn der Nachthimmel da ist (bossSky.p < 0,02).
    // Läuft das Schiff aus dem Bild, ist es weg.
    if (wave != null) {
      if (wave > this.shipWave) {
        this.shipWait -= wave - this.shipWave;
        this.shipWave = wave;
      } else if (wave < this.shipWave) {
        this.shipWave = wave;
        this.shipWait = randInt(8, 14);
      }
      if (!this.ship && this.shipWait <= 0 && this.bossSky.p < 0.02) {
        this._spawnShip();
        this.shipWait = randInt(8, 14);
      }
    }
    if (this.ship) {
      const sh = this.ship;
      sh.t += mul * dt;
      sh.x += sh.vx * mul * dt;
      if ((sh.vx > 0 && sh.x - 130 > this.W) ||
          (sh.vx < 0 && sh.x + 130 < 0)) {
        this.ship = null;
      }
    }

    // Sternschnuppen — laufen mit demselben mul wie der Rest (im
    // Menü und in der Pause gleiten sie langsamer, damit nichts ruckt)
    this._updateShooters(dt * mul);

    // Gelegentlicher Komet — eigener Timer (~40–80 s)
    this._updateComet(dt * mul);

    // Boss-Himmel — "Dip to Black": p läuft linear zum Ziel (Einblendung
    // ~4,5 s, Ausblendung ~3,2 s). Daraus zwei Sichtbarkeits-Kanäle mit
    // weichem Rand (smoothstep): skyVis senkt den Nachthimmel bis p=0,30
    // auf Schwarz, alpha hebt den Nebel erst ab p=0,38 wieder aus der
    // Dunkelheit — dazwischen liegt ein kurzer Moment vollkommener Stille.
    // Beim Zurückschwenken (Bosssieg) durchläuft derselbe Pfad die Phasen
    // in umgekehrter Reihenfolge. Ohne geladenes Bild bleibt der
    // prozedurale Himmel unangetastet (stiller Fallback). Der Nebel
    // driftet dabei langsam abwärts, die Sterne laufen schneller darüber.
    const sky = this.bossSky;
    if (sky.p !== sky.target) {
      const dur = sky.target > sky.p ? 4.5 : 3.2;   // s pro Richtung
      const step = dt / dur;
      sky.p = sky.target > sky.p
        ? Math.min(sky.target, sky.p + step)
        : Math.max(sky.target, sky.p - step);
    }
    const sp = clamp(sky.p / 0.30, 0, 1);
    const np = clamp((sky.p - 0.38) / 0.62, 0, 1);
    const hasTile = !!sky.tile;
    sky.skyVis = hasTile ? 1 - sp * sp * (3 - 2 * sp) : 1;
    sky.alpha = hasTile ? np * np * (3 - 2 * np) : 0;
    if (sky.alpha > 0) {
      sky.scroll = (sky.scroll + 14 * mul * dt) % (this.H * 2);
    }
  }

  draw(ctx) {
    const W = this.W, H = this.H;
    const skyFade = this.bossSky.skyVis;   // 1 = normal, 0 = vollkommene Dunkelheit

    // Basis ist reines Schwarz — im Dip-to-Black-Moment ist der Bildschirm
    // vollständig leer, danach steigt der Nebel langsam daraus hervor
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);

    // Farbverlauf-Hintergrund (blendet mit dem Nachthimmel-Kanal ein/aus)
    if (skyFade > 0.004) {
      ctx.save();
      ctx.globalAlpha = skyFade;
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      // Dimensions-Palette: im Crossfade zwischen alt und neu interpoliert
      const gA = DIMENSIONS[this.dimPrev].grad;
      const gB = DIMENSIONS[this.dim].grad;
      grad.addColorStop(0, lerpHex(gA[0], gB[0], this.dimT));
      grad.addColorStop(0.5, lerpHex(gA[1], gB[1], this.dimT));
      grad.addColorStop(1, lerpHex(gA[2], gB[2], this.dimT));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // Planeten-Flyby: fernster Körper des Himmels — zieht in
    // Scrollrichtung abwärts HINTER Nebel-Blobs, Grid und Sternen
    // vorbei. Folgt dem Nachthimmel-Kanal: im Dip-to-Black erloschen,
    // über dem Boss-Nebel unsichtbar
    if (this.planet && skyFade > 0.01) {
      const pl = this.planet;
      ctx.save();
      ctx.globalAlpha = pl.alpha * skyFade;
      ctx.drawImage(pl.sprite, pl.x - pl.half, pl.y - pl.half);
      ctx.restore();
    }

    // Enterprise-Flyby: gleiche Ebene wie der Planet (hinter Nebel, Grid,
    // Sternen); die Ein-/Ausblendung am Rand und die Dimmung stecken in
    // _drawShip (dort auch skyFade-Multiplikation)
    if (this.ship && skyFade > 0.01) {
      this._drawShip(ctx, skyFade);
    }

    // Nebel-Blobs (verschwinden mit dem Nachthimmel-Kanal ins Schwarze):
    // Farbe aus der Dimensions-Palette (Cache); beim Dimensions-Wechsel
    // werden alt und neu überblendet. Jede Blob atmet langsam (±10 %)
    if (skyFade > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const bA = DIMENSIONS[this.dimPrev].blob;
      const bB = DIMENSIONS[this.dim].blob;
      const k = this.dimT;
      for (const b of this.blobs) {
        const breath = 1 + 0.10 * Math.sin(this.t * b.breathSpeed + b.breathPhase);
        const base = b.alpha * breath * skyFade;
        if (k < 1) {
          ctx.globalAlpha = base * (1 - k);
          ctx.drawImage(this._blobFor(bA[b.ci]), b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
        }
        if (k > 0) {
          ctx.globalAlpha = base * k;
          ctx.drawImage(this._blobFor(bB[b.ci]), b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
        }
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    // dezentes Grid (scrollt abwärts) — über dem Foto zu unruhig,
    // daher verschwindet es mit dem Nachthimmel ins Schwarze
    if (skyFade > 0.01) {
      ctx.save();
      ctx.globalAlpha = 0.05 * skyFade;
      ctx.strokeStyle = lerpHex(DIMENSIONS[this.dimPrev].grid,
        DIMENSIONS[this.dim].grid, this.dimT);
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let y = this.gridOffset - 40; y < H; y += 40) {
        ctx.moveTo(0, y); ctx.lineTo(W, y);
      }
      for (let x = 0; x <= W; x += 40) {
        ctx.moveTo(x, 0); ctx.lineTo(x, H);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Signatur-Motiv der Dimension (Glut, Plankton, Aurora, ...): folgt
    // dem Nachthimmel-Kanal; beim Dimensions-Wechsel blenden alt und
    // neu gegeneinander über
    if (skyFade > 0.01) {
      const k = this.dimT;
      if (this.sigOld) this._sigDraw(ctx, this.sigOld, (1 - k) * skyFade, this.t);
      this._sigDraw(ctx, this.sig, k * skyFade, this.t);
    }

    // Boss-Nebel (Cross-Fade) — liegt UNTER den eigenen Sternen, damit
    // deren Parallaxe den Speed-Gefühl auch im Boss-Kampf erhält
    this._drawBossSky(ctx);

    // Sterne: sichtbar, solange irgendeiner der beiden Himmel sichtbar ist
    // — im schwarzen Moment sind auch sie erloschen
    const starVis = Math.max(skyFade, this.bossSky.alpha);

    // Staub-Sterne: vorgerenderter Canvas, zwei Male gezeichnet für
    // nahtloses Wrapping; folgt derselbe Sichtbarkeits-Kanal wie die
    // echten Sterne (im schwarzen Moment erloschen, über dem Nebel
    // als feines Korn)
    if (this.dust && starVis > 0.01) {
      ctx.globalAlpha = 0.65 * starVis;
      ctx.drawImage(this.dust, 0, this.dustOff);
      ctx.drawImage(this.dust, 0, this.dustOff - H);
      ctx.globalAlpha = 1;
    }

    // Echte Sterne: im Warp (this.warp) spannen sie sich zu kurzen
    // Linien — nähere Sterne (z=1) länger als fernere — und werden
    // leicht heller; warp=0 ergibt exakt das bisherige Verhalten
    const warp = this.warp;
    for (const s of this.stars) {
      // Funkeln pro Stern: s.twAmp bestimmt die Tiefe (0,4 = sanft,
      // 0,8 = deutlich), Mittelwert liegt nah am alten festen Wert
      const tw = 1 - s.twAmp * (0.5 + 0.5 * Math.sin(s.tw));
      ctx.globalAlpha = clamp(s.alpha * tw * starVis * (1 + 0.5 * warp), 0, 1);
      ctx.fillStyle = s.color;
      const len = s.size + warp * (10 + 55 * s.z);
      ctx.fillRect(s.x - s.size / 2, s.y - len / 2, s.size, len);
    }
    ctx.globalAlpha = 1;

    // Sternschnuppen über beiden Himmeln (auch im schwarzen Moment —
    // Lichtspuren in der Stille sind dort ausdrücklich gewollt)
    this._drawShooters(ctx);

    // Komet: würdevoll langsam — folgt wie der Rest des Himmels
    // dem Sichtbarkeits-Kanal (im Dip-to-Black erloschen)
    this._drawComet(ctx);

    // Vignette als ALLERLETZTES: dunkle Ränder, klare Mitte
    // (vorgerendert, ein einziger drawImage-Aufruf)
    ctx.drawImage(this.vignette, 0, 0);

    // Gefahren-Puls darüber: bei 1 Leben pulsiert ein roter Schein von
    // den Rändern herein (~0,8 Hz). Gedämpft im schwarzen Moment
    // (starVis), sichtbar über dem Boss-Nebel — Lebensgefahr gilt
    // unabhängig vom Himmel
    if (this.danger > 0.01) {
      const pulse = 0.55 + 0.45 * Math.sin(this.t * 5.2);
      ctx.globalAlpha = clamp(this.danger * pulse * starVis, 0, 1);
      ctx.drawImage(this.vignetteDanger, 0, 0);
      ctx.globalAlpha = 1;
    }
  }

  // Boss-Nebel zeichnen: endlos scrollender Streifen aus der vorgerenderten
  // Kachel — abwechselnd normal und vertikal gespiegelt, dadurch ist der
  // Übergang nahtlos. Zum Schluss ein leichter Dunkelschveil (skaliert mit
  // der Blendung), damit Kugeln, Schiff und HUD gut lesbar bleiben.
  _drawBossSky(ctx) {
    const sky = this.bossSky;
    if (!sky.tile || sky.alpha <= 0.004) return;
    const W = this.W, H = this.H;
    const period = 2 * H;
    const off = ((sky.scroll % period) + period) % period;   // 0 .. 2H

    ctx.save();
    ctx.globalAlpha = sky.alpha;
    // Tile j deckt Musterbereich [j*H, (j+1)*H) ab; Bildschirm y zeigt
    // Musterkoordinate y - off -> sichtbare Kacheln sind j0 .. j1
    const j0 = Math.floor(-off / H);
    const j1 = Math.ceil((H - off) / H) - 1;
    for (let j = j0; j <= j1; j++) {
      const yTop = j * H + off;
      if ((((j % 2) + 2) % 2) === 0) {
        ctx.drawImage(sky.tile, 0, yTop, W, H);
      } else {
        ctx.save();
        ctx.translate(0, yTop + H);
        ctx.scale(1, -1);
        ctx.drawImage(sky.tile, 0, 0, W, H);
        ctx.restore();
      }
    }
    // Dunkelschveil für Lesbarkeit
    ctx.globalAlpha = sky.alpha * 0.3;
    ctx.fillStyle = '#0b0716';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // Sternschnuppen: gelegentliche Lichtspuren mit ausklangendem Schweif.
  // Im Boss-Warnung-Fenster (Dip-to-Black läuft, Nebel noch nicht ganz
  // hervorgetreten — p < ~0,45 entspricht den ersten ~2 s der 4,5-s-
  // Einblendung) kommen sie deutlich häufiger und heizen den Übergang
  // auf. Spawn-Timer und Bewegung bekommen dasselbe dt*mul wie der Rest.
  _updateShooters(dt) {
    this.shootT -= dt;
    if (this.shootT <= 0) {
      this._spawnShooter();
      const sky = this.bossSky;
      const warn = sky.target > 0 && sky.p < 0.45;
      this.shootT = warn ? rand(0.9, 2.4) : rand(4, 9);
    }
    const arr = this.shooters;
    for (let i = arr.length - 1; i >= 0; i--) {
      const sh = arr[i];
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.life += dt;
      if (sh.life >= sh.maxLife || sh.y > this.H + 60 ||
          sh.x < -80 || sh.x > this.W + 80) {
        arr.splice(i, 1);
      }
    }
  }

  _spawnShooter() {
    const speed = rand(420, 760);            // px/s
    const dir = chance(0.5) ? 1 : -1;        // horizontale Richtung
    const tilt = rand(0.3, 0.9);             // Neigung zur Vertikalen (rad)
    this.shooters.push({
      x: dir > 0 ? rand(-30, this.W * 0.7) : rand(this.W * 0.3, this.W + 30),
      y: rand(-40, this.H * 0.3),
      vx: dir * Math.sin(tilt) * speed,
      vy: Math.cos(tilt) * speed,
      len: speed * rand(0.13, 0.22),         // Schweif-Länge in px
      life: 0,
      maxLife: rand(0.8, 1.3),               // danach blendet sie aus
    });
  }

  // Sternschnuppen additiv zeichnen: helle Spitze mit Farbverlauf-
  // Schweif in Richtung gegen die Flugachse. Die Alpha-Hüllkurve
  // blendet schnell ein, hält und klingt zum Lebensende aus.
  _drawShooters(ctx) {
    if (!this.shooters.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const sh of this.shooters) {
      const a = clamp(sh.life * 8, 0, 1) * clamp((sh.maxLife - sh.life) * 3, 0, 1);
      if (a <= 0.01) continue;
      const inv = 1 / Math.hypot(sh.vx, sh.vy);
      const tx = sh.x - sh.vx * inv * sh.len;
      const ty = sh.y - sh.vy * inv * sh.len;
      const grad = ctx.createLinearGradient(sh.x, sh.y, tx, ty);
      grad.addColorStop(0, 'rgba(255,255,255,' + a.toFixed(3) + ')');
      grad.addColorStop(0.3, 'rgba(180,220,255,' + (a * 0.5).toFixed(3) + ')');
      grad.addColorStop(1, 'rgba(180,220,255,0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(sh.x, sh.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')';
      ctx.fillRect(sh.x - 1, sh.y - 1, 2, 2);   // helle Spitze
    }
    ctx.restore();
  }

  // ── Signatur-Motive der Dimensionen ─────────────────────────────────
  // Jede Dimension bekommt ein eigenes, leises Extra — Glut, Plankton,
  // Nebel-Schlieren, Aurora-Bänder oder Void-Wolken. Startet mit der
  // Dimension selbst; beim Crossfade läuft das alte Motiv parallel aus.
  // Alle Effekte sind partikel-leicht (≤ 30 Teile) und bleiben in der
  // Deckkraft weit unter der gameplay-Ebene.
  _sigMake(type) {
    if (!type) return null;                      // Nachthimmel: nichts Extra
    const s = { type: type, parts: [] };
    const n = { embers: 26, plankton: 30, wisps: 5, 'void': 6 }[type] || 0;
    for (let i = 0; i < n; i++) s.parts.push(this._sigPart(type));
    return s;                                    // 'aurora': wird prozedural gezeichnet
  }

  _sigPart(type) {
    if (type === 'embers') {
      return {
        x: rand(0, this.W), y: rand(this.H * 0.1, this.H + 30),
        vx: rand(-6, 6), vy: -rand(14, 34),
        r: rand(0.8, 2.2), ph: rand(0, Math.PI * 2),
        a: rand(0.25, 0.55), warm: chance(0.5),
      };
    }
    if (type === 'plankton') {
      return {
        x: rand(0, this.W), y: rand(0, this.H),
        vx: rand(-9, 9), vy: rand(-5, 5),
        r: rand(0.7, 1.9), ph: rand(0, Math.PI * 2),
        sp: rand(0.6, 1.6), a: rand(0.18, 0.45),
      };
    }
    if (type === 'wisps') {
      const ang = rand(0.55, 0.95);              // diagonale Schlieren
      return {
        x: rand(-60, this.W + 60), y: rand(-40, this.H),
        ang: ang, len: rand(70, 160), w: rand(9, 22),
        vx: Math.cos(ang) * rand(5, 11),
        vy: Math.sin(ang) * rand(5, 11),
        a: rand(0.05, 0.10), ph: rand(0, Math.PI * 2),
      };
    }
    // 'void' — fast schwarze Wolken, die durch das tiefe Indigo gleiten
    return {
      x: rand(0, this.W), y: rand(0, this.H),
      r: rand(55, 115), vx: rand(-4, 4), vy: rand(-3, 3),
      a: rand(0.12, 0.22), ph: rand(0, Math.PI * 2),
    };
  }

  _sigUpdate(s, dt, t) {
    if (!s) return;
    const W = this.W, H = this.H;
    for (const p of s.parts) {
      if (s.type === 'embers') {
        // steigen mit Wackel-Schwebung auf; oben raus → unten neu
        p.x += (p.vx + Math.sin(t * 1.3 + p.ph) * 6) * dt;
        p.y += p.vy * dt;
        if (p.y < -12) { p.y = H + rand(4, 30); p.x = rand(0, W); }
        if (p.x < -12) p.x = W + 12;
        else if (p.x > W + 12) p.x = -12;
      } else if (s.type === 'plankton') {
        // ruhiges Driften mit Funkeln; Wrap an allen Rändern
        p.x += (p.vx + Math.sin(t * p.sp + p.ph) * 4) * dt;
        p.y += (p.vy + Math.cos(t * p.sp * 0.8 + p.ph) * 3) * dt;
        if (p.x < -12) p.x = W + 12;
        else if (p.x > W + 12) p.x = -12;
        if (p.y < -12) p.y = H + 12;
        else if (p.y > H + 12) p.y = -12;
      } else if (s.type === 'wisps') {
        // gleiten entlang ihrer eigenen Achse; ganz raus → neu positionieren
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.x - p.len > W + 50 || p.y - p.len > H + 50) {
          p.x = rand(-60, W * 0.5);
          p.y = rand(-40, H * 0.7);
        }
      } else {
        // void: sehr langsame Drift, Wrap an allen Rändern
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.x - p.r > W + 30) p.x = -p.r - 20;
        else if (p.x + p.r < -30) p.x = W + p.r + 20;
        if (p.y - p.r > H + 30) p.y = -p.r - 20;
        else if (p.y + p.r < -30) p.y = H + p.r + 20;
      }
    }
  }

  _sigDraw(ctx, s, alpha, t) {
    if (!s || alpha <= 0.01) return;
    if (s.type === 'aurora') { this._drawAurora(ctx, alpha, t); return; }
    ctx.save();
    if (s.type === 'embers' || s.type === 'plankton') {
      ctx.globalCompositeOperation = 'lighter';
      for (const p of s.parts) {
        const tw = 0.55 + 0.45 * Math.sin(
          t * (s.type === 'embers' ? 2.1 : p.sp * 1.8) + p.ph);
        const a = p.a * alpha * tw;
        if (a <= 0.004) continue;
        ctx.fillStyle = s.type === 'embers'
          ? (p.warm ? 'rgba(255,170,80,' : 'rgba(255,120,50,') + a.toFixed(3) + ')'
          : 'rgba(120,255,200,' + a.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (s.type === 'wisps') {
      // weiche Nebel-Schlieren: Gradient entlang der Achse, an beiden
      // Enden transparent — additive, sehr deckend
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (const p of s.parts) {
        const dx = Math.cos(p.ang) * p.len;
        const dy = Math.sin(p.ang) * p.len;
        const x0 = p.x - dx / 2, y0 = p.y - dy / 2;
        const x1 = p.x + dx / 2, y1 = p.y + dy / 2;
        const a = p.a * alpha * (0.7 + 0.3 * Math.sin(t * 0.5 + p.ph));
        const gr = ctx.createLinearGradient(x0, y0, x1, y1);
        gr.addColorStop(0, 'rgba(160,90,230,0)');
        gr.addColorStop(0.5, 'rgba(175,105,240,' + a.toFixed(3) + ')');
        gr.addColorStop(1, 'rgba(160,90,230,0)');
        ctx.strokeStyle = gr;
        ctx.lineWidth = p.w;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
    } else {
      // void: dunkle Radial-Wolken, die langsam atmen
      for (const p of s.parts) {
        const br = 0.8 + 0.2 * Math.sin(t * 0.35 + p.ph);
        const a = p.a * alpha * br;
        const gr = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
        gr.addColorStop(0, 'rgba(3,4,11,' + a.toFixed(3) + ')');
        gr.addColorStop(1, 'rgba(3,4,11,0)');
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Gold-Aurora: 3 prozedurale Lichtbänder im oberen Drittel — zwei
  // überlagerte Sinuskurven formen ein gefülltes Band mit vertikalem
  // Verlauf. Additiv und sehr blass (Alpha ≤ 0,06): Kulisse, keine Show.
  _drawAurora(ctx, alpha, t) {
    const W = this.W;
    const cols = ['255,214,110', '140,255,190', '255,170,95'];
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let b = 0; b < 3; b++) {
      const baseY = 60 + b * 52;
      const amp = 13 + b * 6;
      const th = 20 + b * 8;                     // Banddicke
      const ph = t * (0.16 + b * 0.05) + b * 2.4;
      const a = alpha * (0.055 - b * 0.013);
      ctx.beginPath();
      for (let x = -8; x <= W + 8; x += 12) {
        const y = baseY + Math.sin(x * 0.012 + ph) * amp
          + Math.sin(x * 0.031 - ph * 1.7) * amp * 0.35;
        if (x === -8) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      for (let x = W + 8; x >= -8; x -= 12) {
        const y = baseY + th + Math.sin(x * 0.012 + ph + 0.5) * amp
          + Math.sin(x * 0.028 - ph * 1.4) * amp * 0.3;
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      const gr = ctx.createLinearGradient(0, baseY - amp, 0, baseY + th + amp);
      gr.addColorStop(0, 'rgba(' + cols[b] + ',0)');
      gr.addColorStop(0.5, 'rgba(' + cols[b] + ',' + a.toFixed(3) + ')');
      gr.addColorStop(1, 'rgba(' + cols[b] + ',0)');
      ctx.fillStyle = gr;
      ctx.fill();
    }
    ctx.restore();
  }

  // ── Komet ───────────────────────────────────────────────────────────
  // Selten (alle ~40–80 s), zieht langsam (~45–70 px/s) mit langem
  // Gradient-Schweif über den Himmel — würdevoller als die Stern-
  // schnuppen, deshalb dezent. Folgt dem Nachthimmel-Kanal
  // (im Dip-to-Black erloschen).
  _spawnComet() {
    const dir = chance(0.5) ? 1 : -1;
    this.comet = {
      x: dir > 0 ? rand(-80, this.W * 0.3) : rand(this.W * 0.7, this.W + 80),
      y: rand(-30, this.H * 0.3),
      vx: dir * rand(38, 60),
      vy: rand(20, 38),
      len: rand(90, 150),
      life: 0,
      maxLife: rand(12, 18),
    };
  }

  _updateComet(dt) {
    if (!this.comet) {
      this.cometT -= dt;
      if (this.cometT <= 0) {
        this._spawnComet();
        this.cometT = rand(40, 80);
      }
      return;
    }
    const c = this.comet;
    c.life += dt;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    if (c.life >= c.maxLife ||
        c.y - c.len > this.H + 60 ||
        c.x < -c.len - 80 || c.x > this.W + c.len + 80) {
      this.comet = null;
    }
  }

  _drawComet(ctx) {
    const c = this.comet;
    if (!c) return;
    const a = this.bossSky.skyVis *
      clamp(c.life * 1.5, 0, 1) * clamp((c.maxLife - c.life) * 1.2, 0, 1);
    if (a <= 0.01) return;
    const inv = 1 / Math.hypot(c.vx, c.vy);
    const tx = c.x - c.vx * inv * c.len;
    const ty = c.y - c.vy * inv * c.len;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    // Schweif: am Kopf hell, am Ende transparent — Gradient entlang der
    // Flugachse (gegen die Bewegungsrichtung)
    const gr = ctx.createLinearGradient(c.x, c.y, tx, ty);
    gr.addColorStop(0, 'rgba(235,245,255,' + (0.5 * a).toFixed(3) + ')');
    gr.addColorStop(0.35, 'rgba(170,205,255,' + (0.16 * a).toFixed(3) + ')');
    gr.addColorStop(1, 'rgba(150,190,255,0)');
    ctx.strokeStyle = gr;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    // Kopf: kleiner heller Kern mit weichem Glühen
    const hg = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, 7);
    hg.addColorStop(0, 'rgba(255,255,255,' + (0.75 * a).toFixed(3) + ')');
    hg.addColorStop(0.4, 'rgba(200,225,255,' + (0.22 * a).toFixed(3) + ')');
    hg.addColorStop(1, 'rgba(180,210,255,0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(c.x, c.y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}