'use strict';
/* ============================================================
   background.js — parallaxer Weltraum-Hintergrund
   - Farbverlauf + 3 Sternebenen (verschiedene Geschwindigkeit)
   - weiche Nebel-Blobs (vorgerendert -> schnell)
   - dezentes, scrollendes Grid für Speed-Gefühl
   - Boss-Himmel: NASA-Nebelbild (einziger Asset des Spiels)
     Bei Boss-Warnung/Kampf dunkelt der Nachthimmel zuerst ins
     Schwarze ("Dip to Black"), danach gleitet der Nebel langsam
     daraus hervor; nach dem Bosssieg läuft der Weg zurück
     (gespiegelte Kachel-Drift)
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
    // Boss-Himmel: p = Übergangs-Fortschritt (0 = Nachthimmel, 1 = Nebel);
    // skyVis/alpha sind die daraus abgeleiteten Sichtbarkeiten der zwei
    // Übergangs-Phasen (Dip-to-Black, siehe update())
    this.bossSky = { tile: null, p: 0, target: 0, alpha: 0, skyVis: 1, scroll: 0 };
    this._loadBossSky();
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

  // Boss-Nebel laden und als Kachel vorrendern (Cover-Zuschnitt, zentriert,
  // auf Canvasgröße). Scheitert das Laden, bleibt der prozedurale Himmel —
  // das Spiel läuft ohne Bild genauso weiter (stiller Fallback).
  _loadBossSky() {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = this.W;
      c.height = this.H;
      const g = c.getContext('2d');
      const scale = Math.max(this.W / img.naturalWidth, this.H / img.naturalHeight);
      const sw = this.W / scale;   // sichtbarer Bildbereich im Original
      const sh = this.H / scale;
      g.drawImage(img,
        (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh,
        0, 0, this.W, this.H);
      this.bossSky.tile = c;
    };
    img.onerror = () => { /* kein Bild -> prozeduraler Himmel bleibt */ };
    img.src = 'assets/boss-nebula.webp';
  }

  // Boss-Himmel an/aus: nur das Ziel setzen — update() lässt p dann linear
  // laufen (Einblendung ~4,5 s mit Dip-to-Black, Ausblendung ~3,2 s)
  setBossSky(on) {
    this.bossSky.target = on ? 1 : 0;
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

    // Boss-Himmel — "Dip to Black": p läuft linear zum Ziel (Einblendung
    // ~4,5 s, Ausblendung ~3,2 s). Daraus zwei Sichtbarkeits-Kanäle mit
    // weichem Rand (smoothstep): skyVis senkt den Nachthimmel bis p=0,30
    // auf Schwarz, alpha hebt den Nebel erst ab p=0,38 wieder aus der
    // Dunkelheit — dazwischen liegt ein kurzer Moment vollkommener Stille.
    // Beim Zurückschwenken (Bosssieg) durchläuft derselbe Pfad die Phasen
    // in umgekehrter Reihenfolge. Ohne geladenes Bild bleibt der
    // prozedurale Himmel unangetastet (stiller Fallback). Der Nebel
    // driftet dabei langsam abwärts, die Sterne laufen schneller darüber.
    const sky = this.bossSky;
    if (sky.p !== sky.target) {
      const dur = sky.target > sky.p ? 4.5 : 3.2;   // s pro Richtung
      const step = dt / dur;
      sky.p = sky.target > sky.p
        ? Math.min(sky.target, sky.p + step)
        : Math.max(sky.target, sky.p - step);
    }
    const sp = clamp(sky.p / 0.30, 0, 1);
    const np = clamp((sky.p - 0.38) / 0.62, 0, 1);
    const hasTile = !!sky.tile;
    sky.skyVis = hasTile ? 1 - sp * sp * (3 - 2 * sp) : 1;
    sky.alpha = hasTile ? np * np * (3 - 2 * np) : 0;
    if (sky.alpha > 0) {
      sky.scroll = (sky.scroll + 14 * mul * dt) % (this.H * 2);
    }
  }

  draw(ctx) {
    const W = this.W, H = this.H;
    const skyFade = this.bossSky.skyVis;   // 1 = normal, 0 = vollkommene Dunkelheit

    // Basis ist reines Schwarz — im Dip-to-Black-Moment ist der Bildschirm
    // vollständig leer, danach steigt der Nebel langsam daraus hervor
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);

    // Farbverlauf-Hintergrund (blendet mit dem Nachthimmel-Kanal ein/aus)
    if (skyFade > 0.004) {
      ctx.save();
      ctx.globalAlpha = skyFade;
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#0a1230');
      grad.addColorStop(0.5, '#070b1e');
      grad.addColorStop(1, '#04060f');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // Nebel-Blobs (verschwinden mit dem Nachthimmel-Kanal ins Schwarze)
    if (skyFade > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const b of this.blobs) {
        ctx.globalAlpha = b.alpha * skyFade;
        ctx.drawImage(b.sprite, b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    // dezentes Grid (scrollt abwärts) — über dem Foto zu unruhig,
    // daher verschwindet es mit dem Nachthimmel ins Schwarze
    if (skyFade > 0.01) {
      ctx.save();
      ctx.globalAlpha = 0.05 * skyFade;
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
    }

    // Boss-Nebel (Cross-Fade) — liegt UNTER den eigenen Sternen, damit
    // deren Parallaxe den Speed-Gefühl auch im Boss-Kampf erhält
    this._drawBossSky(ctx);

    // Sterne: sichtbar, solange irgendeiner der beiden Himmel sichtbar ist
    // — im schwarzen Moment sind auch sie erloschen
    const starVis = Math.max(skyFade, this.bossSky.alpha);
    for (const s of this.stars) {
      const tw = 0.6 + 0.4 * Math.sin(s.tw);
      ctx.globalAlpha = s.alpha * tw * starVis;
      ctx.fillStyle = s.color;
      ctx.fillRect(s.x - s.size / 2, s.y - s.size / 2, s.size, s.size);
    }
    ctx.globalAlpha = 1;
  }

  // Boss-Nebel zeichnen: endlos scrollender Streifen aus der vorgerenderten
  // Kachel — abwechselnd normal und vertikal gespiegelt, dadurch ist der
  // Übergang nahtlos. Zum Schluss ein leichter Dunkelschveil (skaliert mit
  // der Blendung), damit Kugeln, Schiff und HUD gut lesbar bleiben.
  _drawBossSky(ctx) {
    const sky = this.bossSky;
    if (!sky.tile || sky.alpha <= 0.004) return;
    const W = this.W, H = this.H;
    const period = 2 * H;
    const off = ((sky.scroll % period) + period) % period;   // 0 .. 2H

    ctx.save();
    ctx.globalAlpha = sky.alpha;
    // Tile j deckt Musterbereich [j*H, (j+1)*H) ab; Bildschirm y zeigt
    // Musterkoordinate y - off -> sichtbare Kacheln sind j0 .. j1
    const j0 = Math.floor(-off / H);
    const j1 = Math.ceil((H - off) / H) - 1;
    for (let j = j0; j <= j1; j++) {
      const yTop = j * H + off;
      if ((((j % 2) + 2) % 2) === 0) {
        ctx.drawImage(sky.tile, 0, yTop, W, H);
      } else {
        ctx.save();
        ctx.translate(0, yTop + H);
        ctx.scale(1, -1);
        ctx.drawImage(sky.tile, 0, 0, W, H);
        ctx.restore();
      }
    }
    // Dunkelschveil für Lesbarkeit
    ctx.globalAlpha = sky.alpha * 0.3;
    ctx.fillStyle = '#0b0716';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
}