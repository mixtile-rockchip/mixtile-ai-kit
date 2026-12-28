# Resident chat sessions

## Load once and ask multiple questions

Download an RK3588 chat model first. For RK1820, download Qwen2.5-0.5B-Instruct and set `target` to `"rk1820"`. This Python 3 example loads once, asks twice and releases the model. Send history in `messages` for models that support it.

```python
import json
from urllib.request import Request, urlopen

base = "http://127.0.0.1:8088"
target = "rk3588"

def call(path, payload=None, token=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["X-Chat-Session"] = token
    body = None if payload is None else json.dumps(payload).encode()
    with urlopen(Request(base + path, body, headers), timeout=300) as response:
        return json.load(response)

session = "/api/chat/session"
if target == "rk1820":
    key = "Qwen2.5-0.5B-Instruct"
else:
    models = call("/api/application-models?app=chat")
    if not models:
        raise SystemExit("Download an RK3588 chat model first.")
    key = models[0]["id"]

info = call(session, {"action": "load", "target": target, "key": key, "devices": []})
token = info["token"]
try:
    messages = []
    for question in ["What is 2 + 3?", "What is 7 + 8?"]:
        messages.append({"role": "user", "content": question})
        result = call("/api/chat", {"messages": messages}, token)
        answer = result["choices"][0]["message"]["content"]
        print(answer)
        messages.append({"role": "assistant", "content": answer})
finally:
    call(session, {"action": "unload"}, token)
```

## Use RK1820 or images

- Select an installed chat model from `GET /api/rk1820`. Set `target` to `rk1820` and `key` to its `model` value. Pass actual bus IDs in `devices` to pin cards.
- `GET /api/chat/session` returns supported windows and the idle timeout. The load request accepts `settings` such as `{"context_tokens":2048,"max_output_tokens":512}`. Inputs, history, images and output share the window.
- For image chat, send `action=image` and `media` (a JPEG encoded as Base64 without a prefix) to `/api/chat/session` with the session header. Include the returned `image_id` in the question body.
- For streaming, add `"stream":true` to `/api/chat`. Read SSE `choices[0].delta.content` chunks. The last result has a finish reason and the stream ends with `[DONE]`.
