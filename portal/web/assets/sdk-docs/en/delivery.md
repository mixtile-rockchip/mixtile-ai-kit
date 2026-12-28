# Use the SDK outside Docker

## RK3568 and RK3588 host NPU

Work on the board in the root of the `mixtile-ai-kit` checkout. Create the standard container using the [installation guide](deploy.md). After export the native program calls the host NPU directly. Inference needs no web connection.

```bash
sudo apt-get install -y build-essential cmake python3-pil
./sdk/export-runtime.sh
cmake -S sdk -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --parallel 2
./sdk/prepare-example.py
./build/inspect_model models/resnet50.rknn
./build/classify models/resnet50.rknn models/crop.rgb runtime/examples/synset.txt
```

## Verify the result

`inspect_model` prints the runtime and driver versions, `Inputs 1` and `Outputs 1`. Expect `Top 1 [285] n02124075 Egyptian cat`. The timer includes input submission, execution and output retrieval.

- `runtime/` contains exported headers, libraries, a photo and labels. See `sdk/examples/` for the source.
- The preparation script detects the chip from the device tree and verifies its ResNet-50 download. It uses a separate `models/` in the checkout and needs access to Hugging Face or its mirror.
- Run `./sdk/prepare-example.py --image photo.jpg` and repeat the final command. Omit `--image` to restore the sample.

Next, try [video classification](adapter.md) or the [full SDK guide](https://github.com/mixtile-rockchip/mixtile-ai-kit/blob/main/sdk/README.md).
