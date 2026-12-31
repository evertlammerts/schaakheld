/* De sleutel van een kamer met de echte Web Crypto van node: de functies komen uit src/tail.html, tussen de twee
   kopregels van dat blok, met het blok cpace ervoor (de speelcode gebruikt het), zodat dit nooit een kopie narekent.

   Draaien: node test/kamersleutel.mjs (test.sh doet het). */
import { readFileSync } from 'node:fs';

const bron = readFileSync(new URL('../src/tail.html', import.meta.url), 'utf8');
const BEGIN = '/* [begin: de sleutel van een kamer]', EIND = '/* [einde: de sleutel van een kamer] */';
const van = bron.indexOf(BEGIN), tot = bron.indexOf(EIND);
const cpVan = bron.indexOf('/* begin cpace */'), cpTot = bron.indexOf('/* einde cpace */');
if (van < 0 || tot < van) { console.log('FAIL  het blok met de sleutel van een kamer staat niet in src/tail.html'); process.exit(1); }
if (cpVan < 0 || cpTot < cpVan) { console.log('FAIL  het blok cpace staat niet in src/tail.html'); process.exit(1); }
const NAMEN = ['kamerBegin', 'kamerIsk', 'kamerTag', 'kamerTagKlopt', 'kamerZegels', 'kamerDicht', 'kamerOpen', 'kamerVriend', 'kamerAfdruk',
  'kamerWoordBegin', 'kamerWoordIsk', 'kpBegin', 'kpSleutels'];
const K = new Function('crypto', 'TextEncoder', 'TextDecoder', 'utf8b', bron.slice(cpVan, cpTot) + bron.slice(van, tot) + '\nreturn { ' + NAMEN.join(', ') + ' };')(
  globalThis.crypto, TextEncoder, TextDecoder, t => new TextEncoder().encode(t));

let fouten = 0;
function ok(naam, cond) {
  if (!cond) fouten++;
  console.log((cond ? 'PASS' : 'FAIL') + '  ' + naam);
}
const gelijk = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const mijnDeel = b => ({ pub: b.pub, nonce: b.nonce });
const KAMER = 'kamer1abcdefghijkl', ANDERE_KAMER = 'kamer2abcdefghijkl';
const geheim = crypto.getRandomValues(new Uint8Array(16)), anderGeheim = crypto.getRandomValues(new Uint8Array(16));

const gastheer = await K.kamerBegin(), gast = await K.kamerBegin(), relay = await K.kamerBegin();
ok('[K1] een publieke sleutel is een punt van P-256 (65 bytes) en de nonce is 16 bytes', gastheer.pub.length === 65 && gastheer.pub[0] === 4 && gastheer.nonce.length === 16);
ok('[K1] de geheime sleutel blijft in Web Crypto', gastheer.kp.privateKey.extractable === false);

const iskH = await K.kamerIsk(gastheer.kp, KAMER, true, mijnDeel(gastheer), mijnDeel(gast), geheim);
const iskG = await K.kamerIsk(gast.kp, KAMER, false, mijnDeel(gast), mijnDeel(gastheer), geheim);
ok('[K1] beide kanten leiden dezelfde sleutel van 32 bytes af', iskH.length === 32 && gelijk(iskH, iskG));
ok('[K1] een ander geheim van de route geeft een andere sleutel',
  !gelijk(iskH, await K.kamerIsk(gast.kp, KAMER, false, mijnDeel(gast), mijnDeel(gastheer), anderGeheim)));
ok('[K1] zonder het geheim van de route een andere sleutel',
  !gelijk(iskH, await K.kamerIsk(gast.kp, KAMER, false, mijnDeel(gast), mijnDeel(gastheer), new Uint8Array(0))));
const andereNonce = { pub: gastheer.pub, nonce: crypto.getRandomValues(new Uint8Array(16)) };
ok('[K1] een andere nonce geeft een andere sleutel',
  !gelijk(iskH, await K.kamerIsk(gast.kp, KAMER, false, mijnDeel(gast), andereNonce, geheim)));
ok('[K1] een andere sleutel van de ander geeft een andere sleutel',
  !gelijk(iskH, await K.kamerIsk(gast.kp, KAMER, false, mijnDeel(gast), mijnDeel(relay), geheim)));
ok('[K1] een andere kamer geeft een andere sleutel',
  !gelijk(iskH, await K.kamerIsk(gast.kp, ANDERE_KAMER, false, mijnDeel(gast), mijnDeel(gastheer), geheim)));
ok('[K1] de rollen omgedraaid geeft een andere sleutel',
  !gelijk(iskH, await K.kamerIsk(gast.kp, KAMER, true, mijnDeel(gast), mijnDeel(gastheer), geheim)));

const tagH = await K.kamerTag(iskH, true), tagG = await K.kamerTag(iskG, false);
ok('[K1] de tag van elke kant klopt bij de ander', await K.kamerTagKlopt(iskG, true, tagH) && await K.kamerTagKlopt(iskH, false, tagG));
ok('[K1] een label per rol: de tag van de gastheer is geen tag van de gast', !(await K.kamerTagKlopt(iskG, false, tagH)) && !gelijk(tagH, tagG));

/* de relay geeft elke kant zijn eigen sleutel en kent het geheim van de route niet */
const metH = await K.kamerIsk(relay.kp, KAMER, false, mijnDeel(relay), mijnDeel(gastheer), new Uint8Array(0));
const metG = await K.kamerIsk(relay.kp, KAMER, true, mijnDeel(relay), mijnDeel(gast), new Uint8Array(0));
const hZiet = await K.kamerIsk(gastheer.kp, KAMER, true, mijnDeel(gastheer), mijnDeel(relay), geheim);
const gZiet = await K.kamerIsk(gast.kp, KAMER, false, mijnDeel(gast), mijnDeel(relay), geheim);
ok('[K1] met een verwisselde sleutel faalt de tag aan beide kanten',
  !(await K.kamerTagKlopt(hZiet, false, await K.kamerTag(metH, false))) && !(await K.kamerTagKlopt(gZiet, true, await K.kamerTag(metG, true))));
ok('[K1] en ook een eerlijk doorgegeven tag van de ander faalt', !(await K.kamerTagKlopt(hZiet, false, tagG)) && !(await K.kamerTagKlopt(gZiet, true, tagH)));
let kapot = false;
try { await K.kamerIsk(gast.kp, KAMER, false, mijnDeel(gast), { pub: new Uint8Array(65).fill(7), nonce: gastheer.nonce }, geheim); } catch (e) { kapot = true; }
ok('[K1] een publieke sleutel die geen punt is, geeft geen sleutel', kapot);

const zH = await K.kamerZegels(iskH, true), zG = await K.kamerZegels(iskG, false);
const tekst = JSON.stringify({ s: 1, n: 0, m: { t: 'hallo', naam: 'Fien' } });
const dicht = await K.kamerDicht(zH.uit, tekst);
ok('[K3] verzegeld en geopend aan de andere kant', (await K.kamerOpen(zG.in, dicht)) === tekst);
ok('[K3] verzegeld is twaalf bytes iv en zestien bytes tag langer', dicht.length === new TextEncoder().encode(tekst).length + 28);
ok('[K3] twee keer verzegelen geeft andere bytes', !gelijk(dicht, await K.kamerDicht(zH.uit, tekst)));
ok('[K3] de eigen richting opent het niet: elke kant heeft een sleutel per richting', (await K.kamerOpen(zH.in, dicht)) === null && (await K.kamerOpen(zG.uit, dicht)) === null);
const veranderd = dicht.slice(); veranderd[20] ^= 1;
ok('[K3] een veranderd bericht opent niet', (await K.kamerOpen(zG.in, veranderd)) === null);
ok('[K3] onder de sleutel van de relay opent het niet', (await K.kamerOpen((await K.kamerZegels(gZiet, false)).in, dicht)) === null);
ok('[K3] te kort of geen bytes opent niet', (await K.kamerOpen(zG.in, dicht.slice(0, 12))) === null && (await K.kamerOpen(zG.in, 'tekst')) === null);
ok('[K4] een stand van 500 halve zetten past verzegeld in de 4 KiB van de relay',
  JSON.stringify({ t: 'dicht', d: Buffer.from(await K.kamerDicht(zH.uit, 'x'.repeat(1500))).toString('base64url') }).length < 4096);

const vH = await K.kamerVriend(iskH, 3, 1), vG = await K.kamerVriend(iskG, 3, 1);
ok('[K5] het geheim van een vriend is aan beide kanten hetzelfde', vH.length === 32 && gelijk(vH, vG));
ok('[K5] met andere nummers van de vriendschap een ander geheim', !gelijk(vH, await K.kamerVriend(iskH, 3, 2)) && !gelijk(vH, await K.kamerVriend(iskH, 4, 1)));
ok('[K5] het geheim van een vriend is de sleutel van de kamer niet', !gelijk(vH, iskH));
ok('[K1] de plaatjes komen aan beide kanten uit dezelfde afdruk, en die is de sleutel niet',
  gelijk(await K.kamerAfdruk(iskH), await K.kamerAfdruk(iskG)) && !gelijk(await K.kamerAfdruk(iskH), iskH.slice(0, 16)));

/* een speelcode: CPace over de twee tweede woorden; de gastheer en de gast krijgen elk de nonce van zichzelf en van de ander */
const WACHTWOORD = 'appel-boom', nH = crypto.getRandomValues(new Uint8Array(16)), nG = crypto.getRandomValues(new Uint8Array(16));
const wH = await K.kamerWoordBegin(WACHTWOORD, KAMER, true, nH, nG), wG = await K.kamerWoordBegin(WACHTWOORD, KAMER, false, nG, nH);
const cH = await K.kamerWoordIsk(wH, wG.eigen.deel, true), cG = await K.kamerWoordIsk(wG, wH.eigen.deel, false);
ok('[K1] speelcode: met dezelfde tweede woorden leiden beide kanten dezelfde sleutel van 32 bytes af', !!cH && cH.length === 32 && !!cG && gelijk(cH, cG));
ok('[K1] speelcode: de tags kloppen over en weer', await K.kamerTagKlopt(cH, false, await K.kamerTag(cG, false)) && await K.kamerTagKlopt(cG, true, await K.kamerTag(cH, true)));
const wR = await K.kamerWoordBegin('aap-noot', KAMER, false, nG, nH);
const cHR = await K.kamerWoordIsk(wH, wR.eigen.deel, true), cR = await K.kamerWoordIsk(wR, wH.eigen.deel, false);
ok('[K1] speelcode: een relay met andere woorden komt op een andere sleutel uit, en zijn tag klopt niet',
  !!cHR && !!cR && !gelijk(cHR, cR) && !(await K.kamerTagKlopt(cHR, false, await K.kamerTag(cR, false))));
const k115 = await K.kpBegin(WACHTWOORD, wG.sid), s115 = await K.kpSleutels(k115, wH.eigen.deel, true, wG.sid), cH115 = await K.kamerWoordIsk(wH, k115.deel, true);
ok('[K1] speelcode: dezelfde woorden in het kanaal van koppelen geven een andere sleutel', !!s115 && !!cH115 && !gelijk(s115.isk, cH115));
ok('[K1] speelcode: het eigen deel terug wordt geweigerd', (await K.kamerWoordIsk(wH, wH.eigen.deel, true)) === null);

console.log(fouten ? fouten + ' KAMERSLEUTEL TESTS FAILED' : 'ALL KAMERSLEUTEL TESTS PASSED');
process.exit(fouten ? 1 : 0);
