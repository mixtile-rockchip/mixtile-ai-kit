# Install and run your first example

## Mixtile OS on RK3568 and RK3588

If this portal is already running, skip to the first example. A fresh install requires Ubuntu ARM64 with systemd, sudo, the Rockchip NPU driver and access to GitHub and GHCR. Use a trusted network. The privileged service listens on all interfaces.

```bash
sudo apt-get update && sudo apt-get install -y git curl
git clone https://github.com/mixtile-rockchip/mixtile-ai-kit.git
cd mixtile-ai-kit
./install-docker.sh
./install.sh
```

The scripts start Docker, pull the image and register the host update service. After a reboot run `sudo docker start mixtile-ai`. Open `http://<board-ip>:8088/`.

## First example

Open Vision and select Image classification. Download a compatible model if prompted, then classify the sample photo. Once the files are on the device, local inference can run without internet access.
