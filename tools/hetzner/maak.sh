#!/bin/sh
# Maakt de Hetzner-resources van SchaakHeld, elk alleen als ze nog niet
# bestaan, en verwijdert nooit iets. Eenmalig, vanaf de Mac.
#
#   SCHAAK_SSH_SLEUTEL  publieke sleutel (standaard ~/.ssh/id_ed25519.pub)
#   SCHAAK_PLEK         locatie (standaard nbg1)
#   SCHAAK_TYPE         servertype (standaard cx23)
#
# Het token staat in de sleutelhanger van de Mac (service hcloud-schaakheld)
# en gaat alleen via de omgeving naar hcloud.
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

bestaat() { hcloud "$1" list -o noheader -o columns=name | grep -qx "$2"; }

bestaat ssh-key schaak || hcloud ssh-key create --name schaak --public-key-from-file "$SLEUTEL"
bestaat primary-ip schaak-v4 || hcloud primary-ip create --name schaak-v4 --type ipv4 --location "$PLEK" --assignee-type server
bestaat primary-ip schaak-v6 || hcloud primary-ip create --name schaak-v6 --type ipv6 --location "$PLEK" --assignee-type server

if ! bestaat firewall schaak; then
  regels=$(mktemp)
  trap 'rm -f "$regels"' EXIT
  cat > "$regels" <<'JSON'
[
  {"direction": "in", "protocol": "tcp", "port": "80", "source_ips": ["0.0.0.0/0", "::/0"]},
  {"direction": "in", "protocol": "tcp", "port": "443", "source_ips": ["0.0.0.0/0", "::/0"]},
  {"direction": "in", "protocol": "icmp", "source_ips": ["0.0.0.0/0", "::/0"]}
]
JSON
  hcloud firewall create --name schaak --rules-file "$regels"
fi

bestaat server schaak || hcloud server create --name schaak --type "$TYPE" --image debian-13 \
  --location "$PLEK" --ssh-key schaak --firewall schaak \
  --primary-ipv4 schaak-v4 --primary-ipv6 schaak-v6 \
  --user-data-from-file "$HIER/eerste-start.sh" --enable-backup

# Elke keer, ook als er niets nieuws was: een slip in de console mag de
# adressen of de server niet verwijderen.
hcloud primary-ip enable-protection schaak-v4 delete
hcloud primary-ip enable-protection schaak-v6 delete
hcloud server enable-protection schaak delete rebuild

echo "zet deze twee adressen in de DNS:"
echo "  A     $(hcloud server ip schaak)"
echo "  AAAA  $(hcloud server ip --ipv6 schaak)"
