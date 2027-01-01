# shellcheck shell=sh
# Het certificaat voor de namen van de machine. op-de-machine.sh leest dit in;
# test/nginx/certificaat.sh test het met nagemaakte opdrachten.

# Een naam wijst naar de machine als al zijn adressen, A en AAAA, van de
# machine zijn: ze heeft geen IPv6, dus een AAAA-record stuurt klanten elders
# heen. De machine kent haar adressen zelf, dus er hoeft niets buiten de deur
# gevraagd te worden.
wijst_hierheen() {
  wh_gevonden=$(getent ahosts "$1" | awk '{print $1}' | sort -u)
  [ -n "$wh_gevonden" ] || return 2
  for wh_a in $wh_gevonden; do
    printf '%s\n' "$2" | grep -qxF "$wh_a" || return 1
  done
}

cert_heeft() {
  openssl x509 -in "$1" -noout -text 2>/dev/null | tr ', ' '\n\n' | grep -qxF "DNS:$2"
}

# certificaat_voor_namen MAP CERT
# Houdt CERT gelijk met de namen in MAP/namen en schrijft in MAP/namen-hier de
# namen die naar de machine wijzen en in CERT staan: die moeten van buiten
# antwoorden. Faalt, na al het werk, als een naam geen adres heeft of niet in
# het certificaat staat, of als het verlopen is; op-de-machine.sh vervangt de
# pagina dan niet, zodat wat al in het certificaat stond, blijft werken.
certificaat_voor_namen() {
  cn_map=$1 cn_cert=$2 cn_alle=1 cn_goed="" cn_mis=0
  : > "$cn_map/namen-hier"
  if [ ! -s "$cn_map/namen" ]; then
    echo "geen namen: nginx gebruikt het zelfondertekende certificaat" >&2
    return 0
  fi
  cn_eigen=$(ip -o addr show scope global | awk '{print $4}' | sed 's|/.*||')
  while read -r cn_naam; do
    [ -n "$cn_naam" ] || continue
    cn_uit=0
    wijst_hierheen "$cn_naam" "$cn_eigen" || cn_uit=$?
    case $cn_uit in
      0) cn_goed="$cn_goed $cn_naam" ;;
      1)
        cn_alle=0
        echo "naam $cn_naam wijst niet alleen naar deze machine (A en AAAA tellen); het certificaat blijft zoals het is" >&2 ;;
      *)
        cn_alle=0 cn_mis=1
        echo "naam $cn_naam heeft geen adres: de DNS-opvraag gaf niets; het certificaat blijft zoals het is" >&2 ;;
    esac
  done < "$cn_map/namen"

  # certbot alleen als elke naam hier wijst: een DNS-storing van een uur mag een
  # naam niet uit het certificaat halen.
  if [ $cn_alle = 1 ]; then
    # shellcheck disable=SC2086
    cn_nu=$(printf '%s\n' $cn_goed | sort | tr '\n' ' ')
    cn_eerder=$(cat "$cn_map/cert-namen" 2>/dev/null || true)
    if [ "$cn_nu" != "$cn_eerder" ] || [ ! -f "$cn_cert" ]; then
      set --
      for cn_n in $cn_goed; do set -- "$@" -d "$cn_n"; done
      if certbot certonly --webroot -w /var/www/acme --cert-name schaak \
        --register-unsafely-without-email --agree-tos -n --expand "$@"; then
        printf '%s\n' "$cn_nu" > "$cn_map/cert-namen"
        if ! { schrijf_cert && nginx -t && systemctl reload nginx; }; then
          cn_mis=1
          echo "nginx neemt het nieuwe certificaat niet over" >&2
        fi
      else
        cn_mis=1
        echo "certbot kreeg geen certificaat; het vorige blijft" >&2
      fi
    fi
  fi

  if [ -f "$cn_cert" ] && ! openssl x509 -in "$cn_cert" -noout -checkend 0 >/dev/null; then
    echo "het certificaat is verlopen: geen naam werkt; kijk naar certbot.timer" >&2
    return 1
  fi

  while read -r cn_naam; do
    [ -n "$cn_naam" ] || continue
    if ! cert_heeft "$cn_cert" "$cn_naam"; then
      cn_mis=1
      echo "naam $cn_naam staat niet in het certificaat: https://$cn_naam werkt nog niet" >&2
      continue
    fi
    case " $cn_goed " in *" $cn_naam "*) echo "$cn_naam" >> "$cn_map/namen-hier" ;; esac
  done < "$cn_map/namen"
  return $cn_mis
}
