"""Share one hardware preview between viewers of the same video inputs."""

import json
import os
from contextlib import ExitStack
from pathlib import Path
import secrets
import subprocess
from tempfile import TemporaryDirectory
from threading import Lock, Thread
import time

from app_runtime import worker_env
from video_inputs import PREVIEW_DEFAULTS, PREVIEW_IDLE_SECONDS, parse_video_inputs


ROOT = Path(__file__).resolve().parent
SESSION_HEADER = "X-Preview-Session"
MAX_REQUEST_BYTES = 16 * 1024
lock = Lock()
# The original activity monitor reads the most recently started preview.
preview = None
previews = []


class Preview:
    def __init__(self, kind, sources, model, key, accelerator):
        self.model_key = key
        self.model_name = model.name if model else None
        self.devices = []
        self.started = time.monotonic()
        self.kind = kind
        self.sources = sources
        self.viewers = {}
        self.last_frame = {}
        self.legacy_until = 0
        native = (ROOT / "devkit-runtime").is_dir()
        script = "stream_example.py" if native else "video_preview.py"
        self.directory = TemporaryDirectory(prefix="video-preview-")
        self.folder = Path(self.directory.name)
        (self.folder / "viewed").touch()
        env = worker_env(ROOT,kind) if native else dict(os.environ, OPENBLAS_NUM_THREADS="1", OMP_NUM_THREADS="1")
        with ExitStack() as resources:
            if accelerator:
                import rk1820_jobs as jobs
                import rk1820_runtime as runtime
                job = resources.enter_context(jobs.POOL.reserve(*accelerator))
                self.devices = job["devices"]
                runtime_dir, _ = runtime.selected()
                env["LD_LIBRARY_PATH"] = str(runtime_dir / "lib") + ":" + env["LD_LIBRARY_PATH"]
                env["RK1820_VIDEO"] = json.dumps(dict(paths=list(map(str, model.args[1:])), devices=self.devices))
            elif model:
                env["APP_VIDEO_MODEL"] = str(model.path)
            self.process = subprocess.Popen(
                [str(ROOT / "venvs/rknn-toolkit2/bin/python"), str(ROOT / script), str(self.folder), kind],
                env=env, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            )
            try:
                # RTSP credentials stay in memory and are excluded from request URLs.
                with self.process.stdin as pipe:
                    pipe.write(json.dumps(sources).encode())
            except OSError:
                self.process.kill()
                self.process.wait()
                raise
            Thread(target=self.reap, args=(resources.pop_all(),), daemon=True).start()

    def reap(self, resources):
        # Handles stop, idle expiry and failed initialization even if every viewer left.
        global preview
        with resources:
            self.process.wait()
        with lock:
            previews.remove(self)
            if preview is self:
                preview = previews[-1] if previews else None

    def expire_viewers(self):
        now = time.monotonic()
        for session, expiry in list(self.viewers.items()):
            if expiry <= now:
                self.viewers.pop(session)
                self.last_frame.pop(session, None)

    def add_viewer(self, legacy):
        self.expire_viewers()
        session = secrets.token_urlsafe(24)
        self.viewers[session] = time.monotonic() + PREVIEW_IDLE_SECONDS
        if legacy:
            self.legacy_until = self.viewers[session]
        (self.folder / "viewed").touch()
        return session

    def touch(self, session):
        self.expire_viewers()
        expiry = time.monotonic() + PREVIEW_IDLE_SECONDS
        if session in self.viewers:
            self.viewers[session] = expiry
        elif session is None and not self.model_key and self.sources == PREVIEW_DEFAULTS[self.kind]:
            self.legacy_until = expiry
        else:
            return False
        (self.folder / "viewed").touch()
        return True

    def stop_viewer(self, session):
        self.viewers.pop(session, None)
        self.last_frame.pop(session, None)
        self.expire_viewers()
        if not self.viewers and self.legacy_until <= time.monotonic():
            self.process.terminate()
            try:
                self.process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                return False
        return True

    def read_frame(self, session):
        """Wait for a fresh atomic JPEG without holding the session lock."""
        path = self.folder / "frame.jpg"
        deadline = time.monotonic() + 0.75
        previous = self.last_frame.get(session)
        while self.process.poll() is None and time.monotonic() < deadline:
            try:
                if path.stat().st_mtime_ns != previous:
                    with path.open("rb") as stream:
                        stamp = os.fstat(stream.fileno()).st_mtime_ns
                        data = stream.read()
                    with lock:
                        if session in self.viewers:
                            self.last_frame[session] = stamp
                    return data
            except FileNotFoundError:
                pass
            time.sleep(0.004)
        return None


def start_request(handler, defaults):
    size = int(handler.headers.get("Content-Length", "0"))
    if not 0 <= size <= MAX_REQUEST_BYTES:
        raise ValueError("The input configuration is too large.")
    if not size:
        return defaults, True, {}
    if handler.headers.get_content_type() != "application/json":
        raise ValueError("Send video inputs as application/json.")
    try:
        data = json.loads(handler.rfile.read(size))
    except (ValueError, UnicodeError) as error:
        raise ValueError("Send a valid JSON object with a sources array.") from error
    return parse_video_inputs(data, defaults), False, data


def reply(handler, status, result):
    handler.send(status, json.dumps(result))


def dispatch(handler, method, action, kind="video", accelerator=False):
    global preview
    if method == "POST" and action == "start":
        try:
            sources, legacy, data = start_request(handler, PREVIEW_DEFAULTS[kind])
            model = getattr(handler, "selected_model", None)
            key = model.key if model else None
            selection = None
            if accelerator:
                from rk1820_vision import select_video
                selection = select_video(kind, data, sources)
                model, cards, devices = selection
                key = ("rk1820", model.name, cards, tuple(devices))
        except ValueError as error:
            reply(handler, 400, {"error": str(error)})
            return
        with lock:
            current = next((p for p in previews if p.kind == kind and p.model_key == key
                            and p.sources == sources and p.process.poll() is None), None)
            if current is None:
                # Host previews share the on-chip cores. Card previews instead
                # contend for specific leases, so disjoint devices can run together.
                if not accelerator and any(not p.devices and p.process.poll() is None for p in previews):
                    reply(handler, 409, {"error": "Another host preview is running."})
                    return
                try:
                    current = Preview(kind, sources, model, key, selection)
                    previews.append(current)
                    preview = current
                except ValueError as error:
                    reply(handler, 409, {"error": str(error)})
                    return
                except OSError:
                    reply(handler, 503, {"error": "Could not start the video preview."})
                    return
            result = {"ok": True, "session": current.add_viewer(legacy)}
            if accelerator:
                result.update(devices=current.devices, model=current.model_name)
            reply(handler, 200, result)
        return

    session = handler.headers.get(SESSION_HEADER)
    with lock:
        current = next((p for p in previews if p.kind == kind and p.process.poll() is None and
                        (session in p.viewers or (session is None and not p.devices))), None)
        if method == "POST" and action == "stop":
            if not session or current is None:
                reply(handler, 410, {"error": "This preview session has ended."})
                return
            stopped = current.stop_viewer(session)
            reply(handler, 200 if stopped else 202, {"ok": True})
            return
        elif method == "GET" and action in ("frame", "stats"):
            try:
                if current is None or not current.touch(session):
                    reply(handler, 410, {"error": "Preview stopped. Start it again."})
                    return
                if action == "stats":
                    path = current.folder / "stats.json"
                    reply(handler, 200, json.loads(path.read_text()) if path.is_file() else {})
                    return
            except FileNotFoundError:
                reply(handler, 410, {"error": "Preview stopped. Start it again."})
                return
        else:
            reply(handler, 404, {"error": "Unknown preview action."})
            return
    data = current.read_frame(session)
    if data is not None:
        handler.send(200, data, "image/jpeg")
    elif current.process.poll() is not None:
        reply(handler, 410, {"error": "Preview stopped. Start it again."})
    else:
        reply(handler, 202, {"status": "waiting"})
