# 下载与切换模型

## 从应用开始

1. 进入视觉、音频或语言应用，先选任务，再选主控或 RK1820。应用只列出已适配的模型。
2. 选择模型与来源，确认下载。使用同一来源取得整套文件。下载完成后选择样例或上传输入。
3. 切换模型前先停止预览或卸载聊天模型。列表没更新时重新打开应用。

## 从模型库开始

[模型库](http://127.0.0.1:8088/#models)可以浏览其他芯片的目录。不可用的下载按钮通常表示当前设备不支持该目标。下载后用“运行示例”检查结果。一个模型能运行单独的测试，并不保证每个应用都支持它。

- ONNX 是转换输入。要在主控 NPU 上运行，先[按芯片转换](convert.md)。
- 已有 RKLLM 或带运行代码的压缩包，请看[模型包导入](packages.md)。
- RK1820 的分段图、权重和词表要配套保留。升级旧版 Qwen3-4B 时，可在模型库重新点下载，补齐 2K 文件。

## 查询选择结果

```bash
BASE=http://127.0.0.1:8088
curl -fsS "$BASE/api/examples/capabilities" | python3 -c '
import json, sys
for item in json.load(sys.stdin)["items"]:
    for device, app in item.get("targets", {"local":item}).items():
        print(item["id"], device, app["state"], app.get("selected", "-"))'
```

`selected` 是对应应用的模型标识。部分卡上应用使用 `choices` 和 `models`，没有 `selected`。
