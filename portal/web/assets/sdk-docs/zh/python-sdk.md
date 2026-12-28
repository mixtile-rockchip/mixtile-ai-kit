# Python 调用示例

以下示例使用 Python 3 标准库，通过运行中的网页服务调用开发板。在电脑执行时使用开发板的访问地址。直接链接运行库请看[原生 SDK](delivery.md)。

## 查询可用应用

```python
import json
from urllib.request import urlopen

base = "http://127.0.0.1:8088"
with urlopen(base + "/api/examples/capabilities", timeout=15) as r:
    for app in json.load(r)["items"]:
        print(app["id"], app["state"], app.get("model", ""))
```

## 使用模型测试窗口生成的 Python 代码

在模型库中找到已安装的模型，打开测试窗口，展开“测试代码 · Python”。选好样例或上传文件后再下载脚本。第一行标出了运行命令。若选择上传图片，请传入运行 Python 的电脑上对应的文件路径。

```bash
python3 test_model.py photo.jpg
```

使用内置样例时直接执行 `python3 test_model.py`，无需传文件。切换模型、输入方式或设备后要重新生成脚本。脚本会带上 `X-Model-Test: 1`。开发者密钥的使用见[接口与鉴权](rest.md)。

## 用自己的图片生成深度图

先在 RK3588 的单目深度估计应用下载模型。将一张 JPEG 放在程序旁边，执行后查看 `depth.jpg`。

```python
from pathlib import Path
from urllib.request import Request, urlopen

url = "http://127.0.0.1:8088/api/examples/depth"
request = Request(url, Path("photo.jpg").read_bytes(),
                  {"Content-Type": "image/jpeg"})
with urlopen(request, timeout=120) as r:
    if r.headers.get_content_type() != "image/jpeg":
        raise ValueError("Expected a depth image")
    Path("depth.jpg").write_bytes(r.read())
```

输入文件上传的是原始字节。聊天和文字接口使用 JSON，见[聊天会话示例](services.md)。
