# 视频与摄像头分类

先[构建分类程序](delivery.md)。以下命令在主机的仓库根目录用 Bash 执行。分类器加载一次模型，按帧输出中心区域的类别和耗时。要查看目标框，请使用[多路视频目标检测](example-video.md)。

## 本地视频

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

替换 `VIDEO` 即可接入自己的 MP4。`fps=5` 是这个 FFmpeg 示例的抽帧设置，移除 `fps=5,` 可以处理每个解码帧。`-` 让分类器从标准输入读取 RGB24 帧。

## RTSP 与 USB 摄像头

将地址替换为开发板可访问的真实视频流。

```bash
RTSP_URL='rtsp://192.168.1.20:554/stream'
ffmpeg -nostdin -loglevel error -rtsp_transport tcp -i "$RTSP_URL" -map 0:v:0 \
  -vf 'fps=5,scale=256:256:force_original_aspect_ratio=increase,crop=224:224' \
  -pix_fmt rgb24 -f rawvideo pipe:1 | \
  ./build/classify models/resnet50.rknn - runtime/examples/synset.txt
```

USB 摄像头先用 `grep -H . /sys/class/video4linux/video*/name` 找到采集节点，将 `-rtsp_transport tcp -i "$RTSP_URL"` 替换为 `-f v4l2 -i /dev/video0`，按实际设备改路径。使用 Ctrl+C 停止。
