"""Tests fuer stand.py:  python3 -m unittest discover -s .github/scripts"""

import datetime
import os
import pathlib
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import stand  # noqa: E402

HIER = pathlib.Path(__file__).parent
WURZEL = HIER.parent.parent

README = "Intro\n\n**Version:** v3\n**Carlist:** Season 10 – 01.01.2026\n\nRest\n"
HTML = ('<head>\n<title>ZENDOMIZER v3 | Vehicle list 01/2026</title>\n</head>\n'
        '<script>\n    const ROTATION_SEASON = "Season 11";\n</script>\n')
TAG = datetime.date(2026, 12, 13)


class Stempeln(unittest.TestCase):
    def test_traegt_datum_und_season_ein(self):
        readme, html = stand.stempeln(README, HTML, TAG)
        self.assertIn("**Carlist:** Season 11 – 13.12.2026\n", readme)
        self.assertIn("<title>ZENDOMIZER v3 | Vehicle list 12/2026</title>", html)
        # sonst nichts angefasst
        self.assertEqual(readme.replace("Season 11 – 13.12.2026", "Season 10 – 01.01.2026"), README)
        self.assertEqual(html.replace("12/2026", "01/2026"), HTML)

    def test_idempotent(self):
        einmal = stand.stempeln(README, HTML, TAG)
        self.assertEqual(stand.stempeln(*einmal, TAG), einmal)

    def test_fehlende_stellen_brechen_ab(self):
        with self.assertRaises(stand.StandFehler):
            stand.stempeln("ohne Zeile\n", HTML, TAG)
        with self.assertRaises(stand.StandFehler):
            stand.stempeln(README, HTML.replace("Vehicle list", "Fahrzeuge"), TAG)
        with self.assertRaises(stand.StandFehler):
            stand.stempeln(README, HTML.replace("ROTATION_SEASON", "X"), TAG)

    def test_echte_dateien_haben_alle_stellen(self):
        # Wer README oder Titel umformuliert, merkt es hier und nicht erst in der Action.
        readme = (WURZEL / "README.md").read_text(encoding="utf-8")
        html = (WURZEL / "zendomizer.html").read_text(encoding="utf-8")
        stand.stempeln(readme, html, TAG)


class MitGit(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.repo = pathlib.Path(self.tmp.name)
        (self.repo / "cars").mkdir()
        (self.repo / "cars" / "vehicles.json").write_text("[]\n", encoding="utf-8")
        (self.repo / "README.md").write_text(README, encoding="utf-8")
        (self.repo / "zendomizer.html").write_text(HTML, encoding="utf-8")
        self.git("init", "-q")
        self.git("add", ".")
        self.commit("2026-12-05T23:30:00+00:00")  # in deutscher Zeit schon der 06.12.

    def tearDown(self):
        self.tmp.cleanup()

    def git(self, *args, env=None):
        subprocess.run(["git", "-C", str(self.repo), *args], check=True, capture_output=True, env=env)

    def commit(self, zeit):
        env = dict(os.environ, GIT_AUTHOR_DATE=zeit, GIT_COMMITTER_DATE=zeit,
                   GIT_AUTHOR_NAME="t", GIT_AUTHOR_EMAIL="t@t", GIT_COMMITTER_NAME="t",
                   GIT_COMMITTER_EMAIL="t@t")
        self.git("commit", "-q", "-m", "x", env=env)

    def lesen(self):
        return ((self.repo / "README.md").read_text(encoding="utf-8"),
                (self.repo / "zendomizer.html").read_text(encoding="utf-8"))

    def test_datum_aus_git_in_deutscher_zeit(self):
        self.assertEqual(stand.datum_aus_git(self.repo), datetime.date(2026, 12, 6))

    def test_datum_aus_git_ignoriert_andere_dateien(self):
        (self.repo / "README.md").write_text(README + "mehr\n", encoding="utf-8")
        self.git("add", ".")
        self.commit("2026-12-09T12:00:00+00:00")
        self.assertEqual(stand.datum_aus_git(self.repo), datetime.date(2026, 12, 6))

    def test_ohne_schalter_schreibt_git_datum(self):
        self.assertEqual(stand.main(["--repo", str(self.repo)]), 0)
        readme, html = self.lesen()
        self.assertIn("Season 11 – 06.12.2026", readme)
        self.assertIn("Vehicle list 12/2026", html)

    def test_vor_commit_ohne_aenderung_tut_nichts(self):
        self.assertEqual(stand.main(["--repo", str(self.repo), "--vor-commit", "--datum", "2026-12-13"]), 0)
        self.assertEqual(self.lesen(), (README, HTML))

    def test_vor_commit_mit_aenderung_schreibt(self):
        (self.repo / "cars" / "vehicles.json").write_text("[1]\n", encoding="utf-8")
        self.assertEqual(stand.main(["--repo", str(self.repo), "--vor-commit", "--datum", "2026-12-13"]), 0)
        self.assertIn("Season 11 – 13.12.2026", self.lesen()[0])

    def test_vor_commit_erkennt_auch_gestagte_aenderung(self):
        (self.repo / "cars" / "vehicles.json").write_text("[1]\n", encoding="utf-8")
        self.git("add", "cars/vehicles.json")
        self.assertTrue(stand.vehicles_geaendert(self.repo))

    def test_fehlende_stelle_exit_2_und_nichts_geschrieben(self):
        (self.repo / "zendomizer.html").write_text(HTML.replace("Vehicle list", "Liste"), encoding="utf-8")
        self.assertEqual(stand.main(["--repo", str(self.repo)]), 2)
        self.assertEqual(self.lesen()[0], README)


if __name__ == "__main__":
    unittest.main()
