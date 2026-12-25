"""Resident chat workers. An opaque lease owns one host, card, or card pair."""
from contextlib import ExitStack
import codecs
import json
import os
from pathlib import Path
import re
import secrets
import select
import signal
import subprocess
import sys
import tempfile
import threading
import time
import uuid

if __package__:
    from . import rk1820_jobs as jobs
else:
    import rk1820_jobs as jobs

IDLE_SECONDS = 900
MAX_TEXT_BYTES = jobs.MAX_CHAT_BYTES
COUNTER = Path(__file__).resolve().parent / "native/chat-tokens"
if not COUNTER.is_file():
    COUNTER = jobs.models.TOOLS / "apps/chat-tokens"
CLI_READY = b"\x1b[1;32m> \x1b[0m"
SESSIONS = {}
LOADING = {}
LOCK = threading.Lock()


def in_use(key):
    """Called under LOCK so a load cannot start between this check and removal."""
    return key in LOADING or any(s.info["key"] == key for s in SESSIONS.values())


def limits(runner, key=None, folder=None, vision=False):
    if runner == "host":
        from application_models import INSTRUCT
        context = 4096 if key == INSTRUCT else 1024
        if folder is not None:
            from model_packages import describe
            context = describe(folder)["context_tokens"]
    else:
        context = jobs.models.chat_context(runner, key, folder)
    default = min(2048, context) if runner == "segments" else context
    extension, _ = jobs.models.single_card_extension(runner, key)
    context = max(context, extension)
    sizes = (1024, 4096) if runner == "host" and folder is None else (1 << i for i in range(10, context.bit_length()))
    text_bytes = MAX_TEXT_BYTES
    if runner == "segments" or extension > default:
        text_bytes = max(text_bytes, min(4 * context, 512 * 1024))
    return dict(input_bytes=jobs.CHAT_BYTES, context_tokens=default, max_context_tokens=context, history=True,
                fast_context_tokens=jobs.models.fast_context(key, folder) if runner == "segments" else 0,
                max_output_tokens=min(context // 2, 1024), reserve=384 if vision else 96,
                contexts=[n for n in sizes if n < context] + [context],
                token_input=runner != "host" and os.access(COUNTER, os.X_OK),
                max_text_bytes=text_bytes)


def configure(defaults, options):
    """Check load-time settings against the selected export, including API requests."""
    fields = {"context_tokens", "max_output_tokens", "input_bytes", "max_input_tokens", "history"}
    if not isinstance(options, dict) or options.keys() - fields:
        raise ValueError("Unknown chat settings.")
    if any(type(v) is not (bool if k == "history" else int) for k, v in options.items()):
        raise ValueError("Use whole numbers for limits and a boolean for history.")
    values = {**defaults, **options}
    context, output = values["context_tokens"], values["max_output_tokens"]
    if context not in defaults["contexts"]:
        raise ValueError("Select a supported context size for this model.")
    room = context - output - defaults["reserve"]
    if output < 2 or room < 1:
        raise ValueError("Leave room for the prompt and model template.")
    if "max_input_tokens" in options:
        if not defaults["token_input"] or "input_bytes" in options:
            raise ValueError("Choose one supported input unit.")
        if not 1 <= options["max_input_tokens"] <= room:
            raise ValueError(f"Use at most {room} input tokens with these settings.")
        values["input_bytes"] = defaults["max_text_bytes"]
    else:
        if (context, output) == (defaults["context_tokens"], defaults["max_output_tokens"]):
            room = max(room, defaults["input_bytes"])
        maximum = min(room, defaults["max_text_bytes"])
        if not 1 <= values["input_bytes"] <= maximum:
            raise ValueError(f"Use at most {maximum} input bytes with these settings.")
    return values


def card_stats(report):
    rows = re.findall(r"^\s*(Prefill|Generate|Decode)\s*\|\s*([\d.]+)\s*\|\s*(\d+)\s*\|",
                      report, re.M)
    # The paired sample also prints per-stage rates. Use only the first
    # pipeline table so a token traversing two cards is counted once.
    if len(rows) >= 2 and rows[0][0] == "Prefill" and rows[1][0] in ("Generate", "Decode"):
        return dict(inputs=int(rows[0][2]), tokens=int(rows[1][2]), ms=float(rows[1][1]))
    return {}


def metrics(stats):
    ms, tokens = stats.get("ms"), stats.get("tokens")
    if not ms or ms <= 0 or not tokens or tokens <= 0:
        return {}
    return dict(prefill_tokens=stats["inputs"], generation_tokens=tokens,
                generation_ms=round(ms, 2), tokens_per_second=round(tokens * 1000 / ms, 2))


class Pieces:
    """Decode partial UTF-8 and keep runtime diagnostics out of chat."""
    def __init__(self, cli, emit):
        self.cli = cli
        self.emit = emit
        self.pending = b""
        self.decoder = codecs.getincrementaldecoder("utf-8")("replace")
        self.parts = []

    def feed(self, chunk):
        self.pending += chunk
        if self.cli:
            # The CLI writes plain text followed by an ANSI-colored prompt.
            # Hold incomplete escape sequences across pipe reads.
            raw = self.pending.removesuffix(CLI_READY)
            self.pending = b""
            for size in range(min(len(raw), len(CLI_READY) - 1), 0, -1):
                if raw.endswith(CLI_READY[:size]):
                    self.pending, raw = raw[-size:], raw[:-size]
                    break
            raw = re.sub(rb"\x1b\[[0-9;]*m", b"", raw)
            self.push(self.decoder.decode(raw))
        else:
            lines = self.pending.split(b"\n")
            self.pending = lines.pop()
            for line in lines:
                match = re.search(rb"\x1eTOKEN([a-f0-9]+)$", line)
                if match:
                    self.push(self.decoder.decode(bytes.fromhex(match[1].decode())))

    def push(self, text):
        if text:
            self.parts.append(text)
            if self.emit:
                self.emit(text)

    def finish(self):
        self.push(self.decoder.decode(b"", final=True))
        return "".join(self.parts).strip()


class Worker:
    def __init__(self, runner, command, env, work):
        self.runner = runner
        self.work = Path(work)
        self.env = env
        self.image_id = None
        self.marker = CLI_READY if runner == "cli" else b"\x1eREADY\n"
        self.process = subprocess.Popen(command, cwd=work, env=env, start_new_session=True,
                                        stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                        stderr=subprocess.STDOUT, bufsize=0)

    def read(self, timeout=360, pieces=None):
        deadline = time.monotonic() + timeout
        data = bytearray()
        while not data.endswith(self.marker):
            remaining = deadline - time.monotonic()
            if remaining <= 0 or not select.select([self.process.stdout], [], [], remaining)[0]:
                raise jobs.Failed("Model timed out. Load it again.")
            part = os.read(self.process.stdout.fileno(), 8192)
            if not part or len(data) > 2**20:
                raise jobs.Failed("Model process stopped. Check device memory and model compatibility.")
            data.extend(part)
            if pieces:
                before = len(pieces.parts)
                pieces.feed(part)
                if len(pieces.parts) > before:
                    # Keep long generations alive while the model is producing tokens.
                    deadline = time.monotonic() + timeout
        return data[:-len(self.marker)].decode("utf-8", "replace")

    def request(self, line, pieces=None):
        self.process.stdin.write(line.encode("utf-8") + b"\n")
        return self.read(pieces=pieces)

    def image(self, name, media):
        # Each successful upload replaces the active features. Failed
        # uploads leave the last valid image usable by the same session.
        with tempfile.TemporaryDirectory(dir=self.work) as folder:
            stage = Path(folder)
            jobs.models.examples().prepare_input("vision", media, stage)
            result = subprocess.run([sys.executable, "-B", self.encoder, name, stage / "photo.jpg", stage],
                                    cwd=stage, env=self.env, timeout=110, stdout=subprocess.DEVNULL,
                                    stderr=subprocess.DEVNULL)
            if result.returncode:
                raise jobs.Failed("The vision encoder could not process this image.")
            features = self.work / "features"
            features.mkdir(exist_ok=True)
            self.image_id = None
            for i in range(4 if name.startswith("Qwen") else 1):
                path = stage / f"image{i}.bin"
                path.replace(features / path.name)
            self.image_id = secrets.token_hex(12)
        return self.image_id

    def ask(self, prompt, emit=None):
        pieces = Pieces(self.runner == "cli", emit)
        if self.runner == "host":
            raw = self.request(json.dumps(prompt), pieces)
            stats = json.loads(raw.rpartition("\x1eANSWER")[2])
            answer = stats.get("text", "")
        else:
            # One line per request. Only the server may issue CLI commands or
            # request a file. Replay just the current browser thread's history.
            line = " ".join(prompt.split())
            if self.runner == "cli":
                line = "User: " + line.removeprefix("User: ")
                answer = self.request(line, pieces)
                stats = card_stats(self.request("/perf"))
                if "KV cache cleared" not in self.request("/clear"):
                    raise jobs.Failed("Could not clear the conversation.")
            else:
                raw = self.request(line, pieces)
                answer, _, report = raw.partition("=== Prefill Pipeline ===")[2].rpartition("\n\nPerformance Statistics:")
                stats = card_stats(report)
                if self.image_id:
                    answer = report.partition("\x1eTEXT")[2]
                else:
                    answer = answer.replace("\n=== Decode Loop ===\n", "")
        answer = pieces.finish() or re.sub(r"\x1b\[[0-9;]*m", "", answer).strip()
        if emit and not pieces.parts and answer:
            emit(answer)
        if not answer:
            raise jobs.Failed("Empty model reply. Load the model again.")
        return answer, metrics(stats)

    def close(self):
        proc = self.process
        proc.stdin.close()
        for sig in (signal.SIGTERM, signal.SIGKILL):
            try:
                proc.wait(timeout=2)
                break
            except subprocess.TimeoutExpired:
                try:
                    os.killpg(proc.pid, sig)
                except ProcessLookupError:
                    pass
        proc.wait()
        proc.stdout.close()


def start(root, target, key, devices, stack, options):
    if not isinstance(key, str) or not key or not isinstance(devices, list):
        raise ValueError("Select an installed model and a device.")
    vision = False
    if target == "rk3588" and os.getenv("AI_CENTER_DETECTED_SOC") == "rk3588":
        import application_models
        from app_runtime import worker_env, available_kib
        from rkllm_chat import inference_slot
        if devices:
            raise ValueError("The host does not use PCIe cards.")
        item = application_models.resolve(root, "chat", key)
        if not stack.enter_context(inference_slot()):
            raise jobs.Busy("The RK3588 is already in use.")
        free = available_kib()
        if free is not None and free * 1024 < item.path.stat().st_size + 600 * 1024**2:
            raise ValueError("Insufficient memory for this model.")
        runner, name = "host", item.name
        settings = configure(limits(runner, key, item.path.parent if item.source == "package" else None), options)
        args = [root / "venvs/rknn-toolkit2/bin/python", "-u", root / "application_worker.py",
                "resident", item.path, str(settings["max_output_tokens"])]
        env, work = worker_env(root, "chat"), root
        env["RKLLM_CHAT_CONTEXT"] = str(settings["context_tokens"])
    elif target == "rk1820" and os.getenv("AI_CENTER_PCIE") == "rk1820":
        model = jobs.chat_models(images=True).get(key)
        if not model:
            raise ValueError("Select an installed RK1820 chat model.")
        job = stack.enter_context(jobs.POOL.reserve(model, devices=devices))
        devices = job["devices"]
        model = model.for_cards(len(devices))
        runner, name = model.runner, model.name
        jobs.WORK.mkdir(parents=True, exist_ok=True)
        work = stack.enter_context(tempfile.TemporaryDirectory(dir=jobs.WORK))
        env = dict(jobs.rk1820.runtime.environment(), TMPDIR=work, TERM="dumb")
        vision = model.image_chat
        if vision:
            (Path(work) / "rknn3_model_test").symlink_to(jobs.models.TOOLS / "bin/card-test")
            env.update(PATH=work + os.pathsep + env["PATH"], RKNN3_DEVICE_ID=devices[0],
                       IMAGE_FEATURE_DIR=str(Path(work) / "features"))
            if name.startswith("Qwen"):
                env.update(QWEN_VL="1", RK1820_GRID="1")
            else:
                env.update(RK1820_TAIL="1")
        settings = configure(limits(runner, key, model.folder, vision), options)
        model = model.for_context(settings["context_tokens"])
        if vision:
            env["RK1820_VISION_DIR"] = str(model.weights)
        runner = model.runner
        if model.tail_runner:
            env["RK1820_TAIL"] = "1"
        args = ["stdbuf", "-o0", "-e0", *jobs.models.chat_command(
            model, devices, settings["context_tokens"], settings["max_output_tokens"])]
        stack.callback(jobs.rk1820.refresh)
    else:
        raise ValueError("Target is unavailable.")
    worker = Worker(runner, args, env, work)
    stack.callback(worker.close)
    if "max_input_tokens" in settings:
        vocab = (model.args[0].with_suffix(".tokenizer.gguf") if runner == "cli"
                 else model.weights / (model.name + ".tokenizer.gguf"))
        counter = Worker("counter", [COUNTER, vocab], env, work)
        stack.callback(counter.close)
        counter.read(30)
        worker.counter = counter
    if vision:
        worker.encoder = model.encoder
    worker.read(150)
    return worker, dict(model=name, key=key, target=target, devices=devices, vision=vision, **settings)


class Session:
    def __init__(self, root, body):
        self.token = secrets.token_hex(24)
        self.lock = threading.Lock()
        self.done = threading.Event()
        begin = time.monotonic()
        with ExitStack() as stack:
            self.worker, self.info = start(root, body.get("target"), body.get("key"),
                                           body.get("devices", []), stack, body.get("settings", {}))
            self.last = time.monotonic()
            self.info.update(load_seconds=round(self.last - begin, 2), idle_seconds=IDLE_SECONDS)
            self.resources = stack.pop_all()

    def close(self):
        self.done.set()
        with LOCK:
            SESSIONS.pop(self.token, None)
        self.resources.close()

    def watch(self):
        while not self.done.wait(3):
            with self.lock:
                if self.done.is_set():
                    return
                if time.monotonic() - self.last >= IDLE_SECONDS or self.worker.process.poll() is not None:
                    self.close()
                    return

    def count(self, text):
        if ("max_input_tokens" not in self.info or not isinstance(text, str)
                or len(text.encode()) > self.info["max_text_bytes"]):
            raise ValueError("Token counting requires a token-based session and a short text.")
        return self._measure(text)

    def _measure(self, text):
        line = " ".join(text.replace("\0", "").split())
        if not line:
            return 0
        report = self.worker.counter.request(line)
        count = report.rpartition("\x1eCOUNT")[2].strip()
        if not count.isdecimal():
            raise jobs.Failed("Cannot count the prompt. Reload the model.")
        return int(count)

    def ask(self, body, messages, emit=None):
        if body.get("model", self.info["model"]) != self.info["model"]:
            raise ValueError("Unload the current model before changing it.")
        if len(messages[-1][1].encode()) > self.info["input_bytes"]:
            raise ValueError("Shorten the message or attachment.")
        if self.info["vision"]:
            if not self.worker.image_id or body.get("image_id") != self.worker.image_id:
                raise ValueError("Upload a picture to this chat first.")
            if any("<image>" in text for _, text in messages):
                raise ValueError("The image placeholder is reserved.")
        budget = self.info["context_tokens"] - self.info["max_output_tokens"] - self.info["reserve"]
        measure = None
        if "max_input_tokens" in self.info:
            measure = self._measure
            if self.count(messages[-1][1]) > self.info["max_input_tokens"]:
                raise ValueError("Message exceeds the configured input token limit.")
        prompt = jobs.chat_prompt(messages[-12:] if self.info["history"] else messages[-1:], budget, measure,
                                  self.info["max_text_bytes"])
        begin = time.monotonic()
        try:
            answer, stats = self.worker.ask(prompt, emit)
        except Exception:
            self.close()
            raise
        self.last = time.monotonic()
        generated = stats.get("generation_tokens", 0) + 1
        limited = (generated >= self.info["max_output_tokens"] or
                   generated + stats.get("prefill_tokens", 0) >= self.info["context_tokens"])
        return dict(id="chatcmpl-" + uuid.uuid4().hex, object="chat.completion", created=int(time.time()),
                    model=self.info["model"], devices=self.info["devices"], target=self.info["target"],
                    seconds=round(self.last - begin, 2), metrics=stats,
                    choices=[dict(index=0, finish_reason="length" if limited else "stop",
                    message=dict(role="assistant", content=answer))])


def dispatch(root, token, action, body, emit=None):
    if action == "load":
        key = body.get("key")
        if not isinstance(key, str):
            raise ValueError("Select an installed model.")
        with LOCK:
            LOADING[key] = LOADING.get(key, 0) + 1
        try:
            session = Session(root, body)
            with LOCK:
                SESSIONS[session.token] = session
        finally:
            with LOCK:
                LOADING[key] -= 1
                if not LOADING[key]:
                    del LOADING[key]
        threading.Thread(target=session.watch, daemon=True).start()
        return dict(loaded=True, token=session.token, **session.info)
    if not isinstance(token, str) or not re.fullmatch("[a-f0-9]{48}", token):
        raise ValueError("Invalid chat session.")
    with LOCK:
        session = SESSIONS.get(token)
    if not session:
        if action in ("unload", "status"):
            return dict(loaded=False)
        raise jobs.Failed("Chat session ended. Load a model to continue.")
    if action == "status":
        return dict(loaded=not session.done.is_set(), **session.info)
    if not session.lock.acquire(blocking=action == "unload"):
        raise jobs.Busy("A reply is already in progress.")
    try:
        if action == "unload":
            session.close()
            return dict(loaded=False)
        if action == "count":
            return dict(tokens=session.count(body.get("text")))
        if action == "image" and session.info["vision"] and not session.done.is_set():
            image_id = session.worker.image(session.info["model"], body.get("media"))
            session.last = time.monotonic()
            return dict(image_id=image_id)
        if action != "ask" or session.done.is_set():
            raise ValueError("Invalid chat action.")
        from rkllm_chat import _messages
        return session.ask(body, _messages(body), emit)
    finally:
        session.lock.release()


class Stream:
    """Start SSE only when the first piece is ready, preserving HTTP errors."""
    def __init__(self, handler):
        self.handler = handler
        self.started = False
        self.connected = True
        self.id = "chatcmpl-" + uuid.uuid4().hex

    def event(self, data):
        if not self.connected:
            return
        h = self.handler
        try:
            if not self.started:
                self.started = True
                h.send_response(200)
                h.send_header("Content-Type", "text/event-stream; charset=utf-8")
                h.send_header("Cache-Control", "no-store")
                h.send_header("X-Accel-Buffering", "no")
                h.send_header("Connection", "close")
                h.close_connection = True
                h.end_headers()
            payload = "[DONE]" if data is None else json.dumps(data, ensure_ascii=False)
            h.wfile.write(("data: " + payload + "\n\n").encode())
            h.wfile.flush()
        except OSError:
            # Drain the worker to its next command prompt even on disconnect.
            self.connected = False

    def token(self, text):
        self.event(dict(id=self.id, object="chat.completion.chunk",
                        choices=[dict(index=0, delta=dict(content=text), finish_reason=None)]))

    def finish(self, result):
        if "error" in result:
            self.event(result)
        else:
            final = dict(result, id=self.id, object="chat.completion.chunk")
            choice = result["choices"][0]
            final["choices"] = [dict(index=0, delta={}, finish_reason=choice["finish_reason"])]
            self.event(final)
        self.event(None)
        return True


def handle(handler, root, path, send):
    from rkllm_chat import ChatError
    if path == "/api/chat/session" and handler.command == "GET" and os.getenv("AI_CENTER_UI_ONLY") != "1":
        from application_models import INSTRUCT
        from model_packages import chat_models
        host_limits = {INSTRUCT: limits("host", INSTRUCT)}
        for info, folder in chat_models(root, "RK3588"):
            host_limits[info["key"]] = limits("host", info["key"], folder)
        cards = jobs.chat_models(images=True) if os.getenv("AI_CENTER_PCIE") == "rk1820" else {}
        return send(200, dict(devices=jobs.POOL.snapshot() if os.getenv("AI_CENTER_PCIE") == "rk1820" else [],
                              limits={runner: limits(runner) for runner in ("host", "cli", "segments")},
                              card_limits={k: limits(m.runner, k, m.folder, m.image_chat) for k, m in cards.items()},
                              placement_limits={k: {count: limits(m.runner, k, folder, m.image_chat)
                                                    for count, folder in m.placements}
                                                for k, m in cards.items() if len(m.placements) > 1},
                              host_limits=host_limits,
                              idle_seconds=IDLE_SECONDS))
    if handler.command != "POST" or os.getenv("AI_CENTER_UI_ONLY") == "1":
        return send(404, {"error": "Chat is unavailable."})
    stream = Stream(handler)

    def fail(code, message):
        data = {"error": str(message)}
        return stream.finish(data) if stream.started else send(code, data)

    try:
        size = int(handler.headers.get("Content-Length", "0"))
        maximum = 6 * 1024 * 1024 + 8192 if path == "/api/chat/session" else 1024 * 1024
        if handler.headers.get_content_type() != "application/json" or not 0 < size <= maximum:
            raise ValueError("Expected a small JSON request.")
        body = json.loads(handler.rfile.read(size))
        if not isinstance(body, dict):
            raise ValueError("Expected a JSON object.")
        token = handler.headers.get("X-Chat-Session")
        action = "ask" if path == "/api/chat" else body.get("action")
        if path != "/api/chat" and action not in ("load", "unload", "status", "image", "count"):
            raise ValueError("Invalid chat action.")
        streaming = action == "ask" and body.get("stream") is True
        result = dispatch(root, token, action, body, stream.token if streaming else None)
    except ChatError as error:
        return fail(error.status, error)
    except jobs.Busy as error:
        return fail(409, error)
    except jobs.Failed as error:
        return fail(503, error)
    except (OSError, subprocess.SubprocessError):
        return fail(503, "Cannot run the selected model. Check the installed runtime.")
    except (ValueError, RecursionError) as error:
        return fail(400, error)
    return stream.finish(result) if streaming else send(200, result)
