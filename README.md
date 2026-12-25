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
To store models and user data on a drive mounted at `/data`, use
`./install.sh --data-root /data` on first install. Updates reuse
`/data/mixtile-ai`. The default directory is `/var/lib/mixtile-ai/data`.

Open `http://<board-ip>:8088/`. In **Model Hub**, search for
`resnet50-v2-7`, select **Download to device**, then **Run example**.
The sample photo should return **Egyptian cat**.

On an RK3588 host with RK1820 cards, choose a device and a compatible
model in the application or chat. **Device Monitor → RK1820 quick test** lists
installed and downloadable models. Select **Download model**, then
**Run model**. The image includes the inference programs. Downloads
contain weights, graphs and related data such as labels and tokenizers.
The board needs matching firmware and a PCIe driver.
Grant the `video` group read/write access to `/dev/pcie-rkep-*` on the host.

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
service replaces the container, preserves your data directory and
restores the previous container if the new one fails its health check.
After a reboot, run `sudo docker start mixtile-ai`.
