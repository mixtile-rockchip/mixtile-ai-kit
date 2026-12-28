# 多语种录音转写

在 RK3588 上选择 SenseVoice Small，下载模型后选择样例录音。切换到模型测试窗口的其他模型时，按该模型的输入要求调用。

## SenseVoice 样例

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"sample":"en.wav"}' "$BASE/api/examples/recordings"
```

可选 `en.wav`、`zh.wav`、`yue.wav`、`ja.wav`、`ko.wav`。返回 JSON 的 `result` 包含转写结果。

## 上传自己的录音

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: audio/wav' --data-binary @speech.wav \
  "$BASE/api/examples/recordings"
```

上传上限 24 MiB。实时字幕见[流式语音转写](example-asr.md)。
