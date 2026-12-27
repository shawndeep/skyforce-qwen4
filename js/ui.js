'use strict';
/* ============================================================
   ui.js — DOM-Overlay-Verwaltung
   Screens ein-/ausblenden, Shop-Liste rendern, Buttons binden.
   Der In-Game-HUD wird separat auf dem Canvas gezeichnet (game.js).
   ============================================================ */

/* ============================================================
   JetPreview — animierte Vorschau im Hauptmenü.
   Stil wie jet-varianten.html: Sternenhimmel-Hintergrund, Jet
   schwebt sanft und neigt sich leicht, Flammen/Gluhen animieren.
   Läuft nur, solange das Hauptmenü sichtbar ist (start/stop
   über showScreen).
   ============================================================ */
class JetPreview {
  constructor(canvas, game) {
    this.cv = canvas;
    this.game = game;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.W = 210;
    /* Hoehe 192: gleiches Mase wie jet-varianten.html (r = H/6, dort 240/40)
       — oben/unten bleibt wie in der Galerie Luft zum Rand */
    this.H = 192;
    this._raf = 0;
    this._stars = [];
    this._starJet = null;   // Merkt, für welchen Jet die Sterne erzeugt wurden
    this._frame = this._frame.bind(this);

    // Scharfe Darstellung auf High-DPI-Displays (CSS-Größe bleibt 210×192)
    if (this.ctx) {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = this.W * dpr;
      canvas.height = this.H * dpr;
      canvas.style.width = this.W + 'px';
      canvas.style.height = this.H + 'px';
      this.ctx.scale(dpr, dpr);
    }
  }

  start() {
    if (!this.ctx || this._raf) return;   // Doppelstart verhindern
    this._raf = requestAnimationFrame(this._frame);
  }

  stop() {
    if (this._raf) {
      cancelAnimationFrame(this._raf);
      this._raf = 0;
    }
  }

  // Deterministische Sterne pro Jet (gleiche Idee wie die Vorlagen-Seite)
  _makeStars(id) {
    let seed = 13;
    for (let i = 0; i < id.length; i++) seed = (seed * 31 + id.charCodeAt(i)) & 0x7fffffff;
    const rnd = () => {
      seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const stars = [];
    for (let s = 0; s < 16; s++) {
      stars.push([rnd() * this.W, rnd() * this.H, rnd() * 1.4 + 0.4, rnd() * 0.45 + 0.25]);
    }
    this._stars = stars;
    this._starJet = id;
  }

  _frame(now) {
    this._raf = requestAnimationFrame(this._frame);
    const ctx = this.ctx;
    if (!ctx) return;

    const t = now / 1000;
    const id = (this.game.save && this.game.save.jet) || 'wildkatze';
    const skin = getJetSkin(id);
    if (this._starJet !== id) this._makeStars(id);

    /* Hintergrund + funkelnde Sterne */
    const bg = ctx.createLinearGradient(0, 0, 0, this.H);
    bg.addColorStop(0, '#0e1730');
    bg.addColorStop(1, '#080b14');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.W, this.H);
    ctx.fillStyle = '#cfe3ff';
    for (let s = 0; s < this._stars.length; s++) {
      const st = this._stars[s];
      ctx.globalAlpha = st[3] * (0.6 + 0.4 * Math.sin(t * 2 + st[0]));
      ctx.fillRect(st[0], st[1], st[2], st[2]);
    }
    ctx.globalAlpha = 1;

    /* Jet: sanftes Schweben + leichte Neigung (wie in den Vorlagen-Karten) */
    ctx.save();
    ctx.translate(this.W / 2, this.H / 2 + 2 + Math.sin(t * 2) * 3);
    ctx.rotate(Math.sin(t * 1.3) * 0.05);
    skin.draw(ctx, 32, t);
    ctx.restore();
  }
}

class UI {
  constructor(game) {
    this.game = game;

    // Screens cachen
    this.screens = {
      menu: document.getElementById('screen-menu'),
      pause: document.getElementById('screen-pause'),
      gameover: document.getElementById('screen-gameover'),
      shop: document.getElementById('screen-shop'),
      records: document.getElementById('screen-records'),
    };

    // Text-Felder
    this.el = {
      menuHiscore: document.getElementById('menu-hiscore'),
      menuCoins: document.getElementById('menu-coins'),
      menuVersion: document.getElementById('menu-version'),
      goScore: document.getElementById('go-score'),
      goHiscore: document.getElementById('go-hiscore'),
      goWave: document.getElementById('go-wave'),
      goCoins: document.getElementById('go-coins'),
      goRecordRow: document.getElementById('go-newrecord-row'),
      goRankRow: document.getElementById('go-rank-row'),
      goRank: document.getElementById('go-rank'),
      goNameRow: document.getElementById('go-name-row'),
      goName: document.getElementById('go-name'),
      goNameStatus: document.getElementById('go-name-status'),
      btnGoNameSave: document.getElementById('btn-go-name-save'),
      goGlobalRow: document.getElementById('go-global-row'),
      btnGoSubmit: document.getElementById('btn-go-submit'),
      goGlobalStatus: document.getElementById('go-global-status'),
      shopCoins: document.getElementById('shop-coins'),
      shopList: document.getElementById('shop-list'),
      recList: document.getElementById('rec-list'),
      recStatus: document.getElementById('rec-status'),
      recTabs: document.getElementById('rec-tabs'),
      recTabLocal: document.getElementById('rec-tab-local'),
      recTabGlobal: document.getElementById('rec-tab-global'),
      recHint: document.getElementById('rec-hint'),
      btnRecClear: document.getElementById('btn-records-clear'),
      btnMute: document.getElementById('btn-mute'),
      btnMuteMenu: document.getElementById('btn-mute-menu'),
      btnCoop: document.getElementById('btn-coop'),
      coopState: document.getElementById('coop-state'),
      btnMusic: document.getElementById('btn-music'),
      btnComms: document.getElementById('btn-comms'),
      btnCommsPause: document.getElementById('btn-comms-pause'),
      jetName: document.getElementById('jet-name'),
      jetDesc: document.getElementById('jet-desc'),
      jetSelect: document.getElementById('jet-select'),
      clScreen: document.getElementById('screen-changelog'),
      clTitle: document.getElementById('changelog-title'),
      clSub: document.getElementById('changelog-sub'),
      clList: document.getElementById('changelog-list'),
    };

    // Animierte Jet-Vorschau im Hauptmenü
    this.jetPreview = new JetPreview(document.getElementById('jet-preview'), game);
    if (this.screens.menu && !this.screens.menu.classList.contains('hidden')) {
      this.jetPreview.start();
    }

    // Tastaturnavigation (↑/↓) in allen Overlay-Menüs (Hauptmenü, Pause,
    // Shop). Die navigierbaren Elemente werden pro Screen neu ermittelt
    // (siehe _refreshNavItems); _navFocus = Index, -1 = nichts markiert.
    this._navScreen = null;
    this._navItems = [];
    this._navFocus = -1;

    // Loesch-Bestaetigung der Bestenliste: nach dem ersten Klick auf
    // "BESTENLISTE LOESCHEN" ist der Button "scharfgeschaltet" (armed) und
    // loescht erst der zweite Klick; _recClearTimer nimmt das nach 5 s zurueck
    this._recClearArm = false;
    this._recClearTimer = 0;

    // Rang des letzten Game Overs in der Bestenliste (0 = nicht in den
    // Top 10) — bestimmt, ob die Namens-Zeile angeboten wird und auf
    // welchen Eintrag der Name angewendet wird
    this._goRank = 0;
    // State der globalen Einreichung am Game Over: der einzureichende
    // Eintrag, ob laeuft gerade ein Submit und das Ergebnis (null = offen)
    this._goEntry = null;
    this._goSubmitBusy = false;
    this._goResult = null;

    // Bestenliste: aktiver Reiter ('local'/'global') + Daten der globalen
    // Liste (Ladezustand, Fehlermeldung, Einträge)
    this._recTab = 'local';
    this._globalList = [];
    this._globalLoading = false;
    this._globalError = '';

    // "Was ist neu?"-Popup (js/changelog.js): modal ueber dem Hauptmenü.
    // Solange es offen ist, blockiert es die Spielsteuerung (game.js
    // _bindInput); geschlossen wird per Button, Enter/Leer, Esc oder
    // Klick auf den Hintergrund
    this.changelogOpen = false;

    this._bindButtons();
    // Reiter + Hinweistext der Bestenliste passend zur API-Konfiguration setzen
    this._syncRecTabs();

    // Game-Over-Namensfeld: Enter speichert den Namen sofort (mit
    // Statusmeldung). Gibt es keinen lokalen Top-10-Platz, die Zeile
    // ist aber trotzdem sichtbar (globale Einreichung moeglich),
    // reicht Enter den Score direkt global ein. Escape gibt den Fokus
    // frei. Die globale Tastatursteuerung (input.js) laesst
    // Text-Felder in Ruhe.
    if (this.el.goName) {
      this.el.goName.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (this._goNameVisible()) this._saveGoName(false);
          else this._submitGlobal();
        }
        else if (e.key === 'Escape') { e.preventDefault(); this.el.goName.blur(); }
      });
    }

    // Hauptmenü ist beim Laden schon sichtbar (index.html): Nav-Zustand
    // initialisieren und die erste Position markieren, damit sofort ein
    // heller Button zu sehen ist (start() der Vorschau ist idempotent).
    if (this.screens.menu && !this.screens.menu.classList.contains('hidden')) {
      this.showScreen('menu');
    }
  }

  _bindButtons() {
    const g = this.game;
    // silent = kein Klick-Sound (der Jet-Wechsel bringt seinen eigenen Sound mit)
    const on = (id, fn, silent) => {
      const b = document.getElementById(id);
      if (!b) return;
      b.addEventListener('click', (e) => {
        e.preventDefault();
        if (!silent) SoundFX.click();
        // Mausklick setzt auch die Tastatur-Auswahl (↑/↓ setzt dort fort)
        this._syncNavTo(b);
        fn();
      });
    };
    on('btn-start', () => g.startRun());
    // 2-Spieler-Modus (nur Hauptmenü): Label zeigt AN/AUS des laufenden States
    on('btn-coop', () => g.toggleTwoPlayer());
    // Verlassen des Game-Over-Screens: Namen still speichern, damit die
    // Eintragung nicht verloren geht (leer = Name bleibt leer/anonym)
    on('btn-retry', () => { this._flushGoName(); g.startRun(); });
    on('btn-shop-menu', () => g.openShop('menu'));
    on('btn-records-menu', () => g.openRecords());
    on('btn-shop-pause', () => g.openShop('pause'));
    on('btn-shop-go', () => { this._flushGoName(); g.openShop('gameover'); });
    on('btn-shop-close', () => g.closeShop());
    on('btn-records-clear', () => this._clearRecords());
    on('btn-records-close', () => g.closeRecords());
    // Bestenliste-Reiter LOKAL/GLOBAL (nur sichtbar, wenn API gesetzt)
    on('rec-tab-local', () => this._setRecTab('local'));
    on('rec-tab-global', () => {
      // Aktiven GLOBAL-Tab erneut klicken laedt die Liste neu
      // (z. B. nach einem Ladefehler); sonst einfach wechseln
      if (this._recTab === 'global') this._loadGlobal();
      else this._setRecTab('global');
    });
    on('btn-resume', () => g.resume());
    on('btn-quit', () => g.quitToMenu());
    on('btn-menu-go', () => { this._flushGoName(); g.quitToMenu(); });
    on('btn-go-name-save', () => this._saveGoName(false));
    // Score global einreichen (Zeile nur sichtbar, wenn API gesetzt ist)
    on('btn-go-submit', () => this._submitGlobal());
    on('btn-mute', () => g.toggleMute());
    on('btn-mute-menu', () => g.toggleMute());
    on('btn-music', () => g.cycleMusicTrack());
    on('btn-comms', () => g.toggleComms());
    // Ansage-Schalter auch im Pause-Menü (der Musik-Wechsel lebt nur im Hauptmenü)
    on('btn-comms-pause', () => g.toggleComms());
    on('jet-prev', () => g.cycleJet(-1), true);
    on('jet-next', () => g.cycleJet(1), true);
    on('btn-changelog-close', () => g.dismissChangelog());
    // Klick auf den Hintergrund ausserhalb des Panels schließt das
    // Changelog-Popup — im Panel scrollen schließt nicht versehentlich
    if (this.el.clScreen) {
      this.el.clScreen.addEventListener('click', (e) => {
        if (e.target === this.el.clScreen) g.dismissChangelog();
      });
    }
  }

  /* ---------- Screens ---------- */
  // name: 'menu' | 'pause' | 'gameover' | 'shop' | 'records' | null (kein Overlay)
  showScreen(name) {
    for (const key in this.screens) {
      const el = this.screens[key];
      if (!el) continue;
      if (key === name) el.classList.remove('hidden');
      else el.classList.add('hidden');
    }
    // Auswahl des vorherigen Screens zurücksetzen (dessen Markierung löschen)
    this._navFocus = -1;
    this._paintNavFocus();
    // Neues Screen ermitteln und die erste Position direkt markieren,
    // damit sofort ein hervorgehobener Eintrag sichtbar ist (im Shop:
    // die erste Zeile „Feuerkraft"; der Index bleibt beim Weiterkauf
    // via renderShop() auf derselben Zeile)
    this._navScreen = name;
    this._refreshNavItems();
    this._navFocus = name ? 0 : -1;
    this._paintNavFocus();
    // Die Jet-Vorschau animiert nur, solange das Hauptmenü sichtbar ist
    if (this.jetPreview) {
      if (name === 'menu') this.jetPreview.start();
      else this.jetPreview.stop();
    }
  }

  refreshMenu() {
    const s = this.game.save;
    if (this.el.menuHiscore) this.el.menuHiscore.textContent = formatScore(s.hiscore || 0);
    if (this.el.menuCoins) this.el.menuCoins.textContent = String(s.coins || 0);
    if (this.el.menuVersion) this.el.menuVersion.textContent = gameVersionLabel();
  }

  showGameOver(result) {
    // result: { score, wave, coinsEarned, newRecord, rank, entry }
    if (this.el.goScore) this.el.goScore.textContent = formatScore(result.score);
    if (this.el.goHiscore) this.el.goHiscore.textContent = formatScore(this.game.save.hiscore || 0);
    if (this.el.goWave) this.el.goWave.textContent = String(result.wave);
    if (this.el.goCoins) this.el.goCoins.textContent = '+' + result.coinsEarned;
    if (this.el.goRecordRow) this.el.goRecordRow.style.display = result.newRecord ? '' : 'none';
    // Rang in der lokalen Bestenliste (0 = nicht in den Top 10)
    if (this.el.goRankRow) {
      const rank = result.rank || 0;
      this.el.goRankRow.style.display = rank ? '' : 'none';
      if (this.el.goRank) {
        this.el.goRank.textContent = rank ? '#' + rank : '';
      }
    }
    // Eintrag fuer die globale Einreichung merken (null = nichts);
    // Submit-Zustand des Previous Runs verwerfen
    this._goEntry = result.entry || null;
    this._goSubmitBusy = false;
    this._goResult = null;
    // Namens-Zeile anbieten, wenn ein Run in den Top 10 kommt ODER global
    // eingereicht werden kann (der Name soll zur Einreichung mitgegeben
    // werden koennen). Der lokale "Name speichern"-Button bleibt an den
    // Top-10-Platz gebunden. Vorbelegung = letzter verwendeter Name
    // (save.name); leer uebernehmen ist erlaubt und faerbt den Eintrag
    // anonym ("—")
    this._goRank = result.rank || 0;
    const globalOk = Leaderboard.available() && result.score > 0;
    const nameVisible = (this._goRank > 0) || globalOk;
    if (this.el.goNameRow) this.el.goNameRow.style.display = nameVisible ? '' : 'none';
    if (this.el.btnGoNameSave) this.el.btnGoNameSave.style.display = (this._goRank > 0) ? '' : 'none';
    if (this.el.goGlobalRow) this.el.goGlobalRow.style.display = globalOk ? '' : 'none';
    if (this.el.btnGoSubmit) {
      this.el.btnGoSubmit.disabled = false;
      this.el.btnGoSubmit.textContent = 'GLOBAL EINREICHEN';
    }
    if (this.el.goName) this.el.goName.value = (this.game.save && this.game.save.name) || '';
    this._goNameStatus('', null);
    this._goGlobalStatus('', null);
    this.showScreen('gameover');
    // Namensfeld direkt fokussieren, damit sofort getippt werden kann
    if (nameVisible && this.el.goName) {
      try { this.el.goName.focus(); } catch (e) { /* Fokus ist nur Komfort */ }
    }
  }

  /* ---------- Game-Over-Name (Bestenlisten-Eintrag) ---------- */
  // Ist die Namens-Zeile gerade sichtbar (Rank > 0 und Elemente da)?
  _goNameVisible() {
    return !!(this._goRank > 0 && this.el.goNameRow &&
      this.el.goNameRow.style.display !== 'none');
  }

  // Statuszeile unter dem Namensfeld (gruen = ok / gelb = Warnung)
  _goNameStatus(msg, kind) {
    const el = this.el.goNameStatus;
    if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('ok', kind === 'ok');
    el.classList.toggle('warn', kind === 'warn');
  }

  // Namen fuer den Eintrag auf aktuellem Rang eintragen und speichern.
  // Der Eintrag waehrend Game Over stabil (die Liste aendert sich hier
  // nicht), daher gezieltes Update an Index rank-1 statt Re-Sortierung.
  // still = true: ohne Statusmeldung (beim Verlassen des Screens).
  // Leerer Name bleibt zulaessig — der Eintrag ist dann anonym („—").
  _saveGoName(still) {
    if (!this._goNameVisible()) return;
    const scores = (this.game.save && this.game.save.scores) || [];
    const e = scores[this._goRank - 1];
    if (!e) return;
    const name = cleanPlayerName(this.el.goName ? this.el.goName.value : '');
    e.n = name;
    // Letzten Namen merken — kuenftige Einträge bekommen ihn vorbelegt
    this.game.save.name = name;
    Storage.set(CONFIG.SAVE_KEY, this.game.save);
    if (!still) {
      this._goNameStatus(name ? 'Name gespeichert — danke!' : 'Gespeichert (anonym).', 'ok');
    }
  }

  // Stilles Speichern, wenn der Game-Over-Screen verlassen wird
  // (NOCHMAL / UPGRADES / Zum Menu) — die Eintragung geht nicht verloren
  _flushGoName() {
    if (this._goNameVisible()) this._saveGoName(true);
  }

  /* ---------- Globale Einreichung (Bestenlisten-Server) ---------- */
  // Ist die Einreichungs-Zeile gerade sichtbar (API gesetzt + Elemente da)?
  _goGlobalVisible() {
    return !!(Leaderboard.available() && this.el.goGlobalRow &&
      this.el.goGlobalRow.style.display !== 'none');
  }

  // Statuszeile unter dem Einreich-Button (gruen = ok / gelb = Warnung)
  _goGlobalStatus(msg, kind) {
    const el = this.el.goGlobalStatus;
    if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('ok', kind === 'ok');
    el.classList.toggle('warn', kind === 'warn');
  }

  // Score des aktuellen Runs in die globale Top-100-Liste einreichen.
  // Guards: keine API / Submit laeuft schon / in diesem Run schon
  // eingereicht -> No-op. Der Name kommt frisch aus dem Feld (das
  // lokale Speichern ist nicht noetig); leere Namen speichert der
  // Server als "Anonym".
  _submitGlobal() {
    if (!Leaderboard.available() || this._goSubmitBusy || this._goResult) return;
    const entry = this._goEntry;
    if (!entry || !(entry.s > 0)) return;
    const name = cleanPlayerName(this.el.goName ? this.el.goName.value : '');
    this._goSubmitBusy = true;
    if (this.el.btnGoSubmit) {
      this.el.btnGoSubmit.disabled = true;
      this.el.btnGoSubmit.textContent = 'WIRD EINGEREICHT…';
    }
    this._goGlobalStatus('', null);
    Leaderboard.submit({ s: entry.s, w: entry.w, j: entry.j, d: entry.d, n: name })
      .then((res) => {
        this._goSubmitBusy = false;
        this._goResult = res || {};
        // Eingegebenen Namen fuer kuenftige Runs merken (der lokale
        // Eintrag bleibt dabei, wie er ist — auch anonym)
        if (name) {
          this.game.save.name = name;
          Storage.set(CONFIG.SAVE_KEY, this.game.save);
        }
        if (this.el.btnGoSubmit) {
          this.el.btnGoSubmit.disabled = true;
          this.el.btnGoSubmit.textContent = 'EINGEREICHT';
        }
        const r = this._goResult;
        if (r.dup) this._goGlobalStatus('Bereits in der Liste — Platz #' + (r.rank || 0) + '.', 'ok');
        else if (r.rank > 0) this._goGlobalStatus('Eingereicht — Platz #' + r.rank + ' der Weltenliste.', 'ok');
        else this._goGlobalStatus('Eingereicht — leider nicht in den Top 100.', 'ok');
      })
      .catch((err) => {
        this._goSubmitBusy = false;
        // Button wieder freigeben — ein erneuter Versuch ist erlaubt
        if (this.el.btnGoSubmit) {
          this.el.btnGoSubmit.disabled = false;
          this.el.btnGoSubmit.textContent = 'GLOBAL EINREICHEN';
        }
        this._goGlobalStatus((err && err.message) || 'Einreichung fehlgeschlagen.', 'warn');
      });
  }

  // Label der Ton-Buttons (Hauptmenü + Pause)
  setMuteLabel() {
    const text = SoundFX.muted ? 'Ton: aus' : 'Ton: an';
    if (this.el.btnMute) this.el.btnMute.textContent = text;
    if (this.el.btnMuteMenu) this.el.btnMuteMenu.textContent = text;
  }

  // Label des 2-Spieler-Buttons (Hauptmenü): nur der State-Teil hinter
  // "2 SPIELER:" wechselt — AN/AUS
  setCoopLabel() {
    const text = this.game.twoPlayer ? 'AN' : 'AUS';
    if (this.el.coopState) this.el.coopState.textContent = text;
  }

  // Label des Musik-Buttons (nur Hauptmenü — in der Pause entfällt er):
  // zeigt den Track, der gerade läuft (Playlist-Position oder Unterbrechung)
  setMusicLabel() {
    const key = SoundFX._track || 'startintro';
    const def = MUSIC_TRACKS[key];
    const name = (def && def.name) ? def.name : key;
    const text = 'Musik: ' + name;
    if (this.el.btnMusic) this.el.btnMusic.textContent = text;
  }

  // Label der Ansagen-Buttons (AN / AUS), Menü + Pause
  setCommsLabel() {
    const text = 'Ansage: ' + (SoundFX.commsOn ? 'An' : 'Aus');
    if (this.el.btnComms) this.el.btnComms.textContent = text;
    if (this.el.btnCommsPause) this.el.btnCommsPause.textContent = text;
  }

  // Jet-Anzeige im Hauptmenü: Name + Kurzbeschreibung des gewählten Jets
  // (die animierte Vorschau liest game.save.jet selbst — nur Text hier).
  // Gesperrte Jet: .locked-Klasse auf .jet-select → CSS graut die Vorschau
  // aus und blendet das „noch nicht verfügbar“-Banner ein (wie in
  // jet-varianten.html)
  setJetInfo() {
    const id = this.game.save.jet;
    const skin = getJetSkin(id);
    if (this.el.jetName) this.el.jetName.textContent = skin.name;
    if (this.el.jetDesc) this.el.jetDesc.textContent = skin.desc;
    if (this.el.jetSelect) this.el.jetSelect.classList.toggle('locked', !isJetUnlocked(id));
  }

  /* ---------- Tastaturnavigation (↑/↓) in den Overlay-Menüs ---------- */
  // Navigierbare Elemente des aktiven Screens ermitteln:
  // Menü/Pause/Game-Over = Buttons in Panel-Reihenfolge (im Menü zusätzlich
  // die Jet-Wahl als eigener Punkt), Shop = Upgrade-Zeilen.
  _refreshNavItems() {
    let ids = [];
    if (this._navScreen === 'menu') ids = ['btn-start', 'btn-coop', 'btn-shop-menu', 'btn-records-menu', 'btn-music', 'btn-mute-menu', 'btn-comms', 'jet-select'];
    else if (this._navScreen === 'pause') ids = ['btn-resume', 'btn-shop-pause', 'btn-comms-pause', 'btn-mute', 'btn-quit'];
    else if (this._navScreen === 'gameover') {
      ids = ['btn-retry', 'btn-shop-go', 'btn-menu-go'];
      // „Name speichern" nur navigierbar, solange die Namens-Zeile sichtbar ist
      if (this._goNameVisible()) ids.unshift('btn-go-name-save');
      // Globale Einreichung nur, wenn ihre Zeile sichtbar ist (API gesetzt)
      if (this._goGlobalVisible()) ids.unshift('btn-go-submit');
    }
    else if (this._navScreen === 'records') {
      ids = ['btn-records-close'];
      // Loesch-Button gibt es nur auf dem lokalen Tab
      if (this._recTab === 'local') ids.unshift('btn-records-clear');
      // Reiter nur navigierbar, wenn sie auch sichtbar sind (API gesetzt)
      if (this.el.recTabs && this.el.recTabs.style.display !== 'none') {
        ids.unshift('rec-tab-global');
        ids.unshift('rec-tab-local');
      }
    }
    let items;
    if (ids.length) {
      items = ids.map((id) => document.getElementById(id)).filter(Boolean);
    } else if (this._navScreen === 'shop' && this.el.shopList) {
      items = Array.prototype.slice.call(this.el.shopList.querySelectorAll('.upg'));
    } else {
      items = [];
    }
    this._navItems = items;
  }

  // Auswahl hoch/runter wandern (mit Umbruch). Initially markiert ist
  // nichts: der erste ↓ wählt den ersten Eintrag, der erste ↑ den letzten.
  navMove(dir) {
    this._refreshNavItems();
    const n = this._navItems.length;
    if (!n) return;
    if (this._navFocus < 0) this._navFocus = (dir > 0) ? 0 : n - 1;
    else this._navFocus = (this._navFocus + dir + n) % n;
    this._paintNavFocus();
    SoundFX.click();
  }

  // Fokussierten Eintrag auslösen (Enter/Leertaste): Buttons direkt,
  // Shop-Zeilen über den Kauf-Button darin. false = keine Auswahl.
  // Die Jet-Wahl ist bewusst ein No-op: der Jet wechselt nur mit ←/→.
  navActivate() {
    this._refreshNavItems();
    const el = (this._navFocus >= 0) ? this._navItems[this._navFocus] : null;
    if (!el) return false;
    if (el.id === 'jet-select') return true;   // bewusst konsumieren: weder Start noch Jet-Wechsel
    const btn = (el.tagName === 'BUTTON') ? el : el.querySelector('button');
    if (btn && !btn.disabled) btn.click();
    return true;
  }

  // Ist der markierte Navigations-Punkt das Element mit dieser ID?
  // (z. B. 'jet-select' — ←/→ wechseln den Jet nur bei markierter Jet-Wahl)
  isNavOn(id) {
    if (this._navFocus < 0) return false;
    const el = this._navItems[this._navFocus];
    return !!el && el.id === id;
  }

  // Mausklick setzt die Tastatur-Auswahl auf das angeklickte Element
  // (Kauf-Buttons im Shop gehören zu ihrer .upg-Zeile, Jet-Pfeile zum
  // .jet-select-Bereich)
  _syncNavTo(el) {
    this._refreshNavItems();
    const zone = el.closest ? (el.closest('.upg') || el.closest('.jet-select')) : null;
    const idx = this._navItems.indexOf(zone || el);
    if (idx >= 0) { this._navFocus = idx; this._paintNavFocus(); }
  }

  _paintNavFocus() {
    for (let i = 0; i < this._navItems.length; i++) {
      const el = this._navItems[i];
      const on = (i === this._navFocus);
      // Buttons: Glow-Ring; Shop-Zeilen: Ring um die ganze Zeile
      if (el.classList.contains('upg')) el.classList.toggle('kb-row-focus', on);
      else el.classList.toggle('kb-focus', on);
      // Bei scrollbaren Panels (kleine Fensterhöhen) die markierte
      // Position sichtbar halten — 'nearest' sprangt nie unnötig
      if (on && el.scrollIntoView) {
        try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
      }
    }
  }

  /* ---------- Changelog-Popup ("Was ist neu?") ---------- */
  // entries: neueste zuerst, { v, d, m } aus GAME_CHANGELOG
  // (js/changelog.js, auto-generiert aus der Git-Historie); firstRun = es
  // gibt noch keine gemerkte save.lastVersion (erster Start seit
  // Einfuehrung des Popups) — dann wird nur die aktuelle Version gezeigt
  // statt „seit Version X“
  showChangelog(entries, sinceVersion, firstRun) {
    const el = this.el;
    if (!el.clScreen || !el.clList) return;
    const top = entries.length ? entries[0].v : GAME_VERSION;
    if (el.clTitle) el.clTitle.textContent = firstRun ? 'WAS IST NEU' : 'NEUE ÄNDERUNGEN';
    if (el.clSub) {
      el.clSub.textContent = firstRun
        ? 'Version ' + top + ' — die neuesten Änderungen'
        : 'Seit Version ' + sinceVersion + ' bis ' + top;
    }
    el.clList.innerHTML = '';
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const row = document.createElement('div');
      row.className = 'cl-row' + (i === 0 ? ' latest' : '');

      // Zeile 1: Versions-Schild + Datum
      const head = document.createElement('div');
      head.className = 'cl-head';
      const ver = document.createElement('span');
      ver.className = 'cl-ver';
      ver.textContent = 'v' + e.v;
      head.appendChild(ver);
      if (e.d) {
        const date = document.createElement('span');
        date.className = 'cl-date';
        date.textContent = e.d;
        head.appendChild(date);
      }

      // Zeile 2: die Commit-Meldung
      const msg = document.createElement('div');
      msg.className = 'cl-msg';
      msg.textContent = e.m || '';

      row.appendChild(head);
      row.appendChild(msg);
      el.clList.appendChild(row);
    }
    this.changelogOpen = true;
    el.clScreen.classList.remove('hidden');
  }

  closeChangelog() {
    this.changelogOpen = false;
    if (this.el.clScreen) this.el.clScreen.classList.add('hidden');
  }

  /* ---------- Shop ---------- */
  renderShop() {
    const g = this.game;
    const up = g.upgrades;
    if (this.el.shopCoins) this.el.shopCoins.textContent = String(g.save.coins || 0);
    const list = this.el.shopList;
    if (!list) return;
    list.innerHTML = '';

    for (const d of UPGRADE_DEFS) {
      const lv = up.level(d.id);
      const maxed = lv >= d.max;
      const cost = up.costFor(d.id);
      const affordable = g.save.coins >= cost;

      const row = document.createElement('div');
      row.className = 'upg';

      const icon = document.createElement('div');
      icon.className = 'upg-icon';
      icon.textContent = d.icon;

      const info = document.createElement('div');
      info.className = 'upg-info';
      const name = document.createElement('div');
      name.className = 'upg-name';
      name.textContent = d.name + (lv > 0 ? ' · Stufe ' + lv : '');
      const desc = document.createElement('div');
      desc.className = 'upg-desc';
      desc.textContent = d.desc;
      const pips = document.createElement('div');
      pips.className = 'upg-pips';
      for (let i = 0; i < d.max; i++) {
        const pip = document.createElement('span');
        pip.className = 'pip' + (i < lv ? ' on' : '');
        pips.appendChild(pip);
      }
      info.appendChild(name);
      info.appendChild(desc);
      info.appendChild(pips);

      const buy = document.createElement('button');
      buy.className = 'upg-buy';
      if (maxed) {
        buy.textContent = 'MAX';
        buy.classList.add('maxed');
        buy.disabled = true;
      } else {
        buy.textContent = cost + ' ◉';
        buy.disabled = !affordable;
        buy.addEventListener('click', (e) => {
          e.preventDefault();
          SoundFX.click();
          this._syncNavTo(row);
          if (g.buyUpgrade(d.id)) this.renderShop();
        });
      }

      row.appendChild(icon);
      row.appendChild(info);
      row.appendChild(buy);
      list.appendChild(row);
    }

    // Navigations-Einträge neu setzen; Auswahl-Index beibehalten, damit
    // der Weiterkauf per Enter direkt fortgesetzt werden kann
    this._refreshNavItems();
    if (this._navFocus >= this._navItems.length) this._navFocus = -1;
    this._paintNavFocus();
  }

  /* ---------- Bestenliste (Top 10 lokal / Top 100 global) ---------- */
  // Reiter + Hinweistext passend zur API-Konfiguration: ohne gesetzte API
  // bleibt der Reiter-Block unsichtbar und es gibt nur die lokale Liste
  _syncRecTabs() {
    const on = Leaderboard.available();
    if (this.el.recTabs) this.el.recTabs.style.display = on ? '' : 'none';
    if (this.el.recHint) {
      this.el.recHint.textContent = on
        ? 'Globale Top 100 — anonym, ohne Konto.'
        : 'Die Liste wird lokal gespeichert.';
    }
    if (!on) this._recTab = 'local';
  }

  // Tab wechseln: Liste neu aufbauen, Loesch-Button auf dem GLOBAL-Tab
  // verbergen (Platz bleibt per visibility reserviert, damit das Panel
  // beim Wechsel nicht die Groesse wechselt und die Box nicht wandert).
  // Danach die Tastaturnavigation neu mitrechnen (Loesch-Button/Reiter
  // koennen dazu- oder wegfallen) und die Auswahl clampen.
  _setRecTab(tab) {
    this._recTab = tab;
    if (this.el.recTabLocal) this.el.recTabLocal.classList.toggle('active', tab === 'local');
    if (this.el.recTabGlobal) this.el.recTabGlobal.classList.toggle('active', tab === 'global');
    if (this.el.btnRecClear) this.el.btnRecClear.style.visibility = (tab === 'local') ? '' : 'hidden';
    this._disarmClearBtn();
    this._recStatus('');
    if (tab === 'global') this._loadGlobal();
    else this.renderRecords();
    this._refreshNavItems();
    if (this._navFocus >= this._navItems.length) this._navFocus = -1;
    this._paintNavFocus();
  }

  // Lokale Liste neu aufbauen — reine Anzeige, die Liste wird nur im Spiel
  // selbst befuellt (Game-Over) oder wieder geloescht
  renderRecords() {
    // Beim (Neu-)Aufbauen der Liste auch den Loesch-Button in den
    // Ruhezustand versetzen — deckt openRecords() mit ab
    this._disarmClearBtn();
    const scores = (this.game.save && this.game.save.scores) || [];
    const list = this.el.recList;
    if (!list) return;
    list.innerHTML = '';

    if (!scores.length) {
      const empty = document.createElement('div');
      empty.className = 'rec-empty';
      empty.textContent = 'Noch keine Einträge — spiel eine Runde!';
      list.appendChild(empty);
      return;
    }

    for (let i = 0; i < scores.length; i++) {
      list.appendChild(this._scoreRow(scores[i], i));
    }
  }

  // Eine Zeile der Bestenliste bauen (lokal und global identisch):
  // Zeile 1 = Rang + Name + Score, Zeile 2 = Meta (Welle/Jet/Datum)
  _scoreRow(e, i) {
    const row = document.createElement('div');
    row.className = 'rec-row';
    if (i === 0) row.classList.add('top');

    // Zeile 1: Rang + Name + Score
    const main = document.createElement('div');
    main.className = 'rec-main';

    const rank = document.createElement('div');
    rank.className = 'rec-rank';
    rank.textContent = '#' + (i + 1);

    const name = document.createElement('div');
    name.className = 'rec-name';
    name.textContent = e.n || '—';
    if (e.n) name.title = e.n;   // langer Name: vollstaendig als Tooltip

    const score = document.createElement('div');
    score.className = 'rec-score';
    score.textContent = formatScore(e.s);

    // Zeile 2: Meta — Welle · Jet · Datum (fehlende Teile entfallen,
    // ist alles leer bleibt nur „unbekannt" uebrig)
    const meta = document.createElement('div');
    meta.className = 'rec-meta';
    const parts = [];
    if (e.w) parts.push('Welle ' + e.w);
    if (e.j) {
      const skin = getJetSkin(e.j);
      if (skin && skin.name) parts.push(skin.name);
    }
    if (e.d) parts.push(e.d);
    meta.textContent = parts.length ? parts.join(' · ') : 'unbekannt';

    main.appendChild(rank);
    main.appendChild(name);
    main.appendChild(score);
    row.appendChild(main);
    row.appendChild(meta);
    return row;
  }

  // Globale Liste vom Server laden (Ladezustand wird gezeigt). Spaeat
  // eintreffende Antworten nach einem Tab-Wechsel verwerfen — das
  // Lade-Flag wird dabei geleert, damit ein erneuter Besuch fresh laedt.
  _loadGlobal() {
    if (!Leaderboard.available() || this._globalLoading) return;
    this._globalLoading = true;
    this._globalError = '';
    this.renderGlobalRecords();
    Leaderboard.fetchTop().then((list) => {
      if (this._recTab !== 'global') { this._globalLoading = false; return; }
      this._globalLoading = false;
      this._globalList = Array.isArray(list) ? list : [];
      this.renderGlobalRecords();
    }).catch((err) => {
      if (this._recTab !== 'global') { this._globalLoading = false; return; }
      this._globalLoading = false;
      this._globalError = (err && err.message) || 'Liste konnte nicht geladen werden.';
      this.renderGlobalRecords();
    });
  }

  // Globale Liste zeichnen: Lade-/Fehler-/Leer-Text oder Zeilen
  renderGlobalRecords() {
    const list = this.el.recList;
    if (!list) return;
    list.innerHTML = '';
    let emptyText = '';
    if (this._globalLoading) emptyText = 'Globale Liste wird geladen …';
    else if (this._globalError) emptyText = this._globalError;
    else if (!this._globalList.length) emptyText = 'Noch keine Einträge — sei der Erste!';
    if (emptyText) {
      const empty = document.createElement('div');
      empty.className = 'rec-empty';
      empty.textContent = emptyText;
      list.appendChild(empty);
      return;
    }
    for (let i = 0; i < this._globalList.length; i++) {
      const e = this._globalList[i];
      // Defekte Einträge (manuell verfremdetes KV) ueberspringen
      if (e && typeof e === 'object') list.appendChild(this._scoreRow(e, i));
    }
  }

  // Bestenliste + persoenlichen Highscore zuruecksetzen (Name, Coins und
  // Upgrades bleiben unangetastet). Zweistufen-Bestaetigung statt
  // window.confirm: erster Klick "scharfschaltet" den Button um
  // ("WIRKLICH LOESCHEN?" + Warnstatus, 5 s Timeout), der zweite Klick
  // loescht innerhalb dieses Fensters wirklich.
  _clearRecords() {
    const btn = this.el.btnRecClear;
    if (!btn) return;
    const save = this.game.save;
    const scores = (save && save.scores) || [];
    // Nichts vorhanden (leere Liste UND kein Hiscore)? Dann gibt es nichts zu loeschen.
    if (!scores.length && !(save && save.hiscore > 0)) {
      this._recStatus('Die Bestenliste ist bereits leer.', 'warn');
      return;
    }
    if (!this._recClearArm) {
      // Erster Klick: warnen und Button scharfschalten
      this._recClearArm = true;
      btn.classList.add('armed');
      btn.textContent = 'WIRKLICH LÖSCHEN?';
      this._recStatus('Liste und Highscore werden damit GELÖSCHT — zum Bestätigen noch einmal klicken.', 'warn');
      if (this._recClearTimer) clearTimeout(this._recClearTimer);
      this._recClearTimer = setTimeout(() => this._disarmClearBtn(), 5000);
      return;
    }
    // Zweiter Klick innerhalb des Fensters: wirklich loeschen
    save.scores = [];
    save.hiscore = 0;
    Storage.set(CONFIG.SAVE_KEY, save);
    this._disarmClearBtn();
    this.renderRecords();
    this._recStatus('Bestenliste und Highscore gelöscht.', 'ok');
  }

  // Loesch-Button zuruecksetzen: Text, Warnoptik und Timeout verwerfen
  _disarmClearBtn() {
    if (this._recClearTimer) { clearTimeout(this._recClearTimer); this._recClearTimer = 0; }
    this._recClearArm = false;
    const btn = this.el.btnRecClear;
    if (btn) {
      btn.classList.remove('armed');
      btn.textContent = 'BESTENLISTE LÖSCHEN';
    }
  }

  _recStatus(msg, kind) {
    const el = this.el.recStatus;
    if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('ok', kind === 'ok');
    el.classList.toggle('warn', kind === 'warn');
  }
}