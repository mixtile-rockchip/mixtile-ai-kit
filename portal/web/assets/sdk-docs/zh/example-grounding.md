# 开放词汇目标检测

在设备和模型列表选好目标，下载配套模型。使用咖啡图，输入 `cup`，运行后更换描述或上传图片。没有匹配时，用一个具体、简短的名词短语重试。

## RK3588 返回标注后的 JPEG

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

上传时将描述放在 `text` 查询参数中，特殊字符需 URL 编码。

## RK1820 返回 JSON

下载 Qwen3-VL-2B-Instruct 后运行。这里使用 `prompt` 指定对象。

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"model":"Qwen3-VL-2B-Instruct","cards":1,"image":"coffee.jpg","prompt":"cup"}' "$BASE/api/rk1820/grounding"
```
