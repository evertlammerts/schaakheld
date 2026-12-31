/* Orakel, tweeapparatentests voor de sleutel van een kamer. Twee apparaten praten in een kamer alleen onder een sleutel
   uit een uitwisseling die de relay niet kan afmaken zonder een geheim dat hij nooit ziet; elk bericht daarna is
   verzegeld, en een vriendschap komt alleen uit die sleutel. De nep-relay kan per test vijandig zijn
   (__server.relay en __server.lever in test/dom-shim.js): berichten tegenhouden, vervangen, opnieuw of in een andere
   volgorde afleveren, of zijn eigen sleutels ertussen zetten. Gebruikt test/harnas.js, de tweeapparatensuite (scanQR,
   samenSpelen, speel, typ) en test/orakel-twee.js (wordenVrienden, nodigUit). De wiskunde zelf, met echte Web Crypto,
   staat in test/kamersleutel.mjs. */

var K_FOUT = 'Jullie apparaten konden niet veilig verbinden.';
var K_OUD = 'Je maatje heeft een oudere SchaakHeld. Zet de app bij je maatje op de nieuwste versie, dan kunnen jullie samen spelen.';
var K_AL = 'Deze woorden zijn al gebruikt.';
var K_ZELFDE = 'Dat eerste woord heb jij ook.';
var K_BIJGEWERKT = 'Jullie potje samen kan niet verder, want SchaakHeld is bijgewerkt. Begin samen een nieuw potje!';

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
function kSocket(room, seat) { const rm = __server.wsrooms[room]; return rm ? rm.seats[seat] : null; }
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

/* een kamer met een speellink waarin beide kinderen het verbonden-venster zien */
async function kVerbonden() {
  const a = maakApparaat('Fien'), b = maakApparaat('Daan');
  await a.ev('mpHostQR()');
  await wacht();
  scanQR(a, b);
  await wacht();
  b.tik('mpJa');
  await wacht();
  return { a, b };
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
/* het wachtwoord zoals plan punt 1 het zegt: de twee tweede woorden, in de volgorde van de codes van de eerste woorden */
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

  await regel('[K2] een tweede eerste bericht na de uitwisseling, in een kamer van een speellink: de kamer stopt aan beide kanten', async function (check) {
    const { a, b } = await kVerbonden();
    check('testopzet: allebei verbonden', a.ziet('Verbonden met Daan') && b.ziet('Verbonden met Fien'));
    const room = a.get('MP.room');
    __server.lever(kSocket(room, kGastheer(a)), await kEerste(a));
    await kTijd(40000);
    check('geen potje', a.get('!session') && b.get('!session'));
    check('beide stopten de kamer', a.get('MP === null') && b.get('MP === null'));
    check('beide kinderen lezen het (' + a.scherm() + ' | ' + b.scherm() + ')', a.ziet(K_FOUT) && b.ziet(K_FOUT));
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
  /* dit apparaat is bijgewerkt en weet niet of het andere het ook is: de zin zegt dat, en niet dat het andere oud is */
  await regel('[K7] een potje in een kamer van voor de sleutel valt bij het openen weg, met de zin over de update, en de app gaat de kamer niet in', async function (check) {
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

  await regel('[K7] compat: een profiel en een potje van de vorige release: de punten blijven, het potje van voor de sleutel valt weg, met de zin over de update alleen als het nog liep', async function (check) {
    for (const liep of [false, true]) {
      const opslag = maakOpslag();
      const oud = JSON.parse(JSON.stringify(OUD_POTJE));
      if (!liep) {
        oud.games.potjeVanVoor1.result = { kind: 'opgave', by: 'b', ply: 2 };
        oud.games.potjeVanVoor1.shown = true;
      }
      opslag.setItem('schaakheld-samen', JSON.stringify(oud));
      opslag.setItem('schaakheld1', JSON.stringify({ v: 2, epoch: 0, cnt: { xp: { d1: 520 }, stars: { d1: 40 } }, set: { badges: { winst: true } },
        lww: { name: { v: 'Fien', t: 1 } }, max: { best: 0, goal: {} }, friends: {}, loc: {} }));
      const a = maakApparaat('Fien', { opslag: opslag, herstart: true });
      await wacht();
      const wat = liep ? 'een potje dat liep: ' : 'een afgelopen potje: ';
      check(wat + 'de punten blijven', a.get('P.xp') === 520 && a.get('P.stars') === 40);
      check(wat + 'het potje staat niet meer bewaard', !a.get('JSON.stringify(samenRauw() || {})').includes('potjeVanVoor1'));
      check(wat + (liep ? 'de zin over de update (' + a.scherm() + ')' : 'geen zin'), a.ziet(K_BIJGEWERKT) === liep);
      check(wat + 'nooit de zin over een oudere app', !a.ziet(K_OUD));
    }
  });
}
