/**
 * POST /api/vorschlag - Fahrzeug hinzufuegen oder aendern.
 *
 * Reihenfolge: Ursprung, Sitzung, Honeypot, Rate-Limit, Bestand von main,
 * Pruefung, Obergrenze offener Vorschlaege, signierte Datei, PR.
 * Antwort: { ok: true, pr } oder { ok: false, fehler, feld?, url? }.
 */

import { aktuelleSitzung, gleicherUrsprung } from "./auth.js";
import { Abgelehnt, pruefeEingabe, bereinigeHinweis, baueVorschlag, vorschlagsHash } from "./vorschlag.js";
import { holeMain, holeJson, offeneVorschlaege, erstelleVorschlagsPR } from "./github.js";

export const MAX_PRO_TAG = 20;
export const MAX_OFFEN = 50;
const MAX_BODY = 8 * 1024;

function json(daten, status) {
  return new Response(JSON.stringify(daten), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

function rateSchluessel(id, jetzt) {
  return `rl:${id}:${jetzt.toISOString().slice(0, 10)}`;
}

export async function handleVorschlag(request, env, jetzt = new Date()) {
  if (!gleicherUrsprung(request)) return json({ ok: false, fehler: "Nicht erlaubt." }, 403);
  const sitzung = await aktuelleSitzung(request, env);
  if (!sitzung) return json({ ok: false, fehler: "Bitte neu anmelden." }, 401);

  const text = await request.text();
  if (text.length > MAX_BODY) return json({ ok: false, fehler: "Anfrage zu groß." }, 413);
  let eingabe;
  try {
    eingabe = JSON.parse(text);
  } catch {
    return json({ ok: false, fehler: "Ungültige Anfrage." }, 400);
  }
  // Honeypot: ein fuer Menschen unsichtbares Feld. Ausgefuellt = Formular-Bot.
  if (eingabe?.website) return json({ ok: false, fehler: "Ungültige Anfrage." }, 400);

  const rlKey = rateSchluessel(sitzung.id, jetzt);
  const heute = Number((await env.FAHRZEUGE.get(rlKey)) || 0);
  if (heute >= MAX_PRO_TAG) {
    return json({ ok: false, fehler: `Du hast heute schon ${MAX_PRO_TAG} Vorschläge eingereicht. Morgen geht es weiter.` }, 429);
  }

  try {
    const sauber = {
      aktion: eingabe.aktion,
      vorher: eingabe.vorher,
      nachher: eingabe.nachher,
      hinweis: bereinigeHinweis(eingabe.hinweis),
      ...(eingabe.tunerfest !== undefined ? { tunerfest: eingabe.tunerfest } : {}),
    };
    const { sha, bestand } = await holeMain(env);
    pruefeEingabe(sauber, bestand, jetzt.getUTCFullYear());
    if (sauber.tunerfest) {
      const karte = await holeJson(env, "cars/tunerfest-map.json", sha, {});
      if (Object.hasOwn(karte, sauber.tunerfest.schluessel)) {
        throw new Abgelehnt("Dieses TunerFest-Fahrzeug ist inzwischen zugeordnet. Bitte die Seite neu laden.");
      }
    }

    const offen = await offeneVorschlaege(env);
    if (offen.size >= MAX_OFFEN) {
      throw new Abgelehnt("Gerade sind sehr viele Vorschläge in Bearbeitung. Bitte in ein paar Minuten erneut versuchen.");
    }
    const hash = await vorschlagsHash(sauber.aktion, sauber.aktion === "aendern" ? sauber.vorher : sauber.nachher, sauber.tunerfest);
    if (offen.has(hash)) {
      throw new Abgelehnt("Für dieses Fahrzeug gibt es schon einen offenen Vorschlag.", null, offen.get(hash));
    }

    const vorschlag = await baueVorschlag(sauber, sitzung, env.VORSCHLAG_SECRET, jetzt);
    const pr = await erstelleVorschlagsPR(env, vorschlag, hash, sha);
    await env.FAHRZEUGE.put(rlKey, String(heute + 1), { expirationTtl: 2 * 24 * 60 * 60 });
    return json({ ok: true, pr }, 201);
  } catch (err) {
    if (err instanceof Abgelehnt) {
      return json({ ok: false, fehler: err.message, feld: err.feld, url: err.url }, 422);
    }
    console.error("Vorschlag fehlgeschlagen:", err);
    return json({ ok: false, fehler: "Der Vorschlag konnte gerade nicht angelegt werden. Bitte später erneut versuchen." }, 502);
  }
}
