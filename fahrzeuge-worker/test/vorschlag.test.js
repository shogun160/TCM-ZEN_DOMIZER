import { env, fetchMock } from "cloudflare:test";
import { describe, it, expect, beforeAll, beforeEach, afterEach } from "vitest";
import fixture from "../../.github/scripts/fixtures/signatur.json";
import {
  kanonisch, signaturFuer, pruefeEingabe, vorschlagsHash, kandidatHash, bereinigeName, bereinigeHinweis, baueVorschlag, Abgelehnt,
} from "../src/vorschlag.js";
import { baueNachher } from "../src/liste-logik.js";
import { prText, prTitel } from "../src/github.js";
import { handleVorschlag, MAX_PRO_TAG } from "../src/einreichen.js";
import { signiere, kennungFuer, SESSION_COOKIE } from "../src/session.js";

const CITROEN = { category: "Rally", bike: false, brand: "Citroën", model: "C3 Racing ", year: 2017, country: "france", era: "modern", top_tier: false };
const ABARTH = { category: "Street Tier 1", bike: false, brand: "Abarth", model: 500, year: 2008, country: "italy", era: "modern", top_tier: false };
const AUDI = { category: "Hypercar", bike: false, brand: "Audi", model: "RS 5 Coupé", year: 2018, country: "germany", era: "modern", top_tier: true };
const BESTAND = [CITROEN, ABARTH, AUDI];
const neuesAuto = (x = {}) => ({ category: "Hypercar", bike: false, brand: "Audi", model: "R8 V10 Plus", year: 2016, country: "germany", era: "modern", top_tier: true, ...x });
const pruefe = (e) => pruefeEingabe(e, BESTAND, 2026);
const abgelehnt = (e, muster) => expect(() => pruefe(e)).toThrow(muster);

describe("Signatur - gemeinsam mit der Action", () => {
  it("kanonische Form und Signatur stimmen byte-genau mit Python ueberein", async () => {
    expect(kanonisch(fixture.vorschlag)).toBe(fixture.kanonisch);
    expect(await signaturFuer(fixture.vorschlag, fixture.secret)).toBe(fixture.vorschlag.signatur);
  });
});

describe("pruefeEingabe", () => {
  it("akzeptiert ein neues Fahrzeug, auch mit neuer Marke und Sonderzeichen", () => {
    pruefe({ aktion: "neu", nachher: neuesAuto() });
    pruefe({ aktion: "neu", nachher: neuesAuto({ brand: "Jeep®", model: "Grand Cherokee SRT8®" }) });
    pruefe({ aktion: "neu", nachher: neuesAuto({ brand: "Pagani", model: "Utopia", country: "italy" }) });
  });
  it("Aenderung: unveraenderte Altlasten (Leerzeichen am Ende, Modell als Zahl) stoeren nicht", () => {
    pruefe({ aktion: "aendern", vorher: CITROEN, nachher: { ...CITROEN, year: 2018 } });
    pruefe({ aktion: "aendern", vorher: ABARTH, nachher: { ...ABARTH, top_tier: true } });
  });
  it("lehnt Loeschen und Unbekanntes ab", () => {
    abgelehnt({ aktion: "loeschen", vorher: CITROEN }, /Nur Hinzufügen/);
    abgelehnt({ aktion: "neu", nachher: { ...neuesAuto(), extra: 1 } }, /Ungültige/);
  });
  it("Feldregeln", () => {
    abgelehnt({ aktion: "neu", nachher: neuesAuto({ category: "Boot" }) }, /Kategorie/);
    abgelehnt({ aktion: "neu", nachher: neuesAuto({ country: "spain" }) }, /Land/);
    abgelehnt({ aktion: "neu", nachher: neuesAuto({ year: 1850 }) }, /Jahr/);
    abgelehnt({ aktion: "neu", nachher: neuesAuto({ year: "2016" }) }, /ganze Zahl/);
    abgelehnt({ aktion: "neu", nachher: neuesAuto({ model: "R8 " }) }, /Leerzeichen/);
    abgelehnt({ aktion: "neu", nachher: neuesAuto({ model: "R8​" }) }, /Steuerzeichen/);
    abgelehnt({ aktion: "neu", nachher: neuesAuto({ model: "x".repeat(81) }) }, /zu lang/);
    abgelehnt({ aktion: "neu", nachher: neuesAuto({ brand: "AUDI" }) }, /„Audi“/);
  });
  it("Feld wird fuer die Markierung im Formular mitgeliefert", () => {
    try {
      pruefe({ aktion: "neu", nachher: neuesAuto({ year: 1850 }) });
    } catch (err) {
      expect(err).toBeInstanceOf(Abgelehnt);
      expect(err.feld).toBe("year");
    }
  });
  it("Dubletten: gleiche Kategorie nein, andere Kategorie und Sonderedition ja", () => {
    abgelehnt({ aktion: "neu", nachher: neuesAuto({ model: "rs 5  coupé", year: 2018 }) }, /schon/);
    pruefe({ aktion: "neu", nachher: neuesAuto({ model: "RS 5 Coupé", year: 2018, category: "Rally" }) });
    pruefe({ aktion: "neu", nachher: neuesAuto({ model: "RS 5 Coupé Red Bull Ed.", year: 2018 }) });
  });
  it("Aenderung: vorher fehlt, ist doppelt, nichts geaendert, wird zur Dublette", () => {
    abgelehnt({ aktion: "aendern", vorher: { ...CITROEN, year: 1999 }, nachher: CITROEN }, /inzwischen/);
    expect(() => pruefeEingabe({ aktion: "aendern", vorher: CITROEN, nachher: { ...CITROEN, year: 2018 } }, [CITROEN, CITROEN], 2026)).toThrow(/mehrfach/);
    abgelehnt({ aktion: "aendern", vorher: CITROEN, nachher: CITROEN }, /nichts geändert/);
    abgelehnt({ aktion: "aendern", vorher: CITROEN, nachher: { ...AUDI } }, /schon/);
  });
  it("Ignorieren: nur Drift, Kandidat und Begruendung Pflicht, kein Fahrzeug", () => {
    const tf = { schluessel: "d1|Drift", name: "Mazda RX7" };
    pruefe({ aktion: "ignorieren", tunerfest: tf, hinweis: "Lenkung blockiert" });
    abgelehnt({ aktion: "ignorieren", tunerfest: { ...tf, schluessel: "d1|Hypercar" }, hinweis: "x" }, /nur bei Drift/);
    abgelehnt({ aktion: "ignorieren", tunerfest: tf, hinweis: "" }, /Begründung/);
    abgelehnt({ aktion: "ignorieren", tunerfest: tf }, /Begründung/);
    abgelehnt({ aktion: "ignorieren", hinweis: "x" }, /Ungültige/);
    abgelehnt({ aktion: "ignorieren", tunerfest: tf, hinweis: "x", nachher: neuesAuto() }, /Ungültige/);
  });
  it("TunerFest-Herkunft: nur bei neu, genau schluessel + name, Kategorie aus der Garage", () => {
    const tf = { schluessel: "7fad28db-7aed|Hypercar", name: "Audi R8 V10 Plus" };
    pruefe({ aktion: "neu", nachher: neuesAuto(), tunerfest: tf });
    abgelehnt({ aktion: "aendern", vorher: CITROEN, nachher: { ...CITROEN, year: 2018 }, tunerfest: tf }, /Ungültige/);
    abgelehnt({ aktion: "neu", nachher: neuesAuto(), tunerfest: { ...tf, schluessel: "x|Boot" } }, /Ungültige/);
    abgelehnt({ aktion: "neu", nachher: neuesAuto(), tunerfest: { ...tf, schluessel: "x y|Hypercar" } }, /Ungültige/);
    abgelehnt({ aktion: "neu", nachher: neuesAuto(), tunerfest: { schluessel: tf.schluessel } }, /Ungültige/);
    abgelehnt({ aktion: "neu", nachher: neuesAuto(), tunerfest: { ...tf, extra: 1 } }, /Ungültige/);
    abgelehnt({ aktion: "neu", nachher: neuesAuto(), tunerfest: { ...tf, name: "" } }, /TunerFest-Name/);
  });
});

describe("Hilfsfunktionen", () => {
  it("bereinigeName entfernt unsichtbare Zeichen, kuerzt auf 32, faellt zurueck", () => {
    expect(bereinigeName("Max‍🏎️")).toBe("Max🏎️".replace("‍", ""));
    expect([...bereinigeName("x".repeat(50))].length).toBe(32);
    expect(bereinigeName("​")).toBe("Unbekannt");
  });
  it("bereinigeHinweis macht eine Zeile daraus", () => {
    expect(bereinigeHinweis(" a\n\n b\tc ")).toBe("a b c");
    expect(bereinigeHinweis(undefined)).toBe("");
  });
  it("Hash: gleich fuer dasselbe Fahrzeug, neu normalisiert", async () => {
    expect(await vorschlagsHash("aendern", CITROEN)).toBe(await vorschlagsHash("aendern", { ...CITROEN }));
    expect(await vorschlagsHash("aendern", CITROEN)).not.toBe(await vorschlagsHash("aendern", { ...CITROEN, year: 2018 }));
    expect(await vorschlagsHash("neu", neuesAuto())).toBe(await vorschlagsHash("neu", neuesAuto({ model: "r8  v10 plus", top_tier: false })));
    expect(await vorschlagsHash("neu", neuesAuto())).toMatch(/^[0-9a-f]{24}$/);
  });
  it("baueNachher behaelt unveraenderte Felder exakt und bereinigt geaenderte", () => {
    const werte = { ...Object.fromEntries(Object.entries(CITROEN).map(([k, v]) => [k, typeof v === "boolean" ? v : String(v)])) };
    expect(baueNachher(werte, CITROEN)).toEqual(CITROEN);
    expect(baueNachher({ ...werte, year: "2018" }, CITROEN).year).toBe(2018);
    expect(baueNachher({ ...werte, model: "  C3   Racing  " }, CITROEN).model).toBe("C3 Racing");
    const abarth = baueNachher({ ...werte, ...ABARTH, model: "500", year: "2008", top_tier: true }, ABARTH);
    expect(abarth.model).toBe(500);
    expect(Object.keys(baueNachher(werte, null))).toEqual(["category", "bike", "brand", "model", "year", "country", "era", "top_tier"]);
  });
  it("PR-Titel und -Text entschaerfen Nutzertext", () => {
    const v = { aktion: "neu", nachher: neuesAuto({ model: "@admin `x`" }), von: "a@b", kennung: "0011223344556677", hinweis: "```boom" };
    expect(prTitel(v)).not.toMatch(/@a/);
    const text = prText(v);
    expect(text).not.toMatch(/@admin|a@b/);
    expect(text.match(/```/g)).toHaveLength(4);
  });
});

// --- POST /api/vorschlag ---------------------------------------------------------

const ORIGIN = "https://fahrzeuge.example.dev";
const NUTZER = "111111111111111111";
const testEnv = () => ({ ...env, SESSION_SECRET: "session-secret", VORSCHLAG_SECRET: "vorschlag-secret", GITHUB_TOKEN: "ghp_test" });
const REPO = `/repos/${env.GITHUB_REPO}`;
const gh = () => fetchMock.get("https://api.github.com");

beforeAll(() => {
  fetchMock.activate();
  fetchMock.disableNetConnect();
});
afterEach(() => fetchMock.assertNoPendingInterceptors());
beforeEach(async () => {
  const keys = await env.FAHRZEUGE.list();
  for (const k of keys.keys) await env.FAHRZEUGE.delete(k.name);
});

async function anfrage(body, { origin = ORIGIN, sitzung = true } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (origin) headers.Origin = origin;
  if (sitzung) {
    const kennung = await kennungFuer(NUTZER, "vorschlag-secret");
    const wert = await signiere({ id: NUTZER, name: "Test‍Fahrer", kennung, exp: Math.floor(Date.now() / 1000) + 600 }, "session-secret");
    headers.Cookie = `${SESSION_COOKIE}=${wert}`;
  }
  return new Request(`${ORIGIN}/api/vorschlag`, { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) });
}
function mockSperrliste() {
  fetchMock.get("https://raw.githubusercontent.com").intercept({ path: `/${env.GITHUB_REPO}/main/cars/vorschlaege/sperrliste.txt` }).reply(200, "# leer\n");
}
function mockMain() {
  gh().intercept({ path: `${REPO}/git/ref/heads/main` }).reply(200, { object: { sha: "mainsha" } });
  gh().intercept({ path: `${REPO}/contents/cars/vehicles.json?ref=mainsha` }).reply(200, JSON.stringify(BESTAND));
}
function mockOffen(prs = []) {
  gh().intercept({ path: `${REPO}/pulls?state=open&per_page=100&base=main` }).reply(200, prs);
}
const rufe = async (body, opts) => handleVorschlag(await anfrage(body, opts), testEnv(), new Date("2026-12-10T20:15:00.123Z"));

describe("POST /api/vorschlag", () => {
  it("Erfolg: Branch, signierte Datei, PR, Label - und Rate-Zaehler", async () => {
    mockSperrliste(); mockMain(); mockOffen();
    const gesendet = {};
    const merke = (name, status, antwort) => (opts) => { gesendet[name] = JSON.parse(opts.body); return { statusCode: status, data: antwort }; };
    gh().intercept({ path: `${REPO}/git/refs`, method: "POST" }).reply(merke("ref", 201, {}));
    gh().intercept({ path: (p) => p.startsWith(`${REPO}/contents/cars/vorschlaege/`), method: "PUT" }).reply(merke("datei", 201, {}));
    gh().intercept({ path: `${REPO}/pulls`, method: "POST" }).reply(merke("pr", 201, { number: 7, html_url: "https://github.com/x/pull/7" }));
    gh().intercept({ path: `${REPO}/issues/7/labels`, method: "POST" }).reply(merke("label", 200, []));

    const res = await rufe({ aktion: "neu", nachher: neuesAuto(), hinweis: "Quelle:\nSpiel" });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, pr: "https://github.com/x/pull/7" });

    const hash = await vorschlagsHash("neu", neuesAuto());
    expect(gesendet.ref).toEqual({ ref: `refs/heads/vorschlag/${hash}`, sha: "mainsha" });
    expect(gesendet.datei.branch).toBe(`vorschlag/${hash}`);
    const datei = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(gesendet.datei.content), (c) => c.charCodeAt(0))));
    expect(datei).toMatchObject({ aktion: "neu", nachher: neuesAuto(), von: "TestFahrer", hinweis: "Quelle: Spiel", erstellt: "2026-12-10T20:15:00Z" });
    expect(datei.kennung).toBe(await kennungFuer(NUTZER, "vorschlag-secret"));
    expect(datei.signatur).toBe(await signaturFuer(datei, "vorschlag-secret"));
    expect(gesendet.pr).toMatchObject({ head: `vorschlag/${hash}`, base: "main" });
    expect(gesendet.label).toEqual({ labels: ["vorschlag"] });
    expect(await env.FAHRZEUGE.get(`rl:${NUTZER}:2026-12-10`)).toBe("1");
  });

  it("ohne gleichen Ursprung 403, ohne Sitzung 401", async () => {
    expect((await rufe({}, { origin: null })).status).toBe(403);
    expect((await rufe({}, { sitzung: false })).status).toBe(401);
  });

  it("Honeypot und kaputtes JSON: 400", async () => {
    mockSperrliste();
    expect((await rufe({ aktion: "neu", nachher: neuesAuto(), website: "spam" })).status).toBe(400);
    mockSperrliste();
    expect((await rufe("{kaputt")).status).toBe(400);
  });

  it("Rate-Limit: nach 20 am Tag ist Schluss, ohne GitHub zu fragen", async () => {
    await env.FAHRZEUGE.put(`rl:${NUTZER}:2026-12-10`, String(MAX_PRO_TAG));
    mockSperrliste();
    const res = await rufe({ aktion: "neu", nachher: neuesAuto() });
    expect(res.status).toBe(429);
  });

  it("Pruefung scheitert: 422 mit Feld, kein PR", async () => {
    mockSperrliste(); mockMain();
    const res = await rufe({ aktion: "neu", nachher: neuesAuto({ country: "spain" }) });
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ ok: false, feld: "country" });
  });

  it("schon offener Vorschlag fuer dasselbe Fahrzeug: 422 mit Link", async () => {
    const hash = await vorschlagsHash("aendern", CITROEN);
    mockSperrliste(); mockMain();
    mockOffen([{ head: { ref: `vorschlag/${hash}` }, labels: [{ name: "vorschlag" }], html_url: "https://github.com/x/pull/3" }]);
    const res = await rufe({ aktion: "aendern", vorher: CITROEN, nachher: { ...CITROEN, year: 2018 } });
    expect(res.status).toBe(422);
    expect((await res.json()).url).toBe("https://github.com/x/pull/3");
  });

  it("Branch existiert schon (Wettlauf): 422", async () => {
    mockSperrliste(); mockMain(); mockOffen();
    gh().intercept({ path: `${REPO}/git/refs`, method: "POST" }).reply(422, { message: "Reference already exists" });
    gh().intercept({ path: (p) => p.startsWith(`${REPO}/pulls?`) && p.includes("state=all") && p.includes("head=") }).reply(200, [{ html_url: "https://github.com/x/pull/9" }]);
    const res = await rufe({ aktion: "neu", nachher: neuesAuto() });
    expect(res.status).toBe(422);
    expect((await res.json()).url).toBe("https://github.com/x/pull/9");
  });

  it("PR anlegen scheitert: Branch wird aufgeraeumt, 502, kein Rate-Zaehler", async () => {
    mockSperrliste(); mockMain(); mockOffen();
    gh().intercept({ path: `${REPO}/git/refs`, method: "POST" }).reply(201, {});
    gh().intercept({ path: (p) => p.startsWith(`${REPO}/contents/cars/vorschlaege/`), method: "PUT" }).reply(201, {});
    gh().intercept({ path: `${REPO}/pulls`, method: "POST" }).reply(500, {});
    gh().intercept({ path: (p) => p.startsWith(`${REPO}/git/refs/heads/vorschlag/`), method: "DELETE" }).reply(204, "");
    const res = await rufe({ aktion: "neu", nachher: neuesAuto() });
    expect(res.status).toBe(502);
    expect(await env.FAHRZEUGE.get(`rl:${NUTZER}:2026-12-10`)).toBeNull();
  });

  it("zu viele offene Vorschlaege: 422", async () => {
    mockSperrliste(); mockMain();
    mockOffen(Array.from({ length: 50 }, (_, i) => ({ head: { ref: `vorschlag/${String(i).padStart(24, "0")}` }, labels: [{ name: "vorschlag" }], html_url: "x" })));
    expect((await rufe({ aktion: "neu", nachher: neuesAuto() })).status).toBe(422);
  });
});

describe("Vorschlag aus TunerFest-Kandidat", () => {
  const TF = { schluessel: "abc-1|Hypercar", name: "Audi R8 V10 Plus" };
  const mockKarte = (status, daten) =>
    gh().intercept({ path: `${REPO}/contents/cars/tunerfest-map.json?ref=mainsha` }).reply(status, JSON.stringify(daten));

  it("Hash haengt am Kandidaten, nicht am Namen", async () => {
    expect(await vorschlagsHash("neu", neuesAuto(), TF)).toBe(await kandidatHash(TF.schluessel));
    expect(await vorschlagsHash("neu", neuesAuto({ model: "anders" }), TF)).toBe(await kandidatHash(TF.schluessel));
    expect(await kandidatHash(TF.schluessel)).not.toBe(await vorschlagsHash("neu", neuesAuto()));
  });

  it("Erfolg: Herkunft in Datei und PR-Text, Branch aus dem Kandidaten", async () => {
    mockSperrliste(); mockMain(); mockKarte(200, {}); mockOffen();
    const gesendet = {};
    const merke = (name, status, antwort) => (opts) => { gesendet[name] = JSON.parse(opts.body); return { statusCode: status, data: antwort }; };
    gh().intercept({ path: `${REPO}/git/refs`, method: "POST" }).reply(merke("ref", 201, {}));
    gh().intercept({ path: (p) => p.startsWith(`${REPO}/contents/cars/vorschlaege/`), method: "PUT" }).reply(merke("datei", 201, {}));
    gh().intercept({ path: `${REPO}/pulls`, method: "POST" }).reply(merke("pr", 201, { number: 8, html_url: "https://github.com/x/pull/8" }));
    gh().intercept({ path: `${REPO}/issues/8/labels`, method: "POST" }).reply(merke("label", 200, []));

    const res = await rufe({ aktion: "neu", nachher: neuesAuto(), tunerfest: TF });
    expect(res.status).toBe(201);
    expect(gesendet.ref.ref).toBe(`refs/heads/vorschlag/${await kandidatHash(TF.schluessel)}`);
    const datei = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(gesendet.datei.content), (c) => c.charCodeAt(0))));
    expect(datei.tunerfest).toEqual(TF);
    expect(datei.signatur).toBe(await signaturFuer(datei, "vorschlag-secret"));
    expect(gesendet.pr.body).toContain("TunerFest: Audi R8 V10 Plus (abc-1|Hypercar)");
  });

  it("Kandidat inzwischen zugeordnet: 422, kein PR", async () => {
    mockSperrliste(); mockMain(); mockKarte(200, { [TF.schluessel]: { tunerfest: "x", ignore: "Grund" } });
    const res = await rufe({ aktion: "neu", nachher: neuesAuto(), tunerfest: TF });
    expect(res.status).toBe(422);
    expect((await res.json()).fehler).toMatch(/inzwischen zugeordnet/);
  });

  it("Ignorieren: Datei ohne Fahrzeug, Grund im Hinweis, eigener PR-Text", async () => {
    const DRIFT = { schluessel: "d1|Drift", name: "Mazda RX7" };
    mockSperrliste(); mockMain(); mockKarte(200, {}); mockOffen();
    const gesendet = {};
    const merke = (name, status, antwort) => (opts) => { gesendet[name] = JSON.parse(opts.body); return { statusCode: status, data: antwort }; };
    gh().intercept({ path: `${REPO}/git/refs`, method: "POST" }).reply(merke("ref", 201, {}));
    gh().intercept({ path: (p) => p.startsWith(`${REPO}/contents/cars/vorschlaege/`), method: "PUT" }).reply(merke("datei", 201, {}));
    gh().intercept({ path: `${REPO}/pulls`, method: "POST" }).reply(merke("pr", 201, { number: 9, html_url: "https://github.com/x/pull/9" }));
    gh().intercept({ path: `${REPO}/issues/9/labels`, method: "POST" }).reply(merke("label", 200, []));

    const res = await rufe({ aktion: "ignorieren", tunerfest: DRIFT, hinweis: "Lenkung blockiert bei sensitiven Lenkungseinstellungen" });
    expect(res.status).toBe(201);
    expect(gesendet.ref.ref).toBe(`refs/heads/vorschlag/${await kandidatHash(DRIFT.schluessel)}`);
    const datei = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(gesendet.datei.content), (c) => c.charCodeAt(0))));
    expect(datei).not.toHaveProperty("nachher");
    expect(datei).toMatchObject({ aktion: "ignorieren", tunerfest: DRIFT, hinweis: "Lenkung blockiert bei sensitiven Lenkungseinstellungen" });
    expect(datei.signatur).toBe(await signaturFuer(datei, "vorschlag-secret"));
    expect(gesendet.pr.title).toBe("Drift-Kandidat nicht übernehmen: Mazda RX7");
    expect(gesendet.pr.body).toContain("Grund:     Lenkung blockiert");
  });

  it("ungueltige Herkunft: 422, ohne die Zuordnungsliste zu laden", async () => {
    mockSperrliste(); mockMain();
    const res = await rufe({ aktion: "neu", nachher: neuesAuto(), tunerfest: { schluessel: "kaputt" } });
    expect(res.status).toBe(422);
  });
});

describe("baueVorschlag", () => {
  it("setzt vorher nur bei Aenderung und signiert", async () => {
    const v = await baueVorschlag({ aktion: "neu", nachher: neuesAuto(), hinweis: "" }, { name: "A", kennung: "0011223344556677" }, "s", new Date("2026-01-01T00:00:00Z"));
    expect(v).not.toHaveProperty("vorher");
    expect(v.erstellt).toBe("2026-01-01T00:00:00Z");
    expect(v.signatur).toBe(await signaturFuer(v, "s"));
  });
});
