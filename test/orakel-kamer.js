/* Orakel, tweeapparatentests voor de sleutel van een kamer. Twee apparaten praten in een kamer alleen onder een sleutel
   uit een uitwisseling die de relay niet kan afmaken zonder een geheim dat hij nooit ziet; elk bericht daarna is
   verzegeld, en een vriendschap komt alleen uit die sleutel. De nep-relay kan per test vijandig zijn
   (__server.relay en __server.lever in test/dom-shim.js): berichten tegenhouden, vervangen, opnieuw of in een andere
   volgorde afleveren, of zijn eigen sleutels ertussen zetten. Gebruikt test/harnas.js, de tweeapparatensuite (scanQR,
   samenSpelen, speel, typ) en test/orakel-twee.js (wordenVrienden, nodigUit). De wiskunde zelf, met echte Web Crypto,
   staat in test/kamersleutel.mjs. */

var K_FOUT = 'Jullie apparaten konden niet veilig verbinden.';
var K_OUD = 'Je maatje heeft een oudere SchaakHeld. Zet de app bij je maatje op de nieuwste versie, dan kunnen jullie samen spelen.';
var K_CODE = 'Vrienden worden kan na een potje met de QR-code.';

/* de klok in stapjes vooruit, zodat elk bericht zijn beloftes afmaakt voor een timer van later afgaat, zoals op een echt apparaat */
async function kTijd(ms) { await zagOoit(function () { return false; }, ms); }
function kVraagOpKaart(x) { return /wil vrienden worden/.test(tekstVan(x, 'eindkaart')) && kanTikken(x, 'Ja, vrienden'); }
function kSoort(data) { try { return JSON.parse(data).t; } catch (e) { return null; } }
function kGastheer(app) { const rm = __server.wsrooms[app.get('MP.room')]; return rm ? rm.order[0] : null; }
function kSocket(room, seat) { const rm = __server.wsrooms[room]; return rm ? rm.seats[seat] : null; }
function kGeheimen(x) { return x.get('Object.keys(P.friends).filter(function (k) { return !P.friends[k].weg; }).map(function (k) { return P.friends[k].k; }).join()'); }
/* de functies van het blok van de sleutel, uit een apparaat: zo rekent een test met dezelfde code als de app */
function kFuncties(app) {
  return app.get('({ kamerBegin: kamerBegin, kamerIsk: kamerIsk, kamerTag: kamerTag, kamerZegels: kamerZegels, kamerDicht: kamerDicht,' +
    ' kamerOpen: kamerOpen, kamerVriend: kamerVriend, b64url: b64url, b64urlBytes: b64urlBytes })');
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
   weet), en een verzegeld hallo van Boef. Wat een kant daarna verzegelt, probeert de relay te openen. */
function relayErtussen(app, raad) {
  const K = kFuncties(app), st = { gelezen: [], kanten: {} };
  zetRelay(function (data, van) {
    let m = null;
    try { m = JSON.parse(data); } catch (e) { return undefined; }
    if (!m || typeof m !== 'object') return undefined;
    const kant = st.kanten[van._seat] || (st.kanten[van._seat] = { r: K.kamerBegin() });
    if (m.t === 'sleutel') {
      const gastheer = __server.wsrooms[van._room].order[0] === van._seat;
      (async function () {
        const r = await kant.r;
        __server.lever(van, JSON.stringify({ t: 'sleutel', pub: K.b64url(r.pub), nonce: K.b64url(r.nonce) }));
        const hun = { pub: K.b64urlBytes(m.pub), nonce: K.b64urlBytes(m.nonce) };
        kant.isk = await K.kamerIsk(r.kp, van._room, !gastheer, { pub: r.pub, nonce: r.nonce }, hun, raad || new Uint8Array(0));
        kant.zegels = await K.kamerZegels(kant.isk, !gastheer);
        __server.lever(van, JSON.stringify({ t: 'bevestig', tag: K.b64url(await K.kamerTag(kant.isk, !gastheer)) }));
        const boef = { s: 1, n: 0, m: { t: 'hallo', naam: 'Boef', bewijzen: [], sessie: 1, vr: { sessie: 1, wil: 0, nee: 0, zag: 0, voor: null }, staten: true } };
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
async function kWoorden(a, b) {
  a.ev('mpWordFlow()');
  b.ev('mpWordFlow()');
  await wacht();
  const eigen = function (app) { const m = app.modal().match(/Jouw woorden: <b>1 ([a-z]+) &nbsp; 2 ([a-z]+)<\/b>/); return m ? [m[1], m[2]] : null; };
  const wa = eigen(a), wb = eigen(b);
  typ(a, 'mpInp', wb);
  typ(b, 'mpInp', wa);
  a.tik('mpKoppel');
  b.tik('mpKoppel');
  for (let i = 0; i < 8 && !(a.get('!!MP') && b.get('!!MP')); i++) await wacht(5000);
  for (let i = 0; i < 20 && !(a.ziet('Verbonden met') && b.ziet('Verbonden met')); i++) await kTijd(500);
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
  await nogNiet('[K1] een relay die zijn eigen sleutels tussen een speelcode zet: de uitwisseling faalt, er komt geen potje en geen bericht van hem aan', async function (check) {
    const a = maakApparaat('Fien'), b = maakApparaat('Daan');
    const st = relayErtussen(a);
    try {
      await kWoorden(a, b);
      await kTijd(40000);
      check('de relay las niets (' + st.gelezen.length + ' berichten)', st.gelezen.length === 0);
      check('niemand zag Boef', !/Boef/.test(zegt(a) + zegt(b)));
      check('beide stopten de kamer', a.get('MP === null') && b.get('MP === null'));
    } finally { __server.relay = null; }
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
      check('geen naam, zet of groet in de tekst', !log.some(function (x) { return /Fien|Daan|hallo|zet|e2e4|"from"|opgave|vriend/.test(x.data); }));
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

  /* tot de woorden het wachtwoord van de uitwisseling zijn, weet een kamer van een speelcode niet wie er aan de
     andere kant zit: daar komt geen vriendschap uit */
  await regel('[K5] na een potje via een speelcode biedt de kaart geen vriendschap aan en zegt hij hoe het wel kan', async function (check) {
    const a = maakApparaat('Fien'), b = maakApparaat('Daan');
    await kWoorden(a, b);
    const host = a.get('MP.host') ? a : b, gast = host === a ? b : a;
    host.tik('mpGo');
    await wacht();
    check('testopzet: een potje', a.get('!!session && session.online') && b.get('!!session && session.online'));
    await geefOp(gast);
    await wacht();
    check('geen knop Vrienden worden', !kanTikken(a, 'Vrienden worden') && !kanTikken(b, 'Vrienden worden'));
    check('de kaart zegt hoe het wel kan', tekstVan(a, 'ekWacht').indexOf(K_CODE) >= 0 && tekstVan(b, 'ekWacht').indexOf(K_CODE) >= 0);
    a.ev('vrWil()');
    b.ev('vrWil()');
    await wacht();
    check('ook zonder knop geen vriend', !kGeheimen(a) && !kGeheimen(b));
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
  await regel('[K7] een potje in een kamer van voor de sleutel valt bij het openen weg, met de zin, en de app gaat de kamer niet in', async function (check) {
    const opslag = maakOpslag();
    opslag.setItem('schaakheld-samen', JSON.stringify(OUD_POTJE));
    opslag.setItem('schaakheld1', JSON.stringify({ v: 2, epoch: 0, cnt: {}, set: { badges: {} }, lww: { name: { v: 'Fien', t: 1 } }, max: { best: 0, goal: {} }, friends: {}, loc: {} }));
    const a = maakApparaat('Fien', { opslag: opslag, herstart: true });
    await wacht();
    check('de zin (' + a.scherm() + ')', a.ziet(K_OUD));
    check('het potje staat niet meer bewaard', !a.get('JSON.stringify(samenRauw() || {})').includes('potjeVanVoor1'));
    check('geen lijn naar de oude kamer', a.leven.sockets.length === 0 && a.get('MP === null'));
  });

  await regel('[K7] compat: een profiel en een afgelopen potje van de vorige release: de punten blijven, het potje van voor de sleutel valt stil weg', async function (check) {
    const opslag = maakOpslag();
    const oud = JSON.parse(JSON.stringify(OUD_POTJE));
    oud.games.potjeVanVoor1.result = { kind: 'opgave', by: 'b', ply: 2 };
    oud.games.potjeVanVoor1.shown = true;
    opslag.setItem('schaakheld-samen', JSON.stringify(oud));
    opslag.setItem('schaakheld1', JSON.stringify({ v: 2, epoch: 0, cnt: { xp: { d1: 520 }, stars: { d1: 40 } }, set: { badges: { winst: true } },
      lww: { name: { v: 'Fien', t: 1 } }, max: { best: 0, goal: {} }, friends: {}, loc: {} }));
    const a = maakApparaat('Fien', { opslag: opslag, herstart: true });
    await wacht();
    check('de punten blijven', a.get('P.xp') === 520 && a.get('P.stars') === 40);
    check('het potje staat niet meer bewaard', !a.get('JSON.stringify(samenRauw() || {})').includes('potjeVanVoor1'));
    check('geen zin: er liep geen potje', !a.ziet(K_OUD));
  });
}
