"""Verified RKNN3 package layouts and device-aware inference commands."""
from dataclasses import dataclass, replace
import json
import os
from pathlib import Path
import re
import sys

if __package__:
    from . import rk1820_runtime as runtime
else:
    import rk1820_runtime as runtime

MODELS = Path("/models")
SAMPLES = Path(__file__).resolve().parent / "web/assets/demos"
TOOLS = Path(os.environ.get("RK1820_TOOLS", "/data/rk1820-validation"))
DEFAULT = "Qwen2.5-0.5B-Instruct"
IMAGES = ("coffee.jpg", "chelsea.jpg", "bus.jpg")
FAST_EXPORT = "2k"


def downloaded(path):
    """Keep stock mounts readable and prefer complete, verified portal installs."""
    from model_catalog import installed_release
    candidate = installed_release(path.name)
    if candidate and (candidate / ".complete").is_file():
        return candidate
    return path


def companion(folder, legacy):
    """Use a downloaded package's own labels and filters. Keep old mounts usable."""
    selected = folder / legacy.name
    if selected.is_file() or any((p / ".complete").is_file() for p in (folder, folder.parent)):
        return selected
    return legacy


def examples():
    if __package__:
        from . import rk1820_examples
    else:
        import rk1820_examples
    return rk1820_examples

# Card counts describe a tested execution plan, independently of graph count.
SEGMENTS = {
    "Qwen3-Embedding-4B": ("embedding", (1, 2)),
    "Qwen3-4B": ("chat", (2,)),
    "Qwen3.5-4B": ("chat", (2,)),
    "InternVL3_5-4B": ("vision", (2,)),
    "Qwen3-VL-2B-Instruct": ("vision", (1, 2)),
    "Qwen3-VL-4B-Instruct": ("vision", (2,)),
}
CHAT = (
    "Qwen2.5-0.5B", "Qwen2.5-1.5B", "Qwen2.5-3B", "Qwen3-0.6B",
    "Qwen3-1.7B", "Qwen3.5-0.8B", "Qwen3.5-2B", "glm-edge-1.5b-chat",
)
MS_CHAT = (
    DEFAULT + "-w4a16-8-36352", "Qwen2.5-1.5B-Instruct-w4a16-8-10752",
    "Qwen2.5-3B-Instruct-w4a16-8-2048", "glm-edge-1.5b-chat-w4a16-8-8192",
    "HY-MT1.5-1.8B-w4a16-8-8192",
    "MiniCPM5-2B-w4a16-8-5632", "MiniCPM5-2B-w4a16-8-13312-kv-int4",
)
COMPONENTS = {
    "Qwen3-ASR-0.6B-w4a16-8-offline": ("asr", "rknn_qwen3_asr_demo"),
    "Qwen3-ASR-0.6B-w4a16-8-online": ("asr", "rknn_qwen3_asr_demo_online"),
    "SmolVLM-500M-Instruct-512x512-w4a16-8-8192": ("vision", "rknn_smol_vl_demo"),
    "PaddleOCR-VL-504x504-w4a16-8-4096-normal": ("ocr", "rknn_paddleocr_vl_demo"),
}


@dataclass(frozen=True)
class Model:
    name: str
    task: str
    counts: tuple
    folder: Path
    runner: str
    args: tuple = ()
    placements: tuple = ()

    def for_cards(self, count):
        folder = dict(self.placements).get(count, self.folder)
        return self if folder == self.folder else replace(self, folder=folder)

    @property
    def weights(self):
        return self.folder.parent if self.folder.name in ("single-card", FAST_EXPORT) else self.folder

    @property
    def encoder(self):
        if (self.weights / ".complete").is_file():
            return Path(__file__).with_name("rk1820_vlm.py")
        return self.folder / "vision.py"

    @property
    def image_chat(self):
        return (self.runner == "segments" and self.task == "vision"
                and os.access(TOOLS / "apps/chat-vl", os.X_OK))

    @property
    def packaged_chat(self):
        return (self.runner == "segments" and self.task == "chat"
                and (self.weights / ".complete").is_file())

    @property
    def tail_runner(self):
        if self.packaged_chat:
            if self.name == "Qwen3-4B" and self.folder.name != FAST_EXPORT:
                return TOOLS / "apps/chat-tail"
            return None
        if self.runner == "segments" and self.task == "chat":
            runner = self.folder / "chat-tail"
            if os.access(runner, os.X_OK):
                return runner

    def for_context(self, context):
        """Prefer normal decoding when a compatible smaller export is installed."""
        if self.runner == "cli" and context > chat_context(self.runner, self.name, self.folder):
            limit, folder = single_card_extension(self.runner, self.name)
            if context > limit:
                raise ValueError("No single-card export supports the selected context.")
            return replace(self, folder=folder, runner="segments", args=())
        if self.packaged_chat and 0 < context <= fast_context(self.name, self.folder):
            return replace(self, folder=self.folder / FAST_EXPORT)
        if self.tail_runner and not self.packaged_chat:
            for limit, folder, _ in segment_packages(self.name):
                if not (folder / "chat-tail").exists() and limit >= context:
                    return replace(self, folder=folder)
        return self

    def public(self):
        # Show the rebuilt runner alongside its original catalog package.
        source = self.folder
        if self.runner == "sample" and source.name in ("fp16", "i8", "int8"):
            source = source.parent
        if self.runner == "segments":
            if self.task == "embedding":
                source = downloaded(MODELS / "modelscope/v1.1.0/Qwen3-Embedding-4B-w4a16-8-2048")
            else:
                kind = "vlm" if self.task == "vision" else "llm"
                source = downloaded(MODELS / "lenovo/v1.2.0" / kind / self.name.removesuffix("-Instruct"))
        return dict(model=self.name, task=self.task, cards=self.counts, folder=str(self.folder), image_chat=self.image_chat,
                    catalog_folder=str(source), segmented=self.runner == "segments")


def present(paths):
    return all(p.is_file() and p.stat().st_size for p in paths)


def pair(graph):
    return graph, graph.with_suffix(".weight")


def component(folder, task, binary):
    files = TOOLS / "multicard"
    exe = files / "bin" / binary
    if not os.access(exe, os.X_OK) or (task == "asr" and not companion(folder, files / "mel_128_filters.txt").is_file()):
        return
    encoder = next(folder.glob("*-encoder.rknn" if task == "asr" else "*-vision.rknn"), None)
    decoder = next(folder.glob("*-llm.rknn"), None)
    if not encoder or not decoder:
        return
    args = [exe, *pair(encoder)]
    if task == "ocr":
        mlp = next(folder.glob("*-mlp_AR.rknn"), None)
        if not mlp:
            return
        args.append(folder / "position_embedding_model.bin")
    args.extend((*pair(decoder), decoder.with_suffix(".tokenizer.gguf"), decoder.with_suffix(".embed.bin")))
    if task == "ocr":
        args.extend((*pair(mlp), "0xff", "0xff", "0xff", SAMPLES / "ocr-sample.png", "OCR:", "504", "504"))
    else:
        args.extend(("0xff", "0xff"))
        if task == "asr":
            args.append(files / "asr_en.wav")
    if present(p for p in args if isinstance(p, Path)):
        return Model(folder.name.replace("-w4a16-8", "").replace("-512x512-8192", "").replace(
            "-504x504-4096-normal", ""), task, (1, 2), folder, "component", tuple(args))


def segment_profile(name, folder):
    """Only publish a tested window. Original position metadata can exceed the graph limit."""
    prefix = name + "-w4a16-2xRK1820-"
    meta = folder / "context.json"
    if not meta.is_file():
        return (2048, SEGMENTS[name][1]) if name in SEGMENTS and folder.name == prefix + "2048" else (0, ())
    try:
        data = json.loads(meta.read_text())
        native, compiled, verified = (data[k + "_context_tokens"] for k in ("native", "compiled", "verified"))
        cards = data.get("verified_cards", [2])
        package = folder.parent if folder.name in ("single-card", FAST_EXPORT) else folder
        published = (name in SEGMENTS and package.name == name.removesuffix("-Instruct")
                     and (package / ".complete").is_file())
        if (isinstance(cards, list) and cards and all(type(n) is int and n in (1, 2) for n in cards)
                and data["model"] == name and (published or folder.name == prefix + str(compiled))
                and all(type(n) is int for n in (native, compiled, verified))
                and 0 < verified <= compiled <= native):
            return verified, tuple(cards)
    except (OSError, KeyError, TypeError, ValueError):
        pass
    return 0, ()


def fast_context(name, folder):
    """Keep older 32K-only installs usable until the compact graphs arrive."""
    if name != "Qwen3-4B" or not folder:
        return 0
    compact = folder / FAST_EXPORT
    if segment_profile(name, compact) != (2048, (2,)):
        return 0
    files = [compact / (name + s) for s in ("_seg0.rknn", "_seg1.rknn", "_seg0.safetensors")]
    return 2048 if present([TOOLS / "apps/chat-pair", *files]) else 0


def segment_packages(name):
    vision = name.startswith("Qwen3-VL-")
    if vision or SEGMENTS.get(name, (None,))[0] == "chat":
        family = "vlm" if vision else "llm"
        root = downloaded(MODELS / "lenovo/v1.2.0" / family / name.removesuffix("-Instruct"))
        if (root / ".complete").is_file():
            # The two exports have different graphs but share the large weights.
            shared = [root / (name + s) for s in ("_seg0.weight", "_seg1.weight", ".tokenizer.gguf", ".embed.bin")]
            if not vision:
                shared.append(root / (name + "_seg0.safetensors"))
            runner = "bin/vision-pair" if vision else "apps/chat-tail" if name == "Qwen3-4B" else "apps/chat-pair"
            if present([TOOLS / runner, *shared]):
                for folder in (root, root / "single-card"):
                    limit, cards = segment_profile(name, folder)
                    if limit and present(folder / (name + s) for s in ("_seg0.rknn", "_seg1.rknn")):
                        yield limit, folder, cards
            return
    candidates = (MODELS / "multicard").glob(name + "-w4a16-2xRK1820-*")
    windows = []
    for folder in candidates:
        if folder.is_dir():
            limit, cards = segment_profile(name, folder)
            if limit:
                windows.append((limit, folder, cards))
    files = [name + suffix for suffix in
             ("_seg0.rknn", "_seg1.rknn", "_seg0.weight", "_seg1.weight", ".tokenizer.gguf", ".embed.bin")]
    if not name.startswith("Qwen3-VL-"):
        files.append(name + "_seg0.safetensors")
    if name == "Qwen3-4B":
        files.extend(("run.sh", "rknn_multicard_demo"))
    else:
        files.extend(("run.py", "inference"))
    if name in SEGMENTS and SEGMENTS[name][0] == "vision":
        files.append("vision.py")
    for limit, folder, cards in sorted(windows, reverse=True):
        if present(folder / f for f in files):
            yield limit, folder, cards


def single_card_extension(runner, name):
    """Use longer, verified segments only for resident chat on the same card."""
    if runner == "cli" and name == "Qwen3.5-2B":
        for limit, folder, cards in segment_packages(name):
            if 1 in cards:
                return limit, folder
    return 0, None


def installed():
    """Never infer single-card support from parameter count or a lone .rknn file."""
    ms = MODELS / "modelscope/v1.1.0"
    le = MODELS / "lenovo/v1.2.0"
    models = {}
    if runtime.ready():
        for label in (*MS_CHAT, *CHAT):
            graph_name = label.partition("-w4a16")[0]
            folder = downloaded((ms if label in MS_CHAT else le / "llm") / label)
            if present(folder / (graph_name + ext) for ext in
                       (".rknn", ".weight", ".embed.bin", ".tokenizer.gguf")):
                name = graph_name
                if "kv-int4" in label:
                    name += " (KV INT4)"
                if name in models:
                    name += " (ctx4096)"
                task = "translate" if name.startswith("HY-MT") else "chat"
                models[name] = Model(name, task, (1,), folder, "cli", (folder / (graph_name + ".rknn"),))
    for name, (task, counts) in SEGMENTS.items():
        if task == "vision":
            encoder = name.removesuffix("-Instruct")
            graph = downloaded(le / "vlm" / encoder) / ("vision_" + encoder + ".rknn")
            if not present((TOOLS / "bin/card-test", *pair(graph))):
                continue
        plans = {}
        for _, folder, supported in segment_packages(name):
            # Native-window packages are tested on a pair first. A larger KV
            # allocation can prevent the same two stages fitting on one card.
            for count in counts:
                if count in supported:
                    plans.setdefault(count, folder)
        if plans:
            models[name] = Model(name, task, tuple(sorted(plans)), next(iter(plans.values())),
                                 "segments", placements=tuple(plans.items()))
    for label, (task, binary) in COMPONENTS.items():
        model = component(downloaded(ms / label), task, binary)
        if model:
            models[model.name] = model
    models.update((item.name, item) for item in examples().extra())
    if runtime.ready():
        from model_packages import chat_models
        for info, folder in chat_models(Path(os.getenv("AI_CENTER_ROOT", "/data/project")), "RK1820"):
            key = info["key"]
            models[key] = Model(key, "chat", (1,), folder, "cli", (folder / "model.rknn",))
    return models


def chat_context(runner, name, folder=None):
    """Verified export limits. Both stages share a single context window."""
    if runner == "segments":
        if folder and (folder / "context.json").exists():
            limit, _ = segment_profile(name, folder)
            if not limit:
                raise ValueError("This package has no verified context window.")
            return limit
        return 2048
    if folder and folder.parent.name == "packages" and (folder / "manifest.json").is_file():
        from model_packages import describe
        return describe(folder)["context_tokens"]
    if folder and folder.name == "glm-edge-1.5b-chat":
        return 4096
    return {
        DEFAULT: 36352, "Qwen2.5-1.5B-Instruct": 10752, "Qwen2.5-3B-Instruct": 2048,
        "Qwen2.5-3B": 2048, "glm-edge-1.5b-chat": 8192,
        "MiniCPM5-2B": 5632, "MiniCPM5-2B (KV INT4)": 13312,
    }.get(name, 4096)


def chat_command(model, devices, context=1024, output=96):
    if model.runner == "segments":
        prefix = str(model.weights / model.name)
        binary = "chat-vl" if model.image_chat else "chat-pair"
        # RoPE tables depend on the export window, unlike the shared weights.
        tables = model.folder if model.folder.name == FAST_EXPORT else model.weights
        rope = tables / (model.name + "_seg0.safetensors")
        return [model.tail_runner or TOOLS / "apps" / binary, "--model", model.folder / (model.name + "_seg0.rknn"),
                "--weight", prefix + "_seg0.weight", "--vocab", prefix + ".tokenizer.gguf",
                "--embed", prefix + ".embed.bin", *(["--rope-tensor", str(rope)] if rope.is_file() else []),
                "--stage-count", "2", "--core-mask", "0xff", "--device-id", devices[0] + "#" + devices[-1],
                "--ctx-size", str(context), "--bucket-size", "128", "--predict", str(output - 1)]
    args = ["rknn3_llm_cli", "-m", *model.args, "--device-id", devices[0],
            "-c", str(context), "-n", str(output)]
    if model.name == "Qwen3.5-0.8B":
        args.extend(("--prompt-prefix", "<|im_start|>user\n", "--prompt-postfix",
                     "<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n"))
    return args


def command(model, devices, prompt, image, work):
    """Build only known commands. Each request has a private environment and cwd."""
    first, last = devices[0], devices[-1]
    env = dict(runtime.environment(), RK1820_WORK=str(work), TMPDIR=str(work), RK1820_DEVICES=first + "#" + last,
               RKNN3_VISION_DEVICE_ID=first, RKNN3_DEVICE_ID=last, MAX_NEW_TOKENS="96")
    env.pop("VERBOSE", None)
    upload = work / "photo.jpg"
    photo = upload if upload.is_file() else SAMPLES / (image or IMAGES[0])
    if model.runner == "sample":
        return examples().command(model, prompt, photo, work), env
    if model.runner == "cli":
        # A leading @ in the native CLI means read from a file.
        args = (chat_command(model, devices, chat_context(model.runner, model.name, model.folder), 1024)
                if model.task == "chat" else chat_command(model, devices))
        return [*args, "--once", "--prompt", cli_prompt(model, prompt)], env
    if model.runner == "component":
        args = list(model.args)
        if model.task == "asr":
            (work / "mel_128_filters.txt").symlink_to(companion(model.folder, TOOLS / "multicard/mel_128_filters.txt"))
            if (work / "audio.wav").is_file():
                args[-1] = work / "audio.wav"
        if model.task == "ocr" and upload.is_file():
            args[-4] = upload
        if model.task == "vision":
            args.extend((photo, prompt))
        return args, env
    model = model.for_cards(len(devices))
    if model.packaged_chat:
        # Published weights use the same resident binary as Chat. The original
        # conversion scripts are not part of a downloaded model package.
        context = min(2048, chat_context(model.runner, model.name, model.folder))
        model = model.for_context(context)
        if model.tail_runner:
            env["RK1820_TAIL"] = "1"
        return chat_command(model, devices, context, min(1024, context // 2)), env
    if model.name == "Qwen3-4B":
        env["MAX_NEW_TOKENS"] = "1023"
        return ["/bin/sh", model.folder / "run.sh", "User: " + prompt], env
    args = [sys.executable, "-B", model.folder / "run.py"]
    if model.task == "chat":
        args.extend(("--predict", "1023"))
    if model.task == "embedding":
        # The native embedding runner interprets any .txt argument as a file.
        # Only ever let it read a literal copy created in this run's workspace.
        if prompt.endswith(".txt"):
            literal = work / "input.txt"
            literal.write_text(prompt)
            prompt = str(literal)
        if len(devices) == 2:
            args.append("--dual")
        args.extend(("--output", work / "embedding.json"))
    if model.task == "vision":
        # The stock encoder always picks card 0. Use the device-aware build
        # for this child only, including when a pair excludes card 0.
        (work / "rknn3_model_test").symlink_to(TOOLS / "bin/card-test")
        env["PATH"] = str(work) + os.pathsep + env["PATH"]
        env["RKNN3_DEVICE_ID"] = first
        if (model.weights / ".complete").is_file():
            env["RK1820_VISION_DIR"] = str(model.weights)
            limit = chat_context(model.runner, model.name, model.folder)
            native = chat_command(model, devices, limit, 97)
            return [sys.executable, "-B", model.encoder, model.name, photo, work, prompt,
                    TOOLS / "bin/vision-pair", *native[1:]], env
        args.extend(("--image", photo))
    return [*args, "--", prompt], env


def cli_prompt(model, prompt):
    if model.task == "translate" and not prompt.startswith("@"):
        return prompt
    return "User: " + prompt.removeprefix("User: ")


def parse(model, prompt, output, work):
    if model.runner == "sample":
        return examples().parse(model, output, work)
    text = re.sub(r"\x1b\[[0-9;]*m", "", output)
    if model.task == "embedding":
        vector = json.loads((work / "embedding.json").read_bytes())
        if len(vector) != 2560:
            raise ValueError("Unexpected embedding size.")
        return dict(text="2560 dimensions", embedding=vector)
    if model.runner == "cli":
        answer = text.partition("\n> " + cli_prompt(model, prompt) + "\n")[2]
    elif model.runner == "component":
        marker = "rknn_session_run\n"
        if model.task == "asr":
            marker = "Final Commit Result ================\n" if model.name.endswith("-online") else "text res:\n"
        if marker not in text or "fail! ret=" in text:
            raise ValueError("The RKNN3 sample did not complete.")
        answer = text.rpartition(marker)[2].partition("--------------------Finished")[0]
    elif model.packaged_chat:
        tokens = re.findall(r"\x1eTOKEN([a-f0-9]+)\n", text)
        answer = bytes.fromhex("".join(tokens)).decode("utf-8", "replace")
    elif model.name == "Qwen3-4B":
        answer = text.partition("=== Prefill Pipeline ===")[2].partition("Performance Statistics:")[0]
        answer = answer.replace("\n=== Decode Loop ===\n", "")
    else:
        response = text.partition("Process time including model loading ")[2].partition("\n")[2]
        answer = re.split(r"\n(?:Prefill|Decode)\s+\|", response)[0]
    if not answer.strip():
        raise ValueError("No answer returned by the model.")
    return dict(text=answer.strip())
