# Video and camera classification

[Build the classifier](delivery.md) first. Run these commands in Bash in the checkout on the host. The classifier loads once and prints a label and timing for each center crop. For boxes use [multi-stream detection](example-video.md).

## Local video

```bash
sudo apt-get install -y ffmpeg
set -o pipefail
sudo docker cp mixtile-ai:/opt/rk3588/devkit/rknn/pose/samples/dance-trio.mp4 runtime/examples/
VIDEO=runtime/examples/dance-trio.mp4
ffmpeg -nostdin -loglevel error -i "$VIDEO" -map 0:v:0 \
  -vf 'fps=5,scale=256:256:force_original_aspect_ratio=increase,crop=224:224' \
  -pix_fmt rgb24 -f rawvideo pipe:1 | \
  ./build/classify models/resnet50.rknn - runtime/examples/synset.txt
```

Set `VIDEO` to your own MP4. This FFmpeg example samples at `fps=5`. Remove `fps=5,` to process every decoded frame. The `-` argument reads packed RGB24 frames from standard input.

## RTSP and USB cameras

Replace the URL with a feed reachable from the board.

```bash
RTSP_URL='rtsp://192.168.1.20:554/stream'
ffmpeg -nostdin -loglevel error -rtsp_transport tcp -i "$RTSP_URL" -map 0:v:0 \
  -vf 'fps=5,scale=256:256:force_original_aspect_ratio=increase,crop=224:224' \
  -pix_fmt rgb24 -f rawvideo pipe:1 | \
  ./build/classify models/resnet50.rknn - runtime/examples/synset.txt
```

For USB, identify the capture node using `grep -H . /sys/class/video4linux/video*/name`. Replace `-rtsp_transport tcp -i "$RTSP_URL"` with `-f v4l2 -i /dev/video0` using your node. Press Ctrl+C to stop.
