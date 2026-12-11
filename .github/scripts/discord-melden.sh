#!/usr/bin/env bash
# Discord-Meldung senden - mit eigenem Schalter und eigenem Kanal je Art.
#
#   discord-melden.sh <KANDIDATEN|NEU|GEAENDERT|ROTATION> <nachricht.json>
#
# Art        Schalter (Repo-Variable)  Kanal (Repo-Secret mit Webhook-URL)
# KANDIDATEN DISCORD_KANDIDATEN        DISCORD_WEBHOOK_KANDIDATEN
# NEU        DISCORD_NEU               DISCORD_WEBHOOK_NEU
# GEAENDERT  DISCORD_GEAENDERT         DISCORD_WEBHOOK_GEAENDERT
# ROTATION   DISCORD_ROTATION          DISCORD_WEBHOOK_ROTATION
#
# Schalter: "aus" (auch off/false/0/nein) schaltet ab, alles andere und
# "nicht gesetzt" heisst an. Ohne Webhook keine Meldung. Der Kanal ergibt sich
# aus dem Webhook - fuer denselben Kanal dieselbe URL zweimal eintragen.
#
# Endet immer mit 0: Eine Meldung ist Komfort und darf weder einen Merge noch
# den Wochenabgleich scheitern lassen. Fehler stehen als Warnung im Log.
set -uo pipefail

art="${1:?Art fehlt}"
datei="${2:?Nachricht fehlt}"
case "$art" in KANDIDATEN|NEU|GEAENDERT|ROTATION) ;; *) echo "::warning::Unbekannte Meldungsart $art."; exit 0 ;; esac

schalter_name="DISCORD_$art"
url_name="DISCORD_WEBHOOK_$art"
schalter="${!schalter_name:-an}"
url="${!url_name:-}"

case "$(printf '%s' "$schalter" | tr '[:upper:]' '[:lower:]')" in
  aus|off|false|0|nein|no)
    echo "Discord-Meldung $art abgeschaltet ($schalter_name=$schalter)."
    exit 0 ;;
esac
if [ -z "$url" ]; then
  echo "Discord-Meldung $art: kein Webhook ($url_name) - uebersprungen."
  exit 0
fi
if [ ! -s "$datei" ]; then
  echo "::warning::Discord-Meldung $art: keine Nachricht erzeugt."
  exit 0
fi
if curl -sS -f --max-time 15 -X POST -H "Content-Type: application/json" \
     --data-binary "@$datei" "$url" > /dev/null; then
  echo "Discord-Meldung $art gesendet."
else
  echo "::warning::Discord-Meldung $art fehlgeschlagen."
fi
exit 0
