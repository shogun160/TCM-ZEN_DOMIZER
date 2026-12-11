/**
 * ZENdomizer Fahrzeugliste - Cloudflare Worker
 * --------------------------------------------
 * Eigene Seite, auf der Mitglieder des Crew-Discords (mit Rolle) die
 * Fahrzeugliste ansehen, Fahrzeuge hinzufuegen und bearbeiten. Jede Aenderung
 * wird ein PR mit einer signierten Vorschlagsdatei; die GitHub Action
 * .github/workflows/vorschlag.yml prueft und merged ihn automatisch.
 *
 * Routen:
 *   GET  /               ohne Sitzung: Anmeldeseite; mit Sitzung: Fahrzeugliste
 *   GET  /liste.js       Browser-Skript der Liste (oeffentlich, keine Daten)
 *   GET  /api/fahrzeuge  Bestand + Uebersetzungen + offene Aenderungen + TunerFest-Kandidaten (nur mit Sitzung)
 *   POST /api/vorschlag  Fahrzeug hinzufuegen/aendern -> PR (nur mit Sitzung)
 *   GET  /login          Weiterleitung zu Discord
 *   GET  /callback       Rueckkehr von Discord, Zugangspruefung, Sitzung
 *   POST /logout         Sitzung beenden
 *
 * Konfiguration: wrangler.toml (vars) und Secrets, siehe README.md.
 */

import { handleLogin, handleCallback, handleLogout, aktuelleSitzung, gleicherUrsprung } from "./src/auth.js";
import { anmeldeSeite, listenSeite, fehlerSeite, spracheAus } from "./src/seiten.js";
import { ladeBestand } from "./src/bestand.js";
import { clientSkript } from "./src/client.js";
import { handleVorschlag } from "./src/einreichen.js";
import { offeneVorschlaege } from "./src/github.js";
import { aenderungsHash, kandidatHash } from "./src/vorschlag.js";

const SKRIPT = clientSkript();

function json(daten, status = 200) {
  return new Response(JSON.stringify(daten), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

/**
 * Fuer welche Fahrzeuge (Index im Bestand) laeuft schon eine Aenderung?
 * Komfort fuer die Anzeige - scheitert GitHub, kommt die Liste ohne Markierung.
 */
async function offeneAenderungen(env, fahrzeuge, kandidaten = []) {
  try {
    const offen = await offeneVorschlaege(env);
    if (offen.size === 0) return {};
    const aus = {};
    await Promise.all(fahrzeuge.map(async (v, i) => {
      const url = offen.get(await aenderungsHash(v));
      if (url) aus[i] = url;
    }));
    // Kandidaten mit laufendem Vorschlag bekommen den Link statt des Knopfs.
    await Promise.all(kandidaten.map(async (k) => {
      const url = offen.get(await kandidatHash(k.schluessel));
      if (url) k.pr = url;
    }));
    return aus;
  } catch (err) {
    console.error("Offene Vorschlaege nicht lesbar:", err);
    return {};
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const lang = spracheAus(url.searchParams.get("lang"));
    const route = `${request.method} ${url.pathname}`;

    switch (route) {
      case "GET /": {
        const sitzung = await aktuelleSitzung(request, env);
        return sitzung ? listenSeite(lang, sitzung) : anmeldeSeite(lang);
      }
      case "GET /liste.js":
        return new Response(SKRIPT, {
          headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" },
        });
      case "GET /api/fahrzeuge": {
        if (!(await aktuelleSitzung(request, env))) return json({ fehler: "nicht angemeldet" }, 401);
        try {
          const daten = await ladeBestand(env, lang);
          daten.offen = await offeneAenderungen(env, daten.fahrzeuge, daten.kandidaten);
          return json(daten);
        } catch (err) {
          console.error("Bestand nicht ladbar:", err);
          return json({ fehler: "Bestand nicht ladbar" }, 502);
        }
      }
      case "POST /api/vorschlag":
        return handleVorschlag(request, env);
      case "GET /login":
        return handleLogin(request, env);
      case "GET /callback":
        return handleCallback(request, env, ctx);
      case "POST /logout":
        if (!gleicherUrsprung(request)) return fehlerSeite(403, lang, "verboten");
        return handleLogout(request);
      default:
        return fehlerSeite(404, lang, "nicht_gefunden");
    }
  },
};
