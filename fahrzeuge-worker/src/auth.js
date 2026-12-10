/**
 * Discord-Login und Sitzung.
 *
 * Zugang hat, wer auf dem Crew-Discord (DISCORD_GUILD_ID) Mitglied ist, dort
 * die Rolle DISCORD_ROLE_ID hat, kein Bot ist und nicht auf der Sperrliste
 * steht. Ein Admin-Zugang existiert bewusst nicht: Oliver pflegt direkt in
 * GitHub (Loeschen, Korrekturen, Sperrliste).
 *
 * State-Schutz wie im Twitch-Bot (src/auth.js dort): Double-Submit-Cookie,
 * kein KV. Der State traegt die Sprache ("de.<token>"), weil er der einzige
 * Wert ist, den Discord unveraendert zurueckgibt.
 */

import { autorisierungsUrl, tauscheCode, widerrufeToken, holeNutzer, holeMitgliedschaft } from "./discord.js";
import {
  SESSION_COOKIE, STATE_COOKIE, SESSION_TTL_SECONDS, STATE_TTL_SECONDS,
  signiere, pruefeSigniert, kennungFuer, leseCookie, setzeCookie, loescheCookie, zufallsToken,
} from "./session.js";
import { istGesperrt } from "./sperrliste.js";
import { fehlerSeite, spracheAus } from "./seiten.js";

function redirectUri(request) {
  return `${new URL(request.url).origin}/callback`;
}

export function handleLogin(request, env) {
  const lang = spracheAus(new URL(request.url).searchParams.get("lang"));
  const state = `${lang}.${zufallsToken()}`;
  return new Response(null, {
    status: 302,
    headers: {
      Location: autorisierungsUrl(env, redirectUri(request), state),
      "Set-Cookie": setzeCookie(STATE_COOKIE, state, STATE_TTL_SECONDS),
      "Cache-Control": "no-store",
    },
  });
}

export async function handleCallback(request, env, ctx) {
  const url = new URL(request.url);
  const state = url.searchParams.get("state");
  const lang = spracheAus(String(state || "").split(".")[0]);
  const ohneState = { "Set-Cookie": loescheCookie(STATE_COOKIE) };

  // State-Vergleich immer zuerst (Begruendung siehe Twitch-Bot src/auth.js).
  const cookieState = leseCookie(request, STATE_COOKIE);
  if (!state || !cookieState || cookieState !== state) {
    return fehlerSeite(400, lang, "abgelaufen", ohneState);
  }
  if (url.searchParams.get("error")) {
    // z. B. access_denied, wenn die Person auf der Discord-Seite abbricht
    return fehlerSeite(400, lang, "abgebrochen", ohneState);
  }
  const code = url.searchParams.get("code");
  if (!code) return fehlerSeite(400, lang, "kein_code", ohneState);

  let nutzer, mitglied, token;
  try {
    token = await tauscheCode(code, redirectUri(request), env);
    nutzer = await holeNutzer(token);
    mitglied = nutzer.bot ? null : await holeMitgliedschaft(token, env.DISCORD_GUILD_ID);
  } catch (err) {
    // Details nur ins Log: Discord-Fehler koennen Teile der Anfrage spiegeln.
    console.error("Discord-Login fehlgeschlagen:", err);
    return fehlerSeite(502, lang, "fehlgeschlagen", ohneState);
  } finally {
    // Das Token wird nur fuer diese Pruefung gebraucht und nirgends gespeichert.
    if (token) ctx?.waitUntil?.(widerrufeToken(token, env));
  }

  if (nutzer.bot) return fehlerSeite(403, lang, "bot", ohneState);
  if (!mitglied || mitglied.ausstehend) return fehlerSeite(403, lang, "kein_mitglied", ohneState);
  if (!mitglied.rollen.includes(String(env.DISCORD_ROLE_ID))) return fehlerSeite(403, lang, "rolle_fehlt", ohneState);

  const kennung = await kennungFuer(nutzer.id, env.VORSCHLAG_SECRET);
  if (await istGesperrt(kennung, env)) return fehlerSeite(403, lang, "gesperrt", ohneState);

  const sitzung = await signiere(
    { id: nutzer.id, name: nutzer.name, kennung, exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS },
    env.SESSION_SECRET
  );
  const headers = new Headers({ Location: `/?lang=${lang}`, "Cache-Control": "no-store" });
  headers.append("Set-Cookie", setzeCookie(SESSION_COOKIE, sitzung, SESSION_TTL_SECONDS));
  headers.append("Set-Cookie", loescheCookie(STATE_COOKIE));
  return new Response(null, { status: 302, headers });
}

/**
 * Liefert die gueltige Sitzung oder null. Prueft bei jedem Aufruf auch die
 * Sperrliste (5 min Cache) - eine Sperre wirkt also ohne Abmelden.
 */
export async function aktuelleSitzung(request, env) {
  const sitzung = await pruefeSigniert(leseCookie(request, SESSION_COOKIE), env.SESSION_SECRET);
  if (!sitzung) return null;
  if (await istGesperrt(sitzung.kennung, env)) return null;
  return sitzung;
}

export function handleLogout(request) {
  const lang = spracheAus(new URL(request.url).searchParams.get("lang"));
  return new Response(null, {
    status: 303,
    headers: { Location: `/?lang=${lang}`, "Set-Cookie": loescheCookie(SESSION_COOKIE), "Cache-Control": "no-store" },
  });
}

/**
 * Schutz gegen CSRF fuer alle POSTs: SameSite=Lax schickt das Cookie bei
 * fremden POSTs ohnehin nicht mit; zusaetzlich muss die Anfrage von dieser
 * Seite stammen.
 *
 * Normalfall: Origin ist die eigene. Ausnahme: Formular-POSTs (Abmelden)
 * kommen mit "Origin: null", wenn eine Seite "Referrer-Policy: no-referrer"
 * hatte - so geschehen bis 12/2026, Abmelden schlug dadurch fehl. Fuer diesen
 * Fall zaehlt Sec-Fetch-Site: Den Header setzt der Browser selbst, keine
 * Webseite kann ihn faelschen.
 */
export function gleicherUrsprung(request) {
  const origin = request.headers.get("Origin");
  if (origin === new URL(request.url).origin) return true;
  return (origin === null || origin === "null") && request.headers.get("Sec-Fetch-Site") === "same-origin";
}
