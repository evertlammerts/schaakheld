#!/bin/sh
# De uitrol: bouwt de server en zet hem met de bestanden van deze map op de
# machine. Draai het na elke wijziging, vanaf de Mac.
#
#   tools/hetzner/uitrol.sh [--vuil] [NAAM...]
#
#   --vuil          bouwt de werkmap met niet-gecommitte wijzigingen; zonder
#                   bouwt het uit een verse kloon van HEAD
#   NAAM...         alle namen waarvoor een certificaat komt; ze blijven
#                   bewaard en vervangen de vorige lijst, dus noem ze allemaal
#   SCHAAK_DOEL, SCHAAK_SSH_OPTIES  zie verbinding.sh
set -eu
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
HIER="$ROOT/tools/hetzner"
VUIL=0
NAMEN=""
for a in "$@"; do
  case "$a" in
    --vuil) VUIL=1 ;;
    -*) echo "onbekende optie $a" >&2; exit 2 ;;
    *)
      case "$a" in
        *[!a-z0-9.-]* | "") echo "ongeldige naam $a" >&2; exit 2 ;;
      esac
      NAMEN="$NAMEN $a" ;;
  esac
done

# de bestanden die schaakdraak.app en schaakheld.app serveren, zoals build.sh ze in de repo zet
WEB="index.html sw.js manifest.webmanifest icon-180.png icon-192.png icon-512.png icon-512-mask.png privacy.html"
# $WEB is bedoeld als losse woorden.
# shellcheck disable=SC2086
if [ $VUIL = 0 ] && [ -n "$(git -C "$ROOT" status --porcelain -- server tools/hetzner $WEB)" ]; then
  echo "server/, tools/hetzner/ of de bestanden van de app hebben niet-gecommitte wijzigingen; commit ze of gebruik --vuil" >&2
  exit 1
fi

TMP=$(mktemp -d)
MAP=""
opruimen_uitrol() {
  # Is op-de-machine.sh gestart, dan ruimt de machine de map zelf op, ook na
  # een afgebroken verbinding; anders doet de Mac het.
  [ -z "$MAP" ] || ssh_ "[ -e $MAP/gestart ] || $SUDO rm -rf $MAP" >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
OPRUIM_EXTRA=opruimen_uitrol
# shellcheck source=verbinding.sh
. "$HIER/verbinding.sh"
trap 'rm -rf "$TMP"' EXIT

REVISIE=$(git -C "$ROOT" rev-parse HEAD)
if [ $VUIL = 1 ]; then
  BRON="$ROOT"
else
  # Alleen wat gecommit is gaat mee, en de build meldt modified="false" ook
  # met losse bestanden in de werkmap.
  git clone -q --no-hardlinks "$ROOT" "$TMP/bron"
  git -C "$TMP/bron" checkout -q "$REVISIE"
  BRON="$TMP/bron"
fi

(cd "$BRON/server" && go vet ./... && go test ./...)

verbind

# Voorkomt dat de uitrol en de eerste start tegelijk met apt bezig zijn.
if ssh_ 'command -v cloud-init >/dev/null'; then
  ssh_ 'cloud-init status --wait >/dev/null' || true
fi

ARCH=$(ssh_ uname -m)
case "$ARCH" in
  x86_64) GOARCH=amd64 ;;
  aarch64) GOARCH=arm64 ;;
  *) echo "onbekende architectuur $ARCH" >&2; exit 1 ;;
esac

mkdir "$TMP/stuur"
(cd "$BRON/server" && CGO_ENABLED=0 GOOS=linux GOARCH=$GOARCH go build -trimpath -o "$TMP/stuur/schaakheld-server" .)
cp "$BRON/tools/hetzner/op-de-machine.sh" "$BRON/tools/hetzner/eerste-start.sh" "$TMP/stuur/"
cp -R "$BRON/tools/hetzner/bestanden" "$TMP/stuur/"
mkdir "$TMP/stuur/web"
for f in $WEB; do cp "$BRON/$f" "$TMP/stuur/web/"; done

MAP=$(ssh_ 'mktemp -d /tmp/schaak-uitrol.XXXXXX')
COPYFILE_DISABLE=1 tar --no-xattrs -C "$TMP/stuur" -c . | ssh_ "tar -x -C $MAP"
UITKOMST=0
# $NAMEN is bedoeld als losse woorden.
# shellcheck disable=SC2086
ssh_ "$SUDO sh $MAP/op-de-machine.sh $NAMEN" || UITKOMST=$?
# 75: alles behalve de pagina staat op de machine, want een naam heeft geen
# certificaat; de namen die wel werken worden nog gecontroleerd, en daarna faalt
# de uitrol.
case $UITKOMST in
  0 | 75) ;;
  *) exit "$UITKOMST" ;;
esac

if ! ssh_ "curl -fsS http://127.0.0.1:9484/metrics" | grep '^schaakheld_build_info' | grep -q "revision=\"$REVISIE\""; then
  echo "de metrics melden niet de zojuist gebouwde commit $REVISIE" >&2
  exit 1
fi
echo "de server draait op commit $REVISIE"

# De machine zegt welke bewaarde namen naar haar wijzen en in het certificaat
# staan; elk daarvan moet met een gecontroleerd certificaat antwoorden,
# vastgepind op haar adres, want een naam die nog elders wijst mag niet slagen.
HIERNAMEN=$(ssh_ "$SUDO cat /etc/schaakheld/namen-hier")
for naam in $HIERNAMEN; do
  case $naam in
    schaakdraak.app | schaakheld.app)
      stand="de app en de privacypagina van deze commit"
      paren="/:index.html /privacy.html:privacy.html /sw.js:sw.js"
      if [ "$UITKOMST" = 75 ]; then
        # de machine raakte de pagina niet aan: kijken welke er dan staat
        paren=""
        code=$(curl -sS --resolve "$naam:443:$HOST" -o "$TMP/pagina" -w '%{http_code}' "https://$naam/") || { echo "https://$naam/ antwoordt niet" >&2; exit 1; }
        case $code in
          200) if cmp -s "$TMP/pagina" "$BRON/index.html"; then stand="de pagina is al die van deze commit"; else stand="de VORIGE pagina is nog live, niet die van deze commit"; fi ;;
          404) stand="er staat nog GEEN pagina" ;;
          *) echo "https://$naam/ geeft $code" >&2; exit 1 ;;
        esac
      fi
      for paar in $paren; do
        pad=${paar%%:*} bestand=${paar#*:}
        soort=$(curl -fsS --resolve "$naam:443:$HOST" -o "$TMP/pagina" -w '%{content_type}' "https://$naam$pad") || { echo "https://$naam$pad antwoordt niet" >&2; exit 1; }
        case $bestand in
          *.html) [ "$soort" = "text/html; charset=utf-8" ] || { echo "https://$naam$pad is $soort, geen html in utf-8" >&2; exit 1; } ;;
          *) [ "$soort" = "application/javascript; charset=utf-8" ] || { echo "https://$naam$pad is $soort, geen JavaScript in utf-8" >&2; exit 1; } ;;
        esac
        cmp -s "$TMP/pagina" "$BRON/$bestand" || { echo "https://$naam$pad is niet de $bestand van $REVISIE" >&2; exit 1; }
      done
      for pad in /healthz /v1/room /metrics; do
        code=$(curl -sS --resolve "$naam:443:$HOST" -o /dev/null -w '%{http_code}' "https://$naam$pad")
        [ "$code" = 404 ] || { echo "https://$naam$pad geeft $code, geen 404" >&2; exit 1; }
      done
      echo "https://$naam/: $stand, en de API is er niet" ;;
    *)
      [ "$(curl -fsS --resolve "$naam:443:$HOST" "https://$naam/healthz")" = ok ] || { echo "https://$naam/healthz antwoordt niet ok" >&2; exit 1; }
      echo "https://$naam/healthz: ok" ;;
  esac
done
for naam in $(ssh_ "$SUDO cat /etc/schaakheld/namen" || true); do
  case " $(printf '%s' "$HIERNAMEN" | tr '\n' ' ') " in
    *" $naam "*) ;;
    *) echo "https://$naam/: NIET gecontroleerd; de machine zegt hierboven waarom" ;;
  esac
done
if [ "$UITKOMST" != 0 ]; then
  echo "de server staat op de machine, de nieuwe pagina niet, want niet elke naam werkt: kijk hierboven welke een adres of een certificaat mist, zet het A-record goed (geen AAAA) en rol opnieuw uit. Push main nog niet." >&2
  exit 1
fi
