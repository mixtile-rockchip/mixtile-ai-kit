# Monocular depth estimation

On RK3588 download Depth Anything V2 Small. Compare the foreground and background in the sample. The colors show relative depth and do not provide distances in meters.

## Save the depth map for the sample

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{}' "$BASE/api/examples/depth" -o depth.jpg
```

## Use your own photo

Replace `photo.jpg` in the working directory. Send JPEG, PNG or WebP up to 6 MiB and 12 megapixels with the matching content type.

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: image/jpeg' --data-binary @photo.jpg \
  "$BASE/api/examples/depth" -o depth-custom.jpg
```
