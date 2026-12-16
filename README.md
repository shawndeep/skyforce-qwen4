# Sky Force — Browser Remake

Ein vertikal scrollender Shoot-'em-up (Sky-Force-Klon) in purem Vanilla-JavaScript + HTML5 Canvas. Kein Build, keine Abhängigkeiten, keine Assets — Grafik und Sound werden vollständig prozedural zur Laufzeit generiert.

## Spielen

**`index.html` per Doppelklick im Browser öffnen** — fertig. 

Oder direkt online spielen: **[shawndeep.github.io/skyforce-qwen4](https://shawndeep.github.io/skyforce-qwen4/)** (GitHub Pages)

Getestet in aktuellen Versionen von Chrome, Edge und Firefox.

## Galerien

Zwei eigenständige Anschauungs-Seiten (online verlinkt oder lokal per Doppelklick öffnen):

- **Jet-Varianten** — [online](https://shawndeep.github.io/skyforce-qwen4/jet-varianten.html) · [Quellcode](jet-varianten.html) — alle 5 Jets animiert im Original-Look des Spiels, jeweils mit Beschreibung
- **Gegner & Boss** — [online](https://shawndeep.github.io/skyforce-qwen4/gegner-galerie.html) · [Quellcode](gegner-galerie.html) — alle 4 Gegnertypen plus Boss „Schattensplitter", animiert mit Rauch- und Ionenflammen-Effekten

## Steuerung


| Eingabe                                                      | Aktion                                                                                                                                                                  |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ↑ / ↓ in allen Menüs (Hauptmenü, Pause, Game-Over, Upgrades) | Auswahl verschieben (mit Umbruch) — beim Öffnen ist die erste Position markiert (im Shop: die erste Zeile „Feuerkraft"; nach einem Kauf bleibt dieselbe Zeile markiert) |
| Enter / Leertaste                                            | Markierten Eintrag auslösen — ohne Markierung: Standardaktion (Spiel starten / Weiterspielen / Shop schließen)                                                          |
| ← / → im Hauptmenü                                           | Jet wechseln (mit Sound) — nur wenn die Jet-Wahl der markierte Menü-Punkt ist (per ↑/↓ anwählbar, 4. Punkt); Enter/Leertaste dort löst bewusst nichts aus               |
| Pfeiltasten / WASD / Maus / Touch                            | Schiff bewegen                                                                                                                                                          |
| —                                                            | Feuer ist automatisch                                                                                                                                                   |
| Leertaste                                                    | Smart-Bombe                                                                                                                                                             |
| Shift                                                        | Fokus-Modus (langsamer, präzise)                                                                                                                                        |
| P / Esc                                                      | Pause (im Upgrade-Shop: schließen)                                                                                                                                      |
| M                                                            | Ton an/aus                                                                                                                                                              |


## Aktuelle Features 

- **6 Gegnertypen** (u. a. Kamikaze mit Homing, Schützen, Heavy) plus **Boss alle 5 Wellen** mit Multiple-Phasen-KI
- **Power-ups:** Münzen, Waffen-Level (1–6), Extra-Leben, Bomben, Magnet
- **Meta-Shop** mit 6 permanenten Upgrades (Feuerkraft, Schnellfeuer, Streufeuer, Panzerung, Magnet, Bomben)
- **Prozedurale Grafik** (Canvas-Pfadzeichnung) und **Web-Audio-Synth** mit stimmungsbasierter Musik: ruhiges Menü, **3 wählbare Gameplay-Tracks** (Button „♫ Musik" im Hauptmenü: *Warm Flow*, *Höhenflug*, *Cinematic Pulse* — mit kurzen Hörproben beim Wechsel), Boss- und Game-Over-Tracks
- **Kommando-Ansagen — einfach an/aus per Button „📢 Ansage" im Hauptmenü + Pause-Menü** (AN = Stimme + Funk gleichzeitig, AUS = alles aus — im Save gemerkt), mit Motiven und Ansagen bei **Boss-Warnung**, **Leben-Verlust**, **Game Over**, **neuem Rekord** und **Waffenlevel 5** (Raketen); die Wellen-Ansage ist bewusst deaktiviert (das Banner reicht dort), die Information zeigt zusaetzlich immer das Banner
  - **Stimme:** deutsche Browser-Stimme (Web-Speech-API, `de-DE` bevorzugt) liest kurze Saetze vor — „Warnung! Boss im Anflug!", „Noch 2 Leben uebrig." usw.; ohne installierte deutsche Stimme entfaellt der Sprach-Teil still
  - **Funk:** komplett synthetisiert (keine Samples), handfunk-typisch: PTT-Klick, Squelch-Tails, hoehrbares Kanalrauschen, enge nasale Blips mit Pitch-Wackeln
- **5 wählbare Jets** mit animierter Vorschau im Hauptmenü: *Wildkatze* (Standard), *Falke*, *Nachtschatten*, *Medi*, *Donnerschlag*) — reine Optik, die Spielmechanik ist bei allen identisch
- **Persistierter Fortschritt:** Coins, Highscore, Upgrade-Stufen, Toneinstellung, gewählte Musik, Ansagen-Modus und Jet überleben Sitzungen (`localStorage`)
- Auto-Pause bei Fensterwechsel, DPR-Skalierung, Hochformat 480×800

## Technik

- `js/game.js` — State-Machine (`menu`/`playing`/`paused`/`shop`/`gameover`), Loop, Kollisionen, HUD
- `js/entities.js` — Bullet, Player, Enemy, Boss, Pickup
- `js/waves.js` — Wellen-Direktor (Scheduling, Schwierigkeitskurve)
- `js/upgrades.js` — persistente Meta-Upgrades
- `js/audio.js` — Web-Audio-Synth (SFX + Musik); startet direkt beim Laden, sofern der Browser Autoplay erlaubt — sonst bei der ersten Geste (auch HTML-Buttons)

## Versionierung

Die Versionsnummer steht in `js/version.js` (einzige Quelle der Wahrheit, wird vor allen anderen Skripten geladen) und wird **bei jedem Commit automatisch hochgezählt**: Ein Git-Pre-Commit-Hook erhöht die Patch-Stelle (`0.1.5 → 0.1.6`) und packt die geänderte Datei in denselben Commit.

**Einmalige Einrichtung pro Kopie** (der Hook liegt mit im Repo, muss aber erst aktiviert werden):

`git config core.hooksPath .githooks`

- **Anzeige:** im Hauptmenü dezent unter den Statistiken (`v0.1.6 · Beta`) sowie in der Konsole beim Start.
- **Manuell pflegbar** in `js/version.js`: `GAME_VERSION` — Major/Minor bei Meilensteinen selbst setzen (die Patch-Stelle zählt der Hook hoch); `GAME_PHASE` — `'beta'` solange Betaphase, `''` beim Release (das Suffix entfällt dann in der Anzeige).
- **Hintenrum:** `git commit --no-verify` überspringt den Hook; `git commit --amend` lässt ihn erneut laufen und zählt noch einmal hoch.

## Entwicklung

Komplett lokal:

- STRATA mit Qwen4-35B-A3B-Ultra
- OpenCode
- Orca