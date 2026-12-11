#!/usr/bin/env python3
"""
Hygienepruefung und Anwenden eines Fahrzeugvorschlags.

Ein Vorschlag kommt von der Fahrzeugliste-Seite (Cloudflare Worker) als PR,
der genau eine Datei cars/vorschlaege/<hash>.json anlegt. Dieses Skript prueft
die Datei unabhaengig vom Worker und wendet sie auf cars/vehicles.json an.
Der Workflow .github/workflows/vorschlag.yml ruft es auf und merged danach.

Aufruf:
    python3 .github/scripts/vorschlag.py \
        --vorschlag <pfad> --vehicles cars/vehicles.json \
        --sperrliste cars/vorschlaege/sperrliste.txt \
        --commit-msg-out <pfad> --fehler-out <pfad> \
        [--tunerfest-map cars/tunerfest-map.json]

Exit 0: Vorschlag gueltig, vehicles.json geaendert, Commit-Message geschrieben.
Exit 1: Vorschlag abgelehnt, Begruendung in --fehler-out, vehicles.json unveraendert.

Die Datei vehicles.json wird nie komplett neu geschrieben: Schreibweisen mit
Sonderzeichen sind Absicht (wie im Spiel), und die Datei mischt \\uXXXX-Escapes
mit direkt geschriebenen Zeichen. Geaendert wird nur die Textspanne des einen
betroffenen Eintrags; alle anderen Bytes bleiben exakt gleich.

Signatur (muss im Worker genauso gebildet werden):
    kanonisch = JSON des Vorschlags ohne "signatur", Schluessel rekursiv
                sortiert, ohne Leerzeichen, Nicht-ASCII direkt (UTF-8)
    signatur  = base64url(HMAC-SHA256(VORSCHLAG_SECRET, kanonisch)) ohne "="
"""

import argparse
import base64
import datetime
import hashlib
import hmac
import json
import os
import re
import sys
import unicodedata

FELDER = ["category", "bike", "brand", "model", "year", "country", "era", "top_tier"]
AEREN = ["classic", "modern"]
AKTIONEN = ["neu", "aendern", "ignorieren"]
SCHLUESSEL_PFLICHT = {"aktion", "von", "erstellt", "kennung", "signatur"}
SCHLUESSEL_OPTIONAL = {"nachher", "vorher", "hinweis", "tunerfest"}
# "ignorieren": TunerFest-Kandidat bewusst nicht uebernehmen - nur Drift
# (Lenkung blockiert). Aendert nur cars/tunerfest-map.json, nie den Bestand.
IGNORIEREN_KATEGORIE = "Drift"
MAX_LAENGE = {"brand": 40, "model": 80, "von": 32, "hinweis": 300, "tunerfest": 120}
KENNUNG_RE = re.compile(r"^[0-9a-f]{16}$")
# Schluessel der TunerFest-Zuordnungsliste: "<vehicleId>|<Kategorie>" (wie im Worker)
TUNERFEST_RE = re.compile(r"^[A-Za-z0-9-]{1,64}\|[^|]{1,40}$")
ERSTELLT_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$")
EINRUECKUNG_EINTRAG = "  "
HIER_REPO = __import__("pathlib").Path(__file__).resolve().parent.parent.parent
EINRUECKUNG_FELD = "    "


class Abgelehnt(Exception):
    """Vorschlag verletzt eine Regel. Der Text geht als Begruendung in den PR."""


# --- Signatur -----------------------------------------------------------------

def kanonisch(vorschlag):
    ohne = {k: v for k, v in vorschlag.items() if k != "signatur"}
    return json.dumps(ohne, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def signatur_fuer(vorschlag, secret):
    mac = hmac.new(secret.encode("utf-8"), kanonisch(vorschlag).encode("utf-8"), hashlib.sha256)
    return base64.urlsafe_b64encode(mac.digest()).decode("ascii").rstrip("=")


def pruefe_signatur(vorschlag, secret):
    if not secret:
        raise RuntimeError("VORSCHLAG_SECRET fehlt - Actions-Secret einrichten")
    erwartet = signatur_fuer(vorschlag, secret)
    if not hmac.compare_digest(erwartet, str(vorschlag.get("signatur", ""))):
        raise Abgelehnt("Signatur ungültig – der Vorschlag stammt nicht von der Fahrzeugliste-Seite oder wurde verändert.")


# --- Sperrliste ---------------------------------------------------------------

def lade_sperrliste(text):
    gesperrt = set()
    for zeile in text.splitlines():
        wert = zeile.split("#", 1)[0].strip().lower()
        if wert:
            gesperrt.add(wert)
    return gesperrt


# --- vehicles.json als Text mit Spannen ---------------------------------------

def eintraege_mit_spannen(text):
    """Liefert [(start, ende, objekt)] fuer jeden Eintrag des Top-Level-Arrays."""
    dec = json.JSONDecoder()
    i = text.index("[") + 1
    spannen = []
    while True:
        while text[i] in " \t\r\n,":
            i += 1
        if text[i] == "]":
            return spannen
        obj, ende = dec.raw_decode(text, i)
        spannen.append((i, ende, obj))
        i = ende


def formatiere_eintrag(fahrzeug):
    zeilen = [
        f'{EINRUECKUNG_FELD}"{feld}": {json.dumps(fahrzeug[feld], ensure_ascii=False)}'
        for feld in FELDER
    ]
    return "{\n" + ",\n".join(zeilen) + "\n" + EINRUECKUNG_EINTRAG + "}"


FELD_ZEILE_RE = re.compile(r'^(\s*)"([a-z_]+)": (.*?)(,?)$')


def nur_geaenderte_zeilen(original, vorher, nachher):
    """Ersetzt im Originaltext eines Eintrags nur die Zeilen der geaenderten
    Felder. Unveraenderte Felder behalten ihre Schreibweise byte-genau, auch
    \\uXXXX-Escapes ("Citro\\u00ebn" bleibt so, wenn nur das Jahr korrigiert
    wird). Hat der Eintrag nicht die erwartete Form (ein Feld pro Zeile), wird
    er komplett neu formatiert."""
    zeilen = original.split("\n")
    gefunden = set()
    for i, zeile in enumerate(zeilen):
        m = FELD_ZEILE_RE.match(zeile)
        if not m or m.group(2) not in FELDER:
            continue
        feld = m.group(2)
        gefunden.add(feld)
        if vorher[feld] != nachher[feld]:
            zeilen[i] = f'{m.group(1)}"{feld}": {json.dumps(nachher[feld], ensure_ascii=False)}{m.group(4)}'
    if gefunden != set(FELDER):
        return formatiere_eintrag(nachher)
    return "\n".join(zeilen)


def normal(wert):
    return re.sub(r"\s+", " ", str(wert).strip()).lower()


def schluessel(fahrzeug):
    return tuple(normal(fahrzeug[f]) for f in ("category", "brand", "model", "year"))


# --- Feldregeln ---------------------------------------------------------------

def pruefe_text(name, wert, max_laenge):
    if not isinstance(wert, str):
        raise Abgelehnt(f"„{name}“ muss Text sein.")
    if not wert.strip():
        raise Abgelehnt(f"„{name}“ darf nicht leer sein.")
    if len(wert) > max_laenge:
        raise Abgelehnt(f"„{name}“ ist zu lang (max. {max_laenge} Zeichen).")
    for zeichen in wert:
        # Cc = Steuerzeichen, Cf = unsichtbare Formatzeichen (z. B. Zero-Width).
        # Sonderzeichen wie ®, é, ë sind erlaubt (Schreibweise wie im Spiel).
        if unicodedata.category(zeichen) in ("Cc", "Cf"):
            raise Abgelehnt(f"„{name}“ enthält ein unzulässiges Steuerzeichen.")
    if unicodedata.normalize("NFC", wert) != wert:
        raise Abgelehnt(f"„{name}“ ist nicht Unicode-normalisiert (NFC).")


def pruefe_fahrzeug(nachher, vorher, bestand, jahr_jetzt):
    """Prueft 'nachher'. Felder, die gegenueber 'vorher' unveraendert sind,
    werden nicht erneut bemaengelt (z. B. Altbestand mit Leerzeichen am Ende)."""
    if not isinstance(nachher, dict) or list(nachher.keys()) != FELDER:
        raise Abgelehnt("Fahrzeug muss genau die Felder " + ", ".join(FELDER) + " in dieser Reihenfolge haben.")

    def geaendert(feld):
        return vorher is None or vorher.get(feld) != nachher[feld]

    kategorien = {v["category"] for v in bestand}
    laender = {v["country"] for v in bestand}
    marken = {v["brand"] for v in bestand}

    if nachher["category"] not in kategorien:
        raise Abgelehnt(f"Unbekannte Kategorie „{nachher['category']}“.")
    if nachher["country"] not in laender:
        raise Abgelehnt(f"Unbekanntes Land „{nachher['country']}“ – neue Länder bitte im Hinweisfeld melden.")
    if nachher["era"] not in AEREN:
        raise Abgelehnt(f"Ära muss {' oder '.join(AEREN)} sein.")
    for feld in ("bike", "top_tier"):
        if not isinstance(nachher[feld], bool):
            raise Abgelehnt(f"„{feld}“ muss ja/nein sein.")
    if isinstance(nachher["year"], bool) or not isinstance(nachher["year"], int):
        raise Abgelehnt("Jahr muss eine ganze Zahl sein.")
    if geaendert("year") and not (1900 <= nachher["year"] <= jahr_jetzt + 1):
        raise Abgelehnt(f"Jahr muss zwischen 1900 und {jahr_jetzt + 1} liegen.")

    for feld in ("brand", "model"):
        if not geaendert(feld):
            continue
        pruefe_text(feld, nachher[feld], MAX_LAENGE[feld])
        if nachher[feld] != nachher[feld].strip():
            raise Abgelehnt(f"„{feld}“ hat Leerzeichen am Anfang oder Ende.")

    if geaendert("brand") and nachher["brand"] not in marken:
        gleich = [m for m in marken if m.lower() == nachher["brand"].lower()]
        if gleich:
            raise Abgelehnt(f"Marke „{nachher['brand']}“ gibt es schon als „{gleich[0]}“ – bitte diese Schreibweise verwenden.")


def pruefe_vorschlag(vorschlag, bestand, gesperrt, secret, jahr_jetzt):
    if not isinstance(vorschlag, dict):
        raise Abgelehnt("Vorschlagsdatei ist kein JSON-Objekt.")
    schluessel_da = set(vorschlag.keys())
    if not SCHLUESSEL_PFLICHT <= schluessel_da or not schluessel_da <= SCHLUESSEL_PFLICHT | SCHLUESSEL_OPTIONAL:
        raise Abgelehnt("Vorschlagsdatei hat fehlende oder unbekannte Felder.")

    pruefe_signatur(vorschlag, secret)

    kennung = vorschlag["kennung"]
    if not isinstance(kennung, str) or not KENNUNG_RE.match(kennung):
        raise Abgelehnt("Kennung hat ein ungültiges Format.")
    if kennung in gesperrt:
        raise Abgelehnt("Dieser Account ist für Vorschläge gesperrt.")

    aktion = vorschlag["aktion"]
    if aktion not in AKTIONEN:
        raise Abgelehnt(f"Aktion „{aktion}“ ist nicht erlaubt (nur neu, ändern oder Drift-Kandidat ignorieren).")
    if aktion == "ignorieren":
        if "nachher" in vorschlag or "vorher" in vorschlag:
            raise Abgelehnt("Ignorieren hat kein Fahrzeug.")
        if "tunerfest" not in vorschlag:
            raise Abgelehnt("Ignorieren braucht den TunerFest-Kandidaten.")
        if not vorschlag.get("hinweis"):
            raise Abgelehnt("Ignorieren braucht eine Begründung.")
    elif "nachher" not in vorschlag:
        raise Abgelehnt("Vorschlagsdatei hat fehlende oder unbekannte Felder.")
    if aktion == "neu" and "vorher" in vorschlag:
        raise Abgelehnt("Ein neues Fahrzeug darf kein „vorher“ haben.")
    if aktion == "aendern" and "vorher" not in vorschlag:
        raise Abgelehnt("Eine Änderung braucht „vorher“.")

    pruefe_text("von", vorschlag["von"], MAX_LAENGE["von"])
    if "hinweis" in vorschlag and vorschlag["hinweis"] != "":
        pruefe_text("hinweis", vorschlag["hinweis"], MAX_LAENGE["hinweis"])
    if not isinstance(vorschlag["erstellt"], str) or not ERSTELLT_RE.match(vorschlag["erstellt"]):
        raise Abgelehnt("„erstellt“ hat kein gültiges Zeitformat.")
    if "tunerfest" in vorschlag:
        tf = vorschlag["tunerfest"]
        if aktion not in ("neu", "ignorieren"):
            raise Abgelehnt("„tunerfest“ gibt es nur bei neuen Fahrzeugen und beim Ignorieren.")
        if not isinstance(tf, dict) or list(tf.keys()) != ["schluessel", "name"]:
            raise Abgelehnt("„tunerfest“ muss genau schluessel und name haben.")
        kategorien = {v["category"] for v in bestand} | {IGNORIEREN_KATEGORIE}
        if not isinstance(tf["schluessel"], str) or not TUNERFEST_RE.match(tf["schluessel"]) \
                or tf["schluessel"].split("|")[1] not in kategorien:
            raise Abgelehnt("„tunerfest.schluessel“ hat ein ungültiges Format.")
        pruefe_text("tunerfest", tf["name"], MAX_LAENGE["tunerfest"])
        if aktion == "ignorieren" and tf["schluessel"].split("|")[1] != IGNORIEREN_KATEGORIE:
            raise Abgelehnt("Ignorieren geht nur bei Drift-Kandidaten.")

    if aktion == "ignorieren":
        return
    vorher = vorschlag.get("vorher")
    nachher = vorschlag["nachher"]
    if vorher is not None:
        if not isinstance(vorher, dict) or list(vorher.keys()) != FELDER:
            raise Abgelehnt("„vorher“ hat nicht die erwarteten Felder.")
        if vorher == nachher:
            raise Abgelehnt("Die Änderung ändert nichts.")
    pruefe_fahrzeug(nachher, vorher, bestand, jahr_jetzt)


# --- Anwenden -----------------------------------------------------------------

def anwenden(text, vorschlag):
    """Wendet den (bereits gepruefter) Vorschlag textuell an und gibt den neuen
    Text zurueck. Prueft Eindeutigkeit von 'vorher' und Dubletten."""
    spannen = eintraege_mit_spannen(text)
    bestand = [obj for _, _, obj in spannen]
    nachher = vorschlag["nachher"]

    if vorschlag["aktion"] == "aendern":
        treffer = [k for k, obj in enumerate(bestand) if obj == vorschlag["vorher"]]
        if len(treffer) == 0:
            raise Abgelehnt("Das Fahrzeug wurde inzwischen geändert oder entfernt – bitte die Liste neu laden und erneut vorschlagen.")
        if len(treffer) > 1:
            raise Abgelehnt("Das Fahrzeug steht mehrfach in der Liste und kann nicht eindeutig geändert werden.")
        index = treffer[0]
        andere = [obj for k, obj in enumerate(bestand) if k != index]
    else:
        index = None
        andere = bestand

    if schluessel(nachher) in {schluessel(obj) for obj in andere}:
        raise Abgelehnt(
            f"{nachher['brand']} {nachher['model']} ({nachher['year']}) gibt es in der Kategorie "
            f"{nachher['category']} schon. Sondereditionen bitte mit eigenem Modellnamen eintragen."
        )

    if index is None:
        ende_letzter = spannen[-1][1]
        neu = text[:ende_letzter] + ",\n" + EINRUECKUNG_EINTRAG + formatiere_eintrag(nachher) + text[ende_letzter:]
    else:
        start, ende, vorher = spannen[index]
        eintrag = nur_geaenderte_zeilen(text[start:ende], vorher, nachher)
        neu = text[:start] + eintrag + text[ende:]

    # Kontrolle: genau ein Eintrag anders, Rest unveraendert, Anzahl sinkt nie.
    danach = json.loads(neu)
    erwartet = list(bestand)
    if index is None:
        erwartet.append(nachher)
    else:
        erwartet[index] = nachher
    if danach != erwartet or len(danach) < len(bestand):
        raise RuntimeError("Interne Kontrolle fehlgeschlagen: Ergebnis weicht von der erwarteten Änderung ab")
    return neu


# --- Zuordnungsliste TunerFest (cars/tunerfest-map.json) --------------------

VERWEIS_FELDER = ("category", "brand", "model", "year")


def verweise_nachziehen(map_text, vorher, nachher):
    """Zieht Verweise der Zuordnungsliste auf ein geaendertes Fahrzeug mit.

    Ohne das liefe eine Umbenennung ueber die Garage in den Datentest "jeder
    Verweis trifft genau ein Garage-Fahrzeug" und wuerde abgelehnt. Die Datei
    wird nur vom Abgleich-Skript und von hier geschrieben, immer im selben
    Format (indent=2, Nicht-ASCII direkt) - sie darf komplett neu entstehen.
    Gibt den neuen Text zurueck oder None, wenn kein Verweis betroffen ist.
    """
    alt = {f: vorher[f] for f in VERWEIS_FELDER}
    neu = {f: nachher[f] for f in VERWEIS_FELDER}
    if alt == neu:
        return None
    karte = json.loads(map_text)
    geaendert = False
    for eintrag in karte.values():
        if eintrag.get("ref") == alt:
            eintrag["ref"] = dict(neu)
            geaendert = True
    if not geaendert:
        return None
    return json.dumps(karte, ensure_ascii=False, indent=2) + "\n"


def kandidat_eintragen(map_text, tunerfest, nachher):
    """Traegt einen TunerFest-Kandidaten in die Zuordnungsliste ein, der als
    neues Fahrzeug uebernommen wird. Steht der Schluessel schon drin (Wochen-
    abgleich oder anderer Vorschlag war schneller), wird abgelehnt - sonst
    stuende das Fahrzeug doppelt in der Garage."""
    karte = json.loads(map_text) if map_text.strip() else {}
    if tunerfest["schluessel"] in karte:
        raise Abgelehnt(f"„{tunerfest['name']}“ ist inzwischen zugeordnet – dieser Vorschlag ist überholt.")
    karte[tunerfest["schluessel"]] = {"tunerfest": tunerfest["name"], "ref": {f: nachher[f] for f in VERWEIS_FELDER}}
    karte = dict(sorted(karte.items(), key=lambda kv: (kv[0].split("|")[1], kv[1]["tunerfest"].lower(), kv[0])))
    return json.dumps(karte, ensure_ascii=False, indent=2) + "\n"


def kandidat_ignorieren(map_text, tunerfest, grund, von):
    """Traegt einen Drift-Kandidaten als bewusst nicht uebernommen ein."""
    karte = json.loads(map_text) if map_text.strip() else {}
    if tunerfest["schluessel"] in karte:
        raise Abgelehnt(f"„{tunerfest['name']}“ ist inzwischen zugeordnet – dieser Vorschlag ist überholt.")
    karte[tunerfest["schluessel"]] = {"tunerfest": tunerfest["name"], "ignore": f"{grund} – von {von}"}
    karte = dict(sorted(karte.items(), key=lambda kv: (kv[0].split("|")[1], kv[1]["tunerfest"].lower(), kv[0])))
    return json.dumps(karte, ensure_ascii=False, indent=2) + "\n"


def commit_nachricht(vorschlag):
    if vorschlag["aktion"] == "ignorieren":
        tf = vorschlag["tunerfest"]
        return (f"Fahrzeugliste: Drift-Kandidat nicht übernommen {tf['name']} – von {vorschlag['von']}\n\n"
                f"Kennung: {vorschlag['kennung']}\nGrund: {vorschlag['hinweis']}\nTunerFest: {tf['schluessel']}\n")
    n = vorschlag["nachher"]
    aktion = "neu" if vorschlag["aktion"] == "neu" else "geändert"
    zeile = f"Fahrzeugliste: {aktion} {n['brand']} {n['model']} ({n['year']}, {n['category']}) – von {vorschlag['von']}"
    rumpf = [f"Kennung: {vorschlag['kennung']}"]
    if vorschlag["aktion"] == "aendern":
        v = vorschlag["vorher"]
        for feld in FELDER:
            if v[feld] != n[feld]:
                rumpf.append(f"{feld}: {json.dumps(v[feld], ensure_ascii=False)} -> {json.dumps(n[feld], ensure_ascii=False)}")
    return zeile + "\n\n" + "\n".join(rumpf) + "\n"


# --- Discord-Meldung ------------------------------------------------------------

FELD_NAMEN = {"category": "Kategorie", "bike": "Bike", "brand": "Marke", "model": "Modell",
              "year": "Jahr", "country": "Land", "era": "Ära", "top_tier": "Top Tier"}
MD_ZEICHEN = re.compile(r"([\\*_~`|>\[\]()#-])")


def md(text):
    """Nutzertext fuer Discord: Markdown-Zeichen entschaerfen (keine Links,
    keine Formatierung). Erwaehnungen verhindert allowed_mentions."""
    return MD_ZEICHEN.sub(r"\\\1", str(text))


def zeige(feld, wert, laender, aeren):
    if feld == "country":
        return laender.get(wert, wert)
    if feld == "era":
        return aeren.get(wert, wert)
    if feld in ("bike", "top_tier"):
        return "ja" if wert else "nein"
    return str(wert)


def discord_meldung(vorschlag, pr_url, kategorien, i18n_de):
    """Webhook-Nachricht fuer eine uebernommene Aenderung (Discord-Embed).
    Farbe = Akzentfarbe der Kategorie wie auf der Fahrzeugliste-Seite."""
    n = vorschlag["nachher"]
    laender = {k[8:]: v for k, v in i18n_de.items() if k.startswith("country_")}
    aeren = {k[4:]: v for k, v in i18n_de.items() if k.startswith("era_")}
    akzent = (kategorien.get(n["category"]) or {}).get("akzent") or "#ffffff"

    if vorschlag["aktion"] == "neu":
        titel = "🆕 Neues Fahrzeug"
        felder = [
            {"name": "Jahr", "value": md(n["year"]), "inline": True},
            {"name": "Land", "value": md(zeige("country", n["country"], laender, aeren)), "inline": True},
            {"name": "Ära", "value": md(zeige("era", n["era"], laender, aeren)), "inline": True},
        ]
        extras = [t for t, an in (("Bike", n["bike"]), ("★ Top Tier", n["top_tier"])) if an]
        if extras:
            felder.append({"name": "Extras", "value": " · ".join(extras), "inline": True})
    else:
        titel = "✏️ Fahrzeug geändert"
        v = vorschlag["vorher"]
        zeilen = [
            f"**{FELD_NAMEN[f]}:** {md(zeige(f, v[f], laender, aeren))} → {md(zeige(f, n[f], laender, aeren))}"
            for f in FELDER if v[f] != n[f]
        ]
        felder = [{"name": "Änderung", "value": "\n".join(zeilen)[:1024], "inline": False}]

    embed = {
        "title": titel,
        "description": f"**{md(n['brand'])} {md(n['model'])}** · {md(n['category'])}"[:4096],
        "color": int(akzent.lstrip("#"), 16),
        "fields": felder,
        "footer": {"text": f"von {vorschlag['von']}"[:2048]},
    }
    if pr_url:
        embed["url"] = pr_url
    if vorschlag.get("hinweis"):
        felder.append({"name": "Hinweis", "value": md(vorschlag["hinweis"])[:1024], "inline": False})
    return {
        "username": "ZENdomizer Fahrzeugliste",
        # Keine Erwaehnungen - Namen und Modelle stammen von Nutzern ("@everyone").
        "allowed_mentions": {"parse": []},
        "embeds": [embed],
    }


# --- CLI ----------------------------------------------------------------------

def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--vorschlag", required=True)
    ap.add_argument("--vehicles", required=True)
    ap.add_argument("--sperrliste", required=True)
    ap.add_argument("--commit-msg-out", required=True)
    ap.add_argument("--fehler-out", required=True)
    # Optional: Discord-Nachricht (JSON) fuer den Webhook schreiben
    ap.add_argument("--discord-out")
    ap.add_argument("--pr-url", default="")
    ap.add_argument("--kategorien", default=str(HIER_REPO / "fahrzeuge-worker" / "src" / "kategorien.json"))
    ap.add_argument("--i18n", default=str(HIER_REPO / "translations" / "i18n.json"))
    # Optional: Verweise der TunerFest-Zuordnungsliste bei Aenderungen mitziehen
    ap.add_argument("--tunerfest-map")
    args = ap.parse_args(argv)

    secret = os.environ.get("VORSCHLAG_SECRET", "")
    with open(args.vehicles, encoding="utf-8") as f:
        text = f.read()
    with open(args.sperrliste, encoding="utf-8") as f:
        gesperrt = lade_sperrliste(f.read())

    try:
        try:
            with open(args.vorschlag, encoding="utf-8") as f:
                vorschlag = json.load(f)
        except (json.JSONDecodeError, UnicodeDecodeError):
            raise Abgelehnt("Vorschlagsdatei ist kein gültiges JSON.")
        bestand = json.loads(text)
        jahr_jetzt = datetime.datetime.now(datetime.timezone.utc).year
        pruefe_vorschlag(vorschlag, bestand, gesperrt, secret, jahr_jetzt)
        # Ignorieren laesst den Bestand unberuehrt.
        neu = text if vorschlag["aktion"] == "ignorieren" else anwenden(text, vorschlag)
        karte_neu = None
        if vorschlag["aktion"] == "ignorieren" and not args.tunerfest_map:
            raise RuntimeError("Ignorieren braucht --tunerfest-map")
        if args.tunerfest_map:
            karte_text = ""
            if os.path.exists(args.tunerfest_map):
                with open(args.tunerfest_map, encoding="utf-8") as f:
                    karte_text = f.read()
            if vorschlag["aktion"] == "aendern" and karte_text:
                karte_neu = verweise_nachziehen(karte_text, vorschlag["vorher"], vorschlag["nachher"])
            elif vorschlag["aktion"] == "ignorieren":
                karte_neu = kandidat_ignorieren(karte_text, vorschlag["tunerfest"], vorschlag["hinweis"], vorschlag["von"])
            elif "tunerfest" in vorschlag:
                karte_neu = kandidat_eintragen(karte_text, vorschlag["tunerfest"], vorschlag["nachher"])
    except Abgelehnt as fehler:
        with open(args.fehler_out, "w", encoding="utf-8") as f:
            f.write(str(fehler) + "\n")
        print(f"ABGELEHNT: {fehler}", file=sys.stderr)
        return 1

    with open(args.vehicles, "w", encoding="utf-8") as f:
        f.write(neu)
    if karte_neu is not None:
        with open(args.tunerfest_map, "w", encoding="utf-8") as f:
            f.write(karte_neu)
    with open(args.commit_msg_out, "w", encoding="utf-8") as f:
        f.write(commit_nachricht(vorschlag))
    if args.discord_out and vorschlag["aktion"] != "ignorieren":  # Ignorieren wird nicht gemeldet
        # Komfort - darf den Merge nie verhindern.
        try:
            with open(args.kategorien, encoding="utf-8") as f:
                kategorien = json.load(f)
            with open(args.i18n, encoding="utf-8") as f:
                i18n_de = json.load(f).get("de", {})
            with open(args.discord_out, "w", encoding="utf-8") as f:
                json.dump(discord_meldung(vorschlag, args.pr_url, kategorien, i18n_de), f, ensure_ascii=False)
        except Exception as fehler:  # noqa: BLE001
            print(f"Discord-Meldung nicht erzeugt: {fehler}", file=sys.stderr)
    print("OK: " + commit_nachricht(vorschlag).splitlines()[0])
    return 0


if __name__ == "__main__":
    # Exit 1 heisst "Vorschlag abgelehnt" (PR wird geschlossen). Alles andere -
    # fehlendes Secret, interne Kontrolle, Programmfehler - ist Exit 2: Der
    # Workflow schlaegt dann fehl und laesst den PR offen, statt einen
    # korrekten Vorschlag wegen eines eigenen Fehlers abzulehnen.
    try:
        sys.exit(main())
    except SystemExit:
        raise
    except BaseException:
        import traceback
        traceback.print_exc()
        sys.exit(2)
