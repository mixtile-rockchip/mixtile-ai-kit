# Mixtile AI Kit

Run vision, audio and language examples on RK3568 and RK3588 boards.
Both use one ARM64 image. Download models in Model Hub or
[import a package](examples/README.md).

## 1. Install on Mixtile OS

Use an Ubuntu or Debian ARM64 board with systemd, sudo and the Rockchip NPU driver.
Use a trusted network. The privileged container listens on all interfaces
without a login.

```bash
sudo apt-get update && sudo apt-get install -y git curl
git clone https://github.com/mixtile-rockchip/mixtile-ai-kit.git
cd mixtile-ai-kit
./install-docker.sh
./install.sh
```

`install-docker.sh` starts Docker and reuses an existing installation.
On a new board it runs [Docker's official install script](https://get.docker.com/).

Open `http://<board-ip>:8088/`. In **Model Hub**, search for
`resnet50-v2-7`, select **Download to device**, then **Run example**.
The sample photo should return **Egyptian cat**.

On an RK3588 host with provisioned RK1820 cards, select the host or an
accelerator in multi-stream detection, open-vocabulary detection and pose
estimation. This preview requires a matching PCIe driver, firmware and
container access to the card devices. Download compatible models first.

## 2. Use the native SDK

Follow the [native SDK guide](sdk/README.md) to inspect a model in C or
classify images, video files, USB camera frames and RTSP streams in C++.
The examples run directly on the board's NPU. Export the runtime once.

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
and repeat the last command.

## 3. Update and restart

Use **Settings → System Update** or rerun `./install.sh`. The host systemd
service replaces the container, preserves `/var/lib/mixtile-ai/data` and
restores the previous container if the new one fails its health check.
After a reboot, run `sudo docker start mixtile-ai`.
