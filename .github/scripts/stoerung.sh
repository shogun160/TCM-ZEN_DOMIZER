#!/usr/bin/env bash
# Issue bei gestoertem TunerFest-Abgleich - oeffnen oder wieder schliessen.
#
#   stoerung.sh <TUNERFEST|GRANDRACE> gestoert <grund>
#   stoerung.sh <TUNERFEST|GRANDRACE> ok
#
# Je Abgleich hoechstens ein offenes Issue (Label "abgleich-gestoert", fester
# Titel). gestoert: Ist schon eines offen, passiert nichts - sonst wird es mit
# Grund, Zeitpunkt und Link zum Lauf angelegt. ok: Ein offenes wird mit
# "laeuft wieder" geschlossen. GitHub benachrichtigt ueber neue Issues.
#
# Braucht GH_TOKEN (permissions: issues: write) sowie GITHUB_REPOSITORY,
# GITHUB_SERVER_URL und GITHUB_RUN_ID aus der Action-Umgebung.
# Endet immer mit 0: Das Issue ist Benachrichtigung, nicht Teil des Abgleichs.
set -uo pipefail

art="${1:?Art fehlt}"
status="${2:?Status fehlt}"
grund="${3:-}"
case "$art" in
  TUNERFEST) titel="⚠️ TunerFest-Abgleich (Fahrzeugliste) gestört"; workflow="TunerFest-Abgleich" ;;
  GRANDRACE) titel="⚠️ Grand-Race-Abgleich gestört"; workflow="Grand-Race-Rotation" ;;
  *) echo "::warning::stoerung.sh: unbekannte Art $art"; exit 0 ;;
esac
label="abgleich-gestoert"
lauf="${GITHUB_SERVER_URL:-https://github.com}/${GITHUB_REPOSITORY:-}/actions/runs/${GITHUB_RUN_ID:-}"

offen=$(gh issue list --repo "$GITHUB_REPOSITORY" --state open --label "$label" --limit 50 \
          --json number,title --jq ".[] | select(.title == \"$titel\") | .number" 2>/dev/null | head -1) || {
  echo "::warning::stoerung.sh: Issues nicht lesbar."
  exit 0
}

case "$status" in
  gestoert)
    if [ -n "$offen" ]; then
      echo "Störung bereits gemeldet (#$offen) - nichts zu tun."
      exit 0
    fi
    gh label create "$label" --repo "$GITHUB_REPOSITORY" --color D93F0B \
      --description "Automatischer Abgleich mit TunerFest gestört" >/dev/null 2>&1 || true
    zeit=$(TZ=Europe/Berlin date "+%d.%m.%Y %H:%M")
    text=$(printf '%s\n\n%s\n\n%s\n' \
      "Der automatische Abgleich **$workflow** konnte am $zeit Uhr (deutsche Zeit) nicht durchgeführt werden." \
      "**Grund:** ${grund:-unbekannt – siehe Lauf}" \
      "Lauf: $lauf

Bis zur Behebung bleibt der bisherige Stand erhalten. Dieses Issue schließt sich beim nächsten erfolgreichen Lauf von selbst; weitere Störungen bis dahin werden nicht erneut gemeldet.")
    if nummer=$(gh issue create --repo "$GITHUB_REPOSITORY" --title "$titel" --label "$label" --body "$text" 2>&1); then
      echo "Störung gemeldet: $nummer"
    else
      echo "::warning::stoerung.sh: Issue nicht angelegt: $nummer"
    fi
    ;;
  ok)
    if [ -n "$offen" ]; then
      gh issue close "$offen" --repo "$GITHUB_REPOSITORY" \
        --comment "✅ Läuft wieder – erfolgreicher Lauf: $lauf" >/dev/null 2>&1 \
        && echo "Störung #$offen geschlossen." \
        || echo "::warning::stoerung.sh: Issue #$offen nicht geschlossen."
    fi
    ;;
  *) echo "::warning::stoerung.sh: unbekannter Status $status" ;;
esac
exit 0
