# Python client examples

These examples use the Python 3 standard library and the running portal. From a computer, use the board's address. See the [native SDK](delivery.md) for direct runtime access.

## List available applications

```python
import json
from urllib.request import urlopen

base = "http://127.0.0.1:8088"
with urlopen(base + "/api/examples/capabilities", timeout=15) as r:
    for app in json.load(r)["items"]:
        print(app["id"], app["state"], app.get("model", ""))
```

## Run the Python code from a model test

Choose an installed model in Model Hub. Open its test dialog and expand **Test code · Python**. Download the script after choosing the sample or upload. The first line shows the command. For an uploaded image, provide the path on the machine running Python.

```bash
python3 test_model.py photo.jpg
```

For a built-in sample run `python3 test_model.py` without a filename. Regenerate the script when changing the model, input mode or board. The script uses `X-Model-Test: 1`. Developer keys apply to the [developer API](rest.md).

## Generate a depth map from your photo

Download the model in Monocular depth estimation on RK3588. Put a JPEG next to the script and open `depth.jpg` after running it.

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

The upload sends raw image bytes. Chat and text endpoints use JSON. See the [chat session example](services.md).
