"""Small in-memory search collections, isolated per browser and card lease."""
from array import array
import base64
from contextlib import ExitStack
import hashlib
import json
import math
from pathlib import Path
import re
import subprocess
import tempfile
import threading
import time

if __package__:
    from . import chat_sessions, rk1820_jobs as jobs, rk1820_examples as examples
else:
    import chat_sessions
    import rk1820_jobs as jobs
    import rk1820_examples as examples

IDLE_SECONDS = 60
SESSIONS = {}
LOCK = threading.Lock()
HOST_SLOT = threading.Lock()
ROOT = Path(__file__).resolve().parent
MINILM = jobs.models.Model("MiniLM L6 v2", "embedding", (), ROOT, "minilm")
SAMPLES = jobs.models.SAMPLES
PHOTOS = {name: SAMPLES / name for name in (*jobs.models.IMAGES, "artemis.jpg")}
PHOTOS.update({name: SAMPLES.parent / "lab-samples" / name for name in ("dog.jpg", "aerial.jpg")})


def text(value):
    if not isinstance(value, str) or any(tag in value for tag in ("\0", "<image>", "<|")):
        raise ValueError("Invalid text.")
    value = " ".join(value.split())
    if not 1 <= len(value) <= 240:
        raise ValueError("Enter 1 to 240 characters per text.")
    return "txt", value.encode()


def photo(value):
    if isinstance(value, str) and value in PHOTOS:
        return "rgb", PHOTOS[value].read_bytes()
    if isinstance(value, dict) and isinstance(value.get("media"), str):
        raw = base64.b64decode(value["media"], validate=True)
        if raw.startswith(b"\xff\xd8\xff") and len(raw) <= 4 * 1024**2:
            return "rgb", raw
    raise ValueError("Select a sample or upload a JPEG image.")


def inputs(model, data):
    if model is not MINILM and (model.task != "embedding" or model.name not in examples.SEARCH_MODELS):
        raise ValueError("Select a compatible search model.")
    action = data.get("action", "search")
    if action not in ("search", "load"):
        raise ValueError("Unknown search action.")
    if "images" in data and "passages" in data:
        raise ValueError("Choose one collection.")
    if "images" in data and model.name != examples.GME:
        raise ValueError("Select GME for image search.")
    query = None if action == "load" else text(data.get("prompt"))
    if "images" not in data and "passages" not in data:
        return query, []
    items = data.get("images", data.get("passages"))
    if not isinstance(items, list) or not 1 <= len(items) <= 7:
        raise ValueError("Use 1 to 7 candidates.")
    parse = photo if "images" in data else text
    return query, [parse(item) for item in items]


def rgb(raw):
    args = ["ffmpeg", "-v", "error", "-nostdin", "-threads", "1", "-max_pixels", "16777216",
            "-f", "mjpeg", "-i", "pipe:0", "-frames:v", "1", "-vf", "scale=448:448",
            "-pix_fmt", "rgb24", "-f", "rawvideo", "-threads", "1", "pipe:1"]
    try:
        pixels = subprocess.run(args, input=raw, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                check=True, timeout=10).stdout
    except subprocess.SubprocessError as error:
        raise ValueError("Could not decode image.") from error
    if len(pixels) != 448 * 448 * 3:
        raise ValueError("Invalid image.")
    return pixels


def normalized(raw):
    vector = array("f", raw)
    norm = math.hypot(*vector)
    if not norm or not math.isfinite(norm):
        raise jobs.Failed("Invalid search embedding.")
    return [v / norm for v in vector]


def rank(query, vectors):
    def score(vector):
        return round(sum(x * y for x, y in zip(query, vector, strict=True)), 5)
    results = [dict(index=i, score=score(vec)) for i, vec in enumerate(vectors)]
    return sorted(results, key=lambda hit: -hit["score"])


class Session:
    def __init__(self, token, placement):
        self.token = token
        self.placement = placement
        self.lock = threading.Lock()
        self.stack = ExitStack()
        self.cache = {}
        self.job = self.worker = None
        self.last = time.monotonic()

    def start(self, model):
        _, cards, devices = self.placement
        jobs.WORK.mkdir(parents=True, exist_ok=True)
        work = self.stack.enter_context(tempfile.TemporaryDirectory(dir=jobs.WORK))
        if model is MINILM:
            from app_runtime import worker_env
            if not HOST_SLOT.acquire(blocking=False):
                raise jobs.Busy("Another search session is using MiniLM.")
            self.stack.callback(HOST_SLOT.release)
            self.job = dict(devices=[], stop=threading.Event())
            args = [ROOT / "venvs/rknn-toolkit2/bin/python", ROOT / "minilm_search.py"]
            env = worker_env(ROOT, "embedding")
        else:
            self.job = self.stack.enter_context(jobs.POOL.reserve(model, cards, devices, self.token))
            kind = "gme" if model.name == examples.GME else "qwen"
            args = [jobs.models.TOOLS / "apps/gme", model.folder / model.name, kind]
            env = dict(jobs.models.runtime.environment(), RKNN3_DEVICE_ID=self.job["devices"][0], TMPDIR=work)
        self.worker = chat_sessions.Worker("search", args, env, work)
        self.stack.callback(self.worker.close)
        self.worker.read(timeout=90)
        if self.token:
            threading.Thread(target=self.watch, args=(self.job["stop"],), daemon=True).start()

    def watch(self, stop):
        while True:
            stopped = stop.wait(1)
            with self.lock:
                if self.job is None:
                    return
                if stopped or time.monotonic() - self.last >= IDLE_SECONDS or self.worker.process.poll() is not None:
                    self.close()
                    return

    def close(self):
        if self.job is not None:
            self.job["stop"].set()
            self.job = None
        try:
            self.stack.close()
        finally:
            with LOCK:
                if SESSIONS.get(self.token) is self:
                    del SESSIONS[self.token]
            if self.placement[0] != MINILM.name:
                jobs.rk1820.refresh()

    def encode(self, batch):
        with ExitStack() as files:
            for i, (kind, raw) in enumerate(batch):
                if self.job["stop"].is_set():
                    raise jobs.Failed("Search cancelled.")
                path = self.worker.work / f"{i}.{kind}"
                files.callback(path.unlink, missing_ok=True)
                files.callback(path.with_suffix(".f32").unlink, missing_ok=True)
                path.write_bytes(rgb(raw) if kind == "rgb" else raw)
            images = sum(kind == "rgb" for kind, _ in batch)
            report = self.worker.request(f"{images} {len(batch)}")
            if self.job["stop"].is_set():
                raise jobs.Failed("Search cancelled.")
            timing = re.search(r"search_ms ([\d.]+)", report)
            vectors = [normalized((self.worker.work / f"{i}.f32").read_bytes()) for i in range(len(batch))]
            return vectors, round(float(timing[1]), 2) if timing else None

    def run(self, query, candidates):
        # Cache only the candidates, so the measured time always includes the new query.
        keys = [(kind, hashlib.sha256(raw).digest()) for kind, raw in candidates]
        pending = {key: item for key, item in zip(keys, candidates) if key not in self.cache}
        batch = list(pending.values())
        if query is not None:
            batch.append(query)
        vectors, ms = self.encode(batch) if batch else ([], 0)
        if self.job["stop"].is_set():
            raise jobs.Failed("Search cancelled.")
        if query is not None:
            query_vector = vectors.pop()
        self.cache.update(zip(pending, vectors))
        # Keep only the latest collection of each kind.
        if keys:
            self.cache = {k: v for k, v in self.cache.items() if k[0] != keys[0][0] or k in keys}
        self.last = time.monotonic()
        info = dict(indexed=len(pending), inference_ms=ms, devices=self.job["devices"],
                    model=self.placement[0], idle_seconds=IDLE_SECONDS if self.token else 0)
        if query is None:
            return dict(info, loaded=True)
        return dict(info, results=rank(query_vector, [self.cache[key] for key in keys]),
                    embedding=query_vector, text=f"{len(query_vector)} dimensions")


def search(model, data, token=None, *, reuse=True):
    try:
        query, items = inputs(model, data)
        if query is None and (not token or not reuse):
            raise ValueError("Loading requires a search session token.")
        placement = (model.name, data.get("cards", "auto"), data.get("devices"))
        with LOCK:
            session = SESSIONS.get(token) or Session(token, placement)
            if session.placement != placement:
                raise ValueError("Release the search session before changing models or cards.")
            if not session.lock.acquire(blocking=False):
                raise jobs.Busy("Search in progress.")
            if token:
                SESSIONS[token] = session
        try:
            if not session.worker:
                session.start(model)
            result = session.run(query, items)
        except Exception:
            session.close()
            raise
        else:
            if not token or not reuse:
                session.close()
                result["idle_seconds"] = 0
            return result
        finally:
            session.lock.release()
    except OSError as error:
        raise jobs.Failed("Check the search model, runtime and sample files.") from error


def host_session(handler, send):
    """Optional RK3588 resident mode. Standard MiniLM requests remain one-shot."""
    from portal_examples import execution, Busy
    try:
        size = int(handler.headers.get("Content-Length", "0"))
        if handler.headers.get_content_type() != "application/json" or not 0 < size <= 16384:
            raise ValueError("Expected a small JSON request.")
        data = json.loads(handler.rfile.read(size))
        token = data.get("token") if isinstance(data, dict) else None
        if not isinstance(token, str) or not re.fullmatch("[a-f0-9]{32}", token):
            raise ValueError("Invalid search session token.")
        if data.get("action") == "unload":
            with LOCK:
                session = SESSIONS.get(token)
                if session and session.placement[0] == MINILM.name and session.job:
                    session.job["stop"].set()
            return send(200, dict(unloaded=True))
        with execution("embedding"):
            return send(200, search(MINILM, data, token))
    except (Busy, jobs.Busy) as error:
        return send(409, {"error": str(error)})
    except jobs.Failed as error:
        return send(503, {"error": str(error)})
    except (ValueError, RecursionError) as error:
        return send(400, {"error": str(error)})
