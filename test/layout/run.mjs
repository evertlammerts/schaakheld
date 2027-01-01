#!/usr/bin/env node
/* Layoutcontroles in een echte browser-engine (WebKit via playwright-cli), voor
   wat op schermmaten hangt. De DOM-shim van de flowtests
   heeft geen opmaak; hier staan de rechthoeken echt op een scherm.

   Draaien: node test/layout/run.mjs   (./test.sh doet dat als playwright-cli er is)
   Het bouwsel in de repo-root wordt geserveerd met tools/dev.sh op poort 8719,
   of op LAYOUT_POORT, zodat twee bomen tegelijk kunnen draaien; DEV_SH wijst
   desgewenst een ander dev.sh aan. De sessie heet fd-layout-<poort>.

   De gevallen draaien verdeeld over vier browsers tegelijk (LAYOUT_DELEN, 1 is
   achter elkaar): elk deel heeft een eigen server en sessie, op de poort plus
   100, 200 en 300. Elk geval zet zijn eigen opslag klaar, dus de volgorde doet
   er niet toe.

   Zoals in de flowsuite staat een regel die nog niet gebouwd is als nogNiet:
   zijn controles moeten falen; slagen ze, dan faalt de suite. Een geval
   waarop de browser geen antwoord geeft, faalt altijd: dan is niets gemeten. */
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const POORT = Number(process.env.LAYOUT_POORT || 8719);
const URL = 'http://127.0.0.1:' + POORT + '/';
const DEV = process.env.DEV_SH || path.join(ROOT, 'tools', 'dev.sh');
const SESSIE = 'fd-layout-' + POORT;
/* desgewenst: alleen de regels die hierop passen, en een map voor foto's van de schermen die een geval meet */
const ALLEEN = process.env.LAYOUT_ALLEEN ? new RegExp(process.env.LAYOUT_ALLEEN) : null, FOTOS = process.env.LAYOUT_FOTOS || '';
/* LAYOUT_DEEL=i/n is het deel dat dit proces draait; zonder verdeelt het de gevallen zelf over LAYOUT_DELEN processen */
const DEEL = /^(\d+)\/(\d+)$/.exec(process.env.LAYOUT_DEEL || ''), DELEN = Math.max(1, Number(process.env.LAYOUT_DELEN || 4) || 1);

/* een kind met een naam en verder niets: geen naamvraag, geen weekkaart */
const DOC = JSON.stringify({ v: 2, epoch: 0, cnt: {}, set: { badges: {} }, lww: { name: { v: 'Mees', t: 1 } },
  max: { best: 0, goal: {} }, friends: {}, loc: {} });

/* Regelnummers die gebouwd zijn: hun controles zijn gewone controles. Een
   regel bouwen = zijn nummer hier toevoegen, in dezelfde commit. */
const GEBOUWD = new Set(['1.8', '1.13', '1.14', '2.1', '2.2', '2.3', '2.4', '2.5', '2.6', '2.9', '2.10', '3.3', '3.4', '3.5', '3.11', '3.12', '4.5', '4.7', '4.8', '4.12', '5.5', '5.6', '5.11', '6.3', '6.4', '6.5', '6.8', '6.9', '7.0.2', '7.3.9', '7.4.10', '7.4.11', '7.5.4', '7.7.12', '7.8.10', '7.9.5', '7.9.6', '7.9.8', '7.11.12', '7.12.7', '7.13.14', '7.14.16', '7.14.17', '7.16.1', '7.16.14', '8.13', '9.8', '9.9', 'V2', 'V9', 'V10', 'V11', 'V12']);

/* het oordeel over een controle: wat nog niet gebouwd is moet falen */
function oordeel(regel, fouten, gebouwd) {
  const nr = (regel.match(/^\[([\dV.]+)\]/) || [])[1];
  if (gebouwd.has(nr)) return fouten.length ? 'FAIL' : 'PASS';
  return fouten.length ? 'NOG NIET GEBOUWD' : 'FAIL';
}

/* elke schermmaat waarop de app moet werken, zoals een kind hem ziet (met en zonder browserbalken): alles behalve de telefoon dwars */
const MATEN = [[360, 640], [375, 647], [375, 553], [390, 667], [402, 700], [360, 708], [390, 844], [402, 874],
  [768, 1004], [768, 904], [1024, 748], [1024, 648], [1024, 1346], [1024, 1246], [1366, 1004], [1366, 904],
  [834, 1170], [834, 1070], [1194, 810], [1194, 710], [1280, 720], [1280, 630], [1440, 900]];
const KLEIN = [[360, 640], [375, 553]];

function pw(...args) {
  return spawnSync('playwright-cli', ['-s=' + SESSIE, ...args], { cwd: ROOT, encoding: 'utf8', timeout: 120000 });
}

/* Helpers die in elke paginafunctie staan. Een kind tikt: de knoppen op wat
   er staat, het bord op zijn velden. */
const HELPERS = `
  const URL = ${JSON.stringify(URL)}, DOC = ${JSON.stringify(DOC)};
  const fouten = {};
  const check = (naam, wat, c) => { (fouten[naam] = fouten[naam] || []); if (!c) fouten[naam].push(wat); };
  const vers = async (W, H, extra) => {
    await page.setViewportSize({ width: W, height: H });
    /* de testbrowser maakt geen geluid, ook niet bij een profiel dat geluid aan heeft */
    await page.addInitScript(() => { window.AudioContext = undefined; window.webkitAudioContext = undefined; });
    await page.goto(URL);
    /* de pagina die nu nog draait, is van het vorige geval en gaat zo weg: wat zij daarna nog wil bewaren, komt niet meer
       in de opslag, anders lekt het vorige geval in dit geval */
    await page.evaluate(([d, x]) => { localStorage.clear(); localStorage.setItem('schaakheld1', d);
      for (const k in x) localStorage.setItem(k, x[k]);
      window.__zet = Storage.prototype.setItem.bind(localStorage);
      Storage.prototype.setItem = Storage.prototype.removeItem = Storage.prototype.clear = function () {}; }, [DOC, extra || {}]);
    /* de staten van een paar verzegeld zoals een apparaat ze bewaart, met de functies van de app op de pagina */
    await page.evaluate(async () => {
      const t = localStorage.getItem('schaakheld-paar');
      if (!t) return;
      const paren = JSON.parse(t), vrienden = JSON.parse(localStorage.getItem('schaakheld1')).friends || {};
      for (const fid in paren) {
        const p = paren[fid];
        if (!p.staat || p.blob || !vrienden[fid]) continue;
        p.blob = await staatNaarBlob(vrienden[fid].k, p.staat);
        p.versie = await versieVan(p.blob);
      }
      window.__zet('schaakheld-paar', JSON.stringify(paren));
    });
    await page.reload();
    await page.waitForTimeout(300);
    /* een browser zet na herladen de pagina terug op de hoogte waar het vorige geval haar liet; elk geval begint bovenaan */
    await page.evaluate(() => window.scrollTo(0, 0));
  };
  const rect = (sel) => page.evaluate(s => { const e = document.querySelector(s);
    if (!e || !e.getClientRects().length) return null;
    const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height }; }, sel);
  const binnen = (r, W, H) => !!r && r.w > 0 && r.top >= -0.5 && r.left >= -0.5 && r.bottom <= H + 0.5 && r.right <= W + 0.5;
  const gelijk = (a, b) => !!a && !!b && ['top', 'left', 'w', 'h'].every(k => Math.abs(a[k] - b[k]) < 0.5);
  const klik = async (...sels) => {
    for (const s of sels) { const l = page.locator(s).first();
      if (await l.count() && await l.isVisible()) { await l.click({ timeout: 3000 }); return true; } }
    return false;
  };
  const klikTekst = async (t) => { const l = page.getByRole('button', { name: t }).first();
    if (await l.count()) { await l.click({ timeout: 3000 }); return true; } return false; };
  const veld = (a) => page.evaluate(a => { const f = 'abcdefgh'.indexOf(a[0]), r = +a[1] - 1;
    document.getElementById('board').children[(7 - r) * 8 + f].click(); }, a);
  const zet = async (k) => { await veld(k.slice(0, 2)); await veld(k.slice(2, 4)); await page.waitForTimeout(700); };
  const startPotje = async () => { await klik('#spelTurbo', '.mode-card[data-mode="game"]'); await page.waitForTimeout(200);
    await klik('[data-lvl="1"]'); await klik('#kiesGo'); await page.waitForTimeout(500); };
  const startOefening = async (k) => { await klik('#oefen-' + k, '.mode-card[data-mode="' + k + '"]'); await page.waitForTimeout(1200); };
  /* Turbo vraagt pas bij een zet die ertoe doet, vanaf zijn vijfde zet: in dit
     bewaarde potje speelt wit 5.Pxe5, en Turbo's d6xe5 krijgt de voorspelvraag; het blunderalarm
     staat uit, anders houdt dat 5.Pxe5 eerst tegen */
  const potjeVoorVraag = async (W, H) => {
    const zonderAlarm = JSON.parse(DOC);
    zonderAlarm.lww.guard = { v: false, t: 1 };
    await vers(W, H, { schaakheld1: JSON.stringify(zonderAlarm), 'schaakheld-potje': JSON.stringify({ v: 1, level: 2, moves: ['e2e4', 'e7e5', 'g1f3', 'g8f6', 'f1c4', 'f8c5', 'd2d3', 'd7d6'],
      tips: 3, drawAsked: null, started: Date.now() - 600000, updated: Date.now() - 60000 }) });
    await klik('#verderKaart'); await page.waitForTimeout(500);
  };
  const foto = async (naam) => { if (${JSON.stringify(FOTOS)}) await page.screenshot({ path: ${JSON.stringify(FOTOS)} + '/' + naam + '.png' }); };
  const pagina = () => page.evaluate(() => ({ sh: document.documentElement.scrollHeight, sw: document.documentElement.scrollWidth,
    H: innerHeight, W: innerWidth }));
  const laatsteOnder = () => page.evaluate(() => { const o = document.getElementById('onder'); if (!o) return null;
    const bs = [...o.querySelectorAll('button')].filter(b => b.getClientRects().length); const b = bs[bs.length - 1];
    if (!b) return null; const r = b.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height }; });
`;

/* elk geval: een maat, een paginafunctie, en de regels die het meet */
const GEVALLEN = [];

for (const [W, H] of KLEIN) {
  GEVALLEN.push({ regels: ['[1.13] ' + W + 'x' + H + ': het weekdoelvenster met "Potjes met een vriend": bij elk aantal staat "Dat is mijn doel!" in beeld en is hij te tikken zonder te scrollen, en elke keuze erboven is met scrollen te bereiken'],
    code: `
      const n = '[1.13] ${W}x${H}: het weekdoelvenster met "Potjes met een vriend": bij elk aantal staat "Dat is mijn doel!" in beeld en is hij te tikken zonder te scrollen, en elke keuze erboven is met scrollen te bereiken';
      await vers(${W}, ${H});
      await klik('#weekStrip');
      await page.waitForTimeout(300);
      await klikTekst(/Potjes met een vriend/);
      await page.waitForTimeout(300);
      check(n, 'testopzet: het venster is hoger dan het scherm', await page.evaluate(() => { const o = document.getElementById('overlay'); return o.scrollHeight > o.clientHeight + 1; }));
      for (const aantal of [1, 2, 3]) {
        await page.evaluate(a => { const c = document.querySelector('#goalNs [data-n="' + a + '"]'); c.scrollIntoView({ block: 'center' }); }, aantal);
        await page.waitForTimeout(100);
        const keuze = await page.evaluate(a => { const c = document.querySelector('#goalNs [data-n="' + a + '"]'), r = c.getBoundingClientRect();
          const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && c.contains(e); }, aantal);
        check(n, 'het aantal ' + aantal + ' is met scrollen te bereiken en te tikken', keuze);
        await klik('#goalNs [data-n="' + aantal + '"]');
        await page.waitForTimeout(200);
        for (const plek of ['waar het venster na de keuze staat', 'bovenaan het venster']) {
          if (plek === 'bovenaan het venster') await page.evaluate(() => { document.getElementById('overlay').scrollTop = 0; });
          await page.waitForTimeout(100);
          const k = await page.evaluate(() => { const b = document.getElementById('goalOk'), r = b.getBoundingClientRect();
            const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return { top: r.top, bottom: r.bottom, raak: !!e && b.contains(e) }; });
          check(n, 'aantal ' + aantal + ', ' + plek + ': de knop staat helemaal in beeld', k.top >= 0 && k.bottom <= ${H} + 0.5);
          check(n, 'aantal ' + aantal + ', ' + plek + ': en is daar te tikken', k.raak);
        }
      }
      const keuzes = await page.evaluate(() => [...document.querySelectorAll('#goalKinds .chip')].map(c => c.dataset.kind));
      for (const soort of keuzes) {
        const ok = await page.evaluate(s => { const c = document.querySelector('#goalKinds [data-kind="' + s + '"]'); c.scrollIntoView({ block: 'center' });
          const r = c.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && c.contains(e); }, soort);
        check(n, 'de keuze ' + soort + ' is met scrollen te bereiken en te tikken', ok);
      }
      await klikTekst(/Potjes met een vriend/);
      await klik('#goalNs [data-n="3"]');
      await page.evaluate(() => { document.getElementById('overlay').scrollTop = 0; });
      await page.waitForTimeout(100);
      const r = await page.evaluate(() => { const b = document.getElementById('goalOk').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
      await page.mouse.click(r.x, r.y);
      await page.waitForTimeout(300);
      const doel = await page.evaluate(() => ({ dicht: document.getElementById('overlay').classList.contains('hidden'), doel: P.weekGoal }));
      check(n, 'een tik op de knop zonder te scrollen zet het doel: 3 potjes met een vriend', doel.dicht && !!doel.doel && doel.doel.kind === 'vriend' && doel.doel.n === 3);
      await page.evaluate(() => { P.weekGoal = null; goalFlow(); });
      await klikTekst(/Potjes met een vriend/);
      await page.evaluate(() => { document.getElementById('overlay').scrollTop = 0; });
      await page.waitForTimeout(150);
      await foto('weekdoel-${W}x${H}-boven');
      await page.evaluate(() => { const o = document.getElementById('overlay'); o.scrollTop = o.scrollHeight; });
      await page.waitForTimeout(150);
      await foto('weekdoel-${W}x${H}-onder');`
  });

  GEVALLEN.push({ regels: ['[1.13] ' + W + 'x' + H + ': het venster met je vorige weken: Klaar staat in beeld en is te tikken zonder te scrollen, en de bovenste week is met scrollen te bereiken'],
    code: `
      const n = '[1.13] ${W}x${H}: het venster met je vorige weken: Klaar staat in beeld en is te tikken zonder te scrollen, en de bovenste week is met scrollen te bereiken';
      await vers(${W}, ${H});
      await klik('#tabIk');
      await page.waitForTimeout(200);
      await klik('#weeksBtn');
      await page.waitForTimeout(300);
      check(n, 'testopzet: het venster is hoger dan het scherm', await page.evaluate(() => { const o = document.getElementById('overlay'); return o.scrollHeight > o.clientHeight + 1; }));
      const k = await page.evaluate(() => { const b = document.getElementById('weeksOk'), r = b.getBoundingClientRect();
        const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { top: r.top, bottom: r.bottom, raak: !!e && b.contains(e), scroll: document.getElementById('overlay').scrollTop }; });
      check(n, 'het venster staat bovenaan', k.scroll === 0);
      check(n, 'Klaar staat helemaal in beeld', k.top >= 0 && k.bottom <= ${H} + 0.5);
      check(n, 'en is daar te tikken', k.raak);
      const weken = await page.evaluate(() => [...document.querySelectorAll('#modalBox .goal')].map((w, i) => { w.scrollIntoView({ block: 'center' });
        const r = w.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && w.contains(e); }));
      check(n, 'elke week is met scrollen te bereiken (' + weken.length + ' weken)', weken.length >= 8 && weken.every(Boolean));
      await page.evaluate(() => { document.getElementById('overlay').scrollTop = 0; });
      await page.waitForTimeout(100);
      await foto('weken-${W}x${H}-boven');`
  });

  GEVALLEN.push({ regels: ['[1.14] ' + W + 'x' + H + ': de melding staat onderaan boven de tabbalk, bedekt de Verder-kaart niet en vangt geen tikken'],
    code: `
      const n = '[1.14] ${W}x${H}: de melding staat onderaan boven de tabbalk, bedekt de Verder-kaart niet en vangt geen tikken';
      await vers(${W}, ${H}, { 'schaakheld-potje': JSON.stringify({ v: 1, level: 1, moves: ['e2e4', 'e7e5'], tips: 3, drawAsked: null, started: 1, updated: 1 }) });
      await klik('#verderKaart');
      await page.waitForTimeout(400);
      await klik('#backBtn');
      await page.waitForTimeout(300);
      const t = await rect('#toast'), tab = await rect('.tabbar'), kaart = await rect('#verder');
      check(n, 'er staat een melding', !!t);
      check(n, 'boven de tabbalk, onderaan', !!t && !!tab && t.bottom <= tab.top + 0.5 && t.top > ${H} / 2);
      check(n, 'niet over de Verder-kaart', !!t && !!kaart && (t.top >= kaart.bottom || t.bottom <= kaart.top));
      check(n, 'vangt geen tikken', await page.evaluate(() => getComputedStyle(document.getElementById('toast')).pointerEvents === 'none'));`
  });

  GEVALLEN.push({ regels: ['[2.2] ' + W + 'x' + H + ': het bord blijft staan bij de voorspelvraag, een lange tip en een antwoord'],
    code: `
      const n = '[2.2] ${W}x${H}: het bord blijft staan bij de voorspelvraag, een lange tip en een antwoord';
      await potjeVoorVraag(${W}, ${H});
      let voor = await rect('#board');
      await klikTekst(/Speurbril/);
      await page.waitForTimeout(300);
      check(n, 'na een lange tip', gelijk(voor, await rect('#board')));
      await zet('f3e5');
      await page.waitForTimeout(1000);
      check(n, 'testopzet: de voorspelvraag staat er', await page.evaluate(() => /Welk stuk zet Turbo|Wat is Turbo van plan|Denk vooruit/.test(document.body.innerText)));
      check(n, 'bij de voorspelvraag', gelijk(voor, await rect('#board')));
      await klik('#backBtn');
      await page.waitForTimeout(300);
      await startOefening('scan');
      voor = await rect('#board');
      await klikTekst(/Klaar/);
      await page.waitForTimeout(500);
      check(n, 'na een antwoord', gelijk(voor, await rect('#board')));
      await vers(${W}, ${H});
      await startPotje();
      voor = await rect('#board');
      check(n, 'testopzet: de Denkwolk is aan te tikken', await klikTekst(/Denkwolk/));
      await page.waitForTimeout(400);
      check(n, 'bij de melding van de denkwolk', gelijk(voor, await rect('#board')));`
  });

  GEVALLEN.push({ regels: ['[3.4] ' + W + 'x' + H + ': de kop is één rij: de levelchip en ⚙ staan naast elkaar bovenin'],
    code: `
      const n = '[3.4] ${W}x${H}: de kop is één rij: de levelchip en ⚙ staan naast elkaar bovenin';
      await vers(${W}, ${H});
      const chip = await rect('#lvlChip'), gear = await rect('#setBtn');
      check(n, 'de levelchip en ⚙ staan er', !!chip && !!gear);
      check(n, 'naast elkaar, op één rij', !!chip && !!gear && chip.top < gear.bottom && gear.top < chip.bottom);
      check(n, 'in de bovenste 64 pixels (de bovenste rij is 56 hoog)', !!chip && !!gear && chip.bottom <= 64.5 && gear.bottom <= 64.5);`
  });

  GEVALLEN.push({ regels: ['[2.4] ' + W + 'x' + H + ': de uitleg staat onder het bord met Volgende in beeld, en het bord blijft waar het was'],
    code: `
      const n = '[2.4] ${W}x${H}: de uitleg staat onder het bord met Volgende in beeld, en het bord blijft waar het was';
      await vers(${W}, ${H});
      await startOefening('scan');
      const voor = await rect('#board');
      await klikTekst(/Klaar/);
      await page.waitForTimeout(500);
      const bord = await rect('#board');
      const volgende = await page.evaluate(() => { const o = document.getElementById('onder'); if (!o) return null;
        const b = [...o.querySelectorAll('button')].find(x => /Volgende/.test(x.textContent)); if (!b) return null;
        const r = b.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height }; });
      check(n, 'het bord bewoog niet', gelijk(voor, bord));
      check(n, 'Volgende staat onder het bord, in beeld', !!volgende && !!bord && volgende.top >= bord.bottom - 0.5 && binnen(volgende, ${W}, ${H}));
      /* een vaste opdracht met een lange eerste reden: de toren op a1, aangevallen door de loper op c3, is gemist */
      await vers(${W}, ${H});
      await startOefening('scan');
      await page.evaluate(() => { const S = parseFEN('6k1/8/8/8/8/2b5/8/R5K1 w - - 0 1'); session.S = S;
        session.task = { S, type: 'attacked', targets: attackedPieces(S, 'w'), extra: null, details: null };
        session.phase = 'marking'; BD.marks.clear(); BD.mode = 'mark'; renderBoard(); });
      await klikTekst(/Klaar/);
      await page.waitForTimeout(500);
      const reden = await rect('#taskBox .e-body p, #taskBox .e-body li'), onder = await rect('#onder');
      check(n, 'de eerste reden staat helemaal in beeld', !!reden && !!onder && binnen(reden, ${W}, ${H}) &&
        reden.top >= onder.top - 0.5 && reden.bottom <= onder.bottom + 0.5);`
  });

  GEVALLEN.push({ regels: ['[2.4] ' + W + 'x' + H + ': elke vraag en elke uitleg van de opdrachten past, voor elke soort opdracht, en niets scrolt in de strook'],
    code: `
      const n = '[2.4] ${W}x${H}: elke vraag en elke uitleg van de opdrachten past, voor elke soort opdracht, en niets scrolt in de strook';
      for (const groep of ['scan', 'best3.best3', 'best3.safe', 'trucs', 'koning', 'opening.coach', 'opening.pad']) {
        await vers(${W}, ${H});
        const uit = await page.evaluate(async (groep) => {
          ({ scan: () => startDrill('scan'), 'best3.best3': () => startDrill('best3'), 'best3.safe': () => startDrill('best3'),
            trucs: () => startDrill('trucs'), koning: () => startDrill('koning'),
            'opening.coach': () => startOpening('coach', null), 'opening.pad': () => startOpening('pad', PADEN[0]) })[groep]();
          await new Promise(r => setTimeout(r, 1500));
          if (groep === 'best3.best3' || groep === 'best3.safe') {
            setTask(null); setOptions(null); BD.arrows = [];
            if (groep === 'best3.best3') buildBest3(); else buildSafe();
            await new Promise(r => setTimeout(r, 500));
          }
          if (typeof OPDRACHTEN === 'undefined') return ['er is geen tabel OPDRACHTEN'];
          const langsteHint = PADEN.map(p => p.hint).reduce((a, b) => a.concat(b), []).sort((a, b) => b.length - a.length)[0];
          const vul = t => (t || '').replace('{stuk}', 'koning').replace('{veld}', 'h8').replace('{zet}', 'Paard e4 → f6, slaat pion')
            .replace('{goed}', 'Er zijn twee goede zetten.').replace('{k}', '12').replace('{m}', '12').replace('{hint}', langsteHint);
          const fout = [];
          const r = e => e.getBoundingClientRect();
          for (const k of Object.keys(OPDRACHTEN).filter(k => k === groep || k.split('.')[0] === groep)) {
            opdracht(vul(OPDRACHTEN[k][0]), vul(OPDRACHTEN[k][1]));
            await new Promise(r => setTimeout(r, 30));
            const st = document.querySelector('#strook .s-txt'), b = document.getElementById('bubble'), h = document.getElementById('hulpZin');
            if (st.scrollHeight > st.clientHeight + 1 || r(b).bottom > r(st).bottom + 0.5) fout.push(k + ': de vraag past niet in de strook');
            if (getComputedStyle(st).overflowY !== 'hidden') fout.push(k + ': de strook kan scrollen');
            if (OPDRACHTEN[k][1]) {
              if (!h || !h.getClientRects().length) fout.push(k + ': geen uitleg onder het bord');
              else if (h.scrollHeight > h.clientHeight + 1 || r(h).top < r(document.getElementById('board')).bottom - 0.5 || r(h).bottom > innerHeight + 0.5)
                fout.push(k + ': de uitleg staat niet helemaal in beeld onder het bord');
            }
            const knoppen = [...document.querySelectorAll('#onder button')].filter(x => x.getClientRects().length);
            const laatste = knoppen[knoppen.length - 1];
            if (laatste && r(laatste).bottom > innerHeight + 0.5) fout.push(k + ': de laatste knop onder het bord valt eraf');
          }
          return fout;
        }, groep);
        for (const f of uit) check(n, f, false);
        check(n, groep + ': gemeten', true);
      }`
  });


  const balk = '[3.11] ' + W + 'x' + H + ': de tabbalk is 64 hoog met drie gelijke tabs, elk woord op één regel, en de weekregel is een rij van 44';
  GEVALLEN.push({ regels: [balk], code: `
      const n = ${JSON.stringify(balk)};
      await vers(${W}, ${H});
      const tab = await rect('.tabbar');
      check(n, 'de tabbalk is 64 hoog', !!tab && Math.abs(tab.h - 64) < 0.5);
      const tabs = await page.evaluate(() => [...document.querySelectorAll('.tabbar .tab')].map(t => {
        const r = t.getBoundingClientRect(), z = document.createRange();
        z.selectNodeContents(t);
        const tops = new Set([...z.getClientRects()].filter(x => x.width > 0).map(x => Math.round(x.top)));
        return { w: r.width, h: r.height, woord: t.textContent.replace(/[^A-Za-z]/g, ''), regels: tops.size };
      }));
      check(n, 'drie tabs', tabs.length === 3);
      check(n, 'even breed', tabs.length === 3 && tabs.every(t => Math.abs(t.w - tabs[0].w) < 0.5));
      check(n, 'minstens 44 hoog', tabs.every(t => t.h >= 44));
      const woorden = await page.evaluate(() => [...document.querySelectorAll('.tabbar .tab .tab-woord')].map(w => {
        const z = document.createRange(); z.selectNodeContents(w);
        return new Set([...z.getClientRects()].filter(x => x.width > 0).map(x => Math.round(x.top))).size;
      }));
      check(n, 'elk woord op één regel', woorden.length === 3 && woorden.every(r => r === 1));
      const week = await rect('#weekStrip');
      check(n, 'de weekregel is 44 hoog', !!week && Math.abs(week.h - 44) < 0.5);
      check(n, 'zonder kaart eromheen', await page.evaluate(() => { const s = getComputedStyle(document.getElementById('weekStrip'));
        return s.backgroundColor === 'rgba(0, 0, 0, 0)' && s.borderTopWidth === '0px' && s.boxShadow === 'none'; }));` });

  /* de langste tekst die de weekregel kan krijgen: winnen van Slaapkop Turbo of sterker, met het hoogste aantal */
  const lang = '[3.11] ' + W + 'x' + H + ': de weekregel blijft een rij van 44, ook met het langste weekdoel';
  GEVALLEN.push({ regels: [lang], code: `
      const n = ${JSON.stringify(lang)};
      const doc = JSON.stringify({ v: 2, epoch: 0, cnt: {}, set: { badges: {} },
        lww: { name: { v: 'Mees', t: 1 }, weekGoal: { v: { kind: 'wins', n: 3, lvl: 1 }, t: 1 } }, max: { best: 0, goal: {} }, friends: {}, loc: {} });
      await vers(${W}, ${H}, { schaakheld1: doc });
      const tekst = await page.evaluate(() => document.getElementById('weekStrip').textContent);
      check(n, 'testopzet: het langste doel staat erin', /van 3 keer winnen van .*Slaapkop Turbo of sterker/.test(tekst));
      const week = await rect('#weekStrip');
      check(n, 'de weekregel is 44 hoog', !!week && Math.abs(week.h - 44) < 0.5);` });
}

/* Ik met een grid van trofeeën, en elk label binnen zijn kaart */
for (const [W, H] of [[360, 640], [375, 553], [1024, 748]]) {
  const n = '[3.11] ' + W + 'x' + H + ': Ik: Grootmeester blijft in de levelkaart, en de trofeeën zijn tegels van minstens 88 breed die binnen hun kaart blijven';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H});
      await klik('#tabIk');
      await page.waitForTimeout(300);
      const kaart = await page.evaluate(() => { const r = document.getElementById('levelPath').closest('.home-card').getBoundingClientRect();
        return { left: r.left, right: r.right }; });
      const labels = await page.evaluate(() => [...document.querySelectorAll('#levelPath .lp-node')].map(e => {
        const z = document.createRange(); z.selectNodeContents(e); const rs = [...z.getClientRects()].filter(x => x.width > 0);
        return { links: Math.min(...rs.map(x => x.left)), rechts: Math.max(...rs.map(x => x.right)), tekst: e.textContent }; }));
      check(n, 'zeven levels', labels.length === 7);
      check(n, 'elk level binnen de kaart', labels.every(l => l.links >= kaart.left - 0.5 && l.rechts <= kaart.right + 0.5));
      const tegels = await page.evaluate(() => [...document.querySelectorAll('#badgeGrid > *')].map(e => {
        const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, w: r.width, sw: e.scrollWidth, cw: e.clientWidth }; }));
      const grid = await rect('#badgeGrid');
      check(n, 'veertien tegels', tegels.length === 14);
      check(n, 'elk minstens 88 breed', tegels.every(t => t.w >= 88 - 0.5));
      check(n, 'drie of meer naast elkaar', new Set(tegels.map(t => Math.round(t.top))).size <= 5);
      check(n, 'niets loopt eruit', !!grid && tegels.every(t => t.left >= grid.left - 0.5 && t.right <= grid.right + 0.5 && t.sw <= t.cw + 1));
      const p = await pagina();
      check(n, 'de pagina scrolt niet opzij', p.sw <= p.W + 1);` });
}

/* Spelen past, ook op 375x647 (de app met browserbalken, waar kinderen eerst twee keer moesten scrollen), en met
   een bewaard potje op de kaart; geen zin op Spelen wordt halverwege afgeknipt. Met een
   potje en een rondje bewaard is Spelen het krapst, en ook dan staan de spelknoppen boven de tabbalk. */
for (const [W, H] of [[360, 640], [375, 553], [375, 647]]) {
  const regels = ['[3.3] ' + W + 'x' + H + ': de Verder-kaart, de weekregel en beide spelknoppen staan boven de tabbalk',
    '[3.3] ' + W + 'x' + H + ': met een bewaard potje staan de kaart, de weekregel en beide spelknoppen ook boven de tabbalk, en niets is afgeknipt',
    '[3.11] ' + W + 'x' + H + ': met een bewaard potje en een bewaard rondje staan de kaart, de weekregel en beide spelknoppen boven de tabbalk, en niets is afgeknipt'];
  GEVALLEN.push({ regels, code: `
      const regels = ${JSON.stringify(regels)};
      const potje = JSON.stringify({ v: 1, level: 1, moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6'], tips: 3, drawAsked: null, started: 1, updated: 1 });
      const rondje = JSON.stringify({ scan: { round: 2, earned: 6 } });
      const opslag = [{}, { 'schaakheld-potje': potje }, { 'schaakheld-potje': potje, 'schaakheld-rondjes': rondje }];
      for (let k = 0; k < 3; k++) {
        const n = regels[k];
        await vers(${W}, ${H}, opslag[k]);
        const tab = await rect('.tabbar');
        for (const s of ['#verder', '#weekStrip', '#spelTurbo', '#spelVriend']) {
          const r = await rect(s);
          check(n, s + ' boven de tabbalk', !!r && !!tab && r.top >= 0 && r.bottom <= tab.top + 0.5);
        }
        const t = {};
        for (const s of ['#verder', '#weekStrip', '#spelTurbo', '#spelVriend', '#oefen-scan', '#oefen-best3', '#oefen-trucs', '#oefen-koning', '#oefen-opening', '#oefen-eigen']) {
          const r = await rect(s);
          t[s] = r ? r.top : NaN;
        }
        check(n, 'van boven: de kaart, de weekregel, de twee spelknoppen, de zes oefeningen onder elkaar',
          t['#verder'] < t['#weekStrip'] && t['#weekStrip'] < t['#spelTurbo'] && t['#spelTurbo'] <= t['#spelVriend'] &&
          t['#spelVriend'] < t['#oefen-scan'] && t['#oefen-scan'] < t['#oefen-best3'] && t['#oefen-best3'] < t['#oefen-trucs'] &&
          t['#oefen-trucs'] < t['#oefen-koning'] && t['#oefen-koning'] < t['#oefen-opening'] && t['#oefen-opening'] < t['#oefen-eigen']);
        const geknipt = await page.evaluate(() => [...document.querySelectorAll('#view-spelen *')]
          .filter(e => e.getClientRects().length && e.children.length === 0 && e.textContent.trim() &&
            (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1) && getComputedStyle(e).overflow !== 'visible')
          .map(e => e.textContent.trim().slice(0, 30)));
        check(n, 'geen tekst afgeknipt' + (geknipt.length ? ': ' + geknipt.join(' | ') : ''), geknipt.length === 0);
      }` });
}

/* Herkansing. De stelling na 1.e4 d5 2.Pc3 d4, waar het kind Dd1-g4 speelde (de beste zet is Pc3-e2), en vier rustige
   stellingen; de opdracht met punten draagt het langste getal, twee cijfers. Elke stelling is lang aan de beurt. */
const STELLING16 = 'rnbqkbnr/ppp1pppp/8/8/3pP3/2N5/PPPP1PPP/R1BQKBNR w KQkq -';
const RUSTIG16 = [['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -', 'g1f3', 'b1c3'], ['rnbqkb1r/pppppppp/5n2/8/8/5N2/PPPPPPPP/RNBQKB1R w KQkq -', 'b1c3', 'f3g5'],
  ['r1bqkbnr/pppppppp/2n5/8/8/2N5/PPPPPPPP/R1BQKBNR w KQkq -', 'g1f3', 'c3b5'], ['r1bqkb1r/pppppppp/2n2n2/8/8/2N2N2/PPPPPPPP/R1BQKB1R w KQkq -', 'a1b1', 'h1g1']];
const voorraad16 = (punten, n) => JSON.stringify({ v: 1, stellingen: [{ fen: STELLING16, zet: 'd1g4', best: 'c3e2', punten, fase: 1, dag: '2000-01-01' }]
  .concat(RUSTIG16.map(([fen, zet, best]) => ({ fen, zet, best, punten: 2, fase: 1, dag: '2000-01-02' }))).slice(0, n) });
for (const [W, H] of KLEIN) {
  const n = '[7.16.1] ' + W + 'x' + H + ': Herkansing staat als laatste onder Oefenen, met de langste zin heel op de kaart, en is te tikken';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      for (const [aantal, zin, stock] of ${JSON.stringify([[4, '(4 van 5).', voorraad16(39, 4)], [5, 'Vind een betere zet!', voorraad16(39, 5)]])}) {
        await vers(${W}, ${H}, { 'schaakheld-herkansing': stock });
        const k = await page.evaluate(() => {
          const c = document.getElementById('oefen-eigen'), z = document.getElementById('eigenZin'), o = document.getElementById('oefen-opening');
          if (!c || !z || !o) return null;
          c.scrollIntoView({ block: 'center' });
          const r = c.getBoundingClientRect(), rz = z.getBoundingClientRect(), ro = o.getBoundingClientRect();
          const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return { tekst: z.textContent, onder: r.top >= ro.bottom - 0.5, raak: !!e && c.contains(e),
            heel: rz.top >= r.top - 0.5 && rz.bottom <= r.bottom + 0.5 && rz.left >= r.left - 0.5 && rz.right <= r.right + 0.5,
            over: z.scrollWidth > z.clientWidth + 1 || z.scrollHeight > z.clientHeight + 1, breed: document.documentElement.scrollWidth <= innerWidth + 1,
            scherm: [r, rz].every(x => x.left >= -0.5 && x.right <= innerWidth + 0.5) };
        });
        check(n, aantal + ' stellingen: de kaart staat er', !!k);
        if (!k) continue;
        check(n, aantal + ' stellingen: de zin (' + k.tekst + ')', k.tekst.indexOf(zin) >= 0);
        check(n, aantal + ' stellingen: onder Openingsschool', k.onder);
        check(n, aantal + ' stellingen: de zin staat heel op de kaart, en de kaart en de zin zijn niet breder dan het scherm', k.heel && !k.over && k.scherm);
        check(n, aantal + ' stellingen: met scrollen te bereiken en te tikken, en niets is breder dan het scherm', k.raak && k.breed);
        await foto('herkansing-kaart-' + aantal + '-${W}x${H}');
      }` });

  const t = '[7.16.14] ' + W + 'x' + H + ': een opdracht van Herkansing: de langste zin van elke soort, de hint, Turbo\'s antwoord en elke reden van de uitleg na een goed en na twee foute antwoorden passen, het bord staat stil en niets scrolt';
  GEVALLEN.push({ regels: [t], code: `
      const n = ${JSON.stringify(t)};
      let bord = null;
      const meet = async (stap) => {
        const m = await page.evaluate(() => {
          const st = document.querySelector('#strook .s-txt'), b = document.getElementById('bubble'), h = document.getElementById('hulpZin'), o = document.getElementById('onder');
          const rh = h.getClientRects().length ? h.getBoundingClientRect() : null, ro = o.getBoundingClientRect();
          /* Een uitleg die verder gaat dan het vak, scrolt in het vak en vervaagt over de onderste 12 px, met een pijltje: de eerste
             reden staat er heel zonder scrollen, en van elke reden is de eerste en de laatste regel boven de vervaging te brengen. */
          const vak = document.querySelector('#taskBox .e-body'), meer = vak && vak.scrollHeight > vak.clientHeight + 1;
          const redenen = [...document.querySelectorAll('#taskBox .e-body p, #taskBox .e-body li')].map((e, i) => {
            const rv = vak.getBoundingClientRect(), grens = Math.min(rv.bottom - 12, innerHeight);
            vak.scrollTop = 0;
            const r0 = e.getBoundingClientRect(), heel = r0.top >= rv.top - 0.5 && r0.bottom <= grens + 0.5;
            /* scrollTop landt op hele pixels: naar boven afgerond, met een pixel speling */
            vak.scrollTop = Math.floor(r0.top - rv.top);
            const boven = e.getBoundingClientRect().top >= rv.top - 1;
            vak.scrollTop = Math.ceil(Math.max(0, r0.bottom - grens));
            const onder = e.getBoundingClientRect().bottom <= grens + 1;
            return { tekst: e.textContent, past: (i > 0 || heel) && boven && onder && e.scrollWidth <= e.clientWidth + 1 };
          });
          if (vak) vak.scrollTop = 0;
          return { strook: b.textContent, past: getComputedStyle(st).overflowY === 'hidden' && st.scrollHeight <= st.clientHeight + 1 && b.getBoundingClientRect().bottom <= st.getBoundingClientRect().bottom + 0.5,
            hulp: rh ? h.textContent : '', hulpPast: !rh || (rh.top >= ro.top - 0.5 && rh.bottom <= Math.min(ro.bottom, innerHeight) + 0.5 && h.scrollHeight <= h.clientHeight + 1),
            redenen, kop: (document.querySelector('#taskBox .e-head') || {}).textContent || '', pijltje: !meer || o.classList.contains('meer'),
            sh: document.documentElement.scrollHeight, H: innerHeight, sw: document.documentElement.scrollWidth, W: innerWidth };
        });
        check(n, stap + ': de zin in de strook past (' + m.strook + ')', m.past);
        check(n, stap + ': de zin onder het bord staat heel in beeld (' + m.hulp + ')', m.hulpPast);
        for (const r of m.redenen) check(n, stap + ': de reden is te lezen, de eerste zonder scrollen (' + r.tekst + ')', r.past);
        check(n, stap + ': staat er meer onder de rand, dan staat het pijltje er', m.pijltje);
        check(n, stap + ': de pagina scrolt niet', m.sh <= m.H + 1 && m.sw <= m.W + 1);
        check(n, stap + ': het bord in beeld en op dezelfde plek', binnen(await rect('#board'), ${W}, ${H}) && gelijk(bord, await rect('#board')));
        return m;
      };
      for (const [soort, stock] of ${JSON.stringify([['met punten', voorraad16(39, 5)], ['zonder punten', voorraad16(null, 5)]])}) {
        await vers(${W}, ${H}, { 'schaakheld-herkansing': stock });
        await startOefening('eigen');
        bord = await rect('#board');
        const m = await meet('de opdracht ' + soort);
        check(n, soort + ': de opdracht, in de strook en onder het bord (' + m.strook + ' ' + m.hulp + ')', m.strook === 'De gele pijl is de zet uit je potje.' &&
          /^Er was een (zet die 39 punten beter was|betere zet)\\. Vind hem!$/.test(m.hulp));
        await foto('herkansing-opdracht-' + soort.replace(' ', '-') + '-${W}x${H}');
      }
      check(n, 'testopzet: Dd1-g4 kost meer dan 2,00 met Pc3-e2 als beste zet, Pg1-f3 en Lf1-b5 kosten 1,00 of meer, Pc3-d5 minder', await page.evaluate((fen) => {
        const S = parseFEN(fen), kost = k => moveCost(S, legalMoves(S).find(m => moveKey(m) === k));
        const z = kost('d1g4');
        return z.cost >= 200 && z.b === 'c3e2' && kost('g1f3').cost >= 100 && kost('f1b5').cost >= 100 && kost('c3d5').cost < 100;
      }, ${JSON.stringify(STELLING16)}));
      await vers(${W}, ${H}, { 'schaakheld-herkansing': ${JSON.stringify(voorraad16(39, 5))} });
      await startOefening('eigen');
      bord = await rect('#board');
      /* gewacht wordt op wat het kind te zien krijgt, niet een vaste tijd: de zoektocht duurt op elke machine anders */
      const totDat = (f) => page.waitForFunction(f, null, { timeout: 20000 });
      await klikTekst(/Hint/);
      await totDat(() => BD.glow.size === 1);
      const h = await meet('na de hint');
      check(n, 'de hint (' + h.hulp + ')', /oplicht/.test(h.hulp));
      await zet('g1f3');
      await totDat(() => session.phase === 'puzzle' && session.tries === 1);
      const f = await meet('na een foute zet');
      check(n, 'Turbo\\'s antwoord (' + f.hulp + ')', /^Turbo speelt dan: .+\\. Probeer nog een zet\\.$/.test(f.hulp));
      await foto('herkansing-fout-${W}x${H}');
      await zet('f1b5');
      await totDat(() => session.phase === 'review' && !!session.uitleg && !!document.querySelector('#taskBox .e-head'));
      const u = await meet('na twee foute zetten');
      check(n, 'Zo zit het, met drie redenen, de laatste de lijn (' + u.redenen.map(r => r.tekst).join(' | ') + ')', u.kop === 'Zo zit het' && u.redenen.length === 3 &&
        /^Turbo speelt dan: /.test(u.redenen[0].tekst) && /^Beter was: /.test(u.redenen[1].tekst) && /^Daarna: Turbo /.test(u.redenen[2].tekst));
      await foto('herkansing-uitleg-${W}x${H}');
      await vers(${W}, ${H}, { 'schaakheld-herkansing': ${JSON.stringify(voorraad16(39, 5))} });
      await startOefening('eigen');
      bord = await rect('#board');
      await zet('c3d5');
      await totDat(() => session.phase === 'review' && !!session.uitleg && !!document.querySelector('#taskBox .e-head'));
      const g = await meet('na een goed antwoord');
      check(n, 'Goed gevonden, met Turbo\\'s antwoord (' + g.kop + ': ' + g.redenen.map(r => r.tekst).join(' | ') + ')', /Goed gevonden!/.test(g.kop) &&
        g.redenen.length === 1 && /^Turbo speelt dan: .+\\.$/.test(g.redenen[0].tekst));
      await foto('herkansing-goed-${W}x${H}');` });
}

/* de hint is op elk veld te zien (de twee kleuren van een gekozen veld) en klopt hoogstens drie keer;
   een uitleg die verder gaat dan het vak, vervaagt aan de voet */
for (const [W, H] of [[375, 553], [360, 640]]) {
  const n6 = '[2.6] ' + W + 'x' + H + ': de hint is een tweekleurig teken op een licht veld, ook op een donker veld, en klopt hoogstens drie keer';
  const n4 = '[2.4] ' + W + 'x' + H + ': een uitleg die verder gaat dan het vak onder het bord, vervaagt aan de voet';
  GEVALLEN.push({ regels: [n6, n4], code: `
      const n6 = ${JSON.stringify(n6)}, n4 = ${JSON.stringify(n4)};
      const kleuren = new Set();
      for (const [fen, ans] of [['1k1r1b1r/1pp1ppp1/p1n4p/3pq1n1/8/P1NBP3/1PPPQPPP/R1B1R1K1 w - - 0 1', 'f2f4'], ['6k1/8/8/8/8/3N4/8/6K1 w - - 0 1', 'd3e5']]) {
        await vers(${W}, ${H});
        await startOefening('trucs');
        await page.evaluate(([fen, ans]) => { const S = parseFEN(fen);
          session.S = S; session.task = { S, type: 'vork', answers: [{ m: legalMoves(S).find(x => moveKey(x) === ans), info: null }], hintUsed: false };
          session.phase = 'puzzle'; session.tries = 0; BD.mode = 'puzzle'; renderBoard();
          setActions([{ label: '💡 Hint', cls: 'plain small hint', fn: trucHint, id: 'hint' }]); }, [fen, ans]);
        await klikTekst(/Hint/);
        await page.waitForTimeout(300);
        const h = await page.evaluate(() => { const c = document.querySelector('#board .cell.hero-pc'); if (!c) return null; const s = getComputedStyle(c);
          return { veld: c.classList.contains('dark') ? 'donker' : 'licht', bg: s.backgroundColor, schaduw: s.boxShadow, keer: s.animationIterationCount }; });
        check(n6, 'testopzet: een veld met de hint', !!h);
        if (h) kleuren.add(h.veld);
        if (h) check(n6, h.veld + ' veld: zacht geel, inkt en wit, drie keer (' + JSON.stringify(h) + ')',
          h.bg === 'rgb(255, 237, 184)' && h.schaduw.indexOf('rgb(23, 69, 111)') >= 0 && h.schaduw.indexOf('rgb(255, 255, 255)') >= 0 && h.keer === '3');
      }
      check(n6, 'testopzet: een licht en een donker veld', kleuren.size === 2);
      await vers(${W}, ${H});
      await startOefening('scan');
      await page.evaluate(() => { const S = parseFEN('6k1/8/8/p7/8/8/8/R2N2K1 w - - 0 1'), extra = sqFromAlg('a1');
        session.S = S; session.task = { S, type: 'mobility', targets: legalMoves(S).filter(m => m.from === extra).map(m => m.to), extra, details: null };
        session.phase = 'marking'; BD.marks.clear(); BD.glow.clear(); BD.glow.add(extra); BD.mode = 'mark'; renderBoard(); });
      for (const v of ['b2', 'f1', 'a7', 'd1', 'h8']) await veld(v);
      await klikTekst(/Klaar/);
      await page.waitForTimeout(1200);
      const u = await page.evaluate(() => { const e = document.querySelector('#taskBox .e-body'); if (!e) return null; const s = getComputedStyle(e);
        const eerste = e.querySelector('li, p');
        return { meer: e.scrollHeight > e.clientHeight + 1, masker: s.webkitMaskImage || s.maskImage || 'none', onder: s.paddingBottom,
          eersteOnder: eerste ? eerste.getBoundingClientRect().bottom : null, bodyOnder: e.getBoundingClientRect().bottom }; });
      check(n4, 'testopzet: een uitleg die verder gaat dan het vak', !!u && u.meer);
      if (u) check(n4, 'de voet vervaagt over 12 px, met 12 px ruimte eronder (' + u.masker + '; ' + u.onder + ')',
        u.masker !== 'none' && /gradient/.test(u.masker) && /100% - 12px/.test(u.masker) && u.onder === '12px');
      if (u) check(n4, 'de eerste reden blijft helemaal helder: hij eindigt boven de vervaging (' + u.eersteOnder + ' tegen ' + (u.bodyOnder - 12) + ')',
        u.eersteOnder != null && u.eersteOnder <= u.bodyOnder - 12 + 0.5);` });
}

/* een reden over een stuk is een punt in de lijst, ook met twee zinnen; de eerste zin
   past helemaal onder het bord, de tweede mag scrollen. De langste: een veld waar het paard niet heen kan, en een stuk dat niet gratis is. */
for (const [W, H] of [[375, 553], [360, 640]]) {
  const n = '[5.5] ' + W + 'x' + H + ': de eerste zin van een reden over een stuk past onder het bord, ook als er een tweede zin volgt';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      const gevallen = [
        ['een veld waar het paard niet heen kan', '6k1/8/8/8/3N4/8/8/6K1 w - - 0 1', 'mobility', 'd4', ['b3', 'b5', 'c2', 'c6', 'e2', 'e6', 'f3', 'f5', 'd6']],
        ['een stuk dat niet gratis is', '6k1/8/4p3/3n4/8/2N5/8/6K1 w - - 0 1', 'free', null, ['d5']]
      ];
      for (const [naam, fen, type, stuk, tikken] of gevallen) {
        await vers(${W}, ${H});
        await startOefening('scan');
        await page.evaluate(([fen, type, stuk]) => {
          const S = parseFEN(fen), extra = stuk ? sqFromAlg(stuk) : null, details = type === 'free' ? freePiecesEx(S) : null;
          const targets = type === 'mobility' ? legalMoves(S).filter(m => m.from === extra).map(m => m.to) : details.map(x => x.sq);
          session.S = S; session.task = { S, type, targets, extra, details };
          session.phase = 'marking'; BD.marks.clear(); BD.glow.clear(); if (extra != null) BD.glow.add(extra); BD.mode = 'mark'; renderBoard();
        }, [fen, type, stuk]);
        for (const v of tikken) await veld(v);
        await klikTekst(/Klaar/);
        await page.waitForTimeout(1200);
        const r = await page.evaluate(() => {
          const li = document.querySelector('#taskBox .e-body p, #taskBox .e-body li'), e = li && li.querySelector('.zin1'), o = document.getElementById('onder');
          if (!e || !o) return null;
          const a = e.getBoundingClientRect(), b = o.getBoundingClientRect();
          return { tekst: e.textContent, heel: li.textContent, top: a.top, bottom: a.bottom, left: a.left, right: a.right, w: a.width, h: a.height, onderTop: b.top, onderBottom: b.bottom };
        });
        check(n, naam + ': een reden met twee zinnen voorop (' + (r && r.heel) + ')', !!r && r.heel.length > r.tekst.length);
        if (r) check(n, naam + ': de eerste zin helemaal in beeld (' + r.tekst + ')', binnen(r, ${W}, ${H}) && r.top >= r.onderTop - 0.5 && r.bottom <= r.onderBottom + 0.5);
      }` });
}

/* de langste eerste reden na een antwoord van de Trucendoos, Red je stuk en Veilig of valstrik past helemaal onder het bord */
for (const [W, H] of [[375, 553], [360, 640]]) {
  const n = '[5.5] ' + W + 'x' + H + ': de langste eerste reden van de Trucendoos, Red je stuk en Veilig of valstrik staat helemaal in beeld';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      const zet1 = async (k) => { await veld(k.slice(0, 2)); await veld(k.slice(2, 4)); };
      const eersteReden = async () => page.evaluate(() => {
        const e = document.querySelector('#taskBox .e-body p, #taskBox .e-body li'), o = document.getElementById('onder');
        if (!e || !o) return null;
        const r = e.getBoundingClientRect(), ro = o.getBoundingClientRect();
        return { tekst: e.textContent, top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height,
          over: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1, onderTop: ro.top, onderBottom: ro.bottom };
      });
      const opdracht = (fen, type, ans, metHang) => page.evaluate(([fen, type, ans, metHang]) => {
        const S = parseFEN(fen), answers = ans.map(k => ({ m: legalMoves(S).find(x => moveKey(x) === k), info: null }));
        session.S = S;
        session.task = { S, type, answers, hintUsed: false };
        if (metHang) session.task.hang = threatDetails(S).filter(t => t.victim >= 300 && t.gain >= 250)[0];
        session.phase = 'puzzle'; session.tries = 0; BD.mode = 'puzzle'; renderBoard();
      }, [fen, type, ans, metHang]);
      const gevallen = [
        ['trucs', 'penning', '1r2kb1r/pp1qppp1/7p/n1pP4/2BN2n1/7P/PPPPQPP1/1RB1R1K1 w - - 0 1', 'c4b5', false],
        ['koning', 'stuk', '4k3/8/4b3/2n5/2B5/8/8/6K1 w - - 0 1', 'c4e6', true]
      ];
      for (const [soort, type, fen, k, metHang] of gevallen) {
        await vers(${W}, ${H});
        await startOefening(soort);
        await opdracht(fen, type, [k], metHang);
        await zet1(k);
        await page.waitForTimeout(3500);
        const r = await eersteReden();
        check(n, soort + ': een eerste reden (' + (r && r.tekst) + ')', !!r);
        if (r) check(n, soort + ': helemaal in beeld en niet afgeknipt', binnen(r, ${W}, ${H}) && !r.over && r.top >= r.onderTop - 0.5 && r.bottom <= r.onderBottom + 0.5);
      }
      /* Veilig of valstrik: een zet die mat toelaat, de langste eerste reden van die oefening */
      await vers(${W}, ${H});
      await startOefening('best3');
      await page.evaluate(async () => {
        const S = parseFEN('6k1/2b2ppp/3q4/8/8/5N2/PPP2PPP/3Q1RK1 w - - 0 1'), m = legalMoves(S).find(x => moveKey(x) === 'f3e1');
        makeMove(S, m); const mat = mateReply(S); unmakeMove(S);
        genSafeTask = () => ({ S, move: m, trap: true, punish: mat, mate: true, loss: 100 });
        setTask(null); setOptions(null); BD.arrows = [];
        buildSafe();
        await new Promise(r => setTimeout(r, 500));
      });
      await klikTekst(/Veilig/);
      await page.waitForTimeout(3500);
      const v = await eersteReden();
      check(n, 'veilig of valstrik: een eerste reden (' + (v && v.tekst) + ')', !!v);
      if (v) check(n, 'veilig of valstrik: helemaal in beeld en niet afgeknipt', binnen(v, ${W}, ${H}) && !v.over && v.top >= v.onderTop - 0.5 && v.bottom <= v.onderBottom + 0.5);` });
}

/* ook de langste eerste reden van Speurogen en van De Beste Zet (met de langste zetnaam) past helemaal onder het bord */
for (const [W, H] of [[375, 553], [360, 640]]) {
  const n = '[5.5] ' + W + 'x' + H + ': de langste eerste reden van Speurogen en De Beste Zet staat helemaal in beeld';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      const eersteReden = async () => page.evaluate(() => {
        const e = document.querySelector('#taskBox .e-body p, #taskBox .e-body li'), o = document.getElementById('onder');
        if (!e || !o) return null;
        const r = e.getBoundingClientRect(), ro = o.getBoundingClientRect();
        return { tekst: e.textContent, top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height,
          over: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1, onderTop: ro.top, onderBottom: ro.bottom };
      });
      const past = (soort, r) => {
        check(n, soort + ': een eerste reden (' + (r && r.tekst) + ')', !!r);
        if (r) check(n, soort + ': helemaal in beeld en niet afgeknipt', binnen(r, ${W}, ${H}) && !r.over && r.top >= r.onderTop - 0.5 && r.bottom <= r.onderBottom + 0.5);
      };
      await vers(${W}, ${H});
      await startOefening('scan');
      await page.evaluate(() => {
        const S = parseFEN('6k1/8/8/5n2/3R4/2P5/8/6K1 w - - 0 1'), details = threatDetails(S);
        session.S = S; session.task = { S, type: 'threat', targets: details.map(x => x.sq), extra: null, details };
        session.phase = 'marking'; BD.marks.clear(); BD.glow.clear(); BD.mode = 'mark'; renderBoard();
      });
      await veld('d4'); await veld('f5');
      await klikTekst(/Klaar/);
      await page.waitForTimeout(1200);
      past('speurogen', await eersteReden());
      await vers(${W}, ${H});
      await startOefening('best3');
      await page.evaluate(async () => {
        const S = parseFEN('r6k/1P6/8/8/8/8/8/6K1 w - - 0 1');
        const opts = ['g1f2', 'b7a8q', 'g1h2'].map(k => ({ m: legalMoves(S).find(x => moveKey(x) === k), deep: 0 }));
        genBest3 = () => ({ S, options: opts, best: opts[1] });
        setTask(null); setOptions(null); BD.arrows = [];
        buildBest3();
        await new Promise(r => setTimeout(r, 500));
      });
      await page.locator('.opt[data-i="1"]').click();
      await klikTekst(/Deze kies ik/);
      await page.waitForTimeout(3500);
      past('de beste zet', await eersteReden());` });
}

/* een lange naam in de groet breekt af in plaats van "…", en de rij blijft 40 tot 41 hoog */
for (const [W, H] of [[360, 640], [375, 553]]) {
  const n = '[3.11] ' + W + 'x' + H + ': de groet met een naam van veertien W\'s is heel, de rij is hoogstens 41 hoog en de spelknoppen staan boven de tabbalk';
  const doc = (loc) => JSON.stringify({ v: 2, epoch: 0, cnt: {}, set: { badges: {} }, lww: { name: { v: 'WWWWWWWWWWWWWW', t: 1 } },
    max: { best: 0, goal: {} }, friends: {}, loc });
  const docs = [['Hoi', doc({ weekSeen: '2026-W46' })], ['Welkom terug', doc({ weekSeen: '2026-W46', lastSeen: '2026-10-01' })]];
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      for (const [soort, d] of ${JSON.stringify(docs)}) {
        await vers(${W}, ${H}, { schaakheld1: d });
        const g = await page.evaluate(() => {
          const e = document.getElementById('groet'), rij = e.closest('.groet') || e.parentElement, s = getComputedStyle(e);
          return { tekst: e.textContent, over: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1,
            puntjes: s.textOverflow === 'ellipsis' && s.overflow === 'hidden' && s.whiteSpace === 'nowrap', h: rij.getBoundingClientRect().height };
        });
        check(n, soort + ': de groet met de hele naam (' + g.tekst + ')', g.tekst.indexOf(soort) === 0 && g.tekst.indexOf('WWWWWWWWWWWWWW') >= 0);
        check(n, soort + ': niet afgeknipt', !g.over && !g.puntjes);
        check(n, soort + ': de rij is hoogstens 41 hoog (' + g.h + ')', g.h <= 41.5);
        const tab = await rect('.tabbar');
        for (const s of ['#spelTurbo', '#spelVriend']) {
          const r = await rect(s);
          check(n, soort + ': ' + s + ' boven de tabbalk', !!r && !!tab && r.bottom <= tab.top + 0.5);
        }
      }` });
}

/* een tegel breekt een woord alleen bij een zacht afbreekstreepje, en niets loopt over */
{
  const n = '[3.11] 360x640: de trofeetegels, met alle namen en met alle opdrachten: niets loopt over en "meteen" blijft heel';
  const alles = JSON.stringify({ v: 2, epoch: 0, cnt: {}, set: { badges: { potje: true, winst: true, turbo2: true, raket: true, speurneus: true,
    detective: true, goudzoeker: true, orakel: true, zen: true, wolk: true, trucs: true, sterren: true, vlam: true, koning: true } },
    lww: { name: { v: 'Mees', t: 1 } }, max: { best: 0, goal: {} }, friends: {}, loc: {} });
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      const meet = async () => page.evaluate(() => [...document.querySelectorAll('#badgeGrid .badge-tile')]
        .filter(t => t.scrollWidth > t.clientWidth + 1 || t.scrollHeight > t.clientHeight + 1).map(t => t.dataset.badge));
      await vers(360, 640, { schaakheld1: ${JSON.stringify(alles)} });
      await klik('#tabIk');
      await page.waitForTimeout(300);
      check(n, 'testopzet: alle veertien verdiend', await page.evaluate(() => document.querySelectorAll('#badgeGrid .badge-tile.verdiend').length) === 14);
      let over = await meet();
      check(n, 'met de namen loopt niets over' + (over.length ? ': ' + over.join(', ') : ''), over.length === 0);
      await vers(360, 640);
      await klik('#tabIk');
      await page.waitForTimeout(300);
      over = await meet();
      check(n, 'met de opdrachten loopt niets over' + (over.length ? ': ' + over.join(', ') : ''), over.length === 0);
      const heel = await page.evaluate(() => {
        const t = document.querySelector('#badgeGrid [data-badge="goudzoeker"]');
        const w = document.createTreeWalker(t, NodeFilter.SHOW_TEXT);
        for (let x = w.nextNode(); x; x = w.nextNode()) {
          const i = x.data.indexOf('meteen');
          if (i < 0) continue;
          const z = document.createRange(); z.setStart(x, i); z.setEnd(x, i + 6);
          return new Set([...z.getClientRects()].filter(r => r.width > 0).map(r => Math.round(r.top))).size === 1;
        }
        return false;
      });
      check(n, '"meteen" op één regel', heel);` });
}

/* een speelscherm opent met het hele bord in beeld, ook als het kind op Spelen
   eerst naar beneden scrolde (vroeger erfde het speelscherm die scroll). De
   andere maten meet de regel over het speelscherm van een oefening. */
for (const [W, H] of [[375, 553]]) {
  const n = '[1.8] ' + W + 'x' + H + ': een oefening die onderaan Spelen staat, opent met het hele bord in beeld';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      /* zoals een kind: naar beneden scrollen tot de rij onderaan in beeld staat,
         en dan tikken (een klik van playwright scrolt zelf, een tik niet) */
      const tikOnderaan = (...sels) => page.evaluate(ss => { for (const s of ss) { const e = document.querySelector(s);
        if (e && e.getClientRects().length) { e.scrollIntoView({ block: 'end' }); e.click(); return true; } } return false; }, sels);
      for (const k of ['scan', 'koning']) {
        await vers(${W}, ${H});
        check(n, 'testopzet: de rij ' + k + ' is aan te tikken', await tikOnderaan('#oefen-' + k, '.mode-card[data-mode="' + k + '"]'));
        await page.waitForTimeout(1200);
        check(n, k + ': het bord in beeld', binnen(await rect('#board'), ${W}, ${H}));
      }` });
}

for (const [W, H] of MATEN) {
  const potje = '[2.1] ' + W + 'x' + H + ': een potje: het bord en de laatste knop in beeld, de pagina scrolt niet';
  const oefening = '[2.1] ' + W + 'x' + H + ': een oefening: het bord en de laatste knop in beeld, de pagina scrolt niet';
  GEVALLEN.push({ regels: [potje, oefening], code: `
      const meet = async (n) => {
        const p = await pagina();
        check(n, 'het bord in beeld', binnen(await rect('#board'), ${W}, ${H}));
        check(n, 'de pagina is niet hoger of breder dan het venster', p.sh <= p.H + 1 && p.sw <= p.W + 1);
        check(n, 'de laatste knop onder het bord in beeld', binnen(await laatsteOnder(), ${W}, ${H}));
      };
      await vers(${W}, ${H});
      await startPotje();
      await meet(${JSON.stringify(potje)});
      await klik('#backBtn');
      await vers(${W}, ${H});
      await startOefening('scan');
      await meet(${JSON.stringify(oefening)});` });
}

/* de langste zinnen die in een potje in de strook kunnen staan: coach-tips, Turbo's
   trucs en de denkwolk; een zin die niet in twee regels past, staat een stap kleiner in drie */
const LANGE_ZINNEN = [
  'Coach-tip: haal je paarden en lopers van de achterste rij. Thuisblijvers doen niet mee! 🐎',
  'Kijk uit, een VORK! 🍴 Eén zet valt de koning, de dame en de toren tegelijk aan. Wat doe je hiertegen?',
  'Kijk uit, een SPIES! 🍢 De koning moet vluchten, en dan pak je wat erachter staat. Wat doe je hiertegen?',
  'De speurbril laat aangevallen stukken zien. Nu wordt er niks aangevallen, dus hij blijft op zak. 👓',
  'Oei, in deze droom ga jíj mat. 😅 Fijn dat je dat hier ontdekt: stapje terug en probeer wat anders!',
  'De verbinding met Sebastiaan1234 hapert… ⏳ Speel rustig door, zetten komen straks vanzelf goed.'
];
for (const [W, H] of KLEIN) {
  GEVALLEN.push({ regels: ['[2.2] ' + W + 'x' + H + ': de langste zinnen van een potje passen in de strook, zonder scrollen of afbreken, en het bord blijft staan'],
    code: `
      const n = '[2.2] ${W}x${H}: de langste zinnen van een potje passen in de strook, zonder scrollen of afbreken, en het bord blijft staan';
      await vers(${W}, ${H});
      await startPotje();
      const voor = await rect('#board');
      const fout = await page.evaluate(async (zinnen) => {
        const uit = [], st = document.querySelector('#strook .s-txt'), b = document.getElementById('bubble');
        for (const z of zinnen) {
          say(z);
          await new Promise(r => setTimeout(r, 30));
          if (getComputedStyle(st).overflowY !== 'hidden') uit.push('de strook kan scrollen');
          if (st.scrollHeight > st.clientHeight + 1 || b.getBoundingClientRect().bottom > st.getBoundingClientRect().bottom + 0.5)
            uit.push('past niet: ' + z.slice(0, 40));
        }
        return uit;
      }, ${JSON.stringify(LANGE_ZINNEN)});
      for (const f of fout) check(n, f, false);
      check(n, 'het bord bleef staan', gelijk(voor, await rect('#board')));`
  });

  GEVALLEN.push({ regels: ['[2.5] ' + W + 'x' + H + ': de eindkaart is dicht: geen veld of stuk schijnt erdoor'],
    code: `
      const n = '[2.5] ${W}x${H}: de eindkaart is dicht: geen veld of stuk schijnt erdoor';
      await vers(${W}, ${H});
      await startPotje();
      await klik('#meerBtn');
      await page.waitForTimeout(300);
      await klikTekst(/Opgeven/);
      await page.waitForTimeout(300);
      await klikTekst(/Ja, ik geef op/);
      await page.waitForTimeout(1500);
      const k = await page.evaluate(() => { const e = document.getElementById('eindkaart');
        if (!e || !e.getClientRects().length) return null; const c = getComputedStyle(e);
        return { bg: c.backgroundColor, op: c.opacity }; });
      check(n, 'testopzet: de eindkaart staat er', !!k);
      check(n, 'een witte, dichte achtergrond', !!k && k.bg === 'rgb(255, 255, 255)' && k.op === '1');`
  });

  GEVALLEN.push({ regels: ['[2.5] ' + W + 'x' + H + ': de kop van een oefening past op een regel: 1 van 5, de sterren en bewaard'],
    code: `
      const n = '[2.5] ${W}x${H}: de kop van een oefening past op een regel: 1 van 5, de sterren en bewaard';
      await vers(${W}, ${H});
      await startOefening('scan');
      await page.evaluate(() => { session.task.targets.forEach(sq => BD.marks.add(sq)); });
      await klikTekst(/Klaar/);
      await page.waitForTimeout(500);
      /* elk deel van de regel kort zichzelf in met "…", dus afgeknipt meet je per deel; de " · " ervoor houdt zijn spaties */
      const k = await page.evaluate(() => { const e = document.querySelector('.tegen-sub');
        const delen = [...e.children].filter(c => c.getClientRects().length && c.textContent);
        const tekst = el => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect(); };
        const ref = document.createElement('span'), cs = getComputedStyle(e);
        ref.style.cssText = 'position: fixed; left: 0; top: 0; white-space: pre; font-family: ' + cs.fontFamily + '; font-size: ' + cs.fontSize;
        ref.textContent = ' · '; document.body.appendChild(ref); const punt = ref.getBoundingClientRect().width; ref.remove();
        return { t: e.innerText, delen: delen.length, heel: delen.every(c => c.scrollWidth <= c.clientWidth + 1),
          gaten: delen.slice(1).map((c, i) => tekst(c).left - tekst(delen[i]).right), punt }; });
      check(n, 'testopzet: bewaard staat erin, met 1 van 5 en de sterren', /bewaard/.test(k.t) && k.delen === 3);
      check(n, 'niet afgeknipt', k.heel);
      check(n, 'tussen de delen " · " met een spatie aan beide kanten (' + k.gaten.map(Math.round) + ' voor ' + Math.round(k.punt) + ')',
        k.gaten.length === 2 && k.gaten.every(g => g >= k.punt - 1));`
  });
}

GEVALLEN.push({ regels: ['[2.6] 375x553: Turbo\'s stukken zijn donkergroen (#12402C)', '[2.4] 375x553: de hint laat ook de koning die schaak staat oplichten'],
  code: `
      const n1 = '[2.6] 375x553: Turbo\\'s stukken zijn donkergroen (#12402C)', n2 = '[2.4] 375x553: de hint laat ook de koning die schaak staat oplichten';
      await vers(375, 553);
      await startPotje();
      const kleur = await page.evaluate(() => { const e = document.querySelector('#board .pc.t'); return e ? getComputedStyle(e).color : null; });
      check(n1, 'de kleur van een stuk van Turbo', kleur === 'rgb(18, 64, 44)');
      await vers(375, 553);
      await startOefening('koning');
      /* de witte koning op g1 staat schaak van de toren op a1 en moet zelf weg, naar f2 */
      await page.evaluate(() => { const S = parseFEN('6k1/8/8/8/8/8/6PP/r5K1 w - - 0 1');
        const ans = legalMoves(S).filter(m => S.board[m.from] === 'K').map(m => ({ m, info: null }));
        session.S = S; session.task = { S, type: 'schaak', answers: ans, hintUsed: false };
        session.phase = 'puzzle'; session.tries = 0; BD.mode = 'puzzle'; BD.check = S.kings.w; renderBoard(); });
      await klikTekst(/Hint/);
      await page.waitForTimeout(300);
      const anim = await page.evaluate(() => { const c = document.getElementById('board').children; const f = 'abcdefgh'.indexOf('g');
        return getComputedStyle(c[7 * 8 + f]).animationName; });
      check(n2, 'het oplichten draait op de koning', /hero-glow/.test(anim || ''));`
});

/* elke soort opdracht, ook De Beste Zet met zijn keuzes, de
   openingsles met zijn meters en de denkwolk, op de maten waar het eerder misging */
/* een tweede tik op Volgende mag niet op een knop van de volgende opdracht landen (Hint, Klaar!, de keuzes) */
for (const [W, H] of KLEIN) {
  const regels = ['scan', 'best3', 'trucs', 'koning'].map(k => '[2.4] ' + W + 'x' + H + ': ' + k + ': waar Volgende stond, staat bij de volgende opdracht geen knop');
  GEVALLEN.push({ regels, code: `
      const regels = ${JSON.stringify(regels)};
      const soorten = ['scan', 'best3', 'trucs', 'koning'];
      for (let i = 0; i < soorten.length; i++) {
        const n = regels[i];
        await vers(${W}, ${H});
        await startOefening(soorten[i]);
        await page.evaluate(() => { session.phase = 'review'; BD.mode = 'off'; awardRound(0, 'Zo zit het', 'Een reden.'); });
        await page.waitForTimeout(300);
        const v = await page.evaluate(() => { const b = [...document.querySelectorAll('#onder button')].find(x => /Volgende/.test(x.textContent));
          if (!b) return null; const r = b.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; });
        check(n, 'testopzet: Volgende staat er', !!v);
        /* de valstrik-vraag heeft een zoekbudget en geeft soms niets, dan komt een keuze uit drie: een vaste reeks toevalsgetallen */
        if (soorten[i] === 'best3') await page.evaluate(() => { let s = 24; Math.random = () => { s = (s + 0x6D2B79F5) >>> 0;
          let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; });
        await klikTekst(/Volgende/);
        await page.waitForTimeout(1800);
        const raak = await page.evaluate(v => [...document.querySelectorAll('#onder button')].filter(b => b.getClientRects().length)
          .filter(b => { const r = b.getBoundingClientRect(); return r.left < v.right && r.right > v.left && r.top < v.bottom && r.bottom > v.top; })
          .map(b => b.textContent.trim()), v);
        check(n, 'geen knop op de plek van Volgende' + (raak.length ? ': ' + raak.join(', ') : ''), !!v && raak.length === 0);
        const hint = await page.evaluate(() => { const b = [...document.querySelectorAll('#onder button')].find(x => /Hint/.test(x.textContent) && x.getClientRects().length);
          if (!b) return null; const r = b.getBoundingClientRect(), o = document.getElementById('onder').getBoundingClientRect(); return { w: r.width, ow: o.width, left: r.left - o.left }; });
        if (hint) check(n, 'Hint houdt zijn eigen breedte, links', hint.w < hint.ow * 0.6 && hint.left < 24);
        if (soorten[i] !== 'best3') continue;
        /* van opdracht 2 (veilig of valstrik) naar 3: de drie keuzes vullen het vak en kunnen niet opzij, dus daar
           mag een keuze op de plek van Volgende staan; een tik in de eerste 350 ms telt dan niet */
        await page.evaluate(() => { session.phase = 'review'; BD.mode = 'off'; awardRound(0, 'Zo zit het', 'Een reden.'); });
        await page.waitForTimeout(300);
        const vroeg = await page.evaluate(async () => {
          const b = [...document.querySelectorAll('#onder button')].find(x => /Volgende/.test(x.textContent));
          if (!b) return null;
          const r = b.getBoundingClientRect(), v = { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
          b.click();
          const t0 = performance.now();
          while (!document.querySelector('.opt[data-i]') && performance.now() - t0 < 8000) await new Promise(k => requestAnimationFrame(k));
          const e = document.elementFromPoint((v.left + v.right) / 2, (v.top + v.bottom) / 2), knop = e && e.closest('button');
          if (knop) knop.click();
          return { v, ronde: session.round, gekozen: session.picked };
        });
        check(n, 'testopzet: van opdracht 2 naar 3, en dan De Beste Zet', !!vroeg && vroeg.ronde === 3);
        if (!vroeg) continue;
        check(n, 'van opdracht 2 naar 3: een tik op de plek van Volgende meteen daarna kiest niets', vroeg.gekozen == null);
        await page.waitForTimeout(1500);
        const raak3 = await page.evaluate(v => [...document.querySelectorAll('#onder button')].filter(b => b.getClientRects().length)
          .filter(b => { const r = b.getBoundingClientRect(); return r.left < v.right && r.right > v.left && r.top < v.bottom && r.bottom > v.top; })
          .map(b => (b.classList.contains('opt') ? 'keuze ' : '') + b.textContent.trim()), vroeg.v);
        check(n, 'van opdracht 2 naar 3: op de plek van Volgende staat hoogstens een keuze' + (raak3.length ? ': ' + raak3.join(', ') : ''),
          raak3.every(t => t.indexOf('keuze ') === 0));
      }`
  });

  GEVALLEN.push({ regels: ['[2.4] ' + W + 'x' + H + ': De Beste Zet: elke keuze is 56 hoog, ook met een zet van twee regels'],
    code: `
      const n = '[2.4] ${W}x${H}: De Beste Zet: elke keuze is 56 hoog, ook met een zet van twee regels';
      await vers(${W}, ${H});
      await startOefening('best3');
      await page.evaluate(() => { setTask(null); setOptions(null); BD.arrows = []; buildBest3();
        const z = document.querySelector('.opt .o-move'); if (z) z.textContent = 'Paard e4 → f6, slaat pion'; });
      await page.waitForTimeout(300);
      const h = await page.evaluate(() => [...document.querySelectorAll('.opt')].map(o => o.getBoundingClientRect().height));
      check(n, 'drie keuzes van 56: ' + h.map(x => Math.round(x)).join(', '), h.length === 3 && h.every(x => Math.abs(x - 56) < 1));
      check(n, 'Deze kies ik! in beeld', binnen(await laatsteOnder(), ${W}, ${H}));`
  });

  GEVALLEN.push({ regels: ['[2.4] ' + W + 'x' + H + ': na twee missers bij mat in twee staat de eerste reden helemaal in beeld'],
    code: `
      const n = '[2.4] ${W}x${H}: na twee missers bij mat in twee staat de eerste reden helemaal in beeld';
      await vers(${W}, ${H});
      await startOefening('trucs');
      await page.evaluate(() => { const S = parseFEN('k7/8/2K5/8/8/8/8/7R w - - 0 1');
        const ans = ['c6b6'].map(k => ({ m: legalMoves(S).find(x => moveKey(x) === k), info: null }));
        session.S = S; session.task = { S, type: 'mat2', answers: ans, hintUsed: false }; session.phase = 'puzzle'; session.tries = 0;
        BD.mode = 'puzzle'; renderBoard(); });
      /* na elke foute zet speelt Turbo eerst zijn antwoord, na de tweede volgt het voorspelen */
      for (const k of ['h1h2', 'h1h3']) {
        await page.evaluate(k => { const m = legalMoves(session.S).find(x => moveKey(x) === k); onCell(m.from); onCell(m.to); }, k);
        await page.waitForTimeout(7000);
      }
      const reden = await rect('#taskBox .e-body p, #taskBox .e-body li'), onder = await rect('#onder');
      check(n, 'testopzet: de uitleg staat er', !!reden);
      check(n, 'de eerste reden helemaal in beeld', !!reden && !!onder && binnen(reden, ${W}, ${H}) && reden.bottom <= onder.bottom + 0.5);`
  });

  GEVALLEN.push({ regels: ['[2.2] ' + W + 'x' + H + ': het draakje van de denkmeter loopt niet door een lange spelzin'],
    code: `
      const n = '[2.2] ${W}x${H}: het draakje van de denkmeter loopt niet door een lange spelzin';
      await vers(${W}, ${H});
      await startPotje();
      await page.evaluate(() => { say('Kijk uit, een SPIES! 🍢 De koning moet vluchten, en dan pak je wat erachter staat. Wat doe je hiertegen?');
        document.getElementById('patience').classList.remove('hidden'); });
      await page.waitForTimeout(200);
      const t = await rect('#bubble'), s = await rect('#patDraak .turbo'), strook = await rect('#strook');
      check(n, 'testopzet: de zin en het draakje staan er', !!t && !!s && s.h > 8);
      check(n, 'het draakje staat onder de tekst', !!t && !!s && s.top >= t.bottom - 0.5);
      check(n, 'en helemaal in de strook', !!s && !!strook && s.bottom <= strook.bottom + 0.5);`
  });

  GEVALLEN.push({ regels: ['[2.5] ' + W + 'x' + H + ': de eindkaart past op het bord: winst met trofeeën, verlies, remise en een potje dat niet telt'],
    code: `
      const n = '[2.5] ${W}x${H}: de eindkaart past op het bord: winst met trofeeën, verlies, remise en een potje dat niet telt';
      for (const [naam, uitslag, telt] of [['winst', { over: true, result: 'w', reason: 'mat' }, true], ['verlies', { over: true, result: 'b', reason: 'mat' }, true],
          ['remise', { over: true, result: 'd', reason: 'pat' }, true], ['telt niet', { over: true, result: 'b', reason: 'opgave' }, false]]) {
        await vers(${W}, ${H});
        await startPotje();
        await page.evaluate(([u, telt]) => { const S = session.S;
          for (let i = 0; telt && i < 24; i++) { const ms = legalMoves(S); makeMove(S, ms[i % ms.length]); }
          endGame(u); }, [uitslag, telt]);
        await page.waitForTimeout(1500);
        const k = await page.evaluate(() => { const e = document.getElementById('eindkaart');
          return e && e.getClientRects().length ? { sh: e.scrollHeight, ch: e.clientHeight, t: e.innerText } : null; });
        check(n, naam + ': testopzet, de eindkaart staat er', !!k);
        check(n, naam + ': alles past, niets scrolt in de kaart (' + (k ? k.sh + ' in ' + k.ch : '') + ')', !!k && k.sh <= k.ch + 1);
        if (naam === 'winst') check(n, 'winst: met een trofee', !!k && /Winnaar|Eerste potje/.test(k.t));
      }`
  });
}

/* een uitleg die langer is dan zijn vak, toont onderaan een pijltje, ook als de rand precies tussen twee redenen valt;
   het gaat weg als het kind tot het eind scrolt, en het komt niet als alles past */
const REDENEN_VIER = ['De beste was B: Paard b1 → c3.',
  'A: Paard f3 → e5, slaat pion. Turbo speelt dan Paard c6 → e5, slaat paard, en niemand kan terugpakken: je bent 2 punten kwijt.',
  'B: Paard b1 → c3. Veilig: daarna kan Turbo niets winnen.', 'C: Pion a2 → a3. Niet fout, maar de beste zet doet meer.'];
for (const [W, H] of [[768, 1024], [375, 553]]) {
  const n = '[2.4] ' + W + 'x' + H + ': een uitleg die langer is dan zijn vak, toont een pijltje tot het kind tot het eind scrolt';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      const meer = () => page.evaluate(() => document.getElementById('onder').classList.contains('meer'));
      await vers(${W}, ${H});
      await startOefening('best3');
      await page.evaluate(r => { awardRound(0, 'Zo zit het', r); }, ${JSON.stringify(REDENEN_VIER)});
      await page.waitForTimeout(300);
      const u = await page.evaluate(() => { const e = document.querySelector('#onder .e-body'), o = document.getElementById('onder');
        const na = getComputedStyle(o, '::after');
        return e ? { meer: e.scrollHeight > e.clientHeight + 2, pijl: na.content !== 'none' && na.content !== 'normal', pijlOnder: parseFloat(na.bottom) } : null; });
      check(n, 'testopzet: de uitleg gaat verder dan het vak', !!u && u.meer);
      check(n, 'het pijltje staat er', await meer() && !!u && u.pijl);
      await page.evaluate(() => { const e = document.querySelector('#onder .e-body'); e.scrollTop = e.scrollHeight; });
      await page.waitForTimeout(200);
      check(n, 'tot het eind gescrold: geen pijltje', !(await meer()));
      await page.evaluate(() => { awardRound(0, 'Zo zit het', ['Een korte reden.']); });
      await page.waitForTimeout(300);
      check(n, 'past alles, dan geen pijltje', !(await meer()));` });
}

/* de kop van Thuis met de langste naam van een level en veel XP, op elke breedte waar een telefoon voor bestaat */
{
  const kop = '[2.2] van 360 tot 480 breed: in de kop staan de draak, het level en het tandwiel heel in beeld, ook bij Grootmeester';
  GEVALLEN.push({ regels: [kop], code: `
      const n = ${JSON.stringify(kop)};
      await vers(360, 800);
      await page.evaluate(() => { document.getElementById('lvlName').textContent = 'Grootmeester'; document.getElementById('xpNum').textContent = '12345'; });
      for (const W of [360, 375, 390, 399, 400, 402, 414, 430, 440, 449, 450, 480]) {
        await page.setViewportSize({ width: W, height: 800 });
        for (const s of ['.logo-draak', '#lvlChip', '#setBtn']) check(n, W + ' breed: ' + s + ' in beeld', binnen(await rect(s), W, 800));
      }` });
}

/* de tekening van Turbo: overal echt getekend, in zijn regel of vak, en een tik erop telt als een tik op de knop eromheen */
for (const [W, H] of [[360, 640], [375, 553], [768, 1004]]) {
  const thuis = '[9.8] ' + W + 'x' + H + ': Turbo staat getekend op Thuis, en maakt geen regel hoger of knop breder';
  GEVALLEN.push({ regels: [thuis], code: `
      const n = ${JSON.stringify(thuis)};
      await vers(${W}, ${H});
      await page.evaluate(() => { setPref('weekGoal', { kind: 'potjes', n: 3, lvl: 2 }); addBadge('turbo2'); P.shownBadges.push('turbo2'); saveP(); renderHome(); });
      const m = await page.evaluate(() => {
        const vak = e => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, h: r.height, w: r.width }; };
        return [['.logo-draak', null], ['.groet-draak', null], ['#spelTurbo .mc-emoji', '#spelTurbo'], ['#weekStrip .ws-txt', '#weekStrip']].map(([s, om]) => {
          const svg = document.querySelector(s + ' .turbo');
          return svg && { s, svg: vak(svg), vorm: vak(svg.querySelector('use')), om: vak(document.querySelector(om || s)) };
        });
      });
      for (const x of m) {
        check(n, 'er staat een tekening', !!x);
        if (!x) continue;
        check(n, x.s + ': de vormen zijn er (' + Math.round(x.vorm.w) + ' breed)', x.vorm.w > 10 && x.vorm.h > 10);
        check(n, x.s + ': binnen zijn vak', x.svg.l >= x.om.l - 0.5 && x.svg.r <= x.om.r + 0.5 && x.svg.t >= x.om.t - 0.5 && x.svg.b <= x.om.b + 0.5);
      }
      const breed = await page.evaluate(() => ['#spelTurbo', '#spelVriend'].map(s => document.querySelector(s + ' .mc-emoji').getBoundingClientRect().width));
      check(n, 'naast "Tegen Turbo" even breed als de emoji op de andere knop (' + breed + ')', Math.abs(breed[0] - breed[1]) <= 0.5);
      const hoog = await page.evaluate(() => { const e = document.querySelector('#weekStrip .ws-txt'), met = e.getBoundingClientRect().height;
        const svg = e.querySelector('.turbo'); svg.style.visibility = 'hidden'; svg.style.height = '1px'; svg.style.margin = '0'; const zonder = e.getBoundingClientRect().height; return [met, zonder]; });
      check(n, 'de regel van het weekdoel wordt niet hoger (' + hoog + ')', Math.abs(hoog[0] - hoog[1]) <= 1);
      await klik('#tabIk');
      await page.waitForTimeout(200);
      const tegels = await page.evaluate(() => ['potje', 'turbo2', 'winst'].map(id => { const k = document.querySelector('[data-badge="' + id + '"] .b-e'); return k.getBoundingClientRect().height; }));
      check(n, 'het plaatje van de trofee is even hoog als de andere (' + tegels + ')', Math.abs(tegels[1] - tegels[0]) <= 1);` });
  const tik = '[9.9] ' + W + 'x' + H + ': een tik op Turbo zelf kiest hem als weekdoel, in de gekozen kleur';
  GEVALLEN.push({ regels: [tik], code: `
      const n = ${JSON.stringify(tik)};
      await vers(${W}, ${H});
      await page.evaluate(() => { setPref('weekGoal', { kind: 'potjes', n: 3, lvl: 1 }); goalFlow(); });
      await page.waitForTimeout(400);
      const aan = () => page.evaluate(() => { const k = document.querySelector('#goalSub .chip.on'); return k && k.dataset.lvl; });
      check(n, 'testopzet: Slaapkop staat aan (' + await aan() + ')', await aan() === '1');
      await page.evaluate(() => document.querySelector('#goalSub .turbo').scrollIntoView({ block: 'center' }));
      const s = await rect('#goalSub .turbo');
      await page.mouse.click(s.left + s.w / 2, s.top + s.h / 2);
      await page.waitForTimeout(200);
      check(n, 'nu staat Turbo aan (' + await aan() + ')', await aan() === '2');
      check(n, 'en het doel zegt het met zijn tekening', await page.evaluate(() => !!document.querySelector('#goalPreview .turbo')));` });
}

/* de lof en Turbo's zin passen samen in de drie regels van de strook tot de grens van 100 tekens: het langste paar dat
   mag, op het smalste scherm */
for (const [W, H] of [[360, 640], [375, 553]]) {
  const n = '[5.11] ' + W + 'x' + H + ': het langste paar van lof en zin dat de app samen toont, past in de strook';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H});
      await startPotje();
      const r = await page.evaluate(() => {
        const paren = ['Het was mijn paard. Kijk uit, een PENNING! 📌 Achter het paard staat de dame. Wat doe je hiertegen?',
          'Goed voorspeld! Kijk uit, een VORK! 🍴 Eén zet valt dame en toren tegelijk aan. Wat doe je hiertegen?',
          'Goed voorspeld! Ik pak je toren op d4 (5 punten). Pak je terug, dan krijg je maar 3 punten.'];
        const t = document.querySelector('#strook .s-txt'), b = document.getElementById('bubble'), uit = [];
        for (const p of paren) { say(p); uit.push({ p, lang: Array.from(p).length, past: t.scrollHeight <= t.clientHeight + 1 && b.getBoundingClientRect().bottom <= t.getBoundingClientRect().bottom + 0.5 }); }
        return uit;
      });
      for (const x of r) {
        check(n, 'testopzet: hoogstens 100 tekens (' + x.lang + ')', x.lang <= 100);
        check(n, 'past heel in de strook: ' + x.p, x.past);
      }` });
}

/* de momenten met de langste zin en de langste regel voor de volgende keer; die zinnen zegt de strook bij de eerste en
   de laatste stap van het leermoment */
const LANGSTE_MOMENTEN = [['het langste moment', { kind: 'hang', moveNo: 23, stuk: 'loper', naar: 'f4', defender: 'loper', piece: 'paard', sq: 'e5', points: 3, used: true }],
  ['de langste regel voor de volgende keer', { kind: 'hang', moveNo: 23, piece: 'paard', sq: 'e5', points: 3, used: true }]];
/* de volste eindkaart van een potje tegen Turbo past op een klein bord: een winst op een niveau
   waar Turbo moe is, drie nieuwe trofeeën, een nieuw level en de knop naar het moment, met de langste tekst die hij
   kan hebben; de zin dat Turbo moe is staat in de strook, heel, en het bord blijft staan */
const KNOPPEN_NAAR_MOMENT = [['Leermoment', { kind: 'hang', moveNo: 23, piece: 'paard', sq: 'e5', points: 3, used: true }],
  ['Dit was een topzet', { kind: 'goed', moveNo: 23, piece: 'dame', winst: 900, gain: 950, used: true }]];
for (const [W, H] of [[375, 553], [360, 640], [375, 647]]) {
  const n = '[2.5] ' + W + 'x' + H + ': de volste eindkaart tegen Turbo past: titel, de knop naar het moment, trofeeën en beide knoppen in beeld, Turbo\'s moe-zin heel in de strook';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      for (const [wat, moment] of ${JSON.stringify(KNOPPEN_NAAR_MOMENT)}) {
      await vers(${W}, ${H});
      await startPotje();
      const voor = await rect('#board');
      await page.evaluate(moment => { const S = session.S;
        for (let i = 0; i < 24; i++) { const ms = legalMoves(S); makeMove(S, ms[i % ms.length]); }
        ensureDay(); P.day.winsByLvl[session.level] = 2;
        const lang = LEVELS.reduce((a, b, i) => b.n.length > LEVELS[a].n.length ? i : a, 1);
        /* het level met de langste naam als vierde ding op de kaart (een level met een poort haalt de proef niet echt) */
        P.lastLevel = levelIdx(P.xp + 15); bewaarVoorKaart({ e: LEVELS[lang].g, n: 'Level ' + LEVELS[lang].n });
        /* precies drie nieuwe trofeeën en een level: alle andere staan al getoond */
        BADGES.forEach(b => { P.badges[b.id] = true; if (!P.shownBadges.includes(b.id)) P.shownBadges.push(b.id); });
        BADGES.slice(0, 3).forEach(b => bewaarVoorKaart(b));
        sleutelMoment = () => moment;
        endGame({ over: true, result: 'w', reason: 'mat' }); }, moment);
      await page.waitForTimeout(1600);
      const k = await page.evaluate(wat => { const e = document.getElementById('eindkaart'); if (!e || !e.getClientRects().length) return null;
        const r = x => { const b = x.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, w: b.width, h: b.height }; };
        const st = document.querySelector('#strook .s-txt'), b = document.getElementById('bubble');
        const leer = [...e.querySelectorAll('.btn')].find(x => x.textContent.includes(wat));
        return { sh: e.scrollHeight, ch: e.clientHeight, kaart: r(e), titel: r(e.querySelector('h2')), knoppen: [...e.querySelectorAll('.ek-btns .btn')].map(r),
          leer: leer ? r(leer) : null, trofeeen: e.querySelectorAll('.ek-badge').length, tekst: e.innerText,
          strook: b.textContent, strookPast: st.scrollHeight <= st.clientHeight + 1 && b.getBoundingClientRect().bottom <= st.getBoundingClientRect().bottom + 0.5 }; }, wat);
      check(n, wat + ', testopzet: de eindkaart met vier dingen erop en de knop', !!k && k.trofeeen === 4 && !!k.leer);
      if (!k) continue;
      const binnenKaart = x => x.top >= k.kaart.top - 0.5 && x.bottom <= k.kaart.bottom + 0.5;
      check(n, wat + ': niets scrolt in de kaart (' + k.sh + ' in ' + k.ch + ')', k.sh <= k.ch + 1);
      check(n, wat + ': de titel in beeld', binnen(k.titel, ${W}, ${H}) && binnenKaart(k.titel));
      check(n, wat + ': de knop in de kaart, in beeld en minstens 44 hoog', !!k.leer && binnen(k.leer, ${W}, ${H}) && binnenKaart(k.leer) && k.leer.h >= 44);
      check(n, wat + ': beide knoppen in de kaart, in beeld en minstens 44 hoog', k.knoppen.length === 2 && k.knoppen.every(x => binnen(x, ${W}, ${H}) && binnenKaart(x) && x.h >= 44));
      check(n, wat + ': de moe-zin staat niet op de kaart', k.tekst.indexOf('Ik ben moe') < 0);
      check(n, wat + ': de moe-zin staat heel in de strook (' + k.strook + ')', /^Ik ben moe van al dat verliezen/.test(k.strook) && k.strookPast);
      check(n, wat + ': het bord bleef staan', gelijk(voor, await rect('#board')));
      }` });
}

/* de eindkaart van een potje dat al telde: in plaats van de XP de langste zin die daar kan staan (het grootste merk dat
   te lezen is, 999 XP), met de knop naar het moment, drie nieuwe trofeeën en een level */
for (const [W, H] of [[375, 553], [360, 640], [375, 647]]) {
  const n = '[7.5.4] ' + W + 'x' + H + ': de eindkaart van een potje dat al telde past: de uitslag, de knop naar het moment, de zin dat het potje al telde, trofeeën en beide knoppen in beeld';
  const potje = JSON.stringify({ v: 2, games: { 3: { level: 3, moves: ['e2e4', 'f7f6', 'd2d4', 'g7g5'], tips: 3, drawAsked: null,
    started: Date.now() - 600000, updated: Date.now() - 60000, patXP: 0, herhaalGezegd: null, geteld: { xp: 999 } } } });
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      const rustig = JSON.parse(DOC);
      rustig.lww.guard = { v: false, t: 1 };
      rustig.lww.predict = { v: false, t: 1 };
      await vers(${W}, ${H}, { schaakheld1: JSON.stringify(rustig), 'schaakheld-potje': ${JSON.stringify(potje)} });
      await klik('#verderKaart');
      await page.waitForTimeout(500);
      check(n, 'testopzet: het potje gaat verder', await page.evaluate(() => !!session && session.S.hist.length === 4));
      const voor = await rect('#board');
      await page.evaluate(moment => {
        const lang = LEVELS.reduce((a, b, i) => b.n.length > LEVELS[a].n.length ? i : a, 1);
        P.lastLevel = levelIdx(P.xp); bewaarVoorKaart({ e: LEVELS[lang].g, n: 'Level ' + LEVELS[lang].n });
        BADGES.forEach(b => { P.badges[b.id] = true; if (!P.shownBadges.includes(b.id)) P.shownBadges.push(b.id); });
        BADGES.slice(0, 3).forEach(b => bewaarVoorKaart(b));
        sleutelMoment = () => moment;
      }, ${JSON.stringify(KNOPPEN_NAAR_MOMENT[0][1])});
      await zet('d1h5');
      await page.waitForTimeout(1600);
      const k = await page.evaluate(() => { const e = document.getElementById('eindkaart'); if (!e || !e.getClientRects().length) return null;
        const r = x => { const b = x.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, w: b.width, h: b.height }; };
        const zin = [...e.querySelectorAll('p')].find(x => x.textContent.includes('Dit potje telde'));
        const leer = [...e.querySelectorAll('.btn')].find(x => x.textContent.includes('Leermoment'));
        return { sh: e.scrollHeight, ch: e.clientHeight, kaart: r(e), titel: r(e.querySelector('h2')), knoppen: [...e.querySelectorAll('.ek-btns .btn')].map(r),
          leer: leer ? r(leer) : null, zin: zin ? r(zin) : null, zinTekst: zin ? zin.textContent : '', trofeeen: e.querySelectorAll('.ek-badge').length }; });
      check(n, 'testopzet: de eindkaart met vier dingen erop en de knop', !!k && k.trofeeen === 4 && !!k.leer);
      check(n, 'de zin dat het potje al telde (' + (k ? k.zinTekst : '') + ')', !!k && /^Dit potje telde de eerste keer al\\. Die 999\\sXP heb je nog!$/.test(k.zinTekst));
      if (k) {
        const binnenKaart = x => !!x && x.top >= k.kaart.top - 0.5 && x.bottom <= k.kaart.bottom + 0.5;
        check(n, 'niets scrolt in de kaart (' + k.sh + ' in ' + k.ch + ')', k.sh <= k.ch + 1);
        check(n, 'de titel in beeld', binnen(k.titel, ${W}, ${H}) && binnenKaart(k.titel));
        check(n, 'de zin heel in de kaart en in beeld', binnen(k.zin, ${W}, ${H}) && binnenKaart(k.zin));
        check(n, 'de knop naar het moment in de kaart, in beeld en minstens 44 hoog', binnen(k.leer, ${W}, ${H}) && binnenKaart(k.leer) && k.leer.h >= 44);
        check(n, 'beide knoppen in de kaart, in beeld en minstens 44 hoog', k.knoppen.length === 2 && k.knoppen.every(x => binnen(x, ${W}, ${H}) && binnenKaart(x) && x.h >= 44));
      }
      check(n, 'het bord bleef staan', gelijk(voor, await rect('#board')));
      await foto('7.5.4-${W}x${H}');` });
}

/* het bord bekijken na het einde: de knop onder het bord past zonder dat het scherm scrolt, met de kaart opzij staat het
   hele bord op zijn plek met Uitslag eronder, en het venster na een openingsles past met zijn vier knoppen */
for (const [W, H] of KLEIN) {
  const n = '[2.9] ' + W + 'x' + H + ': na het einde passen Bekijk het bord en Uitslag onder het bord, het bord staat heel in beeld, en het venster na een les past';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H});
      await startPotje();
      const voor = await rect('#board');
      await page.evaluate(() => endGame({ over: true, result: 'w', reason: 'mat' }));
      await page.waitForTimeout(1600);
      const knop = tekst => page.evaluate(t => { const b = [...document.querySelectorAll('#actionRow .btn')].find(x => x.textContent.includes(t));
        if (!b || !b.getClientRects().length) return null;
        const r = b.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height }; }, tekst);
      const scrolt = () => page.evaluate(() => { const p = document.getElementById('play');
        return p.scrollHeight > p.clientHeight + 0.5 || document.scrollingElement.scrollHeight > innerHeight + 0.5; });
      await foto('2.9-${W}x${H}-kaart');
      const bk = await knop('Bekijk het bord');
      check(n, 'Bekijk het bord onder het bord, in beeld en minstens 44 hoog', !!bk && binnen(bk, ${W}, ${H}) && bk.h >= 44);
      check(n, 'met de kaart scrolt er niets', !(await scrolt()));
      await page.evaluate(() => bekijkBord());
      await page.waitForTimeout(100);
      await foto('2.9-${W}x${H}-bord');
      check(n, 'de kaart ligt opzij', await page.evaluate(() => !document.getElementById('eindkaart').getClientRects().length));
      const bord = await rect('#board'), ui = await knop('Uitslag');
      check(n, 'het hele bord in beeld en op zijn plek', binnen(bord, ${W}, ${H}) && gelijk(voor, bord));
      check(n, 'Uitslag in beeld en minstens 44 hoog', !!ui && binnen(ui, ${W}, ${H}) && ui.h >= 44);
      check(n, 'met het bord scrolt er niets', !(await scrolt()));
      await page.evaluate(() => { goHome(); startOpening('coach'); });
      await page.waitForTimeout(300);
      await page.evaluate(() => openingEnd());
      await page.waitForTimeout(600);
      await foto('2.9-${W}x${H}-les');
      const v = await page.evaluate(() => [...document.querySelectorAll('#modalBox .m-btns .btn')].map(b => { const r = b.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height }; }));
      check(n, 'het venster na een les: vier knoppen, allemaal in beeld en minstens 44 hoog', v.length === 4 && v.every(x => binnen(x, ${W}, ${H}) && x.h >= 44));
      await page.evaluate(() => document.getElementById('opBord').click());
      await page.waitForTimeout(200);
      await foto('2.9-${W}x${H}-lesbord');
      const onder = await page.evaluate(() => { const o = document.getElementById('onder'); return o.scrollHeight <= o.clientHeight + 0.5; });
      const ui2 = await knop('Uitslag'), bord2 = await rect('#board');
      check(n, 'na de les met het venster opzij: het bord heel in beeld, Uitslag in beeld, en niets scrolt', binnen(bord2, ${W}, ${H}) &&
        !!ui2 && binnen(ui2, ${W}, ${H}) && onder && !(await scrolt()));` });
}

/* Zet terug na het einde staat naast Bekijk het bord, op de plek van Zet terug tijdens het potje: beide knoppen passen met
   hun tekst, de kaart bedekt ze niet, en het bord staat waar het tijdens het potje stond. Een kind tikt op de plek van de
   knop; een tweede snelle tik daar raakt weer Zet terug, nooit de Speurbril. Twee snelle tikken op Uitslag, waar daarna Zet
   terug staat, nemen niets terug. Ook op een brede maat, waar de rij in de zijkolom staat. */
for (const [W, H] of [[360, 640], [375, 647], [375, 553], [1024, 748]]) {
  const n5 = '[7.9.5] ' + W + 'x' + H + ': na het einde staan Bekijk het bord en Zet terug naast elkaar onder het bord, in beeld, niet bedekt en minstens 44 hoog, niets scrolt en het bord blijft staan; na Zet terug ook';
  const n6 = '[7.9.6] ' + W + 'x' + H + ': Zet terug na het einde staat precies waar Zet terug tijdens het potje staat, Bekijk het bord waar de andere twee hulpjes staan, en een tweede tik op die plek neemt nog eens terug zonder Speurbril';
  const n8 = '[7.9.8] ' + W + 'x' + H + ': twee snelle tikken op Uitslag, op de plek waar daarna Zet terug staat, nemen niets terug: de kaart ligt er weer met Zet terug';
  GEVALLEN.push({ regels: [n5, n6, n8], code: `
      const n5 = ${JSON.stringify(n5)}, n6 = ${JSON.stringify(n6)}, n8 = ${JSON.stringify(n8)};
      await vers(${W}, ${H});
      await startPotje();
      const voor = await rect('#board');
      await page.evaluate(() => { const S = session.S;
        for (const k of ['e2e4', 'f7f6', 'd2d4', 'g7g5']) makeMove(S, legalMoves(S).find(x => moveKey(x) === k));
        nieuweStand(S); renderBoard(); });
      await zet('d1h5');
      await page.waitForTimeout(1600);
      const knoppen = () => page.evaluate(() => [...document.querySelectorAll('#actionRow .btn')].filter(b => b.getClientRects().length).map(b => {
        const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { t: b.textContent, top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height,
          past: b.scrollWidth <= b.clientWidth + 1, raak: !!e && b.contains(e) }; }));
      const scrolt = () => page.evaluate(() => { const p = document.getElementById('play');
        return p.scrollHeight > p.clientHeight + 0.5 || document.scrollingElement.scrollHeight > innerHeight + 0.5; });
      const stand = () => page.evaluate(() => ({ zetten: session.S.hist.length, tips: session.tips, kaart: !!document.getElementById('eindkaart').getClientRects().length }));
      await foto('7.9.5-${W}x${H}-kaart');
      const rij = await knoppen(), bk = rij.find(x => x.t.includes('Bekijk het bord')), zt = rij.find(x => x.t.includes('Zet terug'));
      check(n5, 'testopzet: de eindkaart staat er', (await stand()).kaart);
      check(n5, 'onder het bord precies Bekijk het bord en Zet terug (' + rij.map(x => x.t).join(' | ') + ')', rij.length === 2 && !!bk && !!zt);
      check(n5, 'beide in beeld en minstens 44 hoog', !!bk && !!zt && [bk, zt].every(x => binnen(x, ${W}, ${H}) && x.h >= 44));
      check(n5, 'naast elkaar, Zet terug rechts', !!bk && !!zt && Math.abs(bk.top - zt.top) < 0.5 && zt.left >= bk.right);
      check(n5, 'de tekst van beide knoppen past', !!bk && !!zt && bk.past && zt.past);
      check(n5, 'de kaart bedekt ze niet: midden op elke knop ligt die knop', !!bk && !!zt && bk.raak && zt.raak);
      check(n5, 'niets scrolt', !(await scrolt()));
      check(n5, 'het bord staat waar het tijdens het potje stond', gelijk(voor, await rect('#board')));
      const x = zt ? (zt.left + zt.right) / 2 : 1, y = zt ? (zt.top + zt.bottom) / 2 : 1;
      if (bk) await page.mouse.click((bk.left + bk.right) / 2, (bk.top + bk.bottom) / 2);
      await page.waitForTimeout(200);
      const ui = (await knoppen()).find(b => b.t.includes('Uitslag'));
      check(n8, 'testopzet: de kaart ligt opzij, en de plek van Zet terug ligt op Uitslag', !(await stand()).kaart && !!ui && x >= ui.left && x <= ui.right && y >= ui.top && y <= ui.bottom);
      await page.mouse.click(x, y);
      await page.mouse.click(x, y);
      await page.waitForTimeout(100);
      const rij8 = await knoppen(), na8 = await stand();
      check(n8, 'de kaart ligt er weer met Bekijk het bord en Zet terug, en er is niets teruggenomen (' + na8.zetten + ', ' + rij8.map(b => b.t).join(' | ') + ')',
        na8.kaart && na8.zetten === 5 && rij8.length === 2 && rij8.some(b => b.t.includes('Zet terug')));
      await page.waitForTimeout(600);
      await page.mouse.click(x, y);
      const hulp = await knoppen(), na1 = await stand();
      const hz = hulp.find(b => b.t.includes('Zet terug')), dw = hulp.find(b => b.t.includes('Denkwolk')), sb = hulp.find(b => b.t.includes('Speurbril'));
      await foto('7.9.5-${W}x${H}-terug');
      check(n5, 'de tik op de plek van Zet terug nam een halve zet terug (' + na1.zetten + ')', na1.zetten === 4);
      check(n5, 'na Zet terug: de kaart is weg en de drie hulpjes staan in beeld, niet bedekt en minstens 44 hoog (' + hulp.map(b => b.t).join(' | ') + ')',
        !na1.kaart && hulp.length === 3 && hulp.every(b => binnen(b, ${W}, ${H}) && b.h >= 44 && b.raak));
      check(n5, 'na Zet terug: de zin past heel in de strook', await page.evaluate(() => { const st = document.querySelector('#strook .s-txt'), b = document.getElementById('bubble');
        return /je zet is terug/.test(b.textContent) && st.scrollHeight <= st.clientHeight + 1 && b.getBoundingClientRect().bottom <= st.getBoundingClientRect().bottom + 0.5; }));
      check(n5, 'na Zet terug: niets scrolt en het bord staat nog op zijn plek', !(await scrolt()) && gelijk(voor, await rect('#board')));
      check(n6, 'Zet terug na het einde stond precies waar Zet terug tijdens het potje staat, met hetzelfde label', !!zt && !!hz && gelijk(zt, hz) && zt.t === hz.t);
      check(n6, 'Bekijk het bord stond waar Denkwolk en Speurbril samen staan', !!bk && !!dw && !!sb && Math.abs(bk.left - dw.left) < 0.5 &&
        Math.abs(bk.right - sb.right) < 0.5 && Math.abs(bk.top - dw.top) < 0.5 && Math.abs(bk.h - dw.h) < 0.5);
      await page.mouse.click(x, y);
      await page.waitForTimeout(300);
      const na2 = await stand();
      check(n6, 'een tweede tik op dezelfde plek nam nog twee halve zetten terug, en de Speurbril houdt er drie (' + na2.zetten + ', ' + na2.tips + ')',
        na2.zetten === 2 && na2.tips === 3);` });
}

/* het leermoment bekijken: de knop past op de kaart, en bij elke stap staat het hele bord op zijn plek, past de zin in de
   strook en staan de twee knoppen onder het bord in beeld. Hier loopt de animatie van een zet echt, dus ook een tweede
   tik op Verder en Uitslag midden in een zet. De zetten van het kind krijgen hun kosten zoals tijdens een potje. */
for (const [W, H] of KLEIN) {
  const n = '[2.10] ' + W + 'x' + H + ': het leermoment bekijken: de knop op de kaart en bij elke stap het bord, de zin en de knoppen in beeld, zonder scrollen';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H});
      await startPotje();
      const voor = await rect('#board');
      await page.evaluate(() => { const S = session.S, zetten = ['e2e4', 'f7f6', 'f1a6', 'b7a6', 'd2d4', 'g7g5', 'd1h5'];
        zetten.forEach((k, i) => { const m = legalMoves(S).find(x => moveKey(x) === k);
          if (S.turn === 'w' && i < zetten.length - 1) session.kosten[S.hist.length] = kostVan(moveCost(S, m));
          makeMove(S, m); });
        renderBoard();
        endGame({ over: true, result: 'w', reason: 'mat' }); });
      await page.waitForTimeout(1600);
      const knopIn = (sel, t) => page.evaluate(([sel, t]) => { const b = [...document.querySelectorAll(sel)].find(x => x.textContent.includes(t));
        if (!b || !b.getClientRects().length) return null;
        const r = b.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height }; }, [sel, t]);
      const tik = (sel, t) => page.evaluate(([sel, t]) => [...document.querySelectorAll(sel)].find(x => x.textContent.includes(t)).click(), [sel, t]);
      const scrolt = () => page.evaluate(() => { const p = document.getElementById('play');
        return p.scrollHeight > p.clientHeight + 0.5 || document.scrollingElement.scrollHeight > innerHeight + 0.5; });
      const strookPast = () => page.evaluate(() => { const st = document.querySelector('#strook .s-txt'), b = document.getElementById('bubble');
        return st.scrollHeight <= st.clientHeight + 1 && b.getBoundingClientRect().bottom <= st.getBoundingClientRect().bottom + 0.5; });
      await foto('2.10-${W}x${H}-kaart');
      const bz = await knopIn('#eindkaart .btn', 'Leermoment');
      check(n, 'Leermoment op de kaart, in beeld en minstens 44 hoog', !!bz && binnen(bz, ${W}, ${H}) && bz.h >= 44);
      check(n, 'niets scrolt in de kaart', await page.evaluate(() => { const e = document.getElementById('eindkaart'); return e.scrollHeight <= e.clientHeight + 1; }));
      await tik('#eindkaart .btn', 'Leermoment');
      for (let stap = 1; stap <= 4; stap++) {
        await page.waitForTimeout(stap === 1 ? 300 : 1500);
        await foto('2.10-${W}x${H}-stap' + stap);
        const bord = await rect('#board');
        check(n, 'stap ' + stap + ': het hele bord in beeld en op zijn plek', binnen(bord, ${W}, ${H}) && gelijk(voor, bord));
        check(n, 'stap ' + stap + ': de zin past heel in de strook', await strookPast());
        const eerste = await knopIn('#actionRow .btn', stap < 4 ? 'Verder' : 'Nog eens'), ui = await knopIn('#actionRow .btn', 'Uitslag');
        check(n, 'stap ' + stap + ': beide knoppen onder het bord in beeld en minstens 44 hoog', !!eerste && !!ui && [eerste, ui].every(x => binnen(x, ${W}, ${H}) && x.h >= 44));
        check(n, 'stap ' + stap + ': niets scrolt', !(await scrolt()));
        if (stap < 4) await tik('#actionRow .btn', 'Verder');
      }
      const stand = () => page.evaluate(() => ({ zetten: session.S.hist.length, strook: document.getElementById('bubble').textContent, pijlen: BD.arrows.length,
        kaart: !!document.getElementById('eindkaart').getClientRects().length, geesten: document.querySelectorAll('.ghost').length }));
      await tik('#actionRow .btn', 'Uitslag');
      await page.waitForTimeout(300);
      const terug = await stand();
      check(n, 'Uitslag: de kaart op het bord zoals het eindigde, en de strook zegt weer Gewonnen!', terug.kaart && terug.zetten === 7 && terug.strook === 'Gewonnen!' && terug.pijlen === 0);
      await tik('#eindkaart .btn', 'Leermoment');
      await page.waitForTimeout(300);
      check(n, 'testopzet: de animatie loopt echt', await page.evaluate(() => !RM));
      const vliegend = await page.evaluate(() => { const b = () => [...document.querySelectorAll('#actionRow .btn')].find(x => x.textContent.includes('Verder'));
        b().click(); b().click(); return document.querySelectorAll('.ghost').length; });
      check(n, 'twee tikken op Verder: één stuk vliegt (' + vliegend + ')', vliegend === 1);
      await page.waitForTimeout(1500);
      const twee = await stand();
      check(n, 'en de zet staat één keer, bij stap 2 (' + twee.zetten + ', ' + twee.strook + ')', twee.zetten === 3 && /^Je loper ging naar a6/.test(twee.strook) && twee.geesten === 0);
      await tik('#actionRow .btn', 'Uitslag');
      await page.waitForTimeout(300);
      await tik('#eindkaart .btn', 'Leermoment');
      await page.waitForTimeout(300);
      await page.evaluate(() => { [...document.querySelectorAll('#actionRow .btn')].find(x => x.textContent.includes('Verder')).click();
        [...document.querySelectorAll('#actionRow .btn')].find(x => x.textContent.includes('Uitslag')).click(); });
      await page.waitForTimeout(1500);
      const midden = await stand();
      check(n, 'Uitslag midden in een zet: de zet valt weg en de kaart staat op het bord zoals het eindigde (' + midden.zetten + ')',
        midden.kaart && midden.zetten === 7 && midden.strook === 'Gewonnen!' && midden.pijlen === 0 && midden.geesten === 0);` });
}

/* De langste zin van elke soort les (die zegt de strook bij stap 2) en van elke stap: jouw zet, de betere zet en de regel
   voor de volgende keer, met de langste zetnaam die er is en getallen van twee cijfers. Gemeten in de strook terwijl het
   leermoment openstaat. */
const LANGE_ZET = 'Pion b7 → a8, slaat toren, promotie';
const LANGSTE_LESSEN = LANGSTE_MOMENTEN.map(x => x[1]).concat([
  { kind: 'hang', moveNo: 123, stuk: 'loper', naar: 'f4', defender: 'loper', piece: 'paard', sq: 'e5', points: 3, used: false },
  { kind: 'hang', moveNo: 123, self: true, piece: 'paard', sq: 'e5', points: 3, used: false },
  { kind: 'mat', moveNo: 123, matIn: 1, strafNaam: LANGE_ZET }, { kind: 'mat', moveNo: 123, matIn: 3, strafNaam: LANGE_ZET },
  { kind: 'remise', moveNo: 123, reden: 'pat', punish: null }, { kind: 'remise', moveNo: 123, reden: 'herhaling', punish: null },
  { kind: 'remise', moveNo: 123, reden: '50', punish: null }, { kind: 'remise', moveNo: 123, reden: 'materiaal', punish: null },
  { kind: 'remise', moveNo: 123, reden: 'pat', punish: 'a1f1' },
  { kind: 'gemist', moveNo: 123, mateWith: 'b7a8', matIn: 1, matNaam: LANGE_ZET }, { kind: 'gemist', moveNo: 123, mateWith: 'b7a8', matIn: 3, matNaam: LANGE_ZET },
  { kind: 'gemist', moveNo: 123, piece: 'paard', sq: 'e5', winst: 1200 },
  { kind: 'ruil', moveNo: 123, geslagen: 'paard', sq: 'e5', verlies: 1200, used: true }, { kind: 'ruil', moveNo: 123, geslagen: 'paard', sq: 'e5', verlies: 1200, used: false },
  { kind: 'slag', moveNo: 123, piece: 'paard', sq: 'e5', by: 'paard', verlies: 1200, used: true, terug: false },
  { kind: 'slag', moveNo: 123, piece: 'paard', sq: 'e5', by: 'paard', verlies: 1200, used: false },
  { kind: 'verlies', moveNo: 123, verlies: 1200 }, { kind: 'beter', moveNo: 123, winst: 1200, bestNaam: LANGE_ZET }, { kind: 'stil', moveNo: 123 },
  { kind: 'goed', moveNo: 123, stuk: 'paard', doelen: ['koning', 'toren'], pattern: true }]).concat(
  ...[true, false].map(used => [
    { kind: 'truc', moveNo: 123, truc: 'vork', stukTurbo: 'koning', doelen: ['toren', 'paard'], used },
    { kind: 'truc', moveNo: 123, truc: 'penning', stukTurbo: 'toren', doelen: ['paard', 'koning'], used },
    { kind: 'truc', moveNo: 123, truc: 'spies', stukTurbo: 'loper', doelen: ['koning', 'toren'], used },
    { kind: 'truc', moveNo: 123, truc: 'aftrekaanval', stukTurbo: 'toren', doelen: ['paard'], used }]));
for (const [W, H] of KLEIN) {
  const n = '[7.4.10] ' + W + 'x' + H + ': de langste zin van elke soort les en van elke stap past heel in de strook';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H});
      await startPotje();
      await page.evaluate(() => { const S = session.S;
        ['e2e4', 'f7f6', 'f1a6', 'b7a6'].forEach(k => { const m = legalMoves(S).find(x => moveKey(x) === k);
          if (S.turn === 'w') session.kosten[S.hist.length] = kostVan(moveCost(S, m));
          makeMove(S, m); });
        renderBoard();
        endGame({ over: true, result: 'b', reason: 'opgave' }); });
      await page.waitForTimeout(1600);
      await klikTekst(/Leermoment/);
      await page.waitForTimeout(300);
      check(n, 'testopzet: het leermoment staat open', await page.evaluate(() => !!momentLoop));
      const uit = await page.evaluate(([lessen, zet]) => {
        const zinnen = ['Zet 123, jouw zet: <b>' + zet + '</b>.', 'Beter was: <b>' + zet + '</b>.'];
        for (const k of lessen) { const t = momentTekst(k); zinnen.push(k.kind === 'goed' ? t.tekst : t.zin); if (t.volgende) zinnen.push(t.volgende); }
        const st = document.querySelector('#strook .s-txt'), b = document.getElementById('bubble');
        return zinnen.map(p => { say(p); return { p, past: !/undefined/.test(p) && st.scrollHeight <= st.clientHeight + 1 && b.getBoundingClientRect().bottom <= st.getBoundingClientRect().bottom + 0.5 }; });
      }, [${JSON.stringify(LANGSTE_LESSEN)}, ${JSON.stringify(LANGE_ZET)}]);
      check(n, 'testopzet: een zin voor elke stap en elke soort (' + uit.length + ')', uit.length >= 60);
      for (const x of uit) check(n, 'past heel in de strook: ' + x.p, x.past);` });
}

/* de volste eindkaart van een potje zonder les waarin elke zet kosten heeft, met elk van de twee zinnen: drie nieuwe
   trofeeën, een nieuw level, en na een winst Turbo die moe is */
for (const [W, H] of [[375, 553], [360, 640], [375, 647]]) {
  const n = '[7.4.11] ' + W + 'x' + H + ': de volste eindkaart zonder les past met elk van de twee zinnen, zonder scrollen, en het bord blijft staan';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      for (const [uitslag, zin] of [[{ over: true, result: 'w', reason: 'mat' }, 'Netjes gespeeld: ik zag geen grote fout.'],
        [{ over: true, result: 'b', reason: 'opgave' }, 'Ik zag geen grote fout: het ging in kleine stapjes mis.']]) {
      await vers(${W}, ${H});
      await startPotje();
      const voor = await rect('#board');
      await page.evaluate(uitslag => { const S = session.S;
        ['e2e4', 'e7e5', 'g1f3', 'd7d6', 'a2a3', 'a7a6', 'b2b3', 'b7b6', 'c2c3', 'c7c6', 'a3a4', 'a6a5', 'c3c4', 'c6c5', 'b1c3', 'b8c6',
          'a1b1', 'a8b8', 'b1a1', 'b8a8', 'h2h3', 'h7h6'].forEach(k => { const m = legalMoves(S).find(x => moveKey(x) === k);
          if (S.turn === 'w') session.kosten[S.hist.length] = kostVan(moveCost(S, m));
          makeMove(S, m); });
        renderBoard();
        ensureDay(); P.day.winsByLvl[session.level] = 2;
        const lang = LEVELS.reduce((a, b, i) => b.n.length > LEVELS[a].n.length ? i : a, 1);
        P.lastLevel = levelIdx(P.xp + 15); bewaarVoorKaart({ e: LEVELS[lang].g, n: 'Level ' + LEVELS[lang].n });
        BADGES.forEach(b => { P.badges[b.id] = true; if (!P.shownBadges.includes(b.id)) P.shownBadges.push(b.id); });
        BADGES.slice(0, 3).forEach(b => bewaarVoorKaart(b));
        endGame(uitslag); }, uitslag);
      await page.waitForTimeout(1600);
      const k = await page.evaluate(zin => { const e = document.getElementById('eindkaart'); if (!e || !e.getClientRects().length) return null;
        const r = x => { const b = x.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, w: b.width, h: b.height }; };
        const p = [...e.querySelectorAll('p')].find(x => x.textContent === zin);
        return { sh: e.scrollHeight, ch: e.clientHeight, kaart: r(e), titel: r(e.querySelector('h2')), knoppen: [...e.querySelectorAll('.ek-btns .btn')].map(r),
          zin: p ? r(p) : null, trofeeen: e.querySelectorAll('.ek-badge').length, leer: [...e.querySelectorAll('.btn')].some(x => /Leermoment|topzet/.test(x.textContent)) }; }, zin);
      check(n, zin + ' testopzet: de kaart met vier dingen erop, zonder knop naar een moment', !!k && k.trofeeen === 4 && !k.leer);
      if (!k) continue;
      const binnenKaart = x => !!x && x.top >= k.kaart.top - 0.5 && x.bottom <= k.kaart.bottom + 0.5;
      check(n, zin + ' staat heel op de kaart en in beeld', !!k.zin && binnen(k.zin, ${W}, ${H}) && binnenKaart(k.zin));
      check(n, zin + ': niets scrolt in de kaart (' + k.sh + ' in ' + k.ch + ')', k.sh <= k.ch + 1);
      check(n, zin + ': de titel in beeld', binnen(k.titel, ${W}, ${H}) && binnenKaart(k.titel));
      check(n, zin + ': beide knoppen in de kaart, in beeld en minstens 44 hoog', k.knoppen.length === 2 && k.knoppen.every(x => binnen(x, ${W}, ${H}) && binnenKaart(x) && x.h >= 44));
      check(n, zin + ': het bord bleef staan', gelijk(voor, await rect('#board')));
      await foto('7.4.11-${W}x${H}-' + uitslag.result);
      }` });
}

/* het speelscherm van een oefening is precies zo hoog als het venster, en het vak onder het bord past precies om
   een uitleg van drie regels met de knoppen eronder (op een kort scherm is dat vak 120 hoog) */
for (const [W, H] of KLEIN) {
  const n = '[2.1] ' + W + 'x' + H + ': een oefening: het speelscherm en het vak onder het bord passen precies, ook met drie regels uitleg';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H});
      await startOefening('scan');
      const uit = await page.evaluate(async () => {
        const fout = [], o = document.getElementById('onder'), p = document.getElementById('play'), h = document.getElementById('hulpZin');
        const zinnen = Object.keys(OPDRACHTEN).filter(k => k.startsWith('scan')).map(k => OPDRACHTEN[k]);
        zinnen.push([zinnen[0][0], 'Een zin van drie regels: tik elk stuk aan dat Turbo kan slaan, en kijk ook naar de stukken die al gedekt lijken.']);
        let drie = false;
        for (const [vraag, zin] of zinnen) {
          opdracht(vraag, zin);
          await new Promise(r => setTimeout(r, 30));
          const regels = Math.round(h.getBoundingClientRect().height / parseFloat(getComputedStyle(h).lineHeight));
          drie = drie || regels >= 3;
          if (o.scrollHeight > o.clientHeight + 0.5) fout.push('het vak onder het bord: ' + o.scrollHeight + ' in ' + o.clientHeight + ' (' + regels + ' regels)');
          if (p.scrollHeight > p.clientHeight + 0.5) fout.push('het speelscherm: ' + p.scrollHeight + ' in ' + p.clientHeight);
        }
        return { fout, drie };
      });
      check(n, 'testopzet: een uitleg van drie regels gemeten', uit.drie);
      for (const f of uit.fout) check(n, f, false);` });
}

/* een vriendschapsvraag in de eindkaart past, met één hoofdknop en zonder dubbele knop */
for (const [W, H] of KLEIN) {
  const n = '[4.7] ' + W + 'x' + H + ': een vriendschapsvraag in de eindkaart: alles past, één hoofdknop, en Vrienden worden staat er niet nog eens';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H});
      const k = await page.evaluate(async () => {
        MP = { room: 'kamer-test-1', seat: 'stoel-test-1', route: { soort: 'link' }, isk: 'k'.repeat(43), host: true, myColor: 'w', gameNo: 1, revMine: false, revTheirs: false,
          peerName: 'Fien', open: true, weg: false, gameId: 'potje-test-1', peerOn: true };
        Object.assign(MP, vrBegin(1));
        mpBeginGame();
        endGame({ over: true, result: 'b', reason: 'opgave' });
        await new Promise(r => setTimeout(r, 300));
        MP.anderKent = true; vrKrijg({ sessie: 1, pub: 'A'.repeat(87), wil: 1, nee: 0, zag: 0, voor: null });
        await new Promise(r => setTimeout(r, 300));
        const e = document.getElementById('eindkaart');
        const zichtbaar = [...e.querySelectorAll('button')].filter(b => b.getClientRects().length);
        return { sh: e.scrollHeight, ch: e.clientHeight, vraag: /wil vrienden worden/.test(e.innerText),
          hoofd: zichtbaar.filter(b => b.classList.contains('sun')).length,
          dubbel: zichtbaar.some(b => /Vrienden worden/.test(b.textContent)) };
      });
      check(n, 'testopzet: de vraag staat in de kaart', k.vraag);
      check(n, 'alles past in de kaart (' + k.sh + ' in ' + k.ch + ')', k.sh <= k.ch + 1);
      check(n, 'één hoofdknop (' + k.hoofd + ')', k.hoofd === 1);
      check(n, 'Vrienden worden staat er niet naast Ja', !k.dubbel);` });
}

/* de volle kaart van een potje tussen kinderen: een potje dat telt (dus met de regel over wat telde), de trofee van
   het eerste potje, de vriendschapsvraag en een naam van veertien letters, gewonnen of verloren; en het voller: het
   vierde potje van vandaag met dit kind dat ook het weekdoel haalt; de zin dat het vandaag nog 15 XP geeft, staat dan in
   de strook boven het bord, in hoogstens drie regels, en het bord blijft staan */
for (const [W, H, uitslag, vol] of [[360, 640, 'w'], [375, 553, 'w'], [375, 647, 'w'], [360, 780, 'w'], [360, 640, 'b'], [360, 780, 'b'],
  [360, 640, 'b', true], [375, 553, 'b', true], [375, 647, 'b', true], [360, 780, 'b', true]]) {
  const n = '[4.7] ' + W + 'x' + H + ': de volle eindkaart van een potje tussen kinderen, ' + (uitslag === 'w' ? 'gewonnen' : 'verloren') +
    (vol ? ', het vierde potje van vandaag dat ook het weekdoel haalt' : '') + ', met een trofee, de vriendschapsvraag en een lange naam: alles past';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H});
      const k = await page.evaluate(async (vol) => {
        if (vol) { setPref('weekGoal', { kind: 'vriend', n: 1 }); ensureDay(); P.day.vriend = { 'naam:Maximiliaantje': 3 }; saveP(); }
        MP = { room: 'kamer-test-1', seat: 'stoel-test-1', route: { soort: 'link' }, isk: 'k'.repeat(43), host: true, myColor: 'w', gameNo: 1, revMine: false, revTheirs: false,
          peerName: 'Maximiliaantje', open: true, weg: false, gameId: 'potje-test-1', peerOn: true };
        Object.assign(MP, vrBegin(1));
        mpBeginGame();
        await new Promise(r => setTimeout(r, 300));
        const bord = () => { const r = document.getElementById('board').getBoundingClientRect(); return [r.top, r.left, r.width, r.height].map(Math.round).join(); };
        const bordVoor = bord();
        const S = session.S;
        for (let i = 0; i < 24; i++) { const ms = legalMoves(S); makeMove(S, ms[i % ms.length]); }
        endGame({ over: true, result: ${JSON.stringify(uitslag)}, reason: 'mat' });
        await new Promise(r => setTimeout(r, 300));
        MP.anderKent = true; vrKrijg({ sessie: 1, pub: 'A'.repeat(87), wil: 1, nee: 0, zag: 0, voor: null });
        await new Promise(r => setTimeout(r, 1200));
        const st = document.querySelector('#strook .s-txt'), bub = document.getElementById('bubble');
        const strook = { tekst: bub.textContent, regels: Math.round(bub.getBoundingClientRect().height / parseFloat(getComputedStyle(bub).lineHeight)),
          past: st.scrollHeight <= st.clientHeight + 1, bordStil: bord() === bordVoor };
        const e = document.getElementById('eindkaart'), er = e.getBoundingClientRect();
        const knoppen = [...e.querySelectorAll('button')].filter(b => b.getClientRects().length);
        return { sh: e.scrollHeight, ch: e.clientHeight, vraag: /Maximiliaantje wil vrienden worden/.test(e.innerText),
          trofee: e.querySelectorAll('.ek-badge').length, telde: [...e.querySelectorAll('p')].some(p => /XP|telt/.test(p.textContent)),
          vol: /nog 15 XP per potje/.test(strook.tekst) && !/nog 15 XP per potje/.test(e.innerText) && /Je weekdoel is gehaald/.test(e.innerText), strook,
          onder: Math.max(...knoppen.map(b => b.getBoundingClientRect().bottom)) - er.bottom };
      }, ${!!vol});
      check(n, 'testopzet: een potje dat telde, een trofee en de vraag met de lange naam', k.vraag && k.trofee >= 1 && k.telde);
      if (${!!vol}) {
        check(n, 'testopzet: de zin over 15 XP in de strook en niet op de kaart, het weekdoel op de kaart', k.vol);
        check(n, 'de zin in de strook: hoogstens drie regels (' + k.strook.regels + '), zonder scrollen', k.strook.regels <= 3 && k.strook.past);
        check(n, 'het bord blijft staan', k.strook.bordStil);
      }
      check(n, 'alles past in de kaart (' + k.sh + ' in ' + k.ch + ')', k.sh <= k.ch + 1);
      check(n, 'geen knop onder de rand van de kaart (' + Math.round(k.onder) + ' px)', k.onder <= 1);` });
}

/* [V9] de eindkaart van een potje tussen vrienden dat met de 500e halve zet remise werd, met de zin over de marathon */
for (const [W, H] of [[360, 640], [375, 553], [390, 844], [768, 1004]]) {
  const n = '[V9] ' + W + 'x' + H + ': de eindkaart van de remise na 250 zetten: de zin over de marathon staat erop, alles past, en geen knop valt eronder';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H});
      const k = await page.evaluate(async () => {
        MP = { room: 'kamer-test-1', seat: 'stoel-test-1', route: { soort: 'link' }, isk: 'k'.repeat(43), host: true, myColor: 'w', gameNo: 1, revMine: false, revTheirs: false,
          peerName: 'Maximiliaantje', open: true, weg: false, gameId: 'potje-test-1', peerOn: true };
        mpBeginGame();
        await new Promise(r => setTimeout(r, 300));
        const S = session.S;
        for (let i = 0; i < 24; i++) { const ms = legalMoves(S); makeMove(S, ms[i % ms.length]); }
        endGame({ over: true, result: 'd', reason: 'lang' });
        await new Promise(r => setTimeout(r, 1200));
        const e = document.getElementById('eindkaart'), er = e.getBoundingClientRect();
        const knoppen = [...e.querySelectorAll('button')].filter(b => b.getClientRects().length);
        return { sh: e.scrollHeight, ch: e.clientHeight, tekst: e.innerText, onder: Math.max(...knoppen.map(b => b.getBoundingClientRect().bottom)) - er.bottom };
      });
      check(n, 'de zin over de marathon', /Remise: dit potje duurde 250 zetten, en langer kan niet\. Wat een marathon!/.test(k.tekst) && /Gelijkspel!/.test(k.tekst));
      check(n, 'alles past in de kaart (' + k.sh + ' in ' + k.ch + ')', k.sh <= k.ch + 1);
      check(n, 'geen knop onder de rand van de kaart (' + Math.round(k.onder) + ' px)', k.onder <= 1);` });
}

/* in een kleine eindkaart krimpen de knoppen niet: elke knop is minstens 44 hoog */
for (const [W, H] of KLEIN) {
  const n = '[2.5] ' + W + 'x' + H + ': elke knop van de eindkaart is minstens 44 hoog, ook met trofeeën of een vriendschapsvraag';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      const meet = () => page.evaluate(() => [...document.getElementById('eindkaart').querySelectorAll('button')]
        .filter(b => b.getClientRects().length).map(b => Math.round(b.getBoundingClientRect().height * 10) / 10));
      /* een deel dat kleiner is dan wat erin staat, is ingekrompen */
      const gekrompen = () => page.evaluate(() => [...document.getElementById('eindkaart').children]
        .filter(c => c.getClientRects().length && c.getBoundingClientRect().height + 0.5 < c.scrollHeight).map(c => c.className || c.id));
      await vers(${W}, ${H});
      await startPotje();
      /* een volle kaart: winst, acht trofeeën en een level */
      await page.evaluate(() => { const S = session.S;
        for (let i = 0; i < 24; i++) { const ms = legalMoves(S); makeMove(S, ms[i % ms.length]); }
        ['wolk', 'vlam', 'orakel', 'zen', 'trucs', 'sterren', 'detective', 'goudzoeker'].forEach(addBadge); bump('xp', 140);
        endGame({ over: true, result: 'w', reason: 'mat' }); });
      await page.waitForTimeout(1500);
      const turbo = await meet();
      check(n, 'testopzet: een eindkaart tegen Turbo met knoppen', turbo.length >= 2);
      check(n, 'tegen Turbo: ' + turbo.join(', '), turbo.every(h => h >= 43.5));
      const krimp = await gekrompen();
      check(n, 'tegen Turbo is geen deel ingekrompen' + (krimp.length ? ': ' + krimp.join(', ') : ''), krimp.length === 0);
      await vers(${W}, ${H});
      await page.evaluate(async () => {
        MP = { room: 'kamer-test-1', seat: 'stoel-test-1', route: { soort: 'link' }, isk: 'k'.repeat(43), host: true, myColor: 'w', gameNo: 1, revMine: false, revTheirs: false,
          peerName: 'Fien', open: true, weg: false, gameId: 'potje-test-1', peerOn: true };
        Object.assign(MP, vrBegin(1));
        mpBeginGame();
        endGame({ over: true, result: 'b', reason: 'opgave' });
        await new Promise(r => setTimeout(r, 300));
        MP.anderKent = true; vrKrijg({ sessie: 1, pub: 'A'.repeat(87), wil: 1, nee: 0, zag: 0, voor: null });
        await new Promise(r => setTimeout(r, 300));
      });
      const vriend = await meet();
      check(n, 'testopzet: een eindkaart met een vriendschapsvraag', vriend.length >= 3);
      check(n, 'met een vriendschapsvraag: ' + vriend.join(', '), vriend.every(h => h >= 43.5));` });
}

/* met het toetsenbord open blijven de woordsuggesties in beeld, en de knop springt niet */
for (const [W, H, grens] of [[375, 553, 330], [375, 647, 380]]) {
  const n = '[4.8] ' + W + 'x' + H + ': het woordveld met focus: de suggesties staan boven het toetsenbord en de knop blijft staan';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      for (const [open, inp, sugg, knop] of [['linkEntryFlow()', '#wordInp', '#wordSugg', '#linkGo'], ['mpWordFlow()', '#mpInp', '#mpSugg', '#mpKoppel']]) {
        await vers(${W}, ${H});
        await page.evaluate(o => { eval(o); }, open);
        await page.waitForTimeout(300);
        await page.focus(inp);
        const knopVoor = await rect(knop);
        await page.type(inp, 'la');
        await page.waitForTimeout(200);
        const s = await rect(sugg), knopNa = await rect(knop);
        check(n, open + ': testopzet, er zijn suggesties', await page.evaluate(s => document.querySelectorAll(s + ' .w-sugg').length > 0, sugg));
        check(n, open + ': de suggesties eindigen boven ${grens} (' + (s ? Math.round(s.bottom) : '-') + ')', !!s && s.bottom <= ${grens} + 0.5);
        check(n, open + ': de knop sprong niet', !!knopVoor && !!knopNa && Math.abs(knopVoor.top - knopNa.top) < 0.5);
      }` });
}

/* de zinnen van koppelen, aan beide kanten: het scherm met de code na een poging die misging, en wat het nieuwe apparaat
   zegt als de woorden niet werken */
for (const [W, H] of KLEIN) {
  const n = '[3.5] ' + W + 'x' + H + ': het scherm met een nieuwe koppelcode na een poging die misging: elke zin past in de breedte en is met scrollen te lezen, de zin om het scherm open te laten staat boven de QR-code, en Nieuwe code en Klaar zijn te tikken';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H});
      await page.evaluate(() => { closeModal(); linkShareFlow(true); });
      await page.waitForTimeout(2500);
      const ids = ['linkMis', 'linkUitleg', 'linkWoorden', 'linkTijd', 'linkQR', 'linkOpen'];
      const zinnen = await page.evaluate(ids => ids.map(id => { const e = document.getElementById(id), b = document.getElementById('modalBox').getBoundingClientRect();
        if (!e || !e.getClientRects().length) return { id, weg: true };
        const r = e.getBoundingClientRect();
        return { id, tekst: e.textContent, over: e.scrollWidth > e.clientWidth + 1, binnen: r.left >= b.left - 0.5 && r.right <= b.right + 0.5 }; }), ids);
      check(n, 'testopzet: de code staat er, met de zin dat het misging: ' + zinnen.filter(z => z.weg).map(z => z.id).join(', '), zinnen.every(z => !z.weg));
      for (const z of zinnen.filter(z => !z.weg)) check(n, z.id + ' past in de breedte: ' + z.tekst, !z.over && z.binnen);
      /* het venster schuift: wat onder de knoppen valt, moet met scrollen helemaal te lezen zijn, en de zin dat het scherm
         open moet blijven komt voor de QR-code */
      for (const id of ['linkMis', 'linkUitleg', 'linkTijd', 'linkOpen']) {
        const leesbaar = await page.evaluate(id => { const e = document.getElementById(id); e.scrollIntoView({ block: 'center' });
          const r = e.getBoundingClientRect();
          return [0.1, 0.5, 0.9].every(f => { const x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height * f); return !!x && e.contains(x); }); }, id);
        check(n, id + ' is met scrollen helemaal te lezen', leesbaar);
      }
      check(n, 'de zin dat het scherm open moet blijven, staat boven de QR-code', await page.evaluate(() =>
        document.getElementById('linkOpen').getBoundingClientRect().bottom <= document.getElementById('linkQR').getBoundingClientRect().top + 0.5));
      const p = await pagina();
      check(n, 'de pagina schuift niet opzij', p.sw <= p.W + 1);
      for (const knop of ['linkNieuw', 'linkDone']) {
        const raak = await page.evaluate(id => { const b = document.getElementById(id); b.scrollIntoView({ block: 'center' });
          const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && b.contains(e); }, knop);
        check(n, knop + ' is te bereiken en te tikken', raak);
      }
      await page.evaluate(() => { document.getElementById('overlay').scrollTop = 0; });
      await foto('koppelcode-${W}x${H}');
      await page.evaluate(() => closeModal());` });

  const z = '[3.5] ' + W + 'x' + H + ': het scherm met de koppelcode als het profiel klaarstaat en na een tweede poging die misging: de zin staat in beeld en past, en Klaar is te tikken';
  GEVALLEN.push({ regels: [z], code: `
      const n = ${JSON.stringify(z)};
      for (const [staat, maak, zin] of [['klaar op het andere apparaat', 'koppelZender.overgegeven()', /Je profiel staat klaar/],
        ['na een tweede poging die misging', 'koppelZender.opnieuw(true)', /Tik op Nieuwe code/]]) {
        await vers(${W}, ${H});
        await page.evaluate(() => { closeModal(); linkShareFlow(true); });
        await page.waitForTimeout(2500);
        await page.evaluate(m => { eval(m); }, maak);
        await page.waitForTimeout(300);
        const r = await page.evaluate(() => { const e = document.getElementById('linkTijd'), b = document.getElementById('modalBox').getBoundingClientRect();
          const q = e.getBoundingClientRect();
          return { tekst: e.textContent, over: e.scrollWidth > e.clientWidth + 1, binnen: q.left >= b.left - 0.5 && q.right <= b.right + 0.5,
            inBeeld: q.top >= 0 && q.bottom <= innerHeight + 0.5 && [0.1, 0.5, 0.9].every(f => { const x = document.elementFromPoint(q.left + q.width / 2, q.top + q.height * f); return !!x && e.contains(x); }) }; });
        check(n, staat + ': testopzet, de zin: ' + r.tekst, zin.test(r.tekst));
        check(n, staat + ': de zin past in de breedte en staat in beeld', !r.over && r.binnen && r.inBeeld);
        const raak = await page.evaluate(() => { const b = document.getElementById('linkDone'), q = b.getBoundingClientRect();
          const e = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return !!e && b.contains(e); });
        check(n, staat + ': Klaar is te tikken', raak);
        await foto('koppelcode-' + (zin.source.length) + '-${W}x${H}');
        await page.evaluate(() => closeModal());
      }` });

  const m = '[3.5] ' + W + 'x' + H + ': vier woorden die niet werken: de zin en het woordveld staan in beeld, de zin past in de breedte, en Koppel, de scanner en Terug blijven te tikken';
  GEVALLEN.push({ regels: [m], code: `
      const n = ${JSON.stringify(m)};
      await vers(${W}, ${H});
      await page.evaluate(() => { closeModal(); linkEntryFlow(); });
      await page.waitForTimeout(300);
      await page.type('#wordInp', 'lang beloven kaal neer ');
      await page.waitForTimeout(200);
      await klik('#linkGo');
      await page.waitForTimeout(2000);
      const zin = await page.evaluate(() => { const e = document.getElementById('linkZin'), b = document.getElementById('modalBox').getBoundingClientRect();
        if (!e || !e.getClientRects().length) return null;
        const r = e.getBoundingClientRect();
        return { tekst: e.textContent, over: e.scrollWidth > e.clientWidth + 1, binnen: r.left >= b.left - 0.5 && r.right <= b.right + 0.5 }; });
      check(n, 'testopzet: de zin dat de woorden niet werken: ' + (zin && zin.tekst), !!zin && /werken niet/.test(zin.tekst));
      check(n, 'de zin past in de breedte', !!zin && !zin.over && zin.binnen);
      /* het kind tikte en wacht: de zin staat in beeld zonder te scrollen, en geen knop ligt eroverheen */
      check(n, 'de zin staat in beeld, zonder te scrollen, en niets ligt erover', await page.evaluate(() => { const e = document.getElementById('linkZin'), r = e.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= innerHeight + 0.5 &&
          [0.1, 0.5, 0.9].every(f => { const x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height * f); return !!x && e.contains(x); }); }));
      check(n, 'het woordveld staat in beeld voor de nieuwe woorden, en niets ligt erover', await page.evaluate(() => { const e = document.getElementById('wordInp'), r = e.getBoundingClientRect();
        const x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top >= 0 && r.bottom <= innerHeight + 0.5 && x === e; }));
      const p = await pagina();
      check(n, 'de pagina schuift niet opzij', p.sw <= p.W + 1);
      for (const knop of ['linkGo', 'linkScan', 'linkTerug']) {
        const raak = await page.evaluate(id => { const b = document.getElementById(id); b.scrollIntoView({ block: 'center' });
          const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && b.contains(e); }, knop);
        check(n, knop + ' is te bereiken en te tikken', raak);
      }
      await page.evaluate(() => { document.getElementById('overlay').scrollTop = 0; });
      await foto('koppelwoorden-${W}x${H}');
      await page.evaluate(() => closeModal());` });
}

/* verhuizen naar schaakdraak.app: de kaart op Thuis, de stappen, de code met de QR, het plakscherm, de vraag of het de doos van
   dit kind is, het venster in een Safari-tab, de naam na Alles wissen met Ik heb al een profiel, en de wegwijzer. Elk geval
   zet zijn scherm met de functies van de app; past(ids) zegt per id of de tekst in de breedte past, raak(ids) of de
   knop na scrollen te tikken is, en zinTeLezen() of de zin van het venster met scrollen helemaal te lezen is. */
const VERHUIS_HULP = `
  const past = (ids) => page.evaluate(ids => ids.map(id => { const e = document.getElementById(id);
    if (!e || !e.getClientRects().length) return { id, weg: true };
    const r = e.getBoundingClientRect();
    /* een invoerveld schuift zijn tekst zelf: daar telt alleen het vak */
    return { id, over: e.tagName !== 'INPUT' && e.scrollWidth > e.clientWidth + 1, binnen: r.left >= -0.5 && r.right <= innerWidth + 0.5 }; }), ids);
  const raak = (ids) => page.evaluate(ids => ids.map(id => { const b = document.getElementById(id);
    if (!b || !b.getClientRects().length) return { id, raak: false };
    b.scrollIntoView({ block: 'center' });
    const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { id, raak: !!e && b.contains(e) }; }), ids);
  const zinTeLezen = () => page.evaluate(() => { const e = document.querySelector('#modalBox p');
    e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect();
    return r.left >= -0.5 && r.right <= innerWidth + 0.5 && [0.1, 0.5, 0.9].every(f => { const x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height * f); return !!x && e.contains(x); }); });
  const meet = async (n, wat, teksten, knoppen) => {
    for (const z of await past(teksten)) check(n, wat + ': ' + z.id + (z.weg ? ' staat er niet' : ' past in de breedte'), !z.weg && !z.over && z.binnen);
    for (const k of await raak(knoppen)) check(n, wat + ': ' + k.id + ' is te bereiken en te tikken', k.raak);
    const p = await pagina();
    check(n, wat + ': de pagina schuift niet opzij', p.sw <= p.W + 1);
  };
  const CODE = '00112233445566778899aabbccddeeff';
`;
for (const [W, H] of KLEIN) {
  const n = '[8.13] ' + W + 'x' + H + ': verhuizen: de kaart op Thuis, de stappen, de code met de QR, het plakscherm, de vraag, het venster in Safari, de naam na Alles wissen, de uitleg bij een eigen profiel en elke wegwijzer passen, en elke knop is te tikken';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      ${VERHUIS_HULP}
      await vers(${W}, ${H});
      await page.evaluate(() => { opOudAdres = () => true; renderHome(); });
      await page.waitForTimeout(200);
      await meet(n, 'de kaart', ['verhuisKaart'], ['verhuisKaart']);
      await klik('#verhuisKaart');
      await page.waitForTimeout(300);
      await meet(n, 'de stappen', ['verhuisKlaar', 'verhuisNiet'], ['verhuisKlaar', 'verhuisNiet']);
      check(n, 'de stappen: elke stap is met scrollen helemaal te lezen', await page.evaluate(() => [...document.querySelectorAll('.verhuis-stappen li')].every(e => {
        e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect();
        return r.left >= -0.5 && r.right <= innerWidth + 0.5 && [0.1, 0.5, 0.9].every(f => { const x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height * f); return !!x && e.contains(x); }); })));
      await foto('verhuis-stappen-${W}x${H}');
      await page.evaluate(c => { closeModal(); VERHUIS = { v: 1, code: c, sinds: Date.now() }; toonVerhuiscode(); }, CODE);
      await page.waitForTimeout(300);
      await meet(n, 'de code', ['verhuisZin', 'verhuisQR'], ['verhuisKopieer', 'verhuisTerug']);
      const qr = await page.evaluate(() => { const e = document.querySelector('#verhuisQR svg'); e.scrollIntoView({ block: 'center' });
        const r = e.getBoundingClientRect(); return { w: r.width, h: r.height, top: r.top, bottom: r.bottom }; });
      check(n, 'de code: de QR is vierkant, minstens 120 px, en staat helemaal in beeld (' + Math.round(qr.w) + 'x' + Math.round(qr.h) + ')',
        qr.w >= 119.5 && Math.abs(qr.w - qr.h) < 1 && qr.top >= -0.5 && qr.bottom <= ${H} + 0.5);
      await foto('verhuis-code-${W}x${H}');
      await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('nee')); });
      await klik('#verhuisKopieer');
      await page.waitForTimeout(300);
      await meet(n, 'kopiëren lukt niet', ['verhuisZin', 'verhuisAdres'], ['verhuisKopieer', 'verhuisTerug']);
      await page.evaluate(() => { modalWeg = null; VERHUIS = null; closeModal(); linkEntryFlow(); });
      await page.waitForTimeout(300);
      await meet(n, 'Ik heb al een profiel', [], ['linkPlak', 'linkTerug']);
      await page.evaluate(() => { closeModal(); plakScherm('Er staat nog geen verhuiscode klaar. Tik in je oude SchaakHeld op Kopieer.'); });
      await page.waitForTimeout(300);
      await meet(n, 'het plakscherm', ['plakZin', 'plakInp'], ['plakGo', 'plakTerug']);
      await foto('verhuis-plak-${W}x${H}');
      /* de vraag met de langste naam die de app toelaat; het profiel van deze pagina telt dan niet */
      await page.evaluate(c => { closeModal(); eigenProfielNu = () => false;
        haalDoos = async () => ({ doos: { v: 1, j: { schaakheld1: { lww: { name: { v: 'Maximiliaantje' } } } } } }); verhuisHier(c); }, CODE);
      await page.waitForTimeout(300);
      check(n, 'testopzet: de vraag noemt de naam', await page.evaluate(() => /de app van Maximiliaantje/.test(document.getElementById('modalBox').textContent)));
      await meet(n, 'de vraag', ['verhuisJa', 'verhuisNee'], ['verhuisJa', 'verhuisNee']);
      check(n, 'de vraag: de zin is met scrollen helemaal te lezen', await zinTeLezen());
      await foto('verhuis-vraag-${W}x${H}');
      await page.evaluate(c => { closeModal(); verhuisInSafari(c); }, CODE);
      await page.waitForTimeout(300);
      check(n, 'testopzet: het venster in Safari', await page.evaluate(() => /Je bent nu in Safari/.test(document.getElementById('modalBox').textContent)));
      await meet(n, 'in Safari', [], ['safariOk', 'safariHier']);
      check(n, 'in Safari: de kop past in de breedte', await page.evaluate(() => { const h = document.querySelector('#modalBox h2'); return !!h && h.scrollWidth <= h.clientWidth + 1; }));
      check(n, 'in Safari: de zin is met scrollen helemaal te lezen', await zinTeLezen());
      await foto('verhuis-safari-${W}x${H}');
      await page.evaluate(() => { closeModal(); askName(null, true); });
      await page.waitForTimeout(400);
      await meet(n, 'de naam na Alles wissen', ['nameInp'], ['nameInp', 'nameGo', 'nameKoppel']);
      await foto('verhuis-naam-${W}x${H}');
      /* de langste uitleg voor wie al een profiel heeft: in een Safari-tab */
      await page.evaluate(() => { closeModal(); inSafariTab = () => true; legUitLinkVanBuiten(eigenProfielZin()); });
      await page.waitForTimeout(300);
      await meet(n, 'al een profiel', [], ['linkBegrepen']);
      check(n, 'al een profiel: de zin is met scrollen helemaal te lezen', await zinTeLezen());
      await foto('verhuis-profiel-${W}x${H}');
      for (const [wat, naar, knoppen] of [['een adres', 'https://schaakdraak.app/', ['wegNaar']], ['de iOS-app', 'schaakheld://app/', []], ['twee adressen', null, ['wegNaar', 'wegNaar2']]]) {
        await page.evaluate(naar => { closeModal(); localStorage.setItem('schaakheld-verhuisd', JSON.stringify({ v: 1, naar })); wegwijzer(); localStorage.removeItem('schaakheld-verhuisd'); }, naar);
        await page.waitForTimeout(300);
        await meet(n, 'de wegwijzer, ' + wat, knoppen, knoppen);
        check(n, 'de wegwijzer, ' + wat + ': de kop past in de breedte', await page.evaluate(() => { const h = document.querySelector('#modalBox h2'); return !!h && h.scrollWidth <= h.clientWidth + 1; }));
        check(n, 'de wegwijzer, ' + wat + ': de zin is met scrollen helemaal te lezen', await zinTeLezen());
        await foto('verhuis-wegwijzer-' + (knoppen.length || 'ios') + '-${W}x${H}');
      }` });
}

/* naast "Speel maar" is de strook smaller; de zin bij een tik op een eigen stuk past daar ook, op de lage telefoons */
for (const [W, H] of [[360, 640], [375, 553], [375, 647]]) {
  const n = '[2.2] ' + W + 'x' + H + ': een tik op een eigen stuk bij de voorspelvraag: de zin past in de strook naast Speel maar';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await potjeVoorVraag(${W}, ${H});
      await zet('f3e5');
      await page.waitForTimeout(1500);
      check(n, 'testopzet: de voorspelvraag staat er', await page.evaluate(() => BD.mode === 'predict'));
      await veld('e4');
      await page.waitForTimeout(300);
      const uit = await page.evaluate(() => { const st = document.querySelector('#strook .s-txt'), b = document.getElementById('bubble');
        return { t: b.textContent, knop: !document.getElementById('predictBar').classList.contains('hidden'),
          past: st.scrollHeight <= st.clientHeight + 1 && b.getBoundingClientRect().bottom <= st.getBoundingClientRect().bottom + 0.5 }; });
      check(n, 'testopzet: de zin over het eigen stuk, met Speel maar ernaast', /Dat is jouw stuk/.test(uit.t) && uit.knop);
      check(n, 'de zin past: ' + uit.t, uit.past);` });
}

/* het rondje bouwt zijn eerste opdracht pas na een tik van de klok: de soort wordt daarna klaargezet */
const SOORTEN = [
  ['De Beste Zet met zijn keuzes', `startDrill('best3');`, `setTask(null); setOptions(null); BD.arrows = []; buildBest3();`],
  ['veilig of valstrik', `startDrill('best3');`, `setTask(null); setOptions(null); BD.arrows = []; buildSafe();`],
  ['de Trucendoos', `startDrill('trucs');`, ``],
  ['Koning ontsnapt', `startDrill('koning');`, ``],
  ['de openingsles met de coach', `startOpening('coach', null);`, ``],
  ['de openingsles met een pad', `startOpening('pad', PADEN[0]);`, ``]
];
for (const [W, H] of [[360, 640], [375, 553], [375, 647], [390, 667], [402, 700], [768, 904]]) {
  const regels = SOORTEN.map(s => '[2.1] ' + W + 'x' + H + ': ' + s[0] + ': het bord, de uitleg en de laatste knop in beeld, de pagina scrolt niet')
    .concat(['[2.1] ' + W + 'x' + H + ': de denkwolk: het bord en de laatste knop in beeld, de pagina scrolt niet']);
  GEVALLEN.push({ regels, code: `
      const regels = ${JSON.stringify(regels)};
      const meet = async (n) => {
        const p = await pagina();
        check(n, 'het bord in beeld', binnen(await rect('#board'), ${W}, ${H}));
        check(n, 'de pagina is niet hoger of breder dan het venster', p.sh <= p.H + 1 && p.sw <= p.W + 1);
        /* de coach heeft geen knop: dan telt alles wat onder het bord staat */
        const delen = await page.evaluate(() => [...document.getElementById('onder').children].filter(x => x.getClientRects().length)
          .map(x => { const r = x.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height }; }));
        check(n, 'alles onder het bord in beeld', delen.length > 0 && delen.every(r => binnen(r, ${W}, ${H})));
        const h = await rect('#hulpZin');
        if (h) check(n, 'de uitleg onder het bord helemaal in beeld', binnen(h, ${W}, ${H}) &&
          await page.evaluate(() => { const e = document.getElementById('hulpZin'); return e.scrollHeight <= e.clientHeight + 1; }));
      };
      for (let i = 0; i < ${SOORTEN.length}; i++) {
        await vers(${W}, ${H});
        await page.evaluate(i => [${SOORTEN.map(s => '() => { ' + s[1] + ' }').join(', ')}][i](), i);
        await page.waitForTimeout(1500);
        await page.evaluate(i => [${SOORTEN.map(s => '() => { ' + s[2] + ' }').join(', ')}][i](), i);
        await page.waitForTimeout(800);
        await meet(regels[i]);
      }
      await vers(${W}, ${H});
      await startPotje();
      check(regels[regels.length - 1], 'testopzet: de Denkwolk is aan te tikken', await klikTekst(/Denkwolk/));
      await page.waitForTimeout(400);
      await meet(regels[regels.length - 1]);` });
}

/* Vrienden met drie vrienden, een met een naam van veertien letters en een met een lopend potje */
const VRIENDEN_DOC = JSON.stringify({ v: 2, epoch: 0, cnt: {}, set: { badges: {} }, lww: { name: { v: 'Mees', t: 1 } }, max: { best: 0, goal: {} }, loc: {},
  friends: {
    vriendaaaaaa1: { k: 'sleutelsleutelsleutelsleutelsleutel1', naam: 'Maximiliaantje', t: 1, since: 1792000000000, host: true, weg: false },
    vriendaaaaaa2: { k: 'sleutelsleutelsleutelsleutelsleutel2', naam: 'Fien', t: 1, since: 1792100000000, host: true, weg: false },
    vriendaaaaaa3: { k: 'sleutelsleutelsleutelsleutelsleutel3', naam: 'Daan', t: 1, since: 1792200000000, host: false, weg: false } } });
for (const [W, H] of [[360, 640], [375, 553]]) {
  const n = '[4.12] ' + W + 'x' + H + ': Vrienden met drie vrienden: elke knop binnen zijn rij en het scherm, minstens 44 hoog, en de pagina scrolt niet opzij';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H}, { schaakheld1: ${JSON.stringify(VRIENDEN_DOC)} });
      await klik('#tabVrienden');
      await page.waitForTimeout(300);
      /* een lopend potje met Fien, waarin Mees aan zet is */
      await page.evaluate(() => { MP = { room: 'kamerkamer1', seat: 'stoelstoel1', host: true, open: true, weg: true, peerName: 'Fien', myColor: 'w', gameNo: 1,
        gameId: 'potjepotje12', S: newGame(), over: false, result: null, offer: null, viaFriend: 'vriendaaaaaa2' }; renderFriends(); });
      await page.waitForTimeout(200);
      const rijen = await page.evaluate(() => [...document.querySelectorAll('#friendList .friend')].map(r => {
        const b = r.getBoundingClientRect();
        return { rij: { left: b.left, right: b.right, top: b.top, bottom: b.bottom }, tekst: r.textContent,
          knoppen: [...r.querySelectorAll('button')].map(k => { const x = k.getBoundingClientRect(); return { left: x.left, right: x.right, top: x.top, bottom: x.bottom, h: x.height }; }) };
      }));
      check(n, 'drie rijen', rijen.length === 3);
      check(n, 'de rij van Fien zegt dat Mees aan zet is, met de knop die het potje opent', rijen.some(r => /Fien/.test(r.tekst) && /Jij bent aan zet\. *Jij bent aan zet/.test(r.tekst)));
      check(n, 'elke rij heeft ⋯ en één knop, en geen kruisje', rijen.every(r => r.knoppen.length === 2 && !/✕/.test(r.tekst)));
      check(n, 'elke knop binnen zijn rij en het scherm', rijen.every(r => r.knoppen.every(k => k.left >= r.rij.left - 0.5 && k.right <= r.rij.right + 0.5 &&
        k.top >= r.rij.top - 0.5 && k.bottom <= r.rij.bottom + 0.5 && k.left >= 0 && k.right <= ${W} + 0.5)));
      check(n, 'elke knop minstens 44 hoog', rijen.every(r => r.knoppen.every(k => k.h >= 44 - 0.5)));
      const p = await pagina();
      check(n, 'de pagina scrolt niet opzij', p.sw <= p.W + 1);` });
}

/* hoogstens één regel Ook nog, zodat de spelknoppen boven de tabbalk blijven */
const POTJES_TWEE = JSON.stringify({ v: 2, games: {
  1: { level: 1, moves: ['e2e4', 'e7e5'], tips: 3, drawAsked: null, started: 1, updated: 2, patXP: 0 },
  2: { level: 2, moves: ['d2d4', 'd7d5'], tips: 3, drawAsked: null, started: 1, updated: 1, patXP: 0 } } });
const RONDJES_TWEE = JSON.stringify({ scan: { round: 2, earned: 6 }, best3: { round: 1, earned: 3 } });
for (const [W, H] of [[375, 553], [360, 640]]) {
  const n = '[3.3] ' + W + 'x' + H + ': met een uitnodiging, twee potjes tegen Turbo en twee rondjes: één regel Ook nog, en beide spelknoppen boven de tabbalk';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H}, { schaakheld1: ${JSON.stringify(VRIENDEN_DOC)}, 'schaakheld-potje': ${JSON.stringify(POTJES_TWEE)},
        'schaakheld-rondjes': ${JSON.stringify(RONDJES_TWEE)} });
      await page.evaluate(() => { uitnodigingWacht = { fid: 'vriendaaaaaa2', inv: { id: 'uitnodiging01', room: 'kamerkamer1', seat: 'stoelstoel1',
        naam: 'Fien', ts: Date.now() } }; renderVerder(); });
      await page.waitForTimeout(300);
      check(n, 'testopzet: de uitnodiging is de kaart', await page.evaluate(() => /Fien wil spelen/.test(document.getElementById('verder').textContent)));
      check(n, 'één regel Ook nog', await page.evaluate(() => document.querySelectorAll('#verder .verder-ook').length) === 1);
      const tab = await rect('.tabbar'), t = await rect('#spelTurbo'), v = await rect('#spelVriend');
      check(n, 'beide spelknoppen boven de tabbalk', !!tab && !!t && !!v && t.bottom <= tab.top + 0.5 && v.bottom <= tab.top + 0.5);` });
}

/* het venster "Je potje met ... loopt nog": het kruisje ligt over geen tekst */
for (const [W, H] of [[375, 553], [360, 640]]) {
  const n = '[4.5] ' + W + 'x' + H + ': in het venster dat zegt dat een vriendenpotje nog loopt, ligt het kruisje over geen tekst';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H}, { schaakheld1: ${JSON.stringify(VRIENDEN_DOC)} });
      await page.evaluate(() => {
        MP = { room: 'kamerkamer1', seat: 'stoelstoel1', host: true, open: true, weg: true, peerOn: true, peerName: 'Maximiliaantje', myColor: 'w',
          gameNo: 1, gameId: 'potjepotje12', S: newGame(), over: false, result: null, offer: null, viaFriend: null };
        uitnodigingWacht = { fid: 'vriendaaaaaa2', inv: { id: 'uitnodiging01', room: 'kamerkamer2', seat: 'stoelstoel2', naam: 'Fien', ts: Date.now() } };
        uitnodigingJa(uitnodigingWacht.fid, uitnodigingWacht.inv);
      });
      await page.waitForTimeout(500);
      const x = await rect('#mClose');
      const teksten = await page.evaluate(() => [...document.querySelectorAll('#modalBox p, #modalBox h2')].map(e => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; }));
      check(n, 'testopzet: het venster met het kruisje', !!x && teksten.length > 0 && await page.evaluate(() => /loopt nog/.test(document.getElementById('modalBox').textContent)));
      check(n, 'het kruisje ligt over geen tekst', !!x && teksten.every(t => x.right <= t.left || x.left >= t.right || x.bottom <= t.top || x.top >= t.bottom));` });
}

/* de Openingsschool: de naam van een opening en de regel eronder staan op twee regels */
for (const [W, H] of [[375, 553], [360, 640]]) {
  const n = '[2.1] ' + W + 'x' + H + ': in de Openingsschool staan de naam van een opening en de regel eronder op eigen regels';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H});
      await page.evaluate(() => openingChooser());
      await page.waitForTimeout(500);
      /* gemeten tegen de onderkant van de naam zelf: een regel die achter een naam van twee regels doorloopt, staat ook lager dan de bovenkant */
      const r = await page.evaluate(() => { const s = document.querySelector('.opt-btn .o-sub'); if (!s) return null;
        const naam = document.createRange(); naam.selectNodeContents(s.parentElement.firstChild);
        return { naam: naam.getBoundingClientRect().bottom, q: s.getBoundingClientRect().top }; });
      check(n, 'testopzet: een keuze met een regel eronder', !!r);
      check(n, 'de regel begint onder de naam (' + (r && Math.round(r.q)) + ' tegen ' + (r && Math.round(r.naam)) + ')', !!r && r.q >= r.naam - 0.5);` });
}

/* de regel die van het level omhoog zweeft, blijft binnen het scherm */
for (const [W, H] of [[375, 667], [360, 640]]) {
  const n = '[3.11] ' + W + 'x' + H + ': de zwevende regel "+60 XP Weekdoel gehaald!" blijft binnen het scherm';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H});
      await page.evaluate(() => floatXP('+60 XP Weekdoel gehaald! 🎯'));
      await page.waitForTimeout(50);
      const f = await rect('.xp-float');
      check(n, 'binnen het scherm', !!f && f.left >= 0 && f.right <= ${W} + 0.5);` });
}

GEVALLEN.push({ regels: ['[3.5] 390x844: Ik begint met het level, dan bewaard, trofeeën, bordkleuren, de week, vorm en het trucboek'],
  code: `
      const n = '[3.5] 390x844: Ik begint met het level, dan bewaard, trofeeën, bordkleuren, de week, vorm en het trucboek';
      await vers(390, 844);
      await klik('#tabIk');
      await page.waitForTimeout(300);
      const ids = ['#levelPath', '#ikBewaard', '#badgeGrid', '#themeRow', '#weekCard', '#vormList', '#patBook'];
      const tops = [];
      for (const s of ids) { const r = await rect(s); check(n, s + ' staat er', !!r); tops.push(r ? r.top : NaN); }
      check(n, 'in deze volgorde', tops.every((t, i) => i === 0 || t > tops[i - 1]));` });

/* Spelen met vier dingen bezig, het eerste een remise-aanbod van een vriend met een lange naam, en Spelen
   met een regel "Ook nog" die twee regels neemt: de kaart, één regel eronder, de weekregel en beide spelknoppen
   staan boven de tabbalk. Een vriendenpotje staat in de staat van het paar zoals dit apparaat die bewaart; de vriend
   is host, dus het kind heeft rol a. Elke stand heeft eigen geheimen: de server houdt wat eerdere gevallen schreven. */
const profielMet = (stand, vrienden) => JSON.stringify({ v: 2, epoch: 0, cnt: {}, set: { badges: {} }, lww: { name: { v: 'Mees', t: 1 } },
  max: { best: 0, goal: {} }, loc: {}, friends: Object.fromEntries(vrienden.map(([fid, naam], i) => [fid,
    { k: ('sleutel' + stand + fid).padEnd(36, 'x').slice(0, 36), naam, t: 1, since: 1792000000000 + i * 100000000, host: true, weg: false }])) });
const paarStaat = (id, r) => {
  const kleur = r.kleur || 'w', rolVan = c => c === kleur ? 'a' : 'b', t = Math.floor((r.t || 1794700000000) / 1000), zetten = r.zetten || [];
  return { staat: { v: 2, seq: 3, vorige: [], spel: { id, wit: rolVan('w'), door: r.uitdaging ? 'b' : 'a',
    fase: r.uitdaging ? 'uitdaging' : r.uitslag ? 'klaar' : 'potje', zetten, bod: r.aanbod ? { door: 'b', ply: zetten.length, t } : null,
    uitslag: r.uitslag || null, weet: r.weet || { a: null, b: null }, bekeken: r.bekeken || { a: false, b: false }, t } },
    hoogste: 3, merk: 'merkvandittoest1', rij: [] };
};
const MAXI_BIEDT = { zetten: ['d2d4', 'd7d5'], aanbod: true };
const VIER_BEZIG = { schaakheld1: profielMet('vier', [['vriendmaxi01', 'Maximiliaantje'], ['vriendsem001', 'Sem']]),
  'schaakheld-paar': JSON.stringify({ vriendmaxi01: paarStaat('potjemaxi001', MAXI_BIEDT), vriendsem001: paarStaat('potjesem0001', { zetten: ['c2c4'] }) }),
  'schaakheld-potje': JSON.stringify({ v: 2, games: { 1: { level: 1, moves: ['e2e4', 'e7e5'], tips: 3, drawAsked: null, started: 1, updated: 1, patXP: 0 } } }),
  'schaakheld-rondjes': JSON.stringify({ scan: { round: 2, earned: 6 } }) };
const OOK_LANG = { schaakheld1: profielMet('vier', [['vriendmaxi01', 'Maximiliaantje']]),
  'schaakheld-paar': JSON.stringify({ vriendmaxi01: paarStaat('potjemaxi001', MAXI_BIEDT) }),
  'schaakheld-rondjes': JSON.stringify({ trucs: { round: 2, earned: 6 } }) };
for (const [W, H] of [[360, 640], [375, 553]]) {
  const n = '[6.9] ' + W + 'x' + H + ': met vier dingen bezig en met een regel Ook nog van twee regels staan de kaart (een remise-aanbod), één regel, de weekregel en beide spelknoppen boven de tabbalk';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      for (const [soort, extra] of [['vier dingen bezig', ${JSON.stringify(VIER_BEZIG)}], ['Ook nog in twee regels', ${JSON.stringify(OOK_LANG)}]]) {
        await vers(${W}, ${H}, extra);
        await page.waitForTimeout(2500);
        const tab = await rect('.tabbar');
        for (const s of ['#verder', '#weekStrip', '#spelTurbo', '#spelVriend']) {
          const r = await rect(s);
          check(n, soort + ': ' + s + ' boven de tabbalk', !!r && !!tab && r.top >= 0 && r.bottom <= tab.top + 0.5);
        }
        const v = await page.evaluate(() => { const e = document.getElementById('verder'); return {
          tekst: e ? e.textContent : '', ook: e ? [...e.querySelectorAll('button')].filter(b => /^\\s*Ook nog/.test(b.textContent))
            .map(b => b.getBoundingClientRect().height) : [] }; });
        check(n, soort + ': de kaart is het remise-aanbod van Maximiliaantje', /Maximiliaantje biedt remise aan/.test(v.tekst));
        check(n, soort + ': precies één regel Ook nog', v.ook.length === 1);
        if (soort === 'Ook nog in twee regels') check(n, 'testopzet: de regel Ook nog neemt twee regels', v.ook.length === 1 && v.ook[0] > 46);
      }` });
}

/* een stil potje als kaart, met de uitweg eronder, en een tweede stil potje in de regel Ook nog */
const STIL_LANG = { schaakheld1: profielMet('stil', [['vriendmaxi01', 'Maximiliaantje'], ['vriendsem001', 'Sem']]),
  'schaakheld-paar': JSON.stringify({ vriendmaxi01: paarStaat('potjemaxi001', { zetten: ['d2d4', 'd7d5', 'c2c4'], t: Date.now() - 8 * 86400000 }),
    vriendsem001: paarStaat('potjesem0001', { zetten: ['c2c4', 'e7e5', 'g1f3'], t: Date.now() - 12 * 86400000 }) }) };
for (const [W, H] of [[360, 640], [375, 553]]) {
  const n = '[6.8] ' + W + 'x' + H + ': twee stille potjes, de kaart met de uitweg eronder en een regel Ook nog: de kaart, de regels, de weekregel en beide spelknoppen boven de tabbalk';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H}, ${JSON.stringify(STIL_LANG)});
      await page.waitForTimeout(2500);
      const tab = await rect('.tabbar');
      for (const s of ['#verder', '#weekStrip', '#spelTurbo', '#spelVriend']) {
        const r = await rect(s);
        check(n, s + ' boven de tabbalk', !!r && !!tab && r.top >= 0 && r.bottom <= tab.top + 0.5);
      }
      const v = await page.evaluate(() => (document.getElementById('verder') || {}).textContent || '');
      check(n, 'de kaart is het stille potje met de uitweg', /heeft al een week niet gezet/.test(v) && /Klaar met wachten/.test(v));` });
}

/* het venster als het paar bezet is: het plaatje bovenaan, de zin eronder, één Oké en geen kruisje */
const BEZET = { schaakheld1: profielMet('bezet', [['vriendmaxi01', 'Maximiliaantje']]),
  'schaakheld-paar': JSON.stringify({ vriendmaxi01: paarStaat('potjemaxi001', { zetten: ['d2d4', 'd7d5'], uitslag: { soort: 'opgave', door: 'a', ply: 2 },
    weet: { a: 'merkvandittoest1', b: null }, bekeken: { a: true, b: false } }) }) };
for (const [W, H] of [[360, 640], [375, 553]]) {
  const n = '[6.4] ' + W + 'x' + H + ': het venster als het paar bezet is: het plaatje boven de zin, één Oké, geen kruisje, en alles in beeld';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H}, ${JSON.stringify(BEZET)});
      await page.waitForTimeout(1500);
      await page.evaluate(() => inviteFriend('vriendmaxi01'));
      await page.waitForTimeout(500);
      const plaatje = await rect('#modalBox .m-emoji'), zin = await rect('#modalBox p'), doos = await rect('#modalBox'), ok = await rect('#bezetOk');
      check(n, 'het venster met de zin', !!zin && /weet nog niet hoe jullie potje afliep/.test(await page.evaluate(() => document.getElementById('modalBox').textContent)));
      check(n, 'het plaatje boven de zin', !!plaatje && !!zin && plaatje.bottom <= zin.top + 0.5);
      check(n, 'geen kruisje', !(await rect('#mClose')));
      check(n, 'de doos en Oké in beeld', binnen(doos, ${W}, ${H}) && binnen(ok, ${W}, ${H}));` });
}

/* de vragen en de uitleg bij koppelen met een eigen profiel: zin en knoppen in beeld, geen kruisje, de veilige knop is de grote */
for (const [W, H] of [[360, 640], [375, 553]]) {
  const n = '[3.5] ' + W + 'x' + H + ': koppelen met een eigen profiel: de tweede vraag en de uitleg staan helemaal in beeld, met de veilige knop groter dan de andere';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H}, ${JSON.stringify(BEZET)});
      await page.waitForTimeout(1500);
      await page.evaluate(() => { vraagEigenProfiel(() => {}); });
      await page.waitForTimeout(300);
      const doos = await rect('#modalBox'), nee = await rect('#linkNiet'), ja = await rect('#linkMijn');
      check(n, 'de tweede vraag met beide knoppen in beeld', !!nee && !!ja && binnen(doos, ${W}, ${H}) && binnen(nee, ${W}, ${H}) && binnen(ja, ${W}, ${H}));
      check(n, 'de veilige knop is groter dan Ja, het is van mij', !!nee && !!ja && nee.bottom - nee.top > ja.bottom - ja.top);
      await page.evaluate(() => { closeModal(); legUitLinkVanBuiten(); });
      await page.waitForTimeout(300);
      const uitleg = await rect('#modalBox'), oke = await rect('#linkBegrepen');
      check(n, 'de uitleg met Oké in beeld', !!oke && binnen(uitleg, ${W}, ${H}) && binnen(oke, ${W}, ${H}));` });
}

/* de instellingen met de rij Koppel met een code: het hele venster in beeld, de rijen onder elkaar */
for (const [W, H] of [[360, 640], [375, 553]]) {
  const n = '[3.5] ' + W + 'x' + H + ': de instellingen met Koppel met een code: de rij staat onder Speel op een ander apparaat en alles staat in beeld';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H}, ${JSON.stringify(BEZET)});
      await page.waitForTimeout(1500);
      await page.evaluate(() => openSettings());
      await page.waitForTimeout(300);
      const doos = await rect('#modalBox'), speel = await rect('#setLink'), koppel = await rect('#setKoppel'), wis = await rect('#setReset');
      check(n, 'de rij Koppel met een code bestaat', !!koppel && !!speel);
      check(n, 'de rij staat onder Speel op een ander apparaat', !!koppel && !!speel && koppel.top >= speel.bottom - 0.5);
      await page.evaluate(() => { document.getElementById('setReset').scrollIntoView({ block: 'end' }); });
      const doos2 = await rect('#modalBox'), koppel2 = await rect('#setKoppel'), wis2 = await rect('#setReset');
      check(n, 'de doos is niet breder dan het scherm en Alles wissen is te bereiken', !!doos2 && doos2.left >= 0 && doos2.right <= ${W} + 0.5 && !!wis2 && wis2.top >= 0 && wis2.bottom <= ${H} + 0.5);
      check(n, 'de rij is minstens 44 hoog en niet breder dan het scherm', !!koppel2 && koppel2.bottom - koppel2.top >= 44 && koppel2.left >= 0 && koppel2.right <= ${W} + 0.5);` });
}

/* de vraag voor een speellink zegt dat de link van een vreemde kan komen, en past met beide knoppen in beeld */
for (const [W, H] of KLEIN) {
  const n = '[V10] ' + W + 'x' + H + ': de vraag voor een speellink met de waarschuwing: de doos, Ja en Nee staan in beeld en de zin past';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H}, {});
      await page.waitForTimeout(1500);
      await page.evaluate(() => handlePlayString('zW_Mn7fF3mkK0q-UYDaVbw.G2brQ9_TwApaNNOCYGMTIw.' + 'a1'.repeat(16)));
      await page.waitForTimeout(500);
      const doos = await rect('#modalBox'), ja = await rect('#mpJa'), nee = await rect('#mpNee'), zin = await rect('#modalBox p');
      check(n, 'het venster met de waarschuwing', !!zin && /Een link kan ook van een vreemde komen/.test(await page.evaluate(() => document.getElementById('modalBox').textContent)));
      check(n, 'de doos, Ja en Nee in beeld', binnen(doos, ${W}, ${H}) && binnen(ja, ${W}, ${H}) && binnen(nee, ${W}, ${H}));
      check(n, 'de zin past in de doos', !!zin && !!doos && zin.left >= doos.left - 0.5 && zin.right <= doos.right + 0.5 && zin.bottom <= doos.bottom + 0.5);
      check(n, 'niets in het venster scrolt', await page.evaluate(() => { const b = document.getElementById('modalBox'); return b.scrollHeight <= b.clientHeight + 1; }));` });
}

/* Alles wissen met een account en een ander apparaat: de langste tekst en drie knoppen. De rij met knoppen blijft in
   beeld, geen knop is afgeknipt of breder dan het venster, en de tekst zegt wat er met de server gebeurt. */
const MET_ACCOUNT = { 'schaakheld-acc': JSON.stringify({ id: 'accountwissen0001', secret: 'geheimwissen0000000001', overgenomen: true, toegang: true }) };
for (const [W, H] of [[360, 640], [375, 553], [768, 1004]]) {
  const n = '[3.12] ' + W + 'x' + H + ': Alles wissen met een account en een ander apparaat: de tekst over de server, drie knoppen die heel en in beeld staan, en niets scrolt zijwaarts';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H}, ${JSON.stringify(MET_ACCOUNT)});
      await klik('#setBtn'); await page.waitForTimeout(400);
      await klik('#setReset'); await page.waitForTimeout(500);
      const tekst = await page.evaluate(() => document.getElementById('modalBox').textContent);
      check(n, 'de tekst zegt dat het andere apparaat zijn kopie terugzet', /andere apparaat zijn kopie er zo weer terug/.test(tekst));
      const knoppen = await page.evaluate(() => [...document.querySelectorAll('#modalBox .m-btns .btn')].map(b => { const r = b.getBoundingClientRect();
        return { id: b.id, left: r.left, right: r.right, top: r.top, bottom: r.bottom, heel: b.scrollWidth <= b.clientWidth + 1 && b.scrollHeight <= b.clientHeight + 1 }; }));
      check(n, 'drie knoppen (' + knoppen.map(k => k.id).join() + ')', knoppen.map(k => k.id).join() === 'rstGo,rstServer,rstNo');
      check(n, 'elke knop heel, en in beeld', knoppen.every(k => k.heel && k.left >= -0.5 && k.right <= ${W} + 0.5 && k.top >= -0.5 && k.bottom <= ${H} + 0.5));
      check(n, 'elke knop minstens 44 hoog', knoppen.every(k => k.bottom - k.top >= 44));
      check(n, 'geen zijwaarts scrollen', (await pagina()).sw <= ${W});
      await foto('wissen-${W}x${H}');` });
}

/* Na Alles wissen zonder dat het profiel van de server weg kon: de vraag naar de naam draagt de melding, en het
   invoerveld en Start! blijven heel en in beeld. */
for (const [W, H] of [[360, 640], [375, 553], [768, 1004]]) {
  const n = '[3.12] ' + W + 'x' + H + ': de vraag naar de naam na Alles wissen draagt de melding over de server, met het veld en Start! in beeld';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H});
      await page.evaluate(() => askName('Het profiel op de server kon nu niet weg. Het blijft daar een jaar na je laatste wijziging staan.'));
      await page.waitForTimeout(500);
      const tekst = await page.evaluate(() => document.getElementById('modalBox').textContent);
      check(n, 'de melding staat in het venster', /een jaar na je laatste wijziging/.test(tekst));
      const veld = await rect('#nameInp'), start = await rect('#nameGo'), doos = await rect('#modalBox');
      check(n, 'het veld en Start! in beeld', binnen(veld, ${W}, ${H}) && binnen(start, ${W}, ${H}));
      check(n, 'het venster binnen het scherm, en niets scrolt zijwaarts', binnen(doos, ${W}, ${H}) && (await pagina()).sw <= ${W});
      await foto('naam-melding-${W}x${H}');` });
}

/* wat de app zegt als twee apparaten niet veilig verbinden, en als het maatje een oudere app heeft: de doos, de knop en de zin in beeld */
for (const [W, H] of KLEIN) {
  const n = '[V11] ' + W + 'x' + H + ': de vensters van een kamer zonder sleutel: verbinden lukte niet, het maatje heeft een oudere app, en een potje van voor de update';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H}, {});
      await page.waitForTimeout(1500);
      for (const [wat, melding] of [['verbinden lukte niet', 'RUIL_KAPOT'], ['een oudere app', 'OUDE_APP'], ['een potje van voor de update', 'BIJGEWERKT']]) {
        await page.evaluate(m => { closeModal(); naarHuisMelding(...{ RUIL_KAPOT, OUDE_APP, BIJGEWERKT }[m]); }, melding);
        await page.waitForTimeout(300);
        const doos = await rect('#modalBox'), ok = await rect('#meldOk'), zin = await rect('#modalBox p');
        const tekst = await page.evaluate(m => document.getElementById('modalBox').textContent.indexOf({ RUIL_KAPOT, OUDE_APP, BIJGEWERKT }[m][2]) >= 0, melding);
        check(n, wat + ': testopzet, het venster met de zin', !!zin && tekst);
        check(n, wat + ': de doos en de knop in beeld', binnen(doos, ${W}, ${H}) && binnen(ok, ${W}, ${H}));
        check(n, wat + ': de zin past in de doos', !!zin && !!doos && zin.left >= doos.left - 0.5 && zin.right <= doos.right + 0.5 && zin.bottom <= doos.bottom + 0.5);
        check(n, wat + ': niets in het venster scrolt', await page.evaluate(() => { const b = document.getElementById('modalBox'); return b.scrollHeight <= b.clientHeight + 1; }));
      }` });
}

/* nieuwe woorden met de zin waarom: de zin past in de breedte, de woorden, het veld en de knoppen staan in beeld */
for (const [W, H] of KLEIN) {
  const n = '[V12] ' + W + 'x' + H + ': nieuwe woorden na een speelcode die niet lukte, die al gebruikt was of hetzelfde eerste woord had: de zin past, en de woorden, het veld en de knoppen staan in beeld';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H}, {});
      await page.waitForTimeout(1500);
      for (const zin of ['RUIL_WOORDEN', 'WOORD_AL', 'WOORD_ZELFDE']) {
        await page.evaluate(z => { closeModal(); mpWordFlow({ RUIL_WOORDEN, WOORD_AL, WOORD_ZELFDE }[z]); }, zin);
        await page.waitForTimeout(500);
        const k = await page.evaluate(z => { const b = document.getElementById('modalBox'), p = b && b.querySelector('p');
          if (!p || !p.getClientRects().length) return null;
          const r = p.getBoundingClientRect(), d = b.getBoundingClientRect();
          return { tekst: p.textContent === { RUIL_WOORDEN, WOORD_AL, WOORD_ZELFDE }[z], over: p.scrollWidth > p.clientWidth + 1, binnen: r.left >= d.left - 0.5 && r.right <= d.right + 0.5 }; }, zin);
        check(n, zin + ': testopzet, de zin staat bovenaan', !!k && k.tekst);
        check(n, zin + ': de zin past in de breedte', !!k && !k.over && k.binnen);
        for (const sel of ['#modalBox b', '#mpInp', '#mpKoppel', '#mpStopW']) check(n, zin + ': ' + sel + ' in beeld', binnen(await rect(sel), ${W}, ${H}));
      }` });
}

/* het blad: elke rij is minstens 56 hoog, de titel staat boven waar het ding staat, en niets is breder dan het scherm */
for (const [W, H] of [[360, 640], [375, 553]]) {
  const n = '[6.9] ' + W + 'x' + H + ': het blad Wat nog bezig is heeft per ding een rij van minstens 56 hoog, met de titel boven de plek';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H}, ${JSON.stringify(VIER_BEZIG)});
      await page.waitForTimeout(2500);
      await klik('#ookNog');
      await page.waitForTimeout(500);
      const rijen = await page.evaluate(() => [...document.querySelectorAll('.lopend')].map(r => {
        const b = r.getBoundingClientRect(), t = r.querySelector('.l-titel'), p = r.querySelector('.l-plek');
        const tr = t && t.getBoundingClientRect(), pr = p && p.getBoundingClientRect();
        return { h: b.height, left: b.left, right: b.right, titel: t ? t.textContent : '', onder: !!tr && !!pr && pr.top >= tr.bottom - 0.5 };
      }));
      check(n, 'vier rijen: Maximiliaantje, Sem, Turbo en het rondje', rijen.length === 4);
      check(n, 'elke rij minstens 56 hoog', rijen.length > 0 && rijen.every(r => r.h >= 55.5));
      check(n, 'de plek staat onder de titel', rijen.length > 0 && rijen.every(r => r.titel && r.onder));
      check(n, 'binnen het scherm', rijen.every(r => r.left >= -0.5 && r.right <= ${W} + 0.5));
      check(n, 'geen zijwaarts scrollen', (await pagina()).sw <= ${W});` });
}

/* een uitdaging van een vriend met een lange naam: de rij op Vrienden noemt onder de naam alleen dat hij
   uitdaagt en welke kleur het kind heeft, in hoogstens twee regels; de kaart houdt de hele zin en blijft binnen het scherm */
const UITDAGING = { schaakheld1: profielMet('uitdaging', [['vriendmaxi02', 'Maximiliaantje']]),
  'schaakheld-paar': JSON.stringify({ vriendmaxi02: paarStaat('potjemaxi002', { kleur: 'b', uitdaging: true, t: Date.now() }) }) };
for (const [W, H] of [[360, 640], [375, 553]]) {
  const n = '[6.9] ' + W + 'x' + H + ': een uitdaging van een vriend met een lange naam: de rij zegt in hoogstens twee regels dat hij uitdaagt en welke kleur het kind heeft, en de kaart past';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H}, ${JSON.stringify(UITDAGING)});
      await page.waitForTimeout(1500);
      const kaart = await rect('#verder'), ja = await rect('#verderJa'), nee = await rect('#verderNee');
      const kaartTekst = await page.evaluate(() => (document.getElementById('verder') || {}).textContent || '');
      check(n, 'de kaart houdt de hele zin', /Maximiliaantje daagt je uit/.test(kaartTekst) && /Jij speelt met zwart: Maximiliaantje begint\./.test(kaartTekst));
      check(n, 'de kaart en haar knoppen binnen het scherm', binnen(kaart, ${W}, ${H}) && binnen(ja, ${W}, ${H}) && binnen(nee, ${W}, ${H}));
      await klik('#tabVrienden');
      await page.waitForTimeout(500);
      const rij = await page.evaluate(() => {
        const r = document.querySelector('.friend[data-fid="vriendmaxi02"]'), s = r && r.querySelector('.f-sub');
        if (!s) return null;
        const z = document.createRange(); z.selectNodeContents(s);
        const b = r.getBoundingClientRect();
        return { tekst: s.textContent, regels: new Set([...z.getClientRects()].filter(x => x.width > 0).map(x => Math.round(x.top))).size, left: b.left, right: b.right };
      });
      check(n, 'de rij: Daagt je uit · Jij hebt zwart.', !!rij && rij.tekst === 'Daagt je uit · Jij hebt zwart.');
      check(n, 'in hoogstens twee regels', !!rij && rij.regels <= 2);
      check(n, 'de rij binnen het scherm', !!rij && rij.left >= -0.5 && rij.right <= ${W} + 0.5);
      check(n, 'geen zijwaarts scrollen', (await pagina()).sw <= ${W});` });
}

/* De zinnen van een potje op de staat (de vraag bij opgeven, een begin zonder antwoord, de regel over herhaling en
   de eindkaarten), op de kleinste maten en een tablet, met de langste naam die de app toelaat (veertien tekens). Een
   potje met een vriend staat in de staat van het paar zoals dit apparaat die bewaart; het kind heeft rol a en wit. */
const LANG = 'Maximiliaantje', MAXI = 'vriendmaxi01';
const metPaar = (stand, staat, extra) => Object.assign({ schaakheld1: profielMet(stand, [[MAXI, LANG]]),
  'schaakheld-paar': JSON.stringify(staat ? { [MAXI]: staat } : {}) }, extra || {});
const AF_MATEN = [[360, 640], [375, 553], [768, 1004]];

/* het puntenverschil in de balk ziet eruit als een knopje, want een tik erop laat de geslagen stukken zien; met
   de langste naam van een vriend en "✔ bewaard" ervoor staat het knopje nog heel in de regel */
const PIL = `(() => { const e = document.getElementById('verschil'); if (!e || !e.textContent || !e.getClientRects().length) return null;
  const r = e.getBoundingClientRect(), s = e.parentElement.getBoundingClientRect(), cs = getComputedStyle(e);
  return { tekst: e.textContent, na: getComputedStyle(e, '::after').content, bg: cs.backgroundColor, rond: parseFloat(cs.borderTopLeftRadius) || 0,
    x: r.left + r.width / 2, y: r.top + r.height / 2, heel: e.scrollWidth <= e.clientWidth + 1,
    inRegel: r.left >= s.left - 0.5 && r.right <= s.right + 0.5 && r.top >= s.top - 0.5 && r.bottom <= s.bottom + 0.5,
    delen: [...e.children].map(c => ({ naam: c.classList.contains('kn-wie'), w: c.getBoundingClientRect().width, heel: c.scrollWidth <= c.clientWidth + 1 })) }; })()`;
for (const [W, H] of [[360, 640], [375, 553], [390, 844], [768, 1004], [1024, 748]]) {
  const n = '[2.3] ' + W + 'x' + H + ': het puntenverschil in de balk is een knopje met ›, heel in beeld ook met de langste naam, en een tik erop laat de geslagen stukken zien; het bord blijft staan';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      const pil = () => page.evaluate(${JSON.stringify(PIL)});
      const knopje = p => !!p && !/^(transparent|rgba\\(0, 0, 0, 0\\))$/.test(p.bg) && p.rond >= 8 && /›/.test(p.na);
      /* het stukje en het getal blijven heel; de naam mag korter, maar er blijven een paar letters van over */
      const delenHeel = (p, naamMagKorter) => !!p && p.delen.length === 3 && p.delen.every(d => (d.naam && naamMagKorter) ? d.w > 20 : (d.w > 0 && d.heel));
      const potje = zetten => ({ 'schaakheld-potje': JSON.stringify({ v: 2, games: { 1: { level: 1, moves: zetten, tips: 3, drawAsked: null, started: 1, updated: 1, patXP: 0 } } }) });
      await vers(${W}, ${H}, potje(['e2e4', 'e7e5']));
      await klik('#verderKaart'); await page.waitForTimeout(800);
      const bord = await rect('#board'), balk = await rect('.play-bar');
      check(n, 'bij gelijke stand geen knopje', !(await pil()));
      await vers(${W}, ${H}, potje(['e2e4', 'd7d5', 'e4d5', 'g8f6']));
      await klik('#verderKaart'); await page.waitForTimeout(800);
      const p = await pil();
      check(n, 'Jij +1 is een knopje met › (' + JSON.stringify(p) + ')', knopje(p) && /♟ Jij \\+1/.test(p.tekst));
      check(n, 'het knopje staat heel in de regel, en niets erin is afgeknipt', !!p && p.inRegel && p.heel && delenHeel(p, false));
      check(n, 'het bord en de balk staan waar ze stonden', gelijk(bord, await rect('#board')) && gelijk(balk, await rect('.play-bar')));
      if (p) await page.mouse.click(p.x, p.y);
      await page.waitForTimeout(400);
      check(n, 'een tik op het knopje laat de geslagen stukken zien', /Jij pakte:/.test(await page.evaluate(() => document.getElementById('modalBox').textContent)));
      await klik('#matOk');
      await vers(${W}, ${H}, ${JSON.stringify(metPaar('knopje', paarStaat('potjemaxi001', { zetten: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5f7', 'e8f7'] })))});
      await klik('#verderKaart'); await page.waitForTimeout(1500);
      const v = await pil(), bewaard = await page.evaluate(() => { const b = document.getElementById('bewaard');
        return { te_zien: b.getClientRects().length > 0, heel: b.scrollWidth <= b.clientWidth + 1 }; });
      check(n, 'testopzet: het potje met ${LANG} staat bewaard', bewaard.te_zien);
      check(n, '✔ bewaard staat heel naast het knopje', bewaard.heel);
      check(n, '${LANG} +8 is een knopje met › dat heel in de regel staat (' + JSON.stringify(v) + ')', knopje(v) && /♟ ${LANG} \\+8/.test(v.tekst) && v.inRegel && v.heel);
      check(n, 'met ${LANG}: het stukje en +8 heel, en van de naam een paar letters', delenHeel(v, true));
      await foto('knopje-${W}x${H}');` });
}
/* het blad met de geslagen stukken na een potje met veel slagen: een potje dat elke halve zet slaat als dat kan, met
   een vast zaad, zodat van elke kant bijna alles geslagen is. De rij Oké blijft onderaan het venster staan met een
   zachte rand erboven; geen stuk mag daaronder vallen. */
const VEEL_SLAGEN = `(() => { let z = 7; const r = n => { z = (z * 16807) % 2147483647; return z % n; };
  const S = newGame(), uit = [], eindigt = m => { makeMove(S, m); const o = gameStatus(S).over; unmakeMove(S); return o; };
  for (let i = 0; i < 160; i++) {
    const ms = legalMoves(S).filter(m => !m.promo && !eindigt(m)); if (!ms.length) break;
    const slagen = ms.filter(m => isCapture(S, m)), lijst = slagen.length ? slagen : ms, m = lijst[r(lijst.length)];
    makeMove(S, m); uit.push(moveKey(m));
  }
  return uit; })()`;
for (const [W, H] of [[375, 553], [360, 640], [390, 844], [768, 1004], [1024, 748]]) {
  const n = '[2.3] ' + W + 'x' + H + ': het blad met de geslagen stukken na een potje met veel slagen: elk stuk heel, groot genoeg, boven de rij met Oké, zonder scrollen';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H});
      const zetten = await page.evaluate(${JSON.stringify(VEEL_SLAGEN)});
      await vers(${W}, ${H}, { 'schaakheld-potje': JSON.stringify({ v: 2, games: { 1: { level: 1, moves: zetten, tips: 3, drawAsked: null, started: 1, updated: 1, patXP: 0 } } }) });
      await klik('#verderKaart'); await page.waitForTimeout(800);
      await klik('#materiaal'); await page.waitForTimeout(600);
      const b = await page.evaluate(() => { const box = document.getElementById('modalBox'), ov = document.getElementById('overlay');
        /* het vak binnen de opvulling van het venster, en de zachte rand zo hoog als de opmaak hem maakt */
        const m = box.getBoundingClientRect(), cs = getComputedStyle(box), rij = box.querySelector('.m-btns:last-child');
        const links = m.left + parseFloat(cs.paddingLeft), rechts = m.right - parseFloat(cs.paddingRight);
        const rand = parseFloat(getComputedStyle(rij, '::before').height) || 0, knoppen = rij.getBoundingClientRect();
        const rijen = [...box.querySelectorAll('.tray-pcs')].map(t => t.querySelectorAll('.pc').length);
        const stukken = [...box.querySelectorAll('.tray-pcs .pc')].map(p => { const r = p.getBoundingClientRect();
          return { binnen: r.left >= links - 0.5 && r.right <= rechts + 0.5 && r.top >= m.top - 0.5, boven: r.bottom <= knoppen.top - rand + 0.5,
            px: parseFloat(getComputedStyle(p).fontSize) }; });
        return { rijen, stukken, rand, scrolt: ov.scrollHeight > ov.clientHeight + 1, ok: (() => { const r = document.getElementById('matOk').getBoundingClientRect();
          return r.top >= 0 && r.bottom <= innerHeight + 0.5; })() }; });
      check(n, 'testopzet: van elke kant minstens twaalf stukken geslagen (' + b.rijen + '), en de rij met Oké heeft een zachte rand (' + b.rand + ')',
        b.rijen.length === 2 && b.rijen.every(x => x >= 12) && b.rand > 0);
      check(n, 'elk stuk binnen de opvulling van het venster', b.stukken.every(s => s.binnen));
      check(n, 'geen stuk onder de rij met Oké of de zachte rand erboven (' + b.stukken.filter(s => !s.boven).length + ' wel)', b.stukken.every(s => s.boven));
      check(n, 'de stukken zijn minstens 24 px (' + (b.stukken[0] && b.stukken[0].px) + ')', b.stukken.length > 0 && b.stukken.every(s => s.px >= 24));
      check(n, 'het venster past zonder scrollen, met Oké in beeld', !b.scrolt && b.ok);
      await foto('blad-${W}x${H}');` });
}
/* de kop van een venster met een kruisje: geen regel ervan raakt de knop. De regels komen uit een Range, want het vak van
   de h2 is altijd de hele breedte. De zetten laten Turbo een pion voorstaan. */
const VRIEND_LANG_DOC = JSON.stringify({ v: 2, epoch: 0, cnt: {}, set: { badges: {} }, lww: { name: { v: 'Mees', t: 1 } }, max: { best: 0, goal: {} }, loc: {},
  friends: { vriendaaaaaa1: { k: 'sleutelsleutelsleutelsleutelsleutel1', naam: 'WWWWWWWWWWWWWW', t: 1, since: 1792000000000, host: true, weg: false } } });
const TURBO_VOOR = ['f2f3', 'e7e5', 'e1f2', 'd8h4', 'g2g3', 'h4g3'];
const KOPREGELS = `(() => { const box = document.getElementById('modalBox'), h = box.querySelector('h2'), k = box.querySelector('.m-close');
  const kr = k.getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(h);
  const regels = [...r.getClientRects()].filter(x => x.width > 0), m = box.getBoundingClientRect();
  return { tekst: h.textContent, n: regels.length, raakt: regels.filter(x => x.right > kr.left - 4 && x.left < kr.right + 4 && x.bottom > kr.top - 4 && x.top < kr.bottom + 4).length,
    buiten: regels.filter(x => x.left < m.left - 0.5 || x.right > m.right + 0.5).length, knop: kr.width }; })()`;
for (const [W, H] of MATEN) {
  const n = '[7.0.2] ' + W + 'x' + H + ': de kop van het blad met de geslagen stukken raakt het kruisje niet, ook bij een lange naam en in andere vensters met een kruisje';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      const meet = async (wat) => {
        const b = await page.evaluate(${JSON.stringify(KOPREGELS)});
        check(n, wat + ': testopzet: het kruisje staat er (' + b.knop + ') en de kop heeft regels', b.knop >= 40 && b.n >= 1);
        check(n, wat + ': geen regel van de kop raakt het kruisje (' + b.tekst + ', ' + b.raakt + ' van ' + b.n + ')', b.raakt === 0);
        check(n, wat + ': de kop blijft binnen het venster', b.buiten === 0);
      };
      await vers(${W}, ${H});
      await startPotje();
      await klik('#materiaal'); await page.waitForTimeout(500);
      await meet('gelijk');
      await foto('kop-gelijk-${W}x${H}');
      await vers(${W}, ${H}, { 'schaakheld-potje': JSON.stringify({ v: 2, games: { 1: { level: 1, moves: ${JSON.stringify(TURBO_VOOR)}, tips: 3, drawAsked: null, started: 1, updated: 1, patXP: 0 } } }) });
      await klik('#verderKaart'); await page.waitForTimeout(800);
      await klik('#materiaal'); await page.waitForTimeout(500);
      await meet('Turbo voor');
      await page.evaluate(() => { closeModal(); tegenNaam = () => 'WWWWWWWWWWWWWW'; openMateriaal(); });
      await page.waitForTimeout(400);
      await meet('lange naam');
      await foto('kop-naam-${W}x${H}');
      await page.evaluate(() => { closeModal(); puntenwijzer(); });
      await meet('puntenwijzer');
      await page.evaluate(() => { closeModal(); openHulp(); });
      await meet('hulp aan of uit');
      await vers(${W}, ${H}, { schaakheld1: ${JSON.stringify(VRIEND_LANG_DOC)} });
      await klik('#tabVrienden');
      await page.waitForTimeout(300);
      await klik('#friendList [data-meer]'); await page.waitForTimeout(400);
      await meet('menu van een vriend met een naam van veertien letters');
      await foto('kop-vriend-${W}x${H}');` });
}
/* het vak van de strook: past de zin, zonder scrollen, en in hoeveel regels */
const STROOK = `(() => { const st = document.querySelector('#strook .s-txt'), b = document.getElementById('bubble');
  const lh = parseFloat(getComputedStyle(b).lineHeight) || 20;
  return { tekst: b.innerText, past: getComputedStyle(st).overflowY === 'hidden' && st.scrollHeight <= st.clientHeight + 1 &&
    b.getBoundingClientRect().bottom <= st.getBoundingClientRect().bottom + 0.5, regels: Math.round(b.getBoundingClientRect().height / lh) }; })()`;
/* de eindkaart: alles in de kaart, elke knop in de kaart en minstens 44 hoog */
const EINDKAART = `(() => { const e = document.getElementById('eindkaart'), er = e.getBoundingClientRect();
  const knoppen = [...e.querySelectorAll('button')].filter(b => b.getClientRects().length).map(b => b.getBoundingClientRect());
  return { tekst: e.innerText, sh: e.scrollHeight, ch: e.clientHeight, onder: Math.max(...knoppen.map(r => r.bottom)) - er.bottom,
    laag: knoppen.filter(r => r.height < 43.5).length, knoppen: knoppen.length }; })()`;
for (const [W, H] of AF_MATEN) {
  const n = '[6.3] ' + W + 'x' + H + ': de vraag bij opgeven in een potje op de staat, met dat wachten mag: beide knoppen in beeld, niets scrolt';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H}, ${JSON.stringify(metPaar('opgeven', paarStaat('potjemaxi001', { zetten: ['d2d4', 'd7d5'] })))});
      await klik('#verderKaart');
      await page.waitForTimeout(1500);
      await page.evaluate(() => resignAsk());
      await page.waitForTimeout(400);
      const v = await page.evaluate(() => { const box = document.getElementById('modalBox'), r = id => { const e = document.getElementById(id);
        if (!e) return null; const x = e.getBoundingClientRect(); return { top: x.top, bottom: x.bottom, left: x.left, right: x.right, w: x.width, h: x.height }; };
        return { tekst: box.innerText, sh: box.scrollHeight, ch: box.clientHeight, nee: r('rsNee'), ja: r('rsJa'), psh: document.documentElement.scrollHeight }; });
      check(n, 'testopzet: de vraag met de zin', /Opgeven\\?/.test(v.tekst) && /Je mag ook gewoon wachten: dit potje stopt nooit vanzelf\\./.test(v.tekst) && /${LANG}/.test(v.tekst));
      check(n, 'beide knoppen in beeld', binnen(v.nee, ${W}, ${H}) && binnen(v.ja, ${W}, ${H}));
      check(n, 'het venster scrolt niet (' + v.sh + ' in ' + v.ch + ')', v.sh <= v.ch + 1);
      check(n, 'de pagina scrolt niet', v.psh <= ${H} + 1);
      await foto('af-opgeven-vraag-${W}x${H}');` });
}
for (const [W, H] of AF_MATEN) {
  const n = '[6.5] ' + W + 'x' + H + ': een begin zonder antwoord: na de zet de strook dat de zet klaarstaat, geen bewaard, en het bord blijft staan; naar huis de melding boven de tabbalk, niet over de knop van de kaart';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H}, ${JSON.stringify(metPaar('begin', null, { 'schaakheld-potje': JSON.stringify({ v: 2, games: { 1: { level: 1, moves: ['e2e4', 'e7e5'], tips: 3, drawAsked: null, started: 1, updated: 1, patXP: 0 } } }) }))});
      await page.evaluate(() => {
        MP = { room: 'kamer-test-1', seat: 'stoel-test-1', route: { soort: 'link' }, isk: 'k'.repeat(43), host: true, myColor: 'w', gameNo: 1, revMine: false, revTheirs: false,
          peerName: ${JSON.stringify(LANG)}, open: true, weg: false, gameId: 'potjebegin01', peerOn: false, paar: ${JSON.stringify(MAXI)},
          viaFriend: ${JSON.stringify(MAXI)} };
        Object.assign(MP, vrBegin(1));
        MP.startBericht = { t: 'start', id: 'potjebegin01' };
        mpBeginGame();
      });
      await page.waitForTimeout(500);
      const voor = await rect('#board');
      await zet('e2e4');
      await page.waitForTimeout(800);
      const st = await page.evaluate(${JSON.stringify(STROOK)});
      check(n, 'testopzet: het begin heeft geen antwoord', await page.evaluate(() => !potjeOpStaat()));
      check(n, 'de strook: de zet staat klaar (' + st.tekst + ')', /Je zet staat klaar\\. Het potje begint als ${LANG} meedoet\\./.test(st.tekst) && st.past);
      check(n, 'geen bewaard', await page.evaluate(() => { const b = document.getElementById('bewaard'); return !b.getClientRects().length || !/bewaard/.test(b.textContent); }));
      check(n, 'het bord bleef staan', gelijk(voor, await rect('#board')));
      await foto('af-zet-staat-klaar-${W}x${H}');
      await klik('#backBtn');
      await page.waitForTimeout(500);
      const t = await rect('#toast'), tab = await rect('.tabbar'), knop = await rect('#verderKaart .vk-knop');
      check(n, 'de melding (' + await page.evaluate(() => document.getElementById('toast').textContent) + ')',
        await page.evaluate(() => /Het potje is niet begonnen: Maximiliaantje deed nog niet mee\\./.test(document.getElementById('toast').textContent)) && !!t);
      check(n, 'boven de tabbalk', !!t && !!tab && t.bottom <= tab.top + 0.5);
      check(n, 'niet over de knop van de kaart', !!t && !!knop && (t.top >= knop.bottom || t.bottom <= knop.top));
      check(n, 'testopzet: de kaart is het potje tegen Turbo, niet het begin', await page.evaluate(() => !/je potje met Maximiliaantje/i.test(document.getElementById('verder').textContent)));
      await foto('af-niet-begonnen-${W}x${H}');` });
}
/* stelling na vier halve zetten: de beginstelling voor de tweede keer, het kind aan zet */
const TWEEDE_KEER = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
for (const [W, H] of AF_MATEN) {
  const n = '[5.6] ' + W + 'x' + H + ': in een potje op de staat de regel over herhaling op de beurt van het kind: hoogstens drie regels, en het bord blijft staan';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H}, ${JSON.stringify(metPaar('herhaal', paarStaat('potjemaxi001', { zetten: TWEEDE_KEER })))});
      await klik('#verderKaart');
      await page.waitForTimeout(1500);
      const st = await page.evaluate(${JSON.stringify(STROOK)});
      check(n, 'de regel (' + st.tekst + ')', /Deze stelling stond er al eens\\. Bij de derde keer is het remise\\./.test(st.tekst));
      check(n, 'past, in hoogstens drie regels (' + st.regels + ')', st.past && st.regels <= 3);
      const met = await rect('#board');
      await page.evaluate(() => say('Jij bent aan zet! 💭'));
      await page.waitForTimeout(200);
      check(n, 'het bord staat waar het met een korte zin staat', gelijk(met, await rect('#board')));
      await page.evaluate(() => zegInPotje(''));
      await page.waitForTimeout(200);
      await foto('af-herhaling-strook-${W}x${H}');` });
}
for (const [W, H] of AF_MATEN) for (const [soort, telt] of [['geteld', true], ['te kort', false]]) {
  const n = '[5.6] ' + W + 'x' + H + ': de eindkaart van remise door drie keer dezelfde stelling op de staat, ' + soort + ': de zin, ' +
    (telt ? 'de XP' : 'dat het niet meetelt') + ', alles past en geen knop valt eronder';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H}, ${JSON.stringify(metPaar(telt ? 'drieja' : 'driekort', paarStaat('potjemaxi001', { zetten: ['d2d4', 'd7d5'] })))});
      await klik('#verderKaart');
      await page.waitForTimeout(1500);
      await page.evaluate((telt) => {
        const p = paarVan(${JSON.stringify(MAXI)});
        p.telKaart = { [MP.gameId]: { xp: telt ? 30 : 0, doelGehaald: false, uitslag: { soort: 'herhaling', door: 'a' } } };
        bewaarPaar(${JSON.stringify(MAXI)}, p);
        endGame({ over: true, result: 'd', reason: 'herhaling' });
      }, ${telt});
      await page.waitForTimeout(1200);
      const k = await page.evaluate(${JSON.stringify(EINDKAART)});
      check(n, 'de zin', /Remise: drie keer dezelfde stelling\\. Niemand wint, niemand verliest\\./.test(k.tekst));
      check(n, ${JSON.stringify(telt ? 'de XP' : 'dat het niet meetelt')}, ${telt ? "/\\+30\\s*XP/.test(k.tekst)" : "/Dit potje telt niet mee: het was korter dan tien zetten\\./.test(k.tekst)"});
      check(n, 'alles past in de kaart (' + k.sh + ' in ' + k.ch + ')', k.sh <= k.ch + 1);
      check(n, 'geen knop onder de rand (' + Math.round(k.onder) + ' px), en elke knop 44 hoog', k.knoppen >= 1 && k.onder <= 1 && k.laag === 0);
      await foto('af-herhaling-eindkaart-${telt ? 'geteld' : 'kort'}-${W}x${H}');` });
}
for (const [W, H] of AF_MATEN) {
  const n = '[6.3] ' + W + 'x' + H + ': de eindkaart van een potje dat afliep terwijl het kind weg was, met de XP uit het paar na een herlading: alles past en geen knop valt eronder';
  const staat = paarStaat('potjemaxi001', { zetten: ['d2d4', 'd7d5', 'c2c4', 'e7e6'], uitslag: { soort: 'opgave', door: 'b', ply: 4 },
    weet: { a: 'merkvandittoest1', b: 'merk-b----------' } });
  staat.telKaart = { potjemaxi001: { xp: 30, doelGehaald: false, uitslag: { soort: 'opgave', door: 'b' } } };
  const profiel = JSON.parse(profielMet('weg', [[MAXI, LANG]]));
  profiel.loc.geteld = { [MAXI]: ['potjemaxi001'] };
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H}, ${JSON.stringify({ schaakheld1: JSON.stringify(profiel), 'schaakheld-paar': JSON.stringify({ [MAXI]: staat }) })});
      await page.waitForTimeout(1000);
      check(n, 'testopzet: de kaart noemt het einde', await page.evaluate(() => /Maximiliaantje gaf op/.test(document.getElementById('verder').textContent)));
      await klik('#verderKaart');
      await page.waitForTimeout(1500);
      const k = await page.evaluate(${JSON.stringify(EINDKAART)});
      check(n, 'de kaart: Jij wint, met de XP (' + k.tekst.replace(/\\s+/g, ' ').slice(0, 80) + ')', /Jij wint dit potje!/.test(k.tekst) && /\\+30\\s*XP/.test(k.tekst));
      check(n, 'alles past in de kaart (' + k.sh + ' in ' + k.ch + ')', k.sh <= k.ch + 1);
      check(n, 'geen knop onder de rand (' + Math.round(k.onder) + ' px), en elke knop 44 hoog', k.knoppen >= 2 && k.onder <= 1 && k.laag === 0);
      await foto('af-weg-eindkaart-xp-${W}x${H}');` });
}

/* In een echte browser is de versie een echte SHA-256: alleen hier moet de versie die de app uitrekent, die van de echte
   server zijn. De app schrijft een staat en dan nog een die de eerste versie noemt. */
const versieRegel = '[V2] de app schrijft een staat en dan nog een met de versie die zij zelf uitrekende, en de echte server neemt allebei aan';
GEVALLEN.push({ regels: [versieRegel], code: `
    const n = ${JSON.stringify(versieRegel)};
    await vers(360, 640);
    const uit = await page.evaluate(async () => {
      const fid = 'vriendversie1';
      setFriend(fid, { k: 'geheimvoordeversietest-' + Math.random().toString(36).slice(2) + '-xxxxxxxxxx', naam: 'Fien', t: Date.now(), weg: false,
        host: true, since: Date.now() });
      await pasToe(fid, { soort: 'uitdaging', id: 'potjeeen0001', wit: 'a', op: null });
      const p1 = paarVan(fid);
      await pasToe(fid, { soort: 'intrekken', id: 'potjeeen0001' });
      const p2 = paarVan(fid);
      return { eerste: p1.versie, toont1: p1.toont, seq1: p1.staat && p1.staat.seq, tweede: p2.versie, toont2: p2.toont, rij: p2.rij.length,
        seq2: p2.staat && p2.staat.seq, spel: p2.staat ? p2.staat.spel : 'geen', onbekend: versiesOnbekend };
    });
    check(n, 'de server kent versies', uit.onbekend === false);
    check(n, 'de eerste staat erop, met de versie van de app', /^[0-9a-f]{64}$/.test(uit.eerste) && uit.toont1 === uit.eerste && uit.seq1 === 1);
    check(n, 'de tweede noemde die versie en staat er ook: seq 2, en niets wacht', uit.seq2 === 2 && uit.rij === 0 && uit.toont2 === uit.tweede &&
      uit.spel === null);` });

/* De langste naam van een stap, Slaapkop Turbo +9, in de balk van een bewaard potje op stap 10: heel op één regel,
   met "✔ bewaard" en het knopje van het puntenverschil heel eronder */
const OP_STAP_10 = moves => JSON.stringify({ v: 2, games: { stap10: { level: 1, stap: 10, moves, tips: 3, drawAsked: null,
  started: 1, updated: 1, patXP: 0, herhaalGezegd: null } } });
for (const [W, H] of [[360, 640], [375, 553], [390, 844], [768, 1004], [1024, 748]]) {
  const n = '[7.7.12] ' + W + 'x' + H + ': de balk noemt de langste stap, Slaapkop Turbo +9, heel op één regel, met ✔ bewaard en het knopje heel in de regel eronder';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H}, { 'schaakheld-potje': ${JSON.stringify(OP_STAP_10(['e2e4', 'd7d5', 'e4d5', 'g8f6']))} });
      await klik('#verderKaart'); await page.waitForTimeout(800);
      const t = await page.evaluate(() => { const e = document.getElementById('modeTitle'); if (!e || !e.getClientRects().length) return null;
        const z = document.createRange(); z.selectNodeContents(e);
        return { tekst: e.textContent, heel: e.scrollWidth <= e.clientWidth + 1,
          regels: new Set([...z.getClientRects()].filter(x => x.width > 0).map(x => Math.round(x.top))).size }; });
      check(n, 'de naam in de balk (' + JSON.stringify(t) + ')', !!t && t.tekst === 'Slaapkop Turbo +9');
      check(n, 'heel en op één regel', !!t && t.heel && t.regels === 1);
      const p = await page.evaluate(${JSON.stringify(PIL)}), bewaard = await page.evaluate(() => { const b = document.getElementById('bewaard');
        return { te_zien: b.getClientRects().length > 0, heel: b.scrollWidth <= b.clientWidth + 1 }; });
      check(n, '✔ bewaard staat heel in beeld', bewaard.te_zien && bewaard.heel);
      check(n, 'het knopje Jij +1 staat heel in de regel (' + JSON.stringify(p) + ')', !!p && /♟ Jij \\+1/.test(p.tekst) && p.inRegel && p.heel);
      await foto('balk-stap10-${W}x${H}');` });
}
/* Spelen met een bewaard potje op stap 10 en een rondje: de kaart met de langste naam van een stap houdt de spelknoppen
   boven de tabbalk, en niets is afgeknipt */
for (const [W, H] of [[360, 640], [375, 553], [375, 647]]) {
  const n = '[7.7.12] ' + W + 'x' + H + ': met een bewaard potje op stap 10 en een rondje staan de kaart, de weekregel en beide spelknoppen boven de tabbalk, en niets is afgeknipt';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      await vers(${W}, ${H}, { 'schaakheld-potje': ${JSON.stringify(OP_STAP_10(['e2e4', 'e7e5', 'g1f3', 'b8c6']))},
        'schaakheld-rondjes': JSON.stringify({ scan: { round: 2, earned: 6 } }) });
      check(n, 'testopzet: de kaart noemt Slaapkop Turbo +9', await page.evaluate(() => /Verder: je potje tegen Slaapkop Turbo \\+9/.test(document.getElementById('verder').textContent)));
      const tab = await rect('.tabbar');
      for (const s of ['#verder', '#weekStrip', '#spelTurbo', '#spelVriend']) {
        const r = await rect(s);
        check(n, s + ' boven de tabbalk', !!r && !!tab && r.top >= 0 && r.bottom <= tab.top + 0.5);
      }
      const geknipt = await page.evaluate(() => [...document.querySelectorAll('#view-spelen *')]
        .filter(e => e.getClientRects().length && e.children.length === 0 && e.textContent.trim() &&
          (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1) && getComputedStyle(e).overflow !== 'visible')
        .map(e => e.textContent.trim().slice(0, 30)));
      check(n, 'geen tekst afgeknipt' + (geknipt.length ? ': ' + geknipt.join(' | ') : ''), geknipt.length === 0);
      await foto('spelen-stap10-${W}x${H}');` });
}

/* "Hoe sterk speelt Turbo?" met drie potjes bezig, met de langste namen en zetten van twee cijfers, en op stap 14 een potje dat
   niet te lezen is, waarvan de stap het in zijn zin zegt. Elk doel heel in beeld
   en 44 bij 44, bij elke stap de naam op één regel en de zin in zijn ruimte, en de schuif op dezelfde plek; slepen
   zoals een vinger: de duim pakken en hem naar de stap brengen. De duim is een doel van 44 breed, en zijn midden loopt
   van 22 px na het begin van de schuif tot 22 px voor het eind; landt een sleep ernaast, dan is hij ook geen 44 breed. */
const TWINTIG_Z = ['e2e4', 'e7e5', 'g1f3', 'g8f6', 'f1c4', 'f8c5', 'b1c3', 'b8c6', 'd2d3', 'd7d6',
  'c1g5', 'c8g4', 'h2h3', 'h7h6', 'g5h4', 'g4h5', 'a2a3', 'a7a6', 'b2b4', 'b7b5'];
const KIES_POTJES = JSON.stringify({ v: 2, games: Object.assign(Object.fromEntries([[9, 1], [10, 1], [20, 2]].map(([stap, merk], i) => ['stap' + stap,
  { level: merk, stap, moves: TWINTIG_Z, tips: 3, drawAsked: null, started: 1, updated: 1 + i, patXP: 0, herhaalGezegd: null }])),
  { stap14: { level: 2, stap: 14, moves: ['e2e4', 'e2e4'], tips: 3, drawAsked: null, started: 1, updated: 0, patXP: 0, herhaalGezegd: null } }) });
const KAPOT_HIER = 'Je potje hier kan ik niet meer openen. Een nieuw potje haalt het weg.';
const KAPOT_ALLES = 'Wat bewaard was, kan ik niet meer openen. Een nieuw potje haalt het weg.';
const STAPNAMEN = ['Slaapkop Turbo', ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => 'Slaapkop Turbo +' + d), 'Turbo',
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => 'Turbo +' + d), 'Super Turbo'];
const SLEEP_NAAR = [21, 1, 11, 5, 16, 20, 2, 14, 10, 12, 3, 19, 7, 17, 9, 4, 13, 18, 6, 15, 8];
for (const [W, H] of MATEN) {
  const doelen = '[7.8.10] ' + W + 'x' + H + ': het venster "Hoe sterk speelt Turbo?" met drie potjes scrolt niet, elk doel staat heel in beeld, is te tikken en is 44 bij 44, en de tekst van elke knop past';
  const tekst = '[7.8.10] ' + W + 'x' + H + ': bij elke stap staat de naam op één regel, past de zin in twee regels (ook die over een potje dat niet open kan, en die als niets te lezen is), en blijft de schuif op zijn plek';
  const slepen = '[7.8.10] ' + W + 'x' + H + ': slepen met de duim van 44 breed landt op de stap onder de vinger, en het venster volgt al tijdens het slepen';
  GEVALLEN.push({ regels: [doelen, tekst, slepen], code: `
      const n1 = ${JSON.stringify(doelen)}, n2 = ${JSON.stringify(tekst)}, n3 = ${JSON.stringify(slepen)}, NAMEN = ${JSON.stringify(STAPNAMEN)};
      await vers(${W}, ${H}, { 'schaakheld-potje': ${JSON.stringify(KIES_POTJES)} });
      await klik('#spelTurbo');
      await page.waitForTimeout(500);
      const meet = () => page.evaluate(() => {
        const o = document.getElementById('overlay'), m = document.getElementById('modalBox');
        const uit = { scrolt: o.scrollHeight > o.clientHeight + 1, aantal: 0, klein: [], weg: [], geknipt: [] };
        for (const e of [...m.querySelectorAll('button, input')].filter(e => e.getClientRects().length)) {
          const r = e.getBoundingClientRect(), naam = e.id || e.textContent.trim().slice(0, 24);
          uit.aantal++;
          if (r.width < 43.5 || r.height < 43.5) uit.klein.push(naam + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
          if (e.tagName === 'BUTTON' && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)) uit.geknipt.push(naam);
          const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (r.top < -0.5 || r.left < -0.5 || r.bottom > innerHeight + 0.5 || r.right > innerWidth + 0.5 || !t || !e.contains(t)) uit.weg.push(naam);
        }
        return uit;
      });
      const d = await meet();
      check(n1, 'testopzet: het venster staat open met de drie potjes', d.aantal >= 11 &&
        await page.evaluate(() => document.querySelectorAll('#modalBox .kies-potje').length === 3));
      check(n1, 'het venster scrolt niet (' + await page.evaluate(() => document.getElementById('overlay').scrollHeight) + ' in ${H})', !d.scrolt);
      check(n1, 'elk doel is 44 bij 44' + (d.klein.length ? ': ' + d.klein.join(' | ') : ''), d.klein.length === 0);
      check(n1, 'elk doel staat heel in beeld en is te tikken' + (d.weg.length ? ': ' + d.weg.join(' | ') : ''), d.weg.length === 0);
      check(n1, 'de tekst van elke knop past erin' + (d.geknipt.length ? ': ' + d.geknipt.join(' | ') : ''), d.geknipt.length === 0);
      await foto('kiezer-${W}x${H}');
      let eerste = null;
      for (let s = 1; s <= 21; s++) {
        if (s > 1) await klik('#kiesPlus');
        const t = await page.evaluate(() => {
          const naam = document.getElementById('kiesNaam'), zin = document.getElementById('kiesZin'), m = document.getElementById('modalBox');
          const regels = e => { const z = document.createRange(); z.selectNodeContents(e);
            return new Set([...z.getClientRects()].filter(x => x.width > 0).map(x => Math.round(x.top))).size; };
          const mr = m.getBoundingClientRect(), nr = naam.getBoundingClientRect(), zr = zin.getBoundingClientRect(), s = document.getElementById('kiesSchuif').getBoundingClientRect();
          return { stap: +document.getElementById('kiesSchuif').value, naam: naam.textContent, zin: zin.textContent, naamRegels: regels(naam),
            naamHeel: naam.scrollWidth <= naam.clientWidth + 1 && nr.left >= mr.left - 0.5 && nr.right <= mr.right + 0.5,
            zinRegels: regels(zin), zinHeel: zin.scrollHeight <= zin.clientHeight + 1 && zr.left >= mr.left - 0.5 && zr.right <= mr.right + 0.5,
            schuif: { top: s.top, left: s.left, w: s.width, h: s.height } };
        });
        if (!eerste) eerste = t.schuif;
        check(n2, 'testopzet: plus brengt de schuif op stap ' + s + ' (' + t.stap + ')', t.stap === s && t.naam === NAMEN[s - 1]);
        check(n2, 'stap ' + s + ': de naam heel op één regel (' + t.naamRegels + ')', t.naamRegels === 1 && t.naamHeel);
        check(n2, 'stap ' + s + ': de zin heel in hoogstens twee regels (' + t.zinRegels + ')', t.zinRegels >= 1 && t.zinRegels <= 2 && t.zinHeel);
        if (s === 14) check(n2, 'testopzet: op stap 14 zegt de zin dat het potje niet open kan (' + t.zin + ')', t.zin === ${JSON.stringify(KAPOT_HIER)});
        check(n2, 'stap ' + s + ': de schuif staat waar hij stond', gelijk(eerste, t.schuif));
        if (s === 10) await foto('kiezer-stap10-${W}x${H}');
      }
      const na = await meet();
      check(n1, 'op stap 21 nog steeds: niets scrolt, elk doel heel en 44 bij 44, en elke tekst past', !na.scrolt && na.klein.length === 0 && na.weg.length === 0 &&
        na.geknipt.length === 0);
      const duim = 44;
      for (const doel of ${JSON.stringify(SLEEP_NAAR)}) {
        const r = await rect('#kiesSchuif'), nu = await page.evaluate(() => +document.getElementById('kiesSchuif').value);
        const x = s => r.left + duim / 2 + (s - 1) * (r.w - duim) / 20, y = r.top + r.h / 2;
        await page.mouse.move(x(nu), y);
        await page.mouse.down();
        await page.mouse.move(x(doel), y, { steps: 6 });
        const tijdens = await page.evaluate(() => document.getElementById('kiesNaam').textContent);
        await page.mouse.up();
        const k = await page.evaluate(() => ({ stap: +document.getElementById('kiesSchuif').value, naam: document.getElementById('kiesNaam').textContent }));
        check(n3, 'van stap ' + nu + ' naar ' + doel + ' (' + JSON.stringify(k) + ')', k.stap === doel && k.naam === NAMEN[doel - 1]);
        check(n3, 'tijdens het slepen naar ' + doel + ' al ' + NAMEN[doel - 1] + ' (' + tijdens + ')', tijdens === NAMEN[doel - 1]);
      }
      await vers(${W}, ${H}, { 'schaakheld-potje': 'kapot{' });
      await klik('#spelTurbo');
      await page.waitForTimeout(500);
      const alles = await page.evaluate(() => {
        const zin = document.getElementById('kiesZin'), m = document.getElementById('modalBox'), z = document.createRange();
        z.selectNodeContents(zin);
        const r = zin.getBoundingClientRect(), mr = m.getBoundingClientRect();
        return { zin: zin.textContent, regels: new Set([...z.getClientRects()].filter(x => x.width > 0).map(x => Math.round(x.top))).size,
          heel: zin.scrollHeight <= zin.clientHeight + 1 && r.left >= mr.left - 0.5 && r.right <= mr.right + 0.5 };
      });
      check(n2, 'testopzet: als niets te lezen is, zegt de zin dat (' + alles.zin + ')', alles.zin === ${JSON.stringify(KAPOT_ALLES)});
      check(n2, 'als niets te lezen is: de zin heel in hoogstens twee regels (' + alles.regels + ')', alles.regels >= 1 && alles.regels <= 2 && alles.heel);` });
}

/* Wat de zetten van het kind kostten, staat alleen in de opslag: een bewaard potje met en zonder kosten ziet er thuis, in
   het potje en bij de voorspelvraag hetzelfde uit. In dit potje speelt wit 5.Pxe5, en Turbo vraagt bij d6xe5. */
const VOOR_VRAAG_KOSTEN = ['e2e4', 'e7e5', 'g1f3', 'g8f6', 'f1c4', 'f8c5', 'd2d3', 'd7d6'];
for (const [W, H] of KLEIN) {
  const n = '[7.3.9] ' + W + 'x' + H + ': met en zonder kosten in het bewaarde potje staat er thuis, in het potje en bij de voorspelvraag hetzelfde op het scherm, en als Turbo vraagt, staan de kosten van de zet al bewaard';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      const zetten = ${JSON.stringify(VOOR_VRAAG_KOSTEN)}, doc = JSON.parse(DOC);
      doc.lww.guard = { v: false, t: 1 };
      doc.lww.predict = { v: true, t: 1 };
      const record = { level: 2, stap: 11, moves: zetten, tips: 3, drawAsked: null, started: 1, updated: 1, patXP: 0, herhaalGezegd: null,
        hoe: [null, null, null, null] };
      /* wat een kind ziet: tekst en plek van de delen van het scherm en van elke knop in beeld */
      const beeld = () => page.evaluate(() => {
        const zie = e => !!e && e.getClientRects().length > 0;
        const plek = e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(x => Math.round(x * 10) / 10).join(','); };
        const uit = {};
        for (const id of ['verder', 'board', 'strook', 'bubble', 'modeTitle', 'bewaard', 'onder', 'overlay']) {
          const e = document.getElementById(id);
          uit[id] = zie(e) ? e.innerText + '@' + plek(e) : null;
        }
        uit.knoppen = [...document.querySelectorAll('button')].filter(zie).map(b => b.innerText + '@' + plek(b));
        uit.pagina = [document.documentElement.scrollWidth, document.documentElement.scrollHeight];
        return uit;
      });
      const beelden = {};
      let kosten = null;
      for (const soort of ['zonder', 'met']) {
        const r = soort === 'met' ? Object.assign({}, record, { maat: 1, kosten }) : record;
        await vers(${W}, ${H}, { schaakheld1: JSON.stringify(doc), 'schaakheld-potje': JSON.stringify({ v: 2, games: { 2: r } }) });
        if (!kosten) kosten = await page.evaluate(zetten => {
          const S = newGame(), k = {};
          zetten.forEach((z, p) => {
            const m = legalMoves(S).find(x => moveKey(x) === z);
            if (p % 2 === 0) { const c = moveCost(S, m); k[p] = { z: c.z, b: c.b, s: c.s, e: c.e, lz: c.lz, lb: c.lb, einde: c.einde, d: c.d, punten: c.punten }; }
            makeMove(S, m);
          });
          return k;
        }, zetten);
        await page.evaluate(() => { Math.random = () => 0.1; });
        const thuis = await beeld();
        await klik('#verderKaart'); await page.waitForTimeout(500);
        const spel = await beeld();
        await zet('f3e5'); await page.waitForTimeout(1500);
        const vraag = await beeld();
        const na = await page.evaluate(() => ({ modus: BD.mode, potje: JSON.parse(localStorage.getItem('schaakheld-potje')).games['2'] }));
        check(n, soort + ': testopzet, Turbo vraagt', na.modus === 'predict' && /Welk stuk zet Turbo/.test(vraag.bubble || ''));
        check(n, soort + ': de kosten van de zet staan bewaard terwijl Turbo vraagt', !!na.potje && na.potje.moves.length === 9 && !!na.potje.kosten &&
          !!na.potje.kosten[8] && na.potje.kosten[8].z === 'f3e5');
        beelden[soort] = { thuis, spel, vraag };
        await foto('kosten-' + soort + '-${W}x${H}');
      }
      for (const wat of ['thuis', 'spel', 'vraag']) {
        const a = JSON.stringify(beelden.zonder[wat]), b = JSON.stringify(beelden.met[wat]);
        check(n, wat + ': met en zonder kosten hetzelfde' + (a === b ? '' : ' (' + a + ' / ' + b + ')'), a === b);
      }` });
}

/* Terugkijken na een potje tegen Turbo: het bord blijft staan als het terugkijken opengaat en bij elke stap, de knoppen staan
   in beeld, minstens 44 hoog en breed en met hun tekst heel, de grafiek blijft in de balk bij 20 en bij 200 halve zetten, de
   langste zinnen passen in de strook, en niets scrolt. De twintig halve zetten hebben slagen van beide kanten. */
const SLAGEN_20 = ['e2e4', 'd7d5', 'a2a3', 'd5e4', 'b1c3', 'g8f6', 'd2d3', 'e4d3', 'f1d3', 'd8d3', 'c2d3', 'e7e5',
  'c1g5', 'f8a3', 'a1a3', 'b8c6', 'g5f6', 'g7f6', 'c3d5', 'h8g8'];
const ZETTEN_200 = `(() => { let z = 11; const r = n => { z = (z * 16807) % 2147483647; return z % n; };
  const S = newGame(), uit = [], eindigt = m => { makeMove(S, m); const o = gameStatus(S).over; unmakeMove(S); return o; };
  while (uit.length < 200) {
    const ms = legalMoves(S).filter(m => !eindigt(m)); if (!ms.length) break;
    const m = ms[r(ms.length)]; makeMove(S, m); uit.push(moveKey(m));
  }
  return uit; })()`;
const LANGSTE_KIJKZINNEN = ['Zet 250, jouw zet: <b>Pion b7 → a8, slaat toren, promotie</b>. Bij dit potje keek ik nog niet mee.',
  'Zet 250, jouw zet: <b>lange rokade (O-O-O)</b>. Bij dit potje keek ik nog niet mee.',
  'Zet 250, mijn zet: <b>Pion b2 → a1, slaat toren, promotie</b>.',
  'Zet 250: er was een zet die 13 punten beter was.', 'Zet 250: hier had je een betere zet.'];
for (const [W, H] of KLEIN.concat([[1024, 748]])) {
  const n = '[7.11.12] ' + W + 'x' + H + ': terugkijken: het bord blijft staan, de knoppen staan in beeld en zijn minstens 44 hoog en breed, de grafiek blijft in de balk onder de naam en vrij van ⋯ bij 0, 20 en 200 halve zetten, zonder vakje zonder maat, de langste zinnen passen, en niets scrolt';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      const scrolt = () => page.evaluate(() => { const p = document.getElementById('play');
        return p.scrollHeight > p.clientHeight + 0.5 || document.scrollingElement.scrollHeight > innerHeight + 0.5; });
      const strookPast = () => page.evaluate(() => { const st = document.querySelector('#strook .s-txt'), b = document.getElementById('bubble');
        return st.scrollHeight <= st.clientHeight + 1 && b.getBoundingClientRect().bottom <= st.getBoundingClientRect().bottom + 0.5; });
      const knoppen = () => page.evaluate(() => [...document.querySelectorAll('#actionRow .btn')].filter(b => b.getClientRects().length).map(b => {
        const r = b.getBoundingClientRect();
        return { t: b.textContent, top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height, past: b.scrollWidth <= b.clientWidth + 1 }; }));
      const tik = t => page.locator('#actionRow .btn', { hasText: t }).first().click({ timeout: 3000 });
      const grafiek = () => page.evaluate(() => {
        const g = document.getElementById('grafiek'), balk = document.querySelector('.play-bar');
        const r = e => { const x = e.getBoundingClientRect(); return { top: x.top, bottom: x.bottom, left: x.left, right: x.right, w: x.width, h: x.height }; };
        const naam = document.getElementById('modeTitle'), nr = r(naam), boven = document.elementFromPoint((nr.left + nr.right) / 2, (nr.top + nr.bottom) / 2);
        return { g: g.getClientRects().length ? r(g) : null, balk: r(balk), kolommen: [...g.querySelectorAll('.gk-k')].map(r), anders: [...g.querySelectorAll('.gk-stip, .gk-lijn')].map(r),
          gekleurd: [...g.querySelectorAll('.gk-k.voor, .gk-k.achter')].map(r), naam: nr, naamTekst: naam.textContent, naamBoven: boven === naam || naam.contains(boven),
          meer: r(document.getElementById('meerBtn')), verschil: document.getElementById('verschil').getClientRects().length > 0,
          voor: [...g.querySelectorAll('.gk-k.voor')].map(k => getComputedStyle(k).backgroundColor),
          achter: [...g.querySelectorAll('.gk-k.achter')].map(k => getComputedStyle(k).backgroundColor) }; });
      const in_ = (a, b) => a.top >= b.top - 0.5 && a.bottom <= b.bottom + 0.5 && a.left >= b.left - 0.5 && a.right <= b.right + 0.5;
      /* de balk bij het terugkijken: de naam heel in beeld en boven de grafiek, de grafiek en wat erin staat vrij van ⋯ (in de
         zijkolom staat ⋯ een rij hoger), en niets zonder maat; een kolom van een gelijke stand is plat */
      const balkKlopt = (m, g) => {
        check(n, m + 'de naam staat heel in beeld, boven de grafiek en door niets bedekt (' + g.naamTekst + ')', !!g.g && g.naam.w > 0 && g.naam.h >= 10 &&
          in_(g.naam, g.balk) && g.naam.bottom <= g.g.top + 0.5 && g.naamBoven && g.naamTekst.length > 0);
        const vrij = x => g.meer.left - x.right >= 1 || x.left - g.meer.right >= 1 || x.top - g.meer.bottom >= 1 || g.meer.top - x.bottom >= 1;
        check(n, m + 'de grafiek, de stippen en de lijn raken ⋯ niet', !!g.g && [g.g].concat(g.anders, g.kolommen).every(vrij));
        check(n, m + 'geen vakje zonder maat: de grafiek minstens 16 hoog, elke kolom breed, elke gekleurde kolom hoog, de stippen en de lijn', !!g.g && g.g.w > 0 && g.g.h >= 16 &&
          g.kolommen.every(k => k.w > 0) && g.gekleurd.every(k => k.h > 0) && g.anders.every(k => k.w > 0 && k.h > 0));
      };
      await vers(${W}, ${H});
      await startPotje();
      const voor0 = await rect('#board');
      await page.evaluate(() => endGame({ over: true, result: 'b', reason: 'opgave' }));
      await page.waitForTimeout(1600);
      await klikTekst(/Bekijk het bord/);
      await page.waitForTimeout(300);
      await foto('7.11.12-${W}x${H}-0');
      const m0 = 'zonder halve zet: ', rij0 = await knoppen(), g0 = await grafiek();
      check(n, m0 + 'het bord bleef staan, en onder het bord ◀ ▶ Uitslag (' + rij0.map(x => x.t).join(' | ') + ')', gelijk(voor0, await rect('#board')) &&
        rij0.map(x => x.t).join('|') === '◀|▶|Uitslag');
      for (const x of rij0) check(n, m0 + x.t + ' in beeld, minstens 44 hoog en breed, en de tekst past', binnen(x, ${W}, ${H}) && x.h >= 44 && x.w >= 44 && x.past);
      check(n, m0 + 'een lege grafiek in de balk', !!g0.g && in_(g0.g, g0.balk) && g0.kolommen.length === 0 && g0.anders.length === 0 && !g0.verschil);
      balkKlopt(m0, g0);
      check(n, m0 + 'niets scrolt en de strook past', !(await scrolt()) && await strookPast());
      await tik('Uitslag');
      await page.waitForTimeout(300);
      check(n, m0 + 'Uitslag: de kaart is terug', await page.evaluate(() => !!document.getElementById('eindkaart').getClientRects().length));
      for (const lengte of [20, 200]) {
        await vers(${W}, ${H});
        const zetten = lengte === 20 ? ${JSON.stringify(SLAGEN_20)} : await page.evaluate(${JSON.stringify(ZETTEN_200)});
        check(n, 'testopzet: een potje van ' + lengte + ' halve zetten (' + zetten.length + ')', zetten.length === lengte);
        await startPotje();
        const voor = await rect('#board');
        await page.evaluate(zetten => { const S = session.S;
          for (const k of zetten) makeMove(S, legalMoves(S).find(x => moveKey(x) === k));
          for (const p of [4, 8, 12]) session.kosten[p] = { s: 300, e: 0, einde: { z: null, b: null }, punten: { verschil: 13 } };
          nieuweStand(S); renderBoard();
          endGame({ over: true, result: 'b', reason: 'opgave' }); }, zetten);
        await page.waitForTimeout(1600);
        await klikTekst(/Bekijk het bord/);
        await page.waitForTimeout(300);
        await foto('7.11.12-${W}x${H}-' + lengte);
        const m = lengte + ' halve zetten: ';
        check(n, m + 'de kaart ligt opzij', await page.evaluate(() => !document.getElementById('eindkaart').getClientRects().length));
        check(n, m + 'het bord bleef staan toen het terugkijken opende', gelijk(voor, await rect('#board')));
        const rij = await knoppen();
        check(n, m + 'onder het bord ◀ ▶ ⏭ Stip Uitslag (' + rij.map(x => x.t).join(' | ') + ')', rij.map(x => x.t).join('|') === '◀|▶|⏭ Stip|Uitslag');
        for (const x of rij) check(n, m + x.t + ' in beeld, minstens 44 hoog en breed, en de tekst past (' + Math.round(x.w) + 'x' + Math.round(x.h) + ')',
          binnen(x, ${W}, ${H}) && x.h >= 44 && x.w >= 44 && x.past);
        const g = await grafiek();
        check(n, m + 'de grafiek staat in de balk, het puntenverschil niet', !!g.g && in_(g.g, g.balk) && !g.verschil);
        check(n, m + 'elke kolom in de grafiek (' + g.kolommen.length + ')', g.kolommen.length === lengte && !!g.g && g.kolommen.every(k => in_(k, g.g)));
        check(n, m + 'de stippen en de lijn in de balk', g.anders.length === 4 && g.anders.every(k => in_(k, g.balk)));
        balkKlopt(m, g);
        check(n, m + 'groen als het kind voor staat en koraal eronder (' + g.voor[0] + ', ' + g.achter[0] + ')', g.voor.length > 0 && g.achter.length > 0 &&
          g.voor.every(c => c === 'rgb(70, 180, 102)') && g.achter.every(c => c === 'rgb(255, 111, 89)'));
        check(n, m + 'niets scrolt en de strook past', !(await scrolt()) && await strookPast());
        const fout = [];
        for (let i = 0; i < 19; i++) {
          await tik('◀');
          if (!gelijk(voor, await rect('#board')) || !(await strookPast()) || await scrolt()) fout.push(i);
        }
        await tik('⏭ Stip');
        if (!gelijk(voor, await rect('#board')) || !(await strookPast()) || await scrolt()) fout.push('stip');
        await tik('▶');
        if (!gelijk(voor, await rect('#board')) || !(await strookPast()) || await scrolt()) fout.push('▶');
        await foto('7.11.12-${W}x${H}-' + lengte + '-stap');
        check(n, m + 'bij elke stap blijft het bord staan, past de zin en scrolt niets (' + fout.join(', ') + ')', !fout.length);
        check(n, m + 'na het stappen staan de knoppen nog in beeld', (await knoppen()).every(x => binnen(x, ${W}, ${H}) && x.h >= 44 && x.w >= 44));
        const g2 = await grafiek();
        check(n, m + 'de grafiek staat nog in de balk', !!g2.g && in_(g2.g, g2.balk) && g2.anders.every(k => in_(k, g2.balk)));
        balkKlopt(m + 'na het stappen: ', g2);
        await tik('Uitslag');
        await page.waitForTimeout(300);
        check(n, m + 'Uitslag: de kaart is terug en het bord staat op zijn plek', await page.evaluate(() => !!document.getElementById('eindkaart').getClientRects().length) &&
          gelijk(voor, await rect('#board')) && !(await scrolt()));
      }
      await klikTekst(/Bekijk het bord/);
      await page.waitForTimeout(200);
      const lang = await page.evaluate(zinnen => {
        const st = document.querySelector('#strook .s-txt'), b = document.getElementById('bubble');
        return zinnen.map(p => { say(p); return { p, past: st.scrollHeight <= st.clientHeight + 1 && b.getBoundingClientRect().bottom <= st.getBoundingClientRect().bottom + 0.5 }; });
      }, ${JSON.stringify(LANGSTE_KIJKZINNEN)});
      for (const x of lang) check(n, 'past heel in de strook: ' + x.p, x.past);` });
}

/* Waarom bij een stip in het terugkijken: de knop naast de langste zin van een stip, de stappen van de les in het
   terugkijken met de langste zinnen die een les heeft, het bord dat blijft staan van het terugkijken naar de stappen en
   terug, en niets dat scrolt. Het potje van de flowregels: drie lessen, de eerste een verlies met vier stappen. */
const WAAROM_21 = ['e2e4', 'e7e5', 'g1f3', 'd7d6', 'f3g5', 'd8g5', 'd2d3', 'a7a6', 'a2a3', 'b7b6', 'c1g5', 'a6a5', 'h2h3', 'g8f6',
  'b1c3', 'f6g8', 'c3b1', 'g8f6', 'b1c3', 'f6g8', 'c3b1'];
const LANGSTE_STIPZINNEN = LANGSTE_KIJKZINNEN.filter(z => !/jouw zet|mijn zet/.test(z));
for (const [W, H] of KLEIN) {
  const n = '[7.12.7] ' + W + 'x' + H + ': Waarom: de knop staat in de strook naast de langste zin van een stip, minstens 44 hoog en breed; in de stappen passen de langste zinnen van een les; het bord blijft staan van het terugkijken naar de stappen en terug, en niets scrolt';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      const scrolt = () => page.evaluate(() => { const p = document.getElementById('play');
        return p.scrollHeight > p.clientHeight + 0.5 || document.scrollingElement.scrollHeight > innerHeight + 0.5; });
      const strookPast = () => page.evaluate(() => { const st = document.querySelector('#strook .s-txt'), b = document.getElementById('bubble');
        return st.scrollHeight <= st.clientHeight + 1 && b.getBoundingClientRect().bottom <= st.getBoundingClientRect().bottom + 0.5; });
      const zegt = zinnen => page.evaluate(zinnen => { const st = document.querySelector('#strook .s-txt'), b = document.getElementById('bubble');
        return zinnen.map(p => { say(p);
          return { p, past: !/undefined/.test(p) && st.scrollHeight <= st.clientHeight + 1 && b.getBoundingClientRect().bottom <= st.getBoundingClientRect().bottom + 0.5 }; }); }, zinnen);
      const knop = () => page.evaluate(() => { const b = document.getElementById('kijkKnop'), q = document.getElementById('strook').getBoundingClientRect();
        if (!b.getClientRects().length) return null;
        const r = b.getBoundingClientRect();
        return { t: b.textContent, top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height, past: b.scrollWidth <= b.clientWidth + 1,
          inStrook: r.top >= q.top - 0.5 && r.bottom <= q.bottom + 0.5 && r.left >= q.left - 0.5 && r.right <= q.right + 0.5 }; });
      const knopGoed = k => !!k && binnen(k, ${W}, ${H}) && k.h >= 44 && k.w >= 44 && k.past && k.inStrook && k.t === '👀 Waarom?';
      const knoppen = () => page.evaluate(() => [...document.querySelectorAll('#actionRow .btn')].filter(b => b.getClientRects().length).map(b => {
        const r = b.getBoundingClientRect();
        return { t: b.textContent, top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height, past: b.scrollWidth <= b.clientWidth + 1 }; }));
      const rijGoed = rij => rij.length > 0 && rij.every(x => binnen(x, ${W}, ${H}) && x.h >= 44 && x.w >= 44 && x.past);
      const tik = t => page.locator('#actionRow .btn', { hasText: t }).first().click({ timeout: 3000 });
      await vers(${W}, ${H});
      await startPotje();
      const voor = await rect('#board');
      await page.evaluate(zetten => { const S = session.S;
        for (const z of zetten) { const m = legalMoves(S).find(x => moveKey(x) === z);
          if (S.turn === 'w') session.kosten[S.hist.length] = kostVan(moveCost(S, m));
          makeMove(S, m); }
        nieuweStand(S); renderBoard();
        endGame(gameEnd(S)); }, ${JSON.stringify(WAAROM_21)});
      await page.waitForTimeout(1600);
      await klikTekst(/Bekijk het bord/);
      await page.waitForTimeout(300);
      check(n, 'testopzet: het terugkijken met drie stippen, en nog geen Waarom', await page.evaluate(() => !!kijk && kijk.stippen.join() === '5,9,21') && !(await knop()));
      await tik('⏭ Stip');
      await page.waitForTimeout(200);
      await foto('7.12.7-${W}x${H}-stip');
      const k1 = await knop();
      check(n, 'bij de stip: Waarom in de strook en in beeld, minstens 44 hoog en breed, en de tekst past (' + JSON.stringify(k1) + ')', knopGoed(k1));
      check(n, 'bij de stip: de zin past naast de knop, het bord staat en niets scrolt', await strookPast() && gelijk(voor, await rect('#board')) && !(await scrolt()));
      for (const x of await zegt(${JSON.stringify(LANGSTE_STIPZINNEN)})) check(n, 'past heel naast Waarom: ' + x.p, x.past);
      check(n, 'met de langste zin staat Waarom er nog goed', knopGoed(await knop()));
      await page.locator('#kijkKnop').click({ timeout: 3000 });
      await page.waitForTimeout(300);
      check(n, 'testopzet: de stappen staan open, zonder Waarom in de strook', await page.evaluate(() => !!momentLoop) && !(await knop()));
      const fout = [];
      let stappen = 0;
      for (let i = 0; i < 6; i++) {
        stappen++;
        const rij = await knoppen();
        if (!gelijk(voor, await rect('#board')) || !(await strookPast()) || await scrolt() || rij.length !== 2 || !rijGoed(rij)) fout.push(i + 1);
        if (i === 1) await foto('7.12.7-${W}x${H}-stap2');
        if (!rij.some(x => /Verder/.test(x.t))) break;
        await tik('Verder');
        await page.waitForTimeout(500);
      }
      check(n, 'testopzet: vier stappen (' + stappen + ')', stappen === 4);
      check(n, 'bij elke stap blijft het bord staan, past de zin, staan beide knoppen in beeld, minstens 44 hoog en breed, en scrolt niets (' + fout.join(', ') + ')', !fout.length);
      const les = await page.evaluate(([lessen, zet]) => {
        const zinnen = ['Zet 123, jouw zet: <b>' + zet + '</b>.', 'Beter was: <b>' + zet + '</b>.'];
        for (const k of lessen) { const t = momentTekst(k); zinnen.push(k.kind === 'goed' ? t.tekst : t.zin); if (t.volgende) zinnen.push(t.volgende); }
        return zinnen;
      }, [${JSON.stringify(LANGSTE_LESSEN)}, ${JSON.stringify(LANGE_ZET)}]);
      check(n, 'testopzet: een zin voor elke stap en elke soort les (' + les.length + ')', les.length >= 60);
      for (const x of await zegt(les)) check(n, 'past heel in de strook in de stappen: ' + x.p, x.past);
      await tik('Terug');
      await page.waitForTimeout(300);
      await foto('7.12.7-${W}x${H}-terug');
      check(n, 'Terug: het terugkijken met Waarom, het bord op zijn plek, de zin past, de knoppen staan in beeld en niets scrolt', knopGoed(await knop()) &&
        gelijk(voor, await rect('#board')) && await strookPast() && !(await scrolt()) && rijGoed(await knoppen()) &&
        (await knoppen()).map(x => x.t).join('|') === '◀|▶|⏭ Stip|Uitslag');` });
}

/* "💭 Je plan?" bij het terugkijken: de knop staat in de strook naast de zin van de zet en is minstens 44 hoog; bij elke zin van het
   antwoord blijft het bord staan, past de zin en staan de knoppen in beeld; de langste zin van elke soort past, en niets scrolt. In
   dit potje slaat Turbo met zijn zevende zet een toren en promoveert, en na zijn tiende zet verwacht hij 11.Lc1 Dxc1 mat. */
const MAT_METEEN = ['d2d4', 'd7d5', 'b2b3', 'c8d7', 'c1f4', 'b8c6', 'c2c4', 'd5c4', 'a2a3', 'c4b3', 'd1d3', 'b3b2', 'd3h7', 'b2a1q',
  'h7e4', 'g8f6', 'g2g4', 'f6e4', 'a3a4', 'a1b1'];
const LANGSTE_PLANZINNEN = ['Die zet ken ik uit mijn openingsboek.', 'Die zet deed ik zomaar. Ik lette even niet op! 😴',
  'Ik kijk hier alleen naar slaan: wat ik kan pakken, en wat jij dan terugpakt.',
  'Ik kijk één zet van jou vooruit. Ik verwacht dit: <b>Pion b7 → a8, slaat toren, promotie</b>', 'Ik verwacht dit van jou: <b>Pion b7 → a8, slaat toren, promotie</b>',
  'En dan speel ik dit: <b>Pion b2 → a1, slaat toren, promotie</b>', 'Zo ver als ik kijk, win ik daarmee 39 punten.', 'Zo ver als ik kijk, win ik er niets mee.',
  'Dan sta jij mat.', 'Daarna kan ik mat zetten.', 'Dan sta ik mat. Knap gedaan!', 'Daarna kun jij mij mat zetten. Knap gedaan!',
  'Met deze zet sta jij mat.', 'Met deze zet sta jij pat. Dat is remise.', 'Met deze zet is het remise.', 'Verder kijk ik niet. Jij kunt verder kijken dan ik!'];
const LANGSTE_ZETZINNEN_TURBO = ['Zet 250, mijn zet: <b>Pion b2 → a1, slaat toren, promotie</b>.', 'Zet 250, mijn zet: <b>lange rokade (O-O-O)</b>.'];
for (const [W, H] of KLEIN.concat([[1024, 748]])) {
  const n = '[7.13.14] ' + W + 'x' + H + ': Je plan: de knop in de strook naast de zin, minstens 44 hoog; bij elke zin van het antwoord blijft het bord staan, past de zin en ' +
    'staan de knoppen in beeld; de langste zinnen passen, en niets scrolt';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      const scrolt = () => page.evaluate(() => { const p = document.getElementById('play');
        return p.scrollHeight > p.clientHeight + 0.5 || document.scrollingElement.scrollHeight > innerHeight + 0.5; });
      const strookPast = () => page.evaluate(() => { const st = document.querySelector('#strook .s-txt'), b = document.getElementById('bubble');
        return st.scrollHeight <= st.clientHeight + 1 && b.getBoundingClientRect().bottom <= st.getBoundingClientRect().bottom + 0.5; });
      const knoppen = () => page.evaluate(() => [...document.querySelectorAll('#actionRow .btn')].filter(b => b.getClientRects().length).map(b => {
        const r = b.getBoundingClientRect();
        return { t: b.textContent, top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height, past: b.scrollWidth <= b.clientWidth + 1 }; }));
      const tik = t => page.locator('#actionRow .btn', { hasText: t }).first().click({ timeout: 3000 });
      const planKnop = () => page.evaluate(() => { const k = document.getElementById('kijkKnop'), s = document.getElementById('strook');
        if (!k || !k.getClientRects().length) return null;
        const r = k.getBoundingClientRect(), q = s.getBoundingClientRect(), t = document.querySelector('#strook .s-txt').getBoundingClientRect();
        return { t: k.textContent, h: r.height, w: r.width, inStrook: r.top >= q.top - 0.5 && r.bottom <= q.bottom + 0.5 && r.left >= q.left - 0.5 && r.right <= q.right + 0.5,
          naastZin: r.left >= t.right - 0.5, past: k.scrollWidth <= k.clientWidth + 1 }; });
      await vers(${W}, ${H});
      await startPotje();
      const voor = await rect('#board');
      await page.evaluate(zetten => { const S = session.S;
        for (const k of zetten) makeMove(S, legalMoves(S).find(x => moveKey(x) === k));
        session.sterkte = 16;
        session.hoe = zetten.filter((z, i) => i % 2 === 1).map(() => 'zoek');
        nieuweStand(S); renderBoard();
        endGame({ over: true, result: 'b', reason: 'opgave' }); }, ${JSON.stringify(MAT_METEEN)});
      await page.waitForTimeout(1600);
      await klikTekst(/Bekijk het bord/);
      await page.waitForTimeout(300);
      for (let i = 0; i < 6; i++) await tik('◀');
      const fout = [];
      const meet = async (wat, knop) => {
        if (!gelijk(voor, await rect('#board'))) fout.push(wat + ': het bord bewoog');
        if (!(await strookPast())) fout.push(wat + ': de zin past niet');
        if (await scrolt()) fout.push(wat + ': het scherm scrolt');
        const k = await planKnop();
        if (knop && !(k && k.inStrook && k.naastZin && k.h >= 44 && k.past)) fout.push(wat + ': de knop ' + JSON.stringify(k));
        if (!knop && k) fout.push(wat + ': de knop staat er nog');
        for (const x of await knoppen()) if (!(binnen(x, ${W}, ${H}) && x.h >= 44 && x.past)) fout.push(wat + ': ' + x.t + ' ' + Math.round(x.w) + 'x' + Math.round(x.h));
      };
      check(n, 'testopzet: bij de promotie van Turbo met de knop (' + await page.evaluate(() => document.getElementById('bubble').innerHTML) + ')', !!(await planKnop()) &&
        await page.evaluate(() => document.getElementById('bubble').innerHTML.includes('Pion b2 → a1, slaat toren, promotie')));
      await foto('7.13.14-${W}x${H}-knop');
      await meet('bij de promotie', true);
      for (let i = 0; i < 6; i++) await tik('▶');
      await meet('bij de laatste zet', true);
      await page.locator('#kijkKnop').click({ timeout: 3000 });
      await page.waitForTimeout(1500);
      const gezien = [];
      for (let i = 0; i < 6; i++) {
        gezien.push(await page.evaluate(() => document.getElementById('bubble').innerHTML));
        await foto('7.13.14-${W}x${H}-zin' + i);
        await meet('zin ' + (i + 1), false);
        if (!(await knoppen()).some(x => x.t.includes('Verder'))) break;
        await tik('Verder');
      }
      check(n, 'testopzet: vier zinnen (' + gezien.join(' | ') + ')', gezien.length === 4 && gezien[3].startsWith('Verder kijk ik niet'));
      const lang = await page.evaluate(zinnen => {
        const st = document.querySelector('#strook .s-txt'), b = document.getElementById('bubble');
        return zinnen.map(p => { say(p); return { p, past: st.scrollHeight <= st.clientHeight + 1 && b.getBoundingClientRect().bottom <= st.getBoundingClientRect().bottom + 0.5 }; });
      }, ${JSON.stringify(LANGSTE_PLANZINNEN)});
      for (const x of lang) check(n, 'past heel in de strook: ' + x.p, x.past);
      await tik('Oké');
      await page.waitForTimeout(200);
      await meet('na Oké', true);
      const langMetKnop = await page.evaluate(zinnen => {
        const st = document.querySelector('#strook .s-txt'), b = document.getElementById('bubble');
        return zinnen.map(p => { say(p); return { p, past: st.scrollHeight <= st.clientHeight + 1 && b.getBoundingClientRect().bottom <= st.getBoundingClientRect().bottom + 0.5 }; });
      }, ${JSON.stringify(LANGSTE_ZETZINNEN_TURBO)});
      for (const x of langMetKnop) check(n, 'past heel in de strook naast de knop: ' + x.p, x.past);
      await meet('de langste zin naast de knop', true);
      check(n, 'bij elke zin past alles en blijft het bord staan (' + fout.join('; ') + ')', !fout.length);` });
}

/* Afgelopen potjes voor de kaart "Je laatste potjes" op Ik, gemaakt in de pagina met de engine van de app: een potje van
   o.lengte halve zetten zonder einde, met o.tien tien potjes (dat potje opgegeven, 199 halve zetten ervan remise
   afgesproken, en een mat van het kind), verspreid over dertig dagen zodat er dagen van twee cijfers bij zijn; zonder
   o.tien alleen dat potje, opgegeven op stap 10, met drie stippen. */
const KLAAR_MAKER = `((o) => {
  let z = 5; const r = n => { z = (z * 16807) % 2147483647; return z % n; };
  const uit = (B, m) => { makeMove(B, m); const e = gameEnd(B).over; unmakeMove(B); return e; };
  const S = newGame(), lang = [];
  while (lang.length < o.lengte) { const ms = legalMoves(S).filter(m => !uit(S, m)); if (!ms.length) break; const m = ms[r(ms.length)]; makeMove(S, m); lang.push(moveKey(m)); }
  const potje = (i, moves, uitslag, reden, extra) => Object.assign({ started: 1794700000000 - i * 86400000, stap: 14, moves, uitslag, reden,
    eind: Date.now() - i * 3 * 86400000 - 3600000, hoe: new Array(Math.floor(moves.length / 2)).fill(null) }, extra || {});
  if (!o.tien) {
    const T = newGame(), kosten = {};
    lang.forEach((k, p) => {
      if ([4, 8, 12].includes(p)) kosten[p] = { z: k, b: moveKey(legalMoves(T).find(x => moveKey(x) !== k && !uit(T, x))), s: 300, e: 0, lz: [], lb: [],
        einde: { z: null, b: null }, d: 1, punten: { verlies: 0, winst: 0, verschil: 13 } };
      makeMove(T, legalMoves(T).find(x => moveKey(x) === k));
    });
    return { zetten: lang.length, klaar: JSON.stringify({ v: 1, potjes: [potje(0, lang, 'verloren', 'opgave', { stap: 10, maat: 1, kosten })] }) };
  }
  const mat = ['e2e4', 'f7f6', 'd2d4', 'g7g5', 'd1h5'], potjes = [];
  for (let i = 0; i < 10; i++) potjes.push(i % 3 === 0 ? potje(i, lang, 'verloren', 'opgave') : i % 3 === 1 ? potje(i, lang.slice(0, 199), 'remise', 'remise') : potje(i, mat, 'gewonnen', 'mat'));
  return { zetten: lang.length, klaar: JSON.stringify({ v: 1, potjes }) };
})`;

/* Ik met tien afgelopen potjes: de kaart staat onder de andere, die hun plek houden; elke rij is te tikken en zijn tekst
   staat heel op één regel; de tab scrolt zoals hij deed, tot de laatste rij boven de tabbalk; en Klaar brengt het kind
   terug bij de kaart. */
for (const [W, H] of KLEIN) {
  const n = '[7.14.16] ' + W + 'x' + H + ': Ik met tien afgelopen potjes: de kaart staat onderaan, elke rij is minstens 44 hoog met zijn tekst heel op één regel, de andere kaarten houden hun plek, de tab scrolt tot de laatste rij boven de tabbalk, en Klaar brengt het kind terug bij de kaart';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      const KAARTEN = ['#levelPath', '#ikBewaard', '#badgeGrid', '#themeRow', '#weekCard', '#vormList', '#patBook'];
      const plekken = () => page.evaluate(ids => ids.map(s => { const r = document.querySelector(s).getBoundingClientRect();
        return [r.top + scrollY, r.left, r.width, r.height].map(x => Math.round(x * 10) / 10); }), KAARTEN);
      await vers(${W}, ${H});
      await klik('#tabIk');
      await page.waitForTimeout(300);
      const zonder = await plekken();
      check(n, 'zonder potjes geen kaart', !(await rect('#ikPotjes')));
      const gemaakt = await page.evaluate(${JSON.stringify(KLAAR_MAKER)} + '({ lengte: 200, tien: true })');
      check(n, 'testopzet: een potje van 200 halve zetten', gemaakt.zetten === 200);
      await vers(${W}, ${H}, { 'schaakheld-klaar': gemaakt.klaar });
      await klik('#tabIk');
      await page.waitForTimeout(300);
      const met = await plekken();
      check(n, 'de andere kaarten houden hun plek' + (JSON.stringify(zonder) === JSON.stringify(met) ? '' : ' (' + JSON.stringify(zonder) + ' / ' + JSON.stringify(met) + ')'),
        JSON.stringify(zonder) === JSON.stringify(met));
      const k = await page.evaluate(() => {
        const kaart = document.getElementById('ikPotjes'), kr = kaart.getBoundingClientRect(), boek = document.getElementById('patBook').closest('.home-card').getBoundingClientRect();
        const rijen = [...kaart.querySelectorAll('.klaar-rij')].map(b => {
          const r = b.getBoundingClientRect(), t = b.firstElementChild, p = b.lastElementChild, z = document.createRange();
          z.selectNodeContents(t.lastChild);
          const plaat = t.querySelector('.turbo'), pl = plaat && plaat.getBoundingClientRect();
          const tr = t.getBoundingClientRect(), pr = p.getBoundingClientRect();
          return { tekst: t.textContent, plaat: !plaat || (pl.width > 10 && pl.top >= r.top && pl.bottom <= r.bottom && pl.right <= z.getBoundingClientRect().left + 4), h: r.height, binnen: r.left >= kr.left - 0.5 && r.right <= kr.right + 0.5,
            regels: new Set([...z.getClientRects()].filter(x => x.width > 0).map(x => Math.round(x.top))).size,
            heel: b.scrollWidth <= b.clientWidth + 1 && tr.left >= r.left - 0.5 && tr.right <= pr.left + 0.5 && pr.right <= r.right + 0.5 };
        });
        return { onder: kr.top >= boek.bottom - 0.5 && kaart === kaart.parentElement.lastElementChild, rijen, scrolt: kaart.scrollHeight > kaart.clientHeight + 1 };
      });
      check(n, 'de kaart staat onderaan Ik, onder het Trucenboekje', k.onder);
      check(n, 'tien rijen (' + k.rijen.length + ')', k.rijen.length === 10);
      for (const x of k.rijen) check(n, x.tekst + ': minstens 44 hoog, binnen de kaart, op één regel en heel (' + Math.round(x.h) + ' hoog, ' + x.regels + ' regels)',
        x.h >= 44 && x.binnen && x.regels === 1 && x.heel && x.plaat);
      check(n, 'testopzet: de langste tekst staat erbij', k.rijen.some(x => /^ Turbo won · 100 zetten · \\d+ [a-z]{3}$/.test(x.tekst)));
      const p = await pagina();
      check(n, 'de pagina scrolt, niet opzij, en de kaart zelf scrolt niet', p.sh > p.H && p.sw <= p.W + 1 && !k.scrolt);
      const raak = await page.evaluate(() => [...document.querySelectorAll('#ikPotjes .klaar-rij')].map(b => { b.scrollIntoView({ block: 'center' });
        const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && b.contains(e); }));
      check(n, 'elke rij is met scrollen te bereiken en te tikken (' + raak.join(',') + ')', raak.length === 10 && raak.every(Boolean));
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(150);
      const eind = await page.evaluate(() => { const rs = document.querySelectorAll('#ikPotjes .klaar-rij');
        return { onder: rs[rs.length - 1].getBoundingClientRect().bottom, tab: document.querySelector('.tabbar').getBoundingClientRect().top }; });
      check(n, 'helemaal onderaan staat de laatste rij boven de tabbalk (' + JSON.stringify(eind) + ')', eind.onder <= eind.tab + 0.5);
      await foto('7.14.16-${W}x${H}');
      await page.locator('#ikPotjes .klaar-rij').nth(4).click({ timeout: 3000 });
      await page.waitForTimeout(400);
      check(n, 'een tik op een rij opent het terugkijken', await page.evaluate(() => !document.getElementById('scr-play').classList.contains('hidden') && !!kijk));
      await page.locator('#actionRow .btn', { hasText: 'Klaar' }).first().click({ timeout: 3000 });
      await page.waitForTimeout(400);
      const terug = await page.evaluate(() => {
        const t = document.querySelector('#ikPotjes .card-title').getBoundingClientRect(), kop = document.querySelector('header.top').getBoundingClientRect();
        return { ik: !document.getElementById('view-ik').classList.contains('hidden'), top: t.top, bottom: t.bottom, kop: kop.bottom,
          tab: document.querySelector('.tabbar').getBoundingClientRect().top }; });
      check(n, 'Klaar: terug op Ik, met de kop van de kaart in beeld tussen de kop van de app en de tabbalk (' + JSON.stringify(terug) + ')',
        terug.ik && terug.top >= terug.kop - 0.5 && terug.bottom <= terug.tab + 0.5);
      await foto('7.14.16-${W}x${H}-terug');` });
}

/* Het terugkijken van een bewaard potje past zoals na een potje ([7.11.12]): het bord staat waar het in een potje staat,
   de knoppen staan in beeld en zijn minstens 44 hoog en breed, de grafiek blijft in de balk naast de langste naam van een
   stap, bij 20 en bij 200 halve zetten, de strook past en niets scrolt. */
for (const [W, H] of KLEIN.concat([[1024, 748]])) {
  const n = '[7.14.17] ' + W + 'x' + H + ': het terugkijken van een bewaard potje: het bord staat waar het in een potje staat, de knoppen staan in beeld en zijn minstens 44 hoog en breed, de grafiek blijft in de balk bij 20 en 200 halve zetten, de strook past, en niets scrolt';
  GEVALLEN.push({ regels: [n], code: `
      const n = ${JSON.stringify(n)};
      const scrolt = () => page.evaluate(() => { const p = document.getElementById('play');
        return p.scrollHeight > p.clientHeight + 0.5 || document.scrollingElement.scrollHeight > innerHeight + 0.5; });
      const strookPast = () => page.evaluate(() => { const st = document.querySelector('#strook .s-txt'), b = document.getElementById('bubble');
        return st.scrollHeight <= st.clientHeight + 1 && b.getBoundingClientRect().bottom <= st.getBoundingClientRect().bottom + 0.5; });
      const knoppen = () => page.evaluate(() => [...document.querySelectorAll('#actionRow .btn')].filter(b => b.getClientRects().length).map(b => {
        const r = b.getBoundingClientRect();
        return { t: b.textContent, top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height, past: b.scrollWidth <= b.clientWidth + 1 }; }));
      const tik = t => page.locator('#actionRow .btn', { hasText: t }).first().click({ timeout: 3000 });
      const grafiek = () => page.evaluate(() => {
        const g = document.getElementById('grafiek'), balk = document.querySelector('.play-bar');
        const r = e => { const x = e.getBoundingClientRect(); return { top: x.top, bottom: x.bottom, left: x.left, right: x.right, w: x.width, h: x.height }; };
        return { g: g.getClientRects().length ? r(g) : null, balk: r(balk), kolommen: [...g.querySelectorAll('.gk-k')].map(r), anders: [...g.querySelectorAll('.gk-stip, .gk-lijn')].map(r),
          verschil: document.getElementById('verschil').getClientRects().length > 0, naam: document.getElementById('modeTitle').textContent }; });
      const in_ = (a, b) => a.top >= b.top - 0.5 && a.bottom <= b.bottom + 0.5 && a.left >= b.left - 0.5 && a.right <= b.right + 0.5;
      for (const lengte of [20, 200]) {
        await vers(${W}, ${H});
        const gemaakt = await page.evaluate(${JSON.stringify(KLAAR_MAKER)} + '({ lengte: ' + lengte + ' })');
        check(n, 'testopzet: een potje van ' + lengte + ' halve zetten (' + gemaakt.zetten + ')', gemaakt.zetten === lengte);
        await vers(${W}, ${H}, { 'schaakheld-klaar': gemaakt.klaar });
        await startPotje();
        const voor = await rect('#board');
        await klik('#backBtn');
        await page.waitForTimeout(300);
        await klik('#tabIk');
        await page.waitForTimeout(300);
        await page.locator('#ikPotjes .klaar-rij').first().click({ timeout: 3000 });
        await page.waitForTimeout(400);
        await foto('7.14.17-${W}x${H}-' + lengte);
        const m = lengte + ' halve zetten: ';
        check(n, m + 'het bord staat waar het in een potje staat', gelijk(voor, await rect('#board')));
        const rij = await knoppen();
        check(n, m + 'onder het bord ◀ ▶ ⏭ Stip Klaar (' + rij.map(x => x.t).join(' | ') + ')', rij.map(x => x.t).join('|') === '◀|▶|⏭ Stip|Klaar');
        for (const x of rij) check(n, m + x.t + ' in beeld, minstens 44 hoog en breed, en de tekst past (' + Math.round(x.w) + 'x' + Math.round(x.h) + ')',
          binnen(x, ${W}, ${H}) && x.h >= 44 && x.w >= 44 && x.past);
        const g = await grafiek();
        check(n, m + 'de grafiek staat in de balk naast de naam van de stap, het puntenverschil niet (' + g.naam + ')', !!g.g && in_(g.g, g.balk) && !g.verschil &&
          g.naam === 'Slaapkop Turbo +9');
        check(n, m + 'elke kolom in de grafiek (' + g.kolommen.length + ')', g.kolommen.length === lengte && !!g.g && g.kolommen.every(k => in_(k, g.g)));
        check(n, m + 'de stippen en de lijn in de balk', g.anders.length === 4 && g.anders.every(k => in_(k, g.balk)));
        check(n, m + 'niets scrolt en de strook past', !(await scrolt()) && await strookPast());
        const fout = [];
        for (let i = 0; i < 19; i++) {
          await tik('◀');
          if (!gelijk(voor, await rect('#board')) || !(await strookPast()) || await scrolt()) fout.push(i);
        }
        await tik('⏭ Stip');
        if (!gelijk(voor, await rect('#board')) || !(await strookPast()) || await scrolt()) fout.push('stip');
        await tik('▶');
        if (!gelijk(voor, await rect('#board')) || !(await strookPast()) || await scrolt()) fout.push('▶');
        await foto('7.14.17-${W}x${H}-' + lengte + '-stap');
        check(n, m + 'bij elke stap blijft het bord staan, past de zin en scrolt niets (' + fout.join(', ') + ')', !fout.length);
        check(n, m + 'na het stappen staan de knoppen nog in beeld', (await knoppen()).every(x => binnen(x, ${W}, ${H}) && x.h >= 44 && x.w >= 44));
        check(n, m + 'de grafiek staat nog in de balk', await grafiek().then(x => !!x.g && in_(x.g, x.balk) && x.anders.every(k => in_(k, x.balk))));
        await tik('Klaar');
        await page.waitForTimeout(300);
        check(n, m + 'Klaar: terug op Ik', await page.evaluate(() => !document.getElementById('view-ik').classList.contains('hidden') &&
          document.getElementById('scr-play').classList.contains('hidden')));
      }` });
}

/* [V10] de pagina die dev.sh serveert krijgt zijn eigen script en zijn lokale server in het beleid, en bereikt die server zonder schending */
GEVALLEN.push({ regels: ['[V10] dev.sh: het beleid van de pagina noemt het eigen script en de lokale server, en de pagina bereikt die server'],
  code: `
    const n = '[V10] dev.sh: het beleid van de pagina noemt het eigen script en de lokale server, en de pagina bereikt die server';
    await vers(390, 844);
    const nu = await page.evaluate(async () => {
      const m = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
      const adres = localStorage.getItem('schaakheld-server');
      let status = 0;
      try { status = (await fetch(adres + '/healthz')).status; } catch (e) {}
      return { beleid: m ? m.content : '', adres, status };
    });
    const lokaal = 'http://127.0.0.1:' + (${POORT} + 1000);
    check(n, 'de pagina wijst naar de lokale server (' + nu.adres + ')', nu.adres === lokaal);
    const dir = {};
    for (const d of nu.beleid.split(';').map(x => x.trim()).filter(Boolean)) { const [k, ...w] = d.split(/\\s+/); dir[k] = new Set(w); }
    const heeft = (k, ...w) => !!dir[k] && w.every(x => dir[k].has(x));
    check(n, 'connect-src noemt de lokale server, ook als websocket, en de gepubliceerde server blijft staan', heeft('connect-src', "'self'", lokaal,
      'ws://127.0.0.1:' + (${POORT} + 1000), 'https://api.schaakdraak.app', 'wss://api.schaakdraak.app') && dir['connect-src'].size === 5);
    check(n, 'script-src heeft twee hashes: het ingespoten script en de app', !!dir['script-src'] && dir['script-src'].size === 2 &&
      [...dir['script-src']].every(x => /^'sha256-[^']+'$/.test(x)));
    check(n, 'de andere elf directieven staan er nog', Object.keys(dir).length === 12);
    check(n, 'de lokale server antwoordt op /healthz (' + nu.status + ')', nu.status === 200);
  ` });

function draai(geval) {
  /* Een schending van het beleid van de pagina (een geweigerd script, stijl of verbinding) laat elke regel van het geval falen. De
     pagina meldt hem zelf als securitypolicyviolation; het record staat in sessionStorage, dus een herlading wist het niet. De
     opslagfuncties zijn bij het begin van het document bewaard, want een geval maakt ze later stil. */
  const code = 'async page => {' + HELPERS + `
const beleidScript = () => { if (window.__beleidWis) return;
  const zet = Storage.prototype.setItem.bind(sessionStorage), haal = Storage.prototype.getItem.bind(sessionStorage);
  window.__beleidWis = Storage.prototype.removeItem.bind(sessionStorage);
  document.addEventListener('securitypolicyviolation', e => { const l = JSON.parse(haal('__beleid') || '[]');
    l.push(e.violatedDirective + ' ' + e.blockedURI); zet('__beleid', JSON.stringify(l)); }, true); };
await page.addInitScript(beleidScript);
await page.evaluate(() => window.__beleidWis && window.__beleidWis('__beleid')).catch(() => {});
try {` + geval.code + '\n} catch (e) { for (const r of ' +
    JSON.stringify(geval.regels) + ') check(r, "uitzondering: " + (e && e.message ? e.message.split("\\n")[0] : e), false); }\n' +
    'let beleid = []; try { beleid = await page.evaluate(() => JSON.parse(sessionStorage.getItem("__beleid") || "[]")); } catch (e) { fouten.__lees = String(e && e.message || e).split("\\n")[0]; }\n' +
    'if (beleid.length) fouten.__beleid = beleid;\nreturn JSON.stringify(fouten); }';
  const r = pw('--raw', 'run-code', code);
  let uit = null;
  try { uit = JSON.parse(JSON.parse(r.stdout.trim())); } catch (e) { uit = null; }
  /* zonder antwoord of zonder een enkele controle is er niets gemeten: dat is
     een fout van de meting, ook voor een regel die nog niet gebouwd is */
  const fouten = {}, kapot = {};
  for (const regel of geval.regels) {
    if (uit && uit.__lees) { kapot[regel] = 'het record van schendingen is niet te lezen: ' + uit.__lees; continue; }
    if (uit && uit.__beleid) { kapot[regel] = 'schending van het Content-Security-Policy: ' + uit.__beleid[0]; continue; }
    if (!uit) { kapot[regel] = 'de browser gaf geen antwoord: ' + (r.stderr || r.stdout || '').trim().split('\n')[0]; continue; }
    if (!uit[regel]) { kapot[regel] = 'geen enkele controle gedaan'; continue; }
    fouten[regel] = uit[regel];
  }
  return { fouten, kapot };
}

function zelftest() {
  const leeg = new Set(), af = new Set(['9.9']);
  return oordeel('[9.9] proef', ['faalt'], leeg) === 'NOG NIET GEBOUWD' &&
    oordeel('[9.9] proef', [], leeg) === 'FAIL' &&
    oordeel('[9.9] proef', ['faalt'], af) === 'FAIL' &&
    oordeel('[9.9] proef', [], af) === 'PASS';
}

/* Elk deel is dit bestand nog een keer, met zijn eigen poort; hun uitvoer komt deel na deel, de telling opgeteld. Een deel
   dat afbreekt of geen telling geeft, laat de suite falen. */
async function verdeeld(aantal) {
  const delen = await Promise.all([...Array(aantal).keys()].map(i => new Promise(klaar => {
    const kind = spawn(process.execPath, [fileURLToPath(import.meta.url)], { cwd: ROOT,
      env: Object.assign({}, process.env, { LAYOUT_DEEL: i + '/' + aantal, LAYOUT_POORT: String(POORT + 100 * i) }) });
    let uit = '';
    kind.stdout.on('data', d => { uit += d; });
    kind.stderr.on('data', d => { uit += d; });
    kind.on('close', code => klaar({ code, uit }));
  })));
  let nogNiet = 0, gebouwd = 0, mis = false;
  for (const d of delen) {
    const telling = /^layout-orakel: (\d+) nog niet gebouwd, (\d+) gebouwd$/m.exec(d.uit);
    console.log(d.uit.split('\n').filter(r => r && !/^layout-orakel: |^ALL LAYOUT CHECKS PASSED$|^\d+ LAYOUT CHECKS FAILED$/.test(r)).join('\n'));
    if (d.code !== 0 || !telling) mis = true;
    if (telling) { nogNiet += Number(telling[1]); gebouwd += Number(telling[2]); }
  }
  console.log('\nlayout-orakel: ' + nogNiet + ' nog niet gebouwd, ' + gebouwd + ' gebouwd');
  console.log(mis ? 'LAYOUT CHECKS FAILED' : 'ALL LAYOUT CHECKS PASSED');
  process.exit(mis ? 1 : 0);
}

async function main() {
  let fails = 0, nogNiet = 0, gebouwd = 0;
  if (!zelftest()) { console.log('FAIL layout: het oordeel over nog niet gebouwde regels klopt niet'); process.exit(1); }
  const kies = GEVALLEN.filter(geval => !ALLEEN || geval.regels.some(r => ALLEEN.test(r)));
  if (!DEEL) console.log('PASS  layout: wat nog niet gebouwd is moet falen, en slaagt het toch, dan faalt de suite');
  if (!DEEL && Math.min(DELEN, kies.length) > 1) return verdeeld(Math.min(DELEN, kies.length));
  const mijn = DEEL ? kies.filter((g, i) => i % Number(DEEL[2]) === Number(DEEL[1])) : kies;
  const start = spawnSync('sh', [DEV, 'start', ROOT, String(POORT)], { encoding: 'utf8' });
  if (start.status !== 0) {
    console.log('FAIL layout: tools/dev.sh start op poort ' + POORT + ' lukte niet\n' + start.stdout + start.stderr);
    process.exit(1);
  }
  /* elke run begint met een lege server: een staat van een eerdere run is ouder dan wat een regel klaarzet, en wint dan */
  const leeg = spawnSync('sh', [DEV, 'reset', String(POORT)], { encoding: 'utf8' });
  if (leeg.status !== 0) {
    console.log('FAIL layout: tools/dev.sh reset op poort ' + POORT + ' lukte niet\n' + leeg.stdout + leeg.stderr);
    process.exit(1);
  }
  try {
    const open = pw('open', URL);
    if (open.status !== 0) throw new Error('playwright-cli open lukte niet: ' + open.stderr);
    for (const geval of mijn) {
      const { fouten, kapot } = draai(geval);
      for (const regel of geval.regels) {
        if (kapot[regel]) { fails++; console.log('FAIL  ' + regel + '  (meting mislukt: ' + kapot[regel] + ')'); continue; }
        const f = fouten[regel], o = oordeel(regel, f, GEBOUWD);
        if (o === 'NOG NIET GEBOUWD') { nogNiet++; console.log('NOG NIET GEBOUWD  ' + regel + '  (' + f[0] + ')'); }
        else if (o === 'PASS') { gebouwd++; console.log('PASS  ' + regel); }
        else { fails++; console.log('FAIL  ' + regel + '  (' + (f.length ? f.join('; ') : 'staat als nog niet gebouwd, maar slaagt al: zet zijn nummer in GEBOUWD') + ')'); }
      }
    }
  } finally {
    pw('close');
    spawnSync('sh', [DEV, 'stop', String(POORT)], { encoding: 'utf8' });
  }
  console.log('\nlayout-orakel: ' + nogNiet + ' nog niet gebouwd, ' + gebouwd + ' gebouwd');
  console.log(fails === 0 ? 'ALL LAYOUT CHECKS PASSED' : fails + ' LAYOUT CHECKS FAILED');
  process.exit(fails === 0 ? 0 : 1);
}

main();
