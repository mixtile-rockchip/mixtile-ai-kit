# Streaming speech transcription

RK3568 uses English Zipformer and RK3588 uses a bilingual English and Chinese model. Download all components and check incremental captions with the sample before selecting a file or an RTSP stream with an audio track.

## Upload audio to the host

```bash
BASE=http://127.0.0.1:8088
curl -fsS -N -H 'Content-Type: audio/wav' --data-binary @speech.wav \
  "$BASE/api/examples/asr/live"
```

Use `curl -N` to disable buffering and read one JSON object per line. The upload limit is 24 MiB.

## Stream RTSP audio on the host

```bash
BASE=http://127.0.0.1:8088
curl -fsS -N -H 'Content-Type: application/json' \
  -d '{"source":"rtsp://192.168.1.20:554/stream"}' "$BASE/api/examples/asr/live"
```

Replace the URL first. Stop with Ctrl+C. The RK1820 Qwen3-ASR view uses a sample or the first 12 seconds of an uploaded recording.
