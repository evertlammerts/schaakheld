#!/bin/sh
# Functies voor op-de-machine.sh en test/nginx/maskeer.sh, geen eigen programma.
# Logs van voor het masker bevatten profielnummers naast adressen; die gaan
# eruit, ook uit de gecomprimeerde, en wat al schoon is blijft ongemoeid.

PROFIEL_VERZOEK='"[A-Z]+ [^"]*([Pp][Rr][Oo][Ff][Ii][Ll][Ee]|%[57]0rofile)[^"]*"'
GEMASKEERD='"[A-Z]+ /v1/profile/-( |/)'

filter_access() {
  sed -E 's@("[A-Z]+ )/+v1/+profile/[^/ ?"]*([^ ?"]*)[^ "]* (HTTP/)@\1/v1/profile/-\2 \3@' |
    awk -v z="$PROFIEL_VERZOEK" -v o="$GEMASKEERD" '!($0 ~ z && $0 !~ o)'
}

filter_error() {
  awk 'tolower($0) !~ /profile|%70rofile|%50rofile/'
}

# 0 als het bestand nog een profielpad bevat dat niet gemaskeerd is
heeft_profielpad() {
  hp_f=$1
  case "$hp_f" in
    */access.log*) hp_schoon=$(mktemp) && filter_access < "$hp_f" > "$hp_schoon" ;;
    *) hp_schoon=$(mktemp) && filter_error < "$hp_f" > "$hp_schoon" ;;
  esac
  if cmp -s "$hp_schoon" "$hp_f"; then hp_uit=1; else hp_uit=0; fi
  rm -f "$hp_schoon"
  return $hp_uit
}

maskeer_bestand() {
  mb_f=$1
  mb_nieuw=$(mktemp) || return 1
  mb_ref=$(mktemp) || return 1
  touch -r "$mb_f" "$mb_ref"
  case "$mb_f" in
    *.gz) gzip -dc "$mb_f" > "$mb_nieuw.oud" || return 1 ;;
    *) cp "$mb_f" "$mb_nieuw.oud" ;;
  esac
  case "$mb_f" in
    */access.log*) filter_access < "$mb_nieuw.oud" > "$mb_nieuw" ;;
    *) filter_error < "$mb_nieuw.oud" > "$mb_nieuw" ;;
  esac
  if ! cmp -s "$mb_nieuw.oud" "$mb_nieuw"; then
    # naar het bestaande bestand schrijven houdt eigenaar en modus
    case "$mb_f" in
      *.gz) gzip -c "$mb_nieuw" > "$mb_nieuw.gz" && cat "$mb_nieuw.gz" > "$mb_f" ;;
      *) cat "$mb_nieuw" > "$mb_f" ;;
    esac
    touch -r "$mb_ref" "$mb_f"
  fi
  rm -f "$mb_nieuw" "$mb_nieuw.oud" "$mb_nieuw.gz" "$mb_ref"
}

# De logs die al geroteerd zijn, ook de gecomprimeerde.
maskeer_logs() {
  for ml_f in "$1"/access.log.* "$1"/error.log.*; do
    [ -f "$ml_f" ] || continue
    maskeer_bestand "$ml_f" || return 1
  done
}
