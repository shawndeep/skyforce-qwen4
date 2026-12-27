'use strict';
/* ============================================================
   audio.js — Web-Audio-Synth (SFX + stimmungsbasierte Musik-Tracks)
   Alles wird zur Laufzeit generiert, keine Assets.
   Der AudioContext startet direkt beim Laden, sofern der Browser
   Autoplay erlaubt — sonst bei der ersten Nutzer-Geste (siehe
   autostart()/unlock() und main.js).
   ============================================================ */

/* Eigenstaendige Klemm-Funktion (clamp): audio.js laeuft auch ohne
   config.js — audio-test.html laedt nur dieses Skript */
function audioClamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

/* ---------- Musik-Tracks ----------
   Jeder Track: bpm, div (Steps pro Schlag: 2=Achtel, 4=16tel),
   len (Musterlänge in Steps), optional gain (relativer Lautstaerke-Faktor)
   und play(self, step, t, spb). */
const MUSIC_BASE_GAIN = 1.0; // globale Musik-Lautstaerke (wirkt fuer Spiel UND audio-test.html)

const MUSIC_TRACKS = {
  /* Menü & Shop: ruhig, schwebend (84 BPM, C-Dur: Cmaj7 Am7 Fmaj7 G) */
  menu: {
    bpm: 84, div: 2, len: 32,
    play(self, step, t, spb) {
      const ci = ((step / 8) | 0) % 4; // Akkordindex — sicher über jede Loop-Länge
      const chords = [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 67]];
      const roots = [48, 45, 41, 43];
      if (step % 8 === 0) { // weicher Pad + Sub pro Takt
        const ch = chords[ci];
        for (let i = 0; i < ch.length; i++) {
          self._tone({ type: 'triangle', freq: self._freqFromMidi(ch[i]), dur: 2.9, gain: 0.05, attack: 0.5, dest: self.musicGain, time: t });
        }
        self._tone({ type: 'sine', freq: self._freqFromMidi(roots[ci]), dur: 2.6, gain: 0.11, attack: 0.3, dest: self.musicGain, time: t });
      }
      // Glocken-Melodie mit Echo
      const bells = { 3: 72, 10: 76, 19: 79, 26: 74 };
      if (bells[step] != null) {
        self._tone({ type: 'sine', freq: self._freqFromMidi(bells[step]), dur: 0.9, gain: 0.085, attack: 0.01, dest: self.musicGain, time: t });
        self._tone({ type: 'sine', freq: self._freqFromMidi(bells[step]), dur: 0.7, gain: 0.03, attack: 0.01, dest: self.musicGain, time: t + spb * 2 });
      }
    },
  },

  /* Menü-Variante „Nachtfunk": gediegener Groove über standhaftem D-Pedal
     (82 BPM, D-Moll: Gm Bb Dm Dm) — Nachbau des hochgeladenen Menu-Tracks.
     Four-on-the-floor-Kick, Achtel-Hats mit Ghost-16teln, Motif D4·D5 /
     D4·C5 / D4·A4 / D4·Bb mit punktiertem Achtel-Echo. 8-Takt-Schleife
     (~23 s, wie das Original) mit Noise-Sweep je Loop-Hälfte, Glitzer
     alle zwei Takte und einem helleren letzten Takt als Übergang. */
  menufunk: {
    name: 'Nachtfunk',
    bpm: 82, div: 4, len: 128,
    play(self, step, t, spb) {
      const ci = ((step / 16) | 0) % 4; // Akkordindex — 1 Takt = 16 Steps
      const chords = [[55, 58, 62, 67], [58, 62, 65, 70], [62, 65, 69, 74], [62, 65, 69, 74]];
      const roots = [43, 46, 38, 38]; // G2 Bb2 D2 D2
      const inBar = step % 16;
      if (inBar === 0) { // Pad-Schleier + Grundton pro Takt
        const ch = chords[ci];
        for (let i = 0; i < ch.length; i++) {
          self._tone({ type: 'triangle', freq: self._freqFromMidi(ch[i]), dur: 3.3, gain: 0.042, attack: 0.55, dest: self.musicGain, time: t });
        }
        self._tone({ type: 'sine', freq: self._freqFromMidi(roots[ci]), dur: spb * 5, gain: 0.24, attack: 0.01, dest: self.musicGain, time: t });
      }
      if (inBar === 14) { // Quint-Pickup in den nächsten Takt (Bass bleibt in der Mitte eine Weile weg)
        self._tone({ type: 'sine', freq: self._freqFromMidi(roots[ci] + 7), dur: spb * 1.5, gain: 0.12, attack: 0.008, dest: self.musicGain, time: t });
      }
      if (step % 4 === 0) { // Kick (Four-on-the-floor)
        self._tone({ type: 'sine', freq: 128, slideTo: 42, dur: 0.09, gain: 0.25, attack: 0.002, dest: self.musicGain, time: t });
      }
      if (inBar === 4 || inBar === 12) { // weiche Snare auf Schlag 2 & 4
        self._noise({ filterType: 'highpass', filterFreq: 1900, dur: 0.08, gain: 0.085, dest: self.musicGain, time: t });
      }
      if (step % 2 === 0) { // Achtel-Hats, Off-Beat etwas betont
        self._noise({ filterType: 'highpass', filterFreq: step % 4 === 2 ? 7600 : 6800, dur: 0.022, gain: step % 4 === 2 ? 0.05 : 0.036, dest: self.musicGain, time: t });
      }
      if (inBar % 4 === 3) { // Ghost-16tel als Drive
        self._noise({ filterType: 'highpass', filterFreq: 8500, dur: 0.015, gain: 0.018, dest: self.musicGain, time: t });
      }
      // Melodie-Motiv: standhafter D4-Pedal-Ton auf jeder Note + wandernde
      // Oberton (D5 C5 A4 Bb) auf den Achtel-Offbeats — dasselbe Rif je Takt,
      // mit punktiertem Achtel-Echo auf den wandernden Tönen
      const movers = [74, 72, 69, 70];
      if (inBar % 4 === 0) {
        self._tone({ type: 'triangle', freq: self._freqFromMidi(62), dur: 0.42, gain: 0.05, attack: 0.008, dest: self.musicGain, time: t });
      } else if (inBar % 4 === 2 && step !== 114) { // letzter Takt „atmet": kein D5 zum Anfang
        const note = movers[(inBar / 4) | 0];
        self._tone({ type: 'triangle', freq: self._freqFromMidi(note), dur: spb * 1.8, gain: 0.085, attack: 0.01, dest: self.musicGain, time: t });
        self._tone({ type: 'triangle', freq: self._freqFromMidi(note), dur: spb * 1.4, gain: 0.03, attack: 0.01, dest: self.musicGain, time: t + spb * 3 });
      }
      // Hochglitzer alle zwei Takte (letztes 16tel vor dem Taktwechsel, A5/D6 im Wechsel)
      const spark = { 15: 81, 47: 81, 79: 86, 111: 86 };
      if (spark[step] != null) {
        self._tone({ type: 'sine', freq: self._freqFromMidi(spark[step]), dur: 0.55, gain: 0.032, attack: 0.01, dest: self.musicGain, time: t });
      }
      // Cineastischer Sweep teilt die ~23-s-Schleife in zwei fühlbare Hälften
      if (step === 0 || step === 64) {
        self._noise({ filterType: 'highpass', filterFreq: 250, filterTo: 5500, dur: 1.6, gain: 0.042, dest: self.musicGain, time: t });
      }
      // Letzter Takt heller wie das Original-Schwänzchen: A5-Schimmer im Pad
      // + D6-Glimmen als Übergang zur Loop-Schleife
      if (step === 112) {
        self._tone({ type: 'triangle', freq: self._freqFromMidi(81), dur: 3.0, gain: 0.03, attack: 0.4, dest: self.musicGain, time: t });
      }
      if (step === 127) {
        self._tone({ type: 'sine', freq: self._freqFromMidi(86), dur: 0.8, gain: 0.035, attack: 0.01, dest: self.musicGain, time: t });
      }
    },
  },

  /* Track „Intro": dunkler Bogen vom Stillfeld zum Groove
     (82 BPM, D-Moll: Gm Bb Dm Dm) — Nachbau des hochgeladenen Start-Intros.
     Zwei Takte Dunkelschritt (tiefe Gm-Drone + sparsame Motif-Anrisse A4/Bb/D5),
     dann der Drop mit Tieffrequenz-Knall und einem standhaften D-Pedal-Bass
     (wie im Original — der Bass bleibt fast durchgehend auf D2, waehrend die Akkorde
     Gm/Bb/Dm darueberziehen). 16-Takt-Bogen (~47 s): Groove, halber Break
     (Bass raus, Signatur-Motiv D4-Pedal + D5/C5/A4/Bb solo), Hook (zweite
     Haelfte eine Oktav hoeher), Build mit Riser + A5-Stichen — und die
     Schleife faellt zurueck ins Dunkle. */
  startintro: {
    name: 'Intro',
    gain: 1.25, // +25 % Lautstaerke — der Start-Track soll praegnant sein
    bpm: 82, div: 4, len: 256,
    play(self, step, t, spb) {
      const bar = (step / 16) | 0; // Takt 0..15
      const inBar = step % 16;
      const inBreak = bar === 6 || bar === 7;
      const chords = [[55, 58, 62, 67], [58, 62, 65, 70], [62, 65, 69, 74], [62, 65, 69, 74]]; // Gm Bb Dm Dm
      const ci = (((bar - 2) % 4) + 4) % 4; // Akkordindex — ab Takt 3 (Groove) zaehlen

      /* Takt 1–2: Dunkler Einstieg — tiefe Gm-Voicing + D-Drone, dazu die
         sparsamen Anrisse der spaeteren Motiv-Toene (A4 Bb4 D5) */
      if (step === 0) {
        const low = [43, 46, 50, 55]; // G2 Bb2 D3 G3
        for (let i = 0; i < low.length; i++) {
          self._tone({ type: 'triangle', freq: self._freqFromMidi(low[i]), dur: 6.4, gain: 0.038, attack: 1.3, dest: self.musicGain, time: t });
        }
        self._tone({ type: 'sine', freq: self._freqFromMidi(38), dur: 6.6, gain: 0.13, attack: 1.0, dest: self.musicGain, time: t });
      }
      const tease = { 10: 69, 20: 70, 28: 74 };
      if (tease[step] != null) {
        self._tone({ type: 'triangle', freq: self._freqFromMidi(tease[step]), dur: 1.0, gain: 0.05, attack: 0.02, dest: self.musicGain, time: t });
        self._tone({ type: 'triangle', freq: self._freqFromMidi(tease[step]), dur: 0.8, gain: 0.02, attack: 0.02, dest: self.musicGain, time: t + spb * 4 });
      }
      // Riser, der genau auf den Drop (Takt 3) zeigt
      if (step === 24) {
        self._noise({ filterType: 'highpass', filterFreq: 200, filterTo: 5200, dur: spb * 8, gain: 0.05, dest: self.musicGain, time: t });
      }

      /* Takt 3: der Drop — Tiefboom + helle Splash-Schicht */
      if (step === 32) {
        self._tone({ type: 'sine', freq: 60, slideTo: 28, dur: 0.7, gain: 0.34, attack: 0.005, dest: self.musicGain, time: t });
        self._noise({ filterType: 'highpass', filterFreq: 8500, dur: 0.45, gain: 0.055, dest: self.musicGain, time: t });
      }

      /* Pad + Bass ab Takt 3: Akkorde je Takt, Bass bleibt am D-Pedal */
      if (inBar === 0 && bar >= 2) {
        const ch = chords[ci];
        for (let i = 0; i < ch.length; i++) {
          self._tone({ type: 'triangle', freq: self._freqFromMidi(ch[i]), dur: 3.3, gain: 0.042, attack: 0.55, dest: self.musicGain, time: t });
        }
        if (!inBreak) { // im Break haelt der Bass eine Pause — das Motiv allein
          self._tone({ type: 'sine', freq: self._freqFromMidi(38), dur: spb * 15, gain: 0.26, attack: 0.012, dest: self.musicGain, time: t });
        }
      }
      // Oktav-Pickups (D3) als Leben: Groove-Enden + Hook-Mitte
      if (inBar === 15 && (bar === 3 || bar === 5)) {
        self._tone({ type: 'sine', freq: self._freqFromMidi(50), dur: spb * 2, gain: 0.075, attack: 0.008, dest: self.musicGain, time: t });
      }
      if (inBar === 12 && bar >= 8 && !inBreak && bar % 2 === 1) {
        self._tone({ type: 'sine', freq: self._freqFromMidi(50), dur: spb * 1.5, gain: 0.09, attack: 0.008, dest: self.musicGain, time: t });
      }

      /* Trommeln: Four-on-the-floor, Snare auf 2 & 4, Achtel-Hats */
      if (bar >= 2 && step % 4 === 0 && (!inBreak || inBar % 8 === 0)) {
        self._tone({ type: 'sine', freq: 128, slideTo: 42, dur: 0.09, gain: inBreak ? 0.17 : 0.25, attack: 0.002, dest: self.musicGain, time: t });
      }
      if ((inBar === 4 || inBar === 12) && bar >= 2 && !inBreak) {
        self._noise({ filterType: 'highpass', filterFreq: 2100, dur: 0.08, gain: 0.1, dest: self.musicGain, time: t });
      }
      // Snare-Lauf in den drei letzten 16teln vor dem Zurueckfallen
      if (bar === 15 && inBar >= 13) {
        self._noise({ filterType: 'highpass', filterFreq: 2300, dur: 0.05, gain: 0.04 + (inBar - 13) * 0.016, dest: self.musicGain, time: t });
      }
      if (bar >= 2 && step % 2 === 0 && !(bar === 15 && inBar >= 12)) {
        if (inBreak) { // Break: zuruehaltende Achtel-Hats
          self._noise({ filterType: 'highpass', filterFreq: 7200, dur: 0.02, gain: 0.035, dest: self.musicGain, time: t });
        } else {
          self._noise({ filterType: 'highpass', filterFreq: step % 4 === 2 ? 7600 : 6800, dur: 0.022, gain: step % 4 === 2 ? 0.05 : 0.036, dest: self.musicGain, time: t });
        }
      }

      /* Motiv: D4-Pedal-Ton auf jeder Note + wandernde Toene auf den Off-Beats.
         Takt 5–6: Anrisse (A4 Bb4 G4) — Takt 7–8: Signature solo im Break —
         Takt 9–14: Hook, zweite Haelfte eine Oktav hoeher — Takt 15: Climb. */
      if (bar >= 4) {
        if (inBar % 4 === 0) {
          self._tone({ type: 'triangle', freq: self._freqFromMidi(62), dur: 0.42, gain: 0.05, attack: 0.008, dest: self.musicGain, time: t });
        } else if (inBar % 4 === 2) {
          const teaseMv = [69, 70, 67, 69];
          const octaveUp = (bar === 12 || bar === 13) ? [86, 84, 81, 82] : null;
          const climb = bar === 15 ? [74, 77, 81, 74] : null;
          const mv = bar < 6 ? teaseMv[(inBar / 4) | 0] : (octaveUp || climb || [74, 72, 69, 70])[(inBar / 4) | 0];
          const g = bar < 6 ? 0.065 : (octaveUp ? 0.06 : 0.09);
          self._tone({ type: 'triangle', freq: self._freqFromMidi(mv), dur: spb * 1.8, gain: g, attack: 0.01, dest: self.musicGain, time: t });
          self._tone({ type: 'triangle', freq: self._freqFromMidi(mv), dur: spb * 1.4, gain: g * 0.36, attack: 0.01, dest: self.musicGain, time: t + spb * 3 });
        }
      }

      /* Dunkles Schimmer-Glimmen (A5) auf den letzten 16teln der Takte 11/13 */
      if (inBar === 15 && (bar === 10 || bar === 12)) {
        self._tone({ type: 'sine', freq: self._freqFromMidi(81), dur: 0.55, gain: 0.03, attack: 0.01, dest: self.musicGain, time: t });
      }
      /* Build (Takt 15–16): A5-Stiche auf jeder Note + zwei Riser-Schichten */
      if (bar === 14 && inBar % 4 === 0) {
        self._tone({ type: 'sine', freq: self._freqFromMidi(81), dur: 0.6, gain: 0.05, attack: 0.01, dest: self.musicGain, time: t });
      }
      if (bar === 15 && inBar % 4 === 0 && inBar < 12) {
        self._tone({ type: 'sine', freq: self._freqFromMidi(81), dur: 0.55, gain: 0.055, attack: 0.01, dest: self.musicGain, time: t });
      }
      if (step === 224) {
        self._noise({ filterType: 'highpass', filterFreq: 300, filterTo: 6000, dur: spb * 28, gain: 0.05, dest: self.musicGain, time: t });
      }
      if (step === 240) {
        self._noise({ filterType: 'highpass', filterFreq: 400, filterTo: 8000, dur: spb * 14, gain: 0.045, dest: self.musicGain, time: t });
      }
      /* Sweep markiert den Einstieg in den Break */
      if (step === 96) {
        self._noise({ filterType: 'highpass', filterFreq: 250, filterTo: 5500, dur: 1.6, gain: 0.045, dest: self.musicGain, time: t });
      }
    },
  },

  /* ---------- Gameplay-Tracks (Teil der kontinuierlichen Playlist) ----------
     Reihenfolge + Auto-Weiterschaltung: siehe MUSIC_PLAYLIST. Namen siehe name-Feld. */

  /* A — "Warm Flow": warmer Synthwave-Groove (104 BPM, Am7 Fmaj7 Cmaj7 G).
     Weicher Triangle-Bass, lange Pads, sparsame Melodie statt Dauer-Arpeggio.
     8-Takt-Schleife (128 Steps) mit 4 Melodie-Phrasen — läuft endlos. */
  actionA: {
    name: 'Warm Flow',
    bpm: 104, div: 4, len: 128,
    play(self, step, t, spb) {
      const ci = ((step / 8) | 0) % 4; // Akkordindex — sicher über jede Loop-Länge
      const chords = [[57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 64, 67], [55, 59, 62, 67]];
      const roots = [45, 41, 48, 43]; // A2 F2 C3 G2
      if (step % 8 === 0) { // warmer Pad-Umschlag pro Akkord
        const ch = chords[ci];
        for (let i = 0; i < ch.length; i++) {
          self._tone({ type: 'triangle', freq: self._freqFromMidi(ch[i]), dur: 3.2, gain: 0.04, attack: 0.6, dest: self.musicGain, time: t });
        }
      }
      const inBar = step % 8;
      if (inBar === 0 || inBar === 3 || inBar === 4 || inBar === 6) { // syncopierter Weich-Bass
        const n = roots[ci] + (inBar === 6 ? 7 : 0); // quint auf dem letzten Stoß
        self._tone({ type: 'triangle', freq: self._freqFromMidi(n), dur: spb * 1.7, gain: 0.28, attack: 0.012, dest: self.musicGain, time: t });
      }
      if (step % 4 === 0) { // sanfter Kick auf jeder Note
        self._tone({ type: 'sine', freq: 130, slideTo: 40, dur: 0.09, gain: 0.24, attack: 0.002, dest: self.musicGain, time: t });
      }
      if (step % 4 === 2) { // zartes Hat
        self._noise({ filterType: 'highpass', filterFreq: 7000, dur: 0.025, gain: 0.045, dest: self.musicGain, time: t });
      }
      // Triangel-Melodie mit Echo: 4 Phrasen à 32 Steps, damit sich die
      // Schleife über 8 Takte entwickelt statt sich nach 2 Takten zu wholen
      const sect = (step / 32) | 0; // Phrase 0..3
      const local = step % 32;
      const phrases = [
        { 2: 76, 6: 79, 10: 76, 14: 72, 18: 79, 22: 76, 26: 74, 30: 71 },
        { 0: 76, 4: 79, 6: 81, 12: 79, 16: 76, 20: 74, 24: 72, 28: 71 },
        { 2: 81, 8: 79, 12: 76, 14: 79, 18: 81, 24: 79, 26: 76, 30: 74 },
        { 2: 72, 6: 74, 10: 76, 14: 79, 16: 76, 22: 74, 26: 72, 30: 69 },
      ];
      const note = phrases[sect][local];
      if (note != null) {
        self._tone({ type: 'triangle', freq: self._freqFromMidi(note), dur: 0.55, gain: 0.085, attack: 0.01, dest: self.musicGain, time: t });
        self._tone({ type: 'triangle', freq: self._freqFromMidi(note), dur: 0.4, gain: 0.03, attack: 0.01, dest: self.musicGain, time: t + spb * 3 });
      }
    },
  },

  /* B — "Höhenflug": helles, luftiges Chiptune (118 BPM, C G Am F).
     Pluck-Arpeggio auf Achteln + Echo, weicher Sinus-Bass, Hochglitzer.
     8-Takt-Schleife (128 Steps) mit 4 Arpeggio-Phrasen — läuft endlos. */
  actionB: {
    name: 'Höhenflug',
    bpm: 118, div: 4, len: 128,
    play(self, step, t, spb) {
      const ci = ((step / 8) | 0) % 4; // Akkordindex — sicher über jede Loop-Länge
      const chords = [[60, 64, 67, 72], [59, 62, 67, 74], [57, 60, 64, 69], [53, 57, 60, 65]];
      const roots = [48, 43, 45, 41]; // C3 G2 A2 F2
      if (step % 2 === 0) { // weicher Bass auf Achteln, Oktav-Sprung am Taktende
        const bn = roots[ci] + (step % 8 === 6 ? 12 : 0);
        self._tone({ type: 'sine', freq: self._freqFromMidi(bn), dur: spb * 1.2, gain: 0.20, attack: 0.008, dest: self.musicGain, time: t });
      }
      if (step % 8 === 0 || step % 8 === 4) { // ganz sanfter Kick
        self._tone({ type: 'sine', freq: 120, slideTo: 40, dur: 0.08, gain: 0.18, attack: 0.002, dest: self.musicGain, time: t });
      }
      if (step % 4 === 2) { // "Shhh"-Hat, sehr leise
        self._noise({ filterType: 'highpass', filterFreq: 8000, dur: 0.02, gain: 0.04, dest: self.musicGain, time: t });
      }
      // Luftiges Pluck-Arpeggio mit Echo: 4 Phrasen à 32 Steps, jede mit
      // eigener Richtung (aufwärts/abwärts/Welle/Sprung) — die Schleife
      // entwickelt sich über 8 Takte statt sich nach 2 Takten zu wholen.
      const sect = (step / 32) | 0; // Phrase 0..3
      const local = step % 32;
      if (step % 2 === 0) {
        const ch = chords[ci];
        const e = (local / 2) | 0; // Achtel-Index innerhalb der Phrase (0..15)
        let note;
        if (sect === 0) note = ch[e % 4];                        // aufwärts
        else if (sect === 1) note = ch[3 - (e % 4)];             // abwärts
        else if (sect === 2) note = ch[[0, 1, 2, 3, 3, 2, 1, 0][e % 8]]; // Welle
        else note = ch[(e + ((e / 2) | 0)) % 4];                 // sprunghaft
        self._tone({ type: 'triangle', freq: self._freqFromMidi(note), dur: spb * 1.5, gain: 0.09, attack: 0.005, dest: self.musicGain, time: t });
        self._tone({ type: 'triangle', freq: self._freqFromMidi(note), dur: spb * 1.2, gain: 0.03, attack: 0.005, dest: self.musicGain, time: t + spb * 3 });
      }
      // Hochglitzer: je einer pro Phrase, unterschiedliche Höhe & Position
      const spark = { 14: 84, 38: 88, 70: 86, 118: 91 };
      if (spark[step] != null) {
        self._tone({ type: 'sine', freq: self._freqFromMidi(spark[step]), dur: 0.5, gain: 0.04, attack: 0.01, dest: self.musicGain, time: t });
      }
    },
  },

  /* C — "Cinematic Pulse": weicher, treibender Puls (120 BPM, Dm Bb F G).
     Gedämpfter Achtel-Bass, cineastische Pads, melodischer Hook mit Echo.
     8-Takt-Schleife (128 Steps) mit 4 Hook-Phrasen — läuft endlos. */
  actionC: {
    name: 'Cinematic Pulse',
    bpm: 120, div: 4, len: 128,
    play(self, step, t, spb) {
      const ci = ((step / 8) | 0) % 4; // Akkordindex — sicher über jede Loop-Länge
      const chords = [[62, 65, 69, 74], [58, 62, 65, 70], [57, 60, 65, 69], [55, 59, 62, 67]];
      const roots = [38, 34, 41, 36]; // D2 Bb1 F2 G2
      if (step % 8 === 0) { // warmer Pad-Schleier
        const ch = chords[ci];
        for (let i = 0; i < ch.length; i++) {
          self._tone({ type: 'triangle', freq: self._freqFromMidi(ch[i]), dur: 3.0, gain: 0.042, attack: 0.5, dest: self.musicGain, time: t });
        }
      }
      if (step % 2 === 0) { // gedämpfter Puls-Bass auf Achteln
        self._tone({ type: 'sawtooth', freq: self._freqFromMidi(roots[ci]), dur: spb * 1.3, gain: 0.22, attack: 0.008, dest: self.musicGain, time: t });
      }
      if (step % 4 === 0) { // runder Kick
        self._tone({ type: 'sine', freq: 125, slideTo: 42, dur: 0.09, gain: 0.28, attack: 0.002, dest: self.musicGain, time: t });
      }
      if (step % 4 === 2) { // dezentes Hat
        self._noise({ filterType: 'highpass', filterFreq: 6500, dur: 0.022, gain: 0.05, dest: self.musicGain, time: t });
      }
      // Melodischer Hook mit Echo: 4 Phrasen à 32 Steps (Aufstieg, Abstieg,
      // Höhepunkt, Ausklang) — die Schleife entwickelt sich über 8 Takte.
      const sect = (step / 32) | 0; // Phrase 0..3
      const local = step % 32;
      const hooks = [
        { 2: 69, 6: 74, 12: 70, 14: 77, 18: 72, 22: 76, 26: 74, 30: 71 }, // Aufstieg
        { 2: 74, 6: 77, 10: 70, 14: 65, 18: 69, 22: 72, 26: 74, 30: 71 }, // Gegenstück
        { 0: 74, 4: 77, 8: 82, 12: 77, 16: 81, 22: 77, 26: 74, 30: 71 },  // Höhepunkt
        { 2: 69, 8: 65, 12: 70, 18: 72, 22: 69, 26: 74, 30: 71 },         // Ausklang
      ];
      const note = hooks[sect][local];
      if (note != null) {
        self._tone({ type: 'triangle', freq: self._freqFromMidi(note), dur: 0.6, gain: 0.09, attack: 0.012, dest: self.musicGain, time: t });
        self._tone({ type: 'triangle', freq: self._freqFromMidi(note), dur: 0.45, gain: 0.032, attack: 0.012, dest: self.musicGain, time: t + spb * 4 });
      }
      // Cineastischer Schwell: heller Noise-Sweep zu Beginn jeder Loop-Hälfte,
      // strukturiert die 16-Sekunden-Schleife in zwei deutlich fühlbare Teile
      if (step === 0 || step === 64) {
        self._noise({ filterType: 'highpass', filterFreq: 250, filterTo: 5500, dur: 1.6, gain: 0.045, dest: self.musicGain, time: t });
      }
    },
  },

  /* Boss: dunkel & treibend (152 BPM, D-Moll: Dm Bb Gm A) */
  boss: {
    bpm: 152, div: 4, len: 32,
    play(self, step, t, spb) {
      const ci = ((step / 8) | 0) % 4; // Akkordindex — sicher über jede Loop-Länge
      const roots = [38, 34, 43, 45]; // D2 Bb1 G2 A2
      const tones = [
        [62, 65, 69, 74], // Dm
        [58, 62, 65, 70], // Bb
        [55, 58, 62, 67], // Gm
        [57, 61, 64, 69], // A (C# = Leading-Ton)
      ];
      if (step % 4 === 0) { // Kick (Four-on-the-floor)
        self._tone({ type: 'sine', freq: 150, slideTo: 42, dur: 0.10, gain: 0.5, attack: 0.002, dest: self.musicGain, time: t });
      }
      if (step % 16 === 4 || step % 16 === 12) { // Snare auf Schlag 2 & 4
        self._noise({ filterType: 'highpass', filterFreq: 1800, dur: 0.09, gain: 0.15, dest: self.musicGain, time: t });
      }
      if (step % 2 === 1) { // Hats auf den Off-Beats
        self._noise({ filterType: 'highpass', filterFreq: 7000, dur: 0.025, gain: 0.055, dest: self.musicGain, time: t });
      }
      if (step % 2 === 0) { // treibender Achtel-Bass
        self._tone({ type: 'sawtooth', freq: self._freqFromMidi(roots[ci]), dur: spb * 1.6, gain: 0.38, attack: 0.005, dest: self.musicGain, time: t });
      }
      const seq = [0, 2, 1, 3, 0, 2, 3, 1]; // schnelles Arpeggio
      const note = tones[ci][seq[step % 8]];
      self._tone({ type: 'sawtooth', freq: self._freqFromMidi(note), dur: spb * 0.85, gain: 0.10, attack: 0.004, dest: self.musicGain, time: t });
    },
  },

  /* Boss-Kandidat 1 - "Stahlregen": industrieller Maschinen-Kick
     (164 BPM, E-Moll: Em Em C D). Synkopierter Kick mit Schubstoessen,
     Achtel-Saege-Bass mit Oktavsprung, harte Akkord-Stabs und metallische
     Noise-Hiebe - hektische Maschinenarbeit. 4 Takte (64 Steps) ~ 5.9 s. */
  stahlregen: {
    name: 'Stahlregen',
    bpm: 164, div: 4, len: 64,
    play(self, step, t, spb) {
      const ci = ((step / 16) | 0) % 4; // Takt 0..3
      const inBar = step % 16;
      const roots = [40, 40, 36, 38]; // E2 E2 C2 D2
      const tones = [
        [52, 55, 59, 64], // Em
        [52, 55, 59, 64], // Em
        [48, 52, 55, 60], // C
        [50, 54, 57, 62], // D
      ];
      const ch = tones[ci];
      if (inBar === 0 || inBar === 8) { // Grundschlag auf Schlag 1 & 3
        self._tone({ type: 'sine', freq: 150, slideTo: 42, dur: 0.1, gain: 0.48, attack: 0.002, dest: self.musicGain, time: t });
      }
      if (inBar === 6 || inBar === 14) { // synkopische Schub-stoesse
        self._tone({ type: 'sine', freq: 140, slideTo: 44, dur: 0.08, gain: 0.3, attack: 0.002, dest: self.musicGain, time: t });
      }
      if (inBar === 4 || inBar === 12) { // Snare auf 2 & 4 + metallischer Clank
        self._noise({ filterType: 'highpass', filterFreq: 1900, dur: 0.08, gain: 0.14, dest: self.musicGain, time: t });
        self._noise({ filterType: 'highpass', filterFreq: 5200, dur: 0.05, gain: 0.05, dest: self.musicGain, time: t });
      }
      if (inBar % 2 === 1) { // Hats auf den Off-Beats
        self._noise({ filterType: 'highpass', filterFreq: 7200, dur: 0.024, gain: 0.05, dest: self.musicGain, time: t });
      }
      if (inBar % 2 === 0) { // Achtel-Bass, Oktavsprung am Taktende
        const bn = roots[ci] + (inBar === 14 ? 12 : 0);
        self._tone({ type: 'sawtooth', freq: self._freqFromMidi(bn), dur: spb * 1.6, gain: 0.3, attack: 0.005, dest: self.musicGain, time: t });
        self._tone({ type: 'sine', freq: self._freqFromMidi(bn), dur: spb * 1.6, gain: 0.14, attack: 0.005, dest: self.musicGain, time: t });
      }
      if (inBar === 2 || inBar === 10) { // harte Stabs (obere Oktave)
        for (let i = 0; i < ch.length; i++) {
          self._tone({ type: 'square', freq: self._freqFromMidi(ch[i] + 12), dur: spb * 1.2, gain: 0.032, attack: 0.004, dest: self.musicGain, time: t });
        }
      }
      if (step === 0) { // dunkler Sub-Knell zum Loop-Start
        self._tone({ type: 'sine', freq: 80, slideTo: 36, dur: 0.9, gain: 0.18, attack: 0.01, dest: self.musicGain, time: t });
      }
    },
  },

  /* Boss-Kandidat 2 - "Nachtmahr": gemachlicher Heavy-Marsch
     (132 BPM, A-Moll: Am F Dm E). Halbe Zeit - wuchtiger Kick auf Schlag 1,
     Snare mitten im Takt, Tom-Woge, dunkle Pads und ein unheimliches
     A4/G#4-Motiv (kleine Sekunde) - bedrohlich und traege.
     4 Takte (64 Steps) ~ 7.3 s. */
  nachtmahr: {
    name: 'Nachtmahr',
    bpm: 132, div: 4, len: 64,
    play(self, step, t, spb) {
      const ci = ((step / 16) | 0) % 4; // Takt 0..3
      const inBar = step % 16;
      const roots = [45, 41, 38, 40]; // A2 F2 D2 E2
      const tones = [
        [57, 60, 64, 69], // Am
        [53, 57, 60, 65], // F
        [50, 53, 57, 62], // Dm
        [52, 56, 59, 64], // E (G# = Leitton)
      ];
      const ch = tones[ci];
      if (inBar === 0) { // dunkler Pad-Schleier je Takt
        for (let i = 0; i < ch.length; i++) {
          self._tone({ type: 'triangle', freq: self._freqFromMidi(ch[i]), dur: spb * 14, gain: 0.05, attack: 0.6, dest: self.musicGain, time: t });
        }
      }
      if (inBar === 0 || inBar === 14) { // halbe Zeit: Kick auf 1, Pickup auf 4
        self._tone({ type: 'sine', freq: 130, slideTo: 38, dur: 0.14, gain: inBar === 0 ? 0.5 : 0.3, attack: 0.003, dest: self.musicGain, time: t });
      }
      if (inBar === 6) { // tomartiger Wogen-Schub
        self._tone({ type: 'sine', freq: 95, slideTo: 52, dur: 0.12, gain: 0.2, attack: 0.004, dest: self.musicGain, time: t });
      }
      if (inBar === 8) { // Snare mitten im Takt (halbe Zeit)
        self._noise({ filterType: 'highpass', filterFreq: 1500, dur: 0.11, gain: 0.16, dest: self.musicGain, time: t });
      }
      if (inBar % 4 === 2) { // sehr dezente Off-Beat-Hats
        self._noise({ filterType: 'highpass', filterFreq: 7000, dur: 0.02, gain: 0.028, dest: self.musicGain, time: t });
      }
      if (inBar === 0 || inBar === 8 || inBar === 12) { // Bass-Wurzeln
        const g = inBar === 0 ? 0.3 : (inBar === 8 ? 0.24 : 0.18);
        const d = inBar === 0 ? 6 : 2.6;
        self._tone({ type: 'sawtooth', freq: self._freqFromMidi(roots[ci]), dur: spb * d, gain: g, attack: 0.008, dest: self.musicGain, time: t });
        self._tone({ type: 'sine', freq: self._freqFromMidi(roots[ci]), dur: spb * (d - 0.2), gain: g * 0.7, attack: 0.008, dest: self.musicGain, time: t });
      }
      // unheimliches Motiv: A4 -> G#4 (kleine Sekunde), je zwei Takte
      const mel = { 8: 69, 12: 68, 40: 69, 44: 68 };
      if (mel[step] != null) {
        self._tone({ type: 'triangle', freq: self._freqFromMidi(mel[step]), dur: spb * 3, gain: 0.055, attack: 0.02, dest: self.musicGain, time: t });
        self._tone({ type: 'triangle', freq: self._freqFromMidi(mel[step]), dur: spb * 2, gain: 0.02, attack: 0.02, dest: self.musicGain, time: t + spb * 3 });
      }
      if (step === 0 || step === 32) { // dunkle Sub-Knaelle
        self._tone({ type: 'sine', freq: 74, slideTo: 32, dur: 1.0, gain: 0.2, attack: 0.01, dest: self.musicGain, time: t });
      }
    },
  },

  /* DEAKTIVIERT (2026-12-24): aus dem Boss-Pool entfernt — hoerbar nur noch
     auf der Testseite (Sektion 'Deactivated-Tracks').
     Boss-Kandidat 3 - "Wirbelsturm": hetzender Arpeggio-Sog
     (172 BPM, E-Phrygisch: Em F Em F). Sechszehntel-Arpeggio als Welle,
     zweite Taekt-Haelfte eine Oktave hoeher, Four-on-the-Floor-Kick und
     32tel-Spinup zum Loop-Ende - kreisender Sog mit phrygischer
     Secondentiefe (F ueber E). 4 Takte (64 Steps) ~ 5.6 s. */
  wirbelsturm: {
    name: 'Wirbelsturm',
    bpm: 172, div: 4, len: 64,
    play(self, step, t, spb) {
      const ci = ((step / 16) | 0) % 4; // Takt 0..3
      const inBar = step % 16;
      const roots = [40, 41, 40, 41]; // E2 F2 E2 F2
      const tones = [
        [64, 65, 67, 71], // Em (E F G B - F = phrygischer Secondenton)
        [65, 67, 69, 72], // F  (F G A C)
        [64, 65, 67, 71], // Em
        [65, 67, 69, 72], // F
      ];
      if (inBar % 4 === 0) { // Four-on-the-Floor-Kick
        self._tone({ type: 'sine', freq: 150, slideTo: 44, dur: 0.09, gain: 0.44, attack: 0.002, dest: self.musicGain, time: t });
      }
      if (inBar === 4 || inBar === 12) { // Snare auf 2 & 4
        self._noise({ filterType: 'highpass', filterFreq: 2000, dur: 0.08, gain: 0.13, dest: self.musicGain, time: t });
      }
      if (inBar % 4 === 2) { // Hats auf den Off-Beats
        self._noise({ filterType: 'highpass', filterFreq: 7500, dur: 0.022, gain: 0.05, dest: self.musicGain, time: t });
      }
      if (inBar % 2 === 0) { // Achtel-Bass-Puls auf der Wurzel
        self._tone({ type: 'sawtooth', freq: self._freqFromMidi(roots[ci]), dur: spb * 1.5, gain: 0.3, attack: 0.005, dest: self.musicGain, time: t });
        self._tone({ type: 'sine', freq: self._freqFromMidi(roots[ci]), dur: spb * 1.4, gain: 0.12, attack: 0.005, dest: self.musicGain, time: t });
      }
      // Arpeggio: Welle ueber 8 Steps, zweite Taekt-Haelfte eine Oktave hoeher
      const seq = [0, 1, 2, 3, 3, 2, 1, 2];
      const note = tones[ci][seq[inBar % 8]] + (inBar < 8 ? 0 : 12);
      self._tone({ type: 'square', freq: self._freqFromMidi(note), dur: spb * 0.8, gain: 0.07, attack: 0.003, dest: self.musicGain, time: t });
      // Spinup: zweite Haelfte des letzten Taktes mit 32tel-Schub
      if (ci === 3 && inBar >= 8) {
        self._tone({ type: 'square', freq: self._freqFromMidi(note), dur: spb * 0.4, gain: 0.028, attack: 0.002, dest: self.musicGain, time: t + spb / 2 });
      }
    },
  },

  /* Boss-Kandidat 4 - "Letzte Chance": heroische Anthemschlacht
     (150 BPM, D-Moll: Dm Bb F C). Four-on-the-Floor, Achtel-Bass, breiter
     Pad-Schleier und ein Melodie-Hook mit Echo; im letzten Takt zieht ein
     Snare-Build (16tel, steigend) in den Loop-Start - mit Sub-Knell und
     Crash-Schimmer. 4 Takte (64 Steps) ~ 6.4 s. */
  letztechance: {
    name: 'Letzte Chance',
    bpm: 150, div: 4, len: 64,
    play(self, step, t, spb) {
      const ci = ((step / 16) | 0) % 4; // Takt 0..3
      const inBar = step % 16;
      const roots = [38, 34, 41, 36]; // D2 Bb1 F2 C2
      const tones = [
        [62, 65, 69, 74], // Dm
        [58, 62, 65, 70], // Bb
        [57, 60, 65, 69], // F
        [55, 60, 64, 67], // C
      ];
      const ch = tones[ci];
      if (inBar === 0) { // breiter Pad-Schleier je Takt
        for (let i = 0; i < ch.length; i++) {
          self._tone({ type: 'triangle', freq: self._freqFromMidi(ch[i]), dur: spb * 14, gain: 0.04, attack: 0.35, dest: self.musicGain, time: t });
        }
      }
      if (inBar % 4 === 0) { // Four-on-the-Floor-Kick
        self._tone({ type: 'sine', freq: 145, slideTo: 42, dur: 0.1, gain: 0.46, attack: 0.002, dest: self.musicGain, time: t });
      }
      if (inBar === 4 || inBar === 12) { // Snare auf 2 & 4
        self._noise({ filterType: 'highpass', filterFreq: 2000, dur: 0.08, gain: 0.14, dest: self.musicGain, time: t });
      }
      if (inBar % 4 === 2) { // Hats auf den Off-Beats
        self._noise({ filterType: 'highpass', filterFreq: 7000, dur: 0.024, gain: 0.05, dest: self.musicGain, time: t });
      }
      if (inBar % 2 === 0) { // Achtel-Bass auf der Wurzel
        self._tone({ type: 'sawtooth', freq: self._freqFromMidi(roots[ci]), dur: spb * 1.6, gain: 0.3, attack: 0.005, dest: self.musicGain, time: t });
      }
      // Melodie-Hook mit Echo (je Takt eine Phrase)
      const mel = {
        0: 74, 6: 77, 8: 81, 12: 77,      // Dm: D5 F5 A5 F5
        16: 79, 22: 77, 24: 74, 30: 70,   // Bb: G5 F5 D5 Bb4
        32: 72, 38: 74, 40: 77, 46: 81,   // F: C5 D5 F5 A5
        48: 79, 54: 76, 56: 74, 62: 72,   // C: G5 E5 D5 C5
      };
      if (mel[step] != null) {
        self._tone({ type: 'triangle', freq: self._freqFromMidi(mel[step]), dur: spb * 3, gain: 0.09, attack: 0.01, dest: self.musicGain, time: t });
        self._tone({ type: 'triangle', freq: self._freqFromMidi(mel[step]), dur: spb * 2, gain: 0.032, attack: 0.01, dest: self.musicGain, time: t + spb * 3 });
      }
      // Snare-Build im letzten Takt: 16tel mit steigender Lautstaerke
      if (ci === 3 && inBar >= 8) {
        self._noise({ filterType: 'highpass', filterFreq: 2200, dur: 0.06, gain: 0.04 + (inBar - 8) * 0.011, dest: self.musicGain, time: t });
      }
      // Loop-Start: Sub-Knell + Crash-Schimmer
      if (step === 0) {
        self._tone({ type: 'sine', freq: 82, slideTo: 40, dur: 0.8, gain: 0.18, attack: 0.01, dest: self.musicGain, time: t });
        self._noise({ filterType: 'highpass', filterFreq: 4200, dur: 0.6, gain: 0.05, dest: self.musicGain, time: t });
      }
    },
  },

  /* Boss-Kandidat 5 - "Maschinenherz": kalte Maschinen-Pulse
     (144 BPM, C-Moll: Cm Ab Fm G). Herzschlag-Kick (lub-dub auf Schlag 1
     und 3), gechugter Achtel-Square-Bass, metallische Snare-Clanks und ein
     hohes Machine-Piep zum Loop-Ende - tückisch-gummiert.
     4 Takte (64 Steps) ~ 6.7 s. */
  maschinenherz: {
    name: 'Maschinenherz',
    bpm: 144, div: 4, len: 64,
    play(self, step, t, spb) {
      const ci = ((step / 16) | 0) % 4; // Takt 0..3
      const inBar = step % 16;
      const roots = [36, 32, 41, 43]; // C2 Ab1 F2 G2
      const tones = [
        [48, 51, 55, 60], // Cm
        [44, 48, 51, 56], // Ab
        [41, 44, 48, 53], // Fm
        [43, 47, 50, 55], // G (H = Leitton)
      ];
      const ch = tones[ci];
      if (inBar === 0) { // kalter Pad-Schleier je Takt
        for (let i = 0; i < ch.length; i++) {
          self._tone({ type: 'triangle', freq: self._freqFromMidi(ch[i]), dur: spb * 14, gain: 0.042, attack: 0.4, dest: self.musicGain, time: t });
        }
      }
      // Herzschlag-Kick: lub-dub auf Schlag 1 und 3
      if (inBar === 0 || inBar === 8) {
        self._tone({ type: 'sine', freq: 140, slideTo: 40, dur: 0.12, gain: 0.5, attack: 0.002, dest: self.musicGain, time: t });
      }
      if (inBar === 3 || inBar === 11) {
        self._tone({ type: 'sine', freq: 135, slideTo: 42, dur: 0.09, gain: 0.3, attack: 0.002, dest: self.musicGain, time: t });
      }
      if (inBar === 4 || inBar === 12) { // Snare + metallischer Clank
        self._noise({ filterType: 'highpass', filterFreq: 1800, dur: 0.09, gain: 0.15, dest: self.musicGain, time: t });
        self._noise({ filterType: 'highpass', filterFreq: 5500, dur: 0.05, gain: 0.055, dest: self.musicGain, time: t });
      }
      if (inBar % 2 === 1) { // Hats
        self._noise({ filterType: 'highpass', filterFreq: 7300, dur: 0.022, gain: 0.045, dest: self.musicGain, time: t });
      }
      if (inBar % 2 === 0) { // gechugter Achtel-Bass (Square + Sinus)
        self._tone({ type: 'square', freq: self._freqFromMidi(roots[ci]), dur: spb * 0.9, gain: 0.17, attack: 0.004, dest: self.musicGain, time: t });
        self._tone({ type: 'sine', freq: self._freqFromMidi(roots[ci]), dur: spb * 1.5, gain: 0.15, attack: 0.004, dest: self.musicGain, time: t });
      }
      if (inBar === 6 || inBar === 14) { // kalte Stabs
        for (let i = 0; i < ch.length; i++) {
          self._tone({ type: 'sawtooth', freq: self._freqFromMidi(ch[i] + 12), dur: spb * 1.4, gain: 0.028, attack: 0.005, dest: self.musicGain, time: t });
        }
      }
      // Maschinen-Piep: hohes G5-Paerchen zum Loop-Ende
      if (step === 56 || step === 60) {
        self._tone({ type: 'sine', freq: self._freqFromMidi(79), dur: 0.12, gain: 0.05, attack: 0.004, dest: self.musicGain, time: t });
      }
      // Herz-Knell: tiefer Schlag je zwei Takte
      if (step === 0 || step === 32) {
        self._tone({ type: 'sine', freq: 76, slideTo: 34, dur: 1.0, gain: 0.2, attack: 0.01, dest: self.musicGain, time: t });
      }
    },
  },

  /* Boss-Kandidat 6 - "Donnerbreak": Drum'n'Bass-Breakbeat
     (174 BPM, F-Moll: Fm Db Ab Eb). Gehackter Breakbeat mit
     Ghost-Snares, rollender Sub-Bass mit absinkendem Saege-Growl,
     kalter Pad-Schleier, sptes Motiv mit Echo — und ein Snare-
     Build, der in den Loop uebergeht. 4 Takte (64 Steps) ~ 5.5 s. */
  donnerbreak: {
    name: 'Donnerbreak',
    bpm: 174, div: 4, len: 64,
    play(self, step, t, spb) {
      const ci = ((step / 16) | 0) % 4; // Takt 0..3
      const inBar = step % 16;
      const roots = [29, 37, 32, 39]; // F1 Db2 Ab1 Eb2
      const tones = [
        [53, 56, 60, 65], // Fm
        [49, 53, 56, 61], // Db
        [44, 51, 56, 60], // Ab
        [51, 55, 58, 63], // Eb
      ];
      const ch = tones[ci];
      const root = roots[ci];
      if (inBar === 0) { // kalter Pad-Schleier je Takt
        for (let i = 0; i < ch.length; i++) {
          self._tone({ type: 'triangle', freq: self._freqFromMidi(ch[i]), dur: spb * 14, gain: 0.042, attack: 0.5, dest: self.musicGain, time: t });
        }
      }
      // Breakbeat-Kick: 1, die 3-and — plus Fill am Loop-Ende
      if (inBar === 0 || inBar === 6 || inBar === 10 || (ci === 3 && inBar === 14)) {
        self._tone({ type: 'sine', freq: 150, slideTo: 42, dur: 0.1, gain: 0.46, attack: 0.002, dest: self.musicGain, time: t });
      }
      // Snares auf Schlag 2 & 4 + Ghosts; im letzten Takt 16tel-Build
      if (ci === 3 && inBar >= 8) {
        self._noise({ filterType: 'highpass', filterFreq: 1900, dur: 0.07, gain: 0.07 + 0.06 * ((inBar - 8) / 7), dest: self.musicGain, time: t });
      } else if (inBar === 4 || inBar === 12) {
        self._noise({ filterType: 'highpass', filterFreq: 1850, dur: 0.09, gain: 0.15, dest: self.musicGain, time: t });
        self._noise({ filterType: 'highpass', filterFreq: 5300, dur: 0.05, gain: 0.05, dest: self.musicGain, time: t });
      } else if ((inBar === 7 || inBar === 15) && ci !== 3) {
        self._noise({ filterType: 'highpass', filterFreq: 2000, dur: 0.05, gain: 0.06, dest: self.musicGain, time: t });
      }
      if (inBar % 2 === 1) { // Hats
        self._noise({ filterType: 'highpass', filterFreq: 7300, dur: 0.022, gain: 0.045, dest: self.musicGain, time: t });
      }
      if (inBar === 14) { // offenes Hat
        self._noise({ filterType: 'highpass', filterFreq: 6800, dur: 0.1, gain: 0.05, dest: self.musicGain, time: t });
      }
      // rollender Sub: Sinus-Root + absinkender Saege-Growl
      if (inBar === 0 || inBar === 10) {
        self._tone({ type: 'sine', freq: self._freqFromMidi(root), dur: spb * 5, gain: 0.28, attack: 0.006, dest: self.musicGain, time: t });
        self._tone({ type: 'sawtooth', freq: self._freqFromMidi(root + 12), dur: spb * 4, gain: 0.06, attack: 0.006, dest: self.musicGain, time: t });
      }
      if (inBar === 6) { // synkopischer Schub
        self._tone({ type: 'sine', freq: self._freqFromMidi(root), dur: spb * 3, gain: 0.2, attack: 0.006, dest: self.musicGain, time: t });
      }
      if (ci === 3 && inBar === 12) { // Oktav-Pickup in den Loop-Start
        self._tone({ type: 'sine', freq: self._freqFromMidi(root + 12), dur: spb * 2, gain: 0.14, attack: 0.005, dest: self.musicGain, time: t });
      }
      // sparsames Motiv mit Echo
      const melody = { 8: 68, 12: 65, 24: 72, 30: 73, 40: 75, 46: 72, 56: 73, 60: 70 };
      if (melody[step] != null) {
        self._tone({ type: 'triangle', freq: self._freqFromMidi(melody[step]), dur: 0.9, gain: 0.075, attack: 0.02, dest: self.musicGain, time: t });
        self._tone({ type: 'triangle', freq: self._freqFromMidi(melody[step]), dur: 0.7, gain: 0.03, attack: 0.02, dest: self.musicGain, time: t + spb * 4 });
      }
      // Sub-Knell + Hochglanz-Scheuer im Loop-Start
      if (step === 0) {
        self._tone({ type: 'sine', freq: 58, slideTo: 27, dur: 0.9, gain: 0.17, attack: 0.01, dest: self.musicGain, time: t });
        self._noise({ filterType: 'highpass', filterFreq: 8500, dur: 0.35, gain: 0.035, dest: self.musicGain, time: t });
      }
    },
  },

  /* Boss-Kandidat 7 - "Brandbeschleuniger": Firestarter-artiger Big Beat
     (140 BPM, G-Moll: Gm Gm Eb D). Phased Drone-Bass mit Detune-
     Schwebung, scheppernde 16tel-Saege mit Verzerrungs-Bandpass,
     Big-Beat-Stomp, harte Snare, Siren-Glide im Wechsel rauf/runter
     — und im letzten Takt ein 4-Hitter-Hook. 4 Takte (64 Steps) ~ 6.9 s. */
  brandbeschleuniger: {
    name: 'Brandbeschleuniger',
    bpm: 140, div: 4, len: 64,
    play(self, step, t, spb) {
      const ci = ((step / 16) | 0) % 4; // Takt 0..3
      const inBar = step % 16;
      const roots = [31, 31, 39, 38]; // G1 G1 Eb2 D2 (Drone-Roots)

      // 1) Drone-Bass: langsamer Attack, zwei verstimmte Saegen
      //    (Schwebung zwischen den Detunes = "Phasing"-Effekt)
      if (inBar === 0) {
        const f = self._freqFromMidi(roots[ci]);
        self._tone({ type: 'sawtooth', freq: f, dur: spb * 15, gain: 0.09, attack: 0.35, dest: self.musicGain, time: t });
        self._tone({ type: 'sawtooth', freq: f * 1.007, dur: spb * 15, gain: 0.075, attack: 0.4, dest: self.musicGain, time: t });
      }

      // 2) Riff: scheppernde 16stel-Saege, Bandpass verleiht den
      //    "Verzerrungs"-Charakter; chromatische Abstiege
      const RIFF = [
        [43, 43, 46, 43, 43, 43, 50, 49, 48, 47, 46, 43, 50, 49, 48, 46], // Gm
        [43, 43, 46, 43, 43, 43, 50, 49, 48, 47, 46, 43, 50, 49, 48, 46], // Gm
        [51, 51, 54, 51, 51, 51, 58, 57, 56, 55, 54, 51, 58, 57, 56, 54], // Eb
        [50, 50, 54, 50, 50, 50, 57, 56, 55, 54, 53, 50, 57, 56, 55, 54]  // D (2. Haelfte gilt dem Hook)
      ];
      if (ci === 3 && inBar >= 8) {
        // 3) "Fire! Fire! Fire! Fire!" - 4-Hitter-Hook (G3 Bb3 C4 Eb4)
        if (inBar % 2 === 0) {
          const chant = [55, 58, 60, 63];
          const m = chant[(inBar - 8) / 2];
          self._tone({ type: 'square', freq: self._freqFromMidi(m), dur: 0.12, gain: 0.19, attack: 0.003, dest: self.musicGain, time: t });
        }
      } else {
        const m = RIFF[ci][inBar];
        self._tone({ type: 'sawtooth', freq: self._freqFromMidi(m), dur: spb * 0.9, gain: 0.185, attack: 0.002, dest: self.musicGain, time: t });
      }

      // 4) Kick: Big-Beat-Stomp (Sine 150 -> 42)
      if (inBar === 0 || inBar === 6 || inBar === 10) {
        self._tone({ type: 'sine', freq: 150, slideTo: 42, dur: 0.22, gain: 0.7, attack: 0.002, dest: self.musicGain, time: t });
      }

      // 5) Snare auf Schlag 2 und 4: Noise-Highpass + Sparkle
      if (inBar === 4 || inBar === 12) {
        self._noise({ filterType: 'highpass', filterFreq: 1850, dur: 0.16, gain: 0.36, dest: self.musicGain, time: t });
        self._noise({ filterType: 'highpass', filterFreq: 6800, dur: 0.05, gain: 0.13, dest: self.musicGain, time: t });
      }

      // 6) Offene Huete auf den Offbeats
      if (inBar % 4 === 2) {
        self._noise({ filterType: 'highpass', filterFreq: 7500, dur: 0.07, gain: 0.11, dest: self.musicGain, time: t });
      }

      // 7) Siren-Glide (Reifen quietschen): je Takt abwechselnd rauf/runter
      if (inBar === 14) {
        const up = (ci % 2 === 0);
        self._tone({ type: 'sawtooth', freq: up ? 480 : 1450, slideTo: up ? 1500 : 460, dur: spb * 1.8, gain: 0.16, attack: 0.16, filter: 1300, filterQ: 3.5, dest: self.musicGain, time: t });
      }

      // 8) Loop-Spitze: Sub-Thump + Crash nur bei Takt 0
      if (ci === 0 && inBar === 0) {
        self._tone({ type: 'sine', freq: 66, slideTo: 30, dur: 0.32, gain: 0.38, attack: 0.004, dest: self.musicGain, time: t });
        self._noise({ filterType: 'highpass', filterFreq: 5200, dur: 0.7, gain: 0.1, dest: self.musicGain, time: t });
      }
    },
  },

  /* Boss-Kandidat 8 - "Schallbruch": Donnerbreak-artiges D&B, dunkler und
     luftiger: tiefer Sub-Roll mit Slide-Growl, Cm-Ab-Fm-Bb-Progression,
     Breakdown-Takt mit Uhr-Ticks, Riser und Herz-Schlaegen, danach ein
     16tel-Snare-Build in die Rueckkehr. 4 Takte (64 Steps) ~ 5.45 s. */
  schallbruch: {
    name: 'Schallbruch',
    bpm: 176, div: 4, len: 64,
    play(self, step, t, spb) {
      const ci = ((step / 16) | 0) % 4; // Takt 0..3
      const inBar = step % 16;
      const roots = [36, 32, 29, 34]; // C2 Ab1 F1 Bb1 (Sub-Roots)
      const tones = [
        [48, 51, 55, 60], // Cm
        [44, 48, 51, 56], // Ab
        [41, 44, 48, 53], // Fm (Breakdown-Pad, tief)
        [46, 50, 53, 58], // Bb
      ];
      const ch = tones[ci];
      const root = roots[ci];

      // 1) Kalter Pad-Schleier je Takt (ausser im Breakdown)
      if (ci !== 2 && inBar === 0) {
        for (let i = 0; i < ch.length; i++) {
          self._tone({ type: 'triangle', freq: self._freqFromMidi(ch[i]), dur: spb * 14, gain: 0.042, attack: 0.5, dest: self.musicGain, time: t });
        }
      }

      if (ci === 2) {
        // 2) BREAKDOWN (Takt 3): kein Drum-Setup, stattdessen Sub-Bloom,
        //    Takt-Uhr und Riser — Spannung fuer die Rueckkehr
        if (inBar === 0) {
          // Sub-Bloom: Root mit langem Attack, dazu das tiefe Fm-Pad
          self._tone({ type: 'sine', freq: self._freqFromMidi(root), dur: spb * 15, gain: 0.26, attack: 0.9, dest: self.musicGain, time: t });
          for (let i = 0; i < ch.length; i++) {
            self._tone({ type: 'triangle', freq: self._freqFromMidi(ch[i]), dur: spb * 15, gain: 0.048, attack: 0.8, dest: self.musicGain, time: t });
          }
        }
        if (inBar < 8) {
          // 16tel-Ticks wie eine Uhr
          self._noise({ filterType: 'highpass', filterFreq: 9000, dur: 0.012, gain: 0.018, dest: self.musicGain, time: t });
        } else {
          // Riser: alle 16tel, Highpass und Gain steigen Schritt fuer Schritt
          const k = inBar - 8; // 0..7
          self._noise({ filterType: 'highpass', filterFreq: 1200 + 800 * k, dur: 0.05, gain: 0.025 + 0.011 * k, dest: self.musicGain, time: t });
        }
        // Herz-Schlaege: rasender Puls in der zweiten Haelfte
        if (inBar === 8 || inBar === 12) {
          self._tone({ type: 'sine', freq: 88, slideTo: 40, dur: 0.28, gain: 0.3, attack: 0.008, dest: self.musicGain, time: t });
        }
      } else {
        // 3) Breakbeat-Kick: 1, die 3-and — plus Fill am Loop-Ende
        if (inBar === 0 || inBar === 6 || inBar === 10 || (ci === 3 && inBar === 14)) {
          self._tone({ type: 'sine', freq: 150, slideTo: 42, dur: 0.1, gain: 0.46, attack: 0.002, dest: self.musicGain, time: t });
        }
        // 4) Snares auf 2 & 4 + Ghosts; im letzten Takt 16tel-Snare-Build
        if (ci === 3 && inBar >= 10) {
          self._noise({ filterType: 'highpass', filterFreq: 1900, dur: 0.07, gain: 0.07 + 0.09 * ((inBar - 10) / 5), dest: self.musicGain, time: t });
        } else if (inBar === 4 || inBar === 12) {
          self._noise({ filterType: 'highpass', filterFreq: 1850, dur: 0.09, gain: 0.15, dest: self.musicGain, time: t });
          self._noise({ filterType: 'highpass', filterFreq: 5300, dur: 0.05, gain: 0.05, dest: self.musicGain, time: t });
        } else if ((inBar === 7 || inBar === 15) && ci !== 3) {
          self._noise({ filterType: 'highpass', filterFreq: 2000, dur: 0.05, gain: 0.06, dest: self.musicGain, time: t });
        }
        // 5) Hats
        if (inBar % 2 === 1) {
          self._noise({ filterType: 'highpass', filterFreq: 7300, dur: 0.022, gain: 0.045, dest: self.musicGain, time: t });
        }
        // 6) Offenes Hat
        if (inBar === 14) {
          self._noise({ filterType: 'highpass', filterFreq: 6800, dur: 0.1, gain: 0.05, dest: self.musicGain, time: t });
        }
        // 7) Rollender Sub: Sinus-Root + Slide-Growl (Saege root+12 -> root+5,
        //    mit verstimmter zweiter Saege fuer Schwebung)
        if (inBar === 0 || inBar === 10) {
          self._tone({ type: 'sine', freq: self._freqFromMidi(root), dur: spb * 5, gain: 0.28, attack: 0.006, dest: self.musicGain, time: t });
          const f = self._freqFromMidi(root + 12);
          self._tone({ type: 'sawtooth', freq: f, slideTo: self._freqFromMidi(root + 5), dur: spb * 4, gain: 0.055, attack: 0.006, dest: self.musicGain, time: t });
          self._tone({ type: 'sawtooth', freq: f * 1.007, slideTo: self._freqFromMidi(root + 5) * 1.007, dur: spb * 4, gain: 0.04, attack: 0.006, dest: self.musicGain, time: t });
        }
        // 8) Synkopischer Schub
        if (inBar === 6) {
          self._tone({ type: 'sine', freq: self._freqFromMidi(root), dur: spb * 3, gain: 0.2, attack: 0.006, dest: self.musicGain, time: t });
        }
        // 9) Oktav-Pickup in den Loop-Start
        if (ci === 3 && inBar === 12) {
          self._tone({ type: 'sine', freq: self._freqFromMidi(root + 12), dur: spb * 2, gain: 0.14, attack: 0.005, dest: self.musicGain, time: t });
        }
        // 10) Crash beim Rueckkehr-Moment nach dem Breakdown
        if (ci === 3 && inBar === 0) {
          self._noise({ filterType: 'highpass', filterFreq: 5600, dur: 0.7, gain: 0.1, dest: self.musicGain, time: t });
        }
      }
      // 11) Sparsames Motiv mit Echo (in den Groove-Takten)
      const melody = { 8: 63, 12: 67, 24: 72, 30: 70, 56: 70, 60: 72 };
      if (melody[step] != null) {
        self._tone({ type: 'triangle', freq: self._freqFromMidi(melody[step]), dur: 0.9, gain: 0.075, attack: 0.02, dest: self.musicGain, time: t });
        self._tone({ type: 'triangle', freq: self._freqFromMidi(melody[step]), dur: 0.7, gain: 0.03, attack: 0.02, dest: self.musicGain, time: t + spb * 4 });
      }
      // 12) Loop-Spitze: Sub-Knell + Hochglanz-Scheuer
      if (step === 0) {
        self._tone({ type: 'sine', freq: 52, slideTo: 24, dur: 0.9, gain: 0.17, attack: 0.01, dest: self.musicGain, time: t });
        self._noise({ filterType: 'highpass', filterFreq: 9000, dur: 0.35, gain: 0.035, dest: self.musicGain, time: t });
      }
    },
  },

  /* Game Over: langsam & melancholisch (60 BPM, Am F C E) */
  gameover: {
    bpm: 60, div: 2, len: 32,
    play(self, step, t, spb) {
      const ci = ((step / 8) | 0) % 4; // Akkordindex — sicher über jede Loop-Länge
      const chords = [[57, 60, 64], [53, 57, 60], [52, 55, 60], [52, 56, 59]];
      const roots = [45, 41, 36, 40]; // tiefer Drone: A2 F2 C2 E2
      if (step % 8 === 0) {
        const ch = chords[ci];
        for (let i = 0; i < ch.length; i++) {
          self._tone({ type: 'triangle', freq: self._freqFromMidi(ch[i]), dur: 3.6, gain: 0.055, attack: 0.6, dest: self.musicGain, time: t });
        }
        self._tone({ type: 'sine', freq: self._freqFromMidi(roots[ci]), dur: 3.4, gain: 0.12, attack: 0.4, dest: self.musicGain, time: t });
      }
      // traurige Melodie-Züge mit Echo
      const melody = { 4: 76, 12: 72, 20: 74, 26: 71 };
      if (melody[step] != null) {
        self._tone({ type: 'triangle', freq: self._freqFromMidi(melody[step]), dur: 1.3, gain: 0.10, attack: 0.02, dest: self.musicGain, time: t });
        self._tone({ type: 'triangle', freq: self._freqFromMidi(melody[step]), dur: 1.0, gain: 0.035, attack: 0.02, dest: self.musicGain, time: t + spb * 4 });
      }
    },
  },

  /* Track „Fred Again": dunkler Moll-House-Groove mit F-Pedal-Bass
     (116 BPM, A-Moll: Am Em Am Am / Am Em Dm Em) — Nachbau des hochgeladenen
     „Fred again"-Samples, erweitert auf 16 Takte (~33 s):
     Zwei Takte Ruehe (Pad + Sub-Puls + C4/B3-Motiv), dann der Groove mit
     Four-on-the-floor-Kick und standhaftem F2-Pedal, Höhepunkt mit
     Tieffrequenz-Knall. Danach der laengere zweite Teil: vier Takte Breakdown —
     dasselbe Material OHNE Kick Drum — und dann noch mal vier Takte mit
     zurueckkehrendem Kick (erst F2-Pedal, dann D2-Ausklang mit C#2-Pickup und
     zweitem Knall). Ein leiser Riser leitet den Kick-Wiedereinstieg ein; zum
     Schluss faellt die Schleife zurueck in die stille Einfuehrung. */
  fredagain: {
    name: 'Fred Again',
    bpm: 116, div: 4, len: 256,
    gain: 1.3, // +30 % Lautstaerke — soll sich gegen die Playlist-Tracks durchsetzen
    play(self, step, t, spb) {
      const bar = (step / 16) | 0;     // Takt 0..15 — 16 Takte ~ 33 s
      const inBar = step % 16;
      const intro = bar < 2;                        // Takt 1-2: Stille
      const breakdown = bar >= 8 && bar < 12;       // Takt 9-12: ohne Kick
      const kickOn = !intro && !breakdown;          // Kick in Takt 3-8 + 13-16
      const climax = bar === 6 || bar === 7 || bar >= 14; // Takt 7-8 + 15-16
      // Akkord pro Takt wie im Original (8-Takt-Folge, hier zweimal):
      // Am Em Am Am | Am Em Dm Em
      const chords = [
        [57, 60, 64], [55, 59, 62], [57, 60, 64], [57, 60, 64],
        [57, 60, 64], [55, 59, 62], [53, 57, 60], [55, 59, 62],
      ];
      const ch = chords[bar % 8];
      // Pad-Schleier je Takt (in Stille/Breakdown laemlicher als im Groove)
      if (inBar === 0) {
        const soft = intro || breakdown;
        for (let i = 0; i < ch.length; i++) {
          self._tone({ type: 'triangle', freq: self._freqFromMidi(ch[i]), dur: spb * 14, gain: soft ? 0.05 : 0.038, attack: soft ? 0.5 : 0.25, dest: self.musicGain, time: t });
        }
      }
      // weiche Off-Beat-Stabs (Akkord eine Oktav hoeher), ueberall ausser in der Stille
      if (!intro && (inBar === 6 || inBar === 14)) {
        for (let i = 0; i < ch.length; i++) {
          self._tone({ type: 'triangle', freq: self._freqFromMidi(ch[i] + 12), dur: spb * 2.2, gain: 0.026, attack: 0.006, dest: self.musicGain, time: t });
        }
      }
      // Bass: Stille = tiefer Sub-Puls; sonst F2-Pedal (Groove + Breakdown)
      // bzw. D2 mit C#2-Pickup im Hoehepunkt
      if (intro) {
        if (inBar === 0) {
          self._tone({ type: 'sine', freq: self._freqFromMidi(41), dur: spb * 10, gain: 0.1, attack: 0.4, dest: self.musicGain, time: t });
        }
      } else if (inBar % 2 === 0) {
        const bassMidi = climax ? (inBar === 12 ? 37 : 38) : 41;
        const bG = climax ? 0.3 : (breakdown ? 0.21 : 0.24);
        self._tone({ type: 'sine', freq: self._freqFromMidi(bassMidi), dur: spb * 1.7, gain: bG, attack: 0.006, dest: self.musicGain, time: t });
        self._tone({ type: 'sawtooth', freq: self._freqFromMidi(bassMidi), dur: spb * 1.5, gain: climax ? 0.07 : (breakdown ? 0.04 : 0.045), attack: 0.006, dest: self.musicGain, time: t });
      }
      // Schlagzeug: Kick + Snare nur wenn kickOn — der Breakdown bleibt kick-frei
      if (kickOn && step % 4 === 0) {
        self._tone({ type: 'sine', freq: 135, slideTo: 44, dur: 0.09, gain: climax ? 0.3 : 0.26, attack: 0.002, dest: self.musicGain, time: t });
      }
      if (kickOn && (inBar === 4 || inBar === 12)) {
        self._noise({ filterType: 'highpass', filterFreq: 2100, dur: 0.07, gain: climax ? 0.1 : 0.075, dest: self.musicGain, time: t });
      }
      // Off-Beat-Hats laufen auch im Breakdown weiter (nur leiser)
      if (!intro && inBar % 4 === 2) {
        self._noise({ filterType: 'highpass', filterFreq: 7400, dur: 0.024, gain: breakdown ? 0.032 : 0.05, dest: self.musicGain, time: t });
      }
      if (climax && inBar % 2 === 1) { // kleine 16tel-Hats im Hoehepunkt
        self._noise({ filterType: 'highpass', filterFreq: 8600, dur: 0.014, gain: 0.02, dest: self.musicGain, time: t });
      }
      // Melodie: C4/B3-Motiv (Stille + Breakdown-Callback), im Hoehepunkt bzw.
      // Reprise D4 - F4 - A4 - B4 als Hebung — jeweils mit kurzem Echo
      const mel = {
        0: 60, 4: 59, 24: 60, 28: 59, 32: 60, 64: 60,
        88: 62, 104: 65, 108: 69, 120: 71,
        128: 60, 132: 59, 152: 60, 156: 59,
        216: 62, 232: 65, 236: 69, 248: 71
      };
      if (mel[step] != null) {
        const g = intro ? 0.07 : 0.09;
        self._tone({ type: 'triangle', freq: self._freqFromMidi(mel[step]), dur: spb * 3, gain: g, attack: 0.01, dest: self.musicGain, time: t });
        self._tone({ type: 'triangle', freq: self._freqFromMidi(mel[step]), dur: spb * 2, gain: g * 0.35, attack: 0.01, dest: self.musicGain, time: t + spb * 3 });
      }
      // Dunkle Tieffrequenz-Knaelle: Hoehepunkt (Takt 7) + Wiederaufnahme (Takt 15)
      if (step === 96 || step === 224) {
        self._tone({ type: 'sine', freq: 82, slideTo: 40, dur: 1.1, gain: 0.22, attack: 0.01, dest: self.musicGain, time: t });
      }
      // Leiser Riser am Ende des Breakdowns in den Kick-Wiedereinstieg (Takt 13)
      if (step === 188) {
        self._noise({ filterType: 'highpass', filterFreq: 300, filterTo: 3200, dur: 0.9, gain: 0.035, dest: self.musicGain, time: t });
      }
      // hoher Funk zum Loop-Ende
      if (step === 124 || step === 252) {
        self._tone({ type: 'sine', freq: self._freqFromMidi(88), dur: 0.7, gain: 0.025, attack: 0.01, dest: self.musicGain, time: t });
      }
    },
  },

  /* Track „Space Cruise" (Ben Prunty / FTL): Nachbau des bereitgestellten
     Loop-Samples (FTL_loop.mp3, 9.6 s = 8 Takte), ergänzt um ein eigenes
     Drum-Set: Four-on-the-floor-Kick auf jedem Beat (gerade Steps), leise
     Off-Beat-Hats auf den Achtel-"Und"-Zahlen (ungerade Steps) und Snare-
     Backbeat auf Beat 2 jedes Taktes. Raster: 0.3073 s pro Step (Achtel
     bei 97.6 BPM), 32 Steps pro Loop. Melodie, Bass, Akkord-Inhalte pro
     Takt und die Dynamik-Kurve stammen aus der Sample-Analyse; die
     Drum-Analyse war fuer diesen Ausschnitt leer (kaum Kick-Peaks) — das
     Drum-Set ist eine eigene Zierde obendrauf.
     Die Bass-Tokens „G2" der Analyse sind F#2 (FFT-Sonde der
     Original-Datei ergab 91.5 Hz) und wurden so uebernommen. */
  spacecruise: {
    name: 'Space Cruise',
    bpm: 97.6, div: 2, len: 32,
    play(self, step, t, spb) {
      const bar = (step / 4) | 0;   // Takt 0..7
      const inBar = step % 4;
      const g = SC_LOOP_DYN[Math.min(8, (step * spb) | 0)];  // RMS-Kurve pro Sekunde
      // Pad-Akkord je Takt: Voicing aus dem gemessenen Toninhalt, Hit auf
      // Step 0 plus leiserer zweiter Hit auf Step 2 (wie im Original-Chart)
      if (inBar === 0 || inBar === 2) {
        const ch = SC_LOOP_CHORD[bar];
        const quiet = inBar === 2 ? 0.5 : 1;
        const dur = inBar === 0 ? spb * 3.6 : spb * 1.8;
        for (let i = 0; i < ch.length; i++) {
          self._tone({ type: 'triangle', freq: self._freqFromMidi(ch[i]), dur: dur, gain: 0.06 * quiet * g, attack: 0.02, dest: self.musicGain, time: t });
        }
      }
      // Bass: sparsam wie gemessen — F#2-Pickups, D3 in Takt 5
      const bn = SC_LOOP_BASS[step];
      if (bn != null) {
        self._tone({ type: 'sine', freq: self._freqFromMidi(bn), dur: spb * 1.8, gain: 0.26 * g, attack: 0.006, dest: self.musicGain, time: t });
        self._tone({ type: 'sawtooth', freq: self._freqFromMidi(bn), dur: spb * 1.5, gain: 0.045 * g, attack: 0.006, dest: self.musicGain, time: t });
      }
      // Arpeggio-Melodie: pluckige Zwei-Stimmen-Fassung (Dreieck + Säge)
      const mn = SC_LOOP_MEL[step];
      if (mn != null) {
        self._tone({ type: 'triangle', freq: self._freqFromMidi(mn), dur: spb * 1.1, gain: 0.14 * g, attack: 0.004, dest: self.musicGain, time: t });
        self._tone({ type: 'sawtooth', freq: self._freqFromMidi(mn), dur: spb * 0.9, gain: 0.04 * g, attack: 0.004, dest: self.musicGain, time: t });
      }
      // Drum-Set obendrauf (das Original-Loop-Sample hatte keines):
      if (step % 2 === 0) { // Four-on-the-floor: Kick auf jedem Beat
        self._tone({ type: 'sine', freq: 125, slideTo: 42, dur: 0.1, gain: 0.24, attack: 0.002, dest: self.musicGain, time: t });
      }
      if (step % 2 === 1) { // leise Off-Beat-Hats (Achtel-"Und")
        self._noise({ filterType: 'highpass', filterFreq: 7400, dur: 0.024, gain: 0.03, dest: self.musicGain, time: t });
      }
      if (step % 4 === 2) { // Snare auf Beat 2 jedes Taktes (Backbeat)
        self._noise({ filterType: 'highpass', filterFreq: 2100, dur: 0.07, gain: 0.05, dest: self.musicGain, time: t });
      }
    },
  },

  /* Track „Fox Around": kompletter Neuaufbau im Stil- und Groove-Vorbild
     von „Fred Again" — gleiche Idiom-Bibliothek, eigene Akkorde in der
     dunklen Dm-Welt: 116 BPM, 16 Takte = 256 Steps (~33.1 s). Aufbau wie
     beim Vorbild: Takt 1-2 ruhiges Intro (Pad-Schwellen + Sub-Puls + leises
     Motiv) -> Takt 3-8 voller Groove (Four-on-the-Floor-Kick, Off-Beat-
     Hats, Achtel-Pedal-Bass auf D2, Pad-Schleier, Off-Beat-Stabs) ->
     Takt 9-12 Breakdown ohne Kick (Hats + Bass bleiben, Riser am Ende) ->
     Takt 13-16 Hoehepunkt (16tel-Hats, Oktav-Sprung-Pickup, Sub-Knell zum
     Einstieg). Akkordfolge Dm-Bb-F-C | Dm-Bb-Gm-A (acht Takte, zweimal);
     das A-Dur am Schleifen-Ende loest sich beim Loop-Neustart weich auf
     Dm auf. */
  foxaround: {
    name: 'Fox Around',
    bpm: 116, div: 4, len: 256,
    gain: 1.2, // Lautstaerke im Fred-Again-Bereich
    play(self, step, t, spb) {
      const bar = (step / 16) | 0;     // Takt 0..15 — 16 Takte ~ 33 s
      const inBar = step % 16;
      const intro = bar < 2;                        // Takt 1-2: ruhiges Intro
      const breakdown = bar >= 8 && bar < 12;       // Takt 9-12: ohne Kick
      const kickOn = !intro && !breakdown;          // Kick in Takt 3-8 + 13-16
      const climax = bar >= 12;                     // Takt 13-16: Hoehepunkt
      // Akkord pro Takt (8-Takt-Folge, hier zweimal):
      // Dm Bb F C | Dm Bb Gm A
      const chords = [
        [50, 53, 57], [46, 50, 53], [53, 57, 60], [48, 52, 55],
        [50, 53, 57], [46, 50, 53], [55, 58, 62], [57, 61, 64],
      ];
      const ch = chords[bar % 8];
      // Pad-Schleier je Takt (im Intro/Breakdown laemlicher als im Groove)
      if (inBar === 0) {
        const soft = intro || breakdown;
        for (let i = 0; i < ch.length; i++) {
          self._tone({ type: 'triangle', freq: self._freqFromMidi(ch[i]), dur: spb * 14, gain: soft ? 0.05 : 0.038, attack: soft ? 0.5 : 0.25, dest: self.musicGain, time: t });
        }
      }
      // weiche Off-Beat-Stabs (Akkord eine Oktav hoeher), ueberall ausser im Intro
      if (!intro && (inBar === 6 || inBar === 14)) {
        for (let i = 0; i < ch.length; i++) {
          self._tone({ type: 'triangle', freq: self._freqFromMidi(ch[i] + 12), dur: spb * 2.2, gain: 0.024, attack: 0.006, dest: self.musicGain, time: t });
        }
      }
      // Bass: Intro = tiefer Sub-Puls; sonst Achtel-Pedal auf D2 (Groove +
      // Breakdown + Hoehepunkt), im Hoehepunkt mit Oktav-Sprung-Pickup (D3)
      if (intro) {
        if (inBar === 0) {
          self._tone({ type: 'sine', freq: self._freqFromMidi(38), dur: spb * 10, gain: 0.1, attack: 0.4, dest: self.musicGain, time: t });
        }
      } else if (inBar % 2 === 0) {
        const bG = climax ? 0.3 : (breakdown ? 0.21 : 0.24);
        self._tone({ type: 'sine', freq: self._freqFromMidi(38), dur: spb * 1.7, gain: bG, attack: 0.006, dest: self.musicGain, time: t });
        self._tone({ type: 'sawtooth', freq: self._freqFromMidi(38), dur: spb * 1.5, gain: climax ? 0.07 : (breakdown ? 0.04 : 0.045), attack: 0.006, dest: self.musicGain, time: t });
      }
      if (climax && inBar === 14) { // Oktav-Sprung-Pickup — hebt in den naechsten Takt
        self._tone({ type: 'sine', freq: self._freqFromMidi(50), dur: spb, gain: 0.13, attack: 0.006, dest: self.musicGain, time: t });
      }
      // Schlagzeug: Kick + Snare nur wenn kickOn — der Breakdown bleibt kick-frei
      if (kickOn && step % 4 === 0) {
        self._tone({ type: 'sine', freq: 132, slideTo: 42, dur: 0.09, gain: climax ? 0.3 : 0.27, attack: 0.002, dest: self.musicGain, time: t });
      }
      if (kickOn && (inBar === 4 || inBar === 12)) {
        self._noise({ filterType: 'highpass', filterFreq: 2100, dur: 0.07, gain: climax ? 0.1 : 0.08, dest: self.musicGain, time: t });
      }
      // Off-Beat-Hats laufen auch im Breakdown weiter (nur leiser)
      if (!intro && inBar % 4 === 2) {
        self._noise({ filterType: 'highpass', filterFreq: 7500, dur: 0.024, gain: breakdown ? 0.032 : 0.048, dest: self.musicGain, time: t });
      }
      if (climax && inBar % 2 === 1) { // kleine 16tel-Hats im Hoehepunkt
        self._noise({ filterType: 'highpass', filterFreq: 8800, dur: 0.014, gain: 0.022, dest: self.musicGain, time: t });
      }
      // Melodie: D-Moll-Motiv (Intro + Breakdown-Callback), im Hoehepunkt als
      // Hebung — jeweils mit kurzem Echo
      const mel = {
        0: 65, 4: 62, 24: 60, 28: 62,
        32: 62, 64: 62, 88: 67, 104: 69, 108: 72, 120: 69,
        128: 65, 132: 62, 152: 60, 156: 62,
        216: 67, 232: 69, 236: 72, 248: 74,
      };
      if (mel[step] != null) {
        const g = intro ? 0.07 : 0.09;
        self._tone({ type: 'triangle', freq: self._freqFromMidi(mel[step]), dur: spb * 3, gain: g, attack: 0.01, dest: self.musicGain, time: t });
        self._tone({ type: 'triangle', freq: self._freqFromMidi(mel[step]), dur: spb * 2, gain: g * 0.35, attack: 0.01, dest: self.musicGain, time: t + spb * 3 });
      }
      // Dunkle Tieffrequenz-Knaelle: Groove-Einstieg (Takt 3) + Hoehepunkt (Takt 13)
      if (step === 32 || step === 192) {
        self._tone({ type: 'sine', freq: 80, slideTo: 36, dur: 1.05, gain: 0.22, attack: 0.01, dest: self.musicGain, time: t });
      }
      // Leiser Riser am Ende des Breakdowns in den Kick-Wiedereinstieg (Takt 13)
      if (step === 188) {
        self._noise({ filterType: 'highpass', filterFreq: 300, filterTo: 3200, dur: 0.9, gain: 0.035, dest: self.musicGain, time: t });
      }
      // hoher Funk zum Loop-Ende
      if (step === 252) {
        self._tone({ type: 'sine', freq: self._freqFromMidi(86), dur: 0.8, gain: 0.024, attack: 0.01, dest: self.musicGain, time: t });
      }
    },
  },
};

/* ---------- Daten fuer den Loop-Track „Space Cruise" (Definition oben) ---
   Erhoben aus FTL_loop.mp3 (9.61 s, 8 Takte à 4 Steps à 0.3073 s):
   CHORD = Voicing pro Takt aus dem gemessenen Toninhalt (top3 der
   Analyse, in der Lage C4..C5 plus Oktavenverdoppelung), MEL/BASS =
   Note pro Step ('.' = Pause), DYN = RMS pro Sekunde (Dynamik-Kurve). */
const SC_LOOP_CHORD = [
  [61, 66, 70, 73], [61, 65, 66, 73], [61, 66, 70, 73], [65, 66, 70, 77],
  [63, 66, 70, 75], [66, 68, 70, 78], [66, 68, 70, 78], [61, 66, 70, 73],
];
const SC_LOOP_MEL = ('F#4 A#4 C#5 A#4 F#5 F5 C#5 A#4 F5 A#4 C#5 A#4 F#5 F5 C#5 A#4 '
  + 'D#6 D#5 C#5 A#4 G#4 . F#5 G#5 . F#5 F#5 A#5 . F#5 C#4 .').split(' ').map(scMidi);
// Bass: F#2 zu Loop-Start, D3 in Takt 5, F#2 als Pickup einen Step vor dem
// Loop-Ende (uebergeht nahtlos in das F#2 am Anfang der Wiederholung)
const SC_LOOP_BASS = ('F#2 F#2 . . . . . . . . . . . . . . D3 . . . . . . . . . . . . . F#2 .').split(' ').map(scMidi);
const SC_LOOP_DYN = [1, 0.78, 0.51, 0.76, 0.89, 0.85, 0.58, 0.54, 0.22];

/* Notname -> MIDI-Nummer (C4 = 60), fuer die Loop-Daten oben */
function scMidi(tok) {
  if (!tok || tok === '.') return null;
  const m = /^([A-G])(#)?(\d)$/.exec(tok);
  if (!m) return null;
  const pc = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] ? 1 : 0);
  return 12 * (+m[3] + 1) + pc;
}

/* Kontinuierliche Playlist: jeder Track läuft EINMAL durch, dann geht
   automatisch der nächste weiter — nach dem letzten wieder von vorn.
   „Intro" startet, „Fred Again" folgt auf Position 2. Boss- und
   Game-Over-Tracks unterbrechen die Playlist; danach setzt sie am
   unterbrochenen Punkt fort (siehe Sound.setMusicMode). Der Musik-Button
   springt mit „skipToNext" sofort zum nächsten Track.
   Während eines Runs steuert stattdessen der Wave-Zyklus (unten) die
   Musik — die Playlist bleibt dann nur noch für Menü & Co. zuständig. */
const MUSIC_PLAYLIST = ['startintro', 'fredagain', 'actionA', 'actionB', 'actionC', 'menufunk', 'spacecruise', 'foxaround'];

/* Wave-basierter Musik-Zyklus für den Run: pro Block aus CONFIG.BOSS_EVERY
   Wellen (ein Boss-Kampf) läuft ein Track — gewechselt wird nach dem Boss,
   sobald die nächste Welle startet: Welle 1-5 → Track 1, 6-10 → Track 2
   usf. Nach dem letzten Track beginnt der Zyklus wieder von vorn (ab Welle
   36 bei aktuell 7 Tracks). Neue Tracks einfach hinten anhängen (Keys siehe
   MUSIC_TRACKS) — die Zykluslänge passt sich automatisch an (aktuell
   7 Tracks = 35 Wellen pro Durchgang). */
const WAVE_TRACK_CYCLE = ['fredagain', 'actionA', 'actionB', 'actionC', 'menufunk', 'spacecruise', 'foxaround'];

/* Boss-Kampf-Tracks: Beim Start jedes Boss-Kampfs zieht SoundFX.startBossFight()
   zufaellig EINEN dieser Tracks — aus einer Shuffle-Bag: pro Boss-Kampf einer,
   keiner zweimal, bis alle gelaufen sind, dann wird neu gemischt. Der Beutel
   laeuft ueber Runs hinweg weiter (wird nie zurueckgesetzt). Neue Boss-Tracks
   einfach hier eintragen (Keys siehe MUSIC_TRACKS) — die Auswahl passt sich
   automatisch an. */
const BOSS_TRACKS = ['boss', 'stahlregen', 'nachtmahr', 'letztechance', 'maschinenherz', 'donnerbreak', 'brandbeschleuniger', 'schallbruch'];

/* ---------- Funk-Ansagen (AN/AUS) ----------
   commsOn: true = Ansagen AN (Stimme via Web-Speech-API + synthetisierte
   Radiomotive gleichzeitig), false = AUS (alles stumm). Umschaltung per
   Button „📢 Ansage" (Hauptmenü + Pause-Menü); Auswahl im Save
   (save.commsOn). Alte Saves kannten commsMode ('voice'|'funk'|'both'|
   'off') — Migration in _loadSave: alles ausser 'off' zaehlt als AN. Die
   Wellen-Ansage ist bewusst deaktiviert (zu staendig); 'wave' bleibt als
   Datensatz erhalten.
   Die Stimme bekommt einen Funk-Rahmen (Oeffnen-/Schiessen-Klicks +
   Statik-Bett), die Musik wird waehrend des Sprechens auf COMMS_DUCK
   geduckt. */
const VOICE_VOLUME = 0.55;   // Sprechlautstaerke 0..1 (Browserspeech-Skalierung)
const COMMS_DUCK = 0.45;     // Musik-Faktor 0..1, waehrend eine Ansage spricht
const COMMS_STATIC = 0.028;  // Statik-Bett unter der Stimme (sehr zurueckhaltend)

// Firefox unter macOS: Der System-Sprachsynthesizer wirft nach JEDEM Satz
// einen lauten Knall/Ploenker (use-after-free in Apples TextToSpeech-
// Framework; Firefox' jemalloc fuellt freigegebene Puffer mit Poison-
// Bytes, die der Audio-Endfade dann liest — Mozilla-Bug 2057741 u.a.).
// Chrome/Safari sind sauber, ein Apple-Fix kommt per macOS-Update; im Web
// ist der Knall nicht herauszufiltern. Bis dahin bleibt die Stimme auf
// Firefox+Mac stumm — Radiomotiv + Banner uebermitteln die Information
// weiterhin (wie bei fehlender deutscher Stimme). Der UA jedes Macs
// enthaelt "Macintosh", Firefox zeichnet sich zusaetzlich mit "Firefox/" aus.
function isFirefoxOnMac() {
  try {
    var ua = (window.navigator && window.navigator.userAgent) || '';
    return ua.indexOf('Firefox/') >= 0 && /Macintosh|Mac OS X/i.test(ua);
  } catch (e) { return false; }
}

// Text + Stimm-Parameter pro Ereignis (rate/pitch = Charakter der Ansage,
// zertaenelt: boss dringend/hoch, over tief und gravitaetlich, record
// hell, weapon sachlich-mechanisch). Zusaetzlich gibt _pumpSpeech() jeder
// Wiederholung einen winzigen Pitch-Jitter (+/-1,5 %) gegen den
// Roboter-Effekt bei mehrfachen gleichen Ansagen.
const VOICE_LINES = {
  boss:   { text: 'Warnung!', rate: 1.12, pitch: 0.8 },
  wave:   { text: function (o) { return 'Welle ' + ((o && o.wave) || 1) + ' startet!'; }, rate: 1.0, pitch: 1.0 },
  hit:    { text: function (o) { return 'Flugzeug zerstört! Noch ' + ((o && o.lives) || 0) + ' Leben übrig.'; }, rate: 1.08, pitch: 0.96 },
  critical: { text: 'Energieschild kritisch!', rate: 1.14, pitch: 0.85 },
  over:   { text: 'Mission gescheitert.', rate: 0.78, pitch: 0.0 },
  record: { text: 'Neuer Rekord!', rate: 1.06, pitch: 0.0 },
  weapon: { text: 'Raketen-System freigeschaltet!', rate: 1.1, pitch: 1.0 },
  wingman: { text: 'Helfer Flugzeug eingetroffen!', rate: 1.06, pitch: 1.0 },
  laser:  { text: 'Laser aktiviert!', rate: 1.08, pitch: 1.0 },
  shield: { text: 'Schutzschild aktiviert!', rate: 1.06, pitch: 1.0 },
};

// Ereignis -> Radiomotiv-Methode (wird bei Ansagen AN gespielt)
const COMMS_RADIO_FN = {
  boss: 'radioBoss', wave: 'radioWave', hit: 'radioHit',
  critical: 'radioCritical',
  over: 'radioOver', record: 'radioRecord', weapon: 'radioWeapon',
  wingman: 'radioWeapon', laser: 'radioWeapon', shield: 'radioShield',
};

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
    this._track = 'startintro'; // aktueller Musik-Track — Start: „Intro" im Hauptmenü
    this._mode = 'playlist';  // 'playlist' = kontinuierlicher Flow (Track einmal, dann automatisch weiter)
                              // 'wave'     = wellenbasierter Run-Modus (Track folgt der Welle)
                              // 'single'   = ein Track wiederholt sich (Boss/Game-Over/Testseite)
    this._playlistPos = 0;    // Index des aktuellen Tracks in MUSIC_PLAYLIST — fuer Fortsetzung nach Unterbrechung
    this._waveBlock = -1;     // aktueller Wellen-Block im Wave-Modus: floor((Welle-1)/BOSS_EVERY)
    this._waveSkip = 0;       // manueller Skip-Abstand im Wave-Modus (Musik-Button), pro Block zurueckgesetzt
    this._bossBag = [];       // Shuffle-Bag fuer Boss-Kampf-Tracks (BOSS_TRACKS): leer = noch nicht gemischt
    this._bossTrack = null;   // Track des laufenden Boss-Kampfs (fuer startBossFight/resumeBossMusic)
    this._duck = 1;         // wirksamer Ducking-Faktor 0..1 (Minimum aller Quellen)
    this._duckExt = 1;      // aeussere Quelle (z. B. Hintergrund-Tab)
    this._duckComms = 1;    // Ansagen-Quelle (Stimme duckt die Musik)
    // Funk-Ansagen: AN/AUS + Sprech-Queue (Web-Speech-API)
    this.commsOn = true;
    this._voices = null;
    this._speechQueue = [];
    this._speaking = false;
    this._speechSeq = 0;
    this._speechId = 0;
    this._speechTimer = 0;
    this._noVoiceWarned = false;
    this._ffMacWarned = false; // Firefox/Mac-Hinweis nur einmal ausgeben
    this._bedSrc = null;    // Statik-Bett unter der Stimme (loopendes Rauschen)
    this._bedGain = null;
    this._laserDrone = null; //-bed des Laser-Dauerton (siehe laserDroneOn)
    this._shieldHum = null;  //-bed des Schild-Hummens (siehe shieldHumOn)
    this._bossLaserDrone = null; // Drohne des Boss-Lasers (siehe bossLaserCharge/Fire)
    this._rocketDrone = null; // Flug-Drohne der Boss-Raketen (siehe rocketFlightOn/Off)
    this.initVoice();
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
      this.musicGain.gain.value = this._musicBaseGain();
      this.musicGain.connect(this.master);

      this._noiseBuf = this._makeNoise();

      // Sobald der Kontext den Zustand "running" erreicht (Laderversuch,
      // erste Geste oder Policy-Wechsel), automatisch die Musik starten
      const self = this;
      try {
        this.ctx.onstatechange = function () {
          if (self.ctx.state === 'running' && !self._musicRunning) self.startMusic();
        };
      } catch (e) {}
      return true;
    } catch (e) {
      this.ctx = null;
      return false;
    }
  }

  // Bei erster Geste: Kontext anlegen/freischalten + Musik starten
  unlock() {
    if (!this.ensure()) return;
    try { if (this.ctx.state === 'suspended') this.ctx.resume(); } catch (e) {}
    if (!this._musicRunning) this.startMusic();
  }

  // Sofort-Versuch ohne Geste (beim Seitenaufruf): Erlaubt der Browser
  // Autoplay, läuft der Kontext sofort und die Musik startet direkt.
  // Sonst bleibt er 'suspended' und der erste Geste-Listener
  // (main.js) bzw. unlock() übernimmt.
  autostart() {
    if (!this.ensure()) return;
    try {
      if (this.ctx.state === 'running') {
        if (!this._musicRunning) this.startMusic();
      } else if (this.ctx.state === 'suspended') {
        // Erlaubt der Browser resume() ohne Geste, setzt onstatechange
        // (siehe ensure()) die Musik fort; sonst wartet unlock() auf die
        // erste Nutzer-Geste.
        const p = this.ctx.resume();
        if (p && p.catch) p.catch(function () {});
      }
    } catch (e) {}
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
    if (m) this.clearSpeech(); // bei Stumm darf keine Stimme reden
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
      // optionaler Bandpass (z. B. Handfunk-Timbre fuer die Funk-Ansagen)
      if (opts.filter) {
        const f = this.ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = opts.filter;
        f.Q.value = opts.filterQ || 1;
        o.connect(f);
        f.connect(g);
      } else {
        o.connect(g);
      }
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
      const peak = Math.max(0.0001, opts.gain != null ? opts.gain : 0.3);
      const dur = opts.dur || 0.2;
      // Kurze Attack-Rampe: ein harter Sprung auf t=0 waere ein Klick
      // (Diskontinuitaet) — und Firefox zuckt mit AudioParam-Werten auf
      // currentTime (Mozilla-Bug 1895569)
      const atk = Math.min(0.003, dur * 0.4);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + atk);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(opts.dest || this.sfxGain);
      src.start(t);
      src.stop(t + dur + 0.05);
    } catch (e) {}
  }

  _freqFromMidi(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  /* ---------- SFX ---------- */
  shoot() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this._lastShot < 0.045) return; // throttlen
    this._lastShot = now;
    this._tone({ type: 'square', freq: 880, slideTo: 220, dur: 0.07, gain: 0.03 });
  }

  explosion(size) { // size 0..1
    const s = audioClamp(size == null ? 0.5 : size, 0, 1);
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

  shield() {   // Boss aktiviert Energieschild: aufsteigender Energie-Schwung
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    this._tone({ type: 'sine', freq: 300, slideTo: 620, dur: 0.28, gain: 0.15, time: t0 });
    this._tone({ type: 'sine', freq: 450, slideTo: 930, dur: 0.32, gain: 0.11, time: t0 + 0.07 });
    this._noise({ filterFreq: 4200, filterTo: 1400, dur: 0.22, gain: 0.05 });
  }

  laserOn() {   // Laser-Pickup aktiviert: Ladungs-Sweep + Hochenergie-Blip
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    this._tone({ type: 'sawtooth', freq: 160, slideTo: 1500, dur: 0.24, gain: 0.195, time: t0 });
    this._tone({ type: 'square', freq: 900, slideTo: 1800, dur: 0.14, gain: 0.105, time: t0 + 0.2 });
    this._noise({ filterType: 'highpass', filterFreq: 900, filterTo: 3600, dur: 0.35, gain: 0.075, time: t0 + 0.05 });
  }

  shieldOn() { // Spieler-Schild: doppelter Aufwärts-Chime + Schimmer
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    this._tone({ type: 'sine', freq: 440, slideTo: 660, dur: 0.18, gain: 0.11, time: t0 });
    this._tone({ type: 'sine', freq: 660, slideTo: 990, dur: 0.22, gain: 0.11, time: t0 + 0.12 });
    this._tone({ type: 'triangle', freq: 1320, slideTo: 1760, dur: 0.3, gain: 0.05, time: t0 + 0.2 });
    this._noise({ filterType: 'highpass', filterFreq: 2400, filterTo: 5200, dur: 0.4, gain: 0.035, time: t0 + 0.05 });
  }

  deflect() {   // Schuss prallt vom Schild ab (gedrosselt)
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - (this._lastDeflect || 0) < 0.05) return;
    this._lastDeflect = now;
    this._tone({ type: 'square', freq: 1500, slideTo: 620, dur: 0.05, gain: 0.05 });
  }

  /* Dauer-Hummen fuer das aktive tuerkise Schild: zwei leicht verstimmte
     Sinuswellen im tiefen E-Cluster (Schwerarpfen), Dreieck + Quint
     darueber und ein gedaempftes Hoch-Schimmern; dazu dunkleres
     hochpassgefiltertes Rauschen als "Luft". Langsames Tremolo laesst
     die Blase atmen — schuetzend statt bedrohlich
     (Gegensatz zur Laser-Drohne). shieldHumOn() ist idempotent: solange
     das Schild aktiv ist, darf game.js jeden Frame erneut aufrufen; ein
     zweiter Start unterbleibt. shieldHumOff() blendet schnell aus. */
  shieldHumOn() {
    if (!this.ctx || this._shieldHum) return;
    try {
      const t = this.ctx.currentTime;
      // Umhuellende: sanft eingeblendet (schuetzend, nicht hart); der
      // hoehere Peak kompensiert die geringere Lautheit der tiefen Toene
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.22, t + 0.14);
      env.connect(this.sfxGain);
      // Tremolo-Stufe: langsame Pulsation — die Blase "atmet"
      const trem = this.ctx.createGain();
      trem.gain.value = 1.0;
      trem.connect(env);
      const lfo = this.ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(2.2, t);
      const lfoG = this.ctx.createGain();
      lfoG.gain.value = 0.25;
      lfo.connect(lfoG);
      lfoG.connect(trem.gain);
      lfo.start(t);
      // E-Cluster (tief, dunkel): verstimmte Sinusse -> Schwerarpfen,
      // Dreieck + Quint obendrauf, dazu das gedaempfte Hoch-Schimmern
      const mkOsc = (type, f, peak) => {
        const o1 = this.ctx.createOscillator();
        o1.type = type;
        o1.frequency.setValueAtTime(f, t);
        const og = this.ctx.createGain();
        og.gain.value = peak;
        o1.connect(og);
        og.connect(trem);
        o1.start(t);
        return o1;
      };
      const parts = [
        mkOsc('sine', 82.4, 0.42),
        mkOsc('sine', 83.1, 0.42),   // verstimmmt -> Schwerarpfen
        mkOsc('triangle', 164.8, 0.16),
        mkOsc('sine', 246.9, 0.10),  // Quint obendrauf
        mkOsc('sine', 987.8, 0.035), // gedaempftes Hoch-Schimmern
      ];
      // "Luft": hochpassgefiltertes Rauschen — dunklere Lage, zurueckhaltend
      let src = null;
      if (this._noiseBuf) {
        src = this.ctx.createBufferSource();
        src.buffer = this._noiseBuf;
        src.loop = true;
        const nf = this.ctx.createBiquadFilter();
        nf.type = 'highpass';
        nf.frequency.setValueAtTime(2600, t);
        const ng = this.ctx.createGain();
        ng.gain.value = 0.05;
        src.connect(nf);
        nf.connect(ng);
        ng.connect(trem);
        src.start(t);
      }
      this._shieldHum = { env, lfo, parts, src };
    } catch (e) {}
  }

  shieldHumOff() { // Hummen schnell ausblenden und alle Knoten stoppen
    const d = this._shieldHum;
    this._shieldHum = null;
    if (!d || !this.ctx) return;
    try {
      const t = this.ctx.currentTime;
      d.env.gain.cancelScheduledValues(t);
      d.env.gain.setValueAtTime(Math.max(0.0001, d.env.gain.value), t);
      d.env.gain.linearRampToValueAtTime(0.0001, t + 0.25);
      const stopAt = t + 0.3;
      try { d.lfo.stop(stopAt); } catch (e) {}
      for (const o of d.parts) { try { o.stop(stopAt); } catch (e) {} }
      if (d.src) { try { d.src.stop(stopAt); } catch (e) {} }
    } catch (e) {}
  }

  /* Gemeinsamer Drohnen-Baustein (Klangfamilie der Laser): verstimmte
     Saegewellen + Sub-Bass + Rausch-Grollen, alles durch Tremolo und
     Tiefpass. _buildDrone erzeugt das Graphgeruest mit den uebergebenen
     Parametern und klingt nach dur + Puffer selbst ab; _stopDrone blendet
     frueh schnell aus. Nutzer: laserDroneOn/Off (Jet-Laser) und
     bossLaserCharge/Fire/BeamOff (Boss-Laser). */
  _buildDrone(o) {
    const t = this.ctx.currentTime;
    const dur = o.dur;
    const endAt = t + dur + 0.8;
    // Umhüllende (Master des Drohnen-Signals)
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(o.peak, t + (o.attack != null ? o.attack : 0.22));
    env.connect(this.sfxGain);
    // Tremolo-Stufe: Pulsation fuer unheimliches Warten
    const trem = this.ctx.createGain();
    trem.gain.value = 1.0;
    trem.connect(env);
    const lfo = this.ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(o.lfoF0, t);
    if (o.lfoF1) lfo.frequency.linearRampToValueAtTime(o.lfoF1, t + dur);
    const lfoG = this.ctx.createGain();
    lfoG.gain.value = o.lfoDepth != null ? o.lfoDepth : 0.3;
    lfo.connect(lfoG);
    lfoG.connect(trem.gain);
    lfo.start(t);
    lfo.stop(endAt);
    // Wärme: Tiefpass formt die Obertonfarbe (f0 -> f1 ueber dur)
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(o.lp0, t);
    if (o.lp1) lp.frequency.linearRampToValueAtTime(o.lp1, t + dur);
    lp.Q.value = 0.7;
    lp.connect(trem);
    // Oszillatoren mit linearer Frequenzbewegung (f0 -> f1 ueber dur)
    const mkOsc = (type, f0, f1, peak) => {
      const o1 = this.ctx.createOscillator();
      o1.type = type;
      o1.frequency.setValueAtTime(f0, t);
      o1.frequency.linearRampToValueAtTime(f1, t + dur);
      const og = this.ctx.createGain();
      og.gain.value = peak;
      o1.connect(og);
      og.connect(lp);
      o1.start(t);
      o1.stop(endAt);
      return o1;
    };
    const parts = o.osc.map((s) => mkOsc(s[0], s[1], s[2], s[3]));
    // Rausch-Grollen durch schliessenden Tiefpass
    let src = null;
    if (this._noiseBuf) {
      src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuf;
      src.loop = true;
      const nf = this.ctx.createBiquadFilter();
      nf.type = 'lowpass';
      nf.frequency.setValueAtTime(o.nz0, t);
      if (o.nz1) nf.frequency.linearRampToValueAtTime(o.nz1, t + dur);
      const ng = this.ctx.createGain();
      ng.gain.value = o.nzPeak != null ? o.nzPeak : 0.3;
      src.connect(nf);
      nf.connect(ng);
      ng.connect(lp);
      src.start(t);
      src.stop(endAt);
    }
    return { env, lfo, parts, src };
  }

  _stopDrone(d) { // Drohne schnell ausblenden und alle Knoten stoppen
    if (!d || !this.ctx) return;
    try {
      const t = this.ctx.currentTime;
      d.env.gain.cancelScheduledValues(t);
      d.env.gain.setValueAtTime(Math.max(0.0001, d.env.gain.value), t);
      d.env.gain.linearRampToValueAtTime(0.0001, t + 0.22);
      const stopAt = t + 0.3;
      try { d.lfo.stop(stopAt); } catch (e) {}
      for (const o of d.parts) { try { o.stop(stopAt); } catch (e) {} }
      if (d.src) { try { d.src.stop(stopAt); } catch (e) {} }
    } catch (e) {}
  }

  /* Bedrohlicher Dauererton fuer die Laser-Saeule des Jets: zwei leicht
     verstimmte Saegewellen, die langsam absinken (Unruhe durch
     Schwerarpfen), dazu ein Sub-Bass eine Oktave darunter und ein
     tiefpassgefiltertes Rausch-Grollen — alles durch langsames Tremolo
     und einen waermenden Tiefpass. Klingt wie eine aufladende, finstere
     Maschine. Laedt sich fuer dur + Puffer selbst ab; laserDroneOff()
     beendet frueh (z. B. bei Game Over oder Run-Neustart). */
  laserDroneOn(dur) {
    if (!this.ctx) return;
    this.laserDroneOff();   // Sicherheit: nie zwei Drohnen uebereinander
    try {
      dur = Math.max(0.5, dur || 5);
      this._laserDrone = this._buildDrone({
        dur, peak: 0.21, attack: 0.22,
        osc: [['sawtooth', 55, 41, 0.4],     // Grundton
              ['sawtooth', 55.7, 41.4, 0.4], // verstimmt -> Schwerarpfen
              ['sine', 27.5, 20.5, 0.65]],   // Sub-Bass (gefuehlt, hoert kaum)
        lfoF0: 2.7, lp0: 850, nz0: 260, nz1: 130,
      });
    } catch (e) {}
  }

  laserDroneOff() { // Drohne schnell ausblenden und alle Knoten stoppen
    this._stopDrone(this._laserDrone);
    this._laserDrone = null;
  }

  // Boss-Laser lädt auf (Ladezeit 1,2 s): gleiche Klangfamilie wie die
  // Jet-Laser-Drohne, nur finsterer — aufsteigender dunkler Drohnen-Schwirl
  // (verstimmte Säge + Sub, beide gleiten nach oben), dazu beschleunigendes
  // Tremolo und ein sich öffnender Tiefpass als Spannungs-Bögen.
  bossLaserCharge() {
    if (!this.ctx) return;
    this.bossLaserBeamOff();   // Sicherheit: nie zwei Boss-Drohnen übereinander
    try {
      this._bossLaserDrone = this._buildDrone({
        dur: 1.15, peak: 0.3, attack: 0.5,   // langsam anschwellen = Warten
        osc: [['sawtooth', 45, 118, 0.4],    // dunkler Grundton steigt an
              ['sawtooth', 45.6, 119.2, 0.4],// verstimmt -> Schwerarpfen
              ['sine', 22, 45, 0.65]],       // Sub-Bass steigt mit
        lfoF0: 2.2, lfoF1: 7,                // Tremolo beschleunigt sich
        lp0: 260, lp1: 2600,                 // Filter öffnet sich -> Anspannung
        nz0: 150, nz1: 1100,
      });
    } catch (e) {}
  }

  // Boss-Laser feuert: Impact-Ebenen (Abwärts-Schrei + Sub + Knall) darüber,
  // darunter die Jet-Laser-Drohne in einer tieferen, lauteren Variante als
  // Strahl-Drohne — sie läuft über die ganze Streifdauer (2,2 s) mit.
  bossLaserFire() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    this._tone({ type: 'sawtooth', freq: 340, slideTo: 120, dur: 0.42, gain: 0.19, time: t0 });
    this._tone({ type: 'sine', freq: 72, slideTo: 36, dur: 0.5, gain: 0.24, time: t0 });
    this._noise({ filterFreq: 3200, filterTo: 600, dur: 0.36, gain: 0.13, time: t0 });
    // Strahl-Drohne (Jet-DNA, aber tiefer + lauter): der Dauer-Klang des Balkens
    this.bossLaserBeamOff();   // Lade-Drohne sauber überblenden
    try {
      this._bossLaserDrone = this._buildDrone({
        dur: 2.2, peak: 0.3, attack: 0.08,   // harter Attack: trifft mit dem Impact
        osc: [['sawtooth', 49, 41, 0.4],
              ['sawtooth', 49.7, 41.4, 0.4],
              ['sine', 24.5, 20.5, 0.65]],
        lfoF0: 3.1,
        lp0: 900, lp1: 650,
        nz0: 280, nz1: 140,
      });
    } catch (e) {}
  }

  bossLaserBeamOff() { // Boss-Strahl-Laut früh beenden (Balken-Ende, Boss-Tod, Reset)
    this._stopDrone(this._bossLaserDrone);
    this._bossLaserDrone = null;
  }

  // Raketen-Pods fahren aus (Boss ab Tier 3, zu Salven-Beginn der Zyklus):
  // furchtenter Servo-/Hydraulik-Sound — Druckzischen + motoriges Servo-
  // Aufheulen (zwei leicht verstimmte Säges) + schweres Mechanikum, endend
  // in einer metallischen Arretierungs-Klacke, wenn die Pods einrasten.
  rocketPodsExtend() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    // Hydraulik-Zischen: entweichender Druck, während sich die Kästen schieben
    this._noise({ filterType: 'bandpass', filterFreq: 1600, filterTo: 380, dur: 0.62, gain: 0.13, time: t0 });
    // Servo-Heulen: zwei leicht verstimmte Sägetöne steigen an (Motor unter Last)
    this._tone({ type: 'sawtooth', freq: 96, slideTo: 168, dur: 0.6, gain: 0.085, time: t0 });
    this._tone({ type: 'sawtooth', freq: 97.7, slideTo: 171, dur: 0.6, gain: 0.075, time: t0 });
    // schweres mechanisches Brummen darunter (Masse + Zahnstangen-Andeutung)
    this._tone({ type: 'square', freq: 58, slideTo: 42, dur: 0.66, gain: 0.13, time: t0 });
    // Arretierungs-Klacke am Ende deswegs: metallischer Einschlag
    const t1 = t0 + 0.68;
    this._noise({ filterType: 'highpass', filterFreq: 2600, filterTo: 900, dur: 0.07, gain: 0.2, time: t1 });
    this._tone({ type: 'square', freq: 340, slideTo: 150, dur: 0.08, gain: 0.14, time: t1 });
    this._tone({ type: 'sine', freq: 92, slideTo: 55, dur: 0.14, gain: 0.22, time: t1 });
  }

  rocketLaunch() {    // Raketen-Salve (Boss ab Tier 3): aggressiver Zünd-Brüller
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    // harter Zünd-Knick (helles Aufrauschen)
    this._noise({ filterType: 'highpass', filterFreq: 2200, filterTo: 500, dur: 0.1, gain: 0.17, time: t0 });
    // Whoosh mit aufsteigendem Bandpass-Sweep
    this._noise({ filterType: 'bandpass', filterFreq: 500, filterTo: 2800, dur: 0.35, gain: 0.15, time: t0 });
    // brummendes Sakken: Säge-Sweep + tiefer Square-Sub
    this._tone({ type: 'sawtooth', freq: 170, slideTo: 45, dur: 0.3, gain: 0.14, time: t0 });
    this._tone({ type: 'square', freq: 88, slideTo: 38, dur: 0.26, gain: 0.09, time: t0 + 0.02 });
    // tiefes, dissonantes Grollen: zwei verstimmte Säges sunken in den Sub-
    // Raum — die bedrohliche Schwere hinter dem Zündknall
    this._tone({ type: 'sawtooth', freq: 52, slideTo: 31, dur: 0.5, gain: 0.15, time: t0 });
    this._tone({ type: 'sawtooth', freq: 52.9, slideTo: 31.4, dur: 0.5, gain: 0.13, time: t0 });
  }

  // Flug-Sound der Raketen-Salve: auffrischbare Drohne (wie die Laser-
  // Drohnen) — rocketFlightOn() startet je Salve neu, rocketFlightOff()
  // verstummt, wenn die letzte Rakete tot ist. Dunkles Motor-Heulen:
  // verstimmte Sägen + Sub-Bass + tiefpass-gerausch, das Tremolo rast
  // langsamer voran — wachsender Druck, solange die Raketen kommen.
  rocketFlightOn(dur) {
    if (!this.ctx) return;
    this.rocketFlightOff();   // Sicherheit: nie zwei Flug-Drohnen übereinander
    try {
      dur = Math.max(1, dur || 6);
      this._rocketDrone = this._buildDrone({
        dur, peak: 0.17, attack: 0.12,
        osc: [['sawtooth', 148, 128, 0.32],   // Motor-Heulen (sinkt leicht ab)
              ['sawtooth', 151.5, 131, 0.3],  // verstimmmt -> Schwerarpfen
              ['sine', 37, 32, 0.5]],         // Sub-Bass (gefühlter Druck)
        lfoF0: 5.5, lfoF1: 9,                 // Tremolo rast voran = Anspannung
        lp0: 1200, lp1: 800,
        nz0: 500, nz1: 320,
      });
    } catch (e) {}
  }

  rocketFlightOff() { // Flug-Drohne früh beenden (alle Raketen tot, Run-Ende)
    this._stopDrone(this._rocketDrone);
    this._rocketDrone = null;
  }

  // Rakete wird abgeschossen: lauter Knall — tiefes Druckwellen-Bootom +
  // helles Detonations-Knacken + Explosion Körper + mittlerer Säge-Schrei.
  // Deutlich lauter als die normale explosion(), sichtbar begleitet von der
  // Shockwave-Ring-Illusion (particles.shockwave) mit Schaden-Radius.
  rocketIntercept() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    // tiefes Druckwellen-Booom: Sub sackt in den Boden — im Brustkorb gefühlt
    this._tone({ type: 'sine', freq: 130, slideTo: 28, dur: 0.55, gain: 0.42, time: t0 });
    // scharfes Detonations-Knacken: heller Noise-Burst obendrauf
    this._noise({ filterType: 'highpass', filterFreq: 1500, filterTo: 350, dur: 0.1, gain: 0.3, time: t0 });
    // Explosions-Körper: Rauschen bricht per Tiefpass zusammen
    this._noise({ filterFreq: 2600, filterTo: 65, dur: 0.6, gain: 0.4, time: t0 });
    // mittlerer Explosionsschrei: Säge sackt mit
    this._tone({ type: 'sawtooth', freq: 230, slideTo: 55, dur: 0.32, gain: 0.17, time: t0 + 0.01 });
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

  // Jet wechseln (Hauptmenü): kurzer Engine-Schub mit Whoosh
  jetSwap() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    this._noise({ dur: 0.22, gain: 0.11, filterType: 'bandpass', filterFreq: 800, filterTo: 2600 });
    this._tone({ type: 'sawtooth', freq: 170, slideTo: 540, dur: 0.18, gain: 0.055, time: t0 });
    this._tone({ type: 'triangle', freq: 660, slideTo: 990, dur: 0.10, gain: 0.05, time: t0 + 0.06 });
  }

  /* ---------- Funk-Ansagen (Retro-Comms) ----------
     Jede Ansage klingt wie ein Handfunkgeraet: PTT-Klick + Squelch beim
     Oeffnen, hoerbares Kanalrauschen, enge nasale Blips mit leichtem
     Tonhoehen-Wackeln und Static-Silben dazwischen, doppelte
     Squelch-Antwort beim Schliessen. Keine Words — die Information
     zeigt zusaetzlich das Banner. Jedes Ereignis hat ein eigenes
     rhythmisches Motiv und ist so hoerscheidbar. */

  // Generische Uebertragung: t0 = Startzeit, seq = Blipp-Frequenzen (Hz),
  // gap = Abstand der Blitze, gain = Blipp-Lautstaerke
  _radio(t0, seq, gap, gain) {
    const g = gain == null ? 0.14 : gain;
    // Funk-Oeffnen: PTT-Klick + Squelch-Burst
    this._noise({ filterType: 'bandpass', filterFreq: 1800, dur: 0.08, gain: 0.16, time: t0 });
    this._tone({ type: 'square', freq: 1650, dur: 0.02, gain: 0.07, time: t0 + 0.01 });
    const t1 = t0 + 0.16;
    const tEnd = t1 + seq.length * gap;
    // Kanalrauschen waehrend der Uebertragung (hoerbar, wie echtes Funkgeraeusch)
    this._noise({ filterType: 'bandpass', filterFreq: 2200, dur: tEnd - t0 + 0.05, gain: 0.04, time: t0 });
    // Blipp-Sequenz: enger Bandpass auf die jeweilige Frequenz (nasal,
    // handfunk-typisch — in der Mittenfrequenz ist die Daempfung 0 dB),
    // leichte Tonhoehen-Streuung (Wackelkontakt) + Static-Silbe vorab
    for (let i = 0; i < seq.length; i++) {
      const tb = t1 + i * gap;
      this._noise({ filterType: 'bandpass', filterFreq: 1900, dur: 0.03, gain: 0.05, time: tb });
      const wob = 1 + (Math.random() * 0.02 - 0.01);   // +/-1 % Pitch-Wackeln
      this._tone({ type: 'square', freq: seq[i] * wob, dur: 0.085, gain: g, filter: seq[i] * wob, filterQ: 3.2, time: tb + 0.02 });
    }
    // Funk-Schiessen: doppelte Squelch-Antwort (typische Close-Tails)
    this._noise({ filterType: 'bandpass', filterFreq: 1700, dur: 0.04, gain: 0.10, time: tEnd });
    this._noise({ filterType: 'bandpass', filterFreq: 2400, dur: 0.06, gain: 0.13, time: tEnd + 0.05 });
    this._tone({ type: 'square', freq: 1400, dur: 0.02, gain: 0.05, time: tEnd + 0.06 });
  }

  /* ---- Funk-Rahmen um die Stimme ----
     Die Browser-Stimme laesst sich nicht filtern (Web-Speech-Blackbox),
     darum sitzt der Funk-Rahmen um sie herum: Oeffnen-Klick vor dem
     Satz, Statik-Bett darunter, Squelch-Klick danach — das laesst den
     Voice wie eine Funkuebertragung klingen. opts.fx = false schaltet
     den Rahmen ab (reine Stimme). */
  _commsOpen() {   // PTT-Oeffnen direkt vor dem Satz
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    this._noise({ filterType: 'bandpass', filterFreq: 1900, dur: 0.06, gain: 0.11, time: t0 });
    this._tone({ type: 'square', freq: 1500, dur: 0.02, gain: 0.045, time: t0 + 0.012 });
  }

  _commsClose() {  // Squelch-Schiessen nach dem Satz (doppelte Antwort wie _radio)
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    this._noise({ filterType: 'bandpass', filterFreq: 1700, dur: 0.04, gain: 0.09, time: t0 });
    this._noise({ filterType: 'bandpass', filterFreq: 2400, dur: 0.06, gain: 0.12, time: t0 + 0.05 });
  }

  _commsBedOn() {  // Statik-Bett unter der Stimme: loopendes Kanalrauschen
    if (!this.ctx || !this._noiseBuf || this._bedSrc) return;
    try {
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuf;
      src.loop = true;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 2100;
      f.Q.value = 0.9;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(COMMS_STATIC, t + 0.12);
      src.connect(f); f.connect(g); g.connect(this.sfxGain);
      src.start(t);
      this._bedSrc = src;
      this._bedGain = g;
    } catch (e) {}
  }

  _commsBedOff() { // Statik-Bett schnell ausblenden und stoppen
    const src = this._bedSrc, g = this._bedGain;
    this._bedSrc = null;
    this._bedGain = null;
    if (!src || !this.ctx) return;
    try {
      const t = this.ctx.currentTime;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t);
      g.gain.linearRampToValueAtTime(0.0001, t + 0.12);
      src.stop(t + 0.2);
    } catch (e) {}
  }

  radioBoss(delay) {    // dringend: harte Alarm-Blitze, absteigend
    if (!this.ctx) return;
    this._radio(this.ctx.currentTime + (delay || 0) + 0.05, [988, 988, 740, 988, 740, 740], 0.11, 0.17);
  }
  radioWave(delay) {    // neutral: zwei aufsteigende Aufmerksamkeits-Toene
    if (!this.ctx) return;
    this._radio(this.ctx.currentTime + (delay || 0), [660, 880], 0.13, 0.15);
  }
  radioHit(delay) {     // Beschaedigung: kurz, absteigend
    if (!this.ctx) return;
    this._radio(this.ctx.currentTime + (delay || 0), [523, 392], 0.12, 0.15);
  }
  radioCritical(delay) { // dringend: enge Alarm-Wechsel (kritischer Zustand)
    if (!this.ctx) return;
    this._radio(this.ctx.currentTime + (delay || 0), [880, 659, 880, 659], 0.1, 0.16);
  }
  radioOver(delay) {    // langsam: absteigend, "Mission gescheitert"
    if (!this.ctx) return;
    this._radio(this.ctx.currentTime + (delay || 0), [440, 349, 262], 0.22, 0.15);
  }
  radioRecord(delay) {  // hell: aufsteigende Fanfare — z. B. als Nachrigung
    if (!this.ctx) return;
    this._radio(this.ctx.currentTime + (delay || 0), [659, 784, 988, 1319], 0.09, 0.16);
  }
  radioWeapon(delay) {  // mechanisch: Doppel-Klick + aufsteigender Ton
    if (!this.ctx) return;
    this._radio(this.ctx.currentTime + (delay || 0), [1245, 1245, 880], 0.1, 0.14);
  }
  radioShield(delay) { // beruhigend: zwei aufsteigende Toene (Schutz aktiv)
    if (!this.ctx) return;
    this._radio(this.ctx.currentTime + (delay || 0), [523, 784], 0.12, 0.14);
  }

  /* ---------- Sprachausgabe (Web-Speech-API) ----------
     Mode 'voice'/'both' laesst eine deutsche Browser-Stimme die
     Ansagen vorlesen; 'funk'/'both' spielen zusaetzlich/alternativ
     die synthetisierten Radiomotive. Ist keine deutsche Stimme
     installiert, entfaellt der Sprach-Teil still (das Banner zeigt
     die Information weiterhin). Die Sprech-Queue stellt sicher,
     dass nacheinander folgende Ansagen (z. B. Game Over ->
     Rekord) nicht ineinander reden. */

  // Stimmen-Cache laden: Chrome/Firefox liefern sie asynchron
  initVoice() {
    try {
      if (!('speechSynthesis' in window)) return;
      const self = this;
      const load = function () {
        try {
          const vs = window.speechSynthesis.getVoices();
          if (vs && vs.length) self._voices = vs;
        } catch (e) {}
      };
      load();
      try { window.speechSynthesis.onvoiceschanged = load; } catch (e) {}
    } catch (e) {}
  }

  // Beste deutsche Stimme (de-DE > de-AT/CH > beliebig de-*); null = keine
  _pickVoice() {
    let vs = this._voices;
    if (!vs) {
      try { vs = window.speechSynthesis.getVoices(); } catch (e) { vs = null; }
    }
    if (!vs || !vs.length) return null;
    let best = null, bestScore = 0;
    for (let i = 0; i < vs.length; i++) {
      const lang = String(vs[i].lang || '').toLowerCase().replace('_', '-');
      if (lang.indexOf('de') !== 0) continue;
      let s = (lang === 'de-de') ? 4 : ((lang === 'de-at' || lang === 'de-ch') ? 3 : 2);
      const n = String(vs[i].name || '').toLowerCase();
      if (n.indexOf('enhanced') >= 0 || n.indexOf('natural') >= 0 || n.indexOf('premium') >= 0) s += 1;
      if (s > bestScore) { bestScore = s; best = vs[i]; }
    }
    return best;
  }

  _nowSec() {
    return (window.performance && window.performance.now) ? window.performance.now() / 1000 : Date.now() / 1000;
  }

  // Text in die Sprech-Queue (opts.at = Startzeit in s, 0 = sofort;
  // opts.vol = Lautstaerke-Faktor, 1 = normal, z. B. 0.6 fuer Hoerteste;
  // opts.fx = false schaltet den Funk-Rahmen um die Stimme ab)
  speak(text, opts) {
    if (this.muted) return;
    // Firefox+macOS: System-Stimme kaputt (Knall nach jedem Satz, Mozilla-
    // Bug 2057741) — komplett umgehen, Funk+Banner tragen die Info.
    if (isFirefoxOnMac()) {
      if (!this._ffMacWarned) {
        this._ffMacWarned = true;
        if (window.console && console.info) console.info('Firefox unter macOS: Sprachausgabe stumm (OS-Bug mit Lautstaerke-Knick) — Funk-Modus + Banner bleiben.');
      }
      return;
    }
    try {
      if (!('speechSynthesis' in window)) return;
      if (!this._pickVoice()) {
        // Stimmen koennten noch laden (async) — nur meckern, wenn die Liste
        // sicher befuellt ist und wirklich keine deutsche Stimme dabei ist
        let n = 0;
        try { n = (window.speechSynthesis.getVoices() || []).length; } catch (e) {}
        if (n > 0 && !this._noVoiceWarned) {
          this._noVoiceWarned = true;
          if (window.console && console.info) console.info('Keine deutsche Stimme gefunden — Sprach-Ansagen stumm (Modus "Funk" funktioniert weiter).');
        }
        return;
      }
      opts = opts || {};
      this._speechQueue.push({ text: text, rate: opts.rate || 1, pitch: opts.pitch || 1, at: opts.at || 0, vol: (typeof opts.vol === 'number') ? opts.vol : 1, fx: opts.fx !== false });
      if (this._speechQueue.length > 4) this._speechQueue.shift(); // alte faellig
      this._pumpSpeech();
    } catch (e) {}
  }

  // Queue abarbeiten: ein Utterance nach dem anderen
  _pumpSpeech() {
    if (this._speaking || !this._speechQueue.length) return;
    const item = this._speechQueue[0];
    const now = this._nowSec();
    if (item.at > now + 0.02) {
      // Noch nicht so weit (z. B. 'both': Stimme erst nach dem Radiomotiv)
      const self = this;
      if (!this._speechTimer) {
        this._speechTimer = setTimeout(function () {
          self._speechTimer = 0;
          self._pumpSpeech();
        }, (item.at - now) * 1000 + 30);
      }
      return;
    }
    this._speechQueue.shift();
    const self = this;
    const fx = item.fx !== false;   // Funk-Rahmen (Klicks + Statik) um die Stimme
    const id = ++this._speechSeq;
    this._speechId = id;
    const u = new SpeechSynthesisUtterance(item.text);
    u.lang = 'de-DE';
    const v = this._pickVoice();
    if (v) u.voice = v;
    u.volume = VOICE_VOLUME * (item.vol == null ? 1 : item.vol);   // bewusst leiser als die SFX-Musik
    u.rate = item.rate;
    // winziger Pitch-Jitter pro Wiederholung (+/-1,5 %) — mehrfach gleiche
    // Ansagen (z. B. "Flugzeug zerstört!") sonst robotisch gleich klingen
    u.pitch = Math.min(2, item.pitch * (0.985 + Math.random() * 0.03));
    const done = function () {
      if (self._speechId !== id) return; // schon weiter (Safety-Timer/Cancel)
      self._speaking = false;
      if (self._speechTimer) { clearTimeout(self._speechTimer); self._speechTimer = 0; }
      if (fx) { self._commsBedOff(); self._commsClose(); }
      self._pumpSpeech();
      // Musik-Duck erst zuruecknehmen, wenn keine weitere Ansage folgt
      if (!self._speechQueue.length && !self._speaking) self._commsDuck(false);
    };
    u.onend = done;
    u.onerror = done;
    this._speaking = true;
    if (fx) { this._commsOpen(); this._commsBedOn(); }
    this._commsDuck(true);   // Musik waehrend der Stimme leiser drehen
    // Sicherheitsnetz: manche Browser verschlucken onend — nach geschaetzter
    // Dauer trotzdem zur naechsten Ansage weiterschalten
    const est = 500 + item.text.length * 80 / item.rate;
    this._speechTimer = setTimeout(function () { if (self._speechId === id) done(); }, est + 2500);
    try { window.speechSynthesis.speak(u); } catch (e) { done(); }
  }

  // Alle Ansagen stoppen (Run-Start/Ende, Stumm, Modus aus, Hintergrund-Tab)
  clearSpeech() {
    let busy = this._speaking || this._speechQueue.length > 0;
    if (!busy) {
      // Fallback: der Synth spricht vllt. noch (States driften mal) — dann
      // ist cancel legitim
      try { busy = !!(window.speechSynthesis.speaking || window.speechSynthesis.pending); } catch (e) {}
    }
    this._speechQueue.length = 0;
    this._speechSeq++;            // offene Callbacks unschoedlich machen
    this._speaking = false;
    if (this._speechTimer) { clearTimeout(this._speechTimer); this._speechTimer = 0; }
    this._commsBedOff();          // Statik-Bett sofort stoppen (kein Schuss-Klick)
    this._commsDuck(false);       // Musik-Duck zuruecknehmen
    // cancel() nur wenn ueberhaupt etwas lief: ein idle Synth neu zu starten,
    // loest unter macOS einen Klick aus (upstream Read-Aloud: cancelIfBusy)
    if (busy) { try { window.speechSynthesis.cancel(); } catch (e) {} }
  }

  /* ---------- Ansagen (einheitlicher Einstieg) ----------
     kind: 'boss' | 'wave' | 'hit' | 'critical' | 'over' | 'record' | 'weapon' | 'wingman' | 'laser' | 'shield'
     opts: { wave, lives, delay, fx } — delay wirkt nur aufs Radiomotiv;
     fx = false schaltet den Funk-Rahmen um die Stimme ab.
     Bei commsOn (AN): Radiomotiv, danach ~1,15 s die Sprachausgabe.
     Die Information zeigt zusaetzlich immer das Banner. */
  announce(kind, opts) {
    if (!this.commsOn) return;
    opts = opts || {};
    const fn = COMMS_RADIO_FN[kind];
    const line = VOICE_LINES[kind];
    if (fn) {
      let d = opts.delay || 0;
      // beim Rekord wartet das Motiv, bis die Vor-Ansage als Sprache
      // durch ist — auf Firefox+Mac gibt es keine Stimme, da reicht der
      // Motiv-Overhang (radioRecord endet bei ~0,98 s)
      if (kind === 'record') d = Math.max(d, isFirefoxOnMac() ? 1.0 : 3.2);
      this[fn](d);
    }
    if (!line) return;
    const text = (typeof line.text === 'function') ? line.text(opts) : line.text;
    // Stimme beginnt nach dem Radiomotiv (~1,15 s), ohne Motiv sofort
    const at = fn ? this._nowSec() + 1.15 : 0;
    this.speak(text, { rate: line.rate, pitch: line.pitch, at: at, fx: opts.fx });
  }

  /* ---------- Musik (stimmungsbasierte Tracks) ---------- */
  startMusic(name) {
    if (!this.ctx || this._musicRunning) return;
    if (name && MUSIC_TRACKS[name]) this._track = name;
    if (!MUSIC_TRACKS[this._track]) this._track = 'startintro';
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

  // Effektive Basis-Lautstaerke: Grund-Gain * eigener Track-Faktor (def.gain)
  // — wirkt bei unlock(), beim Track-Wechsel und bei allen Duck-Rampen
  _musicBaseGain() {
    const def = MUSIC_TRACKS[this._track] || MUSIC_TRACKS.menu;
    return MUSIC_BASE_GAIN * (def.gain || 1);
  }

  // Einzelnen Track festlegen und wiederholen lassen (Modus 'single'). Wird von
  // der Testseite genutzt; das Spiel steuert die Musik ueber setMusicMode().
  setTrack(name) {
    if (!MUSIC_TRACKS[name]) return;
    this._mode = 'single'; // auch bei schon laufendem Track: Einzel-Modus erzwingen
    if (name === this._track) return;
    this._track = name;
    if (!this.ctx || !this._musicRunning) return; // noch nicht entsperrt: startet bei unlock()
    this._musicStep = 0;
    this._nextNoteTime = this.ctx.currentTime + 0.08;
    this._dipGain();
  }

  // Musik-Modus: 'playlist' = kontinuierlicher Flow ueber MUSIC_PLAYLIST (jeder
  // Track einmal, dann automatisch der nächste). 'gameover' = Unterbrechung
  // — dieser Track wiederholt sich, bis zur Playlist zurückgewechselt wird (die
  // setzt dann am unterbrochenen Punkt, also dem selben Playlist-Index, fort).
  // Boss-Kämpfe laufen nicht mehr hierueber, sondern ueber
  // startBossFight()/resumeBossMusic() (zufälliger Track aus der Shuffle-Bag).
  // Der Wave-Modus des Runs wird nicht hier, sondern ueber setWaveMusic(welle)
  // gesetzt. Vom Spiel jeden Frame aufgerufen; ist idempotent.
  setMusicMode(mode) {
    if (mode === this._mode) return;
    this._mode = (mode === 'playlist') ? 'playlist' : 'single';
    const track = (mode === 'playlist')
      ? (MUSIC_PLAYLIST[this._playlistPos] || 'startintro')
      : mode; // 'boss' | 'gameover' sind zugleich Track-Namen
    if (track === this._track) return;
    this._track = track;
    if (!this.ctx || !this._musicRunning) return; // noch nicht entsperrt: startet bei unlock()
    this._musicStep = 0;
    this._nextNoteTime = this.ctx.currentTime + 0.08;
    this._dipGain();
  }

  // Wave-Modus (Run): der Track richtet sich nach der Welle — pro Block von
  // CONFIG.BOSS_EVERY Wellen (nach jedem Boss) der nächste Track aus
  // WAVE_TRACK_CYCLE: Welle 1-5 → Track 1, 6-10 → Track 2 usf., nach dem
  // letzten Track wieder von vorn. Vom Spiel jede Welle aufgerufen;
  // idempotent. Ein per Musik-Button geskippter Track gilt bis zum nächsten
  // Block — dort greuert automatisch wieder der Block-Track.
  setWaveMusic(wave) {
    if (!WAVE_TRACK_CYCLE.length) return;
    // Ohne config.js (audio-test.html) faellt der Block auf 5 zurueck
    const every = (typeof CONFIG !== 'undefined' && CONFIG.BOSS_EVERY) || 5;
    const block = Math.floor((Math.max(1, wave) - 1) / every);
    if (block !== this._waveBlock) {
      this._waveBlock = block;
      this._waveSkip = 0;   // neuer Block: Skip-Abstand faellt weg
    }
    this._mode = 'wave';
    const track = WAVE_TRACK_CYCLE[(block + this._waveSkip) % WAVE_TRACK_CYCLE.length];
    if (track === this._track) return;
    this._track = track;
    if (!this.ctx || !this._musicRunning) return; // noch nicht entsperrt: startet bei unlock()
    this._musicStep = 0;
    this._nextNoteTime = this.ctx.currentTime + 0.08;
    this._dipGain();
  }

  // Run-Start: Wellen-Musik von vorn ansetzen (Block 0 = Track 01, Skip verwerfen)
  resetWaveMusic() {
    this._waveBlock = -1;
    this._waveSkip = 0;
  }

  // Shuffle-Bag: einen Boss-Track ziehen. Ist der Beutel leer, wird er mit
  // einer frisch gemischten Kopie von BOSS_TRACKS gefüllt — so spielt jeder
  // Track genau einmal, bevor einer doppelt kommen kann. Der Beutel läuft
  // über Runs hinweg weiter (wird nie zurückgesetzt), das No-Repeat-Garantie
  // gilt deshalb für die ganze Session.
  _drawBossTrack() {
    if (!this._bossBag.length) {
      this._bossBag = BOSS_TRACKS.slice();
      for (let i = this._bossBag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = this._bossBag[i]; this._bossBag[i] = this._bossBag[j]; this._bossBag[j] = tmp;
      }
    }
    return this._bossBag.pop();
  }

  // Boss-Kampf-Start (einmalig pro Kampf, aus spawnBoss()): zufälligen Track
  // aus der Shuffle-Bag ziehen und als Einzel-Track wiederholen lassen.
  startBossFight() {
    const track = this._drawBossTrack();
    this._bossTrack = track;
    this._mode = 'single';
    if (!MUSIC_TRACKS[track]) return; // Sicherheitsnetz: unbekannter Key
    this._track = track;
    if (!this.ctx || !this._musicRunning) return; // noch nicht entsperrt: startet bei unlock()
    this._musicStep = 0; // auch bei erneut gezogenem selben Track: Kampf beginnt bei Step 0
    this._nextNoteTime = this.ctx.currentTime + 0.08;
    this._dipGain();
  }

  // Fortsetzung während eines Boss-Kampfs (jeden Frame aus _syncMusic()):
  // stellt sicher, dass der gezogene Boss-Track läuft — ohne neuen Zug aus
  // der Bag. Nach Pause/Play (zwischenzeitlich lief Wellen-Musik) oder nach
  // Game-Over läuft der Track des laufenden Kampfs weiter, ab Step 0.
  // Idempotent: läuft der Track schon, passiert nichts.
  resumeBossMusic() {
    if (!this._bossTrack) { this.startBossFight(); return; } // Kampf ohne Zug (Test-Harness): nachziehen
    this._mode = 'single';
    if (this._track === this._bossTrack) return;
    this._track = this._bossTrack;
    if (!this.ctx || !this._musicRunning) return; // noch nicht entsperrt: startet bei unlock()
    this._musicStep = 0;
    this._nextNoteTime = this.ctx.currentTime + 0.08;
    this._dipGain();
  }

  // Musik-Button: sofort zum nächsten Track springen — im Wave-Modus (Run)
  // der nächste Track aus dem Wellen-Zyklus, sonst der nächste Platz in
  // MUSIC_PLAYLIST.
  skipToNext() {
    if (this._mode === 'wave') {
      if (!WAVE_TRACK_CYCLE.length) return;
      this._waveSkip = (this._waveSkip + 1) % WAVE_TRACK_CYCLE.length;
      const track = WAVE_TRACK_CYCLE[(this._waveBlock + this._waveSkip) % WAVE_TRACK_CYCLE.length];
      if (track === this._track) return;
      this._track = track;
      if (!this.ctx || !this._musicRunning) return; // Track wird bei unlock() übernommen
      this._musicStep = 0;
      this._nextNoteTime = this.ctx.currentTime + 0.08;
      this._dipGain();
      return;
    }
    if (!MUSIC_PLAYLIST.length) return;
    this._playlistPos = (this._playlistPos + 1) % MUSIC_PLAYLIST.length;
    this._mode = 'playlist';
    this._track = MUSIC_PLAYLIST[this._playlistPos];
    if (!this.ctx || !this._musicRunning) return; // Track wird bei unlock() übernommen
    this._musicStep = 0;
    this._nextNoteTime = this.ctx.currentTime + 0.08;
    this._dipGain();
  }

  // Weicher Gain-Dip für Track-Übergänge: kurz fast stumm, dann hochblenden
  _dipGain() {
    if (!this.ctx || !this.musicGain) return;
    try {
      const g = this.musicGain.gain;
      const now = this.ctx.currentTime;
      g.cancelScheduledValues(now);
      g.setValueAtTime(Math.max(0.0001, g.value), now);
      g.linearRampToValueAtTime(0.0001, now + 0.06);
      g.linearRampToValueAtTime(this._musicBaseGain() * this._duck, now + 0.5);
    } catch (e) {}
  }

  // Aeussere Ducking-Quelle 0..1 (z. B. 0.35 im Hintergrund-Tab) — wirkt
  // nur auf die Musik; die Ansagen-Dueckung kommt dazu via _commsDuck()
  setMusicDuck(duck) {
    const d = audioClamp(duck == null ? 1 : duck, 0, 1);
    if (d === this._duckExt) return;
    this._duckExt = d;
    this._applyDuck();
  }

  // Ansagen-Duck: waehrend eine Stimme spricht, laeuft die Musik leiser
  _commsDuck(on) {
    const d = on ? COMMS_DUCK : 1;
    if (d === this._duckComms) return;
    this._duckComms = d;
    this._applyDuck();
  }

  // Wirksamer Faktor = Minimum aller Quellen; weiche Rampe auf musicGain
  _applyDuck() {
    const d = Math.min(this._duckExt, this._duckComms);
    if (d === this._duck) return;
    this._duck = d;
    if (!this.ctx || !this.musicGain) return;
    try {
      const g = this.musicGain.gain;
      const now = this.ctx.currentTime;
      g.cancelScheduledValues(now);
      g.setValueAtTime(Math.max(0.0001, g.value), now);
      g.linearRampToValueAtTime(this._musicBaseGain() * d, now + 0.25);
    } catch (e) {}
  }

  _scheduleMusic() {
    if (!this.ctx || !this._musicRunning) return;
    let def = MUSIC_TRACKS[this._track] || MUSIC_TRACKS.menu;
    let spb = 60 / def.bpm / def.div; // Länge eines Steps in Sekunden
    while (this._nextNoteTime < this.ctx.currentTime + 0.15) {
      const step = this._musicStep;
      // Sicherheitsnetz: ein kaputter Schritt darf den Loop niemals stoppen —
      // der Scheduler läuft sonst in die Stille (Track wirkt "zu kurz")
      try {
        def.play(this, step, this._nextNoteTime, spb);
      } catch (e) {}
      this._nextNoteTime += spb;
      const next = step + 1;
      if (next < def.len) {
        this._musicStep = next;
      } else if (this._mode === 'playlist') {
        // Track einmal durchgelaufen -> automatisch zum nächsten der Playlist
        this._playlistPos = (this._playlistPos + 1) % MUSIC_PLAYLIST.length;
        this._track = MUSIC_PLAYLIST[this._playlistPos];
        this._musicStep = 0;
        def = MUSIC_TRACKS[this._track] || MUSIC_TRACKS.menu;
        spb = 60 / def.bpm / def.div;
        this._dipGain(); // weicher Übergang zum nächsten Track
      } else {
        // Einzel-Track (Modus 'single' oder 'wave'): wiederholt sich, bis das
        // Spiel wechselt (Boss/Game-Over/Wellen-Block/Testseite)
        this._musicStep = next % def.len;
      }
    }
  }
}

// Globale Instanz
const SoundFX = new Sound();