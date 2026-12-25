"""SDK task selection. No external scripts or arbitrary filesystem paths."""

import re

# Task labels, input kind and required named components. A match is a routing
# suggestion only. The actual graph contract is checked inside the worker.
TASKS = {
    "interest": ("图像特征点", "Interest points", "image"),
    "similarity": ("图片相似度", "Image similarity", "pair"),
    "detect": ("目标检测", "Object detection", "image"),
    "classify": ("图片分类", "Image classification", "image"),
    "pose": ("姿态估计", "Pose estimation", "image"),
    "segment": ("实例分割", "Instance segmentation", "image"),
    "semantic": ("语义分割", "Semantic segmentation", "image"),
    "sam": ("交互分割", "Prompted segmentation", "point"),
    "obb": ("旋转目标检测", "Oriented boxes", "image"),
    "face": ("人脸关键点", "Face landmarks", "image"),
    "plate": ("车牌识别", "Plate recognition", "image"),
    "depth": ("深度估计", "Depth estimation", "image"),
    "superres": ("图像超分辨率", "Super resolution", "image"),
    "orientation": ("文字方向", "Text orientation", "image"),
    "ocr_det": ("文字检测", "Text detection", "image"),
    "ocr_rec": ("文字识别", "Text recognition", "image"),
    "ocr": ("OCR 文字提取", "OCR pipeline", "image"),
    "clip": ("图文匹配", "Image-text ranking", "labels"),
    "world": ("开放词汇检测", "Open-vocabulary detection", "labels"),
    "vqa": ("视觉问答", "Visual question answering", "question"),
    "diffusion": ("文生图", "Image generation", "prompt"),
    "chat": ("对话", "Chat", "prompt"),
    "translate": ("翻译", "Translation", "prompt"),
    "embed": ("语义相似度", "Semantic similarity", "compare"),
    "rerank": ("文本重排", "Document ranking", "compare"),
    "sentiment": ("情感分类", "Sentiment", "prompt"),
    "qa": ("阅读理解", "Extractive QA", "compare"),
    "ner": ("实体识别", "Named entities", "prompt"),
    "mask": ("填空", "Masked language", "prompt"),
    "tts": ("语音合成", "Speech synthesis", "prompt"),
    "mms": ("MMS 语音合成", "MMS speech synthesis", "prompt"),
    "audio": ("声音分类", "Audio classification", "audio"),
    "speech": ("语音转写", "Speech recognition", "audio"),
    "paraformer": ("Paraformer 语音转写", "Paraformer transcription", "audio"),
    "whisper_turbo": ("Whisper Turbo 语音转写", "Whisper Turbo transcription", "audio"),
    "zipformer": ("Zipformer 语音转写", "Zipformer transcription", "audio"),
    "whisper": ("Whisper 语音转写", "Whisper transcription", "audio"),
    "vad": ("语音活动检测", "Voice activity", "audio"),
    "unsupported": ("需选择模型任务", "Select a task", "none"),
}
RULES = [
    ("interest", "xfeat"),
    ("similarity", "siglip|auraface|face.?embed|arcface|facenet"),
    ("sam", "mobile[_-]?sam|segment.anything"),
    ("world", "yolo.?world"),
    ("clip", "clip[_-]|clip\\."),
    ("orientation", "ppocr.*cls"),
    ("ocr_det", "ocr.*det"),
    ("ocr_rec", "ocr.*rec"),
    ("face", "retinaface"),
    ("plate", "lprnet"),
    ("depth", "depth"),
    ("superres", "superres|real.?esr"),
    ("semantic", "lite.?seg|deeplab|cityscapes"),
    ("pose", "pose"),
    ("obb", "obb"),
    ("segment", "seg"),
    ("detect", "yolo|ppyolo|object.detection"),
    ("classify", "resnet|fastvit|mobilenet|classifi|convnext"),
    ("mms", "mms.tts"),
    ("audio", "yamnet"),
    ("whisper", "whisper"),
    ("zipformer", "zipformer|epoch-99"),
    ("vad", "silero|[-_]vad"),
    ("speech", "asr|sensevoice|wav2vec|paraformer|speech.recognition"),
    ("tts", "tts|cosyvoice|supertonic|piper|speech.synthesis|text.to.speech"),
    ("translate", "translate|translation|lite.transformer|hy.mt|hunyuan.mt"),
    ("diffusion", "diffusion|unet|lcm|dreamshaper|image.generation|pixart|sd15"),
    ("rerank", "rerank|ms.marco"),
    ("sentiment", "sst.2|sentiment"),
    ("ner", "bert.*ner"),
    ("qa", "squad"),
    ("embed", "embed|bge|mini.?lm|sentence.transform"),
    ("mask", "bert"),
    (
        "vqa",
        "vision|vlm|[-_.]vl|qwen[23].?vl|internvl|minicpm.v|multimodal|ocr|visual|wevis",
    ),
    ("chat", "gguf|rkllm|qwen|llama|gemma|chat|deepseek|baichuan|phi-|glm|mistral|llm"),
]
GROUPS = {
    "sam": ("encoder", "decoder"),
    "clip": ("image", "text"),
    "world": ("detector", "text"),
    "vqa": ("vision", "language"),
    "ocr": ("det", "rec"),
    "whisper": ("encoder", "decoder"),
    "zipformer": ("encoder", "decoder", "joiner"),
    "mms": ("encoder", "decoder"),
    "tts": ("encoder", "decoder"),
    "translate": ("encoder", "decoder"),
    "diffusion": ("unet", "vae", "text"),
}


# Resolve specific exports before generic names such as "vision", "seg" or "tts".
EXPORT_RULES = [
    ("paraformer", "rk3588-asr-paraformer|paraformer-fp16-1"),
    ("whisper_turbo", "whisper-large-v3-turbo"),
    ("vqa", r"qwen3\.5-0\.8b_w8a8_rk3588"),
    ("interest", "xfeat"),
    ("clip", "(?=.*immch)(?=.*clip)"),
    ("similarity", "auraface|siglip"),
    ("vqa", "deepseek-?ocr"),
    ("world", "yolo[_-]world"),
    ("diffusion", "lcm|diffusion"),
    ("zipformer", "epoch-99|zipformer"),
    ("whisper", "whisper"),
    ("mms", "mms[_-]tts"),
    ("speech", "gigaam"),
    ("ocr_det", "(?=.*ppocr)(?=.*det)"),
    ("ocr_rec", "(?=.*ppocr)(?=.*rec)"),
    ("tts", "paroli|kokoro|laya-|voxcpm"),
    ("vqa", "vision|[-_]vl[-_.]|qwen[23].?vl|internvl|smolvlm|multimodal|minicpm.v|deepseek.ocr"),
]


def route(name, origin=""):
    hint = f"{origin} {name}".lower()
    for task, pattern in EXPORT_RULES:
        if task == "whisper" and "rkllm" in name.lower():
            continue
        if re.search(pattern, hint):
            return task
    return next((task for task, pattern in RULES if re.search(pattern, hint)), "unsupported")


def roles(task, name):
    if name.lower().endswith((".rkllm", ".gguf")) and task in ("translate", "tts"):
        return ()
    return GROUPS.get(task, ())


def component(task, name):
    n = name.lower()
    if task == "vqa":
        return "language" if n.endswith(".rkllm") else "vision"
    if task in ("world", "clip"):
        return "text" if "text" in n else ("detector" if task == "world" else "image")
    if task == "ocr":
        return "rec" if "rec" in n else "det"
    if task == "diffusion":
        return "vae" if "vae" in n else "text" if "text" in n or "clip" in n else "unet"
    if task == "zipformer" and "join" in n:
        return "joiner"
    return "decoder" if "dec" in n else "encoder"


def graph_file(name):
    return name.lower().endswith((".rknn", ".onnx", ".rkllm", ".gguf"))


def profile(name, origin="", selected=""):
    task = selected if selected in TASKS else route(name, origin)
    missing = roles(task, name)
    return dict(
        task=task,
        roles=missing,
        selected=component(task, name) if missing else "",
        executable=graph_file(name),
        origin=origin[:240],
    )
