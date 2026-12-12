# LapMaxSpeed contributor guide

This Garmin Connect IQ data field shows peak speed and peak rolling-average
speed for the current and previous laps. Read `README.md` for the display
conventions and known device limitations.

## Code and resources

- `monkey.jungle` points to the generated `manifest.xml`. Use the Monkey C
  extension for manifest changes. Preserve the application ID, API floor (1.4.0),
  product list and `FitContributor` permission unless the task changes them.
- `source/LapMaxSpeedApp.mc` creates `LapMaxSpeedView`. In
  `source/LapMaxSpeedView.mc`, keep sampling in `compute()` and rendering in
  `onUpdate()`. The view can draw before the first sample arrives.
- Keep drawable IDs in `resources/layouts/layouts.xml` aligned with the view
  and the `Background` drawable in `source/LapMaxSpeedBackground.mc`.
- Follow the existing Monkey C style with four-space indentation. Keep
  signing keys outside the checkout and build products under `bin/`.
  The images in `connect-iq-export/` are tracked store assets.

## Behaviour to preserve

- `avgPeriod` defaults to 10 seconds and accepts 1–120 in the settings UI.
  Keep `resources/settings/` and `resources/strings/strings.xml` consistent.
  The window counts accepted samples. An average needs a full window.
- Paused or stopped timers do not collect samples. A lap boundary moves both
  peaks to the previous lap and clears the window and current peaks. The
  session maximum survives the lap change.
- Display speeds in the device's preferred units. Both FIT fields use km/h.
  Keep record field 0 (rolling average) and session field 1 (maximum rolling
  average) aligned with `resources/fitcontributions/fitcontributions.xml`.

## Verification

Add a regression test before changing behaviour. From the repository root run

```sh
git diff --check
python3 -B -m unittest discover -s ci -v
python3 -c 'import sys, xml.etree.ElementTree as ET; [ET.parse(p) for p in sys.argv[1:]]' manifest.xml resources*/*/*.xml
node --test tests/*.test.cjs
```

The host tests adapt selected Monkey C routines for Node.js. Report host
checks, SDK builds, simulator runs and watch testing separately.

With the Connect IQ SDK on `PATH`, the `fenix6pro` device installed and
`DEVELOPER_KEY` set to the path of a local signing key, build and run with
the following commands. Wait for the simulator to open before running `monkeydo`.

```sh
mkdir -p bin
monkeyc -f monkey.jungle -d fenix6pro -o bin/LapMaxSpeed.prg -y "$DEVELOPER_KEY"
connectiq
monkeydo bin/LapMaxSpeed.prg fenix6pro
```

For calculation changes, try a three-sample window with speeds of 3, 2, 1,
then 0 m/s. The rolling average first appears at 7.2 km/h and drops to
3.6 km/h. The displayed peaks stay at 10.8 and 7.2 km/h. Check pause, resume
and a lap change. For layout changes, check wide and obscured fields on light
and dark backgrounds. Watch memory use on the Fenix 3 and 3 HR.

## Build and release safety

- Follow the release steps in `README.md`. Keep the manifest version and
  `appVersion` aligned. `ci/export.sh` rewrites both for tagged builds.
  Use a disposable checkout and keep release credentials out of local tests.
- Run the workflow checks with a temporary key. Keep the real key scoped to
  the approved `garmin-release` signing step. Never print or commit it.
- Preserve the exact companion debug map for each USB binary and the signed
  package for store diagnostics. Store upload is manual.
