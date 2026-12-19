'use strict';
/* ============================================================
   input.js — Tastatur + Pointer (Maus/Touch)
   Liefert normalisierte Achsen (-1..1) und Pointer-Ziele in
   logischen Canvas-Koordinaten. Einmal-Aktionen (Bombe, Pause,
   Mute, Bestätigen) laufen über Callbacks.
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

    this._interacted = false;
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

  // Jede Frame aufrufen: Achsen + Fokus aus aktuellen Tasten ableiten
  update() {
    let x = 0, y = 0;
    if (this.isDown('ArrowLeft') || this.isDown('KeyA')) x -= 1;
    if (this.isDown('ArrowRight') || this.isDown('KeyD')) x += 1;
    if (this.isDown('ArrowUp') || this.isDown('KeyW')) y -= 1;
    if (this.isDown('ArrowDown') || this.isDown('KeyS')) y += 1;
    // Diagonal normalisieren
    if (x !== 0 && y !== 0) { const inv = 1 / Math.SQRT2; x *= inv; y *= inv; }
    this.axisX = x;
    this.axisY = y;
    this.focus = this.isDown('ShiftLeft') || this.isDown('ShiftRight');
  }
}