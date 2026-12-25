#!/usr/bin/env bash
# Extract the two RKNN development files, sample and labels from the installed image.
set -euo pipefail
cd "$(dirname "$0")/.."
image_root=/opt/rk3588
zoo="$image_root/official_model_zoo/rknn_model_zoo-2.5.0/3rdparty/rknpu2"
docker_cmd=(docker)
if (( EUID )); then docker_cmd=(sudo docker); fi
container=$("${docker_cmd[@]}" inspect --type container -f '{{.Id}}' mixtile-ai)
mkdir -p runtime/{include,lib,examples}
temp=$(mktemp -d runtime/.export.XXXXXXXX)
trap 'rm -rf -- "$temp"' EXIT
extract() {
    "${docker_cmd[@]}" cp -L "$container:$1" - | tar -xOf - > "$temp/$2"
    test -s "$temp/$2"
}
extract "$zoo/include/rknn_api.h" rknn_api.h
extract "$zoo/Linux/aarch64/librknnrt.so" librknnrt.so
extract "$image_root/web/assets/demos/chelsea.jpg" chelsea.jpg
extract "$image_root/official_models/mobilenet/model/synset.txt" synset.txt
chmod 644 "$temp"/*
mv "$temp/rknn_api.h" runtime/include/
mv "$temp/librknnrt.so" runtime/lib/
mv "$temp/chelsea.jpg" "$temp/synset.txt" runtime/examples/
echo "Exported ARM64 runtime and sample files to $PWD/runtime"
