# INT8 calibration and validation

## Prepare calibration data

Use representative lighting, object sizes and backgrounds. Keep a separate validation set. Match resizing, padding, channel order and normalization between calibration and deployment.

## Validate in Model Converter

1. Build an unquantized baseline using the same model, chip and template.
2. Choose INT8 and supply the calibration data expected by the template. A ZIP can contain up to 500 entries, 128 MiB compressed and 256 MiB extracted.
3. Compare misses, false positives, memory and inference time on the same board. Keep inputs and thresholds fixed. Run several trials after loading. Check preprocessing before adjusting calibration data.
