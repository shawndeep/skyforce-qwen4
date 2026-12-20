'use strict';
/* ============================================================
   input.js — Tastatur + Pointer (Maus/Touch) + Gamepad
   Liefert normalisierte Achsen (-1..1) und Pointer-Ziele in
   logischen Canvas-Koordinaten. Einmal-Aktionen (Bombe, Pause,
   Mute, Bestätigen) laufen über Callbacks. Gamepads werden über
   die native Gamepad API abgefragt (Standard-Mapping).
   ============================================================ */

class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = Object.create(null);   // gedrückt gehaltene Codes
    this.axisX = 0;
    this.axisY = 0;
    this.focus = false;                // Shift = langsamer/präzise
    this.pointerActive = false;
    this.pointerType = 'mouse';
    this.pointerX = CONFIG.W / 2;
    this.pointerY = CONFIG.H * 0.75;

    // Callbacks (vom Game gesetzt)
    this.onInteract = null;  // erste beliebige Geste (Audio unlock)
    this.onBomb = null;
    this.onPause = null;
    this.onMute = null;
    this.onConfirm = null;
    this.onMenuSide = null;  // ←/→: Jet wechseln (-1 / +1) — Game leitet nur im Hauptmenü weiter
    this.onMenuNav = null;   // ↑/↓: Auswahl verschieben (-1 hoch / +1 runter) — Game leitet pro Screen weiter
    this.onPadConnect = null; // Gamepad an-/abgesteckt (true = verbunden)
    this.isPlaying = null;    // Prädikat des Game: läuft ein Run? (Routing der B-Taste)

    this._interacted = false;
    this._padPrev = [];        // Pad-Buttons im letzten Frame (Kanten-Erkennung)
    this._navXLatched = false; // Left-Stick links/rechts hat bereits gefeuert
    this._navYLatched = false; // Left-Stick hoch/runter hat bereits gefeuert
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
        else if ((e.code === 'Enter' || e.code === 'NumpadEnter') && this.onConfirm) this.onConfirm();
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

    window.addEventListener('blur', () => { this.keys = Object.create(null); this.pointerActive = false; });

    // Pointer: down auf Canvas, move/up global (Drag ausserhalb zählt)
    this.canvas.addEventListener('pointerdown', (e) => {
      this.pointerActive = true;
      this.pointerType = e.pointerType || 'mouse';
      this._setPointerFromEvent(e);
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

    const endPointer = (e) => { this.pointerActive = false; };
    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);

    // Gamepad an-/abstecken: Das Game zeigt einen kurzen Hinweis am unteren
    // Rand. Beim Anstecken die Kanten-Merkliste leeren, damit ein frischer
    // Pad keine erfundenen "gedrückt"-Kanten von einem alten Pad erbt.
    window.addEventListener('gamepadconnected', () => {
      this._padPrev = [];
      if (this.onPadConnect) this.onPadConnect(true);
    });
    window.addEventListener('gamepaddisconnected', () => {
      if (this.onPadConnect) this.onPadConnect(false);
    });
  }

  _setPointerFromEvent(e) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    this.pointerX = clamp((e.clientX - rect.left) / rect.width * CONFIG.W, 0, CONFIG.W);
    this.pointerY = clamp((e.clientY - rect.top) / rect.height * CONFIG.H, 0, CONFIG.H);
  }

  _fireInteract() {
    if (this._interacted) return;
    this._interacted = true;
    if (this.onInteract) this.onInteract();
  }

  isDown(code) { return !!this.keys[code]; }

  // Jede Frame aufrufen: Achsen + Fokus aus Tasten und Gamepad ableiten
  update() {
    let x = 0, y = 0;
    if (this.isDown('ArrowLeft') || this.isDown('KeyA')) x -= 1;
    if (this.isDown('ArrowRight') || this.isDown('KeyD')) x += 1;
    if (this.isDown('ArrowUp') || this.isDown('KeyW')) y -= 1;
    if (this.isDown('ArrowDown') || this.isDown('KeyS')) y += 1;
    // Diagonal normalisieren
    if (x !== 0 && y !== 0) { const inv = 1 / Math.SQRT2; x *= inv; y *= inv; }

    // Gamepad: erster verbundener Pad; Achsen zu den Tasten mergen
    const pad = this._activePad();
    let lt = false;
    if (pad) {
      const ax = this._pollGamepad(pad);
      x = clamp(x + ax.x, -1, 1);
      y = clamp(y + ax.y, -1, 1);
      lt = this._padLT(pad);
    }

    this.axisX = x;
    this.axisY = y;
    this.focus = this.isDown('ShiftLeft') || this.isDown('ShiftRight') || lt;
  }

  /* ---------- Gamepad (native Gamepad API, Standard-Mapping) ---------- */

  // Erster aktuell verbundener Pad; null, wenn keiner verbunden ist oder
  // die API fehlt bzw. wirft (ältere Browser)
  _activePad() {
    if (!navigator.getGamepads) return null;
    let pads;
    try { pads = navigator.getGamepads(); } catch (e) { return null; }
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i].connected) return pads[i];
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
  _pollGamepad(pad) {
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

    // Kanten-Erkennung: was diesen Frame neu gedrückt wurde
    const prev = this._padPrev;
    const now = [];
    const nb = (pad.buttons && pad.buttons.length) || 0;
    let anyEdge = false;
    for (let i = 0; i < nb; i++) {
      now[i] = this._padBtn(pad, i);
      if (now[i] && !prev[i]) anyEdge = true;
    }
    const edge = (i) => now[i] && !prev[i];

    if (edge(0) && this.onConfirm) this.onConfirm();   // A = Bestätigen
    if (edge(1)) {                                      // B = Bombe im Run,
      if (this.isPlaying && this.isPlaying()) {         // sonst "Zurück"
        if (this.onBomb) this.onBomb();
      } else if (this.onPause) this.onPause();
    }
    if (edge(9) && this.onPause) this.onPause();        // Start = Pause
    if (edge(8) && this.onMute) this.onMute();          // Select = Ton
    // D-Pad wie die Pfeiltasten (Kanten): hoch/runter = Auswahl,
    // links/rechts = Jet wechseln
    if (up && !prev[12] && this.onMenuNav) this.onMenuNav(-1);
    if (down && !prev[13] && this.onMenuNav) this.onMenuNav(1);
    if (left && !prev[14] && this.onMenuSide) this.onMenuSide(-1);
    if (right && !prev[15] && this.onMenuSide) this.onMenuSide(1);
    // Left-Stick: einmal pro Ausschlag (Latch)
    if (!this._navXLatched) {
      if (sx > 0.55) { this._navXLatched = true; if (this.onMenuSide) this.onMenuSide(1); }
      else if (sx < -0.55) { this._navXLatched = true; if (this.onMenuSide) this.onMenuSide(-1); }
    } else if (sx > -0.3 && sx < 0.3) {
      this._navXLatched = false;
    }
    if (!this._navYLatched) {
      if (sy > 0.55) { this._navYLatched = true; if (this.onMenuNav) this.onMenuNav(1); }
      else if (sy < -0.55) { this._navYLatched = true; if (this.onMenuNav) this.onMenuNav(-1); }
    } else if (sy > -0.3 && sy < 0.3) {
      this._navYLatched = false;
    }

    this._padPrev = now;
    if (anyEdge) this._fireInteract();   // erste Pad-Geste schaltet Audio frei
    return { x: x, y: y };
  }

  // Dezente Vibration über den ersten verbundenen Pad (falls vorhanden);
  // ohne Motor bleibt es still. strong/weak = 0..1, ms = Dauer.
  rumble(strong, weak, ms) {
    const pad = this._activePad();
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