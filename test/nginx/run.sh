#!/bin/bash
# Draait de nginx-config van de kit (tools/hetzner/bestanden) in een wegwerp-
# nginx op eigen poorten en kijkt wat er in access.log en error.log komt:
# een profielnummer mag in geen van beide staan, en de limiet blijft loggen.
# nginx staat niet op de laptop; op de devbox:
#   nix shell nixpkgs#nginx nixpkgs#openssl -c bash test/nginx/run.sh
set -u
HIER=$(cd "$(dirname "$0")" && pwd)
KIT="$HIER/../../tools/hetzner/bestanden"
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

mkdir -p "$T/log" "$T/conf.d" "$T/schaak" "$T/tmp"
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
  "$KIT/nginx-schaak.conf" > "$T/conf.d/schaak.conf"
# shellcheck disable=SC2016
# De nepbackend zegt 200 en schrijft op wat de server van nginx te lezen krijgt.
printf 'log_format achter "$http_x_real_ip $uri";\nserver { listen 127.0.0.1:%s; access_log %s/log/achter.log achter; return 200; }\n' "$ACHTER" "$T" > "$T/conf.d/achter.conf"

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

if [ "$FOUTEN" -eq 0 ]; then echo "nginx-tests ok"; else exit 1; fi
