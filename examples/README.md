# Import a model

Open **Model Hub → Import package**. Choose a file, then select **Import**.
To make a ZIP, expand **Create a ZIP package**, choose a runtime and download
`manifest.json`. Edit its name and ID. Put the files at the ZIP root.
Use a unique lowercase ID with letters, numbers, underscores or hyphens.
The archive and its extracted files must each fit within 3 GiB.
Only import trusted packages on a development network. The portal has no
login or signing step and audio packages include executable code.

## Chat

On RK3588 you can import a compatible `.rkllm` file directly. Its filename
becomes the display name and its context defaults to 1024 tokens. Use a ZIP
to specify the context supported by your export.

| Target | Runtime | Files alongside manifest.json |
| --- | --- | --- |
| RK3588 | `rkllm` | `model.rkllm` |
| RK1820 | `rknn3-llm` | `model.rknn`, `model.weight`, `model.tokenizer.gguf`, `model.embed.bin` |

```json
{
  "schema": 1, "id": "my-chat", "name": "My Chat", "version": "1",
  "task": "chat", "runtime": "rkllm", "context_tokens": 4096
}
```

Select **Open chat → Load model**. Unload any active model first.
These packages use the built-in text chat workers. The loader accepts context
windows of 1024–4096 tokens on RK3588. For a single-card RK1820 ZIP,
set `runtime` to `rknn3-llm`. The manifest accepts 1024–131072 tokens.
Choose a value within your export and available memory. Split graphs, image models
and raw training weights need separate integration.

## Separate two speakers

Use the [example manifest](sepformer/manifest.json) and [run.py](sepformer/run.py)
with the [SepFormer Libri2Mix ONNX export](https://huggingface.co/codebucketsolutions/sepformer-libri2mix-onnx)
as `model.onnx` and a mixed speech sample as `sample.wav`. From `sepformer/` run

```sh
zip -0 ../speakers.zip manifest.json model.onnx run.py sample.wav
```

Open **Audio** and choose the imported model. Select **Separate tracks** to
use the sample, or upload WAV, MP3 or FLAC up to 32 MiB. This example uses
the first six seconds. Play or download each WAV separately.

The CPU runner calls `run(audio, model)` with a mono float32 NumPy array
and an ONNX Runtime session. Return a finite array of shape
`(len(audio), len(outputs))` with two to four tracks. The hook runs in a
restricted process with no network or package installation.

## HTTP

```sh
base=http://127.0.0.1:8088/api/packages
curl -fsS -H 'X-Model-Package: 1' --data-binary @speakers.zip "$base/import"
curl -fsS -H 'X-Model-Package: 1' --data-binary @my-chat.rkllm "$base/import?filename=my-chat.rkllm"
curl -fsS "$base"
curl -fsS -H 'X-Model-Package: 1' --data-binary @conversation.wav "$base/sepformer-libri2mix/run" > tracks.json
```

Replace the board address as needed. The run response contains base64 WAV
tracks, load time and inference time. Omit the audio body to use the sample.
Packages persist in `/data/project/packages/<id>`. Use **Files** in Model Hub
to remove an installed package before reusing its ID.
