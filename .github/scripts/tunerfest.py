#!/usr/bin/env python3
"""
Woechentlicher Abgleich mit TunerFest (Workflow .github/workflows/tunerfest.yml).

TunerFest (tunerfest.app) laedt seine Pro Settings aus einer oeffentlichen
Sanity-Datenbank. Jeder Tune traegt eine Kopie der Fahrzeugdaten - darunter
eine feste vehicleId, das Baujahr und die Meta-Einstufung der Community.
Daraus entsteht cars/tunerfest-kandidaten.json: Fahrzeuge, die TunerFest
kennt, die Zuordnungsliste cars/tunerfest-map.json aber noch nicht. Die
Garage-Seite zeigt sie vorausgefuellt zum Pruefen und Eintragen an.

Regeln:
  - Bekannt ist, was in der Zuordnungsliste steht (Verweis oder ignore).
  - Gleiche Wortmenge wie ein noch nicht verknuepftes Garage-Fahrzeug derselben
    Kategorie: automatisch verknuepft (z. B. direkt in GitHub eingetragen).
  - Meta und Contender werden mit top_tier vorausgefuellt. Fuer Fahrzeuge in
    der Garage gilt die Garage - an ihnen aendert der Abgleich nichts.
  - Drift-Kandidaten sind nur ein Hinweis: Fuer Drift kommen nur Fahrzeuge in
    Frage, deren Lenkung im Direct Mode nicht blockt (README).
  - Mit --auto (Repo-Variable TUNERFEST_AUTO=an) werden eindeutige Kandidaten
    direkt in vehicles.json eingetragen: kein Drift, Baujahr und Land da,
    Marke schon in der Garage, kein aehnliches Fahrzeug in der Kategorie,
    Feldregeln wie bei Vorschlaegen erfuellt. Alles andere bleibt Kandidat.

Aufruf:
    python3 .github/scripts/tunerfest.py [--quelle <tunes.json>]
Ohne --quelle wird TunerFest abgefragt. Exit 0: Dateien aktuell geschrieben.
Exit 2: Abfrage oder Datenformat unbrauchbar - nichts geschrieben, der
Workflow wird rot (lieber laut als ein stiller Abgleich mit leerer Liste).
"""

import argparse
import datetime
import difflib
import json
import pathlib
import re
import sys
import unicodedata
import urllib.parse
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import vorschlag as vs  # noqa: E402 - gleiche Feldregeln und gleiches Anhaengen wie bei Vorschlaegen

HIER_REPO = pathlib.Path(__file__).resolve().parent.parent.parent

SANITY = "https://2kgev7fd.apicdn.sanity.io/v2026-05-15/data/query/production"
ABFRAGE = """*[_type == "user" && defined(tunes)].tunes[hidden != true]{
  "vehicleId": vehicle.vehicleId, "model": vehicle.model, "category": vehicle.category,
  "type": vehicle.type, "brand": vehicle.carBrand.name, "country": vehicle.carBrand.country,
  "year": vehicle.year, "meta": vehicle.meta, updatedAt
}"""

# TunerFest-Kategorie -> Garage-Kategorie. Andere (Dragster, Plane, ...) gibt
# es im ZENdomizer nicht.
KATEGORIEN = {
    "street_tier_1": "Street Tier 1", "street_tier_2": "Street Tier 2", "hypercar": "Hypercar",
    "racing": "Racing", "rally_raid": "Rally Raid", "rally": "Rally", "alpha_gp": "AGP",
    "monster": "Monster Truck", "motocross": "Motocross", "drift": "Drift",
}
LAENDER = {"uk": "england", "united-arab-emirates": "uae"}
# TunerFest-Schreibweise -> Garage-Schreibweise, soweit die Normalisierung
# (Gross/klein, Sonderzeichen) nicht reicht.
MARKEN = {"pharzrc": "PHAZR RC", "hennesey": "Hennessey", "harleydevidson": "Harley Davidson",
          "mvaugusta": "MV Agusta"}
TOP_TIER_STUFEN = {"meta", "contenders"}
MIN_FAHRZEUGE = 500  # weniger heisst: Abfrage kaputt, nicht Bestand geschrumpft


class Unbrauchbar(Exception):
    pass


def normal(text):
    t = unicodedata.normalize("NFKD", str(text)).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]", "", t)


STOPP = {"edition", "ed", "edicion", "editon", "edtion", "the", "unit"}


def wortmenge(marke, modell, jahr=None):
    roh = unicodedata.normalize("NFKD", f"{marke} {modell}").encode("ascii", "ignore").decode().lower()
    woerter = {w.strip(".") for w in re.split(r"[^a-z0-9.]+", roh.replace("-", ""))}
    return frozenset(w for w in woerter if w and w not in STOPP and w != str(jahr))


def aera(jahr):
    # wie aeraVorschlag() in fahrzeuge-worker/src/liste-logik.js
    return None if not isinstance(jahr, int) else ("classic" if jahr < 2000 else "modern")


def lade_tunes(quelle=None):
    if quelle:
        with open(quelle, encoding="utf-8") as f:
            daten = json.load(f)
    else:
        url = SANITY + "?" + urllib.parse.urlencode({"query": ABFRAGE, "perspective": "published"})
        anfrage = urllib.request.Request(url, headers={"User-Agent": "ZENdomizer-Abgleich"})
        try:
            with urllib.request.urlopen(anfrage, timeout=60) as antwort:
                daten = json.load(antwort)
        except Exception as fehler:  # noqa: BLE001
            raise Unbrauchbar(f"TunerFest nicht abfragbar: {fehler}")
    tunes = daten.get("result") if isinstance(daten, dict) else None
    if not isinstance(tunes, list):
        raise Unbrauchbar("Antwort hat kein 'result'-Array - Datenformat geaendert?")
    return tunes


def text(wert):
    """NFC und ohne Leerzeichen am Rand - der Worker lehnt anderes ab."""
    return unicodedata.normalize("NFC", str(wert or "")).strip()


def fahrzeuge_aus_tunes(tunes):
    """Pro (vehicleId, Kategorie) die Angaben des juengsten Tunes, Stufe aus dem
    juengsten Tune, der eine traegt (aeltere Tunes haben keine)."""
    gruppen = {}
    for t in tunes:
        if not isinstance(t, dict) or not t.get("vehicleId") or t.get("category") not in KATEGORIEN:
            continue
        gruppen.setdefault(f"{t['vehicleId']}|{KATEGORIEN[t['category']]}", []).append(t)
    aus = {}
    for schluessel, liste in gruppen.items():
        liste.sort(key=lambda t: t.get("updatedAt") or "")
        letzter = liste[-1]
        stufen = [t["meta"] for t in liste if t.get("meta")]
        aus[schluessel] = {
            "id": letzter["vehicleId"], "category": KATEGORIEN[letzter["category"]],
            "brand": text(letzter.get("brand")), "model": text(letzter.get("model")),
            "type": letzter.get("type"), "country": letzter.get("country"),
            "year": letzter.get("year") if isinstance(letzter.get("year"), int) else None,
            "stufe": stufen[-1] if stufen else None, "tunes": len(liste),
        }
    if len(aus) < MIN_FAHRZEUGE:
        raise Unbrauchbar(f"nur {len(aus)} Fahrzeuge von TunerFest - Abfrage oder Datenformat kaputt?")
    return aus


def garage_marke(tf_marke, bestand):
    n = normal(tf_marke)
    if n in MARKEN:
        return MARKEN[n]
    for v in bestand:
        if normal(v["brand"]) == n:
            return v["brand"]
    return tf_marke


def vorbefuellen(f, bestand, laender):
    marke = garage_marke(f["brand"], bestand)
    modell = f["model"]
    # "Dodge Dodge Charger" - TunerFest wiederholt die Marke oft im Modellnamen
    if normal(modell).startswith(normal(f["brand"])) and modell.lower().startswith(f["brand"].lower() + " "):
        modell = modell[len(f["brand"]) + 1:].strip()
    land = LAENDER.get(f["country"], f["country"])
    return {
        "category": f["category"], "bike": f["type"] == "bike", "brand": marke, "model": modell,
        "year": f["year"], "country": land if land in laender else None, "era": aera(f["year"]),
        "top_tier": f["stufe"] in TOP_TIER_STUFEN,
    }


def ref(v):
    return {k: v[k] for k in ("category", "brand", "model", "year")}


def abgleich(tunes, bestand, karte, laender):
    """Gibt (neue_karte, kandidaten) zurueck. karte wird nicht veraendert."""
    tf = fahrzeuge_aus_tunes(tunes)
    karte = dict(karte)
    verknuepft = {json.dumps(e["ref"], sort_keys=True) for e in karte.values() if "ref" in e}
    frei = {}
    for v in bestand:
        if json.dumps(ref(v), sort_keys=True) not in verknuepft:
            frei.setdefault((v["category"], wortmenge(v["brand"], v["model"], v["year"])), []).append(v)

    kandidaten = []
    for schluessel in sorted(tf, key=lambda k: (tf[k]["category"], tf[k]["brand"].lower(), tf[k]["model"].lower())):
        if schluessel in karte:
            continue
        f = tf[schluessel]
        name = f"{f['brand']} {f['model']}".strip()
        treffer = frei.get((f["category"], wortmenge(garage_marke(f["brand"], bestand), f["model"], f["year"])), [])
        if len(treffer) == 1:
            karte[schluessel] = {"tunerfest": name, "ref": ref(treffer[0])}
            frei[(f["category"], wortmenge(treffer[0]["brand"], treffer[0]["model"], treffer[0]["year"]))] = []
            continue
        kandidaten.append({
            "schluessel": schluessel, "tunerfest": name, "stufe": f["stufe"], "tunes": f["tunes"],
            "drift": f["category"] == "Drift", "nachher": vorbefuellen(f, bestand, laender),
        })
    karte = dict(sorted(karte.items(), key=lambda kv: (kv[0].split("|")[1], kv[1]["tunerfest"].lower(), kv[0])))
    return karte, kandidaten


# --- Automatisch eintragen -------------------------------------------------------

AEHNLICH_AB = 0.72  # wie beim Abgleich von Hand: darueber gilt es als Schreibvariante


def namensschluessel(marke, modell, jahr):
    return " ".join(sorted(wortmenge(marke, modell, jahr)))


def ziffern(marke, modell, jahr):
    """Zahlen im Namen ohne Baujahr: "Evo 2" und "Evo2" -> {"2"}, "M2 CS" -> {"2"}."""
    zahlen = set(re.findall(r"\d+", f"{marke} {modell}"))  # Trennzeichen bleiben: "911 (992)" -> 911, 992
    zahlen.discard(str(jahr))
    return zahlen


def sieht_gleich_aus(n, v):
    """Wirkt v wie eine Schreibvariante von n? Lieber einmal zu oft ja - dann
    bleibt es Kandidat und ein Mensch entscheidet - als eine Dublette.
      - Zahlen: andere Zahlen heissen anderes Fahrzeug (M2 CS / M5 CS), ausser
        eine Seite hat nur zusaetzliche (Defender 90, Corvette C8, 911 (992))
      - Woerter: aehnlich sortiert, zusammengeschrieben fast gleich (Gran
        Turismo / GranTurismo) oder ein Name steckt ganz im anderen"""
    zn, zv = ziffern(n["brand"], n["model"], n["year"]), ziffern(v["brand"], v["model"], v["year"])
    if not (zn <= zv or zv <= zn):
        return False
    wn, wv = wortmenge(n["brand"], n["model"], n["year"]), wortmenge(v["brand"], v["model"], v["year"])
    if wn <= wv or wv <= wn:
        return True
    a, b = namensschluessel(n["brand"], n["model"], n["year"]), namensschluessel(v["brand"], v["model"], v["year"])
    if difflib.SequenceMatcher(None, a, b).ratio() >= AEHNLICH_AB:
        return True
    an, av = normal(f"{n['brand']}{n['model']}"), normal(f"{v['brand']}{v['model']}")
    return difflib.SequenceMatcher(None, an, av).ratio() >= AEHNLICH_AB


def aehnliches(nachher, bestand):
    """Garage-Fahrzeug derselben Kategorie, das wie eine Schreibvariante aussieht."""
    for v in bestand:
        if v["category"] == nachher["category"] and sieht_gleich_aus(nachher, v):
            return v
    return None


def auto_hindernis(k, bestand, jahr_jetzt):
    """None, wenn der Kandidat automatisch eingetragen werden darf, sonst der Grund."""
    n = k["nachher"]
    if k["drift"]:
        return "Drift"
    if not isinstance(n["year"], int):
        return "Baujahr fehlt"
    if not n["country"]:
        return "Land unbekannt"
    if n["brand"] not in {v["brand"] for v in bestand}:
        return "neue Marke"
    try:
        vs.pruefe_fahrzeug(n, None, bestand, jahr_jetzt)
    except vs.Abgelehnt as fehler:
        return str(fehler)
    v = aehnliches(n, bestand)
    if v:
        return f"ähnlich: {v['brand']} {v['model']} ({v['year']})"
    return None


def auto_eintragen(text, karte, kandidaten, jahr_jetzt):
    """Traegt eindeutige Kandidaten in vehicles.json (Text) und die
    Zuordnungsliste ein. Gibt (text, karte, rest, eingetragen) zurueck."""
    bestand = json.loads(text)
    karte = dict(karte)
    rest, eingetragen = [], []
    for k in kandidaten:
        if auto_hindernis(k, bestand, jahr_jetzt) is None:
            try:
                text = vs.anwenden(text, {"aktion": "neu", "nachher": k["nachher"]})
            except vs.Abgelehnt:
                rest.append(k)
                continue
            bestand.append(k["nachher"])
            karte[k["schluessel"]] = {"tunerfest": k["tunerfest"], "ref": ref(k["nachher"])}
            eingetragen.append(k)
        else:
            rest.append(k)
    karte = dict(sorted(karte.items(), key=lambda kv: (kv[0].split("|")[1], kv[1]["tunerfest"].lower(), kv[0])))
    return text, karte, rest, eingetragen


def neu_meldung(eingetragen, kategorien, i18n_de):
    """Discord-Nachricht (Art NEU) fuer automatisch eingetragene Fahrzeuge -
    dasselbe Embed wie bei uebernommenen Vorschlaegen, hoechstens 10."""
    if not eingetragen:
        return None
    embeds = []
    for k in eingetragen[:10]:
        v = {"aktion": "neu", "nachher": k["nachher"], "von": "TunerFest (automatisch)", "hinweis": ""}
        embeds.extend(vs.discord_meldung(v, "", kategorien, i18n_de)["embeds"])
    if len(eingetragen) > 10:
        embeds[-1] = {"title": f"… und {len(eingetragen) - 9} weitere", "color": 0xFFFFFF}
    return {"username": "ZENdomizer Fahrzeugliste", "allowed_mentions": {"parse": []}, "embeds": embeds}


# --- Discord-Meldung zu neuen Kandidaten ----------------------------------------

MAX_ZEILEN = 20
STUFEN = {"meta": "Meta", "contenders": "Contender", "viable": "Viable"}


def md(text):
    # wie vorschlag.md: Markdown-Zeichen entschaerfen
    return re.sub(r"([\\*_~`|>\[\]()#-])", r"\\\1", str(text))


def kandidaten_meldung(neue, garage_url):
    """Webhook-Nachricht fuer Kandidaten, die seit dem letzten Lauf neu sind.
    None, wenn es keine gibt - Wegfallen (erledigt) wird nicht gemeldet."""
    if not neue:
        return None
    zeilen = []
    for k in neue[:MAX_ZEILEN]:
        n = k["nachher"]
        teile = [f"**{md(n['brand'])} {md(n['model'])}**", md(n["category"]),
                 str(n["year"]) if n["year"] else "Jahr fehlt"]
        if STUFEN.get(k["stufe"]):
            teile.append(STUFEN[k["stufe"]])
        if k["drift"]:
            teile.append("Drift – erst Lenkung testen")
        zeilen.append("• " + " · ".join(teile))
    if len(neue) > MAX_ZEILEN:
        zeilen.append(f"… und {len(neue) - MAX_ZEILEN} weitere")
    embed = {
        "title": f"🔎 Noch nicht in der Garage ({len(neue)})",
        "description": "\n".join(zeilen)[:4096],
        "color": 0xFFD700,
        "fields": [{"name": "Zu tun", "value": "In der Garage prüfen, Baujahr und Ära kontrollieren, eintragen.", "inline": False}],
    }
    if garage_url:
        embed["url"] = garage_url
    return {"username": "ZENdomizer Fahrzeugliste", "allowed_mentions": {"parse": []}, "embeds": [embed]}


def als_text(objekt):
    return json.dumps(objekt, ensure_ascii=False, indent=2) + "\n"


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--quelle", help="gespeicherte Sanity-Antwort statt Abfrage (Tests)")
    ap.add_argument("--repo", default=str(HIER_REPO))
    ap.add_argument("--meldung-out", help="Discord-Nachricht (JSON) fuer neu hinzugekommene Kandidaten")
    ap.add_argument("--garage-url", default="")
    ap.add_argument("--auto", action="store_true", help="eindeutige Kandidaten direkt eintragen")
    ap.add_argument("--neu-out", help="Discord-Nachricht (JSON) fuer automatisch eingetragene Fahrzeuge")
    ap.add_argument("--commit-msg-out", help="Commit-Nachricht schreiben")
    ap.add_argument("--stoerung-out", help="Grund schreiben, wenn TunerFest unbrauchbar antwortet")
    args = ap.parse_args(argv)
    repo = pathlib.Path(args.repo)

    bestand = json.loads((repo / "cars" / "vehicles.json").read_text(encoding="utf-8"))
    karte = json.loads((repo / "cars" / "tunerfest-map.json").read_text(encoding="utf-8"))
    i18n = json.loads((repo / "translations" / "i18n.json").read_text(encoding="utf-8"))
    laender = {k[len("country_"):] for k in i18n.get("de", {}) if k.startswith("country_")}

    try:
        neue_karte, kandidaten = abgleich(lade_tunes(args.quelle), bestand, karte, laender)
    except Unbrauchbar as fehler:
        print(f"::error::{fehler}", file=sys.stderr)
        if args.stoerung_out:
            pathlib.Path(args.stoerung_out).write_text(f"{fehler}\n", encoding="utf-8")
        return 2

    eingetragen = []
    if args.auto:
        text_alt = (repo / "cars" / "vehicles.json").read_text(encoding="utf-8")
        jahr_jetzt = datetime.datetime.now(datetime.timezone.utc).year
        text_neu, neue_karte, kandidaten, eingetragen = auto_eintragen(text_alt, neue_karte, kandidaten, jahr_jetzt)
        if eingetragen:
            (repo / "cars" / "vehicles.json").write_text(text_neu, encoding="utf-8")

    (repo / "cars" / "tunerfest-map.json").write_text(als_text(neue_karte), encoding="utf-8")
    pfad = repo / "cars" / "tunerfest-kandidaten.json"
    alt = json.loads(pfad.read_text(encoding="utf-8")) if pfad.exists() else {}
    stand = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
    # Stand nur erneuern, wenn sich die Liste aendert - sonst entstuende jede
    # Woche ein Commit ohne Inhalt.
    if alt.get("kandidaten") == kandidaten:
        stand = alt.get("stand", stand)
    pfad.write_text(als_text({"stand": stand, "kandidaten": kandidaten}), encoding="utf-8")

    if args.meldung_out:
        bekannt = {k.get("schluessel") for k in alt.get("kandidaten", [])}
        meldung = kandidaten_meldung([k for k in kandidaten if k["schluessel"] not in bekannt], args.garage_url)
        ausgabe = pathlib.Path(args.meldung_out)
        if meldung:
            ausgabe.write_text(json.dumps(meldung, ensure_ascii=False), encoding="utf-8")
        elif ausgabe.exists():
            ausgabe.unlink()

    if args.neu_out:
        ausgabe = pathlib.Path(args.neu_out)
        kategorien = json.loads((repo / "fahrzeuge-worker" / "src" / "kategorien.json").read_text(encoding="utf-8"))
        meldung = neu_meldung(eingetragen, kategorien, i18n.get("de", {}))
        if meldung:
            ausgabe.write_text(json.dumps(meldung, ensure_ascii=False), encoding="utf-8")
        elif ausgabe.exists():
            ausgabe.unlink()

    neu_verknuepft = len(neue_karte) - len(karte) - len(eingetragen)
    zeile = f"TunerFest-Abgleich: {len(kandidaten)} Kandidaten"
    if eingetragen:
        zeile += f", {len(eingetragen)} automatisch eingetragen"
    if args.commit_msg_out:
        rumpf = [f"- {k['nachher']['brand']} {k['nachher']['model']} ({k['nachher']['year']}, {k['nachher']['category']})"
                 for k in eingetragen]
        pathlib.Path(args.commit_msg_out).write_text(zeile + ("\n\n" + "\n".join(rumpf) if rumpf else "") + "\n", encoding="utf-8")
    print(f"Kandidaten: {len(kandidaten)} (davon Drift: {sum(k['drift'] for k in kandidaten)}), "
          f"automatisch verknuepft: {neu_verknuepft}, automatisch eingetragen: {len(eingetragen)}")
    for k in eingetragen:
        n = k["nachher"]
        print(f"  eingetragen: {n['brand']} {n['model']} ({n['year']}, {n['category']})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
