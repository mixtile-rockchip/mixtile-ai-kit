# 图片目标检测

选择主控或 RK1820，下载适用的检测模型。先用公交车样图检查行人和车辆的边框，再上传自己的图片。要处理连续画面，请看[视频推理](example-video.md)。

## RK1820 单次请求（已下载 YOLO26s）

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"model":"YOLO26s","cards":1,"image":"bus.jpg"}' "$BASE/api/rk1820/run"
```

## 向 RK1820 上传图片

在当前目录放一张 JPEG 格式的 `photo.jpg`。图片最多 4,096,000 像素，Base64 编码后不超过 6 MiB。`media` 只传 Base64 字符串。运行后打开 `result.png`。

```python
import base64
import json
from pathlib import Path
from urllib.request import Request, urlopen

url = "http://127.0.0.1:8088/api/rk1820/run"
photo = base64.b64encode(Path("photo.jpg").read_bytes()).decode()
body = {"model": "YOLO26s", "cards": 1, "media": photo}
req = Request(url, json.dumps(body).encode(), {"Content-Type": "application/json"})
with urlopen(req, timeout=120) as response:
    result = json.load(response)
print(result["text"])
Path("result.png").write_bytes(base64.b64decode(result["png"]))
```

## 主控模型

在应用的样例窗口选择图片并运行。需要接入自己的程序时，复制窗口生成的 [Python 请求](python-sdk.md)。它会带上当前模型文件名、任务和校验值。更换模型后重新复制。
