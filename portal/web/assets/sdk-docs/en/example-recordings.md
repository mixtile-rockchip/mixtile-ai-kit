# Multilingual recording transcription

Select and download SenseVoice Small on RK3588 and try a sample recording. Other models with a model test dialog use the input contract shown in that dialog.

## SenseVoice sample

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"sample":"en.wav"}' "$BASE/api/examples/recordings"
```

Select `en.wav`, `zh.wav`, `yue.wav`, `ja.wav` or `ko.wav`. Read the transcript from `result` in the JSON response.

## Upload a recording

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: audio/wav' --data-binary @speech.wav \
  "$BASE/api/examples/recordings"
```

Uploads are limited to 24 MiB. For live captions see [Streaming speech transcription](example-asr.md).
