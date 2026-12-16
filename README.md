# Sky Force — Browser Remake

Ein vertikal scrollender Shoot-'em-up (Sky-Force-Klon) in purem Vanilla-JavaScript + HTML5 Canvas. Kein Build, keine Abhängigkeiten, keine Assets — Grafik und Sound werden vollständig prozedural zur Laufzeit generiert.

## Spielen

**`index.html` per Doppelklick im Browser öffnen** — fertig. Das Spiel läuft direkt über `file://` (klassische Skripte statt ES-Module). Alternativ auf jedem beliebigen statischen Server.

Getestet in aktuellen Versionen von Chrome, Edge und Firefox.

## Steuerung

| Eingabe | Aktion |
|---|---|
| ↑ / ↓ in allen Menüs (Hauptmenü, Pause, Game-Over, Upgrades) | Auswahl verschieben (mit Umbruch) — beim Öffnen ist die erste Position markiert (im Shop: die erste Zeile „Feuerkraft"; nach einem Kauf bleibt dieselbe Zeile markiert) |
| Enter / Leertaste | Markierten Eintrag auslösen — ohne Markierung: Standardaktion (Spiel starten / Weiterspielen / Shop schließen) |
| ← / → im Hauptmenü | Jet wechseln (mit Sound) — nur wenn die Jet-Wahl der markierte Menü-Punkt ist (per ↑/↓ anwählbar, 4. Punkt); Enter/Leertaste dort löst bewusst nichts aus |
| Pfeiltasten / WASD / Maus / Touch | Schiff bewegen |
| — | Feuer ist automatisch |
| Leertaste | Smart-Bombe |
| Shift | Fokus-Modus (langsamer, präzise) |
| P / Esc | Pause (im Upgrade-Shop: schließen) |
| M | Ton an/aus |

## Features

- **6 Gegnertypen** (u. a. Kamikaze mit Homing, Schützen, Heavy) plus **Boss alle 5 Wellen** mit Multiple-Phasen-KI
- **Power-ups:** Münzen, Waffen-Level (1–6), Extra-Leben, Bomben, Magnet
- **Meta-Shop** mit 6 permanenten Upgrades (Feuerkraft, Kadenz, Spread, Panzerung, Magnet, Bomben)
- **Prozedurale Grafik** (Canvas-Pfadzeichnung) und **Web-Audio-Synth** mit stimmungsbasierter Musik: ruhiges Menü, **3 wählbare Gameplay-Tracks** (Button „♫ Musik" im Hauptmenü: *Warm Flow*, *Höhenflug*, *Cinematic Pulse* — mit kurzen Hörproben beim Wechsel), Boss- und Game-Over-Tracks
- **4 wählbare Jets** mit animierter Vorschau im Hauptmenü (◀ ▶-Pfeile oder ←/→-Tasten: *Falke*, *Nachtschatten*, *Medi*, *Donnerschlag*) — reine Optik, die Spielmechanik ist bei allen identisch
- **Persistierter Fortschritt:** Coins, Highscore, Upgrade-Stufen, Toneinstellung, gewählte Musik und Jet überleben Sitzungen (`localStorage`)
- Auto-Pause bei Fensterwechsel, DPR-Skalierung, Hochformat 480×800

## Technik

Reihenfolge der Skripte (bewusst als klassische `<script>`-Tags, damit `file://` funktioniert):

```
config → audio → input → particles → background → entities → waves → upgrades → ui → game → main
```

- `js/game.js` — State-Machine (`menu`/`playing`/`paused`/`shop`/`gameover`), Loop, Kollisionen, HUD
- `js/entities.js` — Bullet, Player, Enemy, Boss, Pickup
- `js/waves.js` — Wellen-Direktor (Scheduling, Schwierigkeitskurve)
- `js/upgrades.js` — persistente Meta-Upgrades
- `js/audio.js` — Web-Audio-Synth (SFX + Musik); startet direkt beim Laden, sofern der Browser Autoplay erlaubt — sonst bei der ersten Geste (auch HTML-Buttons)

## Entwicklung

```
cscript //nologo check.js
```

Prüft strukturell (Klammern/Strings/Kommentare) alle JS-Dateien — nur ein Dev-Werkzeug, wird vom Spiel nicht geladen.
