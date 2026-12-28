# Choose a detection model

## Still images

In Vision, open Image object detection and choose the target first. Host YOLO choices vary by chip. On RK1820, download YOLO26s and check boxes and labels against the bus sample.

## Video detection

Check the [multi-stream application](example-video.md) picker. RK3588 uses compatible YOLOv5 exports. RK1820 video supports YOLOv5s, YOLOv6s, YOLOv8s and YOLO26s. Video also requires compatible decoding and postprocessing.

For custom models check input shape, resizing, output layout and class labels. Verify the model in Model Hub before checking its application picker.
