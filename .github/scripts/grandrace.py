#!/usr/bin/env python3
"""
Grand-Race-Rotation automatisch mit TunerFest abgleichen
(Workflow .github/workflows/grandrace.yml, taeglich).

TunerFest (tunerfest.app/grand-race) pflegt die Rotation je Season in seiner
oeffentlichen Sanity-Datenbank: Startzeitpunkt der Rotation, Eventdauer und alle
Events mit Ort, drei Kategorien und Modifikator. Dieses Skript schreibt daraus
den markierten Bereich in zendomizer.html:

  ROTATION_SEASON / ROTATION_START / EVENT_DURATION / ROTATION   laufende Season
  NEXT_ROTATION                                                   naechste, sobald bekannt

Der ZENdomizer waehlt zur Laufzeit (aktiveRotation): Ab NEXT_ROTATION.ab gilt die
naechste Season - eine offene Seite schaltet also zur richtigen Minute um.

Alles laeuft ohne Zutun:
  - Kategorien: TunerFest-Wert -> Kuerzel des ZENdomizers; unbekannte unter
    ihrem TunerFest-Namen (z.B. "Plane") - der ZENdomizer macht daraus einen
    virtuellen Slot (istVirtuelleKategorie).
  - Modifikatoren: Schreibweise wie bekannt ("No collision" -> "No Collision");
    neue werden in TWITCH_MODIFIER_KEYS (zendomizer.html) und MODIFIERS
    (twitch-bot/src/draw.js) eingetragen. Platzhalter ("Updatind...", "None")
    zaehlen als kein Modifikator.
  - Orte: Backtick/typografischer Apostroph -> "'".
  - Eventdauer kommt mit.
  - Unbrauchbare Daten (TunerFest nicht erreichbar, keine laufende Season,
    unvollstaendige Events): Rotation bleibt, Warnung im Log, Exit 0.

Aufruf:
    python3 .github/scripts/grandrace.py [--quelle <seasons.json>] [--schreiben]
        [--commit-msg-out <pfad>] [--meldung-out <pfad>] [--jetzt <unix>]
Ohne --schreiben nur Bericht (Schalter GRANDRACE_AUTO aus).
"""

import argparse
import datetime
import json
import pathlib
import re
import sys
import unicodedata
import urllib.parse
import urllib.request

HIER_REPO = pathlib.Path(__file__).resolve().parent.parent.parent
SANITY = "https://2kgev7fd.apicdn.sanity.io/v2026-05-15/data/query/production"
ABFRAGE = """*[_type == "grandRacesSeason"]{
  title, rotationStart, eventDuration, startDate, endDate,
  "events": events[]{
    "ort": location->title,
    "kategorien": [category1->{value, title}, category2->{value, title}, category3->{value, title}],
    "modifikator": modifier->title
  }
}"""

BEGINN = "// BEGIN ROTATION"
ENDE = "// END ROTATION"

KUERZEL = {
    "street_tier_1": "ST1", "street_tier_2": "ST2", "hypercar": "Hyper", "racing": "Racing",
    "alpha_gp": "AGP", "motocross": "Motocross", "rally": "Rally", "rally_raid": "RR",
    "monster": "Monster", "drift": "Drift", "jet": "Jet",
}
MIN_EVENTS = 10
VERALTET_NACH = 2 * 86400  # so lange nach dem Season-Ende ohne neue Season gilt als Stoerung


class Unbrauchbar(Exception):
    pass


# --- Laden und Auswaehlen ---------------------------------------------------------


def lade_seasons(quelle=None):
    if quelle:
        daten = json.loads(pathlib.Path(quelle).read_text(encoding="utf-8"))
    else:
        url = SANITY + "?" + urllib.parse.urlencode({"query": ABFRAGE, "perspective": "published"})
        anfrage = urllib.request.Request(url, headers={"User-Agent": "ZENdomizer-Abgleich"})
        try:
            with urllib.request.urlopen(anfrage, timeout=60) as antwort:
                daten = json.load(antwort)
        except Exception as fehler:  # noqa: BLE001
            raise Unbrauchbar(f"TunerFest nicht abfragbar: {fehler}")
    seasons = daten.get("result") if isinstance(daten, dict) else None
    if not isinstance(seasons, list):
        raise Unbrauchbar("Antwort hat kein 'result'-Array - Datenformat geaendert?")
    return seasons


def unix(iso):
    return int(datetime.datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp())


def waehle(seasons, jetzt):
    """(laufende, naechste) Season nach startDate. Laufend = juengste, die schon
    begonnen hat; naechste = frueheste, die noch beginnt (oder None)."""
    mit_start = []
    for s in seasons:
        try:
            mit_start.append((unix(s["startDate"]), s))
        except (KeyError, TypeError, ValueError):
            continue
    mit_start.sort(key=lambda x: x[0])
    begonnen = [s for ab, s in mit_start if ab <= jetzt]
    kommend = [(ab, s) for ab, s in mit_start if ab > jetzt]
    if not begonnen:
        raise Unbrauchbar("keine laufende Season bei TunerFest")
    return begonnen[-1], (kommend[0] if kommend else None)


# --- Normalisieren ----------------------------------------------------------------


def ort_text(ort):
    t = unicodedata.normalize("NFC", str(ort or "")).strip()
    return t.replace("`", "'").replace("’", "'").replace("‘", "'").replace("´", "'")


def kategorie_kuerzel(k):
    if not isinstance(k, dict) or not (k.get("value") or k.get("title")):
        return None
    return KUERZEL.get(k.get("value")) or str(k.get("title") or k.get("value")).strip()


def ist_platzhalter(mod):
    t = str(mod or "").strip()
    return not t or t.lower() in {"none", "null", "-"} or t.endswith("...") or t.endswith("…")


def modifikator_text(mod, bekannt):
    """Bekannte Schreibweise (ohne Gross/klein) oder TunerFest-Text; None bei Platzhalter."""
    if ist_platzhalter(mod):
        return None
    t = re.sub(r"\s+", " ", unicodedata.normalize("NFC", str(mod))).strip()
    for b in bekannt:
        if b.lower() == t.lower():
            return b
    return t


def rotation_aus(season, bekannte_modifikatoren):
    """Season -> {name, start, dauer, events: [[ort, "A > B > C", mod?], ...]}"""
    events = season.get("events") or []
    if len(events) < MIN_EVENTS:
        raise Unbrauchbar(f"{season.get('title')}: nur {len(events)} Events")
    start, dauer = season.get("rotationStart"), season.get("eventDuration")
    if not isinstance(start, int) or not isinstance(dauer, int) or dauer <= 0:
        raise Unbrauchbar(f"{season.get('title')}: rotationStart/eventDuration fehlen")
    zeilen = []
    for i, e in enumerate(events):
        ort = ort_text((e or {}).get("ort"))
        kat = [kategorie_kuerzel(k) for k in ((e or {}).get("kategorien") or [])]
        if not ort or len(kat) != 3 or not all(kat):
            raise Unbrauchbar(f"{season.get('title')}: Event {i + 1} unvollstaendig")
        mod = modifikator_text(e.get("modifikator"), bekannte_modifikatoren)
        zeilen.append([ort, " > ".join(kat)] + ([mod] if mod else []))
    return {"name": str(season.get("title") or "").strip(), "start": start, "dauer": dauer * 60, "events": zeilen}


# --- zendomizer.html ----------------------------------------------------------------


def js_text(wert, quote):
    return quote + str(wert).replace("\\", "\\\\").replace(quote, "\\" + quote) + quote


def js_events(events, einzug):
    zeilen = []
    for e in events:
        teile = [js_text(e[0], "'"), js_text(e[1], '"')] + ([js_text(e[2], '"')] if len(e) > 2 else [])
        zeilen.append(f"{einzug}[ {', '.join(teile)} ],")
    return "\n".join(zeilen)


def baue_block(aktiv, naechste, stand):
    z = [
        f"{BEGINN} - automatisch aus tunerfest.app/grand-race (.github/scripts/grandrace.py),",
        "    // nicht von Hand aendern. Stand: " + stand,
        f"    const ROTATION_SEASON = {js_text(aktiv['name'], chr(34))};",
        f"    const ROTATION_START = {aktiv['start']};",
        f"    const EVENT_DURATION = {aktiv['dauer']};",
        "    const ROTATION = [",
        js_events(aktiv["events"], "        "),
        "    ];",
    ]
    if naechste:
        n, ab = naechste
        z += [
            "    // Naechste Season: gilt ab NEXT_ROTATION.ab (siehe aktiveRotation)",
            "    const NEXT_ROTATION = {",
            f"      season: {js_text(n['name'], chr(34))},",
            f"      ab: {ab},",
            f"      start: {n['start']},",
            f"      eventDuration: {n['dauer']},",
            "      events: [",
            js_events(n["events"], "        "),
            "      ],",
            "    };",
        ]
    else:
        z.append("    const NEXT_ROTATION = null; // naechste Season, sobald TunerFest sie kennt")
    z.append(f"    {ENDE}")
    return "\n".join(z)


def block_spanne(html):
    a = html.index(BEGINN)
    e = html.index(ENDE, a) + len(ENDE)
    return a, e


def inhalt_ohne_stand(block):
    return "\n".join(z for z in block.splitlines() if "Stand:" not in z)


def bekannte_modifikatoren(html):
    a = html.index("const TWITCH_MODIFIER_KEYS = {")
    e = html.index("};", a)
    return dict(re.findall(r'"([^"]+)":\s*"([^"]+)"', html[a:e]))


def schluessel_fuer(text, vergeben):
    basis = re.sub(r"[^a-z0-9]+", "_", unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()).strip("_") or "modifier"
    k, n = basis, 2
    while k in vergeben:
        k, n = f"{basis}_{n}", n + 1
    return k


def modifikatoren_eintragen(html, draw, neue):
    """Neue Modifikatoren in TWITCH_MODIFIER_KEYS und MODIFIERS (Icon ⚠️)."""
    keys = bekannte_modifikatoren(html)
    vergeben = set(keys.values())
    for text in neue:
        k = schluessel_fuer(text, vergeben)
        vergeben.add(k)
        a = html.index("const TWITCH_MODIFIER_KEYS = {")
        e = html.index("    };", a)
        html = html[:e] + f'      {js_text(text, chr(34))}: "{k}",\n' + html[e:]
        a = draw.index("const MODIFIERS = new Map([")
        e = draw.index("]);", a)
        draw = draw[:e] + f'  ["{k}", {{ label: {js_text(text, chr(34))}, icon: "⚠️" }}],\n' + draw[e:]
    return html, draw


# --- Stoerung -----------------------------------------------------------------------


def veraltet(seasons, jetzt):
    """Grund, wenn die laufende Season laut TunerFest seit mehr als 2 Tagen
    beendet ist und es keine neue gibt - sonst None. Faengt den Fall "TunerFest
    pflegt nicht mehr", den kein Fehler meldet."""
    try:
        laufend, _ = waehle(seasons, jetzt)
        ende = unix(laufend["endDate"])
    except (Unbrauchbar, KeyError, TypeError, ValueError, AttributeError):
        return None
    if ende + VERALTET_NACH < jetzt:
        datum = datetime.datetime.fromtimestamp(ende, datetime.timezone.utc).strftime("%d.%m.%Y")
        return f"{laufend.get('title')} ist laut TunerFest seit {datum} beendet, eine neue Season fehlt noch."
    return None


def schreibe_stoerung(pfad, grund):
    if pfad:
        pathlib.Path(pfad).write_text(grund + "\n", encoding="utf-8")


# --- Discord-Meldung ---------------------------------------------------------------


def season_im_block(html, name):
    """Season-Name aus dem bestehenden Bereich: ROTATION_SEASON bzw. NEXT_ROTATION.season."""
    try:
        a, e = block_spanne(html)
    except ValueError:
        return None
    block = html[a:e]
    muster = r'const ROTATION_SEASON = "([^"]*)"' if name == "aktiv" else r'NEXT_ROTATION = \{\s*season: "([^"]*)"'
    m = re.search(muster, block)
    return m.group(1) if m else None


def kategorien_von(events):
    return {k for e in events for k in e[1].split(" > ")}


def rotation_meldung(alt_html, aktiv, naechste, neue_mods):
    """Webhook-Nachricht (Art ROTATION) fuer eine geaenderte Rotation."""
    alt_aktiv, alt_naechste = season_im_block(alt_html, "aktiv"), season_im_block(alt_html, "naechste")
    felder = []
    if naechste and naechste[0]["name"] != alt_naechste:
        n, ab = naechste
        zeit = datetime.datetime.fromtimestamp(ab, datetime.timezone.utc)
        titel = f"🏁 Neue Grand-Race-Season: {n['name']}"
        beschreibung = (f"Ab **{zeit.strftime('%d.%m.%Y, %H:%M')} UTC** – {len(n['events'])} Events à "
                        f"{n['dauer'] // 60} Minuten. Der ZENdomizer schaltet selbst um.")
        neue_kat = kategorien_von(n["events"]) - kategorien_von(aktiv["events"])
    elif aktiv["name"] != alt_aktiv:
        titel = f"🏁 Grand-Race-Rotation: {aktiv['name']} läuft"
        beschreibung = f"{len(aktiv['events'])} Events à {aktiv['dauer'] // 60} Minuten."
        neue_kat = set()
    else:
        titel = "🏁 Grand-Race-Rotation aktualisiert"
        beschreibung = (f"{aktiv['name']}: {len(aktiv['events'])} Events à {aktiv['dauer'] // 60} Minuten – "
                        "Orte, Kategorien oder Modifikatoren haben sich geändert.")
        neue_kat = set()
    unbekannt = sorted(k for k in neue_kat if k not in KUERZEL.values())
    if neue_kat:
        felder.append({"name": "Neue Kategorien", "value": ", ".join(sorted(neue_kat))[:1024], "inline": False})
    if unbekannt:
        felder.append({"name": "Hinweis", "value": f"{', '.join(unbekannt)}: im ZENdomizer „Freie Wahl“", "inline": False})
    if neue_mods:
        felder.append({"name": "Neue Modifikatoren", "value": ", ".join(neue_mods)[:1024], "inline": False})
    embed = {"title": titel, "description": beschreibung[:4096], "color": 0x39FF14, "fields": felder,
             "url": "https://tunerfest.app/grand-race"}
    return {"username": "ZENdomizer Fahrzeugliste", "allowed_mentions": {"parse": []}, "embeds": [embed]}


# --- Ablauf -------------------------------------------------------------------------


def abgleich(seasons, html, draw, jetzt, meldung=None):
    """Gibt (html, draw, bericht) zurueck; meldung (dict) bekommt bei geaenderter
    Rotation die Discord-Nachricht unter "nachricht". Wirft Unbrauchbar, wenn die laufende
    Season nicht taugt - dann bleibt alles, wie es ist."""
    bekannt = list(bekannte_modifikatoren(html))
    laufend, kommend = waehle(seasons, jetzt)
    aktiv = rotation_aus(laufend, bekannt)
    naechste = None
    bericht = []
    if kommend:
        ab, s = kommend
        try:
            naechste = (rotation_aus(s, bekannt), ab)
        except Unbrauchbar as fehler:
            bericht.append(f"Warnung: naechste Season uebergangen - {fehler}")

    alle_mods = {e[2] for r in [aktiv] + ([naechste[0]] if naechste else []) for e in r["events"] if len(e) > 2}
    neue_mods = sorted(m for m in alle_mods if m not in bekannt)
    if neue_mods:
        html, draw = modifikatoren_eintragen(html, draw, neue_mods)
        bericht.append("Neue Modifikatoren: " + ", ".join(neue_mods))

    a, e = block_spanne(html)
    alt = html[a:e]
    stand = datetime.datetime.fromtimestamp(jetzt, datetime.timezone.utc).strftime("%Y-%m-%d")
    neu = baue_block(aktiv, naechste, stand)
    if inhalt_ohne_stand(neu) != inhalt_ohne_stand(alt):
        if meldung is not None:
            meldung["nachricht"] = rotation_meldung(html, aktiv, naechste, neue_mods)
        html = html[:a] + neu + html[e:]
        bericht.insert(0, f"Rotation: {aktiv['name']}, {len(aktiv['events'])} Events"
                          + (f"; naechste: {naechste[0]['name']} ab "
                             + datetime.datetime.fromtimestamp(naechste[1], datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
                             if naechste else ""))
    return html, draw, bericht


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--quelle", help="gespeicherte Sanity-Antwort statt Abfrage (Tests)")
    ap.add_argument("--repo", default=str(HIER_REPO))
    ap.add_argument("--schreiben", action="store_true", help="Aenderungen schreiben (sonst nur Bericht)")
    ap.add_argument("--commit-msg-out")
    ap.add_argument("--jetzt", type=int, help="Zeitpunkt (Unix) statt jetzt (Tests)")
    ap.add_argument("--meldung-out", help="Discord-Nachricht (JSON) bei geaenderter Rotation")
    ap.add_argument("--stoerung-out", help="Grund schreiben, wenn der Abgleich gestoert ist (sonst keine Datei)")
    args = ap.parse_args(argv)
    repo = pathlib.Path(args.repo)
    p_html, p_draw = repo / "zendomizer.html", repo / "twitch-bot" / "src" / "draw.js"
    html, draw = p_html.read_text(encoding="utf-8"), p_draw.read_text(encoding="utf-8")
    jetzt = args.jetzt or int(datetime.datetime.now(datetime.timezone.utc).timestamp())

    if args.meldung_out and pathlib.Path(args.meldung_out).exists():
        pathlib.Path(args.meldung_out).unlink()
    if args.stoerung_out and pathlib.Path(args.stoerung_out).exists():
        pathlib.Path(args.stoerung_out).unlink()
    meldung = {}
    try:
        seasons = lade_seasons(args.quelle)
        neu_html, neu_draw, bericht = abgleich(seasons, html, draw, jetzt, meldung)
    except Unbrauchbar as fehler:
        print(f"::warning::Grand-Race-Rotation bleibt unveraendert: {fehler}")
        schreibe_stoerung(args.stoerung_out, str(fehler))
        return 0
    grund = veraltet(seasons, jetzt)
    if grund:
        print(f"::warning::{grund}")
        schreibe_stoerung(args.stoerung_out, grund)

    if neu_html == html and neu_draw == draw:
        print("Rotation aktuell - keine Aenderung.")
        return 0
    for z in bericht:
        print(z)
    if not args.schreiben:
        print("GRANDRACE_AUTO aus - nichts geschrieben.")
        return 0
    p_html.write_text(neu_html, encoding="utf-8")
    p_draw.write_text(neu_draw, encoding="utf-8")
    if args.meldung_out and meldung.get("nachricht"):
        pathlib.Path(args.meldung_out).write_text(json.dumps(meldung["nachricht"], ensure_ascii=False), encoding="utf-8")
    if args.commit_msg_out:
        kopf = "Grand-Race-Rotation: " + (bericht[0].removeprefix("Rotation: ") if bericht else "Abgleich mit TunerFest")
        pathlib.Path(args.commit_msg_out).write_text(
            kopf + "\n\nAutomatisch aus tunerfest.app/grand-race.\n" + "".join(f"- {z}\n" for z in bericht[1:]),
            encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
