/**
 * Discord-OAuth2: Code gegen Token tauschen, Nutzer und Mitgliedschaft lesen.
 *
 * Scopes: "identify" (wer bist du) und "guilds.members.read" (Mitgliedsdaten
 * auf einem bestimmten Server). Bewusst NICHT "guilds" - das wuerde die Liste
 * aller Server der Person offenlegen. Ein Bot auf dem Crew-Server ist nicht
 * noetig: die Mitgliedsdaten kommen ueber das Token der Person selbst.
 */

export const DISCORD_API = "https://discord.com/api/v10";
export const SCOPES = "identify guilds.members.read";

export function autorisierungsUrl(env, redirectUri, state) {
  const params = new URLSearchParams({
    client_id: env.DISCORD_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPES,
    state,
    // Wer schon einmal zugestimmt hat, sieht die Zustimmungsseite nicht erneut.
    prompt: "none",
  });
  return `https://discord.com/oauth2/authorize?${params}`;
}

export async function tauscheCode(code, redirectUri, env) {
  const res = await fetch(`${DISCORD_API}/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID,
      client_secret: env.DISCORD_CLIENT_SECRET,
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
    }),
  });
  if (!res.ok) throw new Error(`Token-Tausch fehlgeschlagen (${res.status})`);
  const daten = await res.json();
  if (!daten.access_token) throw new Error("Token-Antwort ohne access_token");
  return daten.access_token;
}

/** Das Token wird nach dem Login nicht mehr gebraucht - bei Discord widerrufen. */
export async function widerrufeToken(token, env) {
  try {
    await fetch(`${DISCORD_API}/oauth2/token/revoke`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: env.DISCORD_CLIENT_ID,
        client_secret: env.DISCORD_CLIENT_SECRET,
        token,
        token_type_hint: "access_token",
      }),
    });
  } catch (err) {
    console.error("Token-Widerruf fehlgeschlagen:", err);
  }
}

export async function holeNutzer(token) {
  const res = await fetch(`${DISCORD_API}/users/@me`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`users/@me fehlgeschlagen (${res.status})`);
  const n = await res.json();
  if (!n || !/^\d{1,20}$/.test(String(n.id))) throw new Error("users/@me ohne gueltige ID");
  return {
    id: String(n.id),
    name: String(n.global_name || n.username || "").slice(0, 32),
    bot: n.bot === true || n.system === true,
  };
}

/**
 * Mitgliedsdaten auf dem Crew-Server. null = kein Mitglied (Discord antwortet
 * mit 404). Andere Fehler (z. B. 429 Rate-Limit) werfen - die Person sieht dann
 * "bitte spaeter erneut versuchen" statt eines falschen "kein Mitglied".
 */
export async function holeMitgliedschaft(token, guildId) {
  const res = await fetch(`${DISCORD_API}/users/@me/guilds/${guildId}/member`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`guild member fehlgeschlagen (${res.status})`);
  const m = await res.json();
  return {
    rollen: Array.isArray(m.roles) ? m.roles.map(String) : [],
    // Noch nicht durch das Mitglieds-Screening des Servers - gilt nicht als Mitglied.
    ausstehend: m.pending === true,
  };
}
