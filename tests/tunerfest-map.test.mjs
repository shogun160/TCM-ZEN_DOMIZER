// Zuordnungsliste TunerFest -> Garage (cars/tunerfest-map.json).
//
// Schluessel: "<TunerFest-vehicleId>|<Kategorie>". Die ID allein reicht nicht:
// TunerFest fuehrt einzelne Fahrzeuge unter derselben ID in zwei Kategorien.
// Jeder Eintrag sagt entweder, welches Garage-Fahrzeug gemeint ist ("ref"),
// oder warum es bewusst nicht in der Garage steht ("ignore"). Ein Verweis darf
// in eine andere Kategorie zeigen: Bei Abweichungen gilt, was in der Garage steht.
//
// Der woechentliche Abgleich (Donnerstag 17:45) meldet nur IDs, die hier noch
// fehlen. Aenderungen ueber die Garage zieht vorschlag.py automatisch nach.
// Wird ein Fahrzeug direkt in GitHub umbenannt oder geloescht, schlaegt dieser
// Test fehl, bis der Verweis nachgezogen oder auf "ignore" gesetzt ist - sonst
// taeuchte das Fahrzeug beim naechsten Lauf still wieder als "neu" auf.
import fs from 'node:fs';

const VEHICLES = JSON.parse(fs.readFileSync(new URL('../cars/vehicles.json', import.meta.url), 'utf8'));
const MAP = JSON.parse(fs.readFileSync(new URL('../cars/tunerfest-map.json', import.meta.url), 'utf8'));

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ ok });
  console.log(`${ok ? '✅' : '❌'} ${name}${!ok && detail ? ` — ${detail}` : ''}`);
};

const KATEGORIEN = new Set(VEHICLES.map((v) => v.category));
const eintraege = Object.entries(MAP);

check('Liste ist ein Objekt mit Eintraegen', MAP && !Array.isArray(MAP) && eintraege.length > 0);

const falscherSchluessel = eintraege.filter(([k]) => {
  const [id, kat, ...rest] = k.split('|');
  return rest.length > 0 || !id || !KATEGORIEN.has(kat);
}).map(([k]) => k);
check('Schluessel haben die Form "<id>|<Kategorie der Garage>"', falscherSchluessel.length === 0,
  falscherSchluessel.slice(0, 5).join(', '));

const falscherAufbau = eintraege.filter(([, v]) => {
  if (typeof v.tunerfest !== 'string' || !v.tunerfest.trim()) return true;
  const hatRef = 'ref' in v;
  const hatIgnore = 'ignore' in v;
  if (hatRef === hatIgnore) return true;
  if (hatIgnore) return typeof v.ignore !== 'string' || !v.ignore.trim();
  return Object.keys(v).length !== 2;
}).map(([k]) => k);
check('jeder Eintrag hat "tunerfest" und genau eines von "ref" / "ignore" (mit Begruendung)',
  falscherAufbau.length === 0, falscherAufbau.slice(0, 5).join(', '));

const gleich = (r, v) => r.category === v.category && r.brand === v.brand &&
  String(r.model) === String(v.model) && r.year === v.year;
const verwaist = eintraege.filter(([, v]) => v.ref && VEHICLES.filter((f) => gleich(v.ref, f)).length !== 1);
check('jeder Verweis trifft genau ein Garage-Fahrzeug', verwaist.length === 0,
  verwaist.slice(0, 5).map(([k, v]) => `${k} -> ${JSON.stringify(v.ref)}`).join('; ') +
  ' — Verweis nachziehen oder auf {"ignore": "<Grund>"} setzen');

process.exit(results.every((r) => r.ok) ? 0 : 1);
