# 文本分类

下载 RK1820 的 Laya 模型，用简短客服消息测试意图分类。观察标签，再换一种说法验证。

## 运行 Laya

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"model":"Laya","cards":1,"prompt":"I need to cancel my order."}' "$BASE/api/rk1820/run"
```

读取 `text` 获取分类结果。要生成对话回复，使用[大模型对话](example-chat.md)。
