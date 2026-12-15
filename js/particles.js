'use strict';
/* ============================================================
   particles.js — Partikel (Explosionen, Funken, Trails)
   Additives Blending ('lighter') => glow ohne teure shadowBlur.
   Swap-Remove statt splice => O(1) Entfernen.
   ============================================================ */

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

  // Triebwerks-Trail (wirbelt nach hinten)
  trail(x, y, color, vy) {
    this.emit(x + rand(-2, 2), y, {
      angle: Math.PI / 2, speed: rand(20, 60),
      vy: vy || 60,
      life: rand(0.18, 0.4), size: rand(2, 4),
      color: color || '#39d3ff', drag: 0.9, grav: 0,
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
      const s = p.shrink ? p.size * (0.4 + 0.6 * t) : p.size;
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}