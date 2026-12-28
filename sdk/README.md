# Native RKNN examples

Run these commands in Bash at the root of the checkout on an RK3568 or
RK3588 board. Both programs call `librknnrt.so` directly. Docker supplies
the development files once. The compiled programs run without the portal,
an HTTP connection or an API token.

On an RK3588 host with RK1820 cards, these examples use the host NPU.
See [RK1820 accelerators](../portal/web/assets/sdk-docs/en/rk1820.md)
for card selection and RKNN3 runtime setup.

| Example | Input | Result |
| --- | --- | --- |
| [Inspect a model in C](#inspect-a-model-in-c) | A board-compatible `.rknn` file | Runtime and driver versions, input and output counts |
| [Classify a photo in C++](#classify-a-photo-in-c) | Sample image or your own JPEG or PNG | Top ImageNet class and inference time |
| [Classify a video or camera stream](#classify-a-video-or-camera-stream) | Local file, RTSP stream or V4L2 camera | One classification per sampled frame |

## Prepare the board

Complete [installation](../README.md#1-install-on-mixtile-os) once. Use your
normal board account for the build and inference.

```bash
sudo apt-get install -y build-essential cmake python3-pil
./sdk/export-runtime.sh
cmake -S sdk -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --parallel 2
./sdk/prepare-example.py
```

The export copies `rknn_api.h`, `librknnrt.so`, the sample photo and the
ImageNet labels from the local `mixtile-ai` container into `runtime/`.
If you already have the Rockchip headers and library, configure CMake with
`-DRKNN_ROOT=/path/to/runtime`. That directory must contain
`include/rknn_api.h` and `lib/librknnrt.so`. The sample commands below use
the exported photo and labels in `runtime/examples/`.

`prepare-example.py` detects the chip from the device tree, downloads its
ResNet-50 export and verifies the checksum. It reuses a matching
`models/resnet50.rknn` on later runs. It also converts the photo to
`models/crop.rgb`. Run preparation separately on each board.

## Inspect a model in C

```bash
./build/inspect_model models/resnet50.rknn
```

Look for the runtime and driver versions followed by `Inputs 1` and
`Outputs 1`. To check a different model, replace the path with the file
you converted for this board.

```bash
./build/inspect_model "$HOME/models/my-model.rknn"
```

[inspect_model.c](examples/inspect_model.c) opens the model, queries the
runtime and tensor counts, then closes it. This checks whether the driver
can load the graph. Inference also requires matching inputs and a decoder
for that model's outputs.

## Classify a photo in C++

```bash
./build/classify models/resnet50.rknn models/crop.rgb runtime/examples/synset.txt
```

The sample should print `Top 1 [285] n02124075 Egyptian cat` and a time in
milliseconds. The timer covers `mixtile_infer`, including input submission,
NPU execution and output retrieval. It excludes model loading and image decoding.

For your own image, copy it to the board and change the path below. Each
preparation replaces `models/crop.rgb`.

```bash
./sdk/prepare-example.py --image "$HOME/photo.jpg"
./build/classify models/resnet50.rknn models/crop.rgb runtime/examples/synset.txt
```

[prepare-example.py](prepare-example.py) applies EXIF orientation, converts
to RGB, scales the short side to 256 pixels and takes a 224 × 224 center
crop. [classify.cpp](examples/classify.cpp) expects a packed RGB24 buffer
of exactly 150,528 bytes. Run `./sdk/prepare-example.py` again to restore
the sample.

## Classify a video or camera stream

Install FFmpeg once and enable pipeline error reporting in the current shell.

```bash
sudo apt-get install -y ffmpeg
set -o pipefail
```

FFmpeg decodes the source, samples five frames per second and writes RGB24
frames to the pipe. The `-` argument makes `classify` read standard input.
It opens ResNet-50 once and prints a frame number, class and inference time
for each crop. These are whole-crop predictions. There are no bounding boxes.
Adjust `fps=5` to change the sampling rate or remove `fps=5,` to process
every decoded frame. Press **Ctrl+C** to stop a live stream.

### Local MP4

For a test clip, copy the included dance video once. Skip this step if
you already have a video on the board.

```bash
sudo docker cp mixtile-ai:/opt/rk3588/devkit/rknn/pose/samples/dance-trio.mp4 runtime/examples/
```

Set `VIDEO` to the sample or your own file. The program reads to the end
of the file. Add `-re` before `-i` for playback at the original speed.

```bash
VIDEO=runtime/examples/dance-trio.mp4
ffmpeg -nostdin -loglevel error -i "$VIDEO" -map 0:v:0 \
  -vf 'fps=5,scale=256:256:force_original_aspect_ratio=increase,crop=224:224' \
  -pix_fmt rgb24 -f rawvideo pipe:1 | \
  ./build/classify models/resnet50.rknn - runtime/examples/synset.txt
```

The ImageNet classifier predicts an object in the center crop. Scenes with
several people can produce misleading labels.

### RTSP camera or video server

Use the camera's complete stream URL, including the stream path. The board
must be able to reach the camera. Check the first video track with
`ffprobe` before starting inference.

```bash
RTSP_URL='rtsp://192.168.1.20:554/stream'
ffprobe -v error -rtsp_transport tcp -select_streams v:0 \
  -show_entries stream=codec_name,width,height "$RTSP_URL"
ffmpeg -nostdin -loglevel error -rtsp_transport tcp -i "$RTSP_URL" -map 0:v:0 \
  -vf 'fps=5,scale=256:256:force_original_aspect_ratio=increase,crop=224:224' \
  -pix_fmt rgb24 -f rawvideo pipe:1 | \
  ./build/classify models/resnet50.rknn - runtime/examples/synset.txt
```

If your camera only supports UDP, change `tcp` to `udp` in both commands.
If H.264 reports missing reference frames when you connect, wait for the
next keyframe. If warnings continue, check the stream in `ffprobe`.
Try a lower-resolution substream if the board falls behind on decoding.

### USB camera

Check the device names first. Choose the video capture node for your USB
camera. Rockchip boards may also expose HDMI and codec devices.

```bash
grep -H . /sys/class/video4linux/video*/name
CAMERA=/dev/video0
ffmpeg -nostdin -loglevel error -f v4l2 -i "$CAMERA" -map 0:v:0 \
  -vf 'fps=5,scale=256:256:force_original_aspect_ratio=increase,crop=224:224' \
  -pix_fmt rgb24 -f rawvideo pipe:1 | \
  ./build/classify models/resnet50.rknn - runtime/examples/synset.txt
```

If capture fails, check permissions with `ls -l "$CAMERA"` and list supported
modes with `ffmpeg -f v4l2 -list_formats all -i "$CAMERA"`. Select a supported
mode with options such as `-video_size 640x480 -framerate 30` before `-i`.

## Use the SDK in your own project

Install the two headers, shared libraries and example binaries into a local
prefix. This also shows how to build the existing C++ example outside CMake.

```bash
cmake --install build --prefix "$PWD/dist"
c++ -std=c++17 sdk/examples/classify.cpp -Idist/include -Ldist/lib \
  -lmixtile_rknn -Wl,-rpath,'$ORIGIN/../lib' -o dist/bin/my-classifier
./dist/bin/my-classifier models/resnet50.rknn models/crop.rgb runtime/examples/synset.txt
```

Keep `bin/` and `lib/` together when moving the program. Supply your model,
labels and input separately. See [mixtile_rknn.h](mixtile_rknn.h) for the C API.

1. Open the model once with `mixtile_open`. Inspect each input and output
   with `mixtile_counts` and `mixtile_tensor`.
2. Pack one `mixtile_input` per input. For this classifier use unsigned
   8-bit RGB in NHWC order. Convert BGR frames and remove row padding first.
3. Call `mixtile_infer`, then read float scores with `mixtile_output`.
   This example chooses the highest of 1,000 scores. Other models may need
   different preprocessing and decoding.
4. Consume or copy the outputs before `mixtile_release`. Release after
   every frame, then reuse the context. Call `mixtile_close` at shutdown.
   Serialize access to one context or use a separate context per thread.
