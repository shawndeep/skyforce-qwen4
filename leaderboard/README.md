# Globale Bestenliste (Cloudflare Worker)

Serverloses Backend für die globale Top-100-Liste des Spiels:
Cloudflare Worker + KV-Speicher. Free-Tier, keine Spieler-Accounts —
eingereicht wird anonym, nur ein Name ist nötig (optional).

## Dateien

- `worker.js` — der Worker selbst (Routing, Validierung, KV-Zugriff)
- `wrangler.toml` — Deploy-Konfiguration (Name, KV-Bindung)

## Einrichtung (einmalig)

Voraussetzung: [Node.js](https://nodejs.org) und ein kostenloses
[Cloudflare-Konto](https://dash.cloudflare.com). Alle Befehle laufen
in diesem `leaderboard/`-Ordner.

1. **Bei Cloudflare anmelden** (öffnet den Browser):

   ```
   npx wrangler login
   ```

2. **KV-Namespace anlegen:**

   ```
   npx wrangler kv namespace create LEADERBOARD
   ```

   Die Ausgabe sieht etwa so aus: `{ binding = "LEADERBOARD", id = "abc123…" }`.

3. **ID eintragen:** In `wrangler.toml` den Platzhalter
   `HIER_EINE_ID_EINTRAGEN` durch die `id` aus Schritt 2 ersetzen.
   (Ohne das scheitert der Deploy mit einer klaren Fehlermeldung.)

4. **Deployen:**

   ```
   npx wrangler deploy
   ```

   Am Ende wird die Worker-URL ausgegeben, z. B.
   `https://skyforce-leaderboard.DEIN-SUBDOMAIN.workers.dev`.
   Test: Die Seite `…/scores` sollte `{"ok":true,"list":[]}` liefern.

5. **Spiel verbinden:** In `js/config.js` (eine Ebene über diesem
   Ordner) die URL eintragen:

   ```js
   LEADERBOARD_API: 'https://skyforce-leaderboard.DEIN-SUBDOMAIN.workers.dev',
   ```

Fertig. Nach einem Hard-Reload (Strg+F5) zeigt das Spiel am
Game Over „GLOBAL EINREICHEN“, und die Bestenliste bekommt den
Reiter GLOBAL (Top 100).

**Bleibt `LEADERBOARD_API` leer**, bleibt alles lokal: Alle globalen
Elemente bleiben unsichtbar und das Spiel läuft ohne Server weiter.

## Endpunkte

| Methode  | Pfad     | Zweck                                              |
|----------|----------|----------------------------------------------------|
| GET      | `/scores`| Top-100-Liste (auch unter `/` erreichbar)          |
| POST     | `/score` | Einreichen: `{ s, w, j, d, n }` → `{ ok, rank, dup }` |
| OPTIONS  | beliebiger Pfad | CORS-Preflight                            |

Feldbedeutung: `s` Score, `w` Welle, `j` Jet-ID, `d` Datum
(`JJJJ-MM-TT`), `n` Name. Alle Antworten tragen CORS-Header (`*`),
das Spiel kann den Worker also von überall aufrufen.

## Missbrauch-Schutz

- **Validierung:** Score-Cap (0 … 9.999.999), Wellen-Cap (0 … 9999),
  Jet-ID nur per Zeichen-Whitelist (`a-z A-Z 0-9 _ -`, sonst
  „wildkatze“), Name ohne Steuerzeichen, getrimmt, max. 12 Zeichen;
  leerer Name wird zu „Anonym“.
- **Rate-Limit:** max. 5 Einreichungen pro Minute und IP. Die IP
  wird nur als gekürzter SHA-256-Fingerabdruck (erste 8 Bytes, hex)
  gespeichert — nie im Klartext.
- **Duplikate:** Ein zweiter Einreichung mit identischem
  Score/Welle/Jet/Datum ändert nichts und meldet nur den
  bestehenden Platz zurück.
- **Ehrliche Grenze:** Scores sind selbst gemeldet — der Worker
  prüft kein Gameplay. Das Rate-Limit plus Validierung machen
  Missbrauch schwerer, aber nicht unmöglich (dafür bräuchte es
  einen signierten Client oder Server-Replays).

## Daten & Updates

- Die ganze Top-100-Liste liegt unter dem KV-Key `top`
  (JSON-Array, sortiert nach Score absteigend, bei Gleichstand
  älteres Datum vorn).
- Rate-Limit-Zähler liegen unter `rl:<Fingerabdruck>` und laufen
  automatisch ab.
- Worker aktualisieren: `worker.js` ändern und erneut
  `npx wrangler deploy` ausführen.
- Liste einsehen/zurücksetzen: am einfachsten im Cloudflare-Dashboard
  (Workers & Pages → `skyforce-leaderboard` → KV-Bindung `LEADERBOARD`).
