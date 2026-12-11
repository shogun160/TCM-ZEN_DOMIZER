# ZENdomizer Fahrzeugliste (Cloudflare Worker)

Eigene Seite, auf der Freunde ohne GitHub-Account die Fahrzeugliste pflegen.
Anmeldung per Discord. Zugang hat, wer auf dem **Crew-Discord** Mitglied ist
und dort die **festgelegte Rolle** hat. Bot-Accounts und Accounts auf der
Sperrliste kommen nicht hinein.

Jede Änderung wird ein Pull Request mit einer signierten Vorschlagsdatei. Die
GitHub Action `.github/workflows/vorschlag.yml` prüft ihn und merged ihn
automatisch. Löschen gibt es auf der Seite nicht – das und die Sperrliste
pflegt der Repo-Besitzer direkt in GitHub.

**Stand:** Login, Sitzung, Zugangsprüfung, Sperrliste, Fahrzeugliste (Suche,
Filter, Sortierung, Ansicht per Link teilbar) sowie Hinzufügen und Bearbeiten
mit automatischem PR sind fertig.

### Ablauf eines Vorschlags

1. Person klickt *Neues Fahrzeug* oder *Bearbeiten*, füllt das Formular aus.
2. Der Worker prüft sofort (gleiche Regeln wie die Action) und meldet Fehler
   direkt am Feld: feste Listen für Kategorie/Land/Ära, keine Dubletten
   (Kategorie + Marke + Modell + Jahr), Marke nicht in anderer Schreibweise.
3. Der Worker legt Branch `vorschlag/<hash>`, die signierte Datei
   `cars/vorschlaege/<hash>.json` und einen PR mit Label `vorschlag` an.
4. Die Action prüft erneut, trägt das Fahrzeug ein und merged – meist nach
   1–2 Minuten. Beim Bearbeiten ändert sie nur die Zeilen der geänderten
   Felder; Schreibweisen bleiben byte-genau erhalten.

Grenzen: 20 Vorschläge pro Person und Tag (KV `FAHRZEUGE`), höchstens 50
gleichzeitig offene Vorschläge, ein offener Vorschlag pro Fahrzeug.

Die Liste liest `cars/vehicles.json` direkt von `main` über die GitHub-API
(ohne Cache): Eine übernommene Änderung ist nach dem Neuladen sofort sichtbar.
Der ZENdomizer selbst lädt von GitHub Pages – dort erscheint sie wegen des
Pages-Caches (`max-age=600`) bis zu etwa 10 Minuten später. Die Länder-/Ära-
Übersetzungen kommen von GitHub Pages (`PAGES_URL`, 5 Minuten Cache).

## Design

„Neon-Garage“: Aufbau als Katalog (große Suche, Kategorie-Kacheln mit den
Spiel-Logos, Fahrzeugkarten, Sortierung nach Marke/Modell/Jahr, weitere Filter
aufklappbar) im Stil des ZENdomizers (schwarz, Neon). Jede Kategorie hat eine
Akzentfarbe im Farbton ihres Spiel-Icons (`src/kategorien.js`).

Beim Anlegen eines neuen Fahrzeugs schlägt das Formular die Ära aus dem
Baujahr vor (vor 2000 klassisch, ab 2000 modern – trifft 756 von 767 Einträgen);
der Vorschlag lässt sich überschreiben.

Statische Dateien liegen in `public/` und werden von Cloudflare direkt
ausgeliefert (`[assets]` in `wrangler.toml`): `stil.css`, Schriften Orbitron
und Rajdhani (SIL Open Font License, Lizenztexte in `public/fonts/`),
Kategorie-Logos (verkleinerte Kopien aus `assets/logos/`) und das Such-Icon.
Dadurch kommt die Seite ohne fremde Quellen und ohne Inline-Styles aus; die
Content-Security-Policy erlaubt nur `'self'`.

Neue Kategorie: Logo nach `public/logos/` (128 px) und Eintrag in
`src/kategorien.js`.

## Einmalige Einrichtung

### 1. Discord-App anlegen

1. https://discord.com/developers/applications → **New Application**, Name
   z. B. „ZENdomizer Fahrzeuge“.
2. Links **OAuth2**:
   - **Client ID** kopieren.
   - **Client Secret** → *Reset Secret* → kopieren (wird nur einmal angezeigt).
   - **Redirects** → *Add Redirect*:
     `https://zendomizer-fahrzeuge.<dein-account>.workers.dev/callback`
     Den genauen Hostnamen zeigt `wrangler deploy` beim ersten Deploy an
     (siehe Schritt 3); die Redirect-URL danach hier eintragen.
3. Einen **Bot** braucht die App nicht. Auf dem Crew-Discord muss nichts
   eingerichtet werden – die Mitgliedschaft wird über das Login der Person
   selbst gelesen (Scope `guilds.members.read`).

### 2. Secrets setzen

Im Ordner `fahrzeuge-worker/`:

```bash
npm install
npx wrangler login
npx wrangler secret put DISCORD_CLIENT_ID       # aus Schritt 1
npx wrangler secret put DISCORD_CLIENT_SECRET   # aus Schritt 1
npx wrangler secret put SESSION_SECRET          # neuer Zufallswert: openssl rand -base64 32
npx wrangler secret put VORSCHLAG_SECRET        # GLEICHER Wert wie das GitHub-Actions-Secret
npx wrangler secret put GITHUB_TOKEN            # Fine-grained PAT, siehe unten
```

**GITHUB_TOKEN:** https://github.com/settings/personal-access-tokens/new
- Repository access: *Only select repositories* → `TCM-ZEN_DOMIZER`
- Permissions: *Contents* Read and write, *Pull requests* Read and write
- Laufzeit max. 1 Jahr – Ablaufdatum im Kalender notieren. Ist das Token
  abgelaufen, schlagen alle Vorschläge mit „später erneut versuchen“ fehl.
- Das Token gehört dem Repo-Besitzer; nur PRs dieses Accounts merged die
  Action automatisch.

**KV-Namespace** `FAHRZEUGE` (Rate-Limit) ist in `wrangler.toml` eingetragen.
Neu anlegen nur bei einem anderen Cloudflare-Account:
`npx wrangler kv namespace create FAHRZEUGE`, ID in `wrangler.toml` ersetzen.

`VORSCHLAG_SECRET` muss exakt dem Repository-Secret in GitHub entsprechen:
Damit signiert der Worker die Vorschläge, und die Action prüft die Signatur.
Bei abweichendem Wert lehnt die Action jeden Vorschlag ab.

`SESSION_SECRET` ist ein eigener Wert. Wird er geändert, sind alle Sitzungen
sofort ungültig (alle müssen sich neu anmelden).

### 3. Deploy

```bash
npx wrangler deploy
```

Die ausgegebene URL in der Discord-App als Redirect eintragen (Schritt 1),
falls noch nicht geschehen.

Danach automatisch: Jeder Push auf `main`, der diesen Ordner ändert, rollt den
Worker nach bestandenen Tests aus (`.github/workflows/deploy.yml`, auch von Hand
unter Actions → „Worker deployen“). Einmalig nötig: Repo-Secret
`CLOUDFLARE_API_TOKEN` (Cloudflare → My Profile → API Tokens → Vorlage „Edit
Cloudflare Workers“), bei mehreren Konten zusätzlich `CLOUDFLARE_ACCOUNT_ID`.
Secrets (`wrangler secret put …`) bleiben davon unberührt.

### 4. Probe

Seite öffnen → *Mit Discord anmelden* → mit einem Account mit Rolle muss
„Angemeldet als …“ erscheinen, ohne Rolle „Kein Zugang“.

## Konfiguration

| Wo | Name | Inhalt |
|---|---|---|
| `wrangler.toml` | `DISCORD_GUILD_ID` | Crew-Discord |
| `wrangler.toml` | `DISCORD_ROLE_ID` | Rolle mit Zugang |
| `wrangler.toml` | `GITHUB_REPO` | Repo mit `cars/vehicles.json` |
| `wrangler.toml` | `PAGES_URL` | GitHub-Pages-Adresse des ZENdomizers (Quelle der Übersetzungen) |
| Secret | `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | Discord-App |
| Secret | `SESSION_SECRET` | signiert das Sitzungs-Cookie |
| Secret | `VORSCHLAG_SECRET` | Signatur der Vorschläge, Kennung der Einreicher |
| Secret | `GITHUB_TOKEN` | legt Vorschlags-PRs an |
| `wrangler.toml` | KV `FAHRZEUGE` | Rate-Limit-Zähler |

## Discord-Meldung (optional)

Vier Meldungen, jede mit eigenem Schalter und eigenem Kanal:

| Meldung | Wann | Schalter (Variable) | Kanal (Secret) |
|---|---|---|---|
| 🔎 Noch nicht in der Garage | Wochenabgleich findet neue Kandidaten (nur neu hinzugekommene, mit Link zur Garage) | `DISCORD_KANDIDATEN` | `DISCORD_WEBHOOK_KANDIDATEN` |
| 🆕 Neues Fahrzeug | ein neues Fahrzeug wurde übernommen | `DISCORD_NEU` | `DISCORD_WEBHOOK_NEU` |
| ✏️ Fahrzeug geändert | eine Änderung wurde übernommen | `DISCORD_GEAENDERT` | `DISCORD_WEBHOOK_GEAENDERT` |
| 🏁 Grand-Race-Rotation | der tägliche Rotationsabgleich ändert die Rotation: neue Season angekündigt, Season gewechselt oder aktualisiert | `DISCORD_ROTATION` | `DISCORD_WEBHOOK_ROTATION` |

Neu und geändert zeigen Marke, Modell, Kategorie, die Felder bzw. Änderungen,
den Discord-Namen des Einreichers und einen Link zum PR. Der Farbstreifen hat
die Akzentfarbe der Kategorie (`src/kategorien.json`, dieselbe Datei wie für
die Seite).

Einrichten, je Meldung:
1. Discord: im gewünschten Kanal Kanal-Einstellungen → Integrationen →
   Webhooks → *Neuer Webhook* → *Webhook-URL kopieren* (braucht die
   Berechtigung „Webhooks verwalten“). Der Kanal ergibt sich aus dem Webhook –
   für denselben Kanal dieselbe URL mehrfach eintragen.
2. GitHub: Repo → Settings → Secrets and variables → Actions → *Secrets* →
   *New repository secret* mit dem Namen aus der Tabelle. Oder im Terminal
   (fragt die URL verdeckt ab):
   `gh secret set DISCORD_WEBHOOK_NEU --repo shogun160/TCM-ZEN_DOMIZER`

Ein- und ausschalten: Settings → Secrets and variables → Actions →
*Variables*, Wert `aus` oder `an` – oder
`gh variable set DISCORD_GEAENDERT --body aus --repo shogun160/TCM-ZEN_DOMIZER`.
Wirkt ab dem nächsten Lauf, ohne Deploy. Nicht gesetzt heißt an.
Der Link in der Kandidaten-Meldung zeigt auf die Garage; eine andere Adresse
lässt sich mit der Variable `GARAGE_URL` setzen.

Ohne Webhook gibt es keine Meldung. Nachrichten erwähnen niemanden
(`allowed_mentions` leer), Markdown aus Namen und Modellen wird entschärft. Ein
Fehler bei Discord blockiert nichts – das Fahrzeug ist dann trotzdem
übernommen, im Action-Log steht eine Warnung. Abgelehnte Vorschläge werden
nicht gemeldet; der Grund steht im geschlossenen PR.

## TunerFest: automatisch eintragen (optional)

Der Wochenabgleich (Donnerstag 17:45, `.github/workflows/tunerfest.yml`) kann
eindeutige neue Fahrzeuge direkt in `cars/vehicles.json` eintragen statt sie
nur als Kandidaten in die Garage zu legen. Schalter: Repo-Variable
`TUNERFEST_AUTO` = `an` (nicht gesetzt oder `aus` = nur Kandidaten).

Automatisch eingetragen wird nur, wenn alles passt:
- kein Drift (dort gilt der Lenktest)
- Baujahr von TunerFest vorhanden, Land bekannt; Ära aus dem Baujahr (vor 2000 classic)
- die Marke gibt es schon in der Garage
- kein ähnliches Fahrzeug in derselben Kategorie – etwa eine Edition desselben
  Modells oder eine andere Schreibweise; andere Zahlen im Namen (M2 / M5) gelten
  als anderes Fahrzeug
- Feldregeln wie bei Vorschlägen aus der Garage

Alles andere bleibt Kandidat in „Noch nicht in der Garage“. Eingetragene
Fahrzeuge stehen im Commit des Abgleichs und lösen die Meldung „🆕 Neues
Fahrzeug … von TunerFest (automatisch)“ aus (Schalter `DISCORD_NEU`).
Namen kommen so, wie TunerFest sie schreibt – Korrekturen wie gewohnt über
die Garage.

## Grand-Race-Rotation: automatisch von TunerFest (optional)

`.github/workflows/grandrace.yml` gleicht täglich um 19:00 Uhr (deutsche Zeit) die Rotation mit
tunerfest.app/grand-race ab und schreibt den Bereich `// BEGIN ROTATION` …
`// END ROTATION` in `zendomizer.html` (nicht von Hand ändern). Schalter:
Repo-Variable `GRANDRACE_AUTO` = `an` (sonst nur Bericht im Log).

- Laufende Season und – sobald TunerFest sie kennt – die nächste mit
  Startzeitpunkt; der ZENdomizer schaltet zur richtigen Minute selbst um
  (`aktiveRotation`).
- Eventdauer kommt mit.
- Kategorien, die der ZENdomizer nicht kennt (z. B. Plane), werden virtuelle
  Slots („🎲 Freie Wahl“).
- Neue Modifikatoren werden in `TWITCH_MODIFIER_KEYS` (zendomizer.html) und
  `MODIFIERS` (twitch-bot/src/draw.js) eingetragen, Icon ⚠️; im Twitch-Chat
  erscheinen sie nach dem nächsten Deploy des Twitch-Bots.
- Schreibweisen werden angeglichen („No collision“ → „No Collision“,
  Backtick → Apostroph); Platzhalter wie „Updatind...“ zählen als kein
  Modifikator.
- TunerFest nicht erreichbar, keine laufende Season oder unvollständige Daten:
  Rotation bleibt, Warnung im Log.

## Störungen der Abgleiche

Können Fahrzeugliste (`tunerfest.yml`) oder Grand-Race-Rotation
(`grandrace.yml`) nicht abgeglichen werden, öffnet der Lauf ein Issue mit Label
`abgleich-gestoert` („⚠️ TunerFest-Abgleich (Fahrzeugliste) gestört“ bzw.
„⚠️ Grand-Race-Abgleich gestört“) mit Grund und Link zum Lauf
(`.github/scripts/stoerung.sh`). Je Abgleich gibt es höchstens ein offenes
Issue; weitere Störungen bis zur Behebung lösen nichts aus. Der nächste
erfolgreiche Lauf schließt es mit „✅ Läuft wieder“.

Als Störung gilt: TunerFest nicht erreichbar oder Datenformat geändert,
unvollständige Daten, ein fehlgeschlagener Lauf (Tests, Push) – und bei der
Rotation zusätzlich: Season laut TunerFest seit über 2 Tagen beendet, ohne
neue.

## Sperrliste

`cars/vorschlaege/sperrliste.txt` im Repo. Jeder Vorschlags-PR nennt eine
**Kennung** (16 Hex-Zeichen) neben dem Discord-Namen. Zum Sperren die Kennung
in die Datei eintragen und committen. Der Worker liest die Datei mit 5 Minuten
Cache: Eine Sperre wirkt spätestens nach 5 Minuten, auch bei bestehender
Sitzung. Die Merge-Action prüft die Liste zusätzlich vor jeder Übernahme.

Die Kennung ist `HMAC-SHA256(VORSCHLAG_SECRET, Discord-ID)`, gekürzt. Sie
verrät die Discord-ID nicht, bleibt für dieselbe Person aber immer gleich.

## Sicherheit im Überblick

- Discord-Token wird nur für die Zugangsprüfung benutzt, nie gespeichert und
  direkt danach bei Discord widerrufen.
- Sitzung: signiertes Cookie (`__Host-`, `HttpOnly`, `Secure`,
  `SameSite=Lax`), 24 Stunden gültig.
- Login-State als Double-Submit-Cookie (wie beim Twitch-Bot).
- POST-Anfragen nur mit eigenem `Origin`.
- Strenge Content-Security-Policy, keine fremden Skripte, nicht einbettbar.

## Tests

```bash
npm test
```
