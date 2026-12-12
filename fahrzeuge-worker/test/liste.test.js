import { env, fetchMock, createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { describe, it, expect, beforeAll, afterEach } from "vitest";
import worker from "../worker.js";
import { zustandAusParams, paramsAusZustand, filtern, sortieren, auswahlwerte, aeraVorschlag } from "../src/liste-logik.js";
import { KATEGORIEN } from "../src/kategorien.js";
import { clientSkript } from "../src/client.js";
import { signiere, kennungFuer, SESSION_COOKIE } from "../src/session.js";

const F = [
  { category: "Hypercar", bike: false, brand: "Ford", model: "GT", year: 2005, country: "usa", era: "modern", top_tier: true },
  { category: "Rally", bike: false, brand: "Ford", model: "GT", year: 2005, country: "usa", era: "modern", top_tier: false },
  { category: "Rally", bike: false, brand: "Citroën", model: "C3 Racing ", year: 2017, country: "france", era: "modern", top_tier: false },
  { category: "Street Tier 1", bike: false, brand: "Abarth", model: 500, year: 2008, country: "italy", era: "modern", top_tier: false },
  { category: "Motocross", bike: true, brand: "KTM", model: "450 EXC", year: 2015, country: "austria", era: "modern", top_tier: false },
  { category: "Street Tier 2", bike: false, brand: "Jeep®", model: "Wrangler", year: 1987, country: "usa", era: "classic", top_tier: false },
];
const leer = () => zustandAusParams(new URLSearchParams());

describe("Zustand und URL", () => {
  it("Standard: nach Marke aufsteigend, keine Filter", () => {
    expect(leer()).toEqual({ kat: "", marke: "", land: "", aera: "", bike: "", top: "", q: "", sort: "brand", dir: "asc" });
  });
  it("unbekannte Werte fallen auf den Standard zurueck", () => {
    const z = zustandAusParams(new URLSearchParams("sort=hack&dir=x&bike=vielleicht"));
    expect([z.sort, z.dir, z.bike]).toEqual(["brand", "asc", ""]);
  });
  it("Hin- und Rueckweg ueber die URL ist verlustfrei", () => {
    const z = { ...leer(), kat: "Rally", q: "ford gt", bike: "nein", sort: "year", dir: "desc" };
    expect(zustandAusParams(paramsAusZustand(z, "de"))).toEqual(z);
    expect(paramsAusZustand(leer(), "en").toString()).toBe("lang=en");
  });
});

describe("filtern", () => {
  const f = (z) => filtern(F, { ...leer(), ...z });
  it("ohne Filter alles", () => expect(f({})).toHaveLength(6));
  it("nach Kategorie, Land, Aera", () => {
    expect(f({ kat: "Rally" })).toHaveLength(2);
    expect(f({ land: "usa", aera: "classic" }).map((v) => v.model)).toEqual(["Wrangler"]);
  });
  it("Bike und Top Tier als ja/nein", () => {
    expect(f({ bike: "ja" }).map((v) => v.brand)).toEqual(["KTM"]);
    expect(f({ top: "ja" })).toHaveLength(1);
    expect(f({ top: "nein" })).toHaveLength(5);
  });
  it("Suche: alle Woerter, ohne Akzente und Gross-/Kleinschreibung, Modell als Zahl", () => {
    expect(f({ q: "ford gt" })).toHaveLength(2);
    expect(f({ q: "citroen c3" })).toHaveLength(1);
    expect(f({ q: "  ABARTH   500 " })).toHaveLength(1);
    expect(f({ q: "jeep" })).toHaveLength(1);
    expect(f({ q: "ford wrangler" })).toHaveLength(0);
  });
});

describe("sortieren", () => {
  it("nach Marke, bei Gleichstand nach Modell/Jahr; Akzente wie Grundbuchstaben", () => {
    expect(sortieren(F, "brand", "asc", "de").map((v) => v.brand)).toEqual(["Abarth", "Citroën", "Ford", "Ford", "Jeep®", "KTM"]);
  });
  it("Jahr numerisch, absteigend", () => {
    expect(sortieren(F, "year", "desc", "de").map((v) => v.year)).toEqual([2017, 2015, 2008, 2005, 2005, 1987]);
  });
  it("nach angezeigtem Text (uebersetztes Land)", () => {
    const anzeige = (s, w) => (s === "country" ? { usa: "USA", france: "Frankreich", italy: "Italien", austria: "Österreich" }[w] : w);
    expect(sortieren(F, "country", "asc", "de", anzeige).map((v) => v.country))
      .toEqual(["france", "italy", "austria", "usa", "usa", "usa"]);
  });
  it("veraendert die Eingabe nicht", () => {
    const kopie = [...F];
    sortieren(F, "year", "asc", "de");
    expect(F).toEqual(kopie);
  });
});

describe("aeraVorschlag", () => {
  it("vor 2000 klassisch, ab 2000 modern", () => {
    expect(aeraVorschlag("1999")).toBe("classic");
    expect(aeraVorschlag("2000")).toBe("modern");
    expect(aeraVorschlag(1930)).toBe("classic");
    expect(aeraVorschlag(" 2024 ")).toBe("modern");
  });
  it("ohne vollstaendiges Jahr kein Vorschlag", () => {
    for (const w of ["", "19", "abc", null, undefined, "20245"]) expect(aeraVorschlag(w)).toBeNull();
  });
});

describe("Kategorien", () => {
  it("jede Kategorie hat eine Akzentfarbe; Logos nur fuer vorhandene Dateien", () => {
    for (const [name, k] of Object.entries(KATEGORIEN)) {
      expect(k.akzent, name).toMatch(/^#[0-9a-f]{6}$/);
      if (k.logo) expect(k.logo).toMatch(/^[A-Za-z0-9_]+$/);
      else expect(k.kurz).toBeTruthy();
    }
  });
});

describe("auswahlwerte", () => {
  it("eindeutig und sortiert", () => {
    expect(auswahlwerte(F, "brand", "de")).toEqual(["Abarth", "Citroën", "Ford", "Jeep®", "KTM"]);
  });
});

describe("Browser-Skript", () => {
  it("enthaelt jede Logikfunktion und ruft die Seite auf", () => {
    const s = clientSkript();
    for (const name of ["zustandAusParams", "paramsAusZustand", "filtern", "sortieren", "auswahlwerte", "baueNachher", "aeraVorschlag"]) {
      expect(s).toContain(`${name}: function ${name}(`);
    }
    expect(s).toContain("/api/fahrzeuge");
    expect(s).not.toMatch(/innerHTML/);
  });

  it("definiert __name, bevor irgendetwas laeuft (Wrangler-Bundle fuegt __name-Aufrufe ein)", () => {
    // Ohne diesen Ersatz stuerzt die Liste im Browser mit "__name is not
    // defined" ab - die Tests hier laufen ungebuendelt und merken das sonst nicht.
    expect(clientSkript()).toMatch(/^"use strict";\nvar __name = function \(fn\) \{ return fn; \};\n\(function listeClient/);
  });
});

// --- Worker-Routen ------------------------------------------------------------

const ORIGIN = "https://fahrzeuge.example.dev";
const testEnv = () => ({ ...env, SESSION_SECRET: "session-secret", VORSCHLAG_SECRET: "vorschlag-secret", GITHUB_TOKEN: "ghp_test" });

beforeAll(() => {
  fetchMock.activate();
  fetchMock.disableNetConnect();
});
afterEach(() => fetchMock.assertNoPendingInterceptors());

function mockSperrliste() {
  fetchMock.get("https://raw.githubusercontent.com")
    .intercept({ path: `/${env.GITHUB_REPO}/main/cars/vorschlaege/sperrliste.txt` }).reply(200, "# leer\n");
}
// Bestand kommt von main ueber die GitHub-API (ohne Pages-Cache).
function mockMain(status, daten) {
  fetchMock.get("https://api.github.com")
    .intercept({ path: `/repos/${env.GITHUB_REPO}/contents/cars/vehicles.json?ref=main` })
    .reply(status, typeof daten === "string" ? daten : JSON.stringify(daten));
}
function mockDatei(pfad, status, daten) {
  fetchMock.get("https://api.github.com")
    .intercept({ path: `/repos/${env.GITHUB_REPO}/contents/${pfad}?ref=main` })
    .reply(status, typeof daten === "string" ? daten : JSON.stringify(daten));
}
function mockOffen(prs = []) {
  fetchMock.get("https://api.github.com")
    .intercept({ path: (p) => p.startsWith(`/repos/${env.GITHUB_REPO}/pulls?`) && p.includes("state=open") })
    .reply(200, prs);
}
function mockPages(pfad, status, daten) {
  const basis = new URL(env.PAGES_URL);
  fetchMock.get(basis.origin).intercept({ path: `${basis.pathname}${pfad}` }).reply(status, daten);
}
async function mitSitzung() {
  const kennung = await kennungFuer("1", "vorschlag-secret");
  const wert = await signiere({ id: "1", name: "A", kennung, exp: Math.floor(Date.now() / 1000) + 600 }, "session-secret");
  return { headers: { Cookie: `${SESSION_COOKIE}=${wert}` } };
}
async function aufruf(pfad, init = {}) {
  const ctx = createExecutionContext();
  const res = await worker.fetch(new Request(`${ORIGIN}${pfad}`, init), testEnv(), ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

describe("GET /api/fahrzeuge", () => {
  it("ohne Sitzung: 401, kein Abruf bei GitHub", async () => {
    expect((await aufruf("/api/fahrzeuge")).status).toBe(401);
  });

  it("mit Sitzung: Bestand und Uebersetzungen der Sprache", async () => {
    mockSperrliste();
    mockMain(200, F); mockOffen();
    mockPages("/translations/i18n.json", 200, { de: { country_usa: "USA", era_classic: "Klassisch", anderes: "x" }, en: { country_usa: "USA (en)" } });
    const res = await aufruf("/api/fahrzeuge?lang=de", await mitSitzung());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const daten = await res.json();
    expect(daten.fahrzeuge).toHaveLength(6);
    expect(daten.laender).toEqual({ usa: "USA" });
    expect(daten.aeren).toEqual({ classic: "Klassisch" });
    expect(daten.offen).toEqual({});
  });

  it("markiert Fahrzeuge mit offenem Aenderungsvorschlag", async () => {
    const { aenderungsHash } = await import("../src/vorschlag.js");
    mockSperrliste();
    mockMain(200, F);
    mockOffen([{ head: { ref: `vorschlag/${await aenderungsHash(F[2])}` }, labels: [{ name: "vorschlag" }], html_url: "https://github.com/x/pull/1" }]);
    mockPages("/translations/i18n.json", 200, {});
    const daten = await (await aufruf("/api/fahrzeuge", await mitSitzung())).json();
    expect(daten.offen).toEqual({ 2: "https://github.com/x/pull/1" });
  });

  it("Uebersetzungen fehlen: Liste kommt trotzdem", async () => {
    mockSperrliste();
    mockMain(200, F); mockOffen();
    mockPages("/translations/i18n.json", 404, "weg");
    const daten = await (await aufruf("/api/fahrzeuge", await mitSitzung())).json();
    expect(daten.fahrzeuge).toHaveLength(6);
    expect(daten.laender).toEqual({});
  });

  it("TunerFest-Kandidaten: ohne schon zugeordnete, mit Link bei laufendem Vorschlag", async () => {
    const { kandidatHash } = await import("../src/vorschlag.js");
    const nachher = { category: "Hypercar", bike: false, brand: "Ford", model: "GT Neu", year: 2024, country: "usa", era: "modern", top_tier: true };
    const kandidaten = [
      { schluessel: "a|Hypercar", tunerfest: "Ford GT Neu", stufe: "meta", tunes: 3, drift: false, nachher },
      { schluessel: "b|Hypercar", tunerfest: "Ford GT Alt", stufe: null, tunes: 1, drift: false, nachher },
      { schluessel: "c|Drift", tunerfest: "Ford Drift", stufe: null, tunes: 1, drift: true, nachher: { ...nachher, category: "Drift" } },
    ];
    mockSperrliste();
    mockMain(200, F);
    mockDatei("cars/tunerfest-kandidaten.json", 200, { stand: "x", kandidaten });
    mockDatei("cars/tunerfest-map.json", 200, { "b|Hypercar": { tunerfest: "Ford GT Alt", ignore: "Grund" } });
    mockOffen([{ head: { ref: `vorschlag/${await kandidatHash("c|Drift")}` }, labels: [{ name: "vorschlag" }], html_url: "https://github.com/x/pull/9" }]);
    mockPages("/translations/i18n.json", 200, {});
    const daten = await (await aufruf("/api/fahrzeuge", await mitSitzung())).json();
    expect(daten.kandidaten.map((k) => k.schluessel)).toEqual(["a|Hypercar", "c|Drift"]);
    expect(daten.kandidaten[0].pr).toBeUndefined();
    expect(daten.kandidaten[1].pr).toBe("https://github.com/x/pull/9");
  });

  it("Kandidatendateien fehlen: Liste kommt ohne Kandidaten", async () => {
    mockSperrliste();
    mockMain(200, F); mockOffen();
    mockDatei("cars/tunerfest-kandidaten.json", 404, "weg");
    mockDatei("cars/tunerfest-map.json", 404, "weg");
    mockPages("/translations/i18n.json", 200, {});
    const daten = await (await aufruf("/api/fahrzeuge", await mitSitzung())).json();
    expect(daten.fahrzeuge).toHaveLength(6);
    expect(daten.kandidaten).toEqual([]);
  });

  it("Bestand nicht ladbar: 502 ohne Details", async () => {
    mockSperrliste();
    mockMain(500, "kaputt");
    mockPages("/translations/i18n.json", 200, {});
    const res = await aufruf("/api/fahrzeuge", await mitSitzung());
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("github");
  });
});

describe("Listenseite und Skript", () => {
  it("Listenseite laedt das Skript, erlaubt nur eigene Skripte, bettet Texte sicher ein", async () => {
    mockSperrliste();
    const res = await aufruf("/?lang=en", await mitSitzung());
    const html = await res.text();
    expect(html).toContain('<script src="/liste.js" defer></script>');
    expect(html).toContain('id="texte"');
    expect(html).toContain("Sort by");
    const csp = res.headers.get("Content-Security-Policy");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("connect-src 'self'");
    for (const d of ["style-src 'self'", "img-src 'self'", "font-src 'self'"]) expect(csp).toContain(d);
    expect(csp).not.toContain("unsafe-inline");
    // Mit style-src 'self' wuerden Inline-Styles blockiert - es darf keine geben.
    expect(html).not.toMatch(/<style|\sstyle=/);
    expect(html).toContain('<link rel="stylesheet" href="/stil.css">');
    expect(html).toContain('<link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32.png">');
    const json = html.match(/<script type="application\/json" id="texte">(.*?)<\/script>/s)[1];
    expect(json).not.toMatch(/[<>]/);
    const texte = JSON.parse(json);
    expect(texte.spalten.brand).toBe("Brand");
    expect(texte.kategorien.Rally.akzent).toBe(KATEGORIEN.Rally.akzent);
    expect(html).toContain('data-sort="year"');
    expect(html).toContain('id="v-era-vorschlag"');
  });

  it("/liste.js wird als JavaScript ausgeliefert, auch ohne Sitzung (enthaelt keine Daten)", async () => {
    const res = await aufruf("/liste.js");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/javascript");
    expect(await res.text()).toBe(clientSkript());
  });
});
