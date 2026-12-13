# Snapdragon Hexagon on Windows ARM64

The Snapdragon build uses ACE's pinned llama.cpp revision and its looped-model patches. Start with the music-token language model on Hexagon (`HTP0`) and the DiT and decoder on CPU. The audio worker can also target `HTP0` experimentally. ggml schedules supported operations on Hexagon and can run other operations on the CPU.

## Build the workers

Use a native ARM64 Developer PowerShell with the ARM64 MSVC libraries and Windows SDK/WDK tooling, LLVM (Clang), CMake 3.28 or later, Ninja, Git and Python. Install the current Qualcomm NPU driver for your device. Use the **same pinned llama.cpp revision** when following the [upstream Windows SDK and signing guide](https://github.com/ggml-org/llama.cpp/blob/ed2153e708de813c35559102aed43b3085179c27/docs/backend/snapdragon/windows.md). This preset requires the Hexagon SDK and tools, `HEXAGON_SDK_ROOT` and `HEXAGON_TOOLS_ROOT`, and the path to a signing PFX in `HEXAGON_HTP_CERT`. Set `WINDOWS_SDK_BIN` to the SDK version directory if `SignTool` and `Inf2Cat` are outside the developer shell’s default SDK path. The catalog must be trusted by the target device's Windows/Qualcomm driver policy. The preset builds a Hexagon-only accelerator and requires no OpenCL SDK.

```powershell
Push-Location src/cpp
cmake --preset windows-arm64-hexagon
cmake --build --preset windows-arm64-hexagon
cmake --install build-windows-arm64-hexagon --component cpp-runtime --prefix "$PWD/pkg-windows-arm64-hexagon"
$env:ACEMUSIC_CPP_DIR = "$PWD/pkg-windows-arm64-hexagon"
$llama = "$PWD/build-windows-arm64-hexagon/_deps/llama-src"
Pop-Location
```

The package contains the worker executables and the signed Hexagon catalog and libraries under `lib/`. Keep that directory beside the workers. If the build succeeds but the driver rejects the catalog, check the signing and driver setup in the upstream guide.

## Download the CI build

The [Snapdragon Windows ARM64 workflow](https://github.com/richgo/ACE-Music-V1-Flash/actions/workflows/snapdragon-windows-arm64.yml) builds the Windows workers, Hexagon libraries, INF and unsigned catalog. Extract `flash-snapdragon-windows-arm64-unsigned` to a folder and point `ACEMUSIC_CPP_DIR` at it. Sign the packaged catalog with your device's signing certificate before testing Hexagon. Keep the catalog and the matching `.so` files together in `lib/`.

```powershell
signtool sign /fd sha256 /f $env:HEXAGON_HTP_CERT "$env:ACEMUSIC_CPP_DIR/lib/libggml-htp.cat"
```

The hosted workflow checks the packaged worker with a vocabulary-only model. Run the NPU check below on a Snapdragon device for hardware verification.

## Prepare the models

Install the base Python package with `python -m pip install -e .`. A Windows x64 CPython 3.13 environment can host the Python coordinator under emulation while it launches the native ARM64 workers. The project's managed Windows dependency lock is for x64. Create a separate conversion environment because the pinned llama.cpp converter uses a different Transformers version.

Download `lm/`, `dit/` and `decoder/` from the [Flash checkpoint](https://huggingface.co/ACE-Music/ACE-Music-V1-Flash) and convert the three model files. Use an existing matching GGUF set if you already have one. The base LM GGUF also supplies the audio tokenizer and needs to stay alongside the quantized one.

```powershell
$models = (Resolve-Path models).Path
$gguf = Join-Path $models gguf
New-Item -ItemType Directory -Force $gguf | Out-Null
python -m venv .venv-convert
$convertPython = "$PWD/.venv-convert/Scripts/python.exe"
& $convertPython -m pip install -r "$llama/requirements/requirements-convert_hf_to_gguf.txt"
& $convertPython "$llama/convert_hf_to_gguf.py" "$models/lm" --outfile "$gguf/lm-24.gguf" --outtype f16
& $convertPython src/cpp/convert/convert_lm.py --gguf "$gguf/lm-24.gguf" --lm "$models/lm" --out "$gguf/lm.gguf"
& $convertPython src/cpp/convert/convert_dit.py --dit "$models/dit" --out "$gguf/dit.gguf"
& $convertPython src/cpp/convert/convert_audio_decoder.py --decoder "$models/decoder" --out "$gguf/decoder.gguf" --f16
& "$env:ACEMUSIC_CPP_DIR/llama-quantize.exe" "$gguf/lm.gguf" "$gguf/lm-Q4_K_M.gguf" Q4_K_M
```

## Verify actual NPU execution

```powershell
./src/tools/dev/check_snapdragon_npu.ps1 -Models $models
```

The check renders a 12-second piano clip and requires a positive Hexagon hardware cycle count in `logs/lm.log`. Device enumeration, successful model loading and a WAV by themselves are insufficient. It disables DSpark and runs the models in sequence to reduce memory pressure. For an additional experiment, pass `-AudioDevice HTP0`. That also requires evidence of offload in `logs/audio.log`.

For normal generation, leave `GGML_HEXAGON_PROFILE` unset and use the same device choices. Set `ACEMUSIC_CPP_LM_DEVICE=none` for a CPU reference run. An unset variable preserves ACE’s default C++ device selection. This source build has no measured Snapdragon song latency or audio parity result yet.

```powershell
$env:ACEMUSIC_CPP_LM_DEVICE = 'HTP0'
python -m acemusic.generate --backend cpp --lm-backend cpp --audio-device CPU `
    --draft-text 0 --draft-music 0 --staged --models $models --duration 12 --seed 42 `
    --caption 'Quiet instrumental piano, no vocals' --out runs/snapdragon
```
