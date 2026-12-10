/**
 * Browser-Skript der Fahrzeugliste, ausgeliefert unter /liste.js.
 *
 * Kein Build-Schritt: Die Funktionen werden per toString() zu einem Skript
 * zusammengesetzt. Die reine Logik steckt in liste-logik.js (getestet), hier
 * nur das Zusammenspiel mit der Seite. Daten werden ausschliesslich per
 * textContent/createElement eingesetzt - nie als HTML -, damit Marken- und
 * Modellnamen nichts ausfuehren koennen.
 */

import { zustandAusParams, paramsAusZustand, filtern, sortieren, auswahlwerte, baueNachher } from "./liste-logik.js";

function listeClient(L) {
  const $ = (id) => document.getElementById(id);
  const lang = document.documentElement.lang;
  const T = JSON.parse($("texte").textContent);
  const SPALTEN = ["category", "brand", "model", "year", "country", "era", "bike", "top_tier"];
  const FILTER = [["kat", "category"], ["marke", "brand"], ["land", "country"], ["aera", "era"]];

  let alle = [];
  let laender = {};
  let aeren = {};
  let offen = new Map(); // Fahrzeug-Objekt -> PR-URL einer laufenden Aenderung
  let zustand = L.zustandAusParams(new URLSearchParams(location.search));
  let bearbeitet = null; // Fahrzeug im Formular (null = neu)

  const anzeige = (spalte, wert) => {
    if (spalte === "country") return laender[wert] || wert;
    if (spalte === "era") return aeren[wert] || wert;
    if (spalte === "bike" || spalte === "top_tier") return wert ? T.ja : T.nein;
    return String(wert);
  };

  function option(wert, text) {
    const o = document.createElement("option");
    o.value = wert;
    o.textContent = text;
    return o;
  }

  function link(url, text) {
    const a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = text;
    return a;
  }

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
    $("f-q").value = zustand.q;

    // Formular: feste Listen aus dem Bestand
    $("v-category").replaceChildren(...L.auswahlwerte(alle, "category", lang, anzeige).map((w) => option(w, w)));
    $("v-country").replaceChildren(...L.auswahlwerte(alle, "country", lang, anzeige).map((w) => option(w, anzeige("country", w))));
    $("v-era").replaceChildren(...["modern", "classic"].map((w) => option(w, anzeige("era", w))));
    $("marken").replaceChildren(...L.auswahlwerte(alle, "brand", lang, anzeige).map((w) => option(w, w)));
  }

  function zeichne() {
    const treffer = L.sortieren(L.filtern(alle, zustand), zustand.sort, zustand.dir, lang, anzeige);
    const zeilen = treffer.map((v) => {
      const tr = document.createElement("tr");
      for (const s of SPALTEN) {
        const td = document.createElement("td");
        td.textContent = anzeige(s, v[s]);
        td.dataset.label = T.spalten[s];
        if (s === "year") td.className = "zahl";
        tr.append(td);
      }
      const aktion = document.createElement("td");
      aktion.className = "aktion";
      if (offen.has(v)) {
        aktion.append(link(offen.get(v), T.offen));
      } else {
        const knopf = document.createElement("button");
        knopf.type = "button";
        knopf.className = "knopf klein";
        knopf.textContent = T.bearbeiten;
        knopf.addEventListener("click", () => oeffneFormular(v));
        aktion.append(knopf);
      }
      tr.append(aktion);
      return tr;
    });
    $("zeilen").replaceChildren(...zeilen);
    $("leer").hidden = treffer.length > 0;
    $("zaehler").textContent = T.zaehler.replace("{n}", treffer.length).replace("{m}", alle.length);

    for (const th of document.querySelectorAll("th[data-spalte]")) {
      const aktiv = th.dataset.spalte === zustand.sort;
      th.setAttribute("aria-sort", aktiv ? (zustand.dir === "asc" ? "ascending" : "descending") : "none");
    }
    history.replaceState(null, "", `?${L.paramsAusZustand(zustand, lang)}`);
  }

  // --- Formular -----------------------------------------------------------------

  function meldung(text, url) {
    const m = $("v-meldung");
    m.replaceChildren(document.createTextNode(text));
    if (url) m.append(" ", link(url, T.pr_ansehen));
    m.hidden = !text;
  }

  function oeffneFormular(v) {
    bearbeitet = v;
    $("v-titel").textContent = v ? T.titel_bearbeiten : T.titel_neu;
    $("v-category").value = v ? v.category : $("v-category").options[0]?.value || "";
    $("v-brand").value = v ? String(v.brand) : "";
    $("v-model").value = v ? String(v.model) : "";
    $("v-year").value = v ? String(v.year) : "";
    $("v-country").value = v ? v.country : "";
    $("v-era").value = v ? v.era : "modern";
    $("v-bike").checked = v ? v.bike === true : false;
    $("v-top_tier").checked = v ? v.top_tier === true : false;
    $("v-hinweis").value = "";
    $("v-website").value = "";
    for (const el of document.querySelectorAll("#v-form [aria-invalid]")) el.removeAttribute("aria-invalid");
    meldung("");
    $("v-form").hidden = false;
    $("v-erfolg").hidden = true;
    $("v-senden").disabled = false;
    $("formular").showModal();
  }

  async function sende(e) {
    e.preventDefault();
    const werte = {};
    for (const f of SPALTEN) {
      const el = $(`v-${f}`);
      werte[f] = el.type === "checkbox" ? el.checked : el.value;
    }
    const nachher = L.baueNachher(werte, bearbeitet);
    const anfrage = {
      aktion: bearbeitet ? "aendern" : "neu",
      ...(bearbeitet ? { vorher: bearbeitet } : {}),
      nachher,
      hinweis: $("v-hinweis").value,
      website: $("v-website").value,
    };
    for (const el of document.querySelectorAll("#v-form [aria-invalid]")) el.removeAttribute("aria-invalid");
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
    if (antwort.feld && $(`v-${antwort.feld}`)) {
      $(`v-${antwort.feld}`).setAttribute("aria-invalid", "true");
      $(`v-${antwort.feld}`).focus();
    }
    meldung(antwort.fehler || T.fehler_netz, antwort.url);
  }

  // --- Ereignisse -----------------------------------------------------------------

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
  for (const knopf of document.querySelectorAll("th[data-spalte] button")) {
    knopf.addEventListener("click", () => {
      const s = knopf.parentElement.dataset.spalte;
      zustand.dir = zustand.sort === s && zustand.dir === "asc" ? "desc" : "asc";
      zustand.sort = s;
      zeichne();
    });
  }
  $("neu").addEventListener("click", () => oeffneFormular(null));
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
  const logik = { zustandAusParams, paramsAusZustand, filtern, sortieren, auswahlwerte, baueNachher };
  const teile = Object.entries(logik).map(([name, fn]) => `${name}: ${fn.toString()}`);
  // Wrangler baut mit esbuild und "keepNames": Dabei landen Aufrufe der
  // Hilfsfunktion __name(fn, "name") in den Funktionsruempfen - und damit per
  // toString() auch in diesem Skript. Im Browser gibt es __name nicht; ohne
  // diesen Ersatz stuerzt die Liste dort ab, obwohl alle Tests gruen sind
  // (die Tests laufen ungebuendelt). Siehe test/liste.test.js.
  const ersatz = "var __name = function (fn) { return fn; };";
  return `"use strict";\n${ersatz}\n(${listeClient.toString()})({\n${teile.join(",\n")}\n});\n`;
}
