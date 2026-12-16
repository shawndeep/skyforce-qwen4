'use strict';
/* ============================================================
   waves.js — WaveDirector
   Erzeugt prozedural gut gefüllte Wellen:
   - Gegner werden als Spawn-Queue mit Verzögerungen geplant
   - Formationen: Linie, V-Keil, Säule, Schwarm, Escorte
   - ab Welle X erscheinen neue Gegnertypen
   - alle BOSS_EVERY Wellen: Boss-Welle mit Warnung
   - Wellen-Ende => kurze Pause => nächste Welle
   ============================================================ */

class WaveDirector {
  constructor(game) {
    this.game = game;
    this.reset();
  }

  reset() {
    this.wave = 0;              // aktuelle (angezeigte) Welle, startet bei 1
    this.phase = 'break';       // 'break' | 'active' | 'boss-warn'
    this.breakT = 1.4;          // kurze Ruhe vor Welle 1
    this.queue = [];            // { type, x, delay, waveMul }
    this.warnT = 0;
    this.bossWave = false;
  }

  get isBossWave() { return this.wave > 0 && this.wave % CONFIG.BOSS_EVERY === 0; }

  // Schwierigkeits-Multiplikator für HP/Verhalten
  _mul() { return 1 + (this.wave - 1) * 0.13; }

  update(dt) {
    const g = this.game;

    if (this.phase === 'break') {
      this.breakT -= dt;
      if (this.breakT <= 0) this._startWave();
      return;
    }

    if (this.phase === 'boss-warn') {
      this.warnT -= dt;
      if (this.warnT <= 0) {
        this.phase = 'active';
        g.spawnBoss(this.wave);
      }
      return;
    }

    // 'active': Spawn-Queue abarbeiten
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const it = this.queue[i];
      it.delay -= dt;
      if (it.delay <= 0) {
        g.spawnEnemy(it.type, it.x, it.y, it.waveMul);
        this.queue.splice(i, 1);
      }
    }

    // Wellen-Ende? (nichts mehr zu spawnen, Bildschirm leer, kein Boss)
    if (this.queue.length === 0 && g.enemies.length === 0 && !g.boss) {
      this._waveCleared();
    }
  }

  _waveCleared() {
    const g = this.game;
    this.phase = 'break';
    this.breakT = CONFIG.WAVE_BREAK;
    // kleiner Bonus für überstandene Welle
    g.score += 100 + this.wave * 25;
    const next = this.wave + 1;
    g.banner('WELLE ' + next, next % CONFIG.BOSS_EVERY === 0 ? 'Boss naht …' : '', 1.6);
    SoundFX.wave();
  }

  _startWave() {
    this.wave++;
    const g = this.game;

    if (this.wave % CONFIG.BOSS_EVERY === 0) {
      // Boss-Welle: Warnung, dann Boss
      this.bossWave = true;
      this.phase = 'boss-warn';
      this.warnT = 2.0;
      g.banner('⚠ WARNUNG ⚠', 'BOSS IM ANFLUG', 2.0);
      SoundFX.warning();
      SoundFX.announce('boss');   // Kommando-Funk: Warnung (Stimme/Funk je Modus)
      return;
    }
    this.bossWave = false;
    this.phase = 'active';
    g.banner('WELLE ' + this.wave, '', 1.4);
    // Wellen-Ansage bewusst deaktiviert (zu staendig unter der Action) —
    // das Banner reicht hier als Information
    this._buildWave();
  }

  /* ---------- Wellen-Aufbau ---------- */

  _buildWave() {
    const w = this.wave;
    const mul = this._mul();
    const q = this.queue;
    q.length = 0;

    // Welche Typen sind freigeschaltet?
    const canShooter = w >= 2;
    const canKamikaze = w >= 3;
    const canHeavy = w >= 5;

    // Anzahl-skaliertes Budget
    let budget = 5 + Math.floor(w * 1.7);

    // formationen mischen, bis Budget aufgebraucht ist
    let guard = 0;
    while (budget > 0 && guard++ < 24) {
      const roll = Math.random();

      // Schwarm-Kamikaze
      if (canKamikaze && roll < 0.20 && budget >= 4) {
        this._formSwarm(Math.min(6, budget), mul);
        budget -= 6;
        continue;
      }
      // HeAVY + Eskorte
      if (canHeavy && roll < 0.34 && budget >= 5) {
        this._formEscort(Math.min(2, 1 + ((w / 6) | 0)), Math.min(budget - 2, 4), mul);
        budget -= 5;
        continue;
      }
      // Shooter-Gruppe
      if (canShooter && roll < 0.58 && budget >= 3) {
        this._formShooters(Math.min(4, budget), mul);
        budget -= 4;
        continue;
      }
      // Basis: Dronen-Formation
      const n = Math.min(budget, randInt(3, 6));
      const form = pick(['line', 'vee', 'column']);
      if (form === 'line') this._formLine(n, mul);
      else if (form === 'vee') this._formVee(n, mul);
      else this._formColumn(n, mul);
      budget -= n;
    }
  }

  _add(type, x, delay, mul, y) {
    this.queue.push({ type, x: clamp(x, 30, CONFIG.W - 30), y: y != null ? y : -30, delay: Math.max(0, delay), waveMul: mul });
  }

  // gleichmäßig über die Breite verteilt, nacheinander
  _formLine(n, mul) {
    for (let i = 0; i < n; i++) {
      const x = 60 + (CONFIG.W - 120) * (n === 1 ? 0.5 : i / (n - 1));
      this._add('drone', x, i * 0.28, mul);
    }
  }

  // Keil (V), Spitze voran
  _formVee(n, mul) {
    const cx = rand(CONFIG.W * 0.3, CONFIG.W * 0.7);
    for (let i = 0; i < n; i++) {
      const k = i - (n - 1) / 2;
      this._add('drone', cx + k * 52, Math.abs(k) * 0.22, mul);
    }
  }

  // Säule (einer hinter dem anderen)
  _formColumn(n, mul) {
    const x = rand(70, CONFIG.W - 70);
    for (let i = 0; i < n; i++) this._add('drone', x, i * 0.55, mul);
  }

  // Kamikaze-Schwarm von beiden Seiten
  _formSwarm(n, mul) {
    for (let i = 0; i < n; i++) {
      const side = i % 2 === 0;
      const x = side ? rand(20, 70) : rand(CONFIG.W - 70, CONFIG.W - 20);
      this._add('kamikaze', x, i * 0.40, mul, -20 - (i % 3) * 24);
    }
  }

  // Shooter hovern in Reihe, gedehnte Abstände
  _formShooters(n, mul) {
    for (let i = 0; i < n; i++) {
      const x = 80 + (CONFIG.W - 160) * (n === 1 ? 0.5 : i / (n - 1));
      this._add('shooter', x, i * 0.5, mul);
    }
  }

  // 1-2 Heavys vorne, Dronen als Eskorte hinterher
  _formEscort(heavies, escort, mul) {
    for (let i = 0; i < heavies; i++) {
      const x = heavies === 1 ? CONFIG.W / 2 : CONFIG.W / 2 + (i === 0 ? -110 : 110);
      this._add('heavy', x, i * 0.8, mul);
    }
    for (let i = 0; i < escort; i++) {
      const x = 60 + (CONFIG.W - 120) * (escort === 1 ? 0.5 : i / (escort - 1));
      this._add('drone', x, 1.1 + i * 0.3, mul);
    }
  }
}