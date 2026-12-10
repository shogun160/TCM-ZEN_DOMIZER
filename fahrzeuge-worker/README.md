# ZENdomizer Fahrzeugliste (Cloudflare Worker)

Eigene Seite, auf der Freunde ohne GitHub-Account die Fahrzeugliste pflegen.
Anmeldung per Discord. Zugang hat, wer auf dem **Crew-Discord** Mitglied ist
und dort die **festgelegte Rolle** hat. Bot-Accounts und Accounts auf der
Sperrliste kommen nicht hinein.

Jede Änderung wird ein Pull Request mit einer signierten Vorschlagsdatei. Die
GitHub Action `.github/workflows/vorschlag.yml` prüft ihn und merged ihn
automatisch. Löschen gibt es auf der Seite nicht – das und die Sperrliste
pflegt der Repo-Besitzer direkt in GitHub.

**Stand:** Login, Sitzung, Zugangsprüfung, Sperrliste und die Fahrzeugliste
(nur lesen: Suche, Filter, Sortierung, Ansicht per Link teilbar) sind fertig.
Formular und PR-Erzeugung folgen.

Die Liste zeigt genau das, was der ZENdomizer lädt: `cars/vehicles.json` und
die Länder-/Ära-Übersetzungen von GitHub Pages (`PAGES_URL`, 5 Minuten Cache).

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
```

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

### 4. Probe

Seite öffnen → *Mit Discord anmelden* → mit einem Account mit Rolle muss
„Angemeldet als …“ erscheinen, ohne Rolle „Kein Zugang“.

## Konfiguration

| Wo | Name | Inhalt |
|---|---|---|
| `wrangler.toml` | `DISCORD_GUILD_ID` | Crew-Discord |
| `wrangler.toml` | `DISCORD_ROLE_ID` | Rolle mit Zugang |
| `wrangler.toml` | `GITHUB_REPO` | Repo mit `cars/vehicles.json` |
| `wrangler.toml` | `PAGES_URL` | GitHub-Pages-Adresse des ZENdomizers (Quelle der Liste) |
| Secret | `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | Discord-App |
| Secret | `SESSION_SECRET` | signiert das Sitzungs-Cookie |
| Secret | `VORSCHLAG_SECRET` | Signatur der Vorschläge, Kennung der Einreicher |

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
