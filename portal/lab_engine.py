"""Run typed inference adapters in the SDK's disposable Toolkit2 worker."""

import base64
import contextlib
import json
import math
import os
from pathlib import Path
import re
import sys
import time

import cv2
import numpy as np

BASE = Path(__file__).resolve().parent
DATA = BASE / "lab_data"
from sdk_inference import ZOO
import application_worker
from lab_profiles import TASKS

SDK = Path(application_worker.__file__).resolve().parent
KIT = SDK / "devkit/rknn"
RUNTIME = SDK / "devkit-runtime"
cv2.setNumThreads(2)
COCO = (
    (SDK / ZOO / "examples/yolo26/model/coco_80_labels_list.txt")
    .read_text()
    .strip()
    .splitlines()
)
MEAN = [123.675, 116.28, 103.53]
STD = [58.395, 57.12, 57.375]


def image(src):
    from PIL import Image, ImageOps

    with Image.open(src, formats=["JPEG", "PNG", "WEBP"]) as im:
        if im.width * im.height > 12000000 or getattr(im, "n_frames", 1) != 1:
            raise ValueError("input")
        frame = np.asarray(ImageOps.exif_transpose(im).convert("RGB"))
    return cv2.cvtColor(frame, cv2.COLOR_RGB2BGR)


def preview(frame):
    if max(frame.shape) > 1400:
        scale = 1400 / max(frame.shape)
        frame = cv2.resize(
            frame, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA
        )
    ok, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 90])
    if not ok:
        raise ValueError("input")
    return base64.b64encode(buf).decode()


def probs(x):
    x = np.asarray(x, np.float32)
    exp = np.exp(x - x.max(axis=-1, keepdims=True))
    return exp / np.maximum(exp.sum(axis=-1, keepdims=True), 1e-9)


def sigmoid(x):
    return 1 / (1 + np.exp(-np.clip(x, -60, 60)))


def rank(values, names, top=5):
    return [
        dict(
            class_id=int(i),
            **{"class": names[i] if i < len(names) else "#" + str(i)},
            score=float(values[i]),
        )
        for i in np.argsort(-values)[:top]
    ]


class Graph:
    def __init__(self, path, ctx):
        self.path = path
        self.cpu = path.suffix.lower() == ".onnx"
        if self.cpu:
            import onnx, onnxruntime as ort
            from converter_worker import messages_with_tensors

            data = path.read_bytes()
            model = onnx.load_from_string(data)
            if any(
                t.data_location == onnx.TensorProto.EXTERNAL or t.external_data
                for t in messages_with_tensors(model)
            ):
                raise ValueError("external")
            del model
            opts = ort.SessionOptions()
            opts.intra_op_num_threads = 3
            opts.inter_op_num_threads = 1
            opts.enable_cpu_mem_arena = False
            self.obj = ort.InferenceSession(
                data, opts, providers=["CPUExecutionProvider"]
            )
            self.inputs = [
                (f.name, tuple(f.shape), None) for f in self.obj.get_inputs()
            ]
            self.types = [
                {"float": "float32", "double": "float64"}.get(
                    f.type[7:-1], f.type[7:-1]
                )
                for f in self.obj.get_inputs()
            ]
            self.outputs = [
                (f.name, tuple(f.shape or ()), None) for f in self.obj.get_outputs()
            ]
        elif path.suffix.lower() == ".rknn":
            sys.path.insert(0, str(KIT / "catalog"))
            from demo import Graph as NPU

            self.obj = ctx.enter_context(NPU(path))
            self.inputs, self.outputs = self.obj.inputs, self.obj.outputs
            self.types = [None] * len(self.inputs)
        else:
            raise ValueError("format")
        for nodes in (self.inputs, self.outputs):
            if (
                not 0 < len(nodes) <= 96
                or sum(
                    math.prod(v if isinstance(v, int) else 1 for v in dims)
                    for _, dims, _ in nodes
                )
                > 80000000
            ):
                raise ValueError("shape")
        self.ms = 0
        self.calls = 0
        self.records = []

    def run(self, *args, formats=None):
        if len(args) != len(self.inputs):
            raise ValueError("shape")
        arrays = []
        for x, (_, shape, fmt), dtype in zip(args, self.inputs, self.types):
            arr = np.asarray(x, dtype=dtype)
            if arr.dtype.kind not in "fiub" or arr.size > 64000000:
                raise ValueError("shape")
            if (
                arr.ndim == 4
                and arr.shape != shape
                and arr.transpose(0, 2, 3, 1).shape == shape
            ):
                arr = arr.transpose(0, 2, 3, 1)
            if arr.shape != shape and all(isinstance(n, int) and n > 0 for n in shape):
                if math.prod(shape) != arr.size:
                    raise ValueError("shape")
                arr = arr.reshape(shape)
            if not self.cpu and arr.dtype == np.float64:
                arr = arr.astype("float32")
            arrays.append(np.ascontiguousarray(arr))
        start = time.monotonic()
        if self.cpu:
            tensors = self.obj.run(None, {k[0]: a for k, a in zip(self.inputs, arrays)})
        else:
            tensors = self.obj.run(*arrays, formats=formats)
        self.ms += (time.monotonic() - start) * 1000
        self.calls += 1
        if any(t.size > 64000000 or not np.isfinite(t).all() for t in tensors):
            raise ValueError("nonfinite")
        if self.calls == 1:
            self.records = [
                dict(name=i[0][:96], shape=a.shape, dtype=str(a.dtype))
                for i, a in zip(self.inputs, arrays)
            ]
            self.results = [dict(shape=t.shape, dtype=str(t.dtype)) for t in tensors]
        return tensors

    def size(self, default=640):
        shape = self.inputs[0][1]
        if len(shape) != 4:
            raise ValueError("shape")
        self.nhwc = self.inputs[0][2] == 1 or (self.cpu and shape[-1] in (1, 3))
        h, w = shape[1:3] if self.nhwc else shape[2:]
        h, w = [n if isinstance(n, int) else default for n in (h, w)]
        if not 1 <= min(h, w) <= max(h, w) <= 4096:
            raise ValueError("shape")
        return w, h

    def pixels(self, bgr, mean=0, std=255, rgb=True):
        self.size()
        x = bgr[:, :, ::-1] if rgb else bgr
        if self.cpu and self.types[0].startswith("float"):
            x = (x.astype(np.float32) - mean) / std
        return (x if self.nhwc else x.transpose(2, 0, 1))[None]


def letterbox(im, w, h, corner=False):
    ih, iw = im.shape[:2]
    scale = min(w / iw, h / ih)
    nw, nh = round(iw * scale), round(ih * scale)
    l, t = (0, 0) if corner else ((w - nw) // 2, (h - nh) // 2)
    img = np.full((h, w, 3), 0 if corner else 114, np.uint8)
    img[t : t + nh, l : l + nw] = cv2.resize(im, (nw, nh))
    return img, (scale, l, t, iw, ih)


def classify(g, src, labels):
    from sdk_inference import _prepare_pixels

    w, h = g.size(224)
    if (w, h) == (224, 224):
        raw, _ = _prepare_pixels(src, {"resize": "short_side_256_center_crop"})
        x = np.frombuffer(raw, np.uint8).reshape(h, w, 3)[:, :, ::-1]
    else:
        x = cv2.resize(image(src), (w, h))
    pixels = g.pixels(x, MEAN, STD)
    if not g.cpu and "fastvit" in g.path.name.lower():
        pixels = np.float32(pixels) / 255
    y = g.run(pixels)[0].ravel()
    if y.size > 100000 or not y.size:
        raise ValueError("shape")
    if len(y) == 1000 and not labels:
        labels = (
            (SDK / "official_models/mobilenet/model/synset.txt")
            .read_text()
            .splitlines()
        )
    if len(y) == 1:
        y = np.array([1 - sigmoid(y[0]), sigmoid(y[0])])
    elif y.min() < 0 or abs(y.sum() - 1) > 0.01:
        y = probs(y)
    return dict(predictions=rank(y, labels))


def suppress(rows):
    kept = []
    for r in sorted(rows, key=lambda v: -v[0])[:650]:
        a = r[2]

        def iou(b):
            s = np.prod(
                np.maximum(0, np.minimum(a[2:], b[2:]) - np.maximum(a[:2], b[:2]))
            )
            return s / max(1, np.prod(a[2:] - a[:2]) + np.prod(b[2:] - b[:2]) - s)

        if not any(r[1] == q[1] and iou(q[2]) > 0.45 for q in kept):
            kept.append(r)
            if len(kept) >= 70:
                break
    return kept


def dfl(t):
    if len(t) == 4:
        return t
    return probs(t.reshape(4, -1)) @ np.arange(len(t) // 4)


def label(k, names):
    return names[k] if k < len(names) else "#" + str(k)


def decode_heads(outputs, task, name, size, threshold):
    w, h = size
    rows = []
    proto = next(
        (
            o[0]
            for o in outputs
            if o.ndim == 4 and o.shape[1] == 32 and o.shape[2] > h // 8
        ),
        None,
    )
    # End-to-end NMS, or a flat Ultralytics export.
    a = outputs[0]
    if a.ndim == 3 and len(outputs) == 1:
        z = a[0]
        if z.shape[1] == 6:
            rows = [(r[4], int(r[5]), r[:4], None) for r in z if r[4] >= threshold]
        else:
            if z.shape[0] < z.shape[1]:
                z = z.T
            if "yolox" in name and z.shape[1] == 85:
                z = z.copy()
                offset = 0
                for stride in (8, 16, 32):
                    yy, xx = np.indices((h // stride, w // stride))
                    part = z[offset : offset + xx.size]
                    part[:, :2] = (part[:, :2] + np.c_[xx.ravel(), yy.ravel()]) * stride
                    part[:, 2:4] = np.exp(part[:, 2:4].clip(-10, 10)) * stride
                    offset += xx.size
            obj = z.shape[1] == 85
            for r in z:
                cls = r[5:] if obj else r[4:]
                k = cls.argmax()
                score = cls[k] * (r[4] if obj else 1)
                if score >= threshold:
                    rows.append(
                        (score, k, np.r_[r[:2] - r[2:4] / 2, r[:2] + r[2:4] / 2], None)
                    )
        return rows, proto
    if len(outputs) == 2 and a.ndim == 3 and outputs[1].ndim == 3:
        boxes, classes = sorted(outputs, key=lambda t: t.shape[1])
        for b, c in zip(boxes[0].T, classes[0].T):
            if c.max() >= threshold:
                rows.append(
                    (
                        c.max(),
                        c.argmax(),
                        np.r_[b[:2] - b[2:] / 2, b[:2] + b[2:] / 2],
                        None,
                    )
                )
        return rows, proto
    levels = sorted(
        {
            o.shape[-1]
            for o in outputs
            if o.ndim == 4 and o.shape[-2] == o.shape[-1] and o.shape[-1] <= w // 8
        },
        reverse=True,
    )
    if not levels:
        raise ValueError("shape")
    anchors = [
        [(10, 13), (16, 30), (33, 23)],
        [(30, 61), (62, 45), (59, 119)],
        [(116, 90), (156, 198), (373, 326)],
    ]
    if "yolov7" in name and "tiny" not in name:
        anchors = [
            [(12, 16), (19, 36), (40, 28)],
            [(36, 75), (76, 55), (72, 146)],
            [(142, 110), (192, 243), (459, 401)],
        ]
    offset = 0
    for level, side in enumerate(levels[:3]):
        layer = [v[0] for v in outputs if v.ndim == 4 and v.shape[-2:] == (side, side)]
        if len(layer) >= 2 and len(layer[0]) == 80 and len(layer[1]) in (4, 64):
            layer[0], layer[1] = layer[1], layer[0]
        bb = layer[0]
        stride = w / side
        if len(bb) == 255:
            r = bb.reshape(3, 85, side, side).transpose(0, 2, 3, 1)
            if r.min() < 0 or r.max() > 1.01:
                r = sigmoid(r)
            scores = r[..., 4] * r[..., 5:].max(axis=-1)
            for a, i, j in np.argwhere(scores >= threshold)[:2500]:
                v = r[a, i, j]
                c = (v[:2] * 2 - 0.5 + [j, i]) * stride
                d = (2 * v[2:4]) ** 2 * anchors[level][a] / 2
                mask = (
                    layer[1].reshape(3, 32, side, side)[a, :, i, j]
                    if task == "segment"
                    else None
                )
                rows.append(
                    (scores[a, i, j], v[5:].argmax(), np.r_[c - d, c + d], mask)
                )
        elif len(bb) == 85:
            scores = bb[4] * bb[5:].max(0)
            for i, j in np.argwhere(scores >= threshold)[:2000]:
                v = bb[:, i, j]
                c = (v[:2] + [j, i]) * stride
                d = np.exp(v[2:4].clip(-12, 12)) * stride / 2
                rows.append((scores[i, j], v[5:].argmax(), np.r_[c - d, c + d], None))
        else:
            if task == "obb":
                cls = sigmoid(bb[64:])
                bb = bb[:64]
            elif len(layer) >= 2:
                cls = layer[1]
                if cls.min() < 0 or cls.max() > 1.001:
                    cls = sigmoid(cls)
            else:
                raise ValueError("shape")
            scores = cls.max(0)
            for i, j in np.argwhere(scores >= threshold)[:1500]:
                l, t, r, b = dfl(bb[:, i, j])
                xy = np.array([j + 0.5, i + 0.5])
                box = np.r_[xy - [l, t], xy + [r, b]] * stride
                extra = None
                if task == "segment":
                    extra = layer[-1][:, i, j]
                if task == "obb":
                    ang = (
                        float(outputs[-1].ravel()[offset + i * side + j]) - 0.25
                    ) * math.pi
                    si, co = math.sin(ang), math.cos(ang)
                    center = (
                        xy
                        + np.array([[co, -si], [si, co]]) @ np.array([r - l, b - t]) / 2
                    ) * stride
                    extra = cv2.boxPoints(
                        (
                            tuple(map(float, center)),
                            (float((r + l) * stride), float((b + t) * stride)),
                            math.degrees(ang),
                        )
                    )
                rows.append((scores[i, j], cls[:, i, j].argmax(), box, extra))
        offset += side**2
    return rows, proto


def paint(frame, rows, names, geometry, size, proto=None):
    scale, l, t, iw, ih = geometry
    w, h = size
    found = []
    for score, k, xy, extra in suppress(rows):
        box = np.clip(
            (xy - np.array([l, t, l, t])) / scale, 0, [iw, ih, iw, ih]
        ).astype(int)
        x, y, r, b = box
        if r <= x or b <= y:
            continue
        color = (205, 160, 24) if k == 0 else (60, 130 + int(k) * 21 % 125, 241)
        if extra is not None and proto is not None:
            mask = (extra @ proto.reshape(len(extra), -1)).reshape(proto.shape[-2:])
            mask = cv2.resize(mask, (w, h))[
                t : t + round(ih * scale), l : l + round(iw * scale)
            ]
            region = frame[y:b, x:r]
            visible = cv2.resize(mask, (iw, ih))[y:b, x:r] > 0
            region[visible] = region[visible] * 0.5 + np.array(color) * 0.5
        if extra is not None and proto is None:
            pts = ((extra - [l, t]) / scale).astype(np.int32)
            if len(pts) == 4:
                cv2.polylines(frame, [pts], True, color, 2)
            else:
                for pt in pts:
                    cv2.circle(frame, tuple(pt), 2, (0, 190, 255), -1)
        if extra is None or proto is not None or len(extra) != 4:
            cv2.rectangle(frame, (x, y), (r, b), color, 2)
        title = label(k, names)
        if title.isascii():
            cv2.putText(
                frame,
                f"{title} {score:.2f}",
                (x, max(y - 4, 14)),
                0,
                0.48,
                color,
                2,
                cv2.LINE_AA,
            )
        found.append(
            dict(label=title, score=float(score), box=(box / [iw, ih, iw, ih]).tolist())
        )
    return dict(detections=found, preview=preview(frame))


def retina(g, frame, threshold):
    w, h = g.size()
    im, geo = letterbox(frame, w, h, True)
    loc, conf, marks = [x[0] for x in g.run(g.pixels(im, [104, 117, 123], 1, False))]
    rows = []
    priors = [
        ((x + 0.5) * s, (y + 0.5) * s, d)
        for s in (8, 16, 32)
        for y in range(h // s)
        for x in range(w // s)
        for d in ({8: (16, 32), 16: (64, 128), 32: (256, 512)}[s])
    ]
    for i in np.flatnonzero(conf[:, 1] >= threshold):
        x, y, d = priors[i]
        center = loc[i, :2] * d * 0.1 + [x, y]
        delta = np.exp(loc[i, 2:] * 0.2) * d / 2
        points = marks[i].reshape(-1, 2) * d * 0.1 + [x, y]
        rows.append((conf[i, 1], 0, np.r_[center - delta, center + delta], points))
    return paint(frame, rows, ["face"], geo, (w, h))


def read_line(g, frame, plate=False, vocab=None):
    w, h = g.size()
    iw = w if plate else min(w, math.ceil(frame.shape[1] * h / frame.shape[0]))
    arr = g.pixels(cv2.resize(frame, (max(1, iw), h)), 127.5, 127.5, False)
    newer = not g.cpu and g.outputs[0][1][-1] in (18385, 18710)
    if newer:
        # These exports accept unsigned pixels and fuse normalization.
        iw = max(iw, round(0.7 * w))
        arr = g.pixels(cv2.resize(frame, (iw, h)), rgb=False)
    elif not g.cpu and not plate:
        arr = arr.astype(np.float32) / 127.5 - 1
    if iw < w:
        pads = [(0, 0)] * 4
        pads[2 if g.nhwc else 3] = (0, w - iw)
        arr = np.pad(arr, pads, constant_values=127 if newer else 0)
    y = g.run(arr)[0][0]
    if plate:
        names = list(
            "京沪津渝冀晋蒙辽吉黑苏浙皖闽赣鲁豫鄂湘粤桂琼川贵云藏陕甘青宁新0123456789ABCDEFGHJKLMNPQRSTUVWXYZIO-"
        )
        blank = len(names) - 1
        y = probs(y.T)
    else:
        names = Path(vocab or DATA / "ppocr_keys_v1.txt").read_text().splitlines()
        if len(names) == y.shape[-1] - 2:
            names = [""] + names + [" "]
        if len(names) != y.shape[-1]:
            raise ValueError("vocabulary")
        blank = 0
    idx = y.argmax(1)
    valid = [i for i, k in enumerate(idx) if k != blank and (not i or k != idx[i - 1])]
    return "".join(label(idx[i], names) for i in valid), (
        float(np.mean(y.max(1)[valid])) if valid else 0.0
    )


def ocr(g, frame, rec, threshold, vocab):
    w, h = g.size()
    y = g.run(g.pixels(cv2.resize(frame, (w, h)), MEAN, STD, False))[0].squeeze()
    ih, iw = frame.shape[:2]
    rows = []
    for c in cv2.findContours(
        (y > threshold).astype("uint8"), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE
    )[0][:500]:
        x, t, a, b = cv2.boundingRect(c)
        if min(a, b) < 3:
            continue
        sub = y[t : t + b, x : x + a]
        avg = float(sub[sub > threshold].mean())
        if avg < 0.48:
            continue
        pad = 0.45 * min(a, b)
        box = np.clip(
            (np.array([x - pad, t - pad, x + a + pad, t + b + pad]) / [w, h, w, h]),
            0,
            1,
        )
        rows.append(dict(label="text", score=avg, box=box.tolist()))
    rows.sort(key=lambda r: r["box"][1])
    out = frame.copy()
    for row in rows[:48]:
        x, t, r, b = np.int32(np.array(row["box"]) * [iw, ih, iw, ih])
        if rec and r > x and b > t:
            row["label"], row["score"] = read_line(rec, frame[t:b, x:r], vocab=vocab)
        cv2.rectangle(out, (x, t), (r, b), (0, 175, 220), 2)
    return dict(
        preview=preview(out),
        detections=rows[:48],
        text="\n".join(r["label"] for r in rows[:48]) if rec else "",
    )


def segment(g, frame, dec, point):
    ih, iw = frame.shape[:2]
    w, h = g.size()
    if dec:
        im, (s, *_) = letterbox(frame, w, h, True)
        x, y = point * np.array([iw, ih])
        emb = g.run(
            g.pixels(im, MEAN, STD)
            if g.cpu
            else np.float32((im[None, :, :, ::-1] - np.array(MEAN)) / STD)
        )[0]
        coords = np.array([[[x * s, y * s], [0, 0]]], np.float32)
        args = [
            emb,
            coords,
            np.float32([[1, -1]]),
            np.zeros((1, 1, h // 4, w // 4), np.float32),
            np.zeros(1, np.float32),
        ]
        if len(dec.inputs) == 5:
            quality, masks = dec.run(*args)
            k = int(quality[0].argmax())
            low = cv2.resize(masks[0, k], (w, h))[: round(ih * s), : round(iw * s)]
            masks = cv2.resize(low, (iw, ih))[None, None]
            quality = quality[:, k : k + 1]
        else:
            masks, quality, *_ = dec.run(*args, np.float32([ih, iw]))
        k = int(quality[0].argmax())
        mask = cv2.resize(masks[0, k], (iw, ih)) > 0
        frame[mask] = 0.52 * frame[mask] + [37, 93, 5]
        cv2.circle(frame, (int(x), int(y)), 6, (255, 255, 255), -1)
        return dict(
            preview=preview(frame),
            coverage=float(mask.mean()),
            quality=float(quality[0, k]),
        )
    logits = g.run(g.pixels(cv2.resize(frame, (w, h)), 127.5, 127.5))[0][0]
    mask = logits.argmax(0) if logits.ndim == 3 else logits
    names = "road sidewalk building wall fence pole traffic-light traffic-sign vegetation terrain sky person rider car truck bus train motorcycle bicycle".split()
    labels, counts = np.unique(mask.astype(int), return_counts=True)
    overlay = cv2.applyColorMap(
        cv2.resize((mask * 13).astype("uint8"), (iw, ih), interpolation=0),
        cv2.COLORMAP_TURBO,
    )
    return dict(
        preview=preview(cv2.addWeighted(frame, 0.45, overlay, 0.55, 0)),
        regions=[
            dict(label=label(i, names), share=float(n / mask.size))
            for i, n in zip(labels, counts)
        ],
    )


def bpe(word, merges):
    seq = list(word)
    seq[-1] += "</w>"
    while len(seq) > 1:
        cost, idx = min(
            (merges.get(pair, 10**7), i) for i, pair in enumerate(zip(seq, seq[1:]))
        )
        if cost >= 10**7:
            break
        seq[idx : idx + 2] = [seq[idx] + seq[idx + 1]]
    return seq


def clip_tokens(text):
    codes = list(range(33, 127)) + list(range(161, 173)) + list(range(174, 256))
    rest = [n for n in range(256) if n not in codes]
    mapping = dict(
        zip(codes + rest, map(chr, codes + list(range(256, 256 + len(rest)))))
    )
    pairs = [
        tuple(l.split())
        for l in (DATA / "merges.txt").read_text().splitlines()[1:]
        if l
    ]
    merges = {k: i for i, k in enumerate(pairs)}
    chars = list(mapping.values())
    vocab = {
        v: i
        for i, v in enumerate(
            chars + [x + "</w>" for x in chars] + ["".join(p) for p in pairs]
        )
    }
    words = re.findall(r"[^\W\d_]+|\d|[^\w\s]+", text.lower())
    return (
        [49406]
        + [
            vocab[p]
            for word in words
            for p in bpe("".join(mapping[c] for c in word.encode()), merges)
        ][:75]
        + [49407]
    )


def vision(task, gs, src, job):
    labels = job.get("labels", [])
    if task == "classify":
        return classify(gs["main"], src, labels)
    frame = image(src)
    g = next(iter(gs.values()))
    threshold = job.get("threshold", 0.25)
    if task == "interest":
        w, h = g.size()
        gray = cv2.cvtColor(cv2.resize(frame, (w, h)), cv2.COLOR_BGR2GRAY)
        x = np.float32(gray) / 255 if g.cpu else gray
        _, heat, rel = g.run(x[None, None])
        heat = probs(heat[0].transpose(1, 2, 0))[:, :, :64]
        heat = heat.reshape(h // 8, w // 8, 8, 8).transpose(0, 2, 1, 3).reshape(h, w)
        energy = heat * cv2.resize(rel.squeeze(), (w, h))
        points = np.argwhere(
            (heat >= 0.05) & (cv2.dilate(heat, np.ones((7, 7), np.uint8)) == heat)
        )
        kept = sorted(points, key=lambda pt: -energy[tuple(pt)])[:300]
        for y, x in kept:
            cv2.circle(
                frame,
                (int(x * frame.shape[1] / w), int(y * frame.shape[0] / h)),
                3,
                (0, 255, 220),
                1,
            )
        return dict(points=len(kept), preview=preview(frame))
    if task == "similarity":
        w, h = g.size(224)

        def descriptor(frame):
            v = g.run(g.pixels(cv2.resize(frame, (w, h)), 127.5, 127.5))[0][0]
            if v.ndim > 1:
                v = v.reshape(-1, v.shape[-1]).mean(axis=0)
            v = v.ravel()
            if np.linalg.norm(v) < 1e-9:
                raise ValueError("nonfinite")
            return v / np.linalg.norm(v)

        return dict(
            similarity=float(descriptor(frame) @ descriptor(image(job["second"])))
        )
    if task == "orientation":
        w, h = g.size()
        x = cv2.resize(frame, (w, h))
        y = g.run(np.float32(x[None]) / 127.5 - 1)[0].flatten()
        if len(y) != 2:
            raise ValueError("shape")
        return dict(
            predictions=rank(
                y if abs(y.sum() - 1) < 0.01 else probs(y), ["0°", "180°"]
            ),
            preview=preview(
                frame if y.argmax() == 0 else cv2.rotate(frame, cv2.ROTATE_180)
            ),
        )
    if task == "face":
        return retina(g, frame, threshold)
    if task == "pose":
        sys.path.insert(0, str(KIT / "pose"))
        from pose import BONES, decode, letterbox as pose_letterbox

        rgb, (left, top, nw, nh) = pose_letterbox(frame, 640, 640)
        outputs = g.run(g.pixels(rgb.reshape(640, 640, 3)[:, :, ::-1]))
        poses = decode(outputs)
        uncertain = 0
        joints = []
        for pose in poses:
            xy = (pose[:, :2] - [left, top]) * [
                frame.shape[1] / nw,
                frame.shape[0] / nh,
            ]
            coords = np.rint(xy).astype(int)
            reliable = pose[:, 2] >= 0.5
            collapsed = np.max(pose[:, 2]) < 1e-3 or (np.ptp(pose[:, 2]) < 1e-5 and not reliable.any())
            uncertain += int(collapsed)
            for a, b in BONES:
                if reliable[a] and reliable[b]:
                    cv2.line(frame, coords[a], coords[b], (50, 230, 90), 2, cv2.LINE_AA)
            for pos, good in zip(coords, reliable):
                if good:
                    cv2.circle(frame, pos, 3, (20, 160, 255), -1)
                elif collapsed:
                    cv2.circle(frame, pos, 4, (0, 175, 250), 1, cv2.LINE_AA)
            joints.append(
                np.c_[xy / [frame.shape[1], frame.shape[0]], pose[:, 2]]
                .round(5)
                .tolist()
            )
        result = dict(people=len(poses), joints=joints, preview=preview(frame))
        if uncertain:
            result["warning"] = "joints"
        return result
    if task in ("plate", "ocr_rec"):
        text, score = read_line(g, frame, task == "plate", job.get("vocab"))
        result = dict(text=text, confidence=score)
        if not text or score < 0.5:
            result["warning"] = "low"
        return result
    if task in ("ocr", "ocr_det"):
        return ocr(gs.get("det", g), frame, gs.get("rec"), threshold, job.get("vocab"))
    if task in ("sam", "semantic"):
        return segment(
            gs.get("encoder", g),
            frame,
            gs.get("decoder"),
            np.asarray(job.get("point", [0.5, 0.5])),
        )
    if task in ("depth", "superres"):
        out = g.run(
            g.pixels(
                cv2.resize(frame, g.size()),
                MEAN if task == "depth" else 0,
                STD if task == "depth" else 255,
            )
        )[0].squeeze()
        if task == "depth":
            a, b = np.percentile(out, [2, 98])
            out = cv2.applyColorMap(
                np.uint8(np.clip((out - a) / max(1e-6, b - a), 0, 1) * 255),
                cv2.COLORMAP_INFERNO,
            )
            out = cv2.resize(out, frame.shape[1::-1])
        else:
            if out.shape[0] == 3:
                out = out.transpose(1, 2, 0)
            out = np.uint8(np.clip(out * (255 if out.max() < 2 else 1), 0, 255))[
                :, :, ::-1
            ]
        return dict(preview=preview(out))
    args = []
    if task in ("clip", "world"):
        names = labels or ["a cat", "a dog", "a bus", "a person"]
        t = gs["text"]
        vectors = []
        for name in names[:32]:
            tokens = clip_tokens(name)
            n = t.inputs[0][1][-1]
            if isinstance(n, int):
                tokens = (tokens + [0] * n)[:n]
            v = t.run(np.int32([tokens]))[0].flatten()
            vectors.append(v / max(1e-9, np.linalg.norm(v)))
        if task == "clip":
            g = gs["image"]
            im = cv2.resize(frame, g.size(224))
            x = g.run(g.pixels(im, [122.77, 116.75, 104.09], [68.5, 66.63, 70.32]))[
                0
            ].ravel()
            return dict(
                predictions=rank(
                    probs(np.asarray(vectors) @ x * 100 / max(1e-9, np.linalg.norm(x))),
                    names,
                )
            )
        g = gs["detector"]
        args = [np.array([(vectors + [np.zeros_like(vectors[0])] * 80)[:80]])]
        labels = names
    w, h = g.size()
    im, geo = letterbox(frame, w, h)
    outputs = g.run(
        g.pixels(
            im, 0, 1 if "yolox" in g.path.name else 255, "yolox" not in g.path.name
        ),
        *args,
    )
    if task == "world":
        outputs = [
            f
            for a, b in zip(outputs[::2], outputs[1::2])
            for f in (b, a[:, : len(labels)])
        ]
    rows, proto = decode_heads(outputs, task, g.path.name.lower(), (w, h), threshold)
    if task == "segment" and (proto is None or any(row[3] is None for row in rows)):
        raise ValueError("shape")
    if task == "obb":
        labels = (DATA / "yolov8_obb_labels_list.txt").read_text().strip().splitlines()
    result = paint(frame, rows, labels or COCO, geo, (w, h), proto)
    if (
        not rows
        and "yolox" in g.path.name
        and outputs[0].ndim == 3
        and not np.any(outputs[0][0, :, 4])
    ):
        result["warning"] = "objectness"
    return result


def run_graphs(job, graphs, src):
    """Dispatch by the same input contract used by the model test UI."""
    task = job["task"]
    kind = TASKS[task][2]
    if task in ("paraformer", "whisper_turbo"):
        from center_speech import paraformer, whisper_turbo
        samples = waveform(src)
        assets = job["assets"]
        text = (paraformer(graphs, samples, assets) if task == "paraformer" else
                whisper_turbo(graphs, samples, assets, job.get("locale") == "zh"))
        return dict(text=text, seconds=round(len(samples) / 16000, 3))
    if kind == "audio" or task == "mms":
        return audio(task, graphs, src, job)
    if kind in ("prompt", "compare"):
        return language(task, graphs, job)
    return vision(task, graphs, src, job)


def run(job):
    task = job["task"]
    paths = {k: Path(v) for k, v in job["paths"].items()}
    src = Path(job.get("input", ""))
    start = time.monotonic()
    if (
        (task == "zipformer" and paths["encoder"].suffix == ".rknn")
        or any(p.suffix.lower() == ".rkllm" for p in paths.values())
        or task in ("tts", "vqa")
        or (task == "speech" and "sensevoice" in str(paths).lower())
    ):
        return native(job, paths, src)
    with contextlib.ExitStack() as ctx:
        gs = {k: Graph(p, ctx) for k, p in paths.items()}
        result = run_graphs(job, gs, src)
        if any(not g.calls for g in gs.values()):
            raise ValueError("shape")
        result.update(
            runtime=" + ".join(
                sorted(
                    {
                        "ONNX Runtime · CPU" if g.cpu else "RKNN · NPU"
                        for g in gs.values()
                    }
                )
            ),
            latency_ms=round(sum(g.ms for g in gs.values()), 2),
            elapsed_ms=round(1000 * (time.monotonic() - start), 2),
            graphs=[
                dict(role=k, calls=g.calls, inputs=g.records, outputs=g.results)
                for k, g in gs.items()
            ],
        )
        return result


def waveform(src):
    import subprocess

    buf = subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-protocol_whitelist",
            "pipe",
            "-i",
            "pipe:0",
            "-t",
            "20",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-f",
            "f32le",
            "pipe:1",
        ],
        input=src.read_bytes(),
        capture_output=True,
        timeout=12,
    )
    samples = np.frombuffer(buf.stdout, dtype="<f4")
    if buf.returncode or len(samples) < 400 or not np.isfinite(samples).all():
        raise ValueError("input")
    return samples


def pad(x, n):
    return np.pad(x[:n], (0, max(0, n - len(x))))


def features(x, whisper=False):
    if whisper:
        frames = np.lib.stride_tricks.sliding_window_view(
            np.pad(pad(x, 320000), 200, mode="reflect"), 400
        )[::160][:-1]
        spec = np.abs(np.fft.rfft(frames * np.hanning(401)[:-1], axis=-1)) ** 2
        mel = np.fromstring((DATA / "mel_80_filters.txt").read_text(), sep=" ").reshape(
            80, 201
        )
        z = np.log10(np.maximum(mel @ spec.T, 1e-10))
        return np.float32((np.maximum(z, z.max() - 8) + 4) / 4)
    frames = np.lib.stride_tricks.sliding_window_view(
        np.pad(x, (120, 18560), mode="reflect"), 400
    )[::160]
    a = frames - frames.mean(1, keepdims=True)
    a -= 0.97 * np.c_[a[:, 0], a[:, :-1]]
    spec = np.abs(np.fft.rfft(a * np.hanning(400) ** 0.85, 512)) ** 2
    hz = np.log1p(np.linspace(0, 8000, 257) / 700)
    f = np.linspace(math.log1p(20 / 700), math.log1p(7600 / 700), 82)
    mel = np.maximum(0, 1 - np.abs(hz[:, None] - f[None, 1:-1]) / (f[1] - f[0]))
    return np.float32(np.log(np.maximum(spec @ mel, 1.192093e-7)))


def transcript(gs, x, zh):
    enc = gs["encoder"]
    dec = gs["decoder"]
    if "joiner" in gs:
        f = features(np.pad(x, (0, 16000)))
        states = [
            np.zeros(d, np.int32 if len(d) == 2 else np.float32)
            for _, d, _ in enc.inputs[1:]
        ]
        tokens = [0, 0]
        v = dec.run(np.int32([tokens]))[0]
        for i in range(0, math.ceil(len(x) / 160), 96):
            y, *states = enc.run(f[None, i : i + 103], *states)
            for step in y[0]:
                k = int(gs["joiner"].run(step[None], v)[0].argmax())
                if k not in (0, 2):
                    tokens.append(k)
                    v = dec.run(np.int32([tokens[-2:]]))[0]
        lines = (DATA / "vocab.txt").read_text().splitlines()
        vocab = {int(z.split()[-1]): z.split()[0] for z in lines if z.strip()}
        return "".join(vocab[k] for k in tokens[2:]).replace("▁", " ").strip()
    y = enc.run(features(x, True)[None])[0]
    seq = [50258, 50260 if zh else 50259, 50359, 50363] * 3
    vocab = dict(
        z.split(" ", 1)
        for z in (DATA / ("vocab_zh.txt" if zh else "vocab_en.txt"))
        .read_text()
        .splitlines()
        if " " in z
    )
    words = []
    for i in range(80):
        k = int(dec.run(np.int32([seq]), y)[0][0, -1].argmax())
        if k >= 50257:
            break
        words.append(vocab.get(str(k), ""))
        seq.append(k)
        seq.pop(max(4, 11 - i))
    return (
        b"".join(base64.b64decode(v) for v in words).decode(errors="replace")
        if zh
        else "".join(words).replace("Ġ", " ")
    ).strip()


MMS_VOCAB = {
    " ": 19,
    "'": 1,
    "-": 14,
    "0": 23,
    "1": 15,
    "2": 28,
    "3": 11,
    "4": 27,
    "5": 35,
    "6": 36,
    "_": 30,
    "a": 26,
    "b": 24,
    "c": 12,
    "d": 5,
    "e": 7,
    "f": 20,
    "g": 37,
    "h": 6,
    "i": 18,
    "j": 16,
    "k": 0,
    "l": 21,
    "m": 17,
    "n": 29,
    "o": 22,
    "p": 13,
    "q": 34,
    "r": 25,
    "s": 8,
    "t": 33,
    "u": 4,
    "v": 32,
    "w": 9,
    "x": 31,
    "y": 3,
    "z": 2,
    "–": 10,
}


def audio(task, gs, src, job):
    if task == "mms":
        import wave, io

        ids = [0]
        for c in job["text"].lower()[:99]:
            if c in MMS_VOCAB:
                ids.extend((MMS_VOCAB[c], 0))
        if len(ids) < 3:
            raise ValueError("input")
        logdur, valid, mu, logs = gs["encoder"].run(
            pad(np.int32(ids), 200)[None], np.int32([np.arange(200) < len(ids)])
        )
        dur = np.ceil(np.exp(logdur.ravel().clip(-10, 6)) * valid.ravel()).astype(int)
        order = np.repeat(np.arange(200), dur)[:400]
        att = np.zeros((400, 200), np.float32)
        att[np.arange(len(order)), order] = 1
        out = (
            gs["decoder"]
            .run(
                att[None, None], np.float32([[np.arange(400) < len(order)]]), mu, logs
            )[0]
            .ravel()[: 256 * len(order)]
        )
        if not len(out) or np.max(np.abs(out)) < 1e-6:
            raise ValueError("input")
        buf = io.BytesIO()
        with wave.open(buf, "wb") as wav:
            wav.setparams((1, 2, 16000, 0, "NONE", ""))
            wav.writeframes(np.int16(out * 30000 / np.max(np.abs(out))).tobytes())
        return dict(
            audio=base64.b64encode(buf.getvalue()).decode(), seconds=len(out) / 16000
        )
    x = waveform(src)
    if task in ("zipformer", "whisper"):
        return dict(text=transcript(gs, x, job.get("locale") == "zh"))
    g = gs["main"]
    if task == "audio":
        y = next(t for t in g.run(pad(x, 48000)[None]) if t.shape[-1] == 521)
        names = [
            s.partition(" ")[2]
            for s in (DATA / "yamnet_class_map.txt").read_text().splitlines()
        ]
        return dict(predictions=rank(y.reshape(-1, 521).mean(0), names))
    if task == "vad":
        intervals = []
        state = np.zeros((2, 1, 128), np.float32)
        speech_state = [np.zeros((1, 128), np.float32) for _ in range(2)]
        buf = np.pad(x, (64, 576))
        for i in range(0, len(x), 512):
            if g.inputs[0][1] == (1, 129, 4):
                seq = np.pad(buf[i : i + 576], (0, 64), mode="reflect")
                frames = np.lib.stride_tricks.sliding_window_view(seq, 256)[::128]
                spec = np.float32(
                    np.abs(np.fft.rfft(frames * np.hanning(257)[:-1], axis=1)).T
                )
                score, *speech_state = g.run(spec[None], *speech_state)
            else:
                score, state = g.run(
                    pad(x[i : i + 512], 512)[None], state, np.array(16000)
                )
            if float(score.ravel()[0]) > 0.5:
                if intervals and intervals[-1][1] == i:
                    intervals[-1][1] += 512
                else:
                    intervals.append([i, i + 512])
        return dict(
            intervals=[[a / 16000, min(b, len(x)) / 16000] for a, b in intervals]
        )
    x = (x - x.mean()) / np.sqrt(x.var() + 1e-7)
    y = g.run(pad(x, 320000)[None])[0]
    ids = y[0].argmax(-1)
    vocab = "____ ETAONIHSRDLUMWCFGYPBVK'XJQZ"
    return dict(
        text="".join(
            vocab[k] for i, k in enumerate(ids) if k >= 4 and (not i or ids[i - 1] != k)
        ).strip()
    )


def translate(gs, text):
    vocab = (DATA / "dict.txt").read_text().splitlines()
    ids = {v: i + 4 for i, v in enumerate(vocab)}
    merges = {
        tuple(v.split()): i
        for i, v in enumerate((DATA / "bpe.txt").read_text().splitlines()[1:])
    }
    tok = []
    for word in re.findall(r"\w+|[^\w\s]", text.lower()):
        seq = bpe(word, merges)
        tok.extend(
            ids.get(s.replace("</w>", "") + ("@@" if j < len(seq) - 1 else ""), 3)
            for j, s in enumerate(seq)
        )
    if len(tok) > 15:
        raise ValueError("input")
    tokens = np.array([1] * (15 - len(tok)) + tok + [2])
    padmask = (tokens == 1).astype("float32")
    words = np.fromfile(DATA / "token_embed.bin", np.float32).reshape(-1, 256)
    pos = np.fromfile(DATA / "position_embed.bin", np.float32).reshape(-1, 256)
    x = words[tokens] * 16 + pos[np.cumsum(tokens != 1) + 1]
    enc = gs["encoder"].run(x[None], np.tile(padmask, (1, 16, 1)))[0]
    cache = [np.zeros((1, 4, 15, 64), np.float32) for _ in range(6)]
    out = []
    k = 2
    for i in range(16):
        inp = (words[k] * 16 + pos[i + 2])[None, None]
        mask = np.float32([np.arange(16) < 15 - i])
        logits, *rest = gs["decoder"].run(inp, enc, padmask[None], mask, *cache)
        k = int(logits.argmax())
        if k == 2:
            break
        out.append(vocab[k - 4] if k >= 4 else "�")
        cache = [z[:, :, 1:] for z in rest]
    return dict(text="".join(out).replace("@@", ""))


def language(task, gs, job):
    text = job["text"]
    if task == "translate":
        return translate(gs, text)
    if task == "diffusion":
        return generate(gs, text)
    from rkdev_catalog.wordpiece import WordPiece

    g = gs["main"]
    # The bundled CoNLL and SQuAD task profiles use cased WordPiece IDs.
    default = DATA / "bert-cased.txt" if task in ("ner", "qa") else RUNTIME / "models/minilm-embed-vocab.txt"
    vocab = Path(job.get("vocab", default))

    class Cased(WordPiece):
        def tokenize(self, text):
            out = []
            for token in re.findall(r"[^\W_]+|[^\w\s]|_", re.sub(r"([\u3400-\u9fff])", r" \1 ", text)):
                pieces = []
                pos = 0
                while pos < len(token) <= 100:
                    for end in range(len(token), pos, -1):
                        piece = ("##" if pos else "") + token[pos:end]
                        if piece in self.ids:
                            pieces.append(self.ids[piece])
                            pos = end
                            break
                    else:
                        break
                out.extend(pieces if pos == len(token) else [self.ids["[UNK]"]])
            return out

    tok = (Cased if task in ("ner", "qa") else WordPiece)(vocab)
    names = vocab.read_text().splitlines()
    if not isinstance(g.inputs[0][1][-1], int):
        g.inputs = [(n, (1, 128), f) for n, s, f in g.inputs]

    def forward(a, b=None):
        inputs, n = tok.inputs(g, a, b)
        ids = next(
            arr[0, :n] for arr, (key, *_) in zip(inputs, g.inputs) if "input_ids" in key
        )
        result = g.run(*inputs)
        return result, ids

    def vector(a):
        y, ids = forward(a)
        v = y[0][0]
        if v.ndim == 2:
            v = v[: len(ids)].mean(0)
        return v / max(1e-8, np.linalg.norm(v))

    if task in ("embed", "rerank"):
        rows = []
        if task == "embed":
            q = vector(text)
        for line in job["other"].splitlines()[:8]:
            if not line.strip():
                continue
            if task == "embed":
                score = q @ vector(line)
            else:
                logits = forward(text, line)[0][0].flatten()
                score = sigmoid(logits[0]) if len(logits) == 1 else probs(logits)[-1]
            rows.append(dict(label=line, score=float(score)))
        if not rows:
            raise ValueError("input")
        return dict(matches=sorted(rows, key=lambda r: -r["score"]))
    if task == "mask":
        a, b = text.split("[MASK]", 1)
        ins, n = tok.inputs(g, a, b)
        i = len(tok.tokenize(a)) + 1
        for arr, (key, *_) in zip(ins, g.inputs):
            if "input_ids" in key:
                arr[0, i] = names.index("[MASK]")
            if "token_type_ids" in key:
                arr.fill(0)
        logits = g.run(*ins)[0]
        if logits.ndim != 3 or logits.shape[-1] != len(names) or i >= n - 1:
            raise ValueError("vocabulary")
        top = rank(probs(logits[0, i]), names)
        result = dict(predictions=top)
        if top[0]["score"] < 0.2:
            result["warning"] = "mask"
        return result
    y, ids = forward(text, job["other"] if task == "qa" else None)
    if task == "sentiment":
        if y[0].size != 2:
            raise ValueError("shape")
        return dict(predictions=rank(probs(y[0].flatten()), ["Negative", "Positive"]))
    if task == "qa":
        if len(y) != 2 or any(t.size != g.inputs[0][1][-1] for t in y):
            raise ValueError("shape")
        a, b = [t.flatten() for t in y[:2]]
        i, j = max(
            (
                (i, j)
                for i in range(len(tok.tokenize(text)) + 2, len(ids) - 1)
                for j in range(i, min(len(ids) - 1, i + 32))
            ),
            key=lambda p: a[p[0]] + b[p[1]],
        )
        return dict(text=" ".join(names[x] for x in ids[i : j + 1]).replace(" ##", ""))
    tags = [
        "O",
        "B-MISC",
        "I-MISC",
        "B-PER",
        "I-PER",
        "B-ORG",
        "I-ORG",
        "B-LOC",
        "I-LOC",
    ]
    if y[0].ndim != 3 or y[0].shape[-1] != len(tags):
        raise ValueError("shape")
    return dict(
        entities=[
            dict(token=names[v], tag=label(k, tags))
            for v, k in zip(ids[1:-1], y[0][0, 1:].argmax(-1))
            if k
        ]
    )


def native(job, paths, src):
    import tempfile

    sys.path[:0] = [str(KIT / k) for k in ("catalog", "multilingual", "tts")] + [
        str(RUNTIME / "src/rkvoice-stream")
    ]
    task = job["task"]
    result = dict(runtime="RKNN · NPU")
    if task == "tts":
        from piper_voice import render

        if (
            not paths["encoder"].name.lower().endswith(".onnx")
            or paths["decoder"].suffix.lower() != ".rknn"
        ):
            raise ValueError("format")
        with tempfile.TemporaryDirectory() as tmp, contextlib.ExitStack() as ctx:
            # Parse from bytes and reject graphs that read external files.
            Graph(paths["encoder"], ctx)
            work = Path(tmp)
            for role, p in dict(
                paths, config=RUNTIME / "models/piper-en-us-config.json"
            ).items():
                (work / ("piper-en-us-" + role + p.suffix)).symlink_to(p)
            render(
                work / "piper-en-us-decoder.rknn",
                job["text"][:250],
                work / "result.wav",
            )
            result.update(
                audio=base64.b64encode((work / "result.wav").read_bytes()).decode(),
                runtime="Piper · CPU + NPU",
            )
    elif task == "zipformer":
        import subprocess
        from devkit.rknn.asr.transcript import format_transcript

        command = [
            str(RUNTIME / "bin/asr/zipformer-stream"),
            *(str(paths[k]) for k in ("encoder", "decoder", "joiner")),
            str(job.get("vocab", RUNTIME / "models/zipformer-zh-en-tokens.txt")),
        ]
        lines = (
            subprocess.check_output(command, input=waveform(src).tobytes(), timeout=50)
            .decode()
            .splitlines()
        )
        result["text"] = " ".join(
            format_transcript(line.split("\t", 1)[1])
            for line in lines
            if line.startswith("F\t")
        )
    elif task == "speech":
        import recordings

        lib = recordings.load_engine()
        engine = lib.open_sensevoice(
            os.fsencode(paths["main"]),
            os.fsencode(job.get("vocab", RUNTIME / "models/sensevoice-20s-tokens.txt")),
        )
        if not engine:
            raise ValueError("runtime")
        try:
            result["text"] = recordings.decode(lib, engine, waveform(src))["text"]
        finally:
            lib.SherpaOnnxDestroyOfflineRecognizer(engine)
    else:
        from language import encode_image, LanguageModel

        if task not in ("vqa", "chat", "translate", "rerank", "qa", "sentiment", "ner"):
            raise ValueError("format")
        vision = None
        prompt = job["text"]
        if task == "vqa":
            vision, _ = encode_image(paths["vision"], image(src))
            prompt = "<image>\n" + prompt
        if task == "translate":
            prompt = "Translate into Chinese: " + prompt
        if task == "rerank":
            prompt = "Rank these texts by relevance to " + prompt + "\n" + job["other"]
        if task == "qa":
            prompt += "\n" + job["other"]
        if task == "chat" and job.get("center_chat"):
            # This worker is isolated per request. Keep the VQA and built-in
            # applications on the SDK's default context and runtime.
            import language
            language.BIN = BASE / "native"
        with LanguageModel(paths.get("language", paths.get("main")), limit=120) as m:
            result.update(text=m.ask(prompt, vision), runtime="RKLLM · NPU")
        if not result["text"]:
            raise ValueError("chat")
    # The parent sums the per-call SDK trace after the child exits.
    return result


def generate(gs, prompt):
    """Four-step LCM for the single-CLIP, epsilon-prediction DreamShaper graphs."""
    text, unet, vae = gs["text"], gs["unet"], gs["vae"]
    tokens = clip_tokens(prompt)
    tokens.extend([49407] * (77 - len(tokens)))
    context = text.run(np.int32([tokens]))[0]
    shape = unet.inputs[0][1]
    if len(shape) != 4 or 4 not in shape:
        raise ValueError("shape")
    h, w = shape[1:3] if shape[-1] == 4 else shape[2:]
    if not 8 <= min(h, w) <= max(h, w) <= 128:
        raise ValueError("shape")
    rng = np.random.default_rng()
    latent = rng.standard_normal((1, 4, h, w), dtype=np.float32)
    alpha = np.cumprod(1 - np.linspace(0.00085**0.5, 0.012**0.5, 1000) ** 2)
    steps = [999, 759, 499, 259]
    for i, t in enumerate(steps):
        args = []
        for key, d, _ in unet.inputs:
            if key == "sample":
                args.append(latent)
            elif key == "timestep":
                args.append(np.int64([t]))
            elif "encoder_hidden" in key:
                args.append(context)
            elif key == "timestep_cond":
                n = d[-1] // 2
                phase = 7000 * np.exp(-math.log(10000) * np.arange(n) / (n - 1))
                args.append(np.float32([np.r_[np.sin(phase), np.cos(phase)]]))
            else:
                raise ValueError("shape")
        eps = unet.run(*args)[0]
        if eps.shape[-1] == 4:
            eps = eps.transpose(0, 3, 1, 2)
        if eps.shape != latent.shape:
            raise ValueError("shape")
        pred = (latent - math.sqrt(1 - alpha[t]) * eps) / math.sqrt(alpha[t])
        if i + 1 < len(steps):
            s = alpha[steps[i + 1]]
            latent = math.sqrt(s) * pred + math.sqrt(1 - s) * rng.standard_normal(
                pred.shape, dtype=np.float32
            )
    frame = vae.run(pred / 0.18215)[0][0]
    if frame.shape[0] == 3:
        frame = frame.transpose(1, 2, 0)
    return dict(
        preview=preview(np.uint8(np.clip((frame[:, :, ::-1] + 1) * 127.5, 0, 255)))
    )


if __name__ == "__main__":
    import fcntl
    import resource

    job = json.loads(Path(sys.argv[1]).read_text())
    if job.get("memory"):
        resource.setrlimit(resource.RLIMIT_AS, (job["memory"],) * 2)
    try:
        # Chat and vision/audio have separate request slots. A 4B model can
        # occupy the NPU address space by itself. Coordinate across SDK workers
        # using this read-only entry point. The OS releases the lock on exit.
        with open(__file__, "rb") as slot:
            try:
                fcntl.flock(slot, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                payload = dict(error="busy")
            else:
                payload = run(job)
        data = json.dumps(payload, allow_nan=False)
    except Exception as exc:
        key = str(exc)
        data = json.dumps(
            dict(
                error=(
                    key
                    if key
                    in (
                        "input",
                        "format",
                        "shape",
                        "external",
                        "nonfinite",
                        "vocabulary",
                    )
                    else "runtime"
                )
            )
        )
    Path(sys.argv[2]).write_text(data)
