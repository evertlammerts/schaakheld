#!/usr/bin/env node
/* Speelt de stappen van Turbo (TURBO_STAPPEN in src/engine.js) tegen elkaar
   via turboZet en drukt per paar af hoe vaak de sterkere stap won, remise
   speelde en verloor, en zijn score. Hiermee zijn de waarden van de stappen
   ertussen gezet: elke stap scoort over 240 potjes tussen 60 en 75 procent
   tegen de stap eronder.

     node tools/turbo-ladder.js <paren> <potjes> <zaad> [processen] [stap=waarden ...]

   paren: buren (2 tegen 1 tot 21 tegen 20), twee (3 tegen 1 tot 21 tegen 19)
   of een lijst als 5-6,12-13. potjes per paar, even: elke opening speelt
   twee keer, de sterkere stap eerst met wit en dan met zwart. Een opening is
   vier halve zetten zomaar, dezelfde voor elk paar. processen: werkers
   tegelijk, standaard hoogstens 8. stap=waarden speelt een stap met andere
   waarden, als JSON, bijvoorbeeld 13='{"boek":true,"diepte":2,"marge":10}'.

   Elke speler heeft een eigen engine, met een eigen tabel die aan het begin
   van een potje leeg is. De zoektochten tellen posities, geen tijd, en elk
   potje heeft een eigen zaad: hetzelfde zaad geeft dezelfde tabel, met
   hoeveel werkers ook en met welke andere paren erbij.

   Na vier halve zetten zomaar staat geen stelling meer in het openingsboek:
   wat het boek een stap oplevert, zit dus niet in deze getallen. */
'use strict';
const path = require('path');
const os = require('os');
const { fork } = require('child_process');

const BRON = path.join(__dirname, '..', 'src', 'engine.js');
const OPENING = 4;
/* Een potje dat na 150 zetten nog loopt, wint wie in materiaal (de waarden van
   de engine) 5,00 of meer voor staat; anders remise. Zo blijft een potje
   tussen twee zwakke stappen die geen mat kunnen zetten niet eindeloos lopen. */
const MAX_HALVE_ZETTEN = 300, BESLIST = 500;
/* een budget in ms dat nooit opraakt: alleen het aantal posities beslist */
const RUIM = 1e9;

function mulberry32(a) {
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function meng(...getallen) {
  let h = 0x811c9dc5;
  for (const n of getallen) { h = Math.imul(h ^ (n >>> 0), 0x01000193); h ^= h >>> 15; }
  return h >>> 0;
}

/* een eigen instantie van de engine: een eigen tabel en een eigen TURBO_STAPPEN */
function nieuweEngine(waarden) {
  delete require.cache[require.resolve(BRON)];
  const E = require(BRON);
  for (const stap of Object.keys(waarden)) E.TURBO_STAPPEN[stap - 1] = waarden[stap];
  return E;
}

function opening(E, zaad, k) {
  const rng = mulberry32(meng(zaad, k));
  for (;;) {
    const S = E.newGame(), zetten = [];
    for (let i = 0; i < OPENING; i++) {
      const l = E.legalMoves(S), m = l[Math.floor(rng() * l.length)];
      E.makeMove(S, m);
      zetten.push(E.moveKey(m));
    }
    if (!E.gameEnd(S).over) return zetten;
  }
}

/* Potje g van het paar: opening g/2, bij even g heeft de sterkere stap wit.
   Geeft de punten van de sterkere stap (1, een half of 0). */
function speelPotje(engines, laag, hoog, g, zaad) {
  const k = g >> 1, hoogWit = g % 2 === 0;
  const kanten = [hoogWit ? hoog : laag, hoogWit ? laag : hoog].map((stap, i) => {
    const E = engines[i], S = E.newGame();
    E.clearTT();
    return { E, S, stap, rng: mulberry32(meng(zaad, k, laag, hoog, i + 1)) };
  });
  const speel = sleutel => {
    for (const x of kanten) x.E.makeMove(x.S, x.E.legalMoves(x.S).find(m => x.E.moveKey(m) === sleutel));
  };
  opening(engines[0], zaad, k).forEach(speel);
  const S = kanten[0].S, E = kanten[0].E;
  let st = E.gameEnd(S);
  while (!st.over && S.hist.length < MAX_HALVE_ZETTEN) {
    const x = kanten[S.turn === 'w' ? 0 : 1];
    speel(x.E.moveKey(x.E.turboZet(x.S, x.stap, x.rng, RUIM)));
    st = E.gameEnd(S);
  }
  let uitslag = st.over ? st.result : 'd';
  if (!st.over) { const m = E.material(S); uitslag = m >= BESLIST ? 'w' : m <= -BESLIST ? 'b' : 'd'; }
  const punten = uitslag === 'd' ? 0.5 : (uitslag === 'w') === hoogWit ? 1 : 0;
  return { punten, halve: S.hist.length, grens: !st.over };
}

function werker(waarden) {
  const engines = [nieuweEngine(waarden), nieuweEngine(waarden)];
  process.on('message', j => process.send(Object.assign({ i: j.i }, speelPotje(engines, j.laag, j.hoog, j.g, j.zaad))));
}

function leesParen(tekst) {
  if (tekst === 'buren' || tekst === 'twee') {
    const d = tekst === 'buren' ? 1 : 2, uit = [];
    for (let s = 1; s + d <= 21; s++) uit.push([s, s + d]);
    return uit;
  }
  return tekst.split(',').map(p => {
    const [a, b] = p.split('-').map(Number);
    if (!(a >= 1 && a <= 21 && b >= 1 && b <= 21 && a !== b)) throw new Error('geen paar van twee stappen: ' + p);
    return [Math.min(a, b), Math.max(a, b)];
  });
}

function leesWaarden(args) {
  const waarden = {};
  for (const a of args) {
    const i = a.indexOf('='), stap = +a.slice(0, i);
    if (i < 0 || !(stap >= 1 && stap <= 21)) throw new Error('geen stap=waarden: ' + a);
    waarden[stap] = JSON.parse(a.slice(i + 1));
  }
  return waarden;
}

const procent = x => (100 * x).toFixed(1).replace('.', ',');

function regel(r) {
  const n = r.winst + r.remise + r.verlies, score = r.punten / n;
  const sd = Math.sqrt(Math.max(0, r.kwadraat / n - score * score));
  return '| ' + r.hoog + ' tegen ' + r.laag + ' | ' + n + ' | ' + r.winst + ' | ' + r.remise + ' | ' + r.verlies + ' | ' +
    procent(score) + '% | ±' + procent(1.96 * sd / Math.sqrt(n)) + ' | ' + Math.round(r.halve / n) + ' | ' + r.grens + ' |';
}

function hoofd(args) {
  const [parenTekst, potjesTekst, zaadTekst] = args;
  let rest = args.slice(3);
  let processen = Math.min(8, os.cpus().length);
  if (rest.length && /^\d+$/.test(rest[0])) { processen = +rest[0]; rest = rest.slice(1); }
  const paren = leesParen(parenTekst), potjes = +potjesTekst, zaad = +zaadTekst, waarden = leesWaarden(rest);
  if (!(potjes > 0 && potjes % 2 === 0)) throw new Error('potjes moet even zijn: elke opening speelt met beide kleuren');
  if (!Number.isInteger(zaad)) throw new Error('geen zaad: ' + zaadTekst);

  const stand = paren.map(([laag, hoog]) => ({ laag, hoog, winst: 0, remise: 0, verlies: 0, punten: 0, kwadraat: 0, halve: 0, grens: 0, klaar: 0 }));
  const taken = [];
  stand.forEach((r, p) => { for (let g = 0; g < potjes; g++) taken.push({ p, laag: r.laag, hoog: r.hoog, g, zaad }); });
  /* de duurste potjes eerst, zodat aan het eind geen enkel lang potje alleen loopt */
  taken.sort((a, b) => b.hoog - a.hoog || b.laag - a.laag || a.g - b.g);
  taken.forEach((t, i) => { t.i = i; });

  const t0 = Date.now();
  let volgende = 0, klaar = 0, laatsteMelding = t0;
  const werkers = [];
  const geef = w => {
    if (volgende < taken.length) w.send(taken[volgende++]);
  };
  const tabel = () => {
    const kop = ['Zaad ' + zaad + ', ' + potjes + ' potjes per paar' + (Object.keys(waarden).length ? ', met ' + JSON.stringify(waarden) : ''), '',
      '| Paar | Potjes | Winst | Remise | Verlies | Score | 95% | Halve zetten | Na 300 |', '|-|-|-|-|-|-|-|-|-|'];
    return kop.concat(stand.slice().sort((a, b) => a.hoog - a.laag - (b.hoog - b.laag) || a.hoog - b.hoog).map(regel)).join('\n');
  };
  const n = Math.min(processen, taken.length);
  for (let i = 0; i < n; i++) {
    const w = fork(__filename, ['werker', JSON.stringify(waarden)]);
    w.on('message', u => {
      const t = taken[u.i], r = stand[t.p];
      if (u.punten === 1) r.winst++; else if (u.punten === 0) r.verlies++; else r.remise++;
      r.punten += u.punten; r.kwadraat += u.punten * u.punten; r.halve += u.halve; if (u.grens) r.grens++;
      klaar++;
      if (++r.klaar === potjes) process.stderr.write(regel(r) + '\n');
      const nu = Date.now();
      if (nu - laatsteMelding > 60000) {
        laatsteMelding = nu;
        process.stderr.write(klaar + ' van ' + taken.length + ' potjes, ' + Math.round((nu - t0) / 1000) + ' s\n');
      }
      if (klaar === taken.length) {
        process.stdout.write(tabel() + '\n');
        process.stderr.write('klaar in ' + Math.round((Date.now() - t0) / 1000) + ' s\n');
        werkers.forEach(x => x.kill());
      } else geef(w);
    });
    w.on('exit', (code, signaal) => {
      if ((code || signaal) && klaar < taken.length) {
        process.stderr.write('een werker stopte (' + (code || signaal) + ')\n');
        werkers.forEach(x => x.kill());
        process.exit(1);
      }
    });
    werkers.push(w);
    geef(w);
  }
}

const [opdracht, ...rest] = process.argv.slice(2);
if (opdracht === 'werker') werker(JSON.parse(rest[0]));
else if (opdracht && rest.length >= 2) {
  try { hoofd([opdracht, ...rest]); } catch (e) { process.stderr.write(e.message + '\n'); process.exit(1); }
} else {
  process.stderr.write('gebruik: node tools/turbo-ladder.js <buren|twee|a-b,...> <potjes> <zaad> [processen] [stap=waarden ...]\n');
  process.exit(1);
}
