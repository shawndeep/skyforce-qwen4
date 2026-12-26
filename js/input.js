'use strict';
/* ============================================================
   input.js — Tastatur + Pointer (Maus/Touch) + Gamepad
   Liefert normalisierte Achsen (-1..1) und Pointer-Ziele in
   logischen Canvas-Koordinaten. Einmal-Aktionen (Bombe, Laser,
   Schild, Pause, Mute, Bestätigen) laufen über Callbacks. Gamepads
   werden über die native Gamepad API abgefragt (Standard-Mapping).
   Das Game veröffentlicht pro Frame Tipp-Flächen (hudZones): ein kurzer
   Touch auf einen solchen Knopf (Seiten-HUD: Bombe/Laser/Schild) löst
   deren Callback aus — ein Drag darüber nicht. Solange ein Finger auf
   einem Knopf liegt, steht dessen Key in pressedHud (Press-Optik).
   2-Spieler-Modus: Achse 1 = P1 (WASD + Pad 0), Achse 2 = P2
   (Pfeile + Pad 1); splitArrows schaltet die Pfeile frei.
   ============================================================ */

// Doppeltipp → Bombe (nur Touch): zwei kurze Tipps direkt hintereinander
// auf den Screen. Die Schwellen sind so gewählt, dass ein zügiger Drag
// nicht versehentlich als Tipp zählt: Ein Kontakt zählt nur als Tipp, wenn
// er kurz war und der Finger sich kaum bewegt hat.
const TAP_MAX_MS = 300;    // max. Haltezeit pro Tipp
const TAP_MAX_MOVE = 20;   // max. Fingerbewegung pro Tipp (logische Canvas-px)
const DTAP_MAX_MS = 350;   // max. Abstand zwischen zwei Tipps
const DTAP_MAX_DIST = 80;  // max. Distanz zwischen zwei Tipps (logische Canvas-px)

// Tipp auf einen HUD-Knopf (Bombe/Laser/Schild): etwas großzügiger als der
// Doppeltipp, damit ein gezielter Daurentipp auch bei kurzem Druck noch
// zählt — ein Drag über die Knöpfe feuert nicht.
const HUD_TAP_MAX_MS = 400;    // max. Haltezeit
const HUD_TAP_MAX_MOVE = 24;   // max. Fingerbewegung (logische Canvas-px)

class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = Object.create(null);   // gedrückt gehaltene Codes
    this.axisX = 0;
    this.axisY = 0;
    this.axis2X = 0;                   // P2-Achsen (nur im 2-Spieler-Modus belegt)
    this.axis2Y = 0;
    this.focus = false;                // Shift = langsamer/präzise
    this.focus2 = false;               // Fokus für P2 (nur LT von Pad 2 — rechtes Shift ist jetzt P2-Laser)
    this.splitArrows = false;          // 2P: Pfeile gehören P2, WASD bleibt P1
    this.pointerActive = false;
    this.pointerType = 'mouse';
    this.pointerX = CONFIG.W / 2;
    this.pointerY = CONFIG.H * 0.75;

    // Callbacks (vom Game gesetzt)
    this.onInteract = null;  // erste beliebige Geste (Audio unlock)
    this.onBomb = null;      // P1: Leertaste / B von Pad 1
    this.onBomb2 = null;     // P2: Enter / B von Pad 2 (nur 2-Spieler-Modus)
    this.onLaser = null;     // P1: E / Y von Pad 1
    this.onShield = null;    // P1: F / X von Pad 1
    this.onLaser2 = null;    // P2: rechte Shift / Y von Pad 2
    this.onShield2 = null;   // P2: rechte Strg / X von Pad 2
    this.onPause = null;
    this.onMute = null;
    this.onConfirm = null;
    this.onMenuSide = null;  // ←/→: Jet wechseln (-1 / +1) — Game leitet nur im Hauptmenü weiter
    this.onMenuNav = null;   // ↑/↓: Auswahl verschieben (-1 hoch / +1 runter) — Game leitet pro Screen weiter
    this.onPadConnect = null; // Gamepad an-/abgesteckt (true = verbunden)
    this.isPlaying = null;    // Prädikat des Game: läuft ein Run? (Routing der B-Taste)

    this._interacted = false;
    this._tap = null;               // aktueller Tipp-Kandidat { id, t, x, y } — nur Touch
    this._lastTap = null;           // letzter gültiger Tipp { t, x, y } — für Doppeltipp-Erkennung
    this.hudZones = null;           // Tipp-Flächen der HUD-Knöpfe (vom Game pro Frame gesetzt)
    this._hudTouch = new Map();     // aktive HUD-Tipps je Pointer-id { t, x, y, cb, key } — nur Touch
    this.pressedHud = new Set();    // Keys der Knöpfe, auf denen gerade ein Finger liegt (Press-Optik)
    this._padPrev = [[], []];        // Pad-Buttons je Slot im letzten Frame (Kanten-Erkennung)
    this._navXLatched = [false, false]; // Left-Stick links/rechts hat bereits gefeuert
    this._navYLatched = [false, false]; // Left-Stick hoch/runter hat bereits gefeuert
    this._bind();
  }

  _bind() {
    const prevent = new Set([
      'Space', 'Enter', 'NumpadEnter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    ]);

    window.addEventListener('keydown', (e) => {
      // Text-Felder (Namensfeld im Game-Over) in Ruhe lassen: kein preventDefault,
      // keine Edge-Aktion, kein Tasten-Tracking — das Feld hat eigene
      // Tastatur-Logik (Enter = Namen speichern, Escape = Fokus weg)
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (prevent.has(e.code)) e.preventDefault();
      if (!this.keys[e.code]) {
        // Edge-Aktionen nur beim ersten Auslösen
        if (e.code === 'Space' && this.onBomb) this.onBomb();
        else if ((e.code === 'KeyP' || e.code === 'Escape') && this.onPause) this.onPause();
        else if (e.code === 'KeyM' && this.onMute) this.onMute();
        else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
          // Enter/NumpadEnter: im laufenden Run schießt P2 seine Bombe,
          // sonst bestätigt die Taste wie bisher (Menüs, Shop, Game Over)
          if (this.isPlaying && this.isPlaying() && this.onBomb2) this.onBomb2();
          else if (this.onConfirm) this.onConfirm();
        }
        // Laser/Schild früh starten: E/F (P1) bzw. rechte Shift/Strg (P2) —
        // das Game leitet die Kanten nur im laufenden Run weiter
        else if (e.code === 'KeyE' && this.onLaser) this.onLaser();
        else if (e.code === 'KeyF' && this.onShield) this.onShield();
        else if (e.code === 'ShiftRight' && this.onLaser2) this.onLaser2();
        else if (e.code === 'ControlRight' && this.onShield2) this.onShield2();
        else if ((e.code === 'ArrowLeft' || e.code === 'KeyA') && this.onMenuSide) this.onMenuSide(-1);
        else if ((e.code === 'ArrowRight' || e.code === 'KeyD') && this.onMenuSide) this.onMenuSide(1);
        else if ((e.code === 'ArrowUp' || e.code === 'KeyW') && this.onMenuNav) this.onMenuNav(-1);
        else if ((e.code === 'ArrowDown' || e.code === 'KeyS') && this.onMenuNav) this.onMenuNav(1);
      }
      this.keys[e.code] = true;
      this._fireInteract();
    }, { passive: false });

    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });

    window.addEventListener('blur', () => {
      this.keys = Object.create(null);
      this.pointerActive = false;
      this._hudTouch.clear();
      this.pressedHud.clear();
    });

    // Pointer: down auf Canvas, move/up global (Drag ausserhalb zählt)
    this.canvas.addEventListener('pointerdown', (e) => {
      this.pointerType = e.pointerType || 'mouse';
      this._setPointerFromEvent(e);
      // Touch auf einen HUD-Knopf (Bombe/Laser/Schild): der Kontakt wird
      // als HUD-Tipp geschluckt — das Schiff folgt dem Finger dort nicht,
      // es entsteht kein Doppeltipp-Kandidat und der Knopf sunkt ein
      const zone = e.pointerType === 'touch' ? this._hudZoneAt(this.pointerX, this.pointerY) : null;
      if (zone) {
        this._hudTouch.set(e.pointerId, { t: performance.now(), x: this.pointerX, y: this.pointerY, cb: zone.cb, key: zone.key });
        this.pressedHud.add(zone.key);
      } else {
        this.pointerActive = true;
        if (e.pointerType === 'touch') {
          // Tipp-Kandidat für Doppeltipp → Bombe (nur Touch; die Maus hat die Leertaste)
          this._tap = { id: e.pointerId, t: performance.now(), x: this.pointerX, y: this.pointerY };
        }
      }
      if (this.canvas.setPointerCapture) {
        try { this.canvas.setPointerCapture(e.pointerId); } catch (err) {}
      }
      this._fireInteract();
      e.preventDefault();
    }, { passive: false });

    window.addEventListener('pointermove', (e) => {
      if (!this.pointerActive) return;
      this._setPointerFromEvent(e);
    }, { passive: true });

    const endPointer = (e) => {
      // Loslassen eines HUD-Tipps: feuert nur, wenn der Kontakt kurz und
      // kaum bewegt war — ein Drag über den Knopf wird verworfen
      const hud = this._hudTouch.get(e.pointerId);
      if (hud) {
        this._hudTouch.delete(e.pointerId);
        this.pressedHud.delete(hud.key);
        const pos = this._canvasPos(e);
        const moved = pos ? Math.hypot(pos.x - hud.x, pos.y - hud.y) : Infinity;
        if (e.type === 'pointerup' && performance.now() - hud.t <= HUD_TAP_MAX_MS &&
            moved <= HUD_TAP_MAX_MOVE) {
          hud.cb();
        }
        return;
      }
      this.pointerActive = false;
      const tap = this._tap;
      if (!tap || tap.id !== e.pointerId) return;
      this._tap = null;
      // pointerup: Berührung konnte ein Tipp sein; pointercancel: die
      // Geste wurde unterbrochen (z. B. Systemgeste) — zählt nie als Tipp
      if (e.type === 'pointerup') this._checkDoubleTap(tap);
    };
    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);

    // Gamepad an-/abstecken: Das Game zeigt einen kurzen Hinweis am unteren
    // Rand. Beim Anstecken die Kanten-Merkliste leeren, damit ein frischer
    // Pad keine erfundenen "gedrückt"-Kanten von einem alten Pad erbt.
    window.addEventListener('gamepadconnected', () => {
      this._padPrev = [[], []];
      if (this.onPadConnect) this.onPadConnect(true);
    });
    window.addEventListener('gamepaddisconnected', () => {
      if (this.onPadConnect) this.onPadConnect(false);
    });
  }

  // Event-Ort in logischen Canvas-Koordinaten (0..W / 0..H); null, wenn das
  // Canvas gerade nicht messbar ist
  _canvasPos(e) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return {
      x: clamp((e.clientX - rect.left) / rect.width * CONFIG.W, 0, CONFIG.W),
      y: clamp((e.clientY - rect.top) / rect.height * CONFIG.H, 0, CONFIG.H),
    };
  }

  _setPointerFromEvent(e) {
    const pos = this._canvasPos(e);
    if (!pos) return;
    this.pointerX = pos.x;
    this.pointerY = pos.y;
  }

  // Der HUD-Knopf (Bombe/Laser/Schild), dessen Tipp-Fläche den Punkt
  // enthält; bei überlappenden Rändern gewinnt der Knopf mit dem
  // nächstgelegenen Mittelpunkt. null, wenn keine Fläche getroffen wurde
  // (oder keine gesetzt ist)
  _hudZoneAt(x, y) {
    const zones = this.hudZones;
    if (!zones) return null;
    let best = null, bestD = Infinity;
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      if (x < z.x || x > z.x + z.w || y < z.y || y > z.y + z.h) continue;
      const d = Math.abs(y - (z.y + z.h / 2));
      if (d < bestD) { bestD = d; best = z; }
    }
    return best;
  }

  // Wertet einen losgelassenen Touch als Tipp aus und erkennt den
  // Doppeltipp (→ Bombe). Ein Kontakt zählt nur als Tipp, wenn er kurz
  // war (<= TAP_MAX_MS) und sich der Finger kaum bewegt hat
  // (<= TAP_MAX_MOVE) — ein Drag feuert daher nie. Zwei solche Tipps
  // direkt hintereinander (<= DTAP_MAX_MS) und nah beieinander
  // (<= DTAP_MAX_DIST) lösen den Bomben-Callback aus. Nach dem
  // Auslösen wird der Speicher geleert, damit ein dritter Tipp nicht
  // sofort eine zweite Bombe zündet.
  _checkDoubleTap(tap) {
    const now = performance.now();
    const moved = Math.hypot(this.pointerX - tap.x, this.pointerY - tap.y);
    if (now - tap.t > TAP_MAX_MS || moved > TAP_MAX_MOVE) { this._lastTap = null; return; }
    const prev = this._lastTap;
    this._lastTap = { t: now, x: this.pointerX, y: this.pointerY };
    if (prev && this.onBomb && now - prev.t <= DTAP_MAX_MS &&
        Math.hypot(this.pointerX - prev.x, this.pointerY - prev.y) <= DTAP_MAX_DIST) {
      this._lastTap = null;
      this.onBomb();
    }
  }

  _fireInteract() {
    if (this._interacted) return;
    this._interacted = true;
    if (this.onInteract) this.onInteract();
  }

  isDown(code) { return !!this.keys[code]; }

  // Jede Frame aufrufen: Achsen + Fokus aus Tasten und Gamepad ableiten
  update() {
    // Tasten: WASD gehört immer P1. Die Pfeiltasten steuern in 1P weiter
    // P1 (regressionssicher), im 2-Spieler-Modus fliegen sie P2.
    let x = 0, y = 0;
    if (this.isDown('KeyA')) x -= 1;
    if (this.isDown('KeyD')) x += 1;
    if (this.isDown('KeyW')) y -= 1;
    if (this.isDown('KeyS')) y += 1;
    let x2 = 0, y2 = 0;
    if (this.isDown('ArrowLeft')) { if (this.splitArrows) x2 -= 1; else x -= 1; }
    if (this.isDown('ArrowRight')) { if (this.splitArrows) x2 += 1; else x += 1; }
    if (this.isDown('ArrowUp')) { if (this.splitArrows) y2 -= 1; else y -= 1; }
    if (this.isDown('ArrowDown')) { if (this.splitArrows) y2 += 1; else y += 1; }
    // Diagonal normalisieren
    if (x !== 0 && y !== 0) { const inv = 1 / Math.SQRT2; x *= inv; y *= inv; }
    if (x2 !== 0 && y2 !== 0) { const inv = 1 / Math.SQRT2; x2 *= inv; y2 *= inv; }

    // Gamepads: 1. Pad → P1, 2. Pad → P2; Achsen zu den Tasten mergen.
    // Slot 1 wird auch außerhalb eines Runs abgefragt (Menü-Navigation,
    // saubere Kanten-Merkliste), seine Achsen nutzt nur P2.
    const pad1 = this._padAt(0);
    let lt1 = false;
    if (pad1) {
      const ax = this._pollGamepad(pad1, 0);
      x = clamp(x + ax.x, -1, 1);
      y = clamp(y + ax.y, -1, 1);
      lt1 = this._padLT(pad1);
    }
    const pad2 = this._padAt(1);
    let lt2 = false;
    if (pad2) {
      const ax2 = this._pollGamepad(pad2, 1);
      x2 = clamp(x2 + ax2.x, -1, 1);
      y2 = clamp(y2 + ax2.y, -1, 1);
      lt2 = this._padLT(pad2);
    }

    this.axisX = x;
    this.axisY = y;
    this.axis2X = x2;
    this.axis2Y = y2;
    // Fokus: linkes Shift / LT von Pad 1 ziehen P1 (1P und 2P); P2 hat in
    // 2P nur noch LT von Pad 2 — rechtes Shift ist jetzt P2-Laser (Edge oben)
    this.focus = this.isDown('ShiftLeft') || lt1;
    this.focus2 = this.splitArrows && lt2;
  }

  /* ---------- Gamepad (native Gamepad API, Standard-Mapping) ---------- */

  // Der i-te aktuell verbundene Pad (Slot 0 = 1. Pad, Slot 1 = 2. Pad);
  // null, wenn keiner (oder die API fehlt bzw. wirft — ältere Browser)
  _padAt(i) {
    if (!navigator.getGamepads) return null;
    let pads;
    try { pads = navigator.getGamepads(); } catch (e) { return null; }
    let n = 0;
    for (let j = 0; j < pads.length; j++) {
      if (pads[j] && pads[j].connected) {
        if (n === i) return pads[j];
        n++;
      }
    }
    return null;
  }

  // Button als Boolean; Trigger zählen ab halbem Auslöse-Weg
  _padBtn(pad, i) {
    const b = pad.buttons && pad.buttons[i];
    return !!(b && (b.pressed || b.value > 0.5));
  }

  // Achsen-Wert mit Deadzone (~0.22), danach neu skaliert auf 0..1
  _padDead(v) {
    const dz = 0.22;
    const a = Math.abs(v);
    if (a <= dz) return 0;
    return (v > 0 ? a - dz : dz - a) / (1 - dz);
  }

  // LT = Fokus-Modus (wie Shift): Button 6; ältere Zuordnungen führen den
  // linken Trigger zusätzlich als Achse 2 (-1 losgelassen .. 1 gedrückt)
  _padLT(pad) {
    if (this._padBtn(pad, 6)) return true;
    return !!(pad.axes && pad.axes.length >= 3 && pad.axes[2] > 0.5);
  }

  // Knöpfe des Pads abfragen: Tasten-Kanten (los -> gedrückt) lösen die
  // Callbacks aus; der Left-Stick steuert die Menü-Navigation mit
  // Hysterese-Latch (feuert bei |Wert| > 0.55, Reset unter 0.30), damit
  // nicht pro Frame gewechselt wird. Gibt die Achsen zurück (Stick +
  // D-Pad gemergt, -1..1); das Game filtert die Aktionen nach State.
  // slot 0 = 1. Pad (P1): B feuert P1s Bombe, Y/X dessen Laser/Schild;
  // slot 1 = 2. Pad (P2): dito für P2. Menüs bleiben bei beiden Pads
  // gleich belegt (A bestätigt, B geht zurück).
  _pollGamepad(pad, slot) {
    // Left-Stick (Achsen 0/1) — reine Stick-Werte für die Navigation
    let sx = 0, sy = 0;
    if (pad.axes && pad.axes.length >= 2) {
      sx = this._padDead(pad.axes[0]);
      sy = this._padDead(pad.axes[1]);
    }
    // D-Pad (12 hoch, 13 runter, 14 links, 15 rechts) in die Achsen mergen
    let x = sx, y = sy;
    const up = this._padBtn(pad, 12), down = this._padBtn(pad, 13);
    const left = this._padBtn(pad, 14), right = this._padBtn(pad, 15);
    if (left) x -= 1;
    if (right) x += 1;
    if (up) y -= 1;
    if (down) y += 1;
    x = clamp(x, -1, 1);
    y = clamp(y, -1, 1);

    // Kanten-Erkennung: was diesen Frame neu gedrückt wurde (je Slot
    // eigene Merkliste, damit zwei Pads sich nicht in die Quere kommen)
    const prev = this._padPrev[slot] || [];
    const now = [];
    const nb = (pad.buttons && pad.buttons.length) || 0;
    let anyEdge = false;
    for (let i = 0; i < nb; i++) {
      now[i] = this._padBtn(pad, i);
      if (now[i] && !prev[i]) anyEdge = true;
    }
    const edge = (i) => now[i] && !prev[i];

    if (edge(0) && this.onConfirm) this.onConfirm();   // A = Bestätigen
    if (edge(1)) {                                      // B = eigener Bomben-Slot
      if (this.isPlaying && this.isPlaying()) {         // im Run, sonst "Zurück"
        const bombCb = slot === 1 ? this.onBomb2 : this.onBomb;
        if (bombCb) bombCb();
      } else if (this.onPause) this.onPause();
    }
    if (edge(3) && this.isPlaying && this.isPlaying()) {  // Y = Laser (eigener Slot)
      const laserCb = slot === 1 ? this.onLaser2 : this.onLaser;
      if (laserCb) laserCb();
    }
    if (edge(2) && this.isPlaying && this.isPlaying()) {  // X = Schild (eigener Slot)
      const shieldCb = slot === 1 ? this.onShield2 : this.onShield;
      if (shieldCb) shieldCb();
    }
    if (edge(9) && this.onPause) this.onPause();        // Start = Pause
    if (edge(8) && this.onMute) this.onMute();          // Select = Ton
    // D-Pad wie die Pfeiltasten (Kanten): hoch/runter = Auswahl,
    // links/rechts = Jet wechseln
    if (up && !prev[12] && this.onMenuNav) this.onMenuNav(-1);
    if (down && !prev[13] && this.onMenuNav) this.onMenuNav(1);
    if (left && !prev[14] && this.onMenuSide) this.onMenuSide(-1);
    if (right && !prev[15] && this.onMenuSide) this.onMenuSide(1);
    // Left-Stick: einmal pro Ausschlag (Latch, je Slot)
    const xLatched = this._navXLatched[slot], yLatched = this._navYLatched[slot];
    let nxLatched = xLatched, nyLatched = yLatched;
    if (!xLatched) {
      if (sx > 0.55) { nxLatched = true; if (this.onMenuSide) this.onMenuSide(1); }
      else if (sx < -0.55) { nxLatched = true; if (this.onMenuSide) this.onMenuSide(-1); }
    } else if (sx > -0.3 && sx < 0.3) {
      nxLatched = false;
    }
    if (!yLatched) {
      if (sy > 0.55) { nyLatched = true; if (this.onMenuNav) this.onMenuNav(1); }
      else if (sy < -0.55) { nyLatched = true; if (this.onMenuNav) this.onMenuNav(-1); }
    } else if (sy > -0.3 && sy < 0.3) {
      nyLatched = false;
    }
    this._navXLatched[slot] = nxLatched;
    this._navYLatched[slot] = nyLatched;

    this._padPrev[slot] = now;
    if (anyEdge) this._fireInteract();   // erste Pad-Geste schaltet Audio frei
    return { x: x, y: y };
  }

  // Dezente Vibration über den Pad des Slots (falls vorhanden); ohne Motor
  // bleibt es still. strong/weak = 0..1, ms = Dauer. slot 0 = P1, 1 = P2.
  rumble(strong, weak, ms, slot) {
    const pad = this._padAt(slot || 0);
    if (!pad || !pad.vibrationActuator || !pad.vibrationActuator.playEffect) return;
    try {
      const r = pad.vibrationActuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration: ms || 150,
        weakMagnitude: clamp(weak || 0, 0, 1),
        strongMagnitude: clamp(strong || 0, 0, 1),
      });
      if (r && r.catch) r.catch(function () {});
    } catch (e) {}
  }
}