#!/bin/sh
# Functies voor op-de-machine.sh en de tests in test/nginx/, geen eigen
# programma: het masker van de nummers in de logs van nginx.
# De nginx-logs van voor het masker bevatten profielnummers naast adressen. Ze
# worden niet doorzocht maar eenmaal per machine weggegooid: de geroteerde
# logs gaan weg, de levende worden op hun plek leeggemaakt (eigenaar en modus
# blijven), en een merk zegt dat het gebeurd is.

# wis_oude_logs LOGMAP MERKMAP
wis_oude_logs() {
  wl_dir=$1
  wl_staat=$2
  if [ -e "$wl_staat/oude-logs-gewist" ]; then
    return 0
  fi
  [ -d "$wl_dir" ] || return 1
  for wl_f in "$wl_dir"/access.log?* "$wl_dir"/error.log?*; do
    [ -e "$wl_f" ] || continue
    rm -f "$wl_f" || return 1
  done
  for wl_f in access.log error.log; do
    if [ -e "$wl_dir/$wl_f" ]; then
      : > "$wl_dir/$wl_f" || return 1
    fi
  done
  mkdir -p "$wl_staat" || return 1
  : > "$wl_staat/oude-logs-gewist"
}

# kijk_masker BASIS LOG: vraagt nginx op BASIS om een willekeurig nummer onder
# elke route met een nummer, en zegt per route op een regel wat er in de
# laatste vijftig regels van LOG niet klopt; zonder uitvoer klopt alles. Het
# default_server-blok antwoordt op elke Host.
kijk_masker() {
  km_basis=$1
  km_log=$2
  for km_route in profile verhuis; do
    km_nummer=$(head -c 8 /dev/urandom | od -An -tx1 | tr -d ' \n')
    curl -s -o /dev/null -k -H 'Host: _' "$km_basis/v1/$km_route/$km_nummer" || true
    sleep 1
    if tail -n 50 "$km_log" | grep -q "$km_nummer"; then
      echo "het toegangslog van nginx bevat een nummer onder /v1/$km_route/"
    elif ! tail -n 50 "$km_log" | grep -q "/v1/$km_route/-"; then
      echo "het toegangslog van nginx heeft het gemaskeerde pad /v1/$km_route/- niet"
    fi
  done
}
