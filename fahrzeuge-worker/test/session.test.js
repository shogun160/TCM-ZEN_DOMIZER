import { describe, it, expect } from "vitest";
import { signiere, pruefeSigniert, kennungFuer, leseCookie } from "../src/session.js";
import { parseSperrliste } from "../src/sperrliste.js";

const SECRET = "test-session-secret";
const jetzt = () => Math.floor(Date.now() / 1000);

describe("signierte Sitzung", () => {
  it("liefert die Nutzdaten fuer einen gueltigen Wert", async () => {
    const wert = await signiere({ id: "1", name: "A", exp: jetzt() + 60 }, SECRET);
    expect(await pruefeSigniert(wert, SECRET)).toMatchObject({ id: "1", name: "A" });
  });

  it("lehnt abgelaufene Werte ab", async () => {
    const wert = await signiere({ id: "1", exp: jetzt() - 1 }, SECRET);
    expect(await pruefeSigniert(wert, SECRET)).toBeNull();
  });

  it("lehnt einen anderen Schluessel ab", async () => {
    const wert = await signiere({ id: "1", exp: jetzt() + 60 }, SECRET);
    expect(await pruefeSigniert(wert, "anderes-secret")).toBeNull();
  });

  it("lehnt veraenderte Nutzdaten ab (z. B. andere ID)", async () => {
    const wert = await signiere({ id: "1", exp: jetzt() + 60 }, SECRET);
    const [, sig] = wert.split(".");
    const gefaelscht = btoa(JSON.stringify({ id: "2", exp: jetzt() + 60 })).replace(/=+$/, "");
    expect(await pruefeSigniert(`${gefaelscht}.${sig}`, SECRET)).toBeNull();
  });

  it("lehnt Muell ab, ohne zu werfen", async () => {
    for (const wert of [null, "", "abc", "a.b.c", "!!!.???", "e30.AAAA"]) {
      expect(await pruefeSigniert(wert, SECRET)).toBeNull();
    }
  });

  it("lehnt Nutzdaten ohne exp ab", async () => {
    const wert = await signiere({ id: "1" }, SECRET);
    expect(await pruefeSigniert(wert, SECRET)).toBeNull();
  });
});

describe("Kennung", () => {
  it("ist 16 Hex-Zeichen, stabil und je Person verschieden", async () => {
    const a = await kennungFuer("123456789012345678", "geheim");
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(await kennungFuer("123456789012345678", "geheim")).toBe(a);
    expect(await kennungFuer("123456789012345679", "geheim")).not.toBe(a);
  });

  it("haengt vom Secret ab (Discord-ID ist nicht zurueckrechenbar ohne Secret)", async () => {
    expect(await kennungFuer("1", "a")).not.toBe(await kennungFuer("1", "b"));
  });
});

describe("leseCookie", () => {
  const req = (header) => new Request("https://x.dev/", header ? { headers: { Cookie: header } } : {});
  it("findet Cookies mit beliebigen Leerzeichen", () => {
    expect(leseCookie(req("a=1;b=2"), "b")).toBe("2");
    expect(leseCookie(req("a=1;   b=2"), "b")).toBe("2");
  });
  it("liefert null ohne Header oder Treffer", () => {
    expect(leseCookie(req(null), "b")).toBeNull();
    expect(leseCookie(req("a=1"), "b")).toBeNull();
  });
});

describe("Sperrliste", () => {
  it("ignoriert Kommentare und Leerzeilen, vergleicht klein", () => {
    const text = "# Kopf\n\nA1B2C3D4E5F60718  # Spam\r\n  0011223344556677\n";
    expect([...parseSperrliste(text)].sort()).toEqual(["0011223344556677", "a1b2c3d4e5f60718"]);
  });
});
