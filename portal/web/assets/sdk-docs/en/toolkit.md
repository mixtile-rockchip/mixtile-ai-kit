# Toolkit2 on a workstation

## When to install

The portal converter runs in the container. This optional Python workflow runs on a development computer. Choose a Linux platform, architecture and Python version with an available wheel. Verify the installation and record the version.

```bash
python3 -m venv .venv-rknn
. .venv-rknn/bin/activate
python -m pip install --only-binary=rknn-toolkit2 rknn-toolkit2
python -c 'from importlib.metadata import version; from rknn.api import RKNN; print(version("rknn-toolkit2"))'
```

## Compile an unquantized baseline

This example assumes a static `model.onnx` with preprocessing built in. Adjust the target and output filename for the board. See the [upstream SDK](https://github.com/airockchip/rknn-toolkit2) for custom preprocessing.

```python
from rknn.api import RKNN

def check(result, step):
    if result != 0:
        raise RuntimeError(f"{step} failed ({result})")

model = RKNN()
try:
    check(model.config(target_platform="rk3588"), "config")
    check(model.load_onnx(model="model.onnx"), "load_onnx")
    check(model.build(do_quantization=False), "build")
    check(model.export_rknn("model-rk3588.rknn"), "export_rknn")
finally:
    model.release()
```

Copy the export to the matching board, run `./build/inspect_model` and compare actual predictions.
