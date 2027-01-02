<a id="install-and-models"></a>

# Cài đặt và mô hình

[English](../../../INSTALL.md) · [简体中文](../../zh/docs/INSTALL.md) · [日本語](../../ja/docs/INSTALL.md) · [한국어](../../ko/docs/INSTALL.md) · Tiếng Việt

[README](../README.md#install) có cách cài đặt một dòng lệnh. Trang này trình bày mỗi máy cần gì, làm việc từ mã nguồn, đóng gói chương trình `acemusic` và thư mục mô hình.

<a id="what-you-need"></a>

## Bạn cần gì

| Máy | Backend được chọn cho bạn | Bộ nhớ, theo đo đạc |
| --- | --- | --- |
| Mac với Apple silicon | MLX cho cả ba mô hình | Mô hình ngôn ngữ 4-bit cùng mô hình nháp: 7.9 GB. DiT và bộ giải mã audio: 17 GB, bao gồm bộ đệm cache của MLX. Đo trên M5 Max sau một bài hát. |
| GPU NVIDIA, Linux | vLLM cho mô hình ngôn ngữ, PyTorch cho DiT và bộ giải mã audio | Cả hai worker đều ở trên GPU. Cache và phần bộ nhớ của vLLM được định cỡ theo card (`--kv-cache-memory-bytes`, `--gpu-memory-utilization`). |
| GPU AMD, Windows | môi trường chạy captured-graph cho mô hình ngôn ngữ, PyTorch cho DiT và bộ giải mã audio | Mô hình ngôn ngữ 2.5 GiB ở 4 bit, đo trên RX 9060 XT với bản build ROCm của PyTorch; không cần build C++ và không cần chuyển đổi GGUF. |
| GPU AMD, Linux | vLLM cho mô hình ngôn ngữ, PyTorch cho DiT và bộ giải mã audio | Cả hai worker dùng chung card. Dịch vụ định cỡ KV cache và phần bộ nhớ của vLLM theo card (2 GiB và 0.5 của một card 16 GiB); `--lm-backend nanovllm` chạy mà không cần wheel ROCm. |
| Hygon DCU, Linux | bản build DTK của vLLM cho mô hình ngôn ngữ, PyTorch cho DiT và bộ giải mã audio | 9.9 GB trọng số trên một card 64 GB; `--lm-backend nanovllm` chạy mà không cần wheel vLLM DTK. [Các bước và độ chính xác](HYGON_DCU.md). |
| GPU Moore Threads, Linux | bản build MUSA của vLLM cho mô hình ngôn ngữ, PyTorch cho DiT và bộ giải mã audio | Cả hai worker dùng chung card, và mô hình nháp DSpark đã phát hành được dùng theo mặc định. Trọng số mô hình ngôn ngữ 1.96 GiB ở INT4, 2.49 GiB ở FP8 và 3.95 GiB ở bfloat16, cộng thêm mô hình nháp 2.9 GB, trên MTT S5000; không cần build C++ và không cần chuyển đổi GGUF. [Các bước và độ chính xác](MUSA.md). |
| GPU NVIDIA 10 GB, Windows hoặc Linux | tương tự, với `ACEMUSIC_LOW_VRAM=1` và một mô hình ngôn ngữ INT8 | 4.2 GiB + 4.2 GiB cùng lúc trên RTX 3080 |
| GPU 8 GB | tương tự, với `--staged` | 4.2 GiB, mỗi lần một worker (mô phỏng trên RTX 3080) |
| Mọi thứ còn lại: các GPU khác qua Vulkan, hoặc CPU | `--backend cpp` (bạn yêu cầu nó) | Trên M5 Max, với mô hình nháp: mô hình ngôn ngữ 6.6 GB ở F16, 4.9 GB ở 8-bit, 4.3 GB ở 4-bit; DiT và bộ giải mã audio 5.2 GB của riêng chúng, cộng thêm tối đa 4.5 GB trang tệp trọng số mà hệ thống có thể bỏ. Các thiết bị khác chưa được đo. |

Với GPU NVIDIA, dịch vụ tự chọn độ chính xác và các công tắc bộ nhớ từ bộ nhớ của GPU, còn trên Apple silicon là việc bài hát được phát trực tuyến hay được viết trước rồi kết xuất sau; `acemusic hardware` hiển thị lựa chọn đó và [hướng dẫn dịch vụ](../skills/acemusic/references/service.md#launch-configuration-chosen-for-the-gpu) cho biết cách thay đổi nó.

Backend được chọn theo nền tảng: Apple silicon dùng MLX, và mọi thứ còn lại dùng PyTorch với vLLM ở nơi môi trường có vLLM. `--backend` và `--lm-backend` ghi đè lựa chọn đó. Quy trình đóng gói C++ build các chương trình worker Metal, Vulkan và CPU. `--lm-backend transformers` chạy mô hình ngôn ngữ trong Transformers gốc thay vì vLLM hoặc MLX, trên bất kỳ thiết bị nào Transformers hỗ trợ (`--lm-device`, mặc định là `cuda`, rồi `mps`, rồi `cpu`); đây là một đường cơ sở di động, chậm hơn, giữ nguyên cách chọn backend attention của chính Transformers. `--lm-backend nanovllm` chạy một backbone Qwen3.5 viết tay mà bước giải mã của nó là một HIP graph đã chụp duy nhất (AOTriton cho phần prefill, một kernel Triton đọc độ dài cache trực tiếp cho phần giải mã), với các lớp tuyến tính được đóng gói xuống 4 bit khi nó nạp (`--bits 8` giữ cách làm tròn gần bfloat16 hơn, `--bits 16` giữ bfloat16); đây là lựa chọn nhanh nhất trên GPU AMD dưới ROCm — nhanh gấp 1.2× llama.cpp ở cùng độ rộng trọng số — và giữ nguyên công thức lấy mẫu. GPU AMD không có bản build vLLM cho Windows, nên ở đó dịch vụ ghim `--lm-backend nanovllm`, vốn không cần build C++ và không cần chuyển đổi GGUF; trên Linux nó ghim `--lm-backend vllm`, wheel ROCm được cài bên dưới. `ACEMUSIC_AUTO_CONFIG=0` trả mọi lựa chọn lại cho bạn, và `--lm-backend nanovllm` hoặc `cpp` vẫn chạy ở nơi bạn thích chúng. Trên Linux, `acemusic setup` tự động cài bản build vLLM ROCm bên dưới cho GPU AMD; trên Windows nó dừng lại ở GPU AMD, nêu tên môi trường cần chuẩn bị thay vào đó (xem [GPU AMD trên Windows](#amd-gpu-on-windows)); đường đó đã được kiểm tra với `torch 2.14.0+rocm10.1.0` và các wheel `rocm-sdk-*` 10.1.0 trên CPython 3.14 x64. Xem README của backend để biết các số đo.

GPU Moore Threads không có kế hoạch tự động và không có đường `acemusic setup`: dịch vụ chỉ nhận diện card NVIDIA, Apple và AMD, nên nó dừng lại và chỉ tới [GPU Moore Threads (MUSA)](MUSA.md). Trang đó cài bản build MUSA của PyTorch, bản build MUSA của vLLM và các kernel MATE bằng pip trong một môi trường của riêng bạn; trang này không có bước uv hay requirements cho nó. Khởi động dịch vụ từ môi trường đó với `ACEMUSIC_PYTHON` đã đặt: dịch vụ khởi động vLLM và PyTorch và dùng mô hình nháp đã phát hành trong `drafter/` theo mặc định. bfloat16, FP8 và INT4 (`lm-int4`) đều chạy trên MTT S5000; với kernel MP31 W4A16 gốc trong bản build vLLM tối ưu của Moore Threads, INT4 là nhanh nhất và nhỏ nhất.

Các ứng dụng khách gốc chuẩn bị môi trường Python của chúng bằng uv. Nhà phát triển cần Python 3.12 trở lên (vLLM trên Windows: 3.13, ROCm trên Linux hoặc Windows: 3.14); build CLI cần Rust 1.89 trở lên (ứng dụng desktop cần 1.90). Ổ đĩa: khoảng 13 GB cho bốn thư mục mô hình, cộng thêm môi trường suy luận.

<a id="install"></a>

## Cài đặt

Trên Windows, bạn có thể cài Python được quản lý và các môi trường ảo của nó trên một ổ đĩa khác. Trong ứng dụng desktop, chọn thư mục ở mục **Môi trường Python** trong phần Cài đặt. Đối với dòng lệnh, trước lần cài đặt đầu tiên, hãy đặt `ACEMUSIC_RUNTIME_DIR` trong các biến môi trường người dùng của bạn thành một đường dẫn tuyệt đối ngắn, ghi được, chẳng hạn `D:\ACE\runtime`. Sau đó mở một cửa sổ PowerShell mới. Các tệp hiện có và thư mục mô hình vẫn ở nguyên chỗ của chúng.

Cache tải xuống của uv đi vào cùng thư mục đó. Để lưu nó ở nơi khác, hãy đặt `UV_CACHE_DIR`. Các lệnh uv khác kế thừa biến này dùng cùng vị trí.

Ở lần cài đặt đầu tiên, một dòng lệnh cài đặt chương trình `acemusic`, môi trường Python của nó và các mô hình cho GPU của bạn. Nếu một CLI đã tồn tại ở đường dẫn cài đặt, các script chỉ thay thế chương trình. Chúng để yên dịch vụ đang chạy, các cài đặt và mô hình:

```sh
curl -fsSL https://github.com/ACE-Music/ACE-Music-V1-Flash/releases/latest/download/install.sh | sh    # macOS (Apple silicon), Linux (x86-64)
```

```powershell
irm https://github.com/ACE-Music/ACE-Music-V1-Flash/releases/latest/download/install.ps1 | iex         # Windows
```

Sau đó chạy `acemusic run "Warm jazz piano" -o piano.flac`. Các script là [install.sh](../../../../src/tools/install.sh) và [install.ps1](../../../../src/tools/install.ps1); chúng kiểm tra bản tải xuống theo checksum đã công bố của nó và để yên PATH cùng các tệp khởi động shell.

Ứng dụng khách desktop nằm trong `src/desktop/` và dùng lại trang web hiện tại. CLI và desktop dùng chung một dịch vụ Rust và cùng một bộ môi trường Python do uv quản lý. Xem [cài đặt desktop và môi trường](desktop.md) để biết cách cài đặt gốc, lần khởi chạy đầu tiên, các nền tảng được hỗ trợ và các bản build cho nhà phát triển.

Các bước sau đây dành cho nhà phát triển làm việc từ mã nguồn.

```sh
git clone https://github.com/ACE-Music/ACE-Music-V1-Flash.git
cd ACE-Music-V1-Flash
```

Sau đó cài phần khớp với máy của bạn. Với [uv](https://docs.astral.sh/uv/):

| Máy | Lệnh |
| --- | --- |
| Mac với Apple silicon | `uv sync --extra mlx` |
| Linux với GPU NVIDIA | `uv sync --managed-python --extra pytorch --extra vllm` (Python hệ thống cũng cần các header của nó, chẳng hạn `python3-dev`, cho Triton của vLLM) |
| Windows với GPU NVIDIA | `uv sync --extra vllm` (Python 3.13) |
| Linux với GPU AMD | ba lệnh bên dưới (Python 3.14) |
| Windows với GPU AMD | [GPU AMD trên Windows](#amd-gpu-on-windows) bên dưới (Python 3.14) |
| Linux với Hygon DCU | không có extra uv: chuẩn bị môi trường DTK bằng pip trước, xem [Hygon DCU](HYGON_DCU.md) (Python 3.12, hoặc 3.11 trên DTK 26.04) |
| Linux với GPU Moore Threads | không có extra uv: chuẩn bị môi trường MUSA bằng pip trước, xem [GPU Moore Threads (MUSA)](MUSA.md) |
| Backend C++ | `uv sync`, rồi cài [các chương trình C++ dựng sẵn](../acemusic/backend/README.md#run-the-c-backend) tương ứng và chuẩn bị các trọng số GGUF. |

Với pip, các extra tương tự cũng dùng được: `pip install -e ".[mlx]"`.

`uv.lock` dùng chung cho Linux (x86-64 và aarch64), macOS Apple silicon, và Windows x64 trên Python 3.13 — những máy mà mọi phụ thuộc đều công bố wheel cho chúng. `[tool.uv] environments` trong `pyproject.toml` giữ việc phân giải trong phạm vi đó, vì `torch` và `bitsandbytes` không có ứng viên s390x và không có ứng viên Mac Intel; Mac Intel nằm ngoài lock. Trong phạm vi đó, Python 3.12 trở lên vẫn dùng được.

Trên Linux với GPU AMD, hãy cài bản build ROCm của vLLM mà bản phát hành đã được kiểm tra cùng (nó mang theo PyTorch ROCm của nó), rồi cài gói mà không gỡ chúng. Đây là môi trường chạy mà dịch vụ chọn cho mô hình ngôn ngữ trên máy đó:

```sh
uv venv --python 3.14
uv pip install "vllm==0.34.0rc1.dev1108+gf8b29fab4.rocm100" \
  --extra-index-url https://wheels.vllm.ai/rocm/f8b29fab414884206460fe63b983ca34fc6e3e9b/rocm100/
uv sync --inexact
```

Lệnh tự tìm card: kernel công bố nó dưới `/sys/class/drm`, nơi các giá trị tương tự mà benchmark dùng được đọc (`vendor`, `mem_info_vram_total`, `product_name`), nên không cần công cụ ROCm nào có mặt trên `PATH` trước. Khi không có `--backend` hay `--lm-backend` của riêng bạn, dịch vụ ghim `--backend pytorch --lm-backend vllm`, định cỡ KV cache và phần bộ nhớ của vLLM theo card, và `acemusic hardware` hiển thị kế hoạch nó đã chọn. `acemusic setup` (và do đó cả cách cài một dòng lệnh lẫn ứng dụng desktop) tự chuẩn bị cùng môi trường đó trên máy này; từ một bản checkout, hãy chỉ `ACEMUSIC_PYTHON` tới môi trường ở trên, hoặc chạy lệnh từ bản checkout mà `.venv` của nó là môi trường đó. Không cần ROCm hệ thống: worker đặt `ROCM_HOME` thành ROCm SDK bên trong wheel PyTorch khi cả `ROCM_HOME` lẫn `ROCM_PATH` đều chưa được đặt, điều mà AITER đọc khi vLLM nhập nó.

Các lệnh này chỉ cài gói suy luận Python; chúng không biên dịch hay cài đặt Rust. Hãy build lệnh riêng bằng `cargo build --release --locked`. Kích hoạt môi trường Python và dùng `./target/release/acemusic`, hoặc đặt rõ `ACEMUSIC_PYTHON` thành trình thông dịch của nó. Trên Windows, tệp nhị phân là `target\release\acemusic.exe` và Python là `.venv\Scripts\python.exe`.

<a id="amd-gpu-on-windows"></a>

### GPU AMD trên Windows

Windows không có bản build vLLM, nên mô hình ngôn ngữ chạy trên môi trường chạy captured-graph còn DiT và bộ giải mã chạy trên PyTorch, cả hai đều từ bản build ROCm của PyTorch. Hãy tự chuẩn bị môi trường đó: `acemusic setup` cài bộ CUDA của NVIDIA và dừng lại ở card AMD thay vì tải nó xuống, vì bản phân giải Windows đã khóa không mang theo PyTorch ROCm lẫn bản build Python 3.14.

Tổ hợp mà bản phát hành đã được kiểm tra cùng: `torch 2.14.0+rocm10.1.0` với `torchvision`/`torchaudio` ở cùng phiên bản ROCm, các wheel `rocm-sdk-*` 10.1.0, CPython 3.14 x64, và `triton-windows` 3.9. Cài PyTorch từ các wheel ROCm cho card của bạn, rồi cài gói vào cùng môi trường:

```sh
uv venv --python 3.14
# install the ROCm build of PyTorch (torch, torchvision, torchaudio) into .venv here
uv pip install -e ".[pytorch]"
```

Extra này thêm `flash-linear-attention` cho gated delta rule của DiT. `causal_conv1d` là tùy chọn và chạm tới cả phép tích chập của DiT lẫn phép tích chập ngắn của mô hình ngôn ngữ; không có nó, cả hai chạy đường PyTorch chậm hơn, và `src/tools/install_causal_conv1d_rocm_win.py` build nó dựa trên ROCm SDK trong môi trường.

Sau đó chỉ chương trình tới trình thông dịch đó và khởi động dịch vụ:

```powershell
$env:ACEMUSIC_PYTHON = "$PWD\.venv\Scripts\python.exe"
./target/release/acemusic.exe service start --models /path/to/models --out /path/to/songs
```

Khi không có `--backend` hay `--lm-backend` của riêng bạn, dịch vụ ghim `--backend pytorch --lm-backend nanovllm` trên máy này, nên môi trường ROCm ở trên là tất cả những gì nó cần; `acemusic hardware` hiển thị kế hoạch nó đã chọn. Chạy trực tiếp `python -m acemusic.generate` để lựa chọn cho trình thông dịch thay vào đó: vLLM khi nó nhập được, nếu không thì môi trường chạy này khi nó nhập được PyTorch. Việc nạp mô hình ngôn ngữ mới là thứ kiểm tra môi trường: `python -c "import torch; print(torch.version.hip, torch.cuda.get_device_name(0))"` nên in ra phiên bản HIP và tên của Radeon.

<a id="the-acemusic-program"></a>

### Chương trình `acemusic`

`acemusic` được phân phối dưới dạng một chương trình gốc viết bằng Rust, tách khỏi gói Python. Nó là dòng lệnh và dịch vụ: HTTP, trang web, hàng đợi, trạng thái bài hát, thư viện, prompt, cài đặt, và việc khởi động cùng dừng các tiến trình mô hình. Các mô hình, tùy chọn của chúng và công việc audio chạy trong Python, trong môi trường mà gói được cài vào. Bài hát và các sự kiện của chúng là tệp JSON/JSONL; mỗi bài hát cũng có một `session.json` bên cạnh các tệp tính toán của nó.

```sh
acemusic service start --models /path/to/models --out /path/to/songs
# Once the models are ready, the command returns:
acemusic run "Warm jazz piano" -o piano.flac --json
```

`acemusic setup` cài môi trường suy luận tương ứng bằng uv mà không nạp mô hình. Việc khởi động cục bộ cũng chuẩn bị nó khi cần. `ACEMUSIC_PYTHON=/path/to/env/bin/python` chọn một trình thông dịch do nhà phát triển quản lý. Việc trao đổi với một dịch vụ hiện có, kiểm tra trạng thái, và liệt kê các ví dụ tích hợp không cần Python cục bộ hay cài đặt. Trên Linux, GPU AMD dùng bản build vLLM ROCm ở trên thay vì môi trường CUDA. Trên Windows, GPU AMD bị từ chối: hãy làm theo [GPU AMD trên Windows](#amd-gpu-on-windows) và đặt `ACEMUSIC_PYTHON`. Đối với môi trường ROCm đó, bước cài đặt trước hết kiểm tra một trình biên dịch C kèm các header thư viện C, thứ Triton cần để build các kernel của mô hình ngôn ngữ; `sudo apt install gcc` cung cấp cả hai trên Ubuntu và Debian. Nếu việc cài đặt tự động thất bại, đường thủ công ở trên với `ACEMUSIC_PYTHON` vẫn dùng được.

Build chương trình gốc cần Rust 1.89 trở lên ([rustup](https://rustup.rs)). Người dùng cuối cài một chương trình dựng sẵn. Sau `cargo build --release --locked`, hãy đóng gói nó bằng `python src/tools/build_native_archive.py` và cài tệp lưu trữ với tệp checksum của nó bên cạnh:

```sh
sh src/tools/install.sh --archive /path/to/acemusic-darwin-arm64.tar.gz   # Linux: acemusic-linux-x86_64.tar.gz
sh src/tools/install.sh --rollback      # put back the program the last install replaced
```

Trên Windows, tệp lưu trữ là một zip chứa `acemusic.exe`, và `install.ps1` cài đặt nó (Windows PowerShell 5.1 hoặc PowerShell 7):

```powershell
powershell -ExecutionPolicy Bypass -File src/tools/install.ps1 -Archive C:/path/to/acemusic-windows-amd64.zip
powershell -ExecutionPolicy Bypass -File src/tools/install.ps1 -Rollback
```

Chạy từ một bản checkout mã nguồn mà không có `-Archive`, `install.ps1` build chương trình bằng `cargo build --release --locked` (Rust và các công cụ build MSVC) và cài kết quả.

Cả hai script đều ghi vào `~/.local/bin` (`%USERPROFILE%/.local/bin`; `--prefix DIR`, `-Prefix DIR` hoặc `ACEMUSIC_INSTALL_DIR` chọn một thư mục khác), giữ lại chương trình trước đó, và không chạm vào `PATH`, cấu hình shell, mô hình hay bài hát. Chúng cài chương trình; `acemusic setup` chuẩn bị Python và các phụ thuộc. `acemusic download` tải các mô hình về. Một dịch vụ đang chạy trong lúc cài đặt giữ chương trình mà nó đã được khởi động cùng cho đến khi nó bị dừng và khởi động lại.

`acemusic service start` luôn khởi động một tiến trình nền tách rời. Nó chờ
mô hình sẵn sàng, rồi trả lại terminal; Ctrl-C trong lúc chờ đó chỉ thoát
ứng dụng khách, để dịch vụ vẫn chạy. Dùng `acemusic serve` cho log ở tiền cảnh và
Ctrl-C để đóng dịch vụ tiền cảnh đó. `acemusic service stop` đóng cả hai chế độ.

Xem [tham chiếu lệnh](../skills/acemusic/references/cli.md) và [hướng dẫn dịch vụ](../skills/acemusic/references/service.md).

<a id="models"></a>

## Mô hình

Apple silicon dùng cùng môi trường MLX cho Flash, cả hai phiên bản ACE-Step và YuE2. Cài extra `mlx` từ mã nguồn. Các extra Torch riêng cho từng mô hình bên dưới áp dụng cho các bản cài PyTorch. Các tệp mô hình gốc dùng trực tiếp được. Chuyển backend không cần trọng số đã chuyển đổi. SheetSage2 vẫn tách riêng.

Trên MLX, ACE-Step 1.5 tự động dùng các phép chiếu LM 8-bit cho LM 0.6B, và trên các Mac có ít nhất 24 GiB bộ nhớ. Dưới 24 GiB, ACE-Step 1.5 chạy theo giai đoạn. LM 4B chạy theo giai đoạn và YuE2 dùng 8 bit với ít nhất 16 GiB, nếu không thì 4 bit. Các ngưỡng này là ước tính. Ghi đè bằng `--bits 4`, `--bits 8` hoặc `--bits 16`. Đây là lựa chọn trong bộ nhớ. Nó để nguyên các mô hình audio và tệp. ACE-Step 1.0 không có LM âm nhạc. Dùng `--backend pytorch` cho đường Torch. Trên Linux với NVIDIA, ACE-Step 1.5 có thể tự động dùng một hồ sơ vLLM đã cài với ít nhất 24 GiB bộ nhớ GPU khả dụng và không có ghi đè thiết bị hay phân giai đoạn rõ ràng. Nếu không, nó dùng Transformers. Backend C++ tích hợp dành riêng cho Flash. [audio.cpp](AUDIOCPP.md) là một backend riêng cho các mô hình GGUF tương thích. Xem [hướng dẫn mô hình](MODELS.md) để chọn theo tác vụ.

Mọi backend đều đọc một thư mục mô hình: cài đặt đã lưu, nếu không thì `models/` trong một bản checkout mã nguồn hoặc `~/.local/share/acemusic/models/` trong một bản cài gói. `--models` ghi đè nó. Bạn cũng có thể đặt nó từ trang, trong phần cài đặt thư mục.

Flash mặc định dùng 16 bước trung điểm. Để chép nhạc cho bản cover, hãy thêm SheetSage2 và MERT trong phần Cài đặt hoặc chạy các lệnh sau.

```sh
acemusic download --sheetsage2
acemusic setup --sheetsage2
```

YuE2 kết xuất toàn bộ bài hát trước khi phát. Trên card đồ họa, nó cần 8 GB. Dưới 12 GB, hai mô hình của nó thay phiên nhau ở đó, và mô hình chờ ở lại trong bộ nhớ máy tính của bạn; hãy giữ khoảng 7 GB bộ nhớ đó trống. Chọn giai điệu và hợp âm, chỉ giai điệu, hoặc tạo trực tiếp mà không dùng ABC. Bao gồm nhịp độ, giọng và nhịp trong mô tả.

```sh
acemusic setup --model yue2
acemusic service start --model yue2
```

[Trọng số YuE2](https://github.com/multimodal-art-projection/YuE/blob/main/MODEL_LICENSE) dùng CC BY-NC 4.0 với các quyền bổ sung cho nhà sáng tạo cá nhân.
Đối với PyTorch từ mã nguồn, thêm `--extra yue2` vào lệnh sync thường dùng của bạn. Giữ một bản build PyTorch riêng cho thiết bị nếu bạn đã cài thủ công và thêm tiktoken nếu thiếu. SheetSage2 dùng môi trường Python 3.11 riêng của nó.

Để trống độ dài đích hoặc nhập `-1` để có độ dài tự động trên các mô hình tùy chọn. YuE2 dừng ở token kết thúc của nó, tối đa 360 giây. ACE-Step 1.5 lập kế hoạch một thời lượng bằng LM của nó trước khi tạo năm mã mỗi giây. ACE-Step 1.0 rút một thời lượng từ 30 đến 240 giây bằng seed của bài hát. Đặt một mức tối đa để giới hạn bất kỳ mô hình nào trong số này, hoặc nhập một số nguyên dương tính theo giây cho độ dài cố định.

**ACE-Step 1.5 (tùy chọn)**

Chọn ACE-Step 1.5 trong phần Cài đặt của desktop, riêng nó hoặc cùng với Flash. LM 4B mặc định, DiT XL SFT, bộ mã hóa văn bản dùng chung và VAE chính thức cần 18.58 GiB.

Chọn [ScragVAE](https://huggingface.co/scragnog/Ace-Step-1.5-ScragVAE) trong phần Cài đặt hoặc truyền `--step-vae scragvae` cho cả bước cài đặt lẫn khởi động dịch vụ để dùng bộ giải mã của cộng đồng. Chuyển lại trong phần Cài đặt hoặc dùng `--step-vae official`. Mỗi bộ giải mã có thư mục riêng của nó. Cài cả hai vẫn giữ lựa chọn của bạn.

Bước cài đặt tải các tệp đã chọn từ Hugging Face và, trên PyTorch, chuẩn bị một môi trường cách ly cho mọi công thức 1.5. Các môi trường được quản lý dùng lại cache của uv. Các trình thông dịch nhà phát triển được chỉ định rõ được kiểm tra và để nguyên không đổi. Đối với PyTorch từ mã nguồn, dùng extra `step15`. Để xem trước một bản cài đặt hoặc chạy mô hình từ dòng lệnh, hãy dùng

```sh
acemusic download --model ace-step-1.5 --dry-run --json
acemusic setup --model ace-step-1.5
acemusic service start --model ace-step-1.5
```

Chọn `--step-lm 0.6B` cho LM nhỏ hơn. Lặp lại `--step-dit` với `turbo`, `sft`, `xl-turbo` hoặc `xl-sft` để cài thêm trọng số. Phục vụ một DiT tại một thời điểm. Turbo dùng 8 bước không có hướng dẫn. SFT dùng 50 bước với hướng dẫn 7. LM chạy không có CFG. Chọn một thời lượng từ 10 đến 600 giây theo giây nguyên, hoặc để trống để LM chọn. Dùng Flash cho đầu ra ABC và làm lại đoạn cuối.

Để tạo một bản cover, kéo một bài hát trong thư viện vào **Bài hát tham chiếu** hoặc dùng `acemusic run "jazz" --cover song.wav`. ACE-Step 1.5 mã hóa bản ghi thành các mã âm nhạc 5 Hz và bỏ qua LM. Nó không cần chép nhạc. Flash và YuE2 đi theo bản nhạc ABC của bài hát. Nếu không có sẵn bản nào, hãy cài SheetSage2 trong phần Cài đặt để chép lại nó. ACE-Step 1.0 không hỗ trợ bản cover.

Trên ACE-Step 1.5, bật phát trực tuyến trong trình soạn để nghe trước khi bài hát kết thúc. CLI phát trực tuyến theo mặc định. Dùng `--whole-song` cho một lần kết xuất duy nhất. Mỗi cửa sổ phát trực tuyến tốn lượng thời gian DiT bằng toàn bộ bài hát, nên hãy phát trực tuyến với một DiT Turbo; với SFT trên Mac, một bài hát trọn vẹn hoàn thành sớm hơn. Các bài hát ngắn có thể vừa trong một cửa sổ. Với `--staged`, 1.5 hoàn thành việc tạo mã trước khi nạp DiT.

**ACE-Step 1.0 (tùy chọn)**

Chọn ACE-Step 1.0 trong phần Cài đặt hoặc mở lại phần Cài đặt từ mục Cài đặt. Việc này tải xuống 7.71 GiB và, trên PyTorch, chuẩn bị một môi trường riêng. Các bản cài PyTorch từ mã nguồn dùng `--extra step15 --extra step10`. Bộ mã hóa văn bản và DiT tạo các bài hát trọn vẹn dài 10–240 giây. Mô hình này không có LM âm nhạc. Lời bài hát dùng cách chuẩn hóa giản thể với bính âm tiếng Quan thoại.

```sh
acemusic download --model ace-step-1.0 --dry-run --json
acemusic setup --model ace-step-1.0
acemusic service start --model ace-step-1.0
```

Để chọn rõ một bộ mô hình và độ chính xác LM, hãy khởi động dịch vụ trước khi chạy một bài hát:

```sh
acemusic service start --models /path/to/models --backend mlx --bits 4
```

MLX và PyTorch/vLLM cũng chấp nhận các đường dẫn `--target`, `--drafter`, `--dit` và `--decoder` riêng lẻ. `run` dùng các mô hình được dịch vụ đó nạp. [Hướng dẫn dịch vụ](../skills/acemusic/references/service.md) trình bày các trọng số tương thích, độ chính xác riêng theo backend, cổng, cài đặt và tắt máy. `acemusic download` tải các mô hình mà cấu hình của máy tính này nạp, từ Hugging Face hoặc ModelScope.

| Thư mục | Nó chứa gì |
| --- | --- |
| `lm/` | mô hình ngôn ngữ, tokenizer của nó và các trọng số vòng lặp |
| `drafter/` | mô hình nháp DSpark tăng tốc mô hình ngôn ngữ |
| `dit/` | DiT và tokenizer văn bản của nó |
| `decoder/` | bộ giải mã audio của Flash |
| `step10/` | UMT5, DiT, MusicDCAE, vocoder của ACE-Step 1.0 |
| `step15/` | LM, DiT, Qwen3-Embedding, VAE của ACE-Step 1.5 |
| `yue2/` và `yue2/vae/` | các mô hình YuE2, tokenizer và mã suy luận đã xác minh |
| `sheetsage2/` | các mô hình chép nhạc tùy chọn và môi trường |
| `audio-encoder/` | bộ mã hóa và tokenizer tùy chọn cho các bài hát tải lên, và Hissyfilter ([Bản cover](COVER.md)) |
| `gguf/` | các tệp đã chuyển đổi cho backend C++ |

Trên Apple silicon, MLX dùng toàn bộ `drafter/`. Trên NVIDIA, cấu hình vLLM mặc định tạo bài hát chỉ bằng mô hình ngôn ngữ. Để bật việc soạn nháp tùy chọn, chạy `acemusic setup --with-drafter`. Bước cài đặt chuẩn bị vốn từ âm nhạc cục bộ từ mô hình nháp đầy đủ và bật nó cho mô hình ngôn ngữ tương ứng ở lần khởi động dịch vụ tự động tiếp theo. Bản phát hành đã rà soát cung cấp mô hình nháp BF16 trong `drafter/` cho các độ chính xác đích này.

<a id="download-sources"></a>

### Nguồn tải xuống

Một số mạng không tới được Hugging Face hoặc GitHub, hoặc chỉ tới chậm. ACE Music thử địa chỉ chính thức và các máy chủ gương của nó khi một lần tải xuống bắt đầu và lấy địa chỉ chính thức khi nó phản hồi tốt. Nếu một lần tải xuống dừng lại, bị từ chối vì quá nhiều yêu cầu hoặc ở dưới 256 KB/s, nó tiếp tục từ một nguồn khác tại chỗ nó đã dừng. Với **Máy chủ gương**, thứ tự bị đảo ngược, và **Nguồn chính thức** không bao giờ hỏi máy chủ gương. Chọn trong phần Cài đặt, hoặc trong **Cài đặt → Chung → Nguồn tải xuống**; `ACEMUSIC_DOWNLOAD_SOURCE=auto|official|mirror` làm điều tương tự cho một lệnh.

| Nội dung | Nguồn chính thức | Máy chủ gương |
| --- | --- | --- |
| ACE Music V1 Flash | Hugging Face | ModelScope, hf-mirror.com |
| Các mô hình khác | Hugging Face | hf-mirror.com |
| llama.cpp, stable-diffusion.cpp, audio.cpp, uv, Python, các bản cập nhật của ứng dụng | GitHub | gh-proxy.com, ghproxy.net |
| Các gói Python | PyPI | Alibaba Cloud, Tsinghua University |
| PyTorch cho Windows | download.pytorch.org | Alibaba Cloud, Nanjing University |

Các tệp được kiểm tra theo checksum đã công bố của chúng, và các bản cập nhật của ứng dụng theo chữ ký của nó, bất kể chúng đến từ đâu. Một token truy cập chỉ được gửi tới hub của chính nó, nên một kho lưu trữ riêng tư cần nguồn chính thức. Một proxy được đặt trong hệ thống hoặc trong `HTTPS_PROXY` được sử dụng, và `HF_ENDPOINT` nêu tên một máy chủ gương Hugging Face của riêng bạn. Các gói ROCm cho GPU AMD không có máy chủ gương.

## LoRA

Chọn **LoRA ＋** bên cạnh mô hình đang chạy. Duyệt cộng đồng trên Hugging Face, tải xuống một adapter tương ứng, rồi dán đường dẫn tuyệt đối tới tệp `.safetensors` hoặc thư mục PEFT của nó trên máy dịch vụ. Flash nhận một adapter LM (phối khí, giai điệu, hát), một adapter DiT (âm sắc và âm thanh), hoặc mỗi loại một cái. YuE2 dùng adapter LM. ACE-Step 1.0 và 1.5 dùng adapter DiT. Khớp kích thước và biến thể 1.5.

Một LoRA tuyến tính tiêu chuẩn hoạt động tại một thời điểm, hoặc mỗi mô hình một cái trên Flash. Một LoRA DiT của Flash cần backend audio PyTorch hoặc MLX. Cường độ mặc định là 1 và phải trên 0 và tối đa 2. Việc nạp và gỡ khởi động lại dịch vụ. Thay đổi mô hình xóa adapter. Các bài hát giữ nhãn LoRA và cường độ của chúng. Để tiếp tục, hãy khôi phục cùng các trọng số và cường độ.

Đối với một lần khởi chạy dòng lệnh, dùng `acemusic service start --lora /path/to/style.safetensors --lora-scale 0.75`. Thêm `--dit-lora /path/to/sound.safetensors --dit-lora-scale 0.75` cho DiT của Flash, có hoặc không có `--lora`. Khởi động lại từ dòng lệnh để thay đổi lựa chọn đó. Flash trên C++ cũng cần gói Python `gguf`.

<a id="if-flash-fails-to-warm-up"></a>

## Nếu Flash không khởi động nóng được

Khi các mô hình không khởi động được vì hết bộ nhớ hoặc trình điều khiển đồ họa thất bại, ACE Music khởi động lại chúng với các cài đặt cần ít hơn: đầu tiên không có mô hình nháp, rồi với các mô hình thay phiên nhau trên card đồ họa, rồi với một mô hình ngôn ngữ nhỏ hơn nếu có một mô hình như vậy đã cài. Cách nào dùng được sẽ được giữ cho đến khi trình điều khiển đồ họa, các cài đặt hoặc phiên bản thay đổi, hoặc cho đến khi có thêm bộ nhớ đồ họa trống. Nhấp vào trạng thái mô hình trên trang để đọc nguyên nhân hoặc thử lại các cài đặt được khuyến nghị.

Khi một lần chuyển mô hình thất bại, ứng dụng khôi phục lựa chọn trước đó. Hãy tìm đường dẫn log dịch vụ trong thông báo hoặc trong phần Cài đặt. Đối với một dịch vụ tiền cảnh, hãy kiểm tra terminal.

- **Linux, NVIDIA.** Đối với lỗi `nvcc fatal: Unknown option '--compress-mode=size'` trong lúc build việc lấy mẫu FlashInfer, hãy kiểm tra đường dẫn trình biên dịch trong log và chạy trình biên dịch đó với `--version`. Flash kiểm tra `FLASHINFER_NVCC`, rồi `CUDA_HOME`, `CUDA_PATH` và `PATH`. Nếu việc thăm dò trình biên dịch không kết luận được, hãy đặt `VLLM_USE_FLASHINFER_SAMPLER=0` trước khi khởi động một dịch vụ mới để thử việc lấy mẫu gốc. Một cài đặt rõ ràng được ưu tiên.
- **Windows.** Nếu lỗi nhắc tới `libtorchcodec_core5.dll` và `av_channel_layout`, hãy chạy `where.exe ffmpeg` và `where.exe avutil-57.dll` trong cùng terminal bạn khởi chạy từ đó. Ghi lại các đường dẫn và đầu ra của `ffmpeg -version`. Nếu nhiều bản cài đặt xuất hiện, hãy thử lại từ một terminal mới với chỉ một bản cài FFmpeg tương thích trên PATH của terminal đó. Giữ nguyên các DLL gốc tại chỗ.
