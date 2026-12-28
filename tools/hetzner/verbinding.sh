# shellcheck shell=sh
# shellcheck disable=SC2034
# Gedeeld door uitrol.sh, data-overzetten.sh en ssh.sh (met `.` ingelezen):
# zoekt de machine, opent poort 22 voor deze Mac zolang het script loopt en
# sluit hem op elke uitgang weer. Na `verbind` bestaat ssh_. Er mag maar een
# van deze scripts tegelijk lopen: ze delen de regel.
#
#   SCHAAK_DOEL         user@host[:poort] in plaats van de Hetzner-server;
#                       dan blijft de firewall ongemoeid
#   SCHAAK_SSH_OPTIES   extra opties voor ssh
#
# Een script dat zelf wil opruimen zet OPRUIM_EXTRA op een functie; die loopt
# nog met de poort open.

REGEL=""
POORT=22
# Hcloud zoekt een regel op zijn beschrijving: toevoegen en weghalen moeten
# dezelfde gebruiken, anders blijft poort 22 open.
REGEL_BESCHRIJVING="schaak-ssh-uitrol"
OPRUIM_EXTRA=${OPRUIM_EXTRA:-:}

regel_weg() {
  hcloud firewall delete-rule schaak --direction in --protocol tcp --port 22 \
    --source-ips "$1" --description "$REGEL_BESCHRIJVING"
}

verbinding_opruimen() {
  uitkomst=$?
  trap - EXIT
  "$OPRUIM_EXTRA" || true
  if [ -n "$REGEL" ]; then
    gelukt=0
    for poging in 1 2 3; do
      if regel_weg "$REGEL" >/dev/null; then gelukt=1; break; fi
      sleep 2
    done
    if [ $gelukt = 0 ]; then
      echo "firewallregel voor $REGEL staat er nog; haal hem met de hand weg" >&2
      [ "$uitkomst" -ne 0 ] || uitkomst=1
    fi
  fi
  exit "$uitkomst"
}

# SCHAAK_SSH_OPTIES mag meerdere woorden zijn.
# shellcheck disable=SC2086
ssh_() { ssh -4 -p "$POORT" -o BatchMode=yes -o ConnectTimeout=10 -o SetEnv=LC_ALL=C -o StrictHostKeyChecking=accept-new ${SCHAAK_SSH_OPTIES:-} "$GEBRUIKER@$HOST" "$@"; }

verbind() {
  trap verbinding_opruimen EXIT
  trap 'exit 130' INT TERM
  if [ -n "${SCHAAK_DOEL:-}" ]; then
    GEBRUIKER=${SCHAAK_DOEL%%@*}
    HOST=${SCHAAK_DOEL#*@}
    case "$HOST" in
      *:*) POORT=${HOST##*:}; HOST=${HOST%:*} ;;
    esac
  else
    HCLOUD_TOKEN=$(security find-generic-password -s hcloud-schaakheld -w)
    export HCLOUD_TOKEN
    GEBRUIKER=root
    HOST=$(hcloud server ip schaak)
    mijn_ip=$(curl -4 -fsS https://api.ipify.org)
    # Er draait maar een script tegelijk, dus elke regel met onze beschrijving
    # is van een afgebroken run, ook als hij van een ander adres kwam.
    oud=$(hcloud firewall describe schaak -o format='{{range .Rules}}{{if .Description}}{{.Description}} {{.Port}} {{range .SourceIPs}}{{.}} {{end}}{{"\n"}}{{end}}{{end}}')
    while read -r beschrijving poort bronnen; do
      [ "$beschrijving" = "$REGEL_BESCHRIJVING" ] && [ "$poort" = 22 ] || continue
      for bron in $bronnen; do regel_weg "$bron" >/dev/null; done
    done <<LIJST
$oud
LIJST
    hcloud firewall add-rule schaak --direction in --protocol tcp --port 22 \
      --source-ips "$mijn_ip/32" --description "$REGEL_BESCHRIJVING"
    REGEL="$mijn_ip/32"
  fi
  SUDO=""
  [ "$GEBRUIKER" = root ] || SUDO=sudo
  i=0
  until fout=$(ssh_ true 2>&1); do
    i=$((i + 1))
    if [ $i -gt 20 ]; then
      echo "ssh naar $HOST lukt niet; laatste melding: $fout" >&2
      exit 1
    fi
    sleep 2
  done
}
