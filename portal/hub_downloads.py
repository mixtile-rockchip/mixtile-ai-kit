"""Device-side public hub transfers. Only catalog entries and listed files are accepted."""
import hashlib
import ssl
import json
import os
from pathlib import Path
import re
import secrets
import stat
import shutil
import tempfile
import threading
import time
from urllib.error import HTTPError
from urllib.parse import quote, urlsplit
from urllib.request import build_opener, HTTPRedirectHandler, Request

from model_lab import BAD_MOBILE
from model_catalog import HF, MS, ZOO, REPO, save, model_network_allowed, manual_model_network, release_extension
from model_converter import ConverterError, receive_json
from model_library import valid_filename, open_regular

ROOTS = {HF:"https://huggingface.co", MS:"https://www.modelscope.cn", "mirror":"https://hf-mirror.com"}
SUFFIXES = set("rknn rkllm rknn3 rknn2 weight weights onnx data onnx_data bin gguf safetensors pt pth ckpt "
               "tflite pb model npy npz params bias rnpu tsv fst armnn pbtxt f32 jsonl xml pdmodel pdiparams vocab json txt zip gz tar 7z rar xz bz2 "
               "part dat yaml yml tokens bpe merges tokenizer encoder decoder cfg mmap blob param mnn".split())
RESERVE = 512 * 1024**2
BLOCK = 256 * 1024
READBACK_THRESHOLD = 256 * 1024**2
CHECKPOINT = 8 * 1024**2
PREFIX = "/api/hub/"
ACTIVE = {"queued", "downloading", "importing", "cancelling"}


class Issue(Exception):
    pass


class HubRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, url):
        dst = urlsplit(url)
        allowed = ("modelscope.cn", "huggingface.co", "hf.co", "hf-mirror.com", "github.com", "githubusercontent.com", "filez.com")
        if dst.scheme != "https" or dst.username or dst.port not in (443, None) or not any(
                dst.hostname == h or (dst.hostname or "").endswith("."+h) for h in allowed):
            raise Issue("redirect")
        return super().redirect_request(req, fp, code, msg, headers, url)


def remote(url, timeout, offset=0):
    return build_opener(HubRedirect()).open(Request(url, headers={
        "User-Agent": "Mixtile-AI-Center/1", "Accept-Encoding":"identity",
        **({"Range":f"bytes={offset}-"} if offset else {})}), timeout=timeout)


def public_manifest(token, data, project):
    return dict(token=token,provider=data["provider"],free=free(project),
                files=[dict(path=f["path"],size=f["size"],**({"warning":"classification"} if f.get("sha")==BAD_MOBILE else {})) for f in data["files"]])


def zoo_list(item):
    from api_center import allowed_download, ModelSourceRedirect
    url = item["url"]
    name = item["id"] + ".onnx"
    if (not item.get("direct") or item.get("format") != "ONNX" or not allowed_download(url)
            or not valid_filename(name) or name.startswith(".")):
        raise Issue("invalid")
    request = Request(url, method="HEAD", headers={"Accept-Encoding":"identity"})
    with build_opener(ModelSourceRedirect()).open(request, timeout=20) as response:
        size = int(response.headers.get("Content-Length", 0))
        if (response.status != 200 or response.headers.get_content_type() in ("text/html","application/json")
                or not 0 < size <= 2 * 1024**3):
            raise Issue("integrity")
    # The reference ONNX bundled for the MobileNetV2 recipe is pinned by stage_portal.py.
    expected = ("10c7eccc10d48a50265ed7904e00673690d56d1653a8e1e90a4b2b69e5add47a"
                if item["id"] == "mobilenetv2" and item["name"] == "mobilenetv2-12" else "")
    return dict(key=item["id"], provider=ZOO, source=ZOO, repo=item["name"],
                url=url, created=time.monotonic(),
                files=[dict(path=name, size=size, sha=expected, git="")])


def release_manifest(item, provider):
    """Build a package solely from the immutable, trusted board release index."""
    if provider not in (MS, HF) or provider != item["source"]:
        raise Issue("invalid")
    release = item["pinned"]
    repo, ref = release["repo"], release["revision"]
    chip, group = item["platforms"][0], release["directory"]
    if (repo != f"Focalcrest/{chip}-Models" or not re.fullmatch("[0-9a-f]{40}", ref)
            or set(release["files"]) != set(item["required_files"]) or not release["files"]):
        raise Issue("invalid")
    files = []
    for name, spec in release["files"].items():
        path = group + "/" + name
        if (any(not re.fullmatch(r"[a-zA-Z0-9_-][a-zA-Z0-9_.-]*", part) for part in path.split("/"))
                or (Path(path).suffix.lower()[1:] not in SUFFIXES and name != "seg_dict") or type(spec[0]) != int
                or spec[0] <= 0 or not re.fullmatch("[0-9a-f]{64}", spec[1])):
            raise Issue("invalid")
        if provider == HF:
            url = f"{ROOTS[HF]}/{repo}/resolve/{ref}/{quote(path)}"
        else:
            if len(spec) != 3:
                raise Issue("incomplete")
            url = spec[2]
            if not url.startswith(("https://modelscope.cn/models/RKNNAI/",
                                   "https://www.modelscope.cn/models/RKNNAI/")):
                raise Issue("invalid")
        files.append(dict(path=item["name"]+"/"+name, relative=name, url=url,
                          size=spec[0], sha=spec[1], git=""))
    files.sort(key=lambda f:f["path"].endswith((".rknn", ".rkllm")))
    change = release_extension(item["name"], release) if chip == "RK1820" else None
    reuse = []
    if change:
        prefix = change["folder"] + "/"
        reuse = [f for f in files if not f["relative"].startswith(prefix)]
        files = [f for f in files if f["relative"].startswith(prefix)]
        if not files or not reuse:
            raise Issue("invalid")
    return dict(key=item["id"], provider=provider, source=item["source"], repo=item["repo"],
                revision=ref, folder=item["name"], release_chip=chip, files=files, created=time.monotonic(),
                extension=change, reuse=reuse)


def install_rk1820(job, data, files):
    """Publish an intact RKNN3 directory and keep the read-only SSD tree untouched."""
    root = job.project / "rk1820"
    if root.is_symlink() or not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.-]*", data["folder"]):
        raise Issue("storage")
    root.mkdir(exist_ok=True)
    dest = root / data["folder"]
    change = data.get("extension")
    if dest.is_symlink() or dest.exists() != bool(change):
        raise Issue("storage")
    if change:
        if (dest / ".complete").read_text().strip() != change["from"]:
            raise Issue("expired")
        job.update(state="importing")
        for file in data["reuse"]:
            digest = hashlib.sha256()
            with open_regular(dest / file["relative"]) as stream:
                for block in iter(lambda: stream.read(BLOCK), b""):
                    if job.cancel.is_set():
                        raise Issue("cancelled")
                    digest.update(block)
            if digest.hexdigest() != file["sha"]:
                raise Issue("integrity")
    with tempfile.TemporaryDirectory(dir=root, prefix=".download-") as tmp:
        stage = Path(tmp)
        job.download_files(data, files, stage)
        (stage/".complete").write_text(data["revision"])
        if change:
            # Publish the whole new graph set at once. Existing sessions keep their files.
            (stage / change["folder"]).rename(dest / change["folder"])
            (stage / ".complete").replace(dest / ".complete")
        else:
            stage.rename(dest)
    job.update(state="done", installed_folder=str(dest),
               results=[dict(name=f["relative"], reused=False) for f in files])


def file_list(item, provider):
    if item.get("pinned"):
        return release_manifest(item, provider)
    if item.get("recipe"):
        from on_demand import manifest
        return manifest(item)
    if provider == ZOO:
        return zoo_list(item)
    repo = item["repo"]
    if not REPO.fullmatch(repo) or any(x.startswith(".") for x in repo.split("/")):
        raise Issue("invalid")
    ms = provider == MS
    tag, folder = item["tag"], item["folder"]
    if not re.fullmatch(r"v[0-9]+(?:[.][0-9]+)+", tag) or not valid_filename(folder):
        raise Issue("invalid")
    url = ROOTS[provider]+("/api/v1/models/"+repo+"/repo/files?Revision="+tag+"&Recursive=true"
                           if ms else "/api/models/"+repo+"/revision/"+tag+"?blobs=true")
    with remote(url, 12 if ms or provider == "mirror" else 5) as response:
        raw = response.read(8*1024**2+1)
    if len(raw) > 8*1024**2:
        raise Issue("large")
    meta = json.loads(raw)
    if ms and not meta.get("Success"):
        raise Issue("unavailable")
    revision = tag if ms else meta["sha"]
    if not ms and not re.fullmatch("[a-f0-9]{40}", revision):
        raise Issue("invalid")
    rows = meta["Data"]["Files"] if ms else meta["siblings"]
    required = [folder + "/" + name for name in item["required_files"]]
    files = {}
    for row in rows:
        path = row.get("Path" if ms else "rfilename")
        if path not in required or not path.startswith(folder+"/") or len(path)>1024 or row.get("Type")=="tree" or any(
                not valid_filename(part) or part.startswith(".") or part != part.strip()
                for part in path.split("/")):
            continue
        if Path(path).suffix.lower()[1:] not in SUFFIXES and Path(path).name != "seg_dict":
            continue
        size = row.get("Size" if ms else "size")
        if type(size) != int or not 0 < size <= 2**52:
            continue
        digest = (row.get("Sha256") if ms else (row.get("lfs") or {}).get("sha256")) or ""
        git = "" if ms or row.get("lfs") else row.get("blobId","")
        if not re.fullmatch("[a-fA-F0-9]{64}",digest):
            digest = ""
        if not re.fullmatch("[a-f0-9]{40}",git):
            git = ""
        if not digest and not git:
            continue
        files[path] = dict(path=path, size=size, sha=digest.lower(), git=git,
                           relative=path[len(folder) + 1:])
    if not required or set(required) != files.keys():
        raise Issue("incomplete")
    # Import companions first so a failed transfer does not expose a lone entry model.
    paths = sorted(required, key=lambda p: p.endswith((".rknn", ".rkllm")))
    return dict(provider=provider, revision=revision, repo=repo, source=item["source"],
                release_chip="RK1820" if item.get("platforms") == ["RK1820"] else None,
                key=item["id"], folder=folder, files=[files[p] for p in paths], created=time.monotonic())


def directory(project):
    base = project/"models"
    if base.is_symlink() or (base/".hub").is_symlink():
        raise Issue("storage")
    (base/".hub").mkdir(exist_ok=True, parents=True)
    return base/".hub"


def free(project):
    return max(0, shutil.disk_usage(directory(project)).free - RESERVE)


def with_target(record):
    """Older RKNNAI downloads recorded the chip only in the repository key."""
    if record.get("target") or not record["name"].lower().endswith((".rknn", ".rkllm")):
        return record
    chips = {m[1] for key in record.get("keys", ())
             if (m := re.search(r"RKNNAI/(RK\d{4})-", key))}
    return dict(record, target=chips.pop()) if len(chips) == 1 else record


def entries(project, *, restore_copy=False):
    root = project/"models"
    if root.is_symlink() or (root/".hub").is_symlink():
        return []
    try:
        index = json.loads((root/".hub/index.json").read_text())
    except FileNotFoundError:
        return []
    result = []
    changed = False
    for f in index:
        if valid_filename(f["name"]):
            try:
                st = (root/f["name"]).lstat()
            except FileNotFoundError:
                continue
            current = [st.st_ino, st.st_size, st.st_mtime_ns]
            if restore_copy and stat.S_ISREG(st.st_mode) and current != f["identity"] and current[1:] == f["identity"][1:]:
                # Upgrades copy the data tree for rollback. Rebind only verified copies.
                digest = hashlib.sha256()
                try:
                    with open_regular(root/f["name"]) as stream:
                        for block in iter(lambda:stream.read(BLOCK), b""):
                            digest.update(block)
                except (OSError, ConverterError):
                    continue
                if digest.hexdigest() == f["sha256"]:
                    f["identity"] = current
                    changed = True
            if current == f["identity"]:
                result.append(with_target(f))
    if changed:
        save(root/".hub/index.json",index)
    return result


def publish(project, staged, manifest, file, digest):
    """Link complete files into the same flat library as manual uploads. Never replace."""
    folder = directory(project)
    base = Path(file["path"]).name
    existing = entries(project)
    for n in range(1, 1002):
        name = base
        if n > 1:
            suffix = "-"+str(n)+Path(base).suffix
            name = Path(base).stem.encode()[:255-len(suffix.encode())].decode(errors="ignore")+suffix
        dst = folder.parent/name
        reused = False
        try:
            os.link(staged, dst)
        except FileExistsError:
            try:
                with open_regular(dst) as stream:
                    if os.fstat(stream.fileno()).st_size != file["size"]:
                        continue
                    check = hashlib.sha256()
                    for block in iter(lambda:stream.read(BLOCK), b""):
                        check.update(block)
                    if check.hexdigest() != digest:
                        continue
                    reused = True
            except (OSError, ConverterError):
                continue
        st = dst.lstat()
        keys = [manifest["key"]]
        for rec in existing:
            if rec["name"] == name:
                keys.extend(rec["keys"])
        record = dict(name=name, size=file["size"], keys=sorted(set(keys)), imported=True,
                      path=file["path"], sha256=digest, identity=[st.st_ino,st.st_size,st.st_mtime_ns])
        if manifest.get("release_chip"):
            record.update(target=manifest["release_chip"], source=manifest["source"])
        if manifest.get("recipe"):
            recipe = manifest["recipe"]
            record.update(recipe=recipe["id"], target=recipe["chip"], source=manifest["source"])
            record["keys"] = sorted(set(keys + [recipe["id"]]))
        try:
            save(folder/"index.json",[record]+[f for f in existing if f["name"]!=name])
        except OSError:
            if not reused and dst.samefile(staged):
                dst.unlink()
            raise
        return dict(name=name, reused=reused, sha256=digest)
    raise Issue("storage")


def sources(provider, allow_mirror):
    if provider not in (HF, "mirror"):
        return [provider]
    if not allow_mirror:
        return [HF] * 3
    return [provider, HF if provider == "mirror" else "mirror"] * 2


def retryable(err):
    if isinstance(err, HTTPError):
        return err.code in (408, 429, 500, 502, 503, 504)
    from http.client import HTTPException
    from urllib.error import URLError
    return isinstance(err, (TimeoutError, ConnectionError, ssl.SSLError, URLError, HTTPException, json.JSONDecodeError)) or (
        isinstance(err, Issue) and str(err) in ("short", "integrity", "unavailable", "incomplete"))


def open_file(manifest, file, provider, offset):
    if "url" in file:
        if manifest["source"] != (HF if provider == "mirror" else provider):
            raise Issue("invalid")
        url = file["url"]
        if provider == "mirror":
            url = url.replace(ROOTS[HF]+"/", ROOTS["mirror"]+"/", 1)
        timeout = 8 if provider == HF and manifest.get("mirror") and not manifest.get("route") else 60
        return remote(url, timeout, offset)
    if provider == ZOO:
        from api_center import ModelSourceRedirect, allowed_download
        url = manifest["url"]
        if not allowed_download(url):
            raise Issue("invalid")
        return build_opener(ModelSourceRedirect()).open(
            Request(url,headers={"Accept-Encoding":"identity"}),timeout=60)
    path = quote(file["path"], safe="/")
    url = ROOTS[provider]+("/models/" if provider==MS else "/")+manifest["repo"]+"/resolve/"+manifest["revision"]+"/"+path
    return remote(url, 18, offset) if offset else remote(url, 18)


def write_checked(stream, chunk):
    """Check the staged bytes on the device while a retry is still cheap."""
    start = stream.tell()
    for _ in range(2):
        stream.seek(start)
        stream.write(chunk)
        stream.flush()
        os.fdatasync(stream.fileno())
        if hasattr(os, "posix_fadvise"):
            try:
                os.posix_fadvise(stream.fileno(), start, len(chunk), os.POSIX_FADV_DONTNEED)
            except OSError:
                pass
        stream.seek(start)
        if stream.read(len(chunk)) == chunk:
            return
    raise Issue("integrity")


def transfer(project, manifest, file, cancel, progress, status=None, destination=None):
    size = file["size"]
    if free(project) < size:
        raise Issue("space")
    # Once a file succeeds, all remaining files and retries use that same endpoint.
    if manifest.get("route") or manifest["provider"] == MS:
        providers = [manifest.get("route", manifest["provider"])] * 3
    else:
        providers = sources(manifest["provider"], manifest.get("mirror", False))
    limited = {}
    with tempfile.TemporaryDirectory(dir=directory(project),prefix="part-") as tmp:
        staged = Path(tmp)/"payload"
        done = 0
        with staged.open("w+b") as out:
            for n, provider in enumerate(providers):
                if n and provider != providers[n-1] and done:
                    done = 0
                    progress(0)
                delay = max(0, limited.get(provider, 0) - time.monotonic())
                if delay:
                    if status:
                        status(provider, n+1, done, wait=int(delay)+1)
                    if cancel.wait(delay):
                        raise Issue("cancelled")
                if status:
                    status(provider, n+1, done)
                if cancel.is_set() or (n and cancel.wait(0.5 * 2**(n-1))):
                    raise Issue("cancelled")
                try:
                    with open_file(manifest,file,provider,done) as response:
                        headers = response.headers
                        if response.status == 200:
                            if done:
                                done = 0
                                progress(0)
                                if status:
                                    status(provider, n+1, 0)
                        elif (not done or response.status != 206 or
                              headers.get("Content-Range") != f"bytes {done}-{size-1}/{size}"):
                            raise Issue("integrity")
                        if (headers.get_content_type()=="text/html" or
                                int(headers.get("Content-Length",size-done))!=size-done):
                            raise Issue("integrity")
                        if not done:
                            out.seek(0)
                            out.truncate()
                            sha = hashlib.sha256()
                            git = hashlib.sha1(("blob %d\0"%size).encode()) if file["git"] else None
                        while True:
                            if cancel.is_set():
                                raise Issue("cancelled")
                            chunk_size = CHECKPOINT if size >= READBACK_THRESHOLD else BLOCK
                            block = response.read(min(chunk_size, size-done+1))
                            if not block:
                                break
                            if done+len(block)>size:
                                raise Issue("integrity")
                            if not done and (block.startswith((b"version https://git-lfs.github.com/spec",b"<!DOCTYPE html",b"<html"))
                                             or (provider == ZOO and not block.startswith(b"\x08"))):
                                raise Issue("integrity")
                            if done % (BLOCK*64)==0 and free(project) < len(block):
                                raise Issue("space")
                            if size >= READBACK_THRESHOLD:
                                write_checked(out, block)
                            else:
                                out.write(block)
                            sha.update(block)
                            if git:
                                git.update(block)
                            done += len(block)
                            progress(done)
                    if done!=size:
                        raise Issue("short")
                    if (file["sha"] and sha.hexdigest()!=file["sha"]) or (git and git.hexdigest()!=file["git"]):
                        raise Issue("integrity")
                    manifest["route"] = provider
                    break
                except Exception as exc:
                    if isinstance(exc, HTTPError) and exc.code == 429:
                        delay = (exc.headers or {}).get("Retry-After", "")
                        if re.fullmatch(r"[0-9]{1,3}", delay) and int(delay) <= 300:
                            limited[provider] = time.monotonic() + int(delay)
                    if n+1 == len(providers) or not retryable(exc):
                        if isinstance(exc,Issue) and str(exc)=="short":
                            raise Issue("integrity") from exc
                        raise
                    if done == size or isinstance(exc,Issue) and str(exc)=="integrity":
                        done = 0
                        progress(0)
            out.flush()
            os.fsync(out.fileno())
        if cancel.is_set():
            raise Issue("cancelled")
        if destination is not None:
            staged.replace(destination)
            return
        progress(None)
        return dict(publish(project, staged, manifest, file, sha.hexdigest()),provider=provider,attempts=n+1)


def problem(exc):
    if isinstance(exc, Issue):
        return str(exc)
    if isinstance(exc,HTTPError) and exc.code==429:
        return "rate"
    if isinstance(exc,HTTPError) and exc.code in (401,403):
        return "restricted"
    if isinstance(exc,OSError) and exc.errno in (13,28,30):
        return "storage"
    return "unavailable"


class HubDownloads:
    def __init__(self, project, catalog):
        self.project, self.catalog = project, catalog
        self.lock = threading.Lock()
        self.listing = threading.BoundedSemaphore(3)
        self.cache = {}
        self.job = {}
        self.cancel = threading.Event()

    def files(self, body):
        key = body.get("key")
        item = self.catalog.download_item(key)
        if not item or not (item.get("recipe") or (item["source"] in (HF, MS) and item.get("repo"))
                            or (item["source"] == ZOO and item.get("direct"))):
            raise Issue("invalid")
        allow = item["source"] == HF and (body.get("mirror") is True or bool(item.get("recipe")))
        with self.lock:
            for token, data in reversed(self.cache.items()):
                if (not item.get("pinned") and data["key"]==key and time.monotonic()-data["created"] < 300 and
                        data["mirror"] == allow):
                    return public_manifest(token,data,self.project)
        if not self.listing.acquire(False):
            raise Issue("busy")
        try:
            providers = sources(item["source"], allow)
            for index, provider in enumerate(providers):
                try:
                    data = file_list(item,provider)
                    data["mirror"] = allow
                    break
                except Exception as err:
                    if index+1==len(providers) or not retryable(err):
                        raise
                    if index:
                        time.sleep(index * 0.5)
        finally:
            self.listing.release()
        token = secrets.token_hex(16)
        with self.lock:
            while len(self.cache)>=24:
                self.cache.pop(next(iter(self.cache)))
            self.cache[token] = data
        return public_manifest(token,data,self.project)


    def start(self, body):
        # A catalog action authorizes the whole versioned package. Keep token + ids
        # for existing SDK clients that request individual files.
        if "key" in body:
            with self.lock:
                if self.job.get("state") in ACTIVE:
                    raise Issue("busy")
            manifest = self.files(body)
            body = dict(token=manifest["token"], ids=list(range(len(manifest["files"]))))
        with self.lock:
            if self.job.get("state") in ACTIVE:
                raise Issue("busy")
            token, ids = body.get("token"), body.get("ids")
            data = self.cache.get(token) if isinstance(token,str) else None
            if not data or time.monotonic()-data["created"]>1800:
                raise Issue("expired")
            if (not isinstance(ids,list) or not 1<=len(ids)<=64 or
                    any(type(n)!=int or not 0<=n<len(data["files"]) for n in ids) or len(set(ids))!=len(ids)):
                raise Issue("invalid")
            if (data.get("recipe") or data.get("release_chip")) and ids != list(range(len(data["files"]))):
                raise Issue("incomplete")
            files = [data["files"][n] for n in ids]
            total = sum(f["size"] for f in files)
            reserve = sum(p.get("size",0) for p in data.get("recipe",{}).get("outputs",[]))
            if free(self.project) < total + (max(total, reserve) if data.get("recipe") else 0):
                raise Issue("space")
            self.cancel.clear()
            self.job = dict(id=secrets.token_hex(12), state="queued",repo=data["repo"], provider=data["provider"],
                            key=data["key"], name=data.get("folder",data["repo"]),
                            count=len(data["recipe"]["outputs"]) if data.get("recipe") else len(files),
                            total=total, done=0, path=files[0]["path"], results=[])
            threading.Thread(target=self.run,args=(dict(data),files),daemon=True).start()
            return dict(self.job)

    def update(self, **fields):
        with self.lock:
            self.job.update(fields)

    def download_files(self, data, files, stage=None):
        """Transfer a package to a private staging area or the flat model library."""
        completed = 0
        results = []

        def progress(n):
            if n is None:
                self.update(state="importing")
            else:
                self.update(done=completed+n)

        def attempt(provider, number, offset, wait=0):
            self.update(provider=provider, attempt=number, resume=offset, retry_after=wait)

        for file in files:
            if self.cancel.is_set():
                raise Issue("cancelled")
            target = None
            if stage is not None:
                target = stage / file.get("relative", file["path"])
                target.parent.mkdir(exist_ok=True, parents=True)
            self.update(state="downloading", path=file["path"])
            result = transfer(self.project, data, file, self.cancel, progress, attempt, destination=target)
            completed += file["size"]
            if result is not None:
                results.append(result)
            self.update(done=completed, results=results.copy())
        if self.cancel.is_set():
            raise Issue("cancelled")

    def run(self, data, files):
        try:
            if data.get("release_chip") == "RK1820":
                return install_rk1820(self, data, files)
            if data.get("recipe"):
                from on_demand import download
                return download(self, data, files)
            self.download_files(data, files)
            self.update(state="done")
        except Exception as err:
            self.update(state="cancelled" if self.cancel.is_set() else "failed", error=problem(err))

    def manage(self, body, remove):
        """Resolve a logical package on the server. The client never supplies a path."""
        if self.job.get("state") in ACTIVE and remove:
            raise Issue("busy")
        if body.get("job"):
            key = body["job"]
            if not isinstance(key, str) or not re.fullmatch("[a-f0-9]{32}", key) or not remove:
                raise Issue("invalid")
            folder = self.project/"conversion/jobs"/key
            artifact = folder/"model.rknn"
            if (folder.resolve() != self.project.resolve()/"conversion/jobs"/key
                    or artifact.is_symlink() or not artifact.is_file()
                    or json.loads((folder/"job.json").read_bytes()).get("status") != "completed"):
                raise Issue("invalid")
            artifact.unlink()
            return {"removed":key}
        package = next((p for p in self.catalog.grouped() if p.get("id") == body.get("id") and p.get("id")), None)
        if not package:
            raise Issue("invalid")
        if "RK1820" in package["platforms"]:
            from model_catalog import mounted_package
            found = mounted_package(package)
            if not found:
                raise Issue("invalid")
            folder = Path(found)
            own = self.project/"rk1820"/package["name"]
            managed = (folder == own and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*", folder.name)
                       and not folder.is_symlink() and not folder.parent.is_symlink()
                       and (folder/".complete").is_file())
            files = [dict(name=f.relative_to(folder).as_posix(), size=f.stat().st_size)
                     for f in sorted(folder.rglob("*")) if not f.is_symlink() and f.is_file() and f.name != ".complete"]
            if remove:
                if not managed:
                    raise Issue("forbidden")
                shutil.rmtree(folder)
            return dict(files=files, managed=bool(managed))

        if not remove:
            raise Issue("invalid")
        keys = {s["id"] for s in package["sources"]}
        if package.get("recipe"):
            keys.add(package["recipe"])
        repos = {s["repository_id"] for s in package["sources"] if s.get("repository_id")}
        keep, discard = [], []
        found = False
        for row in entries(self.project):
            owners = set(row["keys"])
            match = owners & keys
            if row["path"].startswith(package.get("folder", "") + "/"):
                match |= owners & repos
            found |= bool(match)
            if not match:
                keep.append(row)
            elif owners - match:
                keep.append(dict(row, keys=sorted(owners-match)))
            else:
                discard.append(row)
        if not found:
            raise Issue("invalid")
        base = directory(self.project)
        # Stage the files on the same filesystem. Restore them if saving the index fails.
        with tempfile.TemporaryDirectory(dir=base) as tmp:
            moved = []
            try:
                for row in discard:
                    path = base.parent/row["name"]
                    st = path.lstat()
                    if not stat.S_ISREG(st.st_mode) or [st.st_ino, st.st_size, st.st_mtime_ns] != row["identity"]:
                        raise Issue("busy")
                    path.rename(Path(tmp)/path.name)
                    moved.append(path)
                save(base/"index.json", keep)
            except BaseException:
                for path in moved:
                    os.link(Path(tmp)/path.name, path)
                raise
        return {"removed":len(discard)}

    def dispatch(self, handler, route):
        if not route.startswith(PREFIX):
            return False
        action = route[len(PREFIX):]
        code = 200
        try:
            if action=="status" and handler.command=="GET":
                with self.lock:
                    result = dict(self.job)
            elif action in ("files","start","cancel","details","remove") and handler.command=="POST":
                origin = handler.headers.get("Origin")
                if (handler.headers.get("X-Hub-Request")!="1" or
                        (origin and urlsplit(origin).netloc != handler.headers.get("Host"))):
                    raise Issue("forbidden")
                if action not in ("details","remove") and not model_network_allowed(handler.headers) and not (
                        action == "cancel" and manual_model_network()):
                    raise Issue("offline")
                body = receive_json(handler)
                if action in ("details","remove"):
                    with self.lock:
                        result = self.manage(body, action=="remove")
                elif action=="files":
                    result = self.files(body)
                elif action=="start":
                    result = self.start(body)
                    code = 202
                else:
                    with self.lock:
                        if self.job.get("state") in ACTIVE and body.get("id")==self.job["id"]:
                            self.cancel.set()
                            self.job.update(state="cancelling")
                        result = dict(self.job)
            else:
                raise Issue("invalid")
        except Exception as err:
            error = "invalid" if isinstance(err,ConverterError) else problem(err)
            code = {"busy":409,"space":507,"forbidden":403,"offline":503,"expired":410,
                    "invalid":400,"restricted":403}.get(error,502)
            result = {"error":error}
        handler.send(code,json.dumps(result,ensure_ascii=False))
        return True
