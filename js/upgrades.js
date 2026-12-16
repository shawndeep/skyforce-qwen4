'use strict';
/* ============================================================
   upgrades.js — persistente Upgrades (Meta-Fortschritt)
   Läuft auf dem Save-Objekt { coins, levels, hiscore, muted }
   und speichert nach jeder Änderung via Storage.
   ============================================================ */

const UPGRADE_DEFS = [
  {
    id: 'firepower', name: 'Feuerkraft', icon: '🔥',
    desc: '+30 % Schadenspotenz pro Stufe',
    max: 5, baseCost: 60, costMul: 1.7,
  },
  {
    id: 'ratrate', name: 'Schnellfeuer', icon: '⚡',
    desc: '+12 % Feuerrate pro Stufe',
    max: 5, baseCost: 60, costMul: 1.7,
  },
  {
    id: 'spread', name: 'Streufeuer', icon: '🔱',
    desc: '+1 Projektil-Bahn pro Stufe',
    max: 3, baseCost: 130, costMul: 2.0,
  },
  {
    id: 'armor', name: 'Panzerung', icon: '🛡️',
    desc: '+3 max. HP pro Stufe',
    max: 5, baseCost: 50, costMul: 1.6,
  },
  {
    id: 'magnet', name: 'Magnet', icon: '🧲',
    desc: '+30 px Sammleradius pro Stufe',
    max: 4, baseCost: 40, costMul: 1.6,
  },
  {
    id: 'bomb', name: 'Bomben', icon: '💣',
    desc: '+1 Startbombe pro Stufe (max. 5 Bomben)',
    max: 3, baseCost: 90, costMul: 1.8,
  },
];

class UpgradeSystem {
  constructor(save) {
    this.save = save; // { coins, levels, ... }
    if (!this.save.levels || typeof this.save.levels !== 'object') this.save.levels = {};
  }

  level(id) {
    const lv = this.save.levels[id];
    return typeof lv === 'number' && lv >= 0 ? lv : 0;
  }

  def(id) {
    for (let i = 0; i < UPGRADE_DEFS.length; i++) {
      if (UPGRADE_DEFS[i].id === id) return UPGRADE_DEFS[i];
    }
    return null;
  }

  isMaxed(id) {
    const d = this.def(id);
    return d ? this.level(id) >= d.max : true;
  }

  costFor(id) {
    const d = this.def(id);
    if (!d) return 0;
    return Math.round(d.baseCost * Math.pow(d.costMul, this.level(id)));
  }

  canBuy(id) {
    return !this.isMaxed(id) && this.save.coins >= this.costFor(id);
  }

  buy(id) {
    const d = this.def(id);
    if (!d || !this.canBuy(id)) return false;
    const cost = this.costFor(id);
    this.save.coins -= cost;
    this.save.levels[id] = this.level(id) + 1;
    this._persist();
    return true;
  }

  addCoins(n) {
    this.save.coins = Math.max(0, this.save.coins + n);
    this._persist();
  }

  _persist() {
    Storage.set(CONFIG.SAVE_KEY, this.save);
  }
}