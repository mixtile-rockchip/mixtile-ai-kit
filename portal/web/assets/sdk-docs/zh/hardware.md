# 各芯片支持的应用

点击应用查看输入格式和调用方法。RK1820 一列只表示加速卡能执行的任务。搭配 RK3588 时，主控也可独立运行。以本机返回的[应用列表](models.md)为准。

| 应用 | RK3568 | RK3588 | RK1820 |
| --- | :---: | :---: | :---: |
| [图片目标检测](example-image-detection.md) | ✓ | ✓ | ✓ |
| [图像分类](example-classification.md) | ✓ | ✓ | ✓ |
| [多路视频目标检测](example-video.md) | — | ✓ | ✓ |
| [单目深度估计](example-depth.md) | — | ✓ | — |
| [开放词汇目标检测](example-grounding.md) | — | ✓ | ✓ |
| [多人姿态估计](example-pose.md) | — | ✓ | ✓ |
| [实例分割](example-segmentation.md) | ✓ | ✓ | ✓ |
| [文字检测与识别](example-ocr.md) | ✓ | ✓ | ✓ |
| [旋转目标检测](example-oriented-detection.md) | ✓ | ✓ | — |
| [图片问答](example-vqa.md) | — | — | ✓ |
| [流式语音转写](example-asr.md) | ✓ | ✓ | ✓ |
| [多语种录音转写](example-recordings.md) | — | ✓ | — |
| [语音合成](example-tts.md) | — | ✓ | — |
| [大模型对话](example-chat.md) | — | ✓ | ✓ |
| [中英短句翻译](example-translate.md) | — | ✓ | ✓ |
| [文本向量化](example-embedding.md) | — | ✓ | ✓ |
| [文本重排](example-rerank.md) | — | ✓ | ✓ |
| [文本分类](example-rk1820-intent.md) | — | — | ✓ |

## 确认主控与容器

在开发板主机执行。设备树的 `compatible` 中应包含 `rockchip,rk3568` 或 `rockchip,rk3588`，标准镜像使用 `aarch64`。

```bash
tr '\0' '\n' < /proc/device-tree/compatible
uname -m
sudo docker ps -a --filter name=mixtile-ai
BASE=http://127.0.0.1:8088
curl -fsS "$BASE/api/sdk/environment?target=auto" | python3 -m json.tool
```

## 查看负载

在[设备监控](http://127.0.0.1:8088/#device)查看 CPU、内存、温度和主控 NPU。RK3588 可查看三个 NPU 核心。RK1820 在加速卡区域单独列出。主控和卡的占用分别统计。缺少读数时先[检查驱动](bsp.md)。
