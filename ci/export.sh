#!/usr/bin/env bash
# Run in a disposable checkout. A release must never fall back to a test key.
set -euo pipefail
umask 077
mode=${1:?expected check or release}
tag=${2:-}
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
case "$mode" in
  check)
    : "${GITHUB_SHA:?check requires the full commit SHA}"
    openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:4096 2>"$work/keygen.log" |
      openssl pkcs8 -topk8 -nocrypt -outform DER -out "$work/key.der"
    ;;
  release)
    : "${tag:?release requires a version tag}"
    : "${CIQ_DEVELOPER_KEY_BASE64:?Set CIQ_DEVELOPER_KEY_BASE64 in the garmin-release environment}"
    printf '%s' "$CIQ_DEVELOPER_KEY_BASE64" | base64 --decode > "$work/key.der"
    unset CIQ_DEVELOPER_KEY_BASE64
    openssl rsa -passin pass: -inform DER -in "$work/key.der" -check -noout
    ;;
  *) exit 2 ;;
esac
python3 ci/ciq.py --tag "$tag"
openssl pkey -inform DER -in "$work/key.der" -pubout -outform DER -out "$work/public.der"
mkdir -p bin
# -e builds every product and hardware variant from the manifest.
monkeyc -f monkey.jungle -e -r -o bin/LapMaxSpeed.iq -y "$work/key.der"
7z x -bd -y -o"$work/unpacked" bin/LapMaxSpeed.iq > /dev/null
cmp "$work/public.der" "$work/unpacked/dev_key.pub"
openssl dgst -sha256 -keyform DER -verify "$work/public.der" \
  -signature "$work/unpacked/manifest.sig2" "$work/unpacked/manifest.xml"
python3 ci/ciq.py --verify "$work/unpacked"

if [[ "$mode" == release ]]; then
  mkdir dist
  version=${tag#v}
  mv bin/LapMaxSpeed.iq "dist/LapMaxSpeed-$version.iq"
  (cd dist && sha256sum "LapMaxSpeed-$version.iq" > "LapMaxSpeed-$version.iq.sha256")
else
  # The watch receives a normal developer build, never a unit-test executable.
  # Keep the companion map from this exact compiler invocation.
  name="LM${GITHUB_SHA:0:6}"
  name=${name^^}
  [[ "$name" =~ ^LM[0-9A-F]{6}$ ]]
  monkeyc -f monkey.jungle -d fenix7xpro -o "bin/$name.prg" -y "$work/key.der"
  python3 ci/ciq.py --symbols "bin/$name.prg.debug.xml"
  mkdir sideload
  cp "bin/$name.prg" "bin/$name.prg.debug.xml" sideload/
  (cd sideload && sha256sum "$name.prg" "$name.prg.debug.xml" > SHA256SUMS)
  for device in fenix6s fenix6 fenix6xpro fenix7xpro; do
    monkeyc -f monkey.jungle -d "$device" -t -o "bin/$device.prg" -y "$work/key.der"
  done
fi
