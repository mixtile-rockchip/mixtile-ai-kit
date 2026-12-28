# RKNN 输入与输出

## 运行内置分类示例

先完成[原生 SDK 准备](delivery.md)。样例将短边缩放至 256，居中裁剪为 224 × 224。RGB24 输入应为 150528 字节。

```bash
./build/inspect_model models/resnet50.rknn
wc -c models/crop.rgb
./build/classify models/resnet50.rknn models/crop.rgb runtime/examples/synset.txt
```

## 复用一个上下文

1. 用 `mixtile_open` 打开一次，调用 `mixtile_counts` 和 `mixtile_tensor` 检查输入输出。
2. 每个输入构造一个 `mixtile_input`。分类示例使用连续 NHWC、UINT8 像素。
3. 调用 `mixtile_infer`，通过 `mixtile_output` 读取浮点输出。处理每次调用的负数错误码。
4. 使用或复制结果后调用 `mixtile_release`。释放后指针失效。退出前调用 `mixtile_close`。同一上下文的访问应串行。
