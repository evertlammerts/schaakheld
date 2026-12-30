#!/usr/bin/env node
/* sw.js in een kleine omgeving met een nep-cache, nep-fetch en nep-self: een
   foutantwoord komt bij de pagina maar komt nooit in de cache, een goed
   antwoord wel, en zonder netwerk komt de laatste goede kopie terug. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bron = fs.readFileSync(path.join(path.resolve(process.argv[2] || ROOT), 'sw.js'), 'utf8');
const fouten = [];
const eis = (ok, wat) => { if (!ok) fouten.push(wat); };

const opslag = new Map();
const caches = {
  open: async () => ({
    put: async (req, resp) => { opslag.set(req.url, resp); },
    addAll: async () => {},
  }),
  keys: async () => [],
  match: async req => opslag.get(typeof req === 'string' ? new URL(req, 'https://x.test/').href : req.url),
  delete: async () => true,
};
let net = null;
const luisteraars = {};
const zelf = { addEventListener: (n, f) => { luisteraars[n] = f; }, skipWaiting() {}, clients: { claim() {} },
  location: { origin: 'https://x.test' } };
const antwoord = (status, type = 'basic') => ({ status, type, ok: status >= 200 && status < 300, clone() { return this; } });
vm.runInNewContext(bron, { self: zelf, caches, fetch: req => net(req), URL, Promise });

async function haal(url, mode = 'cors') {
  let uit;
  const req = { url, method: 'GET', mode };
  luisteraars.fetch({ request: req, respondWith: p => { uit = p; } });
  const r = await uit;
  await new Promise(r => setTimeout(r, 5));
  return r;
}

const goed = antwoord(200), kapot404 = antwoord(404), kapot500 = antwoord(500), ondoorzichtig = antwoord(0, 'opaque');
net = async () => goed;
eis(await haal('https://x.test/a') === goed && opslag.get('https://x.test/a') === goed, 'een 200 komt bij de pagina en in de cache');
net = async () => kapot404;
eis(await haal('https://x.test/a') === kapot404, 'een 404 komt bij de pagina');
eis(opslag.get('https://x.test/a') === goed, 'een 404 overschrijft de goede kopie niet');
net = async () => kapot500;
eis(await haal('https://x.test/b') === kapot500 && !opslag.has('https://x.test/b'), 'een 500 komt bij de pagina maar niet in de cache');
net = async () => ondoorzichtig;
await haal('https://x.test/c');
eis(!opslag.has('https://x.test/c'), 'een ondoorzichtig antwoord komt niet in de cache');
net = async () => { throw new Error('offline'); };
eis(await haal('https://x.test/a') === goed, 'zonder netwerk komt de laatste goede kopie terug');

const kapot502 = antwoord(502);
net = async () => goed;
await haal('https://x.test/', 'navigate');
net = async () => kapot502;
eis(await haal('https://x.test/', 'navigate') === goed, 'een navigatie met een 502 en een goede kopie krijgt de kopie');
eis(await haal('https://x.test/nieuw', 'navigate') === goed, 'een navigatie met een 502 zonder eigen kopie krijgt de startpagina');
eis(await haal('https://x.test/a') === kapot502, 'een andere aanvraag met een 502 krijgt het foutantwoord, ook met een kopie');
// Een navigatie volgt een omleiding niet zelf: de browser krijgt een opaqueredirect met status 0 en volgt hem.
const omleiding = antwoord(0, 'opaqueredirect');
net = async () => omleiding;
eis(await haal('https://x.test/', 'navigate') === omleiding, 'een navigatie die wordt omgeleid, krijgt de omleiding, ook met een kopie');
net = async () => kapot502;
opslag.clear();
eis(await haal('https://x.test/', 'navigate') === kapot502, 'een navigatie met een 502 en niets bewaard krijgt de 502');

if (fouten.length) { for (const f of fouten) console.log('FAIL sw: ' + f); process.exit(1); }
console.log('sw ok');
