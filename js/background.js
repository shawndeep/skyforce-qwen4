'use strict';
/* ============================================================
   background.js — parallaxer Weltraum-Hintergrund
   - Farbverlauf + 3 Sternebenen (verschiedene Geschwindigkeit)
     + Staub-Sternschicht (~150 vorgerenderte 1-px-Sterne)
   - weiche Nebel-Blobs + Bokeh-Staub (Tiefenunschärfe)
   - Planeten-Flyby: alle ~3–5 Wellen zieht ein prozedural vorgerenderter
     Planet (Bänder, Kugelschattung, Atmo-Rand, optional Ring) weit hinten
     über den Himmel — gedämpft, hinter Nebel, Grid und Sternen
   - dezentes, scrollendes Grid für Speed-Gefühl
   - Sternschnuppen (auch im schwarzen Boss-Moment) + Star-Warp
     beim Erscheinen des Bosses + Vignette + Gefahren-Puls bei
     1 Leben (zuletzt gezeichnet)
   - Boss-Himmel: NASA-Nebelbild (einziger Asset des Spiels)
     Bei Boss-Warnung/Kampf dunkelt der Nachthimmel zuerst ins
     Schwarze ("Dip to Black"), danach gleitet der Nebel langsam
     daraus hervor; nach dem Bosssieg läuft der Weg zurück
     (gespiegelte Kachel-Drift)
   ============================================================ */

// Star-Warp (Boss-Erscheinen und -Sieg): Rampe rein, ausgedehnter
// Halt, Rampe raus — dann sind die Sterne wieder "normal".
// WARP_TOTAL = 2,00 s: der Stauchungsmoment hält gut anderthalb Sekunden.
const WARP_ATK = 0.20;    // s — Einblenden der Stauchung
const WARP_HOLD = 1.60;   // s — volle Stauchung halten
const WARP_REL = 0.20;    // s — Ausblenden ("Zurückschnappen")
const WARP_TOTAL = WARP_ATK + WARP_HOLD + WARP_REL;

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
    // Atmo-Details: Staub-Sterne (vorgerendert), Bokeh-Staub,
    // Sternschnuppen, Star-Warp beim Boss-Erscheinen, Vignette
    // + Gefahren-Puls (zuletzt gezeichnet)
    this.dust = null;
    this.dustOff = 0;
    this.bokeh = null;            // große, unscharfe Lichtkreise (Tiefe)
    this.bokehSprite = null;
    this.shooters = [];
    this.shootT = rand(2.5, 5);   // erste Sternschnuppe kommt zügig
    this.warpT = 0;               // Restzeit des Star-Warps (0 = aus)
    this.warp = 0;                // Warp-Stärke 0..1 (Hüllkurve, s. update)
    this.danger = 0;              // Gefahren-Vignette 0..1 (geglättet)
    this.dangerTarget = 0;
    // Planeten-Flyby: alle ~3–5 Wellen zieht ein vorgerenderter Planet
    // weit hinten über den Himmel (Zündung über den Wellenzähler,
    // s. update()) — Zähler und Wartezähler, planet = aktueller Flyby
    this.planet = null;
    this.planetWave = 0;
    this.planetWait = randInt(3, 5);
    this.vignette = this._makeVignette('rgba(0,0,0,0)', 'rgba(0,0,0,0.10)', 'rgba(0,0,0,0.42)');
    this.vignetteDanger = this._makeVignette(
      'rgba(140,0,10,0)', 'rgba(190,15,20,0.10)', 'rgba(255,35,35,0.40)');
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
          // Funkel-Tiefe pro Stern: manche fast konstant, manche stark
          // pulsierend — organische Varianz statt einheitlichem Wackeln
          twAmp: rand(0.4, 0.8),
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
    this._initDust();
    this._initBokeh();
  }

  // Bokeh-Staub: 8 große, weich gezeichnete Lichtkreise — bewusst
  // unscharf (Bokeh-Effekt), driftend zwischen den Nebel-Blobs und
  // den Sternen. Ein gemeinsames 64-px-Sprite, pro Kreis nur eigene
  // Farbe/Deckkraft — die Drift selbst ist minimal (vx ±4, vy 5-11 px/s).
  _initBokeh() {
    this.bokehSprite = this._makeBlob('rgba(190,215,255,0.9)');
    this.bokeh = [];
    for (let i = 0; i < 8; i++) {
      this.bokeh.push({
        x: rand(0, this.W),
        y: rand(-this.H, this.H),
        r: rand(9, 22),
        a: rand(0.06, 0.12),
        vx: rand(-4, 4),
        vy: rand(5, 11),
      });
    }
  }

  // Planeten-Flyby: prozeduraler Planet, einmalig bei der Zündung in
  // einen Offscreen-Canvas vorgerendert — Bänder, Turbulenzstreifen,
  // Kugelschattung (Licht von oben), Atmo-Rand und optional Ring
  // (~1/3 der Fälle). Die Querung selbst ist reine Translation, pro
  // Frame nur ein drawImage. Bewusst gedämpft: entsättigte Paletten und
  // globale Alpha unter 0,7 — der Planet ist Ferne, kein Spielpartner.
  _spawnPlanet() {
    const R = rand(34, 80);
    const P = pick([
      { base: ['#5b7a9e', '#42607f', '#6d88a8', '#37516e'], hi: '#8fa9c4', glow: '150,190,235' },  // Eis
      { base: ['#8a6a52', '#6e5140', '#9c7c60', '#5a4234'], hi: '#b39377', glow: '235,190,150' },  // Rost
      { base: ['#4e7d7a', '#3a6262', '#5f8f88', '#2e4f52'], hi: '#7fa8a2', glow: '150,225,215' },  // Teal
      { base: ['#6b5f8a', '#544a70', '#7d72a0', '#43395c'], hi: '#9c90bd', glow: '190,170,235' },  // Violett-Grau
    ]);
    const hasRing = chance(0.33);
    const ringRot = rand(-0.45, 0.45);
    const ringRx = R * rand(1.55, 1.95);
    const ringRy = ringRx * rand(0.2, 0.32);
    // Canvasgröße: Scheibe + Atmo-Glow, bei Ring bis zur Ring-Außenkante
    const pad = Math.ceil(R * 0.22) + 4;
    const half = Math.ceil(Math.max(R + pad, hasRing ? ringRx + 3 : 0)) + 2;
    const S = half * 2;
    const cx = half, cy = half;
    const c = document.createElement('canvas');
    c.width = S; c.height = S;
    const g = c.getContext('2d');

    // Ring-Hälften: die obere (hintere) Hälfte unter die Scheibe, die
    // untere (vordere) darüber — wirkt wie eine echte Umkreisung
    const ringHalf = (back) => {
      g.save();
      g.translate(cx, cy);
      g.rotate(ringRot);
      for (let i = 0; i < 3; i++) {
        const k = 1 - i * 0.16;
        g.beginPath();
        g.ellipse(0, 0, ringRx * k, ringRy * k, 0,
          back ? Math.PI : 0, back ? Math.PI * 2 : Math.PI);
        g.strokeStyle = P.hi;
        g.globalAlpha = (back ? 0.22 : 0.34) * (1 - i * 0.28);
        g.lineWidth = 2.4 - i * 0.7;
        g.stroke();
      }
      g.restore();
    };
    if (hasRing) ringHalf(true);

    // Scheibe: Grundverlauf + Bänder + Turbulenz, alles im Kreis geclippt
    g.save();
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.clip();
    const base = g.createLinearGradient(0, cy - R, 0, cy + R);
    base.addColorStop(0, P.base[2]);
    base.addColorStop(0.5, P.base[0]);
    base.addColorStop(1, P.base[3]);
    g.fillStyle = base;
    g.fillRect(cx - R, cy - R, R * 2, R * 2);
    const nB = randInt(5, 9);
    let by = cy - R;
    for (let i = 0; i < nB; i++) {
      const bh = (R * 2 / nB) * rand(0.7, 1.3);
      g.globalAlpha = rand(0.12, 0.3);
      g.fillStyle = i % 2 ? P.base[1] : P.base[2];
      g.fillRect(cx - R, by, R * 2, bh);
      by += bh;
      if (by >= cy + R) break;
    }
    // Turbulenz: wenige lange, flache Streifen in der hohen Farbe
    g.globalAlpha = 0.1;
    g.fillStyle = P.hi;
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.ellipse(cx + rand(-R * 0.3, R * 0.3), cy + rand(-R * 0.8, R * 0.8),
        R * rand(0.5, 0.95), R * rand(0.04, 0.1), 0, 0, Math.PI * 2);
      g.fill();
    }
    // Kugelschattung: heller Schein auf der Lichtseite (oben), dunkler
    // Verlauf zur gegenüberliegenden Seite, dazu Randabdunklung —
    // das ergibt zusammen die runde Anmutung
    g.globalAlpha = 1;
    const lit = g.createRadialGradient(
      cx + R * 0.5, cy - R * 0.55, 0, cx + R * 0.5, cy - R * 0.55, R * 1.5);
    lit.addColorStop(0, 'rgba(255,255,255,0.16)');
    lit.addColorStop(0.5, 'rgba(255,255,255,0.02)');
    lit.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lit;
    g.fillRect(cx - R, cy - R, R * 2, R * 2);
    const night = g.createRadialGradient(
      cx - R * 0.7, cy + R * 0.75, 0, cx - R * 0.7, cy + R * 0.75, R * 1.7);
    night.addColorStop(0, 'rgba(3,5,14,0.5)');
    night.addColorStop(0.6, 'rgba(3,5,14,0.12)');
    night.addColorStop(1, 'rgba(3,5,14,0)');
    g.fillStyle = night;
    g.fillRect(cx - R, cy - R, R * 2, R * 2);
    const limb = g.createRadialGradient(cx, cy, R * 0.8, cx, cy, R);
    limb.addColorStop(0, 'rgba(0,0,0,0)');
    limb.addColorStop(1, 'rgba(0,0,0,0.28)');
    g.fillStyle = limb;
    g.fillRect(cx - R, cy - R, R * 2, R * 2);
    g.restore();

    // Atmo-Rand: dünner Glumsaum direkt an der Scheibenkante
    const atmo = g.createRadialGradient(cx, cy, R * 0.96, cx, cy, R + pad);
    atmo.addColorStop(0, 'rgba(' + P.glow + ',0)');
    atmo.addColorStop(0.45, 'rgba(' + P.glow + ',0.28)');
    atmo.addColorStop(1, 'rgba(' + P.glow + ',0)');
    g.fillStyle = atmo;
    g.fillRect(0, 0, S, S);

    if (hasRing) ringHalf(false);

    // Start außerhalb des Bildes, Querung in 22–32 s, meist in der
    // oberen Bildhälfte (lässt unten Spielraum für die Action)
    const dir = chance(0.5) ? 1 : -1;
    const dur = rand(22, 32);
    this.planet = {
      sprite: c, half: half, ring: hasRing,
      x: dir > 0 ? -half : this.W + half,
      y: rand(this.H * 0.1, this.H * 0.5),
      vx: dir * (this.W + half * 2) / dur,
      alpha: rand(0.42, 0.65),
    };
  }

  // Staub-Sterne: ~150 winzige 1-px-Sterne, einmalig in einen Offscreen-
  // Canvas vorgerendert — gefüllte Lücke zwischen den drei echten
  // Sternebenen. Gescrollt wird nur über einen Offset (zwei drawImage-
  // Aufrufe für nahtloses Wrapping), nicht sternweise. Langsame
  // Geschwindigkeit => wirkt als fernste Schicht.
  _initDust() {
    const c = document.createElement('canvas');
    c.width = this.W;
    c.height = this.H;
    const g = c.getContext('2d');
    for (let i = 0; i < 150; i++) {
      g.globalAlpha = rand(0.15, 0.5);
      g.fillStyle = pick(['#ffffff', '#cfe8ff', '#ffe9c9', '#bfe3ff']);
      const s = chance(0.85) ? 1 : 2;   // meist 1 px, einzelne 2 px
      g.fillRect((Math.random() * this.W) | 0, (Math.random() * this.H) | 0, s, s);
    }
    this.dust = c;
  }

  // Vignette: einmalig vorgerenderter radialer Verlauf — in der Mitte
  // klar (wo die Action ist), zu Rändern und Ecken dunkler. Wird
  // als ALLERLETZTES über den ganzen Himmel gezeichnet: gibt der
  // Szene den "fertigen" Look und macht das HUD lesbarer. Drei
  // Farb-Stopps als Parameter: schwarze Fassung (normal) und rote
  // Fassung (Gefahren-Puls bei 1 Leben) teilen sich die Geometrie.
  _makeVignette(cInner, cMid, cOuter) {
    const c = document.createElement('canvas');
    c.width = this.W;
    c.height = this.H;
    const g = c.getContext('2d');
    const cx = this.W / 2, cy = this.H / 2;
    const r0 = this.H * 0.28;
    const r1 = Math.hypot(cx, cy) * 1.02;   // Verlauf reicht in die Ecken
    const grad = g.createRadialGradient(cx, cy, r0, cx, cy, r1);
    grad.addColorStop(0, cInner);
    grad.addColorStop(0.55, cMid);
    grad.addColorStop(1, cOuter);
    g.fillStyle = grad;
    g.fillRect(0, 0, this.W, this.H);
    return c;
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
  // laufen (Einblendung ~4,5 s mit Dip-to-Black, Ausblendung ~3,2 s).
  // Jede Ziel-Flanke zündet den Star-Warp: beim Erscheinen des Bosses
  // (0 -> 1) und beim Rückweg nach dem Bosssieg (1 -> 0) spannen sich
  // die Sterne für ~2 s zu kurzen Linien (nähere Sterne stärker),
  // werden leicht heller — und schnappen danach zurück.
  setBossSky(on) {
    const was = this.bossSky.target;
    const now = on ? 1 : 0;
    this.bossSky.target = now;
    if (now !== was) this.warpT = WARP_TOTAL;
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

  update(dt, speedMul, danger, wave) {
    this.speedMul = speedMul == null ? 1 : speedMul;
    this.t += dt;
    const mul = this.speedMul;

    // Gefahren-Vignette: game.js meldet "nur noch 1 Leben" als Ziel,
    // hier exponentiell geglättet (kein Harte-Kippen beim Treffer/Heilen)
    this.dangerTarget = danger ? 1 : 0;
    this.danger += (this.dangerTarget - this.danger) * Math.min(1, dt * 3);

    // Star-Warp-Hüllkurve (Zündung in setBossSky, beide Flanken):
    // 0 = aus, 1 = volle Stauchung. Einblenden (smoothstep), ~1,6 s
    // halten, ausblenden — das "Zurückschnappen" ist gewollt abrupt.
    if (this.warpT > 0) this.warpT = Math.max(0, this.warpT - dt);
    let warp = 0;
    if (this.warpT > 0) {
      const el = WARP_TOTAL - this.warpT;   // seit der Zündung vergangen
      if (el < WARP_ATK) {
        const u = el / WARP_ATK;
        warp = u * u * (3 - 2 * u);
      } else if (this.warpT > WARP_REL) {
        warp = 1;
      } else {
        warp = this.warpT / WARP_REL;
      }
    }
    this.warp = warp;

    for (const s of this.stars) {
      // Während des Warps stürzen die Sterne etwas schneller nach
      // unten — verstärkt das Gefühl, dass der Raum selbst bebt
      s.y += (18 + 70 * s.z) * mul * dt * (1 + 1.6 * warp);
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
    this.dustOff = (this.dustOff + 11 * mul * dt) % this.H;

    // Bokeh-Staub: sehr langsam driftend; läuft mit demselben mul wie
    // der Rest (im Menü/Pause gleitet er langsamer). Wrapping an allen
    // Rändern, damit nie ein plötzliches Erscheinen sichtbar ist.
    for (const k of this.bokeh) {
      k.x += k.vx * mul * dt;
      k.y += k.vy * mul * dt;
      if (k.y - k.r > this.H) {
        k.y = -k.r;
        k.x = rand(0, this.W);
      }
      if (k.x < -k.r) k.x = this.W + k.r;
      else if (k.x > this.W + k.r) k.x = -k.r;
    }

    // Planeten-Flyby: über die Wellenzähler gezündet (4. Argument aus
    // game.js) — alle ~3–5 Wellen zieht einer über den weitesten
    // Hintergrund. Fällt die Welle (Run-Neustart), wird der Zähler frisch
    // gesetzt. Zündet der Timer sich während des Boss-Himmels, wartet er,
    // bis der Nachthimmel wieder da ist. Läuft der Planet aus dem Bild,
    // ist er weg.
    if (wave != null) {
      if (wave > this.planetWave) {
        this.planetWait -= wave - this.planetWave;
        this.planetWave = wave;
      } else if (wave < this.planetWave) {
        this.planetWave = wave;
        this.planetWait = randInt(3, 5);
      }
      if (!this.planet && this.planetWait <= 0 && this.bossSky.p < 0.02) {
        this._spawnPlanet();
        this.planetWait = randInt(3, 5);
      }
    }
    if (this.planet) {
      const pl = this.planet;
      pl.x += pl.vx * mul * dt;
      if ((pl.vx > 0 && pl.x - pl.half > this.W) ||
          (pl.vx < 0 && pl.x + pl.half < 0)) {
        this.planet = null;
      }
    }

    // Sternschnuppen — laufen mit demselben mul wie der Rest (im
    // Menü und in der Pause gleiten sie langsamer, damit nichts ruckt)
    this._updateShooters(dt * mul);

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

    // Planeten-Flyby: fernster Körper des Himmels — zieht HINTER Nebel-
    // Blobs, Bokeh, Grid und Sternen vorbei. Folgt dem Nachthimmel-
    // Kanal: im Dip-to-Black erloschen, über dem Boss-Nebel unsichtbar
    if (this.planet && skyFade > 0.01) {
      const pl = this.planet;
      ctx.save();
      ctx.globalAlpha = pl.alpha * skyFade;
      ctx.drawImage(pl.sprite, pl.x - pl.half, pl.y - pl.half);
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

    // Bokeh-Staub: große, unscharfe Lichtkreise zwischen den Nebel-
    // Blobs und den Sternen — simuliert leichte Tiefenunschärfe und
    // gibt dem Nachthimmel optische Tiefe. Folgt dem Nachthimmel-
    // Kanal (im schwarzen Moment erloschen, über dem Boss-Nebel weg)
    if (skyFade > 0.01 && this.bokeh) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const k of this.bokeh) {
        ctx.globalAlpha = k.a * skyFade;
        ctx.drawImage(this.bokehSprite, k.x - k.r, k.y - k.r, k.r * 2, k.r * 2);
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

    // Staub-Sterne: vorgerenderter Canvas, zwei Male gezeichnet für
    // nahtloses Wrapping; folgt derselbe Sichtbarkeits-Kanal wie die
    // echten Sterne (im schwarzen Moment erloschen, über dem Nebel
    // als feines Korn)
    if (this.dust && starVis > 0.01) {
      ctx.globalAlpha = 0.65 * starVis;
      ctx.drawImage(this.dust, 0, this.dustOff);
      ctx.drawImage(this.dust, 0, this.dustOff - H);
      ctx.globalAlpha = 1;
    }

    // Echte Sterne: im Warp (this.warp) spannen sie sich zu kurzen
    // Linien — nähere Sterne (z=1) länger als fernere — und werden
    // leicht heller; warp=0 ergibt exakt das bisherige Verhalten
    const warp = this.warp;
    for (const s of this.stars) {
      // Funkeln pro Stern: s.twAmp bestimmt die Tiefe (0,4 = sanft,
      // 0,8 = deutlich), Mittelwert liegt nah am alten festen Wert
      const tw = 1 - s.twAmp * (0.5 + 0.5 * Math.sin(s.tw));
      ctx.globalAlpha = clamp(s.alpha * tw * starVis * (1 + 0.5 * warp), 0, 1);
      ctx.fillStyle = s.color;
      const len = s.size + warp * (10 + 55 * s.z);
      ctx.fillRect(s.x - s.size / 2, s.y - len / 2, s.size, len);
    }
    ctx.globalAlpha = 1;

    // Sternschnuppen über beiden Himmeln (auch im schwarzen Moment —
    // Lichtspuren in der Stille sind dort ausdrücklich gewollt)
    this._drawShooters(ctx);

    // Vignette als ALLERLETZTES: dunkle Ränder, klare Mitte
    // (vorgerendert, ein einziger drawImage-Aufruf)
    ctx.drawImage(this.vignette, 0, 0);

    // Gefahren-Puls darüber: bei 1 Leben pulsiert ein roter Schein von
    // den Rändern herein (~0,8 Hz). Gedämpft im schwarzen Moment
    // (starVis), sichtbar über dem Boss-Nebel — Lebensgefahr gilt
    // unabhängig vom Himmel
    if (this.danger > 0.01) {
      const pulse = 0.55 + 0.45 * Math.sin(this.t * 5.2);
      ctx.globalAlpha = clamp(this.danger * pulse * starVis, 0, 1);
      ctx.drawImage(this.vignetteDanger, 0, 0);
      ctx.globalAlpha = 1;
    }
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

  // Sternschnuppen: gelegentliche Lichtspuren mit ausklangendem Schweif.
  // Im Boss-Warnung-Fenster (Dip-to-Black läuft, Nebel noch nicht ganz
  // hervorgetreten — p < ~0,45 entspricht den ersten ~2 s der 4,5-s-
  // Einblendung) kommen sie deutlich häufiger und heizen den Übergang
  // auf. Spawn-Timer und Bewegung bekommen dasselbe dt*mul wie der Rest.
  _updateShooters(dt) {
    this.shootT -= dt;
    if (this.shootT <= 0) {
      this._spawnShooter();
      const sky = this.bossSky;
      const warn = sky.target > 0 && sky.p < 0.45;
      this.shootT = warn ? rand(0.9, 2.4) : rand(4, 9);
    }
    const arr = this.shooters;
    for (let i = arr.length - 1; i >= 0; i--) {
      const sh = arr[i];
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.life += dt;
      if (sh.life >= sh.maxLife || sh.y > this.H + 60 ||
          sh.x < -80 || sh.x > this.W + 80) {
        arr.splice(i, 1);
      }
    }
  }

  _spawnShooter() {
    const speed = rand(420, 760);            // px/s
    const dir = chance(0.5) ? 1 : -1;        // horizontale Richtung
    const tilt = rand(0.3, 0.9);             // Neigung zur Vertikalen (rad)
    this.shooters.push({
      x: dir > 0 ? rand(-30, this.W * 0.7) : rand(this.W * 0.3, this.W + 30),
      y: rand(-40, this.H * 0.3),
      vx: dir * Math.sin(tilt) * speed,
      vy: Math.cos(tilt) * speed,
      len: speed * rand(0.13, 0.22),         // Schweif-Länge in px
      life: 0,
      maxLife: rand(0.8, 1.3),               // danach blendet sie aus
    });
  }

  // Sternschnuppen additiv zeichnen: helle Spitze mit Farbverlauf-
  // Schweif in Richtung gegen die Flugachse. Die Alpha-Hüllkurve
  // blendet schnell ein, hält und klingt zum Lebensende aus.
  _drawShooters(ctx) {
    if (!this.shooters.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const sh of this.shooters) {
      const a = clamp(sh.life * 8, 0, 1) * clamp((sh.maxLife - sh.life) * 3, 0, 1);
      if (a <= 0.01) continue;
      const inv = 1 / Math.hypot(sh.vx, sh.vy);
      const tx = sh.x - sh.vx * inv * sh.len;
      const ty = sh.y - sh.vy * inv * sh.len;
      const grad = ctx.createLinearGradient(sh.x, sh.y, tx, ty);
      grad.addColorStop(0, 'rgba(255,255,255,' + a.toFixed(3) + ')');
      grad.addColorStop(0.3, 'rgba(180,220,255,' + (a * 0.5).toFixed(3) + ')');
      grad.addColorStop(1, 'rgba(180,220,255,0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(sh.x, sh.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')';
      ctx.fillRect(sh.x - 1, sh.y - 1, 2, 2);   // helle Spitze
    }
    ctx.restore();
  }
}