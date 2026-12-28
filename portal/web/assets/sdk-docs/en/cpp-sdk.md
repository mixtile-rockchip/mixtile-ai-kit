# C/C++ integration

Complete [runtime export and build](delivery.md) first. In the repository root, install the build locally and link the classifier with the system compiler.

## Build and verify

```bash
cmake --install build --prefix "$PWD/dist"
c++ -std=c++17 sdk/examples/classify.cpp -Idist/include -Ldist/lib \
  -lmixtile_rknn -Wl,-rpath,'$ORIGIN/../lib' -o dist/bin/my-classifier
./dist/bin/my-classifier models/resnet50.rknn models/crop.rgb runtime/examples/synset.txt
```

## Integrate into a project

- Add `dist/include` and link `libmixtile_rknn` from `dist/lib`. Keep `bin/` and `lib/` together when moving the application.
- Supply the model, input and class labels. Check tensor layout, preprocessing and decoding before changing models.
- The [C API](https://github.com/mixtile-rockchip/mixtile-ai-kit/blob/main/sdk/mixtile_rknn.h) and [C++ classifier](https://github.com/mixtile-rockchip/mixtile-ai-kit/blob/main/sdk/examples/classify.cpp) target host RKNN. See [RKNN3 for RK1820](rk1820.md) for accelerators.
