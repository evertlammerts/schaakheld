#!/bin/sh
# Maakt de Hetzner-resources van SchaakHeld, elk alleen als ze nog niet
# bestaan, en verwijdert nooit iets. Eenmalig, vanaf de Mac.
#
#   SCHAAK_SSH_SLEUTEL  publieke sleutel (standaard ~/.ssh/id_ed25519.pub)
#   SCHAAK_PLEK         locatie (standaard nbg1)
#   SCHAAK_TYPE         servertype (standaard cx23)
#
# Het token staat in de sleutelhanger van de Mac (service hcloud-schaakheld)
# en gaat alleen via de omgeving naar hcloud. De machine krijgt alleen IPv4:
# een IPv6-client heeft vaak een heel /64, dus een limiet per adres zegt daar
# weinig.
set -eu
HIER=$(cd "$(dirname "$0")" && pwd)
SLEUTEL=${SCHAAK_SSH_SLEUTEL:-$HOME/.ssh/id_ed25519.pub}
PLEK=${SCHAAK_PLEK:-nbg1}
TYPE=${SCHAAK_TYPE:-cx23}

[ -f "$SLEUTEL" ] || { echo "geen publieke sleutel op $SLEUTEL" >&2; exit 1; }
HCLOUD_TOKEN=$(security find-generic-password -s hcloud-schaakheld -w) || {
  echo "geen token in de sleutelhanger onder hcloud-schaakheld" >&2
  exit 1
}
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

if ! heeft "$firewalls" schaak; then
  regels=$(mktemp)
  trap 'rm -f "$regels"' EXIT
  cat > "$regels" <<'JSON'
[
  {"direction": "in", "protocol": "tcp", "port": "80", "source_ips": ["0.0.0.0/0"]},
  {"direction": "in", "protocol": "tcp", "port": "443", "source_ips": ["0.0.0.0/0"]},
  {"direction": "in", "protocol": "icmp", "source_ips": ["0.0.0.0/0"]}
]
JSON
  hcloud firewall create --name schaak --rules-file "$regels"
fi

heeft "$servers" schaak || hcloud server create --name schaak --type "$TYPE" --image debian-13 \
  --location "$PLEK" --ssh-key "$sleutelnaam" --firewall schaak \
  --primary-ipv4 schaak --without-ipv6 \
  --user-data-from-file "$HIER/eerste-start.sh" --enable-backup

# Elke keer, ook als er niets nieuws was: een slip in de console mag het adres
# of de server niet verwijderen.
hcloud primary-ip enable-protection schaak delete
hcloud server enable-protection schaak delete rebuild

echo "zet dit adres als A-record in de DNS:"
echo "  $(hcloud server ip schaak)"
