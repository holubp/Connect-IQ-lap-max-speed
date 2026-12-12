#!/usr/bin/env bash
# Install only in a disposable Linux runner. No Garmin credentials are needed.
set -euo pipefail
: "${RUNNER_TEMP:?}" "${GITHUB_PATH:?}"
sdk="$RUNNER_TEMP/ciq"
profiles="$HOME/.Garmin/ConnectIQ/Devices"
mkdir -p "$sdk" "$profiles"

fetch() {
  local asset="$RUNNER_TEMP/$1"
  curl --proto '=https' --proto-redir '=https' -fsSL --retry 3 --max-time 240 "$2" -o "$asset"
  echo "$3  $asset" | sha256sum --check
}

fetch sdk.zip \
  https://developer.garmin.com/downloads/connect-iq/sdks/connectiq-sdk-lin-9.2.0-2026-06-09-92a1605b2.zip \
  4907d8455b651c5a00a865e364cc4f1921c055b9279c7c8634c7a7a6773b5593
unzip -q "$RUNNER_TEMP/sdk.zip" 'bin/*' 'share/*' -d "$sdk"
echo "$sdk/bin" >> "$GITHUB_PATH"

# Device profiles are data only. Do not execute third-party setup code in the signing job.
fetch devices.tar.gz \
  https://raw.githubusercontent.com/DuckSoft/setup-connectiq-actions/64f7145dcd1087c262d89f5f714fa03af27b3cba/devices.tar.gz \
  329ebb68bf55a07d86cda993a1381b20f7fc786eba059737abbf1d72778d2feb
tar -xzf "$RUNNER_TEMP/devices.tar.gz" -C "$profiles" --no-same-owner
"$sdk/bin/monkeyc" --version
