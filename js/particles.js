'use strict';
/* ============================================================
   particles.js — Partikel (Explosionen, Funken, Trails)
   Additives Blending ('lighter') => glow ohne teure shadowBlur.
   Swap-Remove statt splice => O(1) Entfernen.
   Gezeichnet als weiche Radial-Glows (gespeicherte Sprites pro Farbe)
   statt harter Quadrate — wirkt wie glühendes Gas, nicht wie
   Pixel-Müll, gerade bei kleinen Jets (r=13) und Triebwerks-Trails.
   ============================================================ */

/* Radial-Glow-Sprite pro Farbe anlegen und cachen (64×64, einmalig). */
const _glowSprites = new Map();
function glowSprite(color) {
  let s = _glowSprites.get(color);
  if (s) return s;
  s = document.createElement('canvas');
  s.width = s.height = 64;
  const g = s.getContext('2d');
  const m = /^#([0-9a-f]{6})$/i.exec(color || '');
  const rgb = m
    ? `${parseInt(m[1].substr(0, 2), 16)},${parseInt(m[1].substr(2, 2), 16)},${parseInt(m[1].substr(4, 2), 16)}`
    : '255,255,255';
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, `rgba(${rgb},1)`);
  grad.addColorStop(0.35, `rgba(${rgb},0.55)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  _glowSprites.set(color, s);
  return s;
}

class ParticleSystem {
  constructor(max) {
    this.max = max || 600;
    this.parts = [];
  }

  clear() { this.parts.length = 0; }

  _push(p) {
    if (this.parts.length >= this.max) {
      // Volllauf: ältestes (~vorderes) Opferfern, um neuen Platz zu machen
      this.parts.shift();
    }
    this.parts.push(p);
  }

  emit(x, y, opts) {
    opts = opts || {};
    const ang = opts.angle != null ? opts.angle : rand(0, Math.PI * 2);
    const spd = opts.speed != null ? opts.speed : rand(40, 160);
    this._push({
      x: x, y: y,
      vx: Math.cos(ang) * spd + (opts.vx || 0),
      vy: Math.sin(ang) * spd + (opts.vy || 0),
      life: opts.life != null ? opts.life : rand(0.3, 0.7),
      maxLife: 1,
      size: opts.size != null ? opts.size : rand(2, 4),
      color: opts.color || '#ffb347',
      drag: opts.drag != null ? opts.drag : 0.9,
      grav: opts.grav || 0,
      shrink: opts.shrink != null ? opts.shrink : true,
    });
    const p = this.parts[this.parts.length - 1];
    p.maxLife = p.life;
  }

  // Große Explosion
  explosion(x, y, color, count, power) {
    count = count || 26;
    power = power || 1;
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      const s = rand(60, 320) * power;
      this.emit(x, y, {
        angle: a, speed: s,
        life: rand(0.35, 0.9) * (0.7 + 0.5 * power),
        size: rand(2, 5) * (0.8 + 0.4 * power),
        color: chance(0.5) ? (color || '#ffb347') : pick(['#fff3b0', '#ff7847', '#ff4d4d']),
        drag: 0.86, grav: 40,
      });
    }
    // kurze Blitz-Keule
    this.emit(x, y, { speed: 0, life: 0.12, size: 14 * power, color: '#ffffff', drag: 0, shrink: false });
  }

  // kleiner Funken (Mundfeuer / Einschlag)
  spark(x, y, color) {
    this.emit(x, y, { speed: rand(30, 120), life: rand(0.15, 0.35), size: rand(1.5, 3), color: color || '#9ff', drag: 0.85 });
  }

  // Triebwerks-Trail (wirbelt nach hinten): enges Jitter-Fenster und weiche
  // Glows (s. draw) statt loser Quadrate; sizeMul verkleinert z. B. die
  // inneren Düsenstrahlen (Donnerschlag).
  trail(x, y, color, vy, sizeMul) {
    this.emit(x + rand(-0.8, 0.8), y, {
      angle: Math.PI / 2, speed: rand(20, 60),
      vy: vy || 60,
      life: rand(0.2, 0.42), size: rand(2.2, 3.6) * (sizeMul || 1),
      color: color || '#39d3ff', drag: 0.9, grav: 0,
    });
  }

  // Schockwelle: expandierender, ausfadender Ring — macht den Schaden-Radius
  // einer abgeschossenen Rakete sichtbar (game.js: Raketen-Abfang > Splash).
  // maxR = Endradius in px; gezeichnet als Stroke-Ring (siehe draw), nicht
  // als Glow-Sprite.
  shockwave(x, y, maxR, color) {
    this._push({
      x: x, y: y, vx: 0, vy: 0,
      life: 0.45, maxLife: 0.45,
      size: maxR || 70, color: color || '#ffb347',
      drag: 0, grav: 0, shrink: false, ring: true,
    });
  }

  update(dt) {
    const parts = this.parts;
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= dt;
      if (p.life <= 0) {
        // swap-remove
        const last = parts.pop();
        if (i < parts.length) parts[i] = last;
        continue;
      }
      const d = Math.pow(p.drag, dt * 60);
      p.vx *= d;
      p.vy *= d;
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  draw(ctx) {
    const parts = this.parts;
    if (!parts.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      const t = p.life / p.maxLife;         // 1 -> 0
      const a = clamp(t, 0, 1);
      if (p.ring) {
        // Schockwelle-Ring: Radius wächst ease-out von 15 % auf 100 %,
        // Stroke wird dünner + verblasst — liest sich als Druckwelle
        const k = 1 - t;                          // 0 -> 1 vergangen
        const e = 1 - (1 - k) * (1 - k);          // ease-out
        ctx.globalAlpha = clamp(t * 1.3, 0, 1);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1 + 3.5 * t;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1, p.size * (0.15 + 0.85 * e)), 0, Math.PI * 2);
        ctx.stroke();
        continue;
      }
      const s = p.shrink ? p.size * (0.4 + 0.6 * t) : p.size;
      ctx.globalAlpha = a;
      // Weicher Radial-Glow (gespeichertes Sprite) statt hartem Quadrat —
      // wirkt wie glühendes Gas; 2.6× Größe hält die Deckung wie vorher.
      const d = s * 2.6;
      ctx.drawImage(glowSprite(p.color), p.x - d / 2, p.y - d / 2, d, d);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}