# 流式语音转写

RK3568 使用英文 Zipformer，RK3588 使用中英双语版本。先下载全部组件，用样例音频确认字幕持续更新，再选择本地录音或带音轨的 RTSP 流。

## 主控上传音频

```bash
BASE=http://127.0.0.1:8088
curl -fsS -N -H 'Content-Type: audio/wav' --data-binary @speech.wav \
  "$BASE/api/examples/asr/live"
```

`curl -N` 关闭客户端缓冲，逐行读取 JSON。上传上限为 24 MiB。

## 主控接入 RTSP

```bash
BASE=http://127.0.0.1:8088
curl -fsS -N -H 'Content-Type: application/json' \
  -d '{"source":"rtsp://192.168.1.20:554/stream"}' "$BASE/api/examples/asr/live"
```

请先替换地址，Ctrl+C 停止。RK1820 的 Qwen3-ASR 入口使用样例或上传文件的前 12 秒。
