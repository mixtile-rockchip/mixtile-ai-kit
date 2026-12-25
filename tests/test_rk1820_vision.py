"""Exercise application discovery, placement and normalized grounding results."""
from dataclasses import dataclass
from pathlib import Path
import json
import tempfile
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "portal"))
from device_profile import group_applications
from rk1820_vision import boxes, extend_catalog, select_video


@dataclass(frozen=True)
class Model:
    name: str
    counts: tuple = (1,)


class VisionTests(unittest.TestCase):
    def test_installed_apps_merge_without_duplicating_host_entries(self):
        host = [dict(id=name, title=name, action="Run", description="", mode="download")
                for name in ("video", "pose", "grounding")]
        self.assertEqual(extend_catalog(host, [], {}), [])
        apps = [dict(task="pose", choices=["YOLO26s-Pose"])]
        installed = {"YOLOv5s", "Qwen3-VL-2B-Instruct", "SmolVLM-500M-Instruct"}
        catalog = group_applications(host, extend_catalog(host, apps, installed))
        self.assertEqual(len(catalog), 3)
        for row, expected in zip(catalog, ("YOLOv5s", "YOLO26s-Pose", "Qwen3-VL-2B-Instruct")):
            self.assertEqual(row["targets"]["rk3588"]["mode"], "download")
            other = row["targets"]["rk1820"]
            self.assertEqual(other["choices"], [expected])
            if row["id"] == "pose":
                self.assertIn("RTSP", other["rtsp"])

    def test_video_model_and_placement(self):
        name = "YOLOv5s"
        request = dict(model=name, cards=2)
        models = SimpleNamespace(installed=lambda: {name: Model(name)})
        with patch.dict(sys.modules, rk1820_models=models):
            model, cards, devices = select_video("video", request, ("a", None, "c", None))
            self.assertEqual((model.counts, cards, devices), ((1, 2), 2, []))
            with self.assertRaises(ValueError):
                select_video("video", request, (None, "b"))
            with self.assertRaises(ValueError):
                select_video("pose", dict(model=name), ("a",))
            with self.assertRaises(ValueError):
                select_video("video", dict(model="YOLOv6s"), ("a",))

    def test_grounding_distinguishes_no_match_from_invalid_coordinates(self):
        result = '[{"bbox_2d":[306,45,666,775],"label":"coffee cup"}]'
        self.assertEqual(boxes("```json\n" + result + "\n```"), [[306, 45, 666, 775]])
        self.assertEqual(boxes("[]"), [])
        for raw in ("No object", "[{}]", '{"bbox_2d":[120,0,40,80]}',
                    '{"bbox_2d":[0,0,1001,1000]}', '{"bbox_2d":[false,0,10,10]}'):
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                boxes(raw)

    def test_downloaded_vlm_uses_shared_weights_and_card_specific_graphs(self):
        import rk1820_models as models
        name = "Qwen3-VL-2B-Instruct"
        with tempfile.TemporaryDirectory() as tmp, patch.object(models, "TOOLS", Path(tmp)), \
                patch.dict("os.environ", AI_CENTER_ROOT=tmp):
            root = Path(tmp) / "rk1820/Qwen3-VL-2B"
            single = root / "single-card"
            single.mkdir(parents=True)
            (Path(tmp) / "bin").mkdir()
            (Path(tmp) / "bin/vision-pair").write_bytes(b"x")
            for suffix in ("_seg0.weight", "_seg1.weight", ".tokenizer.gguf", ".embed.bin"):
                (root / (name + suffix)).write_bytes(b"x")
            for folder, count in ((root, 2), (single, 1)):
                for segment in ("_seg0.rknn", "_seg1.rknn"):
                    (folder / (name + segment)).write_bytes(b"x")
                meta = dict(model=name, native_context_tokens=262144, compiled_context_tokens=count * 16384,
                            verified_context_tokens=count * 8192, verified_cards=[count])
                (folder / "context.json").write_text(json.dumps(meta))
            self.assertFalse(list(models.segment_packages(name)))
            (root / ".complete").write_text("version")
            self.assertEqual(list(models.segment_packages(name)), [(16384, root, (2,)), (8192, single, (1,))])
            model = models.Model(name, "vision", (1,), single, "segments")
            args = models.chat_command(model, ["card"])
            self.assertEqual(args[args.index("--model") + 1], single / (name + "_seg0.rknn"))
            self.assertEqual(args[args.index("--weight") + 1], str(root / (name + "_seg0.weight")))
            self.assertTrue(model.encoder.is_file())
            (root / (name + "_seg0.weight")).unlink()
            self.assertFalse(list(models.segment_packages(name)))
