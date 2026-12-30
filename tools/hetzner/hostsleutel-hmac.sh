# shellcheck shell=sh
# De functies die maak.sh (op de Mac) en eerste-start.sh (op de machine)
# delen, zodat beide dezelfde waarde rekenen: HMAC-SHA256, met het geheim van
# de eerste start als sleutel, over "ssh-ed25519 <base64>" van de ed25519-
# hostsleutel. Een opmerking of een adres in de regel telt niet mee.

hostsleutel_sleutel() {
  awk '{ for (i = 1; i < NF; i++) if ($i == "ssh-ed25519") { print $i " " $(i + 1); exit } }'
}

# 64 kleine hex tekens, anders niet.
hostsleutel_hex64() {
  case "$1" in
    *[!0-9a-f]* | "") return 1 ;;
  esac
  [ "${#1}" = 64 ]
}

# Leest een regel met de sleutel op de standaardinvoer, geeft 64 hex tekens.
hostsleutel_hmac() {
  hs_regel=$(hostsleutel_sleutel)
  [ -n "$hs_regel" ] || return 1
  hs_uit=$(printf '%s' "$hs_regel" | openssl dgst -sha256 -hmac "$1") || return 1
  hs_uit=${hs_uit##* }
  hostsleutel_hex64 "$hs_uit" || return 1
  printf '%s\n' "$hs_uit"
}

# GEHEIM PUBLIEKE-SLEUTEL UITVOER: schrijft de HMAC root-only naar UITVOER.
hostsleutel_schrijf() {
  (
    umask 077
    hostsleutel_hmac "$1" < "$2" > "$3.nieuw"
  ) || { rm -f "$3.nieuw"; return 1; }
  mv "$3.nieuw" "$3"
}

# PUBLIEKE-SLEUTEL UITVOER, met het geheim in SCHAAK_GEHEIM: het blok van de
# eerste start. Een mislukking gaat naar de standaardfout en laat de rest van
# de eerste start doorlopen; maak.sh meldt dan dat er geen bewijs kwam.
hostsleutel_eerste_start() {
  [ -n "${SCHAAK_GEHEIM:-}" ] || return 0
  if [ -s "$1" ] || ssh-keygen -A; then
    hostsleutel_schrijf "$SCHAAK_GEHEIM" "$1" "$2" || {
      echo "hostsleutel: geen bewijs geschreven naar $2" >&2
      unset SCHAAK_GEHEIM
      return 1
    }
  else
    echo "hostsleutel: ssh-keygen -A mislukte" >&2
    unset SCHAAK_GEHEIM
    return 1
  fi
  unset SCHAAK_GEHEIM
}

# ADRES GEHEIM MAP: wacht tot de machine haar bewijs heeft en vergelijkt het
# met de sleutel die ssh zag; bij een match staat `ADRES ssh-ed25519 AAAA...`
# in MAP/hostsleutel. Elke poging heeft een eigen wegwerpbestand, zodat een
# sleutel van voor de eerste start van cloud-init nergens blijft hangen. Dit
# is de enige plek in de kit die een sleutel zonder controle aanneemt: het
# bewijs komt over dezelfde verbinding, en wie ertussen zit kan niet inloggen
# om het echte te lezen. Zonder bewijs probeert het HOSTSLEUTEL_POGINGEN keer
# (60), elke poging hoogstens ConnectTimeout (10) seconden plus
# HOSTSLEUTEL_WACHT (5); een bewijs dat niet klopt telt drie keer.
hostsleutel_bevestig() {
  hb_adres=$1
  hb_geheim=$2
  hb_map=$3
  hb_zonder=0
  hb_fout=0
  while :; do
    hb_kh=$(mktemp)
    if hb_bewijs=$(ssh -4 -o BatchMode=yes -o ConnectTimeout=10 -o StrictHostKeyChecking=accept-new \
      -o ForwardAgent=no -o ForwardX11=no -o ClearAllForwardings=yes -o PermitLocalCommand=no \
      -o "UserKnownHostsFile=$hb_kh" -o GlobalKnownHostsFile=/dev/null -o HostKeyAlgorithms=ssh-ed25519 \
      "root@$hb_adres" 'cat /root/schaak-hostsleutel.hmac' 2>/dev/null); then
      hb_sleutel=$(hostsleutel_sleutel < "$hb_kh")
      hb_eigen=$(hostsleutel_hmac "$hb_geheim" < "$hb_kh" || true)
      rm -f "$hb_kh"
      if [ -n "$hb_sleutel" ] && hostsleutel_hex64 "$hb_bewijs" && hostsleutel_hex64 "$hb_eigen" && [ "$hb_bewijs" = "$hb_eigen" ]; then
        printf '%s %s\n' "$hb_adres" "$hb_sleutel" > "$hb_map/hostsleutel.nieuw"
        mv "$hb_map/hostsleutel.nieuw" "$hb_map/hostsleutel"
        return 0
      fi
      hb_fout=$((hb_fout + 1))
      if [ $hb_fout -ge 3 ]; then
        echo "het bewijs van de machine klopt drie keer niet met de hostsleutel die ssh zag: iemand kan tussen deze Mac en de machine zitten; hostsleutel is niet geschreven" >&2
        return 1
      fi
      sleep "${HOSTSLEUTEL_WACHT:-5}"
    else
      rm -f "$hb_kh"
      hb_zonder=$((hb_zonder + 1))
      if [ $hb_zonder -ge "${HOSTSLEUTEL_POGINGEN:-60}" ]; then
        echo "de machine op $hb_adres gaf na $hb_zonder pogingen geen bewijs van haar hostsleutel; hostsleutel is niet geschreven" >&2
        return 1
      fi
      sleep "${HOSTSLEUTEL_WACHT:-5}"
    fi
  done
}

# GEHEIM MAP: de gebruikersdata van de eerste start, eerste-start.sh uit MAP
# met het geheim en deze functies ervoor.
hostsleutel_gebruikersdata() {
  printf '#!/bin/sh\nSCHAAK_GEHEIM=%s\n' "$1" &&
    cat "$2/hostsleutel-hmac.sh" &&
    tail -n +2 "$2/eerste-start.sh"
}
