# Oriented object detection

For ships or angled vehicles, choose a YOLOv8 OBB model on RK3568 or RK3588. Download the model and check that the outlines follow the long sides of ships in the harbor sample.

## List available host models

```bash
BASE=http://127.0.0.1:8088
curl -fsS "$BASE/api/model-test" | python3 -m json.tool
```

Choose an image and run the example. To integrate a host model, copy the [generated Python request](python-sdk.md) in its test dialog. It includes the actual filename, task and checksum. Generate a new request after switching models. Choose the model for the `obb` task.
