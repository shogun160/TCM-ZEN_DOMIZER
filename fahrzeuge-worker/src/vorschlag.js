/**
 * Vorschlaege bauen und pruefen - dieselben Regeln wie die GitHub Action
 * (.github/scripts/vorschlag.py). Der Worker prueft, damit die Person sofort
 * eine verstaendliche Meldung bekommt; die Action prueft verbindlich erneut.
 *
 * Signatur und kanonische Form muessen byte-gleich zur Action sein:
 *   kanonisch = JSON ohne "signatur", Schluessel rekursiv sortiert, ohne
 *               Leerzeichen, Nicht-ASCII direkt
 *   signatur  = base64url(HMAC-SHA256(VORSCHLAG_SECRET, kanonisch)) ohne "="
 * Beide Seiten testen gegen .github/scripts/fixtures/signatur.json.
 */

import { base64url } from "./session.js";

export const FELDER = ["category", "bike", "brand", "model", "year", "country", "era", "top_tier"];
export const AEREN = ["classic", "modern"];
// "ignorieren": TunerFest-Kandidat bewusst nicht uebernehmen - nur Drift.
export const IGNORIEREN_KATEGORIE = "Drift";
export const IGNORIEREN_GRUND = "Lenkung blockiert bei sensitiven Lenkungseinstellungen";
export const MAX_LAENGE = { brand: 40, model: 80, von: 32, hinweis: 300, tunerfest: 120 };
// Schluessel der TunerFest-Zuordnungsliste: "<vehicleId>|<Kategorie>"
export const TUNERFEST_SCHLUESSEL = /^[A-Za-z0-9-]{1,64}\|[^|]{1,40}$/;

const enc = new TextEncoder();

export class Abgelehnt extends Error {
  constructor(meldung, feld = null, url = null) {
    super(meldung);
    this.feld = feld;
    this.url = url; // z. B. Link auf einen schon offenen Vorschlag
  }
}

// --- kanonische Form und Signatur ---------------------------------------------

function sortiert(wert) {
  if (Array.isArray(wert)) return wert.map(sortiert);
  if (wert && typeof wert === "object") {
    const aus = {};
    for (const k of Object.keys(wert).sort()) aus[k] = sortiert(wert[k]);
    return aus;
  }
  return wert;
}

export function kanonisch(vorschlag) {
  const { signatur, ...rest } = vorschlag;
  return JSON.stringify(sortiert(rest));
}

export async function signaturFuer(vorschlag, secret) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(kanonisch(vorschlag)));
  return base64url(new Uint8Array(sig));
}

async function sha256hex(text) {
  const d = await crypto.subtle.digest("SHA-256", enc.encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// --- Schluessel, Hash ---------------------------------------------------------

export function normal(wert) {
  return String(wert).trim().replace(/\s+/g, " ").toLowerCase();
}

export function schluessel(f) {
  return ["category", "brand", "model", "year"].map((k) => normal(f[k])).join(" | ");
}

/**
 * Hash fuer Branch- und Dateinamen. Zwei Vorschlaege fuer dasselbe Fahrzeug
 * bekommen denselben Hash - der zweite scheitert dann am schon vorhandenen
 * Branch ("wurde schon vorgeschlagen").
 *   aendern: ueber das bisherige Fahrzeug ("vorher")
 *   neu:     ueber Kategorie + Marke + Modell + Jahr des neuen Fahrzeugs
 */
export async function vorschlagsHash(aktion, fahrzeug, tunerfest) {
  const basis = aktion === "aendern" ? `aendern|${JSON.stringify(sortiert(fahrzeug))}`
    : tunerfest ? `tunerfest|${tunerfest.schluessel}` : `neu|${schluessel(fahrzeug)}`;
  return (await sha256hex(basis)).slice(0, 24);
}

/**
 * Vorschlag aus einem TunerFest-Kandidaten: Der Hash haengt am Kandidaten,
 * nicht am (vielleicht korrigierten) Namen. So gibt es pro Kandidat nur einen
 * offenen Vorschlag, und die Garage findet ihn wieder.
 */
export async function kandidatHash(schluessel) {
  return vorschlagsHash("neu", null, { schluessel });
}

export async function aenderungsHash(fahrzeug) {
  return vorschlagsHash("aendern", fahrzeug);
}

// --- Pruefung -----------------------------------------------------------------

function pruefeText(feld, wert, max, name = feld) {
  if (typeof wert !== "string") throw new Abgelehnt(`„${name}“ muss Text sein.`, feld);
  if (!wert.trim()) throw new Abgelehnt(`„${name}“ darf nicht leer sein.`, feld);
  if ([...wert].length > max) throw new Abgelehnt(`„${name}“ ist zu lang (max. ${max} Zeichen).`, feld);
  // Steuerzeichen (Cc) und unsichtbare Formatzeichen (Cf) - wie die Action.
  if (/[\p{Cc}\p{Cf}]/u.test(wert)) throw new Abgelehnt(`„${name}“ enthält ein unzulässiges Steuerzeichen.`, feld);
  if (wert.normalize("NFC") !== wert) throw new Abgelehnt(`„${name}“ ist nicht Unicode-normalisiert.`, feld);
}

function istFahrzeug(f) {
  return f && typeof f === "object" && !Array.isArray(f) && JSON.stringify(Object.keys(f)) === JSON.stringify(FELDER);
}

/**
 * Prueft eine Eingabe gegen den aktuellen Bestand (main).
 * eingabe: { aktion, vorher?, nachher, hinweis }
 * Wirft Abgelehnt mit verstaendlicher Meldung.
 */
export function pruefeEingabe(eingabe, bestand, jahrJetzt) {
  if (!eingabe || typeof eingabe !== "object") throw new Abgelehnt("Ungültige Anfrage.");
  const { aktion, vorher, nachher } = eingabe;
  if (aktion === "ignorieren") return pruefeIgnorieren(eingabe, bestand);
  if (aktion !== "neu" && aktion !== "aendern") throw new Abgelehnt("Nur Hinzufügen und Ändern sind möglich.");
  if (aktion === "neu" && vorher !== undefined) throw new Abgelehnt("Ungültige Anfrage.");
  if (aktion === "aendern" && !istFahrzeug(vorher)) throw new Abgelehnt("Ungültige Anfrage.");
  if (!istFahrzeug(nachher)) throw new Abgelehnt("Ungültige Anfrage.");

  const geaendert = (f) => aktion === "neu" || vorher[f] !== nachher[f];
  const kategorien = new Set(bestand.map((v) => v.category));
  const laender = new Set(bestand.map((v) => v.country));
  const marken = new Set(bestand.map((v) => v.brand));

  if (!kategorien.has(nachher.category)) throw new Abgelehnt("Bitte eine Kategorie aus der Liste wählen.", "category");
  if (!laender.has(nachher.country)) throw new Abgelehnt("Bitte ein Land aus der Liste wählen. Fehlt eins, schreib es ins Hinweisfeld.", "country");
  if (!AEREN.includes(nachher.era)) throw new Abgelehnt("Bitte eine Ära wählen.", "era");
  for (const f of ["bike", "top_tier"]) {
    if (typeof nachher[f] !== "boolean") throw new Abgelehnt("Ungültige Anfrage.", f);
  }
  if (!Number.isInteger(nachher.year)) throw new Abgelehnt("Jahr muss eine ganze Zahl sein.", "year");
  if (geaendert("year") && (nachher.year < 1900 || nachher.year > jahrJetzt + 1)) {
    throw new Abgelehnt(`Jahr muss zwischen 1900 und ${jahrJetzt + 1} liegen.`, "year");
  }
  for (const f of ["brand", "model"]) {
    if (!geaendert(f)) continue;
    pruefeText(f, nachher[f], MAX_LAENGE[f], f === "brand" ? "Marke" : "Modell");
    if (nachher[f] !== nachher[f].trim()) throw new Abgelehnt("Bitte keine Leerzeichen am Anfang oder Ende.", f);
  }
  if (geaendert("brand") && !marken.has(nachher.brand)) {
    const gleich = [...marken].find((m) => m.toLowerCase() === nachher.brand.toLowerCase());
    if (gleich) throw new Abgelehnt(`Die Marke gibt es schon als „${gleich}“ – bitte diese Schreibweise verwenden.`, "brand");
  }
  if (aktion === "aendern" && JSON.stringify(vorher) === JSON.stringify(nachher)) {
    throw new Abgelehnt("Du hast nichts geändert.");
  }
  if (eingabe.hinweis !== undefined && eingabe.hinweis !== "") {
    pruefeText("hinweis", eingabe.hinweis, MAX_LAENGE.hinweis, "Hinweis");
  }
  if (eingabe.tunerfest !== undefined) pruefeTunerfest(eingabe.tunerfest, aktion, kategorien);

  // Bestandspruefungen
  const gleichWie = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  let andere = bestand;
  if (aktion === "aendern") {
    const treffer = bestand.filter((v) => gleichWie(v, vorher)).length;
    if (treffer === 0) throw new Abgelehnt("Das Fahrzeug wurde inzwischen geändert oder entfernt. Bitte die Seite neu laden.");
    if (treffer > 1) throw new Abgelehnt("Das Fahrzeug steht mehrfach in der Liste und kann nicht eindeutig geändert werden.");
    andere = bestand.filter((v) => !gleichWie(v, vorher));
  }
  const k = schluessel(nachher);
  if (andere.some((v) => schluessel(v) === k)) {
    throw new Abgelehnt(`${nachher.brand} ${nachher.model} (${nachher.year}) gibt es in der Kategorie ${nachher.category} schon. ` +
      "Sondereditionen bitte mit eigenem Modellnamen eintragen.");
  }
}

/**
 * Herkunft aus einem TunerFest-Kandidaten: { schluessel, name }. Nur bei neuen
 * Fahrzeugen. Die Action traegt den Schluessel beim Uebernehmen in
 * cars/tunerfest-map.json ein - dieselben Regeln wie dort.
 */
function pruefeTunerfest(tf, aktion, kategorien) {
  if (aktion !== "neu" && aktion !== "ignorieren") throw new Abgelehnt("Ungültige Anfrage.");
  if (!tf || typeof tf !== "object" || Array.isArray(tf) || JSON.stringify(Object.keys(tf)) !== JSON.stringify(["schluessel", "name"])) {
    throw new Abgelehnt("Ungültige Anfrage.");
  }
  if (typeof tf.schluessel !== "string" || !TUNERFEST_SCHLUESSEL.test(tf.schluessel) || !kategorien.has(tf.schluessel.split("|")[1])) {
    throw new Abgelehnt("Ungültige Anfrage.");
  }
  pruefeText("tunerfest", tf.name, MAX_LAENGE.tunerfest, "TunerFest-Name");
}

/**
 * Drift-Kandidat nicht uebernehmen: kein Fahrzeug, Kandidat und Begruendung
 * (im Feld "hinweis") Pflicht. Dieselben Regeln wie vorschlag.py.
 */
function pruefeIgnorieren(eingabe, bestand) {
  if (eingabe.vorher !== undefined || eingabe.nachher !== undefined || eingabe.tunerfest === undefined) {
    throw new Abgelehnt("Ungültige Anfrage.");
  }
  const kategorien = new Set([...bestand.map((v) => v.category), IGNORIEREN_KATEGORIE]);
  pruefeTunerfest(eingabe.tunerfest, "ignorieren", kategorien);
  if (eingabe.tunerfest.schluessel.split("|")[1] !== IGNORIEREN_KATEGORIE) {
    throw new Abgelehnt("Nicht übernehmen geht nur bei Drift-Kandidaten.");
  }
  if (!eingabe.hinweis) throw new Abgelehnt("Bitte eine Begründung angeben.", "hinweis");
  pruefeText("hinweis", eingabe.hinweis, MAX_LAENGE.hinweis, "Begründung");
}

/** Hinweis bereinigen: Zeilenumbrueche und Mehrfach-Leerzeichen zu einem Leerzeichen. */
export function bereinigeHinweis(text) {
  return String(text ?? "").replace(/\s+/g, " ").trim().normalize("NFC");
}

/**
 * Discord-Anzeigenamen koennen Zeichen enthalten, die die Action ablehnt -
 * z. B. U+200D (Zero-Width-Joiner) in Emoji-Folgen. Der Name ist nur Info,
 * also bereinigen statt ablehnen.
 */
export function bereinigeName(name) {
  const sauber = String(name ?? "").normalize("NFC").replace(/[\p{Cc}\p{Cf}]/gu, "").replace(/\s+/g, " ").trim();
  return [...sauber].slice(0, MAX_LAENGE.von).join("").trim() || "Unbekannt";
}

/** Baut die signierte Vorschlagsdatei. */
export async function baueVorschlag({ aktion, vorher, nachher, hinweis, tunerfest }, sitzung, secret, jetzt = new Date()) {
  const v = { aktion };
  if (aktion === "aendern") v.vorher = vorher;
  if (nachher) v.nachher = nachher;
  if (tunerfest) v.tunerfest = { schluessel: tunerfest.schluessel, name: tunerfest.name };
  v.von = bereinigeName(sitzung.name);
  v.hinweis = hinweis || "";
  v.erstellt = jetzt.toISOString().replace(/\.\d{3}Z$/, "Z");
  v.kennung = sitzung.kennung;
  v.signatur = await signaturFuer(v, secret);
  return v;
}
