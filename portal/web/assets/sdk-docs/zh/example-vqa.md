# 图片问答

在配有 RK1820 的设备上，图片问答应用使用 SmolVLM。下载后选择样图或上传图片，在提问框输入一个具体问题。先确认主体，再问颜色或位置。

## 使用猫图提问

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"model":"SmolVLM-500M-Instruct","cards":1,"image":"chelsea.jpg","prompt":"Which animal is in this image?"}' "$BASE/api/rk1820/run"
```

从返回的 JSON 中读取 `text` 获取回答。

## 使用 Qwen3-VL

在[大模型对话](example-chat.md)选择支持图片的模型并加载，再添加图片进行多轮提问。
