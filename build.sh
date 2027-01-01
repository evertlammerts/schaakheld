#!/bin/sh
# Bouwt twee bestanden uit src/:
#  - index.html: standalone pagina met doctype, viewport en PWA-tags, voor
#    GitHub Pages. Werkt samen met sw.js en manifest.webmanifest offline.
#  - sw.js: service worker uit src/sw.js, met een hash van index.html als
#    cacheversie. Zo krijgt elke release vanzelf een verse cache.
# src/draak.html is de tekening van Turbo, geschreven door tools/make-icons.py.
# Met een map als argument komen beide daar terecht in plaats van naast dit
# script (de compatibiliteitspoort vergelijkt zo de build met src/).
set -e
OUT=$(cd "${1:-$(dirname "$0")}" && pwd)
cd "$(dirname "$0")"
n=$(grep -n '</style>' src/head.html | head -1 | cut -d: -f1)
# Het script wordt een keer samengesteld: dezelfde bytes gaan door de hash en in de pagina.
[ "$(grep -c '^<script>$' src/head.html)" = 1 ] || { echo "src/head.html moet precies een regel <script> hebben" >&2; exit 1; }
[ "$(tail -n 1 src/tail.html)" = "</script>" ] || { echo "src/tail.html moet eindigen op </script>" >&2; exit 1; }
s=$(grep -n '^<script>$' src/head.html | cut -d: -f1)
SCRIPT=$(mktemp)
trap 'rm -f "$SCRIPT"' EXIT
{ printf '\n'; tail -n +"$((s + 1))" src/head.html; cat src/engine.js src/koning.js src/trucs.js src/words.js src/qr.js src/jsqr.js; sed '$d' src/tail.html; } > "$SCRIPT"
HASHSCRIPT=$(openssl dgst -sha256 -binary < "$SCRIPT" | openssl base64 -A)
# De vorige naam van de server blijft toegestaan voor een apparaat dat hem als schaakheld-server bewaart.
POLICY="default-src 'none'; script-src 'sha256-$HASHSCRIPT'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://api.schaakdraak.app wss://api.schaakdraak.app https://schaak.bottledbits.com wss://schaak.bottledbits.com; manifest-src 'self'; worker-src 'self'; child-src 'self'; media-src 'self' blob: mediastream:; base-uri 'none'; form-action 'none'; object-src 'none'"
{
  printf '<!doctype html>\n<html lang="nl">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'
  printf '<meta http-equiv="Content-Security-Policy" content="%s">\n' "$POLICY"
  printf '<link rel="manifest" href="manifest.webmanifest">\n'
  printf '<meta name="theme-color" content="#BCE4F6">\n'
  printf '<meta name="color-scheme" content="light">\n'
  printf '<link rel="icon" href="icon-192.png">\n'
  printf '<link rel="apple-touch-icon" href="icon-180.png">\n'
  printf '<meta name="apple-mobile-web-app-capable" content="yes">\n'
  printf '<meta name="apple-mobile-web-app-status-bar-style" content="default">\n'
  printf '<meta name="apple-mobile-web-app-title" content="Schaakdraak">\n'
  head -n "$n" src/head.html
  printf '</head>\n<body>\n'
  cat src/draak.html
  sed -n "$((n + 1)),$((s - 1))p" src/head.html
  printf '<script>'
  cat "$SCRIPT"
  printf '</script>\n'
  printf '</body>\n</html>\n'
} > "$OUT/index.html"
HASH=$(shasum "$OUT/index.html" | cut -c1-12)
sed "s/__VERSION__/$HASH/" src/sw.js > "$OUT/sw.js"
echo "gebouwd: index.html ($(wc -c < "$OUT/index.html" | tr -d ' ') bytes) en sw.js (versie $HASH)"
