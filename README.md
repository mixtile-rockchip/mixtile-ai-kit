# Mixtile AI Kit

Run vision, audio and language examples on RK3568 and RK3588 boards.
Both use one ARM64 image. Download models in Model Hub or
[import a package](examples/README.md).

[Release 0.1.0](https://github.com/mixtile-rockchip/mixtile-ai-kit/releases/tag/v0.1.0)
uses `ghcr.io/mixtile-rockchip/mixtile-ai-kit:0.1.0`. The `latest` tag
tracks the most recent release. The installer pulls the exact image digest listed in the GitHub release.

## 1. Install on Mixtile OS

Use an Ubuntu ARM64 board with systemd, sudo and the Rockchip NPU driver.
Use a trusted network. The privileged container listens on all interfaces
without a login.

```bash
sudo apt-get update && sudo apt-get install -y git curl
git clone https://github.com/mixtile-rockchip/mixtile-ai-kit.git
cd mixtile-ai-kit
./install-docker.sh
./install.sh
```

Open `http://<board-ip>:8088/`. In **Model Hub**, search for
`resnet50-v2-7`, select **Download to device**, then **Run example**.
The sample photo should return **Egyptian cat**.

## 2. Use the native SDK

On the same board, export the runtime from the installed container. Build
and run the C and C++ examples outside Docker.

```bash
sudo apt-get install -y build-essential cmake python3-pil
./sdk/export-runtime.sh
cmake -S sdk -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --parallel 2
./sdk/prepare-example.py
./build/inspect_model models/resnet50.rknn
./build/classify models/resnet50.rknn models/crop.rgb runtime/examples/synset.txt
```

To use your own image, run `./sdk/prepare-example.py --image photo.jpg`
and repeat the last command. See the [C API](sdk/mixtile_rknn.h) and
[C++ classifier](sdk/examples/classify.cpp) for integration.

## 3. Update and restart

Use **Settings → System Update** or rerun `./install.sh`. The host systemd
service replaces the container, preserves `/var/lib/mixtile-ai/data` and
restores the previous container if the new one fails its health check.
After a reboot, run `sudo docker start mixtile-ai`.

The [image build and release guide](release/README.md) covers the
`ghcr.io/mixtile-rockchip/mixtile-ai-kit` package.
