# Use the SDK outside Docker

## RK3568 or RK3588 host NPU

From the release repository on a board with the standard container installed, export the matching runtime and build the C/C++ classification example. The preparation script downloads the sample model.

```bash
sudo apt-get install -y build-essential cmake python3-pil
./sdk/export-runtime.sh
cmake -S sdk -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --parallel 2
./sdk/prepare-example.py
./build/classify models/resnet50.rknn models/crop.rgb runtime/examples/synset.txt
```

The SDK headers and sample code are in `sdk/`. To use a different photo, run `./sdk/prepare-example.py --image photo.jpg` and repeat the last command.
