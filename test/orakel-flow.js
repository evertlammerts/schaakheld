/* Flowtests: gedrag dat binnen één app te zien is, elk op een eigen verse
   app-instantie (test/harnas.js). Elke testnaam begint met
   zijn regelnummer. Een kind tikt: het bord via onCell, knoppen op wat erop
   staat. Een opdracht klaarzetten gebeurt zoals de bestaande tests het doen. */

var POTJE = 'schaakheld-potje', RONDJES = 'schaakheld-rondjes', SAMEN_O = 'schaakheld-samen';
var START_FEN_O = toFEN(newGame());
/* twintig halve zetten zonder slag of herhaling, gelijk materiaal */
/* Turbo vraagt pas bij een zet die ertoe doet, vanaf zijn vijfde zet: na deze
   acht halve zetten speelt wit 5.Pxe5, Turbo (niet Slaapkop, die zet vaak zomaar iets) slaat terug
   met d6xe5, en zwart kan dan nog rokeren */
var VOOR_VRAAG = ['e2e4', 'e7e5', 'g1f3', 'g8f6', 'f1c4', 'f8c5', 'd2d3', 'd7d6'];
var TWINTIG = ['e2e4', 'e7e5', 'g1f3', 'g8f6', 'f1c4', 'f8c5', 'b1c3', 'b8c6', 'd2d3', 'd7d6',
  'c1g5', 'c8g4', 'h2h3', 'h7h6', 'g5h4', 'g4h5', 'a2a3', 'a7a6', 'b2b4', 'b7b5'];

function naSpelen(zetten) {
  const S = newGame();
  for (const k of zetten) {
    const m = legalMoves(S).find(function (x) { return moveKey(x) === k; });
    if (!m) throw new Error('testopzet: ' + k + ' is geen zet');
    makeMove(S, m);
  }
  return S;
}

/* het bord zoals het op het scherm staat: per veld de kleur en het stuk; en hetzelfde voor de stand na een rij zetten */
function bordOpScherm(app) {
  return app.get('(function () { var s = ""; for (var r = 7; r >= 0; r--) { for (var f = 0; f < 8; f++) {' +
    ' var e = cellEls[r * 16 + f].querySelector(".pc"); s += e ? (/\\bw\\b/.test(e.className) ? "W" : "Z") + e.textContent : "."; } s += "/"; } return s; })()');
}
function bordVan(zetten) {
  const S = naSpelen(zetten);
  let s = '';
  for (let r = 7; r >= 0; r--) {
    for (let f = 0; f < 8; f++) { const p = S.board[r * 16 + f]; s += p ? (isWhitePiece(p) ? 'W' : 'Z') + GLYPH[p.toLowerCase()] : '.'; }
    s += '/';
  }
  return s;
}
function pijlen(app) { return app.get('BD.arrows.map(function (x) { return alg(x.from) + alg(x.to) + ":" + x.cls; }).join(" ")'); }
/* de zin in de strook zonder opmaak; de tekst van de shim zet na een vet stuk een spatie die een browser niet toont */
function strookZin(app) { return app.get('$("bubble").innerHTML').replace(/<[^>]*>/g, ''); }

/* een vers kind dat rustig speelt: geen voorspelvraag en geen blunderalarm,
   zodat Turbo nooit op een tik wacht en een zet altijd doorgaat */
function nieuwKind(opties) {
  const a = maakApparaat('Mees', opties);
  a.ev('setPref("predict", false); setPref("guard", false)');
  return a;
}

function opslagMetPotje(level, zetten, extra) {
  const o = maakOpslag();
  o.setItem(POTJE, JSON.stringify(Object.assign({ v: 1, level, moves: zetten, tips: 3, drawAsked: null,
    started: 1794700000000, updated: 1794700000000 }, extra || {})));
  return o;
}
/* potjes tegen Turbo in de vorm van nu: per niveau de zetten, en desgewenst wanneer het laatst gespeeld */
function opslagMetPotjes(perNiveau, wanneer) {
  const o = maakOpslag(), games = {};
  for (const n in perNiveau) games[n] = { level: +n, moves: perNiveau[n], tips: 3, drawAsked: null, started: 1794700000000,
    updated: (wanneer && wanneer[n]) || 1794700000000, patXP: 0 };
  o.setItem(POTJE, JSON.stringify({ v: 2, games }));
  return o;
}

/* een opdracht klaarzetten in het lopende rondje, zoals de bestaande tests */
function zetOpdracht(app, fen, type, antwoorden, extra) {
  app.ev('(function () {' +
    'var S = parseFEN(' + JSON.stringify(fen) + ');' +
    'var ans = ' + JSON.stringify(antwoorden) + '.map(function (k) { return { m: legalMoves(S).find(function (x) { return moveKey(x) === k; }), info: null }; });' +
    'session.S = S;' +
    'session.task = Object.assign({ S: S, type: ' + JSON.stringify(type) + ', answers: ans, hintUsed: false }, ' + (extra || '{}') + ');' +
    'session.phase = "puzzle"; session.tries = 0; BD.mode = "puzzle"; renderBoard(); })()');
}

function wekelijks(app) {
  app.tik('tabIk');
  return tekstVan(app, 'weekCard');
}

/* een level of trofee die tijdens het spelen kwam, krijgt thuis een venster; een kind tikt dat weg */
function thuisVenstersWeg(app) {
  for (let i = 0; i < 8 && app.open(); i++) {
    if (app.ziet('Level omhoog')) app.tik('lvlOk');
    else if (app.ziet('id="trofOk"')) app.tik('trofOk');
    else break;
  }
}

/* naar huis zoals een kind: "Naar huis" als dat er staat, anders de terugknop */
async function naarHuis(app) {
  if (kanTikken(app, 'Naar huis')) { tikTekst(app, 'Naar huis'); await wacht(); }
  if (!app.open() && opSpeelscherm(app)) { app.tik('backBtn'); await wacht(); }
  thuisVenstersWeg(app);
}

/* een level omhoog legt een venster over Volgende; een kind tikt dat eerst weg */
async function volgende(app) {
  for (let i = 0; i < 8 && app.ziet('Level omhoog'); i++) app.tik('lvlOk');
  tikTekst(app, 'Volgende');
  await wacht();
}

async function rondjeGoed(app, n) {
  for (let i = 0; i < n; i++) {
    await scanGoed(app);
    if (i < n - 1) await volgende(app);
  }
}

/* de zin bij een foute poging in de Trucendoos die bij de zet past (het stuk dat maar één stuk
   aanvalt, een stuk dat Turbo pakt, of ook een truc), of null als de algemene zin "Nog niet de {truc}." hoort */
function wRij(fen, k, type) {
  const S = parseFEN(fen), m = legalMoves(S).find(function (x) { return moveKey(x) === k; });
  if (type === 'mat1') {
    const naam = moveNameNL(S, m);
    makeMove(S, m);
    let zin = /^Dat is geen schaak: Turbo speelt dan .+\. Zoek een zet die schaak geeft\.$/;
    if (inCheck(S)) {
      const a = findAttacker(S, S.kings.b, 'w'), red = legalMoves(S);
      const koning = red.find(function (x) { return x.from === S.kings.b; });
      zin = 'Na ' + naam + ' kan ' + (red.some(function (x) { return x.to === a; }) ? 'Turbo je ' + NAME_NL[S.board[a].toLowerCase()] + ' slaan.' :
        koning ? 'de koning naar ' + alg(koning.to) + '.' : 'Turbo er een stuk tussen zetten.') + ' Probeer nog een zet.';
    }
    unmakeMove(S);
    return zin;
  }
  if (type === 'vork' && patternsAfterMove(S, m).fork.length === 1)
    return 'Je ' + NAME_NL[S.board[m.from].toLowerCase()] + ' valt maar één stuk aan. Zoek een zet die twee stukken aanvalt.';
  return null;
}

/* een zin zoals een kind hem leest: een vaste tekst, of een patroon waar de naam van Turbo's antwoord in staat */
function past(rij, t) { t = t.replace(/\s+/g, ' ').replace(/ ([.,:;!?])/g, '$1').trim(); return rij instanceof RegExp ? rij.test(t) : t === rij; }

async function orakelFlow() {
  /* ================= [1.x] bewaren en verdergaan ================= */

  await regel('[1.1] na elke halve zet staat het potje bewaard, in de afgesproken vorm', async function (check) {
    const a = nieuwKind();
    await startPotje(a, 1);
    await zetEnWacht(a, 'e2e4');
    const d = opgeslagen(a, POTJE), r = d && d.games ? d.games['1'] : null;
    check('er staat een potje in ' + POTJE, !!d && typeof d === 'object');
    check('vorm {v: 2, games: {1: {level, moves, tips, drawAsked, started, updated}}}', !!d && d.v === 2 && !!r && r.level === 1 &&
      Array.isArray(r.moves) && typeof r.tips === 'number' && 'drawAsked' in r && r.started > 0 && r.updated > 0);
    check('beide halve zetten als van-naar', !!r && r.moves.length === 2 && r.moves[0] === 'e2e4' &&
      /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(r.moves[1]));
  });

  await regel('[1.1] herladen als jij aan zet bent: dezelfde stand, hetzelfde niveau, hulp die over is', async function (check) {
    /* na Pf3 valt wit de pion op e5 aan: dan heeft de Speurbril iets te tonen */
    const a = nieuwKind({ opslag: opslagMetPotje(2, ['e2e4', 'e7e5', 'g1f3', 'b8c6']) });
    a.tik('verderKaart');
    await wacht();
    tikTekst(a, 'Speurbril');
    await wacht();
    await zetEnWacht(a, 'f1c4');
    const fen = a.fen();
    const b = herlaad(a);
    await wacht();
    b.tik('verderKaart');
    await wacht();
    check('zelfde stand en wie er aan zet is', b.fen() === fen);
    check('zelfde niveau', b.get('session && session.level') === 2);
    check('de Speurbril heeft er nog 2', knopTeksten(b).some(function (t) { return /Speurbril\D*2/.test(t); }));
  });

  await regel('[1.1] herladen als Turbo aan zet is: Turbo zet', async function (check) {
    const a = nieuwKind();
    await startPotje(a, 1);
    zet(a, 'e2e4');
    drainTimers(400, 40);
    const r = turboPotje(a, 1);
    check('jouw zet staat al bewaard voor Turbo zet', !!r && r.moves && r.moves.length === 1);
    const b = herlaad(a);
    await wacht();
    b.tik('verderKaart');
    await wacht();
    check('Turbo heeft gezet en jij bent aan zet', b.get('session && session.S.hist.length') === 2 &&
      b.get('session && session.S.turn') === 'w');
  });

  await regel('[1.1] herladen na een slag en na een rokade', async function (check) {
    const zetten = ['e2e4', 'd7d5', 'e4d5', 'd8d5', 'g1f3', 'c8g4', 'f1e2', 'b8c6', 'e1g1', 'e8c8'];
    const b = nieuwKind({ opslag: opslagMetPotje(1, zetten) });
    await wacht();
    b.tik('verderKaart');
    await wacht();
    check('de stand na slag en rokades, wit aan zet', b.fen() === toFEN(naSpelen(zetten)));
  });

  await regel('[1.1] herladen terwijl je schaak staat: de koning staat rood, net als voor het herladen', async function (check) {
    const zetten = ['f2f3', 'e7e5', 'e1f2', 'd8h4'];
    const rood = function (x) { return [...x.el('board').children].filter(function (c) { return /\bcheck\b/.test(c.className); }).length; };
    const laatste = function (x) { return [...x.el('board').children].filter(function (c) { return /\blast\b/.test(c.className); }).length; };
    const a = nieuwKind({ opslag: opslagMetPotje(1, zetten) });
    await wacht();
    a.tik('verderKaart');
    await wacht();
    check('testopzet: wit staat schaak', a.get('inCheck(session.S)') === true);
    check('een rood veld, op de koning, en de laatste zet gemarkeerd', rood(a) === 1 && a.get('BD.check') === a.get('session.S.kings.w') && laatste(a) === 2);
    const b = herlaad(a);
    await wacht();
    b.tik('verderKaart');
    await wacht();
    check('na herladen dezelfde markering', rood(b) === 1 && b.get('BD.check') === b.get('session.S.kings.w') && laatste(b) === 2);
  });

  await regel('[1.1] een teruggenomen zet en een gebruikte speurbril staan ook bewaard', async function (check) {
    const a = nieuwKind({ opslag: opslagMetPotje(1, ['e2e4', 'd7d5']) });
    await wacht();
    a.tik('verderKaart');
    await wacht();
    tikTekst(a, 'Speurbril');
    await wacht();
    check('testopzet: de speurbril is gebruikt', a.get('session.tips') === 2);
    await zetEnWacht(a, 'g1f3');
    tikTekst(a, 'Zet terug');
    await wacht();
    check('testopzet: de zet is terug', a.get('session.S.hist.length') === 2);
    const b = herlaad(a);
    await wacht();
    b.tik('verderKaart');
    await wacht();
    check('na herladen de stand van na het terugnemen', b.fen() === toFEN(naSpelen(['e2e4', 'd7d5'])));
    check('en de speurbril is nog steeds gebruikt', b.get('session.tips') === 2);
  });

  await regel('[1.1] de trucbonus telt per potje en staat in het bewaarde potje: wie er al drie kreeg, krijgt er geen meer', async function (check) {
    const zetten = ['b1c3', 'e7e6', 'c3b5', 'd8e7'];
    const metDrie = nieuwKind({ opslag: opslagMetPotje(1, zetten, { patXP: 3 }) });
    await wacht();
    metDrie.tik('verderKaart');
    await wacht();
    const xp3 = metDrie.get('P.xp');
    await zetEnWacht(metDrie, 'b5c7');
    check('testopzet: de vork telt als truc', metDrie.get('P.c.pat.vork') === 1);
    check('drie bonussen al gehad in dit potje: geen trucbonus meer', metDrie.get('P.xp') === xp3);
    const zonder = nieuwKind({ opslag: opslagMetPotje(1, zetten) });
    await wacht();
    zonder.tik('verderKaart');
    await wacht();
    const xp0 = zonder.get('P.xp');
    await zetEnWacht(zonder, 'b5c7');
    check('een potje zonder dat veld telt als nul: de bonus komt', zonder.get('P.xp') === xp0 + 10);
    const r = turboPotje(zonder, 1);
    check('en het bewaarde potje telt hem', !!r && r.patXP === 1);
  });

  await regel('[1.1] een verkeerde telling van de hulp kost het potje niet en geeft niets extra', async function (check) {
    const zetten = ['b1c3', 'e7e6', 'c3b5', 'd8e7'];
    for (const tips of [99, 'x']) {
      const a = nieuwKind({ opslag: opslagMetPotje(1, zetten, { tips: tips }) });
      await wacht();
      check('tips ' + JSON.stringify(tips) + ': de Verder-kaart opent het potje', /Verder:/.test(tekstVan(a, 'verder')) && !/kan ik niet/.test(tekstVan(a, 'verder')));
      a.tik('verderKaart');
      await wacht();
      check('tips ' + JSON.stringify(tips) + ': dezelfde stand en geen hulp erbij', opSpeelscherm(a) && a.fen() === toFEN(naSpelen(zetten)) && a.get('session.tips') === 0);
    }
    const b = nieuwKind({ opslag: opslagMetPotje(1, zetten, { drawAsked: 'x', patXP: 'x' }) });
    await wacht();
    b.tik('verderKaart');
    await wacht();
    check('een verkeerde remise- en trucbonusteller: het potje opent', opSpeelscherm(b) && b.fen() === toFEN(naSpelen(zetten)));
    const xp = b.get('P.xp');
    await zetEnWacht(b, 'b5c7');
    check('en geeft geen trucbonus', b.get('P.c.pat.vork') === 1 && b.get('P.xp') === xp);
  });

  /* de app gaat direct na de hulp of het aanbod dicht, zonder zet ertussen */
  await regel('[1.1] de Speurbril gebruiken en meteen dichtdoen: na het openen is hij nog steeds gebruikt', async function (check) {
    const a = nieuwKind({ opslag: opslagMetPotje(1, ['e2e4', 'e7e5', 'g1f3', 'b8c6']) });
    await wacht();
    a.tik('verderKaart');
    await wacht();
    tikTekst(a, 'Speurbril');
    await wacht();
    check('testopzet: de speurbril is gebruikt', a.get('session.tips') === 2);
    const b = herlaad(a);
    await wacht();
    b.tik('verderKaart');
    await wacht();
    check('na het openen nog 2 over', b.get('session.tips') === 2 &&
      knopTeksten(b).some(function (t) { return /Speurbril\D*2/.test(t); }));
  });

  await regel('[1.1] remise aanbieden en meteen dichtdoen: na het openen staat het aanbod er nog', async function (check) {
    const zetten = ['e2e4', 'e7e5', 'g1f3', 'b8c6'];
    const a = nieuwKind({ opslag: opslagMetPotje(1, zetten) });
    await wacht();
    a.tik('verderKaart');
    await wacht();
    await biedRemise(a);
    check('testopzet: Turbo wil nog geen remise, het aanbod staat', !a.get('session.over') && a.get('session.drawAsked') === zetten.length);
    const b = herlaad(a);
    await wacht();
    const r = turboPotje(b, 1);
    check('het aanbod staat bewaard', !!r && r.drawAsked === zetten.length);
    b.tik('verderKaart');
    await wacht();
    check('en het potje gaat verder met dat aanbod', opSpeelscherm(b) && b.get('session.drawAsked') === zetten.length);
  });

  for (const niveau of [7, 0]) {
    await regel('[1.1] een bewaard potje op niveau ' + niveau + ', dat niet bestaat, gaat niet open maar staat op de kaart om weg te halen', async function (check) {
      const o = opslagMetPotje(niveau, ['e2e4', 'e7e5']), ruw = o.getItem(POTJE);
      const a = nieuwKind({ opslag: o });
      await wacht();
      check('de Verder-kaart zegt dat het niet open kan', zichtbaar(a, 'verder') && tekstVan(a, 'verder').indexOf('kan ik niet meer openen') >= 0 &&
        !/Verder:/.test(tekstVan(a, 'verder')));
      const b = herlaad(a);
      await wacht();
      check('het staat er na herladen nog, onveranderd', b.opslag.getItem(POTJE) === ruw);
    });
  }

  await regel('[1.1] na herladen zonder Speurbril over staat de Speurbril uit', async function (check) {
    const a = nieuwKind({ opslag: opslagMetPotje(1, ['e2e4', 'e7e5'], { tips: 0 }) });
    await wacht();
    a.tik('verderKaart');
    await wacht();
    check('testopzet: in het potje', opSpeelscherm(a) && a.get('session.tips') === 0);
    check('de knop staat uit', a.get('actionBtns.tip.disabled') === true && !kanTikken(a, 'Speurbril'));
  });

  await regel('[1.2] hervatten terwijl bewaren niet lukt: alles staat er al, dus ✔ bewaard, en Pauze meteen erna zegt Bewaard', async function (check) {
    const o = opslagMetPotje(1, ['e2e4', 'e7e5']), schrijf = o.setItem;
    o.setItem = function (k, v) { if (k === POTJE) throw new Error('vol'); return schrijf.call(this, k, v); };
    const a = nieuwKind({ opslag: o });
    await wacht();
    a.tik('verderKaart');
    await wacht();
    check('na hervatten ✔ bewaard', zichtbaar(a, 'bewaard') && /✔ bewaard/.test(tekstVan(a, 'bewaard')));
    a.tik('backBtn');
    await wacht(500);
    check('Pauze zonder zet zegt gewoon Bewaard bij zet 2', /✔ Bewaard\. Je kunt later verder bij zet 2\b/.test(toastTekst(a)));
  });

  await regel('[1.1] een potje zonder zet wordt niet bewaard: Pauze vraagt niets en zegt dat het nog niet begonnen was', async function (check) {
    const a = nieuwKind();
    await startPotje(a, 1);
    check('testopzet: in een potje', opSpeelscherm(a));
    check('zonder zet staat er niets bewaard', opgeslagen(a, POTJE) === null);
    a.tik('backBtn');
    await wacht(500);
    check('geen vraag, terug op Spelen', !a.open() && opThuis(a));
    check('na Pauze ook niet', opgeslagen(a, POTJE) === null);
    check('de melding zegt dat het nog niet begonnen was', /nog niet begonnen/.test(toastTekst(a)));
    check('geen "Verder:" voor een potje', !/Verder:/.test(tekstVan(a, 'verder')));
    await startPotje(a, 2);
    check('een ander niveau kiezen vraagt niets', !a.open() && opSpeelscherm(a) && a.get('session.level') === 2);
  });

  await regel('[1.2] de terugknop heet Pauze, in een potje en in een rondje', async function (check) {
    const a = nieuwKind();
    await startPotje(a, 1);
    check('in een potje', tekstVan(a, 'backBtn').indexOf('Pauze') >= 0);
    a.tik('backBtn');
    await wacht();
    await startOefening(a, 'scan');
    check('in een rondje', tekstVan(a, 'backBtn').indexOf('Pauze') >= 0);
  });

  await regel('[1.2] Pauze in een potje: geen vraag, terug naar Spelen, en de melding zegt bij welke zet', async function (check) {
    const a = nieuwKind();
    await startPotje(a, 1);
    await zetEnWacht(a, 'e2e4');
    a.tik('backBtn');
    await wacht(500);
    check('geen venster', !a.open());
    check('terug op Spelen', opThuis(a) && zichtbaar(a, 'view-spelen'));
    check('het potje is niet afgelopen', !!opgeslagen(a, POTJE));
    check('melding "Bewaard ... zet 2"', /Bewaard/.test(toastTekst(a)) && /zet 2\b/.test(toastTekst(a)));
  });

  await regel('[1.2] ✔ bewaard staat in beeld na elke bewaarde zet en elk antwoord', async function (check) {
    const bewaardInBeeld = function (x) { return zichtbaar(x, 'bewaard') && tekstVan(x, 'bewaard').indexOf('✔ bewaard') >= 0; };
    const a = nieuwKind();
    await startPotje(a, 1);
    check('in een potje zonder zet nog niet: er is niets bewaard', !bewaardInBeeld(a));
    await zetEnWacht(a, 'e2e4');
    const r = turboPotje(a, 1);
    check('na de zetten wel, en dan staan ze ook echt bewaard', bewaardInBeeld(a) && !!r &&
      r.moves.length === a.get('session.S.hist.length'));
    a.tik('backBtn');
    await wacht();
    await startOefening(a, 'scan');
    check('in een rondje zonder antwoord nog niet', !bewaardInBeeld(a));
    await scanGoed(a);
    check('na een antwoord wel, en het rondje staat bewaard', bewaardInBeeld(a) && !!opgeslagen(a, RONDJES));
  });

  await regel('[1.2] lukt bewaren niet, dan staat er geen "✔ bewaard" en zegt Pauze het', async function (check) {
    const weigert = function (sleutel) {
      const o = maakOpslag(), schrijf = o.setItem;
      o.setItem = function (k, v) { if (k === sleutel) throw new Error('vol'); return schrijf.call(this, k, v); };
      return o;
    };
    const a = nieuwKind({ opslag: weigert(POTJE) });
    await startPotje(a, 1);
    await zetEnWacht(a, 'e2e4');
    check('geen "✔ bewaard" in beeld', !(zichtbaar(a, 'bewaard') && /✔/.test(tekstVan(a, 'bewaard'))));
    check('wel dat het niet bewaard is', zichtbaar(a, 'bewaard') && /niet/.test(tekstVan(a, 'bewaard')));
    a.tik('backBtn');
    await wacht(500);
    check('Pauze zegt niet "Bewaard"', toastTekst(a) !== '' && !/Bewaard/.test(toastTekst(a)));
    check('en er staat geen Verder-kaart voor een potje', !/Verder:/.test(tekstVan(a, 'verder')));
    const b = nieuwKind({ opslag: weigert(RONDJES) });
    await startOefening(b, 'scan');
    await scanGoed(b);
    check('rondje: geen "✔ bewaard"', !(zichtbaar(b, 'bewaard') && /✔/.test(tekstVan(b, 'bewaard'))));
    b.tik('backBtn');
    await wacht(500);
    check('rondje: Pauze zegt niet "Bewaard"', toastTekst(b) !== '' && !/Bewaard/.test(toastTekst(b)));
  });

  await regel('[1.2] lukt bewaren later niet meer, dan blijft het laatst bewaarde staan en zegt Pauze waar het staat', async function (check) {
    const weigerLater = function (sleutel) {
      const o = maakOpslag(), schrijf = o.setItem;
      o.weiger = false;
      o.setItem = function (k, v) { if (k === sleutel && o.weiger) throw new Error('vol'); return schrijf.call(this, k, v); };
      return o;
    };
    const oa = weigerLater(POTJE);
    const a = nieuwKind({ opslag: oa });
    await startPotje(a, 1);
    await zetEnWacht(a, 'e2e4');
    const voor = opgeslagen(a, POTJE);
    check('testopzet: twee halve zetten bewaard', !!turboPotje(a, 1) && turboPotje(a, 1).moves.length === 2);
    oa.weiger = true;
    await zetEnWacht(a, 'd2d4');
    check('de balk zegt niet bewaard', zichtbaar(a, 'bewaard') && /niet/.test(tekstVan(a, 'bewaard')) && !/✔/.test(tekstVan(a, 'bewaard')));
    check('het laatst bewaarde staat er nog', JSON.stringify(opgeslagen(a, POTJE)) === JSON.stringify(voor));
    a.tik('backBtn');
    await wacht(500);
    check('Pauze zegt waar het potje staat, zonder "Bewaard."', /zet 2\b/.test(toastTekst(a)) && !/Bewaard\./.test(toastTekst(a)));
    check('de Verder-kaart toont wat er echt bewaard is', /Zet 2\b/.test(tekstVan(a, 'verder')));
    const ob = weigerLater(RONDJES);
    const b = nieuwKind({ opslag: ob });
    await startOefening(b, 'scan');
    await scanGoed(b);
    check('testopzet: opdracht 1 bewaard', !!opgeslagen(b, RONDJES) && opgeslagen(b, RONDJES).scan.round === 1);
    ob.weiger = true;
    await volgende(b);
    await scanGoed(b);
    check('rondje: de balk zegt niet bewaard', /niet/.test(tekstVan(b, 'bewaard')) && !/✔/.test(tekstVan(b, 'bewaard')));
    check('rondje: opdracht 1 staat er nog', opgeslagen(b, RONDJES).scan.round === 1);
    b.tik('backBtn');
    await wacht(500);
    check('rondje: Pauze zegt bij welke opdracht het verder gaat', /opdracht 2\b/.test(toastTekst(b)) && !/Bewaard\./.test(toastTekst(b)));
  });

  await regel('[1.2] een rondje zonder afgemaakte opdracht zegt bij Pauze dat er nog niets bewaard is', async function (check) {
    const a = nieuwKind();
    await startOefening(a, 'scan');
    a.tik('backBtn');
    await wacht(500);
    check('melding "nog geen opdracht af"', toastTekst(a).indexOf('Nog geen opdracht af, dus er is nog niets bewaard') >= 0);
  });

  await regel('[1.2] de denkwolk gaat eerst dicht en zijn droombord blijft niet bewaard', async function (check) {
    const a = nieuwKind();
    await startPotje(a, 1);
    await zetEnWacht(a, 'e2e4');
    const echt = a.fen();
    tikTekst(a, 'Denkwolk');
    await wacht();
    await zetEnWacht(a, 'd2d4');
    a.tik('backBtn');
    await wacht(500);
    thuisVenstersWeg(a);
    check('na Pauze op Spelen', opThuis(a));
    a.tik('verderKaart');
    await wacht();
    check('verder spelen geeft de echte stand, niet de droom', a.fen() === echt && !a.get('!!(session && session.cloud)'));
  });

  /* één potje tegen Turbo per niveau; een niveau kiezen vraagt nooit iets */
  const niveauKnop = function (a, n) { return a.el('modalBox').querySelectorAll('[data-lvl="' + n + '"]')[0]; };
  const kiezerOpen = async function (a) {
    if (heeftKlik(a, 'spelTurbo')) { naarSpelen(a); a.tik('spelTurbo'); } else a.ev('startGameFlow()');
    await wacht();
  };
  const zettenVan = function (a) { return JSON.stringify(a.get('session.S.hist.map(function (h) { return moveKey(h.m); })')); };

  await regel('[1.3] met een bewaard potje zegt Tegen Turbo bij zijn niveau "Verder · zet {n}", en geen vraag', async function (check) {
    const a = nieuwKind({ opslag: opslagMetPotje(2, ['e2e4', 'e7e5']) });
    await kiezerOpen(a);
    tikEl(a, niveauKnop(a, 2), 'niveau 2');
    check('niveau 2: Verder · zet 2', /Verder · zet 2/.test(tekstVan(a, 'kiesGo')));
    tikEl(a, niveauKnop(a, 1), 'niveau 1');
    const een = a.scherm();
    tikEl(a, niveauKnop(a, 3), 'niveau 3');
    check('niveau 1 en 3: hun eigen zin', /Doet soms een dutje/.test(een) && /Kijkt ver vooruit/.test(a.scherm()));
    check('geen aparte knop en geen waarschuwing', !kanTikken(a, 'Verder spelen') && !/opgeven|Een nieuw potje/i.test(a.scherm()));
  });

  await regel('[1.3] een ander niveau kiezen begint daar een nieuw potje, zonder vraag, en het bewaarde potje blijft staan', async function (check) {
    const zetten = ['e2e4', 'e7e5'];
    const a = nieuwKind({ opslag: opslagMetPotje(2, zetten) });
    const voor = JSON.stringify(a.get('[P.c.gamesPlayed, P.xp, wkGet(curWeek(), "potjes2")]'));
    await startPotje(a, 1);
    check('een nieuw potje op niveau 1, zonder vraag', !a.open() && opSpeelscherm(a) && a.get('session.level') === 1 && a.fen() === START_FEN_O);
    await zetEnWacht(a, 'd2d4');
    check('het potje op niveau 2 staat er nog', !!turboPotje(a, 2) && JSON.stringify(turboPotje(a, 2).moves) === JSON.stringify(zetten));
    check('geen teller veranderd', JSON.stringify(a.get('[P.c.gamesPlayed, P.xp, wkGet(curWeek(), "potjes2")]')) === voor);
  });

  await regel('[4.13] een potje op niveau 1 en een op niveau 2 blijven allebei staan, ook na herladen, en elk niveau opent zijn eigen potje', async function (check) {
    const a = nieuwKind();
    await startPotje(a, 1);
    await zetEnWacht(a, 'e2e4');
    a.tik('backBtn');
    await wacht();
    await startPotje(a, 2);
    check('niveau 2 begint zonder vraag een nieuw potje', !a.open() && opSpeelscherm(a) && a.get('session.level') === 2 && a.fen() === START_FEN_O);
    await zetEnWacht(a, 'd2d4');
    a.tik('backBtn');
    await wacht();
    const z1 = JSON.stringify(turboPotje(a, 1) && turboPotje(a, 1).moves), z2 = JSON.stringify(turboPotje(a, 2) && turboPotje(a, 2).moves);
    check('testopzet: allebei bewaard', /e2e4/.test(z1) && /d2d4/.test(z2));
    const b = herlaad(a);
    await wacht();
    check('na herladen staan ze er allebei', JSON.stringify(turboPotje(b, 1).moves) === z1 && JSON.stringify(turboPotje(b, 2).moves) === z2);
    await startPotje(b, 1);
    check('niveau 1 opent zijn eigen potje, zonder vraag', !b.open() && b.get('session.level') === 1 && zettenVan(b) === z1);
    b.tik('backBtn');
    await wacht();
    await startPotje(b, 2);
    check('niveau 2 ook', !b.open() && b.get('session.level') === 2 && zettenVan(b) === z2);
  });

  await regel('[4.13] opgeven op het ene niveau laat het potje op het andere staan; Alles wissen haalt ze allemaal weg', async function (check) {
    const a = nieuwKind({ opslag: opslagMetPotjes({ 1: ['e2e4', 'e7e5'], 3: ['d2d4', 'd7d5'] }) });
    await startPotje(a, 1);
    check('testopzet: niveau 1 gaat verder', a.get('session.level') === 1 && a.get('session.S.hist.length') === 2);
    await geefOp(a);
    check('niveau 1 is weg, niveau 3 staat er nog', turboPotje(a, 1) === null && JSON.stringify(turboPotje(a, 3).moves) === JSON.stringify(['d2d4', 'd7d5']));
    const b = nieuwKind({ opslag: opslagMetPotjes({ 1: ['e2e4', 'e7e5'], 3: ['d2d4', 'd7d5'] }) });
    b.tik('setBtn');
    await wacht();
    b.tik('setReset');
    await wacht();
    b.tik('rstGo');
    await wacht();
    check('Alles wissen: geen potje meer', opgeslagen(b, POTJE) === null);
  });

  await regel('[4.13] de Verder-kaart toont het potje dat het laatst gespeeld is, en Verder opent dat potje', async function (check) {
    /* het hogere niveau is het laatst gespeeld: zo zegt de test iets over de volgorde, niet over het laagste niveau */
    const a = nieuwKind({ opslag: opslagMetPotjes({ 1: ['e2e4', 'e7e5'], 3: ['d2d4', 'd7d5', 'c2c4', 'e7e6'] }, { 1: 1794700001000, 3: 1794700009000 }) });
    await wacht();
    check('de kaart noemt Super Turbo', /Super Turbo/.test(tekstVan(a, 'verderKaart')) && !/Slaapkop Turbo/.test(tekstVan(a, 'verderKaart')));
    a.tik('verderKaart');
    await wacht();
    check('Verder opent het potje op niveau 3', opSpeelscherm(a) && a.get('session.level') === 3 && a.get('session.S.hist.length') === 4);
  });

  await regel('[4.13] compat: een potje van de vorige vorm hoort daarna bij zijn niveau, naast een nieuw potje op een ander niveau', async function (check) {
    const a = nieuwKind({ opslag: opslagMetPotje(3, ['e2e4', 'e7e5']) });
    await kiezerOpen(a);
    tikEl(a, niveauKnop(a, 3), 'niveau 3');
    check('niveau 3: Verder · zet 2', /Verder · zet 2/.test(tekstVan(a, 'kiesGo')));
    a.ev('closeModal()');
    await startPotje(a, 1);
    await zetEnWacht(a, 'g1f3');
    const d = opgeslagen(a, POTJE);
    check('in de nieuwe vorm, met het oude potje op niveau 3', !!d && d.v === 2 && JSON.stringify(turboPotje(a, 3).moves) === JSON.stringify(['e2e4', 'e7e5']) &&
      /g1f3/.test(JSON.stringify(turboPotje(a, 1).moves)));
    check('het oude potje heeft de vorm van de andere, zonder eigen versie', !('v' in turboPotje(a, 3)) && turboPotje(a, 3).level === 3);
    a.tik('backBtn');
    await wacht();
    await startPotje(a, 3);
    check('niveau 3 opent het oude potje', a.get('session.level') === 3 && zettenVan(a) === JSON.stringify(['e2e4', 'e7e5']));
  });

  await regel('[1.3] opgeven via ⋯ voor twintig halve zetten verandert geen teller; daarna telt het als een gespeeld potje', async function (check) {
    const tellers = '[P.c.gamesPlayed, wkGet(curWeek(), "potjes2")]';
    const a = nieuwKind({ opslag: opslagMetPotje(2, TWINTIG.slice(0, 6)) });
    await wacht();
    a.tik('verderKaart');
    await wacht();
    const aVoor = JSON.stringify(a.get(tellers));
    await geefOp(a);
    check('testopzet: opgegeven', a.get('!!(session && session.over)'));
    check('voor twintig halve zetten: geen teller', JSON.stringify(a.get(tellers)) === aVoor);
    const c = nieuwKind({ opslag: opslagMetPotje(2, TWINTIG) });
    await wacht();
    c.tik('verderKaart');
    await wacht();
    const cVoor = c.get(tellers);
    await geefOp(c);
    const na = c.get(tellers);
    check('na twintig halve zetten: een gespeeld potje, ook in de week', na[0] === cVoor[0] + 1 && na[1] === cVoor[1] + 1);
  });

  await regel('[4.13] Weghalen haalt alleen het potje weg dat niet te lezen is; de kiezer zegt het bij zijn niveau', async function (check) {
    const o = maakOpslag();
    o.setItem(POTJE, JSON.stringify({ v: 2, games: {
      1: { level: 1, moves: ['e2e4', 'e7e5'], tips: 3, drawAsked: null, started: 1794700000000, updated: 1794700000000, patXP: 0 },
      2: { level: 2, moves: ['e2e4', 'e2e4'], tips: 3, drawAsked: null, started: 1794700000000, updated: 1794700000000, patXP: 0 } } }));
    const a = nieuwKind({ opslag: o });
    await wacht();
    await kiezerOpen(a);
    tikEl(a, niveauKnop(a, 2), 'niveau 2');
    const bijTurbo = tekstVan(a, 'kiesZin');
    tikEl(a, niveauKnop(a, 1), 'niveau 1');
    check('de kiezer zegt bij Turbo dat het potje niet open kan, en bij Slaapkop Turbo niet (' + bijTurbo + ' | ' + tekstVan(a, 'kiesZin') + ')',
      bijTurbo === 'Je potje hier kan ik niet meer openen. Een nieuw potje haalt het weg.' && !/kan ik niet/.test(tekstVan(a, 'kiesZin')));
    a.ev('closeModal()');
    await wacht();
    check('testopzet: de kaart zegt dat een potje niet open kan', /kan ik niet meer openen/.test(tekstVan(a, 'verder')));
    tikTekst(a, 'Weghalen');
    await wacht();
    check('alleen het potje op niveau 2 is weg', !!turboPotje(a, 1) && !turboPotje(a, 2) && /Verder: je potje tegen Slaapkop Turbo/.test(tekstVan(a, 'verder')));
  });

  await regel('[4.13] een potje onder de sleutel van een ander niveau is niet te lezen', async function (check) {
    const o = maakOpslag();
    o.setItem(POTJE, JSON.stringify({ v: 2, games: {
      2: { level: 1, moves: ['e2e4', 'e7e5'], tips: 3, drawAsked: null, started: 1794700000000, updated: 1794700000000, patXP: 0 } } }));
    const a = nieuwKind({ opslag: o });
    await wacht();
    check('de kaart zegt dat het niet open kan', /kan ik niet meer openen/.test(tekstVan(a, 'verder')) && !/Verder: je potje tegen/.test(tekstVan(a, 'verder')));
  });

  await regel('[4.13] de kaart noemt Turbo zonder plaatje, ook in de regel Ook nog', async function (check) {
    const a = nieuwKind({ opslag: opslagMetPotje(1, ['e2e4', 'e7e5']) });
    a.opslag.setItem(RONDJES, JSON.stringify({ scan: { round: 2, earned: 6 } }));
    const b = herlaad(a);
    await wacht();
    const t = tekstVan(b, 'verder');
    check('testopzet: het potje en het rondje staan op de kaart', /Slaapkop Turbo/.test(t) && /Ook nog/.test(t));
    check('geen plaatje in de kaart', !/😴|🐲|🚀/.test(t));
  });

  /* een uitleg onder het bord hoort bij zijn eigen opdracht */
  await regel('[2.1] de uitleg onder het bord van een oefening staat niet onder het bord van een potje erna', async function (check) {
    const a = nieuwKind();
    await startOefening(a, 'trucs');
    await wacht();
    check('testopzet: de oefening heeft een uitleg onder het bord', zichtbaar(a, 'hulpZin') && tekstVan(a, 'hulpZin').length > 0);
    a.tik('backBtn');
    await wacht();
    await startPotje(a, 1);
    check('in het potje tegen Turbo geen uitleg van de oefening', !zichtbaar(a, 'hulpZin'));
  });

  await regel('[4.13] Revanche tegen Turbo laat een potje dat niet te lezen is op een ander niveau staan', async function (check) {
    const o = maakOpslag();
    o.setItem(POTJE, JSON.stringify({ v: 2, games: {
      1: { level: 1, moves: ['e2e4', 'f7f6', 'd2d4', 'g7g5'], tips: 3, drawAsked: null, started: 1794700000000, updated: 1794700009000, patXP: 0 },
      2: { level: 2, moves: ['e2e4', 'e2e4'], tips: 3, drawAsked: null, started: 1794700000000, updated: 1794700000000, patXP: 0 } } }));
    const a = nieuwKind({ opslag: o });
    await wacht();
    await startPotje(a, 1);
    check('testopzet: het potje op niveau 1 gaat verder', a.get('session.level') === 1 && a.get('session.S.hist.length') === 4);
    await zetEnWacht(a, 'd1h5');
    check('testopzet: mat', a.get('!!(session && session.over)'));
    tikTekst(a, 'Revanche');
    await wacht();
    check('het onleesbare potje op niveau 2 staat er nog', /"2":\{[^}]*"e2e4","e2e4"/.test(a.opslag.getItem(POTJE) || ''));
  });

  /* ================= [7.5.x] een potje tegen Turbo telt één keer ================= */

  /* wat een kind verdiend heeft: elke teller als som over de apparaten, de trofeeën, de winsten van vandaag per sterkte,
     de weekdoel-bonus en de XP in de balk */
  const verdiendNu = function (a) {
    return a.get('(function () { var c = {}; for (var k in DOC.cnt) { var s = 0; for (var d in DOC.cnt[k]) s += +DOC.cnt[k][d] || 0; c[k] = s; }' +
      ' return { cnt: c, badges: Object.keys(DOC.set.badges).filter(function (b) { return DOC.set.badges[b]; }).sort(),' +
      ' dag: Object.assign({}, P.day && P.day.winsByLvl), goal: JSON.stringify(DOC.max.goal || {}), xp: P.xp }; })()');
  };
  /* wat er tussen twee momenten bij kwam: per teller het verschil, de nieuwe trofeeën en de winsten van vandaag */
  const verschilVerdiend = function (voor, na) {
    const uit = {};
    for (const k of Object.keys(Object.assign({}, voor.cnt, na.cnt))) { const d = (na.cnt[k] || 0) - (voor.cnt[k] || 0); if (d) uit[k] = d; }
    const nieuw = na.badges.filter(function (b) { return voor.badges.indexOf(b) < 0; });
    if (nieuw.length) uit.trofeeen = nieuw.join(',');
    for (const l of Object.keys(Object.assign({}, voor.dag, na.dag))) { const d = (na.dag[l] || 0) - (voor.dag[l] || 0); if (d) uit['vandaag' + l] = d; }
    if (na.goal !== voor.goal) uit.weekdoel = na.goal;
    if (na.xp - voor.xp !== (uit.xp || 0)) uit.xpBuitenTeller = na.xp - voor.xp - (uit.xp || 0);
    return uit;
  };
  const alsTekst = function (o) { return JSON.stringify(Object.keys(o).sort().map(function (k) { return [k, o[k]]; })); };
  /* de tellers van de week erbij, zoals bumpWeek ze schrijft: elke weekteller telt ook de dag mee */
  const metWeek = function (a, o, week) {
    const w = 'wk.' + a.get('curWeek()') + '.', uit = Object.assign({}, o);
    let n = 0;
    for (const s in week) { uit[w + s] = week[s]; n += week[s]; }
    if (n) uit[w + 'd' + a.get('dagIdx()')] = n;
    return uit;
  };

  /* 1.e4 f6 2.d4 g5: wit zet mat met Dh5. 1.f3 e5: na 2.g4 zet Turbo mat met Dh4. De kortste pat (Sam Loyd): na deze
     achttien halve zetten zet 10.De6 zwart pat. */
  const MAT_DOOR_KIND = ['e2e4', 'f7f6', 'd2d4', 'g7g5'], MAT_DOOR_TURBO = ['f2f3', 'e7e5'];
  const PAT_NA_19 = ['e2e3', 'a7a5', 'd1h5', 'a8a6', 'h5a5', 'h7h5', 'h2h4', 'a6h6', 'a5c7', 'f7f6', 'c7d7', 'e8f7', 'd7b7', 'd8d3',
    'b7b8', 'd3h7', 'b8c8', 'f7g6'];
  /* een bewaard potje zoals de app het vandaag schrijft, met desgewenst meer velden, zoals het merk dat het al telde */
  const opslagMetRecord = function (niveau, zetten, extra) {
    const o = maakOpslag(), games = {};
    games[niveau] = Object.assign({ level: niveau, moves: zetten, tips: 3, drawAsked: null, started: 1794700000000, updated: 1794700000000,
      patXP: 0, herhaalGezegd: null }, extra || {});
    o.setItem(POTJE, JSON.stringify({ v: 2, games: games }));
    return o;
  };
  const totHetEinde = async function (a) { for (let i = 0; i < 60 && !a.get('!!(session && session.over)'); i++) await wacht(500); };
  /* elk soort einde vanuit een bewaard potje, met de tik van het kind die het brengt */
  const EINDES = [
    { soort: 'het kind zet mat', zetten: MAT_DOOR_KIND, doe: async function (a) { await zetEnWacht(a, 'd1h5'); }, kop: 'Gewonnen!', zin: 'Schaakmat! Ik buig voor jou.' },
    { soort: 'Turbo zet mat', niveau: 3, zetten: MAT_DOOR_TURBO, doe: async function (a) { zet(a, 'g2g4'); await totHetEinde(a); },
      kop: 'Turbo wint dit potje', zin: 'Schaakmat. Goed volgehouden!' },
    { soort: 'opgeven na twintig halve zetten', zetten: TWINTIG, doe: geefOp, kop: 'Turbo wint dit potje', zin: 'Je gaf op.' },
    { soort: 'remise na twintig halve zetten', zetten: TWINTIG, doe: biedRemise, kop: 'Gelijkspel!', zin: 'Remise afgesproken' },
    { soort: 'pat na negentien halve zetten', zetten: PAT_NA_19, doe: async function (a) { await zetEnWacht(a, 'c8e6'); }, kop: 'Gelijkspel!', zin: 'Pat!' },
    { soort: 'opgeven na zes halve zetten', zetten: TWINTIG.slice(0, 6), doe: geefOp, kop: 'Turbo wint dit potje', zin: 'Je gaf op.' }
  ];
  const eindeVan = function (soort) { return EINDES.filter(function (e) { return e.soort === soort; })[0]; };
  /* het bewaarde potje hervatten zoals een kind, het laten eindigen, en wat er tussen vlak voor het einde en de kaart bij kwam */
  const speelEinde = async function (e, opties) {
    opties = opties || {};
    const a = nieuwKind({ opslag: opties.opslag || opslagMetRecord(opties.niveau || e.niveau || 2, e.zetten, opties.record) });
    await wacht();
    a.tik('verderKaart');
    await wacht();
    const geladen = a.get('!!session && session.kind === "game" && !session.over && session.S.hist.length === ' + e.zetten.length);
    if (opties.klaar) a.ev(opties.klaar);
    const voor = verdiendNu(a);
    await e.doe(a);
    await wacht(2000);
    return { a: a, geladen: geladen, over: a.get('!!(session && session.over)'), verschil: verschilVerdiend(voor, verdiendNu(a)),
      kaart: zichtbaar(a, 'eindkaart') ? tekstVan(a, 'eindkaart') : '', strook: tekstVan(a, 'bubble') };
  };
  const TELDE_AL = 'Dit potje telde de eerste keer al.';

  /* een weekdoel dat dit einde haalt: één keer winnen van Turbo, of nog één potje tot twee potjes tegen Turbo */
  const DOEL_EEN_WINST = 'setPref("weekGoal", { kind: "wins", n: 1, lvl: 2 })';
  const DOEL_NOG_EEN_POTJE = 'setPref("weekGoal", { kind: "potjes", n: 2, lvl: 2 }); bump("wk." + curWeek() + ".potjes2", 1)';
  /* een eerste einde telt precies zoals vandaag: per soort einde wat er bij komt, en de XP-regel op de kaart; een gehaald
     weekdoel geeft 60 XP buiten de teller om (een max-register) en een trofee op de kaart */
  const EERSTE_KEER = [
    ['het kind zet mat op niveau 2', 'het kind zet mat', 2, null, { xp: 100, wins: 1, 'c.gamesPlayed': 1, 'c.winsL2': 1, trofeeen: 'potje,turbo2,winst', vandaag2: 1 },
      { potjes2: 1, wins2: 1 }],
    ['het kind zet mat op niveau 2 en haalt het weekdoel "1 keer winnen van Turbo"', 'het kind zet mat', 2, DOEL_EEN_WINST,
      { xp: 100, wins: 1, 'c.gamesPlayed': 1, 'c.winsL2': 1, trofeeen: 'potje,turbo2,winst', vandaag2: 1 }, { potjes2: 1, wins2: 1 }, { weekdoel: true }],
    ['opgeven na twintig halve zetten haalt het weekdoel "2 potjes tegen Turbo"', 'opgeven na twintig halve zetten', 2, DOEL_NOG_EEN_POTJE,
      { xp: 15, 'c.gamesPlayed': 1, trofeeen: 'potje' }, { potjes2: 1 }, { weekdoel: true }],
    ['het kind zet mat op niveau 1, met al twee winsten vandaag', 'het kind zet mat', 1, 'ensureDay(); P.day.winsByLvl[1] = 2; saveP()',
      { xp: 15, wins: 1, 'c.gamesPlayed': 1, trofeeen: 'potje,winst', vandaag1: 1 }, { potjes1: 1, wins1: 1 }, { moe: true }],
    ['het kind zet mat op niveau 3', 'het kind zet mat', 3, null, { xp: 180, wins: 1, 'c.gamesPlayed': 1, 'c.winsL3': 1, trofeeen: 'potje,raket,winst', vandaag3: 1 },
      { potjes3: 1, wins3: 1 }],
    ['Turbo zet mat', 'Turbo zet mat', 3, null, { xp: 15, 'c.gamesPlayed': 1, trofeeen: 'potje' }, { potjes3: 1 }],
    ['opgeven na twintig halve zetten', 'opgeven na twintig halve zetten', 2, null, { xp: 15, 'c.gamesPlayed': 1, trofeeen: 'potje' }, { potjes2: 1 }],
    ['remise na twintig halve zetten', 'remise na twintig halve zetten', 2, null, { xp: 30, 'c.gamesPlayed': 1, trofeeen: 'potje' }, { potjes2: 1 }],
    ['pat na negentien halve zetten, een einde dat het bord afdwingt', 'pat na negentien halve zetten', 2, null, { xp: 30, 'c.gamesPlayed': 1, trofeeen: 'potje' },
      { potjes2: 1 }],
    ['opgeven na zes halve zetten', 'opgeven na zes halve zetten', 2, null, {}, {}]
  ];
  for (const [naam, soort, niveau, klaar, verwacht, week, bij] of EERSTE_KEER) {
    await regel('[7.5.1] een eerste einde telt zoals altijd: ' + naam, async function (check) {
      const r = await speelEinde(eindeVan(soort), { niveau: niveau, klaar: klaar });
      check('testopzet: het potje laadde en is uit', r.geladen && r.over);
      const v = metWeek(r.a, verwacht, week);
      if (bij && bij.weekdoel) { v.weekdoel = JSON.stringify({ [r.a.get('curWeek()')]: 60 }); v.xpBuitenTeller = 60; }
      check('precies deze tellers (' + alsTekst(r.verschil) + ', verwacht ' + alsTekst(v) + ')', alsTekst(r.verschil) === alsTekst(v));
      check('de XP-regel op de kaart (' + r.kaart + ')', verwacht.xp ? r.kaart.indexOf('+' + verwacht.xp + ' XP') >= 0 && r.kaart.indexOf(TELDE_AL) < 0 :
        r.kaart.indexOf('Dit potje telt niet mee: het was korter dan tien zetten.') >= 0);
      if (bij && bij.weekdoel) check('het weekdoel als trofee op de kaart', r.kaart.indexOf('Weekdoel gehaald!') >= 0 && r.a.get('goalDoneWeek(curWeek())'));
      if (bij && bij.moe) check('Turbo die moe is, zegt het in de strook (' + r.strook + ')', /^Ik ben moe van al dat verliezen\./.test(r.strook));
    });
  }

  for (const [soort, niveau, xp] of [['het kind zet mat', 2, 100], ['remise na twintig halve zetten', 2, 30], ['Turbo zet mat', 3, 15]]) {
    await regel('[7.5.2] na een einde dat telt (' + soort + ') draagt het potje het merk met de XP van dat einde', async function (check) {
      const r = await speelEinde(eindeVan(soort), { niveau: niveau });
      check('testopzet: het einde gaf ' + xp + ' XP', r.over && r.verschil.xp === xp);
      const merk = r.a.get('JSON.stringify(potjeInhoud().geteld)');
      check('het merk (' + merk + ')', merk === JSON.stringify({ xp: xp }));
    });
  }
  await regel('[7.5.2] een einde dat niets telde (opgeven na zes halve zetten), laat geen merk', async function (check) {
    const r = await speelEinde(eindeVan('opgeven na zes halve zetten'));
    check('testopzet: het einde telde niets', r.over && alsTekst(r.verschil) === '[]');
    check('geen merk', !r.a.get('"geteld" in potjeInhoud()') && !r.a.get('session.geteld'));
  });

  for (const e of EINDES) {
    await regel('[7.5.3] een later einde van een potje dat al telde (' + e.soort + '): geen teller, geen XP, geen winst van vandaag en geen trofee; ' +
      'de kaart toont de nieuwe uitslag en in plaats van de XP "' + TELDE_AL + ' Die 100 XP heb je nog!"', async function (check) {
      const r = await speelEinde(e, { record: { geteld: { xp: 100 } } });
      check('testopzet: het potje laadde en is uit', r.geladen && r.over);
      check('niets veranderd (' + alsTekst(r.verschil) + ')', alsTekst(r.verschil) === '[]');
      check('de uitslag (' + r.kaart + ')', r.kaart.indexOf(e.kop) >= 0 && r.kaart.indexOf(e.zin) >= 0);
      check('de zin dat het potje al telde', r.kaart.indexOf(TELDE_AL + ' Die 100 XP heb je nog!') >= 0);
      check('geen XP en geen reden dat het niet meetelt', !/\+\d+ XP/.test(r.kaart) && r.kaart.indexOf('telt niet mee') < 0);
      check('Revanche en Naar huis', kanTikken(r.a, 'Revanche') && kanTikken(r.a, 'Naar huis'));
    });
  }
  for (const [soort, doel, klaar] of [['het kind zet mat', '1 keer winnen van Turbo', DOEL_EEN_WINST],
    ['opgeven na twintig halve zetten', '2 potjes tegen Turbo, met één gespeeld', DOEL_NOG_EEN_POTJE]]) {
    await regel('[7.5.3] een later einde van een potje dat al telde (' + soort + ') haalt het weekdoel "' + doel + '" niet: geen bonus en geen trofee', async function (check) {
      const r = await speelEinde(eindeVan(soort), { record: { geteld: { xp: 100 } }, klaar: klaar });
      check('testopzet: het potje laadde en is uit', r.geladen && r.over);
      check('niets veranderd (' + alsTekst(r.verschil) + ')', alsTekst(r.verschil) === '[]');
      check('het weekdoel staat nog open', r.a.get('!!P.weekGoal && !goalDoneWeek(curWeek())'));
      check('geen weekdoel op de kaart (' + r.kaart + ')', r.kaart.indexOf(TELDE_AL) >= 0 && r.kaart.indexOf('Weekdoel') < 0);
    });
  }

  await regel('[7.5.4] een merk zonder bedrag: de kaart zegt alleen "' + TELDE_AL + '"', async function (check) {
    const r = await speelEinde(eindeVan('het kind zet mat'), { record: { geteld: { xp: 0 } } });
    check('testopzet: het potje laadde, is uit en telde niets', r.geladen && r.over && alsTekst(r.verschil) === '[]');
    check('alleen de eerste zin (' + r.kaart + ')', r.kaart.indexOf(TELDE_AL) >= 0 && r.kaart.indexOf('heb je nog') < 0 && !/\d XP/.test(r.kaart));
  });
  await regel('[7.5.4] de zin over het merk staat als rustige regel met een harde spatie voor XP, en Turbo die moe is, zegt niets', async function (check) {
    const r = await speelEinde(eindeVan('het kind zet mat'), { niveau: 1, record: { geteld: { xp: 180 } }, klaar: 'ensureDay(); P.day.winsByLvl[1] = 2; saveP()' });
    const html = r.a.get('document.getElementById("eindkaart").innerHTML');
    check('testopzet: het potje laadde, is uit en telde niets', r.geladen && r.over && alsTekst(r.verschil) === '[]');
    check('de XP uit het merk (' + r.kaart + ')', r.kaart.indexOf(TELDE_AL + ' Die 180 XP heb je nog!') >= 0);
    check('een harde spatie tussen het getal en XP', html.indexOf('180\u00a0XP') >= 0 && !/\d XP/.test(html));
    check('niet in de opmaak van de XP', !/class="ek-xp"[^>]*>Dit potje/.test(html));
    check('de strook zegt de uitslag, niet dat Turbo moe is (' + r.strook + ')', r.strook === 'Gewonnen!');
  });

  await regel('[7.5.5] in een potje dat al telde geeft de denk-bonus op de zet die mat zet 5 XP, en verder verandert er niets', async function (check) {
    const r = await speelEinde(eindeVan('het kind zet mat'), { record: { geteld: { xp: 100 } }, klaar: 'patFull = true' });
    check('testopzet: het potje laadde en is uit', r.geladen && r.over);
    check('alleen de denk-bonus (' + alsTekst(r.verschil) + ')', alsTekst(r.verschil) === alsTekst({ xp: 5, 'c.patienceBonus': 1 }));
  });

  await regel('[7.5.6] het merk gaat mee: na een zet en een herlading draagt het bewaarde potje het nog, het einde telt niets, en Revanche begint zonder merk', async function (check) {
    const a = nieuwKind({ opslag: opslagMetRecord(2, TWINTIG, { geteld: { xp: 100 } }) });
    await wacht();
    a.tik('verderKaart');
    await wacht();
    await zetEnWacht(a, 'a3a4');
    await wacht(3000);
    const r1 = turboPotje(a, 2);
    check('testopzet: Turbo zette terug', !!r1 && r1.moves.length === 22);
    check('na de zet staat het merk bewaard', !!r1 && JSON.stringify(r1.geteld) === JSON.stringify({ xp: 100 }));
    const b = herlaad(a);
    await wacht();
    check('na de herlading staat het er nog', JSON.stringify((turboPotje(b, 2) || {}).geteld) === JSON.stringify({ xp: 100 }));
    b.tik('verderKaart');
    await wacht();
    const voor = verdiendNu(b);
    await geefOp(b);
    await wacht(2000);
    check('testopzet: opgegeven na tweeëntwintig halve zetten', b.get('!!(session && session.over) && session.S.hist.length === 22'));
    check('het einde telt niets (' + alsTekst(verschilVerdiend(voor, verdiendNu(b))) + ')', alsTekst(verschilVerdiend(voor, verdiendNu(b))) === '[]');
    check('de kaart zegt dat het al telde', tekstVan(b, 'eindkaart').indexOf(TELDE_AL + ' Die 100 XP heb je nog!') >= 0);
    tikTekst(b, 'Revanche');
    await wacht();
    await zetEnWacht(b, 'e2e4');
    const nieuw = turboPotje(b, 2);
    check('Revanche: een nieuw potje, bewaard zonder merk', !!nieuw && nieuw.moves[0] === 'e2e4' && !('geteld' in nieuw) && !b.get('session.geteld'));
  });

  /* het bewaarde potje van elke vorm: wat een app van vandaag schreef, telt nog; een merk dat niet te lezen is, telt als geteld */
  await regel('[7.5.7] compat: een bewaard potje van vandaag, in de vorm van nu en in de vorige vorm, laadt en telt bij zijn einde als eerste einde', async function (check) {
    /* elk niveau van vandaag, met wat een eerste winst daar vandaag geeft */
    const PER_NIVEAU = {
      1: ['Slaapkop Turbo', { xp: 40, wins: 1, 'c.gamesPlayed': 1, trofeeen: 'potje,winst', vandaag1: 1 }, { potjes1: 1, wins1: 1 }],
      2: ['Turbo', { xp: 100, wins: 1, 'c.gamesPlayed': 1, 'c.winsL2': 1, trofeeen: 'potje,turbo2,winst', vandaag2: 1 }, { potjes2: 1, wins2: 1 }],
      3: ['Super Turbo', { xp: 180, wins: 1, 'c.gamesPlayed': 1, 'c.winsL3': 1, trofeeen: 'potje,raket,winst', vandaag3: 1 }, { potjes3: 1, wins3: 1 }]
    };
    for (const niveau of [2, 1, 3]) for (const [vorm, opslag] of [['de vorm van nu', opslagMetRecord(niveau, MAT_DOOR_KIND)], ['de vorige vorm', opslagMetPotje(niveau, MAT_DOOR_KIND)]]) {
      const [naam, verwacht, week] = PER_NIVEAU[niveau], wat = vorm + ', niveau ' + niveau;
      const a = nieuwKind({ opslag: opslag });
      await wacht();
      check(wat + ': de Verder-kaart noemt het potje', tekstVan(a, 'verder').indexOf('Verder: je potje tegen ' + naam + ' ') >= 0);
      a.tik('verderKaart');
      await wacht();
      check(wat + ': het potje gaat verder', a.get('!!session && session.S.hist.length === 4'));
      const voor = verdiendNu(a);
      await zetEnWacht(a, 'd1h5');
      await wacht(2000);
      const v = metWeek(a, verwacht, week);
      check(wat + ': telt als eerste einde (' + alsTekst(verschilVerdiend(voor, verdiendNu(a))) + ')', alsTekst(verschilVerdiend(voor, verdiendNu(a))) === alsTekst(v));
      check(wat + ': de kaart met de XP', tekstVan(a, 'eindkaart').indexOf('+' + verwacht.xp + ' XP') >= 0);
    }
  });
  const KAPOTTE_MERKEN = [['tekst', 'ja'], ['null', null], ['true', true], ['een lijst', [100]], ['een leeg object', {}],
    ['xp als tekst', { xp: '100' }], ['xp negatief', { xp: -5 }], ['xp geen geheel getal', { xp: 2.5 }], ['xp boven 999', { xp: 1000 }]];
  for (const [wat, merk] of KAPOTTE_MERKEN) {
    await regel('[7.5.7] compat: een bewaard potje met een merk dat niet te lezen is (' + wat + ') laadt, telt bij zijn einde niets, en de kaart zegt alleen dat het al telde', async function (check) {
      const r = await speelEinde(eindeVan('het kind zet mat'), { record: { geteld: merk } });
      check('het potje laadde', r.geladen);
      check('het einde telt niets (' + alsTekst(r.verschil) + ')', r.over && alsTekst(r.verschil) === '[]');
      check('alleen de eerste zin (' + r.kaart + ')', r.kaart.indexOf(TELDE_AL) >= 0 && r.kaart.indexOf('heb je nog') < 0);
    });
  }
  await regel('[7.5.7] compat: een merk van 999 XP, het grootste bedrag dat te lezen is: het einde telt niets en de kaart noemt de 999 XP', async function (check) {
    const r = await speelEinde(eindeVan('het kind zet mat'), { record: { geteld: { xp: 999 } } });
    check('testopzet: het potje laadde en is uit', r.geladen && r.over);
    check('het einde telt niets (' + alsTekst(r.verschil) + ')', alsTekst(r.verschil) === '[]');
    check('de zin met het bedrag (' + r.kaart + ')', r.kaart.indexOf(TELDE_AL + ' Die 999 XP heb je nog!') >= 0);
  });
  await regel('[7.5.7] compat: een merk dat niet te lezen is, staat na de volgende zet bewaard als geteld zonder bedrag', async function (check) {
    const a = nieuwKind({ opslag: opslagMetRecord(2, TWINTIG, { geteld: 'ja' }) });
    await wacht();
    a.tik('verderKaart');
    await wacht();
    await zetEnWacht(a, 'a3a4');
    await wacht(3000);
    const r = turboPotje(a, 2);
    check('testopzet: Turbo zette terug', !!r && r.moves.length === 22);
    check('het merk (' + JSON.stringify(r && r.geteld) + ')', !!r && JSON.stringify(r.geteld) === JSON.stringify({ xp: 0 }));
  });

  /* ================= [7.7.x] een potje tegen Turbo op een van de 21 stappen ================= */

  /* de sleutel van een stap in het bewaarde potje: de merken houden de sleutel van hun niveau */
  const sleutelVan = function (stap) { return ({ 1: '1', 11: '2', 21: '3' })[stap] || 'stap' + stap; };
  /* een bewaard potje op een stap zoals de app het schrijft, desgewenst bij wat er al in de opslag staat; een veld op
     undefined valt weg, zoals stap in een potje van vandaag */
  const opslagOpStap = function (stap, zetten, extra, o) {
    o = o || maakOpslag();
    const d = JSON.parse(o.getItem(POTJE) || '{"v":2,"games":{}}');
    d.games[sleutelVan(stap)] = Object.assign({ level: merkVan(stap), stap: stap, moves: zetten, tips: 3, drawAsked: null,
      started: 1794700000000, updated: 1794700000000, patXP: 0, herhaalGezegd: null }, extra || {});
    o.setItem(POTJE, JSON.stringify(d));
    return o;
  };
  const NEGEN = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const STAPNAMEN = ['Slaapkop Turbo'].concat(NEGEN.map(function (d) { return 'Slaapkop Turbo +' + d; }), ['Turbo'],
    NEGEN.map(function (d) { return 'Turbo +' + d; }), ['Super Turbo']);
  /* 40, 100 en 180 op de merken, ertussen op een rechte lijn, afgerond op 5 */
  const STAP_XP = [40, 45, 50, 60, 65, 70, 75, 80, 90, 95, 100, 110, 115, 125, 130, 140, 150, 155, 165, 170, 180];
  /* elke keuze van Turbo: met welke stap, bij welke halve zet, welke zet en hoe hij koos */
  const bespiedTurbo = function () {
    const echt = turboZet, spion = { keuzes: [], terug: function () { turboZet = echt; } };
    turboZet = function (S, stap, rng, budget, keuze) {
      const k = keuze || {}, m = echt(S, stap, rng, budget, k);
      spion.keuzes.push({ stap: stap, ply: S.hist.length, zet: m ? moveKey(m) : null, hoe: k.hoe || null });
      return m;
    };
    return spion;
  };
  /* hoe Turbo zijn zetten in dit potje koos, volgens wat de engine bij elke gespeelde zet zei */
  const hoeVolgensEngine = function (spion, zetten) {
    const uit = [];
    for (let ply = 1; ply < zetten.length; ply += 2) {
      const k = spion.keuzes.filter(function (x) { return x.ply === ply && x.zet === zetten[ply]; }).pop();
      uit.push(k ? k.hoe : 'onbekend');
    }
    return uit;
  };
  const balkNaam = function (a) { return tekstVan(a, 'modeTitle'); };
  const opentPotje = async function (opslag) {
    const a = nieuwKind({ opslag: opslag });
    await wacht();
    a.tik('verderKaart');
    await wacht();
    return a;
  };

  await regel('[7.7.1] Turbo zet met de stap van het potje, ook als de Denkwolk vraagt wat hij zou doen', async function (check) {
    const spion = bespiedTurbo();
    try {
      const a = await opentPotje(opslagOpStap(14, ['e2e4', 'e7e5']));
      check('testopzet: het potje op stap 14 loopt', opSpeelscherm(a) && a.get('!!session && session.S.hist.length === 2'));
      await zetEnWacht(a, 'g1f3');
      check('Turbo koos met stap 14 en zette (' + JSON.stringify(spion.keuzes) + ')', spion.keuzes.length === 1 && spion.keuzes[0].stap === 14 &&
        a.get('session.S.hist.length') === 4);
      tikTekst(a, 'Denkwolk');
      await wacht();
      tikTekst(a, 'Wat zou Turbo doen?');
      await wacht();
      /* de Denkwolk speelt op een kopie van het bord, zonder de zetten ervoor */
      check('in de Denkwolk ook met stap 14 (' + JSON.stringify(spion.keuzes) + ')', spion.keuzes.length === 2 && spion.keuzes[1].stap === 14 &&
        a.get('!!session.cloud && session.S.hist.length === 1 && session.cloud.realS.hist.length === 4'));
    } finally { spion.terug(); }
  });
  /* session.stap is de teller waarmee later() de timers van een eerdere taak laat vallen */
  await regel('[7.7.1] de teller van de taken (session.stap) ophogen in een lopend potje verandert de stap van Turbo niet, en ook niet waar het potje bewaard wordt', async function (check) {
    const spion = bespiedTurbo();
    try {
      const a = await opentPotje(opslagOpStap(14, ['e2e4', 'e7e5']));
      check('testopzet: het potje loopt', opSpeelscherm(a) && a.get('!!session && session.S.hist.length === 2'));
      a.ev('session.stap = (session.stap || 0) + 1');
      await zetEnWacht(a, 'g1f3');
      check('Turbo koos met stap 14 en zette (' + JSON.stringify(spion.keuzes) + ')', spion.keuzes.length === 1 && spion.keuzes[0].stap === 14 &&
        a.get('session.S.hist.length') === 4);
      const g = (opgeslagen(a, POTJE) || {}).games || {};
      check('bewaard onder stap14, met stap 14 (' + JSON.stringify(Object.keys(g)) + ')', Object.keys(g).join() === 'stap14' && g.stap14.stap === 14 &&
        g.stap14.moves.length === 4);
      check('de balk noemt nog Turbo +3 (' + balkNaam(a) + ')', balkNaam(a) === 'Turbo +3');
    } finally { spion.terug(); }
  });

  await regel('[7.7.2] de naam van elke stap: Slaapkop Turbo, Slaapkop Turbo +1 tot +9, Turbo, Turbo +1 tot +9, Super Turbo', async function (check) {
    const a = nieuwKind();
    const namen = a.get('(function () { var n = []; for (var s = 1; s <= 21; s++) n.push(stapNaam(s)); return n; })()');
    check('de namen (' + JSON.stringify(namen) + ')', JSON.stringify(namen) === JSON.stringify(STAPNAMEN));
  });
  for (const stap of [5, 10, 14, 20]) {
    await regel('[7.7.2] de balk noemt een potje op stap ' + stap + ' "' + STAPNAMEN[stap - 1] + '"', async function (check) {
      const a = await opentPotje(opslagOpStap(stap, ['e2e4', 'e7e5']));
      check('het potje loopt', opSpeelscherm(a) && a.get('!!session && session.S.hist.length === 2'));
      check('de naam in de balk (' + balkNaam(a) + ')', balkNaam(a) === STAPNAMEN[stap - 1]);
    });
  }
  await regel('[7.7.2] de Verder-kaart, Ook nog en Wat nog bezig is noemen een potje met de naam van zijn stap, met het plaatje van zijn merk', async function (check) {
    const o = opslagOpStap(14, ['e2e4', 'e7e5'], { updated: 1794700009000 });
    opslagOpStap(5, ['d2d4', 'd7d5', 'c2c4', 'e7e6'], { updated: 1794700001000 }, o);
    const a = nieuwKind({ opslag: o });
    await wacht();
    check('de kaart: het laatst gespeelde potje, tegen Turbo +3 (' + tekstVan(a, 'verderKaart') + ')', /^Verder: je potje tegen Turbo \+3 ?Zet 2\./.test(tekstVan(a, 'verderKaart')));
    check('Ook nog: het andere potje, tegen Slaapkop Turbo +4 (' + ookNogRegels(a).join(' | ') + ')',
      ookNogRegels(a).join(' | ') === 'Ook nog: je potje tegen Slaapkop Turbo +4, zet 3');
    a.opslag.setItem(RONDJES, JSON.stringify({ scan: { round: 2, earned: 6 } }));
    const b = herlaad(a);
    await wacht();
    b.tik('ookNog');
    await wacht();
    const rijen = b.el('modalBox').querySelectorAll('.lopend').map(function (r) { return b.doc.__tekst(r).replace(/\s+/g, ' ').trim(); });
    check('de lijst (' + rijen.join(' | ') + ')', rijen.length === 3 && /^🐲 Je potje tegen Turbo \+3 zet 2/.test(rijen[0]) &&
      /^😴 Je potje tegen Slaapkop Turbo \+4 zet 3/.test(rijen[1]));
  });
  await regel('[7.7.2] de kiezer zegt bij de stap van een potje dat hij niet kan openen, onder de naam van die stap, dat het niet open kan', async function (check) {
    const a = nieuwKind({ opslag: opslagOpStap(14, ['e2e4', 'e2e4']) });
    await wacht();
    check('testopzet: de kaart zegt dat een potje niet open kan', /kan ik niet meer openen/.test(tekstVan(a, 'verder')));
    await kiezerOpen(a);
    vulIn(a, a.el('kiesSchuif'), '14');
    check('de naam en de zin (' + tekstVan(a, 'kiesNaam') + ' | ' + tekstVan(a, 'kiesZin') + ')', tekstVan(a, 'kiesNaam') === 'Turbo +3' &&
      tekstVan(a, 'kiesZin') === 'Je potje hier kan ik niet meer openen. Een nieuw potje haalt het weg.');
  });

  await regel('[7.7.3] het merk van een stap: 1 tot en met 10 Slaapkop Turbo, 11 tot en met 20 Turbo', async function (check) {
    for (const [stap, merk] of [[2, 1], [10, 1], [12, 2], [20, 2]]) {
      const a = await opentPotje(opslagOpStap(stap, ['e2e4', 'e7e5']));
      check('stap ' + stap + ' heeft merk ' + merk + ' (' + a.get('session && [session.sterkte, session.level]') + ')',
        a.get('!!session && session.sterkte === ' + stap + ' && session.level === ' + merk));
    }
  });
  await regel('[7.7.3] het blunderalarm op stap 14 noemt het stuk, zoals tegen Turbo', async function (check) {
    const a = nieuwKind({ opslag: opslagOpStap(14, ['e2e4', 'e7e5', 'g1f3', 'd7d6']) });
    a.ev('setPref("guard", true)');
    a.tik('verderKaart');
    await wacht();
    if (!check('testopzet: het potje loopt', a.get('!!session && session.kind === "game" && session.S.hist.length === 4'))) return;
    zet(a, 'f3g5');
    await wacht(500);
    check('het alarm noemt het paard (' + a.scherm() + ')', a.open() && a.scherm().indexOf('Na deze zet kan Turbo je paard op g5 pakken.') >= 0);
  });
  /* per einde op een stap ertussen: de tellers van het merk zoals vandaag, de winst op de stap, de winst van vandaag op de stap
     en de XP van de stap */
  const OP_STAP = [
    ['het kind zet mat op stap 14 en haalt het weekdoel "1 keer winnen van Turbo of sterker"', 'het kind zet mat', 14, DOEL_EEN_WINST,
      { xp: 125, wins: 1, 'c.gamesPlayed': 1, 'c.winsL2': 1, 'c.stap.14': 1, trofeeen: 'potje,turbo2,winst', vandaagstap14: 1 }, { potjes2: 1, wins2: 1 }, true],
    ['het kind zet mat op stap 5', 'het kind zet mat', 5, null,
      { xp: 65, wins: 1, 'c.gamesPlayed': 1, 'c.stap.5': 1, trofeeen: 'potje,winst', vandaagstap5: 1 }, { potjes1: 1, wins1: 1 }],
    ['het kind zet mat op stap 20', 'het kind zet mat', 20, null,
      { xp: 170, wins: 1, 'c.gamesPlayed': 1, 'c.winsL2': 1, 'c.stap.20': 1, trofeeen: 'potje,turbo2,winst', vandaagstap20: 1 }, { potjes2: 1, wins2: 1 }],
    ['Turbo zet mat op stap 14', 'Turbo zet mat', 14, null, { xp: 15, 'c.gamesPlayed': 1, trofeeen: 'potje' }, { potjes2: 1 }],
    ['opgeven na twintig halve zetten op stap 2', 'opgeven na twintig halve zetten', 2, null, { xp: 15, 'c.gamesPlayed': 1, trofeeen: 'potje' }, { potjes1: 1 }]
  ];
  for (const [naam, soort, stap, klaar, verwacht, week, doel] of OP_STAP) {
    await regel('[7.7.3] ' + naam + ': de tellers van het merk, een winst op de stap, en de XP van de stap', async function (check) {
      const e = eindeVan(soort);
      const r = await speelEinde(e, { opslag: opslagOpStap(stap, e.zetten), klaar: klaar });
      check('testopzet: het potje laadde en is uit', r.geladen && r.over);
      const v = metWeek(r.a, verwacht, week);
      if (doel) { v.weekdoel = JSON.stringify({ [r.a.get('curWeek()')]: 60 }); v.xpBuitenTeller = 60; }
      check('precies deze tellers (' + alsTekst(r.verschil) + ', verwacht ' + alsTekst(v) + ')', alsTekst(r.verschil) === alsTekst(v));
      check('de XP op de kaart (' + r.kaart + ')', r.kaart.indexOf('+' + verwacht.xp + ' XP') >= 0);
    });
  }

  await regel('[7.7.4] een winst geeft XP naar de stap: 40 op stap 1, 100 op 11, 180 op 21, ertussen op een rechte lijn, afgerond op 5', async function (check) {
    const a = nieuwKind();
    const xp = a.get('(function () { var n = []; for (var s = 1; s <= 21; s++) n.push(gameWinXP(s)); return n; })()');
    check('per stap (' + JSON.stringify(xp) + ')', JSON.stringify(xp) === JSON.stringify(STAP_XP));
  });

  const MOE = 'Ik ben moe van al dat verliezen. Vandaag krijg je voor deze Turbo nog 15 XP per winst.';
  const MOE_STERKER = MOE + ' Probeer een sterkere Turbo!';
  const VANDAAG = [
    ['al twee keer gewonnen op stap 14, nu weer op 14', 14, { stap14: 2 }, 15, MOE_STERKER],
    ['al twee keer gewonnen op stap 14, nu op 13', 13, { stap14: 2 }, 15, MOE_STERKER],
    ['al twee keer gewonnen op stap 14, nu op 15: hoger speelt vol uit', 15, { stap14: 2 }, 130, null],
    ['een keer gewonnen op stap 14 en een keer op 21, nu op 14', 14, { stap14: 1, 3: 1 }, 15, MOE_STERKER],
    ['een keer gewonnen op stap 13 en een keer op 14, nu op 14', 14, { stap13: 1, stap14: 1 }, 100 + 25, null],
    ['al twee keer gewonnen op Turbo (stap 11), nu op Slaapkop Turbo (stap 1): lager speelt niet vol uit', 1, { 2: 2 }, 15, MOE_STERKER],
    ['al twee keer gewonnen op stap 21, nu weer op 21: de zin zonder een sterkere Turbo', 21, { 3: 2 }, 15, MOE],
    ['al twee keer gewonnen op stap 21, nu op 11: geen sterkere stap speelt nog vol uit, dus de zin zonder een sterkere Turbo', 11, { 3: 2 }, 15, MOE]
  ];
  for (const [naam, stap, vandaag, xp, zin] of VANDAAG) {
    await regel('[7.7.5] ' + naam + ': ' + xp + ' XP, en de winst van vandaag staat bij de stap', async function (check) {
      const e = eindeVan('het kind zet mat');
      const r = await speelEinde(e, { opslag: opslagOpStap(stap, e.zetten),
        klaar: 'ensureDay(); Object.assign(P.day.winsByLvl, ' + JSON.stringify(vandaag) + '); saveP()' });
      check('testopzet: het potje laadde en is uit', r.geladen && r.over);
      check('de XP (' + r.verschil.xp + ', ' + r.kaart + ')', r.verschil.xp === xp && r.kaart.indexOf('+' + xp + ' XP') >= 0);
      const dag = (opgeslagen(r.a, 'schaakheld1').loc.day || {}).winsByLvl || {};
      check('de winst van vandaag onder ' + sleutelVan(stap) + ', bewaard (' + JSON.stringify(dag) + ')',
        r.verschil['vandaag' + sleutelVan(stap)] === 1 && dag[sleutelVan(stap)] === (vandaag[sleutelVan(stap)] || 0) + 1);
      check('de strook (' + r.strook + ')', r.strook === (zin || 'Gewonnen!'));
    });
  }
  await regel('[7.7.5] twee winsten van vandaag op stap 14 staan na een herlading nog bij die stap: de derde winst daar geeft 15 XP', async function (check) {
    zetDatum('2026-11-16T09:00:00');
    const e = eindeVan('het kind zet mat');
    const a = nieuwKind({ opslag: opslagOpStap(14, e.zetten) });
    await wacht();
    a.ev('ensureDay(); P.day.winsByLvl.stap14 = 2; saveP()');
    const b = herlaad(a);
    await wacht();
    check('na de herlading staan de twee winsten bij stap 14 (' + b.get('JSON.stringify(P.day && P.day.winsByLvl)') + ')',
      b.get('!!P.day && P.day.date === todayStr() && P.day.winsByLvl.stap14 === 2'));
    b.tik('verderKaart');
    await wacht();
    check('testopzet: het potje op stap 14 loopt', b.get('!!session && session.sterkte === 14 && session.S.hist.length === 4'));
    const voor = verdiendNu(b);
    await zetEnWacht(b, 'd1h5');
    await wacht(2000);
    const v = verschilVerdiend(voor, verdiendNu(b));
    check('15 XP, en de derde winst van vandaag op stap 14 (' + alsTekst(v) + ')', v.xp === 15 && v.vandaagstap14 === 1 && b.get('P.day.winsByLvl.stap14') === 3);
  });

  await regel('[7.7.6] het profiel telt winsten per stap tussen de merken (c.stap.2 tot en met c.stap.20); de merken volgen uit de tellers die er al waren', async function (check) {
    const o = maakOpslag();
    o.setItem('schaakheld1', JSON.stringify({ v: 2, epoch: 0, cnt: { wins: { d1: 7, d2: 3 }, 'c.winsL2': { d1: 4, d2: 1 }, 'c.winsL3': { d1: 1 },
      'c.stap.14': { d1: 1, d2: 1 }, 'c.stap.5': { d2: 1 }, 'c.stap.20': { d1: 1 } }, set: { badges: {} }, lww: { name: { v: 'Mees', t: 1 } },
      max: { best: 0, goal: {} }, friends: {}, loc: {} }));
    const a = maakApparaat('Mees', { opslag: o });
    check('de tellers per stap in het profiel', a.get('JSON.stringify(P.c.stap)') === JSON.stringify({ 5: 1, 14: 2, 20: 1 }));
    const per = a.get('(function () { var n = []; for (var s = 1; s <= 21; s++) n.push(winsOp(P, s)); return n; })()');
    check('gewonnen per stap (' + JSON.stringify(per) + ')', JSON.stringify(per) === JSON.stringify([3, 0, 0, 0, 1, 0, 0, 0, 0, 0, 2, 0, 0, 2, 0, 0, 0, 0, 0, 1, 1]));
  });
  await regel('[7.7.6] de winsten per stap gaan samen zoals de andere tellers: per apparaat de hoogste, en nog eens samenvoegen verandert niets', async function (check) {
    const a = nieuwKind();
    const uit = a.get('(function () {' +
      ' var x = normDoc({ v: 2, cnt: { "c.stap.14": { ipadA: 2 }, "c.winsL2": { ipadA: 2 }, wins: { ipadA: 2 } } });' +
      ' var y = normDoc({ v: 2, cnt: { "c.stap.14": { ipadA: 1, ipadB: 3 }, "c.winsL2": { ipadA: 1, ipadB: 4 }, wins: { ipadA: 1, ipadB: 4 } } });' +
      ' var m = mergeDoc(x, y), v = viewFromDoc(m);' +
      ' return { som: v.c.stap[14], op14: winsOp(v, 14), op11: winsOp(v, 11), nogEens: JSON.stringify(mergeDoc(m, y).cnt) === JSON.stringify(m.cnt),' +
      ' andersom: JSON.stringify(viewFromDoc(mergeDoc(y, x)).c.stap) === JSON.stringify(v.c.stap) }; })()');
    check('samen 5 op stap 14, en 1 op stap 11 (' + JSON.stringify(uit) + ')', uit.som === 5 && uit.op14 === 5 && uit.op11 === 1);
    check('nog eens samenvoegen en andersom geven hetzelfde', uit.nogEens && uit.andersom);
  });

  await regel('[7.7.7] een potje op stap 14 staat na een zet bewaard onder stap14, met stap 14 en zijn merk als niveau', async function (check) {
    const a = await opentPotje(opslagOpStap(14, ['e2e4', 'e7e5']));
    check('testopzet: het potje op stap 14 loopt', a.get('!!session && session.sterkte === 14'));
    await zetEnWacht(a, 'g1f3');
    const d = opgeslagen(a, POTJE), r = d && d.games ? d.games.stap14 : null;
    check('onder stap14 (' + JSON.stringify(r) + ')', !!r && r.stap === 14 && r.level === 2 && r.moves.length === 4);
    check('en nergens anders', !!d && Object.keys(d.games).join() === 'stap14');
  });
  await regel('[7.7.7] een potje met de knop Turbo staat na een zet bewaard onder 2, met stap 11', async function (check) {
    const a = nieuwKind();
    await startPotje(a, 2);
    await zetEnWacht(a, 'e2e4');
    const d = opgeslagen(a, POTJE), r = d && d.games ? d.games['2'] : null;
    check('onder 2 (' + JSON.stringify(r) + ')', !!r && r.stap === 11 && r.level === 2 && r.moves.length === 2 && Object.keys(d.games).join() === '2');
  });
  await regel('[7.7.7] zonder stap volgt de stap uit de sleutel, en een stap die niet bij zijn sleutel past, valt weg', async function (check) {
    const zetten = ['e2e4', 'e7e5'];
    for (const [wat, opslag, stap] of [['onder stap14 zonder stap', opslagOpStap(14, zetten, { stap: undefined }), 14],
      ['onder 2 met stap 14', opslagMetRecord(2, zetten, { stap: 14 }), 11], ['onder stap14 met stap 15', opslagOpStap(14, zetten, { stap: 15 }), 14],
      ['onder stap14 met stap "14"', opslagOpStap(14, zetten, { stap: '14' }), 14]]) {
      const a = await opentPotje(opslag);
      check(wat + ': het potje loopt op stap ' + stap + ' (' + a.get('session && session.sterkte') + ')', opSpeelscherm(a) && a.get('!!session && session.sterkte === ' + stap));
      await zetEnWacht(a, 'g1f3');
      const d = opgeslagen(a, POTJE), r = d && d.games ? d.games[sleutelVan(stap)] : null;
      check(wat + ': daarna bewaard met stap ' + stap + ' (' + JSON.stringify(r) + ')', !!r && r.stap === stap && r.moves.length === 4 &&
        Object.keys(d.games).join() === sleutelVan(stap));
    }
  });
  /* een sleutel die geen stap noemt, of een niveau dat niet het merk van de stap is: dat potje is niet te lezen, zoals een
     potje onder de sleutel van een ander niveau */
  await regel('[7.7.7] een potje onder een sleutel die geen stap noemt, of met een ander merk dan zijn stap, gaat niet open en blijft staan tot Weghalen', async function (check) {
    for (const [sleutel, niveau] of [['stap11', 2], ['stap1', 1], ['stap21', 3], ['stap0', 1], ['stap22', 3], ['stap02', 1], ['stap', 1], ['4', 3], ['stap14', 1], ['stap14', 3]]) {
      const o = maakOpslag(), games = {};
      games[sleutel] = { level: niveau, moves: ['e2e4', 'e7e5'], tips: 3, drawAsked: null, started: 1794700000000, updated: 1794700000000, patXP: 0 };
      o.setItem(POTJE, JSON.stringify({ v: 2, games: games }));
      const ruw = o.getItem(POTJE), a = nieuwKind({ opslag: o });
      await wacht();
      const wat = sleutel + ' met niveau ' + niveau;
      check(wat + ': de kaart zegt dat het niet open kan', /kan ik niet meer openen/.test(tekstVan(a, 'verder')) && !/Verder: je potje/.test(tekstVan(a, 'verder')));
      const b = herlaad(a);
      await wacht();
      check(wat + ': het staat er na herladen nog, onveranderd', b.opslag.getItem(POTJE) === ruw);
      tikTekst(b, 'Weghalen');
      await wacht();
      check(wat + ': Weghalen haalt het weg', b.opslag.getItem(POTJE) === null);
    }
  });
  await regel('[7.7.7] een potje op stap 11 en een op stap 14 blijven allebei staan, en elk opent zijn eigen potje', async function (check) {
    const o = opslagOpStap(14, ['e2e4', 'e7e5'], { updated: 1794700009000 });
    opslagOpStap(11, ['d2d4', 'd7d5'], { stap: undefined }, o);
    const a = await opentPotje(o);
    check('Verder opent het laatst gespeelde, op stap 14', a.get('!!session && session.sterkte === 14') && zettenVan(a) === JSON.stringify(['e2e4', 'e7e5']));
    await zetEnWacht(a, 'g1f3');
    a.tik('backBtn');
    await wacht();
    thuisVenstersWeg(a);
    await startPotje(a, 2);
    check('Turbo opent het potje op stap 11', a.get('!!session && session.sterkte === 11') && zettenVan(a) === JSON.stringify(['d2d4', 'd7d5']));
    await zetEnWacht(a, 'c2c4');
    const d = opgeslagen(a, POTJE) || {}, g = d.games || {};
    check('allebei bewaard, elk met zijn eigen zetten (' + JSON.stringify(Object.keys(g)) + ')', !!g.stap14 && !!g['2'] && g.stap14.moves.length === 4 &&
      g.stap14.moves[2] === 'g1f3' && g['2'].moves.length === 4 && g['2'].moves[2] === 'c2c4');
  });
  /* een potje op een stap dat leeg wordt, gaat weg op zijn eigen stap: na het einde, met Revanche, met Pauze voor de eerste
     zet en als alles teruggenomen is */
  await regel('[7.7.7] met een potje op stap 11 en een op stap 14: Revanche op 14, Pauze voor de eerste zet van dat nieuwe potje en alles terugnemen op 14 laten het potje op 11 staan', async function (check) {
    const OP_11 = JSON.stringify(['d2d4', 'd7d5']);
    const metTwee = function (zetten14) { return opslagOpStap(14, zetten14, { updated: 1794700009000 }, opslagOpStap(11, JSON.parse(OP_11), { stap: undefined })); };
    const potjes = function (a) { return (opgeslagen(a, POTJE) || {}).games || {}; };
    const elf = function (a) { const g = potjes(a); return g['2'] ? JSON.stringify(g['2'].moves) : 'weg'; };
    const e = eindeVan('het kind zet mat');
    const r = await speelEinde(e, { opslag: metTwee(e.zetten) });
    check('testopzet: het potje op stap 14 laadde en is uit', r.geladen && r.over && r.a.get('session.sterkte === 14'));
    check('na het einde staat het potje op stap 11 er nog (' + elf(r.a) + ')', elf(r.a) === OP_11);
    tikTekst(r.a, 'Revanche');
    await wacht();
    check('testopzet: een nieuw potje op stap 14', opSpeelscherm(r.a) && r.a.fen() === START_FEN_O && r.a.get('session.sterkte === 14'));
    check('na Revanche staat het potje op stap 11 er nog (' + elf(r.a) + ')', elf(r.a) === OP_11);
    r.a.tik('backBtn');
    await wacht();
    thuisVenstersWeg(r.a);
    check('na Pauze voor de eerste zet ook, en op stap 14 staat niets (' + JSON.stringify(Object.keys(potjes(r.a))) + ')', elf(r.a) === OP_11 && !potjes(r.a).stap14);
    const a = await opentPotje(metTwee(['e2e4', 'e7e5']));
    check('testopzet: het potje op stap 14 loopt', a.get('!!session && session.sterkte === 14 && session.S.hist.length === 2'));
    tikTekst(a, 'Zet terug');
    await wacht();
    check('alles teruggenomen op stap 14: dat potje is weg, het potje op stap 11 staat er nog (' + JSON.stringify(Object.keys(potjes(a))) + ')',
      a.get('session.S.hist.length === 0') && !potjes(a).stap14 && elf(a) === OP_11);
  });
  /* het potje op stap 11 is het laatst bewaarde: wie het verkeerde potje leest (op het merk, of het laatst gespeelde),
     noemt zijn zet */
  await regel('[7.7.7] lukt bewaren op stap 14 niet meer, dan noemt Pauze de zet van het potje op stap 14, niet die van het potje op stap 11', async function (check) {
    const o = opslagOpStap(14, ['e2e4', 'e7e5'], {},
      opslagOpStap(11, ['d2d4', 'd7d5', 'c2c4', 'e7e6', 'b1c3', 'g8f6'], { stap: undefined, updated: 1794700009000 }));
    const schrijf = o.setItem;
    o.weiger = false;
    o.setItem = function (k, v) { if (k === POTJE && o.weiger) throw new Error('vol'); return schrijf.call(this, k, v); };
    const a = nieuwKind({ opslag: o });
    await wacht();
    check('testopzet: de kaart noemt het potje op stap 11, Ook nog dat op stap 14 (' + ookNogRegels(a).join(' | ') + ')',
      /^Verder: je potje tegen Turbo Zet 4\./.test(tekstVan(a, 'verderKaart')) && ookNogRegels(a).join(' | ') === 'Ook nog: je potje tegen Turbo +3, zet 2');
    a.tik('ookNog');
    await wacht();
    check('testopzet: het potje op stap 14 loopt', a.get('!!session && session.sterkte === 14 && session.S.hist.length === 2'));
    o.weiger = true;
    await zetEnWacht(a, 'g1f3');
    check('testopzet: de balk zegt niet bewaard', zichtbaar(a, 'bewaard') && /niet/.test(tekstVan(a, 'bewaard')));
    a.tik('backBtn');
    await wacht(500);
    check('Pauze noemt zet 2, waar het potje op stap 14 bewaard staat (' + toastTekst(a) + ')',
      toastTekst(a) === 'Niet alles kon ik bewaren. Je kunt later verder bij zet 2.');
  });

  /* een vaste rij zetten van het kind en vaste toevalsgetallen voor Turbo: het potje loopt elke keer hetzelfde */
  await regel('[7.7.8] bij elke zet van Turbo staat in het bewaarde potje hoe hij koos, zoals de engine het zei', async function (check) {
    const spion = bespiedTurbo();
    Math.random = function () { return 0.1; };
    try {
      const a = nieuwKind();
      await startPotje(a, 2);
      for (const z of ['e2e4', 'g1f3', 'f1c4', 'd2d3', 'h2h3']) check('testopzet: het kind speelt ' + z, !a.get('session.over') && await zetEnWacht(a, z));
      const r = turboPotje(a, 2);
      check('testopzet: vijf zetten van Turbo, en het potje loopt nog', !!r && r.moves.length === 10 && a.get('!!session && !session.over'));
      const verwacht = r ? hoeVolgensEngine(spion, r.moves) : [];
      check('hoe (' + JSON.stringify(r && r.hoe) + ') is wat de engine zei (' + JSON.stringify(verwacht) + ')', !!r && JSON.stringify(r.hoe) === JSON.stringify(verwacht));
      check('uit het boek na 1.e4, en later vooruitgekeken', !!r && Array.isArray(r.hoe) && r.hoe[0] === 'boek' && r.hoe.indexOf('zoek') >= 0);
    } finally { spion.terug(); }
  });
  for (const [kans, hoe] of [[0.1, 'toeval'], [0.9, 'zoek']]) {
    await regel('[7.7.8] Slaapkop Turbo met het toeval op ' + kans + ' doet zijn zet ' + (hoe === 'toeval' ? 'zomaar' : 'met vooruitkijken') + ': "' + hoe + '"', async function (check) {
      Math.random = function () { return kans; };
      const a = nieuwKind();
      await startPotje(a, 1);
      await zetEnWacht(a, 'e2e4');
      const r = turboPotje(a, 1);
      check('hoe (' + JSON.stringify(r && r.hoe) + ')', !!r && r.moves.length === 2 && JSON.stringify(r.hoe) === JSON.stringify([hoe]));
    });
  }
  await regel('[7.7.8] Zet terug neemt de zet van Turbo terug en ook hoe hij hem koos', async function (check) {
    const spion = bespiedTurbo();
    Math.random = function () { return 0.1; };
    try {
      const a = nieuwKind();
      await startPotje(a, 2);
      await zetEnWacht(a, 'e2e4');
      await zetEnWacht(a, 'g1f3');
      check('testopzet: twee zetten van Turbo', (turboPotje(a, 2) || {}).hoe && turboPotje(a, 2).hoe.length === 2);
      tikTekst(a, 'Zet terug');
      await wacht();
      let r = turboPotje(a, 2);
      check('na Zet terug: één zet van Turbo en één keer hoe (' + JSON.stringify(r && r.hoe) + ')', !!r && r.moves.length === 2 && JSON.stringify(r.hoe) === JSON.stringify(hoeVolgensEngine(spion, r.moves)));
      await zetEnWacht(a, 'd2d4');
      r = turboPotje(a, 2);
      check('de nieuwe zet van Turbo krijgt zijn eigen hoe (' + JSON.stringify(r && r.hoe) + ')', !!r && r.moves.length === 4 && r.moves[2] === 'd2d4' &&
        JSON.stringify(r.hoe) === JSON.stringify(hoeVolgensEngine(spion, r.moves)));
    } finally { spion.terug(); }
  });
  for (const [wat, extra, oud] of [['zonder hoe, zoals vandaag', {}, [null, null]], ['met hoe als tekst', { hoe: 'boek' }, [null, null]],
    ['met hoe te kort', { hoe: ['boek'] }, [null, null]], ['met hoe te lang', { hoe: ['boek', 'zoek', 'zoek'] }, [null, null]],
    ['met hoe dat iets onbekends noemt', { hoe: ['boek', 'gok'] }, [null, null]], ['met hoe dat te lezen is', { hoe: ['boek', null] }, ['boek', null]]]) {
    await regel('[7.7.8] een bewaard potje ' + wat + ': het opent, en na de volgende zet staat hoe er voor elke zet van Turbo', async function (check) {
      const spion = bespiedTurbo();
      try {
        const a = await opentPotje(opslagMetRecord(2, ['e2e4', 'e7e5', 'g1f3', 'b8c6'], extra));
        check('het potje opent', opSpeelscherm(a) && a.get('!!session && session.S.hist.length === 4'));
        await zetEnWacht(a, 'f1c4');
        const r = turboPotje(a, 2), nieuw = r ? hoeVolgensEngine(spion, r.moves)[2] : 'geen';
        check('hoe (' + JSON.stringify(r && r.hoe) + ')', !!r && r.moves.length === 6 && JSON.stringify(r.hoe) === JSON.stringify(oud.concat([nieuw])) &&
          ['boek', 'toeval', 'zoek'].indexOf(nieuw) >= 0);
      } finally { spion.terug(); }
    });
  }
  await regel('[7.7.8] na de voorspelvraag, en na een remise-aanbod terwijl die vraag openstaat, staat de zet van Turbo bewaard met hoe hij hem koos', async function (check) {
    const spion = bespiedTurbo();
    try {
      for (const na of ['een tik op zijn stuk', 'een remise-aanbod']) {
        const a = maakApparaat('Mees', { opslag: opslagMetPotje(2, VOOR_VRAAG) });
        a.ev('setPref("guard", false); setPref("predict", true); Math.random = function () { return 0.1; }');
        a.tik('verderKaart');
        await wacht();
        zet(a, 'f3e5');
        await wacht(20000);
        check(na + ', testopzet: Turbo vraagt en wacht', a.get('session.S.hist.length') === 9 && a.get('BD.mode') === 'predict');
        if (na === 'een remise-aanbod') await biedRemise(a); else tikVeld(a, a.get('sqFromAlg("b8")'));
        await wacht(5000);
        const r = turboPotje(a, 2), k = spion.keuzes.filter(function (x) { return x.ply === 9; }).pop();
        check(na + ': Turbo zette zijn gekozen zet, met hoe (' + JSON.stringify(r && r.hoe) + ')', !!r && !!k && r.moves.length === 10 && r.moves[9] === k.zet &&
          JSON.stringify(r.hoe) === JSON.stringify([null, null, null, null, k.hoe]) && !!k.hoe);
      }
    } finally { spion.terug(); }
  });

  for (const [niveau, stap] of [[1, 1], [2, 11], [3, 21]]) {
    await regel('[7.7.9] de knop ' + STAPNAMEN[stap - 1] + ' in de kiezer begint stap ' + stap + ', en Turbo zet met die stap', async function (check) {
      const spion = bespiedTurbo();
      try {
        const a = nieuwKind();
        await startPotje(a, niveau);
        check('stap ' + stap + ' met merk ' + niveau + ' (' + a.get('session && [session.sterkte, session.level]') + ')', a.get('!!session && session.sterkte === ' + stap + ' && session.level === ' + niveau));
        check('de balk: ' + STAPNAMEN[stap - 1] + ' (' + balkNaam(a) + ')', balkNaam(a) === STAPNAMEN[stap - 1]);
        await zetEnWacht(a, 'e2e4');
        check('Turbo koos met stap ' + stap + ' (' + JSON.stringify(spion.keuzes) + ')', spion.keuzes.length === 1 && spion.keuzes[0].stap === stap &&
          a.get('session.S.hist.length') === 2);
      } finally { spion.terug(); }
    });
  }
  await regel('[7.7.9] Revanche houdt de stap: na een einde op stap 14 begint Revanche een nieuw potje op stap 14', async function (check) {
    const e = eindeVan('het kind zet mat');
    const r = await speelEinde(e, { opslag: opslagOpStap(14, e.zetten) });
    check('testopzet: het potje laadde en is uit', r.geladen && r.over);
    check('het afgelopen potje staat niet meer bewaard', opgeslagen(r.a, POTJE) === null);
    tikTekst(r.a, 'Revanche');
    await wacht();
    check('een nieuw potje op stap 14 (' + balkNaam(r.a) + ')', opSpeelscherm(r.a) && r.a.fen() === START_FEN_O && r.a.get('!!session && session.sterkte === 14') &&
      balkNaam(r.a) === 'Turbo +3');
    await zetEnWacht(r.a, 'e2e4');
    const p = ((opgeslagen(r.a, POTJE) || {}).games || {}).stap14;
    check('bewaard onder stap14', !!p && p.stap === 14 && p.moves[0] === 'e2e4');
  });
  await regel('[7.7.9] de kaart op Thuis die een potje voorstelt, begint op de stap van haar merk', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    for (const [wat, opzet, stap] of [['R7 tegen Turbo', 'setPref("start", "sterk")', 11],
      ['R4 met het weekdoel winnen van Super Turbo', 'bump("xp", 500); setPref("weekGoal", { kind: "wins", n: 2, lvl: 3 })', 21],
      ['R4 met het weekdoel potjes tegen Slaapkop Turbo', 'bump("xp", 500); setPref("weekGoal", { kind: "potjes", n: 2, lvl: 1 })', 1]]) {
      const a = nieuwKind();
      a.ev(opzet);
      const b = herlaad(a);
      await wacht();
      thuisVenstersWeg(b);
      check(wat + ': testopzet, de kaart (' + tekstVan(b, 'verderKaart') + ')', !b.open() && /Potje tegen/.test(tekstVan(b, 'verderKaart')));
      b.tik('verderKaart');
      await wacht();
      check(wat + ': stap ' + stap + ' (' + b.get('session && session.sterkte') + ')', opSpeelscherm(b) && b.get('!!session && session.sterkte === ' + stap) &&
        balkNaam(b) === STAPNAMEN[stap - 1]);
    }
  });

  /* wat een app van vandaag bewaarde: het potje opent op de stap van zijn niveau, en de opslag blijft letter voor letter
     gelijk tot de volgende zet */
  for (const niveau of [1, 2, 3]) {
    for (const vorm of ['de vorm van nu', 'de vorige vorm']) {
      const stap = { 1: 1, 2: 11, 3: 21 }[niveau];
      await regel('[7.7.10] compat: een bewaard potje van vandaag op niveau ' + niveau + ', in ' + vorm + ', opent op stap ' + stap +
        ', blijft precies staan tot de volgende zet, en houdt daarna al zijn velden', async function (check) {
        const zetten = ['e2e4', 'e7e5', 'g1f3', 'b8c6'], naam = STAPNAMEN[stap - 1];
        const o = vorm === 'de vorm van nu' ? opslagMetRecord(niveau, zetten, { tips: 2, drawAsked: 4, patXP: 1, geteld: { xp: 100 } }) :
          opslagMetPotje(niveau, zetten, { tips: 2, drawAsked: 4 });
        const ruw = o.getItem(POTJE), a = nieuwKind({ opslag: o });
        await wacht();
        check('de kaart noemt ' + naam, tekstVan(a, 'verderKaart').indexOf('Verder: je potje tegen ' + naam + ' ') === 0);
        a.tik('verderKaart');
        await wacht();
        check('stap ' + stap + ', in de balk ' + naam + ' (' + a.get('session && session.sterkte') + ', ' + balkNaam(a) + ')', a.get('!!session && session.sterkte === ' + stap) && balkNaam(a) === naam);
        check('na het openen onveranderd', a.opslag.getItem(POTJE) === ruw);
        a.tik('backBtn');
        await wacht();
        thuisVenstersWeg(a);
        check('na Pauze onveranderd', a.opslag.getItem(POTJE) === ruw);
        const b = herlaad(a);
        await wacht();
        b.tik('verderKaart');
        await wacht();
        check('na herladen en weer openen onveranderd', b.opslag.getItem(POTJE) === ruw);
        await zetEnWacht(b, 'f1c4');
        await wacht(3000);
        const r = turboPotje(b, niveau);
        check('na de zet: stap ' + stap + ', niveau ' + niveau + ', en hoe voor elke zet van Turbo (' + JSON.stringify(r) + ')', !!r && r.moves.length === 6 &&
          r.stap === stap && r.level === niveau && Array.isArray(r.hoe) && r.hoe.length === 3 && r.hoe[0] === null && r.hoe[1] === null && !!r.hoe[2]);
        check('en de velden van vandaag', !!r && !('v' in r) && r.tips === 2 && r.drawAsked === 4 && r.started === 1794700000000 &&
          (vorm === 'de vorige vorm' || (r.patXP === 1 && JSON.stringify(r.geteld) === JSON.stringify({ xp: 100 }))));
      });
    }
  }

  /* een profiel van vandaag, met de winsten van vandaag zoals de app ze vandaag bewaart */
  for (const [niveau, verwacht, week] of [
    [1, { xp: 15, wins: 1, 'c.gamesPlayed': 1, vandaag1: 1 }, { potjes1: 1, wins1: 1 }],
    [2, { xp: 100, wins: 1, 'c.gamesPlayed': 1, 'c.winsL2': 1, vandaag2: 1 }, { potjes2: 1, wins2: 1 }],
    [3, { xp: 180, wins: 1, 'c.gamesPlayed': 1, 'c.winsL3': 1, vandaag3: 1 }, { potjes3: 1, wins3: 1 }]]) {
    await regel('[7.7.11] compat: een profiel van vandaag laadt met alles, en een winst op niveau ' + niveau + ' telt precies zoals vandaag, zonder teller per stap', async function (check) {
      zetDatum('2026-11-16T09:00:00');
      const o = opslagMetRecord(niveau, MAT_DOOR_KIND);
      o.setItem('schaakheld1', JSON.stringify({ v: 2, epoch: 0,
        cnt: { xp: { d1: 900, d2: 40 }, wins: { d1: 7 }, 'c.winsL2': { d1: 3 }, 'c.winsL3': { d1: 1 }, 'c.gamesPlayed': { d1: 12 }, 'wk.2026-W47.wins2': { d1: 1 } },
        set: { badges: { potje: true, winst: true, turbo2: true, raket: true } },
        lww: { name: { v: 'Mees', t: 1 }, guard: { v: false, t: 1 }, predict: { v: false, t: 1 }, weekGoal: { v: { kind: 'wins', n: 3, lvl: 2 }, t: 1 } },
        max: { best: 0, goal: {} }, friends: {},
        loc: { streak: 0, lastLevel: 1, shownBadges: ['potje', 'winst', 'turbo2', 'raket'], day: { date: '2026-11-16', winsByLvl: { 1: 2, 2: 1, 3: 0 }, vriend: {} } } }));
      const a = nieuwKind({ opslag: o });
      await wacht();
      check('alles van vandaag staat er', a.get('P.xp') === 940 && a.get('P.wins') === 7 && a.get('P.c.winsL2') === 3 && a.get('P.c.winsL3') === 1 &&
        a.get('P.c.gamesPlayed') === 12 && a.get('Object.keys(P.badges).length') === 4 && a.get('goalProgress(P.weekGoal)') === 1 &&
        a.get('JSON.stringify(P.day.winsByLvl)') === JSON.stringify({ 1: 2, 2: 1, 3: 0 }));
      check('geen winsten per stap, en de merken uit de tellers van vandaag', a.get('JSON.stringify(P.c.stap)') === '{}' &&
        a.get('[winsOp(P, 1), winsOp(P, 11), winsOp(P, 21), winsOp(P, 14)].join()') === '3,3,1,0');
      a.tik('verderKaart');
      await wacht();
      const voor = verdiendNu(a);
      await zetEnWacht(a, 'd1h5');
      await wacht(2000);
      const v = metWeek(a, verwacht, week);
      check('precies wat vandaag erbij komt (' + alsTekst(verschilVerdiend(voor, verdiendNu(a))) + ', verwacht ' + alsTekst(v) + ')',
        alsTekst(verschilVerdiend(voor, verdiendNu(a))) === alsTekst(v));
      check('geen teller per stap in het profiel', !Object.keys(opgeslagen(a, 'schaakheld1').cnt).some(function (k) { return /^c\.stap\./.test(k); }));
    });
  }

  /* ================= [7.8.x] de schuif in het venster "Hoe sterk speelt Turbo?" ================= */

  const STAP_KEUZE = 'schaakheld-stap', PAST = 'Deze past nu bij jou.', KAPOT_HIER = 'Je potje hier kan ik niet meer openen. Een nieuw potje haalt het weg.';
  const KAPOT_ALLES = 'Wat bewaard was, kan ik niet meer openen. Een nieuw potje haalt het weg.';
  const MERKZIN = { 1: 'Doet soms een dutje. Fijn om mee te beginnen.', 11: 'Denkt al best goed na.', 21: 'Kijkt ver vooruit. Pittig!' };
  const zinVan = function (stap) {
    return MERKZIN[stap] || (stap < 11 ? 'Sterker dan Slaapkop Turbo. Turbo is nog sterker.' : 'Sterker dan Turbo. Super Turbo is nog sterker.');
  };
  const plaatjeVan = function (stap) { return stap < 11 ? '😴' : stap < 21 ? '🐲' : '🚀'; };
  /* het venster zoals een kind het leest: waar de schuif staat, het plaatje, de naam, de zin, of hij past, en de knop */
  const kiezer = function (a) {
    return { stap: +a.el('kiesSchuif').value, plaatje: tekstVan(a, 'kiesEmoji'), naam: tekstVan(a, 'kiesNaam'), zin: tekstVan(a, 'kiesZin'),
      past: tekstVan(a, 'kiesPast'), knop: tekstVan(a, 'kiesGo') };
  };
  /* de schuif slepen tot een stap, zoals een vinger: de waarde verandert en de schuif meldt het meteen */
  const schuif = function (a, stap) { vulIn(a, a.el('kiesSchuif'), String(stap)); };
  const potjeKnopjes = function (a) { return a.el('modalBox').querySelectorAll('.kies-potje'); };
  /* winsten op een stap in het profiel, zoals het einde van een potje ze telt */
  const gewonnenOp = function (stap, n) {
    return 'bump("wins", ' + n + ')' + (stap >= 11 && stap < 21 ? '; bump("c.winsL2", ' + n + ')' : '') + (stap === 21 ? '; bump("c.winsL3", ' + n + ')' : '') +
      ([1, 11, 21].indexOf(stap) < 0 ? '; bump("c.stap.' + stap + '", ' + n + ')' : '');
  };
  const NIET_NIEUW = 'bump("xp", 500); bump("c.perfectScans", 5); bump("c.gamesPlayed", 5)';
  const begin = async function (a) { a.tik('kiesGo'); await wacht(); };
  const pauze = async function (a) { a.tik('backBtn'); await wacht(); thuisVenstersWeg(a); };

  await regel('[7.8.1] het venster toont bij elke stap het plaatje van zijn merk, zijn naam en zijn zin, en "' + PAST + '" alleen op het voorstel', async function (check) {
    const a = nieuwKind();
    await kiezerOpen(a);
    check('testopzet: een nieuw kind, het venster opent op stap 1', /Hoe sterk speelt Turbo\?/.test(a.scherm()) && kiezer(a).stap === 1);
    for (let s = 1; s <= 21; s++) {
      schuif(a, s);
      const k = kiezer(a);
      check('stap ' + s + ' (' + JSON.stringify(k) + ')', k.stap === s && k.plaatje === plaatjeVan(s) && k.naam === STAPNAMEN[s - 1] && k.zin === zinVan(s) &&
        k.past === (s === 1 ? PAST : ''));
    }
    const b = nieuwKind();
    b.ev(NIET_NIEUW);
    await kiezerOpen(b);
    const op = [];
    for (let s = 1; s <= 21; s++) { schuif(b, s); if (kiezer(b).past === PAST) op.push(s); }
    check('een kind dat niet nieuw is: alleen op stap 11 (' + op + ')', op.join() === '11');
    check('wat er staat, zoals een kind het leest (' + b.scherm() + ')', b.scherm().indexOf('🚀 Hoe sterk speelt Turbo? Super Turbo Kijkt ver vooruit. Pittig!') >= 0);
  });

  await regel('[7.8.2] min en plus gaan een stap, op 1 doet min niets en op 21 doet plus niets, en slepen zet de stap', async function (check) {
    const a = nieuwKind();
    await kiezerOpen(a);
    check('testopzet: op stap 1', kiezer(a).stap === 1);
    a.tik('kiesMin');
    check('min op stap 1: nog stap 1', kiezer(a).stap === 1 && kiezer(a).naam === 'Slaapkop Turbo');
    a.tik('kiesPlus');
    check('plus: stap 2, Slaapkop Turbo +1', kiezer(a).stap === 2 && kiezer(a).naam === 'Slaapkop Turbo +1' && kiezer(a).zin === zinVan(2));
    a.tik('kiesMin');
    check('min op stap 2: stap 1', kiezer(a).stap === 1 && kiezer(a).naam === 'Slaapkop Turbo');
    for (let i = 0; i < 25; i++) a.tik('kiesPlus');
    check('plus tot het eind: stap 21 (' + kiezer(a).stap + ')', kiezer(a).stap === 21 && kiezer(a).naam === 'Super Turbo' && kiezer(a).plaatje === '🚀');
    a.tik('kiesMin');
    check('min: stap 20, Turbo +9', kiezer(a).stap === 20 && kiezer(a).naam === 'Turbo +9');
    schuif(a, 14);
    check('slepen naar 14: Turbo +3', kiezer(a).stap === 14 && kiezer(a).naam === 'Turbo +3' && kiezer(a).zin === zinVan(14) && kiezer(a).plaatje === '🐲');
    a.tik('kiesMin');
    check('en dan min: 13', kiezer(a).stap === 13 && kiezer(a).naam === 'Turbo +2');
    check('schuiven begint geen potje', a.open() && !a.get('!!session'));
  });

  await regel('[7.8.3] de merken "😴 Slaapkop", "🐲 Turbo" en "🚀 Super Turbo" staan links, in het midden en rechts, en zetten de schuif op 1, 11 en 21', async function (check) {
    const a = nieuwKind();
    await kiezerOpen(a);
    const merken = a.el('modalBox').querySelectorAll('.kies-merk');
    const teksten = merken.map(function (k) { return a.doc.__tekst(k); });
    check('van links naar rechts (' + teksten.join(' | ') + ')', JSON.stringify(teksten) === JSON.stringify(['😴 Slaapkop', '🐲 Turbo', '🚀 Super Turbo']));
    schuif(a, 7);
    /* een kind tikt een naam op wat erop staat */
    for (const [tekst, stap] of [['🚀 Super Turbo', 21], ['😴 Slaapkop', 1], ['🐲 Turbo', 11]]) {
      tikEl(a, merken.filter(function (k) { return a.doc.__tekst(k) === tekst; })[0], tekst);
      check(tekst + ': stap ' + stap + ' (' + kiezer(a).stap + ')', kiezer(a).stap === stap && kiezer(a).naam === STAPNAMEN[stap - 1] && kiezer(a).zin === zinVan(stap));
    }
    check('een merk begint geen potje', a.open() && !a.get('!!session'));
  });

  await regel('[7.8.4] "Je potjes:" heeft per bewaard potje een knopje met de stap en de zet, op volgorde van de stap, en een tik zet de schuif daar', async function (check) {
    const o = opslagOpStap(13, ['e2e4', 'e7e5', 'g1f3', 'b8c6'], { updated: 1794700009000 });
    opslagOpStap(1, ['d2d4', 'd7d5'], { stap: undefined }, o);
    opslagOpStap(21, TWINTIG, {}, o);
    const a = nieuwKind({ opslag: o });
    await wacht();
    await kiezerOpen(a);
    const knopjes = potjeKnopjes(a).map(function (k) { return a.doc.__tekst(k); });
    check('de knopjes (' + knopjes.join(' | ') + ')', JSON.stringify(knopjes) === JSON.stringify(['Slaapkop Turbo · zet 2', 'Turbo +2 · zet 3', 'Super Turbo · zet 11']));
    check('met "Je potjes:" ervoor (' + a.scherm() + ')', a.scherm().indexOf('Je potjes: Slaapkop Turbo · zet 2 Turbo +2 · zet 3 Super Turbo · zet 11') >= 0);
    for (const [i, stap] of [[1, 13], [2, 21], [0, 1]]) {
      tikEl(a, potjeKnopjes(a)[i], 'knopje ' + i);
      check('knopje ' + (i + 1) + ': stap ' + stap + ' (' + kiezer(a).stap + ')', kiezer(a).stap === stap && kiezer(a).naam === STAPNAMEN[stap - 1]);
    }
    check('een knopje begint geen potje', a.open() && !a.get('!!session'));
    const b = nieuwKind();
    await kiezerOpen(b);
    check('zonder potje geen regel "Je potjes:"', !/Je potjes/.test(b.scherm()) && potjeKnopjes(b).length === 0 && kiezer(b).stap === 1);
    const c = nieuwKind({ opslag: opslagOpStap(14, ['e2e4', 'e2e4']) });
    await wacht();
    await kiezerOpen(c);
    schuif(c, 14);
    check('een potje dat niet te lezen is: geen knopje, en op zijn stap de zin dat het niet open kan', !/Je potjes/.test(c.scherm()) && potjeKnopjes(c).length === 0 &&
      kiezer(c).zin === KAPOT_HIER);
  });

  await regel('[7.8.4] met vier potjes bezig krijgen de drie die het laatst gespeeld zijn een knopje, op volgorde van hun stap, en de schuif bereikt het vierde', async function (check) {
    const o = opslagOpStap(3, ['e2e4', 'e7e5'], { updated: 1794700004000 });
    opslagOpStap(12, ['d2d4', 'd7d5'], { updated: 1794700001000 }, o);
    opslagOpStap(17, ['c2c4', 'c7c5', 'g1f3', 'g8f6'], { updated: 1794700003000 }, o);
    opslagOpStap(8, ['g1f3', 'g8f6'], { updated: 1794700002000 }, o);
    const a = nieuwKind({ opslag: o });
    await wacht();
    await kiezerOpen(a);
    const knopjes = potjeKnopjes(a).map(function (k) { return a.doc.__tekst(k); });
    check('de drie laatste, op volgorde van de stap (' + knopjes.join(' | ') + ')',
      JSON.stringify(knopjes) === JSON.stringify(['Slaapkop Turbo +2 · zet 2', 'Slaapkop Turbo +7 · zet 2', 'Turbo +6 · zet 3']));
    schuif(a, 12);
    check('de schuif op stap 12: Verder · zet 2 ▶ (' + kiezer(a).knop + ')', kiezer(a).naam === 'Turbo +1' && kiezer(a).knop === 'Verder · zet 2 ▶');
    await begin(a);
    check('verder met het vierde potje', opSpeelscherm(a) && a.get('!!session && session.sterkte === 12') && zettenVan(a) === JSON.stringify(['d2d4', 'd7d5']));
  });

  await regel('[7.8.5] de knop zegt "Speel ▶" zonder potje op de stap en "Verder · zet N ▶" met een, en begint of gaat verder zonder vraag', async function (check) {
    Math.random = function () { return 0.1; };
    const a = nieuwKind({ opslag: opslagOpStap(14, ['e2e4', 'e7e5', 'g1f3', 'b8c6']) });
    await wacht();
    await kiezerOpen(a);
    check('testopzet: het venster opent op stap 1', kiezer(a).stap === 1);
    check('op stap 1: Speel ▶ (' + kiezer(a).knop + ')', kiezer(a).knop === 'Speel ▶');
    schuif(a, 14);
    check('op stap 14: Verder · zet 3 ▶ (' + kiezer(a).knop + ')', kiezer(a).knop === 'Verder · zet 3 ▶');
    a.tik('kiesPlus');
    check('op stap 15: Speel ▶ (' + kiezer(a).knop + ')', kiezer(a).knop === 'Speel ▶');
    a.tik('kiesMin');
    await begin(a);
    check('verder met het potje op stap 14, zonder vraag', !a.open() && opSpeelscherm(a) && a.get('!!session && session.sterkte === 14') &&
      zettenVan(a) === JSON.stringify(['e2e4', 'e7e5', 'g1f3', 'b8c6']) && balkNaam(a) === 'Turbo +3');
    await pauze(a);
    await kiezerOpen(a);
    schuif(a, 15);
    await begin(a);
    check('een nieuw potje op stap 15, zonder vraag', !a.open() && opSpeelscherm(a) && a.get('!!session && session.sterkte === 15') && a.fen() === START_FEN_O &&
      balkNaam(a) === 'Turbo +4');
    await zetEnWacht(a, 'e2e4');
    const g = (opgeslagen(a, POTJE) || {}).games || {};
    check('het potje op stap 14 staat er nog, het nieuwe staat onder stap15 (' + JSON.stringify(Object.keys(g)) + ')', !!g.stap14 && g.stap14.moves.length === 4 &&
      !!g.stap15 && g.stap15.moves[0] === 'e2e4' && g.stap15.moves.length === 2);
  });

  /* per geval: wat het profiel heeft, en waar het venster dan opent met "Deze past nu bij jou." */
  const VOORSTELLEN = [
    ['een nieuw kind, nog niets gewonnen', '', 1],
    ['een nieuw kind, een keer gewonnen op stap 1', 'bump("xp", 40); bump("c.gamesPlayed", 1); ' + gewonnenOp(1, 1), 1],
    ['een nieuw kind, twee keer gewonnen op stap 1', 'bump("xp", 80); bump("c.gamesPlayed", 2); ' + gewonnenOp(1, 2), 2],
    ['een nieuw kind, twee keer gewonnen op stap 5', 'bump("xp", 130); bump("c.gamesPlayed", 2); ' + gewonnenOp(5, 2), 6],
    ['een nieuw kind, een keer gewonnen op stap 1 en een keer op stap 2', 'bump("xp", 85); bump("c.gamesPlayed", 2); ' + gewonnenOp(1, 1) + '; ' + gewonnenOp(2, 1), 1],
    ['een kind dat niet nieuw is, nog niets gewonnen', NIET_NIEUW, 11],
    ['het antwoord "sterk", nog niets gewonnen', 'setPref("start", "sterk")', 11],
    ['een kind dat niet nieuw is, twee keer gewonnen op stap 3: nooit onder 11', NIET_NIEUW + '; ' + gewonnenOp(3, 2), 11],
    ['een kind dat niet nieuw is, twee keer gewonnen op stap 10', NIET_NIEUW + '; ' + gewonnenOp(10, 2), 11],
    ['twee keer gewonnen op stap 11', NIET_NIEUW + '; ' + gewonnenOp(11, 2), 12],
    ['een keer gewonnen op stap 11', NIET_NIEUW + '; ' + gewonnenOp(11, 1), 11],
    ['twee keer op stap 14, drie keer op 12 en een keer op 17: boven de hoogste stap met twee winsten', NIET_NIEUW + '; ' + gewonnenOp(14, 2) + '; ' +
      gewonnenOp(12, 3) + '; ' + gewonnenOp(17, 1), 15],
    ['twee keer gewonnen op stap 20', NIET_NIEUW + '; ' + gewonnenOp(20, 2), 21],
    ['een keer gewonnen op stap 21', NIET_NIEUW + '; ' + gewonnenOp(21, 1), 21],
    ['een keer op stap 21 en twee keer op 14', NIET_NIEUW + '; ' + gewonnenOp(14, 2) + '; ' + gewonnenOp(21, 1), 21],
    ['winsten op 21 van vandaag, ook al is het kind verder nieuw', gewonnenOp(21, 1), 21]
  ];
  for (const [wat, opzet, stap] of VOORSTELLEN) {
    await regel('[7.8.6] het voorstel bij ' + wat + ': stap ' + stap, async function (check) {
      const a = nieuwKind();
      if (opzet) a.ev(opzet);
      await kiezerOpen(a);
      check('het venster opent op stap ' + stap + ' met "' + PAST + '" (' + JSON.stringify(kiezer(a)) + ')', kiezer(a).stap === stap && kiezer(a).past === PAST &&
        kiezer(a).naam === STAPNAMEN[stap - 1]);
    });
  }

  await regel('[7.8.7] de kaart op Thuis die een potje tegen Turbo voorstelt, noemt het voorstel met zijn naam en begint daar', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    Math.random = function () { return 0.1; };
    for (const [wat, opzet, kaart] of [['R7 na een rondje', 'P.lastKind = "scan"', /^Speel een potje Die past nu bij jou\. ▶ Potje tegen Turbo \+4$/],
      ['R3 na vijf dagen weg', 'P.lastSeen = "2026-11-07"', /^Speel een potje Je bent nog steeds Loper \S+\. Zin in een potje tegen Turbo \+4\? ▶ Speel een potje$/]]) {
      const a = nieuwKind();
      a.ev(NIET_NIEUW + '; ' + gewonnenOp(14, 2) + '; ' + opzet + '; saveP()');
      const b = herlaad(a);
      await wacht();
      thuisVenstersWeg(b);
      check(wat + ': de kaart (' + tekstVan(b, 'verderKaart') + ')', !b.open() && kaart.test(tekstVan(b, 'verderKaart')));
      b.tik('verderKaart');
      await wacht();
      check(wat + ': een nieuw potje op stap 15 (' + b.get('session && session.sterkte') + ')', opSpeelscherm(b) && b.get('!!session && session.sterkte === 15') &&
        b.fen() === START_FEN_O && balkNaam(b) === 'Turbo +4');
    }
    const c = nieuwKind();
    c.ev(NIET_NIEUW + '; ' + gewonnenOp(15, 1) + '; ' + gewonnenOp(14, 2) + '; P.lastKind = "scan"; saveP()');
    const d = herlaad(c);
    await wacht();
    thuisVenstersWeg(d);
    check('met een winst op die stap telt de kaart die (' + tekstVan(d, 'verderKaart') + ')',
      /^Speel een potje Je hebt Turbo \+4 al 1 keer verslagen\. Lukt het nog een keer\? ▶ Potje tegen Turbo \+4$/.test(tekstVan(d, 'verderKaart')));
  });

  /* de zin over Turbo verslaan hoort bij een kind dat sterk begon, Turbo nog niet versloeg en een kaart voor Turbo krijgt */
  await regel('[7.8.7] een kind dat sterk begon: zonder winst zegt de kaart voor Turbo dat na twee winsten Turbo +1 wacht; na alleen een winst op Super Turbo stelt ze Super Turbo voor en zegt niets over Turbo; na een winst op Turbo telt ze die; een kind dat niet sterk begon, hoort dat Turbo past', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    for (const [wat, opzet, kaart, stap] of [['zonder winst', 'setPref("start", "sterk"); ', /^Speel een potje Win je twee keer van Turbo, dan wacht Turbo \+1\. ▶ Potje tegen Turbo$/, 11],
      ['een winst op Super Turbo', 'setPref("start", "sterk"); ' + gewonnenOp(21, 1) + '; ',
        /^Speel een potje Je hebt Super Turbo al 1 keer verslagen\. Lukt het nog een keer\? ▶ Potje tegen Super Turbo$/, 21],
      ['een winst op Turbo', 'setPref("start", "sterk"); ' + gewonnenOp(11, 1) + '; ',
        /^Speel een potje Je hebt Turbo al 1 keer verslagen\. Lukt het nog een keer\? ▶ Potje tegen Turbo$/, 11],
      ['niet sterk begonnen, zonder winst op Turbo', 'bump("xp", 200); bump("c.gamesPlayed", 5); ', /^Speel een potje Die past nu bij jou\. ▶ Potje tegen Turbo$/, 11]]) {
      const a = nieuwKind();
      a.ev(opzet + 'P.lastKind = "scan"; saveP()');
      const b = herlaad(a);
      await wacht();
      thuisVenstersWeg(b);
      check(wat + ': de kaart (' + tekstVan(b, 'verderKaart') + ')', !b.open() && kaart.test(tekstVan(b, 'verderKaart')));
      b.tik('verderKaart');
      await wacht();
      check(wat + ': een potje op stap ' + stap + ' (' + b.get('session && session.sterkte') + ')', b.get('!!session && session.sterkte === ' + stap));
    }
  });

  await regel('[7.8.8] de schuif opent op de stap die het laatst begon op dit apparaat, ook na herladen en na verder spelen met de kaart', async function (check) {
    Math.random = function () { return 0.1; };
    const a = nieuwKind({ opslag: opslagOpStap(17, ['e2e4', 'e7e5']) });
    await wacht();
    await kiezerOpen(a);
    check('testopzet: zonder eerder begin op het voorstel, stap 1', kiezer(a).stap === 1 && opgeslagen(a, STAP_KEUZE) === null);
    schuif(a, 7);
    await begin(a);
    check('testopzet: een potje op stap 7', a.get('!!session && session.sterkte === 7'));
    check('bewaard: stap 7 en het voorstel van toen (' + JSON.stringify(opgeslagen(a, STAP_KEUZE)) + ')',
      JSON.stringify(opgeslagen(a, STAP_KEUZE)) === JSON.stringify({ stap: 7, voorstel: 1 }));
    await pauze(a);
    await kiezerOpen(a);
    check('het venster opent op stap 7, zonder "' + PAST + '" (' + JSON.stringify(kiezer(a)) + ')', kiezer(a).stap === 7 && kiezer(a).past === '' &&
      kiezer(a).naam === 'Slaapkop Turbo +6');
    a.ev('closeModal()');
    const b = herlaad(a);
    await wacht();
    await kiezerOpen(b);
    check('na herladen ook', kiezer(b).stap === 7);
    b.ev('closeModal()');
    b.tik('verderKaart');
    await wacht();
    check('testopzet: Verder gaat verder op stap 17', b.get('!!session && session.sterkte === 17'));
    await pauze(b);
    await kiezerOpen(b);
    check('daarna opent het venster op stap 17 (' + kiezer(b).stap + ')', kiezer(b).stap === 17 && kiezer(b).knop === 'Verder · zet 2 ▶');
  });

  await regel('[7.8.8] is het voorstel veranderd sinds het laatste begin, dan opent de schuif op het nieuwe voorstel', async function (check) {
    const a = nieuwKind();
    a.ev(NIET_NIEUW);
    await kiezerOpen(a);
    check('testopzet: het voorstel is stap 11', kiezer(a).stap === 11 && kiezer(a).past === PAST);
    schuif(a, 9);
    await begin(a);
    await pauze(a);
    await kiezerOpen(a);
    check('testopzet: het venster opent op stap 9', kiezer(a).stap === 9);
    a.ev('closeModal()');
    a.ev(gewonnenOp(11, 1));
    await kiezerOpen(a);
    check('een winst op 11 verandert het voorstel niet: nog stap 9', kiezer(a).stap === 9);
    a.ev('closeModal()');
    a.ev(gewonnenOp(11, 1));
    await kiezerOpen(a);
    check('na de tweede winst op 11: het nieuwe voorstel, stap 12, met "' + PAST + '" (' + JSON.stringify(kiezer(a)) + ')', kiezer(a).stap === 12 &&
      kiezer(a).past === PAST);
    check('openen schreef niets', JSON.stringify(opgeslagen(a, STAP_KEUZE)) === JSON.stringify({ stap: 9, voorstel: 11 }));
  });

  for (const [wat, waarde] of [['geen JSON', '{"stap":7'], ['een getal', '7'], ['null', 'null'], ['een lijst', '[7,1]'], ['stap 0', '{"stap":0,"voorstel":1}'],
    ['stap 22', '{"stap":22,"voorstel":1}'], ['stap als tekst', '{"stap":"7","voorstel":1}'], ['stap 7.5', '{"stap":7.5,"voorstel":1}'],
    ['zonder voorstel', '{"stap":7}'], ['het voorstel als tekst', '{"stap":7,"voorstel":"1"}']]) {
    await regel('[7.8.8] een schaakheld-stap die niet te lezen is (' + wat + '), telt niet: het venster opent op het voorstel, en een begin schrijft hem goed', async function (check) {
      const o = maakOpslag();
      o.setItem(STAP_KEUZE, waarde);
      const a = nieuwKind({ opslag: o });
      await wacht();
      await kiezerOpen(a);
      check('op het voorstel, stap 1 (' + kiezer(a).stap + ')', kiezer(a).stap === 1 && kiezer(a).past === PAST);
      check('openen liet hem staan', a.opslag.getItem(STAP_KEUZE) === waarde);
      a.tik('kiesPlus');
      await begin(a);
      check('na een begin op stap 2: goed bewaard', JSON.stringify(opgeslagen(a, STAP_KEUZE)) === JSON.stringify({ stap: 2, voorstel: 1 }));
    });
  }
  await regel('[7.8.8] een schaakheld-stap die te lezen is: stap 7 met voorstel 1 opent op stap 7', async function (check) {
    const o = maakOpslag();
    o.setItem(STAP_KEUZE, '{"stap":7,"voorstel":1}');
    const a = nieuwKind({ opslag: o });
    await wacht();
    await kiezerOpen(a);
    check('op stap 7 (' + kiezer(a).stap + ')', kiezer(a).stap === 7);
  });

  await regel('[7.8.8] Alles wissen haalt schaakheld-stap weg', async function (check) {
    const o = maakOpslag();
    o.setItem(STAP_KEUZE, '{"stap":7,"voorstel":1}');
    const a = nieuwKind({ opslag: o });
    await wacht();
    check('testopzet: hij staat er', a.opslag.getItem(STAP_KEUZE) !== null);
    a.tik('setBtn');
    await wacht();
    a.tik('setReset');
    await wacht();
    a.tik('rstGo');
    await wacht();
    check('weg', a.opslag.getItem(STAP_KEUZE) === null);
  });

  for (const [wat, opzet, waarde, stap, naam] of [['stap 21 met voorstel 11', NIET_NIEUW, '{"stap":21,"voorstel":11}', 21, 'Super Turbo'],
    ['stap 14 met voorstel 21', NIET_NIEUW + '; ' + gewonnenOp(21, 1), '{"stap":14,"voorstel":21}', 14, 'Turbo +3'],
    ['stap 14 zonder voorstel (null): het kind zag er nog geen, dus het voorstel', NIET_NIEUW, '{"stap":14,"voorstel":null}', 11, 'Turbo']]) {
    await regel('[7.8.8] een schaakheld-stap met ' + wat + ' telt: het venster opent op stap ' + stap, async function (check) {
      const o = maakOpslag();
      o.setItem(STAP_KEUZE, waarde);
      const a = nieuwKind({ opslag: o });
      a.ev(opzet);
      await wacht();
      await kiezerOpen(a);
      check('op stap ' + stap + ' (' + JSON.stringify(kiezer(a)) + ')', kiezer(a).stap === stap && kiezer(a).naam === naam);
    });
  }

  const gewonnenOpDertien = NIET_NIEUW + '; ' + gewonnenOp(13, 2) + '; ' + gewonnenOp(14, 1) + '; saveP()';
  await regel('[7.8.8] na de tweede winst op een stap en Revanche opent de schuif op het nieuwe voorstel met "' + PAST + '"; begint het kind daarna een andere stap, dan opent hij daar', async function (check) {
    const a = nieuwKind({ opslag: opslagOpStap(14, MAT_DOOR_KIND) });
    a.ev(gewonnenOpDertien);
    await wacht();
    thuisVenstersWeg(a);
    await kiezerOpen(a);
    check('testopzet: het venster opent op het voorstel, stap 14, met het potje', kiezer(a).stap === 14 && kiezer(a).past === PAST && kiezer(a).knop === 'Verder · zet 3 ▶');
    await begin(a);
    check('bewaard: stap 14 en het voorstel 14 (' + a.opslag.getItem(STAP_KEUZE) + ')', JSON.stringify(opgeslagen(a, STAP_KEUZE)) === JSON.stringify({ stap: 14, voorstel: 14 }));
    await zetEnWacht(a, 'd1h5');
    await wacht(2000);
    check('testopzet: de tweede winst op 14, het voorstel is nu 15', a.get('!!session && session.over') && a.get('stapVoorstel(P, stadium(P))') === 15);
    tikTekst(a, 'Revanche');
    await wacht();
    check('testopzet: Revanche op 14', opSpeelscherm(a) && a.get('session.sterkte') === 14 && a.fen() === START_FEN_O);
    check('Revanche verandert alleen de stap (' + a.opslag.getItem(STAP_KEUZE) + ')', JSON.stringify(opgeslagen(a, STAP_KEUZE)) === JSON.stringify({ stap: 14, voorstel: 14 }));
    await pauze(a);
    await kiezerOpen(a);
    check('het venster opent op 15 met "' + PAST + '" (' + JSON.stringify(kiezer(a)) + ')', kiezer(a).stap === 15 && kiezer(a).past === PAST && kiezer(a).naam === 'Turbo +4');
    schuif(a, 12);
    await begin(a);
    check('bewaard: stap 12 en het voorstel dat het kind zag (' + a.opslag.getItem(STAP_KEUZE) + ')', JSON.stringify(opgeslagen(a, STAP_KEUZE)) === JSON.stringify({ stap: 12, voorstel: 15 }));
    await pauze(a);
    await kiezerOpen(a);
    check('daarna opent het venster op 12 (' + kiezer(a).stap + ')', kiezer(a).stap === 12 && kiezer(a).past === '');
    a.ev('closeModal()');
    const b = herlaad(a);
    await wacht();
    await kiezerOpen(b);
    check('ook na herladen', kiezer(b).stap === 12);
  });

  await regel('[7.8.8] na de tweede winst op een stap en "Verder" met een ander potje opent de schuif op het nieuwe voorstel met "' + PAST + '"', async function (check) {
    const o = opslagOpStap(14, MAT_DOOR_KIND);
    opslagOpStap(9, ['e2e4', 'e7e5'], { updated: 1794700005000 }, o);
    const a = nieuwKind({ opslag: o });
    a.ev(gewonnenOpDertien);
    await wacht();
    thuisVenstersWeg(a);
    await kiezerOpen(a);
    check('testopzet: het venster opent op stap 14 met het potje', kiezer(a).stap === 14 && kiezer(a).knop === 'Verder · zet 3 ▶');
    await begin(a);
    await zetEnWacht(a, 'd1h5');
    await wacht(2000);
    check('testopzet: gewonnen, het voorstel is nu 15', a.get('!!session && session.over') && a.get('stapVoorstel(P, stadium(P))') === 15);
    await naarHuis(a);
    check('testopzet: de kaart noemt het potje op stap 9 (' + tekstVan(a, 'verderKaart') + ')', opThuis(a) && /^Verder: je potje tegen Slaapkop Turbo \+8/.test(tekstVan(a, 'verderKaart')));
    a.tik('verderKaart');
    await wacht();
    check('testopzet: verder op stap 9', a.get('!!session && session.sterkte === 9'));
    check('Verder verandert alleen de stap (' + a.opslag.getItem(STAP_KEUZE) + ')', JSON.stringify(opgeslagen(a, STAP_KEUZE)) === JSON.stringify({ stap: 9, voorstel: 14 }));
    await pauze(a);
    await kiezerOpen(a);
    check('het venster opent op 15 met "' + PAST + '" (' + JSON.stringify(kiezer(a)) + ')', kiezer(a).stap === 15 && kiezer(a).past === PAST);
  });

  /* wat elk soort begin bewaart, met en zonder een eerder voorstel: het venster en de kaarten die het voorstel noemen,
     bewaren het voorstel dat ze lieten zien; Revanche, Verder en de kaarten die om een merk vragen, veranderen alleen de
     stap, en zonder eerder voorstel bewaren ze er geen (null) */
  const BEGINNEN = [
    ['"Speel ▶" in het venster', '', async function (a) { await kiezerOpen(a); schuif(a, 7); await begin(a); }, 7, 1, 1],
    ['de kaart die het voorstel noemt (R7)', NIET_NIEUW + '; ' + gewonnenOp(14, 2) + '; P.lastKind = "scan"', async function (a) { a.tik('verderKaart'); await wacht(); }, 15, 15, 15],
    ['de kaart voor wie terugkomt (R3)', NIET_NIEUW + '; ' + gewonnenOp(14, 2) + '; P.lastSeen = "2026-11-07"', async function (a) { a.tik('verderKaart'); await wacht(); }, 15, 15, 15],
    ['Verder op de kaart', '', async function (a) { a.tik('verderKaart'); await wacht(); }, 14, 5, null, ['e2e4', 'e7e5']],
    ['Revanche', '', async function (a) { a.tik('verderKaart'); await wacht(); await zetEnWacht(a, 'd1h5'); await wacht(2000); tikTekst(a, 'Revanche'); await wacht(); }, 14, 5, null, MAT_DOOR_KIND],
    ['de kaart van het weekdoel', 'bump("xp", 500); setPref("weekGoal", { kind: "wins", n: 2, lvl: 3 })', async function (a) { a.tik('verderKaart'); await wacht(); }, 21, 5, null],
    ['de kaart van een meesterproef', 'bump("xp", 950); bump("c.perfectScans", 5); bump("c.gamesPlayed", 5); P.lastKind = "scan"', async function (a) { a.tik('verderKaart'); await wacht(); }, 11, 5, null]
  ];
  for (const [wat, opzet, doe, stap, metEerder, zonder, zetten] of BEGINNEN) {
    await regel('[7.8.8] wat ' + wat + ' bewaart: stap ' + stap + (metEerder === 5 ? ', en het voorstel dat er stond' : ', en het voorstel dat het kind zag'), async function (check) {
      zetDatum('2026-11-12T16:00:00');
      Math.random = function () { return 0.1; };
      for (const eerder of [true, false]) {
        const o = zetten ? opslagOpStap(14, zetten) : maakOpslag();
        if (eerder) o.setItem(STAP_KEUZE, '{"stap":3,"voorstel":5}');
        const a = nieuwKind({ opslag: o });
        if (opzet) a.ev(opzet);
        a.ev('saveP()');
        const b = herlaad(a);
        await wacht();
        thuisVenstersWeg(b);
        await doe(b);
        const v = eerder ? metEerder : zonder;
        check((eerder ? 'met' : 'zonder') + ' een eerder voorstel: een potje op stap ' + stap + ' (' + b.get('session && session.sterkte') + ')', b.get('!!session && session.sterkte === ' + stap));
        check((eerder ? 'met' : 'zonder') + ' een eerder voorstel: bewaard {stap: ' + stap + ', voorstel: ' + v + '} (' + b.opslag.getItem(STAP_KEUZE) + ')',
          JSON.stringify(opgeslagen(b, STAP_KEUZE)) === JSON.stringify({ stap: stap, voorstel: v }));
      }
    });
  }

  /* een apparaat van vandaag heeft geen schaakheld-stap: een eerste begin zonder voorstel mag een voorstel dat het kind
     verdiende maar nooit zag, niet verbergen */
  const ZONDER_SLEUTEL = [
    ['Verder op de kaart', NIET_NIEUW + '; ' + gewonnenOp(14, 2), ['e2e4', 'e7e5'], async function (a) { a.tik('verderKaart'); await wacht(); }, 9],
    ['Revanche, terwijl er niets te lezen staat', NIET_NIEUW + '; ' + gewonnenOp(14, 2), MAT_DOOR_KIND, async function (a) {
      a.tik('verderKaart'); await wacht(); await zetEnWacht(a, 'd1h5'); await wacht(2000); a.opslag.setItem(STAP_KEUZE, 'kapot{'); tikTekst(a, 'Revanche'); await wacht(); }, 9],
    ['de kaart van het weekdoel', NIET_NIEUW + '; ' + gewonnenOp(14, 2) + '; setPref("weekGoal", { kind: "wins", n: 2, lvl: 3 })', null,
      async function (a) { a.tik('verderKaart'); await wacht(); }, 21],
    ['de kaart van een meesterproef', 'bump("xp", 3300); bump("c.perfectScans", 5); bump("c.gamesPlayed", 9); ' + gewonnenOp(14, 2) + '; ' + gewonnenOp(11, 1) +
      '; P.lastKind = "scan"', null, async function (a) { a.tik('verderKaart'); await wacht(); }, 21]
  ];
  for (const [wat, opzet, zetten, doe, stap] of ZONDER_SLEUTEL) {
    await regel('[7.8.8] een apparaat zonder schaakheld-stap dat begint met ' + wat + ': stap ' + stap + ' zonder voorstel, en daarna opent het venster op het voorstel 15 met "' + PAST + '"', async function (check) {
      zetDatum('2026-11-12T16:00:00');
      Math.random = function () { return 0.1; };
      const a = nieuwKind({ opslag: zetten ? opslagOpStap(9, zetten) : maakOpslag() });
      a.ev(opzet + '; saveP()');
      const b = herlaad(a);
      await wacht();
      thuisVenstersWeg(b);
      check('testopzet: geen schaakheld-stap, en het voorstel is 15', b.opslag.getItem(STAP_KEUZE) === null && b.get('stapVoorstel(P, stadium(P))') === 15);
      await doe(b);
      check('een potje op stap ' + stap + ' (' + b.get('session && session.sterkte') + ')', opSpeelscherm(b) && b.get('!!session && session.sterkte === ' + stap));
      check('bewaard: stap ' + stap + ' zonder voorstel (' + b.opslag.getItem(STAP_KEUZE) + ')', b.opslag.getItem(STAP_KEUZE) === JSON.stringify({ stap: stap, voorstel: null }));
      await pauze(b);
      await kiezerOpen(b);
      check('het venster opent op 15 met "' + PAST + '" (' + JSON.stringify(kiezer(b)) + ')', kiezer(b).stap === 15 && kiezer(b).past === PAST && kiezer(b).naam === 'Turbo +4');
    });
  }

  await regel('[7.8.9] compat: een apparaat zonder schaakheld-stap opent het venster op het voorstel, met zijn potjes van vandaag, en verliest niets', async function (check) {
    zetDatum('2026-11-16T09:00:00');
    const o = opslagMetPotjes({ 1: ['e2e4', 'e7e5'], 2: ['d2d4', 'd7d5', 'c2c4', 'e7e6'] });
    o.setItem('schaakheld1', JSON.stringify({ v: 2, epoch: 0,
      cnt: { xp: { d1: 900, d2: 40 }, wins: { d1: 7 }, 'c.winsL2': { d1: 3 }, 'c.gamesPlayed': { d1: 12 }, 'wk.2026-W47.wins2': { d1: 1 } },
      set: { badges: { potje: true, winst: true, turbo2: true } },
      lww: { name: { v: 'Mees', t: 1 }, guard: { v: false, t: 1 }, predict: { v: false, t: 1 }, weekGoal: { v: { kind: 'wins', n: 3, lvl: 2 }, t: 1 } },
      max: { best: 0, goal: {} }, friends: {},
      loc: { streak: 0, lastLevel: 1, shownBadges: ['potje', 'winst', 'turbo2'], day: { date: '2026-11-16', winsByLvl: { 1: 2, 2: 1, 3: 0 }, vriend: {} } } }));
    const a = maakApparaat(null, { opslag: o });
    await wacht();
    thuisVenstersWeg(a);
    const profiel = a.opslag.getItem('schaakheld1'), potjes = a.opslag.getItem(POTJE);
    check('testopzet: alles van vandaag staat er', a.get('P.xp') === 940 && a.get('P.wins') === 7 && a.get('P.c.winsL2') === 3 && a.get('Object.keys(P.badges).length') === 3 &&
      a.get('JSON.stringify(P.day.winsByLvl)') === JSON.stringify({ 1: 2, 2: 1, 3: 0 }) && opgeslagen(a, STAP_KEUZE) === null);
    await kiezerOpen(a);
    check('het voorstel: drie keer gewonnen op Turbo, dus stap 12 (' + JSON.stringify(kiezer(a)) + ')', kiezer(a).stap === 12 && kiezer(a).past === PAST &&
      kiezer(a).naam === 'Turbo +1');
    check('de potjes van vandaag als knopjes (' + potjeKnopjes(a).map(function (k) { return a.doc.__tekst(k); }).join(' | ') + ')',
      potjeKnopjes(a).map(function (k) { return a.doc.__tekst(k); }).join(' | ') === 'Slaapkop Turbo · zet 2 | Turbo · zet 3');
    for (const s of [1, 21, 5]) schuif(a, s);
    tikEl(a, niveauKnop(a, 3), 'merk 3');
    tikEl(a, potjeKnopjes(a)[1], 'het potje op stap 11');
    check('het potje op stap 11: Verder · zet 3 ▶ (' + kiezer(a).knop + ')', kiezer(a).stap === 11 && kiezer(a).knop === 'Verder · zet 3 ▶');
    a.tik('mClose');
    await wacht();
    check('na openen, schuiven en sluiten: het profiel letter voor letter gelijk', a.opslag.getItem('schaakheld1') === profiel);
    check('en de potjes ook, en niets bewaard voor de schuif', a.opslag.getItem(POTJE) === potjes && opgeslagen(a, STAP_KEUZE) === null);
    await kiezerOpen(a);
    tikEl(a, potjeKnopjes(a)[1], 'het potje op stap 11');
    await begin(a);
    check('Verder gaat verder met het potje van vandaag, en de opslag blijft gelijk tot de volgende zet', a.get('!!session && session.sterkte === 11') &&
      zettenVan(a) === JSON.stringify(['d2d4', 'd7d5', 'c2c4', 'e7e6']) && a.opslag.getItem(POTJE) === potjes);
  });

  await regel('[7.8.11] op de stap van een potje dat niet te lezen is, zegt de zin dat het niet open kan; een nieuw potje op een andere stap laat het staan, een nieuw potje daar haalt het weg', async function (check) {
    const o = opslagOpStap(14, ['e2e4', 'e2e4']);
    opslagOpStap(5, ['d2d4', 'd7d5'], {}, o);
    const a = nieuwKind({ opslag: o });
    await wacht();
    await kiezerOpen(a);
    check('geen eigen alinea boven de schuif (' + a.scherm() + ')', !/kan ik niet meer openen/.test(a.scherm()));
    const anders = [];
    for (let s = 1; s <= 21; s++) { schuif(a, s); if (kiezer(a).zin !== (s === 14 ? KAPOT_HIER : zinVan(s))) anders.push(s + ': ' + kiezer(a).zin); }
    check('de zin van elke stap, op 14 dat het niet open kan' + (anders.length ? ' (' + anders.join(' | ') + ')' : ''), anders.length === 0);
    schuif(a, 14);
    check('op 14: Turbo +3, met Speel ▶', kiezer(a).naam === 'Turbo +3' && kiezer(a).knop === 'Speel ▶');
    schuif(a, 7);
    await begin(a);
    await pauze(a);
    await kiezerOpen(a);
    schuif(a, 14);
    check('na een nieuw potje op stap 7 zegt stap 14 het nog, en het staat er nog', kiezer(a).zin === KAPOT_HIER && !!((opgeslagen(a, POTJE) || {}).games || {}).stap14);
    await begin(a);
    const g = (opgeslagen(a, POTJE) || {}).games || {};
    check('een nieuw potje op 14 haalt het weg; het potje op 5 blijft', opSpeelscherm(a) && a.get('session.sterkte === 14') && !g.stap14 && !!g.stap5);
    await pauze(a);
    await kiezerOpen(a);
    schuif(a, 14);
    check('daarna de zin van stap 14', kiezer(a).zin === zinVan(14));
  });

  await regel('[7.8.11] is niets van de bewaarde potjes te lezen, dan zegt elke stap "' + KAPOT_ALLES + '", en een nieuw potje haalt het weg', async function (check) {
    const o = maakOpslag();
    o.setItem(POTJE, 'kapot{');
    const a = nieuwKind({ opslag: o });
    await wacht();
    await kiezerOpen(a);
    const anders = [];
    for (let s = 1; s <= 21; s++) { schuif(a, s); if (kiezer(a).zin !== KAPOT_ALLES) anders.push(s); }
    check('elke stap (' + anders + ')', anders.length === 0 && !/Je potjes/.test(a.scherm()));
    schuif(a, 9);
    await begin(a);
    check('een nieuw potje op stap 9 haalt het weg', opSpeelscherm(a) && a.get('session.sterkte === 9') && a.opslag.getItem(POTJE) === null);
    await pauze(a);
    await kiezerOpen(a);
    schuif(a, 14);
    check('daarna de zin van de stap', kiezer(a).zin === zinVan(14));
  });

  /* de kaarten die om potjes of winsten op een merk vragen: binnen het merk op de stap waar de schuif opent, anders op het merk;
     de knop noemt de stap die begint */
  const MEESTERPROEF_TURBO = 'bump("xp", 1000); bump("c.perfectScans", 5); bump("c.gamesPlayed", 9); ' + gewonnenOp(14, 2) + '; P.lastKind = "scan"';
  const MERKKAARTEN = [
    ['de meesterproef "versla Turbo 3 keer", de schuif opent op het voorstel 15', MEESTERPROEF_TURBO, null, /meesterproef: versla Turbo/, 15],
    ['de meesterproef "versla Turbo 3 keer", de schuif opent op 17', MEESTERPROEF_TURBO, '{"stap":17,"voorstel":15}', /meesterproef: versla Turbo/, 17],
    ['de meesterproef "versla Turbo 3 keer", de schuif opent op 9, buiten het merk', MEESTERPROEF_TURBO, '{"stap":9,"voorstel":15}', /meesterproef: versla Turbo/, 11],
    ['de meesterproef "versla Super Turbo", de schuif opent op 15, buiten het merk', 'bump("xp", 3300); bump("c.perfectScans", 5); bump("c.gamesPlayed", 9); ' +
      gewonnenOp(14, 2) + '; ' + gewonnenOp(11, 1) + '; P.lastKind = "scan"', null, /Win je, dan word je Koning/, 21],
    ['het weekdoel "keer winnen van Turbo", de schuif opent op het voorstel 15', NIET_NIEUW + '; ' + gewonnenOp(14, 2) + '; setPref("weekGoal", { kind: "wins", n: 2, lvl: 2 })',
      null, /Nog 2 keer winnen van Turbo en je weekdoel is gehaald\./, 15],
    ['het weekdoel "potjes tegen Turbo", de schuif opent op 13', NIET_NIEUW + '; ' + gewonnenOp(14, 2) + '; setPref("weekGoal", { kind: "potjes", n: 2, lvl: 2 })',
      '{"stap":13,"voorstel":15}', /Nog 2 potjes tegen Turbo en je weekdoel is gehaald\./, 13],
    ['het weekdoel "keer winnen van Turbo", het laatste begin was 13 bij voorstel 11, het voorstel is nu 15 en de schuif opent daar', NIET_NIEUW + '; ' +
      gewonnenOp(14, 2) + '; setPref("weekGoal", { kind: "wins", n: 2, lvl: 2 })', '{"stap":13,"voorstel":11}', /Nog 2 keer winnen van Turbo en je weekdoel is gehaald\./, 15],
    ['het weekdoel "keer winnen van Turbo", het laatste begin was 13 zonder voorstel, de schuif opent op het voorstel 15', NIET_NIEUW + '; ' +
      gewonnenOp(14, 2) + '; setPref("weekGoal", { kind: "wins", n: 2, lvl: 2 })', '{"stap":13,"voorstel":null}', /Nog 2 keer winnen van Turbo en je weekdoel is gehaald\./, 15],
    ['het weekdoel "keer winnen van Super Turbo", de schuif opent op 15, buiten het merk', NIET_NIEUW + '; ' + gewonnenOp(14, 2) +
      '; setPref("weekGoal", { kind: "wins", n: 2, lvl: 3 })', null, /Nog 2 keer winnen van Super Turbo en je weekdoel is gehaald\./, 21],
    ['het weekdoel "potjes tegen Slaapkop Turbo", de schuif opent op 15, buiten het merk', NIET_NIEUW + '; ' + gewonnenOp(14, 2) +
      '; setPref("weekGoal", { kind: "potjes", n: 2, lvl: 1 })', null, /Nog 2 potjes tegen Slaapkop Turbo en je weekdoel is gehaald\./, 1]
  ];
  for (const [wat, opzet, bewaard, zin, stap] of MERKKAARTEN) {
    await regel('[7.8.12] ' + wat + ': de kaart noemt ' + STAPNAMEN[stap - 1] + ' en begint stap ' + stap, async function (check) {
      zetDatum('2026-11-12T16:00:00');
      const o = maakOpslag();
      if (bewaard) o.setItem(STAP_KEUZE, bewaard);
      const a = nieuwKind({ opslag: o });
      a.ev(opzet + '; saveP()');
      const b = herlaad(a);
      await wacht();
      thuisVenstersWeg(b);
      const kaart = tekstVan(b, 'verderKaart');
      check('testopzet: de kaart van ' + wat + ' (' + kaart + ')', !b.open() && zin.test(kaart));
      check('de knop noemt ' + STAPNAMEN[stap - 1], new RegExp('▶ Potje tegen ' + STAPNAMEN[stap - 1].replace('+', '\\+') + '$').test(kaart));
      b.tik('verderKaart');
      await wacht();
      check('een potje op stap ' + stap + ' (' + b.get('session && session.sterkte') + ')', opSpeelscherm(b) && b.get('!!session && session.sterkte === ' + stap) &&
        balkNaam(b) === STAPNAMEN[stap - 1]);
    });
  }

  /* ================= [7.3.x] wat een zet van het kind kostte, bewaard met het potje ================= */

  /* JSON met de sleutels op volgorde: gelijk als de inhoud gelijk is, wat de volgorde van de velden ook is */
  const vastJSON = function (o) {
    return JSON.stringify(o, function (k, v) {
      return v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce(function (x, s) { x[s] = v[s]; return x; }, {}) : v;
    });
  };
  const kopie = function (o) { return JSON.parse(JSON.stringify(o)); };
  const zetIn = function (S, k) { return legalMoves(S).find(function (x) { return moveKey(x) === k; }); };
  /* wat het potje van zet k na deze zetten bewaart: wat moveCost in de stelling ervoor geeft, zonder cost, open en nodes */
  const verwachteKost = function (zetten, k) {
    const S = naSpelen(zetten), r = moveCost(S, zetIn(S, k));
    return { z: r.z, b: r.b, s: r.s, e: r.e, lz: r.lz, lb: r.lb, einde: { z: r.einde.z, b: r.einde.b }, d: r.d,
      punten: { verlies: r.punten.verlies, winst: r.punten.winst, verschil: r.punten.verschil } };
  };
  /* Turbo zet per halve zet wat de test zegt. Bij elke keuze onthoudt de spion de halve zet, hoeveel posities de engine
     tot dan toe bekeek, en wat er op dat moment in spion.opslag stond. */
  const vasteTurbo = function (perZet) {
    const echt = turboZet, spion = { keuzes: [], opslag: null, terug: function () { turboZet = echt; } };
    turboZet = function (S, stap, rng, budget, keuze) {
      const k = perZet[S.hist.length];
      spion.keuzes.push({ ply: S.hist.length, knopen: nodesSearched(), bewaard: spion.opslag ? spion.opslag.getItem(POTJE) : null });
      if (keuze) keuze.hoe = 'zoek';
      return (k && zetIn(S, k)) || null;
    };
    return spion;
  };
  const keuzeBij = function (spion, ply, i) { return spion.keuzes.filter(function (x) { return x.ply === ply; })[i || 0] || null; };
  /* het bewaarde potje op dit niveau op het moment van een keuze van Turbo */
  const bewaardBijKeuze = function (k, niveau) {
    const d = k && k.bewaard ? JSON.parse(k.bewaard) : null;
    return d && d.games ? d.games[niveau] || null : null;
  };
  /* elke meting: bij welke halve zet, welke zet, en hoeveel posities */
  const bespiedMeting = function () {
    const echt = moveCost, spion = { metingen: [], terug: function () { moveCost = echt; } };
    moveCost = function (S, m, n) {
      const r = echt(S, m, n);
      spion.metingen.push({ ply: S.hist.length, zet: moveKey(m), knopen: r ? r.nodes : 0 });
      return r;
    };
    spion.keer = function (ply) { return spion.metingen.filter(function (x) { return x.ply === ply; }).length; };
    return spion;
  };
  /* de kosten zoals het lopende potje ze bewaart */
  const kostenInPotje = function (a) { return JSON.parse(a.get('JSON.stringify(session && session.kind === "game" && potjeInhoud().kosten || null)')); };
  const metVraag = function (opslag) {
    const a = maakApparaat('Mees', { opslag: opslag });
    a.ev('setPref("guard", false); setPref("predict", true)');
    return a;
  };
  /* drie goede posten. Bij de middelste (1.e4 e5 2.a3) is de beste zet een andere (Pc3) en verschillen de twee lijnen, zodat
     schade aan de ene zich niet achter de andere verstopt. */
  const KOSTEN_ZETTEN = ['e2e4', 'e7e5', 'a2a3', 'b8c6', 'f1c4', 'g8f6'];
  const KOSTEN_GOED = { 0: verwachteKost([], 'e2e4'), 2: verwachteKost(KOSTEN_ZETTEN.slice(0, 2), 'a2a3'), 4: verwachteKost(KOSTEN_ZETTEN.slice(0, 4), 'f1c4') };
  /* dezelfde inhoud, gemeten op de zet van Turbo erna */
  const KOST_VAN_TURBO = verwachteKost(KOSTEN_ZETTEN.slice(0, 3), 'b8c6');
  /* telt hoe vaak de app een bewaarde post nakijkt */
  const telNakijken = function (a) {
    a.ev('kostLeesbaar = (function (echt) { var f = function (T, x, m) { f.keer++; return echt(T, x, m); }; f.keer = 0; return f; })(kostLeesbaar)');
    return function () { return a.get('kostLeesbaar.keer'); };
  };

  await regel('[7.3.1] de beurt van Turbo begint met de kosten van de zet van het kind en bewaart ze: als Turbo kiest, staan ze al bewaard', async function (check) {
    const zetten = ['e2e4', 'e7e5', 'g1f3', 'b8c6'], verwacht = verwachteKost(zetten, 'f1c4'), turbo = vasteTurbo({ 5: 'g8f6' });
    try {
      const a = await opentPotje(opslagMetRecord(2, zetten));
      turbo.opslag = a.opslag;
      check('testopzet: het potje loopt', a.get('!!session && session.S.hist.length === 4'));
      await zetEnWacht(a, 'f1c4');
      const toen = bewaardBijKeuze(keuzeBij(turbo, 5), 2);
      check('toen Turbo koos, stond de zet van het kind bewaard (' + JSON.stringify(toen && toen.moves) + ')', !!toen && toen.moves.length === 5);
      check('met zijn kosten (' + JSON.stringify(toen && toen.kosten) + ')', !!toen && !!toen.kosten && vastJSON(toen.kosten['4']) === vastJSON(verwacht));
      const r = turboPotje(a, 2);
      check('na de zet van Turbo staan ze er nog', !!r && r.moves.length === 6 && !!r.kosten && vastJSON(r.kosten['4']) === vastJSON(verwacht));
    } finally { turbo.terug(); }
  });
  await regel('[7.3.1] ook als Turbo de voorspelvraag stelt: tijdens de vraag staan de kosten bewaard, en na een herlading tijdens de vraag horen ze bij het potje', async function (check) {
    const verwacht = verwachteKost(VOOR_VRAAG, 'f3e5'), turbo = vasteTurbo({ 9: 'd6e5' });
    try {
      const a = metVraag(opslagMetRecord(2, VOOR_VRAAG));
      a.tik('verderKaart');
      await wacht();
      await zetEnWacht(a, 'f3e5');
      check('testopzet: Turbo vraagt en wacht', a.get('BD.mode') === 'predict' && a.get('session.S.hist.length') === 9);
      const r = turboPotje(a, 2);
      check('tijdens de vraag staan de kosten bewaard (' + JSON.stringify(r && r.kosten) + ')', !!r && r.moves.length === 9 && !!r.kosten &&
        vastJSON(r.kosten['8']) === vastJSON(verwacht));
      const b = herlaad(a);
      await wacht();
      b.tik('verderKaart');
      await wacht();
      check('testopzet: na de herlading vraagt Turbo weer', b.get('BD.mode') === 'predict' && b.get('session.S.hist.length') === 9);
      check('de kosten horen bij het hervatte potje', vastJSON((kostenInPotje(b) || {})['8']) === vastJSON(verwacht));
      tikVeld(b, b.get('sqFromAlg("d6")'));
      await wacht();
      const r2 = turboPotje(b, 2);
      check('na de zet van Turbo staan ze er nog', !!r2 && r2.moves.length === 10 && !!r2.kosten && vastJSON(r2.kosten['8']) === vastJSON(verwacht));
    } finally { turbo.terug(); }
  });
  /* de zet staat bewaard, en de beurt van Turbo (een halve seconde later) heeft hem nog niet gemeten */
  await regel('[7.3.1] een nieuw potje, herladen na de eerste zet en voordat de beurt van Turbo hem mat: na het openen wordt hij één keer gemeten, en hij staat bewaard voordat Turbo kiest', async function (check) {
    const verwacht = verwachteKost([], 'e2e4'), turbo = vasteTurbo({ 1: 'e7e5' }), meting = bespiedMeting();
    try {
      const a = nieuwKind();
      turbo.opslag = a.opslag;
      await startPotje(a, 2);
      zet(a, 'e2e4');
      const b = herlaad(a), r0 = turboPotje(b, 2);
      check('testopzet: de zet staat bewaard met maat 1 en zonder kosten, en er is niets gemeten (' + JSON.stringify(r0) + ')', !!r0 &&
        JSON.stringify(r0.moves) === '["e2e4"]' && r0.maat === 1 && JSON.stringify(r0.kosten) === '{}' && meting.metingen.length === 0 && turbo.keuzes.length === 0);
      await wacht();
      b.tik('verderKaart');
      await wacht();
      check('testopzet: Turbo zette', b.get('!!session && session.S.hist.length === 2'));
      check('één keer gemeten (' + JSON.stringify(meting.metingen) + ')', meting.metingen.length === 1 && meting.keer(0) === 1);
      const toen = bewaardBijKeuze(keuzeBij(turbo, 1), 2);
      check('en bewaard toen Turbo koos (' + JSON.stringify(toen && toen.kosten) + ')', !!toen && !!toen.kosten && vastJSON(toen.kosten['0']) === vastJSON(verwacht));
    } finally { turbo.terug(); meting.terug(); }
  });

  await regel('[7.3.2] een zet wordt één keer gemeten: de beurt van Turbo bekijkt precies de posities van de meting meer dan dezelfde beurt na een herlading, en daarna meet niets die zet nog eens', async function (check) {
    /* alle posities van een meting: de zoektocht, en de slagen aan het eind van de lijnen die hij uitspeelt */
    const S = naSpelen(VOOR_VRAAG), m0 = nodesSearched(), zoek = moveCost(S, zetIn(S, 'f3e5')).nodes, n = nodesSearched() - m0;
    const turbo = vasteTurbo({ 9: 'd6e5', 11: 'b8c6' }), meting = bespiedMeting();
    try {
      const a = metVraag(opslagMetRecord(2, VOOR_VRAAG));
      a.tik('verderKaart');
      await wacht();
      zet(a, 'f3e5');
      const n0 = nodesSearched();
      await wacht();
      check('testopzet: Turbo vraagt', a.get('BD.mode') === 'predict');
      const b = herlaad(a);
      await wacht();
      b.tik('verderKaart');
      const n1 = nodesSearched();
      await wacht();
      const k1 = keuzeBij(turbo, 9, 0), k2 = keuzeBij(turbo, 9, 1);
      check('testopzet: Turbo koos voor en na de herlading bij zet 9', !!k1 && !!k2 && b.get('BD.mode') === 'predict');
      const voor = k1 ? k1.knopen - n0 : -1, na = k2 ? k2.knopen - n1 : -1;
      check('voor de herlading ' + voor + ' posities tot Turbo koos, erna ' + na + ': het verschil is de meting (' + n + ')', n > 0 && na >= 0 && voor - na === n);
      tikVeld(b, b.get('sqFromAlg("d6")'));
      await wacht();
      await zetEnWacht(b, 'b1c3');
      check('testopzet: het potje liep door tot zet 12', b.get('session.S.hist.length') === 12);
      check('moveCost voor zet 8 precies één keer, met die zoektocht (' + JSON.stringify(meting.metingen) + ')', meting.keer(8) === 1 &&
        meting.metingen.filter(function (x) { return x.ply === 8; })[0].knopen === zoek);
      check('en de volgende zet van het kind ook één keer', meting.keer(10) === 1 && meting.metingen.length === 2);
    } finally { turbo.terug(); meting.terug(); }
  });

  await regel('[7.3.3] Zet terug haalt de kosten van de teruggenomen zet weg, en dezelfde zet opnieuw wordt opnieuw gemeten', async function (check) {
    const zetten = ['e2e4', 'e7e5'], verwacht = verwachteKost(zetten, 'g1f3');
    const turbo = vasteTurbo({ 3: 'b8c6' }), meting = bespiedMeting();
    try {
      const a = await opentPotje(opslagMetRecord(2, zetten));
      await zetEnWacht(a, 'g1f3');
      const r1 = turboPotje(a, 2);
      check('testopzet: Turbo zette, en de kosten staan bewaard', !!r1 && r1.moves.length === 4 && !!r1.kosten && vastJSON(r1.kosten['2']) === vastJSON(verwacht));
      tikTekst(a, 'Zet terug');
      await wacht();
      const r2 = turboPotje(a, 2);
      check('testopzet: beide zetten zijn terug', !!r2 && r2.moves.length === 2);
      check('bewaard zonder de kosten van de teruggenomen zet (' + JSON.stringify(r2 && r2.kosten) + ')', !!r2 && JSON.stringify(r2.kosten) === '{}');
      check('en in het potje ook niet', JSON.stringify(kostenInPotje(a)) === '{}');
      await zetEnWacht(a, 'g1f3');
      const r3 = turboPotje(a, 2);
      check('dezelfde zet opnieuw: opnieuw gemeten (' + JSON.stringify(meting.metingen) + ')', meting.keer(2) === 2);
      check('en weer bewaard', !!r3 && r3.moves.length === 4 && !!r3.kosten && vastJSON(r3.kosten['2']) === vastJSON(verwacht));
    } finally { turbo.terug(); meting.terug(); }
  });
  await regel('[7.3.3] Zet terug laat de kosten van de zetten ervoor staan, onveranderd', async function (check) {
    const k = { 0: KOSTEN_GOED[0], 2: KOSTEN_GOED[2] }, turbo = vasteTurbo({ 5: 'g8f6' });
    try {
      const a = await opentPotje(opslagMetRecord(2, KOSTEN_ZETTEN.slice(0, 4), { maat: 1, kosten: kopie(k) }));
      await zetEnWacht(a, 'f1c4');
      const r1 = turboPotje(a, 2);
      check('testopzet: Turbo zette, en de nieuwe zet heeft kosten', !!r1 && r1.moves.length === 6 && !!r1.kosten && JSON.stringify(Object.keys(r1.kosten)) === '["0","2","4"]');
      tikTekst(a, 'Zet terug');
      await wacht();
      const r2 = turboPotje(a, 2);
      check('testopzet: beide zetten zijn terug', !!r2 && r2.moves.length === 4);
      check('bewaard: precies 0 en 2, onveranderd (' + JSON.stringify(r2 && r2.kosten) + ')', !!r2 && JSON.stringify(r2.kosten) === JSON.stringify(k));
      check('en zo in het potje', JSON.stringify(kostenInPotje(a)) === JSON.stringify(k));
    } finally { turbo.terug(); }
  });
  /* zoals een andere weg terug die de post vergeet: de post van de teruggenomen zet staat er weer, en het kind speelt iets anders */
  await regel('[7.3.3] een post voor een andere zet op die halve zet telt niet als gemeten: de zet die daar staat, wordt gemeten', async function (check) {
    const zetten = ['e2e4', 'e7e5'], oud = verwachteKost(zetten, 'g1f3'), verwacht = verwachteKost(zetten, 'd2d4');
    const turbo = vasteTurbo({ 3: 'b8c6' }), meting = bespiedMeting();
    try {
      const a = await opentPotje(opslagMetRecord(2, zetten));
      await zetEnWacht(a, 'g1f3');
      tikTekst(a, 'Zet terug');
      await wacht();
      check('testopzet: de zetten zijn terug', a.get('session.S.hist.length') === 2 && meting.keer(2) === 1);
      a.ev('session.kosten[2] = ' + JSON.stringify(oud));
      await zetEnWacht(a, 'd2d4');
      const r = turboPotje(a, 2);
      check('testopzet: Turbo zette', !!r && r.moves.length === 4 && r.moves[2] === 'd2d4');
      check('de zet die er staat, is gemeten (' + JSON.stringify(meting.metingen) + ')', meting.keer(2) === 2 && meting.metingen[1].zet === 'd2d4');
      check('en bewaard met zijn eigen kosten (' + JSON.stringify(r && r.kosten) + ')', !!r && !!r.kosten && vastJSON(r.kosten['2']) === vastJSON(verwacht));
    } finally { turbo.terug(); meting.terug(); }
  });

  /* 1.Pf3 Pf6 2.Pg1 Pg8 3.Pf3 Pf6 4.Pg1 Pg8: na 5.Pf3 staat dezelfde stelling er voor de derde keer */
  const HERHAAL_8 = ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8'];
  for (const [wat, zetten, laatste, reden] of [['pat', PAT_NA_19, 'c8e6', 'pat'], ['remise door de derde keer dezelfde stelling', HERHAAL_8, 'g1f3', 'herhaling']]) {
    await regel('[7.3.4] een potje dat eindigt op een zet van het kind die niet mat zet (' + wat + '): die zet krijgt zijn kosten, voor de eindkaart', async function (check) {
      const verwacht = verwachteKost(zetten, laatste), meting = bespiedMeting(), n = String(zetten.length);
      try {
        const a = await opentPotje(opslagMetRecord(2, zetten));
        check('testopzet: het potje loopt', a.get('!!session && session.S.hist.length === ' + zetten.length));
        zet(a, laatste);
        check('testopzet: het potje is uit (' + a.get('gameEnd(session.S).reason') + '), de eindkaart nog niet in beeld',
          a.get('!!(session && session.over)') && a.get('gameEnd(session.S).reason') === reden && !zichtbaar(a, 'eindkaart'));
        const k = kostenInPotje(a) || {};
        check('de zet heeft zijn kosten (' + JSON.stringify(k[n]) + ')', vastJSON(k[n]) === vastJSON(verwacht));
        await wacht();
        check('testopzet: de eindkaart', zichtbaar(a, 'eindkaart'));
        check('één keer gemeten', meting.keer(zetten.length) === 1);
      } finally { meting.terug(); }
    });
  }
  await regel('[7.3.4] opgeven vlak na een zet, voordat Turbo aan zijn beurt begon: die zet krijgt zijn kosten, voor de eindkaart', async function (check) {
    const verwacht = verwachteKost(TWINTIG, 'a3a4'), meting = bespiedMeting(), turbo = vasteTurbo({ 21: 'a6a5' });
    try {
      const a = await opentPotje(opslagMetRecord(2, TWINTIG));
      zet(a, 'a3a4');
      if (!kanTikken(a, 'Opgeven')) a.tik('meerBtn');
      tikTekst(a, 'Opgeven');
      tikTekst(a, 'Ja');
      check('testopzet: opgegeven met de zet op het bord, voordat Turbo koos', a.get('!!(session && session.over) && session.S.hist.length === 21') &&
        turbo.keuzes.length === 0);
      check('de zet heeft zijn kosten (' + JSON.stringify((kostenInPotje(a) || {})['20']) + ')', vastJSON((kostenInPotje(a) || {})['20']) === vastJSON(verwacht));
      check('de eindkaart staat er nog niet', !zichtbaar(a, 'eindkaart'));
      await wacht();
      check('testopzet: de eindkaart, en Turbo zette niet meer', zichtbaar(a, 'eindkaart') && turbo.keuzes.length === 0);
      check('één keer gemeten', meting.keer(20) === 1 && meting.metingen.length === 1);
    } finally { meting.terug(); turbo.terug(); }
  });
  await regel('[7.3.4] een zet die mat zet, krijgt geen kosten', async function (check) {
    const meting = bespiedMeting();
    try {
      const a = await opentPotje(opslagMetRecord(2, MAT_DOOR_KIND));
      await zetEnWacht(a, 'd1h5');
      check('testopzet: mat', a.get('!!(session && session.over) && gameEnd(session.S).reason === "mat"'));
      check('geen kosten (' + JSON.stringify(kostenInPotje(a)) + ')', JSON.stringify(kostenInPotje(a)) === '{}');
      check('en niet gemeten', meting.metingen.length === 0);
    } finally { meting.terug(); }
  });
  await regel('[7.3.4] opgeven op de eigen beurt, na de zet van Turbo: geen meting meer, en geen kosten onder een zet van Turbo', async function (check) {
    const turbo = vasteTurbo({ 21: 'a6a5' }), meting = bespiedMeting();
    try {
      const a = await opentPotje(opslagMetRecord(2, TWINTIG));
      await zetEnWacht(a, 'a3a4');
      check('testopzet: Turbo zette', a.get('session.S.hist.length') === 22);
      await geefOp(a);
      check('testopzet: opgegeven', a.get('!!(session && session.over)'));
      check('alleen de zet van het kind gemeten (' + JSON.stringify(meting.metingen) + ')', meting.metingen.length === 1 && meting.keer(20) === 1);
      check('alleen zijn kosten (' + JSON.stringify(Object.keys(kostenInPotje(a) || {})) + ')', JSON.stringify(Object.keys(kostenInPotje(a) || {})) === '["20"]');
    } finally { turbo.terug(); meting.terug(); }
  });

  const VELDEN = ['z', 'b', 's', 'e', 'lz', 'lb', 'einde', 'd', 'punten'];
  await regel('[7.3.5] een bewaarde post heeft precies de velden van de meting, zonder cost, open en nodes, en gaat heen en terug: na herladen gelijk, na de volgende zet onveranderd', async function (check) {
    const verwacht = verwachteKost(VOOR_VRAAG, 'f3e5'), turbo = vasteTurbo({ 9: 'd6e5', 11: 'b8c6' });
    try {
      const a = await opentPotje(opslagMetRecord(2, VOOR_VRAAG));
      await zetEnWacht(a, 'f3e5');
      const r = turboPotje(a, 2), p = r && r.kosten ? r.kosten['8'] : null;
      check('testopzet: Turbo zette', !!r && r.moves.length === 10);
      check('maat 1', !!r && r.maat === 1);
      check('de velden (' + JSON.stringify(p && Object.keys(p)) + ')', !!p && JSON.stringify(Object.keys(p).sort()) === JSON.stringify(VELDEN.slice().sort()) &&
        JSON.stringify(Object.keys(p.einde).sort()) === '["b","z"]' && JSON.stringify(Object.keys(p.punten).sort()) === '["verlies","verschil","winst"]');
      check('wat de meting gaf (' + JSON.stringify(p) + ')', vastJSON(p) === vastJSON(verwacht));
      const ruw = JSON.stringify(r && r.kosten);
      const b = herlaad(a);
      await wacht();
      b.tik('verderKaart');
      await wacht();
      check('na herladen letter voor letter in het potje', JSON.stringify(kostenInPotje(b)) === ruw);
      await zetEnWacht(b, 'b1c3');
      const r2 = turboPotje(b, 2);
      check('na de volgende zet onveranderd bewaard', !!r2 && r2.moves.length === 12 && !!r2.kosten && JSON.stringify(r2.kosten['8']) === JSON.stringify(r.kosten['8']));
    } finally { turbo.terug(); }
  });
  await regel('[7.3.5] ook een post met een lijn die in mat eindigt, zonder punten voor die lijn, gaat heen en terug', async function (check) {
    /* 1.f3 e5 2.g4: na 2.g4 kan Turbo mat zetten met Dh4 */
    const zetten = ['f2f3', 'e7e5', 'g2g4', 'a7a6'], kosten = { 0: verwachteKost([], 'f2f3'), 2: verwachteKost(zetten.slice(0, 2), 'g2g4') };
    const turbo = vasteTurbo({ 5: 'b8c6' });
    try {
      check('testopzet: na 2.g4 eindigt de lijn in mat, zonder verlies en verschil', kosten[2].einde.z === 'mat' && kosten[2].punten.verlies === null &&
        kosten[2].punten.verschil === null && typeof kosten[2].punten.winst === 'number');
      const o = opslagMetRecord(2, zetten, { maat: 1, kosten: kosten }), ruw = JSON.stringify(kosten);
      const a = await opentPotje(o);
      check('testopzet: het potje loopt', a.get('!!session && session.S.hist.length === 4'));
      check('in het potje letter voor letter', JSON.stringify(kostenInPotje(a)) === ruw);
      await zetEnWacht(a, 'b1c3');
      const r = turboPotje(a, 2);
      check('na de volgende zet onveranderd bewaard (' + JSON.stringify(r && r.kosten) + ')', !!r && r.moves.length === 6 && !!r.kosten &&
        JSON.stringify(r.kosten['0']) === JSON.stringify(kosten[0]) && JSON.stringify(r.kosten['2']) === JSON.stringify(kosten[2]) &&
        JSON.stringify(Object.keys(r.kosten)) === '["0","2","4"]');
    } finally { turbo.terug(); }
  });
  /* 1.Pf3 Pf6 2.Pg1 Pg8 3.Pf3 Pf6: na 3.Pf3 en Pf6 Pg1 Pg8 Pf3 staat dezelfde stelling er voor de derde keer */
  await regel('[7.3.5] ook een post met lijnen die in remise eindigen gaat heen en terug', async function (check) {
    const zetten = ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6'], lijn = ['g8f6', 'f3g1', 'f6g8', 'g1f3'];
    const kosten = { 4: { z: 'g1f3', b: 'g1f3', s: 0, e: 0, lz: lijn, lb: lijn, einde: { z: 'herhaling', b: 'herhaling' }, d: 5,
      punten: { verlies: 0, winst: 0, verschil: 0 } } };
    const S = naSpelen(zetten.slice(0, 4).concat(['g1f3'], lijn));
    check('testopzet: de lijn eindigt in herhaling (' + gameEnd(S).reason + ')', gameEnd(S).reason === 'herhaling');
    const a = await opentPotje(opslagMetRecord(2, zetten, { maat: 1, kosten: kosten }));
    check('testopzet: het potje loopt', a.get('!!session && session.S.hist.length === 6'));
    check('in het potje letter voor letter (' + JSON.stringify(kostenInPotje(a)) + ')', JSON.stringify(kostenInPotje(a)) === JSON.stringify(kosten));
  });

  /* wat een app van vandaag bewaarde, zonder kosten: het blijft letter voor letter staan tot de volgende zet, de oude zetten
     blijven zonder, en de nieuwe zet krijgt de zijne */
  for (const niveau of [1, 2, 3]) {
    for (const vorm of ['de vorm van nu', 'de vorige vorm']) {
      const stap = { 1: 1, 2: 11, 3: 21 }[niveau];
      await regel('[7.3.6] compat: een bewaard potje van vandaag op niveau ' + niveau + ', in ' + vorm + ', blijft precies staan tot de volgende zet, ' +
        'en daarna heeft alleen die zet kosten', async function (check) {
        const zetten = ['e2e4', 'e7e5', 'g1f3', 'b8c6'], verwacht = verwachteKost(zetten, 'f1c4'), turbo = vasteTurbo({ 5: 'g8f6' });
        try {
          const o = vorm === 'de vorm van nu' ? opslagMetRecord(niveau, zetten, { stap: stap, hoe: ['zoek', 'boek'], tips: 2, drawAsked: 4, patXP: 1, geteld: { xp: 100 } }) :
            opslagMetPotje(niveau, zetten, { tips: 2, drawAsked: 4 });
          const ruw = o.getItem(POTJE), a = await opentPotje(o);
          check('testopzet: het potje loopt', a.get('!!session && session.S.hist.length === 4'));
          check('na het openen onveranderd', a.opslag.getItem(POTJE) === ruw);
          a.tik('backBtn');
          await wacht();
          thuisVenstersWeg(a);
          check('na Pauze onveranderd', a.opslag.getItem(POTJE) === ruw);
          const b = herlaad(a);
          await wacht();
          b.tik('verderKaart');
          await wacht();
          check('na herladen en weer openen onveranderd', b.opslag.getItem(POTJE) === ruw);
          await zetEnWacht(b, 'f1c4');
          const r = turboPotje(b, niveau);
          check('testopzet: Turbo zette', !!r && r.moves.length === 6);
          check('maat 1 en alleen de kosten van de nieuwe zet (' + JSON.stringify(r && r.kosten) + ')', !!r && r.maat === 1 && !!r.kosten &&
            JSON.stringify(Object.keys(r.kosten)) === '["4"]' && vastJSON(r.kosten['4']) === vastJSON(verwacht));
          check('en de velden van vandaag', !!r && r.stap === stap && r.level === niveau && r.tips === 2 && r.drawAsked === 4 && r.started === 1794700000000 &&
            JSON.stringify(r.hoe) === (vorm === 'de vorm van nu' ? '["zoek","boek","zoek"]' : '[null,null,"zoek"]') &&
            (vorm === 'de vorige vorm' || (r.patXP === 1 && JSON.stringify(r.geteld) === JSON.stringify({ xp: 100 }))));
        } finally { turbo.terug(); }
      });
    }
  }
  await regel('[7.3.6] compat: een bewaard potje van vandaag waarin Turbo aan zet is: de oude zet van het kind wordt niet gemeten, het potje blijft gelijk tot de zet van Turbo, en de volgende zet van het kind krijgt kosten', async function (check) {
    const zetten = ['e2e4', 'e7e5', 'g1f3'], verwacht = verwachteKost(zetten.concat(['b8c6']), 'f1c4');
    const turbo = vasteTurbo({ 3: 'b8c6', 5: 'g8f6' }), meting = bespiedMeting();
    try {
      const o = opslagMetRecord(2, zetten, { stap: 11, hoe: ['zoek'] }), ruw = o.getItem(POTJE);
      turbo.opslag = o;
      const a = await opentPotje(o);
      check('testopzet: Turbo zette', a.get('!!session && session.S.hist.length === 4'));
      check('toen Turbo koos, stond het potje er nog precies zo', !!keuzeBij(turbo, 3) && keuzeBij(turbo, 3).bewaard === ruw);
      const r1 = turboPotje(a, 2);
      check('na de zet van Turbo zonder kosten', !!r1 && r1.moves.length === 4 && !('maat' in r1) && !('kosten' in r1));
      await zetEnWacht(a, 'f1c4');
      const r2 = turboPotje(a, 2);
      check('de nieuwe zet van het kind heeft kosten, de oude niet (' + JSON.stringify(r2 && r2.kosten) + ')', !!r2 && r2.moves.length === 6 && r2.maat === 1 &&
        !!r2.kosten && JSON.stringify(Object.keys(r2.kosten)) === '["4"]' && vastJSON(r2.kosten['4']) === vastJSON(verwacht));
      check('alleen die zet gemeten', meting.metingen.length === 1 && meting.keer(4) === 1);
    } finally { turbo.terug(); meting.terug(); }
  });
  await regel('[7.3.6] compat: een herlading na de eerste nieuwe zet in een potje van vandaag, voordat de beurt van Turbo hem mat: na het openen wordt hij één keer gemeten, en hij staat bewaard voordat Turbo kiest', async function (check) {
    const zetten = ['e2e4', 'e7e5', 'g1f3', 'b8c6'], verwacht = verwachteKost(zetten, 'f1c4');
    const turbo = vasteTurbo({ 5: 'g8f6' }), meting = bespiedMeting();
    try {
      const o = opslagMetRecord(2, zetten, { stap: 11, hoe: ['zoek', 'boek'] });
      turbo.opslag = o;
      const a = await opentPotje(o);
      zet(a, 'f1c4');
      const b = herlaad(a), r0 = turboPotje(b, 2);
      check('testopzet: de zet staat bewaard met maat 1 en zonder kosten, en er is niets gemeten (' + JSON.stringify(r0) + ')', !!r0 && r0.moves.length === 5 &&
        r0.maat === 1 && JSON.stringify(r0.kosten) === '{}' && meting.metingen.length === 0 && turbo.keuzes.length === 0);
      await wacht();
      b.tik('verderKaart');
      await wacht();
      check('testopzet: Turbo zette', b.get('!!session && session.S.hist.length === 6'));
      check('één keer gemeten (' + JSON.stringify(meting.metingen) + ')', meting.metingen.length === 1 && meting.keer(4) === 1);
      const toen = bewaardBijKeuze(keuzeBij(turbo, 5), 2);
      check('en bewaard toen Turbo koos (' + JSON.stringify(toen && toen.kosten) + ')', !!toen && !!toen.kosten && JSON.stringify(Object.keys(toen.kosten)) === '["4"]' &&
        vastJSON(toen.kosten['4']) === vastJSON(verwacht));
    } finally { turbo.terug(); meting.terug(); }
  });

  /* wat er met de middelste post misgaat, laat de andere twee staan */
  const KAPOTTE_POSTEN = [
    ['tekst', function (k) { k[2] = 'a2a3'; }],
    ['null', function (k) { k[2] = null; }],
    ['een getal', function (k) { k[2] = 5; }],
    ['een lijst', function (k) { k[2] = [k[2].z, k[2].b]; }],
    ['zonder z', function (k) { delete k[2].z; }],
    ['z is een andere zet die daar kan', function (k) { k[2].z = 'd2d4'; }],
    ['z is de zet van een andere plek', function (k) { k[2].z = 'e2e4'; }],
    ['zonder b', function (k) { delete k[2].b; }],
    ['b is geen zet', function (k) { k[2].b = 'xx'; }],
    ['b kan daar niet', function (k) { k[2].b = 'a1a3'; }],
    ['b is een zet van Turbo', function (k) { k[2].b = 'b8c6'; }],
    ['lz is geen lijst', function (k) { k[2].lz = k[2].lz[0]; }],
    ['lz zonder', function (k) { delete k[2].lz; }],
    ['lz met een zet die niet kan', function (k) { k[2].lz = k[2].lz.slice(0, 1).concat(['e1e8']); }],
    ['lz begint voor de zet van het kind', function (k) { k[2].lz = [k[2].z].concat(k[2].lz); }],
    ['lz met een getal', function (k) { k[2].lz = [1]; }],
    ['lb is geen lijst', function (k) { k[2].lb = null; }],
    ['lb begint met een zet van het kind', function (k) { k[2].lb = [k[2].z].concat(k[2].lb); }],
    ['lb met een zet die niet kan aan het eind', function (k) { k[2].lb = k[2].lb.concat(['e1e8']); }],
    ['lb is tekst met de eerste zet van de lijn', function (k) { k[2].lb = k[2].lb[0]; }],
    ['lz kan niet, en einde.z ontbreekt', function (k) { delete k[2].einde.z; k[2].lz = k[2].lz.concat(['e1e8']); }],
    ['lb kan niet, en einde.b ontbreekt', function (k) { delete k[2].einde.b; k[2].lb = k[2].lb.concat(['e1e8']); }],
    ['s is tekst', function (k) { k[2].s = String(k[2].s); }],
    ['s is geen geheel getal', function (k) { k[2].s += 0.5; }],
    ['s boven mat', function (k) { k[2].s = MATE + 1; }],
    ['zonder s', function (k) { delete k[2].s; }],
    ['e is null', function (k) { k[2].e = null; }],
    ['e is een lijst', function (k) { k[2].e = [k[2].e]; }],
    ['e onder mat', function (k) { k[2].e = -MATE - 1; }],
    ['d is 0', function (k) { k[2].d = 0; }],
    ['d is 31', function (k) { k[2].d = 31; }],
    ['d is geen geheel getal', function (k) { k[2].d = 2.5; }],
    ['zonder d', function (k) { delete k[2].d; }],
    ['einde is geen object', function (k) { k[2].einde = 'mat'; }],
    ['zonder einde', function (k) { delete k[2].einde; }],
    ['einde.z is een onbekende reden', function (k) { k[2].einde.z = 'gewonnen'; }],
    ['einde.z zegt mat, maar de lijn zet niet mat', function (k) { k[2].einde.z = 'mat'; }],
    ['einde.b zegt pat, maar de lijn eindigt niet', function (k) { k[2].einde.b = 'pat'; }],
    ['einde zonder b', function (k) { delete k[2].einde.b; }],
    ['punten is geen object', function (k) { k[2].punten = 3; }],
    ['zonder punten', function (k) { delete k[2].punten; }],
    ['verlies negatief', function (k) { k[2].punten.verlies = -1; }],
    ['verlies is tekst', function (k) { k[2].punten.verlies = '0'; }],
    ['winst is geen geheel getal', function (k) { k[2].punten.winst = 1.5; }],
    ['verschil null, terwijl geen lijn in mat eindigt', function (k) { k[2].punten.verschil = null; }],
    ['zonder winst', function (k) { delete k[2].punten.winst; }],
    ['onder een sleutel die geen getal is', function (k) { k.twee = k[2]; delete k[2]; }],
    ['onder de sleutel 02', function (k) { k['02'] = k[2]; delete k[2]; }],
    ['onder een sleutel na de laatste zet', function (k) { k[40] = k[2]; delete k[2]; }],
    ['onder een negatieve sleutel', function (k) { k[-2] = k[2]; delete k[2]; }],
    ['onder de zet van Turbo, met de inhoud van die zet', function (k) { k[3] = KOST_VAN_TURBO; delete k[2]; }]
  ];
  for (const [wat, schade] of KAPOTTE_POSTEN) {
    await regel('[7.3.7] een bewaarde post die niet te lezen is (' + wat + ') valt weg; het potje en de andere posten blijven', async function (check) {
      const g = KOSTEN_GOED[2];
      check('testopzet: de middelste post heeft een andere beste zet, twee verschillende lijnen, geen einde en punten', g.b !== g.z &&
        g.lz.length >= 2 && g.lb.length >= 2 && JSON.stringify(g.lz) !== JSON.stringify(g.lb) && g.einde.z === null && g.einde.b === null &&
        g.punten.verlies !== null && g.punten.winst !== null);
      const kosten = kopie(KOSTEN_GOED);
      schade(kosten);
      const turbo = vasteTurbo({ 7: 'f8c5' });
      try {
        const a = await opentPotje(opslagMetRecord(2, KOSTEN_ZETTEN, { maat: 1, kosten: kosten }));
        check('het potje loopt', a.get('!!session && session.kind === "game" && session.S.hist.length === 6'));
        const nu = kostenInPotje(a) || {};
        check('in het potje alleen de andere twee, onveranderd (' + JSON.stringify(Object.keys(nu)) + ')', JSON.stringify(Object.keys(nu)) === '["0","4"]' &&
          JSON.stringify(nu[0]) === JSON.stringify(KOSTEN_GOED[0]) && JSON.stringify(nu[4]) === JSON.stringify(KOSTEN_GOED[4]));
        await zetEnWacht(a, 'd2d3');
        const r = turboPotje(a, 2);
        check('na de volgende zet bewaard zonder de kapotte post, met de nieuwe (' + JSON.stringify(r && Object.keys(r.kosten || {})) + ')',
          !!r && r.moves.length === 8 && !!r.kosten && JSON.stringify(Object.keys(r.kosten)) === '["0","4","6"]' &&
          JSON.stringify(r.kosten[0]) === JSON.stringify(KOSTEN_GOED[0]) && JSON.stringify(r.kosten[4]) === JSON.stringify(KOSTEN_GOED[4]));
      } finally { turbo.terug(); }
    });
  }
  await regel('[7.3.7] een veld dat niet bij een post hoort, valt weg; de post blijft', async function (check) {
    const kosten = kopie(KOSTEN_GOED), turbo = vasteTurbo({ 7: 'f8c5' });
    kosten[2].extra = 'ja';
    kosten[2].punten.extra = 1;
    kosten[2].einde.extra = 1;
    try {
      const a = await opentPotje(opslagMetRecord(2, KOSTEN_ZETTEN, { maat: 1, kosten: kosten }));
      const nu = kostenInPotje(a) || {};
      check('in het potje alle drie, de middelste zonder de extra velden', JSON.stringify(nu) === JSON.stringify(KOSTEN_GOED));
      await zetEnWacht(a, 'd2d3');
      const r = turboPotje(a, 2);
      check('zo ook bewaard na de volgende zet', !!r && !!r.kosten && JSON.stringify(r.kosten[2]) === JSON.stringify(KOSTEN_GOED[2]) &&
        JSON.stringify(Object.keys(r.kosten)) === '["0","2","4","6"]');
    } finally { turbo.terug(); }
  });
  /* de meting maakt hoogstens dertig ronden, en een ronde van één halve zet maakt hij altijd af */
  for (const d of [1, 30]) {
    await regel('[7.3.7] een post met diepte ' + d + ', een rand van wat de meting geeft, blijft precies staan', async function (check) {
      const kosten = kopie(KOSTEN_GOED);
      kosten[2].d = d;
      const a = await opentPotje(opslagMetRecord(2, KOSTEN_ZETTEN, { maat: 1, kosten: kosten }));
      check('testopzet: het potje loopt', a.get('!!session && session.kind === "game" && session.S.hist.length === 6'));
      check('alle drie, de middelste met diepte ' + d + ' (' + JSON.stringify(kostenInPotje(a)) + ')', JSON.stringify(kostenInPotje(a)) === JSON.stringify(kosten));
    });
  }
  /* 1.f3 e5 2.g4: na 2.g4 eindigt de lijn in mat, en dan heeft hij geen getal */
  for (const veld of ['verlies', 'verschil']) {
    await regel('[7.3.7] een lijn die in mat eindigt, met een getal als ' + veld + ': die post valt weg', async function (check) {
      const zetten = ['f2f3', 'e7e5', 'g2g4', 'a7a6'], kosten = { 0: verwachteKost([], 'f2f3'), 2: verwachteKost(zetten.slice(0, 2), 'g2g4') };
      check('testopzet: na 2.g4 eindigt de lijn in mat, zonder ' + veld, kosten[2].einde.z === 'mat' && kosten[2].punten[veld] === null);
      kosten[2].punten[veld] = 0;
      const a = await opentPotje(opslagMetRecord(2, zetten, { maat: 1, kosten: kosten }));
      const nu = kostenInPotje(a) || {};
      check('testopzet: het potje loopt', a.get('!!session && session.kind === "game" && session.S.hist.length === 4'));
      check('alleen de post van 0 (' + JSON.stringify(Object.keys(nu)) + ')', JSON.stringify(Object.keys(nu)) === '["0"]' && JSON.stringify(nu[0]) === JSON.stringify(kosten[0]));
    });
  }
  /* het potje op stap 11 is het laatst gespeeld, dus de Verder-kaart noemt het; dat op stap 1 heeft twee posten */
  await regel('[7.3.7] thuis, het venster "Hoe sterk speelt Turbo?" en de Verder-kaart kijken geen kosten na: alleen een potje dat opengaat, kijkt de zijne na, en een potje dat niet open was, blijft letter voor letter staan', async function (check) {
    const k2 = kopie(KOSTEN_GOED), k1 = { 0: kopie(KOSTEN_GOED[0]), 2: kopie(KOSTEN_GOED[2]) };
    k2[2].z = 'd2d4';
    k1[2].z = 'd2d4';
    const record = function (level, updated, kosten) {
      return { level: level, moves: KOSTEN_ZETTEN, tips: 3, drawAsked: null, started: 1794700000000, updated: updated, patXP: 0, herhaalGezegd: null,
        maat: 1, kosten: kosten };
    };
    const o = maakOpslag();
    o.setItem(POTJE, JSON.stringify({ v: 2, games: { 2: record(2, 1794700009000, k2), 1: record(1, 1794700001000, k1) } }));
    const ruw1 = JSON.stringify(JSON.parse(o.getItem(POTJE)).games[1]), turbo = vasteTurbo({ 7: 'f8c5' });
    const kiezer = async function (a, niveau) {
      naarSpelen(a);
      a.tik('spelTurbo');
      await wacht();
      if (niveau) {
        tikEl(a, a.el('modalBox').querySelectorAll('[data-lvl="' + niveau + '"]')[0], 'niveau ' + niveau);
        await wacht();
        a.tik('kiesGo');
      }
      await wacht();
    };
    try {
      const a = nieuwKind({ opslag: o });
      await wacht();
      const keer = telNakijken(a);
      check('testopzet: de Verder-kaart noemt het potje tegen Turbo', /Verder: je potje tegen Turbo /.test(tekstVan(a, 'verder')));
      await kiezer(a, null);
      check('testopzet: het venster staat open', /Hoe sterk speelt Turbo\?/.test(a.scherm()));
      check('het venster kijkt geen kosten na (' + keer() + ')', keer() === 0);
      tikEl(a, a.el('modalBox').querySelectorAll('[data-lvl="2"]')[0], 'niveau 2');
      await wacht();
      check('de schuif op een stap met een potje kijkt geen kosten na (' + keer() + ')', keer() === 0);
      a.tik('kiesGo');
      await wacht();
      check('testopzet: het potje op stap 11 loopt', a.get('!!session && session.sterkte === 11 && session.S.hist.length === 6'));
      check('openen kijkt zijn drie posten na (' + keer() + ')', keer() === 3);
      check('en houdt de twee die te lezen zijn', JSON.stringify(Object.keys(kostenInPotje(a) || {})) === '["0","4"]');
      await zetEnWacht(a, 'd2d3');
      a.tik('backBtn');
      await wacht();
      thuisVenstersWeg(a);
      check('testopzet: thuis', opThuis(a));
      check('Thuis en de Verder-kaart kijken geen kosten na (' + keer() + ')', keer() === 3);
      check('het potje op stap 1 staat letter voor letter zoals het bewaard was', JSON.stringify(opgeslagen(a, POTJE).games[1]) === ruw1);
      await kiezer(a, 1);
      check('testopzet: het potje op stap 1 loopt', a.get('!!session && session.sterkte === 1 && session.S.hist.length === 6'));
      check('openen kijkt zijn twee posten na (' + keer() + ')', keer() === 5);
      check('en houdt de post die te lezen is', JSON.stringify(Object.keys(kostenInPotje(a) || {})) === '["0"]');
    } finally { turbo.terug(); }
  });
  const KAPOTTE_MAAT = [
    ['maat 2', { maat: 2 }], ['maat als tekst', { maat: '1' }], ['maat null', { maat: null }], ['kosten zonder maat', {}]
  ];
  for (const [wat, extra] of KAPOTTE_MAAT) {
    await regel('[7.3.7] ' + wat + ': de maat en alle kosten vallen weg, nooit het potje, en de volgende zet krijgt weer kosten', async function (check) {
      const turbo = vasteTurbo({ 7: 'f8c5' });
      try {
        const a = await opentPotje(opslagMetRecord(2, KOSTEN_ZETTEN, Object.assign({ kosten: kopie(KOSTEN_GOED) }, extra)));
        check('het potje loopt', a.get('!!session && session.kind === "game" && session.S.hist.length === 6'));
        check('zonder kosten (' + JSON.stringify(kostenInPotje(a)) + ')', kostenInPotje(a) === null);
        await zetEnWacht(a, 'd2d3');
        const r = turboPotje(a, 2);
        check('na de volgende zet maat 1 met alleen de nieuwe kosten (' + JSON.stringify(r && r.kosten) + ')', !!r && r.maat === 1 && !!r.kosten &&
          JSON.stringify(Object.keys(r.kosten)) === '["6"]');
      } finally { turbo.terug(); }
    });
  }
  for (const [wat, kosten] of [['tekst', 'kosten'], ['een lijst met goede posten', [KOSTEN_GOED[0], null, KOSTEN_GOED[2]]], ['null', null], ['een getal', 5]]) {
    await regel('[7.3.7] maat 1 met kosten die geen object zijn (' + wat + '): geen kosten, nooit het potje, en de volgende zet krijgt ze weer', async function (check) {
      const turbo = vasteTurbo({ 7: 'f8c5' });
      try {
        const a = await opentPotje(opslagMetRecord(2, KOSTEN_ZETTEN, { maat: 1, kosten: kosten }));
        check('het potje loopt, zonder kosten', a.get('!!session && session.kind === "game" && session.S.hist.length === 6') &&
          JSON.stringify(kostenInPotje(a)) === '{}');
        await zetEnWacht(a, 'd2d3');
        const r = turboPotje(a, 2);
        check('na de volgende zet alleen de nieuwe kosten', !!r && r.maat === 1 && !!r.kosten && JSON.stringify(Object.keys(r.kosten)) === '["6"]');
      } finally { turbo.terug(); }
    });
  }
  await regel('[7.3.7] valt de post van de laatste zet van het kind weg terwijl Turbo aan zet is, dan meet de beurt van Turbo die zet opnieuw', async function (check) {
    const zetten = KOSTEN_ZETTEN.slice(0, 5), kosten = kopie(KOSTEN_GOED), turbo = vasteTurbo({ 5: 'g8f6' }), meting = bespiedMeting();
    kosten[4].z = 'd2d4';
    try {
      const o = opslagMetRecord(2, zetten, { maat: 1, kosten: kosten });
      turbo.opslag = o;
      const a = await opentPotje(o);
      check('testopzet: Turbo zette', a.get('!!session && session.S.hist.length === 6'));
      check('de zet is opnieuw gemeten', meting.keer(4) === 1 && meting.metingen.length === 1);
      const toen = bewaardBijKeuze(keuzeBij(turbo, 5), 2);
      check('en stond bewaard toen Turbo koos', !!toen && !!toen.kosten && JSON.stringify(toen.kosten[4]) === JSON.stringify(KOSTEN_GOED[4]) &&
        JSON.stringify(Object.keys(toen.kosten)) === '["0","2","4"]');
    } finally { turbo.terug(); meting.terug(); }
  });

  /* de kopie van de Denkwolk begint zonder zetten: haar zetten zouden onder 0, 1 en 2 vallen, waar dit potje geen kosten heeft */
  await regel('[7.3.8] de Denkwolk meet nooit: zetten van het kind en van Turbo daar geven geen meting en veranderen de kosten en het bewaarde potje niet', async function (check) {
    const turbo = vasteTurbo({ 1: 'f8c5', 5: 'g8f6', 7: 'f8c5' }), meting = bespiedMeting();
    try {
      const a = await opentPotje(opslagMetRecord(2, KOSTEN_ZETTEN.slice(0, 4)));
      await zetEnWacht(a, 'f1c4');
      check('testopzet: de echte zet is gemeten en bewaard', meting.keer(4) === 1 && JSON.stringify(Object.keys((turboPotje(a, 2) || {}).kosten || {})) === '["4"]');
      const ruw = a.opslag.getItem(POTJE), kosten = JSON.stringify(kostenInPotje(a));
      tikTekst(a, 'Denkwolk');
      await wacht();
      check('testopzet: in de Denkwolk', a.get('!!session.cloud'));
      zet(a, 'd2d3');
      await wacht();
      tikTekst(a, 'Wat zou Turbo doen?');
      await wacht();
      zet(a, 'c2c3');
      await wacht();
      check('testopzet: drie zetten in de Denkwolk, het echte bord onveranderd', a.get('session.S.hist.length === 3 && session.cloud.realS.hist.length === 6'));
      check('geen meting (' + JSON.stringify(meting.metingen) + ')', meting.metingen.length === 1);
      check('de kosten en het bewaarde potje onveranderd', a.opslag.getItem(POTJE) === ruw && JSON.stringify(kostenInPotje(a)) === kosten);
      tikTekst(a, 'Terug naar echt');
      await wacht();
      check('ook terug op het echte bord', a.opslag.getItem(POTJE) === ruw && JSON.stringify(kostenInPotje(a)) === kosten);
      await zetEnWacht(a, 'd2d3');
      const r = turboPotje(a, 2);
      check('de echte zet daarna: gemeten en bewaard', meting.metingen.length === 2 && meting.keer(6) === 1 && !!r && !!r.kosten &&
        JSON.stringify(Object.keys(r.kosten)) === '["4","6"]');
    } finally { turbo.terug(); meting.terug(); }
  });

  /* ================= [7.10.x] de laatste afgelopen potjes tegen Turbo, bewaard op het apparaat ================= */

  const KLAAR = 'schaakheld-klaar', DAG = 86400000, BEGON = 1794700000000, KLAAR_DATUM = '2026-12-20T10:00:00';
  const klaarGelezen = function (a) { return JSON.parse(a.get('JSON.stringify(leesKlaar())')); };
  const klaarLijst = function (a) { const d = opgeslagen(a, KLAAR); return d && Array.isArray(d.potjes) ? d.potjes : []; };
  /* 1.e4 f6 2.d4 g5 3.Dh5: het kind zet mat */
  const MAT_5 = MAT_DOOR_KIND.concat(['d1h5']);
  /* een afgelopen potje zoals de app het bewaart */
  const klaarPost = function (started, eind, extra) {
    return Object.assign({ started: started, stap: 14, moves: MAT_5.slice(), uitslag: 'gewonnen', reden: 'mat', eind: eind, hoe: ['zoek', 'boek'],
      maat: 1, kosten: { 0: kopie(KOSTEN_GOED[0]) } }, extra || {});
  };
  /* n afgelopen potjes die 1 tot n uur voor nu eindigden, de nieuwste eerst */
  const eerdere = function (n, nu) { const uit = []; for (let i = 1; i <= n; i++) uit.push(klaarPost(BEGON - i * DAG, nu - i * 3600000)); return uit; };
  const metKlaar = function (o, potjes) { o.setItem(KLAAR, JSON.stringify({ v: 1, potjes: potjes })); return o; };
  /* op het moment dat het potje eindigt: de tijd, en het bewaarde potje zoals het er toen stond */
  const bespiedEinde = function (a) {
    a.ev('endGame = (function (echt) { return function (st, stil) {' +
      ' if (session && session.kind === "game" && !session.over) document.__einde = { tijd: Date.now(), potje: localStorage.getItem(POTJE_KEY) };' +
      ' return echt(st, stil); }; })(endGame)');
    return function () { return a.doc.__einde || null; };
  };
  const hoeVan = function (n) { const k = ['boek', 'zoek', 'toeval', null], uit = []; for (let i = 0; i < n; i++) uit.push(k[i % 4]); return uit; };
  const kostenVan = function (zetten, plies) { const k = {}; plies.forEach(function (p) { k[p] = verwachteKost(zetten.slice(0, p), zetten[p]); }); return k; };
  const opgevenNu = function (a) { if (!kanTikken(a, 'Opgeven')) a.tik('meerBtn'); tikTekst(a, 'Opgeven'); tikTekst(a, 'Ja'); };
  /* na twintig halve zetten heen en weer met de paarden: met de achtentwintigste staat dezelfde stelling er voor de derde keer */
  const SCHUIF = ['f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6'];
  /* honderd halve zetten zonder slaan en zonder pionzet: met de laatste, van Turbo, is het de vijftigste zet */
  const RUSTIG_100 = rustigePartij(100);
  /* een potje waarin vooral geslagen wordt: na 26.Lxe6 kan niemand meer mat zetten */
  const WEINIG_51 = ['f2f3', 'c7c6', 'g1h3', 'd8c7', 'h3g5', 'c7h2', 'h1h2', 'c6c5', 'g5h7', 'h8h7', 'h2h7', 'b7b6', 'h7g7', 'f8g7', 'd2d4', 'c5d4',
    'd1d4', 'g7d4', 'c1f4', 'd4b2', 'f4b8', 'b2a1', 'b8a7', 'a8a7', 'f3f4', 'a7a2', 'g2g3', 'a2c2', 'b1a3', 'c2e2', 'f1e2', 'c8b7', 'a3c4', 'b7e4',
    'c4b6', 'a1f6', 'b6d7', 'e8d7', 'e2c4', 'f6h4', 'c4f7', 'h4g3', 'e1e2', 'g3f4', 'f7g8', 'e4f3', 'e2f3', 'd7d6', 'f3f4', 'e7e6', 'g8e6'];
  /* elk soort einde vanuit een bewaard potje op een stap, met de zetten van het kind en van Turbo vast; aanHetEinde is de
     zet van het kind die pas bij het einde zijn kosten krijgt */
  const KLAAR_EINDES = [
    { soort: 'het kind zet mat', stap: 14, zetten: MAT_DOOR_KIND, kosten: [0, 2], laatste: ['d1h5'], turbo: {},
      doe: async function (a) { zet(a, 'd1h5'); }, uitslag: 'gewonnen', reden: 'mat', gemeten: [], aanHetEinde: null },
    { soort: 'Turbo zet mat', stap: 11, zetten: MAT_DOOR_TURBO, kosten: [0], laatste: ['g2g4', 'd8h4'], turbo: { 3: 'd8h4' },
      doe: async function (a) { zet(a, 'g2g4'); await totHetEinde(a); }, uitslag: 'verloren', reden: 'mat', gemeten: [2], aanHetEinde: null },
    { soort: 'pat na negentien halve zetten', stap: 21, zetten: PAT_NA_19, kosten: [0, 16], laatste: ['c8e6'], turbo: {},
      doe: async function (a) { zet(a, 'c8e6'); }, uitslag: 'remise', reden: 'pat', gemeten: [18], aanHetEinde: 18 },
    { soort: 'opgeven na twintig halve zetten, vlak na een zet', stap: 1, zetten: TWINTIG, kosten: [0, 18], laatste: ['a3a4'], turbo: { 21: 'a6a5' },
      doe: async function (a) { zet(a, 'a3a4'); opgevenNu(a); }, uitslag: 'verloren', reden: 'opgave', gemeten: [20], aanHetEinde: 20 },
    { soort: 'remise afgesproken na twintig halve zetten', stap: 16, zetten: TWINTIG, kosten: [2, 18], laatste: [], turbo: {},
      doe: biedRemise, uitslag: 'remise', reden: 'remise', gemeten: [], aanHetEinde: null },
    { soort: 'dezelfde stelling voor de derde keer, na achtentwintig halve zetten', stap: 12, zetten: TWINTIG, kosten: [18], laatste: SCHUIF,
      turbo: { 21: 'f6g8', 23: 'g8f6', 25: 'f6g8', 27: 'g8f6' },
      doe: async function (a) { for (let i = 0; i < SCHUIF.length; i += 2) { zet(a, SCHUIF[i]); await wacht(); } await totHetEinde(a); },
      uitslag: 'remise', reden: 'herhaling', gemeten: [20, 22, 24, 26], aanHetEinde: null },
    { soort: 'de vijftigste zet zonder slaan of pionzet, door Turbo, na honderd halve zetten', stap: 19, zetten: RUSTIG_100.slice(0, 98), kosten: [0, 96],
      laatste: RUSTIG_100.slice(98), turbo: { 99: RUSTIG_100[99] }, doe: async function (a) { zet(a, RUSTIG_100[98]); await totHetEinde(a); },
      uitslag: 'remise', reden: '50', gemeten: [98], aanHetEinde: null },
    { soort: 'te weinig stukken om mat te zetten, na een slag van het kind', stap: 13, zetten: WEINIG_51.slice(0, 50), kosten: [0, 48], laatste: WEINIG_51.slice(50),
      turbo: {}, doe: async function (a) { zet(a, WEINIG_51[50]); }, uitslag: 'remise', reden: 'materiaal', gemeten: [50], aanHetEinde: 50 }
  ];
  const klaarOpslag = function (e, extra) {
    return opslagOpStap(e.stap, e.zetten, Object.assign({ maat: 1, kosten: kostenVan(e.zetten, e.kosten), hoe: hoeVan(Math.floor(e.zetten.length / 2)) }, extra || {}));
  };
  /* wat er na dit einde bewaard hoort te staan; Turbo koos elke zet die de test zette door vooruit te kijken */
  const verwachtKlaar = function (e, eind) {
    const zetten = e.zetten.concat(e.laatste), kosten = kostenVan(e.zetten, e.kosten), hoe = hoeVan(Math.floor(e.zetten.length / 2));
    e.gemeten.forEach(function (p) { kosten[p] = verwachteKost(zetten.slice(0, p), zetten[p]); });
    for (let p = e.zetten.length; p < zetten.length; p++) if (p % 2 === 1) hoe.push('zoek');
    return { started: BEGON, stap: e.stap, moves: zetten, uitslag: e.uitslag, reden: e.reden, eind: eind, hoe: hoe, maat: 1, kosten: kosten };
  };
  /* het bewaarde potje hervatten zoals een kind en laten eindigen */
  const klaarEinde = async function (opslag, e) {
    const turbo = vasteTurbo(e.turbo);
    try {
      const a = await opentPotje(opslag), einde = bespiedEinde(a);
      const geladen = a.get('!!session && session.kind === "game" && !session.over && session.S.hist.length === ' + e.zetten.length);
      await e.doe(a);
      await wacht(2000);
      return { a: a, geladen: geladen, einde: einde(), over: a.get('!!(session && session.over)'), kaart: zichtbaar(a, 'eindkaart') };
    } finally { turbo.terug(); }
  };
  const KIND_MAT = KLAAR_EINDES[0];

  for (const e of KLAAR_EINDES) {
    await regel('[7.10.1] ' + e.soort + ': het potje staat bewaard onder ' + KLAAR + ', met zijn begin als identiteit, zijn stap, zijn zetten, ' +
      'de uitslag voor het kind, de reden en de tijd van het einde', async function (check) {
      zetDatum(KLAAR_DATUM);
      const r = await klaarEinde(klaarOpslag(e), e);
      check('testopzet: het potje laadde en is uit, met de eindkaart', r.geladen && r.over && r.kaart && !!r.einde);
      const d = opgeslagen(r.a, KLAAR), p = d && Array.isArray(d.potjes) ? d.potjes[0] : null, v = verwachtKlaar(e, r.einde ? r.einde.tijd : -1);
      check('één potje, in de vorm {v: 1, potjes} (' + JSON.stringify(d) + ')', !!d && JSON.stringify(Object.keys(d).sort()) === '["potjes","v"]' && d.v === 1 &&
        d.potjes.length === 1);
      check('precies deze velden (' + JSON.stringify(p && Object.keys(p)) + ')', !!p && JSON.stringify(Object.keys(p).sort()) === JSON.stringify(Object.keys(v).sort()));
      for (const veld of ['started', 'stap', 'moves', 'uitslag', 'reden', 'eind']) {
        check(veld + ' (' + JSON.stringify(p && p[veld]) + ', verwacht ' + JSON.stringify(v[veld]) + ')', !!p && JSON.stringify(p[veld]) === JSON.stringify(v[veld]));
      }
      check('de app leest het zo terug', JSON.stringify(klaarGelezen(r.a)) === JSON.stringify(d && d.potjes));
    });
  }
  await regel('[7.10.1] een potje dat de eerste keer al telde, staat bij zijn volgende einde ook bewaard, met alle velden', async function (check) {
    zetDatum(KLAAR_DATUM);
    const r = await klaarEinde(klaarOpslag(KIND_MAT, { geteld: { xp: 100 } }), KIND_MAT);
    check('testopzet: uit, en de kaart zegt dat het al telde', r.over && tekstVan(r.a, 'eindkaart').indexOf('Dit potje telde de eerste keer al.') >= 0);
    const lijst = klaarLijst(r.a);
    check('bewaard (' + JSON.stringify(lijst) + ')', lijst.length === 1 && vastJSON(lijst[0]) === vastJSON(verwachtKlaar(KIND_MAT, r.einde ? r.einde.tijd : -1)));
  });
  await regel('[7.10.1] een potje van voor de kosten dat eindigt zonder zet van het kind, staat bewaard zonder maat en kosten', async function (check) {
    zetDatum(KLAAR_DATUM);
    const r = await klaarEinde(opslagOpStap(14, TWINTIG, { hoe: hoeVan(10) }), { zetten: TWINTIG, turbo: {}, doe: async function (a) { opgevenNu(a); } });
    const p = klaarLijst(r.a)[0];
    check('testopzet: geladen en uit', r.geladen && r.over && !!r.einde);
    check('bewaard zonder maat en kosten (' + JSON.stringify(p && Object.keys(p)) + ')', !!p && !('maat' in p) && !('kosten' in p));
    check('met de andere velden', !!p && !!r.einde && vastJSON(p) === vastJSON({ started: BEGON, stap: 14, moves: TWINTIG, uitslag: 'verloren', reden: 'opgave',
      eind: r.einde.tijd, hoe: hoeVan(10) }));
    check('zo gelezen', JSON.stringify(klaarGelezen(r.a)) === JSON.stringify(klaarLijst(r.a)));
  });

  for (const e of KLAAR_EINDES) {
    await regel('[7.10.2] ' + e.soort + ': de kosten en hoe Turbo zijn zetten koos, zijn die van het bewaarde potje vlak voor het einde' +
      (e.aanHetEinde !== null ? ', met de kosten van de laatste zet van het kind' : ''), async function (check) {
      zetDatum(KLAAR_DATUM);
      const r = await klaarEinde(klaarOpslag(e), e);
      const v = verwachtKlaar(e, 0), toen = r.einde && r.einde.potje ? JSON.parse(r.einde.potje) : null;
      const voor = toen && toen.games ? toen.games[sleutelVan(e.stap)] : null, p = klaarLijst(r.a)[0];
      check('testopzet: uit, en vlak voor het einde stond het potje bewaard met alle zetten', r.over && !!voor && JSON.stringify(voor.moves) === JSON.stringify(v.moves));
      const kosten = voor ? Object.assign({}, voor.kosten) : {};
      if (e.aanHetEinde !== null) {
        check('testopzet: de laatste zet van het kind had vlak voor het einde nog geen kosten', !(e.aanHetEinde in kosten));
        kosten[e.aanHetEinde] = v.kosten[e.aanHetEinde];
      }
      check('maat 1', !!p && p.maat === 1);
      check('de kosten (' + JSON.stringify(p && Object.keys(p.kosten || {})) + ') zijn die van vlak voor het einde' + (e.aanHetEinde !== null ? ' en de laatste zet' : ''),
        !!p && vastJSON(p.kosten) === vastJSON(kosten));
      check('en wat de meting gaf voor elke zet van het kind die kosten kreeg', !!p && vastJSON(p.kosten) === vastJSON(v.kosten));
      check('hoe (' + JSON.stringify(p && p.hoe) + ') is dat van vlak voor het einde', !!p && !!voor && JSON.stringify(p.hoe) === JSON.stringify(voor.hoe) &&
        JSON.stringify(p.hoe) === JSON.stringify(v.hoe));
    });
  }

  for (const [wat, zetten, doe, n] of [['opgeven na zes halve zetten', TWINTIG.slice(0, 6), geefOp, 6],
    ['dezelfde stelling voor de derde keer, na negen halve zetten', HERHAAL_8, async function (a) { zet(a, 'g1f3'); }, 9],
    ['opgeven na negentien halve zetten, vlak na een zet', TWINTIG.slice(0, 18), async function (a) { zet(a, TWINTIG[18]); opgevenNu(a); }, 19]]) {
    await regel('[7.10.3] een einde dat de spelers kiezen voor twintig halve zetten (' + wat + ') bewaart niets, en een lijst die er al was blijft letter voor letter staan', async function (check) {
      for (const met of [false, true]) {
        zetDatum(KLAAR_DATUM);
        const o = opslagOpStap(14, zetten, { maat: 1, kosten: {}, hoe: hoeVan(Math.floor(zetten.length / 2)) }), oud = met ? eerdere(2, Date.now()) : [];
        if (met) metKlaar(o, oud);
        const ruw = o.getItem(KLAAR), r = await klaarEinde(o, { zetten: zetten, turbo: {}, doe: doe });
        check((met ? 'met' : 'zonder') + ' een lijst, testopzet: uit na ' + n + ' halve zetten, met de eindkaart', r.over && r.kaart && r.a.get('session.S.hist.length') === n);
        check((met ? 'met' : 'zonder') + ' een lijst: niets bewaard', r.a.opslag.getItem(KLAAR) === ruw);
        check((met ? 'met' : 'zonder') + ' een lijst: gelezen wordt wat er stond', JSON.stringify(klaarGelezen(r.a)) === JSON.stringify(oud));
      }
    });
  }

  await regel('[7.10.4] het potje wordt bewaard na het tellen: als de lijst geschreven wordt, staat het einde al geteld in het profiel', async function (check) {
    zetDatum(KLAAR_DATUM);
    const o = klaarOpslag(KIND_MAT), schrijf = o.setItem, toen = [];
    const gespeeld = function () {
      const c = (JSON.parse(o.getItem('schaakheld1') || '{}').cnt || {})['c.gamesPlayed'] || {};
      return Object.keys(c).reduce(function (n, k) { return n + c[k]; }, 0);
    };
    o.setItem = function (k, v) { if (k === KLAAR) toen.push(gespeeld()); return schrijf.call(this, k, v); };
    const r = await klaarEinde(o, KIND_MAT);
    check('testopzet: uit, en het einde telde één potje', r.over && gespeeld() === 1);
    check('de lijst is één keer geschreven, toen het potje al telde (' + JSON.stringify(toen) + ')', JSON.stringify(toen) === '[1]');
  });

  for (const n of [9, 10]) {
    await regel('[7.10.5] met ' + n + ' bewaarde potjes staan er na het einde de tien die het laatst eindigden, de nieuwste eerst' +
      (n === 10 ? ': het oudste is weg' : ''), async function (check) {
      zetDatum(KLAAR_DATUM);
      const oud = eerdere(n, Date.now()), r = await klaarEinde(metKlaar(klaarOpslag(KIND_MAT), oud), KIND_MAT);
      const lijst = klaarLijst(r.a);
      check('testopzet: uit', r.over && !!r.einde);
      check('tien potjes (' + lijst.length + ')', lijst.length === 10);
      check('het nieuwe eerst', !!lijst[0] && lijst[0].started === BEGON && !!r.einde && lijst[0].eind === r.einde.tijd);
      check('dan de negen ' + (n === 10 ? 'nieuwste ' : '') + 'eerdere, onveranderd en op volgorde', JSON.stringify(lijst.slice(1)) === JSON.stringify(oud.slice(0, 9)));
      check('zo gelezen', JSON.stringify(klaarGelezen(r.a)) === JSON.stringify(lijst));
    });
  }
  await regel('[7.10.5] twaalf bewaarde potjes die te lezen zijn, worden gelezen als de eerste tien van de opslag, wat hun eindtijd ook is', async function (check) {
    zetDatum(KLAAR_DATUM);
    const opgeslagen = eerdere(12, Date.now()).reverse(), a = nieuwKind({ opslag: metKlaar(maakOpslag(), opgeslagen) });
    check('de eerste tien, in de volgorde van de opslag', JSON.stringify(klaarGelezen(a)) === JSON.stringify(opgeslagen.slice(0, 10)));
  });

  await regel('[7.10.6] een potje dat dertig dagen geleden eindigde, staat er nog; een van dertig dagen en een minuut niet, en dat valt weg als de lijst geschreven wordt', async function (check) {
    zetDatum(KLAAR_DATUM);
    const nu = Date.now(), gisteren = klaarPost(BEGON - DAG, nu - DAG), dertig = klaarPost(BEGON - 2 * DAG, nu - 30 * DAG),
      teOud = klaarPost(BEGON - 3 * DAG, nu - 30 * DAG - 60000);
    const a = nieuwKind({ opslag: metKlaar(klaarOpslag(KIND_MAT), [gisteren, dertig, teOud]) });
    check('gelezen: gisteren en dertig dagen, niet ouder', JSON.stringify(klaarGelezen(a)) === JSON.stringify([gisteren, dertig]));
    await wacht();
    a.tik('verderKaart');
    await wacht();
    check('testopzet: het potje loopt', a.get('!!session && session.S.hist.length === 4'));
    zetDatum(KLAAR_DATUM);
    zet(a, 'd1h5');
    check('testopzet: uit', a.get('!!(session && session.over)'));
    const lijst = klaarLijst(a);
    check('bewaard op het moment van het einde: het nieuwe potje, gisteren en dertig dagen (' + JSON.stringify(lijst.map(function (p) { return p.started; })) + ')',
      lijst.length === 3 && lijst[0].started === BEGON && lijst[0].eind === nu && JSON.stringify(lijst.slice(1)) === JSON.stringify([gisteren, dertig]));
    zetDatum('2026-12-20T10:01:00');
    check('een minuut later wordt dertig dagen niet meer gelezen', JSON.stringify(klaarGelezen(a).map(function (p) { return p.started; })) === JSON.stringify([BEGON, gisteren.started]));
  });

  await regel('[7.10.7] een einde met de identiteit van een bewaard potje vervangt dat potje: één per spel, de andere blijven', async function (check) {
    zetDatum(KLAAR_DATUM);
    const nu = Date.now(), ander = klaarPost(BEGON - DAG, nu - DAG), eerder = klaarPost(BEGON, nu - 2 * DAG, { hoe: [null, null], kosten: {} }),
      oudste = klaarPost(BEGON - 3 * DAG, nu - 3 * DAG);
    const r = await klaarEinde(metKlaar(klaarOpslag(KIND_MAT), [ander, eerder, oudste]), KIND_MAT);
    const lijst = klaarLijst(r.a);
    check('testopzet: uit', r.over && !!r.einde);
    check('drie potjes: het nieuwe einde, dan de andere twee onveranderd (' + JSON.stringify(lijst.map(function (p) { return p.started; })) + ')',
      lijst.length === 3 && JSON.stringify(lijst.slice(1)) === JSON.stringify([ander, oudste]));
    check('het nieuwe einde onder dezelfde identiteit, met zijn eigen tijd en hoe', !!lijst[0] && lijst[0].started === BEGON && !!r.einde &&
      lijst[0].eind === r.einde.tijd && JSON.stringify(lijst[0].hoe) === JSON.stringify(hoeVan(2)));
  });
  await regel('[7.10.7] twee bewaarde potjes met dezelfde identiteit worden gelezen als één: het eerste in de opslag, wat hun eindtijd ook is', async function (check) {
    zetDatum(KLAAR_DATUM);
    const nu = Date.now(), eerst = klaarPost(BEGON - DAG, nu - 2 * DAG), later = klaarPost(BEGON - DAG, nu - DAG, { stap: 15 }), ander = klaarPost(BEGON - 2 * DAG, nu - 3 * DAG);
    const a = nieuwKind({ opslag: metKlaar(maakOpslag(), [eerst, ander, later]) });
    check('het eerste en het andere', JSON.stringify(klaarGelezen(a)) === JSON.stringify([eerst, ander]));
  });
  for (const [wat, extra] of [['zonder begin', { started: undefined }], ['met tekst als begin', { started: '2026-11-15' }]]) {
    await regel('[7.10.7] een bewaard potje ' + wat + ' krijgt bij zijn einde de tijd van dat einde als identiteit, en het potje houdt die', async function (check) {
      zetDatum(KLAAR_DATUM);
      const r = await klaarEinde(klaarOpslag(KIND_MAT, extra), KIND_MAT), p = klaarLijst(r.a)[0];
      check('testopzet: het potje laadde en is uit', r.geladen && r.over && !!r.einde);
      check('bewaard met de tijd van het einde als identiteit (' + JSON.stringify(p && p.started) + ')', !!p && !!r.einde && p.started === r.einde.tijd);
      check('zo gelezen', klaarGelezen(r.a).length === 1 && klaarGelezen(r.a)[0].started === r.einde.tijd);
      check('het potje houdt die identiteit, voor een volgend einde', !!p && r.a.get('session.started') === p.started);
    });
  }

  await regel('[7.10.8] na een herlading staat de lijst er nog precies zo', async function (check) {
    zetDatum(KLAAR_DATUM);
    const r = await klaarEinde(metKlaar(klaarOpslag(KIND_MAT), eerdere(2, Date.now())), KIND_MAT);
    const ruw = r.a.opslag.getItem(KLAAR), gelezen = JSON.stringify(klaarGelezen(r.a));
    check('testopzet: drie potjes bewaard', klaarLijst(r.a).length === 3);
    const b = herlaad(r.a);
    await wacht();
    check('na de herlading letter voor letter in de opslag', b.opslag.getItem(KLAAR) === ruw);
    check('en zo gelezen', JSON.stringify(klaarGelezen(b)) === gelezen);
  });

  await regel('[7.10.9] Alles wissen haalt de afgelopen potjes weg', async function (check) {
    zetDatum(KLAAR_DATUM);
    const r = await klaarEinde(metKlaar(klaarOpslag(KIND_MAT), eerdere(2, Date.now())), KIND_MAT);
    check('testopzet: drie potjes bewaard', klaarLijst(r.a).length === 3);
    await naarHuis(r.a);
    r.a.tik('setBtn');
    await wacht();
    r.a.tik('setReset');
    await wacht();
    r.a.tik('rstGo');
    await wacht();
    check('geen afgelopen potjes meer', r.a.opslag.getItem(KLAAR) === null && klaarGelezen(r.a).length === 0);
  });

  await regel('[7.10.10] het profiel en wat een sync naar de server stuurt, bevatten niets van de afgelopen potjes', async function (check) {
    zetDatum(KLAAR_DATUM);
    const r = await klaarEinde(klaarOpslag(KIND_MAT), KIND_MAT);
    check('testopzet: het potje staat bewaard', klaarLijst(r.a).length === 1);
    await r.a.ev('ensureAccount()');
    check('testopzet: het profiel gaat naar de server', await r.a.ev('syncNow()') === true);
    const id = r.a.get('ACC.id'), geheim = r.a.get('ACC.secret');
    const gestuurd = JSON.stringify(await openJSON(geheim, 'profiel', __server.profiles[id].blob));
    for (const [waar, tekst] of [['het profiel in de app', r.a.get('JSON.stringify(DOC)')], ['het profiel in de opslag', r.a.opslag.getItem('schaakheld1')],
      ['wat de sync stuurde', gestuurd]]) {
      const gevonden = ['"uitslag"', '"reden"', '"kosten"', '"moves"', '"eind"', '"d1h5"', String(BEGON), 'klaar'].filter(function (w) { return tekst.indexOf(w) >= 0; });
      check(waar + ': niets van het potje (' + gevonden.join(' ') + ')', !!tekst && gevonden.length === 0);
    }
  });

  /* twee potjes die te lezen zijn, een van gisteren en een van drie dagen geleden zonder kosten, met ertussen het kapotte */
  const goedeKlaar = function (nu) {
    return [klaarPost(BEGON - DAG, nu - DAG), klaarPost(BEGON - 3 * DAG, nu - 3 * DAG, { stap: 21, moves: MAT_DOOR_TURBO.concat(['g2g4', 'd8h4']),
      uitslag: 'verloren', hoe: ['boek', 'zoek'], maat: undefined, kosten: undefined })];
  };
  const KAPOTTE_KLAAR = [
    ['tekst', function () { return 'mat'; }],
    ['een getal', function () { return 5; }],
    ['null', function () { return null; }],
    ['een lijst', function (p) { return [p.started, p.stap, p.moves]; }],
    ['zonder begin', function (p) { delete p.started; }],
    ['een begin als tekst', function (p) { p.started = String(p.started); }],
    ['zonder stap', function (p) { delete p.stap; }],
    ['stap 0', function (p) { p.stap = 0; }],
    ['stap 22', function (p) { p.stap = 22; }],
    ['stap 2,5', function (p) { p.stap = 2.5; }],
    ['stap als tekst', function (p) { p.stap = '14'; }],
    ['zonder zetten', function (p) { delete p.moves; }],
    ['zetten als tekst', function (p) { p.moves = p.moves.join(' '); }],
    ['een zet die niet kan', function (p) { p.moves[3] = 'g7g4'; }],
    ['een zet die geen tekst is', function (p) { p.moves[0] = 12; }],
    ['een zet na het mat', function (p) { p.moves.push('e8f7'); p.hoe.push(null); }],
    ['zonder uitslag', function (p) { delete p.uitslag; }],
    ['een uitslag die niet bestaat', function (p) { p.uitslag = 'w'; }],
    ['een uitslag die niet bij het einde past', function (p) { p.uitslag = 'verloren'; }],
    ['zonder reden', function (p) { delete p.reden; }],
    ['een reden die niet bestaat', function (p) { p.reden = 'stoppen'; }],
    ['een reden die niet bij het bord past: pat op een bord dat mat staat', function (p) { p.reden = 'pat'; p.uitslag = 'remise'; }],
    ['mat, maar het bord staat niet mat', function (p) { p.moves.pop(); }],
    ['zonder reden en uitslag, op een bord dat niet uit is', function (p) { p.moves.pop(); delete p.reden; delete p.uitslag; }],
    ['opgegeven op een bord dat al uit is: de derde keer dezelfde stelling', function (p) {
      p.moves = TWINTIG.concat(SCHUIF); p.hoe = hoeVan(14); p.reden = 'opgave'; p.uitslag = 'verloren'; }],
    ['remise afgesproken op een bord dat al uit is: de derde keer dezelfde stelling', function (p) {
      p.moves = TWINTIG.concat(SCHUIF); p.hoe = hoeVan(14); p.reden = 'remise'; p.uitslag = 'remise'; }],
    ['opgegeven na vier halve zetten', function (p) { p.moves.pop(); p.reden = 'opgave'; p.uitslag = 'verloren'; }],
    ['opgegeven na negentien halve zetten', function (p) { p.moves = TWINTIG.slice(0, 19); p.hoe = hoeVan(9); p.reden = 'opgave'; p.uitslag = 'verloren'; }],
    ['zonder eind', function (p) { delete p.eind; }],
    ['een eind als tekst', function (p) { p.eind = new Date(p.eind).toISOString(); }],
    ['een eind als getal in tekst', function (p) { p.eind = String(p.eind); }],
    ['een eind dat null is', function (p) { p.eind = null; }],
    ['een eind na 8,64e15, dat geen datum meer is', function (p) { p.eind = 8.64e15 + 1; }],
    ['zonder hoe', function (p) { delete p.hoe; }],
    ['hoe als tekst', function (p) { p.hoe = 'zoek'; }],
    ['hoe te kort', function (p) { p.hoe.pop(); }],
    ['hoe te lang', function (p) { p.hoe.push('zoek'); }],
    ['hoe met een onbekende keuze', function (p) { p.hoe[1] = 'gok'; }],
    ['kosten als tekst', function (p) { p.kosten = 'kosten'; }],
    ['kosten als lijst', function (p) { p.kosten = [p.kosten[0]]; }],
    ['kosten null', function (p) { p.kosten = null; }],
    ['kosten een getal', function (p) { p.kosten = 5; }]
  ];
  /* het kind zet mat in het bewaarde potje, met deze tekst onder schaakheld-klaar; wat er gelezen werd en daarna bewaard */
  const kapotEinde = async function (tekst) {
    const o = klaarOpslag(KIND_MAT);
    o.setItem(KLAAR, tekst);
    const a = nieuwKind({ opslag: o }), gelezen = klaarGelezen(a);
    await wacht();
    a.tik('verderKaart');
    await wacht();
    zet(a, 'd1h5');
    await wacht(2000);
    return { a: a, gelezen: gelezen, over: a.get('!!(session && session.over)') && zichtbaar(a, 'eindkaart'), d: opgeslagen(a, KLAAR) };
  };
  for (const [wat, schade] of KAPOTTE_KLAAR) {
    await regel('[7.10.11] een bewaard potje dat niet te lezen is (' + wat + ') valt weg, de andere blijven, niets gooit, en het volgende einde schrijft een goede lijst met de andere', async function (check) {
      zetDatum(KLAAR_DATUM);
      const nu = Date.now(), goed = goedeKlaar(nu), p = klaarPost(BEGON - 2 * DAG, nu - 2 * DAG), kapot = schade(p);
      const r = await kapotEinde(JSON.stringify({ v: 1, potjes: [goed[0], kapot === undefined ? p : kapot, goed[1]] }));
      check('gelezen: de andere twee, op volgorde (' + JSON.stringify(r.gelezen.map(function (x) { return x.started; })) + ')', JSON.stringify(r.gelezen) === JSON.stringify(goed));
      check('testopzet: uit, met de eindkaart', r.over);
      check('bewaard: het nieuwe potje en de andere twee, onveranderd (' + JSON.stringify(r.d && r.d.potjes && r.d.potjes.map(function (x) { return x && x.started; })) + ')',
        !!r.d && r.d.v === 1 && Array.isArray(r.d.potjes) && r.d.potjes.length === 3 && r.d.potjes[0].started === BEGON &&
        JSON.stringify(r.d.potjes.slice(1)) === JSON.stringify(goed));
    });
  }
  const KAPOTTE_LIJSTEN = [
    ['geen JSON', function (goed) { return JSON.stringify({ v: 1, potjes: goed }).slice(0, -2); }],
    ['een getal', function () { return '5'; }],
    ['tekst', function () { return '"klaar"'; }],
    ['true', function () { return 'true'; }],
    ['een lijst met goede potjes', function (goed) { return JSON.stringify(goed); }],
    ['een andere versie', function (goed) { return JSON.stringify({ v: 2, potjes: goed }); }],
    ['zonder versie', function (goed) { return JSON.stringify({ potjes: goed }); }],
    ['potjes geen lijst', function (goed) { return JSON.stringify({ v: 1, potjes: { 0: goed[0], 1: goed[1] } }); }],
    ['zonder potjes', function () { return JSON.stringify({ v: 1 }); }]
  ];
  for (const [wat, tekst] of KAPOTTE_LIJSTEN) {
    await regel('[7.10.11] een opslag van afgelopen potjes die niet te lezen is (' + wat + ') telt als leeg, niets gooit, en het volgende einde vervangt hem door een goede lijst', async function (check) {
      zetDatum(KLAAR_DATUM);
      const r = await kapotEinde(tekst(goedeKlaar(Date.now())));
      check('gelezen: niets', r.gelezen.length === 0);
      check('testopzet: uit, met de eindkaart', r.over);
      check('bewaard: alleen het nieuwe potje (' + JSON.stringify(r.d) + ')', !!r.d && JSON.stringify(Object.keys(r.d).sort()) === '["potjes","v"]' && r.d.v === 1 &&
        Array.isArray(r.d.potjes) && r.d.potjes.length === 1 && r.d.potjes[0].started === BEGON);
    });
  }

  /* een opslag die het schrijven van de lijst weigert als die meer dan grens potjes heeft, en elke poging onthoudt */
  const krappeOpslag = function (o, grens) {
    const schrijf = o.setItem, pogingen = [];
    o.setItem = function (k, v) {
      if (k === KLAAR) {
        const ids = JSON.parse(v).potjes.map(function (p) { return p.started; });
        pogingen.push(ids);
        if (ids.length > grens) throw new Error('vol');
      }
      return schrijf.call(this, k, v);
    };
    return pogingen;
  };
  await regel('[7.10.12] lukt het schrijven niet, dan gaat het oudste potje eraf en probeert de app het opnieuw, tot het past; de eindkaart komt er', async function (check) {
    zetDatum(KLAAR_DATUM);
    const oud = eerdere(5, Date.now()), o = metKlaar(klaarOpslag(KIND_MAT), oud), pogingen = krappeOpslag(o, 3);
    const r = await klaarEinde(o, KIND_MAT);
    const ids = [BEGON].concat(oud.map(function (p) { return p.started; })), lijst = klaarLijst(r.a);
    check('testopzet: uit', r.over);
    check('de eindkaart', r.kaart);
    check('vier pogingen, elke keer zonder het oudste (' + JSON.stringify(pogingen) + ')',
      JSON.stringify(pogingen) === JSON.stringify([ids.slice(0, 6), ids.slice(0, 5), ids.slice(0, 4), ids.slice(0, 3)]));
    check('bewaard: het nieuwe potje en de twee nieuwste eerdere', lijst.length === 3 && lijst[0].started === BEGON && JSON.stringify(lijst.slice(1)) === JSON.stringify(oud.slice(0, 2)));
  });
  await regel('[7.10.12] past zelfs het nieuwe potje alleen niet, dan staat er geen lijst meer; de eindkaart komt er, en het einde telde', async function (check) {
    zetDatum(KLAAR_DATUM);
    const o = metKlaar(klaarOpslag(KIND_MAT), eerdere(5, Date.now())), pogingen = krappeOpslag(o, 0);
    const r = await klaarEinde(o, KIND_MAT);
    check('testopzet: uit', r.over);
    check('zes pogingen, elke keer een potje minder (' + JSON.stringify(pogingen.map(function (x) { return x.length; })) + ')',
      JSON.stringify(pogingen.map(function (x) { return x.length; })) === '[6,5,4,3,2,1]');
    check('geen lijst meer', o.getItem(KLAAR) === null && klaarGelezen(r.a).length === 0);
    check('de eindkaart met de XP van de winst', r.kaart && tekstVan(r.a, 'eindkaart').indexOf('+' + STAP_XP[KIND_MAT.stap - 1] + ' XP') >= 0);
  });

  await regel('[7.10.13] compat: een apparaat van vandaag heeft geen afgelopen potjes; het speelt een potje uit en bewaart het, en verder verandert er niets in de opslag', async function (check) {
    /* alles wat een app van vandaag bewaart: een profiel, de id van het apparaat, een rondje en twee bewaarde potjes van vandaag */
    const vandaag = function () {
      const o = opslagMetRecord(2, MAT_DOOR_KIND);
      opslagOpStap(1, ['d2d4', 'd7d5'], { stap: undefined, updated: 1794600000000 }, o);
      o.setItem('schaakheld1', JSON.stringify({ v: 2, epoch: 0,
        cnt: { xp: { d1: 900, d2: 40 }, wins: { d1: 7 }, 'c.winsL2': { d1: 3 }, 'c.gamesPlayed': { d1: 12 } },
        set: { badges: { potje: true, winst: true, turbo2: true } },
        lww: { name: { v: 'Mees', t: 1 }, guard: { v: false, t: 1 }, predict: { v: false, t: 1 } },
        max: { best: 0, goal: {} }, friends: {},
        loc: { streak: 0, lastLevel: 2, shownBadges: ['potje', 'winst', 'turbo2'], day: { date: '2026-12-20', winsByLvl: { 1: 1 }, vriend: {} } } }));
      o.setItem('schaakheld-dev', 'apparaatvan1');
      o.setItem(RONDJES, JSON.stringify({ scan: { round: 2, earned: 5 } }));
      return o;
    };
    /* het kind opent zijn potje en zet mat, met een vaste datum en vaste toevalsgetallen */
    const speel = async function (o, zonderBewaren) {
      zetDatum(KLAAR_DATUM);
      Math.random = function () { return 0.5; };
      const a = nieuwKind({ opslag: o });
      if (zonderBewaren) a.ev('bewaarKlaar = function () {}');
      const gelezen = zonderBewaren ? null : klaarGelezen(a), einde = bespiedEinde(a);
      await wacht();
      a.tik('verderKaart');
      await wacht();
      const geladen = a.get('!!session && session.sterkte === 11 && session.S.hist.length === 4');
      zet(a, 'd1h5');
      await wacht(2000);
      const uit = { a: a, gelezen: gelezen, geladen: geladen, einde: einde(), over: a.get('!!(session && session.over)') };
      stopApparaat(a);
      return uit;
    };
    const oA = vandaag(), oB = vandaag();
    check('testopzet: geen afgelopen potjes in de opslag van vandaag', oA.getItem(KLAAR) === null);
    const rA = await speel(oA, false), rB = await speel(oB, true);
    check('lezen geeft niets op een apparaat van vandaag', JSON.stringify(rA.gelezen) === '[]');
    check('testopzet: beide potjes laadden en zijn uit', rA.geladen && rA.over && rB.geladen && rB.over);
    const p = (JSON.parse(oA.getItem(KLAAR) || '{}').potjes || [])[0];
    const v = { started: BEGON, stap: 11, moves: MAT_5, uitslag: 'gewonnen', reden: 'mat', eind: rA.einde ? rA.einde.tijd : -1, hoe: [null, null], maat: 1, kosten: {} };
    check('bewaard, met alles wat het potje van vandaag had (' + JSON.stringify(p) + ')', !!p && vastJSON(p) === vastJSON(v));
    const sleutels = function (o) { return Object.keys(o._m).sort(); };
    check('dezelfde sleutels als na hetzelfde potje zonder bewaren, met ' + KLAAR + ' erbij (' + sleutels(oA).join(' ') + ')',
      JSON.stringify(sleutels(oA)) === JSON.stringify(sleutels(oB).concat([KLAAR]).sort()) && oB.getItem(KLAAR) === null);
    const anders = sleutels(oB).filter(function (k) { return oA.getItem(k) !== oB.getItem(k); });
    check('elke andere sleutel letter voor letter gelijk (' + anders.join(' ') + ')', anders.length === 0);
  });

  await regel('[7.10.14] lezen geeft de potjes in de volgorde van de opslag, wat hun eindtijd ook is, met de kosten zoals ze bewaard zijn: lezen kijkt geen kosten na', async function (check) {
    zetDatum(KLAAR_DATUM);
    const nu = Date.now(), kapotteKost = kopie(KOSTEN_GOED[0]);
    kapotteKost.z = 'd2d4';
    const p1 = klaarPost(BEGON - DAG, nu - 3 * DAG), p2 = klaarPost(BEGON - 2 * DAG, nu - DAG, { kosten: { 0: kapotteKost, 7: 'geen post' } }),
      p3 = klaarPost(BEGON - 3 * DAG, nu - 2 * DAG);
    const a = nieuwKind({ opslag: metKlaar(maakOpslag(), [p1, p2, p3]) }), keer = telNakijken(a);
    const gelezen = klaarGelezen(a);
    check('de volgorde van de opslag', JSON.stringify(gelezen.map(function (p) { return p.started; })) === JSON.stringify([p1.started, p2.started, p3.started]));
    check('elk potje met zijn velden en kosten zoals bewaard, ook posten die niet te lezen zijn', JSON.stringify(gelezen) === JSON.stringify([p1, p2, p3]));
    check('geen post nagekeken (' + keer() + ')', keer() === 0);
  });

  for (const n of [3, 10]) {
    await regel('[7.10.15] de lijst staat in de volgorde waarin de potjes op het apparaat eindigden: met ' + n + ' bewaarde potjes die volgens de klok na nu eindigden, ' +
      'staat het potje dat net eindigde vooraan' + (n === 10 ? ', en het laatste van de tien gaat eraf' : ''), async function (check) {
      zetDatum(KLAAR_DATUM);
      const nu = Date.now(), later = [];
      for (let i = 1; i <= n; i++) later.push(klaarPost(BEGON - i * DAG, nu + DAG - i * 60000));
      const r = await klaarEinde(metKlaar(klaarOpslag(KIND_MAT), later), KIND_MAT);
      const lijst = klaarLijst(r.a);
      check('testopzet: uit', r.over && !!r.einde);
      check('het potje van nu vooraan (' + JSON.stringify(lijst.map(function (p) { return p.started; })) + ')', !!lijst[0] && lijst[0].started === BEGON &&
        !!r.einde && lijst[0].eind === r.einde.tijd);
      check('dan de eerste ' + Math.min(n, 9) + ' van de bewaarde, onveranderd en op volgorde', lijst.length === Math.min(n, 9) + 1 &&
        JSON.stringify(lijst.slice(1)) === JSON.stringify(later.slice(0, 9)));
      check('zo gelezen', JSON.stringify(klaarGelezen(r.a)) === JSON.stringify(lijst));
    });
  }

  await regel('[7.10.16] een potje dat opnieuw eindigt, gaat naar voren, ook voor een potje dat volgens de klok later eindigde; de andere houden hun volgorde', async function (check) {
    zetDatum(KLAAR_DATUM);
    const nu = Date.now(), later = klaarPost(BEGON - DAG, nu + 2 * DAG), eerder = klaarPost(BEGON, nu - DAG, { hoe: [null, null], kosten: {} }),
      oudste = klaarPost(BEGON - 3 * DAG, nu - 3 * DAG);
    const r = await klaarEinde(metKlaar(klaarOpslag(KIND_MAT), [later, eerder, oudste]), KIND_MAT);
    const lijst = klaarLijst(r.a);
    check('testopzet: uit', r.over && !!r.einde);
    check('het nieuwe einde vooraan, dan de andere twee onveranderd (' + JSON.stringify(lijst.map(function (p) { return p.started; })) + ')', lijst.length === 3 &&
      lijst[0].started === BEGON && !!r.einde && lijst[0].eind === r.einde.tijd && JSON.stringify(lijst.slice(1)) === JSON.stringify([later, oudste]));
    check('zo gelezen', JSON.stringify(klaarGelezen(r.a)) === JSON.stringify(lijst));
  });

  await regel('[7.10.17] een eindtijd is een tijd die een datum kan zijn, van 0 tot en met 8,64e15: daarbuiten valt het potje weg, en een eindtijd na nu blijft staan', async function (check) {
    zetDatum(KLAAR_DATUM);
    const nu = Date.now(), verst = klaarPost(BEGON - DAG, 8.64e15), teVer = klaarPost(BEGON - 2 * DAG, 8.64e15 + 1), morgen = klaarPost(BEGON - 3 * DAG, nu + DAG);
    const a = nieuwKind({ opslag: metKlaar(maakOpslag(), [verst, teVer, morgen]) });
    check('gelezen: 8,64e15 en morgen, niet erna', JSON.stringify(klaarGelezen(a)) === JSON.stringify([verst, morgen]));
    /* in januari 1970 ligt 0 binnen dertig dagen, en een eindtijd ervoor ook */
    zetDatum('1970-01-10T00:00:00');
    const nul = klaarPost(BEGON - DAG, 0), ervoor = klaarPost(BEGON - 2 * DAG, -1);
    const b = nieuwKind({ opslag: metKlaar(maakOpslag(), [ervoor, nul]) });
    check('met de klok in januari 1970: 0 wel, een milliseconde ervoor niet', JSON.stringify(klaarGelezen(b)) === JSON.stringify([nul]));
  });

  await regel('[4.8] zonder server opent "Ik typ woorden" niet alsof alles goed is: de app zegt het meteen', async function (check) {
    const a = nieuwKind();
    const echt = fetch;
    fetch = function () { return Promise.reject(new TypeError('Load failed')); };
    try {
      a.ev('mpWordFlow()');
      await wacht(200);
    } finally { fetch = echt; }
    check('geen woordvenster, wel de zin', !/Samen spelen op afstand/.test(a.scherm()) && /De server doet even niet mee/.test(toastTekst(a)));
  });

  await regel('[4.8] twee snelle tikken op "Ik typ woorden" openen één venster', async function (check) {
    const a = nieuwKind();
    a.tik('tabVrienden');
    await wacht(500);
    a.tik('vrWoord');
    a.tik('vrWoord');
    await wacht(2000);
    check('testopzet: het woordvenster', /Samen spelen op afstand/.test(a.scherm()));
    tikTekst(a, 'Terug');
    await wacht(1000);
    check('na Terug staat er geen tweede venster', !a.open());
  });

  await regel('[4.1] de zin dat een potje met hetzelfde kind vandaag 15 XP geeft, staat vanaf het vierde potje in de strook en niet op de kaart; ervoor nergens', async function (check) {
    const zin = /Jullie speelden vandaag al veel samen! Nu krijg je voor potjes met Daan nog 15 XP per potje\./;
    for (const al of [2, 3]) {
      const a = nieuwKind();
      a.ev('ensureDay(); P.day.vriend = { "naam:Daan": ' + al + ' }; saveP();');
      a.ev('MP = { room: "kamer-test-1", seat: "stoel-test-1", host: true, myColor: "w", gameNo: 1, revMine: false, revTheirs: false, ' +
        'peerName: "Daan", open: false, weg: false, gameId: "potje-test-1", peerOn: true }; mpBeginGame(); var S = session.S; ' +
        'for (var i = 0; i < 24; i++) { var ms = legalMoves(S); makeMove(S, ms[i % ms.length]); } endGame({ over: true, result: "b", reason: "mat" });');
      await wacht();
      const kaart = tekstVan(a, 'eindkaart'), strook = tekstVan(a, 'bubble');
      if (al === 2) check('het derde potje: 30 XP, en de zin nergens', /\+30 XP/.test(kaart) && !zin.test(kaart) && !zin.test(strook));
      else check('het vierde potje: 15 XP op de kaart, de zin in de strook en niet op de kaart', /\+15 XP/.test(kaart) && zin.test(strook) && !zin.test(kaart));
    }
  });

  await regel('[4.1] op de XP-regel van een eindkaart staat tussen een getal en XP een harde spatie, zodat de regel daar niet breekt', async function (check) {
    const a = nieuwKind();
    a.ev('setPref("weekGoal", { kind: "vriend", n: 1 })');
    a.ev('MP = { room: "kamer-test-1", seat: "stoel-test-1", host: true, myColor: "w", gameNo: 1, revMine: false, revTheirs: false, ' +
      'peerName: "Daan", open: false, weg: false, gameId: "potje-test-1", peerOn: true }; mpBeginGame(); var S = session.S; ' +
      'for (var i = 0; i < 24; i++) { var ms = legalMoves(S); makeMove(S, ms[i % ms.length]); } endGame({ over: true, result: "b", reason: "mat" });');
    await wacht();
    const vriend = a.get('document.getElementById("eindkaart").innerHTML');
    check('testopzet: de kaart van een potje tussen kinderen met het weekdoel', /\+30 XP\. Je weekdoel is gehaald: \+60 XP!/.test(vriend));
    check('op die kaart geen gewone spatie tussen een getal en XP', !/\d XP/.test(vriend));
    const b = nieuwKind();
    b.ev('MP = null; startGame(1); endGame({ over: true, result: "w", reason: "mat" });');
    await wacht(3000);
    const turbo = b.get('document.getElementById("eindkaart").innerHTML');
    check('testopzet: de kaart tegen Turbo met XP', /class="ek-xp"/.test(turbo));
    check('op de kaart tegen Turbo ook niet', !/\d XP/.test(turbo) && /\d XP/.test(turbo));
  });

  await regel('[1.3] Revanche na afloop begint meteen een nieuw potje, zonder vraag', async function (check) {
    const a = nieuwKind({ opslag: opslagMetPotje(1, ['e2e4', 'f7f6', 'd2d4', 'g7g5']) });
    a.tik('verderKaart');
    await wacht();
    await zetEnWacht(a, 'd1h5');
    check('het potje is uit (mat)', a.get('!!(session && session.over)'));
    tikTekst(a, 'Revanche');
    await wacht();
    check('nieuw potje zonder vraag', !a.open() && opSpeelscherm(a) && a.fen() === START_FEN_O);
  });

  await regel('[1.4] opgeven, mat en een aangenomen remise halen het bewaarde potje weg', async function (check) {
    const a = nieuwKind();
    await startPotje(a, 1);
    await zetEnWacht(a, 'e2e4');
    check('eerst bewaard', !!opgeslagen(a, POTJE));
    await geefOp(a);
    check('weg na opgeven', opgeslagen(a, POTJE) === null);
    const b = nieuwKind({ opslag: opslagMetPotje(1, ['e2e4', 'f7f6', 'd2d4', 'g7g5']) });
    b.tik('verderKaart');
    await wacht();
    await zetEnWacht(b, 'd1h5');
    check('weg na mat', b.get('!!(session && session.over)') && opgeslagen(b, POTJE) === null);
    const c = nieuwKind({ opslag: opslagMetPotje(1, TWINTIG) });
    c.tik('verderKaart');
    await wacht();
    await biedRemise(c);
    check('weg na een aangenomen remise', c.get('!!(session && session.over)') && opgeslagen(c, POTJE) === null);
  });

  await regel('[1.4] Alles wissen noemt het potje dat bezig is en haalt het weg', async function (check) {
    const a = nieuwKind({ opslag: opslagMetPotje(1, ['e2e4', 'e7e5']) });
    a.tik('setBtn');
    await wacht();
    a.tik('setReset');
    await wacht();
    check('de vraag noemt het potje dat bezig is', a.ziet('potje dat bezig is'));
    a.tik('rstGo');
    await wacht();
    check('het potje is weg', opgeslagen(a, POTJE) === null);
  });

  await regel('[1.4] Alles wissen midden in een potje of een rondje: daarna loopt er niets meer van door', async function (check) {
    const a = nieuwKind();
    await startPotje(a, 1);
    await zetEnWacht(a, 'e2e4');
    check('testopzet: het potje staat bewaard', !!opgeslagen(a, POTJE));
    /* Instellingen staat niet op het speelscherm: eerst Pauze, dan thuis Alles wissen */
    a.tik('backBtn');
    await wacht();
    a.tik('setBtn');
    await wacht();
    a.tik('setReset');
    await wacht();
    a.tik('rstGo');
    await wacht(3000);
    check('geen potje meer bezig en niet meer op het speelscherm', a.get('session') === null && !opSpeelscherm(a));
    check('en er komt niets terug in de opslag', opgeslagen(a, POTJE) === null);
    const b = nieuwKind();
    await startOefening(b, 'scan');
    await scanGoed(b);
    check('testopzet: het rondje staat bewaard', !!opgeslagen(b, RONDJES));
    /* tijdens een rondje staat Instellingen niet op het speelscherm: eerst Pauze, dan thuis Alles wissen */
    b.tik('backBtn');
    await wacht();
    b.tik('setBtn');
    await wacht();
    b.tik('setReset');
    await wacht();
    b.tik('rstGo');
    await wacht(3000);
    check('en het bewaarde rondje is weg', b.get('session') === null && opgeslagen(b, RONDJES) === null);
  });

  await regel('[1.4] niets anders haalt het bewaarde potje weg', async function (check) {
    const a = nieuwKind();
    await startPotje(a, 1);
    await zetEnWacht(a, 'e2e4');
    const zetten = JSON.stringify(turboPotje(a, 1) && turboPotje(a, 1).moves);
    a.tik('backBtn');
    await wacht();
    a.tik('tabIk');
    a.tik('tabVrienden');
    a.tik('tabSpelen');
    await startOefening(a, 'scan');
    a.tik('backBtn');
    await wacht();
    const b = herlaad(a);
    await wacht();
    check('na Pauze, tabs, een rondje en herladen staat het er nog', !!turboPotje(b, 1) &&
      JSON.stringify(turboPotje(b, 1).moves) === zetten && zetten !== 'null');
  });

  const onleesbaar = [
    ['kapotte tekst', 'kapot{'],
    ['een onbekende versie', JSON.stringify({ v: 9, level: 1, moves: ['e2e4'], tips: 3 })],
    ['een zet die niet kan', JSON.stringify({ v: 1, level: 1, moves: ['e2e4', 'e2e4'], tips: 3, drawAsked: null, started: 1, updated: 1 })]
  ];
  for (const geval of onleesbaar) {
    await regel('[1.5] een potje dat niet te lezen is (' + geval[0] + ') wordt getoond, niet weggegooid', async function (check) {
      const o = maakOpslag();
      o.setItem(POTJE, geval[1]);
      const a = nieuwKind({ opslag: o });
      await wacht();
      check('de Verder-kaart zegt het', zichtbaar(a, 'verder') && tekstVan(a, 'verder').indexOf('kan ik niet meer openen') >= 0);
      const b = herlaad(a);
      await wacht();
      check('na herladen staat het er nog, onveranderd', b.opslag.getItem(POTJE) === geval[1]);
      tikTekst(b, 'Weghalen');
      await wacht();
      check('pas "Weghalen" haalt het weg', b.opslag.getItem(POTJE) === null);
    });
  }

  /* een rondje is een telling: de sterren staan al in het profiel, dus weghalen kost niets */
  await regel('[1.5] een rondje onder de openingsles bestaat niet: het gaat stil weg', async function (check) {
    const o = maakOpslag();
    o.setItem(RONDJES, JSON.stringify({ opening: { round: 2, earned: 3 } }));
    const a = nieuwKind({ opslag: o });
    await wacht();
    check('geen Verder-kaart voor een les', !/Verder:/.test(tekstVan(a, 'verder')));
    check('en het record is weg', opgeslagen(a, RONDJES) === null);
  });

  await regel('[1.5] een potje dat niet te lezen is: een nieuw potje haalt het weg', async function (check) {
    const a = nieuwKind({ opslag: opslagMetPotje(1, ['e2e4', 'e7e2']) });
    await wacht();
    check('testopzet: de kaart zegt dat het niet open kan', /kan ik niet meer openen/.test(tekstVan(a, 'verder')));
    await startPotje(a, 2);
    check('een nieuw potje, zonder vraag', opSpeelscherm(a) && !a.open() && a.get('session.level') === 2);
    check('een nieuw potje op een ander niveau laat het kapotte potje staan', /e7e2/.test(a.opslag.getItem(POTJE) || ''));
    a.tik('backBtn');
    await wacht();
    await startPotje(a, 1);
    check('een nieuw potje op zijn eigen niveau haalt het weg', opSpeelscherm(a) && a.get('session.level') === 1 && opgeslagen(a, POTJE) === null);
  });

  await regel('[1.5] rondjes die niet te lezen zijn (kapotte tekst) worden stil weggehaald, en het rondje begint opnieuw', async function (check) {
    const o = maakOpslag();
    o.setItem(RONDJES, 'kapot{');
    const a = nieuwKind({ opslag: o });
    await wacht();
    check('geen venster en geen melding', !a.open() && toastTekst(a) === '');
    check('niets op de Verder-kaart', !/kan ik niet|Verder: |Opdracht \d van 5/.test(tekstVan(a, 'verder')));
    await startOefening(a, 'scan');
    check('Speurogen begint bij opdracht 1', opSpeelscherm(a) && /\b1 van 5/.test(tekstVan(a, 'roundChip')));
    check('de kapotte tekst is weg', a.opslag.getItem(RONDJES) !== 'kapot{');
  });

  await regel('[1.5] een rondje dat niet te lezen is, wordt weggehaald; het rondje ernaast blijft', async function (check) {
    const o = maakOpslag();
    o.setItem(RONDJES, JSON.stringify({ scan: { round: 'drie', earned: null }, best3: { round: 2, earned: 6 } }));
    const a = nieuwKind({ opslag: o });
    await wacht();
    check('geen venster en geen melding', !a.open() && toastTekst(a) === '');
    await startOefening(a, 'scan');
    check('Speurogen begint bij opdracht 1', /\b1 van 5/.test(tekstVan(a, 'roundChip')));
    const r = opgeslagen(a, RONDJES);
    check('het kapotte rondje is weg', !r || !r.scan || typeof r.scan.round === 'number');
    a.tik('backBtn');
    await wacht();
    await startOefening(a, 'best3');
    check('De Beste Zet gaat verder bij opdracht 3, met zijn 6 sterren', /\b3 van 5/.test(tekstVan(a, 'roundChip')) &&
      /\b6\b/.test(tekstVan(a, 'drillStars')));
  });

  await regel('[1.5] een rondje met een verkeerde vorm wordt weggehaald, en daarna wordt er weer bewaard', async function (check) {
    for (const ruw of ['{"scan":{"round":7,"earned":0}}', '{"scan":5}', '[1,2]', '"tekst"']) {
      const o = maakOpslag();
      o.setItem(RONDJES, ruw);
      const a = nieuwKind({ opslag: o });
      await wacht();
      check(ruw + ': niets op de Verder-kaart', !/Verder: |Opdracht \d van 5/.test(tekstVan(a, 'verder')));
      await startOefening(a, 'scan');
      check(ruw + ': Speurogen begint bij opdracht 1', /\b1 van 5/.test(tekstVan(a, 'roundChip')));
      await scanGoed(a);
      const r = opgeslagen(a, RONDJES);
      check(ruw + ': na een antwoord staat het rondje bewaard', !!r && !Array.isArray(r) && !!r.scan && r.scan.round === 1);
    }
  });

  await regel('[1.6] een rondje bewaart telling en sterren, Pauze zegt het, en opnieuw starten gaat verder', async function (check) {
    const a = nieuwKind();
    await startOefening(a, 'scan');
    await rondjeGoed(a, 2);
    a.tik('backBtn');
    await wacht(500);
    check('melding "Bewaard ... opdracht 3"', /Bewaard/.test(toastTekst(a)) && /opdracht 3\b/.test(toastTekst(a)));
    check('er staat een rondje in ' + RONDJES, !!opgeslagen(a, RONDJES));
    const b = herlaad(a);
    await wacht();
    await startOefening(b, 'scan');
    check('verder bij opdracht 3', /\b3 van 5/.test(tekstVan(b, 'roundChip')));
    check('de sterren van het rondje staan er nog (6)', /\b6\b/.test(tekstVan(b, 'drillStars')));
  });

  await regel('[1.6] een rondje dat af is telt als topronde in de week waarin het af is', async function (check) {
    zetDatum('2026-11-15T19:00:00');
    const a = nieuwKind();
    a.ev('setPref("weekGoal", { kind: "top", n: 2, game: "scan" })');
    await startOefening(a, 'scan');
    await rondjeGoed(a, 2);
    a.tik('backBtn');
    await wacht();
    zetDatum('2026-11-16T09:00:00');
    const b = herlaad(a);
    await wacht();
    b.ev('closeModal()');
    await startOefening(b, 'scan');
    await rondjeGoed(b, 3);
    await volgende(b);
    await naarHuis(b);
    check('telt in de nieuwe week: 1 van 2', /1\s*(\/|van)\s*2/.test(wekelijks(b)));
  });

  await regel('[1.6] een rondje is af bij het vijfde antwoord: wie dan weggaat, laat geen opdracht 6 achter', async function (check) {
    const a = nieuwKind();
    a.ev('setPref("weekGoal", { kind: "top", n: 2, game: "scan" })');
    await startOefening(a, 'scan');
    await rondjeGoed(a, 5);
    a.tik('backBtn');
    await wacht();
    thuisVenstersWeg(a);
    check('Pauze zegt dat het rondje klaar is', /Rondje klaar/.test(toastTekst(a)));
    check('er blijft geen rondje staan', opgeslagen(a, RONDJES) === null && !/Verder: |Opdracht \d van 5/.test(tekstVan(a, 'verder')));
    check('de topronde telt meteen', /1\s*(\/|van)\s*2/.test(wekelijks(a)));
    await startOefening(a, 'scan');
    check('een nieuw rondje begint bij opdracht 1', /\b1 van 5/.test(tekstVan(a, 'roundChip')));
  });

  await regel('[1.6] een openingsles bewaart alleen de sterren en zegt dat', async function (check) {
    const a = nieuwKind();
    await startOefening(a, 'opening');
    const pad = a.el('modalBox').querySelectorAll('[data-pad]')[0];
    if (pad) tikEl(a, pad, 'een openingspad');
    await wacht();
    check('in de les', opSpeelscherm(a));
    a.tik('backBtn');
    await wacht(500);
    check('melding over de sterren en de les', /sterren zijn bewaard/.test(toastTekst(a)) &&
      /De les begint de volgende keer opnieuw/.test(toastTekst(a)));
  });

  await regel('[1.7] een bewaard potje staat op de Verder-kaart, één tik speelt verder', async function (check) {
    const zetten = ['e2e4', 'e7e5', 'g1f3', 'b8c6'];
    const a = nieuwKind({ opslag: opslagMetPotje(2, zetten) });
    await wacht();
    check('de kaart staat er en noemt Turbo en de zet', zichtbaar(a, 'verder') && /Turbo/.test(tekstVan(a, 'verder')) &&
      /Zet 3\b/.test(tekstVan(a, 'verder')));
    a.tik('verderKaart');
    await wacht();
    check('één tik: verder in dezelfde stand', opSpeelscherm(a) && a.fen() === toFEN(naSpelen(zetten)));
  });

  await regel('[1.7] met een potje zegt een regel dat het op dit apparaat blijft', async function (check) {
    const a = nieuwKind({ opslag: opslagMetPotje(1, ['e2e4', 'e7e5']) });
    await wacht();
    check('"blijft staan op deze ..."', /blijft staan op (deze|dit) /.test(tekstVan(a, 'verder')));
  });

  await regel('[1.7] alleen een rondje: de kaart noemt het rondje en gaat verder bij die opdracht', async function (check) {
    const a = nieuwKind();
    check('zonder iets bezig geen "Verder:"', tekstVan(a, 'verder').indexOf('Verder:') < 0);
    await startOefening(a, 'scan');
    await rondjeGoed(a, 2);
    a.tik('backBtn');
    await wacht();
    check('het rondje op de kaart', zichtbaar(a, 'verder') && /Speurogen/.test(tekstVan(a, 'verder')) &&
      /Opdracht 3 van 5/i.test(tekstVan(a, 'verder')));
    a.tik('verderKaart');
    await wacht();
    check('verder bij opdracht 3', opSpeelscherm(a) && /\b3 van 5/.test(tekstVan(a, 'roundChip')));
  });

  await regel('[1.7] een potje en een rondje: het potje eerst, het rondje als "Ook nog"', async function (check) {
    const a = nieuwKind();
    await startOefening(a, 'scan');
    await rondjeGoed(a, 1);
    a.tik('backBtn');
    await wacht();
    await startPotje(a, 1);
    await zetEnWacht(a, 'e2e4');
    a.tik('backBtn');
    await wacht();
    const t = tekstVan(a, 'verder');
    check('het potje vooraan', t.indexOf('Turbo') >= 0 && t.indexOf('Turbo') < t.indexOf('Ook nog'));
    check('het rondje als "Ook nog"', /Ook nog[^]*Speurogen/.test(t));
  });

  await regel('[1.8] elke plek begint bovenaan', async function (check) {
    const a = nieuwKind();
    const bovenaan = function () { const s = __scrolls.slice(); __scrolls.length = 0; return s.some(function (x) { return x.top === 0; }); };
    __scrolls.length = 0;
    await startPotje(a, 1);
    check('een potje', bovenaan());
    a.tik('backBtn');
    await wacht();
    check('terug op Spelen', bovenaan());
    await startOefening(a, 'scan');
    check('een rondje', bovenaan());
    a.tik('backBtn');
    await wacht();
    a.tik('tabIk');
    check('een tab', bovenaan());
  });

  /* wat een verlaten opdracht nog had klaarstaan, mag het nieuwe potje niet raken */
  async function nieuwPotjeIsSchoon(check, a) {
    /* meteen een nieuw potje, voordat de keten van de opdracht afloopt */
    if (heeftKlik(a, 'spelTurbo')) a.tik('spelTurbo'); else a.ev('startGameFlow()');
    const knop = a.el('modalBox').querySelectorAll('[data-lvl="1"]')[0];
    if (knop) { tikEl(a, knop, 'niveau 1'); a.tik('kiesGo'); }
    await wacht();
    check('het nieuwe potje begint in de beginstand', a.fen() === START_FEN_O);
    check('jij bent aan zet', a.get('session && session.S.turn') === 'w' && a.get('session.kind') === 'game');
    const gelukt = zet(a, 'e2e4');
    await wacht();
    check('de eerste zet gaat', gelukt && a.get('session.S.hist.length') === 2 && a.get('session.S.turn') === 'w');
  }

  await regel('[1.9] een mat in twee verlaten na de eerste zet raakt het nieuwe potje niet', async function (check) {
    const a = nieuwKind();
    await startOefening(a, 'trucs');
    zetOpdracht(a, 'k7/8/2K5/8/8/8/8/7R w - - 0 1', 'mat2', ['c6b6']);
    zet(a, 'c6b6');
    a.tik('backBtn');
    await nieuwPotjeIsSchoon(check, a);
  });

  await regel('[1.9] De Beste Zet verlaten na een foute keus raakt het nieuwe potje niet', async function (check) {
    const a = nieuwKind();
    await startOefening(a, 'best3');
    const fout = a.get('session.task.options.findIndex(function (o) { return o !== session.task.best; })');
    const knop = a.el('optionsBox').querySelectorAll('.opt[data-i="' + fout + '"]')[0];
    check('de opties zijn aan te tikken', !!knop);
    if (knop) tikEl(a, knop, 'een foute optie');
    tikTekst(a, 'Deze kies ik');
    drainTimers(400, 50);
    a.tik('backBtn');
    await nieuwPotjeIsSchoon(check, a);
  });

  await regel('[1.9] Koning ontsnapt verlaten na een foute zet raakt het nieuwe potje niet', async function (check) {
    const a = nieuwKind();
    await startOefening(a, 'koning');
    zetOpdracht(a, '1r4k1/8/8/8/8/8/r6P/6K1 w - - 0 1', 'mat1', ['h2h3', 'h2h4']);
    zet(a, 'g1f1');
    a.tik('backBtn');
    await nieuwPotjeIsSchoon(check, a);
  });

  await regel('[1.10] in een mat in twee gaat de tweede zet met tikken', async function (check) {
    const a = nieuwKind();
    await startOefening(a, 'trucs');
    zetOpdracht(a, 'k7/8/2K5/8/8/8/8/7R w - - 0 1', 'mat2', ['c6b6']);
    const voor = a.get('session.earned');
    zet(a, 'c6b6');
    await wacht();
    check('Turbo heeft geantwoord, jij geeft mat', a.get('session.S.hist.length') === 2);
    const matzet = a.get('(function () { var S = session.S; var m = legalMoves(S).find(function (x) { makeMove(S, x); var mat = gameStatus(S).reason === "mat"; unmakeMove(S); return mat; }); return m ? moveKey(m) : null; })()');
    zet(a, matzet);
    await wacht();
    check('de matzet met tikken telt: mat en drie sterren', a.get('gameStatus(session.S).reason') === 'mat' &&
      a.get('session.earned') - voor === 3);
  });

  /* Koning ontsnapt: een foute zet waarop Turbo niet mat geeft en niets slaat,
     zodat de app zijn antwoord moet benoemen */
  function fouteZetZonderMat(fen, antwoorden) {
    const S = parseFEN(fen);
    for (const m of legalMoves(S)) {
      if (antwoorden.indexOf(moveKey(m)) >= 0) continue;
      makeMove(S, m);
      const reply = rootScores(S, 2)[0];
      let goed = false;
      if (reply) {
        const cap = !!S.board[reply.m.to];
        makeMove(S, reply.m);
        goed = !gameStatus(S).over && !cap;
        unmakeMove(S);
      }
      unmakeMove(S);
      if (goed) return moveKey(m);
    }
    return null;
  }
  /* de toren op a1 hangt (loper c3); veilig zijn de torenzetten die de loper niet raakt */
  const STUK_FEN = '6k1/8/8/8/8/2b5/6P1/R5K1 w - - 0 1';
  const STUK_REDDING = ['a1a2', 'a1a3', 'a1a4', 'a1a6', 'a1a7', 'a1a8', 'a1b1', 'a1c1', 'a1d1', 'a1f1'];
  const schaakTaak = KONING_POOL.find(function (x) { return x.type === 'schaak' && fouteZetZonderMat(x.fen, x.answers); });
  const matTaak = KONING_POOL.find(function (x) { return x.type === 'mat1'; });
  /* het laatste veld: deze vorm bevriest vandaag al niet, dus de regel staat voor hem als gebouwd */
  const koningGevallen = [
    /* hier noemt de app Turbo's zet nadat hij al gespeeld is */
    ['een schaak-opdracht, Turbo antwoordt rustig', 'schaak', schaakTaak.fen, schaakTaak.answers, fouteZetZonderMat(schaakTaak.fen, schaakTaak.answers), null, false],
    ['een matdreiging, Turbo geeft mat', 'mat1', matTaak.fen, matTaak.answers,
      moveKey(legalMoves(parseFEN(matTaak.fen)).find(function (m) { return matTaak.answers.indexOf(moveKey(m)) < 0; })), null, true],
    ['een hangend stuk, Turbo slaat', 'stuk', STUK_FEN, STUK_REDDING, 'g1h1', '{ hang: threatDetails(S)[0] }', true]
  ];
  /* de tekst die het kind bij de opdracht leest, waar die in deze bouw ook staat */
  const uitleg = function (a) {
    return ['bubble', 'strook', 'onder'].filter(function (id) { return zichtbaar(a, id); }).map(function (id) { return tekstVan(a, id); }).join(' ').trim();
  };
  /* Hier niet de woorden van de uitleg, wel wat er gebeurt: niets bevriest, Turbo's
     antwoord staat op het bord, een uitleg vervangt de openingszin, en de
     opdracht gaat door (nog een poging, of het antwoord staat er). */
  for (const geval of koningGevallen) {
    await regel('[1.11] Koning ontsnapt, ' + geval[0] + ': niets bevriest, Turbo antwoordt op het bord, een uitleg vervangt de openingszin en de opdracht gaat door', async function (check) {
      const a = nieuwKind();
      await startOefening(a, 'koning');
      zetOpdracht(a, geval[2], geval[1], geval[3], geval[5]);
      const opening = uitleg(a), h0 = a.get('session.S.hist.length');
      check('testopzet: er staat een openingszin', opening !== '');
      zet(a, geval[4]);
      const opBord = await zagOoit(function () {
        return a.get('session.S.hist.length') === h0 + 2 && a.get('moveKey(session.S.hist[' + h0 + '].m)') === geval[4];
      }, 5000);
      check('Turbo\'s antwoord staat op het bord', opBord);
      const na = uitleg(a);
      check('een uitleg vervangt de openingszin', na !== '' && na.indexOf(opening) < 0);
      if (a.get('session.phase') === 'puzzle') {
        check('nog een poging gaat met tikken', zet(a, geval[3][0]));
        await wacht();
      }
      check('de opdracht gaat door tot het antwoord', a.get('session.phase') === 'review' && kanTikken(a, 'Volgende'));
    });
  }

  await regel('[1.12] een topronde telt voor het weekdoel toprondes', async function (check) {
    const a = nieuwKind();
    a.ev('setPref("weekGoal", { kind: "top", n: 2, game: "scan" })');
    await startOefening(a, 'scan');
    await rondjeGoed(a, 5);
    await volgende(a);
    await naarHuis(a);
    check('het doel staat op 1 van 2', /1\s*(\/|van)\s*2/.test(wekelijks(a)));
  });

  await regel('[1.12] compat: de toprondes die Lotte al haalde, tellen meteen (1 van 2)', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const dev = '8b5e441a-6545-4b80-9242-b3db318e11af', een = function (n) { const o = {}; o[dev] = n; return o; };
    const doc = { v: 2, epoch: 0,
      cnt: { xp: een(2565), stars: een(230), wins: een(9), 'c.gamesPlayed': een(31), 'c.pat.mat2': een(3),
        'wk.2026-W45.top.trucs': een(1), 'wk.2026-W46.top.trucs': een(1), 'wk.2026-W46.top.scan': een(0) },
      set: { badges: { vlam: true, trucs: true, potje: true, winst: true, sterren: true, speurneus: true } },
      lww: { name: { v: 'Lotte', t: 1791210600353 }, weekGoal: { v: { kind: 'top', n: 2, game: 'trucs' }, t: 1791989040004 },
        theme: { v: 'bos', t: 1794411840002 } },
      max: { best: 44, goal: {} }, friends: {},
      loc: { streak: 0, lastLevel: 2, day: { date: '2026-10-11', winsByLvl: { 1: 1, 2: 0, 3: 0 } }, weekSeen: '2026-W46' } };
    const o = maakOpslag();
    o.setItem('schaakheld1', JSON.stringify(doc));
    const a = maakApparaat('Lotte', { opslag: o, herstart: true });
    await wacht();
    a.ev('closeModal()');
    check('Lotte staat op 1 van 2', /1\s*(\/|van)\s*2/.test(wekelijks(a)));
    check('en verloor niets', a.get('P.xp') === 2565 && a.get('P.stars') === 230 && a.get('Object.keys(P.badges).length') === 6);
  });

  await regel('[1.14] een melding verdwijnt als er een venster opengaat', async function (check) {
    const a = nieuwKind();
    await startPotje(a, 1);
    await zetEnWacht(a, 'e2e4');
    a.tik('backBtn');
    await wacht(100);
    check('eerst een melding', toastTekst(a) !== '');
    a.tik('setBtn');
    await wacht(100);
    check('weg zodra het venster open is', a.open() && toastTekst(a) === '');
  });

  /* thuis eerst het level en dan de trofeeën; de melding van Pauze wacht tot het laatste venster dicht is */
  await regel('[1.14] na Pauze komt de melding pas als de vensters voor een level en trofeeën dicht zijn', async function (check) {
    const a = nieuwKind();
    a.ev('bump("xp", 140); bump("stars", 99); bump("c.perfectScans", 9)');
    await startOefening(a, 'scan');
    await scanGoed(a);
    check('testopzet: level Paard, Sterrenregen en Superspeurneus wachten', a.get('levelIdx(P.xp)') === 1 &&
      a.get('!!P.badges.sterren && !!P.badges.speurneus'));
    a.tik('backBtn');
    await wacht();
    check('eerst het level, zonder melding', a.ziet('Level omhoog') && toastTekst(a) === '');
    a.tik('lvlOk');
    check('dan de trofeeën samen, zonder melding', a.ziet('Trofeeën verdiend!') && /Sterrenregen/.test(zonderZacht(a.scherm())) &&
      /Superspeurneus/.test(zonderZacht(a.scherm())) && /Je verdiende ze tijdens het spelen\./.test(a.scherm()) && toastTekst(a) === '');
    tikTekst(a, 'Super');
    check('daarna de melding van Pauze', !a.open() && /Bewaard/.test(toastTekst(a)));
  });

  /* ================= [7.15.x] de stellingen van de gemarkeerde zetten, in een voorraad op het apparaat ================= */

  const VOORRAAD = 'schaakheld-herkansing', VOORRAAD_DAG = '2026-12-20';
  const voorraadGelezen = function (a) { return JSON.parse(a.get('JSON.stringify(leesHerkansing())')); };
  const voorraadLijst = function (a) { const d = opgeslagen(a, VOORRAAD); return d && Array.isArray(d.stellingen) ? d.stellingen : []; };
  const metVoorraad = function (o, stellingen) { o.setItem(VOORRAAD, JSON.stringify({ v: 1, stellingen: stellingen })); return o; };
  /* Turbo zet een stuk waar het kind het kan slaan, en het kind laat het liggen: een paard (halve zet 4), een loper (10), de
     dame (14) en nog eens de dame (20). Naar de kosten zijn dat de lessen 3, 4, 2 en 1; de andere zetten zijn geen les. */
  const LIGGEN = ['d2d4', 'b8c6', 'a2a3', 'c6e5', 'h2h3', 'e5c6', 'g2g3', 'e7e6', 'f1g2', 'f8c5', 'g1f3', 'c5f8',
    'b2b3', 'd8g5', 'a3a4', 'g5d8', 'b1c3', 'h7h5', 'c3b5', 'd8g5', 'a4a5', 'g5d8'];
  /* na 1.e4 a6 2.e5 d5 kan de pion op e5 en passant slaan op d6, en de dame naar g4 laat zich slaan (halve zet 4) */
  const EP_ZETTEN = ['e2e4', 'a7a6', 'e4e5', 'd7d5', 'd1g4', 'a6a5', 'g4d1', 'h7h6', 'g1f3', 'a8a6', 'b1c3', 'a6a8', 'f1e2', 'h6h5',
    'e1g1', 'a8a6', 'd2d3', 'a6a8', 'c1d2', 'a8a6'];
  const EP_STELLING = 'rnbqkbnr/1pp1pppp/p7/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6';
  const kostGemeten = {};
  const kostIn = function (zetten, p) {
    const k = zetten.slice(0, p + 1).join(' ');
    return kostGemeten[k] || (kostGemeten[k] = verwachteKost(zetten.slice(0, p), zetten[p]));
  };
  const lesKost = function (zetten, p) { const k = kostIn(zetten, p); return lessonCost(k.s, k.e).cost; };
  /* een bewaard potje op stap 14 met de eerste n halve zetten, en de kosten van deze zetten van het kind */
  const voorraadOpslag = function (p, o) {
    const kosten = {};
    p.plies.forEach(function (x) { kosten[x] = kostIn(p.zetten, x); });
    return opslagOpStap(14, p.zetten.slice(0, p.n), { maat: 1, kosten: kosten }, o);
  };
  /* merk: de gemarkeerde zetten, de duurste eerst */
  const DRIE = { zetten: LIGGEN, n: 20, plies: [2, 4, 10, 14], merk: [14, 4, 10] };
  const VIER = { zetten: LIGGEN, n: 22, plies: [2, 4, 10, 14, 20], lessen: [20, 14, 4, 10], merk: [20, 14, 4] };
  const EEN = { zetten: EP_ZETTEN, n: 20, plies: [2, 4], merk: [4] };
  const GEEN = { zetten: LIGGEN, n: 20, plies: [2], merk: [] };
  /* het kind opent het bewaarde potje en geeft op */
  const voorraadEinde = async function (o) {
    const a = await opentPotje(o), geladen = a.get('!!session && session.kind === "game" && !session.over');
    await geefOp(a);
    await wacht(2000);
    return { a: a, geladen: geladen, over: a.get('!!(session && session.over)'), kaart: zichtbaar(a, 'eindkaart'), d: opgeslagen(a, VOORRAAD) };
  };
  const potjeEinde = function (p, o) { return voorraadEinde(voorraadOpslag(p, o)); };
  /* de stelling die halve zet x van dit potje in de voorraad zet */
  const verwachtePost = function (zetten, x, extra) {
    const k = kostIn(zetten, x);
    return Object.assign({ fen: positionKey(naSpelen(zetten.slice(0, x))), zet: zetten[x], best: k.b, punten: k.punten.verschil, fase: 1, dag: VOORRAAD_DAG },
      extra || {});
  };
  const verwachtVan = function (p) { return p.merk.map(function (x) { return verwachtePost(p.zetten, x); }); };
  /* de zetten die een les zijn, zijn precies die van lessen (anders merk), en hun kosten lopen af */
  const lessenKloppen = function (p) {
    const lessen = p.lessen || p.merk;
    return p.plies.every(function (x) { return (lesKost(p.zetten, x) >= LES_MIN) === lessen.includes(x); }) &&
      lessen.every(function (x, i) { return i === 0 || lesKost(p.zetten, lessen[i - 1]) > lesKost(p.zetten, x); });
  };
  const kostenTekst = function (p) { return p.plies.map(function (x) { return x + ':' + lesKost(p.zetten, x); }).join(' '); };
  /* stellingen die te lezen zijn en in geen potje hierboven staan: die voor de zetten van wit in een rustig potje, met die
     zet als gespeelde zet en de eerste andere zet als beste; fase en dag per plek in de lijst */
  let rustig = null;
  const rustigeVoorraad = function (n, fase, dag) {
    rustig = rustig || rustigePartij(64);
    const S = newGame(), uit = [];
    for (let i = 0; uit.length < n; i++) {
      if (i % 2 === 0) {
        const best = legalMoves(S).map(moveKey).filter(function (k) { return k !== rustig[i]; })[0];
        const j = uit.length;
        uit.push({ fen: positionKey(S), zet: rustig[i], best: best, punten: j % 4 === 3 ? null : j % 5, fase: fase ? fase(j) : 1, dag: dag ? dag(j) : VOORRAAD_DAG });
      }
      makeMove(S, zetIn(S, rustig[i]));
    }
    return uit;
  };
  const fens = function (lijst) { return lijst.map(function (p) { return p && p.fen; }); };
  /* het bord dat een fen opzet, is het bord na deze zetten: dezelfde stukken, wie aan zet is, de rokade en dezelfde zetten
     (zo telt ook het en-passantveld) */
  const bordVanZetten = function (fen, zetten) {
    const S = parseFEN(fen), T = naSpelen(zetten);
    let zelfde = S.turn === T.turn && JSON.stringify(S.castle) === JSON.stringify(T.castle);
    for (let sq = 0; sq < 128; sq++) if (!(sq & 0x88) && (S.board[sq] || null) !== (T.board[sq] || null)) zelfde = false;
    return zelfde && legalMoves(S).map(moveKey).sort().join(' ') === legalMoves(T).map(moveKey).sort().join(' ');
  };

  for (const [wat, p] of [['drie gemarkeerde zetten', DRIE], ['één gemarkeerde zet', EEN]]) {
    await regel('[7.15.1] een potje dat bewaard wordt, met ' + wat + ': de stellingen staan onder ' + VOORRAAD + ', de duurste eerst', async function (check) {
      zetDatum(KLAAR_DATUM);
      check('testopzet: de gemarkeerde zetten zijn de lessen, de duurste eerst (' + kostenTekst(p) + ')', lessenKloppen(p));
      const r = await potjeEinde(p);
      check('testopzet: het potje laadde en is uit, met de eindkaart, en staat bij de afgelopen potjes', r.geladen && r.over && r.kaart && klaarLijst(r.a).length === 1);
      check('in de vorm {v: 1, stellingen} (' + JSON.stringify(r.d) + ')', !!r.d && JSON.stringify(Object.keys(r.d).sort()) === '["stellingen","v"]' && r.d.v === 1);
      check('de stellingen van de gemarkeerde zetten, de duurste eerst (' + JSON.stringify(fens(voorraadLijst(r.a))) + ')',
        vastJSON(voorraadLijst(r.a)) === vastJSON(verwachtVan(p)));
      check('zo gelezen', vastJSON(voorraadGelezen(r.a)) === vastJSON(verwachtVan(p)));
    });
  }
  await regel('[7.15.1] Turbo zet mat: de laatste zet van het kind kreeg zijn kosten in de beurt van Turbo, is gemarkeerd, en staat in de voorraad zonder punten', async function (check) {
    zetDatum(KLAAR_DATUM);
    const e = KLAAR_EINDES[1], zetten = e.zetten.concat(['g2g4']);
    check('testopzet: het einde van Turbo', e.soort === 'Turbo zet mat');
    check('testopzet: g2g4 is een les (' + lesKost(zetten, 2) + '), f2f3 niet (' + lesKost(zetten, 0) + ')', lesKost(zetten, 2) >= LES_MIN && lesKost(zetten, 0) < LES_MIN);
    const r = await klaarEinde(klaarOpslag(e), e), lijst = voorraadLijst(r.a);
    check('testopzet: uit, met de eindkaart', r.over && r.kaart);
    check('één stelling, die van g2g4 (' + JSON.stringify(lijst) + ')', vastJSON(lijst) === vastJSON([verwachtePost(zetten, 2)]));
    check('zonder punten: de lijn eindigt in mat', lijst.length === 1 && lijst[0].punten === null && Object.prototype.hasOwnProperty.call(lijst[0], 'punten'));
  });
  for (const met of [false, true]) {
    await regel('[7.15.1] een potje dat bewaard wordt zonder gemarkeerde zet, ' + (met ? 'met' : 'zonder') + ' een voorraad: niets geschreven', async function (check) {
      zetDatum(KLAAR_DATUM);
      check('testopzet: geen les (' + kostenTekst(GEEN) + ')', lessenKloppen(GEEN));
      const oud = met ? rustigeVoorraad(3) : [], o = voorraadOpslag(GEEN);
      /* met een stelling die niet te lezen is erbij: een einde dat schrijft, zou haar weghalen */
      if (met) metVoorraad(o, oud.concat([{ fen: 'kapot', zet: 'e2e4', best: 'd2d4', punten: 1, fase: 1, dag: VOORRAAD_DAG }]));
      const ruw = o.getItem(VOORRAAD), r = await voorraadEinde(o);
      check('testopzet: uit, met de eindkaart, en bij de afgelopen potjes', r.over && r.kaart && klaarLijst(r.a).length === 1);
      check('de voorraad letter voor letter', r.a.opslag.getItem(VOORRAAD) === ruw);
      check('gelezen wordt wat er stond', vastJSON(voorraadGelezen(r.a)) === vastJSON(oud));
    });
  }
  await regel('[7.15.1] een stelling gaat in de voorraad zonder zoektocht: alleen met wat de kosten van het potje al hebben', async function (check) {
    zetDatum(KLAAR_DATUM);
    const a = await opentPotje(voorraadOpslag(DRIE));
    a.ev('bewaarHerkansing = (function (echt) { return function (st) { var n = nodesSearched(); echt(st); document.__voorraadKnopen = nodesSearched() - n; }; })(bewaarHerkansing)');
    await geefOp(a);
    await wacht(2000);
    check('testopzet: uit, met drie stellingen in de voorraad', a.get('!!(session && session.over)') && voorraadLijst(a).length === 3);
    check('geen positie gezocht (' + a.doc.__voorraadKnopen + ')', a.doc.__voorraadKnopen === 0);
  });
  await regel('[7.15.1] twee gemarkeerde zetten in dezelfde stelling geven één stelling in de voorraad', async function (check) {
    zetDatum(KLAAR_DATUM);
    /* Turbo zet zijn paard twee keer naar e5, waar het kind het kan slaan, en het kind laat het twee keer liggen */
    const zetten = ['d2d4', 'b8c6', 'a2a3', 'c6e5', 'g1h3', 'e5c6', 'h3g1', 'c6e5', 'g1h3', 'e5c6', 'b1c3', 'a7a6', 'e2e3', 'h7h6',
      'f1d3', 'a8a7', 'e1g1', 'a7a8', 'c1d2', 'a8a7'];
    const p = { zetten: zetten, n: 20, plies: [2, 4, 6, 8], merk: [4] };
    check('testopzet: halve zet 4 en 8 zijn even dure lessen in dezelfde stelling, 2 en 6 geen les (' + kostenTekst(p) + ')',
      lesKost(zetten, 4) >= LES_MIN && lesKost(zetten, 4) === lesKost(zetten, 8) && lesKost(zetten, 2) < LES_MIN && lesKost(zetten, 6) < LES_MIN &&
      verwachtePost(zetten, 4).fen === verwachtePost(zetten, 8).fen);
    const r = await potjeEinde(p);
    check('testopzet: uit', r.over && r.kaart);
    check('één stelling, die van de eerste van de rangorde (' + JSON.stringify(voorraadLijst(r.a)) + ')', vastJSON(voorraadLijst(r.a)) === vastJSON(verwachtVan(p)));
  });
  await regel('[7.15.1] twee verschillende gemarkeerde zetten in dezelfde stelling: de duurste telt', async function (check) {
    zetDatum(KLAAR_DATUM);
    /* Turbo zet zijn paard twee keer naar e5; het kind laat het liggen, eerst met Ph3, dan met h3 */
    const zetten = ['d2d4', 'b8c6', 'a2a3', 'c6e5', 'g1h3', 'e5c6', 'h3g1', 'c6e5', 'h2h3', 'e5c6', 'b1c3', 'a7a6', 'e2e3', 'h7h6',
      'f1d3', 'a8a7', 'g1f3', 'a7a8', 'c1d2', 'a8a7'];
    const p = { zetten: zetten, n: 20, plies: [2, 4, 6, 8], merk: [8] };
    check('testopzet: halve zet 4 en 8 zijn lessen in dezelfde stelling met een andere zet, 8 de duurste, 2 en 6 geen les (' + kostenTekst(p) + ')',
      lesKost(zetten, 4) >= LES_MIN && lesKost(zetten, 8) > lesKost(zetten, 4) && lesKost(zetten, 2) < LES_MIN && lesKost(zetten, 6) < LES_MIN &&
      verwachtePost(zetten, 4).fen === verwachtePost(zetten, 8).fen && vastJSON(verwachtePost(zetten, 4)) !== vastJSON(verwachtePost(zetten, 8)));
    const r = await potjeEinde(p);
    check('testopzet: uit', r.over && r.kaart);
    check('één stelling, die van halve zet 8 (' + JSON.stringify(voorraadLijst(r.a)) + ')', vastJSON(voorraadLijst(r.a)) === vastJSON(verwachtVan(p)));
  });
  await regel('[7.15.1] met vier gemarkeerde zetten alleen de eerste drie van de rangorde: de duurste, niet de eerste', async function (check) {
    zetDatum(KLAAR_DATUM);
    check('testopzet: vier lessen, op volgorde van de kosten 20, 14, 4 en 10 (' + kostenTekst(VIER) + ')', lessenKloppen(VIER));
    const r = await potjeEinde(VIER), lijst = voorraadLijst(r.a);
    check('testopzet: uit, met de eindkaart', r.over && r.kaart);
    check('de stellingen van halve zet 20, 14 en 4, niet die van 10 (' + JSON.stringify(lijst.map(function (x) { return x.zet; })) + ')',
      vastJSON(lijst) === vastJSON(verwachtVan(VIER)));
  });

  for (const [wat, p] of [['drie', DRIE], ['één', EEN]]) {
    await regel('[7.15.2] elke stelling van een potje met ' + wat + ' heeft precies de afgesproken velden, het bord van het potje voor de zet, en twee zetten die daar kunnen', async function (check) {
      zetDatum(KLAAR_DATUM);
      const r = await potjeEinde(p), lijst = voorraadLijst(r.a);
      check('testopzet: uit, met ' + p.merk.length + ' stelling(en)', r.over && lijst.length === p.merk.length);
      lijst.forEach(function (s, i) {
        const x = p.merk[i], k = kostIn(p.zetten, x), S = parseFEN(s.fen), zetten = legalMoves(S).map(moveKey);
        check('halve zet ' + x + ': precies fen, zet, best, punten, fase en dag (' + JSON.stringify(Object.keys(s)) + ')',
          JSON.stringify(Object.keys(s).sort()) === '["best","dag","fase","fen","punten","zet"]');
        check('halve zet ' + x + ': de fen heeft bord, wie aan zet is, rokade en en-passantveld (' + s.fen + ')', typeof s.fen === 'string' && s.fen.split(' ').length === 4);
        check('halve zet ' + x + ': het bord is dat van het potje voor de zet', bordVanZetten(s.fen, p.zetten.slice(0, x)));
        check('halve zet ' + x + ': de gespeelde zet (' + s.zet + ') kan, en is die van het potje', zetten.includes(s.zet) && s.zet === p.zetten[x]);
        check('halve zet ' + x + ': de beste zet (' + s.best + ') kan, en is die van de meting', zetten.includes(s.best) && s.best === k.b && s.best !== s.zet);
        check('halve zet ' + x + ': de punten (' + s.punten + ') zijn het verschil van de meting', s.punten === k.punten.verschil && typeof s.punten === 'number');
        check('halve zet ' + x + ': fase 1, vandaag aan de beurt (' + s.fase + ', ' + s.dag + ')', s.fase === 1 && s.dag === VOORRAAD_DAG);
      });
      if (p === EEN) check('het en-passantveld staat erin (' + (lijst[0] && lijst[0].fen) + ')', !!lijst[0] && lijst[0].fen === EP_STELLING);
    });
  }

  await regel('[7.15.3] een stelling die al in de voorraad staat, begint opnieuw: fase 1, vandaag, met de zet en de punten van het nieuwe potje, vooraan en één keer', async function (check) {
    zetDatum(KLAAR_DATUM);
    const nieuw = verwachtVan(DRIE), oud = rustigeVoorraad(5, function (j) { return [1, 2, 3, 2, 1][j]; }, function (j) { return '2026-12-2' + (j + 1); });
    /* de stelling van de dame (halve zet 14) stond er al: op fase 3, later aan de beurt, met een andere zet en andere punten */
    const eerder = Object.assign({}, nieuw[0], { zet: 'h3h4', best: 'c1g5', punten: 1, fase: 3, dag: '2026-12-23' });
    const o = metVoorraad(voorraadOpslag(DRIE), [oud[0], oud[1], eerder, oud[2], oud[3], oud[4]]);
    const a0 = nieuwKind({ opslag: o });
    check('testopzet: de zes stellingen zijn te lezen', voorraadGelezen(a0).length === 6);
    stopApparaat(a0);
    const r = await voorraadEinde(o), lijst = voorraadLijst(r.a);
    check('testopzet: uit', r.over && r.kaart);
    check('de drie nieuwe vooraan, dan de andere vijf op volgorde (' + JSON.stringify(fens(lijst)) + ')', vastJSON(lijst) === vastJSON(nieuw.concat(oud)));
    check('de stelling van de dame één keer', fens(lijst).filter(function (f) { return f === nieuw[0].fen; }).length === 1);
    check('met fase 1, vandaag, de zet a3a4 en de beste zet en punten van het nieuwe potje', !!lijst[0] && lijst[0].fase === 1 && lijst[0].dag === VOORRAAD_DAG &&
      lijst[0].zet === 'a3a4' && lijst[0].best === nieuw[0].best && lijst[0].punten === nieuw[0].punten);
  });
  await regel('[7.15.3] met dertig in de voorraad en de ene stelling van het potje daartussen, gaat er niets af', async function (check) {
    zetDatum(KLAAR_DATUM);
    const nieuw = verwachtVan(EEN)[0], oud = rustigeVoorraad(29, function (j) { return 1 + j % 3; });
    const stock = oud.slice(0, 10).concat([Object.assign({}, nieuw, { zet: 'd2d4', best: 'b1c3', punten: 0, fase: 2, dag: '2026-12-21' })], oud.slice(10));
    const r = await potjeEinde(EEN, metVoorraad(maakOpslag(), stock)), lijst = voorraadLijst(r.a);
    check('testopzet: uit, met dertig stellingen ervoor', r.over && stock.length === 30);
    check('dertig: de stelling van het potje vooraan als nieuw, de andere negenentwintig op volgorde (' + lijst.length + ')',
      vastJSON(lijst) === vastJSON([nieuw].concat(oud)));
  });

  await regel('[7.15.4] met negenentwintig in de voorraad komt er een bij en gaat er niets af', async function (check) {
    zetDatum(KLAAR_DATUM);
    const oud = rustigeVoorraad(29, function (j) { return 1 + j % 3; });
    const r = await potjeEinde(EEN, metVoorraad(maakOpslag(), oud)), lijst = voorraadLijst(r.a);
    check('testopzet: uit', r.over);
    check('dertig: de nieuwe vooraan, dan de andere op volgorde (' + lijst.length + ')', vastJSON(lijst) === vastJSON(verwachtVan(EEN).concat(oud)));
  });
  for (const [wat, fase, weg] of [
    ['op fase 3 staan er twee: die het langst geleden erbij kwam, gaat eraf', function (j) { return j === 5 || j === 20 ? 3 : j === 10 || j === 27 ? 2 : 1; }, 20],
    ['alles staat op fase 1: de oudste gaat eraf', function () { return 1; }, 29],
    ['de oudste staat op fase 1, een nieuwere op fase 2: die gaat eraf', function (j) { return j === 3 ? 2 : 1; }, 3]]) {
    await regel('[7.15.4] met dertig in de voorraad en een nieuwe stelling, gaat er een af: ' + wat, async function (check) {
      zetDatum(KLAAR_DATUM);
      const oud = rustigeVoorraad(30, fase);
      const r = await potjeEinde(EEN, metVoorraad(maakOpslag(), oud)), lijst = voorraadLijst(r.a);
      check('testopzet: uit', r.over);
      check('dertig: de nieuwe vooraan, zonder plek ' + weg + ' (' + lijst.length + ')',
        vastJSON(lijst) === vastJSON(verwachtVan(EEN).concat(oud.filter(function (x, j) { return j !== weg; }))));
    });
  }
  await regel('[7.15.4] met dertig en drie nieuwe gaan er drie af: eerst fase 3 van oud naar nieuw, dan de oudste op fase 2', async function (check) {
    zetDatum(KLAAR_DATUM);
    const oud = rustigeVoorraad(30, function (j) { return j === 3 || j === 17 ? 3 : j === 8 || j === 25 ? 2 : 1; });
    const r = await potjeEinde(DRIE, metVoorraad(maakOpslag(), oud)), lijst = voorraadLijst(r.a);
    check('testopzet: uit', r.over);
    check('dertig: de drie nieuwe vooraan, zonder plek 3, 17 en 25 (' + lijst.length + ')',
      vastJSON(lijst) === vastJSON(verwachtVan(DRIE).concat(oud.filter(function (x, j) { return [3, 17, 25].indexOf(j) < 0; }))));
  });

  for (const met of [false, true]) {
    await regel('[7.15.5] een potje dat niet bewaard wordt (opgeven na zestien halve zetten, met drie lessen), ' + (met ? 'met' : 'zonder') + ' een voorraad: niets erbij', async function (check) {
      zetDatum(KLAAR_DATUM);
      const p = { zetten: LIGGEN, n: 16, plies: [4, 10, 14], merk: [14, 4, 10] }, oud = met ? rustigeVoorraad(2) : [], o = voorraadOpslag(p);
      if (met) metVoorraad(o, oud);
      check('testopzet: drie lessen', lessenKloppen(p));
      const ruw = o.getItem(VOORRAAD), r = await voorraadEinde(o);
      check('testopzet: uit na zestien halve zetten, met de eindkaart, en niet bij de afgelopen potjes', r.over && r.kaart && r.a.get('session.S.hist.length') === 16 &&
        klaarLijst(r.a).length === 0);
      check('de voorraad letter voor letter', r.a.opslag.getItem(VOORRAAD) === ruw);
      check('gelezen wordt wat er stond', vastJSON(voorraadGelezen(r.a)) === vastJSON(oud));
    });
  }

  await regel('[7.15.6] na een herlading staat de voorraad er letter voor letter', async function (check) {
    zetDatum(KLAAR_DATUM);
    const r = await potjeEinde(DRIE, metVoorraad(maakOpslag(), rustigeVoorraad(2)));
    const ruw = r.a.opslag.getItem(VOORRAAD), gelezen = vastJSON(voorraadGelezen(r.a));
    check('testopzet: vijf stellingen', voorraadLijst(r.a).length === 5);
    const b = herlaad(r.a);
    await wacht();
    check('na de herlading letter voor letter in de opslag', b.opslag.getItem(VOORRAAD) === ruw);
    check('en zo gelezen', vastJSON(voorraadGelezen(b)) === gelezen);
  });

  await regel('[7.15.7] Alles wissen haalt de voorraad weg', async function (check) {
    zetDatum(KLAAR_DATUM);
    const r = await potjeEinde(DRIE);
    check('testopzet: drie stellingen', voorraadLijst(r.a).length === 3);
    await naarHuis(r.a);
    r.a.tik('setBtn');
    await wacht();
    r.a.tik('setReset');
    await wacht();
    r.a.tik('rstGo');
    await wacht();
    check('geen voorraad meer', r.a.opslag.getItem(VOORRAAD) === null && voorraadGelezen(r.a).length === 0);
  });

  await regel('[7.15.8] het profiel en wat een sync naar de server stuurt, bevatten niets van de voorraad', async function (check) {
    zetDatum(KLAAR_DATUM);
    const r = await potjeEinde(DRIE), bord = verwachtVan(DRIE)[0].fen.split(' ')[0];
    check('testopzet: de voorraad staat er', voorraadLijst(r.a).length === 3);
    await r.a.ev('ensureAccount()');
    check('testopzet: het profiel gaat naar de server', await r.a.ev('syncNow()') === true);
    const id = r.a.get('ACC.id'), geheim = r.a.get('ACC.secret');
    const gestuurd = JSON.stringify(await openJSON(geheim, 'profiel', __server.profiles[id].blob));
    for (const [waar, tekst] of [['het profiel in de app', r.a.get('JSON.stringify(DOC)')], ['het profiel in de opslag', r.a.opslag.getItem('schaakheld1')],
      ['wat de sync stuurde', gestuurd]]) {
      const gevonden = ['"stellingen"', '"fase"', 'herkansing', bord].filter(function (w) { return tekst.indexOf(w) >= 0; });
      check(waar + ': niets van de voorraad (' + gevonden.join(' ') + ')', !!tekst && gevonden.length === 0);
    }
  });

  /* een stelling die te lezen is, voor de schade hieronder: na 1.e4 e5 2.Pf3 Pc6 */
  const KAPOT_BASIS = { fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -', zet: 'f1c4', best: 'f1b5', punten: 0, fase: 2, dag: '2026-12-21' };
  const KAPOT_EP = { fen: EP_STELLING, zet: 'd1g4', best: 'e5d6', punten: 9, fase: 3, dag: '2026-12-22' };
  const metFen = function (fen) { return function (p) { p.fen = fen; }; };
  const KAPOTTE_STELLINGEN = [
    ['tekst', function () { return 'stelling'; }],
    ['een getal', function () { return 7; }],
    ['null', function () { return null; }],
    ['een lijst', function (p) { return [p.fen, p.zet, p.best]; }],
    ['zonder fen', function (p) { delete p.fen; }],
    ['een fen die geen tekst is', function (p) { p.fen = 5; }],
    ['een fen zonder en-passantveld', function (p) { p.fen = p.fen.split(' ').slice(0, 3).join(' '); }],
    ['een fen met de tellers erbij', function (p) { p.fen += ' 0 3'; }],
    ['geen koningen', metFen('r1bq1bnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQ1B1R w KQkq -')],
    ['geen zwarte koning', metFen('r1bq1bnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -')],
    ['twee witte koningen', metFen('r1bqkbnr/pppp1ppp/2n5/K3p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -')],
    ['een kant aan zet die niet bestaat', metFen('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R x KQkq -')],
    ['een rij van negen velden', metFen('r1bqkbnr/pppp1ppp/2n6/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -')],
    ['zeven rijen', metFen('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/PPPP1PPP/RNBQKB1R w KQkq -')],
    ['een stuk dat niet bestaat', metFen('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1X w KQkq -')],
    ['een pion op de achterste rij', metFen('rPbqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -')],
    ['een zwarte pion op de eerste rij', metFen('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKBpR w KQkq -')],
    ['zwart aan zet, met twee zetten die zwart daar kan', function (p) { Object.assign(p, { fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq -', zet: 'g8f6', best: 'f8c5' }); }],
    ['de koning van wie niet aan zet is, staat schaak', metFen('r1bqkbnr/ppppQppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNB1KB1R w KQkq -')],
    ['een rokade die niet bestaat', metFen('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w X -')],
    ['de rokade in een andere volgorde', metFen('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w qkQK -')],
    ['een en-passantveld waar geen pion kan slaan', metFen('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq e6')],
    ['een en-passantveld zonder pion die net twee stappen zette', function (p) { Object.assign(p, KAPOT_EP, { fen: EP_STELLING.replace(' d6', ' f6'), best: 'e5f6' }); }],
    ['een en-passantveld op de verkeerde rij', metFen('rnbqkbnr/ppp1pppp/8/8/3pP3/8/PPPP1PPP/RNBQKBNR w KQkq d5')],
    ['een en-passantveld dat geen veld is', metFen('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq z9')],
    ['zonder zet', function (p) { delete p.zet; }],
    ['een zet die niet kan', function (p) { p.zet = 'e1e8'; }],
    ['een zet die geen tekst is', function (p) { p.zet = 12; }],
    ['zonder beste zet', function (p) { delete p.best; }],
    ['een beste zet die niet kan', function (p) { p.best = 'a1h8'; }],
    ['een beste zet als lijst', function (p) { p.best = [p.best]; }],
    ['de beste zet is de gespeelde zet', function (p) { p.best = p.zet; }],
    ['zonder punten', function (p) { delete p.punten; }],
    ['punten als tekst', function (p) { p.punten = '3'; }],
    ['punten onder nul', function (p) { p.punten = -1; }],
    ['punten 2,5', function (p) { p.punten = 2.5; }],
    ['zonder fase', function (p) { delete p.fase; }],
    ['fase 0', function (p) { p.fase = 0; }],
    ['fase 4', function (p) { p.fase = 4; }],
    ['fase 1,5', function (p) { p.fase = 1.5; }],
    ['fase als tekst', function (p) { p.fase = '1'; }],
    ['zonder dag', function (p) { delete p.dag; }],
    ['een dag als getal', function (p) { p.dag = 1797760800000; }],
    ['een dag die niet bestaat', function (p) { p.dag = '2026-02-30'; }],
    ['een maand die niet bestaat', function (p) { p.dag = '2026-13-01'; }],
    ['een dag in een andere vorm', function (p) { p.dag = '20-12-2026'; }],
    ['een dag met een tijd erbij', function (p) { p.dag = '2026-12-20T10:00'; }]
  ];
  /* het kind geeft het bewaarde potje met één les op, met deze tekst onder de voorraad; wat er gelezen werd en daarna bewaard */
  const kapotteVoorraad = async function (tekst) {
    const o = voorraadOpslag(EEN);
    o.setItem(VOORRAAD, tekst);
    const a0 = nieuwKind({ opslag: o }), gelezen = voorraadGelezen(a0);
    stopApparaat(a0);
    return Object.assign(await voorraadEinde(o), { gelezen: gelezen });
  };
  const goedeVoorraad = function () { return [rustigeVoorraad(1, function () { return 3; }, function () { return '2026-12-19'; })[0], kopie(KAPOT_BASIS)]; };
  await regel('[7.15.9] testopzet: de stellingen voor de schade zijn te lezen, ook die met een en-passantveld', async function (check) {
    zetDatum(KLAAR_DATUM);
    const goed = goedeVoorraad(), a = nieuwKind({ opslag: metVoorraad(maakOpslag(), goed.concat([kopie(KAPOT_EP)])) });
    check('alle drie gelezen', vastJSON(voorraadGelezen(a)) === vastJSON(goed.concat([KAPOT_EP])));
  });
  for (const [wat, schade] of KAPOTTE_STELLINGEN) {
    await regel('[7.15.9] een stelling die niet te lezen is (' + wat + ') valt weg, de andere blijven, niets gooit, en het volgende einde schrijft een goede voorraad met de andere', async function (check) {
      zetDatum(KLAAR_DATUM);
      const goed = goedeVoorraad(), p = kopie(KAPOT_BASIS), kapot = schade(p);
      const r = await kapotteVoorraad(JSON.stringify({ v: 1, stellingen: [goed[0], kapot === undefined ? p : kapot, goed[1]] }));
      check('gelezen: de andere twee, op volgorde (' + JSON.stringify(fens(r.gelezen)) + ')', vastJSON(r.gelezen) === vastJSON(goed));
      check('testopzet: uit, met de eindkaart', r.over && r.kaart);
      check('bewaard: de nieuwe en de andere twee, onveranderd (' + JSON.stringify(r.d) + ')', !!r.d && r.d.v === 1 &&
        vastJSON(r.d.stellingen) === vastJSON(verwachtVan(EEN).concat(goed)));
    });
  }
  await regel('[7.15.9] twee stellingen met dezelfde fen worden gelezen als één: de eerste', async function (check) {
    zetDatum(KLAAR_DATUM);
    const goed = goedeVoorraad(), dubbel = Object.assign(kopie(goed[1]), { zet: 'f1b5', best: 'f1c4', fase: 1, dag: '2026-12-25' });
    const a = nieuwKind({ opslag: metVoorraad(maakOpslag(), [goed[1], goed[0], dubbel]) });
    check('de eerste en de andere', vastJSON(voorraadGelezen(a)) === vastJSON([goed[1], goed[0]]));
  });
  const KAPOTTE_VOORRADEN = [
    ['geen JSON', function (goed) { return JSON.stringify({ v: 1, stellingen: goed }).slice(0, -2); }],
    ['een getal', function () { return '5'; }],
    ['tekst', function () { return '"herkansing"'; }],
    ['true', function () { return 'true'; }],
    ['null', function () { return 'null'; }],
    ['een lijst met goede stellingen', function (goed) { return JSON.stringify(goed); }],
    ['een andere versie', function (goed) { return JSON.stringify({ v: 2, stellingen: goed }); }],
    ['zonder versie', function (goed) { return JSON.stringify({ stellingen: goed }); }],
    ['stellingen geen lijst', function (goed) { return JSON.stringify({ v: 1, stellingen: { 0: goed[0], 1: goed[1] } }); }],
    ['zonder stellingen', function () { return JSON.stringify({ v: 1 }); }]
  ];
  for (const [wat, tekst] of KAPOTTE_VOORRADEN) {
    await regel('[7.15.9] een voorraad die niet te lezen is (' + wat + ') telt als leeg, niets gooit, en het volgende einde vervangt hem door een goede', async function (check) {
      zetDatum(KLAAR_DATUM);
      const r = await kapotteVoorraad(tekst(goedeVoorraad()));
      check('gelezen: niets', Array.isArray(r.gelezen) && r.gelezen.length === 0);
      check('testopzet: uit, met de eindkaart', r.over && r.kaart);
      check('bewaard: alleen de nieuwe (' + JSON.stringify(r.d) + ')', !!r.d && JSON.stringify(Object.keys(r.d).sort()) === '["stellingen","v"]' && r.d.v === 1 &&
        vastJSON(r.d.stellingen) === vastJSON(verwachtVan(EEN)));
    });
  }

  /* een opslag die het schrijven van de voorraad weigert als die meer dan grens stellingen heeft, en elke poging onthoudt */
  const krappeVoorraad = function (o, grens) {
    const schrijf = o.setItem, pogingen = [];
    o.setItem = function (k, v) {
      if (k === VOORRAAD) {
        const f = fens(JSON.parse(v).stellingen);
        pogingen.push(f);
        if (f.length > grens) throw new Error('vol');
      }
      return schrijf.call(this, k, v);
    };
    return pogingen;
  };
  await regel('[7.15.10] lukt schrijven niet, dan gaat telkens de stelling eraf die als eerste gaat, tot het past; de eindkaart komt er', async function (check) {
    zetDatum(KLAAR_DATUM);
    const oud = rustigeVoorraad(5, function (j) { return [1, 3, 2, 3, 1][j]; }), nieuw = verwachtVan(EEN)[0];
    const o = metVoorraad(voorraadOpslag(EEN), oud), pogingen = krappeVoorraad(o, 3);
    const r = await voorraadEinde(o), alle = [nieuw].concat(oud);
    const zonder = function (weg) { return fens(alle.filter(function (x, j) { return weg.indexOf(j) < 0; })); };
    check('testopzet: uit', r.over);
    check('de eindkaart', r.kaart);
    check('vier pogingen: eerst alles, dan zonder de oudste op fase 3, de andere op fase 3 en die op fase 2 (' + JSON.stringify(pogingen.map(function (x) { return x.length; })) + ')',
      JSON.stringify(pogingen) === JSON.stringify([zonder([]), zonder([4]), zonder([4, 2]), zonder([4, 2, 3])]));
    check('bewaard: de nieuwe en de twee op fase 1', vastJSON(voorraadLijst(r.a)) === vastJSON([nieuw, oud[0], oud[4]]));
  });
  await regel('[7.15.10] past zelfs de nieuwe stelling alleen niet, dan staat er geen voorraad meer; de eindkaart komt er, en het einde telde', async function (check) {
    zetDatum(KLAAR_DATUM);
    const o = metVoorraad(voorraadOpslag(EEN), rustigeVoorraad(5)), pogingen = krappeVoorraad(o, 0);
    const r = await voorraadEinde(o);
    check('testopzet: uit', r.over);
    check('zes pogingen, elke keer een stelling minder (' + JSON.stringify(pogingen.map(function (x) { return x.length; })) + ')',
      JSON.stringify(pogingen.map(function (x) { return x.length; })) === '[6,5,4,3,2,1]');
    check('geen voorraad meer', o.getItem(VOORRAAD) === null && voorraadGelezen(r.a).length === 0);
    check('de eindkaart met de XP van het potje', r.kaart && tekstVan(r.a, 'eindkaart').indexOf('+15 XP') >= 0);
  });

  await regel('[7.15.11] compat: een apparaat van vandaag heeft geen voorraad; het speelt een potje uit en vult hem, en verder verandert er niets in de opslag', async function (check) {
    /* alles wat een app van vandaag bewaart: een profiel, de id van het apparaat, een rondje, afgelopen potjes en twee bewaarde
       potjes, een met kosten */
    const vandaag = function () {
      zetDatum(KLAAR_DATUM);
      const o = voorraadOpslag(EEN);
      opslagOpStap(1, ['d2d4', 'd7d5'], { stap: undefined, updated: 1794600000000 }, o);
      metKlaar(o, eerdere(2, Date.now()));
      o.setItem('schaakheld1', JSON.stringify({ v: 2, epoch: 0,
        cnt: { xp: { d1: 900, d2: 40 }, wins: { d1: 7 }, 'c.winsL2': { d1: 3 }, 'c.gamesPlayed': { d1: 12 } },
        set: { badges: { potje: true, winst: true, turbo2: true } },
        lww: { name: { v: 'Mees', t: 1 }, guard: { v: false, t: 1 }, predict: { v: false, t: 1 } },
        max: { best: 0, goal: {} }, friends: {},
        loc: { streak: 0, lastLevel: 2, shownBadges: ['potje', 'winst', 'turbo2'], day: { date: '2026-12-20', winsByLvl: { 1: 1 }, vriend: {} } } }));
      o.setItem('schaakheld-dev', 'apparaatvan1');
      o.setItem(RONDJES, JSON.stringify({ scan: { round: 2, earned: 5 } }));
      return o;
    };
    /* het kind opent zijn potje met kosten en geeft op, met een vaste datum en vaste toevalsgetallen */
    const speel = async function (o, zonderVoorraad) {
      zetDatum(KLAAR_DATUM);
      Math.random = function () { return 0.5; };
      const a = nieuwKind({ opslag: o });
      if (zonderVoorraad) a.ev('bewaarHerkansing = function () {}');
      const gelezen = zonderVoorraad ? null : voorraadGelezen(a);
      await wacht();
      a.tik('verderKaart');
      await wacht();
      const geladen = a.get('!!session && session.sterkte === 14 && session.S.hist.length === 20');
      await geefOp(a);
      await wacht(2000);
      const uit = { gelezen: gelezen, geladen: geladen, over: a.get('!!(session && session.over)') };
      stopApparaat(a);
      return uit;
    };
    const oA = vandaag(), oB = vandaag();
    check('testopzet: geen voorraad in de opslag van vandaag', oA.getItem(VOORRAAD) === null);
    const rA = await speel(oA, false), rB = await speel(oB, true);
    check('lezen geeft niets op een apparaat van vandaag', JSON.stringify(rA.gelezen) === '[]');
    check('testopzet: beide potjes laadden en zijn uit', rA.geladen && rA.over && rB.geladen && rB.over);
    const d = JSON.parse(oA.getItem(VOORRAAD) || 'null');
    check('de voorraad: de stelling van de dame naar g4 (' + JSON.stringify(d) + ')', vastJSON(d) === vastJSON({ v: 1, stellingen: verwachtVan(EEN) }));
    const sleutels = function (o) { return Object.keys(o._m).sort(); };
    check('dezelfde sleutels als na hetzelfde potje zonder voorraad, met ' + VOORRAAD + ' erbij (' + sleutels(oA).join(' ') + ')',
      JSON.stringify(sleutels(oA)) === JSON.stringify(sleutels(oB).concat([VOORRAAD]).sort()) && oB.getItem(VOORRAAD) === null);
    const anders = sleutels(oB).filter(function (k) { return oA.getItem(k) !== oB.getItem(k); });
    check('elke andere sleutel letter voor letter gelijk (' + anders.join(' ') + ')', anders.length === 0);
  });

  await regel('[7.15.12] lezen geeft elke stelling die te lezen is met haar velden, op volgorde, hoogstens dertig, zonder zoektocht', async function (check) {
    zetDatum(KLAAR_DATUM);
    const zes = rustigeVoorraad(6, function (j) { return [2, 1, 3, 1, 2, 3][j]; }, function (j) { return ['2026-12-18', '2026-12-20', '2026-12-31', '2027-01-02', '2026-12-21', '2026-11-30'][j]; });
    /* een veld dat de oefening later meegeeft, blijft bij lezen staan */
    zes[1].keer = 2;
    const a = nieuwKind({ opslag: metVoorraad(maakOpslag(), zes) }), knopen = nodesSearched(), gelezen = voorraadGelezen(a);
    check('zoals ze staan, ook met een veld erbij (' + JSON.stringify(gelezen) + ')', vastJSON(gelezen) === vastJSON(zes));
    check('ook punten null', zes.some(function (p) { return p.punten === null; }) && gelezen.some(function (p) { return p.punten === null; }));
    check('geen zoektocht (' + (nodesSearched() - knopen) + ' posities)', nodesSearched() === knopen);
    const veel = rustigeVoorraad(32, function (j) { return j === 4 || j === 9 ? 3 : 1; });
    const b = nieuwKind({ opslag: metVoorraad(maakOpslag(), veel) });
    check('tweeëndertig worden er dertig: zonder de twee op fase 3', vastJSON(voorraadGelezen(b)) === vastJSON(veel.filter(function (x, j) { return j !== 4 && j !== 9; })));
  });
  await regel('[7.15.12] terugschrijven: een gelezen voorraad komt er zo weer uit, een veranderde stelling ook, met meer dan dertig gaat eraf wat als eerste gaat, en leeg haalt de voorraad weg', async function (check) {
    zetDatum(KLAAR_DATUM);
    const zes = rustigeVoorraad(6, function (j) { return [2, 1, 3, 1, 2, 3][j]; });
    const a = nieuwKind({ opslag: metVoorraad(maakOpslag(), zes) });
    a.ev('schrijfHerkansing(leesHerkansing())');
    check('dezelfde voorraad', vastJSON(opgeslagen(a, VOORRAAD)) === vastJSON({ v: 1, stellingen: zes }));
    a.ev('(function () { var l = leesHerkansing(); l[2].fase = 1; l[2].dag = "2026-12-21"; schrijfHerkansing(l); })()');
    const anders = kopie(zes);
    anders[2].fase = 1;
    anders[2].dag = '2026-12-21';
    check('de veranderde stelling gelezen', vastJSON(voorraadGelezen(a)) === vastJSON(anders));
    const veel = rustigeVoorraad(31, function (j) { return j === 12 ? 2 : 1; });
    const geschreven = JSON.parse(a.get('JSON.stringify(schrijfHerkansing(' + JSON.stringify(veel) + '))'));
    const zonder = veel.filter(function (x, j) { return j !== 12; });
    check('eenendertig: dertig geschreven, zonder die op fase 2', vastJSON(voorraadLijst(a)) === vastJSON(zonder) && vastJSON(geschreven) === vastJSON(zonder));
    a.ev('schrijfHerkansing([])');
    check('leeg: geen voorraad meer', a.opslag.getItem(VOORRAAD) === null);
  });

  /* ================= [7.16.15] een stelling die geen opdracht is, laat de voorraad weg ================= */

  /* 1.d4 f5 2.d5 Pf6 3.d6 g6 4.dxe7 Lh6: na 5.a3 Kf7 is e7xd8 als paard, met schaak, de beste zet; ervoor was dat de dame */
  const PROMOTIE16 = ['d2d4', 'f7f5', 'd4d5', 'g8f6', 'd5d6', 'g7g6', 'd6e7', 'f8h6', 'a2a3', 'e8f7', 'a3a4', 'f7g7', 'h2h3', 'h8f8', 'h3h4', 'c7c6',
    'b2b3', 'd8c7', 'a1a2', 'b7b6'];
  /* Saavedra: alleen c7-c8 als toren wint */
  const SAAVEDRA16 = '8/2P5/8/8/3r4/8/2K5/k7 w - -';
  await regel('[7.16.15] een stelling waarvan de beste zet een andere promotie dan een dame is, is geen opdracht: lezen laat haar weg, een dame als beste zet blijft', async function (check) {
    zetDatum(KLAAR_DATUM);
    const S = parseFEN(SAAVEDRA16), q = moveCost(S, legalMoves(S).find(function (m) { return moveKey(m) === 'c7c8q'; }));
    check('testopzet: in de Saavedra-stelling is c7-c8 als toren de beste zet en kost de dame ' + q.cost + ' (' + q.b + ')', q.b === 'c7c8r' && q.cost >= LES_MIN);
    check('testopzet: na 5.a3 Kf7 is e7xd8 als paard de beste zet, een zet eerder e7xd8 als dame (' + kostIn(PROMOTIE16, 10).b + ', ' + kostIn(PROMOTIE16, 8).b + ')',
      kostIn(PROMOTIE16, 10).b === 'e7d8n' && kostIn(PROMOTIE16, 8).b === 'e7d8q');
    const rust = rustigeVoorraad(3), toren = { fen: SAAVEDRA16, zet: 'c7c8q', best: 'c7c8r', punten: 0, fase: 1, dag: VOORRAAD_DAG };
    const paard = verwachtePost(PROMOTIE16, 10), dame = verwachtePost(PROMOTIE16, 8);
    const a = nieuwKind({ opslag: metVoorraad(maakOpslag(), [toren, rust[0], paard, dame, rust[1], rust[2]]) });
    check('gelezen: zonder de toren en het paard (' + JSON.stringify(fens(voorraadGelezen(a))) + ')', vastJSON(voorraadGelezen(a)) === vastJSON([rust[0], dame, rust[1], rust[2]]));
    check('de kaart telt er vier (' + tekstVan(a, 'oefen-eigen') + ')', tekstVan(a, 'oefen-eigen').indexOf('(4 van 5)') >= 0);
  });
  await regel('[7.16.15] een potje met een gemarkeerde zet waar e7xd8 als paard de beste zet was: die stelling gaat niet in de voorraad, de andere gemarkeerde wel', async function (check) {
    zetDatum(KLAAR_DATUM);
    check('testopzet: halve zet 10 kost ' + lesKost(PROMOTIE16, 10) + ' met het paard als beste zet, halve zet 8 kost ' + lesKost(PROMOTIE16, 8) + ' met de dame',
      kostIn(PROMOTIE16, 10).b === 'e7d8n' && kostIn(PROMOTIE16, 8).b === 'e7d8q' && lesKost(PROMOTIE16, 10) > lesKost(PROMOTIE16, 8) && lesKost(PROMOTIE16, 8) >= LES_MIN);
    const r = await potjeEinde({ zetten: PROMOTIE16, n: 20, plies: [8, 10] });
    check('testopzet: uit na twintig halve zetten, met de eindkaart', r.over && r.kaart);
    check('alleen de stelling van halve zet 8 (' + JSON.stringify(voorraadLijst(r.a)) + ')', vastJSON(voorraadLijst(r.a)) === vastJSON([verwachtePost(PROMOTIE16, 8)]));
  });

  /* het kind opent het bewaarde potje zonder de laatste halve zet, en doet die zelf */
  const eindeMetZet16 = async function (zetten) {
    const a = await opentPotje(voorraadOpslag({ zetten: zetten, n: zetten.length - 1, plies: [] }));
    zet(a, zetten[zetten.length - 1]);
    await wacht(3000);
    return { a: a, einde: a.get('session && session.over ? gameEnd(session.S).reason : null'), kaart: zichtbaar(a, 'eindkaart'),
      kost: JSON.parse(a.get('JSON.stringify(session && session.kosten && session.kosten[' + (zetten.length - 1) + '] || null)')) };
  };
  /* wit wint een paard (3.Dxg4) en zet dan zijn paard heen en weer, tot dezelfde stelling er voor de derde keer staat */
  const HERHAAL16 = ['e2e4', 'g8h6', 'd2d4', 'h6g4', 'd1g4', 'a7a6', 'g4d1', 'b7b6', 'a2a3', 'h7h6', 'h2h3', 'a6a5', 'b2b3',
    'b8c6', 'g1f3', 'c6b8', 'f3g1', 'b8c6', 'g1f3', 'c6b8', 'f3g1'];
  await regel('[7.16.15] de zet van het kind die dezelfde stelling voor de derde keer geeft: zijn kosten hangen aan het potje, en de stelling gaat niet in de voorraad', async function (check) {
    zetDatum(KLAAR_DATUM);
    check('testopzet: de laatste zet kost ' + lesKost(HERHAAL16, 20) + ' en zijn lijn eindigt in herhaling', lesKost(HERHAAL16, 20) >= LES_MIN && kostIn(HERHAAL16, 20).einde.z === 'herhaling');
    const r = await eindeMetZet16(HERHAAL16);
    check('testopzet: het potje eindigde door herhaling, met de eindkaart, telde, en de zet kreeg zijn kosten (' + JSON.stringify(r.kost && r.kost.einde) + ')',
      r.einde === 'herhaling' && r.kaart && klaarLijst(r.a).length === 1 && !!r.kost && r.kost.einde.z === 'herhaling');
    check('geen voorraad (' + JSON.stringify(opgeslagen(r.a, VOORRAAD)) + ')', opgeslagen(r.a, VOORRAAD) === null);
  });
  /* wit wint een paard (3.Dxg4), en daarna doen beide kanten honderd halve zetten zonder slaan of pionzet en zonder een stelling
     twee keer: de laatste is van wit; steeds de eerste zet die kan, en loopt dat vast, een stap terug */
  const vijftig16 = function () {
    const begin = ['e2e4', 'g8h6', 'd2d4', 'h6g4', 'd1g4'], S = naSpelen(begin), uit = [], gezien = new Set([positionKey(S)]);
    const opties = function () {
      return legalMoves(S).filter(function (m) {
        if (isCapture(S, m) || S.board[m.from].toLowerCase() === 'p') return false;
        makeMove(S, m);
        const st = gameStatus(S), goed = !gezien.has(positionKey(S)) && !inCheck(S) && (!st.over || (uit.length === 99 && st.reason === '50'));
        unmakeMove(S);
        return goed;
      });
    };
    const stapel = [opties()];
    while (uit.length < 100) {
      const k = stapel[stapel.length - 1];
      if (!k.length) { stapel.pop(); gezien.delete(positionKey(S)); unmakeMove(S); uit.pop(); continue; }
      const m = k.shift();
      makeMove(S, m);
      gezien.add(positionKey(S));
      uit.push(moveKey(m));
      if (uit.length < 100) stapel.push(opties());
    }
    return begin.concat(uit);
  };
  await regel('[7.16.15] de zet van het kind die de vijftigste zet zonder slaan of pionzet is: zijn kosten hangen aan het potje, en de stelling gaat niet in de voorraad', async function (check) {
    zetDatum(KLAAR_DATUM);
    const zetten = vijftig16(), n = zetten.length - 1;
    check('testopzet: 105 halve zetten, de laatste van wit kost ' + lesKost(zetten, n) + ' en eindigt het potje met de vijftigzettenregel',
      zetten.length === 105 && n % 2 === 0 && lesKost(zetten, n) >= LES_MIN && kostIn(zetten, n).einde.z === '50');
    const r = await eindeMetZet16(zetten);
    check('testopzet: het potje eindigde met de vijftigzettenregel, met de eindkaart, en de zet kreeg zijn kosten', r.einde === '50' && r.kaart && !!r.kost && r.kost.einde.z === '50');
    check('geen voorraad (' + JSON.stringify(opgeslagen(r.a, VOORRAAD)) + ')', opgeslagen(r.a, VOORRAAD) === null);
  });
  /* zwart wint een paard (2...Dxg5); dan kon wit met Pc3-b1 dezelfde stelling voor de derde keer geven, maar speelde a3-a4 */
  const HERHAALBEST16 = ['g1f3', 'e7e5', 'f3g5', 'd8g5', 'e2e3', 'a7a6', 'a2a3', 'h7h6', 'b2b3', 'b8c6', 'b1c3', 'c6b8', 'c3b1', 'b8c6', 'b1c3', 'c6b8',
    'a3a4', 'b8c6', 'd2d3', 'g5f6'];
  await regel('[7.16.15] een gemarkeerde zet waarvan de beste zet dezelfde stelling voor de derde keer gaf: die stelling gaat niet in de voorraad, de andere gemarkeerde wel', async function (check) {
    zetDatum(KLAAR_DATUM);
    check('testopzet: halve zet 16 kost ' + lesKost(HERHAALBEST16, 16) + ' en de lijn na de beste zet eindigt in herhaling; halve zet 2 kost ' + lesKost(HERHAALBEST16, 2) + ' zonder herhaling',
      lesKost(HERHAALBEST16, 16) >= LES_MIN && kostIn(HERHAALBEST16, 16).einde.b === 'herhaling' && kostIn(HERHAALBEST16, 16).einde.z === null &&
      lesKost(HERHAALBEST16, 2) >= LES_MIN && kostIn(HERHAALBEST16, 2).einde.z === null && kostIn(HERHAALBEST16, 2).einde.b === null);
    const r = await potjeEinde({ zetten: HERHAALBEST16, n: 20, plies: [2, 16] });
    check('testopzet: uit na twintig halve zetten, met de eindkaart', r.over && r.kaart);
    check('alleen de stelling van halve zet 2 (' + JSON.stringify(voorraadLijst(r.a)) + ')', vastJSON(voorraadLijst(r.a)) === vastJSON([verwachtePost(HERHAALBEST16, 2)]));
  });

  /* zwart wint een paard (2...Dxg5), wit speelt 3.a3, en dan honderd halve zetten min een zonder slaan of pionzet: wit kon remise
     maken met de vijftigzettenregel, maar speelde een pion */
  const vijftigBest = function () {
    const begin = ['g1f3', 'e7e5', 'f3g5', 'd8g5', 'a2a3'], S = naSpelen(begin), uit = [], gezien = new Set([positionKey(S)]);
    const opties = function () {
      return legalMoves(S).filter(function (m) {
        if (isCapture(S, m) || S.board[m.from].toLowerCase() === 'p') return false;
        makeMove(S, m);
        const st = gameStatus(S), goed = !gezien.has(positionKey(S)) && !inCheck(S) && !st.over;
        unmakeMove(S);
        return goed;
      });
    };
    const stapel = [opties()];
    while (uit.length < 99) {
      const k = stapel[stapel.length - 1];
      if (!k.length) { stapel.pop(); gezien.delete(positionKey(S)); unmakeMove(S); uit.pop(); continue; }
      const m = k.shift();
      makeMove(S, m);
      gezien.add(positionKey(S));
      uit.push(moveKey(m));
      if (uit.length < 99) stapel.push(opties());
    }
    const pion = legalMoves(S).filter(function (m) { return !isCapture(S, m) && S.board[m.from] === 'P'; })[0];
    return begin.concat(uit, [moveKey(pion)]);
  };
  await regel('[7.16.15] een gemarkeerde zet waarvan de beste zet remise gaf met de vijftigzettenregel: die stelling gaat niet in de voorraad', async function (check) {
    zetDatum(KLAAR_DATUM);
    const zetten = vijftigBest(), n = zetten.length - 1, k = kostIn(zetten, n);
    check('testopzet: 105 halve zetten, de laatste van wit kost ' + lesKost(zetten, n) + ', de lijn na de beste zet eindigt met de vijftigzettenregel (' + JSON.stringify(k.einde) + ')',
      zetten.length === 105 && n % 2 === 0 && lesKost(zetten, n) >= LES_MIN && k.einde.b === '50' && ['herhaling', '50'].indexOf(k.einde.z) < 0);
    const r = await potjeEinde({ zetten: zetten, n: zetten.length, plies: [n] });
    check('testopzet: uit, met de eindkaart', r.over && r.kaart);
    check('geen voorraad (' + JSON.stringify(opgeslagen(r.a, VOORRAAD)) + ')', opgeslagen(r.a, VOORRAAD) === null);
  });

  /* ================= [7.16.12] compat: de resultaten van Herkansing in het profiel ================= */

  /* een profiel van vandaag zoals het bewaard staat, met resultaten van twee oefeningen en weektellers; eigen: met twee
     resultaten van Herkansing en een topronde erbij */
  const profiel16 = function (dev, eigen) {
    const nu = Date.now(), W = curWeek(), cnt = { xp: {}, stars: {}, 'c.drie': {} }, log = { scan: {}, trucs: {} };
    cnt.xp[dev] = 60; cnt.stars[dev] = 40; cnt['c.drie'][dev] = 4;
    cnt['wk.' + W + '.opdr'] = {}; cnt['wk.' + W + '.opdr'][dev] = 7;
    cnt['wk.' + W + '.top.scan'] = {}; cnt['wk.' + W + '.top.scan'][dev] = 1;
    log.scan[dev.slice(0, 6) + 'a1'] = [nu - 3600000, 0.5, 21000, 3];
    log.trucs[dev.slice(0, 6) + 'b2'] = [nu - 7200000, 0.6, 30000, 2];
    const d = { v: 2, epoch: 0, cnt: cnt, set: { badges: { potje: true } }, lww: { name: { v: 'Mees', t: 1 }, theme: { v: 'oceaan', t: 2 } }, max: { best: 0, goal: {} },
      log: log, friends: {}, loc: { streak: 0, lastLevel: 0, day: null, weekSeen: W, shownBadges: ['potje'], lastKind: 'scan', lastSeen: '2026-12-20', geteld: {} } };
    if (eigen) {
      d.log.eigen = {};
      d.log.eigen[dev.slice(0, 6) + 'e1'] = [nu - 600000, 0.5, 40000, 3];
      d.log.eigen[dev.slice(0, 6) + 'e2'] = [nu - 300000, 0.5, 52000, 1];
      d.cnt['wk.' + W + '.top.eigen'] = {}; d.cnt['wk.' + W + '.top.eigen'][dev] = 1;
      d.loc.lastKind = 'eigen';
    }
    return d;
  };
  /* de plekken waar twee profielen verschillen, tot twee lagen diep */
  const verschil16 = function (x, y) {
    const uit = [];
    for (const k of Object.keys(Object.assign({}, x, y))) {
      const a = x && x[k], b = y && y[k];
      if (vastJSON(a) === vastJSON(b)) continue;
      if (a && b && typeof a === 'object' && typeof b === 'object') {
        for (const j of Object.keys(Object.assign({}, a, b))) if (vastJSON(a[j]) !== vastJSON(b[j])) uit.push(k + '.' + j + ': ' + JSON.stringify(a[j]) + ' / ' + JSON.stringify(b[j]));
      } else uit.push(k);
    }
    return uit.join(', ');
  };
  await regel('[7.16.12] compat: een profiel van vandaag laadt op deze versie en verandert niet, ook niet na bewaren en laden', async function (check) {
    zetDatum(KLAAR_DATUM);
    const doc = profiel16('tel001apparaat', false), o = maakOpslag();
    o.setItem('schaakheld1', JSON.stringify(doc));
    const a = maakApparaat(null, { opslag: o });
    a.ev('saveP()');
    check('na laden en bewaren letter voor letter hetzelfde profiel (' + verschil16(opgeslagen(a, 'schaakheld1'), doc) + ')', vastJSON(opgeslagen(a, 'schaakheld1')) === vastJSON(doc));
    const b = herlaad(a);
    b.ev('saveP()');
    check('ook na een herlading', vastJSON(opgeslagen(b, 'schaakheld1')) === vastJSON(doc));
    check('de weergave: XP, sterren, de vorm-log en de weektellers', b.get('P.xp') === 60 && b.get('P.stars') === 40 && b.get('Object.keys(P.log).sort().join()') === 'scan,trucs' &&
      b.get('wkGet(curWeek(), "opdr")') === 7 && b.get('wkGet(curWeek(), "top.scan")') === 1);
  });
  await regel('[7.16.12] compat: een profiel met resultaten van Herkansing laadt, gaat door bewaren en laden, en blijft na samenvoegen met een profiel zonder', async function (check) {
    zetDatum(KLAAR_DATUM);
    const met = profiel16('tel001apparaat', true), zonder = profiel16('ipad02apparaat', false), o = maakOpslag();
    o.setItem('schaakheld1', JSON.stringify(met));
    const a = maakApparaat(null, { opslag: o });
    check('geladen: de vorm-log van Herkansing, de topronde en het laatst gedaan', vastJSON(JSON.parse(a.get('JSON.stringify(P.log.eigen)'))) === vastJSON(met.log.eigen) &&
      a.get('wkGet(curWeek(), "top.eigen")') === 1 && a.get('P.lastKind') === 'eigen');
    a.ev('saveP()');
    check('bewaard letter voor letter (' + verschil16(opgeslagen(a, 'schaakheld1'), met) + ')', vastJSON(opgeslagen(a, 'schaakheld1')) === vastJSON(met));
    const b = herlaad(a);
    check('na een herlading', vastJSON(JSON.parse(b.get('JSON.stringify(P.log.eigen)'))) === vastJSON(met.log.eigen) && b.get('P.lastKind') === 'eigen');
    for (const [wat, d] of [['met en zonder', mergeDoc(normDoc(met), normDoc(zonder))], ['zonder en met', mergeDoc(normDoc(zonder), normDoc(met))]]) {
      check('samengevoegd ' + wat + ': Herkansing blijft, en van beide de andere resultaten', vastJSON(d.log.eigen) === vastJSON(met.log.eigen) &&
        Object.keys(d.log.scan).length === 2 && Object.keys(d.log.trucs).length === 2 && viewFromDoc(d).wk[curWeek()].top.eigen === 1);
    }
    await b.ev('applyRemoteDoc(' + JSON.stringify(zonder) + ')');
    check('na een profiel van een ander apparaat zonder Herkansing staat hij er nog', vastJSON(JSON.parse(b.get('JSON.stringify(P.log.eigen)'))) === vastJSON(met.log.eigen) &&
      b.get('Object.keys(P.log.scan).length') === 2 && b.get('P.xp') === 120);
  });

  /* ================= [2.x] het speelscherm: bord, strook en uitleg ================= */

  await regel('[2.3] ⋯ houdt Remise aanbieden, Opgeven en de Puntenwijzer; de hulpjes staan onder het bord', async function (check) {
    const a = nieuwKind({ opslag: opslagMetPotje(1, ['e2e4', 'e7e5']) });
    a.tik('verderKaart');
    await wacht();
    const balk = gedeeldeOuder(a, 'backBtn', 'meerBtn');
    check('de balk met Pauze en ⋯ noemt tegen wie je speelt', !!balk && /Turbo/.test(a.doc.__tekst(balk)));
    const zicht = knopTeksten(a).join(' | ');
    check('Denkwolk, Speurbril en Zet terug in de rij', /Denkwolk/.test(zicht) && /Speurbril/.test(zicht) && /Zet terug/.test(zicht));
    check('Opgeven en Remise niet in de rij', !/Opgeven/.test(zicht) && !/Remise/.test(zicht));
    a.tik('meerBtn');
    await wacht();
    const menu = knopTeksten(a).join(' | ');
    check('achter ⋯', /Remise aanbieden/.test(menu) && /Opgeven/.test(menu) && /Puntenwijzer/.test(menu));
  });

  await regel('[2.3] de schakelaars voor blunderalarm en voorspellen staan in Instellingen en houden hun waarde', async function (check) {
    const a = nieuwKind();
    a.ev('setPref("predict", false); setPref("guard", true)');
    check('niet meer op het speelscherm', !/tglPredict|tglGuard/.test(a.els['scr-play']._html || ''));
    a.tik('setBtn');
    await wacht();
    check('wel in Instellingen', /Voorspellen/.test(a.scherm()) && /alarm/i.test(a.scherm()));
    const b = herlaad(a);
    check('de opgeslagen waarden blijven', b.get('P.predict') === false && b.get('P.guard') === true);
  });

  /* de regel met geslagen stukken in het blad: wie hoeveel punten voor staat, en wat elke kant pakte */
  const materiaal = [
    ['jij staat een pion voor', ['e2e4', 'd7d5', 'e4d5', 'g8f6'], /Jij \+1/, /Jij staat 1 punt voor\.[^]*Jij pakte:/],
    ['Turbo staat een pion voor', ['e2e4', 'd7d5', 'd2d3', 'd5e4'], /Turbo \+1/, /Turbo staat 1 punt voor\.[^]*Turbo pakte:/]
  ];
  for (const geval of materiaal) {
    await regel('[2.3] het materiaalverschil in de balk: ' + geval[0], async function (check) {
      const a = nieuwKind({ opslag: opslagMetPotje(1, geval[1]) });
      a.tik('verderKaart');
      await wacht();
      check('de balk zegt het', zichtbaar(a, 'materiaal') && geval[2].test(tekstVan(a, 'materiaal')));
      check('het verschil is een knopje', a.get('$("verschil").classList.contains("knopje")'));
      a.tik('materiaal');
      await wacht();
      check('tikken laat de geslagen stukken zien, met wat het verschil betekent', a.open() && geval[3].test(a.scherm()));
    });
  }

  await regel('[2.3] bij gelijk materiaal staat er geen verschil', async function (check) {
    const a = nieuwKind({ opslag: opslagMetPotje(1, ['e2e4', 'e7e5']) });
    a.tik('verderKaart');
    await wacht();
    check('in een potje, met een plek voor het materiaal', opSpeelscherm(a) && 'materiaal' in a.els);
    check('verborgen bij gelijk', !zichtbaar(a, 'materiaal') || !/\+\d/.test(tekstVan(a, 'materiaal')));
    check('en geen knopje', !a.get('$("verschil").classList.contains("knopje")'));
  });

  /* het potje met Sem is de verbinding (de kamer blijkt weg), dus het einde met Fien opent zonder verbinding */
  await regel('[2.3] het einde van een potje met een ander kind dat afliep terwijl Mees weg was: het knopje en het blad noemen het kind bij naam', async function (check) {
    const o = maakOpslag(), potje = (id, naam, zetten, uitslag) => ({ gameId: id, room: 'kamer' + id, seat: 'stoel' + id, sleutel: 'k'.repeat(43), host: true, myColor: 'w',
      gameNo: 1, moves: zetten, peerName: naam, fid: null, result: uitslag, offer: null, shown: false, updated: 1794700000000 });
    o.setItem('schaakheld-samen', JSON.stringify({ v: 1, games: {
      potjeoud0001: potje('potjeoud0001', 'Fien', ['e2e4', 'd7d5', 'd2d3', 'd5e4'], { kind: 'opgave', by: 'w', ply: 4 }),
      potjesem0001: potje('potjesem0001', 'Sem', ['e2e4'], null) } }));
    const a = nieuwKind({ opslag: o });
    await wacht();
    check('testopzet: de kaart is het gestopte potje met Sem, en Ook nog het einde met Fien',
      /Je potje met Sem is gestopt/.test(tekstVan(a, 'verder')) && /Ook nog: je potje met Fien/.test(tekstVan(a, 'verder')));
    tikTekst(a, 'Ook nog');
    await wacht();
    check('testopzet: het einde van het potje met Fien', a.get('!!session && !!session.oud') && /Fien/.test(tekstVan(a, 'modeTitle')));
    check('het knopje zegt Fien +1', /Fien \+1/.test(tekstVan(a, 'verschil')) && !/maatje/.test(tekstVan(a, 'verschil')));
    a.tik('materiaal');
    await wacht();
    check('het blad zegt dat Fien voorstaat', /Fien staat 1 punt voor\./.test(a.scherm()));
  });

  /* in de denkwolk staat een droomkopie op het bord */
  await regel('[2.3] in de denkwolk gaan het knopje en het blad over het echte potje, ook na een slag in de droom', async function (check) {
    const a = nieuwKind({ opslag: opslagMetPotje(1, ['e2e4', 'd7d5', 'e4d5', 'g8f6']) });
    a.tik('verderKaart');
    await wacht();
    tikTekst(a, 'Denkwolk');
    await wacht();
    zet(a, 'c2c4');
    await wacht();
    zet(a, 'f6d5');
    await wacht();
    check('testopzet: in de droom pakt Turbo de pion terug', a.get('!!session.cloud && session.S.hist.length === 2 && !!session.S.hist[1].cap'));
    a.tik('materiaal');
    await wacht();
    check('het blad: jij staat 1 punt voor en pakte een pion', /Jij staat 1 punt voor\./.test(a.scherm()) && !/Jij pakte:\s*nog niks/.test(a.scherm()));
    tikTekst(a, 'Oké');
    await wacht();
    check('het knopje zegt nog Jij +1', /Jij \+1/.test(tekstVan(a, 'verschil')));
    tikTekst(a, 'Terug naar echt');
    await wacht();
    check('terug naar echt: Jij +1', /Jij \+1/.test(tekstVan(a, 'verschil')) && !a.get('session.cloud'));
  });

  /* het getal hoort bij het potje op het scherm; een tik erop doet in een oefening niets */
  await regel('[2.3] een oefening of de openingsschool na een potje heeft geen puntenverschil in de balk', async function (check) {
    for (const id of ['oefen-scan', 'oefen-opening']) {
      const a = nieuwKind({ opslag: opslagMetPotje(1, ['e2e4', 'd7d5', 'e4d5', 'g8f6']) });
      a.tik('verderKaart');
      await wacht();
      check('testopzet: in het potje Jij +1', /Jij \+1/.test(tekstVan(a, 'verschil')));
      a.tik('backBtn');
      await wacht();
      a.tik(id);
      await wacht();
      if (id === 'oefen-opening') { a.tik('opCoach'); await wacht(); }
      check(id + ': op het speelscherm, niet in een potje', opSpeelscherm(a) && a.get('session.kind') !== 'game');
      check(id + ': geen verschil en geen knopje', !/\+\d/.test(tekstVan(a, 'materiaal')) && !a.get('$("verschil").classList.contains("knopje")'));
    }
  });

  /* per soort opdracht de afgesproken vraag in de strook en de zin onder het bord */
  const VRAGEN = {
    'scan.attacked': ['Welke stukken van jou valt Turbo aan?', 'Tik ze allemaal aan. Een stuk is aangevallen als een groen stuk het kan slaan als Turbo aan zet is.'],
    'scan.capture': ['Welke groene stukken kun jij nu slaan?', 'Tik ze allemaal aan. Kijk bij al je witte stukken wat ze kunnen pakken.'],
    'scan.mobility': ['Waar kan je {stuk} op {veld} heen?', 'Tik alle velden aan, ook de verre. Het stuk dat oplicht is het.'],
    'scan.free': ['Welk groen stuk sla je met winst?', 'Gratis is het mooist. Een ruil telt ook, als jij meer pakt dan Turbo terugpakt. Soms zijn er meer.'],
    'scan.threat': ['Wat kan Turbo nu met winst pakken?', 'Doe alsof jij past. Tik je stukken aan die Turbo dan wint: hij slaat, en jij pakt minder terug.'],
    'best3.best3': ['Welke zet is de beste voor wit? Tik er een aan.', ''],
    'best3.safe': ['Is {zet} veilig?', 'De pijl laat de zet zien. Kijk wat Turbo daarna kan doen: pakt hij dan iets van je af?'],
    'trucs.vork': ['Vind de vork! 🍴', 'Eén zet die twee stukken van Turbo tegelijk aanvalt, vanaf een veilig veld.'],
    'trucs.penning': ['Zet een penning! 📌', 'Zet een stuk van Turbo vast: er staat iets belangrijkers achter, zoals de koning of de dame.'],
    'trucs.spies': ['Zet een spies! 🍢', 'Val de koning of de dame aan. Die moet weg, en dan pak je wat erachter staat.'],
    'trucs.aftrek': ['Vind de aftrekaanval! 🎭', 'Zet een stuk opzij, zodat jouw stuk erachter ineens aanvalt.'],
    'trucs.mat1': ['Mat in één zet! 👑', 'Geef schaak zo dat Turbo\'s koning zich op geen enkele manier kan redden.'],
    'trucs.mat2': ['Mat in twee zetten! 👑', 'Eerst een zet waarna Turbo de mat niet meer kan tegenhouden. Turbo antwoordt, en dan geef jij mat.'],
    'koning.schaak': ['Je staat schaak! Red je koning.', 'Weglopen, ertussen zetten of de aanvaller slaan. {goed}'],
    'koning.mat1': ['Turbo dreigt mat in één!', 'Doe je niets, dan sta je de volgende zet mat. Welke zet houdt dat tegen?'],
    'koning.mat2': ['Turbo dreigt mat in twee!', 'Turbo heeft een plan van twee zetten. Zie wat hij wil, en houd het tegen.'],
    'koning.stuk': ['Red je stuk! 🛡️', 'Een stuk van jou hangt. Zet het weg, dek het, zet er iets tussen, of val zelf iets aan.'],
    'opening.coach': ['Jouw zet. Wat bouwt je stelling op?', 'Pak het midden, haal een stuk naar buiten, of breng je koning veilig. Kijk ook wat Turbo dreigt.'],
    'opening.pad': ['Zet {k} van {m}: speel het pad na.', '{hint}']
  };
  const strook = function (a) { return tekstVan(a, 'bubble').trim(); };
  const onderZin = function (a) { return zichtbaar(a, 'hulpZin') ? tekstVan(a, 'hulpZin').trim() : ''; };
  /* de tekst van de app voor deze opdracht, met de invulvelden als patroon */
  const alsPatroon = function (t) {
    return new RegExp('^' + t.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{goed\}/g, '(Er is één goede zet\\.|Er zijn (twee|drie|vier|\\d+) goede zetten\\.)')
      .replace(/\{[a-z]+\}/g, '.+') + '$');
  };

  await regel('[2.4] de vragen en de zinnen onder het bord zijn de afgesproken teksten, voor alle soorten opdrachten', async function (check) {
    const a = nieuwKind();
    const app = a.get('JSON.stringify(OPDRACHTEN)');
    check('de app heeft de tabel', !!app);
    const t = app ? JSON.parse(app) : {};
    for (const k in VRAGEN) {
      check(k + ': de vraag', !!t[k] && t[k][0] === VRAGEN[k][0]);
      check(k + ': de zin onder het bord', !!t[k] && (t[k][1] || '') === VRAGEN[k][1]);
    }
    check('geen soorten zonder afgesproken tekst', Object.keys(t).every(function (k) { return k in VRAGEN; }));
  });

  for (const soort of ['scan', 'best3', 'trucs', 'koning']) {
    await regel('[2.4] ' + soort + ': voor het antwoord staat in de strook alleen de vraag en de uitleg onder het bord', async function (check) {
      const a = nieuwKind();
      await startOefening(a, soort);
      const type = a.get('session.task.options ? "best3" : session.task.move ? "safe" : session.task.type');
      const v = VRAGEN[soort + '.' + type];
      check('testopzet: een bekende soort opdracht (' + type + ')', !!v);
      if (!v) return;
      check('de strook: alleen de vraag', alsPatroon(v[0]).test(strook(a)));
      check('onder het bord de uitleg', v[1] ? alsPatroon(v[1]).test(onderZin(a)) : onderZin(a) === '');
    });
  }

  await regel('[2.4] na een antwoord blijft de vraag staan en staan alle redenen onder het bord, eerst je eigen foute tikken en dan de gemiste, zonder tussenkop', async function (check) {
    const a = nieuwKind();
    await startOefening(a, 'scan');
    /* de toren op a1 wordt aangevallen en is gemist; de koning op g1 is fout getikt */
    a.ev('(function () { var S = parseFEN("6k1/8/8/8/8/2b5/8/R5K1 w - - 0 1"); session.S = S;' +
      'session.task = { S: S, type: "attacked", targets: attackedPieces(S, "w"), extra: null, details: null };' +
      'session.phase = "marking"; BD.marks.clear(); BD.mode = "mark"; renderBoard(); })()');
    const vraag = strook(a);
    tikVeld(a, a.get('sqFromAlg("g1")'));
    tikTekst(a, 'Klaar');
    await wacht();
    const onder = a.el('onder');
    const eerste = onder.querySelectorAll('button').filter(function (k) { return !tikbaar(a, k); })[0];
    check('Volgende is de eerste knop onder het bord', !!eerste && /Volgende/.test(knopTekst(a, eerste)));
    check('de strook houdt de vraag', strook(a) === vraag && vraag !== '');
    const redenen = a.el('taskBox').querySelectorAll('li').map(function (li) { return a.doc.__tekst(li); });
    check('twee redenen onder het bord', redenen.length === 2);
    check('eerst de foute tik, dan de gemiste', /g1|koning/.test(redenen[0] || '') && /Gemist/.test(redenen[1] || ''));
    check('geen tussenkop', !/Nog \d+ ding/.test(tekstVan(a, 'taskBox')));
    check('de uitleg van voor het antwoord is weg', onderZin(a) === '');
  });

  await regel('[2.4] een fout antwoord met één reden: het vak onder het bord is niet leeg (Mees)', async function (check) {
    const a = nieuwKind();
    await startOefening(a, 'scan');
    a.ev('(function () { var S = parseFEN("6k1/8/8/8/8/2b5/8/R5K1 w - - 0 1"); session.S = S;' +
      'session.task = { S: S, type: "attacked", targets: attackedPieces(S, "w"), extra: null, details: null };' +
      'session.phase = "marking"; BD.marks.clear(); BD.mode = "mark"; renderBoard(); })()');
    tikTekst(a, 'Klaar');
    await wacht();
    check('de reden staat onder het bord', /Gemist[^]*a1/.test(tekstVan(a, 'taskBox')));
  });

  /* Trucendoos en Koning ontsnapt: een hint en een poging die niet de laatste is staan onder het bord, nooit in de strook */
  await regel('[2.4] Trucendoos: de hint en een eerste foute zet staan onder het bord, de vraag blijft in de strook', async function (check) {
    const a = nieuwKind();
    await startOefening(a, 'trucs');
    zetOpdracht(a, '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'mat1', ['a1a8']);
    const vraag = strook(a);
    tikTekst(a, 'Hint');
    await wacht();
    check('de hint onder het bord', /^Kijk naar het stuk dat nu oplicht\. Met deze hint is de opdracht nog 2 sterren waard\.$/.test(onderZin(a)));
    check('de strook houdt de vraag', strook(a) === vraag);
    zet(a, 'g1f1');
    await wacht(3000);
    check('de poging onder het bord, met een uitnodiging', /Zoek een zet die schaak geeft\.$/.test(onderZin(a)));
    check('de strook houdt nog steeds de vraag', strook(a) === vraag);
    zet(a, 'g1f2');
    await wacht(5000);
    check('na de laatste poging: oordeel en Volgende, de reden eronder', a.get('session.phase') === 'review' && kanTikken(a, 'Volgende') &&
      /Dit was mat: .+\./.test(tekstVan(a, 'taskBox')) && strook(a) === vraag);
  });

  await regel('[2.4] Koning ontsnapt: de hint, een poging en de redding staan onder het bord, de vraag blijft in de strook', async function (check) {
    const a = nieuwKind();
    await startOefening(a, 'koning');
    zetOpdracht(a, STUK_FEN, 'stuk', STUK_REDDING, '{ hang: threatDetails(S)[0] }');
    const vraag = strook(a);
    tikTekst(a, 'Hint');
    await wacht();
    check('de hint onder het bord', onderZin(a) === 'Je toren op a1 wordt aangevallen door de loper op c3. Met deze hint is de opdracht nog 2 sterren waard.');
    zet(a, 'g1h1');
    await wacht(4000);
    check('Turbo pakt de toren: de zet staat erbij, en dat het hangende stuk nog steeds aangevallen stond', /^Turbo speelt .+, slaat toren ?: je toren stond nog steeds aangevallen\. Probeer nog een zet\.$/.test(onderZin(a)));
    check('de strook houdt de vraag', strook(a) === vraag);
    zet(a, 'a1a2');
    await wacht(3000);
    check('gered: oordeel en reden', /Gered/.test(tekstVan(a, 'taskBox')) && /Weggezet: daar kan Turbo hem niet pakken\./.test(tekstVan(a, 'taskBox')) && strook(a) === vraag);
  });

  await regel('[2.4] De Beste Zet: drie keuzes op een rij, en na de eerste tik vraagt de strook wat Turbo daarna doet', async function (check) {
    const a = nieuwKind();
    await startOefening(a, 'best3');
    a.ev('setTask(null); setOptions(null); buildBest3()');
    await wacht();
    const knoppen = a.el('optionsBox').querySelectorAll('button');
    check('drie keuzes A, B en C', knoppen.length === 3 && ['A', 'B', 'C'].every(function (l, i) { return a.doc.__tekst(knoppen[i]).trim().indexOf(l) === 0; }));
    tikEl(a, knoppen[1]);
    await wacht();
    check('de strook na de eerste tik', strook(a) === 'Wat doet Turbo daarna? Kijk ook naar de andere twee.');
  });

  await regel('[2.4] Openingsschool: de vraag in de strook, de uitleg onder het bord, en na de zet het oordeel van de coach in hoogstens twee zinnen', async function (check) {
    const a = nieuwKind();
    a.ev('startOpening("coach", null)');
    await wacht();
    check('de vraag', strook(a) === VRAGEN['opening.coach'][0]);
    check('de uitleg', onderZin(a) === VRAGEN['opening.coach'][1]);
    zet(a, 'e2e4');
    await wacht(400);
    const oordeel = onderZin(a);
    check('na de zet: het oordeel onder het bord', oordeel !== '' && oordeel !== VRAGEN['opening.coach'][1]);
    check('hoogstens twee zinnen', (oordeel.match(/[.!?](\s|$)/g) || []).length <= 2);
    a.ev('startOpening("pad", PADEN[0])');
    await wacht();
    check('pad: de vraag', strook(a) === 'Zet 1 van 6: speel het pad na.');
    check('pad: de hint van het pad onder het bord', onderZin(a) === a.get('PADEN[0].hint[0]'));
  });

  await regel('[7.0.1] een openingsles met zwart zet de letters en cijfers met het bord mee: h tot a en 1 tot 8; thuis en in een oefening met wit weer a tot h en 8 tot 1', async function (check) {
    const a = nieuwKind();
    const kant = function () { return [tekstVan(a, 'coordsF').replace(/\s/g, ''), tekstVan(a, 'coordsR').replace(/\s/g, '')]; };
    const gedraaid = function () { return a.get('document.querySelector(".board-frame").classList.contains("flip")'); };
    await startOefening(a, 'opening');
    const pad = a.el('modalBox').querySelectorAll('[data-pad="zwart-e4"]')[0];
    check('testopzet: de knop van Antwoord op 1.e4 staat in het venster', !!pad);
    if (!pad) return;
    tikEl(a, pad, 'Antwoord op 1.e4');
    await wacht();
    check('testopzet: Antwoord op 1.e4 draait het bord', gedraaid());
    check('zwart onderaan: h tot a en 1 tot 8 (' + kant() + ')', kant()[0] === 'hgfedcba' && kant()[1] === '12345678');
    await naarHuis(a);
    check('thuis staat het bord niet gedraaid', !gedraaid());
    await startOefening(a, 'scan');
    check('in een oefening met wit: a tot h en 8 tot 1 (' + kant() + ')', kant()[0] === 'abcdefgh' && kant()[1] === '87654321' && !gedraaid());
    await naarHuis(a);
    a.ev('startOpening("pad", PADEN.find(function (p) { return p.id === "zwart-e4"; }))');
    await wacht();
    a.ev('startOpening("pad", PADEN[0])');
    await wacht();
    check('een openingsles met wit direct daarna: a tot h en 8 tot 1 (' + kant() + ')', kant()[0] === 'abcdefgh' && kant()[1] === '87654321' && !gedraaid());
  });

  await regel('[2.5] het einde van een potje is een kaart over het bord, met Revanche!, Naar huis en nieuwe trofeeën', async function (check) {
    const a = nieuwKind({ opslag: opslagMetPotje(1, ['e2e4', 'f7f6', 'd2d4', 'g7g5']) });
    a.tik('verderKaart');
    await wacht();
    const voor = a.get('Object.keys(P.badges)');
    await zetEnWacht(a, 'd1h5');
    const nieuw = a.get('Object.keys(P.badges)').filter(function (b) { return voor.indexOf(b) < 0; });
    const namen = nieuw.map(function (b) { return a.get('BADGES.find(function (x) { return x.id === ' + JSON.stringify(b) + '; }).n'); });
    const kaart = tekstVan(a, 'eindkaart');
    check('een kaart, geen venster', zichtbaar(a, 'eindkaart') && !a.open());
    check('Revanche! en Naar huis', /Revanche!/.test(kaart) && /Naar huis/.test(kaart));
    check('het resultaat zegt Gewonnen!', /Gewonnen!/.test(kaart));
    check('wat er verdiend is', /XP/.test(kaart));
    check('nieuwe trofeeën in de kaart, niet als melding', namen.length > 0 && namen.every(function (n) {
      return kaart.indexOf(n) >= 0 && toastTekst(a).indexOf(n) < 0;
    }));
  });

  await regel('[2.9] na het einde kan het kind het bord bekijken zoals het eindigde, en Uitslag haalt de kaart terug', async function (check) {
    const a = nieuwKind({ opslag: opslagMetPotje(1, ['e2e4', 'f7f6', 'd2d4', 'g7g5']) });
    a.tik('verderKaart');
    await wacht();
    await zetEnWacht(a, 'd1h5');
    check('testopzet: de kaart ligt over het bord', zichtbaar(a, 'eindkaart') && /Gewonnen!/.test(tekstVan(a, 'eindkaart')));
    check('onder het bord: Bekijk het bord', kanTikken(a, 'Bekijk het bord'));
    tikTekst(a, 'Bekijk het bord');
    await wacht();
    check('de kaart ligt opzij en het bord is te zien', !zichtbaar(a, 'eindkaart') && zichtbaar(a, 'board') && !kanTikken(a, 'Revanche!'));
    check('Uitslag staat onder het bord', kanTikken(a, 'Uitslag'));
    tikTekst(a, 'Uitslag');
    await wacht();
    check('de kaart is terug, met Revanche! en Bekijk het bord', zichtbaar(a, 'eindkaart') && kanTikken(a, 'Revanche!') && kanTikken(a, 'Bekijk het bord'));
    tikTekst(a, 'Revanche!');
    await wacht();
    check('Revanche! werkt nog, en de knoppen van het einde zijn weg', !zichtbaar(a, 'eindkaart') && opSpeelscherm(a) && !kanTikken(a, 'Bekijk het bord') && !kanTikken(a, 'Uitslag'));
  });

  await regel('[2.9] een wijzer naar Uitslag in de strook is een hele zin, en wat de strook ervoor zei komt terug met de kaart', async function (check) {
    const a = nieuwKind({ opslag: opslagMetPotje(1, ['e2e4', 'f7f6', 'd2d4', 'g7g5']) });
    a.tik('verderKaart');
    await wacht();
    await zetEnWacht(a, 'd1h5');
    tikTekst(a, 'Bekijk het bord');
    await wacht();
    const voor = tekstVan(a, 'bubble');
    a.ev("wijsNaarUitslag('+30\\u00a0XP')");
    check('een punt na de XP', /^\+30\s+XP\. Kijk bij Uitslag\.$/.test(tekstVan(a, 'bubble')));
    a.ev("wijsNaarUitslag('Fien wil vrienden worden!')");
    check('geen tweede punt na een uitroepteken', tekstVan(a, 'bubble') === 'Fien wil vrienden worden! Kijk bij Uitslag.');
    tikTekst(a, 'Uitslag');
    await wacht();
    check('met de kaart komt de zin van daarvoor terug', zichtbaar(a, 'eindkaart') && tekstVan(a, 'bubble') === voor && voor.length > 0);
  });

  await regel('[2.9] na een openingsles kan het kind het bord bekijken, en Uitslag toont het venster opnieuw zonder iets nog eens te tellen', async function (check) {
    const a = nieuwKind();
    a.ev('bump("xp", 140)');
    await startOefening(a, 'opening');
    const pad = a.el('modalBox').querySelectorAll('[data-pad]')[0];
    if (pad) tikEl(a, pad, 'een openingspad');
    await wacht();
    a.ev('openingEnd()');
    await wacht();
    const voor = a.get('JSON.stringify(DOC.cnt)');
    const venster = function () { return a.open() && /Pad uitgespeeld!|Opening klaar!/.test(a.scherm()); };
    check('testopzet: het venster na de les', venster() && kanTikken(a, 'Bekijk het bord'));
    tikTekst(a, 'Bekijk het bord');
    await wacht();
    check('het bord, zonder venster, met Uitslag eronder', !a.open() && zichtbaar(a, 'board') && kanTikken(a, 'Uitslag'));
    check('de strook vraagt geen zet meer', /Klaar! Zo staat het bord na de laatste zet\./.test(tekstVan(a, 'bubble')));
    tikTekst(a, 'Uitslag');
    await wacht();
    check('het venster is terug', venster() && kanTikken(a, 'Nog een keer!'));
    check('niets twee keer geteld', a.get('JSON.stringify(DOC.cnt)') === voor);
  });

  /* Het leermoment bekijken: vaste potjes waarvan de engine het moment kent, bewaard met de kosten van elke zet van het
     kind. Zet 2 is 2.Lf1-a6, een loper die onbeschermd staat; Turbo pakt hem met de pion, of laat hem staan. De kaart
     zegt het moment niet; de eerste stap noemt de zet van het kind. */
  const LOPER_GEPAKT = ['e2e4', 'f7f6', 'f1a6', 'b7a6', 'd2d4', 'g7g5'], LOPER_BLEEF = ['e2e4', 'f7f6', 'f1a6', 'b8c6', 'd2d4', 'g7g5'];
  const VOOR_ZET2 = ['e2e4', 'f7f6'];
  const geenPotjeBewaard = function (a) { return a.get('!!(potjesRauw() || {})[1]') === false; };
  /* op de kaart alleen de knop: geen kop, geen zin en geen regel voor de volgende keer */
  const kaartZonderMoment = function (a) { return !/Het belangrijkste moment|Jouw beste zet|Zet \d+|Volgende keer/.test(tekstVan(a, 'eindkaart')); };
  /* een bewaard potje van nu met de kosten van elke zet van het kind, zoals de app ze tijdens het spelen hield */
  const metAlleKosten = function (niveau, zetten) {
    const k = {};
    for (let p = 0; p < zetten.length; p += 2) k[p] = verwachteKost(zetten.slice(0, p), zetten[p]);
    return opslagMetRecord(niveau, zetten, { maat: 1, kosten: k });
  };

  await regel('[2.10] een stuk dat Turbo pakte: Leermoment zet het bord terug naar vlak voor de zet, de strook noemt eerst jouw zet, en Verder laat stap voor stap wat Turbo deed, de betere zet en de regel zien', async function (check) {
    const a = nieuwKind({ opslag: metAlleKosten(1, LOPER_GEPAKT) });
    a.tik('verderKaart');
    await wacht();
    await zetEnWacht(a, 'd1h5');
    const eind = bordVan(LOPER_GEPAKT.concat('d1h5'));
    check('testopzet: de eindkaart staat er, op het bord zoals het eindigde', zichtbaar(a, 'eindkaart') && /Gewonnen!/.test(tekstVan(a, 'eindkaart')) && bordOpScherm(a) === eind);
    check('de kaart noemt het moment niet, maar heeft de knop Leermoment', kaartZonderMoment(a) && kanTikken(a, 'Leermoment') && !kanTikken(a, 'topzet'));
    const voor = a.get('JSON.stringify(DOC.cnt)');
    tikTekst(a, 'Leermoment');
    await wacht();
    check('de kaart ligt opzij', !zichtbaar(a, 'eindkaart') && !kanTikken(a, 'Revanche!'));
    check('stap 1: het bord vlak voor zet 2, met jouw zet als gele pijl', bordOpScherm(a) === bordVan(VOOR_ZET2) && pijlen(a) === 'f1a6:a-sun');
    check('stap 1: de strook noemt jouw zet', strookZin(a) === 'Zet 2, jouw zet: Loper f1 → a6.');
    tikVeld(a, 52);
    check('het bord staat op slot: een tik op de pion op e4 kiest niets', a.get('BD.sel') === null && a.get('BD.dots.size') === 0 &&
      bordOpScherm(a) === bordVan(VOOR_ZET2) && pijlen(a) === 'f1a6:a-sun');
    check('onder het bord: Verder en Uitslag, niet Bekijk het bord', kanTikken(a, 'Verder') && kanTikken(a, 'Uitslag') && !kanTikken(a, 'Bekijk het bord'));
    tikTekst(a, 'Verder');
    await wacht();
    check('stap 2: jouw zet staat, en wat Turbo toen deed als rode pijl', bordOpScherm(a) === bordVan(VOOR_ZET2.concat('f1a6')) && pijlen(a) === 'b7a6:a-coral');
    check('stap 2: de strook zegt wat er gebeurde', strookZin(a) === 'Je loper ging naar a6. Daar stond hij onbeschermd, en ik pakte hem (3 punten).');
    tikTekst(a, 'Verder');
    await wacht();
    check('stap 3: weer het bord vlak voor zet 2, met de betere zet als groene pijl', bordOpScherm(a) === bordVan(VOOR_ZET2) && pijlen(a) === 'b1c3:a-leaf');
    check('stap 3: de strook', strookZin(a) === 'Beter was: Paard b1 → c3.');
    tikTekst(a, 'Verder');
    await wacht();
    check('stap 4: hetzelfde bord, zonder pijl', bordOpScherm(a) === bordVan(VOOR_ZET2) && pijlen(a) === '');
    check('stap 4: de regel voor de volgende keer', strookZin(a) === 'Volgende keer: kijk of je stuk daar gedekt is.');
    check('stap 4: Nog eens en Uitslag, geen Verder', kanTikken(a, 'Nog eens') && kanTikken(a, 'Uitslag') && !kanTikken(a, 'Verder'));
    tikTekst(a, 'Nog eens');
    await wacht();
    check('Nog eens begint weer bij stap 1', bordOpScherm(a) === bordVan(VOOR_ZET2) && pijlen(a) === 'f1a6:a-sun' && strookZin(a) === 'Zet 2, jouw zet: Loper f1 → a6.');
    tikTekst(a, 'Uitslag');
    await wacht();
    check('Uitslag: de kaart is terug, op het bord zoals het eindigde', zichtbaar(a, 'eindkaart') && bordOpScherm(a) === eind && pijlen(a) === '');
    check('en de strook zegt weer wat hij bij het einde zei', strookZin(a) === 'Gewonnen!');
    check('met Bekijk het bord eronder en Leermoment op de kaart, zonder Verder', kanTikken(a, 'Bekijk het bord') && kanTikken(a, 'Leermoment') && !kanTikken(a, 'Verder'));
    check('niets geteld en geen potje bewaard', a.get('JSON.stringify(DOC.cnt)') === voor && geenPotjeBewaard(a));
    tikTekst(a, 'Revanche!');
    await wacht();
    check('Revanche! begint een nieuw potje zonder de knoppen van het moment', opSpeelscherm(a) && !zichtbaar(a, 'eindkaart') && bordOpScherm(a) === bordVan([]) &&
      !kanTikken(a, 'Verder') && !kanTikken(a, 'Uitslag') && !kanTikken(a, 'Bekijk het bord'));
  });

  await regel('[2.10] een stuk dat Turbo liet staan: stap 2 laat zien wat Turbo had kunnen doen, zonder het te spelen', async function (check) {
    const a = nieuwKind({ opslag: metAlleKosten(1, LOPER_BLEEF) });
    a.tik('verderKaart');
    await wacht();
    await zetEnWacht(a, 'd1h5');
    check('testopzet: de kaart met Leermoment', zichtbaar(a, 'eindkaart') && kaartZonderMoment(a) && kanTikken(a, 'Leermoment'));
    tikTekst(a, 'Leermoment');
    await wacht();
    check('stap 1: jouw zet', strookZin(a) === 'Zet 2, jouw zet: Loper f1 → a6.' && pijlen(a) === 'f1a6:a-sun');
    tikTekst(a, 'Verder');
    await wacht();
    check('stap 2: jouw zet staat, en de zet die Turbo had kunnen doen als rode pijl', bordOpScherm(a) === bordVan(VOOR_ZET2.concat('f1a6')) && pijlen(a) === 'b8a6:a-coral');
    check('stap 2: de strook', strookZin(a) === 'Je loper ging naar a6. Daar stond hij onbeschermd. Ik had hem kunnen pakken (3 punten).');
    tikTekst(a, 'Verder');
    await wacht();
    check('stap 3: Turbo speelde die zet niet; weer het bord vlak voor de zet, met de betere zet', bordOpScherm(a) === bordVan(VOOR_ZET2) && pijlen(a) === 'b1c3:a-leaf' &&
      strookZin(a) === 'Beter was: Paard b1 → c3.');
    tikTekst(a, 'Verder');
    await wacht();
    check('stap 4: de regel voor de volgende keer, zonder pijl', strookZin(a) === 'Volgende keer: kijk of je stuk daar gedekt is.' && pijlen(a) === '' && kanTikken(a, 'Nog eens'));
  });

  await regel('[2.10] een gemiste kans: het bord blijft vlak voor de zet, en stap 2 laat zien wat je had kunnen spelen', async function (check) {
    const zetten = ['e2e4', 'e7e5', 'g1f3', 'd8h4', 'a2a3', 'h4h5'], voorZet3 = zetten.slice(0, 4);
    const a = nieuwKind({ opslag: metAlleKosten(1, zetten) });
    a.tik('verderKaart');
    await wacht();
    await geefOp(a);
    check('testopzet: de kaart met Leermoment', zichtbaar(a, 'eindkaart') && kaartZonderMoment(a) && kanTikken(a, 'Leermoment'));
    tikTekst(a, 'Leermoment');
    await wacht();
    check('stap 1: het bord vlak voor zet 3, met jouw zet als gele pijl', bordOpScherm(a) === bordVan(voorZet3) && pijlen(a) === 'a2a3:a-sun');
    check('stap 1: de strook noemt jouw zet', strookZin(a) === 'Zet 3, jouw zet: Pion a2 → a3.');
    tikTekst(a, 'Verder');
    await wacht();
    check('stap 2: hetzelfde bord, met de zet die je had kunnen doen als groene pijl', bordOpScherm(a) === bordVan(voorZet3) && pijlen(a) === 'f3h4:a-leaf');
    check('stap 2: de strook zegt wat je kon', strookZin(a) === 'Je kon mijn dame op h4 pakken. Dat had je 9 punten opgeleverd.');
    tikTekst(a, 'Verder');
    await wacht();
    check('stap 3: de regel voor de volgende keer, zonder pijl', bordOpScherm(a) === bordVan(voorZet3) && pijlen(a) === '' &&
      strookZin(a) === 'Volgende keer: kijk eerst wat jij kunt pakken.' && kanTikken(a, 'Nog eens'));
  });

  await regel('[2.10] een gemiste mat: stap 2 laat de matzet zien', async function (check) {
    const zetten = ['e2e4', 'f7f6', 'd2d4', 'g7g5', 'a2a3', 'a7a6'], voorZet3 = zetten.slice(0, 4);
    const a = nieuwKind({ opslag: metAlleKosten(1, zetten) });
    a.tik('verderKaart');
    await wacht();
    await geefOp(a);
    tikTekst(a, 'Leermoment');
    await wacht();
    check('stap 1: jouw zet', strookZin(a) === 'Zet 3, jouw zet: Pion a2 → a3.' && pijlen(a) === 'a2a3:a-sun');
    tikTekst(a, 'Verder');
    await wacht();
    check('stap 2: de matzet als groene pijl', bordOpScherm(a) === bordVan(voorZet3) && pijlen(a) === 'd1h5:a-leaf');
    check('stap 2: de strook', strookZin(a) === 'Je kon mij schaakmat zetten met Dame d1 → h5.');
  });

  await regel('[2.10] je beste zet: Dit was een topzet, stap 1 laat hem als groene pijl zien met de samenvatting, stap 2 op het bord', async function (check) {
    const zetten = ['e2e4', 'e7e5', 'g1f3', 'd8h4', 'f3h4', 'b8c6'], voorZet3 = zetten.slice(0, 4);
    const a = nieuwKind({ opslag: metAlleKosten(1, zetten) });
    a.tik('verderKaart');
    await wacht();
    await geefOp(a);
    check('de kaart noemt de zet niet, maar heeft de knop Dit was een topzet', zichtbaar(a, 'eindkaart') && kaartZonderMoment(a) && kanTikken(a, 'Dit was een topzet') && !kanTikken(a, 'Leermoment'));
    tikTekst(a, 'Dit was een topzet');
    await wacht();
    const samen = 'Zet 3: je pakte mijn dame (9 punten). Goed gezien!';
    check('stap 1: het bord vlak voor zet 3, met jouw zet als groene pijl', bordOpScherm(a) === bordVan(voorZet3) && pijlen(a) === 'f3h4:a-leaf');
    check('stap 1: de samenvatting', strookZin(a) === samen);
    tikTekst(a, 'Verder');
    await wacht();
    check('stap 2: jouw zet staat, zonder pijl', bordOpScherm(a) === bordVan(voorZet3.concat('f3h4')) && pijlen(a) === '');
    check('stap 2: de strook houdt de samenvatting, en dit is de laatste stap', strookZin(a) === samen && kanTikken(a, 'Nog eens') && !kanTikken(a, 'Verder'));
  });

  await regel('[2.10] wie tijdens het bekijken naar huis gaat, begint het volgende potje gewoon: geen pijl, geen knoppen van het moment, het bord open', async function (check) {
    const a = nieuwKind({ opslag: metAlleKosten(1, LOPER_GEPAKT) });
    a.tik('verderKaart');
    await wacht();
    await zetEnWacht(a, 'd1h5');
    tikTekst(a, 'Leermoment');
    await wacht();
    tikTekst(a, 'Verder');
    await wacht();
    a.tik('backBtn');
    await wacht();
    check('thuis, zonder bewaard potje', opThuis(a) && geenPotjeBewaard(a));
    a.ev('startGame(1)');
    await wacht();
    check('een nieuw potje vanaf de beginstand, zonder pijl', opSpeelscherm(a) && bordOpScherm(a) === bordVan([]) && pijlen(a) === '');
    check('geen Verder, Nog eens of Uitslag, en het kind kan zetten', !kanTikken(a, 'Verder') && !kanTikken(a, 'Nog eens') && !kanTikken(a, 'Uitslag') && a.get('BD.mode') === 'move');
  });

  await regel('[2.10] een potje zonder moment heeft geen knop voor een moment, en de kaart zegt dat Turbo geen grote fout zag', async function (check) {
    const a = nieuwKind({ opslag: metAlleKosten(1, ['e2e4', 'f7f6', 'd2d4', 'g7g5']) });
    a.tik('verderKaart');
    await wacht();
    await zetEnWacht(a, 'd1h5');
    check('de kaart zegt Netjes gespeeld', zichtbaar(a, 'eindkaart') && /Netjes gespeeld: ik zag geen grote fout\./.test(tekstVan(a, 'eindkaart')));
    check('geen Leermoment of topzet, wel Bekijk het bord', !kanTikken(a, 'Leermoment') && !kanTikken(a, 'topzet') && kanTikken(a, 'Bekijk het bord'));
  });

  await regel('[2.5] na het einde zegt het scherm niet meer dat het potje loopt: geen ✔ bewaard en geen hulpjes', async function (check) {
    const a = nieuwKind({ opslag: opslagMetPotje(1, ['e2e4', 'f7f6', 'd2d4', 'g7g5']) });
    a.tik('verderKaart');
    await wacht();
    check('testopzet: tijdens het potje ✔ bewaard en de hulpjes', zichtbaar(a, 'bewaard') && kanTikken(a, 'Speurbril'));
    await zetEnWacht(a, 'd1h5');
    check('testopzet: de eindkaart staat er', zichtbaar(a, 'eindkaart'));
    check('geen ✔ bewaard meer', !zichtbaar(a, 'bewaard'));
    check('geen hulpjes meer: geen Speurbril en geen Denkwolk, en Zet terug alleen naast Bekijk het bord', !kanTikken(a, 'Speurbril') && !kanTikken(a, 'Denkwolk') &&
      JSON.stringify(a.el('actionRow').children.map(function (b) { return knopTekst(a, b).replace(/\s+/g, ' ').trim(); })) === JSON.stringify(['👀 Bekijk het bord', '↩ Zet terug']));
    check('de strook zegt het einde', /Gewonnen!/.test(tekstVan(a, 'strook')));
  });

  /* ================= [7.9.x] Zet terug na het einde van een potje tegen Turbo ================= */

  const TERUG_ZIN = 'Oké! Kijk nog eens goed. Wat is hier slim?';
  const TERUG_GETELD = 'Oké, je zet is terug! De XP van dit potje heb je al. Wat is hier slim?';
  const HERHAAL_NU = 'Deze stelling stond er al eens. Bij de derde keer is het remise. Wil je dat niet? Kies een andere zet.';
  const RIJ_NA_EINDE = ['👀 Bekijk het bord', '↩ Zet terug'];
  /* de knoppen onder het bord zoals een kind ze leest; een plaatje boven het woord leest als een regel */
  const rijOnder = function (a) {
    return a.el('actionRow').children.filter(function (b) { return !tikbaar(a, b); }).map(function (b) { return knopTekst(a, b).replace(/\s+/g, ' ').trim(); });
  };
  /* De shim roept requestAnimationFrame nooit terug, dus de denkmeter loopt in een test nooit vol. Zo loopt hij op de klok
     van de harnas, tot terug(). */
  const echteMeter = function () {
    const r = requestAnimationFrame, c = cancelAnimationFrame;
    requestAnimationFrame = function (f) { return setTimeout(function () { f(); }, 100); };
    cancelAnimationFrame = function (id) { clearTimeout(id); };
    return { terug: function () { requestAnimationFrame = r; cancelAnimationFrame = c; } };
  };
  const meterVol = function (a) { return a.get('patFull') === true && a.el('patTrack').classList.contains('full'); };
  /* telt hoe vaak het schaakgeluid klinkt */
  const telSchaak = function (a) {
    a.ev('snd.check = (function (echt) { var f = function () { f.keer++; return echt(); }; f.keer = 0; return f; })(snd.check)');
    return function () { return a.get('snd.check.keer'); };
  };
  /* Zet terug na het einde doet pas iets als zijn rij een halve seconde onder het bord staat. De klok van de harnas loopt
     alleen tot de laatste timer die afliep, dus een timer laat hem die halve seconde lopen. */
  const halveSeconde = async function () { setTimeout(function () {}, 600); await wacht(600); };
  /* de balk zegt wat er nu op het bord staat: opnieuw rekenen verandert niets */
  const balkKlopt = function (a) { const nu = tekstVan(a, 'verschil'); a.ev('updateTrays()'); return tekstVan(a, 'verschil') === nu; };
  /* opgeven met de zet van het kind nog op het bord, voordat de beurt van Turbo begint */
  const geefMeteenOp = function (a) {
    if (!kanTikken(a, 'Opgeven')) a.tik('meerBtn');
    tikTekst(a, 'Opgeven');
    tikTekst(a, 'Ja');
  };
  const HOE_4 = ['boek', 'boek', 'toeval', 'zoek'], HOE_9 = HOE_4.concat(['zoek', null, 'zoek', 'toeval', 'zoek']), HOE_10 = HOE_9.concat(['zoek']);
  /* Elk soort einde met vaste zetten: het kind speelt kind, Turbo zet bij elke halve zet wat turbo zegt, en doe brengt het
     einde. Een potje uit opslag begint met de kaart Verder, anders met de knop van zijn niveau. Daarna: hoeveel halve zetten
     Zet terug terugneemt, het merk, de zin in de strook, de kosten voor en na, en hoeveel zetten van Turbo hun hoe houden. */
  const NA_EINDE = [
    { soort: 'het kind zet mat', niveau: 2, kind: ['e2e4', 'd2d4'], turbo: { 1: 'f7f6', 3: 'g7g5' },
      doe: async function (a) { await zetEnWacht(a, 'd1h5'); }, reden: 'mat', terug: 1, merk: { xp: 100 }, zin: TERUG_GETELD,
      kostenVoor: ['0', '2'], kostenNa: ['0', '2'], hoeNa: 2 },
    { soort: 'Turbo zet mat', niveau: 2, kind: ['f2f3'], turbo: { 1: 'e7e5', 3: 'd8h4' },
      doe: async function (a) { await zetEnWacht(a, 'g2g4'); }, reden: 'mat', terug: 2, merk: { xp: 15 }, zin: TERUG_GETELD,
      kostenVoor: ['0', '2'], kostenNa: ['0'], hoeNa: 1 },
    { soort: 'pat', opslag: function () { return opslagMetRecord(2, PAT_NA_19, { maat: 1, kosten: { 16: verwachteKost(PAT_NA_19.slice(0, 16), 'b8c8') }, hoe: HOE_9, tips: 2 }); },
      kind: [], doe: async function (a) { await zetEnWacht(a, 'c8e6'); }, reden: 'pat', terug: 1, merk: { xp: 30 }, zin: TERUG_GETELD,
      kostenVoor: ['16', '18'], kostenNa: ['16'], hoeNa: 9 },
    { soort: 'opgeven op de eigen beurt', opslag: function () { return opslagMetRecord(2, TWINTIG, { maat: 1, kosten: { 18: verwachteKost(TWINTIG.slice(0, 18), 'b2b4') }, hoe: HOE_10, tips: 1 }); },
      kind: ['a3a4'], turbo: { 21: 'a6a5' }, doe: geefOp, terug: 2, merk: { xp: 15 }, zin: TERUG_GETELD,
      kostenVoor: ['18', '20'], kostenNa: ['18'], hoeNa: 10 },
    { soort: 'opgeven tijdens de voorspelvraag', vraag: true,
      opslag: function () { return opslagMetRecord(2, VOOR_VRAAG, { maat: 1, kosten: { 6: verwachteKost(VOOR_VRAAG.slice(0, 6), 'd2d3') }, hoe: HOE_4, tips: 2 }); },
      kind: [], turbo: { 9: 'd6e5' },
      doe: async function (a, check) {
        await zetEnWacht(a, 'f3e5');
        check('testopzet: Turbo vraagt en wacht', a.get('BD.mode') === 'predict' && a.get('session.S.hist.length') === 9);
        await geefOp(a);
      }, terug: 1, merk: null, zin: TERUG_ZIN, kostenVoor: ['6', '8'], kostenNa: ['6'], hoeNa: 4 },
    { soort: 'opgeven terwijl Turbo nadenkt', opslag: function () { return opslagMetRecord(2, TWINTIG, { maat: 1, kosten: { 18: verwachteKost(TWINTIG.slice(0, 18), 'b2b4') }, hoe: HOE_10 }); },
      kind: [], turbo: { 21: 'a6a5' }, doe: async function (a) { zet(a, 'a3a4'); geefMeteenOp(a); },
      terug: 1, merk: { xp: 15 }, zin: TERUG_GETELD, kostenVoor: ['18', '20'], kostenNa: ['18'], hoeNa: 10,
      daarna: function (check, a, turbo) { check('Turbo koos nooit een zet (' + JSON.stringify(turbo.keuzes) + ')', turbo.keuzes.length === 0); } },
    { soort: 'remise afgesproken', opslag: function () {
      return opslagMetRecord(2, TWINTIG, { maat: 1, kosten: { 16: verwachteKost(TWINTIG.slice(0, 16), 'a2a3'), 18: verwachteKost(TWINTIG.slice(0, 18), 'b2b4') }, hoe: HOE_10, tips: 2 });
    }, kind: [], doe: biedRemise, terug: 2, merk: { xp: 30 }, zin: TERUG_GETELD, kostenVoor: ['16', '18'], kostenNa: ['16'], hoeNa: 9 },
    { soort: 'drie keer dezelfde stelling na de zet van het kind', niveau: 2, kind: ['e2e4', 'g1f3', 'f3g1', 'g1f3'], turbo: { 1: 'g8f6', 3: 'f6g8', 5: 'g8f6', 7: 'f6g8' },
      doe: async function (a) { await zetEnWacht(a, 'f3g1'); }, reden: 'herhaling', terug: 1, merk: null, zin: HERHAAL_NU,
      kostenVoor: ['0', '2', '4', '6', '8'], kostenNa: ['0', '2', '4', '6'], hoeNa: 4 },
    { soort: 'drie keer dezelfde stelling na de zet van Turbo', niveau: 2, kind: ['g1f3', 'f3g1', 'g1f3'], turbo: { 1: 'g8f6', 3: 'f6g8', 5: 'g8f6', 7: 'f6g8' },
      doe: async function (a) { await zetEnWacht(a, 'f3g1'); }, reden: 'herhaling', terug: 2, merk: null, zin: HERHAAL_NU,
      kostenVoor: ['0', '2', '4', '6'], kostenNa: ['0', '2', '4'], hoeNa: 3 },
    { soort: 'het kind zet mat in een potje met een merk dat niet te lezen is', opslag: function () { return opslagMetRecord(2, MAT_DOOR_KIND, { geteld: 'kapot' }); },
      kind: [], doe: async function (a) { await zetEnWacht(a, 'd1h5'); }, reden: 'mat', terug: 1, merk: { xp: 0 }, zin: TERUG_GETELD,
      kostenVoor: [], kostenNa: [], hoeNa: 2 }
  ];
  const zetTerugNa = async function (check, e) {
    Math.random = function () { return 0.5; };
    const turbo = vasteTurbo(e.turbo || {});
    try {
      let a;
      if (e.opslag) {
        a = e.vraag ? metVraag(e.opslag()) : nieuwKind({ opslag: e.opslag() });
        await wacht();
        a.tik('verderKaart');
        await wacht();
      } else {
        a = nieuwKind();
        await startPotje(a, e.niveau);
      }
      for (const z of e.kind) check('testopzet: het kind speelt ' + z, !a.get('session.over') && await zetEnWacht(a, z));
      await e.doe(a, check);
      await wacht();
      check('testopzet: het potje is uit en de eindkaart staat er', a.get('!!session.over') && zichtbaar(a, 'eindkaart'));
      if (e.reden) check('testopzet: het einde is ' + e.reden + ' (' + a.get('gameEnd(session.S).reason') + ')', a.get('gameEnd(session.S).reason') === e.reden);
      const voor = { zetten: a.get('session.S.hist.map(function (u) { return moveKey(u.m); })'), kosten: kostenInPotje(a) || {}, hoe: a.get('hoeInPotje(session.S)'),
        tips: a.get('session.tips'), momenten: a.get('JSON.parse(JSON.stringify(session.momenten || {}))'), stap: a.get('session.sterkte'),
        inhoud: a.get('JSON.parse(JSON.stringify(potjeInhoud()))') };
      check('testopzet: de kosten bij het einde (' + JSON.stringify(Object.keys(voor.kosten)) + ')', JSON.stringify(Object.keys(voor.kosten)) === JSON.stringify(e.kostenVoor));
      check('onder het bord: Bekijk het bord en Zet terug (' + JSON.stringify(rijOnder(a)) + ')', JSON.stringify(rijOnder(a)) === JSON.stringify(RIJ_NA_EINDE));
      await halveSeconde();
      /* een meter die bij het einde vol was, begint na Zet terug opnieuw */
      a.ev('patFull = true; $("patTrack").classList.add("full")');
      const schaak = telSchaak(a);
      tikTekst(a, 'Zet terug');
      await wacht();
      const nu = voor.zetten.slice(0, voor.zetten.length - e.terug);
      check(e.terug + (e.terug === 1 ? ' halve zet' : ' halve zetten') + ' terug, en het kind is aan zet (' + a.get('session.S.hist.length') + ')',
        JSON.stringify(a.get('session.S.hist.map(function (u) { return moveKey(u.m); })')) === JSON.stringify(nu) && a.get('session.S.turn') === 'w');
      check('het bord op het scherm is de stelling van nu', bordOpScherm(a) === bordVan(nu));
      check('de kaart is dicht en het potje loopt: het bord wacht op het kind', !zichtbaar(a, 'eindkaart') && !a.get('session.over') && a.get('BD.mode') === 'move');
      check('de hulpjes: Denkwolk, Speurbril ' + voor.tips + ' en Zet terug, alle drie te tikken (' + JSON.stringify(knopTeksten(a)) + ')', kanTikken(a, 'Denkwolk') &&
        kanTikken(a, 'Speurbril') && kanTikken(a, 'Zet terug') && knopTeksten(a).some(function (t) { return new RegExp('Speurbril\\D*' + voor.tips).test(t); }) &&
        !kanTikken(a, 'Bekijk het bord') && !kanTikken(a, 'Uitslag') && !kanTikken(a, 'Revanche'));
      check('de denkmeter staat er en begint opnieuw, en ✔ bewaard', zichtbaar(a, 'patience') && a.get('patFull') === false && !a.el('patTrack').classList.contains('full') &&
        zichtbaar(a, 'bewaard') && tekstVan(a, 'bewaard') === '✔ bewaard');
      check('schaak klinkt alleen als het kind nu schaak staat (' + schaak() + ')', schaak() === (a.get('inCheck(session.S)') ? 1 : 0));
      check('de balk zegt het verschil van nu (' + tekstVan(a, 'verschil') + ')', balkKlopt(a));
      check('de strook: "' + e.zin + '" (' + strookZin(a) + ')', strookZin(a) === e.zin);
      const r = turboPotje(a, sleutelVan(voor.stap)), kosten = {};
      const rest = function (o) { const x = Object.assign({}, o); ['moves', 'kosten', 'hoe', 'updated'].forEach(function (k) { delete x[k]; }); return vastJSON(x); };
      check('verder staat het potje bewaard zoals bij het einde: begin, stap, Speurbril, remise, trucs, herhaling en merk (' + (r && rest(r)) + ')',
        !!r && rest(r) === rest(voor.inhoud));
      for (const k of e.kostenNa) kosten[k] = voor.kosten[k];
      check('bewaard met de zetten van nu', !!r && JSON.stringify(r.moves) === JSON.stringify(nu));
      check(e.merk ? 'met het merk ' + JSON.stringify(e.merk) + ' (' + JSON.stringify(r && r.geteld) + ')' : 'zonder merk', !!r && (e.merk ? JSON.stringify(r.geteld) === JSON.stringify(e.merk) : !('geteld' in r)));
      check('de kosten van de teruggenomen zetten zijn weg, de andere onveranderd (' + JSON.stringify(Object.keys((r && r.kosten) || {})) + ')',
        !!r && vastJSON(r.kosten) === vastJSON(kosten) && vastJSON(kostenInPotje(a)) === vastJSON(kosten));
      check('hoe Turbo koos, alleen voor zijn zetten die er nog staan (' + JSON.stringify(r && r.hoe) + ')', !!r && r.hoe.length === e.hoeNa &&
        JSON.stringify(r.hoe) === JSON.stringify(voor.hoe.slice(0, e.hoeNa)));
      const momenten = {};
      for (const k in voor.momenten) if (+k < nu.length) momenten[k] = voor.momenten[k];
      check('de momenten van de teruggenomen zetten zijn weg', vastJSON(a.get('JSON.parse(JSON.stringify(session.momenten || {}))')) === vastJSON(momenten));
      const van = a.get('legalMoves(session.S)[0].from');
      tikVeld(a, van);
      check('het kind kan zetten: een tik op een stuk laat zijn velden zien', a.get('BD.sel') === van && a.get('BD.dots.size') > 0);
      if (e.daarna) e.daarna(check, a, turbo);
    } finally { turbo.terug(); }
  };
  for (const e of NA_EINDE) {
    await regel('[7.9.2] Zet terug na het einde (' + e.soort + '): ' + e.terug + (e.terug === 1 ? ' halve zet' : ' halve zetten') +
      ' terug, het kind is aan zet, en het potje loopt verder met zijn merk, de hulpjes en zijn kosten', async function (check) { await zetTerugNa(check, e); });
  }

  await regel('[7.9.1] Zet terug komt pas met de eindkaart', async function (check) {
    Math.random = function () { return 0.5; };
    const a = await opentPotje(opslagMetRecord(2, MAT_DOOR_KIND));
    zet(a, 'd1h5');
    check('testopzet: mat, en de kaart is er nog niet', a.get('!!session.over') && !zichtbaar(a, 'eindkaart'));
    check('nog niets onder het bord (' + JSON.stringify(rijOnder(a)) + ')', rijOnder(a).length === 0 && !kanTikken(a, 'Zet terug'));
    await wacht();
    check('met de kaart: Bekijk het bord en Zet terug (' + JSON.stringify(rijOnder(a)) + ')', zichtbaar(a, 'eindkaart') && JSON.stringify(rijOnder(a)) === JSON.stringify(RIJ_NA_EINDE));
  });
  await regel('[7.9.1] ligt de kaart opzij, dan staat Zet terug niet onder het bord; Uitslag brengt de kaart en Zet terug terug', async function (check) {
    Math.random = function () { return 0.5; };
    const a = await opentPotje(opslagMetRecord(2, MAT_DOOR_KIND));
    await zetEnWacht(a, 'd1h5');
    check('testopzet: de kaart met Bekijk het bord en Zet terug', zichtbaar(a, 'eindkaart') && JSON.stringify(rijOnder(a)) === JSON.stringify(RIJ_NA_EINDE));
    tikTekst(a, 'Bekijk het bord');
    await wacht();
    check('de kaart ligt opzij, en onder het bord de knoppen van het terugkijken zonder Zet terug (' + JSON.stringify(rijOnder(a)) + ')', !zichtbaar(a, 'eindkaart') &&
      JSON.stringify(rijOnder(a)) === '["◀","▶","Uitslag"]');
    tikTekst(a, 'Uitslag');
    await wacht();
    check('Uitslag: de kaart, en weer Bekijk het bord en Zet terug (' + JSON.stringify(rijOnder(a)) + ')', zichtbaar(a, 'eindkaart') && JSON.stringify(rijOnder(a)) === JSON.stringify(RIJ_NA_EINDE));
  });
  await regel('[7.9.1] in de stappen van de les staat geen Zet terug; Uitslag brengt hem terug', async function (check) {
    Math.random = function () { return 0.5; };
    const a = await opentPotje(metAlleKosten(1, LOPER_GEPAKT));
    await zetEnWacht(a, 'd1h5');
    check('testopzet: de kaart met Leermoment, en Zet terug onder het bord', zichtbaar(a, 'eindkaart') && kanTikken(a, 'Leermoment') && kanTikken(a, 'Zet terug'));
    tikTekst(a, 'Leermoment');
    await wacht();
    let stap = 1;
    for (; stap < 10; stap++) {
      check('stap ' + stap + ': Uitslag, geen Zet terug (' + JSON.stringify(rijOnder(a)) + ')', kanTikken(a, 'Uitslag') && !kanTikken(a, 'Zet terug'));
      if (!kanTikken(a, 'Verder')) break;
      tikTekst(a, 'Verder');
      await wacht();
    }
    check('testopzet: de laatste stap, met Nog eens (stap ' + stap + ')', kanTikken(a, 'Nog eens') && stap > 1);
    tikTekst(a, 'Uitslag');
    await wacht();
    check('Uitslag: de kaart, en weer Bekijk het bord en Zet terug (' + JSON.stringify(rijOnder(a)) + ')', zichtbaar(a, 'eindkaart') && JSON.stringify(rijOnder(a)) === JSON.stringify(RIJ_NA_EINDE));
  });
  await regel('[7.9.1] een potje zonder zet van het kind: na het opgeven geen Zet terug', async function (check) {
    Math.random = function () { return 0.5; };
    const a = nieuwKind();
    await startPotje(a, 2);
    await geefOp(a);
    check('testopzet: opgegeven voor de eerste zet, de kaart staat er', a.get('!!session.over && session.S.hist.length === 0') && zichtbaar(a, 'eindkaart'));
    check('onder het bord alleen Bekijk het bord (' + JSON.stringify(rijOnder(a)) + ')', JSON.stringify(rijOnder(a)) === '["👀 Bekijk het bord"]');
  });

  /* de beurt van Turbo na een truc wacht 1,1 s en de kaart komt na 0,9 s; een tik op Zet terug ertussen doet niets, want zijn
     rij staat er dan nog geen halve seconde */
  await regel('[7.9.2] een truc vlak voor het opgeven: de beurt van Turbo die nog wachtte, zet na Zet terug niets op de beurt van het kind', async function (check) {
    Math.random = function () { return 0.5; };
    const turbo = vasteTurbo({ 4: 'a2a3', 5: 'a7a6' });
    try {
      const a = await opentPotje(opslagMetRecord(2, ['b1c3', 'e7e6', 'c3b5', 'd8e7']));
      /* twee keer in een potje: de tweede keer moet een timer van voor het tweede einde ook niets meer doen */
      for (const keer of [1, 2]) {
        zet(a, 'b5c7');
        check(keer + 'e keer, testopzet: de vork telt als truc, en Turbo begon nog niet', a.get('P.c.pat.vork') === keer && turbo.keuzes.length === 0);
        geefMeteenOp(a);
        await wacht(950);
        check(keer + 'e keer, testopzet: de eindkaart staat er, met Zet terug, en Turbo begon nog niet', zichtbaar(a, 'eindkaart') && kanTikken(a, 'Zet terug') && turbo.keuzes.length === 0);
        tikTekst(a, 'Zet terug');
        check(keer + 'e keer: een tik meteen als de kaart er is, doet niets', a.get('!!session.over') && zichtbaar(a, 'eindkaart') && a.get('session.S.hist.length') === 5);
        await halveSeconde();
        tikTekst(a, 'Zet terug');
        await wacht();
        check(keer + 'e keer: Turbo koos niets (' + JSON.stringify(turbo.keuzes) + ')', turbo.keuzes.length === 0);
        check(keer + 'e keer: het kind is aan zet, in de stand van voor de vork', a.get('session.S.hist.length') === 4 && a.get('session.S.turn') === 'w' && a.get('BD.mode') === 'move');
        check(keer + 'e keer: de trucbonus van het potje blijft geteld', (turboPotje(a, '2') || {}).patXP === keer);
      }
    } finally { turbo.terug(); }
  });
  /* zonder schrijfactie die lukte, staat er na het einde niets meer bewaard; Zet terug schrijft het potje toch */
  await regel('[7.9.2] lukte het bewaren van de laatste zet niet, dan staat het potje na Zet terug toch weer bewaard', async function (check) {
    Math.random = function () { return 0.5; };
    const o = opslagMetRecord(2, ['e2e4', 'e7e5'], { maat: 1, kosten: {}, hoe: ['boek'] }), schrijf = o.setItem;
    o.setItem = function (k, v) { if (k === POTJE && o.weiger) throw new Error('vol'); return schrijf.call(this, k, v); };
    const turbo = vasteTurbo({ 3: 'b8c6' });
    try {
      const a = await opentPotje(o);
      o.weiger = true;
      zet(a, 'g1f3');
      check('testopzet: de zet staat niet bewaard', tekstVan(a, 'bewaard') === 'niet bewaard' && JSON.stringify((turboPotje(a, '2') || {}).moves) === '["e2e4","e7e5"]');
      geefMeteenOp(a);
      o.weiger = false;
      await wacht();
      check('testopzet: opgegeven, de kaart met Zet terug, en er staat geen potje meer', zichtbaar(a, 'eindkaart') && kanTikken(a, 'Zet terug') && !turboPotje(a, '2'));
      await halveSeconde();
      tikTekst(a, 'Zet terug');
      await wacht();
      const r = turboPotje(a, '2');
      check('na Zet terug staat het potje weer bewaard (' + JSON.stringify(r && r.moves) + ')', !!r && JSON.stringify(r.moves) === '["e2e4","e7e5"]' && tekstVan(a, 'bewaard') === '✔ bewaard');
      const b = herlaad(a);
      await wacht();
      check('na een herlading noemt de Verder-kaart het potje', tekstVan(b, 'verder').indexOf('Verder: je potje tegen Turbo ') >= 0);
    } finally { turbo.terug(); }
  });

  await regel('[7.9.2] na Zet terug na het einde begint de denkmeter opnieuw: een zet drie tellen later geeft geen denk-bonus, een zet na twaalf tellen wel', async function (check) {
    Math.random = function () { return 0.5; };
    let meter = null;
    try {
      meter = echteMeter();
      const a = await opentPotje(opslagMetRecord(2, MAT_DOOR_KIND));
      await wacht(13000);
      check('testopzet: de meter loopt vol', meterVol(a));
      await zetEnWacht(a, 'd1h5');
      check('testopzet: mat, met de kaart', a.get('!!session.over') && zichtbaar(a, 'eindkaart'));
      await halveSeconde();
      tikTekst(a, 'Zet terug');
      await wacht(3000);
      check('drie tellen na Zet terug loopt de meter, maar is hij nog niet vol', !meterVol(a) && a.get('session.S.hist.length') === 4);
      const voor = verdiendNu(a);
      await zetEnWacht(a, 'd1h5');
      check('een zet drie tellen na Zet terug: geen denk-bonus (' + alsTekst(verschilVerdiend(voor, verdiendNu(a))) + ')', alsTekst(verschilVerdiend(voor, verdiendNu(a))) === '[]');
      await halveSeconde();
      tikTekst(a, 'Zet terug');
      await wacht(13000);
      check('twaalf tellen na Zet terug is de meter weer vol', meterVol(a));
      const voor2 = verdiendNu(a);
      await zetEnWacht(a, 'd1h5');
      check('dan geeft de zet de denk-bonus (' + alsTekst(verschilVerdiend(voor2, verdiendNu(a))) + ')', alsTekst(verschilVerdiend(voor2, verdiendNu(a))) === alsTekst({ xp: 5, 'c.patienceBonus': 1 }));
    } finally { if (meter) meter.terug(); }
  });
  await regel('[7.9.2] Zet terug tijdens het potje begint de denkmeter ook opnieuw: een zet drie tellen later geeft geen denk-bonus', async function (check) {
    Math.random = function () { return 0.5; };
    let meter = null, turbo = null;
    try {
      meter = echteMeter();
      turbo = vasteTurbo({ 3: 'b8c6' });
      const a = await opentPotje(opslagMetRecord(2, ['e2e4', 'e7e5']));
      await zetEnWacht(a, 'g1f3');
      check('testopzet: Turbo zette', a.get('session.S.hist.length') === 4);
      await wacht(13000);
      check('testopzet: de meter loopt vol', meterVol(a));
      tikTekst(a, 'Zet terug');
      await wacht(3000);
      check('drie tellen na Zet terug loopt de meter, maar is hij nog niet vol', !meterVol(a) && a.get('session.S.hist.length') === 2);
      const voor = verdiendNu(a);
      zet(a, 'g1f3');
      check('een zet drie tellen na Zet terug: geen denk-bonus (' + alsTekst(verschilVerdiend(voor, verdiendNu(a))) + ')', alsTekst(verschilVerdiend(voor, verdiendNu(a))) === '[]');
      await wacht();
    } finally { if (turbo) turbo.terug(); if (meter) meter.terug(); }
  });
  await regel('[7.9.2] in een potje dat van zijn einde terugkwam, werkt Zet terug zoals in elk potje: twee halve zetten, de zin van Zet terug, het merk blijft', async function (check) {
    Math.random = function () { return 0.5; };
    const turbo = vasteTurbo({ 5: 'a7a6' });
    try {
      const a = await opentPotje(opslagMetRecord(2, MAT_DOOR_KIND));
      await zetEnWacht(a, 'd1h5');
      await halveSeconde();
      tikTekst(a, 'Zet terug');
      await wacht();
      await zetEnWacht(a, 'a2a3');
      check('testopzet: het potje liep verder en Turbo zette', a.get('session.S.hist.length') === 6 && !a.get('session.over'));
      tikTekst(a, 'Zet terug');
      await wacht();
      const r = turboPotje(a, '2');
      check('twee halve zetten terug', JSON.stringify(a.get('session.S.hist.map(function (u) { return moveKey(u.m); })')) === JSON.stringify(MAT_DOOR_KIND));
      check('de strook: "' + TERUG_ZIN + '" (' + strookZin(a) + ')', strookZin(a) === TERUG_ZIN);
      check('bewaard met de zetten van nu en het merk (' + JSON.stringify(r && r.geteld) + ')', !!r && JSON.stringify(r.moves) === JSON.stringify(MAT_DOOR_KIND) &&
        JSON.stringify(r.geteld) === JSON.stringify({ xp: 100 }));
      check('de Speurbril houdt er drie', a.get('session.tips') === 3 && kanTikken(a, 'Speurbril'));
    } finally { turbo.terug(); }
  });
  await regel('[7.9.2] Zet terug terwijl Turbo nadenkt doet niets: Turbo zet, en het potje staat met beide zetten bewaard', async function (check) {
    Math.random = function () { return 0.5; };
    const turbo = vasteTurbo({ 1: 'e7e5', 3: 'b8c6' });
    try {
      const a = await opentPotje(opslagMetRecord(2, ['e2e4', 'e7e5']));
      zet(a, 'g1f3');
      check('testopzet: Turbo is aan de beurt en Zet terug staat aan', a.get('session.S.turn') === 'b' && a.get('BD.mode') === 'off' && kanTikken(a, 'Zet terug'));
      tikTekst(a, 'Zet terug');
      check('de tik neemt niets terug', a.get('session.S.hist.length') === 3);
      await wacht();
      const zetten = ['e2e4', 'e7e5', 'g1f3', 'b8c6'];
      check('Turbo zette, en het kind is aan zet', JSON.stringify(a.get('session.S.hist.map(function (u) { return moveKey(u.m); })')) === JSON.stringify(zetten) && a.get('session.S.turn') === 'w');
      check('het potje staat met beide zetten bewaard', JSON.stringify((turboPotje(a, '2') || {}).moves) === JSON.stringify(zetten));
    } finally { turbo.terug(); }
  });
  await regel('[7.9.2] Zet terug tijdens het potje neemt een slag terug, en de balk zegt het verschil van nu', async function (check) {
    Math.random = function () { return 0.5; };
    const turbo = vasteTurbo({ 3: 'd5e4' });
    try {
      const a = await opentPotje(opslagMetRecord(2, ['e2e4', 'd7d5']));
      await zetEnWacht(a, 'b1c3');
      check('testopzet: Turbo sloeg op e4, en de balk zegt Turbo +1 (' + tekstVan(a, 'verschil') + ')', a.get('session.S.hist.length') === 4 && /Turbo\s*\+1/.test(tekstVan(a, 'verschil')));
      tikTekst(a, 'Zet terug');
      await wacht();
      check('na Zet terug staat er weer evenveel, en de balk zegt niets (' + tekstVan(a, 'verschil') + ')', a.get('session.S.hist.length') === 2 && tekstVan(a, 'verschil').trim() === '');
    } finally { turbo.terug(); }
  });
  await regel('[7.9.2] een potje met één zet van het kind, opgegeven terwijl Turbo nadenkt: Zet terug staat er, en daarna is het bord leeg, het kind aan zet en er staat geen potje bewaard', async function (check) {
    Math.random = function () { return 0.5; };
    const turbo = vasteTurbo({ 1: 'e7e5' });
    try {
      const a = nieuwKind();
      await startPotje(a, 2);
      zet(a, 'e2e4');
      geefMeteenOp(a);
      await wacht();
      check('testopzet: opgegeven na één halve zet, met de kaart', a.get('!!session.over && session.S.hist.length === 1') && zichtbaar(a, 'eindkaart'));
      check('onder het bord: Bekijk het bord en Zet terug (' + JSON.stringify(rijOnder(a)) + ')', JSON.stringify(rijOnder(a)) === JSON.stringify(RIJ_NA_EINDE));
      await halveSeconde();
      tikTekst(a, 'Zet terug');
      await wacht();
      check('het bord is leeg van zetten en het kind is aan zet', a.get('session.S.hist.length') === 0 && a.get('session.S.turn') === 'w' && a.get('BD.mode') === 'move' &&
        bordOpScherm(a) === bordVan([]));
      check('er staat geen potje bewaard', !turboPotje(a, '2') && !zichtbaar(a, 'bewaard'));
      check('de strook: "' + TERUG_ZIN + '" (' + strookZin(a) + ')', strookZin(a) === TERUG_ZIN);
      check('Turbo koos niets', turbo.keuzes.length === 0);
    } finally { turbo.terug(); }
  });

  await regel('[7.9.6] twee tikken op Zet terug na het einde: de tweede neemt nog eens terug, zoals twee tikken in een potje, en de Speurbril blijft', async function (check) {
    Math.random = function () { return 0.5; };
    const a = await opentPotje(opslagMetRecord(2, MAT_DOOR_KIND));
    await zetEnWacht(a, 'd1h5');
    check('testopzet: mat, met Zet terug', a.get('!!session.over') && kanTikken(a, 'Zet terug'));
    await halveSeconde();
    const label = a.get('actionBtns.terugNaEinde.textContent');
    tikTekst(a, 'Zet terug');
    check('Zet terug na het einde droeg het label van het hulpje, de pijl boven de woorden (' + JSON.stringify(label) + ')', label === '↩\nZet terug' && label === a.get('actionBtns.undo.textContent'));
    tikTekst(a, 'Zet terug');
    await wacht();
    check('eerst een halve zet terug, dan nog twee', JSON.stringify(a.get('session.S.hist.map(function (u) { return moveKey(u.m); })')) === JSON.stringify(MAT_DOOR_KIND.slice(0, 2)));
    check('de Speurbril houdt er drie', a.get('session.tips') === 3 && (turboPotje(a, '2') || {}).tips === 3);
    check('de strook: "' + TERUG_ZIN + '" (' + strookZin(a) + ')', strookZin(a) === TERUG_ZIN);
  });

  await regel('[7.9.7] Zet terug tijdens het potje naar een stelling die er al eens stond: de strook zegt dat, zoals na het einde', async function (check) {
    Math.random = function () { return 0.5; };
    const turbo = vasteTurbo({ 1: 'g8f6', 3: 'f6g8', 5: 'g8f6' });
    try {
      const a = nieuwKind();
      await startPotje(a, 2);
      for (const z of ['g1f3', 'f3g1', 'g1f3']) await zetEnWacht(a, z);
      check('testopzet: zes halve zetten, het kind is aan zet', a.get('session.S.hist.length') === 6 && a.get('session.S.turn') === 'w');
      tikTekst(a, 'Zet terug');
      await wacht();
      check('testopzet: twee halve zetten terug, naar de beginstelling voor de tweede keer', a.get('session.S.hist.length') === 4 && bordOpScherm(a) === bordVan([]));
      check('de strook: "' + HERHAAL_NU + '" (' + strookZin(a) + ')', strookZin(a) === HERHAAL_NU);
      check('en het potje onthoudt dat de regel er stond', (turboPotje(a, '2') || {}).herhaalGezegd === 4);
    } finally { turbo.terug(); }
  });

  /* 1.Pf3 Pf6 2.Pg1 Pg8: de beginstelling voor de tweede keer, met de regel. 3.Pc3 Pc6 4.Pf3 Pf6 5.Pg1 Pg8: de stelling na
     3...Pc6 voor de tweede keer, weer met de regel. Twee halve zetten terug staat een stelling die er nog niet stond. */
  const TWEEDE_KEER_TWEE = { kind: ['g1f3', 'f3g1', 'b1c3', 'g1f3', 'f3g1'], turbo: { 1: 'g8f6', 3: 'f6g8', 5: 'b8c6', 7: 'g8f6', 9: 'f6g8' } };
  for (const naEinde of [false, true]) {
    await regel('[7.9.7] Zet terug ' + (naEinde ? 'na het einde' : 'tijdens het potje') + ' naar een stelling die er nog niet stond: de strook zegt niets over een oudere tweede keer', async function (check) {
      Math.random = function () { return 0.5; };
      const turbo = vasteTurbo(TWEEDE_KEER_TWEE.turbo);
      try {
        const a = nieuwKind();
        await startPotje(a, 2);
        for (const z of TWEEDE_KEER_TWEE.kind) await zetEnWacht(a, z);
        check('testopzet: tien halve zetten, de regel staat er, en het potje onthoudt dat (' + strookZin(a) + ')', a.get('session.S.hist.length') === 10 &&
          strookZin(a) === HERHAAL_NU && (turboPotje(a, '2') || {}).herhaalGezegd === 10);
        if (naEinde) {
          await geefOp(a);
          check('testopzet: opgegeven, met de kaart', a.get('!!session.over') && zichtbaar(a, 'eindkaart'));
          await halveSeconde();
        }
        tikTekst(a, 'Zet terug');
        await wacht();
        check('testopzet: acht halve zetten, en de stelling van nu stond er nog niet', a.get('session.S.hist.length') === 8 && a.get('repetitions(session.S)') === 0);
        check('de strook: "' + TERUG_ZIN + '" (' + strookZin(a) + ')', strookZin(a) === TERUG_ZIN);
        const r = turboPotje(a, '2');
        check('het bewaarde getal ligt niet voorbij het potje (' + JSON.stringify(r && r.herhaalGezegd) + ')', !!r && r.herhaalGezegd <= r.moves.length);
      } finally { turbo.terug(); }
    });
  }

  await regel('[7.9.8] een tik op Zet terug meteen als de eindkaart verschijnt of 0,4 seconde later, doet niets; na 0,6 seconde neemt hij terug', async function (check) {
    Math.random = function () { return 0.5; };
    const a = await opentPotje(opslagMetRecord(2, MAT_DOOR_KIND));
    zet(a, 'd1h5');
    await wacht(900);
    check('testopzet: de kaart is net verschenen, met Zet terug', zichtbaar(a, 'eindkaart') && kanTikken(a, 'Zet terug'));
    tikTekst(a, 'Zet terug');
    check('de tik doet niets: de kaart ligt er en het potje is uit', zichtbaar(a, 'eindkaart') && a.get('!!session.over && session.S.hist.length === 5'));
    setTimeout(function () {}, 400);
    await wacht(400);
    tikTekst(a, 'Zet terug');
    check('na 0,4 seconde doet een tik ook niets', zichtbaar(a, 'eindkaart') && a.get('!!session.over && session.S.hist.length === 5'));
    setTimeout(function () {}, 200);
    await wacht(200);
    tikTekst(a, 'Zet terug');
    await wacht();
    check('na 0,6 seconde neemt hij terug', !zichtbaar(a, 'eindkaart') && a.get('!session.over && session.S.hist.length === 4'));
  });
  await regel('[7.9.8] Uitslag na het bord bekijken, en meteen een tik op Zet terug: die doet niets; een halve seconde later neemt hij terug', async function (check) {
    Math.random = function () { return 0.5; };
    const a = await opentPotje(opslagMetRecord(2, MAT_DOOR_KIND));
    await zetEnWacht(a, 'd1h5');
    await halveSeconde();
    tikTekst(a, 'Bekijk het bord');
    await wacht();
    tikTekst(a, 'Uitslag');
    tikTekst(a, 'Zet terug');
    await wacht(100);
    check('de tweede tik doet niets: de kaart ligt er, met Bekijk het bord en Zet terug, en het potje is uit', zichtbaar(a, 'eindkaart') &&
      JSON.stringify(rijOnder(a)) === JSON.stringify(RIJ_NA_EINDE) && a.get('!!session.over && session.S.hist.length === 5'));
    await halveSeconde();
    tikTekst(a, 'Zet terug');
    await wacht();
    check('een halve seconde later neemt hij terug', !zichtbaar(a, 'eindkaart') && a.get('!session.over && session.S.hist.length === 4'));
  });
  await regel('[7.9.8] Uitslag in de laatste stap van de les, en meteen een tik op Zet terug: die doet niets; een halve seconde later neemt hij terug', async function (check) {
    Math.random = function () { return 0.5; };
    const a = await opentPotje(metAlleKosten(1, LOPER_GEPAKT));
    await zetEnWacht(a, 'd1h5');
    tikTekst(a, 'Leermoment');
    await wacht();
    for (let i = 0; i < 10 && kanTikken(a, 'Verder'); i++) { tikTekst(a, 'Verder'); await wacht(); }
    check('testopzet: de laatste stap, met Nog eens en Uitslag', kanTikken(a, 'Nog eens') && kanTikken(a, 'Uitslag'));
    await halveSeconde();
    tikTekst(a, 'Uitslag');
    tikTekst(a, 'Zet terug');
    await wacht(100);
    check('de tweede tik doet niets: de kaart ligt er en het potje is uit', zichtbaar(a, 'eindkaart') && a.get('!!session.over') &&
      a.get('session.S.hist.length') === LOPER_GEPAKT.length + 1);
    await halveSeconde();
    tikTekst(a, 'Zet terug');
    await wacht();
    check('een halve seconde later neemt hij terug', !zichtbaar(a, 'eindkaart') && a.get('!session.over') && a.get('session.S.hist.length') === LOPER_GEPAKT.length);
  });

  await regel('[7.9.3] Zet terug na een mat, en weer mat: het tweede einde telt niets, alleen de denk-bonus komt erbij, de kaart zegt dat het potje al telde, en Zet terug staat er weer', async function (check) {
    Math.random = function () { return 0.5; };
    const a = await opentPotje(opslagMetRecord(2, MAT_DOOR_KIND));
    const begin = verdiendNu(a);
    await zetEnWacht(a, 'd1h5');
    const einde = verdiendNu(a), eerst = verschilVerdiend(begin, einde);
    check('testopzet: het eerste einde telde (' + alsTekst(eerst) + ')', eerst.xp === 100 && eerst.wins === 1);
    await halveSeconde();
    tikTekst(a, 'Zet terug');
    await wacht();
    const terug = verdiendNu(a);
    check('Zet terug telt niets (' + alsTekst(verschilVerdiend(einde, terug)) + ')', alsTekst(verschilVerdiend(einde, terug)) === '[]');
    a.ev('patFull = true');
    await zetEnWacht(a, 'd1h5');
    check('testopzet: weer mat, met de kaart', a.get('!!session.over') && zichtbaar(a, 'eindkaart'));
    check('alleen de denk-bonus (' + alsTekst(verschilVerdiend(terug, verdiendNu(a))) + ')', alsTekst(verschilVerdiend(terug, verdiendNu(a))) === alsTekst({ xp: 5, 'c.patienceBonus': 1 }));
    check('de kaart zegt dat het potje al telde (' + tekstVan(a, 'eindkaart') + ')', tekstVan(a, 'eindkaart').indexOf(TELDE_AL + ' Die 100 XP heb je nog!') >= 0);
    check('Zet terug staat er weer', JSON.stringify(rijOnder(a)) === JSON.stringify(RIJ_NA_EINDE));
  });
  await regel('[7.9.3] Zet terug, herladen en dan mat: het einde telt niets en de kaart zegt dat het potje al telde', async function (check) {
    Math.random = function () { return 0.5; };
    const a = await opentPotje(opslagMetRecord(2, MAT_DOOR_KIND));
    await zetEnWacht(a, 'd1h5');
    await halveSeconde();
    tikTekst(a, 'Zet terug');
    await wacht();
    check('testopzet: bewaard met het merk', JSON.stringify((turboPotje(a, '2') || {}).geteld) === JSON.stringify({ xp: 100 }));
    const b = herlaad(a);
    await wacht();
    b.tik('verderKaart');
    await wacht();
    check('testopzet: het potje gaat verder', b.get('!!session && session.S.hist.length === 4 && !session.over'));
    const voor = verdiendNu(b);
    await zetEnWacht(b, 'd1h5');
    check('testopzet: mat, met de kaart', b.get('!!session.over') && zichtbaar(b, 'eindkaart'));
    check('niets veranderd (' + alsTekst(verschilVerdiend(voor, verdiendNu(b))) + ')', alsTekst(verschilVerdiend(voor, verdiendNu(b))) === '[]');
    check('de kaart zegt dat het potje al telde', tekstVan(b, 'eindkaart').indexOf(TELDE_AL + ' Die 100 XP heb je nog!') >= 0);
  });
  for (const [patXP, verwacht] of [[0, { xp: 10, 'c.pat.vork': 1 }], [3, { 'c.pat.vork': 1 }]]) {
    await regel('[7.9.3] na Zet terug geeft een truc XP zoals in elk potje, tot drie per potje: met ' + patXP + ' al gekregen ' + alsTekst(verwacht), async function (check) {
      Math.random = function () { return 0.5; };
      const turbo = vasteTurbo({ 3: 'd8e7' });
      try {
        const a = await opentPotje(opslagMetRecord(2, ['b1c3', 'e7e6', 'c3b5', 'd8e7'], { patXP: patXP }));
        await geefOp(a);
        check('testopzet: opgegeven, met Zet terug', a.get('!!session.over') && kanTikken(a, 'Zet terug'));
        await halveSeconde();
        tikTekst(a, 'Zet terug');
        await wacht();
        check('testopzet: twee halve zetten terug', a.get('session.S.hist.length') === 2);
        await zetEnWacht(a, 'c3b5');
        check('testopzet: Turbo zette zijn dame naar e7', a.get('session.S.hist.length') === 4);
        const voor = verdiendNu(a);
        await zetEnWacht(a, 'b5c7');
        check('de vork (' + alsTekst(verschilVerdiend(voor, verdiendNu(a))) + ')', alsTekst(verschilVerdiend(voor, verdiendNu(a))) === alsTekst(verwacht));
      } finally { turbo.terug(); }
    });
  }

  await regel('[7.9.4] een herlading terwijl de eindkaart er ligt: de kaart is dicht, Zet terug is weg, er staat geen potje bewaard en niets telt nog eens', async function (check) {
    Math.random = function () { return 0.5; };
    const a = await opentPotje(opslagMetRecord(2, MAT_DOOR_KIND));
    await zetEnWacht(a, 'd1h5');
    check('testopzet: de kaart met Zet terug', zichtbaar(a, 'eindkaart') && kanTikken(a, 'Zet terug'));
    check('tussen het einde en Zet terug staat niets bewaard', !turboPotje(a, '2'));
    const voor = verdiendNu(a);
    const b = herlaad(a);
    await wacht();
    check('thuis, zonder kaart en zonder Zet terug', opThuis(b) && !zichtbaar(b, 'eindkaart') && !kanTikken(b, 'Zet terug'));
    check('geen potje bewaard, en de Verder-kaart noemt er geen', !turboPotje(b, '2') && tekstVan(b, 'verder').indexOf('Verder: je potje') < 0);
    check('niets nog eens geteld (' + alsTekst(verschilVerdiend(voor, verdiendNu(b))) + ')', alsTekst(verschilVerdiend(voor, verdiendNu(b))) === '[]');
    await startPotje(b, 2);
    check('de knop Turbo begint een nieuw potje', b.get('!!session && session.S.hist.length === 0 && !session.over'));
  });

  /* ================= [7.11.x] terugkijken op een afgelopen potje tegen Turbo ================= */

  /* 1.e4 d5 2.a3 dxe4 3.Pc3 Pf6 4.d3 exd3 5.Lxd3 Dxd3 6.cxd3 e5 7.Lg5 Lxa3 8.Txa3 Pc6 9.Lxf6 gxf6 10.Pd5 Tg8 11.Pxf6+ Ke7
     12.Pxg8+ Ke6: eerst staat Turbo voor, dan het kind, tot boven de tien; twee keer schaak, en geen stelling twee keer */
  const MET_SLAGEN = ['e2e4', 'd7d5', 'a2a3', 'd5e4', 'b1c3', 'g8f6', 'd2d3', 'e4d3', 'f1d3', 'd8d3', 'c2d3', 'e7e5',
    'c1g5', 'f8a3', 'a1a3', 'b8c6', 'g5f6', 'g7f6', 'c3d5', 'h8g8', 'd5f6', 'e8e7', 'f6g8', 'e7e6'];
  /* 54 halve zetten: 3.exf6 en passant, rokade aan beide kanten (7.O-O O-O-O), 8.gxf8=P (een paard, geen dame), 11...axb3 en
     passant door Turbo, 26...b1=D, vier keer schaak, en het kind tot boven de tien voor */
  const BIJZONDER = ('e2e4 d7d5 e4e5 f7f5 e5f6 b8c6 f6g7 g8f6 g1f3 c8f5 f1b5 d8d7 e1g1 e8c8 g7f8n h8f8 d2d4 a7a5 c2c4 a5a4 b2b4 a4b3 a2b3 f8g8 ' +
    'b5c6 d7c6 b1c3 g8g2 g1g2 f5h3 g2h3 d5c4 b3c4 c6c4 c1g5 c4c3 g5f6 e7f6 d1e2 c3f3 e2f3 b7b5 d4d5 b5b4 d5d6 c7d6 h3g3 b4b3 h2h4 b3b2 ' +
    'h4h5 b2b1q f3c3 c8d7').split(' ');
  /* wat een potje bijzonder maakt: rokades, en passant en promoties, met de kleur die ze speelde */
  const soortenIn = function (zetten) {
    const S = newGame(), uit = [];
    for (const k of zetten) {
      const m = legalMoves(S).find(function (x) { return moveKey(x) === k; }), wie = S.turn === 'w' ? 'wit' : 'zwart';
      if (m.flags === 'K' || m.flags === 'Q' || m.flags === 'e' || m.promo) uit.push((m.flags === 'K' ? 'O-O' : m.flags === 'Q' ? 'O-O-O' : m.flags === 'e' ? 'e.p.' : 'promotie ' + m.promo) + ' ' + wie);
      makeMove(S, m);
    }
    return uit.join(', ');
  };
  const PUNT = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  /* het verschil in punten van de stukken op het bord na k halve zetten: die van het kind (wit) min die van Turbo */
  const verschilNa = function (zetten, k) {
    const S = naSpelen(zetten.slice(0, k));
    let v = 0;
    for (let sq = 0; sq < 128; sq++) { const p = !(sq & 0x88) && S.board[sq]; if (p) v += PUNT[p.toLowerCase()] * (isWhitePiece(p) ? 1 : -1); }
    return v;
  };
  /* Een post zoals het potje hem bewaart, zonder zoektocht: hij kost wat de test zegt (de beste zet scoort zoveel meer dan
     de gespeelde) en noemt het verschil in punten. Leesbaar: zijn zetten kunnen en zijn lijnen zijn leeg. */
  const vastePost = function (zetten, ply, cost, verschil) {
    const S = naSpelen(zetten.slice(0, ply)), z = zetten[ply];
    const b = legalMoves(S).map(moveKey).filter(function (k) { return k !== z; })[0];
    return { z: z, b: b, s: cost, e: 0, lz: [], lb: [], einde: { z: null, b: null }, d: 1, punten: { verlies: 0, winst: 0, verschil: verschil } };
  };
  const vastePosten = function (zetten, lijst) {
    const k = {};
    for (const [ply, cost, verschil] of lijst) k[ply] = vastePost(zetten, ply, cost, verschil);
    return k;
  };
  /* het bewaarde potje opent op stap 11, het kind geeft op, en de eindkaart ligt er */
  const geefOpIn = async function (zetten, extra) {
    Math.random = function () { return 0.5; };
    const a = await opentPotje(opslagMetRecord(2, zetten, extra));
    await geefOp(a);
    return a;
  };
  const metKosten = function (zetten, lijst) { return { maat: 1, kosten: vastePosten(zetten, lijst), hoe: hoeVan(Math.floor(zetten.length / 2)) }; };
  /* de knoppen onder het bord, met (uit) achter een knop die uit staat */
  const rijKijk = function (a) {
    return a.el('actionRow').children.filter(function (b) { return !tikbaar(a, b); }).map(function (b) { return knopTekst(a, b).trim() + (b.disabled ? ' (uit)' : ''); });
  };
  const laatsteZet = function (a) { return a.get('BD.last ? alg(BD.last[0]) + alg(BD.last[1]) : ""'); };
  const strookHtml = function (a) { return a.get('$("bubble").innerHTML'); };
  /* per aantal halve zetten het bord, om te zien welke stelling in beeld is */
  const bordenVan = function (zetten) { const uit = []; for (let k = 0; k <= zetten.length; k++) uit.push(bordVan(zetten.slice(0, k))); return uit; };
  const inBeeld = function (a, borden) { return borden.indexOf(bordOpScherm(a)); };
  /* met ◀ en ▶ naar de stelling na k halve zetten, zoals een kind tikt */
  const stapNaar = function (a, borden, k) {
    for (let i = 0; i < 600; i++) {
      const nu = inBeeld(a, borden);
      if (nu === k) return true;
      if (nu < 0) return false;
      tikTekst(a, nu > k ? '◀' : '▶');
    }
    return false;
  };
  /* de zin van een zet zoals de app een zet noemt */
  const zetZin = function (zetten, k) {
    const p = k - 1, S = naSpelen(zetten.slice(0, p)), m = legalMoves(S).find(function (x) { return moveKey(x) === zetten[p]; });
    return 'Zet ' + (Math.floor(p / 2) + 1) + (p % 2 === 0 ? ', jouw zet: ' : ', mijn zet: ') + '<b>' + moveNameNL(S, m) + '</b>.';
  };
  /* de grafiek zoals hij er staat: per kolom de kleur en de plek in procenten van de grafiek; de lijn en de stippen als het
     midden van hun kolom */
  const grafiekVan = function (a) {
    const g = a.el('grafiek');
    const pct = function (k, eig) { const m = new RegExp('(?:^|;)\\s*' + eig + '\\s*:\\s*(-?[\\d.]+)%').exec((k._attrs && k._attrs.style) || ''); return m ? +m[1] : null; };
    return { kolommen: g.querySelectorAll('.gk-k').map(function (k) {
      return { kleur: k.classList.contains('voor') ? 'groen' : k.classList.contains('achter') ? 'koraal' : '', links: pct(k, 'left'), breed: pct(k, 'width'), top: pct(k, 'top'), hoog: pct(k, 'height') };
    }), lijn: g.querySelectorAll('.gk-lijn').map(function (k) { return pct(k, 'left'); }),
    stippen: g.querySelectorAll('.gk-stip').map(function (k) { return pct(k, 'left'); }) };
  };
  const bijna = function (x, y) { return x !== null && y !== null && Math.abs(x - y) < 0.01; };
  /* de stippen staan in het midden van de kolom van hun halve zet */
  const stipPlekken = function (a, n) { return grafiekVan(a).stippen.map(function (x) { return Math.round(x * n / 100 - 0.5); }); };

  await regel('[7.11.1] na een potje tegen Turbo opent Bekijk het bord het terugkijken: het bord zoals het eindigde, de strook zoals hij was, ' +
    'onder het bord ◀ ▶ ⏭ Stip en Uitslag zonder Zet terug, en in de balk de grafiek in plaats van het puntenverschil', async function (check) {
    const a = await geefOpIn(MET_SLAGEN, metKosten(MET_SLAGEN, [[8, 300, 3]]));
    check('testopzet: de kaart met Bekijk het bord en Zet terug, en in de balk het puntenverschil', zichtbaar(a, 'eindkaart') &&
      JSON.stringify(rijOnder(a)) === JSON.stringify(RIJ_NA_EINDE) && zichtbaar(a, 'verschil') && /Jij\s*\+13/.test(tekstVan(a, 'verschil')) && !zichtbaar(a, 'grafiek'));
    const strook = strookHtml(a);
    tikTekst(a, 'Bekijk het bord');
    await wacht();
    check('de kaart ligt opzij, en het bord staat zoals het eindigde, met de laatste zet', !zichtbaar(a, 'eindkaart') && bordOpScherm(a) === bordVan(MET_SLAGEN) &&
      laatsteZet(a) === 'e7e6');
    check('de strook is niet veranderd (' + strookHtml(a) + ')', strookHtml(a) === strook);
    check('onder het bord ◀, ▶ (uit), ⏭ Stip en Uitslag (' + JSON.stringify(rijKijk(a)) + ')', JSON.stringify(rijKijk(a)) === JSON.stringify(['◀', '▶ (uit)', '⏭ Stip', 'Uitslag']));
    check('geen Zet terug en geen Revanche', !kanTikken(a, 'Zet terug') && !kanTikken(a, 'Revanche'));
    check('in de balk de grafiek, niet het puntenverschil', zichtbaar(a, 'grafiek') && !zichtbaar(a, 'verschil'));
    a.tik('materiaal');
    await wacht();
    check('de grafiek is alleen om te kijken: een tik op de balk opent niets', !a.open() && zichtbaar(a, 'grafiek'));
  });

  /* de potjes waarop de regels door een potje stappen: wat er bijzonder aan is, en de halve zetten waarna er schaak staat */
  const DOORSTAPPEN = [
    { naam: 'een potje met slagen van beide kanten', zetten: MET_SLAGEN, soorten: '', schaak: [21, 23] },
    { naam: 'een potje met rokades, en passant en twee promoties', zetten: BIJZONDER,
      soorten: 'e.p. wit, O-O wit, O-O-O zwart, promotie n wit, e.p. zwart, promotie q zwart', schaak: [28, 30, 40, 53] }
  ];
  for (const p of DOORSTAPPEN) {
    await regel('[7.11.2] ' + p.naam + ': ◀ en ▶ stappen een halve zet, elke stelling is die van het potje na die halve zet, met die zet als laatste zet; ' +
      'bij de eerste halve zet staat ◀ uit en bij de laatste ▶, en het bord neemt geen tik aan', async function (check) {
      const zetten = p.zetten, n = zetten.length, fout = [];
      const schaak = []; for (let k = 1; k <= n; k++) if (inCheck(naSpelen(zetten.slice(0, k)))) schaak.push(k);
      check('testopzet: ' + (p.soorten || 'geen rokade, en passant of promotie') + ', schaak na ' + JSON.stringify(p.schaak) + ' (' + soortenIn(zetten) + ', ' + JSON.stringify(schaak) + ')',
        soortenIn(zetten) === p.soorten && JSON.stringify(schaak) === JSON.stringify(p.schaak));
      const a = await geefOpIn(zetten);
      tikTekst(a, 'Bekijk het bord');
      await wacht();
      const klopt = function (k) {
        const S = naSpelen(zetten.slice(0, k));
        return bordOpScherm(a) === bordVan(zetten.slice(0, k)) && laatsteZet(a) === zetten[k - 1].slice(0, 4) &&
          a.get('BD.check') === (inCheck(S) ? S.kings[S.turn] : null);
      };
      check('het bord zoals het eindigde', klopt(n));
      for (let k = n - 1; k >= 1; k--) { tikTekst(a, '◀'); if (!klopt(k)) fout.push('◀ naar ' + k); }
      check('elke ◀ toont de stelling na die halve zet, met de laatste zet en schaak (' + fout.join(', ') + ')', !fout.length);
      check('bij de eerste halve zet: ◀ uit, ▶ aan (' + JSON.stringify(rijKijk(a)) + ')', rijKijk(a)[0] === '◀ (uit)' && rijKijk(a)[1] === '▶');
      tikEl(a, a.el('actionRow').children[0], '◀ die uit staat');
      check('◀ die uit staat, doet niets', klopt(1));
      tikVeld(a, 1);
      check('het bord neemt geen tik aan: het paard op b1 kiest niets', a.get('BD.sel') === null && a.get('BD.dots.size') === 0 && klopt(1));
      for (let k = 2; k <= n; k++) { tikTekst(a, '▶'); if (!klopt(k)) fout.push('▶ naar ' + k); }
      check('elke ▶ toont de stelling na die halve zet (' + fout.join(', ') + ')', !fout.length);
      check('bij de laatste halve zet: ◀ aan, ▶ uit', rijKijk(a)[0] === '◀' && rijKijk(a)[1] === '▶ (uit)');
    });
  }

  await regel('[7.11.2] opgeven voor de eerste zet: het terugkijken toont de beginstand, ◀ en ▶ uit, en een lege grafiek', async function (check) {
    Math.random = function () { return 0.5; };
    const a = nieuwKind();
    await startPotje(a, 2);
    await geefOp(a);
    check('testopzet: de kaart met alleen Bekijk het bord', zichtbaar(a, 'eindkaart') && JSON.stringify(rijOnder(a)) === '["👀 Bekijk het bord"]');
    tikTekst(a, 'Bekijk het bord');
    await wacht();
    check('de beginstand, met ◀ (uit) ▶ (uit) Uitslag (' + JSON.stringify(rijKijk(a)) + ')', bordOpScherm(a) === bordVan([]) &&
      JSON.stringify(rijKijk(a)) === JSON.stringify(['◀ (uit)', '▶ (uit)', 'Uitslag']));
    check('een lege grafiek, zonder lijn (' + a.get('$("grafiek").innerHTML') + ')', zichtbaar(a, 'grafiek') && a.get('$("grafiek").innerHTML') === '');
    tikTekst(a, 'Uitslag');
    await wacht();
    check('Uitslag brengt de kaart terug', zichtbaar(a, 'eindkaart'));
  });

  /* per potje een paar zinnen letter voor letter: na hoeveel halve zetten, en de zin */
  const ZINNEN = [
    [[1, 'Zet 1, jouw zet: <b>Pion e2 → e4</b>.'], [4, 'Zet 2, mijn zet: <b>Pion d5 → e4, slaat pion</b>.'],
      [11, 'Zet 6, jouw zet: <b>Pion c2 → d3, slaat dame</b>.'], [24, 'Zet 12, mijn zet: <b>Koning e7 → e6</b>.']],
    [[5, 'Zet 3, jouw zet: <b>Pion e5 → f6, slaat pion</b>.'], [13, 'Zet 7, jouw zet: <b>korte rokade (O-O)</b>.'],
      [14, 'Zet 7, mijn zet: <b>lange rokade (O-O-O)</b>.'], [15, 'Zet 8, jouw zet: <b>Pion g7 → f8, slaat loper, promotie</b>.'],
      [22, 'Zet 11, mijn zet: <b>Pion a4 → b3, slaat pion</b>.'], [52, 'Zet 26, mijn zet: <b>Pion b2 → b1, promotie</b>.']]
  ];
  for (let i = 0; i < DOORSTAPPEN.length; i++) {
    const p = DOORSTAPPEN[i];
    await regel('[7.11.3] ' + p.naam + ': de strook bij elke halve zet, "Zet 14, jouw zet: …" bij een zet van het kind en "Zet 14, mijn zet: …" bij een zet van Turbo, ' +
      'met de zet zoals de app hem overal noemt', async function (check) {
      const zetten = p.zetten, n = zetten.length;
      const a = await geefOpIn(zetten, metKosten(zetten, [[2, 100, 0]]));
      tikTekst(a, 'Bekijk het bord');
      await wacht();
      const borden = bordenVan(zetten), fout = [];
      for (let k = n - 1; k >= 1; k--) { stapNaar(a, borden, k); if (strookHtml(a) !== zetZin(zetten, k)) fout.push(k + ': ' + strookHtml(a)); }
      stapNaar(a, borden, n);
      if (strookHtml(a) !== zetZin(zetten, n)) fout.push('laatste: ' + strookHtml(a));
      check('bij elke halve zet de zin van die zet (' + fout.join(' | ') + ')', !fout.length);
      for (const [k, zin] of ZINNEN[i]) { stapNaar(a, borden, k); check('na ' + k + ' halve zetten: ' + zin + ' (' + strookHtml(a) + ')', strookHtml(a) === zin); }
    });
  }

  /* per spel de posten (halve zet, kosten, verschil in punten) en waar de stippen horen: de eerste drie van de duurste, bij
     gelijke kosten de vroegste; onder 2,00 is een zet geen les */
  const STIPPEN = [
    ['geen les', [[0, 150, 1], [6, 199, 2]], []],
    ['een les', [[6, 250, 2], [10, 100, 0]], [6]],
    ['drie lessen', [[2, 300, 3], [8, 500, 1], [14, 210, 0]], [2, 8, 14]],
    ['zes lessen, twee even duur op de grens', [[0, 199, 1], [2, 250, 2], [4, 500, 3], [8, 400, 1], [12, 300, 0], [16, 300, 2], [18, 200, 1]], [4, 8, 12]]
  ];
  for (const [soort, posten, verwacht] of STIPPEN) {
    await regel('[7.11.4] een potje met ' + soort + ': de stippen in de grafiek staan bij de eerste drie lessen van de rangschikking (' +
      JSON.stringify(verwacht) + '), en ⏭ Stip staat er alleen met een stip', async function (check) {
      const a = await geefOpIn(TWINTIG, metKosten(TWINTIG, posten));
      tikTekst(a, 'Bekijk het bord');
      await wacht();
      check('de stippen bij ' + JSON.stringify(verwacht) + ' (' + JSON.stringify(stipPlekken(a, 20)) + ')', JSON.stringify(stipPlekken(a, 20)) === JSON.stringify(verwacht));
      check('⏭ Stip ' + (verwacht.length ? 'staat er' : 'staat er niet') + ' (' + JSON.stringify(rijKijk(a)) + ')',
        JSON.stringify(rijKijk(a)) === JSON.stringify(['◀', '▶ (uit)'].concat(verwacht.length ? ['⏭ Stip'] : [], ['Uitslag'])));
      const borden = bordenVan(TWINTIG), fout = [];
      for (let k = 1; k <= 20; k++) {
        stapNaar(a, borden, k);
        const stip = verwacht.indexOf(k - 1) >= 0, zegtStip = /^Zet \d+: (er was een zet|hier had je)/.test(strookHtml(a));
        if (stip !== zegtStip) fout.push(k + ': ' + strookHtml(a));
      }
      check('de strook noemt een betere zet precies bij een stip (' + fout.join(' | ') + ')', !fout.length);
    });
  }

  await regel('[7.11.5] bij een stip zegt de strook hoeveel punten een betere zet beter was, met 1 punt enkelvoud, en zonder getal "hier had je een betere zet"', async function (check) {
    const a = await geefOpIn(TWINTIG, metKosten(TWINTIG, STIPPEN[3][1]));
    tikTekst(a, 'Bekijk het bord');
    await wacht();
    const borden = bordenVan(TWINTIG);
    stapNaar(a, borden, 5);
    check('zet 3: 3 punten (' + strookHtml(a) + ')', strookHtml(a) === 'Zet 3: er was een zet die 3 punten beter was.');
    stapNaar(a, borden, 9);
    check('zet 5: 1 punt (' + strookHtml(a) + ')', strookHtml(a) === 'Zet 5: er was een zet die 1 punt beter was.');
    stapNaar(a, borden, 13);
    check('zet 7: een verschil van nul noemt geen getal (' + strookHtml(a) + ')', strookHtml(a) === 'Zet 7: hier had je een betere zet.');
  });

  await regel('[7.11.5] een zet die in het potje gemeten is: de stip staat bij de duurste zet, en de strook noemt het verschil in punten van de meting', async function (check) {
    Math.random = function () { return 0.5; };
    const turbo = vasteTurbo({ 3: 'b7a6', 5: 'g7g5' });
    try {
      const a = await opentPotje(opslagMetRecord(2, ['e2e4', 'f7f6'], { maat: 1, kosten: {}, hoe: ['boek'] }));
      for (const z of ['f1a6', 'd2d4', 'd1h5']) await zetEnWacht(a, z);
      await wacht();
      const kosten = JSON.parse(a.get('JSON.stringify(session.kosten)')), v = kosten[2] && kosten[2].punten.verschil;
      check('testopzet: mat, en Lxa6 kostte het meest, met een verschil in punten (' + JSON.stringify(Object.keys(kosten)) + ', ' + v + ')',
        a.get('gameEnd(session.S).reason') === 'mat' && a.get('rankLessons(Object.keys(session.kosten).map(function (p) { return { ply: +p, r: session.kosten[p] }; }))[0].ply') === 2 && v > 0);
      tikTekst(a, 'Bekijk het bord');
      await wacht();
      check('een stip bij zet 2 (' + JSON.stringify(stipPlekken(a, 7)) + ')', stipPlekken(a, 7).indexOf(2) >= 0);
      stapNaar(a, bordenVan(['e2e4', 'f7f6', 'f1a6', 'b7a6', 'd2d4', 'g7g5', 'd1h5']), 3);
      check('de strook (' + strookHtml(a) + ')', strookHtml(a) === 'Zet 2: er was een zet die ' + (v === 1 ? '1 punt' : v + ' punten') + ' beter was.');
    } finally { turbo.terug(); }
  });

  await regel('[7.11.5] een gemiste mat die in het potje gemeten is: de beste lijn eindigt in mat, dus geen getal', async function (check) {
    Math.random = function () { return 0.5; };
    const turbo = vasteTurbo({ 5: 'a7a6' });
    try {
      const a = await opentPotje(opslagMetRecord(2, MAT_DOOR_KIND, { maat: 1, kosten: {}, hoe: ['boek', 'boek'] }));
      await zetEnWacht(a, 'a2a3');
      await geefOp(a);
      const k = JSON.parse(a.get('JSON.stringify(session.kosten[4] || null)'));
      check('testopzet: a3 is gemeten, de beste lijn eindigt in mat en heeft geen verschil (' + JSON.stringify(k && [k.einde, k.punten]) + ')',
        !!k && k.einde.b === 'mat' && k.punten.verschil === null && zichtbaar(a, 'eindkaart'));
      tikTekst(a, 'Bekijk het bord');
      await wacht();
      stapNaar(a, bordenVan(MAT_DOOR_KIND.concat(['a2a3', 'a7a6'])), 5);
      check('de strook (' + strookHtml(a) + ')', strookHtml(a) === 'Zet 3: hier had je een betere zet.');
    } finally { turbo.terug(); }
  });

  await regel('[7.11.6] ⏭ Stip gaat naar de volgende stip na de zet in beeld, en vanaf de laatste stip of erna naar de eerste', async function (check) {
    const a = await geefOpIn(TWINTIG, metKosten(TWINTIG, STIPPEN[3][1]));
    tikTekst(a, 'Bekijk het bord');
    await wacht();
    const borden = bordenVan(TWINTIG), stippen = [5, 9, 13], fout = [];
    for (let k = 20; k >= 1; k--) {
      stapNaar(a, borden, k);
      tikTekst(a, '⏭ Stip');
      const naar = stippen.filter(function (s) { return s > k; })[0] || stippen[0];
      if (inBeeld(a, borden) !== naar || !/^Zet \d+: /.test(strookHtml(a))) fout.push(k + ' naar ' + inBeeld(a, borden) + ' in plaats van ' + naar);
    }
    check('van elke plek naar de volgende stip, en rond (' + fout.join(', ') + ')', !fout.length);
    stapNaar(a, borden, 13);
    tikTekst(a, '⏭ Stip');
    tikTekst(a, '⏭ Stip');
    tikTekst(a, '⏭ Stip');
    check('drie keer ⏭ Stip vanaf de laatste stip: de rondte langs alle drie', inBeeld(a, borden) === 13);
  });

  await regel('[7.11.7] een potje zonder kosten: geen stip en geen ⏭ Stip, en bij een zet van het kind zegt de strook "Bij dit potje keek ik nog niet mee."', async function (check) {
    Math.random = function () { return 0.5; };
    const a = await opentPotje(opslagMetRecord(2, MAT_DOOR_KIND));
    await zetEnWacht(a, 'd1h5');
    check('testopzet: mat, en het potje heeft geen kosten', a.get('gameEnd(session.S).reason') === 'mat' && a.get('!Object.keys(session.kosten).length'));
    tikTekst(a, 'Bekijk het bord');
    await wacht();
    check('geen stip, en ◀ ▶ Uitslag zonder ⏭ Stip (' + JSON.stringify(rijKijk(a)) + ')', grafiekVan(a).stippen.length === 0 &&
      JSON.stringify(rijKijk(a)) === JSON.stringify(['◀', '▶ (uit)', 'Uitslag']));
    const zetten = MAT_DOOR_KIND.concat(['d1h5']), borden = bordenVan(zetten), zin = {};
    for (let k = 1; k <= 5; k++) { stapNaar(a, borden, k); zin[k] = strookHtml(a); }
    check('bij een zet van het kind (' + zin[1] + ')', zin[1] === 'Zet 1, jouw zet: <b>Pion e2 → e4</b>. Bij dit potje keek ik nog niet mee.');
    check('ook bij de matzet (' + zin[5] + ')', zin[5] === 'Zet 3, jouw zet: <b>Dame d1 → h5</b>. Bij dit potje keek ik nog niet mee.');
    check('bij een zet van Turbo alleen de zet (' + zin[2] + ')', zin[2] === 'Zet 1, mijn zet: <b>Pion f7 → f6</b>.' && zin[4] === 'Zet 2, mijn zet: <b>Pion g7 → g5</b>.');
  });

  await regel('[7.11.7] een potje waarvan alleen de latere zetten kosten hebben: stippen alleen daar, en de eerdere zetten noemen alleen de zet', async function (check) {
    const a = await geefOpIn(TWINTIG, metKosten(TWINTIG, [[14, 300, 2], [18, 100, 0]]));
    tikTekst(a, 'Bekijk het bord');
    await wacht();
    check('een stip bij zet 8 (' + JSON.stringify(stipPlekken(a, 20)) + ')', JSON.stringify(stipPlekken(a, 20)) === '[14]' && kanTikken(a, '⏭ Stip'));
    const borden = bordenVan(TWINTIG), fout = [];
    for (let k = 1; k <= 20; k++) {
      stapNaar(a, borden, k);
      const goed = k === 15 ? 'Zet 8: er was een zet die 2 punten beter was.' : zetZin(TWINTIG, k);
      if (strookHtml(a) !== goed) fout.push(k + ': ' + strookHtml(a));
    }
    check('elke zet zijn eigen zin, zonder "keek ik nog niet mee" (' + fout.join(' | ') + ')', !fout.length);
  });

  await regel('[7.11.8] Uitslag na het stappen: de kaart, de rij, het bord, de strook en de balk zijn zoals ze waren; stappen verandert niets aan het potje, ' +
    'en Zet terug geeft daarna precies wat het zonder terugkijken geeft', async function (check) {
    zetDatum(KLAAR_DATUM);
    const extra = metKosten(TWINTIG, [[14, 300, 2], [16, 250, 1], [18, 400, 3]]);
    const a = await geefOpIn(TWINTIG, extra), b = await geefOpIn(TWINTIG, extra);
    const scherm = function (x) {
      return JSON.stringify({ kaart: zichtbaar(x, 'eindkaart') && tekstVan(x, 'eindkaart'), rij: rijKijk(x), bord: bordOpScherm(x), strook: strookHtml(x),
        balk: zichtbaar(x, 'verschil') && tekstVan(x, 'materiaal'), grafiek: zichtbaar(x, 'grafiek'),
        velden: x.get('(function () { var s = []; for (var sq = 0; sq < 128; sq++) if (!(sq & 0x88)) s.push(cellEls[sq].className); return s.join(","); })()'),
        bd: x.get('JSON.stringify([BD.mode, BD.last, BD.check, BD.sel, BD.arrows, Array.from(BD.glow), Array.from(BD.spy), Array.from(BD.marks), Array.from(BD.dots), BD.result])') });
    };
    const spel = function (x) {
      return x.get('JSON.stringify({ zetten: session.S.hist.map(function (u) { return moveKey(u.m); }), kosten: session.kosten, hoe: hoeInPotje(session.S), over: session.over, geteld: session.geteld })');
    };
    const opslag = function (x) { return JSON.stringify([opgeslagen(x, POTJE), opgeslagen(x, KLAAR)]); };
    const voor = scherm(a), spelVoor = spel(a), opslagVoor = opslag(a);
    check('testopzet: twee keer hetzelfde einde', scherm(b) === voor && spel(b) === spelVoor && !!opgeslagen(a, KLAAR));
    tikTekst(a, 'Bekijk het bord');
    await wacht();
    for (let i = 0; i < 7; i++) tikTekst(a, '◀');
    tikTekst(a, '⏭ Stip');
    tikTekst(a, '⏭ Stip');
    for (let i = 0; i < 3; i++) tikTekst(a, '▶');
    tikTekst(a, '◀');
    check('testopzet: het bord is een ander dan aan het eind', bordOpScherm(a) !== bordVan(TWINTIG));
    check('stappen verandert niets aan het potje: zetten, kosten, hoe Turbo koos, het merk, de bewaarde potjes en de lijst van afgelopen potjes',
      spel(a) === spelVoor && opslag(a) === opslagVoor);
    tikTekst(a, 'Uitslag');
    await wacht();
    check('Uitslag: alles is zoals het met de kaart was (' + scherm(a) + ')', scherm(a) === voor && spel(a) === spelVoor && opslag(a) === opslagVoor);
    tikTekst(a, 'Zet terug');
    tikTekst(b, 'Zet terug');
    await wacht();
    const naTerug = function (x) {
      const r = turboPotje(x, '2');
      return spel(x) + JSON.stringify(r) + scherm(x);
    };
    check('Zet terug na het terugkijken geeft hetzelfde potje als zonder (' + naTerug(a) + ' tegen ' + naTerug(b) + ')', naTerug(a) === naTerug(b) &&
      a.get('session.S.hist.length') === 18 && !a.get('session.over'));
  });

  /* een kind tikt een stuk aan en geeft dan op: de kaart komt met dat stuk gekozen en zijn velden als stip */
  await regel('[7.11.8] een gekozen stuk met zijn stip bij de kaart ligt er na Uitslag weer', async function (check) {
    Math.random = function () { return 0.5; };
    const a = await opentPotje(opslagMetRecord(2, TWINTIG));
    tikVeld(a, 32);
    await geefOp(a);
    const bd = function () { return a.get('JSON.stringify([BD.sel, Array.from(BD.dots)])'); };
    const voor = bd();
    check('testopzet: de kaart, met pion a3 gekozen en zijn stip op a4 (' + voor + ')', zichtbaar(a, 'eindkaart') && voor === '[32,[48]]');
    tikTekst(a, 'Bekijk het bord');
    await wacht();
    tikTekst(a, '◀');
    check('testopzet: bij het terugkijken is niets gekozen', a.get('BD.sel') === null && a.get('BD.dots.size') === 0);
    tikTekst(a, 'Uitslag');
    await wacht();
    check('Uitslag: het gekozen stuk en zijn stip (' + bd() + ')', zichtbaar(a, 'eindkaart') && bd() === voor);
  });

  await regel('[7.11.8] wie tijdens het terugkijken naar huis gaat, krijgt in een volgend potje het puntenverschil terug, zonder grafiek, en een bord dat zetten aanneemt', async function (check) {
    const a = await geefOpIn(MET_SLAGEN);
    tikTekst(a, 'Bekijk het bord');
    await wacht();
    tikTekst(a, '◀');
    check('testopzet: de grafiek staat in de balk', zichtbaar(a, 'grafiek'));
    a.tik('backBtn');
    await wacht();
    check('thuis', opThuis(a));
    await startPotje(a, 2);
    check('een nieuw potje vanaf de beginstand, zonder grafiek en met het puntenverschil op zijn plek', opSpeelscherm(a) && bordOpScherm(a) === bordVan([]) &&
      !zichtbaar(a, 'grafiek') && zichtbaar(a, 'verschil') && a.get('BD.mode') === 'move');
    check('geen knoppen van het terugkijken', !kanTikken(a, '◀') && !kanTikken(a, '⏭ Stip') && !kanTikken(a, 'Uitslag'));
  });

  await regel('[7.11.9] na een openingsles is Bekijk het bord zoals altijd: het bord met Uitslag ▶ eronder, zonder grafiek', async function (check) {
    const a = nieuwKind();
    a.ev('bump("xp", 140)');
    await startOefening(a, 'opening');
    const pad = a.el('modalBox').querySelectorAll('[data-pad]')[0];
    if (pad) tikEl(a, pad, 'een openingspad');
    await wacht();
    a.ev('openingEnd()');
    await wacht();
    const bord = bordOpScherm(a);
    tikTekst(a, 'Bekijk het bord');
    await wacht();
    check('onder het bord alleen Uitslag ▶ (' + JSON.stringify(rijKijk(a)) + ')', JSON.stringify(rijKijk(a)) === '["Uitslag ▶"]');
    check('geen grafiek, en het bord bleef zoals het was', !zichtbaar(a, 'grafiek') && bordOpScherm(a) === bord);
  });

  /* per potje van DOORSTAPPEN de posten, en wat de grafiek van dat potje moet laten zien */
  const GRAFIEKEN = [
    { posten: [[8, 300, 3], [16, 250, 1]], opzet: 'Turbo staat voor, gelijk, en het kind boven de tien',
      klopt: function (v) { return v.some(function (x) { return x < 0; }) && v.indexOf(0) >= 0 && v.some(function (x) { return x > 10; }); } },
    { posten: [[14, 300, 3], [30, 250, 1]], opzet: 'na 8.gxf8=P zeven voor (met een dame was het dertien), na 26...b1=D vier, en het kind boven de tien',
      klopt: function (v) { return v[14] === 7 && v[51] === 4 && v.some(function (x) { return x > 10; }); } }
  ];
  for (let i = 0; i < DOORSTAPPEN.length; i++) {
    const p = DOORSTAPPEN[i], gr = GRAFIEKEN[i];
    await regel('[7.11.10] ' + p.naam + ': de grafiek, een kolom per halve zet, groen boven het midden als het kind voor staat en koraal eronder, zo hoog als het ' +
      'verschil in punten van de stukken op het bord tot tien, met de lijn bij de zet in beeld en de stippen bij hun kolom', async function (check) {
      const zetten = p.zetten, n = zetten.length, w = 100 / n, verschil = [];
      for (let k = 1; k <= n; k++) verschil.push(verschilNa(zetten, k));
      check('testopzet: ' + gr.opzet, gr.klopt(verschil));
      const a = await geefOpIn(zetten, metKosten(zetten, gr.posten));
      tikTekst(a, 'Bekijk het bord');
      await wacht();
      const g = grafiekVan(a), fout = [];
      check('een kolom per halve zet (' + g.kolommen.length + ')', g.kolommen.length === n);
      g.kolommen.forEach(function (c, j) {
        const v = verschil[j], h = Math.min(Math.abs(v), 10) * 5;
        if (c.kleur !== (v > 0 ? 'groen' : v < 0 ? 'koraal' : '') || !bijna(c.links, j * w) || !bijna(c.breed, w) || !bijna(c.hoog, h) || !bijna(c.top, v > 0 ? 50 - h : 50)) {
          fout.push(j + ': ' + JSON.stringify(c) + ' bij ' + v);
        }
      });
      check('kleur, plek en hoogte volgen het verschil na elke halve zet, afgekapt op tien (' + fout.join(' | ') + ')', !fout.length);
      check('de lijn bij de laatste halve zet', g.lijn.length === 1 && bijna(g.lijn[0], (n - 0.5) * w));
      check('de stippen bij hun kolom (' + JSON.stringify(g.stippen) + ')', g.stippen.length === 2 &&
        gr.posten.every(function (x, j) { return bijna(g.stippen[j], (x[0] + 0.5) * w); }));
      const borden = bordenVan(zetten), lijn = [];
      for (const k of [1, 9, 17, 12]) { stapNaar(a, borden, k); lijn.push(grafiekVan(a).lijn); }
      check('de lijn gaat mee met de zet in beeld (' + JSON.stringify(lijn) + ')', [1, 9, 17, 12].every(function (k, j) { return lijn[j].length === 1 && bijna(lijn[j][0], (k - 0.5) * w); }));
      check('en de kolommen blijven', grafiekVan(a).kolommen.length === n);
    });
  }

  await regel('[7.11.11] het terugkijken toont ook een bewaard afgelopen potje zonder sessie, met de laatste knop die het krijgt', async function (check) {
    const a = await geefOpIn(MET_SLAGEN, metKosten(MET_SLAGEN, [[8, 300, 3], [16, 250, 1]]));
    a.tik('backBtn');
    await wacht();
    check('testopzet: thuis, zonder sessie, en het potje staat in de lijst', opThuis(a) && a.get('session === null') && klaarGelezen(a).length === 1);
    a.ev('showScreen("play"); var p = leesKlaar()[0]; terugkijken(Object.assign({}, p, { kosten: leesKosten(p.kosten, p.moves) }),' +
      ' { label: "Klaar", id: "klaar", fn: function () { goHome(); } })');
    await wacht();
    check('het bord zoals het eindigde, met ◀ ▶ ⏭ Stip Klaar (' + JSON.stringify(rijKijk(a)) + ')', a.get('session === null') && bordOpScherm(a) === bordVan(MET_SLAGEN) &&
      JSON.stringify(rijKijk(a)) === JSON.stringify(['◀', '▶ (uit)', '⏭ Stip', 'Klaar']));
    check('de grafiek met zijn stippen', zichtbaar(a, 'grafiek') && JSON.stringify(stipPlekken(a, MET_SLAGEN.length)) === '[8,16]');
    tikTekst(a, '⏭ Stip');
    check('⏭ Stip naar zet 5 (' + strookHtml(a) + ')', bordOpScherm(a) === bordVan(MET_SLAGEN.slice(0, 9)) && strookHtml(a) === 'Zet 5: er was een zet die 3 punten beter was.');
    tikTekst(a, '◀');
    check('◀ toont de zet van Turbo ervoor', bordOpScherm(a) === bordVan(MET_SLAGEN.slice(0, 8)) && strookHtml(a) === zetZin(MET_SLAGEN, 8));
    tikTekst(a, 'Klaar');
    await wacht();
    check('Klaar doet wat het meekreeg: het kind is thuis, en het terugkijken is dicht', opThuis(a) && a.get('kijk === null'));
  });

  /* ================= [7.14.x] de kaart "Je laatste potjes" op Ik ================= */

  /* een afgelopen potje zoals de app het bewaart, op stap 14 en zonder kosten, tenzij extra iets anders zegt */
  const klaarVan = function (started, zetten, uitslag, reden, eind, extra) {
    return Object.assign({ started: started, stap: 14, moves: zetten.slice(), uitslag: uitslag, reden: reden, eind: eind,
      hoe: hoeVan(Math.floor(zetten.length / 2)) }, extra || {});
  };
  /* 1.f3 e5 2.g4 Dh4: Turbo zet mat met zijn tweede zet. Na 10.De6 staat zwart pat: de laatste zet is van het kind. */
  const MAT_4 = MAT_DOOR_TURBO.concat(['g2g4', 'd8h4']), PAT_19 = PAT_NA_19.concat(['c8e6']);
  const MAANDEN_KORT = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  /* de rijen van de kaart zoals een kind ze leest, zonder het pijltje; een kaart die niet in beeld is, heeft er geen */
  const potjesRijen = function (a) {
    if (!zichtbaar(a, 'ikPotjes')) return [];
    return a.el('klaarLijst').querySelectorAll('button').filter(function (b) { return !tikbaar(a, b); })
      .map(function (b) { return knopTekst(a, b).replace(/\s*›\s*$/, '').replace(/\s+/g, ' ').trim(); });
  };
  const tikRij = function (a, i) { tikEl(a, a.el('klaarLijst').querySelectorAll('button')[i], 'rij ' + i + ' van de laatste potjes'); };
  /* alles wat het apparaat bewaart, letter voor letter, en het profiel in het geheugen */
  const alleOpslag = function (a) { return vastJSON(a.opslag._m) + a.get('JSON.stringify(P)'); };
  /* MET_SLAGEN met stippen bij zet 5 en zet 9, opgegeven op stap 17 */
  const metSlagenKlaar = function (started, eind) {
    return klaarVan(started, MET_SLAGEN, 'verloren', 'opgave', eind, Object.assign({ stap: 17 }, metKosten(MET_SLAGEN, [[8, 300, 3], [16, 250, 1]])));
  };

  await regel('[7.14.1] zonder afgelopen potje dat te lezen is, staat er op Ik geen kaart "Je laatste potjes"; met een van precies dertig dagen wel', async function (check) {
    zetDatum(KLAAR_DATUM);
    const nu = Date.now(), andereVersie = maakOpslag();
    andereVersie.setItem(KLAAR, JSON.stringify({ v: 2, potjes: [klaarPost(BEGON, nu - DAG)] }));
    const gevallen = [['een lege opslag', maakOpslag()],
      ['alleen een potje van dertig dagen en een minuut', metKlaar(maakOpslag(), [klaarPost(BEGON, nu - 30 * DAG - 60000)])],
      ['alleen potjes die niet te lezen zijn', metKlaar(maakOpslag(), [klaarPost(BEGON, nu - DAG, { uitslag: 'remise' }),
        klaarPost(BEGON - DAG, nu - DAG, { moves: MAT_DOOR_KIND.slice() })])],
      ['een opslag van een andere versie', andereVersie]];
    for (const [wat, o] of gevallen) {
      const a = nieuwKind({ opslag: o });
      a.tik('tabIk');
      check(wat + ': Ik staat open, zonder de kaart', zichtbaar(a, 'view-ik') && !zichtbaar(a, 'ikPotjes') && potjesRijen(a).length === 0);
    }
    const a = nieuwKind({ opslag: metKlaar(maakOpslag(), [klaarPost(BEGON, nu - 30 * DAG)]) });
    a.tik('tabIk');
    check('een potje van precies dertig dagen: de kaart met een rij (' + JSON.stringify(potjesRijen(a)) + ')', zichtbaar(a, 'ikPotjes') &&
      /📜 Je laatste potjes/.test(tekstVan(a, 'ikPotjes')) && potjesRijen(a).length === 1);
  });

  await regel('[7.14.2] een rij per potje: de uitslag zoals het kind hem ziet met zijn plaatje, het aantal zetten en de dag van het einde', async function (check) {
    zetDatum(KLAAR_DATUM);
    const nu = Date.now(), uur = 3600000;
    const potjes = [klaarVan(BEGON, MAT_5, 'gewonnen', 'mat', nu - uur), klaarVan(BEGON - DAG, MAT_4, 'verloren', 'mat', nu - 2 * uur),
      klaarVan(BEGON - 2 * DAG, TWINTIG, 'verloren', 'opgave', nu - 3 * uur), klaarVan(BEGON - 3 * DAG, PAT_19, 'remise', 'pat', nu - 4 * uur),
      klaarVan(BEGON - 4 * DAG, TWINTIG, 'remise', 'remise', nu - 5 * uur)];
    const a = nieuwKind({ opslag: metKlaar(maakOpslag(), potjes) });
    check('testopzet: alle vijf te lezen', klaarGelezen(a).length === 5);
    a.tik('tabIk');
    const verwacht = ['🏆 Gewonnen · 3 zetten · 20 dec', '🐲 Turbo won · 2 zetten · 20 dec', '🐲 Turbo won · 10 zetten · 20 dec',
      '🤝 Remise · 10 zetten · 20 dec', '🤝 Remise · 10 zetten · 20 dec'];
    check('de kaart heet "📜 Je laatste potjes"', /📜 Je laatste potjes/.test(tekstVan(a, 'ikPotjes')));
    check('gewonnen, mat door Turbo, opgegeven, pat en remise afgesproken (' + JSON.stringify(potjesRijen(a)) + ')',
      JSON.stringify(potjesRijen(a)) === JSON.stringify(verwacht));
  });

  await regel('[7.14.3] het aantal zetten is het nummer van de laatste zet, zoals het terugkijken het noemt: 5 halve zetten zijn 3 zetten, 4 zijn er 2, 19 en 20 zijn er allebei 10', async function (check) {
    zetDatum(KLAAR_DATUM);
    const nu = Date.now();
    const potjes = [klaarVan(BEGON, MAT_5, 'gewonnen', 'mat', nu - 60000), klaarVan(BEGON - DAG, MAT_4, 'verloren', 'mat', nu - 120000),
      klaarVan(BEGON - 2 * DAG, PAT_19, 'remise', 'pat', nu - 180000), klaarVan(BEGON - 3 * DAG, TWINTIG, 'verloren', 'opgave', nu - 240000)];
    const a = nieuwKind({ opslag: metKlaar(maakOpslag(), potjes) });
    a.tik('tabIk');
    const aantal = potjesRijen(a).map(function (r) { const m = / · (\d+) zetten · /.exec(r); return m ? +m[1] : null; });
    check('de laatste zet van het kind (5 en 19 halve zetten) en van Turbo (4 en 20) (' + JSON.stringify(aantal) + ')', JSON.stringify(aantal) === '[3,2,10,10]');
    const zegt = [];
    for (let i = 0; i < potjes.length; i++) {
      tikRij(a, i);
      await wacht();
      zegt.push((/^Zet (\d+)[,:]/.exec(strookHtml(a)) || [])[1]);
      tikTekst(a, 'Klaar');
      await wacht();
    }
    check('het terugkijken noemt bij de laatste zet hetzelfde nummer (' + JSON.stringify(zegt) + ')', JSON.stringify(zegt.map(Number)) === JSON.stringify(aantal));
  });

  await regel('[7.14.4] de dag van het einde in het Nederlands, met de korte naam van elke maand, op de klok van het apparaat', async function (check) {
    const fout = [];
    for (let m = 0; m < 12; m++) {
      zetDatum('2026-' + String(m + 1).padStart(2, '0') + '-20T10:00:00');
      const dag = m + 3;
      const potjes = [klaarPost(BEGON, new Date(2026, m, dag, 23, 59).getTime()), klaarPost(BEGON - DAG, new Date(2026, m, dag + 1, 0, 1).getTime())];
      const a = nieuwKind({ opslag: metKlaar(maakOpslag(), potjes) });
      a.tik('tabIk');
      const goed = ['🏆 Gewonnen · 3 zetten · ' + dag + ' ' + MAANDEN_KORT[m], '🏆 Gewonnen · 3 zetten · ' + (dag + 1) + ' ' + MAANDEN_KORT[m]];
      if (JSON.stringify(potjesRijen(a)) !== JSON.stringify(goed)) fout.push(JSON.stringify(potjesRijen(a)) + ' in plaats van ' + JSON.stringify(goed));
    }
    check('een minuut voor en na middernacht, in elke maand (' + fout.join(' | ') + ')', !fout.length);
  });

  await regel('[7.14.5] de rijen staan in de volgorde van de opslag, het laatste einde eerst, wat de klok van het einde ook zegt', async function (check) {
    zetDatum(KLAAR_DATUM);
    const nu = Date.now();
    const potjes = [klaarVan(BEGON, TWINTIG, 'remise', 'remise', nu - 2 * DAG), klaarVan(BEGON - DAG, MAT_5, 'gewonnen', 'mat', nu - 3600000),
      klaarVan(BEGON - 2 * DAG, MAT_4, 'verloren', 'mat', nu - 5 * DAG), klaarVan(BEGON - 3 * DAG, PAT_19, 'remise', 'pat', nu + DAG)];
    const a = nieuwKind({ opslag: metKlaar(maakOpslag(), potjes) });
    a.tik('tabIk');
    check('zoals de opslag (' + JSON.stringify(potjesRijen(a)) + ')', JSON.stringify(potjesRijen(a)) === JSON.stringify(['🤝 Remise · 10 zetten · 18 dec',
      '🏆 Gewonnen · 3 zetten · 20 dec', '🐲 Turbo won · 2 zetten · 15 dec', '🤝 Remise · 10 zetten · 21 dec']));
  });

  await regel('[7.14.6] met tien bewaarde potjes staan er tien rijen; met twaalf in de opslag de eerste tien', async function (check) {
    zetDatum(KLAAR_DATUM);
    const nu = Date.now(), potjes = [];
    for (let i = 1; i <= 12; i++) potjes.push(klaarPost(BEGON - i * DAG, nu - i * DAG));
    const dagen = function (n) { const uit = []; for (let i = 1; i <= n; i++) uit.push('🏆 Gewonnen · 3 zetten · ' + (20 - i) + ' dec'); return uit; };
    const a = nieuwKind({ opslag: metKlaar(maakOpslag(), potjes.slice(0, 10)) });
    a.tik('tabIk');
    check('tien (' + JSON.stringify(potjesRijen(a)) + ')', JSON.stringify(potjesRijen(a)) === JSON.stringify(dagen(10)));
    const b = nieuwKind({ opslag: metKlaar(maakOpslag(), potjes) });
    b.tik('tabIk');
    check('twaalf in de opslag: de eerste tien (' + JSON.stringify(potjesRijen(b)) + ')', JSON.stringify(potjesRijen(b)) === JSON.stringify(dagen(10)));
  });

  await regel('[7.14.7] een potje van precies dertig dagen staat op de kaart, een van dertig dagen en een minuut niet; loopt de klok verder, dan is het weg zodra Ik weer in beeld komt', async function (check) {
    zetDatum(KLAAR_DATUM);
    const nu = Date.now();
    const potjes = [klaarVan(BEGON, MAT_5, 'gewonnen', 'mat', nu - DAG), klaarVan(BEGON - DAG, TWINTIG, 'verloren', 'opgave', nu - 30 * DAG),
      klaarVan(BEGON - 2 * DAG, MAT_4, 'verloren', 'mat', nu - 30 * DAG - 60000), klaarVan(BEGON - 3 * DAG, PAT_19, 'remise', 'pat', nu - 30 * DAG + 60000)];
    const a = nieuwKind({ opslag: metKlaar(maakOpslag(), potjes) });
    a.tik('tabIk');
    check('gisteren, precies dertig dagen en een minuut minder, niet een minuut meer (' + JSON.stringify(potjesRijen(a)) + ')',
      JSON.stringify(potjesRijen(a)) === JSON.stringify(['🏆 Gewonnen · 3 zetten · 19 dec', '🐲 Turbo won · 10 zetten · 20 nov', '🤝 Remise · 10 zetten · 20 nov']));
    zetDatum('2026-12-20T10:00:30');
    a.tik('tabSpelen');
    a.tik('tabIk');
    check('een halve minuut later is het potje van dertig dagen weg (' + JSON.stringify(potjesRijen(a)) + ')',
      JSON.stringify(potjesRijen(a)) === JSON.stringify(['🏆 Gewonnen · 3 zetten · 19 dec', '🤝 Remise · 10 zetten · 20 nov']));
  });

  await regel('[7.14.8] een tik op een rij opent het terugkijken van dat potje: de stap in de balk, het bord bij elke stap zoals het potje ging, de grafiek met zijn stippen, en ◀ ▶ ⏭ Stip Klaar zonder Zet terug', async function (check) {
    zetDatum(KLAAR_DATUM);
    const nu = Date.now(), n = MET_SLAGEN.length;
    const potjes = [klaarPost(BEGON, nu - 3600000), metSlagenKlaar(BEGON - DAG, nu - 7200000), klaarVan(BEGON - 2 * DAG, TWINTIG, 'remise', 'remise', nu - DAG)];
    const a = nieuwKind({ opslag: metKlaar(maakOpslag(), potjes) });
    a.tik('tabIk');
    tikRij(a, 1);
    await wacht();
    check('het speelscherm zonder potje, met de stap in de balk (' + balkNaam(a) + ')', opSpeelscherm(a) && a.get('session === null') && balkNaam(a) === STAPNAMEN[16]);
    check('het bord zoals het eindigde, met de laatste zet', bordOpScherm(a) === bordVan(MET_SLAGEN) && laatsteZet(a) === 'e7e6');
    check('onder het bord ◀ ▶ (uit) ⏭ Stip Klaar (' + JSON.stringify(rijKijk(a)) + ')', JSON.stringify(rijKijk(a)) === JSON.stringify(['◀', '▶ (uit)', '⏭ Stip', 'Klaar']));
    check('geen Zet terug, geen Revanche en geen eindkaart', !kanTikken(a, 'Zet terug') && !kanTikken(a, 'Revanche') && !zichtbaar(a, 'eindkaart'));
    check('de grafiek in de balk, een kolom per halve zet, met de stippen bij zet 5 en 9', zichtbaar(a, 'grafiek') && !zichtbaar(a, 'verschil') &&
      grafiekVan(a).kolommen.length === n && JSON.stringify(stipPlekken(a, n)) === '[8,16]');
    check('de strook zegt de laatste zet (' + strookHtml(a) + ')', strookHtml(a) === zetZin(MET_SLAGEN, n));
    check('het terugkijken kent de stap en hoe Turbo elke zet koos', a.get('JSON.stringify([kijk.potje.stap, kijk.potje.hoe])') === JSON.stringify([17, potjes[1].hoe]));
    const borden = bordenVan(MET_SLAGEN), fout = [];
    for (const k of [23, 17, 9, 1, 12]) {
      const goed = k === 9 ? 'Zet 5: er was een zet die 3 punten beter was.' : k === 17 ? 'Zet 9: er was een zet die 1 punt beter was.' : zetZin(MET_SLAGEN, k);
      if (!stapNaar(a, borden, k) || bordOpScherm(a) !== borden[k] || laatsteZet(a) !== MET_SLAGEN[k - 1] || strookHtml(a) !== goed) fout.push(k + ': ' + strookHtml(a));
    }
    check('bij elke stap het bord van de naspeling, met zijn zet en zijn zin (' + fout.join(' | ') + ')', !fout.length);
    tikTekst(a, '⏭ Stip');
    check('⏭ Stip na zet 12 gaat naar de stip bij zet 9', inBeeld(a, borden) === 17);
    tikVeld(a, 1);
    check('het bord neemt geen tik aan', a.get('BD.sel') === null && a.get('BD.dots.size') === 0 && inBeeld(a, borden) === 17);
    tikTekst(a, 'Klaar');
    await wacht();
    tikRij(a, 2);
    await wacht();
    check('een andere rij opent zijn eigen potje, op zijn eigen stap, zonder stippen', bordOpScherm(a) === bordVan(TWINTIG) && balkNaam(a) === STAPNAMEN[13] &&
      JSON.stringify(rijKijk(a)) === JSON.stringify(['◀', '▶ (uit)', 'Klaar']) && grafiekVan(a).kolommen.length === 20);
  });

  await regel('[7.14.9] een bewaard potje zonder kosten heeft geen stip en zegt "Bij dit potje keek ik nog niet mee."; kosten van een andere maat tellen niet; een post die niet te lezen is, geeft geen stip, de andere wel', async function (check) {
    zetDatum(KLAAR_DATUM);
    const nu = Date.now(), n = MET_SLAGEN.length, borden = bordenVan(MET_SLAGEN);
    const kapot = metKosten(MET_SLAGEN, [[8, 300, 3], [16, 250, 1]]);
    kapot.kosten[8].z = 'a2a3';
    const potjes = [klaarVan(BEGON, MET_SLAGEN, 'verloren', 'opgave', nu - 60000),
      klaarVan(BEGON - DAG, MET_SLAGEN, 'verloren', 'opgave', nu - 120000, Object.assign(metKosten(MET_SLAGEN, [[8, 300, 3], [16, 250, 1]]), { maat: 2 })),
      klaarVan(BEGON - 2 * DAG, MET_SLAGEN, 'verloren', 'opgave', nu - 180000, kapot)];
    const a = nieuwKind({ opslag: metKlaar(maakOpslag(), potjes) });
    a.tik('tabIk');
    for (const [i, wat] of [[0, 'zonder kosten'], [1, 'met kosten van een andere maat']]) {
      tikRij(a, i);
      await wacht();
      check(wat + ': geen stip en geen ⏭ Stip (' + JSON.stringify(rijKijk(a)) + ')', grafiekVan(a).stippen.length === 0 &&
        JSON.stringify(rijKijk(a)) === JSON.stringify(['◀', '▶ (uit)', 'Klaar']));
      stapNaar(a, borden, 9);
      check(wat + ': bij een zet van het kind (' + strookHtml(a) + ')', strookHtml(a) === zetZin(MET_SLAGEN, 9).replace(/\.$/, '. Bij dit potje keek ik nog niet mee.'));
      tikTekst(a, 'Klaar');
      await wacht();
    }
    tikRij(a, 2);
    await wacht();
    check('een post die niet te lezen is: alleen de stip bij zet 9 (' + JSON.stringify(stipPlekken(a, n)) + ')', JSON.stringify(stipPlekken(a, n)) === '[16]');
    stapNaar(a, borden, 9);
    check('en zet 5 noemt alleen de zet (' + strookHtml(a) + ')', strookHtml(a) === zetZin(MET_SLAGEN, 9));
  });

  await regel('[7.14.10] Klaar en de terugknop brengen het kind terug op Ik met de kaart in beeld, zonder grafiek en zonder potje; ⋯ opent "Meer" met de puntenwijzer; een nieuw potje daarna begint gewoon', async function (check) {
    zetDatum(KLAAR_DATUM);
    const nu = Date.now(), potjes = [klaarPost(BEGON, nu - 3600000), metSlagenKlaar(BEGON - DAG, nu - DAG)];
    const a = nieuwKind({ opslag: metKlaar(maakOpslag(), potjes) });
    a.tik('tabIk');
    const rijen = potjesRijen(a);
    for (const [wat, terug] of [['Klaar', function () { tikTekst(a, 'Klaar'); }], ['de terugknop', function () { a.tik('backBtn'); }]]) {
      tikRij(a, 1);
      await wacht();
      tikTekst(a, '◀');
      tikTekst(a, '⏭ Stip');
      __scrolls.length = 0;
      terug();
      await wacht();
      const laatste = __scrolls[__scrolls.length - 1];
      check(wat + ': op Ik, zonder potje en zonder grafiek', opThuis(a) && zichtbaar(a, 'view-ik') && !zichtbaar(a, 'view-spelen') &&
        a.get('session === null && kijk === null') && !zichtbaar(a, 'grafiek'));
      check(wat + ': de kaart in beeld, met dezelfde rijen (' + JSON.stringify(laatste) + ')', !!laatste && laatste.el === 'ikPotjes' &&
        JSON.stringify(potjesRijen(a)) === JSON.stringify(rijen));
    }
    tikRij(a, 0);
    await wacht();
    a.tik('meerBtn');
    await wacht();
    check('⋯ opent "Meer" met de puntenwijzer, zonder opgeven of remise (' + a.scherm() + ')', a.open() && /Meer/.test(a.scherm()) &&
      kanTikken(a, 'Puntenwijzer') && !kanTikken(a, 'Opgeven') && !kanTikken(a, 'Remise'));
    tikTekst(a, 'Puntenwijzer');
    await wacht();
    check('de puntenwijzer', a.open() && /Puntenwijzer/.test(a.scherm()));
    tikTekst(a, 'Oké');
    await wacht();
    check('terug bij het terugkijken', !a.open() && kanTikken(a, 'Klaar') && bordOpScherm(a) === bordVan(MAT_5));
    tikTekst(a, 'Klaar');
    await wacht();
    await startPotje(a, 2);
    check('een nieuw potje vanaf de beginstand, met het puntenverschil en zonder de knoppen van het terugkijken', opSpeelscherm(a) && bordOpScherm(a) === bordVan([]) &&
      !zichtbaar(a, 'grafiek') && zichtbaar(a, 'verschil') && a.get('BD.mode') === 'move' && !kanTikken(a, '◀') && !kanTikken(a, 'Klaar'));
  });

  await regel('[7.14.11] kijken naar een bewaard potje verandert niets: de hele opslag en het profiel blijven letter voor letter, ook een potje dat bewaard staat, en daarna loopt er geen potje', async function (check) {
    zetDatum(KLAAR_DATUM);
    const nu = Date.now(), potjes = [klaarPost(BEGON - 2 * DAG, nu - 3600000), metSlagenKlaar(BEGON - DAG, nu - DAG)];
    const a = nieuwKind({ opslag: metKlaar(opslagOpStap(9, ['e2e4', 'e7e5'], { hoe: hoeVan(1) }), potjes) });
    await wacht();
    a.tik('tabIk');
    await wacht();
    const voor = alleOpslag(a);
    check('testopzet: een potje op stap 9 staat bewaard', !!turboPotje(a, 'stap9'));
    tikRij(a, 1);
    await wacht();
    for (let i = 0; i < 5; i++) tikTekst(a, '◀');
    tikTekst(a, '⏭ Stip');
    tikTekst(a, '⏭ Stip');
    tikTekst(a, '▶');
    a.tik('materiaal');
    await wacht();
    check('tijdens het kijken: alles hetzelfde, en geen potje', alleOpslag(a) === voor && a.get('session === null'));
    tikTekst(a, 'Klaar');
    await wacht(10000);
    check('na Klaar: alles letter voor letter hetzelfde', alleOpslag(a) === voor);
    check('en er loopt geen potje', a.get('session === null') && opThuis(a));
    tikRij(a, 0);
    await wacht();
    a.tik('backBtn');
    await wacht(10000);
    check('na de terugknop ook', alleOpslag(a) === voor && a.get('session === null'));
  });

  await regel('[7.14.12] een herlading terwijl een bewaard potje open is: de app opent thuis, de opslag is dezelfde, en de kaart staat er zoals ervoor', async function (check) {
    zetDatum(KLAAR_DATUM);
    const nu = Date.now(), potjes = [metSlagenKlaar(BEGON, nu - 3600000), klaarVan(BEGON - DAG, TWINTIG, 'remise', 'remise', nu - DAG)];
    /* een eerste herlading schrijft wat elk opstarten schrijft, zoals de week die het kind zag */
    const a = herlaad(nieuwKind({ opslag: metKlaar(maakOpslag(), potjes) }));
    await wacht();
    a.tik('tabIk');
    const voor = vastJSON(a.opslag._m), rijen = potjesRijen(a);
    tikRij(a, 0);
    await wacht();
    tikTekst(a, '◀');
    const b = herlaad(a);
    await wacht();
    check('thuis op Spelen, zonder potje en zonder terugkijken', opThuis(b) && zichtbaar(b, 'view-spelen') && b.get('session === null && kijk === null'));
    check('de opslag letter voor letter, met het profiel', vastJSON(b.opslag._m) === voor);
    b.tik('tabIk');
    check('de kaart zoals ervoor (' + JSON.stringify(potjesRijen(b)) + ')', rijen.length === 2 && JSON.stringify(potjesRijen(b)) === JSON.stringify(rijen));
    tikRij(b, 0);
    await wacht();
    check('en de rij opent het potje weer', bordOpScherm(b) === bordVan(MET_SLAGEN) && JSON.stringify(rijKijk(b)) === JSON.stringify(['◀', '▶ (uit)', '⏭ Stip', 'Klaar']));
  });

  await regel('[7.14.13] een potje dat eindigt terwijl de app open is, staat daarna bovenaan de kaart en opent zoals het eindigde', async function (check) {
    zetDatum(KLAAR_DATUM);
    Math.random = function () { return 0.5; };
    const nu = Date.now();
    const o = metKlaar(opslagOpStap(14, MAT_DOOR_KIND, { hoe: hoeVan(2) }), [klaarVan(BEGON - DAG, TWINTIG, 'remise', 'remise', nu - DAG),
      klaarVan(BEGON - 2 * DAG, MAT_4, 'verloren', 'mat', nu - 2 * DAG)]);
    const a = nieuwKind({ opslag: o });
    await wacht();
    a.tik('tabIk');
    check('testopzet: twee rijen (' + JSON.stringify(potjesRijen(a)) + ')', JSON.stringify(potjesRijen(a)) === JSON.stringify(['🤝 Remise · 10 zetten · 19 dec', '🐲 Turbo won · 2 zetten · 18 dec']));
    a.tik('tabSpelen');
    a.tik('verderKaart');
    await wacht();
    zet(a, 'd1h5');
    await wacht(2000);
    check('testopzet: het kind zette mat', a.get('!!(session && session.over)') && zichtbaar(a, 'eindkaart'));
    await naarHuis(a);
    a.tik('tabIk');
    check('het nieuwe potje bovenaan (' + JSON.stringify(potjesRijen(a)) + ')', JSON.stringify(potjesRijen(a)) === JSON.stringify(['🏆 Gewonnen · 3 zetten · 20 dec',
      '🤝 Remise · 10 zetten · 19 dec', '🐲 Turbo won · 2 zetten · 18 dec']));
    tikRij(a, 0);
    await wacht();
    check('het opent zoals het eindigde', bordOpScherm(a) === bordVan(MAT_5) && strookHtml(a) === 'Zet 3, jouw zet: <b>Dame d1 → h5</b>. Bij dit potje keek ik nog niet mee.');
  });

  await regel('[7.14.14] de afgelopen potjes worden alleen gelezen als Ik in beeld komt: niet bij het opstarten, op Spelen of Vrienden, tijdens een potje of tijdens het kijken', async function (check) {
    zetDatum(KLAAR_DATUM);
    const o = metKlaar(opslagOpStap(14, TWINTIG, { hoe: hoeVan(10) }), [klaarPost(BEGON - DAG, Date.now() - DAG)]), echt = o.getItem;
    let lezen = 0;
    o.getItem = function (k) { if (k === KLAAR) lezen++; return echt.call(this, k); };
    const turbo = vasteTurbo({ 21: 'h8g8', 23: 'd8d7' });
    try {
      const a = nieuwKind({ opslag: o });
      await wacht();
      const tel = [['opgestart', lezen]];
      a.ev('renderHome()');
      a.tik('tabVrienden');
      a.tik('tabSpelen');
      tel.push(['Spelen, Vrienden en renderHome', lezen]);
      a.tik('verderKaart');
      await wacht();
      for (const z of ['h1g1', 'd1d2']) await zetEnWacht(a, z);
      check('testopzet: vier halve zetten erbij', a.get('session.S.hist.length') === 24);
      tel.push(['tijdens het potje', lezen]);
      await geefOp(a);
      check('testopzet: opgegeven', a.get('!!(session && session.over)'));
      tel.push(['het einde, dat de lijst schrijft', lezen]);
      await naarHuis(a);
      a.tik('tabVrienden');
      tel.push(['thuis en Vrienden', lezen]);
      a.tik('tabIk');
      tel.push(['Ik', lezen]);
      a.ev('renderHome()');
      tikRij(a, 0);
      await wacht();
      tikTekst(a, '◀');
      tikTekst(a, '▶');
      tel.push(['renderHome op Ik en het kijken', lezen]);
      tikTekst(a, 'Klaar');
      await wacht();
      tel.push(['terug op Ik', lezen]);
      a.tik('tabSpelen');
      tel.push(['Spelen', lezen]);
      check('een keer bij het einde en een keer elke keer dat Ik in beeld komt (' + JSON.stringify(tel) + ')',
        JSON.stringify(tel.map(function (x) { return x[1]; })) === '[0,0,0,1,1,2,2,3,3]');
    } finally { turbo.terug(); }
  });

  await regel('[7.14.18] Ik openen schrijft niets: een lijst van een andere versie of met een potje dat niet te lezen is, blijft letter voor letter', async function (check) {
    zetDatum(KLAAR_DATUM);
    const nu = Date.now(), andere = maakOpslag();
    andere.setItem(KLAAR, JSON.stringify({ v: 2, potjes: [klaarPost(BEGON, nu - DAG)] }));
    const gevallen = [['een lijst van een andere versie', andere],
      ['een lijst met een potje dat niet te lezen is', metKlaar(maakOpslag(), [klaarPost(BEGON, nu - DAG), klaarPost(BEGON - DAG, nu - DAG, { uitslag: 'remise' })])]];
    for (const [wat, o] of gevallen) {
      const a = nieuwKind({ opslag: o });
      await wacht();
      const voor = vastJSON(a.opslag._m);
      a.tik('tabIk');
      await wacht(10000);
      check(wat + ': de opslag blijft letter voor letter', vastJSON(a.opslag._m) === voor);
    }
  });

  await regel('[7.14.19] na Alles wissen staat op Ik geen kaart "Je laatste potjes" meer', async function (check) {
    zetDatum(KLAAR_DATUM);
    const a = nieuwKind({ opslag: metKlaar(maakOpslag(), [klaarPost(BEGON, Date.now() - DAG)]) });
    a.tik('tabIk');
    check('testopzet: de kaart met een rij', potjesRijen(a).length === 1);
    a.tik('setBtn');
    await wacht();
    a.tik('setReset');
    await wacht();
    a.tik('rstGo');
    await wacht();
    vulIn(a, a.el('nameInp'), 'Testkind');
    a.tik('nameGo');
    await wacht();
    a.tik('tabIk');
    check('geen kaart en geen rij (' + JSON.stringify(potjesRijen(a)) + ')', !zichtbaar(a, 'ikPotjes') && a.el('klaarLijst').querySelectorAll('button').length === 0);
  });

  await regel('[7.14.20] bij een bewaard potje zegt de knop linksboven Terug, want er valt niets te pauzeren; in een potje dat loopt zegt hij weer Pauze', async function (check) {
    zetDatum(KLAAR_DATUM);
    const a = nieuwKind({ opslag: metKlaar(maakOpslag(), [klaarPost(BEGON, Date.now() - DAG)]) });
    a.tik('tabIk');
    tikRij(a, 0);
    await wacht();
    check('bij het bewaarde potje: "‹ Terug" (' + tekstVan(a, 'backBtn') + ')', tekstVan(a, 'backBtn') === '‹ Terug');
    a.tik('backBtn');
    await wacht();
    await startPotje(a, 2);
    check('in een potje dat loopt: "‹ Pauze" (' + tekstVan(a, 'backBtn') + ')', tekstVan(a, 'backBtn') === '‹ Pauze');
  });
  await regel('[7.14.15] na een oefening staat op het speelscherm van een bewaard potje niets van die oefening: geen opdracht, uitleg of keuzes onder het bord, en geen ronde of sterren in de balk', async function (check) {
    zetDatum(KLAAR_DATUM);
    let z = 7;
    Math.random = function () { z = (z * 16807) % 2147483647; return z / 2147483647; };
    const a = nieuwKind({ opslag: metKlaar(maakOpslag(), [metSlagenKlaar(BEGON, Date.now() - DAG)]) });
    const kijkNa = async function (wat) {
      a.tik('backBtn');
      await wacht();
      a.tik('tabIk');
      tikRij(a, 0);
      await wacht();
      check(wat + ': onder het bord alleen het terugkijken, en in de balk alleen de stap', !zichtbaar(a, 'hulpZin') && !zichtbaar(a, 'taskBox') &&
        !zichtbaar(a, 'optionsBox') && tekstVan(a, 'roundChip') === '' && !zichtbaar(a, 'drillStars') && balkNaam(a) === STAPNAMEN[16] &&
        JSON.stringify(rijKijk(a)) === JSON.stringify(['◀', '▶ (uit)', '⏭ Stip', 'Klaar']));
      tikTekst(a, 'Klaar');
      await wacht();
    };
    await startOefening(a, 'scan');
    check('testopzet: Speurogen met de opdracht onder het bord, de ronde en de sterren', zichtbaar(a, 'hulpZin') && /van 5/.test(tekstVan(a, 'roundChip')) &&
      zichtbaar(a, 'drillStars'));
    await kijkNa('na een opdracht van Speurogen');
    await startOefening(a, 'scan');
    await scanGoed(a);
    check('testopzet: de uitleg onder het bord', zichtbaar(a, 'taskBox'));
    await kijkNa('na een antwoord in Speurogen');
    await startOefening(a, 'best3');
    check('testopzet: De Beste Zet met drie keuzes', zichtbaar(a, 'optionsBox'));
    await kijkNa('na De Beste Zet');
  });

  /* ================= [7.12.x] Waarom: de les van een zet met een stip, vanuit het terugkijken ================= */

  /* 1.e4 e5 2.Pf3 d6 3.Pg5? Dxg5 4.d3 a6 5.a3? (Lxg5 won de dame) b6 6.Lxg5 a5 7.h3, en dan de paarden heen en weer tot
     11.Pb1 dezelfde stelling voor de derde keer geeft, terwijl het kind voor stond. Drie lessen: een paard dat onbeschermd
     stond en dat Turbo pakte, een gemiste dame, en een remise door de zet zelf. */
  const WAAROM = ['e2e4', 'e7e5', 'g1f3', 'd7d6', 'f3g5', 'd8g5', 'd2d3', 'a7a6', 'a2a3', 'b7b6', 'c1g5', 'a6a5', 'h2h3', 'g8f6',
    'b1c3', 'f6g8', 'c3b1', 'g8f6', 'b1c3', 'f6g8', 'c3b1'];
  const WAAROM_STIPPEN = [4, 8, 20];
  /* per stip de stappen van zijn les: [zin, pijl, het aantal halve zetten op het bord] */
  const WAAROM_LESSEN = {
    4: [['Zet 3, jouw zet: Paard f3 → g5.', 'f3g5:a-sun', 4], ['Je paard ging naar g5. Daar stond het onbeschermd, en ik pakte het (3 punten).', 'd8g5:a-coral', 5],
      ['Beter was: Loper f1 → b5.', 'f1b5:a-leaf', 4], ['Volgende keer: kijk of je stuk daar gedekt is.', '', 4]],
    8: [['Zet 5, jouw zet: Pion a2 → a3.', 'a2a3:a-sun', 8], ['Je kon mijn dame op g5 pakken. Dat had je 9 punten opgeleverd.', 'c1g5:a-leaf', 8],
      ['Volgende keer: kijk eerst wat jij kunt pakken.', '', 8]],
    20: [['Zet 11, jouw zet: Paard c3 → b1.', 'c3b1:a-sun', 20], ['Na je zet stond dezelfde stelling er voor de derde keer. Dat is remise.', '', 21],
      ['Beter was: Paard c3 → d5.', 'c3d5:a-leaf', 20], ['Volgende keer: sta je voor, kijk dan of je zet geen remise geeft.', '', 20]]
  };
  /* de kosten van de zetten van het kind voor de laatste, zoals het potje ze tijdens het spelen bewaarde; een keer gemeten */
  let waaromGemeten = null;
  const waaromKosten = function () {
    if (!waaromGemeten) { waaromGemeten = {}; for (let p = 0; p < 20; p += 2) waaromGemeten[p] = verwachteKost(WAAROM.slice(0, p), WAAROM[p]); }
    return kopie(waaromGemeten);
  };
  /* Het bewaarde potje op stap 11 opent en het kind speelt 11.Pb1, of geeft op; dan ligt de eindkaart er. De zetten in zonder
     kosten niets (beide scores gelijk), zodat een andere zet de les van de eindkaart is. */
  const waaromEinde = async function (o) {
    o = o || {};
    const kosten = waaromKosten();
    for (const p of o.zonder || []) kosten[p].s = kosten[p].e;
    Math.random = function () { return 0.5; };
    const a = nieuwKind({ opslag: opslagMetRecord(2, WAAROM.slice(0, 20), { maat: 1, kosten: kosten, hoe: hoeVan(10) }), beweging: !!o.beweging });
    await wacht();
    a.tik('verderKaart');
    await wacht();
    if (o.opgeven) await geefOp(a); else await zetEnWacht(a, 'c3b1');
    await wacht();
    return a;
  };
  /* een les lezen zoals een kind hem ziet, na een tik op de knop die hem opent: per stap de zin, de pijlen, het bord en de
     knoppen onder het bord */
  const lesLezen = async function (a, knop) {
    const uit = [];
    tikTekst(a, knop);
    await wacht();
    for (let i = 0; i < 6; i++) {
      uit.push({ zin: strookZin(a), pijl: pijlen(a), bord: bordOpScherm(a), rij: rijKijk(a) });
      if (!kanTikken(a, 'Verder')) break;
      tikTekst(a, 'Verder');
      await wacht();
    }
    return uit;
  };
  /* Na 13, 17 en 21 halve zetten staan dezelfde stukken op het bord, dus het bord zegt niet welke zet in beeld is: de test
     telt zelf mee. Met ◀ en ▶ van halve zet van naar halve zet naar, zoals een kind tikt. */
  const tikNaar = function (a, van, naar) {
    for (let k = van; k > naar; k--) tikTekst(a, '◀');
    for (let k = van; k < naar; k++) tikTekst(a, '▶');
    return naar;
  };
  const stappenZoals = function (st, verwacht) {
    return st.length === verwacht.length && verwacht.every(function (v, i) { return st[i].zin === v[0] && st[i].pijl === v[1] && st[i].bord === bordVan(WAAROM.slice(0, v[2])); });
  };

  await regel('[7.12.1] bij een stip biedt de strook 👀 Waarom?, en alleen daar: niet bij een andere zet van het kind, niet bij een zet van Turbo, ' +
    'niet zolang de strook nog niet veranderde, en niet in een potje zonder kosten of zonder les', async function (check) {
    const a = await waaromEinde();
    check('testopzet: remise door de derde keer dezelfde stelling, en de eindkaart', a.get('gameEnd(session.S).reason') === 'herhaling' && zichtbaar(a, 'eindkaart'));
    check('op de eindkaart geen Waarom', !kanTikken(a, 'Waarom'));
    tikTekst(a, 'Bekijk het bord');
    await wacht();
    const borden = bordenVan(WAAROM), fout = [];
    check('testopzet: de stippen bij de drie lessen (' + JSON.stringify(stipPlekken(a, 21)) + ')', JSON.stringify(stipPlekken(a, 21)) === JSON.stringify(WAAROM_STIPPEN));
    check('het terugkijken opent bij de laatste zet, een stip, met de strook zoals hij was en nog zonder Waarom', bordOpScherm(a) === borden[21] &&
      laatsteZet(a) === 'c3b1' && !kanTikken(a, 'Waarom'));
    let k = 21;
    for (let n = 20; n >= 1; n--) { k = tikNaar(a, k, n); if (kanTikken(a, 'Waarom') !== (WAAROM_STIPPEN.indexOf(n - 1) >= 0)) fout.push(n); }
    k = tikNaar(a, k, 21);
    if (!kanTikken(a, 'Waarom')) fout.push(21);
    check('Waarom precies bij de drie stippen, nooit bij een zet van Turbo (' + fout.join(', ') + ')', !fout.length);
    check('bij de laatste stip staat "👀 Waarom?" naast de zin van de stip (' + strookHtml(a) + ')', strookHtml(a) === 'Zet 11: hier had je een betere zet.' &&
      knopTeksten(a).some(function (t) { return t.trim() === '👀 Waarom?'; }));
    for (const [wat, extra] of [['zonder kosten', undefined], ['zonder les', metKosten(TWINTIG, STIPPEN[0][1])]]) {
      const b = await geefOpIn(TWINTIG, extra);
      tikTekst(b, 'Bekijk het bord');
      await wacht();
      const tb = bordenVan(TWINTIG), nergens = [];
      for (let k = 20; k >= 1; k--) { stapNaar(b, tb, k); if (kanTikken(b, 'Waarom')) nergens.push(k); }
      check(wat + ': geen stip, en nergens Waarom (' + nergens.join(', ') + ')', grafiekVan(b).stippen.length === 0 && !nergens.length);
    }
  });

  await regel('[7.12.2] Waarom bij elke stip opent de les van die zet: elke stap de zin, de pijl en het bord van de les die de eindkaart voor die zet ' +
    'geeft, en elk bord dat van het potje na die halve zet; een verlies, een gemiste kans en een remise', async function (check) {
    const a = await waaromEinde();
    /* op elk ander apparaat is een andere zet de les van de eindkaart */
    const eind = { 4: await waaromEinde({ zonder: [8], opgeven: true }), 8: await waaromEinde(), 20: await waaromEinde({ zonder: [4, 8] }) };
    tikTekst(a, 'Bekijk het bord');
    await wacht();
    const borden = bordenVan(WAAROM);
    let k = 21;
    for (const p of WAAROM_STIPPEN) {
      k = tikNaar(a, k, p + 1);
      const st = await lesLezen(a, 'Waarom'), les = await lesLezen(eind[p], 'Leermoment');
      check('zet ' + p + ', testopzet: de les van de eindkaart is deze zet (' + (les[0] && les[0].zin) + ')', !!les[0] && les[0].zin === WAAROM_LESSEN[p][0][0]);
      check('zet ' + p + ': evenveel stappen als de les van de eindkaart (' + st.length + ' tegen ' + les.length + ')', st.length === les.length);
      les.forEach(function (x, i) {
        const y = st[i] || {};
        check('zet ' + p + ', stap ' + (i + 1) + ': dezelfde zin, pijl en hetzelfde bord als op de eindkaart (' + y.zin + ' | ' + y.pijl + ')', y.zin === x.zin && y.pijl === x.pijl && y.bord === x.bord);
        const laatste = i === les.length - 1;
        check('zet ' + p + ', stap ' + (i + 1) + ': op de eindkaart ' + (laatste ? 'Nog eens en Uitslag ▶' : 'Verder en Uitslag') + ' (' + JSON.stringify(x.rij) + ')',
          JSON.stringify(x.rij) === JSON.stringify(laatste ? ['↺ Nog eens', 'Uitslag ▶'] : ['Verder ▶', 'Uitslag']));
        check('zet ' + p + ', stap ' + (i + 1) + ': dezelfde knoppen, met Terug waar de eindkaart Uitslag heeft (' + JSON.stringify(y.rij) + ')',
          JSON.stringify(y.rij) === JSON.stringify(laatste ? ['↺ Nog eens', '◀ Terug'] : ['Verder ▶', '◀ Terug']));
      });
      WAAROM_LESSEN[p].forEach(function (v, i) {
        const y = st[i] || {};
        check('zet ' + p + ', stap ' + (i + 1) + ': "' + v[0] + '", ' + (v[1] || 'zonder pijl') + ', op het bord na ' + v[2] + ' halve zetten', y.zin === v[0] && y.pijl === v[1] && y.bord === borden[v[2]]);
      });
      tikTekst(a, 'Terug');
      await wacht();
    }
  });

  await regel('[7.12.3] Terug brengt bij elke stap het terugkijken terug zoals het was: dezelfde zet, dezelfde strook met Waarom, dezelfde rij en grafiek; ' +
    'Nog eens begint weer bij stap 1, en daarna stapt het terugkijken door zoals altijd', async function (check) {
    const a = await waaromEinde();
    tikTekst(a, 'Bekijk het bord');
    await wacht();
    const borden = bordenVan(WAAROM);
    tikNaar(a, 21, 5);
    const kijk = function () {
      return JSON.stringify({ bord: bordOpScherm(a), strook: strookHtml(a), waarom: kanTikken(a, 'Waarom'), rij: rijKijk(a), grafiek: grafiekVan(a),
        bd: a.get('JSON.stringify([BD.mode, BD.last, BD.check, BD.arrows])') });
    };
    const voor = kijk();
    check('testopzet: zet 3 in beeld, met de zin van de stip en Waarom', bordOpScherm(a) === borden[5] && strookHtml(a) === 'Zet 3: er was een zet die 3 punten beter was.' &&
      kanTikken(a, 'Waarom'));
    for (let n = 1; n <= 4; n++) {
      tikTekst(a, 'Waarom');
      await wacht();
      for (let i = 1; i < n; i++) { tikTekst(a, 'Verder'); await wacht(); }
      const rij = rijKijk(a);
      check('stap ' + n + ': onder het bord ' + (n < 4 ? 'Verder en Terug' : 'Nog eens en Terug') + ', niets van het terugkijken (' + JSON.stringify(rij) + ')',
        JSON.stringify(rij) === JSON.stringify(n < 4 ? ['Verder ▶', '◀ Terug'] : ['↺ Nog eens', '◀ Terug']));
      check('stap ' + n + ': de zin van de stap zonder Waarom, en de grafiek blijft in de balk (' + strookZin(a) + ')', strookZin(a) === WAAROM_LESSEN[4][n - 1][0] &&
        !kanTikken(a, 'Waarom') && zichtbaar(a, 'grafiek') && !zichtbaar(a, 'verschil'));
      tikTekst(a, 'Terug');
      await wacht();
      check('Terug bij stap ' + n + ': het terugkijken zoals het was (' + kijk() + ')', kijk() === voor);
    }
    tikTekst(a, 'Waarom');
    await wacht();
    const eerste = JSON.stringify([strookZin(a), pijlen(a), bordOpScherm(a)]);
    for (let i = 0; i < 3; i++) { tikTekst(a, 'Verder'); await wacht(); }
    tikTekst(a, 'Nog eens');
    await wacht();
    check('Nog eens begint weer bij stap 1', JSON.stringify([strookZin(a), pijlen(a), bordOpScherm(a)]) === eerste && JSON.stringify(rijKijk(a)) === JSON.stringify(['Verder ▶', '◀ Terug']));
    for (let i = 0; i < 3; i++) { tikTekst(a, 'Verder'); await wacht(); }
    check('en daarna weer tot de laatste stap', strookZin(a) === WAAROM_LESSEN[4][3][0] && kanTikken(a, 'Nog eens'));
    tikTekst(a, 'Terug');
    await wacht();
    check('Terug na Nog eens: het terugkijken zoals het was', kijk() === voor);
    tikTekst(a, '▶');
    check('▶: de zet van Turbo erna, zonder Waarom (' + strookHtml(a) + ')', bordOpScherm(a) === borden[6] && strookHtml(a) === zetZin(WAAROM, 6) && laatsteZet(a) === 'd8g5' &&
      !kanTikken(a, 'Waarom'));
    tikTekst(a, '⏭ Stip');
    check('⏭ Stip: de volgende stip, met Waarom (' + strookHtml(a) + ')', bordOpScherm(a) === borden[9] && strookHtml(a) === 'Zet 5: er was een zet die 9 punten beter was.' &&
      kanTikken(a, 'Waarom'));
    tikTekst(a, '◀');
    check('◀: de zet van Turbo ervoor, zonder Waarom', bordOpScherm(a) === borden[8] && strookHtml(a) === zetZin(WAAROM, 8) && !kanTikken(a, 'Waarom'));
    tikTekst(a, '⏭ Stip');
    tikTekst(a, 'Uitslag');
    await wacht();
    check('Uitslag vanaf een stip: de kaart, en geen Waarom meer', zichtbaar(a, 'eindkaart') && !kanTikken(a, 'Waarom') && JSON.stringify(rijOnder(a)) === JSON.stringify(RIJ_NA_EINDE));
  });

  await regel('[7.12.4] Waarom verandert niets aan het potje van de sessie of aan de opslag, en daarna geven Uitslag en Zet terug precies wat een apparaat ' +
    'geeft dat Waarom nooit opende', async function (check) {
    zetDatum(KLAAR_DATUM);
    const a = await waaromEinde(), b = await waaromEinde();
    const scherm = function (x) {
      return JSON.stringify({ kaart: zichtbaar(x, 'eindkaart') && tekstVan(x, 'eindkaart'), rij: rijKijk(x), bord: bordOpScherm(x), strook: strookHtml(x),
        waarom: kanTikken(x, 'Waarom'), balk: zichtbaar(x, 'verschil') && tekstVan(x, 'materiaal'), grafiek: zichtbaar(x, 'grafiek'),
        velden: x.get('(function () { var s = []; for (var sq = 0; sq < 128; sq++) if (!(sq & 0x88)) s.push(cellEls[sq].className); return s.join(","); })()'),
        bd: x.get('JSON.stringify([BD.mode, BD.last, BD.check, BD.sel, BD.arrows, Array.from(BD.glow), Array.from(BD.spy), Array.from(BD.marks), Array.from(BD.dots), BD.result])') });
    };
    const spel = function (x) {
      return x.get('JSON.stringify({ zetten: session.S.hist.map(function (u) { return moveKey(u.m); }), kosten: session.kosten, hoe: hoeInPotje(session.S), over: session.over, geteld: session.geteld })');
    };
    const opslag = function (x) { return JSON.stringify([opgeslagen(x, POTJE), opgeslagen(x, KLAAR), opgeslagen(x, 'schaakheld-herkansing')]); };
    const spelVoor = spel(a), opslagVoor = opslag(a);
    check('testopzet: twee keer hetzelfde einde', scherm(b) === scherm(a) && spel(b) === spelVoor && !!opgeslagen(a, KLAAR) && a.get('gameEnd(session.S).reason') === 'herhaling');
    tikTekst(a, 'Bekijk het bord');
    await wacht();
    const fout = [];
    let k = 21;
    for (const p of WAAROM_STIPPEN) {
      k = tikNaar(a, k, p + 1);
      tikTekst(a, 'Waarom');
      await wacht();
      for (let i = 0; i < 6; i++) {
        if (spel(a) !== spelVoor || opslag(a) !== opslagVoor) fout.push('zet ' + p + ' stap ' + (i + 1));
        if (!kanTikken(a, 'Verder')) break;
        tikTekst(a, 'Verder');
        await wacht();
      }
      tikTekst(a, 'Nog eens');
      await wacht();
      tikTekst(a, 'Verder');
      await wacht();
      tikTekst(a, 'Terug');
      await wacht();
      if (spel(a) !== spelVoor || opslag(a) !== opslagVoor) fout.push('zet ' + p + ' na Terug');
    }
    check('in geen enkele stap veranderde het potje van de sessie of de opslag (' + fout.join(', ') + ')', !fout.length);
    tikNaar(a, k, 9);
    tikTekst(a, 'Waarom');
    await wacht();
    tikTekst(a, 'Verder');
    await wacht();
    tikTekst(a, 'Terug');
    await wacht();
    tikTekst(a, '◀');
    tikTekst(a, 'Uitslag');
    await wacht();
    check('Uitslag: alles zoals bij het apparaat dat Waarom nooit opende (' + scherm(a) + ' tegen ' + scherm(b) + ')', scherm(a) === scherm(b) && spel(a) === spelVoor &&
      opslag(a) === opslagVoor);
    tikTekst(a, 'Zet terug');
    tikTekst(b, 'Zet terug');
    await wacht();
    const naTerug = function (x) { return spel(x) + JSON.stringify(turboPotje(x, '2')) + scherm(x); };
    check('Zet terug na Waarom geeft hetzelfde potje als zonder (' + naTerug(a) + ' tegen ' + naTerug(b) + ')', naTerug(a) === naTerug(b) &&
      a.get('session.S.hist.length') === 20 && !a.get('session.over'));
  });

  /* het afgelopen potje van WAAROM, bewaard, en geopend zoals een kind het opent: thuis, Ik, een tik op zijn rij */
  const waaromBewaard = async function (o) {
    zetDatum(KLAAR_DATUM);
    const a = await waaromEinde(o);
    a.tik('backBtn');
    await wacht();
    a.tik('tabIk');
    tikRij(a, 0);
    await wacht();
    return a;
  };
  const opDeLijst = function (a) { return opThuis(a) && zichtbaar(a, 'view-ik') && zichtbaar(a, 'ikPotjes') && a.get('session === null && kijk === null') && !zichtbaar(a, 'grafiek'); };

  await regel('[7.12.5] een bewaard afgelopen potje, geopend met een tik op zijn rij in Je laatste potjes: eindigt het op een stip, dan biedt de strook meteen Waarom; ' +
    'Waarom geeft bij elke stip de stappen van zijn les; uit de stappen brengen ◀ Terug en de knop linksboven het terugkijken terug bij dezelfde zet, ' +
    'en daarbuiten brengen Klaar en de knop linksboven terug naar de lijst', async function (check) {
    const a = await waaromBewaard();
    const p0 = klaarGelezen(a)[0], borden = bordenVan(WAAROM);
    check('testopzet: het potje staat in de lijst met de kosten van elke zet van het kind, ook de laatste', !!p0 && JSON.stringify(p0.moves) === JSON.stringify(WAAROM) &&
      Object.keys(p0.kosten || {}).length === 11);
    check('testopzet: het terugkijken zonder sessie bij de laatste zet, met zijn stippen, en linksboven ‹ Terug', a.get('session === null') && zichtbaar(a, 'grafiek') &&
      bordOpScherm(a) === borden[21] && JSON.stringify(stipPlekken(a, 21)) === JSON.stringify(WAAROM_STIPPEN) && tekstVan(a, 'backBtn') === '‹ Terug');
    check('het potje eindigt op een stip: de strook zegt de stip en biedt meteen Waarom (' + strookHtml(a) + ')', strookHtml(a) === 'Zet 11: hier had je een betere zet.' &&
      kanTikken(a, 'Waarom'));
    const beeld = function () { return JSON.stringify([bordOpScherm(a), strookHtml(a), kanTikken(a, 'Waarom'), rijKijk(a), laatsteZet(a), a.get('kijk && kijk.k')]); };
    let k = 21;
    for (const p of WAAROM_STIPPEN.slice().reverse()) {
      k = tikNaar(a, k, p + 1);
      const voor = beeld();
      const st = await lesLezen(a, 'Waarom');
      check('zet ' + p + ': de stappen van zijn les (' + st.map(function (x) { return x.zin + ' ' + x.pijl; }).join(' | ') + ')', stappenZoals(st, WAAROM_LESSEN[p]) &&
        a.get('session === null'));
      tikTekst(a, '◀ Terug');
      await wacht();
      check('zet ' + p + ': ◀ Terug brengt het terugkijken terug zoals het was (' + beeld() + ')', beeld() === voor);
      tikTekst(a, 'Waarom');
      await wacht();
      tikTekst(a, 'Verder');
      await wacht();
      check('zet ' + p + ', testopzet: stap 2, en linksboven ‹ Terug', tekstVan(a, 'backBtn') === '‹ Terug' && strookZin(a) === WAAROM_LESSEN[p][1][0]);
      a.tik('backBtn');
      await wacht();
      check('zet ' + p + ': de knop linksboven in de stappen doet wat ◀ Terug doet, niet de lijst (' + beeld() + ')', beeld() === voor && opSpeelscherm(a));
    }
    tikTekst(a, 'Klaar');
    await wacht();
    check('Klaar na Waarom: op Ik, met de lijst in beeld', opDeLijst(a));
    tikRij(a, 0);
    await wacht();
    tikTekst(a, 'Waarom');
    await wacht();
    tikTekst(a, '◀ Terug');
    await wacht();
    a.tik('backBtn');
    await wacht();
    check('buiten de stappen brengt de knop linksboven terug naar de lijst', opDeLijst(a));
  });

  await regel('[7.12.6] uit de stappen midden in een zet, met ◀ Terug na een potje of met de knop linksboven in een bewaard potje: die zet valt weg, ' +
    'en het terugkijken staat er zoals het was', async function (check) {
    for (const wat of ['◀ Terug na een potje', 'de knop linksboven in een bewaard potje']) {
      const bewaard = wat !== '◀ Terug na een potje';
      const a = bewaard ? await waaromBewaard({ beweging: true }) : await waaromEinde({ beweging: true });
      if (!bewaard) { tikTekst(a, 'Bekijk het bord'); await wacht(); }
      tikNaar(a, 21, 5);
      const beeld = function () { return JSON.stringify([bordOpScherm(a), strookHtml(a), kanTikken(a, 'Waarom'), rijKijk(a), pijlen(a), laatsteZet(a)]); };
      const voor = beeld();
      tikTekst(a, 'Waarom');
      await wacht();
      tikTekst(a, 'Verder');
      check(wat + ', testopzet: de zet van stap 2 schuift nog, en Verder staat uit (' + JSON.stringify(rijKijk(a)) + ')',
        JSON.stringify(rijKijk(a)) === JSON.stringify(['Verder ▶ (uit)', '◀ Terug']));
      if (bewaard) a.tik('backBtn'); else tikTekst(a, '◀ Terug');
      await wacht();
      check(wat + ': na het schuiven het terugkijken zoals het was, zonder de zet of de stap (' + beeld() + ')', beeld() === voor);
    }
  });

  await regel('[7.12.6] wie bij Waarom naar huis gaat, krijgt in een volgend potje geen Waarom, geen knoppen van de stappen en een bord dat zetten aanneemt', async function (check) {
    for (const wat of ['met Waarom in de strook', 'midden in de stappen']) {
      const a = await waaromEinde();
      tikTekst(a, 'Bekijk het bord');
      await wacht();
      tikNaar(a, 21, 9);
      check(wat + ', testopzet: Waarom staat er', kanTikken(a, 'Waarom'));
      if (wat === 'midden in de stappen') { tikTekst(a, 'Waarom'); await wacht(); tikTekst(a, 'Verder'); await wacht(); }
      a.tik('backBtn');
      await wacht();
      check(wat + ': thuis', opThuis(a));
      await startPotje(a, 2);
      check(wat + ': een nieuw potje vanaf de beginstand, zonder pijl, met het puntenverschil en een bord dat zetten aanneemt', opSpeelscherm(a) && bordOpScherm(a) === bordVan([]) &&
        pijlen(a) === '' && !zichtbaar(a, 'grafiek') && zichtbaar(a, 'verschil') && a.get('BD.mode') === 'move');
      check(wat + ': geen Waarom, Verder, Nog eens of Terug', !kanTikken(a, 'Waarom') && !kanTikken(a, 'Verder') && !kanTikken(a, 'Nog eens') && !kanTikken(a, 'Terug'));
    }
  });

  /* 1.e3 b6 2.Pf3 La6 3.De2? Lxe2 4.Lxe2: de dame staat op e2 gedekt, Turbo slaat haar, en het kind slaat terug. Of het kind
     terugsloeg, leest de les in de halve zet na het antwoord van Turbo. */
  const SLAG_TERUG = ['e2e3', 'b7b6', 'g1f3', 'c8a6', 'd1e2', 'a6e2', 'f1e2', 'e7e6', 'e1g1', 'f8e7', 'b1c3', 'g8f6', 'd2d4', 'e8g8', 'a2a3', 'd7d6',
    'h2h3', 'b8d7', 'b2b4', 'c7c5'];
  await regel('[7.12.8] Waarom bij een les die leest wat het kind na het antwoord van Turbo deed (het sloeg terug): dezelfde stappen als de les van de eindkaart, ' +
    'met "Na het terugslaan"', async function (check) {
    const kosten = {};
    kosten[4] = verwachteKost(SLAG_TERUG.slice(0, 4), SLAG_TERUG[4]);
    const a = await geefOpIn(SLAG_TERUG, { maat: 1, kosten: kosten, hoe: hoeVan(10) });
    const eind = await lesLezen(a, 'Leermoment');
    tikTekst(a, 'Uitslag');
    await wacht();
    tikTekst(a, 'Bekijk het bord');
    await wacht();
    tikNaar(a, 20, 5);
    const st = await lesLezen(a, 'Waarom');
    const zin = 'Je dame op e2 kon ik slaan met mijn loper. Na het terugslaan was je 6 punten kwijt.';
    check('testopzet: de les van de eindkaart is de slag op e2, en het kind sloeg terug (' + (eind[1] && eind[1].zin) + ')', !!eind[1] && eind[1].zin === zin);
    check('Waarom: dezelfde zinnen, pijlen en borden als de eindkaart (' + st.map(function (x) { return x.zin; }).join(' | ') + ')', st.length === 4 &&
      JSON.stringify(st.map(function (x) { return [x.zin, x.pijl, x.bord]; })) === JSON.stringify(eind.map(function (x) { return [x.zin, x.pijl, x.bord]; })));
  });

  /* ================= [7.13.x] "💭 Je plan?": wat Turbo bij zijn zet vooruitkijkt ================= */

  /* 1.Pc3 d5 2.e3 Pa6 ... 10.Pa4 Pxc2+ 11.Kd1 Lg4 12.Df3 Pf2+: Turbo ziet daarna mat in twee. 1.d4 d5 ... 10.a4 Db1+: na
     11.Lc1 Dxc1 staat wit mat. */
  const MAT_LATER = ['b1c3', 'd7d5', 'e2e3', 'b8a6', 'e3e4', 'g8f6', 'f2f4', 'f6e4', 'b2b3', 'd8d6', 'd1e2', 'd6c6', 'e2e3', 'a6b4',
    'c3a4', 'b4c2', 'e1d1', 'c8g4', 'e3f3', 'e4f2'];
  const MAT_METEEN = ['d2d4', 'd7d5', 'b2b3', 'c8d7', 'c1f4', 'b8c6', 'c2c4', 'd5c4', 'a2a3', 'c4b3', 'd1d3', 'b3b2', 'd3h7', 'b2a1q',
    'h7e4', 'g8f6', 'g2g4', 'f6e4', 'a3a4', 'a1b1'];
  const PLAN_LAATSTE = 'Verder kijk ik niet. Jij kunt verder kijken dan ik!';
  const alleHoe = function (zetten, hoe) { const uit = []; for (let i = 0; i < Math.floor(zetten.length / 2); i++) uit.push(hoe); return uit; };
  /* het bewaarde potje op deze stap, met hoe Turbo zijn zetten koos; het kind geeft op en kijkt terug */
  const kijkOpStap = async function (stap, zetten, hoe) {
    Math.random = function () { return 0.5; };
    const a = await opentPotje(opslagOpStap(stap, zetten, { hoe: hoe }));
    await geefOp(a);
    tikTekst(a, 'Bekijk het bord');
    await wacht();
    return a;
  };
  const planKnop = function (a) { return kanTikken(a, '💭 Je plan?'); };
  /* het kind vraagt het plan en tikt Verder tot het eind: per zin de strook, de pijlen, het bord en de rij onder het bord */
  const vraagPlan = async function (a) {
    tikTekst(a, '💭 Je plan?');
    await wacht();
    const uit = [];
    for (let i = 0; i < 8; i++) {
      uit.push({ zin: strookHtml(a), pijl: pijlen(a), bord: bordOpScherm(a), rij: rijKijk(a).join('|'), knop: planKnop(a) });
      if (!kanTikken(a, 'Verder ▶')) break;
      tikTekst(a, 'Verder ▶');
    }
    return uit;
  };
  /* wat het kind per zin hoort te zien: de zin, de pijl, en de zetten van de lijn die op het bord staan */
  const zinnen = function (zetten, k, lijst) {
    return lijst.map(function (x, i) {
      return { zin: x[0], pijl: x[1] || '', bord: bordVan(zetten.slice(0, k).concat(x[2] || [])), rij: i === lijst.length - 1 ? 'Oké' : 'Verder ▶', knop: false };
    });
  };
  const vergelijk = function (check, naam, kreeg, verwacht) {
    check(naam + ': ' + verwacht.length + ' zinnen (' + kreeg.map(function (x) { return x.zin; }).join(' | ') + ')', kreeg.length === verwacht.length);
    verwacht.forEach(function (v, i) {
      const k = kreeg[i] || {};
      check(naam + ', zin ' + (i + 1) + ': ' + JSON.stringify({ zin: k.zin, pijl: k.pijl, rij: k.rij, knop: k.knop }) + ' (verwacht ' + JSON.stringify({ zin: v.zin, pijl: v.pijl, rij: v.rij }) + ')',
        k.zin === v.zin && k.pijl === v.pijl && k.rij === v.rij && k.knop === false);
      check(naam + ', zin ' + (i + 1) + ': het bord', k.bord === v.bord);
    });
  };
  /* het aantal keer dat de app vraagt wat Turbo vooruitkijkt */
  const telPlannen = function () {
    const echt = turboPlan, teller = { n: 0, terug: function () { turboPlan = echt; } };
    turboPlan = function () { teller.n++; return echt.apply(this, arguments); };
    return teller;
  };

  await regel('[7.13.7] "💭 Je plan?" staat in de strook precies bij een zet van Turbo waarvan het potje weet hoe hij hem koos; niet als het terugkijken ' +
    'opengaat, en weg na Uitslag en als het kind naar huis gaat', async function (check) {
    const hoe = hoeVan(10), a = await geefOpIn(TWINTIG, { hoe: hoe });
    tikTekst(a, 'Bekijk het bord');
    await wacht();
    check('testopzet: zetten van Turbo uit het boek, zomaar, door vooruit te kijken en zonder notitie (' + JSON.stringify(hoe) + ')',
      ['boek', 'toeval', 'zoek', null].every(function (h) { return hoe.indexOf(h) >= 0; }));
    check('als het terugkijken opengaat, niet: de strook is nog die van de kaart', !planKnop(a) && !zichtbaar(a, 'kijkKnop'));
    const borden = bordenVan(TWINTIG), fout = [];
    for (let k = 1; k <= 20; k++) {
      stapNaar(a, borden, k);
      const moet = k % 2 === 0 && hoe[k / 2 - 1] !== null;
      if (planKnop(a) !== moet || zichtbaar(a, 'kijkKnop') !== moet) fout.push(k + (moet ? ' mist hem' : ' heeft hem'));
    }
    check('bij elke halve zet precies goed (' + fout.join(', ') + ')', !fout.length);
    stapNaar(a, borden, 20);
    check('testopzet: bij de laatste zet staat hij er', planKnop(a));
    tikTekst(a, 'Uitslag');
    await wacht();
    check('na Uitslag is hij weg', !planKnop(a) && !zichtbaar(a, 'kijkKnop'));
    tikTekst(a, 'Bekijk het bord');
    await wacht();
    stapNaar(a, borden, 2);
    check('testopzet: weer terugkijken, bij een zet uit het boek', planKnop(a));
    a.tik('backBtn');
    await wacht();
    check('thuis is hij weg', opThuis(a) && !zichtbaar(a, 'kijkKnop'));
    await startPotje(a, 2);
    check('en in een nieuw potje ook', opSpeelscherm(a) && !zichtbaar(a, 'kijkKnop') && !planKnop(a));
  });

  await regel('[7.13.8] een zet uit het boek en een zet zomaar: de zin, dan de laatste zin, zonder pijl en zonder te rekenen; Oké zet het terugkijken terug', async function (check) {
    const teller = telPlannen();
    try {
      const hoe = alleHoe(TWINTIG, 'boek');
      hoe[2] = 'toeval';
      const a = await geefOpIn(TWINTIG, { hoe: hoe });
      tikTekst(a, 'Bekijk het bord');
      await wacht();
      const borden = bordenVan(TWINTIG);
      for (const [k, zin] of [[2, 'Die zet ken ik uit mijn openingsboek.'], [6, 'Die zet deed ik zomaar. Ik lette even niet op! 😴']]) {
        stapNaar(a, borden, k);
        tikTekst(a, '💭 Je plan?');
        check('zet ' + k + ': meteen de zin, zonder spinner (' + strookHtml(a) + ')', !zichtbaar(a, 'spin') && strookHtml(a) === zin);
        tikTekst(a, 'Verder ▶');
        tikTekst(a, 'Oké');
      }
      stapNaar(a, borden, 2);
      vergelijk(check, 'uit het boek', await vraagPlan(a), zinnen(TWINTIG, 2, [['Die zet ken ik uit mijn openingsboek.'], [PLAN_LAATSTE]]));
      tikTekst(a, 'Oké');
      check('Oké: zet 1 van Turbo, met zijn zin en de knop', strookHtml(a) === zetZin(TWINTIG, 2) && inBeeld(a, borden) === 2 && planKnop(a) &&
        JSON.stringify(rijKijk(a)) === JSON.stringify(['◀', '▶', 'Uitslag']));
      stapNaar(a, borden, 6);
      vergelijk(check, 'zomaar', await vraagPlan(a), zinnen(TWINTIG, 6, [['Die zet deed ik zomaar. Ik lette even niet op! 😴'], [PLAN_LAATSTE]]));
      tikTekst(a, 'Oké');
      check('nooit gerekend (' + teller.n + ')', teller.n === 0);
    } finally { teller.terug(); }
  });

  await regel('[7.13.9] een stap die een halve zet vooruitkijkt en een die twee kijkt: zin voor zin, met een pijl bij de zet die hij verwacht', async function (check) {
    const hoe = alleHoe(MET_SLAGEN, 'zoek');
    let a = await kijkOpStap(1, MET_SLAGEN, hoe);
    stapNaar(a, bordenVan(MET_SLAGEN), 4);
    vergelijk(check, 'stap 1, 2...dxe4', await vraagPlan(a), zinnen(MET_SLAGEN, 4, [['Ik kijk hier alleen naar slaan: wat ik kan pakken, en wat jij dan terugpakt.'], [PLAN_LAATSTE]]));
    a = await kijkOpStap(11, MET_SLAGEN, hoe);
    stapNaar(a, bordenVan(MET_SLAGEN), 4);
    vergelijk(check, 'stap 11, 2...dxe4', await vraagPlan(a), zinnen(MET_SLAGEN, 4,
      [['Ik kijk één zet van jou vooruit. Ik verwacht dit: <b>Paard b1 → c3</b>', 'b1c3:a-sun'], [PLAN_LAATSTE]]));
    a = await kijkOpStap(14, MAT_METEEN, alleHoe(MAT_METEEN, 'zoek'));
    tikTekst(a, '◀');
    stapNaar(a, bordenVan(MAT_METEEN), 20);
    vergelijk(check, 'stap 14, 10...Db1+', await vraagPlan(a), zinnen(MAT_METEEN, 20,
      [['Ik kijk één zet van jou vooruit. Ik verwacht dit: <b>Loper f4 → c1</b>', 'f4c1:a-sun'], [PLAN_LAATSTE]]));
  });

  /* per stap die zoekt: het potje, de zet van Turbo in beeld, en wat hij zin voor zin zegt, met de pijl en de zetten van de lijn op het bord */
  const ZOEK_PLANNEN = [
    ['een punt winnen', 15, MET_SLAGEN, 4, [['Ik verwacht dit van jou: <b>Loper f1 → b5</b>', 'f1b5:a-sun'], ['En dan speel ik dit: <b>Paard b8 → c6</b>', 'b8c6:a-coral', ['f1b5']],
      ['Zo ver als ik kijk, win ik daarmee 1 punt.', '', ['f1b5', 'b8c6']], [PLAN_LAATSTE]]],
    ['twee punten winnen', 15, MET_SLAGEN, 18, [['Ik verwacht dit van jou: <b>Paard c3 → d5</b>', 'c3d5:a-sun'], ['En dan speel ik dit: <b>korte rokade (O-O)</b>', 'e8g8:a-coral', ['c3d5']],
      ['Zo ver als ik kijk, win ik daarmee 2 punten.', '', ['c3d5', 'e8g8']], [PLAN_LAATSTE]]],
    ['niets winnen', 21, MET_SLAGEN, 10, [['Ik verwacht dit van jou: <b>Dame d1 → d3, slaat dame</b>', 'd1d3:a-sun'],
      ['En dan speel ik dit: <b>Pion e7 → e5</b>', 'e7e5:a-coral', ['d1d3']], ['Zo ver als ik kijk, win ik er niets mee.', '', ['d1d3', 'e7e5']], [PLAN_LAATSTE]]],
    ['een lijn van een zet', 15, TWINTIG, 8, [['Ik verwacht dit van jou: <b>korte rokade (O-O)</b>', 'e1g1:a-sun'], ['Zo ver als ik kijk, win ik er niets mee.', '', ['e1g1']], [PLAN_LAATSTE]]],
    ['meteen mat', 16, MAT_METEEN, 20, [['Ik verwacht dit van jou: <b>Loper f4 → c1</b>', 'f4c1:a-sun'], ['En dan speel ik dit: <b>Dame b1 → c1, slaat loper</b>', 'b1c1:a-coral', ['f4c1']],
      ['Dan sta jij mat.', '', ['f4c1', 'b1c1']], [PLAN_LAATSTE]]],
    ['later mat', 19, MAT_LATER, 20, [['Ik verwacht dit van jou: <b>Koning d1 → e2</b>', 'd1e2:a-sun'], ['En dan speel ik dit: <b>Dame c6 → e6</b>', 'c6e6:a-coral', ['d1e2']],
      ['Daarna kan ik mat zetten.', '', ['d1e2', 'c6e6']], [PLAN_LAATSTE]]]
  ];
  for (const [soort, stap, zetten, k, lijst] of ZOEK_PLANNEN) {
    await regel('[7.13.10] een stap die zoekt, ' + soort + ' (stap ' + stap + '): wat hij van het kind verwacht, wat hij dan speelt met die zet op het bord, ' +
      'wat dat oplevert, en de laatste zin', async function (check) {
      const a = await kijkOpStap(stap, zetten, alleHoe(zetten, 'zoek'));
      /* de strook verandert pas bij de eerste stap */
      tikTekst(a, '◀');
      stapNaar(a, bordenVan(zetten), k);
      vergelijk(check, soort, await vraagPlan(a), zinnen(zetten, k, lijst));
    });
  }

  /* 1.e4 e5 2.Lc4 Pc6 3.Dh5 Pf6? en 4.Dxf7 zet Turbo mat; 1.e4 d6 2.Lc4 Lf5 3.exf5 e6 4.fxe6 Pc6 5.exf7+ Kd7? en 6.Dg4+ Ke7 7.De6 ook */
  const TURBO_MAT_METEEN = ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6'];
  const TURBO_MAT_LATER = ['e2e4', 'd7d6', 'f1c4', 'c8f5', 'e4f5', 'e7e6', 'f5e6', 'b8c6', 'e6f7', 'e8d7'];
  await regel('[7.13.17] een stap die zoekt en een lijn ziet waarin hij zelf mat staat: "Dan sta ik mat. Knap gedaan!" na de zet die hij van het kind verwacht, ' +
    'en "Daarna kun jij mij mat zetten. Knap gedaan!" na zijn eigen volgende zet als de mat later komt, zonder zin over winnen', async function (check) {
    for (const [soort, stap, zetten, lijst] of [
      ['meteen', 15, TURBO_MAT_METEEN, [['Ik verwacht dit van jou: <b>Dame h5 → f7, slaat pion</b>', 'h5f7:a-sun'], ['Dan sta ik mat. Knap gedaan!', '', ['h5f7']], [PLAN_LAATSTE]]],
      ['later', 19, TURBO_MAT_LATER, [['Ik verwacht dit van jou: <b>Dame d1 → g4</b>', 'd1g4:a-sun'], ['En dan speel ik dit: <b>Koning d7 → e7</b>', 'd7e7:a-coral', ['d1g4']],
        ['Daarna kun jij mij mat zetten. Knap gedaan!', '', ['d1g4', 'd7e7']], [PLAN_LAATSTE]]]]) {
      const a = await kijkOpStap(stap, zetten, alleHoe(zetten, 'zoek'));
      tikTekst(a, '◀');
      stapNaar(a, bordenVan(zetten), zetten.length);
      vergelijk(check, soort + ' (stap ' + stap + ')', await vraagPlan(a), zinnen(zetten, zetten.length, lijst));
    }
  });

  /* Turbo zet per halve zet wat de test zegt, en koos hem zoals de test zegt */
  const turboKiest = function (perZet, hoe) {
    const echt = turboZet;
    turboZet = function (S, stap, rng, budget, keuze) {
      if (keuze) keuze.hoe = hoe;
      return legalMoves(S).find(function (x) { return moveKey(x) === perZet[S.hist.length]; }) || null;
    };
    return function () { turboZet = echt; };
  };
  /* 1.a3 e6 2.a4 Dh4 ... 10.Kg3 De3: Turbo zet wit pat */
  const PAT_DOOR_TURBO = ['a2a3', 'e7e6', 'a3a4', 'd8h4', 'a1a3', 'h4a4', 'h2h4', 'h7h5', 'a3h3', 'a4c2', 'f2f3', 'c2d2', 'e1f2', 'd2b2', 'd1d6', 'b2b1',
    'd6h2', 'b1c1', 'f2g3', 'c1e3'];
  const SCHUIF_TURBO = { 21: 'f6g8', 23: 'g8f6', 25: 'f6g8', 27: 'g8f6' };
  /* het potje op deze stap tot de zetten van het kind, dan zijn zetten en die van Turbo tot het einde; het kind kijkt terug bij de laatste zet */
  const eindeDoorTurbo = async function (stap, zetten, kind, perZet, hoe) {
    Math.random = function () { return 0.5; };
    const terug = perZet ? turboKiest(perZet, hoe) : function () {};
    try {
      const a = await opentPotje(opslagOpStap(stap, zetten));
      for (const k of kind) { zet(a, k); await wacht(); }
      await totHetEinde(a);
      await wacht();
      tikTekst(a, 'Bekijk het bord');
      await wacht();
      tikTekst(a, '◀');
      tikTekst(a, '▶');
      return a;
    } finally { terug(); }
  };
  await regel('[7.13.18] een zet die hij met vooruitkijken koos en die zelf het potje beëindigt: één zin, zonder zin over hoe ver hij kijkt en zonder laatste zin; ' +
    'een zet uit het boek of zomaar houdt zijn zin en de laatste zin', async function (check) {
    const mat = MAT_DOOR_TURBO.concat(['g2g4', 'd8h4']), herhaald = TWINTIG.concat(['f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6']);
    const gevallen = [
      ['mat, stap 21', 21, MAT_DOOR_TURBO, ['g2g4'], null, null, mat, 'mat', 'Met deze zet sta jij mat.'],
      ['mat, stap 11', 11, MAT_DOOR_TURBO, ['g2g4'], null, null, mat, 'mat', 'Met deze zet sta jij mat.'],
      ['mat, stap 1', 1, MAT_DOOR_TURBO, ['g2g4'], { 3: 'd8h4' }, 'zoek', mat, 'mat', 'Met deze zet sta jij mat.'],
      ['pat, stap 21', 21, PAT_DOOR_TURBO.slice(0, 18), ['f2g3'], { 19: 'c1e3' }, 'zoek', PAT_DOOR_TURBO, 'pat', 'Met deze zet sta jij pat. Dat is remise.'],
      ['de derde keer dezelfde stelling, stap 12', 12, TWINTIG, ['f3g1', 'g1f3', 'f3g1', 'g1f3'], SCHUIF_TURBO, 'zoek', herhaald, 'herhaling', 'Met deze zet is het remise.'],
      ['de derde keer dezelfde stelling, stap 15', 15, TWINTIG, ['f3g1', 'g1f3', 'f3g1', 'g1f3'], SCHUIF_TURBO, 'zoek', herhaald, 'herhaling', 'Met deze zet is het remise.']
    ];
    for (const [soort, stap, zetten, kind, perZet, hoe, alle, einde, zin] of gevallen) {
      const a = await eindeDoorTurbo(stap, zetten, kind, perZet, hoe);
      check(soort + ': testopzet: Turbo beëindigde het potje met zijn zet, door vooruit te kijken (' + a.get('JSON.stringify([gameEnd(session.S), hoeInPotje(session.S)])') + ')',
        a.get('gameEnd(session.S).reason') === einde && a.get('hoeInPotje(session.S).slice(-1)[0]') === 'zoek' && bordOpScherm(a) === bordVan(alle));
      vergelijk(check, soort, await vraagPlan(a), zinnen(alle, alle.length, [[zin]]));
      tikTekst(a, 'Oké');
      check(soort + ': Oké zet het terugkijken terug bij de zet', strookHtml(a) === zetZin(alle, alle.length) && planKnop(a));
    }
    for (const [hoe, eerste] of [['toeval', 'Die zet deed ik zomaar. Ik lette even niet op! 😴'], ['boek', 'Die zet ken ik uit mijn openingsboek.']]) {
      const a = await eindeDoorTurbo(11, MAT_DOOR_TURBO, ['g2g4'], { 3: 'd8h4' }, hoe);
      check(hoe + ': testopzet: mat, en zo gekozen', a.get('gameEnd(session.S).reason') === 'mat' && a.get('hoeInPotje(session.S).slice(-1)[0]') === hoe);
      vergelijk(check, hoe + ' en mat', await vraagPlan(a), zinnen(mat, 4, [[eerste], [PLAN_LAATSTE]]));
    }
  });

  await regel('[7.13.11] na het antwoord staat het terugkijken op dezelfde zet met dezelfde strook en rij; het potje en de opslag veranderen niet, ' +
    'en Uitslag en Zet terug geven daarna wat ze zonder geven', async function (check) {
    zetDatum(KLAAR_DATUM);
    const hoe = alleHoe(MET_SLAGEN, 'zoek'), a = await kijkOpStap(15, MET_SLAGEN, hoe), b = await kijkOpStap(15, MET_SLAGEN, hoe);
    const scherm = function (x) {
      return JSON.stringify({ kaart: zichtbaar(x, 'eindkaart') && tekstVan(x, 'eindkaart'), rij: rijKijk(x), bord: bordOpScherm(x), strook: strookHtml(x), knop: planKnop(x),
        balk: zichtbaar(x, 'verschil') && tekstVan(x, 'materiaal'), grafiek: zichtbaar(x, 'grafiek') && x.el('grafiek').innerHTML,
        velden: x.get('(function () { var s = []; for (var sq = 0; sq < 128; sq++) if (!(sq & 0x88)) s.push(cellEls[sq].className); return s.join(","); })()'),
        bd: x.get('JSON.stringify([BD.mode, BD.last, BD.check, BD.sel, BD.arrows, Array.from(BD.glow), Array.from(BD.spy), Array.from(BD.marks), Array.from(BD.dots), BD.result])') });
    };
    const spel = function (x) {
      return x.get('JSON.stringify({ zetten: session.S.hist.map(function (u) { return moveKey(u.m); }), kosten: session.kosten, hoe: hoeInPotje(session.S), over: session.over, ' +
        'geteld: session.geteld, kijk: kijk && kijk.zetten.map(moveKey) })');
    };
    const opslag = function (x) { return JSON.stringify([opgeslagen(x, POTJE), opgeslagen(x, KLAAR)]); };
    const borden = bordenVan(MET_SLAGEN);
    stapNaar(a, borden, 4);
    stapNaar(b, borden, 4);
    const voor = scherm(a), spelVoor = spel(a), opslagVoor = opslag(a);
    check('testopzet: allebei bij 2...dxe4, met de knop', voor === scherm(b) && planKnop(a));
    const plan = await vraagPlan(a);
    check('testopzet: het plan had vier zinnen en het bord liet de lijn zien', plan.length === 4 && plan[1].bord !== plan[0].bord);
    check('in de laatste zin staat het bord weer bij de zet', plan[3].bord === bordVan(MET_SLAGEN.slice(0, 4)));
    tikTekst(a, 'Oké');
    check('na Oké: hetzelfde scherm als voor de vraag (' + scherm(a) + ')', scherm(a) === voor);
    check('het potje van de sessie, het potje dat bekeken wordt en de opslag zijn niet veranderd', spel(a) === spelVoor && opslag(a) === opslagVoor);
    tikTekst(a, '◀');
    tikTekst(b, '◀');
    check('◀ daarna: dezelfde stap als zonder vraag', scherm(a) === scherm(b));
    tikTekst(a, 'Uitslag');
    tikTekst(b, 'Uitslag');
    await wacht();
    check('Uitslag: hetzelfde als zonder vraag, en de opslag is nog dezelfde', scherm(a) === scherm(b) && spel(a) === spel(b) && opslag(a) === opslagVoor);
    tikTekst(a, 'Zet terug');
    tikTekst(b, 'Zet terug');
    await wacht();
    check('Zet terug: hetzelfde potje als zonder vraag', spel(a) === spel(b) && scherm(a) === scherm(b) && JSON.stringify(turboPotje(a, 'stap15')) === JSON.stringify(turboPotje(b, 'stap15')) &&
      a.get('session.S.hist.length') === 22 && !a.get('session.over'));
  });

  await regel('[7.13.12] een bewaard afgelopen potje: hetzelfde antwoord als bij het terugkijken na het potje, en Klaar daarna doet wat het meekreeg', async function (check) {
    zetDatum(KLAAR_DATUM);
    const hoe = alleHoe(MET_SLAGEN, 'zoek'), b = await kijkOpStap(15, MET_SLAGEN, hoe), borden = bordenVan(MET_SLAGEN);
    stapNaar(b, borden, 4);
    const na = await vraagPlan(b);
    Math.random = function () { return 0.5; };
    const a = await opentPotje(opslagOpStap(15, MET_SLAGEN, { hoe: hoe }));
    await geefOp(a);
    a.tik('backBtn');
    await wacht();
    check('testopzet: thuis, zonder sessie, en het potje staat in de lijst op stap 15', opThuis(a) && a.get('session === null') && klaarGelezen(a).length === 1 &&
      klaarGelezen(a)[0].stap === 15);
    a.ev('showScreen("play"); var p = leesKlaar()[0]; terugkijken(Object.assign({}, p, { kosten: leesKosten(p.kosten, p.moves) }),' +
      ' { label: "Klaar", id: "klaar", fn: function () { goHome(); } })');
    await wacht();
    stapNaar(a, borden, 4);
    const bewaard = await vraagPlan(a);
    check('dezelfde zinnen, pijlen en borden (' + bewaard.map(function (x) { return x.zin; }).join(' | ') + ')', bewaard.length === 4 && JSON.stringify(bewaard) === JSON.stringify(na));
    tikTekst(a, 'Oké');
    check('Oké: terug bij de zet', strookHtml(a) === zetZin(MET_SLAGEN, 4) && planKnop(a) && a.get('session === null'));
    tikTekst(a, 'Klaar');
    await wacht();
    check('Klaar: thuis, zonder knop', opThuis(a) && !zichtbaar(a, 'kijkKnop'));
  });

  await regel('[7.13.19] in een bewaard afgelopen potje, geopend met een tik op zijn rij: de knop linksboven brengt het kind uit de zinnen van Je plan terug bij de zet, ' +
    'en pas daarna naar de lijst', async function (check) {
    zetDatum(KLAAR_DATUM);
    Math.random = function () { return 0.5; };
    const hoe = alleHoe(MET_SLAGEN, 'zoek'), borden = bordenVan(MET_SLAGEN);
    const a = await opentPotje(opslagOpStap(15, MET_SLAGEN, { hoe: hoe }));
    await geefOp(a);
    a.tik('backBtn');
    await wacht();
    a.tik('tabIk');
    tikRij(a, 0);
    await wacht();
    check('testopzet: het terugkijken zonder sessie, en linksboven ‹ Terug', a.get('session === null') && zichtbaar(a, 'grafiek') && tekstVan(a, 'backBtn') === '‹ Terug');
    stapNaar(a, borden, 4);
    const beeld = function () { return JSON.stringify([bordOpScherm(a), strookHtml(a), planKnop(a), rijKijk(a), a.get('kijk && kijk.k')]); };
    const voor = beeld();
    check('testopzet: bij een zet van Turbo, met Je plan (' + voor + ')', planKnop(a) && strookHtml(a) === zetZin(MET_SLAGEN, 4));
    tikTekst(a, '💭 Je plan?');
    await wacht();
    tikTekst(a, 'Verder ▶');
    check('testopzet: midden in de zinnen, zonder de knop, met een zet van de lijn op het bord (' + strookHtml(a) + ')', !planKnop(a) && beeld() !== voor &&
      bordOpScherm(a) !== borden[4]);
    a.tik('backBtn');
    await wacht();
    check('de knop linksboven in de zinnen doet wat Oké doet, niet de lijst (' + beeld() + ')', beeld() === voor && opSpeelscherm(a) && a.get('session === null'));
    a.tik('backBtn');
    await wacht();
    check('daarna brengt hij terug naar de lijst', opDeLijst(a));
  });
  await regel('[7.13.20] in een bewaard afgelopen potje brengt de knop linksboven het kind bij elke zin van Je plan terug bij de zet, ook bij de laatste zin', async function (check) {
    zetDatum(KLAAR_DATUM);
    Math.random = function () { return 0.5; };
    const hoe = alleHoe(MET_SLAGEN, 'zoek'), borden = bordenVan(MET_SLAGEN);
    const a = await opentPotje(opslagOpStap(15, MET_SLAGEN, { hoe: hoe }));
    await geefOp(a);
    a.tik('backBtn');
    await wacht();
    a.tik('tabIk');
    tikRij(a, 0);
    await wacht();
    stapNaar(a, borden, 4);
    const beeld = function () { return JSON.stringify([bordOpScherm(a), strookHtml(a), planKnop(a), rijKijk(a), a.get('kijk && kijk.k')]); };
    const voor = beeld();
    tikTekst(a, '💭 Je plan?');
    await wacht();
    let zinnen = 1;
    while (kanTikken(a, 'Verder ▶') && zinnen < 8) { tikTekst(a, 'Verder ▶'); zinnen++; }
    tikTekst(a, 'Oké');
    await wacht();
    check('testopzet: Je plan heeft meer dan twee zinnen, en Oké brengt terug bij de zet (' + zinnen + ')', zinnen > 2 && beeld() === voor);
    const fout = [];
    for (let n = 1; n <= zinnen; n++) {
      tikTekst(a, '💭 Je plan?');
      await wacht();
      for (let i = 1; i < n; i++) tikTekst(a, 'Verder ▶');
      a.tik('backBtn');
      await wacht();
      if (beeld() !== voor || !opSpeelscherm(a)) { fout.push(n); break; }
    }
    check('bij elke zin brengt de knop linksboven terug bij de zet, niet naar de lijst (' + fout.join(', ') + ')', !fout.length);
  });
  await regel('[7.13.13] niets wordt berekend voordat het kind het vraagt, en wat Turbo vooruitkijkt, rekent hij achter de spinner', async function (check) {
    const teller = telPlannen();
    try {
      const hoe = alleHoe(MET_SLAGEN, 'zoek');
      hoe[0] = 'boek';
      hoe[2] = 'toeval';
      const a = await kijkOpStap(21, MET_SLAGEN, hoe), borden = bordenVan(MET_SLAGEN);
      for (let k = MET_SLAGEN.length - 1; k >= 1; k -= 1) stapNaar(a, borden, k);
      stapNaar(a, borden, MET_SLAGEN.length);
      check('openen en langs elke zet stappen: niets berekend (' + teller.n + ')', teller.n === 0);
      stapNaar(a, borden, 2);
      await vraagPlan(a);
      tikTekst(a, 'Oké');
      stapNaar(a, borden, 6);
      await vraagPlan(a);
      tikTekst(a, 'Oké');
      check('uit het boek en zomaar: niets berekend (' + teller.n + ')', teller.n === 0);
      stapNaar(a, borden, 10);
      tikTekst(a, '💭 Je plan?');
      check('vooruitgekeken: de spinner staat er, en de strook is nog die van de zet', zichtbaar(a, 'spin') && strookHtml(a) === zetZin(MET_SLAGEN, 10));
      check('en er is nog niets berekend: dat gebeurt pas als de spinner in beeld is (' + teller.n + ')', teller.n === 0);
      await wacht();
      check('daarna één keer berekend, de spinner is weg en Turbo zegt wat hij verwacht (' + teller.n + ', ' + strookHtml(a) + ')', teller.n === 1 && !zichtbaar(a, 'spin') &&
        /^Ik verwacht dit van jou: /.test(strookHtml(a)));
    } finally { teller.terug(); }
  });

  await regel('[2.6] de acht bordkleuren houden id, naam en het level dat ze opent; een gekozen kleur blijft gekozen', async function (check) {
    const a = nieuwKind();
    const thema = a.get('THEMES.map(function (t) { return [t.id, t.naam, t.lvl]; })');
    check('dezelfde acht, Hout vooraan', JSON.stringify(thema) === JSON.stringify([['hout', 'Hout', 0], ['munt', 'Munt', 0], ['oceaan', 'Oceaan', 1],
      ['bos', 'Bos', 2], ['snoep', 'Snoep', 3], ['lava', 'Lava', 4], ['goud', 'Goud', 5], ['ruimte', 'Ruimte', 6]]));
    a.ev('setPref("theme", "bos")');
    check('na herladen nog gekozen', herlaad(a).get('P.theme') === 'bos');
  });

  /* het bord zoals het er staat: de keuze, de twee kleuren op de pagina en wat bij Ik als gekozen te zien is */
  const bordNu = function (a) {
    a.ev('renderThemes()');
    const st = a.doc.documentElement.style;
    return [a.get('P.theme'), st['--board-light'], st['--board-dark'],
      a.el('themeRow').querySelectorAll('.theme-sw').filter(function (b) { return b.classList.contains('sel'); }).map(function (b) { return b.dataset.th; }).join()].join(' ');
  };
  const HOUT = 'hout #F7E6C4 #C9935F hout', MUNT = 'munt #FFF3D0 #58B7A6 munt', BOS = 'bos #F3EFD3 #7BA05B bos';
  const themaVan = function (a) { const d = opgeslagen(a, 'schaakheld1') || {}; return JSON.stringify((d.lww && d.lww.theme) || null); };
  const metProfiel = function (d) { const o = maakOpslag(); o.setItem('schaakheld1', JSON.stringify(d)); return o; };
  const metThema = function (theme) {
    const lww = { name: { v: 'Mees', t: 1 } };
    if (theme) lww.theme = theme;
    return metProfiel({ v: 2, epoch: 0, cnt: { xp: { d1: 500 }, 'c.perfectScans': { d1: 5 } }, set: { badges: {} }, lww: lww, max: { best: 0, goal: {} },
      log: {}, friends: {}, loc: { streak: 0, lastLevel: 2, day: null, weekSeen: null, shownBadges: [], lastKind: null, lastSeen: null, geteld: {} } });
  };

  await regel('[2.6] compat: een gekozen bord blijft, ook Munt; alleen wie nooit koos, krijgt Hout, en dat telt niet als keuze', async function (check) {
    for (const g of [['Munt gekozen', { v: 'munt', t: 1794411840002 }, MUNT], ['Munt met tijd 0, uit een omgezet plat profiel', { v: 'munt', t: 0 }, MUNT],
      ['Bos gekozen', { v: 'bos', t: 1794411840002 }, BOS], ['nooit gekozen', null, HOUT]]) {
      const a = maakApparaat('Mees', { opslag: metThema(g[1]) });
      check(g[0] + ' (' + bordNu(a) + ')', bordNu(a) === g[2]);
      a.ev('bump("xp", 1); setPref("sound", false)');
      check(g[0] + ': wat bewaard is over het bord, verandert niet (' + themaVan(a) + ')', themaVan(a) === JSON.stringify(g[1]));
      check(g[0] + ': ook na herladen', bordNu(herlaad(a)) === g[2]);
    }
    const nieuw = maakApparaat('', {});
    check('een nieuw kind: Hout (' + bordNu(nieuw) + ')', bordNu(nieuw) === HOUT);
  });

  await regel('[2.6] compat: een plat profiel van de eerste versies houdt zijn bord, en zijn Munt wint nooit van een echte keuze op een ander apparaat', async function (check) {
    const munt = maakApparaat('Mees', { opslag: metProfiel({ name: 'Mees', xp: 50, theme: 'munt' }) });
    check('Munt blijft Munt, zonder gezag (' + bordNu(munt) + ', ' + themaVan(munt) + ')', bordNu(munt) === MUNT && themaVan(munt) === '{"v":"munt","t":0}');
    const bos = maakApparaat('Mees', { opslag: metProfiel({ name: 'Mees', xp: 50, theme: 'bos' }) });
    check('Bos blijft Bos, als keuze', bordNu(bos) === BOS && JSON.parse(themaVan(bos)).t > 0);
    const zonder = maakApparaat('Mees', { opslag: metProfiel({ name: 'Mees', xp: 50 }) });
    check('zonder bord erin: Hout, zonder gezag (' + bordNu(zonder) + ', ' + themaVan(zonder) + ')', bordNu(zonder) === HOUT && JSON.parse(themaVan(zonder)).t === 0);
    for (const a of [munt, zonder]) {
      a.ev('applyRemoteDoc({ v: 2, epoch: 0, cnt: {}, set: { badges: {} }, lww: { theme: { v: "bos", t: 1000 } }, max: { best: 0, goal: {} }, log: {}, friends: {}, loc: {} }); refreshAfterSync()');
      check('de keuze van het andere apparaat wint (' + bordNu(a) + ')', bordNu(a) === BOS);
    }
  });

  await regel('[2.6] Hout en Munt zijn er vanaf het begin, de zes andere staan op slot met hun level, en een nieuw level noemt zijn eigen bord', async function (check) {
    const a = nieuwKind();
    a.ev('renderThemes()');
    const rij = a.el('themeRow').querySelectorAll('.theme-sw');
    check('acht borden, de eerste twee open', rij.length === 8 && rij.map(function (b) { return b.classList.contains('locked') ? 'slot' : 'open'; }).join() === 'open,open,slot,slot,slot,slot,slot,slot');
    a.ev('pickTheme("munt")');
    check('Munt is meteen te kiezen', bordNu(a) === MUNT);
    a.ev('pickTheme("hout")');
    check('en Hout ook, als keuze die bewaard blijft', bordNu(a) === HOUT && JSON.parse(themaVan(a)).t > 0);
    a.ev('bump("xp", 150); checkLevelUp()');
    await wacht();
    check('level Paard opent Oceaan (' + a.scherm() + ')', /Nieuw bord ontgrendeld: Oceaan ?!/.test(a.scherm()) && !/Hout|Munt/.test(a.scherm()));
  });

  await regel('[2.8] de voorspelvraag neemt de zet niet af: Turbo wacht op een tik', async function (check) {
    const echt = Math.random;
    Math.random = function () { return 0.1; };
    try {
      const a = maakApparaat('Mees', { opslag: opslagMetPotje(2, VOOR_VRAAG) });
      a.ev('setPref("guard", false); setPref("predict", true)');
      a.tik('verderKaart');
      await wacht();
      zet(a, 'f3e5');
      await wacht(20000);
      check('Turbo vraagt en wacht', a.get('session.S.hist.length') === 9);
      check('"Speel maar" staat in beeld', kanTikken(a, 'Speel maar'));
      tikTekst(a, 'Speel maar');
      await wacht();
      check('na "Speel maar" zet Turbo', a.get('session.S.hist.length') === 10);
    } finally { Math.random = echt; }
  });

  await regel('[2.8] de voorspelvraag: een tik op een stuk van Turbo is het antwoord, en dan zet Turbo', async function (check) {
    const echt = Math.random;
    Math.random = function () { return 0.1; };
    try {
      const a = maakApparaat('Mees', { opslag: opslagMetPotje(2, VOOR_VRAAG) });
      a.ev('setPref("guard", false); setPref("predict", true)');
      a.tik('verderKaart');
      await wacht();
      zet(a, 'f3e5');
      await wacht(20000);
      check('Turbo vraagt en wacht', a.get('session.S.hist.length') === 9);
      tikVeld(a, a.get('sqFromAlg("b8")'));
      await wacht();
      check('na een tik op zijn paard zet Turbo', a.get('session.S.hist.length') === 10);
    } finally { Math.random = echt; }
  });

  await regel('[2.8] de Speurbril-randjes blijven tot je volgende zet', async function (check) {
    const a = nieuwKind({ opslag: opslagMetPotje(1, ['e2e4', 'e7e5', 'g1f3', 'b8c6']) });
    a.tik('verderKaart');
    await wacht();
    tikTekst(a, 'Speurbril');
    await wacht(20000);
    check('na lang kijken nog aan', a.get('BD.spy.size') > 0);
    await zetEnWacht(a, 'f1c4');
    check('na je zet weg', a.get('BD.spy.size') === 0);
  });

  await regel('[2.8] de Speurbril-randjes gaan weg bij Zet terug en als de denkwolk opengaat', async function (check) {
    /* na Zet terug valt het paard op f3 de pion op e5 aan, dus de bril heeft dan weer iets te laten zien */
    const a = nieuwKind({ opslag: opslagMetPotje(1, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6']) });
    a.tik('verderKaart');
    await wacht();
    tikTekst(a, 'Speurbril');
    await wacht();
    check('testopzet: de randjes staan er', a.get('BD.spy.size') > 0);
    tikTekst(a, 'Zet terug');
    await wacht();
    check('na Zet terug weg', a.get('BD.spy.size') === 0);
    tikTekst(a, 'Speurbril');
    await wacht();
    check('testopzet: weer randjes', a.get('BD.spy.size') > 0);
    tikTekst(a, 'Denkwolk');
    await wacht();
    check('in de denkwolk weg', a.get('BD.spy.size') === 0);
  });

  /* een potje met de voorspelvraag open: wit zet 5.Pxe5, Turbo vraagt welk stuk hij zet */
  async function metVoorspelvraag(a, extra) {
    a.ev('setPref("predict", true); Math.random = function () { return 0.1; }');
    a.opslag.setItem(POTJE, opslagMetPotje(2, VOOR_VRAAG, extra).getItem(POTJE));
    a.ev('doeActie({ go: "game", level: 2 })');
    await wacht();
    await zetEnWacht(a, 'f3e5');
    return await zagOoit(function () { return a.get('BD.mode') === 'predict'; }, 3000);
  }

  /* bij elke truc van de Trucendoos horen de poging en de uitleg bij die truc, niet bij een andere */
  const TRUC_WOORD = { vork: /vork/i, penning: /penning/i, spies: /spies/i, aftrek: /aftrek/i, mat1: /Dit was mat: [^.]+\./, mat2: /Daarna kon Turbo de mat niet meer tegenhouden/ };
  for (const type of Object.keys(TRUC_WOORD)) {
    await regel('[2.4] Trucendoos, ' + type + ': de foute poging en de uitleg na twee missers horen bij deze truc', async function (check) {
      const a = nieuwKind();
      await startOefening(a, 'trucs');
      /* een vaste opdracht uit de gecontroleerde voorraad: een willekeurige vork was soms ook mat in een */
      const fout = a.get('(function () { var t = trucTask(TRUC_POOL.filter(function (r) { return r.split("|")[1] === ' + JSON.stringify(type) + '; })[0]); if (!t) return null;' +
        'session.task = t; session.S = t.S; session.phase = "puzzle"; session.tries = 0; t.hintUsed = false;' +
        'BD.mode = "puzzle"; BD.glow.clear(); renderBoard(); opdrachtVan("trucs." + t.type);' +
        'var uit = legalMoves(t.S).filter(function (m) { var info = patternsAfterMove(t.S, m);' +
        '  return !patternMatches(t.S, m, t.type, info) && !patternMatches(t.S, m, t.type, Object.assign({}, info, { safe: true })); })' +
        '  .map(function (m) { return moveKey(m); }); return uit.slice(0, 2); })()');
      check('testopzet: een opdracht van deze soort met twee foute zetten', !!fout && fout.length === 2 && a.get('session.task.type') === type);
      if (!fout || fout.length < 2) return;
      const naam = a.get('PATTERNS[' + JSON.stringify(type) + '].n.toLowerCase()');
      const rij = wRij(a.fen(), fout[0], type);
      zet(a, fout[0]);
      await wacht(3000);
      /* "mat" is een het-woord: nog geen mat in twee */
      check('de poging noemt deze truc', rij ? past(rij, tekstVan(a, 'hulpZin')) :
        tekstVan(a, 'hulpZin').indexOf(type === 'mat2' ? 'Nog geen mat in twee.' : 'Nog niet de ' + naam + ': Turbo speelt dan ') === 0);
      zet(a, fout[1]);
      await wacht(8000);
      const reden = a.doc.__tekst(a.el('taskBox').querySelectorAll('.e-body')[0] || a.el('taskBox')).trim();
      check('de uitleg na twee missers noemt deze truc: ' + reden.slice(0, 60), a.get('session.phase') === 'review' && TRUC_WOORD[type].test(reden));
    });
  }

  await regel('[2.8] een tik op een eigen stuk bij de voorspelvraag: de strook zegt waarom er niets gebeurt', async function (check) {
    const a = nieuwKind();
    check('testopzet: de vraag staat open', await metVoorspelvraag(a));
    tikVeld(a, a.get('sqFromAlg("e4")'));
    await wacht(200);
    check('de vraag staat nog open', a.get('BD.mode') === 'predict');
    check('de strook zegt het', tekstVan(a, 'bubble').trim() === 'Dat is jouw stuk. Welk stuk zet Turbo? Tik het aan.');
  });

  await regel('[2.3] de voorspelvraag past: "Welk stuk zet Turbo? Tik het aan."', async function (check) {
    const a = nieuwKind();
    check('testopzet: de vraag staat open', await metVoorspelvraag(a));
    check('de vraag in de strook', tekstVan(a, 'bubble').trim() === 'Welk stuk zet Turbo? Tik het aan.');
  });

  await regel('[2.3] terwijl de voorspelvraag open staat, staan de hulpjes uit; Remise aanbieden werkt en sluit de vraag', async function (check) {
    const a = nieuwKind();
    check('testopzet: de vraag staat open', await metVoorspelvraag(a));
    const uit = ['cloudBtn', 'tip', 'undo'].every(function (id) { return a.get('!!(actionBtns.' + id + ' && actionBtns.' + id + '.disabled)'); });
    check('Denkwolk, Speurbril en Zet terug staan uit', uit);
    check('Speel maar is er', kanTikken(a, 'Speel maar'));
    const h = a.get('session.S.hist.length');
    await biedRemise(a);
    await wacht(2000);
    check('de vraag is dicht', a.get('BD.mode') !== 'predict' && !zichtbaar(a, 'predictBar'));
    check('Turbo antwoordt in de strook', /Remise/.test(tekstVan(a, 'bubble')));
    check('het potje gaat door', a.get('session.over') !== true && a.get('session.S.hist.length') >= h);
  });

  await regel('[2.3] de voorspelvraag en een rokade: een tik op de toren telt ook', async function (check) {
    const a = nieuwKind();
    check('testopzet: de vraag staat open', await metVoorspelvraag(a));
    /* een rokade slaat niets en geeft geen schaak, dus Turbo vraagt er niet naar: de vraag krijgt die zet */
    a.ev('(function () { var m = legalMoves(session.S).find(function (x) { return x.flags === "K"; });' +
      'session.pending = m; BD.mode = "predict"; strookModus("predict"); })()');
    const voor = a.get('P.c.predictHits || 0');
    tikVeld(a, a.get('sqFromAlg("h8")'));
    await wacht(2000);
    check('de toren telt als goed voorspeld', a.get('P.c.predictHits || 0') === voor + 1);
  });

  await regel('[2.3] een goed voorspelde zet is Turbo\'s zin in de strook, geen melding', async function (check) {
    const a = nieuwKind();
    check('testopzet: de vraag staat open', await metVoorspelvraag(a));
    const van = a.get('session.pending.from');
    tikVeld(a, van);
    await wacht(200);
    check('Turbo zegt het in de strook', /Goed voorspeld/.test(tekstVan(a, 'bubble')));
    check('geen melding op het speelscherm', !zichtbaar(a, 'toast'));
  });

  await regel('[2.3] Hulp aan of uit in een potje: alleen de twee schakelaars met hun stand in woorden, en ze werken', async function (check) {
    const a = nieuwKind();
    a.ev('setPref("guard", true); setPref("predict", false)');
    await startPotje(a, 1);
    a.tik('meerBtn');
    await wacht();
    tikTekst(a, 'Hulp aan of uit');
    await wacht();
    const s = a.scherm();
    check('de stand in woorden', /Blunder-alarm: aan/.test(s) && /Voorspellen: uit/.test(s));
    check('geen Alles wissen en geen ander apparaat', !/Alles wissen/.test(s) && !/ander apparaat/.test(s));
    check('Klaar is er', kanTikken(a, 'Klaar'));
    tikTekst(a, 'Blunder-alarm');
    await wacht();
    check('blunderalarm uit, opgeslagen en in woorden', a.get('P.guard') === false && a.get('DOC.lww.guard.v') === false && /Blunder-alarm: uit/.test(a.scherm()));
    tikTekst(a, 'Voorspellen');
    await wacht();
    check('voorspellen aan, opgeslagen en in woorden', a.get('P.predict') === true && a.get('DOC.lww.predict.v') === true && /Voorspellen: aan/.test(a.scherm()));
    tikTekst(a, 'Klaar');
    await wacht();
    check('Klaar sluit, terug in het potje', !a.open() && opSpeelscherm(a));
  });

  for (const plek of ['potje', 'oefening']) {
    await regel('[2.3] ⋯ heeft een rij voor het geluid met de stand in woorden: ' + plek, async function (check) {
      const a = nieuwKind();
      if (plek === 'potje') await startPotje(a, 1); else await startOefening(a, 'scan');
      a.tik('meerBtn');
      await wacht();
      check('de rij', /Geluid: aan/.test(a.scherm()));
      tikTekst(a, 'Geluid');
      await wacht();
      check('uit, opgeslagen', a.get('P.sound') === false && a.get('DOC.lww.sound.v') === false);
      if (!a.open()) { a.tik('meerBtn'); await wacht(); }
      check('en in woorden', /Geluid: uit/.test(a.scherm()));
    });
  }

  await regel('[2.3] een promotie verandert het materiaalverschil', async function (check) {
    const a = nieuwKind();
    await startPotje(a, 1);
    a.ev('(function () { session.S = parseFEN("7k/1P6/8/8/8/8/8/K7 w - - 0 1"); BD.mode = "move"; updateTrays(); renderBoard(); })()');
    const voor = tekstVan(a, 'materiaal');
    zet(a, 'b7b8q');
    await wacht(3000);
    check('na de promotie staat jij meer voor', /Jij \+9/.test(tekstVan(a, 'materiaal')) && voor !== tekstVan(a, 'materiaal'));
  });

  await regel('[2.5] een potje korter dan tien zetten: de eindkaart zegt waarom het niet meetelt', async function (check) {
    const a = nieuwKind();
    await startPotje(a, 1);
    await zetEnWacht(a, 'e2e4');
    await wacht(2000);
    await geefOp(a);
    await wacht(2000);
    check('de reden', /Dit potje telt niet mee: het was korter dan tien zetten\./.test(tekstVan(a, 'eindkaart')));
    check('als rustige regel, niet in de opmaak van de XP', !/class="ek-xp"[^>]*>Dit potje/.test(a.el('eindkaart')._html || ''));
  });

  await regel('[2.5] na Revanche! staat er geen eindkaart meer over het bord', async function (check) {
    const a = nieuwKind();
    await startPotje(a, 1);
    await geefOp(a);
    await wacht(2000);
    check('testopzet: de eindkaart', zichtbaar(a, 'eindkaart'));
    tikTekst(a, 'Revanche');
    await wacht(2000);
    check('weg na Revanche', !zichtbaar(a, 'eindkaart') && opSpeelscherm(a) && a.get('session.over') !== true);
  });

  await regel('[2.5] een trofee en een gehaald weekdoel in een rondje: geen melding, wel een badge op de eindkaart van het rondje', async function (check) {
    const a = nieuwKind();
    a.ev('bump("stars", 99); setPref("weekGoal", { kind: "opdr", n: 1 })');
    await startOefening(a, 'scan');
    for (const sq of a.get('session.task.targets.slice()')) tikVeld(a, sq);
    tikTekst(a, 'Klaar');
    /* meteen kijken: een melding verdwijnt vanzelf na een paar seconden */
    check('geen melding op het speelscherm', !zichtbaar(a, 'toast'));
    await wacht();
    check('de trofee en het weekdoel zijn wel verdiend', a.get('!!P.badges.sterren') && a.get('goalDoneWeek(curWeek())'));
    for (let i = 0; i < 4; i++) { await volgende(a); await scanGoed(a); }
    await volgende(a);
    check('de eindkaart van het rondje toont de trofee en het weekdoel', /Sterrenregen/.test(zonderZacht(a.scherm())) && /Weekdoel gehaald/.test(a.scherm()));
  });

  await regel('[2.5] een level in een rondje: geen venster tijdens het spelen, een badge op de eindkaart, en thuis het venster', async function (check) {
    const a = nieuwKind();
    a.ev('bump("xp", 140); checkLevelUp()');
    await startOefening(a, 'scan');
    await scanGoed(a);
    check('geen venster over de opdracht', !a.ziet('Level omhoog') && kanTikken(a, 'Volgende'));
    for (let i = 0; i < 4; i++) { await volgende(a); await scanGoed(a); }
    tikTekst(a, 'Volgende');
    await wacht();
    check('de eindkaart van het rondje toont het level', /Level Paard/.test(a.scherm()));
    tikTekst(a, 'Naar huis');
    await wacht();
    check('thuis het venster met het nieuwe level', a.ziet('Level omhoog') && opThuis(a));
  });

  await regel('[2.5] een oefening: de kop zegt "1 van 5 · ⭐ 2 · ✔ bewaard" en geen reeks of vorm', async function (check) {
    const a = nieuwKind();
    await startOefening(a, 'scan');
    await scanGoed(a);
    const kop = ['roundChip', 'drillStars', 'bewaard'].map(function (id) { return zichtbaar(a, id) ? tekstVan(a, id).trim() : ''; });
    check('de drie delen in deze volgorde', /^1 van 5$/.test(kop[0]) && /^⭐ 3$/.test(kop[1]) && /bewaard/.test(kop[2]));
    const html = a.els['scr-play']._html || '';
    check('in de pagina ook in deze volgorde', html.indexOf('id="roundChip"') < html.indexOf('id="drillStars"') &&
      html.indexOf('id="drillStars"') < html.indexOf('id="bewaard"'));
    check('geen reeks en geen vorm', !/op een rij|Vorm/.test(tekstVan(a, 'drillStars')));
  });

  /* Opgeven openen verandert niets; alleen een bevestigde opgave beëindigt het potje */
  for (const uitweg of ['het kruisje', 'een tik naast de kaart', 'Escape', 'Nee, doorspelen']) {
    await regel('[2.3] Opgeven tijdens de voorspelvraag, dan ' + uitweg + ': de vraag staat er nog zoals hij was', async function (check) {
      const a = nieuwKind();
      check('testopzet: de vraag staat open', await metVoorspelvraag(a));
      const zetten = a.get('session.S.hist.length'), turbo = a.get('session.pending.from');
      a.tik('meerBtn');
      await wacht(200);
      tikTekst(a, 'Opgeven');
      await wacht(200);
      check('testopzet: Opgeven? staat open', a.ziet('Opgeven?'));
      if (uitweg === 'het kruisje') a.tik('mClose');
      else if (uitweg === 'een tik naast de kaart') fire(a.el('overlay'), 'click', { target: a.el('overlay') });
      else if (uitweg === 'Escape') fire(a.doc, 'keydown', { key: 'Escape' });
      else tikTekst(a, 'Nee, doorspelen');
      await wacht(20000);
      check('het venster is dicht en het potje loopt', !a.open() && a.get('session.over') !== true);
      check('Turbo wacht nog: er kwam geen zet bij', a.get('session.S.hist.length') === zetten);
      check('de vraag staat er nog', a.get('BD.mode') === 'predict' && tekstVan(a, 'bubble').trim() === 'Welk stuk zet Turbo? Tik het aan.' &&
        kanTikken(a, 'Speel maar'));
      check('de hulpjes staan nog uit', ['cloudBtn', 'tip', 'undo'].every(function (id) { return a.get('actionBtns.' + id + '.disabled') === true; }));
      tikVeld(a, turbo);
      await wacht();
      check('een tik op het stuk van Turbo is het antwoord, en dan zet hij', a.get('session.S.hist.length') === zetten + 1 && a.get('BD.mode') !== 'predict');
    });
  }

  await regel('[2.3] Opgeven tijdens de voorspelvraag, dan "Ja, ik geef op": het potje is uit en de vraag is weg', async function (check) {
    const a = nieuwKind();
    check('testopzet: de vraag staat open', await metVoorspelvraag(a));
    await geefOp(a);
    await wacht(2000);
    check('de eindkaart', zichtbaar(a, 'eindkaart') && a.get('session.over') === true);
    check('geen vraag meer in de strook', !zichtbaar(a, 'predictBar') && a.get('BD.mode') !== 'predict' && !/Welk stuk zet Turbo/.test(tekstVan(a, 'bubble')));
  });

  /* de hulpjes komen terug zodra de vraag dicht is, behalve een Speurbril die op is */
  await regel('[2.3] na het antwoord op de voorspelvraag staan Denkwolk, Speurbril en Zet terug weer aan', async function (check) {
    const a = nieuwKind();
    check('testopzet: de vraag staat open', await metVoorspelvraag(a));
    tikVeld(a, a.get('session.pending.from'));
    await wacht();
    check('testopzet: het kind is aan zet', a.get('BD.mode') === 'move');
    check('de hulpjes staan aan', ['cloudBtn', 'tip', 'undo'].every(function (id) { return a.get('actionBtns.' + id + '.disabled') === false; }));
  });

  await regel('[2.3] nadat Remise aanbieden de voorspelvraag sloot, staan de hulpjes weer aan', async function (check) {
    const a = nieuwKind();
    check('testopzet: de vraag staat open', await metVoorspelvraag(a));
    await biedRemise(a);
    await wacht(5000);
    check('testopzet: het kind is aan zet', a.get('BD.mode') === 'move' && a.get('session.over') !== true);
    check('de hulpjes staan aan', ['cloudBtn', 'tip', 'undo'].every(function (id) { return a.get('actionBtns.' + id + '.disabled') === false; }));
  });

  await regel('[2.3] zonder Speurbril over blijft de Speurbril uit, ook nadat de voorspelvraag dicht ging', async function (check) {
    const a = nieuwKind();
    check('testopzet: de vraag staat open', await metVoorspelvraag(a, { tips: 0 }));
    check('testopzet: de Speurbril is op', a.get('session.tips') === 0 && a.get('actionBtns.tip.disabled') === true);
    tikVeld(a, a.get('session.pending.from'));
    await wacht();
    check('testopzet: het kind is aan zet', a.get('BD.mode') === 'move');
    check('de Speurbril blijft uit', a.get('actionBtns.tip.disabled') === true && !kanTikken(a, 'Speurbril'));
    check('de andere twee staan aan', a.get('actionBtns.cloudBtn.disabled') === false && a.get('actionBtns.undo.disabled') === false);
  });

  /* een profiel kent zijn level vanaf het begin, dus ook een nieuw kind hoort zijn eerste level */
  async function eersteRondjeFoutloos(a, check) {
    await startOefening(a, 'scan');
    let venster = false;
    for (let i = 0; i < 5; i++) {
      await scanGoed(a);
      venster = venster || a.open();
      tikTekst(a, 'Volgende');
      await wacht();
    }
    check('geen venster tijdens het rondje', !venster);
    check('testopzet: genoeg XP voor Paard', a.get('levelIdx(P.xp)') === 1);
    check('de kaart van het rondje toont het level', /Rondje klaar/.test(a.scherm()) && /Level Paard/.test(a.scherm()));
    tikTekst(a, 'Naar huis');
    await wacht();
    check('thuis het venster met het level en het nieuwe bord', opThuis(a) && a.ziet('Level omhoog') && /Paard/.test(a.scherm()) && /Oceaan/.test(a.scherm()));
    a.tik('lvlOk');
    await startOefening(a, 'scan');
    a.tik('backBtn');
    await wacht();
    check('het venster komt geen tweede keer', opThuis(a) && !a.ziet('Level omhoog'));
  }

  await regel('[2.5] een nieuw kind en zijn eerste level: een badge op de kaart van het rondje en thuis eenmaal het venster', async function (check) {
    await eersteRondjeFoutloos(nieuwKind(), check);
  });

  await regel('[2.5] een profiel van nu dat nog nooit een level bewaarde en nog geen naam heeft: het eerste level komt ook', async function (check) {
    /* zonder naam vraagt de app eerst de naam, en komt hij bij het openen niet langs het thuisvenster */
    const o = maakOpslag();
    o.setItem('schaakheld1', JSON.stringify({ v: 2, epoch: 0, cnt: {}, set: { badges: {} }, lww: {},
      max: { best: 0, goal: {} }, loc: { streak: 0, lastLevel: null, day: null, weekSeen: null } }));
    await eersteRondjeFoutloos(nieuwKind({ opslag: o }), check);
  });

  /* wat dit apparaat liet zien, staat per apparaat bewaard; een trofee die nog niet te zien was, komt thuis */
  async function potjeMetDromer(a) {
    await startPotje(a, 1);
    await zetEnWacht(a, 'e2e4');
    tikTekst(a, 'Denkwolk');
    await wacht(300);
    zet(a, 'g1f3');
    await wacht(3000);
    tikTekst(a, 'Terug naar echt');
    await wacht(300);
    return a.get('!!P.badges.wolk') && a.get('!session.cloud');
  }

  await regel('[2.5] een trofee in een potje en dan Pauze: thuis komt de trofee, daarna nergens nog een keer', async function (check) {
    const a = nieuwKind();
    check('testopzet: de trofee Dromer', await potjeMetDromer(a));
    check('op het speelscherm geen venster en geen melding', !a.open() && !zichtbaar(a, 'toast'));
    a.tik('backBtn');
    await wacht();
    check('thuis de trofee', opThuis(a) && a.ziet('Trofee verdiend!') && /Dromer/.test(a.scherm()) &&
      /Je verdiende hem tijdens het spelen\./.test(a.scherm()));
    tikTekst(a, 'Super');
    check('daarna de melding van Pauze', /Bewaard/.test(toastTekst(a)));
    await wacht();
    a.tik('verderKaart');
    await wacht();
    await geefOp(a);
    await wacht(2000);
    check('testopzet: de eindkaart', zichtbaar(a, 'eindkaart'));
    check('de eindkaart toont hem niet nog een keer', !/Dromer/.test(tekstVan(a, 'eindkaart')));
    tikTekst(a, 'Naar huis');
    await wacht();
    check('thuis ook niet', opThuis(a) && !a.ziet('Dromer'));
  });

  await regel('[2.5] een trofee in een potje en dan herladen: thuis komt de trofee, eenmaal', async function (check) {
    let a = nieuwKind();
    check('testopzet: de trofee Dromer', await potjeMetDromer(a));
    a = herlaad(a);
    await wacht();
    check('thuis de trofee', opThuis(a) && a.ziet('Trofee verdiend') && /Dromer/.test(a.scherm()));
    tikTekst(a, 'Super');
    a = herlaad(a);
    await wacht();
    check('na nog een keer herladen niet opnieuw', !a.ziet('Dromer'));
  });

  await regel('[2.5] een trofee in een potje dat uitgespeeld wordt: de eindkaart toont hem en thuis komt hij niet nog eens', async function (check) {
    const a = nieuwKind();
    check('testopzet: de trofee Dromer', await potjeMetDromer(a));
    await geefOp(a);
    await wacht(2000);
    check('de eindkaart toont de trofee', /Dromer/.test(tekstVan(a, 'eindkaart')));
    tikTekst(a, 'Naar huis');
    await wacht();
    check('thuis niet nog een keer', opThuis(a) && !a.ziet('Dromer'));
  });

  await regel('[2.5] een trofee in een rondje en dan Pauze: thuis komt de trofee, de kaart van het rondje later niet', async function (check) {
    const a = nieuwKind();
    a.ev('bump("stars", 99)');
    await startOefening(a, 'scan');
    await scanGoed(a);
    check('testopzet: Sterrenregen', a.get('!!P.badges.sterren'));
    a.tik('backBtn');
    await wacht();
    check('thuis de trofee', opThuis(a) && a.ziet('Trofee verdiend') && /Sterrenregen/.test(zonderZacht(a.scherm())));
    tikTekst(a, 'Super');
    a.tik('verderKaart');
    await wacht();
    for (let i = 0; i < 4; i++) { await scanGoed(a); await volgende(a); }
    check('testopzet: de kaart van het rondje', /Rondje klaar/.test(a.scherm()));
    check('die toont hem niet nog eens', !/Sterrenregen/.test(zonderZacht(a.scherm())));
  });

  await regel('[2.5] een profiel van nu met trofeeën: na de update telt elke trofee als getoond en komt alleen een nieuwe', async function (check) {
    const o = maakOpslag();
    o.setItem('schaakheld1', JSON.stringify({ v: 2, epoch: 0, cnt: { xp: { d1: 200 }, wins: { d1: 1 }, 'c.gamesPlayed': { d1: 3 } },
      set: { badges: { potje: true, winst: true } }, lww: { name: { v: 'Mees', t: 1 } }, max: { best: 2, goal: {} },
      loc: { streak: 0, lastLevel: 1, day: null, weekSeen: null } }));
    /* als herstart: zo sluit de testopzet geen venster dat de app bij het openen toont */
    const a = maakApparaat('Mees', { opslag: o, herstart: true });
    a.ev('setPref("predict", false); setPref("guard", false)');
    await wacht();
    check('bij het openen geen venster met oude trofeeën', !a.open());
    check('ze staan bewaard als getoond', JSON.stringify(opgeslagen(a, 'schaakheld1').loc.shownBadges.slice().sort()) === '["potje","winst"]');
    check('testopzet: de trofee Dromer', await potjeMetDromer(a));
    a.tik('backBtn');
    await wacht();
    check('thuis alleen de nieuwe', a.ziet('Trofee verdiend') && /Dromer/.test(a.scherm()) && !/Winnaar|Eerste potje/.test(a.scherm()));
  });

  await regel('[2.5] een sync tijdens een rondje: wat hier wacht, blijft wachten; wat het andere apparaat verdiende, komt hier niet', async function (check) {
    const a = nieuwKind();
    a.ev('bump("xp", 140); bump("stars", 99)');
    await startOefening(a, 'scan');
    await scanGoed(a);
    check('testopzet: hier Sterrenregen en level Paard', a.get('!!P.badges.sterren') && a.get('levelIdx(P.xp)') === 1);
    a.ev('applyRemoteDoc((function () { var d = JSON.parse(JSON.stringify(DOC)); d.cnt.xp.anderApparaat = 10;' +
      'd.set.badges.orakel = true; return d; })()); refreshAfterSync()');
    check('testopzet: de trofee van het andere apparaat is er', a.get('!!P.badges.orakel'));
    for (let i = 0; i < 4; i++) { tikTekst(a, 'Volgende'); await wacht(); await scanGoed(a); }
    tikTekst(a, 'Volgende');
    await wacht();
    const kaart = a.scherm();
    check('de kaart van het rondje toont wat hier verdiend is', /Sterrenregen/.test(zonderZacht(kaart)) && /Level Paard/.test(kaart));
    check('en niet de trofee van het andere apparaat', !/Orakel/.test(kaart));
    tikTekst(a, 'Naar huis');
    await wacht();
    check('thuis het level', a.ziet('Level omhoog'));
    a.tik('lvlOk');
    await wacht();
    check('thuis geen trofee van het andere apparaat', !a.ziet('Orakel'));
  });

  /* de randjes van een truc gaan vanzelf weg, die van de Speurbril pas als het bord verandert */
  await regel('[2.8] de Speurbril vlak na een truc van Turbo: de randjes blijven tot het bord verandert', async function (check) {
    const a = nieuwKind();
    await startPotje(a, 1);
    const vork = async function () {
      /* Turbo aan zet; het paard naar c2 valt koning en toren tegelijk aan */
      a.ev('(function () { session.S = parseFEN("4k3/8/8/8/3n4/8/8/R3K3 b - - 0 1"); BD.mode = "off"; BD.spy.clear(); renderBoard();' +
        'doTurboMove(legalMoves(session.S).find(function (m) { return moveKey(m) === "d4c2"; })); })()');
      await wacht(1500);
      return a.get('BD.mode') === 'move' && a.get('BD.spy.size') > 0;
    };
    check('testopzet: Turbo speelt de vork en zet zijn randjes', await vork());
    await wacht(4000);
    check('zonder Speurbril gaan de randjes van de truc vanzelf weg', a.get('BD.spy.size') === 0);
    check('testopzet: nog een vork', await vork());
    tikTekst(a, 'Speurbril');
    await wacht(300);
    const randjes = a.get('BD.spy.size');
    check('testopzet: de Speurbril zet randjes', randjes > 0 && a.get('session.tips') === 2);
    await wacht(6000);
    check('zes seconden later staan ze er nog', a.get('BD.spy.size') === randjes);
  });

  /* de keuzes staan waar Volgende stond (na veilig of valstrik); een tik in de eerste 350 ms telt niet */
  await regel('[2.4] De Beste Zet: een tik op een keuze in de eerste 350 ms van een nieuwe opdracht telt niet, daarna wel', async function (check) {
    const a = nieuwKind();
    await startOefening(a, 'best3');
    /* de valstrik-vraag heeft een zoekbudget en geeft soms niets: een vaste reeks toevalsgetallen */
    const echt = Math.random;
    Math.random = vasteKans5(24);
    try {
      a.ev('(function () { session.round = 2; $("roundChip").textContent = "2 van 5"; setTask(null); setOptions(null); BD.arrows = []; buildSafe(); })()');
    } finally { Math.random = echt; }
    await wacht(500);
    check('testopzet: opdracht 2 is veilig of valstrik', kanTikken(a, 'Veilig'));
    tikTekst(a, 'Veilig');
    await wacht(8000);
    check('testopzet: Volgende staat er', kanTikken(a, 'Volgende'));
    tikTekst(a, 'Volgende');
    await wacht(150);
    const keuzes = a.el('optionsBox').querySelectorAll('.opt');
    check('testopzet: opdracht 3 heeft drie keuzes', a.get('session.round') === 3 && keuzes.length === 3);
    if (keuzes.length !== 3) return;
    tikEl(a, keuzes[1], 'keuze B');
    await wacht(10);
    check('een tik vlak na het verschijnen telt niet', a.get('session.picked') === null && a.get('actionBtns.confirm.disabled') === true);
    await wacht(400);
    tikEl(a, keuzes[1], 'keuze B');
    await wacht(10);
    check('daarna telt een tik wel', a.get('session.picked') === 1 && a.get('actionBtns.confirm.disabled') === false);
  });

  /* met een voorkeur voor de truc van de opdracht; een zet die twee trucs tegelijk is, toont die van de opdracht */
  const TWEE_TRUCS = [
    /* het paard naar e6: aftrekschaak van de loper op h8 en een vork op de torens; de opdracht is een vork */
    ['vork', '3r1r1k/8/8/8/3N4/8/8/B5K1 w - - 0 1', /vork/i],
    /* het paard naar e6: een vork en de loper valt de dame op g7 aan; de opdracht is een aftrekaanval */
    ['aftrek', '3r1r2/6q1/k7/8/3N4/8/8/B6K w - - 0 1', /aftrekaanval/i]
  ];
  for (const [type, fen, woord] of TWEE_TRUCS) {
    await regel('[2.4] Trucendoos, ' + type + ' die ook een andere truc is: de poging en de uitleg noemen de truc van de opdracht', async function (check) {
      const a = nieuwKind();
      await startOefening(a, 'trucs');
      zetOpdracht(a, fen, type, ['d4e6']);
      a.ev('opdrachtVan("trucs." + session.task.type)');
      const fout = a.get('legalMoves(session.S).filter(function (m) { var i = patternsAfterMove(session.S, m);' +
        'return !patternMatches(session.S, m, session.task.type, i) && !patternMatches(session.S, m, session.task.type, Object.assign({}, i, { safe: true })); })' +
        '.map(function (m) { return moveKey(m); }).slice(0, 2)');
      check('testopzet: d4e6 is twee trucs', a.get('patternCallouts(session.S, session.task.answers[0].m).length') === 2);
      check('testopzet: twee foute zetten', fout.length === 2);
      const rij = wRij(fen, fout[0], type);
      zet(a, fout[0]);
      await wacht(3000);
      check('de poging noemt deze truc', rij ? past(rij, tekstVan(a, 'hulpZin')) :
        tekstVan(a, 'hulpZin').indexOf('Nog niet de ' + a.get('PATTERNS.' + type + '.n.toLowerCase()') + ': Turbo speelt dan ') === 0);
      zet(a, fout[1]);
      await wacht(8000);
      const reden = a.doc.__tekst(a.el('taskBox').querySelectorAll('.e-body')[0] || a.el('taskBox')).trim();
      check('de uitleg noemt deze truc: ' + reden.slice(0, 50), a.get('session.phase') === 'review' && woord.test(reden));
    });
  }

  /* de Trucendoos zegt bij mat in twee "Nog geen mat in twee", niet "de mat" */
  await regel('[2.4] Trucendoos, mat in twee: een foute eerste zet zegt "Nog geen mat in twee."', async function (check) {
    const a = nieuwKind();
    await startOefening(a, 'trucs');
    zetOpdracht(a, 'k7/8/2K5/8/8/8/8/7R w - - 0 1', 'mat2', ['c6b6']);
    zet(a, 'h1h2');
    await wacht(3000);
    check('de zin', onderZin(a) === 'Nog geen mat in twee. Kijk naar alle stukken van Turbo, en probeer nog een zet.');
  });

  /* Koning ontsnapt: "toch" alleen als Turbo het stuk pakt dat al hing */
  await regel('[2.4] Koning ontsnapt: pakt Turbo na een poging een ander stuk, dan zegt de zetnaam welk stuk, zonder "nog steeds aangevallen"', async function (check) {
    const a = nieuwKind();
    await startOefening(a, 'koning');
    /* de toren op d4 hangt (de pion op e5) en dekt het paard op d6 tegen de toren op d8; zwart heeft
       een luchtgat op h7, anders zette wit na Txd6 mat met Ta8+ en Turbo slaat dan niet */
    zetOpdracht(a, '3r2k1/5pp1/3N3p/4p3/3R4/8/PP4PP/6K1 w - - 0 1', 'stuk', ['d4d5', 'd4d3', 'd4d2', 'd4d1'], '{ hang: threatDetails(S)[0] }');
    zet(a, 'd4a4');
    await wacht(4000);
    check('de zin', /^Turbo speelt Toren d8 → d6, slaat paard ?\. Probeer nog een zet\.$/.test(onderZin(a)) && !/nog steeds/.test(onderZin(a)));
  });

  await regel('[2.4] Koning ontsnapt: de hint zegt of de koning het zelf moet doen', async function (check) {
    const a = nieuwKind();
    await startOefening(a, 'koning');
    zetOpdracht(a, '6k1/8/8/8/8/8/6PP/r5K1 w - - 0 1', 'schaak', ['g1f2']);
    tikTekst(a, 'Hint');
    await wacht();
    check('alleen de koning kan weg', onderZin(a).indexOf('Je koning moet het zelf doen.') === 0);
    zetOpdracht(a, '6k1/8/8/8/8/8/3R1PPP/r5K1 w - - 0 1', 'schaak', ['d2d1']);
    a.ev('setActions([{ label: "💡 Hint", cls: "plain small hint", fn: koningHint, id: "hint" }])');
    tikTekst(a, 'Hint');
    await wacht();
    check('een ander stuk redt de koning', onderZin(a).indexOf('Met het stuk dat nu oplicht, kun je je redden.') === 0);
  });

  await regel('[2.4] Koning ontsnapt: de uitleg zegt hoeveel goede zetten er zijn', async function (check) {
    const a = nieuwKind();
    await startOefening(a, 'koning');
    const opdracht = function (fen) {
      a.ev('(function () { session.lastType = "stuk"; pickKoningTask = function () { var S = parseFEN(' + JSON.stringify(fen) + ');' +
        'return { S: S, type: "schaak", answers: legalMoves(S).map(function (m) { return { m: m, info: null }; }) }; };' +
        'setTask(null); buildKoning(); })()');
      return onderZin(a);
    };
    check('één', /Er is één goede zet\.$/.test(opdracht('6k1/8/8/8/8/8/3R1PPP/r5K1 w - - 0 1')));
    check('twee', /Er zijn twee goede zetten\.$/.test(opdracht('6k1/8/8/8/8/8/3R2PP/r5K1 w - - 0 1')));
  });

  /* ================= [3.x] thuis en Ik: de kaart, het weekdoel, het level en koppelen ================= */

  const NU = new __EchteDate('2026-11-12T16:00:00').getTime();
  const dagenTerug = function (n) { return new __EchteDate(NU - n * 86400000).toISOString().slice(0, 10); };
  async function stap(a, ctx) {
    return a.get('nextStep(P, ' + JSON.stringify(Object.assign({ now: NU, potje: null, rondjes: null, samen: null, uitnodiging: null, moment: null }, ctx || {})) + ')');
  }
  /* nextStep met een profiel als JSON-tekst, los van het profiel van de app zelf */
  async function stapMet(a, profiel, ctx) {
    return a.get('nextStep(JSON.parse(' + JSON.stringify(profiel) + '), ' +
      JSON.stringify(Object.assign({ now: NU, potje: null, rondjes: null, samen: null, uitnodiging: null, moment: null }, ctx || {})) + ')');
  }
  const kaartVan = function (r) { return JSON.stringify([r.rule, r.title, r.text, r.button, r.action]); };

  await regel('[3.1] geval 1: nieuw, antwoord "nieuw": R6, Speurogen, "Nieuw voor jou."', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('setPref("start", "nieuw")');
    const r = await stap(a);
    check('R6 Speurogen', r.rule === 'R6' && /Speurogen/.test(r.title) && r.action.kind === 'scan');
    check('de reden', /Nieuw voor jou\./.test(r.text));
  });

  await regel('[3.1] geval 2: nieuw, antwoord "sterk": R7 tegen Turbo, niet Super Turbo', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('setPref("start", "sterk")');
    const r = await stap(a);
    check('R7 op niveau 2', r.rule === 'R7' && r.action.go === 'game' && r.action.level === 2);
    check('de zin', /Win je twee keer van Turbo, dan wacht Turbo \+1\./.test(r.text) && !/Super Turbo/.test(r.button));
  });

  await regel('[3.1] geval 3: een bestaand profiel zonder start en twee keer Turbo verslagen: sterk, nooit gevraagd', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('bump("xp", 1200); bump("wins", 2); bump("c.winsL2", 2); bump("c.gamesPlayed", 9)');
    const r = await stap(a);
    check('R7 bij Turbo (stadium sterk)', r.rule === 'R7' && r.action.level === 2);
    const b = herlaad(a);
    await wacht();
    check('geen vraag hoe goed je schaakt', !/Hoe goed ken je schaken/.test(b.modal()));
  });

  await regel('[3.1] geval 4: wat bezig is gaat voor, in de volgorde van de kaart', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    /* de echte kaart: een kind dat vijf dagen weg was, met wat er bewaard staat */
    const kaart = async function (metPotje, metVriend, metRondje) {
      const o = maakOpslag();
      o.setItem('schaakheld1', JSON.stringify({ v: 2, epoch: 0, cnt: {}, set: { badges: {} }, lww: { name: { v: 'Mees', t: 1 } },
        max: { best: 0, goal: {} }, loc: {}, friends: metVriend ? { vriendfien1: { k: 'geheimvoorgeval4-vriendfien1-xxxx', naam: 'Fien', t: 1,
          weg: false, host: true, since: 1794500000000 } } : {} }));
      if (metPotje) o.setItem(POTJE, JSON.stringify({ v: 2, games: { 2: { level: 2, moves: ['e2e4', 'e7e5'], tips: 3, drawAsked: null,
        started: NU, updated: NU, patXP: 0 } } }));
      /* een potje met een vriend staat in de staat van het paar: Fien speelt wit en zette, Mees (rol a) is aan zet */
      if (metVriend) o.setItem('schaakheld-paar', JSON.stringify({ vriendfien1: { merk: 'merkvandittoest1', rij: [], hoogste: 2,
        staat: { v: 2, seq: 2, vorige: [], spel: { id: 'potjevanfien', wit: 'b', door: 'b', fase: 'potje', zetten: ['e2e4'], bod: null, uitslag: null,
          weet: { a: null, b: null }, bekeken: { a: false, b: false }, t: Math.floor(NU / 1000) } } } }));
      if (metRondje) o.setItem(RONDJES, JSON.stringify({ scan: { round: 2, earned: 6 } }));
      await verzegelParen(o);
      const a = nieuwKind({ opslag: o });
      a.ev('P.lastSeen = ' + JSON.stringify(dagenTerug(5)) + '; renderVerder()');
      return { tekst: tekstVan(a, 'verderKaart'), ook: ookNogRegels(a) };
    };
    let k = await kaart(true, false, false);
    check('het potje tegen Turbo gaat voor het welkom', /Verder: je potje tegen Turbo/.test(k.tekst) && !/Welkom terug/.test(k.tekst));
    k = await kaart(true, true, false);
    check('een vriendenpotje waarin het kind aan zet is, gaat voor, met Ook nog het potje tegen Turbo', /je potje met Fien/i.test(k.tekst) &&
      JSON.stringify(k.ook) === JSON.stringify(['Ook nog: je potje tegen Turbo, zet 2']));
    k = await kaart(true, false, true);
    check('het potje tegen Turbo gaat voor het rondje, met Ook nog het rondje', /Verder: je potje tegen Turbo/.test(k.tekst) &&
      JSON.stringify(k.ook) === JSON.stringify(['Ook nog: je rondje Speurogen, opdracht 3 van 5']));
    k = await kaart(false, false, true);
    check('alleen het rondje: de kaart bij opdracht 3', /Verder: Speurogen/.test(k.tekst) && /Opdracht 3 van 5/.test(k.tekst));
  });

  await regel('[3.1] geval 5: vier dagen weg: R3 met het level', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('bump("xp", 500); bump("c.perfectScans", 5)');
    a.ev('P.lastSeen = ' + JSON.stringify(dagenTerug(4)));
    const r = await stap(a);
    check('R3 met Loper; het welkom staat in de groet', r.rule === 'R3' && r.title === 'Speel een potje' && /Loper/.test(r.text));
  });

  await regel('[3.1] geval 6: weekdoel potjes 3, er staan er 2: R4 "Nog 1 potje tegen ..."', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('bump("xp", 500); setPref("weekGoal", { kind: "potjes", n: 3, lvl: 2 }); bumpWeek("potjes2", 2)');
    const r = await stap(a);
    check('R4', r.rule === 'R4' && /Nog 1 potje tegen/.test(r.text));
  });

  await regel('[3.1] geval 7: na een potje zonder sleutelmoment: R6, niet de laatst geoefende', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('bump("xp", 500); bump("c.perfectScans", 5); bump("c.gamesPlayed", 5); logResult("scan", 0.5, 20000, 3); P.lastKind = "game"');
    const r = await stap(a);
    check('R6, niet Speurogen', r.rule === 'R6' && r.action.kind !== 'scan');
  });

  await regel('[3.1] geval 8: na Speurogen: R7, nooit R6 Speurogen', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('bump("xp", 500); bump("c.gamesPlayed", 5); P.lastKind = "scan"');
    const r = await stap(a);
    check('R7', r.rule === 'R7');
  });

  await regel('[3.1] geval 9: genoeg XP voor Toren maar Turbo niet verslagen: R7 op niveau 2, "Win je, dan word je Toren"', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('bump("xp", 950); bump("c.perfectScans", 5); bump("c.gamesPlayed", 5); P.lastKind = "scan"');
    const r = await stap(a);
    check('R7, niveau 2, de zin', r.rule === 'R7' && r.action.level === 2 && /Win je, dan word je Toren/.test(r.text));
  });

  await regel('[3.1] geval 10: twee oefeningen gelijk: de eerste in de leervolgorde', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('bump("xp", 500); bump("c.perfectScans", 5); bump("c.gamesPlayed", 5); P.lastKind = "game";' +
      '["scan", "koning", "opening"].forEach(function (k) { logResult(k, 0.5, 20000, 3); logResult(k, 0.5, 20000, 3); })');
    const r = await stap(a);
    check('De Beste Zet voor de Trucendoos', r.rule === 'R6' && r.action.kind === 'best3');
  });

  /* zolang de poort "5 perfecte speurrondes" open is, kiest R6
     eerst Speurogen, ook als dat de laatst geoefende is; R7 speelt dan L* */
  await regel('[3.1] de poort "5 perfecte speurrondes" staat open: R6 kiest Speurogen, R7 speelt tegen Turbo', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('bump("xp", 500); bump("c.gamesPlayed", 5); logResult("scan", 0.5, 20000, 3); P.lastKind = "game"');
    let r = await stap(a);
    check('R6 Speurogen', r.rule === 'R6' && r.action.kind === 'scan');
    a.ev('P.lastKind = "scan"');
    r = await stap(a);
    check('R7 op niveau 2', r.rule === 'R7' && r.action.go === 'game' && r.action.level === 2);
  });

  /* de kaart zelf: zij toont wat nextStep zegt, en haar knop doet het */
  async function kaartMetSuggestie(check, start) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('setPref("start", ' + JSON.stringify(start) + ')');
    const b = herlaad(a);
    await wacht();
    const r = await stap(b);
    const kaart = tekstVan(b, 'verder');
    check('de kaart toont de titel en de zin van de suggestie', zichtbaar(b, 'verder') && !!r.title && !!r.text &&
      kaart.indexOf(r.title) >= 0 && kaart.indexOf(r.text) >= 0);
    check('en haar knop', zichtbaar(b, 'verderKaart') && !!r.button && tekstVan(b, 'verderKaart').indexOf(r.button) >= 0);
    b.tik('verderKaart');
    await wacht();
    return b;
  }

  await regel('[3.1] de Verder-kaart met een potje als suggestie: één tik start het potje', async function (check) {
    const b = await kaartMetSuggestie(check, 'sterk');
    check('een potje tegen Turbo op niveau 2', opSpeelscherm(b) && b.get('session.kind') === 'game' && b.get('session.level') === 2);
  });

  await regel('[3.1] de Verder-kaart met een oefening als suggestie: één tik start Speurogen', async function (check) {
    const b = await kaartMetSuggestie(check, 'nieuw');
    check('Speurogen begint', opSpeelscherm(b) && b.get('session.kind') === 'scan' && /\b1 van 5/.test(tekstVan(b, 'roundChip')));
  });

  /* lastKind wordt gezet als een rondje af is, of het kind de kaart volgde of niet */
  await regel('[3.2] na een rondje Speurogen stelt de kaart een potje voor, niet weer Speurogen', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('bump("xp", 500); bump("c.perfectScans", 5); bump("c.gamesPlayed", 5)');
    await startOefening(a, 'scan');
    await rondjeGoed(a, 5);
    await volgende(a);
    await naarHuis(a);
    check('het rondje is onthouden als het laatste', a.get('P.lastKind') === 'scan');
    const r = await stap(a);
    check('de suggestie is een potje', r.rule === 'R7' && r.action.go === 'game');
    check('en de kaart zegt het', opThuis(a) && tekstVan(a, 'verder').indexOf(r.title) >= 0 && !/Speurogen/.test(tekstVan(a, 'verder')));
  });

  await regel('[3.2] alle vijf oefeningen en beide spelknoppen staan op Spelen, wat de kaart ook zegt', async function (check) {
    const a = nieuwKind({ opslag: opslagMetPotje(1, ['e2e4', 'e7e5']) });
    const ids = ['spelTurbo', 'spelVriend', 'oefen-scan', 'oefen-best3', 'oefen-trucs', 'oefen-koning', 'oefen-opening'];
    check('elk een knop die werkt', ids.every(function (id) { return heeftKlik(a, id) && zichtbaar(a, id); }));
    a.tik('oefen-scan');
    await wacht();
    check('Speurogen begint', opSpeelscherm(a) && /\b1 van 5/.test(tekstVan(a, 'roundChip')));
  });

  await regel('[3.4] de levelchip in de kop opent Ik', async function (check) {
    const a = nieuwKind();
    a.tik('lvlChip');
    check('Ik staat open', zichtbaar(a, 'view-ik') && !zichtbaar(a, 'view-spelen'));
  });

  const docVan = function (naam, cnt, extra) {
    const dev = 'aaaabbbb-cccc-dddd-eeee-ffff00001111', o = {};
    for (const k in cnt) { o[k] = {}; o[k][dev] = cnt[k]; }
    return Object.assign({ v: 2, epoch: 0, cnt: o, set: { badges: {} }, lww: { name: { v: naam, t: 1 } },
      max: { best: 0, goal: {} }, friends: {}, loc: { streak: 0, lastLevel: null, weekSeen: '2026-W46' } }, extra || {});
  };
  async function kindUitDoc(doc) {
    zetDatum('2026-11-12T16:00:00');
    const o = maakOpslag();
    o.setItem('schaakheld1', JSON.stringify(doc));
    const a = maakApparaat(null, { opslag: o, herstart: true });
    await wacht();
    a.ev('closeModal()');
    return a;
  }

  await regel('[3.5] Ik: XP en de meesterproef als twee aparte controles (Mees)', async function (check) {
    const a = await kindUitDoc(docVan('Mees', { xp: 1800, stars: 69, wins: 6, 'c.winsL2': 2, 'c.perfectScans': 8, 'c.gamesPlayed': 25 },
      { max: { best: 10, goal: { '2026-W42': 60, '2026-W43': 60, '2026-W44': 60, '2026-W45': 60 } } }));
    a.tik('tabIk');
    const t = tekstVan(a, 'levelPath') + ' ' + tekstVan(a, 'lpNext');
    check('de XP is gehaald', /✔\s*1800 XP/.test(t));
    check('de proef staat nog open, 2 van 3', /Nog te doen[^]*versla Turbo[^]*2 van 3/.test(t));
  });

  await regel('[3.5] Ik: XP en de meesterproef als twee aparte controles (Lotte)', async function (check) {
    const a = await kindUitDoc(docVan('Lotte', { xp: 2565, stars: 230, wins: 1, 'c.perfectScans': 13, 'c.gamesPlayed': 7 }));
    a.tik('tabIk');
    const t = tekstVan(a, 'levelPath') + ' ' + tekstVan(a, 'lpNext');
    check('de XP is gehaald', /✔\s*900 XP/.test(t));
    check('de proef staat nog open, 0 van 1', /Nog te doen[^]*versla Turbo[^]*0 van 1/.test(t));
  });

  await regel('[3.5] Ik zegt wat er bewaard is en waar', async function (check) {
    const a = nieuwKind();
    a.tik('tabIk');
    check('de bewaard-regel', /bewaard|staat op deze/i.test(tekstVan(a, 'ikBewaard')) &&
      /Een potje blijft hier staan vanaf de eerste zet, een rondje vanaf het eerste antwoord\./.test(tekstVan(a, 'ikBewaard')));
  });

  await regel('[3.6] het getal dat het level bepaalt heet XP, zonder ster', async function (check) {
    const a = nieuwKind();
    const kop = a.doc.__ouderTekst(a.els.xpNum);
    check('in de kop staat XP bij het getal, zonder ster', /XP/.test(kop) && !/⭐/.test(kop));
    a.tik('tabIk');
    const pad = tekstVan(a, 'levelPath') + ' ' + tekstVan(a, 'lpNext');
    check('op het levelpad XP', /XP/.test(pad) && !/\d+\s*⭐/.test(pad));
    await startOefening(a, 'scan');
    for (const sq of a.get('session.task.targets.slice()')) tikVeld(a, sq);
    tikTekst(a, 'Klaar');
    const zwevend = function () { return (a.doc.body.children || []).some(function (c) { return /\+\d+ XP/.test(a.doc.__tekst(c)); }); };
    check('de zwevende winst zegt XP', await zagOoit(zwevend, 3000));
    check('de trofee voor 100 sterren telt sterren', /100 sterren/.test(a.get('BADGES.find(function (b) { return b.id === "sterren"; }).d')));
  });

  await regel('[3.7] geen reeks in een rondje en geen reeksbonus meer: drie goede antwoorden geven 90 XP', async function (check) {
    const a = nieuwKind();
    const xp = a.get('P.xp');
    await startOefening(a, 'scan');
    await rondjeGoed(a, 3);
    check('geen "op een rij"', !/op een rij/.test(tekstVan(a, 'drillStars')));
    check('geen vorm tijdens het rondje', !/Vorm/i.test(tekstVan(a, 'drillStars')));
    check('90 XP zonder bonus', a.get('P.xp') - xp === 90);
  });

  await regel('[3.7] Vuurpijl: 25 opdrachten met drie sterren, in de nieuwe teller c.drie', async function (check) {
    const a = nieuwKind();
    a.ev('bump("c.drie", 24)');
    await startOefening(a, 'scan');
    await scanGoed(a);
    check('c.drie telt mee', a.get('P.c.drie') === 25);
    check('Vuurpijl verdiend', a.get('!!P.badges.vlam'));
    check('de tekst', /25 opdrachten met 3 sterren/.test(a.get('BADGES.find(function (b) { return b.id === "vlam"; }).d')));
  });

  await regel('[3.7] compat: een document van nu met best 6 houdt Vuurpijl', async function (check) {
    const a = await kindUitDoc(docVan('Daan', { xp: 2710, stars: 70, 'c.pat.penning': 3 },
      { set: { badges: { vlam: true } }, max: { best: 6, goal: {} }, loc: { streak: 4, lastLevel: 3, weekSeen: '2026-W46' } }));
    check('Vuurpijl blijft', a.get('!!P.badges.vlam') && a.get('P.best') === 6);
    check('en de nieuwe teller bestaat', a.get('P.c.drie') === 0);
  });

  await regel('[3.8] Instellingen: naam, bordkleur, geluid, de twee hulpjes, ander apparaat, en Alles wissen als laatste', async function (check) {
    const a = nieuwKind();
    a.tik('setBtn');
    await wacht();
    const h = a.scherm();
    const plek = ['Naam', 'Bordkleur', 'Geluid', 'Blunder', 'Voorspellen', 'ander apparaat', 'Alles wissen'].map(function (w) { return h.indexOf(w); });
    check('alles staat erin', plek.every(function (i) { return i >= 0; }));
    check('Alles wissen als laatste', plek[6] === Math.max.apply(null, plek));
    const veld = a.el('modalBox').querySelectorAll('input')[0];
    if (veld) { vulIn(a, veld, 'Mees de Grote'); fire(veld, 'change', { target: veld }); }
    await wacht();
    check('de naam is te veranderen', a.get('P.name') === 'Mees de Grote');
  });

  await regel('[3.9] de kaart van een nieuwe week begint nooit met een nul', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('setPref("weekGoal", { kind: "opdr", n: 10 })');
    /* de app onthoudt de week pas bij een start met een naam: nog een keer
       openen in de eerste week, zoals een kind dat doet */
    const a2 = herlaad(a);
    await wacht();
    zetDatum('2026-11-17T09:00:00');
    const b = herlaad(a2);
    await wacht();
    check('testopzet: er is een kaart van de nieuwe week', b.open() && /week/i.test(b.scherm()));
    check('nieuwe week, nieuwe kansen', /Nieuwe week, nieuwe kansen/.test(b.scherm()) && !/\b0 van 10\b/.test(b.scherm()));
  });

  await regel('[3.9] een gehaald doel: "Vorige week: doel gehaald!"', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('setPref("weekGoal", { kind: "opdr", n: 2 }); bumpWeek("opdr", 2)');
    const a2 = herlaad(a);
    await wacht();
    zetDatum('2026-11-17T09:00:00');
    const b = herlaad(a2);
    await wacht();
    check('testopzet: er is een kaart van de nieuwe week', b.open() && /week/i.test(b.scherm()));
    check('de zin', /Vorige week: doel gehaald!/.test(b.scherm()));
  });

  await regel('[3.10] compat: een document van nu laadt met alles, krijgt geen vraag, en de nieuwe velden komen erbij', async function (check) {
    const doc = docVan('Daan', { xp: 2710, stars: 70, wins: 12, 'c.winsL2': 4, 'c.winsL3': 1, 'c.pat.penning': 3, 'c.gamesPlayed': 40 },
      { set: { badges: { vlam: true, winst: true } }, lww: { name: { v: 'Daan', t: 1 }, theme: { v: 'lava', t: 1 } },
        max: { best: 6, goal: {} }, loc: { streak: 4, lastLevel: 3, weekSeen: '2026-W46' } });
    const a = await kindUitDoc(doc);
    check('alles van vroeger', a.get('P.xp') === 2710 && a.get('P.stars') === 70 && a.get('P.c.pat.penning') === 3 &&
      a.get('!!P.badges.vlam') && a.get('P.theme') === 'lava');
    check('geen vraag hoe goed je schaakt', !/Hoe goed ken je schaken/.test(a.modal()));
    const r = await stap(a);
    check('het stadium komt uit de geschiedenis', !!r && typeof r.rule === 'string');
    await startOefening(a, 'scan');
    await scanGoed(a);
    a.tik('backBtn');
    await wacht();
    const opgeslagen1 = opgeslagen(a, 'schaakheld1');
    check('de nieuwe teller c.drie staat in het document', !!opgeslagen1.cnt['c.drie']);
    check('lastSeen per apparaat in het document', !!opgeslagen1.loc && 'lastSeen' in opgeslagen1.loc);
    check('de oude tellers staan er nog', !!opgeslagen1.cnt['c.pat.penning'] && !!opgeslagen1.cnt['c.winsL3']);
  });

  /* ---------- spelen, herladen, de kaart lezen ---------- */

  const opgeslagenLoc = function (a) { const d = opgeslagen(a, 'schaakheld1'); return (d && d.loc) || {}; };

  await regel('[3.2] een rondje met minder dan 12 sterren: lastKind staat meteen in de opslag, en na herladen stelt de kaart een potje voor', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('bump("xp", 500); bump("c.perfectScans", 5); bump("c.gamesPlayed", 5); P.lastKind = "game"; saveP()');
    await startOefening(a, 'scan');
    for (let i = 0; i < 5; i++) {
      tikTekst(a, 'Klaar');
      await wacht();
      if (i < 4) await volgende(a);
    }
    check('testopzet: minder dan 12 sterren', a.get('session.earned') < 12);
    check('na het vijfde antwoord staat "scan" in de opslag', opgeslagenLoc(a).lastKind === 'scan');
    const b = herlaad(a);
    await wacht();
    const r = await stap(b);
    check('na herladen: een potje, geen oefening', b.get('P.lastKind') === 'scan' && r.rule === 'R7' &&
      tekstVan(b, 'verder').indexOf(r.title) >= 0);
  });

  await regel('[3.2] een openingsles: lastKind staat meteen in de opslag, en zonder les verandert er niets', async function (check) {
    const a = nieuwKind();
    a.ev('startOpening("coach", null)');
    await wacht();
    a.ev('openingEnd()');
    await wacht();
    check('"opening" in de opslag', opgeslagenLoc(a).lastKind === 'opening');
    const b = nieuwKind();
    b.ev('openingEnd()');
    check('openingEnd zonder les zet niets', b.get('P.lastKind') === null && !opgeslagenLoc(b).lastKind);
  });

  await regel('[3.2] een potje: lastKind "game" staat in de opslag, gewonnen of meteen opgegeven', async function (check) {
    const a = nieuwKind({ opslag: opslagMetPotje(1, ['e2e4', 'f7f6', 'd2d4', 'g7g5']) });
    a.ev('P.lastKind = "scan"; saveP()');
    a.tik('verderKaart');
    await wacht();
    await zetEnWacht(a, 'd1h5');
    await wacht(2000);
    check('testopzet: gewonnen', a.get('session.over') === true && a.get('P.wins') === 1);
    check('na een gewonnen potje "game" in de opslag', opgeslagenLoc(a).lastKind === 'game');
    const b = nieuwKind();
    b.ev('P.lastKind = "scan"; saveP()');
    await startPotje(b, 1);
    await geefOp(b);
    check('testopzet: opgegeven', b.get('session.over') === true);
    check('na meteen opgeven ook "game" in de opslag', opgeslagenLoc(b).lastKind === 'game');
  });

  await regel('[3.2] een potje beginnen zet lastSeen in de opslag', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('P.lastSeen = ' + JSON.stringify(dagenTerug(5)) + '; saveP()');
    await startPotje(a, 1);
    check('vandaag in de opslag', opgeslagenLoc(a).lastSeen === '2026-11-12');
  });

  await regel('[3.1] nextStep is puur: de meesterproeven komen uit het profiel dat het krijgt', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind(), leeg = nieuwKind();
    a.ev('bump("xp", 950); bump("c.perfectScans", 5); bump("c.gamesPlayed", 5); P.lastKind = "scan"');
    const p = a.get('JSON.stringify(P)');
    const zelf = await stap(a);
    check('testopzet: de app zelf zegt "Win je, dan word je Toren"', zelf.rule === 'R7' && /Win je, dan word je Toren/.test(zelf.text));
    check('hetzelfde profiel op een lege app geeft dezelfde kaart', kaartVan(await stapMet(leeg, p)) === kaartVan(zelf));
  });

  await regel('[3.1] nextStep is puur: de vorm en de dagen komen uit het profiel en ctx.now, niet uit de app en haar klok', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('bump("xp", 500); bump("c.perfectScans", 5); bump("c.gamesPlayed", 5); P.lastKind = "game";' +
      '["scan", "koning", "best3", "opening"].forEach(function (k) { logResult(k, 0.5, 20000, 3); }); logResult("trucs", 0.5, 20000, 0)');
    const p = a.get('JSON.stringify(P)');
    const zelf = await stap(a);
    check('testopzet: de app zelf kiest de Trucendoos, die gaat het minst goed', zelf.rule === 'R6' && zelf.action.kind === 'trucs');
    const leeg = nieuwKind();
    check('op een app zonder log dezelfde kaart', kaartVan(await stapMet(leeg, p)) === kaartVan(zelf));
    zetDatum('2026-12-02T16:00:00');
    check('en ook als de klok van de app drie weken verder staat', kaartVan(await stapMet(leeg, p)) === kaartVan(zelf));
  });

  await regel('[3.1] nextStep is puur: het weekdoel telt in de week van ctx.now, en gehaald is wat het profiel zegt', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('bump("xp", 500); bump("c.perfectScans", 5); bump("c.gamesPlayed", 5); P.lastKind = "scan";' +
      'setPref("weekGoal", { kind: "potjes", n: 3, lvl: 1 }); bumpWeek("potjes1", 2)');
    const p = a.get('JSON.stringify(P)');
    const zelf = await stap(a);
    check('testopzet: R4, nog 1 potje', zelf.rule === 'R4' && /^Nog 1 potje /.test(zelf.text));
    const week = await stapMet(a, p, { now: NU + 8 * 86400000 });
    check('met ctx.now een week later telt die week, en daar staat nog niets', week.rule !== 'R4');
    zetDatum('2026-11-20T16:00:00');
    check('met de klok van de app een week later en ctx.now van nu: dezelfde kaart', kaartVan(await stapMet(a, p)) === kaartVan(zelf));
    zetDatum('2026-11-12T16:00:00');
    const b = nieuwKind();
    b.ev('setPref("weekGoal", { kind: "opdr", n: 1 }); bumpWeek("opdr", 1)');
    check('testopzet: de app zelf heeft haar weekdoel gehaald', b.get('goalDoneWeek(curWeek())') === true);
    check('het profiel zegt niet gehaald: dezelfde kaart', kaartVan(await stapMet(b, p)) === kaartVan(zelf));
  });

  await regel('[3.5] Ik: "Speel op een ander apparaat" openen en sluiten maakt nog geen ander apparaat', async function (check) {
    const a = nieuwKind();
    a.tik('tabIk');
    check('testopzet: alles staat op dit apparaat', /Alles staat op/.test(tekstVan(a, 'ikBewaard')));
    a.tik('ikKoppel');
    await wacht();
    check('testopzet: de koppelcode staat open', a.open() && /koppelen/i.test(a.scherm()));
    a.tik('linkDone');
    await wacht();
    const b = herlaad(a);
    await wacht();
    b.tik('tabIk');
    check('na sluiten en herladen nog steeds alleen dit apparaat', /Alles staat op/.test(tekstVan(b, 'ikBewaard')) &&
      !/andere apparaat/.test(tekstVan(b, 'ikBewaard')));
  });

  await regel('[3.5] een koppelcode uit Ik of uit de instellingen zegt niet dat er iets misging', async function (check) {
    for (const [waar, open] of [['Ik', a => { a.tik('tabIk'); a.tik('ikKoppel'); }], ['de instellingen', a => { a.tik('setBtn'); a.tik('setLink'); }]]) {
      const a = nieuwKind();
      open(a);
      await wacht();
      check(waar + ': testopzet: de koppelcode staat open', a.open() && /koppelen/i.test(a.scherm()) && zichtbaar(a, 'linkWoorden'));
      check(waar + ': geen zin dat het niet lukte', !/lukte niet/.test(a.scherm()));
    }
  });

  await regel('[3.10] compat: een gekoppeld apparaat van nu zegt na de update nog dat alles ook op het andere apparaat staat', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const o = maakOpslag();
    o.setItem('schaakheld-dev', '11112222-3333-4444-5555-666677778888');
    o.setItem('schaakheld1', JSON.stringify(docVan('Daan', { xp: 2710, stars: 70 })));
    o.setItem('schaakheld-acc', JSON.stringify({ id: 'abcdefgh12345678', secret: 'geheim-geheim-geheim' }));
    const a = maakApparaat(null, { opslag: o, herstart: true });
    await wacht();
    a.ev('closeModal()');
    a.tik('tabIk');
    check('het account en alles van vroeger blijft', a.get('ACC.id') === 'abcdefgh12345678' && a.get('P.xp') === 2710);
    check('Ik zegt: ook op het andere apparaat', /andere apparaat/.test(tekstVan(a, 'ikBewaard')));
  });

  await regel('[3.5] Ik: met XP te gaan "Nog N XP" met een balk, en die balk staat nooit vol', async function (check) {
    const a = nieuwKind();
    const balk = function () { return +((a.el('lpNext').innerHTML.match(/width:\s*([\d.]+)%/) || [])[1]); };
    a.ev('bump("xp", 300); renderHome()');
    a.tik('tabIk');
    check('300 XP: "Nog 100 XP" en de balk op 60%', /Nog 100 XP/.test(tekstVan(a, 'lpNext')) && balk() === 60);
    a.ev('bump("xp", 99); renderHome()');
    check('399 XP: "Nog 1 XP" en de balk niet vol', /Nog 1 XP/.test(tekstVan(a, 'lpNext')) && balk() <= 95);
  });

  await regel('[3.5] de balk in de kop staat nooit vol zolang er iets te doen is', async function (check) {
    const a = nieuwKind();
    const kop = function () { return parseFloat(a.get('$("xpFill").style.width')); };
    a.ev('bump("xp", 399); updateHud()');
    check('399 van 400 XP, de proef open: 95%', kop() === 95);
    a.ev('bump("xp", 551); bump("c.perfectScans", 5); updateHud()');
    check('genoeg XP voor Toren maar Turbo niet verslagen: 95%', a.get('P.xp') === 950 && kop() === 95);
  });

  await regel('[3.2] het weekdoel is de uitzondering: toprondes Speurogen, net een rondje Speurogen, de kaart zegt Speurogen', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('bump("xp", 950); setPref("weekGoal", { kind: "top", n: 2, game: "scan" }); bumpWeek("top.scan", 1); P.lastKind = "scan"');
    const r = await stap(a);
    check('R4 met Speurogen', r.rule === 'R4' && r.action.kind === 'scan' && /Speurogen/.test(r.button));
  });

  await regel('[3.2] een weekdoel opdrachten stelt nooit de oefening voor die net af is', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('bump("xp", 500); bump("c.perfectScans", 5); bump("c.gamesPlayed", 5); P.lastKind = "scan";' +
      'setPref("weekGoal", { kind: "opdr", n: 10 }); bumpWeek("opdr", 9)');
    const r = await stap(a);
    check('R4 met een andere oefening dan Speurogen', r.rule === 'R4' && r.action.go === 'oefening' && r.action.kind !== 'scan');
  });

  await regel('[3.1] het stadium "nieuw" eindigt bij 150 XP', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('bump("xp", 149)');
    let r = await stap(a);
    check('149 XP: nog nieuw, een oefening', r.rule === 'R6');
    a.ev('bump("xp", 1)');
    r = await stap(a);
    check('150 XP: een potje', r.rule === 'R7');
  });

  await regel('[3.1] twee keer winnen op stap 1 maakt de voorgestelde stap 2', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('bump("xp", 40); bump("wins", 1); bump("c.gamesPlayed", 1); P.lastKind = "scan"');
    let r = await stap(a);
    check('een keer gewonnen: niveau 1', r.rule === 'R7' && r.action.level === 1);
    a.ev('bump("xp", 40); bump("wins", 1); bump("c.gamesPlayed", 1)');
    r = await stap(a);
    check('twee keer: stap 2', r.rule === 'R7' && r.action.level === 1 && r.action.stap === 2);
  });

  /* de kaart voor een weekdoel, met `gedaan` al gehaald deze week */
  async function doelKaart(doel, sleutel, gedaan, extra) {
    const a = nieuwKind();
    a.ev('bump("xp", 500); bump("c.perfectScans", 5); bump("c.gamesPlayed", 5); P.lastKind = "game"; setPref("weekGoal", ' +
      JSON.stringify(doel) + ')' + (gedaan ? '; bumpWeek(' + JSON.stringify(sleutel) + ', ' + gedaan + ')' : '') + (extra || ''));
    return stap(a);
  }
  const VRIEND = '; setFriend("v1", { k: "' + 'a'.repeat(43) + '", naam: "Fien", since: 1 })';

  await regel('[3.11] "Bijna je weekdoel!" alleen met iets gedaan en precies één te gaan', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    let r = await doelKaart({ kind: 'potjes', n: 3, lvl: 2 }, 'potjes2', 2);
    check('2 van 3: Bijna', r.rule === 'R4' && r.title === 'Bijna je weekdoel!' && r.text === 'Nog 1 potje tegen Turbo en je weekdoel is gehaald.');
    r = await doelKaart({ kind: 'potjes', n: 2, lvl: 2 }, 'potjes2', 1);
    check('1 van 2: Bijna', r.rule === 'R4' && r.title === 'Bijna je weekdoel!');
    r = await doelKaart({ kind: 'potjes', n: 3, lvl: 2 }, 'potjes2', 1);
    check('1 van 3: het doel, zonder bijna', r.rule === 'R4' && r.title === 'Je weekdoel' && r.text === 'Nog 2 potjes tegen Turbo en je weekdoel is gehaald.');
    r = await doelKaart({ kind: 'wins', n: 1, lvl: 3 }, 'wins3', 0);
    check('0 van 1: het doel, zonder bijna', r.rule === 'R4' && r.title === 'Je weekdoel' &&
      r.text === 'Nog 1 keer winnen van Super Turbo en je weekdoel is gehaald.');
    r = await doelKaart({ kind: 'potjes', n: 5, lvl: 2 }, 'potjes2', 2);
    check('3 te gaan: geen weekdoelkaart', r.rule !== 'R4');
    r = await doelKaart({ kind: 'vriend', n: 2 }, 'online', 1);
    check('een vriendendoel zonder vriend: geen weekdoelkaart', r.rule !== 'R4');
    r = await doelKaart({ kind: 'vriend', n: 2 }, 'online', 1, VRIEND);
    check('met een vriend wel', r.rule === 'R4' && r.text === 'Nog 1 potje met een vriend en je weekdoel is gehaald.');
  });

  await regel('[3.11] op maandag staat achter de kaart van de nieuwe week de stand van de nieuwe week', async function (check) {
    /* zaterdag nog gespeeld: maandag is geen welkom terug, zodat de kaart het weekdoel laat zien */
    zetDatum('2026-11-14T16:00:00');
    const a = nieuwKind();
    a.ev('bump("xp", 500); bump("c.perfectScans", 5); bump("c.gamesPlayed", 5); P.lastKind = "game";' +
      'setPref("weekGoal", { kind: "top", n: 2, game: "scan" }); bumpWeek("top.scan", 1)');
    const a2 = herlaad(a);
    await wacht();
    zetDatum('2026-11-16T08:00:00');
    const b = herlaad(a2);
    await wacht();
    check('testopzet: de kaart van de nieuwe week staat open', b.open() && /Nieuwe week/.test(b.scherm()));
    const kaart = tekstVan(b, 'verder');
    check('erachter: het doel met 2 te gaan, zonder bijna', /Je weekdoel/.test(kaart) && /Nog 2 toprondes/.test(kaart) && !/Bijna/.test(kaart));
  });

  await regel('[3.9] wie terugkomt: de groet zegt "Welkom terug, Mees!", de kaart "Speel een potje", de naam staat er één keer', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('bump("xp", 500); bump("c.perfectScans", 5); P.lastSeen = ' + JSON.stringify(dagenTerug(5)) + '; saveP()');
    const b = herlaad(a);
    await wacht();
    check('de groet', tekstVan(b, 'groet') === 'Welkom terug, Mees! 👋');
    check('de kaart', /^Speel een potje/.test(tekstVan(b, 'verder')) && /Je bent nog steeds Loper/.test(tekstVan(b, 'verder')));
    check('de naam één keer', (tekstVan(b, 'view-spelen').match(/Mees/g) || []).length === 1);
  });

  /* een document van voor lastSeen neemt de laatste dag met iets erop uit de dagtellers */
  await regel('[3.9] compat: een document van nu zonder lastSeen, laatst geteld vijf dagen geleden: welkom terug', async function (check) {
    const a = await kindUitDoc(docVan('Daan', { xp: 2710, stars: 70, 'wk.2026-W45.d5': 1, 'wk.2026-W45.opdr': 4, 'wk.2026-W44.d1': 2 }));
    check('testopzet: geen lastSeen', a.get('P.lastSeen') === null);
    const r = await stap(a);
    check('R3', r.rule === 'R3');
    check('de groet', tekstVan(a, 'groet') === 'Welkom terug, Daan! 👋');
  });

  await regel('[3.9] compat: een document van nu zonder lastSeen, laatst geteld gisteren: geen welkom terug', async function (check) {
    const a = await kindUitDoc(docVan('Daan', { xp: 2710, stars: 70, 'wk.2026-W45.d5': 1, 'wk.2026-W46.d2': 3, 'wk.2026-W46.opdr': 3 }));
    const r = await stap(a);
    check('geen R3', r.rule !== 'R3');
    check('de groet', tekstVan(a, 'groet') === 'Hoi Daan! 👋');
  });

  /* twee apparaten: lastSeen is van dit apparaat, de dagtellers komen ook van het andere; de laatste dag telt */
  for (const g of [['lastSeen vijf dagen oud, een dagteller van gisteren', dagenTerug(5), { 'wk.2026-W46.d2': 1 }],
    ['lastSeen van gisteren, een dagteller van vijf dagen geleden', dagenTerug(1), { 'wk.2026-W45.d5': 1 }]]) {
    await regel('[3.9] ' + g[0] + ': geen welkom terug', async function (check) {
      const a = await kindUitDoc(docVan('Daan', Object.assign({ xp: 2710, stars: 70 }, g[2]),
        { loc: { streak: 0, lastLevel: null, weekSeen: '2026-W46', lastSeen: g[1] } }));
      check('testopzet: lastSeen uit het document', a.get('P.lastSeen') === g[1]);
      const r = await stap(a);
      check('geen R3 (' + r.rule + ')', r.rule !== 'R3');
      check('de groet', tekstVan(a, 'groet') === 'Hoi Daan! 👋');
    });
  }

  /* twee getelde dagen in een week: de laatste telt, niet de eerste (maandag was drie dagen geleden) */
  await regel('[3.9] compat: zonder lastSeen, maandag en gisteren geteld in dezelfde week: geen welkom terug', async function (check) {
    const a = await kindUitDoc(docVan('Daan', { xp: 2710, stars: 70, 'wk.2026-W46.d0': 2, 'wk.2026-W46.d2': 1 }));
    check('testopzet: geen lastSeen', a.get('P.lastSeen') === null);
    const r = await stap(a);
    check('geen R3 (' + r.rule + ')', r.rule !== 'R3');
    check('de groet', tekstVan(a, 'groet') === 'Hoi Daan! 👋');
  });

  await regel('[3.9] de groet: "Hoi Mees! 👋", zonder naam "Hoi! 👋", en welkom terug zonder naam zonder komma', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('renderHome()');
    check('met naam', tekstVan(a, 'groet') === 'Hoi Mees! 👋');
    const b = maakApparaat(null);
    b.ev('renderHome()');
    check('zonder naam', tekstVan(b, 'groet') === 'Hoi! 👋');
    b.ev('P.lastSeen = ' + JSON.stringify(dagenTerug(5)) + '; renderHome()');
    check('welkom terug zonder naam', tekstVan(b, 'groet') === 'Welkom terug! 👋');
  });

  await regel('[3.1] een naam met opmaak staat als tekst op Spelen', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    a.ev('setPref("name", "<b>Mees</b>"); P.lastSeen = ' + JSON.stringify(dagenTerug(5)) + '; renderHome()');
    const ontsnapt = function (t) { return t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'); };
    check('de groet toont de tekens', ontsnapt(a.get('$("groet").textContent')).indexOf('<b>Mees</b>') >= 0);
    check('de kaart maakt er geen opmaak van', a.el('verder').innerHTML.indexOf('<b>') < 0);
  });

  await regel('[3.9] maandag na vijf dagen weg: eerst de kaart van de nieuwe week, en erachter en erna zegt de groet welkom terug', async function (check) {
    zetDatum('2026-11-11T16:00:00');
    const a = nieuwKind();
    a.ev('bump("xp", 500); bump("c.perfectScans", 5); setPref("weekGoal", { kind: "potjes", n: 3, lvl: 2 }); bumpWeek("potjes2", 1);' +
      'P.lastSeen = "2026-11-11"; saveP()');
    const a2 = herlaad(a);
    await wacht();
    zetDatum('2026-11-16T08:00:00');
    const b = herlaad(a2);
    await wacht();
    check('eerst de kaart van de nieuwe week', b.open() && /Nieuwe week/.test(b.scherm()));
    check('erachter zegt de groet welkom terug', tekstVan(b, 'groet') === 'Welkom terug, Mees! 👋');
    tikTekst(b, 'Zelfde doel houden');
    await wacht();
    check('en erna ook, met een potje op de kaart', !b.open() && tekstVan(b, 'groet') === 'Welkom terug, Mees! 👋' &&
      /^Speel een potje/.test(tekstVan(b, 'verder')));
  });

  await regel('[3.11] Ik zegt onder het level wat XP en sterren zijn', async function (check) {
    const a = nieuwKind();
    a.tik('tabIk');
    check('de regel', tekstVan(a, 'xpUitleg') === 'Een level haal je met XP en soms een meesterproef. Sterren (0 tot 3) zeggen hoe goed een opdracht ging.');
  });

  await regel('[3.11] Instellingen: een nieuwe naam zegt "✔ bewaard", en het veld selecteert alles als je erop tikt', async function (check) {
    const a = nieuwKind();
    a.tik('setBtn');
    await wacht();
    const veld = a.el('setName');
    check('testopzet: nog geen teken', !/bewaard/.test(a.scherm()));
    fire(veld, 'focus', { target: veld });
    await wacht();
    check('alles geselecteerd', veld.selectionStart === 0 && veld.selectionEnd === 'Mees'.length);
    vulIn(a, veld, 'Mees de Grote');
    fire(veld, 'change', { target: veld });
    await wacht();
    check('bewaard en gezegd', a.get('P.name') === 'Mees de Grote' && /✔ bewaard/.test(a.scherm()));
  });

  await regel('[3.11] elke zin over wat er nog moet telt goed: "Nog 1 opdracht", "Nog 1 topronde", en een topronde zegt wat hij is', async function (check) {
    zetDatum('2026-11-12T16:00:00');
    const zin = function (r) { return r.rule === 'R4' ? r.text : '(geen R4) ' + r.rule; };
    let r = await doelKaart({ kind: 'opdr', n: 10 }, 'opdr', 9);
    check('opdrachten', zin(r) === 'Nog 1 opdracht en je weekdoel is gehaald.');
    r = await doelKaart({ kind: 'potjes', n: 2, lvl: 1 }, 'potjes1', 1);
    check('potjes', zin(r) === 'Nog 1 potje tegen Slaapkop Turbo en je weekdoel is gehaald.');
    r = await doelKaart({ kind: 'wins', n: 2, lvl: 2 }, 'wins2', 1);
    check('winnen', zin(r) === 'Nog 1 keer winnen van Turbo en je weekdoel is gehaald.');
    r = await doelKaart({ kind: 'vriend', n: 3 }, 'online', 2, VRIEND);
    check('vriend', zin(r) === 'Nog 1 potje met een vriend en je weekdoel is gehaald.');
    r = await doelKaart({ kind: 'top', n: 2, game: 'trucs' }, 'top.trucs', 1);
    check('toprondes', zin(r) === 'Nog 1 topronde bij Turbo’s Trucendoos (12 sterren of meer) en je weekdoel is gehaald.');
    r = await doelKaart({ kind: 'top', n: 3, game: 'scan' }, 'top.scan', 1);
    check('twee toprondes', zin(r) === 'Nog 2 toprondes bij Speurogen (12 sterren of meer) en je weekdoel is gehaald.');
    const a = nieuwKind();
    a.ev('setPref("weekGoal", { kind: "top", n: 1, game: "scan" }); renderHome()');
    check('de weekregel op Spelen kort', /^0 van 1 topronde bij Speurogen\s*›?$/.test(tekstVan(a, 'weekStrip')));
    a.tik('tabIk');
    check('het doel op Ik met wat een topronde is', /Mijn doel: 1 topronde bij Speurogen \(12 sterren of meer\)/.test(tekstVan(a, 'weekCard')));
  });

  await regel('tekst: de weekdoelkiezer begint bij 3 potjes tegen de Turbo die bij het kind past', async function (check) {
    const niveau = async function (extra) {
      const a = nieuwKind();
      a.ev(extra + '; goalFlow()');
      await wacht();
      const aan = a.el('goalSub').innerHTML.match(/chip on" data-lvl="(\d)"/);
      return [/chip on" data-kind="potjes"/.test(a.el('goalKinds').innerHTML), /chip on big" data-n="3"/.test(a.el('goalNs').innerHTML), aan ? +aan[1] : null];
    };
    check('een nieuw kind: Slaapkop Turbo', JSON.stringify(await niveau('setPref("start", "nieuw")')) === '[true,true,1]');
    check('wie Super Turbo versloeg: Super Turbo', JSON.stringify(await niveau('bump("wins", 1); bump("c.winsL3", 1)')) === '[true,true,3]');
  });

  await regel('[3.11] de weekregel zonder doel nodigt uit in één korte zin', async function (check) {
    const a = nieuwKind();
    a.ev('renderHome()');
    check('de zin', /^Kies een doel voor deze week\s*›?$/.test(tekstVan(a, 'weekStrip')));
  });

  await regel('[3.11] een tik op de weekregel opent Ik bij "Deze week"', async function (check) {
    const a = nieuwKind();
    a.ev('setPref("weekGoal", { kind: "opdr", n: 10 })');
    __scrolls.length = 0;
    a.tik('weekStrip');
    check('Ik staat open', zichtbaar(a, 'view-ik') && !zichtbaar(a, 'view-spelen'));
    check('bij het blok van de week', __scrolls.some(function (s) { return s.el === 'ikWeek'; }) && /Deze week/.test(tekstVan(a, 'ikWeek')));
  });

  await regel('[3.11] de trofeeën: verdiende eerst, de kop telt, een tegel op slot zegt wat hij vraagt, een tik vertelt het', async function (check) {
    const a = nieuwKind();
    a.ev('addBadge("vlam"); addBadge("raket"); renderHome()');
    a.tik('tabIk');
    check('de kop telt', /Trofeeën 2 van 14/.test(tekstVan(a, 'badgeKop')));
    const tegels = Array.prototype.slice.call(a.el('badgeGrid').querySelectorAll('[data-badge]'));
    check('veertien tegels, de verdiende eerst', tegels.length === 14 &&
      ['raket', 'vlam'].indexOf(tegels[0].dataset.badge) >= 0 && ['raket', 'vlam'].indexOf(tegels[1].dataset.badge) >= 0);
    check('een verdiende tegel is als verdiend te lezen, een tegel op slot niet', tegels[0].classList.contains('verdiend') &&
      !tegels[13].classList.contains('verdiend') && tegels[13].classList.contains('locked'));
    /* een naam mag een zacht afbreekstreepje hebben: dat ziet een kind niet zolang hij past */
    const lees = function (t) { return t.replace(/\u00ad/g, ''); };
    const speur = tegels.filter(function (t) { return t.dataset.badge === 'speurneus'; })[0];
    check('een tegel op slot zegt wat hij vraagt', !!speur && /10 perfecte speurrondes/.test(a.doc.__tekst(speur)) && !/Superspeurneus/.test(lees(a.doc.__tekst(speur))));
    tikEl(a, speur, 'de tegel Superspeurneus');
    check('een tik: de naam, en hoe je hem krijgt', a.open() && /Superspeurneus/.test(lees(a.scherm())) &&
      /Nog niet verdiend\. Zo krijg je hem: 10 perfecte speurrondes\./.test(a.scherm()));
    a.ev('closeModal()');
    tikEl(a, tegels.filter(function (t) { return t.dataset.badge === 'raket'; })[0], 'de tegel Raket-temmer');
    check('een verdiende: de opdracht met een kleine letter', /✔ Verdiend! De opdracht was: versla Super Turbo\./.test(a.scherm()));
  });

  await regel('[3.11] een bordkleur op slot zegt vanaf welk level, en een gekozen kleur zegt dat hij gekozen is', async function (check) {
    const a = nieuwKind();
    a.ev('bump("xp", 150); renderHome()');
    a.tik('tabIk');
    const knop = function (id) { return a.el('themeRow').querySelectorAll('[data-th="' + id + '"]')[0]; };
    check('Lava: vanaf Dame', /vanaf Dame/.test(a.doc.__tekst(knop('lava'))));
    a.tik('setBtn');
    await wacht();
    const oceaan = a.el('setThemes').querySelectorAll('[data-th="oceaan"]')[0];
    tikEl(a, oceaan, 'Oceaan in Instellingen');
    check('in Instellingen: "Oceaan gekozen" in het venster', a.get('P.theme') === 'oceaan' && /Oceaan gekozen/.test(a.scherm()));
  });

  /* ================= [4.x] samen spelen en vrienden, op één apparaat ================= */

  const koppelInvoer = [
    ['met streepjes', 'lang-beloven-kaal-neer'],
    ['met spaties', 'lang beloven kaal neer'],
    ['geplakt, met komma\'s', 'lang, beloven, kaal, neer']
  ];
  for (const geval of koppelInvoer) {
    await regel('[4.8] koppelwoorden ' + geval[0] + ': vier genummerde woorden, ook het laatste, en Koppel! werkt', async function (check) {
      const a = nieuwKind();
      a.ev('linkEntryFlow()');
      await wacht();
      vulIn(a, a.el('wordInp'), geval[1]);
      await wacht();
      check('vier woorden in genummerde vakjes', /1\s*lang[^]*2\s*beloven[^]*3\s*kaal[^]*4\s*neer/.test(tekstVan(a, 'wordChips')));
      check('de knop staat aan', heeftKlik(a, 'linkGo') && !a.el('linkGo').disabled && !tikbaar(a, a.el('linkGo')));
    });
  }

  /* typen zoals een kind: een woord, Enter, het volgende woord achter wat er al staat */
  await regel('[4.8] koppelwoorden met Enter na elk woord: vier genummerde woorden, en Koppel! werkt', async function (check) {
    const a = nieuwKind();
    a.ev('linkEntryFlow()');
    await wacht();
    for (const w of ['lang', 'beloven', 'kaal', 'neer']) {
      const veld = a.el('wordInp');
      vulIn(a, veld, veld.value + w);
      fire(veld, 'keydown', { key: 'Enter', target: veld });
      await wacht();
    }
    check('vier woorden in genummerde vakjes', /1\s*lang[^]*2\s*beloven[^]*3\s*kaal[^]*4\s*neer/.test(tekstVan(a, 'wordChips')));
    check('de knop staat aan', heeftKlik(a, 'linkGo') && !a.el('linkGo').disabled && !tikbaar(a, a.el('linkGo')));
  });

  await regel('[4.8] een woord dat niet in de lijst staat, wordt genoemd', async function (check) {
    const a = nieuwKind();
    a.ev('linkEntryFlow()');
    await wacht();
    vulIn(a, a.el('wordInp'), 'lang beloven kaal lamq');
    await wacht();
    check('"\'lamq\' ken ik niet"', /'lamq' ken ik niet/.test(a.scherm()));
  });

  await regel('[4.8] het veld staat boven de knop en heeft geen lengtegrens', async function (check) {
    const a = nieuwKind();
    a.ev('linkEntryFlow()');
    await wacht();
    const h = a.modal();
    check('veld voor de knop', h.indexOf('id="wordInp"') >= 0 && h.indexOf('id="wordInp"') < h.indexOf('id="linkGo"'));
    check('geen maxlength', !/id="wordInp"[^>]*maxlength/.test(h));
  });

  await regel('[4.8] dezelfde woordinvoer voor vrienden: twee woorden in een keer', async function (check) {
    const a = nieuwKind();
    a.ev('mpWordFlow()');
    await wacht();
    vulIn(a, a.el('mpInp'), 'lang neer');
    await wacht();
    check('twee genummerde woorden', /1\s*lang[^]*2\s*neer/.test(tekstVan(a, 'mpChips')));
    check('Verbind! staat aan', heeftKlik(a, 'mpKoppel') && !a.el('mpKoppel').disabled && !tikbaar(a, a.el('mpKoppel')));
  });

  /* typen zoals een kind op een telefoon: letter voor letter */
  async function typLetters(a, veld, tekst) {
    for (const t of tekst) vulIn(a, veld, veld.value + t);
    await wacht();
  }

  await regel('[4.8] letter voor letter, met een fout woord in het midden: dat woord wordt genoemd en plakt niet aan wat volgt', async function (check) {
    const a = nieuwKind();
    a.ev('linkEntryFlow()');
    await wacht();
    await typLetters(a, a.el('wordInp'), 'lang belofen kaal neer');
    check('het foute woord wordt genoemd', /'belofen' ken ik niet/.test(a.scherm()));
    check('niet aan elkaar geplakt', !/belofenkaal/.test(a.el('wordInp').value) && !/belofenkaal/.test(a.scherm()));
  });

  /* 87 van de 1024 woorden beginnen met een ander lijstwoord, zoals adem en ademen */
  for (const laatste of ['ademen', 'adem']) {
    await regel('[4.8] letter voor letter, met als laatste woord "' + laatste + '": de code is wat het kind typte', async function (check) {
      const a = nieuwKind();
      globalThis.__gebruikteCode = null;
      a.ev('linkEntryFlow(); redeemWords = function (c) { globalThis.__gebruikteCode = c; return Promise.resolve(null); }');
      await wacht();
      check('testopzet: adem en ademen staan allebei in de lijst', a.get('WOORDEN.includes("adem") && WOORDEN.includes("ademen")'));
      await typLetters(a, a.el('wordInp'), 'lang beloven kaal ' + laatste);
      check('de knop staat aan', !a.el('linkGo').disabled);
      a.tik('linkGo');
      await wacht();
      check('de code die de app gebruikt', globalThis.__gebruikteCode === 'lang-beloven-kaal-' + laatste);
    });
  }


  /* een vriend is een rij van twee regels; weghalen zit achter ⋯ */
  const metVriend = function (a, id, naam) {
    a.ev('setFriend(' + JSON.stringify(id) + ', { naam: ' + JSON.stringify(naam) + ', k: "geheimgeheimgeheimgeheimgeheim-' + id + '", since: Date.now(), host: true, weg: false })');
  };
  await regel('[4.12] een vriend weghalen gaat via ⋯ en een vraag; de rij heeft geen kruisje', async function (check) {
    const a = nieuwKind();
    metVriend(a, 'vriendvriend01', 'Mila');
    a.tik('tabVrienden');
    await wacht();
    const lijst = a.el('friendList');
    check('de rij: naam, vrienden sinds, Uitnodigen en ⋯, geen kruisje', /Mila/.test(a.doc.__tekst(lijst)) && /vrienden sinds/.test(a.doc.__tekst(lijst)) &&
      kanTikken(a, 'Uitnodigen') && lijst.querySelectorAll('[data-meer]').length === 1 && lijst.querySelectorAll('[data-remove]').length === 0 && !/✕/.test(a.doc.__tekst(lijst)));
    tikEl(a, lijst.querySelectorAll('[data-meer]')[0], '⋯');
    await wacht();
    check('⋯ opent Vriend weghalen', a.open() && kanTikken(a, 'Vriend weghalen'));
    tikTekst(a, 'Vriend weghalen');
    await wacht();
    check('eerst de vraag', a.ziet('Mila weghalen') && a.get('P.friends.vriendvriend01.weg') === false);
    a.tik('rmVrJa');
    await wacht();
    check('pas na ja is Mila weg', a.get('P.friends.vriendvriend01.weg') === true && /Nog geen vrienden/.test(a.doc.__tekst(lijst)));
  });

  await regel('[4.8] voor vrienden zegt een onbekend woord dat het kind het zijn maatje nog eens kan vragen', async function (check) {
    const a = nieuwKind();
    a.ev('mpWordFlow()');
    await wacht();
    vulIn(a, a.el('mpInp'), 'tafle vuur');
    await wacht();
    check('de zin voor vrienden', /'tafle' ken ik niet\. Vraag het je maatje nog eens\./.test(a.scherm()));
  });

  await regel('[4.8] een getypt woord laat zien dat een tik het weghaalt', async function (check) {
    const a = nieuwKind();
    a.ev('mpWordFlow()');
    await wacht(200);
    const w = a.get('WOORDEN[100]');
    vulIn(a, a.el('mpInp'), w + ' ');
    const chip = a.el('mpChips').querySelectorAll('.w-chip')[0];
    check('een kruisje en een label', !!chip && /×/.test(a.doc.__tekst(chip)) && !!chip._attrs && chip._attrs['aria-label'] === 'haal ' + w + ' weg');
  });

  await regel('[4.8] terwijl de app zoekt, gaat Verbind! niet weer aan, ook niet als het kind een woord vervangt', async function (check) {
    const a = nieuwKind();
    a.ev('mpWordFlow()');
    await wacht(200);
    const w = a.get('WOORDEN.slice(100, 103)');
    vulIn(a, a.el('mpInp'), w[0] + ' ' + w[1]);
    check('testopzet: met twee woorden mag het', a.el('mpKoppel').disabled === false);
    a.tik('mpKoppel');
    await wacht(6000);
    check('testopzet: de app zoekt', a.el('mpKoppel').disabled === true && zichtbaar(a, 'mpWachtRegel'));
    tikEl(a, a.el('mpChips').querySelectorAll('.w-chip')[1], 'woord 2');
    vulIn(a, a.el('mpInp'), w[2] + ' ');
    await wacht(200);
    check('testopzet: weer twee woorden', a.el('mpChips').querySelectorAll('.w-chip').length === 2);
    check('de knop blijft uit', a.el('mpKoppel').disabled === true);
  });

  /* rondjes achter elkaar zonder thuis: het level is een badge op één eindkaart */
  await regel('[2.5] een level staat als badge op één eindkaart, niet op elke tot het kind thuis is', async function (check) {
    const a = nieuwKind();
    a.ev('bump("xp", 140)');
    await startOefening(a, 'scan');
    await rondjeGoed(a, 5);
    tikTekst(a, 'Volgende');
    await wacht();
    check('testopzet: de eerste kaart toont het level', /Level Paard/.test(a.scherm()));
    tikTekst(a, 'Nog een rondje');
    await wacht();
    /* het tweede rondje zonder punten: dan blijft het bij level Paard */
    for (let i = 0; i < 5; i++) { tikTekst(a, 'Klaar'); await wacht(); tikTekst(a, 'Volgende'); await wacht(); }
    check('de tweede kaart toont het niet nog eens', /Rondje klaar/.test(a.scherm()) && !/Level Paard/.test(a.scherm()));
    tikTekst(a, 'Naar huis');
    await wacht();
    check('thuis het venster, eenmaal', a.ziet('Level omhoog'));
  });

  await regel('[2.5] na een openingsles en "Iets anders kiezen" opent een wachtend venster niet over de volgende les', async function (check) {
    const a = nieuwKind();
    a.ev('bump("xp", 140)');
    await startOefening(a, 'opening');
    const pad = a.el('modalBox').querySelectorAll('[data-pad]')[0];
    if (pad) tikEl(a, pad, 'een openingspad');
    await wacht();
    a.ev('bump("xp", 20); checkBadges()');
    check('testopzet: het level wacht', a.get('levelIdx(P.xp) > P.lastLevel'));
    a.ev('openingEnd()');
    await wacht();
    check('testopzet: Iets anders kiezen staat er', kanTikken(a, 'Iets anders kiezen'));
    tikTekst(a, 'Iets anders kiezen');
    await wacht();
    const pad2 = a.el('modalBox').querySelectorAll('[data-pad]')[0];
    check('testopzet: de keuze van een les', !!pad2);
    if (pad2) tikEl(a, pad2, 'een openingspad');
    await wacht();
    check('in de nieuwe les, zonder levelvenster erover', opSpeelscherm(a) && !a.ziet('Level omhoog'));
  });

  await regel('[4.1] een vriendenpotje dat niet te lezen is: wie een nieuw vriendenpotje begint, hoort eerst dat dat het weghaalt', async function (check) {
    const o = maakOpslag();
    o.setItem(SAMEN_O, 'kapot{');
    const a = maakApparaat('Fien', { opslag: o });
    await a.ev('mpHostQR()');
    await wacht();
    check('het venster zegt het', /kan ik niet meer openen/.test(a.scherm()) && /nieuw potje haalt het weg/i.test(a.scherm()));
    check('het staat er nog', a.opslag.getItem(SAMEN_O) === 'kapot{');
  });

  await regel('[4.10] de koppelcode zegt in hele minuten hoe lang hij werkt, en biedt daarna een nieuwe', async function (check) {
    /* met een vaste datum loopt de klok van Date mee met de timers, zoals op een
       echt apparaat; een app die de tijd leest in plaats van tikken telt, ziet hem */
    zetDatum('2026-11-12T16:00:00');
    const a = nieuwKind();
    await a.ev('linkShareFlow()');
    await wacht();
    check('werkt nog 10 minuten', /Werkt nog 10 minuten/.test(a.scherm()));
    check('geen tikkende seconden', !/\d+:\d\d/.test(a.scherm()));
    await wacht(61000);
    check('na een minuut: 9', /Werkt nog 9 minuten/.test(a.scherm()));
    await wacht(10 * 60000);
    check('daarna werkt hij niet meer', /Deze code werkt niet meer/.test(a.scherm()));
    check('en de oude woorden en de uitleg erbij staan er niet meer', !/Typ daar deze vier woorden/.test(a.scherm()) && a.el('linkWoorden').style.display === 'none');
    const oud = a.scherm();
    tikTekst(a, 'Nieuwe code');
    await wacht();
    check('een nieuwe code, weer 10 minuten', /Werkt nog 10 minuten/.test(a.scherm()) && a.scherm() !== oud);
  });

  await regel('[4.15] [8.10] een gedeelde link gaat op een andere telefoon open: de koppel-QR en de speel-QR dragen het adres van de pagina als dat een webadres is, behalve op de twee oudere adressen; daar en anders dragen ze dat van de website, schaakdraak.app', async function (check) {
    const opAdres = function (protocol, host, pad) {
      const loc = maakLocatie();
      loc.protocol = protocol;
      loc.host = host;
      loc.hostname = host.replace(/:\d+$/, '');
      loc.origin = protocol + '//' + host;
      loc.pathname = pad;
      return loc;
    };
    const vanSchijf = opAdres('file:', '', '/Downloads/schaakheld/index.html');
    vanSchijf.origin = 'null';
    /* een ontwikkelserver laat zijn eigen origin toe; een bestand komt hier alleen om zijn link */
    __server.origins.push('http://127.0.0.1:8711', 'null');
    const gevallen = [
      ['het oudste adres', opAdres('https:', 'evert.lammerts.online', '/schaakheld/'), 'https://schaakdraak.app/'],
      ['schaakheld.app', opAdres('https:', 'schaakheld.app', '/'), 'https://schaakdraak.app/'],
      ['schaakdraak.app', opAdres('https:', 'schaakdraak.app', '/'), 'https://schaakdraak.app/'],
      ['een andere website', opAdres('https:', 'test.local', '/schaakheld/'), 'https://test.local/schaakheld/'],
      ['een ontwikkelserver', opAdres('http:', '127.0.0.1:8711', '/'), 'http://127.0.0.1:8711/'],
      ['de iOS-app', opAdres('schaakheld:', 'app', '/'), 'https://schaakdraak.app/'],
      ['een bestand op de computer', vanSchijf, 'https://schaakdraak.app/'],
    ];
    for (const [wie, loc, adres] of gevallen) {
      const a = nieuwKind({ locatie: loc });
      a.ev('(function () { const oud = QR.qrSvg; QR.gezien = []; QR.qrSvg = function (t) { QR.gezien.push(t); return oud(t); }; })()');
      await a.ev('linkShareFlow()');
      await wacht();
      const koppel = a.get('QR.gezien.slice()');
      const code = a.get('koppelZender && koppelZender.qr.split("#SHLINK2:")[1]');
      check(wie + ': de koppel-QR', /^[0-9a-f]{32}$/.test(code) && koppel.length > 0 &&
        koppel.every(t => t === adres + '#SHLINK2:' + code));
      a.ev('closeModal()');
      a.ev('QR.gezien = []');
      await a.ev('mpHostQR()');
      await wacht();
      const speel = a.get('QR.gezien.slice()');
      const kamer = a.get('MP && MP.room');
      const gast = kamer && __server.wsrooms[kamer] && __server.wsrooms[kamer].order[1], geheim = a.get('MP && MP.route && MP.route.geheim');
      check(wie + ': de speel-QR, met het geheim van de kamer', !!gast && /^[0-9a-f]{32}$/.test(geheim) && speel.length > 0 &&
        speel.every(t => t === adres + '#SHPLAY2:' + kamer + '.' + gast + '.' + geheim));
    }
  });
}
