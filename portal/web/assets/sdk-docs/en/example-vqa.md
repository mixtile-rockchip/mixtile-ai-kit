# Image question answering

The Image question answering application uses SmolVLM on RK1820. Download the model, choose a sample or upload a photo, then enter a specific question. Identify the subject before asking about color or position.

## Ask about the cat sample

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"model":"SmolVLM-500M-Instruct","cards":1,"image":"chelsea.jpg","prompt":"Which animal is in this image?"}' "$BASE/api/rk1820/run"
```

Read the answer in the `text` field of the JSON response.

## Use Qwen3-VL

In [LLM Chat](example-chat.md), load an image-capable model and attach a picture for follow-up questions.
