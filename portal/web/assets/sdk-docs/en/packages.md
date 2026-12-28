# Import a model package

## Choose a format

In [Model Hub](http://127.0.0.1:8088/#models) select Import package, choose the runtime and download a manifest template. Import only trusted packages. The ZIP and its extracted contents must each fit within 3 GiB. Put `manifest.json` and the required files at the archive root.

| Runtime | Task | Required files |
| --- | --- | --- |
| `rkllm` | RK3588 text chat | `model.rkllm` |
| `rknn3-llm` | Single-card RK1820 text chat | `model.rknn`, `model.weight`, `model.tokenizer.gguf`, `model.embed.bin` |
| `onnx-cpu` | CPU audio separation | `model.onnx`, `sample.wav`, `run.py` |

## Build an RK3588 chat package

Choose a unique lowercase ID and a supported context size. Save this as `manifest.json` next to your weights.

```json
{
  "schema": 1, "id": "my-chat", "name": "My Chat", "version": "1",
  "task": "chat", "runtime": "rkllm", "context_tokens": 2048
}
```

```bash
zip -0 my-chat.zip manifest.json model.rkllm
BASE=http://127.0.0.1:8088
curl -fsS -H 'X-Model-Package: 1' --data-binary @my-chat.zip "$BASE/api/packages/import"
```

Open chat, choose the imported model and load it. Audio separation packages contain executable code. See the [example project](https://github.com/mixtile-rockchip/mixtile-ai-kit/tree/main/examples).
