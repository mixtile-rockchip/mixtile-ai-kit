# 接入 C/C++ 工程

先完成[运行库导出与构建](delivery.md)。在仓库根目录将构建产物安装到独立目录，并用系统编译器重新链接分类程序。

## 编译并验证

```bash
cmake --install build --prefix "$PWD/dist"
c++ -std=c++17 sdk/examples/classify.cpp -Idist/include -Ldist/lib \
  -lmixtile_rknn -Wl,-rpath,'$ORIGIN/../lib' -o dist/bin/my-classifier
./dist/bin/my-classifier models/resnet50.rknn models/crop.rgb runtime/examples/synset.txt
```

## 集成到自己的工程

- 添加 `dist/include` 头文件路径，链接 `dist/lib` 下的 `libmixtile_rknn`。部署时保持 `bin/` 和 `lib/` 的相对位置。
- 模型、输入和类别标签由应用提供。替换模型时，先核对输入布局、预处理及输出解析。
- [C 接口](https://github.com/mixtile-rockchip/mixtile-ai-kit/blob/main/sdk/mixtile_rknn.h)和[C++ 分类示例](https://github.com/mixtile-rockchip/mixtile-ai-kit/blob/main/sdk/examples/classify.cpp)适用于主控 RKNN。RK1820 使用[独立的 RKNN3 运行库](rk1820.md)。
