/* Orakel, engine: de regels over schaken die in de engine wonen: de
   opdrachten, Turbo's zinnen en het belangrijkste moment. Zoals in de flowsuite staat een
   regel die nog niet gebouwd is als nogNiet(naam, blok): het blok moet
   falen (een controle die mislukt of een uitzondering), dan blijft de suite
   groen; slaagt het, dan wordt de suite rood. Een gebouwde regel heet
   regel(naam, blok), met hetzelfde blok. Duur werk in een blok staat achter
   een goedkope controle, zodat een regel die nog niet gebouwd is snel faalt. */
(function () {
  const E = module.exports;
  let fouten = 0, nogNietN = 0, gebouwdN = 0;
  let uit = function (t) { console.log(t); };

  function blok(naam, f, gebouwd) {
    const mis = [];
    const check = function (wat, c) { if (!c) mis.push(wat); return !!c; };
    try { f(check); } catch (e) { mis.push('uitzondering: ' + (e && e.message ? e.message : e)); }
    if (gebouwd) {
      if (mis.length) { fouten++; uit('FAIL  ' + naam + '  (' + mis.join('; ') + ')'); }
      else { gebouwdN++; uit('PASS  ' + naam); }
    } else if (mis.length) { nogNietN++; uit('NOG NIET GEBOUWD  ' + naam + '  (' + mis[0] + ')'); }
    else { fouten++; uit('FAIL  ' + naam + '  (staat als nog niet gebouwd, maar slaagt al: maak er regel() van)'); }
  }
  const nogNiet = function (naam, f) { blok(naam, f, false); };
  const regel = function (naam, f) { blok(naam, f, true); };

  /* het mechanisme bewijst zichzelf, met de uitvoer van de proefblokken weg */
  {
    const f0 = fouten, n0 = nogNietN, g0 = gebouwdN, echt = uit, regels = [];
    uit = function (t) { regels.push(t); };
    nogNiet('[proef] een controle faalt', function (check) { check('nog niet', false); });
    nogNiet('[proef] een uitzondering', function () { throw new Error('bestaat nog niet'); });
    const naVerwacht = fouten;
    nogNiet('[proef] slaagt al', function (check) { check('werkt', true); });
    const naOnverwacht = fouten;
    regel('[proef] gebouwd en kapot', function (check) { check('kapot', false); });
    const naKapot = fouten;
    uit = echt;
    fouten = f0; nogNietN = n0; gebouwdN = g0;
    const goed = naVerwacht === f0 && regels[0].indexOf('NOG NIET GEBOUWD') === 0 && regels[1].indexOf('bestaat nog niet') >= 0 &&
      naOnverwacht === f0 + 1 && regels[2].indexOf('FAIL') === 0 && naKapot === f0 + 2;
    uit((goed ? 'PASS' : 'FAIL') + '  engine-orakel: wat nog niet gebouwd is moet falen, en slaagt het toch, dan faalt de suite');
    if (!goed) fouten++;
  }

  const zet = function (S, k) {
    const m = E.legalMoves(S).find(function (x) { return E.moveKey(x) === k; });
    if (!m) throw new Error('testopzet: ' + k + ' is geen zet in ' + E.toFEN(S));
    return m;
  };
  const speel = function (S, zetten) { for (const k of zetten) E.makeMove(S, zet(S, k)); return S; };
  /* een rustige zet die 95 minder scoort dan de beste en niets verliest */
  const STIL_FEN = 'r2qkb1r/ppp1bppp/B1bp1n2/4p3/4P3/5P1N/PPPPQ1PP/R1B2K1R w kq - 1 10', STIL_ZET = 'a6b5';
  /* een regel uit de voorraad, die de tool met de vijf toetsen van checkPieceTask bij 300.000 knopen controleerde */
  const STUK_GOED = 'r1b1kb1r/pppp1pp1/4pq1p/4N3/1n1P4/P1n1B3/1PPQPPPP/1R2KB1R w|stuk|b2c3,d2c3';
  /* een middenspel buiten het boek waarin een zoektocht op tijd een andere zet kiest dan het knoopbudget */
  const SUPER_FEN = 'r1bq1k1r/p1p3pp/2p1pp2/4p3/1bNP2n1/5N2/PPP2PPP/R1BQ1RK1 w - - 0 11';
  /* een vaste reeks toevalsgetallen, zodat een steekproef elke keer dezelfde is */
  const vast = function (seed) {
    return function () {
      seed = (seed + 0x6D2B79F5) >>> 0;
      let t = seed;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  /* goedkoop vooraf: houdt think zich aan een knoopbudget? Zonder dat zou een
     blok hieronder minutenlang zoeken voordat het faalt. */
  /* een stelling die geen andere test doorzoekt: zonder budget kost diepte 4
     hier zo'n 20.000 knopen. Een keer meten: daarna staat de stelling in de
     tabel en is een tweede zoektocht goedkoop, met of zonder budget. */
  let budgetMeting = null;
  const knoopbudget = function (check) {
    if (!budgetMeting) {
      const S = E.parseFEN('r1bqk2r/pp2bppp/2n1pn2/2pp4/3P4/2PBPN2/PP1N1PPP/R1BQK2R w KQkq - 0 7');
      budgetMeting = E.think(S, 20000, 4, { nodes: 2000 });
    }
    return check('think houdt zich aan een knoopbudget (2000 gevraagd, ' + budgetMeting.nodes + ' gezocht)', budgetMeting.nodes <= 2000 + 256);
  };

  /* ---------- 5.2: geen aftrekaanval van het stuk dat zelf zet ---------- */

  regel('[5.2] een stuk dat langs zijn eigen lijn gaat, maakt geen aftrekaanval; d4xe5 wel', function (check) {
    const S = E.parseFEN('r1bq1rk1/pppp1ppp/2Bb3n/4p3/3PP3/4BN2/PPP2PPP/RN1QK2R w KQ - 1 7');
    for (const k of ['e3d2', 'e3c1']) {
      const info = E.patternsAfterMove(S, zet(S, k));
      check(k + ' is geen aftrekaanval', info.discovered.length === 0 && !E.patternMatches(S, zet(S, k), 'aftrek', info));
    }
    const d = E.patternsAfterMove(S, zet(S, 'd4e5')).discovered;
    check('d4xe5 wel: de dame op d1 valt de loper op d6 aan',
      d.some(function (x) { return E.alg(x.from) === 'd1' && E.alg(x.target) === 'd6'; }));
  });

  /* ---------- 5.4: het blunderalarm ziet mat in één ---------- */

  regel('[5.4] het blunderalarm ziet een zet die mat in één toelaat (1.f3 e5 2.g4)', function (check) {
    const S = speel(E.newGame(), ['f2f3', 'e7e5']);
    const r = E.blunderCheck(S, zet(S, 'g2g4'));
    check('2.g4 geeft alarm', !!r);
    check('het alarm zegt dat het mat is', !!r && r.mate === true);
    check('met Dh4 als de zet van Turbo', !!r && !!r.punish && E.moveKey(r.punish) === 'd8h4');
    check('2.d4 geeft geen alarm', E.blunderCheck(S, zet(S, 'd2d4')) === null);
  });

  /* het verlies telt tegen het materiaal dat nu op het bord staat, vanaf
     anderhalf punt; een kans die het kind laat liggen, is geen gevaar. */
  regel('[5.4] het alarm meet tegen het bord nu en vanaf 1,5 punt: een gemiste kans is geen gevaar', function (check) {
    const S = E.parseFEN('rnbqkb1r/pppp1ppp/8/4n3/8/5N2/PPPPPPPP/RNBQKB1R w KQkq - 0 3');
    check('a2-a3 laat het vrije paard op e5 staan maar verliest niets: geen alarm', E.blunderCheck(S, zet(S, 'a2a3')) === null);
    const T = speel(E.newGame(), ['e2e4', 'e7e5', 'g1f3', 'b8c6']);
    const r = E.blunderCheck(T, zet(T, 'f3e5'));
    check('3.Pxe5 geeft een paard voor een pion: alarm, verlies 220', !!r && r.loss === 220 && !r.mate);
    check('met Pc6xe5 als de zet van Turbo die het verlies begint', !!r && !!r.take && E.moveKey(r.take) === 'c6e5');
    const U = E.parseFEN('6k1/2p5/3b4/8/8/8/5PPP/3R2K1 w - - 0 1');
    const k = E.blunderCheck(U, zet(U, 'd1d6'));
    check('Txd6 geeft een toren voor een loper (170): alarm', !!k && k.loss === 170);
    check('met c7xd6 als de zet van Turbo die het verlies begint', !!k && !!k.take && E.moveKey(k.take) === 'c7d6');
    /* de lijn: na 4.f3?? is Dh4+ Turbo's beste zet, maar die slaat niets */
    const W = speel(E.newGame(), ['g1h3', 'e7e6', 'e2e3', 'b8a6', 'f1c4', 'd7d5']);
    const f = E.blunderCheck(W, zet(W, 'f2f3'));
    check('4.f3 laat de loper op c4 staan: alarm, verlies 330', !!f && f.loss === 330);
    check('Turbo\'s beste zet is Dh4+ (' + (f && f.punish ? E.moveKey(f.punish) : '-') + ')', !!f && !!f.punish && E.moveKey(f.punish) === 'd8h4');
    check('de zet die het verlies begint slaat: d5xc4 (' + (f && f.take ? E.moveKey(f.take) : '-') + ')', !!f && !!f.take && E.moveKey(f.take) === 'd5c4');
    const V = speel(E.newGame(), ['e2e4', 'd7d5']);
    check('2.a3 laat alleen een pion hangen (100): geen alarm', E.blunderCheck(V, zet(V, 'a2a3')) === null);
    const fen = E.toFEN(T);
    E.blunderCheck(T, zet(T, 'f3e5'));
    check('de stand blijft onaangeroerd', E.toFEN(T) === fen);
  });

  /* ---------- 5.4 en 5.8: geen waarschuwing en geen moment als elke zet even veel kost ---------- */

  regel('[5.4] het alarm alleen als een andere zet minstens een pion minder kost', function (check) {
    /* Pf3+ valt koning en dame aan: elke zet kost de dame */
    const V = E.parseFEN('7k/8/8/8/8/5n2/3Q4/6K1 w - - 0 1');
    check('een vork: geen alarm op een koningszet', E.legalMoves(V).every(function (m) { return E.blunderCheck(V, m) === null; }));
    const W = E.parseFEN('6k1/8/8/8/2R5/8/6PP/r6K w - - 0 1');
    check('de enige zet: geen alarm', E.legalMoves(W).length === 1 && E.blunderCheck(W, E.legalMoves(W)[0]) === null);
    const M = E.parseFEN('7r/8/8/8/7P/8/2k5/K7 w - - 0 1');
    check('elke zet laat mat toe: geen alarm', E.legalMoves(M).every(function (m) { return E.blunderCheck(M, m) === null; }));
    const T = speel(E.newGame(), ['e2e4', 'e7e5', 'g1f3', 'b8c6']);
    const r = E.blunderCheck(T, zet(T, 'f3e5'));
    check('een andere zet is een pion beter: het alarm blijft, zonder "kost minder"', !!r && r.anyway === false);
    /* Kh1 en Kg2 laten de dame vallen voor niets, Kf1 dekt haar */
    const K = E.parseFEN('7k/8/8/8/8/5n2/8/4Q1K1 w - - 0 1');
    const h = E.blunderCheck(K, zet(K, 'g1h1'));
    check('alles kost iets, een andere zet minder: het alarm blijft met "kost minder"', !!h && h.anyway === true && E.blunderCheck(K, zet(K, 'g1f1')) === null);
  });

  /* Turbo's beste zet slaat niets: de slag die het verlies begint is de grootste van zijn slagen */
  /* de dame op a1 staat in de lijn van de toren op a8; de koningen lopen heen en weer. Na 1... Kg8 2. Kh2 Kf8 3. Kg1 Kg8
     4. Kh2 Kf8 zet 5. Kg1 de stelling voor de derde keer neer: dan is het meteen remise, en kost de dame niets. Een zet
     eerder staat 4. Kh2 geen stelling voor de derde keer neer, en laat hij de dame echt staan */
  regel('[5.4] het alarm kent remise door herhaling: geen alarm voor een zet die een stelling voor de derde keer neerzet, wel voor een zet eerder die de dame laat staan', function (check) {
    const FEN = 'r4k2/8/8/8/8/8/8/Q5K1 b - - 0 1';
    const S = speel(E.parseFEN(FEN), ['f8g8', 'g1h2', 'g8f8', 'h2g1', 'f8g8', 'g1h2', 'g8f8']);
    const remise = zet(S, 'h2g1');
    E.makeMove(S, remise);
    const st = E.gameEnd(S);
    E.unmakeMove(S);
    check('testopzet: na 5. Kg1 is het remise door herhaling (' + JSON.stringify(st) + ')', st.over && st.result === 'd' && st.reason === 'herhaling');
    check('geen alarm voor 5. Kg1', E.blunderCheck(S, remise) === null);
    const T = speel(E.parseFEN(FEN), ['f8g8', 'g1h2', 'g8f8', 'h2g1', 'f8g8']);
    const bl = E.blunderCheck(T, zet(T, 'g1h2'));
    check('wel alarm voor 4. Kh2: de toren pakt de dame (' + (bl && E.moveKey(bl.take || {})) + ')', !!bl && bl.points >= 9 && !!bl.take && E.moveKey(bl.take) === 'a8a1');
  });

  regel('[5.4] het alarm noemt van twee slagen die winnen de grootste', function (check) {
    const S = E.parseFEN('6k1/1b6/8/8/8/2n2N2/R7/6K1 b - - 0 1');
    const t = E.lossStart(S, zet(S, 'g8f7'));
    check('Pxa2, de toren (' + (t && E.moveKey(t)) + ')', !!t && E.moveKey(t) === 'c3a2');
  });

  /* Red je stuk: een regel van de voorraad noemt ook de zetten die het stuk ook redden ("<zet>:<punten>:<antwoord>") */
  regel('[5.5] Red je stuk: een regel kan de zetten noemen die het stuk ook redden, en alleen een Red je stuk-regel', function (check) {
    const t = E.trucTask('1rbqr1k1/pppn1ppp/4p3/2npP1b1/3N1Q1P/3P1N2/PPP2PP1/R3KB1R w|stuk|f3g5|f4g3:300:f3g5,f4h2:50:f3g5');
    check('twee zetten die ook goed zijn', !!t && t.ook.length === 2 && E.moveKey(t.ook[0].m) === 'f4g3' && t.ook[0].n === 300 && E.moveKey(t.ook[0].ans) === 'f3g5' && t.ook[1].n === 50);
    check('zonder vierde veld: geen', E.trucTask('1rbqr1k1/pppn1ppp/4p3/2npP1b1/3N1Q1P/3P1N2/PPP2PP1/R3KB1R w|stuk|f3g5').ook.length === 0);
    check('een zet die er niet is: de regel telt niet', E.trucTask('1rbqr1k1/pppn1ppp/4p3/2npP1b1/3N1Q1P/3P1N2/PPP2PP1/R3KB1R w|stuk|f3g5|a1a8:300:f3g5') === null);
    check('een vierde veld bij een vork: de regel telt niet', E.trucTask('6k1/8/8/8/8/8/8/R5K1 w|vork|a1a8|a1a2:1:a1a8') === null);
  });
  /* wat de voorraad ook goed rekent: nooit een antwoord, altijd een echte redding, geen mat in een erna */
  regel('[5.5] Red je stuk: een zet die ook goed is, is geen antwoord, redt het stuk echt en laat geen mat in een toe', function (check) {
    if (!check('er is een voorraad STUK_POOL', typeof STUK_POOL !== 'undefined' && STUK_POOL.length > 0)) return;
    let ook = 0;
    for (const r of STUK_POOL) {
      const t = E.trucTask(r);
      if (!check('te lezen: ' + r.slice(0, 40), !!t)) continue;
      for (const o of t.ook) {
        ook++;
        const k = E.saveKind(t.S, o.m, t.hang.sq).kind;
        E.makeMove(t.S, o.m); const mat = !!E.mateReply(t.S); E.unmakeMove(t.S);
        if (t.answers.some(function (a) { return E.moveKey(a.m) === E.moveKey(o.m); }) || k === 'anders' || k === 'ruil' || mat)
          check(r.slice(0, 40) + ' ' + E.moveKey(o.m) + ' (' + k + (mat ? ', mat' : '') + ')', false);
      }
    }
    check('testopzet: de voorraad heeft zulke zetten (' + ook + ')', ook >= 50);
    const S = E.parseFEN('1rbqr1k1/pppn1ppp/4p3/2npP1b1/3N1Q1P/3P1N2/PPP2PP1/R3KB1R w - - 0 1'), l = E.lineAfter(S, zet(S, 'f3g5'), E.CHECK_NODES);
    check('de lijn telt ook in punten van de tabel (' + l.punten + ')', typeof l.punten === 'number' && l.punten % 100 === 0);
  });

  /* een redding is ook goed als een diepe maat zegt dat ze geen pion kost; een tegenaanval of schaak laat het stuk
     aangevallen staan, en dan moeten beide maten het zeggen */
  regel('[5.5] Red je stuk: een redding is ook goed als een maat geen verlies van een pion ziet; een tegenaanval of schaak als beide dat zeggen', function (check) {
    if (!check('er is een regel', typeof E.ookMag === 'function')) return;
    check('weggezet, lijn -100 en zoektocht -50: goed', E.ookMag('weg', -100, -50) === true);
    check('weggezet, beide -100: niet goed', E.ookMag('weg', -100, -100) === false);
    check('weggezet, beide precies -90: goed', E.ookMag('gedekt', -90, -90) === true);
    check('tegenaanval, lijn -100 en zoektocht -50: niet goed', E.ookMag('tegenaanval', -100, -50) === false);
    check('tegenaanval, beide -80: goed', E.ookMag('tegenaanval', -80, -80) === true);
    check('schaak, zoektocht -95: niet goed', E.ookMag('schaak', 0, -95) === false);
  });

  /* met een zoektocht van 600.000 posities en een lijn van zes halve zetten verliezen deze reddingen later een pion
     of meer, dus ze zijn niet ook goed */
  regel('[5.5] Red je stuk: reddingen die later toch verliezen, staan niet bij de zetten die ook goed zijn', function (check) {
    if (!check('er is een voorraad STUK_POOL', typeof STUK_POOL !== 'undefined' && STUK_POOL.length > 0)) return;
    for (const [bord, k] of [['1r1qkb1r/1pp2pp1/p1np3p/3np3/3Pb3/3QBN2/PPPKPPPP/2R2B1R w', 'd3a3'], ['r2qkb1r/ppp2ppp/3p1n2/4p3/3nPB2/2N4b/PPP2PPP/R2QKBR1 w', 'f1b5'],
      ['r2qkb1r/ppp1nppp/2np4/4N3/2b2BP1/3PP3/PPP2P1P/R2QKB1R w', 'd1f3'], ['r1b1kb1r/ppp1npp1/2n3qp/4p3/2N1P3/2QPp2N/PPP1BPPP/R4RK1 w', 'g2g4'],
      ['r1b1kb1r/ppp2ppp/2nqp3/3p4/3Pn3/2Q1BN2/PPP1PPPP/2KR1BNR w', 'c3a3'], ['r2qkb1r/pppb1ppp/n2pp3/8/3PN3/4nN2/PPP1PPPP/R2QKB1R w', 'd1d3'],
      ['2k1r2r/1ppb1ppp/p2bp1qn/1B1pn1B1/3P4/2N2N2/PPP2PPP/R2Q1K1R w', 'b5e2'], ['2k1r2r/1ppb1ppp/p2bp1qn/1B1pn1B1/3P4/2N2N2/PPP2PPP/R2Q1K1R w', 'b5a4'],
      ['r1b2rk1/pppnqppp/4p3/3p4/1b1PnN2/1BN1P3/PPPQ1PPP/R1B1K2R w', 'd2d1'], ['r1bqkb1r/ppp2ppp/2np4/1N2p3/3P4/4n2N/PPP1PPPP/R2QKB1R w', 'd1d3'],
      /* een pion verloren volgens beide maten (-120 en -170), en twee tegenaanvallen waarna het paard nog te pakken is */
      ['r2qk2r/ppp2ppp/2np1n2/8/1b1Pp1b1/2N1P3/PPPBQPPP/2R1KBNR w', 'g1f3'], ['1r2k1nr/ppp1pp1N/4q1p1/8/4n3/N4Q2/PPPP1PPP/R1B2K1R w', 'f3e3'],
      ['1r2k1nr/ppp1pp1N/4q1p1/8/4n3/N4Q2/PPPP1PPP/R1B2K1R w', 'f3f4']]) {
      const r = STUK_POOL.find(function (x) { return x.indexOf(bord + '|') === 0; });
      if (!check(bord + ': staat in de voorraad', !!r)) continue;
      const t = E.trucTask(r);
      check(bord + ' ' + k + ': niet ook goed', !!t && !t.ook.some(function (o) { return E.moveKey(o.m) === k; }));
    }
    const S = E.parseFEN('6k1/8/8/3n4/8/8/8/3R2K1 w - - 0 1'), voor = E.toFEN(S), l = E.lijnDiep(S, zet(S, 'd1d5'), 5000, 6);
    check('een lange lijn: Txd5 wint een paard (' + JSON.stringify(l) + ')', l.punten === 300 && l.material === 320 && E.toFEN(S) === voor);
  });

  /* en passant naast een gewone slag op dezelfde pion: de slag die wint telt */
  regel('[5.5] met winst slaan: kan een pion ook en passant geslagen worden, dan telt de slag die het meest wint', function (check) {
    const w = E.winnableCaptures(E.parseFEN('4k3/8/4p3/3pP3/8/2N5/8/4K3 w - d6 0 1'));
    const d5 = w.find(function (x) { return E.alg(x.sq) === 'd5'; });
    check('de pion op d5 met e5xd6 en passant, niet met het paard (' + JSON.stringify(d5) + ')', !!d5 && d5.gain === 100 && d5.move.flags === 'e');
  });
  /* "na het terugslaan" alleen als het kind op dat veld terugsloeg, niet bij een slag ergens anders */
  regel('[5.8] sleutelmoment: een slag ergens anders is geen terugslaan', function (check) {
    const k = E.keyMoment(speel(E.parseFEN('6k1/p7/b7/8/8/8/2P5/R2Q2K1 w - - 0 1'), ['d1d3', 'a6d3', 'a1a7']));
    check('Dd3, Lxd3, Txa7: niet teruggeslagen (' + JSON.stringify(k) + ')', !!k && k.kind === 'slag' && k.used === true && k.terug === false);
  });
  /* de punten van een redding die ook goed is, zijn een getal */
  regel('[5.5] Red je stuk: een vierde veld met punten die geen getal zijn, telt niet', function (check) {
    check('punten "x": de regel telt niet', E.trucTask('1rbqr1k1/pppn1ppp/4p3/2npP1b1/3N1Q1P/3P1N2/PPP2PP1/R3KB1R w|stuk|f3g5|f4g3:x:f3g5') === null);
  });

  /* het alarm komt voor de zet op het bord staat: met een grens aan posities wacht het kind nooit lang; is de grens op,
     dan geen alarm voor die zet */
  regel('[5.4] het alarm kijkt naar hoogstens ALARM_NODES posities, en is de grens op, dan is er geen alarm', function (check) {
    if (!check('er is een grens', typeof E.ALARM_NODES === 'number' && E.ALARM_NODES > 0)) return;
    const S = E.parseFEN('1nb1kb1r/r2p3p/5p1n/pP2pPp1/PPpPq2P/N5P1/1B2N2R/1R1QKB2 w - - 0 1'), m = zet(S, 'h2h1');
    check('zonder grens: het alarm', !!E.blunderCheck(S, m));
    const n0 = E.nodesSearched(), r = E.blunderCheck(S, m, E.ALARM_NODES), n = E.nodesSearched() - n0;
    check('met de grens: geen alarm', r === null);
    check('en hoogstens de grens en wat de laatste stap nog telt (' + n + ')', n <= E.ALARM_NODES * 1.1);
    check('de stand blijft onaangeroerd', E.toFEN(S) === '1nb1kb1r/r2p3p/5p1n/pP2pPp1/PPpPq2P/N5P1/1B2N2R/1R1QKB2 w - - 0 1');
    const T = speel(E.newGame(), ['e2e4', 'e7e5', 'g1f3', 'b8c6']);
    check('een gewone fout: het alarm blijft met de grens', !!E.blunderCheck(T, zet(T, 'f3e5'), E.ALARM_NODES));
    check('en daarna zoekt de engine weer zonder grens', E.rootScores(S, 2).length > 0 && !!E.blunderCheck(S, m));
  });

  /* het alarm: remise is geen betere zet, mat wel; en "kost minder" alleen als echt elke zet iets kost */
  regel('[5.4] het alarm: een zet die pat geeft telt niet als beter, een zet die mat geeft wel', function (check) {
    const P = E.parseFEN('8/8/1P6/8/8/2p1K3/2nQ4/k7 w - - 0 1');
    check('testopzet: een andere zet geeft pat', E.legalMoves(P).some(function (x) { E.makeMove(P, x); const st = E.gameStatus(P); E.unmakeMove(P); return st.over && st.reason !== 'mat'; }));
    check('Ke3-d3: alleen pat zou beter zijn, dus geen alarm', E.blunderCheck(P, zet(P, 'e3d3')) === null);
    const M = E.parseFEN('7r/8/8/6n1/5R2/3p1Q2/6p1/5K1k w - - 0 1');
    check('testopzet: een andere zet geeft mat', E.legalMoves(M).some(function (x) { E.makeMove(M, x); const st = E.gameStatus(M); E.unmakeMove(M); return st.reason === 'mat'; }));
    const r = E.blunderCheck(M, zet(M, 'f1e1'));
    check('Kf1-e1: mat is beter, dus het alarm (' + JSON.stringify(r && r.loss) + ')', !!r && r.anyway === false);
  });
  regel('[5.4] het alarm: "kost minder" niet als een latere zet niets kost, ook al kost de eerste betere zet wel iets', function (check) {
    const S = E.parseFEN('2Q4r/5k1q/8/p3Pppp/PbPP3P/4n3/RP1NK1P1/2B2BNR w - - 4 31');
    const r = E.blunderCheck(S, zet(S, 'h1h2'));
    check('het alarm, zonder "kost minder" (' + JSON.stringify(r && { loss: r.loss, anyway: r.anyway }) + ')', !!r && r.anyway === false);
  });

  /* punten uit de tabel van de kinderen, ook op een veld en bij een goede of gemiste slag */
  regel('[5.8] de punten van een slag komen uit de tabel: een loper is 3, ook als de engine 3,3 rekent', function (check) {
    const S = E.parseFEN('6k1/8/8/3b4/8/2N5/8/6K1 w - - 0 1');
    check('de ruil op d5 in de tabel (' + E.seeSquare(S, E.sqFromAlg('d5'), E.TABEL) + ')', E.seeSquare(S, E.sqFromAlg('d5'), E.TABEL) === 300);
    const g = E.moveMoment(S, zet(S, 'c3d5'));
    check('Pxd5 wint 3 punten (' + JSON.stringify(g) + ')', !!g && g.kind === 'goed' && g.winst === 300 && g.piece === 'loper');
    const T = E.parseFEN('6k1/8/8/3b4/8/2N5/7P/6K1 w - - 0 1');
    const m = E.moveMoment(T, zet(T, 'h2h3'));
    check('h3 laat 3 punten liggen (' + JSON.stringify(m) + ')', !!m && m.kind === 'gemist' && m.winst === 300);
  });
  /* "je pakte mijn {stuk}" alleen als Turbo niet terugpakt */
  regel('[5.8] sleutelmoment: een goede slag die Turbo terugpakt noemt geen stuk', function (check) {
    const S = E.parseFEN('6k1/8/4p3/3q4/8/2N5/8/6K1 w - - 0 1');
    const g = E.moveMoment(S, zet(S, 'c3d5'));
    check('Pxd5 exd5: goed, 6 punten, geen stuk (' + JSON.stringify(g) + ')', !!g && g.kind === 'goed' && g.winst === 600 && g.piece === null);
  });
  /* een straf die slaat is alleen "een slag" als de winst op dat veld ligt */
  regel('[5.8] sleutelmoment: een straf die slaat maar elders wint is een truc, geen slag', function (check) {
    const S = E.parseFEN('2r4k/8/3P4/p4p1p/PbP3pP/R7/1PKNB1PR/2B3N1 w - - 7 41');
    const k = E.moveMoment(S, zet(S, 'e2f3'));
    check('Le2-f3, Lxa3 (' + JSON.stringify(k) + ')', !!k && k.kind === 'truc' && k.punish === 'b4a3');
  });
  /* "gemist" niet als het kind dat stuk zelf sloeg, ook als een ander stuk het beter had kunnen slaan */
  regel('[5.8] sleutelmoment: wie de toren zelf slaat, heeft hem niet gemist', function (check) {
    const S = E.parseFEN('6k1/8/1p6/2r5/3P4/8/8/2R3K1 w - - 0 1');
    check('testopzet: d4xc5 wint de toren', E.winnableCaptures(S).some(function (x) { return E.alg(x.sq) === 'c5' && x.gain >= 300; }));
    const k = E.moveMoment(S, zet(S, 'c1c5'));
    check('Txc5 bxc5: geen "gemist" (' + JSON.stringify(k) + ')', !k || k.kind !== 'gemist');
  });
  /* een stuk dat hing is ook gebruikt als Turbo het met een ander stuk sloeg dan de straf */
  regel('[5.8] sleutelmoment: een stuk dat hing is gebruikt als Turbo het op dat veld sloeg, ook met een ander stuk', function (check) {
    const S = speel(E.newGame(), ['e2e4', 'd7d5', 'e4d5', 'd8d5']);
    const k = E.chooseMoment([{ kind: 'hang', loss: 100, ply: 2, moveNo: 2, sq: 'd5', punish: 'g8f6' }], S);
    check('Dxd5 op het veld van het stuk: gebruikt (' + JSON.stringify(k) + ')', !!k && k.used === true);
  });

  /* Turbo's beste antwoord is zelf een slag: dan begint het verlies met die slag, ook als een andere slag meer wint */
  regel('[5.4] is Turbo\'s beste antwoord een slag, dan begint het verlies daar, ook als een andere slag meer wint', function (check) {
    const S = E.parseFEN('6k1/1b6/8/8/8/2n2N2/R7/6K1 b - - 0 1');
    const t = E.lossStart(S, zet(S, 'b7f3'));
    check('Lxf3, niet Pxa2 (' + (t && E.moveKey(t)) + ')', !!t && E.moveKey(t) === 'b7f3');
  });

  /* een promotie heet "..., promotie": zonder uitroepteken, zodat een zin die op de zetnaam eindigt een gewone punt krijgt */
  regel('[5.5] een promotie heet "Pion b7 → a8, slaat toren, promotie", zonder uitroepteken', function (check) {
    const S = E.parseFEN('r6k/1P6/8/8/8/8/8/6K1 w - - 0 1');
    const n = E.moveNameNL(S, zet(S, 'b7a8q'));
    check('de naam (' + n + ')', n === 'Pion b7 → a8, slaat toren, promotie');
  });

  /* en passant is ook een slag die wint: de pion op d5 is gratis; wordt de slag teruggepakt, dan is hij geen winst */
  regel('[5.5] met winst slaan telt en passant mee: gratis is een doel, teruggepakt niet', function (check) {
    const vrij = E.winnableCaptures(E.parseFEN('4k3/8/8/n2pP3/8/8/8/R3K3 w - d6 0 1'));
    const d5 = vrij.find(function (x) { return x.sq === E.sqFromAlg('d5'); });
    check('de pion op d5, met e5xd6 en passant, 1 pion winst (' + JSON.stringify(d5) + ')', !!d5 && d5.gain === 100 && d5.move.flags === 'e' && E.moveKey(d5.move) === 'e5d6');
    const terug = E.winnableCaptures(E.parseFEN('r1bq1rk1/ppp1bppp/2n1pn2/3pP3/3P4/3B1N2/PPPN1PPP/R1BQK2R w KQ d6 0 1'));
    check('teruggepakt: d5 is geen doel, f6 wel (' + terug.map(function (x) { return E.alg(x.sq); }).join(',') + ')',
      !terug.some(function (x) { return x.sq === E.sqFromAlg('d5'); }) && terug.some(function (x) { return x.sq === E.sqFromAlg('f6'); }));
  });

  regel('[5.4] de punten die een kind leest komen uit de tabel van de kinderen', function (check) {
    for (const g of [['twee lopers voor een toren', '3r2k1/3r1ppp/8/8/8/8/2B2PPP/5BK1 w - - 0 1', 'f1d3', 100],
      ['een toren voor een loper', '6k1/2p5/3b4/8/8/8/5PPP/3R2K1 w - - 0 1', 'd1d6', 200],
      ['een toren voor een paard', '6k1/2p5/3n4/8/8/8/5PPP/3R2K1 w - - 0 1', 'd1d6', 200],
      ['een dame voor een toren', '6k1/2p5/3r4/8/8/8/5PPP/3Q2K1 w - - 0 1', 'd1d6', 400],
      ['een paard voor een pion', 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', 'f3e5', 200]]) {
      const S = E.parseFEN(g[1]), b = E.blunderCheck(S, zet(S, g[2]));
      check(g[0] + ': ' + (g[3] / 100) + ' (' + (b && b.points) + ')', !!b && b.points === g[3]);
    }
  });

  regel('[5.8] sleutelmoment: geen moment voor een zet als elke zet even veel kost', function (check) {
    const A = E.parseFEN('r7/1ppk4/6Pp/8/1p2p1R1/PP2Kq2/2P5/8 w - - 0 1');
    check('Ke3-d4: de toren is met elke zet weg', E.moveMoment(A, zet(A, 'e3d4')) === null);
    const B = E.parseFEN('rnb2b1r/p1p1k1pp/1p2p2n/3p1Bq1/7N/N3PQ2/PPPP1P1P/R1B1K2R w KQ - 0 1');
    check('Lf5xe6: de loper is toch weg', E.moveMoment(B, zet(B, 'f5e6')) === null);
  });

  regel('[5.8] sleutelmoment: een slag die op zijn eigen veld wint is een slag, geen truc', function (check) {
    /* Dd1-d3: Lxd3 cxd3 kost de dame voor een loper */
    const S = E.parseFEN('6k1/8/b7/8/8/8/2P5/3Q2K1 w - - 0 1');
    const k = E.moveMoment(S, zet(S, 'd1d3'));
    check('een slag met de loper (' + JSON.stringify(k) + ')', !!k && k.kind === 'slag' && k.by === 'loper' && k.piece === 'dame' && k.sq === 'd3' && k.verlies === 600);
  });

  regel('[5.8] sleutelmoment: een stuk dat zelf naar een onbeschermd veld ging', function (check) {
    const S = speel(E.newGame(), ['e2e4', 'e7e5', 'g1f3', 'd7d6']);
    const k = E.moveMoment(S, zet(S, 'f3g5'));
    check('Pg5: het paard zelf (' + JSON.stringify(k) + ')', !!k && k.kind === 'hang' && k.self === true && k.piece === 'paard' && k.sq === 'g5');
  });

  regel('[5.8] sleutelmoment: een verlies dat Turbo gebruikte gaat voor een groter verlies dat hij liet liggen', function (check) {
    /* 2.La6? Pc6 (de loper blijft staan), 4.Pg5? Dxg5 (het paard gaat) */
    const S = speel(E.newGame(), ['e2e4', 'e7e5', 'f1a6', 'b8c6', 'g1f3', 'd7d6', 'f3g5', 'd8g5']);
    const ms = [{ kind: 'hang', loss: 330, ply: 2, moveNo: 2, sq: 'a6', punish: 'b7a6' }, { kind: 'hang', loss: 320, ply: 6, moveNo: 4, sq: 'g5', punish: 'd8g5' }];
    const k = E.chooseMoment(ms, S);
    check('zet 4, gebruikt (' + JSON.stringify(k) + ')', !!k && k.moveNo === 4 && k.used === true);
    const alleenGemist = E.chooseMoment([ms[0]], S);
    check('alleen de loper: gekozen, maar niet gebruikt', !!alleenGemist && alleenGemist.moveNo === 2 && alleenGemist.used === false);
  });

  regel('[5.8] sleutelmoment: van wat Turbo liet liggen eerst een mat, dan het grootste verlies; een verlies voor een goede zet; de grootste winst', function (check) {
    const S = speel(E.newGame(), ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'b1c3', 'g8f6']);
    const kies = function (ms) { const k = E.chooseMoment(ms.map(function (x, i) { return Object.assign({ ply: 2 * i, moveNo: i + 1, sq: 'h8', punish: 'h8h8' }, x); }), S); return k && k.moveNo; };
    check('mat gaat voor een groot verlies', kies([{ kind: 'hang', loss: 900 }, { kind: 'mat', loss: E.MATE }]) === 2);
    check('het grootste verlies', kies([{ kind: 'hang', loss: 300 }, { kind: 'hang', loss: 500 }]) === 2);
    check('een verlies gaat voor een goede zet', kies([{ kind: 'goed', gain: 900 }, { kind: 'hang', loss: 300 }]) === 2);
    check('van twee goede zetten de grootste winst', kies([{ kind: 'goed', gain: 300 }, { kind: 'goed', gain: 500 }]) === 2);
  });

  /* wat Turbo echt deed gaat voor wat hij had kunnen doen: eerst een verlies dat hij gebruikte (het grootste), dan een mat
     die hij liet liggen, dan een verlies dat hij liet liggen, dan een goede zet */
  regel('[5.8] sleutelmoment: de volgorde: een gebruikt verlies, een gemiste mat, een gemist verlies, een goede zet', function (check) {
    /* na elke zet van wit speelt zwart de zet in ANTWOORD; een moment is gebruikt als zijn straf die zet is */
    const S = speel(E.newGame(), ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'b1c3', 'g8f6']);
    const ANTWOORD = ['e7e5', 'b8c6', 'f8c5', 'g8f6'];
    const kies = function (ms) {
      const k = E.chooseMoment(ms.map(function (x, i) { return Object.assign({ ply: 2 * i, moveNo: i + 1, sq: 'h8', punish: x.gebruikt ? ANTWOORD[i] : 'h8h8' }, x); }), S);
      return k && k.moveNo;
    };
    check('een gebruikt verlies gaat voor een gemiste mat', kies([{ kind: 'mat', loss: E.MATE }, { kind: 'hang', loss: 300, gebruikt: true }]) === 2);
    check('een gemiste mat gaat voor een groter gemist verlies', kies([{ kind: 'hang', loss: 900 }, { kind: 'mat', loss: E.MATE }]) === 2);
    check('een gemist verlies gaat voor een goede zet', kies([{ kind: 'goed', gain: 900 }, { kind: 'hang', loss: 300 }]) === 2);
    check('van de gebruikte verliezen het grootste, ook als een gemist verlies groter is',
      kies([{ kind: 'hang', loss: 300, gebruikt: true }, { kind: 'hang', loss: 900 }, { kind: 'hang', loss: 500, gebruikt: true }]) === 3);
    check('een mat die Turbo gaf, gaat voor elk ander gebruikt verlies', kies([{ kind: 'hang', loss: 900, gebruikt: true }, { kind: 'mat', loss: E.MATE, gebruikt: true }]) === 2);
  });

  /* een truc telt als gebruikt alleen als Turbo de zet van de truc speelde; slaat hij met een ander stuk, dan liet hij hem liggen */
  regel('[5.8] sleutelmoment: een truc is alleen gebruikt als Turbo de zet van de truc speelde', function (check) {
    const S = speel(E.newGame(), ['e2e4', 'd7d5', 'e4d5', 'd8d5']);
    const k = E.chooseMoment([{ kind: 'truc', truc: 'vork', loss: 300, ply: 2, moveNo: 2, sq: 'd5', punish: 'g8f6' }], S);
    check('Dxd5 slaat op het veld, maar is niet de truc: niet gebruikt (' + JSON.stringify(k) + ')', !!k && k.used === false);
    const j = E.chooseMoment([{ kind: 'truc', truc: 'vork', loss: 300, ply: 2, moveNo: 2, sq: 'd5', punish: 'd8d5' }], S);
    check('Dxd5 als de zet van de truc: gebruikt', !!j && j.used === true);
  });

  /* "na het terugslaan" alleen als het kind terugsloeg */
  regel('[5.8] sleutelmoment: bij een slag weet het moment of het kind terugsloeg', function (check) {
    const ja = E.keyMoment(speel(E.parseFEN('6k1/8/b7/8/8/8/2P5/3Q2K1 w - - 0 1'), ['d1d3', 'a6d3', 'c2d3']));
    check('Dd3, Lxd3, cxd3: teruggeslagen (' + JSON.stringify(ja) + ')', !!ja && ja.kind === 'slag' && ja.used === true && ja.terug === true);
    const nee = E.keyMoment(speel(E.parseFEN('6k1/8/b7/8/8/8/2P5/3Q2K1 w - - 0 1'), ['d1d3', 'a6d3', 'g1f2']));
    check('Dd3, Lxd3, Kf2: niet teruggeslagen (' + JSON.stringify(nee) + ')', !!nee && nee.kind === 'slag' && nee.used === true && nee.terug === false);
  });

  regel('[5.8] sleutelmoment: in een potje dat het kind won met mat is de matzet geen gemiste mat', function (check) {
    const S = speel(E.newGame(), ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7']);
    const k = E.keyMoment(S);
    check('geen moment over de matzet (' + JSON.stringify(k) + ')', !k || !(k.kind === 'gemist' && k.mateWith === 'h5f7') && k.moveNo !== 4);
  });

  regel('[5.8] sleutelmoment: alleen de zetten van wit tellen, en de app kan zijn eigen momenten meegeven', function (check) {
    /* zwart laat zijn dame staan en wit pakt haar: dat is het moment, geen zet van Turbo */
    const S = speel(E.newGame(), ['e2e4', 'e7e5', 'g1f3', 'd8g5', 'f3g5', 'f8e7']);
    const k = E.keyMoment(S);
    check('de dame van zet 3 (' + JSON.stringify(k) + ')', !!k && k.kind === 'goed' && k.moveNo === 3);
    let n = 0;
    const eigen = E.keyMoment(S, function (T, m) { n++; return E.moveMoment(T, m); });
    check('de eigen functie draait voor elke zet van wit', n === 3 && !!eigen && eigen.moveNo === 3);
  });

  regel('[5.8] sleutelmoment: gemist, met de grootste winst, en niet wat het kind wel pakte', function (check) {
    /* het kind kan mat zetten met Te8 maar speelt h3 */
    const M = E.parseFEN('6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1');
    const g = E.moveMoment(M, zet(M, 'h2h3'));
    check('een gemiste mat (' + JSON.stringify(g) + ')', !!g && g.kind === 'gemist' && g.mateWith === 'e1e8');
    /* een vrije toren en een vrij paard: het moment noemt de toren */
    const T = E.parseFEN('8/5ppp/4k3/6r1/1n6/8/3Q1PPP/6K1 w - - 0 1');
    const t = E.moveMoment(T, zet(T, 'h2h3'));
    check('de grootste van twee (' + JSON.stringify(t) + ')', !!t && t.kind === 'gemist' && t.piece === 'toren');
    const zelf = E.moveMoment(T, zet(T, 'd2g5'));
    check('het kind pakt de toren zelf: niets gemist (' + JSON.stringify(zelf) + ')', !zelf || zelf.kind !== 'gemist');
  });

  regel('[5.8] sleutelmoment: een vork op een veld waar Turbo het stuk gewoon pakt is geen goede zet', function (check) {
    /* Pc7+ vorkt koning en toren, maar de dame op d8 pakt het paard */
    const S = E.parseFEN('r2qk3/8/8/1N6/8/8/8/4K3 w - - 0 1');
    const k = E.moveMoment(S, zet(S, 'b5c7'));
    check('geen goede zet (' + JSON.stringify(k) + ')', !k || k.kind !== 'goed');
  });

  /* ---------- 5.3: veilig of valstrik, gecontroleerd bij het kiezen ---------- */

  /* de generator stelt ook een valstrik voor die mat in één toelaat, en de keuze houdt hem, ook als de matzet niets slaat */
  regel('[5.3] Veilig of valstrik: de generator geeft een valstrik met een stille matzet als straf (zaad 228)', function (check) {
    if (!knoopbudget(check)) return;
    const t = E.genSafeTask(true, vast(228));
    check('een valstrik met mat', !!t && t.trap === true && t.mate === true);
    if (!t || !t.mate) return;
    E.makeMove(t.S, t.move);
    const slag = E.isCapture(t.S, t.punish), mat = (function () { E.makeMove(t.S, t.punish); const st = E.gameStatus(t.S); E.unmakeMove(t.S); return st.reason === 'mat'; })();
    E.unmakeMove(t.S);
    check('de straf is mat en slaat niets (' + E.moveKey(t.punish) + ')', mat && !slag);
  });

  regel('[5.3] Veilig of valstrik: een "veilige" zet die een stuk verliest, wordt bij het kiezen afgekeurd', function (check) {
    /* Coach 3: na Dd3-c3 geeft Pf6-e4+ een vork op koning en dame */
    const S = E.parseFEN('r2qkb1r/pppb1ppp/4pn2/3p4/1n1P1B2/3QP3/PPPKNPPP/RN3B1R w kq - 2 7');
    const fen = E.toFEN(S);
    check('Dd3-c3 als "veilig": afgekeurd', E.checkSafeTask({ S: S, move: zet(S, 'd3c3'), trap: false }) === null);
    check('de stand blijft onaangeroerd', E.toFEN(S) === fen);
    const T = E.parseFEN('7k/8/8/8/7r/8/8/KQ6 w - - 0 1');
    const val = E.checkSafeTask({ S: T, move: zet(T, 'b1b4'), trap: true });
    check('Db1-b4 laat de dame hangen: als valstrik goed, met Txb4 als straf',
      !!val && !!val.punish && E.moveKey(val.punish) === 'h4b4');
    check('en als "veilig" afgekeurd', E.checkSafeTask({ S: T, move: zet(T, 'b1b4'), trap: false }) === null);
    const B = E.newGame();
    check('Pg1-f3 aan het begin: veilig', !!E.checkSafeTask({ S: B, move: zet(B, 'g1f3'), trap: false }));
    check('maar geen valstrik', E.checkSafeTask({ S: B, move: zet(B, 'g1f3'), trap: true }) === null);
  });

  regel('[5.3] Red je stuk: een redding die bij dieper kijken veel slechter is dan de beste, wordt bij het kiezen afgekeurd', function (check) {
    /* vandaag gemaakt door genPieceTask: c3b5 houdt alles, e4xd5 kost ruim 3 punten */
    const S = E.parseFEN('1r2k2r/ppp1n1bp/2nq1pp1/3pp1N1/4P3/2NP1Q2/PP1P1PPP/1RB3KR w k - 0 12');
    const fen = E.toFEN(S);
    const taak = function (zetten) {
      return { S: S, type: 'stuk', hang: E.threatDetails(S)[0], answers: zetten.map(function (k) { return { m: zet(S, k), info: null }; }) };
    };
    check('met e4xd5 als redding: afgekeurd', E.checkPieceTask(taak(['c3b5', 'e4d5'])) === null);
    /* alleen de materiaaltoets keurt hem af: langs twee halve zetten kost hij een pion, al wint een langere lijn er een */
    check('met alleen Pc3-b5: afgekeurd', E.checkPieceTask(taak(['c3b5'])) === null);
    check('de stand blijft onaangeroerd', E.toFEN(S) === fen);
    const t = E.trucTask(STUK_GOED);
    check(STUK_GOED + ': staat in de voorraad', typeof STUK_POOL !== 'undefined' && STUK_POOL.some(function (r) { return r.split('|').slice(0, 3).join('|') === STUK_GOED; }));
    check(STUK_GOED + ': goed', !!t && !!E.checkPieceTask(t));
    check('dezelfde stand zonder redding: afgekeurd', !!t && E.checkPieceTask(Object.assign({}, t, { answers: [] })) === null);
  });

  /* veilig verliest geen pion langs de lijn */
  regel('[5.3] Veilig: een zet waarna zwart een pion slaat is niet veilig; een rustige zet die alleen iets minder scoort wel', function (check) {
    const S = E.parseFEN('6k1/8/8/5n2/8/4P3/8/R4K2 w - - 0 1');
    check('Kf1-g1: Pf5xe3 pakt de pion, dus niet veilig', E.checkSafeTask({ S: S, move: zet(S, 'f1g1'), trap: false }) === null);
    const T = E.parseFEN(STIL_FEN);
    check(STIL_ZET + ' scoort wat minder maar verliest niets: veilig', !!E.checkSafeTask({ S: T, move: zet(T, STIL_ZET), trap: false }));
  });

  regel('[5.3] Veilig: een zet die ruim 2 punten minder scoort dan de beste is niet veilig, ook als er langs de lijn niets verloren gaat', function (check) {
    const S = E.parseFEN('r1b1kb1r/pppn1ppp/2npq3/1B2p3/3PP3/2N2N2/PPP2PPP/R1BQ1K1R w kq - 7 8');
    E.clearTT();
    const l = E.lineAfter(S, zet(S, 'd1d2'), E.CHECK_NODES);
    check('testopzet: Dd2 verliest langs de lijn niets (' + l.material + ')', l.material >= -90 && !l.mateNext);
    E.clearTT();
    check('Dd2: niet veilig', E.checkSafeTask({ S: S, move: zet(S, 'd1d2'), trap: false }) === null);
  });

  regel('[5.3] Valstrik: de straf is een slag, zodat de uitleg kan zeggen wat er gepakt wordt', function (check) {
    /* na Dd3-c3 wint Pf6-e4+ de dame met een vork, maar die zet slaat niets */
    const S = E.parseFEN('r2qkb1r/pppb1ppp/4pn2/3p4/1n1P1B2/3QP3/PPPKNPPP/RN3B1R w kq - 2 7');
    check('Dd3-c3 als valstrik: afgekeurd', E.checkSafeTask({ S: S, move: zet(S, 'd3c3'), trap: true }) === null);
  });

  /* L en V moeten het eens zijn, anders is de zet geen van beide */
  regel('[5.3] Valstrik: een zet waarna een stuk valt dat bij elke zet valt, is geen valstrik en ook niet veilig', function (check) {
    /* de loper op e2 is gepend en aangevallen: na elke zet slaat Txe2+ hem */
    const S = E.parseFEN('4r1k1/pp4pp/8/8/8/3p4/PP2B1PP/4K3 w - - 0 1');
    E.clearTT();
    const l = E.lineAfter(S, zet(S, 'a2a3'), E.CHECK_NODES);
    check('testopzet: langs de lijn gaat de loper verloren (' + l.material + ')', l.material <= -250);
    check('a2-a3 als valstrik: afgekeurd', E.checkSafeTask({ S: S, move: zet(S, 'a2a3'), trap: true }) === null);
    check('a2-a3 als veilig: afgekeurd', E.checkSafeTask({ S: S, move: zet(S, 'a2a3'), trap: false }) === null);
  });

  /* een zet die mat in één toelaat is de duidelijkste valstrik; de straf is de matzet */
  regel('[5.3] Valstrik: een zet die mat in één toelaat is een valstrik, met de matzet als straf', function (check) {
    /* na Pf3-e1 is Dxh2 mat: langs de lijn gaat alleen de pion op h2 */
    const S = E.parseFEN('6k1/2b2ppp/3q4/8/8/5N2/PPP2PPP/3Q1RK1 w - - 0 1');
    E.clearTT();
    const l = E.lineAfter(S, zet(S, 'f3e1'), E.CHECK_NODES);
    check('testopzet: Dxh2 zet mat (' + l.material + ', ' + (l.reply && E.moveKey(l.reply)) + ')', l.material === -100 && l.mateNext);
    const t = E.checkSafeTask({ S: S, move: zet(S, 'f3e1'), trap: true });
    check('Pf3-e1 als valstrik: goed, met Dxh2 als straf (' + (t && t.punish && E.moveKey(t.punish)) + ')', !!t && !!t.punish && E.moveKey(t.punish) === 'd6h2' && t.mate === true);
    check('en als veilig afgekeurd', E.checkSafeTask({ S: S, move: zet(S, 'f3e1'), trap: false }) === null);
  });

  regel('[5.3] Veilig: een zet die mat in één toelaat is nooit veilig, ook als elke andere zet ook verliest', function (check) {
    /* de dame op f2 zet hoe dan ook mat: alleen de mat-in-één-toets houdt a2-a3 tegen */
    const S = E.parseFEN('4r1k1/8/8/8/8/8/P4q1P/7K w - - 0 1');
    check('a2-a3: niet veilig', E.checkSafeTask({ S: S, move: zet(S, 'a2a3'), trap: false }) === null);
    /* elke zet laat mat toe, ook de beste: dan is a2-a3 ook geen valstrik */
    check('a2-a3: ook geen valstrik', E.checkSafeTask({ S: S, move: zet(S, 'a2a3'), trap: true }) === null);
  });

  regel('[5.3] Red je stuk: een redding die materiaal verliest, of een opdracht met andere zetten even goed, wordt afgekeurd', function (check) {
    for (const [r, waarom] of [['r2qkb1r/pppb1ppp/3p1n2/4p3/1n1NPB2/3P1Q2/PPP1KPPP/RN3B1R w|stuk|a2a3,c2c3', 'twee dreigingen, niet te redden'],
      ['r2qkb1r/ppp2ppp/2n2n2/1B1p4/3Pp1b1/2N1PN2/PPPB1P1P/R2QK2R w|stuk|b5c6', 'niet te redden, de redding verliest'],
      ['r1b2rk1/ppp2ppp/3qp3/3Nn1nQ/3b1N2/8/PPP2PPP/R1BK1BR1 w|stuk|d1e1,d1e2,d5c7,h5g5', 'ook de pion op f2 hangt'],
      ['1r1qkb1r/ppp1nppp/3p4/1b4B1/PnNpP3/5Q2/1PP2PPP/2KR2NR w|stuk|a4b5,g5e7', 'alleen: een tweede dreiging'],
      ['r1bqk2r/ppp2ppp/n2bpn2/3pN3/8/P1N5/1PPPPPPP/1RBQKB1R w|stuk|d2d4,f2f4,e5f3,e5d3', 'alleen: een redding ver onder de beste'],
      ['1r3k1r/ppp2pp1/3p1q1B/2bnp3/2BnP1b1/3P1P2/PPP1N1PP/2RQ1K1R w|stuk|h6g7', 'alleen: een andere zet even goed'],
      ['6k1/7p/4p3/6p1/4p2N/1p6/5P2/6K1 w|stuk|h4g2', 'alleen: niet te redden, want de pion op b3 wordt hoe dan ook een dame']]) {
      const t = E.trucTask(r);
      check(r + ' (' + waarom + '): afgekeurd', !!t && E.checkPieceTask(t) === null);
    }
  });

  /* ---------- 5.5: de uitleg bij Red je stuk zegt wat waar is ---------- */

  regel('[5.5] Red je stuk: het hangende stuk dat zelf slaat heet "slaat", een schaak met het stuk nog onder vuur "schaak", en een slag is nooit een tegenaanval', function (check) {
    const soort = function (fen, hang, k) { const S = E.parseFEN(fen); return E.saveKind(S, zet(S, k), E.sqFromAlg(hang)); };
    let r = soort('3rk3/8/8/8/1n6/8/3Q4/6K1 w - - 0 1', 'd2', 'd2b4');
    check('Dxb4: slaat (' + JSON.stringify(r) + ')', r.kind === 'slaat' && r.took === 'paard' && r.a === 3 && r.sq === 'b4');
    r = soort('2kr1b1r/ppp2ppp/n2q1n2/3pp3/3N1QbP/3BP3/PPPP1PP1/RNB3KR w - - 0 1', 'f4', 'd3f5');
    check('Lf5+: schaak, de dame staat nog onder vuur (' + JSON.stringify(r) + ')', r.kind === 'schaak');
    r = soort('4r1k1/p5q1/8/8/4N3/8/8/R6K w - - 0 1', 'e4', 'a1a7');
    check('Txa7 valt de dame aan maar redt het paard niet: geen tegenaanval (' + JSON.stringify(r) + ')', r.kind !== 'tegenaanval' && r.kind === 'anders');
    /* dubbelschaak: zwart mag de dame op c6 een zet niet slaan, maar daarna wel */
    r = soort('4k3/1p6/2p5/8/r3Q3/8/8/4R1K1 w - - 0 1', 'e4', 'e4c6');
    check('Dxc6++ staat daarna nog onder vuur van b7: schaak, niet slaat (' + JSON.stringify(r) + ')', r.kind === 'schaak');
  });

  regel('[5.5] Red je stuk: een slag is nooit "weggezet"; wegzetten alleen naar een veld dat Turbo niet aanvalt', function (check) {
    const soort = function (fen, hang, k) {
      const S = E.parseFEN(fen), voor = E.toFEN(S);
      const r = E.saveKind(S, zet(S, k), E.sqFromAlg(hang));
      check(k + ': het bord blijft zoals het was', E.toFEN(S) === voor);
      return r;
    };
    /* zoals bij Daan: de loper slaat op e6, en het paard op c5 slaat terug */
    const daan = '4k3/8/4b3/2n5/2B5/8/8/6K1 w - - 0 1';
    let r = soort(daan, 'c4', 'c4e6');
    check('Lxe6, Pxe6: een ruil, loper tegen loper (' + JSON.stringify(r) + ')', r.kind === 'ruil' && r.took === 'loper' && r.a === 3 && r.b === 3);
    r = soort(daan, 'c4', 'c4e2');
    check('Le2: weg, daar valt Turbo niets aan (' + JSON.stringify(r) + ')', r.kind === 'weg');
    r = soort(daan, 'c4', 'c4b3');
    check('Lb3 staat nog steeds onder vuur: niet weg (' + JSON.stringify(r) + ')', r.kind !== 'weg' && r.kind !== 'weg-gedekt');
    r = soort('4r1k1/8/8/b7/4N3/8/1P6/6K1 w - - 0 1', 'e4', 'e4c3');
    check('Pc3: aangevallen door de loper maar gedekt door de pion (' + JSON.stringify(r) + ')', r.kind === 'weg-gedekt' && r.sq === 'c3');
    /* de dame op d6 valt de toren op h2 aan, en een stuk zet zich ertussen */
    r = soort('6k1/8/3q4/8/7B/8/5P1R/5K2 w - - 0 1', 'h2', 'h4g3');
    check('Lg3 tussen dame en toren (' + JSON.stringify(r) + ')', r.kind === 'ertussen');
    r = soort('4r1k1/8/8/8/4N3/8/3P4/6K1 w - - 0 1', 'e4', 'd2d3');
    check('d3 dekt het paard: Txe4 kost Turbo de toren (' + JSON.stringify(r) + ')', r.kind === 'gedekt');
    r = soort('6k1/8/8/3p4/2P1N3/8/8/6K1 w - - 0 1', 'e4', 'c4d5');
    check('cxd5 slaat de aanvaller van het paard (' + JSON.stringify(r) + ')', r.kind === 'aanvaller' && r.took === 'pion');
  });

  /* goed is een antwoord of een zet die het potje meteen beëindigt, zoals de app oordeelt */
  regel('[5.5] Koning ontsnapt: elke puzzel in de voorraad heeft een zet die fout is, dus "Er is één goede zet" betekent nooit "er is maar één zet"', function (check) {
    if (!check('er is een voorraad KONING_POOL', typeof KONING_POOL !== 'undefined' && KONING_POOL.length > 0)) return;
    const zonder = KONING_POOL.filter(function (p) {
      const S = E.parseFEN(p.fen);
      return !E.legalMoves(S).some(function (m) {
        if (p.answers.indexOf(E.moveKey(m)) >= 0) return false;
        E.makeMove(S, m);
        const eindigt = E.gameStatus(S).over;
        E.unmakeMove(S);
        return !eindigt;
      });
    });
    check('geen puzzel zonder foute zet (' + zonder.length + ' van ' + KONING_POOL.length + (zonder.length ? ', zoals ' + zonder[0].fen : '') + ')', zonder.length === 0);
  });

  /* remise als redding gooit een gewonnen stelling weg; ook een zet die
     geen antwoord is, want de app rekent een zet die het potje beëindigt goed */
  regel('[5.5] Koning ontsnapt: geen zet is remise terwijl wit een stuk of meer voor staat', function (check) {
    if (!check('er is een voorraad KONING_POOL', typeof KONING_POOL !== 'undefined' && KONING_POOL.length > 0)) return;
    const fout = KONING_POOL.filter(function (p) {
      const S = E.parseFEN(p.fen);
      if (E.material(S) < 300) return false;
      return E.legalMoves(S).some(function (m) {
        E.makeMove(S, m);
        const st = E.gameStatus(S);
        E.unmakeMove(S);
        return st.over && st.reason !== 'mat';
      });
    });
    check('geen (' + fout.length + (fout.length ? ', zoals ' + fout[0].fen : '') + ')', fout.length === 0);
  });

  /* in deze zes scoort een foute zet ongeveer even goed als een antwoord; de tool houdt ze nu tegen */
  regel('[5.5] Koning ontsnapt: de zes puzzels waarin een foute zet bijna even goed is als het antwoord, staan niet in de voorraad', function (check) {
    if (!check('er is een voorraad KONING_POOL', typeof KONING_POOL !== 'undefined' && KONING_POOL.length > 0)) return;
    const borden = KONING_POOL.map(function (p) { return p.fen.split(' ')[0]; });
    for (const b of ['2k1r3/1r4p1/3bb2p/B2p1p2/P7/2p1PP1P/2P1RPB1/RK6', 'r1b1r1k1/pp3ppp/3p1n2/qNp5/5P2/4pQ2/PPP1B1PP/R3K2R',
      'r4rk1/p1p1nppp/1p6/3P1q2/1B2p3/3nPP1P/PP4BP/2RQK2R', '3r1rk1/p5pp/2bb4/2ppPpq1/3p4/P4BP1/1PPKPB1P/2RQR3',
      'r3k1nr/ppp2ppp/2nbb3/3p4/7q/2NPPP2/PPP2PBP/R1BQ1RK1', '2kr1b1r/pppb1ppp/2n5/3pp3/3Pn1Pq/2P1P2P/PPNBNP2/R2QKB1R']) {
      check(b + ' niet in de voorraad', borden.indexOf(b) < 0);
    }
  });

  /* ---------- 5.1: de voorraad trucs ---------- */

  const TYPES = ['vork', 'penning', 'spies', 'aftrek', 'mat1', 'mat2'];
  const leesTruc = function (regel) {
    const delen = String(regel).split('|');
    if (delen.length !== 3) throw new Error('geen drie delen: ' + regel);
    const S = E.parseFEN(delen[0] + ' - - 0 1');
    return { S: S, kant: delen[0].split(' ')[1], type: delen[1], antwoorden: delen[2].split(',').map(function (k) { return zet(S, k); }) };
  };
  const herkend = function (t) {
    const m = t.antwoorden[0];
    if (t.type === 'mat2') return E.matesIn(t.S, m, 2);
    if (t.type === 'mat1') return E.patternsAfterMove(t.S, m).mate;
    const info = E.patternsAfterMove(t.S, m);
    if (t.type === 'vork') return info.fork.length >= 2;
    if (t.type === 'penning') return !!info.pin;
    if (t.type === 'spies') return !!info.skewer;
    if (t.type === 'aftrek') return info.discovered.length >= 1;
    return false;
  };

  regel('[5.1] elke truc in de voorraad: leesbaar, wit aan zet, legale antwoorden, het type herkend, en genoeg per type', function (check) {
    check('er is een voorraad TRUC_POOL', typeof TRUC_POOL !== 'undefined' && Array.isArray(TRUC_POOL) && TRUC_POOL.length > 0);
    if (typeof TRUC_POOL === 'undefined') return;
    const perType = {}, gezien = new Set(), slecht = [];
    for (const regel of TRUC_POOL) {
      let t = null;
      try { t = leesTruc(regel); } catch (e) { slecht.push(regel + ': ' + e.message); continue; }
      const goed = t.kant === 'w' && TYPES.indexOf(t.type) >= 0 && !E.inCheck(t.S) && !E.gameStatus(t.S).over &&
        t.antwoorden.length >= 1 && t.antwoorden.length <= 2 && herkend(t);
      if (!goed) slecht.push(regel);
      perType[t.type] = (perType[t.type] || 0) + 1;
      if (gezien.has(regel.split('|')[0])) slecht.push('dubbel: ' + regel);
      gezien.add(regel.split('|')[0]);
    }
    check('elke regel klopt' + (slecht.length ? ' (niet: ' + slecht.slice(0, 3).join('; ') + ')' : ''), slecht.length === 0);
    check('elk type dat erin staat heeft er minstens 15 (' + JSON.stringify(perType) + ')',
      Object.keys(perType).every(function (k) { return perType[k] >= 15; }));
    check('vork en mat in twee staan erin, met het doel van 40', (perType.vork || 0) >= 40 && (perType.mat2 || 0) >= 40);
  });

  /* een type telt mee vanaf 15 geverifieerde puzzels */
  /* het stuk dat de vork of penning maakt, wordt meteen geslagen en iets anders wint */
  regel('[5.1] een vork of penning waarvan het stuk meteen geslagen wordt, staat niet als vork of penning in de voorraad', function (check) {
    if (!check('er is een voorraad TRUC_POOL', typeof TRUC_POOL !== 'undefined' && Array.isArray(TRUC_POOL))) return;
    const typeVan = function (bord) { const r = TRUC_POOL.find(function (x) { return x.split('|')[0] === bord; }); return r ? r.split('|')[1] : null; };
    /* r1b1k2r/1ppp1ppp/p1nbq2n/3NN3/... stond hier ook; die regel is weg, zie de test hieronder */
    for (const b of ['1rb1k2r/1pp1bpp1/p2pn2p/3n1q2/3PN3/3BPN2/PPP1QPPP/3RR1K1 w', '2kr3r/ppp2pRp/2qbb3/3Nn3/8/4PB2/PPP1QP1P/1RB1K3 w',
      'r1b2rk1/ppp2ppp/6n1/2nqp1B1/3pN3/3P1Q2/PPP1PNPP/3RKB1R w',
      'r1b2rk1/ppp2ppp/n2bp3/7q/3BpnN1/3P4/PPPNBPPP/2RQ1K1R w']) {
      check(b + ': een aftrekaanval (' + typeVan(b) + ')', typeVan(b) === 'aftrek');
    }
    for (const b of ['3rk2r/1ppq1ppp/p3b3/4bn1Q/2B1P3/2N1B2P/PPP2PPn/1R2K1NR w', '4r1kr/1ppbqppp/p1nn4/3pN3/1b1P1P2/4PB2/PPPQ2PP/R1B1R1K1 w',
      '1rb2qkr/1pp2ppp/p1Nb1n2/Q1nP4/5B2/N2P4/PPP2PPP/1K2RB1R w', '3q1k1r/rpp1bppp/4bn2/3Pp3/1n6/1B1Q1N2/PPPPKPPP/R1B4R w',
      'r1b1kb1r/p1pq1ppp/4pn2/1Q1p1n2/1p1PP3/1B3N2/PPP1NPPP/R1B1K2R w']) {
      check(b + ': niet in de voorraad (' + typeVan(b) + ')', typeVan(b) === null);
    }
  });

  /* de truc die de uitleg noemt is niet wat wint, of een andere zet
     die ook de truc is, staat binnen anderhalf punt van het antwoord */
  regel('[5.1] een truc die niet wint, of waar een andere zet met dezelfde truc bijna even goed is, staat niet in de voorraad', function (check) {
    if (!check('er is een voorraad TRUC_POOL', typeof TRUC_POOL !== 'undefined' && Array.isArray(TRUC_POOL))) return;
    const typeVan = function (bord) { const r = TRUC_POOL.find(function (x) { return x.split('|')[0] === bord; }); return r ? r.split('|')[1] : null; };
    for (const b of ['r1bqk1r1/pppp2p1/n6p/3Qbp2/5B2/2P1P3/P1P2PPP/R3KB1R w', 'r1b1k2r/p1p2p1p/2pbqp2/8/3p1B2/2P2Q2/PP2NPPP/R3K2R w',
      '2kr3r/ppp1bppp/3pqn2/4p1B1/3nP1b1/2N2N2/PPP1BPPP/R2Q2KR w', '1r2k1nr/1pp1bpp1/p1bqp2p/3pN3/3PP3/2N2Q2/PPPB1PPP/2R1R1K1 w',
      'r1b1k2r/1ppp1ppp/p1nbq2n/3NN3/2BPPP2/4B3/PPP3PP/2RQK2R w', 'r1b1kb1r/pppn1pp1/3p1q1p/n2Pp3/2B5/2NQPN2/PPPB1PPP/R3K2R w',
      /* twee vorken die echt zijn, maar het materiaal valt op een veld dat de vork niet raakt; en een aftrekaanval
         die gewoon een paard slaat dat hangt */
      'r1b1k2r/pppp1ppp/2nb1q2/3P4/4p3/2P1PN2/PP1NP1PP/R2QKB1R w', '1r1qkb1r/1pp1ppp1/p1n1bn1p/1N6/3pPB2/3P1N2/PPPQBPPP/R3K2R w',
      '2kr1b1r/ppp1qppp/3p4/4pb2/3nn3/P2P1N2/1PPQPPPP/1RBK1BR1 w']) {
      check(b + ': niet in de voorraad (' + typeVan(b) + ')', typeVan(b) === null);
    }
    const per = {};
    TRUC_POOL.forEach(function (r) { const t = r.split('|')[1]; per[t] = (per[t] || 0) + 1; });
    check('vork 139, penning 57, spies 31, aftrekaanval 31 (' + JSON.stringify(per) + ')', per.vork === 139 && per.penning === 57 && per.spies === 31 && per.aftrek === 31);
  });

  /* een vork die ook mat is, heet in de app "Dit was mat": in de voorraad heeft geen truc een mat in een */
  regel('[5.1] geen vork, penning, spies of aftrekaanval in de voorraad staat ook mat in een', function (check) {
    if (!check('er is een voorraad TRUC_POOL', typeof TRUC_POOL !== 'undefined' && Array.isArray(TRUC_POOL))) return;
    const met = TRUC_POOL.filter(function (r) {
      if (['vork', 'penning', 'spies', 'aftrek'].indexOf(r.split('|')[1]) < 0) return false;
      const t = E.trucTask(r);
      return !t || E.matingMoves(t.S, 1).length > 0;
    });
    check('geen enkele (' + met.slice(0, 3).join(' / ') + ')', met.length === 0);
  });

  regel('[5.1] een type met 14 trucs blijft uit de Trucendoos, met 15 doet het mee', function (check) {
    const regels = function (type, n) { const r = []; for (let i = 0; i < n; i++) r.push('8/8/8/8/8/8/8/K6k w|' + type + '|a1a2'); return r; };
    const types = E.trucTypes(regels('penning', 14).concat(regels('spies', 15), regels('vork', 150)));
    check('penning met 14: uit', types.indexOf('penning') < 0);
    check('spies met 15: in', types.indexOf('spies') >= 0);
    check('vork met 150: in', types.indexOf('vork') >= 0);
    check('een lege voorraad: niets', E.trucTypes([]).length === 0);
  });

  regel('[5.1] een regel uit de voorraad wordt een opdracht met de stand, het type en de antwoorden', function (check) {
    const t = E.trucTask('6k1/5ppp/8/8/8/8/5PPP/R5K1 w|mat1|a1a8');
    check('de stand, wit aan zet', !!t && E.toFEN(t.S) === '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1');
    check('het type en het antwoord', !!t && t.type === 'mat1' && t.answers.length === 1 && E.moveKey(t.answers[0].m) === 'a1a8');
    check('een antwoord dat geen zet is: geen opdracht', E.trucTask('6k1/5ppp/8/8/8/8/5PPP/R5K1 w|mat1|a1a9') === null);
    check('kapot: geen opdracht', E.trucTask('kapot') === null);
    check('een bord dat geen bord is: geen opdracht', E.trucTask('xyz w|vork|e2e4') === null);
    check('zeven rijen: geen opdracht', E.trucTask('6k1/5ppp/8/8/8/5PPP/R5K1 w|mat1|a1a8') === null);
    check('een rij van negen velden: geen opdracht', E.trucTask('6k1/5ppp/9/8/8/8/5PPP/R5K1 w|mat1|a1a8') === null);
    check('zonder zwarte koning: geen opdracht', E.trucTask('8/5ppp/8/8/8/8/5PPP/R5K1 w|mat1|a1a8') === null);
  });

  regel('[5.1] een steekproef van vijf per type: elk antwoord wint ook bij diep nadenken minstens 1,5 punt, en geen andere zet is een punt beter', function (check) {
    if (!check('er is een voorraad TRUC_POOL', typeof TRUC_POOL !== 'undefined' && Array.isArray(TRUC_POOL))) return;
    if (!knoopbudget(check)) return;
    const rng = vast(20261112);
    for (const type of TYPES) {
      const van = TRUC_POOL.filter(function (r) { return r.split('|')[1] === type; });
      for (let i = 0; i < 5 && van.length; i++) {
        const regel = van.splice(Math.floor(rng() * van.length), 1)[0];
        const t = leesTruc(regel), basis = E.evalWhite(t.S);
        for (const m of t.antwoorden) {
          E.makeMove(t.S, m);
          const st = E.gameStatus(t.S);
          const wit = st.over ? (st.reason === 'mat' ? E.MATE : 0) : -E.think(t.S, 20000, 10, { nodes: 60000 }).score;
          E.unmakeMove(t.S);
          check(type + ' ' + regel + ': ' + E.moveKey(m) + ' wint minstens 150 (' + (wit - basis) + ')', wit - basis >= 150);
        }
        if (type === 'mat1' || type === 'mat2') continue;
        const anders = E.legalMoves(t.S).filter(function (m) { return !t.antwoorden.some(function (a) { return E.moveKey(a) === E.moveKey(m); }); });
        const goed = E.think(t.S, 20000, 10, { nodes: 60000, root: t.antwoorden }).score;
        const beste = E.think(t.S, 20000, 10, { nodes: 60000, root: anders }).score;
        check(type + ' ' + regel + ': geen andere zet 100 beter (' + goed + ' tegen ' + beste + ')', beste - goed < 100);
      }
    }
  });

  /* ---------- 5.9: Red je stuk uit een geverifieerde voorraad ---------- */

  /* Dg5-h4 redt de dame, maar na ...g5 en ...g4 is het paard op h3 weg; voorbij de lijn van twee halve zetten */
  regel('[5.9] Red je stuk: de opdracht waarin een redding drie zetten later het paard kost, staat niet in de voorraad', function (check) {
    if (!check('er is een voorraad STUK_POOL', typeof STUK_POOL !== 'undefined' && Array.isArray(STUK_POOL))) return;
    check('niet in de voorraad', !STUK_POOL.some(function (r) { return r.split('|')[0] === '1rbqk1r1/1ppp1ppp/p2bnn2/4p1Q1/4P3/2NB3N/PPPP1PPP/R1B1R1K1 w'; }));
  });

  regel('[5.9] elke Red je stuk-opdracht in de voorraad: er hangt een stuk, elke redding houdt het materiaal, elke andere zet niet', function (check) {
    check('er is een voorraad STUK_POOL met minstens 15', typeof STUK_POOL !== 'undefined' && Array.isArray(STUK_POOL) && STUK_POOL.length >= 15);
    if (typeof STUK_POOL === 'undefined') return;
    const slecht = [];
    for (const regel of STUK_POOL) {
      const t = E.trucTask(regel);
      if (!t || t.type !== 'stuk' || !t.hang || t.S.turn !== 'w' || E.inCheck(t.S) || t.answers.length > 4) { slecht.push(regel); continue; }
      const basis = E.forcedMaterial(t.S);
      const houdt = function (m) {
        E.makeMove(t.S, m);
        const st = E.gameStatus(t.S);
        const na = st.over ? basis : E.forcedMaterial(t.S);
        E.unmakeMove(t.S);
        return na - basis >= -60;
      };
      const antwoord = function (m) { return t.answers.some(function (a) { return E.moveKey(a.m) === E.moveKey(m); }); };
      if (!t.answers.every(function (a) { return houdt(a.m); }) || E.legalMoves(t.S).some(function (m) { return !antwoord(m) && houdt(m); })) slecht.push(regel);
    }
    check('elke regel klopt' + (slecht.length ? ' (niet: ' + slecht.slice(0, 3).join('; ') + ')' : ''), slecht.length === 0);
  });

  /* de vijf toetsen van checkPieceTask met het budget van de voorraad; bij een ander budget valt een goede regel soms net buiten de marge van 50 */
  regel('[5.9] een steekproef van twee uit de Red je stuk-voorraad: de vijf toetsen houden bij 300.000 knopen, ook het stuk is te redden en elke redding verliest geen pion', function (check) {
    if (!check('er is een voorraad STUK_POOL', typeof STUK_POOL !== 'undefined' && Array.isArray(STUK_POOL))) return;
    if (!knoopbudget(check)) return;
    const rng = vast(20261113), van = STUK_POOL.slice();
    for (let i = 0; i < 2 && van.length; i++) {
      const regel = van.splice(Math.floor(rng() * van.length), 1)[0];
      const t = E.trucTask(regel);
      check(regel + ': de vijf toetsen bij 300.000 knopen', !!t && !!E.checkPieceTask(t, 300000));
    }
  });

  /* De generatoren die live blijven, op vaste zaden. Op deze Mac onder een
     seconde per opdracht; de echte maat is een paar seconden onder de 6x
     vertraging in Chromium. */
  /* Geteld in knopen, niet in milliseconden: zo meet de test de code en niet
     hoe druk de machine is. Onder de 6x vertraging zoekt Chromium ongeveer
     40.000 knopen per seconde (gemeten: 50.000 knopen in 1,2 s), dus
     120.000 knopen is zo'n drie seconden. */
  /* de negen zaden die bij 200 per soort meer dan 160.000 posities zochten; onder de 6x vertraging is 160.000 zo'n vier seconden */
  regel('[5.9] Veilig of valstrik zoekt per opdracht hoogstens 160.000 posities, ook bij de zwaarste zaden', function (check) {
    for (const [trap, zaad] of [[false, 182137], [false, 665196], [true, 1227446], [true, 182138], [false, 1393744], [true, 997795],
      [false, 871090], [false, 688953], [true, 237571]]) {
      const n0 = E.nodesSearched(), t = E.genSafeTask(trap, vast(zaad)), n = E.nodesSearched() - n0;
      check((trap ? 'valstrik' : 'veilig') + ' zaad ' + zaad + ': ' + n + ' posities', n <= 160000);
      check((trap ? 'valstrik' : 'veilig') + ' zaad ' + zaad + ': niets, of een opdracht van de gevraagde soort', t === null || t.trap === trap);
    }
  });

  const LIVE_MAX = 120000;
  regel('[5.9] de generatoren die live blijven en het lezen van een voorraadregel zoeken niet te veel', function (check) {
    const meeste = {};
    const meet = function (naam, f) {
      for (let i = 1; i <= 3; i++) {
        const rng = vast(i * 7919), n0 = E.nodesSearched();
        f(rng);
        meeste[naam] = Math.max(meeste[naam] || 0, E.nodesSearched() - n0);
      }
    };
    for (const type of ['attacked', 'capture', 'mobility', 'free', 'threat']) meet('speurogen ' + type, function (rng) { E.genScanTask(type, rng); });
    meet('veilig of valstrik', function (rng) { E.genSafeTask(rng() < 0.5, rng); });
    meet('de beste zet', function (rng) { E.genBest3(rng); });
    const n0 = E.nodesSearched();
    if (typeof TRUC_POOL !== 'undefined') for (const r of TRUC_POOL.slice(0, 50)) E.trucTask(r);
    meeste['50 voorraadregels lezen'] = E.nodesSearched() - n0;
    for (const naam in meeste) check(naam + ': ' + meeste[naam] + ' knopen', meeste[naam] <= LIVE_MAX);
    console.log('  live generatoren, meeste knopen van 3: ' + JSON.stringify(meeste));
  });

  /* ---------- 5.6: drie keer dezelfde stelling ---------- */

  regel('[5.6] de engine telt hoe vaak de stelling al eerder op het bord stond', function (check) {
    const S = E.newGame();
    check('aan het begin nog nooit', E.repetitions(S) === 0);
    speel(S, ['g1f3', 'g8f6', 'f3g1', 'f6g8']);
    check('na een rondje paarden: de beginstand voor de tweede keer', E.repetitions(S) === 1);
    speel(S, ['g1f3', 'g8f6', 'f3g1', 'f6g8']);
    check('na nog een rondje: de derde keer', E.repetitions(S) === 2);
    /* hetzelfde bord zonder rokaderecht is een andere stelling */
    const R = E.parseFEN('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    speel(R, ['e1f1', 'e8f8', 'f1e1', 'f8e8']);
    check('zelfde bord, maar de rokade is weg: geen herhaling', E.repetitions(R) === 0);
    speel(R, ['e1f1', 'e8f8', 'f1e1', 'f8e8']);
    check('daarna wel', E.repetitions(R) === 1);
  });

  regel('[5.6] na een dubbele pionzet telt de stelling mee zolang niemand en passant kan slaan', function (check) {
    const S = speel(E.newGame(), ['e2e4', 'g8f6', 'g1f3', 'f6g8', 'f3g1', 'g8f6', 'g1f3', 'f6g8', 'f3g1']);
    check('na 5.Pg1 de derde keer de stand na 1.e4 (' + E.repetitions(S) + ')', E.repetitions(S) === 2);
    /* wel een slag en passant mogelijk: dan is het een andere stelling dan hetzelfde bord zonder */
    const T = speel(E.parseFEN('4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1'), ['d7d5', 'e1e2', 'e8e7', 'e2e1', 'e7e8']);
    check('met en passant mogelijk: geen herhaling (' + E.repetitions(T) + ')', E.repetitions(T) === 0);
  });

  /* ---------- 5.7: het knoopbudget, matzetten en niet herhalen ---------- */

  regel('[5.7] het knoopbudget geldt ook binnen een iteratie, en wie te weinig budget geeft krijgt een getelde zet', function (check) {
    const S = E.parseFEN('r2qkb1r/pppb1ppp/4pn2/3p4/1n1P1B2/3QP3/PPPKNPPP/RN3B1R w kq - 2 7');
    for (const b of [2000, 3000]) {
      E.clearTT();
      const r = E.think(S, 60000, 30, { nodes: b });
      check('budget ' + b + ': ' + r.nodes + ' knopen', r.nodes <= b + 256);
    }
    const T = E.parseFEN('1k2r2r/1pp1nppp/p2b1q2/P1Np1n2/3Pp1b1/2Q1P3/1PPBNPPP/R3KB1R w - - 0 1');
    E.clearTT();
    const een = E.think(T, 60000, 1).nodes;
    E.clearTT();
    const r = E.think(T, 60000, 8, { nodes: 1 });
    check('budget 1: een zet van diepte 1, met de knopen van die diepte geteld (' + r.depth + ', ' + r.nodes + ' van ' + een + ')',
      !!r.m && r.depth === 1 && r.nodes >= een);
  });

  regel('[5.7] think met root zoekt alleen die zetten, en elke knoop telt mee in de teller van alle zoektochten', function (check) {
    const S = E.parseFEN('r2qkb1r/pppb1ppp/4pn2/3p4/1n1P1B2/3QP3/PPPKNPPP/RN3B1R w kq - 2 7');
    E.clearTT();
    const heel = E.think(S, 60000, 8, { nodes: 5000 });
    const ander = E.legalMoves(S).find(function (m) { return E.moveKey(m) !== E.moveKey(heel.m); });
    E.clearTT();
    const een = E.think(S, 60000, 8, { nodes: 5000, root: [ander] });
    check('met één zet: die zet (' + E.moveKey(een.m) + ')', E.moveKey(een.m) === E.moveKey(ander));
    E.clearTT();
    const n0 = E.nodesSearched(), r = E.think(S, 60000, 8, { nodes: 5000 });
    check('de teller loopt precies zo ver als think telt (' + (E.nodesSearched() - n0) + ', ' + r.nodes + ')', E.nodesSearched() - n0 === r.nodes);
    const n1 = E.nodesSearched();
    E.rootScores(S, 2);
    check('ook de zoektocht van rootScores telt', E.nodesSearched() > n1);
  });

  regel('[5.7] Super Turbo zoekt op knopen: twee keer dezelfde stelling geeft de zet van het knoopbudget', function (check) {
    if (!knoopbudget(check)) return;
    const S = E.parseFEN(SUPER_FEN);
    E.clearTT();
    const verwacht = E.moveKey(E.think(S, 60000, 8, { nodes: E.SUPER_NODES }).m);
    for (let i = 0; i < 2; i++) {
      E.clearTT();
      check('keer ' + (i + 1) + ': ' + verwacht, E.moveKey(E.pickMove(S, 3)) === verwacht);
    }
  });

  regel('[5.7] think met een knoopbudget stopt binnen het budget plus 256 en geeft met een lege tabel twee keer dezelfde zet', function (check) {
    if (!knoopbudget(check)) return;
    const S = E.parseFEN('r2qkb1r/pppb1ppp/4pn2/3p4/1n1P1B2/3QP3/PPPKNPPP/RN3B1R w kq - 2 7');
    E.clearTT();
    const a = E.think(S, 60000, 30, { nodes: 30000 });
    E.clearTT();
    const b = E.think(S, 60000, 30, { nodes: 30000 });
    check('binnen het budget (' + a.nodes + ', ' + b.nodes + ')', a.nodes <= 30256 && b.nodes <= 30256);
    check('dezelfde zet', !!a.m && !!b.m && E.moveKey(a.m) === E.moveKey(b.m));
  });

  /* drie beginstellingen met zwart aan zet */
  const EINDSPEL = [['dame', '8/8/8/4k3/8/8/8/3QK3 b - - 0 1'], ['toren', '8/8/8/4k3/8/8/8/R3K3 b - - 0 1'],
    ['toren', '8/8/3k4/8/8/2K5/8/7R b - - 0 1']];
  regel('[5.7] de sterkste Turbo zet mat met dame of toren tegen een kale koning, binnen 50 zetten en zonder herhaling', function (check) {
    if (!knoopbudget(check)) return;
    for (const [stuk, fen] of EINDSPEL) {
      const S = E.parseFEN(fen);
      let st = E.gameStatus(S), drie = false;
      for (let ply = 0; ply < 100 && !st.over; ply++) {
        E.makeMove(S, E.pickMove(S, 3));
        if (E.repetitions(S) >= 2) drie = true;
        st = E.gameStatus(S);
      }
      check('met een ' + stuk + ' vanuit ' + fen + ': mat (' + (st.reason || 'na 50 zetten nog niet') + ')', st.over && st.reason === 'mat' && st.result === 'w');
      check('met een ' + stuk + ': nooit drie keer dezelfde stelling', !drie);
    }
  });

  /* 7.6: Turbo's sterkte in 21 stappen */

  {
    /* zo ruim dat de klok nooit meebeslist: een zoektocht stopt dan alleen op zijn knopen */
    const RUIM = 60000;
    const ZADEN = [1, 7, 8];
    const HOE = ['boek', 'toeval', 'zoek'];
    const bestaat = function (check) { return check('turboZet bestaat', typeof E.turboZet === 'function'); };
    const geteld = function (rng) { const f = function () { f.n++; return rng(); }; f.n = 0; return f; };
    const rij = function (getallen) {
      let i = 0;
      return function () {
        if (i >= getallen.length) throw new Error('meer toevalsgetallen gevraagd dan klaargezet');
        return getallen[i++];
      };
    };
    const immer = function (x) { return function () { return x; }; };
    const sleutel = function (m) { return m ? E.moveKey(m) : '-'; };
    const zomaar = function (zaad, halve) {
      const r = vast(zaad), S = E.newGame();
      for (let i = 0; i < halve; i++) { const ms = E.legalMoves(S); E.makeMove(S, ms[Math.floor(r() * ms.length)]); }
      return S;
    };
    const KALE_KONING = '3qk3/8/8/8/4K3/8/8/8 b - - 0 1', KALE_KONING_TOREN = '8/8/3k4/8/8/2K5/8/7R w - - 0 1';
    const stellingen = function () {
      return [
        ['beginstelling', E.newGame()],
        ['na 1.e4', speel(E.newGame(), ['e2e4'])],
        ['Italiaans', speel(E.newGame(), ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'])],
        ['4 zetten zomaar', zomaar(4, 4)],
        ['8 zetten zomaar', zomaar(8, 8)],
        ['12 zetten zomaar', zomaar(12, 12)],
        ['18 zetten zomaar', zomaar(18, 18)],
        ['26 zetten zomaar', zomaar(26, 26)],
        ['vrije dame', zomaar(42, 8)],
        ['middenspel', E.parseFEN(SUPER_FEN)],
        ['kale koning', E.parseFEN(KALE_KONING)],
        ['kale koning en toren', E.parseFEN(KALE_KONING_TOREN)],
        ['mat', E.parseFEN('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')]
      ];
    };
    const BUITEN_BOEK = ['4 zetten zomaar', '8 zetten zomaar', '12 zetten zomaar', '18 zetten zomaar', '26 zetten zomaar', 'vrije dame', 'middenspel'];
    const alleen = function (namen) { return stellingen().filter(function (x) { return namen.indexOf(x[0]) >= 0; }); };
    const metStap = function (S, stap, rng) {
      const keuze = {}, m = E.turboZet(S, stap, rng, RUIM, keuze);
      return { zet: sleutel(m), hoe: keuze.hoe };
    };

    regel('[7.6.1] er zijn 21 stappen en drie merken: 1 tot en met 10 Slaapkop Turbo, 11 tot en met 20 Turbo, 21 Super Turbo', function (check) {
      check('21 stappen', E.TURBO_STAPPEN.length === 21);
      const merken = [];
      for (let s = 1; s <= 21; s++) merken.push(E.merkVan(s));
      check('de merken (' + merken.join('') + ')', merken.join('') === '111111111122222222223');
      const niveaus = [];
      E.TURBO_STAPPEN.forEach(function (st, i) { if (st.niveau) niveaus.push((i + 1) + ':' + st.niveau); });
      check('stap 1, 11 en 21 zijn de drie niveaus van pickMove (' + niveaus.join(' ') + ')', niveaus.join(' ') === '1:1 11:2 21:3');
    });

    regel('[7.6.2] de stappen ertussen: 2 tot en met 5 kijken een halve zet vooruit, 6 tot en met 14 twee, 15 tot en met 20 zoeken op posities', function (check) {
      const reeks = function (van, tot) { return E.TURBO_STAPPEN.slice(van - 1, tot); };
      const dalend = function (xs, streng) { return xs.every(function (x, i) { return i === 0 || (streng ? x < xs[i - 1] : x <= xs[i - 1]); }); };
      const een = reeks(2, 5), dutjes = reeks(6, 10), marges = reeks(12, 14), zoekers = reeks(15, 20);
      check('2 tot en met 5: een halve zet, zonder boek',
        een.every(function (st) { return st.diepte === 1 && !st.boek && !st.knopen; }));
      check('2 tot en met 5: steeds minder vaak een zet zomaar', dalend(een.map(function (st) { return st.dut || 0; }), false));
      check('6 tot en met 10: twee halve zetten met boek, en nog een zet zomaar, steeds minder vaak',
        dutjes.every(function (st) { return st.diepte === 2 && st.boek && st.dut > 0 && !st.knopen; }) &&
        dalend(dutjes.map(function (st) { return st.dut; }), true));
      check('12 tot en met 14: twee halve zetten met boek, nooit zomaar, en een steeds kleinere marge onder die van Turbo (0,80)',
        marges.every(function (st) { return st.diepte === 2 && st.boek && !st.dut && !st.knopen; }) &&
        marges[0].marge < 80 && dalend(marges.map(function (st) { return st.marge; }), true));
      check('15 tot en met 20: boek, dan zoeken op steeds meer posities, minder dan Super Turbo',
        zoekers.every(function (st) { return st.knopen > 0 && st.boek && !st.dut; }) &&
        dalend(zoekers.map(function (st) { return -st.knopen; }), true) && zoekers[5].knopen < E.SUPER_NODES);
    });

    /* wat pickMove speelt en altijd blijft spelen: per stelling en per niveau, voor de zaden
       1, 7 en 8, de zet en hoe vaak hij een toevalsgetal trekt */
    const PICKMOVE_ZETTEN = {
      'beginstelling': ['b1c3/2 b1c3/2 e2e3/2', 'e2e4/1 e2e4/1 e2e4/1', 'e2e4/1 e2e4/1 e2e4/1'],
      'na 1.e4': ['b8c6/2 a7a5/2 g7g6/2', 'e7e5/1 e7e5/1 e7e5/1', 'e7e5/1 e7e5/1 e7e5/1'],
      'Italiaans': ['g8f6/2 c6e7/2 d8f6/2', 'g8f6/1 f8c5/1 f8c5/1', 'g8f6/1 f8c5/1 f8c5/1'],
      '4 zetten zomaar': ['b1c3/2 b1c3/2 e2e4/2', 'c2c4/1 b1c3/1 d2d4/1', 'b1c3/0 b1c3/0 b1c3/0'],
      '8 zetten zomaar': ['b1c3/2 c1b2/2 f2f3/2', 'a2a3/1 b1c3/1 f1d3/1', 'e4d5/0 e4d5/0 e4d5/0'],
      '12 zetten zomaar': ['e2e4/2 c1d2/2 g2g3/2', 'e1f2/1 e2e4/1 e2e3/1', 'e2e4/0 e2e4/0 e2e4/0'],
      '18 zetten zomaar': ['b4a5/2 b1d2/2 e2f3/2', 'e1f2/1 b4a5/1 b1d2/1', 'e2d1/0 e2d1/0 e2d1/0'],
      '26 zetten zomaar': ['c3b4/2 b1a3/2 g2d5/2', 'c3b4/1 c3b4/1 c3b4/1', 'c3b4/0 c3b4/0 c3b4/0'],
      'vrije dame': ['h5h4/2 h5h4/2 a2a4/3', 'h5h4/1 h5h4/1 h5h4/1', 'h5h4/0 h5h4/0 h5h4/0'],
      'middenspel': ['d4e5/2 c1e3/2 f3g5/2', 'd4e5/1 d4e5/1 d4e5/1', 'c1d2/0 c1d2/0 c1d2/0'],
      'kale koning': ['e8e7/2 d8f6/2 d8d4/2', 'd8d2/0 d8d2/0 d8d2/0', 'd8d2/0 d8d2/0 d8d2/0'],
      'kale koning en toren': ['c3d2/2 h1f1/2 h1h8/2', 'h1e1/0 h1e1/0 h1e1/0', 'c3d2/0 c3d2/0 c3d2/0'],
      'mat': ['-/0 -/0 -/0', '-/0 -/0 -/0', '-/0 -/0 -/0']
    };
    /* wat pickMove over deze stellingen en zaden speelt: met het eerste zaad zoals de app hem aanroept, met de andere met een keuze om te vullen */
    let gespeeld = null;
    const pickMoveSpeelt = function () {
      if (gespeeld) return gespeeld;
      gespeeld = [];
      for (const [naam, S] of stellingen()) {
        for (const niveau of [1, 2, 3]) {
          ZADEN.forEach(function (zaad, i) {
            const rng = geteld(vast(zaad)), keuze = {};
            E.clearTT();
            const m = i ? E.pickMove(S, niveau, rng, RUIM, keuze) : E.pickMove(S, niveau, rng, RUIM);
            gespeeld.push({ naam: naam, S: S, niveau: niveau, zaad: zaad, zet: sleutel(m) + '/' + rng.n, hoe: keuze.hoe });
          });
        }
      }
      return gespeeld;
    };

    regel('[7.6.3] pickMove blijft dezelfde zet geven met even veel toevalsgetallen, ook met een keuze om te vullen', function (check) {
      for (const r of pickMoveSpeelt()) {
        const verwacht = PICKMOVE_ZETTEN[r.naam][r.niveau - 1].split(' ')[ZADEN.indexOf(r.zaad)];
        check(r.naam + ', niveau ' + r.niveau + ', zaad ' + r.zaad + ': ' + r.zet + ' (verwacht ' + verwacht + ')', r.zet === verwacht);
      }
    });

    regel('[7.6.4] stap 1, 11 en 21 spelen de zet van pickMove: dezelfde zet, dezelfde toevalsgetallen in dezelfde volgorde, en hetzelfde hoe', function (check) {
      if (!bestaat(check)) return;
      for (const r of pickMoveSpeelt()) {
        const stap = [1, 11, 21][r.niveau - 1], rng = geteld(vast(r.zaad)), keuze = {};
        E.clearTT();
        const zet = sleutel(E.turboZet(r.S, stap, rng, RUIM, keuze)) + '/' + rng.n;
        const wie = r.naam + ', stap ' + stap + ', zaad ' + r.zaad;
        check(wie + ': ' + zet + ' (pickMove ' + r.zet + ')', zet === r.zet);
        if (r.zet.charAt(0) !== '-' && r.zaad !== ZADEN[0]) check(wie + ': hoe ' + keuze.hoe + ' (pickMove ' + r.hoe + ')', !!r.hoe && keuze.hoe === r.hoe);
      }
    });

    regel('[7.6.5] elke stap speelt uit elke stelling een legale zet, laat de stelling staan en zegt hoe hij koos; zonder zet geeft hij null', function (check) {
      if (!bestaat(check)) return;
      stellingen().forEach(function (x, i) {
        const naam = x[0], S = x[1], legaal = E.legalMoves(S).map(E.moveKey), fen = E.toFEN(S), lengte = S.hist.length;
        for (let stap = 1; stap <= 21; stap++) {
          const keuze = {}, m = E.turboZet(S, stap, vast(ZADEN[(i + stap) % 3]), RUIM, keuze), wie = naam + ', stap ' + stap;
          check(wie + ': de stelling blijft staan', E.toFEN(S) === fen && S.hist.length === lengte);
          if (!legaal.length) { check(wie + ': geen zet, dus null', m === null); continue; }
          check(wie + ': een legale zet (' + sleutel(m) + ')', !!m && legaal.indexOf(E.moveKey(m)) >= 0);
          check(wie + ': hoe (' + keuze.hoe + ')', HOE.indexOf(keuze.hoe) >= 0);
        }
      });
    });

    /* twee stellingen waarin de eerste ronde van een halve zet alleen al meer posities kost dan stap 15 mag */
    const RONDE_TE_GROOT = ['1nb1kb1r/r2p3p/5p1n/pP2pPp1/PPpPq2P/N5P1/1B2N2R/1R1QKB2 w - - 0 1',
      '1r3bnr/3ppk2/1p1q2p1/p1n4p/p3PpPP/1PP2P2/4N3/R1B1K2b b - - 1 22'];

    regel('[7.6.6] een stap die zoekt, kijkt naar hoogstens zijn grens plus 256 posities, en past de eerste ronde van een halve zet daar niet in, dan maakt hij die ronde er nog bij af; tegen een kale koning elke stap ertussen hoogstens 12.000 of zijn hogere grens, plus 256', function (check) {
      if (!bestaat(check)) return;
      const telt = function (S, stap) {
        E.clearTT();
        const n0 = E.nodesSearched();
        E.turboZet(S, stap, vast(1), RUIM);
        return E.nodesSearched() - n0;
      };
      const eersteRonde = function (S) { E.clearTT(); return E.think(S, RUIM, 1).nodes; };
      const zoekStellingen = alleen(BUITEN_BOEK).concat(RONDE_TE_GROOT.map(function (fen) { return [fen, E.parseFEN(fen)]; }));
      for (const [naam, S] of zoekStellingen) {
        const ronde = eersteRonde(S);
        for (let stap = 15; stap <= 21; stap++) {
          const grens = stap === 21 ? E.SUPER_NODES : E.TURBO_STAPPEN[stap - 1].knopen, erbij = ronde > grens ? ronde : 0, n = telt(S, stap);
          check(naam + ', stap ' + stap + ': ' + n + ' van ' + grens + (erbij ? ' plus de eerste ronde van ' + erbij : ''), n <= grens + 256 + erbij);
        }
      }
      const grens15 = E.TURBO_STAPPEN[14].knopen;
      for (const fen of RONDE_TE_GROOT) {
        const S = E.parseFEN(fen), ronde = eersteRonde(S), n = telt(S, 15);
        check(fen + ': de eerste ronde alleen kost ' + ronde + ' posities, meer dan de ' + grens15 + ' van stap 15', ronde > grens15);
        check(fen + ', stap 15: ' + n + ' posities, meer dan de grens plus 256 en hoogstens de grens plus 256 plus de eerste ronde', n > grens15 + 256 && n <= grens15 + 256 + ronde);
      }
      for (const fen of [KALE_KONING, KALE_KONING_TOREN]) {
        const S = E.parseFEN(fen);
        for (let stap = 2; stap <= 20; stap++) {
          const grens = Math.max(E.TURBO_STAPPEN[stap - 1].knopen || 0, E.TURBO_BARE_NODES), n = telt(S, stap);
          check(fen + ', stap ' + stap + ': ' + n + ' van ' + grens, n <= grens + 256);
        }
      }
    });

    regel('[7.6.7] dezelfde stelling en hetzelfde zaad geven met een lege tabel twee keer dezelfde zet, bij elke stap', function (check) {
      if (!bestaat(check)) return;
      for (const [naam, S] of alleen(['Italiaans', '18 zetten zomaar', 'kale koning'])) {
        for (let stap = 1; stap <= 21; stap++) {
          for (const zaad of [7, 8]) {
            E.clearTT();
            const a = E.turboZet(S, stap, vast(zaad), RUIM);
            E.clearTT();
            const b = E.turboZet(S, stap, vast(zaad), RUIM);
            check(naam + ', stap ' + stap + ', zaad ' + zaad + ': ' + sleutel(a) + ' en ' + sleutel(b), !!a && sleutel(a) === sleutel(b));
          }
        }
      }
    });

    regel('[7.6.8] hoe een zet gekozen is: uit het boek, zomaar of door vooruit te kijken; een slag die Slaapkop Turbo met opzet kiest, is vooruitkijken', function (check) {
      if (!bestaat(check)) return;
      const metNiveau = function (S, niveau, rng) {
        const keuze = {}, m = E.pickMove(S, niveau, rng, RUIM, keuze);
        return { zet: sleutel(m), hoe: keuze.hoe };
      };
      const I = speel(E.newGame(), ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4']), boek = E.bookMoves(I), l = E.legalMoves(I);
      for (const stap of [6, 10, 11, 12, 14, 15, 20, 21]) {
        const r = metStap(I, stap, immer(0.99));
        check('stap ' + stap + ' in het Italiaans: ' + r.zet + ' uit het boek (' + r.hoe + ')', r.hoe === 'boek' && boek.has(r.zet));
      }
      check('pickMove zegt het ook, bij Turbo en Super Turbo', metNiveau(I, 2, immer(0.99)).hoe === 'boek' && metNiveau(I, 3, immer(0.99)).hoe === 'boek');

      const B = E.newGame();
      let r = metStap(B, 1, rij([0.1, 0.5]));
      check('Slaapkop Turbo trekt een zet zomaar: ' + r.zet + ' (' + r.hoe + ')', r.hoe === 'toeval' && r.zet === E.moveKey(E.legalMoves(B)[10]));
      for (const stap of [2, 3, 6, 7, 8, 9, 10]) {
        r = metStap(I, stap, rij([0.01, 0.5]));
        check('stap ' + stap + ' doet een zet zomaar, ook als het boek een zet weet: ' + r.zet + ' (' + r.hoe + ')',
          r.hoe === 'toeval' && r.zet === E.moveKey(l[Math.floor(0.5 * l.length)]));
      }

      const V = zomaar(42, 8);
      if (!check('testopzet: de witte dame op h5 kan de vrije zwarte dame op h4 slaan',
        E.toFEN(V) === 'rnb1kbnr/pp1p1p1p/2p1p1p1/7Q/7q/4P1PN/PPPP1P1P/RNB1KB1R w KQkq - 0 5')) return;
      r = metStap(V, 1, rij([0.1, 0.2]));
      check('Slaapkop Turbo slaat tussen zijn zetten zomaar met opzet de vrije dame: ' + r.zet + ' (' + r.hoe + ')', r.zet === 'h5h4' && r.hoe === 'zoek');
      r = metStap(V, 1, rij([0.1, 0.7, 0]));
      check('met het andere toeval een zet zomaar: ' + r.zet + ' (' + r.hoe + ')', r.zet === E.moveKey(E.legalMoves(V)[0]) && r.hoe === 'toeval');
      check('pickMove zegt hetzelfde', metNiveau(V, 1, rij([0.1, 0.2])).hoe === 'zoek' && metNiveau(V, 1, rij([0.1, 0.7, 0])).hoe === 'toeval');

      const Z = zomaar(18, 18);
      for (let stap = 1; stap <= 21; stap++) {
        r = metStap(Z, stap, immer(0.99));
        check('stap ' + stap + ' buiten het boek, zonder zet zomaar: ' + r.zet + ' (' + r.hoe + ')', r.hoe === 'zoek');
      }
      const K = E.parseFEN(KALE_KONING);
      for (let stap = 2; stap <= 20; stap++) {
        r = metStap(K, stap, immer(0));
        check('stap ' + stap + ' tegen een kale koning: ' + r.zet + ' (' + r.hoe + ')', r.hoe === 'zoek');
      }
    });

    regel('[7.6.9] tegen een kale koning zoekt elke stap ertussen genoeg om mat te zetten, ook als het toeval een zet zomaar zegt; stap 12 zet mat', function (check) {
      if (!bestaat(check)) return;
      for (const fen of [KALE_KONING, KALE_KONING_TOREN]) {
        const S = E.parseFEN(fen);
        for (let stap = 2; stap <= 20; stap++) {
          const knopen = Math.max(E.TURBO_STAPPEN[stap - 1].knopen || 0, E.TURBO_BARE_NODES);
          E.clearTT();
          const verwacht = sleutel(E.think(S, RUIM, 8, { nodes: knopen }).m);
          E.clearTT();
          const n0 = E.nodesSearched();
          let zet = '';
          try { zet = sleutel(E.turboZet(S, stap, rij([]), RUIM)); } catch (e) { zet = e.message; }
          const n = E.nodesSearched() - n0;
          check(fen + ', stap ' + stap + ': ' + zet + ', de zet van ' + knopen + ' posities zoeken zonder toeval (' + verwacht + ')', zet === verwacht);
          if (knopen > E.TURBO_BARE_NODES) check(fen + ', stap ' + stap + ' zoekt op zijn eigen grens, verder dan 12.000 (' + n + ')', n > E.TURBO_BARE_NODES + 256);
        }
      }
      /* beide kanten spelen stap 12; alleen wie tegen de kale koning speelt, zoekt extra */
      const S = E.parseFEN('3qk3/8/8/8/4K3/8/8/8 w - - 0 1'), rng = vast(12);
      let st = E.gameStatus(S);
      for (let ply = 0; ply < 100 && !st.over; ply++) {
        E.makeMove(S, E.turboZet(S, 12, rng, RUIM));
        st = E.gameStatus(S);
      }
      check('stap 12 zet mat met een dame binnen 50 zetten (' + (st.reason || 'niet') + ')', st.over && st.reason === 'mat' && st.result === 'b');
    });

    regel('[7.6.10] een stap ertussen die zetten scoort, kiest met het toeval uit de zetten binnen zijn marge na zijn eigen aantal halve zetten', function (check) {
      if (!bestaat(check)) return;
      const keus = function (S, diepte, marge, x) {
        const sc = E.rootScores(S, diepte), top = sc.filter(function (y) { return y.score >= sc[0].score - marge; });
        return E.moveKey(top[Math.floor(x * top.length)].m);
      };
      /* de marge van de stap eronder, of die van Turbo */
      const MARGE_ERONDER = { 5: E.TURBO_STAPPEN[3].marge, 12: 80, 13: E.TURBO_STAPPEN[11].marge, 14: E.TURBO_STAPPEN[12].marge };
      const andereDiepte = {}, andereMarge = {};
      for (const [naam, S] of [['14 zetten zomaar met zaad 3', zomaar(3, 14)], ['10 zetten zomaar met zaad 5', zomaar(5, 10)]]) {
        check('testopzet: ' + naam + ' staat buiten het boek', E.bookMove(S, immer(0)) === null);
        for (let stap = 2; stap <= 14; stap++) {
          const st = E.TURBO_STAPPEN[stap - 1];
          if (st.niveau) continue;
          for (const x of [0, 0.999]) {
            const verwacht = keus(S, st.diepte, st.marge, x);
            let zet = '';
            try { zet = sleutel(E.turboZet(S, stap, rij(st.dut ? [0.999, x] : [x]), RUIM)); } catch (e) { zet = e.message; }
            check(naam + ', stap ' + stap + ', toeval ' + x + ': ' + zet + ' (' + verwacht + ')', zet === verwacht);
            if (verwacht !== keus(S, 3 - st.diepte, st.marge, x)) andereDiepte[stap] = true;
            if (MARGE_ERONDER[stap] !== undefined && verwacht !== keus(S, st.diepte, MARGE_ERONDER[stap], x)) andereMarge[stap] = true;
          }
        }
      }
      for (let stap = 2; stap <= 14; stap++) {
        if (E.TURBO_STAPPEN[stap - 1].niveau) continue;
        check('testopzet: bij stap ' + stap + ' kiest een halve zet meer of minder een andere zet', !!andereDiepte[stap]);
        if (MARGE_ERONDER[stap] !== undefined) check('testopzet: bij stap ' + stap + ' kiest de marge van de stap eronder een andere zet', !!andereMarge[stap]);
      }
    });

    regel('[7.6.11] een stap doet een zet zomaar precies als het toeval onder zijn eigen kans valt, en alleen een stap met boek speelt uit het boek', function (check) {
      if (!bestaat(check)) return;
      const Z = zomaar(18, 18), lz = E.legalMoves(Z), zomaarZet = E.moveKey(lz[Math.floor(0.5 * lz.length)]);
      for (let stap = 2; stap <= 20; stap++) {
        const st = E.TURBO_STAPPEN[stap - 1];
        if (st.niveau) continue;
        if (st.dut) {
          /* net onder en net boven de eigen kans: elke buurstap heeft een kans buiten dat stukje */
          let r = metStap(Z, stap, rij([st.dut - 0.001, 0.5]));
          check('stap ' + stap + ', toeval net onder ' + st.dut + ': een zet zomaar (' + r.zet + ', ' + r.hoe + ')', r.hoe === 'toeval' && r.zet === zomaarZet);
          r = metStap(Z, stap, rij([st.dut + 0.001, 0.5]));
          check('stap ' + stap + ', toeval net boven ' + st.dut + ': geen zet zomaar (' + r.zet + ', ' + r.hoe + ')', r.hoe === 'zoek');
        } else {
          let r = { hoe: '' };
          try { r = metStap(Z, stap, rij(st.knopen ? [] : [0])); } catch (e) { r.hoe = e.message; }
          check('stap ' + stap + ' zonder kans: ook bij toeval 0 geen zet zomaar en geen toevalsgetal ervoor (' + r.hoe + ')', r.hoe === 'zoek');
        }
      }
      const I = speel(E.newGame(), ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4']), boek = E.bookMoves(I);
      for (let stap = 2; stap <= 20; stap++) {
        const st = E.TURBO_STAPPEN[stap - 1];
        if (st.niveau) continue;
        const r = metStap(I, stap, immer(0.99));
        if (st.boek) check('stap ' + stap + ' speelt in het Italiaans uit het boek (' + r.zet + ', ' + r.hoe + ')', r.hoe === 'boek' && boek.has(r.zet));
        else check('stap ' + stap + ' heeft geen boek en kijkt in het Italiaans vooruit (' + r.zet + ', ' + r.hoe + ')', r.hoe === 'zoek');
      }
    });

    regel('[7.6.12] een stap die zoekt, speelt met een lege tabel de zet van think met zijn eigen aantal posities en kijkt naar evenveel posities', function (check) {
      if (!bestaat(check)) return;
      for (const [naam, S] of alleen(['8 zetten zomaar', '12 zetten zomaar'])) {
        const tellingen = [];
        for (let stap = 15; stap <= 20; stap++) {
          const knopen = E.TURBO_STAPPEN[stap - 1].knopen;
          E.clearTT();
          const t = E.think(S, RUIM, 8, { nodes: knopen });
          E.clearTT();
          const n0 = E.nodesSearched();
          let zet = '';
          try { zet = sleutel(E.turboZet(S, stap, rij([]), RUIM)); } catch (e) { zet = e.message; }
          const n = E.nodesSearched() - n0;
          check(naam + ', stap ' + stap + ': ' + zet + ' na ' + n + ' posities; think met ' + knopen + ': ' + sleutel(t.m) + ' na ' + t.nodes, zet === sleutel(t.m) && n === t.nodes);
          tellingen.push(t.nodes);
        }
        check('testopzet: in ' + naam + ' kijken stappen naast elkaar naar verschillend veel posities (' + tellingen.join(', ') + ')',
          tellingen.every(function (n, i) { return i === 0 || n !== tellingen[i - 1]; }));
      }
    });
  }

  /* 7.13: wat Turbo bij het terugkijken zegt dat hij vooruitkijkt, vanaf de stelling na zijn zet */

  {
    const RUIM = 60000;
    const bestaat = function (check) { return check('turboPlan bestaat', typeof E.turboPlan === 'function'); };
    const sleutel = function (m) { return m ? E.moveKey(m) : '-'; };
    const PUNT = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
    /* de stukken op het bord geteld met de tabel van de kinderen, voor wit */
    const telling = function (S) {
      let v = 0;
      for (let sq = 0; sq < 128; sq++) { const p = !(sq & 0x88) && S.board[sq]; if (p) v += PUNT[p.toLowerCase()] * (E.isWhitePiece(p) ? 1 : -1); }
      return v;
    };
    /* een zet van Turbo: de stelling ervoor (met de zetten van het potje, als dat er is) en de zet */
    const MET_SLAGEN = ['e2e4', 'd7d5', 'a2a3', 'd5e4', 'b1c3', 'g8f6', 'd2d3', 'e4d3', 'f1d3', 'd8d3', 'c2d3', 'e7e5',
      'c1g5', 'f8a3', 'a1a3', 'b8c6', 'g5f6', 'g7f6', 'c3d5', 'h8g8', 'd5f6', 'e8e7', 'f6g8', 'e7e6'];
    const TWINTIG = ['e2e4', 'e7e5', 'g1f3', 'g8f6', 'f1c4', 'f8c5', 'b1c3', 'b8c6', 'd2d3', 'd7d6',
      'c1g5', 'c8g4', 'h2h3', 'h7h6', 'g5h4', 'g4h5', 'a2a3', 'a7a6', 'b2b4', 'b7b5'];
    /* na 10.Pa4 Pxc2+ 11.Kd1 Lg4 12.Df3 Pf2+ zet Turbo over twee zetten mat */
    const MAT_LATER = ['b1c3', 'd7d5', 'e2e3', 'b8a6', 'e3e4', 'g8f6', 'f2f4', 'f6e4', 'b2b3', 'd8d6', 'd1e2', 'd6c6', 'e2e3', 'a6b4',
      'c3a4', 'b4c2', 'e1d1', 'c8g4', 'e3f3', 'e4f2'];
    const uitPotje = function (zetten, ply) { const S = speel(E.newGame(), zetten.slice(0, ply)); return { S: S, m: zet(S, zetten[ply]) }; };
    const uitFen = function (fen, k) { const S = E.parseFEN(fen); return { S: S, m: zet(S, k) }; };
    /* f(S) met de zet van Turbo op het bord, daarna staat de stelling weer zoals ze was */
    const naZet = function (x, f) { E.makeMove(x.S, x.m); try { return f(x.S); } finally { E.unmakeMove(x.S); } };
    /* de lijn op het bord na de zet van Turbo; f(S) aan het eind */
    const aanHetEind = function (x, zetten, f) {
      return naZet(x, function (S) {
        const gezet = [];
        try {
          for (const k of zetten) { const m = E.legalMoves(S).find(function (y) { return E.moveKey(y) === k; }); if (!m) return f(null); E.makeMove(S, m); gezet.push(m); }
          return f(S);
        } finally { for (let i = 0; i < gezet.length; i++) E.unmakeMove(S); }
      });
    };
    /* de zoektocht van de stap vanaf na de zet, met een lege tabel */
    const zoektocht = function (x, knopen) { return naZet(x, function (S) { E.clearTT(); return E.think(S, RUIM, 8, { nodes: knopen }); }); };
    const ZOEKGRENS = function (stap) { return stap === 21 ? E.SUPER_NODES : E.TURBO_STAPPEN[stap - 1].knopen; };
    const KALE_KONING = '3qk3/8/8/8/4K3/8/8/8 b - - 0 1';
    /* Tb7-b2: na elke zet van wit zet Ta1 mat. Ta7-a1 is zelf mat. Td8-d4: wit geeft Ta8+, zwart zet Td8 ertussen, en Txd8 is mat. */
    const MAT_METEEN = '2k5/rr6/8/8/8/7P/8/7K b - - 0 1', MAT_NU = '2k5/r7/8/8/8/7P/1r6/7K b - - 0 1', TURBO_MAT = '3r3k/6pp/8/8/8/8/8/R5K1 b - - 0 1';

    regel('[7.13.1] hoe een stap vanaf de stelling na zijn zet vooruitkijkt: 1 tot en met 5 een halve zet, 6 tot en met 14 twee, 15 tot en met 21 zoeken; ' +
      'tegen een kale koning zoekt elke stap van 2 tot en met 20 op minstens 12.000 posities of zijn hogere grens, stap 21 op zijn eigen grens en stap 1 niet', function (check) {
      if (!bestaat(check)) return;
      const x = uitPotje(MET_SLAGEN, 3), soorten = [];
      for (let stap = 1; stap <= 21; stap++) soorten.push(E.turboPlan(x.S, x.m, stap).kijk);
      const verwacht = [];
      for (let stap = 1; stap <= 21; stap++) verwacht.push(stap <= 5 ? 'een' : stap <= 14 ? 'twee' : 'zoek');
      check('per stap (' + soorten.join(' ') + ')', soorten.join(' ') === verwacht.join(' '));
      const K = uitFen(KALE_KONING, 'd8d2');
      check('testopzet: wit heeft alleen een koning', E.piecesOf(K.S, 'w').length === 1);
      const grenzen = {};
      for (const stap of [1, 2, 5, 6, 10, 11, 14, 15, 18, 19, 20, 21]) {
        const r = E.turboPlan(K.S, K.m, stap);
        if (stap === 1) { check('kale koning, stap 1 kijkt een halve zet (' + r.kijk + ')', r.kijk === 'een' && r.nodes === 0); continue; }
        const grens = stap === 21 ? E.SUPER_NODES : Math.max(E.TURBO_STAPPEN[stap - 1].knopen || 0, E.TURBO_BARE_NODES), t = zoektocht(K, grens);
        grenzen[grens] = t.nodes;
        check('kale koning, stap ' + stap + ' zoekt op ' + grens + ' posities (' + r.kijk + ', ' + r.nodes + ' tegen ' + t.nodes + ')', r.kijk === 'zoek' && r.nodes === t.nodes);
      }
      const n = Object.keys(grenzen).map(function (g) { return grenzen[g]; });
      check('testopzet: elke grens kijkt hier naar een ander aantal posities (' + n.join(', ') + ')', n.length === 4 && n.every(function (a, i) { return n.indexOf(a) === i; }));
    });

    regel('[7.13.2] wat hij verwacht: bij een halve zet niets, bij twee het beste antwoord van een halve zet vanaf na zijn zet, en bij zoeken een legale lijn ' +
      'die begint met de zet van de zoektocht van de stap vanaf na zijn zet, met een lege tabel en na evenveel posities; de stelling blijft staan', function (check) {
      if (!bestaat(check)) return;
      const zetten = [['met slagen, 2...dxe4', uitPotje(MET_SLAGEN, 3)], ['met slagen, 9...gxf6', uitPotje(MET_SLAGEN, 17)], ['twintig, 10...b5', uitPotje(TWINTIG, 19)],
        ['kale koning', uitFen(KALE_KONING, 'd8d2')]];
      for (const [naam, x] of zetten) {
        const fen = E.toFEN(x.S), lengte = x.S.hist.length;
        for (const stap of [1, 5, 11, 14, 15, 16, 19, 21]) {
          const r = E.turboPlan(x.S, x.m, stap), wie = naam + ', stap ' + stap + ' (' + r.kijk + ': ' + r.zetten.join(' ') + ')';
          check(wie + ': de stelling blijft staan', E.toFEN(x.S) === fen && x.S.hist.length === lengte);
          if (r.kijk === 'een') { check(wie + ': niets', r.zetten.length === 0 && r.nodes === 0); continue; }
          if (r.kijk === 'twee') {
            const beste = naZet(x, function (S) { return E.moveKey(E.rootScores(S, 1)[0].m); });
            check(wie + ': het beste antwoord ' + beste, r.zetten.length === 1 && r.zetten[0] === beste);
            continue;
          }
          const grens = E.piecesOf(x.S, 'w').length === 1 && stap < 21 ? Math.max(ZOEKGRENS(stap) || 0, E.TURBO_BARE_NODES) : ZOEKGRENS(stap), t = zoektocht(x, grens);
          check(wie + ': begint met de zet van de zoektocht, ' + sleutel(t.m) + ', na evenveel posities (' + r.nodes + ' tegen ' + t.nodes + ')',
            r.zetten[0] === sleutel(t.m) && r.nodes === t.nodes);
          check(wie + ': de lijn is legaal', aanHetEind(x, r.zetten, function (S) { return !!S; }));
        }
      }
    });

    regel('[7.13.3] het getal is wat Turbo aan het eind van de lijn meer heeft dan voor zijn zet, in punten van de tabel en met de open slagen uitgespeeld', function (check) {
      if (!bestaat(check)) return;
      /* 2...dxe4 op stap 15: de lijn eindigt zonder slag; 9...gxf6 op stap 15 en 10...b5 op stap 15 eindigen met een slag die nog open staat */
      const gevallen = [['2...dxe4', uitPotje(MET_SLAGEN, 3), 15, false], ['9...gxf6', uitPotje(MET_SLAGEN, 17), 15, true], ['10...b5', uitPotje(TWINTIG, 19), 15, true],
        ['2...dxe4 op stap 21', uitPotje(MET_SLAGEN, 3), 21, false]];
      for (const [naam, x, stap, open] of gevallen) {
        const r = E.turboPlan(x.S, x.m, stap), voor = -telling(x.S);
        const eind = aanHetEind(x, r.zetten, function (S) { return { stuk: -telling(S), uit: -E.forcedPoints(S) / 100 }; });
        const wie = naam + ' (' + r.zetten.join(' ') + ', ' + r.punten + ')';
        check(wie + ': testopzet: aan het eind staat ' + (open ? 'een slag open die de telling verandert' : 'geen slag open'), (eind.uit !== eind.stuk) === open);
        check(wie + ': het verschil met voor de zet, ' + (eind.uit - voor), r.punten === eind.uit - voor);
        if (!open) check(wie + ': de stukken aan het eind geteld, ' + (eind.stuk - voor), r.punten === eind.stuk - voor);
      }
      const x = uitPotje(MET_SLAGEN, 9), r = E.turboPlan(x.S, x.m, 11);
      check('ook bij twee halve zetten: 5...Dxd3 6.Dxd3 kost Turbo de dame voor een loper (' + r.zetten.join(' ') + ', ' + r.punten + ')', r.zetten[0] === 'd1d3' && r.punten === -6);
    });

    regel('[7.13.4] mat in de lijn: meteen na de zet die hij noemt, later, met zijn zet zelf, en een lijn waarin Turbo zelf mat staat, heeft geen getal en geen mat', function (check) {
      if (!bestaat(check)) return;
      const eindigt = function (x, r) { return aanHetEind(x, r.zetten, function (S) { const st = E.gameStatus(S); return st.over ? st.reason + ' ' + st.result : 'open'; }); };
      for (const stap of [15, 21]) {
        let x = uitFen(MAT_METEEN, 'b7b2'), r = E.turboPlan(x.S, x.m, stap);
        check('stap ' + stap + ', Tb2: ' + r.zetten.join(' ') + ' en dan mat (' + r.mat + ', ' + r.punten + ')', r.zetten.length === 2 && r.zetten[1] === 'a7a1' && r.mat === 2 &&
          r.punten === null && eindigt(x, r) === 'mat b');
        x = uitPotje(MAT_LATER, 19);
        r = E.turboPlan(x.S, x.m, stap);
        check('stap ' + stap + ', 10...Pf2+: mat na ' + r.mat + ' halve zetten (' + r.zetten.join(' ') + ')', r.mat === r.zetten.length && r.mat >= 4 && r.mat % 2 === 0 &&
          r.punten === null && eindigt(x, r) === 'mat b');
        x = uitFen(MAT_NU, 'a7a1');
        r = E.turboPlan(x.S, x.m, stap);
        check('stap ' + stap + ', Ta1 is zelf mat: geen lijn, mat na 0 (' + JSON.stringify(r) + ')', r.zetten.length === 0 && r.mat === 0 && r.punten === null && r.nodes === 0);
        x = uitFen(TURBO_MAT, 'd8d4');
        r = E.turboPlan(x.S, x.m, stap);
        check('stap ' + stap + ', Td4: de lijn eindigt met Turbo mat, zonder getal en zonder mat (' + r.zetten.join(' ') + ', ' + r.mat + ', ' + r.punten + ')',
          r.mat === null && r.punten === null && eindigt(x, r) === 'mat w');
      }
      const x = uitFen(MAT_NU, 'a7a1');
      for (const stap of [1, 11]) {
        const r = E.turboPlan(x.S, x.m, stap);
        check('stap ' + stap + ', Ta1 is zelf mat (' + JSON.stringify(r) + ')', r.zetten.length === 0 && r.mat === 0);
      }
      const y = uitFen(MAT_METEEN, 'b7b2'), r = E.turboPlan(y.S, y.m, 11);
      check('stap 11 kijkt bij Tb2 niet verder dan het antwoord en ziet de mat niet (' + JSON.stringify(r) + ')', r.zetten.length === 1 && r.mat === null);
    });

    regel('[7.13.5] hij kijkt naar hoogstens de grens van de stap plus 256 posities (of de eerste ronde), de tabel van een potje dat loopt blijft dezelfde, ' +
      'en dezelfde vraag geeft hetzelfde antwoord, met die tabel leeg of vol', function (check) {
      if (!bestaat(check)) return;
      for (const [naam, x] of [['met slagen, 2...dxe4', uitPotje(MET_SLAGEN, 3)], ['twintig, 6...Lh5', uitPotje(TWINTIG, 15)]]) {
        const ronde = naZet(x, function (S) { E.clearTT(); return E.think(S, RUIM, 1).nodes; });
        for (let stap = 15; stap <= 21; stap++) {
          const grens = ZOEKGRENS(stap), n0 = E.nodesSearched(), r = E.turboPlan(x.S, x.m, stap), erbij = ronde > grens ? ronde : 0;
          check(naam + ', stap ' + stap + ': ' + r.nodes + ' van ' + grens, r.nodes <= grens + 256 + erbij && E.nodesSearched() - n0 >= r.nodes);
        }
      }
      /* de tabel van een potje: een tweede zoektocht in dezelfde stelling kijkt dankzij de tabel naar minder posities */
      const x = uitPotje(MET_SLAGEN, 3), q = function () { return naZet(x, function (S) { const t = E.think(S, RUIM, 8, { nodes: 3000 }); return sleutel(t.m) + ' ' + t.score + ' ' + t.depth + ' ' + t.nodes; }); };
      E.clearTT();
      q();
      const warm = q();
      E.clearTT();
      const koud = q();
      q();
      const drieKeer = q();
      check('testopzet: de tabel van het potje beslist mee (' + koud + ' / ' + warm + ' / ' + drieKeer + ')', koud !== warm && warm !== drieKeer);
      for (const stap of [15, 21]) {
        E.clearTT();
        q();
        E.turboPlan(x.S, x.m, stap);
        check('stap ' + stap + ': na de vraag vindt Turbo in de tabel van het potje wat erin stond', q() === warm);
      }
      for (const [naam, y] of [['met slagen, 2...dxe4', x], ['10...Pf2+', uitPotje(MAT_LATER, 19)], ['kale koning', uitFen(KALE_KONING, 'd8d2')]]) {
        for (const stap of [11, 15, 19, 21]) {
          E.clearTT();
          const a = JSON.stringify(E.turboPlan(y.S, y.m, stap));
          naZet(y, function (S) { E.think(S, RUIM, 8, { nodes: 20000 }); });
          const b = JSON.stringify(E.turboPlan(y.S, y.m, stap));
          check(naam + ', stap ' + stap + ': twee keer hetzelfde, met de tabel leeg en vol (' + a + ')', a === b);
        }
      }
    });

    regel('[7.13.6] think met een eigen tabel en een lijn geeft dezelfde zet, score, diepte en posities, en de lijn begint met zijn zet en eindigt in een stelling ' +
      'met die score', function (check) {
      if (!check('think geeft een lijn', !!E.think(E.newGame(), RUIM, 1, { tabel: new Map(), lijn: true }).lijn)) return;
      const fens = [SUPER_FEN, STIL_FEN, KALE_KONING, 'r1b1kb1r/pppp1pp1/4pq1p/4N3/1n1P4/P1n1B3/1PPQPPPP/1R2KB1R w - - 0 1'];
      for (const fen of fens) {
        for (const knopen of [1500, 12000, 55000]) {
          const S = E.parseFEN(fen), kant = S.turn;
          E.clearTT();
          const a = E.think(S, RUIM, 8, { nodes: knopen }), b = E.think(S, RUIM, 8, { nodes: knopen, tabel: new Map(), lijn: true });
          const wie = fen + ', ' + knopen + ': ' + sleutel(a.m) + ' ' + a.score + ' ' + a.depth + ' ' + a.nodes + ' tegen ' + sleutel(b.m) + ' ' + b.score + ' ' + b.depth + ' ' + b.nodes;
          check(wie, sleutel(a.m) === sleutel(b.m) && a.score === b.score && a.depth === b.depth && a.nodes === b.nodes && !('lijn' in a));
          const lijn = b.lijn || [];
          for (const m of lijn) E.makeMove(S, m);
          const blad = E.search(S, 0, -Infinity, Infinity, 0) * (S.turn === kant ? 1 : -1);
          for (let i = 0; i < lijn.length; i++) E.unmakeMove(S);
          check(wie + ': de lijn ' + lijn.map(E.moveKey).join(' ') + ' begint met de zet en eindigt met de score (' + blad + ')', lijn.length >= b.depth && lijn[0] === b.m && blad === b.score);
        }
      }
    });
  }

  /* ---------- 5.8: het sleutelmoment van een potje ---------- */

  regel('[5.8] sleutelmoment: wie een paard laat hangen, krijgt "hang" bij die zet', function (check) {
    /* 1.Pf3 e6 2.Pg5? Dxg5: het paard op g5 heeft geen dekking */
    const S = speel(E.newGame(), ['g1f3', 'e7e6', 'f3g5', 'd8g5', 'd2d4']);
    const k = E.keyMoment(S);
    check('er is een moment', !!k);
    check('van de soort hang, bij zet 2 (' + JSON.stringify(k) + ')', !!k && k.kind === 'hang' && k.moveNo === 2);
  });

  regel('[5.8] sleutelmoment: wie mat in één toelaat, krijgt "mat" bij die zet', function (check) {
    const S = speel(E.newGame(), ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    const k = E.keyMoment(S);
    check('van de soort mat, bij zet 2 (' + JSON.stringify(k) + ')', !!k && k.kind === 'mat' && k.moveNo === 2);
  });

  regel('[5.8] sleutelmoment: een verloren ruil, een gemiste dame, een gewonnen dame, en een rustig potje zonder moment', function (check) {
    const soort = function (fen, zetten) {
      const S = speel(E.parseFEN(fen), zetten), voor = E.toFEN(S), k = E.keyMoment(S);
      check('het bord blijft zoals het was', E.toFEN(S) === voor);
      return k;
    };
    /* Dxd4 slaat een paard dat de pion e5 dekt; de dame is zelf gedekt, dus geen hangend stuk */
    let k = soort('4k3/8/8/4p3/3n4/5N2/8/3QK3 w - - 0 1', ['d1d4', 'e5d4', 'f3d4']);
    check('een ruil die ruim 2 punten kost (' + JSON.stringify(k) + ')', !!k && k.kind === 'ruil' && k.moveNo === 1 && k.loss >= 200);
    k = soort(E.START_FEN, ['e2e4', 'e7e5', 'g1f3', 'd8g5', 'd2d3', 'g5g6']);
    check('de dame op g5 stond gratis en d3 liet haar staan (' + JSON.stringify(k) + ')', !!k && k.kind === 'gemist' && k.moveNo === 3 && k.sq === 'g5');
    k = soort(E.START_FEN, ['e2e4', 'e7e5', 'g1f3', 'd8g5', 'f3g5']);
    check('Pxg5 wint de dame (' + JSON.stringify(k) + ')', !!k && k.kind === 'goed' && k.moveNo === 3);
    k = soort(E.START_FEN, ['e2e4', 'e7e5', 'g1f3', 'b8c6']);
    check('een rustig begin heeft geen moment', k === null);
  });

  regel('[5.8] sleutelmoment: een gedekte pion slaan is een ruil, een vluchtende dame mist niets, en de verdediger die wegging krijgt een naam', function (check) {
    /* Dxd5 slaat een pion die c6 dekt; de les is de gedekte pion, niet een hangend stuk */
    let k = E.keyMoment(speel(E.parseFEN('4k3/8/2p5/3p4/8/8/8/3QK3 w - - 0 1'), ['d1d5', 'c6d5']));
    check('Dxd5, cxd5: een ruil (' + JSON.stringify(k) + ')', !!k && k.kind === 'ruil' && k.moveNo === 1);
    /* de dame vlucht voor het paard; Txa8 zou de dame kosten, dus niets gemist */
    k = E.keyMoment(speel(E.parseFEN('b7/8/7k/4n3/8/3Q4/8/R3K3 w - - 0 1'), ['d3d1']));
    check('Dd1 terecht: geen gemiste loper (' + JSON.stringify(k) + ')', k === null || k.kind !== 'gemist');
    /* met de koning op e8 geeft Txa8 schaak: dan moet zwart eerst de koning redden, en wint wit de loper wel */
    k = E.keyMoment(speel(E.parseFEN('b3k3/8/8/4n3/8/3Q4/8/R3K3 w - - 0 1'), ['d3d1']));
    check('Dd1 naast Txa8+: wel een gemiste loper (' + JSON.stringify(k) + ')', !!k && k.kind === 'gemist' && k.sq === 'a8');
    /* de loper op f4 dekte het paard op e5 en ging weg; de toren pakt het paard */
    k = E.keyMoment(speel(E.parseFEN('4r1k1/8/8/4N3/5B2/8/8/6K1 w - - 0 1'), ['f4c1', 'e8e5']));
    check('Lc1: hang, en de loper die dekte heeft een naam (' + JSON.stringify(k) + ')',
      !!k && k.kind === 'hang' && k.defender === 'loper' && k.moved === true && k.piece === 'paard');
  });

  regel('[5.8] sleutelmoment: wie zelf naar een ongedekt veld gaat, liet geen verdediger weggaan; een verdediger die bleef staan ging niet weg; terugslaan elders is geen ruil; 2 punten minder is niets gemist', function (check) {
    const moment = function (fen, k) { const S = E.parseFEN(fen); return E.moveMoment(S, zet(S, k)); };
    for (const [fen, k, stuk, het] of [['4k3/8/8/3p4/8/2N5/8/4K3 w - - 0 1', 'c3e4', 'paard', 'het'],
      ['4r1k1/8/8/8/8/8/3B4/6K1 w - - 0 1', 'd2e3', 'loper', 'de'], ['4k3/8/2p5/8/8/8/8/3QK3 w - - 0 1', 'd1d5', 'dame', 'de']]) {
      const m = moment(fen, k);
      check(k + ': ' + het + ' ' + stuk + ' hangt, zonder verdediger (' + JSON.stringify(m) + ')',
        !!m && m.kind === 'hang' && m.piece === stuk && m.defender === null && m.moved === false);
    }
    const j = E.keyMoment(speel(E.newGame(), ['g1f3', 'e7e6', 'f3g5', 'd8g5', 'd2d4']));
    check('1.Pf3 e6 2.Pg5 Dxg5: zonder verdediger (' + JSON.stringify(j) + ')', !!j && j.kind === 'hang' && j.defender === null && j.moved === false);
    /* de loper zet zich op e3 tussen de toren op e1 en het paard op e5 */
    let m = moment('4r1k1/8/8/4N3/8/8/8/2B1R1K1 w - - 0 1', 'c1e3');
    check('Le3: de toren dekte het paard en bleef staan (' + JSON.stringify(m) + ')',
      !!m && m.kind === 'hang' && m.piece === 'paard' && m.defender === 'toren' && m.moved === false);
    /* Dxd5 laat de toren op a1 alleen; Txa1+ is voor Turbo beter dan cxd5 */
    m = moment('r3k3/8/2p5/3p4/8/8/8/R2QK3 w - - 0 1', 'd1d5');
    check('Dxd5, Txa1+: geen ruil maar de toren die de dame dekte (' + JSON.stringify(m) + ')',
      !!m && m.kind === 'hang' && m.sq === 'a1' && m.piece === 'toren' && m.defender === 'dame' && m.moved === true);
    /* een pion slaan terwijl een paard vrij staat: 2 punten minder, onder de grens van 2,5 */
    m = moment('1k6/8/8/7p/n7/8/8/3Q2K1 w - - 0 1', 'd1h5');
    check('Dxh5 naast het vrije paard op a4: geen moment (' + JSON.stringify(m) + ')', m === null);
  });

  regel('[5.8] sleutelmoment: Turbo zet een vork na je zet; een vork van jou telt pas als hij iets opleverde', function (check) {
    /* de lijn: 4.f3?? Dh4+ valt koning en loper tegelijk aan */
    const S = speel(E.newGame(), ['g1h3', 'e7e6', 'e2e3', 'b8a6', 'f1c4', 'd7d5', 'f2f3', 'd8h4']);
    let k = E.keyMoment(S);
    check('truc bij zet 4 (' + JSON.stringify(k) + ')', !!k && k.kind === 'truc' && k.moveNo === 4 && k.punish === 'd8h4');
    /* Pc7+ vorkt koning en toren; daarna pakt het paard de toren */
    k = E.keyMoment(speel(E.parseFEN('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1'), ['b5c7', 'e8d7', 'c7a8']));
    check('een vork die de toren oplevert is goed (' + JSON.stringify(k) + ')', !!k && k.kind === 'goed' && k.moveNo === 1);
    k = E.keyMoment(speel(E.parseFEN('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1'), ['b5c7', 'e8d7', 'c7b5']));
    check('dezelfde vork, maar het paard laat de toren staan: het moment is de gemiste toren, niet de vork (' + JSON.stringify(k) + ')',
      !!k && k.kind === 'gemist' && k.moveNo === 2 && k.sq === 'a8');
  });

  regel('[5.8] sleutelmoment: een vork die niets oplevert is geen goed moment, en van twee even grote verliezen telt het eerste', function (check) {
    /* Pc7+ vorkt koning en loper, maar de loper op a6 is gedekt: slaan levert niets op */
    for (const lijn of [['d5c7', 'e8f7', 'e1d1'], ['d5c7', 'e8f8', 'e1d2']]) {
      const k = E.keyMoment(speel(E.parseFEN('4k3/1p6/b7/3N4/8/8/8/4K3 w - - 0 1'), lijn));
      check(lijn.join(' ') + ': geen moment (' + JSON.stringify(k) + ')', k === null);
    }
    const k = E.chooseMoment([{ kind: 'hang', loss: 300, ply: 2, moveNo: 2 }, { kind: 'hang', loss: 300, ply: 6, moveNo: 4 }], null);
    check('twee keer 3 punten: het eerste (' + JSON.stringify(k) + ')', !!k && k.moveNo === 2);
  });

  regel('[5.7] Turbo zet mat tegen een kale koning in plaats van remise door vijftig zetten', function (check) {
    if (!knoopbudget(check)) return;
    /* zwart is Turbo met dame en koning, wit heeft alleen zijn koning */
    const S = E.parseFEN('3qk3/8/8/8/4K3/8/8/8 w - - 0 1');
    let st = E.gameStatus(S);
    for (let ply = 0; ply < 100 && !st.over; ply++) {
      E.makeMove(S, S.turn === 'b' ? E.pickMove(S, 2) : E.pickMove(S, 3));
      st = E.gameStatus(S);
    }
    check('mat binnen 50 zetten (' + (st.reason || 'niet') + ')', st.over && st.reason === 'mat' && st.result === 'b');
  });

  /* ---------- 7.1: wat een zet kostte ---------- */

  /* zwart aan zet en wit een dame voor: zo zet wit de derde keer neer, niet zwart */
  const HERHAAL_FEN = 'rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1';
  /* de uitkomsten van de zoektochten van Turbo, de opdrachten en de voorraad over vaste stellingen en zaden; de voorraad
     en Turbo's spel hangen ervan af, dus een andere uitkomst is een ontwerpwijziging */
  const UITKOMSTEN = [
    'zaad 11: eval 20, slagen 0 0, search3 10, think e2d2 10 3 15104 f2f3 20 4 15104, pickMove e2d2,e2d2,e2d2,e2d2,f2f3,e2d2,e2d2,f2f3,d3f3,d3f3,f2f3,e2d2 e2d2,e2e3,e2e3,e2e3,e2e3,e2d2,f2f3,f2f3,f2f3,e2d2,e2d2,f2f3 f2f3, rootScores f2f3:5 e2d2:0 e2e3:-20 d3f3:-495',
    'zaad 23: eval 55, slagen 0 0, search3 80, think e1g1 80 3 15104 c1g5 65 3 15104, pickMove e1g1,h1f1,c1e3,h1f1,d4e5,a1b1,c1e3,h2h3,c4e6,c4d3,f2f3,c1e3 h2h4,g2g4,f2f4,c3a4,f2f4,c4d3,e1g1,d1d3,e1f1,h2h3,h2h3,a1b1 e1g1, rootScores e1g1:65 c1e3:55 c1g5:50 c1d2:45 d1d3:45 e1f1:45 d1d2:40 d4e5:35 a1b1:35 e1d2:35 h1g1:35 h1f1:35 a2a3:35 e2g3:35 h2h3:35 c4d3:35 c4b3:35 a2a4:30 h2h4:30 b2b4:25 f2f4:25 g2g4:25 b2b3:20 g2g3:20 d4d5:20 f2f3:15 c3a4:-5 e2g1:-10 c3b1:-15 e2f4:-130 c1f4:-135 c4f7:-175 c3b5:-190 c4d5:-190 c4b5:-200 c1h6:-260 c4e6:-275 c4a6:-280 c3d5:-285',
    'zaad 37: eval -110, slagen 0 0, search3 -115, think f1g1 -115 3 15104 f1g1 -120 4 15104, pickMove f1g1,d3b5,f1g1,d3b5,g2g4,a1a2,b1c3,e2g1,d3c4,d3b5,e2f4,b1c3 f1e1,c2c4,c2c4,f2f3,b2b4,a3a4,f1g1,h4h5,d1e1,a3a4,a3a4,h1g1 c2c3, rootScores f1g1:-120 c2c3:-130 h4h5:-135 d1e1:-140 h1g1:-140 e2g3:-140 f2f4:-140 h1h2:-145 a3a4:-145 d3b5:-145 f1e1:-150 b2b4:-150 c2c4:-150 b2b3:-155 g2g3:-155 f2f3:-160 e2g1:-185 g2g4:-215 b1c3:-255 e2c3:-260 h1h3:-275 e2d4:-320 e2f4:-425 d3c4:-445 d3a6:-445 a1a2:-590',
    'zaad 41: eval -50, slagen -10 0, search3 -35, think d2c4 -35 3 15104 d2c4 -35 4 15104, pickMove d2c4,d2b3,d2c4,d2b3,f2f3,b1c1,b1d1,e2d3,h3g5,h3f4,d2b3,b1d1 b2b4,h3g1,h3g1,f2f3,h3g1,e1c1,d2c4,d2f3,b1c1,e1c1,e1c1,e1d1 d2c4, rootScores d2c4:-40 b1d1:-45 d2f3:-45 b1c1:-50 b1a1:-50 e1d1:-50 a2a3:-50 d2b3:-50 e2d1:-50 e1c1:-55 a2a4:-55 b2b4:-60 g2g4:-60 h3g1:-60 b2b3:-65 g2g3:-65 e2d3:-70 f2f3:-70 f2f4:-110 h1g1:-135 c2c3:-145 c2c4:-145 e4e5:-170 h3g5:-335 h3f4:-340',
    'super: eval -35, slagen -10 0, search3 60, think d4e5 60 3 15104 d1d3 -20 3 15104, pickMove d4e5,c4e3,d4e5,c4e3,d1e2,a1b1,c1e3,f3g5,c4d2,c4a3,h2h3,c1e3 d4e5,d4e5,d4e5,d4e5,d4e5,d4e5,d4e5,d4e5,d4e5,d4e5,d4e5,d4e5 c1d2, rootScores d4e5:60 c1e3:-35 c4e3:-35 d1d3:-45 a2a3:-45 h2h3:-45 a1b1:-55 a2a4:-60 c2c3:-60 h2h4:-60 g1h1:-65 f3e5:-70 b2b3:-70 g2g3:-70 c1d2:-110 c4a3:-135 c4e5:-155 d1e2:-155 f3g5:-165 f3d2:-170 c4d2:-170 d4d5:-185 f3h4:-200 f3e1:-200 c1g5:-240 f1e1:-325 c1f4:-345 c1h6:-350 c4a5:-355 c4b6:-360 c4d6:-380 d1e1:-440 d1d2:-440',
    'stil: eval -415, slagen -330 -300, search3 -380, think a6b7 -290 4 9285 a6b7 -290 4 15104, pickMove a6c4,h3f2,a6c4,h3f2,f1e1,a1b1,f1g1,e2e1,h3f2,a6b5,e2d1,f1e1 d2d4,d2d4,d2d4,d2d4,d2d4,d2d4,d2d4,d2d4,d2d4,d2d4,d2d4,d2d4 d2d4, rootScores a6b5:-405 a6c4:-415 a6d3:-415 e2c4:-475 d2d4:-595 h3g5:-600 h3f2:-605 f1g1:-615 a6b7:-620 a1b1:-635 h1g1:-635 a2a3:-635 e2d3:-635 a2a4:-640 f1e1:-645 f1f2:-645 b2b4:-645 g2g4:-645 h3g1:-645 b2b3:-650 g2g3:-650 c2c3:-655 h3f4:-695 d2d3:-710 f3f4:-720 e2e3:-725 e2f2:-730 e2d1:-735 e2e1:-735 c2c4:-740 e2b5:-975',
    'kale koning: eval 1105, slagen 950 900, search3 1144, think d1d7 1147 4 10996 d1d7 1147 4 15104, pickMove e1e2,d1a4,e1e2,d1a4,e1f2,d1c2,d1b3,d1d5,e1f1,e1d2,d1d3,d1b3 d1d7,d1d7,d1d7,d1d7,d1d7,d1d7,d1d7,d1d7,d1d7,d1d7,d1d7,d1d7 d1d7, rootScores d1d7:1126 e1e2:1115 d1d3:1113 d1d2:1108 d1d8:1103 e1d2:1103 e1f2:1103 d1c2:1101 d1b3:1101 d1f3:1101 e1f1:1101 d1a4:1096 d1e2:1096 d1g4:1096 d1h5:1091 d1c1:1086 d1b1:1086 d1a1:1076 d1d4:613 d1d5:613 d1d6:613',
    'herhaald: eval 20, slagen 0 0, search3 0, think g8f6 0 3 15104 g8f6 -10 4 9842, pickMove g8f6,d8e7,g8e7,d8e7,f7f5,c6b8,c6e7,d8f6,f8b4,g8h6,h7h5,c6d4 a8b8,a7a5,a7a5,g7g6,e8e7,a7a6,g8f6,f8d6,f8d6,a7a6,a7a6,f8b4 g8f6, rootScores g8f6:-20 g8e7:-25 d7d6:-50 f8d6:-50 f8c5:-50 f8b4:-55 d8f6:-60 f8e7:-60 g8h6:-60 d8e7:-65 a7a6:-70 h7h6:-70 a8b8:-70 e8e7:-70 a7a5:-75 h7h5:-75 g7g5:-80 b7b6:-85 g7g6:-85 f7f6:-90 d7d5:-105 f7f5:-120 b7b5:-125 c6a5:-135 c6d4:-140 c6e7:-155 c6b4:-155 c6b8:-200 f8a3:-350 d8g5:-550 d8h4:-550',
    'mat in twee: eval 740, slagen 500 500, search3 739, think c6b6 99997 3 1172 c6b6 99997 2 61, pickMove c6b6,h1f1,c6b6,h1f1,h1h6,h1g1,h1f1,h1h8,c6c5,c6d5,h1h6,h1f1 c6b6,c6b6,c6b6,c6b6,c6b6,c6b6,c6b6,c6b6,c6b6,c6b6,c6b6,c6b6 c6b6, rootScores c6c7:734 c6b6:724 h1b1:722 h1h8:722 h1e1:717 h1d1:717 h1h7:717 h1g1:712 h1f1:712 h1c1:712 h1a1:712 h1h2:707 h1h3:707 h1h4:707 h1h5:707 h1h6:707 c6b5:704 c6d7:694 c6c5:692 c6d6:682 c6d5:670',
    'promotie: eval 150, slagen 100 100, search3 1161, think b7b8q 1169 5 8593 b7b8q 1169 5 15104, pickMove b7b8q,b7b8q,b7b8q,b7b8q,b7b8q,g2h2,g2h2,g2f1,b7b8b,b7b8n,g2h1,g2h2 b7b8q,b7b8q,b7b8q,b7b8q,b7b8q,b7b8q,b7b8q,b7b8q,b7b8q,b7b8q,b7b8q,b7b8q b7b8q, rootScores b7b8q:1146 b7b8r:706 b7b8b:646 b7b8n:646 g2h2:646 g2f2:646 g2g3:646 g2g1:646 g2f3:646 g2h3:646 g2h1:646 g2f1:646',
    'terug naar eerder: eval 945, slagen 950 900, search3 -905, think f6g8 0 4 15104 f6g8 0 5 7574, pickMove b8c6,a7a6,b8c6,a7a6,g7g6,f6g8,f6g4,e7e5,b8c6,e8d8,d7d5,f6g4 f6g4,h7h5,h7h5,g7g6,h7h5,e8d8,b8c6,d7d6,e7e6,e8d8,e8d8,f6d5 f6g8, rootScores b8c6:-945 d7d5:-955 d7d6:-975 e7e6:-975 f6e4:-985 f6d5:-985 b8a6:-985 a7a6:-995 h7h6:-995 e8d8:-995 h8g8:-995 f6g4:-1000 a7a5:-1000 h7h5:-1000 b7b5:-1005 c7c5:-1005 b7b6:-1010 g7g6:-1010 c7c6:-1015 f6h5:-1035 e7e5:-1035 f6g8:-1045 g7g5:-1050',
    'speurogen attacked: 1rbqkb1r/1pp1ppp1/p2p1nnp/3P4/2N1P3/2N1B3/PPP2PPP/1R1QKB1R w K - 0 11 attacked  52,67',
    'speurogen capture: 1rbqkbr1/1ppp1pp1/p4n1p/4p3/3PPN2/3BnQ2/PPPN1PPP/1R2K2R w K e6 0 11 capture  36,80,68',
    'speurogen mobility: r1bq1k1r/1pp1bpp1/pn1p1n1p/3P1N2/4p3/2N1B3/PPP1PPPP/1R1QKBR1 w - - 4 12 mobility  65,48,52',
    'speurogen free: 1rbqkbr1/1ppp1pp1/p4n1p/4p3/3PPN2/3BnQ2/PPPN1PPP/1R2K2R w K e6 0 11 free  36,68',
    'speurogen threat: 1rbqkbr1/1ppp1pp1/p4n1p/4p3/3PPN2/3BnQ2/PPPN1PPP/1R2K2R w K e6 0 11 threat  53,51',
    'veilig: 3rkb1r/pppn1ppp/4pq2/3p1b2/3Pn3/P1N1PN2/1PP1BPPP/R1B1QRK1 w k - 3 10   e1d1',
    'valstrik: 3rkb1r/pppn1ppp/4pq2/3p1b2/3Pn3/P1N1PN2/1PP1BPPP/R1B1QRK1 w k - 3 10   f3g5 e4g5',
    'beste zet: r1b1kb1r/ppp1nppp/3qp3/3pn3/8/N2BPQ1N/PPPP1PPP/R1B2K1R w kq - 4 7   a3b5:-60:-65,g2g4:-1050:-1005,e3e4:-560:-710',
    'vork: 3rkb1r/ppp1pppp/n2q3n/3p4/3N2bP/2NBP3/PPPPQPP1/R1B1K1R1 w Qk - 5 9 vork c3b5,d4b5',
    'penning: 3rkb1r/ppp2ppp/2nq1n2/3ppb2/3P4/P1N1PN2/1PPB1PPP/2RQKB1R w Kk - 5 11 penning f1b5',
    'spies: r1b1kb1r/ppp2ppp/3ppq2/2n5/2NN1n2/3PPQ2/PPP2PPP/2KR1B1R w kq - 0 10 spies f3f4',
    'aftrek: r3k2r/pppbqppp/n4n2/2b3N1/3pp3/P7/1PPNQPPP/R1B1KB1R w KQkq - 0 10 aftrek e2d1',
    'mat1: r4b1r/ppN1kppp/2nq4/2B1Pb2/8/7P/PPPQPPP1/R3KB1R w KQ - 3 13 mat1 d2d6',
    'mat2: r4b1r/ppN1kppp/2n1q3/4Pb2/8/4B2P/PPPQPPP1/R3KB1R w KQ - 1 12 mat2 e3c5',
    'red je stuk: r2qkb1r/pppb1p1p/n2p1p2/4p1B1/8/3P4/PPP1PPPP/R2QKBNR w KQkq - 0 7 stuk g5h4,g5e3,g5d2,g5c1',
    'voorraadregel: r1b1kb1r/pppp1pp1/4pq1p/4N3/1n1P4/P1n1B3/1PPQPPPP/1R2KB1R w - - 0 1 stuk b2c3,d2c3, gekeurd true, lijn 5 b4c6 320 300 false, de andere zetten e5d7 -230 4 19326'
  ];
  /* Koning ontsnapt staat er niet bij: saveHolds zoekt op tijd, dus wat hij geeft hangt af van hoe druk de machine is.
     Twaalf zaden per sterkte, zodat Turbo's marge, Slaapkops deel willekeurige zetten en zijn marge alle drie meetellen. */
  const vingerafdruk = function () {
    const uit = [];
    const k = function (m) { return m ? E.moveKey(m) : '-'; };
    const taak = function (t) {
      if (!t) return 'niets';
      return E.toFEN(t.S) + ' ' + (t.type || '') + ' ' + (t.answers ? t.answers.map(function (a) { return k(a.m); }).join(',') : '') +
        (t.targets ? ' ' + t.targets.join(',') : '') + (t.move ? ' ' + k(t.move) : '') + (t.punish ? ' ' + k(t.punish) : '') +
        (t.options ? ' ' + t.options.map(function (o) { return k(o.m) + ':' + o.score + ':' + o.deep; }).join(',') : '');
    };
    const zaden = [];
    for (let i = 1; i <= 12; i++) zaden.push(i);
    const stellingen = [];
    for (const zaad of [11, 23, 37, 41]) stellingen.push(['zaad ' + zaad, E.randomPosition({}, vast(zaad))]);
    stellingen.push(['super', E.parseFEN(SUPER_FEN)], ['stil', E.parseFEN(STIL_FEN)],
      ['kale koning', E.parseFEN('8/8/8/4k3/8/8/8/3QK3 w - - 0 1')],
      ['herhaald', speel(E.newGame(), ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f3g1', 'c6b8', 'g1f3', 'b8c6', 'f1c4'])],
      ['mat in twee', E.parseFEN('k7/8/2K5/8/8/8/8/7R w - - 0 1')], ['promotie', E.parseFEN('8/1P4k1/8/8/8/8/6K1/8 w - - 0 1')],
      ['terug naar eerder', speel(E.parseFEN(HERHAAL_FEN), ['g8f6', 'g1f3', 'f6g8', 'f3g1', 'g8f6', 'g1f3'])]);
    for (const [naam, S] of stellingen) {
      E.clearTT();
      const t1 = E.think(S, 600000, 30, { nodes: 15000 }), t2 = E.think(S, 600000, 30, { nodes: 15000 });
      const kies = function (n) { return zaden.map(function (z) { return k(E.pickMove(S, n, vast(z), 600000)); }).join(','); };
      E.clearTT();
      uit.push(naam + ': eval ' + E.evalWhite(S) + ', slagen ' + E.forcedMaterial(S) + ' ' + E.forcedPoints(S) +
        ', search3 ' + E.search(S, 3, -Infinity, Infinity, 0) +
        ', think ' + [k(t1.m), t1.score, t1.depth, t1.nodes, k(t2.m), t2.score, t2.depth, t2.nodes].join(' ') +
        ', pickMove ' + kies(1) + ' ' + kies(2) + ' ' + k(E.pickMove(S, 3, vast(7), 600000)) +
        ', rootScores ' + E.rootScores(S, 2).map(function (x) { return k(x.m) + ':' + x.score; }).join(' '));
    }
    for (const type of ['attacked', 'capture', 'mobility', 'free', 'threat']) uit.push('speurogen ' + type + ': ' + taak(E.genScanTask(type, vast(5))));
    uit.push('veilig: ' + taak(E.genSafeTask(false, vast(3))), 'valstrik: ' + taak(E.genSafeTask(true, vast(3))));
    uit.push('beste zet: ' + taak(E.genBest3(vast(9))));
    for (const type of ['vork', 'penning', 'spies', 'aftrek', 'mat1', 'mat2']) uit.push(type + ': ' + taak(E.genPatternTask(type, vast(13))));
    uit.push('red je stuk: ' + taak(E.genPieceTask(vast(17))));
    E.clearTT();
    const stuk = E.trucTask(STUK_GOED);
    const lijn = E.lineAfter(stuk.S, stuk.answers[0].m, E.CHECK_NODES);
    const anders = E.legalMoves(stuk.S).filter(function (m) { return !stuk.answers.some(function (a) { return k(a.m) === k(m); }); });
    E.clearTT();
    const rest = E.think(stuk.S, 600000, 8, { nodes: E.CHECK_NODES, root: anders });
    uit.push('voorraadregel: ' + taak(stuk) + ', gekeurd ' + !!E.checkPieceTask(stuk) +
      ', lijn ' + [lijn.white, k(lijn.reply), lijn.material, lijn.punten, lijn.mateNext].join(' ') +
      ', de andere zetten ' + [k(rest.m), rest.score, rest.depth, rest.nodes].join(' '));
    return uit;
  };

  regel('[7.1.1] think, pickMove, rootScores, search, de slagen, de waardering en de generatoren geven de vastgelegde uitkomsten', function (check) {
    const nu = vingerafdruk();
    check('evenveel regels (' + nu.length + ')', nu.length === UITKOMSTEN.length);
    for (let i = 0; i < UITKOMSTEN.length; i++) check('vastgelegd ' + UITKOMSTEN[i] + ', nu ' + nu[i], nu[i] === UITKOMSTEN[i]);
  });

  const bestaat = function (check) { return check('moveCost bestaat', typeof E.moveCost === 'function' && typeof E.lessonCost === 'function'); };
  const kosten = function (S, k, n) { return E.moveCost(S, zet(S, k), n); };
  /* een zoektocht van vaste diepte zonder tabel: schaak verlengt met een halve zet, aan het eind de slagen
     (search met diepte 0), mat en de vijftig zetten zoals in elke zoektocht van de engine; herhaling kan in een
     stelling zonder voorgeschiedenis pas na acht halve zetten */
  const vasteDiepte = function (S, diepte, alpha, beta, ply) {
    if (E.inCheck(S)) diepte++;
    if (diepte <= 0) return E.search(S, 0, alpha, beta, ply);
    if (S.half >= 100) return 0;
    const zetten = E.legalMoves(S).sort(function (a, b) { return (E.isCapture(S, b) ? 1 : 0) - (E.isCapture(S, a) ? 1 : 0); });
    if (!zetten.length) return E.inCheck(S) ? -E.MATE + ply : 0;
    let best = -Infinity;
    for (const m of zetten) {
      E.makeMove(S, m);
      const sc = -vasteDiepte(S, diepte - 1, -beta, -alpha, ply + 1);
      E.unmakeMove(S);
      if (sc > best) best = sc;
      if (sc > alpha) alpha = sc;
      if (alpha >= beta) break;
    }
    return best;
  };
  const scoreOpDiepte = function (S, k, d) {
    E.makeMove(S, zet(S, k));
    const v = -vasteDiepte(S, d - 1, -Infinity, Infinity, 1);
    E.unmakeMove(S);
    return v;
  };
  /* de waarde van de stelling aan het eind van een lijn, gezien van wie voor de zet aan zet was */
  const eindWaarde = function (S, k, lijn) {
    const gezet = [k].concat(lijn);
    for (const x of gezet) E.makeMove(S, zet(S, x));
    const n = gezet.length, mat = E.inCheck(S) && E.legalMoves(S).length === 0;
    const v = mat ? -E.MATE + n : E.search(S, 0, -Infinity, Infinity, n);
    for (let i = 0; i < n; i++) E.unmakeMove(S);
    return n % 2 === 0 ? v : -v;
  };
  /* de stand in punten van wie aan zet is aan het eind van een lijn, met de slagen uitgespeeld; null bij mat */
  const standNa = function (S, k, lijn) {
    const kant = S.turn === 'w' ? 1 : -1, gezet = [k].concat(lijn);
    for (const x of gezet) E.makeMove(S, zet(S, x));
    const st = E.gameEnd(S);
    const v = st.over && st.reason === 'mat' ? null : (st.over ? E.pointsOf(S) : E.forcedPoints(S)) * kant / 100;
    for (let i = 0; i < gezet.length; i++) E.unmakeMove(S);
    return v;
  };

  regel('[7.1.2] dezelfde stelling en zet geven twee keer hetzelfde, ook als Turbo ertussen zocht, en het bord blijft zoals het was', function (check) {
    if (!bestaat(check)) return;
    const S = speel(E.newGame(), ['e2e4', 'e7e5', 'g1f3', 'b8c6']), voor = E.toFEN(S), n = S.hist.length;
    const a = JSON.stringify(kosten(S, 'f1c4'));
    check('het bord blijft zoals het was', E.toFEN(S) === voor && S.hist.length === n);
    E.think(S, 600000, 8, { nodes: E.SUPER_NODES });
    E.pickMove(E.parseFEN(SUPER_FEN), 3);
    const b = JSON.stringify(kosten(S, 'f1c4'));
    check('na Turbo\'s zoektochten hetzelfde (' + a + ', ' + b + ')', a === b);
    const T = E.parseFEN(SUPER_FEN);
    check('ook in een middenspel', JSON.stringify(kosten(T, 'c1d2')) === JSON.stringify(kosten(T, 'c1d2')));
    check('een zet die niet kan geeft niets', E.moveCost(T, { from: E.sqFromAlg('a1'), to: E.sqFromAlg('a8') }) === null);
  });

  regel('[7.1.3] beide scores komen uit dezelfde ronde: ze zijn wat een losse zoektocht van die diepte geeft, en elke lijn eindigt in de stelling met die score', function (check) {
    if (!bestaat(check)) return;
    /* e1f2: een score uit de tabel van een diepere zoektocht naar dezelfde stelling geeft 1,45 in plaats van 1,40;
       g1f1 en d3e3: een lijn komt halverwege uit de tabel; f8f6: zwart aan zet */
    for (const [fen, k] of [[STIL_FEN, STIL_ZET], [SUPER_FEN, 'c1d2'], ['6k1/8/8/4n3/8/8/1B6/5RK1 w - - 0 1', 'f1f3'],
      ['1r4kr/1ppR1pp1/p6p/4P3/1b2P3/N7/b1P3PP/1N2KB1R w K - 5 23', 'e1f2'], ['8/8/4k3/8/8/3K4/8/6R1 w - - 0 1', 'g1f1'],
      ['r1bq1k1r/ppp1bppp/n3pn2/3p4/4P3/2NQ1N2/PPPP1PPP/R1BK1B1R w - - 8 7', 'd3e3'], ['5rk1/1b6/8/8/4N3/8/8/6K1 b - - 0 1', 'f8f6']]) {
      const S = E.parseFEN(fen), r = kosten(S, k);
      check(k + ': een afgemaakte ronde (' + r.d + ')', r.d >= 3);
      check(k + ': de score van de gespeelde zet is die van diepte ' + r.d + ' (' + r.e + ')', scoreOpDiepte(S, r.z, r.d) === r.e);
      check(k + ': de score van de beste zet ' + r.b + ' is die van diepte ' + r.d + ' (' + r.s + ')', scoreOpDiepte(S, r.b, r.d) === r.s);
      check(k + ': de lijn na de gespeelde zet eindigt in een stelling met die score', eindWaarde(S, r.z, r.lz) === r.e);
      check(k + ': de lijn na de beste zet eindigt in een stelling met die score', eindWaarde(S, r.b, r.lb) === r.s);
    }
    /* een ronde per halve zet: met meer posities komt elke diepte een keer langs, en bij 40.000 is het middenspel diepte 4 */
    const middenspel = E.parseFEN(SUPER_FEN), diepten = [];
    for (const n of [300, 2000, 8000, 40000]) diepten.push(kosten(middenspel, 'c1d2', n).d);
    check('diepte 1, 2, 3 en 4 (' + diepten.join(', ') + ')', diepten.join(' ') === '1 2 3 4');
    const c1d2 = kosten(middenspel, 'c1d2'), stil = kosten(E.parseFEN(STIL_FEN), STIL_ZET);
    check('c1d2 bij 40.000 posities: diepte 4 en geen kosten (' + JSON.stringify(c1d2) + ')', c1d2.d === 4 && c1d2.cost === 0);
    check(STIL_ZET + ' bij 40.000 posities: diepte 4 (' + stil.d + ')', stil.d === 4);
    /* c1d2 en c4e3 zijn op diepte 4 even goed: de gespeelde zet gaat eerst, dus die heet de beste */
    const c4e3 = kosten(middenspel, 'c4e3');
    check('c4e3 is even goed als c1d2 (' + scoreOpDiepte(middenspel, 'c1d2', 4) + ', ' + c4e3.e + ')',
      c4e3.d === 4 && scoreOpDiepte(middenspel, 'c1d2', 4) === c4e3.e);
    check('wie c1d2 speelt of c4e3, speelde de beste zet (' + c1d2.b + ', ' + c4e3.b + ')', c1d2.b === 'c1d2' && c4e3.b === 'c4e3');
    /* met minder posities een ondiepere ronde, waarin elke zet los wordt nagerekend */
    const S = E.parseFEN(SUPER_FEN), r = kosten(S, 'c1d2', 6000);
    let beste = -Infinity;
    for (const m of E.legalMoves(S)) beste = Math.max(beste, scoreOpDiepte(S, E.moveKey(m), r.d));
    check('de beste zet is de beste van alle zetten op diepte ' + r.d + ' (' + beste + ', ' + r.s + ')', beste === r.s);
    const T = E.parseFEN(STIL_FEN), u = kosten(T, STIL_ZET), t = kosten(T, u.b);
    check('de beste zet ' + u.b + ' kost zelf niets, met dezelfde score en dezelfde lijn (' + JSON.stringify(t) + ')',
      u.cost > 0 && t.b === t.z && t.cost === 0 && t.s === u.s && JSON.stringify(t.lz) === JSON.stringify(u.lb) &&
      JSON.stringify(t.lb) === JSON.stringify(t.lz));
  });

  regel('[7.1.4] de zoektocht kijkt naar hoogstens 40.256 posities, het uitspelen van de slagen aan het eind van de lijnen komt erbij, en hij leest geen klok: een machine waarop de klok hard loopt geeft hetzelfde', function (check) {
    if (!bestaat(check)) return;
    check('de grens is 40.000', E.LES_NODES === 40000);
    /* een verloren stelling met veel schaakjes: de grens houdt de zoektocht midden in een ronde tegen */
    const S = E.parseFEN('r5k1/5ppp/2q5/8/8/8/5PPP/6K1 w - - 0 1');
    const n0 = E.nodesSearched(), r = kosten(S, 'g1h1'), n = E.nodesSearched() - n0;
    check('de grens hield hem tegen, binnen 40.256 (' + r.nodes + ')', r.nodes > 40000 && r.nodes <= 40256);
    check('elke positie telt mee in de teller van alle zoektochten, de slagen aan het eind hoogstens 2.000 erbij (' + n + ')',
      n >= r.nodes && n - r.nodes <= 2000);
    /* elke klok die de shell kent loopt een uur per keer dat hij gelezen wordt */
    const EchteDatum = Date, prestatie = typeof performance === 'object' && performance ? performance : null;
    const echtePrestatie = prestatie ? prestatie.now : null;
    let keer = 0, klok = EchteDatum.now(), r2 = null, turbo = null;
    const loop = function () { keer++; klok += 3600000; return klok; };
    const NepDatum = function (t) { const nu = loop(); return new EchteDatum(arguments.length ? t : nu); };
    NepDatum.now = loop;
    Date = NepDatum;
    if (prestatie) prestatie.now = loop;
    try {
      r2 = kosten(S, 'g1h1');
      const n1 = keer;
      E.clearTT();
      turbo = E.think(E.parseFEN(SUPER_FEN), 1000, 8);
      keer = n1;
    } finally {
      Date = EchteDatum;
      if (prestatie) prestatie.now = echtePrestatie;
    }
    check('moveCost leest geen klok: niet Date.now, niet new Date en niet performance.now (' + keer + ' keer)', keer === 0);
    check('en geeft op die machine hetzelfde', JSON.stringify(r2) === JSON.stringify(r));
    check('Turbo\'s zoektocht op tijd komt daar maar een ronde ver (' + turbo.depth + ')', turbo.depth === 1);
  });

  regel('[7.1.5] de tabel van Turbo wordt niet gelezen en niet beschreven', function (check) {
    if (!bestaat(check)) return;
    const S = E.parseFEN(SUPER_FEN), m = zet(S, 'c1d2');
    E.clearTT();
    const leeg = JSON.stringify(E.moveCost(S, m));
    E.think(S, 600000, 30, { nodes: 30000 });
    E.makeMove(S, m);
    E.think(S, 600000, 30, { nodes: 30000 });
    E.unmakeMove(S);
    check('met de tabel van Turbo vol hetzelfde, ook evenveel posities', JSON.stringify(E.moveCost(S, m)) === leeg);
    const T = E.parseFEN(STIL_FEN);
    E.clearTT();
    E.think(T, 600000, 30, { nodes: 15000 });
    const zonder = E.think(T, 600000, 30, { nodes: 15000 });
    E.clearTT();
    E.think(T, 600000, 30, { nodes: 15000 });
    kosten(T, STIL_ZET);
    kosten(T, 'a6b5');
    E.moveCost(S, m);
    const met = E.think(T, 600000, 30, { nodes: 15000 });
    check('Turbo zoekt daarna met zijn tabel precies zoals zonder (' + JSON.stringify([E.moveKey(zonder.m), zonder.score, zonder.depth, zonder.nodes]) +
      ', ' + JSON.stringify([E.moveKey(met.m), met.score, met.depth, met.nodes]) + ')',
      E.moveKey(zonder.m) === E.moveKey(met.m) && zonder.score === met.score && zonder.depth === met.depth && zonder.nodes === met.nodes);
    /* vanuit een lege tabel ziet Turbo elke positie die moveCost erin zou zetten */
    E.clearTT();
    const koud = E.think(T, 600000, 30, { nodes: 15000 });
    E.clearTT();
    kosten(T, STIL_ZET);
    const naKosten = E.think(T, 600000, 30, { nodes: 15000 });
    check('ook vanuit een lege tabel zoekt Turbo na moveCost precies zoals zonder (' + JSON.stringify([E.moveKey(koud.m), koud.score, koud.depth, koud.nodes]) +
      ', ' + JSON.stringify([E.moveKey(naKosten.m), naKosten.score, naKosten.depth, naKosten.nodes]) + ')',
      E.moveKey(koud.m) === E.moveKey(naKosten.m) && koud.score === naKosten.score && koud.depth === naKosten.depth && koud.nodes === naKosten.nodes);
  });

  regel('[7.1.6] een stelling van eerder in het potje is pas de derde keer remise: een keer herhalen kost niets', function (check) {
    if (!bestaat(check)) return;
    const S = speel(E.parseFEN(HERHAAL_FEN), ['g8f6', 'g1f3', 'f6g8']);
    E.makeMove(S, zet(S, 'f3g1'));
    check('Pg1 zet de beginstand voor de tweede keer neer', E.repetitions(S) === 1);
    E.unmakeMove(S);
    const r = kosten(S, 'f3g1');
    check('een keer herhalen kost minder dan 1,00 en wit staat nog ver voor (' + JSON.stringify(r) + ')', r.cost < 100 && r.e > 500);
    const T = speel(E.parseFEN(HERHAAL_FEN), ['g8f6', 'g1f3', 'f6g8', 'f3g1', 'g8f6', 'g1f3', 'f6g8']);
    E.makeMove(T, zet(T, 'f3g1'));
    check('nog een rondje later is het de derde keer', E.repetitions(T) === 2);
    E.unmakeMove(T);
    const t = kosten(T, 'f3g1');
    check('de derde keer is remise: de hele voorsprong kwijt (' + JSON.stringify(t) + ')', t.e === 0 && t.lz.length === 0 && t.cost >= 900);
    check('een lijn die in remise eindigt, houdt zijn getallen: alleen mat heeft er geen', t.punten.verlies === 0 && t.punten.winst === 0 &&
      t.punten.verschil === 0);
    const u = kosten(T, 'b1c3');
    check('een andere zet daar houdt de voorsprong (' + JSON.stringify(u) + ')', u.cost < 100 && u.e > 500);
    /* de stelling op het bord stond na 1.Ke2 al een keer: komt ze in een lijn terug, dan is dat de derde keer */
    const K = speel(E.parseFEN('4k3/8/8/8/8/8/3R4/4K2q w - - 0 1'), ['e1e2', 'h1h5', 'e2d3', 'h5h1', 'd3e2']), kk = kosten(K, 'h1h4');
    check('de stelling op het bord telt mee: Dh4 kost 0,10 tegen Dg2 (' + JSON.stringify(kk) + ')', kk.e === 445 && kk.b === 'h1g2' && kk.cost === 10);
    /* na 1.e4 staat het en-passantveld e3 in de stelling, maar geen pion kan daar slaan: dezelfde stelling als later */
    const P = speel(E.newGame(), ['e2e4', 'g8f6', 'g1f3', 'f6g8', 'f3g1', 'g8f6', 'g1f3', 'f6g8']);
    E.makeMove(P, zet(P, 'f3g1'));
    check('Pg1 zet de stelling na 1.e4 voor de derde keer neer', E.repetitions(P) === 2);
    E.unmakeMove(P);
    const p = kosten(P, 'f3g1');
    check('en dat is remise (' + JSON.stringify(p) + ')', p.e === 0 && p.lz.length === 0);
  });

  regel('[7.1.7] de kosten zijn afgekapt op 10,00, mat telt als 10,00, en open is boven min 9,00', function (check) {
    if (!bestaat(check)) return;
    check('mat in drie tegen 6,00: 4,00', E.lessonCost(E.MATE - 5, 600).cost === 400);
    check('15,00 tegen 5,50: 4,50', E.lessonCost(1500, 550).cost === 450);
    check('min 14,00 tegen mat: niets', E.lessonCost(-1400, -E.MATE + 2).cost === 0);
    check('mat geven tegen mat krijgen: 20,00', E.lessonCost(E.MATE - 1, -E.MATE + 2).cost === 2000);
    check('min 9,00 is niet open, min 8,99 wel', E.lessonCost(-900, -950).open === false && E.lessonCost(-899, -950).open === true);
    /* wit staat een dame en een toren achter; Kh1 laat Dc1 mat toe, h3 niet */
    const L = E.parseFEN('r5k1/5ppp/2q5/8/8/8/5PPP/6K1 w - - 0 1'), l = kosten(L, 'g1h1', 10000);
    check('in een verloren stelling kost een zet die mat toelaat niets (' + JSON.stringify(l) + ')',
      l.e <= -E.MATE + 100 && l.s < -1000 && l.cost === 0 && l.open === false);
    /* wit staat elf punten voor; Dd4 geeft de dame aan het paard */
    const V = E.parseFEN('7k/8/2n5/8/8/8/8/R2QQ1K1 w - - 0 1'), v = kosten(V, 'd1d4');
    check('ver voor kost een weggegeven dame niets (' + JSON.stringify(v) + ')', v.lz[0] === 'c6d4' && v.e > 1000 && v.cost === 0 && v.open);
    const M = E.parseFEN('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1'), mt = kosten(M, 'h2h3');
    check('wie mat in een laat liggen, kost 10,00 min wat zijn zet scoort (' + JSON.stringify(mt) + ')',
      mt.b === 'a1a8' && mt.s === E.MATE - 1 && mt.cost === 1000 - mt.e && mt.e > 0 && mt.e < 1000);
    /* een mat van de beste zet houdt de zoektocht niet tegen: de gespeelde zet wordt even diep bekeken als elke andere */
    for (const [fen, k, mat] of [['7k/8/6K1/8/8/8/8/5Q2 w - - 0 1', 'f1f7', 'f1f8'], ['k7/8/1K6/8/8/8/8/2Q5 w - - 0 1', 'c1c7', 'c1c8']]) {
      const p = kosten(E.parseFEN(fen), k);
      check(k + ' geeft pat waar ' + mat + ' mat gaf: 10,00 (' + JSON.stringify(p) + ')', p.b === mat && p.e === 0 && p.cost === 1000);
    }
    for (const r of [l, v, mt]) check('open is de beste score boven min 9,00 (' + r.s + ')', r.open === (r.s > -900));
  });

  regel('[7.1.8] de drie getallen in punten: verlies, winst en verschil, nooit onder nul, en geen getal als een lijn in mat eindigt', function (check) {
    if (!bestaat(check)) return;
    /* Tf3 geeft de toren aan het paard, Lxe5 had het paard gewonnen */
    const S = E.parseFEN('6k1/8/8/4n3/8/8/1B6/5RK1 w - - 0 1'), r = kosten(S, 'f1f3');
    check('Tf3 verliest 5, Lxe5 wint 3, en dat is 8 beter (' + JSON.stringify(r) + ')',
      r.b === 'b2e5' && r.punten.verlies === 5 && r.punten.winst === 3 && r.punten.verschil === 8);
    /* het paard op h8 gaat altijd verloren; de koning haalt hooguit de pion op a3 */
    const T = E.parseFEN('7N/6k1/8/8/8/p7/P7/2K5 w - - 0 1'), t = kosten(T, 'c1d1');
    check('ook de beste lijn verliest het paard: geen winst onder nul (' + JSON.stringify(t) + ')',
      standNa(T, t.b, t.lb) < E.pointsOf(T) / 100 && t.punten.winst === 0 && t.punten.verlies === 2);
    const W = speel(E.newGame(), ['f2f3', 'e7e5']), w = kosten(W, 'g2g4');
    check('g4 laat Dh4 mat toe: geen verlies en geen verschil, wel een winst (' + JSON.stringify(w) + ')',
      w.lz.join(' ') === 'd8h4' && w.punten.verlies === null && w.punten.verschil === null && w.punten.winst === 0);
    const M = E.parseFEN('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1'), m = kosten(M, 'h2h3');
    check('Ta8 was mat: geen winst en geen verschil, wel een verlies (' + JSON.stringify(m) + ')',
      m.punten.winst === null && m.punten.verschil === null && m.punten.verlies === 0);
    /* dezelfde stelling gespiegeld, met zwart aan zet: de stand telt voor wie aan zet is */
    const Z = E.parseFEN('5rk1/1b6/8/8/4N3/8/8/6K1 b - - 0 1'), zw = kosten(Z, 'f8f6');
    check('zwart: Tf6 verliest 5, Lxe4 wint 3, en dat is 8 beter (' + JSON.stringify(zw) + ')',
      zw.b === 'b7e4' && zw.punten.verlies === 5 && zw.punten.winst === 3 && zw.punten.verschil === 8);
    /* staat aan het eind van de lijn na de gespeelde zet nog een slag open, die eerst wordt uitgespeeld? */
    const open = function (X, x) {
      const kant = X.turn === 'w' ? 1 : -1, gezet = [x.z].concat(x.lz);
      for (const y of gezet) E.makeMove(X, zet(X, y));
      const bord = E.pointsOf(X) * kant / 100;
      for (let i = 0; i < gezet.length; i++) E.unmakeMove(X);
      return bord !== standNa(X, x.z, x.lz);
    };
    const U = E.parseFEN('rn2k2r/1pp1bppp/p2p1q2/4p3/2bnP3/3P1N2/PPPQBPPP/1RBK3R w kq - 0 12'), u = kosten(U, 'b1a1');
    check('Ta1: het paard op e2 wordt teruggeslagen, dus geen verlies; wel winst en verschil 3 (' + JSON.stringify(u) + ')',
      open(U, u) && u.punten.verlies === 0 && u.punten.winst === 3 && u.punten.verschil === 3);
    const O = E.parseFEN('r1bqk2r/ppppnppp/3b4/4p3/1n1PN3/3BP3/PPP2PPP/R1BQK1NR w KQkq - 5 6'), o = kosten(O, 'a1b1');
    check('Tb1: de pion op a2 en een loper voor het paard dat wit terugslaat: 1 punt (' + JSON.stringify(o) + ')',
      open(O, o) && o.punten.verlies === 1);
    /* Lxe5 is de beste zet zelf en wint het paard: geen verlies onder nul; d1d2 eindigt hoger dan de beste lijn */
    const B = E.parseFEN('6k1/8/8/4n3/8/8/1B6/5RK1 w - - 0 1'), b = kosten(B, 'b2e5');
    check('Lxe5 wint 3: verlies 0, niet min 3 (' + JSON.stringify(b) + ')',
      standNa(B, b.z, b.lz) > E.pointsOf(B) / 100 && b.punten.verlies === 0 && b.punten.winst === 3);
    const D = E.parseFEN('r2q1k1r/pppb1ppp/2n1pn2/2bpN3/4P3/3P1N2/PPP2PPP/R1BQKB1R w KQ - 1 8'), dd = kosten(D, 'd1d2');
    check('de lijn na Lg5 eindigt een punt lager dan die na Dd2: verschil 0, niet min 1 (' + JSON.stringify(dd) + ')',
      standNa(D, dd.b, dd.lb) < standNa(D, dd.z, dd.lz) && dd.punten.verschil === 0);
    for (const [X, x] of [[S, r], [T, t], [W, w], [M, m], [Z, zw], [U, u], [O, o], [B, b], [D, dd]]) {
      const voor = E.pointsOf(X) * (X.turn === 'w' ? 1 : -1) / 100, nz = standNa(X, x.z, x.lz), nb = standNa(X, x.b, x.lb);
      const p = x.punten;
      check(x.z + ': de getallen volgen uit de stand voor de zet en aan het eind van beide lijnen',
        p.verlies === (nz === null ? null : Math.max(0, voor - nz)) && p.winst === (nb === null ? null : Math.max(0, nb - voor)) &&
        p.verschil === (nz === null || nb === null ? null : Math.max(0, nb - nz)));
    }
  });

  /* de vier lessen die met de hand zijn nagekeken: elke keer was de gespeelde zet niet fout */
  regel('[7.1.9] de vier nagekeken stellingen: geen gespeelde zet is een les; drie kosten minder dan 1,00, de vierde vanaf diepte 5', function (check) {
    if (!bestaat(check)) return;
    for (const [fen, k] of [['8/3k4/4NP2/4P3/3P4/1NP5/8/3K4 w - - 0 1', 'f6f7'], ['1n1q1b2/r2knpp1/pp1pr3/2p5/6p1/PN1Q1b2/1PP4P/R1BK1B1R w - - 0 1', 'd1d2'],
      ['r1b1k1r1/4qp1p/ppnp2p1/8/P3P3/1P1p1NP1/7P/6Kn w - - 0 1', 'a4a5']]) {
      const r = kosten(E.parseFEN(fen), k);
      check(k + ' kost minder dan 1,00 (' + JSON.stringify(r) + ')', r.cost < 100);
    }
    /* Dd8+ wint de toren op h4 en geeft de loper op c6; op diepte 4 lijkt Dxg6 nog 1,35 beter */
    const S = E.parseFEN('6k1/5p2/1pB3q1/2n3Qp/p5pr/P3B3/1P3PPP/4R1K1 w - - 0 1');
    const r = kosten(S, 'g5d8');
    check('g5d8 is geen les: minder dan 2,00 (' + JSON.stringify(r) + ')', r.cost < 200);
    const diep = kosten(S, 'g5d8', 160000);
    check('vanaf diepte 5 kost g5d8 minder dan 1,00 (' + diep.d + ', ' + diep.cost + ')', diep.d >= 5 && diep.cost < 100);
  });

  regel('[7.1.10] elke lijn zegt hoe hij eindigt als hij het potje beëindigt: mat, pat, de derde keer dezelfde stelling, vijftig zetten of te weinig materiaal', function (check) {
    if (!bestaat(check)) return;
    const einde = function (r) { return r.einde ? r.einde.z + ' ' + r.einde.b : 'niets'; };
    const P = E.parseFEN('7k/8/6K1/8/8/8/8/5Q2 w - - 0 1'), p = kosten(P, 'f1f7');
    check('Df7 geeft pat, Df8 gaf mat (' + einde(p) + ')', einde(p) === 'pat mat');
    const W = speel(E.newGame(), ['f2f3', 'e7e5']), w = kosten(W, 'g2g4');
    check('na g4 eindigt de lijn in Dh4 mat, na de beste zet niet (' + einde(w) + ')', einde(w) === 'mat null');
    const T = speel(E.parseFEN(HERHAAL_FEN), ['g8f6', 'g1f3', 'f6g8', 'f3g1', 'g8f6', 'g1f3', 'f6g8']), t = kosten(T, 'f3g1');
    check('Pg1 zet de stelling voor de derde keer neer (' + einde(t) + ')', einde(t) === 'herhaling null');
    /* de honderdste halve zet zonder slag of pionzet; elke zet is er een */
    const V = E.parseFEN('k7/8/8/8/8/8/8/K6R w - - 99 80'), v = kosten(V, 'h1h2');
    check('vijftig zetten (' + einde(v) + ')', einde(v) === '50 50');
    /* het paard slaat de laatste toren: tegen een kale koning kan niemand meer mat zetten */
    const M = E.parseFEN('k7/8/8/4r3/8/5N2/8/7K w - - 0 1'), mm = kosten(M, 'f3e5');
    check('te weinig materiaal (' + einde(mm) + ')', einde(mm) === 'materiaal materiaal');
    const S = E.parseFEN(SUPER_FEN), s = kosten(S, 'c1d2');
    check('een lijn die het potje niet beëindigt, zegt niets (' + einde(s) + ')', einde(s) === 'null null');
  });

  /* 7.2: de les van een potje */

  const lesBestaat = function (check) {
    return check('de functies van de les bestaan', typeof E.rankLessons === 'function' && typeof E.lessonKind === 'function' &&
      typeof E.lessonUsed === 'function' && typeof E.lessonTerug === 'function');
  };
  /* dezelfde stelling met het bord gespiegeld en de kleuren omgedraaid: zwart is aan zet waar wit het was */
  const spiegelFen = function (fen) {
    const d = fen.split(' ');
    const om = function (s) { return s.replace(/[a-zA-Z]/g, function (c) { return c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase(); }); };
    const rokade = d[2] === '-' ? '-' : om(d[2]).split('').sort(function (a, b) { return 'KQkq'.indexOf(a) - 'KQkq'.indexOf(b); }).join('');
    return [om(d[0].split('/').reverse().join('/')), d[1] === 'w' ? 'b' : 'w', rokade, d[3] === '-' ? '-' : d[3][0] + (9 - +d[3][1]), d[4], d[5]].join(' ');
  };
  /* een veld of een zet op het gespiegelde bord */
  const spiegel = function (x) {
    const veld = function (v) { return v[0] + (9 - +v[1]); };
    return x.length === 2 ? veld(x) : veld(x.slice(0, 2)) + veld(x.slice(2, 4)) + x.slice(4);
  };
  const zelf = function (x) { return x; };
  const lesVan = function (fen, k, voor) {
    const S = speel(E.parseFEN(fen), voor || []), m = zet(S, k), r = E.moveCost(S, m);
    return { S: S, m: m, r: r, les: E.lessonKind(S, m, r) };
  };
  const isLes = function (r) { return E.rankLessons([{ ply: 0, r: r }]).length === 1; };
  /* de velden van een les die een veld of een zet zijn, en voor zwart dus gespiegeld */
  const VELDEN = ['sq', 'punish', 'mateWith', 'with', 'move'];
  /* de les van zet k na de zetten voor, met het kind als wit en gespiegeld als zwart; verwacht is wat de les van wit
     moet zijn. Met vooraf(x, w, naam) controleert een regel eerst dat de stelling is wat hij zegt. */
  const soortBeide = function (check, fen, k, voor, verwacht, vooraf) {
    for (const zwart of [false, true]) {
      const w = zwart ? spiegel : zelf, x = lesVan(zwart ? spiegelFen(fen) : fen, w(k), (voor || []).map(w));
      const naam = (zwart ? 'zwart ' : 'wit ') + w(k);
      if (vooraf) vooraf(x, w, naam);
      check(naam + ' is een les (' + JSON.stringify({ cost: x.r.cost, open: x.r.open }) + ')', isLes(x.r));
      for (const s of Object.keys(verwacht)) {
        const v = VELDEN.indexOf(s) >= 0 && verwacht[s] ? w(verwacht[s]) : verwacht[s];
        check(naam + ': ' + s + ' is ' + JSON.stringify(v) + ' (' + JSON.stringify(x.les) + ')', Array.isArray(v) ? JSON.stringify(x.les[s]) === JSON.stringify(v) : x.les[s] === v);
      }
      check(naam + ': de les draagt de beste zet ' + x.r.b, x.les.best === x.r.b && x.les.move === w(k));
    }
  };
  /* een potje vanaf fen: voor elke zet van wie eerst aan zet is de meting en de les */
  const potje = function (fen, zetten) {
    const S = E.parseFEN(fen), kind = S.turn, uit = [];
    for (const k of zetten) {
      const m = zet(S, k);
      if (S.turn === kind) { const r = E.moveCost(S, m); uit.push({ ply: S.hist.length, zet: k, r: r, les: E.lessonKind(S, m, r) }); }
      E.makeMove(S, m);
    }
    return { S: S, zetten: uit };
  };
  /* de truc die zet a na zet k zet, zoals de detector hem ziet */
  const trucNa = function (S, k, a) {
    E.makeMove(S, zet(S, k));
    const i = E.patternsAfterMove(S, zet(S, a));
    E.unmakeMove(S);
    return { vork: i.fork.length >= 2, penning: !!i.pin, spies: !!i.skewer, aftrek: i.discovered.length > 0 };
  };
  const nep = function (s, e) { return { s: s, e: e }; };
  /* kan het kind na zijn zet en het antwoord van Turbo met een zet die mag terugslaan op het veld van dat antwoord? */
  const kanTerug = function (x) {
    E.makeMove(x.S, x.m);
    const a = zet(x.S, x.r.lz[0]);
    E.makeMove(x.S, a);
    const ja = E.legalMoves(x.S).some(function (y) { return y.to === a.to; });
    E.unmakeMove(x.S);
    E.unmakeMove(x.S);
    return ja;
  };

  regel('[7.2.1] de drempels: een les kost minstens LES_MIN, 2,00, en een topzet hoogstens LES_TOP, 0,50; 2,00 is een les, 1,99 niet', function (check) {
    if (!lesBestaat(check)) return;
    check('LES_MIN is 200 en LES_TOP 50', E.LES_MIN === 200 && E.LES_TOP === 50);
    const r = E.rankLessons([{ ply: 0, r: nep(300, 100) }, { ply: 2, r: nep(299, 100) }]);
    check('2,00 wel, 1,99 niet (' + JSON.stringify(r) + ')', r.length === 1 && r[0].ply === 0);
  });

  regel('[7.2.2] de rangorde: de duurste eerst, bij gelijke kosten de vroegste, welke volgorde er ook in gaat; een zet zonder uitkomst staat er nooit in; de kosten komen uit de scores, ook van een bewaarde uitkomst', function (check) {
    if (!lesBestaat(check)) return;
    const zetten = [{ ply: 8, r: nep(500, 200) }, { ply: 2, r: nep(400, 100) }, { ply: 4, r: nep(900, 100) }, { ply: 6, r: null },
      { ply: 10 }, { ply: 12, r: { s: '900', e: 0 } }, { ply: 0, r: nep(300, 0) }, { ply: 14, r: nep(100, 50) }, { ply: 16, r: { s: 900, e: null } },
      { ply: 18, r: { s: 900 } }];
    const r = E.rankLessons(zetten);
    check('8,00, dan drie keer 3,00 van vroeg naar laat (' + r.map(function (x) { return x.ply; }).join(' ') + ')',
      r.map(function (x) { return x.ply; }).join(' ') === '4 0 2 8');
    check('de rangorde geeft de zetten zelf terug', r[0] === zetten[2]);
    const om = E.rankLessons(zetten.slice().reverse());
    check('omgekeerd erin, dezelfde rangorde (' + om.map(function (x) { return x.ply; }).join(' ') + ')', om.map(function (x) { return x.ply; }).join(' ') === '4 0 2 8');
    /* een uitkomst met cost en open die niet bij de scores passen: de scores beslissen */
    const s = E.rankLessons([{ ply: 0, r: { s: 300, e: 0, cost: 0, open: false } }, { ply: 2, r: { s: 100, e: 0, cost: 900, open: true } }]);
    check('de kosten komen uit s en e (' + JSON.stringify(s) + ')', s.length === 1 && s[0].ply === 0);
    /* mat geven telt als 10,00 en mat krijgen als min 10,00 */
    const m = E.rankLessons([{ ply: 0, r: nep(E.MATE - 3, 900) }, { ply: 2, r: nep(500, -E.MATE + 2) }]);
    check('afgekapt op 10,00 (' + m.map(function (x) { return x.ply; }).join(' ') + ')', m.map(function (x) { return x.ply; }).join(' ') === '2');
    check('een leeg potje heeft geen les', E.rankLessons([]).length === 0);
  });

  regel('[7.2.3] de kosten beslissen, niet of Turbo het verlies gebruikte; een potje dat ver verloren is, heeft geen les', function (check) {
    if (!lesBestaat(check)) return;
    /* Ta3 laat de toren hangen en Turbo pakt hem niet; Pe5 laat het paard hangen en Turbo pakt het wel */
    const p = potje('8/5pkp/6p1/8/2n5/5N2/5PPP/R5K1 w - - 0 1', ['a1a3', 'h7h6', 'a3a1', 'h6h5', 'f3e5', 'c4e5']);
    const r = E.rankLessons(p.zetten);
    check('de toren eerst, dan het paard (' + r.map(function (x) { return x.zet + ' ' + x.r.cost; }).join(', ') + ')',
      r.length === 2 && r[0].zet === 'a1a3' && r[1].zet === 'f3e5');
    check('de toren liet Turbo liggen, het paard pakte hij', r.length === 2 && !E.lessonUsed(r[0].les, p.S) && E.lessonUsed(r[1].les, p.S));
    /* een gemiste mat van 10,00 gaat voor een verlies van 3,00 dat Turbo gebruikte, en het grootste verlies voor kleinere
       die hij gebruikte */
    const kies = E.rankLessons([{ ply: 0, r: nep(E.MATE - 1, 500) }, { ply: 2, r: nep(0, -300) }]);
    check('de gemiste mat eerst', kies[0].ply === 0);
    const groot = E.rankLessons([{ ply: 0, r: nep(0, -300) }, { ply: 2, r: nep(0, -900) }, { ply: 4, r: nep(0, -500) }]);
    check('het grootste verlies eerst', groot.map(function (x) { return x.ply; }).join(' ') === '2 4 0');
    /* wit heeft een koning en twee pionnen tegen een dame en twee torens */
    const v = potje('1r1r3k/8/8/3q4/8/8/P6P/6K1 w - - 0 1', ['a2a3', 'h8g8', 'h2h3', 'g8h8', 'g1h2']);
    check('ver verloren: geen zet is open (' + v.zetten.map(function (x) { return x.r.s; }).join(' ') + ')', v.zetten.every(function (x) { return !x.r.open; }));
    check('en geen les', E.rankLessons(v.zetten).length === 0);
  });

  regel('[7.2.4] de vier nagekeken stellingen en Le2-f3 die een truc leek, staan niet in de rangorde', function (check) {
    if (!lesBestaat(check)) return;
    for (const [fen, k] of [['8/3k4/4NP2/4P3/3P4/1NP5/8/3K4 w - - 0 1', 'f6f7'], ['1n1q1b2/r2knpp1/pp1pr3/2p5/6p1/PN1Q1b2/1PP4P/R1BK1B1R w - - 0 1', 'd1d2'],
      ['r1b1k1r1/4qp1p/ppnp2p1/8/P3P3/1P1p1NP1/7P/6Kn w - - 0 1', 'a4a5'], ['6k1/5p2/1pB3q1/2n3Qp/p5pr/P3B3/1P3PPP/4R1K1 w - - 0 1', 'g5d8'],
      ['2r4k/8/3P4/p4p1p/PbP3pP/R7/1PKNB1PR/2B3N1 w - - 7 41', 'e2f3']]) {
      const r = kosten(E.parseFEN(fen), k);
      check(k + ' is geen les (' + r.cost + ')', E.rankLessons([{ ply: 0, r: r }]).length === 0);
    }
  });

  regel('[7.2.5] mat: na de zet zet Turbo mat in de lijn, met het aantal van zijn zetten en zijn eerste zet, ook met zwart', function (check) {
    if (!lesBestaat(check)) return;
    soortBeide(check, E.START_FEN, 'g2g4', ['f2f3', 'e7e5'], { kind: 'mat', matIn: 1, punish: 'd8h4' });
    /* Td2 laat de onderste rij gaan: Tb1+ Td1 Txd1 */
    soortBeide(check, '1r4k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'd1d2', [], { kind: 'mat', matIn: 2, punish: 'b8b1' });
  });

  regel('[7.2.6] gemist met mat: de lijn na de beste zet zet mat, met het aantal zetten van het kind en de eerste zet, ook met zwart', function (check) {
    if (!lesBestaat(check)) return;
    soortBeide(check, '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'h2h3', [], { kind: 'gemist', matIn: 1, mateWith: 'a1a8' });
    /* Kb6, Pf7, Kc7, Pg5 en Ta1 zet mat; Th2 laat de koning ontsnappen */
    soortBeide(check, 'k7/8/2K5/6n1/8/8/8/7R w - - 0 1', 'h1h2', [], { kind: 'gemist', matIn: 3, mateWith: 'c6b6' });
    /* na Th2 zet het kind zelf mat in drie: een lijn die met mat eindigt, is pas een mat van Turbo als het kind mat staat */
    const zelf3 = lesVan('k7/8/2K5/8/8/8/8/7R w - - 0 1', 'h1h2');
    check('Th2: de lijn eindigt in mat van het kind (' + zelf3.r.lz.join(' ') + ')', zelf3.r.einde.z === 'mat' && zelf3.r.lz.length % 2 === 0);
    check('Th2: geen mat van Turbo maar een gemiste mat in twee (' + JSON.stringify(zelf3.les) + ')',
      zelf3.les.kind === 'gemist' && zelf3.les.matIn === 2 && zelf3.les.mateWith === 'c6b6');
  });

  regel('[7.2.7] remise: de lijn na de zet eindigt in remise en de zet scoort 0; pat door de zet zelf, of later in de lijn; een pat die de zoektocht niet zag, is geen remise', function (check) {
    if (!lesBestaat(check)) return;
    /* Dc7 geeft pat waar Dc8 mat gaf: een les van 10,00 */
    soortBeide(check, 'k7/8/1K6/8/8/8/8/2Q5 w - - 0 1', 'c1c7', [], { kind: 'remise', pat: true, reden: 'pat', punish: null },
      function (x, w, naam) { check(naam + ' kost 10,00 (' + x.r.cost + ')', x.r.cost === 1000); });
    /* Df1 laat Txf1+ toe, en na Kxf1 staat zwart pat */
    soortBeide(check, '8/8/8/8/8/3Q4/5K1p/r6k w - - 0 1', 'd3f1', [], { kind: 'remise', pat: false, reden: 'pat', punish: 'a1f1' });
    /* de honderdste halve zet zonder slag; Txh2 had het paard gewonnen */
    soortBeide(check, 'k7/8/8/8/8/8/7n/K6R w - - 99 80', 'h1g1', [], { kind: 'remise', pat: false, reden: '50', punish: null });
    soortBeide(check, HERHAAL_FEN, 'f3g1', ['g8f6', 'g1f3', 'f6g8', 'f3g1', 'g8f6', 'g1f3', 'f6g8'], { kind: 'remise', pat: false, reden: 'herhaling', punish: null });
    /* na Kg1 eten beide koningen de pion van de ander: te weinig materiaal, waar d7 de pion liet promoveren */
    soortBeide(check, '8/8/3P2k1/8/8/4p3/8/5K2 w - - 0 1', 'f1g1', [], { kind: 'remise', pat: false, reden: 'materiaal', punish: 'g6f6' });
    /* na Kb5 staat zwart aan het eind van de lijn pat, maar de score is die van een gewonnen stelling; met zwart als kind
       na Kd1 net zo */
    for (const [fen, k] of [['k7/8/1K6/8/8/8/8/2Q5 w - - 0 1', 'b6b5'], ['8/8/8/8/8/8/3q4/K1k5 b - - 0 1', 'c1d1']]) {
      const x = lesVan(fen, k);
      check(k + ': de lijn eindigt pat met een score van ' + x.r.e, x.r.einde.z === 'pat' && x.r.e > 0);
      check(k + ': geen remise (' + JSON.stringify(x.les) + ')', x.les.kind !== 'remise');
    }
  });

  regel('[7.2.8] ruil: Turbo slaat terug op het veld waar het kind sloeg, en alleen als de ruil daar het hele verlies is', function (check) {
    if (!lesBestaat(check)) return;
    soortBeide(check, '4k3/8/2p5/3p4/8/8/8/3QK3 w - - 0 1', 'd1d5', [], { kind: 'ruil', sq: 'd5', verlies: 800, punish: 'c6d5' });
    /* Dxh7 Txh7: de ruil kost 8 punten, maar Lxd4 haalt er een terug */
    soortBeide(check, 'r1bqkb1r/pppn1ppp/3p4/3N4/3p4/3QB3/PPP1PPPP/1R1K1B1R w kq - 0 11', 'd3h7', [], { kind: 'hang', sq: 'h7', piece: 'dame', verlies: 700, punish: 'h8h7' },
      function (x, w, naam) { check(naam + ': Turbo slaat terug op het veld', x.r.lz[0] === w('h8h7')); });
  });

  regel('[7.2.9] hang: Turbo pakt een stuk dat niemand dekt, met waar het stond, wat het dekte en wie het dekte; niet als dat stuk het kleinste deel van het verlies is', function (check) {
    if (!lesBestaat(check)) return;
    soortBeide(check, '6k1/8/8/4n3/8/8/1B6/5RK1 w - - 0 1', 'f1f3', [],
      { kind: 'hang', self: true, defender: null, moved: false, sq: 'f3', piece: 'toren', points: 5, verlies: 500, punish: 'e5f3' });
    soortBeide(check, '4r1k1/8/8/4N3/5B2/8/8/6K1 w - - 0 1', 'f4c1', [],
      { kind: 'hang', self: false, defender: 'loper', moved: true, sq: 'e5', piece: 'paard', points: 3, verlies: 300, punish: 'e8e5' });
    soortBeide(check, '4r1k1/8/8/4N3/8/8/8/2B1R1K1 w - - 0 1', 'c1e3', [], { kind: 'hang', self: false, defender: 'toren', moved: false, sq: 'e5', piece: 'paard' });
    /* Dxh5 slaat zelf, maar Turbo pakt elders het paard dat de dame dekte: geen ruil */
    soortBeide(check, '5rk1/8/8/2b4p/3N4/8/8/3Q2K1 w - - 0 1', 'd1h5', [],
      { kind: 'hang', self: false, defender: 'dame', moved: true, sq: 'd4', piece: 'paard', points: 3, verlies: 200, punish: 'c5d4' });
    /* 4.f3 laat de loper op c4 hangen; vroeger heette dit de vork Dh4+ */
    soortBeide(check, E.START_FEN, 'f2f3', ['g1h3', 'e7e6', 'e2e3', 'b8a6', 'f1c4', 'd7d5'],
      { kind: 'hang', self: false, defender: null, moved: false, sq: 'c4', piece: 'loper', points: 3, verlies: 300, punish: 'd5c4' });
    /* Pxc2+ pakt een pion, maar de vork wint de toren */
    soortBeide(check, '4k2r/8/8/8/1n6/8/2P5/2R1K3 w - - 0 1', 'c1a1', [], { kind: 'truc', sq: 'c2', piece: 'pion', points: 1, verlies: 600, punish: 'b4c2' });
    /* de grens: een pion van 2 punten verlies is precies de helft en een hang; een pion van 3 punten verlies is minder */
    soortBeide(check, '3kr1n1/2n1p1b1/2p3qp/p2p4/1pPP1P2/P4QPB/RP1K4/2N5 w - - 8 28', 'f3e2', [],
      { kind: 'hang', self: false, defender: 'dame', moved: true, sq: 'g3', piece: 'pion', points: 1, verlies: 200, punish: 'g6g3' },
      function (x, w, naam) { check(naam + ': niemand kan terugslaan', !kanTerug(x)); });
    soortBeide(check, 'r1bqkb1r/1p2p2p/2pp1ppn/1Bn5/N3PPP1/P1P4P/3P4/1RBQK1NR w Kkq - 0 12', 'e1f1', [], { kind: 'verlies', verlies: 300, punish: 'c5e4' },
      function (x, w, naam) {
        E.makeMove(x.S, x.m);
        const slaat = E.isCapture(x.S, zet(x.S, x.r.lz[0]));
        E.unmakeMove(x.S);
        check(naam + ': Pxe4 pakt een pion die niemand dekt', slaat && !kanTerug(x));
      });
  });

  regel('[7.2.10] slag: Turbo wint een ruil op een gedekt stuk, en alleen als die ruil het hele verlies is', function (check) {
    if (!lesBestaat(check)) return;
    soortBeide(check, '6k1/8/b7/8/8/8/2P5/3Q2K1 w - - 0 1', 'd1d3', [],
      { kind: 'slag', by: 'loper', sq: 'd3', piece: 'dame', points: 9, verlies: 600, punish: 'a6d3' });
    /* bxc2 slaat een pion die de loper dekt; de ruil kost niets, de toren pakt daarna de loper */
    soortBeide(check, 'k7/7r/8/8/8/1p6/2P5/1B4K1 w - - 0 1', 'g1f2', [], { kind: 'verlies', verlies: 300, punish: 'b3c2' },
      function (x, w, naam) { check(naam + ': de pion op c2 is gedekt', kanTerug(x)); });
    /* Lxd3 cxd3: een ruil van 6 punten, maar Pd6 en dxe4 halen er een paard van terug */
    soortBeide(check, '6k1/8/8/8/2n1n2K/8/2P5/3Q1b2 w - - 0 1', 'd1d3', [], { kind: 'verlies', verlies: 400, punish: 'f1d3' },
      function (x, w, naam) { check(naam + ': de dame is gedekt', kanTerug(x)); });
  });

  regel('[7.2.11] truc: het antwoord van Turbo is een vork, een penning, een spies of een aftrekaanval die in de lijn een stuk wint', function (check) {
    if (!lesBestaat(check)) return;
    const is = function (soort) {
      return function (x, w, naam) {
        const t = trucNa(x.S, x.les.move, x.r.lz[0]), aan = Object.keys(t).filter(function (k) { return t[k]; });
        check(naam + ': alleen een ' + soort + ' (' + aan.join(', ') + ')', aan.join(' ') === soort);
      };
    };
    soortBeide(check, '6k1/8/8/8/3n4/R7/5K2/8 w - - 0 1', 'f2e3', [], { kind: 'truc', verlies: 500, punish: 'd4c2', sq: undefined }, is('vork'));
    soortBeide(check, '3r2k1/8/8/8/4N3/8/P7/3K4 w - - 0 1', 'd1e1', [], { kind: 'truc', verlies: 300, punish: 'd8e8' }, is('penning'));
    soortBeide(check, '7k/7b/3K4/8/8/1R6/8/8 w - - 0 1', 'd6e6', [], { kind: 'truc', verlies: 500, punish: 'h7g8' }, is('spies'));
    /* Ld4+ geeft schaak en zet de toren op de dame: wat de truc wint, staat op het veld van de aftrekaanval */
    soortBeide(check, '4r1k1/6pp/8/4b3/8/8/6PP/4Q1K1 w - - 0 1', 'h2h3', [], { kind: 'truc', verlies: 400, punish: 'e5d4' }, is('aftrek'));
    /* exd3 en passant vorkt paard en toren: het geslagen stuk is de pion op d4, niet het veld waar de slag landt */
    for (const zwart of [false, true]) {
      const w = zwart ? spiegel : zelf, x = lesVan(zwart ? spiegelFen('8/7k/8/8/4p3/8/2NPR1PP/6K1 w - - 0 1') : '8/7k/8/8/4p3/8/2NPR1PP/6K1 w - - 0 1', w('d2d4'));
      check(w('d2d4') + ': een truc met de pion op ' + w('d4') + ' (' + JSON.stringify(x.les) + ')', x.les.kind === 'truc' && x.les.punish === w('e4d3') &&
        x.les.sq === w('d4') && x.les.piece === 'pion' && x.les.points === 1);
    }
    /* cxd5 vorkt c4 en e4, maar de loper slaat terug: de vork wint niets, de toren pakt daarna de pion op a2 */
    soortBeide(check, 'r4rk1/5ppp/2p5/3p4/2N1B3/8/P4PPP/3Q2K1 w - - 0 1', 'd1d5', [], { kind: 'verlies', verlies: 800, punish: 'c6d5' }, is('vork'));
  });

  regel('[7.2.12] verlies: het antwoord van Turbo is niets van dat alles, zoals een promotie, of de lijn heeft geen antwoord; 2 punten verlies is al een verlies en 2 punten winst al een winst', function (check) {
    if (!lesBestaat(check)) return;
    soortBeide(check, '7k/8/8/8/8/8/2p5/1R3K2 w - - 0 1', 'b1b7', [], { kind: 'verlies', verlies: 800, punish: 'c2c1q', sq: undefined });
    /* een zoektocht van een halve zet heeft geen antwoord van Turbo in de lijn: het verlies zit in de slagen erna */
    const S = E.parseFEN('6k1/8/8/4n3/8/8/1B6/5RK1 w - - 0 1'), m = zet(S, 'f1f3'), kort = E.moveCost(S, m, 50), les = E.lessonKind(S, m, kort);
    check('Tf3 met 50 posities: een ronde, geen lijn en 5 punten verlies (' + JSON.stringify(kort) + ')', kort.d === 1 && kort.lz.length === 0 && kort.punten.verlies === 5);
    check('een verlies zonder antwoord (' + JSON.stringify(les) + ')', les.kind === 'verlies' && les.verlies === 500 && les.punish === null);
    /* de grenzen: 2 punten verlies is een verlies, 2 punten winst een winst, ook waar de kosten onder 2,00 blijven */
    const twee = lesVan('6k1/2p5/3b4/8/8/8/5PPP/3R2K1 w - - 0 1', 'd1d6'), winst = lesVan('2q3k1/8/2B5/7r/8/8/5PPP/3Q2K1 w - - 0 1', 'c6e4');
    check('Txd6 cxd6: 2 punten verlies (' + JSON.stringify(twee.les) + ')', twee.r.punten.verlies === 2 && twee.les.kind === 'ruil' && twee.les.verlies === 200);
    check('Le4: 2 punten winst gemist (' + JSON.stringify(winst.les) + ')', winst.r.punten.winst === 2 && winst.r.punten.verlies === 0 &&
      winst.les.kind === 'beter' && winst.les.winst === 200);
  });

  regel('[7.2.13] gemist met een stuk: de beste zet slaat en de ruil daar wint minstens 2 punten en niet meer dan de winst; niet als het kind zelf op dat veld sloeg', function (check) {
    if (!lesBestaat(check)) return;
    /* Dxh5 naast het vrije paard op a4: vroeger geen moment, nu 3,60 */
    soortBeide(check, '1k6/8/8/7p/n7/8/8/3Q2K1 w - - 0 1', 'd1h5', [], { kind: 'gemist', sq: 'a4', piece: 'paard', points: 3, winst: 300, with: 'd1a4' },
      function (x, w, naam) { check(naam + ' kost 3,60 (' + x.r.cost + ')', x.r.cost === 360); });
    /* gxf6 Dxf6: een paard voor een pion, een ruil van precies 2 punten */
    soortBeide(check, 'r2qk2r/ppp2ppp/2n2n2/2bpp1P1/P3P3/7b/1PPP1P1P/RNBQKBR1 w Qkq - 0 7', 'd1f3', [],
      { kind: 'gemist', sq: 'f6', piece: 'paard', points: 3, winst: 200, with: 'g5f6' });
    /* Txc5 bxc5: dxc5 had de toren gewonnen, maar het kind sloeg zelf op c5 */
    soortBeide(check, '6k1/8/1p6/2r5/3P4/8/8/2R3K1 w - - 0 1', 'c1c5', [], { kind: 'beter', winst: 500, sq: undefined });
    /* exd5 slaat een pion en vorkt de paarden: de ruil op d5 is maar 1 punt */
    soortBeide(check, '6k1/8/2n1n3/3p4/4P3/8/8/6K1 w - - 0 1', 'g1f1', [], { kind: 'beter', winst: 300 },
      function (x, w, naam) { check(naam + ': de beste zet slaat de pion', x.r.b === w('e4d5')); });
    /* exd6 en passant had paard en toren gevorkt: de ruil op d5, waar de pion stond, is maar 1 punt */
    soortBeide(check, '6k1/2n1r2p/8/3pP3/8/8/6PP/6K1 w - d6 0 1', 'h2h3', [], { kind: 'beter', winst: 300 },
      function (x, w, naam) { check(naam + ': de beste zet slaat en passant', x.r.b === w('e5d6') && zet(x.S, x.r.b).flags === 'e'); });
    /* Pxa5 slaat de dame, maar Lxd1 pakt de toren: de ruil op a5 is 9 punten, de winst 4 */
    soortBeide(check, '6k1/8/8/q7/6b1/1N5P/5PP1/3R2K1 w - - 0 1', 'd1d3', [], { kind: 'beter', winst: 400 },
      function (x, w, naam) { check(naam + ': de beste zet slaat de dame', x.r.b === w('b3a5')); });
  });

  regel('[7.2.14] beter: de winst is minstens 2 punten op een andere manier; stil: geen getal', function (check) {
    if (!lesBestaat(check)) return;
    soortBeide(check, 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'e1d2', [], { kind: 'beter', winst: 500 },
      function (x, w, naam) { check(naam + ': de beste zet is de vork Pc7+', x.r.b === w('b5c7')); });
    /* Te8 laat een pion gaan, Txe4 had per saldo een punt gewonnen */
    soortBeide(check, '2kr4/1ppn1Npp/p2b4/4r3/n1P1B3/8/PPP2PPP/2R3KR b - - 0 21', 'e5e8', [], { kind: 'stil', verlies: undefined, winst: undefined, punish: undefined },
      function (x, w, naam) { check(naam + ': 1 punt verlies en 1 punt winst', x.r.punten.verlies === 1 && x.r.punten.winst === 1); });
  });

  regel('[7.2.15] de volgorde waar twee soorten passen: mat, remise, een gemiste mat, een verlies, een winst; ruil voor hang, hang voor truc, ruil en slag voor truc', function (check) {
    if (!lesBestaat(check)) return;
    /* Ta3 laat Dc1 mat toe terwijl Ta8 mat gaf */
    soortBeide(check, '6k1/5ppp/8/8/8/8/1q3PPP/R5K1 w - - 0 1', 'a1a3', [], { kind: 'mat', matIn: 1, punish: 'b2c1' },
      function (x, w, naam) { check(naam + ': ook de beste zet zet mat', x.r.einde.b === 'mat'); });
    /* Df1 geeft na Txf1+ Kxf1 pat, terwijl De4+ mat gaf en Txf1 ook 4 punten wint */
    soortBeide(check, '8/8/8/8/8/3Q4/5K1p/r6k w - - 0 1', 'd3f1', [], { kind: 'remise' },
      function (x, w, naam) { check(naam + ': ook mat en 4 punten verlies', x.r.einde.b === 'mat' && x.r.punten.verlies === 4); });
    /* Th3 geeft de toren aan het paard, terwijl Kb6 mat in drie gaf */
    soortBeide(check, 'k7/8/2K5/6n1/8/8/8/7R w - - 0 1', 'h1h3', [], { kind: 'gemist', matIn: 3 },
      function (x, w, naam) { check(naam + ': ook 5 punten verlies', x.r.punten.verlies === 5); });
    /* Pg4 geeft het paard, Lxe5 had er een gewonnen: 3 tegen 3 */
    soortBeide(check, '6k1/8/8/4n3/8/8/1B5N/6K1 w - - 0 1', 'h2g4', [], { kind: 'hang', sq: 'g4' },
      function (x, w, naam) { check(naam + ': verlies en winst even groot', x.r.punten.verlies === 3 && x.r.punten.winst === 3); });
    /* Pe4 geeft het paard, Lxe5 had de toren gewonnen: 3 tegen 5 */
    soortBeide(check, '6k1/8/8/4r3/8/6N1/1B6/6K1 w - - 0 1', 'g3e4', [], { kind: 'gemist', sq: 'e5', piece: 'toren', winst: 500, with: 'b2e5' },
      function (x, w, naam) { check(naam + ': 3 verlies, 5 winst', x.r.punten.verlies === 3 && x.r.punten.winst === 5); });
    /* de dame op d5 staat na de slag onbeschermd, maar de ruil is het hele verlies */
    soortBeide(check, '4k3/8/2p5/3p4/8/8/8/3QK3 w - - 0 1', 'd1d5', [], { kind: 'ruil' },
      function (x, w, naam) { check(naam + ': de dame staat onbeschermd', !kanTerug(x)); });
    /* cxd5 pakt de onbeschermde dame en vorkt de paarden, en de lijn pakt er een */
    soortBeide(check, 'r4rk1/5ppp/2p5/3p4/2N1N3/8/P4PPP/3Q2K1 w - - 0 1', 'd1d5', [], { kind: 'hang', sq: 'd5', piece: 'dame', points: 9 },
      function (x, w, naam) { check(naam + ': ook een vork die wint', trucNa(x.S, x.les.move, x.r.lz[0]).vork && x.r.lz[2] === w('d5e4')); });
    /* Dxb4 Lxb4 is een ruil van 8 punten, en de loper pent daar de pion e7 voor de loper f8 en slaat de loper erachter */
    soortBeide(check, '1k2rbr1/1ppnppp1/pq3n1p/8/1P1PpN1P/2B1P3/P1P1KPP1/R2Q1B1R b - h3 0 21', 'b6b4', [], { kind: 'ruil', sq: 'b4', verlies: 800, punish: 'c3b4' },
      function (x, w, naam) { check(naam + ': ook een penning die wint', trucNa(x.S, x.les.move, x.r.lz[0]).penning && x.r.lz[2] === w('b4f8')); });
    /* een slag en een truc die allebei passen kwam in zoektochten niet voor: een gemaakte uitkomst. Pxd3 wint 2 punten op de
       gedekte toren en vorkt daar dame en toren, en de lijn slaat de dame; met een verlies van 3 is het de truc */
    for (const zwart of [false, true]) {
      const w = zwart ? spiegel : zelf, S = E.parseFEN(zwart ? spiegelFen('6k1/8/8/4n3/8/3R4/P1P2R2/4Q1K1 w - - 0 1') : '6k1/8/8/4n3/8/3R4/P1P2R2/4Q1K1 w - - 0 1');
      const m = zet(S, w('a2a3'));
      const r = function (v) {
        return { z: w('a2a3'), b: w('g1h1'), s: 0, e: -100 * v, lz: [w('e5d3'), w('g1h1'), w('d3e1')], lb: [], einde: { z: null, b: null }, d: 4,
          punten: { verlies: v, winst: 0, verschil: v } };
      };
      const slag = E.lessonKind(S, m, r(2)), truc = E.lessonKind(S, m, r(3));
      check((zwart ? 'zwart' : 'wit') + ': de slag gaat voor de truc (' + JSON.stringify(slag) + ')', slag.kind === 'slag' && slag.sq === w('d3') && slag.verlies === 200);
      check((zwart ? 'zwart' : 'wit') + ': zonder de slag is het de vork (' + JSON.stringify(truc) + ')', truc.kind === 'truc' && truc.truc === 'vork' &&
        JSON.stringify(truc.doelen) === JSON.stringify(['dame', 'toren']));
    }
  });

  regel('[7.2.16] elke les draagt de beste zet en bij een verlies het antwoord van Turbo; de les zoekt niets en laat het bord zoals het was', function (check) {
    if (!lesBestaat(check)) return;
    const VERLIES = ['mat', 'remise', 'ruil', 'hang', 'slag', 'truc', 'verlies'];
    for (const [fen, k, voor] of [[E.START_FEN, 'g2g4', ['f2f3', 'e7e5']], ['k7/8/1K6/8/8/8/8/2Q5 w - - 0 1', 'c1c7'], ['8/8/8/8/8/3Q4/5K1p/r6k w - - 0 1', 'd3f1'],
      ['6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'h2h3'], ['4k3/8/2p5/3p4/8/8/8/3QK3 w - - 0 1', 'd1d5'], ['6k1/8/8/4n3/8/8/1B6/5RK1 w - - 0 1', 'f1f3'],
      ['6k1/8/b7/8/8/8/2P5/3Q2K1 w - - 0 1', 'd1d3'], ['6k1/8/8/8/3n4/R7/5K2/8 w - - 0 1', 'f2e3'], ['7k/8/8/8/8/8/2p5/1R3K2 w - - 0 1', 'b1b7'],
      ['1k6/8/8/7p/n7/8/8/3Q2K1 w - - 0 1', 'd1h5'], ['r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'e1d2'], ['2kr4/1ppn1Npp/p2b4/4r3/n1P1B3/8/PPP2PPP/2R3KR b - - 0 21', 'e5e8']]) {
      const S = speel(E.parseFEN(fen), voor || []), m = zet(S, k), r = E.moveCost(S, m), bord = E.toFEN(S), n = S.hist.length, n0 = E.nodesSearched();
      const les = E.lessonKind(S, m, r);
      check(k + ': geen positie gezocht (' + (E.nodesSearched() - n0) + ')', E.nodesSearched() === n0);
      check(k + ': het bord blijft zoals het was', E.toFEN(S) === bord && S.hist.length === n);
      check(k + ': de beste zet ' + r.b + ' (' + JSON.stringify(les) + ')', les.best === r.b && les.move === k && les.ply === n && les.moveNo === S.full);
      if (VERLIES.indexOf(les.kind) >= 0) check(k + ': het antwoord van Turbo ' + r.lz[0], les.punish === (r.lz[0] || null));
      else check(k + ': geen antwoord bij een kans', les.punish === undefined);
    }
  });

  regel('[7.2.17] gebruikt: Turbo speelde het antwoord van de lijn, of sloeg op het veld van het stuk, en een truc alleen met de zet van de truc; teruggeslagen: het kind sloeg op dat veld terug', function (check) {
    if (!lesBestaat(check)) return;
    /* de les van zet k na de zetten voor, en het potje dat daarna verder ging met de zetten na */
    const metLes = function (fen, voor, k) {
      const x = lesVan(fen, k, voor);
      return { les: x.les, r: x.r, na: function (na) { return speel(E.parseFEN(fen), voor.concat([k], na)); } };
    };
    /* 2.La6: Pxa6 is het antwoord van de lijn, bxa6 slaat op hetzelfde veld, Pf6 laat de loper staan */
    const la6 = metLes(E.START_FEN, ['e2e4', 'e7e5'], 'f1a6');
    check('het antwoord van de lijn ' + la6.les.punish + ': gebruikt', la6.les.punish === 'b8a6' && E.lessonUsed(la6.les, la6.na(['b8a6'])));
    check('een ander stuk op hetzelfde veld: gebruikt', E.lessonUsed(la6.les, la6.na(['b7a6'])));
    check('iets anders: niet gebruikt', !E.lessonUsed(la6.les, la6.na(['g8f6'])));
    const vork = metLes('6k1/8/8/8/3n4/R7/5K2/8 w - - 0 1', [], 'f2e3');
    check('een truc met de zet van de truc: gebruikt', E.lessonUsed(vork.les, vork.na(['d4c2'])));
    check('een truc zonder: niet gebruikt', !E.lessonUsed(vork.les, vork.na(['g8g7'])));
    /* dxe5 vorkt dame en paard; Lxe5 slaat op hetzelfde veld, maar is de truc niet */
    const t = metLes('r1bk1b1r/pppn1ppp/3qpn2/3p4/3PPB2/2N2BN1/PPP2PPP/R2Q1RK1 b - - 13 14', [], 'd7e5');
    check('een truc die slaat: een ander stuk op dat veld telt niet (' + JSON.stringify(t.les) + ')', t.les.kind === 'truc' && t.les.sq === 'e5' &&
      E.lessonUsed(t.les, t.na(['d4e5'])) && !E.lessonUsed(t.les, t.na(['f4e5'])));
    const mat = metLes(E.START_FEN, ['f2f3', 'e7e5'], 'g2g4');
    check('mat: het antwoord van de lijn', E.lessonUsed(mat.les, mat.na(['d8h4'])) && !E.lessonUsed(mat.les, mat.na(['g8f6'])));
    const pat = metLes('k7/8/1K6/8/8/8/8/2Q5 w - - 0 1', [], 'c1c7');
    check('pat door de zet zelf: gebeurd, ook zonder zet van Turbo', E.lessonUsed(pat.les, pat.na([])));
    /* na Df1+ moet Turbo wel terugslaan: een ander antwoord in de lijn staat hier voor een potje waarin hij iets anders deed */
    const later = metLes('8/8/8/8/8/3Q4/5K1p/r6k w - - 0 1', [], 'd3f1'), na = later.na(['a1f1']);
    check('remise later: het antwoord van de lijn', later.les.kind === 'remise' && E.lessonUsed(later.les, na) &&
      !E.lessonUsed(Object.assign({}, later.les, { punish: 'a1a2' }), na));
    const promotie = metLes('7k/8/8/8/8/8/2p5/1R3K2 w - - 0 1', [], 'b1b7');
    check('verlies: alleen het antwoord van de lijn', E.lessonUsed(promotie.les, promotie.na(['c2c1q'])) && !E.lessonUsed(promotie.les, promotie.na(['c2c1r'])));
    for (const [fen, k] of [['6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'h2h3'], ['1k6/8/8/7p/n7/8/8/3Q2K1 w - - 0 1', 'd1h5'], ['r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'e1d2'],
      ['2kr4/1ppn1Npp/p2b4/4r3/n1P1B3/8/PPP2PPP/2R3KR b - - 0 21', 'e5e8']]) {
      const x = metLes(fen, [], k);
      check(k + ': een kans van het kind was er, hoe Turbo ook speelde (' + x.les.kind + ')', E.lessonUsed(x.les, x.na([])));
    }
    /* Dd3 Lxd3: cxd3 slaat terug, Kxh3 slaat ergens anders, Kg7 liet Turbo de dame staan */
    const slag = metLes('6k1/8/b7/8/6K1/7p/2P5/3Q4 w - - 0 1', [], 'd1d3');
    const terug = slag.na(['a6d3', 'c2d3']), elders = slag.na(['a6d3', 'g4h3']), nee = slag.na(['g8g7', 'g4h3']);
    check('de slag is een les', slag.les.kind === 'slag' && isLes(slag.r));
    check('cxd3: gebruikt en teruggeslagen', E.lessonUsed(slag.les, terug) && E.lessonTerug(slag.les, terug));
    check('Kxh3: gebruikt, niet teruggeslagen', E.lessonUsed(slag.les, elders) && !E.lessonTerug(slag.les, elders));
    check('Kg7: niet gebruikt en niet teruggeslagen', !E.lessonUsed(slag.les, nee) && !E.lessonTerug(slag.les, nee));
    check('een potje zonder zet van Turbo na de les: niet gebruikt', !E.lessonUsed(slag.les, slag.na([])));
    /* Dxd4 exd4 Pxd4: het kind slaat terug op het veld, maar een ruil kent geen terugslaan */
    const ruil = metLes('4k3/8/8/4p3/3n4/5N2/8/3QK3 w - - 0 1', [], 'd1d4'), rna = ruil.na(['e5d4', 'f3d4']);
    check('alleen een slag kent terugslaan (' + JSON.stringify(ruil.les) + ')', ruil.les.kind === 'ruil' && E.lessonUsed(ruil.les, rna) && !E.lessonTerug(ruil.les, rna));
  });

  regel('[7.2.18] open is geen tweede toets: met beide scores afgekapt op 10,00 kost een zet in een stelling die niet open is hoogstens 1,00, en haalt hij LES_MIN nooit', function (check) {
    if (!lesBestaat(check)) return;
    const scores = [-E.MATE + 1, -E.MATE + 40, -110000, 110000, E.MATE - 40, E.MATE - 1];
    for (let x = -1500; x <= 1500; x += 25) scores.push(x);
    let dicht = 0, fout = null;
    for (const s of scores) for (const e of scores) {
      const k = E.lessonCost(s, e);
      if (k.open) continue;
      dicht++;
      if (k.cost >= E.LES_MIN && !fout) fout = [s, e, k.cost];
    }
    check('scores die niet open zijn, nagekeken (' + dicht + ')', dicht > 1000);
    check('geen daarvan kost LES_MIN of meer (' + JSON.stringify(fout) + ')', fout === null);
    check('en de rangorde laat ze weg', E.rankLessons([{ ply: 0, r: nep(-900, -1000) }, { ply: 2, r: nep(-950, -E.MATE + 2) }]).length === 0);
  });

  regel('[7.2.19] niemand dekt een stuk als het kind na de slag van Turbo niet kan terugslaan met een zet die mag: een stuk dat aan zijn koning vastzit dekt niets, en een lijn door het slaande stuk heen dekt wel; een verdediger heet zo alleen als hij voor de zet had mogen terugslaan', function (check) {
    if (!lesBestaat(check)) return;
    /* Dh2-e5? Lxe5 Lxe5: de loper op b2 slaat terug door c3 heen, dus een ruil van 6 punten, geen onbeschermde dame */
    soortBeide(check, '6k1/8/8/8/1p6/2b5/1B5Q/6K1 w - - 0 1', 'h2e5', [], { kind: 'slag', by: 'loper', sq: 'e5', piece: 'dame', points: 9, verlies: 600, punish: 'c3e5' },
      function (x, w, naam) { check(naam + ': de loper op ' + w('b2') + ' kan terugslaan', kanTerug(x) && x.r.lz[1] === w('b2e5')); });
    /* Dd1-d4? Lxd4: het paard op e2 zit vast aan de koning en mag niet terugslaan */
    soortBeide(check, '4r1k1/8/5b2/8/8/8/4N3/3QK3 w - - 0 1', 'd1d4', [], { kind: 'hang', self: true, defender: null, sq: 'd4', piece: 'dame', points: 9, verlies: 900, punish: 'f6d4' },
      function (x, w, naam) {
        E.makeMove(x.S, x.m);
        check(naam + ': het paard staat op de lijn naar ' + w('d4'), E.findAttacker(x.S, E.sqFromAlg(w('d4')), x.S.turn === 'w' ? 'b' : 'w') >= 0);
        E.unmakeMove(x.S);
        check(naam + ': maar niemand mag terugslaan', !kanTerug(x));
      });
    /* Df3? Txf3 Kxf3: alleen de koning slaat terug, en ook dat is dekken */
    soortBeide(check, '6k1/5r1p/8/8/8/8/P5K1/3Q4 w - - 0 1', 'd1f3', [], { kind: 'slag', by: 'toren', sq: 'f3', piece: 'dame', points: 9, verlies: 400, punish: 'f7f3' },
      function (x, w, naam) {
        E.makeMove(x.S, x.m);
        E.makeMove(x.S, zet(x.S, x.r.lz[0]));
        const terug = E.legalMoves(x.S).filter(function (y) { return y.to === E.sqFromAlg(w('f3')); });
        check(naam + ': alleen de koning kan terugslaan', terug.length === 1 && x.S.board[terug[0].from].toLowerCase() === 'k');
        E.unmakeMove(x.S);
        E.unmakeMove(x.S);
      });
    /* exd3 en passant: dekken is het stuk terugslaan dat sloeg, dus op d3, waar c2 dat kan; een gemaakte uitkomst */
    for (const zwart of [false, true]) {
      const w = zwart ? spiegel : zelf, S = E.parseFEN(zwart ? spiegelFen('6k1/8/4n3/8/4p3/8/2PP3P/6K1 w - - 0 1') : '6k1/8/4n3/8/4p3/8/2PP3P/6K1 w - - 0 1');
      const r = { z: w('d2d4'), b: w('h2h3'), s: 0, e: -200, lz: [w('e4d3'), w('c2d3'), w('e6d4')], lb: [], einde: { z: null, b: null }, d: 4, punten: { verlies: 2, winst: 0, verschil: 2 } };
      const les = E.lessonKind(S, zet(S, w('d2d4')), r);
      check((zwart ? 'zwart' : 'wit') + ': de pion die en passant viel, was gedekt op ' + w('d3') + ' (' + JSON.stringify(les) + ')', les.kind === 'verlies');
    }
    /* h3? Lxd4: het paard dat d4 lijkt te dekken, zat voor en na de zet vast aan de koning: niemand dekte de loper, ook niet voor h3 */
    soortBeide(check, '4r1k1/8/5b2/8/3B4/8/4N2P/4K3 w - - 0 1', 'h2h3', [], { kind: 'hang', self: false, defender: null, moved: false, sq: 'd4', piece: 'loper', points: 3, punish: 'f6d4' },
      function (x, w, naam) {
        check(naam + ': het paard staat op de lijn naar ' + w('d4'), E.findAttacker(x.S, E.sqFromAlg(w('d4')), x.S.turn) >= 0);
        check(naam + ': maar niemand mag terugslaan', !kanTerug(x));
      });
    /* Le3 laat het paard los en sluit de toren af: voor de zet dekten loper en toren het paard, de loper die wegging is de verdediger */
    soortBeide(check, '4r1k1/8/8/4N3/5B2/8/8/4R1K1 w - - 0 1', 'f4e3', [], { kind: 'hang', self: false, defender: 'loper', moved: true, sq: 'e5', piece: 'paard', punish: 'e8e5' });
  });

  regel('[7.2.20] de truc die wint, met zijn naam en zijn stukken: Turbo slaat later met het stuk van de truc, terwijl dat nog staat, een stuk waar de truc op mikte; bij een penning mag ook een ander stuk het voorste slaan; anders is het een verlies', function (check) {
    if (!lesBestaat(check)) return;
    /* elke truc apart, met de stukken die een zin noemt */
    soortBeide(check, '6k1/8/8/8/3n4/R7/5K2/8 w - - 0 1', 'f2e3', [], { kind: 'truc', truc: 'vork', stukTurbo: 'paard', doelen: ['koning', 'toren'] });
    /* een vork op drie stukken: het geslagen stuk en het belangrijkste andere */
    soortBeide(check, '6k1/8/8/8/3n4/R7/5K2/4B3 w - - 0 1', 'f2e3', [], { kind: 'truc', truc: 'vork', stukTurbo: 'paard', doelen: ['koning', 'toren'] },
      function (x, w, naam) {
        E.makeMove(x.S, x.m);
        const i = E.patternsAfterMove(x.S, zet(x.S, x.r.lz[0]));
        E.unmakeMove(x.S);
        check(naam + ': de vork valt drie stukken aan (' + i.fork.length + ')', i.fork.length === 3);
      });
    soortBeide(check, '3r2k1/8/8/8/4N3/8/P7/3K4 w - - 0 1', 'd1e1', [], { kind: 'truc', truc: 'penning', stukTurbo: 'toren', doelen: ['paard', 'koning'] });
    /* Lb4 pent de toren die de koning dekt en slaat hem: het voorste stuk was gedekt en is geen doel van een vork */
    soortBeide(check, '5bk1/5ppp/8/8/8/8/3R1PPP/4K3 w - - 0 1', 'g2g3', [], { kind: 'truc', truc: 'penning', stukTurbo: 'loper', doelen: ['toren', 'koning'] },
      function (x, w, naam) {
        const t = trucNa(x.S, x.les.move, x.r.lz[0]);
        check(naam + ': alleen een penning, en de loper slaat de toren', t.penning && !t.vork && x.r.lz[2] === w('b4d2'));
      });
    /* Te8 pent de loper die f3 dekt; na Kf1 slaat de pion d5 hem: een ander stuk op het voorste stuk */
    soortBeide(check, 'r5k1/6pp/2p5/3p4/4B3/5P2/P6P/4K3 w - - 0 1', 'a2a3', [], { kind: 'truc', truc: 'penning', stukTurbo: 'toren', doelen: ['loper', 'koning'] },
      function (x, w, naam) { check(naam + ': de pion slaat het voorste stuk', x.r.lz[2] === w('d5e4')); });
    soortBeide(check, '7k/7b/3K4/8/8/1R6/8/8 w - - 0 1', 'd6e6', [], { kind: 'truc', truc: 'spies', stukTurbo: 'loper', doelen: ['koning', 'toren'] });
    soortBeide(check, '4r1k1/6pp/8/4b3/8/8/6PP/4Q1K1 w - - 0 1', 'h2h3', [], { kind: 'truc', truc: 'aftrekaanval', stukTurbo: 'toren', doelen: ['dame'] });
    /* Dh5+ is voor de detector ook een vork van pion en koning, maar de lijn wint de dame achter de koning: een spies */
    soortBeide(check, '3r1rk1/1p3ppp/p1p5/3pp1q1/P3P3/2PP1K2/B1P2P1P/1R1Q4 w - - 0 23', 'b1b7', [], { kind: 'truc', truc: 'spies', stukTurbo: 'dame', doelen: ['koning', 'dame'] },
      function (x, w, naam) { const t = trucNa(x.S, x.les.move, x.r.lz[0]); check(naam + ': de detector ziet vork en spies', t.vork && t.spies); });
    /* Dxd8+ is ook een penning van loper en toren, maar de lijn wint de dame achter de koning: een spies */
    soortBeide(check, '1rbb1qnr/1p1knNp1/p3p3/4P2p/2B5/P3BN2/1P3PPP/R2Q1RK1 b - - 0 16', 'd7e8', [],
      { kind: 'truc', truc: 'spies', stukTurbo: 'dame', doelen: ['koning', 'dame'], sq: 'd8', piece: 'loper' },
      function (x, w, naam) { const t = trucNa(x.S, x.les.move, x.r.lz[0]); check(naam + ': de detector ziet penning en spies', t.penning && t.spies); });
    /* Lxf6+ wordt meteen geslagen en de dame valt later door de vork Pc6+: wat Lxf6+ deed, won niets */
    soortBeide(check, 'r2qk2r/2p2ppp/p4nb1/2p1N1B1/4P1P1/2PP3P/P1P5/R2Q1RK1 b kq - 1 15', 'e8e7', [], { kind: 'verlies', verlies: 600, punish: 'g5f6', truc: undefined },
      function (x, w, naam) { check(naam + ': de lijn slaat de loper meteen terug', x.r.lz[1] === w('g7f6')); });
    /* Pxf2 valt de toren op h1 aan en de loper op d1, die de toren dekt en evenveel punten waard is als het paard: geen vork. Wat
       de toren kost, is het aftrekschaak van de toren op d8 */
    soortBeide(check, 'r1br2k1/ppp1nppp/8/8/P7/2PnB3/1P3P1P/RN1BK2R w KQ - 3 16', 'e1d2', [], { kind: 'verlies', verlies: 600, punish: 'd3f2', truc: undefined },
      function (x, w, naam) { check(naam + ': de detector ziet een vork', trucNa(x.S, x.les.move, x.r.lz[0]).vork && x.r.lz[2] === w('f2h1')); });
    /* Dc3 vorkt het paard op c2 en de koning, maar de koning van Turbo slaat het paard, niet de dame: geen truc */
    soortBeide(check, 'r1kq1br1/1p2p1pp/p3pn2/6B1/3nP3/3P4/PPP2PPP/R2KQB1R b - - 3 16', 'd4c2', [], { kind: 'verlies', verlies: 200, punish: 'e1c3', truc: undefined },
      function (x, w, naam) { check(naam + ': een vork, en een ander stuk slaat zijn doel', trucNa(x.S, x.les.move, x.r.lz[0]).vork && x.r.lz[4] === w('d1c2')); });
    /* Dg5+ vorkt koning en loper; de detector ziet ook een spies van loper en paard, maar die zijn evenveel punten waard */
    soortBeide(check, '1k1r1b1r/ppp2ppp/5q2/3pp3/3n4/P4N1P/1PPKPPBP/1R1Q3R w - - 0 14', 'f3g1', [], { kind: 'truc', truc: 'vork', stukTurbo: 'dame', doelen: ['koning', 'loper'] },
      function (x, w, naam) { const t = trucNa(x.S, x.les.move, x.r.lz[0]); check(naam + ': de detector ziet vork en spies', t.vork && t.spies && x.r.lz[2] === w('g5g2')); });
    /* Lijnen waarin een doel of het stuk van de truc eerst verzet, of het stuk van de truc eerst geslagen wordt, kwamen in
       zoektochten niet voor: gemaakte uitkomsten, met het kind als wit en gespiegeld als zwart. */
    const gemaakt = function (fen, k, b, lz, v, verwacht) {
      for (const zwart of [false, true]) {
        const w = zwart ? spiegel : zelf, S = E.parseFEN(zwart ? spiegelFen(fen) : fen);
        const r = { z: w(k), b: w(b), s: 0, e: -100 * v, lz: lz.map(w), lb: [], einde: { z: null, b: null }, d: 4, punten: { verlies: v, winst: 0, verschil: v } };
        const les = E.lessonKind(S, zet(S, w(k)), r);
        for (const x of Object.keys(verwacht)) {
          check((zwart ? 'zwart ' : 'wit ') + lz.map(w).join(' ') + ': ' + x + ' is ' + JSON.stringify(verwacht[x]) + ' (' + JSON.stringify(les) + ')',
            JSON.stringify(les[x]) === JSON.stringify(verwacht[x]));
        }
      }
    };
    /* Pc2 vorkt toren en loper; de loper vlucht naar d4, waar het paard hem toch slaat */
    gemaakt('6k1/8/8/2b5/1n6/R1P1B3/7P/6K1 w - - 0 1', 'h2h3', 'g1f1', ['b4c2', 'e3d4', 'c2d4'], 3, { kind: 'truc', truc: 'vork', doelen: ['toren', 'loper'] });
    /* Pc2 vorkt twee torens; de loper van Turbo slaat die op e3 en het kind slaat daar terug: wie op een doelveld slaat, is niet
       het paard */
    gemaakt('6k1/8/8/2b5/1n6/R3R3/5P1P/6K1 w - - 0 1', 'h2h3', 'g1f1', ['b4c2', 'g1h1', 'c5e3', 'f2e3'], 3, { kind: 'verlies', truc: undefined });
    /* daarna slaat het paard de pion op e3, niet de toren die daar stond: een doel dat een ander stuk sloeg, is geen doel meer */
    gemaakt('6k1/8/8/2b5/1n6/R3R3/5P1P/6K1 w - - 0 1', 'h2h3', 'g1f1', ['b4c2', 'g1h1', 'c5e3', 'f2e3', 'c2e3'], 3, { kind: 'verlies', truc: undefined });
    /* of het paard zet zonder te slaan: een zet die niets slaat, wint nooit een truc */
    gemaakt('6k1/8/8/2b5/1n6/R3R3/5P1P/6K1 w - - 0 1', 'h2h3', 'g1f1', ['b4c2', 'g1h1', 'c5e3', 'f2e3', 'c2d4'], 3, { kind: 'verlies', truc: undefined });
    /* de loper van de spies gaat eerst naar f7 en slaat dan de toren */
    gemaakt('7k/7b/3K4/8/8/1R6/8/8 w - - 0 1', 'd6e6', 'b3b8', ['h7g8', 'e6e5', 'g8f7', 'e5e4', 'f7b3'], 5, { kind: 'truc', truc: 'spies', stukTurbo: 'loper', doelen: ['koning', 'toren'] });
    /* Lb4 pent het paard, het kind slaat de loper, en daarna slaat de pion het paard: de penning staat dan niet meer */
    gemaakt('5bk1/8/8/8/3p4/P1N5/1P5P/4K3 w - - 0 1', 'h2h3', 'c3e2', ['f8b4', 'a3b4', 'd4c3'], 3, { kind: 'verlies', truc: undefined });
    /* De5 vorkt toren en paard en pent de toren voor de koning; de dame slaat de toren, het doel van allebei: de vork gaat voor */
    gemaakt('6kN/8/8/q7/8/4R3/3N3P/4K3 w - - 0 1', 'h2h3', 'e3e8', ['a5e5', 'h3h4', 'e5e3'], 5, { kind: 'truc', truc: 'vork', stukTurbo: 'dame', doelen: ['toren', 'paard'] });
    /* Ld5 vorkt dame en paard en spiest de dame voor de toren; de loper slaat de dame: de vork gaat voor de spies */
    gemaakt('6k1/5b1p/8/8/2Q5/5N2/R6P/6K1 w - - 0 1', 'h2h3', 'c4c8', ['f7d5', 'g1h1', 'd5c4'], 9, { kind: 'truc', truc: 'vork', stukTurbo: 'loper', doelen: ['dame', 'paard'] });
    /* Ld4 pent het paard voor de koning en zet de toren vrij op het paard; de toren slaat het: de penning gaat voor de aftrekaanval */
    gemaakt('4r1k1/8/8/4b3/8/4N3/P6P/6K1 w - - 0 1', 'a2a3', 'e3d5', ['e5d4', 'h2h3', 'e8e3'], 3, { kind: 'truc', truc: 'penning', stukTurbo: 'loper', doelen: ['paard', 'koning'] });
    /* een paard en een loper zijn evenveel punten: een paard voor een loper is geen penning, een loper voor een paard geen spies */
    gemaakt('r5k1/8/8/8/4N3/8/4B3/6K1 w - - 0 1', 'g1h1', 'e2d3', ['a8e8', 'h1g1', 'e8e4'], 3, { kind: 'verlies', truc: undefined });
    gemaakt('r5k1/8/8/8/4B3/8/4N3/6K1 w - - 0 1', 'g1h1', 'e2d4', ['a8e8', 'e4f3', 'e8e2'], 3, { kind: 'verlies', truc: undefined });
    /* aftrekschaak: het paard dat wegging pakt de dame, de toren die vrijkwam gaf alleen schaak */
    soortBeide(check, '4r1k1/8/8/Q3n3/8/8/7P/4K3 w - - 0 1', 'h2h3', [], { kind: 'verlies', verlies: 900, punish: 'e5c4', truc: undefined },
      function (x, w, naam) { check(naam + ': een aftrekaanval die schaak geeft', trucNa(x.S, x.les.move, x.r.lz[0]).aftrek && x.r.lz[2] === w('c4a5')); });
  });

  console.log('\nengine-orakel: ' + nogNietN + ' nog niet gebouwd, ' + gebouwdN + ' gebouwd');
  if (fouten) { console.log(fouten + ' ENGINE ORACLE FAILURES'); throw new Error('engine-orakel: ' + fouten + ' fouten'); }
  console.log('ALL ENGINE ORACLE TESTS PASSED');
})();
