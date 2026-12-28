# 安装与首次推理

已经打开网页的设备可以直接从第二步开始。安装命令在开发板主机执行。

## 1. 安装容器

适用于已安装 Rockchip NPU 驱动、支持 systemd 和 sudo 的 ARM64 Ubuntu 或 Debian。需要访问 Docker 软件源、GitHub 和 GHCR。容器以特权模式运行，网页监听全部 IPv4 地址，无登录页，请在可信网络使用。

```bash
sudo apt-get update && sudo apt-get install -y git curl
git clone https://github.com/mixtile-rockchip/mixtile-ai-kit.git
cd mixtile-ai-kit
./install-docker.sh
./install.sh
```

首次安装想把模型放到已挂载的 SSD，改用 `./install.sh --data-root /data` 执行最后一步。详见[存储位置与更新](update.md)。

## 2. 验证一次推理

1. 在浏览器访问 `http://<开发板IP>:8088/`。打开[视觉应用](http://127.0.0.1:8088/#examples/vision)，选择图像分类。
2. 在主控上选择名称以 `resnet50-v2-7` 开头的模型，按提示下载完整模型。镜像包含推理程序，首次使用模型需要联网下载。
3. 用内置猫图运行分类，查看预测类别和推理耗时。使用 ResNet-50 时，预期首项为 `Egyptian cat`。

## 3. 查看设备实际支持的应用

先看[各芯片支持的应用](hardware.md)，再用以下命令查看本机状态。从电脑执行仓库中的命令时，将回环地址改为开发板的 IP 和端口。网页中的命令已自动填入当前访问地址。

```bash
BASE=http://127.0.0.1:8088
curl -fsS "$BASE/api/health"
curl -fsS "$BASE/api/examples/capabilities" | python3 -m json.tool
```

`readiness.state` 应为 `ready`。应用列表中的 `installable` 表示还需下载模型。连接了加速卡时，查看每个 `targets` 的状态。
