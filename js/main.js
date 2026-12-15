'use strict';
/* ============================================================
   main.js — Bootstrap
   - prüft, dass alle Skripte geladen sind
   - skaliert die Stage aufs Viewport (Seitenverhältnis 480:800)
   - setzt Canvas-Backing-Store auf devicePixelRatio
   - erzeugt das Game-Objekt und startet
   ============================================================ */

(function () {
  function fail(msg) {
    const el = document.getElementById('stage') || document.body;
    const box = document.createElement('div');
    box.style.cssText =
      'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;' +
      'color:#ff8fa3;background:#0a0f1e;font:600 15px system-ui,sans-serif;text-align:center;padding:24px;';
    box.textContent = msg;
    el.appendChild(box);
  }

  // --- Sanity-Check: alle globalen Symbole vorhanden? ---
  // (Klassen/const sind KEINE window-Properties -> typeof-Check auf
  //  Bezeichner; typeof wirft nie, auch wenn etwas fehlt.)
  const missing = [];
  if (typeof CONFIG === 'undefined') missing.push('CONFIG');
  if (typeof SoundFX === 'undefined') missing.push('SoundFX');
  if (typeof Input === 'undefined') missing.push('Input');
  if (typeof ParticleSystem === 'undefined') missing.push('ParticleSystem');
  if (typeof Background === 'undefined') missing.push('Background');
  if (typeof Bullet === 'undefined') missing.push('Bullet');
  if (typeof Player === 'undefined') missing.push('Player');
  if (typeof Enemy === 'undefined') missing.push('Enemy');
  if (typeof Boss === 'undefined') missing.push('Boss');
  if (typeof Pickup === 'undefined') missing.push('Pickup');
  if (typeof WaveDirector === 'undefined') missing.push('WaveDirector');
  if (typeof UPGRADE_DEFS === 'undefined') missing.push('UPGRADE_DEFS');
  if (typeof UpgradeSystem === 'undefined') missing.push('UpgradeSystem');
  if (typeof UI === 'undefined') missing.push('UI');
  if (typeof Game === 'undefined') missing.push('Game');
  if (missing.length) {
    fail('Fehler: Diese Skripte konnten nicht geladen werden:\n' + missing.join(', ') +
         '\nBitte sicherstellen, dass der komplette js/-Ordner neben index.html liegt.');
    return;
  }

  const canvas = document.getElementById('game');
  const stage = document.getElementById('stage');
  if (!canvas || !stage) {
    fail('Fehler: Canvas oder Stage-Element fehlt in index.html.');
    return;
  }

  // --- Canvas scharf skalieren (DPR) ---
  const dpr = Math.min(window.devicePixelRatio || 1, CONFIG.MAX_DPR);
  canvas.width = Math.round(CONFIG.W * dpr);
  canvas.height = Math.round(CONFIG.H * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // --- Stage an Viewport anpassen (Briefbox um 480:800) ---
  function fitStage() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scale = Math.min(vw / CONFIG.W, vh / CONFIG.H);
    stage.style.width = Math.floor(CONFIG.W * scale) + 'px';
    stage.style.height = Math.floor(CONFIG.H * scale) + 'px';
  }
  window.addEventListener('resize', fitStage);
  window.addEventListener('orientationchange', fitStage);
  fitStage();

  // --- Kontextmenü auf langer Berührung unterbinden ---
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // --- Spiel starten ---
  try {
    window.game = new Game(canvas);
  } catch (e) {
    fail('Fehler beim Start des Spiels: ' + (e && e.message ? e.message : e));
    if (window.console) console.error(e);
  }
})();