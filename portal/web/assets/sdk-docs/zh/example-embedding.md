# 文本向量化

在 RK3588 使用 MiniLM，输入两句话，比较语义相近和不相关的内容。卡上可使用 Qwen3-Embedding，向量维度与主控模型可能不同。

## RK3588 输入 2 至 8 句话

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"sentences":["A child rides a bike.","A kid is cycling."]}' "$BASE/api/examples/embedding"
```

每句话最多 240 个字符，结果在 `result`。比较或建库时保持模型和预处理一致。

## RK1820 单句向量

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"model":"Qwen3-Embedding-0.6B","cards":1,"prompt":"A child rides a bike."}' "$BASE/api/rk1820/run"
```

从 `embedding` 读取向量数组，`text` 中显示维度。
