#!/bin/sh
# Zet /var/lib/schaakheld van de homelab op de machine en vervangt daarmee
# alles wat daar stond: wat alleen op de machine staat (profielen van de
# rooktest, oefenpotjes) verdwijnt. De service van de homelab stopt dit niet;
# bij de echte verhuizing doe je dat eerst met de hand, bij een oefening blijft
# hij draaien.
#
#   tools/hetzner/data-overzetten.sh --ja
#
#   SCHAAK_BRON          standaard evert@192.168.1.186
#   SCHAAK_BRON_MAP      standaard /var/lib/schaakheld
#   SCHAAK_BRON_OPTIES   extra opties voor ssh naar de bron
#   SCHAAK_DOEL, SCHAAK_SSH_OPTIES  zie verbinding.sh
set -eu
[ "${1:-}" = --ja ] || { echo "geef --ja om te bevestigen dat de data op de machine wordt vervangen door die van de bron" >&2; exit 1; }
HIER=$(cd "$(dirname "$0")" && pwd)
BRON=${SCHAAK_BRON:-evert@192.168.1.186}
BRON_MAP=${SCHAAK_BRON_MAP:-/var/lib/schaakheld}
KOPIE=$(mktemp)
OP_MACHINE=""
BRON_MAP_TMP=""
# shellcheck disable=SC2086,SC2029
bron_ssh() { ssh -o StrictHostKeyChecking=yes ${SCHAAK_BRON_OPTIES:-} "$BRON" "$@"; }
opruimen_data() {
  rm -f "$KOPIE"
  [ -z "$BRON_MAP_TMP" ] || bron_ssh "rm -rf $BRON_MAP_TMP" >/dev/null 2>&1 || true
  [ -z "$OP_MACHINE" ] || ssh_ "rm -f $OP_MACHINE" >/dev/null 2>&1 || true
}
OPRUIM_EXTRA=opruimen_data
# shellcheck source=verbinding.sh
. "$HIER/verbinding.sh"
trap opruimen_data EXIT

# Eerst helemaal binnenhalen, nog zonder iets van de machine te raken: mislukt
# dit, dan is er op de machine niets veranderd. De map van de
# data is van de dienstgebruiker en dus alleen met sudo te lezen; de tar gaat
# met een eigen ssh op een terminal, zodat sudo zijn wachtwoord daar vraagt en
# dit script het nooit ziet. Daarna haalt een gewone ssh het bestand op.
BRON_MAP_TMP=$(bron_ssh 'mktemp -d /tmp/schaak-data.XXXXXX')
# shellcheck disable=SC2086,SC2029
ssh -t -o StrictHostKeyChecking=yes ${SCHAAK_BRON_OPTIES:-} "$BRON" "sudo sh -c 'tar -C $BRON_MAP -cf $BRON_MAP_TMP/data.tar . && chown \$SUDO_UID:\$SUDO_GID $BRON_MAP_TMP/data.tar'"
# shellcheck disable=SC2029
bron_ssh "cat $BRON_MAP_TMP/data.tar" > "$KOPIE"
tar -tf "$KOPIE" >/dev/null

verbind
OP_MACHINE=$(ssh_ 'mktemp /tmp/schaak-data.XXXXXX')
ssh_ "cat > $OP_MACHINE" < "$KOPIE"

# Het nieuwe staat naast het oude klaar terwijl de service nog draait; stoppen,
# verwisselen en starten is dan kort. Na de stop zet elke mislukking het oude
# terug.
ssh_ "$SUDO sh -s $OP_MACHINE" <<'REMOTE'
set -eu
KOPIE=$1
D=/var/lib/schaakheld
if [ -e "$D.oud" ] || [ -e "$D.mislukt" ]; then
  echo "een eerdere overzetting is niet afgerond: kijk in $D.oud (de data van voor die poging) en $D.mislukt (wat er stond); verwijder ze pas als $D goed is" >&2
  exit 1
fi
rm -rf "$D.nieuw"
mkdir "$D.nieuw"
tar -C "$D.nieuw" -xf "$KOPIE"
chown -R schaakheld:schaakheld "$D.nieuw"

# Zolang de sockets open zijn, start elk verzoek de service weer, ook midden
# in het verwisselen; de start van de service zet ze weer open.
# Een verbinding die nog in een socket wacht, start de service tussen de
# stops door, en die trekt via Requires= de andere socket weer op.
stop_alles() {
  systemctl stop schaakheld schaakheld.socket schaakheld-metrics.socket
  ! systemctl is-active --quiet schaakheld schaakheld.socket schaakheld-metrics.socket
}

terug() {
  trap - EXIT
  echo "de overzetting mislukte; de oude data komt terug" >&2
  stop_alles || true
  if [ -e "$D.oud" ]; then
    [ ! -e "$D" ] || mv "$D" "$D.mislukt"
    mv "$D.oud" "$D"
  fi
  systemctl start schaakheld || true
  exit 1
}
trap terug EXIT

stop_alles
mv "$D" "$D.oud"
mv "$D.nieuw" "$D"
systemctl start schaakheld
i=0
until telling=$(curl -fsS -m 2 http://127.0.0.1:9484/metrics 2>/dev/null | grep '^schaakheld_entries{table="accounts"}') && systemctl is-active --quiet schaakheld; do
  i=$((i + 1))
  [ $i -le 10 ] || exit 1
  sleep 1
done
trap - EXIT
rm -rf "$D.oud" "$D.mislukt"
echo "$telling"
REMOTE
