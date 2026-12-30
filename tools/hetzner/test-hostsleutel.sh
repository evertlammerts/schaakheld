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
for weg in hostsleutel-hmac.sh eerste-start.sh; do
  mkdir -p "$T/half"; rm -f "$T/half"/*
  for b in hostsleutel-hmac.sh eerste-start.sh; do [ $b = $weg ] || cp "$HIER/$b" "$T/half/"; done
  if hostsleutel_gebruikersdata "$GEHEIM" "$T/half" > /dev/null 2>&1; then fout "de gebruikersdata slaagde zonder $weg"; fi
done
[ "$(grep -n '^hostsleutel_eerste_start()' "$T/data.sh" | cut -d: -f1)" -lt "$(grep -n '^\[ -z .*hostsleutel_eerste_start ' "$T/data.sh" | cut -d: -f1)" ] || fout "de functie staat na het blok dat hem gebruikt"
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

# ssh_ zet elke doorgifte uit.
for optie in ForwardAgent=no ForwardX11=no ClearAllForwardings=yes PermitLocalCommand=no; do
  grep -qxF -- "$optie" "$T/ssh.log" || fout "ssh_ gaf $optie niet mee"
done

# Het blok van de eerste start, op tijdelijke paden.
( SCHAAK_GEHEIM=$GEHEIM; hostsleutel_eerste_start "$T/b.pub" "$T/b.hmac" ) || fout "eerste start faalde met een goede sleutel"
gelijk "eerste start schrijft" "$(cat "$T/b.hmac")" "$(hostsleutel_hmac "$GEHEIM" < "$T/b.pub")"
( SCHAAK_GEHEIM=$GEHEIM; hostsleutel_eerste_start "$T/r.pub" "$T/r.hmac" ) 2> "$T/eerste.err" && fout "eerste start slaagde met een rsa-sleutel"
[ ! -e "$T/r.hmac" ] || fout "eerste start schreef een bewijs voor een rsa-sleutel"
[ -s "$T/eerste.err" ] || fout "eerste start meldde niets op de standaardfout"
( unset SCHAAK_GEHEIM; hostsleutel_eerste_start "$T/b.pub" "$T/c.hmac" ) || fout "zonder geheim moet de eerste start niets doen"
[ ! -e "$T/c.hmac" ] || fout "zonder geheim kwam er toch een bewijs"
# Een mislukking mag de rest van een script onder set -eu niet stoppen.
sh -c 'set -eu; . "$1"; SCHAAK_GEHEIM=x; [ -z "${SCHAAK_GEHEIM:-}" ] || hostsleutel_eerste_start "$2" "$3" || true; echo door' sh "$HIER/hostsleutel-hmac.sh" "$T/r.pub" "$T/r2.hmac" 2>/dev/null | grep -qx door || fout "de eerste start stopte het script"
grep -qF 'hostsleutel_eerste_start /etc/ssh/ssh_host_ed25519_key.pub /root/schaak-hostsleutel.hmac' "$HIER/eerste-start.sh" || fout "eerste-start.sh roept het blok niet met de echte paden aan"

# hostsleutel_bevestig met een ssh-stub die een known_hosts-regel schrijft en
# een bewijs geeft. BEWIJZEN: een regel per poging, "-" betekent dat ssh faalt.
cat > "$T/bin/ssh" <<'STUB'
#!/bin/sh
n=$(cat "$TELLER" 2>/dev/null || echo 0)
n=$((n + 1))
echo "$n" > "$TELLER"
printf '%s\n' "$@" > "$SSH_LOG"
bewijs=$(sed -n "${n}p" "$BEWIJZEN")
[ "$bewijs" != "-" ] || exit 255
for a in "$@"; do
  case "$a" in UserKnownHostsFile=*) kh=${a#UserKnownHostsFile=} ;; esac
done
printf '203.0.113.7 %s\n' "$SLEUTEL_REGEL" >> "$kh"
[ "$bewijs" = "LEEG" ] || printf '%s\n' "$bewijs"
STUB
chmod +x "$T/bin/ssh"
SLEUTEL_REGEL=$(awk '{print $1, $2}' "$T/b.pub")
GOED=$(printf '%s\n' "$SLEUTEL_REGEL" | hostsleutel_hmac "$GEHEIM")
FOUT=$(printf '%s\n' "$SLEUTEL_REGEL" | hostsleutel_hmac "$ANDER")
bevestig() {
  # $1: de bewijzen, een per regel
  rm -rf "$T/map"; mkdir "$T/map"; rm -f "$T/teller"
  printf '%s\n' "$1" > "$T/bewijzen"
  env PATH="$T/bin:$PATH" SSH_LOG="$T/ssh.log" TELLER="$T/teller" BEWIJZEN="$T/bewijzen" SLEUTEL_REGEL="$SLEUTEL_REGEL" \
    HOSTSLEUTEL_WACHT=0 HOSTSLEUTEL_POGINGEN="${2:-4}" sh -c '. "$1/hostsleutel-hmac.sh"; hostsleutel_bevestig 203.0.113.7 "$2" "$3"' sh "$HIER" "$GEHEIM" "$T/map" > /dev/null 2> "$T/uit"
}
bevestig "$GOED" || fout "een goed bewijs werd geweigerd: $(cat "$T/uit")"
gelijk "hostsleutel na goed bewijs" "$(cat "$T/map/hostsleutel" 2>/dev/null)" "203.0.113.7 $SLEUTEL_REGEL"
for optie in ForwardAgent=no ForwardX11=no ClearAllForwardings=yes PermitLocalCommand=no StrictHostKeyChecking=accept-new HostKeyAlgorithms=ssh-ed25519; do
  grep -qxF -- "$optie" "$T/ssh.log" || fout "eerste contact gaf $optie niet mee"
done

if bevestig "$FOUT
$FOUT
$FOUT"; then fout "drie foute bewijzen werden geaccepteerd"; fi
[ ! -e "$T/map/hostsleutel" ] || fout "hostsleutel geschreven na drie foute bewijzen"
grep -q "tussen" "$T/uit" || fout "geen melding over iemand ertussen"
gelijk "pogingen bij een fout bewijs" "$(cat "$T/teller")" 3

bevestig "$FOUT
$FOUT
$GOED" || fout "een goed bewijs op de derde poging werd geweigerd: $(cat "$T/uit")"
[ -s "$T/map/hostsleutel" ] || fout "geen hostsleutel na een goed bewijs op de derde poging"

if bevestig "LEEG
LEEG
LEEG"; then fout "een leeg bewijs werd geaccepteerd"; fi
[ ! -e "$T/map/hostsleutel" ] || fout "hostsleutel geschreven bij een leeg bewijs"

# openssl faalt lokaal: een leeg bewijs mag niet gelijk zijn aan een lege lokale HMAC.
mkdir "$T/stuk"
printf '#!/bin/sh\nexit 1\n' > "$T/stuk/openssl"; chmod +x "$T/stuk/openssl"
PATH="$T/stuk:$PATH"
if bevestig "LEEG
LEEG
LEEG"; then fout "een leeg bewijs met falende openssl werd geaccepteerd"; fi
[ ! -e "$T/map/hostsleutel" ] || fout "hostsleutel geschreven bij falende openssl"
if bevestig "$GOED
$GOED
$GOED"; then fout "een bewijs werd geaccepteerd terwijl openssl lokaal faalt"; fi
PATH=${PATH#"$T/stuk:"}

# Zonder bewijs: de poging gaat door tot de grens, en de melding noemt hem.
if bevestig "-
-
-
-" 3; then fout "geen bewijs werd geaccepteerd"; fi
grep -q "na 3 pogingen" "$T/uit" || fout "de melding noemt de grens niet: $(cat "$T/uit")"
bevestig "-
-
$GOED" 5 || fout "een bewijs na twee mislukte verbindingen werd geweigerd"

# Hoofdletters tellen niet als bewijs.
HOOG=$(printf '%s' "$GOED" | tr a-f A-F)
if bevestig "$HOOG
$HOOG
$HOOG"; then fout "een bewijs met hoofdletters werd geaccepteerd"; fi

# Elke ssh, scp en rsync van de kit gaat door ssh_ of is streng; alleen het
# eerste contact in hostsleutel-hmac.sh neemt een sleutel aan. Een aanroep staat
# waar de shell een commando verwacht, ook na een sleutelwoord of toewijzingen.
AANROEP='(^|[|;&({`!]|\$\(|(^|[[:space:]])(then|do|else|exec|command|time|env|nohup|sudo))[[:space:]]*([A-Za-z_][A-Za-z0-9_]*=[^[:space:]]*[[:space:]]+)*(ssh|scp|rsync)([[:space:]]|$)'
while IFS= read -r proef; do
  printf '%s\n' "$proef" | grep -qE "$AANROEP" || fout "de controle mist een aanroep: $proef"
done <<'PROEF'
ssh a
x | ssh b
if x; then ssh c
for i in 1; do ssh d
else ssh e
! ssh f
env A=1 ssh g
command ssh h
A=1 B=2 scp i
v=$(rsync j)
  ssh
PROEF
while IFS= read -r proef; do
  ! printf '%s\n' "$proef" | grep -qE "$AANROEP" || fout "de controle ziet een aanroep die er geen is: $proef"
done <<'PROEF'
systemctl reload ssh
echo "ssh naar de machine lukt niet"
ssh_ true
ssh-keygen -A
apt install curl rsync ca-certificates
PROEF
for f in "$HIER"/*.sh; do
  case "$f" in */test-hostsleutel.sh) continue ;; esac
  ! grep -q 'StrictHostKeyChecking=no' "$f" || fout "$f zet de controle uit"
  sed -e ':a' -e '/\\$/{N;s/\\\n//;ba' -e '}' "$f" | grep -vE '^[[:space:]]*#' \
    | grep -E "$AANROEP" > "$T/aanroepen" || true
  while IFS= read -r regel; do
    case "$regel" in
      *"-o StrictHostKeyChecking=yes"*) ;;
      *StrictHostKeyChecking=accept-new*) case "$f" in */hostsleutel-hmac.sh) ;; *) fout "$f neemt een sleutel aan: $regel" ;; esac ;;
      *) fout "$f: ssh zonder strenge controle: $regel" ;;
    esac
  done < "$T/aanroepen"
done
gelijk "accept-new in het eerste contact" "$(grep -c 'StrictHostKeyChecking=accept-new' "$HIER/hostsleutel-hmac.sh")" "1"

[ "$FOUTEN" = 0 ] || exit 1
echo "hostsleutel-tests ok"
