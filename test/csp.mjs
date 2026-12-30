#!/usr/bin/env node
/* De Content-Security-Policy van index.html: de hash van het ene inline
   script klopt, er is geen ander script en geen inline handler, en de lijst
   met directieven is die van het plan. Draait op de gebouwde index.html in de
   repo-root, of in de map die als argument komt. */
import fs from 'node:fs';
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
  is('connect-src', ["'self'", 'https://schaak.bottledbits.com', 'wss://schaak.bottledbits.com']);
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
eis(!/\beval\s*\(|new\s+Function\s*\(/.test(scripts.length ? scripts[0][2].replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '') : ''), 'eval of new Function in het script');

if (fouten.length) { for (const f of fouten) console.log('FAIL csp: ' + f); process.exit(1); }
console.log('csp ok');
