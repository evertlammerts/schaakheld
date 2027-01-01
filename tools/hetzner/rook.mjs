#!/usr/bin/env node
// Rooktest tegen een draaiende server: node tools/hetzner/rook.mjs https://NAAM
// [--onveilig] [--met-profiel]. Stopt bij de eerste fout met wat er verwacht
// werd en wat er kwam. Laat niets blijvends achter, behalve met --met-profiel:
// dat zet een profiel onder een nieuw willekeurig id en neemt voorgoed een van
// de 2048 plekken. De verhuisdoos die hij zet en claimt, telt een dag mee bij
// de tien dozen per dag van het adres waarvandaan hij draait.
//
// Met --herstart [SECONDEN] (standaard 60) controleert het alleen een herstart:
// een kamer met beide stoeltjes verbonden, en gezondheidsverzoeken tot elk
// stoeltje met 1012 dichtging en weer in de kamer zit, met vanaf de eerste
// 1012 een snelle reeks. De herstart zelf doe je terwijl het loopt.
import http from 'node:http';
import https from 'node:https';
import { lookup } from 'node:dns/promises';
import { randomBytes } from 'node:crypto';

const args = process.argv.slice(2);
const herstartPlek = args.indexOf('--herstart');
const herstart = herstartPlek >= 0;
let seconden = 60;
if (herstart && /^\d+$/.test(args[herstartPlek + 1] || '')) seconden = Number(args.splice(herstartPlek + 1, 1)[0]);
const basis = (args.find((a) => !a.startsWith('--')) || '').replace(/\/$/, '');
if (!basis || seconden < 1) {
  console.error('gebruik: node rook.mjs https://NAAM [--onveilig] [--met-profiel | --herstart [SECONDEN]]');
  process.exit(2);
}
if (args.includes('--onveilig')) process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
const metProfiel = args.includes('--met-profiel');

function faal(wat, verwacht, kreeg) {
  console.error(`MISLUKT: ${wat}\n  verwacht: ${verwacht}\n  kreeg:    ${kreeg}`);
  process.exit(1);
}
function eis(wat, verwacht, kreeg) {
  if (verwacht !== kreeg) faal(wat, verwacht, kreeg);
  console.log(`ok: ${wat}`);
}
const hex = (n) => randomBytes(n).toString('hex');
const post = (pad, body) =>
  fetch(basis + pad, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

// het eigen adres van de app en het adres van daarvoor, met de privacypagina; nginx serveert ze op dezelfde machine
const APPS = ['https://schaakdraak.app', 'https://schaakheld.app'];

// Een verzoek aan een adres van de app op de machine die NAAM is, zoals
// uitrol.sh met curl --resolve: waar de naam in de DNS naar wijst, doet er niet
// toe.
async function opMachine(app, pad) {
  const naam = new URL(app).hostname;
  const host = new URL(basis).hostname.replace(/^\[|\]$/g, '');
  const machine = await lookup(host).catch((e) => faal(`het adres van ${host}`, 'een adres', e.code || e.message));
  return new Promise((klaar) => {
    const verzoek = https.get(
      { host: machine.address, port: 443, path: pad, servername: naam, agent: false, headers: { Host: naam, 'User-Agent': 'schaakheld-rook' } },
      (r) => {
        const delen = [];
        r.on('data', (d) => delen.push(d));
        r.on('end', () => klaar({ status: r.statusCode, kop: (n) => r.headers[n] ?? null, tekst: Buffer.concat(delen).toString('utf8') }));
        r.on('error', (e) => faal(`GET ${app}${pad} op ${machine.address}`, 'een antwoord', e.code || e.message));
      },
    );
    verzoek.on('error', (e) => faal(`GET ${app}${pad} op ${machine.address}`, 'een antwoord', e.code || e.message));
    verzoek.setTimeout(30000, () => verzoek.destroy(new Error('geen antwoord in 30 s')));
  });
}
const welkom = (b) => b.includes('"welkom"');
const wsUrl = basis.replace(/^http/, 'ws') + '/v1/room/ws';
function verbind(kamer, stoel) {
  const ws = new WebSocket(wsUrl);
  const berichten = [];
  const wachters = [];
  ws.onmessage = (e) => {
    berichten.push(String(e.data));
    wachters.splice(0).forEach((w) => w());
  };
  const klaar = new Promise((ok, nee) => {
    ws.onopen = () => {
      ws.send(JSON.stringify({ room: kamer.room, seat: stoel }));
      ok();
    };
    ws.onerror = () => nee(new Error('websocket: verbinden mislukt'));
  });
  async function wacht(test, ms) {
    const tot = Date.now() + ms;
    while (!berichten.some(test)) {
      const rest = tot - Date.now();
      if (rest <= 0) return null;
      await new Promise((ok) => {
        wachters.push(ok);
        setTimeout(ok, rest);
      });
    }
    return berichten.find(test);
  }
  return { ws, klaar, wacht };
}

async function maakKamer() {
  const antwoord = await post('/v1/room', {});
  eis('kamer maken', '200', String(antwoord.status));
  return antwoord.json();
}

async function verbindBeide(kamer) {
  const gastheer = verbind(kamer, kamer.seat);
  const gast = verbind(kamer, kamer.guest);
  await Promise.all([gastheer.klaar, gast.klaar]).catch((e) => faal('websocket verbinden', 'open', e.message));
  if (!(await gastheer.wacht(welkom, 5000))) faal('welkom voor de gastheer', 'een welkom', 'niets in 5 s');
  if (!(await gast.wacht(welkom, 5000))) faal('welkom voor de gast', 'een welkom', 'niets in 5 s');
  return [gastheer, gast];
}

// Elk verzoek een eigen verbinding, zoals nginx naar de server: zonder nginx
// ertussen telt anders een keep-alive verbinding die de stoppende server
// dichtdoet als fout.
function gezondVerzoek() {
  const begin = Date.now();
  return new Promise((klaar) => {
    let wekker;
    const uit = (wat) => {
      clearTimeout(wekker);
      klaar({ wat, ms: Date.now() - begin });
    };
    const verzoek = (basis.startsWith('https:') ? https : http).get(basis + '/healthz', { agent: false, headers: { 'User-Agent': 'schaakheld-rook' } }, (r) => {
      r.resume();
      r.on('end', () => uit(String(r.statusCode)));
      r.on('error', (e) => uit(e.code || e.message));
    });
    verzoek.on('error', (e) => uit(e.code || e.message));
    wekker = setTimeout(() => verzoek.destroy(new Error('geen antwoord in 30 s')), 30000);
  });
}

// Zoals de app: na elke sluiting behalve 1008 opnieuw, eerst na 1 s en dan
// steeds langer.
function houVast(kamer, naam, token, lijn, meld, bijHerstart) {
  const s = { naam, lijn, codes: [], herstart: false, terug: false, weg: '', klaar: false };
  let wacht = 1000;
  const volg = (l) => {
    s.lijn = l;
    l.klaar.catch(() => {});
    l.ws.addEventListener('message', (e) => {
      if (!s.herstart || s.terug || !welkom(String(e.data))) return;
      s.terug = true;
      wacht = 1000;
      meld(`${naam}: weer in de kamer, met een welkom`);
    });
    l.ws.addEventListener('close', (e) => {
      if (s.klaar) return;
      s.terug = false;
      s.codes.push(e.code);
      if (e.code === 1012) {
        s.herstart = true;
        bijHerstart();
      }
      meld(`${naam}: dicht met ${e.code}${e.reason ? ` (${e.reason})` : ''}`);
      if (e.code === 1008) {
        s.weg = e.reason || 'zonder reden';
        return;
      }
      setTimeout(() => {
        if (!s.klaar) volg(verbind(kamer, token));
      }, wacht);
      wacht = Math.min(wacht * 2, 10000);
    });
  };
  volg(lijn);
  return s;
}

const keer = (lijst) => {
  const n = new Map();
  for (const x of lijst) n.set(x, (n.get(x) || 0) + 1);
  return [...n].map(([x, k]) => `${x} ${k}x`).join(', ');
};

async function herstartControle() {
  const kamer = await maakKamer();
  const [gastheerLijn, gastLijn] = await verbindBeide(kamer);
  const begin = Date.now();
  const meld = (tekst) => console.log(`  ${((Date.now() - begin) / 1000).toFixed(1).replace('.', ',')} s: ${tekst}`);
  // Bij de eerste 1012 luistert de oude server al niet meer, maar of een
  // verzoek nog voor de nieuwe aankomt, hangt af van de reistijd: is de
  // herstart korter, dan valt er geen in. Hoogstens 20, want nginx laat per
  // adres maar 30 boven de 10 per seconde door, en een 429 telt als fout.
  const inHerstart = [];
  let snel = null;
  const bijHerstart = () => {
    if (snel) return;
    inHerstart.push(gezondVerzoek());
    snel = setInterval(() => {
      if (inHerstart.length >= 20 || stoelen.every((s) => s.terug)) clearInterval(snel);
      else inHerstart.push(gezondVerzoek());
    }, 20);
  };
  const stoelen = [
    houVast(kamer, 'gastheer', kamer.seat, gastheerLijn, meld, bijHerstart),
    houVast(kamer, 'gast', kamer.guest, gastLijn, meld, bijHerstart),
  ];
  console.log(`de kamer is open met beide stoeltjes; herstart nu de server (ik wacht hoogstens ${seconden} s)`);
  const verzoeken = [];
  const tik = setInterval(() => verzoeken.push(gezondVerzoek()), 200);
  const tot = begin + seconden * 1000;
  while (Date.now() < tot && !stoelen.every((s) => s.terug || s.weg)) await new Promise((ok) => setTimeout(ok, 100));
  clearInterval(tik);
  clearInterval(snel);

  let relay = 'niet geprobeerd: niet beide stoeltjes zitten weer in de kamer';
  let aangekomen = false;
  if (stoelen.every((s) => s.terug)) {
    const bericht = 'rook-herstart-' + hex(4);
    stoelen[0].lijn.ws.send(bericht);
    aangekomen = (await stoelen[1].lijn.wacht((b) => b === bericht, 5000)) === bericht;
    relay = aangekomen ? 'aangekomen' : 'niet aangekomen in 5 s';
  }
  for (const s of stoelen) {
    s.klaar = true;
    s.lijn.ws.close();
  }

  const uitkomsten = await Promise.all(verzoeken);
  const mis = uitkomsten.filter((u) => u.wat !== '200');
  console.log(`gezondheidsverzoeken: ${uitkomsten.length}`);
  console.log(`zonder 200: ${mis.length}${mis.length ? ` (${keer(mis.map((u) => u.wat))})` : ''}`);
  console.log(`het langste duurde: ${Math.max(0, ...uitkomsten.map((u) => u.ms))} ms`);
  const herstartUit = await Promise.all(inHerstart);
  const herstartMis = herstartUit.filter((u) => u.wat !== '200');
  console.log(`verzoeken vanaf de eerste 1012: ${herstartUit.length}`);
  console.log(`daarvan zonder 200: ${herstartMis.length}${herstartMis.length ? ` (${keer(herstartMis.map((u) => u.wat))})` : ''}`);
  console.log(`het langste daarvan duurde: ${Math.max(0, ...herstartUit.map((u) => u.ms))} ms`);
  for (const s of stoelen) {
    const anders = s.codes.filter((c) => c !== 1012 && !(s.weg && c === 1008));
    const rest = anders.length ? `; verder dicht met ${keer(anders)}` : '';
    if (!s.herstart) console.log(`${s.naam}: geen 1012 gekregen${rest}`);
    else if (s.terug) console.log(`${s.naam}: 1012 gekregen en weer in de kamer met een welkom${rest}`);
    else if (s.weg) console.log(`${s.naam}: 1012 gekregen, maar de kamer is weg (1008 ${s.weg})${rest}`);
    else console.log(`${s.naam}: 1012 gekregen, maar niet weer in de kamer binnen ${seconden} s${rest}`);
  }
  console.log(`relaybericht na de herstart: ${relay}`);
  const fouten = [];
  if (mis.length) fouten.push(`${mis.length} gezondheidsverzoeken zonder 200`);
  if (!herstartUit.length) fouten.push('geen verzoek na de eerste 1012');
  else if (herstartMis.length) fouten.push(`${herstartMis.length} verzoeken na de eerste 1012 zonder 200`);
  if (!stoelen.every((s) => s.terug)) fouten.push('niet beide stoeltjes weer in de kamer');
  else if (!aangekomen) fouten.push('het relaybericht kwam niet aan');
  if (fouten.length === 0) {
    console.log('alles ok');
    process.exit(0);
  }
  console.error(`MISLUKT: ${fouten.join('; ')}`);
  process.exit(1);
}

if (herstart) await herstartControle();

const gezond = await fetch(basis + '/healthz');
eis('GET /healthz', 'ok', (await gezond.text()).trim());

for (const [origin, verwacht] of [
  ...APPS.map((app) => [app, app]),
  ['https://evert.lammerts.online', 'https://evert.lammerts.online'],
  ['schaakheld://app', 'schaakheld://app'],
  ['https://example.org', null],
]) {
  const r = await fetch(basis + '/v1/link', {
    method: 'OPTIONS',
    headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' },
  });
  eis(`preflight voor ${origin}`, String(verwacht), String(r.headers.get('access-control-allow-origin')));
}

for (const app of APPS) {
  for (const [pad, soort, merk, bewaar] of [
    ['/', 'text/html; charset=utf-8', '<link rel="manifest" href="manifest.webmanifest">', 'no-cache'],
    ['/sw.js', 'application/javascript; charset=utf-8', "const ASSETS = ['./', './index.html'", 'no-cache'],
    ['/privacy.html', 'text/html; charset=utf-8', ': privacy en hulp</title>', null],
  ]) {
    const r = await opMachine(app, pad);
    eis(`GET ${app}${pad}`, `200 ${soort}`, `${r.status} ${r.kop('content-type')}`);
    eis(`${app}${pad} is wat het moet zijn`, true, r.tekst.includes(merk));
    eis(`Cache-Control van ${app}${pad}`, String(bewaar), String(r.kop('cache-control')));
  }
}

// Een doos boven de 128k die nginx elders toelaat, zodat ook de grens van de route op de machine meetelt.
const doos = `${basis}/v1/verhuis/${randomBytes(16).toString('base64url')}`;
const doosKop = { Authorization: `Bearer ${randomBytes(32).toString('base64url')}` };
const inhoud = randomBytes(1536 * 1024);
eis('een verhuisdoos van 1,5 MiB zetten', '204', String((await fetch(doos, { method: 'PUT', headers: doosKop, body: inhoud })).status));
const doosTerug = await fetch(doos, { headers: doosKop });
eis('de doos teruglezen', '200', String(doosTerug.status));
eis('de doos heeft dezelfde inhoud', true, Buffer.from(await doosTerug.arrayBuffer()).equals(inhoud));
const claims = await Promise.all([1, 2].map(() => fetch(doos, { method: 'DELETE', headers: doosKop }).then((r) => r.status)));
eis('van twee claims tegelijk wint er een', '200,404', claims.sort().join(','));
eis('na de claim is de doos weg', '404', String((await fetch(doos, { headers: doosKop })).status));

const code = 'rook-' + hex(6);
const payload = 'rook-' + hex(8);
eis('koppelcode registreren', '204', String((await post('/v1/link', { code, payload })).status));
const eerste = await post('/v1/link/redeem', { code });
eis('koppelcode inwisselen', '200', String(eerste.status));
eis('de payload komt terug', payload, (await eerste.json()).payload);
eis('koppelcode een tweede keer', '404', String((await post('/v1/link/redeem', { code })).status));

const [gastheer, gast] = await verbindBeide(await maakKamer());

const groet = 'rook-groet-' + hex(4);
gastheer.ws.send(groet);
eis('de gast hoort de gastheer', groet, (await gast.wacht((b) => b === groet, 5000)) || 'niets in 5 s');

// Langer dan de 60 seconden van een tussenstation dat stille verbindingen sluit.
console.log('70 seconden stil...');
await new Promise((ok) => setTimeout(ok, 70000));
const laat = 'rook-laat-' + hex(4);
gastheer.ws.send(laat);
eis('na 70 seconden stilte', laat, (await gast.wacht((b) => b === laat, 5000)) || 'niets in 5 s');
gastheer.ws.close();
gast.ws.close();

const metrics = await fetch(basis + '/metrics');
eis('GET /metrics zonder token', '404', String(metrics.status));

if (metProfiel) {
  const id = 'rook_' + hex(8);
  const geheim = hex(24);
  const kop = { Authorization: `Bearer ${geheim}` };
  const blob = 'rook-blob-' + hex(8);
  const put = await fetch(`${basis}/v1/profile/${id}`, { method: 'PUT', headers: kop, body: blob });
  if (put.status >= 300) faal('profiel zetten', '2xx', String(put.status));
  console.log('ok: profiel zetten');
  const terug = await fetch(`${basis}/v1/profile/${id}`, { headers: kop });
  eis('profiel teruglezen', '200', String(terug.status));
  eis('profiel heeft dezelfde inhoud', blob, await terug.text());
}
console.log('alles ok');
process.exit(0);
