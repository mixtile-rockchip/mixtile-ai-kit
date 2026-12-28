# Image object detection

Choose the host or RK1820 and download a detector. Check pedestrians and vehicles in the bus photo, then upload your own image. For continuous input see [video detection](example-video.md).

## One RK1820 request with YOLO26s installed

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"model":"YOLO26s","cards":1,"image":"bus.jpg"}' "$BASE/api/rk1820/run"
```

## Upload a photo to RK1820

Place a JPEG named `photo.jpg` in the working directory. Use at most 4,096,000 pixels and 6 MiB after Base64 encoding. Send only the Base64 string in `media`. Open `result.png` after inference.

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

## Host models

Choose an image and run the example. To integrate a host model, copy the [generated Python request](python-sdk.md) in its test dialog. It includes the actual filename, task and checksum. Generate a new request after switching models.
