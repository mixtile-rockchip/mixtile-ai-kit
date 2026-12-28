# Text detection and recognition

Download the PP-OCRv4 detector, recognizer and dictionary for the host. Try the sample and then a clear photo of text. Inspect recognized lines and their locations. On RK1820 choose PaddleOCR-VL in the accelerator view.

## Host sample and custom photo

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{}' "$BASE/api/examples/ocr" -o ocr.json
```

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: image/jpeg' --data-binary @photo.jpg \
  "$BASE/api/examples/ocr" -o ocr-custom.json
```

The host returns JSON. Inspect `lines` for recognition results and `image` for a Base64 data URL with annotations. Crop to the text area before uploading if the characters are too small.
