#!/bin/sh
# Draait als root op de machine, vanuit de map waar uitrol.sh alles neerzette:
# brengt de machine bij elke uitrol naar de staat die de bestanden beschrijven,
# ook als er niets veranderd is.
#   op-de-machine.sh [NAAM...]
set -eu
HIER=$(cd "$(dirname "$0")" && pwd)

# Vanaf hier is de map van de machine: het echte werk loopt los van de
# ssh-verbinding, zodat een afgebroken uitrol niet halverwege ophoudt (en dus
# ook het terugzetten niet), en het ruimt de map zelf op.
if [ -z "${SCHAAK_LOS:-}" ]; then
  touch "$HIER/gestart"
  : > "$HIER/log"
  SCHAAK_LOS=1 setsid -w sh "$0" "$@" > "$HIER/log" 2>&1 < /dev/null &
  pid=$!
  tail -n +1 -f --pid="$pid" "$HIER/log" || true
  wait "$pid"
  exit $?
fi
trap 'rm -rf "$HIER"' EXIT
B="$HIER/bestanden"
NAMEN=/etc/schaakheld/namen
VORIG="$HIER/vorig"
BIN=/opt/schaakheld/schaakheld-server
UNIT=/etc/systemd/system/schaakheld.service
SOCKETS="schaakheld.socket schaakheld-metrics.socket"
UNITS="$UNIT /etc/systemd/system/schaakheld.socket /etc/systemd/system/schaakheld-metrics.socket"
NGINX_BESTANDEN="/etc/nginx/nginx.conf /etc/nginx/conf.d/schaak.conf /etc/nginx/schaak/token.conf /etc/nginx/schaak/cert.conf /etc/nginx/sites-enabled/default"
CS_BESTANDEN="/etc/crowdsec/config.yaml.local /etc/crowdsec/bouncers/crowdsec-firewall-bouncer.yaml.local"
# shellcheck source=/dev/null
. "$B/oude-logs.sh"
# shellcheck source=bestanden/token-conf.sh
. "$B/token-conf.sh"
# shellcheck source=/dev/null
. "$B/samenvoegen.sh"

# Een bestand dat niet te installeren is, stopt de uitrol: niets mag lijken te
# zijn gelukt dat niet gelukt is.
zet() {
  install -m "$3" -o root -g root "$1" "$2" || { echo "installeren van $2 mislukt" >&2; exit 1; }
}

bewaar() {
  mkdir -p "$VORIG"
  for f in "$@"; do
    if [ -e "$f" ] || [ -L "$f" ]; then
      mkdir -p "$VORIG$(dirname "$f")"
      cp -a "$f" "$VORIG$f"
    else
      echo "$f" >> "$VORIG/ontbrak"
    fi
  done
}

herstel() {
  for f in "$@"; do
    if grep -qxF "$f" "$VORIG/ontbrak" 2>/dev/null; then
      rm -f "$f"
    else
      cp -a "$VORIG$f" "$f"
    fi
  done
}

# De eerste start is de inrichting; draait hij hier eerst, dan bereikt een
# wijziging erin ook de machine die al draait.
sh "$HIER/eerste-start.sh"

install -d -m 0755 /var/www/acme /etc/nginx/schaak

# Het token verlaat de machine niet en komt in geen uitvoer.
if [ ! -s /etc/schaakheld/metrics-token ]; then
  (umask 077; head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > /etc/schaakheld/metrics-token)
fi
chmod 0600 /etc/schaakheld/metrics-token

if [ $# -gt 0 ]; then
  printf '%s\n' "$@" > "$NAMEN"
fi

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

# nginx eerst: de nieuwe bestanden worden gecontroleerd voor de binary iets
# aanraakt, en bij een fout staan de vorige terug.
# shellcheck disable=SC2086
bewaar $NGINX_BESTANDEN
(umask 027; token_conf /etc/schaakheld/metrics-token > /etc/nginx/schaak/token.conf.nieuw) || {
  echo "token.conf schrijven mislukt; nginx houdt de vorige bestanden" >&2
  exit 1
}
chgrp www-data /etc/nginx/schaak/token.conf.nieuw
mv -f /etc/nginx/schaak/token.conf.nieuw /etc/nginx/schaak/token.conf
rm -f /etc/nginx/sites-enabled/default
zet "$B/nginx.conf" /etc/nginx/nginx.conf 0644
zet "$B/nginx-schaak.conf" /etc/nginx/conf.d/schaak.conf 0644
schrijf_cert
if ! nginx -t; then
  # shellcheck disable=SC2086
  herstel $NGINX_BESTANDEN
  echo "nginx keurt de nieuwe bestanden af; de vorige staan terug" >&2
  exit 1
fi

sockets_aan() {
  systemctl is-active --quiet schaakheld.socket && systemctl is-active --quiet schaakheld-metrics.socket
}

# Op een socket van systemd wacht een poging tot -m 2 in plaats van meteen
# geweigerd te worden, dus de tien seconden tellen op de klok.
antwoordt() {
  tot=$(($(date +%s) + 10))
  until curl -fsS -m 2 http://127.0.0.1:9484/metrics >/dev/null 2>&1; do
    [ "$(date +%s)" -lt "$tot" ] || return 1
    sleep 1
  done
}

# De vorige binary en units blijven staan tot de nieuwe bewezen werken.
# shellcheck disable=SC2086
bewaar $UNITS
if sockets_aan; then SOCKETS_WAREN_AAN=1; else SOCKETS_WAREN_AAN=0; fi
# De vorige kopie komt alleen van het proces dat antwoordt, uit zijn eigen
# executable: na een afgebroken uitrol kan op schijf al een binary staan die
# nooit draaide.
if curl -fsS -m 2 http://127.0.0.1:9484/metrics >/dev/null 2>&1; then
  pid=$(systemctl show -p MainPID --value schaakheld || true)
  if [ "${pid:-0}" -gt 0 ] && cp -p "/proc/$pid/exe" "$BIN.vorig.nieuw"; then
    mv -f "$BIN.vorig.nieuw" "$BIN.vorig"
  fi
fi
# Eerst alles naast zijn doel: een installatie die mislukt, vervangt zo niets.
for f in $BIN $UNITS; do
  if [ "$f" = "$BIN" ]; then
    bron="$HIER/schaakheld-server" modus=0755
  else
    bron="$B/$(basename "$f")" modus=0644
  fi
  if ! install -m "$modus" -o root -g root "$bron" "$f.nieuw"; then
    echo "installeren van $f mislukt; er is niets vervangen" >&2
    for g in $BIN $UNITS; do rm -f "$g.nieuw"; done
    exit 1
  fi
done
for f in $BIN $UNITS; do
  mv -f "$f.nieuw" "$f"
done
systemctl daemon-reload
# shellcheck disable=SC2086
systemctl enable $SOCKETS schaakheld
# Zonder actieve sockets draait nog de server die 8484 en 9484 zelf
# vasthoudt; met sockets blijven ze over de herstart open.
# Een socket die actief was toen zijn unit verdween, blijft actief zonder
# poort, en start doet daar niets mee.
if [ $SOCKETS_WAREN_AAN = 0 ]; then
  # shellcheck disable=SC2086
  systemctl stop schaakheld $SOCKETS || true
fi
# shellcheck disable=SC2086
systemctl start $SOCKETS || true
systemctl restart schaakheld || true
if ! antwoordt; then
  echo "de nieuwe server antwoordt na tien seconden niet op de metrics" >&2
  journalctl -u schaakheld -u schaakheld.socket -u schaakheld-metrics.socket -n 20 --no-pager >&2 || true
  if [ $SOCKETS_WAREN_AAN = 0 ]; then
    # shellcheck disable=SC2086
    systemctl stop schaakheld $SOCKETS || true
    # shellcheck disable=SC2086
    systemctl disable $SOCKETS || true
  fi
  # Verkeer op de sockets start een falende service telkens opnieuw, tot
  # systemd elke start weigert.
  # shellcheck disable=SC2086
  systemctl reset-failed schaakheld $SOCKETS || true
  # shellcheck disable=SC2086
  herstel $UNITS
  # Een latere reload, zoals die van certbot, mag de nieuwe nginx-bestanden niet
  # alsnog actief maken.
  # shellcheck disable=SC2086
  herstel $NGINX_BESTANDEN
  if [ -e "$BIN.vorig" ]; then
    cp -p "$BIN.vorig" "$BIN.nieuw"
    mv -f "$BIN.nieuw" "$BIN"
  fi
  systemctl daemon-reload
  # Een verbinding die nog in een socket wacht, start de service tussen de
  # stops door, en die trekt via Requires= de andere socket weer op. Zonder
  # zijn unit start niets hem nog.
  if [ $SOCKETS_WAREN_AAN = 0 ]; then
    # shellcheck disable=SC2086
    systemctl stop $SOCKETS || true
  fi
  systemctl restart schaakheld || true
  if antwoordt; then
    echo "de vorige server staat terug" >&2
  else
    echo "ook de vorige server antwoordt niet op de metrics" >&2
  fi
  exit 1
fi

zet "$B/node-exporter" /etc/default/prometheus-node-exporter 0644
zet "$B/crowdsec-acquis.yaml" /etc/crowdsec/acquis.yaml 0644
install -d /etc/letsencrypt/renewal-hooks/deploy
zet "$B/certbot-hook.sh" /etc/letsencrypt/renewal-hooks/deploy/schaak-nginx 0755
install -d -m 0755 /var/www/schaakheld-app
# nginx serveert de app van schijf en install haalt het doel eerst weg. De
# service worker komt als laatste: zijn installatie haalt de pagina op, en die
# moet dan al de nieuwe zijn.
for f in icon-180.png icon-192.png icon-512.png icon-512-mask.png manifest.webmanifest privacy.html index.html sw.js; do
  zet "$HIER/web/$f" "/var/www/schaakheld-app/$f.nieuw" 0644
  mv -f "/var/www/schaakheld-app/$f.nieuw" "/var/www/schaakheld-app/$f"
done
# De privacypagina belooft dat nginx een verzoek hooguit vijftien dagen bewaart;
# daarom roteert ook een leeg log, anders veroudert het bestand ervoor niet.
if ! cmp -s "$B/logrotate-nginx" /etc/logrotate.d/nginx; then
  echo "/etc/logrotate.d/nginx was anders dan in de kit; het staat terug" >&2
fi
zet "$B/logrotate-nginx" /etc/logrotate.d/nginx 0644

FOUTEN=""
mislukt() { FOUTEN="$FOUTEN\n  $1"; }

# Elke dienst wordt bij elke uitrol herstart of herladen, ook zonder
# wijziging en ook als een eerdere mislukte, zodat niets blijft liggen; wat
# faalt wordt aan het eind genoemd.
systemctl enable prometheus-node-exporter || mislukt "enable prometheus-node-exporter"
systemctl restart prometheus-node-exporter || mislukt "restart prometheus-node-exporter"

# journald bewaart hooguit vijftien dagen, wat CrowdSec ook doet.
install -d -m 0755 /etc/systemd/journald.conf.d
zet "$B/journald-schaak.conf" /etc/systemd/journald.conf.d/schaak.conf 0644

# CrowdSec en zijn bouncer loggen naar de journal, waar journald de bewaartijd
# begrenst. Faalt daarna iets, dan staan de vorige bestanden terug en draaien
# beide diensten er weer mee; de uitrol faalt dan.
# shellcheck disable=SC2086
bewaar $CS_BESTANDEN
CS_OK=1
cs_terug() {
  # shellcheck disable=SC2086
  herstel $CS_BESTANDEN
  CS_OK=0
}
cs_herstart() {
  cs_s=0
  systemctl restart crowdsec || cs_s=1
  systemctl restart crowdsec-firewall-bouncer || cs_s=1
  return $cs_s
}
# Een restart die slaagt, zegt niet dat de dienst blijft draaien.
cs_draait() {
  sleep 3
  systemctl is-active --quiet crowdsec && systemctl is-active --quiet crowdsec-firewall-bouncer
}
install -m 0644 -o root -g root "$B/crowdsec-config.yaml.local" /etc/crowdsec/config.yaml.local || CS_OK=0
# Het pakket schreef de sleutel van de bouncer in dit bestand: zet er alleen
# de regels van de kit bij.
if [ $CS_OK = 1 ] && ! samenvoegen "$B/crowdsec-firewall-bouncer.yaml.local" /etc/crowdsec/bouncers/crowdsec-firewall-bouncer.yaml.local; then
  CS_OK=0
fi
if [ $CS_OK = 1 ] && ! uit=$(crowdsec -c /etc/crowdsec/config.yaml -t 2>&1); then
  printf '%s\n' "$uit" >&2
  CS_OK=0
fi
if [ $CS_OK = 1 ] && ! uit=$(crowdsec-firewall-bouncer -c /etc/crowdsec/bouncers/crowdsec-firewall-bouncer.yaml -t 2>&1); then
  printf '%s\n' "$uit" >&2
  CS_OK=0
fi
if [ $CS_OK = 0 ]; then
  cs_terug
  mislukt "de config van crowdsec of van zijn bouncer is niet te zetten of afgekeurd; de vorige bestanden staan terug"
fi

systemctl restart systemd-journald || mislukt "restart systemd-journald"
journalctl --vacuum-time=15d >/dev/null 2>&1 || mislukt "journalctl --vacuum-time=15d"

# Een scenario dat een databestand noemt dat niet bestaat, geeft CrowdSec elk
# uur duizenden fouten en doet niets; de hub moet eerst vers zijn, anders haalt
# het opnieuw installeren dezelfde oude versie.
ontbrekend() {
  for sc in /etc/crowdsec/scenarios/*.yaml; do
    [ -f "$sc" ] || continue
    sed -n 's/^[ -]*dest_file:[ ]*//p' "$sc" | tr -d "\"'" | while read -r d; do
      [ -e "/var/lib/crowdsec/data/$d" ] || printf '%s %s\n' "$sc" "$d"
    done
  done
}
if [ -n "$(ontbrekend)" ]; then
  cscli hub update || mislukt "cscli hub update"
  ontbrekend | while read -r sc _; do
    naam=$(sed -n 's/^name:[ ]*//p' "$sc" | head -n 1 | tr -d "\"'")
    cscli scenarios install "$naam" --force || echo "scenario $naam opnieuw installeren mislukt" >&2
  done
  ontbrekend | while read -r sc d; do
    echo "scenario $sc: databestand $d ontbreekt na cscli hub update en opnieuw installeren" >&2
  done
  [ -z "$(ontbrekend)" ] || mislukt "een scenario van crowdsec mist een databestand"
fi
CS_START=$(date '+%Y-%m-%d %H:%M:%S')
if ! { cs_herstart && cs_draait; }; then
  if [ $CS_OK = 1 ]; then
    cs_terug
    cs_herstart || mislukt "restart van crowdsec of zijn bouncer met de vorige bestanden"
    mislukt "crowdsec of zijn bouncer start niet met de nieuwe bestanden; de vorige staan terug"
  else
    mislukt "restart van crowdsec of zijn bouncer"
  fi
fi
if [ $CS_OK = 1 ] && ! cscli config show --key Config.Common.LogMedia 2>/dev/null | grep -qx 'stdout'; then
  cs_terug
  cs_herstart || mislukt "restart van crowdsec of zijn bouncer met de vorige bestanden"
  mislukt "crowdsec logt niet naar de journal; de vorige bestanden staan terug"
fi
if [ $CS_OK = 1 ]; then
  # Niets roteert die bestanden nog nu ze naar de journal loggen.
  rm -f /var/log/crowdsec.log* /var/log/crowdsec_api.log* /var/log/crowdsec-firewall-bouncer.log* \
    /var/log/crowdsec-[0-9]* /var/log/crowdsec_api-[0-9]* /var/log/crowdsec-firewall-bouncer-[0-9]*
fi
systemctl enable --now nginx || mislukt "enable nginx"
# De workers van voor de reload; reload geeft alleen het signaal aan de master.
OUDE_WORKERS=$(pgrep -f '^nginx: worker process' || true)
oude_worker_leeft() {
  for ow in $OUDE_WORKERS; do kill -0 "$ow" 2>/dev/null && return 0; done
  return 1
}
if systemctl reload nginx; then
  # De oude logs hebben profielnummers naast adressen. Ze gaan eenmaal weg, als
  # geen oude worker meer in de oude vorm schrijft.
  i=0
  while oude_worker_leeft && [ $i -lt 60 ]; do
    i=$((i + 1))
    sleep 1
  done
  if oude_worker_leeft; then
    mislukt "een oude worker van nginx draait na een minuut nog; de oude logs blijven"
  else
    wis_oude_logs /var/log/nginx /var/lib/schaak || mislukt "de oude logs van nginx wissen"
  fi
else
  mislukt "reload nginx"
fi
systemctl enable --now logrotate.timer || mislukt "enable logrotate.timer"
if rotatie=$(logrotate -d /etc/logrotate.conf 2>&1); then
  nginxlogs=$(printf '%s\n' "$rotatie" | grep 'rotating pattern:.*/var/log/nginx/' || true)
  if [ "$(printf '%s' "$nginxlogs" | grep -c '^')" != 1 ] || ! printf '%s' "$nginxlogs" | grep -q 'after 1 days empty log files are rotated, (14 rotations)'; then
    mislukt "logrotate roteert de logs van nginx niet precies eenmaal, dagelijks, ook leeg, en met 14 oude bestanden"
  fi
else
  mislukt "logrotate -d meldt een fout in zijn instellingen"
fi
# shellcheck disable=SC2015
sshd -t && systemctl reload ssh || mislukt "sshd -t of reload ssh"

cscli collections list -o raw | grep -q '^crowdsecurity/nginx,"\{0,1\}enabled' || mislukt "collectie crowdsecurity/nginx staat niet aan"
cscli collections list -o raw | grep -q '^crowdsecurity/linux,"\{0,1\}enabled' || mislukt "collectie crowdsecurity/linux staat niet aan"
cat /etc/crowdsec/bouncers/crowdsec-firewall-bouncer.yaml* | grep -qx 'mode: nftables' || mislukt "de bouncer van crowdsec werkt niet met nftables"
cat /etc/crowdsec/bouncers/crowdsec-firewall-bouncer.yaml* | grep -q '^api_key:' || mislukt "de bouncer van crowdsec heeft geen api_key meer"
# cscli kan de leeftijd van de alerts niet tonen (het geeft een pointer); die
# waarde rust op de config-test van crowdsec, die een onbekende sleutel afkeurt.
systemd-analyze cat-config systemd/journald.conf | grep -qx 'MaxRetentionSec=15day' || mislukt "journald bewaart niet 15 dagen"
systemd-analyze cat-config systemd/journald.conf | grep -qx 'MaxFileSec=1day' || mislukt "journald sluit geen bestand per dag"
if [ $CS_OK = 1 ]; then
  sleep 5
  for f in /var/log/crowdsec.log /var/log/crowdsec_api.log /var/log/crowdsec-firewall-bouncer.log; do
    [ ! -e "$f" ] || mislukt "$f is teruggekomen"
  done
fi
if journalctl -u crowdsec --since "$CS_START" --no-pager 2>/dev/null | grep -q 'not found in expr library'; then
  mislukt "crowdsec logt na de herstart nog 'not found in expr library': een scenario mist een databestand"
fi

# Het profielnummer mag niet in het toegangslog: een verzoek om een willekeurig
# nummer moet er gemaskeerd in staan. Het default_server-blok antwoordt op elke Host.
nummer=$(head -c 8 /dev/urandom | od -An -tx1 | tr -d ' \n')
curl -s -o /dev/null -k -H 'Host: _' "https://127.0.0.1/v1/profile/$nummer" || true
sleep 1
if tail -n 50 /var/log/nginx/access.log | grep -q "$nummer"; then
  mislukt "het toegangslog van nginx bevat een profielnummer"
elif ! tail -n 50 /var/log/nginx/access.log | grep -q '/v1/profile/-'; then
  mislukt "het toegangslog van nginx heeft het gemaskeerde profielpad niet"
fi

# Een dienst die even moet opstarten krijgt een paar seconden.
for dienst in schaakheld.socket schaakheld-metrics.socket schaakheld nginx logrotate.timer prometheus-node-exporter crowdsec crowdsec-firewall-bouncer ssh; do
  i=0
  until systemctl is-active --quiet "$dienst"; do
    i=$((i + 1))
    if [ $i -gt 10 ]; then
      mislukt "$dienst is niet actief"
      break
    fi
    sleep 1
  done
done
if [ -n "$FOUTEN" ]; then
  printf 'de uitrol is mislukt:%b\n' "$FOUTEN" >&2
  exit 1
fi

# Een naam wijst naar de machine als al zijn adressen, A en AAAA, van de
# machine zijn: ze heeft geen IPv6, dus een AAAA-record stuurt klanten elders
# heen. De machine kent haar adressen zelf, dus er hoeft niets buiten de deur
# gevraagd te worden.
eigen=$(ip -o addr show scope global | awk '{print $4}' | sed 's|/.*||')
wijst_hierheen() {
  gevonden=$(getent ahosts "$1" | awk '{print $1}' | sort -u)
  [ -n "$gevonden" ] || return 2
  for a in $gevonden; do
    echo "$eigen" | grep -qxF "$a" || return 1
  done
}

: > /etc/schaakheld/namen-hier
alle=1
goed=""
if [ -s "$NAMEN" ]; then
  while read -r naam; do
    [ -n "$naam" ] || continue
    uitkomst=0
    wijst_hierheen "$naam" || uitkomst=$?
    case $uitkomst in
      0)
        goed="$goed $naam"
        echo "$naam" >> /etc/schaakheld/namen-hier ;;
      1)
        alle=0
        echo "naam $naam wijst niet naar deze machine; het certificaat blijft zoals het is" >&2 ;;
      *)
        echo "naam $naam heeft geen adres: de DNS-opvraag gaf niets" >&2
        exit 1 ;;
    esac
  done < "$NAMEN"
else
  echo "geen namen: nginx gebruikt het zelfondertekende certificaat" >&2
  alle=0
fi

# certbot alleen als elke naam hier wijst: een DNS-storing van een uur mag een
# naam niet uit het certificaat halen.
if [ $alle = 1 ]; then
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
    nginx -t
    systemctl reload nginx
  fi
fi

echo "uitgerold"
