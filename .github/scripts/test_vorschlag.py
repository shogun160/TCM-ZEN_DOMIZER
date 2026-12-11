"""Tests fuer vorschlag.py:  python3 -m unittest discover -s .github/scripts"""

import copy
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import vorschlag as vs  # noqa: E402

HIER = pathlib.Path(__file__).parent
FIXTURE = (HIER / "fixtures" / "vehicles.json").read_text(encoding="utf-8")
ECHT = (HIER.parent.parent / "cars" / "vehicles.json").read_text(encoding="utf-8")
SECRET = "test-secret"
JAHR = 2026

CITROEN_VORHER = {
    "category": "Rally", "bike": False, "brand": "Citroën", "model": "C3 Racing ",
    "year": 2017, "country": "france", "era": "modern", "top_tier": False,
}


def fahrzeug(**abweichung):
    basis = {
        "category": "Hypercar", "bike": False, "brand": "Audi", "model": "R8 V10 Plus",
        "year": 2016, "country": "germany", "era": "modern", "top_tier": True,
    }
    basis.update(abweichung)
    return {f: basis[f] for f in vs.FELDER}


def vorschlag(aktion="neu", nachher=None, vorher=None, signieren=True, **extra):
    v = {
        "aktion": aktion,
        "nachher": nachher if nachher is not None else fahrzeug(),
        "von": "Testfahrer",
        "hinweis": "",
        "erstellt": "2026-12-10T20:15:00Z",
        "kennung": "a1b2c3d4e5f60718",
    }
    if vorher is not None:
        v["vorher"] = vorher
    v.update(extra)
    v["signatur"] = vs.signatur_fuer(v, SECRET) if signieren else "falsch"
    return v


def ignorieren_vorschlag(schluessel="d1|Drift", hinweis="Lenkung blockiert bei sensitiven Lenkungseinstellungen",
                         ohne_tunerfest=False, **extra):
    v = {"aktion": "ignorieren", "von": "Testfahrer", "hinweis": hinweis,
         "erstellt": "2026-12-10T20:15:00Z", "kennung": "a1b2c3d4e5f60718"}
    if not ohne_tunerfest:
        v["tunerfest"] = {"schluessel": schluessel, "name": "Mazda RX7"}
    v.update(extra)
    v["signatur"] = vs.signatur_fuer(v, SECRET)
    return v


def pruefen_und_anwenden(v, text=FIXTURE, gesperrt=frozenset()):
    vs.pruefe_vorschlag(v, json.loads(text), set(gesperrt), SECRET, JAHR)
    return vs.anwenden(text, v)


class Signatur(unittest.TestCase):
    def test_gueltig(self):
        pruefen_und_anwenden(vorschlag())

    def test_falsch(self):
        with self.assertRaisesRegex(vs.Abgelehnt, "Signatur"):
            pruefen_und_anwenden(vorschlag(signieren=False))

    def test_nach_signieren_veraendert(self):
        v = vorschlag()
        v["nachher"]["year"] = 2017
        with self.assertRaisesRegex(vs.Abgelehnt, "Signatur"):
            pruefen_und_anwenden(v)

    def test_kanonische_form_fest(self):
        # Diese Form muss der Worker byte-gleich erzeugen (JSON.stringify mit
        # rekursiv sortierten Schluesseln). Aendert sich das, bricht die Signatur.
        v = {"b": {"z": 1, "a": "é"}, "a": True, "signatur": "x"}
        self.assertEqual(vs.kanonisch(v), '{"a":true,"b":{"a":"é","z":1}}')

    def test_gemeinsame_fixture_mit_worker(self):
        # fixtures/signatur.json prueft auch der Worker (fahrzeuge-worker/test/
        # vorschlag.test.js). Weichen beide Seiten ab, lehnt die Action jeden
        # Vorschlag mit "Signatur ungueltig" ab.
        fx = json.loads((HIER / "fixtures" / "signatur.json").read_text(encoding="utf-8"))
        self.assertEqual(vs.kanonisch(fx["vorschlag"]), fx["kanonisch"])
        vs.pruefe_signatur(fx["vorschlag"], fx["secret"])

    def test_ohne_secret_harter_fehler(self):
        with self.assertRaises(RuntimeError):
            vs.pruefe_signatur(vorschlag(), "")


class Torregeln(unittest.TestCase):
    def test_loeschen_verboten(self):
        with self.assertRaisesRegex(vs.Abgelehnt, "nicht erlaubt"):
            pruefen_und_anwenden(vorschlag(aktion="loeschen", vorher=CITROEN_VORHER))

    def test_unbekanntes_feld(self):
        with self.assertRaisesRegex(vs.Abgelehnt, "unbekannte Felder"):
            pruefen_und_anwenden(vorschlag(admin=True))

    def test_tunerfest_herkunft_erlaubt(self):
        tf = {"schluessel": "7fad28db-7aed|Hypercar", "name": "Audi R8 V10 Plus"}
        pruefen_und_anwenden(vorschlag(tunerfest=tf))

    def test_tunerfest_regeln(self):
        faelle = [
            ({"schluessel": "x|Hypercar", "name": "A"}, "aendern", "nur bei neuen"),
            ({"schluessel": "x|Boot", "name": "A"}, "neu", "ungültiges Format"),
            ({"schluessel": "x y|Hypercar", "name": "A"}, "neu", "ungültiges Format"),
            ({"schluessel": "x|Hypercar"}, "neu", "genau schluessel und name"),
            ({"schluessel": "x|Hypercar", "name": "A", "ref": {}}, "neu", "genau schluessel und name"),
            ({"schluessel": "x|Hypercar", "name": ""}, "neu", "leer"),
        ]
        for tf, aktion, muster in faelle:
            with self.subTest(tf=tf, aktion=aktion):
                extra = {"vorher": CITROEN_VORHER, "nachher": dict(CITROEN_VORHER, year=2018)} if aktion == "aendern" else {}
                with self.assertRaisesRegex(vs.Abgelehnt, muster):
                    pruefen_und_anwenden(vorschlag(aktion=aktion, tunerfest=tf, **extra))

    def test_ignorieren_drift(self):
        v = ignorieren_vorschlag()
        vs.pruefe_vorschlag(v, json.loads(FIXTURE), set(), SECRET, JAHR)

    def test_ignorieren_regeln(self):
        faelle = [
            (ignorieren_vorschlag(schluessel="x|Hypercar"), "nur bei Drift"),
            (ignorieren_vorschlag(hinweis=""), "Begründung"),
            (ignorieren_vorschlag(nachher=fahrzeug()), "kein Fahrzeug"),
            (ignorieren_vorschlag(ohne_tunerfest=True), "TunerFest-Kandidaten"),
        ]
        for v, muster in faelle:
            with self.subTest(muster=muster):
                with self.assertRaisesRegex(vs.Abgelehnt, muster):
                    vs.pruefe_vorschlag(v, json.loads(FIXTURE), set(), SECRET, JAHR)

    def test_neu_ohne_fahrzeug(self):
        v = vorschlag()
        del v["nachher"]
        v["signatur"] = vs.signatur_fuer(v, SECRET)
        with self.assertRaisesRegex(vs.Abgelehnt, "fehlende"):
            vs.pruefe_vorschlag(v, json.loads(FIXTURE), set(), SECRET, JAHR)

    def test_gesperrt(self):
        with self.assertRaisesRegex(vs.Abgelehnt, "gesperrt"):
            pruefen_und_anwenden(vorschlag(), gesperrt={"a1b2c3d4e5f60718"})

    def test_sperrliste_kommentare(self):
        text = "# Kopf\n\nA1B2C3D4E5F60718  # Spam\n  0011223344556677\n"
        self.assertEqual(vs.lade_sperrliste(text), {"a1b2c3d4e5f60718", "0011223344556677"})


class Feldregeln(unittest.TestCase):
    def abgelehnt(self, muster, **feld):
        with self.assertRaisesRegex(vs.Abgelehnt, muster):
            pruefen_und_anwenden(vorschlag(nachher=fahrzeug(**feld)))

    def test_kategorie(self):
        self.abgelehnt("Kategorie", category="Boot")

    def test_land(self):
        self.abgelehnt("Land", country="spain")

    def test_aera(self):
        self.abgelehnt("Ära", era="retro")

    def test_jahr(self):
        self.abgelehnt("Jahr", year=1850)
        self.abgelehnt("Jahr", year=JAHR + 2)
        self.abgelehnt("Jahr", year="2016")

    def test_bool(self):
        self.abgelehnt("ja/nein", top_tier="ja")

    def test_leerzeichen_am_rand(self):
        self.abgelehnt("Leerzeichen", model="R8 ")

    def test_steuer_und_formatzeichen(self):
        self.abgelehnt("Steuerzeichen", model="R8\u0007")
        self.abgelehnt("Steuerzeichen", model="R8​")

    def test_laenge(self):
        self.abgelehnt("zu lang", model="x" * 81)

    def test_marke_andere_schreibweise(self):
        self.abgelehnt("Schreibweise", brand="AUDI")

    def test_sonderzeichen_erlaubt(self):
        pruefen_und_anwenden(vorschlag(nachher=fahrzeug(brand="Jeep®", model="Grand Cherokee SRT8®", country="usa")))

    def test_neue_marke_erlaubt(self):
        pruefen_und_anwenden(vorschlag(nachher=fahrzeug(brand="Pagani", model="Utopia", country="italy")))

    def test_feldreihenfolge(self):
        n = fahrzeug()
        umgedreht = dict(reversed(list(n.items())))
        with self.assertRaisesRegex(vs.Abgelehnt, "Reihenfolge"):
            pruefen_und_anwenden(vorschlag(nachher=umgedreht))


class Neu(unittest.TestCase):
    def test_wird_angehaengt_rest_byte_gleich(self):
        neu = pruefen_und_anwenden(vorschlag(nachher=fahrzeug(brand="Citroën", model="DS 21", category="Rally", country="france", era="classic", year=1968, top_tier=False)))
        ende_alt = FIXTURE.rindex("}") + 1
        self.assertTrue(neu.startswith(FIXTURE[:ende_alt]))
        self.assertTrue(neu.endswith("\n  }\n]\n"))
        self.assertIn('"brand": "Citroën"', neu)            # neuer Eintrag direkt geschrieben
        self.assertIn('"brand": "Citro\\u00ebn"', neu)      # Altbestand bleibt escaped
        self.assertEqual(len(json.loads(neu)), 5)

    def test_dublette_gleiche_kategorie(self):
        with self.assertRaisesRegex(vs.Abgelehnt, "gibt es in der Kategorie"):
            pruefen_und_anwenden(vorschlag(nachher=fahrzeug(category="Hypercar", brand="Audi", model="rs 5  coupé", year=2018)))

    def test_andere_kategorie_erlaubt(self):
        pruefen_und_anwenden(vorschlag(nachher=fahrzeug(category="Rally", brand="Audi", model="RS 5 Coupé", year=2018)))

    def test_sonderedition_erlaubt(self):
        pruefen_und_anwenden(vorschlag(nachher=fahrzeug(category="Hypercar", brand="Audi", model="RS 5 Coupé Red Bull Ed.", year=2018)))

    def test_neu_mit_vorher_verboten(self):
        with self.assertRaisesRegex(vs.Abgelehnt, "kein „vorher“"):
            pruefen_und_anwenden(vorschlag(vorher=CITROEN_VORHER))


class Aendern(unittest.TestCase):
    def test_an_gleicher_stelle_rest_byte_gleich(self):
        nachher = dict(CITROEN_VORHER, model="C3 Racing")
        neu = pruefen_und_anwenden(vorschlag("aendern", nachher=nachher, vorher=CITROEN_VORHER))
        alt_spannen = vs.eintraege_mit_spannen(FIXTURE)
        start, ende, _ = alt_spannen[0]
        self.assertEqual(neu[:start], FIXTURE[:start])
        self.assertEqual(neu[start + (len(neu) - len(FIXTURE)) + (ende - start):], FIXTURE[ende:])
        daten = json.loads(neu)
        self.assertEqual(daten[0]["model"], "C3 Racing")
        self.assertEqual(daten[1:], json.loads(FIXTURE)[1:])

    def test_unveraenderte_felder_behalten_schreibweise(self):
        # Nur das Jahr aendert sich - die escapte Marke bleibt byte-genau,
        # der Diff ist genau eine Zeile.
        neu = pruefen_und_anwenden(vorschlag("aendern", nachher=dict(CITROEN_VORHER, year=2018), vorher=CITROEN_VORHER))
        self.assertIn('"brand": "Citro\\u00ebn"', neu)
        geaendert = [(a, b) for a, b in zip(FIXTURE.split("\n"), neu.split("\n")) if a != b]
        self.assertEqual(geaendert, [('    "year": 2017,', '    "year": 2018,')])

    def test_letztes_feld_ohne_komma(self):
        neu = pruefen_und_anwenden(vorschlag("aendern", nachher=dict(CITROEN_VORHER, top_tier=True), vorher=CITROEN_VORHER))
        self.assertIn('    "top_tier": true\n  },', neu)
        json.loads(neu)

    def test_unveraenderte_altfelder_nicht_bemaengelt(self):
        # "C3 Racing " hat ein Leerzeichen am Ende; wer nur das Jahr korrigiert,
        # soll dafuer nicht abgelehnt werden.
        nachher = dict(CITROEN_VORHER, year=2018)
        pruefen_und_anwenden(vorschlag("aendern", nachher=nachher, vorher=CITROEN_VORHER))

    def test_modell_als_zahl_bleibt_zahl(self):
        vorher = {"category": "Street Tier 1", "bike": False, "brand": "Abarth", "model": 500,
                  "year": 2008, "country": "italy", "era": "modern", "top_tier": False}
        neu = pruefen_und_anwenden(vorschlag("aendern", nachher=dict(vorher, top_tier=True), vorher=vorher))
        self.assertIn('"model": 500,', neu)

    def test_vorher_nicht_gefunden(self):
        vorher = dict(CITROEN_VORHER, year=1999)
        with self.assertRaisesRegex(vs.Abgelehnt, "inzwischen geändert"):
            pruefen_und_anwenden(vorschlag("aendern", nachher=dict(vorher, year=2000), vorher=vorher))

    def test_vorher_mehrfach(self):
        doppelt = FIXTURE.replace("\n]\n", ",\n  " + vs.formatiere_eintrag(CITROEN_VORHER) + "\n]\n")
        nachher = dict(CITROEN_VORHER, year=2018)
        with self.assertRaisesRegex(vs.Abgelehnt, "mehrfach"):
            pruefen_und_anwenden(vorschlag("aendern", nachher=nachher, vorher=CITROEN_VORHER), text=doppelt)

    def test_ohne_aenderung(self):
        with self.assertRaisesRegex(vs.Abgelehnt, "ändert nichts"):
            pruefen_und_anwenden(vorschlag("aendern", nachher=CITROEN_VORHER, vorher=CITROEN_VORHER))

    def test_aendern_zu_dublette(self):
        nachher = dict(CITROEN_VORHER, category="Hypercar", brand="Audi", model="RS 5 Coupé", year=2018)
        with self.assertRaisesRegex(vs.Abgelehnt, "gibt es in der Kategorie"):
            pruefen_und_anwenden(vorschlag("aendern", nachher=nachher, vorher=CITROEN_VORHER))


class DiscordMeldung(unittest.TestCase):
    KAT = json.loads((HIER.parent.parent / "fahrzeuge-worker" / "src" / "kategorien.json").read_text(encoding="utf-8"))
    I18N = json.loads((HIER.parent.parent / "translations" / "i18n.json").read_text(encoding="utf-8"))["de"]

    def meldung(self, v):
        return vs.discord_meldung(v, "https://github.com/x/pull/7", self.KAT, self.I18N)

    def test_neu(self):
        m = self.meldung(vorschlag(nachher=fahrzeug(top_tier=True)))
        e = m["embeds"][0]
        self.assertEqual(e["title"], "🆕 Neues Fahrzeug")
        self.assertEqual(e["description"], "**Audi R8 V10 Plus** · Hypercar")
        self.assertEqual(e["color"], int(self.KAT["Hypercar"]["akzent"][1:], 16))
        self.assertEqual(e["url"], "https://github.com/x/pull/7")
        self.assertEqual(e["footer"]["text"], "von Testfahrer")
        werte = {f["name"]: f["value"] for f in e["fields"]}
        self.assertEqual(werte["Land"], "Deutschland")
        self.assertEqual(werte["Ära"], "Modern")
        self.assertIn("Top Tier", werte["Extras"])

    def test_aendern_zeigt_nur_geaenderte_felder(self):
        m = self.meldung(vorschlag("aendern", nachher=dict(CITROEN_VORHER, year=2018), vorher=CITROEN_VORHER))
        e = m["embeds"][0]
        self.assertEqual(e["title"], "✏️ Fahrzeug geändert")
        self.assertEqual([f["value"] for f in e["fields"]], ["**Jahr:** 2017 → 2018"])

    def test_keine_erwaehnungen_und_kein_markdown_aus_nutzertext(self):
        v = vorschlag(nachher=fahrzeug(model="@everyone [klick](https://boese.example) **fett**"))
        m = self.meldung(v)
        self.assertEqual(m["allowed_mentions"], {"parse": []})
        d = m["embeds"][0]["description"]
        self.assertIn("\\[klick\\]\\(https://boese.example\\)", d)
        self.assertIn("\\*\\*fett\\*\\*", d)

    def test_unbekannte_kategorie_weiss(self):
        m = vs.discord_meldung(vorschlag(nachher=fahrzeug()), "", {}, {})
        self.assertEqual(m["embeds"][0]["color"], 0xFFFFFF)
        self.assertNotIn("url", m["embeds"][0])

    def test_kategorien_json_deckt_bestand_ab(self):
        bestand = json.loads(ECHT)
        self.assertEqual({v["category"] for v in bestand} - set(self.KAT), set())

    def test_cli_schreibt_meldung(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = pathlib.Path(tmp)
            (tmp / "vehicles.json").write_text(FIXTURE, encoding="utf-8")
            (tmp / "sperre.txt").write_text("", encoding="utf-8")
            (tmp / "v.json").write_text(json.dumps(vorschlag(), ensure_ascii=False), encoding="utf-8")
            res = subprocess.run(
                [sys.executable, str(HIER / "vorschlag.py"), "--vorschlag", str(tmp / "v.json"), "--vehicles", str(tmp / "vehicles.json"),
                 "--sperrliste", str(tmp / "sperre.txt"), "--commit-msg-out", str(tmp / "m"), "--fehler-out", str(tmp / "f"),
                 "--discord-out", str(tmp / "d.json"), "--pr-url", "https://github.com/x/pull/1"],
                env=dict(os.environ, VORSCHLAG_SECRET=SECRET), capture_output=True, text=True)
            self.assertEqual(res.returncode, 0, res.stderr)
            self.assertEqual(json.loads((tmp / "d.json").read_text(encoding="utf-8"))["embeds"][0]["url"], "https://github.com/x/pull/1")


class EchteDatei(unittest.TestCase):
    def test_spannen_decken_alle_eintraege(self):
        spannen = vs.eintraege_mit_spannen(ECHT)
        self.assertEqual([obj for _, _, obj in spannen], json.loads(ECHT))

    def test_formatierung_wie_original(self):
        # Ein Eintrag ohne Sonderzeichen sieht nach formatiere_eintrag genauso aus wie im Original.
        for start, ende, obj in vs.eintraege_mit_spannen(ECHT):
            original = ECHT[start:ende]
            if original.isascii() and "\\u" not in original:
                self.assertEqual(vs.formatiere_eintrag(obj), original)

    def test_neu_auf_echter_datei(self):
        neu = pruefen_und_anwenden(vorschlag(nachher=fahrzeug(model="Testwagen Ü")), text=ECHT)
        ende_alt = ECHT.rindex("}") + 1
        self.assertTrue(neu.startswith(ECHT[:ende_alt]))
        self.assertEqual(len(json.loads(neu)), len(json.loads(ECHT)) + 1)


class Kommandozeile(unittest.TestCase):
    def lauf(self, v, karte=None):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = pathlib.Path(tmp)
            (tmp / "vehicles.json").write_text(FIXTURE, encoding="utf-8")
            (tmp / "sperre.txt").write_text("# leer\n", encoding="utf-8")
            (tmp / "v.json").write_text(json.dumps(v, ensure_ascii=False), encoding="utf-8")
            extra = []
            if karte is not None:
                (tmp / "map.json").write_text(karte, encoding="utf-8")
                extra = ["--tunerfest-map", str(tmp / "map.json")]
            res = subprocess.run(
                [sys.executable, str(HIER / "vorschlag.py"),
                 "--vorschlag", str(tmp / "v.json"), "--vehicles", str(tmp / "vehicles.json"),
                 "--sperrliste", str(tmp / "sperre.txt"),
                 "--commit-msg-out", str(tmp / "msg.txt"), "--fehler-out", str(tmp / "fehler.txt"), *extra],
                env=dict(os.environ, VORSCHLAG_SECRET=SECRET), capture_output=True, text=True)
            dateien = {p.name: p.read_text(encoding="utf-8") for p in tmp.iterdir()}
            return res.returncode, dateien

    def test_kandidat_landet_in_zuordnungsliste(self):
        tf = {"schluessel": "abc|Hypercar", "name": "Audi R8 V10 Plus"}
        code, d = self.lauf(vorschlag(tunerfest=tf), karte="{}\n")
        self.assertEqual(code, 0, d.get("fehler.txt"))
        self.assertEqual(json.loads(d["map.json"])["abc|Hypercar"]["ref"]["model"], "R8 V10 Plus")

    def test_ignorieren_aendert_nur_zuordnungsliste(self):
        code, d = self.lauf(ignorieren_vorschlag(), karte="{}\n")
        self.assertEqual(code, 0, d.get("fehler.txt"))
        self.assertEqual(d["vehicles.json"], FIXTURE)
        self.assertEqual(json.loads(d["map.json"])["d1|Drift"],
                         {"tunerfest": "Mazda RX7", "ignore": "Lenkung blockiert bei sensitiven Lenkungseinstellungen – von Testfahrer"})
        self.assertTrue(d["msg.txt"].startswith("Fahrzeugliste: Drift-Kandidat nicht übernommen Mazda RX7 – von Testfahrer"))

    def test_ignorieren_schon_zugeordnet(self):
        karte = json.dumps({"d1|Drift": {"tunerfest": "Mazda RX7", "ignore": "x"}}, ensure_ascii=False, indent=2) + "\n"
        code, d = self.lauf(ignorieren_vorschlag(), karte=karte)
        self.assertEqual(code, 1)
        self.assertEqual(d["map.json"], karte)

    def test_ignorieren_ohne_zuordnungsliste_ist_programmfehler(self):
        code, _ = self.lauf(ignorieren_vorschlag())
        self.assertEqual(code, 2)

    def test_kandidat_schon_zugeordnet_laesst_alles_unveraendert(self):
        tf = {"schluessel": "abc|Hypercar", "name": "X"}
        karte = json.dumps({"abc|Hypercar": {"tunerfest": "X", "ignore": "Grund"}}, ensure_ascii=False, indent=2) + "\n"
        code, d = self.lauf(vorschlag(tunerfest=tf), karte=karte)
        self.assertEqual(code, 1)
        self.assertEqual(d["vehicles.json"], FIXTURE)
        self.assertEqual(d["map.json"], karte)
        self.assertIn("inzwischen zugeordnet", d["fehler.txt"])

    def test_erfolg(self):
        code, d = self.lauf(vorschlag())
        self.assertEqual(code, 0)
        self.assertTrue(d["msg.txt"].startswith("Fahrzeugliste: neu Audi R8 V10 Plus (2016, Hypercar) – von Testfahrer"))
        self.assertNotEqual(d["vehicles.json"], FIXTURE)

    def test_ablehnung_laesst_datei_unveraendert(self):
        code, d = self.lauf(vorschlag(signieren=False))
        self.assertEqual(code, 1)
        self.assertIn("Signatur", d["fehler.txt"])
        self.assertEqual(d["vehicles.json"], FIXTURE)
        self.assertNotIn("msg.txt", d)

    def test_kaputtes_json(self):
        code, d = self.lauf("kein objekt")
        self.assertEqual(code, 1)


class TunerfestVerweise(unittest.TestCase):
    """Verweise in cars/tunerfest-map.json folgen Aenderungen aus der Garage."""

    def karte(self, *refs):
        return json.dumps({f"id{k}|Hypercar": {"tunerfest": f"TF {k}", "ref": r} for k, r in enumerate(refs)},
                          ensure_ascii=False, indent=2) + "\n"

    @staticmethod
    def ref(v):
        return {f: v[f] for f in vs.VERWEIS_FELDER}

    def test_umbenennung_wird_nachgezogen(self):
        vorher = fahrzeug()
        nachher = fahrzeug(model="R8 V10 Performance")
        neu = vs.verweise_nachziehen(self.karte(self.ref(vorher), self.ref(fahrzeug(brand="Bugatti"))), vorher, nachher)
        karte = json.loads(neu)
        self.assertEqual(karte["id0|Hypercar"]["ref"], self.ref(nachher))
        self.assertEqual(karte["id1|Hypercar"]["ref"]["brand"], "Bugatti")

    def test_mehrere_verweise_auf_dasselbe_fahrzeug(self):
        vorher = fahrzeug()
        nachher = fahrzeug(year=2017)
        karte = json.loads(vs.verweise_nachziehen(self.karte(self.ref(vorher), self.ref(vorher)), vorher, nachher))
        self.assertTrue(all(e["ref"]["year"] == 2017 for e in karte.values()))

    def test_kategoriewechsel_wird_nachgezogen(self):
        vorher = fahrzeug()
        nachher = fahrzeug(category="Racing")
        karte = json.loads(vs.verweise_nachziehen(self.karte(self.ref(vorher)), vorher, nachher))
        self.assertEqual(karte["id0|Hypercar"]["ref"]["category"], "Racing")

    def test_nur_top_tier_geaendert_laesst_datei_unberuehrt(self):
        vorher = fahrzeug()
        nachher = fahrzeug(top_tier=False)
        self.assertIsNone(vs.verweise_nachziehen(self.karte(self.ref(vorher)), vorher, nachher))

    def test_ohne_treffer_unberuehrt(self):
        vorher = fahrzeug()
        nachher = fahrzeug(model="X")
        self.assertIsNone(vs.verweise_nachziehen(self.karte(self.ref(fahrzeug(brand="Bugatti"))), vorher, nachher))

    def test_ignore_eintraege_bleiben(self):
        vorher = fahrzeug()
        text = json.dumps({"a|Drift": {"tunerfest": "X", "ignore": "Drift – ungeprüft"},
                           "b|Hypercar": {"tunerfest": "Y", "ref": self.ref(vorher)}}, ensure_ascii=False, indent=2) + "\n"
        karte = json.loads(vs.verweise_nachziehen(text, vorher, fahrzeug(model="Z")))
        self.assertEqual(karte["a|Drift"], {"tunerfest": "X", "ignore": "Drift – ungeprüft"})

    def test_kandidat_wird_eingetragen(self):
        nachher = fahrzeug(model="Neu von TF")
        tf = {"schluessel": "abc-1|Hypercar", "name": "Audi Neu von TF"}
        karte = json.loads(vs.kandidat_eintragen(self.karte(self.ref(fahrzeug())), tf, nachher))
        self.assertEqual(karte["abc-1|Hypercar"], {"tunerfest": "Audi Neu von TF", "ref": self.ref(nachher)})
        self.assertEqual(len(karte), 2)

    def test_kandidat_schon_zugeordnet_wird_abgelehnt(self):
        tf = {"schluessel": "id0|Hypercar", "name": "X"}
        with self.assertRaises(vs.Abgelehnt):
            vs.kandidat_eintragen(self.karte(self.ref(fahrzeug())), tf, fahrzeug(model="Y"))

    def test_kandidat_ohne_bestehende_liste(self):
        karte = json.loads(vs.kandidat_eintragen("", {"schluessel": "a|Hypercar", "name": "X"}, fahrzeug()))
        self.assertEqual(list(karte), ["a|Hypercar"])

    def test_echte_liste_bleibt_formatgleich(self):
        """Neu schreiben aendert an der echten Datei nichts ausser dem Verweis."""
        pfad = HIER.parent.parent / "cars" / "tunerfest-map.json"
        text = pfad.read_text(encoding="utf-8")
        self.assertEqual(json.dumps(json.loads(text), ensure_ascii=False, indent=2) + "\n", text)


if __name__ == "__main__":
    unittest.main()
