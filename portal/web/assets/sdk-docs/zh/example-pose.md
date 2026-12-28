# 多人姿态估计

RK3588 使用兼容的 YOLOv8 姿态模型，RK1820 使用 YOLO26s-Pose。切换图片或视频视图。图片可上传，视频可选内置舞蹈视频或一路 RTSP。检查肩、肘、膝等关键点是否跟随人物。

## 在 RK3588 上测试照片

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: image/jpeg' --data-binary @photo.jpg \
  "$BASE/api/examples/pose" -o pose.jpg
```

## 接入摄像头

沿用[预览会话](example-video.md)流程，将 `video` 改为 `pose`。主控启动用 `/api/examples/pose/start`，加速卡用 `/api/rk1820/pose/start` 并传 `"model":"YOLO26s-Pose"`。`sources` 只填一个 RTSP 地址或 `dance-trio.mp4`。两种设备都从 `/api/examples/pose/` 读取帧、统计并停止。
