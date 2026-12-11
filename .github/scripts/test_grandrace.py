"""Tests fuer grandrace.py:  python3 -m unittest discover -s .github/scripts"""

import json
import pathlib
import sys
import tempfile
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import grandrace as gr  # noqa: E402

HIER = pathlib.Path(__file__).resolve().parent
ECHT_HTML = (HIER.parent.parent / "zendomizer.html").read_text(encoding="utf-8")
ECHT_DRAW = (HIER.parent.parent / "twitch-bot" / "src" / "draw.js").read_text(encoding="utf-8")

TAG = 86400
JETZT = 1_800_000_000


def kat(value, title=None):
    return {"value": value, "title": title or value}


def event(ort="Hana", k=("racing", "hypercar", "street_tier_2"), mod=None):
    return {"ort": ort, "kategorien": [kat(x) for x in k], "modifikator": mod}


def season(titel="Season 12", start=JETZT - TAG, events=None, rotation_start=None, dauer=10):
    from datetime import datetime, timezone
    return {
        "title": titel, "rotationStart": rotation_start or start + 3600, "eventDuration": dauer,
        "startDate": datetime.fromtimestamp(start, timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z"),
        "endDate": None,
        "events": events if events is not None else [event(f"Ort {i}") for i in range(12)],
    }


HTML = """<script>
    const TWITCH_MODIFIER_KEYS = {
      "No Collision": "no_collision",
      "New": "new",
    };
    // BEGIN ROTATION
    // END ROTATION
</script>"""
DRAW = """const MODIFIERS = new Map([
  ["no_collision", { label: "No Collision", icon: "x" }],
  ["new", { label: "New", icon: "y" }],
]);"""


class Auswahl(unittest.TestCase):
    def test_laufende_und_naechste(self):
        s = [season("S10", JETZT - 100 * TAG), season("S11", JETZT - TAG), season("S12", JETZT + 5 * TAG)]
        laufend, (ab, kommend) = gr.waehle(s, JETZT)
        self.assertEqual((laufend["title"], kommend["title"]), ("S11", "S12"))
        self.assertEqual(ab, JETZT + 5 * TAG)

    def test_ohne_naechste(self):
        laufend, kommend = gr.waehle([season("S11", JETZT - TAG)], JETZT)
        self.assertIsNone(kommend)

    def test_keine_laufende(self):
        with self.assertRaises(gr.Unbrauchbar):
            gr.waehle([season("S12", JETZT + TAG)], JETZT)


class Normalisieren(unittest.TestCase):
    BEKANNT = ["No Collision", "New"]

    def test_schreibweisen(self):
        s = season(events=[event("Ma`akua Black Beach", mod="No collision"), event("Alaka’i Swamp", mod="new")]
                   + [event() for _ in range(10)])
        r = gr.rotation_aus(s, self.BEKANNT)
        self.assertEqual(r["events"][0], ["Ma'akua Black Beach", "Racing > Hyper > ST2", "No Collision"])
        self.assertEqual(r["events"][1], ["Alaka'i Swamp", "Racing > Hyper > ST2", "New"])

    def test_platzhalter_ist_kein_modifikator(self):
        for mod in (None, "None", "Updatind...", "  "):
            with self.subTest(mod=mod):
                s = season(events=[event(mod=mod)] + [event() for _ in range(10)])
                self.assertEqual(len(gr.rotation_aus(s, self.BEKANNT)["events"][0]), 2)

    def test_kategorien(self):
        s = season(events=[event(k=("street_tier_1", "rally_raid", "alpha_gp")), event(k=("jet", "monster", "motocross"))]
                   + [event() for _ in range(10)])
        s["events"].append({"ort": "Neu", "kategorien": [kat("plane", "Plane"), kat("racing"), kat("helicopter", "Helicopter")], "modifikator": None})
        r = gr.rotation_aus(s, self.BEKANNT)
        self.assertEqual(r["events"][0][1], "ST1 > RR > AGP")
        self.assertEqual(r["events"][1][1], "Jet > Monster > Motocross")
        self.assertEqual(r["events"][-1][1], "Plane > Racing > Helicopter")  # unbekannt: TunerFest-Name -> virtueller Slot

    def test_eventdauer_in_sekunden(self):
        self.assertEqual(gr.rotation_aus(season(dauer=20), self.BEKANNT)["dauer"], 1200)

    def test_unbrauchbar(self):
        faelle = [season(events=[event() for _ in range(5)]),
                  season(events=[event(ort="")] + [event() for _ in range(10)]),
                  season(events=[{"ort": "X", "kategorien": [kat("racing"), None, kat("rally")], "modifikator": None}] + [event() for _ in range(10)])]
        kaputt = season()
        kaputt["eventDuration"] = None
        faelle.append(kaputt)
        for s in faelle:
            with self.subTest():
                with self.assertRaises(gr.Unbrauchbar):
                    gr.rotation_aus(s, self.BEKANNT)


class Abgleich(unittest.TestCase):
    def test_schreibt_block(self):
        html, draw, bericht = gr.abgleich([season("Season 11")], HTML, DRAW, JETZT)
        self.assertIn('const ROTATION_SEASON = "Season 11";', html)
        self.assertIn("const EVENT_DURATION = 600;", html)
        self.assertIn("const NEXT_ROTATION = null;", html)
        self.assertIn("[ 'Ort 0', \"Racing > Hyper > ST2\" ],", html)
        self.assertEqual(draw, DRAW)
        self.assertTrue(bericht[0].startswith("Rotation: Season 11, 12 Events"))

    def test_naechste_season(self):
        s12 = season("Season 12", JETZT + 2 * TAG, dauer=20, events=[event("Neu", mod="Pro Racing")] + [event() for _ in range(10)])
        html, draw, bericht = gr.abgleich([season("Season 11"), s12], HTML, DRAW, JETZT)
        self.assertIn('season: "Season 12",', html)
        self.assertIn(f"ab: {JETZT + 2 * TAG},", html)
        self.assertIn("eventDuration: 1200,", html)
        # neuer Modifikator aus der naechsten Season landet in beiden Listen
        self.assertIn('"Pro Racing": "pro_racing",', html)
        self.assertIn('["pro_racing", { label: "Pro Racing", icon: "⚠️" }],', draw)
        self.assertIn("Neue Modifikatoren: Pro Racing", bericht)

    def test_kaputte_naechste_wird_uebergangen(self):
        s12 = season("Season 12", JETZT + 2 * TAG, events=[event()])
        html, _, bericht = gr.abgleich([season("Season 11"), s12], HTML, DRAW, JETZT)
        self.assertIn("const NEXT_ROTATION = null;", html)
        self.assertTrue(any("uebergangen" in z for z in bericht))

    def test_zweiter_lauf_aendert_nichts(self):
        html, draw, _ = gr.abgleich([season("Season 11")], HTML, DRAW, JETZT)
        html2, draw2, bericht = gr.abgleich([season("Season 11")], html, draw, JETZT + 3 * TAG)  # nur anderer Stand
        self.assertEqual((html2, draw2, bericht), (html, draw, []))

    def test_schluessel_eindeutig(self):
        self.assertEqual(gr.schluessel_fuer("Pro Racing", {"pro_racing"}), "pro_racing_2")
        self.assertEqual(gr.schluessel_fuer("Rückenwind!", set()), "ruckenwind")

    def test_anfuehrungszeichen_im_ort(self):
        s = season(events=[event("Kaho'olawe")] + [event() for _ in range(10)])
        html, _, _ = gr.abgleich([s], HTML, DRAW, JETZT)
        self.assertIn("[ 'Kaho\\'olawe', ", html)


class Meldung(unittest.TestCase):
    def nachricht(self, seasons, html=HTML):
        m = {}
        neu, _, _ = gr.abgleich(seasons, html, DRAW, JETZT, m)
        return neu, m.get("nachricht")

    def test_neue_season_angekuendigt(self):
        html, _ = self.nachricht([season("Season 11")])
        s12 = season("Season 12", JETZT + 2 * TAG, events=[event("Neu", k=("plane", "racing", "racing"), mod="Night Race")]
                     + [event() for _ in range(10)])
        s12["events"][0]["kategorien"][0] = kat("plane", "Plane")
        _, m = self.nachricht([season("Season 11"), s12], html)
        e = m["embeds"][0]
        self.assertEqual(e["title"], "🏁 Neue Grand-Race-Season: Season 12")
        self.assertIn("11 Events à 10 Minuten", e["description"])
        werte = {f["name"]: f["value"] for f in e["fields"]}
        self.assertEqual(werte["Neue Kategorien"], "Plane")
        self.assertIn("Plane", werte["Hinweis"])
        self.assertEqual(werte["Neue Modifikatoren"], "Night Race")
        self.assertEqual(m["allowed_mentions"], {"parse": []})

    def test_season_gewechselt(self):
        html, _ = self.nachricht([season("Season 11")])
        _, m = self.nachricht([season("Season 11", JETZT - 90 * TAG), season("Season 12", JETZT - TAG)], html)
        self.assertEqual(m["embeds"][0]["title"], "🏁 Grand-Race-Rotation: Season 12 läuft")

    def test_aktualisiert(self):
        html, _ = self.nachricht([season("Season 11")])
        anders = season("Season 11", events=[event("Anders")] + [event(f"Ort {i}") for i in range(1, 12)])
        _, m = self.nachricht([anders], html)
        self.assertEqual(m["embeds"][0]["title"], "🏁 Grand-Race-Rotation aktualisiert")

    def test_ohne_aenderung_keine_meldung(self):
        html, _ = self.nachricht([season("Season 11")])
        _, m = self.nachricht([season("Season 11")], html)
        self.assertIsNone(m)


class Kommandozeile(unittest.TestCase):
    def lauf(self, seasons, *extra):
        with tempfile.TemporaryDirectory() as tmp:
            repo = pathlib.Path(tmp)
            (repo / "twitch-bot" / "src").mkdir(parents=True)
            (repo / "zendomizer.html").write_text(HTML, encoding="utf-8")
            (repo / "twitch-bot" / "src" / "draw.js").write_text(DRAW, encoding="utf-8")
            quelle = repo / "s.json"
            quelle.write_text(json.dumps({"result": seasons}), encoding="utf-8")
            code = gr.main(["--quelle", str(quelle), "--repo", str(repo), "--jetzt", str(JETZT),
                            "--commit-msg-out", str(repo / "msg"), "--meldung-out", str(repo / "meldung.json"), *extra])
            msg = (repo / "msg").read_text(encoding="utf-8") if (repo / "msg").exists() else None
            self.meldung = json.loads((repo / "meldung.json").read_text(encoding="utf-8")) if (repo / "meldung.json").exists() else None
            return code, (repo / "zendomizer.html").read_text(encoding="utf-8"), msg

    def test_schreibt_mit_schalter(self):
        code, html, msg = self.lauf([season("Season 11")], "--schreiben")
        self.assertEqual(code, 0)
        self.assertIn("Season 11", html)
        self.assertTrue(msg.startswith("Grand-Race-Rotation: Season 11, 12 Events"))
        self.assertIn("Season 11", self.meldung["embeds"][0]["title"])

    def test_ohne_schalter_nur_bericht(self):
        code, html, msg = self.lauf([season("Season 11")])
        self.assertEqual((code, html, msg, self.meldung), (0, HTML, None, None))

    def test_unbrauchbar_laesst_alles(self):
        code, html, msg = self.lauf([season("Season 12", JETZT + TAG)], "--schreiben")
        self.assertEqual((code, html, msg), (0, HTML, None))


class Stoerung(unittest.TestCase):
    def mit_ende(self, start, ende, titel="Season 11"):
        from datetime import datetime, timezone
        s = season(titel, start)
        s["endDate"] = datetime.fromtimestamp(ende, timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
        return s

    def test_laufende_season(self):
        self.assertIsNone(gr.veraltet([self.mit_ende(JETZT - 10 * TAG, JETZT + 10 * TAG)], JETZT))

    def test_gerade_erst_beendet(self):
        self.assertIsNone(gr.veraltet([self.mit_ende(JETZT - 10 * TAG, JETZT - TAG)], JETZT))

    def test_seit_ueber_zwei_tagen_beendet(self):
        grund = gr.veraltet([self.mit_ende(JETZT - 100 * TAG, JETZT - 3 * TAG)], JETZT)
        self.assertIn("Season 11 ist laut TunerFest seit", grund)

    def test_neue_season_da(self):
        s = [self.mit_ende(JETZT - 100 * TAG, JETZT - 3 * TAG), season("Season 12", JETZT - 3 * TAG)]
        self.assertIsNone(gr.veraltet(s, JETZT))

    def test_ohne_enddatum(self):
        self.assertIsNone(gr.veraltet([season()], JETZT))

    def lauf(self, seasons):
        with tempfile.TemporaryDirectory() as tmp:
            repo = pathlib.Path(tmp)
            (repo / "twitch-bot" / "src").mkdir(parents=True)
            (repo / "zendomizer.html").write_text(HTML, encoding="utf-8")
            (repo / "twitch-bot" / "src" / "draw.js").write_text(DRAW, encoding="utf-8")
            (repo / "s.json").write_text(json.dumps({"result": seasons}), encoding="utf-8")
            datei = repo / "stoerung.txt"
            datei.write_text("alt\n", encoding="utf-8")  # von einem frueheren Lauf - muss weg
            code = gr.main(["--quelle", str(repo / "s.json"), "--repo", str(repo), "--jetzt", str(JETZT),
                            "--stoerung-out", str(datei), "--schreiben"])
            return code, datei.read_text(encoding="utf-8") if datei.exists() else None

    def test_kommandozeile(self):
        self.assertEqual(self.lauf([season("Season 11")]), (0, None))
        code, grund = self.lauf([season("Season 12", JETZT + TAG)])
        self.assertEqual(code, 0)
        self.assertIn("keine laufende Season", grund)
        code, grund = self.lauf([self.mit_ende(JETZT - 100 * TAG, JETZT - 5 * TAG)])
        self.assertIn("eine neue Season fehlt noch", grund)


class EchteDateien(unittest.TestCase):
    def test_marker_und_listen_vorhanden(self):
        a, e = gr.block_spanne(ECHT_HTML)
        self.assertLess(a, e)
        self.assertIn("No Collision", gr.bekannte_modifikatoren(ECHT_HTML))
        self.assertIn("const MODIFIERS = new Map([", ECHT_DRAW)

    def test_eintragen_in_echte_listen(self):
        html, draw = gr.modifikatoren_eintragen(ECHT_HTML, ECHT_DRAW, ["Testwind"])
        self.assertEqual(gr.bekannte_modifikatoren(html)["Testwind"], "testwind")
        self.assertIn('["testwind", { label: "Testwind", icon: "⚠️" }],', draw)
        self.assertEqual(len(html) - len(ECHT_HTML), len('      "Testwind": "testwind",\n'))


if __name__ == "__main__":
    unittest.main()
