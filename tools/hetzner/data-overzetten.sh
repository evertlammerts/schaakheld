#!/bin/sh
# Zet /var/lib/schaakheld van de homelab op de machine, en vervangt daarmee
# alles wat daar stond: wat alleen op de machine staat (profielen van de
# rooktest, oefenpotjes) verdwijnt. De service van de homelab stopt dit niet;
# bij de echte verhuizing doe je dat eerst met de hand, bij een oefening blijft
# hij draaien.
#
#   tools/hetzner/data-overzetten.sh --ja
#
#   SCHAAK_BRON          standaard evert@192.168.1.186
#   SCHAAK_BRON_OPTIES   extra opties voor ssh naar de bron
#   SCHAAK_DOEL, SCHAAK_SSH_OPTIES  zie verbinding.sh
set -eu
[ "${1:-}" = --ja ] || { echo "geef --ja om te bevestigen dat de data op de machine wordt vervangen door die van de bron" >&2; exit 1; }
HIER=$(cd "$(dirname "$0")" && pwd)
BRON=${SCHAAK_BRON:-evert@192.168.1.186}
KOPIE=$(mktemp)
opruim_kopie() { rm -f "$KOPIE"; }
OPRUIM_EXTRA=opruim_kopie
# shellcheck source=verbinding.sh
. "$HIER/verbinding.sh"
verbind "data"

# Eerst helemaal binnenhalen: mislukt dit, dan blijft de machine zoals ze was.
# shellcheck disable=SC2086
ssh ${SCHAAK_BRON_OPTIES:-} "$BRON" 'sudo tar -C /var/lib/schaakheld -c .' > "$KOPIE"

ssh_ "$SUDO systemctl stop schaakheld"
# Alleen de inhoud: de map zelf hoort bij systemd (StateDirectory).
ssh_ "$SUDO find /var/lib/schaakheld -mindepth 1 -delete"
ssh_ "$SUDO tar -C /var/lib/schaakheld -x" < "$KOPIE"
ssh_ "$SUDO chown -R schaakheld:schaakheld /var/lib/schaakheld && $SUDO systemctl start schaakheld"
sleep 2
ssh_ "curl -fsS http://127.0.0.1:9484/metrics" | grep 'schaakheld_entries{table="accounts"}' || echo "geen accountteller in de metrics" >&2
