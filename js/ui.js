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
    this.H = 140;
    this._raf = 0;
    this._stars = [];
    this._starJet = null;   // Merkt, für welchen Jet die Sterne erzeugt wurden
    this._frame = this._frame.bind(this);

    // Scharfe Darstellung auf High-DPI-Displays (CSS-Größe bleibt 210×140)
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
      shopCoins: document.getElementById('shop-coins'),
      shopList: document.getElementById('shop-list'),
      recList: document.getElementById('rec-list'),
      recImport: document.getElementById('rec-import'),
      recStatus: document.getElementById('rec-status'),
      btnRecClear: document.getElementById('btn-records-clear'),
      btnMute: document.getElementById('btn-mute'),
      btnMuteMenu: document.getElementById('btn-mute-menu'),
      btnMusic: document.getElementById('btn-music'),
      btnComms: document.getElementById('btn-comms'),
      btnCommsPause: document.getElementById('btn-comms-pause'),
      jetName: document.getElementById('jet-name'),
      jetDesc: document.getElementById('jet-desc'),
      jetSelect: document.getElementById('jet-select'),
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

    // Auswahl in der Bestenliste (Index in game.save.scores)
    this._recSelIndex = 0;

    // Loesch-Bestaetigung der Bestenliste: nach dem ersten Klick auf
    // "BESTENLISTE LOESCHEN" ist der Button "scharfgeschaltet" (armed) und
    // loescht erst der zweite Klick; _recClearTimer nimmt das nach 5 s zurueck
    this._recClearArm = false;
    this._recClearTimer = 0;

    // Rang des letzten Game Overs in der Bestenliste (0 = nicht in den
    // Top 10) — bestimmt, ob die Namens-Zeile angeboten wird und auf
    // welchen Eintrag der Name angewendet wird
    this._goRank = 0;

    this._bindButtons();

    // Import-Feld der Bestenliste: Enter importiert, Escape gibt den Fokus
    // frei. Die globale Tastatursteuerung (input.js) lässt Text-Felder in
    // Ruhe, hier deshalb keine Doppelbehandlung möglich.
    if (this.el.recImport) {
      this.el.recImport.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); this._importCode(); }
        else if (e.key === 'Escape') { e.preventDefault(); this.el.recImport.blur(); }
      });
    }

    // Game-Over-Namensfeld: Enter speichert den Namen sofort (mit
    // Statusmeldung), Escape gibt den Fokus frei. Die globale
    // Tastatursteuerung (input.js) laesst Text-Felder in Ruhe.
    if (this.el.goName) {
      this.el.goName.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); this._saveGoName(false); }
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
    // Verlassen des Game-Over-Screens: Namen still speichern, damit die
    // Eintragung nicht verloren geht (leer = Name bleibt leer/anonym)
    on('btn-retry', () => { this._flushGoName(); g.startRun(); });
    on('btn-shop-menu', () => g.openShop('menu'));
    on('btn-records-menu', () => g.openRecords());
    on('btn-shop-pause', () => g.openShop('pause'));
    on('btn-shop-go', () => { this._flushGoName(); g.openShop('gameover'); });
    on('btn-shop-close', () => g.closeShop());
    on('btn-records-copy', () => this._copyEntryCode(this._recSelIndex));
    on('btn-records-import', () => this._importCode());
    on('btn-records-clear', () => this._clearRecords());
    on('btn-records-close', () => g.closeRecords());
    on('btn-resume', () => g.resume());
    on('btn-quit', () => g.quitToMenu());
    on('btn-menu-go', () => { this._flushGoName(); g.quitToMenu(); });
    on('btn-go-name-save', () => this._saveGoName(false));
    on('btn-mute', () => g.toggleMute());
    on('btn-mute-menu', () => g.toggleMute());
    on('btn-music', () => g.cycleMusicTrack());
    on('btn-comms', () => g.toggleComms());
    // Ansage-Schalter auch im Pause-Menü (der Musik-Wechsel lebt nur im Hauptmenü)
    on('btn-comms-pause', () => g.toggleComms());
    on('jet-prev', () => g.cycleJet(-1), true);
    on('jet-next', () => g.cycleJet(1), true);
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
    // result: { score, wave, coinsEarned, newRecord, rank }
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
    // Namens-Eintragung: nur anbieten, wenn der Run in den Top 10 kommt.
    // Vorbelegung = letzter verwendeter Name (save.name); leer uebernehmen
    // ist erlaubt und faerbt den Eintrag anonym („—")
    this._goRank = result.rank || 0;
    const nameVisible = this._goRank > 0;
    if (this.el.goNameRow) this.el.goNameRow.style.display = nameVisible ? '' : 'none';
    if (this.el.btnGoNameSave) this.el.btnGoNameSave.style.display = nameVisible ? '' : 'none';
    if (this.el.goName) this.el.goName.value = (this.game.save && this.game.save.name) || '';
    this._goNameStatus('', null);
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

  // Label der Ton-Buttons (Hauptmenü + Pause)
  setMuteLabel() {
    const text = SoundFX.muted ? 'Ton: aus' : 'Ton: an';
    if (this.el.btnMute) this.el.btnMute.textContent = text;
    if (this.el.btnMuteMenu) this.el.btnMuteMenu.textContent = text;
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
    if (this._navScreen === 'menu') ids = ['btn-start', 'btn-shop-menu', 'btn-records-menu', 'btn-music', 'btn-comms', 'btn-mute-menu', 'jet-select'];
    else if (this._navScreen === 'pause') ids = ['btn-resume', 'btn-shop-pause', 'btn-comms-pause', 'btn-mute', 'btn-quit'];
    else if (this._navScreen === 'gameover') {
      ids = ['btn-retry', 'btn-shop-go', 'btn-menu-go'];
      // „Name speichern" nur navigierbar, solange die Namens-Zeile sichtbar ist
      if (this._goNameVisible()) ids.unshift('btn-go-name-save');
    }
    else if (this._navScreen === 'records') ids = ['btn-records-copy', 'btn-records-import', 'btn-records-clear', 'btn-records-close'];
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

  /* ---------- Bestenliste (lokale Top 10 + Score-Codes) ---------- */
  // Zeilen neu aufbauen. Klick auf eine Zeile wählt sie aus und kopiert
  // sofort deren Score-Code; der KOPIEREN-Button arbeitet auf der Auswahl.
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
      this._recSelIndex = 0;
      return;
    }
    if (this._recSelIndex >= scores.length) this._recSelIndex = scores.length - 1;
    if (this._recSelIndex < 0) this._recSelIndex = 0;

    for (let i = 0; i < scores.length; i++) {
      const e = scores[i];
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
      row.addEventListener('click', () => {
        this._recSelIndex = i;
        this._paintRecSel();
        this._copyEntryCode(i);
      });
      list.appendChild(row);
    }
    this._paintRecSel();
  }

  _paintRecSel() {
    const list = this.el.recList;
    if (!list) return;
    const rows = list.querySelectorAll('.rec-row');
    for (let i = 0; i < rows.length; i++) {
      rows[i].classList.toggle('sel', i === this._recSelIndex);
    }
  }

  // Score-Code des Eintrags in die Zwischenablage kopieren
  _copyEntryCode(index) {
    const scores = (this.game.save && this.game.save.scores) || [];
    let i = (typeof index === 'number' && index >= 0 && index < scores.length) ? index : 0;
    const e = scores[i];
    if (!e) {
      this._recStatus('Kein Eintrag zum Kopieren.', 'warn');
      return;
    }
    const code = makeScoreCode(e);
    this._recSelIndex = i;
    this._paintRecSel();
    if (copyTextToClipboard(code)) {
      this._recStatus('Code für Platz #' + (i + 1) + ' kopiert.', 'ok');
    } else {
      // Fallback auch bei Blockern: Code sichtbar machen (Zum-Kopieren per Hand)
      this._recStatus('Automatisches Kopieren blockiert — Code: ' + code, 'warn');
    }
  }

  // Code aus dem Eingabefeld importieren, einreihen, speichern
  _importCode() {
    const inp = this.el.recImport;
    if (!inp) return;
    const raw = (inp.value || '').trim();
    if (!raw) {
      this._recStatus('Bitte zuerst einen Code einfügen.', 'warn');
      return;
    }
    const entry = parseScoreCode(raw);
    if (!entry) {
      this._recStatus('Code ungültig — erwartet wird das Format SF1-…', 'warn');
      return;
    }
    const res = insertScoreEntry(this.game.save.scores, entry);
    // Importierte Einträge heben den persönlichen Highscore nicht an —
    // nur die eigene Liste wird gespeichert
    Storage.set(CONFIG.SAVE_KEY, this.game.save);
    inp.value = '';
    this._recSelIndex = res.inserted ? (res.rank - 1) : 0;
    this.renderRecords();
    if (res.dup) {
      this._recStatus('Dieser Code ist bereits in der Liste (Platz #' + res.rank + ').', 'ok');
    } else if (res.inserted) {
      this._recStatus('Importiert — Platz #' + res.rank + '.', 'ok');
    } else {
      this._recStatus('Nicht in den Top 10 — Score zu niedrig.', 'warn');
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
    this._recSelIndex = 0;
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

/* Text in die Zwischenablage kopieren. Versucht die moderne Clipboard-API
   und faellt auf execCommand('copy') zurueck — letzteres funktioniert auch
   per file:// ohne Clipboard-Berechtigung. Rueckgabe: true = kopiert. */
function copyTextToClipboard(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) { /* faellt unten auf execCommand zurueck */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (e) {
    return false;
  }
}