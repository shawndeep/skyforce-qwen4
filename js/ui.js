'use strict';
/* ============================================================
   ui.js — DOM-Overlay-Verwaltung
   Screens ein-/ausblenden, Shop-Liste rendern, Buttons binden.
   Der In-Game-HUD wird separat auf dem Canvas gezeichnet (game.js).
   ============================================================ */

class UI {
  constructor(game) {
    this.game = game;

    // Screens cachen
    this.screens = {
      menu: document.getElementById('screen-menu'),
      pause: document.getElementById('screen-pause'),
      gameover: document.getElementById('screen-gameover'),
      shop: document.getElementById('screen-shop'),
    };

    // Text-Felder
    this.el = {
      menuHiscore: document.getElementById('menu-hiscore'),
      menuCoins: document.getElementById('menu-coins'),
      goScore: document.getElementById('go-score'),
      goHiscore: document.getElementById('go-hiscore'),
      goWave: document.getElementById('go-wave'),
      goCoins: document.getElementById('go-coins'),
      goRecordRow: document.getElementById('go-newrecord-row'),
      shopCoins: document.getElementById('shop-coins'),
      shopList: document.getElementById('shop-list'),
      btnMute: document.getElementById('btn-mute'),
      btnMusic: document.getElementById('btn-music'),
      btnJet: document.getElementById('btn-jet'),
    };

    this._bindButtons();
  }

  _bindButtons() {
    const g = this.game;
    const on = (id, fn) => {
      const b = document.getElementById(id);
      if (b) b.addEventListener('click', (e) => { e.preventDefault(); SoundFX.click(); fn(); });
    };
    on('btn-start', () => g.startRun());
    on('btn-retry', () => g.startRun());
    on('btn-shop-menu', () => g.openShop('menu'));
    on('btn-shop-pause', () => g.openShop('pause'));
    on('btn-shop-go', () => g.openShop('gameover'));
    on('btn-shop-close', () => g.closeShop());
    on('btn-resume', () => g.resume());
    on('btn-quit', () => g.quitToMenu());
    on('btn-menu-go', () => g.quitToMenu());
    on('btn-mute', () => g.toggleMute());
    on('btn-music', () => g.cycleMusicTrack());
    on('btn-jet', () => g.cycleJet());
  }

  /* ---------- Screens ---------- */
  // name: 'menu' | 'pause' | 'gameover' | 'shop' | null (kein Overlay)
  showScreen(name) {
    for (const key in this.screens) {
      const el = this.screens[key];
      if (!el) continue;
      if (key === name) el.classList.remove('hidden');
      else el.classList.add('hidden');
    }
  }

  refreshMenu() {
    const s = this.game.save;
    if (this.el.menuHiscore) this.el.menuHiscore.textContent = formatScore(s.hiscore || 0);
    if (this.el.menuCoins) this.el.menuCoins.textContent = String(s.coins || 0);
  }

  showGameOver(result) {
    // result: { score, wave, coinsEarned, newRecord }
    if (this.el.goScore) this.el.goScore.textContent = formatScore(result.score);
    if (this.el.goHiscore) this.el.goHiscore.textContent = formatScore(this.game.save.hiscore || 0);
    if (this.el.goWave) this.el.goWave.textContent = String(result.wave);
    if (this.el.goCoins) this.el.goCoins.textContent = '+' + result.coinsEarned;
    if (this.el.goRecordRow) this.el.goRecordRow.style.display = result.newRecord ? '' : 'none';
    this.showScreen('gameover');
  }

  setMuteLabel() {
    if (this.el.btnMute) this.el.btnMute.textContent = SoundFX.muted ? 'Ton: aus' : 'Ton: an';
  }

  // Label des Musik-Wechsel-Buttons (Name des gewählten Gameplay-Tracks)
  setMusicLabel() {
    if (!this.el.btnMusic) return;
    const key = this.game.save.musicTrack;
    const def = MUSIC_TRACKS[key];
    const name = (def && def.name) ? def.name : key;
    this.el.btnMusic.textContent = '\u266B Musik: ' + name;
  }

  // Label des Jet-Wahl-Buttons (Name des gewählten Jets)
  setJetLabel() {
    if (!this.el.btnJet) return;
    this.el.btnJet.textContent = '\u2708 Jet: ' + getJetSkin(this.game.save.jet).name;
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
          if (g.buyUpgrade(d.id)) this.renderShop();
        });
      }

      row.appendChild(icon);
      row.appendChild(info);
      row.appendChild(buy);
      list.appendChild(row);
    }
  }
}