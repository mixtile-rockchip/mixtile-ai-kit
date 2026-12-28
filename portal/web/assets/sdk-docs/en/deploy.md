# Installation and first inference

If the portal is open, start at step 2. Run installation commands on the board host.

## 1. Install the container

Use ARM64 Ubuntu or Debian with systemd, sudo, the Rockchip NPU driver and access to Docker packages, GitHub and GHCR. Use a trusted network. The privileged container exposes the portal on all IPv4 interfaces without a login.

```bash
sudo apt-get update && sudo apt-get install -y git curl
git clone https://github.com/mixtile-rockchip/mixtile-ai-kit.git
cd mixtile-ai-kit
./install-docker.sh
./install.sh
```

To store models on an SSD already mounted at `/data`, replace the last command with `./install.sh --data-root /data` on the first install. See [Updates and storage](update.md).

## 2. Verify inference

1. Open `http://<board-ip>:8088/` and select Image classification in [Vision](http://127.0.0.1:8088/#examples/vision).
2. Choose the host and select the model beginning with `resnet50-v2-7`. Download the complete package when prompted. The image includes the runners. Download model weights online before first use.
3. Classify the sample cat. Check the prediction and inference time. ResNet-50 should return `Egyptian cat` first.

## 3. Discover applications

See [application support by device](hardware.md) and check the live catalog below. When copying from GitHub to another computer, replace the loopback address with the board IP and port. The portal fills in its own address.

```bash
BASE=http://127.0.0.1:8088
curl -fsS "$BASE/api/health"
curl -fsS "$BASE/api/examples/capabilities" | python3 -m json.tool
```

Look for `ready` in `readiness.state`. An `installable` application needs a model download. Check each entry in `targets` on a board with accelerators.
