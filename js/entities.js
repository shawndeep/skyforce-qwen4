'use strict';
/* ============================================================
   entities.js — Bullet, Player, Enemy, Boss, Pickup
   Alle Entitäten: { x, y, r, dead, update(dt, game), draw(ctx) }
   ============================================================ */

const TAU = Math.PI * 2;

/* ---------- Gegner-Definitionen ---------- */
const ENEMY_TYPES = {
  drone:    { hp: 2,  r: 13, speed: 135, score: 50,  color: '#8affc1', fire: 0,   pattern: 'sine' },
  shooter:  { hp: 5,  r: 15, speed: 95,  score: 120, color: '#ffd166', fire: 1.5, pattern: 'hover' },
  kamikaze: { hp: 3,  r: 12, speed: 150, score: 100, color: '#ff6b6b', fire: 0,   pattern: 'home' },
  heavy:    { hp: 14, r: 22, speed: 46,  score: 300, color: '#c77dff', fire: 2.0, pattern: 'straight' },
};

/* ---------- kleine Zeichen-Helfer ---------- */
function poly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}
function glowCircle(ctx, x, y, r, color, alpha) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha != null ? alpha : 0.6;
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.restore();
}
function nearestTarget(game, x, y) {
  let best = null, bd = Infinity;
  const list = game.enemies;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (e.dead) continue;
    const d = dist2(x, y, e.x, e.y);
    if (d < bd) { bd = d; best = e; }
  }
  const b = game.boss;
  if (b && !b.dead && !b.entering) {
    const d = dist2(x, y, b.x, b.y);
    if (d < bd) best = b;
  }
  return best;
}

/* ============================================================
   BULLET
   ============================================================ */
class Bullet {
  constructor(x, y, vx, vy, opts) {
    opts = opts || {};
    this.x = x; this.y = y; this.vx = vx; this.vy = vy;
    this.r = opts.r || 4;
    this.friendly = !!opts.friendly;
    this.damage = opts.damage || 1;
    this.color = opts.color || (this.friendly ? '#7df9ff' : '#ff6b6b');
    this.kind = opts.kind || 'bolt';
    this.homing = opts.homing || 0;
    this.life = opts.life || 3.5;
    this.age = 0;
    this.dead = false;
  }

  update(dt, game) {
    this.age += dt;
    if (this.homing > 0) {
      const tgt = nearestTarget(game, this.x, this.y);
      if (tgt) {
        const cur = Math.atan2(this.vy, this.vx);
        const want = angleTo(this.x, this.y, tgt.x, tgt.y);
        const na = angleLerp(cur, want, clamp(this.homing * dt, 0, 1));
        const sp = Math.hypot(this.vx, this.vy);
        this.vx = Math.cos(na) * sp;
        this.vy = Math.sin(na) * sp;
        if (chance(0.5)) game.particles.trail(this.x, this.y, '#ffd23f', 0);
      }
    }
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    const m = 30;
    if (this.x < -m || this.x > CONFIG.W + m || this.y < -m || this.y > CONFIG.H + m || this.age > this.life) {
      this.dead = true;
    }
  }

  draw(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // Spur
    ctx.strokeStyle = this.color;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = this.r;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(this.x - this.vx * 0.02, this.y - this.vy * 0.02);
    ctx.lineTo(this.x, this.y);
    ctx.stroke();
    // Kern
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = this.color;
    ctx.beginPath(); ctx.arc(this.x, this.y, this.r, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(this.x, this.y, this.r * 0.5, 0, TAU); ctx.fill();
    ctx.restore();
  }
}

/* ============================================================
   PLAYER
   ============================================================ */
class Player {
  constructor(game) {
    this.game = game;
    this.x = CONFIG.W / 2;
    this.y = CONFIG.H - 130;
    this.r = CONFIG.PLAYER_RADIUS;
    this.weaponLevel = 1;
    this.fireTimer = 0;
    this.missileTimer = 0;
    this.invuln = CONFIG.RESPAWN_INVULN;
    this.tilt = 0;
    this.dead = false;
    this.t = 0;
    this.hp = CONFIG.PLAYER_BASE_HP;
    this.maxHp = CONFIG.PLAYER_BASE_HP;
    this.applyUpgrades(true);
    this.hp = this.maxHp;
  }

  // Abgeleitete Werte aus den permanenten Upgrades berechnen
  applyUpgrades(reset) {
    const u = this.game.upgrades;
    const lv = (id) => (u ? u.level(id) : 0);
    const armor = lv('armor'), firepower = lv('firepower'), rate = lv('ratrate'),
          spread = lv('spread'), magnet = lv('magnet'), bomb = lv('bomb');
    const oldMax = this.maxHp;
    this.maxHp = CONFIG.PLAYER_BASE_HP + armor * 3;
    this.bulletDamage = CONFIG.PLAYER_BULLET_DMG * (1 + firepower * 0.3);
    this.fireInterval = Math.max(0.06, CONFIG.PLAYER_FIRE_INTERVAL * Math.pow(0.88, rate));
    this.spreadLv = spread;
    this.magnetRadius = CONFIG.MAGNET_BASE + magnet * 30;
    this.bombStart = CONFIG.START_BOMBS + bomb;
    this.bombCap = 4 + bomb * 2;
    if (reset) {
      this.hp = this.maxHp;
      this.bombs = this.bombStart;
    } else {
      this.hp = clamp(this.hp + (this.maxHp - oldMax), 1, this.maxHp);
      this.bombs = Math.min(this.bombs, this.bombCap);
    }
  }

  get lanes() { return clamp(this.weaponLevel + this.spreadLv, 1, 8); }

  update(dt, game) {
    this.t += dt;
    if (this.invuln > 0) this.invuln -= dt;
    const input = game.input;
    const speed = input.focus ? CONFIG.PLAYER_FOCUS_SPEED : CONFIG.PLAYER_SPEED;

    if (input.axisX || input.axisY) {
      this.x += input.axisX * speed * dt;
      this.y += input.axisY * speed * dt;
      this.tilt = lerp(this.tilt, input.axisX * 0.35, 0.2);
    } else if (input.pointerActive) {
      const off = input.pointerType === 'touch' ? -48 : 0;
      const dx = input.pointerX - this.x;
      const dy = (input.pointerY + off) - this.y;
      const d = Math.hypot(dx, dy);
      const step = speed * dt;
      if (d > 0.5) {
        const mv = Math.min(step, d);
        this.x += dx / d * mv;
        this.y += dy / d * mv;
        this.tilt = lerp(this.tilt, clamp(dx / 40, -1, 1) * 0.35, 0.2);
      }
    } else {
      this.tilt = lerp(this.tilt, 0, 0.1);
    }

    this.x = clamp(this.x, this.r + 2, CONFIG.W - this.r - 2);
    this.y = clamp(this.y, 50, CONFIG.H - this.r - 6);

    // Triebwerks-Trail (pink, passend zur Lackierung)
    if (chance(0.7)) game.particles.trail(this.x, this.y + this.r * 1.5, '#ff5fb2', 90);

    // Feuer
    this.fireTimer -= dt;
    if (this.fireTimer <= 0) { this.shoot(game); this.fireTimer = this.fireInterval; }

    // Raketen bei hohem Waffenlevel
    this.missileTimer -= dt;
    if (this.weaponLevel >= 5 && this.missileTimer <= 0) {
      this.fireMissiles(game);
      this.missileTimer = 0.55;
    }
  }

  shoot(game) {
    const lanes = this.lanes;
    const spacing = 12;
    const cx = this.x, cy = this.y - this.r;
    const spd = CONFIG.PLAYER_BULLET_SPEED;
    for (let i = 0; i < lanes; i++) {
      const off = (i - (lanes - 1) / 2) * spacing;
      const norm = lanes > 1 ? (i - (lanes - 1) / 2) / ((lanes - 1) / 2) : 0;
      const ang = -Math.PI / 2 + norm * 0.12;
      game.bullets.push(new Bullet(
        cx + off, cy,
        Math.cos(ang) * spd, Math.sin(ang) * spd,
        { friendly: true, r: 4, damage: this.bulletDamage, color: '#7df9ff', kind: 'bolt' }
      ));
    }
    SoundFX.shoot();
    game.particles.spark(cx, cy - 4, '#aef7ff');
  }

  fireMissiles(game) {
    const spd = CONFIG.PLAYER_BULLET_SPEED * 0.8;
    for (const side of [-1, 1]) {
      const ang = -Math.PI / 2 + side * 0.5;
      game.bullets.push(new Bullet(
        this.x + side * 10, this.y,
        Math.cos(ang) * spd, Math.sin(ang) * spd,
        { friendly: true, r: 5, damage: this.bulletDamage * 1.6, color: '#ffd23f', kind: 'missile', homing: 4, life: 2.5 }
      ));
    }
  }

  damage(amount, game) {
    if (this.invuln > 0 || this.dead) return;
    this.hp -= amount;
    this.invuln = 0.7;
    SoundFX.hit();
    game.shake(7);
    game.particles.explosion(this.x, this.y, '#ff7ac2', 10, 0.5);
    if (this.hp <= 0) { this.hp = 0; game.onPlayerDeath(); }
  }

  draw(ctx) {
    // Blink bei Unverwundbarkeit
    const blink = this.invuln > 0 && Math.floor(this.t * 18) % 2 === 0;

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.tilt);
    ctx.globalAlpha = blink ? 0.35 : 1;

    const r = this.r;
    const R = r * 1.55; // sichtbarer Rumpf-Radius (Silhouette = Kreis, wie in der Vorlage)
    const k = R / 128;  // Maßstab: 256px-Referenzraster -> Pixel

    // --- Triebwerks-Flamme (hinten, hinter dem Rumpf-Kreis) ---
    const flame = 10 + Math.sin(this.t * 40) * 4;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const fg = ctx.createLinearGradient(0, R - 6, 0, R + flame + 10);
    fg.addColorStop(0, 'rgba(255,210,240,0.95)');
    fg.addColorStop(0.4, 'rgba(255,110,185,0.6)');
    fg.addColorStop(1, 'rgba(224,64,144,0)');
    ctx.fillStyle = fg;
    poly(ctx, [[-6.5, R - 6], [6.5, R - 6], [3, R + flame * 0.5], [0, R + flame + 10], [-3, R + flame * 0.5]]);
    ctx.fill();
    ctx.restore();

    // --- Rumpf: runder Kreis, pinke Lackierung (Vorlage: #e04090) ---
    const bodyGrad = ctx.createRadialGradient(-R * 0.35, -R * 0.45, R * 0.15, 0, 0, R * 1.05);
    bodyGrad.addColorStop(0, '#f65fa4');
    bodyGrad.addColorStop(0.55, '#e04090');
    bodyGrad.addColorStop(1, '#a92c6e');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(46,8,32,0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // --- Innereien im Referenz-Maßstab (256er-Raster, Mitte = 0,0) ---
    ctx.save();
    ctx.scale(k, k);

    // Weißes Zentralpanel (deltaförmig, konvexe Flanken)
    const panelGrad = ctx.createLinearGradient(0, -52, 0, 58);
    panelGrad.addColorStop(0, '#ffffff');
    panelGrad.addColorStop(1, '#dddde6');
    ctx.fillStyle = panelGrad;
    ctx.beginPath();
    ctx.moveTo(0, -49);
    ctx.bezierCurveTo(-20, -50, -38, -48, -52, -44); // linke Oberecke
    ctx.bezierCurveTo(-64, -38, -72, -20, -76, 8);   // linke Flanke
    ctx.bezierCurveTo(-78, 26, -73, 42, -64, 50);    // linke untere Flanke
    ctx.bezierCurveTo(-50, 56, -24, 57, 0, 57);      // Grund links
    ctx.bezierCurveTo(24, 57, 50, 56, 64, 50);       // Grund rechts
    ctx.bezierCurveTo(73, 42, 78, 26, 76, 8);
    ctx.bezierCurveTo(72, -20, 64, -38, 52, -44);
    ctx.bezierCurveTo(38, -48, 20, -50, 0, -49);
    ctx.closePath();
    ctx.fill();

    // Kleine weiße Canard-Laschen an der Spitze ("Ohren")
    ctx.beginPath();
    ctx.ellipse(-26, -50, 5, 6.5, 0, 0, TAU);
    ctx.ellipse(26, -50, 5, 6.5, 0, 0, TAU);
    ctx.fill();

    // Zwei pinke Rennstreifen (Linsenform) auf dem Panel
    ctx.fillStyle = '#e04090';
    ctx.beginPath();
    ctx.ellipse(-26, 6, 12.5, 17, 0, 0, TAU);
    ctx.ellipse(26, 6, 12.5, 17, 0, 0, TAU);
    ctx.fill();

    // Motorblock unten — die frei bleibenden Panel-Ecken sind die Heckflossen
    ctx.beginPath();
    ctx.moveTo(-30, 40);
    ctx.bezierCurveTo(-33, 45, -35, 52, -35, 60);
    ctx.lineTo(35, 60);
    ctx.bezierCurveTo(35, 52, 33, 45, 30, 40);
    ctx.bezierCurveTo(18, 37, -18, 37, -30, 40);
    ctx.closePath();
    ctx.fill();

    ctx.restore(); // Maßstab zurück
    ctx.restore(); // translate/rotate/alpha

    // Schutzschild
    if (this.invuln > 0) {
      const pr = r * 2 + Math.sin(this.t * 10) * 2;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(120,230,255,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(this.x, this.y, pr, 0, TAU); ctx.stroke();
      ctx.restore();
    }
  }
}

/* ============================================================
   ENEMY
   ============================================================ */
class Enemy {
  constructor(type, x, y, waveMul) {
    const t = ENEMY_TYPES[type] || ENEMY_TYPES.drone;
    this.type = type;
    this.x = x; this.y = y;
    this.baseX = x;
    this.r = t.r;
    this.maxHp = Math.max(1, Math.ceil(t.hp * (waveMul || 1)));
    this.hp = this.maxHp;
    this.speed = t.speed;
    this.score = t.score;
    this.color = t.color;
    this.fireCd = t.fire;
    this.fireTimer = rand(0.4, (t.fire || 1) + 0.6);
    this.pattern = t.pattern;
    this.t = rand(0, 10);
    this.phase = rand(0, TAU);
    this.hoverY = rand(70, 230);
    this.flash = 0;
    this.faceAng = Math.PI / 2;  // Blickrichtung (für Kamikaze-Nase)
    this.dead = false;
  }

  _b(game, ang, speed) {
    game.bullets.push(new Bullet(
      this.x, this.y + this.r * 0.4,
      Math.cos(ang) * speed, Math.sin(ang) * speed,
      { friendly: false, r: 5, color: '#ff8c66', kind: 'orb' }
    ));
  }
  fireAt(game, tx, ty, speed) { this._b(game, angleTo(this.x, this.y, tx, ty), speed); }
  fireSpread(game, p) {
    const a0 = angleTo(this.x, this.y, p.x, p.y);
    const n = 5, spread = 0.7;
    for (let i = 0; i < n; i++) this._b(game, a0 - spread / 2 + spread * (i / (n - 1)), 200);
  }

  update(dt, game) {
    this.t += dt;
    if (this.flash > 0) this.flash -= dt * 5;
    const p = game.player;

    switch (this.pattern) {
      case 'sine':
        this.y += this.speed * dt;
        this.x = this.baseX + Math.sin(this.t * 2 + this.phase) * 42;
        break;
      case 'straight':
        this.y += this.speed * dt;
        break;
      case 'hover':
        if (this.y < this.hoverY) this.y += this.speed * dt;
        else this.x += Math.sin(this.t * 1.5 + this.phase) * this.speed * 0.7 * dt;
        break;
      case 'home': {
        const sp = this.speed * clamp(1 + this.t * 0.15, 1, 2.2);
        if (this.t < 14 && p && !p.dead) {   // nach 14s: geradeaus weiterfliegen
          const a = angleTo(this.x, this.y, p.x, p.y);
          this.faceAng = a;
          this.x += Math.cos(a) * sp * dt;
          this.y += Math.sin(a) * sp * dt;
        } else this.y += sp * dt;
        break;
      }
    }
    this.x = clamp(this.x, this.r, CONFIG.W - this.r);

    if (this.fireCd > 0) {
      this.fireTimer -= dt;
      if (this.fireTimer <= 0 && this.y > 10 && this.y < CONFIG.H - 120 && p && !p.dead) {
        this.fireTimer = this.fireCd * rand(0.8, 1.2);
        if (this.type === 'heavy') this.fireSpread(game, p);
        else this.fireAt(game, p.x, p.y, 220);
      }
    }
    if (this.y > CONFIG.H + 60) this.dead = true;
  }

  draw(ctx) {
    const col = this.flash > 0 ? '#ffffff' : this.color;
    const r = this.r;
    ctx.save();
    ctx.translate(this.x, this.y);

    if (this.type === 'drone') {
      ctx.fillStyle = col;
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2;
      poly(ctx, [[0, r], [r * 0.85, 0], [0, -r], [-r * 0.85, 0]]);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath(); ctx.arc(0, 0, r * 0.25, 0, TAU); ctx.fill();
    } else if (this.type === 'shooter') {
      ctx.fillStyle = col;
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2;
      poly(ctx, [[r, 0], [r * 0.5, r * 0.85], [-r * 0.5, r * 0.85], [-r, 0], [-r * 0.5, -r * 0.85], [r * 0.5, -r * 0.85]]);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(20,20,30,0.9)';
      ctx.fillRect(-3, r * 0.4, 6, r * 0.7); // Rohr
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath(); ctx.arc(0, 0, r * 0.28, 0, TAU); ctx.fill();
    } else if (this.type === 'kamikaze') {
      // Nase zeigt in Flugrichtung (Nase zeichnen nach +y -> Rotation um -90°)
      ctx.rotate(this.faceAng - Math.PI / 2);
      ctx.fillStyle = col;
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2;
      poly(ctx, [[0, r * 1.3], [r * 0.9, -r * 0.6], [0, -r * 0.2], [-r * 0.9, -r * 0.6]]);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,240,200,0.9)';
      ctx.beginPath(); ctx.arc(0, r * 0.3, r * 0.3, 0, TAU); ctx.fill();
    } else { // heavy
      ctx.fillStyle = col;
      ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 2.5;
      poly(ctx, [[r, -r * 0.3], [r * 0.6, r * 0.8], [-r * 0.6, r * 0.8], [-r, -r * 0.3], [-r * 0.5, -r * 0.9], [r * 0.5, -r * 0.9]]);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(-r * 0.6, -r * 0.2, r * 1.2, r * 0.35);
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.beginPath(); ctx.arc(0, r * 0.1, r * 0.22, 0, TAU); ctx.fill();
      // Kanonen
      ctx.fillStyle = 'rgba(20,20,30,0.9)';
      ctx.fillRect(-r * 0.7, r * 0.5, 5, r * 0.5);
      ctx.fillRect(r * 0.7 - 5, r * 0.5, 5, r * 0.5);
    }
    ctx.restore();

    // HP-Balken
    if (this.hp < this.maxHp) {
      const w = r * 2, frac = clamp(this.hp / this.maxHp, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(this.x - w / 2, this.y - r - 10, w, 4);
      ctx.fillStyle = frac > 0.5 ? '#49f7a1' : (frac > 0.25 ? '#ffd23f' : '#ff5d5d');
      ctx.fillRect(this.x - w / 2, this.y - r - 10, w * frac, 4);
    }
  }
}

/* ============================================================
   BOSS
   ============================================================ */
class Boss {
  constructor(wave, game) {
    this.game = game;
    this.x = CONFIG.W / 2;
    this.y = -160;
    this.r = 62;
    const tier = Math.max(1, Math.round(wave / CONFIG.BOSS_EVERY));
    this.maxHp = Math.round(CONFIG.BOSS_BASE_HP * (1 + (tier - 1) * 0.7));
    this.hp = this.maxHp;
    this.phase = 0;
    this.entering = true;
    this.attackTimer = 1.6;
    this.moveT = 0;
    this.t = 0;
    this.flash = 0;
    this.dead = false;
    this.spiralAng = 0;
  }

  _b(x, y, ang, speed, opts) {
    this.game.bullets.push(new Bullet(
      x, y, Math.cos(ang) * speed, Math.sin(ang) * speed,
      Object.assign({ friendly: false, r: 6, color: '#ff5d8f', kind: 'orb' }, opts || {})
    ));
  }

  attackFan(phase) {
    const n = 5 + phase * 2, spread = 1.2;
    for (let i = 0; i < n; i++) {
      const a = Math.PI / 2 - spread / 2 + spread * (i / (n - 1));
      this._b(this.x, this.y + this.r * 0.5, a, 210);
    }
  }
  attackAimed(p, phase) {
    const a0 = angleTo(this.x, this.y, p.x, p.y);
    const n = 3;
    for (let i = 0; i < n; i++) this._b(this.x, this.y + this.r * 0.4, a0 + (i - 1) * 0.12, 280, { color: '#ff9d5d' });
  }
  attackRing(phase) {
    const n = 12 + phase * 5;
    for (let i = 0; i < n; i++) this._b(this.x, this.y, (i / n) * TAU, 165, { color: '#c77dff' });
  }
  attackSummon() {
    for (const side of [-1, 1]) {
      this.game.spawnEnemy('drone', this.x + side * 70, this.y + 20);
    }
  }
  attackSpiral(phase) {
    this.spiralAng += 0.45;
    const n = 3 + phase;
    for (let i = 0; i < n; i++) this._b(this.x, this.y, this.spiralAng + i * (TAU / n), 190, { color: '#7df9ff' });
  }

  doAttack(game) {
    const p = game.player;
    const phase = this.phase;
    let pool;
    if (phase === 0) pool = ['fan', 'aimed'];
    else if (phase === 1) pool = ['fan', 'aimed', 'ring'];
    else pool = ['fan', 'aimed', 'ring', 'spiral', 'summon'];
    const atk = pick(pool);
    if (atk === 'fan') this.attackFan(phase);
    else if (atk === 'aimed' && p) this.attackAimed(p, phase);
    else if (atk === 'ring') this.attackRing(phase);
    else if (atk === 'summon') this.attackSummon();
    else if (atk === 'spiral') this.attackSpiral(phase);
  }

  update(dt, game) {
    this.t += dt;
    if (this.flash > 0) this.flash -= dt * 5;
    const f = this.hp / this.maxHp;
    this.phase = f > 0.66 ? 0 : (f > 0.33 ? 1 : 2);

    if (this.entering) {
      this.y += 130 * dt;
      if (this.y >= 140) { this.y = 140; this.entering = false; }
      return;
    }
    this.moveT += dt;
    const range = CONFIG.W / 2 - 90;
    this.x = CONFIG.W / 2 + Math.sin(this.moveT * 0.6) * range;
    this.y = 140 + Math.sin(this.moveT * 1.3) * 12;

    this.attackTimer -= dt;
    if (this.attackTimer <= 0 && game.player && !game.player.dead) {
      this.doAttack(game);
      this.attackTimer = Math.max(0.55, 1.5 - this.phase * 0.35) * rand(0.85, 1.15);
    }
  }

  draw(ctx) {
    const col = this.flash > 0 ? '#ffffff' : null;
    ctx.save();
    ctx.translate(this.x, this.y);
    const r = this.r;

    // Antriebs-Glühen oben
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glowCircle(ctx, 0, -r * 0.6, r * 0.7, 'rgba(255,120,60,0.5)', 0.5);
    ctx.restore();

    // Flügel
    ctx.fillStyle = col || '#5a1f3d';
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 3;
    poly(ctx, [
      [-r * 1.5, -r * 0.2], [-r * 0.6, -r * 0.5], [r * 0.6, -r * 0.5], [r * 1.5, -r * 0.2],
      [r * 1.1, r * 0.5], [r * 0.4, r * 0.3], [-r * 0.4, r * 0.3], [-r * 1.1, r * 0.5],
    ]);
    ctx.fill(); ctx.stroke();

    // Rumpf
    const hull = ctx.createLinearGradient(0, -r, 0, r);
    hull.addColorStop(0, col || '#8a2b4e');
    hull.addColorStop(1, col || '#3a1020');
    ctx.fillStyle = hull;
    poly(ctx, [
      [0, r], [r * 0.7, r * 0.2], [r * 0.5, -r * 0.7], [0, -r * 0.9],
      [-r * 0.5, -r * 0.7], [-r * 0.7, r * 0.2],
    ]);
    ctx.fill(); ctx.stroke();

    // Turretten
    ctx.fillStyle = col || '#2a0c18';
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.arc(side * r * 0.9, 0, r * 0.22, 0, TAU); ctx.fill();
    }

    // Kern (pulsiend)
    const pulse = 0.6 + 0.4 * Math.sin(this.t * 6);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glowCircle(ctx, 0, 0, r * 0.5 * (0.8 + pulse * 0.4), 'rgba(255,180,80,0.9)', 0.8);
    ctx.restore();
    ctx.fillStyle = '#ffd9a0';
    ctx.beginPath(); ctx.arc(0, 0, r * 0.22 * (0.85 + pulse * 0.3), 0, TAU); ctx.fill();

    ctx.restore();
  }
}

/* ============================================================
   PICKUP  (coin / weapon / health / bomb)
   ============================================================ */
const PICKUP_COLORS = { coin: '#ffd23f', weapon: '#35e0ff', health: '#49f7a1', bomb: '#ff9d5d' };

class Pickup {
  constructor(type, x, y) {
    this.type = type;
    this.x = x; this.y = y;
    this.r = type === 'coin' ? 9 : 13;
    this.vy = 95;
    this.t = rand(0, 10);
    this.dead = false;
    this.magnet = false;
    this.color = PICKUP_COLORS[type] || '#fff';
  }

  update(dt, game) {
    this.t += dt;
    const p = game.player;
    if (p && !p.dead) {
      const d = dist(this.x, this.y, p.x, p.y);
      if (d < game.magnetRadius) this.magnet = true;
      if (this.magnet) {
        const a = angleTo(this.x, this.y, p.x, p.y);
        const sp = 420;
        this.x += Math.cos(a) * sp * dt;
        this.y += Math.sin(a) * sp * dt;
        return;
      }
    }
    this.y += this.vy * dt;
    this.x += Math.sin(this.t * 3) * 20 * dt;
    if (this.y > CONFIG.H + 30) this.dead = true;
  }

  draw(ctx) {
    const r = this.r;
    const bob = Math.sin(this.t * 4) * 2;
    // Glow
    glowCircle(ctx, this.x, this.y + bob, r * 2.2, this.color, 0.35);

    ctx.save();
    ctx.translate(this.x, this.y + bob);
    if (this.type === 'coin') {
      const sx = Math.cos(this.t * 5); // rotierende Münze
      ctx.scale(clamp(Math.abs(sx), 0.15, 1), 1);
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
      ctx.fillStyle = '#b8860b';
      ctx.beginPath(); ctx.arc(0, 0, r * 0.65, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffe9a0';
      ctx.beginPath(); ctx.arc(0, 0, r * 0.4, 0, TAU); ctx.fill();
    } else if (this.type === 'weapon') {
      ctx.fillStyle = '#0b3550';
      ctx.strokeStyle = this.color; ctx.lineWidth = 2;
      this._roundRect(ctx, -r, -r, r * 2, r * 2, 4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = this.color;
      poly(ctx, [[0, -r * 0.6], [r * 0.55, r * 0.2], [r * 0.2, r * 0.2], [r * 0.2, r * 0.6], [-r * 0.2, r * 0.6], [-r * 0.2, r * 0.2], [-r * 0.55, r * 0.2]]);
      ctx.fill();
    } else if (this.type === 'health') {
      ctx.fillStyle = '#0b3524';
      ctx.strokeStyle = this.color; ctx.lineWidth = 2;
      this._roundRect(ctx, -r, -r, r * 2, r * 2, 4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = this.color;
      ctx.fillRect(-r * 0.22, -r * 0.6, r * 0.44, r * 1.2);
      ctx.fillRect(-r * 0.6, -r * 0.22, r * 1.2, r * 0.44);
    } else { // bomb
      ctx.fillStyle = '#241a06';
      ctx.strokeStyle = this.color; ctx.lineWidth = 2;
      this._roundRect(ctx, -r, -r, r * 2, r * 2, 4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = this.color;
      ctx.beginPath(); ctx.arc(0, r * 0.15, r * 0.5, 0, TAU); ctx.fill();
      ctx.strokeStyle = this.color; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(r * 0.2, -r * 0.3); ctx.quadraticCurveTo(r * 0.5, -r * 0.6, r * 0.3, -r * 0.75); ctx.stroke();
    }
    ctx.restore();
  }

  _roundRect(ctx, x, y, w, h, rr) {
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
}