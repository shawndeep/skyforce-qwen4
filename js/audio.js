'use strict';
/* ============================================================
   audio.js — Web-Audio-Synth (SFX + stimmungsbasierte Musik-Tracks)
   Alles wird zur Laufzeit generiert, keine Assets.
   Der AudioContext startet direkt beim Laden, sofern der Browser
   Autoplay erlaubt — sonst bei der ersten Nutzer-Geste (siehe
   autostart()/unlock() und main.js).
   ============================================================ */

/* ---------- Musik-Tracks ----------
   Jeder Track: bpm, div (Steps pro Schlag: 2=Achtel, 4=16tel),
   len (Musterlänge in Steps), optional gain (relativer Lautstaerke-Faktor)
   und play(self, step, t, spb). */
const MUSIC_BASE_GAIN = 0.2;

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

  /* ---------- Gameplay-Tracks (wählbar im Hauptmenü) ----------
     Wechsel per "Musik"-Button; Auswahl liegt im Save
     (save.musicTrack), Standard: actionA. Namen siehe name-Feld. */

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

  /* ---------- Track-Nachbauten der hochgeladenen MP3s (Stil reinterpretiert)
     Hörbar auf audio-test.html und per Musik-Button im Spiel — sie stehen
     im Wechsel-Zyklus (MUSIC_VARIANTS). ---------- */

  /* Nachbau „my grill1" → „Grillmeister": dunkler Bass-Groove mit F#-Pedal
     (98 BPM, A-Moll, Bass wandert G2 A2 A#2 D3 F2), Dm-Arpeggio-Melodie.
     Zwei Takte dunklesIntro, dann Groove; ab Takt 11 bricht der Sound auf
     (wie im Original: Mitten hell, hohes Glimmern), der letzte Takt fährt
     zurück ins Dunkle. 16 Takte = 64 Steps. */
  grillmeister: {
    name: 'Grillmeister',
    bpm: 98, div: 4, len: 64,
    play(self, step, t, spb) {
      const bar = (step / 4) | 0;
      const inBar = step % 4;
      const bright = bar >= 11; // helle 2. Haelfte wie im Original
      // Bass: G2 A2 A#2 D3 F2 je Takt (wie im Original), dunkler 2-Takt-Einstieg
      const bassNotes = [43, 45, 46, 50, 41, 46, 45, 43];
      const bass = bar < 2 ? 43 : bassNotes[bar - 2];
      const roots = [45, 41, 46, 43]; // A2 F2 A#2 G2 — harmony roots
      if (bar >= 2) {
        self._tone({ type: 'sine', freq: self._freqFromMidi(bass), dur: spb * 3.4, gain: 0.22, attack: 0.01, dest: self.musicGain, time: t });
      }
      if (bar < 2) { // dunklesIntro: tiefe Drone + kalter Pad
        if (step === 0) {
          self._tone({ type: 'sine', freq: self._freqFromMidi(33), dur: 4.5, gain: 0.12, attack: 1.2, dest: self.musicGain, time: t });
          self._tone({ type: 'triangle', freq: self._freqFromMidi(57), dur: 4.3, gain: 0.035, attack: 1.0, dest: self.musicGain, time: t });
        }
      } else if (inBar === 0) { // Pad-Schleier pro Takt (dunkel bzw. hell)
        const ch = roots[(bar - 2) % 4];
        const vo = bright ? [ch + 12, ch + 15, ch + 19] : [ch, ch + 3, ch + 7];
        for (let i = 0; i < vo.length; i++) {
          self._tone({ type: 'triangle', freq: self._freqFromMidi(vo[i]), dur: 2.3, gain: bright ? 0.03 : 0.04, attack: 0.5, dest: self.musicGain, time: t });
        }
      }
      // Trommeln: Kick 1 & 3, Snare 2 & 4, Achtel-Hats ab dem Groove
      if (bar >= 2 && (inBar === 0 || inBar === 2)) {
        self._tone({ type: 'sine', freq: 128, slideTo: 42, dur: 0.09, gain: 0.24, attack: 0.002, dest: self.musicGain, time: t });
      }
      if (bar >= 2 && (inBar === 1 || inBar === 3)) {
        self._noise({ filterType: 'highpass', filterFreq: 1900, dur: 0.08, gain: 0.085, dest: self.musicGain, time: t });
      }
      if (bar >= 2 && step % 2 === 0) {
        self._noise({ filterType: 'highpass', filterFreq: bright ? 7800 : 6800, dur: 0.022, gain: bright ? 0.042 : 0.036, dest: self.musicGain, time: t });
      }
      // Dm-Arpeggio-Melodie (A4 D5 F5 A5) mit F#-Pedal — je Takt eine Note
      const arp = [69, 74, 77, 81];
      if (bar >= 2 && inBar === 1) {
        self._tone({ type: 'triangle', freq: self._freqFromMidi(66), dur: 0.4, gain: 0.045, attack: 0.008, dest: self.musicGain, time: t });
      }
      if (bar >= 2 && inBar === 2) {
        const note = bright ? arp[((bar - 11) % 4 + 4) % 4] : (bar % 2 === 0 ? 77 : 69);
        self._tone({ type: 'triangle', freq: self._freqFromMidi(note), dur: spb * 1.7, gain: 0.075, attack: 0.01, dest: self.musicGain, time: t });
        self._tone({ type: 'triangle', freq: self._freqFromMidi(note), dur: spb * 1.3, gain: 0.028, attack: 0.01, dest: self.musicGain, time: t + spb * 3 });
      }
      // Helle 2. Haelfte: A#-Schimmer + hohes Glimmern (wie das Original-„Aufbluhen")
      if (bright && inBar === 3) {
        self._tone({ type: 'sine', freq: self._freqFromMidi(79), dur: 0.5, gain: 0.03, attack: 0.01, dest: self.musicGain, time: t });
      }
      if (bright && bar % 2 === 1 && inBar === 3) {
        self._tone({ type: 'sine', freq: self._freqFromMidi(88), dur: 0.45, gain: 0.026, attack: 0.01, dest: self.musicGain, time: t });
      }
      // Letzter Takt: Ausklang ins Dunkle — Sweep + A5-Glow
      if (bar === 15) {
        if (inBar === 0) {
          self._noise({ filterType: 'highpass', filterFreq: 250, filterTo: 5200, dur: 1.5, gain: 0.04, dest: self.musicGain, time: t });
        }
        if (inBar === 2) {
          self._tone({ type: 'sine', freq: self._freqFromMidi(81), dur: 0.7, gain: 0.03, attack: 0.01, dest: self.musicGain, time: t });
        }
      }
    },
  },

  /* Nachbau „my grill2" → „Grillparty": Four-on-the-floor-Aufbau in D-Moll
     (94 BPM, Dm Gm C F Am) — F4-Pedal-Riff ueber 4 Takte, dann Groove mit
     Achtel-Bass, Melodie klettert von A4 bis D6/A5, laenger Build mit
     Riser + D6-Stichen, letzter Takt faellt zurueck. 8 Takte = 32 Steps. */
  grillparty: {
    name: 'Grillparty',
    bpm: 94, div: 4, len: 32,
    play(self, step, t, spb) {
      const bar = (step / 4) | 0;
      const inBar = step % 4;
      const ci = (bar + 1) % 4;
      const chords = [[55, 58, 62, 67], [60, 65, 69, 72], [55, 60, 64, 67], [57, 60, 64, 69]]; // Dm Gm C F
      const roots = [38, 43, 36, 41]; // D2 G2 C2 F2
      // F4-Pedal-Riff: Note auf jeder Note der ersten 4 Takte (wie im Original)
      if (bar < 4) {
        self._tone({ type: 'triangle', freq: self._freqFromMidi(65), dur: 0.4, gain: 0.06, attack: 0.008, dest: self.musicGain, time: t });
      }
      if (inBar === 0) {
        const ch = chords[ci];
        for (let i = 0; i < ch.length; i++) {
          self._tone({ type: 'triangle', freq: self._freqFromMidi(ch[i]), dur: 2.5, gain: 0.04, attack: 0.5, dest: self.musicGain, time: t });
        }
        if (bar >= 4) { // Bass ab dem Groove: Achtel, Oktav-Sprung am Taktende
          self._tone({ type: 'sine', freq: self._freqFromMidi(roots[ci]), dur: spb * 3.2, gain: 0.22, attack: 0.012, dest: self.musicGain, time: t });
          self._tone({ type: 'sine', freq: self._freqFromMidi(roots[ci] + 12), dur: spb * 1.4, gain: 0.12, attack: 0.008, dest: self.musicGain, time: t + spb * 2 });
        }
      }
      if (bar >= 4 && step % 4 === 0) { // Four-on-the-floor-Kick
        self._tone({ type: 'sine', freq: 128, slideTo: 42, dur: 0.09, gain: 0.25, attack: 0.002, dest: self.musicGain, time: t });
      }
      if (bar >= 4 && (inBar === 1 || inBar === 3)) { // weiche Snare
        self._noise({ filterType: 'highpass', filterFreq: 1900, dur: 0.08, gain: 0.085, dest: self.musicGain, time: t });
      }
      if (bar >= 4 && step % 2 === 0) { // Achtel-Hats
        self._noise({ filterType: 'highpass', filterFreq: step % 4 === 2 ? 7600 : 6800, dur: 0.022, gain: step % 4 === 2 ? 0.05 : 0.036, dest: self.musicGain, time: t });
      }
      // Melodie: kletternde Achtel-Figur (A4 D5 F5 A5 → D6/A5-Hoehepunkt)
      const climb = [69, 74, 77, 81];
      if (bar >= 4 && step % 2 === 0) {
        const e = (step / 2) | 0; // Achtel-Index im 4-Takt-Muster
        const hi = e >= 12;
        const note = hi ? (e % 2 === 0 ? 81 : 86) : climb[e % 4];
        self._tone({ type: 'triangle', freq: self._freqFromMidi(note), dur: spb * 1.4, gain: hi ? 0.07 : 0.06, attack: 0.01, dest: self.musicGain, time: t });
        self._tone({ type: 'triangle', freq: self._freqFromMidi(note), dur: spb * 1.1, gain: 0.026, attack: 0.01, dest: self.musicGain, time: t + spb * 3 });
      }
      // Build im letzten Takt: D6-Stiche + Riser Richtung Loop-Schleife
      if (bar === 7) {
        if (inBar % 2 === 0) {
          self._tone({ type: 'sine', freq: self._freqFromMidi(86), dur: 0.5, gain: 0.045, attack: 0.01, dest: self.musicGain, time: t });
        }
        if (step === 28) {
          self._noise({ filterType: 'highpass', filterFreq: 300, filterTo: 6200, dur: spb * 4, gain: 0.045, dest: self.musicGain, time: t });
        }
      }
    },
  },

  /* Nachbau „Amour Sur Les Rails" → „Amour Sur Les Rails": Ballade in G-Moll
     (82 BPM, Gm Eb Bb Cm) — erste Haelfte hell (Glöckchen D5/A5/D6), ab
     Takt 5 dunkler (tiefe Pads, G4-Figur), G2-C2-A1-Wanderbass. 8 Takte =
     32 Steps; der letzte Takt laesst die Bahn ausklingen. */
  amour: {
    name: 'Amour Sur Les Rails',
    bpm: 82, div: 4, len: 32,
    play(self, step, t, spb) {
      const bar = (step / 4) | 0;
      const inBar = step % 4;
      const ci = bar % 4;
      const dark = bar >= 4; // zweite Haelfte dunkler (wie im Original)
      const chords = [[55, 58, 62, 67], [51, 55, 58, 63], [58, 62, 65, 70], [51, 55, 58, 63]]; // Gm Eb Bb Eb
      const roots = [43, 39, 34, 34]; // G2 Eb2 Bb1 Bb1
      const walk = [43, 36, 33, 38, 43, 36, 33, 29]; // G2 C2 A1 F1 (Wanderbass)
      if (bar === 0 && step === 0) { // Fade-in wie im Original: weicher Einstieg
        self._tone({ type: 'sine', freq: self._freqFromMidi(31), dur: 3.5, gain: 0.10, attack: 1.5, dest: self.musicGain, time: t });
      }
      if (inBar === 0) {
        const ch = chords[ci];
        for (let i = 0; i < ch.length; i++) {
          self._tone({ type: 'triangle', freq: self._freqFromMidi(ch[i]), dur: 2.9, gain: dark ? 0.032 : 0.042, attack: 0.6, dest: self.musicGain, time: t });
        }
        self._tone({ type: 'sine', freq: self._freqFromMidi(dark ? roots[ci] - 12 : roots[ci]), dur: spb * 6, gain: 0.16, attack: 0.2, dest: self.musicGain, time: t });
      }
      if (inBar === 2) { // Wanderbass: G2 C2 A1 F1 ueber 2 Takte
        self._tone({ type: 'sine', freq: self._freqFromMidi(walk[(bar % 8)]), dur: spb * 2.2, gain: 0.13, attack: 0.02, dest: self.musicGain, time: t });
      }
      if (step % 8 === 0) { // weicher Kick auf den Haeften
        self._tone({ type: 'sine', freq: 110, slideTo: 38, dur: 0.11, gain: 0.16, attack: 0.004, dest: self.musicGain, time: t });
      }
      if (step % 8 === 4) { // zartes Schwingen
        self._noise({ filterType: 'highpass', filterFreq: 7200, dur: 0.05, gain: 0.028, dest: self.musicGain, time: t });
      }
      // Glöckchen-Melodie: hell (D5 A5 D6) bzw. dunkel (G4-Figur)
      if (!dark) {
        const bell = { 3: 74, 7: 81, 11: 86, 15: 70, 19: 81, 23: 86, 27: 70 };
        if (bell[step] != null) {
          self._tone({ type: 'sine', freq: self._freqFromMidi(bell[step]), dur: 0.9, gain: 0.075, attack: 0.01, dest: self.musicGain, time: t });
          self._tone({ type: 'sine', freq: self._freqFromMidi(bell[step]), dur: 0.7, gain: 0.026, attack: 0.01, dest: self.musicGain, time: t + spb * 3 });
        }
      } else {
        const fig = { 17: 67, 20: 70, 23: 67, 26: 65, 29: 62 };
        if (fig[step] != null) {
          self._tone({ type: 'triangle', freq: self._freqFromMidi(fig[step]), dur: spb * 2.2, gain: 0.06, attack: 0.02, dest: self.musicGain, time: t });
          self._tone({ type: 'triangle', freq: self._freqFromMidi(fig[step]), dur: spb * 1.8, gain: 0.022, attack: 0.02, dest: self.musicGain, time: t + spb * 3 });
        }
      }
      // Letzter Takt: Ausklang — D5-Glow + langer Pad-Schwanz
      if (bar === 7 && inBar === 1) {
        self._tone({ type: 'sine', freq: self._freqFromMidi(74), dur: 1.2, gain: 0.05, attack: 0.02, dest: self.musicGain, time: t });
        self._tone({ type: 'triangle', freq: self._freqFromMidi(55), dur: 2.6, gain: 0.035, attack: 0.8, dest: self.musicGain, time: t });
      }
    },
  },

  /* Nachbau „Doin it Right" → „Doin It Right": treibender Rock-Groove in
     F#-Moll/F#-Dur (88.5 BPM, F#m D#m C# B) — der Original-Bass bleibt auf
     A1 (4 Schlaege) → C2 (2) → F1 (4) → C2 (2), dazu dunkler Sawtooth-Bass,
     getragene Moll-Pads, sparse Hoehen-Sprenkel (E6/F#6/C#6). 8 Takte =
     32 Steps; der letzte Takt ist der Build Richtung Schleife. */
  right: {
    name: 'Doin It Right',
    bpm: 88.5, div: 4, len: 32,
    play(self, step, t, spb) {
      const bar = (step / 4) | 0;
      const inBar = step % 4;
      const ci = bar % 4;
      const chords = [[54, 57, 61, 66], [51, 54, 58, 63], [49, 53, 56, 61], [50, 54, 57, 62]]; // F#m D#m C#m B
      // Original-Bass: A1 auf Schlag 1-4, C2 auf 5-6, F1 auf 7-10, C2 auf 11-12
      const bassN = (inBar <= 1) ? 33 : (inBar === 2) ? 36 : (inBar <= 3) ? 29 : 36;
      self._tone({ type: 'sawtooth', freq: self._freqFromMidi(bassN), dur: spb * 0.9, gain: 0.24, attack: 0.008, dest: self.musicGain, time: t });
      if (inBar === 0) { // getragener Pad + dunkler Sub
        const ch = chords[ci];
        for (let i = 0; i < ch.length; i++) {
          self._tone({ type: 'triangle', freq: self._freqFromMidi(ch[i]), dur: 2.6, gain: 0.032, attack: 0.55, dest: self.musicGain, time: t });
        }
        self._tone({ type: 'sine', freq: self._freqFromMidi(30), dur: spb * 7, gain: 0.14, attack: 0.1, dest: self.musicGain, time: t }); // F#1-Dark-Drone
      }
      if (inBar === 0 || inBar === 2) { // Kick auf Schlag 1 & 3
        self._tone({ type: 'sine', freq: 128, slideTo: 42, dur: 0.09, gain: 0.26, attack: 0.002, dest: self.musicGain, time: t });
      }
      if (inBar === 1 || inBar === 3) { // Snare auf Schlag 2 & 4
        self._noise({ filterType: 'highpass', filterFreq: 1900, dur: 0.08, gain: 0.09, dest: self.musicGain, time: t });
      }
      // 16tel-Hats (das Original hat dichte Hats), Off-Beat betont
      self._noise({ filterType: 'highpass', filterFreq: step % 2 === 0 ? 6800 : 7800, dur: 0.018, gain: step % 4 === 2 ? 0.034 : 0.026, dest: self.musicGain, time: t });
      // Sparse Hoehen-Sprenkel (E6/F#6/C#6) — nur gegen Ende des Musters
      const spark = { 28: 88, 30: 90 };
      if (spark[step] != null) {
        self._tone({ type: 'sine', freq: self._freqFromMidi(spark[step]), dur: 0.5, gain: 0.03, attack: 0.01, dest: self.musicGain, time: t });
      }
      // Build im letzten Takt: Snare-16tel-Lauf + Riser
      if (bar === 7) {
        if (inBar >= 2) {
          self._noise({ filterType: 'highpass', filterFreq: 2300, dur: 0.05, gain: 0.04 + (inBar - 2) * 0.015, dest: self.musicGain, time: t });
        }
        if (step === 30) {
          self._noise({ filterType: 'highpass', filterFreq: 350, filterTo: 5800, dur: spb * 2, gain: 0.04, dest: self.musicGain, time: t });
        }
      }
    },
  },
};

// Reihenfolge = Wechsel-Reihenfolge ueber den Musik-Button
// (3 Gameplay-Tracks + Nachtfunk + Intro + die 4 MP3-Nachbauten; im
// Hauptmenü bleibt „Intro" der Start-Track)
const MUSIC_VARIANTS = ['actionA', 'actionB', 'actionC', 'menufunk', 'startintro',
  'grillmeister', 'grillparty', 'amour', 'right'];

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

// Text + Stimm-Parameter pro Ereignis (rate/pitch = Charakter der Ansage,
// zertaenelt: boss dringend/hoch, over tief und gravitaetlich, record
// hell, weapon sachlich-mechanisch). Zusaetzlich gibt _pumpSpeech() jeder
// Wiederholung einen winzigen Pitch-Jitter (+/-1,5 %) gegen den
// Roboter-Effekt bei mehrfachen gleichen Ansagen.
const VOICE_LINES = {
  boss:   { text: 'Warnung! Boss im Anflug!', rate: 1.12, pitch: -5.0 },
  wave:   { text: function (o) { return 'Welle ' + ((o && o.wave) || 1) + ' startet!'; }, rate: 1.0, pitch: -5.0 },
  hit:    { text: function (o) { return 'Flugzeug kaputt! Noch ' + ((o && o.lives) || 0) + ' Leben übrig.'; }, rate: 1.08, pitch: -5.0 },
  over:   { text: 'Mission gescheitert.', rate: 0.78, pitch: -5.0 },
  record: { text: 'Neuer Rekord!', rate: 1.06, pitch: -5.0 },
  weapon: { text: 'Raketen-System freigeschaltet!', rate: 1.1, pitch: -5.0 },
};

// Ereignis -> Radiomotiv-Methode (wird bei Ansagen AN gespielt)
const COMMS_RADIO_FN = {
  boss: 'radioBoss', wave: 'radioWave', hit: 'radioHit',
  over: 'radioOver', record: 'radioRecord', weapon: 'radioWeapon',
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
    this._bedSrc = null;    // Statik-Bett unter der Stimme (loopendes Rauschen)
    this._bedGain = null;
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

  shield() {   // Boss aktiviert Energieschild: aufsteigender Energie-Schwung
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    this._tone({ type: 'sine', freq: 300, slideTo: 620, dur: 0.28, gain: 0.15, time: t0 });
    this._tone({ type: 'sine', freq: 450, slideTo: 930, dur: 0.32, gain: 0.11, time: t0 + 0.07 });
    this._noise({ filterFreq: 4200, filterTo: 1400, dur: 0.22, gain: 0.05 });
  }

  deflect() {   // Schuss prallt vom Schild ab (gedrosselt)
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - (this._lastDeflect || 0) < 0.05) return;
    this._lastDeflect = now;
    this._tone({ type: 'square', freq: 1500, slideTo: 620, dur: 0.05, gain: 0.05 });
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
    this._speechQueue.length = 0;
    this._speechSeq++;            // offene Callbacks unschoedlich machen
    this._speaking = false;
    if (this._speechTimer) { clearTimeout(this._speechTimer); this._speechTimer = 0; }
    this._commsBedOff();          // Statik-Bett sofort stoppen (kein Schuss-Klick)
    this._commsDuck(false);       // Musik-Duck zuruecknehmen
    try { window.speechSynthesis.cancel(); } catch (e) {}
  }

  /* ---------- Ansagen (einheitlicher Einstieg) ----------
     kind: 'boss' | 'wave' | 'hit' | 'over' | 'record' | 'weapon'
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
      // durch ist
      if (kind === 'record') d = Math.max(d, 3.2);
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

  // Track wechseln ('menu' | 'menufunk' | 'actionA/B/C' | 'boss' | 'gameover') — mit weichem Gain-Dip
  setTrack(name) {
    if (!MUSIC_TRACKS[name] || name === this._track) return;
    this._track = name;
    if (!this.ctx || !this._musicRunning) return; // noch nicht entsperrt: startet bei unlock()
    this._musicStep = 0;
    this._nextNoteTime = this.ctx.currentTime + 0.08;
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
    const d = clamp(duck == null ? 1 : duck, 0, 1);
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
    const def = MUSIC_TRACKS[this._track] || MUSIC_TRACKS.menu;
    const spb = 60 / def.bpm / def.div; // Länge eines Steps in Sekunden
    while (this._nextNoteTime < this.ctx.currentTime + 0.15) {
      const step = this._musicStep;
      // Sicherheitsnetz: ein kaputter Schritt darf den Loop niemals stoppen —
      // der Scheduler läuft sonst in die Stille (Track wirkt "zu kurz")
      try {
        def.play(this, step, this._nextNoteTime, spb);
      } catch (e) {}
      this._nextNoteTime += spb;
      this._musicStep = (step + 1) % def.len;
    }
  }
}

// Globale Instanz
const SoundFX = new Sound();