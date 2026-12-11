// Saisonwechsel der Grand-Race-Rotation (aktiveRotation / getCurrentEventIndex).
//
// .github/scripts/grandrace.py schreibt neben der laufenden Season die naechste
// (NEXT_ROTATION) mit ihrem Startzeitpunkt. Der ZENdomizer muss ab genau diesem
// Zeitpunkt umschalten - auch auf einer Seite, die schon seit Stunden offen ist -
// und darf vor dem ersten Event einer Season keinen negativen Index liefern.
import { extract, extractBlock } from './harness.mjs';

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ ok });
  console.log(`${ok ? '✅' : '❌'} ${name}${!ok && detail ? ` — ${detail}` : ''}`);
};

function uhr(sekunden) {
  return { now: () => sekunden * 1000 };
}

function engine({ start, dauer, events, next = null }) {
  const fn = new Function('Date', 'ROTATION_START', 'EVENT_DURATION', 'ROTATION', 'NEXT_ROTATION', `
    ${extract('aktiveRotation')}
    ${extract('getCurrentEventIndex')}
    ${extract('aktuellerEintrag')}
    return { index: getCurrentEventIndex, eintrag: aktuellerEintrag };
  `);
  return (t) => fn(uhr(t), start, dauer, events, next);
}

const ALT = [['A1', 'ST1 > ST2 > Racing'], ['A2', 'Hyper > Rally > RR'], ['A3', 'AGP > AGP > AGP']];
const NEU = [['N1', 'Racing > Plane > ST2', 'New'], ['N2', 'Drift > Drift > Drift']];

// --- Laufende Season --------------------------------------------------------
{
  const e = engine({ start: 1000, dauer: 600, events: ALT });
  check('erstes Event zum Start', e(1000).eintrag()[0] === 'A1');
  check('zweites Event nach 10 Minuten', e(1600).eintrag()[0] === 'A2');
  check('Rotation beginnt von vorn', e(1000 + 3 * 600).eintrag()[0] === 'A1');
  const vorher = e(1000 - 1).index();
  check('vor dem ersten Event kein negativer Index', vorher === 2 && e(1000 - 1).eintrag()[0] === 'A3', `Index ${vorher}`);
}

// --- Wechsel zur naechsten Season ------------------------------------------
{
  const next = { season: 'S12', ab: 50000, start: 50000 + 7200, eventDuration: 1200, events: NEU };
  const e = engine({ start: 1000, dauer: 600, events: ALT, next });
  check('vor dem Wechsel: alte Season', e(49999).eintrag()[0].startsWith('A'));
  check('ab dem Wechsel: neue Season', e(50000).eintrag()[0].startsWith('N'));
  check('neue Eventdauer gilt (20 Minuten)', e(57200).eintrag()[0] === 'N1' && e(57200 + 1199).eintrag()[0] === 'N1'
    && e(57200 + 1200).eintrag()[0] === 'N2');
  check('Season-Start vor rotationStart: gueltiges Event', Array.isArray(e(50000).eintrag()), JSON.stringify(e(50000).eintrag()));
}

// --- Der echte Bereich in zendomizer.html ist auswertbar ---------------------
{
  const { ROTATION, ROTATION_START, EVENT_DURATION, NEXT_ROTATION, ROTATION_SEASON } = new Function(
    `${extractBlock('// BEGIN ROTATION', '// END ROTATION')}
     return { ROTATION, ROTATION_START, EVENT_DURATION, NEXT_ROTATION, ROTATION_SEASON };`)();
  check('ROTATION_SEASON gesetzt', typeof ROTATION_SEASON === 'string' && ROTATION_SEASON.length > 0);
  check('ROTATION_START und EVENT_DURATION sind Zahlen', Number.isInteger(ROTATION_START) && Number.isInteger(EVENT_DURATION) && EVENT_DURATION > 0);
  check('ROTATION hat Eintraege mit je 3 Slots', ROTATION.length > 0 && ROTATION.every((r) => r[1].split(' > ').length === 3));
  const nextOk = NEXT_ROTATION === null || (Number.isInteger(NEXT_ROTATION.ab) && Number.isInteger(NEXT_ROTATION.start)
    && NEXT_ROTATION.eventDuration > 0 && NEXT_ROTATION.events.every((r) => r[1].split(' > ').length === 3));
  check('NEXT_ROTATION ist null oder vollstaendig', nextOk, JSON.stringify(NEXT_ROTATION)?.slice(0, 200));
  const jetzt = engine({ start: ROTATION_START, dauer: EVENT_DURATION, events: ROTATION, next: NEXT_ROTATION })(Date.now() / 1000);
  check('aktuelles Event bestimmbar', Array.isArray(jetzt.eintrag()));
}

process.exit(results.every((r) => r.ok) ? 0 : 1);
