#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
zoo=${1:?Pass the path to the RKNN3 Model Zoo checkout}
deps="$zoo/3rdparty"
mkdir -p build/search
"${CXX:-g++}" -std=c++17 -O2 -s -Wall -Wextra native/search/gme.cpp \
  -I"$deps/rknpu3/include" -I"$deps/tokenizer/include" \
  "$deps/tokenizer/lib/Linux/aarch64/libtokenizer.a" \
  -L"$deps/rknpu3/Linux/aarch64" -lrknn3_api -lpthread -ldl -o build/search/gme
