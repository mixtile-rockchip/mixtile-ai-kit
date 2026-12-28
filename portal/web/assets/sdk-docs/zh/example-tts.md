# 语音合成

在 RK3588 选择 Piper Lessac，下载后输入 1 至 240 个字符的英文文本。点击合成，在网页播放器中试听。用标点调整停顿。

## 保存为 WAV

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"text":"Good morning. Welcome to our office. Please try the speech demo."}' "$BASE/api/examples/tts" -o speech.wav
```

接口返回 WAV 音频。用本机播放器打开 `speech.wav`。也可将它作为[流式语音转写](example-asr.md)的输入。
