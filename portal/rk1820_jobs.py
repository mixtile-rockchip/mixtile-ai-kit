"""One in-process PCIe reservation pool shared by chat and the threaded portal."""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import tempfile
import threading
import time

import inference_clock

if __package__:
    from . import rk1820, rk1820_models as models
else:
    import rk1820
    import rk1820_models as models


class Busy(ValueError):
    pass


class Failed(ValueError):
    pass


def inventory():
    readings = {d["bus"]: d for d in rk1820.stats()["devices"]}
    missing = not rk1820.runtime.ready()
    for bus in rk1820.slots():
        card = readings.get(bus, {})
        state = card.get("status", "Unknown")
        if missing and state == "Unknown":
            state = "Runtime missing"
        if state == "Online":
            if card.get("health") != "OK" or card.get("used_mib") is None:
                state = "Checking"
            elif card["used_mib"] > 128 or card.get("percent"):
                # The idle firmware on this target normally uses about 36 MiB.
                state = "In use"
            elif missing:
                state = "Runtime missing"
            else:
                state = "Free"
        yield dict(bus=bus, state=state, identifier=card.get("identifier"), used_mib=card.get("used_mib"))


class Pool:
    def __init__(self, discover=inventory):
        self.discover = discover
        self.lock = threading.Lock()
        self.leases = {}

    def _cards(self):
        cards = list(self.discover())
        for card in cards:
            job = self.leases.get(card["bus"])
            if job:
                card.update(state="Stopping" if job["stop"].is_set() else "Running",
                            model=job["model"], devices=job["devices"])
        return cards

    def snapshot(self):
        with self.lock:
            return self._cards()

    @contextmanager
    def reserve(self, model, count="auto", devices=None, token=None):
        if devices is None:
            devices = []
        if (not isinstance(devices, list) or not all(isinstance(d, str) for d in devices)
                or len(devices) != len(set(devices))):
            raise ValueError("Select distinct PCIe devices.")
        if count == "auto":
            count = len(devices) or min(model.counts)
        if type(count) is not int or count not in model.counts or (devices and len(devices) != count):
            raise ValueError("Unsupported card count for this model or selection.")
        with self.lock:
            if token and any(j["token"] == token for j in self.leases.values()):
                raise Busy("This request is already running.")
            cards = self._cards()
            if any(c["state"] == "Runtime missing" for c in cards):
                raise Busy("Install the RK1820 runtime in Settings before running a model.")
            free = [c["bus"] for c in cards if c["state"] == "Free"]
            if devices and any(bus not in free for bus in devices):
                raise Busy("A selected card is busy, offline or unavailable.")
            if len(free) < count:
                raise Busy(f"Need {count} free RK1820 card(s). Currently free: {len(free)}.")
            chosen = devices[:] if devices else free[:count]
            job = dict(model=model.name, devices=chosen, stop=threading.Event(), token=token)
            for bus in chosen:
                self.leases[bus] = job
        try:
            yield job
        finally:
            with self.lock:
                for bus in chosen:
                    del self.leases[bus]

    def cancel(self, token):
        with self.lock:
            for job in self.leases.values():
                if token and job["token"] == token:
                    job["stop"].set()
                    return True
        return False


POOL = Pool()
WORK = Path("/data/rk1820-jobs")
CHAT_BYTES = 1024
MAX_CHAT_BYTES = 16000


def run_process(args, env, work, stop, timeout=210, *, line=None):
    if stop.is_set():
        raise Failed("Cancelled.")
    # Launchers may spawn an encoder and a decoder. Reap the group before
    # giving either card back to another request.
    with (work / "output.log").open("w+b") as log:
        proc = subprocess.Popen(args, env=env, cwd=work, start_new_session=True,
                                stdin=subprocess.PIPE if line else subprocess.DEVNULL,
                                stdout=log, stderr=subprocess.STDOUT)
        try:
            if line:
                with proc.stdin:
                    proc.stdin.write((" ".join(line.split()) + "\n").encode())
            end = time.monotonic() + timeout
            while proc.poll() is None:
                if stop.wait(0.15):
                    raise Failed("Cancelled.")
                if time.monotonic() >= end:
                    raise Failed("Inference timed out.")
            if proc.returncode:
                raise Failed(f"RKNN3 inference failed (exit {proc.returncode}).")
        finally:
            if proc.returncode is None:
                try:
                    os.killpg(proc.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                proc.wait()
        log.seek(0)
        return log.read(2**20).decode(errors="replace")


def run(model, prompt="", cards="auto", devices=None, image="coffee.jpg", token=None, media=None):
    if not isinstance(prompt, str) or "\0" in prompt or len(prompt.encode("utf-8")) > CHAT_BYTES:
        raise ValueError("Use a short prompt of up to 1024 UTF-8 bytes.")
    prompt = prompt.strip()
    if not prompt and model.task not in ("ocr", "asr", "classify", "detect", "segment", "pose"):
        raise ValueError("Enter a prompt.")
    if image not in models.IMAGES:
        raise ValueError("Unknown sample image.")
    with POOL.reserve(model, cards, devices, token) as job:
        try:
            WORK.mkdir(parents=True, exist_ok=True)
            with tempfile.TemporaryDirectory(dir=WORK) as folder:
                work = Path(folder)
                if media is not None:
                    models.examples().prepare_input(model.task, media, work)
                args, env = models.command(model, job["devices"], prompt, image, work)
                trace = inference_clock.enable(work, env)
                output = run_process(args, env, work, job["stop"],
                                     line=models.cli_prompt(model, prompt) if model.packaged_chat else None)
                timing = inference_clock.read(trace)
                result = models.parse(model, prompt, output, work)
        except OSError as error:
            raise Failed("Check the installed RKNN3 runtime, model and sample files.") from error
        finally:
            rk1820.refresh()
        return dict(result, model=model.name, devices=job["devices"],
                    seconds=timing["inference_ms"] / 1000 if "inference_ms" in timing else None, **timing)


def chat_models(images=False):
    return {key: item for key, item in models.installed().items()
            if item.task == "chat" or (images and item.image_chat)}


def default_chat(choices=None):
    choices = chat_models() if choices is None else choices
    return min(choices, key=lambda key: (min(choices[key].counts), key != models.DEFAULT), default=None)


def chat_status():
    choices = chat_models(images=True)
    if not choices:
        return
    devices = POOL.snapshot()
    free = sum(d["state"] == "Free" for d in devices)
    name = default_chat(choices)
    ready = free >= min(choices[name].counts)
    placements = []
    for model in choices.values():
        extension, _ = models.single_card_extension(model.runner, model.name)
        for count in model.counts:
            limit = models.chat_context(model.runner, model.name, model.for_cards(count).folder)
            placements.append(dict(name=model.name, cards=count, vision=model.image_chat, runner=model.runner,
                                   context=max(limit, extension) if count == 1 else limit))
    return dict(chat_ready=ready, model=name, runtime_installed=True,
                context_tokens=models.chat_context(choices[name].runner, name, choices[name].folder),
                memory=dict(managed=False, state="standby" if ready else "offline"),
                max_output_tokens=1024, note="RK1820 · RKNN3",
                rk1820=dict(devices=devices, models=placements))


def chat_prompt(messages, budget=CHAT_BYTES, measure=None, max_bytes=MAX_CHAT_BYTES):
    """Keep the latest message intact and include recent complete turns that fit."""
    current = messages[-1][1]
    history = []
    previous = messages[:-1]
    while previous:
        start = len(previous) - 1
        if previous[start][0] == "assistant":
            if start == 0 or previous[start-1][0] != "user":
                break
            start -= 1
        turn = "".join(f"{role.title()}: {text}\n" for role, text in previous[start:])
        candidate = turn + "".join(history) + "User: " + current
        size = len(candidate.encode())
        fits = size <= budget if not measure else size <= max_bytes and measure(candidate) <= budget
        if not fits:
            if not history and previous[-1][0] == "assistant":
                # A long answer can exceed the next turn's entire budget.
                # Retain the start of the question and the end of the answer.
                question = previous[start][1].encode()[:min(256, budget // 4)].decode("utf-8", "ignore")
                prefix = f"User: {question}\nAssistant: ... "
                room = budget - len((prefix + "\nUser: " + current).encode())
                if room > 64:
                    tail = previous[-1][1].encode()[-room:].decode("utf-8", "ignore")
                    shortened = prefix + tail + "\n"
                    if not measure or measure(shortened + "User: " + current) <= budget:
                        history.append(shortened)
            break
        history.insert(0, turn)
        previous = previous[:start]
    return "".join(history) + "User: " + current if history else current


def complete(prompt, name=None, devices=None, cards="auto"):
    choices = chat_models()
    model = choices.get(name or default_chat(choices))
    if not model:
        raise ValueError("No compatible RK1820 chat model.")
    return run(model, prompt, cards, devices)


def handle(handler, path, send):
    if os.getenv("AI_CENTER_PCIE") != "rk1820" or os.getenv("AI_CENTER_UI_ONLY") == "1":
        return send(404, {"error": "RK1820 inference is unavailable."})
    if path == rk1820.runtime.ROUTE:
        return rk1820.runtime.handle(handler, send, POOL, rk1820)
    if handler.command == "GET" and path == "/api/rk1820":
        return send(200, dict(devices=POOL.snapshot(), models=[m.public() for m in models.installed().values()],
                              images=models.IMAGES))
    if handler.command == "GET" and path == "/api/rk1820/audio":
        sample = models.TOOLS / "multicard/asr_en.wav"
        if sample.is_file():
            return send(200, sample.read_bytes(), "audio/wav")
    if handler.command != "POST" or path not in ("/api/rk1820/run", "/api/rk1820/cancel", "/api/rk1820/search"):
        return send(404, {"error": "Unknown route."})
    try:
        length = int(handler.headers.get("Content-Length", "0"))
        limit = 8192 if path.endswith("/cancel") else 6 * 1024 * 1024 + 8192
        if handler.headers.get_content_type() != "application/json" or not 0 < length <= limit:
            return send(400, {"error": "Expected a small JSON request."})
        data = json.loads(handler.rfile.read(length))
        if not isinstance(data, dict):
            raise ValueError()
        token = data.get("token")
        if token is not None and (not isinstance(token, str) or not re.fullmatch("[a-f0-9]{32}", token)):
            raise ValueError()
        if path.endswith("/cancel"):
            if not token:
                raise ValueError()
            return send(200, dict(cancelled=POOL.cancel(token)))
        name = data.get("model")
        model = models.installed().get(name) if isinstance(name, str) else None
        if not model:
            return send(404, {"error": "No matching installed RK1820 model."})
        if path.endswith("/search") or model.runner == "search":
            if __package__:
                from .smart_search import search
            else:
                from smart_search import search
            return send(200, search(model, data, token, reuse=path.endswith("/search")))
        result = run(model, data.get("prompt", ""), data.get("cards", "auto"), data.get("devices"),
                     data.get("image", "coffee.jpg"), token, data.get("media"))
    except Busy as error:
        return send(409, {"error": str(error)})
    except Failed as error:
        return send(503, {"error": str(error)})
    except (UnicodeError, json.JSONDecodeError, RecursionError):
        return send(400, {"error": "Invalid JSON request."})
    except ValueError as error:
        return send(400, {"error": str(error) or "Invalid request."})
    return send(200, result)
