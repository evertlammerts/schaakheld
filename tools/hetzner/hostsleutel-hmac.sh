# shellcheck shell=sh
# De functies die maak.sh (op de Mac) en eerste-start.sh (op de machine)
# delen, zodat beide dezelfde waarde rekenen: HMAC-SHA256, met het geheim van
# de eerste start als sleutel, over "ssh-ed25519 <base64>" van de ed25519-
# hostsleutel. Een opmerking of een adres in de regel telt niet mee.

hostsleutel_sleutel() {
  awk '{ for (i = 1; i < NF; i++) if ($i == "ssh-ed25519") { print $i " " $(i + 1); exit } }'
}

# Leest een regel met de sleutel op de standaardinvoer, geeft 64 hex tekens.
hostsleutel_hmac() {
  hs_regel=$(hostsleutel_sleutel)
  [ -n "$hs_regel" ] || return 1
  hs_uit=$(printf '%s' "$hs_regel" | openssl dgst -sha256 -hmac "$1") || return 1
  hs_uit=${hs_uit##* }
  case "$hs_uit" in
    *[!0-9a-f]* | "") return 1 ;;
  esac
  [ "${#hs_uit}" = 64 ] || return 1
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

# GEHEIM MAP: de gebruikersdata van de eerste start, eerste-start.sh uit MAP
# met het geheim en deze functies ervoor.
hostsleutel_gebruikersdata() {
  printf '#!/bin/sh\nSCHAAK_GEHEIM=%s\n' "$1"
  cat "$2/hostsleutel-hmac.sh"
  tail -n +2 "$2/eerste-start.sh"
}
