<a id="moore-threads-gpus-musa"></a>

# GPU Moore Threads (MUSA)

[English](../../../MUSA.md) · [简体中文](../../zh/docs/MUSA.md) · [日本語](../../ja/docs/MUSA.md) · [한국어](../../ko/docs/MUSA.md) · Tiếng Việt

MUSA là nền tảng tính toán của Moore Threads. Hướng dẫn này thiết lập và đo hiệu năng ACE Music V1 Flash trên một **MTT S5000 (80 GB)** duy nhất dưới Linux x86-64 bằng image container MUSA dựng sẵn (`registry.mthreads.com/presale/devtech/vllm_mt_s5000:v0.32.1217`) và bản build vLLM tối ưu của Moore Threads ([MooreThreads/vLLM-MT](https://gitee.com/MooreThreads/vLLM-MT), nhánh `v0.32.0_opt`).

Mọi tối ưu âm thanh MUSA (`acemusic/backend/pytorch/musa/`) và các hook vLLM MUSA đều được tích hợp trực tiếp vào kho này, nên không cần bản vá bên ngoài hay chuyển đổi trọng số — các checkpoint chính thức trên Hugging Face (`lm-fp8`, `lm-int4`, `lm`, `drafter`, `dit`, `decoder`) chạy ngay khi lấy về.

Dịch vụ không chuẩn bị môi trường MUSA cho bạn: `acemusic setup` cài môi trường NVIDIA CUDA đã khóa và dừng lại trên một card Moore Threads, nêu tên trang này; `acemusic hardware` hiển thị card và nói điều tương tự. Hãy chuẩn bị container hoặc môi trường Python bên dưới, rồi trỏ `ACEMUSIC_PYTHON` tới trình thông dịch của nó nếu bạn khởi chạy CLI/dịch vụ Rust.

<a id="measured-performance-on-mtt-s5000-single-gpu"></a>

## Hiệu năng đo được trên MTT S5000 (một GPU)

Đo hiệu năng phát trực tuyến bốn bài hát (`suite-v3`, `ab3` 15 bước, một card, trọng số chính thức chưa sửa đổi + `drafter/` đã phát hành). Xem [Kết quả](RESULTS.md#speed) và [README backend](../acemusic/backend/README.md#run-the-pytorch-worker) để so sánh giữa các máy và xem chi tiết.

| Checkpoint chính thức | Trọng số | Âm thanh đầu tiên (không có bản nhạc) | Âm thanh đầu tiên (có bản nhạc) | Toàn bộ bài hát (độ dài trung bình) | RTF (không có bản nhạc) ↓ | RTF (có bản nhạc) ↓ | Token nhạc/s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `lm-fp8` *(biểu đồ tốc độ)* | 2.49 GiB | **2.9 s** | **5.9 ± 0.7 s** | 21.5 ± 1.8 s (194 s) | **0.095** | **0.111 ± 0.004** | 276 |
| `lm-int4` | 1.96 GiB | **3.0 s** | **5.8 ± 0.9 s** | 21.4 ± 2.5 s (207 s) | **0.090** | **0.104 ± 0.004** | 293 |
| `lm` (BF16) | 3.95 GiB | 3.2 s | 6.0 ± 0.4 s | 22.1 ± 3.7 s (187 s) | 0.103 | 0.118 ± 0.006 | 255 |

Với sampler mặc định `midpoint` 16 bước, `lm-int4` chính thức đo được **3.0 s** (không có bản nhạc) / **5.9 ± 0.6 s** (có bản nhạc), **RTF 0.105 / 0.119**, và **256 token nhạc/s**.

Độ trung thực âm thanh được kiểm tra bằng `src/tools/dev/check_pytorch_audio.py` so với PyTorch nguyên bản (`ACEMUSIC_MUSA_AUDIO_OPT=0`) trên MTT S5000 (fixture 256 khung):

- **`MusaFlashDiT`**: **41.20 dB** (`ab3`) / **42.49 dB** (`midpoint`) ở BF16 thuần (`ACEMUSIC_DIT_FP8=none`); **31.11 dB** (`ab3`) / **32.06 dB** (`midpoint`) với MLP FP8 mặc định (`ACEMUSIC_DIT_FP8=mlp_only`).
- **`MusaFlashAudioDecoder`**: **42.95 dB** so với FP16 nguyên bản (**36.71 dB** so với FP32).

<a id="prerequisites"></a>

## Điều kiện tiên quyết

- MTT S5000 (80 GB) trên Linux x86-64 với driver Moore Threads (`mthreads-gmi`) và runtime container MUSA (`--runtime=mthreads`) được cài theo [hướng dẫn cài đặt](https://docs.mthreads.com/musa-sdk/version-5.2.0/install_guide) của Moore Threads.
- Khoảng 15 GB dung lượng đĩa trống cho các checkpoint mô hình chính thức, cộng thêm không gian cho image container và bộ nhớ đệm kernel.

<a id="1-start-the-s5000-container-and-install-vllm-mt"></a>

## 1. Khởi động container S5000 và cài `vLLM-MT`

Kéo container S5000 dựng sẵn (đi kèm MUSA SDK 5.2.0, `torch`/`torch_musa`, Triton và MATE) và khởi động một shell với bộ nhớ dùng chung và một mount bộ nhớ đệm bền vững:

```sh
docker pull registry.mthreads.com/presale/devtech/vllm_mt_s5000:v0.32.1217

docker run -it --rm \
  --runtime=mthreads \
  --shm-size=16g \
  -e MTHREADS_VISIBLE_DEVICES=0 \
  -v /path/to/work:/workspace/work \
  -v /path/to/models:/models \
  -v /path/to/cache:/root/.cache \
  registry.mthreads.com/presale/devtech/vllm_mt_s5000:v0.32.1217 \
  bash
```

Bên trong container, cài nhánh `v0.32.0_opt` của [MooreThreads/vLLM-MT](https://gitee.com/MooreThreads/vLLM-MT), nhánh này biên dịch các kernel native MP31 W4A16, FP8, elementwise hợp nhất và DSpark cắt lát (khoảng 35 s):

```sh
git clone --branch v0.32.0_opt --single-branch https://gitee.com/MooreThreads/vLLM-MT.git /opt/vllm-mt
cd /opt/vllm-mt
pip install --no-deps --no-build-isolation -e .
rm -rf /usr/local/lib/python3.10/dist-packages/vllm
```

<a id="2-install-ace-music-v1-flash-and-download-official-weights"></a>

## 2. Cài ACE Music V1 Flash và tải trọng số chính thức

Bên trong container, cài kho này mà không ghi đè stack PyTorch MUSA của container, đảm bảo có `py3langid`, và tải trọng số chính thức:

```sh
cd /workspace/work
git clone https://github.com/ACE-Music/ACE-Music-V1-Flash.git
cd ACE-Music-V1-Flash
pip install --no-deps --no-build-isolation -e .
python3 -c "import py3langid" 2>/dev/null || pip install --no-deps py3langid

hf download ACE-Music/ACE-Music-V1-Flash --local-dir /models/ACE-Music-V1-Flash
```

Kiểm chứng PyTorch nhìn thấy GPU MUSA và `vLLM-MT` đã nạp phần mở rộng MP31 native của nó:

```sh
python3 -c "import torch, torch_musa; print(torch.__version__, torch.musa.is_available(), torch.musa.get_device_name(0))"
python3 -c "import vllm; from vllm import _musa_ops as m; print(vllm.__file__, m.is_available(), m.is_mp31_available())"
```

Cả `torch.musa.is_available()` và `m.is_mp31_available()` đều phải in `True`.

<a id="3-generate-songs-or-reproduce-the-benchmark"></a>

## 3. Tạo bài hát hoặc tái tạo phép đo hiệu năng

Chạy tạo nhạc phát trực tuyến trực tiếp từ Python bằng checkpoint chính thức `lm-fp8` (đổi `--target` thành `${MODELS}/lm-int4` hoặc `${MODELS}/lm` cho INT4 hoặc BF16):

```sh
export MUSA_VISIBLE_DEVICES=0
export MODELS=/models/ACE-Music-V1-Flash

python3 -m acemusic.generate \
  --backend pytorch --lm-backend vllm \
  --models "${MODELS}" \
  --target "${MODELS}/lm-fp8" \
  --drafter "${MODELS}/drafter" \
  --gpu-memory-utilization 0.5 --kv-cache-memory-bytes 4294967296 \
  --caption "Warm acoustic indie folk song with guitar and soft vocals" \
  --abc --out /workspace/work/runs
```

Để chạy CLI Rust đầy đủ, bàn làm việc web, hoặc phép đo hiệu năng 4 bài hát `acemusic profile` (xem [PROFILE.md](PROFILE.md)), hãy build `acemusic` bằng Rust và trỏ `ACEMUSIC_PYTHON` tới trình thông dịch Python của container:

```sh
cargo build --release --locked

export ACEMUSIC_PYTHON="$(which python3)"
export MUSA_VISIBLE_DEVICES=0

./target/release/acemusic service start \
  --models /models/ACE-Music-V1-Flash \
  --target /models/ACE-Music-V1-Flash/lm-fp8 \
  --out /workspace/work/songs \
  --gpu-memory-utilization 0.5 --kv-cache-memory-bytes 4294967296

./target/release/acemusic profile --yes -o /workspace/work/report.json
```

`--gpu-memory-utilization 0.5` và `--kv-cache-memory-bytes 4294967296` dành khoảng trống trên card 80 GB cho DiT thường trú và bộ giải mã âm thanh. Dịch vụ tự động gắn `drafter/` trên MUSA (`ACEMUSIC_AUTO_CONFIG=0` tắt cấu hình tự động). Bạn cũng có thể chạy các script đo hiệu năng 4 bài hát trọn gói và kiểm tra âm thanh đi kèm trong `/opt/vllm-mt/examples/ace_music_v1_flash/`.

<a id="4-precision-and-runtime-switches"></a>

## 4. Độ chính xác và các công tắc runtime

Cả ba checkpoint chính thức đều chạy không cần chuyển đổi trên `vLLM-MT` (`v0.32.0_opt`):

- **FP8 (`lm-fp8`, hiển thị trong biểu đồ tốc độ).** Độ trung thực logit cao với 2.49 GiB trọng số (`2.9 s` không có bản nhạc / `5.9 s` có bản nhạc, `RTF 0.095 / 0.111`, `276 tok/s`). Bạn cũng có thể lượng tử hóa `lm/` thành FP8 theo khối cục bộ nếu cần:

```sh
python3 src/tools/quantize_lm.py --source /models/ACE-Music-V1-Flash/lm --out /models/ACE-Music-V1-Flash/lm-fp8 --fp8-block
```

- **INT4 (`lm-int4`).** Dùng kernel native MP31 W4A16 (`MusaMP31W4A16LinearKernel`) với 1.96 GiB trọng số (`3.0 s` không có bản nhạc / `5.8 s` có bản nhạc, `RTF 0.090 / 0.104`, `293 tok/s`). Trên các bản build vLLM không có `MusaMP31W4A16LinearKernel`, `lm-int4` quay về `TritonW4A16LinearKernel` (~56 tok/s).
- **bfloat16 (`lm`).** Không cần hỗ trợ kernel lượng tử hóa (`3.95 GiB` trọng số; `3.2 s` không có bản nhạc / `6.0 s` có bản nhạc, `RTF 0.103 / 0.118`, `255 tok/s`).

Các biến môi trường tùy chọn để tinh chỉnh MUSA hoặc kiểm chứng A/B:

| Biến môi trường | Mặc định trên MUSA | Mục đích |
| --- | --- | --- |
| `ACEMUSIC_MUSA_AUDIO_OPT` | `1` | Đặt `0` để quay về DiT và bộ giải mã âm thanh PyTorch nguyên bản |
| `ACEMUSIC_DIT_FP8` | `mlp_only` | Đặt `none` để giữ MLP của `MusaFlashDiT` ở BF16 thuần (~41–42 dB SNR) |
| `ACEMUSIC_MUSA_VOCAB_SLICE` | `1` | Bộ xử lý logit cắt lát theo giai đoạn và `VLLM_DSPARK_VOCAB_SLICES` (cần `vLLM-MT`) |
| `ACEMUSIC_MUSA_FAST_ABC` | `1` | Giải mã bản nhạc ABC tăng dần; đặt `0` để giải mã lại toàn bộ lịch sử |
| `ACEMUSIC_COMPILE` | `0` | TorchInductor vẫn tắt trên MUSA trừ khi đặt thành `1` |
| `MUSA_VISIBLE_DEVICES` | *(thừa hưởng)* | Chọn card mà các worker LM và âm thanh dùng |

<a id="5-what-the-code-does-on-this-card"></a>

## 5. Mã làm gì trên card này

Đây là những nơi cơ sở mã này xử lý MUSA riêng; mọi thứ còn lại đều không phụ thuộc thiết bị:

- `acemusic/host/accelerator.py` nhập `torch_musa` (và `torchada` khi đã cài) trước lần `import torch` đầu tiên trong các worker PyTorch thuần. Trong các container không có `torchada`, `select_device()` và `gpu_api("musa")` dùng trực tiếp `torch.musa`.
- `acemusic/backend/pytorch/worker.py` chọn `MusaFlashDiT` (MATE `gdn_prefill`/`norm`, MLP FP8 muDNN, các phép toán Triton hợp nhất) và `MusaFlashAudioDecoder` (tích chập stereo NHWC, lấy mẫu lên đa pha, GEMM iRFFT + Triton OLA) từ `acemusic/backend/pytorch/musa/` khi `device.type == "musa"`.
- `acemusic/backend/pytorch/dit_tower.py` dùng PyTorch SDPA trên MUSA để các đường quay về nguyên bản không cố lấy các kernel Hub `flash_attn` của CUDA.
- `acemusic/backend/pytorch/lm_plugin.py` hạ cổng khả năng compressed-tensors của vLLM xuống kiến trúc MUSA được báo cáo (31 trên MTT S5000) và kiểm tra `MusaMP31W4A16LinearKernel` trước `TritonW4A16LinearKernel`.
- `acemusic/backend/pytorch/lm.py` áp dụng các tùy chọn engine vLLM MUSA, bộ xử lý logit cắt lát theo giai đoạn, `VLLM_DSPARK_VOCAB_SLICES`, và giải mã ABC tăng dần khi chạy trên MUSA, và để `VLLM_PLUGINS` không đặt để plugin của dự án này được giữ lại.
- `daemon/launch.rs` và `acemusic/profile` nhận diện các thiết bị MUSA, gắn `MODELS/drafter` theo mặc định, đọc thống kê driver/bộ nhớ qua `mthreads-gmi`, và tôn trọng `MUSA_VISIBLE_DEVICES`.

*Cài đặt bare-metal (không container):* cài MUSA SDK 5.2.0, `torch`/`torch_musa` tương ứng, Triton, `mate`/`mate-mubin` từ chỉ mục PyPI của Moore Threads (`https://dl.mthreads.com/repo/api/pypi/pypi/simple`), và build [MooreThreads/vLLM-MT](https://gitee.com/MooreThreads/vLLM-MT) (`v0.32.0_opt`) hoặc [MooreThreads/vllm-musa](https://github.com/MooreThreads/vllm-musa), rồi chạy các bước 2–3 ở trên.

<a id="6-troubleshooting"></a>

## 6. Khắc phục sự cố

- **Bài hát đầu tiên chậm (~3–5 phút).** Lần chạy đầu tiên biên dịch các kernel Triton và MATE cho MP31 và lưu chúng vào bộ nhớ đệm dưới `/root/.cache`. Mount `-v /path/to/cache:/root/.cache` trong `docker run` để các lần chạy sau khởi động ở trạng thái ổn định.
- **Lỗi `Bus error` hoặc lỗi bộ nhớ dùng chung.** Đảm bảo `docker run` bao gồm `--shm-size=16g`.
- **Máy chủ ngoại tuyến / cách ly mạng.** Xuất `HF_HUB_OFFLINE=1`, `TRANSFORMERS_OFFLINE=1`, và `USE_HUB_KERNELS=0`, và điền sẵn `/models/ACE-Music-V1-Flash` và `py3langid`.
- **Chọn sai GPU.** Xuất `MUSA_VISIBLE_DEVICES` trong shell khởi động `acemusic` hoặc `python3 -m acemusic.generate`; các worker con thừa hưởng nó.
- **vLLM không tìm thấy plugin của dự án này.** Giữ `VLLM_PLUGINS` không đặt để worker nối thêm plugin của chính nó bên cạnh plugin nền tảng MUSA.
- **`acemusic hardware` không khuyến nghị kế hoạch nào / `acemusic setup` từ chối.** Điều này là chủ ý trên MUSA: hãy chuẩn bị môi trường bằng hướng dẫn này và truyền `--gpu-memory-utilization` và `--kv-cache-memory-bytes` từ bước 3.
