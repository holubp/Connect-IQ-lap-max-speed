# Lap Max Speed

Compare your fastest speed and your best sustained speed with the previous
lap. Add [Lap Max Speed](https://apps.garmin.com/apps/c92c736f-f2c6-4b93-9770-0a4b67434bdc)
as a Connect IQ data field on an activity screen. For skiing, start a new
lap for each descent if your activity does not do so automatically.

![Lap Max Speed with an eight-second window. The current lap on the left peaked at 46.3 and averaged 45.2 over its fastest window. The previous lap on the right peaked at 50.1 and averaged 48.7 over its fastest window.](docs/connect-iq-store/LapMaxSpeed-hero-1440x720.png)

## Reading the field

| On the watch | Current lap, left | Previous lap, right |
| --- | ---: | ---: |
| Top row · highest speed reading | 46.3 | 50.1 |
| Bottom row · best rolling average | 45.2 | 48.7 |

The **8s** between the lower numbers is the averaging period in this example.
The bottom row keeps the best full window seen in the lap, even after you
slow down. A dash means a value is still unavailable. Narrow fields can hide
the previous lap or the period. Choose a wide field to see all five values.

## Setting the averaging period

The default is **10 seconds**. To match the example, enter **8** under
**Maxspeed averaging period in seconds**, save and sync the watch.

- In [Garmin Connect](https://support.garmin.com/en-US/?faq=SPo0TFvhQO04O36Y5TYRh5),
  go to **More → Garmin Devices → your watch → Activities & Applications →
  Data Fields → LapMaxSpeed → Settings**.
- In the [Connect IQ Store app](https://support.garmin.com/en-US/?faq=TMj0wxIdjh382mBFh5rG46),
  go to **Device → My Data Fields → LapMaxSpeed → Settings**.

<img src="docs/connect-iq-store/LapMaxSpeed-settings.png" width="540" alt="Phone settings showing Maxspeed averaging period in seconds set to 10 and the Save button at the top right.">

### How the averaging window works

The period is 1–120 samples, normally one sample per second. Missing readings,
negative speeds and speeds above 150 m/s (540 km/h) are ignored. This upper
limit rejects extreme sensor spikes while allowing high-speed activities.
Zero is a valid sample. During a pause or a gap in speed data it can take
longer than the displayed period to collect a full window.

A lap clears the window and both current peaks. The session maximum survives
until the activity ends. Simply stopping and restarting the timer retains
the lap. A missing or invalid saved period falls back to 10 samples.

The watch displays km/h or mph according to its settings. The activity FIT
file contains a rolling speed chart and the session’s highest rolling average.
Both are recorded in km/h.

### Known limitations

- On some older fēnix 6X firmware, Backcountry Ski uses the Lap button to
  switch modes without sending a lap event. The field needs that event to
  move the current peaks to the previous lap.
- The fēnix 3 and 3 HR have a 16 KiB data-field memory limit. Peak memory
  on these watches still needs physical testing.

[Report an issue](https://github.com/holubp/Connect-IQ-lap-max-speed/issues).

## What’s new

### 1.5.0

- Improved rolling-average precision on long activities and reduced repeated
  calculation, display formatting and FIT field updates.
- Improved handling of bad readings, saved settings, timer restarts and
  narrow layouts.
- Explicitly included the devices Garmin added to the 1.4.2 store listing.

[Store description, release notes, hero and upload instructions](docs/connect-iq-store/README.md)

### Earlier versions

- **1.4** followed device preferences for km/h or mph.
- **1.3** added activity file recording using FitContributor.
- **1.2** improved the dynamic layout.
- **1.1** fixed reading settings on older devices.
- **1.0** introduced a custom data-field layout.
- **0.7** added an adjustable averaging period.
- **0.5** was the first release.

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
   Manual runs only verify the project. Before publication the workflow
   checks the package checksum and resolves the full `refs/tags/…` reference
   to the verified commit. This works for annotated and lightweight tags.
3. Download the signed `.iq` and its matching `.iq.sha256` from GitHub Releases.
   In a directory with that pair run `sha256sum -c LapMaxSpeed-*.iq.sha256`.
   After testing, upload the unchanged package manually to the existing
   listing using the [Connect IQ Store upload guide](docs/connect-iq-store/README.md).
   The workflow never submits to Garmin or overwrites a GitHub release.

If publication fails after signing, keep the tag in place. Check the approval,
commit and signing result on that exact run. Its `signed-iq` artifact contains
the signed package and checksum for seven days. Before recovering a release,
verify both files, confirm the tag still points to the run's commit and check
that a release does not already exist. Reuse the approved files unchanged.
