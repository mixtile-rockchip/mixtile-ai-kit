# HTTP 接口与鉴权

## 确认调用地址

下面命令访问当前设备。远程调用时使用开发板 IP 和实际端口。只在可信网络开放服务。

```bash
BASE=http://127.0.0.1:8088
curl -fsS "$BASE/api/health"
curl -fsS "$BASE/api/examples/capabilities" | python3 -m json.tool
```

| 场景 | 接口与前提 |
| --- | --- |
| 应用发现 | `GET /api/examples/capabilities` 返回应用、目标和可用模型 |
| 单模型测试 | `POST /api/model-test`，需 `X-Model-Test: 1`，可从模型测试窗口复制请求代码 |
| 常驻聊天 | [加载、提问、卸载](services.md)，后续调用带 `X-Chat-Session` |
| 视频预览 | [启动、取帧、停止](example-video.md)，后续调用带 `X-Preview-Session` |
| 加速卡 | [RK1820](rk1820.md) 通过 `GET /api/rk1820` 查询，`POST /api/rk1820/run` 单次推理 |

## 开发者 API

`/v1/` 接口需要开发者密钥。用[API 调试](http://127.0.0.1:8088/#api)中的密钥管理创建密钥，主机管理员可通过 `sudo docker exec mixtile-ai cat /data/project/api-admin-token` 在本地读取管理凭据。管理凭据仅用于管理操作。将开发者密钥放入客户端环境变量 `AI_API_KEY`，避免写入源码。

```bash
BASE=http://127.0.0.1:8088
curl -fsS -H "Authorization: Bearer $AI_API_KEY" "$BASE/v1/models"
```

[OpenAPI](http://127.0.0.1:8088/openapi.json)列出部分接口。运行时可用性还取决于芯片、模型和服务。401 检查密钥，404 检查设备及路由，409 检查模型下载状态和卡占用，410 表示预览已结束。
