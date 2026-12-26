![Sky Force Logo](assets/logo-500.png)

# Sky Force — Browser Remake

Ein vertikal scrollender Shoot-'em-up (Sky-Force-Klon) in purem Vanilla-JavaScript + HTML5 Canvas. Kein Build, keine Abhängigkeiten — Grafik und Sound werden vollständig prozedural zur Laufzeit generiert. Einzige Ausnahme: das Boss-Nebel-Bild (`assets/boss-nebula.webp`, [NASA Roman-Weltraumteleskop](https://science.nasa.gov/mission/roman-space-telescope/first-images/)).

## Spielen

**`index.html` per Doppelklick im Browser öffnen** — fertig. 

Oder direkt online spielen: [**START**](https://shawndeep.github.io/skyforce-qwen4/)

Getestet in aktuellen Versionen von Chrome, Edge und Firefox.

## Galerie + Audio Test

Vier eigenständige Anschauungs-Seiten (online verlinkt oder lokal per Doppelklick öffnen):

- [**Jet-Varianten**](https://shawndeep.github.io/skyforce-qwen4/jet-varianten.html) —  alle Jets animiert im Original-Look des Spiels, jeweils mit Beschreibung
- [**Gegner & Boss**](https://shawndeep.github.io/skyforce-qwen4/gegner-galerie.html) — alle Gegnertypen plus Boss, jeweils mit Beschreibung
- [**Items & Power-Ups**](https://shawndeep.github.io/skyforce-qwen4/items-galerie.html) — alle Pickups (Münze, Waffen-Upgrade, Extra-Leben, Bombe, Wingman-Jet, Laserstrahl, Schutzschild) und die 6 Meta-Shop-Upgrades, animiert mit Drop-Raten und Effekten
- [**Audio-Test**](https://shawndeep.github.io/skyforce-qwen4/audio-test.html) — alle Kommando-Funk-Ansagen und Musik-Tracks des Spiels — mit den echten Spieldaten aus js/audio.js (Texte, Stimm-Parameter, Radiomotive und Musik-Loops)

## Steuerung


| Eingabe                                                                   | Aktion                                                                                                                                                                  |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ↑ / ↓ in allen Menüs (Hauptmenü, Pause, Game-Over, Upgrades, Bestenliste) | Auswahl verschieben (mit Umbruch) — beim Öffnen ist die erste Position markiert (im Shop: die erste Zeile „Feuerkraft"; nach einem Kauf bleibt dieselbe Zeile markiert) |
| Enter / Leertaste                                                         | Markierten Eintrag auslösen — ohne Markierung: Standardaktion (Spiel starten / Weiterspielen / Shop schließen)                                                          |
| ← / → im Hauptmenü                                                        | Jet wechseln (mit Sound) — nur wenn die Jet-Wahl der markierte Menü-Punkt ist (per ↑/↓ anwählbar, 4. Punkt); Enter/Leertaste dort löst bewusst nichts aus               |
| Pfeiltasten / WASD / Maus / Touch                                         | Schiff bewegen — im 2-Spieler-Modus: Pfeile = Spieler 2, WASD = Spieler 1 (Maus/Touch nur Spieler 1; in 1P bewegen alle drei weiter Spieler 1)                       |
| —                                                                         | Feuer ist automatisch                                                                                                                                                  |
| Leertaste / Enter                                                          | Smart-Bombe — im 2-Spieler-Modus: Leertaste = Spieler 1, Enter oder Numpad-Enter = Spieler 2                                                                        |
| E / F bzw. rechte Shift / rechte Strg                                      | Laser bzw. Schutzschild starten — Spieler 1: E (Laser) / F (Schild), Spieler 2: rechte Shift (Laser) / rechte Strg (Schild); jeder Druck verbraucht EINEN Slot und wirkt immer vollwertig 5 s; kommt ein Pickup bei vollen Slots (3/3), aktiviert er direkt statt einen Slot zu füllen                                          |
| Doppeltipp auf den Screen (Touch)                                          | Smart-Bombe — zwei kurze Tipps direkt hintereinander irgendwo auf den Screen; Schutzschwellen gegen Versehen: max. 300 ms Halten und 20 px Bewegung pro Tipp, max. 350 ms Abstand und 80 px Distanz zwischen den Tipps                                |
| Seiten-HUD antippen (Touch)                                                | Bombe / Laser / Schutzschild starten — kurzer Tipp auf einen runden Knopf unten am Bildschirmrand; der Knopf über der Bombe öffnet das Pause-Menü; Schutzschwellen gegen Versehen: max. 400 ms Halten und 24 px Bewegung — ein Drag über die Knöpfe feuert nicht                                      |
| Shift                                                                      | Fokus-Modus (langsamer, präzise) — linkes Shift = Spieler 1 (1P und 2P); Spieler 2 hat im 2-Spieler-Modus nur noch Gamepad-LT (rechtes Shift ist jetzt Spieler-2-Laser)                                                                                                |
| P / Esc                                                                   | Pause (Taste oder der runde Knopf über der Bombe im Seiten-HUD; im Upgrade-Shop: schließen)                                                                                                                                      |
| M                                                                         | Ton an/aus                                                                                                                                                              |
| Gamepad (Standard-Mapping)                                                | Links-Stick / D-Pad: Schiff bewegen — A: bestätigen, B: Bombe im Spiel / zurück in Menüs, Y: Laser im Spiel, X: Schild im Spiel (Pad 1 → Spieler 1, Pad 2 → Spieler 2), Start: Pause, Select: Ton, LT: Fokus-Modus; dezenter Rumble bei Treffer und Bombe, kurzer Hinweis unten bei Verbindung |
| „2 SPIELER"-Button (Hauptmenü)                                            | 2-Spieler-Modus an/aus: Coop am geteilten Bildschirm — gemeinsamer Leben-Pool (3 fürs Team), kein Friendly Fire, eigene Waffe und Bomben pro Pilot; Gamepad 1 → Spieler 1, Gamepad 2 → Spieler 2 (Tastatur läuft parallel) |


## Aktuelle Features

- **6 Gegnertypen** (u. a. Kamikaze mit Homing, Schützen, Heavy) plus **Boss alle 5 Wellen** mit Multiple-Phasen-KI
- **Boss-Nebel-Himmel:** Sobald die Boss-Warnung ertönt, dunkelt der Nachthimmel zuerst vollständig ins Schwarze („Dip to Black"), danach gleitet ein roter Emissionsnebel (Foto der NASA Roman-Raumteleskop-Aufnahme, gemeinfrei) in ~3 s langsam daraus hervor — nach dem Bosssieg versinkt er wieder im Schwarzen und der Nachthimmel kommt zurück; der Nebel driftet langsam mit, die Sterne parallaxen darüber weiter
- **Atmosphärischer Hintergrund:** Eine Staub-Sternschicht (~150 winzige vorgerenderte Sterne) parallaxt unter den echten Sternen; die Sterne funkeln mit individueller Amplitude (manche fast ruhig, manche deutlich pulsierend); gelegentliche Sternschnuppen mit Farbverlauf-Schweif ziehen über den Himmel — auch durch den schwarzen Boss-Moment; beim Erscheinen und beim Besiegen des Bosses spannen sich die Sterne für ~2 s zu kurzen Linien („Star-Warp") und schnappen danach zurück; eine dezente Vignette dunkelt die Bildränder ab — bei nur noch 1 Leben pulsiert zusätzlich ein roter Schein (~0,8 Hz) aus den Ecken, im schwarzen Boss-Moment gedämpft; alle ~3–5 Wellen zieht zudem ein gedämpfter Planet (prozedural: Bänder, Turbulenzstreifen, Kugelschattung, Atmo-Rand, ~1/3 der Fälle mit Ring) langsam in Scrollrichtung abwärts durchs Bild — wie Sterne und Nebel, als fernster Körper ganz hinten gezeichnet, erlischt er im Dip-to-Black mit dem Nachthimmel; zusätzlich zieht nur alle ~8–14 Wellen (eigener Zähler) ein sehr seltener Enterprise-Durchzug über den Himmel — vier prozedural gezeichnete Varianten im Wechsel (TOS NCC-1701, Galaxy-D, Sovereign-E, SNW Constitution II; Bussards mal rot, mal blau), mit pulsierenden Warp-Spuren und beleuchteten Fensterreihen; klein und blass gehalten (~18 s Querung), damit sie wie ein ferner Besuch wirkt — ebenfalls gedämpft und hinter Nebel, Grid und Sternen gezeichnet
- **Dimensionen:** Nach jedem Bosssieg zieht der Himmel in eine neue Stimmung — 6 prozedurale Presets, die zyklisch laufen: *Nachthimmel* (Basis), *Aschesfeld* (aufsteigende Glut-Funkchen), *Smaragd* (driftendes Plankton), *Violetter Riss* (diagonale Nebel-Schlieren), *Gold-Aurora* (ruhige Lichtbänder) und *Indigo-Tiefe* (dunkle Void-Wolken); jedes Preset färbt Farbverlauf, Nebel-Blobs und Grid neu — der ~3-s-Crossfade versteckt sich im Dip-to-Black des Boss-Übergangs und wirkt wie eine echte Reise, ein Run-Neustart bringt den Nachthimmel zurück; dazu gehören gelegentliche Kometen mit langem Gradient-Schweif und atmende Nebel-Blobs (±10 % Deckkraft)
- **Power-ups:** Münzen, Waffen-Level (1–6), Extra-Leben, Bomben, Magnet — plus der seltene **Wingman-Jet** (3 % Drop-Chance pro Gegner): ein zufälliger Freundes-Jet schließt sich für 30 Sekunden der Formation an und feuert mit fester Stärke mit — ein aktiver Schild macht seine Unverwundbarkeit sichtbar; der seltene **Laserstrahl** (3 %): füllt einen Slot (max. 3) und zündet für 5 Sekunden eine dicke Lasersäule, die jeden Gegner in ihrer Bahn sofort zerstört und dem Boss auch bei aktivem Schild HP abzieht; und das türkise **Schutzschild** (3 %): dito ein Slot — 5 Sekunden Unverwundbarkeit, feindliche Kugeln prallen radial an der Schutzblase ab, rammende Gegner entladen sich an der Blasenwand. Die Schutzblase passt sich der Geometrie des jeweiligen Jets an (der Rumpf wird eingeschlossen, die Abgas-Flammen dürfen herausragen) — dieselbe Blase schützt auch zu Run-Beginn und nach jedem Respawn
- **Meta-Shop** mit 6 permanenten Upgrades (Feuerkraft, Schnellfeuer, Streufeuer, Panzerung, Magnet, Bomben)
- **Prozedurale Grafik** (Canvas-Pfadzeichnung) und **Web-Audio-Synth** mit stimmungsbasierter Musik: **Intro** im Hauptmenü, **Nachtfunk** in Pause + Shop, **5 wählbare Tracks** über den Musik-Button (3 Gameplay + Nachtfunk + Intro)
- **Kommando-Ansagen** mit Motiven und Ansagen bei **Boss-Warnung**, **Leben-Verlust**, **Game Over**, **neuem Rekord**, **Waffenlevel** und **Wingman-Deployment** 
  - **Stimme:** deutsche Browser-Stimme (Web-Speech-API, `de-DE` bevorzugt)
  - **Funk:** komplett synthetisiert (keine Samples), handfunk-typisch: PTT-Klick, Squelch-Tails, hoehrbares Kanalrauschen, enge nasale Blips mit Pitch-Wackeln
- **5 wählbare Jets** mit animierter Vorschau im Hauptmenü: *Wildkatze* (Standard), *Falke*, *Nachtschatten*, *Medi*, *Donnerschlag*) — reine Optik, die Spielmechanik ist bei allen identisch
- **Persistierter Fortschritt:** Coins, Highscore, Upgrade-Stufen, Toneinstellung, gewählte Musik, Ansagen-Modus und Jet überleben Sitzungen (`localStorage`)
- **„Was ist neu?“-Popup beim Start:** Hat sich seit der letzten Sitzung die Version geändert, zeigt das Spiel beim Laden ein Fenster mit allen Änderungen (Commit-Meldungen, gruppiert nach Version, scrollbar) — die Historie liegt auto-generiert in `js/changelog.js` (post-commit-Hook); gemerkt wird der gelesene Stand in `save.lastVersion`, geschlossen wird mit Enter/Leer, Esc, Button oder Hintergrund-Klick
- **Lokale Bestenliste** (Top 10) — beim Game-Over darf ein Name (max. 12 Zeichen) eingetragen werden; der Bestenliste-Screen zeigt Rang, Score, Welle, Jet und Datum und lässt sich (inkl. Highscore) mit Sicherheitsabfrage löschen; alles komplett lokal im `localStorage`, kein Server
- Auto-Pause bei Fensterwechsel, DPR-Skalierung, Hochformat 480×800

## Technik

- `js/game.js` — State-Machine (`menu`/`playing`/`paused`/`shop`/`gameover`/`records`), Loop, Kollisionen, HUD
- `js/records.js` — lokale Bestenliste (Top 10): Einträge normalisieren, einreihen und sortieren
- `js/entities.js` — Bullet, Player, Enemy, Boss, Pickup
- `js/waves.js` — Wellen-Direktor (Scheduling, Schwierigkeitskurve)
- `js/upgrades.js` — persistente Meta-Upgrades
- `js/audio.js` — Web-Audio-Synth (SFX + Musik); startet direkt beim Laden, sofern der Browser Autoplay erlaubt
- `assets/boss-nebula.webp` — einziger Bild-Asset des Spiels: NASA-Bild (Roman-Weltraumteleskop, gemeinfrei); erscheint als Boss-Himmel mit weichem Cross-Fade und gespiegelter Kachel-Drift; lädt das Bild nicht, bleibt der prozedurale Himmel

## Versionierung

Die Versionsnummer steht in `js/version.js` (einzige Quelle der Wahrheit, wird vor allen anderen Skripten geladen) und wird **bei jedem Commit automatisch hochgezählt**: Ein Git-Pre-Commit-Hook erhöht die Patch-Stelle (`0.1.5 → 0.1.6`) und packt die geänderte Datei in denselben Commit.

Derselbe Hook betreibt auch das **Cache-Busting**: Alle lokalen `js/`-, `css/`- und `assets/`-Verweise in den HTML-Seiten bekommen automatisch `?v=<Neue Version>` angehängt (vorhandene `?v=…` werden ersetzt). Dadurch hat jede Version neue URLs — der Browser-Cache von GitHub Pages (`max-age=600`) kann nach einem Deploy nie wieder alte Skripte ausliefern; ein manuelles Hard-Refresh entfällt.

Die Änderungshistorie liegt auto-generiert in `js/changelog.js`: Ein Git-Post-Commit-Hook (`.githooks/gen-changelog.mjs`) baut sie aus der Git-Historie (Commit-Meldung pro Version, neueste zuerst) und amended sie per `--no-verify` in denselben Commit hinein. Beim Start vergleicht das Spiel `save.lastVersion` mit der aktuellen Version und zeigt ein Popup mit allen neueren Einträgen.

## Entwicklung

lokal mit:

- STRATA (Qwen4-35B-A3B-Ultra)
- Orca, Pi, OpenCode