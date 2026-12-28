#!/usr/bin/env node
// Rooktest tegen een draaiende server: node tools/hetzner/rook.mjs https://NAAM
// [--onveilig] [--met-profiel]. Stopt bij de eerste fout met wat er verwacht
// werd en wat er kwam. Laat niets blijvends achter, behalve met --met-profiel:
// dat zet een profiel onder een nieuw willekeurig id en neemt voorgoed een van
// de 64 plekken.
import { randomBytes } from 'node:crypto';

const args = process.argv.slice(2);
const basis = (args.find((a) => !a.startsWith('--')) || '').replace(/\/$/, '');
if (!basis) {
  console.error('gebruik: node rook.mjs https://NAAM [--onveilig] [--met-profiel]');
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

const gezond = await fetch(basis + '/healthz');
eis('GET /healthz', 'ok', (await gezond.text()).trim());

for (const [origin, verwacht] of [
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

const code = 'rook-' + hex(6);
const payload = 'rook-' + hex(8);
eis('koppelcode registreren', '204', String((await post('/v1/link', { code, payload })).status));
const eerste = await post('/v1/link/redeem', { code });
eis('koppelcode inwisselen', '200', String(eerste.status));
eis('de payload komt terug', payload, (await eerste.json()).payload);
eis('koppelcode een tweede keer', '404', String((await post('/v1/link/redeem', { code })).status));

const kamerAntwoord = await post('/v1/room', {});
eis('kamer maken', '200', String(kamerAntwoord.status));
const kamer = await kamerAntwoord.json();

const wsUrl = basis.replace(/^http/, 'ws') + '/v1/room/ws';
function verbind(stoel) {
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

const gastheer = verbind(kamer.seat);
const gast = verbind(kamer.guest);
await Promise.all([gastheer.klaar, gast.klaar]).catch((e) => faal('websocket verbinden', 'open', e.message));
const welkom = (b) => b.includes('"welkom"');
if (!(await gastheer.wacht(welkom, 5000))) faal('welkom voor de gastheer', 'een welkom', 'niets in 5 s');
if (!(await gast.wacht(welkom, 5000))) faal('welkom voor de gast', 'een welkom', 'niets in 5 s');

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
