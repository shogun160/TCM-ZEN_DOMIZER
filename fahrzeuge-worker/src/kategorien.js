/**
 * Kategorien: Logo und Akzentfarbe - Daten in kategorien.json, damit die
 * GitHub Action (Discord-Meldung, .github/scripts/vorschlag.py) dieselben
 * Farben nutzt.
 *
 * "akzent" hat den Farbton des jeweiligen Spiel-Icons ("icon" = Hintergrund-
 * farbe des Logos in assets/logos). Dunkle Icon-Farben sind aufgehellt, damit
 * sie auf schwarzem Grund als Leuchtakzent tragen - der Farbton bleibt.
 * Drift hat kein Icon und nimmt das Gelb des ZENdomizers.
 *
 * Logos liegen verkleinert (128 px) unter public/logos/ und werden als
 * statische Assets ausgeliefert.
 */
import daten from "./kategorien.json";

export const KATEGORIEN = daten;

export const STANDARD_KATEGORIE = { akzent: "#ffffff", logo: null, kurz: "?" };
