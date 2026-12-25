"""Exercise the host update boundary without Docker, root or a network."""
import json
import os
from pathlib import Path
from io import BytesIO
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "host"))
sys.path.insert(0, str(ROOT / "portal"))
import installer
import manager
import device_profile
import model_packages
import portal_access


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.tmp = Path(folder.name)
        self.image = "example.invalid/team/ai@sha256:" + "a" * 64

    def test_release_pins_the_project_image(self):
        data = dict(build=8, version="0.1.0", digest="sha256:"+"a"*64, notes="First release")
        with patch.object(manager, "urlopen", return_value=BytesIO(json.dumps(data).encode())) as get:
            result = manager.release()
        get.assert_called_once_with(manager.FEED, timeout=25)
        self.assertEqual(result["image"], "ghcr.io/mixtile-rockchip/mixtile-ai-kit@" + data["digest"])
        self.assertEqual(result["version"], "0.1.0")
        for x in (dict(image=self.image), dict(digest="latest"), dict(build=True), dict(version="v1")):
            bad = BytesIO(json.dumps(dict(data, **x)).encode())
            with self.subTest(x=x), patch.object(manager, "urlopen", return_value=bad), self.assertRaises(ValueError):
                manager.release()

    def test_web_cannot_override_the_host(self):
        marker = self.tmp / "request"
        job = dict(action="install", id="b" * 24, build=6)
        with patch.object(manager, "ROOT", self.tmp):
            for invalid in (dict(job, image=self.image), dict(job, feed="file:///etc/passwd"),
                            dict(job, build=True), dict(job, action="exec")):
                marker.write_text(json.dumps(invalid))
                self.assertIsNone(manager.consume(marker))
                self.assertFalse(marker.exists())
            marker.write_text(json.dumps(job))
            self.assertEqual(manager.consume(marker), job)
            self.assertIsNone(manager.consume(marker))

    def test_only_an_owned_container_can_be_replaced(self):
        previous = dict(image=self.image)
        data = self.tmp / "data"
        old = dict(Config=dict(Labels={installer.OWNER: installer.NAME}, Image=self.image),
                   Mounts=[dict(Type="bind", Source=str(data), Destination="/data", RW=True)])
        installer.check_previous(old, previous, data)
        with self.assertRaises(RuntimeError):
            installer.check_previous(old, previous, self.tmp)
        old["Config"]["Labels"].clear()
        with self.assertRaises(RuntimeError):
            installer.check_previous(old, previous, data)

    def test_no_engine_socket_or_limits(self):
        args = installer.command(self.tmp, dict(gid=1000), 8088)
        self.assertIn("--restart=no", args)
        self.assertIn("/sys:/sys:ro", args)
        self.assertIn("/dev:/dev", args)
        self.assertIn("AI_CENTER_HOST=0.0.0.0", args)
        self.assertIn("--network=host", args)
        self.assertNotRegex(" ".join(args), "docker.sock|--memory|--cpus|--pids-limit")

    def test_external_data_drive_survives_updates_and_cannot_fall_back(self):
        args = SimpleNamespace(request=False, data_root=self.tmp, port=None)
        with patch.object(manager, "ROOT", self.tmp):
            cfg = manager.configuration(args)
            (self.tmp / "host.json").write_text(json.dumps(cfg))
            args.request, args.data_root = True, None
            self.assertEqual(manager.configuration(args), cfg)
            args.data_root = Path("/elsewhere")
            with self.assertRaises(ValueError):
                manager.configuration(args)
        with patch.object(Path, "is_mount", return_value=True):
            self.assertIn(f"type=bind,src={self.tmp}/mixtile-ai,dst=/data", installer.command(self.tmp, cfg, 8088))
        with self.assertRaises(RuntimeError):
            installer.data_directory(self.tmp, cfg)
        self.assertEqual(installer.data_directory(self.tmp, {}), self.tmp / "data")

    def test_rk1820_runtime_is_optional_and_smi_can_log(self):
        with patch.object(Path, "glob", return_value=[]), patch.object(installer, "docker") as docker:
            self.assertEqual(installer.card_options(), [])
            docker.assert_not_called()
        with patch.object(Path, "glob", return_value=[Path("/dev/pcie-rkep-test")]), \
                patch.object(installer, "docker", return_value='{"runc":{}}') as docker:
            options = installer.card_options()
            self.assertTrue(any(arg.startswith("/var/log:rw,") for arg in options))
            self.assertNotIn("--runtime=rk1820", options)
            docker.return_value = '{"rk1820":{}}'
            self.assertIn("--runtime=rk1820", installer.card_options())

    def test_web_update_on_both_chips(self):
        html = '<html lang="en"><script defer src="/assets/system-update.js?v=1"></script></html>'
        (self.tmp / "index.html").write_text(html)
        for soc in ["rk3568", "rk3588"]:
            with self.subTest(soc=soc), patch.object(device_profile, "TARGET", soc), \
                    patch.object(device_profile, "has_rk1820", return_value=False):
                self.assertIn("system-update.js", device_profile.render_page(self.tmp, dict(items=[])))

    def test_release_routes_and_ip_addresses(self):
        web = ROOT / "portal/web"
        for soc in ("rk3568", "rk3588"):
            with self.subTest(soc=soc), patch.object(device_profile, "TARGET", soc), \
                    patch.object(device_profile, "has_rk1820", return_value=False):
                page = device_profile.render_page(web, dict(items=[]))
                self.assertIn('id="import-package"', page)
                self.assertIn("Mixtile AI Kit", page)
                self.assertNotIn('id="downloads"', page)
                self.assertEqual("chat-rk1820.js" in page, soc == "rk3588")
        with patch("portal_access.addresses", return_value=[{"nic":"eth0", "ip":"192.0.2.4"}]):
            settings = portal_access.Access(self.tmp, 8088, None).settings(False)
            self.assertEqual(settings["addresses"][0]["ip"], "192.0.2.4")
            self.assertNotIn("mdns", settings)

    def test_raw_chat_import_is_compatible_with_the_local_registry(self):
        from io import BytesIO
        with patch.dict(os.environ, AI_CENTER_DETECTED_SOC="rk3588"):
            root = self.tmp / "packages"
            root.mkdir()
            raw = BytesIO(bytes.fromhex("daeeb336"))
            info = model_packages.install(root, raw, "demo.rkllm")
            self.assertEqual(list(model_packages.chat_models(self.tmp, "RK3588")), [(info, root / "demo")])
            with self.assertRaises(FileExistsError):
                model_packages.install(root, raw, "demo.rkllm")
            self.assertEqual(model_packages.installed(self.tmp), [info])


if __name__ == "__main__":
    unittest.main()
