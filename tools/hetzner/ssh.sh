#!/bin/sh
# ssh naar de machine: draait het commando, zonder argumenten een shell.
#
#   tools/hetzner/ssh.sh [COMMANDO...]
set -eu
HIER=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=verbinding.sh
. "$HIER/verbinding.sh"
verbind
ssh_ "$@"
