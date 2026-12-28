# LLM Chat

## Start chatting

1. In Language open LLM Chat. Choose the host or RK1820, select a model and download it if prompted.
2. Set context and output limits before loading. Click **Load model** and wait for readiness before sending.
3. For images load a vision-language model, attach a picture and ask a question. Start a new conversation for a new image. Unload before switching targets or models.

## Choose a window

Input, images, history and output share the context. Limits depend on the export and card count. Two-card Qwen3-4B uses the native 2K graphs for the fast 2K window and the 32K export for longer windows. Generation speed in `tok/s` excludes model loading.

## Check limits and host models

```bash
BASE=http://127.0.0.1:8088
curl -fsS "$BASE/api/chat/session" | python3 -m json.tool
curl -fsS "$BASE/api/application-models?app=chat"
```

`card_limits` and `placement_limits` report installed accelerator limits. See [Chat sessions](services.md) for full requests. For repeated lists try a new chat and ask for a one-sentence summary.
