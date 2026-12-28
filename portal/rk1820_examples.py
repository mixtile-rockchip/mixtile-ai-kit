"""End-to-end RK1820 applications, including single-card Model Zoo runners."""
import base64
import math
import os
import re
import struct
import subprocess
import wave
from pathlib import Path

if __package__:
    from . import rk1820_models as models
else:
    import rk1820_models as models

# id, group, title, summary, cover, action
APPS = {
    "classify": ("Vision", "Image classification", "Compare the top five ImageNet labels for a photo.", "chelsea.jpg", "Classify"),
    "detect": ("Vision", "Object detection", "Identify objects and see their bounding boxes.", "bus.jpg", "Detect"),
    "segment": ("Vision", "Instance segmentation", "Separate objects with colored masks.", "bus.jpg", "Segment"),
    "pose": ("Vision", "Pose estimation", "Mark people and their keypoints in a photo.", "bus.jpg", "Estimate poses"),
    "vision": ("Vision", "Image question answering", "Ask a question about a sample or your own picture.", "coffee.jpg", "Ask"),
    "ocr": ("Vision", "Document OCR", "Read printed text from a document or screenshot.", "ocr-sample.png", "Read text"),
    "asr": ("Audio", "Speech recognition", "Transcribe a short clip in offline or streaming mode.", "asr", "Transcribe"),
    "translate": ("Language", "Translation", "Translate a short message into another language.", "translate", "Translate"),
    "embedding": ("Language", "Smart search", "Rank passages by meaning or use GME to search photos.", "embedding", "Search"),
    "rerank": ("Language", "Text reranking", "Score how well a passage answers a query.", "rerank", "Score passage"),
    "intent": ("Language", "Text classification", "Route a support request by topic.", "embedding", "Classify"),
}
PHOTO = {task for task, spec in APPS.items() if spec[0] == "Vision"}
VISION_MODELS = {
    "MobileNetV2": ("classify", "mobilenet_v2"),
    "MobileNetV1": ("classify", "mobilenet_v2"),
    "YOLO26s": ("detect", "yolo26"),
    "YOLO26s-Pose": ("pose", "yolo26_pose"),
    "YOLO26s-Seg": ("segment", "yolo26_segment"),
    "YOLOv5s": ("detect", "yolov5"), "YOLOv6s": ("detect", "yolov6"), "YOLOv8s": ("detect", "yolov8"),
}
VARIANTS = {
    "resnet50_v2": "resnet", "mobilenet_v2": "mobilenet_v2",
    "yolov5": "yolov5", "yolov6": "yolov6", "yolov8": "yolov8",
}


def vision_graphs(ms):
    """Normalize the original and multi-precision package layouts."""
    for name, (task, binary) in VISION_MODELS.items():
        size = "224x224" if task == "classify" else "640x640"
        folder = models.downloaded(ms / f"{name}-{size}-w8a8-1")
        yield name, task, binary, folder / (name + ".rknn")
    for precision in ("i8", "fp16"):
        for name, binary in VARIANTS.items():
            group, task = ("yolo", "detect") if name.startswith("yolo") else ("cnn", "classify")
            folder = models.downloaded(models.MODELS / "lenovo/v1.2.0" / group / name)
            sub = "int8" if precision == "i8" and (folder/"int8").is_dir() else precision
            graph = folder / sub / (name + ".rknn")
            yield name + " · " + precision.upper(), task, binary, graph


def labels(folder, task):
    name = "synset.txt" if task == "classify" else "coco_80_labels_list.txt"
    return models.companion(folder, models.TOOLS / "apps" / name)


LANGUAGE_MODELS = {
    "Qwen3-Embedding-0.6B": ("embedding", "Qwen3_Embedding"),
    "Qwen3-Reranker-0.6B": ("rerank", "Qwen3_Reranker"),
}
GME = "gme-Qwen2-VL-2B-Instruct"
SEARCH_MODELS = (GME, "Qwen3-Embedding-0.6B")
GME_PACKAGE = GME + "-448x448-w4a16-w6a16-8-2048"
LAYA = "Laya-w8a16-8-512-normal"


def extra():
    ms = models.MODELS / "modelscope/v1.1.0"
    tools = models.TOOLS / "apps"
    if not tools.is_dir():
        return
    for name, task, binary, graph in vision_graphs(ms):
        pair = models.pair(graph)
        if os.access(tools / binary, os.X_OK) and models.present([labels(graph.parent, task), *pair]):
            yield models.Model(name, task, (1,), graph.parent, "sample", (tools / binary, *pair))
    for name, (task, binary) in LANGUAGE_MODELS.items():
        root = models.downloaded(ms / (name + "-w4a16-8-2048"))
        graph = next(root.glob("*.rknn"), None)
        if not graph:
            continue
        args = (tools / binary, *models.pair(graph), graph.with_suffix(".tokenizer.gguf"), graph.with_suffix(".embed.bin"))
        if os.access(args[0], os.X_OK) and models.present(args):
            yield models.Model(name, task, (1,), root, "sample", args)
    root = models.downloaded(ms / GME_PACKAGE)
    files = [root / (GME + suffix) for suffix in ("-vision.rknn", "-vision.weight", "-llm.rknn",
             "-llm.weight", "-llm.tokenizer.gguf", "-llm.embed.bin")]
    if os.access(tools / "gme", os.X_OK) and models.present(files):
        yield models.Model(GME, "embedding", (1,), root, "search")
    laya = models.downloaded(ms / LAYA)
    if not (laya / ".complete").is_file():
        laya = models.TOOLS / "multicard/laya"
    if os.access(tools / "Laya", os.X_OK) and models.present(laya / name for name in (
            "laya.rknn", "laya.weight", "laya.json", "act.bin", "embedding.bin", "tokenizer.json",
            "tokenizer_config.json", "customer_service.json")):
        yield models.Model("Laya", "intent", (1,), models.downloaded(ms / LAYA), "sample",
                           (tools / "Laya", "--model_path", laya, "--task", "customer_service", "--text"))


def downloadable():
    """Only offer package layouts handled by this image's runners."""
    for name, task, _, graph in vision_graphs(models.MODELS / "modelscope/v1.1.0"):
        folder = graph.parent
        if folder.name in ("i8", "int8", "fp16"):
            folder = folder.parent
        yield folder.name, task, name, (1,)
    for name, (task, _) in LANGUAGE_MODELS.items():
        yield name + "-w4a16-8-2048", task, name, (1,)
    if os.access(models.TOOLS / "apps/gme", os.X_OK):
        yield GME_PACKAGE, "embedding", GME, (1,)
    yield LAYA, "intent", "Laya", (1,)
    for package, (task, _) in models.COMPONENTS.items():
        yield package, task, package, (1, 2)
    for package in (*models.MS_CHAT, *models.CHAT):
        name = package.partition("-w4a16")[0]
        yield package, "translate" if name.startswith("HY-MT") else "chat", name, (1,)
    for name, (task, counts) in models.SEGMENTS.items():
        if task == "chat" or name.startswith("Qwen3-VL-"):
            yield name.removesuffix("-Instruct"), "chat", name, counts


def catalog(host, packages, installed, card_count):
    """Combine installed runners and compatible complete downloads, one entry per application."""
    from rk1820_vision import MODELS
    groups = {}
    ready = set()

    def add(task, name, item):
        if task == "embedding":
            # Legacy segmented models still support single vectors in Quick Test.
            if name not in SEARCH_MODELS:
                return
            item["image_search"] = name == GME
        groups.setdefault(task, {})[item["id"]] = item
        for other in ("video", "grounding"):
            if name in MODELS[other]:
                groups.setdefault(other, {})[item["id"]] = item

    for model in installed.values():
        counts = [n for n in model.counts if n <= card_count]
        if not counts:
            continue
        package = Path(model.public()["catalog_folder"]).name
        ready.add(package)
        add("chat" if model.image_chat else model.task, model.name,
            dict(id=model.name, name=model.name, package=package, cards=counts, vision=model.image_chat))

    index = {p["name"]: p for p in packages if p["platforms"] == ["RK1820"]}
    for package, task, name, plan in downloadable():
        pkg = index.get(package)
        counts = [n for n in plan if n <= card_count]
        if not pkg or package in ready or not counts:
            continue
        sources = [dict(src, size=pkg["size"]) for src in pkg["sources"] if src.get("repo")]
        if sources:
            add(task, name, dict(id=pkg["id"], name=package, package=package, cards=counts,
                                 vision=name.startswith("Qwen3-VL-"), downloads=sources))

    templates = {row["id"]: row for row in host}
    rows = []
    for task in (*APPS, "video", "grounding", "chat"):
        if task not in groups:
            continue
        if task in APPS:
            category, title, description, cover, action = APPS[task]
            row = dict(category=category, title=title, description=description, action=action)
            if task in PHOTO:
                row["sample"] = dict(file=cover, label=title)
            else:
                row["art"] = cover
        else:
            row = {k: v for k, v in templates.get(task, {}).items()
                   if k in ("category", "title", "description", "action", "rtsp", "sample")}
            if not row:
                continue
        if task == "pose":
            row["rtsp"] = "One RTSP video input"
        items = sorted(groups[task].values(), key=lambda m: (
            "downloads" in m, not m.get("image_search"), min(m["cards"]), not m["name"].startswith(models.DEFAULT), m["name"]))
        choices = [m["name"] for m in items if "downloads" not in m]
        row.update(id="rk1820-" + task, task=task, models=items, selected=items[0]["id"], choices=choices,
                   state="installed" if choices else "installable", mode="rk1820" if choices else "download",
                   model="RK1820 · " + (items[0]["name"] if len(items) == 1 else f"{len(items)} models"))
        rows.append(row)
    return rows


def prepare_input(task, encoded, work):
    """Only accept a bounded JPEG or mono 16 kHz PCM from the example form."""
    if not isinstance(encoded, str) or not encoded or len(encoded) > 6 * 1024 * 1024:
        raise ValueError("Invalid input size.")
    raw = base64.b64decode(encoded, validate=True)
    if task == "asr":
        if not 3200 <= len(raw) <= 12 * 32000 or len(raw) % 2:
            raise ValueError("Use 0.1 to 12 seconds of 16 kHz mono audio.")
        with wave.open(str(work / "audio.wav"), "wb") as f:
            f.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
            f.writeframes(raw)
    elif task in PHOTO and raw.startswith(b"\xff\xd8\xff"):
        try:
            subprocess.run(["ffmpeg", "-v", "error", "-threads", "1", "-max_pixels", "4096000",
                            "-f", "mjpeg", "-i", "pipe:0", "-frames:v", "1", "-q:v", "2", work / "photo.jpg"],
                           input=raw, stderr=subprocess.DEVNULL, timeout=12, check=True)
        except subprocess.SubprocessError as error:
            raise ValueError("Could not decode the uploaded photo.") from error
        if not (work / "photo.jpg").is_file():
            raise ValueError("The uploaded photo is empty.")
    else:
        raise ValueError("Unsupported model input.")


def command(m, prompt, photo, work):
    if m.task in PHOTO:
        (work / "model").mkdir()
        label = labels(m.folder, m.task)
        (work / "model" / label.name).symlink_to(label)
        return [*m.args, photo, "0x1"]
    if m.task == "rerank":
        query, _, passage = prompt.partition("\n")
        if not query.strip() or not passage.strip():
            raise ValueError("Enter a query and a passage on separate lines.")
        return [*m.args, "0xff", query, passage]
    if m.task == "embedding":
        return [*m.args, "0xff", prompt]
    return [*m.args, prompt]


def parse(m, output, work):
    if m.task == "embedding":
        data = (work / "output.npy").read_bytes()
        offset = 10 + int.from_bytes(data[8:10], "little")
        if not data.startswith(b"\x93NUMPY\x01") or len(data) - offset != 4096:
            raise ValueError("Unexpected embedding tensor.")
        vector = struct.unpack_from("<1024f", data, offset)
        norm = math.hypot(*vector)
        if not math.isfinite(norm) or norm <= 0:
            raise ValueError("Invalid embedding tensor.")
        return dict(text="1024 dimensions", embedding=[x / norm for x in vector])
    if m.task == "rerank":
        match = re.search(r"Reranker Score: ([\d.]+)", output)
        if match:
            return dict(text=f"Relevance score   {float(match[1]):.5f}")
    if m.task == "intent":
        match = re.search(r"^Result: (.+)", output, re.M)
        if match:
            return dict(text=match[1])
    if m.task == "classify":
        lines = re.findall(r"^\[\d+\] score=([\d.]+) class=(.+)", output, re.M)
        if lines:
            return dict(text="\n".join(f"{float(score):.2%}   {label}" for score, label in lines[:5]))
    if m.task in ("detect", "pose", "segment") and (work / "out.png").is_file():
        lines = re.findall(r"^(.+?) @ \([^)]+\) ([\d.]+)", output, re.M)
        return dict(text="\n".join(f"{name}   {float(score):.1%}" for name, score in lines) or "No detections.",
                    png=base64.b64encode((work / "out.png").read_bytes()).decode("ascii"))
    raise ValueError("The sample did not produce a result.")
