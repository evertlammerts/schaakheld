#!/usr/bin/env node
/* De kleuren van de gebouwde index.html, uitgerekend: de kleuren van alles wat op het bord getekend wordt steken af tegen elk vak van
   elk bord (of een rand breed genoeg is en niet verborgen wordt, ziet deze test niet), tekst op groen is te lezen, en groen en goud houden hun eigen betekenis. Draait op de index.html in de repo-root,
   of in de map die als argument komt. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(path.resolve(process.argv[2] || ROOT), 'index.html'), 'utf8');
const fouten = [];
let controles = 0;
const eis = (ok, wat) => { controles++; if (!ok) fouten.push(wat); };

/* ---------- de opmaak ---------- */
const css = html.slice(html.indexOf('<style>') + 7, html.indexOf('</style>')).replace(/\/\*[\s\S]*?\*\//g, '');
const regels = {}, vars = {};
/* een regel in een @media staat na zijn eerste { en telt zo niet mee als regel van de hele pagina */
for (let i = 0, diep = 0, van = 0, kop = ''; i < css.length; i++) {
  if (css[i] === '{' && diep++ === 0) { kop = css.slice(van, i).trim(); van = i + 1; }
  else if (css[i] === '}' && --diep === 0) {
    const inhoud = css.slice(van, i);
    van = i + 1;
    if (kop[0] === '@') continue;
    for (const sel of kop.split(',').map(x => x.trim())) regels[sel] = (regels[sel] || '') + ';' + inhoud;
  }
}
for (const m of (regels[':root'] || '').matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) vars[m[1]] = m[2].trim();
const uit = w => { for (let n = 0; n < 9 && /var\(/.test(w); n++) w = w.replace(/var\((--[\w-]+)\)/g, (x, v) => vars[v] || 'ONBEKEND'); return w; };
const hele = h => h.length === 4 ? '#' + [...h.slice(1)].map(c => c + c).join('') : h.toUpperCase();
/* de waarde van een eigenschap; de laatste in de opmaak wint */
function waarde(sel, eig) {
  const l = [...(regels[sel] || '').matchAll(new RegExp('(?:^|[;\\s])' + eig + '\\s*:\\s*([^;]+)', 'g'))];
  return l.length ? uit(l[l.length - 1][1].trim()) : '';
}
const kleurenIn = tekst => (tekst.match(/#[0-9A-Fa-f]{6}\b|#[0-9A-Fa-f]{3}\b/g) || []).map(hele);
function kleur(sel, eig) {
  const k = kleurenIn(waarde(sel, eig));
  eis(k.length === 1, 'precies een kleur voor ' + eig + ' van ' + sel + ', nu "' + waarde(sel, eig) + '"');
  return k[0] || '#808080';
}

/* ---------- rekenen: sRGB naar CIELAB (D65), het verschil als CIE76, het contrast volgens WCAG ---------- */
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const lin = c => { c /= 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
function lab(k) {
  const [r, g, b] = k.map(lin), f = t => t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;
  const x = f((.4124564 * r + .3575761 * g + .1804375 * b) / .95047), y = f(.2126729 * r + .7151522 * g + .072175 * b),
    z = f((.0193339 * r + .119192 * g + .9503041 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const dE = (a, b) => { const x = lab(a), y = lab(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
const over = (boven, a, onder) => boven.map((c, i) => a * c + (1 - a) * onder[i]);
const licht = h => { const [r, g, b] = rgb(h).map(lin); return .2126 * r + .7152 * g + .0722 * b; };
const contrast = (a, b) => { const x = licht(a), y = licht(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
function tint(h) {
  const [r, g, b] = rgb(h), hoog = Math.max(r, g, b), d = hoog - Math.min(r, g, b);
  return 60 * (hoog === r ? ((g - b) / d + 6) % 6 : hoog === g ? (b - r) / d + 2 : (r - g) / d + 4);
}
/* de rekenaar zelf: wit tegen zwart is 100 en 21 op 1 */
eis(Math.abs(dE([255, 255, 255], [0, 0, 0]) - 100) < .01 && Math.abs(contrast('#FFFFFF', '#000000') - 21) < .01, 'testopzet: wit tegen zwart');

/* ---------- de borden ---------- */
const BORDEN = [...html.matchAll(/\{ id: '(\w+)', naam: '(\w+)', lvl: (\d), light: '(#[0-9A-F]{6})', dark: '(#[0-9A-F]{6})' \}/g)]
  .map(m => ({ id: m[1], naam: m[2], light: m[4], dark: m[5] }));
eis(BORDEN.length === (html.match(/, lvl: \d, light: /g) || []).length && BORDEN.length >= 8, 'testopzet: elk bord gelezen, nu ' + BORDEN.length);
eis(BORDEN[0] && hele(vars['--board-light']) === BORDEN[0].light && hele(vars['--board-dark']) === BORDEN[0].dark,
  'het bord in de opmaak is het eerste van de lijst, zodat de start niet verkleurt');

/* ---------- wat op het bord getekend wordt ---------- */
const MINSTENS = 20.8;
/* Wat op een ouder bord al onder de maat zat, met wat het daar haalde: lager mag het nooit worden. */
const AL_LAGER = { 'ster Goud': 15.8, 'gele pijl Goud': 18.9, 'rode pijl Lava': 16.6, 'pijl B Lava': 16.6,
  'rand fout Lava': 12.8, 'bolletje fout Lava': 18.3, 'schaak Lava': 14.6 };
const laagste = {};
function meet(wat, bord, verschil) {
  const r = Math.round(verschil * 10) / 10, sleutel = wat + ' ' + bord.naam;
  if (!(r >= laagste[wat]?.r)) laagste[wat] = { r, bord: bord.naam };
  eis(r >= (AL_LAGER[sleutel] || MINSTENS), wat + ' op bord ' + bord.naam + ': dE ' + r + ', minstens ' + (AL_LAGER[sleutel] || MINSTENS));
}
/* een teken is te zien als een van zijn kleuren afsteekt tegen het vak: een rand in inkt en wit doet dat op elk vak */
const TEKENS = {
  'gekozen stuk': ['.cell.sel'], 'hint': ['.cell.hero-pc'], 'stip': ['.cell.dot::after'], 'ring': ['.cell.ring::after'],
  'ster': ['.cell.mark'], 'rand goed': ['.cell.good'], 'bolletje goed': ['.cell.good::before'], 'rand fout': ['.cell.bad'], 'bolletje fout': ['.cell.bad::before'],
  'gemist': ['.cell.missed::after'], 'truc': ['.cell.spy'], 'schaak': ['.cell.check']
};
const PIJLEN = { 'gele pijl': '.a-sun', 'groene pijl': '.a-leaf', 'rode pijl': '.a-coral', 'pijl A': '.a-opt-a', 'pijl B': '.a-opt-b', 'pijl C': '.a-opt-c' };
const dekking = +waarde('#arrows line', 'opacity');
eis(dekking > .5 && dekking <= 1, 'testopzet: de dekking van een pijl, nu ' + dekking);
eis(+waarde('#arrows polygon', 'opacity') === dekking, 'de punt van een pijl dekt even goed als zijn lijn');
for (const sel of Object.values(PIJLEN)) eis(kleur(sel, 'fill') === kleur(sel, 'stroke'), 'de punt van ' + sel + ' heeft de kleur van zijn lijn');
for (const bord of BORDEN) {
  const vakken = [bord.light, bord.dark].map(rgb);
  /* de laatste zet is alleen een achtergrond: elk van zijn twee kleuren moet afsteken tegen elk vak */
  for (const sel of ['.cell.last.light', '.cell.last.dark']) for (const v of vakken) meet('laatste zet', bord, dE(rgb(kleur(sel, 'background')), v));
  for (const wat in TEKENS) {
    const verf = TEKENS[wat].flatMap(sel => ['background', 'box-shadow', 'border'].flatMap(e => kleurenIn(waarde(sel, e)))).map(rgb);
    eis(verf.length > 0, 'testopzet: geen kleur gevonden voor ' + wat);
    for (const v of vakken) meet(wat, bord, Math.max(...verf.map(k => dE(k, v))));
  }
  for (const wat in PIJLEN) for (const v of vakken) meet(wat, bord, dE(over(rgb(kleur(PIJLEN[wat], 'stroke')), dekking, v), v));
}

/* ---------- groen is een knop of een keuze, goud blijft goud ---------- */
const GROENE = ['.btn.sun', '.chip.on', '.switch.on', '.verder-kaart .vk-knop'];
for (const sel of GROENE) {
  const bg = kleur(sel, 'background'), c = contrast(waarde(sel, 'color') ? kleur(sel, 'color') : hele(uit(vars['--text'])), bg);
  eis(tint(bg) > 90 && tint(bg) < 150, sel + ' is groen, nu ' + bg);
  eis(c >= 4.5, 'tekst op ' + sel + ' is te lezen: ' + c.toFixed(2) + ' op 1');
  for (const goed of ['.btn.leaf', '.cell.good::before']) {
    const d = dE(rgb(bg), rgb(kleur(goed, 'background')));
    eis(d >= MINSTENS, sel + ' is een ander groen dan "goed" in ' + goed + ': dE ' + d.toFixed(1));
  }
}
for (const sel of ['.tab.on .pill', 'button.w-chip', '.theme-sw.sel']) {
  const bg = kleur(sel, 'background');
  eis(tint(bg) > 90 && tint(bg) < 150, sel + ' is een gekozen optie en zacht groen, nu ' + bg);
  for (const t of ['--text', '--text-quiet']) eis(contrast(hele(uit(vars[t])), bg) >= 4.5, t + ' op ' + sel + ' is te lezen');
}
const gekozen = tint(kleur('.opt.picked', 'background'));
eis(gekozen > 200 && gekozen < 250, 'een gekozen antwoord dat nog niet nagekeken is, is niet groen maar blauw, nu tint ' + gekozen.toFixed(0));
for (const sel of ['.opt.a .o-letter', '.opt.b .o-letter', '.opt.c .o-letter'])
  eis(contrast(kleur(sel, 'color'), kleur('.opt.picked', 'background')) >= 4.5, sel + ' op een gekozen antwoord is te lezen');
eis(tint(kleur('.kies-schuif::-webkit-slider-thumb', 'background')) > 90 && tint(kleur('.kies-schuif::-moz-range-thumb', 'background')) > 90,
  'de duim van de schuif is groen, in elke browser');
for (const [sel, eig] of [['.lp-balk i', 'background'], ['.lp-node.current .lp-g', 'background'], ['.goal .g-bar i', 'background'], ['.pat-track.full i', 'background'],
  ['.toast.gold', 'background'], ['.xp-float', 'color'], ['.cell.mark', 'box-shadow'], ['.a-sun', 'stroke']]) {
  const t = tint(kleur(sel, eig));
  eis(t > 30 && t < 50, sel + ' is geel of goud, nu tint ' + t.toFixed(0));
}
eis(kleurenIn(waarde('.xp-bar i', 'background')).every(k => tint(k) > 30 && tint(k) < 50), 'de XP-balk is goud');

if (fouten.length) {
  for (const f of fouten) console.log('FAIL kleuren: ' + f);
  process.exit(1);
}
console.log('kleuren ok (' + controles + ' controles); het kleinste verschil per teken: ' +
  Object.keys(laagste).map(w => w + ' ' + laagste[w].r + ' (' + laagste[w].bord + ')').join(', '));
