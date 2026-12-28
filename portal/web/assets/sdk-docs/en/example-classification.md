# Image classification

Choose ResNet-50 or MobileNetV2 on the host, download it and classify the sample cat. Inspect the top label. For separate objects in a scene, use [object detection](example-image-detection.md).

## Inspect the host model test catalog

```bash
BASE=http://127.0.0.1:8088
curl -fsS "$BASE/api/model-test" | python3 -m json.tool
```

Choose an image and run the example. To integrate a host model, copy the [generated Python request](python-sdk.md) in its test dialog. It includes the actual filename, task and checksum. Generate a new request after switching models.

Alternatively, [build the native C++ classifier](delivery.md) on the board.
