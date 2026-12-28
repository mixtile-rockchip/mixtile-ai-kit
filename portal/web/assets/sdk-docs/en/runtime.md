# RKNN inputs and outputs

## Run the reference classifier

Complete [native SDK setup](delivery.md) first. The sample scales the short side to 256 and takes a 224 × 224 center crop. Expect 150528 bytes of RGB24 input.

```bash
./build/inspect_model models/resnet50.rknn
wc -c models/crop.rgb
./build/classify models/resnet50.rknn models/crop.rgb runtime/examples/synset.txt
```

## Reuse one context

1. Call `mixtile_open` once. Inspect inputs and outputs with `mixtile_counts` and `mixtile_tensor`.
2. Construct a `mixtile_input` for each input. The classifier uses packed NHWC, UINT8 pixels.
3. Run `mixtile_infer` and read float output using `mixtile_output`. Check each call for negative errors.
4. Consume or copy results before `mixtile_release` invalidates the pointers. Use `mixtile_close` at shutdown and serialize access to each context.
