#!/bin/bash
# Draait de nginx-config van de kit (tools/hetzner/bestanden) in een wegwerp-
# nginx op eigen poorten en kijkt wat er in access.log en error.log komt:
# een profielnummer en het nummer van een verhuisdoos mogen in geen van beide
# staan, en de limiet blijft loggen. Alleen een verhuisdoos mag 4 MiB zijn.
# Onder schaakdraak.app en schaakheld.app serveert hij de gebouwde app uit de repo.
# nginx staat niet op de laptop; op de devbox:
#   nix shell nixpkgs#nginx nixpkgs#openssl -c bash test/nginx/run.sh
set -u
HIER=$(cd "$(dirname "$0")" && pwd)
ROOT="$HIER/../.."
KIT="$ROOT/tools/hetzner/bestanden"
T=$(mktemp -d)
BASIS=$((20000 + $$ % 20000))
HTTP=$BASIS
HTTPS=$((BASIS + 1))
ACHTER=$((BASIS + 2))
FOUTEN=0

stop() {
  [ -f "$T/nginx.pid" ] && kill "$(cat "$T/nginx.pid")" 2>/dev/null
  rm -rf "$T"
}
trap stop EXIT

faal() { echo "FAIL nginx: $1"; FOUTEN=$((FOUTEN + 1)); }

mkdir -p "$T/log" "$T/conf.d" "$T/schaak" "$T/tmp" "$T/www"
# de app zoals op-de-machine.sh hem neerzet: de gebouwde bestanden van de repo
WEB="index.html sw.js manifest.webmanifest icon-180.png icon-192.png icon-512.png icon-512-mask.png privacy.html"
for f in $WEB; do cp "$ROOT/$f" "$T/www/" || { echo "FAIL nginx: $f ontbreekt; draai eerst ./build.sh"; exit 1; }; done
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost \
  -keyout "$T/sleutel.pem" -out "$T/cert.pem" 2>/dev/null || { echo "FAIL nginx: openssl"; exit 1; }
printf 'ssl_certificate %s;\nssl_certificate_key %s;\n' "$T/cert.pem" "$T/sleutel.pem" > "$T/schaak/cert.conf"
# shellcheck source=/dev/null
. "$KIT/token-conf.sh"
# zo lang als het token dat op-de-machine.sh maakt
TOKEN=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')
printf '%s' "$TOKEN" > "$T/metrics-token"
token_conf "$T/metrics-token" > "$T/schaak/token.conf" || { echo "FAIL nginx: token_conf"; exit 1; }

# Alleen paden en poorten veranderen; de location-blokken, de limiet en de
# logregels blijven zoals de kit ze zet.
sed \
  -e '/^user /d' \
  -e "s@^pid .*@pid $T/nginx.pid;@" \
  -e '/modules-enabled/d' \
  -e '/worker_rlimit_nofile/d' \
  -e '/mime.types/d' \
  -e '/sites-enabled/d' \
  -e "s@/var/log/nginx/@$T/log/@g" \
  -e "s@/etc/nginx/conf.d/@$T/conf.d/@" \
  -e "s@^http {@http {\n\tclient_body_temp_path $T/tmp/body;\n\tproxy_temp_path $T/tmp/proxy;\n\tfastcgi_temp_path $T/tmp/fcgi;\n\tuwsgi_temp_path $T/tmp/uwsgi;\n\tscgi_temp_path $T/tmp/scgi;@" \
  "$KIT/nginx.conf" > "$T/nginx.conf"
sed \
  -e "s@listen 80 default_server;@listen 127.0.0.1:$HTTP default_server;@" \
  -e "s@listen 443 ssl@listen 127.0.0.1:$HTTPS ssl@" \
  -e "s@/var/log/nginx/@$T/log/@g" \
  -e "s@/etc/nginx/schaak/@$T/schaak/@g" \
  -e "s@127.0.0.1:8484@127.0.0.1:$ACHTER@g" \
  -e "s@127.0.0.1:9484@127.0.0.1:$ACHTER@g" \
  -e "s@127.0.0.1:9100@127.0.0.1:$ACHTER@g" \
  -e "s@/var/www/schaakheld-app@$T/www@" \
  "$KIT/nginx-schaak.conf" > "$T/conf.d/schaak.conf"
# shellcheck disable=SC2016
# De nepbackend zegt 200 en schrijft op wat de server van nginx te lezen krijgt.
printf 'log_format achter "$http_x_real_ip $uri";\nlog_format namen "$http_host $uri";\nserver { listen 127.0.0.1:%s; access_log %s/log/achter.log achter; access_log %s/log/namen.log namen; return 200; }\n' "$ACHTER" "$T" "$T" > "$T/conf.d/achter.conf"

nginx -p "$T" -c "$T/nginx.conf" -e "$T/log/error.log" -t >"$T/t.log" 2>&1 || { cat "$T/t.log"; echo "FAIL nginx: de config van de kit start niet"; exit 1; }
nginx -p "$T" -c "$T/nginx.conf" -e "$T/log/error.log" || { echo "FAIL nginx: start"; exit 1; }
sleep 1

url() { echo "https://127.0.0.1:$HTTPS$1"; }

# (a) een verzoek staat gemaskeerd in het toegangslog, zonder query, en ook
# in de spellingen die nginx tot hetzelfde pad normaliseert
curl -ks -o /dev/null "$(url '/v1/profile/abcdef0123456789/toegang?x=1')"
curl -ks -o /dev/null "$(url '//v1/profile/abcdef0123456789/dubbel')"
curl -ks -o /dev/null --path-as-is "$(url '/v1/./profile/abcdef0123456789/punt')"
curl -ks -o /dev/null "$(url '/v1/%70rofile/abcdef0123456789/procent')"
curl -ks -o /dev/null "$(url '/v1/room?x=1')"
curl -ks -o /dev/null "$(url '/v1/profile/')"
curl -ks -o /dev/null "$(url '/v1/profile/abcdef0123456789/a%20b')"
curl -ks -o /dev/null "$(url '/v1/profile/abcdef0123456789/Hoofd')"
curl -ks -o /dev/null --http1.1 --path-as-is "$(url '/v1/profile/abcdef0123456789%zz')"
sleep 1
for pad in toegang dubbel punt procent; do
  grep -q "\"GET /v1/profile/-/$pad HTTP/" "$T/log/access.log" || faal "access.log heeft het gemaskeerde pad voor $pad niet"
done
grep -q '"GET /v1/profile/- HTTP/' "$T/log/access.log" || faal "een lege id is niet gemaskeerd"
grep -q 'a%20b\|a b\|Hoofd' "$T/log/access.log" && faal "een rest met een spatie of hoofdletter staat in het log"
grep -q '%zz' "$T/log/access.log" && faal "een ongeldige escape staat in het log"
grep -q '"GET - HTTP/1.1"' "$T/log/access.log" || faal "een geweigerde verzoekregel is niet als - gelogd"
grep -q '"GET /v1/room?x=1 HTTP/' "$T/log/access.log" || faal "een pad buiten /v1/profile/ is veranderd"
grep -q 'abcdef' "$T/log/access.log" && faal "access.log bevat het profielnummer"
grep -q 'x=1.*profile\|profile.*x=1' "$T/log/access.log" && faal "access.log bevat de query van een profielpad"

# (d) elke locatie geeft het adres van de client door in X-Real-IP, want de
# server telt per adres daaruit; een locatie met eigen proxy_set_header erft
# die van het server-blok niet
for pad in /v1/room /v1/profile/abc /v1/room/ws /metrics /v1/pair; do
  curl -ks -o /dev/null "$(url "$pad")"
done
sleep 1
for pad in /v1/room /v1/profile/abc /v1/room/ws; do
  grep -qx "127.0.0.1 $pad" "$T/log/achter.log" || faal "de backend kreeg voor $pad niet 127.0.0.1 als X-Real-IP"
done
grep -qv '^127\.0\.0\.1 ' "$T/log/achter.log" && faal "een verzoek kwam zonder X-Real-IP van de client bij de backend"

# /metrics komt alleen met het token bij de backend
grep -q ' /metrics$' "$T/log/achter.log" && faal "/metrics zonder token kwam bij de backend"
curl -ks -o /dev/null -H "Authorization: Bearer $TOKEN" "$(url /metrics)"
sleep 1
grep -q ' /metrics$' "$T/log/achter.log" || faal "/metrics met het token kwam niet bij de backend"

# een vloed tegelijk: de 429's hangen zo niet af van hoe snel de machine is
vloed() {
  seq 80 | xargs -P 20 -I{} curl -ks -o /dev/null -w '%{http_code}\n' "$(url "$1")"
}

# (b) een vloed op een profielpad geeft 429, en error.log houdt het pad niet bij
codes=$(vloed /v1/profile/abc)
echo "$codes" | grep -q '^429$' || faal "de vloed op /v1/profile/ gaf geen 429"
sleep 1
grep -q 'profile/abc' "$T/log/error.log" && faal "error.log bevat een profielpad"

# (c) dezelfde vloed op een ander pad logt de limiet nog wel
voor=$(grep -c 'limiting requests' "$T/log/error.log")
vloed /v1/room > /dev/null
sleep 1
na=$(grep -c 'limiting requests' "$T/log/error.log")
[ "$na" -gt "$voor" ] || faal "de limiet logt niet meer op /v1/room"

# (e) schaakdraak.app en schaakheld.app serveren allebei de app van schijf: de
# pagina en de service worker zonder dat een browser ze bewaart, de rest zoals
# hij is, elk ander pad een 404, geen antwoord in een frame van een andere site,
# en niets onder die namen bereikt de server
achter_voor=$(wc -l < "$T/log/achter.log")
app() {
  curl -ks --resolve "$naam:$HTTPS:127.0.0.1" -D "$T/kop" -o "$T/lijf" -w '%{http_code} %{content_type}' "https://$naam:$HTTPS$1"
}
cache() { tr -d '\r' < "$T/kop" | sed -n 's/^[Cc]ache-[Cc]ontrol: //p'; }
geen_frame() { tr -d '\r' < "$T/kop" | grep -qx "[Cc]ontent-[Ss]ecurity-[Pp]olicy: frame-ancestors 'none'"; }
for naam in schaakdraak.app schaakheld.app; do
  for paar in /:index.html /index.html:index.html /sw.js:sw.js /manifest.webmanifest:manifest.webmanifest \
    /icon-180.png:icon-180.png /icon-192.png:icon-192.png /icon-512.png:icon-512.png /icon-512-mask.png:icon-512-mask.png \
    /privacy.html:privacy.html; do
    pad=${paar%%:*} bestand=${paar#*:}
    case $bestand in
      *.html) soort='text/html; charset=utf-8' ;;
      *.js) soort='application/javascript; charset=utf-8' ;;
      *.webmanifest) soort='application/manifest+json; charset=utf-8' ;;
      *.png) soort='image/png' ;;
    esac
    case $pad in
      / | /index.html | /sw.js) bewaar='no-cache' ;;
      *) bewaar='' ;;
    esac
    kreeg=$(app "$pad")
    [ "$kreeg" = "200 $soort" ] || faal "$naam$pad gaf $kreeg, niet 200 $soort"
    cmp -s "$T/lijf" "$T/www/$bestand" || faal "$naam$pad is niet $bestand"
    [ "$(cache)" = "$bewaar" ] || faal "$naam$pad heeft Cache-Control '$(cache)', niet '$bewaar'"
    tr -d '\r' < "$T/kop" | grep -q '^[Ss]trict-[Tt]ransport-[Ss]ecurity: max-age=31536000$' || faal "$naam$pad mist Strict-Transport-Security"
    geen_frame || faal "$naam$pad mist frame-ancestors 'none'"
  done
  for pad in /healthz /v1/room /v1/profile/abc /metrics /schaakheld/ /icon-999.png /index.html.nieuw /.well-known/x; do
    kreeg=$(app "$pad")
    [ "${kreeg%% *}" = 404 ] || faal "$naam$pad gaf $kreeg, geen 404"
    geen_frame || faal "de 404 van $naam$pad mist frame-ancestors 'none'"
  done
  # de limiet telt per adres, over de namen heen
  sleep 2
done
sleep 1
[ "$(wc -l < "$T/log/achter.log")" = "$achter_voor" ] || faal "een verzoek aan de app kwam bij de server"

# (h) de server antwoordt onder zijn naam en onder zijn twee oudere namen
# hetzelfde, op elke locatie, en leest daar welke naam het was: in kleine
# letters en zonder poort, zoals de metrics hem tellen
sleep 2
for naam in api.schaakdraak.app schaak.bottledbits.com schaak2.bottledbits.com; do
  for pad in /healthz /v1/room /v1/room/ws /v1/profile/naamproef /v1/verhuis/naamproef; do
    kreeg=$(app "$pad")
    [ "${kreeg%% *}" = 200 ] || faal "$naam$pad gaf $kreeg, geen 200 van de server"
  done
  sleep 1
  for pad in /healthz /v1/room /v1/room/ws /v1/profile/naamproef /v1/verhuis/naamproef; do
    grep -qx "$naam $pad" "$T/log/namen.log" || faal "de server las voor $naam$pad niet de naam $naam"
  done
done
curl -ks --resolve "api.schaakdraak.app:$HTTPS:127.0.0.1" -H "Host: API.Schaakdraak.App:$HTTPS" -o /dev/null "https://api.schaakdraak.app:$HTTPS/v1/hoofdletters"
sleep 1
grep -qx 'api.schaakdraak.app /v1/hoofdletters' "$T/log/namen.log" || faal "de server las een naam in hoofdletters anders: $(grep hoofdletters "$T/log/namen.log")"

# (f) een verhuisdoos van 4 MiB komt door, alleen onder /v1/verhuis/; elk ander
# pad houdt 128k, en het nummer van de doos staat in geen van beide logs
sleep 4
head -c 4194304 /dev/zero > "$T/vier"
head -c 4194305 /dev/zero > "$T/teveel"
head -c 200000 /dev/zero > "$T/groot"
zet() { curl -ks -o /dev/null -w '%{http_code}' -X PUT --data-binary "@$1" "$(url "$2")"; }
[ "$(zet "$T/vier" /v1/verhuis/doosnummer0123)" = 200 ] || faal "een doos van 4 MiB kwam niet door"
[ "$(zet "$T/teveel" /v1/verhuis/doosnummer0123)" = 413 ] || faal "een doos van meer dan 4 MiB kreeg geen 413"
for pad in /v1/profile/abcdef0123456789 /v1/room /v1/potje; do
  [ "$(zet "$T/groot" "$pad")" = 413 ] || faal "$pad liet meer dan 128k door"
done
sleep 1
[ "$(grep -c ' /v1/verhuis/doosnummer0123$' "$T/log/achter.log")" = 1 ] || faal "de doos van 4 MiB kwam niet een keer bij de server"
grep -q ' /v1/profile/abcdef0123456789$\| /v1/potje$' "$T/log/achter.log" && faal "een te groot verzoek buiten /v1/verhuis/ kwam bij de server"
grep -q '"PUT /v1/verhuis/- HTTP/' "$T/log/access.log" || faal "access.log heeft het gemaskeerde pad van de doos niet"
codes=$(vloed /v1/verhuis/doosnummer0123)
echo "$codes" | grep -q '^429$' || faal "de vloed op /v1/verhuis/ gaf geen 429"
sleep 1
grep -q 'doosnummer' "$T/log/access.log" "$T/log/error.log" && faal "een log bevat het nummer van de doos"

# (g) de controle van de uitrol, kijk_masker, vindt niets met de config van de
# kit, en vindt een route waarvan het masker weg is
# shellcheck source=/dev/null
. "$KIT/oude-logs.sh"
sleep 4
uit=$(kijk_masker "https://127.0.0.1:$HTTPS" "$T/log/access.log")
[ -z "$uit" ] || faal "kijk_masker vindt een fout in de config van de kit: $uit"
# een reload leest het bestand waarmee nginx startte, dus dat verandert
cp "$T/nginx.conf" "$T/nginx-kit.conf"
for route in profile verhuis; do
  grep -v "~\^/v1/$route/" "$T/nginx-kit.conf" > "$T/nginx.conf"
  nginx -p "$T" -c "$T/nginx.conf" -e "$T/log/error.log" -s reload || faal "reload zonder het masker van /v1/$route/"
  sleep 2
  uit=$(kijk_masker "https://127.0.0.1:$HTTPS" "$T/log/access.log")
  [ "$uit" = "het toegangslog van nginx bevat een nummer onder /v1/$route/" ] ||
    faal "kijk_masker zonder het masker van /v1/$route/ zegt '$uit'"
done
cp "$T/nginx-kit.conf" "$T/nginx.conf"

if [ "$FOUTEN" -eq 0 ]; then echo "nginx-tests ok"; else exit 1; fi
