# Multi-person pose estimation

Use a compatible YOLOv8 pose model on RK3588 or YOLO26s-Pose on RK1820. Switch between photo and video. Upload a photo or choose the dance clip or one RTSP stream. Check that shoulders, elbows and knees follow the people.

## Test a photo on RK3588

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: image/jpeg' --data-binary @photo.jpg \
  "$BASE/api/examples/pose" -o pose.jpg
```

## Connect a camera

Follow the [preview session](example-video.md) workflow with `pose` in place of `video`. Start at `/api/examples/pose/start` for the host, or `/api/rk1820/pose/start` with `"model":"YOLO26s-Pose"` for the card. Supply just one RTSP URL or `dance-trio.mp4` in `sources`. Both devices use `/api/examples/pose/` for frames, stats and stop.
