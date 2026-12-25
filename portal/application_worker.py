"""Isolate native model inspection and one-shot NPU inference from the portal."""
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent


def contract(graph):
    if len(graph.inputs) != 1 or graph.inputs[0][2] != 1:
        return None
    shape = graph.inputs[0][1]
    outputs = [row[1] for row in graph.outputs]
    if shape == (1, 224, 224, 3) and outputs == [(1, 1000)]:
        return 'classification'
    if shape != (1, 640, 640, 3):
        return None
    if outputs == [(1, 255, s, s) for s in (80, 40, 20)]:
        return 'video'
    if outputs == [(1, 80, 8400), (1, 4, 8400)] or outputs == [
            (1, c, s, s) for s in (80, 40, 20) for c in (4, 80)]:
        return 'image-detection'
    return None


def resident(path, limit):
    import ctypes as ct
    from rkdev_catalog import language
    language.BIN = ROOT / "native"
    with language.LanguageModel(path, limit=limit) as model:
        stats = getattr(model.lib, "language_stats", None)
        if stats:
            stats.restype = None
            stats.argtypes = [ct.POINTER(ct.c_int), ct.POINTER(ct.c_int), ct.POINTER(ct.c_float)]
        print("\x1eREADY", flush=True)
        for line in sys.stdin:
            def emit(piece):
                print("\x1eTOKEN" + piece.hex(), flush=True)

            status = model.lib.language_ask(model.handle, json.loads(line).encode(), None, 0, 0, 0, 0,
                                            language.CALLBACK(emit))
            if status:
                raise RuntimeError("RKLLM generation failed")
            inputs, tokens, ms = ct.c_int(), ct.c_int(), ct.c_float()
            if stats:
                stats(ct.byref(inputs), ct.byref(tokens), ct.byref(ms))
            result = dict(inputs=inputs.value, tokens=tokens.value, ms=ms.value)
            print("\x1eANSWER" + json.dumps(result) + "\n\x1eREADY", flush=True)


def run(action, path):
    if action == 'chat':
        from rkdev_catalog import language
        if path.parent == Path("/data/project/models"):
            language.BIN = ROOT / "native"
        with language.LanguageModel(path, limit=32) as model:
            return {'text': model.ask(json.load(sys.stdin))}

    from rkdev_catalog.demo import Graph, np
    with Graph(path) as graph:
        app = contract(graph)
        if action == 'probe' and app == 'video':
            # The native decoder requires affine INT8 heads, not just matching dimensions.
            from contextlib import ExitStack
            import os
            from stream_example import DetectorPool, RUNTIME
            os.environ['APP_VIDEO_MODEL'] = str(path.resolve())
            os.chdir(RUNTIME/'src/rknn_yolov5_demo')
            with ExitStack() as cleanup:
                DetectorPool(1, cleanup)
            return app
        if action == 'probe':
            return app
        if app != action or app not in ('classification', 'image-detection'):
            raise ValueError('Incompatible model')
        from sdk_inference import _prepare_pixels, decode_tensors, ZOO
        mobile = app == 'classification'
        labels = (ROOT/'official_models/mobilenet/model/synset.txt' if mobile else
                  ROOT/ZOO/'examples/yolo26/model/coco_80_labels_list.txt')
        names = labels.read_text().strip().splitlines()
        if len(names) != (1000 if mobile else 80):
            raise ValueError('Invalid label file')
        adapter = dict(task='image_classification' if mobile else 'object_detection',
                       id='yolo26_raw' if len(graph.outputs) == 6 else 'standard',
                       resize='short_side_256_center_crop' if mobile else 'letterbox',
                       top_k=5, score_threshold=.25)
        pixels, geometry = _prepare_pixels(Path(sys.argv[4]), adapter)
        outputs = graph.run(np.frombuffer(pixels, dtype=np.uint8), formats=[1])
        if not all(np.isfinite(t).all() for t in outputs):
            raise ValueError('Invalid tensor')
        return decode_tensors([t.ravel().tolist() for t in outputs], names, adapter, geometry)


if __name__ == '__main__':
    if sys.argv[1] == "resident":
        resident(Path(sys.argv[2]), int(sys.argv[3]))
    else:
        Path(sys.argv[3]).write_text(json.dumps(run(sys.argv[1], Path(sys.argv[2])), allow_nan=False))
