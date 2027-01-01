/* Orakel: de app verhuist van een ouder adres (evert.lammerts.online of schaakheld.app) naar schaakdraak.app. De oude kopie maakt een verhuiscode, de nieuwe app neemt
   daarmee alles over, en de oude kopie wist zich. Elke app heeft een eigen origin (maakLocatie), zoals adressen in één
   browser. orakelVerhuisFlow draait in de flowsuite, orakelVerhuisTwee in de tweeapparatensuite; die gebruikt ook
   test/orakel-twee.js, test/orakel-twee-6.js en test/orakel-paar.js. orakelVerhuisFlow krijgt toRGBA uit flow-test.js, dat een QR
   als beeld voor jsQR maakt. Elke testnaam begint met zijn regelnummer. */

var VH_OUD = 'https://evert.lammerts.online', VH_TUSSEN = 'https://schaakheld.app', VH_NIEUW = 'https://schaakdraak.app', VH_UUR = 36e5;
function opOud(naam, o) { return maakApparaat(naam, Object.assign({ locatie: maakLocatie(VH_OUD, '/schaakheld/') }, o || {})); }
function opTussen(naam, o) { return maakApparaat(naam, Object.assign({ locatie: maakLocatie(VH_TUSSEN, '/') }, o || {})); }
function opNieuw(naam, o) { return maakApparaat(naam, Object.assign({ locatie: maakLocatie(VH_NIEUW, '/') }, o || {})); }
function opIOS(naam, o) { return maakApparaat(naam, Object.assign({ locatie: maakLocatie('schaakheld://app', '/') }, o || {})); }
/* de app alsof ze in Safari op iOS draait, in een tab of vanaf het beginscherm; f mag async zijn */
async function inSafari(opBeginscherm, f) {
  const was = navigator.standalone;
  navigator.standalone = opBeginscherm;
  try { return await f(); } finally { if (was === undefined) delete navigator.standalone; else navigator.standalone = was; }
}
/* de wegwijzer van een lege kopie: de adressen van haar knoppen, en of ze zegt dat alles op een plek is; null als ze niet leeg is */
function wegVan(app) {
  if (JSON.stringify(Object.keys(eigenSleutels(app))) !== '["schaakheld-verhuisd"]' || !app.open()) return null;
  return { naar: app.el('modalBox').querySelectorAll('a').map(function (e) { return e._attrs.href; }),
    alles: app.ziet('Alles is meeverhuisd'), ios: app.ziet('Verhuisd naar de app Schaakdraak') && app.ziet('Open de app Schaakdraak op je iPhone of iPad.') };
}
/* de naam in de zin is die onder het icoon: Schaakdraak op het eigen adres, en op het vorige geen naam */
function zelfdeWijzer(app, naar, alles, ios) {
  const naam = !alles || ios || app.ziet(naar[0].indexOf(VH_NIEUW) === 0 ? 'Open Schaakdraak vanaf je beginscherm' : 'Open de app vanaf je beginscherm');
  return naam && JSON.stringify(wegVan(app)) === JSON.stringify({ naar: naar, alles: alles, ios: !!ios });
}
/* alles wat de app op dit apparaat bewaart */
function eigenSleutels(app) {
  const uit = {};
  for (const k in app.opslag._m) if (k.indexOf('schaakheld') === 0) uit[k] = app.opslag._m[k];
  return uit;
}
/* dezelfde sleutels, met dezelfde waarden behalve het profiel, dat een sync opnieuw schrijft */
function zelfdeOpslag(voor, na) {
  const kv = Object.keys(voor).sort(), kn = Object.keys(na).sort();
  return JSON.stringify(kv) === JSON.stringify(kn) && kv.every(function (k) { return k === 'schaakheld1' || voor[k] === na[k]; });
}
/* de verzoeken van dit apparaat als "METHODE pad"; tegen(url, o) true laat een verzoek falen zoals zonder netwerk */
function luister(app, tegen) {
  const log = [];
  app.netwerk.haak = function (url, o, f) {
    log.push(((o && o.method) || 'GET') + ' ' + String(url).replace(/^https?:\/\/[^/]+/, ''));
    return tegen && tegen(url, o) ? Promise.reject(new TypeError('Load failed')) : f(url, o);
  };
  return log;
}
/* wat de app in de opslag schrijft of weghaalt, als "set sleutel" of "weg sleutel" */
function schrijfLog(app) {
  const log = [], o = app.opslag, zet = o.setItem, weg = o.removeItem;
  o.setItem = function (k, v) { log.push('set ' + k); return zet.call(o, k, v); };
  o.removeItem = function (k) { log.push('weg ' + k); return weg.call(o, k); };
  return log;
}
/* de volgende DELETE van deze doos blijft onderweg tot laat() */
function houdClaim(app, id) {
  const h = { laat: null, gezien: false }, vorige = app.netwerk.haak;
  app.netwerk.haak = function (url, o, f) {
    if (!h.gezien && o && o.method === 'DELETE' && String(url).indexOf('/v1/verhuis/' + id) >= 0) {
      h.gezien = true;
      return new Promise(function (k) { h.laat = function () { k(f(url, o)); }; });
    }
    return vorige ? vorige(url, o, f) : f(url, o);
  };
  return h;
}
/* de doos van deze code zoals de nep-server hem heeft, met zijn id en sleutel; null als hij er niet (meer) is */
async function doosOpServer(app, code) {
  const d = await app.ev('doosVan(' + JSON.stringify(code) + ')'), b = __server.dozen[d.id];
  return b && b.tot > __busNu() ? { id: d.id, sleutel: d.sleutel, b: b } : null;
}
async function doosId(app, code) { return (await app.ev('doosVan(' + JSON.stringify(code) + ')')).id; }
/* de dozen die het profiel op de server als aangekomen noemt, zoals een apparaat van dat account het leest */
async function verhuisdOpServer(app) {
  return app.ev('openJSON(ACC.secret, "profiel", __server.profiles[ACC.id].blob).then(function (d) { return Object.keys(d.set.verhuisd || {}).sort(); })');
}
/* de ids die de oude kopie bewaart van dozen die verdwenen voordat Terug ze kon nemen */
function verdwenenVan(app) {
  const t = app.opslag.getItem('schaakheld-verdwenen');
  return t ? JSON.parse(t).ids : null;
}
/* de zin na een Terug die de doos niet meer vond */
var VH_WEG_TITEL = 'Je code werkt niet meer',
  VH_WEG_ZIN = 'Alles staat nog hier, dus je kunt hier verder spelen. Ben je al verhuisd? Dan gaat deze oude app vanzelf weg.';
/* een browser laadt niet meteen opnieuw: zo blijft de pagina na location.reload() staan, en telt de test de vragen */
function houdReload(app) {
  const h = { gevraagd: 0 };
  app.location.reload = function () { h.gevraagd++; };
  return h;
}
/* het profiel dat de app bewaarde, met deze doos als aangekomen, zoals een sync het schreef voordat de app dichtging */
function bewaardeVerhuisd(app, id) {
  const d = JSON.parse(app.opslag.getItem('schaakheld1'));
  d.set.verhuisd = Object.assign({}, d.set.verhuisd);
  d.set.verhuisd[id] = true;
  app.opslag.setItem('schaakheld1', JSON.stringify(d));
}
/* de vensters die een start nog liet zien, weg zoals een kind ze wegtikt */
function vensterDicht(app) { for (let i = 0; i < 10 && app.open(); i++) app.ev('closeModal()'); }
/* Thuis de kaart, de stappen, en Ik ben klaar; de code is er als het scherm de QR en Kopieer laat zien */
async function verhuiscodeVan(oud) {
  oud.tik('verhuisKaart');
  await wacht();
  oud.tik('verhuisKlaar');
  await wacht();
  await wacht();
  return oud.get('VERHUIS && VERHUIS.code');
}
/* zegt de nieuwe app ja op de vraag, dan neemt ze de doos en start ze opnieuw */
async function zegJa(nieuw) {
  nieuw.tik('verhuisJa');
  await wacht();
  await wacht();
}
/* de nieuwe app, nog zonder profiel: Ik heb al een profiel, dan Plak, en ja op de vraag */
async function plakIn(nieuw, o) {
  nieuw.ev('askWelcome()');
  nieuw.tik('wLink');
  nieuw.tik('linkPlak');
  await wacht();
  await wacht();
  if (!(o && o.vraag === false)) await zegJa(nieuw);
}
/* wat de scanner van de nieuwe app doet met een QR die hij leest, en ja op de vraag */
async function scanIn(nieuw, tekst, o) {
  nieuw.ev('askWelcome()');
  nieuw.tik('wLink');
  nieuw.tik('linkScan');
  nieuw.ev('stopScan(); closeModal(); handleMoveQR(' + JSON.stringify(tekst.split('#SHMOVE1:')[1]) + ')');
  await wacht();
  if (!(o && o.vraag === false)) await zegJa(nieuw);
}
/* een apparaat met een account dat op de server staat */
async function metAccount(app) {
  await app.ev('ensureAccount(); syncNow()');
  await wacht();
  return app;
}
/* de QR die het scherm van de code laat zien, zoals een camera hem leest */
function volgQR(app) { app.ev('(function () { var oud = QR.qrSvg; QR.gezien = []; QR.qrSvg = function (t) { QR.gezien.push(t); return oud(t); }; })()'); }
function laatsteQR(app) { return app.get('QR.gezien[QR.gezien.length - 1]'); }
/* de knoppen en links in het open venster, op wat erop staat */
function vensterKnoppen(app) {
  return app.open() ? app.el('modalBox').querySelectorAll('button, a').map(function (b) { return app.doc.__tekst(b).trim(); }) : [];
}

/* een vreemde zet zelf een doos onder een code die hij kent, en geeft het kind de code; de status van zijn PUT. Elke
   vreemde komt van een eigen adres. */
async function vreemdeDoos(maker, code, doos) {
  __server.doosVenster = null;
  const bytes = await maker.ev('sealJSON(' + JSON.stringify(code) + ', "verhuis", ' + JSON.stringify(doos) + ')');
  return (await maker.ev('doosVerzoek(' + JSON.stringify(code) + ', "PUT", new Uint8Array(' + JSON.stringify(Array.from(bytes)) + '))')).status;
}
function vreemdProfiel(naam) {
  return { v: 2, epoch: 0, cnt: { xp: { vreemdapparaat01: 500 } }, set: { badges: {} }, lww: { name: { v: naam, t: 1 } }, max: { best: 0, goal: {} }, log: {},
    friends: {}, loc: {} };
}
var VREEMD_ACC = { id: 'VreemdAccount0001', secret: 'vreemd-geheim-0123456789abcdef', toegang: true };

async function orakelVerhuisFlow(toRGBA) {
  const J = JSON.stringify;
  await regel('[8.2] de nep-server kent de route van de doos zoals server/verhuis.go: de sleutel, een keer schrijven, een claim, een dag, de quota per adres, de grens van de tabel en 4 MiB, en weigert in dezelfde volgorde', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const id = 'Zm9vYmFyZGVlbG51bDAwMQ', sl = 'de-toegang-van-de-doos-is-lang-genoeg', fout = 'een-verkeerde-maar-lang-genoeg-sleutel';
    const vraag = async function (m, i, s, body) {
      const o = { method: m, headers: {} };
      if (s) o.headers.Authorization = 'Bearer ' + s;
      if (body) o.body = body;
      const r = await fetch('https://ergens.test/v1/verhuis/' + i, o);
      return { st: r.status, bytes: new Uint8Array(await r.arrayBuffer()) };
    };
    const MAX = MAX_VERHUIS;
    try {
      check('zetten zonder sleutel: 404', (await vraag('PUT', id, '', new Uint8Array([1]))).st === 404 && (await vraag('GET', id, sl)).st === 404);
      check('zetten: 204', (await vraag('PUT', id, sl, new Uint8Array([1, 2, 3]))).st === 204);
      const r = await vraag('GET', id, sl);
      check('lezen met de sleutel: dezelfde bytes', r.st === 200 && J(Array.from(r.bytes)) === '[1,2,3]');
      for (const [wat, i, s] of [['zonder sleutel', id, ''], ['met een verkeerde sleutel', id, fout], ['met een te korte sleutel', id, 'kort'],
        ['van een onbekend id', 'QmFyYmF6ZGVlbG51bDAwMg', sl]]) {
        check(wat + ': lezen en wissen geven 404', (await vraag('GET', i, s)).st === 404 && (await vraag('DELETE', i, s)).st === 404);
      }
      check('een tweede PUT: 409, met elke sleutel', (await vraag('PUT', id, sl, new Uint8Array([9]))).st === 409 && (await vraag('PUT', id, fout, new Uint8Array([9]))).st === 409);
      check('en de doos is dezelfde', J(Array.from((await vraag('GET', id, sl)).bytes)) === '[1,2,3]');
      const twee = await Promise.all([vraag('DELETE', id, sl), vraag('DELETE', id, sl)]);
      check('van twee wissers krijgt een 200', J(twee.map(function (x) { return x.st; }).sort()) === '[200,404]');
      check('daarna is hij weg', (await vraag('GET', id, sl)).st === 404);
      __server.doosVenster = null;
      check('testopzet: een nieuwe doos', (await vraag('PUT', id, sl, new Uint8Array([4]))).st === 204);
      __server.klok += 24 * VH_UUR - 1000;
      check('een seconde voor een dag: er nog', (await vraag('GET', id, sl)).st === 200);
      __server.klok += 1000;
      check('na een dag: weg', (await vraag('GET', id, sl)).st === 404 && (await vraag('DELETE', id, sl)).st === 404);
      __server.doosVenster = null;
      const ids = [];
      for (let i = 0; i < 11; i++) ids.push('ZG9vc251bW1lcjAwMDAw' + (i < 10 ? '0' : '') + i);
      const tien = [];
      for (const i of ids.slice(0, 10)) tien.push((await vraag('PUT', i, sl, new Uint8Array([5]))).st);
      check('tien dozen van een adres op een dag: 204 (' + tien.join(' ') + ')', tien.every(function (st) { return st === 204; }));
      check('een elfde doos op een dag: 429', (await vraag('PUT', ids[10], sl, new Uint8Array([5]))).st === 429 && (await vraag('GET', ids[10], sl)).st === 404);
      check('een adres over zijn quota: 429, ook voor een te grote of lege doos', (await vraag('PUT', ids[10], sl, new Uint8Array((4 << 20) + 1))).st === 429 &&
        (await vraag('PUT', ids[10], sl, new Uint8Array(0))).st === 429);
      __server.klok += 24 * VH_UUR;
      check('een dag later wel', (await vraag('PUT', ids[10], sl, new Uint8Array([5]))).st === 204);
      __server.doosVenster = null;
      check('een id met een doos: 409, ook voor een te grote of lege doos', (await vraag('PUT', ids[10], sl, new Uint8Array((4 << 20) + 1))).st === 409 &&
        (await vraag('PUT', ids[10], sl, new Uint8Array(0))).st === 409);
      __server.dozen = {};
      __server.doosVenster = null;
      MAX_VERHUIS = 2;
      await vraag('PUT', ids[0], sl, new Uint8Array([6]));
      await vraag('PUT', ids[1], sl, new Uint8Array([6]));
      check('een derde doos bij een grens van twee: 503', (await vraag('PUT', ids[2], sl, new Uint8Array([6]))).st === 503);
      check('een volle tabel: 503, ook voor een te grote of lege doos', (await vraag('PUT', ids[2], sl, new Uint8Array((4 << 20) + 1))).st === 503 &&
        (await vraag('PUT', ids[2], sl, new Uint8Array(0))).st === 503);
      MAX_VERHUIS = MAX;
      __server.dozen = {};
      __server.doosVenster = null;
      check('precies 4 MiB: 204', (await vraag('PUT', ids[0], sl, new Uint8Array(4 << 20))).st === 204);
      check('een byte meer: 413, en niets', (await vraag('PUT', ids[1], sl, new Uint8Array((4 << 20) + 1))).st === 413 && (await vraag('GET', ids[1], sl)).st === 404);
      check('leeg: 400', (await vraag('PUT', ids[1], sl, new Uint8Array(0))).st === 400);
    } finally { MAX_VERHUIS = MAX; __server.dozen = {}; __server.doosVenster = null; __server.klok = 0; }
  });

  await regel('[8.4] zodra de code er is, speelt de oude kopie niet meer: geen potje, geen blik bij vrienden en niets uit de rij, ook na een herstart; Terug geeft de app terug zoals hij was, en de doos is weg', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const oud = opOud('Mees');
    oud.ev('setFriend("vriendfien1", { k: "geheimvoorvriendschapmeesfien-0123456789", naam: "Fien", t: 1, weg: false, host: true, since: 1794500000000 })');
    await metAccount(oud);
    let potjeDicht = true;
    const log = luister(oud, function (url) { return potjeDicht && /\/v1\/potje/.test(url); });
    await oud.ev('pasToe("vriendfien1", { soort: "uitdaging", id: "potjeeen0001", wit: myRole(P.friends.vriendfien1), op: null })');
    await wacht();
    check('testopzet: de uitdaging wacht in de rij', oud.get('paarVan("vriendfien1").rij.length') === 1);
    volgQR(oud);
    const voor = eigenSleutels(oud), code = await verhuiscodeVan(oud);
    check('de code staat er, met de QR, Kopieer en Terug', !!code && oud.ziet('Je verhuiscode') &&
      J(vensterKnoppen(oud)) === J(['📋 Kopieer', 'Terug']));
    const qr = laatsteQR(oud), dec = qr && jsQR.apply(null, (function (im) { return [im.data, im.width, im.height]; })(toRGBA(QR.qrMatrix(qr), 4, 4)));
    check('de QR is het adres op schaakdraak.app met de code', qr === 'https://schaakdraak.app/#SHMOVE1:' + code && !!dec && dec.data === qr);
    check('Tegen Turbo ligt achter het scherm', tikbaar(oud, oud.el('spelTurbo')) === 'ligt achter het open venster');
    potjeDicht = false;
    log.length = 0;
    await wacht(60000);
    check('alleen het profiel, geen vrienden en geen rij: ' + log.join(', '), log.every(function (v) { return / \/v1\/profile\//.test(v); }));
    check('de uitdaging wacht nog', oud.get('paarVan("vriendfien1").rij.length') === 1);
    const weer = herlaad(oud);
    log.length = 0;
    await wacht(60000);
    check('na een herstart dezelfde code, en weer alleen dat scherm', weer.get('VERHUIS && VERHUIS.code') === code && weer.ziet('Je verhuiscode') &&
      J(vensterKnoppen(weer)) === J(['📋 Kopieer', 'Terug']));
    check('ook na de herstart alleen het profiel: ' + log.join(', '), log.every(function (v) { return / \/v1\/profile\//.test(v); }));
    check('testopzet: de doos staat op de server', !!(await doosOpServer(weer, code)));
    tikTekst(weer, 'Terug');
    await wacht();
    check('de doos is weg', !(await doosOpServer(weer, code)));
    check('Thuis, zonder venster, met de kaart', opThuis(weer) && !weer.open() && zichtbaar(weer, 'verhuisKaart'));
    await wacht(30000);
    check('de uitdaging ging nu wel', weer.get('paarVan("vriendfien1").rij.length') === 0);
    const na = eigenSleutels(weer);
    check('dezelfde sleutels als voor de code', J(Object.keys(na).sort()) === J(Object.keys(voor).sort()));
    check('met dezelfde waarden, behalve het profiel en het paar', Object.keys(voor).every(function (k) {
      return k === 'schaakheld1' || k === 'schaakheld-paar' || na[k] === voor[k]; }));
    check('het profiel is hetzelfde kind', weer.get('P.name') === 'Mees' && weer.get('ACC.id') === JSON.parse(voor['schaakheld-acc']).id);
  });

  await regel('[8.4] terwijl de app op de doos wacht, doet Terug op de stappen niets; een PUT die lukt, laat alleen het scherm met de code zien, welk scherm er dan ook open is', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const oud = await metAccount(opOud('Mees'));
    oud.tik('verhuisKaart');
    await wacht();
    oud.tik('verhuisKlaar');
    check('Terug staat uit terwijl de app wacht', oud.get('$("verhuisNiet").disabled') === true && !kanTikken(oud, 'Terug'));
    fire(oud.el('verhuisNiet'), 'click', { target: oud.el('verhuisNiet') });
    check('ook een klik erop houdt de stappen open', oud.ziet('SchaakHeld heet nu Schaakdraak!'));
    await wacht();
    await wacht();
    check('de code komt', !!oud.get('VERHUIS') && oud.ziet('Je verhuiscode') && J(vensterKnoppen(oud)) === J(['📋 Kopieer', 'Terug']));
    tikTekst(oud, 'Terug');
    await wacht();
    for (const [wat, ander] of [
      /* zoals in een browser vindt getElementById de knop van de stappen niet meer als een ander scherm het venster vult */
      ['de instellingen', function () { oud.tik('setBtn'); delete oud.els.verhuisKlaar; }],
      ['de stappen opnieuw, met nog eens Ik ben klaar', function () { oud.tik('verhuisKaart'); oud.tik('verhuisKlaar'); }]]) {
      oud.tik('verhuisKaart');
      await wacht();
      oud.tik('verhuisKlaar');
      /* een ander scherm neemt het venster terwijl de app wacht */
      oud.ev('closeModal()');
      ander();
      await wacht();
      await wacht();
      check(wat + ': alleen het scherm met de code (' + oud.scherm().replace(/\s+/g, ' ').slice(0, 60) + ')', !!oud.get('VERHUIS') && oud.ziet('Je verhuiscode') &&
        J(vensterKnoppen(oud)) === J(['📋 Kopieer', 'Terug']) && !oud.get('modalQueue.length'));
      oud.ev('closeModal()');
      await wacht();
      check(wat + ': ook na sluiten, met Tegen Turbo erachter', oud.ziet('Je verhuiscode') && tikbaar(oud, oud.el('spelTurbo')) === 'ligt achter het open venster');
      tikTekst(oud, 'Terug');
      await wacht();
      check(wat + ': testopzet: Terug', !oud.get('VERHUIS') && !oud.open());
    }
  });

  await regel('[8.4] Kopieer zet het adres met de code op het klembord; lukt kopiëren niet, dan staat het adres er om met de hand te kopiëren', async function (check) {
    const oud = await metAccount(opOud('Mees'));
    const code = await verhuiscodeVan(oud);
    oud.tik('verhuisKopieer');
    await wacht();
    check('op het klembord', navigator.clipboard.tekst === 'https://schaakdraak.app/#SHMOVE1:' + code);
    check('en de zin zegt het', /Gekopieerd!/.test(tekstVan(oud, 'verhuisZin')));
    navigator.clipboard.writeText = function () { return Promise.reject(new Error('NotAllowedError')); };
    oud.tik('verhuisKopieer');
    await wacht();
    check('het adres staat in een veld', !!oud.el('verhuisAdres') && oud.el('verhuisAdres').value === 'https://schaakdraak.app/#SHMOVE1:' + code);
  });

  await regel('[8.13] op Thuis staat de kaart "SchaakHeld heet nu Schaakdraak" alleen op de twee oudere adressen', async function (check) {
    const gevallen = [['het oudste adres', opOud, true], ['schaakheld.app', opTussen, true], ['schaakdraak.app', opNieuw, false],
      ['de iOS-app', function (n) { return maakApparaat(n, { locatie: maakLocatie('schaakheld://app', '/') }); }, false],
      ['een ander adres', function (n) { return maakApparaat(n); }, false]];
    for (const [wie, maak, kaart] of gevallen) {
      const a = maak('Mees');
      check(wie + ': de kaart ' + (kaart ? 'staat er' : 'staat er niet'), zichtbaar(a, 'verhuisKaart') === kaart);
    }
  });

  await regel('[8.14] de schermen van de verhuizing zeggen dat de app een nieuwe naam en een nieuw adres heeft, op allebei de oudere adressen', async function (check) {
    for (const [wie, maak] of [['het oudste adres', opOud], ['schaakheld.app', opTussen]]) {
      const a = await metAccount(maak('Mees'));
      volgQR(a);
      check(wie + ': de kaart: ' + tekstVan(a, 'verhuisKaart'), /SchaakHeld heet nu Schaakdraak/.test(tekstVan(a, 'verhuisKaart')) && /nieuw adres/.test(tekstVan(a, 'verhuisKaart')));
      a.tik('verhuisKaart');
      await wacht();
      check(wie + ': de stappen noemen de naam, het adres, en wat meegaat', /Schaakdraak/.test(a.scherm()) && /nieuwe naam/.test(a.scherm()) && /nieuw adres: schaakdraak\.app/.test(a.scherm()) &&
        /Alles gaat mee/.test(a.scherm()) && a.modal().indexOf('href="https://schaakdraak.app/"') > 0);
      a.tik('verhuisKlaar');
      await wacht();
      await wacht();
      check(wie + ': de code wijst naar Schaakdraak op schaakdraak.app', /Open Schaakdraak op schaakdraak\.app/.test(a.scherm()) &&
        laatsteQR(a) === 'https://schaakdraak.app/#SHMOVE1:' + a.get('VERHUIS.code'));
      check(wie + ': en niet meer naar schaakheld.app', !/schaakheld\.app/.test(a.scherm()));
    }
  });

  await regel('[8.15] een lege kopie noemt de plek waar haar spullen heen gingen: een adres, of de app Schaakdraak; zonder plek die ze kent, noemt ze schaakheld.app en dan schaakdraak.app, en zegt ze niet dat alles op een ervan is; nooit een onbekend adres en nooit zichzelf; haar knoppen houden het fragment, en haar start schrijft en vraagt niets', async function (check) {
    const HELD = 'https://schaakheld.app/', DRAAK = 'https://schaakdraak.app/', IOS = 'schaakheld://app/';
    const gevallen = [
      ['het oudste adres, leeg sinds de vorige versie', VH_OUD, '/schaakheld/', '{"v":1}', [HELD, DRAAK], false],
      ['het oudste adres, naar schaakheld.app', VH_OUD, '/schaakheld/', J({ v: 1, naar: HELD }), [HELD], true],
      ['het oudste adres, naar schaakdraak.app', VH_OUD, '/schaakheld/', J({ v: 1, naar: DRAAK }), [DRAAK], true],
      ['het oudste adres, naar de iOS-app', VH_OUD, '/schaakheld/', J({ v: 1, naar: IOS }), [], true],
      ['het oudste adres, met iets dat geen JSON is', VH_OUD, '/schaakheld/', 'kapot', [HELD, DRAAK], false],
      ['het oudste adres, met een vreemd adres', VH_OUD, '/schaakheld/', J({ v: 1, naar: 'https://kwaad.test/' }), [HELD, DRAAK], false],
      ['het oudste adres, met een script als adres', VH_OUD, '/schaakheld/', J({ v: 1, naar: 'javascript:alert(1)' }), [HELD, DRAAK], false],
      ['schaakheld.app, naar schaakdraak.app', VH_TUSSEN, '/', J({ v: 1, naar: DRAAK }), [DRAAK], true],
      ['schaakheld.app, naar de iOS-app', VH_TUSSEN, '/', J({ v: 1, naar: IOS }), [], true],
      ['schaakheld.app, zonder adres', VH_TUSSEN, '/', '{"v":1}', [DRAAK], false],
      ['schaakheld.app, met haar eigen adres', VH_TUSSEN, '/', J({ v: 1, naar: HELD }), [DRAAK], false]];
    for (const [wat, origin, pad, bewaard, naar, alles] of gevallen) {
      for (const hash of ['', '#SHPLAY2:kamerkamer01.stoelstoel01.' + 'a1'.repeat(16), '#SHLINK2:' + 'b2'.repeat(16), '#SHMOVE1:' + 'c3'.repeat(16)]) {
        const opslag = maakOpslag(), loc = maakLocatie(origin, pad), netwerk = { uit: false }, log = [];
        opslag.setItem('schaakheld-verhuisd', bewaard);
        loc.hash = hash;
        netwerk.haak = function (url, o, f) { log.push(url); return f(url, o); };
        const a = maakApparaat(null, { opslag: opslag, locatie: loc, netwerk: netwerk, herstart: true });
        await wacht(30000);
        const h = hash.slice(0, 9), kort = function (x) { return x.slice(8, -1); };
        check(wat + ' ' + h + ': de wegwijzer ' + J(wegVan(a)), zelfdeWijzer(a, naar.map(function (x) { return x + hash; }), alles, alles && !naar.length));
        check(wat + ' ' + h + ': op elke knop staat zijn adres', J(vensterKnoppen(a)) === J(naar.map(function (x) { return 'Open ' + kort(x); })));
        if (!alles) check(wat + ' ' + h + ': de zin noemt elk adres, in die volgorde: ' + a.scherm(), a.ziet('SchaakHeld heet nu Schaakdraak') &&
          a.ziet(naar.length > 1 ? 'Kijk eerst op schaakheld.app. Staat het daar niet? Kijk dan op schaakdraak.app.' : 'Kijk op schaakdraak.app.') && !a.ziet('Verhuisd naar'));
        check(wat + ' ' + h + ': niets geschreven en niets gevraagd', J(eigenSleutels(a)) === J({ 'schaakheld-verhuisd': bewaard }) && log.length === 0 && a.leven.sockets.length === 0);
      }
    }
  });
}

async function orakelVerhuisTwee() {
  const J = JSON.stringify;
  let gemeten = null;
  /* stellingen voor Herkansing: na een paar halve zetten, wit aan zet */
  const herkansing = function (app) {
    return app.get('(function () { var S = newGame(); ["e2e4", "e7e5"].forEach(function (k) { makeMove(S, legalMoves(S).find(function (m) { return moveKey(m) === k; })); });' +
      ' return [{ fen: positionKey(S), zet: "d1h5", best: "g1f3", punten: 3, fase: 1, dag: "2026-12-31" }]; })()');
  };
  /* een potje tegen Turbo op een stap, met vier halve zetten */
  const potjeOp = function (app, stap) {
    return { level: app.get('merkVan(' + stap + ')'), stap: stap, moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6'], tips: 0, drawAsked: null,
      started: Date.now() - 2 * VH_UUR, patXP: 0, herhaalGezegd: null, hoe: [null, 'boek'], updated: Date.now() - VH_UUR };
  };
  /* Mees op het oude adres en Fien worden vrienden; de snelle blik naar uitnodigingen staat uit, zoals in orakel-paar */
  const meesEnFien = async function () {
    zetDatum('2026-12-31T10:00:00');
    const mees = opOud('Mees'), fien = maakApparaat('Fien');
    await wordenVrienden(mees, fien);
    for (const x of [mees, fien]) x.ev('clearTimeout(snelKijkKlok); snelKijken = function () {}');
    const w = { mees: mees, fien: fien, fm: mees.get('Object.keys(P.friends)[0]'), ff: fien.get('Object.keys(P.friends)[0]') };
    w.rm = rolVan(mees, w.fm);
    w.rf = rolVan(fien, w.ff);
    return w;
  };

  await regel('[8.4] een bevroren kopie met een vriend, een weggehaalde vriend, een uitnodiging en een rij stuurt een minuut lang alleen haar blik in het profiel, ook na een herstart', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const mees = opOud('Mees'), fien = maakApparaat('Fien'), lotte = maakApparaat('Lotte');
    await wordenVrienden(mees, fien);
    const ff = mees.get('Object.keys(P.friends)[0]');
    await wordenVrienden(mees, lotte);
    const fl = mees.get('Object.keys(P.friends).find(function (id) { return id !== ' + J(ff) + '; })'), fm = fien.get('Object.keys(P.friends)[0]');
    for (const x of [mees, fien, lotte]) { x.ev('if (MP) mpVerlaat()'); vensterDicht(x); }
    await metAccount(mees);
    let dicht = true;
    const log = luister(mees, function (url) { return dicht && /\/v1\/potje/.test(url); });
    for (const [fid, id] of [[ff, 'potjeeen0001'], [fl, 'potjetwee002']]) {
      await mees.ev('pasToe(' + J(fid) + ', { soort: "uitdaging", id: ' + J(id) + ', wit: myRole(P.friends[' + J(fid) + ']), op: null })');
    }
    /* Lotte gaat weg terwijl haar uitdaging nog wacht: dan wacht ook het intrekken */
    mees.ev('laatstePaarHandeling(' + J(fl) + '); setFriend(' + J(fl) + ', Object.assign({}, P.friends[' + J(fl) + '], { weg: true }))');
    await wacht();
    const rij = function (app, fid) { const p = JSON.parse(app.opslag.getItem('schaakheld-paar') || '{}')[fid]; return p && Array.isArray(p.rij) ? p.rij.length : 0; };
    const rijen = [rij(mees, ff), rij(mees, fl)];
    check('testopzet: de uitdaging voor Fien en de laatste handeling voor Lotte wachten in de rij (' + rijen + ')', rijen[0] === 1 && rijen[1] > 0 &&
      mees.get('teBezorgen(' + J(fl) + ')'));
    vensterDicht(mees);
    const code = await verhuiscodeVan(mees);
    check('testopzet: de code staat er', !!code && mees.ziet('Je verhuiscode'));
    await fien.ev('inviteFriend(' + J(fm) + ')');
    await wacht();
    check('testopzet: Fien nodigt Mees uit', !!fien.get('INV'));
    dicht = false;
    log.length = 0;
    await wacht(60000);
    check('alleen het profiel: ' + log.join(', '), log.length > 0 && log.every(function (v) { return / \/v1\/profile\//.test(v); }));
    check('de rij wacht nog, en de uitnodiging kwam niet binnen', J([rij(mees, ff), rij(mees, fl)]) === J(rijen) && J(vensterKnoppen(mees)) === J(['📋 Kopieer', 'Terug']));
    const weer = herlaad(mees);
    log.length = 0;
    await wacht(60000);
    check('na een herstart weer alleen het profiel: ' + log.join(', '), log.length > 0 && log.every(function (v) { return / \/v1\/profile\//.test(v); }));
    check('en geen lijn naar een kamer', weer.leven.sockets.length === 0);
    check('na een herstart wacht de rij nog, en kwam de uitnodiging niet binnen', J([rij(weer, ff), rij(weer, fl)]) === J(rijen) && J(vensterKnoppen(weer)) === J(['📋 Kopieer', 'Terug']));
  });

  await regel('[8.4] een code terwijl een potje in de kamer loopt, stopt de kamer en bewaart het potje, ook over een herstart; Terug speelt het verder', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const mees = opOud('Mees'), fien = maakApparaat('Fien');
    await samenSpelen(mees, fien);
    for (const key of ['e2e4', 'e7e5', 'g1f3']) await speel(mees, fien, key);
    const potje = mees.get('MP.gameId'), stand = mees.fen();
    mees.ev('goHome()');
    await wacht();
    check('testopzet: Mees is thuis en de kamer loopt nog', opThuis(mees) && mees.get('!!MP && MP.gameId') === potje && mees.leven.sockets.some(function (s) { return s.readyState === 1; }));
    await metAccount(mees);
    const code = await verhuiscodeVan(mees);
    check('de code staat er', !!code && mees.ziet('Je verhuiscode'));
    check('de kamer is dicht', !mees.get('MP') && mees.leven.sockets.every(function (s) { return s.readyState === 3; }));
    check('het potje is bewaard', mees.get('(function () { var b = leesSamen(); return b ? b.r.gameId : null; })()') === potje);
    const weer = herlaad(mees);
    await wacht(30000);
    check('na een herstart blijft de kamer dicht en het potje bewaard', !weer.get('MP') && weer.leven.sockets.length === 0 && weer.ziet('Je verhuiscode') &&
      weer.get('(function () { var b = leesSamen(); return b ? b.r.gameId : null; })()') === potje);
    tikTekst(weer, 'Terug');
    await wacht();
    await wacht();
    check('na Terug loopt het potje weer, met dezelfde stand', weer.get('!!MP && MP.gameId') === potje && weer.get('MP.S ? toFEN(MP.S) : null') === stand &&
      weer.leven.sockets.some(function (s) { return s.readyState === 1; }));
  });

  await regel('[8.4] een code midden in een potje met een vriend in de kamer, terwijl een zet nog opnieuw moet: de kamer stopt, en een minuut lang gaat alleen de blik in het profiel; na Terug komt de zet bij de vriend', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const mees = opOud('Mees'), fien = maakApparaat('Fien');
    const fid = await vriendenpotje(mees, fien);
    await potjeTot(mees, fien, 4, mees);
    check('testopzet: een vriendenpotje in de kamer, op de staat', !!vriendenpotjeMet(mees, fid) && mees.get('opStaat()'));
    await metAccount(mees);
    /* de server van de staten neemt de zet van Mees even niet aan: de app probeert hem steeds opnieuw */
    let dicht = true;
    const log = luister(mees, function (url) { return dicht && /\/v1\/potje$/.test(url); });
    await zetUit(RUSTIG, mees);
    const n = mees.get('session.S.hist.length');
    check('testopzet: de zet wacht in de rij', bewaard(mees, fid).rij.length > 0);
    mees.ev('goHome()');
    await wacht(500);
    check('testopzet: thuis, en de kamer loopt nog', opThuis(mees) && !!mees.get('MP') && mees.leven.sockets.some(function (s) { return s.readyState === 1; }));
    mees.tik('verhuisKaart');
    await wacht(500);
    mees.tik('verhuisKlaar');
    await wacht(500);
    check('testopzet: de code staat er', !!mees.get('VERHUIS') && mees.ziet('Je verhuiscode'));
    log.length = 0;
    await wacht(60000);
    check('de kamer is dicht', !mees.get('MP') && mees.leven.sockets.every(function (s) { return s.readyState === 3; }));
    check('alleen het profiel: ' + log.join(', '), log.every(function (v) { return / \/v1\/profile\//.test(v); }));
    check('de zet wacht nog', bewaard(mees, fid).rij.length > 0);
    dicht = false;
    tikTekst(mees, 'Terug');
    await wacht();
    await tijd(60000);
    const s = await serverStaat(mees, fid);
    check('na Terug staat de zet in de staat', !!s && !!s.spel && s.spel.zetten.length === n && bewaard(mees, fid).rij.length === 0);
  });

  await regel('[8.1] een vol apparaat verhuist: de nieuwe app op schaakdraak.app heeft elke sleutel van de oude behalve het serveradres, en dezelfde id; de zet in de rij komt bij de vriend, het potje gaat door en het einde telt één keer', async function (check) {
    const w = await meesEnFien(), mees = w.mees;
    await potjeMeesWit(w, 'potjeeen0001');
    await zetten(w, 'potjeeen0001', MAT_WIT, 0, 4);
    await leesP(mees, w.fm);
    /* de vijfde halve zet wacht in de rij: de server van de staten antwoordt Mees niet */
    luister(mees, function (url) { return /\/v1\/potje/.test(url); });
    await doe(mees, w.fm, { soort: 'zet', id: 'potjeeen0001', ply: 4, zet: MAT_WIT[4] });
    check('testopzet: de zet wacht in de rij', bewaard(mees, w.fm).rij.length === 1);
    const games = {};
    for (const st of [1, 5, 11]) games[mees.get('sterkteSleutel(' + st + ')')] = potjeOp(mees, st);
    mees.opslag.setItem('schaakheld-potje', J({ v: 2, games: games }));
    mees.opslag.setItem('schaakheld-klaar', J({ v: 1, potjes: [{ started: Date.now() - 3 * VH_UUR, stap: 11, moves: MAT_WIT, uitslag: 'gewonnen', reden: 'mat',
      eind: Date.now() - 2 * VH_UUR, hoe: [null, null, null] }] }));
    mees.opslag.setItem('schaakheld-herkansing', J({ v: 1, stellingen: herkansing(mees) }));
    mees.opslag.setItem('schaakheld-rondjes', J({ scan: { round: 2, earned: 4 } }));
    mees.opslag.setItem('schaakheld-server', 'https://ergens.anders.test');
    const voorTel = [eigenTeller(mees, 'c.gamesPlayed'), eigenTeller(mees, 'c.winsOnline')];
    const code = await verhuiscodeVan(mees);
    mees.tik('verhuisKopieer');
    await wacht();
    const voor = eigenSleutels(mees), dev = mees.get('DEV'), acc = mees.get('ACC.id');
    check('testopzet: de code staat er en is gekopieerd', !!code && navigator.clipboard.tekst.indexOf(code) > 0);
    /* één iPad: de oude app ligt stil terwijl het kind in de nieuwe zit */
    stopApparaat(mees);
    const nieuw = opNieuw(null);
    nieuw.opslag.setItem('schaakheld-server', 'https://schaak.bottledbits.com');
    let bijStart = null;
    const herlaadEcht = nieuw.location.reload;
    nieuw.location.reload = function () { bijStart = eigenSleutels(nieuw); herlaadEcht(); };
    await plakIn(nieuw);
    check('de nieuwe app laadde opnieuw na het uitpakken', !!bijStart);
    const mee = Object.keys(voor).filter(function (k) { return k !== 'schaakheld-server' && k !== 'schaakheld-verhuis'; });
    check('elke sleutel van de oude kopie, met dezelfde waarde: ' + mee.filter(function (k) { return !bijStart || bijStart[k] !== voor[k]; }).join(', '),
      !!bijStart && mee.every(function (k) { return bijStart[k] === voor[k]; }));
    check('het eigen serveradres blijft, en de code van de oude kopie komt niet mee', !!bijStart && bijStart['schaakheld-server'] === 'https://schaak.bottledbits.com' &&
      !('schaakheld-verhuis' in bijStart));
    check('dezelfde id en hetzelfde account', nieuw.get('DEV') === dev && nieuw.get('ACC && ACC.id') === acc);
    check('het klembord is leeg', navigator.clipboard.tekst === '');
    check('de potjes, de afgelopen potjes, Herkansing en het rondje zijn er', nieuw.get('Object.keys(leesPotjes()).length') === 3 &&
      nieuw.get('leesKlaar().length') === 1 && nieuw.get('leesHerkansing().length') === 1 && nieuw.get('leesRondjes().scan.round') === 2);
    await tijd(30000);
    const s = await serverStaat(nieuw, w.fm);
    check('de zet uit de rij is bij de vriend', !!s && s.spel.zetten.length === 5 && bewaard(nieuw, w.fm).rij.length === 0);
    await leesP(w.fien, w.ff);
    await doe(w.fien, w.ff, { soort: 'zet', id: 'potjeeen0001', ply: 5, zet: MAT_WIT[5] });
    await leesP(nieuw, w.fm);
    await doe(nieuw, w.fm, { soort: 'zet', id: 'potjeeen0001', ply: 6, zet: MAT_WIT[6] });
    await tijd(30000);
    await leesP(nieuw, w.fm);
    const einde = await serverStaat(nieuw, w.fm);
    check('het potje ging door tot mat', !!einde && einde.spel.fase === 'klaar' && einde.spel.uitslag.soort === 'mat');
    check('het einde telt één keer', eigenTeller(nieuw, 'c.gamesPlayed') === voorTel[0] + 1 && eigenTeller(nieuw, 'c.winsOnline') === voorTel[1] + 1);
    const oud = herlaad(mees);
    await tijd(30000);
    await leesP(nieuw, w.fm);
    check('ook na de start van de oude kopie één keer', eigenTeller(nieuw, 'c.gamesPlayed') === voorTel[0] + 1 && !oud.get('ACC'));
  });

  await regel('[8.3] de doos in de app: één PUT van een doos onder een id en sleutel van zichzelf; een veranderde of afgeknipte doos geeft de vriendelijke zin en verandert niets; na de import staat er geen doos meer, en verhuisd noemt hem', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const oud = await metAccount(opOud('Mees'));
    const log = luister(oud), acc = oud.get('ACC.id'), toegang = await oud.ev('toegangVan(ACC)');
    const code = await verhuiscodeVan(oud), doos = await doosOpServer(oud, code);
    const naarDoos = log.filter(function (v) { return v.indexOf('/v1/verhuis/') >= 0; });
    check('één PUT naar de route van de doos: ' + naarDoos.join(', '), J(naarDoos) === J(['PUT /v1/verhuis/' + (doos && doos.id)]));
    check('het id en de sleutel van de doos zijn niet die van het account', !!doos && doos.id !== acc && doos.sleutel !== toegang && doos.b.secret === doos.sleutel);
    const nieuw = opNieuw(null), leeg = J(eigenSleutels(nieuw)), origineel = doos.b.blob;
    const kapot = [
      ['een veranderde doos', function () { const b = new Uint8Array(origineel); b[100] ^= 1; doos.b.blob = b; }],
      ['een afgeknipte doos', function () { doos.b.blob = origineel.slice(0, origineel.length - 20); }],
      ['een doos zonder zijn begin', function () { doos.b.blob = origineel.slice(12); }]];
    for (const [wat, maak] of kapot) {
      maak();
      nieuw.ev('closeModal()');
      nieuw.ev('handleMoveQR(' + J(code) + ')');
      await wacht();
      check(wat + ': de vriendelijke zin, zonder vraag', nieuw.ziet('Deze code werkt niet meer. Maak een nieuwe in je oude SchaakHeld.') && !nieuw.ziet('Ben jij dat?'));
      check(wat + ': er verandert niets', J(eigenSleutels(nieuw)) === leeg && !nieuw.get('ACC'));
      check(wat + ': de doos staat er nog', !!__server.dozen[doos.id]);
      doos.b.blob = origineel;
    }
    nieuw.ev('closeModal()');
    navigator.clipboard.lezen = false;
    navigator.clipboard.tekst = 'https://schaakdraak.app/#SHMOVE1:' + code;
    nieuw.ev('askWelcome()');
    nieuw.tik('wLink');
    nieuw.tik('linkPlak');
    await wacht();
    check('zonder te lezen klembord: het plakveld', nieuw.ziet('Plak je verhuiscode') && zichtbaar(nieuw, 'plakInp'));
    vulIn(nieuw, nieuw.el('plakInp'), 'https://schaakdraak.app/#SHMOVE1:' + code);
    nieuw.tik('plakGo');
    await wacht();
    await zegJa(nieuw);
    await tijd(30000);
    check('de nieuwe app is het apparaat van Mees', nieuw.get('ACC && ACC.id') === acc);
    check('na de import staat er geen doos meer', !(doos.id in __server.dozen));
    check('de doos staat in verhuisd, hier en op de server', nieuw.get('!!(DOC.set.verhuisd && DOC.set.verhuisd[' + J(doos.id) + '])') &&
      J(await verhuisdOpServer(nieuw)) === J([doos.id]));
    check('het merk van de aankomst is weg', !nieuw.opslag.getItem('schaakheld-aankomst'));
  });

  await regel('[8.3] een PUT die de server weigert, laat de oude kopie zoals ze was, met een eigen zin voor een drukke server (429, ook de quota, en 503) en een te grote doos', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const MAX = MAX_VERHUIS, BLOB = MAX_VERHUIS_BLOB;
    const gevallen = [
      ['de quota van het adres (429)', function () { __server.doosVenster = { begin: __busNu(), n: 10 }; }, 'De server is nu druk. Probeer het later nog eens!'],
      ['een volle server (503)', function () { MAX_VERHUIS = 0; }, 'De server is nu druk. Probeer het later nog eens!'],
      ['een te grote doos (413)', function () { MAX_VERHUIS_BLOB = 100; }, 'Er staat zo veel op dit apparaat dat het niet in één verhuisdoos past. Speel hier gewoon verder!']];
    try {
      for (const [wat, zet, zin] of gevallen) {
        const oud = await metAccount(opOud('Mees'));
        const voor = eigenSleutels(oud), dozen = Object.keys(__server.dozen).length;
        zet();
        oud.tik('verhuisKaart');
        await wacht();
        oud.tik('verhuisKlaar');
        await wacht();
        await wacht();
        MAX_VERHUIS = MAX;
        MAX_VERHUIS_BLOB = BLOB;
        __server.doosVenster = null;
        check(wat + ': de zin (' + tekstVan(oud, 'verhuisFout') + ')', tekstVan(oud, 'verhuisFout') === zin && tekstVan(oud, 'verhuisKlaar') === 'Probeer het nog eens');
        check(wat + ': geen code, geen doos, en de opslag zoals ze was', !oud.get('VERHUIS') && Object.keys(__server.dozen).length === dozen &&
          zelfdeOpslag(voor, eigenSleutels(oud)));
        oud.tik('verhuisNiet');
        await wacht();
        check(wat + ': Tegen Turbo is weer te tikken', opThuis(oud) && tikbaar(oud, oud.el('spelTurbo')) === '');
      }
    } finally { MAX_VERHUIS = MAX; MAX_VERHUIS_BLOB = BLOB; __server.doosVenster = null; }
  });

  await regel('[8.3] een doos van een vreemde gaat alleen open als ze is wat de app inpakt: het profiel als JSON, een account, en geen serveradres of sleutel van de verhuizing; anders de vriendelijke zin, zonder vraag, en er verandert niets', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const maker = opOud(null), profiel = vreemdProfiel('Vreemde');
    const gevallen = [
      ['het serveradres als JSON', { j: { schaakheld1: profiel, 'schaakheld-acc': VREEMD_ACC, 'schaakheld-server': 'https://kwaad.test' }, s: {} }],
      ['het serveradres als tekst', { j: { schaakheld1: profiel, 'schaakheld-acc': VREEMD_ACC }, s: { 'schaakheld-server': 'https://kwaad.test' } }],
      ['een code van de oude kopie', { j: { schaakheld1: profiel, 'schaakheld-acc': VREEMD_ACC },
        s: { 'schaakheld-verhuis': J({ v: 1, code: 'ffffffffffffffffffffffffffffffff', sinds: 1 }) } }],
      ['de wegwijzer', { j: { schaakheld1: profiel, 'schaakheld-acc': VREEMD_ACC, 'schaakheld-verhuisd': { v: 1 } }, s: {} }],
      ['een aankomst', { j: { schaakheld1: profiel, 'schaakheld-acc': VREEMD_ACC, 'schaakheld-aankomst': { v: 1, id: 'QmFyYmF6ZGVlbG51bDAwMg' } }, s: {} }],
      ['de verdwenen dozen', { j: { schaakheld1: profiel, 'schaakheld-acc': VREEMD_ACC, 'schaakheld-verdwenen': { v: 1, ids: ['QmFyYmF6ZGVlbG51bDAwMg'] } }, s: {} }],
      ['een sleutel van een ander', { j: { schaakheld1: profiel, 'schaakheld-acc': VREEMD_ACC, andere: 1 }, s: {} }],
      ['het profiel als tekst', { j: { 'schaakheld-acc': VREEMD_ACC }, s: { schaakheld1: J(profiel) } }],
      ['geen profiel', { j: { 'schaakheld-acc': VREEMD_ACC }, s: {} }],
      ['een profiel dat geen object is', { j: { schaakheld1: 'Vreemde', 'schaakheld-acc': VREEMD_ACC }, s: {} }],
      ['geen account', { j: { schaakheld1: profiel }, s: {} }]];
    let i = 0;
    for (const [wat, d] of gevallen) {
      const code = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' + (i < 10 ? '0' : '') + i++;
      d.v = 1;
      check(wat + ': testopzet: de doos staat er', (await vreemdeDoos(maker, code, d)) === 204);
      const nieuw = opNieuw(null), leeg = J(eigenSleutels(nieuw));
      nieuw.ev('handleMoveQR(' + J(code) + ')');
      await wacht();
      check(wat + ': de vriendelijke zin, zonder vraag (' + nieuw.scherm().replace(/\s+/g, ' ').slice(0, 80) + ')',
        !nieuw.ziet('Ben jij dat?') && nieuw.ziet('Deze code werkt niet meer. Maak een nieuwe in je oude SchaakHeld.'));
      check(wat + ': er verandert niets', J(eigenSleutels(nieuw)) === leeg && !nieuw.get('ACC') && !!(await doosOpServer(maker, code)));
    }
    const code = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
    await vreemdeDoos(maker, code, { v: 1, j: { schaakheld1: profiel, 'schaakheld-acc': VREEMD_ACC }, s: {} });
    const nieuw = opNieuw(null);
    nieuw.ev('handleMoveQR(' + J(code) + ')');
    await wacht();
    check('een doos zoals de app hem inpakt: de vraag noemt de naam erin', nieuw.ziet('Ben jij dat?') && /de app van Vreemde/.test(nieuw.scherm()));
  });

  await regel('[8.5] Terug en de import willen allebei de doos: wint de import, dan wist de oude kopie zich', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const oud = await metAccount(opOud('Mees')), acc = oud.get('ACC.id');
    volgQR(oud);
    const code = await verhuiscodeVan(oud), qr = laatsteQR(oud), id = await doosId(oud, code);
    const vast = houdClaim(oud, id);
    tikTekst(oud, 'Terug');
    await wacht();
    check('testopzet: Terug wacht op de server', vast.gezien && !!vast.laat);
    const nieuw = opNieuw(null);
    await scanIn(nieuw, qr);
    await tijd(30000);
    check('de import won', nieuw.get('ACC && ACC.id') === acc);
    vast.laat();
    await wacht();
    await wacht();
    check('de oude kopie wiste zich', J(Object.keys(eigenSleutels(oud))) === J(['schaakheld-verhuisd']) && oud.ziet('Verhuisd naar schaakdraak.app'));
  });

  await regel('[8.5] Terug en de import willen allebei de doos: wint Terug, dan zegt de import de vriendelijke zin en blijft de nieuwe app leeg', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const oud = await metAccount(opOud('Mees'));
    volgQR(oud);
    const code = await verhuiscodeVan(oud), qr = laatsteQR(oud), id = await doosId(oud, code);
    const nieuw = opNieuw(null), leeg = J(eigenSleutels(nieuw));
    const vast = houdClaim(nieuw, id);
    await scanIn(nieuw, qr);
    check('testopzet: de import las alles, de vraag kreeg ja, en de claim wacht op de server', vast.gezien && !!vast.laat);
    tikTekst(oud, 'Terug');
    await wacht();
    check('Terug won: thuis, en de doos is weg', opThuis(oud) && !oud.open() && !oud.get('VERHUIS') && !(await doosOpServer(oud, code)));
    vast.laat();
    await wacht();
    check('de import zegt de vriendelijke zin', nieuw.ziet('Deze code werkt niet meer. Maak een nieuwe in je oude SchaakHeld.'));
    check('en de nieuwe app blijft leeg', J(eigenSleutels(nieuw)) === leeg && !nieuw.get('ACC'));
  });

  await regel('[8.6] voor de claim noemt de import de naam in de doos, zonder cijfers, en vraagt of dat het kind is; Nee verandert niets, hier niet en op de oude kopie niet', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const oud = await metAccount(opOud('Mees2015'));
    volgQR(oud);
    const code = await verhuiscodeVan(oud), qr = laatsteQR(oud), voorOud = eigenSleutels(oud);
    const nieuw = opNieuw(null), leeg = J(eigenSleutels(nieuw));
    const log = luister(nieuw);
    await scanIn(nieuw, qr, { vraag: false });
    check('de vraag noemt Mees zonder cijfers: ' + nieuw.scherm(), nieuw.ziet('Verhuizing gevonden!') && /de app van Mees\s*, met alles/.test(nieuw.scherm()) &&
      !/2015/.test(nieuw.scherm()) && /Ben jij dat\?/.test(nieuw.scherm()));
    check('met Ja en Nee', J(vensterKnoppen(nieuw)) === J(['Ja, verhuis! 📦', 'Nee']));
    check('tot nu toe alleen gelezen: ' + log.join(', '), log.every(function (v) { return v.indexOf('DELETE') < 0; }) && log.some(function (v) { return v.indexOf('GET /v1/verhuis/') === 0; }));
    nieuw.tik('verhuisNee');
    await wacht();
    check('Nee: de welkomstvraag, en de nieuwe app is leeg', nieuw.ziet('Spelen we voor het eerst op dit apparaat?') && J(eigenSleutels(nieuw)) === leeg && !nieuw.get('ACC'));
    check('Nee: de doos staat er nog', !!(await doosOpServer(oud, code)));
    await tijd(40000);
    check('Nee: de oude kopie laat haar code nog zien, met dezelfde opslag', oud.ziet('Je verhuiscode') && oud.get('VERHUIS.code') === code &&
      zelfdeOpslag(voorOud, eigenSleutels(oud)));
  });

  await regel('[8.6] een verhuiscode uit het adres in een Safari-tab op iOS vraagt eerst of het kind hier wil verhuizen: Oké verandert niets, Hier verhuizen gaat verder zoals altijd; Plak en 📷 vragen het niet', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const standalone = navigator.standalone, SAFARI = 'Staat Schaakdraak op je beginscherm? Open hem daar, tik op Ik heb al een profiel en scan de code met 📷.';
    try {
      navigator.standalone = false;
      const oud = await metAccount(opOud('Mees')), acc = oud.get('ACC.id');
      const code = await verhuiscodeVan(oud);
      const nieuw = opNieuw(null), leeg = J(eigenSleutels(nieuw)), log = luister(nieuw);
      nieuw.location.hash = '#SHMOVE1:' + code;
      const safari = herlaad(nieuw);
      await wacht();
      check('de vraag over Safari, met Oké en Hier verhuizen', safari.ziet('Je bent nu in Safari') && safari.ziet(SAFARI) && J(vensterKnoppen(safari)) === J(['Oké', 'Hier verhuizen']));
      check('de doos is niet gelezen: ' + log.join(', '), log.every(function (v) { return v.indexOf('/v1/verhuis/') < 0; }));
      tikTekst(safari, 'Oké');
      await wacht();
      check('Oké: de welkomstvraag, en er verandert niets', safari.ziet('Spelen we voor het eerst op dit apparaat?') && J(eigenSleutels(safari)) === leeg && !safari.get('ACC') &&
        !!(await doosOpServer(oud, code)) && oud.ziet('Je verhuiscode') && log.every(function (v) { return v.indexOf('/v1/verhuis/') < 0; }));
      const tussen = opTussen(null);
      tussen.location.hash = '#SHMOVE1:' + code;
      check('op schaakheld.app, waar het icoon nog de vorige naam heeft, noemt de zin geen naam', herlaad(tussen).ziet(SAFARI.replace('Schaakdraak', 'deze app')));
      safari.ev('closeModal()');
      safari.location.hash = '#SHMOVE1:' + code;
      const hier = herlaad(safari);
      await wacht();
      tikTekst(hier, 'Hier verhuizen');
      await wacht();
      check('Hier verhuizen: de vraag van de import', hier.ziet('Ben jij dat?'));
      await zegJa(hier);
      await tijd(30000);
      check('Hier verhuizen: de app is het apparaat van Mees', hier.get('ACC && ACC.id') === acc && !(await doosOpServer(oud, code)));
      for (const [wat, doe] of [['Plak', function (n) { return plakIn(n, { vraag: false }); }], ['📷', function (n, qr) { return scanIn(n, qr, { vraag: false }); }]]) {
        const ander = await metAccount(opOud('Lotte'));
        volgQR(ander);
        await verhuiscodeVan(ander);
        ander.tik('verhuisKopieer');
        await wacht();
        const n = opNieuw(null);
        await doe(n, laatsteQR(ander));
        check(wat + ': meteen de vraag van de import', n.ziet('Ben jij dat?') && !n.ziet('Je bent nu in Safari'));
      }
    } finally {
      if (standalone === undefined) delete navigator.standalone; else navigator.standalone = standalone;
    }
  });

  await regel('[8.7] na de import wist de oude kopie zich bij de eerste start, ook als het scherm dicht was; daarna heeft ze alleen schaakheld-verhuisd, schrijft en vraagt haar start niets, en houdt haar knop het fragment; het profiel op de server blijft', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const oud = await metAccount(opOud('Mees')), acc = oud.get('ACC.id');
    await verhuiscodeVan(oud);
    oud.tik('verhuisKopieer');
    await wacht();
    stopApparaat(oud);
    const nieuw = opNieuw(null);
    await plakIn(nieuw);
    await tijd(30000);
    check('testopzet: de nieuwe app is het apparaat van Mees', nieuw.get('ACC && ACC.id') === acc);
    const weer = herlaad(oud);
    await wacht();
    await wacht();
    check('alleen schaakheld-verhuisd', J(Object.keys(eigenSleutels(weer))) === J(['schaakheld-verhuisd']));
    check('met het adres waar alles heen ging', weer.opslag.getItem('schaakheld-verhuisd') === J({ v: 1, naar: 'https://schaakdraak.app/' }));
    check('de wegwijzer', weer.ziet('Verhuisd naar schaakdraak.app') && weer.el('wegNaar')._attrs.href === 'https://schaakdraak.app/');
    check('het profiel op de server blijft', !!__server.profiles[acc]);
    const log = luister(weer), geschreven = schrijfLog(weer);
    weer.location.hash = '#SHPLAY1:kamerkamer01.stoelstoel01';
    const later = herlaad(weer);
    await wacht(60000);
    check('geen verzoek: ' + log.join(', '), log.length === 0);
    check('geen lijn naar een kamer', later.leven.sockets.length === 0);
    check('achter de wegwijzer wacht geen ander venster en geen potje', later.get('modalQueue.length') === 0 && !later.get('session'));
    check('niets geschreven: ' + geschreven.join(', '), geschreven.length === 0);
    check('nog steeds alleen schaakheld-verhuisd', J(Object.keys(eigenSleutels(later))) === J(['schaakheld-verhuisd']));
    check('de knop houdt het fragment', later.el('wegNaar')._attrs.href === 'https://schaakdraak.app/#SHPLAY1:kamerkamer01.stoelstoel01');
  });

  await regel('[8.7] een oude kopie die met de code open blijft staan, wist zich bij haar volgende blik in het profiel', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const oud = await metAccount(opOud('Mees'));
    volgQR(oud);
    await verhuiscodeVan(oud);
    const nieuw = opNieuw(null);
    await scanIn(nieuw, laatsteQR(oud));
    await tijd(40000);
    check('alleen schaakheld-verhuisd', J(Object.keys(eigenSleutels(oud))) === J(['schaakheld-verhuisd']));
    check('de wegwijzer', oud.ziet('Verhuisd naar schaakdraak.app'));
  });

  await regel('[8.7] twee gekoppelde apparaten die op dezelfde dag verhuizen, wissen allebei hun oude kopie', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const ipad = await metAccount(opOud('Mees')), telefoon = opOud(null);
    telefoon.ev('finishLink(' + ipad.get('JSON.stringify(ACC)') + ', null)');
    await wacht();
    await metAccount(telefoon);
    vensterDicht(telefoon);
    check('testopzet: twee apparaten met een account', telefoon.get('ACC.id') === ipad.get('ACC.id') && telefoon.get('DEV') !== ipad.get('DEV'));
    volgQR(ipad);
    volgQR(telefoon);
    const codeI = await verhuiscodeVan(ipad), qrI = laatsteQR(ipad);
    const codeT = await verhuiscodeVan(telefoon), qrT = laatsteQR(telefoon);
    const idI = await doosId(ipad, codeI), idT = await doosId(telefoon, codeT);
    check('testopzet: twee codes en twee dozen', !!codeI && !!codeT && codeI !== codeT && !!(await doosOpServer(ipad, codeI)) && !!(await doosOpServer(telefoon, codeT)));
    const nieuwI = opNieuw(null), nieuwT = opNieuw(null), devI = ipad.get('DEV'), devT = telefoon.get('DEV');
    await scanIn(nieuwI, qrI);
    await scanIn(nieuwT, qrT);
    check('testopzet: allebei binnengehaald', nieuwI.get('DEV') === devI && nieuwT.get('DEV') === devT);
    await tijd(60000);
    check('de oude kopie van de iPad wiste zich', J(Object.keys(eigenSleutels(ipad))) === J(['schaakheld-verhuisd']));
    check('de oude kopie van de telefoon wiste zich', J(Object.keys(eigenSleutels(telefoon))) === J(['schaakheld-verhuisd']));
    check('het profiel op de server noemt beide dozen', J(await verhuisdOpServer(nieuwT)) === J([idI, idT].sort()));
  });

  await regel('[8.8] een nieuwe app met een eigen profiel neemt niets over en zegt dat er niets verandert, zonder Alles wissen te noemen; de doos blijft, de oude kopie laat haar code nog zien, en een kind dat zelf alles wist, kan dan verhuizen', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const oud = await metAccount(opOud('Mees')), acc = oud.get('ACC.id');
    const code = await verhuiscodeVan(oud);
    oud.tik('verhuisKopieer');
    await wacht();
    const nieuw = opNieuw('Lotte'), voor = J(eigenSleutels(nieuw));
    const zin = 'Er verandert niets: hier blijft alles staan, en in je oude SchaakHeld ook.';
    nieuw.ev('linkEntryFlow()');
    nieuw.tik('linkPlak');
    await wacht();
    check('Plak: de app zegt dat ze al een profiel heeft, en dat er niets verandert', nieuw.ziet('Dit apparaat heeft al een profiel') && nieuw.ziet(zin) && !/wissen/i.test(nieuw.scherm()));
    nieuw.ev('closeModal()');
    nieuw.location.hash = '#SHMOVE1:' + code;
    nieuw.ev('checkLinkFragment()');
    await wacht();
    check('het fragment: ook', nieuw.ziet(zin) && !/wissen/i.test(nieuw.scherm()));
    check('er verandert niets, ook het klembord niet', J(eigenSleutels(nieuw)) === voor && nieuw.get('P.name') === 'Lotte' && !nieuw.get('ACC') &&
      navigator.clipboard.tekst === 'https://schaakdraak.app/#SHMOVE1:' + code);
    check('de doos blijft', !!(await doosOpServer(oud, code)));
    check('de oude kopie laat haar code nog zien', oud.ziet('Je verhuiscode') && oud.get('VERHUIS.code') === code);
    tikTekst(nieuw, 'Oké');
    await wacht();
    vensterDicht(nieuw);
    nieuw.tik('setBtn');
    await wacht();
    nieuw.tik('setReset');
    await wacht();
    nieuw.tik('rstGo');
    await wacht();
    check('na Alles wissen: Ik heb al een profiel staat bij de naam', nieuw.ziet('Hoe heet jij?') && J(vensterKnoppen(nieuw)) === J(['Start! 🚀', 'Ik heb al een profiel 🔑']));
    nieuw.tik('nameKoppel');
    nieuw.tik('linkPlak');
    await wacht();
    await wacht();
    await zegJa(nieuw);
    await tijd(30000);
    check('en dan verhuist het wel', nieuw.get('ACC && ACC.id') === acc && nieuw.get('P.name') === 'Mees' && !(await doosOpServer(nieuw, code)));
  });

  await regel('[8.8] na Alles wissen stuurt de import eerst wat nog in de rij van een paar wacht; lukt dat niet, ook door een fout, dan zegt ze het en verandert er niets; daarna verhuist het, van wat Lotte had blijft niets, en de vriend ziet de opgave', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const oud = await metAccount(opOud('Mees')), acc = oud.get('ACC.id');
    const code = await verhuiscodeVan(oud), inDoos = Object.keys(eigenSleutels(oud)).filter(function (k) { return k !== 'schaakheld-verhuis'; });
    oud.tik('verhuisKopieer');
    await wacht();
    const lotte = opNieuw('Lotte'), fien = maakApparaat('Fien');
    await wordenVrienden(lotte, fien);
    /* een uitnodiging die Lotte zag: Alles wissen laat die staan, het uitpakken niet */
    await nodigUit(fien);
    await lotte.ev('friendPoll()');
    await wacht();
    lotte.tik('invNee');
    await wacht();
    fien.ev('goHome()');
    await wacht();
    for (const x of [lotte, fien]) x.ev('clearTimeout(snelKijkKlok); snelKijken = function () {}');
    const w = { mees: lotte, fien: fien, fm: lotte.get('Object.keys(P.friends)[0]'), ff: fien.get('Object.keys(P.friends)[0]') };
    w.rm = rolVan(lotte, w.fm);
    w.rf = rolVan(fien, w.ff);
    await potjeMeesWit(w, 'potjelotte01');
    await zetten(w, 'potjelotte01', MAT_WIT, 0, 2);
    const s0 = await serverStaat(fien, w.ff);
    check('testopzet: Lotte en Fien spelen een potje', !!s0 && !!s0.spel && s0.spel.fase !== 'klaar');
    vensterDicht(lotte);
    /* de server van de staten antwoordt Lotte even niet */
    let dicht = true;
    luister(lotte, function (url) { return dicht && /\/v1\/potje/.test(url); });
    lotte.tik('setBtn');
    await wacht();
    lotte.tik('setReset');
    await wacht();
    lotte.tik('rstGo');
    await wacht();
    const rij = function () { const p = JSON.parse(lotte.opslag.getItem('schaakheld-paar') || '{}')[w.fm]; return p ? p.rij.length : 0; };
    check('testopzet: de opgave wacht in de rij', rij() > 0);
    lotte.tik('nameKoppel');
    lotte.tik('linkPlak');
    await wacht();
    await wacht();
    const voor = eigenSleutels(lotte);
    await zegJa(lotte);
    check('de zin dat er eerst nog iets weg moet', lotte.ziet('De app moet eerst nog iets versturen. Probeer het zo nog eens! 🛜'));
    check('er verandert niets: de doos staat er nog, de oude kopie laat haar code zien, en Lotte heeft dezelfde opslag met de rij',
      !!(await doosOpServer(oud, code)) && oud.ziet('Je verhuiscode') && !lotte.get('ACC') && rij() > 0 && J(eigenSleutels(lotte)) === J(voor));
    tikTekst(lotte, 'Oké');
    dicht = false;
    check('Oké: de welkomstvraag', lotte.ziet('Spelen we voor het eerst op dit apparaat?'));
    check('testopzet: van Lotte staat de uitnodiging die ze zag nog, en die neemt de doos niet mee', !!lotte.opslag.getItem('schaakheld-inv') && inDoos.indexOf('schaakheld-inv') < 0);
    /* een fout bij het versturen zegt hetzelfde als geen antwoord: de knop blijft niet hangen, en er verandert niets */
    lotte.tik('wLink');
    lotte.tik('linkPlak');
    await wacht();
    await wacht();
    const echteBus = lotte.get('paarBus');
    lotte.ev('paarBus = (function (echt) { return async function () { paarBus = echt; throw new Error("crypto"); }; })(paarBus)');
    const voorFout = eigenSleutels(lotte);
    await zegJa(lotte);
    check('een fout bij het versturen: dezelfde zin, en er verandert niets', lotte.ziet('De app moet eerst nog iets versturen. Probeer het zo nog eens! 🛜') &&
      !!(await doosOpServer(oud, code)) && !lotte.get('ACC') && rij() > 0 && J(eigenSleutels(lotte)) === J(voorFout) && lotte.get('paarBus') === echteBus);
    tikTekst(lotte, 'Oké');
    let bijStart = null;
    const herlaadEcht = lotte.location.reload;
    lotte.location.reload = function () { bijStart = eigenSleutels(lotte); herlaadEcht(); };
    lotte.tik('wLink');
    lotte.tik('linkPlak');
    await wacht();
    await wacht();
    await zegJa(lotte);
    await tijd(30000);
    check('nu verhuist het', lotte.get('ACC && ACC.id') === acc && lotte.get('P.name') === 'Mees');
    check('van Lotte bleef niets: alleen de sleutels uit de doos en de aankomst (' + (bijStart ? Object.keys(bijStart).sort().join(', ') : '') + ')',
      !!bijStart && J(Object.keys(bijStart).sort()) === J(inDoos.concat(['schaakheld-aankomst']).sort()));
    await leesP(fien, w.ff);
    const s = await serverStaat(fien, w.ff);
    check('Fien ziet dat het potje klaar is: Lotte gaf op', !!s && !!s.spel && s.spel.fase === 'klaar');
  });

  await regel('[8.9] een doos die niet binnen een dag wordt opgehaald, is weg: Terug zegt dat de code niet meer werkt en geeft de oude kopie terug zoals ze was, met het id van de doos erbij en achter haar eigen naam; Alles wissen haalt dat weg', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const oud = await metAccount(opOud('Mees'));
    const voor = eigenSleutels(oud);
    const code = await verhuiscodeVan(oud), id = await doosId(oud, code);
    schuifKlok(25 * VH_UUR);
    await wacht();
    check('testopzet: de doos is verlopen', !(await doosOpServer(oud, code)));
    tikTekst(oud, 'Terug');
    await wacht();
    await wacht();
    check('de zin zegt dat de code niet meer werkt, en dat deze kopie vanzelf weggaat als het kind al verhuisde', oud.ziet(VH_WEG_TITEL) && oud.ziet(VH_WEG_ZIN));
    tikTekst(oud, 'Oké');
    check('thuis, met de kaart', opThuis(oud) && !oud.open() && zichtbaar(oud, 'verhuisKaart') && !oud.get('VERHUIS'));
    const na = eigenSleutels(oud);
    delete na['schaakheld-verdwenen'];
    check('haar naam, met de doos erachter', na['schaakheld-dev'] === voor['schaakheld-dev'] + '.' + id);
    na['schaakheld-dev'] = voor['schaakheld-dev'];
    check('dezelfde sleutels en waarden, behalve het profiel, en het id van de doos erbij', zelfdeOpslag(voor, na) && oud.get('P.name') === 'Mees' &&
      J(verdwenenVan(oud)) === J([id]));
    oud.tik('setBtn');
    await wacht();
    oud.tik('setReset');
    await wacht();
    oud.tik('rstGo');
    await wacht();
    check('Alles wissen haalt het id weg', !oud.opslag.getItem('schaakheld-verdwenen'));
  });

  await regel('[8.5] de import nam de doos maar kon nog niet syncen: Terug zegt dat de code niet meer werkt en geeft de oude kopie terug met het id van de doos; de nieuwe app probeert haar sync opnieuw tot hij lukt, en dan wist de oude kopie zich bij haar volgende sync', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const oud = await metAccount(opOud('Mees')), acc = oud.get('ACC.id'), dev = oud.get('DEV');
    volgQR(oud);
    const code = await verhuiscodeVan(oud), qr = laatsteQR(oud), id = await doosId(oud, code);
    const nieuw = opNieuw(null);
    let profielDicht = true;
    luister(nieuw, function (url) { return profielDicht && /\/v1\/profile\//.test(url); });
    await scanIn(nieuw, qr);
    await wacht();
    check('testopzet: de nieuwe app is Mees en de doos is weg, maar verhuisd staat niet op de server', nieuw.get('ACC && ACC.id') === acc &&
      nieuw.get('DEV') === dev && !(await doosOpServer(oud, code)) && J(await verhuisdOpServer(oud)) === '[]');
    tikTekst(oud, 'Terug');
    await wacht();
    await wacht();
    check('Terug: de zin zegt dat de code niet meer werkt', oud.ziet(VH_WEG_TITEL) && oud.ziet(VH_WEG_ZIN));
    tikTekst(oud, 'Oké');
    check('de oude kopie speelt weer, met het id van de doos', !oud.get('VERHUIS') && opThuis(oud) && tikbaar(oud, oud.el('spelTurbo')) === '' && J(verdwenenVan(oud)) === J([id]));
    const code2 = await verhuiscodeVan(oud), d2 = await doosOpServer(oud, code2);
    const inhoud = d2 && await oud.ev('openJSON(' + J(code2) + ', "verhuis", __server.dozen[' + J(d2.id) + '].blob)');
    check('een nieuwe code neemt het id niet mee in de doos', !!inhoud && !('schaakheld-verdwenen' in inhoud.j) && !('schaakheld-verdwenen' in inhoud.s));
    tikTekst(oud, 'Terug');
    await wacht();
    check('Terug op die code: thuis, en het eerste id blijft', opThuis(oud) && !oud.open() && !oud.get('VERHUIS') && J(verdwenenVan(oud)) === J([id]));
    await tijd(70000);
    check('testopzet: zonder profiel op de server staat verhuisd er nog niet', J(await verhuisdOpServer(oud)) === '[]');
    profielDicht = false;
    await tijd(130000);
    check('de nieuwe app probeerde het zelf opnieuw: verhuisd staat op de server', J(await verhuisdOpServer(oud)) === J([id]));
    check('testopzet: de oude kopie synct pas als ze iets verdient', J(verdwenenVan(oud)) === J([id]));
    oud.ev('bump("xp", 5)');
    await tijd(30000);
    check('bij haar volgende sync wist de oude kopie zich', J(Object.keys(eigenSleutels(oud))) === J(['schaakheld-verhuisd']) && oud.ziet('Verhuisd naar schaakdraak.app'));
    check('het profiel op de server blijft, met de nieuwe app erop', !!__server.profiles[acc] && nieuw.get('ACC && ACC.id') === acc);
  });

  await regel('[8.5] de import synct verhuisd, maar de sync van de oude kopie na Terug faalt: ze blijft bevroren met de zin over de verbinding, en wist zich zodra haar netwerk terug is', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const oud = await metAccount(opOud('Mees')), acc = oud.get('ACC.id');
    volgQR(oud);
    const code = await verhuiscodeVan(oud), qr = laatsteQR(oud), id = await doosId(oud, code);
    const vast = houdClaim(oud, id), vorige = oud.netwerk.haak;
    let profielDicht = true;
    oud.netwerk.haak = function (url, o, f) {
      return profielDicht && /\/v1\/profile\//.test(url) ? Promise.reject(new TypeError('Load failed')) : vorige(url, o, f);
    };
    tikTekst(oud, 'Terug');
    await wacht();
    const nieuw = opNieuw(null);
    await scanIn(nieuw, qr);
    await tijd(30000);
    check('testopzet: de import won en verhuisd staat op de server', nieuw.get('ACC && ACC.id') === acc && J(await verhuisdOpServer(nieuw)) === J([id]));
    vast.laat();
    await wacht();
    await wacht();
    check('de oude kopie houdt haar code en zegt dat er geen verbinding is', oud.get('VERHUIS && VERHUIS.code') === code && oud.ziet('Je verhuiscode') &&
      tekstVan(oud, 'verhuisZin') === 'Geen verbinding. Probeer het zo nog eens! 🛜' && kanTikken(oud, 'Terug'));
    check('en speelt niet', tikbaar(oud, oud.el('spelTurbo')) === 'ligt achter het open venster' && verdwenenVan(oud) === null);
    profielDicht = false;
    await tijd(30000);
    check('zodra haar netwerk terug is, wist ze zich', J(Object.keys(eigenSleutels(oud))) === J(['schaakheld-verhuisd']) && oud.ziet('Verhuisd naar schaakdraak.app'));
  });

  await regel('[8.1] tussen het uitpakken en het laden schrijft de nieuwe app niets: de opslag is de doos', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const oud = await metAccount(opOud('Mees'));
    volgQR(oud);
    await verhuiscodeVan(oud);
    const qr = laatsteQR(oud);
    stopApparaat(oud);
    const nieuw = opNieuw(null), h = houdReload(nieuw);
    await scanIn(nieuw, qr);
    check('testopzet: de app vroeg om opnieuw laden', h.gevraagd === 1);
    const direct = eigenSleutels(nieuw), geschreven = schrijfLog(nieuw);
    check('testopzet: de opslag is de doos', direct['schaakheld-acc'] === oud.opslag.getItem('schaakheld-acc') && !!direct['schaakheld-aankomst']);
    await wacht(60000);
    fire(nieuw.doc, 'visibilitychange');
    /* wat de pagina nog doet voordat de browser de nieuwe laadt: elke weg naar de opslag */
    nieuw.ev('saveP(); saveAcc(); opslag("schaakheld-stap", "{}")');
    await wacht(60000);
    check('niets geschreven: ' + geschreven.join(', '), geschreven.length === 0);
    check('de opslag is nog de doos', J(eigenSleutels(nieuw)) === J(direct));
  });

  await regel('[8.7] een oude kopie waarvan het bewaarde profiel haar doos al noemt, blijft zonder netwerk staan zoals ze is, en wist zich bij de start waarbij ze op de server alles terugleest: met een code, en na een Terug die de doos niet meer vond', async function (check) {
    for (const verdween of [false, true]) {
      const wat = verdween ? 'na een Terug' : 'met een code';
      zetDatum('2026-12-31T10:00:00');
      const oud = await metAccount(opOud('Mees'));
      const code = await verhuiscodeVan(oud), id = await doosId(oud, code);
      if (verdween) {
        schuifKlok(25 * VH_UUR);
        await wacht();
        tikTekst(oud, 'Terug');
        await wacht();
        await wacht();
        check('testopzet: de kopie kwam terug met het id', !oud.get('VERHUIS') && J(verdwenenVan(oud)) === J([id]));
      }
      stopApparaat(oud);
      bewaardeVerhuisd(oud, id);
      oud.netwerk.uit = true;
      const weg = herlaad(oud);
      await tijd(60000);
      check(wat + ': zonder netwerk staat alles er nog', weg.get('P.name') === 'Mees' && weg.opslag.getItem('schaakheld-verhuisd') === null && !!weg.get('VERHUIS') === !verdween);
      weg.netwerk.uit = false;
      const weer = herlaad(weg);
      await tijd(40000);
      check(wat + ': met netwerk de wegwijzer', zelfdeWijzer(weer, ['https://schaakheld.app/', 'https://schaakdraak.app/'], false));
    }
  });

  await regel('[8.7] tussen het wissen en het laden schrijft de oude kopie niets en stuurt ze niets, ook met vrienden: met een code, en na een Terug die de doos niet meer vond, midden in een potje met een vriend in de kamer, ook als het kind dan nog een zet doet en de vriend opgeeft', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const vriend = 'setFriend("vriendfien1", { k: "geheimvoorvriendschapmeesfien-0123456789", naam: "Fien", t: 1, weg: false, host: true, since: 1794500000000 })';
    const metCode = opOud('Mees');
    metCode.ev(vriend);
    await metAccount(metCode);
    volgQR(metCode);
    await verhuiscodeVan(metCode);
    const qr = laatsteQR(metCode), h = houdReload(metCode);
    const nieuw = opNieuw(null);
    await scanIn(nieuw, qr);
    await tijd(40000);
    check('met een code: testopzet: de oude kopie wiste zich en vroeg om laden', h.gevraagd === 1 && J(Object.keys(eigenSleutels(metCode))) === J(['schaakheld-verhuisd']));
    let geschreven = schrijfLog(metCode), log = luister(metCode);
    fire(metCode.doc, 'visibilitychange');
    await tijd(120000);
    check('met een code: niets geschreven (' + geschreven.join(', ') + ') en niets gestuurd (' + log.join(', ') + ')', geschreven.length === 0 && log.length === 0);
    const terug = opOud('Mees');
    await metAccount(terug);
    volgQR(terug);
    await verhuiscodeVan(terug);
    const qr2 = laatsteQR(terug), nieuw2 = opNieuw(null);
    let profielDicht = true;
    luister(nieuw2, function (url) { return profielDicht && /\/v1\/profile\//.test(url); });
    await scanIn(nieuw2, qr2);
    await wacht();
    tikTekst(terug, 'Terug');
    await wacht();
    await wacht();
    tikTekst(terug, 'Oké');
    check('na een Terug: testopzet: de kopie kwam terug met het id', !terug.get('VERHUIS') && verdwenenVan(terug) && verdwenenVan(terug).length === 1);
    const fien = maakApparaat('Fien');
    const fid = await vriendenpotje(terug, fien);
    await potjeTot(terug, fien, 4, terug);
    check('na een Terug: testopzet: een vriendenpotje in de kamer, op de staat', !!vriendenpotjeMet(terug, fid) && terug.get('opStaat()'));
    profielDicht = false;
    await tijd(130000);
    const h2 = houdReload(terug);
    terug.ev('bump("xp", 5)');
    await tijd(60000);
    check('na een Terug: testopzet: de kopie wiste zich en vroeg om laden', h2.gevraagd === 1 && J(Object.keys(eigenSleutels(terug))) === J(['schaakheld-verhuisd']));
    geschreven = schrijfLog(terug);
    log = luister(terug);
    check('na een Terug: testopzet: het kind doet nog een zet', magZetten(terug) && zet(terug, RUSTIG[terug.get('session.S.hist.length')]));
    await wacht(5000);
    /* het opgeven van Fien komt als "kijk nu" door de kamer */
    await geefOp(fien);
    fire(terug.doc, 'visibilitychange');
    await tijd(120000);
    check('na een Terug: niets geschreven (' + geschreven.join(', ') + ') en niets gestuurd (' + log.join(', ') + ')', geschreven.length === 0 && log.length === 0);
  });

  await regel('[8.16] van evert.lammerts.online naar schaakheld.app en dan naar schaakdraak.app: daar zijn de XP, het potje, de vriend, de zet die nog wacht, dezelfde id en het gekoppelde account; de zet komt één keer aan, en elke oude kopie wijst naar waar haar spullen heen gingen', async function (check) {
    const w = await meesEnFien(), mees = w.mees;
    await potjeMeesWit(w, 'potjeeen0001');
    await zetten(w, 'potjeeen0001', MAT_WIT, 0, 4);
    await leesP(mees, w.fm);
    mees.ev('bump("xp", 120); addBadge("schaakmat")');
    await metAccount(mees);
    /* hetzelfde kind in de iOS-app, gekoppeld aan hetzelfde account */
    const telefoon = maakApparaat(null, { locatie: maakLocatie('schaakheld://app', '/') });
    telefoon.ev('finishLink(' + mees.get('JSON.stringify(ACC)') + ', null)');
    await wacht();
    telefoon.ev('bump("xp", 30)');
    await metAccount(telefoon);
    await metAccount(mees);
    const xp = mees.get('P.xp'), dev = mees.get('DEV'), acc = mees.get('ACC.id');
    check('testopzet: de XP van allebei de apparaten (' + xp + ')', xp >= 150);
    const games = {};
    games[mees.get('sterkteSleutel(5)')] = potjeOp(mees, 5);
    mees.opslag.setItem('schaakheld-potje', J({ v: 2, games: games }));
    const geenStaat = function (url) { return /\/v1\/potje/.test(url); };
    luister(mees, geenStaat);
    await doe(mees, w.fm, { soort: 'zet', id: 'potjeeen0001', ply: 4, zet: MAT_WIT[4] });
    const rij = function (app) { return J((bewaard(app, w.fm) || { rij: [] }).rij); };
    const wacht1 = rij(mees);
    check('testopzet: de zet wacht in de rij', bewaard(mees, w.fm).rij.length === 1);
    vensterDicht(mees);
    const code1 = await verhuiscodeVan(mees), id1 = await doosId(mees, code1);
    mees.tik('verhuisKopieer');
    await wacht();
    stopApparaat(mees);
    const tussen = opTussen(null);
    luister(tussen, geenStaat);
    await plakIn(tussen);
    await tijd(30000);
    check('op schaakheld.app: hetzelfde apparaat, met de zet nog in de rij en de kaart op Thuis', tussen.get('ACC && ACC.id') === acc && tussen.get('DEV') === dev &&
      rij(tussen) === wacht1 && zichtbaar(tussen, 'verhuisKaart'));
    vensterDicht(tussen);
    const code2 = await verhuiscodeVan(tussen), id2 = await doosId(tussen, code2);
    check('testopzet: een eigen code', !!code2 && code2 !== code1);
    tussen.tik('verhuisKopieer');
    await wacht();
    stopApparaat(tussen);
    const nieuw = opNieuw(null);
    await plakIn(nieuw);
    await tijd(40000);
    check('op schaakdraak.app: dezelfde id en hetzelfde account', nieuw.get('ACC && ACC.id') === acc && nieuw.get('DEV') === dev && nieuw.get('P.name') === 'Mees');
    check('de XP en de trofee', nieuw.get('P.xp') === xp && nieuw.get('P.badges.schaakmat') === true);
    check('het bewaarde potje', nieuw.opslag.getItem('schaakheld-potje') === J({ v: 2, games: games }) && !nieuw.get('leesPotje(5).kapot'));
    check('de vriend', nieuw.get('P.friends[' + J(w.fm) + '].naam') === 'Fien');
    check('en geen kaart meer', !zichtbaar(nieuw, 'verhuisKaart'));
    const s = await serverStaat(w.fien, w.ff);
    check('de zet uit de rij is bij de vriend, één keer', !!s && s.spel.zetten.length === 5 && bewaard(nieuw, w.fm).rij.length === 0);
    check('het profiel noemt allebei de dozen', J(await verhuisdOpServer(nieuw)) === J([id1, id2].sort()));
    telefoon.ev('bump("xp", 10)');
    await metAccount(telefoon);
    await metAccount(nieuw);
    check('de telefoon hoort nog bij hetzelfde profiel', nieuw.get('P.xp') === xp + 10 && telefoon.get('P.xp') === xp + 10);
    const a = herlaad(mees), b = herlaad(tussen);
    await tijd(30000);
    check('evert.lammerts.online wijst naar schaakheld.app', zelfdeWijzer(a, ['https://schaakheld.app/'], true));
    check('schaakheld.app wijst naar schaakdraak.app', zelfdeWijzer(b, ['https://schaakdraak.app/'], true));
    await leesP(nieuw, w.fm);
    check('geen kopie stuurde de zet nog eens', (await serverStaat(w.fien, w.ff)).spel.zetten.length === 5 && nieuw.get('P.xp') === xp + 10);
  });

  await regel('[8.17] een verhuiscode van evert.lammerts.online, op schaakheld.app, op schaakdraak.app of in de iOS-app geopend: het kind heeft daar alles, en de oude kopie wijst naar de plek waar het aankwam', async function (check) {
    for (const [wat, maak, naar, kaart] of [['schaakheld.app', opTussen, ['https://schaakheld.app/'], true], ['schaakdraak.app', opNieuw, ['https://schaakdraak.app/'], false], ['de iOS-app', opIOS, [], false]]) {
      zetDatum('2026-12-31T10:00:00');
      const oud = await metAccount(opOud('Mees'));
      oud.ev('bump("xp", 75)');
      await metAccount(oud);
      const acc = oud.get('ACC.id'), xp = oud.get('P.xp');
      await verhuiscodeVan(oud);
      oud.tik('verhuisKopieer');
      await wacht();
      stopApparaat(oud);
      const nieuw = maak(null);
      await plakIn(nieuw);
      await tijd(30000);
      check(wat + ': het kind heeft alles', nieuw.get('ACC && ACC.id') === acc && nieuw.get('P.xp') === xp && nieuw.get('P.name') === 'Mees');
      check(wat + ': de kaart ' + (kaart ? 'biedt de tweede verhuizing aan' : 'is er niet'), zichtbaar(nieuw, 'verhuisKaart') === kaart);
      const weer = herlaad(oud);
      await tijd(30000);
      check(wat + ': de oude kopie wijst erheen: ' + J(wegVan(weer)), zelfdeWijzer(weer, naar, true, !naar.length));
    }
  });

  await regel('[8.18] weet de oude kopie niet waar de doos aankwam (een oudere app schreef het profiel opnieuw, een oudere pagina maakte haar leeg, of de doos kwam in een andere browser op haar eigen adres aan), dan noemt ze elk ander adres en zegt ze niet dat alles op een ervan is; op een ervan heeft het kind alles', async function (check) {
    const HELD = 'https://schaakheld.app/', DRAAK = 'https://schaakdraak.app/';
    for (const [wat, maak, nieuwe, hoe, naar] of [
      ['een code op evert, geplakt op schaakdraak.app, het profiel opnieuw geschreven', opOud, opNieuw, 'veld weg', [HELD, DRAAK]],
      ['een code op evert, geplakt op schaakheld.app, het profiel opnieuw geschreven', opOud, opTussen, 'veld weg', [HELD, DRAAK]],
      ['een oudere pagina op evert, haar code geplakt op schaakdraak.app', opOud, opNieuw, 'oude pagina', [HELD, DRAAK]],
      ['een code die verdween, het profiel opnieuw geschreven', opOud, opNieuw, 'verdween', [HELD, DRAAK]],
      ['een code op schaakheld.app, het profiel opnieuw geschreven', opTussen, opNieuw, 'veld weg', [DRAAK]],
      ['een code op schaakheld.app, geplakt op schaakheld.app in een andere browser', opTussen, opTussen, '', [DRAAK]]]) {
      zetDatum('2026-12-31T10:00:00');
      const oud = await metAccount(maak('Mees')), acc = oud.get('ACC.id');
      const code = await verhuiscodeVan(oud), id = await doosId(oud, code);
      oud.tik('verhuisKopieer');
      await wacht();
      if (hoe === 'verdween') oud.opslag.setItem('schaakheld-verdwenen', J({ v: 1, ids: [id] }));
      stopApparaat(oud);
      const nieuw = nieuwe(null);
      await plakIn(nieuw);
      await tijd(30000);
      check(wat + ': testopzet: alles kwam aan', nieuw.get('ACC && ACC.id') === acc && J(await verhuisdOpServer(nieuw)) === J([id]));
      if (hoe) {
        await nieuw.ev('(async function () { delete DOC.set.verhuisdNaar; __server.profiles[ACC.id].blob = await sealJSON(ACC.secret, "profiel", DOC); })()');
        stopApparaat(nieuw);
      }
      if (hoe === 'verdween') oud.opslag.removeItem('schaakheld-verhuis');
      if (hoe === 'oude pagina') { for (const k in eigenSleutels(oud)) oud.opslag.removeItem(k); oud.opslag.setItem('schaakheld-verhuisd', J({ v: 1 })); }
      const weer = herlaad(oud);
      await tijd(30000);
      check(wat + ': ' + J(wegVan(weer)), zelfdeWijzer(weer, naar, false));
    }
  });

  await regel('[8.23] twee apparaten die op hetzelfde moment verhuizen: schrijft het ene een profiel dat de doos van het andere nog niet noemt, dan zet het andere zijn doos er weer bij, ook na een herstart, en wissen beide oude kopieën zich', async function (check) {
    for (const wat of ['in de pas', 'de een eerder', 'de een eerder, met een herstart']) {
      zetDatum('2026-12-31T10:00:00');
      const ipad = await metAccount(opOud('Mees')), telefoon = opOud(null);
      telefoon.ev('finishLink(' + ipad.get('JSON.stringify(ACC)') + ', null)');
      await wacht();
      await metAccount(telefoon);
      vensterDicht(telefoon);
      const codeI = await verhuiscodeVan(ipad), codeT = await verhuiscodeVan(telefoon), idI = await doosId(ipad, codeI), idT = await doosId(telefoon, codeT);
      let nieuwI = opNieuw(null);
      const nieuwT = opNieuw(null);
      if (wat === 'in de pas') {
        /* elke stap van de een valt tussen twee stappen van de ander, ook bij de volgende sync */
        await Promise.all([scanIn(nieuwI, '#SHMOVE1:' + codeI), scanIn(nieuwT, '#SHMOVE1:' + codeT)]);
        check(wat + ': testopzet: een doos mist nog', (await verhuisdOpServer(nieuwI)).length === 1);
      } else {
        /* de eerste schrijfactie van de nieuwe telefoon blijft onderweg */
        let laat = null;
        nieuwT.netwerk.haak = function (url, o, f) {
          if (laat || !o || o.method !== 'PUT' || String(url).indexOf('/v1/profile/') < 0) return f(url, o);
          return new Promise(function (k) { laat = function () { k(f(url, o)); }; });
        };
        await scanIn(nieuwT, '#SHMOVE1:' + codeT);
        await wacht(2000);
        check(wat + ': testopzet: de telefoon las het profiel en schrijft nog', !!laat);
        await scanIn(nieuwI, '#SHMOVE1:' + codeI);
        await wacht(2000);
        check(wat + ': testopzet: de iPad schreef haar doos', J(await verhuisdOpServer(nieuwI)) === J([idI]));
        laat();
        await wacht(100);
        check(wat + ': testopzet: de telefoon schreef eroverheen', J(await verhuisdOpServer(nieuwI)) === J([idT]));
        if (/herstart/.test(wat)) nieuwI = herlaad(nieuwI);
      }
      await tijd(120000);
      check(wat + ': het profiel noemt beide dozen', J(await verhuisdOpServer(nieuwI)) === J([idI, idT].sort()));
      check(wat + ': beide oude kopieën wijzen naar schaakdraak.app', [ipad, telefoon].every(function (x) { return zelfdeWijzer(x, ['https://schaakdraak.app/'], true); }));
      check(wat + ': de nieuwe apps onthouden geen aankomst meer', [nieuwI, nieuwT].every(function (x) { return x.opslag.getItem('schaakheld-aankomst') === null; }));
    }
  });

  await regel('[8.23] wie alles wist voordat de server de doos noemde, begint echt opnieuw: geen melding over verhuizen en geen doos in het nieuwe profiel', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const oud = await metAccount(opOud('Mees')), code = await verhuiscodeVan(oud), nieuw = opNieuw(null);
    nieuw.netwerk.haak = function (url, o, f) { return String(url).indexOf('/v1/profile/') >= 0 ? Promise.reject(new TypeError('weg')) : f(url, o); };
    await scanIn(nieuw, '#SHMOVE1:' + code);
    await tijd(20000);
    check('testopzet: de aankomst wacht nog op de server', nieuw.opslag.getItem('schaakheld-aankomst') !== null);
    vensterDicht(nieuw);
    nieuw.tik('setBtn');
    await wacht();
    nieuw.tik('setReset');
    await wacht();
    nieuw.tik('rstGo');
    await wacht();
    check('er wacht geen aankomst meer', nieuw.opslag.getItem('schaakheld-aankomst') === null && !nieuw.get('AANKOMST'));
    const weer = herlaad(nieuw);
    await tijd(20000);
    check('ook na een herstart geen doos in het profiel', !weer.get('DOC.set.verhuisd'));
  });

  /* Mees speelt op schaakheld.app, 50 XP, en maakt een code. De nieuwe app neemt de doos, maar het profiel is voor haar even
     niet te bereiken, en dan gaat ze dicht; Terug op de oude kopie vindt de doos niet meer. */
  const halfVerhuisd = async function (vooraf) {
    zetDatum('2026-12-31T10:00:00');
    const oud = opTussen('Mees');
    oud.ev('bump("xp", 50)');
    await metAccount(oud);
    if (vooraf) await vooraf(oud);
    vensterDicht(oud);
    const code = await verhuiscodeVan(oud), nieuw = opNieuw(null);
    luister(nieuw, function (url) { return /\/v1\/profile\//.test(url); });
    await scanIn(nieuw, '#SHMOVE1:' + code);
    await wacht();
    stopApparaat(nieuw);
    nieuw.netwerk.haak = null;
    tikTekst(oud, 'Terug');
    await wacht();
    await wacht();
    tikTekst(oud, 'Oké');
    return { oud: oud, nieuw: nieuw };
  };
  const isWeg = function (app) { return app.opslag.getItem('schaakheld-verhuisd') !== null; };

  await regel('[8.25] een oude kopie die na Terug verder speelt terwijl een app haar doos heeft: wat ze verdient, komt bij wat de nieuwe app verdient; ook als er daarna een tweede doos naar een derde app gaat', async function (check) {
    const a = await halfVerhuisd();
    check('testopzet: de oude kopie speelt verder', !a.oud.get('VERHUIS') && a.oud.get('P.xp') === 50);
    a.oud.ev('bump("xp", 10); bump("wins", 1)');
    const nieuw = herlaad(a.nieuw);
    nieuw.ev('bump("xp", 20); bump("wins", 1)');
    await tijd(60000);
    await a.oud.ev('syncNow()');
    await tijd(60000);
    await nieuw.ev('syncNow()');
    await wacht();
    check('de som: ' + nieuw.get('P.xp + " XP, " + P.wins + " winst"'), nieuw.get('P.xp') === 80 && nieuw.get('P.wins') === 2);
    check('de oude kopie is leeg', isWeg(a.oud));
    nieuw.tik('tabIk');
    await wacht();
    check('de nieuwe app noemt geen ander apparaat', !nieuw.get('anderApparaat()') && !/Gekoppeld/.test(tekstVan(nieuw, 'ikBewaard')));
    const b = await halfVerhuisd();
    b.oud.ev('bump("xp", 10)');
    await tijd(20000);
    vensterDicht(b.oud);
    const code = await verhuiscodeVan(b.oud), derde = opNieuw(null);
    await scanIn(derde, '#SHMOVE1:' + code);
    derde.ev('bump("xp", 20)');
    const tweede = herlaad(b.nieuw);
    tweede.ev('bump("xp", 20)');
    for (let i = 0; i < 3; i++) for (const x of [derde, tweede]) { await x.ev('syncNow()'); await tijd(20000); }
    check('drie apps: ' + tweede.get('P.xp') + ' en ' + derde.get('P.xp'), tweede.get('P.xp') === 100 && derde.get('P.xp') === 100);
    check('drie apps: de oude kopie is leeg', isWeg(b.oud));
  });

  await regel('[8.25] een oude kopie van een vorige versie, die al verder speelde nadat haar doos verdween, telt na het bijwerken ook apart; een die haar doos zelf terugnam, houdt haar id', async function (check) {
    const a = await halfVerhuisd(), dev = a.nieuw.opslag.getItem('schaakheld-dev');
    stopApparaat(a.oud);
    a.oud.opslag.setItem('schaakheld-dev', dev);
    const oud = herlaad(a.oud), id = oud.get('DEV');
    check('een eigen id', id !== dev && herlaad(oud).get('DEV') === id);
    const mees = await metAccount(opOud('Mees')), eerst = mees.get('DEV');
    await verhuiscodeVan(mees);
    tikTekst(mees, 'Terug');
    await wacht();
    await wacht();
    check('zelf teruggenomen: hetzelfde id', !mees.get('VERHUIS') && mees.get('DEV') === eerst && mees.opslag.getItem('schaakheld-dev') === eerst);
  });

  await regel('[8.25] een doos die verliep zonder dat iemand haar nam: het kind ziet niets veranderen, geen melding dat het gekoppeld is, de zet die wacht blijft, en later verhuizen gaat gewoon', async function (check) {
    const w = await meesEnFien(), mees = w.mees;
    mees.ev('bump("xp", 50)');
    await potjeMeesWit(w, 'potjeeen0001');
    await metAccount(mees);
    let dicht = true;
    luister(mees, function (url) { return dicht && /\/v1\/potje/.test(url); });
    await doe(mees, w.fm, { soort: 'zet', id: 'potjeeen0001', ply: 0, zet: 'e2e4' });
    vensterDicht(mees);
    mees.tik('tabIk');
    await wacht();
    const ik = tekstVan(mees, 'ikBewaard'), xp = mees.get('P.xp');
    mees.tik('tabSpelen');
    await verhuiscodeVan(mees);
    schuifKlok(25 * VH_UUR);
    tikTekst(mees, 'Terug');
    await wacht();
    await wacht();
    tikTekst(mees, 'Oké');
    check('de zet wacht nog', bewaard(mees, w.fm).rij.length === 1);
    mees.ev('bump("xp", 5)');
    await tijd(30000);
    mees.tik('tabIk');
    await wacht();
    check('Ik zegt hetzelfde: ' + tekstVan(mees, 'ikBewaard'), !/Gekoppeld/.test(ik) && tekstVan(mees, 'ikBewaard') === ik && !mees.get('anderApparaat()'));
    check('dezelfde XP en vriend', mees.get('P.xp') === xp + 5 && mees.get('Object.keys(P.friends).length') === 1);
    mees.tik('tabSpelen');
    dicht = false;
    await leesP(mees, w.fm);
    check('de zet komt aan', (await serverStaat(w.fien, w.ff)).spel.zetten.length === 1);
    vensterDicht(mees);
    const nieuw = opNieuw(null);
    await scanIn(nieuw, '#SHMOVE1:' + await verhuiscodeVan(mees));
    await tijd(60000);
    check('verhuizen lukt, zonder ander apparaat', nieuw.get('P.xp') === xp + 5 && !nieuw.get('anderApparaat()') && isWeg(mees));
  });

  await regel('[8.25] een einde dat in de rij wachtte toen de doos werd gemaakt, telt na Terug op één van de twee kopieën, wie het ook bezorgt', async function (check) {
    for (const eerst of ['de oude kopie', 'de nieuwe app']) {
      let w = null, dicht = true;
      const a = await halfVerhuisd(async function (oud) {
        const fien = maakApparaat('Fien');
        await wordenVrienden(oud, fien);
        for (const x of [oud, fien]) x.ev('clearTimeout(snelKijkKlok); snelKijken = function () {}');
        w = { mees: oud, fien: fien, fm: oud.get('Object.keys(P.friends)[0]'), ff: fien.get('Object.keys(P.friends)[0]') };
        w.rm = rolVan(oud, w.fm);
        await potjeMeesWit(w, 'potjeeen0001');
        await zetten(w, 'potjeeen0001', MAT_WIT, 0, MAT_WIT.length - 1);
        await leesP(oud, w.fm);
        luister(oud, function (url) { return dicht && /\/v1\/potje/.test(url); });
        await doe(oud, w.fm, { soort: 'zet', id: 'potjeeen0001', ply: MAT_WIT.length - 1, zet: MAT_WIT[MAT_WIT.length - 1] });
        check(eerst + ': testopzet: het mat wacht in de rij', bewaard(oud, w.fm).rij.length === 1);
        await metAccount(oud);
      });
      const gespeeld = a.oud.get('P.c.gamesPlayed'), winst = a.oud.get('P.c.winsOnline');
      dicht = false;
      if (eerst === 'de oude kopie') await leesP(a.oud, w.fm);
      const nieuw = herlaad(a.nieuw);
      nieuw.ev('clearTimeout(snelKijkKlok); snelKijken = function () {}');
      await leesP(nieuw, w.fm);
      await leesP(a.oud, w.fm);
      await tijd(60000);
      await a.oud.ev('syncNow()');
      await tijd(60000);
      await nieuw.ev('syncNow()');
      await wacht();
      check(eerst + ': één potje en één winst erbij (' + nieuw.get('P.c.gamesPlayed + " " + P.c.winsOnline') + ')', nieuw.get('P.c.gamesPlayed') === gespeeld + 1 && nieuw.get('P.c.winsOnline') === winst + 1);
      check(eerst + ': het einde staat bij Fien, en de oude kopie is leeg', (await serverStaat(w.fien, w.ff)).spel.fase === 'klaar' && isWeg(a.oud));
    }
  });

  await regel('[8.25] een potje in een kamer zat in de doos die een app nam: na Terug speelt alleen die app het verder, zodat het maar één keer telt; kan de doos ook verlopen zijn, dan blijft het potje', async function (check) {
    let fien = null;
    const a = await halfVerhuisd(async function (oud) {
      fien = maakApparaat('Fien');
      await samenSpelen(oud, fien);
      await speel(oud, fien, 'f2f3');
      check('testopzet: een potje in de kamer', oud.opslag.getItem('schaakheld-samen') !== null);
      oud.ev('goHome()');
    });
    check('de oude kopie heeft het niet meer', a.oud.opslag.getItem('schaakheld-samen') === null && !a.oud.get('MP'));
    check('de nieuwe app wel', a.nieuw.opslag.getItem('schaakheld-samen') !== null);
    const oud = await metAccount(opOud('Mees')), noor = maakApparaat('Noor');
    await samenSpelen(oud, noor);
    await speel(oud, noor, 'f2f3');
    oud.ev('goHome()');
    vensterDicht(oud);
    await verhuiscodeVan(oud);
    schuifKlok(25 * VH_UUR);
    tikTekst(oud, 'Terug');
    await wacht();
    await wacht();
    check('na een dag, als de doos ook verlopen kan zijn, staat het er nog', !oud.get('VERHUIS') && oud.opslag.getItem('schaakheld-samen') !== null);
  });

  await regel('[8.25] het antwoord op Terug gaat verloren nadat de server de doos wiste: niemand heeft haar, dus het potje in de kamer blijft, ook na een herstart', async function (check) {
    let oud = await metAccount(opOud('Mees'));
    const noor = maakApparaat('Noor');
    await samenSpelen(oud, noor);
    await speel(oud, noor, 'f2f3');
    oud.ev('goHome()');
    vensterDicht(oud);
    const code = await verhuiscodeVan(oud);
    let kwijt = true;
    oud.netwerk.haak = function (url, o, f) {
      const r = f(url, o);
      if (!kwijt || !o || o.method !== 'DELETE') return r;
      kwijt = false;
      return r.then(function () { throw new TypeError('weg'); });
    };
    tikTekst(oud, 'Terug');
    await wacht();
    await wacht();
    check('testopzet: de doos is weg', !(await doosOpServer(oud, code)));
    check('het kind leest dat er geen verbinding is: ' + oud.scherm(), oud.scherm().indexOf('Geen verbinding.') > 0);
    oud = herlaad(oud);
    await wacht();
    tikTekst(oud, 'Terug');
    await wacht();
    await wacht();
    check('het potje staat er nog', !oud.get('VERHUIS') && oud.opslag.getItem('schaakheld-samen') !== null);
  });

  await regel('[8.25] een apparaat dat op een nieuwe koppeling wacht, telt een oude kopie met haar doos achter haar naam niet als nieuw', async function (check) {
    const mees = await metAccount(opOud('Mees')), tab = await tweedeApparaat(mees);
    tab.ev('bump("xp", 1)');
    await tab.ev('syncNow()');
    await wacht();
    mees.ev('koppelKijken(Date.now() + 600000, function () { return true; }, function () { koppelKijken.gelukt = true; })');
    await wacht();
    tab.ev('andereNaam("doos"); bump("xp", 1)');
    await tab.ev('syncNow()');
    await tijd(12000);
    check('testopzet: de nieuwe naam kwam aan', JSON.stringify(mees.get('DOC.cnt.xp')).indexOf('.doos') > 0);
    check('geen nieuwe koppeling', mees.get('koppelKijken.gelukt') === undefined);
  });

  await regel('[8.26] een oude kopie wist zich pas als de server alles heeft wat zij heeft: de winst, de trofee en de vriend van na Terug, ook als lezen lukt en schrijven een tijd niet', async function (check) {
    const a = await halfVerhuisd();
    a.oud.netwerk.uit = true;
    a.oud.ev('bump("xp", 10); bump("wins", 1); addBadge("winst"); setFriend("vriendfien1", { k: "geheimvoorvriendschapmeesfien-0123456789", naam: "Fien", t: 1, weg: false, host: true, since: 1794500000000 })');
    const nieuw = herlaad(a.nieuw);
    await tijd(40000);
    check('testopzet: het profiel noemt de doos', (await verhuisdOpServer(nieuw)).length === 1);
    a.oud.netwerk.uit = false;
    let dicht = true;
    luister(a.oud);
    const gewoon = a.oud.netwerk.haak;
    a.oud.netwerk.haak = function (url, o, f) { return dicht && o && o.method === 'PUT' ? Promise.reject(new TypeError('weg')) : gewoon(url, o, f); };
    const oud = herlaad(a.oud);
    await tijd(60000);
    check('zolang schrijven niet lukt, blijft ze', !isWeg(oud) && oud.get('P.xp') === 60 && oud.get('P.wins') === 1);
    check('en ze wacht met wissen', oud.get('wachtMetWissen') === true);
    dicht = false;
    await tijd(40000);
    check('daarna wijst ze naar de nieuwe app', zelfdeWijzer(oud, ['https://schaakdraak.app/'], true));
    await nieuw.ev('syncNow()');
    await wacht();
    check('en daar is alles: ' + nieuw.get('P.xp'), nieuw.get('P.xp') === 60 && nieuw.get('P.wins') === 1 && nieuw.get('P.badges.winst') === true && nieuw.get('P.friends.vriendfien1.naam') === 'Fien');
  });

  await regel('[8.26] Alles wissen in een oude kopie die nog wacht, maakt ook aan het wachten een eind', async function (check) {
    const a = await halfVerhuisd();
    a.oud.ev('bump("xp", 10)');
    a.oud.ev('wachtMetWissen = true');
    a.oud.netwerk.uit = true;
    a.oud.tik('setBtn');
    await wacht();
    a.oud.tik('setReset');
    await wacht();
    a.oud.tik('rstGo');
    await wacht();
    check('ze wacht niet meer', a.oud.get('wachtMetWissen') === false);
  });

  await regel('[8.26] schrijft de nieuwe app net over de oude kopie heen, dan schrijft de oude kopie het nog eens voor ze zich wist', async function (check) {
    const a = await halfVerhuisd();
    a.oud.netwerk.uit = true;
    a.oud.ev('bump("xp", 10)');
    const nieuw = herlaad(a.nieuw);
    await tijd(40000);
    /* de nieuwe app las het profiel, en haar schrijfactie blijft onderweg tot na die van de oude kopie */
    let laat = null;
    nieuw.netwerk.haak = function (url, o, f) {
      if (laat || !o || o.method !== 'PUT' || String(url).indexOf('/v1/profile/') < 0) return f(url, o);
      return new Promise(function (k) { laat = function () { k(f(url, o)); }; });
    };
    nieuw.ev('syncNow()');
    await wacht(100);
    a.oud.netwerk.uit = false;
    a.oud.ev('syncNow()');
    await wacht(100);
    check('testopzet: de nieuwe app schrijft nog', !!laat);
    laat();
    await tijd(60000);
    await nieuw.ev('syncNow()');
    await wacht();
    check('niets kwijt: ' + nieuw.get('P.xp'), nieuw.get('P.xp') === 60 && isWeg(a.oud));
  });

  await regel('[8.26] een zet bij een vriend die nog wacht, gaat eerst weg; zolang dat niet lukt, blijft de oude kopie, ook als ze intussen een tweede code maakte en terugnam', async function (check) {
    for (const tweede of [false, true]) {
      const wat = tweede ? 'een tweede code: ' : '';
      let w = null, dicht = false;
      const a = await halfVerhuisd(async function (oud) {
        const fien = maakApparaat('Fien');
        await wordenVrienden(oud, fien);
        for (const x of [oud, fien]) x.ev('clearTimeout(snelKijkKlok); snelKijken = function () {}');
        w = { mees: oud, fien: fien, fm: oud.get('Object.keys(P.friends)[0]'), ff: fien.get('Object.keys(P.friends)[0]') };
        w.rm = rolVan(oud, w.fm);
        await potjeMeesWit(w, 'potjeeen0001');
        await metAccount(oud);
        luister(oud, function (url) { return dicht && /\/v1\/potje/.test(url); });
      });
      dicht = true;
      await doe(a.oud, w.fm, { soort: 'zet', id: 'potjeeen0001', ply: 0, zet: 'e2e4' });
      check(wat + 'testopzet: de zet wacht', bewaard(a.oud, w.fm).rij.length === 1);
      vensterDicht(a.oud);
      if (tweede) check(wat + 'testopzet: een tweede code', !!(await verhuiscodeVan(a.oud)));
      const nieuw = herlaad(a.nieuw);
      await tijd(40000);
      await a.oud.ev('syncNow()');
      await tijd(60000);
      check(wat + 'de oude kopie blijft, met de zet', !isWeg(a.oud) && bewaard(a.oud, w.fm).rij.length === 1);
      if (tweede) {
        tikTekst(a.oud, 'Terug');
        await wacht();
        await wacht();
        check(wat + 'testopzet: Terug', !a.oud.get('VERHUIS') && !isWeg(a.oud));
      }
      dicht = false;
      await leesP(a.oud, w.fm);
      await tijd(40000);
      check(wat + 'de zet is bij Fien, en de oude kopie is leeg', (await serverStaat(w.fien, w.ff)).spel.zetten.length === 1 && isWeg(a.oud));
    }
  });

  /* Mees heeft 200 XP op schaakheld.app. Een link van Fien opende schaakdraak.app, en daar speelde Mees ook: 30 XP en Fien als vriend. */
  const tweeProfielen = async function () {
    zetDatum('2026-12-31T10:00:00');
    const held = await metAccount(opTussen('Mees'));
    held.ev('bump("xp", 200)');
    await metAccount(held);
    const fien = maakApparaat('Fien'), leeg = opNieuw(null);
    volgQR(fien);
    await fien.ev('mpHostQR()');
    await wacht();
    const link = laatsteQR(fien);
    leeg.location.hash = link.slice(link.indexOf('#'));
    const draak = herlaad(leeg);
    await wacht();
    tikTekst(draak, 'Ja, spelen! 🤝');
    await wacht();
    await wacht();
    fien.tik('mpGo');
    await wacht();
    for (const k of ['f2f3', 'e7e5', 'g2g4', 'd8h4']) await speel(draak, fien, k);
    await wacht(20000);
    for (const x of [draak, fien]) tikTekst(x, knopTeksten(x).filter(function (t) { return /vriend/i.test(t); })[0]);
    await wacht(10000);
    vensterDicht(draak);
    draak.ev('if (MP) mpVerlaat()');
    vensterDicht(draak);
    draak.ev('bump("xp", 30 - P.xp)');
    await verhuiscodeVan(held);
    held.tik('verhuisKopieer');
    await wacht();
    return { held: held, draak: draak, vriend: draak.get('Object.keys(P.friends)[0]') };
  };
  const heeft = function (app, xp, vrienden) { return app.get('P.xp') === xp && app.get('Object.keys(P.friends).length') === vrienden; };

  await regel('[8.24] een verhuiscode in een app met een eigen profiel, met de oude app op een ander apparaat: de weg die de zin noemt, brengt de XP, de vrienden en de naam in beide apps bij elkaar', async function (check) {
    const { held, draak, vriend } = await tweeProfielen();
    check('testopzet: 200 XP op schaakheld.app, 30 XP en een vriend op schaakdraak.app', heeft(held, 200, 0) && heeft(draak, 30, 1));
    draak.ev('linkEntryFlow()');
    draak.tik('linkPlak');
    await wacht();
    await wacht();
    check('de zin: ' + draak.scherm(), draak.ziet('Er verandert niets: hier blijft alles staan, en in je oude SchaakHeld ook.') &&
      draak.ziet('Staat je oude SchaakHeld op een ander apparaat? Tik daar op Terug, op ⚙️ en op 🔑 Speel op een ander apparaat, en hier op ⚙️ en op 📲 Koppel met een code. Dan komen je XP en je vrienden bij elkaar.') &&
      draak.ziet('Lukt het niet? Vraag een groot mens om hulp.') && !draak.ziet('Safari') && !draak.ziet('wissen'));
    tikTekst(draak, 'Oké');
    await wacht();
    vensterDicht(draak);
    tikTekst(held, 'Terug');
    await wacht();
    await wacht();
    vensterDicht(held);
    held.tik('setBtn');
    await wacht();
    tikTekst(held, '🔑 Speel op een ander apparaat');
    await wacht();
    await wacht();
    draak.tik('setBtn');
    await wacht();
    tikTekst(draak, '📲 Koppel met een code');
    await wacht();
    typ(draak, 'wordInp', held.get('koppelZender.woorden').split('-'));
    draak.tik('linkGo');
    await tijd(20000);
    draak.tik('linkYes');
    await wacht();
    draak.tik('linkMijn');
    await tijd(60000);
    vensterDicht(held);
    await held.ev('syncNow()');
    await tijd(30000);
    for (const [wat, app] of [['schaakheld.app', held], ['schaakdraak.app', draak]])
      check(wat + ': 230 XP, Fien en de naam (' + app.get('P.xp') + ' XP, ' + app.get('P.name') + ')', heeft(app, 230, 1) && !!app.get('P.friends[' + J(vriend) + ']') && app.get('P.name') === 'Mees');
  });

  await regel('[8.24] in een Safari-tab met een eigen profiel wijst de zin naar de app op het beginscherm; die is nog leeg en neemt met de verhuiscode alles over, en de tab houdt wat hij had', async function (check) {
    const { held, draak } = await tweeProfielen();
    await inSafari(false, async function () {
      draak.ev('linkEntryFlow()');
      draak.tik('linkPlak');
      await wacht();
      await wacht();
      check('de zin: ' + draak.scherm(), draak.ziet('Er verandert niets: hier blijft alles staan, en in je oude SchaakHeld ook.') &&
        draak.ziet('Je bent nu in Safari. Open Schaakdraak vanaf je beginscherm (zet hem daar eerst neer als hij er nog niet staat) en gebruik je verhuiscode daar.') && !draak.ziet('wissen'));
    });
    const tussen = opTussen('Lotte');
    await inSafari(false, async function () { tussen.ev('verhuisHier(' + J(held.get('VERHUIS.code')) + ')'); });
    check('op schaakheld.app noemt de zin geen naam', tussen.ziet('Open deze app vanaf je beginscherm'));
    const ios = opIOS('Lotte');
    await inSafari(false, async function () { ios.ev('verhuisHier(' + J(held.get('VERHUIS.code')) + ')'); });
    check('de iOS-app is geen Safari', ios.ziet('Er verandert niets') && !ios.ziet('Safari'));
    await inSafari(true, async function () {
      const scherm = opNieuw(null);
      await plakIn(scherm);
      await tijd(60000);
      check('de app op het beginscherm heeft alles', heeft(scherm, 200, 0) && scherm.get('P.name') === 'Mees');
    });
    check('de tab houdt wat hij had', heeft(draak, 30, 1));
    check('de oude kopie wijst naar schaakdraak.app', zelfdeWijzer(held, ['https://schaakdraak.app/'], true));
  });

  await regel('[8.24] twee apps met elk een profiel op één apparaat, waar er maar een tegelijk wakker is: de weg van de zin lukt dan niet, maar geen van beide verliest iets, ook niet met de verhuiscode erna, en geen scherm noemt wissen', async function (check) {
    const { held, draak } = await tweeProfielen();
    draak.ev('linkEntryFlow()');
    draak.tik('linkPlak');
    await wacht();
    await wacht();
    const gezien = [draak.scherm()];
    tikTekst(draak, 'Oké');
    await wacht();
    vensterDicht(draak);
    check('de verhuiscode verandert niets', heeft(draak, 30, 1) && heeft(held, 200, 0) && !!held.get('VERHUIS'));
    tikTekst(held, 'Terug');
    await wacht();
    await wacht();
    vensterDicht(held);
    held.tik('setBtn');
    await wacht();
    tikTekst(held, '🔑 Speel op een ander apparaat');
    await wacht();
    await wacht();
    const woorden = held.get('koppelZender.woorden').split('-');
    /* iOS zet de app stil zodra de andere in beeld komt */
    for (const s of held.leven.sockets) s.close();
    held.ev('clearTimeout(koppelZender.timer)');
    held.netwerk.uit = true;
    draak.tik('setBtn');
    await wacht();
    tikTekst(draak, '📲 Koppel met een code');
    await wacht();
    typ(draak, 'wordInp', woorden);
    draak.tik('linkGo');
    await tijd(40000);
    gezien.push(draak.scherm());
    check('koppelen lukt niet, en de app zegt het: ' + gezien[1], /Dat lukte niet/.test(gezien[1]));
    check('geen van beide verliest iets (' + [draak, held].map(function (x) { return x.get('P.xp + " XP, " + Object.keys(P.friends).length + " vrienden"'); }).join('; ') + ')', heeft(draak, 30, 1) && heeft(held, 200, 0) && held.get('P.name') === 'Mees');
    check('geen scherm noemt wissen', !gezien.some(function (t) { return /wissen/i.test(t); }));
    held.netwerk.uit = false;
    vensterDicht(held);
    const code = await verhuiscodeVan(held);
    check('en de oude app kan nog steeds verhuizen', !!code && !!(await doosOpServer(held, code)));
  });

  await regel('[8.19] de app op schaakheld.app die gisteren zelf het eigen adres was: Thuis met de kaart en alles wat er stond, een link die ze deelt gaat naar schaakdraak.app, en zonder verhuizen speelt ze gewoon verder', async function (check) {
    zetDatum('2026-12-31T10:00:00');
    const oud = await metAccount(opOud('Mees'));
    oud.ev('bump("xp", 60)');
    const code = await verhuiscodeVan(oud);
    const held = opTussen(null);
    volgQR(oud);
    await scanIn(held, 'https://schaakheld.app/#SHMOVE1:' + code);
    await tijd(30000);
    const xp = held.get('P.xp');
    const weer = herlaad(held);
    await wacht();
    vensterDicht(weer);
    check('Thuis met de kaart, en de XP', opThuis(weer) && zichtbaar(weer, 'verhuisKaart') && weer.get('P.xp') === xp && xp >= 60);
    check('Tegen Turbo is te tikken', tikbaar(weer, weer.el('spelTurbo')) === '');
    volgQR(weer);
    await weer.ev('mpHostQR()');
    await wacht();
    check('de speellink gaat naar schaakdraak.app: ' + laatsteQR(weer), /^https:\/\/schaakdraak\.app\/#SHPLAY2:/.test(laatsteQR(weer)));
    weer.ev('mpVerlaat(); closeModal()');
    weer.ev('bump("xp", 5)');
    await tijd(30000);
    check('verder spelen synct nog', weer.get('P.xp') === xp + 5 && !weer.opslag.getItem('schaakheld-verhuisd'));
  });

  await regel('[8.20] een speellink en een koppellink op een ouder adres: een kopie die nog niet verhuisde doet ermee wat ze altijd deed', async function (check) {
    for (const [wat, maak] of [['evert.lammerts.online', opOud], ['schaakheld.app', opTussen]]) {
      const gastheer = opNieuw('Fien');
      volgQR(gastheer);
      await gastheer.ev('mpHostQR()');
      await wacht();
      const link = laatsteQR(gastheer);
      check(wat + ': testopzet: de link wijst naar schaakdraak.app', link.indexOf('https://schaakdraak.app/#SHPLAY2:') === 0);
      const speler = maak('Mees');
      speler.location.hash = link.slice(link.indexOf('#'));
      const gast = herlaad(speler);
      await wacht();
      check(wat + ': de speellink vraagt Meespelen', gast.ziet('Meespelen?'));
      tikTekst(gast, 'Ja, spelen! 🤝');
      await wacht();
      await wacht();
      check(wat + ': ze zitten samen in de kamer', gast.get('!!MP && MP.room') === gastheer.get('!!MP && MP.room') && !!gastheer.get('MP && MP.peerName'));
      const bron = await metAccount(opNieuw('Lotte'));
      await bron.ev('linkShareFlow()');
      await wacht();
      const koppel = bron.get('koppelZender.qr');
      const leeg = maak(null);
      leeg.location.hash = koppel.slice(koppel.indexOf('#'));
      const tweede = herlaad(leeg);
      await wacht();
      await wacht();
      check(wat + ': de koppellink vindt het profiel', tweede.ziet('Profiel gevonden!') && /Lotte/.test(tweede.scherm()));
      tweede.tik('linkYes');
      await wacht();
      check(wat + ': en koppelt', tweede.get('ACC && ACC.id') === bron.get('ACC.id') && zichtbaar(tweede, 'verhuisKaart'));
    }
  });

  await regel('[8.21] een nieuwe link op een apparaat waar schaakdraak.app nog leeg is: het kind kan meespelen zonder profiel, en wat er op schaakheld.app staat blijft', async function (check) {
    const held = opTussen('Mees'), voor = J(eigenSleutels(held)), fien = opNieuw('Fien');
    volgQR(fien);
    await fien.ev('mpHostQR()');
    await wacht();
    const link = laatsteQR(fien), leeg = opNieuw(null);
    leeg.location.hash = link.slice(link.indexOf('#'));
    const draak = herlaad(leeg);
    await wacht();
    check('Meespelen, zonder eerst een naam te vragen', draak.ziet('Meespelen?') && !draak.get('P.name'));
    tikTekst(draak, 'Ja, spelen! 🤝');
    await wacht();
    await wacht();
    check('samen in de kamer', !!draak.get('MP && MP.room') && draak.get('MP.room') === fien.get('MP.room'));
    check('schaakheld.app verandert niet', J(eigenSleutels(held)) === voor);
  });

  await regel('[8.22] een apparaat met de vorige naam van de server en een met de nieuwe delen één server: een kamer, een koppelcode, het profiel en een verhuisdoos', async function (check) {
    const VORIG = 'https://schaak.bottledbits.com', NU = 'https://api.schaakdraak.app';
    const metVorige = function (maak, naam) {
      const o = maakOpslag();
      o.setItem('schaakheld-server', VORIG);
      return maak(naam, { opslag: o });
    };
    /* de namen waar dit apparaat om vroeg, met fetch en met een lijn naar de relay */
    const namen = function (app) {
      const log = [];
      app.netwerk.haak = function (url, o, f) { log.push(String(url).replace(/^(https?:\/\/[^/]+).*$/, '$1')); return f(url, o); };
      return function () {
        const uit = log.concat(app.leven.sockets.map(function (s) { return String(s.url).replace(/^ws/, 'http').replace(/^(https?:\/\/[^/]+).*$/, '$1'); }));
        return Object.keys(uit.reduce(function (m, n) { m[n] = 1; return m; }, {})).join(', ');
      };
    };
    const mees = metVorige(opTussen, 'Mees'), fien = opNieuw('Fien'), nm = namen(mees), nf = namen(fien);
    check('de app kiest zelf ' + NU, fien.get('SYNC_URL') === NU && mees.get('SYNC_URL') === VORIG);
    await samenSpelen(mees, fien);
    for (const key of ['e2e4', 'e7e5', 'g1f3']) await speel(mees, fien, key);
    check('samen in een kamer, met dezelfde stand', mees.fen() === fien.fen() && mees.get('session.S.hist.length') === 3);
    check('Mees gebruikte alleen de vorige naam (' + nm() + '), Fien alleen de nieuwe (' + nf() + ')', nm() === VORIG && nf() === NU);
    for (const x of [mees, fien]) { x.ev('if (MP) mpVerlaat()'); vensterDicht(x); }
    await metAccount(mees);
    await mees.ev('linkShareFlow()');
    await wacht();
    const qr = mees.get('koppelZender.qr'), tweede = opNieuw(null);
    tweede.location.hash = qr.slice(qr.indexOf('#'));
    const gekoppeld = herlaad(tweede);
    await wacht();
    await wacht();
    gekoppeld.tik('linkYes');
    await wacht();
    gekoppeld.ev('bump("xp", 40)');
    await metAccount(gekoppeld);
    vensterDicht(mees);
    await metAccount(mees);
    check('gekoppeld over de twee namen, met hetzelfde profiel', gekoppeld.get('SYNC_URL') === NU && gekoppeld.get('ACC && ACC.id') === mees.get('ACC.id') && mees.get('P.xp') === gekoppeld.get('P.xp') && mees.get('P.xp') >= 40);
    vensterDicht(mees);
    const code = await verhuiscodeVan(mees), xp = mees.get('P.xp');
    const nieuw = opNieuw(null);
    await scanIn(nieuw, 'https://schaakdraak.app/#SHMOVE1:' + code);
    await tijd(30000);
    check('een doos onder de vorige naam gaat open onder de nieuwe', nieuw.get('P.name') === 'Mees' && nieuw.get('P.xp') === xp && nieuw.get('SYNC_URL') === NU);
  });

  await regel('[8.3] het grootste apparaat dat de app maakt, past in één doos en verhuist: de nieuwe app krijgt elke sleutel', async function (check) {
    const uit = await grootsteApparaat();
    check('één doos van hoogstens 4 MiB, en hij is ' + uit.grootte + ' bytes', uit.grootte > 0 && uit.grootte <= 4 << 20);
    check('de nieuwe app heeft elke sleutel: ' + uit.mist.join(', '), uit.mist.length === 0);
  });

  /* Het grootste apparaat dat de app maakt: elke voorraad op zijn grens, met potjes van tachtig zetten en echte kosten.
     Eén keer gebouwd en gemeten; de uitkomst staat in de uitvoer van de suite. */
  async function grootsteApparaat() {
    if (gemeten) return gemeten;
    zetDatum('2026-12-31T10:00:00');
    const w = await meesEnFien(), mees = w.mees;
    await potjeMeesWit(w, 'potjeeen0001');
    await zetten(w, 'potjeeen0001', RUSTIG, 0, 20);
    const paar = mees.get('JSON.parse(localStorage.getItem("schaakheld-paar"))')[w.fm];
    /* een potje van 160 halve zetten zonder einde, met de kosten van elke zet van het kind */
    const lang = mees.ev('(function () { var S = newGame(), moves = [], kosten = {}, zaad = 7;' +
      ' for (var p = 0; p < 160; p++) { var ms = legalMoves(S).filter(function (m) { makeMove(S, m); var uit = gameStatus(S).over; unmakeMove(S); return !uit; });' +
      ' zaad = (zaad * 1103515245 + 12345) & 0x7fffffff; var m = ms[zaad % ms.length];' +
      ' if (p % 2 === 0) { var r = moveCost(S, m, 2000); if (r) kosten[p] = kostVan(r); } makeMove(S, m); moves.push(moveKey(m)); }' +
      ' return { moves: moves, kosten: kosten }; })()');
    const hoe = lang.moves.filter(function (_, i) { return i % 2; }).map(function () { return 'zoek'; });
    const games = {};
    for (let st = 1; st <= 21; st++) games[mees.get('sterkteSleutel(' + st + ')')] = { level: mees.get('merkVan(' + st + ')'), stap: st, moves: lang.moves, tips: 0,
      drawAsked: null, started: Date.now() - st * VH_UUR, patXP: 0, herhaalGezegd: null, hoe: hoe, maat: 1, kosten: lang.kosten, updated: Date.now() - st * 60000 };
    const klaar = [];
    for (let i = 0; i < 10; i++) klaar.push({ started: Date.now() - (30 + i) * VH_UUR, stap: 11, moves: lang.moves, uitslag: 'verloren', reden: 'opgave',
      eind: Date.now() - (29 + i) * VH_UUR, hoe: hoe, maat: 1, kosten: lang.kosten });
    const stellingen = mees.get('(function () { var S = newGame(), uit = [], zaad = 3;' +
      ' while (uit.length < 30) { var ms = legalMoves(S); zaad = (zaad * 1103515245 + 12345) & 0x7fffffff;' +
      ' if (S.turn === "w" && ms.length > 1 && S.ep < 0 && !inCheck(S)) uit.push({ fen: positionKey(S), zet: moveKey(ms[0]), best: moveKey(ms[1]), punten: 4, fase: 1 + uit.length % 3, dag: "2026-12-31" });' +
      ' var m = ms[zaad % ms.length]; makeMove(S, m); if (gameStatus(S).over) S = newGame(); } return uit; })()');
    /* het profiel op zijn grenzen: vierhonderd regels in de vorm-log en vierenzestig vrienden */
    mees.ev('(function () { for (var i = 0; i < 400; i++) logResult(DRILL_KINDS[i % 5], 0.5, 20000 + i, i % 4);' +
      ' for (var v = 0; v < 63; v++) setFriend("vriendnummer" + v, { k: "geheimvoorvriend" + v + "-" + "x".repeat(30), naam: "Vriend" + v, weg: false, host: v % 2 === 0, since: 1794500000000 + v }); })()');
    const paren = {};
    paren[w.fm] = paar;
    for (let v = 0; v < 63; v++) paren['vriendnummer' + v] = paar;
    mees.opslag.setItem('schaakheld-potje', J({ v: 2, games: games }));
    mees.opslag.setItem('schaakheld-klaar', J({ v: 1, potjes: klaar }));
    mees.opslag.setItem('schaakheld-herkansing', J({ v: 1, stellingen: stellingen }));
    mees.opslag.setItem('schaakheld-paar', J(paren));
    const code = await verhuiscodeVan(mees);
    const voor = eigenSleutels(mees), doos = await doosOpServer(mees, code), grootte = doos ? doos.b.blob.length : 0;
    print('verhuizen: het grootste apparaat bewaart ' + Object.keys(voor).map(function (k) { return k + ' ' + voor[k].length; }).join(', ') +
      '; de doos is ' + grootte + ' bytes');
    mees.tik('verhuisKopieer');
    await wacht();
    stopApparaat(mees);
    const nieuw = opNieuw(null);
    let bijStart = null;
    const herlaadEcht = nieuw.location.reload;
    nieuw.location.reload = function () { bijStart = eigenSleutels(nieuw); herlaadEcht(); };
    await plakIn(nieuw);
    const mist = Object.keys(voor).filter(function (k) { return k !== 'schaakheld-verhuis' && (!bijStart || bijStart[k] !== voor[k]); });
    gemeten = { grootte: grootte, mist: mist };
    return gemeten;
  }
}
