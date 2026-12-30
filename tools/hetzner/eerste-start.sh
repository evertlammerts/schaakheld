#!/bin/sh
# De inrichting van de machine. Draait als gebruikersdata bij de eerste start
# en aan het begin van elke uitrol, dus een wijziging hier bereikt ook de
# machine die al draait. Mag zonder gevolgen opnieuw draaien. De service en de
# nginx-config komen met de uitrol.
set -eu
export DEBIAN_FRONTEND=noninteractive
APT="apt-get -y -qq -o DPkg::Lock::Timeout=300"

# Alleen in de gebruikersdata van de eerste start, die maak.sh met een
# eenmalig geheim en hostsleutel-hmac.sh samenstelt: het bewijs dat deze
# hostsleutel van deze machine is. Een uitrol heeft het geheim niet.
if [ -n "${SCHAAK_GEHEIM:-}" ]; then
  [ -s /etc/ssh/ssh_host_ed25519_key.pub ] || ssh-keygen -A
  hostsleutel_schrijf "$SCHAAK_GEHEIM" /etc/ssh/ssh_host_ed25519_key.pub /root/schaak-hostsleutel.hmac
  unset SCHAAK_GEHEIM
fi

# De uitrol zet eigen versies van configbestanden van nginx, crowdsec en
# node-exporter. Zonder --force-confold slaat unattended-upgrades een update
# over die zo'n bestand verandert, ook een beveiligingsupdate; zo houdt dpkg
# ons bestand en zet het zijne ernaast als .dpkg-dist. Het staat voor elke
# apt-opdracht, want ook install hieronder werkt een pakket bij.
cat > /etc/apt/apt.conf.d/53schaakheld-conffiles <<'CONF'
Dpkg::Options {
  "--force-confdef";
  "--force-confold";
};
CONF

# update kent de lock-wachttijd niet; een lock van een andere apt geeft een fout.
i=0
until $APT update; do
  i=$((i + 1))
  [ $i -lt 5 ] || { echo "apt-get update bleef mislukken" >&2; exit 1; }
  sleep 15
done
# Alleen de eerste keer: daarna doen de nachtelijke updates het.
if [ ! -e /etc/schaakheld/eerste-start-klaar ]; then
  $APT -o Dpkg::Options::=--force-confold upgrade
fi
$APT install --no-install-recommends \
  nginx certbot ssl-cert unattended-upgrades apt-listchanges \
  prometheus-node-exporter crowdsec crowdsec-firewall-bouncer \
  logrotate curl rsync ca-certificates

# Zonder eigen instelling luistert hij op alle adressen; de uitrol zet hem
# aan met 127.0.0.1.
grep -qs 127.0.0.1:9100 /etc/default/prometheus-node-exporter || systemctl disable --now prometheus-node-exporter

id schaakheld >/dev/null 2>&1 || useradd --system --user-group --no-create-home \
  --home-dir /nonexistent --shell /usr/sbin/nologin schaakheld
install -d -m 0755 -o root -g root /opt/schaakheld
install -d -m 0700 -o root -g root /etc/schaakheld

cat > /etc/apt/apt.conf.d/20auto-upgrades <<'CONF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
CONF
cat > /etc/apt/apt.conf.d/52schaakheld-herstart <<'CONF'
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:00";
CONF

# 00- komt voor de drop-ins van cloud-init: sshd houdt de eerste waarde.
cat > /etc/ssh/sshd_config.d/00-schaakheld.conf <<'CONF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
CONF
sshd -t
systemctl reload ssh
touch /etc/schaakheld/eerste-start-klaar
