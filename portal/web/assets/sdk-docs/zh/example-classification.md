# 图像分类

在主控选择 ResNet-50 或 MobileNetV2，下载后用内置猫图运行。查看得分最高的类别。分类器为整张输入图给出类别，需要区分不同物体时请用[目标检测](example-image-detection.md)。

## 查看主控模型测试清单

```bash
BASE=http://127.0.0.1:8088
curl -fsS "$BASE/api/model-test" | python3 -m json.tool
```

在应用的样例窗口选择图片并运行。需要接入自己的程序时，复制窗口生成的 [Python 请求](python-sdk.md)。它会带上当前模型文件名、任务和校验值。更换模型后重新复制。

也可以直接在板上[构建 C++ 分类器](delivery.md)。
