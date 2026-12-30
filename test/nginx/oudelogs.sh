#!/bin/sh
# De opruiming van de nginx-logs van voor het masker, op een tijdelijke map.
# Draait zonder nginx.
set -u
HIER=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=/dev/null
. "$HIER/../../tools/hetzner/bestanden/oude-logs.sh"
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
FOUTEN=0
faal() { echo "FAIL oude logs: $1"; FOUTEN=$((FOUTEN + 1)); }

mkdir "$T/log" "$T/staat"
for f in access.log error.log; do
  echo "1.2.3.4 /v1/profile/abcdef0123456789" > "$T/log/$f"
  chmod 0640 "$T/log/$f"
  for n in .1 .2.gz .3.gz -20261201 -20261202.gz; do echo oud > "$T/log/$f$n"; done
done
echo houden > "$T/log/andere.log"
touch -t 202612010000 "$T/log/access.log"

wis_oude_logs "$T/log" "$T/staat" || faal "wis_oude_logs faalde"
for f in access.log error.log; do
  ls "$T/log/$f"?* > /dev/null 2>&1 && faal "geroteerde $f is niet weg"
  [ -f "$T/log/$f" ] || faal "het levende $f is weg"
  [ -s "$T/log/$f" ] && faal "het levende $f is niet leeg"
  [ -n "$(find "$T/log/$f" -perm 640)" ] || faal "de modus van $f is veranderd"
done
[ "$(cat "$T/log/andere.log")" = houden ] || faal "een ander log is aangeraakt"
[ -e "$T/staat/oude-logs-gewist" ] || faal "het merk is niet geschreven"

# met het merk gebeurt niets meer
echo nieuw > "$T/log/access.log"
echo nieuw > "$T/log/access.log.1"
wis_oude_logs "$T/log" "$T/staat" || faal "een tweede keer faalde"
[ "$(cat "$T/log/access.log")" = nieuw ] && [ -f "$T/log/access.log.1" ] || faal "een tweede keer veranderde de logs"

# een map die niet te lezen is: geen merk, en een foutstatus
mkdir "$T/staat2"
if wis_oude_logs "$T/bestaat-niet" "$T/staat2" > /dev/null 2>&1 && [ -e "$T/staat2/oude-logs-gewist" ]; then
  faal "een mislukte opruiming schreef toch het merk"
fi

if [ "$FOUTEN" -eq 0 ]; then echo "oude-logs-tests ok"; else exit 1; fi
