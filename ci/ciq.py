"""Prepare the runner checkout and check the exported LapMaxSpeed store package."""
import argparse
import json
from pathlib import Path
import re
from xml.etree import ElementTree as ET

APP_ID = "f518fcbe70654969a4957da0ce2b14d9"
VERSION = r"(?:0|[1-9][0-9]*)"


def application(root):
    app = ET.parse(root / "manifest.xml").find("{*}application")
    if (app is None or app.get("id", "").replace("-", "") != APP_ID
            or app.get("type") != "datafield" or app.get("entry") != "LapMaxSpeedApp"):
        raise ValueError("Unexpected LapMaxSpeed application identity")
    if app.find(".//{*}uses-permission[@id='FitContributor']") is None:
        raise ValueError("Missing FitContributor permission")
    return app


def prepare(root, tag):
    app = application(root)
    if app.find(".//{*}product[@id='fenix7xpro']") is None:
        raise ValueError("Missing USB target fenix7xpro")
    old = app.get("version", "")
    if not re.fullmatch(rf"{VERSION}\.{VERSION}\.{VERSION}", old):
        raise ValueError("Invalid manifest version")
    if tag and not re.fullmatch(rf"v{VERSION}\.{VERSION}\.{VERSION}(-rc\.[1-9][0-9]*)?", tag):
        raise ValueError("Release tag must be vMAJOR.MINOR.PATCH with an optional -rc.N suffix")
    version = tag[1:].split("-")[0] if tag else old
    edits = []
    for path, template in [(root / "manifest.xml", 'version="{}"'),
                           (root / "source/LapMaxSpeedView.mc", 'appVersion = "{}"')]:
        data = path.read_bytes()
        before = template.format(old).encode()
        if data.count(before) != 1:
            raise ValueError(f"Missing or inconsistent application version in {path}")
        edits.append((path, data.replace(before, template.format(version).encode())))
    if tag:
        for path, data in edits:
            path.write_bytes(data)
    return version


def verify_symbols(path):
    """Require crash locations for the data, display and lap callbacks."""
    required = {("LapMaxSpeedView.mc", name) for name in ("compute", "onUpdate", "onTimerLap")}
    for row in ET.parse(path).findall('./pcToLineNum/entry'):
        if int(row.get('pc', '0')) > 0 and int(row.get('lineNum', '0')) > 0:
            required.discard((Path(row.get('filename', '')).name, row.get('symbol')))
    if required:
        raise ValueError(f"Missing crash symbols in {path} for {sorted(required)}")


def api_level(value):
    if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", value):
        raise ValueError(f"Invalid Connect IQ API level {value!r}")
    return tuple(map(int, value.split(".")))


def verify(root, unpacked):
    source, package = application(root), application(unpacked)
    if source.attrib["version"] != package.attrib["version"]:
        raise ValueError("Wrong package version")
    products = package.findall(".//{*}product")
    if not products or any(not p.get("sig2") for p in products):
        raise ValueError("No signed products in export")
    # Some regional variants of the same model predate the app's API floor.
    minimum = api_level(source.get("minApiLevel", source.get("minSdkVersion", "")))
    expected = set()
    devices = source.findall(".//{*}product")
    for device in devices:
        profile = Path.home() / ".Garmin/ConnectIQ/Devices" / device.attrib["id"] / "compiler.json"
        parts = json.loads(profile.read_text())["partNumbers"]
        compatible = {part["number"] for part in parts
                      if api_level(part["connectIQVersion"]) >= minimum}
        if not compatible:
            raise ValueError(f"No compatible hardware variants in {profile}")
        if device.get("id") == "fenix7xpro" and "006-B4376-00" not in compatible:
            raise ValueError("Missing fēnix 7X Pro hardware variant 006-B4376-00")
        expected.update(compatible)
    if {p.get("partNumber") for p in products} != expected or len(products) != len(expected):
        raise ValueError("Export does not match all manifest devices and hardware variants")
    for product in products:
        verify_symbols(unpacked / product.attrib["partNumber"] / "debug.xml")
        for field in ("filename", "settings", "fitContributions"):
            path = (unpacked / product.get(field, "")).resolve()
            if not path.is_relative_to(unpacked.resolve()) or not path.is_file() or not path.stat().st_size:
                raise ValueError(f"Missing or empty {path}")
    print(f"Checked {len(devices)} devices, {len(expected)} variants, version {package.get('version')}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tag", default="")
    parser.add_argument("--verify", type=Path)
    parser.add_argument("--symbols", type=Path)
    args = parser.parse_args()
    if args.symbols:
        verify_symbols(args.symbols)
    elif args.verify:
        verify(Path.cwd(), args.verify)
    else:
        print(prepare(Path.cwd(), args.tag))
