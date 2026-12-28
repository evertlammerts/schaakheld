#!/bin/sh
# Draait als root op de machine, vanuit de map waar uitrol.sh alles neerzette:
# zet de binary en de bestanden uit bestanden/ op hun plek.
#   op-de-machine.sh [NAAM...]
set -eu
HIER=$(cd "$(dirname "$0")" && pwd)
B="$HIER/bestanden"
NAMEN=/etc/schaakheld/namen

# Zet $1 op $2 met modus $3. Status 1 betekent alleen: stond er al zo. Een
# mislukte install stopt het script, want die mag niet op "ongewijzigd" lijken.
zet() {
  cmp -s "$1" "$2" 2>/dev/null && return 1
  install -m "$3" -o root -g root "$1" "$2" || { echo "installeren van $2 mislukt" >&2; exit 1; }
  return 0
}

install -d -m 0755 /var/www/acme /etc/nginx/schaak

# Het token verlaat de machine niet en komt in geen uitvoer.
if [ ! -s /etc/schaakheld/metrics-token ]; then
  (umask 077; head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > /etc/schaakheld/metrics-token)
fi
chmod 0600 /etc/schaakheld/metrics-token
(
  umask 027
  {
    echo 'map_hash_bucket_size 128;'
    # shellcheck disable=SC2016
    echo 'map $http_authorization $schaak_metrics_ok {'
    echo '    default 0;'
    printf '    "Bearer %s" 1;\n' "$(cat /etc/schaakheld/metrics-token)"
    echo '}'
  } > /etc/nginx/schaak/token.conf.nieuw
)
chgrp www-data /etc/nginx/schaak/token.conf.nieuw
mv -f /etc/nginx/schaak/token.conf.nieuw /etc/nginx/schaak/token.conf

if [ $# -gt 0 ]; then
  printf '%s\n' "$@" > "$NAMEN"
fi

# De binary gaat met een rename op zijn plek, zodat een draaiend proces nooit
# een half bestand ziet.
install -m 0755 -o root -g root "$HIER/schaakheld-server" /opt/schaakheld/.schaakheld-server.nieuw
mv -f /opt/schaakheld/.schaakheld-server.nieuw /opt/schaakheld/schaakheld-server

zet "$B/schaakheld.service" /etc/systemd/system/schaakheld.service 0644 || true
systemctl daemon-reload
systemctl enable schaakheld >/dev/null 2>&1
systemctl restart schaakheld
i=0
until systemctl is-active --quiet schaakheld; do
  i=$((i + 1))
  if [ $i -gt 10 ]; then
    echo "schaakheld is na tien seconden niet actief" >&2
    journalctl -u schaakheld -n 20 --no-pager >&2 || true
    exit 1
  fi
  sleep 1
done
sleep 1
systemctl is-active --quiet schaakheld || {
  echo "schaakheld viel direct na de start om" >&2
  journalctl -u schaakheld -n 20 --no-pager >&2 || true
  exit 1
}

# Pas nu aan: de eerste start laat hem uit, omdat hij met de standaard
# instelling op alle adressen luistert.
zet "$B/node-exporter" /etc/default/prometheus-node-exporter 0644 || true
systemctl enable prometheus-node-exporter >/dev/null 2>&1
systemctl restart prometheus-node-exporter
if zet "$B/crowdsec-acquis.yaml" /etc/crowdsec/acquis.yaml 0644; then
  systemctl restart crowdsec
fi
install -d /etc/letsencrypt/renewal-hooks/deploy
zet "$B/certbot-hook.sh" /etc/letsencrypt/renewal-hooks/deploy/schaak-nginx 0755 || true

rm -f /etc/nginx/sites-enabled/default
zet "$B/nginx-schaak.conf" /etc/nginx/conf.d/schaak.conf 0644 || true

schrijf_cert() {
  if [ -f /etc/letsencrypt/live/schaak/fullchain.pem ]; then
    cert=/etc/letsencrypt/live/schaak/fullchain.pem
    sleutel=/etc/letsencrypt/live/schaak/privkey.pem
  else
    cert=/etc/ssl/certs/ssl-cert-snakeoil.pem
    sleutel=/etc/ssl/private/ssl-cert-snakeoil.key
  fi
  printf 'ssl_certificate %s;\nssl_certificate_key %s;\n' "$cert" "$sleutel" > /etc/nginx/schaak/cert.conf
}

laad_nginx() {
  nginx -t
  if systemctl is-active --quiet nginx; then
    systemctl reload nginx
  else
    systemctl enable --now nginx
  fi
}

schrijf_cert
laad_nginx

# Alleen namen die naar deze machine wijzen: Let's Encrypt faalt anders en
# telt de mislukking mee voor zijn limieten. De machine kent zijn eigen
# adressen, dus er hoeft niets buiten de deur gevraagd te worden.
eigen=$(ip -o addr show scope global | awk '{print $4}' | sed 's|/.*||')
wijst_hierheen() {
  gevonden=$(getent ahosts "$1" | awk '{print $1}' | sort -u)
  [ -n "$gevonden" ] || return 1
  for a in $gevonden; do
    echo "$eigen" | grep -qxF "$a" || return 1
  done
}

goed=""
if [ -s "$NAMEN" ]; then
  while read -r naam; do
    [ -n "$naam" ] || continue
    if wijst_hierheen "$naam"; then
      goed="$goed $naam"
    else
      echo "naam $naam wijst niet naar deze machine, overgeslagen" >&2
    fi
  done < "$NAMEN"
else
  echo "geen namen: nginx gebruikt het zelfondertekende certificaat" >&2
fi

if [ -n "$goed" ]; then
  # shellcheck disable=SC2086
  nu=$(printf '%s\n' $goed | sort | tr '\n' ' ')
  eerder=$(cat /etc/schaakheld/cert-namen 2>/dev/null || true)
  if [ "$nu" != "$eerder" ] || [ ! -f /etc/letsencrypt/live/schaak/fullchain.pem ]; then
    set --
    for n in $goed; do set -- "$@" -d "$n"; done
    certbot certonly --webroot -w /var/www/acme --cert-name schaak \
      --register-unsafely-without-email --agree-tos -n --expand "$@"
    printf '%s\n' "$nu" > /etc/schaakheld/cert-namen
    schrijf_cert
    laad_nginx
  fi
fi

echo "uitgerold"
