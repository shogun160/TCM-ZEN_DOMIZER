/**
 * Kategorien: Logo und Akzentfarbe.
 *
 * Die Akzentfarbe hat den Farbton des jeweiligen Spiel-Icons (assets/logos,
 * Hintergrundfarbe des Icons in Klammern). Dunkle Icon-Farben sind aufgehellt,
 * damit sie auf schwarzem Grund als Leuchtakzent tragen - der Farbton bleibt.
 * Drift hat kein Icon und nimmt das Gelb des ZENdomizers.
 *
 * Logos liegen verkleinert (128 px) unter public/logos/ und werden als
 * statische Assets ausgeliefert.
 */
export const KATEGORIEN = {
  "AGP": { akzent: "#8d6bf0", logo: "AGP" },                       // Icon #24134d
  "Drift": { akzent: "#f5c400", logo: null, kurz: "DR" },          // kein Icon
  "Hypercar": { akzent: "#f1af36", logo: "Hypercar" },             // Icon #e99d10
  "Monster Truck": { akzent: "#e0577c", logo: "Monster_Truck" },   // Icon #d22c56
  "Motocross": { akzent: "#32f56f", logo: "Motocross" },           // Icon #079734
  "Racing": { akzent: "#ef4b4a", logo: "Racing" },                 // Icon #d51e1d
  "Rally": { akzent: "#36f1a4", logo: "Rally" },                   // Icon #043c25
  "Rally Raid": { akzent: "#e8914f", logo: "RallyRaid" },          // Icon #d87730
  "Street Tier 1": { akzent: "#c4c5c9", logo: "Street_Tier_1" },   // Icon #48494f
  "Street Tier 2": { akzent: "#4e95d9", logo: "Street_Tier_2" },   // Icon #143351
};

export const STANDARD_KATEGORIE = { akzent: "#ffffff", logo: null, kurz: "?" };
