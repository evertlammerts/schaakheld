#!/bin/sh
# De volgorde van de uitrol, zonder machine. Het eerste deel draait de echte
# laatste stappen van op-de-machine.sh op een tijdelijke map: de pagina komt pas
# op schijf als elke naam een certificaat heeft. Het tweede deel draait uitrol.sh
# helemaal, met nagemaakte ssh, curl, go en git: wat hij per naam controleert en
# wat hij dan zegt.
# $T, $STUK en $CERT staan in de stukken die dit script schrijft, dus letterlijk.
# shellcheck disable=SC2016
set -u
HIER=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HIER/../.." && pwd)
MACHINE="$ROOT/tools/hetzner/op-de-machine.sh"
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
FOUTEN=0
faal() { echo "FAIL uitrol: $1"; FOUTEN=$((FOUTEN + 1)); }
WEB="icon-180.png icon-192.png icon-512.png icon-512-mask.png manifest.webmanifest privacy.html index.html sw.js"

# ---- op-de-machine.sh, vanaf de plek waar hij met FOUTEN stopt
{
  echo 'set -eu'
  echo 'install() {
  map=""
  while [ $# -gt 0 ]; do
    case $1 in -m | -o | -g) shift 2 ;; -d) map=1; shift ;; *) break ;; esac
  done
  if [ -n "$map" ]; then mkdir -p "$@"; return; fi
  [ "$1" != "$STUK" ] || return 1
  cp "$1" "$2"
}
certificaat_voor_namen() { return "$CERT"; }'
  sed -n '/^zet() {/,/^}/p' "$MACHINE"
  sed -n '/^if \[ -n "\$FOUTEN" \]; then/,$p' "$MACHINE" | sed "s@/var/www/schaakheld-app@$T/www@"
} > "$T/slot.sh"
sed '/^if \[ -n "\$FOUTEN" \]; then/,$d' "$MACHINE" > "$T/eerder"
if cmp -s "$T/eerder" "$MACHINE"; then faal "op-de-machine.sh heeft de stap met FOUTEN niet"; fi
if grep -nE 'www/schaakheld-app|/web/' "$T/eerder"; then faal "op-de-machine.sh raakt de pagina voor het certificaat aan"; fi

# slot FOUTEN CERT [STUK]: $T/www heeft de oude pagina; de code staat in $CODE
slot() {
  rm -rf "$T/www" "$T/bron"
  mkdir -p "$T/www" "$T/bron/web"
  for f in $WEB; do echo "oud $f" > "$T/www/$f"; echo "nieuw $f" > "$T/bron/web/$f"; done
  CODE=0
  HIER="$T/bron" FOUTEN="$1" CERT="$2" STUK="${3:-}" sh "$T/slot.sh" > "$T/uit" 2>&1 || CODE=$?
}
pagina() { for f in $WEB; do [ "$(cat "$T/www/$f")" = "$1 $f" ] || return 1; done; }

slot "" 0
{ [ "$CODE" = 0 ] && pagina nieuw; } || faal "alles goed: code $CODE, $(cat "$T/uit")"
[ -z "$(find "$T/www" -name '*.nieuw')" ] || faal "alles goed: er bleef iets naast staan"
slot "" 1
{ [ "$CODE" = 75 ] && pagina oud; } || faal "geen certificaat: code $CODE, of de oude pagina is weg"
grep -q 'behalve de pagina' "$T/uit" || faal "geen certificaat: $(cat "$T/uit")"
slot '\n  iets' 0
{ [ "$CODE" = 1 ] && pagina oud; } || faal "een eerdere fout: code $CODE, of de oude pagina is weg"
grep -q 'niet vervangen' "$T/uit" || faal "een eerdere fout: $(cat "$T/uit")"
slot "" 0 "$T/bron/web/sw.js"
{ [ "$CODE" = 1 ] && pagina oud; } || faal "een bestand dat niet te installeren is: code $CODE, of een deel is vervangen"

# ---- uitrol.sh
mkdir "$T/pad" "$T/live"
cat > "$T/pad/ssh" <<'STUB'
#!/bin/sh
case "$*" in
  *op-de-machine.sh*) exit "$UIT" ;;
  *9484/metrics*) echo 'schaakheld_build_info{revision="proef"} 1' ;;
  *namen-hier*) printf '%s\n' $HIERN ;;
  */etc/schaakheld/namen*) printf '%s\n' $ALLE ;;
  *uname*) echo x86_64 ;;
  *mktemp*) echo /tmp/schaak-uitrol.proef ;;
  *cloud-init*) exit 1 ;;
  *"tar -x"*) cat > /dev/null ;;
esac
STUB
cat > "$T/pad/go" <<'STUB'
#!/bin/sh
while [ $# -gt 0 ]; do [ "$1" != -o ] || echo bin > "$2"; shift; done
STUB
cat > "$T/pad/git" <<'STUB'
#!/bin/sh
echo proef
STUB
# de machine van buiten: een naam van de app geeft wat in $LIVE staat, een naam
# van de server alleen healthz
cat > "$T/pad/curl" <<'STUB'
#!/bin/sh
doel="" vorm="" f=""
while [ $# -gt 1 ]; do
  case $1 in
    -o) doel=$2; shift ;;
    -w) vorm=$2; shift ;;
    --resolve) shift ;;
    -f*) f=1 ;;
  esac
  shift
done
rest=${1#https://}
naam=${rest%%/*}
pad=${rest#*/}
echo "$naam/$pad" >> "$LOG"
case $naam in
  schaakdraak.app | schaakheld.app) ;;
  *) [ "$pad" != healthz ] || echo ok; exit 0 ;;
esac
bestand=$LIVE/${pad:-index.html}
code=404
if [ -f "$bestand" ]; then code=200; cp "$bestand" "$doel"; fi
[ $code = 200 ] || [ -z "$f" ] || exit 22
case $vorm in
  *http_code*) printf '%s' $code ;;
  *) case $bestand in *.html) printf 'text/html; charset=utf-8' ;; *) printf 'application/javascript; charset=utf-8' ;; esac ;;
esac
STUB
chmod +x "$T/pad/"*
export ALLE="schaak.bottledbits.com schaak2.bottledbits.com schaakheld.app schaakdraak.app api.schaakdraak.app"
OUD="schaak.bottledbits.com schaak2.bottledbits.com schaakheld.app"
live() {
  rm -f "$T/live/"*
  [ "$1" = niets ] || cp "$ROOT/index.html" "$ROOT/privacy.html" "$ROOT/sw.js" "$T/live/"
  [ "$1" != oud ] || echo "<!-- oud -->" >> "$T/live/index.html"
}
# rol UIT NAMEN-HIER: de machine geeft deze code en deze namen die werken
rol() {
  : > "$T/gevraagd"
  CODE=0
  # shellcheck disable=SC2086
  UIT="$1" HIERN="$2" LOG="$T/gevraagd" LIVE="$T/live" SCHAAK_DOEL=proef@127.0.0.1:1 PATH="$T/pad:$PATH" \
    sh "$ROOT/tools/hetzner/uitrol.sh" --vuil $ALLE > "$T/uit" 2>&1 || CODE=$?
}
zegt() { grep -qF "$2" "$T/uit" || faal "$1: de uitrol zegt niet '$2': $(cat "$T/uit")"; }
zwijgt() { if grep -qF "$2" "$T/uit"; then faal "$1: de uitrol zegt '$2'"; fi; }

live nieuw
rol 0 "$ALLE"
[ "$CODE" = 0 ] || faal "alles goed: code $CODE: $(cat "$T/uit")"
for n in schaakheld.app schaakdraak.app; do zegt "alles goed" "https://$n/: de app en de privacypagina van deze commit"; done
for n in schaak.bottledbits.com schaak2.bottledbits.com api.schaakdraak.app; do zegt "alles goed" "https://$n/healthz: ok"; done
zwijgt "alles goed" "NIET gecontroleerd"

live oud
rol 0 "$ALLE"
[ "$CODE" = 1 ] || faal "de machine zegt goed, maar de oude pagina is live: code $CODE"

rol 75 "$OUD"
[ "$CODE" = 1 ] || faal "75: code $CODE"
zegt 75 "https://schaakheld.app/: de VORIGE pagina is nog live"
zwijgt 75 "de app en de privacypagina van deze commit"
for n in schaakdraak.app api.schaakdraak.app; do zegt 75 "https://$n/: NIET gecontroleerd"; done
zegt 75 "de nieuwe pagina niet"
if grep -q '^schaakdraak.app' "$T/gevraagd"; then faal "75: een naam zonder certificaat is toch gevraagd"; fi

live nieuw
rol 75 "$OUD"
zegt "75 met dezelfde commit" "https://schaakheld.app/: de pagina is al die van deze commit"

live niets
rol 75 "$OUD"
[ "$CODE" = 1 ] || faal "75 zonder pagina: code $CODE"
zegt "75 zonder pagina" "https://schaakheld.app/: er staat nog GEEN pagina"

rol 75 ""
[ "$CODE" = 1 ] || faal "een verse machine zonder certificaat: code $CODE"
for n in $ALLE; do zegt "een verse machine zonder certificaat" "https://$n/: NIET gecontroleerd"; done
[ ! -s "$T/gevraagd" ] || faal "een verse machine zonder certificaat: er is iets gevraagd"

live nieuw
rol 0 "schaak.bottledbits.com schaakheld.app schaakdraak.app api.schaakdraak.app"
[ "$CODE" = 0 ] || faal "een naam die even elders wijst: code $CODE"
zegt "een naam die even elders wijst" "https://schaak2.bottledbits.com/: NIET gecontroleerd"

rol 1 "$OUD"
{ [ "$CODE" = 1 ] && [ ! -s "$T/gevraagd" ]; } || faal "de machine faalt: code $CODE"
zwijgt "de machine faalt" "https://"

if [ "$FOUTEN" -eq 0 ]; then echo "uitrol-tests ok"; else exit 1; fi
