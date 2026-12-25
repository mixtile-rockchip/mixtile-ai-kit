"""Run the selected local artifact in an isolated SDK process."""

import hashlib
import json
import math
import os
from pathlib import Path
import subprocess
import base64
import tempfile
import time
from urllib.parse import urlsplit

from model_catalog import wrong_board

BASE = Path(__file__).resolve().parent
BAD_MOBILE = "d256b656d75a201b879e7015229b23f4a98d527a2cdb61decc4d6389b2711078"
SAMPLES = {"cat": "chelsea.jpg", "bus": "bus.jpg", "coffee": "coffee.jpg"}


def validate_shapes(rows, limit):
    if not 1 <= len(rows) <= 64:
        raise ValueError("shape")
    count = 0
    for shape in rows:
        if len(shape) > 8 or not all(
            isinstance(n, int) and 0 < n <= 16_777_216 for n in shape
        ):
            raise ValueError("shape")
        count += math.prod(shape)
    if count > limit:
        raise ValueError("shape")


from lab_profiles import TASKS, GROUPS, profile, graph_file, roles, component

BUILTINS = """depth_anything_v2_vits_308_rk3588.rknn minilm-embed.rknn piper-en-us-decoder.rknn
piper-en-us-encoder.onnx ppocrv4_det.rknn ppocrv4_rec.rknn qwen2.5-0.5b-instruct.rkllm
qwen3.5-0.8b_vision_rk3588.rknn qwen3.5-0.8b_w8a8_rk3588.rkllm sensevoice-20s.rknn
yolov5s-640-640.rknn yolov8n-pose_rk3588.rknn yolov8s-seg.rknn zipformer-zh-en-encoder.rknn
zipformer-zh-en-decoder.rknn zipformer-zh-en-joiner.rknn""".split()
BUNDLED = BASE / "devkit-runtime/models"
REFERENCE = BASE / "official_models/mobilenet/model"
REFERENCE_SHA = "8ca5b011452261d539385b617c3f8430a13398af0c1db9de49c5cb463e8948e9"
EXTRA = {k: k + ".jpg" for k in ("plate", "face", "sam", "aerial", "dog")}
EXTRA.update(
    line="line.png", speech="speech.wav", stream="stream.wav", sound="sound.wav"
)
SAMPLES["ocr"] = "ocr-sample.png"
SAMPLE_URLS = {
    **{k: "/assets/demos/" + v for k, v in SAMPLES.items()},
    **{k: "/assets/lab-samples/" + v for k, v in EXTRA.items()},
}


def options(root):
    from model_library import valid_filename, downloads_directory
    from hub_downloads import entries

    meta = {row["name"]: row for row in entries(root)}
    rows = []
    for where, folder in [
        ("local", root / "models"),
        ("downloads", downloads_directory(root)),
        ("builtin", BUNDLED),
        ("reference", REFERENCE),
    ]:
        if os.getenv("AI_CENTER_DETECTED_SOC") in ("rk3568","rk3588") and where in ("builtin", "reference"):
            continue
        if not folder.is_dir() or folder.is_symlink():
            continue
        for p in sorted(folder.iterdir()):
            if not valid_filename(p.name) or p.name.startswith(".") or not p.is_file():
                continue
            if where == "builtin" and p.name not in BUILTINS:
                continue
            if where == "reference" and p.name != "mobilenetv2-12.rknn":
                continue
            if where != "builtin" and p.is_symlink():
                continue
            row = meta.get(p.name, {}) if where == "local" else {}
            if not row and not graph_file(p.name):
                continue
            keys = row.get("keys", [])
            origin = " ".join(keys + [row.get("path", "")])
            result = profile(p.name, origin, "ocr" if any(k in keys for k in ("rk3568-ppocrv4","rk3588-ppocrv4")) else "")
            if wrong_board(row):
                result["executable"] = False
            if result["roles"]:
                result["selected"] = component(result["task"], row.get("path", p.name))
            rows.append(
                dict(
                    name=p.name,
                    location=where,
                    sha256=row.get("sha256", ""),
                    keys=keys,
                    **result,
                )
            )
    for model, task in converted_models(root):
        rows.append(dict(name=model.key + ".rknn", location="converted", sha256=model.key, keys=[],
                         label=model.name, **profile(model.path.name, selected=task)))
    return dict(tasks=TASKS, groups=GROUPS, files=rows, samples=SAMPLE_URLS)


def converted_models(root):
    if os.getenv("AI_CENTER_DETECTED_SOC") == "rk3588":
        from app_choices import converted
        for app, model in converted(root):
            yield model, "classify" if app == "classification" else "detect"


def locate(root, name, where):
    from model_library import valid_filename, downloads_directory

    if not valid_filename(name) or name.startswith("."):
        raise ValueError("request")
    if os.getenv("AI_CENTER_DETECTED_SOC") in ("rk3568","rk3588") and where in ("builtin", "reference"):
        raise ValueError("request")
    if where == "converted":
        for model, _ in converted_models(root):
            if name == model.key + ".rknn":
                return model.path
        raise ValueError("changed")
    if where == "reference" and name == "mobilenetv2-12.rknn":
        return REFERENCE / name
    if where == "builtin" and name in BUILTINS:
        return (BUNDLED / name).resolve(strict=True)
    if where not in ("local", "downloads"):
        raise ValueError("request")
    folder = downloads_directory(root) if where == "downloads" else root / "models"
    if folder.is_symlink() or not folder.resolve().is_relative_to(root.resolve()):
        raise ValueError("request")
    return folder / name


def inspect_file(root, name, where, sha, meta):
    from model_library import open_regular

    if where == "local" and wrong_board(meta.get(name, {})):
        raise ValueError("request")
    path = locate(root, name, where)
    with open_regular(path) as stream:
        fingerprint = os.fstat(stream.fileno())
        if not 0 < fingerprint.st_size <= 8 * 1024**3:
            raise ValueError("size")
        # On boards using file-backed NPU buffers, evict only this artifact's
        # cached pages before validating it. Keep the digest check mandatory.
        expected_local = where == "local" and name in meta
        if expected_local and hasattr(os, "posix_fadvise"):
            try:
                os.posix_fadvise(stream.fileno(), 0, 0, os.POSIX_FADV_DONTNEED)
            except OSError:
                pass
        digest = hashlib.sha256()
        for block in iter(lambda: stream.read(1024**2), b""):
            digest.update(block)
            # Keep the freshly verified pages available for the worker.
            if not expected_local and hasattr(os, "posix_fadvise") and stream.tell() % (32 * 1024**2) == 0:
                try:
                    os.posix_fadvise(
                        stream.fileno(),
                        stream.tell() - 32 * 1024**2,
                        32 * 1024**2,
                        os.POSIX_FADV_DONTNEED,
                    )
                except OSError:
                    pass
    key = digest.hexdigest()
    expected = (
        name.removesuffix(".rknn") if where == "converted" else
        REFERENCE_SHA
        if where == "reference"
        else meta.get(name, {}).get("sha256") if where == "local" else None
    )
    if (
        (sha and sha != key)
        or (expected and expected != key)
        or not os.path.samestat(fingerprint, path.lstat())
    ):
        raise ValueError("changed")
    return (
        path,
        fingerprint,
        dict(
            name=name,
            location=where,
            sha256=key,
            bytes=fingerprint.st_size,
            verified=bool(expected),
            reference=where == "reference",
        ),
    )


def build_job(body, args, tmp, task, sample, kind):
    if not isinstance(body, dict):
        raise ValueError("input")
    text = body.get("text", "Hello")
    other = body.get("other", "")
    labels = body.get("labels", [])
    if not all(isinstance(x, str) and len(x) <= 2000 for x in (text, other)):
        raise ValueError("input")
    if (
        not isinstance(labels, list)
        or len(labels) > 1000
        or any(not isinstance(i, str) or len(i) > 100 for i in labels)
    ):
        raise ValueError("input")
    point = body.get("point", [0.5, 0.5])
    threshold = float(body.get("threshold", 0.25))
    if (
        len(point) != 2
        or any(not 0 <= float(k) <= 1 for k in point)
        or not 0.05 <= threshold <= 0.99
    ):
        raise ValueError("input")
    job = dict(
        task=task,
        labels=labels,
        point=list(map(float, point)),
        threshold=threshold,
        text=text,
        other=other,
        locale="zh" if body.get("locale") == "zh" else "en",
    )
    if kind in ("image", "pair", "question", "labels", "point", "audio"):
        if sample == "upload":
            data = base64.b64decode(body.get("data", ""), validate=True)
            if not 0 < len(data) <= 8 * 1024**2:
                raise ValueError("input")
            src = Path(tmp) / "upload"
            src.write_bytes(data)
        else:
            if sample not in SAMPLE_URLS or SAMPLE_URLS[sample].endswith(".wav") != (
                kind == "audio"
            ):
                raise ValueError("input")
            src = BASE / "web" / SAMPLE_URLS[sample].lstrip("/")
        job["input"] = str(src)
    if kind == "pair":
        if "secondData" in body:
            data = base64.b64decode(body["secondData"], validate=True)
            if not 0 < len(data) <= 4 * 1024**2:
                raise ValueError("input")
            second = Path(tmp) / "second"
            second.write_bytes(data)
        else:
            key = body.get("second", "dog")
            if key not in SAMPLE_URLS or SAMPLE_URLS[key].endswith(".wav"):
                raise ValueError("input")
            second = BASE / "web" / SAMPLE_URLS[key].lstrip("/")
        job["second"] = str(second)
    return job


def unsupported_unet(path):
    # RKNN 2.3.0 LCM graphs can crash at rknn_run in the bundled 2.3.2
    # runtime. Inspect the compiler tag, not a user-editable file name.
    if path.suffix.lower() != ".rknn":
        return False
    with path.open("rb") as f:
        header = f.read(4096)
    return b"2.3.0(compiler version: 2.3.0" in header


def speech_components(root, meta, name, package, task):
    """Resolve the complete, verified Center package even with shared encoders."""
    from model_catalog import Catalog
    current = meta.get(name, {})
    choices = []
    for row in Catalog(root).grouped():
        if row["platforms"] != ["RK3588"] or row["task"] != "Speech Recognition":
            continue
        if package and row["id"] != package:
            continue
        keys = {s["id"] for s in row["sources"] if s.get("repo")}
        if keys.intersection(current.get("keys", [])):
            choices.append((row, keys))
    if len(choices) != 1:
        raise ValueError("peers")
    row, keys = choices[0]
    if profile(name,row["folder"])["task"] != task:
        raise ValueError("format")
    selected = {}
    for part in row["required_files"]:
        matches = [f for f in meta.values() if keys.intersection(f["keys"])
                   and f["path"].partition("/")[2] == part]
        if len(matches) != 1:
            raise ValueError("peers")
        selected[part] = matches[0]
    return selected


def dispatch(handler, root, url):
    from app_runtime import request_worker, worker_env, Busy, available_kib
    from portal_examples import execution
    from model_library import ConverterError
    from hub_downloads import entries
    from urllib.parse import parse_qs

    if url.path != "/api/model-test":
        return False

    def reply(code, **body):
        handler.send(code, json.dumps(body, ensure_ascii=False, allow_nan=False))
        return True

    origin = handler.headers.get("Origin")
    if handler.headers.get("X-Model-Test") != "1" or (
        origin and urlsplit(origin).netloc != handler.headers.get("Host")
    ):
        return reply(403, error="origin")
    args = parse_qs(url.query)

    def arg(k, d=""):
        return args.get(k, [d])[0]

    name, where, sample = arg("name"), arg("location", "local"), arg("sample", "cat")
    try:
        size = int(handler.headers.get("Content-Length", "0"))
        if not 0 <= size <= 17 * 1024**2 or handler.headers.get("Transfer-Encoding"):
            return reply(413, error="input")
        buf = handler.rfile.read(size)
        if len(buf) != size:
            return reply(400, error="input")
        if str(handler.headers.get("Content-Type", "")).startswith("application/json"):
            body = json.loads(buf or b"{}")
        elif sample == "upload":
            body = dict(data=base64.b64encode(buf).decode())
        else:
            body = dict(text=buf.decode() or "Hello")
        if not isinstance(body, dict):
            return reply(400, error="input")
        meta = {f["name"]: f for f in entries(root)}
        details = meta.get(name, {}) if where == "local" else {}
        task = profile(name, " ".join(details.get("keys", [])), arg("task"))["task"]
        slot = (
            "grounding"
            if task in ("vqa", "chat") or name.lower().endswith(".rkllm")
            else "model-test"
        )
        with execution(slot) as cancel, tempfile.TemporaryDirectory(
            prefix="model-test-"
        ) as tmp:
            path, stat, info = inspect_file(root, name, where, arg("sha"), meta)
            info.update(sample=sample, task=task)
            if os.getenv("AI_CENTER_UI_ONLY") == "1":
                return reply(200, **info, check_only=True, reason="format")
            if task == "unsupported" or path.suffix.lower() not in (
                ".rknn",
                ".onnx",
                ".rkllm",
            ):
                return reply(422, **info, error="format")
            job = build_job(body, args, tmp, task, sample, TASKS[task][2])
            if task == "chat" and where=="local" and any(
                    "RKNNAI/RK3588-LLM-" in key for key in details.get("keys", [])):
                job["center_chat"] = True
            names = roles(task, name)
            primary = body.get("role") or (
                component(task, details.get("path", name)) if names else "main"
            )
            peers = body.get("peers", {})
            if (
                primary not in (names or ("main",))
                or not isinstance(peers, dict)
                or set(peers) != set(names) - {primary}
            ):
                return reply(400, error="peers")
            files = {primary: (path, stat, info.copy())}
            for role, data in peers.items():
                if not isinstance(data, dict):
                    raise ValueError("request")
                files[role] = inspect_file(
                    root,
                    data["name"],
                    data.get("location", "local"),
                    data.get("sha256"),
                    meta,
                )
            if len({s.st_ino for p, s, i in files.values()}) != len(files):
                raise ValueError("peers")
            assets = {}
            if task in ("paraformer", "whisper_turbo"):
                if where != "local":
                    raise ValueError("peers")
                selected = speech_components(root, meta, name, body.get("package"), task)
                main = files.pop("main")
                for part, row in selected.items():
                    record = main if row["name"] == name else inspect_file(
                        root,row["name"],"local",row["sha256"],meta)
                    if part.endswith(".rknn"):
                        files[component(task,part)] = record
                    else:
                        if record[1].st_size > 10 * 1024**2:
                            raise ValueError("size")
                        assets[part] = record
                if set(files) != {"encoder","decoder"}:
                    raise ValueError("peers")
                job["assets"] = {part:str(record[0]) for part,record in assets.items()}
            for k, (p, s, i) in files.items():
                formats = (
                    (".rkllm",)
                    if k == "language" or task == "chat"
                    else (".onnx", ".rknn")
                )
                if k == "main" and task in (
                    "translate",
                    "rerank",
                    "qa",
                    "ner",
                    "sentiment",
                ):
                    formats += (".rkllm",)
                if p.suffix.lower() not in formats:
                    raise ValueError("format")
                if p.suffix.lower() == ".onnx" and s.st_size > 768 * 1024**2:
                    raise ValueError("size")

            if body.get("vocab") and task in (
                "ner",
                "qa",
                "embed",
                "mask",
                "sentiment",
                "rerank",
                "speech",
                "zipformer",
                "ocr",
                "ocr_rec",
            ):
                data = body["vocab"]
                if not isinstance(data, dict) or not data.get("name", "").endswith(
                    ".txt"
                ):
                    raise ValueError("input")
                files["vocab"] = inspect_file(
                    root, data["name"], "local", data.get("sha256"), meta
                )
                if files["vocab"][1].st_size > 10 * 1024**2:
                    raise ValueError("size")
                job["vocab"] = str(files["vocab"][0])
            if task == "diffusion" and unsupported_unet(files["unet"][0]):
                return reply(422, **info, error="unet_version")
            info["components"] = {role: i for role, (p, s, i) in files.items()}
            info["components"].update({key:record[2] for key,record in assets.items()})
            job["paths"] = {k: str(p) for k, (p, s, i) in files.items() if k != "vocab"}
            if os.getenv("AI_CENTER_DETECTED_SOC") != "rk3568":
                free = available_kib()
                reserve = sum(
                    s.st_size * (4 if p.suffix.lower() == ".onnx" else 1.35)
                    for p, s, i in files.values()
                )
                if free is not None and free * 1024 < 512 * 1024**2 + reserve:
                    raise Busy("memory")
                job["memory"] = int(
                    min(13 * 1024**3, max(3 * 1024**3, 2 * 1024**3 + reserve))
                )
                if job.get("center_chat") or task == "whisper_turbo":
                    # The driver can map a second view of a model into the
                    # worker. Keep the separate physical memory check above.
                    job["memory"] = min(13 * 1024**3, job["memory"] + sum(
                        s.st_size for p, s, i in files.values()))
            result = Path(tmp) / "out.json"
            request = Path(tmp) / "in.json"
            request.write_text(json.dumps(job))
            env = worker_env(
                root, {"zipformer": "asr", "speech": "recordings"}.get(task, task)
            )
            cmd = [
                str(root / "venvs/rknn-toolkit2/bin/python"),
                str(BASE / "lab_engine.py"),
                str(request),
                str(result),
            ]
            import inference_clock
            trace = inference_clock.enable(Path(tmp), env)
            rc = request_worker(cmd, "", env, timeout=150, cancel=cancel)
            if rc or not result.exists():
                return reply(422, **info, error="runtime")
            for p, s, _ in (*files.values(), *assets.values()):
                if (
                    not os.path.samestat(s, p.lstat())
                    or s.st_ctime_ns != p.lstat().st_ctime_ns
                ):
                    raise ValueError("changed")
            report = json.loads(result.read_text())
            timing = inference_clock.read(trace)
            if "load_ms" in timing:
                report["load_ms"] = timing["load_ms"]
            if report.get("latency_ms") is None:
                report["latency_ms"] = timing.get("inference_ms")
            if "error" in report:
                return reply(422, **info, **report)
            if info["sha256"] == BAD_MOBILE or (
                sample == "cat"
                and task == "classify"
                and not any(
                    281 <= r["class_id"] <= 285 for r in report.get("predictions", [])
                )
            ):
                info["warning"] = "classification"
            return reply(200, **info, **report)
    except Busy:
        return reply(409, error="busy")
    except (
        ValueError,
        KeyError,
        TypeError,
        AttributeError,
        OverflowError,
        ConverterError,
        FileNotFoundError,
        IsADirectoryError,
    ) as exc:
        key = str(exc)
        if key == "changed":
            return reply(409, error=key)
        return reply(
            400, error=key if key in ("input", "size", "format", "peers") else "request"
        )
    except (OSError, subprocess.SubprocessError):
        return reply(422, error="runtime")
