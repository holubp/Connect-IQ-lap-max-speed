"""Exercise release preparation and export checks without a Garmin SDK or key."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from xml.etree import ElementTree as ET

import ciq


class PackageTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.manifest = self.root / "manifest.xml"
        self.view = self.root / "source/LapMaxSpeedView.mc"
        self.view.parent.mkdir()
        for path in (self.manifest, self.view):
            path.write_bytes(path.relative_to(self.root).read_bytes())
        self.before = (self.manifest.read_bytes(), self.view.read_bytes())

    def test_check_does_not_change_checkout(self):
        version = ciq.prepare(self.root, "")
        self.assertIn(f'appVersion = "{version}"', self.view.read_text())
        self.assertEqual(self.before, (self.manifest.read_bytes(), self.view.read_bytes()))

    def test_manifest_retains_store_migrations(self):
        """Garmin added these models to the live 1.4.2 listing after upload."""
        migrated = {"d2mach1", "fenix7spro", "fenix7pro", "fenix7xpro",
                    "fenix7pronowifi", "fenix7xpronowifi"}
        targets = {p.get("id") for p in ciq.application(self.root).findall(".//{*}product")}
        self.assertEqual(migrated - targets, set())

    def test_tag_changes_only_application_version_and_label(self):
        old = ET.parse(self.manifest).find("{*}application").get("version")
        for tag in ("v6.2.13", "v6.2.13-rc.2"):
            with self.subTest(tag=tag):
                self.assertEqual(ciq.prepare(self.root, tag), "6.2.13")
                self.assertEqual(self.manifest.read_bytes(), self.before[0].replace(
                    f'version="{old}"'.encode(), b'version="6.2.13"'))
                self.assertEqual(self.view.read_bytes(), self.before[1].replace(
                    f'appVersion = "{old}"'.encode(), b'appVersion = "6.2.13"'))

    def test_reject_bad_tags(self):
        for tag in ("v5.5", "1.4.3", "v1.4.3-rc1", "v1.4.3-rc.0", "v01.4.3",
                    "v1.2.3/extra", "v1.2.3\n", "v1.2.3-rc.01"):
            with self.subTest(tag=tag), self.assertRaises(ValueError):
                ciq.prepare(self.root, tag)
        self.assertEqual(self.before, (self.manifest.read_bytes(), self.view.read_bytes()))

    def test_inconsistent_version_does_not_partially_rewrite_manifest(self):
        self.view.write_bytes(self.before[1].replace(b'appVersion = "', b'appVersion = "9'))
        with self.assertRaises(ValueError):
            ciq.prepare(self.root, "v1.4.3")
        self.assertEqual(self.manifest.read_bytes(), self.before[0])

    def test_reject_other_app_or_missing_permission(self):
        for field in (b'f518fcbe', b'LapMaxSpeedApp', b'datafield', b'FitContributor'):
            self.manifest.write_bytes(self.before[0].replace(field, b'wrong'))
            with self.subTest(field=field), self.assertRaises(ValueError):
                ciq.prepare(self.root, "")

    def test_reject_release_without_usb_target(self):
        tree = ET.parse(self.manifest)
        products = tree.find(".//{*}products")
        for device in list(products):
            if device.get("id") == "fenix7xpro":
                products.remove(device)
        tree.write(self.manifest)
        with self.assertRaisesRegex(ValueError, "fenix7xpro"):
            ciq.prepare(self.root, "v1.4.3-rc.1")

    def test_export_requires_all_variants_files_and_crash_maps(self):
        tree = ET.parse(self.manifest)
        products = tree.find(".//{*}products")
        products.clear()
        ET.SubElement(products, "product", id="fenix7xpro")
        tree.write(self.manifest)
        profile = self.root / ".Garmin/ConnectIQ/Devices/fenix7xpro"
        profile.mkdir(parents=True)
        # Synthetic extra variants cover multiple firmware levels for one model.
        parts = ["006-B4376-00", "second"]
        variants = [{"number": parts[0], "connectIQVersion": "1.4.0"},
                    {"number": parts[1], "connectIQVersion": "1.10.0"},
                    {"number": "legacy", "connectIQVersion": "1.3.1"}]
        (profile / "compiler.json").write_text(json.dumps({"partNumbers": variants}))
        out = self.root / "export"
        out.mkdir()
        (out / "app.prg").write_bytes(b"program")
        (out / "settings.json").write_bytes(b"{}")
        (out / "fit.json").write_bytes(b"{}")
        products.clear()
        for part in parts:
            ET.SubElement(products, "product", partNumber=part, sig2="signed",
                          filename="app.prg", settings="settings.json", fitContributions="fit.json")
            (out / part).mkdir()
            debug = ET.Element("debugInfo")
            table = ET.SubElement(debug, "pcToLineNum")
            for name in ("compute", "onUpdate", "onTimerLap"):
                ET.SubElement(table, "entry", pc="100", lineNum="123", symbol=name,
                              filename="/source/LapMaxSpeedView.mc")
            ET.ElementTree(debug).write(out / part / "debug.xml")

        with patch.object(Path, "home", return_value=self.root):
            tree.write(out / "manifest.xml")
            ciq.verify(self.root, out)
            for attr, invalid in (("partNumber", parts[1]), ("partNumber", "unexpected"),
                                  ("sig2", ""), ("filename", "../manifest.xml"),
                                  ("settings", "absent"), ("fitContributions", "absent")):
                original = products[0].get(attr)
                products[0].set(attr, invalid)
                tree.write(out / "manifest.xml")
                with self.subTest(attr=attr, invalid=invalid), self.assertRaises(ValueError):
                    ciq.verify(self.root, out)
                products[0].set(attr, original)
            profiles = profile / "compiler.json"
            profiles.write_text(json.dumps({"partNumbers": [variants[1]]}))
            primary = products[0]
            products.remove(primary)
            tree.write(out / "manifest.xml")
            with self.assertRaisesRegex(ValueError, "006-B4376-00"):
                ciq.verify(self.root, out)
            products.insert(0, primary)
            profiles.write_text(json.dumps({"partNumbers": [variants[2]]}))
            tree.write(out / "manifest.xml")
            with self.assertRaisesRegex(ValueError, "No compatible hardware"):
                ciq.verify(self.root, out)
            profiles.write_text(json.dumps({"partNumbers": variants}))
            removed = products[1]
            products.remove(removed)
            tree.write(out / "manifest.xml")
            with self.assertRaises(ValueError):
                ciq.verify(self.root, out)
            products.append(removed)
            tree.write(out / "manifest.xml")
            table[0].set("pc", "0")
            ET.ElementTree(debug).write(out / parts[0] / "debug.xml")
            with self.assertRaises(ValueError):
                ciq.verify(self.root, out)
