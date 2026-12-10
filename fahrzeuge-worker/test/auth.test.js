import { env, fetchMock, createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { describe, it, expect, beforeAll, afterEach } from "vitest";
import worker from "../worker.js";
import { signiere, kennungFuer, SESSION_COOKIE, STATE_COOKIE } from "../src/session.js";

const ORIGIN = "https://fahrzeuge.example.dev";
const NUTZER_ID = "111111111111111111";

const testEnv = () => ({
  ...env,
  DISCORD_CLIENT_ID: "client123",
  DISCORD_CLIENT_SECRET: "secret456",
  SESSION_SECRET: "session-secret",
  VORSCHLAG_SECRET: "vorschlag-secret",
});

beforeAll(() => {
  fetchMock.activate();
  fetchMock.disableNetConnect();
});
afterEach(() => fetchMock.assertNoPendingInterceptors());

const discord = () => fetchMock.get("https://discord.com");

function mockTokenTausch() {
  discord().intercept({ path: "/api/v10/oauth2/token", method: "POST" }).reply(200, { access_token: "user-token" });
}
function mockWiderruf() {
  discord().intercept({ path: "/api/v10/oauth2/token/revoke", method: "POST" }).reply(200, {});
}
function mockNutzer(extra = {}) {
  discord().intercept({ path: "/api/v10/users/@me", method: "GET" })
    .reply(200, { id: NUTZER_ID, username: "testfahrer", global_name: "Test <Fahrer>", ...extra });
}
function mockMitglied(status, daten = {}) {
  discord().intercept({ path: `/api/v10/users/@me/guilds/${env.DISCORD_GUILD_ID}/member`, method: "GET" })
    .reply(status, daten);
}
function mockSperrliste(text = "# leer\n", status = 200) {
  fetchMock.get("https://raw.githubusercontent.com")
    .intercept({ path: `/${env.GITHUB_REPO}/main/cars/vorschlaege/sperrliste.txt`, method: "GET" })
    .reply(status, text);
}

async function aufruf(pfad, init = {}) {
  const ctx = createExecutionContext();
  const res = await worker.fetch(new Request(`${ORIGIN}${pfad}`, { redirect: "manual", ...init }), testEnv(), ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

function callback({ state = "de.abc", cookie = state, code = "code1", error } = {}) {
  const p = new URLSearchParams({ state });
  if (code) p.set("code", code);
  if (error) p.set("error", error);
  return aufruf(`/callback?${p}`, cookie ? { headers: { Cookie: `${STATE_COOKIE}=${cookie}` } } : {});
}

function setCookies(res) {
  return res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get("Set-Cookie")];
}

describe("GET /login", () => {
  it("leitet zu Discord mit den richtigen Parametern und setzt das State-Cookie", async () => {
    const res = await aufruf("/login?lang=en");
    expect(res.status).toBe(302);
    const ziel = new URL(res.headers.get("Location"));
    expect(ziel.origin + ziel.pathname).toBe("https://discord.com/oauth2/authorize");
    expect(ziel.searchParams.get("client_id")).toBe("client123");
    expect(ziel.searchParams.get("scope")).toBe("identify guilds.members.read");
    expect(ziel.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/callback`);
    const state = ziel.searchParams.get("state");
    expect(state.startsWith("en.")).toBe(true);
    const cookie = res.headers.get("Set-Cookie");
    expect(cookie).toContain(`${STATE_COOKIE}=${state}`);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/SameSite=Lax/);
  });
});

describe("GET /callback", () => {
  it("lehnt ab, wenn das State-Cookie fehlt", async () => {
    const res = await callback({ cookie: null });
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("abgelaufen");
  });

  it("lehnt ab, wenn State und Cookie verschieden sind", async () => {
    const res = await callback({ state: "de.abc", cookie: "de.xyz" });
    expect(res.status).toBe(400);
  });

  it("zeigt 'abgebrochen', wenn Discord error zurueckgibt", async () => {
    const res = await callback({ code: null, error: "access_denied" });
    expect(await res.text()).toContain("abgebrochen");
  });

  it("Mitglied mit Rolle: Sitzung wird gesetzt, Token widerrufen", async () => {
    mockTokenTausch(); mockNutzer(); mockMitglied(200, { roles: ["999", env.DISCORD_ROLE_ID] });
    mockSperrliste(); mockWiderruf();
    const res = await callback({ state: "en.abc" });
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/?lang=en");
    const cookies = setCookies(res);
    expect(cookies.some((c) => c.startsWith(`${SESSION_COOKIE}=`) && /Max-Age=86400/.test(c))).toBe(true);
    expect(cookies.some((c) => c.startsWith(`${STATE_COOKIE}=;`))).toBe(true);
  });

  it("kein Mitglied (404): kein Zugang, keine Sitzung", async () => {
    mockTokenTausch(); mockNutzer(); mockMitglied(404, { message: "Unknown Guild" }); mockWiderruf();
    const res = await callback();
    expect(res.status).toBe(403);
    expect(await res.text()).toContain("nicht Mitglied");
    expect(setCookies(res).some((c) => c.startsWith(`${SESSION_COOKIE}=`))).toBe(false);
  });

  it("Mitglied im Screening (pending): kein Zugang", async () => {
    mockTokenTausch(); mockNutzer(); mockMitglied(200, { roles: [env.DISCORD_ROLE_ID], pending: true }); mockWiderruf();
    expect((await callback()).status).toBe(403);
  });

  it("Mitglied ohne Rolle: kein Zugang", async () => {
    mockTokenTausch(); mockNutzer(); mockMitglied(200, { roles: ["999"] }); mockWiderruf();
    const res = await callback();
    expect(res.status).toBe(403);
    expect(await res.text()).toContain("Rolle");
  });

  it("Bot-Account: kein Zugang, Mitgliedschaft wird gar nicht erst abgefragt", async () => {
    mockTokenTausch(); mockNutzer({ bot: true }); mockWiderruf();
    const res = await callback();
    expect(res.status).toBe(403);
    expect(await res.text()).toContain("Bot");
  });

  it("gesperrte Kennung: kein Zugang", async () => {
    const kennung = await kennungFuer(NUTZER_ID, "vorschlag-secret");
    mockTokenTausch(); mockNutzer(); mockMitglied(200, { roles: [env.DISCORD_ROLE_ID] });
    mockSperrliste(`${kennung.toUpperCase()}  # Spam\n`); mockWiderruf();
    const res = await callback();
    expect(res.status).toBe(403);
    expect(await res.text()).toContain("gesperrt");
  });

  it("Sperrliste nicht erreichbar: Login klappt trotzdem (Action prueft verbindlich)", async () => {
    mockTokenTausch(); mockNutzer(); mockMitglied(200, { roles: [env.DISCORD_ROLE_ID] });
    mockSperrliste("", 500); mockWiderruf();
    expect((await callback()).status).toBe(302);
  });

  it("Discord-Fehler (z. B. Rate-Limit): 'fehlgeschlagen' statt falschem 'kein Mitglied'", async () => {
    mockTokenTausch(); mockNutzer(); mockMitglied(429, { message: "rate limited" }); mockWiderruf();
    const res = await callback();
    expect(res.status).toBe(502);
    expect(await res.text()).toContain("fehlgeschlagen");
  });

  it("Token-Tausch scheitert: 'fehlgeschlagen', kein Widerruf noetig", async () => {
    discord().intercept({ path: "/api/v10/oauth2/token", method: "POST" }).reply(400, { error: "invalid_grant" });
    expect((await callback()).status).toBe(502);
  });
});

describe("GET /", () => {
  async function sitzungsCookie(daten = {}) {
    const kennung = await kennungFuer(NUTZER_ID, "vorschlag-secret");
    const wert = await signiere(
      { id: NUTZER_ID, name: "Test <Fahrer>", kennung, exp: Math.floor(Date.now() / 1000) + 3600, ...daten },
      "session-secret");
    return { headers: { Cookie: `${SESSION_COOKIE}=${wert}` } };
  }

  it("ohne Sitzung: Anmeldeseite mit Sicherheits-Headern", async () => {
    const res = await aufruf("/");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Mit Discord anmelden");
    expect(html).toContain("Hier kann die Fahrzeugliste des ZENdomizers bearbeitet werden.");
    expect(html).not.toMatch(/<style|\sstyle=/);
    expect(res.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("mit Sitzung: Startseite, Name escaped", async () => {
    mockSperrliste();
    const res = await aufruf("/", await sitzungsCookie());
    const html = await res.text();
    expect(html).toContain("Test &lt;Fahrer&gt;");
    expect(html).not.toContain("Test <Fahrer>");
  });

  it("mit Sitzung, aber inzwischen gesperrt: Anmeldeseite", async () => {
    const kennung = await kennungFuer(NUTZER_ID, "vorschlag-secret");
    mockSperrliste(`${kennung}\n`);
    const res = await aufruf("/", await sitzungsCookie());
    expect(await res.text()).toContain("Mit Discord anmelden");
  });

  it("mit abgelaufener Sitzung: Anmeldeseite", async () => {
    const res = await aufruf("/", await sitzungsCookie({ exp: 1 }));
    expect(await res.text()).toContain("Mit Discord anmelden");
  });

  it("englisch per ?lang=en", async () => {
    expect(await (await aufruf("/?lang=en")).text()).toContain("Sign in with Discord");
  });
});

describe("POST /logout und Router", () => {
  it("meldet ab bei gleichem Ursprung", async () => {
    const res = await aufruf("/logout?lang=en", { method: "POST", headers: { Origin: ORIGIN } });
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe("/?lang=en");
    expect(res.headers.get("Set-Cookie")).toContain(`${SESSION_COOKIE}=;`);
  });

  it("lehnt fremden Ursprung ab", async () => {
    const res = await aufruf("/logout", { method: "POST", headers: { Origin: "https://boese.example" } });
    expect(res.status).toBe(403);
  });

  it("Formular-POST mit Origin null von derselben Seite: abgemeldet", async () => {
    const res = await aufruf("/logout", { method: "POST", headers: { Origin: "null", "Sec-Fetch-Site": "same-origin" } });
    expect(res.status).toBe(303);
  });

  it("Origin null von fremder Seite: abgelehnt", async () => {
    for (const site of ["cross-site", "same-site", "none"]) {
      const res = await aufruf("/logout", { method: "POST", headers: { Origin: "null", "Sec-Fetch-Site": site } });
      expect(res.status, site).toBe(403);
    }
  });

  it("Seiten senden Referrer-Policy same-origin (sonst Origin: null bei Formular-POSTs)", async () => {
    expect((await aufruf("/")).headers.get("Referrer-Policy")).toBe("same-origin");
  });

  it("lehnt fehlenden Origin-Header ab", async () => {
    expect((await aufruf("/logout", { method: "POST" })).status).toBe(403);
  });

  it("unbekannte Pfade und Methoden: 404", async () => {
    expect((await aufruf("/gibtsnicht")).status).toBe(404);
    expect((await aufruf("/", { method: "POST", headers: { Origin: ORIGIN } })).status).toBe(404);
    expect((await aufruf("/logout")).status).toBe(404);
  });
});
