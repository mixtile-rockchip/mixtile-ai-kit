# 文字检测与识别

在主控下载 PP-OCRv4 的检测、识别组件与字典。先用样图运行，再上传一张文字清晰的照片。检查文本行和标注位置。RK1820 的 PaddleOCR-VL 可以在对应设备入口测试。

## 主控样图与自定义图片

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

主控返回 JSON。`lines` 是识别结果，`image` 是带 Base64 数据的标注图。文字太小时可先裁剪到文字区域再上传。
