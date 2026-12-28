#!/bin/sh
# De uitrol: bouwt de server en zet hem met de bestanden van deze map op de
# machine. Draai het na elke wijziging, vanaf de Mac.
#
#   tools/hetzner/uitrol.sh [--vuil] [NAAM...]
#
#   --vuil          ook met niet-gecommitte wijzigingen (de build meldt dat)
#   NAAM...         de namen waarvoor een certificaat komt; ze blijven bewaard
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

if [ $VUIL = 0 ] && [ -n "$(git -C "$ROOT" status --porcelain -- server tools/hetzner)" ]; then
  echo "server/ of tools/hetzner/ heeft niet-gecommitte wijzigingen; commit ze of gebruik --vuil" >&2
  exit 1
fi

(cd "$ROOT/server" && go vet ./... && go test ./...)

TMP=""
opruim_tmp() { [ -z "$TMP" ] || rm -rf "$TMP"; }
OPRUIM_EXTRA=opruim_tmp
# shellcheck source=verbinding.sh
. "$HIER/verbinding.sh"
verbind "uitrol"

# Een status "degraded" van cloud-init zegt ook iets over andere modules, dus
# de uitkomst van de eerste start zelf is het merkbestand dat eerste-start.sh
# als laatste schrijft.
if ssh_ 'command -v cloud-init >/dev/null'; then
  ssh_ 'cloud-init status --wait >/dev/null' || true
  if ! ssh_ "$SUDO test -e /etc/schaakheld/eerste-start-klaar"; then
    ssh_ 'cloud-init status --long' >&2 || true
    echo "de eerste start van de machine is niet gelukt" >&2
    exit 1
  fi
fi

ARCH=$(ssh_ uname -m)
case "$ARCH" in
  x86_64) GOARCH=amd64 ;;
  aarch64) GOARCH=arm64 ;;
  *) echo "onbekende architectuur $ARCH" >&2; exit 1 ;;
esac

TMP=$(mktemp -d)
(cd "$ROOT/server" && CGO_ENABLED=0 GOOS=linux GOARCH=$GOARCH go build -trimpath -o "$TMP/schaakheld-server" .)
cp "$HIER/op-de-machine.sh" "$TMP/"
cp -R "$HIER/bestanden" "$TMP/"

REVISIE=$(git -C "$ROOT" rev-parse HEAD)
MAP=$(ssh_ 'mktemp -d /tmp/schaak-uitrol.XXXXXX')
COPYFILE_DISABLE=1 tar --no-xattrs -C "$TMP" -c . | ssh_ "tar -x -C $MAP"
# $NAMEN is bedoeld als losse woorden.
# shellcheck disable=SC2086
ssh_ "$SUDO sh $MAP/op-de-machine.sh $NAMEN; s=\$?; rm -rf $MAP; exit \$s"

if ! ssh_ "curl -fsS http://127.0.0.1:9484/metrics" | grep '^schaakheld_build_info' | grep -q "revision=\"$REVISIE\""; then
  echo "de metrics melden niet de zojuist gebouwde commit $REVISIE" >&2
  exit 1
fi
echo "de server draait op commit $REVISIE"

for naam in $NAMEN; do
  [ "$(curl -fsS "https://$naam/healthz")" = ok ] || { echo "https://$naam/healthz antwoordt niet ok" >&2; exit 1; }
  echo "https://$naam/healthz: ok"
done
