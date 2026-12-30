#!/bin/sh
# Functie voor op-de-machine.sh en test/nginx/oudelogs.sh, geen eigen programma.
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
