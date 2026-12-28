# shellcheck shell=sh
# shellcheck disable=SC2034
# Gedeeld door uitrol.sh, data-overzetten.sh en ssh.sh (met `.` ingelezen):
# zoekt de machine, opent poort 22 voor deze Mac zolang het script loopt en
# sluit hem op elke uitgang weer. Na `verbind WAAROM` bestaat ssh_.
#
#   SCHAAK_DOEL         user@host[:poort] in plaats van de Hetzner-server;
#                       dan blijft de firewall ongemoeid
#   SCHAAK_SSH_OPTIES   extra opties voor ssh
#
# Een script dat zelf wil opruimen zet OPRUIM_EXTRA op een functie.

REGEL=""
POORT=22
OPRUIM_EXTRA=${OPRUIM_EXTRA:-:}

verbinding_opruimen() {
  if [ -n "$REGEL" ]; then
    hcloud firewall delete-rule schaak --direction in --protocol tcp --port 22 \
      --source-ips "$REGEL" >/dev/null 2>&1 || echo "let op: firewallregel voor $REGEL staat er nog; haal hem met de hand weg" >&2
    REGEL=""
  fi
  "$OPRUIM_EXTRA"
}

# SCHAAK_SSH_OPTIES mag meerdere woorden zijn.
# shellcheck disable=SC2086
ssh_() { ssh -4 -p "$POORT" -o BatchMode=yes -o SetEnv=LC_ALL=C -o StrictHostKeyChecking=accept-new ${SCHAAK_SSH_OPTIES:-} "$GEBRUIKER@$HOST" "$@"; }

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
    # Een regel van een eerdere, afgebroken run zou de add-rule laten falen.
    hcloud firewall delete-rule schaak --direction in --protocol tcp --port 22 \
      --source-ips "$mijn_ip/32" >/dev/null 2>&1 || true
    REGEL="$mijn_ip/32"
    hcloud firewall add-rule schaak --direction in --protocol tcp --port 22 \
      --source-ips "$REGEL" --description "$1"
  fi
  SUDO=""
  [ "$GEBRUIKER" = root ] || SUDO=sudo
  i=0
  until ssh_ true 2>/dev/null; do
    i=$((i + 1))
    [ $i -gt 30 ] && { echo "ssh naar $HOST lukt niet" >&2; exit 1; }
    sleep 2
  done
}
