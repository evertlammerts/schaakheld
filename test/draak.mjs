#!/usr/bin/env node
/* Turbo is een draak. In de gebouwde pagina staat de schildpad alleen nog in MP_EMOJI, de plaatjes die een kind of een
   vriend heeft; in de andere teksten staat hij nergens. Turbo is overal de eigen tekening, nooit de emoji van het
   platform, en elke tekening wijst naar een symbool dat in de pagina staat. Zonder argument de repo, anders die map. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const lees = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const fouten = [];
const eis = (ok, wat) => { if (!ok) fouten.push(wat); };
const SCHILDPAD = /🐢|schildpad|turtle/i;

const html = lees('index.html');
const plaatjes = html.match(/const MP_EMOJI = \[[^\]]*\];/);
eis(plaatjes && plaatjes[0].startsWith("const MP_EMOJI = ['🐢'"), 'de schildpad is het eerste plaatje van MP_EMOJI: een andere volgorde geeft vrienden andere plaatjes');
const rest = plaatjes ? html.replace(plaatjes[0], '') : html;
eis(!SCHILDPAD.test(rest), 'index.html: ' + (rest.split('\n').find(r => SCHILDPAD.test(r)) || '').trim().slice(0, 120));
eis(!/🐲|🐉/u.test(html), 'index.html: een draak als emoji, waar de eigen tekening hoort');
for (const f of ['privacy.html', 'manifest.webmanifest', 'README.md', 'ios/appstore.md']) {
  const regel = lees(f).split('\n').find(r => SCHILDPAD.test(r));
  eis(!regel, f + ': ' + (regel || '').trim().slice(0, 120));
}

const symbolen = [...html.matchAll(/<symbol id="([^"]+)"/g)].map(m => m[1]);
eis(JSON.stringify(symbolen) === '["draak","draak-klein"]', 'de symbolen in de pagina: ' + symbolen);
const ids = [...html.matchAll(/ id="(draak[^"]*)"/g)].map(m => m[1]);
eis(new Set(ids).size === ids.length, 'een id van de tekening staat er twee keer: ' + ids);
for (const m of html.matchAll(/url\(#([^)]+)\)/g)) eis(ids.includes(m[1]), 'de tekening wijst naar #' + m[1] + ', en dat is er niet');
eis(!/<svg[^>]*(display:\s*none|hidden(?!="))[^>]*>\s*<symbol/.test(html), 'de symbolen staan in een verborgen svg: dan verdwijnen de verlopen');
const gebruik = [...html.matchAll(/<use href="#([^"']+)"\/>/g)].map(m => m[1]);
eis(gebruik.length >= 6 && gebruik.every(g => symbolen.includes(g)), 'een tekening wijst naar een onbekend symbool: ' + gebruik);

/* in het script plakt turboPlaat de naam van het symbool aan elkaar: draai de echte functie, groot en klein */
const maker = html.match(/function turboPlaat\(groot, alleen\) \{[\s\S]*?\n\}/);
eis(!!maker, 'testopzet: turboPlaat staat in de pagina');
if (maker) {
  const plaat = new Function(maker[0] + '; return turboPlaat;')();
  for (const [groot, hoort] of [[true, 'draak'], [false, 'draak-klein']]) {
    const m = plaat(groot).match(/<use href="#([^"]+)"\/>/);
    eis(m && m[1] === hoort, 'turboPlaat(' + groot + ') wijst naar ' + (m && m[1]) + ', niet naar ' + hoort);
  }
}
eis((html.match(/<use /g) || []).length === gebruik.length + 1, 'een tekening in het script die niet uit turboPlaat komt');

if (fouten.length) { console.error('FAIL draak:\n' + fouten.join('\n')); process.exit(1); }
console.log('draak ok');
