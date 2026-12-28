# Open-vocabulary object detection

Choose a device and model, then download the package. Run `cup` on the coffee image. Change the phrase or upload a photo. Try a short and specific noun phrase if no object matches.

## RK3588 returns an annotated JPEG

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"text":"cup"}' "$BASE/api/examples/grounding" -o cup.jpg
```

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: image/jpeg' --data-binary @photo.jpg \
  "$BASE/api/examples/grounding?text=cup" -o custom.jpg
```

For uploads, URL-encode the description in the `text` query parameter.

## RK1820 returns JSON

Download Qwen3-VL-2B-Instruct first. Set the object using `prompt`.

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"model":"Qwen3-VL-2B-Instruct","cards":1,"image":"coffee.jpg","prompt":"cup"}' "$BASE/api/rk1820/grounding"
```
