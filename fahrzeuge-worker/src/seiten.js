/**
 * HTML-Seiten des Workers (de/en). Alle dynamischen Werte laufen durch
 * escapeHtml(). Jede Seite bekommt strenge Sicherheits-Header: keine fremden
 * Skripte, kein Einbetten in fremde Seiten, nicht cachen.
 */

export const SPRACHEN = ["de", "en"];
export const STANDARD_SPRACHE = "de";

export function spracheAus(wert) {
  return SPRACHEN.includes(wert) ? wert : STANDARD_SPRACHE;
}

export function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (z) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[z]);
}

const TEXTE = {
  de: {
    titel: "ZENdomizer – Fahrzeugliste",
    anmelden_text: "Hier pflegen wir gemeinsam die Fahrzeugliste des ZENdomizers. " +
      "Zugang haben Mitglieder des Crew-Discords mit der passenden Rolle.",
    anmelden_knopf: "Mit Discord anmelden",
    angemeldet_als: (name) => `Angemeldet als <strong>${name}</strong>.`,
    liste: {
      spalten: { category: "Kategorie", brand: "Marke", model: "Modell", year: "Jahr", country: "Land", era: "Ära", bike: "Bike", top_tier: "Top Tier" },
      alle: "alle", ja: "ja", nein: "nein",
      zaehler: "{n} von {m} Fahrzeugen",
      fehler: "Die Fahrzeugliste konnte nicht geladen werden. Bitte die Seite neu laden.",
    },
    suche: "Suche (Marke, Modell)",
    zuruecksetzen: "Filter zurücksetzen",
    laden: "Fahrzeugliste wird geladen …",
    keine_treffer: "Keine Fahrzeuge für diese Filter.",
    sortieren_nach: "Sortieren nach",
    abmelden: "Abmelden",
    erneut: "Erneut anmelden",
    abgelaufen_titel: "Anmeldung abgelaufen",
    abgelaufen_text: "Dieser Anmeldeversuch ist abgelaufen oder wurde schon verwendet. Das passiert auch, wenn die Seite neu geladen wurde.",
    abgebrochen_titel: "Anmeldung abgebrochen",
    abgebrochen_text: "Die Anmeldung bei Discord wurde abgebrochen.",
    kein_code_titel: "Anmeldung unvollständig",
    kein_code_text: "Discord hat keinen Anmeldecode zurückgegeben. Bitte erneut versuchen.",
    kein_mitglied_titel: "Kein Zugang",
    kein_mitglied_text: "Du bist (noch) nicht Mitglied auf dem Crew-Discord. Tritt dem Server bei und melde dich dann erneut an.",
    rolle_fehlt_titel: "Kein Zugang",
    rolle_fehlt_text: "Dir fehlt auf dem Crew-Discord die Rolle, die für die Fahrzeugliste nötig ist.",
    bot_titel: "Kein Zugang",
    bot_text: "Bot-Accounts können sich nicht anmelden.",
    gesperrt_titel: "Zugang gesperrt",
    gesperrt_text: "Dieser Account ist für die Fahrzeugliste gesperrt.",
    fehlgeschlagen_titel: "Anmeldung fehlgeschlagen",
    fehlgeschlagen_text: "Die Anmeldung konnte nicht abgeschlossen werden. Bitte versuche es in ein paar Minuten erneut.",
    nicht_gefunden_titel: "Nicht gefunden",
    nicht_gefunden_text: "Diese Seite gibt es nicht.",
    verboten_titel: "Nicht erlaubt",
    verboten_text: "Diese Anfrage wurde abgelehnt.",
  },
  en: {
    titel: "ZENdomizer – Vehicle list",
    anmelden_text: "This is where we maintain the ZENdomizer vehicle list together. " +
      "Access is for members of the Crew Discord with the right role.",
    anmelden_knopf: "Sign in with Discord",
    angemeldet_als: (name) => `Signed in as <strong>${name}</strong>.`,
    liste: {
      spalten: { category: "Category", brand: "Brand", model: "Model", year: "Year", country: "Country", era: "Era", bike: "Bike", top_tier: "Top tier" },
      alle: "all", ja: "yes", nein: "no",
      zaehler: "{n} of {m} vehicles",
      fehler: "The vehicle list could not be loaded. Please reload the page.",
    },
    suche: "Search (brand, model)",
    zuruecksetzen: "Reset filters",
    laden: "Loading vehicle list …",
    keine_treffer: "No vehicles match these filters.",
    sortieren_nach: "Sort by",
    abmelden: "Sign out",
    erneut: "Sign in again",
    abgelaufen_titel: "Sign-in expired",
    abgelaufen_text: "This sign-in attempt has expired or was already used. This also happens if the page was reloaded.",
    abgebrochen_titel: "Sign-in cancelled",
    abgebrochen_text: "The Discord sign-in was cancelled.",
    kein_code_titel: "Sign-in incomplete",
    kein_code_text: "Discord did not return a sign-in code. Please try again.",
    kein_mitglied_titel: "No access",
    kein_mitglied_text: "You are not (yet) a member of the Crew Discord. Join the server and sign in again.",
    rolle_fehlt_titel: "No access",
    rolle_fehlt_text: "You are missing the role on the Crew Discord that is required for the vehicle list.",
    bot_titel: "No access",
    bot_text: "Bot accounts cannot sign in.",
    gesperrt_titel: "Access blocked",
    gesperrt_text: "This account is blocked from the vehicle list.",
    fehlgeschlagen_titel: "Sign-in failed",
    fehlgeschlagen_text: "The sign-in could not be completed. Please try again in a few minutes.",
    nicht_gefunden_titel: "Not found",
    nicht_gefunden_text: "This page does not exist.",
    verboten_titel: "Not allowed",
    verboten_text: "This request was rejected.",
  },
};

// Fehlerseiten, nach denen ein erneuter Login sinnvoll ist.
const MIT_ERNEUT = new Set(["abgelaufen", "abgebrochen", "kein_code", "kein_mitglied", "rolle_fehlt", "fehlgeschlagen"]);

export const SICHERHEITS_HEADER = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

function sprachwahl(lang) {
  return SPRACHEN.map((l) => (l === lang ? `<strong>${l.toUpperCase()}</strong>` : `<a href="/?lang=${l}">${l.toUpperCase()}</a>`)).join(" · ");
}

function rahmen(lang, ueberschrift, inhalt, bodyKlasse = "") {
  const s = TEXTE[lang];
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(s.titel)}</title>
<style>
  body{font-family:system-ui,sans-serif;max-width:40rem;margin:3rem auto;padding:0 1rem;background:#14121a;color:#eee;line-height:1.5}
  body.breit{max-width:72rem;margin-top:1.5rem}
  .kopf{display:flex;flex-wrap:wrap;gap:.5rem 1rem;align-items:center;justify-content:space-between}
  .kopf form{margin:0}
  .filter{display:flex;flex-wrap:wrap;gap:.5rem;margin:1rem 0}
  .filter label{display:flex;flex-direction:column;font-size:.8rem;color:#aaa}
  .filter select,.filter input{font-size:.95rem;padding:.35rem;border-radius:.3rem;border:1px solid #444;background:#1f1c27;color:#eee}
  .filter input{min-width:14rem}
  .filter button{align-self:flex-end}
  #zaehler{color:#aaa;font-size:.9rem}
  table{width:100%;border-collapse:collapse;font-size:.92rem}
  th,td{text-align:left;padding:.35rem .5rem;border-bottom:1px solid #2c2836}
  th{position:sticky;top:0;background:#14121a}
  th button{all:unset;cursor:pointer;font-weight:600}
  th button:focus-visible{outline:2px solid #9fb4ff}
  th[aria-sort=ascending] button::after{content:" ▲"}
  th[aria-sort=descending] button::after{content:" ▼"}
  td.zahl{font-variant-numeric:tabular-nums}
  tbody tr:hover{background:#1f1c27}
  @media (max-width:700px){
    thead{display:none}
    table,tbody,tr,td{display:block}
    tr{border:1px solid #2c2836;border-radius:.4rem;margin:.5rem 0;padding:.3rem .5rem}
    td{border:0;padding:.1rem 0;display:flex;gap:.5rem}
    td::before{content:attr(data-label);color:#888;min-width:6rem}
  }
  a{color:#9fb4ff}
  .knopf{display:inline-block;background:#5865F2;color:#fff;border:0;border-radius:.4rem;padding:.6rem 1rem;font-size:1rem;cursor:pointer;text-decoration:none}
  .knopf:hover{background:#6d78f5}
  .leise{background:#333}
  .sprache{float:right;font-size:.9rem;color:#aaa}
</style></head>
<body class="${bodyKlasse}"><div class="sprache">${sprachwahl(lang)}</div><h1>${escapeHtml(ueberschrift)}</h1>${inhalt}</body></html>`;
}

function antwort(status, html, zusatzHeader = {}) {
  const headers = new Headers(SICHERHEITS_HEADER);
  for (const [k, v] of Object.entries(zusatzHeader)) headers.append(k, v);
  return new Response(html, { status, headers });
}

export function anmeldeSeite(lang) {
  const s = TEXTE[lang];
  return antwort(200, rahmen(lang, s.titel,
    `<p>${escapeHtml(s.anmelden_text)}</p>
     <p><a class="knopf" href="/login?lang=${lang}">${escapeHtml(s.anmelden_knopf)}</a></p>`));
}

/** JSON sicher in ein <script type="application/json"> einbetten. */
function jsonImHtml(daten) {
  return JSON.stringify(daten).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

export function listenSeite(lang, sitzung) {
  const s = TEXTE[lang];
  const spalten = ["category", "brand", "model", "year", "country", "era", "bike", "top_tier"];
  const auswahl = (id, text) =>
    `<label>${escapeHtml(text)}<select id="f-${id}"></select></label>`;
  const kopfzeile = spalten.map((sp) =>
    `<th data-spalte="${sp}" aria-sort="none"><button type="button" title="${escapeHtml(s.sortieren_nach)} ${escapeHtml(s.liste.spalten[sp])}">${escapeHtml(s.liste.spalten[sp])}</button></th>`).join("");

  return antwort(200, rahmen(lang, s.titel, `
<div class="kopf">
  <p>${s.angemeldet_als(escapeHtml(sitzung.name))}</p>
  <form method="post" action="/logout?lang=${lang}"><button class="knopf leise" type="submit">${escapeHtml(s.abmelden)}</button></form>
</div>
<p id="laden">${escapeHtml(s.laden)}</p>
<div id="liste" hidden>
  <div class="filter">
    <label>${escapeHtml(s.suche)}<input id="f-q" type="search" autocomplete="off"></label>
    ${auswahl("kat", s.liste.spalten.category)}
    ${auswahl("marke", s.liste.spalten.brand)}
    ${auswahl("land", s.liste.spalten.country)}
    ${auswahl("aera", s.liste.spalten.era)}
    ${auswahl("bike", s.liste.spalten.bike)}
    ${auswahl("top", s.liste.spalten.top_tier)}
    <button id="zuruecksetzen" class="knopf leise" type="button">${escapeHtml(s.zuruecksetzen)}</button>
  </div>
  <p id="zaehler"></p>
  <table><thead><tr>${kopfzeile}</tr></thead><tbody id="zeilen"></tbody></table>
  <p id="leer" hidden>${escapeHtml(s.keine_treffer)}</p>
</div>
<script type="application/json" id="texte">${jsonImHtml(s.liste)}</script>
<script src="/liste.js" defer></script>`, "breit"));
}

export function fehlerSeite(status, lang, schluessel, zusatzHeader = {}) {
  const s = TEXTE[lang];
  const erneut = MIT_ERNEUT.has(schluessel)
    ? `<p><a class="knopf" href="/login?lang=${lang}">${escapeHtml(s.erneut)}</a></p>`
    : "";
  return antwort(status, rahmen(lang, s[`${schluessel}_titel`], `<p>${escapeHtml(s[`${schluessel}_text`])}</p>${erneut}`), zusatzHeader);
}
