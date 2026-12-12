# Update Lap Max Speed in the Connect IQ Store

Use **Upload New Version** on the [existing listing](https://apps.garmin.com/apps/c92c736f-f2c6-4b93-9770-0a4b67434bdc)
in the [Garmin developer dashboard](https://apps-developer.garmin.com/developer/dashboard).
This is a manual store update. The GitHub workflow publishes the signed download on GitHub.

## Prepare the files before publishing

| Dashboard field | Value for this release |
| --- | --- |
| Existing app | Lap Max Speed and Floating Average of Max Speed |
| Type and language | Data Field, English |
| App version | `1.5.0` |
| App file | `LapMaxSpeed-1.5.0.iq` from [the stable release](https://github.com/holubp/Connect-IQ-lap-max-speed/releases/tag/v1.5.0) |
| Description | Copy the plain text in [description.txt](description.txt) |
| What’s New | Copy [whats-new.txt](whats-new.txt) |
| Hero image | [LapMaxSpeed-hero-1440x720.png](LapMaxSpeed-hero-1440x720.png) |
| Optional gallery image | [Phone settings, default 10 seconds](LapMaxSpeed-settings.png) |
| Website | https://github.com/holubp/Connect-IQ-lap-max-speed |
| Permission | Keep `FitContributor` for the two metric fields in the activity file |

1. Download the signed `.iq` and `.iq.sha256` together from the same
   release. In their directory, run the following check
   and continue only if it reports `OK`.

   ```sh
   sha256sum -c LapMaxSpeed-1.5.0.iq.sha256
   ```

2. Check the listing under **Edit App Details**. The public listing ID is
   `c92c736f-f2c6-4b93-9770-0a4b67434bdc`. Its manifest App ID is
   `f518fcbe-7065-4969-a495-7da0ce2b14d9`. Confirm that the published
   version is older than 1.5.0 and there is no conflicting submission.
   Keep the existing app name, icon, support contact and distribution settings.
3. Save a copy of the current text and images before replacing them. Have the
   new English text and hero ready. A publish action may make the binary
   available before you finish the separate listing edits.

## Upload and review

1. Select **Upload New Version**. Upload only the unchanged signed `.iq`.
   Enter `1.5.0` if asked for an external version. The `.prg` is a USB
   test build, and the XML and checksum files stay with the developer.
   Never upload a signing key. If the dashboard rejects the key or app ID,
   stop and check the package against the original listing.
2. Check the device list before confirming publication. The 1.4.2 listing
   included 70 hardware variants, including D2 Mach 1, fēnix 7S Pro,
   7 Pro and 7X Pro and the two Pro variants without Wi-Fi. Check for any
   removed device even if the total has increased. The SDK groups these
   variants into 33 build targets.
3. In the English listing details, apply the description and release notes
   above. Save the PNG in the **Hero Image** slot. It follows
   [Garmin’s 1440 × 720 specification](https://developer.garmin.com/brand-guidelines/connect-iq/).
   The annotated example uses an 8-second window. New installations default to 10.
   Keep the existing watch screenshots first in the gallery. If the dashboard
   has room, add the cropped phone settings screenshot after them. It shows
   where to enter the period and save it. The older
   [watch examples](../../connect-iq-export/) are references. The portrait
   `hero.jpg` there depicts a previous layout.
4. Review the dashboard preview and the final publish action. Save the
   submission status and time. After approval, open the public listing and
   check the version, compatibility, text and artwork. Update an existing
   installation, sync the watch, and confirm the saved period, both lap
   columns, pause and resume, and FIT recording on a short activity.

Keep the exact signed package, its checksum and the Git tag together. For a
store crash, use the matching part number’s `debug.xml` inside that package.
The [USB diagnostic procedure](../../README.md#testing-on-a-fenix-7x-pro)
uses a different map.
