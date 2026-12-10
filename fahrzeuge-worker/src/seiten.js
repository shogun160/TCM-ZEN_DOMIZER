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
      bearbeiten: "Bearbeiten",
      offen: "Änderung läuft",
      titel_neu: "Neues Fahrzeug",
      titel_bearbeiten: "Fahrzeug bearbeiten",
      wird_gesendet: "Wird gesendet …",
      fehler_netz: "Keine Verbindung. Bitte erneut versuchen.",
      pr_ansehen: "Vorschlag ansehen",
    },
    neu: "+ Neues Fahrzeug",
    aktion: "Aktion",
    form: {
      hinweis: "Hinweis (optional)",
      hinweis_platzhalter: "z. B. Quelle, fehlendes Land, Erklärung",
      senden: "Vorschlag senden",
      abbrechen: "Abbrechen",
      schliessen: "Schließen",
      regeln: "Schreibweise bitte genau wie im Spiel. Dasselbe Auto gibt es nur einmal pro Kategorie – Sondereditionen bekommen ihren eigenen Modellnamen.",
      erfolg_titel: "Danke!",
      erfolg_text: "Dein Vorschlag wird automatisch geprüft und ist in der Regel nach 1–2 Minuten übernommen – danach diese Seite neu laden. Im ZENdomizer kann es wegen des Caches von GitHub bis zu 10 Minuten länger dauern. Falls etwas nicht passt, steht der Grund im Vorschlag.",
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
      bearbeiten: "Edit",
      offen: "Change pending",
      titel_neu: "New vehicle",
      titel_bearbeiten: "Edit vehicle",
      wird_gesendet: "Sending …",
      fehler_netz: "No connection. Please try again.",
      pr_ansehen: "View proposal",
    },
    neu: "+ New vehicle",
    aktion: "Action",
    form: {
      hinweis: "Note (optional)",
      hinweis_platzhalter: "e.g. source, missing country, explanation",
      senden: "Send proposal",
      abbrechen: "Cancel",
      schliessen: "Close",
      regeln: "Please spell everything exactly as in the game. Each car exists only once per category – special editions get their own model name.",
      erfolg_titel: "Thank you!",
      erfolg_text: "Your proposal is checked automatically and usually applied within 1–2 minutes – reload this page afterwards. ZENdomizer may take up to 10 minutes longer because of GitHub's cache. If something is wrong, the reason is noted in the proposal.",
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
  td.aktion{white-space:nowrap}
  .knopf.klein{padding:.2rem .6rem;font-size:.85rem;background:#333}
  .knopf.klein:hover{background:#444}
  .werkzeuge{display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap}
  dialog{background:#1f1c27;color:#eee;border:1px solid #444;border-radius:.6rem;max-width:34rem;width:calc(100% - 2rem)}
  dialog::backdrop{background:rgba(0,0,0,.6)}
  dialog form{display:grid;grid-template-columns:1fr 1fr;gap:.6rem}
  dialog label{display:flex;flex-direction:column;font-size:.85rem;color:#aaa;gap:.2rem}
  dialog label.breit,dialog .breit{grid-column:1/-1}
  dialog label.haken{flex-direction:row;align-items:center;gap:.4rem;color:#eee}
  dialog input,dialog select{font-size:1rem;padding:.4rem;border-radius:.3rem;border:1px solid #444;background:#14121a;color:#eee}
  dialog [aria-invalid=true]{border-color:#ff6b6b;outline:1px solid #ff6b6b}
  .honig{position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden}
  #v-meldung{color:#ffb4a8}
  .knoepfe{display:flex;gap:.5rem;justify-content:flex-end}
  .leise-text{color:#aaa;font-size:.85rem;margin:0}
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
    `<th data-spalte="${sp}" aria-sort="none"><button type="button" title="${escapeHtml(s.sortieren_nach)} ${escapeHtml(s.liste.spalten[sp])}">${escapeHtml(s.liste.spalten[sp])}</button></th>`).join("") +
    `<th><span class="honig">${escapeHtml(s.aktion)}</span></th>`;
  const sp = s.liste.spalten;
  const f = s.form;
  const dialog = `
<dialog id="formular" aria-labelledby="v-titel">
  <h2 id="v-titel"></h2>
  <form id="v-form" method="dialog" novalidate>
    <label>${escapeHtml(sp.category)}<select id="v-category" required></select></label>
    <label>${escapeHtml(sp.year)}<input id="v-year" type="number" inputmode="numeric" min="1900" max="2100" required></label>
    <label>${escapeHtml(sp.brand)}<input id="v-brand" list="marken" maxlength="40" autocomplete="off" required></label>
    <label>${escapeHtml(sp.model)}<input id="v-model" maxlength="80" autocomplete="off" required></label>
    <label>${escapeHtml(sp.country)}<select id="v-country" required></select></label>
    <label>${escapeHtml(sp.era)}<select id="v-era" required></select></label>
    <label class="haken"><input id="v-bike" type="checkbox"> ${escapeHtml(sp.bike)}</label>
    <label class="haken"><input id="v-top_tier" type="checkbox"> ${escapeHtml(sp.top_tier)}</label>
    <label class="breit">${escapeHtml(f.hinweis)}<input id="v-hinweis" maxlength="300" placeholder="${escapeHtml(f.hinweis_platzhalter)}" autocomplete="off"></label>
    <div class="honig" aria-hidden="true"><label>Website<input id="v-website" tabindex="-1" autocomplete="off"></label></div>
    <p class="breit leise-text">${escapeHtml(f.regeln)}</p>
    <p id="v-meldung" class="breit" role="alert" hidden></p>
    <div class="breit knoepfe">
      <button id="v-abbrechen" class="knopf leise" type="button">${escapeHtml(f.abbrechen)}</button>
      <button id="v-senden" class="knopf" type="submit">${escapeHtml(f.senden)}</button>
    </div>
  </form>
  <div id="v-erfolg" hidden>
    <p><strong>${escapeHtml(f.erfolg_titel)}</strong> ${escapeHtml(f.erfolg_text)}</p>
    <p id="v-erfolg-link"></p>
    <div class="knoepfe"><button id="v-schliessen" class="knopf" type="button">${escapeHtml(f.schliessen)}</button></div>
  </div>
  <datalist id="marken"></datalist>
</dialog>`;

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
  <div class="werkzeuge"><p id="zaehler"></p><button id="neu" class="knopf" type="button">${escapeHtml(s.neu)}</button></div>
  <table><thead><tr>${kopfzeile}</tr></thead><tbody id="zeilen"></tbody></table>
  <p id="leer" hidden>${escapeHtml(s.keine_treffer)}</p>
</div>
${dialog}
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
