# 容器安装与首次推理

## 在 RK3568 和 RK3588 上安装

已打开本页面的设备可直接验证示例。新设备需要基于 Ubuntu ARM64 的 Mixtile OS、systemd、sudo、Rockchip NPU 驱动，并能访问 GitHub 和 GHCR。容器使用特权模式，服务监听全部网口，请在可信网络中使用。

```bash
sudo apt-get update && sudo apt-get install -y git curl
git clone https://github.com/mixtile-rockchip/mixtile-ai-kit.git
cd mixtile-ai-kit
./install-docker.sh
./install.sh
```

脚本会启动 Docker，拉取镜像并注册主机更新服务。重启后执行 `sudo docker start mixtile-ai`，访问 `http://<board-ip>:8088/`。

## 验证第一个示例

在视觉应用中打开图像分类，按提示下载适用的模型，再运行样例图片。模型和样例文件齐全后，可以断网在设备上推理。
