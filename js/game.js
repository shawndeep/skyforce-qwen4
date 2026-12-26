'use strict';
/* ============================================================
   game.js — Spiel-State-Machine, Loop, Kollisionen, HUD
   States: 'menu' | 'playing' | 'paused' | 'shop' | 'gameover' | 'records'
   ============================================================ */

// Sekunden-Dauer für Banner-Texte (deutsches Komma statt Punkt)
const secText = (d) => String(Math.round(d * 10) / 10).replace('.', ',');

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
    this.player2 = null;      // 2-Spieler-Modus: zweiter Pilot (1P: null)
    this.twoPlayer = false;   // Coop am geteilten Bildschirm
    this.wingmen = [];        // Wingmen (2P: max. einer pro Pilot)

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
    this.shopFrom = 'menu';

    this._musicShownTrack = null; // zuletzt am Musik-Button angezeigter Track

    this._bindInput();
    this.ui.refreshMenu();
    this.ui.setMuteLabel();
    this.ui.setMusicLabel();
    this.ui.setCommsLabel();
    this.ui.setJetInfo();

    // "Was ist neu?": Popup mit den Aenderungen seit der letzten Sitzung,
    // falls sich seitdem die Version geaendert hat (js/changelog.js)
    this._checkChangelog();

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
      // Version, die beim letzten Schließen des "Was ist neu?"-Popups
      // gemeldet war (Grundlage des Vergleichs beim naechsten Start;
      // leer = erster Start seit Einfuehrung des Popups)
      lastVersion: (typeof s.lastVersion === 'string') ? s.lastVersion : '',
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
    // Das Changelog-Popup ("Was ist neu?") liegt modal ueber dem Hauptmenü:
    // Solange es offen ist, schluckt es die Eingaben. close=true: die
    // Eingabe schließt das Popup (Bestätigen/Abbrechen-Tasten); close=false:
    // die Eingabe wird nur ignoriert (Navigation, Jet-Wechsel, Ton)
    const cl = (close) => {
      if (!this.ui.changelogOpen) return false;
      if (close) this.dismissChangelog();
      return true;
    };
    inp.onInteract = () => SoundFX.unlock();
    inp.onBomb = () => {
      if (cl(true)) return;
      if (this.state === 'playing') this.useBomb();
      // Leertaste bestätigt wie Enter in den Overlay-Menüs
      else if (this.state === 'menu') this._menuConfirm();
      else if (this.state === 'paused') this._pauseConfirm();
      else if (this.state === 'shop') this._shopConfirm();
      else if (this.state === 'gameover') this._gameOverConfirm();
      else if (this.state === 'records') this._recordsConfirm();
    };
    inp.onPause = () => {
      if (cl(true)) return;
      if (this.state === 'playing') this.pause();
      else if (this.state === 'paused') this.resume();
      else if (this.state === 'shop') this.closeShop();   // Esc schließt den Shop
      else if (this.state === 'records') this.closeRecords(); // Esc schließt die Bestenliste
    };
    inp.onMute = () => {
      if (cl(false)) return;
      this.toggleMute();
    };
    // 2P: P2 bommt mit Enter/NumpadEnter (im Run) bzw. B vom zweiten Pad —
    // input.js routet die Enter-Kante ueber isPlaying, ausserhalb des Runs
    // bleibt Enter "Bestaetigen" (onConfirm)
    inp.onBomb2 = () => {
      if (this.state === 'playing') this.useBomb2();
    };
    // Laser/Schild früh starten: E/F (Tastatur P1), rechte Shift/Strg (P2),
    // Y/X am jeweiligen Pad — jeder Druck verbraucht EINEN Slot und wirkt
    // immer vollwertig 5 s (das Game leitet die Kanten nur im Run weiter)
    inp.onLaser = () => {
      if (this.state === 'playing') this.useLaser();
    };
    inp.onShield = () => {
      if (this.state === 'playing') this.useShield();
    };
    inp.onLaser2 = () => {
      if (this.state === 'playing') this.useLaser2();
    };
    inp.onShield2 = () => {
      if (this.state === 'playing') this.useShield2();
    };
    inp.onConfirm = () => {
      if (cl(true)) return;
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
      if (cl(false)) return;
      if (this.state === 'menu' && this.ui.isNavOn('jet-select')) this.cycleJet(dir);
    };
    // ↑/↓ verschieben die Auswahl in allen Overlay-Menüs
    inp.onMenuNav = (dir) => {
      if (cl(false)) return;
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

  /* ---------- Changelog-Popup ("Was ist neu?") ---------- */
  // Laeuft einmal beim Start: vergleicht GAME_VERSION mit save.lastVersion
  // (der beim letzten Schließen des Popups gemeldeten Version) und zeigt
  // ein Fenster mit allen Aenderungen seitdem. Die Meldungen liegen in
  // GAME_CHANGELOG (js/changelog.js, auto-generiert aus der Git-Historie,
  // neueste zuerst). Erste Sitzung ohne gemerkte Version: nur die aktuellste.
  _checkChangelog() {
    const cl = (typeof GAME_CHANGELOG !== 'undefined' && Array.isArray(GAME_CHANGELOG)) ? GAME_CHANGELOG : [];
    if (!cl.length) return;
    const last = this.save.lastVersion || '';
    if (last === GAME_VERSION) return;   // nichts Neues seit der letzten Sitzung
    let entries;
    if (!last) {
      //Erster Start seit Einfuehrung des Popups: nur die aktuelle Version
      entries = cl.filter((e) => e.v === GAME_VERSION);
      if (!entries.length) entries = cl.slice(0, 1);
    } else {
      //Alle Versionen neuer als die zuletzt gemeldete (neueste zuerst);
      //Vergleich stellweise als Ganzzahlen ('0.1.9' < '0.1.10')
      const parts = (v) => String(v).split('.').map(Number);
      const newer = (v) => {
        const a = parts(v), b = parts(last);
        for (let i = 0; i < Math.max(a.length, b.length); i++) {
          const d = (a[i] || 0) - (b[i] || 0);
          if (d) return d > 0;
        }
        return false;
      };
      entries = cl.filter((e) => newer(e.v));
    }
    if (!entries.length) return;   // z. B. älteres Spiel geoeffnet — nichts zu melden
    this.ui.showChangelog(entries, last, !last);
  }

  // Popup geschlossen (Button, Enter/Leer, Esc oder Hintergrund-Klick):
  // die aktuelle Version als "zuletzt gemeldet" merken — beim naechsten
  // Start gibt es dann nur noch die Aenderungen ab hier zu sehen
  dismissChangelog() {
    this.ui.closeChangelog();
    if (this.save.lastVersion !== GAME_VERSION) {
      this.save.lastVersion = GAME_VERSION;
      Storage.set(CONFIG.SAVE_KEY, this.save);
    }
  }

  /* ---------- Zustandswechsel ---------- */
  // 2-Spieler-Modus umschalten (nur im Hauptmenü sinnvoll): geteilter
  // Bildschirm, gemeinsamer Leben-Pool, eigene Waffen pro Pilot
  toggleTwoPlayer() {
    this.twoPlayer = !this.twoPlayer;
    this.ui.setCoopLabel();
  }

  startRun() {
    SoundFX.unlock();
    SoundFX.clearSpeech();   // alte Ansagen aus dem letzten Run verwerfen
    SoundFX.resetWaveMusic(); // Wellen-Musik wieder bei Track 01 beginnen
    SoundFX.laserDroneOff();  // falls der letzte Run mit aktivem Laser endete
    SoundFX.shieldHumOff();   // dito: letzter Run könnte mit Schild geendet haben
    SoundFX.bossLaserBeamOff();
    SoundFX.rocketFlightOff();
    this.score = 0;
    this.lives = CONFIG.START_LIVES;
    this.runCoins = 0;
    this.bullets.length = 0;
    this.enemies.length = 0;
    this.pickups.length = 0;
    this.particles.clear();
    this.boss = null;
    this.wingmen.length = 0;
    this.shakeMag = 0;
    this.flashT = 0;
    this.bannerT = 0;

    // 2P: Pfeile gehören P2 (WASD bleibt P1); 1P steuert P1 mit beidem
    this.input.splitArrows = this.twoPlayer;
    this.player = new Player(this, 1);
    this.player2 = this.twoPlayer ? new Player(this, 2) : null;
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
    this.wingmen.length = 0;
    this.bannerT = 0;
    SoundFX.laserDroneOff();  // keine Drohne soll ins Menü hineinrattern
    SoundFX.shieldHumOff();   // kein Hummen soll ins Menü hineinrattern
    SoundFX.bossLaserBeamOff();
    SoundFX.rocketFlightOff();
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
      // 2P: beide Piloten tragen die permanenten Upgrades/team
      if (this.player) this.player.applyUpgrades(false);
      if (this.player2) this.player2.applyUpgrades(false);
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
    this._useBombFor(this.player);
  }
  // 2P: Bombe von P2 (Leertaste/Enter-Edge geht ueber isPlaying hierher)
  useBomb2() {
    this._useBombFor(this.player2);
  }
  _useBombFor(p) {
    if (!p || p.dead || p.bombs <= 0) return;
    p.bombs--;
    this._bombBlast(p);
  }

  /* ---------- Laser / Schild: manueller Frühstart ---------- */
  useLaser() {
    this._useLaserFor(this.player);
  }
  // 2P: Laser von P2 (rechte Shift / Y von Pad 2)
  useLaser2() {
    this._useLaserFor(this.player2);
  }
  // Frühstart: mindestens 1 Slot geladen und noch kein Laser aktiv — pro
  // Druck geht EIN Slot ab, die Wirkung ist immer vollwertig (LASER_DURATION).
  // Kein Slot frei beim Pickup? Dann aktiviert er direkt (siehe Pickup).
  _useLaserFor(p) {
    if (!p || p.dead || p.laserT > 0 || p.laserSlots <= 0) return;
    p.laserSlots--;
    this._activateLaser(p);
  }
  useShield() {
    this._useShieldFor(this.player);
  }
  // 2P: Schild von P2 (rechte Strg / X von Pad 2)
  useShield2() {
    this._useShieldFor(this.player2);
  }
  // Dito für die Schutzblase (volle SHIELD_DURATION, ein Slot pro Druck);
  // shieldT > 0 blockt die Taste auch während des Respawn-Schutzes (der
  // zählt wie ein aktives Schild)
  _useShieldFor(p) {
    if (!p || p.dead || p.shieldT > 0 || p.shieldSlots <= 0) return;
    p.shieldSlots--;
    this._activateShield(p);
  }

  // Bombe-Explosion ohne Abzug (wird auch bei Überfüllung durch Pickups genutzt)
  // 2P: Explosion am Auslöser des eigenen Jets
  _bombBlast(p) {
    if (!p) return;
    SoundFX.bomb();
    this.shake(16);
    this.flashT = 0.35;
    this.input.rumble(0.5, 0.85, 220, p.slot === 2 ? 1 : 0);   // dezenter Rumble (nur wenn Pad mit Motor)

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
  // denn damage() kann durch Unverwundbarkeit oder Schild geblockt sein.
  // 2P: p ist der getroffene Pilot (P1 oder P2); ohne p gilt P1.
  _hitRumble(hpBefore, p) {
    const pilot = p || this.player;
    if (pilot && pilot.hp < hpBefore) this.input.rumble(0.55, 0.8, 130, pilot.slot === 2 ? 1 : 0);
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
      SoundFX.bossLaserBeamOff();   // aktiver Laser darf beim Boss-Tod nicht weiterbrummen
      SoundFX.explosion(0.8);   // erste Detonation der Kette
      this.shake(8);
      this.particles.explosion(b.x, b.y, '#ff9d5d', 26, 1.2);
    } else {
      this.particles.spark(b.x + rand(-30, 30), b.y + rand(-20, 20), '#ffd9a0');
    }
  }

  // 2P-Helfer: naechster lebender Pilot zu (x, y); 1P nur der eine Jet
  nearestPlayer(x, y) {
    const p1 = this.player, p2 = this.player2;
    if (!p1 || p1.dead) return (p2 && !p2.dead) ? p2 : null;
    if (!p2 || p2.dead) return p1;
    return dist(x, y, p1.x, p1.y) <= dist(x, y, p2.x, p2.y) ? p1 : p2;
  }
  // Irgendein Pilot lebt noch? (Gegner/Boss schiessen nur, wenn ja)
  anyPlayerAlive() {
    return !!(this.player && !this.player.dead) || !!(this.player2 && !this.player2.dead);
  }

  // Piloten-Tod: gemeinsamer Leben-Pool (3 fuer das Team). Game Over erst,
  // wenn der letzte Pilot ohne Leben geht.
  onPlayerDeath(p) {
    if (!p) return;
    SoundFX.explosion(1);
    this.shake(14);
    this.particles.explosion(p.x, p.y, '#7df9ff', 44, 1.5);
    this.lives--;
    if (this.lives <= 0) {
      p.dead = true;   // sonst könnte p.damage() in derselben Frame nochmal durchschlagen
      // 2P: auch der andere Pilot ist damit draussen
      if (this.player2 && !this.player2.dead) { this.player2.dead = true; this.player2.x = -999; }
      this.gameOver();
      return;
    }
    // Respawn vom selben Piloten (Slot-getrennte Spawn-Position)
    p.hp = p.maxHp;
    p.invuln = CONFIG.RESPAWN_INVULN;
    p.shieldT = CONFIG.RESPAWN_INVULN;   // Respawn-Schutz: gleiche türkise Blase wie beim Pickup
    p.shieldMax = 0;                     // Fade-Bezug zurück auf die Konstante (wie zu Run-Beginn)
    p.x = p.slot === 2 ? CONFIG.W / 2 + 70 : CONFIG.W / 2;
    p.y = CONFIG.H - 130;
    p.weaponLevel = Math.max(1, p.weaponLevel - 2);
    if (this.twoPlayer && this.anyPlayerAlive()) {
      // 2P: der andere Pilot fliegt weiter — kein Spielaus, nur Pilot-Ausfall
      this.banner('PILOT AUSGESCHALTET', 'Noch ' + this.lives + (this.lives === 1 ? ' Leben' : ' Leben') + ' für das Team übrig', 1.2);
      SoundFX.announce('hit', { lives: this.lives });
    } else {
      this.banner('LOS GEHT WEITER', 'Noch ' + this.lives + (this.lives === 1 ? ' Leben' : ' Leben') + ' übrig', 1.2);
      SoundFX.announce('hit', { lives: this.lives });   // Funk/Stimme: Flugzeug zerstoert
    }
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
    SoundFX.shieldHumOff();   // Schild-Hummen darf nicht über den Game-Over-Screen laufen
    SoundFX.bossLaserBeamOff();
    SoundFX.rocketFlightOff();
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
    // droppt nur, wenn bei keinem Piloten einer aktiv ist und keiner als
    // Pickup fällt, damit die seltene Beute nicht verpufft
    const wmBusy = this.wingmen.some(wm => !wm.dead) ||
      this.pickups.some(pk => pk.type === 'wingman' && !pk.dead);
    if (!wmBusy && chance(CONFIG.WINGMAN_CHANCE)) {
      this.pickups.push(new Pickup('wingman', x, y));
    }
    // Laser-Pickup: ebenfalls ein eigener, unabhängiger Wurf mit
    // Seltenheit wie der Wingman — kein zweiter, solange einer als Pickup
    // am Boden liegt; die Slots dürfen auch bei aktiver Wirkung nachladen
    const laserBusy = this.pickups.some(pk => pk.type === 'laser' && !pk.dead);
    if (!laserBusy && chance(CONFIG.LASER_CHANCE)) {
      this.pickups.push(new Pickup('laser', x, y));
    }
    // Türkises Schild: ebenfalls ein eigener Wurf — kein zweiter, solange
    // einer als Pickup am Boden liegt; die Slots dürfen nachladen
    const shieldBusy = this.pickups.some(pk => pk.type === 'shield' && !pk.dead);
    if (!shieldBusy && chance(CONFIG.SHIELD_CHANCE)) {
      this.pickups.push(new Pickup('shield', x, y));
    }
  }

  // Pickup wird vom Piloten p eingesammelt (2P: der Berührende bekommt
  // Waffen/Leben/Bomben; Laser/Schild/Wingman gelten ebenfalls nur für ihn)
  _applyPickup(pk, p) {
    if (!p || p.dead) return;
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
        // Slots schon voll: diese Bombe zündet direkt beim Überfliegen
        this._bombBlast(p);
        this.banner('BOMBE GEZÜNDET', '', 0.9);
      } else {
        p.bombs++;
        if (p.bombs >= p.bombCap) {
          // Vollladung: Auto-Zündung — der gesamte Bombenspeicher geht ab
          p.bombs = 0;
          this._bombBlast(p);
          this.banner('BOMBEN-VOLLLAST', 'Auto-Zündung bei ' + p.bombCap + '/' + p.bombCap + ' — der ganze Speicher geht ab', 1.2);
        }
      }
    } else if (pk.type === 'wingman') {
      this._spawnWingman(p);
    } else if (pk.type === 'laser') {
      if (p.laserSlots >= CONFIG.PICKUP_SLOTS) {
        // Slots schon voll: dieser Pickup aktiviert die Lasersäule direkt
        this._activateLaser(p);
      } else {
        p.laserSlots++;
      }
    } else if (pk.type === 'shield') {
      if (p.shieldSlots >= CONFIG.PICKUP_SLOTS) {
        // Slots schon voll: dieser Pickup aktiviert die Schutzblase direkt
        this._activateShield(p);
      } else {
        p.shieldSlots++;
      }
    }
    this.particles.explosion(pk.x, pk.y, pk.color, 10, 0.5);
  }

  // Wingman-Pickup: zufälliger Freundes-Jet — der eigene Wingman wird
  // aufgefrischt (Zeit + neuer Jet), sonst fliegt einer neu ein.
  // 2P: max. einer pro Pilot; der fremde fliegt ungestört weiter
  _spawnWingman(p) {
    if (!p) return;
    // Bewusst alle 7 Jets: der Spieler fliegt Wildkatze oder Goiso, aber der
    // Wingman-Pickup darf auch gesperrte Jets zufällig zeigen
    const id = pick(JET_ORDER);
    const skin = getJetSkin(id);
    const own = this.wingmen.find(wm => wm.owner === p && !wm.dead);
    if (own) {
      own.skin = skin;
      own.ttl = CONFIG.WINGMAN_DURATION;
      own.leaving = false;   // Auffrischung mitten im Fly-off einfangen
      own.vy = 0;
    } else {
      this.wingmen.push(new Wingman(this, id, p));
    }
    this.banner('VERSTÄRKUNG', skin.name + ' unterstützt ' +
      (this.twoPlayer ? 'das Team' : 'dich') + ' — 30 Sekunden, stärkere Waffen', 1.5);
    SoundFX.announce('wingman');
  }

  // Lasersäule aus der Bugspitze senkrecht nach oben (2P: pro Pilot):
  // jede Aktivierung (Pickup bei vollen Slots oder manueller Frühstart per
  // Taste/Pad) läuft vollwertig mit CONFIG.LASER_DURATION
  _activateLaser(p, dur) {
    if (!p) return;
    if (!(dur > 0)) dur = CONFIG.LASER_DURATION;
    p.laserT = dur;
    p.laserMax = dur;   // Gesamtdauer dieser Aktivierung — Optik rechnet das Alter dagegen
    p.laserAcc = 0;
    this.banner('LASER STRAHL', secText(dur) + ' Sekunden Lasersäule — alles in der Bahn wird zerschmolzen', 1.5);
    SoundFX.laserOn();
    SoundFX.laserDroneOn(dur); // bedrohlicher Dauerton
    SoundFX.announce('laser');
  }

  // Schadens-Tick alle LASER_TICK Sekunden: normale Gegner nehmen LASER_DMG
  // (Sofort-Kill, auch für Schwere), der Boss nimmt LASER_BOSS_DMG direkt
  // auf die HP — hitBoss ohne Projektil-Referenz durchschlägt den Schild
  // 2P: pro Pilot (p.laserT/laserAcc), Säule aus dessen Bugspitze
  _updateLaser(dt, p) {
    if (!p) return;
    p.laserT -= dt;
    p.laserAcc += dt;
    if (p.laserT <= 0) {
      // Der letzte Tick wirkt noch — dann endet dieser Laser; die Drohne
      // stoppt erst, wenn bei keinem Piloten mehr ein Laser läuft
      p.laserT = 0;
      this._laserDroneCheck();
    }
    if (p.laserAcc < CONFIG.LASER_TICK) return;
    p.laserAcc -= CONFIG.LASER_TICK;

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

  // Laser-Drohne nur verstummen lassen, wenn KEIN Pilot mehr feuert
  // (audio.js stoppt die alte Drohne selbst, wenn ein zweiter Pilot startet)
  _laserDroneCheck() {
    const p1 = this.player, p2 = this.player2;
    if (!((p1 && p1.laserT > 0) || (p2 && p2.laserT > 0))) SoundFX.laserDroneOff();
  }

  // Schild-Hummen läuft, solange IRGENDEIN Pilot eine aktive türkise Blase
  // hat — Pickup-Schild, manueller Frühstart und die sichtbare Respawn-/
  // Spawn-Blase zählen gleichermaßen mit. shieldHumOn() ist idempotent,
  // jeder Frame darf den Check also gefahrlos erneut aufrufen.
  _shieldHumCheck() {
    const p1 = this.player, p2 = this.player2;
    const on = (p1 && !p1.dead && p1.shieldT > 0) || (p2 && !p2.dead && p2.shieldT > 0);
    if (on) SoundFX.shieldHumOn();
    else SoundFX.shieldHumOff();
  }

  // Dicke grüne Laser-Säule von der Bugspitze des Jets bis zum oberen
  // Bildschirmrand: breites Außenglühen, Mittelstrahl, weiß-glühender Kern
  // und aufwärts wandernde Energiepulse — additives Blending ('lighter'),
  // damit der Strahl sich wirklich in die Szene einbrennt
  _drawLaser(ctx, p) {
    if (!p) return;
    // Mündung exakt wie Player.shoot: Nasenspitze, bei Tilt mitgerotiert —
    // so wirkt der Strahl aus der Bugspitze statt aus der Jet-Mitte
    const ny = p.skin.nose * p.r;
    const x = p.x - ny * Math.sin(p.tilt);
    const baseY = p.y + ny * Math.cos(p.tilt);
    const age = (p.laserMax || CONFIG.LASER_DURATION) - p.laserT;
    // schneller Doppelflackerern + kurzer Auf-/Abschalt-Blitz
    const flick = 0.86 + 0.14 * Math.sin(age * 42) * Math.sin(age * 17 + 1.3);
    const k = clamp(age * 6, 0, 1) * clamp(p.laserT * 4, 0, 1) * flick;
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
  _drawLaserMuzzle(ctx, p) {
    if (!p) return;
    const ny = p.skin.nose * p.r;
    const x = p.x - ny * Math.sin(p.tilt);
    const y = p.y + ny * Math.cos(p.tilt);
    const age = (p.laserMax || CONFIG.LASER_DURATION) - p.laserT;
    const flick = 0.86 + 0.14 * Math.sin(age * 42) * Math.sin(age * 17 + 1.3);
    const k = clamp(age * 6, 0, 1) * clamp(p.laserT * 4, 0, 1) * flick;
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

  // Türkise Schutzblase um den Jet (2P: pro Pilot): jede Aktivierung
  // (Pickup bei vollen Slots oder manueller Frühstart per Taste/Pad) läuft
  // vollwertig mit CONFIG.SHIELD_DURATION
  _activateShield(p, dur) {
    if (!p) return;
    if (!(dur > 0)) dur = CONFIG.SHIELD_DURATION;
    p.shieldT = dur;
    p.shieldMax = dur;  // Gesamtdauer dieser Aktivierung — Ein-/Ausblenden rechnet dagegen
    p.shieldHitT = 0;
    this.banner('SCHUTZSCHILD', secText(dur) + ' Sekunden unverwundbar — feindliche Kugeln prallen ab', 1.5);
    SoundFX.shieldOn();
    SoundFX.announce('shield');
  }

  // Aktive türkise Blase: feindliche Kugeln werden radial abgeprallt,
  // rammende Gegner entladen sich an der Blasenwand
  _shieldCollide(p) {
    if (!p || p.dead || p.shieldT <= 0) return;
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
      p.shieldHitT = 0.12;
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
  _drawShield(ctx, p) {
    if (!p || p.dead || p.shieldT <= 0) return;
    const R = p.r * (p.skin.shieldMul || CONFIG.SHIELD_RADIUS_MUL);   // Blasenradius an die Jet-Größe angepasst
    // Kurzes Ein-/Ausblenden an den Rändern der Laufzeit
    const fade = Math.min(1, p.shieldT * 2.5, ((p.shieldMax || CONFIG.SHIELD_DURATION) - p.shieldT) * 2.5);
    const hit = Math.max(0, p.shieldHitT);      // Aufblitzen bei Kugelkontakt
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

    // Hintergrund + Partikel laufen in allen States (Ambiente).
    // Drittes Argument: Gefahren-Ziel für die rote Puls-Vignette —
    // nur bei 1 Leben und nur während des Spielens.
    // Viertes Argument: aktuelle Welle — daraus zündet der Hintergrund
    // gelegentlich Planeten-Flybys (~alle 3–5 Wellen)
    const bgSpeed = this.state === 'playing' ? 1 : 0.45;
    this.background.update(dt, bgSpeed,
      this.state === 'playing' && this.lives === 1,
      this.director.wave);
    this.particles.update(dt);
    if (this.bannerT > 0) this.bannerT -= dt;
    if (this.padHintT > 0) this.padHintT -= dt;
    if (this.flashT > 0) this.flashT -= dt;
    this.shakeMag = Math.max(0, this.shakeMag - 26 * dt);

    if (this.state === 'playing') this._update(dt);

    this._draw();
  }

  _update(dt) {
    // 2P: beide Piloten fliegen parallel (geteilter Bildschirm, kein Split)
    const pilots = [this.player, this.player2];
    for (const p of pilots) {
      if (p && !p.dead) p.update(dt, this);
    }
    for (const wm of this.wingmen) wm.update(dt, this);
    // Laser pro Pilot: Läuft er, tickt er weiter; stirbt der Pilot, ist der
    // Laser sofort vorbei (sonst bliebe laserBusy/Drone für den ganzen Run hängen)
    for (const p of pilots) {
      if (p && p.laserT > 0) {
        if (p.dead) { p.laserT = 0; this._laserDroneCheck(); }
        else this._updateLaser(dt, p);
      }
    }
    // Schild-Timer pro Pilot herunterzählen
    for (const p of pilots) {
      if (p && p.shieldT > 0) p.shieldT = Math.max(0, p.shieldT - dt);
      if (p && p.shieldHitT > 0) p.shieldHitT = Math.max(0, p.shieldHitT - dt);
    }
    this._shieldHumCheck();   // Hummen folgt dem Zustand der Blase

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
    this._rocketFlightCheck();
  }

  // Flug-Sound der Boss-Raketen: die Drohne brummt, solange feindliche
  // Raketen unterwegs sind, und verstummt mit der letzten (verflogen oder
  // abgeschossen). Gestartet wird pro Salve in Boss.attackRockets.
  _rocketFlightCheck() {
    let live = 0;
    const bullets = this.bullets;
    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      if (!b.dead && !b.friendly && b.kind === 'rocket') live++;
    }
    if (!live) SoundFX.rocketFlightOff();
  }

  // Funkspruch "Energieschild kritisch!": sobald die HP unter den Anteil
  // CONFIG.CRITICAL_HP_FRAC fallen — pro Pilot und Durchfall nur einmal (plus
  // Banner als optisches Gegenstueck). Ueber dem Anteil — Heilung, Respawn,
  // naechster Run — wird der Ausloeser wieder scharf geschaltet
  _checkCriticalHp() {
    for (const p of [this.player, this.player2]) {
      if (!p || p.dead) continue;
      if (p.hp / p.maxHp < CONFIG.CRITICAL_HP_FRAC) {
        if (p.criticalSpoken) continue;
        p.criticalSpoken = true;
        this.banner('⚠ ENERGIESCHILD ⚠', 'kritisch', 1.4);
        SoundFX.announce('critical');
      } else {
        p.criticalSpoken = false;
      }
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
    rm(this.wingmen);
    if (this.boss && this.boss.dead) {
      // Boss-Sieg: Der Himmel wandert in die nächste Dimension — der
      // Palette-Wechsel versteckt sich im Dip-to-Black des Boss-Himmels
      this.background.bossDefeated();
      this.boss = null;
    }
  }

  _collide() {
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
      // Boss-Tier 3): hp abtragen — wird die Rakete erledigt, detoniert sie
      // laut (Knall + sichtbarer Schaden-Radius) und jeder Jet im Radius
      // fängt mittleren Flächenschaden ein
      if (!hit) {
        for (let j = 0; j < bullets.length; j++) {
          const eb = bullets[j];
          if (eb.dead || eb.friendly || !eb.hp) continue;
          if (circleHit(b.x, b.y, b.r, eb.x, eb.y, eb.r + 2)) {
            eb.hp -= b.damage;
            hit = true;
            if (eb.hp <= 0) {
              eb.dead = true;
              if (eb.kind === 'rocket') {
                // Abschuss: lauter Knall + Explosion + Shockwave-Ring als
                // sichtbarer Schaden-Radius; Jets darin nehmen Splash-Schaden
                this.particles.explosion(eb.x, eb.y, '#ff8c42', 18, 0.95);
                this.particles.shockwave(eb.x, eb.y, ROCKET_SPLASH_R, '#ffb347');
                SoundFX.rocketIntercept();
                this.shake(5);
                for (let q = 0; q < 2; q++) {
                  const pl = q === 0 ? this.player : this.player2;
                  if (!pl || pl.dead) continue;
                  const dx = pl.x - eb.x, dy = pl.y - eb.y;
                  if (dx * dx + dy * dy <= ROCKET_SPLASH_R * ROCKET_SPLASH_R) {
                    const hp0 = pl.hp;
                    pl.damage(ROCKET_SPLASH_DMG, this);   // Schild/Unverwundbarkeit greift in damage()
                    this._hitRumble(hp0, pl);
                  }
                }
              } else {
                this.particles.explosion(eb.x, eb.y, '#ff8c42', 10, 0.55);
                SoundFX.explosion(0.3);
              }
            } else {
              SoundFX.hit();
            }
            break;
          }
        }
      }
      if (hit) b.dead = true;
    }

    // 2P: jeder Pilot wird einzeln gegen die Welt geprüft (kein Friendly
    // Fire — Kugeln sind nur friendly oder feindlich, nie pilotspezifisch)
    this._collidePlayer(this.player);
    this._collidePlayer(this.player2);
  }

  // Kollisionen eines einzelnen Piloten: Schild-Abprall, feindliche Kugeln,
  // Ramm-Schaden, Pickups. Tote Piloten sind übersprungen.
  _collidePlayer(p) {
    if (!p || p.dead) return;
    const bullets = this.bullets;
    const enemies = this.enemies;
    const boss = this.boss;
    const pInv = p.invuln <= 0;

    // Aktive türkise Blase: Kugeln abprallen, Ramm-Gegner entladen sich
    this._shieldCollide(p);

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
          this._hitRumble(hp0, p);
          if (p.invuln > 0) return; // nach Treffer kurz unverwundbar
        }
      }
    }

    // Gegner-Körper vs. Spieler (Ramm-Schaden) — türkise Blase frisst den Kontakt
    if (p.shieldT <= 0 && p.invuln <= 0) {
      for (let j = 0; j < enemies.length; j++) {
        const e = enemies[j];
        if (e.dead) continue;
        if (circleHit(e.x, e.y, e.r * 0.9, p.x, p.y, p.r * 0.8)) {
          this.hitEnemy(e, 4, true);
          const hp0 = p.hp;
          p.damage(CONFIG.CONTACT_DAMAGE, this);
          this._hitRumble(hp0, p);
          if (p.invuln > 0) return;
        }
      }
      if (boss && !boss.dead && !boss.dying && !boss.entering &&
          circleHit(boss.x, boss.y, boss.r * 0.85, p.x, p.y, p.r * 0.8)) {
        const hp0 = p.hp;
        p.damage(CONFIG.CONTACT_DAMAGE + 1, this);
        this._hitRumble(hp0, p);
      }
    }

    // Pickups einsammeln (immer, auch bei Unverwundbarkeit; 2P: wer sie
    // zuerst berührt, bekommt die Beute)
    for (let i = 0; i < this.pickups.length; i++) {
      const pk = this.pickups[i];
      if (pk.dead) continue;
      if (circleHit(pk.x, pk.y, pk.r + 6, p.x, p.y, p.r + 4)) {
        pk.dead = true;
        this._applyPickup(pk, p);
      }
    }
  }

  /* ---------- Zeichnen ---------- */
  _draw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, CONFIG.W, CONFIG.H);
    // Tipp-Flächen des Seiten-HUDs werden von _drawHUD neu vergeben — in
    // Menüs/Shop/Game-Over bleibt sie damit null (kein HUD, keine HUD-Tipps)
    this.input.hudZones = null;
    this.background.draw(ctx);

    // Welt mit Shake
    ctx.save();
    if (this.shakeMag > 0.2) {
      ctx.translate(rand(-1, 1) * this.shakeMag * 0.5, rand(-1, 1) * this.shakeMag * 0.5);
    }

    for (let i = 0; i < this.pickups.length; i++) this.pickups[i].draw(ctx);
    for (let i = 0; i < this.enemies.length; i++) this.enemies[i].draw(ctx);
    if (this.boss) this.boss.draw(ctx);
    // Wingmen (2P: max. einer pro Pilot)
    for (const wm of this.wingmen) {
      if (this.state !== 'menu') wm.draw(ctx);
    }
    // Laserstrahlen brennen über Gegnern/Boss, hinter Jets & Partikel
    if (this.state !== 'menu') {
      for (const p of [this.player, this.player2]) {
        if (p && !p.dead && p.laserT > 0) this._drawLaser(ctx, p);
      }
      if (this.player) this.player.draw(ctx);
      if (this.player2) this.player2.draw(ctx);
      // Mündungs-Glühen liegt über den Jets — der Strahl kommt aus der Bugspitze
      for (const p of [this.player, this.player2]) {
        if (p && !p.dead && p.laserT > 0) this._drawLaserMuzzle(ctx, p);
      }
      // Türkise Schildblasen schließen wie eine Blase um die Jets
      for (const p of [this.player, this.player2]) {
        if (p && !p.dead && p.shieldT > 0) this._drawShield(ctx, p);
      }
    }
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

    // --- 2P: P2-Statusbox oben Mitte (zwischen SCORE- und WELLE-Box) ---
    if (this.twoPlayer && this.player2) {
      const p2 = this.player2;
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(184, 8, 142, 44);
      ctx.font = '700 12px "Courier New", monospace';
      ctx.fillStyle = '#ffd9a0';
      ctx.fillText('P2', 190, 12);
      ctx.font = '700 11px "Courier New", monospace';
      ctx.fillStyle = '#9ff';
      ctx.fillText('WAFFE ' + p2.weaponLevel + '/6', 214, 13);
      // HP-Balken
      const f2 = clamp(p2.hp / p2.maxHp, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(190, 30, 88, 8);
      ctx.fillStyle = f2 > 0.5 ? '#49f7a1' : (f2 > 0.25 ? '#ffd23f' : '#ff5d5d');
      ctx.fillRect(190, 30, 88 * f2, 8);
    }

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
      // Leben als kleine Schiffe (gemeinsamer Team-Pool; Anzeige begrenzt)
      for (let i = 0; i < Math.min(this.lives, 8); i++) {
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

      // --- unten rechts: Waffe ---
      ctx.textAlign = 'right';
      ctx.font = '700 12px "Courier New", monospace';
      ctx.fillStyle = '#9ff';
      ctx.fillText('WAFFE ' + p.weaponLevel + '/6', CONFIG.W - 16, by - 26);
    }

    // --- Seiten-HUD: Bomben / Laser / Schild als runde Touch-Knöpfe ---
    // 1P: links; 2P: je Pilot eine Knopf-Säule (P1 links, P2 rechts). Jeder
    // Knopf ist zugleich Tipp-Fläche (Input.hudZones): ein kurzer Touch
    // darauf startet die passende Aktion (nur Touch, ausgewertet in
    // input.js)
    let sideZones;
    if (this.twoPlayer && this.player2) {
      sideZones = this._drawSideHud(ctx, this.player, 10, 'P1', false)
        .concat(this._drawSideHud(ctx, this.player2, CONFIG.W - 58, 'P2', true));
    } else {
      sideZones = this._drawSideHud(ctx, this.player, 10, '', false);
    }
    this.input.hudZones = sideZones;

    // --- Effekte-Timer (Schild / Laser / Wingman) ---
    // 1P: gestapelt unten Mitte; 2P: je eine Spalte pro Pilot (P1 links,
    // P2 rechts), mit Pilot-Kennung im Label
    if (this.twoPlayer) {
      this._drawPilotTimers(ctx, this.player, CONFIG.W / 4, 'P1 ');
      this._drawPilotTimers(ctx, this.player2, CONFIG.W * 0.75, 'P2 ');
    } else {
      this._drawPilotTimers(ctx, this.player, CONFIG.W / 2, '');
    }

    // --- Boss-HP-Balken ---
    if (this.boss && !this.boss.dead && !this.boss.dying && !this.boss.entering) {
      // 2P: etwas tiefer, damit die P2-Statusbox oben Mitte nicht verdeckt wird
      const bw = 300, bx = (CONFIG.W - bw) / 2, byy = this.twoPlayer ? 74 : 60;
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

  // Seiten-HUD: Pause / Bombe / Laser / Schild als runde, fingergroße
  // Touch-Knöpfe (Durchmesser 48 px) unten am Bildschirmrand — 1P am linken
  // Rand, 2P je Pilot eine Spalte links/rechts (der Pause-Knopf sitzt in 2P
  // nur über der linken Spalte, Pause ist global). Belegte Slots leuchten
  // farbig, eine aktive Wirkung pulsiert, ein gedrückter Knopf sunkt farbig
  // ein. Zurückgegeben werden die Tipp-Flächen der Knöpfe (Touch auf dem
  // Handy: ein kurzer Tipp auf einen Knopf startet die passende Aktion).
  _drawSideHud(ctx, p, x, label, isP2) {
    if (!p) return [];
    const d = 48, rad = d / 2;   // Knopf-Durchmesser ~ Fingerdruck
    const gap = 10;              // Abstand zwischen zwei Knöpfen
    const labelH = label ? 18 : 0;
    // 2P: Pause-Knopf nur über der linken Spalte — die rechte bleibt bei
    // drei Knöpfen, so bleiben die Bomben-Reihen beider Spalten auf gleicher
    // Höhe (die Zusatzreihe der linken Spalte gleicht den Höhenunterschied aus)
    const nRows = isP2 ? 3 : 4;
    const h = nRows * d + (nRows - 1) * gap + labelH;
    // Unten mit Abstand verankert: Die Knöpfe bleiben über den Effekt-
    // Timern (Schild-Balken beginnt bei H-78), damit nichts überlappt —
    // besonders nicht in 2P, wo die Timer-Spalten bis in die HUD-Ecken
    // reichen
    const y0 = CONFIG.H - h - 86;
    const cx = x + rad;          // Mittelpunkt der Knopfsäule
    const keyPrefix = isP2 ? 'p2' : 'p1';
    ctx.save();
    if (p.dead) ctx.globalAlpha = 0.45;
    let ty = y0;
    if (label) {
      ctx.font = '700 10px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#ffd9a0';
      ctx.fillText(label, cx, ty);
      ty += labelH;
    }
    const cap = CONFIG.PICKUP_SLOTS;
    const rows = [];
    // Pause-Knopf zuerst (nur über der linken Spalte): öffnet das Pause-
    // Menü — dort gibt es den „WEITER"-Knopf zum Fortsetzen
    if (!isP2) {
      rows.push({ pause: true, icon: 'pause', key: 'pause', color: '#c9d6ee', active: false });
    }
    rows.push(
      { n: p.bombs,       color: '#ff9d5d',           icon: 'bomb',   key: 'bomb',   active: false },
      { n: p.laserSlots,  color: CONFIG.LASER_COLOR,  icon: 'laser',  key: 'laser',  active: p.laserT > 0 },
      { n: p.shieldSlots, color: CONFIG.SHIELD_COLOR, icon: 'shield', key: 'shield', active: p.shieldT > 0 },
    );
    // Aktions-Methoden pro Zeile — passen exakt zu rows (2P: rechte Spalte
    // ohne Pause-Knopf); die Methoden prüfen selbst, ob Pilot, Slots und
    // Status passen (pause() wartet zusätzlich auf den State 'playing')
    const acts = isP2
      ? [this.useBomb2, this.useLaser2, this.useShield2]
      : [this.pause, this.useBomb, this.useLaser, this.useShield];
    const zones = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const cy = ty + i * (d + gap) + rad;
      const key = keyPrefix + '-' + r.key;
      // gedrückter Knopf (Touch liegt ihm noch auf): input.js sammelt die
      // aktiven Keys in pressedHud — der Knopf sunkt sichtbar ein
      const pressed = this.input.pressedHud.has(key);
      const rr = pressed ? rad - 2 : rad;
      // aktive Wirkung: pulsierender Glow hinter dem Knopf
      if (r.active) {
        const pulse = 0.5 + 0.5 * Math.sin(p.t * 7);
        glowCircle(ctx, cx, cy, rad + 5, r.color, 0.20 + 0.18 * pulse);
      }
      // Knopf-Scheibe: dunkler Kreis, farbiger Rand wenn Slots vorhanden
      // (der Pause-Knopf hat immer seinen eigenen hellen Rand); gedrückt
      // mit farbigem Kern und kräftigerem Rand
      ctx.beginPath();
      ctx.arc(cx, cy, rr, 0, TAU);
      ctx.fillStyle = 'rgba(6,10,22,0.55)';
      ctx.fill();
      if (pressed) {
        ctx.save();
        ctx.globalAlpha = 0.30;
        ctx.fillStyle = r.color;
        ctx.fill();
        ctx.restore();
      }
      ctx.strokeStyle = (r.pause || r.n > 0) ? r.color : 'rgba(255,255,255,0.30)';
      ctx.lineWidth = pressed ? 2.5 : 1.5;
      ctx.stroke();
      // Symbol (etwas größer gezeichnet, beim Pause-Knopf mittig) + bei den
      // Aktions-Knöpfen der Slot-Zählstand darunter
      ctx.save();
      ctx.translate(cx, r.pause ? cy : cy - 6);
      ctx.scale(1.5, 1.5);
      this._drawSideHudIcon(ctx, r.icon, 0, 0, r.color, r.pause || r.n > 0);
      ctx.restore();
      if (!r.pause) {
        ctx.font = '700 10px "Courier New", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = r.n > 0 ? r.color : 'rgba(255,255,255,0.35)';
        ctx.fillText(r.n + '/' + cap, cx, cy + 14);
      }
      // Tipp-Fläche des Knopfes (kleiner Polster ringsum); der Callback
      // feuert nur im laufenden Run — input.js wertet den Tipp aus
      const action = acts[i];
      zones.push({
        key: key,
        x: cx - rad - 3, y: cy - rad - 3, w: d + 6, h: d + 6,
        cb: () => { if (this.state === 'playing') action.call(this); },
      });
    }
    ctx.restore();
    return zones;
  }

  // kleine Symbole für das Seiten-HUD: Pause (zwei senkrechte Balken),
  // Bombe (Kugel + Zündschnur), Laser (Säule mit Keil nach oben, wie die
  // In-Game-Lasersäule), Schild (Wappenform)
  _drawSideHudIcon(ctx, kind, cx, cy, color, filled) {
    ctx.save();
    ctx.globalAlpha *= (filled ? 1 : 0.35);
    if (kind === 'pause') {
      // zwei senkrechte Balken — universelles Pause-Zeichen
      ctx.fillStyle = color;
      ctx.fillRect(cx - 6, cy - 7.5, 4, 15);
      ctx.fillRect(cx + 2, cy - 7.5, 4, 15);
    } else if (kind === 'bomb') {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(cx, cy + 1.5, 5.5, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#ffd9a0';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(cx + 3, cy - 3); ctx.lineTo(cx + 6, cy - 7); ctx.stroke();
      if (filled) {
        ctx.fillStyle = '#ffd23f';
        ctx.beginPath(); ctx.arc(cx + 6.5, cy - 7.5, 1.6, 0, TAU); ctx.fill();
      }
    } else if (kind === 'laser') {
      // Schlanker gerader Strahl: gruener Koerper + heller Kern (J3)
      ctx.fillStyle = color;
      ctx.fillRect(cx - 1.8, cy - 8, 3.6, 16);
      ctx.fillStyle = '#d9ffe6';
      ctx.fillRect(cx - 0.6, cy - 8, 1.2, 16);
    } else {
      ctx.beginPath();
      ctx.moveTo(cx, cy - 7.5);
      ctx.lineTo(cx + 6.5, cy - 5);
      ctx.lineTo(cx + 6.5, cy + 0.5);
      ctx.quadraticCurveTo(cx + 6.5, cy + 5.5, cx, cy + 8);
      ctx.quadraticCurveTo(cx - 6.5, cy + 5.5, cx - 6.5, cy + 0.5);
      ctx.lineTo(cx - 6.5, cy - 5);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    }
    ctx.restore();
  }

  // Effekte-Timer eines Piloten (Schild oben, Laser Mitte, Wingman unten),
  // horizontal um cx zentriert; tag = 'P1 '/'P2 ' im 2P-Modus, '' in 1P
  _drawPilotTimers(ctx, p, cx, tag) {
    if (!p || p.dead) return;
    // Schild (oben)
    if (p.shieldT > 0) {
      const sfrac = p.shieldT / CONFIG.SHIELD_DURATION;
      const sbw = 128, sbx = cx - sbw / 2, sby = CONFIG.H - 78;
      ctx.fillStyle = 'rgba(64,224,208,0.14)';
      ctx.fillRect(sbx - 1, sby - 1, sbw + 2, 8);
      ctx.fillStyle = CONFIG.SHIELD_COLOR;
      ctx.fillRect(sbx, sby, sbw * sfrac, 6);
      ctx.fillStyle = CONFIG.SHIELD_COLOR;
      ctx.font = '700 11px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(tag + 'SCHILD ' + Math.ceil(p.shieldT) + 's', cx, sby - 15);
    }
    // Laser (Mitte)
    if (p.laserT > 0) {
      const lfrac = clamp(p.laserT / CONFIG.LASER_DURATION, 0, 1);
      const lbw = 128, lbh = 6, lbx = cx - lbw / 2, lby = CONFIG.H - 54;
      ctx.fillStyle = 'rgba(5,10,25,0.65)'; ctx.fillRect(lbx - 1, lby - 1, lbw + 2, lbh + 2);
      ctx.fillStyle = CONFIG.LASER_COLOR; ctx.fillRect(lbx, lby, lbw * lfrac, lbh);
      ctx.strokeStyle = 'rgba(73,255,125,0.55)'; ctx.lineWidth = 1;
      ctx.strokeRect(lbx + 0.5, lby + 0.5, lbw - 1, lbh - 1);
      ctx.font = '700 10px Consolas, monospace'; ctx.textAlign = 'center';
      ctx.fillStyle = CONFIG.LASER_COLOR;
      ctx.fillText(tag + 'LASER ' + Math.ceil(p.laserT) + 's', cx, lby - 14);
    }
    // Wingman (unten) — der eigene Wingman dieses Piloten
    const w = this.wingmen.find(wm => wm.owner === p && !wm.dead && !wm.leaving);
    if (w) {
      const wbw = 128, wbx = cx - wbw / 2, wby = CONFIG.H - 30;
      const wfrac = clamp(w.ttl / CONFIG.WINGMAN_DURATION, 0, 1);
      ctx.textAlign = 'center';
      ctx.font = '700 10px "Courier New", monospace';
      ctx.fillStyle = 'rgba(159,216,255,0.9)';
      ctx.fillText(tag + 'WINGMAN · ' + w.skin.name.toUpperCase(), cx, wby - 13);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(wbx, wby, wbw, 6);
      ctx.fillStyle = wfrac > 0.25 ? '#7df9ff' : '#ffd23f';
      ctx.fillRect(wbx, wby, wbw * wfrac, 6);
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 1;
      ctx.strokeRect(wbx + 0.5, wby + 0.5, wbw - 1, 5);
    }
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