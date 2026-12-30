#!/bin/sh
# Test van de hostsleutelcontrole van de kit: de HMAC van maak.sh en van
# eerste-start.sh komt uit dezelfde functies, en verbinding.sh vertrouwt
# alleen een sleutel uit `hostsleutel`.
set -eu
HIER=$(cd "$(dirname "$0")" && pwd)
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
FOUTEN=0
fout() { echo "FAIL $1" >&2; FOUTEN=$((FOUTEN + 1)); }
gelijk() { [ "$2" = "$3" ] || fout "$1: '$2' is niet '$3'"; }
verschil() { [ "$2" != "$3" ] || fout "$1: beide '$2'"; }

# shellcheck source=hostsleutel-hmac.sh
. "$HIER/hostsleutel-hmac.sh"

ssh-keygen -q -t ed25519 -N '' -C eerste -f "$T/a"
ssh-keygen -q -t ed25519 -N '' -C tweede -f "$T/b"
ssh-keygen -q -t rsa -b 2048 -N '' -C rsa -f "$T/r"
GEHEIM=$(printf 'a%.0s' 1 2 3 4 5 6 7 8)
ANDER=$(printf 'b%.0s' 1 2 3 4 5 6 7 8)

# De machine schrijft, maak.sh leest uit een known_hosts-regel met een ander
# adres en een andere opmerking.
hostsleutel_schrijf "$GEHEIM" "$T/a.pub" "$T/a.hmac" || fout "schrijf gaf een fout"
machine=$(cat "$T/a.hmac")
[ -n "$(find "$T/a.hmac" -perm 600)" ] || fout "de rechten van het bewijs zijn niet 0600"
[ ! -e "$T/a.hmac.nieuw" ] || fout "tijdelijk bestand blijft staan"
printf '%s\n' "203.0.113.7 $(awk '{print $1, $2}' "$T/a.pub") andere opmerking" > "$T/kh"
gelijk "maak en machine" "$(hostsleutel_hmac "$GEHEIM" < "$T/kh")" "$machine"
[ "${#machine}" = 64 ] || fout "geen 64 hex tekens: $machine"

verschil "andere sleutel" "$(awk '{print $1, $2}' "$T/b.pub" | hostsleutel_hmac "$GEHEIM")" "$machine"
verschil "ander geheim" "$(hostsleutel_hmac "$ANDER" < "$T/kh")" "$machine"

ssh-keygen -q -c -C "iets heel anders" -f "$T/a" >/dev/null 2>&1
gelijk "opmerking telt niet" "$(hostsleutel_hmac "$GEHEIM" < "$T/a.pub")" "$machine"

# Een gehashte known_hosts-regel (HashKnownHosts) geeft dezelfde waarde.
printf '203.0.113.7 %s\n' "$(awk '{print $1, $2}' "$T/a.pub")" > "$T/kh2"
ssh-keygen -q -H -f "$T/kh2" >/dev/null 2>&1
rm -f "$T/kh2.old"
grep -q '^|1|' "$T/kh2" || fout "known_hosts niet gehasht"
gelijk "gehasht adres" "$(hostsleutel_hmac "$GEHEIM" < "$T/kh2")" "$machine"

if hostsleutel_hmac "$GEHEIM" < "$T/r.pub" > "$T/geen"; then fout "een rsa-sleutel gaf een HMAC"; fi
[ ! -s "$T/geen" ] || fout "een rsa-sleutel gaf uitvoer"

# De gebruikersdata is een geldig script waarin het geheim en de functies
# staan voor het blok van eerste-start.sh dat ze gebruikt.
hostsleutel_gebruikersdata "$GEHEIM" "$HIER" > "$T/data.sh"
sh -n "$T/data.sh" || fout "de gebruikersdata is geen geldig script"
gelijk "eerste regel" "$(sed -n 1p "$T/data.sh")" "#!/bin/sh"
gelijk "geheim" "$(sed -n 2p "$T/data.sh")" "SCHAAK_GEHEIM=$GEHEIM"
[ "$(grep -n '^hostsleutel_schrijf()' "$T/data.sh" | cut -d: -f1)" -lt "$(grep -n '^  hostsleutel_schrijf ' "$T/data.sh" | cut -d: -f1)" ] || fout "de functie staat na het blok dat hem gebruikt"
! grep -q "$GEHEIM" "$HIER/eerste-start.sh" || fout "het geheim staat in eerste-start.sh"

# verbinding.sh: aanroepen met ssh als stub, in een eigen kopie van de map.
mkdir "$T/bin" "$T/kit"
cat > "$T/bin/ssh" <<'STUB'
#!/bin/sh
printf '%s\n' "$@" > "$SSH_LOG"
STUB
chmod +x "$T/bin/ssh"
printf '203.0.113.7\n' > "$T/kit/adres"
verbind_uit() {
  rm -f "$T/ssh.log"
  env PATH="$T/bin:$PATH" SSH_LOG="$T/ssh.log" HIER="$T/kit" sh -c '. "$1/verbinding.sh"; verbind' sh "$HIER" > "$T/uit" 2>&1
}

if verbind_uit; then fout "verbind slaagde zonder hostsleutel"; fi
[ ! -e "$T/ssh.log" ] || fout "ssh liep zonder hostsleutel"
grep -q hostsleutel "$T/uit" || fout "de melding noemt hostsleutel niet: $(cat "$T/uit")"

printf '198.51.100.9 %s\n' "$(awk '{print $1, $2}' "$T/a.pub")" > "$T/kit/hostsleutel"
if verbind_uit; then fout "verbind slaagde met een hostsleutel voor een ander adres"; fi
[ ! -e "$T/ssh.log" ] || fout "ssh liep zonder regel voor het adres"

printf '203.0.113.7 %s\n' "$(awk '{print $1, $2}' "$T/a.pub")" > "$T/kit/hostsleutel"
verbind_uit || fout "verbind faalde met een goede hostsleutel: $(cat "$T/uit")"
for optie in StrictHostKeyChecking=yes "UserKnownHostsFile=$T/kit/hostsleutel" GlobalKnownHostsFile=/dev/null; do
  grep -qxF -- "-o$optie" "$T/ssh.log" || grep -qxF -- "$optie" "$T/ssh.log" || fout "ssh kreeg $optie niet: $(tr '\n' ' ' < "$T/ssh.log")"
done
! grep -q accept-new "$T/ssh.log" || fout "ssh kreeg accept-new"

rm -f "$T/ssh.log"
env PATH="$T/bin:$PATH" SSH_LOG="$T/ssh.log" HIER="$T/kit" SCHAAK_DOEL=evert@192.0.2.5:2222 sh -c '. "$1/verbinding.sh"; verbind' sh "$HIER" > "$T/uit" 2>&1 || fout "verbind met SCHAAK_DOEL faalde: $(cat "$T/uit")"
grep -qF StrictHostKeyChecking=yes "$T/ssh.log" || fout "SCHAAK_DOEL zonder strikte controle"
! grep -q UserKnownHostsFile "$T/ssh.log" || fout "SCHAAK_DOEL gebruikt niet de known_hosts van de gebruiker"

# Alleen de wachtlus van maak.sh mag een sleutel zonder controle aannemen.
for f in "$HIER"/*.sh; do
  case "$f" in */maak.sh|*/test-hostsleutel.sh) continue ;; esac
  ! grep -q accept-new "$f" || fout "$f gebruikt accept-new"
done

[ "$FOUTEN" = 0 ] || exit 1
echo "hostsleutel-tests ok"
