/* End-to-end UI flow tests, headless. Loaded after dom-shim + engine + ui-only. */
var fails = 0;
function ok(name, cond) {
  if (!cond) fails++;
  print((cond ? 'PASS' : 'FAIL') + '  ' + name);
}

/* "Nu niet" legt een briefje in de bus van wie uitnodigde; de tests hieronder tellen de
   bussen van hun eigen briefjes, dus dat antwoord gaat na de tik weer weg */
async function nuNiet() {
  var voor = Object.keys(__server.buses);
  fire(__els.invNee, 'click');
  for (var j = 0; j < 40; j++) await null;
  Object.keys(__server.buses).forEach(function (b) { if (voor.indexOf(b) < 0) delete __server.buses[b]; });
}
/* init already ran at load; name modal should be open (no stored name) */
ok('init: name modal open', !__els.overlay.classList.contains('hidden'));
P.name = 'Testkind'; closeModal();

/* iOS 15.0 kent crypto.randomUUID niet (de shim ook niet): dan maakt de terugval het apparaat-id */
ok('apparaat-id: zonder randomUUID 32 hex-tekens', typeof crypto.randomUUID === 'undefined' && /^[0-9a-f]{32}$/.test(DEV));

/* close any queued level-up modals so later modal assertions see past them */
/* thuis komt een venster voor een nieuw level of een trofee die nog niet te zien was; een kind tikt het weg */
function closeLevelUps() {
  var guard = 0;
  while (guard++ < 8 && !__els.overlay.classList.contains('hidden')) {
    if (__els.modalBox.innerHTML.indexOf('Level omhoog') >= 0) fire(__els.lvlOk, 'click');
    else if (__els.modalBox.innerHTML.indexOf('id="trofOk"') >= 0) fire(__els.trofOk, 'click');
    else break;
  }
}
/* geen weekdoel gezet: zo kan doel-XP de exacte XP-checks hieronder niet vertroebelen */
ok('init: geen weekdoel bij een vers profiel', P.weekGoal === null);

/* ---------- scan drill: 5 perfect rounds ---------- */
var xp0 = P.xp, stars0 = P.stars;
startDrill('scan');
drainTimers();
ok('scan: task built', !!(session && session.task && session.task.targets.length >= 1));
var rounds = 0;
while (session && session.kind === 'scan' && session.round <= 5 && rounds < 10) {
  rounds++;
  ok('scan r' + session.round + ': marking phase', session.phase === 'marking');
  session.task.targets.forEach(sq => BD.marks.add(sq));
  scanCheck();
  ok('scan r' + session.round + ': 3 stars awarded', session.phase === 'review');
  nextRound();
  drainTimers();
}
closeLevelUps();
ok('scan: summary modal', __els.modalBox.innerHTML.indexOf('Rondje klaar') >= 0);
ok('scan: 15 stars earned', P.stars - stars0 === 15);
ok('[3.7] scan: 150 XP, zonder reeksbonus', P.xp - xp0 === 150);
ok('scan: perfect rounds counted', P.c.perfectScans === 5);
ok('[3.7] badge: geen Vuurpijl meer voor 5 op een rij', !P.badges.vlam && P.c.drie === 5);
closeModal();

/* ---------- scan explanations: Oscar's screenshot scenario ---------- */
startDrill('scan');
drainTimers();
var oFen = 'r1b1kb1r/ppppqppp/2n5/3P4/4Ppn1/2N5/PPP1NPPP/R2QKB1R w KQkq - 0 1';
var oS = parseFEN(oFen);
var oDet = freePiecesEx(oS);
session.S = oS;
session.task = { S: oS, type: 'free', targets: oDet.map(function (d) { return d.sq; }),
  extra: null, details: oDet };
session.phase = 'marking';
BD.marks.clear();
BD.marks.add(sqFromAlg('f4'));   /* found the free pawn */
BD.marks.add(sqFromAlg('g4'));   /* wrong: knight nobody can capture */
/* c6 (good trade) is missed */
scanCheck();
/* [2.4] de redenen staan onder het bord */
var explHtml = __els.bubble.innerHTML + __els.taskBox.innerHTML;
ok('expl: missed c6 explained as trade', explHtml.indexOf('Winst voor jou') >= 0);
ok('expl: mentions capturing pawn d5', explHtml.indexOf('pion op d5') >= 0);
ok('expl: wrong g4 explained (not capturable)', explHtml.indexOf('Geen enkel wit stuk') >= 0);
ok('expl: points math 3 vs 1', explHtml.indexOf('3 punten') >= 0 && explHtml.indexOf('1 punt') >= 0);

/* attacked-type explanations */
var aS = parseFEN('6k1/6b1/8/8/8/8/1P6/R5K1 w - - 0 1'); /* Bg7 attacks Ra1 via long diagonal? b2 blocks: no. Use rook attacked by bishop directly */
aS = parseFEN('6k1/8/8/8/8/2b5/8/R5K1 w - - 0 1'); /* Bc3 attacks a1 rook */
session.S = aS;
session.task = { S: aS, type: 'attacked', targets: attackedPieces(aS, 'w'), extra: null, details: null };
session.phase = 'marking';
BD.marks.clear(); /* miss everything */
scanCheck();
explHtml = __els.bubble.innerHTML + __els.taskBox.innerHTML;
ok('expl: attacked names attacker', explHtml.indexOf('loper op c3') >= 0);

/* ---------- trucendoos: mat in twee is een plan van twee stappen ---------- */
startDrill('trucs');
drainTimers();
var m2S = parseFEN('k7/8/2K5/8/8/8/8/7R w - - 0 1');
var m2Kb6 = legalMoves(m2S).find(function (m) { return alg(m.to) === 'b6'; });
var m2Rh7 = legalMoves(m2S).find(function (m) { return alg(m.to) === 'h7'; });
session.S = m2S;
session.task = { S: m2S, type: 'mat2', answers: [{ m: m2Kb6, info: null }], hintUsed: false };
session.phase = 'puzzle'; session.tries = 0; BD.mode = 'puzzle';
var m2Earned = session.earned;
puzzleAttempt(m2Kb6);
drainTimers();
ok('mat2: na de dwingende zet antwoordt Turbo en is het jouw matzet', session.phase === 'puzzle2' &&
  session.S.hist.length === 2 && session.mate2Answers.length >= 1 &&
  __els.hulpZin.innerHTML.indexOf('Nu jij: geef mat') >= 0);
var m2Wrong = legalMoves(session.S).find(function (m) { return !session.mate2Answers.some(function (a) { return sameMove(a, m); }); });
puzzleAttempt(m2Wrong);
drainTimers();
ok('mat2: geen mat = uitleg en nog een kans', session.phase === 'puzzle2' && session.tries === 1 &&
  __els.hulpZin.innerHTML.indexOf('Nog geen mat') >= 0);
puzzleAttempt(session.mate2Answers[0]);
drainTimers();
ok('mat2: matzet na één misser = 1 ster, boekje telt', session.phase === 'review' &&
  session.earned - m2Earned === 1 && (P.c.pat.mat2 || 0) >= 1);
/* twee keer mis op de eerste zet: de hele matvoering wordt voorgespeeld */
nextRound();
drainTimers();
var m2S2 = parseFEN('k7/8/2K5/8/8/8/8/7R w - - 0 1');
session.S = m2S2;
session.task = { S: m2S2, type: 'mat2', answers: [{ m: legalMoves(m2S2).find(function (m) { return alg(m.to) === 'b6'; }), info: null }], hintUsed: false };
session.phase = 'puzzle'; session.tries = 0; BD.mode = 'puzzle';
m2Earned = session.earned;
puzzleAttempt(legalMoves(m2S2).find(function (m) { return alg(m.to) === 'h7'; }));
/* Turbo's antwoord op een foute poging staat eerst op het bord */
drainTimers();
ok('mat2: eerste misser = nog een poging', session.phase === 'puzzle' && session.tries === 1);
puzzleAttempt(legalMoves(m2S2).find(function (m) { return alg(m.to) === 'h7'; }));
drainTimers();
ok('mat2: tweede misser = voorgespeeld tot mat, 0 sterren', session.phase === 'review' &&
  session.earned === m2Earned && gameStatus(session.S).reason === 'mat' &&
  __els.taskBox.innerHTML.indexOf('Daarna kon Turbo de mat niet meer tegenhouden') >= 0);

/* ---------- koning ontsnapt ---------- */
startDrill('koning');
drainTimers();
ok('koning: opdracht gebouwd met 1-4 reddingen', !!(session.task && session.task.answers.length >= 1 &&
  session.task.answers.length <= 4) && session.phase === 'puzzle' && session.diff > 0);
/* deterministisch: alleen h3 of h4 voorkomt Rb1-mat */
var kS = parseFEN('1r4k1/8/8/8/8/8/r6P/6K1 w - - 0 1');
var kH3 = legalMoves(kS).find(function (m) { return alg(m.to) === 'h3'; });
var kH4 = legalMoves(kS).find(function (m) { return alg(m.to) === 'h4'; });
var kKf1 = legalMoves(kS).find(function (m) { return alg(m.to) === 'f1'; });
session.S = kS;
session.task = { S: kS, type: 'mat1', answers: [{ m: kH3, info: null }, { m: kH4, info: null }], hintUsed: false };
session.phase = 'puzzle'; session.tries = 0; BD.mode = 'puzzle'; BD.check = kS.kings.w;
var kEarned = session.earned;
puzzleAttempt(kKf1);
ok('koning: fout = Turbo laat het mat zien', session.phase === 'busy');
drainTimers();
ok('koning: bord hersteld, nog een poging', session.phase === 'puzzle' && session.S.hist.length === 0 &&
  session.tries === 1 && __els.hulpZin.innerHTML.indexOf('Probeer nog een zet') >= 0);
koningHint();
ok('koning: hint laat het reddende stuk glimmen', session.task.hintUsed && BD.glow.has(kH3.from));
puzzleAttempt(kH4);
drainTimers();
ok('koning: redding na een misser = 1 ster', session.phase === 'review' && session.earned - kEarned === 1 &&
  __els.taskBox.innerHTML.indexOf('Gered') >= 0);
/* twee missers: de redding wordt voorgedaan */
nextRound();
drainTimers();
var kS2 = parseFEN('1r4k1/8/8/8/8/8/r6P/6K1 w - - 0 1');
session.S = kS2;
session.task = { S: kS2, type: 'mat1', answers: [{ m: legalMoves(kS2).find(function (m) { return alg(m.to) === 'h3'; }), info: null }], hintUsed: false };
session.phase = 'puzzle'; session.tries = 0; BD.mode = 'puzzle';
kEarned = session.earned;
puzzleAttempt(legalMoves(kS2).find(function (m) { return alg(m.to) === 'f1'; }));
drainTimers();
puzzleAttempt(legalMoves(kS2).find(function (m) { return alg(m.to) === 'h1'; }));
drainTimers();
ok('koning: tweede misser = redding voorgedaan, 0 sterren', session.phase === 'review' &&
  session.earned === kEarned && __els.taskBox.innerHTML.indexOf('De redding was') >= 0);
/* een zet die het potje meteen uitmaakt is altijd een ontsnapping, ook als
   de voorraad hem niet als antwoord noemt */
nextRound();
drainTimers();
var eS = parseFEN('k7/8/1K6/8/8/8/r7/7R w - - 0 1');
session.S = eS;
session.task = { S: eS, type: 'mat1', answers: [{ m: legalMoves(eS).find(function (m) { return alg(m.to) === 'c6'; }), info: null }], hintUsed: false };
session.phase = 'puzzle'; session.tries = 0; BD.mode = 'puzzle';
kEarned = session.earned;
puzzleAttempt(legalMoves(eS).find(function (m) { return alg(m.from) === 'h1' && alg(m.to) === 'h8'; }));
drainTimers();
ok('koning: matzet telt als ontsnapping', session.phase === 'review' && session.earned - kEarned === 3 &&
  gameStatus(session.S).reason === 'mat');
/* red je stuk: de uitleg benoemt hoe (weg, gedekt, tegenaanval) */
nextRound();
drainTimers();
var pS = parseFEN('6k1/8/8/8/8/2b5/8/R5K1 w - - 0 1'); /* Bc3 valt Ra1 aan; weglopen redt */
var pRa2 = legalMoves(pS).find(function (m) { return alg(m.from) === 'a1' && alg(m.to) === 'a2'; });
session.S = pS;
session.task = { S: pS, type: 'stuk', hang: threatDetails(pS)[0], answers: [{ m: pRa2, info: null }], hintUsed: false };
session.phase = 'puzzle'; session.tries = 0; BD.mode = 'puzzle';
kEarned = session.earned;
puzzleAttempt(pRa2);
drainTimers();
ok('stuk: weggezet = 3 sterren met uitleg', session.phase === 'review' && session.earned - kEarned === 3 &&
  __els.taskBox.innerHTML.indexOf('Weggezet') >= 0);
/* gedekt alleen als slaan Turbo niets oplevert: Lxa1 Txa1 wint hem 2 punten, d3 dekt het paard wel echt */
ok('stuk: dekken wordt herkend', (stukHow(parseFEN('4r1k1/8/8/8/4N3/8/3P4/6K1 w - - 0 1'),
  legalMoves(parseFEN('4r1k1/8/8/8/4N3/8/3P4/6K1 w - - 0 1')).find(function (m) { return alg(m.from) === 'd2' && alg(m.to) === 'd3'; }),
  { sq: sqFromAlg('e4') }) || '').indexOf('Gedekt') >= 0);

/* ---------- openingsschool ---------- */
var pS0 = newGame();
ok('principes: startstand heeft niks', principles(pS0, 'w').centrum === 0 && principles(pS0, 'w').dev === 0);
makeMove(pS0, legalMoves(pS0).find(function (m) { return moveKey(m) === 'e2e4'; }));
ok('principes: e4 = pion in het midden plus een aanval op d5', principles(pS0, 'w').centrum === 3);
makeMove(pS0, legalMoves(pS0).find(function (m) { return moveKey(m) === 'e7e5'; }));
makeMove(pS0, legalMoves(pS0).find(function (m) { return moveKey(m) === 'g1f3'; }));
ok('principes: paard naar buiten telt als ontwikkeling', principles(pS0, 'w').dev === 1);
/* een geslagen paard staat niet buiten: het lege beginveld telt niet mee */
var pS1 = parseFEN('4k3/8/8/8/8/8/b7/1N2K3 b - - 0 1');
var devVoor = principles(pS1, 'w').dev;
makeMove(pS1, legalMoves(pS1).find(function (m) { return moveKey(m) === 'a2b1'; }));
ok('principes: een geslagen paard op zijn beginveld telt niet als ontwikkeling',
  devVoor === 0 && principles(pS1, 'w').dev === 0);

goHome();
startDrill('opening');
ok('opening: kiezer met coach en drie paden', __els.modalBox.innerHTML.indexOf('Openingsschool') >= 0 &&
  __els.modalBox.innerHTML.indexOf('coach') >= 0 && __els.modalBox.innerHTML.indexOf('Italiaans') >= 0 &&
  __els.modalBox.innerHTML.indexOf('Londen') >= 0 && __els.modalBox.innerHTML.indexOf('zwart') >= 0);
closeModal();
/* pad Italiaans: fout, goed, hint, en uitspelen */
var opdrO = wkGet(curWeek(), 'opdr');
startOpening('pad', PADEN[0]);
ok('pad: gestart als wit, zet 1 van 6', session.kind === 'opening' && session.mode === 'pad' && session.color === 'w' &&
  session.maxMoves === 6 && BD.mode === 'opening' && __els.roundChip.textContent === 'Zet 1 van 6');
var opM = function (k) { return legalMoves(session.S).find(function (m) { return moveKey(m) === k; }); };
onOpeningMove(opM('a2a3'));
ok('pad: verkeerde zet = tip en nog een kans', session.tries === 1 && session.S.hist.length === 0 &&
  __els.hulpZin.innerHTML.indexOf('Niet die') >= 0);
/* het waarom van de zet staat onder het bord tot Turbo gezet heeft; daarna de hint van de volgende zet */
var onderBord = [], echteHulpZin = hulpZin;
hulpZin = function (t) { onderBord.push(t || ''); echteHulpZin(t); };
onOpeningMove(opM('e2e4'));
drainTimers();
hulpZin = echteHulpZin;
ok('pad: goede zet na een misser = 2 sterren, uitleg, Turbo antwoordt uit het pad', session.kidMoves === 1 &&
  session.earned === 2 && session.S.hist.length === 2 && moveKey(session.S.hist[1].m) === 'e7e5' &&
  onderBord.some(function (t) { return t.indexOf('midden') >= 0; }) && BD.mode === 'opening' &&
  __els.hulpZin.innerHTML.indexOf(PADEN[0].hint[1]) >= 0);
openingHint();
ok('pad: hint toont een pijl', BD.arrows.length === 1 && session.hintUsed === true);
onOpeningMove(opM('g1f3'));
drainTimers();
ok('pad: met hint 2 sterren', session.earned === 4 && session.kidMoves === 2);
onOpeningMove(opM('a2a3'));
onOpeningMove(opM('a2a3'));
ok('pad: twee missers = de zet wordt aangewezen', BD.arrows.length === 1 && __els.hulpZin.innerHTML.indexOf('Deze bedoel ik') >= 0);
onOpeningMove(opM('f1c4'));
drainTimers();
ok('pad: aangewezen zet = 1 ster', session.earned === 5 && session.kidMoves === 3);
while (session && session.kind === 'opening' && BD.mode === 'opening') {
  onOpeningMove(opM(session.pad.moves[session.S.hist.length]));
  drainTimers();
}
closeLevelUps();
ok('pad: uitgespeeld met rokade en eindscherm', !!session && session.castled === true &&
  __els.modalBox.innerHTML.indexOf('Pad uitgespeeld') >= 0 && P.c.pad.italiaans === 1 &&
  session.earned === 5 + 9 && wkGet(curWeek(), 'opdr') === opdrO + 6);
fire(__els.mHome, 'click');
/* pad met zwart: Turbo begint, het kind speelt de zwarte zetten */
startOpening('pad', PADEN[2]);
ok('pad zwart: Turbo is eerst aan zet', session.color === 'b' && BD.mode === 'off');
drainTimers();
ok('pad zwart: na 1.e4 is het kind aan zet', session.S.hist.length === 1 && BD.mode === 'opening' && session.S.turn === 'b');
onOpeningMove(opM('e7e5'));
drainTimers();
ok('pad zwart: e5 goed, wit antwoordt uit het pad', session.earned === 3 && session.S.hist.length === 3 && session.S.turn === 'b');
goHome();
/* coach: boekzet, matige zet, dame te vroeg, valstrik */
startOpening('coach', null);
ok('coach: meters zichtbaar', !__els.meters.classList.contains('hidden') && __els.meters.innerHTML.indexOf('Centrum') >= 0);
var cS = session.S;
/* één lof, in de afgesproken volgorde: het midden gaat voor de boekzet */
ok('coach: boekzet e4 = 3 sterren', coachEval(cS, opM('e2e4')).stars === 3 && coachEval(cS, opM('e2e4')).msg.indexOf('midden') >= 0);
ok('coach: a3 = 1 ster met tip', coachEval(cS, opM('a2a3')).stars === 1 && coachEval(cS, opM('a2a3')).msg.indexOf('sterker') >= 0);
ok('coach: bord onaangeraakt door de beoordeling', cS.hist.length === 0);
onOpeningMove(opM('e2e4'));
drainTimers();
ok('coach: na e4 antwoordt Turbo en tellen de sterren', session.kidMoves === 1 && session.earned === 3 && session.S.hist.length === 2);
ok('coach: dame te vroeg = 0 sterren met uitleg', coachEval(session.S, opM('d1h5')).stars === 0 &&
  coachEval(session.S, opM('d1h5')).msg.indexOf('dame') >= 0);
/* valstrik: na 1.e4 e5 2.Pf3 Pc6 is Pxe5 een stuk weggeven */
var bS = parseFEN('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3');
var bEv = coachEval(bS, legalMoves(bS).find(function (m) { return moveKey(m) === 'f3e5'; }));
ok('coach: Pxe5 geeft een paard voor een pion, 0 sterren', bEv.stars === 0 &&
  bEv.msg === 'Pas op: na deze zet wint Turbo 2 punten. Turbo speelt dan <b>Paard c6 → e5, slaat paard</b>.');
ok('coach: rokade = 3 sterren', (function () {
  var rS = parseFEN('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 2 4');
  var ev = coachEval(rS, legalMoves(rS).find(function (m) { return m.flags === 'K'; }));
  return ev.stars === 3 && ev.castled === true && ev.msg.indexOf('Rokade') >= 0;
})());
/* zelfde stuk twee keer: tempo */
session.movedTo.add(sqFromAlg('a2'));
ok('coach: zelfde stuk nog eens = tip over tempo', coachEval(session.S, opM('a2a3')).msg.indexOf('zette je al') >= 0);
session.movedTo.clear();
/* de rest met boekzetten: acht zetten, eindscherm */
while (session && session.kind === 'opening' && BD.mode === 'opening') {
  onOpeningMove(bookMove(session.S) || pickMove(session.S, 2));
  drainTimers();
}
closeLevelUps();
ok('coach: na acht zetten het eindscherm', !!session && session.kidMoves === 8 &&
  __els.modalBox.innerHTML.indexOf('Opening klaar') >= 0 && __els.modalBox.innerHTML.indexOf('Centrum') >= 0);
fire(__els.mHome, 'click');
ok('opening: naar huis ruimt de meters op', session === null && __els.meters.classList.contains('hidden'));

/* ---------- speurogen: wat dreigt Turbo? ---------- */
startDrill('scan');
drainTimers();
var thS = parseFEN('6k1/8/8/8/8/2b5/8/R5K1 w - - 0 1'); /* Bc3 valt de toren aan, niets dekt hem */
var thDet = threatDetails(thS);
ok('dreiging: toren op a1 hangt voor Turbo', thDet.length === 1 && alg(thDet[0].sq) === 'a1' && thDet[0].gain >= 400);
session.S = thS;
session.task = { S: thS, type: 'threat', targets: thDet.map(function (d) { return d.sq; }), extra: null, details: thDet };
session.phase = 'marking';
BD.marks.clear();
BD.marks.add(sqFromAlg('g1')); /* fout: de koning telt niet */
scanCheck();
explHtml = __els.bubble.innerHTML + __els.taskBox.innerHTML;
ok('dreiging: gemiste toren uitgelegd met de aanvaller', explHtml.indexOf('loper op c3') >= 0 &&
  explHtml.indexOf('toren op a1') >= 0);
/* een gedekt stuk is geen dreiging */
var thS2 = parseFEN('6k1/8/5b2/8/3P4/2P5/8/6K1 w - - 0 1'); /* Bxd4 cxd4: slechte ruil voor Turbo */
ok('dreiging: gedekte pion is geen winst voor Turbo', threatDetails(thS2).length === 0);
ok('dreiging: in schaak geen dreigingsopdracht', threatDetails(parseFEN('6k1/8/8/8/8/2b5/8/R3K3 w - - 0 1')).length === 0);

/* ---------- De Beste Zet: even rondes zijn de valstrik-vraag ---------- */
/* een vaste reeks toevalsgetallen: de valstrik-vraag heeft een zoekbudget en
   geeft soms niets, dan komt een keuze uit drie */
var best3Random = Math.random, best3Zaad = 27;
Math.random = function () {
  best3Zaad = (best3Zaad + 0x6D2B79F5) >>> 0;
  var x = Math.imul(best3Zaad ^ (best3Zaad >>> 15), best3Zaad | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
};
startDrill('best3');
drainTimers();
ok('best3 r1: kiezen uit drie', session.round === 1 && !!(session.task && session.task.options));
nextRound();
drainTimers();
/* de antwoorden staan in de onderste knoppenrij, net als Klaar! */
ok('best3 r2: valstrik-vraag', session.round === 2 && typeof session.task.trap === 'boolean' &&
  !!actionBtns.ansTrap && actionBtns.ansTrap.textContent.indexOf('Valstrik') >= 0);
var earnedBefore = session.earned;
safeAnswer(session.task.trap);
drainTimers();
ok('safe: correct scores 3', session.earned - earnedBefore === 3);
ok('safe: review phase', session.phase === 'review');
nextRound(); drainTimers(); /* r3: kiezen */
nextRound(); drainTimers(); /* r4: valstrik */
ok('best3 r4: weer valstrik', session.round === 4 && typeof session.task.trap === 'boolean');
earnedBefore = session.earned;
safeAnswer(!session.task.trap);
drainTimers();
ok('safe: wrong scores 0', session.earned === earnedBefore);
ok('safe: review phase after wrong', session.phase === 'review');
Math.random = best3Random;

/* ---------- best3 drill ---------- */
wisRondje('best3'); /* [1.6] het rondje hierboven is bewaard; deze test wil een vers rondje */
startDrill('best3');
drainTimers();
ok('best3: task built', !!(session.task && session.task.options.length === 3));
var bi = session.task.options.indexOf(session.task.best);
var wi = (bi + 1) % 3;
pickOption(wi);
ok('best3: option picked', session.picked === wi);
best3Confirm();
drainTimers();
ok('best3: back to choose after wrong', session.phase === 'choose');
ok('best3: board restored', session.S.hist.length === 0);
pickOption(bi);
best3Confirm();
drainTimers();
ok('best3: correct on 2nd try = 1 star', session.earned === 1 && session.phase === 'review');
ok('best3: explanation shown on correct', /Goud|Ja, die is het/.test(__els.taskBox.innerHTML) &&
  __els.taskBox.innerHTML.indexOf('De beste was') >= 0);
/* wrong-wrong -> auto reveal (ronde 2 is de valstrik-vraag, die eerst beantwoorden) */
nextRound();
drainTimers();
safeAnswer(session.task.trap);
drainTimers();
nextRound();
drainTimers();
bi = session.task.options.indexOf(session.task.best);
var w1 = (bi + 1) % 3, w2 = (bi + 2) % 3;
earnedBefore = session.earned;
pickOption(w1); best3Confirm(); drainTimers();
pickOption(w2); best3Confirm(); drainTimers();
ok('best3: auto-reveal after 2 wrong', session.phase === 'review' && session.earned === earnedBefore);
ok('best3: explanation shown on reveal', __els.taskBox.innerHTML.indexOf('De beste was') >= 0);
/* deterministic explanation content: Qb4?? hangs the queen, Qb2+ is safe with check */
var eS = parseFEN('7k/8/8/8/7r/8/8/KQ6 w - - 0 1');
var eMoves = legalMoves(eS);
var eBad = eMoves.find(function (m) { return m.from === 1 && m.to === 49; });
var eGood = eMoves.find(function (m) { return m.from === 1 && m.to === 17; });
var eTask = { S: eS, options: [{ m: eBad, score: 0 }, { m: eGood, score: 0 }], best: null };
eTask.best = eTask.options[1];
var eLines = best3Explanations(eTask);
ok('best3 expl: hanging queen costs 9 points', eLines[1].indexOf('9 punten kwijt') >= 0);
ok('best3 expl: best line marked gold', eLines[0] === 'De beste was B: <b>Dame b1 → b2</b>.');
ok('best3 expl: board untouched', eS.hist.length === 0 && toFEN(eS) === '7k/8/8/8/7r/8/8/KQ6 w - - 0 1');

/* ---------- trucendrills ---------- */
startDrill('trucs');
drainTimers();
ok('trucs: taak gegenereerd', !!(session.task && session.task.answers.length >= 1 &&
  session.phase === 'puzzle'));
/* deterministische succes-ronde: vork-stelling injecteren */
var fS = parseFEN('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1');
var fM = legalMoves(fS).find(function (m) { return alg(m.from) === 'b5' && alg(m.to) === 'c7'; });
session.S = fS;
session.task = { S: fS, type: 'vork', answers: [{ m: fM, info: null }], hintUsed: false };
session.phase = 'puzzle';
session.tries = 0;
BD.mode = 'puzzle';
var earnedB = session.earned, vorkB = (P.c.pat.vork || 0), opdrB = wkGet(curWeek(), 'opdr');
puzzleAttempt(fM);
drainTimers();
ok('trucs: vork goed = 3 sterren', session.earned - earnedB === 3 && session.phase === 'review');
ok('trucs: boekje en weekteller lopen', P.c.pat.vork === vorkB + 1 && wkGet(curWeek(), 'opdr') === opdrB + 1);
/* fout-fout = onthulling met 0 sterren, bord blijft intact tot de onthulling */
var fS2 = parseFEN('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1');
var fM2 = legalMoves(fS2).find(function (m) { return alg(m.from) === 'b5' && alg(m.to) === 'c7'; });
var badM = legalMoves(fS2).find(function (m) { return m.from === 4; });
session.S = fS2;
session.task = { S: fS2, type: 'vork', answers: [{ m: fM2, info: null }], hintUsed: false };
session.phase = 'puzzle';
session.tries = 0;
BD.mode = 'puzzle';
earnedB = session.earned;
puzzleAttempt(badM);
drainTimers();
ok('trucs: fout telt poging, bord intact', session.tries === 1 && fS2.hist.length === 0);
puzzleAttempt(badM);
drainTimers();
ok('trucs: na 2 fouten onthulling', session.phase === 'review' && session.earned === earnedB &&
  fS2.hist.length === 1);

/* ---------- game: predict, guard, mate ---------- */
startGame(11);
ok('game: started, white to move', session.kind === 'game' && session.S.turn === 'w');
P.guard = false; P.predict = false;
/* kid plays e2-e4 via board clicks; no predict, Turbo replies by himself */
onCell(20); /* e2 */
ok('game: pawn selected', BD.sel === 20 && BD.dots.has(52));
onCell(52); /* e4 */
drainTimers();
ok('game: turbo replied', session.S.hist.length === 2 && session.S.turn === 'w');
/* predict window, driven directly: correct guess pays out */
var pm = pickMove(session.S, 2);
askPredict(pm);
ok('[2.8] predict: de vraag staat in de strook en er loopt geen klok', BD.mode === 'predict' &&
  !!session.pending && !session.predictTimer && !__els.predictBar.classList.contains('hidden'));
var xpBefore = P.xp;
resolvePredict(pm.from); /* correct prediction */
ok('predict: bonus +15', P.xp - xpBefore >= 15);
ok('predict: bar hidden again', __els.predictBar.classList.contains('hidden'));
/* Turbo wacht op een tik, hoe lang het ook duurt; "Speel maar" laat hem zetten, zonder bonus */
var pm2 = pickMove(session.S, 2);
var hBefore = session.S.hist.length;
var xpB2 = P.xp;
askPredict(pm2);
drainTimers();
ok('[2.8] predict: Turbo wacht, ook na lang wachten', session.S.hist.length === hBefore && BD.mode === 'predict');
fire(__els.predictSkip, 'click');
drainTimers();
ok('[2.8] predict: Speel maar laat Turbo zetten, zonder bonus', session.S.hist.length === hBefore + 1 && P.xp === xpB2);
/* double-resolve is harmless */
resolvePredict(0);
ok('predict: double resolve is a no-op', session.S.hist.length === hBefore + 1);
/* several more plies without predict/guard */
P.predict = false;
var crashed = false;
try {
  for (var i = 0; i < 6 && !session.over; i++) {
    if (session.S.turn !== 'w') { drainTimers(); continue; }
    var m = pickMove(session.S, 2);
    if (!m) break;
    BD.mode = 'move';
    onKidMove(m);
    drainTimers();
  }
} catch (e) { crashed = true; print('  game loop error: ' + e); }
ok('game: 6 more plies clean', !crashed && (session.over || session.S.hist.length >= 10));
/* undo and speurbril on a controlled fresh game: 1. e4 + reply, then undo */
drainTimers(); /* flush stale timers from the previous game first */
startGame(1);
/* speurbril on the start position: nothing is attacked, so no tip is spent */
var tipsBefore = session.tips;
useTip();
ok('tip: nothing attacked keeps the tip and explains', session.tips === tipsBefore &&
  __els.bubble.innerHTML.indexOf('speurbril') >= 0);
onCell(20); onCell(52);
drainTimers();
var h = session.S.hist.length;
ok('game: kid to move after reply', session.S.turn === 'w' && h === 2 && !session.over);
undoMove();
ok('game: undo removes 2 plies', session.S.hist.length === h - 2);
/* speurbril with real attacks: e4 and d5 pawns attack each other */
session.S = parseFEN('6k1/8/8/3p4/4P3/8/8/6K1 w - - 0 1');
BD.mode = 'move';
tipsBefore = session.tips;
useTip();
ok('tip: consumed with both pawns glowing', session.tips === tipsBefore - 1 && BD.spy.size === 2);
drainTimers();
/* denkwolk: vrij vooruitdenken op een droomkopie, echt bord blijft onaangeraakt */
var realS = session.S;
var realFen = toFEN(realS);
enterCloud();
ok('wolk: sandbox actief op kopie', !!session.cloud && session.S !== realS &&
  toFEN(session.S) === realFen && BD.mode === 'cloud');
onCell(sqFromAlg('e4'));
ok('wolk: wit stuk selecteerbaar', BD.sel === sqFromAlg('e4'));
onCell(sqFromAlg('d5')); /* exd5 */
drainTimers();
ok('wolk: witte zet gespeeld', session.S.hist.length === 1);
onCell(sqFromAlg('g8'));
ok('wolk: ook Turbo-stuk schuifbaar', BD.sel === sqFromAlg('g8'));
onCell(sqFromAlg('f7')); /* Kf7 */
drainTimers();
ok('wolk: zwarte zet gespeeld', session.S.hist.length === 2);
var cloudPlies = session.S.hist.length;
cloudTurbo();
drainTimers();
ok('wolk: turbo-hulp speelt een zet', session.S.hist.length === cloudPlies + 1);
cloudUndo();
ok('wolk: stapje terug', session.S.hist.length === cloudPlies);
ok('wolk: teller loopt', P.c.cloudUsed >= 1);
ok('wolk: dromer-trofee', !!P.badges.wolk);
exitCloud();
ok('wolk: terug naar echt, bord intact', session.S === realS && toFEN(session.S) === realFen &&
  BD.mode === 'move' && !session.cloud && realS.hist.length === 0);
/* Pauze in de wolk: eerst het echte bord terug, dan naar huis zonder vraag; het droombord blijft niet bewaard */
startGame(1);
drainTimers();
onCell(sqFromAlg('e2')); onCell(sqFromAlg('e4'));
drainTimers();
var echteZetten = session.S.hist.length;
enterCloud();
onCell(sqFromAlg('d2')); onCell(sqFromAlg('d4'));
drainTimers();
var droomZetten = session.S.hist.length;
fire(__els.backBtn, 'click');
ok('[1.2] wolk: Pauze vraagt niets, gaat naar huis en bewaart het echte bord, niet het droombord',
  echteZetten === 2 && droomZetten === 1 && session === null && __els.overlay.classList.contains('hidden') &&
  !!leesPotje() && leesPotje().r.moves.length === echteZetten);
fire(document.getElementById('verderKaart'), 'click');
ok('[1.2] wolk: verder spelen geeft het echte bord terug en het potje loopt door', !!session &&
  session.kind === 'game' && !session.cloud && !session.over && BD.mode === 'move' && session.S.hist.length === echteZetten);
/* patroon-duiding in de partij: kid speelt een vork, Turbo benoemt hem */
P.guard = false; P.predict = false;
session.S = parseFEN('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1');
BD.mode = 'move';
var vorkG = P.c.pat.vork || 0;
commitKid(legalMoves(session.S).find(function (m) {
  return alg(m.from) === 'b5' && alg(m.to) === 'c7';
}));
ok('duiding: vork benoemd in partij', P.c.pat.vork === vorkG + 1 &&
  __els.bubble.innerHTML.indexOf('VORK') >= 0);
drainTimers();

/* blunder guard */
closeLevelUps();
P.guard = true;
session.S = parseFEN('7k/8/8/8/7r/8/8/KQ6 w - - 0 1');
BD.mode = 'move';
var qb4 = legalMoves(session.S).find(m => m.from === 1 && m.to === 49);
onKidMove(qb4);
ok('guard: modal shown', __els.modalBox.innerHTML.indexOf('Wacht even') >= 0 &&
  !__els.overlay.classList.contains('hidden'));
fire(__els.gLook, 'click');
ok('guard: look-again restores turn', BD.mode === 'move' &&
  __els.overlay.classList.contains('hidden'));
/* mate in 1 */
P.guard = false;
session.S = parseFEN('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1');
var winsBefore = P.wins;
var ra8 = legalMoves(session.S).find(m => m.from === 0 && m.to === 112);
onKidMove(ra8);
drainTimers();
closeLevelUps();
ok('mate: game over, kid wins', session.over === true && P.wins === winsBefore + 1);
ok('[2.5] mate: de eindkaart over het bord zegt Gewonnen!', __els.eindkaart.innerHTML.indexOf('Gewonnen!') >= 0);
ok('badge: eerste potje en winnaar', !!P.badges.potje && !!P.badges.winst);

/* ---------- gamification: badges, weekdoel, vorm, themes, modal queue ---------- */
P.c.predictHits = 5;
checkBadges();
ok('badge: orakel via teller', !!P.badges.orakel);

/* weekdoel: kiezen via de chips, voortgang uit de weektellers, XP bij halen */
goHome();
showHomeTab('ik');
fire(__els.goalBtn, 'click');
ok('weekdoel: kiezer open met sjablonen en aantallen', __els.modalBox.innerHTML.indexOf('Wat wordt je doel') >= 0 &&
  __els.goalKinds.innerHTML.indexOf('Opdrachten') >= 0 && __els.goalNs.innerHTML.indexOf('data-n="3"') >= 0);
ok('tekst: de kiezer begint bij 3 potjes tegen de Turbo die bij je past', __els.goalKinds.innerHTML.indexOf('chip on" data-kind="potjes"') >= 0 &&
  __els.goalNs.innerHTML.indexOf('chip on big" data-n="3"') >= 0 &&
  __els.goalSub.innerHTML.indexOf('chip on" data-lvl="' + turboVoorstel(P, stadium(P)) + '"') >= 0);
ok('tekst: de soorten zeggen wat telt', __els.goalKinds.innerHTML.indexOf('Potjes uitspelen tegen Turbo') >= 0 &&
  __els.goalKinds.innerHTML.indexOf('Toprondes (12 sterren of meer)') >= 0);
fire(__els.goalKinds, 'click', { target: { dataset: { kind: 'opdr' } } });
ok('tekst: opdrachten zonder schooldag', __els.goalPreview.innerHTML.indexOf('Een paar rondjes per week en je bent er.') >= 0 &&
  __els.goalPreview.innerHTML.indexOf('schooldag') < 0);
fire(__els.goalKinds, 'click', { target: { dataset: { kind: 'potjes' } } });
ok('weekdoel: potjes-sjabloon toont de drie Turbo\'s', __els.goalSub.innerHTML.indexOf('Super Turbo') >= 0);
fire(__els.goalSub, 'click', { target: { dataset: { lvl: '1' } } });
fire(__els.goalNs, 'click', { target: { dataset: { n: '2' } } });
ok('weekdoel: voorbeeldzin klopt', __els.goalPreview.innerHTML.indexOf('2 potjes tegen 😴 Slaapkop Turbo of sterker') >= 0);
/* eerdere potjes in deze suite tellen al mee: de weektellers zijn echt.
   Daarom eerst het aantal dat het doel nodig heeft boven de huidige stand
   zetten, via de kiezer kan dat niet (vaste aantallen), dus direct. */
var potjesNu = wkGet(curWeek(), 'potjes1') + wkGet(curWeek(), 'potjes2') + wkGet(curWeek(), 'potjes3');
var xpG = P.xp;
fire(__els.goalOk, 'click');
ok('weekdoel: opgeslagen als voorkeur', P.weekGoal && P.weekGoal.kind === 'potjes' && P.weekGoal.n === 2 &&
  P.weekGoal.lvl === 1 && DOC.lww.weekGoal.v.n === 2);
ok('weekdoel: voortgang telt de potjes van deze week', goalProgress(P.weekGoal) === potjesNu);
setPref('weekGoal', { kind: 'potjes', n: potjesNu + 2, lvl: 1 });
renderHome();
ok('weekdoel: kaart toont doel en stand', __els.weekCard.innerHTML.indexOf('Mijn doel: ' + (potjesNu + 2) + ' potjes') >= 0 &&
  __els.weekCard.innerHTML.indexOf(potjesNu + ' / ' + (potjesNu + 2)) >= 0);
ok('weekstrip: op Spelen zichtbaar', __els.weekStrip.innerHTML.indexOf(potjesNu + ' van ' + (potjesNu + 2)) >= 0);
/* een potje op Super Turbo telt mee voor "Slaapkop Turbo of sterker" */
bumpWeek('potjes3', 1);
ok('weekdoel: sterkere Turbo telt mee', goalProgress(P.weekGoal) === potjesNu + 1 && P.xp === xpG);
bumpWeek('potjes1', 1);
ok('weekdoel: gehaald geeft eenmalig ' + GOAL_XP + ' XP', goalProgress(P.weekGoal) === potjesNu + 2 &&
  P.xp - xpG === GOAL_XP && goalDoneWeek(curWeek()) && DOC.max.goal[curWeek()] === GOAL_XP);
bumpWeek('potjes1', 1);
ok('weekdoel: niet nog eens XP', P.xp - xpG === GOAL_XP);
ok('weekdoel: bonus zit in de weergave na herladen', viewFromDoc(normDoc(JSON.parse(JSON.stringify(DOC)))).xp === P.xp);
/* twee apparaten die allebei het doel zien halen: na de merge één bonus */
ok('weekdoel: twee apparaten, één bonus', (function () {
  var a = normDoc(JSON.parse(JSON.stringify(DOC)));
  var b = normDoc(JSON.parse(JSON.stringify(DOC)));
  /* b heeft de bonus zelf óók toegekend (max-register) plus eigen potjes */
  b.cnt['wk.' + curWeek() + '.potjes1'] = { anderapparaat: 2 };
  var m = mergeDoc(a, b);
  var v = viewFromDoc(m);
  return m.max.goal[curWeek()] === GOAL_XP && v.xp === viewFromDoc(a).xp;
})());
ok('weekdoel: normDoc saneert de bonus-registers', (function () {
  var d = JSON.parse(JSON.stringify(DOC));
  d.max.goal['geen-week'] = 60; d.max.goal['2026-W01'] = 99999; d.max.goal['2026-W02'] = -5;
  var n = normDoc(d);
  return !n.max.goal['geen-week'] && n.max.goal['2026-W01'] === 1000 && !n.max.goal['2026-W02'];
})());
renderWeek();
ok('weekdoel: kaart zegt gehaald en dag gekleurd', __els.weekCard.innerHTML.indexOf('Gehaald!') >= 0 &&
  __els.weekCard.innerHTML.indexOf('day on today') >= 0);
/* het doel is een LWW-voorkeur: normDoc weigert onzin en houdt geldige doelen */
ok('weekdoel: normGoal saneert', normGoal({ kind: 'onzin', n: 3 }) === null && normGoal({ kind: 'opdr', n: 0 }) === null &&
  normGoal({ kind: 'top', n: 2, game: 'x' }).game === 'scan' && normGoal({ kind: 'wins', n: 1, lvl: 9 }).lvl === 2);
var docG = normDoc(JSON.parse(JSON.stringify(DOC)));
ok('weekdoel: overleeft normDoc en de wk-tellers ook', docG.lww.weekGoal.v.n === potjesNu + 2 &&
  cntSum(docG.cnt['wk.' + curWeek() + '.potjes1']) === wkGet(curWeek(), 'potjes1'));
ok('weekdoel: oude weken worden opgeruimd', (function () {
  var d = JSON.parse(JSON.stringify(DOC));
  d.cnt['wk.2020-W05.opdr'] = { a: 3 };
  d.cnt['wk.' + curWeek() + '.rare sleutel!'] = { a: 3 };
  var n = normDoc(d);
  return !n.cnt['wk.2020-W05.opdr'] && !n.cnt['wk.' + curWeek() + '.rare sleutel!'];
})());
/* nieuwe week: vriendelijk terugkijken, doel blijft standaard staan */
closeLevelUps();
closeModal();
P.weekSeen = '2020-W01';
checkNewWeek();
ok('[3.9] nieuwe week: zonder iets vorige week geen nul, wel het doel', __els.modalBox.innerHTML.indexOf('Nieuwe week, nieuwe kansen') >= 0 &&
  __els.modalBox.innerHTML.indexOf('0 van ') < 0 && __els.modalBox.innerHTML.indexOf(goalText(P.weekGoal)) >= 0 && P.weekSeen === curWeek());
fire(__els.wkKeep, 'click');
ok('nieuwe week: doel blijft', P.weekGoal && P.weekGoal.n === potjesNu + 2);
checkNewWeek();
ok('nieuwe week: maar één keer per week', __els.overlay.classList.contains('hidden'));
P.weekSeen = '2020-W01';
bump('wk.' + weekBefore(1) + '.' + GOAL_KINDS[P.weekGoal.kind].key(P.weekGoal), 1);
checkNewWeek();
ok('[3.9] nieuwe week: een deel gehaald noemt wat er wel was', __els.modalBox.innerHTML.indexOf('1 van ' + P.weekGoal.n) >= 0 &&
  __els.modalBox.innerHTML.indexOf('Mooi geoefend') >= 0);
fire(__els.wkKeep, 'click');
/* vorige weken: overzicht zonder verwijt */
fire(__els.weeksBtn, 'click');
ok('weken: overzicht toont deze week met potjes', __els.modalBox.innerHTML.indexOf('Deze week') >= 0 &&
  __els.modalBox.innerHTML.indexOf((potjesNu + 3) + ' potjes') >= 0 && __els.modalBox.innerHTML.indexOf('gehaald') >= 0);
closeModal();
/* doel weghalen */
fire(__els.goalBtn, 'click');
fire(__els.goalNone, 'click');
ok('weekdoel: weggehaald', P.weekGoal === null && __els.weekCard.innerHTML.indexOf('Nog geen doel') >= 0);

/* vorm-score: trefkans, moeilijkheid, tempo en volume over 14 dagen, met
   een vergelijking met de 14 dagen ervoor */
DOC.log = {}; P.log = DOC.log;
ok('vorm: zonder log geen vorm', vormInfo('opening') === null);
var nu = Date.now();
DOC.log.koning = {};
for (var vi = 0; vi < 10; vi++) DOC.log.koning['a' + vi] = [nu - vi * 3600000, 0.8, 20000, 3];
for (vi = 0; vi < 10; vi++) DOC.log.koning['b' + vi] = [nu - 20 * 86400000 - vi * 3600000, 0.4, 90000, 1];
P.log = DOC.log;
var vk = vormInfo('koning');
ok('vorm: sterk recent venster scoort hoog', vk && vk.n === 10 && vk.score >= 75 && vk.score <= 100);
ok('vorm: stijging t.o.v. vorige 14 dagen', vk.delta > 20);
renderVorm();
ok('vorm: op Ik een pijl omhoog', __els.vormList.innerHTML.indexOf('↑') >= 0);
DOC.log.koning = {};
for (vi = 0; vi < 10; vi++) DOC.log.koning['c' + vi] = [nu - vi * 3600000, 0.8, 200000, 0];
var vk0 = vormInfo('koning');
ok('vorm: alles fout en traag scoort laag', vk0.score < 25);
for (vi = 0; vi < 10; vi++) DOC.log.koning['d' + vi] = [nu - 20 * 86400000 - vi * 3600000, 0.8, 20000, 3];
renderVorm();
ok('[3.7] vorm: op Ik nooit een pijl omlaag', vormInfo('koning').delta < 0 &&
  __els.vormList.innerHTML.indexOf('↓') < 0 && __els.vormList.innerHTML.indexOf('vorm-d') < 0);
ok('vorm: normDoc gooit oude en kapotte regels weg', (function () {
  var d = JSON.parse(JSON.stringify(DOC));
  d.log.koning.oud = [nu - 40 * 86400000, 0.5, 1000, 3];
  d.log.koning.kapot = 'x';
  d.log.koning['rare id!'] = [nu, 0.5, 1000, 3];
  d.log.nep = { a: [nu, 0.5, 1000, 3] };
  var n = normDoc(d);
  return !n.log.koning.oud && !n.log.koning.kapot && !n.log.koning['rare id!'] && !n.log.nep && !!n.log.koning.c0;
})());
ok('vorm: merge is vereniging', (function () {
  var a = JSON.parse(JSON.stringify(DOC)), b = JSON.parse(JSON.stringify(DOC));
  b.log.koning = { z1: [nu, 0.5, 1000, 3] };
  var m = mergeDoc(normDoc(a), normDoc(b));
  return !!m.log.koning.c0 && !!m.log.koning.z1;
})());
ok('vorm: merge houdt zich aan de grenzen (MAX_LOG)', (function () {
  var a = normDoc(JSON.parse(JSON.stringify(DOC))), b = normDoc(JSON.parse(JSON.stringify(DOC)));
  a.log.koning = {}; b.log.koning = {};
  for (var q = 0; q < MAX_LOG - 5; q++) a.log.koning['a' + q] = [nu - q, 0.5, 1000, 3];
  for (q = 0; q < MAX_LOG - 5; q++) b.log.koning['b' + q] = [nu - q, 0.5, 1000, 3];
  return Object.keys(mergeDoc(a, b).log.koning).length === MAX_LOG;
})());
DOC.log = {}; P.log = DOC.log;
/* een afgeronde opdracht komt in de log terecht */
startDrill('scan');
drainTimers();
session.task.targets.forEach(function (sq) { BD.marks.add(sq); });
scanCheck();
ok('vorm: opdracht gelogd na awardRound', Object.keys(DOC.log.scan || {}).length === 1 &&
  Object.values(DOC.log.scan)[0][3] === 3 && !!vormInfo('scan'));
ok('[3.7] vorm: niet in de sterrenbalk', __els.drillStars.innerHTML.indexOf('Vorm') < 0);
goHome();
renderVorm();
ok('vorm: kaart op Ik toont Speurogen met score', __els.vormList.innerHTML.indexOf('Speurogen') >= 0 &&
  __els.vormList.innerHTML.indexOf('vorm-s') >= 0 && __els.vormList.innerHTML.indexOf('nog niet gespeeld de laatste twee weken') >= 0 &&
  __els.vormList.innerHTML.indexOf('nog geen vorm') < 0);
ok('tekst: onder de vormkaart wat het getal is', __els.vormUitleg.textContent === 'Hoe vaak, hoe goed en hoe moeilijk, de laatste 14 dagen. 100 is het hoogst.');
/* gates: meesterproeven remmen pure XP-farm */
var gSave = { xp: P.xp, ps: P.c.perfectScans, w2: P.c.winsL2, w3: P.c.winsL3 };
P.xp = 10000; P.c.perfectScans = 0; P.c.winsL2 = 0; P.c.winsL3 = 0;
ok('gate: zonder proeven blijf je Paard', levelIdx(P.xp) === 1);
ok('[3.5] gate: de stand van elke meesterproef heet "a van b", op Ik en op de kaart', LEVELS.filter(function (L) { return L.gate; })
  .every(function (L) { return /^0 van \d$/.test(L.gate.prog(P)); }));
P.c.perfectScans = 5;
ok('gate: Loper na 5 perfecte rondes', levelIdx(P.xp) === 2);
P.c.winsL2 = 1;
ok('gate: Toren na winst op Turbo', levelIdx(P.xp) === 3);
P.c.winsL2 = 3;
ok('gate: Dame na 3 keer Turbo', levelIdx(P.xp) === 4);
P.c.winsL3 = 5;
ok('gate: Grootmeester na 5 keer Super Turbo', levelIdx(P.xp) === 6);
P.xp = 700;
ok('gate: xp-drempel telt ook nog', levelIdx(P.xp) === 2);
P.xp = gSave.xp; P.c.perfectScans = gSave.ps; P.c.winsL2 = gSave.w2; P.c.winsL3 = gSave.w3;

/* afnemende winst-xp per dag per sterkte */
ensureDay();
P.day.winsByLvl = { 1: 0, 2: 0, 3: 0 };
ok('winxp: eerste winst betaalt vol', gameWinXP(1) === 40 && gameWinXP(11) === 100 && gameWinXP(21) === 180);
P.day.winsByLvl[1] = 2;
ok('winxp: derde babywinst is een fooi', gameWinXP(1) === 15 && gameWinXP(11) === 100);

/* ISO-weken: maandag begint de week, jaarwissel klopt */
ok('isoweek: bekende data', isoWeek(new Date(2026, 8, 6)) === '2026-W36' && isoWeek(new Date(2026, 0, 1)) === '2026-W01' &&
  isoWeek(new Date(2027, 0, 3)) === '2026-W53' && isoWeek(new Date(2024, 11, 30)) === '2025-W01');

/* coach ziet de basisprincipes */
var cT = coachTips(parseFEN('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQK2R w KQkq - 0 1'));
ok('coach: ziet rokade-kans', cT.some(function (t) { return t.indexOf('rokeren') >= 0; }));
ok('coach: ziet centrum-tip', cT.some(function (t) { return t.indexOf('centrum') >= 0; }));
var hT = coachTips(parseFEN('6k1/8/8/8/8/2b5/8/R5K1 w - - 0 1'));
ok('coach: ziet onverdedigd stuk', hT.some(function (t) { return t.indexOf('aangevallen') >= 0; }));

/* themes lock on level */
var xpSave = P.xp;
P.xp = 0; P.theme = 'munt';
pickTheme('oceaan');
ok('theme: op slot onder level Paard', P.theme === 'munt');
P.xp = 200;
pickTheme('oceaan');
ok('theme: ontgrendeld vanaf Paard', P.theme === 'oceaan');
P.xp = xpSave;
/* modal queue keeps order; de cancelable-vlag reist mee de wachtrij door */
modalQueue = []; modalOpen = false;
__els.overlay.classList.add('hidden');
showModal('<p>EEN</p>');
showModal('<p>TWEE</p>', null, true);
ok('modal queue: eerste zichtbaar, tweede wacht', __els.modalBox.innerHTML.indexOf('EEN') >= 0 &&
  __els.modalBox.innerHTML.indexOf('m-close') < 0 && modalQueue.length === 1);
closeModal();
ok('modal queue: tweede komt daarna', __els.modalBox.innerHTML.indexOf('TWEE') >= 0);
ok('modal queue: cancelable komt mee uit de wachtrij', modalCancelable === true &&
  __els.modalBox.innerHTML.indexOf('m-close') >= 0);
fire(__els.overlay, 'click', { target: __els.overlay });
ok('modal queue: leeg en dicht', modalOpen === false && __els.overlay.classList.contains('hidden'));

/* kies-je-turbo is te annuleren: via ✕, via een tik op de achtergrond,
   maar niet via een tik in de kaart zelf */
var sessVoor = session;
startGameFlow();
ok('kies-turbo: open met sluitknop', !__els.overlay.classList.contains('hidden') &&
  __els.modalBox.innerHTML.indexOf('Hoe sterk speelt Turbo?') >= 0 &&
  __els.modalBox.innerHTML.indexOf('m-close') >= 0);
fire(__els.mClose, 'click');
ok('kies-turbo: ✕ sluit zonder potje', modalOpen === false &&
  __els.overlay.classList.contains('hidden') && session === sessVoor);
startGameFlow();
fire(__els.overlay, 'click', { target: __els.modalBox });
ok('kies-turbo: tik in de kaart sluit niet', modalOpen === true &&
  !__els.overlay.classList.contains('hidden'));
fire(__els.overlay, 'click', { target: __els.overlay });
ok('kies-turbo: achtergrond-tik sluit wel', modalOpen === false &&
  __els.overlay.classList.contains('hidden') && session === sessVoor);
startGameFlow();
fire(document, 'keydown', { key: 'a' });
ok('kies-turbo: een andere toets sluit niet', modalOpen === true &&
  !__els.overlay.classList.contains('hidden'));
fire(document, 'keydown', { key: 'Escape' });
ok('kies-turbo: Escape sluit wel', modalOpen === false &&
  __els.overlay.classList.contains('hidden') && session === sessVoor);
/* zonder cancelable-vlag: geen ✕, en achtergrond en Escape doen niks */
showModal('<p>VAST</p>');
fire(__els.overlay, 'click', { target: __els.overlay });
ok('modal zonder cancel: blijft staan', modalOpen === true &&
  __els.modalBox.innerHTML.indexOf('m-close') < 0);
fire(document, 'keydown', { key: 'Escape' });
ok('modal zonder cancel: Escape doet niks', modalOpen === true &&
  __els.modalBox.innerHTML.indexOf('VAST') >= 0);
closeModal();
ok('modal zonder cancel: eigen knop sluit', modalOpen === false &&
  __els.overlay.classList.contains('hidden'));

/* ---------- profiel-CRDT: doc, migratie, merge en sync ---------- */
/* een doc uit de vorige release (met dagmissies, zonder wk/log/friends)
   verliest bij het laden geen enkel punt, ster, trofee of teller */
(function () {
  var oud = { v: 2, epoch: 0,
    cnt: { xp: { d1: 500, d2: 20 }, stars: { d1: 40 }, wins: { d1: 3 }, 'c.winsL2': { d1: 1 },
      'c.safeCorrect': { d1: 7 }, 'c.pat.vork': { d1: 4 } },
    set: { badges: { winst: true, detective: true } },
    lww: { name: { v: 'Oscar', t: 1 }, theme: { v: 'oceaan', t: 1 } },
    max: { best: 6 },
    loc: { streak: 2, lastLevel: 1, day: { date: '2026-09-01', wins: 1, stars: 5, done: { win1: true },
      allDone: false, winsByLvl: { 1: 1, 2: 0, 3: 0 } } } };
  var v = viewFromDoc(normDoc(JSON.parse(JSON.stringify(oud))));
  ok('compat: punten en tellers uit de vorige release blijven staan', v.xp === 520 && v.stars === 40 &&
    v.wins === 3 && v.c.winsL2 === 1 && v.c.safeCorrect === 7 && v.c.pat.vork === 4 &&
    v.badges.winst === true && v.badges.detective === true && v.name === 'Oscar' && v.theme === 'oceaan' &&
    v.best === 6 && v.streak === 2 && v.weekGoal === null && v.day.winsByLvl[1] === 1);
  ok('[3.10] compat: een doc van de vorige release krijgt de nieuwe velden leeg', v.start === '' &&
    v.lastKind === null && v.lastSeen === null && v.c.drie === 0);
  /* per apparaat: welke trofeeën dit apparaat al liet zien. De vorige release
     kent dat veld niet; daar telt elke trofee die er al is als getoond. */
  var d = normDoc(JSON.parse(JSON.stringify(oud)));
  ok('compat: de trofeeën van de vorige release tellen als getoond', JSON.stringify((d.loc.shownBadges || []).slice().sort()) === '["detective","winst"]');
  var metLijst = JSON.parse(JSON.stringify(oud));
  metLijst.loc.shownBadges = ['winst', 'raket', 7];
  ok('compat: een doc van nu houdt zijn lijst, alleen met trofeeën die er zijn', JSON.stringify(normDoc(metLijst).loc.shownBadges) === '["winst"]');
  ok('compat: de lijst gaat mee door bewaren en laden', JSON.stringify(normDoc(JSON.parse(JSON.stringify(normDoc(metLijst)))).loc.shownBadges) === '["winst"]');
  ok('compat: een oud plat profiel: elke trofee telt als getoond', JSON.stringify(migrateLegacy({ badges: { winst: true } }, 'd1').loc.shownBadges || null) === '["winst"]');
  /* een gekoppeld apparaat schrijft een 0 onder zijn eigen naam in de XP-teller: de check houdt hem, elke som
     blijft gelijk, en een doc van de vorige release blijft precies zoals hij was */
  var metNul = JSON.parse(JSON.stringify(oud));
  metNul.cnt.xp.d3 = 0;
  var dn = normDoc(JSON.parse(JSON.stringify(metNul))), vn = viewFromDoc(dn);
  ok('compat: een doc met een 0 laadt, de 0 blijft staan, en elke som is gelijk', dn.cnt.xp.d3 === 0 && vn.xp === 520 && vn.stars === 40 &&
    vn.wins === 3 && vn.c.pat.vork === 4);
  ok('compat: een doc van de vorige release blijft na de check precies zoals hij was',
    JSON.stringify(normDoc(JSON.parse(JSON.stringify(oud))).cnt) === JSON.stringify(oud.cnt));
  var samen = mergeDoc(normDoc(JSON.parse(JSON.stringify(oud))), dn);
  ok('compat: samenvoegen met een doc met een 0: de 0 blijft, de sommen zijn gelijk', samen.cnt.xp.d3 === 0 && viewFromDoc(samen).xp === 520);
  ok('een nieuw profiel: niets getoond, en het kent zijn level', (emptyDoc().loc.shownBadges || [1]).length === 0 && emptyDoc().loc.lastLevel === 0);
})();
/* verhuisd, de ids van de dozen die een nieuwe app na een verhuizing nam: een verzameling die alleen groeit, en die de vorige release niet kent */
(function () {
  var oud = { v: 2, epoch: 0, cnt: { xp: { d1: 50 } }, set: { badges: { schaakmat: true } }, lww: { name: { v: 'Oscar', t: 1 } },
    max: { best: 0 }, loc: { streak: 0, lastLevel: 1 } };
  var ipad = JSON.parse(JSON.stringify(oud)), telefoon = JSON.parse(JSON.stringify(oud));
  ipad.set.verhuisd = { Zm9vYmFyZGVlbG51bDAwMQ: true };
  telefoon.set.verhuisd = { QmFyYmF6ZGVlbG51bDAwMg: true };
  var lees = function (d) { return normDoc(JSON.parse(JSON.stringify(d))); };
  var ids = function (d) { return JSON.stringify(Object.keys(d.set.verhuisd || {}).sort()); };
  var d = lees(oud);
  ok('[8.12] compat: een doc van de vorige release leest, zonder verhuisd, met zijn XP, naam en trofee',
    ids(d) === '[]' && viewFromDoc(d).xp === 50 && viewFromDoc(d).name === 'Oscar' && d.set.badges.schaakmat === true);
  ok('[8.12] compat: verhuisd blijft na samenvoegen met een doc zonder het veld, in beide richtingen',
    ids(mergeDoc(lees(ipad), lees(oud))) === '["Zm9vYmFyZGVlbG51bDAwMQ"]' && ids(mergeDoc(lees(oud), lees(ipad))) === '["Zm9vYmFyZGVlbG51bDAwMQ"]');
  var a = mergeDoc(lees(ipad), lees(telefoon)), b = mergeDoc(lees(telefoon), lees(ipad));
  ok('[8.12] verhuisd: twee dozen van dezelfde dag worden de vereniging, in beide richtingen',
    ids(a) === '["QmFyYmF6ZGVlbG51bDAwMg","Zm9vYmFyZGVlbG51bDAwMQ"]' && ids(b) === ids(a) && viewFromDoc(a).xp === 50);
  ok('[8.12] verhuisd gaat mee door bewaren en laden', ids(lees(a)) === ids(a));
  var rommel = JSON.parse(JSON.stringify(oud));
  rommel.set.verhuisd = { Zm9vYmFyZGVlbG51bDAwMQ: true, kort: true, QmFyYmF6ZGVlbG51bDAwMg: false, 'Zm9vYmFyZGVlbG51bDAw/w': true };
  ok('[8.12] verhuisd houdt alleen ids van een doos die er staan', ids(lees(rommel)) === '["Zm9vYmFyZGVlbG51bDAwMQ"]');
  /* verhuisdNaar, per doos het adres waar ze aankwam: de vorige release kent het niet en laat het weg */
  var HELD = 'https://schaakheld.app/', DRAAK = 'https://schaakdraak.app/';
  var naar = function (d) { return JSON.stringify(d.set.verhuisdNaar || null); };
  var metNaar = JSON.parse(JSON.stringify(ipad)), ander = JSON.parse(JSON.stringify(telefoon));
  metNaar.set.verhuisdNaar = { Zm9vYmFyZGVlbG51bDAwMQ: HELD };
  ander.set.verhuisdNaar = { QmFyYmF6ZGVlbG51bDAwMg: DRAAK };
  ok('[8.12] compat: een doc zonder verhuisdNaar krijgt het niet', naar(lees(oud)) === 'null' && naar(lees(ipad)) === 'null' && naar(mergeDoc(lees(oud), lees(ipad))) === 'null');
  ok('[8.12] verhuisdNaar blijft bij bewaren en laden, en na samenvoegen met een doc van de vorige release, in beide richtingen',
    naar(lees(metNaar)) === JSON.stringify(metNaar.set.verhuisdNaar) && naar(mergeDoc(lees(metNaar), lees(ipad))) === naar(lees(metNaar)) &&
    naar(mergeDoc(lees(oud), lees(metNaar))) === naar(lees(metNaar)));
  var beide = mergeDoc(lees(metNaar), lees(ander)).set.verhuisdNaar, terug = mergeDoc(lees(ander), lees(metNaar)).set.verhuisdNaar;
  ok('[8.12] verhuisdNaar: twee dozen worden de vereniging, in beide richtingen', [beide, terug].every(function (x) {
    return Object.keys(x).length === 2 && x.Zm9vYmFyZGVlbG51bDAwMQ === HELD && x.QmFyYmF6ZGVlbG51bDAwMg === DRAAK; }));
  var ios = JSON.parse(JSON.stringify(ipad)), elders = JSON.parse(JSON.stringify(metNaar));
  ios.set.verhuisdNaar = { Zm9vYmFyZGVlbG51bDAwMQ: 'schaakheld://app/' };
  elders.set.verhuisdNaar = { Zm9vYmFyZGVlbG51bDAwMQ: DRAAK };
  ok('[8.12] verhuisdNaar kent ook de iOS-app', naar(lees(ios)) === JSON.stringify(ios.set.verhuisdNaar));
  ok('[8.12] verhuisdNaar: twee adressen voor één doos geven in elke volgorde hetzelfde', [[metNaar, elders], [metNaar, ios], [elders, ios]].every(function (t) {
    return naar(mergeDoc(lees(t[0]), lees(t[1]))) === naar(mergeDoc(lees(t[1]), lees(t[0]))); }));
  [['een vreemd adres', 'https://kwaad.test/'], ['een script', 'javascript:alert(1)'], ['geen tekst', { a: 1 }], ['een adres zonder slash', 'https://schaakdraak.app']].forEach(function (g) {
    var x = JSON.parse(JSON.stringify(ipad));
    x.set.verhuisdNaar = { Zm9vYmFyZGVlbG51bDAwMQ: g[1], QmFyYmF6ZGVlbG51bDAwMg: DRAAK };
    ok('[8.12] verhuisdNaar houdt geen adres dat de app niet kent, en geen doos die niet in verhuisd staat: ' + g[0], naar(lees(x)) === 'null' && ids(lees(x)) === '["Zm9vYmFyZGVlbG51bDAwMQ"]');
  });
  ['tekst', null, 7].forEach(function (g) {
    var x = JSON.parse(JSON.stringify(ipad));
    x.set.verhuisdNaar = g;
    ok('[8.12] een verhuisdNaar dat geen verzameling is, telt als leeg: ' + g, naar(lees(x)) === 'null' && viewFromDoc(lees(x)).xp === 50);
  });
  rommel.set.verhuisd = 'Zm9vYmFyZGVlbG51bDAwMQ';
  ok('[8.12] een verhuisd dat geen verzameling is, telt als leeg', ids(lees(rommel)) === '[]' && viewFromDoc(lees(rommel)).xp === 50);
})();
/* de velden van het startadvies: start (LWW), lastKind en lastSeen (per apparaat) en de teller c.drie */
(function () {
  var nieuw = { v: 2, epoch: 0, cnt: { 'c.drie': { d1: 4, d2: 3 } }, set: { badges: {} },
    lww: { start: { v: 'sterk', t: 5 } }, max: { best: 0 },
    loc: { streak: 0, lastLevel: 2, lastKind: 'koning', lastSeen: '2026-11-01' } };
  var v = viewFromDoc(normDoc(JSON.parse(JSON.stringify(nieuw))));
  ok('[3.10] start, lastKind, lastSeen en c.drie laden terug', v.start === 'sterk' && v.lastKind === 'koning' &&
    v.lastSeen === '2026-11-01' && v.c.drie === 7);
  var raar = JSON.parse(JSON.stringify(nieuw));
  raar.lww.start = { v: 'heel goed', t: 6 };
  raar.loc.lastKind = 'onzin';
  raar.loc.lastSeen = 'gisteren';
  var w = viewFromDoc(normDoc(raar));
  ok('[3.10] onzin in start, lastKind of lastSeen valt terug op leeg', w.start === '' && w.lastKind === null &&
    w.lastSeen === null && w.c.drie === 7);
  var ander = JSON.parse(JSON.stringify(nieuw));
  ander.cnt['c.drie'] = { d3: 2 };
  ander.lww.start = { v: 'speelt', t: 9 };
  var m = viewFromDoc(mergeDoc(normDoc(JSON.parse(JSON.stringify(nieuw))), normDoc(ander)));
  ok('[3.10] samenvoegen: c.drie telt per apparaat op en de nieuwste start wint', m.c.drie === 9 && m.start === 'speelt');
})();
/* doc en weergave lopen gelijk (predictHits niet: die is hierboven met opzet
   rechtstreeks in P gezet en dus alleen weergave) */
var goalBonus = Object.values(DOC.max.goal).reduce(function (a, b) { return a + b; }, 0);
ok('crdt: som van bijdragen = weergave (xp plus de weekdoel-bonus)', ['xp', 'stars', 'wins', 'c.gamesPlayed',
  'c.perfectScans', 'c.winsL2', 'c.winsL3'].every(function (k) {
  return cntSum(DOC.cnt[k] || {}) + (k === 'xp' ? goalBonus : 0) === +getPath(P, k);
}));
ok('crdt: alle bijdragen op dit apparaat', Object.keys(DOC.cnt.xp).length === 1 &&
  DOC.cnt.xp[DEV] + goalBonus === P.xp);
ok('crdt: trofeeen in het doc', Object.keys(P.badges).every(function (b) {
  return DOC.set.badges[b] === true;
}));

/* round-trip door localStorage: herladen verliest niets */
saveP();
var stored = JSON.parse(localStorage.getItem('schaakheld1'));
ok('crdt: opgeslagen doc is v2', stored.v === 2 && !!stored.cnt && !!stored.set);
var rt = { xp: P.xp, stars: P.stars, wins: P.wins, badges: Object.keys(P.badges).length,
  theme: P.theme, best: P.best, streak: P.streak };
loadProfile();
ok('crdt: herladen verliest niets', P.xp === rt.xp && P.stars === rt.stars &&
  P.wins === rt.wins && Object.keys(P.badges).length === rt.badges &&
  P.theme === rt.theme && P.best === rt.best && P.streak === rt.streak);

/* migratie via loadProfile: een oud plat profiel in localStorage wordt bij de
   eerste start na de update een v2-doc, zonder verlies */
var docSave = JSON.stringify(DOC);
localStorage.setItem('schaakheld1', JSON.stringify({ name: 'Oscar', xp: 120, stars: 7,
  badges: { winst: true }, c: { gamesPlayed: 3, pat: { vork: 2 } } }));
loadProfile();
ok('migratie: oud profiel geladen', P.xp === 120 && P.stars === 7 && P.name === 'Oscar' &&
  P.c.gamesPlayed === 3 && P.c.pat.vork === 2 && P.badges.winst === true);
ok('migratie: bijdragen op dit apparaat, doc is v2', DOC.v === 2 && DOC.cnt.xp[DEV] === 120);
/* loadProfile legt de migratie zelf vast; anders zou elke start opnieuw
   migreren met een steeds nieuwere timestamp op de voorkeuren */
ok('migratie: meteen als v2 opgeslagen', JSON.parse(localStorage.getItem('schaakheld1')).v === 2);
localStorage.setItem('schaakheld1', docSave);
loadProfile(); /* terug naar het testprofiel van hierboven */

/* migratie: oud plat profiel wordt de bijdrage van het opgegeven apparaat */
var legacy = { name: 'Oscar', xp: 120, stars: 7, wins: 2, best: 4, streak: 2,
  theme: 'oceaan', badges: { winst: true },
  c: { gamesPlayed: 3, winsL2: 1, pat: { vork: 2 } } };
var mig = migrateLegacy(legacy, 'ipadA');
var mv = viewFromDoc(mig);
ok('migratie: tellers, trofeeen en voorkeuren mee', mv.xp === 120 && mv.stars === 7 &&
  mv.wins === 2 && mv.c.gamesPlayed === 3 && mv.c.winsL2 === 1 && mv.c.pat.vork === 2 &&
  mv.badges.winst === true && mv.name === 'Oscar' && mv.theme === 'oceaan' &&
  mv.best === 4 && mv.streak === 2);
ok('migratie: bijdrage op het opgegeven apparaat', mig.cnt.xp.ipadA === 120);

/* merge: het memo-voorbeeld, +50 op A en +30 op B moet +80 zijn */
var dA = migrateLegacy({ xp: 50, best: 3, name: 'Oscar', badges: { vlam: true } }, 'ipadA');
var dB = migrateLegacy({ xp: 30, best: 5, name: 'Oskar', badges: { raket: true } }, 'ipadB');
dB.lww.name.t = dA.lww.name.t + 1000; /* B is later aangepast */
var dM = viewFromDoc(mergeDoc(dA, dB));
ok('merge: tellers tellen op', dM.xp === 80);
ok('merge: trofeeen verenigd', dM.badges.vlam === true && dM.badges.raket === true);
ok('merge: nieuwste naam wint', dM.name === 'Oskar');
ok('merge: beste reeks is max', dM.best === 5);
var dBA = viewFromDoc(mergeDoc(dB, dA));
ok('merge: commutatief', dBA.xp === dM.xp && dBA.name === dM.name && dBA.best === dM.best &&
  JSON.stringify(Object.keys(dBA.badges).sort()) === JSON.stringify(Object.keys(dM.badges).sort()));
ok('merge: idempotent', viewFromDoc(mergeDoc(dA, dA)).xp === 50);
/* heen en weer blijven dragen convergeert en verliest nooit iets */
var dA2 = mergeDoc(dA, dB), dB2 = mergeDoc(dB, dA2), dA3 = mergeDoc(dA2, dB2);
ok('merge: heen en weer stabiel', viewFromDoc(dA3).xp === 80 &&
  JSON.stringify(dA3.cnt) === JSON.stringify(mergeDoc(dA3, dB2).cnt));
/* per apparaat wint de hoogste stand, dubbel gezien wordt niet dubbel geteld */
var dup = mergeDoc(dA2, dB);
ok('merge: per apparaat max, geen dubbeltelling', viewFromDoc(dup).xp === 80);

/* sync op het live profiel: alleen andermans bijdragen komen erbij */
var xpNow = P.xp;
var remote = emptyDoc();
remote.cnt.xp = { andereipad: 100 };
remote.set.badges.raket = true;
ok('sync: remote doc toegepast', applyRemoteDoc(remote) === true);
ok('sync: xp van het andere apparaat erbij', P.xp === xpNow + 100);
ok('sync: trofee van het andere apparaat erbij', P.badges.raket === true);
ok('sync: een trofee van het andere apparaat telt hier als getoond', (P.shownBadges || []).indexOf('raket') >= 0);
ok('sync: lastLevel herberekend, geen feestmodal', P.lastLevel === levelIdx(P.xp) &&
  __els.overlay.classList.contains('hidden'));
applyRemoteDoc(remote);
ok('sync: dubbel toepassen verandert niets', P.xp === xpNow + 100);
ok('sync: kapot doc geweigerd', applyRemoteDoc({ hoi: 1 }) === false &&
  applyRemoteDoc(null) === false && P.xp === xpNow + 100);

/* ---------- sanering en epoch (reviewbevindingen) ---------- */
saveP();
var schoonSave = localStorage.getItem('schaakheld1');
var gif = { v: 2, cnt: { xp: '100', stars: { evil: 1e12 }, 'c.pat.vork': [7], hack: 5 },
  lww: { name: { v: 'GRIEFED', t: 1e18 }, sound: { v: 'nee', t: 5 } },
  set: { badges: { nep: 1, echt: true } }, max: { best: 1e12 }, epoch: 'x' };
var schoon = normDoc(gif);
ok('sanering: string-tellermap geeft geen fantoomapparaten', !schoon.cnt.xp);
ok('sanering: array- en niet-object-paden genegeerd', !schoon.cnt['c.pat.vork'] && !schoon.cnt.hack);
ok('sanering: absurde bijdrage geklemd', schoon.cnt.stars.evil === 1e7);
ok('sanering: toekomst-timestamp geklemd', schoon.lww.name.t <= Date.now() + 86400000);
ok('sanering: voorkeur met verkeerd type genegeerd', !schoon.lww.sound);
ok('sanering: alleen echte trofeeen', !schoon.set.badges.nep && schoon.set.badges.echt === true);
ok('sanering: best geklemd, kapotte epoch hersteld', schoon.max.best === 1e6 && schoon.epoch === 0);
/* een kapot eigen doc geneest bij het laden en bump blijft werken */
localStorage.setItem('schaakheld1', JSON.stringify({ v: 2, cnt: { xp: 7 } }));
loadProfile();
var bumpOk = true;
try { bump('xp', 3); } catch (e) { bumpOk = false; }
ok('sanering: kapot doc geneest, bump werkt weer', bumpOk && P.xp === 3);
localStorage.setItem('schaakheld1', schoonSave);
loadProfile();

/* epoch: "Alles wissen" moet een merge met oude staat overleven */
var oudDoc = migrateLegacy({ xp: 300, best: 9, badges: { vlam: true } }, 'ipadB');
var wisDoc = emptyDoc();
wisDoc.epoch = 1;
var naWis1 = viewFromDoc(mergeDoc(wisDoc, oudDoc));
ok('epoch: wis wint van oude tellers en trofeeen', naWis1.xp === 0 && !naWis1.badges.vlam &&
  naWis1.best === 0);
ok('epoch: ook andersom (commutatief)', viewFromDoc(mergeDoc(oudDoc, wisDoc)).xp === 0);
var naWis2 = mergeDoc(wisDoc, oudDoc);
naWis2.cnt.xp = { ipadA: 25 };
ok('epoch: nieuwe voortgang na wis blijft staan', viewFromDoc(mergeDoc(naWis2, oudDoc)).xp === 25);

/* migratie-gezag: een latere migratie met defaults verliest van een
   eerdere echte keuze */
var mOscar = migrateLegacy({ name: 'Oscar', theme: 'oceaan', xp: 10 }, 'a');
var mLeeg = migrateLegacy({ xp: 5 }, 'b');
ok('migratie: defaults krijgen geen gezag (t=0)', mLeeg.lww.name.t === 0 &&
  mLeeg.lww.theme.t === 0 && mOscar.lww.name.t > 0);
var mSamen = viewFromDoc(mergeDoc(mLeeg, mOscar));
ok('migratie: echte keuze wint van latere default', mSamen.name === 'Oscar' &&
  mSamen.theme === 'oceaan' && mSamen.xp === 15);

/* ---------- startscherm-tabs (Spelen / Ik) ---------- */
goHome();
ok('tabs: start op Spelen', !__els['view-spelen'].classList.contains('hidden') &&
  __els['view-ik'].classList.contains('hidden') && __els.tabSpelen.classList.contains('on'));
showHomeTab('ik');
ok('tabs: Ik toont voortgang, Spelen verborgen', __els['view-spelen'].classList.contains('hidden') &&
  !__els['view-ik'].classList.contains('hidden') && __els.tabIk.classList.contains('on'));
showHomeTab('vrienden');
ok('tabs: Vrienden toont de lijst en de drie routes', !__els['view-vrienden'].classList.contains('hidden') &&
  __els['view-ik'].classList.contains('hidden') && __els.tabVrienden.classList.contains('on') &&
  __els.friendList.innerHTML.indexOf('Nog geen vrienden') >= 0);
showHomeTab('spelen');
ok('tabs: terug op Spelen', !__els['view-spelen'].classList.contains('hidden') &&
  __els.tabSpelen.classList.contains('on'));

/* ---------- reset flow (wipes the profile) ---------- */
goHome();
ACC = { id: 'testaccountid123', secret: 'testsecret-1234567890' };
saveAcc();
saveP();
var preResetDoc = localStorage.getItem('schaakheld1');
/* Instellingen: elke keuze werkt meteen, er is geen Klaar en ✕ sluit */
fire(__els.setBtn, 'click');
ok('[3.8] instellingen: geen Klaar-knop, wel een kruisje', __els.modalBox.innerHTML.indexOf('Klaar') < 0 && !!__els.mClose);
var geluid0 = P.sound;
fire(__els.tglSound, 'click');
ok('[3.8] instellingen: geluid uit en weer aan', P.sound === !geluid0 && __els.tglSoundSw.textContent === (P.sound ? 'aan' : 'uit') &&
  DOC.lww.sound.v === P.sound);
fire(__els.tglSound, 'click');
ok('[3.8] instellingen: geluid weer zoals het was', P.sound === geluid0);
var naam0 = P.name;
__els.setName.value = '   ';
fire(__els.setName, 'change', { target: __els.setName });
ok('[3.8] instellingen: een lege naam laat de oude staan', P.name === naam0 && __els.setName.value === naam0);
var vrij = THEMES.filter(function (t) { return t.lvl <= levelIdx(P.xp) && t.id !== P.theme; })[0];
var kleurKnop = __els.setThemes.querySelectorAll('.theme-sw').filter(function (b) { return b.dataset.th === (vrij && vrij.id); })[0];
ok('[3.8] instellingen: testopzet, een andere vrije bordkleur in de lijst', !!vrij && !!kleurKnop &&
  __els.setThemes.querySelectorAll('.theme-sw').length === THEMES.length);
fire(kleurKnop, 'click');
ok('[3.8] instellingen: de bordkleur werkt meteen, hier en bij Ik', P.theme === vrij.id &&
  __els.setThemes.innerHTML.indexOf('theme-sw sel" data-th="' + vrij.id) >= 0 &&
  __els.themeRow.innerHTML.indexOf('theme-sw sel" data-th="' + vrij.id) >= 0);
fire(__els.mClose, 'click');
ok('[3.8] instellingen: het kruisje sluit', __els.overlay.classList.contains('hidden'));
var lvlNu = levelIdx(P.xp);
ok('[3.8] level omhoog: testopzet, een level met een nieuw bord', lvlNu >= 1);
P.lastLevel = lvlNu - 1;
checkLevelUp();
ok('[3.8] level omhoog zegt waar het nieuwe bord staat', __els.modalBox.innerHTML.indexOf('Kies het bij Ik, onder Bordkleuren') >= 0);
ok('tekst: "Level omhoog!" zonder hoofdletters', __els.modalBox.innerHTML.indexOf('<h2>Level omhoog!</h2>') >= 0);
closeLevelUps();
/* wissen zit nu achter het tandwiel (⚙️ Instellingen) */
fire(__els.setBtn, 'click');
ok('instellingen: koppelen en wissen achter het tandwiel',
  __els.modalBox.innerHTML.indexOf('Instellingen') >= 0 && !!__els.setReset);
fire(__els.setReset, 'click');
ok('reset: confirm modal shown', __els.modalBox.innerHTML.indexOf('Alles wissen') >= 0);
fire(__els.rstNo, 'click');
ok('reset: cancel keeps profile', P.wins > 0 && __els.overlay.classList.contains('hidden'));
fire(__els.setBtn, 'click');
fire(__els.setReset, 'click');
fire(__els.rstGo, 'click');
ok('reset: profile wiped and name asked again', P.xp === 0 && P.stars === 0 &&
  P.name === '' && P.wins === 0 && __els.modalBox.innerHTML.indexOf('Hoi! Ik ben Turbo') >= 0);
ok('reset: badges, tellers, weken en vorm ook gewist', Object.keys(P.badges).length === 0 &&
  P.c.gamesPlayed === 0 && P.theme === 'hout' && P.weekGoal === null &&
  Object.keys(P.wk).length === 0 && Object.keys(P.log).length === 0);
/* wissen ontkoppelt: andere apparaten en de server houden het profiel,
   dus een vergissing is herstelbaar en een nieuw kind op dit apparaat
   speelt niet stiekem in het oude account verder */
ok('reset: ontkoppeld van het account', ACC === null &&
  localStorage.getItem('schaakheld-acc') === null);
applyRemoteDoc(JSON.parse(preResetDoc));
ok('reset: oude profiel terugkoppelen brengt alles terug (epoch bleef 0)',
  P.xp > 0 && DOC.epoch === 0);

/* ---------- woorden, QR en koppelen: end-to-end op de fake server ---------- */
(async function () {
  closeModal(); /* het naamvenster uit de reset-flow */

  /* ---------- compat: een profiel van de release van nu ---------- */
  var releaseDoc = function () {
    var d = { v: 2, epoch: 0,
      cnt: { xp: { r1: 520 }, stars: { r1: 40 }, wins: { r1: 3 }, 'c.gamesPlayed': { r1: 9 }, 'c.winsOnline': { r1: 2 } },
      set: { badges: { winst: true, potje: true } },
      lww: { name: { v: 'Oscar', t: 1 }, theme: { v: 'oceaan', t: 1 } }, max: { best: 6, goal: {} }, log: {},
      friends: { vriendevert1: { k: 'geheimvanoscarenevert-' + 'x'.repeat(20), naam: 'Evert', t: 5, weg: false, host: true, since: 1792324800351 } },
      loc: { streak: 0, lastLevel: 2, weekSeen: curWeek() } };
    d.cnt['wk.' + curWeek() + '.online'] = { r1: 1 };
    return d;
  };
  await regel('[V5] compat: een profiel van de release van nu laadt met een lege lijst getelde vriendenpotjes en verliest niets', function (check) {
    var d = normDoc(releaseDoc()), v = viewFromDoc(d);
    check('punten, tellers, trofeeën, de week en de vriend blijven', v.xp === 520 && v.stars === 40 && v.wins === 3 && v.c.gamesPlayed === 9 &&
      v.c.winsOnline === 2 && wkGet(curWeek(), 'online', v) === 1 && v.badges.winst === true && v.badges.potje === true &&
      v.name === 'Oscar' && v.theme === 'oceaan' && v.friends.vriendevert1.naam === 'Evert');
    check('een lege lijst', !!d.loc.geteld && typeof d.loc.geteld === 'object' && !Array.isArray(d.loc.geteld) && Object.keys(d.loc.geteld).length === 0);
  });
  await regel('[V5] de lijst getelde vriendenpotjes: per vriend de laatste acht echte potje-ids, alleen van dit apparaat, en mee door bewaren en laden', function (check) {
    var raw = releaseDoc(), tien = [];
    for (var i = 0; i < 10; i++) tien.push('potjenummer' + (10 + i));
    raw.loc.geteld = { vriendevert1: tien, vriendanna01: ['kort', 'abcdefghijkl', 5, 'abcdefghijkl'], '<b>x</b>xxx': ['abcdefghijkl'], vriendleeg01: [] };
    var d = normDoc(raw);
    check('de laatste acht bij Evert', JSON.stringify(d.loc.geteld.vriendevert1) === JSON.stringify(tien.slice(2)));
    check('alleen echte ids, elk één keer, en geen vreemde of lege vriend', JSON.stringify(d.loc.geteld.vriendanna01) === '["abcdefghijkl"]' &&
      JSON.stringify(Object.keys(d.loc.geteld).sort()) === '["vriendanna01","vriendevert1"]');
    var ander = normDoc(releaseDoc());
    check('samenvoegen houdt de eigen lijst en neemt die van een ander apparaat niet over',
      JSON.stringify(mergeDoc(d, ander).loc.geteld) === JSON.stringify(d.loc.geteld) && Object.keys(mergeDoc(ander, d).loc.geteld).length === 0);
    var a = maakApparaat('Oscar');
    a.ev('DOC.loc.geteld = ' + JSON.stringify({ vriendevert1: ['abcdefghijkl'] }) + '; saveP()');
    var b = herlaad(a);
    check('na bewaren en laden staat de lijst er nog', b.get('JSON.stringify(DOC.loc.geteld)') === '{"vriendevert1":["abcdefghijkl"]}');
  });
  /* vreemde namen: een naam van buiten schrijft nooit op een gedeeld object */
  var schoonProto = function () { ['x', 'y', 'v', 'k', 'naam', 'toegang'].forEach(function (n) { delete Object.prototype[n]; }); };
  var vreemdDoc = function () {
    var wk = curWeek();
    var tekst = '{"v":2,"epoch":0,"cnt":{"xp":{"r1":520},"stars":{"r1":40},"wins":{"r1":3},' +
      '"__proto__.x":{"r1":5},"__proto__.v":{"r1":9},"c.constructor.y":{"r1":3},"toString":{"r1":2},"__proto__":{"r1":4},' +
      '"c.pat.__proto__":{"r1":1},"c.pat.constructor":{"r1":1},"c.pad.toString":{"r1":1},"c.stap.constructor":{"r1":1},' +
      '"wk.' + wk + '.constructor":{"r1":1},"wk.' + wk + '.top.__proto__":{"r1":1},"wk.' + wk + '.hasOwnProperty":{"r1":1},' +
      '"wk.' + wk + '.online":{"r1":1},"c.pat.vork":{"r1":4}},' +
      '"set":{"badges":{"winst":true,"__proto__":true,"constructor":true,"toString":true}},' +
      '"lww":{"name":{"v":"Oscar","t":1}},"max":{"best":6,"goal":{}},' +
      '"log":{"scan":{"constructor":[' + Date.now() + ',0.5,1000,2],"abcdefgh":[' + Date.now() + ',0.5,1000,2]}},' +
      '"friends":{"__proto__":{"k":"' + 'g'.repeat(40) + '","naam":"Kwaad","t":5,"weg":false,"host":true,"since":1},' +
      '"constructor":{"k":"' + 'g'.repeat(40) + '","naam":"Kwaad","t":5,"weg":false,"host":true,"since":1},' +
      '"vriendevert1":{"k":"' + 'g'.repeat(40) + '","naam":"Evert","t":5,"weg":false,"host":true,"since":1}},' +
      '"loc":{"streak":0,"lastLevel":2,"geteld":{"__proto__":["abcdefghijkl"],"constructor":["abcdefghijkl"]}}}';
    return JSON.parse(tekst);
  };
  var proefEcht = function (check, v, d) {
    check('de echte tellers staan er nog', v.xp === 520 && v.stars === 40 && v.wins === 3 && v.c.pat.vork === 4 && wkGet(curWeek(), 'online', v) === 1);
    check('niets op Object.prototype, ook geen v of x of y', ({}).x === undefined && ({}).y === undefined && ({}).v === undefined &&
      Object.keys(Object.prototype).length === 0 && typeof ({}).toString === 'function' && typeof ({}).constructor === 'function');
    check('de weergave erft niets', Object.getPrototypeOf(v.c) === Object.prototype && Object.getPrototypeOf(v.wk) === Object.prototype);
    check('een staat zonder v leest niet als nieuwer', staatVanTekst({}) === null);
  };
  await regel('[V7] een profiel met namen van Object.prototype als tellerpad verliest alleen die paden; niets landt op een gedeeld object', function (check) {
    try {
      var d = normDoc(vreemdDoc()), v = viewFromDoc(d);
      proefEcht(check, v, d);
      check('de paden met zo een deel zijn weg uit het doc', JSON.stringify(Object.keys(d.cnt).sort()) ===
        JSON.stringify(['c.pat.vork', 'stars', 'wins', 'wk.' + curWeek() + '.online', 'xp'].sort()));
      var m = mergeDoc(d, normDoc(vreemdDoc())), vm = viewFromDoc(m);
      proefEcht(check, vm, m);
      check('ook na samenvoegen alleen de echte paden', Object.keys(m.cnt).length === 5);
    } finally { schoonProto(); }
  });
  await regel('[V7] een opgeslagen profiel met zo een pad laadt na een herstart zonder dat pad en met alle echte punten', function (check) {
    try {
      var a = maakApparaat('Oscar');
      a.opslag.setItem('schaakheld1', JSON.stringify(vreemdDoc()));
      var b = herlaad(a);
      check('de tellers, de weergave en de week', b.get('P.xp') === 520 && b.get('P.stars') === 40 && b.get('P.wins') === 3 &&
        b.get('P.c.pat.vork') === 4 && b.get('wkGet(curWeek(), "online")') === 1);
      check('het doc heeft alleen de echte paden', b.get('Object.keys(DOC.cnt).length') === 5);
      check('niets op Object.prototype', b.get('({}).x === undefined && ({}).v === undefined && Object.keys(Object.prototype).length === 0'));
      check('de naam en de trofee blijven', b.get('P.name') === 'Oscar' && b.get('P.badges.winst') === true);
    } finally { schoonProto(); }
  });
  await regel('[V7] elke soort tellerpad die een versie schreef, blijft staan en telt mee, ook na samenvoegen en opnieuw laden', function (check) {
    var wk = curWeek(), cnt = {};
    COUNTERS.forEach(function (p, i) { cnt[p] = { r1: i + 1 }; });
    ['vork', 'penning', 'spies', 'aftrek', 'mat1', 'mat2'].forEach(function (k, i) { cnt['c.pat.' + k] = { r1: 10 + i }; });
    ['italiaans', 'londen', 'pad-2_x'].forEach(function (k, i) { cnt['c.pad.' + k] = { r1: 20 + i }; });
    [2, 7, 12, 20].forEach(function (n) { cnt['c.stap.' + n] = { r1: 30 + n }; });
    ['online', 'top.scan', 'top.best3', 'top.trucs', 'top.koning', 'top.opening', 'top.eigen', 'opdr', 'potjes1', 'potjes2', 'potjes3',
      'wins1', 'wins2', 'wins3', 'd0', 'd6'].forEach(function (k, i) { cnt['wk.' + wk + '.' + k] = { r1: 40 + i }; });
    cnt['c.nieuwsoort'] = { r1: 99 };
    var d = normDoc({ v: 2, epoch: 0, cnt: JSON.parse(JSON.stringify(cnt)), set: { badges: {} }, lww: {}, max: { best: 0, goal: {} }, log: {}, friends: {}, loc: {} });
    check('elk pad staat er nog, met zijn waarde', JSON.stringify(d.cnt) === JSON.stringify(cnt));
    var v = viewFromDoc(d);
    check('de weergave telt ze', v.xp === 1 && v.c.pat.mat2 === 15 && v.c.pad.londen === 21 && v.c.stap[20] === 50 && wkGet(wk, 'top.opening', v) === 45 && wkGet(wk, 'd6', v) === 55);
    var m = mergeDoc(d, normDoc(JSON.parse(JSON.stringify(d))));
    check('samenvoegen verliest er geen', JSON.stringify(m.cnt) === JSON.stringify(cnt));
  });
  await regel('[V7] een pad van een soort die deze versie niet kent blijft staan als elk deel een gewone naam is: vijf delen en een deel van dertig tekens ook, door samenvoegen en herladen', function (check) {
    try {
      var lang = 'c.nieuw.' + 'a'.repeat(30), vijf = 'c.nieuw.a.b.c.d';
      var raw = function () {
        var r = vreemdDoc();
        r.cnt[vijf] = { r1: 7 }; r.cnt[lang] = { r1: 8 };
        r.cnt['c.nieuw.__proto__.x'] = { r1: 9 };
        return r;
      };
      var d = normDoc(raw());
      check('vijf delen en dertig tekens blijven, de naam van Object.prototype gaat', d.cnt[vijf] && d.cnt[vijf].r1 === 7 && d.cnt[lang] && d.cnt[lang].r1 === 8 &&
        !('c.nieuw.__proto__.x' in d.cnt) && ({}).x === undefined);
      var m = mergeDoc(d, normDoc(raw()));
      check('ook na samenvoegen', m.cnt[vijf].r1 === 7 && m.cnt[lang].r1 === 8);
      var a = maakApparaat('Oscar');
      a.opslag.setItem('schaakheld1', JSON.stringify(raw()));
      var b = herlaad(a);
      check('en na herladen', b.get('DOC.cnt["' + vijf + '"].r1') === 7 && b.get('DOC.cnt["' + lang + '"].r1') === 8 && b.get('"c.nieuw.__proto__.x" in DOC.cnt') === false);
    } finally { schoonProto(); }
  });
  await regel('[V7] een naam van buiten wordt geen sleutel van vriendenlijst, trofeeën, vorm-log, bijdragen of lijst met getelde potjes', function (check) {
    try {
      var d = normDoc(vreemdDoc());
      check('vrienden: alleen de echte, en het prototype is gewoon', JSON.stringify(Object.keys(d.friends)) === '["vriendevert1"]' && Object.getPrototypeOf(d.friends) === Object.prototype && d.friends.naam === undefined);
      check('trofeeën: alleen winst', JSON.stringify(Object.keys(d.set.badges)) === '["winst"]' && Object.getPrototypeOf(d.set.badges) === Object.prototype);
      check('vorm-log: alleen de echte regel', JSON.stringify(Object.keys(d.log.scan)) === '["abcdefgh"]');
      check('getelde potjes: leeg', Object.keys(d.loc.geteld).length === 0);
      var dev = normDoc({ v: 2, epoch: 0, cnt: JSON.parse('{"xp":{"__proto__":5,"constructor":6,"d1":7}}') });
      check('bijdragen: alleen van het echte apparaat', JSON.stringify(dev.cnt.xp) === '{"d1":7}' && Object.getPrototypeOf(dev.cnt.xp) === Object.prototype);
    } finally { schoonProto(); }
  });
  await regel('[V7] een oud plat profiel met namen van Object.prototype zet niets op een gedeeld object en houdt zijn echte punten', function (check) {
    try {
      var oud = JSON.parse('{"xp":50,"wins":2,"__proto__":{"x":1,"v":7},"c":{"winsL2":1,"pat":{"vork":3,"constructor":4,"__proto__":5}},"badges":{"winst":true,"constructor":true,"__proto__":true}}');
      var d = migrateLegacy(oud, 'd1');
      check('de echte punten staan er', d.cnt.xp.d1 === 50 && d.cnt.wins.d1 === 2 && d.cnt['c.winsL2'].d1 === 1 && d.cnt['c.pat.vork'].d1 === 3);
      check('geen pad of trofee met zo een naam', JSON.stringify(Object.keys(d.cnt).sort()) === JSON.stringify(['c.pat.vork', 'c.winsL2', 'wins', 'xp']) &&
        JSON.stringify(Object.keys(d.set.badges)) === '["winst"]');
      check('niets op Object.prototype', ({}).x === undefined && ({}).v === undefined && Object.keys(Object.prototype).length === 0);
    } finally { schoonProto(); }
  });
  await regel('[V7] setPath en getPath weigeren een deel dat Object.prototype heeft, en een pad door een getal valt niet om', function (check) {
    try {
      var o = {};
      setPath(o, '__proto__.x', 1); setPath(o, 'a.constructor.y', 2); setPath(o, 'toString', 3);
      check('niets geschreven', ({}).x === undefined && Object.keys(Object.prototype).length === 0 && JSON.stringify(o) === '{}' && typeof o.toString === 'function');
      check('lezen geeft undefined', getPath({}, 'constructor.name') === undefined && getPath({ a: 1 }, '__proto__') === undefined);
      var w = { d1: 3 };
      setPath(w, 'd1.x', 4);
      check('onder een getal schrijven doet niets', w.d1 === 3);
      setPath(o, 'a.b', 5);
      check('een gewoon pad werkt', o.a.b === 5 && getPath(o, 'a.b') === 5);
    } finally { schoonProto(); }
  });
  await regel('[V7] de opslag van de paren: een vriend of potje met een naam van Object.prototype komt er niet in', function (check) {
    try {
      var p = schoonPaar('vriendevert1', JSON.parse('{"staat":null,"potjes":{"__proto__":{"wit":"a","door":"b","zetten":[]},"constructor":{"wit":"a","door":"b","zetten":[]},"potjeeen0001":{"wit":"a","door":"b","zetten":[]}},' +
        '"telBij":{"toString":{"soort":"mat","door":"a","ply":3}},"telKaart":{"__proto__":{"xp":1,"doelGehaald":false,"uitslag":null}}}'));
      check('alleen het echte potje', JSON.stringify(Object.keys(p.potjes)) === '["potjeeen0001"]' && Object.getPrototypeOf(p.potjes) === Object.prototype);
      check('telBij en telKaart leeg', Object.keys(p.telBij).length === 0 && Object.keys(p.telKaart).length === 0 && Object.getPrototypeOf(p.telKaart) === Object.prototype);
      var a = maakApparaat('Oscar');
      a.opslag.setItem('schaakheld-paar', '{"__proto__":{"rij":[]},"constructor":{"rij":[]},"vriendevert1":{"rij":[]}}');
      var b = herlaad(a);
      check('de lijst van paren heeft alleen de echte vriend', b.get('JSON.stringify(Object.keys(paren()))') === '["vriendevert1"]' && b.get('Object.getPrototypeOf(paren()) === Object.prototype'));
    } finally { schoonProto(); }
  });
  await regel('[V7] een antwoord van de server met namen van Object.prototype maakt de brievenbussen niet vreemd, en een geheim met zo een naam wordt geen sleutel', async function (check) {
    try {
      var data = JSON.parse('{"blobs":{"__proto__":{"x":1},"constructor":"AAAA","abc123":"blob"}}');
      var b = bussenBlobs(data);
      check('alleen de echte bus', JSON.stringify(Object.keys(b)) === '["abc123"]' && b.x === undefined && typeof b.constructor === 'function' && ({}).x === undefined);
      check('een antwoord zonder blobs is leeg', Object.keys(bussenBlobs(null)).length === 0 && Object.keys(bussenBlobs({ blobs: 5 })).length === 0);
      var t = await toegangVan({ id: 'abcdefgh1', secret: '__lookupGetter__' });
      check('de toegang is een tekst', typeof t === 'string' && t.length > 10);
    } finally { schoonProto(); }
  });
  ok('woorden: 1024 uniek geladen', WOORDEN.length === 1024 && new Set(WOORDEN).size === 1024);
  var qm = QR.qrMatrix('test');
  ok('qr: matrix met zoek- en timingpatronen', qm.length === 21 && qm[0][0] === 1 &&
    qm[20][0] === 1 && qm[0][20] === 1 && qm[9][6] === 0 && qm[6][9] === 0 && qm[6][8] === 1);

  /* de in-app scanner: onze eigen encoder moet door de gevendorde jsQR-
     decoder heen te lezen zijn (rond-trip), zodat scannen echt werkt */
  var toRGBA = function (m, scale, quiet) {
    var n = m.length, size = (n + 2 * quiet) * scale;
    var data = new Uint8ClampedArray(size * size * 4);
    for (var y = 0; y < size; y++) for (var x = 0; x < size; x++) {
      var mx = Math.floor(x / scale) - quiet, my = Math.floor(y / scale) - quiet;
      var dark = mx >= 0 && my >= 0 && mx < n && my < n && m[my][mx];
      var v = dark ? 0 : 255, idx = (y * size + x) * 4;
      data[idx] = data[idx + 1] = data[idx + 2] = v; data[idx + 3] = 255;
    }
    return { data: data, width: size, height: size };
  };
  var linkUrl = 'https://x/schaakheld/#SHLINK1:A1b2C3d4E5f6G7h8.z9Y8x7W6v5U4t3S2r1Q0';
  var img = toRGBA(QR.qrMatrix(linkUrl), 4, 4);
  var dec = jsQR(img.data, img.width, img.height);
  ok('scan: jsQR leest onze eigen koppel-QR terug', !!dec && dec.data === linkUrl);
  /* de speel-URL draagt het geheim van de kamer; vanuit de iOS-app staat het lange webadres ervoor */
  var speelUrl = WEBADRES + 'index.html#' + PLAY_PREFIX + 'zW_Mn7fF3mkK0q-UYDaVbw.G2brQ9_TwApaNNOCYGMTIw.' + 'a1'.repeat(16);
  var speelBeeld = (function () { try { return toRGBA(QR.qrMatrix(speelUrl), 4, 4); } catch (e) { return null; } })();
  var speelDec = speelBeeld && jsQR(speelBeeld.data, speelBeeld.width, speelBeeld.height);
  ok('scan: jsQR leest een speel-QR met het geheim van de kamer terug, ook op het langste adres', !!speelDec && speelDec.data === speelUrl);

  /* de payload-verwerkers dispatchen los van het URL-fragment (dat is wat de
     scanner ze voert): geldig -> true (opent de bevestiging via een fetch),
     kapot -> false */
  ACC = null;
  ok('scan: geldige koppel-payload geaccepteerd', handleLinkString('A1b2C3d4E5f6G7h8.z9Y8x7W6v5U4t3S2r1Q0') === true);
  for (var sq = 0; sq < 12; sq++) await null; /* confirmLinkFlow-fetch + modal laten draaien */
  closeModal();
  ok('scan: kapotte payload geweigerd', handleLinkString('geen-punt-hierin') === false);
  ok('scan: speel-payload opent "Meespelen?"', handlePlayString('zW_Mn7fF3mkK0q-UYDaVbw.G2brQ9_TwApaNNOCYGMTIw.' + 'a1'.repeat(16)) === true &&
    __els.modalBox.innerHTML.indexOf('Meespelen') >= 0);
  ok('scan: de vraag zegt dat een link ook van een vreemde kan komen',
    __els.modalBox.innerHTML.indexOf('Iemand wil een potje met je schaken. Een link kan ook van een vreemde komen. Speel alleen als je zeker weet wie het is.') >= 0);
  fire(__els.mpNee, 'click');

  /* zonder camera (geen navigator.mediaDevices in de shim) valt de scanner
     netjes terug op een uitleg in plaats van te crashen */
  openScanner('play');
  ok('scan: zonder camera nette terugval', $('scanHint').textContent.indexOf('camera niet toe') >= 0 &&
    __els.modalBox.innerHTML.indexOf('scanVid') >= 0);
  fire(__els.scanTerug, 'click');
  closeModal();

  /* apparaat A: voortgang plus delen */
  ok('link: nog geen account', ACC === null);
  setPref('name', 'Oscar');
  bump('xp', 120);
  addBadge('vlam');
  var xpA = P.xp;
  await linkShareFlow();
  ok('link A: account aangemaakt', !!ACC && geldigAcc(ACC));
  var mHtml = __els.modalBox.innerHTML;
  /* de code staat als vier genummerde woorden, nooit met streepjes aan elkaar */
  var linkWoorden = (mHtml.match(/<span class="w-chip"><b>\d<\/b> [a-z]+<\/span>/g) || []).map(function (x) { return x.replace(/<[^>]+>|\d/g, '').trim(); });
  ok('link A: QR en woordcode getoond', mHtml.indexOf('<svg') >= 0 && linkWoorden.length === 4);
  var code = linkWoorden.join('-');
  var qrNu = koppelZender.qr, decNu = jsQR.apply(null, (function (im) { return [im.data, im.width, im.height]; })(toRGBA(QR.qrMatrix(qrNu), 4, 4)));
  ok('scan: jsQR leest de koppel-QR van nu terug, met SHLINK2 en zestien bytes', /#SHLINK2:[0-9a-f]{32}$/.test(qrNu) && !!decNu && decNu.data === qrNu);
  /* een QR-code van een oudere versie draagt het account zelf, en koppelt nog steeds */
  var urlA = deelAdres() + '#' + LINK_PREFIX + ACC.id + '.' + ACC.secret;
  var accA = ACC;
  for (var i = 0; i < 20; i++) await null; /* de ongewachte syncNow afmaken */
  ok('link A: profiel versleuteld op de server', !!__server.profiles[ACC.id] &&
    String.fromCharCode.apply(null, __server.profiles[ACC.id].blob).indexOf('Oscar') < 0);

  /* apparaat B: schoon, wisselt de vier woorden in */
  localStorage.removeItem('schaakheld1');
  clearAcc();
  loadProfile();
  ok('link B: begint leeg', P.xp === 0 && P.name === '');
  /* de woorden werken alleen zolang het scherm met de code open is, en de uitwisseling loopt over de relay en zijn timers */
  var pomp = async function (belofte) {
    var klaar = false, uit;
    belofte.then(function (v) { klaar = true; uit = v; });
    for (var n = 0; !klaar && n < 5000; n++) { drainTimers(50, 0); await null; }
    return uit;
  };
  var accB = await pomp(redeemWords(code));
  fire(__els.linkDone, 'click');
  ok('link B: woorden leveren credentials', !!accB && geldigAcc(accB) && accB.id === accA.id);
  /* zonder de lijst van geprobeerde woorden vraagt een tweede poging de server, en die kent de plek dan niet meer */
  localStorage.removeItem('schaakheld-koppelpogingen');
  ok('link B: code is eenmalig', (await pomp(redeemWords(code))) === null);
  ok('link B: verkeerde woorden falen stil', (await pomp(redeemWords('aap-aap-aap-aap'))) === null);
  var remote = await fetchRemoteProfile(accB);
  ok('link B: profiel opgehaald en ontsleuteld', !!remote && remote.v === 2);
  finishLink(accB, remote);
  for (i = 0; i < 20; i++) await null;
  ok('link B: gekoppeld en gemerged', P.name === 'Oscar' && P.xp === xpA &&
    !!P.badges.vlam && !!ACC);
  ok('sync: fout secret krijgt niets', await (async function () {
    var r = await fetch(SYNC_URL + '/v1/profile/' + ACC.id,
      { headers: { Authorization: 'Bearer fout-secret-1234567890' } });
    return r.status === 404;
  })());

  /* QR-route op nog een vers apparaat: fragment binnen, bevestigen */
  localStorage.removeItem('schaakheld1');
  clearAcc();
  loadProfile();
  location.hash = urlA.slice(urlA.indexOf('#'));
  ok('link QR: fragment herkend en meteen gewist', checkLinkFragment() === true &&
    location.hash === '');
  for (i = 0; i < 20; i++) await null;
  ok('link QR: bevestiging noemt de naam', __els.modalBox.innerHTML.indexOf('Oscar') >= 0);
  fire(__els.linkYes, 'click');
  for (i = 0; i < 20; i++) await null;
  ok('link QR: gekoppeld na bevestiging', P.name === 'Oscar' && P.xp === xpA && !!ACC);

  /* een apparaat met een eigen profiel: een code van een ander neemt het niet over */
  var restA = urlA.slice(urlA.indexOf('#' + LINK_PREFIX) + 1 + LINK_PREFIX.length);
  var eigenProfiel = function () {
    localStorage.removeItem('schaakheld1');
    clearAcc();
    loadProfile();
    setPref('name', 'Mees');
    bump('xp', 50);
  };
  var stand = function () { return JSON.stringify([localStorage.getItem('schaakheld1'), localStorage.getItem('schaakheld-acc'), ACC]); };
  var verzoeken = [], echteFetch = fetch;
  fetch = function (u, o) { verzoeken.push(String(u)); return echteFetch(u, o); };
  var serverA = String.fromCharCode.apply(null, __server.profiles[accA.id].blob);
  eigenProfiel();
  var voor = stand();
  ok('eigen profiel: handleLinkString opent de bevestiging', handleLinkString(restA) === true);
  for (i = 0; i < 20; i++) await null;
  ok('eigen profiel: eerst de gewone vraag', __els.modalBox.innerHTML.indexOf('linkYes') >= 0 && __els.modalBox.innerHTML.indexOf('linkNiet') < 0);
  verzoeken.length = 0;
  fire(__els.linkYes, 'click');
  ok('eigen profiel: Ja, koppel! stelt een tweede vraag en koppelt niets',
    !!__els.linkNiet && !!__els.linkMijn && stand() === voor);
  ok('eigen profiel: de tweede vraag noemt de naam en de voortgang, en geen vrienden die er niet zijn',
    /Mees/.test(__els.modalBox.innerHTML) && /naam/.test(__els.modalBox.innerHTML) &&
    /voortgang/.test(__els.modalBox.innerHTML) && !/vrienden/.test(__els.modalBox.innerHTML));
  ok('eigen profiel: zonder ander apparaat staat er niets over stoppen met delen',
    __els.modalBox.innerHTML.indexOf('niet meer met je andere apparaten') < 0);
  fire(__els.linkNiet, 'click');
  for (i = 0; i < 20; i++) await null;
  ok('eigen profiel: Nee, niet koppelen laat alles ongemoeid en sluit het venster',
    stand() === voor && ACC === null && P.name === 'Mees' && P.xp === 50 && __els.overlay.classList.contains('hidden'));
  ok('eigen profiel: na Nee ging er geen verzoek naar het andere account', verzoeken.length === 0);
  ok('eigen profiel: het profiel op de server bleef zoals het was',
    String.fromCharCode.apply(null, __server.profiles[accA.id].blob) === serverA);

  /* dezelfde vraag, nu Ja: gekoppeld en samengevoegd zoals voorheen */
  handleLinkString(restA);
  for (i = 0; i < 20; i++) await null;
  fire(__els.linkYes, 'click');
  fire(__els.linkMijn, 'click');
  for (i = 0; i < 20; i++) await null;
  ok('eigen profiel: Ja, het is van mij koppelt en voegt samen',
    !!ACC && ACC.id === accA.id && ACC.overgenomen === true && P.xp >= xpA && !!P.badges.vlam);

  /* een eerder gekoppeld apparaat: de tweede vraag zegt dat het stopt met delen */
  eigenProfiel();
  ACC = { id: accB.id, secret: accB.secret, overgenomen: true };
  handleLinkString(restA);
  for (i = 0; i < 20; i++) await null;
  fire(__els.linkYes, 'click');
  ok('eigen profiel: met een ander apparaat zegt de tweede vraag dat dit apparaat stopt met delen',
    __els.modalBox.innerHTML.indexOf('niet meer met je andere apparaten') >= 0);
  fire(__els.linkNiet, 'click');

  /* alleen een naam, alleen XP of alleen een vriend is al een eigen profiel; een leeg apparaat met een account niet */
  localStorage.removeItem('schaakheld1'); clearAcc(); loadProfile();
  ok('eigen profiel: leeg is niet eigen', eigenProfielNu() === false);
  ACC = { id: accB.id, secret: accB.secret };
  ok('eigen profiel: alleen een geopende koppelcode is niet eigen', eigenProfielNu() === false);
  localStorage.removeItem('schaakheld1'); clearAcc(); loadProfile();
  bump('xp', 1);
  ok('eigen profiel: alleen XP is eigen', eigenProfielNu() === true);
  localStorage.removeItem('schaakheld1'); clearAcc(); loadProfile();
  setFriend('vriendje0123456789', { naam: 'Sam' });
  ok('eigen profiel: alleen een vriend is eigen', eigenProfielNu() === true);

  /* een koppelcode van buiten de app: geen vraag, wel uitleg, en het fragment is weg */
  eigenProfiel();
  var voorFragment = stand();
  location.hash = urlA.slice(urlA.indexOf('#'));
  verzoeken.length = 0;
  checkLinkFragment();
  for (i = 0; i < 20; i++) await null;
  ok('fragment op eigen profiel: het adres is schoon', location.hash === '');
  ok('fragment op eigen profiel: geen vraag, geen koppeling, geen verzoek',
    __els.modalBox.innerHTML.indexOf('linkYes') < 0 && stand() === voorFragment && verzoeken.length === 0);
  ok('fragment op eigen profiel: de uitleg noemt het profiel en de route',
    /al een profiel/.test(__els.modalBox.innerHTML) && /Koppel met een code/.test(__els.modalBox.innerHTML) &&
    !/Speel op een ander apparaat/.test(__els.modalBox.innerHTML));
  fire(__els.linkBegrepen, 'click');
  ok('fragment op eigen profiel: Oké sluit de uitleg', __els.overlay.classList.contains('hidden'));

  /* een apparaat met alleen een trofee en een teller (geen naam, geen XP, geen vriend) heeft ook een eigen profiel */
  localStorage.removeItem('schaakheld1'); clearAcc(); loadProfile();
  addBadge('vlam');
  bump('wins', 1);
  ok('trofee en teller: testopzet: geen naam, geen XP, geen vriend', !P.name && !P.xp && !Object.keys(P.friends).length);
  ok('trofee en teller: is een eigen profiel', eigenProfielNu() === true);
  location.hash = urlA.slice(urlA.indexOf('#'));
  verzoeken.length = 0;
  checkLinkFragment();
  for (i = 0; i < 20; i++) await null;
  ok('trofee en teller: een link van buiten geeft de uitleg, geen koppeling', __els.modalBox.innerHTML.indexOf('linkBegrepen') >= 0 &&
    __els.modalBox.innerHTML.indexOf('linkYes') < 0 && ACC === null && verzoeken.length === 0);
  closeModal();
  handleLinkString(restA);
  for (i = 0; i < 80; i++) await null;
  fire(__els.linkYes, 'click');
  ok('trofee en teller: met de woorden komt de tweede vraag', __els.modalBox.innerHTML.indexOf('linkNiet') >= 0 && ACC === null);
  closeModal();

  /* een kapot fragment: weggehaald, niets te zien, het gewone begin gaat door */
  eigenProfiel();
  location.hash = '#' + LINK_PREFIX + 'geenpunthier';
  ok('kapot fragment: geeft false', checkLinkFragment() === false);
  ok('kapot fragment: het adres is schoon en er staat geen venster', location.hash === '' && __els.overlay.classList.contains('hidden'));

  /* na Oké gaat de app door zoals een begin zonder link: de naamvraag, of de weekcontrole */
  localStorage.removeItem('schaakheld1'); clearAcc(); loadProfile();
  bump('xp', 30);
  ACC = { id: accB.id, secret: accB.secret };
  location.hash = urlA.slice(urlA.indexOf('#'));
  checkLinkFragment();
  for (i = 0; i < 20; i++) await null;
  ok('na de uitleg zonder naam: testopzet: de uitleg staat er', __els.modalBox.innerHTML.indexOf('linkBegrepen') >= 0);
  fire(__els.linkBegrepen, 'click');
  ok('na de uitleg zonder naam: de naamvraag staat in beeld', __els.modalBox.innerHTML.indexOf('nameInp') >= 0);
  closeModal();
  eigenProfiel();
  var weekControles = 0, echteWeek = checkNewWeek;
  checkNewWeek = function () { weekControles++; return echteWeek.apply(this, arguments); };
  location.hash = urlA.slice(urlA.indexOf('#'));
  checkLinkFragment();
  ok('na de uitleg met naam: nog geen weekcontrole zolang de uitleg open staat', weekControles === 0);
  fire(__els.linkBegrepen, 'click');
  checkNewWeek = echteWeek;
  ok('na de uitleg met naam: de weekcontrole loopt', weekControles === 1);
  closeModal();

  /* de tweede vraag noemt alleen wat het apparaat heeft */
  var tweedeVraag = function () { closeModal(); vraagEigenProfiel(function () {}); return __els.modalBox.innerHTML; };
  localStorage.removeItem('schaakheld1'); clearAcc(); loadProfile();
  setPref('name', 'Mees');
  var t = tweedeVraag();
  ok('tweede vraag: alleen een naam: noemt de naam, geen voortgang, geen vrienden, geen uitnodigen',
    /Mees/.test(t) && !/voortgang/.test(t) && !/vrienden/.test(t) && !/uitnodigen/.test(t));
  localStorage.removeItem('schaakheld1'); clearAcc(); loadProfile();
  addBadge('vlam');
  t = tweedeVraag();
  ok('tweede vraag: alleen een trofee: noemt de voortgang, geen naam, geen vrienden',
    /voortgang/.test(t) && !/je naam/.test(t) && !/vrienden/.test(t) && !/uitnodigen/.test(t));
  localStorage.removeItem('schaakheld1'); clearAcc(); loadProfile();
  setFriend('vriendsam0123456789', { k: 'geheimvansamenmees-xxxxxxxxxxxxxxxxxxxx', naam: 'Sam', t: 5, weg: false, host: true, since: 1 });
  t = tweedeVraag();
  ok('tweede vraag: alleen een vriend: noemt de vrienden en het uitnodigen, geen naam, geen voortgang',
    /vrienden/.test(t) && /uitnodigen/.test(t) && !/je naam/.test(t) && !/voortgang/.test(t));
  setFriend('vriendsam0123456789', { k: 'geheimvansamenmees-xxxxxxxxxxxxxxxxxxxx', naam: 'Sam', t: 6, weg: true, host: true, since: 1 });
  t = tweedeVraag();
  ok('tweede vraag: een weggehaalde vriend wordt niet genoemd', !/vrienden/.test(t) && !/uitnodigen/.test(t));
  localStorage.removeItem('schaakheld1'); clearAcc(); loadProfile();
  setPref('name', 'Mees'); bump('xp', 5);
  setFriend('vriendsam0123456789', { k: 'geheimvansamenmees-xxxxxxxxxxxxxxxxxxxx', naam: 'Sam', t: 5, weg: false, host: true, since: 1 });
  t = tweedeVraag();
  ok('tweede vraag: alles: naam, voortgang, vrienden en uitnodigen', /Mees/.test(t) && /voortgang/.test(t) && /vrienden/.test(t) && /uitnodigen/.test(t));
  closeModal();

  /* een dubbele tik op Ja, het is van mij: de tweede finishLink verandert niets */
  eigenProfiel();
  var remoteA = await fetchRemoteProfile(accA);
  finishLink(accA, remoteA);
  for (i = 0; i < 20; i++) await null;
  var naEen = JSON.stringify([DOC, ACC, P.xp, P.name]);
  finishLink(accA, remoteA);
  for (i = 0; i < 20; i++) await null;
  ok('dubbele tik: de tweede finishLink verandert DOC, ACC en XP niet', JSON.stringify([DOC, ACC, P.xp, P.name]) === naEen);

  /* koppelen met een code vanuit de instellingen, op een apparaat met een eigen profiel; de code van een vreemde komt
     van een tweede apparaat dat zijn scherm openhoudt, dus dat deel staat in de tests met twee apparaten */
  localStorage.removeItem('schaakheld1'); clearAcc(); loadProfile();
  eigenProfiel();
  var voorInst = stand();
  fire(__els.setBtn, 'click');
  ok('instellingen: de rij Koppel met een code staat onder Speel op een ander apparaat',
    /id="setLink"[\s\S]*id="setKoppel"[\s\S]*Koppel met een code/.test(__els.modalBox.innerHTML));
  fire(__els.setKoppel, 'click');
  ok('instellingen: de rij opent de woordkiezer zonder account of code', !!__els.wordInp && stand() === voorInst);
  closeModal();
  fire(__els.setBtn, 'click');
  fire(__els.setKoppel, 'click');
  fire(__els.linkTerug, 'click');
  ok('instellingen: Terug uit de woordkiezer brengt de instellingen terug', !!__els.setKoppel && __els.modalBox.innerHTML.indexOf('Instellingen') >= 0);
  closeModal();

  fetch = echteFetch;
  localStorage.removeItem('schaakheld1');
  clearAcc();
  loadProfile();

  /* de woordkiezer: suggesties uit de lijst, vier woorden, nette fout */
  localStorage.removeItem('schaakheld1');
  clearAcc();
  loadProfile();
  linkEntryFlow();
  $('wordInp').value = WOORDEN[0].slice(0, 3);
  fire(__els.wordInp, 'input');
  ok('kiezer: suggesties uit de lijst', __els.wordSugg.innerHTML.indexOf(WOORDEN[0]) >= 0);
  fire(__els.wordSugg, 'click', { target: { dataset: { w: WOORDEN[0] } } });
  fire(__els.wordSugg, 'click', { target: { dataset: { w: WOORDEN[1] } } });
  fire(__els.wordSugg, 'click', { target: { dataset: { w: WOORDEN[2] } } });
  ok('kiezer: pas bij vier woorden mag je door', __els.linkGo.disabled === true);
  fire(__els.wordSugg, 'click', { target: { dataset: { w: WOORDEN[3] } } });
  ok('kiezer: vier woorden gekozen', __els.linkGo.disabled === false &&
    __els.wordChips.textContent.indexOf(WOORDEN[3]) >= 0);
  fire(__els.linkGo, 'click');
  for (i = 0; i < 20; i++) await null;
  /* onbekende code: geen koppeling, kiezer leeg voor een nieuwe poging */
  ok('kiezer: onbekende code koppelt niet en maakt de kiezer leeg', ACC === null &&
    __els.wordChips.textContent === '' && !__els.overlay.classList.contains('hidden'));
  closeModal();

  /* sync na het spelen: de debounce duwt de nieuwe stand naar de server */
  finishLink(accB, null);
  for (i = 0; i < 20; i++) await null;
  bump('stars', 5);
  drainTimers();
  for (i = 0; i < 20; i++) await null;
  var opServer = await openJSON(ACC.secret, 'profiel', __server.profiles[ACC.id].blob);
  ok('sync: laatste stand versleuteld op de server', cntSum(opServer.cnt.stars || {}) >= 5);

  /* ---------- samen spelen: QR-route, potje, revanche, weg ---------- */
  /* na de laatste ronde nog beloftes: wat verzegeld aankwam, gaat dan open */
  var tikje = async function () { drainTimers(); for (var j = 0; j < 30; j++) await null; drainTimers(); for (j = 0; j < 30; j++) await null; };
  /* Een maatje zonder app aan de andere kant van de relay. Het doet de uitwisseling en het zegel met de functies van de
     app zelf: zeg() stuurt verzegeld, inbox houdt wat het opende en wat de relay zelf zei, draad de lengte van elk
     verzegeld bericht zoals de relay het zag. Een nieuw eerste bericht van de app is een nieuwe uitwisseling. */
  var ruwMaatje = function (kamer, gastheer, geheim) {
    var s = new WebSocket('ws://nep'), rij = Promise.resolve(), volg = 0, eigen = null, verstuurd = false, zegels = null;
    s.inbox = []; s.draad = []; s.isk = null; s.sessie = 1;
    var stuurEerste = async function () {
      if (!eigen) eigen = kamerBegin();
      var e = await eigen;
      if (!verstuurd) { verstuurd = true; s.send(JSON.stringify(kamerEerste(e))); }
      return e;
    };
    s.onmessage = function (ev) {
      var m = JSON.parse(ev.data);
      rij = rij.then(async function () {
        if ((m.t === 'welkom' && m.peer) || (m.t === 'peer' && m.aan)) await stuurEerste();
        if (m.t === 'sleutel') {
          if (s.isk) { eigen = null; verstuurd = false; s.isk = null; zegels = null; }
          var e = await stuurEerste(), isk = await kamerIsk(e.kp, kamer, gastheer, e, kamerLees(m), geheim || new Uint8Array(0));
          zegels = await kamerZegels(isk, gastheer);
          s.isk = isk;
          s.send(JSON.stringify({ t: 'bevestig', tag: b64url(await kamerTag(isk, gastheer)) }));
        } else if (m.t === 'dicht') {
          var t = zegels && await kamerOpen(zegels.in, b64urlBytes(m.d));
          if (t) { s.inbox.push(JSON.parse(t).m); s.draad.push([ev.data.length, JSON.parse(t).m.t]); }
        } else if (m.t !== 'bevestig') s.inbox.push(m);
      });
    };
    /* af als het bericht op de relay staat */
    s.zeg = function (m) {
      var tekst = JSON.stringify({ s: s.sessie, n: volg++, m: m });
      rij = rij.then(async function () { s.send(JSON.stringify({ t: 'dicht', d: b64url(await kamerDicht(zegels.uit, tekst)) })); });
      return rij;
    };
    return s;
  };
  /* de uitwisseling kost beloftes aan beide kanten: tikken tot allebei de sleutel hebben */
  var ruilKlaar = async function (s) { for (var j = 0; j < 12 && !(s.isk && MP && MP.isk && MP.zegels); j++) await tikje(); await tikje(); };
  await mpHostQR();
  await tikje();
  ok('mp: kamer gemaakt en QR-wachtscherm', !!MP && MP.host === true &&
    __els.modalBox.innerHTML.indexOf('<svg') >= 0 &&
    __els.modalBox.innerHTML.indexOf('Wachten') >= 0);

  var gastTok = __server.wsrooms[MP.room].order[1];
  var maat = ruwMaatje(MP.room, false, hexBytes(MP.route.geheim));
  await tikje();
  maat.send(JSON.stringify({ room: MP.room, seat: gastTok }));
  await ruilKlaar(maat);
  await maat.zeg({ t: 'hallo', naam: 'Fien' });
  await tikje();
  ok('mp: verbonden-scherm met emoji-trio', __els.modalBox.innerHTML.indexOf('Fien') >= 0 &&
    !!MP.plaatjes && __els.modalBox.innerHTML.indexOf(MP.plaatjes) >= 0);
  ok('mp: maatje kreeg ons hallo', maat.inbox.some(function (m) { return m.t === 'hallo'; }));

  fire(__els.mpGo, 'click');
  await tikje();
  var startMsg = maat.inbox.filter(function (m) { return m.t === 'start'; })[0];
  ok('mp: potje gestart met complementaire kleuren', !!session && session.online === true &&
    MP.gameNo === 1 && !!startMsg && ((MP.myColor === 'w') === (startMsg.jij === 'b')));
  ok('mp: beurt volgt de kleur', (BD.mode === 'move') === (MP.myColor === 'w'));

  var maatZet = async function (n) {
    var zm = legalMoves(session.S)[0];
    await maat.zeg({ t: 'zet', from: zm.from, to: zm.to,
      promo: zm.promo || null, n: n, gameNo: MP.gameNo });
  };
  if (MP.myColor === 'w') {
    commitKid(legalMoves(session.S).find(function (x) {
      return alg(x.from) === 'e2' && alg(x.to) === 'e4';
    }));
    await tikje();
    ok('mp: eigen zet verstuurd, beurt voorbij', BD.mode === 'off' &&
      maat.inbox.some(function (m) { return m.t === 'zet' && m.n === 1; }));
    await maatZet(2);
    await tikje();
    ok('mp: zet van maatje toegepast', session.S.hist.length === 2 && BD.mode === 'move');
  } else {
    await maatZet(1);
    await tikje();
    ok('mp: zet van maatje toegepast', session.S.hist.length === 1 && BD.mode === 'move');
    commitKid(legalMoves(session.S)[0]);
    await tikje();
    ok('mp: eigen zet verstuurd, beurt voorbij', BD.mode === 'off' &&
      maat.inbox.some(function (m) { return m.t === 'zet' && m.n === 2; }));
  }

  /* hersync: het maatje levert de zettenlijst, de client speelt na. Dit
     is de regressie voor de bug waar parseFEN de zetteller op 0 zette. */
  maat.inbox.length = 0;
  await maat.zeg({ t: 'sync?' });
  await tikje();
  var syncMsg = maat.inbox.filter(function (m) { return m.t === 'sync'; })[0];
  ok('mp: sync levert de zettenlijst', !!syncMsg && Array.isArray(potjeZetten(syncMsg.z)) &&
    potjeZetten(syncMsg.z).length === session.S.hist.length && syncMsg.jij !== MP.myColor);
  /* de client vraagt na een gat zelf om sync; simuleer dat en lever een
     lijst met een extra zet van het maatje erin */
  var plyVoor = session.S.hist.length;
  var lijst = session.S.hist.map(function (u) { return moveKey(u.m); });
  if (session.S.turn !== MP.myColor) lijst.push(moveKey(legalMoves(session.S)[0]));
  MP.syncWanted = true;
  await maat.zeg({ t: 'sync', z: zettenNaarBus(lijst), jij: MP.myColor === 'w' ? 'b' : 'w', gameNo: 1, over: false });
  await tikje();
  ok('mp: hersync herstelt zetteller (geen reset naar 0)',
    session.S.hist.length === lijst.length && session.S.hist.length >= plyVoor &&
    BD.mode === (session.S.turn === MP.myColor ? 'move' : 'off'));
  /* na de hersync loopt het tellen door: de volgende in-orde zet past nog */
  if (session.S.turn === MP.myColor) {
    var n0 = session.S.hist.length;
    commitKid(legalMoves(session.S)[0]);
    await tikje();
    ok('mp: eigen zet na hersync verstuurd met juist volgnummer',
      maat.inbox.some(function (m) { return m.t === 'zet' && m.n === n0 + 1; }));
  }

  /* vals spel: het maatje probeert onze eigen kleur te zetten -> geweigerd */
  session.S = MP.myColor === 'w' ? parseFEN('8/8/8/8/8/8/4P3/4K1k1 w - - 0 1')
    : parseFEN('4k1K1/4p3/8/8/8/8/8/8 b - - 0 1');
  BD.mode = 'move';
  var histVals = session.S.hist.length;
  await maat.zeg({ t: 'zet', from: sqFromAlg('e2'), to: sqFromAlg('e4'),
    promo: null, n: histVals + 1, gameNo: MP.gameNo });
  await tikje();
  ok('mp: maatje mag onze kleur niet zetten', session.S.hist.length === histVals);

  /* mat vanuit de eigen kleur: winst NIET in de gedeelde teller (anti-farm),
     wel in winsOnline; revanche aangeboden */
  session.S = MP.myColor === 'w'
    ? parseFEN('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1')
    : parseFEN('r5k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1');
  BD.mode = 'move';
  var winsVoor = P.wins, onlineVoor = P.c.winsOnline || 0;
  commitKid(legalMoves(session.S).find(function (x) {
    return alg(x.to) === (MP.myColor === 'w' ? 'a8' : 'a1');
  }));
  await tikje();
  ok('mp: winst alleen in winsOnline, niet in P.wins', session.over === true &&
    P.wins === winsVoor && (P.c.winsOnline || 0) === onlineVoor + 1 &&
    __els.eindkaart.innerHTML.indexOf('JIJ WINT') >= 0 &&
    __els.eindkaart.innerHTML.indexOf('Revanche') >= 0);

  var kleurVoor = MP.myColor;
  fire(__els.mpRev, 'click');
  await tikje();
  await maat.zeg({ t: 'revanche' });
  await tikje();
  ok('mp: revanche wisselt kleur en start opnieuw', MP.gameNo === 2 &&
    MP.myColor !== kleurVoor && session.S.hist.length === 0 && session.over === false &&
    maat.inbox.some(function (m) { return m.t === 'start' && m.n === 2; }));

  /* vals spel: de gast (het maatje) probeert met een 'start' het potje te
     resetten; de host deelt de kleuren uit, dus dit hoort genegeerd te
     worden */
  var kleurNu = MP.myColor, gnNu = MP.gameNo;
  commitKid(legalMoves(session.S).find(function (x) { return alg(x.from) === 'e2' && alg(x.to) === 'e4'; }));
  await tikje();
  await maat.zeg({ t: 'start', jij: MP.myColor === 'w' ? 'w' : 'b', n: 99 });
  await tikje();
  ok('mp: host negeert een start van de gast', MP.myColor === kleurNu &&
    MP.gameNo === gnNu && session.S.hist.length === 1);

  /* het maatje stopt ermee */
  await maat.zeg({ t: 'weg' });
  await tikje();
  ok('mp: afscheid als het maatje stopt', MP === null &&
    __els.modalBox.innerHTML.indexOf('gestopt') >= 0);
  fire(__els.mpWegOk, 'click');
  await tikje();

  /* ---------- samen spelen: gast via de speel-QR ---------- */
  var r2 = await (await fetch(SYNC_URL + '/v1/room', { method: 'POST' })).json(), geheim2 = bytesHex(randBytes(16));
  var hostSock = ruwMaatje(r2.room, true, hexBytes(geheim2));
  await tikje();
  hostSock.send(JSON.stringify({ room: r2.room, seat: r2.seat }));
  await tikje();
  location.hash = '#' + PLAY_PREFIX + r2.room + '.' + r2.guest + '.' + geheim2;
  ok('mp gast: speelfragment herkend en gewist', checkPlayFragment() === true &&
    location.hash === '');
  fire(__els.mpJa, 'click');
  await ruilKlaar(hostSock);
  await hostSock.zeg({ t: 'hallo', naam: 'Mo' });
  await tikje();
  ok('[4.7] mp gast: wachten tot de host start, en de kaart zegt wie', __els.modalBox.innerHTML.indexOf('Wacht tot Mo op Spelen tikt. Dan loot de app wie met wit begint.') >= 0);
  await hostSock.zeg({ t: 'start', jij: 'b', n: 1 });
  await tikje();
  ok('mp gast: potje als zwart, wit is aan zet', !!session && session.online === true &&
    MP.myColor === 'b' && BD.mode === 'off');
  var wz = legalMoves(session.S)[0];
  await hostSock.zeg({ t: 'zet', from: wz.from, to: wz.to, promo: null, n: 1, gameNo: 1 });
  await tikje();
  ok('mp gast: zet van de host toegepast', session.S.hist.length === 1 && BD.mode === 'move');
  ok('mp gast: hallo en hersync-vraag verstuurd', hostSock.inbox.some(function (m) {
    return m.t === 'hallo';
  }));
  /* de zwartspeler moet zijn eigen stukken via het bord kunnen aanraken en
     zetten (regressie: onCell was op wit vastgezet) */
  hostSock.inbox.length = 0;
  var zwZet = legalMoves(session.S).find(function (x) { return colorOf(session.S.board[x.from]) === 'b'; });
  onCell(zwZet.from);
  ok('mp gast: zwart stuk selecteerbaar via het bord', BD.sel === zwZet.from && BD.dots.has(zwZet.to));
  onCell(zwZet.to);
  await tikje();
  ok('mp gast: zwarte zet via het bord gespeeld en verstuurd',
    session.S.hist.length === 2 && hostSock.inbox.some(function (m) { return m.t === 'zet' && m.n === 2; }));
  mpVerlaat();
  await tikje();
  ok('mp gast: netjes weggegaan', MP === null &&
    hostSock.inbox.some(function (m) { return m.t === 'weg'; }));

  /* herverbinden geeft na een budget op en zegt het eerlijk: de kamer
     bestaat niet (meer), dus de socket opent wel maar wordt meteen gesloten
     zonder welkom. Zonder de onopen->welkom-fix zou dit eeuwig stil door
     reconnecten. */
  session = { kind: 'game', online: true, over: false, myColor: 'w', S: newGame() };
  showScreen('play');
  mpStart('kamerdiENIETbestaat', 'stoeltokendatNIETbestaat', true);
  /* de wachttijd loopt op tot tien seconden; het venster moet daaroverheen */
  for (i = 0; i < 80 && MP; i++) { drainTimers(400, 12000); await null; await null; }
  ok('mp: geeft na te veel mislukte herverbindingen op en meldt het',
    MP === null && __els.modalBox.innerHTML.indexOf('verbinding is weg') >= 0);
  fire(__els.meldOk, 'click');
  await tikje();

  /* het opgeef-budget gaat pas op nul als een verbinding ook blijft staan:
     een stoeltje dat telkens binnen een seconde weer dichtgaat telt niet,
     en de wachttijd tussen pogingen loopt daarbij op in plaats van elke
     keer terug naar een seconde */
  var kFlap = await (await fetch(SYNC_URL + '/v1/room', { method: 'POST' })).json();
  var welkoms = 0, maxBackoff = 0, oMsg = mpMsg;
  mpMsg = function (m) {
    if (m && m.t === 'welkom') {
      welkoms++;
      maxBackoff = Math.max(maxBackoff, MP.backoff);
      setTimeout(function () { if (MP && MP.ws) MP.ws.close(); }, 1000);
    }
    return oMsg(m);
  };
  session = { kind: 'game', online: true, over: false, myColor: 'w', S: newGame() };
  showScreen('play');
  mpStart(kFlap.room, kFlap.seat, true);
  for (i = 0; i < 80 && MP; i++) { drainTimers(400, 12000); await null; await null; }
  ok('mp: een verbinding die telkens meteen wegvalt telt niet als geslaagd en wacht steeds langer',
    MP === null && welkoms === 9 && maxBackoff === 10000 &&
    __els.modalBox.innerHTML.indexOf('verbinding is weg') >= 0);
  mpMsg = oMsg;
  fire(__els.meldOk, 'click');
  await tikje();

  var kVast = await (await fetch(SYNC_URL + '/v1/room', { method: 'POST' })).json();
  mpStart(kVast.room, kVast.seat, true);
  drainTimers(400, 1000);
  for (i = 0; i < 30; i++) await null;
  MP.ws.close(); /* één hik */
  drainTimers(400, 3000);
  for (i = 0; i < 30; i++) await null;
  ok('mp: na een hik is het herverbinden nog niet meteen een geslaagde verbinding',
    !!MP && MP.open === true && MP.pogingen === 1);
  drainTimers(400, 6000);
  for (i = 0; i < 30; i++) await null;
  ok('mp: na vijf seconden blijven staan is het budget weer vol',
    !!MP && MP.pogingen === 0 && MP.backoff === 1000);
  mpStop();
  await tikje();

  /* ---------- wederzijdse woordcodes tegen de nep-server ---------- */
  var hA = await lookupCode('SHPLAY1-zoek:', 'boom-vis');
  var hB = await lookupCode('SHPLAY1-zoek:', 'roos-kat');
  var pb = function (mine, theirs) {
    return fetch(SYNC_URL + '/v1/pair', { method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mine: mine, theirs: theirs }) });
  };
  ok('pair: eerste kant wacht', (await pb(hA, hB)).status === 204);
  var p2 = await pb(hB, hA);
  var d2 = await p2.json();
  var p3 = await pb(hA, hB);
  var d3 = await p3.json();
  ok('pair: wederzijds aanwijzen koppelt, eerste kant is host', p2.status === 200 &&
    p3.status === 200 && d3.room === d2.room && d3.seat !== d2.seat &&
    d3.host === true && d2.host === false);

  /* een online winst die telt, geeft 30 XP zoals elk potje tussen kinderen, maar telt niet mee voor de gedeelde
     'wins'-teller of de week-wins (die horen bij Turbo); wel winsOnline en het weekdoel "potjes met een vriend". */
  var xpVoor = P.xp, pWinsVoor = P.wins, onlineVoor2 = P.c.winsOnline || 0;
  var wkWinsVoor = wkGet(curWeek(), 'wins1') + wkGet(curWeek(), 'wins2') + wkGet(curWeek(), 'wins3');
  var wkOnlineVoor = wkGet(curWeek(), 'online');
  MP = { room: 'r', seat: 's', host: true, myColor: 'w', gameNo: 1, revMine: false,
    revTheirs: false, peerName: 'X', open: false, weg: false };
  session = { kind: 'game', online: true, myColor: 'w', over: false,
    S: parseFEN('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1') };
  BD.mode = 'move';
  commitKid(legalMoves(session.S).find(function (x) { return alg(x.to) === 'a8'; }));
  drainTimers();
  for (i = 0; i < 20; i++) await null;
  ok('mp: een online winst die telt geeft 30 XP en raakt de HUD-wins niet',
    P.xp === xpVoor + 30 && P.wins === pWinsVoor && (P.c.winsOnline || 0) === onlineVoor2 + 1);
  ok('mp: online potje telt voor de week als "met een vriend", niet als Turbo-winst',
    wkGet(curWeek(), 'online') === wkOnlineVoor + 1 &&
    wkGet(curWeek(), 'wins1') + wkGet(curWeek(), 'wins2') + wkGet(curWeek(), 'wins3') === wkWinsVoor);
  closeModal();
  mpStop();

  /* remise online: BEIDE spelers horen 'Gelijkspel' te zien. Regressie voor
     de bug waar gameStatus altijd result 'd' teruggaf, zodat de remise-tak
     nooit aansloeg en allebei de kinderen te horen kregen dat ze verloren
     hadden van de ander. We spelen dezelfde patstelling een keer als wit en
     een keer als zwart. */
  var remiseTest = async function (kleur) {
    MP = { room: 'r', seat: 's', host: true, myColor: kleur, gameNo: 1, revMine: false,
      revTheirs: false, peerName: 'Fien', open: false, weg: false };
    session = { kind: 'game', online: true, myColor: kleur, over: false,
      S: parseFEN(kleur === 'w' ? '7k/8/6K1/8/8/8/8/5Q2 w - - 0 1'
        : '5q2/8/8/8/8/6k1/8/7K b - - 0 1') };
    BD.mode = 'move';
    commitKid(legalMoves(session.S).find(function (x) {
      return alg(x.from) === (kleur === 'w' ? 'f1' : 'f8') &&
        alg(x.to) === (kleur === 'w' ? 'f7' : 'f2');
    }));
    drainTimers();
    for (var k = 0; k < 20; k++) await null;
    var html = __els.eindkaart.innerHTML;
    closeModal();
    mpStop();
    return html;
  };
  var remiseW = await remiseTest('w');
  ok('mp: remise als wit heet gelijkspel, niet verloren',
    remiseW.indexOf('Gelijkspel') >= 0 && remiseW.indexOf('wint dit potje') < 0 &&
    remiseW.indexOf('Schaakmat') < 0 && remiseW.indexOf('Pat!') >= 0);
  var remiseB = await remiseTest('b');
  ok('mp: remise als zwart heet gelijkspel, niet verloren',
    remiseB.indexOf('Gelijkspel') >= 0 && remiseB.indexOf('wint dit potje') < 0 &&
    remiseB.indexOf('Schaakmat') < 0 && remiseB.indexOf('Pat!') >= 0);

  /* stoppen vraagt eerst: de knop zit vlak genoeg bij het bord om per
     ongeluk aangetikt te worden, dus een enkele tik mag nooit een potje
     kosten. En hij hoort onderaan de kolom te staan, niet tegen het bord. */
  MP = { room: 'r', seat: 's', host: true, myColor: 'w', gameNo: 1, revMine: false,
    revTheirs: false, peerName: 'Fien', open: false, weg: false };
  mpBeginGame();
  ok('[2.3] mp: opgeven en remise staan achter ⋯, niet onder het bord', !actionBtns.mpStopBtn && !actionBtns.drawBtn);
  /* een potje verlaat je niet zomaar: de knop is opgeven, en die vraagt eerst */
  fire(__els.meerBtn, 'click');
  fire(document.getElementById('meerOpgeven'), 'click');
  ok('mp: opgeven vraagt eerst om bevestiging',
    __els.modalBox.innerHTML.indexOf('Opgeven?') >= 0 && __els.modalBox.innerHTML.indexOf('Fien') >= 0 &&
    !!MP && !!session && session.over !== true);
  fire(__els.rsNee, 'click');
  ok('mp: doorspelen laat het potje staan',
    !!MP && !!session && session.online === true && session.over !== true &&
    __els.overlay.classList.contains('hidden'));
  /* opgeven: het potje is voorbij, het maatje wint, de kamer blijft voor revanche */
  var gpVoor = P.c.gamesPlayed;
  fire(__els.meerBtn, 'click');
  fire(document.getElementById('meerOpgeven'), 'click');
  fire(__els.rsJa, 'click');
  await tikje();
  ok('mp: na ja is het potje afgelopen en wint het maatje', !!MP && !!session && session.over === true &&
    __els.eindkaart.innerHTML.indexOf('Fien wint dit potje') >= 0 && __els.eindkaart.innerHTML.indexOf('Je gaf op') >= 0 &&
    __els.eindkaart.innerHTML.indexOf('Revanche') >= 0);
  ok('mp: vroeg opgeven telt niet als gespeeld potje', P.c.gamesPlayed === gpVoor);
  closeModal();
  mpStop();

  /* ← Home midden in een potje gaat naar huis en houdt potje en verbinding */
  MP = { room: 'kamer-test-1', seat: 'stoel-test-1', isk: 'k'.repeat(43), host: true, myColor: 'w', gameNo: 1, revMine: false,
    revTheirs: false, peerName: 'Fien', open: false, weg: false, gameId: 'potje-test-1' };
  mpBeginGame();
  fire(__els.backBtn, 'click');
  var bewaardSamen = leesSamen();
  ok('[4.2] mp: ← Home gaat naar huis zonder vraag; potje en verbinding blijven',
    __els.overlay.classList.contains('hidden') && !!MP && session === null && !!bewaardSamen && !bewaardSamen.kapot);
  MP.open = true; /* zonder echte lijn: Verder vraagt dan alleen de stand op */
  openSamen();
  ok('[4.2] mp: Verder brengt hetzelfde potje terug', !!session && session.online === true && session.S === MP.S);
  resignNow();
  await tikje();
  /* de uitslag blijft bewaard tot de ander hem kent; hier is er geen ander die antwoordt */
  var naOpgave = leesSamenAlles().find(function (b) { return b.r.gameId === 'potje-test-1'; });
  ok('mp: na opgeven is het potje over, en de uitslag staat bewaard tot de ander hem kent', session.over === true &&
    !!naOpgave && !naOpgave.kapot && naOpgave.r.result.kind === 'opgave' && naOpgave.r.shown === true);
  closeModal();
  fire(__els.backBtn, 'click');
  ok('mp: na afloop gaat ← Home gewoon naar huis, zonder kaart voor dit potje', session === null && !/Verder: je potje met Fien/.test(__els.verder.innerHTML || ''));
  mpStop(true);
  /* een tweede vriendenpotje zou het bewaarde overschrijven: dat kan pas als het eerste klaar is */
  MP = { room: 'kamer-test-2', seat: 'stoel-test-2', isk: 'k'.repeat(43), host: true, myColor: 'w', gameNo: 1, revMine: false,
    revTheirs: false, peerName: 'Fien', open: false, weg: false, gameId: 'potje-test-2' };
  mpBeginGame();
  fire(__els.backBtn, 'click');
  var mpVoor = MP;
  await mpHostQR();
  ok('[4.1] mp: met een bewaard vriendenpotje geen nieuw potje erover heen', MP === mpVoor &&
    leesSamenAlles().some(function (b) { return b.r.gameId === 'potje-test-2' && !b.r.result; }) && /Je potje met Fien loopt nog/.test(__els.toast.textContent));
  mpStop(true);
  opslag(SAMEN_KEY, null);
  /* terug in de kamer na een herlading: de sessie is een hoger dan bewaard, en dat staat meteen bewaard */
  var hervatMet = function (extra) {
    var r = Object.assign({ gameId: 'potje-sessie', room: 'kamer-sessie', seat: 'stoel-sessie', sleutel: 'k'.repeat(43), host: true, myColor: 'w', gameNo: 1,
      moves: ['e2e4'], peerName: 'Fien', fid: null, result: null, offer: null, shown: false, updated: Date.now() }, extra);
    schrijfSamen({ 'potje-sessie': r });
    samenHervat(leesSamen());
    var uit = { sessie: MP.vr.sessie, kamer: MP.kamer, bewaard: leesSamen().r.sessie, kamerBewaard: leesSamen().r.kamer };
    mpStop(true);
    opslag(SAMEN_KEY, null);
    return uit;
  };
  var hv = hervatMet({ sessie: 3, kamer: { fid: 'vriend-in-kamer1', paar: 'a b', voor: 2, mijn: 3 } });
  ok('[2.5] mp: terug in de kamer is een nieuwe sessie, en de vriend van deze kamer blijft bij zijn twee sessies',
    hv.sessie === 4 && hv.bewaard === 4 && !!hv.kamer && hv.kamer.fid === 'vriend-in-kamer1' && hv.kamer.voor === 2 && hv.kamer.mijn === 3 &&
    hv.kamerBewaard.mijn === 3);
  hv = hervatMet({});
  ok('[2.5] mp: een bewaard potje zonder sessie en kamer komt terug als sessie 1, zonder vriend van deze kamer', hv.sessie === 1 && hv.kamer === null);
  hv = hervatMet({ sessie: -2, kamer: { fid: '<b>', paar: 'a b', voor: '1', mijn: 1 } });
  ok('[2.5] mp: een onzinnige sessie of kamer telt niet, en breekt niets', hv.sessie === 1 && hv.kamer === null);

  /* het maatje geeft op: wij winnen, zonder XP en zonder gedeelde wins */
  MP = { room: 'r', seat: 's', host: true, myColor: 'w', gameNo: 1, revMine: false,
    revTheirs: false, peerName: 'Fien', open: false, weg: false };
  mpBeginGame();
  var xpO = P.xp, winsO = P.wins;
  mpMsg({ t: 'opgave', gameNo: 1 });
  ok('mp: opgave van het maatje = jij wint', session.over === true && P.xp === xpO && P.wins === winsO &&
    __els.eindkaart.innerHTML.indexOf('JIJ WINT') >= 0 && __els.eindkaart.innerHTML.indexOf('geeft op') >= 0);
  closeModal();
  mpStop();

  /* remise aanbieden en aannemen, over de relay */
  MP = { room: 'r', seat: 's', host: true, myColor: 'w', gameNo: 1, revMine: false,
    revTheirs: false, peerName: 'Fien', open: false, weg: false };
  mpBeginGame();
  mpMsg({ t: 'remise?', gameNo: 1 });
  ok('mp: remise-aanbod van het maatje vraagt jou, onder het bord', __els.bubble.innerHTML.indexOf('Fien biedt remise aan') >= 0 &&
    !!actionBtns.rmJa && __els.overlay.classList.contains('hidden'));
  fire(actionBtns.rmNee, 'click');
  ok('mp: nee = doorspelen', session.over !== true && !actionBtns.rmJa);
  mpMsg({ t: 'remise?', gameNo: 1 });
  fire(actionBtns.rmJa, 'click');
  await tikje();
  ok('mp: ja = gelijkspel', session.over === true && __els.eindkaart.innerHTML.indexOf('Gelijkspel') >= 0);
  closeModal();
  mpStop();
  /* ons eigen aanbod: alleen een antwoord op een echt aanbod telt */
  MP = { room: 'r', seat: 's', host: true, myColor: 'w', gameNo: 1, revMine: false,
    revTheirs: false, peerName: 'Fien', open: false, weg: false };
  mpBeginGame();
  mpMsg({ t: 'remise', ok: true, gameNo: 1 });
  ok('mp: een ongevraagd "remise ok" eindigt niets', session.over !== true);
  offerDraw();
  ok('mp: aanbod gedaan, wachten', session.drawAsked === 0 && __els.bubble.innerHTML.indexOf('remise aan') >= 0);
  mpMsg({ t: 'remise', ok: false, gameNo: 1 });
  ok('mp: afgewezen aanbod = doorspelen', session.over !== true && __els.bubble.innerHTML.indexOf('doorspelen') >= 0);
  offerDraw();
  ok('mp: niet meteen nog eens vragen', __els.bubble.innerHTML.indexOf('net al') >= 0);
  mpMsg({ t: 'remise', ok: true, gameNo: 1 });
  ok('mp: een ja op een aanbod dat al nee kreeg, eindigt niets', session.over !== true);
  session.drawAsked = null;
  offerDraw();
  mpMsg({ t: 'remise', ok: true, gameNo: 1 });
  ok('mp: aangenomen aanbod = gelijkspel', session.over === true && __els.eindkaart.innerHTML.indexOf('Gelijkspel') >= 0);
  closeModal();
  mpStop();

  /* vrienden: worden (uit de sleutel van de kamer), uitnodigen (brievenbus), weghalen */
  goHome();
  DOC.friends = {}; P.friends = DOC.friends;
  /* de nep-crypto moet verschillende uitwisselingen ook echt verschillende
     geheimen geven, anders lopen twee vriendschappen in de tests stil in
     elkaar over */
  var proefGeheim = {};
  for (i = 0; i < 40; i++) {
    var pA = await kamerBegin(), pB = await kamerBegin();
    proefGeheim[b64url(await kamerIsk(pA.kp, 'proefkamer', true, pA, pB, new Uint8Array(0)))] = 1;
  }
  ok('nep-crypto: veertig uitwisselingen geven veertig verschillende geheimen',
    Object.keys(proefGeheim).length === 40);
  var vk = __nieuweKamer(), vGeheim = bytesHex(randBytes(16));
  mpStart(vk.id, vk.host, true, { soort: 'link', geheim: vGeheim });
  var vmaat = ruwMaatje(vk.id, false, hexBytes(vGeheim));
  /* wat Mila over vrienden vasthoudt, gaat zoals in de app met een groet mee */
  var milaGroet = function (vr) { return vmaat.zeg({ t: 'hallo', naam: 'Mila', sessie: vr.sessie, vr: vr }); };
  await tikje();
  vmaat.send(JSON.stringify({ room: vk.id, seat: vk.gast }));
  await ruilKlaar(vmaat);
  await vmaat.zeg({ t: 'hallo', naam: 'Mila', sessie: 1 });
  await tikje();
  closeModal();
  /* een afgelopen online potje biedt "vrienden worden" aan, tenzij je al vrienden bent */
  session = { kind: 'game', online: true, myColor: 'w', over: false, S: parseFEN('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1') };
  MP.S = session.S;
  BD.mode = 'move';
  commitKid(legalMoves(session.S).find(function (x) { return alg(x.to) === 'a8'; }));
  await tikje();
  ok('vriend: eindscherm biedt vrienden worden aan', __els.eindkaart.innerHTML.indexOf('Vrienden worden') >= 0);
  fire(__els.mpVriend, 'click');
  for (i = 0; i < 30; i++) await null;
  await tikje();
  var vraag = vmaat.inbox.filter(function (m) { return m.t === 'hallo' && m.vr && m.vr.wil === 1; }).pop();
  ok('vriend: wat dit kind wil, gaat als toestand verzegeld over de relay, zonder sleutel en zonder K',
    !!vraag && !('pub' in vraag.vr) && !vraag.vr.k && !vraag.k && !P.friends[Object.keys(P.friends)[0]] &&
    vmaat.draad.some(function (d) { return d[1] === 'hallo'; }));
  /* het geheim zoals Mila het maakt: uit de sleutel van de kamer en de twee sessies, die van de gastheer eerst */
  var milaK = async function (onze) { return b64url(await kamerVriend(vmaat.isk, onze, 1)); };
  /* het maatje zegt ja, en het zag ons willen */
  var mK = await milaK(vraag.vr.sessie);
  await milaGroet({ sessie: 1, wil: 1, nee: 0, zag: 1, voor: vraag.vr.sessie });
  await tikje();
  var fids = Object.keys(P.friends);
  ok('vriend: opgeslagen in de CRDT met hetzelfde geheim als het maatje, de rol uit de kamer', fids.length === 1 &&
    P.friends[fids[0]].k === mK && P.friends[fids[0]].host === true && P.friends[fids[0]].naam === 'Mila' &&
    fids[0] === (await sha256hex(mK)).slice(0, 16) && !!DOC.friends[fids[0]]);
  ok('vriend: bevestiging met dezelfde drie plaatjes', __els.modalBox.innerHTML.indexOf('nu vrienden') >= 0 &&
    __els.modalBox.innerHTML.indexOf(friendTrio(mK)) >= 0 && MP.viaFriend === fids[0]);
  ok('vriend: bevestiging biedt revanche en stoppen', !!__els.vrOk && __els.modalBox.innerHTML.indexOf('Revanche') >= 0);
  fire(__els.vrEind, 'click');
  await tikje();
  var fid = fids[0];
  /* later nog eens samen spelen via een verse kamer: het hallo draagt per
     vriend een bewijs uit K en het kamernummer, dus herkennen de twee
     elkaar en wordt "vrienden worden" niet nog eens aangeboden - dat zou
     een tweede geheim met dezelfde persoon maken */
  mpStart(vk.id, vk.host, true, { soort: 'link', geheim: vGeheim });
  await ruilKlaar(vmaat);
  var onsHallo = vmaat.inbox.filter(function (m) { return m.t === 'hallo'; }).pop();
  /* het bewijs hangt aan de rol in de kamer: wat de gastheer stuurt, kan de gast niet terugsturen */
  var bewijsOns = b64url(await hkdfBits(mK, 'hallo-gastheer-' + vk.id, 12)), bewijsMila = b64url(await hkdfBits(mK, 'hallo-gast-' + vk.id, 12));
  ok('bewijs: ons hallo draagt het bewijs dat alleen Mila kan narekenen, tussen willekeur die niets zegt',
    !!onsHallo && Array.isArray(onsHallo.bewijzen) && onsHallo.bewijzen.length === MAX_FRIENDS &&
    onsHallo.bewijzen.indexOf(bewijsOns) >= 0 && onsHallo.bewijzen.indexOf(bewijsMila) < 0 && onsHallo.bewijzen.indexOf(mK) < 0 &&
    onsHallo.bewijzen.every(function (b) { return /^[A-Za-z0-9_-]{16}$/.test(b); }));
  await vmaat.zeg({ t: 'hallo', naam: 'Mila', bewijzen: [bewijsOns] });
  await tikje();
  ok('bewijs: ons eigen bewijs, teruggestuurd, herkent niemand', MP.viaFriend == null);
  await vmaat.zeg({ t: 'hallo', naam: 'Mila', bewijzen: [bewijsMila] });
  await tikje();
  ok('bewijs: wij herkennen Mila aan haar bewijs', MP.viaFriend === fid);
  closeModal();
  session = { kind: 'game', online: true, myColor: 'w', over: false, S: parseFEN('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1') };
  BD.mode = 'move';
  commitKid(legalMoves(session.S).find(function (x) { return alg(x.to) === 'a8'; }));
  await tikje();
  ok('bewijs: het eindscherm biedt geen tweede vriendschap aan',
    __els.eindkaart.innerHTML.indexOf('JIJ WINT') >= 0 && __els.eindkaart.innerHTML.indexOf('Vrienden worden') < 0);
  closeModal();
  session = null;
  /* een bewijs uit een andere kamer telt niet, en rommel evenmin */
  mpStop();
  mpStart(vk.id, vk.host, true, { soort: 'link', geheim: vGeheim });
  await ruilKlaar(vmaat);
  var bewijsElders = b64url(await hkdfBits(mK, 'hallo-gast-anderekamer1', 12));
  await vmaat.zeg({ t: 'hallo', naam: 'Mila', bewijzen: [bewijsElders] });
  await tikje();
  ok('bewijs: een bewijs uit een andere kamer herkent niets', MP.viaFriend == null);
  await vmaat.zeg({ t: 'hallo', naam: 'Mila', bewijzen: 'geen lijst' });
  await vmaat.zeg({ t: 'hallo', naam: 'Mila', bewijzen: [1, null, {}, 'kort', 'x'.repeat(400)] });
  await tikje();
  ok('bewijs: rommel in het hallo doet niets en breekt niets', MP.viaFriend == null && !!MP && MP.peerOn === true);
  modalQueue.length = 0;
  closeModal();
  /* de relay leest hoogstens 4 KB per bericht (maxWsBytes in room.go), dus
     ook het hallo van een kind met een volle vriendenlijst moet passen */
  var echteVrienden = P.friends;
  P.friends = {};
  for (i = 0; i < MAX_FRIENDS + 5; i++) {
    P.friends['vriendje' + i] = { k: 'geheim-nummer-' + i + '-abcdefghij', naam: 'V' + i, host: true, weg: false, since: 1 };
  }
  mpStop();
  mpStart(vk.id, vk.host, true, { soort: 'link', geheim: vGeheim });
  await ruilKlaar(vmaat);
  var volHallo = vmaat.inbox.filter(function (m) { return m.t === 'hallo'; }).pop(), volDraad = vmaat.draad.filter(function (d) { return d[1] === 'hallo'; }).pop();
  ok('bewijs: ook met een volle vriendenlijst blijft het hallo even lang en onder de 4 KB van de relay',
    !!volHallo && volHallo.bewijzen.length === MAX_FRIENDS && !!volDraad && volDraad[0] < 4096 &&
    volHallo.bewijzen.length === onsHallo.bewijzen.length);
  P.friends = echteVrienden;
  await vmaat.zeg({ t: 'hallo', naam: 'Mila', sessie: 1 }); /* haar naam terug op de verse verbinding */
  await tikje();
  modalQueue.length = 0;
  closeModal();
  /* andersom: het maatje wil, wij zeggen nee en daarna ja; elk deel begint met een verse toestand na een einde */
  var mijnVr = function () { var l = vmaat.inbox.filter(function (m) { return m.t === 'hallo' && m.vr; }); return l.length ? l[l.length - 1].vr : null; };
  /* elk deel een eigen sessie van dit apparaat, zoals een nieuw verblijf in de kamer: zo heeft elke vriendschap een eigen geheim */
  var versNr = 10;
  var vers = function () { Object.assign(MP, vrBegin(++versNr)); MP.anderKent = true; MP.S = parseFEN('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1'); MP.over = true; vmaat.inbox.length = 0; };
  MP.viaFriend = null;
  vers();
  await milaGroet({ sessie: 1, wil: 1, nee: 0, zag: 0, voor: null });
  await tikje();
  ok('vriend: wil van het maatje = venster', __els.modalBox.innerHTML.indexOf('Mila wil vrienden worden') >= 0);
  fire(__els.vrNee, 'click');
  await tikje();
  ok('vriend: het nee gaat terug als toestand', !!mijnVr() && mijnVr().nee === 1 && mijnVr().voor === 1 && mijnVr().wil === 0);
  await milaGroet({ sessie: 1, wil: 2, nee: 0, zag: 0, voor: MP.vr.sessie });
  await tikje();
  fire(__els.vrJa, 'click');
  for (i = 0; i < 30; i++) await null;
  await tikje();
  var antw = mijnVr();
  var mK2 = await milaK(MP.vr.sessie);
  var fid2 = (await sha256hex(mK2)).slice(0, 16);
  ok('vriend: wie ja zei, bewaart pas als de ander zijn willen zag', !P.friends[fid2] && antw.wil === 1 && antw.zag === 2);
  await milaGroet({ sessie: 1, wil: 2, nee: 0, zag: 1, voor: MP.vr.sessie });
  await tikje();
  ok('vriend: dan opgeslagen, met de rol uit de kamer', !!P.friends[fid2] && P.friends[fid2].host === true && P.friends[fid2].k === mK2);
  closeModal();
  vers();
  var voorKapot = Object.keys(P.friends).length;
  await milaGroet({ sessie: 1, wil: 'x<script>', nee: 0, zag: 'x<script>', voor: MP.vr.sessie });
  await tikje();
  closeModal();
  ok('vriend: rommel in de toestand maakt geen vriend en breekt niets', (await vrWil(), true) && Object.keys(P.friends).length === voorKapot);
  closeModal();
  /* zijn willen komt binnen terwijl er een ander venster openstaat: dan wacht zijn vraag in de rij. Tikken wij
     zelf op "vrienden worden", dan is dat dezelfde tik als ja: één vriendschap met één geheim */
  MP.viaFriend = null;
  vers();
  var voorDub = Object.keys(P.friends).length;
  showModal('<div class="m-emoji">🏆</div><h2>JIJ WINT!</h2>', function () {});
  await milaGroet({ sessie: 1, wil: 1, nee: 0, zag: 0, voor: null });
  await tikje();
  ok('vriend: zijn vraag wacht achter het andere venster', modalQueue.length === 1 && __els.modalBox.innerHTML.indexOf('JIJ WINT') >= 0);
  await vrWil();
  for (i = 0; i < 30; i++) await null;
  await tikje();
  var dubAntw = mijnVr();
  await milaGroet({ sessie: 1, wil: 1, nee: 0, zag: 1, voor: MP.vr.sessie });
  await tikje();
  var dubK = await milaK(MP.vr.sessie);
  var dubFid = (await sha256hex(dubK)).slice(0, 16);
  ok('vriend: zelf vragen is dan ja zeggen, één vriendschap met hetzelfde geheim',
    Object.keys(P.friends).length === voorDub + 1 && !!P.friends[dubFid] && P.friends[dubFid].k === dubK);
  ok('vriend: de wachtende vraag is weg', !modalQueue.some(function (q) { return q[3] === 'vriendvraag'; }) &&
    __els.modalBox.innerHTML.indexOf('wil vrienden worden') < 0);
  setFriend(dubFid, Object.assign({}, P.friends[dubFid], { weg: true }));
  closeModal();
  await tikje();
  /* allebei tegelijk: één K aan beide kanten, geen dubbele vrienden, niets dat kruist */
  MP.viaFriend = null;
  vers();
  var voorKruis = Object.keys(P.friends).length;
  await vrWil();
  for (i = 0; i < 30; i++) await null;
  await tikje();
  await milaGroet({ sessie: 1, wil: 1, nee: 0, zag: 0, voor: MP.vr.sessie });
  await tikje();
  ok('vriend: tegelijk gevraagd: wij zagen het willen van het maatje en zeggen dat, zonder vriend tot het ons willen zag',
    mijnVr().zag === 1 && Object.keys(P.friends).length === voorKruis);
  await milaGroet({ sessie: 1, wil: 1, nee: 0, zag: 1, voor: MP.vr.sessie });
  await tikje();
  var kKruis = await milaK(MP.vr.sessie);
  var fidKruis = (await sha256hex(kKruis)).slice(0, 16);
  ok('vriend: tegelijk levert aan beide kanten hetzelfde geheim, precies één nieuwe vriend',
    !!P.friends[fidKruis] && P.friends[fidKruis].k === kKruis && Object.keys(P.friends).length === voorKruis + 1 &&
    P.friends[fidKruis].host === true);
  closeModal();
  setFriend(fidKruis, Object.assign({}, P.friends[fidKruis], { weg: true }));
  /* een toestand van een nieuwe sessie van het maatje komt binnen terwijl wij het geheim maken */
  MP.viaFriend = null;
  vers();
  var voorTraag = Object.keys(P.friends).length;
  await vrWil();
  for (i = 0; i < 30; i++) await null;
  await tikje();
  var poortOpen, poort = new Promise(function (r) { poortOpen = r; });
  var echteVriend = kamerVriend;
  kamerVriend = async function (a, b, c) { await poort; return echteVriend(a, b, c); };
  await milaGroet({ sessie: 1, wil: 1, nee: 0, zag: 1, voor: MP.vr.sessie });
  await tikje();
  await milaGroet({ sessie: 2, wil: 0, nee: 0, zag: 0, voor: null });
  await tikje();
  poortOpen();
  for (i = 0; i < 30; i++) await null;
  await tikje();
  kamerVriend = echteVriend;
  ok('vriend: een nieuwe sessie van het maatje terwijl het geheim gemaakt wordt: geen vriend, en wij wachten weer op een ja',
    Object.keys(P.friends).length === voorTraag && !MP.kamer && vrKaart() === 'gevraagd');
  closeModal();
  /* een vriend van deze kamer, en dan een groet van een nieuwe sessie van het maatje die hem niet bewijst */
  MP.viaFriend = null;
  vers();
  await milaGroet({ sessie: 1, wil: 1, nee: 0, zag: 0, voor: null });
  await tikje();
  await vrWil();
  for (i = 0; i < 30; i++) await null;
  await tikje();
  await milaGroet({ sessie: 1, wil: 1, nee: 0, zag: 1, voor: MP.vr.sessie });
  for (i = 0; i < 30; i++) await null;
  await tikje();
  var terugFid = MP.kamer && MP.kamer.fid;
  ok('vriend: testopzet: een vriend van deze kamer, met het venster', !!terugFid && !!P.friends[terugFid] && !P.friends[terugFid].weg && modalKey === 'vriendklaar');
  await vmaat.zeg({ t: 'hallo', naam: 'Mila', sessie: 2, bewijzen: [] });
  for (i = 0; i < 30; i++) await null;
  await tikje();
  ok('vriend: een groet van een nieuwe sessie zonder bewijs neemt de vriend van deze kamer meteen terug, en het venster gaat dicht',
    !MP.kamer && P.friends[terugFid].weg === true && modalKey !== 'vriendklaar' && /kwam net niet aan bij Mila/.test(__els.bubble.textContent));
  closeModal();
  mpStop();
  setFriend(fid2, Object.assign({}, P.friends[fid2], { weg: true }));
  goHome();
  showHomeTab('vrienden');
  ok('vriend: lijst toont Mila met uitnodigen', __els.friendList.innerHTML.indexOf('Mila') >= 0 &&
    __els.friendList.innerHTML.indexOf('data-invite="' + fid + '"') >= 0 && __els.friendList.innerHTML.indexOf(fid2) < 0);

  /* uitnodigen: briefje in de bus van Mila, kamer als host, wachten. De rol kwam uit de volgorde van twee willekeurige
     sleutels; hier zijn wij a, zodat de kant van Mila hieronder rol b is. */
  setFriend(fid, Object.assign({}, P.friends[fid], { host: true }));
  await inviteFriend(fid);
  for (i = 0; i < 20; i++) await null;
  var bussen = Object.keys(__server.buses);
  ok('uitnodiging: briefje ligt in precies één bus en wij wachten als host', bussen.length === 1 && !!INV && INV.bus === bussen[0] &&
    !!MP && MP.host === true && MP.viaFriend === fid && __els.modalBox.innerHTML.indexOf('Wachten op Mila') >= 0);
  var theirBus = await busFor(P.friends[fid], theirRole(P.friends[fid]));
  ok('uitnodiging: de bus is die van Mila (rol b) en het briefje is versleuteld', bussen[0] === theirBus.bus &&
    __server.buses[bussen[0]].blob.indexOf(MP.room) < 0);
  ok('uitnodiging: zonder K is het briefje niet te lezen', await (async function () {
    try { await openJSON('verkeerd-geheim-12345678901234567890', 'uitnodiging', b64urlBytes(__server.buses[bussen[0]].blob)); return false; }
    catch (e) { return true; }
  })());
  renderFriends();
  ok('uitnodiging: lijst toont het wachten', __els.friendList.innerHTML.indexOf('Wachten op Mila') >= 0 &&
    __els.friendList.innerHTML.indexOf('data-cancel') >= 0);
  var kamerInv = MP.room;
  /* nu de kant van Mila: zelfde geheim, andere rol. Haar app vraagt haar bus op. */
  var mijnInv = INV; INV = null;
  closeModal();
  mpStop(); session = null;
  setFriend(fid, Object.assign({}, P.friends[fid], { host: false }));
  seenInv = [];
  await friendPoll();
  for (i = 0; i < 30; i++) await null;
  ok('uitnodiging: Mila ziet "wil een potje spelen"', __els.modalBox.innerHTML.indexOf('wil een potje spelen') >= 0);
  fire(__els.invJa, 'click');
  await tikje();
  ok('uitnodiging: ja = gast in dezelfde kamer via het gasttoken', !!MP && MP.host === false && MP.room === kamerInv &&
    MP.seat === __server.wsrooms[kamerInv].order[1] && MP.viaFriend === fid);
  closeModal();
  mpStop(); session = null;
  /* hetzelfde briefje komt niet nog eens omhoog */
  await friendPoll();
  for (i = 0; i < 30; i++) await null;
  ok('uitnodiging: een gezien briefje komt niet terug', __els.overlay.classList.contains('hidden'));
  /* een briefje dat niet getoond kon worden (kind was net iets anders begonnen)
     is niet 'gezien' en komt de volgende ronde terug */
  seenInv = [];
  session = { kind: 'scan' };
  await friendPoll();
  for (i = 0; i < 30; i++) await null;
  session = null;
  ok('uitnodiging: druk = niet gemarkeerd, later opnieuw', seenInv.length === 0);
  await friendPoll();
  for (i = 0; i < 30; i++) await null;
  /* wat binnenkwam tijdens een rondje, wacht op de Verder-kaart, met beide antwoorden */
  ok('uitnodiging: en dan op de Verder-kaart, zonder venster', __els.verder.innerHTML.indexOf('Mila wil spelen') >= 0 &&
    __els.overlay.classList.contains('hidden') && seenInv.length === 0);
  var voorKaart = Object.keys(__server.buses);
  fire(__els.verderNee, 'click');
  for (i = 0; i < 40; i++) await null;
  Object.keys(__server.buses).forEach(function (b) { if (voorKaart.indexOf(b) < 0) delete __server.buses[b]; });
  ok('uitnodiging: Nu niet op de kaart = gezien, en de kaart is weer gewoon', seenInv.length === 1 && __els.verder.innerHTML.indexOf('wil spelen') < 0);
  /* twee vrienden nodigen elkaar tegelijk uit: rol b (wij, host=false) krijgt
     de vraag te zien en houdt zijn eigen uitnodiging tot het kind ja zegt */
  seenInv = [];
  INV = { fid: fid, bus: 'x'.repeat(64), bewijs: 'y'.repeat(20) };
  MP = { room: 'r', seat: 's', host: true, myColor: null, gameNo: 0, open: false, weg: false, ws: null };
  await friendPoll();
  for (i = 0; i < 30; i++) await null;
  ok('uitnodiging: gekruist, rol b krijgt de vraag en houdt zolang zijn eigen uitnodiging',
    INV !== null && __els.modalBox.innerHTML.indexOf('wil een potje spelen') >= 0);
  await nuNiet();
  ok('uitnodiging: nu niet = ons eigen wachtscherm komt terug',
    INV !== null && __els.modalBox.innerHTML.indexOf('Wachten op Mila') >= 0);
  closeModal();
  /* wel ja zeggen: dan pas gaat onze eigen uitnodiging eraan */
  seenInv = [];
  INV = { fid: fid, bus: 'x'.repeat(64), bewijs: 'y'.repeat(20) };
  MP = { room: 'r', seat: 's', host: true, myColor: null, gameNo: 0, open: false, weg: false, ws: null };
  await friendPoll();
  for (i = 0; i < 30; i++) await null;
  fire(__els.invJa, 'click');
  for (i = 0; i < 30; i++) await null;
  await tikje();
  ok('uitnodiging: ja = eigen uitnodiging weg, wij zijn gast in zijn kamer',
    INV === null && !!MP && MP.host === false && MP.viaFriend === fid);
  mpStop(); MP = null;
  closeModal();
  /* rol a laat de eigen uitnodiging staan en negeert de gekruiste */
  seenInv = [];
  setFriend(fid, Object.assign({}, P.friends[fid], { host: true }));
  INV = { fid: fid, bus: 'x'.repeat(64), bewijs: 'y'.repeat(20) };
  MP = { room: 'r', seat: 's', host: true, myColor: null, gameNo: 0, open: false, weg: false, ws: null };
  await friendPoll();
  for (i = 0; i < 30; i++) await null;
  ok('uitnodiging: gekruist, rol a wacht op de ander', INV !== null && __els.overlay.classList.contains('hidden') && seenInv.length === 0);
  INV = null; MP = null;
  setFriend(fid, Object.assign({}, P.friends[fid], { host: false }));
  clearTimeout(friendPollTimer);
  /* terug naar onze kant: intrekken wist het briefje */
  setFriend(fid, Object.assign({}, P.friends[fid], { host: true }));
  INV = mijnInv;
  await inviteClear();
  for (i = 0; i < 20; i++) await null;
  ok('uitnodiging: intrekken wist de bus', Object.keys(__server.buses).length === 0 && INV === null);
  /* een bus-briefje van een vreemde (fout bewijs) komt er niet in */
  var r400 = await fetch(SYNC_URL + '/v1/bus', { method: 'POST', headers: {}, body: JSON.stringify({ bus: theirBus.bus, bewijs: 'ander-bewijs-1234567890', blob: 'x' }) });
  ok('uitnodiging: zonder het juiste bewijs weigert de server', r400.status === 400);

  /* de rest van de bus-semantiek uit bus.go: een briefje blijft tien minuten
     liggen, een te groot briefje mag niet, meer dan 64 bussen tegelijk
     opvragen ook niet, en vol is vol */
  INV = null; MP = null; session = null;
  setFriend(fid, Object.assign({}, P.friends[fid], { host: false })); /* onze eigen bus is rol b */
  var mijnBus = await busFor(P.friends[fid], myRole(P.friends[fid]));
  var briefje = b64url(await sealJSON(P.friends[fid].k, 'uitnodiging',
    { id: 'oudbriefje', room: 'kamer-oud-12345', seat: 'stoel-oud-12345', naam: 'Mila', ts: Date.now() }));
  await fetch(SYNC_URL + '/v1/bus', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bus: mijnBus.bus, bewijs: mijnBus.bewijs, blob: briefje }) });
  for (i = 0; i < 20; i++) await null;
  __server.klok += BUS_TTL + 60000;
  seenInv = [];
  await friendPoll();
  for (i = 0; i < 30; i++) await null;
  ok('bus: een briefje ouder dan tien minuten is verlopen en komt niet meer omhoog',
    __els.overlay.classList.contains('hidden') && Object.keys(__server.buses).length === 0 && seenInv.length === 0);
  __server.klok = 0;
  clearTimeout(friendPollTimer);
  var rGroot = await fetch(SYNC_URL + '/v1/bus', { method: 'POST', headers: {},
    body: JSON.stringify({ bus: mijnBus.bus, bewijs: mijnBus.bewijs, blob: 'x'.repeat(MAX_BUS_BLOB + 1) }) });
  ok('bus: een te groot briefje weigert de server', rGroot.status === 400 && Object.keys(__server.buses).length === 0);
  var teveel = [];
  for (i = 0; i < MAX_BUS_CHECK + 1; i++) teveel.push(i.toString(16).padStart(64, '0'));
  var rVeel = await fetch(SYNC_URL + '/v1/bus/check', { method: 'POST', headers: {}, body: JSON.stringify({ bussen: teveel }) });
  ok('bus: meer dan 64 bussen in een keer opvragen weigert de server', rVeel.status === 400);
  for (i = 0; i < MAX_BUSES; i++) __server.buses[i.toString(16).padStart(64, '0')] = { blob: 'x', tot: __busNu() + BUS_TTL };
  var rVol = await fetch(SYNC_URL + '/v1/bus', { method: 'POST', headers: {},
    body: JSON.stringify({ bus: mijnBus.bus, bewijs: mijnBus.bewijs, blob: briefje }) });
  ok('bus: vol is vol, een nieuwe bus komt er niet meer bij', rVol.status === 429 && !(mijnBus.bus in __server.buses));
  __server.buses[mijnBus.bus] = { blob: 'oud', tot: __busNu() + BUS_TTL };
  var rVerv = await fetch(SYNC_URL + '/v1/bus', { method: 'POST', headers: {},
    body: JSON.stringify({ bus: mijnBus.bus, bewijs: mijnBus.bewijs, blob: briefje }) });
  ok('bus: een bestaande bus mag ook bij een volle server vervangen worden',
    rVerv.status === 204 && __server.buses[mijnBus.bus].blob === briefje);
  __server.buses = {};

  /* de kamertabel uit room.go: hoe lang een kamer leeft, en wie plaatsmaakt
     als de tabel vol is (een kamer zonder iemand erin en ouder dan drie
     seconden, eerst een zonder potje, dan het langst stille potje; anders
     weigert de server) */
  var kamersVoor = __server.wsrooms, klokK = __server.klok, nuK = __busNu();
  __server.wsrooms = {};
  var nepKamer = function (id, potje, bezet, stil, leeftijd) {
    var rm = { seats: {}, order: [id + '-a', id + '-b'], joined: {},
      created: nuK - (leeftijd == null ? 60000 : leeftijd), touched: nuK - stil };
    rm.seats[id + '-a'] = bezet ? { readyState: 1 } : null;
    rm.seats[id + '-b'] = null;
    if (potje) { rm.joined[id + '-a'] = true; rm.joined[id + '-b'] = true; }
    __server.wsrooms[id] = rm;
  };
  /* rauwe verbindingen zoals de app ze opent, met de timers van nu */
  var rauw = function (kamer, stoel) {
    var ws = new WebSocket('wss://test.local/v1/room/ws');
    ws.ontvangen = [];
    ws.onopen = function () { ws.send(JSON.stringify({ room: kamer, seat: stoel })); };
    ws.onmessage = function (e) { ws.ontvangen.push(e.data); };
    ws.onclose = function (e) { ws.dicht = { code: e.code, reden: e.reason }; };
    drainTimers(50, 0);
    return ws;
  };
  var weg = function (ws) { ws.close(); drainTimers(50, 0); };
  nepKamer('verlopen', false, false, KAMER_STIL + 1000);
  var sV = rauw('verlopen', 'verlopen-a');
  ok('kamers: verlopen is verlopen, ook als er sindsdien geen kamer bij kwam',
    !!sV.dicht && sV.dicht.code === 1008 && sV.dicht.reden === 'onbekend' && sV.ontvangen.length === 0);

  __server.wsrooms = {};
  var k3 = __nieuweKamer(), h3 = rauw(k3.id, k3.host);
  __server.klok += 2 * 3600000 + 50 * 60000;
  __veegKamers();
  var na250 = k3.id in __server.wsrooms;
  __server.klok += 20 * 60000;
  __veegKamers();
  ok('kamers: zonder potje hoogstens 3 uur, ook met de host erin', na250 && !(k3.id in __server.wsrooms));
  weg(h3);
  __server.klok = klokK;

  __server.wsrooms = {};
  var k48 = __nieuweKamer(), h48 = rauw(k48.id, k48.host), g48 = rauw(k48.id, k48.gast);
  __server.klok += 47 * 3600000 + 50 * 60000;
  h48.send('{"t":"laat"}');
  drainTimers(50, 0);
  __veegKamers();
  var na4750 = k48.id in __server.wsrooms;
  __server.klok += 20 * 60000;
  __veegKamers();
  ok('kamers: een potje hoogstens 48 uur, ook met iemand erin', na4750 && !(k48.id in __server.wsrooms));
  h48.send('{"t":"na"}');
  drainTimers(50, 0);
  ok('kamers: een kamer die weg gaat sluit zijn verbindingen, zoals op de echte server: er komt niets meer door',
    g48.ontvangen.indexOf('{"t":"na"}') < 0 && !!g48.dicht && g48.dicht.code === 1008 && !!h48.dicht && h48.dicht.reden === 'onbekend');
  weg(h48);
  weg(g48);
  __server.klok = klokK;

  __server.wsrooms = {};
  var ks = __nieuweKamer(), hs = rauw(ks.id, ks.host);
  weg(rauw(ks.id, ks.gast));
  __server.klok += 13 * 3600000;
  weg(hs);
  __server.klok += 11 * 3600000 + 50 * 60000;
  __veegKamers();
  var na1150 = ks.id in __server.wsrooms;
  __server.klok += 20 * 60000;
  __veegKamers();
  ok('kamers: de 12 uur stil tellen vanaf het laatste vertrek', na1150 && !(ks.id in __server.wsrooms));
  __server.klok = klokK;

  __server.wsrooms = {};
  var nieuwBezet = async function () {
    var r = await fetch(SYNC_URL + '/v1/room', { method: 'POST', headers: {} });
    if (r.status === 200) {
      var k = __server.wsrooms[(await r.json()).room];
      k.seats[k.order[0]] = { readyState: 1 };
    }
    return r.status;
  };
  nepKamer('vers', false, false, 0, 0);
  nepKamer('wacht', true, true, 9000);
  nepKamer('oudPotje', true, false, 3000);
  nepKamer('leeg', false, false, 2000);
  nepKamer('jongPotje', true, false, 1000);
  for (var j = 0; Object.keys(__server.wsrooms).length < MAX_KAMERS; j++) nepKamer('vol' + j, false, true, 0);
  var stK1 = await nieuwBezet();
  ok('kamers: vol, dan wijkt eerst de kamer zonder potje, ook voor een ouder potje',
    stK1 === 200 && !('leeg' in __server.wsrooms) && ('oudPotje' in __server.wsrooms));
  var stK2 = await nieuwBezet();
  ok('kamers: daarna het potje dat het langst stil ligt, en een kamer van net blijft staan',
    stK2 === 200 && !('oudPotje' in __server.wsrooms) && ('jongPotje' in __server.wsrooms) && ('vers' in __server.wsrooms));
  var stK3 = await nieuwBezet();
  ok('kamers: een kamer waar iemand in zit wijkt nooit, ook de stilste niet',
    stK3 === 200 && !('jongPotje' in __server.wsrooms) && ('wacht' in __server.wsrooms));
  var stK4 = await nieuwBezet();
  ok('kamers: alleen nog bezette kamers en een kamer van net, dan weigert de server en blijft het bij de grens',
    stK4 === 429 && Object.keys(__server.wsrooms).length === MAX_KAMERS);
  __server.klok += 3000;
  var stK5 = await nieuwBezet();
  __server.klok -= 3000;
  ok('kamers: na drie seconden wijkt de kamer van net weer gewoon', stK5 === 200 && !('vers' in __server.wsrooms));
  /* de grens van precies drie seconden */
  __server.wsrooms = {};
  nuK = __busNu();
  nepKamer('grens', false, false, 0, 2999);
  for (j = 0; Object.keys(__server.wsrooms).length < MAX_KAMERS; j++) nepKamer('bezet' + j, false, true, 0);
  var stG1 = await nieuwBezet();
  __server.wsrooms.grens.created = nuK - 3000;
  var stG2 = await nieuwBezet();
  ok('kamers: een lege kamer van 2999 ms wijkt niet, een van precies 3000 ms wel',
    stG1 === 429 && stG2 === 200 && !('grens' in __server.wsrooms));
  nuK = __busNu();
  /* een speelcode-verzoek ruimt verlopen kamers op, zoals handlePair */
  __server.wsrooms = {};
  var pendingVoor = __server.pending;
  __server.pending = {};
  nepKamer('verlopenBijPaar', false, false, 16 * 60000);
  await fetch(SYNC_URL + '/v1/pair', { method: 'POST', headers: {},
    body: JSON.stringify({ mine: 'mijnwoordcode1', theirs: 'jouwwoordcode1' }) });
  ok('kamers: een speelcode-verzoek ruimt verlopen kamers op, zoals op de echte server',
    !('verlopenBijPaar' in __server.wsrooms));
  __server.pending = pendingVoor;
  __server.wsrooms = kamersVoor;
  /* koppelcodes uit server.go: vol is vol, ook voor een code die er al staat */
  var linksVoor = __server.links;
  __server.links = {};
  for (j = 0; j < MAX_LINKS; j++) __server.links['code-' + j] = { payload: 'x', tot: __busNu() + LINK_TTL };
  var rL = await fetch(SYNC_URL + '/v1/link', { method: 'POST', headers: {},
    body: JSON.stringify({ code: 'code-0', payload: 'nieuw' }) });
  ok('koppelcode: vol is vol, ook voor een code die er al staat', rL.status === 429 && __server.links['code-0'].payload === 'x');
  __server.links = linksVoor;

  /* potjesbussen uit bus.go: dertig dagen na het laatste schrijven, dezelfde
     bytes verlengen alleen, een volle tabel laat de langst niet geschreven
     bus wijken, en een herstart verliest ze en houdt de profielen */
  var tabellenVoor = { links: __server.links, wsrooms: __server.wsrooms, pending: __server.pending,
    buses: __server.buses, potjes: __server.potjes }, klokP = __server.klok;
  __server.potjes = {};
  var pBus = async function (naam) {
    var bewijs = 'potje-' + naam + '-0123456789abcdef';
    return { bewijs: bewijs, bus: await __sha256hex(bewijs) };
  };
  /* schrijft zoals een apparaat dat net las wat er staat */
  var pSchrijf = async function (b, blob, extra) {
    var oud = __server.potjes[b.bus], als = oud && oud.tot > __busNu() ? await __sha256hex(oud.blob) : '';
    var body = Object.assign({ bus: b.bus, bewijs: b.bewijs, blob: blob, als: als }, extra || {});
    return (await fetch(SYNC_URL + '/v1/potje', { method: 'POST', headers: {}, body: JSON.stringify(body) })).status;
  };
  var pLees = async function (ids) {
    return (await fetch(SYNC_URL + '/v1/bus/check', { method: 'POST', headers: {}, body: JSON.stringify({ bussen: ids }) })).json();
  };
  var pa = await pBus('a'), pb = await pBus('b');
  ok('potje: schrijven en lezen via de check, opnieuw schrijven vervangt',
    await pSchrijf(pa, 'zet-1') === 204 && (await pLees([pa.bus])).blobs[pa.bus] === 'zet-1' &&
    await pSchrijf(pa, 'zet-2') === 204 && (await pLees([pa.bus])).blobs[pa.bus] === 'zet-2');
  ok('potje: een ander veld, een verkeerd bewijs of meer dan 4096 tekens weigert de server, precies 4096 niet',
    await pSchrijf(pb, 'x', { naam: 'Fien' }) === 400 && await pSchrijf({ bus: pa.bus, bewijs: pb.bewijs }, 'x') === 400 &&
    await pSchrijf(pb, 'a'.repeat(4097)) === 400 && !(pb.bus in (await pLees([pb.bus])).blobs) &&
    await pSchrijf(pb, 'a'.repeat(4096)) === 204);
  var pRauw = async function (pad, tekst) {
    return (await fetch(SYNC_URL + pad, { method: 'POST', headers: {}, body: tekst })).status;
  };
  var eeVol = 'é'.repeat(2048), eeTeVeel = 'é'.repeat(2049);
  var pGetal = JSON.stringify({ bus: pb.bus, bewijs: pb.bewijs, blob: 42, als: '' });
  ok('potje en uitnodiging: de grens is 4096 bytes en niet 4096 tekens, en een blob is tekst',
    await pSchrijf(pb, eeTeVeel) === 400 && await pSchrijf(pb, eeVol) === 204 &&
    await pRauw('/v1/bus', JSON.stringify({ bus: pb.bus, bewijs: pb.bewijs, blob: eeTeVeel })) === 400 &&
    await pRauw('/v1/potje', pGetal) === 400 && await pRauw('/v1/bus', pGetal) === 400 &&
    (await pLees([pb.bus])).blobs[pb.bus] === eeVol);
  var pStaart = JSON.stringify({ bus: pb.bus, bewijs: pb.bewijs, blob: 'staart', als: await __sha256hex(eeVol) });
  ok('potje en uitnodiging: tekst na het json-object weigert de server, ook een losse }, witruimte niet',
    await pRauw('/v1/potje', pStaart + '}') === 400 && await pRauw('/v1/potje', pStaart + ']{"naam":"Fien"}') === 400 &&
    await pRauw('/v1/bus', pStaart + '}') === 400 && (await pLees([pb.bus])).blobs[pb.bus] === eeVol &&
    await pRauw('/v1/potje', pStaart + ' \n') === 204);
  var rKamer = await fetch(SYNC_URL + '/v1/room', { method: 'POST', headers: {}, body: 'geen json' });
  if (rKamer.status === 200) delete __server.wsrooms[(await rKamer.json()).room];
  ok('kamer: POST /v1/room leest geen body, dus een kapotte body maakt niets uit', rKamer.status === 200);

  /* zoals handlePotjePost: een schrijven noemt in als de versie die het las
     (sha256 van het briefje, of '' voor niets), en alleen de versie die er
     staat gaat door; anders 409 met wat er staat */
  var pAls = async function (b, blob, als) {
    var r = await fetch(SYNC_URL + '/v1/potje', { method: 'POST', headers: {},
      body: JSON.stringify({ bus: b.bus, bewijs: b.bewijs, blob: blob, als: als }) });
    return { status: r.status, blob: r.status === 409 ? (await r.json()).blob : undefined };
  };
  __server.potjes = {};
  var v0 = await __sha256hex('staat-0'), v1 = await __sha256hex('staat-1'), v2 = await __sha256hex('staat-2');
  var aC = [await pAls(pa, 'staat-1', v0), await pAls(pa, 'staat-1', ''), await pAls(pa, 'staat-2', ''),
    await pAls(pa, 'staat-2', v0), await pAls(pa, 'staat-2', v1)];
  ok('potje: alleen een schrijven met de versie die er staat gaat door, anders 409 met wat er staat',
    aC[0].status === 409 && aC[0].blob === '' && aC[1].status === 204 && aC[2].status === 409 && aC[2].blob === 'staat-1' &&
    aC[3].status === 409 && aC[3].blob === 'staat-1' && aC[4].status === 204 && (await pLees([pa.bus])).blobs[pa.bus] === 'staat-2');
  var aW = [await pAls(pa, '', v2), await pAls(pa, '', ''), await pAls(pa, '', v1)];
  ok('potje: een leeg briefje weigert de server, ook met de goede versie, en de staat blijft',
    aW.every(function (a) { return a.status === 400; }) && (await pLees([pa.bus])).blobs[pa.bus] === 'staat-2');
  await pAls(pa, 'staat-0', v2);
  var duo = await Promise.all([pAls(pa, 'staat-x', v0), pAls(pa, 'staat-y', v0)]);
  var duoWint = duo[0].status === 204 ? 'staat-x' : 'staat-y';
  ok('potje: twee schrijvers op een versie, precies een gaat door en de ander krijgt wat die schreef',
    duo.filter(function (a) { return a.status === 204; }).length === 1 &&
    duo.some(function (a) { return a.status === 409 && a.blob === duoWint; }) && (await pLees([pa.bus])).blobs[pa.bus] === duoWint);
  await pAls(pb, 'staat-b', '');
  var zonderAls = function (extra) { return JSON.stringify(Object.assign({ bus: pb.bus, bewijs: pb.bewijs, blob: 'z' }, extra)); };
  var aZ = [await pRauw('/v1/potje', zonderAls({})), await pRauw('/v1/potje', zonderAls({ als: null })),
    await pRauw('/v1/potje', zonderAls({ als: 'staat-b' })),
    await pRauw('/v1/potje', zonderAls({ als: (await __sha256hex('staat-b')).toUpperCase() }))];
  ok('potje: zonder als, of met een als die geen versie is, weigert de server',
    aZ.every(function (st) { return st === 400; }) && (await pLees([pb.bus])).blobs[pb.bus] === 'staat-b');
  __server.potjes = {};
  for (j = 0; j < 1024; j++) __server.potjes['f' + j.toString(16).padStart(63, '0')] = { blob: 'x', tot: __busNu() + POTJE_TTL + j };
  var aVol = await pAls(pa, 'x', await __sha256hex('x'));
  ok('potje: een geweigerd schrijven bij een volle tabel duwt niemand weg',
    aVol.status === 409 && Object.keys(__server.potjes).length === 1024 && ('f' + '0'.repeat(63)) in __server.potjes);
  var echtNuP = Date.now, vastNuP = Date.now();
  Date.now = function () { return vastNuP; };
  try {
    var b0 = __busNu(), lN0 = await pLees([]);
    __server.klok += 90500;
    var lN1 = await pLees([pa.bus]);
    __server.klok -= 90500;
    ok('bus check: nu is de klok van de server in hele seconden, ook bij een lege vraag',
      lN0.nu === Math.floor(b0 / 1000) && lN1.nu === Math.floor((b0 + 90500) / 1000));
  } finally { Date.now = echtNuP; }
  ok('bus check: het antwoord heeft alleen blobs en nu', Object.keys(await pLees([pa.bus])).sort().join(',') === 'blobs,nu');

  __server.potjes = {};
  await pSchrijf(pa, 'x');
  __server.klok += 30 * 24 * 3600000 - 1000;
  var pNa29 = pa.bus in (await pLees([pa.bus])).blobs;
  __server.klok += 1000;
  ok('potje: dertig dagen na het laatste schrijven weg, ook als hij gelezen werd',
    pNa29 && !(pa.bus in (await pLees([pa.bus])).blobs));
  __server.klok = klokP;
  __server.potjes = {};
  await pSchrijf(pa, 'x');
  __server.klok += 20 * 24 * 3600000;
  await pSchrijf(pa, 'x');
  __server.klok += 30 * 24 * 3600000 - 1000;
  var pNa49 = pa.bus in (await pLees([pa.bus])).blobs;
  __server.klok += 1000;
  ok('potje: elk schrijven verlengt, ook met dezelfde bytes', pNa49 && !(pa.bus in (await pLees([pa.bus])).blobs));
  __server.klok = klokP;

  __server.potjes = {};
  await pSchrijf(pa, 'zet-1');
  /* geen check tussendoor: die veegt ook, en verbergt dan een schrijven dat niet veegt */
  __server.klok += 30 * 24 * 3600000 + 3600000;
  var aVerlopen = await pAls(pa, 'zet-2', await __sha256hex('zet-1'));
  ok('potje: verlopen, dan telt de oude versie niet meer: 409 met een leeg briefje',
    aVerlopen.status === 409 && aVerlopen.blob === '' && (await pAls(pa, 'zet-2', '')).status === 204);
  __server.klok = klokP;

  __server.potjes = {};
  var pVol = [];
  for (j = 0; j < 1024; j++) {
    pVol.push(await pBus('v' + j));
    await pSchrijf(pVol[j], 'x');
    __server.klok += 1000;
  }
  var pNieuw = await pSchrijf(await pBus('nieuw'), 'x');
  var pN1 = Object.keys(__server.potjes).length, pBlijft0 = pVol[0].bus in __server.potjes;
  __server.klok += 1000;
  var pHerschrijf = await pSchrijf(pVol[500], 'y');
  var pN2 = Object.keys(__server.potjes).length, pNog1 = pVol[1].bus in __server.potjes;
  ok('potje: vol, dan weigert een nieuwe bus met 429 en duwt niemand weg, en opnieuw schrijven mag',
    pNieuw === 429 && pHerschrijf === 204 && pN1 === 1024 && pBlijft0 && pN2 === 1024 && pNog1 &&
    (pVol[500].bus in __server.potjes));
  __server.klok = klokP;

  __server.potjes = {};
  __server.buses = {};
  for (j = 0; j < MAX_BUSES; j++) __server.buses[j.toString(16).padStart(64, '0')] = { blob: 'x', tot: __busNu() + BUS_TTL };
  ok('potje: een volle tabel met uitnodigingen houdt een potje niet tegen', await pSchrijf(pa, 'x') === 204);
  for (j = 1; j < 1023; j++) __server.potjes['f' + j.toString(16).padStart(63, '0')] = { blob: 'x', tot: __busNu() + POTJE_TTL };
  ok('potje: de uitnodigingen tellen niet mee voor de 1024 potjesbussen',
    await pSchrijf(pb, 'x') === 204 && Object.keys(__server.potjes).length === 1024 && (pa.bus in __server.potjes));

  __server.links = { 'een-code': { payload: 'x', tot: __busNu() + LINK_TTL } };
  __server.wsrooms = {};
  __server.pending = { 'a|b': { dirA: 'a' } };
  __server.profiles.herstartproef = { secret: 'geheim', blob: new Uint8Array([1, 2, 3]) };
  var kH = __nieuweKamer(), wsH = new WebSocket('wss://test.local/v1/room/ws'), wsHDicht = null;
  wsH.onopen = function () { wsH.send(JSON.stringify({ room: kH.id, seat: kH.host })); };
  wsH.onclose = function (e) { wsHDicht = e.code; };
  drainTimers(50, 0);
  __herstartServer();
  drainTimers(50, 0);
  ok('potje: een herstart houdt de potjes en de profielen, verliest uitnodigingen, codes, kamers en paren en breekt open lijnen',
    (await pLees([pa.bus])).blobs[pa.bus] === 'x' && Object.keys(__server.buses).length === 0 &&
    Object.keys(__server.links).length === 0 && Object.keys(__server.wsrooms).length === 0 &&
    Object.keys(__server.pending).length === 0 && wsHDicht === 1006 && !!__server.profiles.herstartproef);
  __potjesKwijt();
  ok('potje: zijn de potjes kwijt, dan staat er niets meer en blijven de profielen',
    !(pa.bus in (await pLees([pa.bus])).blobs) && !!__server.profiles.herstartproef && await pSchrijf(pa, 'terug') === 204);
  __server.klok = klokP;
  delete __server.profiles.herstartproef;
  __server.links = tabellenVoor.links;
  __server.wsrooms = tabellenVoor.wsrooms;
  __server.pending = tabellenVoor.pending;
  __server.buses = tabellenVoor.buses;
  __server.potjes = tabellenVoor.potjes;

  /* wie zelf op iemand wacht moet een uitnodiging van een ander nog steeds
     te zien krijgen: met twee vermeldingen van hetzelfde kind (een kapotte
     en een goede) bleven anders allebei de kanten eeuwig wachten */
  seenInv = [];
  INV = null; MP = null; session = null;
  closeModal();
  setFriend(fid2, { k: mK2, naam: 'Bo', host: false, weg: false, since: Date.now() });
  await inviteFriend(fid);
  for (i = 0; i < 30; i++) await null;
  ok('twee kanten: wij wachten op Mila',
    !!INV && INV.fid === fid && __els.modalBox.innerHTML.indexOf('Wachten op Mila') >= 0);
  var busBo = await busFor(P.friends[fid2], myRole(P.friends[fid2]));
  var kamerBo = __nieuweKamer();
  var briefBo = b64url(await sealJSON(mK2, 'uitnodiging',
    { id: 'bobriefje', room: kamerBo.id, seat: kamerBo.gast, naam: 'Bo', ts: Date.now() }));
  await fetch(SYNC_URL + '/v1/bus', { method: 'POST', headers: {},
    body: JSON.stringify({ bus: busBo.bus, bewijs: busBo.bewijs, blob: briefBo }) });
  for (i = 0; i < 20; i++) await null;
  await friendPoll();
  for (i = 0; i < 30; i++) await null;
  ok('twee kanten: de uitnodiging van Bo komt langs ons eigen wachtscherm heen',
    __els.modalBox.innerHTML.indexOf('Bo wil een potje spelen') >= 0 && !!INV && INV.fid === fid);
  await nuNiet();
  ok('twee kanten: nu niet = ons wachtscherm terug en onze uitnodiging staat nog',
    !!INV && INV.fid === fid && __els.modalBox.innerHTML.indexOf('Wachten op Mila') >= 0);
  /* een tweede briefje van Bo staat op het scherm als onze eigen uitnodiging
     verloopt: dat briefje is al als gezien gemerkt en komt niet terug, dus de
     melding mag het niet van het scherm vegen */
  var briefBo2 = b64url(await sealJSON(mK2, 'uitnodiging',
    { id: 'bobriefje2', room: kamerBo.id, seat: kamerBo.gast, naam: 'Bo', ts: Date.now() }));
  await fetch(SYNC_URL + '/v1/bus', { method: 'POST', headers: {},
    body: JSON.stringify({ bus: busBo.bus, bewijs: busBo.bewijs, blob: briefBo2 }) });
  for (i = 0; i < 20; i++) await null;
  await friendPoll();
  for (i = 0; i < 30; i++) await null;
  ok('twee kanten: Bo vraagt het nog eens', __els.modalBox.innerHTML.indexOf('Bo wil een potje spelen') >= 0);
  /* na tien minuten is het briefje uit de bus en houdt het wachten op */
  drainTimers(400, INVITE_TTL + 60000);
  for (i = 0; i < 30; i++) await null;
  ok('twee kanten: onze uitnodiging verloopt, maar de vraag van Bo blijft staan',
    INV === null && MP === null && __els.modalBox.innerHTML.indexOf('Bo wil een potje spelen') >= 0 &&
    modalQueue.length === 1);
  await nuNiet();
  for (i = 0; i < 20; i++) await null;
  ok('twee kanten: een verlopen uitnodiging stopt met wachten en zegt het',
    INV === null && MP === null && __els.modalBox.innerHTML.indexOf('is er nu niet') >= 0 && __els.modalBox.innerHTML.indexOf('Daag ') >= 0);
  fire(__els.meldOk, 'click');
  for (i = 0; i < 20; i++) await null;

  /* zegt het kind ja op zo'n blijvende vraag, dan hoort de melding over de
     verlopen uitnodiging niet alsnog boven het verbinden te komen */
  await inviteFriend(fid);
  for (i = 0; i < 30; i++) await null;
  var briefBo3 = b64url(await sealJSON(mK2, 'uitnodiging',
    { id: 'bobriefje3', room: kamerBo.id, seat: kamerBo.gast, naam: 'Bo', ts: Date.now() }));
  await fetch(SYNC_URL + '/v1/bus', { method: 'POST', headers: {},
    body: JSON.stringify({ bus: busBo.bus, bewijs: busBo.bewijs, blob: briefBo3 }) });
  for (i = 0; i < 20; i++) await null;
  await friendPoll();
  for (i = 0; i < 30; i++) await null;
  drainTimers(400, INVITE_TTL + 60000);
  for (i = 0; i < 30; i++) await null;
  ok('twee kanten: ook nu blijft de vraag van Bo staan',
    INV === null && MP === null && __els.modalBox.innerHTML.indexOf('Bo wil een potje spelen') >= 0);
  fire(__els.invJa, 'click');
  for (i = 0; i < 30; i++) await null;
  ok('twee kanten: ja op Bo = verbinden met Bo, zonder oude melding ertussen',
    !!MP && MP.room === kamerBo.id && MP.viaFriend === fid2 && modalQueue.length === 0 &&
    __els.modalBox.innerHTML.indexOf('Verbinden') >= 0);
  mpStop();
  closeModal();
  for (i = 0; i < 20; i++) await null;

  /* ja zeggen op Bo terwijl onze eigen uitnodiging aan Mila nog naar de
     server onderweg is: die eigen uitnodiging vervalt dan, en overschrijft
     niet het potje met Bo */
  var briefBo4 = b64url(await sealJSON(mK2, 'uitnodiging',
    { id: 'bobriefje4', room: kamerBo.id, seat: kamerBo.gast, naam: 'Bo', ts: Date.now() }));
  await fetch(SYNC_URL + '/v1/bus', { method: 'POST', headers: {},
    body: JSON.stringify({ bus: busBo.bus, bewijs: busBo.bewijs, blob: briefBo4 }) });
  for (i = 0; i < 20; i++) await null;
  await friendPoll();
  for (i = 0; i < 30; i++) await null;
  var busMila = await busFor(P.friends[fid], theirRole(P.friends[fid]));
  var pInv = inviteFriend(fid);
  fire(__els.invJa, 'click');
  await pInv;
  for (i = 0; i < 30; i++) await null;
  ok('twee kanten: ja op Bo terwijl de eigen uitnodiging nog onderweg is = potje met Bo',
    !!MP && MP.room === kamerBo.id && INV === null && modalQueue.length === 0 &&
    !(busMila.bus in __server.buses));
  mpStop();
  closeModal();
  for (i = 0; i < 20; i++) await null;
  setFriend(fid2, Object.assign({}, P.friends[fid2], { weg: true }));
  __server.buses = {};

  /* een uitnodiging aannemen van een kamer waar niemand (meer) zit - zijn app
     ging dicht - laat "Verbinden…" niet eeuwig draaien */
  seenInv = [];
  INV = null; MP = null; session = null;
  closeModal();
  var stil = __nieuweKamer();
  var stilBrief = b64url(await sealJSON(P.friends[fid].k, 'uitnodiging',
    { id: 'stilbriefje', room: stil.id, seat: stil.gast, naam: 'Mila', ts: Date.now() }));
  await fetch(SYNC_URL + '/v1/bus', { method: 'POST', headers: {},
    body: JSON.stringify({ bus: mijnBus.bus, bewijs: mijnBus.bewijs, blob: stilBrief }) });
  for (i = 0; i < 20; i++) await null;
  await friendPoll();
  for (i = 0; i < 30; i++) await null;
  ok('stille kamer: de vraag komt gewoon op het scherm', __els.modalBox.innerHTML.indexOf('wil een potje spelen') >= 0);
  fire(__els.invJa, 'click');
  for (i = 0; i < 30; i++) await null;
  drainTimers();
  ok('stille kamer: eerst verbinden', !!MP && MP.host === false &&
    __els.modalBox.innerHTML.indexOf('Verbinden') >= 0);
  drainTimers(400, MAATJE_WACHT + 5000);
  for (i = 0; i < 30; i++) await null;
  ok('stille kamer: daarna een eerlijke melding in plaats van eeuwig wachten',
    MP === null && __els.modalBox.innerHTML.indexOf('is er nu even niet') >= 0);
  fire(__els.meldOk, 'click');
  for (i = 0; i < 20; i++) await null;
  __server.buses = {};
  setFriend(fid, Object.assign({}, P.friends[fid], { host: true }));

  /* weghalen: tombstone in de CRDT, lijst leeg. De lijst wordt bij elk bezoek
     opnieuw getekend, dus een tik mag maar een keer aankomen */
  showHomeTab('vrienden');
  showHomeTab('spelen');
  showHomeTab('vrienden');
  renderFriends();
  fire(__els.friendList, 'click', { target: { dataset: { meer: fid } } });
  fire(__els.vrWeg, 'click');
  ok('vriend: weghalen vraagt eerst, en na vier keer tekenen nog steeds maar een keer',
    __els.modalBox.innerHTML.indexOf('Mila weghalen') >= 0 && modalQueue.length === 0);
  fire(__els.rmVrJa, 'click');
  ok('vriend: weg = tombstone, lijst leeg', P.friends[fid].weg === true && DOC.friends[fid].weg === true &&
    __els.friendList.innerHTML.indexOf('Nog geen vrienden') >= 0);
  /* normDoc en merge: geldige vrienden blijven, onzin gaat weg, nieuwste wint */
  ok('vriend: normDoc saneert', (function () {
    var d = JSON.parse(JSON.stringify(DOC));
    d.friends['rare id!'] = { k: mK, naam: 'x', t: 1 };
    d.friends.goedid12 = { k: 'kort', naam: 'x', t: 1 };
    d.friends.goedid13 = { k: mK, naam: '<b>Mila</b>', t: Date.now(), host: true };
    var n = normDoc(d);
    return !n.friends['rare id!'] && !n.friends.goedid12 && n.friends.goedid13 && n.friends.goedid13.naam === 'bMila/b' &&
      n.friends.goedid13.weg === false;
  })());
  ok('vriend: merge kiest de nieuwste', (function () {
    var a = normDoc(JSON.parse(JSON.stringify(DOC))), b = normDoc(JSON.parse(JSON.stringify(DOC)));
    b.friends[fid] = Object.assign({}, b.friends[fid], { weg: false, t: b.friends[fid].t + 1000 });
    return mergeDoc(a, b).friends[fid].weg === false && mergeDoc(b, a).friends[fid].weg === false;
  })());

  /* tegen Turbo: opgeven vraagt, weglopen is opgeven, remise alleen bij een echt gelijke stand */
  startGame(11);
  drainTimers();
  ok('[2.3] turbo: de hulpjes staan onder het bord, opgeven en remise achter ⋯',
    !!actionBtns.cloudBtn && !!actionBtns.tip && !!actionBtns.undo && !actionBtns.resignBtn && !actionBtns.drawBtn);
  offerDraw();
  ok('turbo: remise meteen aan het begin wordt afgewimpeld', session.over !== true &&
    __els.bubble.innerHTML.indexOf('net begonnen') >= 0);
  fire(__els.backBtn, 'click');
  /* de melding van Pauze komt thuis na een eventueel venster voor een level of trofee */
  drainTimers();
  ok('[1.1] turbo: Pauze voor de eerste zet vraagt niets, bewaart niets en zegt dat het potje nog niet begonnen was',
    session === null && __els.overlay.classList.contains('hidden') && leesPotje() === null &&
    document.getElementById('toast').textContent.indexOf('nog niet begonnen') >= 0);
  startGame(11);
  drainTimers();
  ok('[1.1] turbo: daarna begint een nieuw potje zonder vraag', session !== null && session.over !== true &&
    __els.overlay.classList.contains('hidden'));
  var gpT = P.c.gamesPlayed, xpT = P.xp;
  fire(__els.meerBtn, 'click');
  fire(document.getElementById('meerOpgeven'), 'click');
  fire(__els.rsJa, 'click');
  drainTimers();
  ok('turbo: opgeven aan het begin = Turbo wint, telt niet, geen XP', session.over === true &&
    P.c.gamesPlayed === gpT && P.xp === xpT && __els.eindkaart.innerHTML.indexOf('Je gaf op') >= 0);
  closeModal();
  /* na twintig zetten telt opgeven wel als gespeeld potje (en betaalt de troost-XP) */
  startGame(11);
  drainTimers();
  session.S = parseFEN('4k3/8/8/8/8/8/8/4K2R w - - 0 1');
  for (var pl = 0; pl < 20; pl++) session.S.hist.push({ m: { from: 0, to: 0 }, cap: null });
  gpT = P.c.gamesPlayed; xpT = P.xp;
  var potjesT = wkGet(curWeek(), 'potjes2');
  resignNow();
  drainTimers();
  ok('turbo: opgeven na twintig zetten telt wel', P.c.gamesPlayed === gpT + 1 && P.xp - xpT === 15 &&
    wkGet(curWeek(), 'potjes2') === potjesT + 1);
  closeModal();
  /* remise: Turbo zegt nee als hij beter staat, ja bij gelijk na twintig zetten */
  startGame(11);
  drainTimers();
  session.S = parseFEN('4k3/8/8/8/8/8/8/4K2R w - - 0 1');
  for (pl = 0; pl < 20; pl++) session.S.hist.push({ m: { from: 0, to: 0 }, cap: null });
  BD.mode = 'move';
  offerDraw();
  ok('turbo: remise geweigerd als jij beter staat', session.over !== true && __els.bubble.innerHTML.indexOf('jij staat beter') >= 0);
  session.S = parseFEN('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
  for (pl = 0; pl < 20; pl++) session.S.hist.push({ m: { from: 0, to: 0 }, cap: null });
  session.drawAsked = null;
  xpT = P.xp;
  offerDraw();
  drainTimers();
  ok('turbo: remise aangenomen bij gelijke stand', session.over === true && P.xp - xpT === 30 &&
    __els.eindkaart.innerHTML.indexOf('Remise afgesproken') >= 0);
  closeModal();
  goHome();
  ok('offline: na afloop gaat ← Home gewoon naar huis', session === null && __els.overlay.classList.contains('hidden'));

  await orakelZelftest();
  await orakelFlow();
  await orakelVerhuisFlow(toRGBA);
  await orakelFlow5();
  await orakelFlow6();
  await orakelDraak();
  await orakelVersies();
  print('\norakel: ' + ORAKEL.nogNiet + ' nog niet gebouwd, ' + ORAKEL.gebouwd + ' gebouwd');
  print(fails === 0 ? '\nALL FLOW TESTS PASSED' : '\n' + fails + ' FLOW FAILURES');
})().catch(function (e) { print('ASYNC EXCEPTION: ' + e + '\n' + (e && e.stack)); print('\nFLOW SUITE ABORTED'); });
