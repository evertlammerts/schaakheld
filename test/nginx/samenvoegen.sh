#!/bin/sh
# Het samenvoegen van het override-bestand van de bouncer: de sleutel die het
# pakket erin schreef moet blijven, ook als de kit zijn eigen regels zet.
# Draait zonder nginx.
set -u
HIER=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=/dev/null
. "$HIER/../../tools/hetzner/bestanden/samenvoegen.sh"
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
FOUTEN=0
faal() { echo "FAIL samenvoegen: $1"; FOUTEN=$((FOUTEN + 1)); }
aantal() { grep -c "^$1\$" "$2"; }

printf 'mode: nftables\nlog_mode: stdout\n' > "$T/kit"

# het bestand van het pakket
printf 'mode: nftables\napi_key: nep-sleutel-123\n' > "$T/doel"
chmod 0600 "$T/doel"
touch -t 202612010000 "$T/doel"
uit=$(samenvoegen "$T/kit" "$T/doel" 2>&1) || faal "samenvoegen faalde op een plat bestand"
grep -qx 'api_key: nep-sleutel-123' "$T/doel" || faal "de api_key is weg"
[ "$(aantal 'log_mode: stdout' "$T/doel")" = 1 ] || faal "log_mode: stdout staat niet precies eenmaal"
[ "$(aantal 'mode: nftables' "$T/doel")" = 1 ] || faal "mode: nftables staat niet precies eenmaal"
[ -n "$(find "$T/doel" -perm 600)" ] || faal "de modus is niet 0600 gebleven"
case $uit in *nep-sleutel*) faal "de uitvoer bevat de sleutel" ;; esac

# een tweede keer verandert niets
touch -t 202612010000 "$T/doel"
voor=$(cksum < "$T/doel")
uit=$(samenvoegen "$T/kit" "$T/doel" 2>&1) || faal "tweede samenvoegen faalde"
[ "$(cksum < "$T/doel")" = "$voor" ] || faal "een tweede keer veranderde de inhoud"
[ -z "$(find "$T/doel" -newermt '2026-12-01 00:01')" ] || faal "een tweede keer raakte het bestand aan"
case $uit in *nep-sleutel*) faal "de uitvoer bevat de sleutel" ;; esac

# een andere waarde voor een sleutel van de kit wordt die van de kit, eenmaal
printf 'mode: iptables\napi_key: nep-sleutel-123\nlog_mode: file\n' > "$T/doel2"
chmod 0600 "$T/doel2"
samenvoegen "$T/kit" "$T/doel2" > /dev/null 2>&1 || faal "samenvoegen faalde op een bestand met oude waarden"
[ "$(aantal 'mode: nftables' "$T/doel2")" = 1 ] && [ "$(aantal 'log_mode: stdout' "$T/doel2")" = 1 ] || faal "de sleutels van de kit staan niet eenmaal met hun waarde"
grep -q 'iptables\|log_mode: file' "$T/doel2" && faal "een oude waarde van een sleutel van de kit bleef"
grep -qx 'api_key: nep-sleutel-123' "$T/doel2" || faal "de api_key is weg na het vervangen van oude waarden"

# een regel die niet plat is: niets verandert, en de regel wordt niet getoond
printf 'mode: nftables\n  api_key: nep-sleutel-123\n' > "$T/scheef"
chmod 0600 "$T/scheef"
voor=$(cksum < "$T/scheef")
if uit=$(samenvoegen "$T/kit" "$T/scheef" 2>&1); then faal "een bestand met een ingesprongen regel is niet afgekeurd"; fi
[ "$(cksum < "$T/scheef")" = "$voor" ] || faal "een afgekeurd bestand is veranderd"
case $uit in *nep-sleutel*) faal "de foutmelding bevat de sleutel" ;; esac

# geen bestand: een nieuw, alleen voor de eigenaar
samenvoegen "$T/kit" "$T/nieuw" > /dev/null 2>&1 || faal "samenvoegen faalde zonder bestand"
[ -n "$(find "$T/nieuw" -perm 600)" ] || faal "een nieuw bestand is niet 0600"
cmp -s "$T/kit" "$T/nieuw" || faal "een nieuw bestand is niet gelijk aan dat van de kit"

if [ "$FOUTEN" -eq 0 ]; then echo "samenvoegen-tests ok"; else exit 1; fi
