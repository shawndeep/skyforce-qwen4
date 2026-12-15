'use strict';
/* ============================================================
   background.js — parallaxer Weltraum-Hintergrund
   - Farbverlauf + 3 Sternebenen (verschiedene Geschwindigkeit)
   - weiche Nebel-Blobs (vorgerendert -> schnell)
   - dezentes, scrollendes Grid für Speed-Gefühl
   ============================================================ */

class Background {
  constructor() {
    this.W = CONFIG.W;
    this.H = CONFIG.H;
    this.stars = [];
    this.blobs = [];
    this.gridOffset = 0;
    this.t = 0;
    this.speedMul = 1;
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
          color: pick(['#ffffff', '#cfe8ff', '#ffe9c9', '#bfe3ff']),
        });
      }
    }
    // Nebel-Blobs
    const blobColors = ['#1b3a6b', '#3a1b6b', '#0f4c5c', '#123a5c'];
    for (let i = 0; i < 5; i++) {
      this.blobs.push({
        x: rand(0, this.W),
        y: rand(-this.H, this.H),
        r: rand(90, 190),
        speed: rand(8, 20),
        sprite: this._makeBlob(pick(blobColors)),
        alpha: rand(0.25, 0.5),
      });
    }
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

  update(dt, speedMul) {
    this.speedMul = speedMul == null ? 1 : speedMul;
    this.t += dt;
    const mul = this.speedMul;

    for (const s of this.stars) {
      s.y += (18 + 70 * s.z) * mul * dt;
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
  }

  draw(ctx) {
    const W = this.W, H = this.H;

    // Farbverlauf-Hintergrund
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#0a1230');
    grad.addColorStop(0.5, '#070b1e');
    grad.addColorStop(1, '#04060f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Nebel-Blobs
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const b of this.blobs) {
      ctx.globalAlpha = b.alpha;
      ctx.drawImage(b.sprite, b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
    }
    ctx.restore();
    ctx.globalAlpha = 1;

    // dezentes Grid (scrollt abwärts)
    ctx.save();
    ctx.globalAlpha = 0.05;
    ctx.strokeStyle = '#35e0ff';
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

    // Sterne
    for (const s of this.stars) {
      const tw = 0.6 + 0.4 * Math.sin(s.tw);
      ctx.globalAlpha = s.alpha * tw;
      ctx.fillStyle = s.color;
      ctx.fillRect(s.x - s.size / 2, s.y - s.size / 2, s.size, s.size);
    }
    ctx.globalAlpha = 1;
  }
}