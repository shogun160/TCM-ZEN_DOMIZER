/**
 * Sperrliste: cars/vorschlaege/sperrliste.txt im Repo, gepflegt von Oliver
 * direkt in GitHub. Eine Kennung pro Zeile, "#" leitet Kommentare ein.
 *
 * Laedt die Datei von raw.githubusercontent.com mit 5 Minuten Cache.
 * Ist GitHub nicht erreichbar, gilt niemand als gesperrt ("fail open"): Die
 * Merge-Action prueft die Sperrliste vor jeder Uebernahme ohnehin selbst und
 * ist die verbindliche Instanz. Ein GitHub-Schluckauf sperrt so nicht alle aus.
 */

export const SPERRLISTE_PFAD = "cars/vorschlaege/sperrliste.txt";
const CACHE_SEKUNDEN = 300;

export function parseSperrliste(text) {
  const gesperrt = new Set();
  for (const zeile of String(text).split(/\r?\n/)) {
    const wert = zeile.split("#", 1)[0].trim().toLowerCase();
    if (wert) gesperrt.add(wert);
  }
  return gesperrt;
}

export async function istGesperrt(kennung, env) {
  const url = `https://raw.githubusercontent.com/${env.GITHUB_REPO}/main/${SPERRLISTE_PFAD}`;
  try {
    const res = await fetch(url, { cf: { cacheTtl: CACHE_SEKUNDEN, cacheEverything: true } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parseSperrliste(await res.text()).has(kennung);
  } catch (err) {
    console.error("Sperrliste nicht lesbar - Action prueft vor dem Merge erneut:", err);
    return false;
  }
}
