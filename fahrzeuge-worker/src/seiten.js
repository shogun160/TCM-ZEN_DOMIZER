/**
 * HTML-Seiten des Workers (de/en). Alle dynamischen Werte laufen durch
 * escapeHtml(). Jede Seite bekommt strenge Sicherheits-Header: keine fremden
 * Skripte, kein Einbetten in fremde Seiten, nicht cachen.
 */

import { KATEGORIEN } from "./kategorien.js";
import { IGNORIEREN_GRUND } from "./vorschlag.js";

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
    anmelden_text: "Hier kann die Fahrzeugliste des ZENdomizers bearbeitet werden. " +
      "Zugang haben Mitglieder des Crew-Discords mit der passenden Rolle.",
    unter: "FAHRZEUGLISTE",
    garage: "Die <em>Garage</em>",
    willkommen: "Willkommen in der <em>Garage</em>",
    mehr_filter: "Weitere Filter",
    anmelden_knopf: "Mit Discord anmelden",
    liste: {
      alle_kategorien: "Alle",
      top: "★ Top Tier",
      aera_vorschlag: "Vorschlag aus dem Baujahr",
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
      kandidaten_titel: "Noch nicht in der Garage",
      kandidaten_text: "Diese Fahrzeuge kennt TunerFest, die Garage noch nicht. Die Angaben sind vorausgefüllt – bitte mit dem Spiel abgleichen, Fehlendes ergänzen und eintragen.",
      drift_titel: "Drift – erst die Lenkung testen",
      drift_text: "Nur eintragen, wenn die Lenkung im Direct Mode oder mit hohem Maxlock nicht blockiert.",
      eintragen: "Prüfen & eintragen",
      laeuft: "Vorschlag läuft",
      fehlt: "fehlt",
      jahr_fehlt: "Jahr ?",
      stufen: { meta: "Meta", contenders: "Contender", viable: "Viable" },
      titel_kandidat: "Neu von TunerFest",
      herkunft: "Bei TunerFest:",
      nicht_uebernehmen: "Nicht übernehmen",
      ignorieren_titel: "Drift-Kandidat nicht übernehmen",
      ignorieren_text: "Der Kandidat wird ausgeblendet und beim Wochenabgleich nicht mehr gemeldet. Rückgängig machen kann es nur ein Admin auf GitHub.",
      grund: "Begründung",
      wird_uebernommen: "Wird übernommen …",
      uebernommen: "übernommen",
      abgelehnt: "abgelehnt, Grund im Vorschlag",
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
      erfolg_text: "Dein Vorschlag wird automatisch geprüft und ist in der Regel nach 1–2 Minuten übernommen – diese Seite aktualisiert sich dann von selbst. Im ZENdomizer kann es wegen des Caches von GitHub bis zu 10 Minuten länger dauern. Falls etwas nicht passt, steht der Grund im Vorschlag.",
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
    anmelden_text: "This is where the ZENdomizer vehicle list can be edited. " +
      "Access is for members of the Crew Discord with the right role.",
    unter: "VEHICLE LIST",
    garage: "The <em>garage</em>",
    willkommen: "Welcome to the <em>garage</em>",
    mehr_filter: "More filters",
    anmelden_knopf: "Sign in with Discord",
    liste: {
      alle_kategorien: "All",
      top: "★ Top tier",
      aera_vorschlag: "Suggested from the year",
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
      kandidaten_titel: "Not in the garage yet",
      kandidaten_text: "TunerFest knows these vehicles, the garage does not yet. The details are pre-filled – please compare with the game, add what is missing and submit.",
      drift_titel: "Drift – test the steering first",
      drift_text: "Only add it if the steering does not lock in direct mode or with high max lock.",
      eintragen: "Check & add",
      laeuft: "Proposal pending",
      fehlt: "missing",
      jahr_fehlt: "Year ?",
      stufen: { meta: "Meta", contenders: "Contender", viable: "Viable" },
      titel_kandidat: "New from TunerFest",
      herkunft: "On TunerFest:",
      nicht_uebernehmen: "Don't add",
      ignorieren_titel: "Don't add drift candidate",
      ignorieren_text: "The candidate is hidden and no longer reported by the weekly check. Only an admin can undo this on GitHub.",
      grund: "Reason",
      wird_uebernommen: "Being applied …",
      uebernommen: "applied",
      abgelehnt: "rejected, see the proposal for the reason",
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
      erfolg_text: "Your proposal is checked automatically and usually applied within 1–2 minutes – this page then updates by itself. ZENdomizer may take up to 10 minutes longer because of GitHub's cache. If something is wrong, the reason is noted in the proposal.",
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
  // Keine Inline-Styles/-Skripte: CSS kommt aus /stil.css, Schriften und Logos
  // aus /fonts und /logos (statische Assets, public/).
  "Content-Security-Policy": "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  "X-Content-Type-Options": "nosniff",
  // same-origin statt no-referrer: Unter no-referrer schicken Browser bei
  // Formular-POSTs "Origin: null" (Abmelden scheiterte daran). Nach aussen
  // (GitHub, Discord) geht weiterhin kein Referrer.
  "Referrer-Policy": "same-origin",
};

function sprachwahl(lang, pfad = "/") {
  return `<span class="sprache">${SPRACHEN.map((l) => (l === lang
    ? `<strong>${l.toUpperCase()}</strong>`
    : `<a href="${pfad}?lang=${l}">${l.toUpperCase()}</a>`)).join(" · ")}</span>`;
}

function dokument(lang, inhalt) {
  const s = TEXTE[lang];
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<title>${escapeHtml(s.titel)}</title>
<link rel="preload" href="/fonts/orbitron.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/rajdhani-600.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/stil.css">
<link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32.png">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
</head><body>${inhalt}</body></html>`;
}

function antwort(status, html, zusatzHeader = {}) {
  const headers = new Headers(SICHERHEITS_HEADER);
  for (const [k, v] of Object.entries(zusatzHeader)) headers.append(k, v);
  return new Response(html, { status, headers });
}

const DISCORD_ICON = `<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.6 1.3a18.4 18.4 0 0 0-5.5 0L8.6 3a19.7 19.7 0 0 0-4.9 1.4C.5 9.1-.3 13.6.1 18.1A19.9 19.9 0 0 0 6.1 21l1.3-2a12.9 12.9 0 0 1-2-1l.5-.4a14.2 14.2 0 0 0 12.2 0l.5.4a12.9 12.9 0 0 1-2 1l1.3 2a19.8 19.8 0 0 0 6-2.9c.5-5.2-.8-9.7-3.6-13.7ZM8.5 15.3c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.2 1.1 2.1 2.4c0 1.3-.9 2.4-2.1 2.4Zm7 0c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.2 1.1 2.1 2.4c0 1.3-.9 2.4-2.1 2.4Z"/></svg>`;

/** Karte fuer Login und Hinweisseiten. */
function karte(lang, titelHtml, text, knopf, mitLogos = false) {
  const s = TEXTE[lang];
  const logos = mitLogos
    ? `<div class="logos" aria-hidden="true">${["Street_Tier_1", "Hypercar", "Racing", "Rally", "Motocross", "Monster_Truck"]
      .map((l) => `<img class="logo" src="/logos/${l}.png" alt="">`).join("")}</div>`
    : "";
  return dokument(lang, `<main class="login"><div class="login-karte">
  <div class="wort">ZENDOMIZER</div><div class="unter">${escapeHtml(s.unter)}</div>
  <h1>${titelHtml}</h1>
  <p>${escapeHtml(text)}</p>
  ${knopf}
  ${logos}
  <div>${sprachwahl(lang)}</div>
</div></main>`);
}

export function anmeldeSeite(lang) {
  const s = TEXTE[lang];
  return antwort(200, karte(lang, s.willkommen, s.anmelden_text,
    `<a class="btn btn-discord" href="/login?lang=${lang}">${DISCORD_ICON}${escapeHtml(s.anmelden_knopf)}</a>`, true));
}

/** JSON sicher in ein <script type="application/json"> einbetten. */
function jsonImHtml(daten) {
  return JSON.stringify(daten).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

export function listenSeite(lang, sitzung) {
  const s = TEXTE[lang];
  const sp = s.liste.spalten;
  const f = s.form;
  const e = escapeHtml;
  const auswahl = (id, text) => `<label class="feld"><span>${e(text)}</span><select id="f-${id}"></select></label>`;
  const segment = (k) => `<button type="button" data-sort="${k}" aria-pressed="false">${e(sp[k])}<span class="pfeil"></span></button>`;

  const dialog = `
<dialog id="formular" aria-labelledby="v-titel">
  <h2 id="v-titel"></h2>
  <form id="v-form" method="dialog" novalidate>
    <p id="v-herkunft" class="breit herkunft" hidden></p>
    <label class="feld"><span>${e(sp.category)}</span><select id="v-category" required></select></label>
    <label class="feld"><span>${e(sp.year)}</span><input id="v-year" type="number" inputmode="numeric" min="1900" max="2100" required></label>
    <label class="feld"><span>${e(sp.brand)}</span><input id="v-brand" list="marken" maxlength="40" autocomplete="off" required></label>
    <label class="feld"><span>${e(sp.model)}</span><input id="v-model" maxlength="80" autocomplete="off" required></label>
    <label class="feld"><span>${e(sp.country)}</span><select id="v-country" required></select></label>
    <label class="feld"><span>${e(sp.era)} <span id="v-era-vorschlag" class="vorschlag" hidden>· ${e(s.liste.aera_vorschlag)}</span></span><select id="v-era" required></select></label>
    <label class="haken"><input id="v-bike" type="checkbox"><span>${e(sp.bike)}</span></label>
    <label class="haken"><input id="v-top_tier" type="checkbox"><span>${e(sp.top_tier)}</span></label>
    <label class="feld breit"><span>${e(f.hinweis)}</span><input id="v-hinweis" maxlength="300" placeholder="${e(f.hinweis_platzhalter)}" autocomplete="off"></label>
    <div class="honig" aria-hidden="true"><label>Website<input id="v-website" tabindex="-1" autocomplete="off"></label></div>
    <p class="breit regeln">${e(f.regeln)}</p>
    <p id="v-meldung" class="breit" role="alert" hidden></p>
    <div class="breit knoepfe">
      <button id="v-abbrechen" class="btn btn-leise" type="button">${e(f.abbrechen)}</button>
      <button id="v-senden" class="btn btn-primaer" type="submit">${e(f.senden)}</button>
    </div>
  </form>
  <div id="v-erfolg" hidden>
    <p class="erfolg-titel">${e(f.erfolg_titel)}</p>
    <p>${e(f.erfolg_text)}</p>
    <p id="v-erfolg-link"></p>
    <div class="knoepfe"><button id="v-schliessen" class="btn btn-primaer" type="button">${e(f.schliessen)}</button></div>
  </div>
  <datalist id="marken"></datalist>
</dialog>
<dialog id="ignorieren" aria-labelledby="i-titel">
  <h2 id="i-titel">${e(s.liste.ignorieren_titel)}</h2>
  <form id="i-form" method="dialog" novalidate>
    <p class="breit herkunft"><strong id="i-name"></strong></p>
    <p class="breit regeln">${e(s.liste.ignorieren_text)}</p>
    <label class="feld breit"><span>${e(s.liste.grund)}</span><input id="i-grund" maxlength="300" autocomplete="off" required data-vorgabe="${e(IGNORIEREN_GRUND)}"></label>
    <p id="i-meldung" class="breit" role="alert" hidden></p>
    <div class="breit knoepfe">
      <button id="i-abbrechen" class="btn btn-leise" type="button">${e(f.abbrechen)}</button>
      <button id="i-senden" class="btn btn-primaer" type="submit">${e(s.liste.nicht_uebernehmen)}</button>
    </div>
  </form>
</dialog>`;

  return antwort(200, dokument(lang, `
<header class="band"><div class="band-innen">
  <div class="wort">ZENDOMIZER</div>
  <div class="rechts">${sprachwahl(lang)}
    <div class="nutzer"><span class="avatar" aria-hidden="true">${e([...sitzung.name][0] || "?")}</span><span class="name">${e(sitzung.name)}</span>
      <form method="post" action="/logout?lang=${lang}"><button class="btn btn-leise" type="submit">${e(s.abmelden)}</button></form></div>
  </div>
</div></header>
<section class="held">
  <div class="unter">${e(s.unter)}</div>
  <h1>${s.garage}</h1>
  <div class="suchzeile">
    <label class="versteckt" for="f-q">${e(s.suche)}</label>
    <input id="f-q" type="search" autocomplete="off" placeholder="${e(s.suche)}">
    <button id="neu" class="btn btn-primaer" type="button">${e(s.neu)}</button>
  </div>
</section>
<main class="inhalt">
  <p id="laden">${e(s.laden)}</p>
  <div id="liste" hidden>
    <div id="kacheln" class="kacheln" role="group" aria-label="${e(sp.category)}"></div>
    <section id="kandidaten" class="kandidaten" aria-labelledby="k-titel" hidden></section>
    <details id="mehr" class="mehr"><summary>${e(s.mehr_filter)}</summary>
      <div class="filterfeld">
        ${auswahl("marke", sp.brand)}${auswahl("land", sp.country)}${auswahl("aera", sp.era)}${auswahl("bike", sp.bike)}${auswahl("top", sp.top_tier)}
        <button id="zuruecksetzen" class="zurueck" type="button">${e(s.zuruecksetzen)}</button>
      </div>
    </details>
    <div class="werkzeug"><p id="zaehler" aria-live="polite"></p>
      <div class="segment" role="group" aria-label="${e(s.sortieren_nach)}">${segment("brand")}${segment("model")}${segment("year")}</div>
    </div>
    <div id="karten" class="karten"></div>
    <p id="leer" hidden>${e(s.keine_treffer)}</p>
  </div>
</main>
${dialog}
<div id="toast" class="toast" role="status" aria-live="polite" hidden></div>
<script type="application/json" id="texte">${jsonImHtml({ ...s.liste, kategorien: KATEGORIEN })}</script>
<script src="/liste.js" defer></script>`));
}

export function fehlerSeite(status, lang, schluessel, zusatzHeader = {}) {
  const s = TEXTE[lang];
  const knopf = MIT_ERNEUT.has(schluessel)
    ? `<a class="btn btn-discord" href="/login?lang=${lang}">${DISCORD_ICON}${escapeHtml(s.erneut)}</a>`
    : `<a class="btn btn-leise" href="/?lang=${lang}">ZENdomizer</a>`;
  return antwort(status, karte(lang, escapeHtml(s[`${schluessel}_titel`]), s[`${schluessel}_text`], knopf), zusatzHeader);
}
