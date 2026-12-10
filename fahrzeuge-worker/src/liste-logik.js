/**
 * Reine Listenlogik: Filtern, Sortieren, Auswahlwerte, Zustand <-> URL.
 *
 * Diese Funktionen laufen im Browser. Der Worker liefert sie unveraendert per
 * Function.prototype.toString() aus (siehe client.js) - deshalb darf keine von
 * ihnen etwas von ausserhalb ihres eigenen Rumpfs benutzen (keine Imports,
 * keine Modulkonstanten). In den Tests laufen sie direkt.
 */

/** Zustand aus URLSearchParams; unbekannte oder leere Werte fallen weg. */
export function zustandAusParams(params) {
  const SPALTEN = ["category", "brand", "model", "year", "country", "era", "bike", "top_tier"];
  const JNA = ["ja", "nein"];
  const sort = params.get("sort");
  return {
    kat: params.get("kat") || "",
    marke: params.get("marke") || "",
    land: params.get("land") || "",
    aera: params.get("aera") || "",
    bike: JNA.includes(params.get("bike")) ? params.get("bike") : "",
    top: JNA.includes(params.get("top")) ? params.get("top") : "",
    q: params.get("q") || "",
    sort: SPALTEN.includes(sort) ? sort : "brand",
    dir: params.get("dir") === "desc" ? "desc" : "asc",
  };
}

/** Nur Werte, die vom Standard abweichen, landen in der URL. */
export function paramsAusZustand(zustand, lang) {
  const p = new URLSearchParams();
  if (lang) p.set("lang", lang);
  for (const k of ["kat", "marke", "land", "aera", "bike", "top", "q"]) {
    if (zustand[k]) p.set(k, zustand[k]);
  }
  if (zustand.sort !== "brand") p.set("sort", zustand.sort);
  if (zustand.dir !== "asc") p.set("dir", zustand.dir);
  return p;
}

export function filtern(fahrzeuge, zustand) {
  const norm = (t) => String(t).normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  const woerter = norm(zustand.q).split(" ").filter(Boolean);
  const jaNein = (wert, filter) => !filter || (filter === "ja") === (wert === true);
  return fahrzeuge.filter((v) =>
    (!zustand.kat || v.category === zustand.kat) &&
    (!zustand.marke || v.brand === zustand.marke) &&
    (!zustand.land || v.country === zustand.land) &&
    (!zustand.aera || v.era === zustand.aera) &&
    jaNein(v.bike, zustand.bike) &&
    jaNein(v.top_tier, zustand.top) &&
    // Jedes Suchwort muss in Marke oder Modell vorkommen ("ford gt" findet "Ford GT").
    woerter.every((w) => norm(`${v.brand} ${v.model}`).includes(w))
  );
}

/**
 * Sortiert nach einer Spalte; bei Gleichstand nach Marke, Modell, Jahr.
 * anzeige(spalte, wert) liefert den angezeigten Text (z. B. uebersetztes
 * Land), damit die Reihenfolge zu dem passt, was man sieht.
 */
export function sortieren(fahrzeuge, sort, dir, lang, anzeige) {
  const coll = new Intl.Collator(lang, { sensitivity: "base", numeric: true });
  const zeige = anzeige || ((_, w) => w);
  const wert = (v, s) => {
    if (s === "year") return Number(v.year);
    if (s === "bike" || s === "top_tier") return v[s] ? 1 : 0;
    return String(zeige(s, v[s]));
  };
  const vergleich = (a, b, s) => {
    const x = wert(a, s), y = wert(b, s);
    return typeof x === "number" ? x - y : coll.compare(x, y);
  };
  const faktor = dir === "desc" ? -1 : 1;
  return [...fahrzeuge].sort((a, b) =>
    faktor * vergleich(a, b, sort) ||
    vergleich(a, b, "brand") || vergleich(a, b, "model") || vergleich(a, b, "year"));
}

/** Sortierte, eindeutige Werte einer Spalte fuer die Auswahllisten. */
export function auswahlwerte(fahrzeuge, spalte, lang, anzeige) {
  const coll = new Intl.Collator(lang, { sensitivity: "base", numeric: true });
  const zeige = anzeige || ((_, w) => w);
  return [...new Set(fahrzeuge.map((v) => v[spalte]))]
    .sort((a, b) => coll.compare(String(zeige(spalte, a)), String(zeige(spalte, b))));
}

/**
 * Baut aus den Formularwerten (Text/Checkbox) das Fahrzeug fuer den Vorschlag.
 * Unveraenderte Felder bleiben exakt wie im Bestand - auch Altlasten wie ein
 * Leerzeichen am Ende oder ein Modellname als Zahl -, damit eine Korrektur des
 * Jahres nicht an einer fremden Schreibweise scheitert. Geaenderte Texte werden
 * getrimmt und Unicode-normalisiert.
 */
export function baueNachher(werte, vorher) {
  const FELDER = ["category", "bike", "brand", "model", "year", "country", "era", "top_tier"];
  const aus = {};
  for (const f of FELDER) {
    if (f === "bike" || f === "top_tier") {
      aus[f] = werte[f] === true;
    } else if (vorher && String(werte[f]) === String(vorher[f])) {
      aus[f] = vorher[f];
    } else if (f === "year") {
      const t = String(werte.year).trim();
      aus[f] = /^\d{1,4}$/.test(t) ? Number(t) : t;
    } else {
      aus[f] = String(werte[f]).trim().replace(/\s+/g, " ").normalize("NFC");
    }
  }
  return aus;
}

/**
 * Aera-Vorschlag aus dem Baujahr fuer neue Fahrzeuge: vor 2000 "classic",
 * ab 2000 "modern". Trifft im Bestand (Stand 12/2026) 756 von 767 Eintraege;
 * die Ausnahmen (z. B. Toyota Supra A80 von 2000 als Klassiker) zeigen, warum
 * es nur ein Vorschlag ist, den man ueberschreiben kann.
 * Liefert null, solange kein gueltiges Jahr eingegeben ist.
 */
export function aeraVorschlag(jahr) {
  const t = String(jahr ?? "").trim();
  if (!/^\d{4}$/.test(t)) return null;
  return Number(t) < 2000 ? "classic" : "modern";
}
