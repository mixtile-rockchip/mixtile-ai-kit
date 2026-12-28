# Applications by device

Follow an application link for inputs and examples. The RK1820 column lists tasks that run on the cards. The RK3588 host can also run its own tasks. Check the [live application list](models.md) on your board.

| Application | RK3568 | RK3588 | RK1820 |
| --- | :---: | :---: | :---: |
| [Image object detection](example-image-detection.md) | ✓ | ✓ | ✓ |
| [Image classification](example-classification.md) | ✓ | ✓ | ✓ |
| [Multi-stream object detection](example-video.md) | — | ✓ | ✓ |
| [Monocular depth estimation](example-depth.md) | — | ✓ | — |
| [Open-vocabulary object detection](example-grounding.md) | — | ✓ | ✓ |
| [Multi-person pose estimation](example-pose.md) | — | ✓ | ✓ |
| [Instance segmentation](example-segmentation.md) | ✓ | ✓ | ✓ |
| [Text detection and recognition](example-ocr.md) | ✓ | ✓ | ✓ |
| [Oriented object detection](example-oriented-detection.md) | ✓ | ✓ | — |
| [Image question answering](example-vqa.md) | — | — | ✓ |
| [Streaming speech transcription](example-asr.md) | ✓ | ✓ | ✓ |
| [Multilingual recording transcription](example-recordings.md) | — | ✓ | — |
| [Speech synthesis](example-tts.md) | — | ✓ | — |
| [LLM Chat](example-chat.md) | — | ✓ | ✓ |
| [English–Chinese translation](example-translate.md) | — | ✓ | ✓ |
| [Text embeddings](example-embedding.md) | — | ✓ | ✓ |
| [Document reranking](example-rerank.md) | — | ✓ | ✓ |
| [Text classification](example-rk1820-intent.md) | — | — | ✓ |

## Identify the host and container

Run on the board. The device tree should include `rockchip,rk3568` or `rockchip,rk3588` in `compatible`. The standard image targets `aarch64`.

```bash
tr '\0' '\n' < /proc/device-tree/compatible
uname -m
sudo docker ps -a --filter name=mixtile-ai
BASE=http://127.0.0.1:8088
curl -fsS "$BASE/api/sdk/environment?target=auto" | python3 -m json.tool
```

## Check utilization

Open [Device Monitor](http://127.0.0.1:8088/#device) for CPU, memory, temperature and host NPU activity. RK3588 exposes three NPU cores. RK1820 cards have separate readings. For missing values, [check the driver](bsp.md).
