"""Refresh a public RK model index without contacting providers on normal page loads."""
import concurrent.futures as futures
import json
import os
from pathlib import Path
import re
import tempfile
import threading
import time
from urllib.parse import urlencode, urlsplit, parse_qs
from urllib.request import Request, urlopen

HF, MS, ZOO, ZOO3 = "Hugging Face", "ModelScope", "RKNN Model Zoo", "RKNN3 Model Zoo"
CHIPS = ("RK3588", "RK3568", "RK1820")
QUERIES = ("rk3588", "rk3568", "rk1820", "rk182x", "rknn", "rkllm", "rk356x")
REPO = re.compile(r"[\w.-]+/[\w.-]+", re.ASCII)
RAW = "https://raw.githubusercontent.com/airockchip/"
ORIGINS = {HF: "https://huggingface.co/", MS: "https://www.modelscope.cn/models/"}
VERSION = 1
SEED = "online-models.json"
RK1820_MODELS = Path("/models")


def has_rk1820():
    return os.getenv("AI_CENTER_PCIE") == "rk1820"


def installed_release(name):
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*", name):
        return None
    return Path(os.getenv("AI_CENTER_ROOT", "/data/project")) / "rk1820" / name


def release_extension(name, release):
    """An additive release can reuse a specific, previously verified package."""
    change = release.get("extension")
    if not change or not re.fullmatch(r"[A-Za-z0-9_-]+", change["folder"]):
        return None
    root = installed_release(name)
    if not root or root.is_symlink() or (root / change["folder"]).exists():
        return None
    try:
        if (root / ".complete").read_text().strip() == change["from"]:
            return change
    except OSError:
        pass


def mounted_package(package):
    """Locate a complete RKNN3 directory on the read-only model volume."""
    folder = package["folder"]
    if package.get("name"):
        saved = installed_release(package["name"])
        if saved and (saved / ".complete").is_file():
            try:
                if all((saved / part).stat().st_size for part in package["required_files"]):
                    return str(saved)
            except OSError:
                pass
    if package.get("external"):
        path = RK1820_MODELS / "lenovo" / folder.removeprefix("RKNN3_SDK/rknn3_models/")
    else:
        path = RK1820_MODELS / "modelscope" / package["version"] / folder
    try:
        if not path.is_dir() or not path.resolve().is_relative_to(RK1820_MODELS.resolve()):
            return
        files = {}
        for item in path.rglob("*"):
            if item.is_symlink() or item.name.endswith(".part") or item.name.startswith("."):
                return
            if item.is_file():
                files[item.relative_to(path).as_posix()] = item.stat().st_size
        graphs = [name for name in files if name.endswith(".rknn")]
        if not graphs or not all(files.values()):
            return
        if package.get("external"):
            if sum(files.values()) != package.get("local_size", package["size"]) or not any(f.endswith(".weight") for f in files):
                return
        elif not package.get("required_files") or not set(package.get("local_files", package["required_files"])).issubset(files):
            return
        return str(path)
    except (OSError, RuntimeError):
        return


def wrong_board(record):
    chip = os.environ.get("AI_CENTER_DETECTED_SOC", "").upper()
    return bool(chip and record.get("target") and record["target"].upper() != chip
                and record["name"].lower().endswith((".rknn", ".rkllm")))


def manual_model_network():
    return (os.getenv("AI_CENTER_OFFLINE") == "1" and
            os.getenv("AI_CENTER_MODEL_NETWORK") == "manual")


def model_network_allowed(headers=None):
    """Offline installs can opt in only for explicit portal model requests."""
    if os.getenv("AI_CENTER_OFFLINE") != "1":
        return True
    if not manual_model_network() or not headers:
        return False
    host = headers.get("Host", "")
    return bool(host and headers.get("X-Model-Network") == "allow" and
                headers.get("Origin") in ("http://" + host, "https://" + host) and
                headers.get("Sec-Fetch-Site", "same-origin") == "same-origin")


def request(url, body=None, limit=12*1024*1024):
    data = json.dumps(body).encode() if body else None
    req = Request(url, data, {"Content-Type": "application/json", "User-Agent": "Edge-AI-Catalog/1"},
                  method="PUT" if body else "GET")
    with urlopen(req, timeout=16) as response:
        data = response.read(limit+1)
        if len(data) > limit:
            raise ValueError("oversize response")
        return data.decode("utf-8"), response.headers.get("Link", "")


def hf_pages(key, value):
    params = {key: value, "limit": 1000, "full": "true"}
    for _ in range(30):
        raw, link = request("https://huggingface.co/api/models?"+urlencode(params))
        rows = json.loads(raw)
        if not isinstance(rows, list):
            raise ValueError("unexpected response")
        yield from rows
        match = re.search(r'<([^>]+)>;\s*rel="next"', link)
        if not match:
            return
        params["cursor"] = parse_qs(urlsplit(match[1]).query)["cursor"][0]
    raise ValueError("incomplete response")


def ms_pages(term):
    for page in range(1, 151):
        raw, _ = request("https://www.modelscope.cn/api/v1/models",
                         {"PageNumber": page, "PageSize": 100, "Name": term})
        result = json.loads(raw)
        if not result.get("Success"):
            raise ValueError("invalid ModelScope response")
        data = result["Data"]
        rows = data["Models"] or []
        yield from rows
        if page*100 >= data["TotalCount"]:
            return
        if len(rows) != 100:
            raise ValueError("incomplete page")
    raise ValueError("incomplete response")


def collect(source):
    queries = ([("search", term) for term in QUERIES] + [("filter", term) for term in QUERIES]
               + [("author","RKNNAI")]) if source == HF else QUERIES
    items = {}
    for query in queries:
        for row in (hf_pages(*query) if source == HF else ms_pages(query)):
            repo = row["id"] if source == HF else row["Path"]+"/"+row["Name"]
            if not REPO.fullmatch(repo) or any(part.startswith(".") for part in repo.split("/")):
                continue
            if not row.get("private") and not row.get("Private"):
                items[repo] = row
    if not items:
        raise ValueError("empty source")
    return items


def card_chips(source, repo):
    suffix = "/raw/main/README.md" if source == HF else "/resolve/master/README.md"
    text, _ = request(ORIGINS[source]+repo+suffix, limit=512*1024)
    lines = re.findall(r"(?im)^\s*[-*]?\s*\**Supported Chips\**:\**[ \t]*(.+)$", text)
    column = None
    for line in text.splitlines():
        if not line.startswith("|"):
            column = None
            continue
        cells = [c.strip() for c in line.split("|")]
        if "Supported Chips" in cells:
            column = cells.index("Supported Chips")
        elif column is not None and column < len(cells):
            lines.append(cells[column])
    if not lines:
        lines = re.findall(r"(?im)^(?:[-*# ]*)\**(?:Target (?:platform|chip)|Supported (?:devices|platforms|SoCs)|支持平台|目标平台|支持芯片)\**[:：]\**[ \t]*(.+)$",text)
    if not lines:
        lines = re.findall(r"(?i)(?:在|适用于|支持|适配|(?:built|compiled|converted|quantized|optimized) for |runs on |tested on )\s*(RK\d{4})(?!\d)",text)
    return sorted(set(re.findall(r"(?i)RK\d{4}\w?", " ".join(lines).upper())))


def extract_chips(text):
    return [chip for chip in CHIPS if re.search(chip+r"(?!\d)", text, re.I)]


def zoo_rows(text):
    aliases = {"mobilenetv2-12": "mobilenetv2", "yolox_s": "yolox-s"}
    tasks = {"Classification": "Image Classification", "Body Pose": "Pose Estimation"}
    for row in text.splitlines():
        fields = re.split(r"(?<!\\)\|", row)
        if len(fields) != 7 or not row.startswith("|"):
            continue
        category, _, precision, links, support = (s.strip() for s in fields[1:-1])
        chips = extract_chips(support)
        if not chips:
            continue
        for file, url in re.findall(r"\[([^\]]+)\]\((https://(?:ftrg|meta)\.zbox\.filez\.com/[^)]+)\)", links):
            name = Path(file).name
            if not re.fullmatch(r"[\w.-]+\.(onnx|pb)", name):
                continue
            model, fmt = name.rsplit(".", 1)
            if model == "clip_text":
                model = url.split("/")[-2]+"-"+model
            direct = url.startswith("https://ftrg.") and fmt == "onnx"
            yield dict(id=aliases.get(model,model), name=model, source=ZOO, task=tasks.get(category,category),
                       format=fmt.upper(), platforms=chips, evidence="conversion", precision=precision,
                       url=url, direct=direct, reference="https://github.com/airockchip/rknn_model_zoo",
                       verified=False)


def rknn3_rows(text):
    tasks = ["LLM Chat", "Vision Language", "Multimodal", "Speech Recognition",
             "Text to Speech", "Embedding / Reranker", "Neural Machine Translation", "OCR",
             "Decision", "Computer Vision"]
    section = 0
    if not re.search(r"RK1820\s*/\s*RK1828", text):
        raise ValueError("missing RKNN3 platform matrix")
    for line in text.splitlines():
        heading = re.match(r"### 2\.(\d+) ", line)
        if heading:
            section = int(heading[1])
        match = re.match(r"\|\s*\[([^]]+)\]\((examples/[\w./-]+)\)", line)
        if match and 0 < section <= len(tasks) and ".." not in match[2]:
            url = "https://github.com/airockchip/rknn3-model-zoo/blob/main/"+match[2]
            yield dict(id="rknn3-"+match[2].split("/")[1],name=match[1],source=ZOO3,
                       platforms=["RK1820"],evidence="example",format="RKNN3",direct=False,
                       task=tasks[section-1],url=url,verified=False)


def task_for(name, tags):
    haystack = (name+" "+" ".join(tags)).lower()
    for task, pattern in [
        ("Speech Recognition", "asr|speech-recognition|whisper|sensevoice|zipformer"),
        ("Text to Speech", "tts|text-to-speech|cosyvoice"),
        ("OCR", "ocr"), ("Embedding / Reranker", "embed|rerank|feature-extraction"),
        ("Vision Language", "vlm|mllm|[-_]vl|vision-language|image-text-to-text"),
        ("Image Segmentation","segmentation|unet|[-_]seg"),
        ("Pose Estimation","pose"), ("Object Detection","object-detection|yolo|detector"),
        ("Image Classification","image-classification|mobilenet|resnet"),
        ("Image Generation","diffusion|text-to-image"),
        ("Neural Machine Translation","translation|hunyuan-mt|hy-mt"),
        ("LLM Chat","llm|qwen|gemma|llama|deepseek|text-generation|phi-|chatglm")]:
        if re.search(pattern,haystack):
            return task
    return "Other"


def ms_files(repo):
    url = "https://www.modelscope.cn/api/v1/models/"+repo+"/repo/files?Revision=master&Recursive=true"
    data = json.loads(request(url,limit=3*1024**2)[0])
    if not data.get("Success") or not data.get("Data"):
        raise ValueError("no file list")
    return [item["Path"] for item in data["Data"]["Files"] or [] if item.get("Type") != "tree"]


def revision(source, row):
    return str(row.get("sha" if source == HF else "LastUpdatedTime") or "")


def hub_row(source, repo, row, card=None):
    tags = [x.lower() for x in (row.get("tags") or row.get("Tags") or []) if isinstance(x,str)]
    paths = [s['rfilename'] for s in row.get('siblings',[]) if isinstance(s.get('rfilename'),str)]
    files = " ".join(f for f in paths if f.lower().endswith((".rknn",".rkllm",".onnx",".gguf",".weight")))
    name = repo.split("/")[1]
    if re.search(r"(?i)rknn(?:-toolkit|\d?1828)", name):
        return
    if source == HF and paths and not any(re.search(r"(?i)\.(?:rknn|rkllm|r8rk|gguf|onnx|safetensors|bin|zip|tar|gz|7z|bz2|xz|zst|pb|tflite|npy|pth?|weight|data|model|enc|rar|onnx_data)(?:$|[._-]\d+)",f) for f in paths):
        return
    hints = " ".join([name, files, *(x for x in tags if ":" not in x)])
    chips = extract_chips(hints)
    if ("rk1828" in hints.lower() and "rk1820" not in hints.lower()
            and not extract_chips(name+" "+files) and not card):
        return
    evidence = "repo"
    if card:
        chips = [c for c in CHIPS if c in card]
        if not chips:
            return
        evidence = "card"
    elif not chips:
        if re.search(r"(?i)rk(?:1828|357[26]|356[26]|3399|1808)|rv11\d\d",hints):
            return
        if not re.search(r"(?i)rk(?:nn|llm|182x|356x)|rockchip", hints):
            return
        evidence = "unknown"
    fmts = [k for k in ("RKLLM","RKNN","ONNX","GGUF","Safetensors") if
            k.lower() in tags or any(f.lower().endswith("."+k.lower()) for f in paths)]
    if not fmts and "rkllm" in name.lower():
        fmts = ["RKLLM"]
    return dict(id=source.split()[0].lower()+"-"+repo, name=name, source=source, repo=repo, platforms=chips,
                format=" · ".join(fmts) or "Repository", evidence=evidence, direct=False,
                task=task_for(name,tags), url=ORIGINS[source]+repo, verified=False,
                revision=revision(source,row), downloads=int(row.get("downloads") or row.get("Downloads") or 0))


def public_rows(source, repos, cards):
    rows = []
    for name, model in repos.items():
        row = hub_row(source, name, model, cards.get(name))
        if row:
            rows.append(row)
    # Keep the two existing links to upstream weights, without claiming a chip target.
    original = {HF:"meta-llama/Llama-3.2-1B-Instruct",MS:"Qwen/Qwen2.5-1.5B-Instruct"}[source]
    if original not in repos:
        rows.append(dict(id="original-"+original, name=original.split("/")[1], repo=original,
                         source=source,task="LLM conversion source",format="Safetensors",platforms=[],
                         evidence="original",direct=False,url=ORIGINS[source]+original,verified=False))
    return rows


def needs_card(source, name, model):
    entry = hub_row(source,name,model)
    return bool(entry and ("rk182x" in name.lower() or not entry["platforms"]))


def build_source(source, previous=(), permitted=None):
    if source == ZOO:
        return list(zoo_rows(request(RAW+"rknn_model_zoo/main/README.md")[0]))
    if source == ZOO3:
        return list(rknn3_rows(request(RAW+"rknn3-model-zoo/main/README.md")[0]))
    repos = collect(source)
    if permitted is not None:
        names = {item.get("repo") for item in permitted}
        repos = {name: row for name, row in repos.items() if name in names}
    cached = {r.get("repo"):r for r in previous if r.get("revision")}
    cutoff = time.monotonic()+180

    def inspect(name):
        entry = repos[name]
        known = cached.get(name)
        if known and known["revision"] == revision(source,entry):
            return known
        if time.monotonic() > cutoff:
            raise TimeoutError("source timeout")
        card = None
        if needs_card(source,name,entry):
            try:
                card = card_chips(source,name)
            except (ValueError,OSError):
                if known and known["evidence"] == "card":
                    raise
        if source == MS and hub_row(source,name,entry,card):
            try:
                entry["siblings"] = [{"rfilename":f} for f in ms_files(name)]
            except (ValueError,OSError):
                if known:
                    raise
        return hub_row(source,name,entry,card)

    with futures.ThreadPoolExecutor(3) as pool:
        rows = [item for item in pool.map(inspect,repos) if item]
    rows.extend(item for item in public_rows(source,{},{}) if item["repo"] not in repos)
    return rows


SOURCES = (ZOO, ZOO3, HF, MS)


def compose(groups, stamps):
    # Interleave the sources on the first page. Keep every repository addressable.
    def rank(item):
        name = item.get("repo","")
        return (not item["platforms"], "RK3588" not in item["platforms"],
                not name.startswith("RKNNAI/"), -item.get("downloads",0), item["name"].casefold())
    from itertools import zip_longest
    lanes = [groups[ZOO], sorted(groups[MS],key=rank), sorted(groups[HF],key=rank), groups[ZOO3]]
    rows = [row for group in zip_longest(*lanes) for row in group if row]
    for row in rows:
        row["status"] = row["evidence"]
    return dict(version=VERSION, updated=stamps, items=rows)


def restrict(rows, permitted):
    """The curated seed defines both model identity and permitted chip targets."""
    def identity(row):
        return row["source"], row["id"], row["name"], row.get("repo")
    allowed = {identity(row): row["platforms"] for row in permitted}
    result = []
    for row in rows:
        chips = [chip for chip in allowed.get(identity(row), ()) if chip in row["platforms"]]
        if chips:
            result.append(dict(row, platforms=chips))
    return result


def synchronize(old, load=None, permitted=None):
    if permitted is None:
        permitted = old["items"]
    groups, stamps, errors = {}, old["updated"].copy(), []
    def update(source):
        scope = [r for r in permitted if r["source"] == source]
        previous = restrict(old["items"], scope)
        if not scope:
            return [], True
        try:
            rows = load(source) if load else build_source(source,previous,scope)
            rows = restrict(rows, scope)
            if not rows or len(rows) < len(previous)*.6 or len({i["id"] for i in rows}) != len(rows):
                raise ValueError("incomplete source")
            return rows, True
        except Exception:
            return previous, False
    with futures.ThreadPoolExecutor(2) as pool:
        for source, (rows, ok) in zip(SOURCES,pool.map(update,SOURCES)):
            groups[source] = rows
            if ok:
                stamps[source] = int(time.time())
            else:
                errors.append(source)
    return compose(groups,stamps), errors


def save(path, data):
    with tempfile.NamedTemporaryFile("w",dir=path.parent,delete=False,encoding="utf-8") as out:
        temporary = Path(out.name)
        try:
            json.dump(data,out,ensure_ascii=False,separators=(",",":"))
            out.close()
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)


def release_sources(package, release):
    """Offer only providers that can deliver every file in the package."""
    folder, tag = package["folder"], package["version"]
    # Original IDs are stable keys in earlier local download indexes.
    # Provider URLs and repositories always come from the current release.
    for provider, prefix in ((MS, "modelscope-"), (HF, "hugging-")):
        key = next((k for k in package["sources"] if k.startswith(prefix)), None)
        if provider == MS and (not key or not all(len(v) == 3 and v[2] for v in release["files"].values())):
            continue
        repo = key[len(prefix):] if provider == MS else release["repo"]
        key = key or "hugging-" + repo
        source = dict(id=f"{key}@{tag}/{folder}", repository_id=key, repo=repo,
                      name=package["name"], source=provider, platforms=package["platforms"],
                      task=package["task"], format=package["format"], tag=tag,
                      folder=folder, url=package["entry"] if provider==MS else package["mirror"])
        yield source


class Catalog:
    def __init__(self, project):
        self.chip = os.getenv("AI_CENTER_DETECTED_SOC", "").upper()
        self.targets = {self.chip}
        if self.chip == "RK3588" and has_rk1820():
            self.targets.add("RK1820")
        self.on_demand = self.chip == "RK3568"
        self.seed = project/"web"/"assets"/SEED
        self.cache = project/"logs"/SEED
        self.lock = threading.Lock()
        self.running = False
        self.failed = []
        self.next_try = 0
        self.data = None
        self.permitted = []
        self.packages = []
        self.releases = {}
        self._other_boards = None

    def _device_rows(self, rows):
        """Keep multi-board sources usable without advertising other targets."""
        if not self.chip:
            return rows
        return [dict(row, platforms=[c for c in row["platforms"] if c in self.targets])
                for row in rows if self.targets.intersection(row["platforms"])]

    def read(self):
        if self.data is None:
            if self.on_demand:
                from on_demand import catalog
                rows = list(catalog(self.chip))
                self.data = dict(version=VERSION, updated={}, packages=rows,
                                 items=[s for r in rows for s in r["sources"]])
                return self.data
            try:
                seed = json.loads(self.seed.read_text(encoding="utf-8"))
                if seed["version"] != VERSION or not seed["items"] or not seed["updated"]:
                    raise ValueError("Invalid catalog seed")
                self.permitted = self._device_rows(seed["items"])
                self.packages = self._device_rows(seed["packages"])
                self.releases = {p["id"]:p["pinned"] for p in self.packages if p.get("pinned")}
                self.data = dict(seed, items=self.permitted, packages=self.packages)
                cache = json.loads(self.cache.read_text(encoding="utf-8"))
                if cache["version"] == VERSION and cache["updated"]:
                    rows = restrict(cache["items"], self.permitted)
                    if rows:
                        self.data = dict(self.data, updated=cache["updated"], items=rows)
            except (OSError, ValueError, KeyError, TypeError, AttributeError):
                pass
        return self.data or {"version":VERSION, "updated":{}, "items":[]}

    def grouped(self):
        """Use the Center package, not the repository, as the selectable unit."""
        if self.on_demand:
            return self.read()["packages"]
        rows = self.read()["items"]
        result = self._package_rows(rows, self.packages)
        if self.chip == "RK3588":
            from on_demand import catalog
            result.extend(catalog(self.chip))
        return result

    @staticmethod
    def _package_rows(rows, packages):
        current = {row["id"]: row for row in rows}
        result = []
        for package in packages:
            sources = []
            release = package.get("pinned")
            if release:
                package = {k:v for k,v in package.items() if k != "pinned"}
                change = release_extension(package["name"], release)
                if change:
                    package["size"] = sum(spec[0] for path, spec in release["files"].items()
                                          if path.startswith(change["folder"] + "/"))
                sources = list(release_sources(package, release))
                result.append(dict(package, entry=sources[0]["url"], sources=sources))
                continue
            for key in package["sources"]:
                row = current.get(key)
                if not row or not set(row["platforms"]).intersection(package["platforms"]):
                    continue
                item = dict(row, platforms=package["platforms"])
                if row.get("repo"):
                    tag, folder = package["version"], package["folder"]
                    item.update(id=f"{key}@{tag}/{folder}", repository_id=key, tag=tag, folder=folder,
                                url=package["mirror"] if row["source"] == HF else package["entry"],
                                format=package["format"])
                sources.append(item)
            if sources:
                sources.sort(key=lambda s: {MS:0, HF:1}.get(s["source"], 2))
                result.append(dict(package, sources=sources))
        return result

    def browse(self):
        """Add other platforms for browsing only. Downloads always use grouped()."""
        local = self.grouped()
        if self.chip not in CHIPS:
            return local
        if "RK1820" in self.targets:
            for item in local:
                if "RK1820" in item["platforms"]:
                    location = mounted_package(item)
                    if location:
                        item["mounted"] = location
        if self._other_boards is None:
            from on_demand import catalog
            seed = json.loads(self.seed.read_bytes())
            # RK3568 uses the verified recipes instead of the older ONNX entries.
            packages = [p for p in seed["packages"]
                        if "RK3568" not in p["platforms"] and not self.targets.intersection(p["platforms"])]
            others = self._package_rows(seed["items"], packages)
            for other in ("RK3568", "RK3588"):
                if self.chip != other:
                    others.extend(catalog(other))
            for package in others:
                package["browse_only"] = True
                for source in package["sources"]:
                    # Shared ONNX sources can have the same key on both chips.
                    source.pop("id", None)
            self._other_boards = others
        return local + self._other_boards

    def download_item(self, key):
        for row in self.grouped():
            for source in row["sources"]:
                if source["id"] == key:
                    if source.get("repo"):
                        item = dict(source, required_files=row["required_files"])
                        if row["id"] in self.releases:
                            item["pinned"] = self.releases[row["id"]]
                        return item
                    return source
        return None

    def refresh(self):
        try:
            data, errors = synchronize(self.read(), permitted=self.permitted)
            save(self.cache,data)
            with self.lock:
                self.data, self.failed = data, errors
        except Exception:
            self.failed = list(SOURCES)
        finally:
            with self.lock:
                self.running = False

    def dispatch(self, handler, route):
        if route not in ("/api/catalog/all","/api/catalog/browse","/api/catalog/status","/api/catalog/sync"):
            return False
        sync = route.endswith("/sync")
        if handler.command != ("POST" if sync else "GET"):
            handler.send(405,'{"error":"method"}')
            return True
        code = 200
        with self.lock:
            if sync and self.on_demand:
                code = 200
            elif sync:
                origin = handler.headers.get("Origin")
                if not model_network_allowed(handler.headers):
                    code = 503
                elif (handler.headers.get("X-Catalog-Sync") != "1" or
                      (origin and urlsplit(origin).netloc != handler.headers.get("Host"))):
                    code = 403
                elif not self.running and time.monotonic() >= self.next_try:
                    self.next_try = time.monotonic()+300
                    self.running = True
                    self.failed = []
                    threading.Thread(target=self.refresh,daemon=True).start()
                    code = 202
                elif not self.running:
                    code = 429
            data = self.read()
            if route.endswith("/browse"):
                result = self.browse()
            elif route.endswith("/all"):
                result = self.grouped()
            else:
                result = dict(updated=data["updated"], running=self.running, failed=self.failed,
                              retry=max(0, int(self.next_try-time.monotonic()+.99)))
        handler.send(code, json.dumps(result,ensure_ascii=False))
        return True


if __name__ == "__main__":
    catalog = Catalog(Path(__file__).resolve().parent)
    seed = json.loads(catalog.seed.read_text())
    new, failed = synchronize(seed)
    if failed:
        raise SystemExit("Not updated: "+", ".join(failed))
    new["packages"] = seed["packages"]
    save(catalog.seed,new)
    catalog.seed.chmod(0o644)
    print(len(new["items"]), "catalog entries")
