"""Build one verified ONNX graph with the SDK's local ARM64 toolkit."""
from pathlib import Path
import sys


def build(target, name, source):
    from rknn.api import RKNN
    options = {"target_platform": target}
    shape = {}
    if name.startswith("ppocrv4_"):
        import onnx
        graph = onnx.load(str(source))
        rec = name.endswith("_rec")
        if rec:
            keys = next(a.value for a in graph.metadata_props if a.key == "character")
            Path("ppocrv4-vocab.txt").write_text(keys + "\n")
        shape = dict(inputs=[graph.graph.input[0].name],
                     input_size_list=[[1, 3, 48, 320] if rec else [1, 3, 480, 480]])
        del graph
    if name.startswith(("mobilenet", "resnet", "ppocrv4_det")):
        options.update(mean_values=[[123.675, 116.28, 103.53]], std_values=[[58.395, 57.12, 57.375]])
    elif name != "ppocrv4_rec":
        options.update(mean_values=[[0]*3], std_values=[[1 if name == "yolox_s" else 255]*3])
    model = RKNN(verbose=False)
    try:
        for action, args in [(model.config, options), (model.load_onnx, dict(model=str(source), **shape)),
                             (model.build, dict(do_quantization=False)),
                             (lambda: model.export_rknn(name + ".rknn"), {})]:
            if action(**args) != 0:
                raise RuntimeError("Failed to build " + name)
    finally:
        model.release()


if __name__ == "__main__":
    build(sys.argv[1], sys.argv[2], Path(sys.argv[3]).resolve())
