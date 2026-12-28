# Local language models

## Choose a runtime

- On RK3588 import a compatible `.rkllm` text model. Direct imports default to 1024 tokens. A ZIP manifest can declare 1024 to 4096 tokens.
- Single-card RK1820 chat uses a `rknn3-llm` package. The manifest accepts 1024 to 131072 tokens. Actual capacity depends on the export and card memory.
- Choose supported multi-stage and vision-language exports from Model Hub.

## Run a model

In Language, open LLM Chat. Pick a target and model, adjust the context and load. Wait for loading to finish before sending a message. Unload before switching models or cards. Use the [HTTP session API](services.md) to keep a model loaded across requests.
