/**
 * Signierte Werte, Cookies und die Einreicher-Kennung.
 *
 * Die Sitzung ist zustandslos: Das Cookie traegt die Nutzdaten selbst und eine
 * HMAC-Signatur darueber. Kein KV-Write beim Login, nichts zu bereinigen.
 * Wer die Rolle auf dem Crew-Discord verliert, hat hoechstens bis zum Ablauf
 * der Sitzung (24 h) weiter Zugriff - die Sperrliste wirkt dagegen sofort.
 */

export const SESSION_COOKIE = "__Host-zf_session";
export const STATE_COOKIE = "__Host-zf_state";
export const SESSION_TTL_SECONDS = 24 * 60 * 60;
export const STATE_TTL_SECONDS = 600;

const enc = new TextEncoder();
const dec = new TextDecoder();

export function base64url(bytes) {
  let binaer = "";
  for (const b of bytes) binaer += String.fromCharCode(b);
  return btoa(binaer).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64urlDecode(text) {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (text.length % 4)) % 4);
  try {
    return Uint8Array.from(atob(b64), (z) => z.charCodeAt(0));
  } catch {
    return null;
  }
}

async function hmacSchluessel(secret) {
  if (!secret) throw new Error("Secret fehlt");
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export function zufallsToken(bytes = 32) {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

/** Erzeugt "<payload>.<signatur>" fuer ein JSON-Objekt. */
export async function signiere(daten, secret) {
  const payload = base64url(enc.encode(JSON.stringify(daten)));
  const sig = await crypto.subtle.sign("HMAC", await hmacSchluessel(secret), enc.encode(payload));
  return `${payload}.${base64url(new Uint8Array(sig))}`;
}

/**
 * Prueft Signatur und Ablauf. Liefert die Nutzdaten oder null.
 * crypto.subtle.verify vergleicht zeitkonstant.
 */
export async function pruefeSigniert(wert, secret, jetztSekunden = Math.floor(Date.now() / 1000)) {
  if (typeof wert !== "string") return null;
  const teile = wert.split(".");
  if (teile.length !== 2) return null;
  const [payload, sigText] = teile;
  const sig = base64urlDecode(sigText);
  const roh = base64urlDecode(payload);
  if (!sig || !roh) return null;

  const gueltig = await crypto.subtle.verify("HMAC", await hmacSchluessel(secret), sig, enc.encode(payload));
  if (!gueltig) return null;

  let daten;
  try {
    daten = JSON.parse(dec.decode(roh));
  } catch {
    return null;
  }
  if (!daten || typeof daten.exp !== "number" || daten.exp <= jetztSekunden) return null;
  return daten;
}

/**
 * Kennung eines Einreichers: erste 16 Hex-Zeichen von
 * HMAC-SHA256(VORSCHLAG_SECRET, discord-id). Eindeutig pro Person, verraet im
 * oeffentlichen Repo aber nicht die Discord-ID. Steht in jedem Vorschlags-PR
 * und ist das, was Oliver in cars/vorschlaege/sperrliste.txt eintraegt.
 */
export async function kennungFuer(discordId, secret) {
  const sig = await crypto.subtle.sign("HMAC", await hmacSchluessel(secret), enc.encode(String(discordId)));
  return [...new Uint8Array(sig)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Liest ein Cookie robust aus dem Header ("a=1;b=2", "a=1;  b=2", kein Header).
 */
export function leseCookie(request, name) {
  const header = request.headers.get("Cookie");
  if (!header) return null;
  for (const teil of header.split(";")) {
    const trenn = teil.indexOf("=");
    if (trenn === -1) continue;
    if (teil.slice(0, trenn).trim() === name) return teil.slice(trenn + 1).trim();
  }
  return null;
}

export function setzeCookie(name, wert, maxAge) {
  return `${name}=${wert}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
}

export function loescheCookie(name) {
  return setzeCookie(name, "", 0);
}
