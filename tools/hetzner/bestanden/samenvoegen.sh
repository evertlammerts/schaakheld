#!/bin/sh
# Functie voor op-de-machine.sh en test/nginx/samenvoegen.sh, geen eigen programma.
# Het override-bestand van de bouncer op de machine bevat de sleutel die het
# pakket erin schreef: de regels van de kit komen erbij, de rest blijft. Het
# nieuwe bestand wordt naast het oude gemaakt en pas op zijn plek gezet als alles
# klopt, dus bij een fout blijft het oude zoals het was. Het bestand wordt
# nergens getoond, ook niet in een foutmelding.

# lege regels, commentaar en 'sleutel: waarde'
GELDIGE_REGEL='^$|^#|^[A-Za-z_][A-Za-z0-9_]*: ?[^ ].*$'

# samenvoegen KIT DOEL
samenvoegen() {
  sv_kit=$1
  sv_doel=$2
  if grep -Evq "$GELDIGE_REGEL" "$sv_kit"; then
    echo "samenvoegen: het bestand van de kit heeft een regel die niet 'sleutel: waarde' is" >&2
    return 1
  fi
  if [ -e "$sv_doel" ] && grep -Evq "$GELDIGE_REGEL" "$sv_doel"; then
    echo "samenvoegen: $sv_doel heeft een regel die niet 'sleutel: waarde' is; niets veranderd" >&2
    return 1
  fi
  if ! sv_nieuw=$(umask 077; mktemp "$sv_doel.XXXXXX" 2>/dev/null); then
    echo "samenvoegen: naast $sv_doel is geen bestand te maken; niets veranderd" >&2
    return 1
  fi
  if [ -e "$sv_doel" ]; then
    awk -F: 'NR == FNR { if ($0 != "" && $0 !~ /^#/) kit[$1] = 1; next } !($1 in kit)' "$sv_kit" "$sv_doel" > "$sv_nieuw" || { rm -f "$sv_nieuw"; echo "samenvoegen: awk faalde; niets veranderd" >&2; return 1; }
    cat "$sv_kit" >> "$sv_nieuw" || { rm -f "$sv_nieuw"; echo "samenvoegen: schrijven faalde; niets veranderd" >&2; return 1; }
    sv_oud_sleutel=$(grep '^api_key:' "$sv_doel")
    sv_nieuw_sleutel=$(grep '^api_key:' "$sv_nieuw")
    if [ "$sv_oud_sleutel" != "$sv_nieuw_sleutel" ]; then
      rm -f "$sv_nieuw"
      echo "samenvoegen: de api_key zou veranderen; niets veranderd" >&2
      return 1
    fi
    if cmp -s "$sv_nieuw" "$sv_doel"; then
      rm -f "$sv_nieuw"
      return 0
    fi
  else
    cat "$sv_kit" > "$sv_nieuw" || { rm -f "$sv_nieuw"; echo "samenvoegen: schrijven faalde" >&2; return 1; }
  fi
  mv -f "$sv_nieuw" "$sv_doel" || { rm -f "$sv_nieuw"; echo "samenvoegen: het nieuwe bestand kon niet op zijn plek; niets veranderd" >&2; return 1; }
}
