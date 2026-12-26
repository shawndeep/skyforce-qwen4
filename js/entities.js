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
// Flackernde Ionen-Flamme (additiv) an einer Düse — lokales Koordinatensystem
function ionFlame(ctx, x, y, len, w, core, outer) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glowCircle(ctx, x, y - len * 0.35, w * 1.9, outer, 0.55);
  ctx.fillStyle = outer;
  poly(ctx, [[x - w / 2, y], [x + w / 2, y], [x + rand(-1.5, 1.5), y - len * rand(0.8, 1.15)]]);
  ctx.fill();
  ctx.fillStyle = core;
  poly(ctx, [[x - w / 4, y], [x + w / 4, y], [x, y - len * rand(0.5, 0.8)]]);
  ctx.fill();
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
    this.hp = opts.hp || 0;                  // Interzeption: HP bis zum Abschuss (Rakete: 4)
    this.homingTime = opts.homingTime || 0;  // Lenkdauer in s (0 = unbegrenzt, dann geradeaus)
    this.trailColor = opts.trailColor || null; // Spurfarbe (Raketen: grauer Rauch)
    this.seekPlayer = !!opts.seekPlayer;     // Lenkziel: Spieler statt Gegner/Boss
    this.age = 0;
    this.dead = false;
  }

  update(dt, game) {
    this.age += dt;
    // Lenkung nur solange homingTime läuft (Raketen: ~1,1 s, dann geradeaus)
    if (this.homing > 0 && (this.homingTime <= 0 || this.age < this.homingTime)) {
      // feindliche Raketen (seekPlayer) suchen den nächsten Jet (2P),
      // Lenkwaffen sonst ihr Gegner-Ziel
      let tgt;
      if (this.seekPlayer) {
        tgt = game.nearestPlayer(this.x, this.y);
      } else {
        tgt = nearestTarget(game, this.x, this.y);
      }
      if (tgt) {
        const cur = Math.atan2(this.vy, this.vx);
        const want = angleTo(this.x, this.y, tgt.x, tgt.y);
        const na = angleLerp(cur, want, clamp(this.homing * dt, 0, 1));
        const sp = Math.hypot(this.vx, this.vy);
        this.vx = Math.cos(na) * sp;
        this.vy = Math.sin(na) * sp;
        if (chance(0.5)) game.particles.trail(this.x, this.y, this.trailColor || '#ffd23f', 0);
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
    if (this.kind === 'rocket') { this._drawRocket(ctx); return; }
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

  // Gestreckte Rakete in Bedrohungsoptik: dunkle Hülle mit rot umrandeten
  // Kanten, Gluthof, glühend rote Spitze und heiße weiß-orange Abgasfahne
  // (Rauchspur kommt als graue Partikel aus trailColor)
  _drawRocket(ctx) {
    const a = Math.atan2(this.vy, this.vx);
    const pulse = 0.7 + 0.3 * Math.sin(this.age * 26);
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(a + Math.PI / 2);           // lokale -y = Flugrichtung
    // Gluthof um den Körper (additiv, pulsiert)
    glowCircle(ctx, 0, 0, 15, 'rgba(255,60,30,0.5)', 0.45 * pulse);
    // Abgas: rot-orange Außenfahne + weißer Kern (beides flackernd)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glowCircle(ctx, 0, 14, 8, 'rgba(255,110,40,0.9)', 0.8 * pulse);
    ctx.fillStyle = 'rgba(255,90,30,0.95)';
    poly(ctx, [[-4, 10], [4, 10], [rand(-1.5, 1.5), 12 + 7 + rand(0, 6)]]);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,235,190,0.95)';
    poly(ctx, [[-2, 10], [2, 10], [rand(-0.8, 0.8), 12 + 4 + rand(0, 4)]]);
    ctx.fill();
    ctx.restore();
    // Hülle: dunkles Gunmetall mit roter Kontur
    ctx.fillStyle = '#2b3140';
    poly(ctx, [[-4, 10], [-4, -5], [0, -12], [4, -5], [4, 10]]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,70,45,0.75)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Spitze: glühend rot
    ctx.fillStyle = '#ff3b2a';
    poly(ctx, [[-4, -5], [0, -12], [4, -5]]);
    ctx.fill();
    // Flossen: dunkles Rot
    ctx.fillStyle = '#7a1f1f';
    poly(ctx, [[-4, 3], [-8, 12], [-4, 10]]);
    ctx.fill();
    poly(ctx, [[4, 3], [8, 12], [4, 10]]);
    ctx.fill();
    ctx.restore();
  }
}

/* ============================================================
   PLAYER
   ============================================================ */
class Player {
  constructor(game, slot) {
    this.game = game;
    this.slot = slot || 1;   // 1 = P1, 2 = P2 (2-Spieler-Modus)
    // Gesperrte Jets sind nur Menü-Vorschau — der Spieler fliegt immer einen
    // freigeschalteten Jet. P2 (2P-Modus) fliegt den anderen freigeschalteten
    // Jet als P1 (getAltJet), damit beide optisch unterscheidbar sind.
    const saved = game.save && game.save.jet;
    this.skin = getJetSkin(this.slot === 2 ? getAltJet(saved) : getPlayableJet(saved));
    this.x = this.slot === 2 ? CONFIG.W / 2 + 70 : CONFIG.W / 2;
    this.y = CONFIG.H - 130;
    this.r = CONFIG.PLAYER_RADIUS;
    this.weaponLevel = 1;
    this.fireTimer = 0;
    this.missileTimer = 0;
    this.invuln = CONFIG.RESPAWN_INVULN;
    this.tilt = 0;
    this.dead = false;
    this.t = 0;
    this.wing = 0;       // geglättete Steigrate (-1..1; negativ = steigt) — reine Optik (Wildkatzen-Flügel)
    this.hp = CONFIG.PLAYER_BASE_HP;
    this.maxHp = CONFIG.PLAYER_BASE_HP;
    // Laufzeit-Status, der bisher am Game haengte — pro Spieler (2P):
    this.laserT = 0;           // Laser-Restlauf (s)
    this.laserMax = 0;         // Gesamtdauer der laufenden Laser-Aktivierung (Optik rechnet das Alter dagegen)
    this.laserAcc = 0;         // Laser-Schadens-Tick-Akkumulator
    this.shieldT = CONFIG.RESPAWN_INVULN;   // Start-Schild wie bisher (Respawn-Unverwundbarkeit)
    this.shieldMax = 0;        // Gesamtdauer der laufenden Schild-Aktivierung (0 = Respawn/Standard)
    this.shieldHitT = 0;       // Schild-Treffer-Blitz (Optik)
    this.laserSlots = 0;       // eingesammelte Laser-Slots — je Druck wird einer aufgebraucht; bei vollen Slots aktiviert der Pickup direkt
    this.shieldSlots = 0;      // eingesammelte Schild-Slots — dito
    this.criticalSpoken = false; // Funkspruch „Schild kritisch" pro Durchfall nur einmal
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
    this.bombCap = CONFIG.PICKUP_SLOTS;   // der Jet nimmt maximal PICKUP_SLOTS Bomben auf
    if (reset) {
      this.hp = this.maxHp;
      this.bombs = Math.min(this.bombStart, this.bombCap);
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
    // 2P: P2 liest die zweite Achse (Pfeile/Pad 2) und eigenen Fokus
    const two = this.slot === 2;
    const focus = two ? input.focus2 : input.focus;
    const ax = two ? input.axis2X : input.axisX;
    const ay = two ? input.axis2Y : input.axisY;
    const speed = focus ? CONFIG.PLAYER_FOCUS_SPEED : CONFIG.PLAYER_SPEED;
    const prevY = this.y;   // für die Skin-Optik: reale Vertikalbewegung messen

    if (ax || ay) {
      this.x += ax * speed * dt;
      this.y += ay * speed * dt;
      this.tilt = lerp(this.tilt, ax * 0.35, 0.2);
    } else if (input.pointerActive && !two) {
      // Pointer-Steuerung bleibt P1 vorbehalten (Maus/Touch am geteilten Schirm)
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

    // Skin-Optik (Wildkatze): reale Steigrate glätten — steigt → Flügel hoch,
    // sinkt oder steht → Flügel raus. Deckt Tastatur und Pointer gleichzeitig ab.
    const rawVy = dt > 0 ? (this.y - prevY) / dt : 0;
    this.wing = lerp(this.wing, clamp(rawVy / CONFIG.PLAYER_SPEED, -1, 1), Math.min(1, dt * 8));

    // Triebwerks-Trail in der Farbe des gewählten Jets (Position pro Skin)
    const sk = this.skin;
    if (chance(0.7)) {
      game.particles.trail(this.x - this.r * sk.dx, this.y + this.r * sk.ty, sk.trail, 90);
      game.particles.trail(this.x + this.r * sk.dx, this.y + this.r * sk.ty, sk.trail, 90);
      // Jets mit zusätzlichem inneren Düsenpaar (Donnerschlag): dort ebenfalls
      // trailen — leicht dünner, passend zu den kleineren Zentral-Flammen.
      if (sk.dxInner) {
        game.particles.trail(this.x - this.r * sk.dxInner, this.y + this.r * sk.ty, sk.trail, 90, 0.8);
        game.particles.trail(this.x + this.r * sk.dxInner, this.y + this.r * sk.ty, sk.trail, 90, 0.8);
      }
    }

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
    const spd = CONFIG.PLAYER_BULLET_SPEED;
    // Mündung = Nasenspitze des gewählten Skins, bei Tilt mitgerotiert —
    // so kommen alle Projektile bündig aus der Bugspitze (statt über die
    // halbe Zelle verteilt) und laufen wie ein Fächer daraus heraus
    const ny = this.skin.nose * this.r;
    const mx = this.x - ny * Math.sin(this.tilt);
    const my = this.y + ny * Math.cos(this.tilt);
    for (let i = 0; i < lanes; i++) {
      const norm = lanes > 1 ? (i - (lanes - 1) / 2) / ((lanes - 1) / 2) : 0;
      const ang = -Math.PI / 2 + norm * 0.12;
      game.bullets.push(new Bullet(
        mx, my,
        Math.cos(ang) * spd, Math.sin(ang) * spd,
        { friendly: true, r: 4, damage: this.bulletDamage, color: '#7df9ff', kind: 'bolt' }
      ));
    }
    SoundFX.shoot();
    game.particles.spark(mx, my, '#aef7ff');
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
    if (this.shieldT > 0) { this.shieldHitT = 0.18; return; }   // türkises Schild: kein Schaden schlägt durch
    this.hp -= amount;
    this.invuln = 0.7;
    SoundFX.hit();
    game.shake(7);
    game.particles.explosion(this.x, this.y, this.skin.spark, 10, 0.5);
    if (this.hp <= 0) { this.hp = 0; game.onPlayerDeath(this); }
  }

  draw(ctx) {
    // Blink bei Unverwundbarkeit — außer die türkise Schutzblase zeigt schon
    // (Schild-Pickup sowie Start/Respawn): dann ist die Blase das Visual, der
    // Jet selbst bleibt ruhig (wie beim Schild-Pickup). Der kleine Cyan-Ring
    // entfällt — die Schutzblase kommt jetzt aus Game._drawShield.
    const shielded = this.shieldT > 0;
    const blink = !shielded && this.invuln > 0 && Math.floor(this.t * 18) % 2 === 0;

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.tilt);
    ctx.globalAlpha = blink ? 0.35 : 1;

    // Zelle kommt vom gewählten Jet-Skin (reine Optik — Mechanik bleibt;
    // 4. Argument = Skin-Hilfswert, z. B. die Steigrate für die Wildkatze)
    this.skin.draw(ctx, this.r, this.t, this.wing);
    ctx.restore();
  }
}

/* ============================================================
   JET-SKINS — reine Optik (Hitbox, Bewegung, Effekte unverändert)
   ============================================================ */

// Skin „Falke": silberner Interceptor, Deltaflügel, cyan + orange Akzente
function drawJetFalke(ctx, r, t) {
  /* Groesse: einheitlicher Look - auf Goiso-Niveau skaliert */
  ctx.save(); ctx.scale(1.35, 1.35);
  /* --- Twin-Leitwerke (von oben: schmale, nach außen gepfeilte Spitzen) --- */
  ctx.fillStyle = '#31415e';
  ctx.strokeStyle = 'rgba(10,18,32,0.8)';
  ctx.lineWidth = 1;
  for (let s = -1; s <= 1; s += 2) {
    ctx.save();
    ctx.scale(s, 1);
    poly(ctx, [
      [r * 0.24, r * 0.45],
      [r * 0.6, r * 1.14],
      [r * 0.46, r * 1.22],
      [r * 0.22, r * 0.7],
    ]);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /* --- Hauptflügel (Pfeilflügel mit Waffengondeln) --- */
  const wingGrad = ctx.createLinearGradient(0, -r * 0.6, 0, r * 0.9);
  wingGrad.addColorStop(0, '#4c6285');
  wingGrad.addColorStop(1, '#22304a');
  for (let s = -1; s <= 1; s += 2) {
    ctx.save();
    ctx.scale(s, 1);
    ctx.fillStyle = wingGrad;
    poly(ctx, [
      [r * 0.2, -r * 0.62],  // Wurzel vorn
      [r * 1.36, r * 0.48],  // Führungskante zur Spitze
      [r * 1.5, r * 0.6],    // Flügelspitze außen
      [r * 1.4, r * 0.82],   // Flügelspitze hinten
      [r * 0.55, r * 0.8],   // Hinterkante
      [r * 0.28, r * 0.58],  // Wurzel hinten
    ]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,18,32,0.85)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Akzentlinie entlang der Führungskante
    ctx.strokeStyle = 'rgba(110,220,255,0.5)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(r * 0.3, -r * 0.5);
    ctx.lineTo(r * 1.32, r * 0.46);
    ctx.stroke();
    // Waffengondel unter dem Flügel
    ctx.fillStyle = '#1a2436';
    poly(ctx, [
      [r * 0.78, r * 0.34],
      [r * 0.92, r * 0.46],
      [r * 0.88, r * 0.66],
      [r * 0.74, r * 0.54],
    ]);
    ctx.fill();
    ctx.restore();
  }

  // Positionslichter an den Flügelspitzen
  glowCircle(ctx, -r * 1.44, r * 0.68, 4, 'rgba(120,230,255,0.9)', 0.8);
  glowCircle(ctx, r * 1.44, r * 0.68, 4, 'rgba(120,230,255,0.9)', 0.8);

  /* --- Rumpf (Metall-Verlauf, spitze Bugkappe) --- */
  const bodyGrad = ctx.createLinearGradient(-r * 0.4, 0, r * 0.4, 0);
  bodyGrad.addColorStop(0, '#7e91ad');
  bodyGrad.addColorStop(0.35, '#eef4fb');
  bodyGrad.addColorStop(0.62, '#c6d3e4');
  bodyGrad.addColorStop(1, '#5d7089');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.85);                                        // Nasenspitze
  ctx.quadraticCurveTo(r * 0.15, -r * 1.3, r * 0.2, -r * 0.68);    // rechte Bugflanke
  ctx.quadraticCurveTo(r * 0.27, r * 0.15, r * 0.34, r * 0.88);    // rechte Seite
  ctx.quadraticCurveTo(r * 0.35, r * 1.12, r * 0.13, r * 1.16);    // Heck rechts
  ctx.lineTo(-r * 0.13, r * 1.16);
  ctx.quadraticCurveTo(-r * 0.35, r * 1.12, -r * 0.34, r * 0.88);
  ctx.quadraticCurveTo(-r * 0.27, r * 0.15, -r * 0.2, -r * 0.68);
  ctx.quadraticCurveTo(-r * 0.15, -r * 1.3, 0, -r * 1.85);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(12,22,38,0.85)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  /* --- Lufteinlässe seitlich am Rumpf --- */
  ctx.fillStyle = 'rgba(18,28,46,0.95)';
  for (let s = -1; s <= 1; s += 2) {
    ctx.save();
    ctx.scale(s, 1);
    poly(ctx, [
      [r * 0.17, -r * 0.4],
      [r * 0.27, -r * 0.12],
      [r * 0.27, r * 0.38],
      [r * 0.18, r * 0.28],
    ]);
    ctx.fill();
    ctx.restore();
  }

  /* --- Cyan-Akzentlinien + Bug-Marker + Panelnaht --- */
  ctx.strokeStyle = 'rgba(90,215,255,0.75)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(r * 0.14, -r * 1.15);
  ctx.lineTo(r * 0.22, r * 0.55);
  ctx.moveTo(-r * 0.14, -r * 1.15);
  ctx.lineTo(-r * 0.22, r * 0.55);
  ctx.stroke();
  ctx.fillStyle = '#ff8a3d'; // warmer Bug-Marker wie bei Sky Force
  poly(ctx, [[0, -r * 1.8], [r * 0.08, -r * 1.48], [-r * 0.08, -r * 1.48]]);
  ctx.fill();
  ctx.strokeStyle = 'rgba(25,40,64,0.4)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-r * 0.24, r * 0.62);
  ctx.lineTo(r * 0.24, r * 0.62);
  ctx.stroke();

  /* --- Twin-Triebwerksdüsen am Heckrand: Konse ragen über den Rumpf-Hinterrand,
     die Glutkerne sitzen im Düsenaustritt (Flammen s. ganz am Ende) --- */
  for (let s = -1; s <= 1; s += 2) {
    const nx = s * r * 0.2;
    ctx.fillStyle = '#131c2c';
    ctx.beginPath();
    ctx.ellipse(nx, r * 1.1, r * 0.105, r * 0.15, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,18,32,0.8)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = 'rgba(140,230,255,0.95)';
    ctx.beginPath();
    ctx.ellipse(nx, r * 1.13, r * 0.05, r * 0.09, 0, 0, TAU);
    ctx.fill();
  }

  /* --- Cockpit: Glaskanzel mit Glanzlicht --- */
  const canGrad = ctx.createLinearGradient(0, -r * 0.95, 0, -r * 0.12);
  canGrad.addColorStop(0, '#d6f8ff');
  canGrad.addColorStop(0.45, '#41c6f2');
  canGrad.addColorStop(1, '#0d5c8c');
  ctx.fillStyle = canGrad;
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.54, r * 0.15, r * 0.42, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(8,28,48,0.7)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.05, -r * 0.7, r * 0.035, r * 0.13, -0.2, 0, TAU);
  ctx.fill();

  /* --- Twin-Afterburner: wird als letztes gezeichnet (additiv), damit Heck und
     Leitwerke die Düsenaustritte nicht verdecken — die Flammen setzen genau an
     den Düsen an und reichen r-relativ weit nach hinten. --- */
  const flameBase = r * (0.55 + Math.sin(t * 40) * 0.12);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let s = -1; s <= 1; s += 2) {
    const nx = s * r * 0.2;
    const fy = r * 1.22;   // Ansatz am Düsenaustritt
    const len = flameBase;
    const fg = ctx.createLinearGradient(0, fy, 0, fy + len);
    fg.addColorStop(0, 'rgba(235,250,255,0.95)');
    fg.addColorStop(0.35, 'rgba(90,210,255,0.6)');
    fg.addColorStop(1, 'rgba(40,140,255,0)');
    ctx.fillStyle = fg;
    poly(ctx, [
      [nx - r * 0.1, fy],
      [nx + r * 0.1, fy],
      [nx + r * 0.045, fy + len * 0.55],
      [nx, fy + len],
      [nx - r * 0.045, fy + len * 0.55],
    ]);
    ctx.fill();
    /* weißer Kern */
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    poly(ctx, [
      [nx - r * 0.045, fy],
      [nx + r * 0.045, fy],
      [nx, fy + len * 0.5],
    ]);
    ctx.fill();
    /* Glühen am Düsenaustritt */
    glowCircle(ctx, nx, fy, r * 0.3, 'rgba(110,220,255,0.5)', 0.7);
  }
  ctx.restore();

  ctx.restore();
}

// Skin „Nachtschatten": Tarnkappen-Jäger — facettierter Graphit-Rumpf,
// verschmolzene Deltaflügel, W-Heck, neon-cyan-leuchtende Kanten
function drawJetNachtschatten(ctx, r, t) {
  /* Groesse: einheitlicher Look - auf Goiso-Niveau skaliert */
  ctx.save(); ctx.scale(1.42, 1.42);
  /* Facettierter Rumpf mit verschmolzenen Flügeln (W-Heck) */
  const bodyGrad = ctx.createLinearGradient(-r, -r, r, r);
  bodyGrad.addColorStop(0, '#2e3850');
  bodyGrad.addColorStop(0.5, '#161c2c');
  bodyGrad.addColorStop(1, '#0b0f1a');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.72);
  ctx.lineTo(r * 0.3, -r * 0.72);
  ctx.lineTo(r * 1.45, r * 0.5);
  ctx.lineTo(r * 1.5, r * 0.68);
  ctx.lineTo(r * 0.62, r * 0.78);
  ctx.lineTo(r * 0.8, r * 1.08);
  ctx.lineTo(r * 0.32, r * 0.92);
  ctx.lineTo(r * 0.24, r * 1.12);
  ctx.lineTo(0, r * 0.96);
  ctx.lineTo(-r * 0.24, r * 1.12);
  ctx.lineTo(-r * 0.32, r * 0.92);
  ctx.lineTo(-r * 0.8, r * 1.08);
  ctx.lineTo(-r * 0.62, r * 0.78);
  ctx.lineTo(-r * 1.5, r * 0.68);
  ctx.lineTo(-r * 1.45, r * 0.5);
  ctx.lineTo(-r * 0.3, -r * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = 1;
  ctx.stroke();

  /* Neon-Kanten entlang Bugkanten und Chin-Linien */
  ctx.strokeStyle = 'rgba(69,224,255,0.75)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.72);
  ctx.lineTo(r * 0.3, -r * 0.72);
  ctx.lineTo(r * 1.45, r * 0.5);
  ctx.moveTo(0, -r * 1.72);
  ctx.lineTo(-r * 0.3, -r * 0.72);
  ctx.lineTo(-r * 1.45, r * 0.5);
  ctx.stroke();

  /* Facetten-Panelungen */
  ctx.strokeStyle = 'rgba(110,140,190,0.3)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(r * 0.3, -r * 0.72); ctx.lineTo(r * 0.24, r * 0.9);
  ctx.moveTo(-r * 0.3, -r * 0.72); ctx.lineTo(-r * 0.24, r * 0.9);
  ctx.moveTo(r * 0.62, r * 0.78); ctx.lineTo(r * 0.32, r * 0.92);
  ctx.moveTo(-r * 0.62, r * 0.78); ctx.lineTo(-r * 0.32, r * 0.92);
  ctx.stroke();

  /* Eckiges Cockpit (dunkles Glas, cyan umrandet) */
  ctx.fillStyle = '#07222e';
  poly(ctx, [
    [0, -r * 1.05],
    [r * 0.13, -r * 0.62],
    [0, -r * 0.38],
    [-r * 0.13, -r * 0.62],
  ]);
  ctx.fill();
  ctx.strokeStyle = 'rgba(69,224,255,0.8)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = 'rgba(160,240,255,0.5)';
  poly(ctx, [
    [0, -r * 0.98],
    [r * 0.05, -r * 0.66],
    [0, -r * 0.55],
  ]);
  ctx.fill();

  /* Kennung AWA in Weiß quer über den Rumpf */
  ctx.save();
  ctx.font = '900 ' + (r * 0.5) + 'px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255,255,255,0.96)';
  ctx.fillText('AWA', 0, r * 0.3);
  ctx.restore();

  /* Eckige Düsen mit Glut — am Heckrand: Konse ragen über den Rumpf-Hinterrand,
     die Kerne sitzen im Düsenaustritt (Flammen s. ganz am Ende) */
  for (let s = -1; s <= 1; s += 2) {
    const nx = s * r * 0.22;
    ctx.fillStyle = '#05070d';
    poly(ctx, [
      [nx - r * 0.1, r * 0.95],
      [nx + r * 0.1, r * 0.95],
      [nx + r * 0.075, r * 1.16],
      [nx - r * 0.075, r * 1.16],
    ]);
    ctx.fill();
    ctx.fillStyle = 'rgba(120,225,255,0.9)';
    poly(ctx, [
      [nx - r * 0.05, r * 0.99],
      [nx + r * 0.05, r * 0.99],
      [nx, r * 1.14],
    ]);
    ctx.fill();
  }

  /* Kurze, scharfe Afterburner: als letztes gezeichnet (additiv), damit das W-Heck
     die Düsenaustritte nicht verdecken — die Flammen setzen genau an den Düsen an. */
  const flameBase = r * (0.42 + Math.sin(t * 40) * 0.1);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let s = -1; s <= 1; s += 2) {
    const nx = s * r * 0.22;
    const fy = r * 1.14;   // Ansatz am Düsenaustritt
    const fg = ctx.createLinearGradient(0, fy, 0, fy + flameBase);
    fg.addColorStop(0, 'rgba(235,252,255,0.95)');
    fg.addColorStop(0.45, 'rgba(80,205,255,0.55)');
    fg.addColorStop(1, 'rgba(30,120,255,0)');
    ctx.fillStyle = fg;
    poly(ctx, [
      [nx - r * 0.07, fy],
      [nx + r * 0.07, fy],
      [nx, fy + flameBase],
    ]);
    ctx.fill();
    /* weißer Kern */
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    poly(ctx, [
      [nx - r * 0.03, fy],
      [nx + r * 0.03, fy],
      [nx, fy + flameBase * 0.5],
    ]);
    ctx.fill();
    /* Glühen am Düsenaustritt */
    glowCircle(ctx, nx, fy, r * 0.26, 'rgba(80,210,255,0.5)', 0.7);
  }
  ctx.restore();

  ctx.restore();
}

// Skin „Medi": Rennsport-Look — weiße Zelle, rote Streifen, Canards,
// bernsteinfarbene Kanzel, warme Flammen
function drawJetMedi(ctx, r, t) {
  /* Groesse: einheitlicher Look - auf Goiso-Niveau skaliert */
  ctx.save(); ctx.scale(1.35, 1.35);
  /* Hauptflügel (weit gepfeilt, rot gesäumte Bugkanten) */
  for (let s = -1; s <= 1; s += 2) {
    ctx.save();
    ctx.scale(s, 1);
    ctx.fillStyle = '#e8edf5';
    poly(ctx, [
      [r * 0.2, -r * 0.1],
      [r * 1.42, r * 0.82],
      [r * 1.48, r * 0.98],
      [r * 0.5, r * 0.95],
      [r * 0.24, r * 0.68],
    ]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,40,60,0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = '#ff4757';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(r * 0.22, -r * 0.08);
    ctx.lineTo(r * 1.4, r * 0.82);
    ctx.stroke();
    /* Flügelspitzen-Kabinen (rot) */
    ctx.fillStyle = '#ff4757';
    poly(ctx, [
      [r * 1.36, r * 0.76],
      [r * 1.52, r * 0.9],
      [r * 1.44, r * 1.02],
      [r * 1.3, r * 0.9],
    ]);
    ctx.fill();
    ctx.restore();
  }

  /* Canards (kleine Vorderflügel) */
  for (let s = -1; s <= 1; s += 2) {
    ctx.save();
    ctx.scale(s, 1);
    ctx.fillStyle = '#f4f7fc';
    poly(ctx, [
      [r * 0.16, -r * 0.95],
      [r * 0.72, -r * 0.5],
      [r * 0.66, -r * 0.36],
      [r * 0.18, -r * 0.5],
    ]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,40,60,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  /* Schlanke weiße Zelle */
  const bodyGrad = ctx.createLinearGradient(-r * 0.35, 0, r * 0.35, 0);
  bodyGrad.addColorStop(0, '#c3cddc');
  bodyGrad.addColorStop(0.4, '#ffffff');
  bodyGrad.addColorStop(0.7, '#e6ebf3');
  bodyGrad.addColorStop(1, '#98a5b8');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.88);
  ctx.quadraticCurveTo(r * 0.14, -r * 1.3, r * 0.18, -r * 0.7);
  ctx.quadraticCurveTo(r * 0.24, r * 0.2, r * 0.3, r * 0.9);
  ctx.quadraticCurveTo(r * 0.3, r * 1.12, r * 0.12, r * 1.14);
  ctx.lineTo(-r * 0.12, r * 1.14);
  ctx.quadraticCurveTo(-r * 0.3, r * 1.12, -r * 0.3, r * 0.9);
  ctx.quadraticCurveTo(-r * 0.24, r * 0.2, -r * 0.18, -r * 0.7);
  ctx.quadraticCurveTo(-r * 0.14, -r * 1.3, 0, -r * 1.88);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,50,70,0.55)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  /* Rote Bugkappe */
  ctx.fillStyle = '#ff4757';
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.88);
  ctx.quadraticCurveTo(r * 0.1, -r * 1.55, r * 0.12, -r * 1.35);
  ctx.lineTo(-r * 0.12, -r * 1.35);
  ctx.quadraticCurveTo(-r * 0.1, -r * 1.55, 0, -r * 1.88);
  ctx.closePath();
  ctx.fill();

  /* Rennstreifen (doppelt, rot) */
  ctx.strokeStyle = '#ff4757';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(r * 0.06, -r * 1.2);
  ctx.lineTo(r * 0.1, r * 0.85);
  ctx.moveTo(-r * 0.06, -r * 1.2);
  ctx.lineTo(-r * 0.1, r * 0.85);
  ctx.stroke();

  /* Bernstein-Cockpit */
  const canGrad = ctx.createLinearGradient(0, -r * 1.0, 0, -r * 0.25);
  canGrad.addColorStop(0, '#ffe3ae');
  canGrad.addColorStop(0.5, '#ff9a3c');
  canGrad.addColorStop(1, '#a34a12');
  ctx.fillStyle = canGrad;
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.62, r * 0.13, r * 0.38, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,40,10,0.6)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.04, -r * 0.78, r * 0.03, r * 0.12, -0.2, 0, TAU);
  ctx.fill();

  /* Düsen (warme Glut) am Heckrand: Konse ragen über den Rumpf-Hinterrand,
     die Kerne sitzen im Düsenaustritt (Flammen s. ganz am Ende) */
  for (let s = -1; s <= 1; s += 2) {
    const nx = s * r * 0.18;
    ctx.fillStyle = '#2a2118';
    ctx.beginPath();
    ctx.ellipse(nx, r * 1.08, r * 0.095, r * 0.14, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,50,70,0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,190,110,0.95)';
    ctx.beginPath();
    ctx.ellipse(nx, r * 1.11, r * 0.048, r * 0.085, 0, 0, TAU);
    ctx.fill();
  }

  /* Warme Zwilling-Flammen: als letztes gezeichnet (additiv), damit Heck und
     Streifen die Düsenaustritte nicht verdecken — die Flammen setzen genau an
     den Düsen an und reichen r-relativ weit nach hinten. */
  const flameBase = r * (0.55 + Math.sin(t * 40) * 0.12);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let s = -1; s <= 1; s += 2) {
    const nx = s * r * 0.18;
    const fy = r * 1.2;   // Ansatz am Düsenaustritt
    const len = flameBase;
    const fg = ctx.createLinearGradient(0, fy, 0, fy + len);
    fg.addColorStop(0, 'rgba(255,244,220,0.95)');
    fg.addColorStop(0.4, 'rgba(255,150,60,0.6)');
    fg.addColorStop(1, 'rgba(255,80,30,0)');
    ctx.fillStyle = fg;
    poly(ctx, [
      [nx - r * 0.09, fy],
      [nx + r * 0.09, fy],
      [nx + r * 0.04, fy + len * 0.55],
      [nx, fy + len],
      [nx - r * 0.04, fy + len * 0.55],
    ]);
    ctx.fill();
    /* weißer Kern */
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    poly(ctx, [
      [nx - r * 0.04, fy],
      [nx + r * 0.04, fy],
      [nx, fy + len * 0.5],
    ]);
    ctx.fill();
    /* Glühen am Düsenaustritt */
    glowCircle(ctx, nx, fy, r * 0.28, 'rgba(255,160,70,0.5)', 0.7);
  }
  ctx.restore();

  ctx.restore();
}

// Skin „Donnerschlag": Twin-Boom-Schwergewicht — zwei Außenbord-Triebwerke,
// vier Düsen, Stahl-Teal mit goldenen Akzenten
function drawJetDonnerschlag(ctx, r, t) {
  /* Groesse: einheitlicher Look - auf Goiso-Niveau skaliert */
  ctx.save(); ctx.scale(1.55, 1.55);
  /* Breiter Tragflügel (leicht gepfeilt) */
  const wingGrad = ctx.createLinearGradient(0, -r * 0.4, 0, r * 0.9);
  wingGrad.addColorStop(0, '#3d8a8a');
  wingGrad.addColorStop(1, '#1c4a55');
  ctx.fillStyle = wingGrad;
  ctx.strokeStyle = 'rgba(8,25,30,0.7)';
  ctx.lineWidth = 1;
  for (let s = -1; s <= 1; s += 2) {
    ctx.save();
    ctx.scale(s, 1);
    poly(ctx, [
      [r * 0.2, -r * 0.35],
      [r * 1.02, r * 0.05],
      [r * 1.05, r * 0.7],
      [r * 0.3, r * 0.9],
    ]);
    ctx.fill();
    ctx.stroke();
    /* Goldene Bugkantenlinie */
    ctx.strokeStyle = 'rgba(255,209,102,0.8)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(r * 0.24, -r * 0.3);
    ctx.lineTo(r * 0.98, r * 0.08);
    ctx.stroke();
    ctx.restore();
  }

  /* Zwei Außenbord-Triebwerke (Booms) */
  for (let s = -1; s <= 1; s += 2) {
    const bx = s * r * 0.8;
    const boomGrad = ctx.createLinearGradient(bx - r * 0.18, 0, bx + r * 0.18, 0);
    boomGrad.addColorStop(0, '#2c6b70');
    boomGrad.addColorStop(0.45, '#57a8a4');
    boomGrad.addColorStop(1, '#173f4a');
    ctx.fillStyle = boomGrad;
    ctx.beginPath();
    ctx.ellipse(bx, r * 0.25, r * 0.17, r * 0.95, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(8,25,30,0.7)';
    ctx.lineWidth = 1;
    ctx.stroke();
    /* Lufteinlass mit Goldring (vorn) */
    ctx.fillStyle = '#0d2229';
    ctx.beginPath();
    ctx.ellipse(bx, -r * 0.52, r * 0.1, r * 0.16, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(bx, -r * 0.52, r * 0.1, r * 0.16, 0, 0, TAU);
    ctx.stroke();
    /* Düse (hinten): ragt über das Boom-Ende hinaus, Kern im Austritt */
    ctx.fillStyle = '#0a1a20';
    ctx.beginPath();
    ctx.ellipse(bx, r * 1.14, r * 0.11, r * 0.15, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(8,25,30,0.7)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,220,130,0.95)';
    ctx.beginPath();
    ctx.ellipse(bx, r * 1.17, r * 0.055, r * 0.085, 0, 0, TAU);
    ctx.fill();
  }

  /* Zentralrumpf (Nacelle) */
  const nacGrad = ctx.createLinearGradient(-r * 0.3, 0, r * 0.3, 0);
  nacGrad.addColorStop(0, '#255a63');
  nacGrad.addColorStop(0.4, '#4f9a97');
  nacGrad.addColorStop(1, '#143842');
  ctx.fillStyle = nacGrad;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.55);
  ctx.quadraticCurveTo(r * 0.24, -r * 1.2, r * 0.26, -r * 0.5);
  ctx.quadraticCurveTo(r * 0.3, r * 0.4, r * 0.24, r * 1.0);
  ctx.quadraticCurveTo(r * 0.2, r * 1.18, 0, r * 1.18);
  ctx.quadraticCurveTo(-r * 0.2, r * 1.18, -r * 0.24, r * 1.0);
  ctx.quadraticCurveTo(-r * 0.3, r * 0.4, -r * 0.26, -r * 0.5);
  ctx.quadraticCurveTo(-r * 0.24, -r * 1.2, 0, -r * 1.55);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(8,25,30,0.75)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  /* Goldene Bugspitze */
  ctx.fillStyle = '#ffd166';
  poly(ctx, [[0, -r * 1.55], [r * 0.09, -r * 1.28], [-r * 0.09, -r * 1.28]]);
  ctx.fill();

  /* Breites Cockpit */
  const canGrad = ctx.createLinearGradient(0, -r * 1.05, 0, -r * 0.35);
  canGrad.addColorStop(0, '#d8fbff');
  canGrad.addColorStop(0.5, '#3fc0d8');
  canGrad.addColorStop(1, '#0c4f60');
  ctx.fillStyle = canGrad;
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.7, r * 0.17, r * 0.35, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(6,30,40,0.65)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.055, -r * 0.84, r * 0.04, r * 0.12, -0.2, 0, TAU);
  ctx.fill();

  /* Kleine zentrale Düsen: ragen über das Nacelle-Ende hinaus */
  for (let s = -1; s <= 1; s += 2) {
    ctx.fillStyle = '#0a1a20';
    ctx.beginPath();
    ctx.ellipse(s * r * 0.13, r * 1.12, r * 0.065, r * 0.12, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(8,25,30,0.7)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,220,130,0.9)';
    ctx.beginPath();
    ctx.ellipse(s * r * 0.13, r * 1.145, r * 0.032, r * 0.065, 0, 0, TAU);
    ctx.fill();
  }

  /* Vier Flammen: 2 große (Außenbord) + 2 kleine (Zentrale) — als letztes
     gezeichnet (additiv), damit Booms und Nacelle die Düsenaustritte nicht
     verdecken; die Flammen setzen genau an den Düsen an (r-relativ). */
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const plumes = [
    { x: -r * 0.8, fy: r * 1.26, w: r * 0.11, len: r * (0.6 + Math.sin(t * 40) * 0.12) },
    { x: r * 0.8, fy: r * 1.26, w: r * 0.11, len: r * (0.6 + Math.sin(t * 40) * 0.12) },
    { x: -r * 0.13, fy: r * 1.22, w: r * 0.065, len: r * (0.42 + Math.sin(t * 40) * 0.1) },
    { x: r * 0.13, fy: r * 1.22, w: r * 0.065, len: r * (0.42 + Math.sin(t * 40) * 0.1) },
  ];
  for (let i = 0; i < plumes.length; i++) {
    const p = plumes[i];
    const fg = ctx.createLinearGradient(0, p.fy, 0, p.fy + p.len);
    fg.addColorStop(0, 'rgba(255,246,220,0.95)');
    fg.addColorStop(0.45, 'rgba(255,205,90,0.55)');
    fg.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.fillStyle = fg;
    poly(ctx, [
      [p.x - p.w, p.fy],
      [p.x + p.w, p.fy],
      [p.x, p.fy + p.len],
    ]);
    ctx.fill();
    /* weißer Kern */
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    poly(ctx, [
      [p.x - p.w * 0.4, p.fy],
      [p.x + p.w * 0.4, p.fy],
      [p.x, p.fy + p.len * 0.5],
    ]);
    ctx.fill();
    /* Glühen am Düsenaustritt */
    glowCircle(ctx, p.x, p.fy, p.w * 2.6, 'rgba(255,200,90,0.5)', 0.7);
  }
  ctx.restore();

  ctx.restore();
}

// Skin „Wildkatze": Nachbau des F-14 Tomcat — marinebasierter Interceptor
// mit schwenkbaren Doppelflügeln (im Spiel folgt die Stellung der Steigrate),
// gebürstete Aluminium-Zelle, gekappte Twin-Tails, warme Afterburner,
// Positionslichter rot links / grün rechts
function drawJetWildkatze(ctx, r, t, wing) {
  // SVG-Vorlage (128×150, Ursprung = Rumpfmitte auf Höhe der Flügel-Dreh-
  // punkte): alle Werte unten sind SVG-Einheiten, u() rechnet sie auf r um.
  // Skalierung /31 (war /37): Wildkatze auf Goiso-Größe vergrößert (~+19%).
  const u = (v) => v * r / 31;

  /* --- Afterburner (warm, liegen hinter allem) --- */
  const flame = u(15 + Math.sin(t * 40) * 5);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let s = -1; s <= 1; s += 2) {
    const nx = u(s * 8);
    const y0 = u(47);
    const fg = ctx.createLinearGradient(0, y0, 0, y0 + flame + u(7));
    fg.addColorStop(0, 'rgba(255,226,150,0.95)');
    fg.addColorStop(0.45, 'rgba(255,140,50,0.55)');
    fg.addColorStop(1, 'rgba(255,61,0,0)');
    ctx.fillStyle = fg;
    poly(ctx, [
      [nx - u(4), y0],
      [nx + u(4), y0],
      [nx, y0 + flame + u(7)],
    ]);
    ctx.fill();
  }
  ctx.restore();

  /* --- Schwenkbare Hauptflügel ---
     Im Spiel (wing geliefert): Steigen klappt die Flügel hoch (58°),
     Sinken und Stillstand fahren sie aus (22°). wing kommt vom Player
     bereits geglättet. In der Menü-Vorschau (kein wing) pendeln sie ruhig. */
  let sweepDeg;
  if (wing == null) {
    sweepDeg = 40 + 18 * Math.sin(t * 0.9);        // Vorschau: ruhiges Pendeln 22°↔58°
  } else {
    sweepDeg = 22 + 36 * clamp(-wing, 0, 1);       // 0 = ausgefahren … 1 = hochgeklappt
  }
  const sweep = sweepDeg * Math.PI / 180;
  const cosS = Math.cos(sweep), sinS = Math.sin(sweep);
  const wingGrad = ctx.createLinearGradient(0, u(-20), 0, u(52));
  wingGrad.addColorStop(0, '#9aa7b0');
  wingGrad.addColorStop(1, '#4d5a64');
  for (let s = -1; s <= 1; s += 2) {
    // Flügelachse (hinten/außen) und Vorwärts-Lot (Richtung Vorderkante)
    const dirX = s * cosS, dirY = sinS;
    const leX = s * sinS, leY = -cosS;
    const tipX = s * 6 + dirX * 54, tipY = dirY * 54;
    const le1X = tipX + leX * 5, le1Y = tipY + leY * 5;   // Flügelspitze vorn
    const le2X = tipX - leX * 5, le2Y = tipY - leY * 5;   // Flügelspitze hinten
    ctx.fillStyle = wingGrad;
    poly(ctx, [
      [u(s * 6), u(-17)],                                 // Wurzel vorn
      [u(le1X), u(le1Y)],
      [u(le2X), u(le2Y)],
      [u(s * 6), u(17)],                                  // Wurzel hinten
    ]);
    ctx.fill();
    ctx.strokeStyle = '#2b333a';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Glove Vane: fester Flügelhandschuh an der Vorderkante
    ctx.fillStyle = '#66727c';
    poly(ctx, [
      [u(s * 6), u(-19)],
      [u(s * 24), u(-3)],
      [u(s * 22), u(1)],
      [u(s * 6), u(-9)],
    ]);
    ctx.fill();
    ctx.lineWidth = 0.8;
    ctx.stroke();
    // Positionslicht an der Spitze (rot links / grün rechts) — folgt derstellung
    glowCircle(ctx, u(tipX), u(tipY), 4,
      s < 0 ? 'rgba(255,59,48,0.9)' : 'rgba(52,199,89,0.9)', 0.8);
  }

  /* --- Rumpf (gebürstetes Aluminium, schlanke Zelle) --- */
  const fuseGrad = ctx.createLinearGradient(u(-7), 0, u(7), 0);
  fuseGrad.addColorStop(0, '#4a5560');
  fuseGrad.addColorStop(0.45, '#aebac2');
  fuseGrad.addColorStop(0.55, '#c2ccd2');
  fuseGrad.addColorStop(1, '#4a5560');
  ctx.fillStyle = fuseGrad;
  ctx.beginPath();
  ctx.moveTo(0, u(-65));                                            // Nasenspitze
  ctx.bezierCurveTo(u(-3), u(-53), u(-5), u(-39), u(-5), u(-25));   // linke Bugflanke
  ctx.lineTo(u(-7), u(9));
  ctx.quadraticCurveTo(u(-5), u(33), 0, u(41));                     // Heck
  ctx.quadraticCurveTo(u(5), u(33), u(7), u(9));
  ctx.lineTo(u(5), u(-25));
  ctx.bezierCurveTo(u(5), u(-39), u(3), u(-53), 0, u(-65));
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#2b333a';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  /* --- LERX (Führungskanten-Verlängerung) --- */
  for (let s = -1; s <= 1; s += 2) {
    ctx.fillStyle = '#5b6872';
    poly(ctx, [
      [u(s * 5), u(-29)],
      [u(s * 14), u(-11)],
      [u(s * 6), u(-5)],
    ]);
    ctx.fill();
    ctx.strokeStyle = '#2b333a';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  /* --- Radom (dunkle Nase) + Probebalken --- */
  ctx.fillStyle = '#2b3238';
  poly(ctx, [[0, u(-65)], [u(-3), u(-51)], [u(3), u(-51)]]);
  ctx.fill();
  ctx.strokeStyle = '#c9d2d8';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, u(-69));
  ctx.lineTo(0, u(-63));
  ctx.stroke();

  /* --- Cockpit (Glas mit Rahmen + Reflex) --- */
  const glassGrad = ctx.createLinearGradient(0, u(-45), 0, u(-26));
  glassGrad.addColorStop(0, 'rgba(159,216,230,0.9)');
  glassGrad.addColorStop(1, 'rgba(18,60,72,0.95)');
  ctx.fillStyle = glassGrad;
  ctx.beginPath();
  ctx.ellipse(0, u(-35.5), u(5), u(9.5), 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#1c2126';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.strokeStyle = '#39434b';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(u(-4), u(-43));
  ctx.lineTo(u(4), u(-43));
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(u(-2), u(-40), u(1.6), u(3), 0, 0, TAU);
  ctx.fill();

  /* --- Seitliche Lufteinlässe --- */
  for (let s = -1; s <= 1; s += 2) {
    ctx.fillStyle = '#39434b';
    poly(ctx, [
      [u(s * 13), u(-7)],
      [u(s * 6), u(-7)],
      [u(s * 6), u(19)],
      [u(s * 11), u(19)],
    ]);
    ctx.fill();
    ctx.strokeStyle = '#2b333a';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = 'rgba(18,24,29,0.6)';
    ctx.fillRect(s > 0 ? u(7) : u(-12), u(-5), u(5), u(22));
  }

  /* --- Gekappte Twin-Tails --- */
  const tailGrad = ctx.createLinearGradient(0, u(23), 0, u(49));
  tailGrad.addColorStop(0, '#8b98a2');
  tailGrad.addColorStop(1, '#525f69');
  for (let s = -1; s <= 1; s += 2) {
    ctx.fillStyle = tailGrad;
    poly(ctx, [
      [u(s * 10), u(23)],
      [u(s * 20), u(35)],
      [u(s * 20), u(49)],
      [u(s * 12), u(45)],
      [u(s * 8), u(31)],
    ]);
    ctx.fill();
    ctx.strokeStyle = '#2b333a';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Laterne auf der Leitwerkkappe
    glowCircle(ctx, u(s * 18), u(34), 3.5,
      s < 0 ? 'rgba(255,59,48,0.9)' : 'rgba(52,199,89,0.9)', 0.8);
  }

  /* --- Triebwerksdüsen (heat-stained Ringe) + Glut --- */
  for (let s = -1; s <= 1; s += 2) {
    const nx = u(s * 8), ny = u(45);
    const ng = ctx.createRadialGradient(nx, ny, 0, nx, ny, u(4.5));
    ng.addColorStop(0, '#3b3b3b');
    ng.addColorStop(0.78, '#8a6b4a');
    ng.addColorStop(1, '#2a2a2a');
    ctx.fillStyle = ng;
    ctx.beginPath(); ctx.arc(nx, ny, u(4.5), 0, TAU); ctx.fill();
    ctx.strokeStyle = '#2b333a';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = '#6b5638';
    ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.arc(nx, ny, u(3), 0, TAU); ctx.stroke();
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath(); ctx.arc(nx, ny, u(1.8), 0, TAU); ctx.fill();
    glowCircle(ctx, nx, ny, r * 0.3, 'rgba(255,150,60,0.4)', 0.55);
  }

  /* --- Panel-Linien & Nieten --- */
  ctx.save();
  ctx.globalAlpha = 0.8;
  ctx.strokeStyle = '#4d5a64';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(u(-5), u(-19)); ctx.lineTo(u(5), u(-19));
  ctx.moveTo(u(-5), u(1));   ctx.lineTo(u(5), u(1));
  ctx.moveTo(u(-5), u(21));  ctx.lineTo(u(5), u(21));
  ctx.moveTo(0, u(-51));     ctx.lineTo(0, u(39));
  ctx.stroke();
  ctx.fillStyle = '#2b333a';
  const rivets = [[-3, 9], [3, 9], [-3, 29], [3, 29]];
  for (let i = 0; i < rivets.length; i++) {
    ctx.beginPath();
    ctx.arc(u(rivets[i][0]), u(rivets[i][1]), u(0.9), 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

// Skin „Dreizack”: Drei-Triebwerks-Interceptor mit kaltem Plasma-Antrieb —
// ein zentrales und zwei Außen-Triebwerke mit ordentlich Power
// (bläulich-weiße Plasmflammen), Positionslichter blinkend
// blau am linken / rot am rechten Flügel (Lauflicht-Effekt).
function drawJetDreizack(ctx, r, t, wing) {
  /* Groesse: einheitlicher Look - auf Goiso-Niveau skaliert */
  ctx.save(); ctx.scale(1.45, 1.45);
  /* --- Triebwerke (zentral + 2 außen): für Flammen und Düsen --- */
  const engines = [
    { x: 0,          y: r * 1.1,   w: r * 0.15,  power: 1.0 },
    { x: -r * 0.34,  y: r * 1.06,  w: r * 0.12,  power: 0.85 },
    { x: r * 0.34,   y: r * 1.06,  w: r * 0.12,  power: 0.85 },
  ];

  /* --- Flügel (scharf gepfeilt, dunkles Stahlblau) --- */
  const wingGrad = ctx.createLinearGradient(0, -r * 0.4, 0, r * 0.75);
  wingGrad.addColorStop(0, '#3c4c7c');
  wingGrad.addColorStop(1, '#1a2144');
  for (let s = -1; s <= 1; s += 2) {
    ctx.save();
    ctx.scale(s, 1);
    ctx.fillStyle = wingGrad;
    poly(ctx, [
      [r * 0.14, -r * 0.42],   // Wurzel vorn
      [r * 1.16, r * 0.38],    // Spitze vorn
      [r * 1.2, r * 0.58],     // Spitze hinten
      [r * 0.26, r * 0.66],    // Wurzel hinten
    ]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(8,12,30,0.75)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Helle Kantenlinie (Akzent)
    ctx.strokeStyle = 'rgba(130,180,255,0.45)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(r * 0.18, -r * 0.36);
    ctx.lineTo(r * 1.12, r * 0.38);
    ctx.stroke();
    ctx.restore();
  }

  /* --- Blinkende Positionslichter: blau links, rot rechts (Lauflicht) --- */
  const lamps = [
    [0.42, 0.0],
    [0.68, 0.2],
    [0.94, 0.42],
  ];
  for (let s = -1; s <= 1; s += 2) {
    const cr = s < 0 ? 90 : 255;   // links blau, rechts rot
    const cg = s < 0 ? 170 : 70;
    const cb = s < 0 ? 255 : 70;
    for (let i = 0; i < lamps.length; i++) {
      const lx = s * r * lamps[i][0];
      const ly = r * lamps[i][1];
      // Lauflicht: helle Welle wandert vom Rumpf zur Flügelspitze
      const on = Math.sin(t * 7 - i * 1.25) > -0.15 ? 1 : 0.12;
      glowCircle(ctx, lx, ly, r * 0.11,
        'rgba(' + cr + ',' + cg + ',' + cb + ',' + (0.85 * on) + ')', on);
      ctx.fillStyle = 'rgba(255,255,255,' + (0.95 * on) + ')';
      ctx.beginPath();
      ctx.arc(lx, ly, r * 0.03, 0, TAU);
      ctx.fill();
    }
  }

  /* --- Rumpf (schlanke Zelle, hinten verbreitert für 3 Düsen) --- */
  const fuseGrad = ctx.createLinearGradient(-r * 0.3, 0, r * 0.3, 0);
  fuseGrad.addColorStop(0, '#161c3a');
  fuseGrad.addColorStop(0.5, '#3a4a7d');
  fuseGrad.addColorStop(1, '#161c3a');
  ctx.fillStyle = fuseGrad;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.75);                                          // Nasenspitze
  ctx.bezierCurveTo(-r*0.07, -r*1.45, -r*0.15, -r*1.05, -r*0.17, -r*0.55);
  ctx.lineTo(-r*0.26, r*0.45);                                       // linke Hinterkante
  ctx.quadraticCurveTo(-r*0.5, r*0.72, -r*0.5, r*0.98);              // Bremsfall hinten
  ctx.quadraticCurveTo(-r*0.5, r*1.16, -r*0.22, r*1.16);             // hinten links
  ctx.lineTo(r*0.22, r*1.16);                                        // hinten Mitte
  ctx.quadraticCurveTo(r*0.5, r*1.16, r*0.5, r*0.98);                // hinten rechts
  ctx.quadraticCurveTo(r*0.5, r*0.72, r*0.26, r*0.45);               // rechte Hinterkante
  ctx.lineTo(r*0.17, -r*0.55);
  ctx.bezierCurveTo(r*0.15, -r*1.05, r*0.07, -r*1.45, 0, -r*1.75);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(8,12,30,0.8)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  /* --- Radom (dunkle Nasenspitze) + Probebalken --- */
  ctx.fillStyle = '#0d1128';
  poly(ctx, [[0, -r * 1.75], [-r * 0.06, -r * 1.45], [r * 0.06, -r * 1.45]]);
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,200,255,0.7)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.82);
  ctx.lineTo(0, -r * 1.72);
  ctx.stroke();

  /* --- Cockpit (verglast, blaue Reflex) --- */
  const canGrad = ctx.createLinearGradient(0, -r * 1.15, 0, -r * 0.5);
  canGrad.addColorStop(0, 'rgba(175,225,255,0.92)');
  canGrad.addColorStop(1, 'rgba(18,48,92,0.95)');
  ctx.fillStyle = canGrad;
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.82, r * 0.13, r * 0.32, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(8,18,40,0.7)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.045, -r * 0.94, r * 0.035, r * 0.1, -0.2, 0, TAU);
  ctx.fill();

  /* --- Drei Triebwerksdüsen (leuchtende Plasmakerne + Ringe) --- */
  for (let i = 0; i < engines.length; i++) {
    const e = engines[i];
    const nr = e.w;
    const ring = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, nr * 1.4);
    ring.addColorStop(0, '#0a0e22');
    ring.addColorStop(0.72, '#2c3a68');
    ring.addColorStop(1, '#141a38');
    ctx.fillStyle = ring;
    ctx.beginPath();
    ctx.ellipse(e.x, e.y, nr * 1.2, nr * 1.35, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(130,180,255,0.6)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    // Glühender Plasmakern
    ctx.fillStyle = 'rgba(200,232,255,0.95)';
    ctx.beginPath();
    ctx.ellipse(e.x, e.y, nr * 0.55, nr * 0.62, 0, 0, TAU);
    ctx.fill();
    glowCircle(ctx, e.x, e.y, nr * 2.4, 'rgba(120,185,255,0.5)', 0.75);
  }

  /* --- Panel-Linien (Detail) --- */
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = '#4a5a8c';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(-r * 0.15, -r * 0.3); ctx.lineTo(r * 0.15, -r * 0.3);
  ctx.moveTo(-r * 0.17, r * 0.2);  ctx.lineTo(r * 0.17, r * 0.2);
  ctx.moveTo(0, -r * 1.4);         ctx.lineTo(0, r * 0.9);
  ctx.stroke();
  ctx.restore();

  /* --- Afterburner: drei kräftige Plasmflammen — als letztes gezeichnet
     (additiv), damit die Düsenringe die helle Kern-Partie nicht verdecken;
     die Flammen setzen an den Düsenaustritten an und flackern r-relativ. --- */
  const flameBase = r * (0.5 + Math.sin(t * 40) * 0.13);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < engines.length; i++) {
    const e = engines[i];
    const fy = e.y + e.w * 1.25;   // Ansatz am Düsenaustritt
    const len = (flameBase + r * 0.3) * e.power;
    const fg = ctx.createLinearGradient(0, fy, 0, fy + len);
    fg.addColorStop(0, 'rgba(235,248,255,0.95)');
    fg.addColorStop(0.4, 'rgba(130,190,255,0.6)');
    fg.addColorStop(1, 'rgba(45,110,255,0)');
    ctx.fillStyle = fg;
    poly(ctx, [
      [e.x - e.w, fy],
      [e.x + e.w, fy],
      [e.x + e.w * 0.35, fy + len * 0.55],
      [e.x, fy + len],
      [e.x - e.w * 0.35, fy + len * 0.55],
    ]);
    ctx.fill();
    /* weißer Kern */
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    poly(ctx, [
      [e.x - e.w * 0.45, fy],
      [e.x + e.w * 0.45, fy],
      [e.x, fy + len * 0.5],
    ]);
    ctx.fill();
    /* Glühen am Düsenaustritt */
    glowCircle(ctx, e.x, fy, e.w * 1.9, 'rgba(120,185,255,0.5)', 0.75);
  }
  ctx.restore();

  ctx.restore();
}

/* ============================================================
   Skin „Goiso" v5: weiß-grauer Space-Interceptor mit F-117-Facettierung,
   Sweepback-Flügeln mit großer Spannweite, deren Hinterkanten mittig
   zusammenfließen (durchgängige Dreiecks-Silhouette), Klingen-Winglets mit
   Positionslichtern, asymmetrischer Blue-Red-Bemalung, drei blaue Plasmaflammen.
   ============================================================ */
function drawJetGoiso(ctx, r, t) {
  /* --- Drei Triebwerkskörbe (zentral etwas größer) --- */
  const engines = [
    { x: 0,          y: r * 1.14, w: r * 0.14,  power: 1.0 },
    { x: -r * 0.44,  y: r * 1.06, w: r * 0.115, power: 0.95 },
    { x: r * 0.44,   y: r * 1.06, w: r * 0.115, power: 0.95 },
  ];

  /* --- Flügel: Sweepback mit zusammenfließenden Hinterkanten — durchgängige Dreiecks-Silhouette --- */
  const wingGrad = ctx.createLinearGradient(0, -r * 0.42, 0, r * 1.3);
  wingGrad.addColorStop(0, '#bcc6d6');
  wingGrad.addColorStop(1, '#7e8aa0');
  for (let s = -1; s <= 1; s += 2) {
    ctx.save();
    ctx.scale(s, 1);
    /* Flügelfläche bis zur Mittellinie: Sweep-Vorderkante + Hinterkante, die im
       Rumpfzentrum zusammenläuft — wie ein durchgängiges Dreieck */
    ctx.fillStyle = wingGrad;
    poly(ctx, [
      [r * 0.3, -r * 0.42],    // Wurzel vorn (hinter der Kanzel)
      [r * 1.76, r * 0.92],    // Spitze vorn (~42° Sweep, weit außen-hinten)
      [r * 1.74, r * 1.31],    // Spitze hinten (kurze, getaperte Tip-Sehne)
      [0, r * 1.12],           // Hinterkanten-Treffpunkt auf der Mittellinie
    ]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,26,40,0.7)';
    ctx.lineWidth = 1;
    ctx.stroke();
    /* Akzentband entlang der geraden Vorderkante: links blau, rechts rot */
    const accent = s < 0 ? 'rgba(47,125,255,' : 'rgba(255,64,72,';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = accent + '0.25)';
    ctx.lineWidth = r * 0.16;
    ctx.beginPath();
    ctx.moveTo(r * 0.3, -r * 0.42);
    ctx.lineTo(r * 1.76, r * 0.92);
    ctx.stroke();
    ctx.strokeStyle = accent + '0.95)';
    ctx.lineWidth = r * 0.065;
    ctx.stroke();
    /* Radiator-/Kühllamellen-Fenster — Reihe aus drei, parallel zur Sweep-Vorderkante */
    const rads = [
      { x: 0.62, y: 0.3 },
      { x: 0.99, y: 0.57 },
      { x: 1.36, y: 0.84 },
    ];
    for (let k = 0; k < rads.length; k++) {
      ctx.save();
      ctx.translate(r * rads[k].x, r * rads[k].y);
      ctx.rotate(0.74);   // ≈42° — parallel zur Sweep-Vorderkante
      ctx.fillStyle = '#1b2334';
      ctx.fillRect(-r * 0.17, -r * 0.075, r * 0.34, r * 0.15);
      ctx.strokeStyle = 'rgba(125,145,180,0.55)';
      ctx.lineWidth = 1;
      for (let j = -1; j <= 1; j++) {
        ctx.beginPath();
        ctx.moveTo(j * r * 0.09, -r * 0.075);
        ctx.lineTo(j * r * 0.09, r * 0.075);
        ctx.stroke();
      }
      ctx.restore();
    }
    /* Sweepback-Klingen-Winglet: auf der weit außen liegenden Flügelspitze */
    ctx.fillStyle = '#aab4c6';
    poly(ctx, [
      [r * 1.74, r * 0.95],   // Basis vorn (auf der Flügelspitze)
      [r * 1.73, r * 1.29],   // Basis hinten
      [r * 1.94, r * 1.46],   // Klingenspitze hinten
      [r * 1.96, r * 1.16],   // Klingenspitze vorn
    ]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,26,40,0.7)';
    ctx.lineWidth = 1;
    ctx.stroke();
    /* helle Kantenlinie an der Vorderkante der Klinge (messerartig) */
    ctx.strokeStyle = 'rgba(230,238,248,0.75)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(r * 1.74, r * 0.95);
    ctx.lineTo(r * 1.96, r * 1.16);
    ctx.stroke();
    /* Positionslicht an der Klingenspitze: blau links, rot rechts (gegeneinander pulsierend) */
    const pulse = 0.6 + 0.4 * Math.sin(t * 6 + (s < 0 ? 0 : Math.PI));
    const lc = s < 0 ? '90,170,255' : '255,80,80';
    glowCircle(ctx, r * 1.95, r * 1.31, r * 0.17, 'rgba(' + lc + ',' + (0.85 * pulse) + ')', pulse);
    ctx.fillStyle = 'rgba(255,255,255,' + (0.9 * pulse) + ')';
    ctx.beginPath();
    ctx.arc(r * 1.95, r * 1.31, r * 0.035, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  /* --- Rumpf: sehr lange, facettierte Nase in hellgrau/weiß --- */
  const fuseGrad = ctx.createLinearGradient(-r * 0.45, 0, r * 0.45, 0);
  fuseGrad.addColorStop(0, '#96a0b2');
  fuseGrad.addColorStop(0.5, '#eef2f7');
  fuseGrad.addColorStop(1, '#96a0b2');
  ctx.fillStyle = fuseGrad;
  ctx.beginPath();
  ctx.moveTo(0, -r * 2.0);            // Nasenspitze
  ctx.lineTo(r * 0.085, -r * 1.5);
  ctx.lineTo(r * 0.17, -r * 0.95);
  ctx.lineTo(r * 0.3, -r * 0.42);     // Schulter
  ctx.lineTo(r * 0.34, r * 0.3);
  ctx.lineTo(r * 0.42, r * 0.85);
  ctx.lineTo(r * 0.62, r * 1.14);     // Heck-Ecke
  ctx.lineTo(r * 0.58, r * 1.32);
  ctx.lineTo(-r * 0.58, r * 1.32);
  ctx.lineTo(-r * 0.62, r * 1.14);
  ctx.lineTo(-r * 0.42, r * 0.85);
  ctx.lineTo(-r * 0.34, r * 0.3);
  ctx.lineTo(-r * 0.3, -r * 0.42);
  ctx.lineTo(-r * 0.17, -r * 0.95);
  ctx.lineTo(-r * 0.085, -r * 1.5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,38,55,0.75)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  /* --- Dunkle Längsnaht über den ganzen Rumpf --- */
  ctx.strokeStyle = 'rgba(38,46,66,0.85)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.96);
  ctx.lineTo(0, r * 1.28);
  ctx.stroke();

  /* --- Panellinien + Facetten an den Schultern --- */
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = '#6d7890';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-r * 0.06, -r * 1.55); ctx.lineTo(r * 0.06, -r * 1.55);
  ctx.moveTo(-r * 0.11, -r * 1.22); ctx.lineTo(r * 0.11, -r * 1.22);
  ctx.moveTo(-r * 0.3, -r * 0.42);  ctx.lineTo(r * 0.3, -r * 0.42);
  ctx.moveTo(-r * 0.34, r * 0.3);   ctx.lineTo(r * 0.34, r * 0.3);
  ctx.moveTo(-r * 0.42, r * 0.85);  ctx.lineTo(r * 0.42, r * 0.85);
  ctx.moveTo(r * 0.17, -r * 0.95);  ctx.lineTo(r * 0.3, -r * 0.42);
  ctx.moveTo(-r * 0.17, -r * 0.95); ctx.lineTo(-r * 0.3, -r * 0.42);
  ctx.stroke();
  ctx.restore();

  /* --- Helle Rumpf-Backboards um die Kanzel --- */
  ctx.fillStyle = '#f2f6fa';
  for (let s = -1; s <= 1; s += 2) {
    poly(ctx, [
      [s * r * 0.13, -r * 1.04],
      [s * r * 0.28, -r * 0.8],
      [s * r * 0.31, -r * 0.38],
      [s * r * 0.175, -r * 0.38],
      [s * r * 0.16, -r * 0.72],
    ]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,70,92,0.5)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  /* --- Dunkles, facettiertes Kanzelglas (windig, mehrseitig geschliffen) --- */
  const canGrad = ctx.createLinearGradient(0, -r * 1.16, 0, -r * 0.4);
  canGrad.addColorStop(0, '#2a3a55');
  canGrad.addColorStop(0.55, '#111b30');
  canGrad.addColorStop(1, '#0a1120');
  ctx.fillStyle = canGrad;
  poly(ctx, [
    [0, -r * 1.16],
    [r * 0.115, -r * 0.92],
    [r * 0.155, -r * 0.62],
    [r * 0.165, -r * 0.4],
    [-r * 0.165, -r * 0.4],
    [-r * 0.155, -r * 0.62],
    [-r * 0.115, -r * 0.92],
  ]);
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,16,30,0.85)';
  ctx.lineWidth = 1;
  ctx.stroke();
  /* Facettenschliffe */
  ctx.strokeStyle = 'rgba(130,175,235,0.4)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.16); ctx.lineTo(r * 0.05, -r * 0.4);
  ctx.moveTo(0, -r * 1.16); ctx.lineTo(-r * 0.05, -r * 0.4);
  ctx.moveTo(r * 0.115, -r * 0.92); ctx.lineTo(-r * 0.115, -r * 0.92);
  ctx.stroke();
  /* Glas-Glanz */
  ctx.fillStyle = 'rgba(170,210,255,0.28)';
  poly(ctx, [
    [0, -r * 1.11],
    [r * 0.08, -r * 0.9],
    [r * 0.03, -r * 0.55],
    [0, -r * 0.62],
  ]);
  ctx.fill();

  /* --- Lufteinlass-Schlitze an den Schultern (hinter der Kanzel) --- */
  ctx.fillStyle = '#12192a';
  for (let s = -1; s <= 1; s += 2) {
    ctx.save();
    ctx.translate(s * r * 0.26, -r * 0.28);
    ctx.rotate(s * 0.26);
    ctx.fillRect(-r * 0.028, -r * 0.13, r * 0.056, r * 0.26);
    ctx.restore();
  }

  /* --- Lamelle auf der Rumpfunterseite (Heckdeckel) --- */
  ctx.save();
  ctx.translate(0, r * 0.6);
  ctx.fillStyle = '#1a2233';
  ctx.fillRect(-r * 0.17, -r * 0.075, r * 0.34, r * 0.15);
  ctx.strokeStyle = 'rgba(125,145,180,0.5)';
  ctx.lineWidth = 1;
  for (let j = -1; j <= 1; j++) {
    ctx.beginPath();
    ctx.moveTo(j * r * 0.085, -r * 0.075);
    ctx.lineTo(j * r * 0.085, r * 0.075);
    ctx.stroke();
  }
  ctx.restore();

  /* --- Drei facettierte Triebwerkskörbe + eckige Düsenränder --- */
  for (let i = 0; i < engines.length; i++) {
    const e = engines[i];
    const hw = e.w * 1.5;
    const nacGrad = ctx.createLinearGradient(e.x - hw, 0, e.x + hw, 0);
    nacGrad.addColorStop(0, '#8d97aa');
    nacGrad.addColorStop(0.5, '#dde4ee');
    nacGrad.addColorStop(1, '#8d97aa');
    ctx.fillStyle = nacGrad;
    poly(ctx, [
      [e.x - hw * 0.8, e.y - r * 0.34],
      [e.x + hw * 0.8, e.y - r * 0.34],
      [e.x + hw, e.y - r * 0.06],
      [e.x + hw * 0.86, e.y + r * 0.1],
      [e.x - hw * 0.86, e.y + r * 0.1],
      [e.x - hw, e.y - r * 0.06],
    ]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,38,55,0.7)';
    ctx.lineWidth = 1;
    ctx.stroke();
    /* Eckige Düsenrinne */
    ctx.fillStyle = '#0b1120';
    poly(ctx, [
      [e.x - e.w * 1.15, e.y],
      [e.x + e.w * 1.15, e.y],
      [e.x + e.w * 0.75, e.y + r * 0.13],
      [e.x - e.w * 0.75, e.y + r * 0.13],
    ]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(140,190,255,0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();
    /* Glühender Plasmakern in der Düse */
    glowCircle(ctx, e.x, e.y + r * 0.04, e.w * 1.7, 'rgba(110,175,255,0.6)', 0.85);
    ctx.fillStyle = 'rgba(225,242,255,0.95)';
    ctx.beginPath();
    ctx.ellipse(e.x, e.y + r * 0.03, e.w * 0.5, e.w * 0.6, 0, 0, TAU);
    ctx.fill();
  }

  /* --- Auslass-Schlitze zwischen den Triebwerken --- */
  ctx.fillStyle = '#10182a';
  for (let s = -1; s <= 1; s += 2) {
    ctx.save();
    ctx.translate(s * r * 0.2375, r * 1.16);
    ctx.rotate(s * 0.16);
    ctx.fillRect(-r * 0.024, -r * 0.1, r * 0.048, r * 0.2);
    ctx.restore();
  }

  /* --- Afterburner: drei kräftige, intensiv blaue Plasmaflammen mit weißem Kern.
     Wird als letztes gezeichnet (additiv), damit Flügel und Rumpf die Düsenaustritte
     nicht verdecken — alle drei Düsen stoßen sichtbar Flammen. --- */
  const flameBase = r * (0.62 + Math.sin(t * 42) * 0.16);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < engines.length; i++) {
    const e = engines[i];
    const fy = e.y + r * 0.12;   // Ansatz am Düsenaustritt
    const len = (flameBase + r * 0.5) * e.power;
    const fg = ctx.createLinearGradient(0, fy, 0, fy + len);
    fg.addColorStop(0, 'rgba(245,252,255,0.98)');
    fg.addColorStop(0.22, 'rgba(160,210,255,0.85)');
    fg.addColorStop(0.55, 'rgba(60,130,255,0.55)');
    fg.addColorStop(1, 'rgba(25,80,255,0)');
    ctx.fillStyle = fg;
    poly(ctx, [
      [e.x - e.w * 1.1, fy],
      [e.x + e.w * 1.1, fy],
      [e.x + e.w * 0.4, fy + len * 0.55],
      [e.x, fy + len],
      [e.x - e.w * 0.4, fy + len * 0.55],
    ]);
    ctx.fill();
    /* weißer Kern */
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    poly(ctx, [
      [e.x - e.w * 0.45, fy],
      [e.x + e.w * 0.45, fy],
      [e.x, fy + len * 0.55],
    ]);
    ctx.fill();
    /* Glühen am Düsenaustritt */
    glowCircle(ctx, e.x, fy, e.w * 1.9, 'rgba(110,175,255,0.5)', 0.8);
  }
  ctx.restore();
}

function drawJetInferno(ctx, r, t) {
  /* Inferno: schwarz-roter Interceptor — glühende Kanzel, rote Klauen-Striemen
     auf den Tragflächen und ein Doppel-Düsen-Heck mit rot-orangem Afterburner.
     Ohne Zusatz-Skalierung gezeichnet (Goiso-Niveau). */

  /* --- Tragflügel: gepfeilte Deltaflügel in Schwarz mit silberner Vorderkante
      und rot glühenden Klauen-Striemen --- */
  for (let s = -1; s <= 1; s += 2) {
    ctx.save();
    ctx.scale(s, 1);
    /* Flügelfläche */
    const wingGrad = ctx.createLinearGradient(0, -r * 0.3, 0, r * 1.2);
    wingGrad.addColorStop(0, '#23262e');
    wingGrad.addColorStop(1, '#101218');
    ctx.fillStyle = wingGrad;
    poly(ctx, [
      [r * 0.24, -r * 0.34],   // Wurzel vorn
      [r * 1.90, r * 0.96],    // Spitze vorn (~38° Sweep)
      [r * 1.88, r * 1.24],    // Spitze hinten
      [r * 0.30, r * 1.02],    // Wurzel hinten
    ]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(8,10,16,0.8)';
    ctx.lineWidth = 1;
    ctx.stroke();
    /* Silberne Vorderkanten-Bande */
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#8d97aa';
    ctx.lineWidth = r * 0.10;
    ctx.beginPath();
    ctx.moveTo(r * 0.24, -r * 0.34);
    ctx.lineTo(r * 1.90, r * 0.96);
    ctx.stroke();
    ctx.strokeStyle = '#dfe6ef';
    ctx.lineWidth = r * 0.04;
    ctx.stroke();
    /* Rote Klauen-Striemen (parallel zur Sweep-Kante, additiv glühend) */
    const slashes = [
      { x: 0.92, y: 0.32 },
      { x: 1.32, y: 0.62 },
    ];
    for (let k = 0; k < slashes.length; k++) {
      const sx = r * slashes[k].x, sy = r * slashes[k].y;
      glowCircle(ctx, sx, sy, r * 0.17, 'rgba(255,60,30,0.45)', 0.7);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(0.66);   // ≈38° — parallel zur Vorderkante
      ctx.fillStyle = 'rgba(255,48,28,0.95)';
      ctx.fillRect(-r * 0.20, -r * 0.035, r * 0.40, r * 0.07);
      ctx.fillStyle = 'rgba(255,200,170,0.9)';
      ctx.fillRect(-r * 0.20, -r * 0.012, r * 0.40, r * 0.024);
      ctx.restore();
    }
    /* Winglet-Pod an der Flügelspitze: silberne Box mit rotem LED-Streifen */
    const podGrad = ctx.createLinearGradient(r * 1.86, 0, r * 2.06, 0);
    podGrad.addColorStop(0, '#97a2b4');
    podGrad.addColorStop(0.5, '#e6ecf4');
    podGrad.addColorStop(1, '#8d97aa');
    ctx.fillStyle = podGrad;
    poly(ctx, [
      [r * 1.86, r * 0.90],
      [r * 2.06, r * 0.98],
      [r * 2.06, r * 1.26],
      [r * 1.86, r * 1.30],
    ]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,26,40,0.7)';
    ctx.lineWidth = 1;
    ctx.stroke();
    glowCircle(ctx, r * 1.985, r * 1.12, r * 0.15, 'rgba(255,60,35,0.5)', 0.75);
    ctx.fillStyle = 'rgba(255,52,32,0.95)';
    ctx.fillRect(r * 1.955, r * 0.99, r * 0.06, r * 0.26);
    ctx.restore();
  }

  /* --- Eckige Seitenflossen im Heck (silbern, rote Kanten-Akzente) --- */
  for (let s = -1; s <= 1; s += 2) {
    ctx.save();
    ctx.scale(s, 1);
    const finGrad = ctx.createLinearGradient(r * 0.34, 0, r * 0.78, 0);
    finGrad.addColorStop(0, '#6d7890');
    finGrad.addColorStop(0.5, '#c9d2df');
    finGrad.addColorStop(1, '#8d97aa');
    ctx.fillStyle = finGrad;
    poly(ctx, [
      [r * 0.36, r * 0.70],
      [r * 0.80, r * 1.28],
      [r * 0.64, r * 1.42],
      [r * 0.32, r * 1.00],
    ]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,26,40,0.7)';
    ctx.lineWidth = 1;
    ctx.stroke();
    /* Roter Akzent an der Außenkante */
    ctx.strokeStyle = 'rgba(255,52,32,0.85)';
    ctx.lineWidth = r * 0.045;
    ctx.beginPath();
    ctx.moveTo(r * 0.80, r * 1.28);
    ctx.lineTo(r * 0.64, r * 1.42);
    ctx.stroke();
    ctx.restore();
  }

  /* --- Doppel-Düsen: dunkle Zylinder mit silbernen Ringen (Vorderteile
      kommen später unter dem Rumpf hervor) --- */
  const nozzles = [
    { x: -r * 0.34 },
    { x: r * 0.34 },
  ];
  for (let i = 0; i < nozzles.length; i++) {
    const e = nozzles[i];
    const nzGrad = ctx.createLinearGradient(e.x - r * 0.15, 0, e.x + r * 0.15, 0);
    nzGrad.addColorStop(0, '#0d0f14');
    nzGrad.addColorStop(0.5, '#3a3f4c');
    nzGrad.addColorStop(1, '#0d0f14');
    ctx.fillStyle = nzGrad;
    poly(ctx, [
      [e.x - r * 0.125, r * 0.90],
      [e.x + r * 0.125, r * 0.90],
      [e.x + r * 0.15, r * 1.58],
      [e.x - r * 0.15, r * 1.58],
    ]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(8,10,16,0.8)';
    ctx.lineWidth = 1;
    ctx.stroke();
    /* Silberne Ring-Bänder */
    ctx.fillStyle = '#c9d2df';
    ctx.fillRect(e.x - r * 0.155, r * 1.34, r * 0.31, r * 0.05);
    ctx.fillRect(e.x - r * 0.155, r * 1.47, r * 0.31, r * 0.05);
    /* Rote Glow-Schiene auf der Düsenoberseite */
    glowCircle(ctx, e.x, r * 1.12, r * 0.10, 'rgba(255,60,35,0.45)', 0.7);
    ctx.fillStyle = 'rgba(255,52,32,0.9)';
    ctx.fillRect(e.x - r * 0.025, r * 1.00, r * 0.05, r * 0.24);
    /* Düsenaustritt: dunkle Öffnung mit rotem Glüh-Ring */
    ctx.fillStyle = '#1c0a06';
    ctx.beginPath();
    ctx.ellipse(e.x, r * 1.58, r * 0.115, r * 0.05, 0, 0, TAU);
    ctx.fill();
    glowCircle(ctx, e.x, r * 1.60, r * 0.20, 'rgba(255,80,35,0.55)', 0.85);
  }

  /* --- Rumpf: facettierter Schwarz-Rumpf mit silberner Wirbelsäule
      und langer silberner Nasenspike --- */
  const fuseGrad = ctx.createLinearGradient(-r * 0.44, 0, r * 0.44, 0);
  fuseGrad.addColorStop(0, '#101218');
  fuseGrad.addColorStop(0.5, '#2b2f3a');
  fuseGrad.addColorStop(1, '#101218');
  ctx.fillStyle = fuseGrad;
  poly(ctx, [
    [0, -r * 2.30],           // Nasenspitze
    [r * 0.06, -r * 1.90],
    [r * 0.13, -r * 1.30],
    [r * 0.26, -r * 0.60],    // Schulter
    [r * 0.34, r * 0.20],
    [r * 0.40, r * 0.90],
    [r * 0.38, r * 1.32],     // Heck
    [-r * 0.38, r * 1.32],
    [-r * 0.40, r * 0.90],
    [-r * 0.34, r * 0.20],
    [-r * 0.26, -r * 0.60],
    [-r * 0.13, -r * 1.30],
    [-r * 0.06, -r * 1.90],
  ]);
  ctx.fill();
  ctx.strokeStyle = 'rgba(6,8,14,0.85)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  /* Silberne Wirbelsäule (Nase bis Rumpfmitte) */
  const spineGrad = ctx.createLinearGradient(-r * 0.2, 0, r * 0.2, 0);
  spineGrad.addColorStop(0, '#97a2b4');
  spineGrad.addColorStop(0.5, '#eef2f7');
  spineGrad.addColorStop(1, '#97a2b4');
  ctx.fillStyle = spineGrad;
  poly(ctx, [
    [0, -r * 2.26],
    [r * 0.075, -r * 1.60],
    [r * 0.15, -r * 0.70],
    [r * 0.19, r * 0.10],
    [-r * 0.19, r * 0.10],
    [-r * 0.15, -r * 0.70],
    [-r * 0.075, -r * 1.60],
  ]);
  ctx.fill();

  /* Silberne Schulter-Facetten */
  ctx.fillStyle = '#aeb9c9';
  for (let s = -1; s <= 1; s += 2) {
    poly(ctx, [
      [s * r * 0.26, -r * 0.60],
      [s * r * 0.34, r * 0.20],
      [s * r * 0.22, r * 0.10],
      [s * r * 0.17, -r * 0.52],
    ]);
    ctx.fill();
  }

  /* Panellinien */
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = '#0a0d14';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-r * 0.26, -r * 0.60); ctx.lineTo(r * 0.26, -r * 0.60);
  ctx.moveTo(-r * 0.34, r * 0.20);  ctx.lineTo(r * 0.34, r * 0.20);
  ctx.stroke();
  ctx.restore();

  /* --- Kanzel: rot glühendes Oval in dunklem Ring, heller Kern --- */
  ctx.fillStyle = '#0a0d14';
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.82, r * 0.17, r * 0.36, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,172,192,0.55)';
  ctx.lineWidth = 1;
  ctx.stroke();
  const canGrad = ctx.createRadialGradient(0, -r * 0.92, r * 0.01, 0, -r * 0.82, r * 0.30);
  canGrad.addColorStop(0, 'rgba(255,214,180,0.98)');
  canGrad.addColorStop(0.35, 'rgba(255,84,40,0.95)');
  canGrad.addColorStop(1, 'rgba(122,14,8,0.95)');
  ctx.fillStyle = canGrad;
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.82, r * 0.125, r * 0.28, 0, 0, TAU);
  ctx.fill();
  /* Additives Glühen + weiß-glühender Kern */
  glowCircle(ctx, 0, -r * 0.86, r * 0.26, 'rgba(255,80,45,0.5)', 0.75);
  ctx.fillStyle = 'rgba(255,240,225,0.95)';
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.92, r * 0.045, r * 0.085, 0, 0, TAU);
  ctx.fill();

  /* --- Rote Leiter-Raster auf der Wirbelsäule --- */
  ctx.fillStyle = '#160a0a';
  ctx.fillRect(-r * 0.13, r * 0.16, r * 0.26, r * 0.40);
  glowCircle(ctx, 0, r * 0.36, r * 0.20, 'rgba(255,60,30,0.35)', 0.6);
  ctx.fillStyle = 'rgba(255,60,35,0.95)';
  for (let j = 0; j < 4; j++) {
    ctx.fillRect(-r * 0.10, r * (0.20 + j * 0.09), r * 0.20, r * 0.045);
  }

  /* --- Rotes V unter dem Raster --- */
  glowCircle(ctx, 0, r * 0.80, r * 0.20, 'rgba(255,60,30,0.35)', 0.6);
  ctx.fillStyle = 'rgba(255,52,32,0.95)';
  poly(ctx, [
    [-r * 0.18, r * 0.66],
    [0, r * 0.92],
    [r * 0.18, r * 0.66],
    [r * 0.10, r * 0.66],
    [0, r * 0.78],
    [-r * 0.10, r * 0.66],
  ]);
  ctx.fill();

  /* --- Afterburner: zwei rot-orange Flammen mit weiß-glühendem Kern.
      Wird als letztes gezeichnet (additiv), damit das Rumpf-Heck die
      Düsenaustritte nicht verdeckt — beide Düsen stoßen sichtbar Flammen. --- */
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < nozzles.length; i++) {
    const e = nozzles[i];
    const fy = r * 1.62;   // Ansatz am Düsenaustritt
    const len = r * (1.05 + Math.sin(t * 42 + i * 2.1) * 0.16);
    const fg = ctx.createLinearGradient(0, fy, 0, fy + len);
    fg.addColorStop(0, 'rgba(255,244,228,0.98)');
    fg.addColorStop(0.22, 'rgba(255,166,74,0.88)');
    fg.addColorStop(0.55, 'rgba(255,72,30,0.55)');
    fg.addColorStop(1, 'rgba(190,22,10,0)');
    ctx.fillStyle = fg;
    poly(ctx, [
      [e.x - r * 0.125, fy],
      [e.x + r * 0.125, fy],
      [e.x + r * 0.05, fy + len * 0.55],
      [e.x, fy + len],
      [e.x - r * 0.05, fy + len * 0.55],
    ]);
    ctx.fill();
    /* weißer Kern */
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    poly(ctx, [
      [e.x - r * 0.05, fy],
      [e.x + r * 0.05, fy],
      [e.x, fy + len * 0.5],
    ]);
    ctx.fill();
    /* Glühen am Düsenaustritt */
    glowCircle(ctx, e.x, fy, r * 0.24, 'rgba(255,110,50,0.5)', 0.85);
  }
  ctx.restore();
}

/* Registry: alle wählbaren Jets. trail = Triebwerks-Partikelfarbe,
   spark = Explosionsfarbe beim Treffer, dx/ty = Trail-Position in r,
   dxInner (optional) = Trail-Position des inneren Düsenpaars in r
   (Donnerschlag mit vier Düsen: außen dx, innen dxInner),
   nose = Y der Nasenspitze in r (negativ = vorn; Mündung der Hauptwaffe).
   shieldMul = Radius der türkisen Schutzblase in r (Schild-Pickup sowie
   Start/Respawn-Unverwundbarkeit), an die gezeichnete Jet-Ausdehnung
   angepasst — der Rumpf passt in die Blase, die Abgas-Flammen dürfen
   herausragen. Fallback ohne Angabe: CONFIG.SHIELD_RADIUS_MUL.
   unlocked = spielbar; gesperrte Jets (unlocked: false) sind nur Vorschau
   im Menü („noch nicht verfügbar“, s. auch jet-varianten.html). */
const JET_SKINS = {
  falke: {
    name: 'Falke',
    desc: 'Silberner Interceptor mit Deltaflügeln — der ausgewogene Allrounder.',
    trail: '#39d3ff', spark: '#7df9ff', dx: 0.27, ty: 2.09, nose: -2.50,
    shieldMul: 2.8,
    draw: drawJetFalke,
    unlocked: false,
  },
  nachtschatten: {
    name: 'Nachtschatten',
    desc: 'Tarnkappen-Jäger mit Graphit-Facetten und Neon-Kanten.',
    trail: '#45e0ff', spark: '#7df9ff', dx: 0.31, ty: 2.06, nose: -2.44,
    shieldMul: 2.75,
    draw: drawJetNachtschatten,
    unlocked: false,
  },
  medi: {
    name: 'Medi',
    desc: 'Rennsport-Leichtbau: weiße Zelle, rote Streifen, warme Flammen.',
    trail: '#ff8a3d', spark: '#ffb37a', dx: 0.24, ty: 2.03, nose: -2.54,
    shieldMul: 2.85,
    draw: drawJetMedi,
    unlocked: false,
  },
  donnerschlag: {
    name: 'Donnerschlag',
    desc: 'Twin-Boom-Schwergewicht mit vier Düsen und goldenen Akzenten.',
    trail: '#ffd166', spark: '#ffd23f', dx: 1.24, ty: 2.02, dxInner: 0.2, nose: -2.40,
    shieldMul: 2.7,
    draw: drawJetDonnerschlag,
    unlocked: false,
  },
  wildkatze: {
    name: 'Wildkatze',
    desc: 'Marine-Interceptor mit schwenkbaren Doppelflügeln und warmen Afterburnern.',
    trail: '#ff7a3a', spark: '#ffb37a', dx: 0.26, ty: 1.6, nose: -65 / 31,
    shieldMul: 2.55,
    draw: drawJetWildkatze,
    unlocked: true,
  },
  dreizack: {
    name: 'Dreizack',
    desc: 'Drei-Triebwerks-Interceptor mit Plasmflammen — Positionslichter blau links, rot rechts.',
    trail: '#4da6ff', spark: '#a8d4ff', dx: 0, ty: 1.74, nose: -2.54,
    shieldMul: 2.95,
    draw: drawJetDreizack,
    unlocked: false,
  },
  goiso: {
    name: 'Goiso',
    desc: 'Space-Interceptor mit Dreiecks-Silhouette und drei blauen Plasmaflammen.',
    trail: '#3d8bff', spark: '#a8d4ff', dx: 0, ty: 1.35, nose: -2.0,
    shieldMul: 2.75,
    draw: drawJetGoiso,
    unlocked: true,
  },
  inferno: {
    name: 'Inferno',
    desc: 'Schwarz-roter Interceptor mit glühender Kanzel und roten Klauen-Striemen auf den Flügeln.',
    trail: '#ff4331', spark: '#ff7a45', dx: 0.34, ty: 1.68, nose: -2.30,
    shieldMul: 2.8,
    draw: drawJetInferno,
    unlocked: true,
  },
};

// Wechsel-Reihenfolge (Zyklus im Hauptmenü; enthält auch gesperrte Jets —
// die sind dort nur zur Vorschau da, spielbar sind Wildkatze, Goiso und Inferno)
const JET_ORDER = ['wildkatze', 'goiso', 'inferno', 'dreizack', 'falke', 'nachtschatten', 'medi', 'donnerschlag'];

function getJetSkin(id) {
  return JET_SKINS[id] || JET_SKINS.wildkatze;
}

// Ist der Jet freigeschaltet (spielbar)? Unbekannte IDs: nein.
function isJetUnlocked(id) {
  return !!(JET_SKINS[id] && JET_SKINS[id].unlocked);
}

// Spielbare Jet-ID: die gewählte nur wenn freigeschaltet, sonst Wildkatze.
// Erzwingt die Sperre auch für alte Saves / manipulierte Speicherwerte.
function getPlayableJet(id) {
  return isJetUnlocked(id) ? id : 'wildkatze';
}

// Jet für P2 im 2-Spieler-Modus: ein anderer freigeschalteter Jet als der
// von P1. Gibt es keinen zweiten freigeschalteten Jet, fliegt P2 denselben.
function getAltJet(id) {
  const main = getPlayableJet(id);
  for (let i = 0; i < JET_ORDER.length; i++) {
    if (JET_ORDER[i] !== main && isJetUnlocked(JET_ORDER[i])) return JET_ORDER[i];
  }
  return main;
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
    this.aimAng = Math.PI / 2;   // Rohr-Zielwinkel (Schütze: Canon folgt Spieler)
    this.muzzle = 0;             // Mündungsblitz (1 = frisch gefeuert, läuft ab)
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
    if (this.muzzle > 0) this.muzzle -= dt * 5;
    // Ziel: nächster lebender Jet (2P: einer von zwei)
    const p = game.nearestPlayer(this.x, this.y);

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
        // Doppellauf folgt optisch dem Spieler (entspricht fireAt-Verhalten)
        if (p && !p.dead) this.aimAng = angleTo(this.x, this.y + this.r * 0.4, p.x, p.y);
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
        this.muzzle = 1;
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
      // Aufklärungs-Drohne: geschlossener Pfeil-Rumpf mit gepfeilten Flügeln;
      // bankt in die Sinus-Kurve hinein (Nase zeigt in Richtung der
      // horizontalen Bewegung — vx ∝ cos(t*2+phase))
      ctx.rotate(-Math.cos(this.t * 2 + this.phase) * 0.3);

      // Triebwerksschimmer am Heck — ionFlame wächst vom Anker aus nach -y,
      // exakt in die Schweifrichtung hinter der abwärts fliegenden Drohne
      ionFlame(ctx, 0, -r * 0.7, r * 0.55, r * 0.26, '#eaffff', 'rgba(138,255,193,0.8)');

      // Rumpf-Silhouette (eine zusammenhängende Form): Nase unten, seitliche
      // Pfeilflügel, Heck-Flossen mit Ausschnitt — Vertical-Gradient füllt
      const hg = ctx.createLinearGradient(0, -r, 0, r);
      hg.addColorStop(0, this.flash > 0 ? '#ffffff' : '#c9ffe6');
      hg.addColorStop(1, this.flash > 0 ? '#dfe6ee' : '#3aa776');
      ctx.fillStyle = hg;
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2;
      poly(ctx, [
        [0, r * 1.05], [r * 0.5, r * 0.3], [r * 1.15, -r * 0.3], [r * 0.5, -r * 0.45],
        [r * 0.35, -r * 0.9], [0, -r * 0.6],
        [-r * 0.35, -r * 0.9], [-r * 0.5, -r * 0.45], [-r * 1.15, -r * 0.3], [-r * 0.5, r * 0.3],
      ]);
      ctx.fill(); ctx.stroke();

      // Facetten: helle Centrallinie + dunkles Chevron über die Flügel
      ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, -r * 0.55); ctx.lineTo(0, r * 0.95); ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.2)';
      ctx.beginPath(); ctx.moveTo(-r * 1.05, -r * 0.28); ctx.lineTo(0, r * 0.15); ctx.lineTo(r * 1.05, -r * 0.28); ctx.stroke();

      // Pulsierendes Sensorauge (additiv glühend, „atmet“ Richtung Nase)
      const pulse = 0.6 + 0.4 * Math.sin(this.t * 5 + this.phase);
      glowCircle(ctx, 0, r * 0.25, r * (0.4 + pulse * 0.15), 'rgba(138,255,193,0.9)', 0.35 + pulse * 0.3);
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.arc(0, r * 0.25, r * 0.2, 0, TAU); ctx.fill();
    } else if (this.type === 'shooter') {
      // Artillerie-Schütze: goldgepanzerter Rumpf, Doppellauf folgt dem
      // Spieler, Lade-Glühen vor dem Schuss, Mündungsblitz danach,
      // Scan-Visier + Hover-Jets an den hinteren Ecken
      const charge = this.fireCd > 0 ? clamp(1 - this.fireTimer / (this.fireCd * 0.4), 0, 1) : 0;

      // Hover-Jets: zwei kleine additive Schimmer-Pulse an den hinteren Ecken
      const jet = 0.3 + 0.25 * (0.5 + 0.5 * Math.sin(this.t * 21 + this.phase));
      glowCircle(ctx, -r * 0.62, -r * 0.62, r * 0.28, 'rgba(255,209,102,0.55)', jet);
      glowCircle(ctx, r * 0.62, -r * 0.62, r * 0.28, 'rgba(255,209,102,0.55)', jet);

      // Rumpf mit Vertical-Gradient (oben hell → unten dunkel) + Outline
      const hg = ctx.createLinearGradient(0, -r, 0, r);
      hg.addColorStop(0, this.flash > 0 ? '#ffffff' : '#ffedb0');
      hg.addColorStop(1, this.flash > 0 ? '#dfe6ee' : '#c8862a');
      ctx.fillStyle = hg;
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2;
      poly(ctx, [[r, 0], [r * 0.5, r * 0.85], [-r * 0.5, r * 0.85], [-r, 0], [-r * 0.5, -r * 0.85], [r * 0.5, -r * 0.85]]);
      ctx.fill(); ctx.stroke();

      // Panzerung: kleinere innere Facette in dunklerem Ton (Lagen-Look)
      ctx.fillStyle = this.flash > 0 ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.10)';
      poly(ctx, [[r * 0.7, 0], [r * 0.35, r * 0.6], [-r * 0.35, r * 0.6], [-r * 0.7, 0], [-r * 0.35, -r * 0.6], [r * 0.35, -r * 0.6]]);
      ctx.fill();

      // Scan-Visier: dunkler Schlitz mit orangem Schimmer + wanderndem Punkt
      ctx.fillStyle = 'rgba(24,18,10,0.9)';
      ctx.fillRect(-r * 0.5, -r * 0.52, r, r * 0.3);
      ctx.fillStyle = 'rgba(255,140,60,0.5)';
      ctx.fillRect(-r * 0.42, -r * 0.44, r * 0.84, r * 0.14);
      const scanX = Math.sin(this.t * 2.2 + this.phase) * r * 0.32;
      glowCircle(ctx, scanX, -r * 0.37, r * 0.26, 'rgba(255,160,70,0.9)', 0.5);
      ctx.fillStyle = '#fff3e0';
      ctx.beginPath(); ctx.arc(scanX, -r * 0.37, r * 0.11, 0, TAU); ctx.fill();

      // Doppellauf-Canon: Rotation folgt dem Zielwinkel, Rückstoß beim Schuss
      ctx.save();
      ctx.rotate(this.aimAng - Math.PI / 2);
      ctx.translate(0, -this.muzzle * r * 0.12);
      ctx.fillStyle = this.flash > 0 ? '#eef2f6' : '#8a5f1d';
      ctx.beginPath(); ctx.arc(0, 0, r * 0.32, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,237,176,0.6)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = 'rgba(26,21,14,0.95)';
      ctx.fillRect(-r * 0.32, r * 0.05, r * 0.22, r * 0.72);
      ctx.fillRect(r * 0.1, r * 0.05, r * 0.22, r * 0.72);
      // Mündungsbremsen
      ctx.fillStyle = 'rgba(70,56,30,0.95)';
      ctx.fillRect(-r * 0.38, r * 0.62, r * 0.34, r * 0.2);
      ctx.fillRect(r * 0.04, r * 0.62, r * 0.34, r * 0.2);
      // Lade-Glühen: Spitzen glühen additive, bevor gefeuert wird
      if (charge > 0) {
        glowCircle(ctx, -r * 0.21, r * 0.8, r * 0.28, 'rgba(255,170,80,0.9)', charge * 0.6);
        glowCircle(ctx, r * 0.21, r * 0.8, r * 0.28, 'rgba(255,170,80,0.9)', charge * 0.6);
      }
      // Mündungsblitz: kurzer heller Schlag auf beiden Läufen
      if (this.muzzle > 0) {
        glowCircle(ctx, -r * 0.21, r * 0.88, r * (0.28 + this.muzzle * 0.25), 'rgba(255,240,200,0.95)', this.muzzle * 0.85);
        glowCircle(ctx, r * 0.21, r * 0.88, r * (0.28 + this.muzzle * 0.25), 'rgba(255,240,200,0.95)', this.muzzle * 0.85);
      }
      ctx.restore();
    } else if (this.type === 'kamikaze') {
      // Sturmvogel: Nase zeigt in Flugrichtung (Nase gezeichnet nach +y ->
      // Rotation um -90°); der Rage-Kern glüht so heiß wie die tatsächliche
      // Beschleunigung (Speed-Faktor clamp(1+t*0.15, 1, 2.2))
      ctx.rotate(this.faceAng - Math.PI / 2);
      const rage = clamp(this.t * 0.125, 0, 1);
      const pulse = 0.5 + 0.5 * Math.sin(this.t * (6 + rage * 14) + this.phase);

      // Speed-Streaks: dünne additive Linien hinter den Flügelspitzen
      // (erst bei hoher Wut — Swarm-Performance)
      if (rage > 0.45) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = 'rgba(255,150,110,' + (0.25 + rage * 0.35).toFixed(2) + ')';
        ctx.lineWidth = 1.5;
        const sl = r * (0.7 + rage * 0.9);
        ctx.beginPath();
        ctx.moveTo(-r * 0.88, -r * 0.62); ctx.lineTo(-r * 0.95, -r * 0.62 - sl);
        ctx.moveTo(r * 0.88, -r * 0.62); ctx.lineTo(r * 0.95, -r * 0.62 - sl);
        ctx.stroke();
        ctx.restore();
      }

      // Triebwerks-Flamme am Heck — Länge wächst mit der Beschleunigung
      // (ionFlame zeichnet die Flamme in -y, hier also hinter dem Heck)
      ionFlame(ctx, 0, -r * 0.6, r * (0.45 + rage * 0.55), r * 0.22, '#ffe9d0', 'rgba(255,107,107,0.8)');

      // Rumpf mit Gradient (Heck dunkel → Nase hell) + Outline
      const hg = ctx.createLinearGradient(0, -r * 0.6, 0, r * 1.3);
      hg.addColorStop(0, this.flash > 0 ? '#dfe6ee' : '#9c2436');
      hg.addColorStop(1, this.flash > 0 ? '#ffffff' : '#ff9d8a');
      ctx.fillStyle = hg;
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2;
      poly(ctx, [[0, r * 1.3], [r * 0.9, -r * 0.6], [0, -r * 0.2], [-r * 0.9, -r * 0.6]]);
      ctx.fill(); ctx.stroke();

      // Flügel-Panels (dunklere Lage) + helle Vorderkanten
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      poly(ctx, [[0, -r * 0.2], [-r * 0.9, -r * 0.6], [-r * 0.32, r * 0.12]]);
      ctx.fill();
      poly(ctx, [[0, -r * 0.2], [r * 0.9, -r * 0.6], [r * 0.32, r * 0.12]]);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,200,180,0.5)'; ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, r * 1.12); ctx.lineTo(-r * 0.78, -r * 0.52);
      ctx.moveTo(0, r * 1.12); ctx.lineTo(r * 0.78, -r * 0.52);
      ctx.stroke();

      // Rage-Kern: ruhiges Rot-Glühen, wird mit der Beschleunigung weiß-hot
      // und pulsiert schneller (gleiche Beschleunigung wie das echte Tempo)
      glowCircle(ctx, 0, r * 0.3, r * (0.5 + rage * 0.25), 'rgba(255,90,60,0.9)', (0.3 + pulse * 0.2) * (0.45 + rage * 0.55));
      if (rage > 0.05) {
        glowCircle(ctx, 0, r * 0.3, r * (0.28 + rage * 0.3), 'rgba(255,230,180,0.95)', rage * (0.3 + pulse * 0.4));
      }
      ctx.fillStyle = 'rgba(255,240,200,0.95)';
      ctx.beginPath(); ctx.arc(0, r * 0.3, r * (0.24 + rage * 0.06), 0, TAU); ctx.fill();
    } else { // heavy
      // Schwerer Jäger: violetter Panzerblock mit Reaktor-Kern, zwei
      // Bordkanonen mit Salven-Lade-Glühen, Mündungsblitz + Rückstoß
      // und Stabilisierungs-Jets an den Flanken
      const charge = this.fireCd > 0 ? clamp(1 - this.fireTimer / (this.fireCd * 0.4), 0, 1) : 0;
      const pulse = 0.5 + 0.5 * Math.sin(this.t * 3 + this.phase);

      // Stampfen: der Brocken „atmet" in seiner langsamen Fahrt + Rückstoß
      // beim Salven-Schuss (Schuss geht nach unten -> Stoß nach oben)
      ctx.translate(0, Math.sin(this.t * 2.2 + this.phase) * r * 0.03 - this.muzzle * r * 0.1);
      ctx.rotate(Math.sin(this.t * 1.3 + this.phase) * 0.04);

      // Stabilisierungs-Jets: seitliche Thruster-Schimmer an den Flanken
      const jet = 0.3 + 0.25 * (0.5 + 0.5 * Math.sin(this.t * 17 + this.phase * 2));
      glowCircle(ctx, -r * 0.95, -r * 0.3, r * 0.3, 'rgba(199,125,255,0.55)', jet);
      glowCircle(ctx, r * 0.95, -r * 0.3, r * 0.3, 'rgba(199,125,255,0.55)', jet);

      // Rumpf mit Gradient (oben hell → unten dunkel) + Outline
      const hg = ctx.createLinearGradient(0, -r, 0, r);
      hg.addColorStop(0, this.flash > 0 ? '#ffffff' : '#e2baff');
      hg.addColorStop(1, this.flash > 0 ? '#dfe6ee' : '#6d2fa8');
      ctx.fillStyle = hg;
      ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 2.5;
      poly(ctx, [[r, -r * 0.3], [r * 0.6, r * 0.8], [-r * 0.6, r * 0.8], [-r, -r * 0.3], [-r * 0.5, -r * 0.9], [r * 0.5, -r * 0.9]]);
      ctx.fill(); ctx.stroke();

      // Panzer-Lagen: innere Platte + dunkles Brustband + Kantenlicht
      ctx.fillStyle = this.flash > 0 ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.14)';
      poly(ctx, [[r * 0.72, -r * 0.2], [r * 0.45, r * 0.62], [-r * 0.45, r * 0.62], [-r * 0.72, -r * 0.2], [-r * 0.38, -r * 0.68], [r * 0.38, -r * 0.68]]);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(-r * 0.6, -r * 0.2, r * 1.2, r * 0.35);
      ctx.strokeStyle = 'rgba(226,186,255,0.4)'; ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-r * 0.5, -r * 0.86); ctx.lineTo(r * 0.5, -r * 0.86);
      ctx.stroke();

      // Reaktor-Kern: dunkle Fassung, violetter Puls, cyaner Innenkern
      glowCircle(ctx, 0, r * 0.1, r * (0.4 + pulse * 0.12), 'rgba(199,125,255,0.9)', 0.35 + pulse * 0.3);
      ctx.fillStyle = 'rgba(24,14,34,0.9)';
      ctx.beginPath(); ctx.arc(0, r * 0.1, r * 0.24, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(157,78,221,0.9)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = 'rgba(122,240,255,' + (0.6 + pulse * 0.4).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(0, r * 0.1, r * 0.11, 0, TAU); ctx.fill();

      // Bordkanonen: massive Läufe mit Mündungsbremsen
      ctx.fillStyle = this.flash > 0 ? '#eef2f6' : '#2a1a3e';
      ctx.fillRect(-r * 0.76, r * 0.45, r * 0.18, r * 0.6);
      ctx.fillRect(r * 0.58, r * 0.45, r * 0.18, r * 0.6);
      ctx.fillStyle = 'rgba(84,52,120,0.95)';
      ctx.fillRect(-r * 0.82, r * 0.92, r * 0.3, r * 0.16);
      ctx.fillRect(r * 0.52, r * 0.92, r * 0.3, r * 0.16);
      // Salven-Lade-Glühen: Mündungen glühen additive, bevor die Salve kommt
      if (charge > 0) {
        glowCircle(ctx, -r * 0.67, r * 1.06, r * 0.3, 'rgba(216,143,255,0.9)', charge * 0.6);
        glowCircle(ctx, r * 0.67, r * 1.06, r * 0.3, 'rgba(216,143,255,0.9)', charge * 0.6);
      }
      // Mündungsblitz: heller Schlag an beiden Läufen nach dem Schuss
      if (this.muzzle > 0) {
        glowCircle(ctx, -r * 0.67, r * 1.14, r * (0.28 + this.muzzle * 0.25), 'rgba(245,235,255,0.95)', this.muzzle * 0.85);
        glowCircle(ctx, r * 0.67, r * 1.14, r * (0.28 + this.muzzle * 0.25), 'rgba(245,235,255,0.95)', this.muzzle * 0.85);
      }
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
/* HP-Schwellen (Anteile), bei denen der Boss nacheinander eine zufällige
   seiner 4 Düsen verliert: 80 % -> 60 % -> 40 % -> 20 % */
const BOSS_NOZZLE_THRESH = [0.8, 0.6, 0.4, 0.2];
// Tier-Eskalation: Laser (Tier 2+) und Raketen-Pods (Tier 3+)
const BOSS_LASER_CHARGE = 1.2;   // s Ladezeit, bevor der Streiflauf startet
const BOSS_LASER_FIRE = 2.2;     // s Laufdauer des Streifens
const BOSS_LASER_SWEEP = 0.45;   // rad Ausschlag um senkrecht (±)
const BOSS_POD_DEPLOY = 0.7;     // s Ausfahrzeit der Raketen-Pods nach Ankunft
const BOSS_POD_RETRACT = 0.35;   // s Einfahrzeit nach der Salve (Nachlade-Pause)
const ROCKET_DEPLOY_LEAD = 1.0;  // s: Pods fahren SO lange vor der Salve aus —
                                 // der Servo-Sound (rocketPodsExtend) ist die
                                 // akustische Vorwarnung, die Rohre glühen mit
const ROCKET_SPLASH_R = 70;      // px: Schaden-Radius einer abgeschossenen
                                 // Rakete (sichtbar als Shockwave-Ring)
const ROCKET_SPLASH_DMG = 3;     // Flächenschaden für Jets im Radius
                                 // (mittlerer Treffer — Direkttreffer: 90 % Max-HP)

class Boss {
  constructor(wave, game) {
    this.game = game;
    this.x = CONFIG.W / 2;
    this.y = -160;
    this.r = 62;
    const tier = Math.max(1, Math.round(wave / CONFIG.BOSS_EVERY));
    this.tier = tier;      // Begegnungs-Stufe — schaltet Flugverhalten + Spezialwaffen frei
    this.maxHp = Math.round(CONFIG.BOSS_BASE_HP * (1 + (tier - 1) * 0.7));
    this.hp = this.maxHp;
    this.phase = 0;
    this.rage = 0;         // visuelle Phasen-Eskalation (0..1, folgt phase geglättet)
    this.entering = true;
    this.attackTimer = 1.6;
    this.moveT = 0;
    this.t = 0;
    this.flash = 0;
    this.dead = false;
    this.spiralAng = 0;
    this.smoke = [];      // Rauch-Partikel der 4 Düsen (Weltkoordinaten)
    this.smokeAcc = 0;    // Spawn-Timer für Rauch
    this.shieldAge = 0;   // Sekunden seit Aktivierung (für Einblendung)
    this._rollShieldCycle(); // naechste Pause + kuenftige Activierungszeit nach Waffenstufe
    this.shield = 10;     // erste 10s hat der Boss immer seinen Schild aktiv
    this.shieldHitT = 0;  // Aufblitz-Zeit wenn der Schild beschossen wird
    // Düsenschwund: bei 80/60/40/20 % HP explodiert nacheinander eine
    // zufällige Düse; der Tod (0 % HP) läuft als Ketten-Explosion
    this.nozzleDead = [false, false, false, false];
    this.nozzleStage = 0;    // wie viele Schwellen schon überschritten wurden
    this.dying = false;      // Ketten-Tod aktiv
    this.dieT = 0;           // Sekunden seit Todesstoß
    this.deathAcc = 0;       // Takt-Timer für die Detonations-Kette
    // --- Tier-Eskalation (deterministisch pro Begegnung) ---
    // Flug: Tier 1 schwingt (sway), Tier 2 gleitet auf den Spieler + Ausfallschritt
    // (hunter), Tier 3+ fliegt Acht (figure8). Tier 4+ = 30 % schnelleres Tempo.
    this.fly = this.tier >= 3 ? 'figure8' : (this.tier === 2 ? 'hunter' : 'sway');
    this.flyTempo = this.tier >= 4 ? 1.3 : 1;
    this.dashT = 0;          // hunter: Restzeit des aktuellen Ausfallschritts
    this.dashCd = 1.5;       // hunter: Countdown bis zum nächsten Ausfallschritt
    // Laser (Tier 2+): erster Streiflauf kurz nach Ankunft, dann lange Pause
    this.laserTimer = this.tier >= 2 ? rand(4, 6) : 0;
    this.laserState = 'idle';   // idle | charge | fire
    this.laserT = 0;
    this.laserAng = Math.PI / 2;
    this.laserDir = 1;          // Streif-Richtung: startet auf der Spieler-Seite
    // Raketen-Pods (Tier 3+): Zyklus aus Einfahren -> Ausfahren (Servo-
    // Sound als Vorwarnung) -> Salve -> wieder Einfahren (Nachladen)
    this.podsOut = 0;
    this.podDeploying = false;  // fährt gerade aus (Animation läuft)
    this.podRetracting = false; // fährt gerade ein (Nachlade-Pause nach Salve)
    this.podCycle = false;      // erste Ausfahrt schon angestossen?
    this.rocketTimer = this.tier >= 3 ? rand(3.5, 5) : 0;
  }

  // Schild-Zyklus nach Waffenstufe wuerfeln: niedrige Stufen (unter 5 noch
  // KEINE Raketen, koennen den Schild nicht durchbrechen) bekommen kuerzere
  // Schilde mit laengerer Pause, damit der Kampf kein reines Warten wird;
  // ab Stufe 5 (Raketen durchschlagen den Schild) wird der Rhythmus laenger
  // und dichter — der Schild wird zum taktischen Element statt zur Mauer
  _rollShieldCycle() {
    // 2P: die hoehere Waffenstufe der beiden piloten zaehlt (Team-Wert)
    let wl = 1;
    if (this.game) {
      const p1 = this.game.player, p2 = this.game.player2;
      if (p1) wl = Math.max(wl, p1.weaponLevel);
      if (p2) wl = Math.max(wl, p2.weaponLevel);
    }
    // aktiv: Stufe 1 ~2,5–3,5s ... Stufe 5 ~4,5–5,5s ... Stufe 6 ~5,0–6,0s
    this.shield = clamp(2.5 + wl * 0.5 + rand(-0.5, 0.5), 2.0, 6.5);
    // Pause: Stufe 1 ~2,4–3,4s ... Stufe 5 ~1,4–2,4s ... Stufe 6 ~1,1–2,1s
    this.shieldCd = clamp(3.1 - wl * 0.25 + rand(-0.5, 0.5), 1.0, 3.5);
    this.shieldAge = 0;
  }

  // Lokale Positionen der 4 geschwenkten Düsen (Winkel a = Neigung)
  _nozzles() {
    const r = this.r;
    return [
      { x: -r * 0.95, y: -r * 0.55, a: -0.35 },
      { x: -r * 0.55, y: -r * 0.78, a: -0.18 },
      { x: r * 0.55, y: -r * 0.78, a: 0.18 },
      { x: r * 0.95, y: -r * 0.55, a: 0.35 },
    ];
  }

  // Rauch spawning + Integration (Weltkoordinaten => Schweif zieht hinterher)
  // Ab 50% Huelle wird der Ausstoss kontinuierlich viel dicker (bis 10x)
  _smokeStep(dt) {
    const frac = this.hp / this.maxHp;
    const dmg = frac < 0.5 ? (0.5 - frac) / 0.5 : 0;
    this.smokeAcc += dt * (1 + dmg * 9);
    while (this.smokeAcc >= 0.045) {
      this.smokeAcc -= 0.045;
      const nozzles = this._nozzles();
      for (let i = 0; i < nozzles.length; i++) {
        const nz = nozzles[i];
        const wx = this.x + nz.x + Math.sin(nz.a) * 12;
        const wy = this.y + nz.y - Math.cos(nz.a) * 12;
        if (this.nozzleDead[i]) {
          // abgerauchte Düse: nur noch spärlicher Ruß + Glut-Funkchen
          if (chance(0.4)) {
            this.smoke.push({
              x: wx + rand(-3, 3), y: wy + rand(-2, 2),
              vx: rand(-14, 14), vy: rand(-30, -8),
              r: rand(5, 9), gr: rand(14, 26),
              life: 1, decay: rand(0.3, 0.5),
              sway: rand(0, TAU), dark: true,
            });
          }
          if (chance(0.25) && this.game) this.game.particles.spark(wx, wy, '#ff9d5d');
          continue;
        }
        const big = Math.random() < 0.18;
        // Rauch stiessst rundum kräftig aus (alle Richtungen)...
        const ang = rand(0, TAU);
        const sp = rand(big ? 34 : 60, big ? 95 : 170);
        this.smoke.push({
          x: wx + rand(-3, 3), y: wy + rand(-2, 2),
          vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
          r: big ? rand(9, 14) : rand(3, 8),
          gr: big ? rand(20, 36) : rand(12, 26),
          life: 1, decay: big ? rand(0.4, 0.7) : rand(0.5, 0.9),
          sway: rand(0, TAU),
        });
      }
    }
    const cap = 240 + Math.round(dmg * 760);   // bei fast 0 HP bis zu 1000 Partikel
    if (this.smoke.length > cap) this.smoke.splice(0, this.smoke.length - cap);
    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const s = this.smoke[i];
      s.x += (s.vx + Math.sin(s.sway + s.life * 7) * 11) * dt;
      s.y += s.vy * dt;
      // Starke Bremsung in beide Richtungen: die Wolke kommt zum Stehen
      // und schwebt als stehender Nebel weiter, bevor sie verwascht
      const drag = 1 - dt * 2.4;
      s.vx *= drag;
      s.vy *= drag;
      s.r += s.gr * dt;
      s.life -= s.decay * dt;
      if (s.life <= 0) {
        const last = this.smoke.pop();
        if (i < this.smoke.length) this.smoke[i] = last;   // swap-remove
      }
    }
  }

  _drawSmoke(ctx) {
    const p = this.smoke;
    if (!p.length) return;
    for (let i = 0; i < p.length; i++) {
      const s = p[i];
      // abgebrannte Stellen / Todes-Kette: deutlich dunklerer Ruß
      const a = clamp(s.life, 0, 1) * (s.dark ? 0.5 : 0.42);
      ctx.fillStyle = s.dark ? 'rgba(36,38,46,' + a.toFixed(3) + ')'
                             : 'rgba(96,100,112,' + a.toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill();
    }
  }

  // Eine Düse wird abgeraucht: Knall, Funken-Kugel, Metall-Trümmer mit
  // Schwerkraft, Feuer, dicker Rußstoß + Screenshake (Weltkoordinaten)
  _destroyNozzle(i, game) {
    this.nozzleDead[i] = true;
    const nz = this._nozzles()[i];
    const wx = this.x + nz.x + Math.sin(nz.a) * 12;
    const wy = this.y + nz.y - Math.cos(nz.a) * 12;
    game.particles.explosion(wx, wy, '#ff9d5d', 26, 1.1);
    // Trümmer: schwer, zischen mit Schwerkraft nach unten
    for (let k = 0; k < 14; k++) {
      game.particles.emit(wx, wy, {
        angle: rand(0, TAU), speed: rand(50, 230),
        life: rand(0.5, 1.1), size: rand(2, 4.5),
        color: pick(['#5a6270', '#3a4150', '#767f8f', '#2c3442']),
        drag: 0.94, grav: 300,
      });
    }
    // Feuer: heiß, steigt kurz auf
    for (let k = 0; k < 10; k++) {
      game.particles.emit(wx, wy, {
        angle: rand(0, TAU), speed: rand(30, 140),
        life: rand(0.25, 0.6), size: rand(3, 6),
        color: pick(['#ff7847', '#ffb347', '#fff3b0']),
        drag: 0.88, grav: -60,
      });
    }
    // Rußstoß über das Rauch-System (dark-Flag => ruhiger, dunklerer Rauch)
    for (let k = 0; k < 12; k++) {
      const a = rand(0, TAU), sp = rand(30, 120);
      this.smoke.push({
        x: wx + rand(-4, 4), y: wy + rand(-4, 4),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20,
        r: rand(8, 15), gr: rand(22, 40),
        life: 1, decay: rand(0.25, 0.45),
        sway: rand(0, TAU), dark: true,
      });
    }
    SoundFX.explosion(0.55);
    game.shake(6);
  }

  // Ketten-Tod (~1 s Detonationskette über den ganzen Rumpf), dann finale
  // Explosion + Beute + Ansage. Danach entfernt game._sweep den Boss.
  _deathStep(dt, game) {
    const DURATION = 1.05;
    this.dieT += dt;
    if (this.dieT < DURATION) {
      this.deathAcc += dt;
      while (this.deathAcc >= 0.12) {
        this.deathAcc -= 0.12;
        const a = rand(0, TAU), d = rand(0, this.r * 1.15);
        const ex = this.x + Math.cos(a) * d;
        const ey = this.y + Math.sin(a) * d * 0.75;
        game.particles.explosion(ex, ey, pick(['#ff9d5d', '#ffb347', '#ff7847']), 20, 1.1);
        for (let k = 0; k < 5; k++) {
          game.particles.emit(ex, ey, {
            angle: rand(0, TAU), speed: rand(60, 240),
            life: rand(0.4, 0.9), size: rand(2, 4),
            color: pick(['#5a6270', '#3a4150', '#767f8f']),
            drag: 0.94, grav: 300,
          });
        }
        SoundFX.explosion(rand(0.45, 0.75));
        game.shake(5);
        this.flash = 1;   // weisser Strobos auf dem Rumpf pro Detonation
      }
      // Rußwolke um den explodierenden Rumpf
      if (chance(0.5)) {
        const a = rand(0, TAU), d = rand(0, this.r);
        this.smoke.push({
          x: this.x + Math.cos(a) * d, y: this.y + Math.sin(a) * d * 0.8,
          vx: rand(-30, 30), vy: rand(-40, 10),
          r: rand(10, 18), gr: rand(26, 44),
          life: 1, decay: rand(0.3, 0.5),
          sway: rand(0, TAU), dark: true,
        });
      }
    }
    if (this.dieT >= DURATION && !this.dead) {
      // finale Detonation + reiche Beute (wie der bisherige Sofort-Tod)
      this.dead = true;
      game.score += CONFIG.SCORE_BOSS_BONUS;
      SoundFX.explosion(1);
      SoundFX.explosion(1);
      game.shake(20);
      game.flashT = 0.3;
      for (let i = 0; i < 5; i++) {
        game.particles.explosion(this.x + rand(-60, 60), this.y + rand(-40, 40), '#ff9d5d', 30, 1.3);
      }
      for (let i = 0; i < 7; i++) {
        game.pickups.push(new Pickup('coin', this.x + rand(-70, 70), this.y + rand(-30, 30)));
      }
      game.pickups.push(new Pickup('weapon', this.x, this.y));
      game.banner('BOSS BESIEGT', '+' + CONFIG.SCORE_BOSS_BONUS + ' Punkte', 2.2);
    }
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
    const p = game.nearestPlayer(this.x, this.y);   // 2P: der naechste Jet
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

  /* --- Tier 2+: roter Laser -------------------------------------------
     Eigener Taktgeber (kein Teil des Bullet-Hellen-Pools): lädt ~1,2 s auf
     (dünner Faden + wachsender Glut am Sensor-Schlitz), dann streift der
     Balken ~2,2 s lang langsam von der Spieler-Seite zur anderen (±0,45 rad
     um senkrecht). Danach lange Pause (~6,5–8,5 s). Tier 4+: Doppellaser. */
  _laserStep(dt, game) {
    if (this.laserState === 'idle') {
      this.laserTimer -= dt;
      const p = game.nearestPlayer(this.x, this.y);   // 2P: der naechste Jet
      if (this.laserTimer <= 0 && p && !p.dead) {
        this.laserState = 'charge';
        this.laserT = 0;
        this.laserDir = (p.x >= this.x) ? 1 : -1;   // Streife startet Spieler-Seite
        SoundFX.bossLaserCharge();
      }
      return;
    }
    this.laserT += dt;
    if (this.laserState === 'charge') {
      if (this.laserT >= BOSS_LASER_CHARGE) {
        this.laserState = 'fire';
        this.laserT = 0;
        SoundFX.bossLaserFire();
      }
      return;
    }
    // fire: langsamer Streiflauf von -SWEEP nach +SWEEP (Richtung startet Spieler-Seite)
    const k = clamp(this.laserT / BOSS_LASER_FIRE, 0, 1);
    this.laserAng = Math.PI / 2 - BOSS_LASER_SWEEP * this.laserDir
                   + 2 * BOSS_LASER_SWEEP * this.laserDir * k;
    if (k >= 1) {
      SoundFX.bossLaserBeamOff();   // Balken zu Ende: Drohne erlischt mit
      this.laserState = 'idle';
      this.laserTimer = rand(6.5, 8.5);
      return;
    }
    this._laserDamage(game);
  }

  // Aktive Balken-Winkel (Tier 4+: zwei versetzte Säulen)
  _laserBeams() {
    if (this.tier >= 4) return [this.laserAng - 0.16, this.laserAng + 0.16];
    return [this.laserAng];
  }

  _laserDamage(game) {
    const ex = this.x, ey = this.y + this.r * 0.42;   // Emitter = Sensor-Schlitz
    // 2P: beide Piloten werden gegen den Balken geprueft
    const pilots = [game.player, game.player2];
    for (const p of pilots) {
      if (!p || p.dead || p.invuln > 0) continue;
      for (const a of this._laserBeams()) {
        const dx = p.x - ex, dy = p.y - ey;
        const dirx = Math.cos(a), diry = Math.sin(a);
        const proj = dx * dirx + dy * diry;
        if (proj < 0) continue;                          // hinter dem Emitter
        const perp = Math.abs(dx * diry - dy * dirx);    // Abstand zur Balken-Linie
        if (perp < 9 + p.r * 0.55) {
          const hp0 = p.hp;
          // Laser streift schwer: 2× (Kontaktschaden + 1)
          p.damage((CONFIG.CONTACT_DAMAGE + 1) * 2, game); // Respawn-Unverwundbarkeit greift
          if (game._hitRumble) game._hitRumble(hp0, p);
          return;
        }
      }
    }
  }

  /* --- Tier 3+: Raketen-Pods ------------------------------------------
     Salven mit eigenem Takt (~4,5–6,5 s): 2 Raketen (Tier 3) bzw. 4 (Tier 4+),
     abwechselnd aus beiden Pods. Langsam (210 vs. 340 Spieler-Speed), ~1,1 s
     leichte Lenkung, dann geradeaus — mit 4 HP abschießbar, aber der
     Einschlag schlägt 90 % der Max-HP zu.
     Pod-Zyklus als lesbares Telegraph: nach jeder Salve fahren die Pods ein
     (Nachladen); ROCKET_DEPLOY_LEAD s vor dem nächsten Abschuss fahren sie
     mit furchterregendem Servo-Sound wieder aus und die Rohrmündungen glühen. */
  _rocketStep(dt, game) {
    this.rocketTimer -= dt;
    // Ausfahr-Trigger: erste Ausfahrt sofort nach Ankunft, danach rechtzeitig
    // vor Salven-Ende — der Servo-Sound läuft synchron zur Animation
    if (!this.podDeploying && !this.podRetracting && this.podsOut < 1 &&
        (this.rocketTimer <= ROCKET_DEPLOY_LEAD || !this.podCycle)) {
      this.podCycle = true;
      this.podDeploying = true;
      SoundFX.rocketPodsExtend();
    }
    // Pod-Animation (Aus- / Einfahrt, jeweils glatt über podsOut 0..1)
    if (this.podDeploying) {
      this.podsOut = Math.min(1, this.podsOut + dt / BOSS_POD_DEPLOY);
      if (this.podsOut >= 1) this.podDeploying = false;
    } else if (this.podRetracting) {
      this.podsOut = Math.max(0, this.podsOut - dt / BOSS_POD_RETRACT);
      if (this.podsOut <= 0) this.podRetracting = false;
    }
    if (this.rocketTimer > 0) return;
    if (!game.anyPlayerAlive()) { this.rocketTimer = 0.4; return; }
    // Pods noch nicht ganz draußen (Animation läuft): kurz erneut versuchen
    if (this.podsOut < 1) { this.rocketTimer = 0.4; return; }
    this.attackRockets(game);
    this.podRetracting = true;   // Nachladen: Pods fahren nach der Salve ein
    this.rocketTimer = rand(4.5, 6.5) / this.flyTempo;
  }

  attackRockets(game) {
    const n = this.tier >= 4 ? 4 : 2;
    SoundFX.rocketLaunch();
    SoundFX.rocketFlightOn(6);   // Flug-Drohne läuft über die Salve hinweg
    for (let i = 0; i < n; i++) {
      const side = (i % 2 === 0) ? -1 : 1;
      const pod = this._podPos(side);
      // Tier 4+: zwei Raketen je Pod nacheinander versetzt (Fächer + Reihen-
      // versatz), damit die Salve lesbar statt als Deckung zu fliegen scheint
      const pair = Math.floor(i / 2);
      const spread = this.tier >= 4 ? 0.14 + pair * 0.2 : 0.22;
      const ang = Math.PI / 2 + side * spread + rand(-0.06, 0.06);
      const sp = 210;
      game.bullets.push(new Bullet(
        pod.x, pod.y + (pair ? 7 : -7), Math.cos(ang) * sp, Math.sin(ang) * sp,
        {
          r: 7, color: '#ff8c42', kind: 'rocket', damage: 2,
          hp: 4, homing: 1.3, homingTime: 1.1, seekPlayer: true,
          trailColor: '#9aa2ad', life: 5,
        }
      ));
      game.particles.explosion(pod.x, pod.y, '#ffb347', 5, 0.4);   // Start-Feuer
    }
    game.shake(3);
  }

  // Weltposition eines ausgefahrenen Pods an der Flügelspitze (wie in draw)
  _podPos(side) {
    return { x: this.x + side * this.r * 1.42, y: this.y + this.r * 0.34 };
  }

  update(dt, game) {
    this.t += dt;
    if (this.flash > 0) this.flash -= dt * 14;
    this._smokeStep(dt);
    const f = this.hp / this.maxHp;
    // Ketten-Tod hat Vorrang: kein Angriff, keine Bewegung mehr
    if (this.dying) { this._deathStep(dt, game); return; }
    // Düsenschwund: bei 80/60/40/20 % HP fliegt nacheinander eine zufällige
    // intakte Düse ab (die Schleife deckt auch Mehrfach-Überschreitung ab)
    while (this.nozzleStage < BOSS_NOZZLE_THRESH.length &&
           f <= BOSS_NOZZLE_THRESH[this.nozzleStage]) {
      const alive = [];
      for (let i = 0; i < 4; i++) if (!this.nozzleDead[i]) alive.push(i);
      if (!alive.length) break;
      this._destroyNozzle(pick(alive), game);
      this.nozzleStage++;
    }
    this.phase = f > 0.66 ? 0 : (f > 0.33 ? 1 : 2);
    // Visuelle Eskalation folgt der HP-Phase geglättet (0 = cyan, 1 = rotglühend)
    this.rage += (this.phase * 0.5 - this.rage) * Math.min(1, dt * 1.5);

    if (this.entering) {
      this.y += 130 * dt;
      // Das Initialschild zählt schon während des Anflug-Flugs mit
      if (this.shield > 0) { this.shield -= dt; this.shieldAge += dt; }
      if (this.y >= 140) { this.y = 140; this.entering = false; }
      return;
    }
    // Die Raketen-Pods steuert _rocketStep (Aus-/Einfahr-Zyklus + Salven-Takt)
    this.moveT += dt * this.flyTempo;
    const range = CONFIG.W / 2 - 90;
    if (this.fly === 'hunter') {
      // Jäger (Tier 2): gleitet auf die Spieler-X zu; alle ~2,2–3,4 s ein
      // ruckartiger Ausfallschritt-Burst — drückend, aber sehbar.
      // 2P: folgt dem naechsten lebenden Piloten
      const p = game.nearestPlayer(this.x, this.y);
      const tx = (p && !p.dead) ? clamp(p.x, 60, CONFIG.W - 60) : CONFIG.W / 2;
      this.dashCd -= dt;
      if (this.dashCd <= 0) { this.dashT = 0.4; this.dashCd = rand(2.2, 3.4); }
      if (this.dashT > 0) this.dashT -= dt;
      const sp = (this.dashT > 0 ? 250 : 75) * this.flyTempo;
      const dx = tx - this.x;
      this.x += clamp(dx, -sp * dt, sp * dt);
      this.y = 140 + Math.sin(this.moveT * 1.1) * 16;
    } else if (this.fly === 'figure8') {
      // Acht (Tier 3+): x schwingt langsam, y doppelt so schnell → 8-Muster
      this.x = CONFIG.W / 2 + Math.sin(this.moveT * 0.55) * range;
      this.y = 140 + Math.sin(this.moveT * 1.1) * 30;
    } else {
      // sway (Tier 1) — unveränderte Basis-Schaukel
      this.x = CONFIG.W / 2 + Math.sin(this.moveT * 0.6) * range;
      this.y = 140 + Math.sin(this.moveT * 1.3) * 12;
    }

    this.attackTimer -= dt;
    if (this.attackTimer <= 0 && game.anyPlayerAlive()) {
      this.doAttack(game);
      this.attackTimer = Math.max(0.55, 1.5 - this.phase * 0.35) * rand(0.85, 1.15) / this.flyTempo;
    }

    // Spezialwaffen nach Tier-Freischaltung (eigene Taktgeber, lange Telegraphen)
    if (this.tier >= 2) this._laserStep(dt, game);
    if (this.tier >= 3) this._rocketStep(dt, game);

    // Zufällige Schild-Zyklen: kurze Zeit aktiv, laenger Pause — nur Raketen
    // (kind 'missile') durchschlagen den Schild, alles andere wird abgewehrt.
    // Dauer + Pause skalieren mit der Waffenstufe (siehe _rollShieldCycle)
    if (this.shieldHitT > 0) this.shieldHitT -= dt;
    if (this.shield > 0) {
      this.shield -= dt;
      this.shieldAge += dt;
    } else {
      this.shieldCd -= dt;
      if (this.shieldCd <= 0) {
        this._rollShieldCycle();
        SoundFX.shield();
      }
    }
  }

  draw(ctx) {
    // Rauchsäulen der 4 Düsen (Weltkoordinaten, hinter dem Rumpf)
    this._drawSmoke(ctx);

    const col = this.flash > 0.4 ? '#ffffff' : null;   // nur ein kurzer Blinzler pro Treffer, kein Dauer-Weiss
    ctx.save();
    ctx.translate(this.x, this.y);
    const r = this.r;

    // Phasen-Eskalation: heat folgt der HP-Phase geglättet — die Akzente
    // kippen von ruhigem Cyan über Orange zu rotglühend (Ziele 0/0.5/1)
    const heat = this.rage;
    let ar, ag, ab;
    if (heat < 0.5) {                                  // Cyan -> Orange
      const k = heat * 2;
      ar = 53 + 202 * k; ag = 224 - 67 * k; ab = 255 - 162 * k;
    } else {                                           // Orange -> Rotglut
      const k = (heat - 0.5) * 2;
      ar = 255; ag = 157 - 93 * k; ab = 93 - 45 * k;
    }
    const ACC = (a) => 'rgba(' + (ar | 0) + ',' + (ag | 0) + ',' + (ab | 0) + ',' + a + ')';
    const ACCS = 'rgb(' + (ar | 0) + ',' + (ag | 0) + ',' + (ab | 0) + ')';

    // Angriffs-Telegraph: in den letzten ~0,5s vor einer Salve flackern
    // Kern + Düsenmäuler als einzige Vorwarnung
    const tele = (!this.entering && this.attackTimer < 0.5) ? clamp(1 - this.attackTimer / 0.5, 0, 1) : 0;
    const flick = tele > 0 ? (0.65 + 0.35 * Math.sin(this.t * 42)) : 1;

    // Kern-Puls wird in höheren Phasen schneller + unruhige Turbulenz
    const pulse = 0.6 + 0.4 * Math.sin(this.t * (6 + heat * 5));
    const turb = heat * 0.18 * Math.sin(this.t * 23 + 1.7) * Math.sin(this.t * 11);

    // Stealth-Flügel (eckig, fast schwarz, Akzent-Kantenlicht)
    const wg = ctx.createLinearGradient(0, -r, 0, r);
    wg.addColorStop(0, '#232b38');
    wg.addColorStop(1, '#101319');
    ctx.fillStyle = col || wg;
    ctx.strokeStyle = ACC(0.4); ctx.lineWidth = 1.5;
    poly(ctx, [
      [0, -r * 0.95], [r * 1.5, r * 0.15], [r * 0.55, r * 0.35], [r * 0.3, r * 0.9],
      [0, r * 0.6], [-r * 0.3, r * 0.9], [-r * 0.55, r * 0.35], [-r * 1.5, r * 0.15],
    ]);
    ctx.fill(); ctx.stroke();

    // Kantenlicht-Schimmer: additive Strichel, die über die Vorderkanten laufen
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = ACC((0.1 + 0.07 * pulse).toFixed(3));
    ctx.lineWidth = 2;
    ctx.setLineDash([9, 26]);
    ctx.lineDashOffset = -this.t * 60;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.93); ctx.lineTo(r * 1.46, r * 0.15);
    ctx.moveTo(0, -r * 0.93); ctx.lineTo(-r * 1.46, r * 0.15);
    ctx.stroke();
    ctx.restore();

    // Innere Panzer-Platte (dunklere Mittel-Fazette für den Lagen-Look)
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    poly(ctx, [
      [0, -r * 0.6], [r * 0.6, r * 0.05], [r * 0.22, r * 0.26],
      [0, r * 0.48], [-r * 0.22, r * 0.26], [-r * 0.6, r * 0.05],
    ]);
    ctx.fill();
    ctx.strokeStyle = ACC(0.15); ctx.lineWidth = 1; ctx.stroke();

    // Panel-Linien: Kiellinie, Flügel-Grat + zusätzliche Panzer-Nähte
    ctx.strokeStyle = ACC(0.18); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, -r * 0.9); ctx.lineTo(0, r * 0.55); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-r * 1.35, r * 0.12); ctx.lineTo(0, -r * 0.35); ctx.lineTo(r * 1.35, r * 0.12); ctx.stroke();
    ctx.strokeStyle = ACC(0.12);
    ctx.beginPath();
    ctx.moveTo(-r * 0.6, r * 0.05); ctx.lineTo(-r * 1.28, r * 0.14);
    ctx.moveTo(r * 0.6, r * 0.05); ctx.lineTo(r * 1.28, r * 0.14);
    ctx.moveTo(-r * 0.3, r * 0.27); ctx.lineTo(-r * 0.2, r * 0.7);
    ctx.moveTo(r * 0.3, r * 0.27); ctx.lineTo(r * 0.2, r * 0.7);
    ctx.stroke();

    // Raketen-Pods (ab Tier 3): Startkästen gleiten vor jeder Salve aus den
    // Flügeln (Servo-Sound als akustisches Telegraph); 4 Rohrmündungen glühen
    // rot, seit die Ausfahrt startet (ROCKET_DEPLOY_LEAD-Fenster)
    if (this.podsOut > 0.02) {
      const k = this.podsOut * this.podsOut * (3 - 2 * this.podsOut);   // smoothstep
      const tubeGlow = (!this.entering && this.rocketTimer > 0 && this.rocketTimer < ROCKET_DEPLOY_LEAD)
        ? 0.5 + 0.5 * Math.sin(this.t * 30) : 0;
      for (let s = -1; s <= 1; s += 2) {
        ctx.save();
        ctx.translate(s * r * (0.8 + 0.62 * k), r * 0.34);
        // Ausfahr-Schatten zur Flügelseite
        ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-s * r * 0.55, 0); ctx.lineTo(0, 0); ctx.stroke();
        // Startkasten (eckig, wie der Rumpf-Stil)
        ctx.fillStyle = col || '#1a2029';
        ctx.strokeStyle = ACC(0.35); ctx.lineWidth = 1.5;
        poly(ctx, [
          [-r * 0.26, -r * 0.15], [r * 0.26, -r * 0.15], [r * 0.3, 0],
          [r * 0.26, r * 0.15], [-r * 0.26, r * 0.15], [-r * 0.3, 0],
        ]);
        ctx.fill(); ctx.stroke();
        // 4 Rohrmündungen (2×2)
        for (let ry = -1; ry <= 1; ry += 2) {
          for (let rx = -1; rx <= 1; rx += 2) {
            const tx = rx * r * 0.12, ty = ry * r * 0.062;
            ctx.fillStyle = '#05070a';
            ctx.beginPath(); ctx.arc(tx, ty, r * 0.045, 0, TAU); ctx.fill();
            if (tubeGlow > 0) {
              ctx.save();
              ctx.globalCompositeOperation = 'lighter';
              glowCircle(ctx, tx, ty, r * 0.075, 'rgba(255,80,40,0.95)', tubeGlow * 0.8);
              ctx.restore();
            }
          }
        }
        ctx.restore();
      }
    }

    // Rücken-Wirbelfaden (glüht, pulsiert — heißer + unruhiger mit der Phase,
    // schwillt beim Angriff an und flackert)
    const coreR = r * (0.28 + tele * 0.16) * (0.8 + pulse * 0.4 + turb);
    glowCircle(ctx, 0, -r * 0.1, coreR, ACC(0.8), 0.7 + tele * 0.25 * flick);
    ctx.strokeStyle = ACC((0.5 + pulse * 0.4).toFixed(2));
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(0, -r * 0.55); ctx.lineTo(0, r * 0.3); ctx.stroke();

    // Sensor-Schlitz (rot) + Scan-Visier mit wanderndem Punkt (schneller mit Phase)
    ctx.fillStyle = 'rgba(255,80,80,' + (0.5 + pulse * 0.5).toFixed(2) + ')';
    ctx.fillRect(-r * 0.16, r * 0.42, r * 0.32, 4);
    const scanX = Math.sin(this.t * (2.3 + heat * 1.8)) * r * 0.12;
    glowCircle(ctx, scanX, r * 0.44, r * 0.13, 'rgba(255,150,120,0.9)', 0.55);
    ctx.fillStyle = '#ffd9c9';
    ctx.beginPath(); ctx.arc(scanX, r * 0.44, 1.7, 0, TAU); ctx.fill();

    // 4 geschwenkte Düsen + Ionen-Flammen (Mäuler glühen beim Angriff auf);
    // abgerauchte Düsen: verkohlter, ausgefranster Stumpf mit glimmender Glut
    const nozzles = this._nozzles();
    for (let i = 0; i < nozzles.length; i++) {
      const nz = nozzles[i];
      ctx.save();
      ctx.translate(nz.x, nz.y);
      ctx.rotate(nz.a);
      if (this.nozzleDead[i]) {
        // verkohltes Gehäuse (stumpfer, dunkler Rest)
        ctx.fillStyle = '#161a22';
        ctx.strokeStyle = 'rgba(0,0,0,0.65)'; ctx.lineWidth = 2;
        poly(ctx, [[-9, 8], [9, 8], [11, -6], [-11, -6]]);
        ctx.fill(); ctx.stroke();
        // ausgefranste Bruchkante mit dunklem Loch dahinter
        ctx.fillStyle = '#05070a';
        poly(ctx, [[-11, -6], [-7, -12], [-3, -7], [1, -13], [5, -8], [9, -12], [11, -6]]);
        ctx.fill();
        // Glut im Inneren — flackert wellenförmig, jeder Stumpf versetzt
        const emb = 0.5 + 0.5 * Math.sin(this.t * (5.5 + i * 1.3) + i * 2.1);
        glowCircle(ctx, 0, -8, 7 + emb * 3, 'rgba(255,110,40,0.9)', 0.3 + emb * 0.35);
        // kleine Flammenzunge, wenn die Glut gerade aufflammt
        if (emb > 0.6) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = 'rgba(255,140,60,0.7)';
          const fl = (emb - 0.6) * 2.5;
          poly(ctx, [[-3.5, -7], [3.5, -7], [rand(-1.5, 1.5), -8 - 5 - fl * 9]]);
          ctx.fill();
          ctx.restore();
        }
      } else {
        ctx.fillStyle = col || '#2c3442';
        ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 2;
        poly(ctx, [[-9, 8], [9, 8], [12, -10], [-12, -10]]);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#0d1015';
        ctx.beginPath(); ctx.ellipse(0, -10, 10, 4.5, 0, 0, TAU); ctx.fill();
        ionFlame(ctx, 0, -11, r * 0.3, r * 0.16, '#eaffff', 'rgba(120,210,255,0.8)');
        if (tele > 0) glowCircle(ctx, 0, -12, 9 + tele * 7, ACC(0.85), tele * 0.55 * flick);
      }
      ctx.restore();
    }

    // Navi-Lichter an den Flügelspitzen (blinkend — Farbe folgt dem Akzent,
    // Tempo steigt mit der Phase)
    if (Math.sin(this.t * (4 + heat * 3)) > 0) {
      ctx.fillStyle = ACCS;
      ctx.beginPath(); ctx.arc(-r * 1.45, r * 0.13, 3, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(r * 1.45, r * 0.13, 3, 0, TAU); ctx.fill();
    }

    // Energieschild: pulsierende, rotierende Blase — wehrt alles ab ausser
    // Raketen; blitzt kurz auf, wenn Beschuss abprallt (shieldHitT)
    if (this.shield > 0) {
      const fadeIn = clamp(this.shieldAge * 3, 0, 1);
      const fadeOut = clamp(this.shield / 0.5, 0, 1);
      const hit = this.shieldHitT > 0 ? clamp(this.shieldHitT / 0.15, 0, 1) : 0;
      const sa = Math.min(fadeIn, fadeOut) * (0.5 + 0.22 * Math.sin(this.t * 9)) + hit * 0.35;
      const rx = r * 1.85, ry = r * 1.45;
      // leichte Fuellung mit randstarkem Glow
      const sg = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, rx);
      sg.addColorStop(0, 'rgba(53,224,255,0)');
      sg.addColorStop(0.78, 'rgba(53,224,255,' + (sa * 0.06).toFixed(3) + ')');
      sg.addColorStop(1, 'rgba(53,224,255,' + (sa * 0.25).toFixed(3) + ')');
      ctx.fillStyle = sg;
      ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, TAU); ctx.fill();
      // zwei gegenlaufig rotierende gestrichelte Ringe
      ctx.save();
      ctx.strokeStyle = 'rgba(140,240,255,' + clamp(sa, 0, 1).toFixed(3) + ')';
      ctx.lineWidth = 2.5 + hit * 2;
      ctx.setLineDash([16, 10]);
      ctx.lineDashOffset = -this.t * 70;
      ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(53,224,255,' + clamp(sa * 0.55, 0, 1).toFixed(3) + ')';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 12]);
      ctx.lineDashOffset = this.t * 55;
      ctx.beginPath(); ctx.ellipse(0, 0, rx * 0.88, ry * 0.88, 0, 0, TAU); ctx.stroke();
      ctx.restore();
    }

    ctx.restore();

    // Roter Laser (Tier 2+) in Weltkoordinaten — über dem Rumpf, damit der
    // Balken scheinbar aus dem Sensor-Schlitz kommt
    if (!this.dying && !this.dead && this.laserState !== 'idle') this._drawLaser(ctx);
  }

  _drawLaser(ctx) {
    const ex = this.x, ey = this.y + this.r * 0.42;   // Emitter = Sensor-Schlitz
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    if (this.laserState === 'charge') {
      // Telegraph: dünner roter Faden, schießt nach unten + Glut schwillt
      const k = clamp(this.laserT / BOSS_LASER_CHARGE, 0, 1);
      const flick = 0.7 + 0.3 * Math.sin(this.t * 42);
      const len = (CONFIG.H - this.y + 200) * (0.25 + 0.75 * k);
      ctx.strokeStyle = 'rgba(255,60,50,' + ((0.2 + 0.5 * k) * flick).toFixed(3) + ')';
      ctx.lineWidth = 1 + 2.5 * k;
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex, ey + len);
      ctx.stroke();
      glowCircle(ctx, ex, ey, 6 + 16 * k, 'rgba(255,70,50,0.95)', (0.3 + 0.55 * k) * flick);
    } else {
      // Streif-Balken: weißer Kern + rote Glutschicht, sanft ein-/ausblending
      const fade = clamp(Math.min(this.laserT * 8, (BOSS_LASER_FIRE - this.laserT) * 6), 0, 1);
      const flick = 0.85 + 0.15 * Math.sin(this.t * 55);
      const len = CONFIG.H + 240;
      for (const a of this._laserBeams()) {
        const tx = ex + Math.cos(a) * len, ty = ey + Math.sin(a) * len;
        ctx.strokeStyle = 'rgba(255,40,30,' + (0.22 * fade * flick).toFixed(3) + ')';
        ctx.lineWidth = 26;
        ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(tx, ty); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,80,55,' + (0.5 * fade).toFixed(3) + ')';
        ctx.lineWidth = 13;
        ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(tx, ty); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,190,170,' + (0.85 * fade).toFixed(3) + ')';
        ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(tx, ty); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,' + (0.9 * fade).toFixed(3) + ')';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(tx, ty); ctx.stroke();
      }
      glowCircle(ctx, ex, ey, 24, 'rgba(255,70,50,0.95)', 0.85 * fade * flick);
    }
    ctx.restore();
  }
}

/* ============================================================
   PICKUP  (coin / weapon / health / bomb / wingman)
   ============================================================ */
const PICKUP_COLORS = { coin: '#ffd23f', weapon: '#35e0ff', health: '#49f7a1', bomb: '#ff9d5d', wingman: '#ffd23f', laser: CONFIG.LASER_COLOR, shield: CONFIG.SHIELD_COLOR };

class Pickup {
  constructor(type, x, y) {
    this.type = type;
    this.x = x; this.y = y;
    this.r = type === 'coin' ? 9 : 13;
    this.vy = 95;
    this.t = rand(0, 10);
    this.dead = false;
    this.magnetTarget = null;   // Spieler, dem der Magnet gehört (2P: Neusuch bei dessen Tod)
    this.color = PICKUP_COLORS[type] || '#fff';
  }

  update(dt, game) {
    this.t += dt;
    // Magnet: zieht zum Einsammler. 2P-Latch: einmal ausgewählter Spieler;
    // stirbt er, sucht der Magnet bei dem anderen weiter.
    let p = this.magnetTarget;
    if (p && p.dead) p = this.magnetTarget = null;
    if (!p) {
      const p1 = game.player;
      const p2 = game.player2;
      if (p1 && !p1.dead && dist(this.x, this.y, p1.x, p1.y) < p1.magnetRadius) p = this.magnetTarget = p1;
      else if (p2 && !p2.dead && dist(this.x, this.y, p2.x, p2.y) < p2.magnetRadius) p = this.magnetTarget = p2;
    }
    if (p) {
      const a = angleTo(this.x, this.y, p.x, p.y);
      const sp = 420;
      this.x += Math.cos(a) * sp * dt;
      this.y += Math.sin(a) * sp * dt;
      return;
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
    } else if (this.type === 'wingman') {
      // Crate mit goldenem Rahmen + Jet-Icon — wie das Waffen-Upgrade, nur in Gold
      ctx.fillStyle = '#3a2c0c';
      ctx.strokeStyle = this.color; ctx.lineWidth = 2;
      this._roundRect(ctx, -r, -r, r * 2, r * 2, 4); ctx.fill(); ctx.stroke();
      ctx.save();
      ctx.rotate(Math.sin(this.t * 2.2) * 0.08);   // Icon leicht wiegend
      const s = r * 0.6;
      ctx.fillStyle = '#d9a62e';
      // Deltaflügel
      poly(ctx, [[0, -s * 0.3], [s, s * 0.5], [s * 0.15, s * 0.35], [0, s * 0.45], [-s * 0.15, s * 0.35], [-s, s * 0.5]]);
      ctx.fill();
      // Heckflossen
      poly(ctx, [[s * 0.08, s * 0.45], [s * 0.45, s * 0.9], [s * 0.12, s * 0.75]]);
      ctx.fill();
      poly(ctx, [[-s * 0.08, s * 0.45], [-s * 0.45, s * 0.9], [-s * 0.12, s * 0.75]]);
      ctx.fill();
      // Rumpf
      ctx.fillStyle = '#ffd23f';
      poly(ctx, [[0, -s], [s * 0.16, -s * 0.35], [s * 0.13, s * 0.62], [0, s * 0.8], [-s * 0.13, s * 0.62], [-s * 0.16, -s * 0.35]]);
      ctx.fill();
      // Cockpit
      ctx.fillStyle = '#9ff3ff';
      ctx.beginPath(); ctx.arc(0, -s * 0.38, s * 0.14, 0, TAU); ctx.fill();
      ctx.restore();
    } else if (this.type === 'laser') {
      // Crate mit grünem Rahmen + Laser-Symbol — wie beim Wingman:
      // dunkle Crate, farbiger Rahmen, Symbol mittig
      ctx.fillStyle = '#0c2b16';
      ctx.strokeStyle = this.color; ctx.lineWidth = 2;
      this._roundRect(ctx, -r, -r, r * 2, r * 2, 4); ctx.fill(); ctx.stroke();
      ctx.save();
      ctx.scale(0.8, 0.8);   // Symbol in die Crate einpassen
      const pulse = 0.7 + 0.3 * Math.sin(this.t * 7);
      // Emitter (dunkle Raute mit grünem Rahmen)
      ctx.fillStyle = '#0c2b16';
      ctx.strokeStyle = this.color; ctx.lineWidth = 2;
      poly(ctx, [[0, r * 0.22], [r * 0.44, r * 0.62], [0, r * 1.02], [-r * 0.44, r * 0.62]]);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = this.color;
      ctx.beginPath(); ctx.arc(0, r * 0.62, r * 0.14, 0, TAU); ctx.fill();
      // Strahl: Außenglühen, Mitte, weiß-glühender Kern (additiv)
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.strokeStyle = this.color;
      ctx.globalAlpha = 0.4 * pulse;
      ctx.lineWidth = r * 0.5;
      ctx.beginPath(); ctx.moveTo(0, r * 0.3); ctx.lineTo(0, -r * 0.95); ctx.stroke();
      ctx.globalAlpha = 0.85 * pulse;
      ctx.lineWidth = r * 0.23;
      ctx.beginPath(); ctx.moveTo(0, r * 0.3); ctx.lineTo(0, -r * 0.95); ctx.stroke();
      ctx.strokeStyle = '#eafff0';
      ctx.globalAlpha = 0.95;
      ctx.lineWidth = r * 0.11;
      ctx.beginPath(); ctx.moveTo(0, r * 0.3); ctx.lineTo(0, -r * 0.95); ctx.stroke();
      // Flaren-Kreuz + helle Spitze
      ctx.globalAlpha = 0.7 * pulse;
      ctx.strokeStyle = this.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-r * 0.7, -r * 0.45); ctx.lineTo(r * 0.7, -r * 0.45); ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#eafff0';
      ctx.beginPath(); ctx.arc(0, -r * 0.95, r * 0.16 * (0.8 + 0.4 * pulse), 0, TAU); ctx.fill();
      ctx.restore();
      ctx.restore();   // Scale-Wrapper
    } else if (this.type === 'shield') {
      // Crate mit türkisen Rahmen + Wappen — wie beim Wingman
      ctx.fillStyle = '#062422';
      ctx.strokeStyle = this.color; ctx.lineWidth = 2;
      this._roundRect(ctx, -r, -r, r * 2, r * 2, 4); ctx.fill(); ctx.stroke();
      // Türkises Schild-Symbol: Wappenform mit innerer Kontur und
      // pulsierendem Kern — Vorglühen über additiven Umrissstrich
      const pulse = 0.7 + 0.3 * Math.sin(this.t * 6);
      ctx.save();
      ctx.scale(0.8, 0.8);   // Wappen in die Crate einpassen
      ctx.lineJoin = 'round';
      // 1) Vorglühen: dicker, transparenter Umrissstrich (additiv)
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = this.color;
      ctx.globalAlpha = 0.3 * pulse;
      ctx.lineWidth = r * 0.34;
      ctx.beginPath();
      ctx.moveTo(-r * 0.62, -r * 0.55);
      ctx.quadraticCurveTo(0, -r * 0.78, r * 0.62, -r * 0.55);
      ctx.lineTo(r * 0.62, r * 0.05);
      ctx.quadraticCurveTo(r * 0.55, r * 0.6, 0, r * 0.88);
      ctx.quadraticCurveTo(-r * 0.55, r * 0.6, -r * 0.62, r * 0.05);
      ctx.closePath();
      ctx.stroke();
      // 2) Gefülltes Schild: dunkles Türkis, heller Rahmen
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#0a3330';
      ctx.strokeStyle = this.color; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.62, -r * 0.55);
      ctx.quadraticCurveTo(0, -r * 0.78, r * 0.62, -r * 0.55);
      ctx.lineTo(r * 0.62, r * 0.05);
      ctx.quadraticCurveTo(r * 0.55, r * 0.6, 0, r * 0.88);
      ctx.quadraticCurveTo(-r * 0.55, r * 0.6, -r * 0.62, r * 0.05);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      // 3) Innere Kontur + pulsierender Kern
      ctx.globalAlpha = 0.45 + 0.4 * pulse;
      ctx.strokeStyle = this.color; ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.38, -r * 0.32);
      ctx.quadraticCurveTo(0, -r * 0.48, r * 0.38, -r * 0.32);
      ctx.lineTo(r * 0.38, r * 0.02);
      ctx.quadraticCurveTo(r * 0.33, r * 0.4, 0, r * 0.6);
      ctx.quadraticCurveTo(-r * 0.33, r * 0.4, -r * 0.38, r * 0.02);
      ctx.closePath();
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#9ffff4';
      ctx.beginPath(); ctx.arc(0, r * 0.02, r * 0.13 * (0.8 + 0.4 * pulse), 0, TAU); ctx.fill();
      ctx.restore();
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

/* ============================================================
   WINGMAN  (begleitender Jet — per Pickup beschworen)
   Fliegt CONFIG.WINGMAN_DURATION Sekunden in der Formation
   neben dem Spieler und feuert stärkere Waffen als der Spieler
   (2 Salven, dreifacher Basisschaden — unabhängig von allen
   Upgrades). Der Wingman
   ist unverwundbar: Gegner und feindliches Feuer ignorieren ihn —
   ein aktiver Schild (sichtbare Puls-Blase) macht das kenntlich.
   Läuft die Zeit ab, steigt er senkrecht aus dem Bild.
   ============================================================ */
class Wingman {
  constructor(game, skinId, owner) {
    this.skin = getJetSkin(skinId);
    this.owner = owner || game.player;   // Spieler, dem der Wingman gehört (2P)
    const p = this.owner;
    this.r = 13;   // gleiche Größe wie der Spieler-Jet
    this.side = (p && p.x > CONFIG.W / 2) ? -1 : 1;   // Flugposition: ruhigere Bildschirmhälfte
    this.x = (p ? p.x : CONFIG.W / 2) - this.side * 170; // Start außerhalb → Flug in die Formation
    this.y = -46;
    this.t = rand(0, 10);
    this.ttl = CONFIG.WINGMAN_DURATION;
    this.fireTimer = 0.4;
    this.leaving = false;
    this.vy = 0;
    this.tilt = 0;
    this.dead = false;
  }

  update(dt, game) {
    this.t += dt;
    const p = this.owner;

    // Owner tot → Formation loest sich auf (2P: nur der eigene Wingman)
    if (p && p.dead && !this.leaving) {
      this.leaving = true;
      this.vy = -170;
    }

    if (this.leaving) {
      // Flug-Off: beschleunigt senkrecht nach oben, driftet leicht nach außen
      this.vy -= 620 * dt;
      this.y += this.vy * dt;
      this.x += this.side * 90 * dt;
      this.tilt = lerp(this.tilt, this.side * 0.3, 0.08);
      if (this.y < -60) this.dead = true;
    } else {
      this.ttl -= dt;
      if (this.ttl <= 0) {
        this.ttl = 0;
        this.leaving = true;
        this.vy = -170;
      }
      // Zielplatz neben dem Spieler — mit Hysterese, damit die Seite
      // nicht flackert, wenn der Spieler nahe der Mitte steht
      let tx = this.x;
      let ty = this.y;
      if (p && !p.dead) {
        const want = (p.x < CONFIG.W / 2) ? 1 : -1;
        if (want !== this.side && Math.abs(p.x - CONFIG.W / 2) > 70) this.side = want;
        tx = clamp(p.x + this.side * 46, this.r + 8, CONFIG.W - this.r - 8);
        ty = p.y + 10;
      }
      const k = Math.min(1, dt * 5.5);   // sanfte Verzögerung — Formation zieht nach
      this.x = lerp(this.x, tx, k);
      this.y = lerp(this.y, ty, k);
      this.tilt = lerp(this.tilt, clamp((tx - this.x) / 70, -1, 1) * 0.35, 0.12);
      // Feuer — feste, starke Munition, unabhängig von Upgrades
      this.fireTimer -= dt;
      if (this.fireTimer <= 0) {
        this.shoot(game);
        this.fireTimer = CONFIG.WINGMAN_FIRE_INTERVAL;
      }
    }

    // Triebwerksspur in Skin-Farbe — wie beim Spieler an beiden Düsen
    // (früher nur links: rechte Düse blieb ohne Abgas-Schweif)
    const sk = this.skin;
    if (chance(0.55)) {
      game.particles.trail(this.x - this.r * sk.dx, this.y + this.r * sk.ty, sk.trail, 80);
      game.particles.trail(this.x + this.r * sk.dx, this.y + this.r * sk.ty, sk.trail, 80);
      // Jets mit zusätzlichem inneren Düsenpaar (Donnerschlag): dort ebenfalls
      // trailen — leicht dünner, passend zu den kleineren Zentral-Flammen.
      if (sk.dxInner) {
        game.particles.trail(this.x - this.r * sk.dxInner, this.y + this.r * sk.ty, sk.trail, 80, 0.8);
        game.particles.trail(this.x + this.r * sk.dxInner, this.y + this.r * sk.ty, sk.trail, 80, 0.8);
      }
    }
  }

  shoot(game) {
    const spd = CONFIG.PLAYER_BULLET_SPEED;
    const ny = this.skin.nose * this.r;
    // Mündung exakt wie Player.shoot: die skin.nose-Werte sind negativ und
    // liegen damit vor der Bugspitze — beide Vorzeichen müssen wie beim
    // Spieler sein, sonst spawnen die Kugeln hinter dem Heck / rotieren
    // bei Tilt gegenläufig
    const mx = this.x - ny * Math.sin(this.tilt);
    const my = this.y + ny * Math.cos(this.tilt);
    // Stärkere Waffen als der Spieler: größere Bolzen (r 4.4) mit
    // dreifachem Basisschaden — Trade-off für die begrenzte Flugzeit
    for (let i = 0; i < 2; i++) {
      const off = i === 0 ? -5 : 5;
      game.bullets.push(new Bullet(
        mx + off, my,
        0, -spd,
        { friendly: true, r: 4.4, damage: CONFIG.WINGMAN_BULLET_DMG, color: this.skin.trail, kind: 'bolt' }
      ));
    }
    game.particles.spark(mx, my, this.skin.trail);
  }

  draw(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.tilt);
    // dezenter Freund-Lichtschimmer, damit der Wingman im Getümmel sichtbar bleibt
    glowCircle(ctx, 0, 0, this.r * 2, this.skin.trail, 0.16);
    this.skin.draw(ctx, this.r, this.t, 0);
    // Aktiver Schild — der Wingman ist unverwundbar; die pulsierende Blase
    // macht das sichtbar (stilgleich zum Boss-Schild, nur rund). Der Radius
    // folgt dem shieldMul des jeweiligen Jet-Skins (wie beim Spieler-Schild),
    // damit die Blase den Rumpf einschließt — Nase und Flügelspitzen ragten
    // bei dem bisherigen Fixwert 1.8 r noch heraus.
    const sa = 0.5 + 0.22 * Math.sin(this.t * 9);
    const sr = this.r * (this.skin.shieldMul || CONFIG.SHIELD_RADIUS_MUL);
    const sg = ctx.createRadialGradient(0, 0, this.r * 0.3, 0, 0, sr);
    sg.addColorStop(0, 'rgba(53,224,255,0)');
    sg.addColorStop(0.78, 'rgba(53,224,255,' + (sa * 0.06).toFixed(3) + ')');
    sg.addColorStop(1, 'rgba(53,224,255,' + (sa * 0.25).toFixed(3) + ')');
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.arc(0, 0, sr, 0, TAU); ctx.fill();
    // zwei gegenläufig rotierende gestrichelte Ringe
    ctx.save();
    ctx.strokeStyle = 'rgba(140,240,255,' + clamp(sa, 0, 1).toFixed(3) + ')';
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 8]);
    ctx.lineDashOffset = -this.t * 60;
    ctx.beginPath(); ctx.arc(0, 0, sr, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(53,224,255,' + clamp(sa * 0.55, 0, 1).toFixed(3) + ')';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 10]);
    ctx.lineDashOffset = this.t * 45;
    ctx.beginPath(); ctx.arc(0, 0, sr * 0.85, 0, TAU); ctx.stroke();
    ctx.restore();
    ctx.restore();
  }
}
