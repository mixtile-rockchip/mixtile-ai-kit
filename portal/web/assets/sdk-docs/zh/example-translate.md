# 中英短句翻译

选择模型，输入短句并指定目标语言。RK3588 可以使用 Qwen 文本模型，RK1820 提供 HY-MT1.5。先用一句话验证方向，再换自己的文本。

## RK3588 翻译成中文

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"text":"The next train arrives in five minutes.","to":"zh"}' "$BASE/api/examples/translate"
```

`to` 使用 `zh` 或 `en`，输入最多 500 个字符。读取返回的 `translation`。
