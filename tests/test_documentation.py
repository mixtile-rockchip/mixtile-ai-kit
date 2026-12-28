"""Keep the two portal manuals in sync with the application catalog."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import unittest
from unittest.mock import patch

PORTAL = Path(__file__).resolve().parents[1] / "portal"
sys.path.insert(0, str(PORTAL))
import app_choices
import device_profile
import rk1820_examples

WEB = PORTAL / "web"
DOCS = WEB / "assets/sdk-docs"


class DocumentationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        script = (WEB / "assets/docs-center.js").read_text()
        index = script.split("const articles = [", 1)[1].split("];", 1)[0]
        cls.articles = json.loads("[" + index.rstrip().removesuffix(",") + "]")
        cls.ids = {row[0] for row in cls.articles}

    def test_navigation_and_translations(self):
        self.assertEqual(len(self.ids), len(self.articles))
        for language, column in (("zh", 2), ("en", 3)):
            root = DOCS / language
            self.assertEqual({doc.stem for doc in root.glob("*.md")}, self.ids)
            for row in self.articles:
                with self.subTest(language=language, page=row[0]):
                    text = (root / (row[0] + ".md")).read_text()
                    self.assertEqual(text.splitlines()[0], "# " + row[column])
                    self.assertIn(row[5], self.ids)
                    for link in re.findall(r"\]\(([^)]+)\)", text):
                        if not link.startswith(("https://", "http://")):
                            self.assertIn(link, {name + ".md" for name in self.ids})
                    self.assertNotRegex(text, r"/api/(sdk/release|yolo26/|benchmark/)|#benchmark")

    def test_application_guides(self):
        host = set(device_profile.APP_TASKS)
        host.update(app for package in app_choices.SOURCES for app in package["apps"])
        extra = rk1820_examples.APPS.keys() - set(device_profile.APP_TASKS.values())
        apps = host | {"rk1820-" + task for task in extra}
        targets = [row[6] for row in self.articles if row[6].startswith("#examples/")]
        self.assertCountEqual(targets, ["#examples/" + app for app in apps])
        for lang in ("zh", "en"):
            guide = (DOCS / lang / "hardware.md").read_text()
            self.assertCountEqual(re.findall(r"\((example-[\w-]+)\.md\)", guide),
                                  [row[0] for row in self.articles if row[6].startswith("#examples/")])

    def test_code_samples(self):
        for name in self.ids:
            with self.subTest(page=name):
                docs = [(DOCS / lang / (name + ".md")).read_text() for lang in ("en", "zh")]
                blocks = [re.findall(r"^```(\w+)\n(.*?)^```$", text, re.M | re.S) for text in docs]
                self.assertEqual(blocks[0], blocks[1])
                for text in docs:
                    self.assertEqual(text.count("```"), 2 * len(blocks[0]))
                for language, sample in blocks[0]:
                    if language == "python":
                        compile(sample, name, "exec")
                    elif language == "bash":
                        check = subprocess.run(["bash", "-n"], input=sample, text=True, capture_output=True)
                        self.assertEqual(check.returncode, 0, check.stderr)
                    elif language == "json":
                        json.loads(sample)

    def test_device_context(self):
        caps = {"items": [{"id": "classification", "category": "Vision"}]}
        with patch.dict(os.environ, MIXTILE_VERSION="1.2.3", AI_CENTER_PCIE=""), \
                patch.object(device_profile, "TARGET", "rk3568"):
            page = device_profile.render_page(WEB, caps)
        self.assertIn('data-soc="RK3568"', page)
        self.assertIn('data-kit-version="1.2.3"', page)
        self.assertIn('data-apps="classification"', page)
        self.assertIn('/assets/docs-center.js?v=1.2.3', page)
