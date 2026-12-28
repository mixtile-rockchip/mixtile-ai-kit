# 在容器外使用 SDK

## RK3568 与 RK3588 主控

在开发板主机的 `mixtile-ai-kit` 仓库根目录操作。先按[安装指南](deploy.md)创建标准容器。导出后，C/C++ 程序直接调用主控 NPU，运行时无需访问网页。

```bash
sudo apt-get install -y build-essential cmake python3-pil
./sdk/export-runtime.sh
cmake -S sdk -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --parallel 2
./sdk/prepare-example.py
./build/inspect_model models/resnet50.rknn
./build/classify models/resnet50.rknn models/crop.rgb runtime/examples/synset.txt
```

## 检查结果

`inspect_model` 打印运行库和驱动版本，以及 `Inputs 1`、`Outputs 1`。分类结果应包含 `Top 1 [285] n02124075 Egyptian cat`。计时包含输入提交、推理和输出读取。

- `runtime/` 包含导出的头文件、运行库、样图和标签。示例代码在 `sdk/examples/`。
- 准备脚本从设备树识别芯片，下载并校验对应的 ResNet-50。它独立使用仓库下的 `models/`，需要访问 Hugging Face 或镜像站。
- 运行 `./sdk/prepare-example.py --image photo.jpg` 后重跑最后一条命令。省略 `--image` 可恢复样图。

继续阅读[视频与摄像头分类](adapter.md)或[完整 SDK 指南](https://github.com/mixtile-rockchip/mixtile-ai-kit/blob/main/sdk/README.md)。
