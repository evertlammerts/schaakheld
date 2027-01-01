#!/usr/bin/env node
/* De Content-Security-Policy van index.html: de hash van het ene inline
   script klopt, er is geen ander script en geen inline handler, en de lijst
   met directieven is die van het plan. Draait op de gebouwde index.html in de
   repo-root, of in de map die als argument komt. */
import fs from 'node:fs';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(path.resolve(process.argv[2] || ROOT), 'index.html'), 'utf8');
const fouten = [];
const eis = (ok, wat) => { if (!ok) fouten.push(wat); };

const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
eis(scripts.length === 1, 'precies een script in index.html, nu ' + scripts.length);
eis(scripts.every(s => !/\bsrc\s*=/i.test(s[1])), 'een extern script');

const metas = [...html.matchAll(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"\s*>/gi)];
eis(metas.length === 1, 'precies een CSP-meta, nu ' + metas.length);
if (metas.length === 1 && scripts.length === 1) {
  const beleid = metas[0][1];
  eis(metas[0].index < scripts[0].index, 'de CSP-meta staat voor het script');
  const hash = 'sha256-' + crypto.createHash('sha256').update(scripts[0][2]).digest('base64');
  const dir = {};
  for (const d of beleid.split(';').map(x => x.trim()).filter(Boolean)) {
    const [naam, ...waarden] = d.split(/\s+/);
    eis(!(naam in dir), 'directief twee keer: ' + naam);
    dir[naam] = waarden;
  }
  const is = (naam, waarden) => eis(JSON.stringify(dir[naam]) === JSON.stringify(waarden),
    naam + ' is ' + JSON.stringify(dir[naam]) + ', moet ' + JSON.stringify(waarden) + ' zijn');
  is('default-src', ["'none'"]);
  is('script-src', ["'" + hash + "'"]);
  is('style-src', ["'self'", "'unsafe-inline'"]);
  is('img-src', ["'self'", 'data:', 'blob:']);
  is('connect-src', ["'self'", 'https://api.schaakdraak.app', 'wss://api.schaakdraak.app',
    'https://schaak.bottledbits.com', 'wss://schaak.bottledbits.com']);
  const server = /^let SYNC_URL = '(https:\/\/[a-z0-9.-]+)';$/m.exec(scripts[0][2]);
  eis(!!server && (dir['connect-src'] || []).includes(server[1]) && dir['connect-src'].includes(server[1].replace(/^https/, 'wss')),
    'connect-src noemt de server van de app niet: ' + (server && server[1]));
  is('manifest-src', ["'self'"]);
  is('worker-src', ["'self'"]);
  is('child-src', ["'self'"]);
  is('media-src', ["'self'", 'blob:', 'mediastream:']);
  is('base-uri', ["'none'"]);
  is('form-action', ["'none'"]);
  is('object-src', ["'none'"]);
  eis(Object.keys(dir).length === 12, 'het beleid heeft ' + Object.keys(dir).length + ' directieven, geen 12');
  eis(!/unsafe-eval|frame-ancestors|report-uri|sandbox/.test(beleid), 'een directief dat een meta-beleid niet kan of mag hebben');
}

/* een handler in de markup of in een HTML-tekst in het script */
const handler = html.match(/<[a-z][^<>]*\son[a-z]+\s*=/i);
eis(!handler, 'een inline handler: ' + (handler && handler[0].slice(0, 60)));
eis(!/(?:href|src|action)\s*=\s*["']javascript:/i.test(html), 'een javascript:-link');
eis(!/\beval\s*\(|\bnew\s+Function\s*\(/.test(scripts.length ? scripts[0][2] : ''), 'eval( of new Function( in het script');

/* build.sh stelt het script een keer samen en weigert een src/ waarvan de grenzen niet kloppen */
if (!process.argv[2]) {
  const bouw = (wijzig) => {
    const map = fs.mkdtempSync(path.join(os.tmpdir(), 'csp-bouw-'));
    fs.copyFileSync(path.join(ROOT, 'build.sh'), path.join(map, 'build.sh'));
    fs.cpSync(path.join(ROOT, 'src'), path.join(map, 'src'), { recursive: true });
    wijzig(map);
    const uit = path.join(map, 'uit');
    fs.mkdirSync(uit);
    const r = spawnSync('sh', [path.join(map, 'build.sh'), uit], { encoding: 'utf8' });
    const index = fs.existsSync(path.join(uit, 'index.html')) ? fs.readFileSync(path.join(uit, 'index.html'), 'utf8') : null;
    fs.rmSync(map, { recursive: true });
    return { status: r.status, index };
  };
  const schoon = bouw(() => {});
  eis(schoon.status === 0 && schoon.index === html, 'een build op een kopie van src/ geeft dezelfde index.html (status ' + schoon.status + ')');
  const tweede = bouw(m => fs.appendFileSync(path.join(m, 'src', 'head.html'), '<script>\n'));
  eis(tweede.status !== 0, 'de build faalt met een tweede regel <script> in head.html');
  const erna = bouw(m => fs.appendFileSync(path.join(m, 'src', 'tail.html'), 'tekst na het script\n'));
  eis(erna.status !== 0, 'de build faalt met tekst na </script> in tail.html');
}

if (fouten.length) { for (const f of fouten) console.log('FAIL csp: ' + f); process.exit(1); }
console.log('csp ok');
