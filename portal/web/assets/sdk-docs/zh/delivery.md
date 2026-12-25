# 在容器外使用 SDK

## RK3568 和 RK3588 主控 NPU

在已按标准流程安装容器的开发板上，进入发布仓库根目录，导出对应运行库并编译 C/C++ 分类示例。准备脚本会下载样例模型。

```bash
sudo apt-get install -y build-essential cmake python3-pil
./sdk/export-runtime.sh
cmake -S sdk -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --parallel 2
./sdk/prepare-example.py
./build/classify models/resnet50.rknn models/crop.rgb runtime/examples/synset.txt
```

头文件和示例源码位于 `sdk/`。如需更换图片，运行 `./sdk/prepare-example.py --image photo.jpg`，再执行最后一条分类命令。
