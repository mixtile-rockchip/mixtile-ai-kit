# 导入模型包

## 选择类型

进入[模型库](http://127.0.0.1:8088/#models)的“导入模型包”，选择运行时并下载清单模板。只导入可信来源的压缩包。ZIP 和解压后的文件总量各不超过 3 GiB。把 `manifest.json` 和所需文件直接放在 ZIP 根目录。

| 运行时 | 用途 | 配套文件 |
| --- | --- | --- |
| `rkllm` | RK3588 文本对话 | `model.rkllm` |
| `rknn3-llm` | 单卡 RK1820 文本对话 | `model.rknn`、`model.weight`、`model.tokenizer.gguf`、`model.embed.bin` |
| `onnx-cpu` | CPU 音轨分离 | `model.onnx`、`sample.wav`、`run.py` |

## 制作 RK3588 聊天包

使用唯一的小写 ID，按模型实际能力设置上下文。将以下内容保存为 `manifest.json`，与权重放在同一目录。

```json
{
  "schema": 1, "id": "my-chat", "name": "My Chat", "version": "1",
  "task": "chat", "runtime": "rkllm", "context_tokens": 2048
}
```

```bash
zip -0 my-chat.zip manifest.json model.rkllm
BASE=http://127.0.0.1:8088
curl -fsS -H 'X-Model-Package: 1' --data-binary @my-chat.zip "$BASE/api/packages/import"
```

导入成功后打开聊天，选择模型并加载。音轨分离包含可执行脚本，参见[示例代码](https://github.com/mixtile-rockchip/mixtile-ai-kit/tree/main/examples)。
