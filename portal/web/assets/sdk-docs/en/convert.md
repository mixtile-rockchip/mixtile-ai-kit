# Convert ONNX to RKNN

## Choose the target

Open [Model Converter](http://127.0.0.1:8088/#convert) and upload an ONNX file (up to 256 MiB) or choose an uploaded source. Analyze it and verify input size, channel order, normalization and output template.

1. Select `rk3568` or `rk3588` for the destination board. The workflow is shared. Each target needs its own RKNN export.
2. Start with an unquantized baseline, then evaluate [INT8](quantize.md).
3. Open the completed job and download its `.rknn` artifact. The retained `.onnx` file is the original source.

## Verify the export

Run `./build/inspect_model PATH` on the target board. Then compare predictions on a fixed sample. The application picker also checks target, task and format. RK1820 needs a compatible RKNN3 export.
