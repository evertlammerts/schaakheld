#!/bin/sh
# ssh naar de machine: opent poort 22 voor deze Mac, draait het commando (zonder
# argumenten een shell) en sluit de poort weer.
#
#   tools/hetzner/ssh.sh [COMMANDO...]
set -eu
HIER=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=verbinding.sh
. "$HIER/verbinding.sh"
verbind "ssh"
# Zonder exec, anders loopt de trap niet.
ssh_ "$@"
