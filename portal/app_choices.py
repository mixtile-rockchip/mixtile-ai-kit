"""Build per-application choices from verified packages and compatible conversion jobs."""
import re

from lab_profiles import profile
from model_catalog import wrong_board
from on_demand import SOURCES, installed, link_models

VISION = {
    "classification": ("classify", "mobilenetv2-12", "resnet50-v2-7-224x224-w8a8-1"),
    "image-detection": ("detect", "yolov8n", "yolov8n-640x640-w8a8-1"),
    "segmentation": ("segment", "yolov8n-seg", "yolov8s-seg-640x640-w8a8-1"),
    "oriented-detection": ("obb", "yolov8n-obb", "yolov8n-obb-640x640-w8a8-1"),
}
LAB_APPS = {task: app for app, (task, *_) in VISION.items()}
LAB_APPS.update(paraformer="recordings", whisper_turbo="recordings")


def converted(project):
    """Use the same completed-job, template, NPU and digest checks as the native runner."""
    if project is None or not (project / "conversion/jobs").is_dir() or (project / "conversion/jobs").is_symlink():
        return
    import application_models as native
    for folder in sorted((project / "conversion/jobs").iterdir()):
        if not folder.resolve().is_relative_to(project.resolve()):
            continue
        for app in ("video", "classification", "image-detection"):
            try:
                model = native._converted(project, app, folder)
            except (ValueError, OSError, KeyError, TypeError, AttributeError, native.ClassifierError):
                break
            if model:
                yield app, model
                break


def package_record(package, records):
    """A previously downloaded standalone RKNN is valid even without config.json."""
    keys = {s[k] for s in package["sources"] for k in ("id", "repository_id") if s.get(k)}
    folder = package["folder"] + "/"
    exact = {s["id"] for s in package["sources"]}
    parts = {r["path"].removeprefix(folder): r for r in records
             if exact.intersection(r.get("keys", ())) or
             (r["path"].startswith(folder) and keys.intersection(r.get("keys", ())))}
    required = set(package["required_files"])
    graphs = sorted(p for p in required if p.endswith((".rknn", ".rkllm")))
    if not graphs or (required - parts.keys() - {"config.json"}):
        return None
    if len(graphs) > 1 and not required.issubset(parts):
        return None
    return parts.get(next((g for g in graphs if "encoder" in g), graphs[0]))


def destinations(task, name, chip):
    if task in LAB_APPS:
        yield LAB_APPS[task], task
    if chip == "RK3588":
        if task == "detect" and re.fullmatch(r"yolov5[nsm]-640x640-w8a8-1", name):
            yield "video", None
        if task == "pose" and re.fullmatch(r"yolov8[ns]-pose-640x640-w8a8-1", name):
            yield "pose", None
        # The base 0.5B export cannot reliably follow the translation or ranking
        # prompt. Larger exports exceed the host chat runner's artifact limit.
        if task == "chat" and name.startswith(("Qwen2.5-0.5B-", "Qwen3-0.6B-")):
            yield "chat", None
            if name.startswith("Qwen3-0.6B-"):
                yield "translate", None
                yield "rerank", None


def options_for_apps(project, chip, records, catalog):
    """One option per model. Sources are alternatives inside its download dialog."""
    available, bindings = {}, {}
    records = [r for r in records if r.get("sha256") and not wrong_board(r)
               and (r.get("target") or chip).upper() == chip]
    recipes = {r["id"]: r for r in SOURCES if r["chip"] == chip}

    def add(app, choice):
        options = available.setdefault(app, {})
        preferred = VISION[app][1 if chip == "RK3568" else 2] if app in VISION else None
        if choice["id"] not in options or (preferred and choice.get("package") == preferred):
            options[choice["id"]] = choice

    for pkg in catalog:
        if pkg["platforms"] != [chip]:
            continue
        name = pkg["name"]
        recipe = recipes.get(pkg.get("recipe"))
        if recipe and recipe["apps"]:
            routes = [(app, "ocr" if app == "ocr" else None) for app in recipe["apps"]]
            parts = installed(recipe, records)
            if project is not None and parts:
                link_models(project, recipe, records)
            for app in recipe["apps"]:
                bindings[app] = (recipe, parts)
            record = parts.get("det") or next(iter(parts.values()), None)
        elif recipe:
            record = installed(recipe, records).get("main")
            task = profile(recipe["outputs"][0]["path"])["task"]
            routes = list(destinations(task, name, chip))
        elif pkg.get("folder"):
            task = profile(name)["task"]
            routes = list(destinations(task, name, chip))
            record = package_record(pkg, records) if routes else None
        else:
            continue
        for app, lab_task in routes:
            if not record:
                sources = [dict(s, size=s.get("size") or pkg["size"]) for s in pkg["sources"]
                           if s.get("recipe") or s.get("repo")]
                if sources:
                    add(app, dict(id=pkg["id"], name=name, package=name, default=bool(recipe and recipe["apps"]), downloads=sources))
                continue
            default = bool(recipe and recipe["apps"])
            item = dict(id=record["sha256"], name=name if default else record["name"],
                        file=record["name"], source="download", default=default, package=name)
            if lab_task:
                if app == "recordings":
                    # Two speech packages can share an encoder but require different decoders.
                    item["id"] = pkg["id"]
                item["lab"] = dict(name=record["name"], sha256=record["sha256"], exampleTask=lab_task,
                                   packageName=item["name"], packageId=pkg["id"], runExample=True)
            add(app, item)

    if chip == "RK3588":
        for app, model in converted(project):
            item = model.public()
            if app == "video":
                add(app, item)
                app = "image-detection"
            lab = dict(name=model.key + ".rknn", sha256=model.key, location="converted",
                       exampleTask=VISION[app][0], packageName=model.name, runExample=True)
            add(app, dict(item, lab=lab))
    return available, bindings


def application_card(row, options, chip):
    """Prefer an installed model even when the original default is missing."""
    app = row["id"]
    if app == "asr" and chip == "RK3568":
        row = dict(row, title="English streaming transcription", zhTitle="English streaming transcription")
    preferred = VISION[app][1 if chip == "RK3568" else 2] if app in VISION else None
    # Prefer a verified classifier conversion over a legacy standalone MobileNet export.
    models = sorted(options.values(), key=lambda m: (
        "downloads" in m, not m.get("default"), bool(preferred and m.get("package") != preferred),
        (m.get("source") == "converted") != (app == "classification"), m["name"]))
    first = models[0]
    card = dict(row, state="installed", models=models, selected=first["id"], model=first["name"])
    if "downloads" in first:
        card.update(mode="download", state="installable", downloads=first["downloads"])
    elif "lab" in first:
        card.update(mode="model-lab", lab=first["lab"])
    return card
