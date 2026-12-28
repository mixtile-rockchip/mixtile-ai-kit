# 实例分割

选择实例分割模型，使用公交车样图，再试一张存在遮挡的照片。检查不同实例的掩码是否分开。主控与加速卡需要各自下载对应模型。

## RK1820 使用 YOLO26s-Seg

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H 'Content-Type: application/json' \
  -d '{"model":"YOLO26s-Seg","cards":1,"image":"bus.jpg"}' "$BASE/api/rk1820/run"
```

对 `png` 字段进行 Base64 解码，即可保存标注图。

## RK3568 与 RK3588

在应用的样例窗口选择图片并运行。需要接入自己的程序时，复制窗口生成的 [Python 请求](python-sdk.md)。它会带上当前模型文件名、任务和校验值。更换模型后重新复制。
