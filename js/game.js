'use strict';
/* ============================================================
   game.js — Spiel-State-Machine, Loop, Kollisionen, HUD
   States: 'menu' | 'playing' | 'paused' | 'shop' | 'gameover' | 'records'
   ============================================================ */

class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    // Save laden (Coins, Highscore, Upgrade-Stufen, Mute)
    this.save = this._loadSave();
    this.upgrades = new UpgradeSystem(this.save);
    if (this.save.muted) SoundFX.setMuted(true);
    SoundFX.commsOn = this.save.commsOn;

    // Subsysteme
    this.input = new Input(canvas);
    this.particles = new ParticleSystem(650);
    this.background = new Background();
    this.ui = new UI(this);
    this.director = new WaveDirector(this);

    // Welten-Zustand
    this.state = 'menu';
    this.bullets = [];
    this.enemies = [];
    this.pickups = [];
    this.boss = null;
    this.player = null;
    this.wingman = null;
    this.laserT = 0;        // Laser-Pickup: Restlaufzeit in Sekunden (0 = aus)
    this.laserAcc = 0;      // Akkumulator für die Schadens-Ticks
    this.shieldT = 0;       // Schild-Pickup: Restlaufzeit in Sekunden (0 = aus)
    this.shieldHitT = 0;    // Aufblitz-Timer bei Kugelkontakt ans Schild
    this.magnetRadius = CONFIG.MAGNET_BASE;

    this.score = 0;
    this.lives = CONFIG.START_LIVES;
    this.runCoins = 0;      // in dieser Run eingesammelte Coins
    this.shakeMag = 0;
    this.flashT = 0;        // weißes Blitz-Overlay (Bombe)
    this.bannerText = '';
    this.bannerSub = '';
    this.bannerT = 0;
    this.bannerDur = 1;
    this.padHintT = 0;        // Gamepad-Verbindungs-Hinweis: Restlaufzeit in s
    this.padHintText = '';
    this.padHintColor = '#7dffb0';
    this._criticalSpoken = false; // Funkspruch "Energieschild kritisch!" bereits ausgelöst?
    this.shopFrom = 'menu';

    this._musicShownTrack = null; // zuletzt am Musik-Button angezeigter Track

    this._bindInput();
    this.ui.refreshMenu();
    this.ui.setMuteLabel();
    this.ui.setMusicLabel();
    this.ui.setCommsLabel();
    this.ui.setJetInfo();

    // Auto-Pause wenn Tab/App im Hintergrund
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.state === 'playing') this.pause();
        SoundFX.setMusicDuck(0.35); // im Hintergrundtab leiser (Sync korrigiert beim Zurückkehren)
        SoundFX.clearSpeech();      // keine Stimme aus dem versteckten Tab
      }
    });

    // Loop starten
    this._last = performance.now();
    this._frame = this._frame.bind(this);
    requestAnimationFrame(this._frame);
  }

  /* ---------- Save ---------- */
  _loadSave() {
    const raw = Storage.get(CONFIG.SAVE_KEY, null);
    const s = (raw && typeof raw === 'object') ? raw : {};
    return {
      coins: typeof s.coins === 'number' && s.coins >= 0 ? Math.floor(s.coins) : 0,
      hiscore: typeof s.hiscore === 'number' && s.hiscore >= 0 ? Math.floor(s.hiscore) : 0,
      // Lokale Bestenliste (Top 10). Alte Saves kannten nur `hiscore` —
      // wird beim ersten Laden als Ersteintrag gesät (Welle/Datum unbekannt).
      scores: this._loadScores(s),
      levels: (s.levels && typeof s.levels === 'object') ? s.levels : {},
      muted: !!s.muted,
      // Hinweis: Der Musik-Track selbst liegt nicht mehr im Save — die Musik
      // läuft als kontinuierliche Playlist (MUSIC_PLAYLIST in audio.js);
      // der Musik-Button springt nur zum nächsten Track. Alte Saves mit
      // musicTrack werden einfach ignoriert.
      // Spieler-Jet: Spielbar sind 'wildkatze' und 'goiso' — alle übrigen
      // sind gesperrt („noch nicht verfügbar“) und fallen auf Wildkatze zurück
      jet: (typeof s.jet === 'string' && isJetUnlocked(s.jet)) ? s.jet : 'wildkatze',
      // Kommando-Ansagen: AN (Stimme + Funk) / AUS. Alte Saves kannten
      // commsMode ('voice'|'funk'|'both'|'off') — Migration: alles ausser
      // 'off' zaehlt als AN; frische Saves starten mit AN.
      commsOn: (typeof s.commsOn === 'boolean') ? s.commsOn
        : (typeof s.commsMode === 'string' ? s.commsMode !== 'off' : true),
      // Letzter eingegebener Bestenlisten-Name (leer = noch nie welcher
      // vergeben); wird beim naechsten Game-Over als Vorschlag vorbelegt
      name: cleanPlayerName(s.name),
    };
  }

  // Bestenliste aus dem Save normalisieren; ein altes Single-Hiscore-Feld
  // (vor der Bestenliste) wird als Ersteintrag migriert (Welle 0, Jet/Datum
  // unbekannt -> im Screen als „—" gerendert)
  _loadScores(s) {
    let list = [];
    if (Array.isArray(s.scores)) {
      for (let i = 0; i < s.scores.length && list.length < RECORDS_MAX; i++) {
        const e = normalizeScoreEntry(s.scores[i]);
        if (e) list.push(e);
      }
    } else if (typeof s.hiscore === 'number' && s.hiscore > 0) {
      const seed = makeScoreEntry(s.hiscore, 0, '', '');
      if (seed) list.push(seed);
    }
    sortScores(list);
    return list;
  }

  /* ---------- Input-Callbacks ---------- */
  _bindInput() {
    const inp = this.input;
    inp.onInteract = () => SoundFX.unlock();
    inp.onBomb = () => {
      if (this.state === 'playing') this.useBomb();
      // Leertaste bestätigt wie Enter in den Overlay-Menüs
      else if (this.state === 'menu') this._menuConfirm();
      else if (this.state === 'paused') this._pauseConfirm();
      else if (this.state === 'shop') this._shopConfirm();
      else if (this.state === 'gameover') this._gameOverConfirm();
      else if (this.state === 'records') this._recordsConfirm();
    };
    inp.onPause = () => {
      if (this.state === 'playing') this.pause();
      else if (this.state === 'paused') this.resume();
      else if (this.state === 'shop') this.closeShop();   // Esc schließt den Shop
      else if (this.state === 'records') this.closeRecords(); // Esc schließt die Bestenliste
    };
    inp.onMute = () => this.toggleMute();
    inp.onConfirm = () => {
      if (this.state === 'menu') this._menuConfirm();
      else if (this.state === 'paused') this._pauseConfirm();
      else if (this.state === 'shop') this._shopConfirm();
      else if (this.state === 'gameover') this._gameOverConfirm();
      else if (this.state === 'records') this._recordsConfirm();
    };
    // ←/→ (und A/D) wechseln den Jet nur im Hauptmenü UND nur, wenn die
    // Jet-Wahl der markierte Menü-Punkt ist (per ↑/↓ anwählbar); die
    // animierte Vorschau aktualisiert sich automatisch
    inp.onMenuSide = (dir) => {
      if (this.state === 'menu' && this.ui.isNavOn('jet-select')) this.cycleJet(dir);
    };
    // ↑/↓ verschieben die Auswahl in allen Overlay-Menüs
    inp.onMenuNav = (dir) => {
      if (this.state === 'menu' || this.state === 'paused' || this.state === 'shop' || this.state === 'gameover' || this.state === 'records') {
        this.ui.navMove(dir);
      }
    };
    // Gamepad: B ist im Run die Bombe und sonst "Zurück" — Input fragt den
    // aktuellen State über das Prädikat ab
    inp.isPlaying = () => this.state === 'playing';
    // Gamepad an-/abgesteckt: kurzer Hinweis am unteren Bildrand, unabhängig
    // vom zentrierten Banner-System
    inp.onPadConnect = (connected) => {
      this.padHintText = connected ? 'GAMEPAD VERBUNDEN' : 'GAMEPAD GETRENNT';
      this.padHintColor = connected ? '#7dffb0' : '#ff9d9d';
      this.padHintT = 2.2;
    };
  }

  // Enter/Leertaste in den Overlay-Menüs: den markierten Eintrag auslösen
  // (Auswahl per ↑/↓); ohne Markierung gilt die Standardaktion
  _menuConfirm() {
    if (!this.ui.navActivate()) this.startRun();
  }

  _pauseConfirm() {
    if (!this.ui.navActivate()) this.resume();
  }

  _shopConfirm() {
    if (!this.ui.navActivate()) this.closeShop();
  }

  _gameOverConfirm() {
    if (!this.ui.navActivate()) this.startRun();
  }

  _recordsConfirm() {
    if (!this.ui.navActivate()) this.closeRecords();
  }

  /* ---------- Zustandswechsel ---------- */
  startRun() {
    SoundFX.unlock();
    SoundFX.clearSpeech();   // alte Ansagen aus dem letzten Run verwerfen
    SoundFX.resetWaveMusic(); // Wellen-Musik wieder bei Track 01 beginnen
    SoundFX.laserDroneOff();  // falls der letzte Run mit aktivem Laser endete
    this.score = 0;
    this.lives = CONFIG.START_LIVES;
    this.runCoins = 0;
    this.bullets.length = 0;
    this.enemies.length = 0;
    this.pickups.length = 0;
    this.particles.clear();
    this.boss = null;
    this.wingman = null;
    this.laserT = 0;
    this.laserAcc = 0;
    this.shieldT = CONFIG.RESPAWN_INVULN;   // Start-Schutz: gleiche türkise Blase wie beim Pickup
    this.shieldHitT = 0;
    this.shakeMag = 0;
    this.flashT = 0;
    this.bannerT = 0;
    this._criticalSpoken = false;

    this.player = new Player(this);
    this.director.reset();

    this.state = 'playing';
    this.ui.showScreen(null);
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.ui.showScreen('pause');
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.ui.showScreen(null);
  }

  quitToMenu() {
    this.state = 'menu';
    this.bullets.length = 0;
    this.enemies.length = 0;
    this.pickups.length = 0;
    this.boss = null;
    this.wingman = null;
    this.laserT = 0;
    this.laserAcc = 0;
    this.shieldT = 0;
    this.shieldHitT = 0;
    this.bannerT = 0;
    SoundFX.laserDroneOff();  // keine Drohne soll ins Menü hineinrattern
    SoundFX.clearSpeech();   // keine Ansage soll ins Menü hineinreden
    this.ui.refreshMenu();
    this.ui.showScreen('menu');
  }

  openShop(from) {
    this.shopFrom = from;
    this.state = 'shop';
    this.ui.renderShop();
    this.ui.showScreen('shop');
  }

  closeShop() {
    if (this.shopFrom === 'pause') {
      this.state = 'paused';
      this.ui.showScreen('pause');
    } else if (this.shopFrom === 'gameover') {
      this.state = 'gameover';
      this.ui.showScreen('gameover');
    } else {
      this.state = 'menu';
      this.ui.refreshMenu();
      this.ui.showScreen('menu');
    }
  }

  // Lokale Bestenliste (Top 10) — wird nur aus dem Hauptmenü geoeffnet
  openRecords() {
    this.state = 'records';
    this.ui.renderRecords();
    this.ui._recStatus('');
    this.ui.showScreen('records');
  }

  closeRecords() {
    this.state = 'menu';
    this.ui.refreshMenu();
    this.ui.showScreen('menu');
  }

  /* ---------- Musik-Steuerung ---------- */
  _syncMusic() {
    // Ducking: Hintergrund-Tab stark (0.35); im Pause-Menü die Hälfte (0.5 = 50 % leiser)
    SoundFX.setMusicDuck(document.hidden ? 0.35 : (this.state === 'paused' ? 0.35 : 1));
    // Musik im Run: wellenbasiert — pro Block aus CONFIG.BOSS_EVERY Wellen
    // (ein Boss-Kampf) läuft ein Track aus WAVE_TRACK_CYCLE (audio.js):
    // Welle 1-5 → Track 1, 6-10 → Track 2 usf., nach dem letzten Track von
    // vorn. Der Wechsel nach dem Boss erfolgt in der Wellen-Pause: Die Musik
    // gehört ab dem Boss-Tod schon zum nächsten Block (kein kurzer Alt-Track
    // mehr, der von vorn anläuft, bevor die Cycle-Regel greift) — der neue
    // Track läuft dann nahtlos in die nächste Welle über.
    // Boss-Kampf und Game-Over unterbrechen; das Menü fährt die Playlist.
    if (this.state === 'playing' && this.boss && !this.boss.dead) {
      // Boss-Kampf: der bei spawnBoss() gezogene Boss-Track (Shuffle-Bag)
      // läuft weiter — kein neuer Zug, kein Zurückschreiben auf 'boss'.
      // Nach Pause (zwischenzeitlich Wellen-Musik) setzt er bei Step 0 fort.
      SoundFX.resumeBossMusic();
    } else if (this.state === 'gameover') {
      SoundFX.setMusicMode('gameover');
    } else if (this.state === 'playing' || this.state === 'paused') {
      // In der Wellen-Pause ('break') gehört die Musik schon zum Block der
      // NÄCHSTEN Welle: sonst lief nach dem Boss-Tod der alte Block-Track
      // noch einmal kurz von vorn (Blip), bevor die Cycle-Regel mit der
      // nächsten Welle greift. Der Block wechselt zwischen Welle und Welle+1
      // nur bei Boss-Wellen (5, 10, …) — alle übrigen Pausen klingen genau
      // wie zuvor (Welle+1 liegt dann im selben Block).
      const d = this.director;
      SoundFX.setWaveMusic(d.phase === 'break' ? d.wave + 1 : d.wave);
    } else {
      SoundFX.setMusicMode('playlist');
    }
    // Label des Musik-Buttons mitziehen — er zeigt den Track, der gerade läuft
    if (SoundFX._track !== this._musicShownTrack) {
      this._musicShownTrack = SoundFX._track;
      this.ui.setMusicLabel();
    }
  }

  // Musik-Button: sofort zum nächsten Track springen (im Run: nächster Track
  // des Wellen-Zyklus, sonst der nächste Platz der Playlist)
  cycleMusicTrack() {
    SoundFX.unlock();
    SoundFX.skipToNext();
    this._musicShownTrack = SoundFX._track;
    this.ui.setMusicLabel();
  }

  // Ansagen umschalten (AN = Stimme + Funk / AUS = aus) + kurzer Hörtest
  toggleComms() {
    this.save.commsOn = !this.save.commsOn;
    SoundFX.commsOn = this.save.commsOn;
    Storage.set(CONFIG.SAVE_KEY, this.save);
    SoundFX.clearSpeech();
    SoundFX.unlock();
    if (this.save.commsOn) {
      // kurzer Stimm-Hoertest — bewusst leiser als die regulären Ansagen
      SoundFX.speak('Ansagen an.', { vol: 0.6 });
    }
    this.ui.setCommsLabel();
  }

  // Jet wechseln (dir: -1 zurück, +1 vorwärts; Zyklus über alle 7 Jets).
  // Gesperrte Jets sind nur Vorschau („noch nicht verfügbar“) —
  // gespielt wird ausschließlich ein freigeschalteter Jet (s. getPlayableJet)
  cycleJet(dir) {
    const d = (dir < 0) ? -1 : 1;
    const i = JET_ORDER.indexOf(this.save.jet);
    this.save.jet = JET_ORDER[(i + d + JET_ORDER.length) % JET_ORDER.length];
    Storage.set(CONFIG.SAVE_KEY, this.save);
    SoundFX.jetSwap();
    this.ui.setJetInfo();
  }

  toggleMute() {
    SoundFX.unlock();
    SoundFX.toggleMute();
    this.save.muted = SoundFX.muted;
    Storage.set(CONFIG.SAVE_KEY, this.save);
    this.ui.setMuteLabel();
  }

  buyUpgrade(id) {
    if (this.upgrades.buy(id)) {
      if (this.player) this.player.applyUpgrades(false);
      return true;
    }
    return false;
  }

  /* ---------- Spawn-Helfer ---------- */
  spawnEnemy(type, x, y, waveMul) {
    this.enemies.push(new Enemy(type, x, y, waveMul || 1));
  }

  spawnBoss(wave) {
    SoundFX.startBossFight(); // Zufalls-Track aus der Shuffle-Bag (kein Repeat, bis alle 6 liefen)
    this.boss = new Boss(wave, this);
    this.banner('BOSS', 'Zerstöre die Omega-Maschine', 2.2);
  }

  banner(text, sub, dur) {
    this.bannerText = text;
    this.bannerSub = sub || '';
    this.bannerDur = dur || 1.6;
    this.bannerT = this.bannerDur;
  }

  shake(mag) {
    this.shakeMag = Math.max(this.shakeMag, mag);
  }

  /* ---------- Bombe ---------- */
  useBomb() {
    const p = this.player;
    if (!p || p.dead || p.bombs <= 0) return;
    p.bombs--;
    this._bombBlast();
  }

  // Bombe-Explosion ohne Abzug (wird auch bei Überfüllung durch Pickups genutzt)
  _bombBlast() {
    const p = this.player;
    SoundFX.bomb();
    this.shake(16);
    this.flashT = 0.35;
    this.input.rumble(0.5, 0.85, 220);   // dezenter Rumble (nur wenn Pad mit Motor)

    // feindliche Kugeln -> Punkte + Funken
    for (let i = 0; i < this.bullets.length; i++) {
      const b = this.bullets[i];
      if (!b.dead && !b.friendly) {
        b.dead = true;
        this.score += 5;
        this.particles.spark(b.x, b.y, '#ffd23f');
      }
    }
    // alle Gegner treffen
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.dead) this.hitEnemy(e, 12, true);
    }
    if (this.boss && !this.boss.dead) {
      this.hitBoss(30);
    }
    this.particles.explosion(p.x, p.y - 40, '#ffffff', 40, 1.4);
  }

  // Dezenter Rumble, wenn der Spieler wirklich Schaden nimmt — HP-Vergleich,
  // denn damage() kann durch Unverwundbarkeit oder Schild geblockt sein
  _hitRumble(hpBefore) {
    const p = this.player;
    if (p && p.hp < hpBefore) this.input.rumble(0.55, 0.8, 130);
  }

  /* ---------- Treffer / Tode ---------- */
  hitEnemy(e, dmg, silent) {
    e.hp -= dmg;
    e.flash = 1;
    if (e.hp <= 0 && !e.dead) {
      e.dead = true;
      this.score += e.score;
      if (!silent) SoundFX.explosion(clamp(e.r / 24, 0.2, 1));
      else SoundFX.explosion(0.3);
      this.particles.explosion(e.x, e.y, e.color, e.type === 'heavy' ? 34 : 20, e.type === 'heavy' ? 1.2 : 0.8);
      this._drops(e.x, e.y);
      this.shake(e.type === 'heavy' ? 5 : 2);
    } else if (!silent) {
      this.particles.spark(e.x, e.y + e.r * 0.4, '#ffe9a0');
    }
  }

  hitBoss(dmg, bullet) {
    const b = this.boss;
    if (!b || b.dead || b.dying) return;   // während der Ketten-Explosion keine Treffer mehr
    // Schild aktiv: alles ausser Raketen wird abgewehrt (Bomben ohne
    // Projektil-Referenz umgehen den Schild wie eine nukleare Waffe)
    if (b.shield > 0 && bullet && bullet.kind !== 'missile') {
      b.shieldHitT = 0.15;
      this.particles.spark(bullet.x, bullet.y, '#9ff3ff');
      SoundFX.deflect();
      return;
    }
    b.hp -= dmg;
    b.flash = 1;
    if (bullet) this.particles.spark(bullet.x, bullet.y, '#bfe9ff');   // Aufschlag-Funkchen pro Kugel
    if (b.hp <= 0) {
      // Todesstoß: die Ketten-Explosion läuft jetzt über Boss._deathStep —
      // Punkte, Beute und Ansage folgen dort nach ~1 s Detonationskette
      b.hp = 0;
      b.dying = true;
      b.dieT = 0;
      b.deathAcc = 0;
      b.shield = 0;        // Schild erlischt mit dem Todesstoß
      b.shieldCd = 99;
      SoundFX.explosion(0.8);   // erste Detonation der Kette
      this.shake(8);
      this.particles.explosion(b.x, b.y, '#ff9d5d', 26, 1.2);
    } else {
      this.particles.spark(b.x + rand(-30, 30), b.y + rand(-20, 20), '#ffd9a0');
    }
  }

  onPlayerDeath() {
    const p = this.player;
    SoundFX.explosion(1);
    this.shake(14);
    this.particles.explosion(p.x, p.y, '#7df9ff', 44, 1.5);
    this.lives--;
    if (this.lives <= 0) {
      p.dead = true;   // sonst könnte p.damage() in derselben Frame nochmal durchschlagen
      this.gameOver();
      return;
    }
    // Respawn
    p.hp = p.maxHp;
    p.invuln = CONFIG.RESPAWN_INVULN;
    this.shieldT = CONFIG.RESPAWN_INVULN;   // Respawn-Schutz: gleiche türkise Blase wie beim Pickup
    p.x = CONFIG.W / 2;
    p.y = CONFIG.H - 130;
    p.weaponLevel = Math.max(1, p.weaponLevel - 2);
    this.banner('LOS GEHT WEITER', 'Noch ' + this.lives + (this.lives === 1 ? ' Leben' : ' Leben') + ' übrig', 1.2);
    SoundFX.announce('hit', { lives: this.lives });   // Funk/Stimme: Flugzeug zerstoert
  }

  gameOver() {
    this.state = 'gameover';
    const newRecord = this.score > (this.save.hiscore || 0);
    if (newRecord) this.save.hiscore = this.score;
    // Einreiheiung in die lokale Bestenliste (Top 10). Runs ohne Score
    // zaehlen nicht; importierte Codes erhoehen den Hiscore ohnehin nicht,
    // da sie hier nicht hindurchlaufen.
    let rank = 0;
    if (this.score > 0) {
      const entry = makeScoreEntry(this.score, this.director.wave, this.save.jet, todayStamp(), this.save.name);
      const res = insertScoreEntry(this.save.scores, entry);
      rank = res.rank;
    }
    Storage.set(CONFIG.SAVE_KEY, this.save);
    // Laser-Drohne verstummen lassen, falls noch aktiv
    SoundFX.laserDroneOff();
    // Ansage "Mission gescheitert" — bei neuem Rekord danach die Fanfare
    SoundFX.announce('over');
    if (newRecord) SoundFX.announce('record');
    this.ui.showGameOver({
      score: this.score,
      wave: this.director.wave,
      coinsEarned: this.runCoins,
      newRecord: newRecord,
      rank: rank,
    });
  }

  /* ---------- Drops ---------- */
  _drops(x, y) {
    if (chance(CONFIG.COIN_CHANCE)) {
      this.pickups.push(new Pickup('coin', x + rand(-8, 8), y));
    }
    if (chance(CONFIG.DROP_CHANCE)) {
      const roll = Math.random();
      const type = roll < 0.45 ? 'weapon' : (roll < 0.75 ? 'health' : 'bomb');
      this.pickups.push(new Pickup(type, x, y));
    }
    // Wingman: seltener, eigener Wurf außerhalb der Crate-Tabellen —
    // droppt nur, wenn gerade keiner aktiv ist und keiner als Pickup
    // fällt, damit die seltene Beute nicht verpufft
    const wmBusy = (this.wingman && !this.wingman.dead) ||
      this.pickups.some(pk => pk.type === 'wingman' && !pk.dead);
    if (!wmBusy && chance(CONFIG.WINGMAN_CHANCE)) {
      this.pickups.push(new Pickup('wingman', x, y));
    }
    // Laser-Pickup: ebenfalls ein eigener, unabhängiger Wurf mit
    // Seltenheit wie der Wingman — kein Drop, solange der Laser selbst
    // aktiv ist oder als Pickup am Boden liegt
    const laserBusy = this.laserT > 0 || this.pickups.some(pk => pk.type === 'laser' && !pk.dead);
    if (!laserBusy && chance(CONFIG.LASER_CHANCE)) {
      this.pickups.push(new Pickup('laser', x, y));
    }
    // Türkises Schild: ebenfalls ein eigener Wurf — kein zweiter, solange
    // der Schild aktiv oder als Pickup am Boden liegt
    const shieldBusy = this.shieldT > 0 || this.pickups.some(pk => pk.type === 'shield' && !pk.dead);
    if (!shieldBusy && chance(CONFIG.SHIELD_CHANCE)) {
      this.pickups.push(new Pickup('shield', x, y));
    }
  }

  _applyPickup(pk) {
    const p = this.player;
    if (pk.type === 'coin') SoundFX.coin();
    else SoundFX.powerup();
    if (pk.type === 'coin') {
      this.runCoins++;
      this.upgrades.addCoins(1);
      this.score += CONFIG.SCORE_COIN;
    } else if (pk.type === 'weapon') {
      if (p.weaponLevel < 6) {
        p.weaponLevel++;
        this.banner('WAFFE LEVEL ' + p.weaponLevel, '', 0.9);
        if (p.weaponLevel === 5) SoundFX.announce('weapon');   // Raketen-System freigeschaltet
      } else {
        this.score += 250;
      }
    } else if (pk.type === 'health') {
      p.hp = clamp(p.hp + 4, 0, p.maxHp);
    } else if (pk.type === 'bomb') {
      if (p.bombs >= p.bombCap) {
        // Bomben-Leiste voll: die Bombe zündet direkt beim Überfliegen
        this._bombBlast();
        this.banner('BOMBE GEZÜNDET', '', 0.9);
      } else {
        p.bombs++;
      }
    } else if (pk.type === 'wingman') {
      this._spawnWingman();
    } else if (pk.type === 'laser') {
      this._activateLaser();
    } else if (pk.type === 'shield') {
      this._activateShield();
    }
    this.particles.explosion(pk.x, pk.y, pk.color, 10, 0.5);
  }

  // Wingman-Pickup: zufälliger Freundes-Jet — ein bestehender Wingman
  // wird aufgefrischt (Zeit + neuer Jet), sonst fliegt einer neu ein
  _spawnWingman() {
    // Bewusst alle 7 Jets: der Spieler fliegt Wildkatze oder Goiso, aber der
    // Wingman-Pickup darf auch gesperrte Jets zufällig zeigen
    const id = pick(JET_ORDER);
    const skin = getJetSkin(id);
    if (this.wingman && !this.wingman.dead) {
      this.wingman.skin = skin;
      this.wingman.ttl = CONFIG.WINGMAN_DURATION;
      this.wingman.leaving = false;   // Auffrischung mitten im Fly-off einfangen
      this.wingman.vy = 0;
    } else {
      this.wingman = new Wingman(this, id);
    }
    this.banner('VERSTÄRKUNG', skin.name + ' unterstützt dich — 30 Sekunden, stärkere Waffen', 1.5);
    SoundFX.announce('wingman');
  }

  // Laser-Pickup: für CONFIG.LASER_DURATION Sekunden feuert der Jet eine
  // dicke Lasersäule aus der Bugspitze senkrecht nach oben
  _activateLaser() {
    this.laserT = CONFIG.LASER_DURATION;
    this.laserAcc = 0;
    this.banner('LASER STRAHL', '5 Sekunden Lasersäule — alles in der Bahn wird zerschmolzen', 1.5);
    SoundFX.laserOn();
    SoundFX.laserDroneOn(CONFIG.LASER_DURATION); // bedrohlicher Dauerton
    SoundFX.announce('laser');
  }

  // Schadens-Tick alle LASER_TICK Sekunden: normale Gegner nehmen LASER_DMG
  // (Sofort-Kill, auch für Schwere), der Boss nimmt LASER_BOSS_DMG direkt
  // auf die HP — hitBoss ohne Projektil-Referenz durchschlägt den Schild
  _updateLaser(dt) {
    const p = this.player;
    if (!p) { this.laserT = 0; return; }
    this.laserT -= dt;
    this.laserAcc += dt;
    if (this.laserT <= 0) {
      // Der letzte Tick wirkt noch — dann endet Laser und Drohne
      this.laserT = 0;
      SoundFX.laserDroneOff();
    }
    if (this.laserAcc < CONFIG.LASER_TICK) return;
    this.laserAcc -= CONFIG.LASER_TICK;

    const halfW = CONFIG.LASER_HALF_W;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.dead || e.y >= p.y) continue;
      if (Math.abs(e.x - p.x) > e.r + halfW) continue;
      this.hitEnemy(e, CONFIG.LASER_DMG, true);
    }
    const b = this.boss;
    if (b && !b.dead && !b.dying && !b.entering &&
        b.y < p.y && Math.abs(b.x - p.x) <= b.r * 0.9 + halfW) {
      this.hitBoss(CONFIG.LASER_BOSS_DMG);
    }
  }

  // Dicke grüne Laser-Säule von der Bugspitze des Jets bis zum oberen
  // Bildschirmrand: breites Außenglühen, Mittelstrahl, weiß-glühender Kern
  // und aufwärts wandernde Energiepulse — additives Blending ('lighter'),
  // damit der Strahl sich wirklich in die Szene einbrennt
  _drawLaser(ctx) {
    const p = this.player;
    // Mündung exakt wie Player.shoot: Nasenspitze, bei Tilt mitgerotiert —
    // so wirkt der Strahl aus der Bugspitze statt aus der Jet-Mitte
    const ny = p.skin.nose * p.r;
    const x = p.x - ny * Math.sin(p.tilt);
    const baseY = p.y + ny * Math.cos(p.tilt);
    const age = CONFIG.LASER_DURATION - this.laserT;
    // schneller Doppelflackerern + kurzer Auf-/Abschalt-Blitz
    const flick = 0.86 + 0.14 * Math.sin(age * 42) * Math.sin(age * 17 + 1.3);
    const k = clamp(age * 6, 0, 1) * clamp(this.laserT * 4, 0, 1) * flick;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // Strahlschicht: von oben voll breit, läuft in den letzten 46 px auf
    // 14 px zusammen — der Strahl verjüngt sich sichtbar zur Mündung
    const beam = (halfW, rgb, a) => {
      const grad = ctx.createLinearGradient(x - halfW, 0, x + halfW, 0);
      grad.addColorStop(0, 'rgba(' + rgb + ',0)');
      grad.addColorStop(0.5, 'rgba(' + rgb + ',' + a + ')');
      grad.addColorStop(1, 'rgba(' + rgb + ',0)');
      ctx.fillStyle = grad;
      const yTaper = baseY - 46;
      ctx.fillRect(x - halfW, 0, halfW * 2, Math.max(0, yTaper));
      ctx.beginPath();
      ctx.moveTo(x - halfW, yTaper);
      ctx.lineTo(x + halfW, yTaper);
      ctx.lineTo(x + 7, baseY);
      ctx.lineTo(x - 7, baseY);
      ctx.closePath();
      ctx.fill();
    };
    // 1) Breites Außenglühen (52 px)
    beam(26, '73,255,125', 0.3 * k);
    // 2) Mittelstrahl (22 px)
    beam(11, '140,255,175', 0.8 * k);
    // 3) Weiß-glühender Kern
    const coreW = 4.5 * (0.85 + 0.3 * k);
    ctx.fillStyle = 'rgba(234,255,240,' + (0.95 * k) + ')';
    ctx.fillRect(x - coreW / 2, 0, coreW, baseY);
    // 4) Aufwärts wandernde Energiepulse
    const spacing = 92;
    const off = (age * 640) % spacing;
    ctx.fillStyle = 'rgba(234,255,240,' + (0.4 * k) + ')';
    for (let py = baseY - off; py > -12; py -= spacing) {
      ctx.fillRect(x - 9, py - 4, 18, 8);
    }
    // 5) Weicher Lichtraustritt unter dem Jet (Bluteffekt an der Bugspitze);
    // der harte Mündungs-Kern kommt separat obendrauf (_drawLaserMuzzle)
    glowCircle(ctx, x, baseY, 22 * (0.85 + 0.25 * Math.sin(age * 31)), CONFIG.LASER_COLOR, 0.4 * k);
    ctx.restore();
  }

  // Mündungs-Glühen über dem Jet: wird NACH player.draw gerufen, damit die
  // Bugspitze selbst zu leuchten scheint und der Strahl visuell aus ihr
  // herauskommt — heißer Kern + Halo + Emissions-Ring + Lichtspange
  _drawLaserMuzzle(ctx) {
    const p = this.player;
    const ny = p.skin.nose * p.r;
    const x = p.x - ny * Math.sin(p.tilt);
    const y = p.y + ny * Math.cos(p.tilt);
    const age = CONFIG.LASER_DURATION - this.laserT;
    const flick = 0.86 + 0.14 * Math.sin(age * 42) * Math.sin(age * 17 + 1.3);
    const k = clamp(age * 6, 0, 1) * clamp(this.laserT * 4, 0, 1) * flick;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // Grüner Halo um die Spitze
    glowCircle(ctx, x, y, 20 * (0.85 + 0.25 * Math.sin(age * 27)), CONFIG.LASER_COLOR, 0.5 * k);
    // Heiß-weißer Kern direkt an der Mündung
    glowCircle(ctx, x, y, 9 * (0.9 + 0.2 * Math.sin(age * 31)), '#eafff0', 0.9 * k);
    // Pulsierender Emissions-Ring (Öffnung des Emitters)
    ctx.strokeStyle = 'rgba(234,255,240,' + (0.7 * k) + ')';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 12 + 3 * Math.sin(age * 24), 0, TAU);
    ctx.stroke();
    // Kurze horizontale Lichtspange wie bei einer Linsen-Flare
    const sw = 26 * (0.8 + 0.3 * Math.sin(age * 19));
    const sg = ctx.createLinearGradient(x - sw, y, x + sw, y);
    sg.addColorStop(0, 'rgba(73,255,125,0)');
    sg.addColorStop(0.5, 'rgba(234,255,240,' + (0.5 * k) + ')');
    sg.addColorStop(1, 'rgba(73,255,125,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(x - sw, y - 1.5, sw * 2, 3);
    ctx.restore();
  }

  // Türkises Schild-Pickup: Schutzblase um den Jet
  _activateShield() {
    this.shieldT = CONFIG.SHIELD_DURATION;
    this.shieldHitT = 0;
    this.banner('SCHUTZSCHILD', '5 Sekunden unverwundbar — feindliche Kugeln prallen ab', 1.5);
    SoundFX.shieldOn();
    SoundFX.announce('shield');
  }

  // Aktive türkise Blase: feindliche Kugeln werden radial abgeprallt,
  // rammende Gegner entladen sich an der Blasenwand
  _shieldCollide() {
    const p = this.player;
    if (this.shieldT <= 0 || !p || p.dead) return;
    const sr = p.r * (p.skin.shieldMul || CONFIG.SHIELD_RADIUS_MUL);   // gleicher Radius wie die gezeichnete Blase
    // 1) Kugeln: Kontakt am Blasenrand → reflektieren statt treffen
    for (const b of this.bullets) {
      if (b.friendly || b.dead) continue;
      const dx = b.x - p.x, dy = b.y - p.y;
      if (Math.abs(dx) > sr + b.r + 2 || Math.abs(dy) > sr + b.r + 2) continue;
      const d = Math.hypot(dx, dy);
      if (d > sr + b.r) continue;
      let nx, ny;
      if (d < 0.001) { nx = 0; ny = -1; } else { nx = dx / d; ny = dy / d; }
      // Spiegelung des Wegvektors an der Oberflächennormalen
      const dot = b.vx * nx + b.vy * ny;
      b.vx -= 2 * dot * nx;
      b.vy -= 2 * dot * ny;
      b.x = p.x + nx * (sr + b.r + 2);
      b.y = p.y + ny * (sr + b.r + 2);
      b.life = Math.max(b.life, 0.5);   // Restlaufzeit statt Sofort-Tod
      SoundFX.deflect();
      this.shieldHitT = 0.12;
      for (let i = 0; i < 4; i++) {
        const a = Math.atan2(ny, nx) + rand(-0.6, 0.6);
        this.particles.emit(b.x, b.y, {
          angle: a, speed: rand(90, 190),
          life: rand(0.15, 0.35), size: rand(1, 2.2),
          color: '#9ffff4', drag: 0.9,
        });
      }
    }
    // 2) Rammende Gegner: Explosion an der Blasenwand (kein Body-Check-Schaden)
    for (const e of this.enemies) {
      if (e.dead || e.entering) continue;
      const dx = e.x - p.x, dy = e.y - p.y;
      const rr = sr + e.r;
      if (dx * dx + dy * dy > rr * rr) continue;
      this.hitEnemy(e, 999, true);
    }
    // 3) Boss-Kontakt: damage() ist über das Schild geschützt — nichts zu tun
  }

  // Türkise Schutzblase um den Jet — schließt wie eine gläserne Blase
  _drawShield(ctx) {
    const p = this.player;
    if (!p || p.dead) return;
    const R = p.r * (p.skin.shieldMul || CONFIG.SHIELD_RADIUS_MUL);   // Blasenradius an die Jet-Größe angepasst
    // Kurzes Ein-/Ausblenden an den Rändern der Laufzeit
    const fade = Math.min(1, this.shieldT * 2.5, (CONFIG.SHIELD_DURATION - this.shieldT) * 2.5);
    const hit = Math.max(0, this.shieldHitT);      // Aufblitzen bei Kugelkontakt
    const t = p.t;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // 1) Gläserner Innenraum
    glowCircle(ctx, p.x, p.y, R, '#40e0d0', (0.10 + 0.20 * hit) * fade);
    // 2) Doppelter Haupt-+ Innenring mit rotierendem Deckungs-Faden
    ctx.globalAlpha = (0.55 + 0.2 * Math.sin(t * 9) + 0.25 * hit) * fade;
    ctx.strokeStyle = '#40e0d0';
    ctx.lineWidth = 2 + hit * 2.5;
    ctx.beginPath(); ctx.arc(p.x, p.y, R * (0.97 + 0.03 * Math.sin(t * 12)), 0, TAU); ctx.stroke();
    ctx.globalAlpha *= 0.5;
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 11]);
    ctx.lineDashOffset = -t * 26;
    ctx.beginPath(); ctx.arc(p.x, p.y, R * 0.86, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    // 3) Sechs Eck-Nerven — rotierend, bis es trifft
    ctx.globalAlpha = (0.28 + 0.35 * hit) * fade;
    ctx.strokeStyle = '#9ffff4';
    ctx.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      const a = t * 1.6 + i * TAU / 6;
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(a) * R * 0.30, p.y + Math.sin(a) * R * 0.30);
      ctx.lineTo(p.x + Math.cos(a) * R * 0.92, p.y + Math.sin(a) * R * 0.92);
      ctx.stroke();
    }
    // 4) Wandernde Glanzbögen
    ctx.globalAlpha = (0.5 + 0.3 * Math.sin(t * 5)) * fade;
    ctx.strokeStyle = '#c8fff8';
    ctx.lineWidth = 2.5;
    const sweep = t * 2.4;
    ctx.beginPath(); ctx.arc(p.x, p.y, R * 1.0, sweep, sweep + 0.9); ctx.stroke();
    ctx.beginPath(); ctx.arc(p.x, p.y, R * 1.0, sweep + Math.PI, sweep + Math.PI + 0.55); ctx.stroke();
    ctx.restore();
  }

  /* ---------- Loop ---------- */
  _frame(t) {
    requestAnimationFrame(this._frame);
    let dt = (t - this._last) / 1000;
    this._last = t;
    if (dt > 0.05) dt = 0.05;   // Tab-Wechsel etc. abfedern
    if (dt < 0) dt = 0;

    this.input.update();
    this._syncMusic();   // Musik-Modus + Ducking an den State koppeln

    // Boss-Himmel: gleiche Trigger-Logik wie der Musik-Modus — ab der
    // Boss-Warnung startet der Dip-to-Black-Übergang (Nachthimmel -> Schwarz
    // -> Nebel), nach dem Bosssieg (oder Run-Ende) läuft er zurück
    const bossSky = (this.state === 'playing' || this.state === 'paused') &&
      (!!(this.boss && !this.boss.dead) || this.director.phase === 'boss-warn');
    this.background.setBossSky(bossSky);

    // Hintergrund + Partikel laufen in allen States (Ambiente)
    const bgSpeed = this.state === 'playing' ? 1 : 0.45;
    this.background.update(dt, bgSpeed);
    this.particles.update(dt);
    if (this.bannerT > 0) this.bannerT -= dt;
    if (this.padHintT > 0) this.padHintT -= dt;
    if (this.flashT > 0) this.flashT -= dt;
    this.shakeMag = Math.max(0, this.shakeMag - 26 * dt);

    if (this.state === 'playing') this._update(dt);

    this._draw();
  }

  _update(dt) {
    const p = this.player;
    if (p) {
      this.magnetRadius = p.magnetRadius;
      p.update(dt, this);
    }
    if (this.wingman) this.wingman.update(dt, this);
    if (this.laserT > 0 && this.player && !this.player.dead) this._updateLaser(dt);
    if (this.shieldT > 0) this.shieldT = Math.max(0, this.shieldT - dt);
    if (this.shieldHitT > 0) this.shieldHitT = Math.max(0, this.shieldHitT - dt);

    this.director.update(dt);

    // Entitäten aktualisieren
    const bullets = this.bullets;
    for (let i = 0; i < bullets.length; i++) bullets[i].update(dt, this);
    const enemies = this.enemies;
    for (let i = 0; i < enemies.length; i++) enemies[i].update(dt, this);
    if (this.boss) this.boss.update(dt, this);
    const pickups = this.pickups;
    for (let i = 0; i < pickups.length; i++) pickups[i].update(dt, this);

    this._collide();
    this._sweep();
    this._checkCriticalHp();
  }

  // Funkspruch "Energieschild kritisch!": sobald die HP unter den Anteil
  // CONFIG.CRITICAL_HP_FRAC fallen — pro Durchfall nur einmal (plus Banner
  // als optisches Gegenstueck). Ueber dem Anteil — Heilung, Respawn, naechster
  // Run — wird der Ausloeser wieder scharf geschaltet
  _checkCriticalHp() {
    const p = this.player;
    if (!p || p.dead) return;
    if (p.hp / p.maxHp < CONFIG.CRITICAL_HP_FRAC) {
      if (this._criticalSpoken) return;
      this._criticalSpoken = true;
      this.banner('⚠ ENERGIESCHILD ⚠', 'kritisch', 1.4);
      SoundFX.announce('critical');
    } else {
      this._criticalSpoken = false;
    }
  }

  _sweep() {
    const rm = (arr) => {
      for (let i = arr.length - 1; i >= 0; i--) {
        if (arr[i].dead) {
          const last = arr.pop();
          if (i < arr.length) arr[i] = last;
        }
      }
    };
    rm(this.bullets);
    rm(this.enemies);
    rm(this.pickups);
    if (this.boss && this.boss.dead) this.boss = null;
    if (this.wingman && this.wingman.dead) this.wingman = null;
  }

  _collide() {
    const p = this.player;
    const bullets = this.bullets;
    const enemies = this.enemies;
    const boss = this.boss;

    // Spieler-Kugeln vs. Gegner & Boss
    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      if (b.dead || !b.friendly) continue;
      let hit = false;
      for (let j = 0; j < enemies.length; j++) {
        const e = enemies[j];
        if (e.dead) continue;
        if (circleHit(b.x, b.y, b.r, e.x, e.y, e.r)) {
          this.hitEnemy(e, b.damage);
          hit = true;
          break;
        }
      }
      if (!hit && boss && !boss.dead && !boss.dying && !boss.entering &&
          circleHit(b.x, b.y, b.r, boss.x, boss.y, boss.r * 0.9)) {
        this.hitBoss(b.damage, b);
        hit = true;
      }
      // Spieler-Kugeln vs. abschießbare feindliche Projektile (Raketen ab
      // Boss-Tier 3): hp abtragen, bei 0 kleine Detonation
      if (!hit) {
        for (let j = 0; j < bullets.length; j++) {
          const eb = bullets[j];
          if (eb.dead || eb.friendly || !eb.hp) continue;
          if (circleHit(b.x, b.y, b.r, eb.x, eb.y, eb.r + 2)) {
            eb.hp -= b.damage;
            hit = true;
            if (eb.hp <= 0) {
              eb.dead = true;
              this.particles.explosion(eb.x, eb.y, '#ff8c42', 10, 0.55);
              SoundFX.explosion(0.3);
            } else {
              SoundFX.hit();
            }
            break;
          }
        }
      }
      if (hit) b.dead = true;
    }

    if (!p || p.dead) return;
    const pInv = p.invuln <= 0;

    // Aktive türkise Blase: Kugeln abprallen, Ramm-Gegner entladen sich
    this._shieldCollide();

    // feindliche Kugeln vs. Spieler
    if (pInv) {
      for (let i = 0; i < bullets.length; i++) {
        const b = bullets[i];
        if (b.dead || b.friendly) continue;
        if (circleHit(b.x, b.y, b.r, p.x, p.y, p.r * 0.8)) {
          b.dead = true;
          if (b.kind === 'rocket') {   // Rakete detoniert am Jet
            this.particles.explosion(b.x, b.y, '#ff8c42', 12, 0.6);
            SoundFX.explosion(0.4);
          }
          const hp0 = p.hp;
          // Raketen schlagen massiv zu: 90 % der Max-HP (lassen immer ~1 HP übrig)
          p.damage(b.kind === 'rocket' ? Math.round(p.maxHp * 0.9) : 2, this);
          this._hitRumble(hp0);
          if (p.invuln > 0) return; // nach Treffer kurz unverwundbar
        }
      }
    }

    // Gegner-Körper vs. Spieler (Ramm-Schaden) — türkise Blase frisst den Kontakt
    if (this.shieldT <= 0 && p.invuln <= 0) {
      for (let j = 0; j < enemies.length; j++) {
        const e = enemies[j];
        if (e.dead) continue;
        if (circleHit(e.x, e.y, e.r * 0.9, p.x, p.y, p.r * 0.8)) {
          this.hitEnemy(e, 4, true);
          const hp0 = p.hp;
          p.damage(CONFIG.CONTACT_DAMAGE, this);
          this._hitRumble(hp0);
          if (p.invuln > 0) return;
        }
      }
      if (boss && !boss.dead && !boss.dying && !boss.entering &&
          circleHit(boss.x, boss.y, boss.r * 0.85, p.x, p.y, p.r * 0.8)) {
        const hp0 = p.hp;
        p.damage(CONFIG.CONTACT_DAMAGE + 1, this);
        this._hitRumble(hp0);
      }
    }

    // Pickups einsammeln (immer, auch bei Unverwundbarkeit)
    for (let i = 0; i < this.pickups.length; i++) {
      const pk = this.pickups[i];
      if (pk.dead) continue;
      if (circleHit(pk.x, pk.y, pk.r + 6, p.x, p.y, p.r + 4)) {
        pk.dead = true;
        this._applyPickup(pk);
      }
    }
  }

  /* ---------- Zeichnen ---------- */
  _draw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, CONFIG.W, CONFIG.H);
    this.background.draw(ctx);

    // Welt mit Shake
    ctx.save();
    if (this.shakeMag > 0.2) {
      ctx.translate(rand(-1, 1) * this.shakeMag * 0.5, rand(-1, 1) * this.shakeMag * 0.5);
    }

    for (let i = 0; i < this.pickups.length; i++) this.pickups[i].draw(ctx);
    for (let i = 0; i < this.enemies.length; i++) this.enemies[i].draw(ctx);
    if (this.boss) this.boss.draw(ctx);
    if (this.wingman && this.state !== 'menu') this.wingman.draw(ctx);
    // Laserstrahl brennt über Gegnern/Boss, hinter Jet & Partikel
    if (this.laserT > 0 && this.player && !this.player.dead && this.state !== 'menu') this._drawLaser(ctx);
    if (this.player && this.state !== 'menu') this.player.draw(ctx);
    // Mündungs-Glühen liegt über dem Jet — der Strahl kommt aus der Bugspitze
    if (this.laserT > 0 && this.player && !this.player.dead && this.state !== 'menu') this._drawLaserMuzzle(ctx);
    // Türkise Schildblase schließt wie eine Blase um den Jet
    if (this.shieldT > 0 && this.player && !this.player.dead && this.state !== 'menu') this._drawShield(ctx);
    for (let i = 0; i < this.bullets.length; i++) this.bullets[i].draw(ctx);
    this.particles.draw(ctx);
    ctx.restore();

    // Bombe-Blitz
    if (this.flashT > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(this.flashT / 0.35, 0, 1) * 0.7;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, CONFIG.W, CONFIG.H);
      ctx.restore();
    }

    if (this.state === 'playing' || this.state === 'paused') {
      this._drawHUD(ctx);
    }
    this._drawBanner(ctx);
    this._drawPadHint(ctx);
  }

  _drawHUD(ctx) {
    const p = this.player;
    ctx.save();
    ctx.textBaseline = 'top';

    // --- oben links: Score / Hi ---
    ctx.font = '700 17px "Courier New", monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(10, 8, 168, 44);
    ctx.fillStyle = '#eaffff';
    ctx.fillText('SCORE ' + formatScore(this.score), 18, 13);
    ctx.font = '700 12px "Courier New", monospace';
    ctx.fillStyle = '#7f8db3';
    ctx.fillText('HI    ' + formatScore(Math.max(this.save.hiscore || 0, this.score)), 18, 34);

    // --- oben rechts: Welle + Coins ---
    ctx.textAlign = 'right';
    ctx.font = '700 15px "Courier New", monospace';
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(CONFIG.W - 148, 8, 138, 44);
    ctx.fillStyle = '#ffd23f';
    ctx.fillText('WELLE ' + Math.max(1, this.director.wave), CONFIG.W - 18, 12);
    ctx.fillStyle = '#ffe9a0';
    ctx.font = '700 13px "Courier New", monospace';
    ctx.fillText('◉ ' + this.save.coins, CONFIG.W - 18, 33);

    if (p) {
      // --- unten links: Leben + HP ---
      const by = CONFIG.H - 34;
      ctx.textAlign = 'left';
      // HP-Balken
      const bw = 130, frac = clamp(p.hp / p.maxHp, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(14, by, bw, 8);
      ctx.fillStyle = frac > 0.5 ? '#49f7a1' : (frac > 0.25 ? '#ffd23f' : '#ff5d5d');
      ctx.fillRect(14, by, bw * frac, 8);
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 1;
      ctx.strokeRect(14.5, by + 0.5, bw - 1, 7);
      // Leben als kleine Schiffe
      for (let i = 0; i < this.lives; i++) {
        const lx = 22 + i * 20, ly = by - 14;
        ctx.fillStyle = '#7df9ff';
        ctx.beginPath();
        ctx.moveTo(lx, ly - 6);
        ctx.lineTo(lx + 6, ly + 5);
        ctx.lineTo(lx, ly + 2);
        ctx.lineTo(lx - 6, ly + 5);
        ctx.closePath();
        ctx.fill();
      }

      // --- unten rechts: Waffe + Bomben ---
      ctx.textAlign = 'right';
      ctx.font = '700 12px "Courier New", monospace';
      ctx.fillStyle = '#9ff';
      ctx.fillText('WAFFE ' + p.weaponLevel + '/6', CONFIG.W - 16, by - 26);
      // Bomben
      for (let i = 0; i < p.bombs; i++) {
        const bx = CONFIG.W - 24 - i * 16, byy = by + 2;
        ctx.fillStyle = '#ff9d5d';
        ctx.beginPath(); ctx.arc(bx, byy, 5.5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#ffd9a0';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(bx + 2, byy - 5); ctx.lineTo(bx + 5, byy - 9); ctx.stroke();
      }
    }

    // --- Schild-Timer (unten Mitte, gestapelt über Laser & Wingman;
    //      pro Ebene Label + Balken mit Abstand, wie beim Wingman-Tier) ---
    if (this.shieldT > 0 && this.state !== 'menu') {
      const sfrac = this.shieldT / CONFIG.SHIELD_DURATION;
      const sbx = CONFIG.W / 2 - 64;
      const sby = CONFIG.H - 78;
      ctx.save();
      ctx.fillStyle = 'rgba(64,224,208,0.14)';
      ctx.fillRect(sbx - 1, sby - 1, 130, 8);
      ctx.fillStyle = CONFIG.SHIELD_COLOR;
      ctx.fillRect(sbx, sby, 128 * sfrac, 6);
      ctx.fillStyle = CONFIG.SHIELD_COLOR;
      ctx.font = '700 11px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SCHILD ' + Math.ceil(this.shieldT) + 's', CONFIG.W / 2, sby - 15);
      ctx.restore();
    }

    // --- Laser-Timer (unten Mitte, gestapelt über dem Wingman-Balken) ---
    if (this.laserT > 0) {
      const lfrac = clamp(this.laserT / CONFIG.LASER_DURATION, 0, 1);
      const lbw = 128, lbh = 6, lbx = CONFIG.W / 2 - lbw / 2, lby = CONFIG.H - 54;
      ctx.fillStyle = 'rgba(5,10,25,0.65)'; ctx.fillRect(lbx - 1, lby - 1, lbw + 2, lbh + 2);
      ctx.fillStyle = CONFIG.LASER_COLOR; ctx.fillRect(lbx, lby, lbw * lfrac, lbh);
      ctx.strokeStyle = 'rgba(73,255,125,0.55)'; ctx.lineWidth = 1;
      ctx.strokeRect(lbx + 0.5, lby + 0.5, lbw - 1, lbh - 1);
      ctx.font = '700 10px Consolas, monospace'; ctx.textAlign = 'center';
      ctx.fillStyle = CONFIG.LASER_COLOR;
      ctx.fillText('LASER ' + Math.ceil(this.laserT) + 's', CONFIG.W / 2, lby - 14);
      ctx.textAlign = 'left';
    }

    // --- Wingman-Timer (unten Mitte) ---
    if (this.wingman && !this.wingman.dead && !this.wingman.leaving) {
      const w = this.wingman;
      const wbw = 128, wbx = (CONFIG.W - wbw) / 2, wby = CONFIG.H - 30;
      const wfrac = clamp(w.ttl / CONFIG.WINGMAN_DURATION, 0, 1);
      ctx.textAlign = 'center';
      ctx.font = '700 10px "Courier New", monospace';
      ctx.fillStyle = 'rgba(159,216,255,0.9)';
      ctx.fillText('WINGMAN · ' + w.skin.name.toUpperCase(), CONFIG.W / 2, wby - 13);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(wbx, wby, wbw, 6);
      ctx.fillStyle = wfrac > 0.25 ? '#7df9ff' : '#ffd23f';
      ctx.fillRect(wbx, wby, wbw * wfrac, 6);
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 1;
      ctx.strokeRect(wbx + 0.5, wby + 0.5, wbw - 1, 5);
    }

    // --- Boss-HP-Balken ---
    if (this.boss && !this.boss.dead && !this.boss.dying && !this.boss.entering) {
      const bw = 300, bx = (CONFIG.W - bw) / 2, byy = 60;
      const frac = clamp(this.boss.hp / this.boss.maxHp, 0, 1);
      ctx.textAlign = 'center';
      ctx.font = '700 11px "Courier New", monospace';
      ctx.fillStyle = '#ff8fa3';
      ctx.fillText('— OMEGA —', CONFIG.W / 2, byy - 14);
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(bx, byy, bw, 9);
      const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      grad.addColorStop(0, '#ff5d5d');
      grad.addColorStop(1, '#ff9d5d');
      ctx.fillStyle = grad;
      ctx.fillRect(bx, byy, bw * frac, 9);
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.strokeRect(bx + 0.5, byy + 0.5, bw - 1, 8);
    }

    ctx.restore();
  }

  _drawBanner(ctx) {
    if (this.bannerT <= 0 || !this.bannerText) return;
    const t = 1 - this.bannerT / this.bannerDur;      // 0 -> 1
    let a = 1;
    if (t < 0.15) a = t / 0.15;                        // einblenden
    else if (t > 0.75) a = (1 - t) / 0.25;             // ausblenden
    a = clamp(a, 0, 1);

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = a;

    const cy = CONFIG.H * 0.38;
    const warn = this.bannerText.indexOf('⚠') >= 0;
    ctx.font = '800 34px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = warn ? '#ff5d5d' : '#eaffff';
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 5;
    ctx.strokeText(this.bannerText, CONFIG.W / 2, cy);
    ctx.fillText(this.bannerText, CONFIG.W / 2, cy);

    if (this.bannerSub) {
      ctx.font = '600 15px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#9fd8ff';
      ctx.strokeText(this.bannerSub, CONFIG.W / 2, cy + 30);
      ctx.fillText(this.bannerSub, CONFIG.W / 2, cy + 30);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // Kurzer Gamepad-Hinweis am unteren Bildrand (verbunden = grün,
  // getrennt = rot); klingt in den letzten 0.6 s aus
  _drawPadHint(ctx) {
    if (this.padHintT <= 0 || !this.padHintText) return;
    let a = 1;
    if (this.padHintT < 0.6) a = this.padHintT / 0.6;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.textAlign = 'center';
    ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.lineWidth = 3;
    ctx.fillStyle = this.padHintColor;
    ctx.strokeText(this.padHintText, CONFIG.W / 2, CONFIG.H - 10);
    ctx.fillText(this.padHintText, CONFIG.W / 2, CONFIG.H - 10);
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}