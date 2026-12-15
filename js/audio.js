'use strict';
/* ============================================================
   audio.js — Web-Audio-Synth (SFX + simpler Musik-Loop)
   Alles wird zur Laufzeit generiert, keine Assets.
   Der AudioContext wird erst bei der ersten Nutzer-Geste
   erzeugt/freigeschaltet (Autoplay-Policy).
   ============================================================ */

class Sound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.muted = false;
    this._noiseBuf = null;
    this._lastShot = 0;
    this._musicTimer = null;
    this._nextNoteTime = 0;
    this._musicStep = 0;
    this._musicRunning = false;
  }

  /* ---------- Setup ---------- */
  ensure() {
    if (this.ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.6;
      this.master.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.9;
      this.sfxGain.connect(this.master);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.16;
      this.musicGain.connect(this.master);

      this._noiseBuf = this._makeNoise();
      return true;
    } catch (e) {
      this.ctx = null;
      return false;
    }
  }

  // Bei erster Geste: Kontext anlegen/freeesen + Musik starten
  unlock() {
    if (!this.ensure()) return;
    try { if (this.ctx.state === 'suspended') this.ctx.resume(); } catch (e) {}
    this.startMusic();
  }

  _makeNoise() {
    const len = this.ctx.sampleRate * 1.0;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) {
      try { this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.02); }
      catch (e) { this.master.gain.value = m ? 0 : 0.6; }
    }
  }
  toggleMute() { this.setMuted(!this.muted); return this.muted; }

  /* ----------Primitive-Bausteine ---------- */
  _tone(opts) {
    if (!this.ctx) return;
    try {
      const t = opts.time != null ? opts.time : this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = opts.type || 'square';
      o.frequency.setValueAtTime(opts.freq, t);
      if (opts.slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(1, opts.slideTo), t + (opts.dur || 0.1));
      const peak = opts.gain != null ? opts.gain : 0.2;
      const atk = opts.attack != null ? opts.attack : 0.005;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + atk);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (opts.dur || 0.1));
      o.connect(g);
      g.connect(opts.dest || this.sfxGain);
      o.start(t);
      o.stop(t + (opts.dur || 0.1) + 0.05);
    } catch (e) {}
  }

  _noise(opts) {
    if (!this.ctx || !this._noiseBuf) return;
    try {
      const t = opts.time != null ? opts.time : this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuf;
      src.loop = true;
      const f = this.ctx.createBiquadFilter();
      f.type = opts.filterType || 'lowpass';
      f.frequency.setValueAtTime(opts.filterFreq || 1000, t);
      if (opts.filterTo) f.frequency.exponentialRampToValueAtTime(Math.max(40, opts.filterTo), t + (opts.dur || 0.2));
      const g = this.ctx.createGain();
      const peak = opts.gain != null ? opts.gain : 0.3;
      g.gain.setValueAtTime(peak, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (opts.dur || 0.2));
      src.connect(f); f.connect(g); g.connect(opts.dest || this.sfxGain);
      src.start(t);
      src.stop(t + (opts.dur || 0.2) + 0.05);
    } catch (e) {}
  }

  _freqFromMidi(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  /* ---------- SFX ---------- */
  shoot() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this._lastShot < 0.045) return; // throttlen
    this._lastShot = now;
    this._tone({ type: 'square', freq: 880, slideTo: 220, dur: 0.07, gain: 0.05 });
  }

  explosion(size) { // size 0..1
    const s = clamp(size == null ? 0.5 : size, 0, 1);
    this._noise({ filterFreq: 900 + 900 * s, filterTo: 60, dur: 0.30 + 0.35 * s, gain: 0.25 + 0.3 * s });
    this._tone({ type: 'sine', freq: 160 - 60 * s, slideTo: 40, dur: 0.25 + 0.2 * s, gain: 0.25 + 0.2 * s });
  }

  hit() {
    this._tone({ type: 'sawtooth', freq: 300, slideTo: 90, dur: 0.18, gain: 0.22 });
    this._noise({ filterFreq: 1600, filterTo: 200, dur: 0.12, gain: 0.12 });
  }

  coin() {
    this._tone({ type: 'sine', freq: 1320, dur: 0.06, gain: 0.12 });
    this._tone({ type: 'sine', freq: 1760, dur: 0.09, gain: 0.12, time: this.ctx ? this.ctx.currentTime + 0.055 : 0 });
  }

  powerup() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    [60, 64, 67, 72].forEach((m, i) => {
      this._tone({ type: 'triangle', freq: this._freqFromMidi(m), dur: 0.10, gain: 0.14, time: t0 + i * 0.055 });
    });
  }

  bomb() {
    this._noise({ filterFreq: 3000, filterTo: 60, dur: 0.7, gain: 0.4 });
    this._tone({ type: 'sine', freq: 220, slideTo: 30, dur: 0.6, gain: 0.35 });
  }

  warning() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      this._tone({ type: 'square', freq: 620, dur: 0.16, gain: 0.12, time: t0 + i * 0.30 });
      this._tone({ type: 'square', freq: 440, dur: 0.16, gain: 0.12, time: t0 + i * 0.30 + 0.15 });
    }
  }

  wave() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    [67, 72, 76].forEach((m, i) => {
      this._tone({ type: 'triangle', freq: this._freqFromMidi(m), dur: 0.14, gain: 0.13, time: t0 + i * 0.09 });
    });
  }

  click() {
    this._tone({ type: 'square', freq: 500, slideTo: 700, dur: 0.05, gain: 0.08 });
  }

  /* ---------- Musik (einfacher Loop) ---------- */
  // Bass (A-Moll-feel): Am F C G — als Achtel
  _bassSeq() { return [45, 45, 48, 48, 41, 41, 43, 43]; } // A2 A2 C3 C3 F2 F2 G2 G2
  // Lead: A-Moll-Pentatonik-Arpeggio (16tel)
  _arpSeq() { return [69, 72, 76, 79, 76, 72, 81, 76]; }

  startMusic() {
    if (!this.ctx || this._musicRunning) return;
    this._musicRunning = true;
    this._musicStep = 0;
    this._nextNoteTime = this.ctx.currentTime + 0.1;
    const self = this;
    this._musicTimer = setInterval(function () { self._scheduleMusic(); }, 30);
  }

  stopMusic() {
    this._musicRunning = false;
    if (this._musicTimer) { clearInterval(this._musicTimer); this._musicTimer = null; }
  }

  _scheduleMusic() {
    if (!this.ctx || !this._musicRunning) return;
    const spb = 60 / 128 / 4; // 128 BPM, 16tel-Noten
    const bass = this._bassSeq();
    const arp = this._arpSeq();
    while (this._nextNoteTime < this.ctx.currentTime + 0.15) {
      const step = this._musicStep;
      const t = this._nextNoteTime;
      // Bass auf Achteln
      if (step % 2 === 0) {
        const note = bass[((step / 2) | 0) % bass.length];
        this._tone({ type: 'sawtooth', freq: this._freqFromMidi(note), dur: spb * 1.8, gain: 0.5, attack: 0.01, dest: this.musicGain, time: t });
      }
      // Lead-Arpeggio auf jedem 16tel
      const anote = arp[step % arp.length];
      this._tone({ type: 'square', freq: this._freqFromMidi(anote), dur: spb * 0.9, gain: 0.16, dest: this.musicGain, time: t });
      // Hat auf den off-beats
      if (step % 2 === 1) {
        this._noise({ filterType: 'highpass', filterFreq: 6000, dur: 0.03, gain: 0.10, dest: this.musicGain, time: t });
      }
      this._nextNoteTime += spb;
      this._musicStep = (step + 1) % 32;
    }
  }
}

// Globale Instanz
const SoundFX = new Sound();