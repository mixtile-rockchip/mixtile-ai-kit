# Smart search

Open **Language → Smart search**. Try a suggestion or type a query. The first result has the highest cosine similarity in this collection. Scores can be negative and do not represent probabilities.

- **Images** uses GME on one RK1820. Try “a cup of coffee” or replace the gallery with up to seven JPEG, PNG or WebP images.
- **Passages** works with the same GME model, Qwen3-Embedding-0.6B on RK1820 or MiniLM on RK3588. Edit up to seven passages, one per line. Use English with MiniLM.

Choose **Load model** to prepare the current collection before entering a query, or select **Search** directly. The session reuses unchanged items and unloads after 60 seconds idle, when you switch models or leave the page. Use **Unload model** to release it sooner. Inference time excludes loading. MiniLM runs once per request unless you preload it.

## Search on RK1820

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"model":"gme-Qwen2-VL-2B-Instruct","prompt":"A cat","images":["coffee.jpg","chelsea.jpg","bus.jpg"]}' "$BASE/api/rk1820/search"
curl -fsS -H 'Content-Type: application/json' \
  -d '{"model":"gme-Qwen2-VL-2B-Instruct","prompt":"A child rides a bike.","passages":["A meeting starts soon.","A kid is cycling."]}' "$BASE/api/rk1820/search"
```

Read the zero-based `index` and `score` in each item of `results`. For a custom image, replace a sample name with `{"media":"BASE64_JPEG"}`. Requests without a session token release the card immediately.

## Compare passages on RK3588

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"sentences":["A child rides a bike.","A kid is cycling.","A meeting starts soon."]}' "$BASE/api/examples/embedding"
```

The first sentence is the query. Use up to 240 characters per text. Read the score for each passage in `result`.
