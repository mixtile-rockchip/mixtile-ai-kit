# Mixtile AI Kit

Run AI applications on RK3568 and RK3588 boards, including RK3588 hosts
with RK1820 cards. Use one ARM64 image. Download models in Model Hub or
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

Open `http://<board-ip>:8088/`. In **Vision → Image classification**, select
the host chip, choose the model starting with `resnet50-v2-7` and download
it when prompted. Classify the sample photo and look for **Egyptian cat**.
Open **Documentation** for
per-application inputs, examples and HTTP requests. For a list of supported
applications by chip, see the [English](portal/web/assets/sdk-docs/en/hardware.md)
or [Chinese](portal/web/assets/sdk-docs/zh/hardware.md) guide.

On an RK3588 host with RK1820 cards, choose a device and a compatible
model in the application or chat. **Device Monitor → RK1820 quick test** lists
installed and downloadable models. Select **Download model**, then
**Run model**. The image includes the inference programs. Downloads
contain weights, graphs and related data such as labels and tokenizers.
The board needs matching firmware and a PCIe driver.
Grant the `video` group read/write access to `/dev/pcie-rkep-*` on the host.

See the [RK1820 guide](portal/web/assets/sdk-docs/en/rk1820.md) for card
selection, runtime updates and a one-shot detection request.

For **Qwen3-4B** on two RK1820 cards, select **2K · Fast** in Chat or
choose a longer window to use the 32K export. If you already have the
32K model, select **Download to device** in Model Hub once to add the
2K files (36.27 MB). Both versions share the same weights.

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
