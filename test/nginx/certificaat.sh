#!/bin/sh
# Het certificaat van de uitrol (certificaat_voor_namen) met nagemaakte DNS,
# certbot en nginx op een tijdelijke map: een nieuwe naam die nog nergens of
# elders heen wijst, laat het certificaat van de namen die werken met rust, en
# de uitrol faalt en noemt hem. Draait zonder nginx, met openssl.
set -u
HIER=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=/dev/null
. "$HIER/../../tools/hetzner/bestanden/certificaat.sh"
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
FOUTEN=0
faal() { echo "FAIL certificaat: $1"; FOUTEN=$((FOUTEN + 1)); }

# een zelfondertekend certificaat voor deze namen, zoals certbot er een zet
maak_cert() {
  mc_san=""
  for mc_n in "$@"; do mc_san="$mc_san${mc_san:+,}DNS:$mc_n"; done
  openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=schaak -addext "subjectAltName=$mc_san" \
    -keyout "$T/sleutel.pem" -out "$T/cert.pem" 2>/dev/null
}
# de opdrachten van de machine; $T/dns heeft per regel een naam en een adres
ip() { echo '2: eth0    inet 192.0.2.7/32 scope global eth0'; }
getent() { awk -v n="$2" '$1 == n { print $2 " STREAM " n }' "$T/dns"; }
nginx() { echo "nginx $*" >> "$T/gedaan"; }
systemctl() { echo "systemctl $*" >> "$T/gedaan"; }
schrijf_cert() { echo schrijf_cert >> "$T/gedaan"; }
certbot() {
  echo certbot >> "$T/gedaan"
  [ ! -e "$T/certbot-stuk" ] || return 1
  cb_namen=""
  while [ $# -gt 0 ]; do
    [ "$1" != -d ] || cb_namen="$cb_namen $2"
    shift
  done
  # shellcheck disable=SC2086
  maak_cert $cb_namen
}

OUD='schaak.test schaak2.test schaakheld.test'
NIEUW=schaakdraak.test
# begin NAAM...: een machine waarvan het certificaat de oude namen heeft, en
# deze namen als de lijst van de uitrol
begin() {
  rm -f "$T/certbot-stuk"
  : > "$T/gedaan"
  : > "$T/dns"
  # shellcheck disable=SC2086
  maak_cert $OUD || { echo "FAIL certificaat: openssl"; exit 1; }
  # shellcheck disable=SC2086
  printf '%s\n' $OUD | sort | tr '\n' ' ' > "$T/cert-namen"
  for n in $OUD; do echo "$n 192.0.2.7" >> "$T/dns"; done
  printf '%s\n' "$@" > "$T/namen"
  VOOR=$(cksum < "$T/cert.pem")
}
draai() {
  certificaat_voor_namen "$T" "$T/cert.pem" > "$T/uit" 2>&1
}
hier() { tr '\n' ' ' < "$T/namen-hier"; }
zelfde_cert() { [ "$(cksum < "$T/cert.pem")" = "$VOOR" ]; }

# niets nieuws: geen certbot, en elke naam wordt van buiten gecontroleerd
# shellcheck disable=SC2086
begin $OUD
draai || faal "dezelfde namen: de uitrol faalt: $(cat "$T/uit")"
[ ! -s "$T/gedaan" ] || faal "dezelfde namen: er gebeurde iets: $(cat "$T/gedaan")"
[ "$(hier)" = "$OUD " ] || faal "dezelfde namen: namen-hier is '$(hier)'"

# het nieuwe DNS-record bestaat nog niet, of wijst elders heen, of heeft ook
# een AAAA-record: het certificaat blijft, de oude namen worden gecontroleerd,
# en de uitrol faalt en noemt de nieuwe
for geval in zonder elders aaaa; do
  # shellcheck disable=SC2086
  begin $OUD $NIEUW
  case $geval in
    elders) echo "$NIEUW 198.51.100.9" >> "$T/dns" ;;
    aaaa) printf '%s 192.0.2.7\n%s 2001:db8::7\n' $NIEUW $NIEUW >> "$T/dns" ;;
  esac
  draai && faal "$geval: de uitrol slaagt zonder certificaat voor $NIEUW"
  grep -q "https://$NIEUW werkt nog niet" "$T/uit" || faal "$geval: de uitrol noemt $NIEUW niet: $(cat "$T/uit")"
  zelfde_cert || faal "$geval: het certificaat veranderde"
  [ ! -s "$T/gedaan" ] || faal "$geval: er gebeurde iets: $(cat "$T/gedaan")"
  [ "$(hier)" = "$OUD " ] || faal "$geval: namen-hier is '$(hier)'"
done

# de naam zonder adres staat vooraan: de namen erna tellen nog mee
# shellcheck disable=SC2086
begin $NIEUW $OUD
draai && faal "vooraan: de uitrol slaagt zonder certificaat voor $NIEUW"
[ "$(hier)" = "$OUD " ] || faal "vooraan: namen-hier is '$(hier)'"

# het record staat goed: een certificaat met alle namen, en nginx leest het
# shellcheck disable=SC2086
begin $OUD $NIEUW
echo "$NIEUW 192.0.2.7" >> "$T/dns"
draai || faal "goed: de uitrol faalt: $(cat "$T/uit")"
for n in $OUD $NIEUW; do cert_heeft "$T/cert.pem" "$n" || faal "goed: $n staat niet in het certificaat"; done
[ "$(hier)" = "$OUD $NIEUW " ] || faal "goed: namen-hier is '$(hier)'"
[ "$(tr '\n' ',' < "$T/gedaan")" = "certbot,schrijf_cert,nginx -t,systemctl reload nginx," ] || faal "goed: gedaan is $(cat "$T/gedaan")"
: > "$T/gedaan"
draai || faal "goed: een tweede keer faalt"
[ ! -s "$T/gedaan" ] || faal "goed: een tweede keer deed iets: $(cat "$T/gedaan")"

# certbot faalt: het vorige certificaat blijft, en een volgende uitrol probeert
# het opnieuw
# shellcheck disable=SC2086
begin $OUD $NIEUW
echo "$NIEUW 192.0.2.7" >> "$T/dns"
touch "$T/certbot-stuk"
draai && faal "certbot faalt: de uitrol slaagt"
zelfde_cert || faal "certbot faalt: het certificaat veranderde"
[ "$(hier)" = "$OUD " ] || faal "certbot faalt: namen-hier is '$(hier)'"
rm -f "$T/certbot-stuk"
draai || faal "certbot faalt: daarna lukt het niet"

# een naam die in het certificaat staat en nu even elders wijst, houdt de
# uitrol niet tegen
# shellcheck disable=SC2086
begin $OUD
printf 'schaak.test 192.0.2.7\nschaak2.test 198.51.100.9\nschaakheld.test 192.0.2.7\n' > "$T/dns"
draai || faal "even elders: de uitrol faalt: $(cat "$T/uit")"
zelfde_cert || faal "even elders: het certificaat veranderde"
[ "$(hier)" = "schaak.test schaakheld.test " ] || faal "even elders: namen-hier is '$(hier)'"

# een verlopen certificaat: geen naam geldt als goed, ook al staat hij erin
# shellcheck disable=SC2086
begin $OUD
openssl() {
  case "$*" in *-checkend*) return 1 ;; esac
  command openssl "$@"
}
draai && faal "verlopen: de uitrol slaagt"
grep -q verlopen "$T/uit" || faal "verlopen: de uitrol zegt het niet: $(cat "$T/uit")"
[ -z "$(hier)" ] || faal "verlopen: namen-hier is '$(hier)'"
unset -f openssl

# geen namen: het zelfondertekende certificaat
begin x
: > "$T/namen"
draai || faal "geen namen: de uitrol faalt"
[ ! -s "$T/namen-hier" ] || faal "geen namen: namen-hier is '$(hier)'"

if [ "$FOUTEN" -eq 0 ]; then echo "certificaat-tests ok"; else exit 1; fi
