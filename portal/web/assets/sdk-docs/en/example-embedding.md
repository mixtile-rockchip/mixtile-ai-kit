# Text embeddings

Use MiniLM on RK3588 and compare related and unrelated sentences. On RK1820 choose Qwen3-Embedding. Vector dimensions can differ between models.

## Send 2 to 8 sentences on RK3588

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"sentences":["A child rides a bike.","A kid is cycling."]}' "$BASE/api/examples/embedding"
```

Each sentence may contain up to 240 characters. Read `result`. Use the same model and preprocessing across the index.

## Embed one sentence on RK1820

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"model":"Qwen3-Embedding-0.6B","cards":1,"prompt":"A child rides a bike."}' "$BASE/api/rk1820/run"
```

Read the vector array in `embedding` and the dimension count in `text`.
