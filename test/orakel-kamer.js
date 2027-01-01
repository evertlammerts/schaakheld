/* Orakel, tweeapparatentests voor de sleutel van een kamer. Twee apparaten praten in een kamer alleen onder een sleutel
   uit een uitwisseling die de relay niet kan afmaken zonder een geheim dat hij nooit ziet; elk bericht daarna is
   verzegeld, en een vriendschap komt alleen uit die sleutel. De nep-relay kan per test vijandig zijn
   (__server.relay en __server.lever in test/dom-shim.js): berichten tegenhouden, vervangen, opnieuw of in een andere
   volgorde afleveren, of zijn eigen sleutels ertussen zetten. Gebruikt test/harnas.js, de tweeapparatensuite (scanQR,
   samenSpelen, speel, typ) en test/orakel-twee.js (wordenVrienden, nodigUit). De wiskunde zelf, met echte Web Crypto,
   staat in test/kamersleutel.mjs. */

var K_FOUT = 'Jullie apparaten konden niet veilig verbinden.';
var K_OUD = 'Je maatje heeft een oudere versie van de app. Zet de app bij je maatje op de nieuwste versie, dan kunnen jullie samen spelen.';
var K_AL = 'Deze woorden zijn al gebruikt.';
var K_ZELFDE = 'Dat eerste woord heb jij ook.';
var K_BIJGEWERKT = 'Jullie potje samen kan niet verder, want Schaakdraak is bijgewerkt. Begin samen een nieuw potje!';
/* een kant die een goede tag kreeg, weet niet wat er bij de ander misging: voor hem kwam zijn maatje niet */
var K_NIET_GEKOMEN = 'Je maatje is er nu even niet';

/* de klok in stapjes vooruit, zodat elk bericht zijn beloftes afmaakt voor een timer van later afgaat, zoals op een echt apparaat */
async function kTijd(ms) { await zagOoit(function () { return false; }, ms); }
function kVraagOpKaart(x) { return /wil vrienden worden/.test(tekstVan(x, 'eindkaart')) && kanTikken(x, 'Ja, vrienden'); }
function kSoort(data) { try { return JSON.parse(data).t; } catch (e) { return null; } }
/* een bericht zoals de relay het kan lezen: de velden in base64 als hun bytes, want in base64 staat een woord soms toevallig */
function kLeesbaar(app, data) {
  let m = null;
  try { m = JSON.parse(data); } catch (e) { return data; }
  if (!m || typeof m !== 'object') return data;
  const K = kFuncties(app), kaal = {}, bytes = [];
  for (const k in m) {
    const b = ['pub', 'nonce', 'tag', 'd', 'deel'].indexOf(k) >= 0 && typeof m[k] === 'string' ? K.b64urlBytes(m[k]) : null;
    if (b) { kaal[k] = ''; bytes.push(String.fromCharCode.apply(null, Array.from(b))); } else kaal[k] = m[k];
  }
  return JSON.stringify(kaal) + '\n' + bytes.join('\n');
}
function kGastheer(app) { const rm = __server.wsrooms[app.get('MP.room')]; return rm ? rm.order[0] : null; }
function kIsGast(van) { return __server.wsrooms[van._room].order[1] === van._seat; }
function kSocket(room, seat) { const rm = __server.wsrooms[room]; return rm ? rm.seats[seat] : null; }
/* hoe vaak de app van dit kind een "kijk" van de ander aannam, vanaf nu */
function kTelKijk(x) {
  const n = '__kijk' + x.naam;
  x.ev('globalThis.' + n + ' = 0; var __kmk = mpMsg; mpMsg = function (m) { if (m && m.t === "kijk") globalThis.' + n + '++; return __kmk(m); }');
  return function () { return globalThis[n]; };
}
function kGeheimen(x) { return x.get('Object.keys(P.friends).filter(function (k) { return !P.friends[k].weg; }).map(function (k) { return P.friends[k].k; }).join()'); }
/* de functies van het blok van de sleutel, uit een apparaat: zo rekent een test met dezelfde code als de app */
function kFuncties(app) {
  return app.get('({ kamerBegin: kamerBegin, kamerIsk: kamerIsk, kamerTag: kamerTag, kamerZegels: kamerZegels, kamerDicht: kamerDicht,' +
    ' kamerOpen: kamerOpen, kamerVriend: kamerVriend, b64url: b64url, b64urlBytes: b64urlBytes, kpSid: kpSid, kpBegin: kpBegin, kpSleutels: kpSleutels })');
}
async function kEerste(app) {
  const K = kFuncties(app), e = await K.kamerBegin();
  return JSON.stringify({ t: 'sleutel', pub: K.b64url(e.pub), nonce: K.b64url(e.nonce) });
}
/* wat de ander verzegeld stuurde, geopend met de sleutel van wie het kreeg: {s, n, m} of null */
async function kOpen(ontvanger, data) {
  const K = kFuncties(ontvanger), z = await ontvanger.get('MP.zegels');
  let m = null;
  try { m = JSON.parse(data); } catch (e) { return null; }
  const t = m && m.t === 'dicht' && typeof m.d === 'string' ? await K.kamerOpen(z.in, K.b64urlBytes(m.d)) : null;
  return t ? JSON.parse(t) : null;
}
/* een kind dat een speellink opent die een andere app maakte */
function kOpenLink(app, hash) {
  app.location.hash = hash;
  return app.ev('checkPlayFragment()');
}

/* een haak zegt wat aankomt: undefined laat het bericht door, null houdt het tegen, een tekst of een lijst teksten
   komt ervoor in de plaats; zonder een ander aan de overkant komt er niets aan */
function zetRelay(haak) {
  __server.relay = function (data, van, stuur, naar) {
    if (!naar) return;
    const uit = haak(data, van, naar);
    for (const d of uit === undefined ? [data] : uit === null ? [] : [].concat(uit)) stuur(d);
  };
}
/* De relay zet zijn eigen sleutels tussen de twee kanten. Elke kant krijgt meteen na zijn eerste bericht een eerste
   bericht van de relay terug, een tag die de relay uitrekent zonder het geheim van de route (raad, leeg als hij niets
   weet), en een verzegeld hallo van Boef. Een eerste bericht zonder publieke sleutel is dat van een speelcode: dan
   doet de relay CPace met zijn gok voor het wachtwoord (st.woorden) in het kanaal van de speelcodes, tegen elke kant
   in de andere rol. Wat een kant daarna verzegelt, probeert de relay te openen. Met alleenWoorden laat hij een eerste
   bericht met een publieke sleutel door. */
function relayErtussen(app, raad, woorden, alleenWoorden) {
  const K = kFuncties(app), st = { gelezen: [], kanten: {}, woorden: woorden };
  const boef = { s: 1, n: 0, m: { t: 'hallo', naam: 'Boef', bewijzen: [], sessie: 1, vr: { sessie: 1, wil: 0, nee: 0, zag: 0, voor: null }, staten: true } };
  zetRelay(function (data, van) {
    let m = null;
    try { m = JSON.parse(data); } catch (e) { return undefined; }
    if (!m || typeof m !== 'object') return undefined;
    const kant = st.kanten[van._seat] || (st.kanten[van._seat] = { r: K.kamerBegin() });
    if (m.t === 'sleutel' && typeof m.pub !== 'string') {
      if (kant.cp) return null;
      const gastheer = __server.wsrooms[van._room].order[0] === van._seat;
      kant.cp = (async function () {
        const r = await kant.r, hun = K.b64urlBytes(m.nonce);
        __server.lever(van, JSON.stringify({ t: 'sleutel', nonce: K.b64url(r.nonce) }));
        const sid = gastheer ? K.kpSid(van._room, r.nonce, hun) : K.kpSid(van._room, hun, r.nonce);
        const eigen = await K.kpBegin(st.woorden, sid, 'speel-woorden');
        __server.lever(van, JSON.stringify({ t: 'deel', deel: K.b64url(eigen.deel) }));
        return { sid, eigen, relayGastheer: !gastheer };
      })();
      return null;
    }
    if (m.t === 'deel' && kant.cp) {
      (async function () {
        const cp = await kant.cp, sl = await K.kpSleutels(cp.eigen, K.b64urlBytes(m.deel), !cp.relayGastheer, cp.sid, 'speel-woorden');
        if (!sl) return;
        kant.zegels = await K.kamerZegels(sl.isk, cp.relayGastheer);
        __server.lever(van, JSON.stringify({ t: 'bevestig', tag: K.b64url(await K.kamerTag(sl.isk, cp.relayGastheer)) }));
        __server.lever(van, JSON.stringify({ t: 'dicht', d: K.b64url(await K.kamerDicht(kant.zegels.uit, JSON.stringify(boef))) }));
      })();
      return null;
    }
    if (m.t === 'sleutel' && alleenWoorden) return undefined;
    if (m.t === 'sleutel') {
      const gastheer = __server.wsrooms[van._room].order[0] === van._seat;
      (async function () {
        const r = await kant.r;
        __server.lever(van, JSON.stringify({ t: 'sleutel', pub: K.b64url(r.pub), nonce: K.b64url(r.nonce) }));
        const hun = { pub: K.b64urlBytes(m.pub), nonce: K.b64urlBytes(m.nonce) };
        kant.isk = await K.kamerIsk(r.kp, van._room, !gastheer, { pub: r.pub, nonce: r.nonce }, hun, raad || new Uint8Array(0));
        kant.zegels = await K.kamerZegels(kant.isk, !gastheer);
        __server.lever(van, JSON.stringify({ t: 'bevestig', tag: K.b64url(await K.kamerTag(kant.isk, !gastheer)) }));
        __server.lever(van, JSON.stringify({ t: 'dicht', d: K.b64url(await K.kamerDicht(kant.zegels.uit, JSON.stringify(boef))) }));
      })();
      return null;
    }
    if (m.t === 'bevestig') return null;
    if (m.t === 'dicht') {
      (async function () {
        if (!kant.zegels) return;
        const t = await K.kamerOpen(kant.zegels.in, K.b64urlBytes(m.d));
        if (t) st.gelezen.push(t);
      })();
      return null;
    }
    return undefined;
  });
  return st;
}
/* wat beide kinderen na een relay ertussen zien en hebben */
function kNaRelay(check, a, b, st, vriendenVoor) {
  check('de relay las niets (' + st.gelezen.length + ' berichten)', st.gelezen.length === 0);
  check('niemand zag Boef', !/Boef/.test(zegt(a) + zegt(b)) && a.get('!MP || MP.peerName !== "Boef"') && b.get('!MP || MP.peerName !== "Boef"'));
  check('geen potje', a.get('!session') && b.get('!session'));
  check('geen nieuwe vriend', kGeheimen(a) === (vriendenVoor ? vriendenVoor[0] : '') && kGeheimen(b) === (vriendenVoor ? vriendenVoor[1] : ''));
  check('beide stopten de kamer (' + a.get('!!MP') + ', ' + b.get('!!MP') + ')', a.get('MP === null') && b.get('MP === null'));
  check('beide kinderen lezen dat verbinden niet veilig lukte (' + a.scherm() + ' | ' + b.scherm() + ')', a.ziet(K_FOUT) && b.ziet(K_FOUT));
}

/* a maakt een speellink, b scant hem en zegt ja */
async function kLink(a, b) {
  await a.ev('mpHostQR()');
  await wacht();
  scanQR(a, b);
  await wacht();
  b.tik('mpJa');
}
/* Fien en Daan zijn vrienden en Daan heeft ook een iPad; Fien nodigt uit, Daan zit met zijn telefoon in de kamer, en de
   iPad heeft de uitnodiging ook */
async function kOvername() {
  const a = maakApparaat('Fien'), b = maakApparaat('Daan');
  const fid = await wordenVrienden(a, b);
  a.ev('mpVerlaat()');
  b.ev('mpVerlaat()');
  await wacht();
  const ipad = await tweedeApparaat(b);
  await wacht();
  await nodigUit(a);
  await b.ev('friendPoll()');
  await ipad.ev('friendPoll()');
  await wacht();
  b.tik('invJa');
  await wacht();
  return { a, b, ipad, fid };
}
/* de relay houdt het eerste bericht en de tag van de gastheer tegen zolang st.houd waar is */
function kHoudGastheer(a) {
  const zetelA = a.get('MP.seat'), st = { houd: true, weg: 0 };
  zetRelay(function (data, van) {
    if (!st.houd || van._seat !== zetelA || (kSoort(data) !== 'sleutel' && kSoort(data) !== 'bevestig')) return undefined;
    st.weg++;
    return null;
  });
  return st;
}
/* een kamer met een speellink waarin beide kinderen het verbonden-venster zien */
async function kVerbonden() {
  const a = maakApparaat('Fien'), b = maakApparaat('Daan');
  await kLink(a, b);
  await wacht();
  return { a, b };
}
/* Fien en Daan zijn vrienden, Fien nodigt Daan uit, en ze doen elk een zet in de kamer van de uitnodiging */
async function kUitnodigingPotje() {
  const a = maakApparaat('Fien'), b = maakApparaat('Daan');
  const fid = await wordenVrienden(a, b);
  a.ev('mpVerlaat()');
  b.ev('mpVerlaat()');
  await wacht();
  await nodigUit(a);
  await b.ev('friendPoll()');
  await wacht();
  b.tik('invJa');
  await wacht();
  a.tik('mpGo');
  await wacht();
  await speel(a, b, 'e2e4');
  await speel(a, b, 'e7e5');
  return { a, b, fid };
}
/* een potje via een speellink met een zet van elk */
async function kPotje() {
  const a = maakApparaat('Fien'), b = maakApparaat('Daan');
  await samenSpelen(a, b);
  await speel(a, b, 'e2e4');
  await speel(a, b, 'e7e5');
  return { a, b };
}
async function kTerug(x) {
  const y = herlaad(x);
  await wacht();
  if (y.el('verderKaart')) { y.tik('verderKaart'); await wacht(); }
  return y;
}
function kEigenWoorden(app) { const m = app.modal().match(/Jouw woorden: <b>1 ([a-z]+) &nbsp; 2 ([a-z]+)<\/b>/); return m ? [m[1], m[2]] : null; }
/* beide kinderen openen de speelcode en typen de woorden van de ander */
async function kWoordenTypen(a, b) {
  a.ev('mpWordFlow()');
  b.ev('mpWordFlow()');
  await wacht();
  const wa = kEigenWoorden(a), wb = kEigenWoorden(b);
  typ(a, 'mpInp', wb);
  typ(b, 'mpInp', wa);
  return { wa, wb };
}
async function kWoordenVerbind(a, b) {
  a.tik('mpKoppel');
  b.tik('mpKoppel');
  for (let i = 0; i < 8 && !(a.get('!!MP') && b.get('!!MP')); i++) await wacht(5000);
  for (let i = 0; i < 20 && !(a.ziet('Verbonden met') && b.ziet('Verbonden met')); i++) await kTijd(500);
}
async function kWoorden(a, b) {
  const w = await kWoordenTypen(a, b);
  await kWoordenVerbind(a, b);
  return w;
}
/* het wachtwoord van een speelcode: de twee tweede woorden, in de volgorde van de codes van de eerste woorden */
async function kWachtwoord(app, wa, wb) {
  const c = await app.ev('Promise.all([lookupCode("SHPLAY2-zoek:", ' + JSON.stringify(wa[0]) + '), lookupCode("SHPLAY2-zoek:", ' + JSON.stringify(wb[0]) + ')])');
  return (c[0] < c[1] ? [wa[1], wb[1]] : [wb[1], wa[1]]).join('-');
}
/* de eigen woorden van een apparaat uit een vaste rij nummers, zoals het toeval ze ook kan geven; daarna weer echt */
function kVasteWoorden(app, nummers) {
  app.ev('(function () { var echt = randBytes, rij = ' + JSON.stringify(nummers) + '; randBytes = function (k) { return k === 2 && rij.length ? new Uint8Array([0, rij.shift()]) : echt(k); }; })()');
}

async function orakelKamer() {
  /* ================= [K1] de relay ertussen, op elke route ================= */

  await regel('[K1] een relay die zijn eigen sleutels tussen een speellink zet: de tags falen, er komt geen potje, geen vriend en geen bericht van hem aan, en beide kinderen horen het', async function (check) {
    const a = maakApparaat('Fien'), b = maakApparaat('Daan');
    const st = relayErtussen(a);
    try {
      await a.ev('mpHostQR()');
      await wacht();
      scanQR(a, b);
      await wacht();
      b.tik('mpJa');
      await kTijd(40000);
      kNaRelay(check, a, b, st);
    } finally { __server.relay = null; }
  });

  await regel('[K1] een relay die zijn eigen sleutels tussen een uitnodiging zet: de tags falen, er komt geen potje en geen bericht van hem aan, en beide kinderen horen het', async function (check) {
    const a = maakApparaat('Fien'), b = maakApparaat('Daan');
    await wordenVrienden(a, b);
    a.ev('mpVerlaat()');
    b.ev('mpVerlaat()');
    await wacht();
    const voor = [kGeheimen(a), kGeheimen(b)];
    check('testopzet: vrienden', !!voor[0] && voor[0] === voor[1]);
    const st = relayErtussen(a);
    try {
      await nodigUit(a);
      await b.ev('friendPoll()');
      await wacht();
      check('testopzet: Daan krijgt de uitnodiging', kanTikken(b, 'Ja') || !!b.el('invJa'));
      b.tik('invJa');
      await kTijd(40000);
      kNaRelay(check, a, b, st, voor);
    } finally { __server.relay = null; }
  });

  await regel('[K1] de relay verandert alleen de tag van de gast en laat verder alles door: de kamer stopt aan beide kanten, en de gastheer leest dat verbinden niet veilig lukte', async function (check) {
    const a = maakApparaat('Fien'), b = maakApparaat('Daan'), K = kFuncties(a);
    let gedaan = false;
    zetRelay(function (data, van) {
      if (gedaan || kSoort(data) !== 'bevestig' || !kIsGast(van)) return undefined;
      gedaan = true;
      const t = K.b64urlBytes(JSON.parse(data).tag);
      t[0] ^= 1;
      return JSON.stringify({ t: 'bevestig', tag: K.b64url(t) });
    });
    try {
      await kLink(a, b);
      await kTijd(40000);
      check('testopzet: de relay veranderde de tag', gedaan);
      check('geen potje en geen kamer (' + a.get('!!MP') + ', ' + b.get('!!MP') + ')', a.get('MP === null && !session') && b.get('MP === null && !session'));
      check('de gastheer leest dat verbinden niet veilig lukte (' + a.scherm() + ')', a.ziet(K_FOUT));
      check('de gast leest dat het niet lukte of dat zijn maatje niet kwam (' + b.scherm() + ')', b.ziet(K_FOUT) || b.ziet(K_NIET_GEKOMEN));
    } finally { __server.relay = null; }
  });

  /* zonder het geheim van de route zou de sleutel alleen uit ECDH komen, en die kan een relay ertussen afmaken */
  await regel('[K1] een speellink of uitnodiging zonder zijn geheim geeft geen sleutel: missen beide kanten het geheim van de link, dan stopt de kamer toch', async function (check) {
    const a = maakApparaat('Fien'), b = maakApparaat('Daan');
    const geheim = function (route) {
      return a.ev('kamerGeheim({ route: ' + JSON.stringify(route) + ' }).then(function () { return "een geheim"; }, function () { return "geweigerd"; })');
    };
    check('een link zonder de bytes', await geheim({ soort: 'link' }) === 'geweigerd');
    check('een uitnodiging van een vriend die dit apparaat niet kent', await geheim({ soort: 'uitnodiging', fid: 'abcdefabcdefabcd' }) === 'geweigerd');
    await a.ev('mpHostQR()');
    await wacht();
    scanQR(a, b);
    a.ev('delete MP.route.geheim');
    await wacht();
    b.tik('mpJa');
    b.ev('delete MP.route.geheim');
    await kTijd(40000);
    check('geen potje en geen kamer (' + a.get('!!MP') + ', ' + b.get('!!MP') + ')', a.get('MP === null && !session') && b.get('MP === null && !session'));
    check('beide kinderen lezen dat verbinden niet veilig lukte (' + a.scherm() + ' | ' + b.scherm() + ')', a.ziet(K_FOUT) && b.ziet(K_FOUT));
  });

  /* de woorden van een speelcode zijn het wachtwoord van een uitwisseling die de relay niet kan afmaken; die komt pas
     met de functies van de uitwisseling over woorden (CPace) */
  /* de relay is ook de server: hij kent de eerste woorden en raadt de tweede, hier fout */
  await regel('[K1] een relay die zijn eigen sleutels tussen een speelcode zet, zonder de tweede woorden: de uitwisseling faalt, er komt geen potje, geen vriend en geen bericht van hem aan, en beide kinderen krijgen nieuwe woorden met de zin', async function (check) {
    const a = maakApparaat('Fien'), b = maakApparaat('Daan');
    const st = relayErtussen(a, null, null);
    try {
      const { wa, wb } = await kWoordenTypen(a, b);
      const echt = (await kWachtwoord(a, wa, wb)).split('-');
      st.woorden = a.get('WOORDEN').filter(function (w) { return echt.indexOf(w) < 0; }).slice(0, 2).join('-');
      await kWoordenVerbind(a, b);
      await kTijd(40000);
      kNaRelay(check, a, b, st);
      const na = [kEigenWoorden(a), kEigenWoorden(b)];
      check('beide kinderen hebben nieuwe woorden (' + na.join(' | ') + ')', !!na[0] && !!na[1] && na[0].join() !== wa.join() && na[1].join() !== wb.join());
    } finally { __server.relay = null; }
  });

  await regel('[K1] een speelcode koppelt op het eerste woord van elk kind: de server krijgt alleen de codes van die twee woorden', async function (check) {
    const a = maakApparaat('Fien'), b = maakApparaat('Daan'), verzoeken = [];
    for (const x of [a, b]) {
      x.netwerk.haak = function (url, o, f) {
        if (/\/v1\/pair$/.test(url)) verzoeken.push({ van: x, body: JSON.parse(o.body) });
        return f(url, o);
      };
    }
    try {
      const { wa, wb } = await kWoordenTypen(a, b);
      await kWoordenVerbind(a, b);
      check('testopzet: verbonden', a.ziet('Verbonden met Daan') && b.ziet('Verbonden met Fien'));
      const ca = await a.ev('lookupCode("SHPLAY2-zoek:", ' + JSON.stringify(wa[0]) + ')'), cb = await a.ev('lookupCode("SHPLAY2-zoek:", ' + JSON.stringify(wb[0]) + ')');
      check('elk verzoek noemt de eigen code en die van de ander, elk uit het eerste woord (' + verzoeken.length + ' verzoeken)', verzoeken.length >= 2 &&
        verzoeken.every(function (v) { return v.van === a ? v.body.mine === ca && v.body.theirs === cb : v.body.mine === cb && v.body.theirs === ca; }));
    } finally { a.netwerk.haak = null; b.netwerk.haak = null; }
  });

  /* zonder dat dit lukt, zegt de vorige regel niets: de relay gebruikt dan niet wat de app gebruikt */
  await regel('[K1] het geheim van een speelcode zijn de twee tweede woorden, in de volgorde van de codes van de eerste woorden en in het kanaal van de speelcodes: een relay die ze kent, komt ertussen', async function (check) {
    const a = maakApparaat('Fien'), b = maakApparaat('Daan');
    const st = relayErtussen(a, null, null, true);
    try {
      const { wa, wb } = await kWoordenTypen(a, b);
      st.woorden = await kWachtwoord(a, wa, wb);
      await kWoordenVerbind(a, b);
      await kTijd(5000);
      check('de relay las mee (' + st.gelezen.length + ' berichten)', st.gelezen.length > 0);
      check('Boef is het maatje van allebei', a.get('!!MP && MP.peerName === "Boef"') && b.get('!!MP && MP.peerName === "Boef"'));
    } finally { __server.relay = null; }
  });

  await regel('[K1] een apparaat doet nooit twee keer een uitwisseling met dezelfde vier woorden (de lijst van koppelen): het gaat de kamer niet in en geeft nieuwe woorden met de zin', async function (check) {
    const a = maakApparaat('Fien'), b = maakApparaat('Daan');
    kVasteWoorden(a, [10, 11, 10, 11]);
    kVasteWoorden(b, [20, 21, 20, 21]);
    const log = __server.relayLog = [];
    try {
      const eerst = await kWoorden(a, b);
      check('testopzet: de eerste keer verbonden', a.ziet('Verbonden met Daan') && b.ziet('Verbonden met Fien'));
      const lijst = function (x) { const l = opgeslagen(x, 'schaakheld-koppelpogingen'); return l && l.pogingen ? l.pogingen.length : 0; };
      check('elk apparaat schreef de vier woorden in de lijst van koppelen', lijst(a) === 1 && lijst(b) === 1);
      a.ev('mpVerlaat()');
      b.ev('mpVerlaat()');
      await wacht();
      const tot = log.length;
      const weer = await kWoordenTypen(a, b);
      check('testopzet: dezelfde woorden', weer.wa.join() === eerst.wa.join() && weer.wb.join() === eerst.wb.join());
      await kWoordenVerbind(a, b);
      await kTijd(5000);
      check('geen eerste bericht van een uitwisseling', !log.slice(tot).some(function (r) { return kSoort(r.data) === 'sleutel'; }));
      check('geen kamer', a.get('MP === null') && b.get('MP === null'));
      const na = [kEigenWoorden(a), kEigenWoorden(b)];
      check('nieuwe woorden (' + na.join(' | ') + ')', !!na[0] && !!na[1] && na[0].join() !== eerst.wa.join() && na[1].join() !== eerst.wb.join());
      check('de zin (' + a.scherm() + ')', a.ziet(K_AL) && b.ziet(K_AL));
    } finally { __server.relayLog = null; }
  });

  /* de server weigert twee dezelfde codes, en met één woord per kind kan dat toevallig gebeuren */
  await regel('[K1] hebben beide kinderen hetzelfde eerste woord, dan vraagt de app de server niets en krijgen ze nieuwe woorden met de zin', async function (check) {
    const a = maakApparaat('Fien'), b = maakApparaat('Daan'), verzoeken = [];
    kVasteWoorden(a, [30, 31]);
    kVasteWoorden(b, [30, 32]);
    for (const x of [a, b]) x.netwerk.haak = function (url, o, f) { if (/\/v1\/pair$/.test(url)) verzoeken.push(url); return f(url, o); };
    try {
      const { wa, wb } = await kWoordenTypen(a, b);
      check('testopzet: hetzelfde eerste woord', wa[0] === wb[0] && wa[1] !== wb[1]);
      a.tik('mpKoppel');
      b.tik('mpKoppel');
      await wacht();
      check('geen verzoek aan de server', verzoeken.length === 0);
      const na = [kEigenWoorden(a), kEigenWoorden(b)];
      check('nieuwe woorden (' + na.join(' | ') + ')', !!na[0] && !!na[1] && na[0].join() !== wa.join() && na[1].join() !== wb.join());
      check('de zin (' + a.scherm() + ')', a.ziet(K_ZELFDE) && b.ziet(K_ZELFDE));
    } finally { a.netwerk.haak = null; b.netwerk.haak = null; }
  });

  await regel('[K1] na de uitwisseling zien beide kinderen dezelfde drie plaatjes, uit de sleutel', async function (check) {
    const { a, b } = await kVerbonden();
    const pa = a.get('MP && MP.plaatjes'), pb = b.get('MP && MP.plaatjes');
    check('testopzet: allebei verbonden', a.ziet('Verbonden met Daan') && b.ziet('Verbonden met Fien'));
    check('dezelfde plaatjes', !!pa && pa === pb && a.ziet(pa) && b.ziet(pb));
    /* mpEmojiTrio kent maar 32 drietallen, dus dat de plaatjes van de kamer soms dezelfde zijn, zegt niets */
    const uitSleutel = await a.ev('kamerAfdruk(b64urlBytes(MP.isk)).then(function (d) { return mpEmojiTrio(b64url(d)); })');
    check('uit de sleutel (' + pa + ', uit de sleutel ' + uitSleutel + ')', pa === uitSleutel);
  });

  /* ================= [K2] één uitwisseling per verblijf ================= */

  await regel('[K2] een tweede eerste bericht na de uitwisseling, in een kamer van een speellink: de kamer stopt aan beide kanten, en de gastheer stuurt geen nieuw eerste bericht en geen tag', async function (check) {
    const { a, b } = await kVerbonden();
    check('testopzet: allebei verbonden', a.ziet('Verbonden met Daan') && b.ziet('Verbonden met Fien'));
    const room = a.get('MP.room'), zetelA = a.get('MP.seat'), log = __server.relayLog = [];
    try {
      __server.lever(kSocket(room, kGastheer(a)), await kEerste(a));
      await kTijd(40000);
      check('geen potje', a.get('!session') && b.get('!session'));
      check('beide stopten de kamer', a.get('MP === null') && b.get('MP === null'));
      check('beide kinderen lezen het (' + a.scherm() + ' | ' + b.scherm() + ')', a.ziet(K_FOUT) && b.ziet(K_FOUT));
      const soorten = log.filter(function (x) { return x.van === zetelA; }).map(function (x) { return kSoort(x.data); });
      check('geen eerste bericht of tag van de gastheer (' + soorten.join(' ') + ')', !soorten.some(function (t) { return t === 'sleutel' || t === 'bevestig'; }));
    } finally { __server.relayLog = null; }
  });

  await regel('[K2] de relay stuurt de gastheer na het eerste bericht van de gast nog een ander eerste bericht en laat verder alles door: de kamer stopt aan beide kanten, en de gastheer leest dat verbinden niet veilig lukte', async function (check) {
    const a = maakApparaat('Fien'), b = maakApparaat('Daan'), nieuw = await kEerste(a);
    let gedaan = false;
    zetRelay(function (data, van) {
      if (gedaan || kSoort(data) !== 'sleutel' || !kIsGast(van)) return undefined;
      gedaan = true;
      return [data, nieuw];
    });
    try {
      await kLink(a, b);
      await kTijd(40000);
      check('testopzet: de relay stuurde een tweede eerste bericht', gedaan);
      check('geen potje en geen kamer (' + a.get('!!MP') + ', ' + b.get('!!MP') + ')', a.get('MP === null && !session') && b.get('MP === null && !session'));
      check('de gastheer leest dat verbinden niet veilig lukte (' + a.scherm() + ')', a.ziet(K_FOUT));
      check('de gast leest dat het niet lukte of dat zijn maatje niet kwam (' + b.scherm() + ')', b.ziet(K_FOUT) || b.ziet(K_NIET_GEKOMEN));
    } finally { __server.relay = null; }
  });

  await regel('[K2] de relay houdt de tag van de gastheer tegen en stuurt de gast een nieuw eerste bericht: de kamer stopt aan beide kanten', async function (check) {
    const a = maakApparaat('Fien'), b = maakApparaat('Daan');
    let gedaan = false;
    const nieuw = await kEerste(a);
    zetRelay(function (data, van, naar) {
      if (!gedaan && kSoort(data) === 'bevestig' && __server.wsrooms[van._room].order[0] === van._seat) {
        gedaan = true;
        __server.lever(naar, nieuw);
        return null;
      }
      return undefined;
    });
    try {
      await a.ev('mpHostQR()');
      await wacht();
      scanQR(a, b);
      await wacht();
      b.tik('mpJa');
      await kTijd(40000);
      check('testopzet: de relay hield de tag tegen', gedaan);
      check('geen potje', a.get('!session') && b.get('!session'));
      check('beide stopten de kamer', a.get('MP === null') && b.get('MP === null'));
      check('beide kinderen lezen het (' + a.scherm() + ' | ' + b.scherm() + ')', a.ziet(K_FOUT) && b.ziet(K_FOUT));
    } finally { __server.relay = null; }
  });

  /* een tag laat wie hem krijgt één gok voor de woorden narekenen: met een tweede deel zou de relay een tweede gok krijgen */
  await regel('[K2] een tweede deel in een kamer van een speelcode: de kamer stopt aan beide kanten, en er gaat geen tweede tag uit', async function (check) {
    const a = maakApparaat('Fien'), b = maakApparaat('Daan'), K = kFuncties(a), log = __server.relayLog = [], st = { naar: null };
    zetRelay(function (data, van, naar) {
      if (st.naar || kSoort(data) !== 'deel') return undefined;
      st.naar = naar._seat;
      st.app = a.get('MP && MP.seat') === naar._seat ? a : b;
      (async function () {
        const e = await K.kpBegin('andere-woorden', K.kpSid(van._room, new Uint8Array(16), new Uint8Array(16)), 'speel-woorden');
        __server.lever(naar, JSON.stringify({ t: 'deel', deel: K.b64url(e.deel) }));
      })();
      return undefined;
    });
    try {
      await kWoorden(a, b);
      await kTijd(40000);
      const tags = log.filter(function (x) { return x.van === st.naar && kSoort(x.data) === 'bevestig'; }).length;
      check('testopzet: een tweede deel ging naar een kant', !!st.naar);
      check('één tag van de kant die het tweede deel kreeg (' + tags + ')', tags === 1);
      check('beide stopten de kamer, zonder potje', a.get('MP === null && !session') && b.get('MP === null && !session'));
      /* de andere kant kreeg een goede tag en kan niet weten wat er misging: voor hem kwam zijn maatje niet */
      check('de kant met het tweede deel leest dat verbinden niet veilig lukte, met nieuwe woorden (' + st.app.scherm() + ')', st.app.ziet(K_FOUT) && !!kEigenWoorden(st.app));
    } finally { __server.relay = null; __server.relayLog = null; }
  });

  /* met een nieuwe nonce rekent een kant een nieuw deel en een nieuwe tag uit: dat zou de relay een tweede gok geven */
  await regel('[K2] een tweede eerste bericht tijdens de uitwisseling in een kamer van een speelcode: de kamer stopt, en er gaat geen tweede deel of tag uit', async function (check) {
    const a = maakApparaat('Fien'), b = maakApparaat('Daan'), K = kFuncties(a), log = __server.relayLog = [];
    let naar = null;
    zetRelay(function (data, van, n) {
      if (naar || kSoort(data) !== 'sleutel') return undefined;
      naar = n._seat;
      return [data, JSON.stringify({ t: 'sleutel', nonce: K.b64url(new Uint8Array(16).fill(9)) })];
    });
    try {
      await kWoorden(a, b);
      await kTijd(40000);
      const anders = function (t, veld) {
        const l = log.filter(function (x) { return x.van === naar && kSoort(x.data) === t; }).map(function (x) { return JSON.parse(x.data)[veld]; });
        return l.filter(function (d, i) { return l.indexOf(d) === i; }).length;
      };
      check('testopzet: de relay stuurde een tweede eerste bericht', !!naar);
      check('hoogstens één deel (' + anders('deel', 'deel') + ')', anders('deel', 'deel') <= 1);
      check('hoogstens één tag (' + anders('bevestig', 'tag') + ')', anders('bevestig', 'tag') <= 1);
      check('geen kamer (' + a.get('!!MP') + ', ' + b.get('!!MP') + ')', a.get('MP === null') && b.get('MP === null'));
    } finally { __server.relay = null; __server.relayLog = null; }
  });

  /* de dertig tellen lopen per stap van de uitwisseling: een bericht van de relay is geen stap */
  await regel('[K2] de relay houdt het eerste bericht van de gast tegen en meldt de gastheer elke twintig tellen dat de ander er is: na dertig tellen stopt de kamer toch', async function (check) {
    const a = maakApparaat('Fien'), b = maakApparaat('Daan');
    zetRelay(function (data, van) { return kIsGast(van) ? null : undefined; });
    try {
      await kLink(a, b);
      const sock = kSocket(a.get('MP.room'), a.get('MP.seat'));
      let stopte = null;
      for (let i = 1; i <= 6 && stopte === null; i++) {
        await kTijd(20000);
        if (a.get('MP === null')) stopte = i * 20; else __server.lever(sock, JSON.stringify({ t: 'peer', aan: true }));
      }
      check('de gastheer stopte de kamer tussen twintig en veertig tellen (' + stopte + ')', stopte === 40);
      check('en het kind leest het (' + a.scherm() + ')', a.ziet(K_FOUT));
    } finally { __server.relay = null; }
  });

  await regel('[K2] een herlading midden in een potje houdt de sleutel en de plaatjes, en er komt geen nieuwe uitwisseling', async function (check) {
    let { a, b } = await kPotje();
    const sleutel = b.get('MP.isk'), plaatjes = b.get('MP.plaatjes');
    const log = __server.relayLog = [];
    try {
      b = await kTerug(b);
      await wacht(5000);
      check('testopzet: Daan is terug in het potje', b.get('!!(MP && session && session.online && !session.over)'));
      check('dezelfde sleutel en dezelfde plaatjes', !!sleutel && b.get('MP.isk') === sleutel && b.get('MP.plaatjes') === plaatjes);
      check('geen eerste bericht en geen tag sinds de herlading', !log.some(function (x) { return kSoort(x.data) === 'sleutel' || kSoort(x.data) === 'bevestig'; }));
      await speel(a, b, 'g1f3');
      await speel(a, b, 'b8c6');
      check('de zetten komen aan, aan beide kanten', a.fen() === b.fen() && a.get('MP.S.hist.length') === 4);
    } finally { __server.relayLog = null; }
  });

  await regel('[K2] het andere apparaat van het kind neemt het stoeltje over in een kamer van een uitnodiging: een nieuwe uitwisseling met het geheim van de vrienden, en ze spelen door', async function (check) {
    const a = maakApparaat('Fien'), b = maakApparaat('Daan');
    const fid = await wordenVrienden(a, b);
    a.ev('mpVerlaat()');
    b.ev('mpVerlaat()');
    await wacht();
    const ipad = await tweedeApparaat(b);
    await wacht();
    check('testopzet: de iPad kent Fien', !!ipad.get('P.friends[' + JSON.stringify(fid) + ']'));
    await nodigUit(a);
    await b.ev('friendPoll()');
    await ipad.ev('friendPoll()');
    await wacht();
    b.tik('invJa');
    await wacht();
    const eerst = a.get('MP && MP.isk');
    check('testopzet: Daan zit in de kamer', !!eerst && b.get('MP && MP.isk') === eerst);
    ipad.tik('invJa');
    await wacht(20000);
    check('de telefoon stopt en zegt dat Daan op zijn andere apparaat speelt', b.get('MP') === null && b.ziet('andere apparaat'));
    check('een nieuwe sleutel, dezelfde aan beide kanten', !!ipad.get('MP && MP.isk') && ipad.get('MP.isk') === a.get('MP && MP.isk') && a.get('MP.isk') !== eerst);
    a.tik('mpGo');
    await wacht();
    check('en ze spelen', a.get('!!session && session.online') && ipad.get('!!session && session.online') && a.fen() === ipad.fen());
  });

  await regel('[K2] het andere apparaat van het kind neemt het stoeltje over en mist het eerste bericht van de gastheer: komt het terug in de kamer, dan stuurt de gastheer het opnieuw en spelen ze door', async function (check) {
    const { a, b, ipad } = await kOvername();
    const eerst = a.get('MP && MP.isk');
    check('testopzet: Daan zit in de kamer', !!eerst && b.get('MP && MP.isk') === eerst);
    const st = kHoudGastheer(a);
    try {
      ipad.tik('invJa');
      await wacht(3000);
      check('testopzet: de relay hield het eerste bericht en de tag van Fien tegen', st.weg >= 2 && !ipad.get('MP && MP.isk'));
      st.houd = false;
      geenNetwerk(ipad);
      await wacht(2000);
      weerNetwerk(ipad);
      await wacht(10000);
      check('een nieuwe sleutel, dezelfde aan beide kanten', !!ipad.get('MP && MP.isk') && ipad.get('MP.isk') === a.get('MP && MP.isk') && a.get('MP.isk') !== eerst);
      a.tik('mpGo');
      await wacht();
      check('en ze spelen', a.get('!!session && session.online') && ipad.get('!!session && session.online') && a.fen() === ipad.fen());
    } finally { __server.relay = null; }
  });

  await regel('[K2] het andere apparaat van het kind neemt het stoeltje over en de gastheer verliest zijn lijn voor zijn eerste bericht aankomt: met het welkom stuurt hij het opnieuw en ze spelen door', async function (check) {
    const { a, ipad } = await kOvername();
    const eerst = a.get('MP && MP.isk'), st = kHoudGastheer(a);
    try {
      ipad.tik('invJa');
      await wacht(3000);
      check('testopzet: de relay hield het eerste bericht van Fien tegen, en Fien wisselt opnieuw uit', st.weg >= 1 && !ipad.get('MP && MP.isk') && a.get('kamerRuilt(MP)'));
      st.houd = false;
      geenNetwerk(a);
      await wacht(2000);
      weerNetwerk(a);
      await wacht(10000);
      check('een nieuwe sleutel, dezelfde aan beide kanten', !!ipad.get('MP && MP.isk') && ipad.get('MP.isk') === a.get('MP && MP.isk') && a.get('MP.isk') !== eerst);
      a.tik('mpGo');
      await wacht();
      check('en ze spelen', a.get('!!session && session.online') && ipad.get('!!session && session.online') && a.fen() === ipad.fen());
    } finally { __server.relay = null; }
  });

  /* het andere apparaat telt zijn verblijf en volgnummer zelf: wat de ander van de telefoon aannam, zegt over de iPad niets */
  await regel('[K2] zonder staten met een versie neemt het andere apparaat midden in een potje het stoeltje over: met de nieuwe sleutel komen de zetten van de iPad aan, ook na veertig tellen', async function (check) {
    const echt = fetch;
    fetch = oudeServer(echt);
    try {
      const { a, b, ipad } = await kOvername();
      a.tik('mpGo');
      await wacht();
      await speel(a, b, 'e2e4');
      await speel(a, b, 'e7e5');
      check('testopzet: een potje in de kamer, niet op de staat', a.fen() === b.fen() && a.get('MP.S.hist.length') === 2 && !a.get('opStaat()'));
      ipad.tik('invJa');
      await wacht(20000);
      check('testopzet: een nieuwe sleutel, dezelfde aan beide kanten', !!ipad.get('MP && MP.isk') && ipad.get('MP.isk') === a.get('MP && MP.isk'));
      await wacht(40000);
      check('Fien is nog in de kamer (' + a.scherm() + ')', a.get('!!(MP && MP.open && MP.isk)'));
      const fienWit = a.get('MP.myColor') === 'w';
      await speel(a, ipad, 'g1f3');
      if (fienWit) await speel(a, ipad, 'b8c6');
      check('de zet van de iPad komt aan (' + a.get('MP && MP.S && MP.S.hist.length') + ', ' + ipad.get('MP && MP.S && MP.S.hist.length') + ')',
        a.fen() === ipad.fen() && a.get('MP.S.hist.length') === (fienWit ? 4 : 3));
    } finally { fetch = echt; __server.relay = null; }
  });

  /* een verzegeld bericht onder de oude sleutel is geen stap van de nieuwe uitwisseling */
  await regel('[K2] een nieuwe uitwisseling in een kamer van een uitnodiging: een oud verzegeld bericht dat de relay dan aflevert, houdt haar dertig tellen niet tegen', async function (check) {
    const a = maakApparaat('Fien'), b = maakApparaat('Daan');
    await wordenVrienden(a, b);
    a.ev('mpVerlaat()');
    b.ev('mpVerlaat()');
    await wacht();
    await nodigUit(a);
    await b.ev('friendPoll()');
    await wacht();
    const st = { b: null, vast: [], houdA: false };
    zetRelay(function (data, van) {
      if (st.b === null && kSoort(data) === 'sleutel' && kIsGast(van)) st.b = van._seat;
      if (van._seat === st.b && kSoort(data) === 'dicht') { st.vast.push(data); return null; }
      if (st.houdA && van._seat !== st.b) return null;
      return undefined;
    });
    try {
      b.tik('invJa');
      await wacht(3000);
      check('testopzet: Fien heeft de sleutel en nog geen verzegeld bericht van Daan (' + st.vast.length + ')', !!a.get('MP && MP.isk') && a.get('MP.ontvangen === null') && st.vast.length > 0);
      st.houdA = true;
      const sock = kSocket(a.get('MP.room'), a.get('MP.seat'));
      __server.lever(sock, await kEerste(b));
      await kTijd(2000);
      check('testopzet: Fien wisselt opnieuw uit', a.get('kamerRuilt(MP)'));
      __server.lever(sock, st.vast[0]);
      await kTijd(60000);
      check('na dertig tellen stopt de kamer (' + a.get('!!MP') + ')', a.get('MP === null'));
      check('en Fien leest het (' + a.scherm() + ')', a.ziet(K_FOUT));
    } finally { __server.relay = null; }
  });

  /* de oude sleutel blijft, en het potje daarmee bewaard, tot de tag van een nieuwe uitwisseling klopt */
  await regel('[K2] in een kamer van een uitnodiging zet de relay midden in een potje een nieuw eerste bericht bij het kind aan zet: het houdt zijn sleutel, zet, herlaadt en speelt verder, zonder de zin over de update', async function (check) {
    const p = await kUitnodigingPotje();
    let x = aanZet(p.a, p.b);
    const y = x === p.a ? p.b : p.a;
    check('testopzet: een potje op de staat van het paar', x.fen() === y.fen() && x.get('MP.S.hist.length') === 2 && x.get('opStaat()'));
    const zetel = x.get('MP.seat'), sleutel = x.get('MP.isk'), log = __server.relayLog = [];
    zetRelay(function (data, van) { return van._seat === zetel ? null : undefined; });
    try {
      __server.lever(kSocket(x.get('MP.room'), zetel), await kEerste(y));
      await kTijd(2000);
      check('testopzet: een nieuwe uitwisseling begon', log.some(function (r) { return r.van === zetel && kSoort(r.data) === 'sleutel'; }));
      check('de sleutel blijft zolang de nieuwe tag niet klopt', x.get('MP.isk') === sleutel);
      await speel(x, y, 'g1f3');
      __server.relay = null;
      x = await kTerug(x);
      await wacht(5000);
      check('geen zin over de update (' + x.scherm() + ')', !x.ziet(K_BIJGEWERKT));
      check('terug in het potje, met de zet (' + x.get('MP && MP.S && MP.S.hist.length') + ', ' + y.get('MP.S.hist.length') + ')',
        x.get('!!(MP && session && session.online && !session.over)') && x.get('MP.S.hist.length') === 3 && x.fen() === y.fen());
      await speel(x, y, 'b8c6');
      check('en ze spelen verder', await zagOoit(function () { return x.fen() === y.fen() && x.get('MP.S.hist.length') === 4; }, 60000));
    } finally { __server.relay = null; __server.relayLog = null; }
  });

  await regel('[K2] zonder staten met een versie: in een kamer van een uitnodiging zet de relay midden in een potje een nieuw eerste bericht bij het kind aan zet; het zet, zijn potje blijft bewaard met de oude sleutel, en na een herlading spelen ze verder', async function (check) {
    const echt = fetch;
    fetch = oudeServer(echt);
    const log = __server.relayLog = [];
    try {
      const p = await kUitnodigingPotje();
      let x = aanZet(p.a, p.b);
      const y = x === p.a ? p.b : p.a;
      check('testopzet: een potje in de kamer van de uitnodiging, niet op de staat', x.fen() === y.fen() && x.get('MP.S.hist.length') === 2 &&
        !x.get('opStaat()') && x.get('MP.route.soort') === 'uitnodiging');
      const zetel = x.get('MP.seat'), sleutel = x.get('MP.isk'), tot = log.length;
      zetRelay(function (data, van) { return van._seat === zetel ? null : undefined; });
      __server.lever(kSocket(x.get('MP.room'), zetel), await kEerste(y));
      await kTijd(2000);
      check('testopzet: een nieuwe uitwisseling begon', log.slice(tot).some(function (r) { return r.van === zetel && kSoort(r.data) === 'sleutel'; }));
      await speel(x, y, 'g1f3');
      const g = JSON.parse(x.opslag.getItem('schaakheld-samen')).games, r = g[Object.keys(g)[0]];
      check('bewaard met de kamer, de oude sleutel en de zet (' + JSON.stringify([Object.keys(g).length, r.room, r.sleutel === sleutel, r.moves.length]) + ')',
        Object.keys(g).length === 1 && !!r.room && r.sleutel === sleutel && r.moves.length === 3);
      __server.relay = null;
      x = await kTerug(x);
      await wacht(5000);
      check('het potje is niet kapot (' + tekstVan(x, 'verder') + ')', !x.get('samenKapot()') && !x.ziet(K_BIJGEWERKT));
      check('terug in het potje met de oude sleutel', x.get('!!(MP && session && session.online && !session.over)') && x.get('MP.isk') === sleutel);
      await speel(x, y, 'b8c6');
      check('en ze spelen verder (' + y.get('MP && MP.S && MP.S.hist.length') + ')', x.fen() === y.fen() && y.get('MP.S.hist.length') === 4);
    } finally { fetch = echt; __server.relay = null; __server.relayLog = null; }
  });

  await regel('[K2] een bewaarde sleutel waar Web Crypto na een herlading niets mee kan, stopt de kamer zoals een uitwisseling die faalt', async function (check) {
    let { a, b } = await kPotje();
    const subtle = crypto.subtle, echt = subtle.importKey;
    subtle.importKey = function (f, k, alg) { return alg && alg.name === 'AES-GCM' ? Promise.reject(new Error('geweigerd')) : echt.apply(subtle, arguments); };
    try {
      b = herlaad(b);
      await wacht();
    } finally { subtle.importKey = echt; }
    await wacht(5000);
    check('Daan is niet meer in de kamer (' + b.get('!!MP') + ')', b.get('MP === null'));
    check('Daan leest dat het potje stopte (' + tekstVan(b, 'verder') + ')', /is gestopt/.test(tekstVan(b, 'verder')) || b.ziet('is gestopt'));
  });

  /* ================= [K3] verzegeld ================= */

  await regel('[K3] na de uitwisseling gaat geen zet, naam of groet leesbaar over de relay', async function (check) {
    const log = __server.relayLog = [];
    try {
      const { a, b } = await kPotje();
      await geefOp(a);
      tikTekst(a, 'Vrienden worden');
      tikTekst(b, 'Vrienden worden');
      await wacht();
      check('testopzet: vrienden', !!kGeheimen(a) && kGeheimen(a) === kGeheimen(b));
      const soorten = log.map(function (x) { return kSoort(x.data); });
      check('alleen eerste berichten, tags en verzegelde berichten: ' + soorten.filter(function (t) { return t !== 'dicht'; }).join(' '),
        soorten.every(function (t) { return t === 'sleutel' || t === 'bevestig' || t === 'dicht'; }) && soorten.filter(function (t) { return t === 'dicht'; }).length > 5);
      check('twee eerste berichten en twee tags', soorten.filter(function (t) { return t === 'sleutel'; }).length === 2 && soorten.filter(function (t) { return t === 'bevestig'; }).length === 2);
      const leesbaar = log.filter(function (x) { return /Fien|Daan|hallo|zet|e2e4|"from"|opgave|vriend/.test(kLeesbaar(a, x.data)); });
      check('geen naam, zet of groet in de tekst' + (leesbaar.length ? ' (' + leesbaar[0].data.slice(0, 80) + ')' : ''), leesbaar.length === 0);
    } finally { __server.relayLog = null; }
  });

  await regel('[K3] een verzegeld bericht dat de relay opnieuw of later aflevert, valt weg: de ander handelt er één keer naar', async function (check) {
    const { a, b } = await kPotje();
    b.ev('globalThis.__kijk = 0; var __kmm = mpMsg; mpMsg = function (m) { if (m && m.t === "kijk") globalThis.__kijk++; return __kmm(m); }');
    const vast = [], gast = b.get('MP.seat');
    zetRelay(function (data, van, naar) {
      if (naar._seat === gast && kSoort(data) === 'dicht' && vast.length < 2) { vast.push([naar, data]); return null; }
      return undefined;
    });
    try {
      a.ev('mpSend({ t: "kijk" }); mpSend({ t: "kijk" })');
      await wacht();
      check('testopzet: de relay hield er twee vast', vast.length === 2 && globalThis.__kijk === 0);
      __server.relay = null;
      __server.lever(vast[1][0], vast[1][1]);
      __server.lever(vast[0][0], vast[0][1]);
      __server.lever(vast[1][0], vast[1][1]);
      await wacht();
      check('alleen de tweede telde: de eerste kwam na hem, en de tweede kwam nog eens (' + globalThis.__kijk + ')', globalThis.__kijk === 1);
      await speel(a, b, 'g1f3');
      check('daarna komt een zet gewoon aan', a.fen() === b.fen() && b.get('MP.S.hist.length') === 3);
    } finally { __server.relay = null; }
  });

  await regel('[K3] na een herlading telt de afzender door zonder een paar twee keer te gebruiken, en een herladen ontvanger laat een oud bericht vallen', async function (check) {
    let { a, b } = await kPotje();
    const log = __server.relayLog = [];
    try {
      a.ev('mpSend({ t: "kijk" })');
      await wacht();
      const oud = log.filter(function (x) { return x.van === a.get('MP.seat') && kSoort(x.data) === 'dicht'; }).pop();
      a = await kTerug(a);
      await wacht(5000);
      await speel(a, b, 'g1f3');
      await speel(a, b, 'b8c6');
      check('testopzet: na de herlading komen de zetten aan', a.fen() === b.fen() && a.get('MP.S.hist.length') === 4);
      const paren = [];
      for (const x of log) if (x.van === a.get('MP.seat') && kSoort(x.data) === 'dicht') { const o = await kOpen(b, x.data); if (o) paren.push([o.s, o.n]); }
      const opvolgend = paren.every(function (p, i) { return i === 0 || p[0] > paren[i - 1][0] || (p[0] === paren[i - 1][0] && p[1] > paren[i - 1][1]); });
      check('elk paar van verblijf en volgnummer hoger dan het vorige (' + JSON.stringify(paren) + ')', paren.length >= 3 && opvolgend);
      check('na de herlading een hoger verblijf, vanaf nul', paren.some(function (p) { return p[0] > paren[0][0] && p[1] === 0; }));
      b = await kTerug(b);
      await wacht(5000);
      b.ev('globalThis.__kijk = 0; var __kmm = mpMsg; mpMsg = function (m) { if (m && m.t === "kijk") globalThis.__kijk++; return __kmm(m); }');
      __server.lever(kSocket(b.get('MP.room'), b.get('MP.seat')), oud.data);
      await wacht();
      check('testopzet: Daan is terug', b.get('!!(MP && MP.open)'));
      check('het oude bericht valt weg bij de herladen Daan', globalThis.__kijk === 0);
    } finally { __server.relayLog = null; }
  });

  await regel('[K3] na de sleutel zet de relay onverzegelde berichten in de kamer: een groet, een stand, remise, opgeven en weg; niets ervan telt', async function (check) {
    const { a, b } = await kPotje();
    const sock = kSocket(b.get('MP.room'), b.get('MP.seat'));
    const naam = b.get('MP.peerName'), nr = b.get('MP.gameNo'), ply = b.get('MP.S.hist.length');
    const stand = b.get('(function () { var s = samenStand(); s.jij = MP.myColor; s.z = zettenNaarBus(["e2e4", "e7e5", "d2d4", "d7d5"]); return JSON.stringify(s); })()');
    __server.lever(sock, JSON.stringify({ t: 'hallo', naam: 'Boef', bewijzen: [], sessie: 9, vr: { sessie: 9, wil: 0, nee: 0, zag: 0, voor: null }, staten: true }));
    __server.lever(sock, stand);
    __server.lever(sock, JSON.stringify({ t: 'remise?', gameNo: nr, ply: ply }));
    __server.lever(sock, JSON.stringify({ t: 'opgave', gameNo: nr, ply: ply }));
    __server.lever(sock, JSON.stringify({ t: 'weg' }));
    await kTijd(5000);
    check('de naam blijft (' + b.get('MP && MP.peerName') + ')', b.get('MP && MP.peerName') === naam);
    check('het potje loopt nog bij Daan, met dezelfde zetten', b.get('!!(MP && session && session.online && !session.over && !MP.result)') && b.get('MP.S.hist.length') === ply);
    check('geen zin van een oudere app', !b.ziet(K_OUD));
    await speel(a, b, 'g1f3');
    check('een zet komt nog aan', a.fen() === b.fen() && b.get('MP.S.hist.length') === 3);
  });

  await regel('[K3] na een herlading houdt de relay alles van de ander vast en levert eerst een oud verzegeld bericht af: het valt weg', async function (check) {
    let { a, b } = await kPotje();
    const log = __server.relayLog = [];
    try {
      a.ev('mpSend({ t: "kijk" })');
      await wacht();
      const zetelA = a.get('MP.seat'), oud = log.filter(function (x) { return x.van === zetelA && kSoort(x.data) === 'dicht'; }).pop();
      check('testopzet: Daan nam het aan', b.get('JSON.stringify(MP.ontvangen)') !== 'null');
      zetRelay(function (data, van) { return van._seat === zetelA ? null : undefined; });
      b = await kTerug(b);
      await wacht(3000);
      const kijk = kTelKijk(b);
      __server.lever(kSocket(b.get('MP.room'), b.get('MP.seat')), oud.data);
      await wacht();
      check('testopzet: Daan is terug', b.get('!!(MP && MP.open)'));
      check('het oude bericht valt weg (' + kijk() + ')', kijk() === 0);
    } finally { __server.relayLog = null; __server.relay = null; }
  });

  await regel('[K3] na de uitwisseling levert de relay de tag van de ander nog eens af en daarna een oud verzegeld bericht: het valt weg', async function (check) {
    const log = __server.relayLog = [];
    try {
      const { a, b } = await kPotje();
      const zetelA = a.get('MP.seat');
      a.ev('mpSend({ t: "kijk" })');
      await wacht();
      const tag = log.filter(function (x) { return x.van === zetelA && kSoort(x.data) === 'bevestig'; })[0];
      const oud = log.filter(function (x) { return x.van === zetelA && kSoort(x.data) === 'dicht'; }).pop();
      const kijk = kTelKijk(b), sock = kSocket(b.get('MP.room'), b.get('MP.seat'));
      __server.lever(sock, tag.data);
      __server.lever(sock, oud.data);
      await wacht();
      check('het oude bericht valt weg (' + kijk() + ')', kijk() === 0);
    } finally { __server.relayLog = null; }
  });

  /* de sleutel hoort bij de kamer en het paar van verblijf en volgnummer bij de ander, niet bij een potje */
  await regel('[K3] na een revanche in dezelfde kamer valt een verzegeld bericht uit het vorige potje weg, ook bij een herladen ontvanger', async function (check) {
    let { a, b } = await kPotje();
    const log = __server.relayLog = [];
    try {
      a.ev('mpSend({ t: "kijk" })');
      await wacht();
      const zetelA = a.get('MP.seat'), eerste = a.get('MP.gameId');
      const oud = log.filter(function (x) { return x.van === zetelA && kSoort(x.data) === 'dicht'; }).pop();
      await geefOp(a);
      await wacht();
      tikTekst(a, 'Revanche');
      await wacht(2000);
      tikTekst(b, 'Revanche');
      await wacht(5000);
      const nieuw = function (x) { return x.get('MP && session && session.online && !session.over ? MP.gameId : null'); };
      check('testopzet: een nieuw potje in dezelfde kamer', !!nieuw(b) && nieuw(b) !== eerste && nieuw(a) === nieuw(b) && b.get('MP.room') === a.get('MP.room'));
      let kijk = kTelKijk(b);
      __server.lever(kSocket(b.get('MP.room'), b.get('MP.seat')), oud.data);
      await wacht();
      check('het bericht uit het vorige potje valt weg (' + kijk() + ')', kijk() === 0);
      b = await kTerug(b);
      await wacht(5000);
      check('testopzet: Daan is terug in het nieuwe potje', b.get('!!(MP && MP.open)') && nieuw(b) !== null && nieuw(b) !== eerste);
      kijk = kTelKijk(b);
      __server.lever(kSocket(b.get('MP.room'), b.get('MP.seat')), oud.data);
      await wacht();
      check('ook na de herlading (' + kijk() + ')', kijk() === 0);
    } finally { __server.relayLog = null; }
  });

  /* ================= [K4] grootte ================= */

  await regel('[K4] een potje van 500 halve zetten komt na een nieuwe verbinding verzegeld en heel aan, onder de 4 KiB van de relay', async function (check) {
    const a = maakApparaat('Fien'), b = maakApparaat('Daan');
    await samenSpelen(a, b);
    const zetten = rustigePartij(500, true);
    a.ev('(function () { var Z = ' + JSON.stringify(zetten) + '; for (var i = 0; i < Z.length; i++) { var m = legalMoves(MP.S).find(function (x) { return moveKey(x) === Z[i]; }); makeMove(MP.S, m); } })()');
    const log = __server.relayLog = [];
    try {
      geenNetwerk(b);
      await wacht(3000);
      weerNetwerk(b);
      await wacht(30000);
      const groot = log.filter(function (x) { return x.van === a.get('MP.seat'); }).reduce(function (n, x) { return Math.max(n, x.data.length); }, 0);
      check('Daan heeft alle 500 halve zetten (' + b.get('MP && MP.S && MP.S.hist.length') + ')', b.get('MP.S.hist.length') === 500 && a.fen() === b.fen());
      check('het grootste bericht past ruim (' + groot + ' tekens)', groot > 1500 && groot < 4096);
      check('de lijn van Fien bleef staan', a.get('!!(MP && MP.open)'));
    } finally { __server.relayLog = null; }
  });

  /* ================= [K5] vrienden uit de sleutel ================= */

  const vriendUitSleutel = function (x) {
    return x.ev('kamerVriend(b64urlBytes(MP.isk), MP.host ? MP.vr.sessie : MP.hun.sessie, MP.host ? MP.hun.sessie : MP.vr.sessie).then(b64url)');
  };
  await regel('[K5] vrienden worden in een kamer van een speellink: één geheim, aan beide kanten hetzelfde, uit de sleutel van de kamer en de twee verblijven', async function (check) {
    const { a, b } = await kPotje();
    await geefOp(a);
    tikTekst(a, 'Vrienden worden');
    tikTekst(b, 'Vrienden worden');
    await wacht();
    const k = kGeheimen(a);
    check('allebei vrienden, met één geheim', !!k && k === kGeheimen(b) && k.split(',').length === 1);
    check('het geheim komt uit de sleutel van de kamer', k === await vriendUitSleutel(a) && k === await vriendUitSleutel(b));
    check('de gastheer heeft rol a', a.get('Object.values(P.friends)[0].host') === true && b.get('Object.values(P.friends)[0].host') === false);
  });

  /* zoals de regel [2.5] over een vriend die maar aan één kant aankwam: Daan bewaarde hem, Fien kreeg de groeten van
     Daan niet, en Daan herlaadt midden in de revanche */
  await regel('[K5] een vriend die terugging en in dezelfde kamer opnieuw gemaakt wordt, heeft een nieuw geheim', async function (check) {
    const fien = maakApparaat('Fien'), daan = maakApparaat('Daan');
    await samenSpelen(fien, daan);
    await speel(fien, daan, 'e2e4');
    await speel(fien, daan, 'e7e5');
    await geefOp(daan);
    await wacht();
    tikTekst(fien, 'Revanche');
    await wacht();
    tikTekst(daan, 'Vrienden worden');
    await wacht();
    fien.ev('globalThis.__blok = false; var __kmb = mpMsg; mpMsg = function (m) { if (globalThis.__blok && m && m.t === "hallo") return; return __kmb(m); }');
    tikTekst(fien, 'Ja, vrienden');
    globalThis.__blok = true;
    await kTijd(5000);
    const eerst = kGeheimen(daan);
    check('testopzet: Daan heeft Fien, Fien heeft Daan nog niet', !!eerst && !kGeheimen(fien));
    tikTekst(daan, 'Revanche');
    await kTijd(3000);
    globalThis.__blok = false;
    const daan2 = await kTerug(daan);
    await kTijd(3000);
    check('testopzet: de vriend ging terug', !kGeheimen(daan2) && !kGeheimen(fien));
    await geefOp(aanZet(fien, daan2));
    const vraag = await zagOoit(function () { return /Tik gewoon nog eens!/.test(tekstVan(daan2, 'bubble')); }, 40000);
    check('testopzet: Daan heeft de vraag van Fien weer', vraag && kVraagOpKaart(daan2));
    tikTekst(daan2, 'Ja, vrienden');
    await kTijd(30000);
    const nu = kGeheimen(fien);
    check('opnieuw vrienden, één geheim aan beide kanten', !!nu && nu === kGeheimen(daan2) && nu.split(',').length === 1);
    check('een nieuw geheim, uit de nieuwe verblijven', nu !== eerst && nu === await vriendUitSleutel(fien));
  });

  await regel('[K5] vrienden van voor de sleutel: een uitnodiging en een potje over dagen werken zoals altijd', async function (check) {
    const a = maakApparaat('Fien'), b = maakApparaat('Daan');
    const k = a.get('b64url(randBytes(32))'), fid = await a.ev('sha256hex(' + JSON.stringify(k) + ').then(function (h) { return h.slice(0, 16); })');
    a.ev('setFriend(' + JSON.stringify(fid) + ', { k: ' + JSON.stringify(k) + ', naam: "Daan", host: true, weg: false, since: 1 }); renderFriends()');
    b.ev('setFriend(' + JSON.stringify(fid) + ', { k: ' + JSON.stringify(k) + ', naam: "Fien", host: false, weg: false, since: 1 }); renderFriends()');
    await nodigUit(a);
    await b.ev('friendPoll()');
    await wacht();
    b.tik('invJa');
    await wacht();
    check('testopzet: verbonden in de kamer van de uitnodiging', a.ziet('Verbonden met Daan'));
    a.tik('mpGo');
    await wacht();
    await speel(a, b, 'e2e4');
    await speel(a, b, 'e7e5');
    check('een potje op de staat van het paar, aan beide kanten', a.get('MP.paar') === fid && b.get('MP.paar') === fid && a.fen() === b.fen());
    const bus = await potjesbus(a, fid), st = await busInhoud(a, fid, bus);
    check('de staat staat op de server en is met K te lezen, met beide zetten', !!st && !!st.spel && JSON.stringify(st.spel.zetten) === '["e2e4","e7e5"]');
  });

  await regel('[K5] vrienden worden na een potje via een speelcode: één geheim, aan beide kanten hetzelfde, uit de sleutel van de kamer en de twee verblijven', async function (check) {
    const a = maakApparaat('Fien'), b = maakApparaat('Daan');
    await kWoorden(a, b);
    const host = a.get('MP.host') ? a : b, gast = host === a ? b : a;
    host.tik('mpGo');
    await wacht();
    check('testopzet: een potje', a.get('!!session && session.online') && b.get('!!session && session.online'));
    await geefOp(gast);
    await wacht();
    tikTekst(a, 'Vrienden worden');
    tikTekst(b, 'Vrienden worden');
    await wacht();
    const k = kGeheimen(a);
    check('allebei vrienden, met één geheim', !!k && k === kGeheimen(b) && k.split(',').length === 1);
    check('het geheim komt uit de sleutel van de kamer', k === await vriendUitSleutel(a) && k === await vriendUitSleutel(b));
  });

  /* een vreemde met de link ziet de bewijzen van de gastheer in zijn groet; met één bewijs voor beide rollen zou
     hij ze kunnen terugsturen als die van een vriend */
  await regel('[K5] een vreemde met de speellink stuurt de bewijzen van de gastheer terug: de gastheer ziet hem niet als zijn vriend', async function (check) {
    const a = maakApparaat('Fien'), b = maakApparaat('Daan');
    const fid = await wordenVrienden(a, b);
    a.ev('mpVerlaat()');
    b.ev('mpVerlaat()');
    await wacht();
    check('testopzet: vrienden', !!fid && !!a.get('P.friends[' + JSON.stringify(fid) + ']'));
    const c = maakApparaat('Boef');
    c.ev('globalThis.__echoBoef = null; mpBewijzen = function () { return Promise.resolve(new Map((globalThis.__echoBoef || []).map(function (x) { return [x, "x"]; }))); };' +
      'var __kme = mpMsg; mpMsg = function (m) { var r = __kme(m); if (m && m.t === "hallo" && Array.isArray(m.bewijzen) && !globalThis.__echoBoef) { globalThis.__echoBoef = m.bewijzen.slice(); mpHallo(); } return r; }');
    await kLink(a, c);
    await wacht();
    await wacht();
    check('testopzet: Boef stuurde de bewijzen van Fien terug', !!globalThis.__echoBoef && a.ziet('Verbonden met Boef'));
    check('Fien ziet Boef niet als Daan (' + a.get('MP && MP.bewezenFid') + ')', a.get('!!MP && !MP.bewezen && !MP.bewezenFid && !MP.viaFriend'));
  });

  /* ================= [K6] een oudere app ================= */

  await regel('[K6] een maatje met een oudere app (zijn groet zonder uitwisseling): één zin, geen potje, en daarna stuurt de app niets meer', async function (check) {
    const a = maakApparaat('Fien');
    await a.ev('mpHostQR()');
    await wacht();
    const room = a.get('MP.room'), gast = __server.wsrooms[room].order[1], log = __server.relayLog = [];
    try {
      const oud = new WebSocket('ws://nep');
      await wacht(100);
      oud.send(JSON.stringify({ room: room, seat: gast }));
      await wacht(100);
      oud.send(JSON.stringify({ t: 'hallo', naam: 'Oud', bewijzen: [], sessie: 1, vr: { sessie: 1, pub: null, wil: 0, nee: 0, zag: 0, voor: null }, naEinde: null, staten: true }));
      const na = log.length;
      await kTijd(40000);
      check('de zin (' + a.scherm() + ')', a.ziet(K_OUD));
      check('geen potje en geen kamer', a.get('MP === null && !session'));
      check('niets meer van de app na de groet', !log.slice(na).some(function (x) { return x.van !== gast; }));
      oud.close();
    } finally { __server.relayLog = null; }
  });

  await regel('[K6] een speellink van een oudere app: de zin, zonder de kamer in te gaan', async function (check) {
    const a = maakApparaat('Fien');
    const r = await (await fetch('https://test.local/v1/room', { method: 'POST' })).json();
    const sockets = a.leven.sockets.length;
    check('de link is herkend', kOpenLink(a, '#SHPLAY1:' + r.room + '.' + r.guest) === true);
    await wacht();
    check('de zin (' + a.scherm() + ')', a.ziet(K_OUD));
    check('geen kamer en geen lijn', a.get('MP === null') && a.leven.sockets.length === sockets);
  });

  /* ================= [K7] bewaren ================= */

  const OUD_POTJE = { v: 1, games: { potjeVanVoor1: { gameId: 'potjeVanVoor1', fid: null, room: 'kamerVanVoor01', seat: 'stoelVanVoor01', host: true,
    myColor: 'w', gameNo: 1, moves: ['e2e4', 'e7e5'], peerName: 'Daan', result: null, offer: null, shown: false, vriendWeet: false, sessie: 2,
    kamer: null, nogTonen: null, terugZeggen: false, tel: null, herhaalGezegd: null, beurtT: 1, updated: 1 } } };
  const OUD_PROFIEL = { v: 2, epoch: 0, cnt: { xp: { d1: 520 }, stars: { d1: 40 } }, set: { badges: { winst: true } },
    lww: { name: { v: 'Fien', t: 1 } }, max: { best: 0, goal: {} }, friends: {}, loc: {} };
  /* Fien opent de app met het profiel en een potje van de vorige release; velden komen over het potje heen */
  const kVanVoor = async function (velden) {
    const opslag = maakOpslag(), oud = JSON.parse(JSON.stringify(OUD_POTJE));
    Object.assign(oud.games.potjeVanVoor1, velden || {});
    opslag.setItem('schaakheld-samen', JSON.stringify(oud));
    opslag.setItem('schaakheld1', JSON.stringify(OUD_PROFIEL));
    const a = maakApparaat('Fien', { opslag: opslag, herstart: true });
    await wacht();
    return a;
  };
  const kBewaardVanVoor = function (a) { return (a.opslag.getItem('schaakheld-samen') || '').indexOf('potjeVanVoor1') >= 0; };
  /* dit apparaat is bijgewerkt en weet niet of het andere het ook is: de zin zegt dat, en niet dat het andere oud is */
  await regel('[K7] een lopend potje in een kamer van voor de sleutel valt bij het openen weg, met de zin over de update, en de app gaat de kamer niet in', async function (check) {
    const opslag = maakOpslag();
    opslag.setItem('schaakheld-samen', JSON.stringify(OUD_POTJE));
    opslag.setItem('schaakheld1', JSON.stringify({ v: 2, epoch: 0, cnt: {}, set: { badges: {} }, lww: { name: { v: 'Fien', t: 1 } }, max: { best: 0, goal: {} }, friends: {}, loc: {} }));
    const a = maakApparaat('Fien', { opslag: opslag, herstart: true });
    await wacht();
    check('de zin (' + a.scherm() + ')', a.ziet(K_BIJGEWERKT));
    check('niet de zin over een oudere app', !a.ziet(K_OUD));
    check('het potje staat niet meer bewaard', !a.get('JSON.stringify(samenRauw() || {})').includes('potjeVanVoor1'));
    check('geen lijn naar de oude kamer', a.leven.sockets.length === 0 && a.get('MP === null'));
  });

  /* wat een potje verdiende, blijft bij het bewaarde potje: het einde komt uit de opslag en heeft de kamer niet nodig */
  await regel('[K7] een afgelopen potje in een kamer van voor de sleutel blijft staan: het einde dat het kind nog niet zag, telt één keer, zonder de zin over de update en zonder de kamer in te gaan', async function (check) {
    const a = await kVanVoor({ moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'], result: { kind: 'mat', by: 'b', ply: 4 } });
    check('geen zin (' + a.scherm() + ')', !a.ziet(K_BIJGEWERKT) && !a.ziet(K_OUD));
    check('het potje staat bewaard en is te lezen', kBewaardVanVoor(a) && !a.get('samenKapot()'));
    check('geen lijn naar de oude kamer', a.leven.sockets.length === 0 && a.get('MP === null'));
    check('de kaart noemt het einde (' + tekstVan(a, 'verder') + ')', /Je potje met Daan is klaar/.test(tekstVan(a, 'verder')));
    a.tik('verderKaart');
    await wacht();
    const xp = a.get('P.xp');
    check('het einde telt (' + xp + ')', xp > 520);
    check('daarna staat het potje niet meer bewaard', !kBewaardVanVoor(a));
    tikTekst(a, 'Naar huis');
    await wacht();
    check('thuis noemt de kaart het einde niet meer, en het telt niet nog eens (' + a.get('P.xp') + ')', !/is klaar/.test(tekstVan(a, 'verder')) && a.get('P.xp') === xp);
    check('nooit een lijn naar de oude kamer', a.leven.sockets.length === 0);
  });

  /* zonder staten met een versie staat een potje met een vriend in de kaart van potjes; die is pas te zien als de
     server dat zei, dus het weghalen leest de kaart zoals hij bewaard staat */
  await regel('[K7] zonder staten met een versie: een lopend potje met een vriend in een kamer van voor de sleutel valt bij het openen weg met de zin over de update, en heet niet onleesbaar', async function (check) {
    const echt = fetch;
    fetch = oudeServer(echt);
    try {
      const a = maakApparaat('Fien'), b = maakApparaat('Daan');
      const fid = await wordenVrienden(a, b);
      a.ev('mpVerlaat()');
      b.ev('mpVerlaat()');
      await wacht();
      const oud = JSON.parse(JSON.stringify(OUD_POTJE));
      oud.games.potjeVanVoor1.fid = fid;
      a.opslag.setItem('schaakheld-samen', JSON.stringify(oud));
      const a2 = herlaad(a);
      await wacht();
      check('de zin (' + a2.scherm() + ')', a2.ziet(K_BIJGEWERKT));
      check('het potje staat niet meer bewaard', !kBewaardVanVoor(a2));
      a2.tik('meldOk');
      check('testopzet: daarna zegt de server dat hij geen staten met een versie kent', await zagOoit(function () { return a2.get('versiesOnbekend') === true; }, 60000));
      await wacht();
      check('geen potje dat niet te lezen is (' + tekstVan(a2, 'verder') + ')', !a2.get('samenKapot()') && !kBewaardVanVoor(a2));
    } finally { fetch = echt; }
  });

  await regel('[K7] compat: een profiel en een potje van de vorige release: de punten blijven, een lopend potje van voor de sleutel valt weg met de zin over de update, en een afgelopen blijft staan', async function (check) {
    const gevallen = [
      { wat: 'een potje dat liep: ', velden: {} },
      { wat: 'een afgelopen potje dat het kind zag: ', velden: { result: { kind: 'opgave', by: 'b', ply: 2 }, shown: true } },
      { wat: 'een afgelopen potje dat het kind nog niet zag: ', velden: { moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'], result: { kind: 'mat', by: 'b', ply: 4 }, shown: false } }
    ];
    for (const g of gevallen) {
      const a = await kVanVoor(g.velden), liep = !g.velden.result;
      check(g.wat + 'de punten blijven', a.get('P.xp') === 520 && a.get('P.stars') === 40 && a.get('!!P.badges.winst'));
      check(g.wat + (liep ? 'het potje staat niet meer bewaard' : 'het potje blijft staan'), kBewaardVanVoor(a) === !liep);
      check(g.wat + (liep ? 'de zin over de update (' + a.scherm() + ')' : 'geen zin'), a.ziet(K_BIJGEWERKT) === liep);
      check(g.wat + 'nooit de zin over een oudere app', !a.ziet(K_OUD));
      check(g.wat + 'geen lijn naar de oude kamer', a.leven.sockets.length === 0 && a.get('MP === null'));
      if (g.velden.shown === false) {
        a.tik('verderKaart');
        await wacht();
        check(g.wat + 'het einde telt bij het openen (' + a.get('P.xp') + ')', a.get('P.xp') > 520 && !kBewaardVanVoor(a));
      }
    }
  });
}
