# 多路视频目标检测

选择设备和视频检测模型后下载。默认四路内置视频。启动前可以将任意一路改为 RTSP，或禁用多余输入。至少保留一路。启动后查看[视频与分析帧率](video-benchmark.md)，结束时停止预览。

## 接入外部输入

- 预览支持 `shibuya-00.mp4` 至 `shibuya-03.mp4` 四个样例、`rtsp://` 地址和代表禁用的 `null`。预览接口不接收任意本机文件路径。
- 换成自己的视频文件时，在主控后台视频任务中导入 MP4。板上直接读取文件做分类见[命令行示例](adapter.md)。
- 在能访问摄像头且安装了 FFmpeg 的主机上，替换以下地址后检查视频轨。

```bash
ffprobe -v error -rtsp_transport tcp -select_streams v:0 \
  -show_entries stream=codec_name,width,height 'rtsp://192.168.1.20:554/stream'
```

## RK3588 和 RK1820 预览会话

以下脚本默认用 RK3588 读取一路样例，打印帧率并将最新画面保存为 `preview.jpg`。用 RK1820 时，下载 YOLO26s 并把 `device` 改为 `"rk1820"`。接入摄像头时，把 `sources` 中的文件名替换成 RTSP 地址。

```python
import json
from pathlib import Path
from time import sleep
from urllib.request import Request, urlopen

base = "http://127.0.0.1:8088"
device = "rk3588"
api = base + "/api/examples/video/"
data = {"sources": ["shibuya-00.mp4"]}
start = api + "start"
if device == "rk1820":
    start = base + "/api/rk1820/video/start"
    data.update(model="YOLO26s", cards=1)

req = Request(start, json.dumps(data).encode(), {"Content-Type": "application/json"})
with urlopen(req, timeout=60) as r:
    headers = {"X-Preview-Session": json.load(r)["session"]}
try:
    for _ in range(10):
        with urlopen(Request(api + "stats", headers=headers), timeout=10) as r:
            stats = json.load(r)
            if stats:
                print(stats["source_fps"], stats["analysis_fps"])
        with urlopen(Request(api + "frame", headers=headers), timeout=10) as r:
            if r.status == 200:
                Path("preview.jpg").write_bytes(r.read())
        sleep(1)
finally:
    with urlopen(Request(api + "stop", data=b"", headers=headers), timeout=10) as r:
        print(r.status)
```

多路时在 `sources` 中最多填四项。至少两路有效输入且有两张空闲卡时，RK1820 可设 `cards=2`。统计、取帧和停止共用同一个会话头。取帧返回 202 表示等待新画面，约 9 秒没有取帧或读取统计后会话会过期。返回 410 时重新启动。
