# English–Chinese translation

Choose a model, type a short sentence and select a target language. Use a compatible Qwen model on RK3588 or HY-MT1.5 on RK1820. Verify the translation direction with one sentence first.

## Translate into Chinese on RK3588

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"text":"The next train arrives in five minutes.","to":"zh"}' "$BASE/api/examples/translate"
```

Set `to` to `zh` or `en`. Send up to 500 characters and read `translation` from the response.
