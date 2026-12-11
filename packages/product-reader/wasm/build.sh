#!/bin/sh
# Builds wasm/kernels.c into src/kernels.js (the .wasm, base64, inlined so that bundlers have no asset to handle).
# Needs clang and wasm-ld with the wasm32 target (LLVM >= 15; the Swift toolchain's work too): TOOLCHAIN=<their folder>.
set -e
cd "$(dirname "$0")"
T=${TOOLCHAIN:-$(dirname "$(command -v clang)")}
LD=$T/wasm-ld; [ -x "$LD" ] || LD=$T/wasm-ld.exe
"$T/clang" --target=wasm32 -O3 -msimd128 -ffast-math -fno-builtin -nostdlib -Wl,--no-entry -Wl,--import-memory \
  -Wl,--export-dynamic -Wl,--export=__heap_base -fuse-ld="$LD" -o kernels.wasm kernels.c
{
  echo "// WebAssembly SIMD kernels of the engine (engine_wasm.js), built from wasm/kernels.c by wasm/build.sh:"
  echo "// $(sha256sum kernels.wasm | cut -c1-64) kernels.wasm, $(wc -c < kernels.wasm | tr -d ' ') bytes."
  printf 'export const KERNELS_BASE64 = "%s";\n' "$(base64 -w0 kernels.wasm)"
} > ../src/kernels.js
rm kernels.wasm
echo "src/kernels.js rebuilt"
