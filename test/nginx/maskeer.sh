#!/bin/sh
# De functies die oude logs van profielnummers ontdoen, op een map met
# nepbestanden. Draait zonder nginx.
set -u
HIER=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=/dev/null
. "$HIER/../../tools/hetzner/bestanden/maskeer-logs.sh"
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
FOUTEN=0
faal() { echo "FAIL maskeren: $1"; FOUTEN=$((FOUTEN + 1)); }

printf '%s\n' \
  '1.2.3.4 - - [30/Dec/2026:10:00:00 +0100] "GET /v1/profile/abcdef0123456789 HTTP/2.0" 200 5 "-" "ua"' \
  '1.2.3.4 - - [30/Dec/2026:10:00:01 +0100] "POST /v1/profile/abcdef0123456789/toegang?x=1 HTTP/2.0" 204 0 "-" "ua"' \
  '1.2.3.4 - - [30/Dec/2026:10:00:02 +0100] "GET //v1/profile/abcdef0123456789 HTTP/1.1" 200 5 "-" "ua"' \
  '1.2.3.4 - - [30/Dec/2026:10:00:03 +0100] "GET /v1/%70rofile/abcdef0123456789 HTTP/1.1" 200 5 "-" "ua"' \
  '1.2.3.4 - - [30/Dec/2026:10:00:04 +0100] "GET /v1/room HTTP/2.0" 200 5 "-" "ua"' \
  '1.2.3.4 - - [30/Dec/2026:10:00:05 +0100] "GET /v1/profile/- HTTP/2.0" 200 5 "-" "ua"' \
  '1.2.3.4 - - [30/Dec/2026:10:00:06 +0100] "GET /v1/profile/-/toegang HTTP/2.0" 200 5 "-" "ua"' > "$T/access.log.1"
printf '%s\n' \
  '2026/12/30 10:00:00 [error] 1#1: *1 limiting requests, excess: 30.5 by zone "schaak", client: 1.2.3.4, server: _, request: "GET /v1/profile/abcdef0123456789 HTTP/2.0", host: "x"' \
  '2026/12/30 10:00:01 [error] 1#1: *2 limiting requests, excess: 30.5 by zone "schaak", client: 1.2.3.4, server: _, request: "GET /v1/room HTTP/2.0", host: "x"' > "$T/error.log.1"
cp "$T/access.log.1" "$T/access.log.2.gz.bron"
gzip -c "$T/access.log.1" > "$T/access.log.2.gz"
gzip -c "$T/error.log.1" > "$T/error.log.2.gz"
rm -f "$T/access.log.2.gz.bron"
printf 'schoon\n' > "$T/access.log"
chmod 0640 "$T/access.log.1" "$T/access.log.2.gz" "$T/error.log.2.gz"
touch -t 202612010000 "$T/access.log.2.gz"
voor_live=$(cat "$T/access.log")

heeft_profielpad "$T/access.log.1" || faal "een log met profielpaden telt als schoon"
heeft_profielpad "$T/access.log" && faal "een schoon log telt als vuil"

maskeer_logs "$T" || faal "maskeer_logs faalde"

for f in access.log.1 error.log.1 access.log.2.gz error.log.2.gz; do
  case $f in
    *.gz) inhoud=$(gzip -dc "$T/$f") ;;
    *) inhoud=$(cat "$T/$f") ;;
  esac
  case $inhoud in *abcdef*) faal "$f bevat nog het profielnummer" ;; esac
done
[ "$(grep -c . "$T/access.log.1")" = 6 ] || faal "access.log.1: wil 6 regels (alleen de regel met %70 gaat eruit), kreeg $(grep -c . "$T/access.log.1")"
grep -q '"GET /v1/profile/- HTTP/2.0"' "$T/access.log.1" || faal "het pad zonder staart is niet gemaskeerd"
grep -q '"POST /v1/profile/-/toegang HTTP/2.0"' "$T/access.log.1" || faal "het pad met staart en query is niet gemaskeerd zonder query"
grep -q '/v1/room' "$T/access.log.1" || faal "een ander pad is veranderd"
if [ "$(grep -c . "$T/error.log.1")" != 1 ] || ! grep -q '/v1/room' "$T/error.log.1"; then
  faal "error.log.1: alleen de regel van een ander pad hoort te blijven"
fi
[ "$(gzip -dc "$T/error.log.2.gz" | grep -c .)" = 1 ] || faal "error.log.2.gz is niet gefilterd"
[ "$(cat "$T/access.log")" = "$voor_live" ] || faal "het levende log is aangeraakt"
[ -n "$(find "$T/access.log.2.gz" -perm 640)" ] || faal "de modus van het gecomprimeerde log is veranderd"
[ -z "$(find "$T/access.log.2.gz" -newermt '2026-12-01 00:01')" ] || faal "de tijd van het gecomprimeerde log is veranderd"

# een tweede keer verandert niets
sum1=$(cd "$T" && cksum access.log.* error.log.*)
maskeer_logs "$T" || faal "tweede maskeer_logs faalde"
sum2=$(cd "$T" && cksum access.log.* error.log.*)
[ "$sum1" = "$sum2" ] || faal "een tweede keer veranderde de logs"
[ -z "$(find "$T/access.log.2.gz" -newermt '2026-12-01 00:01')" ] || faal "een tweede keer raakte het gecomprimeerde log aan"
heeft_profielpad "$T/access.log.1" && faal "na het maskeren telt het log nog als vuil"

if [ "$FOUTEN" -eq 0 ]; then echo "maskeer-tests ok"; else exit 1; fi
