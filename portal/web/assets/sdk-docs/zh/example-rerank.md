# 文本重排

先输入查询，再输入两段候选文本，比较哪个更相关。保持查询不变，替换一个候选可检查排序是否符合预期。

## RK3588 对比两段文本

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"text":"Where is the train station?","sentences":["The station is beside the park.","The library opens at nine."]}' "$BASE/api/examples/rerank"
```

主控 `sentences` 必须恰好两项，查询与每段文字各不超过 240 个字符。读取 `result`。RK1820 的 Qwen3-Reranker 使用查询和单段文本评分。
