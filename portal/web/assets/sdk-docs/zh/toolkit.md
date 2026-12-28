# 在电脑上使用 Toolkit2

## 何时需要安装

用网页做模型转换无需在主机另装 Toolkit2。以下是开发电脑上的独立 Python 工作流。使用与可用 wheel 匹配的 Linux、CPU 架构和 Python 版本，先检查安装结果并记录版本。

```bash
python3 -m venv .venv-rknn
. .venv-rknn/bin/activate
python -m pip install --only-binary=rknn-toolkit2 rknn-toolkit2
python -c 'from importlib.metadata import version; from rknn.api import RKNN; print(version("rknn-toolkit2"))'
```

## 编译非量化基线

下面假设静态输入的 `model.onnx` 已包含预处理。按目标芯片修改平台与输出文件名。自定义预处理请先核对[上游 SDK](https://github.com/airockchip/rknn-toolkit2)。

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

将输出复制到对应开发板，用 `./build/inspect_model` 验证，再比较实际预测。
