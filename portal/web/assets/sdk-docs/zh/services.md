# 加载与复用聊天会话

## 加载一次，多次提问

先为 RK3588 下载一个聊天模型。使用 RK1820 时，下载 Qwen2.5-0.5B-Instruct 并将 `target` 改为 `"rk1820"`。下面用 Python 3 加载一次、连续提问两次，最后释放模型。应用需自行传入历史消息，只有支持历史的模型会使用这些消息。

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

## 使用 RK1820 或图片

- 从 `GET /api/rk1820` 选择已安装的对话模型。加载时将 `target` 改为 `rk1820`，`key` 使用模型的 `model` 字段，`devices` 可填实际总线地址列表。
- `GET /api/chat/session` 返回支持的上下文和闲置超时。加载请求可传 `settings`，例如 `{"context_tokens":2048,"max_output_tokens":512}`。输入、历史、图片和输出共用上下文。
- 对支持图片的会话，向 `/api/chat/session` 发送 `action=image` 和 `media`（JPEG 的 Base64 字符串，无前缀），携带会话头。提问时在请求体传回 `image_id`。
- 要流式接收，给 `/api/chat` 增加 `"stream":true`，逐条读取 SSE 的 `choices[0].delta.content`。最后一条包含结束原因，流以 `[DONE]` 结束。
