#!/usr/bin/env node
/* Wat een kind, een ouder of de beoordelaar van Apple leest, zegt Schaakdraak: de gebouwde pagina, het manifest en de
   privacypagina bevatten geen zichtbaar "SchaakHeld". Toegestaan: "SchaakHeld heet nu Schaakdraak" en "oude SchaakHeld",
   voor een kind dat de oude naam nog onder het icoon ziet, het label van de sleutelafleiding van koppelen, en commentaar. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lees = f => fs.readFileSync(path.join(path.resolve(process.argv[2] || ROOT), f), 'utf8');
const fouten = [];

const OVER_DE_NAAM = /SchaakHeld heet nu Schaakdraak|\boude SchaakHeld\b/g;
const SLEUTEL_LABEL = "'CPaceP256_TAI_SchaakHeld'";

function zichtbaar(naam, tekst) {
  const rest = tekst.replace(OVER_DE_NAAM, '').replace(SLEUTEL_LABEL, '').replace(/\/\*[\s\S]*?\*\//g, '');
  rest.split('\n').forEach((regel, i) => {
    if (/Schaak ?held|SCHAAKHELD/i.test(regel.replace(/schaakheld(?!en)/g, ""))) fouten.push(naam + ': "SchaakHeld" zichtbaar: ' + regel.trim().slice(0, 100));
  });
}

const html = lees('index.html');
zichtbaar('index.html', html);
zichtbaar('manifest.webmanifest', lees('manifest.webmanifest'));
zichtbaar('privacy.html', lees('privacy.html'));
if (!/<title>Schaakdraak /.test(html)) fouten.push('index.html: de titel begint niet met Schaakdraak');
if (!/Schaak<em>draak<\/em>/.test(html)) fouten.push('index.html: het logo zegt geen Schaakdraak');
const man = JSON.parse(lees('manifest.webmanifest'));
if (man.name !== 'Schaakdraak' || man.short_name !== 'Schaakdraak') fouten.push('manifest: naam is niet Schaakdraak');
if (!html.includes('name="apple-mobile-web-app-title" content="Schaakdraak"')) fouten.push('index.html: de naam onder het icoon is niet Schaakdraak');

if (fouten.length) { console.error('FAIL naam:\n' + fouten.join('\n')); process.exit(1); }
console.log('naam ok');
