# Measure video performance

## Read frame rates

Start one [video detection stream](example-video.md) and add inputs gradually. Compare video FPS and analysis FPS after warm-up. Totals sum the streams. Four 30 FPS sources deliver about 120 FPS together. Completed inference throughput depends on the model, device and load.

## Locate the bottleneck

1. For low input FPS, check RTSP connectivity, codec, resolution and source frame rate from the board.
2. For low analysis FPS with steady input, keep sources fixed while comparing models, card counts and concurrent tasks. Monitor CPU, NPU and temperature.
3. For automated measurements reuse the preview session and read `stats`. Stop the session explicitly. Report steady-state performance separately from model loading.
