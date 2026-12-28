# Multi-stream object detection

Select a device and download a video detector. All four sample inputs are enabled by default. Before starting, switch any input to RTSP or disable unused slots. Keep at least one active input. Compare [video and analysis FPS](video-benchmark.md), then stop the preview.

## External input

- Preview accepts the four sample names `shibuya-00.mp4` through `shibuya-03.mp4`, `rtsp://` URLs and `null` for a disabled slot. Arbitrary local paths are unsupported.
- Import a custom MP4 in the host background video task view. For direct file classification on the board, use the [command-line example](adapter.md).
- Replace the address and check the video track on a machine with FFmpeg and camera access.

```bash
ffprobe -v error -rtsp_transport tcp -select_streams v:0 \
  -show_entries stream=codec_name,width,height 'rtsp://192.168.1.20:554/stream'
```

## RK3588 and RK1820 preview sessions

The script uses one sample on RK3588, prints frame rates and saves the latest image as `preview.jpg`. For RK1820, download YOLO26s and set `device` to `"rk1820"`. For a camera, replace the sample name in `sources` with the RTSP URL.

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

Provide up to four entries in `sources`. With at least two active inputs and two free RK1820 cards, set `cards=2`. Reuse the session header for stats, frames and stop. HTTP 202 on a frame request means no fresh image yet. The session expires after about nine seconds without a frame or stats request. Restart on HTTP 410.
