# Windows ARM64 (Snapdragon X) support

Measured on a Snapdragon X Plus (X1P42100, Adreno X1-45, Hexagon HTP v73) laptop
running Windows 11 24H2 ARM64 with 16 GB RAM. A 35 s song generates end to end
on-device; a 30 s song takes ~100-120 s with everything warm (resident service)
and ~225 s cold (first run, all compiles and loads paid).

## TL;DR

- Build the C++ backend with **clang** (llvm-mingw), not MSVC. Under MSVC
  `cl.exe` the ggml NEON branch is dead (`__ARM_NEON`, `__aarch64__`,
  `__ARM_FP16_FORMAT_IEEE` and the `__fp16` type are all undefined), so every
  kernel compiles to its scalar body while CMake still reports the ARM feature
  probes as success. Measured LM music decode on this machine: 875 tokens in
  304 s (MSVC build, 4 threads, loop depth 2) vs 750 tokens in 11.6 s (clang
  build, 8 threads, loop depth 1). Toolchain, threads and loop depth all
  changed between those runs, so do not read the whole gap as one cause.
- Use a **native ARM64 CMake**. The x86_64 CMake from w64devkit, running under
  ARM64 emulation, mis-detects `CMAKE_SYSTEM_PROCESSOR=AMD64` because Windows
  rewrites its environment block to AMD64. Kitware's `windows-arm64` zip works:
  https://github.com/Kitware/CMake/releases/download/v4.3.2/cmake-4.3.2-windows-arm64.zip
- **Thread defaults**: `backend_cpu_n_threads()` divided logical cores by two
  (SMT heuristic). Oryon has no SMT, so the DiT got 4 of 8 cores. Both the
  audio backend (`src/cpp/src/backend.h`) and `acemusic-lm` now honour
  `ACEMUSIC_CPU_THREADS` and otherwise use all logical cores (LM keeps its
  1-thread host pool when a GPU is present).
- **Loop depth**: `ACEMUSIC_LOOP_DEPTH=1` is worth ~20% on the LM at a measured
  −0.3% SongBench mean (repo RESULTS.md). The GGUF reserves 3 depth slots.
- **DiT steps**: `ACEMUSIC_DIT_STEPS=8` with `--whole-song` measured 56% less
  DiT compute than the evaluated streaming steps=15. Default remains 15.
- **Vulkan on Adreno**: works, but `GGML_VK_DISABLE_INTEGER_DOT_PRODUCT=1` is
  required (the int-dot path never finishes plan stage on the X1-45 driver).
  `GGML_VK_VISIBLE_DEVICES=0` selects the Adreno over the Dozen D3D12 device.
  No cooperative matrix on this driver, so large-matmul throughput is poor:
  DiT eval ~33 s on Vulkan vs ~9 s on CPU (ONNX Runtime CPU EP, see below).
  Vulkan LM decode measured 22 tok/s; CPU-clang LM decode is faster (750 tokens in 11.6 s).

## CPU build (clang, recommended)

Prerequisites: native ARM64 CMake (above), llvm-mingw clang
(`winget install MartinStorsjo.LLVM-MinGW.UCRT` provides a native
aarch64 clang 22), MSVC BuildTools ARM64 (for the Windows SDK libraries when
building the Vulkan variant), git.

```bat
call "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvarsall.bat" arm64
set LLVM_BIN=<llvm-mingw>\bin
set PATH=%LLVM_BIN%;%PATH%
cmake -S src\cpp -B src\cpp\build-arm64-clang -G Ninja -DLLAMA_BUILD_TOOLS=ON ^
  -DCMAKE_BUILD_TYPE=Release ^
  -DCMAKE_C_COMPILER="%LLVM_BIN%\clang.exe" -DCMAKE_CXX_COMPILER="%LLVM_BIN%\clang++.exe" ^
  -DCMAKE_C_FLAGS="-D_WIN32_WINNT=0x0A00 -DWINVER=0x0A00" ^
  -DCMAKE_CXX_FLAGS="-D_WIN32_WINNT=0x0A00 -DWINVER=0x0A00"
cmake --build src\cpp\build-arm64-clang -j 8 --target acemusic-lm acemusic-audio llama-quantize
```

Notes:

- Build with the default (GNU/UCRT) target. `--target=aarch64-pc-windows-msvc`
  with plain clang.exe fails at link (`lld-link` invocation) in our tests.
- `-D_WIN32_WINNT=0x0A00` is required with mingw headers or vendored
  cpp-httplib fails on `CreateFile2`.
- The configure log should show `HAVE_FP16_VECTOR_ARITHMETIC - Success` and
  `-mcpu=native+dotprod+i8mm+nosve+nosme`. If FP16 shows Failed, you are not
  building with clang.

## Vulkan build (optional)

Requires the ARM64 Vulkan SDK (the x64 SDK's `vulkan-1.lib` fails ARM64
linking): https://sdk.lunarg.com/sdk/download/1.4.357.0/warm/vulkansdk-windows-ARM64-1.4.357.0.exe
Silent install needs elevation:
`vulkansdk-windows-ARM64-1.4.357.0.exe --accept-licenses --default-answer --confirm-command install`
then `VULKAN_SDK=C:\VulkanSDK\1.4.357.0` with `Bin` on PATH.

Build in a **fresh** directory with `-DGGML_VULKAN=ON`. The long scratch path
trips CMake's 250-char object-path limit in the shader-gen sub-build; build
through a short `subst` drive (e.g. `subst S: C:\path\to\checkout`) as the
project's own x64 CI pattern suggests. Do not drop the SDK's `vulkan-1.dll`
beside the executables; the dynamic dispatcher uses the system loader.

Runtime environment on Adreno X1-45:

```bat
set GGML_VK_VISIBLE_DEVICES=0
set GGML_VK_DISABLE_INTEGER_DOT_PRODUCT=1
```

## Measured performance (Snapdragon X Plus, solo, AC power)

| Stage | Backend | Measured |
|---|---|---|
| LM music decode (750 tok, depth 1) | clang CPU ggml Q4_K_M | 11.6 s (65 tok/s) |
| LM music decode | Vulkan ggml Q4_K_M, int-dot off | 39.6 s / 875 tok (22 tok/s) |
| LM plan decode (161 tok) | clang CPU | ~4 s |
| DiT eval (876 frames) | ORT CPU EP, fp32 ONNX (compact GDN) | 6.1–9.6 s |
| DiT eval (768 frames) | ggml Vulkan | ~33 s |
| DiT eval (768 frames) | ggml CPU clang, standalone `acemusic-dit`, 1 evaluation | 11.7 s |
| Audio decoder chunk (128 frames) | QNN EP on Hexagon NPU, fp16 | 2.15 s |
| Audio decoder chunk | ggml CPU, pipeline whole-song decode (641 s over 9 chunks) | ~71 s |

The fastest measured chain is a hybrid that the stock CLI cannot select today:
LM on CPU-clang ggml, DiT on ONNX Runtime CPU EP (compact-GDN export), decoder
on the Hexagon NPU via the QNN EP. Foundation pieces live in the fork's
`snapdragon/` folder (demo scripts, fixed-shape graphs — see its README for
caveats). Warm end-to-end for a 30 s song projects to ~100 s; cold (all loads
and shader/graph compiles) the measured 30 s chain was ~225 s as run (LM
generation, encoder dump and integrated DiT+decoder in separate processes).

## Known limits on this hardware

- Whole-graph QNN/DirectML execution of the DiT does not work yet: QNN GPU
  finalize fails (6022) on large graphs, HTP execution fails on multi-partition
  graphs (1003), and DirectML session creation fails on the ~70k-node v1
  export. Per-layer graphs do run on the QNN GPU backend (layer 0: correct,
  239-247 ms at 1070 tokens), but holding many sessions resident exhausts GPU
  context memory around the 15th single-layer session.
- HTP `exp()` returns garbage (−131008) for inputs ≲ −87. The compact GDN
  clamps its exp arguments at −30, which is mathematically negligible and
  fixes correctness on CPU; HTP whole-layer execution is still wrong for
  structural reasons under investigation.
- Run **one** heavy job at a time. Parallel builds/generations on 16 GB RAM
  thrash to a standstill (observed 0.14 GB free). Timebox experiments and kill
  anything that overruns.
- Disk: models ~10 GB (safetensors) + GGUF conversions ~14 GB + graph exports
  with per-tensor external files ~6 GB each. Budget ~65 GB for a full
  experiment tree; clean dead quantization/conversion copies promptly.
