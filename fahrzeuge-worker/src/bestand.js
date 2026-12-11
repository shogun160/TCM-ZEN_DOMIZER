/**
 * Fahrzeugbestand fuer die Liste.
 *
 * vehicles.json kommt direkt von main ueber die GitHub-API, ohne Cache: Eine
 * gerade uebernommene Aenderung soll nach dem Neuladen sofort sichtbar sein.
 * GitHub Pages - die Quelle des ZENdomizers - braucht nach einem Merge etwa
 * eine Minute zum Bauen und liefert die Datei dann mit 10 Minuten Cache aus
 * (max-age=600); darauf zu warten, sah fuer Einreicher aus, als sei ihr
 * Vorschlag nicht uebernommen worden.
 *
 * Die Laender-/Aera-Uebersetzungen aendern sich selten und kommen weiter von
 * GitHub Pages (5 Minuten Cache) - genau die, die der ZENdomizer benutzt.
 */

import { holeBestandMain, holeJson } from "./github.js";

const CACHE_SEKUNDEN = 300;

async function ladeUebersetzungen(env) {
  const url = `${env.PAGES_URL.replace(/\/+$/, "")}/translations/i18n.json`;
  try {
    const res = await fetch(url, { cf: { cacheTtl: CACHE_SEKUNDEN, cacheEverything: true } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    // Uebersetzungen sind Komfort - fehlen sie, zeigt die Liste die Rohwerte.
    console.error("i18n.json nicht ladbar:", err);
    return {};
  }
}

function praefix(woerterbuch, p) {
  const aus = {};
  for (const [k, v] of Object.entries(woerterbuch || {})) {
    if (k.startsWith(p)) aus[k.slice(p.length)] = String(v);
  }
  return aus;
}

/**
 * Kandidaten des woechentlichen TunerFest-Abgleichs, die noch offen sind.
 * Die Kandidatenliste entsteht nur donnerstags; die Zuordnungsliste aendert
 * sich mit jedem uebernommenen Vorschlag. Gegen sie gefiltert verschwindet
 * ein erledigter Kandidat sofort. Komfort: Fehler ergeben eine leere Liste.
 */
export async function ladeKandidaten(env) {
  try {
    const [datei, karte] = await Promise.all([
      holeJson(env, "cars/tunerfest-kandidaten.json", "main", { kandidaten: [] }),
      holeJson(env, "cars/tunerfest-map.json", "main", {}),
    ]);
    const liste = Array.isArray(datei?.kandidaten) ? datei.kandidaten : [];
    return liste.filter((k) => k && typeof k.schluessel === "string" && !Object.hasOwn(karte, k.schluessel));
  } catch (err) {
    console.error("TunerFest-Kandidaten nicht ladbar:", err);
    return [];
  }
}

export async function ladeBestand(env, lang) {
  const [fahrzeuge, i18n, kandidaten] = await Promise.all([holeBestandMain(env), ladeUebersetzungen(env), ladeKandidaten(env)]);
  const woerterbuch = i18n[lang] || {};
  return {
    fahrzeuge,
    laender: praefix(woerterbuch, "country_"),
    aeren: praefix(woerterbuch, "era_"),
    kandidaten,
  };
}
