#!/bin/sh
# Functie voor op-de-machine.sh en test/nginx/run.sh, geen eigen programma.

# token_conf TOKENBESTAND: de map die alleen een verzoek met het metrics-token
# doorlaat, op stdout.
token_conf() {
  tc_token=$(cat "$1") || return 1
  [ -n "$tc_token" ] || return 1
  # shellcheck disable=SC2016
  printf 'map $http_authorization $schaak_metrics_ok {\n    default 0;\n    "Bearer %s" 1;\n}\n' "$tc_token"
}
