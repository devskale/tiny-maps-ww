#!/bin/sh
# builds site/tts/en/matmul.wasm from scripts/wasm/matmul.rs (needs rustc with the wasm32-unknown-unknown target)
set -e
cd "$(dirname "$0")/../.."
rustc --target wasm32-unknown-unknown --crate-type cdylib -C opt-level=3 -C panic=abort -C target-feature=+simd128 \
  -C link-arg=--export=__heap_base -C link-arg=--strip-all scripts/wasm/matmul.rs -o site/tts/en/matmul.wasm
ls -l site/tts/en/matmul.wasm
