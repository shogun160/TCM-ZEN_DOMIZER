/**
 * Browser-Skript der Fahrzeugliste, ausgeliefert unter /liste.js.
 *
 * Kein Build-Schritt: Die Funktionen werden per toString() zu einem Skript
 * zusammengesetzt. Die reine Logik steckt in liste-logik.js (getestet), hier
 * nur das Zusammenspiel mit der Seite. Daten werden ausschliesslich per
 * textContent/createElement eingesetzt - nie als HTML -, damit Marken- und
 * Modellnamen nichts ausfuehren koennen.
 *
 * Aufbau der Seite (src/seiten.js): Kategorie-Kacheln, aufklappbare weitere
 * Filter, Sortier-Segmente, Fahrzeugkarten, Formular-Dialog.
 */

import { zustandAusParams, paramsAusZustand, filtern, sortieren, auswahlwerte, baueNachher, aeraVorschlag } from "./liste-logik.js";

function listeClient(L) {
  const $ = (id) => document.getElementById(id);
  const lang = document.documentElement.lang;
  const T = JSON.parse($("texte").textContent);
  const K = T.kategorien || {};
  const FELDER = ["category", "bike", "brand", "model", "year", "country", "era", "top_tier"];
  const FILTER = [["marke", "brand"], ["land", "country"], ["aera", "era"]];

  let alle = [];
  let laender = {};
  let aeren = {};
  let offen = new Map(); // Fahrzeug-Objekt -> PR-URL einer laufenden Aenderung
  let zustand = L.zustandAusParams(new URLSearchParams(location.search));
  let bearbeitet = null; // Fahrzeug im Formular (null = neu)
  let aeraVonHand = false; // Aera im Formular selbst gewaehlt -> kein Vorschlag mehr

  const anzeige = (spalte, wert) => {
    if (spalte === "country") return laender[wert] || wert;
    if (spalte === "era") return aeren[wert] || wert;
    if (spalte === "bike" || spalte === "top_tier") return wert ? T.ja : T.nein;
    return String(wert);
  };
  const kat = (name) => K[name] || { akzent: "#ffffff", logo: null, kurz: "?" };

  function el(tag, klasse, text) {
    const e = document.createElement(tag);
    if (klasse) e.className = klasse;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function option(wert, text) {
    const o = el("option", "", text);
    o.value = wert;
    return o;
  }
  function link(url, text) {
    const a = el("a", "", text);
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    return a;
  }
  function logo(name) {
    const k = kat(name);
    if (k.logo) {
      const img = el("img", "logo");
      img.src = `/logos/${k.logo}.png`;
      img.alt = "";
      img.width = 58;
      img.height = 58;
      return img;
    }
    return el("span", "logo ersatz", k.kurz || "?");
  }

  // --- Auswahl und Kacheln ------------------------------------------------------

  function fuelleAuswahl() {
    for (const [feld, spalte] of FILTER) {
      const sel = $(`f-${feld}`);
      sel.replaceChildren(option("", T.alle), ...L.auswahlwerte(alle, spalte, lang, anzeige).map((w) => option(w, anzeige(spalte, w))));
      sel.value = zustand[feld];
      if (sel.value !== zustand[feld]) zustand[feld] = ""; // Wert aus der URL gibt es nicht (mehr)
    }
    for (const feld of ["bike", "top"]) {
      const sel = $(`f-${feld}`);
      sel.replaceChildren(option("", T.alle), option("ja", T.ja), option("nein", T.nein));
      sel.value = zustand[feld];
    }
    if (zustand.kat && !alle.some((v) => v.category === zustand.kat)) zustand.kat = "";
    $("f-q").value = zustand.q;
    $("mehr").open = ["marke", "land", "aera", "bike", "top"].some((f) => zustand[f]);

    // Formular: feste Listen aus dem Bestand
    $("v-category").replaceChildren(...L.auswahlwerte(alle, "category", lang, anzeige).map((w) => option(w, w)));
    $("v-country").replaceChildren(...L.auswahlwerte(alle, "country", lang, anzeige).map((w) => option(w, anzeige("country", w))));
    $("v-era").replaceChildren(...["modern", "classic"].map((w) => option(w, anzeige("era", w))));
    $("marken").replaceChildren(...L.auswahlwerte(alle, "brand", lang, anzeige).map((w) => option(w, w)));
  }

  function zeichneKacheln() {
    const anzahl = {};
    for (const v of alle) anzahl[v.category] = (anzahl[v.category] || 0) + 1;
    const kachel = (wert, inhalt, titel, n, farbe) => {
      const b = el("button", "kachel");
      b.type = "button";
      b.style.setProperty("--c", farbe);
      b.setAttribute("aria-pressed", String(zustand.kat === wert));
      b.append(inhalt, el("span", "", titel));
      if (n !== undefined) b.append(el("small", "", String(n)));
      b.addEventListener("click", () => {
        zustand.kat = wert;
        zeichne();
      });
      return b;
    };
    $("kacheln").replaceChildren(
      kachel("", el("span", "logo alle", T.alle_kategorien.toUpperCase()), T.alle_kategorien, undefined, "#00e5ff"),
      ...L.auswahlwerte(alle, "category", lang, anzeige).map((k) => kachel(k, logo(k), k, anzahl[k], kat(k).akzent))
    );
  }

  // --- Karten -----------------------------------------------------------------------

  function karte(v) {
    const k = kat(v.category);
    const art = el("article", "karte");
    art.style.setProperty("--c", k.akzent);

    const kopf = el("div", "karte-kopf");
    const titel = el("div");
    titel.append(el("p", "marke", String(v.brand)), el("h3", "modell", String(v.model)));
    kopf.append(logo(v.category), titel);

    const tags = el("ul", "tags");
    tags.append(el("li", "jahr", String(v.year)), el("li", "kat", v.category), el("li", "", anzeige("country", v.country)), el("li", "", anzeige("era", v.era)));
    if (v.bike) tags.append(el("li", "", T.spalten.bike));
    if (v.top_tier) tags.append(el("li", "top", T.top));

    const fuss = el("div", "karte-fuss");
    if (offen.has(v)) {
      fuss.append(link(offen.get(v), T.offen));
    } else {
      const knopf = el("button", "", `✎ ${T.bearbeiten}`);
      knopf.type = "button";
      knopf.setAttribute("aria-label", `${T.bearbeiten}: ${v.brand} ${v.model} (${v.year}, ${v.category})`);
      knopf.addEventListener("click", () => oeffneFormular(v));
      fuss.append(knopf);
    }
    art.append(kopf, tags, fuss);
    return art;
  }

  function zeichne() {
    const treffer = L.sortieren(L.filtern(alle, zustand), zustand.sort, zustand.dir, lang, anzeige);
    $("karten").replaceChildren(...treffer.map(karte));
    $("leer").hidden = treffer.length > 0;
    $("zaehler").textContent = T.zaehler.replace("{n}", treffer.length).replace("{m}", alle.length);
    zeichneKacheln();
    for (const b of document.querySelectorAll(".segment [data-sort]")) {
      const aktiv = b.dataset.sort === zustand.sort;
      b.setAttribute("aria-pressed", String(aktiv));
      b.querySelector(".pfeil").textContent = aktiv ? (zustand.dir === "asc" ? " ↑" : " ↓") : "";
    }
    history.replaceState(null, "", `?${L.paramsAusZustand(zustand, lang)}`);
  }

  // --- Formular ---------------------------------------------------------------------

  function meldung(text, url) {
    const m = $("v-meldung");
    m.replaceChildren(document.createTextNode(text));
    if (url) m.append(" ", link(url, T.pr_ansehen));
    m.hidden = !text;
  }

  function schlageAeraVor() {
    if (bearbeitet || aeraVonHand) return;
    const vorschlag = L.aeraVorschlag($("v-year").value);
    if (vorschlag) $("v-era").value = vorschlag;
    $("v-era-vorschlag").hidden = !vorschlag;
  }

  function oeffneFormular(v) {
    bearbeitet = v;
    aeraVonHand = false;
    $("v-titel").textContent = v ? T.titel_bearbeiten : T.titel_neu;
    $("v-category").value = v ? v.category : (zustand.kat || $("v-category").options[0]?.value || "");
    $("v-brand").value = v ? String(v.brand) : "";
    $("v-model").value = v ? String(v.model) : "";
    $("v-year").value = v ? String(v.year) : "";
    $("v-country").value = v ? v.country : "";
    $("v-era").value = v ? v.era : "modern";
    $("v-era-vorschlag").hidden = true;
    $("v-bike").checked = v ? v.bike === true : false;
    $("v-top_tier").checked = v ? v.top_tier === true : false;
    $("v-hinweis").value = "";
    $("v-website").value = "";
    for (const e of document.querySelectorAll("#v-form [aria-invalid]")) e.removeAttribute("aria-invalid");
    meldung("");
    $("v-form").hidden = false;
    $("v-erfolg").hidden = true;
    $("v-senden").disabled = false;
    $("formular").showModal();
  }

  async function sende(ev) {
    ev.preventDefault();
    const werte = {};
    for (const f of FELDER) {
      const e = $(`v-${f}`);
      werte[f] = e.type === "checkbox" ? e.checked : e.value;
    }
    const anfrage = {
      aktion: bearbeitet ? "aendern" : "neu",
      ...(bearbeitet ? { vorher: bearbeitet } : {}),
      nachher: L.baueNachher(werte, bearbeitet),
      hinweis: $("v-hinweis").value,
      website: $("v-website").value,
    };
    for (const e of document.querySelectorAll("#v-form [aria-invalid]")) e.removeAttribute("aria-invalid");
    $("v-senden").disabled = true;
    meldung(T.wird_gesendet);
    let antwort;
    try {
      const res = await fetch("/api/vorschlag", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(anfrage),
      });
      if (res.status === 401) { location.reload(); return; }
      antwort = await res.json();
    } catch {
      antwort = { ok: false, fehler: T.fehler_netz };
    }
    $("v-senden").disabled = false;
    if (antwort.ok) {
      if (bearbeitet) offen.set(bearbeitet, antwort.pr);
      $("v-form").hidden = true;
      $("v-erfolg").hidden = false;
      $("v-erfolg-link").replaceChildren(link(antwort.pr, T.pr_ansehen));
      zeichne();
      return;
    }
    const feld = antwort.feld && $(`v-${antwort.feld}`);
    if (feld) {
      feld.setAttribute("aria-invalid", "true");
      feld.focus();
    }
    meldung(antwort.fehler || T.fehler_netz, antwort.url);
  }

  // --- Ereignisse ---------------------------------------------------------------------

  for (const [feld] of [...FILTER, ["bike"], ["top"]]) {
    $(`f-${feld}`).addEventListener("change", (e) => { zustand[feld] = e.target.value; zeichne(); });
  }
  let warte;
  $("f-q").addEventListener("input", (e) => {
    clearTimeout(warte);
    warte = setTimeout(() => { zustand.q = e.target.value; zeichne(); }, 150);
  });
  $("zuruecksetzen").addEventListener("click", () => {
    zustand = L.zustandAusParams(new URLSearchParams());
    fuelleAuswahl();
    zeichne();
  });
  for (const b of document.querySelectorAll(".segment [data-sort]")) {
    b.addEventListener("click", () => {
      zustand.dir = zustand.sort === b.dataset.sort && zustand.dir === "asc" ? "desc" : "asc";
      zustand.sort = b.dataset.sort;
      zeichne();
    });
  }
  $("neu").addEventListener("click", () => oeffneFormular(null));
  $("v-year").addEventListener("input", schlageAeraVor);
  $("v-era").addEventListener("change", () => {
    aeraVonHand = true;
    $("v-era-vorschlag").hidden = true;
  });
  $("v-form").addEventListener("submit", sende);
  for (const id of ["v-abbrechen", "v-schliessen"]) {
    $(id).addEventListener("click", () => $("formular").close());
  }

  fetch(`/api/fahrzeuge?lang=${lang}`, { credentials: "same-origin" })
    .then((res) => {
      if (res.status === 401) { location.reload(); throw new Error("abgemeldet"); }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then((daten) => {
      alle = daten.fahrzeuge;
      laender = daten.laender || {};
      aeren = daten.aeren || {};
      offen = new Map(Object.entries(daten.offen || {}).map(([i, url]) => [alle[Number(i)], url]).filter(([v]) => v));
      fuelleAuswahl();
      $("laden").hidden = true;
      $("liste").hidden = false;
      zeichne();
    })
    .catch((err) => {
      if (err.message === "abgemeldet") return;
      $("laden").textContent = T.fehler;
    });
}

export function clientSkript() {
  const logik = { zustandAusParams, paramsAusZustand, filtern, sortieren, auswahlwerte, baueNachher, aeraVorschlag };
  const teile = Object.entries(logik).map(([name, fn]) => `${name}: ${fn.toString()}`);
  // Wrangler baut mit esbuild und "keepNames": Dabei landen Aufrufe der
  // Hilfsfunktion __name(fn, "name") in den Funktionsruempfen - und damit per
  // toString() auch in diesem Skript. Im Browser gibt es __name nicht; ohne
  // diesen Ersatz stuerzt die Liste dort ab, obwohl alle Tests gruen sind
  // (die Tests laufen ungebuendelt). Siehe test/liste.test.js.
  const ersatz = "var __name = function (fn) { return fn; };";
  return `"use strict";\n${ersatz}\n(${listeClient.toString()})({\n${teile.join(",\n")}\n});\n`;
}
