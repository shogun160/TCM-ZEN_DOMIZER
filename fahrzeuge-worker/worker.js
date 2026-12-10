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
 *   GET  /api/fahrzeuge  Bestand + Uebersetzungen (nur mit Sitzung)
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

const SKRIPT = clientSkript();

function json(daten, status = 200) {
  return new Response(JSON.stringify(daten), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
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
          return json(await ladeBestand(env, lang));
        } catch (err) {
          console.error("Bestand nicht ladbar:", err);
          return json({ fehler: "Bestand nicht ladbar" }, 502);
        }
      }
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
