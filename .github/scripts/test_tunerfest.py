"""Tests fuer tunerfest.py:  python3 -m unittest discover -s .github/scripts"""

import json
import pathlib
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import tunerfest as tf  # noqa: E402

LAENDER = {"usa", "germany", "england", "uae", "france"}


def tune(vid, model, brand="Ford", category="street_tier_1", year=2020, meta="not_meta",
         typ="car", country="usa", updated="2026-01-01"):
    return {"vehicleId": vid, "model": model, "brand": brand, "category": category, "year": year,
            "meta": meta, "type": typ, "country": country, "updatedAt": updated}


def garage(model, brand="Ford", category="Street Tier 1", year=2020, **rest):
    v = {"category": category, "bike": False, "brand": brand, "model": model, "year": year,
         "country": "usa", "era": "modern", "top_tier": False}
    v.update(rest)
    return v


class Basis(unittest.TestCase):
    def setUp(self):
        p = mock.patch.object(tf, "MIN_FAHRZEUGE", 0)
        p.start()
        self.addCleanup(p.stop)

    def lauf(self, tunes, bestand, karte=None):
        return tf.abgleich(tunes, bestand, karte or {}, LAENDER)


class Bekannt(Basis):
    def test_zugeordnete_id_ist_kein_kandidat(self):
        karte = {"a|Street Tier 1": {"tunerfest": "Ford GT", "ref": tf.ref(garage("GT"))}}
        _, kand = self.lauf([tune("a", "GT")], [garage("GT")], karte)
        self.assertEqual(kand, [])

    def test_ignorierte_id_ist_kein_kandidat(self):
        karte = {"a|Street Tier 1": {"tunerfest": "Ford GT", "ignore": "Grund"}}
        _, kand = self.lauf([tune("a", "GT")], [], karte)
        self.assertEqual(kand, [])

    def test_gleiches_fahrzeug_andere_kategorie_ist_kandidat(self):
        karte = {"a|Street Tier 1": {"tunerfest": "Ford GT", "ref": tf.ref(garage("GT"))}}
        _, kand = self.lauf([tune("a", "GT"), tune("a", "GT", category="racing")], [garage("GT")], karte)
        self.assertEqual([k["schluessel"] for k in kand], ["a|Racing"])

    def test_fremde_kategorien_werden_uebergangen(self):
        _, kand = self.lauf([tune("a", "Jet", category="plane")], [])
        self.assertEqual(kand, [])


class AutomatischVerknuepft(Basis):
    def test_gleiche_wortmenge_wird_verknuepft(self):
        bestand = [garage("Mustang GT Fastback Ed.", year=1967)]
        karte, kand = self.lauf([tune("a", "Mustang Fastback GT Edition", year=1967)], bestand)
        self.assertEqual(kand, [])
        self.assertEqual(karte["a|Street Tier 1"]["ref"], tf.ref(bestand[0]))

    def test_schon_verknuepftes_fahrzeug_wird_nicht_doppelt_vergeben(self):
        bestand = [garage("GT")]
        karte = {"a|Street Tier 1": {"tunerfest": "Ford GT", "ref": tf.ref(bestand[0])}}
        neue, kand = self.lauf([tune("a", "GT"), tune("b", "GT")], bestand, karte)
        self.assertNotIn("b|Street Tier 1", neue)
        self.assertEqual([k["schluessel"] for k in kand], ["b|Street Tier 1"])

    def test_zwei_moegliche_treffer_wird_nicht_geraten(self):
        bestand = [garage("GT", year=2005), garage("GT", year=2017)]
        _, kand = self.lauf([tune("a", "GT", year=2010)], bestand)
        self.assertEqual(len(kand), 1)

    def test_eingabe_karte_bleibt_unveraendert(self):
        karte = {}
        self.lauf([tune("a", "GT")], [garage("GT")], karte)
        self.assertEqual(karte, {})


class Vorbefuellt(Basis):
    def kandidat(self, *tunes, bestand=()):
        _, kand = self.lauf(list(tunes), list(bestand))
        self.assertEqual(len(kand), 1)
        return kand[0]

    def test_felder_in_garage_reihenfolge(self):
        k = self.kandidat(tune("a", "Bronco"))
        self.assertEqual(list(k["nachher"]), ["category", "bike", "brand", "model", "year", "country", "era", "top_tier"])

    def test_meta_und_contender_sind_top_tier(self):
        for stufe, erwartet in (("meta", True), ("contenders", True), ("viable", False), ("not_meta", False), (None, False)):
            with self.subTest(stufe=stufe):
                self.assertIs(self.kandidat(tune("a", "Bronco", meta=stufe))["nachher"]["top_tier"], erwartet)

    def test_stufe_aus_juengstem_tune_mit_stufe(self):
        k = self.kandidat(tune("a", "Bronco", meta="meta", updated="2026-02-01"),
                          tune("a", "Bronco", meta=None, updated="2026-03-01"),
                          tune("a", "Bronco", meta="not_meta", updated="2026-01-01"))
        self.assertEqual(k["stufe"], "meta")
        self.assertEqual(k["tunes"], 3)

    def test_aera_aus_baujahr(self):
        self.assertEqual(self.kandidat(tune("a", "Bronco", year=1999))["nachher"]["era"], "classic")
        self.assertEqual(self.kandidat(tune("a", "Bronco", year=2000))["nachher"]["era"], "modern")
        k = self.kandidat(tune("a", "Bronco", year=None))["nachher"]
        self.assertIsNone(k["year"])
        self.assertIsNone(k["era"])

    def test_land_uebersetzt_oder_leer(self):
        self.assertEqual(self.kandidat(tune("a", "Mini", country="uk"))["nachher"]["country"], "england")
        self.assertEqual(self.kandidat(tune("a", "X", country="united-arab-emirates"))["nachher"]["country"], "uae")
        self.assertIsNone(self.kandidat(tune("a", "X", country="switzerland"))["nachher"]["country"])

    def test_marke_in_garage_schreibweise(self):
        k = self.kandidat(tune("a", "Wrangler Neu", brand="Jeep"), bestand=[garage("Cherokee", brand="Jeep®")])
        self.assertEqual(k["nachher"]["brand"], "Jeep®")
        self.assertEqual(self.kandidat(tune("a", "Comet", brand="Pharz-RC"))["nachher"]["brand"], "PHAZR RC")

    def test_doppelte_marke_im_modell_entfernt(self):
        k = self.kandidat(tune("a", "Dodge Charger `TUSK`", brand="Dodge"))
        self.assertEqual(k["nachher"]["model"], "Charger `TUSK`")
        self.assertEqual(k["tunerfest"], "Dodge Dodge Charger `TUSK`")

    def test_motorrad(self):
        self.assertIs(self.kandidat(tune("a", "Scout", typ="bike"))["nachher"]["bike"], True)

    def test_drift_ist_hinweis(self):
        self.assertIs(self.kandidat(tune("a", "RX7", category="drift"))["drift"], True)
        self.assertIs(self.kandidat(tune("a", "RX7"))["drift"], False)


class Unbrauchbar(unittest.TestCase):
    def test_zu_wenige_fahrzeuge(self):
        with self.assertRaises(tf.Unbrauchbar):
            tf.abgleich([tune("a", "GT")], [], {}, LAENDER)

    def test_antwort_ohne_result(self):
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
            json.dump({"error": "x"}, f)
        with self.assertRaises(tf.Unbrauchbar):
            tf.lade_tunes(f.name)


class Meldung(unittest.TestCase):
    def kandidat(self, schluessel="a|Hypercar", stufe="meta", **n):
        nachher = {"category": "Hypercar", "bike": False, "brand": "Ford", "model": "GT", "year": 2020,
                   "country": "usa", "era": "modern", "top_tier": False}
        nachher.update(n)
        return {"schluessel": schluessel, "tunerfest": "Ford GT", "stufe": stufe,
                "tunes": 1, "drift": nachher["category"] == "Drift", "nachher": nachher}

    def test_keine_neuen_keine_meldung(self):
        self.assertIsNone(tf.kandidaten_meldung([], "https://g"))

    def test_inhalt(self):
        m = tf.kandidaten_meldung([self.kandidat(), self.kandidat("b|Drift", category="Drift", model="RX*7", year=None)],
                                  "https://garage.example/")
        e = m["embeds"][0]
        self.assertEqual(m["allowed_mentions"], {"parse": []})
        self.assertIn("(2)", e["title"])
        self.assertEqual(e["url"], "https://garage.example/")
        self.assertIn("**Ford GT** · Hypercar · 2020 · Meta", e["description"])
        self.assertIn("RX\\*7", e["description"])
        self.assertIn("Jahr fehlt", e["description"])
        self.assertIn("Drift – erst Lenkung testen", e["description"])

    def test_viele_werden_gekuerzt(self):
        m = tf.kandidaten_meldung([self.kandidat(f"{i}|Hypercar") for i in range(25)], "")
        self.assertIn("… und 5 weitere", m["embeds"][0]["description"])
        self.assertNotIn("url", m["embeds"][0])


class Kommandozeile(Basis):
    """Meldung nur fuer seit dem letzten Lauf neu hinzugekommene Kandidaten."""

    def lauf(self, tunes, alte_kandidaten):
        with tempfile.TemporaryDirectory() as tmp:
            repo = pathlib.Path(tmp)
            (repo / "cars").mkdir()
            (repo / "translations").mkdir()
            (repo / "cars" / "vehicles.json").write_text("[]", encoding="utf-8")
            (repo / "cars" / "tunerfest-map.json").write_text("{}", encoding="utf-8")
            (repo / "translations" / "i18n.json").write_text('{"de": {"country_usa": "USA"}}', encoding="utf-8")
            (repo / "cars" / "tunerfest-kandidaten.json").write_text(
                json.dumps({"stand": "x", "kandidaten": [{"schluessel": s} for s in alte_kandidaten]}), encoding="utf-8")
            quelle = repo / "tunes.json"
            quelle.write_text(json.dumps({"result": tunes}), encoding="utf-8")
            ausgabe = repo / "meldung.json"
            code = tf.main(["--quelle", str(quelle), "--repo", str(repo), "--meldung-out", str(ausgabe), "--garage-url", "https://g/"])
            return code, json.loads(ausgabe.read_text(encoding="utf-8")) if ausgabe.exists() else None

    def test_nur_neue_werden_gemeldet(self):
        code, meldung = self.lauf([tune("a", "GT"), tune("b", "Bronco")], alte_kandidaten=["a|Street Tier 1"])
        self.assertEqual(code, 0)
        self.assertIn("(1)", meldung["embeds"][0]["title"])
        self.assertIn("Bronco", meldung["embeds"][0]["description"])

    def test_nichts_neues_keine_datei(self):
        code, meldung = self.lauf([tune("a", "GT")], alte_kandidaten=["a|Street Tier 1"])
        self.assertEqual(code, 0)
        self.assertIsNone(meldung)


class Automatik(unittest.TestCase):
    BESTAND = [garage("GT", category="Street Tier 2", year=2005), garage("Mustang", category="Street Tier 2", year=1967),
               garage("M2", brand="BMW", category="Street Tier 2", year=2023, country="germany"),
               garage("Evo2", brand="Jeep®", category="Rally Raid", year=2012)]

    def kandidat(self, model, brand="Ford", category="Street Tier 2", year=2020, country="usa", drift=False):
        n = {"category": category, "bike": False, "brand": brand, "model": model, "year": year,
             "country": country, "era": tf.aera(year), "top_tier": False}
        return {"schluessel": f"{model}|{category}", "tunerfest": f"{brand} {model}", "stufe": None, "tunes": 1,
                "drift": drift, "nachher": n}

    def hindernis(self, k):
        return tf.auto_hindernis(k, self.BESTAND, 2026)

    def test_eindeutig_ist_frei(self):
        self.assertIsNone(self.hindernis(self.kandidat("Bronco")))
        self.assertIsNone(self.hindernis(self.kandidat("M5 CS", brand="BMW", country="germany")))  # andere Zahl als M2

    def test_hindernisse(self):
        faelle = [
            (self.kandidat("Bronco", drift=True, category="Drift"), "Drift"),
            (self.kandidat("Bronco", year=None), "Baujahr"),
            (self.kandidat("Bronco", country=None), "Land"),
            (self.kandidat("Comet", brand="Pharz-RC"), "neue Marke"),
            (self.kandidat("Bronco "), "Leerzeichen"),
            (self.kandidat("GT Ruby Edition"), "ähnlich"),          # Edition eines vorhandenen
            (self.kandidat("M2 CS", brand="BMW", country="germany"), "ähnlich"),
            (self.kandidat("Evo 2", brand="Jeep®", category="Rally Raid", year=2012), "ähnlich"),
        ]
        for k, muster in faelle:
            with self.subTest(model=k["nachher"]["model"]):
                self.assertIn(muster, self.hindernis(k) or "")

    def test_ziffern(self):
        self.assertEqual(tf.ziffern("Porsche", "911 (992) Carrera 4S", 2020), {"911", "992", "4"})
        self.assertEqual(tf.ziffern("Jeep", "Wrangler Evo 2", 2012), tf.ziffern("Jeep", "Wrangler Evo2", 2012))
        self.assertEqual(tf.ziffern("Pontiac", "Firebird T/A 1977", 1977), set())

    def test_eintragen(self):
        text = json.dumps(self.BESTAND, ensure_ascii=False, indent=2) + "\n"
        kand = [self.kandidat("Bronco"), self.kandidat("GT Ruby Edition"), self.kandidat("RX7", category="Drift", drift=True)]
        neu_text, karte, rest, eingetragen = tf.auto_eintragen(text, {}, kand, 2026)
        self.assertEqual([k["nachher"]["model"] for k in eingetragen], ["Bronco"])
        self.assertEqual([k["nachher"]["model"] for k in rest], ["GT Ruby Edition", "RX7"])
        self.assertEqual(json.loads(neu_text)[-1]["model"], "Bronco")
        self.assertTrue(neu_text.startswith(text[:text.rindex("}") + 1]))  # Bestand byte-gleich, nur angehaengt
        self.assertEqual(karte, {"Bronco|Street Tier 2": {"tunerfest": "Ford Bronco", "ref": tf.ref(kand[0]["nachher"])}})

    def test_zweimal_dasselbe_wird_nicht_doppelt_eingetragen(self):
        text = json.dumps(self.BESTAND, ensure_ascii=False, indent=2) + "\n"
        a, b = self.kandidat("Bronco"), self.kandidat("Bronco")
        b["schluessel"] = "andere-id|Street Tier 2"
        _, _, rest, eingetragen = tf.auto_eintragen(text, {}, [a, b], 2026)
        self.assertEqual((len(eingetragen), len(rest)), (1, 1))

    def test_meldung(self):
        kat = {"Street Tier 2": {"akzent": "#00aaff"}}
        m = tf.neu_meldung([self.kandidat("Bronco")], kat, {"country_usa": "USA"})
        self.assertEqual(m["embeds"][0]["footer"]["text"], "von TunerFest (automatisch)")
        self.assertEqual(m["allowed_mentions"], {"parse": []})
        viele = tf.neu_meldung([self.kandidat(f"Bronco {i}") for i in range(12)], kat, {})
        self.assertEqual(len(viele["embeds"]), 10)
        self.assertIn("3 weitere", viele["embeds"][-1]["title"])
        self.assertIsNone(tf.neu_meldung([], kat, {}))


class Stoerungsausgabe(unittest.TestCase):
    def test_grund_wird_geschrieben(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = pathlib.Path(tmp)
            (repo / "cars").mkdir()
            (repo / "translations").mkdir()
            (repo / "cars" / "vehicles.json").write_text("[]", encoding="utf-8")
            (repo / "cars" / "tunerfest-map.json").write_text("{}", encoding="utf-8")
            (repo / "translations" / "i18n.json").write_text('{"de": {}}', encoding="utf-8")
            (repo / "q.json").write_text('{"error": "kaputt"}', encoding="utf-8")
            code = tf.main(["--quelle", str(repo / "q.json"), "--repo", str(repo), "--stoerung-out", str(repo / "s.txt")])
            self.assertEqual(code, 2)
            self.assertIn("Datenformat", (repo / "s.txt").read_text(encoding="utf-8"))


class EchteDaten(unittest.TestCase):
    def test_karte_wird_formatgleich_geschrieben(self):
        pfad = pathlib.Path(__file__).resolve().parent.parent.parent / "cars" / "tunerfest-map.json"
        text = pfad.read_text(encoding="utf-8")
        karte = json.loads(text)
        sortiert = dict(sorted(karte.items(), key=lambda kv: (kv[0].split("|")[1], kv[1]["tunerfest"].lower(), kv[0])))
        self.assertEqual(tf.als_text(sortiert), text)


if __name__ == "__main__":
    unittest.main()
