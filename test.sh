#!/bin/sh
# Draait beide testsuites headless:
#  1. engine-tests (perft, mat/pat, SEE, drill-generatoren)
#  2. UI-flowtests (drills, uitleg, partij, blunder-alarm, voorspellen) op een DOM-shim
#  3. tweeapparaten-tests: twee volledige app-instanties (eigen DOM, opslag en
#     globals) op één gedeelde nep-server en relay, voor alles wat pas misgaat
#     als beide kanten echt draaien
# Gebruikt jsc (zit standaard in macOS). Met node werkt de engine-suite ook:
#   node test/test-engine.js
set -e
cd "$(dirname "$0")"
# De regels over dagen rekenen met de tijd van Nederland: in een andere tijdzone valt middernacht anders.
TZ=Europe/Amsterdam
export TZ
# De suites lezen index.html en sw.js: zonder eerst te bouwen testen ze de vorige build, niet de wijziging.
./build.sh
JSC=/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc
if [ ! -x "$JSC" ]; then
  echo "jsc niet gevonden op $JSC" >&2
  echo "alternatief: node test/test-engine.js (alleen de engine-suite)" >&2
  exit 1
fi
"$JSC" test/run-engine.js
sed '$ s@</script>@@' src/tail.html > .tmp-ui.js
"$JSC" test/run-flow.js | tee .tmp-flow.log
# jsc geeft bij een gefaalde of afgebroken flowsuite gewoon 0 terug; de
# uitkomst staat in de laatste regel
grep -q 'ALL FLOW TESTS PASSED' .tmp-flow.log || { echo "FAIL flowtests"; rm -f .tmp-ui.js .tmp-flow.log; exit 1; }
# 3. tweeapparaten-tests: twee echte app-instanties op één nep-server
"$JSC" test/run-twee.js | tee .tmp-twee.log
grep -q 'ALL TWO-DEVICE TESTS PASSED' .tmp-twee.log || { echo "FAIL tweeapparaten-tests"; rm -f .tmp-ui.js .tmp-flow.log .tmp-twee.log; exit 1; }
rm -f .tmp-ui.js .tmp-flow.log .tmp-twee.log

# PWA-bestanden: manifest parseert, sw.js registreert zijn listeners zonder
# fouten (onder een mini-shim), en de iconen zijn echte PNG's.
python3 -c "import json; json.load(open('manifest.webmanifest'))" || { echo "FAIL manifest"; exit 1; }
[ -f sw.js ] || { echo "FAIL sw.js ontbreekt (draai ./build.sh)"; exit 1; }
grep -q '__VERSION__' sw.js && { echo "FAIL sw.js versie niet ingevuld"; exit 1; }
cat > .tmp-sw-shim.js <<'SHIM'
var self = { addEventListener: function () {}, skipWaiting: function () {},
  clients: { claim: function () {} }, location: { origin: '' } };
var caches = { open: function () { return Promise.resolve(); },
  keys: function () { return Promise.resolve([]); },
  match: function () { return Promise.resolve(); }, delete: function () {} };
SHIM
cat .tmp-sw-shim.js sw.js > .tmp-sw.js
"$JSC" .tmp-sw.js || { echo "FAIL sw.js"; exit 1; }
rm -f .tmp-sw-shim.js .tmp-sw.js
for icon in icon-180.png icon-192.png icon-512.png icon-512-mask.png; do
  python3 -c "
import sys, struct, zlib
d = open('$icon', 'rb').read()
assert d[:8] == b'\x89PNG\r\n\x1a\n', 'geen PNG'
w, h = struct.unpack('>II', d[16:24])
assert w == h and w in (180, 192, 512), 'gekke maat: %dx%d' % (w, h)
" || { echo "FAIL $icon"; exit 1; }
done
echo "PWA-checks ok"

# Het beleid in index.html (hash van het ene script, geen handlers) en wat
# sw.js wel en niet bewaart. Zonder node faalt de compatibiliteitspoort
# hieronder ook, dus hier dezelfde eis.
command -v node >/dev/null 2>&1 || { echo "FAIL csp: node ontbreekt"; exit 1; }
node test/csp.mjs || { echo "FAIL csp"; exit 1; }
node test/draak.mjs || { echo "FAIL draak"; exit 1; }
uv run --no-project tools/make-icons.py toets || { echo "FAIL draak: src/draak.html"; exit 1; }
node test/naam.mjs || { echo "FAIL naam"; exit 1; }
node test/sw-test.mjs || { echo "FAIL sw-test"; exit 1; }

# De kleuren van de build: wat op elk bord te zien is, en tekst die te lezen is.
node test/kleuren.mjs || { echo "FAIL kleuren"; exit 1; }

# Woordlijst voor koppel- en speelcodes: precies 1024 unieke, gesorteerde
# woorden van 4-8 kleine letters zonder de telefoonvalkuilen (c, x, y, q,
# ei/ij, au/ou), en zonder twee woorden die hetzelfde klinken (zelfde
# klanksleutel als in tools/make-wordlist.py). Regenereren:
# uv run tools/make-wordlist.py
python3 -c "
import re
words = open('src/words-nl.txt').read().splitlines()
assert len(words) == 1024, 'geen 1024 maar %d woorden' % len(words)
assert len(set(words)) == 1024, 'dubbele woorden'
assert words == sorted(words), 'niet gesorteerd'
def sleutel(w):
    k = w.replace('ch', 'g').replace('v', 'f').replace('w', 'f').replace('z', 's')
    if k.endswith('dt'): k = k[:-2] + 't'
    elif k.endswith('d'): k = k[:-1] + 't'
    elif k.endswith('b'): k = k[:-1] + 'p'
    if k.endswith('e') and len(k) > 4 and k[-2] not in 'aeiou':
        k = k[:-1]
        if len(k) > 1 and k[-1] == k[-2]: k = k[:-1]
    if k.endswith('m'): k = k[:-1] + 'n'
    return k
gezien = {}
for w in words:
    assert re.fullmatch(r'[a-z]{4,8}', w), 'ongeldig woord: %r' % w
    assert not any(v in w for v in ('c', 'x', 'y', 'q', 'ei', 'ij', 'au', 'ou')), 'valkuil in: %r' % w
    k = sleutel(w)
    assert k not in gezien, 'klinkt gelijk: %r en %r' % (gezien[k], w)
    gezien[k] = w
import json
js = open('src/words.js').read()
assert json.loads(js[js.index('['):js.rindex(']')+1]) == words, 'words.js loopt niet gelijk met words-nl.txt'
" || { echo "FAIL words-nl.txt"; exit 1; }
echo "woordlijst ok"

# Compatibiliteitspoort: de gebouwde index.html en sw.js tegen de oudste
# browsers (iOS Safari 15.0 en verder, zie tools/compat/gate.mjs). Nooit
# overslaan: niets anders bewaakt de oude iPhone, dus zonder node faalt dit.
command -v node >/dev/null 2>&1 || { echo "FAIL compat: node ontbreekt, en zonder node draait de compatibiliteitspoort niet"; exit 1; }
if [ ! -f tools/compat/node_modules/.package-lock.json ] || [ tools/compat/package-lock.json -nt tools/compat/node_modules/.package-lock.json ]; then
  (cd tools/compat && npm ci --no-audit --no-fund) || { echo "FAIL compat: npm ci in tools/compat mislukte"; exit 1; }
fi
node tools/compat/gate.mjs || exit 1
node tools/compat/selftest.mjs || { echo "FAIL compat-selftest"; exit 1; }

# De wiskunde van koppelen met vier woorden (CPace op P-256) met de echte Web Crypto van node: de DOM-shim rekent nep.
node test/koppel-cpace.mjs || { echo "FAIL koppel-cpace"; exit 1; }
# De sleutel van een kamer met de echte Web Crypto van node: de functies
# komen uit src/tail.html zelf, niet uit een kopie.
node test/kamersleutel.mjs || { echo "FAIL kamersleutel"; exit 1; }

# Layoutcontroles in een echte browser-engine, voor wat op schermmaten
# hangt. Zonder playwright-cli een waarschuwing, zoals bij go.
if command -v playwright-cli >/dev/null 2>&1; then
  node test/layout/run.mjs || { echo "FAIL layout"; exit 1; }
else
  echo "WAARSCHUWING: playwright-cli ontbreekt, layoutcontroles overgeslagen"
fi

# Go-server-suite: draait alleen met een go-toolchain (op de laptop
# ontbreekt die; de devbox draait hem via nix shell nixpkgs#go).
if command -v go >/dev/null 2>&1; then
  (cd server && go vet ./... && go test ./...) || { echo "FAIL server"; exit 1; }
  echo "server-tests ok"
else
  echo "WAARSCHUWING: go ontbreekt, server-tests overgeslagen (devbox: nix shell nixpkgs#go -c go test ./server/...)"
fi

# De hostsleutelcontrole van de Hetzner-kit.
tools/hetzner/test-hostsleutel.sh || { echo "FAIL hostsleutel"; exit 1; }
# De opruiming van de nginx-logs van voor het masker, op een tijdelijke map;
# zonder nginx.
sh test/nginx/oudelogs.sh || { echo "FAIL oude logs"; exit 1; }

# Het override-bestand van de bouncer: de sleutel van het pakket blijft.
sh test/nginx/samenvoegen.sh || { echo "FAIL samenvoegen"; exit 1; }

# Het certificaat van de uitrol: een naam zonder DNS-record breekt de namen die
# werken niet, en de uitrol noemt hem.
sh test/nginx/certificaat.sh || { echo "FAIL certificaat"; exit 1; }

# De uitrol zelf: de pagina gaat pas live als elke naam een certificaat heeft, en
# uitrol.sh zegt alleen wat hij controleerde.
sh test/nginx/uitrol.sh || { echo "FAIL uitrol"; exit 1; }

# De nginx-config van de kit in een wegwerp-nginx: draait alleen met nginx
# en openssl op het pad (op de laptop ontbreekt nginx).
if command -v nginx >/dev/null 2>&1 && command -v openssl >/dev/null 2>&1; then
  bash test/nginx/run.sh || { echo "FAIL nginx"; exit 1; }
else
  echo "WAARSCHUWING: nginx ontbreekt, nginx-tests overgeslagen (devbox: nix shell nixpkgs#nginx nixpkgs#openssl -c bash test/nginx/run.sh)"
fi

# De iOS-app (ios/): de echte app in een simulator. Alleen zonder Xcode
# overgeslagen; met een Xcode waarvan de simulator niet werkt, faalt dit.
if xcrun -f simctl >/dev/null 2>&1; then
  ios/test.sh || { echo "FAIL ios"; exit 1; }
else
  echo "WAARSCHUWING: Xcode ontbreekt, ios-tests overgeslagen"
fi
