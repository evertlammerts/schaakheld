# shellcheck shell=sh
# shellcheck disable=SC2034
# Gedeeld door uitrol.sh, data-overzetten.sh en ssh.sh (met `.` ingelezen):
# zoekt de machine en wacht tot ssh antwoordt. Na `verbind` bestaan ssh_, HOST,
# GEBRUIKER en SUDO. Het Hetzner-token is er niet voor nodig: poort 22 staat
# open, alleen voor sleutels, en het adres staat in `adres` naast dit bestand.
# De hostsleutel van de machine staat in `hostsleutel` ernaast (maak.sh schrijft
# hem na een bewijs van de machine); alleen die sleutel wordt vertrouwd.
#
#   SCHAAK_DOEL         user@host[:poort] in plaats van de Hetzner-server
#   SCHAAK_SSH_OPTIES   extra opties voor ssh
#
# Een script dat zelf wil opruimen zet OPRUIM_EXTRA op een functie; die loopt
# op elke uitgang.

POORT=22
KENNIS=""
OPRUIM_EXTRA=${OPRUIM_EXTRA:-:}

verbinding_opruimen() {
  uitkomst=$?
  trap - EXIT
  "$OPRUIM_EXTRA" || true
  exit "$uitkomst"
}

# SCHAAK_SSH_OPTIES mag meerdere woorden zijn. Zijn opties komen na de strenge,
# en ssh houdt de eerste waarde. KENNIS is leeg bij SCHAAK_DOEL: dan geldt de
# known_hosts van de gebruiker.
# shellcheck disable=SC2086
ssh_() {
  ssh -4 -p "$POORT" -o BatchMode=yes -o ConnectTimeout=10 -o SetEnv=LC_ALL=C \
    -o StrictHostKeyChecking=yes \
    -o ForwardAgent=no -o ForwardX11=no -o ClearAllForwardings=yes -o PermitLocalCommand=no \
    ${KENNIS:+-o "UserKnownHostsFile=$KENNIS" -o GlobalKnownHostsFile=/dev/null} \
    ${SCHAAK_SSH_OPTIES:-} "$GEBRUIKER@$HOST" "$@"
}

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
    GEBRUIKER=root
    HOST=$(cat "$HIER/adres" 2>/dev/null || true)
    if ! printf '%s\n' "$HOST" | awk -F. 'NR == 1 && NF == 4 { for (i = 1; i <= 4; i++) if ($i !~ /^[0-9]+$/ || $i > 255) exit 1; goed = 1 } NR > 1 { goed = 0 } END { exit !goed }'; then
      echo "geen IPv4-adres in $HIER/adres: draai maak.sh en commit het bestand" >&2
      exit 1
    fi
    KENNIS="$HIER/hostsleutel"
    if ! awk -v h="$HOST" '$1 == h && $2 == "ssh-ed25519" { goed = 1 } END { exit !goed }' "$KENNIS" 2>/dev/null; then
      echo "geen hostsleutel voor $HOST in $KENNIS: maak.sh schrijft hem na een bewijs van de machine; voor een machine die al draait komt hij uit een sleutel die op een andere manier is gecontroleerd (zie de README)" >&2
      exit 1
    fi
  fi
  SUDO=""
  [ "$GEBRUIKER" = root ] || SUDO=sudo
  i=0
  until fout=$(ssh_ true 2>&1); do
    # Alleen wachten op een machine die nog opstart: een geweigerde sleutel
    # opnieuw proberen laat CrowdSec dit adres blokkeren.
    case "$fout" in
      *"Permission denied"*|*"Host key verification failed"*|*"IDENTIFICATION HAS CHANGED"*)
        echo "ssh naar $HOST geweigerd: $fout" >&2
        exit 1 ;;
    esac
    i=$((i + 1))
    if [ $i -gt 20 ]; then
      echo "ssh naar $HOST lukt niet; laatste melding: $fout" >&2
      exit 1
    fi
    sleep 2
  done
}
