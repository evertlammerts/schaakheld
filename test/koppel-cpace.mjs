/* De rekenkunde van koppelen met vier woorden (CPace op P-256), met de echte Web Crypto van node. De functies komen
   uit src/tail.html zelf, tussen de merken begin cpace en einde cpace; de verwachte waarden rekent dit bestand
   onafhankelijk uit, met node:crypto (SHA-256, en het uitpakken van een punt dat zegt of x op de kromme ligt).
   Draaien: node test/koppel-cpace.mjs */
import fs from 'node:fs';
import { createHash, createECDH, ECDH, webcrypto } from 'node:crypto';

let fouten = 0, regels = 0;
const check = (naam, goed) => { regels++; if (!goed) { fouten++; console.log('FAIL  ' + naam); } };

const bron = fs.readFileSync(new URL('../src/tail.html', import.meta.url), 'utf8');
const begin = bron.indexOf('/* begin cpace */'), einde = bron.indexOf('/* einde cpace */');
const NAMEN = ['kpLv', 'kpPunt', 'kpOpKromme', 'kpDeelGoed', 'kpTil', 'kpBegin', 'kpSleutels', 'kpTag', 'kpTagGoed', 'kpVerzegel', 'kpOpen', 'kpSid'];
function laad(crypto) {
  if (begin < 0 || einde < begin) throw new Error('src/tail.html heeft geen stuk tussen begin cpace en einde cpace');
  return new Function('crypto', 'utf8b', bron.slice(begin, einde) + '\nreturn { ' + NAMEN.join(', ') + ' };')(
    crypto, s => new TextEncoder().encode(s));
}

/* De afspraken die de app volgt, hier opgeschreven en niet uit de app gelezen: het domein en het kanaal uit de
   CPace-draft (DSI en CI), en P-256 zoals SEC 2 hem geeft. */
const DSI = 'CPaceP256_TAI_SchaakHeld', KANAAL = 'koppel-woorden', KANDIDATEN = 40;
const P = 2n ** 256n - 2n ** 224n + 2n ** 192n + 2n ** 96n - 1n;
const basis = (() => { const e = createECDH('prime256v1'); e.setPrivateKey(Buffer.alloc(31).toString('hex') + '01', 'hex'); return e.getPublicKey(); })();

const hex = b => Buffer.from(b).toString('hex');
const getal = b => BigInt('0x' + (hex(b) || '0'));
const x32 = x => Buffer.from(x.toString(16).padStart(64, '0'), 'hex');
const leb = n => { const u = []; do { let b = n & 127; n >>= 7; if (n) b |= 128; u.push(b); } while (n); return Buffer.from(u); };
const lv = (...delen) => Buffer.concat(delen.flatMap(d => [leb(d.length), Buffer.from(d)]));
/* het punt met deze x en een even y, of null als x niet op de kromme ligt; node weigert dan zelf */
const uitpakken = x => { try { return ECDH.convertKey(Buffer.concat([Buffer.from([2]), Buffer.from(x)]), 'prime256v1', undefined, undefined, 'uncompressed'); } catch (e) { return null; } };
function onafhankelijkG(woorden, sid) {
  const prs = Buffer.from(woorden), dsi = Buffer.from(DSI);
  const zpad = Buffer.alloc(Math.max(0, 64 - 1 - (leb(prs.length).length + prs.length) - (leb(dsi.length).length + dsi.length)));
  const gen = lv(dsi, prs, zpad, Buffer.from(KANAAL), sid);
  let eerste = null, n = 0;
  for (let i = 0; i < KANDIDATEN && !eerste; i++, n++) eerste = uitpakken(createHash('sha256').update(gen).update(Buffer.from([i])).digest());
  return { G: eerste, kandidaat: n - 1 };
}

const kp = laad(webcrypto);
const woordenlijst = fs.readFileSync(new URL('../src/words-nl.txt', import.meta.url), 'utf8').trim().split('\n');
const willekeurig = n => webcrypto.getRandomValues(new Uint8Array(n));
const vierWoorden = () => Array.from({ length: 4 }, () => woordenlijst[willekeurig(2).reduce((a, b) => a * 256 + b) % 1024]).join('-');

/* een hele uitwisseling zoals de twee apparaten hem doen: de zender en de ontvanger elk met hun eigen woorden en sid */
async function uitwisseling(woordenZ, woordenO, sidZ, sidO) {
  const z = await kp.kpBegin(woordenZ, sidZ), o = await kp.kpBegin(woordenO, sidO);
  const kz = await kp.kpSleutels(z, o.deel, false, sidZ), ko = await kp.kpSleutels(o, z.deel, true, sidO);
  return { z, o, kz, ko };
}

/* de getallen van P-256 */
{
  check('[3.5] KP0 p in de app is 2^256 - 2^224 + 2^192 + 2^96 - 1', kp.kpOpKromme(P - 1n) === !!uitpakken(x32(P - 1n)) && !kp.kpOpKromme(P));
  check('[3.5] KP0 x van het basispunt wordt geweigerd zoals node het basispunt kent', !kp.kpDeelGoed(basis.subarray(1, 33), willekeurig(32)));
  let eens = 0;
  for (let i = 0; i < 2000; i++) { const x = willekeurig(32); if (kp.kpOpKromme(getal(x)) === !!uitpakken(x)) eens++; }
  check('[3.5] KP0 op de kromme of niet: de app en node zijn het eens over 2000 willekeurige x (' + eens + ')', eens === 2000);
}

/* regel 1: zelfde woorden en sid geven dezelfde ISK, elk verschil een andere */
{
  let gelijk = 0, tagsGoed = 0, anders = 0, tagsFout = 0, open = 0, dicht = 0;
  const N = 240;
  for (let i = 0; i < N; i++) {
    const w = vierWoorden(), kamer = 'kamer' + i + 'x'.repeat(12), nO = willekeurig(16), nZ = willekeurig(16);
    const sid = kp.kpSid(kamer, nO, nZ);
    const u = await uitwisseling(w, w, sid, sid);
    if (u.kz && u.ko && hex(u.kz.isk) === hex(u.ko.isk)) gelijk++;
    const tO = await kp.kpTag(u.ko, true), tZ = await kp.kpTag(u.kz, false);
    if (await kp.kpTagGoed(u.kz, true, tO) && await kp.kpTagGoed(u.ko, false, tZ) && !(await kp.kpTagGoed(u.kz, false, tO))) tagsGoed++;
    const acc = { id: 'id' + i + 'abcdefgh', secret: hex(willekeurig(16)), toegang: true };
    const doos = await kp.kpVerzegel(u.kz, acc), terug = await kp.kpOpen(u.ko, doos);
    if (terug && terug.id === acc.id && terug.secret === acc.secret) open++;
    /* een verschil per uitwisseling, om de beurt: een ander woord (elk van de vier eens), een andere kamer, een andere
       nonce van elke kant */
    const soort = i % 4, ander = w.split('-'), plek = (i >> 2) % 4;
    ander[plek] = ander[plek] === woordenlijst[0] ? woordenlijst[1] : woordenlijst[0];
    const sidAnders = soort === 1 ? kp.kpSid(kamer + 'y', nO, nZ) : soort === 2 ? kp.kpSid(kamer, willekeurig(16), nZ) : soort === 3 ? kp.kpSid(kamer, nO, willekeurig(16)) : sid;
    const v = await uitwisseling(w, soort === 0 ? ander.join('-') : w, sid, sidAnders);
    if (v.kz && v.ko && hex(v.kz.isk) !== hex(v.ko.isk)) anders++;
    if (!(await kp.kpTagGoed(v.kz, true, await kp.kpTag(v.ko, true)))) tagsFout++;
    if ((await kp.kpOpen(v.ko, await kp.kpVerzegel(v.kz, acc))) === null) dicht++;
  }
  check('[3.5] KP1 dezelfde woorden en sid: dezelfde ISK aan beide kanten (' + gelijk + ' van ' + N + ')', gelijk === N);
  check('[3.5] KP1 de tag van elke rol klopt bij de ander en niet voor de andere rol (' + tagsGoed + ' van ' + N + ')', tagsGoed === N);
  check('[3.5] KP1 het verzegelde account gaat open bij de ander (' + open + ' van ' + N + ')', open === N);
  check('[3.5] KP1 een ander woord, een andere kamer of een andere nonce: een andere ISK (' + anders + ' van ' + N + ')', anders === N);
  check('[3.5] KP1 en dan klopt de tag niet (' + tagsFout + ' van ' + N + ')', tagsFout === N);
  check('[3.5] KP1 en gaat het account niet open (' + dicht + ' van ' + N + ')', dicht === N);
}

/* regel 2: een deel dat niet kan, wordt geweigerd voor het importeren */
{
  const eigen = (await kp.kpBegin(vierWoorden(), kp.kpSid('kamerkamer01', willekeurig(16), willekeurig(16)))).deel;
  let nietOp = null;
  while (!nietOp) { const x = willekeurig(32); if (!uitpakken(x)) nietOp = x; }
  const ff = new Uint8Array(32).fill(255);
  check('[3.5] KP2 x = p wordt geweigerd', !kp.kpDeelGoed(x32(P), eigen));
  check('[3.5] KP2 x = 2^256 - 1 wordt geweigerd', !kp.kpDeelGoed(ff, eigen));
  check('[3.5] KP2 een x die node niet op de kromme vindt, wordt geweigerd', !kp.kpDeelGoed(nietOp, eigen));
  check('[3.5] KP2 x van het basispunt wordt geweigerd', !kp.kpDeelGoed(basis.subarray(1, 33), eigen));
  check('[3.5] KP2 het eigen deel wordt geweigerd', !kp.kpDeelGoed(eigen, eigen));
  check('[3.5] KP2 een deel van 31 of 33 bytes wordt geweigerd', !kp.kpDeelGoed(willekeurig(31), eigen) && !kp.kpDeelGoed(willekeurig(33), eigen));
  check('[3.5] KP2 een deel dat geen bytes zijn, wordt geweigerd', !kp.kpDeelGoed('A'.repeat(43), eigen) && !kp.kpDeelGoed(null, eigen));
  const nul = new Uint8Array(32);
  check('[3.5] KP2 x = 0 ligt op de kromme, voor node ook', kp.kpDeelGoed(nul, eigen) && !!uitpakken(nul));
  check('[3.5] KP2 het punt bij x = 0 is dat van node', hex(kp.kpTil(nul)) === hex(uitpakken(nul)));
  const z = await kp.kpBegin(vierWoorden(), kp.kpSid('kamerkamer02', willekeurig(16), willekeurig(16)));
  const s = await kp.kpSleutels(z, nul, true, kp.kpSid('kamerkamer02', willekeurig(16), willekeurig(16)));
  check('[3.5] KP2 met x = 0 als deel van de ander komt er gewoon een ISK', !!s && s.isk.length === 32);
  /* kpSleutels zelf weigert zo'n deel, voor Web Crypto het ziet */
  let imports = 0;
  const tellend = { getRandomValues: a => webcrypto.getRandomValues(a), subtle: new Proxy(webcrypto.subtle, {
    get(t, k) { const f = t[k]; return k === 'importKey' ? (...a) => { imports++; return f.apply(t, a); } : f.bind(t); } }) };
  const kt = laad(tellend), sidT = kt.kpSid('kamerkamer03', willekeurig(16), willekeurig(16));
  const zt = await kt.kpBegin(vierWoorden(), sidT);
  for (const [wat, x] of [['x = p', x32(P)], ['een x naast de kromme', nietOp], ['x van het basispunt', basis.subarray(1, 33)],
    ['het eigen deel', zt.deel], ['een deel van 31 bytes', willekeurig(31)]]) {
    imports = 0;
    let r;
    try { r = await kt.kpSleutels(zt, x, true, sidT); } catch (e) { r = e.name; }
    check('[3.5] KP2 kpSleutels weigert ' + wat + ' zonder iets te importeren (' + (r === null ? 'null' : typeof r === 'string' ? r : 'sleutels') + ', ' + imports + ' imports)', r === null && imports === 0);
  }
  let til = 0;
  for (let i = 0; i < 50; i++) {
    let x = null;
    while (!x) { const k = willekeurig(32); if (uitpakken(k)) x = k; }
    if (hex(kp.kpTil(x)) === hex(uitpakken(x))) til++;
  }
  check('[3.5] KP2 een goed deel wordt het punt met de even y, zoals node het uitpakt (' + til + ' van 50)', til === 50);
}

/* regel 3: de kaart van woorden en sid naar G */
{
  /* bekende antwoorden, uitgerekend met onafhankelijkG hieronder en daar ook nagerekend; bij de eerste ligt de
     eerste kandidaat naast de kromme, bij de tweede de eerste vier */
  const VECTOREN = [
    { woorden: 'lang-beloven-kaal-neer', kamer: 'kamerkamer000001', nO: '00'.repeat(16), nZ: '01'.repeat(16),
      G: '0495c82884df2aee9b0d15a4c6ce0f696693faa43fee12de52aa0bb593049c1ee455e8e36071dbcd47ca1a2c2ffcaaeeeafbaab3230a23ed98f29797d231791d3c' },
    { woorden: 'aaien-aardbol-aarde-aardig', kamer: 'kamerkamer000001', nO: '00'.repeat(16), nZ: '01'.repeat(16),
      G: '0402e92b3dd013faa3c730775f81ad829fc4115d9824c01adb294785a78f05be0aea0f22f5f8cd442e93e8cb33703e0d7b1f2d0384f36d61548fbc76a9388b33aa' }
  ];
  for (const v of VECTOREN) {
    const sid = lv(Buffer.from(v.kamer), Buffer.from(v.nO, 'hex'), Buffer.from(v.nZ, 'hex'));
    const zelf = onafhankelijkG(v.woorden, sid);
    check('[3.5] KP3 de sid is lv_cat(kamer, nonce van de ontvanger, nonce van de zender)', hex(kp.kpSid(v.kamer, Buffer.from(v.nO, 'hex'), Buffer.from(v.nZ, 'hex'))) === hex(sid));
    check('[3.5] KP3 de onafhankelijke kaart geeft het bekende antwoord voor ' + v.woorden, !!zelf.G && hex(zelf.G) === v.G);
    check('[3.5] KP3 de kaart van de app geeft het bekende antwoord voor ' + v.woorden, hex(await kp.kpPunt(v.woorden, sid)) === v.G);
  }
  check('[3.5] KP3 testopzet: de vectoren beginnen met kandidaten naast de kromme',
    VECTOREN.every(v => onafhankelijkG(v.woorden, lv(Buffer.from(v.kamer), Buffer.from(v.nO, 'hex'), Buffer.from(v.nZ, 'hex'))).kandidaat > 0));

  let digests = 0;
  const tellend = { getRandomValues: a => webcrypto.getRandomValues(a), subtle: new Proxy(webcrypto.subtle, {
    get(t, k) { const f = t[k]; return k === 'digest' ? (...a) => { digests++; return f.apply(t, a); } : f.bind(t); } }) };
  const kt = laad(tellend);
  const tellingen = new Set(), eerste = new Set();
  let gelijkMetNode = 0;
  for (let i = 0; i < 60; i++) {
    const w = vierWoorden(), sid = kt.kpSid('kamerkamer' + i, willekeurig(16), willekeurig(16));
    digests = 0;
    const G = await kt.kpPunt(w, sid);
    tellingen.add(digests);
    const zelf = onafhankelijkG(w, sid);
    eerste.add(zelf.kandidaat);
    if (hex(G) === hex(zelf.G)) gelijkMetNode++;
  }
  check('[3.5] KP3 de kaart van de app is gelijk aan de onafhankelijke voor 60 willekeurige woorden (' + gelijkMetNode + ')', gelijkMetNode === 60);
  check('[3.5] KP3 testopzet: de eerste goede kandidaat lag niet altijd op dezelfde plek (' + [...eerste].sort() + ')', eerste.size > 1);
  check('[3.5] KP3 de kaart rekent altijd ' + KANDIDATEN + ' kandidaten uit (' + [...tellingen] + ')', tellingen.size === 1 && tellingen.has(KANDIDATEN));
}

console.log(fouten ? fouten + ' van ' + regels + ' controles van koppel-cpace faalden' : 'ALL KOPPEL-CPACE TESTS PASSED (' + regels + ')');
process.exit(fouten ? 1 : 0);
