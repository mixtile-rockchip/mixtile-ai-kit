"""Version 1 self-contained development packages, stored outside the web root."""
import base64
import hashlib
from contextlib import contextmanager
from io import BytesIO
import json
import math
import os
from pathlib import Path
import re
import shutil
import stat
import struct
import subprocess
import tempfile
import threading
from urllib.parse import parse_qs, urlsplit
import wave
import zipfile

ID = r"[a-z0-9][a-z0-9_-]{0,63}"
PACKAGE_LIMIT = 3 << 30
FILES = {"manifest.json": 16384, "model.onnx": 1 << 30, "sample.wav": 16 << 20,
         "run.py": 256 << 10, "README.md": 1 << 20, "LICENSE": 1 << 20,
         "model.rkllm": PACKAGE_LIMIT, "model.rknn": PACKAGE_LIMIT, "model.weight": PACKAGE_LIMIT,
         "model.tokenizer.gguf": 256 << 20, "model.embed.bin": PACKAGE_LIMIT}
# A runtime identifies its task, device and file layout. Native chat uses the
# resident workers and never executes a Python hook from the archive.
FORMATS = {
    "rkllm": ("chat", "RK3588", {"model.rkllm"}),
    "rknn3-llm": ("chat", "RK1820", {"model.rknn", "model.weight", "model.tokenizer.gguf", "model.embed.bin"}),
    "onnx-cpu": ("audio-separation", "CPU", {"model.onnx", "sample.wav", "run.py"}),
}
AUDIO_LIMIT = 32 << 20
LOCK = threading.Lock()
ROOT = Path(__file__).resolve().parent


class Invalid(ValueError):
    pass


def templates():
    for runtime, (task, target, required) in FORMATS.items():
        if target == "RK1820" and os.getenv("AI_CENTER_PCIE") != "rk1820":
            continue
        manifest = dict(schema=1, id="my-" + runtime, name="My " + task.replace("-", " ").title(),
                        version="1", task=task, runtime=runtime)
        if task == "chat":
            manifest.update(context_tokens=1024)
        else:
            manifest.update(sample_rate=8000, seconds=6, outputs=["Speaker 1", "Speaker 2"])
        yield dict(target=target, files=sorted(required), manifest=manifest)


def describe(folder):
    info = json.loads((folder / "manifest.json").read_bytes())
    if (not isinstance(info, dict) or info.get("schema") != 1 or not isinstance(info.get("runtime"), str)
            or info["runtime"] not in FORMATS or not isinstance(info.get("id"), str)
            or not re.fullmatch(ID, info["id"])
            or not all(isinstance(s, str) and s.strip() and len(s) <= 96 and s.isprintable()
                       for s in [info.get("name"), info.get("version")])):
        raise Invalid("Expected a v1 package with an ID, name, version and supported runtime.")
    runtime = info["runtime"]
    task, target, required = FORMATS[runtime]
    if info.get("task") != task:
        raise Invalid("The package task does not match the runtime.")
    result = {k: info[k] for k in ("id","name","version","task","runtime")}
    result["target"] = target
    if task == "chat":
        context = info.get("context_tokens", 1024)
        if type(context) is not int or not 1024 <= context <= (4096 if runtime == "rkllm" else 131072):
            raise Invalid("Check the chat export context window.")
        result["context_tokens"] = context
        result["key"] = (host_key(info["id"]) if runtime == "rkllm" else info["name"] + " [" + info["id"] + "]")
    else:
        outputs = info.get("outputs")
        if (type(info.get("sample_rate")) is not int or info["sample_rate"] not in (8000, 16000, 22050, 24000, 44100, 48000)
                or type(info.get("seconds")) is not int or not 1 <= info["seconds"] <= 12
                or not isinstance(outputs, list) or not 2 <= len(outputs) <= 4
                or not all(isinstance(s, str) and s.strip() and len(s) <= 96 and s.isprintable() for s in outputs)):
            raise Invalid("Check sample rate, duration and output labels.")
        result.update(outputs=outputs, sample_rate=info["sample_rate"], seconds=info["seconds"])
    files = []
    for name in FILES:
        path = folder / name
        if name not in required and not path.exists():
            continue
        st = path.lstat()
        if not stat.S_ISREG(st.st_mode) or not 0 < st.st_size <= FILES[name]:
            raise Invalid("Invalid package file.")
        files.append(dict(name=name, size=st.st_size))
    if {f["name"] for f in files} - required - {"manifest.json","README.md","LICENSE"}:
        raise Invalid("The files do not match the selected package runtime.")
    return dict(result, files=files)


def host_key(package_id):
    # Keep application model IDs independent of user-supplied file names.
    return hashlib.sha256(("package:" + package_id).encode()).hexdigest()


def chat_models(project, target):
    for info in installed(project):
        if info["target"] == target and info["task"] == "chat":
            yield info, project / "packages" / info["id"]


def installed(project):
    root = project / "packages"
    if root.is_symlink() or not root.is_dir():
        return []
    result = []
    for folder in sorted(root.iterdir()):
        if not re.fullmatch(ID, folder.name) or folder.is_symlink() or not folder.is_dir():
            continue
        try:
            info = describe(folder)
            if info["id"] == folder.name:
                result.append(info)
        except (OSError, ValueError):
            continue
    return result


def applications(project):
    for p in installed(project):
        if p["task"] != "audio-separation":
            continue
        yield dict(id="package-" + p["id"], package=p["id"], mode="package", state="installed",
                   model="ONNX · CPU", title=p["name"], category="Audio", art="asr",
                   action="Separate audio", description="Separate audio into individual tracks and download WAV files.")


def install(root, stream, filename=""):
    with tempfile.TemporaryDirectory(dir=root, prefix=".import-") as stage:
        folder = Path(stage) / "files"
        folder.mkdir(mode=0o755)
        stream.seek(0)
        if filename:
            if (not filename.isprintable() or not re.fullmatch(r"[^/\\]{1,96}\.rkllm", filename, re.I)):
                raise Invalid("Choose a .rkllm file or import a ZIP package.")
            stem = Path(filename).stem
            slug = re.sub("[^a-z0-9]+", "-", stem.lower()).strip("-")[:60]
            if not slug:
                slug = "model-" + hashlib.sha256(stem.encode()).hexdigest()[:12]
            info = dict(schema=1, id=slug, name=stem, version="1", task="chat", runtime="rkllm")
            (folder / "manifest.json").write_text(json.dumps(info))
            with (folder / "model.rkllm").open("xb") as out:
                shutil.copyfileobj(stream, out, 1 << 20)
        else:
            with zipfile.ZipFile(stream) as archive:
                seen = set()
                for member in archive.infolist():
                    name = member.filename
                    kind = stat.S_IFMT(member.external_attr >> 16)
                    if (name not in FILES or name in seen or kind not in (0, stat.S_IFREG)
                            or member.flag_bits & 1 or not 0 < member.file_size <= FILES[name]
                            or member.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED)):
                        raise Invalid("Use a flat ZIP with the documented package files only.")
                    seen.add(name)
                if "manifest.json" not in seen or sum(f.file_size for f in archive.infolist()) > PACKAGE_LIMIT:
                    raise Invalid("Include manifest.json and stay within 3 GiB.")
                for name in seen:
                    with archive.open(name) as src, (folder / name).open("xb") as dest:
                        shutil.copyfileobj(src, dest, 1 << 20)
                    (folder / name).chmod(0o644)
        try:
            info = describe(folder)
        except FileNotFoundError as error:
            raise Invalid("Missing package file: " + Path(error.filename).name) from error
        dest = root / info["id"]
        if dest.is_symlink() or dest.exists():
            raise FileExistsError("Package ID already installed.")
        target = info["target"]
        if target != "CPU" and target.lower() not in (os.getenv("AI_CENTER_DETECTED_SOC"), os.getenv("AI_CENTER_PCIE")):
            raise Invalid("This chat model requires " + target + ".")
        if target == "CPU":
            with (folder / "sample.wav").open("rb") as f:
                if f.read(4) != b"RIFF":
                    raise Invalid("A WAV sample is required.")
        if target == "RK3588":
            with (folder / "model.rkllm").open("rb") as f:
                if f.read(4) != bytes.fromhex("daeeb336"):
                    raise Invalid("Expected RKLLM weights for RK3588.")
        folder.rename(dest)
        return info


def decode(data, rate, seconds):
    if data.startswith(b"RIFF"):
        fmt = "wav"
    elif data.startswith(b"fLaC"):
        fmt = "flac"
    elif data.startswith(b"ID3") or data[:1] == b"\xff":
        fmt = "mp3"
    else:
        raise Invalid("Choose WAV, MP3 or FLAC audio.")
    proc = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-protocol_whitelist", "pipe",
                           "-f", fmt, "-i", "pipe:0", "-vn", "-sn", "-dn", "-t", str(seconds),
                           "-ac", "1", "-ar", str(rate), "-f", "f32le", "pipe:1"],
                          input=data, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=20,
                          **(dict(user=65534, group=65534, extra_groups=[]) if os.geteuid() == 0 else {}))
    if proc.returncode or not rate <= len(proc.stdout) <= rate * seconds * 4:
        raise Invalid("Unable to decode audio. Use at least 0.25 seconds of speech.")
    return proc.stdout


def run(folder, info, audio):
    rate, labels = info["sample_rate"], info["outputs"]
    pcm = decode(audio, rate, info["seconds"])
    size = len(pcm) // 2
    expected = 16 + size * len(labels)
    python = ROOT / "venvs/rknn-toolkit2/bin/python"
    with tempfile.TemporaryFile() as out:
        proc = subprocess.run([str(python), "-I", "-B", str(ROOT/"package_worker.py"), str(folder), str(len(labels))],
                              cwd="/", input=pcm, stdout=out, stderr=subprocess.DEVNULL,
                              timeout=100, env={"OPENBLAS_NUM_THREADS":"1", "OMP_NUM_THREADS":"1"})
        out.seek(0)
        data = out.read(expected + 1)
    if proc.returncode or len(data) != expected:
        raise Invalid("Audio runner failed. Check the model, run.py and output shape.")
    load, inference = struct.unpack("<dd", data[:16])
    if not all(math.isfinite(t) and 0 <= t <= 100000 for t in (load, inference)):
        raise Invalid("Invalid runner output.")
    tracks = []
    for i, label in enumerate(labels):
        wav = BytesIO()
        with wave.open(wav, "wb") as dest:
            dest.setparams((1, 2, rate, 0, "NONE", "not compressed"))
            dest.writeframes(data[16+i*size:16+(i+1)*size])
        tracks.append(dict(name=label, wav=base64.b64encode(wav.getvalue()).decode()))
    return dict(tracks=tracks, load_ms=load, inference_ms=inference, seconds=size / (2*rate))


@contextmanager
def exclusive():
    if not LOCK.acquire(blocking=False):
        raise BlockingIOError()
    try:
        yield
    finally:
        LOCK.release()


def handle(handler, project, path, send):
    route = re.fullmatch(r"/api/packages(?:/(" + ID + r")(?:/(sample|run|remove))?)?", path)
    if not route:
        return send(404, {"error":"Unknown package route."})
    key, action = route.groups()
    root = project / "packages"
    try:
        if root.is_symlink():
            raise Invalid("Invalid storage directory.")
        if handler.command == "GET" and not key:
            return send(200, installed(project))
        if handler.command == "GET" and key == "templates" and not action:
            return send(200, list(templates()))
        if handler.command == "POST":
            origin = handler.headers.get("Origin")
            if (handler.headers.get("X-Model-Package") != "1" or
                    (origin and urlsplit(origin).netloc != handler.headers.get("Host"))):
                return send(403, {"error":"Send a same-origin request with X-Model-Package: 1."})
            importing = key == "import" and not action
            size = int(handler.headers.get("Content-Length", "0"))
            if not 0 <= size <= (PACKAGE_LIMIT if importing else AUDIO_LIMIT):
                return send(413, {"error":"Package limit 3 GiB. Audio limit 32 MiB."})
            if importing:
                root.mkdir(exist_ok=True)
                with tempfile.TemporaryFile(dir=root) as stream:
                    while size:
                        block = handler.rfile.read(min(size, 1 << 20))
                        if not block:
                            raise Invalid("Incomplete package upload.")
                        stream.write(block)
                        size -= len(block)
                    stream.seek(0)
                    with exclusive():
                        result = install(root, stream, parse_qs(urlsplit(handler.path).query).get("filename", [""])[0])
                return send(201, result)
        if not key or not action:
            return send(404, {"error":"Unknown package route."})
        folder = root / key
        if folder.is_symlink() or not folder.is_dir():
            return send(404, {"error":"Package not installed."})
        if handler.command == "GET" and action == "sample":
            if not (folder / "sample.wav").is_file():
                return send(404, {"error":"No audio sample for this model."})
            return send(200, (folder / "sample.wav").read_bytes(), "audio/wav")
        if handler.command == "POST" and action in ("run","remove"):
            with exclusive():
                info = describe(folder)
                if info["id"] != key:
                    raise Invalid("Package ID mismatch.")
                if action == "remove":
                    if info["task"] == "chat":
                        import chat_sessions
                        with chat_sessions.LOCK:
                            if chat_sessions.in_use(info["key"]):
                                return send(409, {"error":"Unload this model in Chat before deleting it."})
                            shutil.rmtree(folder)
                    else:
                        shutil.rmtree(folder)
                    return send(200, {"removed":key})
                if os.getenv("AI_CENTER_UI_ONLY") == "1":
                    return send(409, {"error":"Inference is disabled."})
                if info["task"] != "audio-separation":
                    return send(409, {"error":"Open this model in Chat."})
                audio = handler.rfile.read(size) if size else (folder/"sample.wav").read_bytes()
                result = run(folder, info, audio)
            return send(200, result)
        return send(405, {"error":"Unsupported method."})
    except FileExistsError:
        return send(409, {"error":"Already installed. Remove the existing package or change its ID."})
    except BlockingIOError:
        return send(409, {"error":"Another package operation is running."})
    except Invalid as error:
        return send(422, {"error":str(error)})
    except subprocess.TimeoutExpired:
        return send(408, {"error":"The audio job timed out."})
    except (OSError, ValueError, RuntimeError, zipfile.BadZipFile, EOFError):
        return send(400, {"error":"Unable to read package or input. Check the ZIP and available storage."})
