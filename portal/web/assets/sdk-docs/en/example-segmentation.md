# Instance segmentation

Choose an instance segmentation model and start with the bus image. Try a photo with overlapping objects and check that individual masks are distinct. Download the corresponding package for each target.

## Use YOLO26s-Seg on RK1820

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"model":"YOLO26s-Seg","cards":1,"image":"bus.jpg"}' "$BASE/api/rk1820/run"
```

Base64-decode `png` to save the annotated image.

## RK3568 and RK3588

Choose an image and run the example. To integrate a host model, copy the [generated Python request](python-sdk.md) in its test dialog. It includes the actual filename, task and checksum. Generate a new request after switching models.
