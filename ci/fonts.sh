#!/usr/bin/env bash
# Use only the static WW fēnix font files from the public tester's font layer.
# Do not run that image or copy its binaries into the simulator.
set -euo pipefail
name=matco/connectiq-tester
digest=5195f0a02282771d093f961de191ec27e89128e439c5afa423f2702fa6e34325
archive="$RUNNER_TEMP/simulator-fonts.tar.gz"
token="$(curl -fsS --retry 3 --max-time 60 "https://ghcr.io/token?scope=repository:$name:pull&service=ghcr.io" | jq -er .token)"
curl -fsSL --proto '=https' --proto-redir '=https' --retry 3 --max-time 180 \
  -H "Authorization: Bearer $token" -o "$archive" "https://ghcr.io/v2/$name/blobs/sha256:$digest"
echo "$digest  $archive" | sha256sum --check
root="$HOME/.Garmin/ConnectIQ"
mkdir -p "$root/Fonts"
# The 7X Pro shares some fonts with the 6 and 6X. Read all four profiles.
jq -r '.fonts[] | select(.fontSet=="ww") | .fonts[].filename | select(startswith("FNT_FENIX6"))' \
  "$root"/Devices/{fenix6s,fenix6,fenix6xpro,fenix7xpro}/simulator.json \
  | sort -u > "$RUNNER_TEMP/simulator-fonts.txt"
files=()
while IFS= read -r font; do
  [[ "$font" =~ ^FNT_FENIX6[A-Z0-9_]+$ ]]
  files+=("root/.Garmin/ConnectIQ/Fonts/$font.cft")
done < "$RUNNER_TEMP/simulator-fonts.txt"
(( ${#files[@]} > 0 ))
tar -xzf "$archive" --no-same-owner --strip-components=3 -C "$root" "${files[@]}"
for path in "${files[@]}"; do
  test -s "$root/Fonts/${path##*/}"
done
echo "Installed ${#files[@]} simulator fonts"
