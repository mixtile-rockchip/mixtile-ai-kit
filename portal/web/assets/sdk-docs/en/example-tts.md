# Speech synthesis

Download Piper Lessac on RK3588. Enter 1 to 240 characters of English text, synthesize and listen with the web player. Adjust punctuation to change pauses.

## Save a WAV file

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"text":"Good morning. Welcome to our office. Please try the speech demo."}' "$BASE/api/examples/tts" -o speech.wav
```

The endpoint returns WAV audio. Open `speech.wav` in a local player or use it as input for [Streaming speech transcription](example-asr.md).
