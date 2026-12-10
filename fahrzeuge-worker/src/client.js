/**
 * Browser-Skript der Fahrzeugliste, ausgeliefert unter /liste.js.
 *
 * Kein Build-Schritt: Die Funktionen werden per toString() zu einem Skript
 * zusammengesetzt. Die reine Logik steckt in liste-logik.js (getestet), hier
 * nur das Zusammenspiel mit der Seite. Daten werden ausschliesslich per
 * textContent/createElement eingesetzt - nie als HTML -, damit Marken- und
 * Modellnamen nichts ausfuehren koennen.
 */

import { zustandAusParams, paramsAusZustand, filtern, sortieren, auswahlwerte } from "./liste-logik.js";

function listeClient(L) {
  const $ = (id) => document.getElementById(id);
  const lang = document.documentElement.lang;
  const T = JSON.parse($("texte").textContent);
  const SPALTEN = ["category", "brand", "model", "year", "country", "era", "bike", "top_tier"];
  const FILTER = [["kat", "category"], ["marke", "brand"], ["land", "country"], ["aera", "era"]];

  let alle = [];
  let laender = {};
  let aeren = {};
  let zustand = L.zustandAusParams(new URLSearchParams(location.search));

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
  const logik = { zustandAusParams, paramsAusZustand, filtern, sortieren, auswahlwerte };
  const teile = Object.entries(logik).map(([name, fn]) => `${name}: ${fn.toString()}`);
  // Wrangler baut mit esbuild und "keepNames": Dabei landen Aufrufe der
  // Hilfsfunktion __name(fn, "name") in den Funktionsruempfen - und damit per
  // toString() auch in diesem Skript. Im Browser gibt es __name nicht; ohne
  // diesen Ersatz stuerzt die Liste dort ab, obwohl alle Tests gruen sind
  // (die Tests laufen ungebuendelt). Siehe test/liste.test.js.
  const ersatz = "var __name = function (fn) { return fn; };";
  return `"use strict";\n${ersatz}\n(${listeClient.toString()})({\n${teile.join(",\n")}\n});\n`;
}
