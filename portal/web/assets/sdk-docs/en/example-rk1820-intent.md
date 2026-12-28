# Text classification

Download Laya for RK1820 and classify a short customer service message. Check the label and try paraphrasing the request.

## Run Laya

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"model":"Laya","cards":1,"prompt":"I need to cancel my order."}' "$BASE/api/rk1820/run"
```

Read the classification in `text`. For generated replies see [LLM Chat](example-chat.md).
