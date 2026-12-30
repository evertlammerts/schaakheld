#!/bin/sh
# Maakt de Hetzner-resources van SchaakHeld, elk alleen als ze nog niet
# bestaan, en verwijdert geen resource; de regels van de firewall zet het elke
# run zoals ze hier staan. Vanaf de Mac, bij het begin en na een wijziging hier.
#
#   SCHAAK_SSH_SLEUTEL  publieke sleutel (standaard ~/.ssh/id_ed25519.pub)
#   SCHAAK_PLEK         locatie (standaard nbg1)
#   SCHAAK_TYPE         servertype (standaard cx23)
#
# Het token (lezen en schrijven, uit Bitwarden) komt uit HCLOUD_TOKEN of wordt
# gevraagd, en gaat alleen via de omgeving naar hcloud; nergens bewaard. De
# uitrol heeft het niet nodig.
#
# Maakt het script een server, dan bewijst de machine haar hostsleutel: de
# gebruikersdata van de eerste start draagt een eenmalig geheim (alleen in het
# geheugen en in een pipe naar hcloud), de machine zet er een HMAC over haar
# hostsleutel mee in een bestand voor root, en dit script schrijft
# `hostsleutel` pas als de HMAC van de sleutel die ssh zag daarmee klopt. Een
# server die al bestond heeft zo'n bewijs niet meer: dan moet `hostsleutel`
# er al zijn, uit een sleutel die op een andere manier is gecontroleerd.
#
# De machine krijgt alleen IPv4:
# een IPv6-client heeft vaak een heel /64, dus een limiet per adres zegt daar
# weinig.
set -eu
HIER=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=hostsleutel-hmac.sh
. "$HIER/hostsleutel-hmac.sh"
SLEUTEL=${SCHAAK_SSH_SLEUTEL:-$HOME/.ssh/id_ed25519.pub}
PLEK=${SCHAAK_PLEK:-nbg1}
TYPE=${SCHAAK_TYPE:-cx23}

[ -f "$SLEUTEL" ] || { echo "geen publieke sleutel op $SLEUTEL" >&2; exit 1; }
if [ -z "${HCLOUD_TOKEN:-}" ]; then
  [ -t 0 ] || { echo "geen terminal om het token te vragen: zet HCLOUD_TOKEN" >&2; exit 1; }
  printf 'Hetzner API-token: ' >&2
  trap 'stty echo; exit 130' INT TERM
  stty -echo
  IFS= read -r HCLOUD_TOKEN || true
  stty echo
  trap - INT TERM
  printf '\n' >&2
fi
[ -n "$HCLOUD_TOKEN" ] || { echo "geen token" >&2; exit 1; }
export HCLOUD_TOKEN

# Elke soort een keer opgevraagd: een lijst die mislukt stopt het script, want
# "staat er niet in" mag nooit uit een fout volgen.
sleutels=$(hcloud ssh-key list -o noheader -o columns=name,fingerprint)
ips=$(hcloud primary-ip list -o noheader -o columns=name)
firewalls=$(hcloud firewall list -o noheader -o columns=name)
servers=$(hcloud server list -o noheader -o columns=name)
heeft() { printf '%s\n' "$1" | awk '{print $1}' | grep -qx "$2"; }

# Staat dezelfde sleutel al onder een andere naam in het project, dan is dat
# de sleutel: Hetzner weigert dezelfde sleutel twee keer.
vingerafdruk=$(ssh-keygen -l -E md5 -f "$SLEUTEL" | awk '{print $2}' | sed 's/^MD5://')
sleutelnaam=$(printf '%s\n' "$sleutels" | awk -v v="$vingerafdruk" '$2 == v {print $1; exit}')
if [ -z "$sleutelnaam" ]; then
  sleutelnaam=schaak
  hcloud ssh-key create --name schaak --public-key-from-file "$SLEUTEL"
fi

heeft "$ips" schaak || hcloud primary-ip create --name schaak --type ipv4 --location "$PLEK" --assignee-type server

# De regels staan hier volledig: elke run zet ze zo, ook op een bestaande
# firewall. Poort 22 staat open voor sleutels alleen (eerste-start.sh), en
# CrowdSec blokkeert wie het blijft proberen.
regels=$(mktemp)
trap 'rm -f "$regels"' EXIT
cat > "$regels" <<'JSON'
[
  {"direction": "in", "protocol": "tcp", "port": "22", "source_ips": ["0.0.0.0/0"]},
  {"direction": "in", "protocol": "tcp", "port": "80", "source_ips": ["0.0.0.0/0"]},
  {"direction": "in", "protocol": "tcp", "port": "443", "source_ips": ["0.0.0.0/0"]},
  {"direction": "in", "protocol": "icmp", "source_ips": ["0.0.0.0/0"]}
]
JSON
if heeft "$firewalls" schaak; then
  hcloud firewall replace-rules schaak --rules-file "$regels" >&2
else
  hcloud firewall create --name schaak --rules-file "$regels" >&2
fi

# Wacht tot de machine haar bewijs heeft en vergelijkt het met de sleutel die
# ssh zag. Elke poging gebruikt een eigen wegwerpbestand: een sleutel van voor
# de eerste start van cloud-init blijft zo nergens hangen. De enige plek in de
# kit die een sleutel zonder controle aanneemt; het bewijs komt over dezelfde
# verbinding, en wie ertussen zit kan niet inloggen om het echte te lezen.
bevestig_hostsleutel() {
  bh_adres=$1
  bh_geheim=$2
  bh_i=0
  while :; do
    bh_kh=$(mktemp)
    if bh_bewijs=$(ssh -4 -o BatchMode=yes -o ConnectTimeout=10 -o StrictHostKeyChecking=accept-new \
      -o "UserKnownHostsFile=$bh_kh" -o GlobalKnownHostsFile=/dev/null -o HostKeyAlgorithms=ssh-ed25519 \
      "root@$bh_adres" 'cat /root/schaak-hostsleutel.hmac' 2>/dev/null); then
      bh_sleutel=$(hostsleutel_sleutel < "$bh_kh")
      bh_eigen=$(hostsleutel_hmac "$bh_geheim" < "$bh_kh" || true)
      rm -f "$bh_kh"
      if [ -n "$bh_sleutel" ] && [ "$bh_bewijs" = "$bh_eigen" ]; then
        printf '%s %s\n' "$bh_adres" "$bh_sleutel" > "$HIER/hostsleutel.nieuw"
        mv "$HIER/hostsleutel.nieuw" "$HIER/hostsleutel"
        return 0
      fi
      echo "het bewijs van de machine klopt niet met de hostsleutel die ssh zag: iemand kan tussen deze Mac en de machine zitten; hostsleutel is niet geschreven" >&2
      return 1
    fi
    rm -f "$bh_kh"
    bh_i=$((bh_i + 1))
    if [ $bh_i -gt 60 ]; then
      echo "de machine op $bh_adres gaf in vijf minuten geen bewijs van haar hostsleutel; hostsleutel is niet geschreven" >&2
      return 1
    fi
    sleep 5
  done
}

GEMAAKT=0
if heeft "$servers" schaak; then
  [ -s "$HIER/hostsleutel" ] || {
    echo "de server schaak bestond al en $HIER/hostsleutel ontbreekt: een bestaande machine kan haar sleutel niet meer bewijzen. Schrijf het bestand uit een sleutel die op een andere manier is gecontroleerd (README, 'Hostsleutel')" >&2
    exit 1
  }
else
  GEMAAKT=1
  geheim=$(openssl rand -hex 32)
  hostsleutel_gebruikersdata "$geheim" "$HIER" | hcloud server create --name schaak --type "$TYPE" --image debian-13 \
    --location "$PLEK" --ssh-key "$sleutelnaam" --firewall schaak \
    --primary-ipv4 schaak --without-ipv6 \
    --user-data-from-file - --enable-backup
fi

# Elke keer, ook als er niets nieuws was: een slip in de console mag het adres
# of de server niet verwijderen.
hcloud primary-ip enable-protection schaak delete
hcloud server enable-protection schaak delete rebuild

# De uitrol leest het adres hier, zonder token; uitrol.sh weigert zolang het
# niet gecommit is. Een mislukte vraag mag het gecommitte adres niet wissen.
adres=$(hcloud server ip schaak)
printf '%s\n' "$adres" | grep -qxE '[0-9.]+' || { echo "hcloud gaf geen IPv4-adres: $adres" >&2; exit 1; }
if [ $GEMAAKT = 1 ]; then
  bevestig_hostsleutel "$adres" "$geheim" || exit 1
elif ! awk -v h="$adres" '$1 == h && $2 == "ssh-ed25519" { goed = 1 } END { exit !goed }' "$HIER/hostsleutel"; then
  echo "$HIER/hostsleutel heeft geen regel voor $adres; het adres is niet geschreven" >&2
  exit 1
fi
printf '%s\n' "$adres" > "$HIER/adres.nieuw"
mv "$HIER/adres.nieuw" "$HIER/adres"
echo "zet dit adres als A-record in de DNS, en commit tools/hetzner/adres en tools/hetzner/hostsleutel:"
echo "  $adres"
