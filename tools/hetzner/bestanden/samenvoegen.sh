#!/bin/sh
# Functie voor op-de-machine.sh en test/nginx/samenvoegen.sh, geen eigen programma.
# Het override-bestand van de bouncer op de machine bevat de sleutel die het
# pakket erin schreef: de regels van de kit komen erbij, de rest blijft. Het
# bestand wordt nergens getoond, ook niet in een foutmelding.

PLATTE_REGEL='^[A-Za-z_][A-Za-z0-9_]*: ?[^ ].*$'

# samenvoegen KIT DOEL
samenvoegen() {
  sv_kit=$1
  sv_doel=$2
  if grep -Evq "$PLATTE_REGEL" "$sv_kit"; then
    echo "samenvoegen: het bestand van de kit heeft een regel die niet 'sleutel: waarde' is" >&2
    return 1
  fi
  if [ ! -e "$sv_doel" ]; then
    (umask 077; cat "$sv_kit" > "$sv_doel")
    return
  fi
  if grep -Evq "$PLATTE_REGEL" "$sv_doel"; then
    echo "samenvoegen: $sv_doel heeft een regel die niet 'sleutel: waarde' is; niets veranderd" >&2
    return 1
  fi
  sv_nieuw=$(mktemp) || return 1
  awk -F: 'NR == FNR { kit[$1] = 1; next } !($1 in kit)' "$sv_kit" "$sv_doel" > "$sv_nieuw"
  cat "$sv_kit" >> "$sv_nieuw"
  if ! cmp -s "$sv_nieuw" "$sv_doel"; then
    # naar het bestaande bestand schrijven houdt eigenaar en modus
    cat "$sv_nieuw" > "$sv_doel"
  fi
  rm -f "$sv_nieuw"
}
