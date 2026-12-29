<a id="flash-inference-backends"></a>

# Các backend suy luận Flash

[English](../../../../../acemusic/backend/README.md) · [简体中文](../../../zh/acemusic/backend/README.md) · [日本語](../../../ja/acemusic/backend/README.md) · [한국어](../../../ko/acemusic/backend/README.md) · Tiếng Việt

Dòng lệnh và dịch vụ web dùng cùng một bộ điều phối phiên. Nó sở hữu dòng thời gian token nhạc, phát trực tuyến cửa sổ cố định, kết xuất toàn bộ bài hát và công bố âm thanh. Việc chọn backend thay đổi các mô hình thường trú trả lời yêu cầu của nó.

| Thư mục | Mô hình ngôn ngữ | Token nhạc → latent → PCM |
| --- | --- | --- |
| `mlx/` | Mô hình ngôn ngữ có vòng lặp với bộ soạn nháp DSpark | DiT MLX và bộ giải mã âm thanh |
| `pytorch/` | Mô hình ngôn ngữ có vòng lặp trong một worker vLLM trên Linux, trên Transformers thuần (`--lm-backend transformers`), hoặc trên runtime đồ thị đã chụp (`--lm-backend nanovllm`) | DiT PyTorch và bộ giải mã âm thanh |
| `src/cpp/` | Mô hình ngôn ngữ có vòng lặp trên llama.cpp, với bộ soạn nháp DSpark khi đã chuyển đổi | DiT và bộ giải mã âm thanh trên ggml của llama.cpp |

Apple silicon dùng cùng môi trường MLX cho Flash, cả hai phiên bản ACE-Step và YuE2. Cài extra `mlx` từ mã nguồn. Các extra Torch riêng cho mô hình bên dưới áp dụng cho các bản cài PyTorch. Các file mô hình gốc hoạt động trực tiếp. Chuyển backend không cần trọng số đã chuyển đổi. SheetSage2 vẫn riêng.

Trên MLX, ACE-Step 1.5 tự động dùng phép chiếu LM 8 bit cho LM 0.6B, và trên các Mac có ít nhất 24 GiB bộ nhớ. Dưới 24 GiB, ACE-Step 1.5 chạy theo giai đoạn. LM 4B theo giai đoạn và YuE2 dùng 8 bit với ít nhất 16 GiB, nếu không là 4 bit. Các ngưỡng này là ước lượng. Ghi đè bằng `--bits 4`, `--bits 8` hoặc `--bits 16`. Đây là lựa chọn trong bộ nhớ. Nó để nguyên các mô hình âm thanh và file. ACE-Step 1.0 không có LM nhạc. Dùng `--backend pytorch` cho đường Torch. Trên Linux với NVIDIA, ACE-Step 1.5 có thể tự động dùng một hồ sơ vLLM đã cài với ít nhất 24 GiB bộ nhớ GPU khả dụng và không ghi đè thiết bị hay phân giai đoạn rõ ràng. Nếu không, nó dùng Transformers. C++ và GGUF vẫn riêng cho Flash.

<a id="check-the-pytorch-audio-models-independently"></a>

## Kiểm tra độc lập các mô hình âm thanh PyTorch

Worker thường trú nạp `pytorch/dit.py` và `pytorch/audio_decoder.py`. DiT dùng thư mục trọng số phát hành và bộ lấy mẫu dòng gốc. Bộ giải mã nhận một latent float32 với 128 kênh và trả stereo 48 kHz. Mỗi lệnh chỉ nạp mô hình âm thanh đã chọn. Việc phát lại MPS cục bộ dùng PyTorch 2.15.0 và Transformers 5.12.1.

Phát lại một JSON yêu cầu có sẵn chứa `music_tokens`, `condition` và `seed`. Cung cấp nhiễu ban đầu và latent được lưu bởi lần tạo tham chiếu. Sau đó chạy bộ giải mã từ **latent tham chiếu** đó để cô lập phép so sánh bộ giải mã. Cả hai lệnh in các chỉ số căn theo mẫu và lưu đầu ra float32 thật. Thêm `--min-snr-db` với dung sai đã thiết lập cho fixture của bạn để một hồi quy làm lệnh thất bại.

```sh
PYTHONPATH=. python src/tools/dev/check_pytorch_audio.py dit \
  --assets "$DIT_DIR" --request request.json --noise noise.npy \
  --reference reference-latent.npy --out replay/latent.npy
PYTHONPATH=. python src/tools/dev/check_pytorch_audio.py decoder \
  --assets "$DECODER_DIR" --latent reference-latent.npy \
  --reference reference-pcm.npy --out replay/pcm.npy
```

Đối với so sánh bộ giải mã, `peak_error` cho chỉ số mẫu stereo tính từ 0, thời gian theo giây và kênh của hiệu tuyệt đối lớn nhất đầu tiên, hoặc `null` cho khớp chính xác. Dùng nó để tìm một đoạn để kiểm tra, không phải làm thước đo chất lượng nghe được.

<a id="run-the-pytorch-worker"></a>

## Chạy worker PyTorch

Chạy từ gốc kho mã. Mọi backend đọc cùng thư mục mô hình, `models/` trong kho mã này trừ khi `--models` nêu tên thư mục khác:

| Thư mục | Nội dung |
| --- | --- |
| `lm/` | Điểm kiểm tra mô hình ngôn ngữ: `model.safetensors`, `config.json`, các file tokenizer và `loop/` (`config.json`, `weights.safetensors`) |
| `drafter/` | Mô hình nháp DSpark: `model.safetensors`, `config.json`. Được mô hình ngôn ngữ MLX dùng; vLLM nhận một `--drafter` rõ ràng hoặc bộ đệm cục bộ được chuẩn bị bởi `acemusic setup --with-drafter` |
| `dit/` | `weights.safetensors`, `config.json` và `tokenizer/` |
| `decoder/` | `weights.safetensors` và `config.json` |

`--target`, `--drafter`, `--dit` và `--decoder` mỗi cái thay thế một trong bốn.

Môi trường âm thanh cần một bản build PyTorch cho nền tảng, cộng NumPy, Transformers và safetensors. DiT PyTorch đã phát hành chỉ dùng dự đoán có điều kiện. Bộ giải midpoint mặc định của nó lấy 16 bước. Trên CUDA và ROCm, DiT có thể dùng các kernel causal-conv1d và flash-linear-attention đã cài. Extra `pytorch` cài flash-linear-attention; không có nó, Transformers chạy quy tắc delta có cổng trong PyTorch, và một cửa sổ 768 khung mất 2.1 s thay vì 1.35 s trên RTX 3080. Các chỉ số `generate` của DiT nêu tên các kernel đang dùng là `gdn_backend` và `conv_backend`. Môi trường LM cần vLLM với API bộ xử lý logits Model Runner V2. Bản build ROCm tham chiếu là `0.34.0rc1.dev1108+gf8b29fab4`. DSpark yêu cầu một bản build hỗ trợ phương pháp giải mã suy đoán của nó. Truyền `--drafter` để dùng mô hình nháp với vLLM.

```sh
python -m acemusic.generate \
  --backend pytorch --lm-backend vllm \
  --models "$MODELS" \
  --ar-python "$VLLM_PYTHON" --audio-python "$TORCH_PYTHON" \
  --caption "$CAPTION" --lyrics "$LYRICS" --abc --out runs
```

Bộ điều phối dùng NumPy và SciPy trên mọi nền tảng. Mỗi phiên hoàn thành lưu đầu ra bộ giải mã stereo 48 kHz thô trong `audio.f32`. Xuất CLI và tải xuống từ bàn làm việc áp dụng một độ lợi tích hợp BS.1770 nhắm −16 LUFS trước một bộ cắt mềm lấy mẫu vượt 4× (gối −2 dB, ngưỡng −0.01 dB), rồi viết WAV stereo 24 bit. Bộ cắt có thể thay đổi nhẹ độ lớn cuối cùng. Phát trực tiếp phát các mẫu float gốc trực tiếp từ bộ giải mã. Mở hoặc phát lại một phiên bản đã xong dùng một độ lợi cho toàn bộ rãnh. Phát trực tuyến là mặc định của CLI. Thêm `--whole-song` để kết xuất một lần sau token nhạc cuối cùng. Bỏ qua `--seed` tạo một hạt giống bài hát mới. Khi hai worker chia sẻ một GPU, bộ đệm KV và phần bộ nhớ của vLLM được định cỡ theo thẻ, từ 512 MiB và 0.3 trên thẻ 10 GB đến 4 GiB và 0.6 trên 22 GB. Đặt `--kv-cache-memory-bytes` và `--gpu-memory-utilization` để thay đổi chúng.

Độ sâu vòng lặp được chọn khi mô hình ngôn ngữ khởi động. Đặt `ACEMUSIC_LOOP_DEPTH` thành `1`, `2` (mặc định), hoặc `3`. Mỗi lần thăm các lớp lõi 8–15 chia sẻ trọng số của chúng và có bộ đệm riêng. Mô hình hỗ trợ cả ba độ sâu. `loop/config.json` của nó chọn phép tiêm trực giao tại mỗi lần thăm.

MLX và các worker PyTorch đọc cùng cấu hình vòng lặp. Một GGUF mới được chuyển đổi bằng `src/cpp/convert/convert_lm.py` dành chỗ cho ba lần thăm và chạy số lần yêu cầu từ cùng một file. Khi khởi động, nó kiểm tra GGUF và điểm kiểm tra đã chọn dùng cùng cấu hình tiêm. Bộ soạn nháp DSpark khai báo các chỉ số đặc trưng của nó cho mỗi độ sâu trong `target_layer_ids_by_depth`. MLX và vLLM chọn các chỉ số đó khi mở bản nháp, dùng cùng file trọng số cho mọi độ sâu. Bộ chuyển đổi GGUF đã vá ghi cùng ba danh sách chỉ số trong GGUF nháp, và worker C++ chọn một danh sách khi nạp. Cả ba dùng lấy mẫu chỉ-đích khi một bản nháp khớp không khả dụng.

Worker phục vụ đã nạp trọng số BF16 và xử lý hai prompt riêng lẻ. Tất cả 48 token tham lam và xác suất log của chúng khớp qua các độ sâu 1, 2 và 3. Prompt đầu tiên cũng tạo ra các kích hoạt prefill giống hệt ở cả 24, 32 và 40 lớp logic tương ứng.

Các kiểm tra runtime MLX và C++ dùng LM phát hành đã cài làm fixture tạo ngắn với phép tiêm trực giao bật ở mỗi ba độ sâu. MLX bao phủ các giai đoạn kế hoạch, bản nhạc và nhạc ở kích thước lô một và hai. Kiểm tra C++ nạp một GGUF đã chuyển đổi ở cả ba độ sâu. Các kiểm tra khói này bao phủ cơ chế suy luận.

Trên Apple Silicon, các backend LM và âm thanh mặc định là MLX. Để chạy ngăn xếp âm thanh PyTorch trên Metal, truyền `--backend pytorch --audio-device mps --lm-backend mlx`, với một `drafter/` tương thích tùy chọn trong thư mục mô hình. Mỗi worker có thể có môi trường Python riêng. Trên Linux, PyTorch dùng thiết bị `cuda` cho cả CUDA lẫn ROCm.

Trên GPU Moore Threads, cài bản build MUSA của PyTorch với `torch_musa` khớp, MATE (`mate` / `mate-mubin`), và bản build MUSA của vLLM, rồi chạy cùng các lệnh. `acemusic/host/accelerator.py` nhập `torch_musa` (và `torchada` khi đã cài) trước `import torch` đầu tiên trong mọi worker; khi `torchada` vắng mặt, `select_device()` và `gpu_api("musa")` quay thẳng về `torch.musa`. Trên các thiết bị `musa`, `worker.py` nạp `acemusic/backend/pytorch/musa/` (`MusaFlashDiT` dùng MATE `gdn_prefill`/`norm`, các khối MLP FP8 muDNN và các op Triton hợp nhất, và `MusaFlashAudioDecoder` dùng tích chập stereo NHWC, lấy mẫu lên đa pha và GEMM iRFFT + Triton OLA; đặt `ACEMUSIC_MUSA_AUDIO_OPT=0` để quay về các mô-đun PyTorch gốc, hoặc `ACEMUSIC_DIT_FP8=none` để giữ MLP DiT ở BF16). Trong `lm_plugin.py`, `allow_musa_quantization` hạ cổng khả năng compressed-tensors của vLLM xuống kiến trúc MUSA đã báo (31 trên MTT S5000) cho FP8/INT8 và cho W4A16 khi `MusaMP31W4A16LinearKernel` gốc hoặc `TritonW4A16LinearKernel` khả dụng; trên các bản build có hỗ trợ bộ xử lý logits cắt theo giai đoạn (`MooreThreads/vLLM-MT` `v0.32.0_opt`), worker LM cũng dùng che từ vựng cắt theo giai đoạn và `VLLM_DSPARK_VOCAB_SLICES`. TorchInductor vẫn tắt trên MUSA trừ khi `ACEMUSIC_COMPILE=1`. Dịch vụ khởi động bộ soạn nháp DSpark đã phát hành trong `drafter/` theo mặc định trên thẻ này, và `--drafter DIR` chọn bộ khác.

Đo trên MTT S5000 (80 GB, `MooreThreads/vLLM-MT` `v0.32.0_opt`, âm thanh PyTorch trên cùng thẻ, phát trực tuyến 4 bài hát `suite-v3` với `drafter/` đã phát hành, `ab3` 15 bước): `lm-int4` chính thức (trọng số 1.96 GiB) đạt **5.8 ± 0.9 s** tới âm thanh đầu tiên (3.0 s không có bản nhạc), **RTF 0.104 ± 0.004** (0.090 không có bản nhạc) và **293 token nhạc/s** (với `midpoint` 16 bước: 5.9 s, RTF 0.119, 256 token/s); `lm-fp8` chính thức (2.49 GiB) đạt **5.9 ± 0.7 s** (2.9 s không có bản nhạc), **RTF 0.111 ± 0.004** (0.095 không có bản nhạc) và **276 token/s**; `lm` BF16 chính thức (3.95 GiB) đạt **6.0 ± 0.4 s** (3.2 s không có bản nhạc), **RTF 0.118 ± 0.006** (0.103 không có bản nhạc) và **255 token/s**. Kiểm tra đối chiếu PyTorch gốc (`ACEMUSIC_MUSA_AUDIO_OPT=0`) trên MTT S5000 qua `src/tools/dev/check_pytorch_audio.py` (fixture 256 khung): `MusaFlashDiT` đo **41.20 dB** (`ab3`) / **42.49 dB** (`midpoint`) với `ACEMUSIC_DIT_FP8=none` và **31.11 dB** (`ab3`) / **32.06 dB** (`midpoint`) với `ACEMUSIC_DIT_FP8=mlp_only` mặc định; `MusaFlashAudioDecoder` đo **42.95 dB** so với FP16 gốc (**36.71 dB** so với FP32). Không có kernel W4A16 MP31 gốc, `lm-int4` quay về `TritonW4A16LinearKernel` (~56 token/s).

<a id="several-songs-at-once"></a>

### Nhiều bài hát cùng lúc

Các bài hát yêu cầu `concurrency` 2–4 (và cùng lấy mẫu) chạy như một nhóm. Worker vLLM báo `max_batch` 4, `max_num_seqs` của nó: mỗi bài hát của một nhóm chạy giao thức giai đoạn trong luồng riêng của nó và gửi yêu cầu của nó tới một AsyncLLM, vòng sự kiện của nó chạy trên luồng riêng, và bộ lập lịch của vLLM giải mã bất kỳ yêu cầu nào đang bay cùng nhau, bất kể giai đoạn của chúng. Hạt giống, tham số lấy mẫu và thiết lập của các bộ xử lý logits (phạt cửa sổ, giới hạn từ vựng ABC) vẫn theo từng yêu cầu; một lần hủy chỉ hủy yêu cầu của chính nó, và một lần tạm dừng VRAM thấp giữ toàn bộ engine một lần cho nhóm. `ACEMUSIC_SPLIT_VOCAB=1` giữ một bài hát tại một thời điểm, vì embedding của nó theo giai đoạn của yêu cầu được nhận cuối cùng.

Chạy bốn bài hát cùng nhau tăng thông lượng, nhưng bài hát đầu tiên xong muộn hơn, vì bốn bài chia sẻ GPU đến cuối. Cùng hạt giống cho cùng bài hát ở `concurrency` 1 trong mọi lần chạy. Trong một nhóm thì không, và hai nhóm không cần khớp nhau: hạt giống theo yêu cầu cố định các lần rút ngẫu nhiên, nhưng logits của một lô bốn khác với của một yêu cầu ở các bit BF16 cuối, và một khi một token gần hòa được rút khác đi, các bài hát tách ra.

<a id="portable-transformers-baseline"></a>

## Bản nền Transformers di động

`pytorch/lm_transformers.py` chạy cùng điểm kiểm tra đã phát hành trong Transformers gốc. Nó là bản nền cho các nền tảng không có vLLM hay MLX: CUDA, ROCm, Metal, hoặc CPU. Chọn nó bằng `--lm-backend transformers`, và một thiết bị bằng `--lm-device` (mặc định: `cuda`, rồi `mps`, rồi `cpu`). Nó nhận `--target`, điểm kiểm tra BF16; `--bits`, `--drafter` và `--kv-cache-memory-bytes` không áp dụng.

```sh
python -m acemusic.generate --backend pytorch --lm-backend transformers \
  --models "$MODELS" --caption "$CAPTION" --abc --out runs
```

Runtime build một `Qwen3_5ForCausalLM` từ cấu hình văn bản của điểm kiểm tra và mở rộng 24 lớp vật lý của nó thành các lần thăm logic của vòng lặp (`8, 8-15 twice, 16-23`), áp dụng phép tiêm đã học ở đầu mỗi lần thăm lõi như `flash_loop.py` làm. Transformers giữ lựa chọn backend attention của chính nó cho thiết bị, như với bất kỳ mô hình nào khác; không gì bị ghim vào một kernel cụ thể. Giải mã là từng token một qua bộ đệm Transformers, với công thức phạt cửa sổ, top-k và top-p đã phát hành và cùng giới hạn từ vựng giai đoạn, nên token văn bản và nhạc theo các runtime khác. Không có mô hình nháp suy đoán và không gom lô: đây là bản nền đúng đắn và di động, không phải bản nền tốc độ.

<a id="the-captured-graph-runtime---lm-backend-nanovllm"></a>

## Runtime đồ thị đã chụp (`--lm-backend nanovllm`)

`pytorch/lm_nanovllm.py` phục vụ cùng điểm kiểm tra qua một xương sống Qwen3.5 viết tay trong `pytorch/nanovllm/`. Nó tồn tại cho AMD trên ROCm, nơi Windows không có bản build vLLM và MLX không chạy chút nào, và nó làm điều bản nền di động không thể: bước giải mã là **một đồ thị HIP đã chụp**. 32 lần thăm lớp, 8 lớp attention đầy đủ, 24 lớp quy tắc delta có cổng, phép tiêm vòng lặp và đầu ra tất cả phát lại bằng một lần khởi chạy duy nhất.

Trên Windows, nó là mô hình ngôn ngữ cho GPU AMD (`--lm-backend` không nêu tên cái nào): dịch vụ truyền `--backend pytorch --lm-backend nanovllm`, nên một lần khởi chạy chỉ cần trọng số đã phát hành, PyTorch và Triton — không bản build HIP của các chương trình C++ và không chuyển đổi GGUF. Linux chạy bản build ROCm của vLLM ở đó thay vào đó, và `--lm-backend nanovllm` vẫn hoạt động trên nó.

```sh
python -m acemusic.generate --backend pytorch --lm-backend nanovllm \
  --models "$MODELS" --caption "$CAPTION" --abc --out runs
```

Runtime đó cần bản build ROCm của PyTorch, Triton và điểm kiểm tra đã phát hành, và không gì khác từ kho mã này. `acemusic setup` không thể chuẩn bị nó: môi trường được quản lý là môi trường CUDA NVIDIA (CPython 3.13 trên Windows), nên thiết lập dừng trên thẻ AMD thay vì cài vài GB nó không dùng được và chỉ tới `ACEMUSIC_PYTHON`. Tổ hợp đường Windows đã được kiểm tra là `torch 2.14.0+rocm10.1.0` với `torchvision`/`torchaudio` ở cùng phiên bản ROCm, các wheel `rocm-sdk-*` 10.1.0, CPython 3.14 x64 và `triton-windows 3.9.0.post30`; DiT còn muốn `flash-linear-attention` (extra `pytorch`) và tới được `causal_conv1d` khi nó đã cài (`src/tools/install_causal_conv1d_rocm_win.py` build nó đối chiếu SDK ROCm trong môi trường). README.md có các lệnh. Một PyTorch chỉ CPU hoặc chỉ CUDA thất bại ở lần giải mã đầu tiên vì không có thiết bị, nên hãy kiểm tra trình thông dịch trước khi bắt đầu bài hát: `python -c "import torch; print(torch.version.hip, torch.cuda.get_device_name(0))"`.

Nó nhận `--target`, `--lm-device` và `--bits`; `--drafter` và `--kv-cache-memory-bytes` không áp dụng. Một điểm kiểm tra compressed-tensors được LLM Compressor viết (`pack-quantized` W4A16 hoặc W8A16) được dùng ở độ rộng nó được viết, nên chỉ `--target` là đủ; yêu cầu `--bits` khác bị từ chối thay vì bị bỏ qua lặng lẽ. Trên điểm kiểm tra bfloat16, `--bits` chọn cách đóng gói runtime: 4 (mặc định) là nhanh nhất và nhỏ nhất, 8 là phép làm tròn gần bfloat16 hơn và chậm hơn một phần ba, và 16 giữ bfloat16.

Điều bản triển khai phải làm đúng, và vì sao:

* **AOTriton phải được bật bằng tay.** Đường flash ROCm của PyTorch chỉ chấp nhận một kiến trúc ngoài danh sách mặc định của nó với `TORCH_ROCM_AOTRITON_ENABLE_EXPERIMENTAL=1`; không có nó, prefill lặng lẽ chạy kernel toán học. Worker đặt biến trước lần gọi CUDA đầu tiên của nó và thăm dò kernel một lần khi khởi động, nên nhật ký nói prefill đi đường nào.
* **Prefill có thể dùng attention hợp nhất, giải mã thì không.** Flash attention từ chối một `attn_mask` không null, và một bộ đệm cần một mặt nạ hoặc một lát đúng độ dài — điều một đồ thị đã chụp không thể có. Vì vậy giải mã dùng một kernel Triton đọc độ dài chuỗi trực tiếp từ bộ nhớ thiết bị và lặp `while start < ctx`; kernel đó được đo là chụp và phát lại đúng ở mọi độ dài từ 1 đến 8 192 với cosine 0.999999 đối chiếu tham chiếu float32, nên một đồ thị phục vụ toàn bộ bài hát và không cần các nhóm độ dài.
* **Một bộ đệm KV cho mỗi lần thăm, không phải cho mỗi lớp.** Các lớp lõi lặp lại chia sẻ trọng số nhưng không chia sẻ khóa và giá trị của chúng. Chia sẻ một chỗ trông đúng ở prefill — một lần thăm viết lại toàn bộ khoảng trước khi đọc nó — và sai cho mọi bước giải mã sau đó.
* **Trạng thái hồi quy vẫn float32**, như `mamba_ssm_dtype` của điểm kiểm tra nói. Giải mã cũng chạy quy tắc delta có cổng như một bước token float32 thay vì kernel bfloat16 hợp nhất của `fla`: kernel hợp nhất nhanh hơn 2 % và không khớp với bước float32 theo cosine 0.9992 trên 29 token, điều tích lũy qua 32 lần thăm. Hồi quy của chính `transformers` là tham chiếu điều này khớp.
* **Đồ thị được chụp sau prefill thật của giai đoạn**, vì các trạng thái hồi quy và tích chập là một phần của thứ nó tiến lên. Ảnh chụp được khôi phục sau đó phải được đồng bộ trước khi luồng khởi động nóng bắt đầu; nếu không, việc khôi phục đặt lại trạng thái các lần khởi động nóng để lại và mọi token sau đó được giải mã ở vị trí sai. Một lần chụp gây lỗi quay về giải mã háo hức với cảnh báo nêu tên ngoại lệ. Một đồ thị phục vụ mọi giai đoạn của một phiên: nó giải mã một hàng từ các bộ đệm là bộ đệm đệm của chính nó, nên một prefill trước một lần phát lại là thứ duy nhất một giai đoạn mới cần. Chụp lại tốn một phần tư giây mỗi giai đoạn mà chẳng được gì.
* **Các phép chiếu chia sẻ một kích hoạt được gộp thành một.** Bốn phép chiếu quy tắc delta, bộ ba query/key/value và cặp gate/up mỗi cái đọc cùng hàng đã chuẩn hóa, nên `combine()` nối các hàng của chúng và lớp tách kết quả trở ra. Cùng các hàng theo cùng thứ tự — logits không dịch chuyển — và 186 lớp đã đóng gói thành 96.
* **Trọng số được đóng gói thành 8 hoặc 4 bit cho bước giải mã** (`nanovllm/quant.py`), bốn theo mặc định. Một bước token lô một là một GEMV cho mỗi phép chiếu, nên nó bị giới hạn bởi các byte một bước phải đọc; đóng gói biến 3.63 GiB mỗi token thành 0.64 GiB ở 4 bit hoặc 1.28 GiB ở 8. Một prefill vẫn chạy `F.linear` trên trọng số đã khử lượng tử hóa vào một bộ đệm đệm dùng chung, vì một prefill có nhiều hàng để nhân và khử lượng tử hóa lại tốn một lỗi làm tròn bên cạnh FFN. Đầu giữ các hàng của nó: `set_vocabulary` chỉ chấm điểm các id nhạc của giai đoạn, 134 MiB thay vì 1.07 GiB, nên đóng gói nó sẽ mua được 4 %.
* **Một điểm kiểm tra compressed-tensors tiêu chuẩn được đọc, không lượng tử hóa lại.** `quant.py` lấy các tensor `weight_packed`/`weight_scale` LLM Compressor viết, mở gói chúng bằng trợ giúp của chính `compressed_tensors` (cái lược đồ WNA16 của vLLM dùng) và đóng gói lại chỉ thứ tự nibble bốn bit để một nhóm là một lần đọc liên tục. Kích thước nhóm và điểm không tùy chọn đến từ file; một file int8 theo hàng giữ kernel không nhóm nhanh hơn. Các định dạng runtime này không chạy được — lượng tử hóa kích hoạt (W8A8), FP8, `weight_g_idx` thứ tự kích hoạt — bị từ chối kèm tên mô-đun thay vì bị khử lượng tử hóa sau lưng người dùng. `src/tools/compress_lm.py` viết các điểm kiểm tra này bằng công thức của chính LLM Compressor.
* **Một prefill khử lượng tử hóa bên trong phép nhân ma trận, không vào một bộ đệm đệm.** Tới `ACEMUSIC_NANOVLLM_GEMM_MAX_ROWS` (512) hàng, `quant._gemm_int8`/`_gemm_int4` mở gói ô trọng số vào các thanh ghi và nhân nó ở đó, nên mỗi byte trọng số được đọc một lần và không bao giờ viết lại. Trên điểm kiểm tra INT8, điều đó đưa công việc ma trận của một prefill 219 token từ 214 ms xuống 90 ms (2.4×) và INT4 từ 387 ms xuống 110 ms (3.5×), điều loại bỏ hồi quy prefill đã đóng gói có đối chiếu bfloat16. Trên ngưỡng, rocBLAS trên bộ đệm đệm thắng và lớp nói vậy; điểm giao nhau được đo khoảng 600 hàng.
* **W8A8 chạy phép nhân nguyên ở chỗ nó có lợi và không gì khác.** Một điểm kiểm tra với kích hoạt int8 (`int-quantized`, W8A8 của LLM Compressor) giữ giải mã một hàng trên GEMV chỉ trọng số: bước đó bị giới hạn bởi byte trọng số, nên lượng tử hóa một hàng kích hoạt sẽ thêm một lần khởi chạy và không tiết kiệm lưu lượng. Nhiều hàng cùng lúc lượng tử hóa kích hoạt theo token và trao cả hai toán hạng cho `tl.dot` dưới dạng int8 với bộ tích lũy int32. Trên thẻ này kernel đó nhanh hơn 2.8× so với khử lượng tử hóa rồi chấm bfloat16 ở 8 hàng và 2.1× ở 219, nên một prefill 1 024 token là 150 ms đối chiếu 211 ms của W8A16 trong khi giải mã vẫn giống hệt (78.5 đối chiếu 78.0 tok/s). Cái giá là độ chính xác: kích hoạt 8 bit dịch logits tới cosine 0.981–0.998 của bfloat16 nơi int8 chỉ trọng số đạt 0.9992–0.9998, và một trong sáu hàng thăm dò đổi argmax của nó. `src/tools/quantize_lm.py --w8a8` viết định dạng đó bằng RTN; `src/tools/compress_lm.py --scheme W8A8` viết phiên bản SmoothQuant + GPTQ, phiên bản nên ưu tiên khi có dữ liệu hiệu chuẩn.
* **Kích hoạt sau phép chiếu MLP đã gộp là một lần khởi chạy.** `layers.silu_mul` đọc các nửa gate và up của phép chiếu đã gộp tại chỗ — bước nhảy của mỗi hàng, nên khung nhìn tách của một prefill không bị sao chép — và làm tròn kích hoạt thành bfloat16 trước phép nhân, thứ tự chuỗi Transformers hai bước dùng; đầu ra của nó giống hệt từng bit với `F.silu(gate) * up`.
* **Kernel bốn bit rút gọn theo từng nhóm bên trong một đoạn rộng.** Mỗi nhóm 64 cột chiếm 32 byte, và một lần đọc cho mỗi nhóm để hệ thống bộ nhớ các đoạn 32 byte nó không thể hợp nhất: kernel chạy ở 70 GB/s, một nửa cái tám bit đạt. Việc đóng gói giờ đặt nửa đầu các cột của một nhóm vào các nibble thấp và nửa sau vào các nibble cao, nên một đoạn 1 024 cột của một hàng là một lần đọc liên tục và tỉ lệ được áp dụng cho một tổng một phần theo nhóm. Điều đó đưa bốn bit từ 60 lên 82 tok/s.
* **Bước giải mã của quy tắc delta có cổng là hai lần khởi chạy, không phải ba mươi.** `_torch_recurrent` là lựa chọn chính xác — kernel bf16 của `fla` không khớp với một bước float32 theo cosine 0.9992 — nhưng nó vật chất hóa trạng thái float32 1 MiB của mỗi 24 lần thăm hàng chục lần: 2.48 ms của một token 15.6 ms, cộng 0.21 ms cho chuẩn có cổng theo sau nó. `gdn._gdn_decode_kernel` giữ cùng số học trong float32 — chuẩn L2 Q/K với `1e-6` của nó, `beta`, và `-exp(A_log) * softplus(a + dt_bias)` — một chương trình cho mỗi (đầu, 8 cột giá trị), đọc và viết trạng thái một lần, và `_gated_norm_kernel` áp dụng `weight * rms(y) * silu(z)` với các phép làm tròn của tham chiếu. Hai cái thay thế khoảng 750 nút đồ thị bằng 48, và đưa 24 lần thăm đó từ 2.69 xuống 0.84 ms; đồ thị xương sống đi từ 15.6 xuống 12.0 ms mỗi token. Bước này giống hệt từng bit với chuỗi Torch trên cùng đầu vào (`src/tests/test_lm_nanovllm.py`, `FusedDeltaRule`).
* **Không gì trong bộ lấy mẫu được đồng bộ, và không gì nhỏ được qua bus mỗi token.** Đếm cửa sổ phạt trong Python và trao các cặp `(row, factor)` cho thiết bị tốn khoảng 0.9 ms của một token 19 ms ở đây — phần lớn bộ lấy mẫu — vì mỗi hai bản sao nhỏ từ máy chủ tới thiết bị tốn 0.3 ms trên ngăn xếp này. Vì vậy cửa sổ sống trong một bộ đệm thiết bị mà giai đoạn mở rộng thêm một phần tử mỗi token, và `lm_nanovllm._penalty_kernel` áp dụng nó trong một lần khởi chạy duy nhất: một chương trình cho mỗi mục cửa sổ, mỗi cái chỉ viết hàng khi không mục trước nào chia sẻ nó, với `penalty ** count` lấy từ một bảng làm tròn một lần ở độ chính xác kép. Đó là số học của số đếm tham chiếu tới từng bit, ở 1.15 ms mỗi token trên từ vựng 32 770 hàng và 1.28 ms trên từ vựng đầy đủ 280 845 hàng, đối chiếu 3.31 và 4.23 ms. `truncate` build mặt nạ giữ của nó từ một lần sắp xếp ổn định và một tổng tích lũy mà không có chuyến đi vòng máy chủ, và hàng đã chọn được biến thành id token trong cùng lần đọc lại báo cáo nó.
* **DSpark được triển khai, chính xác, và tắt.** `nanovllm/dspark.py` nạp mô hình nháp (năm lớp attention trên một bộ đệm các đặc trưng được chiếu từ các lớp 1, 8, 15, 22 và 29 của đích, cộng đầu Markov của bản phát hành), và `nanovllm/speculative.py` chạy một vòng: soạn nháp một khối, xác minh nó trong một lần truyền xuôi, giữ tiền tố đích đồng ý. Các vòng tham lam cam kết chính xác các token giải mã từng cái một viết, điều kiểm tra tùy chọn `ACEMUSIC_TEST_WEIGHTS=1 python -m unittest tests.test_lm_nanovllm.Speculation` kiểm tra trên 8 token, và các vòng lấy mẫu dùng kiểm tra từ chối tiêu chuẩn, nên một vòng không bao giờ thay đổi thứ bài hát chứa. Điều ngăn nó là giá của lần xác minh trên thẻ này: các lớp quy tắc delta mang một trạng thái tiến lên từng vị trí một, nên một khối chín hàng tốn chín lần công việc của chúng — 150 ms đối chiếu 21 ms cho một lần giải mã đã chụp — và một vòng ba token được chấp nhận đo 320 ms, 0.2× giải mã thuần (46 tok/s). Viết một kernel khối hợp nhất cho quy tắc delta có cổng, cách `mlx/lm.py` và backend C++ làm, là thay đổi sẽ làm nó có lợi; cho đến lúc đó runtime giải mã từng token một.

Đo trên RX 9060 XT (gfx1200, 16 GiB, PyTorch 2.14 + ROCm 10.1), prompt 219 token, giải mã tham lam, từ vựng giai đoạn nhạc (32 770 hàng được chấm điểm):

| runtime | trọng số | giải mã | trọng số mỗi token |
| --- | --- | ---: | ---: |
| `--lm-backend transformers` | bf16 | 15.3 tok/s | 3.63 GiB |
| `--lm-backend nanovllm` (`ACEMUSIC_NANOVLLM_EAGER=1`) | bf16 | 17.7 tok/s | 3.63 GiB |
| `--lm-backend nanovllm` (đồ thị) | bf16 | 34.3 tok/s | 3.63 GiB |
| `--bits 4`, mặc định | int4 | 76–82 tok/s | 0.64 GiB |
| `--bits 8` | int8 | 63 tok/s | 1.28 GiB |

Hai hàng đó và các hàng trên chúng được đo trong các phiên khác nhau của cùng thẻ, xung nhịp và trạng thái nhiệt của nó dịch tốc độ tuyệt đối tới một phần ba. Đo nối tiếp nhau trong một phiên, tham lam với đầu nhạc và một argmax đọc lại mỗi token, quy tắc delta có cổng hợp nhất đáng giá 1.26× ở bốn bit (68.6 đối chiếu 54.6 tok/s với `ACEMUSIC_NANOVLLM_GDN_FUSED=0`), và khoảng cách giữa bốn và tám bit thu hẹp thành 1.09× (68.6 đối chiếu 62.9) một khi công việc theo phần tử nó từng phải trả biến mất.

Bốn bit là mặc định vì nó vừa nhanh nhất vừa nhỏ nhất; mất mát nằm ở logits, không phải ở bài hát — xem đoạn độ chính xác bên dưới.

Đóng gói đáng giá 1.9× so với bfloat16 ở 8 bit và 2.3× ở 4 bit. Cosine của logits prefill đối chiếu runtime bfloat16 là 0.9998 ở 8 bit (top-10 không đổi, cùng argmax) và 0.992 ở 4 bit (top-10 6–8 trên 10, cùng argmax trên ba prompt): tám bit là phép làm tròn mỗi trọng số thành 1/127 độ lớn lớn nhất của hàng của nó, bốn bit thành 1/7 của nhóm của nó, và lõi có vòng lặp áp dụng cùng 16 lớp hai lần mỗi token, nên một lỗi bốn bit có lần thăm thứ hai để lớn lên. Một bước giải mã ở 8 bit là 78 % đọc trọng số; của phần còn lại, 24 lần thăm quy tắc delta có cổng giờ là 0.84 ms (bao gồm trạng thái và chuẩn có cổng), công việc theo phần tử giữa các phép chiếu khoảng 0.7 ms, và attention giải mã 0.26 ms ở ngữ cảnh 260 token — 2.3 ms ở 2 048, nơi `_decode_kernel` chạy một chương trình cho mỗi đầu truy vấn mà không tách trên bộ đệm và chỉ đạt 15 GB/s. Đó là thứ tiếp theo cần sửa ở đây, không phải kernel trọng số.

<a id="device-memory-and-why-four-bits-must-not-cost-more-than-eight"></a>

### Bộ nhớ thiết bị, và vì sao bốn bit không được tốn hơn tám

Runtime đóng gói trọng số đã phát hành khi nó nạp chúng, và việc tìm tỉ lệ theo nhóm cần một bản sao float32 của một phép chiếu tại một thời điểm. Bản sao đó phải chết cùng lần gọi. Nó từng ở lại trên mô-đun, bên cạnh các byte đã đóng gói: 5.0 GiB ô float32 cho điểm kiểm tra này, trên 0.74 GiB trọng số bốn bit, nên mô hình bốn bit giữ **7.7 GiB** bộ nhớ thiết bị — ba lần cái tám bit giữ — và đạt đỉnh 10.0 GiB trong lúc nạp. Với DiT và bộ giải mã âm thanh thường trú, điều đó không vừa trên thẻ 16 GiB: trình điều khiển tràn nó vào bộ nhớ hệ thống và giai đoạn nhạc chạy ở 25 token một giây thay vì 50. `narrow()` giờ giữ ô cục bộ, và một mô hình bốn bit giữ 2 507 MiB.

Ở cùng độ rộng trọng số, hai mô hình ngôn ngữ giờ trong vòng 11 % của nhau trên thẻ này:

| Triển khai 4 bit | trọng số trên thiết bị | bộ đệm KV | trạng thái | bộ đệm đệm | đã giữ |
| --- | ---: | ---: | ---: | ---: | ---: |
| `--lm-backend nanovllm` (`--bits 4`) | 1 836 MiB (738 đã đóng gói + 1 097 embedding bf16) | 384 | 25 | 100–260 | **2 507 MiB** |
| `--lm-backend cpp` (llama.cpp `Q4_K_M`) | 1 261 MiB (+650 MiB ánh xạ máy chủ) | 384 | 26 | 589 | **2 259 MiB** |

Nạp runtime đạt đỉnh 5.7 GiB, vì điểm kiểm tra bfloat16 ngồi trên thẻ trong lúc nó được đóng gói từng ô; đóng gói trên máy chủ trước sẽ loại bỏ đỉnh đó, và đó là vì sao một lần khởi chạy nạp mô hình ngôn ngữ trước khi nó kết xuất bất cứ thứ gì.

Lợi thế của llama.cpp là nó giữ bảng embedding token trên máy chủ (`CPU_Mapped`) và lượng tử hóa nó; runtime này giữ nó ở bfloat16 trên thẻ, vì giai đoạn nhạc chấm điểm các hàng của nó mỗi token. Lượng tử hóa bảng đó là 1.1 GiB tiếp theo xuống; không gì khác ở đây lớn.

Một bài hát, một dòng lệnh, worker âm thanh (DiT và bộ giải mã) thường trú, phát trực tuyến, giai đoạn nhạc của một bản không lời 200 token:

| runtime | 4 bit | 8 bit |
| --- | ---: | ---: |
| `--lm-backend nanovllm` | **46.6 tok/s** | 39.9 tok/s |
| `--lm-backend cpp` (llama.cpp) | 39.4 tok/s | — |

Vậy runtime đồ thị đã chụp ở bốn bit là 1.2× llama.cpp ở cùng độ rộng, và bốn bit là 1.17× tám bit của chính nó một khi cả hai mô hình chia sẻ thẻ. Giai đoạn kế hoạch đo 30–33 tok/s cho tất cả các cái này: nó là vài token, nên tốc độ của nó bị chi phối bởi độ trễ token đầu tiên.

Cùng thẻ, cùng dòng lệnh, `--staged`, một bài hát 6 giây, giai đoạn nhạc 150 token, cả hai runtime đo nối tiếp nhau:

| runtime | 4 bit | 8 bit |
| --- | ---: | ---: |
| `--lm-backend cpp` (llama.cpp, Q4_K_M / Q8_0) | 3.3–3.4 s | 3.4–3.5 s |
| `--lm-backend nanovllm` | **2.5 s** | **2.8 s** |

Ở độ rộng mỗi file được viết, đó là 1.3× bốn bit của llama.cpp và 1.2× tám bit của nó. Toàn bộ phép so sánh dịch chuyển theo nhiệt độ thẻ — giai đoạn bốn bit của llama.cpp chạy 2.8 s một lần và 3.3 s một giờ sau — nên chỉ các lần chạy nối tiếp nhau đáng trích dẫn.

Một điểm kiểm tra compressed-tensors giờ là định dạng triển khai: `src/tools/quantize_lm.py` và `src/tools/compress_lm.py` viết các file `pack-quantized` và runtime nạp chúng mà không lượng tử hóa lại. Đo trong một tiến trình, hai mô hình thường trú, cùng tiền tố và từ vựng giai đoạn nhạc, ba vòng 100 token luân phiên giữa cặp (trung vị):

| trọng số | đóng gói runtime | compressed-tensors |
| --- | ---: | ---: |
| INT8, theo hàng đối chiếu nhóm 128 | 50.0 tok/s | 49.2 tok/s |
| INT4, đối xứng G64 đối chiếu bất đối xứng G128 | 103.8 tok/s | 109.2 tok/s |

Các cặp đó trong nhiễu của nhau — file bốn bit với điểm không thậm chí ra hơi trước — nên một điểm kiểm tra có thể được chọn vì độ chính xác và tính di động của nó thay vì tốc độ. Các số tuyệt đối dịch chuyển theo trạng thái xung nhịp thẻ giữa các phiên; chỉ phép so sánh cùng tiến trình được trích dẫn.

Khoảng trống còn lại là byte, không phải số học. Một lần đọc thẳng trọng số đã đóng gói đạt 168 GB/s trong mẫu khởi chạy theo lớp của thẻ này và 212 GB/s như một tensor liên tục, và kernel tám bit chạy ở 155 GB/s: nó trong vòng 8 % của cái cùng 96 lần khởi chạy có thể đọc. Các mục lớn nhất còn lại là khoảng hai trăm kernel theo phần tử giữa các phép chiếu, lỗi lượng tử hóa bốn bit, và đầu 0.76 ms. Chưa triển khai: gom lô (`max_batch` là một) và bất kỳ lược đồ 4 bit bù lỗi nào (GPTQ hoặc AWQ), thứ sẽ làm bốn bit chính xác như tám.

Hai công tắc tồn tại để cô lập một vấn đề, cả hai tắt trong dùng bình thường:

* `ACEMUSIC_NANOVLLM_EAGER=1` giải mã không có đồ thị.
* `ACEMUSIC_NANOVLLM_DECODE_ATTN=sdpa` thay kernel giải mã Triton bằng một SDPA có mặt nạ trên toàn bộ bộ đệm. Nó chậm hơn và cố định một độ dài đệm cho mỗi đồ thị, nên nó chỉ tồn tại để phân biệt lỗi Triton với lỗi mô hình.

`ACEMUSIC_NANOVLLM_BITS` (4, 8, 16) đặt độ rộng khi không đưa `--bits`, và `ACEMUSIC_NANOVLLM_GROUP`, `_BLOCK`, `_CHUNK`, `_WARPS`, `_STAGES` và `_STREAM` là hình ô và gợi ý nạp của kernel — các giá trị đã phát hành là những cái đo nhanh nhất ở đây, và đường ống cùng gợi ý bộ đệm đo trong nhiễu. Hai cái nữa chọn bước giải mã của quy tắc delta có cổng: `ACEMUSIC_NANOVLLM_GDN_FUSED=0` khôi phục chuỗi Torch cho một A/B trên cùng bài hát, và `_GDN_BV` (8) cùng `_GDN_WARPS` (1) là các cột giá trị mỗi chương trình và warp của kernel đó — 8 và 1 đo nhanh nhất trong 4/8/16/32 theo 1/2/4/8 ở đây.

Các lần gọi `index_select` lớn cũng không an toàn trên ngăn xếp này. Thu thập 32 770 hàng từ bảng embedding 280 845 hàng treo tiến trình với CPU quay và không lỗi; 64 hàng trả về. Vì vậy từ vựng giai đoạn được build bằng cách cắt các khoảng id liên tiếp, điều không cần thu thập chút nào.

<a id="triton-diagnostics"></a>

## Chẩn đoán Triton

Mô hình ngôn ngữ PyTorch thực hiện quy tắc delta có cổng, tích chập ngắn và attention của nó qua Triton. Đặt `ACEMUSIC_TRITON_DEBUG=1` để worker in việc tự chỉnh của Triton: một khối cho mỗi kernel, mọi cấu hình nó đã tính giờ và cấu hình tốt nhất nó chọn. Công tắc cũng đặt `FLA_CACHE_MODE=disabled`, vì nếu không flash-linear-attention khôi phục các cấu hình đã chỉnh cho GPU và phép đo không bao giờ xảy ra.

Triton cũng đệm cấu hình thắng trong `TRITON_CACHE_DIR`, nên lần chạy thứ hai không in gì. Trỏ biến đó tới một thư mục trống để thấy tự chỉnh lại:

```sh
ACEMUSIC_TRITON_DEBUG=1 TRITON_CACHE_DIR=/tmp/triton-cache \
  python -m acemusic.generate --backend pytorch --lm-backend transformers \
  --caption "Instrumental piano trio" --out runs
```

`ACEMUSIC_TRITON_COMPILE=1` thêm `TRITON_ALWAYS_COMPILE=1`, thứ biên dịch lại mọi kernel tại chỗ thay vì trong một bộ đệm tạm. `ACEMUSIC_TRITON_DUMP=DIR` thêm `TRITON_KERNEL_DUMP=1` và `TRITON_DUMP_DIR=DIR`, viết TTIR, TTGIR, LLIR và nhị phân GPU của mỗi kernel. Đầu ra đi tới lỗi chuẩn của worker, nên nó xuất hiện trong terminal và trong `logs/lm.log` của phiên, không bao giờ trên luồng giao thức JSON. Một bộ đệm lạnh làm các token đầu chậm: biên dịch và tự chỉnh mọi kernel có thể mất khoảng hai phút một lần.

<a id="native-windows-and-10-gb-gpus"></a>

## Windows gốc và GPU 10 GB

Cùng lệnh tạo chạy trên Windows gốc với một bản build Windows của vLLM. Nó đã được kiểm tra với vLLM 0.33.0 và PyTorch 2.14.0+cu130 trên RTX 3080. Các ống JSON giữa bộ điều phối và các worker của nó là UTF-8 trên mọi nền tảng: mỗi worker khởi động ở chế độ UTF-8 của Python, nên một kế hoạch giữ một ký tự trang mã hệ thống thiếu (gbk, cp1252, cp1251) được viết và đọc nguyên trạng. Đặt `VLLM_USE_FLASHINFER_SAMPLER=0` khi bản build không có FlashInfer. Với uv, `uv sync --extra vllm` cài môi trường đó cho Python 3.13 từ các nguồn nêu tên trong `pyproject.toml`: wheel vLLM Windows, bản build PyTorch nó được liên kết đối chiếu, và tornado, thứ pyzmq cần dưới vòng sự kiện proactor Windows. Trên Linux, cùng extra lấy wheel vLLM chính thức từ PyPI. Trên Windows, DiT ánh xạ `weights.safetensors` qua NumPy, vì trình nạp PyTorch của safetensors thất bại trên các file trên 4 GiB ở đó.

Nếu Windows từ chối một tên file bộ đệm vLLM dài nhưng chấp nhận một tên ngắn trong cùng thư mục, worker Flash tắt vLLM AOT cho tiến trình đó và giữ `torch.compile` thường. Một `VLLM_CACHE_ROOT` ngắn, ghi được cũng có thể giúp. Thiết lập `VLLM_USE_AOT_COMPILE` rõ ràng được ưu tiên. Nếu EngineCore vẫn thoát, đưa traceback theo sau “EngineCore failed to start” vào báo cáo của bạn.

Đặt `ACEMUSIC_LOW_VRAM=1` khi mô hình ngôn ngữ, DiT và bộ giải mã âm thanh không vừa cùng nhau trên GPU. Khi đó chỉ một mô hình âm thanh ở trên GPU tại một thời điểm: một bộ mã hóa văn bản trong lúc một điều kiện được mã hóa, DiT trong lúc nó khử nhiễu một cửa sổ, bộ giải mã âm thanh trong lúc nó giải mã một cửa sổ. DiT và bộ giải mã chờ dưới dạng bản sao khóa trang trong bộ nhớ máy chủ, nên một lần quay lại GPU là một lần tải lên (khoảng 0.2 s cho DiT), và các cấp phát của worker âm thanh bị giới hạn ở `ACEMUSIC_AUDIO_VRAM_GIB` (mặc định 4). Các bộ mã hóa văn bản chờ dưới dạng chính ánh xạ file safetensors, với bảng embedding của chúng giữ trong bộ nhớ máy chủ và chỉ các hàng một prompt dùng được tải lên: trên máy 16 GB, các bản sao vô danh của chúng (2.8 GiB) được viết vào file trang trong lúc mô hình ngôn ngữ nạp (trong WSL), và đọc chúng lại mất 4.3 s của 6.3 s của điều kiện. Khi worker khởi động với đủ RAM trống để khóa trang mọi mô hình đang đỗ (khoảng 13 GB), các bộ mã hóa cũng chờ khóa trang, điều làm mã hóa văn bản mới nhanh hơn; với ít hơn, chúng ở trong ánh xạ file. `ACEMUSIC_PINNED_RAM_GIB` thay thế ước lượng đó, và `ACEMUSIC_PIN_ENCODERS=0` tắt nó. Khi một phiên bắt đầu, bộ điều phối yêu cầu worker âm thanh đưa chúng vào trang (`{"prefetch_condition": true}`), chồng lấp điều đó với Think. PCM bộ giải mã dưới giới hạn không giống hệt từng bit với đường mặc định. Giữ tổng của hai worker và mọi thứ khác trên GPU dưới bộ nhớ vật lý của nó: một khi Windows chuyển các cấp phát sang bộ nhớ dùng chung, cả hai worker chậm đi một bậc độ lớn.

Các bộ mã hóa văn bản được lưu ở 4 bit theo mặc định, và bảng embedding của chúng luôn ở trong bộ nhớ máy chủ dù chế độ VRAM thấp bật hay tắt: các bảng tốn 485 MiB mỗi cái và một bài hát tra vài trăm hàng. Việc lượng tử hóa thay thế mọi Linear của mỗi tháp mà hình dạng của nó khối 64 giá trị chia hết — cả 150 lớp — bằng nf4 chỉ trọng số của bitsandbytes, đưa một tháp từ 950 xuống 239 MiB. `ACEMUSIC_ENCODER_BITS=8` thay vào đó lượng tử hóa 126 trong 150 lớp, giữ `mlp.down_proj` ở bfloat16, và đưa một tháp tới 560 MiB: đường int8 của bitsandbytes cũng lượng tử hóa *kích hoạt*, và tích trung gian của lớp đó đạt absmax hàng 22 400 trên một lời bài hát 617 token nơi mọi phép chiếu khác ở dưới 73, tại điểm đó GEMM trả NaN trên 610 trong 628 hàng — lặng lẽ, nên `dit.py` kiểm tra điều kiện đã mã hóa và gây lỗi thay vì lấy mẫu từ nó. nf4 không lượng tử hóa kích hoạt chút nào (`gemm_4bit` khử lượng tử hóa trọng số và nhân ở bfloat16), nên độ rộng mặc định không có chế độ thất bại như vậy và lượng tử hóa `down_proj` cùng mọi thứ khác. Sự vững chắc đó, không chỉ 321 MiB mỗi tháp, là vì sao 4 là mặc định. `ACEMUSIC_ENCODER_BITS=0` giữ các bộ mã hóa ở bfloat16. Đo trên RX 9060 XT trên prompt và lời bài hát thật của hai ví dụ đã phát hành, các token đã mã hóa của một tháp giữ cosine đối chiếu bfloat16 0.970 trung bình / 0.848 tệ nhất ở 4 bit và 0.997 / 0.973 ở 8, mọi trường hợp tệ nhất trong tháp prompt; tháp lời bài hát ở trên 0.9971 ở cả hai. Mất mát theo token đó không tới âm thanh, vì điều kiện chỉ vào qua attention chéo: từ một hạt giống giống hệt, latent đã lấy mẫu giữ 0.999854 ở 4 bit và 0.999975 ở 8, với tệ nhất trong 752 khung đã build ở 0.9876 và 0.9981. Cùng với các bảng phía máy chủ, DiT nạp 3330 MiB và đạt đỉnh 3630 MiB cho một cửa sổ 768 khung ở 4 bit, đối chiếu 5640 và 5051 với các bảng trên thẻ và các bộ mã hóa ở bfloat16; ở 8 bit các số đó là 4001 và 4297. Cần `uv sync --extra encoder-quant` (bitsandbytes); không có nó, các bộ mã hóa ở bfloat16.

Bộ giải mã âm thanh giữ và chạy mạng của nó ở float16 trên CUDA theo mặc định; STFT nghịch vẫn float32. `ACEMUSIC_DECODER_HALF=0` giữ nó ở float32. Một cửa sổ phát trực tuyến giải mã tám đoạn, mất 5.6 s ở float32 dưới giới hạn 4 GiB và 1.8 s ở float16, và bộ nhớ đỉnh của một đoạn giảm từ 3.7 xuống 1.85 GiB. Đầu ra không giống hệt theo mẫu: trên một bài hát 360 s, nó cách đầu ra float32 54.6 dB, 49 dB trong 5 s tệ nhất. Nó chưa được so sánh bằng nghe.

Mô hình ngôn ngữ vLLM mặc định BF16 và chọn float16 trên các thiết bị CUDA dưới khả năng tính toán 8.0. `ACEMUSIC_VLLM_DTYPE` ghi đè lựa chọn đó. [vLLM 0.34.0 trên Linux](https://github.com/vllm-project/vllm/blob/v0.34.0/docs/getting_started/installation/gpu.cuda.inc.md) yêu cầu khả năng tính toán 7.5 trở lên. Điều này bao phủ các GPU Turing như T4 và dòng RTX 20. V100 (7.0) vẫn dưới mức tối thiểu đó ngay cả với float16.

Chỉ T4 có một lần chạy float16 được báo cáo ở đây. Một người dùng tạo một bài hát 309 s trên T4 16 GB trong 646 s ([#32](https://github.com/ACE-Music/ACE-Music-V1-Flash/issues/32)). Float16 chưa được so sánh với BF16 bằng số hay bằng nghe.

Mỗi đoạn là một lần truyền của một bộ giải mã tích chập lấy mẫu lên 128 latent thành một phổ stereo 4096 điểm, nên bộ nhớ của nó bị chi phối bởi các kích hoạt nhân đôi hai lần ở các giai đoạn cuối. Mô hình tránh các bản sao chỉ tồn tại để được đọc một lần: các kích hoạt SnakeBeta phát các tham số theo bin của chúng tại chỗ và chạy toàn bộ chuỗi `x + sin(x·a)²/b` trong một tensor tại chỗ, các tích chập tự đệm số không thay vì đệm một bản sao trước (`conv1` và đầu 7×7), đường tắt dư được chiếu trước khi nó được lặp lại thay vì sau, và hai kênh stereo lấy các giai đoạn bộ giải mã lần lượt thay vì cả hai cùng lúc. Đo trên RX 9060 XT ở 16 GiB, một đoạn ở float16 với `torch.compile`: 0.05 s và 160 MiB ở 8 latent, 0.14 s và 354 MiB ở 32, 0.20 s và 708 MiB ở 64, 0.36 s và 1.16 GiB ở đầy đủ 128. Cùng đoạn trước các thay đổi đó mất 1.67 s và 5.4 GiB. Thứ còn lại là không gian làm việc MIOpen chọn cho tích chập chuyển vị có bước nhảy (khoảng 640 MiB cho một lần gọi ở giai đoạn cuối) và hai kích hoạt 2048 bin nó tạo ra; giảm một nửa nó sẽ nghĩa là chạy các giai đoạn đó trên các ô tần số.

Chỉ worker âm thanh trên RTX 3080, phát lại các token nhạc của một bài hát 360 s (18 cửa sổ phát trực tuyến) ở chế độ VRAM thấp:

| Cấu hình | Thời gian kết xuất | DiT | Bộ giải mã | Khác |
| --- | --- | --- | --- | --- |
| Quy tắc delta có cổng PyTorch, bản sao máy chủ phân trang được | 158 s | 44 s | 98 s | 16 s |
| flash-linear-attention, bản sao máy chủ khóa trang | 124 s | 31 s | 90 s | 4 s |
| cái tương tự ở float16, mặc định của bộ giải mã | 66 s | 31 s | 32 s | 4 s |

`ACEMUSIC_COMPILE=1` chạy DiT và bộ giải mã âm thanh qua `torch.compile` trên CUDA. Bộ giải mã âm thanh biên dịch theo mặc định; DiT chờ `ACEMUSIC_COMPILE=1`, và `ACEMUSIC_COMPILE=0` tắt cả hai. Trong một cửa sổ DiT, 65% thời gian GPU là tích ma trận và trong bộ giải mã 66% là tích chập, thứ đã chạy trong các kernel đã chỉnh; trình biên dịch hợp nhất công việc theo phần tử giữa chúng thành các kernel Triton. Đo trên RTX 3080 với bộ giải mã float16, một cửa sổ 768 khung:

| | Chưa biên dịch | `ACEMUSIC_COMPILE=1` |
| --- | --- | --- |
| Chỉ DiT | 1.50 s | 1.25 s |
| Chỉ bộ giải mã | 1.58 s | 1.10 s |
| DiT rồi bộ giải mã, luân phiên ở chế độ VRAM thấp | 2.2 s + 2.0 s | 1.9 s + 1.45 s |

- Lần dùng đầu biên dịch mỗi mạng: 114 s cho DiT và 106 s cho bộ giải mã với bộ đệm trống, trong lúc dịch vụ khởi động nóng. Các lần khởi động sau đọc bộ đệm của TorchInductor (113 MB; `TORCHINDUCTOR_CACHE_DIR`, mặc định trong thư mục tạm) và mất 27 s và 5 s.
- DiT được biên dịch một lần cho mọi độ dài chuỗi, nên một bài hát với lời bài hát khác, mô tả khác hoặc cửa sổ cuối ngắn hơn không biên dịch lại. Bộ giải mã được biên dịch cho đoạn 128 khung của nó; một đoạn ngắn hơn, thứ chỉ một bài hát dưới 5.12 s có, chạy chưa biên dịch.
- Chế độ VRAM thấp di chuyển trọng số giữa GPU và bộ nhớ máy chủ như trước; các mạng đã biên dịch đọc chúng ở mọi lần gọi và không biên dịch lại. Bộ nhớ đỉnh không đổi.
- Không cần trình biên dịch C++ trên Windows: Triton dùng trình biên dịch C nó đi kèm trừ khi một vỏ nhà phát triển Visual Studio hoặc `CC` nêu tên cái khác.
- Một mạng không thể biên dịch chạy chưa biên dịch, với một dòng trên lỗi chuẩn.
- Đầu ra không giống hệt theo mẫu: 41.9 dB từ latent DiT chưa biên dịch và 51.7 dB từ bộ giải mã float16 chưa biên dịch trên một cửa sổ kiểm tra. Nó chưa được so sánh bằng nghe.

Qua dịch vụ, một bài hát 90 s (bốn cửa sổ phát trực tuyến, mô hình ngôn ngữ INT8, chế độ VRAM thấp, bộ giải mã float16, RTX 3080), hai lần với mỗi thiết lập:

| | Chưa biên dịch | `ACEMUSIC_COMPILE=1` |
| --- | --- | --- |
| Một cửa sổ trong lúc mô hình ngôn ngữ tạo: DiT + bộ giải mã | 4.6 s + 4.15 s | 4.1 s + 3.0 s |
| Cửa sổ cuối, sau khi mô hình ngôn ngữ đã xong | 1.5 s + 1.8 s | 1.4 s + 1.45 s |
| Âm thanh đầu tiên | 11.6 s, 11.7 s | 11.6 s, 13.2 s |
| Bài hát hoàn thành | 34.8 s, 35.0 s | 32.5 s, 34.5 s |

Các cửa sổ nhanh hơn khoảng một phần năm, khoảng trống một GPU chậm hơn cần để tiếp tục kết xuất trước phát lại. Thời gian tới bài hát hoàn thành hầu như không đổi: với bài hát này nó được đặt bởi mô hình ngôn ngữ, thứ viết 2249 token nhạc của nó trong 28 đến 30 s trong lúc chia sẻ GPU.

Quy tắc delta có cổng đã chạy trong kernel Triton của flash-linear-attention. Hai kernel Transformers cũng tìm sẽ thêm ít ở đây: tích chập nhân quả nó thay bằng PyTorch lấy 6.4% thời gian GPU của một cửa sổ DiT, và các lớp attention đầy đủ 9% bao gồm tích ma trận của chính chúng.

Với mô hình ngôn ngữ tạo cùng lúc trên cùng GPU, mọi giai đoạn chạy chậm hơn một mình: bài hát 360 s mất 230 s từ đầu đến cuối với bộ giải mã float16 (mô hình ngôn ngữ INT8, 311 s trước các thay đổi này), trong đó khoảng 76 s là khởi động worker.

Trên một GPU, các kernel của hai worker cắt thời gian, nên một cửa sổ được kết xuất trong lúc token nhạc được tạo mất khoảng gấp đôi. Trên Windows gốc với RTX 5060 Laptop (8 GB), mô hình ngôn ngữ FP8, bộ soạn nháp DSpark FP8, `ACEMUSIC_LOW_VRAM=1`, `ACEMUSIC_AUDIO_VRAM_GIB=3.5` và `ACEMUSIC_DECODER_HALF=1`, một cửa sổ 768 khung khi đó mất 6.0–8.4 s trong DiT và khoảng 7 s trong bộ giải mã, âm thanh mới đến mỗi 20–27 s đối chiếu 20.48 s phát lại, và một bài hát 200 s bị ngắt tổng cộng 15.9 s. Vì vậy ở chế độ VRAM thấp (`ACEMUSIC_LOW_VRAM=1`, thứ dịch vụ chọn cho GPU nhỏ), bộ điều phối tạm dừng mô hình ngôn ngữ vLLM trong lúc bất kỳ cửa sổ nào kết xuất: nó gửi `{"control": "pause"}` trên đầu vào chuẩn của worker và worker gọi `pause_generation(mode="keep", clear_cache=False)` đến khi `{"control": "resume"}` đến (tối đa 15 s), giữ yêu cầu và bộ đệm KV của nó, nên các token không đổi. Một lần hủy tới worker theo cùng cách. Mô hình ngôn ngữ cần 25 khung mỗi giây nhạc và giải mã nhanh hơn thế một mình, nên nó bắt kịp giữa các cửa sổ. Với lần tạm dừng, các cửa sổ của cùng bài hát mất 2.8–3.2 s trong DiT và 3.6–3.9 s trong bộ giải mã, nó phát không ngắt và xong trong 164 s thay vì 204 s, và gói đầu tiên đến sau 15.1 s thay vì 22.5 s (việc đưa trang bộ mã hóa vào ở trên giờ cũng chồng lấp Think). Token nhạc, latent và PCM của nó giống hệt từng bit với lần chạy không tạm dừng. `stage_end` báo cáo thời gian bị giữ là `paused_seconds`.

`--staged` là cho một GPU không thể giữ cả hai worker. Mô hình ngôn ngữ viết toàn bộ bài hát và thoát, và chỉ khi đó worker âm thanh khởi động, nên hai cái không bao giờ chia sẻ GPU. Âm thanh bắt đầu sau token nhạc cuối thay vì phát trực tuyến trong lúc token đến, và mọi bài hát trả chi phí khởi động của cả hai worker.

Đo trên RTX 3080 với mô hình ngôn ngữ INT8 và các cửa sổ phát trực tuyến; thời gian bao gồm khoảng 65 s khởi động worker:

| Bộ nhớ GPU | Tùy chọn | Bài hát | Tổng thời gian | Bộ nhớ đỉnh của các worker |
| --- | --- | --- | --- | --- |
| 10 GB | `ACEMUSIC_LOW_VRAM=1` | 360 s | 311 s | 4.2 GiB + 4.2 GiB cùng lúc |
| 8 GB, mô phỏng bằng cách giữ 2 GiB trong một tiến trình khác | `ACEMUSIC_LOW_VRAM=1`, `--staged` | 240 s | 241 s | 4.2 GiB, một worker tại một thời điểm |
| 10 GB | `ACEMUSIC_LOW_VRAM=1`, `ACEMUSIC_SPLIT_VOCAB=1` | 360 s | 287 s | 3.2 GiB + 4.2 GiB trong lúc token nhạc được tạo |
| 8 GB, mô phỏng cùng cách; mô hình ngôn ngữ INT4 | `ACEMUSIC_LOW_VRAM=1`, `ACEMUSIC_SPLIT_VOCAB=1` | 240 s | 201 s | 2.7 GiB + 4.2 GiB trong lúc token nhạc được tạo |

`ACEMUSIC_SPLIT_VOCAB=1` là một nguyên mẫu cho worker vLLM trên CUDA. Bảng embedding của mô hình ngôn ngữ cũng là đầu ra của nó: 1.07 GiB, trong đó 0.95 GiB là token văn bản. Với tùy chọn, các hàng văn bản chờ trong bộ nhớ máy chủ và chỉ ở trên GPU trong các giai đoạn Think và ABC; các hàng điều khiển và nhạc ở lại trên GPU. Trong giai đoạn nhạc, đầu chỉ chấm điểm các hàng đó, nên một token văn bản không thể được lấy mẫu ở đó, như trong runtime MLX; các giai đoạn văn bản chấm điểm toàn bộ từ vựng như trước. Giai đoạn đó khi đó cần khoảng 1 GiB ít hơn (chỉ INT8: 4.2 xuống 3.2 GiB) và chạy nhanh hơn với đầu nhỏ hơn (chỉ INT8: 140 lên 160 token/s). Nó bật `enable_prompt_embeds` của vLLM, nên các embedding đầu vào được tính ngoài xương sống đã biên dịch. Một bài hát từ cùng hạt giống khác với bài không có tùy chọn.

Một bộ soạn nháp DSpark mang thêm hai bản sao của bảng đó, embedding đầu vào và đầu ra của nó. vLLM chia sẻ chúng với mô hình ngôn ngữ khi chúng bằng nhau, điều bảng đã tách không còn nữa. `python -m acemusic.backend.pytorch.lm_reduce_drafter` viết một bộ soạn nháp cho trường hợp này: không embedding của riêng nó, và chỉ các hàng điều khiển và nhạc của đầu ra và độ lệch Markov của nó, với bảng `d2t` vLLM dùng cho một từ vựng nháp rút gọn. Nó chỉ đề xuất token điều khiển và nhạc, nên các giai đoạn Think và ABC giải mã ở tốc độ giải mã thuần. Bộ soạn nháp rút gọn cũng chạy không có `ACEMUSIC_SPLIT_VOCAB`; bộ soạn nháp gốc với nó mang bảng đầy đủ của riêng nó và không tiết kiệm gì.

Chỉ mô hình ngôn ngữ trên RTX 3080, INT8, 6,000 token nhạc, bộ đệm KV 1 GiB; bộ nhớ là bộ nhớ GPU chuyên dụng của worker trong lúc token nhạc được tạo:

| Bộ soạn nháp | `ACEMUSIC_SPLIT_VOCAB` | Token/s | Token mỗi bước | Bộ nhớ GPU |
| --- | --- | --- | --- | --- |
| không | tắt | 135 | 1.00 | 4.7 GiB |
| không | bật | 161 | 1.00 | 3.8 GiB |
| gốc | tắt | 138 | 2.26 | 5.6 GiB |
| rút gọn | tắt | 163 | 2.24 | 5.6 GiB |
| rút gọn | bật | 202 | 2.49 | 4.7 GiB |

Từ đầu đến cuối trên 10 GB, bộ soạn nháp không rút ngắn tổng thời gian của một bài hát, vì DiT và bộ giải mã âm thanh mất lâu hơn mô hình ngôn ngữ: một bài hát 360 s với INT4, phần tách và bộ soạn nháp rút gọn mất 279 s, cùng như chỉ INT4, với token nhạc xong trong 95 s thay vì 111 s.

vLLM kiểm tra khi khởi động rằng phần bộ nhớ GPU được đặt bởi `--gpu-memory-utilization` trống (mặc định của nó là 0.92). Truyền một phần thấp hơn cho `generate` khi worker âm thanh đã ở trên GPU. Kích thước bộ đệm KV vẫn đến từ `--kv-cache-memory-bytes`.

`--target` cũng có thể là một điểm kiểm tra compressed-tensors của mô hình ngôn ngữ: các phép chiếu đóng gói lượng tử hóa theo nhóm 32, INT4 bất đối xứng hoặc INT8 đối xứng, với embedding để ở BF16. vLLM chạy các cái này bằng kernel Marlin của nó. `src/tools/quantize_lm.py` viết một điểm kiểm tra như vậy từ điểm BF16 mà không có dữ liệu hiệu chuẩn. `--bits 4` hoặc `--bits 8` với mô hình ngôn ngữ vLLM chọn một cái: `--target` khi nó giữ độ rộng đó, nếu không `MODELS/lm-int4` hoặc `MODELS/lm-int8`, cùng các thư mục hồ sơ và thiết lập máy tính để bàn dùng. vLLM không lượng tử hóa khi nó nạp, nên một điểm kiểm tra thiếu là một lỗi nêu tên lệnh `quantize_lm.py`, không phải một lần chạy BF16 lặng lẽ. `--bits 8` nghĩa là INT8: `lm-fp8` và `lm-mxfp8` đã phát hành cũng lưu trọng số 8 bit nhưng ở định dạng khác, nên chúng được nạp bằng `--target` (hoặc `--precision fp8` / `mxfp8` của dịch vụ), và một `--target` mà định dạng của nó khác `--bits` bị từ chối thay vì hoán đổi. Mô hình ngôn ngữ báo cáo chúng là `FP8` và `MXFP8`, không phải `8-bit`, nên một bài hát không được tiếp tục trên một mô hình định dạng khác.

`src/tools/generate.ps1` bọc lệnh tạo cho PowerShell: nó đặt hai biến môi trường, nhận thư mục trọng số và trình thông dịch Python làm tham số, và `-LowVram` chọn chế độ VRAM thấp.

<a id="replay-a-real-song"></a>

## Phát lại một bài hát thật

Lệnh phát lại hiện có nhận một yêu cầu đã lưu với các token nhạc theo thứ tự, điều kiện và hạt giống phiên. Dùng `--backend mlx` gốc của nó (mặc định) hoặc thêm `--backend pytorch`. Truyền cùng nhiễu toàn bài hát đã lưu cho cả hai để so sánh latent ngoại tuyến của chúng. Mỗi thư mục đầu ra chứa latent phát trực tuyến và ngoại tuyến, thời gian cho mỗi cửa sổ và, với bộ giải mã bật, một băm của PCM đã cam kết.

```sh
PYTHONPATH=. python src/tools/dev/bench_dit_mlx.py --backend pytorch \
  --assets "$DIT_DIR" --decoder-assets "$DECODER_DIR" \
  --request "$REQUEST_JSON" --noise "$NOISE_NPY" --out "$REPLAY_DIR"
```

<a id="run-the-c-backend"></a>

## Chạy backend C++

`--backend cpp` chạy cả ba mô hình trong hai chương trình C++: mô hình ngôn ngữ trên llama.cpp (`acemusic-lm`), DiT và bộ giải mã âm thanh trên ggml, thư viện tensor bên trong llama.cpp (`acemusic-audio`). Các worker Python trong `backend/cpp/` chỉ chuyển yêu cầu đi; chúng cần NumPy và không gì khác từ các khung mảng.

Hai nửa được chọn riêng, nên `--lm-backend cpp` chỉ chạy mô hình ngôn ngữ trong `acemusic-lm` và để DiT cùng bộ giải mã cho backend `--backend` nêu tên. Với `--backend pytorch --lm-backend cpp`, các mô hình âm thanh giữ trọng số PyTorch đã phát hành của chúng và token nhạc đến từ GGUF đã chuyển đổi, `lm-Q4_K_M.gguf` 4 bit theo mặc định; với `--backend cpp --lm-backend vllm` thì ngược lại. Cả hai đường cần mô hình của cả hai nửa ở nơi một bộ trọng số không được chia sẻ: mô hình ngôn ngữ C++ đọc `MODELS/gguf/` (và `drafter.gguf` khi nó đã được chuyển đổi), trong khi `dit/`, `decoder/` và `lm/` ở như các khung kỳ vọng.

DiT và bộ giải mã C++ là phương án dự phòng, không phải mặc định: trên cùng thẻ chúng kết xuất chậm hơn PyTorch vài lần, nên `--backend cpp` chỉ đáng chọn ở nơi torch không thấy GPU. Mỗi lần khởi động thật sự kết xuất âm thanh trong `acemusic-audio` ghi nhật ký một cảnh báo nói vậy.

<a id="install-prebuilt-programs"></a>

### Cài các chương trình dựng sẵn

Chọn kho lưu trữ `acemusic-cpp-` và file `.sha256` của nó từ cùng bản phát hành với bản cài ACE Music của bạn. Với một bản sao phát triển, dùng sản phẩm nhánh main khớp mới nhất hoặc chạy quy trình thủ công cho nhánh của bạn, rồi giải nén sản phẩm quy trình trước. Mỗi gói bao gồm cả hai worker và `llama-quantize`. [Các bản phát hành](https://github.com/ACE-Music/ACE-Music-V1-Flash/releases) · [Các bản build gói backend C++](https://github.com/ACE-Music/ACE-Music-V1-Flash/actions/workflows/cpp.yml)

Các yêu cầu kéo chạy kiểm tra không mô hình và liệt kê các đích bị ảnh hưởng bởi thay đổi. Biên dịch tự động xảy ra trên main sau khi gộp. CI so sánh mã nguồn worker, các tiêu đề bao gồm, bản build llama.cpp đã ghim và thiết lập trình biên dịch theo đích với bản sửa main trước. Một thay đổi SDK Vulkan Windows chỉ lên lịch gói đó. Một đích không đổi bị bỏ qua ngay cả khi bộ đệm của nó đã hết hạn. Các bản phát hành và lần chạy thủ công yêu cầu mọi gói và build bất kỳ gói nào mà nhị phân khớp của chúng không khả dụng.

| Máy | Hậu tố gói |
| --- | --- |
| Apple silicon, macOS 14 trở lên | `macos-arm64-metal.tar.gz` |
| Linux x64, GPU Vulkan | `linux-x64-vulkan.tar.gz` (build trên Ubuntu 24.04) |
| Linux x64 hoặc ARM64, CPU | `linux-x64-cpu.tar.gz` hoặc `linux-arm64-cpu.tar.gz` (build trên Ubuntu 22.04) |
| Windows x64, GPU Vulkan hoặc CPU | `windows-x64-vulkan.zip` hoặc `windows-x64-cpu.zip` |

Các gói x64 nhắm tới CPU có AVX2, BMI2, FMA và F16C. Các gói Vulkan dùng trình nạp Vulkan hệ thống và trình điều khiển GPU. Với macOS và Linux, giải nén vào thư mục mặc định của worker. Ví dụ, trên Apple silicon:

```sh
cd ~/Downloads
shasum -a 256 -c acemusic-cpp-macos-arm64-metal.tar.gz.sha256
mkdir -p "${XDG_DATA_HOME:-$HOME/.local/share}/acemusic/cpp"
tar -xzf acemusic-cpp-macos-arm64-metal.tar.gz -C "${XDG_DATA_HOME:-$HOME/.local/share}/acemusic/cpp"
```

Trên Windows, ví dụ, cài gói Vulkan bằng PowerShell:

```powershell
$zip = "$HOME\Downloads\acemusic-cpp-windows-x64-vulkan.zip"
$expected = ((Get-Content "$zip.sha256" -Raw) -split '\s+')[0]
if ((Get-FileHash $zip).Hash -ne $expected) { throw "Package checksum mismatch" }
Expand-Archive $zip -DestinationPath "$HOME\.local\share\acemusic\cpp" -Force
```

Đặt `ACEMUSIC_CPP_DIR` thành thư mục chứa hai worker để chọn một bản cài khác. Không có ghi đè, worker kiểm tra `src/cpp/build` trong một bản sao mã nguồn trước, rồi thư mục theo người dùng. Trên các máy dùng môi trường Python cơ sở, chạy `uv sync` và trỏ `ACEMUSIC_PYTHON` tới trình thông dịch của nó khi khởi động dịch vụ CLI. Trọng số GGUF hiện có có thể dùng ngay.

<a id="optional-source-build"></a>

### Build mã nguồn tùy chọn

Cho một bản build tùy chỉnh, chọn thiết bị bằng các tùy chọn llama.cpp (`-DGGML_CUDA=ON`, `-DGGML_HIP=ON`, `-DGGML_VULKAN=ON`; Metal bật theo mặc định trên macOS).

```sh
cmake -S src/cpp -B src/cpp/build -DLLAMA_BUILD_TOOLS=ON
cmake --build src/cpp/build -j --target acemusic-lm acemusic-audio llama-quantize
```

Dòng đầu tải llama.cpp ở bản sửa cố định trong `src/cpp/CMakeLists.txt` vào `src/cpp/build/_deps/llama-src` và áp dụng `src/cpp/llama.patch` cho nó (vòng lặp của đồ thị Qwen3.5, các lớp lõi dùng chung và khoảng đầu ra). Bản sửa là một băm cam kết, nên một bản build không bao giờ theo các thay đổi thượng nguồn; cập nhật nghĩa là đổi băm và làm mới bản vá. Bước vá cần `git`. Để build từ một cây llama.cpp của riêng bạn, áp dụng bản vá cho nó và truyền `-DLLAMA_DIR=path`.

Trên Windows, một bản build HIP biên dịch llama.cpp bằng `hipcc`, vì CMake không có ngôn ngữ HIP ở đó; một trình biên dịch C Clang ngồi bên cạnh nó, và `HIP_DEVICE_LIB_PATH` nêu tên các thư viện thiết bị. Khi SDK ROCm đến từ các wheel `rocm[devel]` mà `pip` cài vào một môi trường Python, `src/cpp/CMakeLists.txt` tự tìm tất cả điều đó: nó hỏi `python -m rocm_sdk path --root` cho SDK, đặt `ROCM_PATH` và `HIP_DEVICE_LIB_PATH` từ nó, lấy `clang.exe` và `hipcc.exe` từ đó, đọc kiến trúc từ `amdgpu-arch`, và lấy trình biên dịch tài nguyên từ SDK Windows. Cấu hình và build từ môi trường đó (`CONDA_PREFIX` hoặc `VIRTUAL_ENV` nêu tên nó):

```powershell
cmake -S src/cpp -B src/cpp/build -G Ninja -DGGML_HIP=ON
cmake --build src/cpp/build -j --target acemusic-lm acemusic-audio
```

Runtime HIP giữ một phần của chính nó trong các DLL mà không bước liên kết nào nêu tên, nên một chương trình khởi động bằng tay cũng cần các thư mục `bin` của SDK trên `PATH`; worker thêm chúng (`backend/cpp/engine.py`) và bản build sao chép những cái bước liên kết nêu tên bên cạnh các chương trình. Với một bản cài ROCm hệ thống, tự đặt `ROCM_PATH` và `HIP_DEVICE_LIB_PATH` và truyền `-DCMAKE_CXX_COMPILER=<ROCm>/bin/hipcc.exe -DCMAKE_C_COMPILER=<ROCm>/lib/llvm/bin/clang.exe`; `-DAMDGPU_TARGETS=gfxNNNN` nêu tên thiết bị khi `amdgpu-arch` không thể.

<a id="prepare-gguf-weights"></a>

### Chuẩn bị trọng số GGUF

Nếu bạn có trọng số safetensors, đặt `MODELS` thành thư mục của chúng và chuyển đổi chúng vào `$MODELS/gguf`. Với một bản cài dựng sẵn, giải nén kho lưu trữ mã nguồn llama.cpp khớp cho bộ chuyển đổi Python của nó và đặt `LLAMA_CPP` thành thư mục đã giải nén. Một bản build mã nguồn đã có nó dưới `src/cpp/build/_deps/llama-src`. Trong một môi trường chuyển đổi riêng, cài `$LLAMA_CPP/requirements/requirements-convert_hf_to_gguf.txt`. Đặt `QUANTIZE` thành file thực thi `llama-quantize` đã đóng gói nếu bạn muốn trọng số 8 bit hoặc 4 bit. [Kho lưu trữ mã nguồn llama.cpp khớp](https://github.com/ggml-org/llama.cpp/archive/ed2153e708de813c35559102aed43b3085179c27.tar.gz)

```sh
mkdir -p "$MODELS/gguf"
python "$LLAMA_CPP/convert_hf_to_gguf.py" "$MODELS/lm" --outfile lm-24.gguf --outtype f16
python src/cpp/convert/convert_lm.py --gguf lm-24.gguf --lm "$MODELS/lm" --out "$MODELS/gguf/lm.gguf"
python src/cpp/convert/convert_dit.py --dit "$MODELS/dit" --out "$MODELS/gguf/dit.gguf"
python src/cpp/convert/convert_audio_decoder.py --decoder "$MODELS/decoder" --out "$MODELS/gguf/decoder.gguf" --f16
# Optional: the DSpark draft model. The language model uses it when the file is present.
python "$LLAMA_CPP/convert_hf_to_gguf.py" "$MODELS/drafter" --target-model-dir "$MODELS/lm" --outfile "$MODELS/gguf/drafter.gguf"
# Optional: quantized language models for --bits 8 and --bits 4.
"$QUANTIZE" "$MODELS/gguf/lm.gguf" "$MODELS/gguf/lm-Q8_0.gguf" Q8_0
"$QUANTIZE" "$MODELS/gguf/lm.gguf" "$MODELS/gguf/lm-Q4_K_M.gguf" Q4_K_M
# Optional: the same for the draft model. Its markov head and confidence projection stay
# float16, the width the C++ program reads them at, so the options come before the files.
"$QUANTIZE" --tensor-type markov_w1=f16 --tensor-type markov_w2=f16 \\
    --tensor-type ctx_mix=f16 --tensor-type conf_proj=f16 \\
    "$MODELS/gguf/drafter.gguf" "$MODELS/gguf/drafter-Q8_0.gguf" Q8_0
"$QUANTIZE" --tensor-type markov_w1=f16 --tensor-type markov_w2=f16 \\
    --tensor-type ctx_mix=f16 --tensor-type conf_proj=f16 \\
    "$MODELS/gguf/drafter.gguf" "$MODELS/gguf/drafter-Q4_K_M.gguf" Q4_K_M
```

Tạo từ dòng lệnh, hoặc khởi động dịch vụ web trên cùng backend:

```sh
python -m acemusic.generate --backend cpp --caption "$CAPTION" --lyrics "$LYRICS" --out runs
acemusic serve --backend cpp --fixed-window --port 23765
```

Dịch vụ đọc `lm/`, `dit/` và `decoder/` của thư mục mô hình cho thông tin mô hình nó hiện, bên cạnh `gguf/`. Độ chính xác của mô hình ngôn ngữ được chọn khi khởi động bằng `--bits`, và mặc định là mô hình đã chuyển đổi nhỏ nhất được cài: `lm-Q4_K_M.gguf`, rồi `lm-Q8_0.gguf`, rồi `lm.gguf`. Một mô hình ngôn ngữ C++ chia sẻ thẻ với các mô hình âm thanh, nên 4 bit là mặc định; trên một thẻ có chỗ dư, `--bits 8` hoặc `--bits 16` nạp file lớn hơn. Công tắc độ chính xác của trang là cho backend MLX.

Mô hình nháp theo cùng lựa chọn nhưng sàn của nó là 8 bit, `drafter-Q8_0.gguf`: một chuyển đổi 4 bit cắt các đề xuất giữ được từ 7.5% xuống 4.0% và làm giai đoạn chậm hơn (20.3 s đối chiếu 14.0 s cho 256 token trên RX 9060 XT) trong khi chỉ giải phóng 250 MiB, nên `--bits 4` vẫn soạn nháp từ 8 bit và một `drafter-Q4_K_M.gguf` trong thư mục không được dùng. `--bits 16` nạp `drafter.gguf`. Chỉ file tồn tại được dùng, nên một chuyển đổi chưa xong vẫn soạn nháp từ thứ ở đó.

`acemusic-lm` viết toàn bộ khởi tạo của nó ra lỗi chuẩn, thứ worker sao chép vào `logs/lm.log` của phiên: các tùy chọn yêu cầu, các tham số mô hình và ngữ cảnh llama.cpp tạo từ chúng, các thiết bị ggml, việc khớp bộ nhớ của llama.cpp và vị trí tensor của chính nó. llama.cpp ghi nhật ký cái sau ở mức trace, nên chương trình nâng ngưỡng trong lúc các mô hình nạp và hạ nó lại trước lấy mẫu. Trình nạp từ vựng phát một dòng gỡ lỗi cho mỗi token điều khiển không phải token kết thúc (khoảng 33 nghìn cho từ vựng này, tất cả qua chương trình tokenizer trong worker âm thanh); chương trình lọc chúng và in số đếm của chúng thành một dòng thay vào đó. Mỗi giai đoạn sau đó báo cáo phần tách của nó (`prefill`, `draft`, `decode`, `speculate`, `rollback`, `sampling`), thứ phân biệt công việc GPU với công việc bộ lấy mẫu.

Với một GPU hiện diện, nhóm luồng tính toán mặc định một luồng (`--threads N` trên chương trình, `0` cho số lõi vật lý của chính llama.cpp): với mọi lớp được giảm tải, nhóm chỉ mang vài thao tác phía máy chủ, và mỗi luồng thêm tốn khoảng 0.7 lõi CPU mà không có lợi tốc độ đo được. Trên RX 9060 XT với `lm.gguf` và `drafter.gguf` F16 (7 đề xuất mỗi vòng), 150 token mất 73 ms mỗi cái và 0.8 lõi CPU ở một luồng, đối chiếu 3.5 lõi ở mười sáu.

Mô hình nháp được yêu cầu bao nhiêu là lựa chọn theo máy, nên nó là hai tùy chọn: `--draft-text` cho các giai đoạn think và bản nhạc, `--draft-music` cho token nhạc. Mỗi cái là một số đề xuất mỗi vòng, 0 đến 8 (mô hình nháp đã chuyển đổi đề xuất theo khối tám), và 0 giải mã lớp token đó không có mô hình nháp; với cả hai ở 0, worker C++ không nạp `drafter.gguf` chút nào. Mỗi vòng tốn một lần truyền nháp và một lần truyền đích bất kể kích thước của nó, nên một độ dài có lợi tỉ lệ với bao nhiêu đề xuất giữ được: khoảng 40% giữ cho token văn bản, điều gần như nhân đôi tốc độ, trong khi khoảng 20% giữ cho token nhạc, nơi một lần truyền nháp cho mỗi token đích tốn hơn các token nó tiết kiệm (36 ms đối chiếu 57 ms mỗi token trên RX 9060 XT). Vì vậy mặc định C++ là 7 cho văn bản và 0 cho nhạc; MLX giữ bảng đã đo của nó trừ khi một độ dài được đưa. Tinh chỉnh trên máy kết xuất: các dòng giai đoạn trong `logs/lm.log` báo cáo giây `draft`, `decode` và `speculate` cho giai đoạn vừa xong.
