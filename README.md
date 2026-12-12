# Connect-IQ Lap Maximum Speed
Simple Garmin Connect IQ app to enable per-lap maximum speed for Garmin Fenix watches. 

Data field has been primarily motivated by downhill sports, namely downhill/resort skiing. Standard Fenix Ski mode does this partially automatically, but the automated detection of downhill skiing and stopping for uphill chair lifts is not always perfect and in smaller resorts with lower elevation differences one often needs to use other ski modes (such as backcountry or XC skiing) to get meaningful recordings. Then the per-lap maximum speed is not available among standard data fields. 

When writing a custom data field, I took the opportunity to implement also averaging maximum speed over user-definable window, so that one can get more stable readouts of maximum speed. This maximum speed floating average is shown next to the instantaneous maximum speed.

## Description
Current implementation is very minimalistic data field generating 5 numbers:
- maximum speed (typically checked once per second) in the current lap (top left)
- maximum speed over floating window (10s by default) in the current lap (bottom left)
- maximum speed (typically checked once per second) in the previous lap (top right)
- maximum speed over floating window (10s by default) in the previous lap (bottom right)
- length of the floating window (bottom middle, configurable via data field settings)

Narrow fields hide the previous lap or the averaging period when there is
insufficient room. The start message shortens to “ready” on small fields.

### How the averaging window works

The period is 1–120 samples, normally one sample per second. Missing readings,
negative speeds and speeds above 150 m/s (540 km/h) are ignored. This upper
limit rejects extreme sensor spikes while allowing high-speed activities.
Zero is a valid sample. During a pause or a gap in speed data it can take
longer than the displayed period to collect a full window.

A lap clears the window and both current peaks. The session maximum survives
until the activity ends. Simply stopping and restarting the timer retains
the lap. A missing or invalid saved period falls back to 10 samples.

This data field makes for the lack of per-lap maximum speed available among available speed data fields on the Garmin Fenix series. 10s floating averaging window has been added to make for more stable measurements. Since version 1.3, these are stored into the FIT recordings, too.

Known issues: 
- On some older Fenix 6X firmwares, Backcountry skiing app (by Garmin) unfortunately uses Lap key for switching ascent/descent modes and does not generate new lap. Current firmware 20.30 seems to work fine.
- New dynamic layout may run out of memory on Fenix 3/HR devices, which are limited to 16kB. Needs further investigation if we have to disable compatiblity with these.

Other bugs and issues can be reported via GitHub Issues.

## What’s New
1.4:
- support for using km/h or mph based on device settings
1.3:
- recording of maximum speed floating average into the FIT file (needs FITContributor permission)
1.2:
- improved dynamic layout of the data field
1.1:
- fixed correct retrieval of properties on older devices.
1.0:
- transition to full DataField instead of SimpleDataField, allowing better layout of numbers.
0.7:
- support for customizable settings (currently floating window for max speed averaging)
0.5:
- initial version

## Development and verification

Keep the existing application ID, supported devices, minimum API and saved
settings compatible. Add a regression test when changing behaviour. Keep
sampling independent of rendering. A lap resets the averaging window and
both lap peaks, while the session maximum carries over. The display follows
the watch's unit setting. Both FIT fields remain in km/h.

Run these checks at the repository root.

```sh
git diff --check
python3 -B -m unittest discover -s ci -v
python3 -c 'import sys, xml.etree.ElementTree as ET; [ET.parse(p) for p in sys.argv[1:]]' manifest.xml resources*/*/*.xml
node --test tests/*.test.cjs
```

The Python tests check versioning, app identity, package contents, debug maps
and rejection of bad signing inputs. The Node.js tests adapt parts of the
actual Monkey C source to JavaScript and supply synthetic activity and FIT
inputs. The window uses a double-precision running sum and refreshes it
from the buffer every 1,024 accepted samples. A one-sample window uses the
speed directly. The host tests compare every result of a 72-hour replay
against a fresh sum at six window sizes, then check a day of laps and gaps.
They also count buffer reads and redundant display and FIT operations.

The native 120-sample precision test logs elapsed milliseconds and a memory
snapshot for the test program. To check the normal build, use the simulator
profiler and peak memory view with a full 120-sample window. Exercise the
first draw, layout changes, lap, pause, restart and activity reset, especially
on the fēnix 3 and 3 HR. Inspect the FIT chart and session maximum on a real
recording. To measure battery impact, compare repeated equal-duration watch
activities with the same GPS, recording, display and sensor settings.

The [Connect IQ workflow](https://github.com/holubp/Connect-IQ-lap-max-speed/actions/workflows/connect-iq.yml)
runs on pushes, pull requests and manual dispatch. Verification uses a
disposable key to export all manifest targets. It checks the public key,
manifest signature, hardware coverage, settings and crash maps. It runs the
Monkey C window tests on `fenix6s`, `fenix6`, `fenix6xpro` and `fenix7xpro`,
then tries the normal USB build. The smoke check detects early exits and
reported errors. Review the screenshot manually to confirm the data field
actually appeared and its values fit.

Keep the SDK and profile archive checksums in `ci/sdk.sh` up to date when
changing targets. Only the simulator job uses the pinned font data in
`ci/fonts.sh`. Run `ci/export.sh` in a disposable checkout. A version tag
updates both the manifest and the on-screen version in that checkout.

## Testing on a fenix 7X Pro

The USB build targets the fēnix 7X Pro (`fenix7xpro`, part `006-B4376-00`).

1. Download the `fenix7xpro` Actions artifact or the USB files from the same
   [GitHub prerelease](https://github.com/holubp/Connect-IQ-lap-max-speed/releases).
   Run `sha256sum -c SHA256SUMS` alongside the `.prg` and `.prg.debug.xml`.
2. Copy only the `.prg` to `GARMIN/APPS` over USB. Eject the watch and add
   LapMaxSpeed as a Connect IQ data field to an activity screen.
3. Check startup, pause, resume, lap changes and narrow and wide layouts.
   Try metric and statute units. Check the recorded speed chart and session
   maximum in Garmin Connect. Include older low-memory devices when changing
   the layout or averaging buffer.
4. For a crash, save the relevant entries from `GARMIN/APPS/LOGS/CIQ_LOG.YML`
   and `CIQ_LOG.BAK` if present. Share them privately with the watch model,
   firmware, tag or commit, installation method and filename. Remove personal
   data. Keep the matching USB debug XML. For a store build use the hardware
   variant's `debug.xml` from the exact uploaded `.iq`.

## Signing and releases

### One-time developer key upload

First verify that a normal Actions run succeeds. In
[repository environments](https://github.com/holubp/Connect-IQ-lap-max-speed/settings/environments),
check that `garmin-release` requires approval by `holubp` and allows only
tags matching `v*.*.*`. Set the key **only as an environment secret** there,
before requesting the first signed candidate or release.

Use the original unencrypted RSA developer key in DER format for the existing
LapMaxSpeed listing. Keep a separate backup. From a trusted Bash shell with
GitHub CLI authenticated, set `DEVELOPER_KEY` to its path outside the checkout
and run the following. The pipeline sends the encoded value directly to GitHub.

```bash
openssl rsa -inform DER -in "$DEVELOPER_KEY" -check -noout &&
  openssl base64 -A -in "$DEVELOPER_KEY" |
  gh secret set CIQ_DEVELOPER_KEY_BASE64 --env garmin-release --repo holubp/Connect-IQ-lap-max-speed
```

Keep both the DER file and the base64 text out of Git, logs and chat. No
Garmin account password is required.

### Release procedure

1. Check the current store version and choose a new `vMAJOR.MINOR.PATCH`
   tag on a verified commit on `main`. Append `-rc.1`, `-rc.2`, etc. for a
   GitHub prerelease with the USB build, matching symbols and checksums.
   The Garmin version is numeric for both candidates and stable releases.
2. Push the new tag. Review the exact tagged workflow, scripts, source and
   simulator screenshot before approving `garmin-release`. Withhold approval
   if the screenshot is missing, blank or shows an error. Only the signing
   step receives the developer key. Missing or invalid keys fail signing.
   Manual runs only verify the project.
3. Download the signed `.iq` and its matching `.iq.sha256` from GitHub Releases.
   In a directory with that pair run `sha256sum -c LapMaxSpeed-*.iq.sha256`.
   After testing, upload the unchanged package manually to the existing
   listing in the [Garmin developer dashboard](https://apps-developer.garmin.com/developer/dashboard).
   The workflow never submits to Garmin or overwrites a GitHub release.
