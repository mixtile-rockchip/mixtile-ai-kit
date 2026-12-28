"""Advertise device-compatible examples and require their actual downloads."""
import json
import os
import re
from types import SimpleNamespace
from urllib.parse import parse_qs, urlsplit

from model_catalog import Catalog, has_rk1820
from app_choices import VISION, application_card, options_for_apps

TARGET = os.environ.get("AI_CENTER_DETECTED_SOC", "")
APP_TASKS = {app: spec[0] for app, spec in VISION.items()}
APP_TASKS.update({task: task for task in ("chat", "video", "grounding", "pose", "ocr", "asr", "translate", "embedding", "rerank")})


def resolve(rows, records, catalog, chip, project=None):
    if chip == "RK1820":
        from rk1820_jobs import default_chat
        model = default_chat()
        return [dict(row, model=model, state="installed")
                for row in rows if model and row["id"] == "chat"], {}
    choices, bindings = options_for_apps(project, chip, records, catalog)
    extra = dict(id="oriented-detection", title="Oriented object detection", category="Vision",
                 description="Find rotated objects and draw their outlines in aerial images.",
                 action="Detect objects", sample=dict(file="../lab-samples/aerial.jpg", label="Harbor"))
    cards = []
    for item in [*rows, extra]:
        if item["id"] == "embedding":
            item = dict(item, title="Smart search", zhTitle="智能搜索", action="Search",
                        description="Find relevant passages by meaning and compare similarity scores.")
        if item["id"] in choices:
            cards.append(application_card(item, choices[item["id"]], chip))
    return cards, bindings


def group_applications(host, accelerators):
    """One catalog entry per task, keeping device-specific routes and downloads."""
    extras = {row["task"]: row for row in accelerators}
    result = []
    for row in host:
        other = extras.pop(APP_TASKS.get(row["id"]), None)
        if other is None:
            result.append(row)
            continue
        ready = any(r.get("state") == "installed" for r in (row, other))
        result.append(dict(row, model="RK3588 · RK1820", state="installed" if ready else "installable",
                           mode="native" if row["id"] == "chat" else "devices",
                           targets={"rk3588": row, "rk1820": other}))
    return result + list(extras.values())


def capabilities(project, web):
    from hub_downloads import entries
    from model_packages import applications
    chip = TARGET.upper()
    rows = json.loads((web / "assets/demos/catalog.json").read_bytes())
    packages = Catalog(project).grouped()
    cards, bindings = resolve(rows, entries(project), packages, chip, project)
    if chip == "RK3588" and not bindings.get("chat", (None, None))[1]:
        import application_models
        choices = application_models.choices(project, "chat")
        if choices:
            item = next(iter(choices.values()))
            for card in cards:
                if card["id"] == "chat":
                    card.update(model=item.name, state="installed", mode="native")
            bindings["chat"] = (None, {"main": {"sha256": item.key}})
    if has_rk1820() and os.getenv("AI_CENTER_UI_ONLY") != "1":
        from rk1820 import slots
        from rk1820_examples import catalog
        from rk1820_models import installed
        count = len(slots())
        if count:
            host = [dict(c, model=chip + " · " + c["model"]) for c in cards]
            cards = group_applications(host, catalog(host, packages, installed(), count))
    if project and os.getenv("AI_CENTER_UI_ONLY") != "1":
        cards.extend(applications(project))
    return dict(items=cards, packages={}, worker_cancel=False, ui_only=os.getenv("AI_CENTER_UI_ONLY")=="1"), bindings


def render_page(web, caps):
    """Expose only the routes and UI assets supported on this device."""
    page = (web / "index.html").read_text()
    version = re.sub(r"[^a-zA-Z0-9.-]", "", os.getenv("MIXTILE_VERSION", ""))
    apps = " ".join(c["id"] for c in caps["items"] if re.fullmatch(r"[a-z0-9-]+", c.get("id", "")))
    page = page.replace("<html ", f'<html data-soc="{TARGET.upper()}" data-kit-version="{version}" data-apps="{apps}" ', 1)
    pcie = has_rk1820()
    if pcie:
        page = page.replace("<html ", '<html data-pcie="RK1820" ', 1)
    if (TARGET == "rk3588" or pcie) and os.getenv("AI_CENTER_UI_ONLY") != "1":
        page = page.replace("</head>", '<link rel="stylesheet" href="/assets/rk1820.css?v=11"></head>')
        page = re.sub(r'<script defer src="/assets/chat-ui\.js[^"]*"></script>',
                      '<script defer src="/assets/chat-settings.js?v=4"></script>'
                      '<script defer src="/assets/rk1820-apps.js?v=16"></script>'
                      '<script defer src="/assets/chat-rk1820.js?v=11"></script>', page)
        if pcie:
            page = page.replace("</body>", '<script defer src="/assets/rk1820-runtime.js?v=2"></script>'
                                '<script defer src="/assets/rk1820.js?v=8"></script></body>')
    scripts = "app-choices|workspace|model-lab|hub-downloads|rk1820(?:-apps|-runtime)?|demos/examples|smart-search|platform|locale|developer-releases|settings|docs-center|sdk-panel|monitor|access|quick-jump"
    page = re.sub(rf"(/assets/(?:{scripts})\.(?:js|css))\?v=[\w.-]+", rf"\1?v={version or 'local'}", page)
    active = {c["category"] for c in caps["items"]}
    for category in {"Vision", "Language", "Audio"} - active:
        attr = f'data-category="{category}"'
        page = page.replace(attr, attr + " hidden")
    page = re.sub(r'<a class="nav" [^>]*data-page="benchmark"[^>]*>.*?</a>', '', page)
    page = re.sub(r'<script defer src="/assets/vision-versions\.js[^"]*"></script>', '', page)
    return page


def host_card(caps, app):
    row = next((c for c in caps["items"] if c["id"] == app), {})
    return row.get("targets", {}).get("rk3588", row)


def prepare_application(handler, path, project, web, send):
    """Resolve downloads before the SDK receives an application request."""
    if (path == "/api/chat" and has_rk1820()
            and handler.headers.get("X-RK1820-Chat") == "1"):
        return False
    if path == "/api/examples/cancel":
        return False
    app = "chat" if path == "/api/chat" else path.removeprefix("/api/examples/").partition("/")[0]
    if app in ("video", "pose") and path.endswith(("/stats", "/frame", "/stop")):
        # The active preview owns its model. Frame requests only need a valid session.
        return False
    caps, bindings = capabilities(project, web)
    if (app == "chat" and app not in bindings and has_rk1820()
            and any(c["id"] == app for c in caps["items"])):
        return False
    card = host_card(caps, app)
    if not card:
        return send(404, {"error":"This application is unavailable on this device."})
    key = handler.headers.get("X-Application-Model")
    if app != "chat" and card.get("models"):
        choice = next((m for m in card["models"] if m["id"] == (key or card["selected"])), None)
        if not choice or (key and "downloads" in choice):
            return send(409, {"error":"This model is unavailable for this application."})
        if "lab" in choice:
            return send(409, {"error":"Use the model test endpoint for this model."})
        if not choice.get("default") and "downloads" not in choice:
            try:
                if app in ("video", "translate", "rerank"):
                    import application_models
                    kind = "video" if app == "video" else "chat"
                    handler.selected_model = application_models.resolve(project, kind, choice["id"])
                elif app == "pose":
                    handler.selected_model = SimpleNamespace(key=choice["id"], name=choice["file"],
                                                             path=project/"models"/choice["file"])
                else:
                    raise ValueError("Model selection is unavailable.")
            except ValueError as exc:
                return send(409, {"error":str(exc)})
            return False
    recipe, parts = bindings.get(app, (None, {}))
    if not parts and recipe:
        return send(409, {"error":"Download the model before starting this example.", "model":recipe["name"]})
    if path == "/api/examples/embedding/session":
        if TARGET != "rk3588" or handler.command != "POST" or not parts or os.getenv("AI_CENTER_UI_ONLY") == "1":
            return send(404, {"error":"MiniLM is unavailable."})
        from smart_search import host_session
        return host_session(handler, send)
    if app == "asr" and path == "/api/examples/asr/live":
        handler.speech_models = [project / "models" / parts[k]["name"]
                                 for k in ("encoder", "decoder", "joiner", "tokens")]
    if app == "chat" and parts:
        handler.default_chat_model = next(iter(parts.values()))["sha256"]
    return False


def handle(handler, project, web):
    if TARGET not in ("rk3568", "rk3588", "rk1820"):
        return False
    path = urlsplit(handler.path).path

    def send(status, data, mime="application/json; charset=utf-8"):
        handler.send(status, json.dumps(data) if mime.startswith("application/json") else data, mime)
        return True

    if path == "/api/packages" or path.startswith("/api/packages/"):
        import model_packages
        return model_packages.handle(handler, project, path, send)
    if path == "/api/rk1820" or path.startswith("/api/rk1820/"):
        if handler.command == "POST" and has_rk1820() and os.getenv("AI_CENTER_UI_ONLY") != "1":
            if path == "/api/rk1820/grounding":
                from rk1820_vision import grounding
                return grounding(handler, send)
            if path in ("/api/rk1820/video/start", "/api/rk1820/pose/start"):
                import portal_video
                portal_video.dispatch(handler, "POST", "start", path.split("/")[3], accelerator=True)
                return True
        import rk1820_jobs
        return rk1820_jobs.handle(handler, path, send)
    if path == "/api/chat/session" or (path == "/api/chat" and "X-Chat-Session" in handler.headers):
        import chat_sessions
        return chat_sessions.handle(handler, project, path, send)

    if handler.command == "GET":
        if path in ("/api/examples/capabilities", "/assets/demos/catalog.json"):
            caps, _ = capabilities(project, web)
            return send(200, caps["items"] if path.endswith(".json") else caps)
        if path in ("/", "/index.html"):
            caps, _ = capabilities(project, web)
            page = render_page(web, caps)
            return send(200, page, "text/html; charset=utf-8")
        if path == "/api/vision/versions":
            return send(200, dict(data=[], active=None))
        if path == "/api/application-models":
            app = parse_qs(urlsplit(handler.path).query).get("app", [""])[0]
            if app == "chat" and TARGET == "rk3588":
                return False
            caps, _ = capabilities(project, web)
            models = host_card(caps, app).get("models", [])
            return send(200, [dict(m, name=m.get("file", m["name"])) for m in models if "downloads" not in m])
        if path == "/assets/online-models.json":
            catalog = Catalog(project)
            packages = catalog.grouped()
            return send(200, dict(catalog.read(), packages=packages,
                                  items=[s for p in packages for s in p["sources"]]))
    if path.startswith(("/api/examples/", "/api/chat")):
        return prepare_application(handler, path, project, web, send)
    if path.startswith(("/api/yolo26/", "/api/benchmark/")):
        return send(404, {"error":"Use a downloaded model."})
    return False
