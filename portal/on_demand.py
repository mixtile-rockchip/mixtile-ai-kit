"""Application weights are downloaded only on a confirmed user request."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile
import time

BASE = Path(__file__).resolve().parent
SOURCES = json.loads((BASE / "sources.json").read_bytes())
ORDER = ("ModelScope", "Hugging Face", "RKNN Model Zoo", "GitHub")


def catalog(chip):
    for recipe in SOURCES:
        if chip != recipe["chip"]:
            continue
        providers = []
        for provider in ORDER:
            files = recipe["sources"].get(provider)
            if not files:
                continue
            size = sum(file["size"] for file in files)
            key = recipe["id"]
            if providers:
                key += "-source-" + str(ORDER.index(provider))
            fmt = "RKLLM" if any(f["path"].endswith(".rkllm") for f in recipe["outputs"]) else "RKNN"
            providers.append(dict(id=key, name=recipe["name"], source=provider, platforms=[chip],
                                  direct=True, format=fmt, url=files[0]["url"], size=size,
                                  task=recipe["task"], recipe=recipe["id"], mode="direct" if provider == "Hugging Face" else recipe["mode"],
                                  example=next(iter(recipe["apps"]), None)))
        yield dict(id=chip + "/" + recipe["id"], name=recipe["name"], task=recipe["task"],
                   recipe=recipe["id"], platforms=[chip], sources=providers, size=providers[0]["size"],
                   format=providers[0]["format"], version="", required_files=[p["path"] for p in recipe["outputs"]])


def manifest(item):
    from hub_downloads import Issue
    chip = os.getenv("AI_CENTER_DETECTED_SOC", "").upper()
    for recipe in SOURCES:
        if recipe["chip"] == chip and recipe["id"] == item["recipe"]:
            files = recipe["sources"][item["source"]]
            return dict(key=item["id"], repo=recipe["name"], provider=item["source"], source=item["source"],
                        created=time.monotonic(), recipe=dict(recipe, mode=item["mode"]), files=[dict(f, git="") for f in files])
    raise Issue("invalid")


def installed(recipe, records):
    """Only accept verified outputs of this recipe or an existing identical download."""
    parts = {}
    for part in recipe["outputs"]:
        for entry in records:
            if entry["path"] != part["path"] or not entry.get("sha256"):
                continue
            if (entry["sha256"] in (part.get("sha"), part.get("legacy"), part.get("release_sha")) or
                    ((recipe["mode"] == "compile" or recipe.get("accept_compiled")) and entry.get("recipe") == recipe["id"]
                     and entry.get("target") == recipe["chip"])):
                parts[part["role"]] = entry
                break
        else:
            return {}
    return parts


def link_models(project, recipe, records):
    """Expose a checked model to the original native worker without moving user files."""
    if recipe["chip"] != "RK3588" or not recipe["apps"] or recipe["apps"][0] in ("ocr", "asr"):
        return
    directory = project / ".app-models"
    if directory.is_symlink():
        raise ValueError("Invalid application directory")
    directory.mkdir(exist_ok=True)
    for record in installed(recipe, records).values():
        path = directory / record["path"]
        target = Path("../models") / record["name"]
        if path.is_symlink() and path.readlink() == target:
            continue
        with tempfile.TemporaryDirectory(dir=directory) as work:
            alias = Path(work) / "model"
            alias.symlink_to(target)
            alias.replace(path)


def compile_model(project, work, model, cancel):
    from hub_downloads import Issue
    env = dict(os.environ, OMP_NUM_THREADS="1", MKL_NUM_THREADS="1", OPENBLAS_NUM_THREADS="1",
               TMPDIR=str(work), PYTHONDONTWRITEBYTECODE="1")
    command = [str(project / "venvs/rknn-toolkit2/bin/python"), str(BASE / "compile_download.py"),
               os.environ["AI_CENTER_DETECTED_SOC"], model.stem, str(model)]
    with (project / "logs/download-conversion.log").open("ab") as log:
        with subprocess.Popen(command, cwd=work, env=env, stdout=log, stderr=subprocess.STDOUT) as proc:
            end = time.monotonic() + 900
            while proc.poll() is None:
                if cancel.wait(.5) or time.monotonic() > end:
                    proc.kill()
                    proc.wait()
                    raise Issue("cancelled" if cancel.is_set() else "conversion")
            if proc.returncode:
                raise Issue("conversion")


def extract(archive, work, outputs, cancel):
    from hub_downloads import Issue
    needed = {p["member"]:p for p in outputs}
    with tarfile.open(archive, "r|bz2") as tar:
        for entry in tar:
            if cancel.is_set():
                raise Issue("cancelled")
            if not entry.isfile():
                continue
            part = needed.pop(Path(entry.name).name, None)
            if part:
                if entry.size != part["size"]:
                    raise Issue("integrity")
                with (work / part["path"]).open("xb") as out:
                    shutil.copyfileobj(tar.extractfile(entry), out)
            if not needed:
                return
    raise Issue("incomplete")


def download(job, data, files):
    from hub_downloads import Issue, directory, entries, publish
    project, cancel = job.project, job.cancel
    recipe = data["recipe"]
    with tempfile.TemporaryDirectory(dir=directory(project), prefix="prepare-") as folder:
        work = Path(folder)
        job.download_files(data, files, work)
        job.update(state="importing", preparing=recipe["mode"])
        if recipe["mode"] == "archive":
            extract(work / files[0]["path"], work, recipe["outputs"], cancel)
        if recipe["mode"] == "compile":
            for file in files:
                job.update(path=file["path"])
                compile_model(project, work, work / file["path"], cancel)

        verified = []
        for part in recipe["outputs"]:
            path = work / part["path"]
            if not path.is_file() or not path.stat().st_size or path.is_symlink():
                raise Issue("incomplete")
            with path.open("rb") as stream:
                if path.suffix == ".rknn" and stream.read(4) != b"RKNN":
                    raise Issue("integrity")
                stream.seek(0)
                digest = hashlib.sha256()
                for block in iter(lambda: stream.read(1024*1024), b""):
                    digest.update(block)
            sha = digest.hexdigest()
            if part.get("sha") and sha != part["sha"]:
                raise Issue("integrity")
            verified.append((path, dict(path=path.name, size=path.stat().st_size), sha))
        if cancel.is_set():
            raise Issue("cancelled")
        results = [publish(project, path, data, file, sha) for path, file, sha in verified]
        link_models(project, recipe, entries(project))
        job.update(results=results, state="done")
