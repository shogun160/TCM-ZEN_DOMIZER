#!/usr/bin/env bash
# Prueft einen Fahrzeugvorschlags-PR, wendet ihn auf das aktuelle main an und
# merged ihn. Aufgerufen von .github/workflows/vorschlag.yml.
#
# Erwartete Umgebung (vom Workflow gesetzt, nie direkt aus ${{ }} in Befehle
# eingesetzt, damit kein PR-Inhalt als Shell-Code laufen kann):
#   GH_TOKEN, GITHUB_REPOSITORY, PR, HEAD_REF, HEAD_SHA, VORSCHLAG_SECRET, RUNNER_TEMP
#   DISCORD_NEU / DISCORD_GEAENDERT, DISCORD_WEBHOOK_NEU / DISCORD_WEBHOOK_GEAENDERT
#   (optional: Schalter und Kanal der Discord-Meldung, siehe discord-melden.sh)
#
# Ablauf:
#   1. PR noch offen? Sonst nichts tun (z. B. zweites "labeled"-Ereignis).
#   2. Torwaechter: PR legt genau eine neue Datei cars/vorschlaege/<hash>.json an.
#   3. Bis zu 5 Versuche: frisches main holen, Vorschlag pruefen und anwenden,
#      Tests, Branch ersetzen, Squash-Merge. Scheitert der Merge, weil ein
#      anderer Vorschlag main inzwischen veraendert hat, beginnt der naechste
#      Versuch auf dem neuen Stand.
#   Abgelehnt -> Kommentar mit Grund, PR schliessen, Branch loeschen.
#   Eigener Fehler (Exit 2, Infrastruktur) -> Job rot, PR bleibt offen.
set -euo pipefail

TMP="$RUNNER_TEMP/vorschlag"
mkdir -p "$TMP"

ablehnen() {
  local grund="$1" apostroph="'"
  # Grund steht in einem Codeblock: Namen und Modelle stammen von Nutzern,
  # so werden weder @-Erwaehnungen noch Links oder Markdown ausgewertet.
  {
    echo "Vorschlag nicht übernommen:"
    echo
    echo '```text'
    printf '%s\n' "${grund//\`/$apostroph}"
    echo '```'
  } > "$TMP/kommentar.md"
  gh pr comment "$PR" --body-file "$TMP/kommentar.md"
  gh pr close "$PR" --delete-branch
  echo "Abgelehnt: $grund"
  exit 0
}

# Meldung nach erfolgreichem Merge - Art NEU oder GEAENDERT, jede mit eigenem
# Schalter und Kanal. Ein Fehler bei Discord ist nur eine Warnung: Das
# Fahrzeug ist zu diesem Zeitpunkt bereits uebernommen.
melde_discord() {
  local art
  # Ignorierte Drift-Kandidaten werden nicht gemeldet.
  art=$(python3 -c 'import json,sys; print({"neu": "NEU", "aendern": "GEAENDERT"}.get(json.load(open(sys.argv[1]))["aktion"], ""))' \
    "$TMP/vorschlag.json" 2>/dev/null) || { echo "::warning::Art der Discord-Meldung nicht bestimmbar."; return 0; }
  [ -n "$art" ] || return 0
  bash .github/scripts/discord-melden.sh "$art" "$TMP/discord.json"
}

# --- 1. noch offen? -----------------------------------------------------------
status=$(gh pr view "$PR" --json state --jq .state)
if [ "$status" != "OPEN" ]; then
  echo "PR #$PR ist $status - nichts zu tun."
  exit 0
fi

# --- 2. Torwaechter -----------------------------------------------------------
hash="${HEAD_REF#vorschlag/}"
if ! [[ "$hash" =~ ^[0-9a-f]{16,64}$ ]]; then
  ablehnen "Branch-Name hat nicht das Format vorschlag/<hash>."
fi
datei="cars/vorschlaege/$hash.json"

dateien=$(gh api "repos/$GITHUB_REPOSITORY/pulls/$PR/files" --paginate \
  --jq '.[] | "\(.status) \(.filename)"')
if [ "$dateien" != "added $datei" ]; then
  ablehnen "Ein Vorschlags-PR darf nur genau eine neue Datei $datei anlegen."
fi

# Vorschlag exakt aus dem geprueften Commit lesen, nicht vom beweglichen Branch.
git fetch --no-tags --quiet origin "$HEAD_SHA"
git show "$HEAD_SHA:$datei" > "$TMP/vorschlag.json"

git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"

# --- 3. pruefen, anwenden, mergen ---------------------------------------------
for versuch in 1 2 3 4 5; do
  echo "::group::Versuch $versuch"
  git fetch --no-tags --quiet origin main
  git checkout --quiet --force -B "$HEAD_REF" origin/main
  rm -f "$TMP/msg.txt" "$TMP/fehler.txt" "$TMP/discord.json"

  set +e
  python3 .github/scripts/vorschlag.py \
    --vorschlag "$TMP/vorschlag.json" \
    --vehicles cars/vehicles.json \
    --sperrliste cars/vorschlaege/sperrliste.txt \
    --tunerfest-map cars/tunerfest-map.json \
    --commit-msg-out "$TMP/msg.txt" \
    --fehler-out "$TMP/fehler.txt" \
    --discord-out "$TMP/discord.json" \
    --pr-url "https://github.com/$GITHUB_REPOSITORY/pull/$PR"
  code=$?
  set -e
  if [ "$code" -eq 1 ]; then
    echo "::endgroup::"
    ablehnen "$(cat "$TMP/fehler.txt")"
  elif [ "$code" -ne 0 ]; then
    echo "::error::vorschlag.py ist mit Exit $code abgebrochen - PR bleibt offen."
    exit 1
  fi

  if ! node tests/run.mjs > "$TMP/tests.log" 2>&1; then
    cat "$TMP/tests.log"
    echo "::endgroup::"
    ablehnen "Nach dem Anwenden schlagen die Datentests fehl:
$(grep -E '❌' "$TMP/tests.log" | head -10)"
  fi

  # Stand der Fahrzeugliste (README, Seitentitel) im selben Commit - nur wenn
  # sich vehicles.json geaendert hat (nicht beim Ignorieren eines Kandidaten).
  python3 .github/scripts/stand.py --vor-commit
  git add cars/vehicles.json cars/tunerfest-map.json README.md zendomizer.html
  git commit --quiet -F "$TMP/msg.txt"
  neu_sha=$(git rev-parse HEAD)

  # Branch durch genau diesen einen Commit ersetzen. Die Vorschlagsdatei landet
  # so nie in main. --force-with-lease schuetzt vor gleichzeitigen Aenderungen.
  aktuell=$(git ls-remote origin "refs/heads/$HEAD_REF" | cut -f1)
  git push --quiet --force-with-lease="refs/heads/$HEAD_REF:$aktuell" origin "HEAD:refs/heads/$HEAD_REF"

  betreff="$(head -n1 "$TMP/msg.txt") (#$PR)"
  rumpf="$(tail -n +3 "$TMP/msg.txt")"
  sleep 3  # GitHub braucht einen Moment, um die Mergebarkeit neu zu berechnen
  if gh pr merge "$PR" --squash --delete-branch --match-head-commit "$neu_sha" \
       --subject "$betreff" --body "$rumpf"; then
    echo "::endgroup::"
    echo "Übernommen: $betreff"
    melde_discord
    exit 0
  fi
  echo "::endgroup::"
  echo "Merge in Versuch $versuch nicht möglich - main hat sich vermutlich geändert, neuer Versuch."
  sleep $(( versuch * 5 + RANDOM % 10 ))
done

echo "::error::Vorschlag nach 5 Versuchen nicht gemerged - PR bleibt offen."
exit 1
