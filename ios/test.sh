#!/bin/sh
# Bouwt de iOS-app en draait ios/Tests in een eigen, lege simulator die na
# afloop weer weg is. De eerste ronde draait alle tests op build 1; daarna
# komt build 2 eroverheen en moet de voortgang er nog zijn. Dan is de opslag
# van WebKit van de schijf gewist, zoals iOS dat mag doen. Voor de laatste
# ronde staat er alleen nog wat een reservekopie op een nieuwe telefoon zet.
set -e
cd "$(dirname "$0")"

WERK=$(mktemp -d)
SIM=
opruimen() {
  if [ -n "$SIM" ]; then
    xcrun simctl shutdown "$SIM" >/dev/null 2>&1 || true
    xcrun simctl delete "$SIM" || echo "WAARSCHUWING: simulator $SIM staat er nog" >&2
  fi
  rm -rf "$WERK"
}
trap opruimen EXIT
trap 'exit 1' INT TERM

# een toestel met een inkeping, voor de veilige randen
SIM=$(xcrun simctl create "SchaakHeld test" "iPhone 16")

ronde() {
  build=$1; shift
  if ! xcodebuild test -project SchaakHeld.xcodeproj -scheme SchaakHeld \
    -destination "id=$SIM" -derivedDataPath "$WERK/bouw" -parallel-testing-enabled NO \
    -test-timeouts-enabled YES -default-test-execution-time-allowance 60 \
    CURRENT_PROJECT_VERSION="$build" "$@" > "$WERK/log" 2>&1; then
    grep -E "error:|failed|FAILED" "$WERK/log" | sort -u | head -40
    echo "FAIL ios: ronde met build $build (log: hieronder de laatste regels)"
    tail -30 "$WERK/log"
    exit 1
  fi
  grep -E "^Test [Cc]ase .* passed" "$WERK/log" || { echo "FAIL ios: er draaide geen test met build $build"; exit 1; }
}

ronde 1
TEST_RUNNER_NA_UPDATE=1 ronde 2 -only-testing:SchaakHeldTests/UpdateTests/testNaDeUpdate

APP=com.bottledbits.schaakheld
# xcodebuild laat de simulator soms uit staan, en dan is de map niet te vinden
gestopt() {
  xcrun simctl bootstatus "$SIM" -b >/dev/null
  xcrun simctl terminate "$SIM" $APP 2>/dev/null || true
  MAP=$(xcrun simctl get_app_container "$SIM" $APP data)
}

gestopt
[ -d "$MAP/Library/WebKit" ] || { echo "FAIL ios: geen opslag van WebKit gevonden om te wissen"; exit 1; }
rm -r "$MAP/Library/WebKit"
TEST_RUNNER_NA_UPDATE=1 ronde 2 -only-testing:SchaakHeldTests/UpdateTests/testNaDeUpdate

gestopt
find "$MAP" -xattrname com.apple.metadata:com_apple_backup_excludeItem -prune -print > "$WERK/gemerkt"
for deel in Library/WebKit "Library/Application Support/toestel"; do
  grep -q "$deel" "$WERK/gemerkt" || { echo "FAIL ios: $deel gaat mee in een reservekopie"; exit 1; }
done
while read -r pad; do rm -r "$pad"; done < "$WERK/gemerkt"
TEST_RUNNER_NA_RESERVEKOPIE=1 ronde 2 -only-testing:SchaakHeldTests/UpdateTests/testNaEenReservekopie
echo "ios-tests ok"
