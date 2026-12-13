#!/usr/bin/env python3
"""
Stand der Fahrzeugliste in README.md und zendomizer.html aktuell halten.

Das Datum der letzten Aenderung an cars/vehicles.json steht an zwei Stellen:

  README.md         **Carlist:** Season 11 – 11.12.2026
  zendomizer.html   <title>ZENDOMIZER v3 | Vehicle list 12/2026</title>

Die Season kommt aus ROTATION_SEASON in zendomizer.html (pflegt grandrace.py).
Datum: deutsche Zeit.

Zwei Aufrufarten:

  --vor-commit   In Actions, die cars/vehicles.json selbst aendern
                 (vorschlag-merge.sh, tunerfest.yml): Hat sich die Datei
                 gegenueber HEAD geaendert, wird das heutige Datum eingetragen,
                 sonst passiert nichts. Der Stand landet so im selben Commit wie
                 die Aenderung. Noetig, weil Commits mit dem GITHUB_TOKEN keine
                 Push-Workflows ausloesen.

  ohne Schalter  Datum des letzten Commits, der cars/vehicles.json geaendert
                 hat (Workflow stand.yml nach direkten Aenderungen auf main).

Schreibt nur, wenn sich etwas aendert. Fehlt eine der beiden Stellen, bricht
das Skript mit Exit 2 ab, statt still nichts zu tun.

Aufruf:
    python3 .github/scripts/stand.py [--vor-commit] [--datum JJJJ-MM-TT] [--repo <pfad>]
"""

import argparse
import datetime
import os
import pathlib
import re
import subprocess
import sys

VEHICLES = "cars/vehicles.json"
README = "README.md"
HTML = "zendomizer.html"
ZEITZONE = "Europe/Berlin"

README_MUSTER = re.compile(r"^\*\*Carlist:\*\* .*$", re.MULTILINE)
TITEL_MUSTER = re.compile(r"(<title>[^<]*Vehicle list )\d{2}/\d{4}(</title>)")
SEASON_MUSTER = re.compile(r'const ROTATION_SEASON = "([^"]+)";')


class StandFehler(Exception):
    pass


def season_aus_html(html):
    treffer = SEASON_MUSTER.search(html)
    if not treffer:
        raise StandFehler(f"ROTATION_SEASON nicht in {HTML} gefunden.")
    return treffer.group(1)


def _genau_einmal(muster, text, ersatz, wo):
    neu, anzahl = muster.subn(ersatz, text)
    if anzahl != 1:
        raise StandFehler(f"{wo}: Stelle {anzahl}-mal statt genau einmal gefunden ({muster.pattern}).")
    return neu


def stempeln(readme, html, datum):
    """Gibt (readme, html) mit eingetragenem Stand zurueck."""
    season = season_aus_html(html)
    zeile = f"**Carlist:** {season} – {datum:%d.%m.%Y}"
    readme = _genau_einmal(README_MUSTER, readme, lambda _: zeile, README)
    html = _genau_einmal(TITEL_MUSTER, html, lambda m: f"{m.group(1)}{datum:%m/%Y}{m.group(2)}", HTML)
    return readme, html


def _git(repo, *args, env=None):
    return subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True, env=env)


def datum_aus_git(repo):
    env = dict(os.environ, TZ=ZEITZONE)
    erg = _git(repo, "log", "-1", "--format=%cd", "--date=format-local:%Y-%m-%d", "--", VEHICLES, env=env)
    if erg.returncode != 0 or not erg.stdout.strip():
        raise StandFehler(f"Kein Commit fuer {VEHICLES} gefunden: {erg.stderr.strip()}")
    return datetime.date.fromisoformat(erg.stdout.strip())


def vehicles_geaendert(repo):
    """True, wenn cars/vehicles.json (Index oder Arbeitskopie) von HEAD abweicht."""
    erg = _git(repo, "diff", "--quiet", "HEAD", "--", VEHICLES)
    if erg.returncode not in (0, 1):
        raise StandFehler(f"git diff fehlgeschlagen: {erg.stderr.strip()}")
    return erg.returncode == 1


def heute():
    from zoneinfo import ZoneInfo
    return datetime.datetime.now(ZoneInfo(ZEITZONE)).date()


def main(argv=None):
    p = argparse.ArgumentParser(description="Stand der Fahrzeugliste eintragen")
    p.add_argument("--vor-commit", action="store_true",
                   help="nur bei geaenderter vehicles.json, dann mit heutigem Datum")
    p.add_argument("--datum", type=datetime.date.fromisoformat, help="Datum vorgeben (Tests)")
    p.add_argument("--repo", default=".", help="Repo-Wurzel")
    a = p.parse_args(argv)
    repo = pathlib.Path(a.repo)

    try:
        if a.vor_commit and not vehicles_geaendert(repo):
            print(f"Stand: {VEHICLES} unveraendert - nichts zu tun.")
            return 0
        datum = a.datum or (heute() if a.vor_commit else datum_aus_git(repo))

        pfad_readme, pfad_html = repo / README, repo / HTML
        readme_alt = pfad_readme.read_text(encoding="utf-8")
        html_alt = pfad_html.read_text(encoding="utf-8")
        readme_neu, html_neu = stempeln(readme_alt, html_alt, datum)
    except StandFehler as e:
        print(f"::error::Stand: {e}", file=sys.stderr)
        return 2

    if readme_neu == readme_alt and html_neu == html_alt:
        print(f"Stand: bereits {datum:%d.%m.%Y}.")
        return 0
    if readme_neu != readme_alt:
        pfad_readme.write_text(readme_neu, encoding="utf-8")
    if html_neu != html_alt:
        pfad_html.write_text(html_neu, encoding="utf-8")
    print(f"Stand: auf {datum:%d.%m.%Y} gesetzt.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
