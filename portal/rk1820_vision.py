"""Device-specific vision routes backed by installed RKNN3 packages."""
from dataclasses import replace
import json
import re

MODELS = {
    "video": ("YOLOv5s", "YOLOv6s", "YOLOv8s", "YOLO26s"),
    "pose": ("YOLO26s-Pose",),
    "grounding": ("Qwen3-VL-2B-Instruct", "Qwen3-VL-4B-Instruct"),
}


def extend_catalog(rows, apps, installed):
    """Add only the video and localization routes that have compatible weights."""
    host = {row["id"]: row for row in rows}
    for task in ("video", "grounding"):
        choices = [name for name in MODELS[task] if name in installed]
        if not choices or task not in host:
            continue
        row = host[task]
        apps.append(dict(id="rk1820-" + task, task=task, category="Vision", title=row["title"],
                         description=row["description"], action=row["action"], mode="rk1820",
                         state="installed", choices=choices, model="RK1820 · " + choices[0],
                         sample=row.get("sample"), rtsp=row.get("rtsp")))
    for app in apps:
        if app["task"] == "pose" and any(m in MODELS["pose"] for m in app["choices"]):
            app["rtsp"] = "One RTSP video input"
    return apps


def select_video(kind, data, sources):
    import rk1820_models
    name = data.get("model")
    if name not in MODELS[kind]:
        raise ValueError("Select a compatible RK1820 video model.")
    model = rk1820_models.installed().get(name)
    if not model:
        raise ValueError("Download the RK1820 video model first.")
    # Independent streams can be distributed across cards without splitting a graph.
    counts = (1, 2) if sum(s is not None for s in sources) > 1 else (1,)
    devices = data.get("devices") or []
    cards = data.get("cards", "auto")
    if not isinstance(devices, list) or not all(isinstance(d, str) for d in devices):
        raise ValueError("Invalid card selection.")
    if cards != "auto" and (type(cards) is not int or cards not in counts):
        raise ValueError("Select at most one card per input.")
    return replace(model, counts=counts), cards, devices


def boxes(text):
    """Parse Qwen3-VL's normalized coordinates without guessing malformed output."""
    raw = re.sub(r"^\s*```(?:json)?\s*|\s*```\s*$", "", text, flags=re.I)
    items = json.loads(raw)
    if isinstance(items, dict):
        items = [items]
    if not isinstance(items, list):
        raise ValueError()
    results = []
    for item in items:
        coords = item.get("bbox_2d") if isinstance(item, dict) else None
        if not (isinstance(coords, list) and len(coords) == 4 and
                all(type(v) in (float, int) and 0 <= v <= 1000 for v in coords)
                and coords[0] < coords[2] and coords[1] < coords[3]):
            raise ValueError()
        results.append(coords)
    return results


def grounding(handler, send):
    import rk1820_jobs as jobs
    import rk1820_models as models
    try:
        size = int(handler.headers.get("Content-Length", "0"))
        if handler.headers.get_content_type() != "application/json" or not 0 < size <= 6 * 1024**2 + 8192:
            raise ValueError("Expected an image and object description.")
        data = json.loads(handler.rfile.read(size))
        if not isinstance(data, dict) or data.get("model") not in MODELS["grounding"]:
            raise ValueError("Select a compatible vision-language model.")
        model = models.installed().get(data["model"])
        label = data.get("prompt")
        if not model:
            raise ValueError("Download the vision-language model first.")
        if not isinstance(label, str) or not 1 <= len(label.strip().encode()) <= 320:
            raise ValueError("Enter a short object description.")
        token = data.get("token")
        if token is not None and (not isinstance(token, str) or not re.fullmatch("[a-f0-9]{32}", token)):
            raise ValueError("Invalid request token.")
        label = label.strip()
        prompt = (f"Check whether the image contains a visible {label}. If the object is absent or uncertain, "
                  'output [] only. If present, output the tight bounding boxes as a JSON list like '
                  '[{"bbox_2d":[x1,y1,x2,y2],"label":' + json.dumps(label, ensure_ascii=False) +
                  '}] in normalized 0-1000 coordinates. Do not guess.')
        result = jobs.run(model, prompt, data.get("cards", "auto"), data.get("devices"),
                          data.get("image", "coffee.jpg"), token, data.get("media"))
        try:
            result["boxes"] = boxes(result.pop("text"))
        except (ValueError, RecursionError):
            return send(422, {"error": "The model did not return valid bounding boxes."})
        return send(200, result)
    except jobs.Busy as error:
        return send(409, {"error": str(error)})
    except jobs.Failed as error:
        return send(503, {"error": str(error)})
    except (UnicodeError, json.JSONDecodeError, RecursionError):
        return send(400, {"error": "Invalid JSON request."})
    except ValueError as error:
        return send(400, {"error": str(error)})
