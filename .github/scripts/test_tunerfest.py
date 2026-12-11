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


class EchteDaten(unittest.TestCase):
    def test_karte_wird_formatgleich_geschrieben(self):
        pfad = pathlib.Path(__file__).resolve().parent.parent.parent / "cars" / "tunerfest-map.json"
        text = pfad.read_text(encoding="utf-8")
        karte = json.loads(text)
        sortiert = dict(sorted(karte.items(), key=lambda kv: (kv[0].split("|")[1], kv[1]["tunerfest"].lower(), kv[0])))
        self.assertEqual(tf.als_text(sortiert), text)


if __name__ == "__main__":
    unittest.main()
