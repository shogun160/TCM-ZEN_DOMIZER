/**
 * ZENdomizer Fahrzeugliste - Cloudflare Worker
 * --------------------------------------------
 * Eigene Seite, auf der Mitglieder des Crew-Discords (mit Rolle) die
 * Fahrzeugliste ansehen, Fahrzeuge hinzufuegen und bearbeiten. Jede Aenderung
 * wird ein PR mit einer signierten Vorschlagsdatei; die GitHub Action
 * .github/workflows/vorschlag.yml prueft und merged ihn automatisch.
 *
 * Routen (Stand Schritt 3 - Login):
 *   GET  /          ohne Sitzung: Anmeldeseite; mit Sitzung: Startseite
 *   GET  /login     Weiterleitung zu Discord
 *   GET  /callback  Rueckkehr von Discord, Zugangspruefung, Sitzung
 *   POST /logout    Sitzung beenden
 *
 * Konfiguration: wrangler.toml (vars) und Secrets, siehe README.md.
 */

import { handleLogin, handleCallback, handleLogout, aktuelleSitzung, gleicherUrsprung } from "./src/auth.js";
import { anmeldeSeite, startSeite, fehlerSeite, spracheAus } from "./src/seiten.js";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const lang = spracheAus(url.searchParams.get("lang"));
    const route = `${request.method} ${url.pathname}`;

    switch (route) {
      case "GET /": {
        const sitzung = await aktuelleSitzung(request, env);
        return sitzung ? startSeite(lang, sitzung) : anmeldeSeite(lang);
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
