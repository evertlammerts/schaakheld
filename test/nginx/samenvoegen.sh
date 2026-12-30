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

# een lege regel en een commentaarregel van het pakket blijven staan
printf '# van het pakket\nmode: nftables\n\napi_key: nep-sleutel-123\n' > "$T/blok"
chmod 0600 "$T/blok"
samenvoegen "$T/kit" "$T/blok" > /dev/null 2>&1 || faal "een bestand met een lege regel en commentaar is afgekeurd"
grep -qx '# van het pakket' "$T/blok" || faal "het commentaar is weg"
[ "$(grep -c '^$' "$T/blok")" = 1 ] || faal "de lege regel is weg"
grep -qx 'api_key: nep-sleutel-123' "$T/blok" || faal "de api_key is weg naast commentaar"
[ -n "$(find "$T/blok" -perm 600)" ] || faal "de modus van een samengevoegd bestand is niet 0600"

# een awk die faalt: niets verandert, het bestand wordt niet getoond, en het mislukt
mkdir "$T/stub"
printf '#!/bin/sh\nexit 1\n' > "$T/stub/awk"
chmod 0755 "$T/stub/awk"
printf 'mode: nftables\napi_key: nep-sleutel-123\n' > "$T/awkfout"
chmod 0600 "$T/awkfout"
voor=$(cksum < "$T/awkfout")
if uit=$(PATH="$T/stub:$PATH" samenvoegen "$T/kit" "$T/awkfout" 2>&1); then faal "een falende awk gaf toch succes"; fi
[ "$(cksum < "$T/awkfout")" = "$voor" ] || faal "een falende awk veranderde het bestand"
case $uit in *nep-sleutel*) faal "de foutmelding bij een falende awk bevat de sleutel" ;; esac
ls "$T"/awkfout.* > /dev/null 2>&1 && faal "een falende awk liet een tijdelijk bestand achter"

# een map waarin het nieuwe bestand niet te schrijven is: het oude blijft
if [ "$(id -u)" != 0 ]; then
  mkdir "$T/dicht"
  printf 'mode: nftables\napi_key: nep-sleutel-123\n' > "$T/dicht/bestand"
  chmod 0600 "$T/dicht/bestand"
  chmod 0500 "$T/dicht"
  voor=$(cksum < "$T/dicht/bestand")
  if uit=$(samenvoegen "$T/kit" "$T/dicht/bestand" 2>&1); then faal "een map zonder schrijfrecht gaf toch succes"; fi
  [ "$(cksum < "$T/dicht/bestand")" = "$voor" ] || faal "een niet te schrijven map veranderde het bestand"
  case $uit in *nep-sleutel*) faal "de foutmelding bij een niet te schrijven map bevat de sleutel" ;; esac
  chmod 0700 "$T/dicht"
fi

# geen bestand: een nieuw, alleen voor de eigenaar
samenvoegen "$T/kit" "$T/nieuw" > /dev/null 2>&1 || faal "samenvoegen faalde zonder bestand"
[ -n "$(find "$T/nieuw" -perm 600)" ] || faal "een nieuw bestand is niet 0600"
cmp -s "$T/kit" "$T/nieuw" || faal "een nieuw bestand is niet gelijk aan dat van de kit"

if [ "$FOUTEN" -eq 0 ]; then echo "samenvoegen-tests ok"; else exit 1; fi
