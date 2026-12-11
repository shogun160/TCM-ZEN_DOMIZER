/**
 * GitHub-REST-API: aktuellen Bestand auf main lesen, offene Vorschlaege
 * finden, Vorschlags-PR anlegen.
 *
 * Token: GITHUB_TOKEN (fine-grained PAT, nur dieses Repo, Contents + Pull
 * requests: read/write). Der PR gehoert damit dem Repo-Besitzer - genau das
 * prueft der Torwaechter in .github/workflows/vorschlag.yml.
 */

import { Abgelehnt } from "./vorschlag.js";

const API = "https://api.github.com";
const LABEL = "vorschlag";

function kopf(env, accept = "application/vnd.github+json") {
  return {
    Authorization: `Bearer ${env.GITHUB_TOKEN}`,
    Accept: accept,
    "User-Agent": "zendomizer-fahrzeuge",
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

async function gh(env, methode, pfad, body, accept) {
  const res = await fetch(`${API}/repos/${env.GITHUB_REPO}${pfad}`, {
    method: methode,
    headers: { ...kopf(env, accept), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res;
}

async function ghJson(env, methode, pfad, body) {
  const res = await gh(env, methode, pfad, body);
  if (!res.ok) throw new Error(`GitHub ${methode} ${pfad}: HTTP ${res.status}`);
  return res.status === 204 ? null : res.json();
}

/** Stand von main: Commit-SHA und vehicles.json genau dieses Commits. */
export async function holeMain(env) {
  const ref = await ghJson(env, "GET", "/git/ref/heads/main");
  const sha = ref.object.sha;
  const res = await gh(env, "GET", `/contents/cars/vehicles.json?ref=${sha}`, null, "application/vnd.github.raw+json");
  if (!res.ok) throw new Error(`vehicles.json auf main: HTTP ${res.status}`);
  const bestand = JSON.parse(await res.text());
  if (!Array.isArray(bestand)) throw new Error("vehicles.json ist kein Array");
  return { sha, bestand };
}

/** vehicles.json auf main fuer die Liste - ein Aufruf, ohne Cache. */
export async function holeBestandMain(env) {
  const res = await gh(env, "GET", "/contents/cars/vehicles.json?ref=main", null, "application/vnd.github.raw+json");
  if (!res.ok) throw new Error(`vehicles.json auf main: HTTP ${res.status}`);
  const bestand = JSON.parse(await res.text());
  if (!Array.isArray(bestand)) throw new Error("vehicles.json ist kein Array");
  return bestand;
}

/**
 * Eine JSON-Datei des Repos an einem Stand (SHA oder "main"). Fehlt sie,
 * kommt `ersatz` zurueck - so laeuft die Garage auch, bevor der erste
 * TunerFest-Abgleich die Dateien angelegt hat.
 */
export async function holeJson(env, pfad, ref, ersatz) {
  const res = await gh(env, "GET", `/contents/${pfad}?ref=${ref}`, null, "application/vnd.github.raw+json");
  if (res.status === 404) return ersatz;
  if (!res.ok) throw new Error(`${pfad} auf ${ref}: HTTP ${res.status}`);
  return JSON.parse(await res.text());
}

/** Offene Vorschlags-PRs: Map hash -> PR-URL. */
export async function offeneVorschlaege(env) {
  const prs = await ghJson(env, "GET", "/pulls?state=open&per_page=100&base=main");
  const offen = new Map();
  for (const pr of prs) {
    const ref = pr.head?.ref || "";
    if (ref.startsWith("vorschlag/") && (pr.labels || []).some((l) => l.name === LABEL)) {
      offen.set(ref.slice("vorschlag/".length), pr.html_url);
    }
  }
  return offen;
}

async function prZuBranch(env, branch) {
  const owner = env.GITHUB_REPO.split("/")[0];
  const prs = await ghJson(env, "GET", `/pulls?state=all&per_page=5&head=${encodeURIComponent(`${owner}:${branch}`)}`);
  return prs[0]?.html_url || null;
}

function base64Utf8(text) {
  const bytes = new TextEncoder().encode(text);
  let binaer = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binaer += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binaer);
}

// Nutzertext landet im oeffentlichen Repo: keine @-Erwaehnungen, keine
// Code-Block-Ausbrueche.
function sicher(text) {
  return String(text).replace(/`/g, "'").replace(/@/g, "@​");
}

export function prTitel(v) {
  if (v.aktion === "ignorieren") return sicher(`Drift-Kandidat nicht übernehmen: ${v.tunerfest.name}`);
  const n = v.nachher;
  const art = v.aktion === "neu" ? "Fahrzeug neu" : "Fahrzeug ändern";
  return sicher(`${art}: ${n.brand} ${n.model} (${n.year}, ${n.category})`);
}

export function prText(v) {
  if (v.aktion === "ignorieren") {
    return [
      "Eingereicht über die Fahrzeugliste-Seite. Die Action `vorschlag.yml` trägt den Kandidaten als ignoriert in `cars/tunerfest-map.json` ein; der Bestand bleibt unverändert.",
      "",
      "```text",
      sicher(`TunerFest: ${v.tunerfest.name} (${v.tunerfest.schluessel})`),
      sicher(`Grund:     ${v.hinweis}`),
      sicher(`von:       ${v.von}`),
      `Kennung:   ${v.kennung}`,
      "```",
      "",
      "Rückgängig: den Eintrag in `cars/tunerfest-map.json` löschen – der Kandidat erscheint beim nächsten Wochenabgleich wieder.",
    ].join("\n");
  }
  const FELDER = ["category", "bike", "brand", "model", "year", "country", "era", "top_tier"];
  const zeig = (w) => (w === undefined ? "" : JSON.stringify(w));
  const breite = Math.max(...FELDER.map((f) => zeig(v.vorher?.[f]).length), 6);
  const zeilen = FELDER.map((f) => {
    const alt = zeig(v.vorher?.[f]);
    const neu = zeig(v.nachher[f]);
    const markiert = v.aktion === "aendern" && alt !== neu ? "  ← geändert" : "";
    return v.aktion === "aendern"
      ? `${f.padEnd(9)} ${alt.padEnd(breite)}  →  ${neu}${markiert}`
      : `${f.padEnd(9)} ${neu}`;
  });
  const teile = [
    `Eingereicht über die Fahrzeugliste-Seite. Die Action \`vorschlag.yml\` prüft und übernimmt den Vorschlag automatisch.`,
    "",
    "```text",
    ...zeilen.map(sicher),
    "```",
    "",
    "```text",
    sicher(`von:     ${v.von}`),
    `Kennung: ${v.kennung}`,
    ...(v.tunerfest ? [sicher(`TunerFest: ${v.tunerfest.name} (${v.tunerfest.schluessel})`)] : []),
    ...(v.hinweis ? [sicher(`Hinweis: ${v.hinweis}`)] : []),
    "```",
    "",
    "Sperren: Kennung in `cars/vorschlaege/sperrliste.txt` eintragen.",
  ];
  return teile.join("\n");
}

/**
 * Legt Branch, Vorschlagsdatei und PR an und setzt das Label (das Label-
 * Ereignis startet die Action). Scheitert ein Schritt, wird aufgeraeumt.
 * Liefert die PR-URL.
 */
export async function erstelleVorschlagsPR(env, vorschlag, hash, mainSha) {
  const branch = `vorschlag/${hash}`;
  const datei = `cars/vorschlaege/${hash}.json`;

  const ref = await gh(env, "POST", "/git/refs", { ref: `refs/heads/${branch}`, sha: mainSha });
  if (ref.status === 422) {
    const url = await prZuBranch(env, branch).catch(() => null);
    throw new Abgelehnt("Für dieses Fahrzeug gibt es schon einen offenen Vorschlag.", null, url);
  }
  if (!ref.ok) throw new Error(`Branch anlegen: HTTP ${ref.status}`);

  let prNummer = null;
  try {
    await ghJson(env, "PUT", `/contents/${datei}`, {
      message: prTitel(vorschlag),
      content: base64Utf8(JSON.stringify(vorschlag, null, 2) + "\n"),
      branch,
    });
    const pr = await ghJson(env, "POST", "/pulls", { title: prTitel(vorschlag), head: branch, base: "main", body: prText(vorschlag) });
    prNummer = pr.number;
    await ghJson(env, "POST", `/issues/${pr.number}/labels`, { labels: [LABEL] });
    return pr.html_url;
  } catch (err) {
    // Halbfertige Vorschlaege nicht liegen lassen.
    if (prNummer) await gh(env, "PATCH", `/pulls/${prNummer}`, { state: "closed" }).catch(() => {});
    await gh(env, "DELETE", `/git/refs/heads/${branch}`).catch(() => {});
    throw err;
  }
}
