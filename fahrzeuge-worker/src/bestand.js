/**
 * Fahrzeugbestand fuer die Liste: cars/vehicles.json und die Laender-/Aera-
 * Uebersetzungen aus translations/i18n.json, beides von GitHub Pages - also
 * genau das, was der ZENdomizer selbst laedt. Cache 5 Minuten.
 *
 * Fuer die Pruefung beim Absenden (Schritt 5) reicht das nicht: GitHub Pages
 * haengt nach einem Merge ein paar Minuten hinterher. Dort wird main direkt
 * ueber die API gelesen.
 */

const CACHE_SEKUNDEN = 300;

async function ladeJson(url) {
  const res = await fetch(url, { cf: { cacheTtl: CACHE_SEKUNDEN, cacheEverything: true } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

function praefix(woerterbuch, p) {
  const aus = {};
  for (const [k, v] of Object.entries(woerterbuch || {})) {
    if (k.startsWith(p)) aus[k.slice(p.length)] = String(v);
  }
  return aus;
}

export async function ladeBestand(env, lang) {
  const basis = env.PAGES_URL.replace(/\/+$/, "");
  const [fahrzeuge, i18n] = await Promise.all([
    ladeJson(`${basis}/cars/vehicles.json`),
    // Uebersetzungen sind Komfort - fehlen sie, zeigt die Liste die Rohwerte.
    ladeJson(`${basis}/translations/i18n.json`).catch((err) => {
      console.error("i18n.json nicht ladbar:", err);
      return {};
    }),
  ]);
  if (!Array.isArray(fahrzeuge)) throw new Error("vehicles.json ist kein Array");
  const woerterbuch = i18n[lang] || {};
  return {
    fahrzeuge,
    laender: praefix(woerterbuch, "country_"),
    aeren: praefix(woerterbuch, "era_"),
  };
}
