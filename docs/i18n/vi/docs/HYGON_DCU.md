<a id="hygon-dcu-gfx936"></a>
<a id="hygon-dcu-dtk"></a>

# Hygon DCU (DTK)

[English](../../../HYGON_DCU.md) · [简体中文](../../zh/docs/HYGON_DCU.md) · [日本語](../../ja/docs/HYGON_DCU.md) · [한국어](../../ko/docs/HYGON_DCU.md) · Tiếng Việt

DTK là nền tảng tính toán của Hygon, một phái sinh của ROCm; DAS là tập hợp tương ứng các wheel PyTorch, Triton và kernel. Trang này chuẩn bị một môi trường DTK cho ACE Music V1 Flash trên Linux x86-64 và chạy toàn bộ pipeline — mô hình ngôn ngữ, DiT và bộ giải mã âm thanh — trên một card, ghi stereo 48 kHz. Nó đã được kiểm tra trên một **bộ tăng tốc BW (gfx936, 80 đơn vị tính toán, 64 GB)** trong hai môi trường: DTK 26.10 với CPython 3.12, PyTorch 2.13 và vLLM 0.33, và DTK 26.04 với CPython 3.11 và PyTorch 2.9.

Không có gì ở đây dùng uv, và không có tệp khóa nào để làm theo: các wheel DTK đến từ các chỉ mục gói của chính Hygon và được ghim vào một phiên bản Python và một bản build PyTorch, nên chúng được cài bằng pip vào một môi trường ảo của riêng bạn.

Dịch vụ không chuẩn bị môi trường này cho bạn. `acemusic setup` cài môi trường NVIDIA CUDA đã khóa và không có gì để cài ở đây; hãy chuẩn bị môi trường bên dưới, rồi trỏ `ACEMUSIC_PYTHON` tới trình thông dịch của nó.

Ba điều quyết định cách card được dùng, và hai điều đầu không độc lập trên card này:

- **Backend.** Bản build DTK 26.10 của vLLM là bản nhanh hơn trong hai bản và là bản các con số tốc độ bên dưới dẫn đầu. Runtime captured-graph (`--lm-backend nanovllm`) không cần vLLM chút nào — chỉ một PyTorch và Triton của DAS — và là đường nên đi trên một image DTK 26.04, hoặc bất cứ nơi nào các wheel vLLM nằm ngoài tầm với.
- **Độ chính xác.** **Độ chính xác tốt nhất khác nhau theo backend, điều này là kết quả duy nhất ở đây có khả năng gây ngạc nhiên.** Trên vLLM, bfloat16 nhanh nhất và INT4 chậm hơn 50%; trên runtime captured-graph, INT4 nhanh hơn bfloat16 33%. Cùng một card, cùng một checkpoint — điều khác nhau là kernel 4-bit của ai chạy. Hãy chọn độ chính xác cho backend, không phải ngược lại. INT8 hoàn toàn không nạp được trên vLLM ở đây.
- **Chế độ âm thanh.** Phát trực tuyến bắt đầu âm thanh ở 28 s và hoàn thành bài hát ở 77 s; `--whole-song` im lặng cho tới 71 s và hoàn thành ở đó. 8% là cái giá của việc bắt đầu sớm, trên mọi bài hát, và liệu nó có đáng trả hay không phụ thuộc vào việc có ai đang nghe trong khi bài hát được kết xuất hay không.

<a id="what-you-need"></a>

## Những gì bạn cần

Các phiên bản trang này đã được kiểm tra cùng. Trong một đường, hãy giữ mọi wheel DTK trên cùng một bản build PyTorch: đoạn phiên bản cục bộ của wheel nêu tên nó (`...torch2130...`), và một sự không khớp sẽ cài sạch sẽ rồi thất bại muộn hơn nhiều, trên một thiết bị thật.

| Thành phần | Với vLLM | Runtime captured-graph |
| --- | --- | --- |
| Bộ tăng tốc | BW (gfx936), 64 GB | như vậy |
| Bộ công cụ | DTK 26.10 | DTK 26.04 (`/opt/dtk`) |
| Python | CPython 3.12 | CPython 3.11 |
| PyTorch | `2.13.0+dtk2610` | `2.9.0+das.opt1.dtk2604`, HIP 6.3.26093 |
| Triton | `3.7.0+dtk2610.torch2130` | `3.3.0+das.opt1.dtk2604.torch290` |
| vLLM | `0.33.0+dtk2610.torch2130` | không dùng |
| Bộ chuyển đổi HCU | `hcu_adapter` 0.5.22, `hcu_vllm_das_plugin` 0.33.0 | không dùng |
| Attention | `flash_attn` 2.8.4 (bản build DTK) | `flash_attn` 2.8.3 (bản build DAS) |
| Quy tắc delta có cổng của DiT | `flash-linear-attention` >= 0.6 | như vậy |
| Tích chập ngắn | `causal_conv1d` **đã gỡ cài đặt** — xem bên dưới | build từ mã nguồn, đáng giá 11% |

Khoảng 10 GB đĩa cho `lm/`, `dit/` và `decoder/`, cộng thêm `lm-int4/` nếu bạn muốn, cộng thêm môi trường.

<a id="1-dtk-and-the-card"></a>

## 1. DTK và card

Nạp hoặc cài bộ công cụ và kiểm tra card có trả lời không. Trên một máy dùng chung, DTK thường đến dưới dạng một module:

```sh
module load compiler/dtk/26.10
hy-smi
python -c "import torch; print(torch.version.hip, torch.cuda.get_device_properties(0))"
```

Card tự báo cáo là `gfx936:sramecc+:xnack-`, với 80 đơn vị tính toán và 65520 MiB. **ID đích đầy đủ rất quan trọng**: một kernel được biên dịch cho một `gfx936` trần mà không có các bit tính năng tương ứng sẽ bị từ chối tại thời điểm nạp thay vì quay về phương án dự phòng, điều này là nguyên nhân của một trong các lỗi bên dưới.

<a id="2-a-cpython-environment"></a>

## 2. Một môi trường CPython

Mỗi đường được phát hành cho một phiên bản CPython — 3.12 cho các wheel DTK 26.10, 3.11 cho các wheel DAS 26.04. Hãy tạo môi trường bằng phiên bản đó và kích hoạt nó, để mọi lệnh bên dưới, và sau này là dịch vụ, dùng cùng một trình thông dịch.

```sh
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
```

Trên một image DTK 26.04 mà PyTorch của nó được cài toàn hệ thống, hãy tạo nó bằng `--system-site-packages` thay vào đó, để môi trường thừa hưởng PyTorch đó thay vì tự phân giải một bản của riêng nó.

<a id="3-the-route-with-vllm"></a>

## 3. Đường dùng vLLM

Các wheel nằm trên chỉ mục nightly của Hygon. Đó là một máy chủ devpi: các gói nằm dưới `/<user>/<index>/+simple/<pkg>/`, và đường dẫn trơn `/simple/<pkg>/` luôn trống.

```sh
export DTK_INDEX=https://pypi.sourcefind.cn/nightly/dtk2610/+simple/

python -m pip install --no-deps --index-url "${DTK_INDEX}" \
  torch==2.13.0+dtk2610 triton==3.7.0+dtk2610.torch2130 \
  vllm==0.33.0+dtk2610.torch2130 hcu_adapter hcu_vllm_das_plugin \
  torchvision==0.28.0+dtk2610.torch2130 sgl_kernel==0.1.0+dtk2610.torch2130 \
  flash_attn==2.8.4+dtk2610
```

**`--no-deps` không phải tùy chọn trên bất kỳ lệnh nào trong số này.** Không có nó, pip quyết định rằng một PyTorch `+dtk2610` không thỏa mãn một `torch>=X` nào đó, kéo một bản build PyPI với toàn bộ runtime CUDA `nvidia-*`, và bản sao cục bộ che khuất bản DTK. Không có gì gây lỗi; `torch.cuda.is_available()` đơn giản trở thành `False`.

Bốn bản phân phối là cần thiết mà chỉ mục không cài cho bạn, và mỗi bản thất bại ở một nơi khác nhau:

- **`llguidance` 1.6.0**, không phải `>=1.7.0,<1.8.0` mà vLLM ghim. Từ 1.7.0, các wheel CPython 3.12 của nó là `manylinux_2_31` trong khi các máy này chạy glibc 2.28, nên pip quay về build mã nguồn Rust trên một máy chủ không có cargo. 1.6.0 vẫn là `manylinux_2_28`. Không có gì trên đường này dùng giải mã có hướng dẫn; gói chỉ là một mắt xích trong chuỗi nhập.
- **`torchvision`**, bắt buộc chứ không thể tránh: `qwen3_5.py` nhập `qwen3_vl.py`, tệp này nhập bộ xử lý ảnh Qwen2-VL của Transformers, bộ này nhập `torchvision.transforms.v2`. Hãy cài bản build DTK, không phải bản PyPI. `timm` *không* cần thiết và không nên cài.
- **`sgl-kernel`**, không bao giờ được nhập chút nào: cầu nối vLLM của bộ chuyển đổi HCU đọc *siêu dữ liệu bản phân phối* của nó trong khi các plugin nạp, và gây lỗi `VllmCompatibilityError: adapter distribution metadata is unavailable: 'sgl-kernel'` khi nó thiếu.
- **`flash_attn`**, mà chỉ mục không có bản build `torch2130` cho nó; bản `torch2141` là sự không khớp phiên bản duy nhất trong stack này, và nó hoạt động.

Chỉ `llguidance` xuất hiện khi không có card. Ba bản còn lại cần một thiết bị thật: khi không có card nào gắn, `current_platform` là `UnspecifiedPlatform`, runtime của bộ chuyển đổi không bao giờ khởi tạo và không backend attention nào từng được chọn.

<a id="the-aillvm-shim"></a>

### Shim `aillvm`

Backend HCU của Triton muốn `$ROCM_PATH/aillvm`. Ở nơi bản cài DTK 26.10 không mang theo nó, `path_to_rocm_llvm()` **in một lỗi và tiếp tục**, quay về `$ROCM_PATH/llvm` — một trình biên dịch khác (clang 17 từ runtime driver, so với clang 18 từ bộ công cụ AI). Phương án dự phòng chấp nhận các đối số, trả về 0 và không tạo ra `.amdgcn` nào, nên lỗi xuất hiện dưới dạng một tệp tạm bị thiếu:

```
HSACOError: File operation failed: [Errno 2] No such file or directory: '/tmp/tmpXXXX.amdgcn'
```

Điều đó đọc như một vấn đề `/tmp` và không phải vậy. Hãy build một thư mục shim mà các mục của nó liên kết tượng trưng tới 26.10, với `aillvm` trỏ tới một bản cài 26.04, và xuất nó. **Tên thư mục phải chứa `dtk`**, điều mà `path_to_rocm_llvm()` kiểm tra:

```sh
export ROCM_PATH=/path/to/dtk-26.10-shim
export HIP_PATH="$ROCM_PATH/hip"
```

<a id="remove-causal_conv1d"></a>

### Gỡ bỏ `causal_conv1d`

Chỉ mục gửi kèm `causal_conv1d` cho DTK 26.10 và trên card này nó không thể nạp: `.so` nêu tên `gfx936` nhưng được build cho đích trần, trong khi card là `gfx936:sramecc+:xnack-`, và trình nạp từ chối nó với `hipErrorNoBinaryForGpu`. DiT tự quay về phương án dự phòng, nhưng `modeling_qwen3_5.py` của Transformers 5.20 nhặt kernel lên thông qua một decorator `use_kernel_func_from_hub_with_fallback` không thể tắt từ mã. Gỡ cài đặt gói là công tắc sạch duy nhất, và an toàn — vLLM mang phiên bản Triton của riêng nó và không có gì khai báo nó là một yêu cầu:

```sh
python -m pip uninstall -y causal_conv1d
```

<a id="4-the-route-without-vllm"></a>

## 4. Đường không dùng vLLM

Trên một image DTK 26.04, cài các wheel DAS lên trên PyTorch của chính image và chạy runtime captured-graph. Không vLLM, không build C++ và không chuyển đổi GGUF.

```sh
PI="-i https://pypi.tuna.tsinghua.edu.cn/simple"
DAS=https://download.sourcefind.cn:65024/directlink/4

pip install $PI "numpy==1.26.4"
pip install $PI "transformers>=5.20" scipy soundfile tinytag loguru \
    "py3langid>=0.3,<0.4" "safetensors>=0.8" pyyaml pytest

curl -ksLO "$DAS/triton/DAS1.8/triton-3.3.0+das.opt1.dtk2604.torch290-cp311-cp311-manylinux_2_28_x86_64.whl"
curl -ksLO "$DAS/flash_attn/DAS1.8/flash_attn-2.8.3+das.opt1.dtk2604.torch290-cp311-cp311-manylinux_2_28_x86_64.whl"
pip install --no-deps ./triton-*.whl ./flash_attn-*.whl

pip install $PI "flash-linear-attention>=0.6"
pip install $PI --no-deps compressed-tensors

pip install $PI --force-reinstall --no-deps "numpy==1.26.4"
```

Bốn dòng trong số đó là chịu lực và mỗi dòng được giải thích dưới [Khắc phục sự cố](#12-troubleshooting): việc ghim numpy, mọi `--no-deps`, `pytest`, và lần kiểm tra lại cuối cùng rằng không có gì kéo numpy lên 2.x.

`causal_conv1d` không có wheel cp311 cho dòng DTK này, và bản build mã nguồn của nó thất bại ở một đầu dò phiên bản đọc `HIP version` từ `hipcc --version`, điều mà bộ công cụ này không in — đầu dò trả về `None` và `None < Version("6.0")` gây lỗi. Một phương án dự phòng sáu dòng tới `torch.version.hip` trong `setup.py` của nó sửa được điều đó:

```python
import torch as _torch
if _torch.version.hip and "HIP version" not in raw_output:
    major_minor = ".".join(_torch.version.hip.split(".")[:2])
    return "torch.version.hip " + _torch.version.hip, parse(major_minor)
```

```sh
export ROCM_HOME=/opt/dtk ROCM_PATH=/opt/dtk HIP_PATH=/opt/dtk
export PATH=/opt/dtk/bin:$PATH
export PYTORCH_ROCM_ARCH=gfx936 CAUSAL_CONV1D_FORCE_BUILD=TRUE MAX_JOBS=16
pip install --no-build-isolation --no-deps .
```

Mười phút, các cảnh báo dự phòng về không, và giai đoạn nhạc tăng 11% trên một bài hát 240 giây. `mamba_ssm` có đầu dò giống hệt và build theo cùng cách. Lưu ý điều này ngược với đường vLLM, nơi cùng gói đó phải bị gỡ bỏ: bản build mã nguồn nhắm tới kiến trúc thật của card, wheel đã phát hành thì không.

<a id="5-this-package-and-the-weights"></a>

## 5. Gói này và các trọng số

Cài từ thư mục mã nguồn không kèm phụ thuộc, rồi thêm các phụ thuộc Python thuần; `--no-deps` ngăn pip thay thế stack DTK:

```sh
python -m pip install --no-deps --no-build-isolation -e .
python -m pip install pyyaml soundfile tinytag loguru "transformers>=5.20,<5.21" \
  "safetensors>=0.8" "py3langid>=0.3,<0.4" "flash-linear-attention>=0.6,<0.7" "compressed-tensors>=0.17"
```

Hai việc ghim phải đặt bằng tay trên đường vLLM: extra `pytorch` yêu cầu `torch>=2.14` trong khi vLLM này được build dựa trên 2.13, và `transformers` phải nằm trong cửa sổ 5.20.x mà `>=5.20` ở đây và `<5.21` ở đó để lại giữa chúng. Trên CPython 3.11, gói nằm dưới sàn `requires-python` và hoàn toàn không được cài bằng pip; hãy chạy nó từ một bản checkout thông qua `PYTHONPATH`. Phân tích cả 88 module dưới `acemusic/` bằng `ast.parse(feature_version=(3, 11))` không tìm thấy cú pháp chỉ có ở 3.12 nào, nên không gì ngoài việc kiểm tra siêu dữ liệu đứng chắn đường.

Các trọng số đến từ ModelScope. Tổ chức là chữ thường `acemusic`; cách viết GitHub `ACE-Music/` trả về `record not found` ở đó.

```sh
modelscope download --model acemusic/ACE-Music-V1-Flash --local_dir /path/to/models \
  --include 'lm/*' 'lm-int4/*' 'dit/*' 'decoder/*' 'config.json'
```

`lm/` là 3.66 GB, `dit/` 5.52 GB, `decoder/` 0.67 GB. `drafter/` không được dùng trên card này: xem [Những gì chúng tôi đã đo và loại bỏ](#what-we-measured-and-rejected).

<a id="6-check-the-stack"></a>

## 6. Kiểm tra stack

```sh
python -c "import torch; print(torch.__file__, torch.version.hip, torch.cuda.is_available())"
python -c "from vllm.platforms import current_platform; print(type(current_platform).__name__, current_platform.is_rocm())"
pip list --format=freeze | grep -E "torch2[0-9]{3}"
```

`torch.version.hip` không được là `None`, và mọi dòng của lệnh thứ ba phải nêu tên cùng một bản build PyTorch. Trên một card, nền tảng in `HcuPlatform`, với `is_rocm()` đúng và `is_cuda()` sai. Một nút đăng nhập không phải là sự thay thế: khi không có card nào gắn, nền tảng là `UnspecifiedPlatform`, `is_rocm()` sai, và ba trong bốn lỗi ở trên không bao giờ xuất hiện.

<a id="7-run"></a>

## 7. Chạy

```sh
export ACEMUSIC_PYTHON="$PWD/.venv/bin/python"
export HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1
export TORCH_ROCM_AOTRITON_ENABLE_EXPERIMENTAL=1
export FA_SO_PATH="$(ls .venv/lib/python3.*/site-packages/flash_attn_2_cuda*.so | head -1)"
```

Trên đường captured-graph, thêm hai cài đặt kernel mang phần lớn tốc độ của nó; các mặc định đi kèm được tinh chỉnh trên một RX 9060 XT (gfx1200) và sai ở đây:

```sh
export ACEMUSIC_NANOVLLM_WARPS=4
export ACEMUSIC_NANOVLLM_CHUNK=2048
```

Một bài hát duy nhất, và rồi dịch vụ thường trú — điều mà bất cứ thứ gì ngoài một lần chạy duy nhất nên dùng, vì nạp và giải phóng các mô hình tốn 78 s ở `--bits 4` và 190–320 s với `lm-int4`, phần lớn thời gian thực trên một bài hát ngắn:

```sh
python -m acemusic.generate --models /path/to/models \
  --backend pytorch --lm-backend vllm --bits 16 \
  --caption "Warm piano trio, slow, the feeling of a morning after rain" \
  --duration 240 --seed 100 --out /path/to/songs

acemusic service start --models /path/to/models --out /path/to/songs \
  --backend pytorch --lm-backend vllm
```

Dùng `--lm-backend nanovllm --bits 4` cho đường captured-graph; trên Linux dịch vụ ghim `vllm`, nên nó phải được yêu cầu rõ ràng. Thêm `--whole-song` khi không ai đang chờ nhịp đầu tiên — nó kết xuất một lần ở cuối thay vì phát trực tuyến các cửa sổ và rẻ hơn 8%, với cái giá là không có âm thanh cho tới khi bài hát hoàn thành ([mục 9](#streaming-costs-8)).

Các phép đo hiệu năng vLLM đã dùng một bản build sửa đổi nhận diện `ACEMUSIC_ATTENTION_BACKEND=TRITON_ATTN` và `ACEMUSIC_PAUSE_LM_FOR_CONDITION=1`. Bản phát hành bỏ qua cả hai biến. Trong bản build sửa đổi, việc tạm dừng mô hình ngôn ngữ trong khi mã hóa điều kiện DiT tránh được các NaN không liên tục trong bộ mã hóa prompt. Cả ba lần chạy đều hoàn thành không cần thử lại.

<a id="8-precision"></a>

## 8. Độ chính xác

| | Đường vLLM | Đường captured-graph |
| --- | --- | --- |
| bfloat16 (`lm/`) | **nhanh nhất**, RTF 0.404 | RTF 0.388 |
| INT4 (`lm-int4/`) | chậm hơn 50%, RTF 0.606 | **nhanh nhất**, RTF 0.290 |
| INT8 (`lm-int8/`) | không nạp được | chưa đo |
| INT4 đóng gói khi nạp (`--bits 4`) | — | RTF 0.304 |

Sự đảo ngược là một tính chất của kernel, không phải tính chất của card. Đường 4-bit của vLLM ở đây phân giải thành `TritonW4A16LinearKernel`: `RDNA3W4A16LinearKernel` yêu cầu gfx1100 và `RDNAHybridW4A16LinearKernel` yêu cầu một đích RDNA, nên một card lớp CDNA rơi xuống kernel Triton chung, kernel này không có autotune và hai nhánh kích thước khối mã hóa cứng — một cho RDNA 3.5, một cho MI300 (gfx942, 304 đơn vị tính toán). Không nhánh nào phù hợp với 80. Kernel 4-bit của runtime captured-graph được viết tay trong kho này và tinh chỉnh cho card, và ở đó 4 bit đáng giá +33%.

`lm-int4` và `--bits 4` khác nhau về sơ đồ cũng như tốc độ: `lm-int4` nhóm mỗi 32 cột đầu vào, không đối xứng với một điểm không và tìm kiếm phạm vi cắt của nó bằng MSE; `--bits 4` là G64, đối xứng, min/max. Chưa cái nào được so sánh về chất lượng bài hát trên card này, nên hãy ưu tiên `lm-int4` phía sau dịch vụ thường trú dựa trên lập luận từ sơ đồ, và `--bits 4` cho các lần chạy duy nhất nơi việc nạp 78 giây của nó quan trọng.

`lm-int8` hoàn toàn không nạp được trên đường vLLM. Checkpoint là `uint8b128` ở kích thước nhóm 32, và không kernel WNA16 nào trên stack này nhận nó: `TritonW4A16LinearKernel` chỉ chấp nhận `uint4b8` và `uint4`, và `ConchLinearKernel` chỉ chấp nhận các kích thước nhóm −1 và 128 — Marlin và Machete chỉ dành cho CUDA và vắng mặt ở đây. Engine thất bại trong `create_weights` với `ValueError: Failed to find a kernel that can implement the WNA16 linear layer`, và `acemusic profile` báo cáo hàng đó là một lỗi `lm_load` và bỏ qua phần còn lại của nhóm của nó. Lượng tử hóa lại ở kích thước nhóm 128 có lẽ sẽ thỏa mãn Conch, cái phản đối kích thước nhóm chứ không phải loại, nhưng khó có khả năng đáng công sức: 4 bit đã chậm hơn bfloat16 50% trên card này, nên các đường lượng tử hóa đang thua ở đây, không phải thắng.

<a id="9-speed"></a>

## 9. Tốc độ

[`acemusic profile`](PROFILE.md) với bốn bài hát tham chiếu của `suite-v3.json`, phát trực tuyến, mỗi lần một yêu cầu, các mô hình được nạp một lần, bản nhạc được viết trước — cùng phương pháp như bảng tốc độ trong [Kết quả](RESULTS.md). Hệ số thời gian thực là số giây tạo của mỗi bài hát chia cho số giây âm thanh của nó, trung vị của bốn bài. Chạy lại trên `acf7d68` (`main`, 2026-12-15), toàn bộ bảng dịch chuyển dưới 0.5%, nên không gì giữa commit đó và ảnh chụp các con số này được lấy trên đó chạm tới đường này. Cột ba bản vá là từ 2026-12-16, trên toàn bộ lựa chọn danh mục cung cấp trên card này — bốn bài hát, ba độ chính xác, cả hai chế độ âm thanh — thay vì một góc duy nhất các cột trước được lấy từ đó.

| | vLLM BF16, nguyên bản | vLLM BF16, hai bản vá | vLLM BF16, ba bản vá | Captured graph, `lm-int4` đã tinh chỉnh |
| --- | --- | --- | --- | --- |
| Hệ số thời gian thực, trung vị ↓ | 0.458 | 0.426 | **0.404** | 0.445 |
| Toàn bộ bài hát, trung vị | 86.4 s | 81.0 s | **76.9 s** | 81.7 s |
| Âm thanh đầu tiên, trung vị | 33.6 s | 29.9 s | **28.1 s** | 32.4 s |
| `plan` | 103.2 tok/s | 112.2 | **118.1** | khoảng 104 |
| `abc` | 104.6 tok/s | 113.0 | **120.4** | 100.6 |
| `music` | 79.4 tok/s | 84.7 | **88.2** | 81.5 |
| Tốc độ lô | 2.19× thời gian thực | 2.33× | **2.45×** | 2.23× |

vLLM nguyên bản và runtime captured-graph nằm trong vòng 3% của nhau, theo các hướng ngược nhau trên các giai đoạn khác nhau: vLLM dẫn đầu trên các giai đoạn văn bản và tụt lại trên `music`, nơi runtime captured-graph có một attention giải mã viết tay và AITER không khả dụng ở đây. Với ba bản vá kernel của [mục 11](#11-three-kernel-patches-worth-carrying), đường vLLM dẫn đầu trên mọi hàng. Hãy đọc hai cột đã vá so với nhau thay vì so với cột nguyên bản nếu bạn muốn đóng góp riêng của một bản vá: các bài hát là cùng bốn bài, nhưng độ dài được tạo của chúng không giống hệt nhau giữa các lần chạy, đó là lý do hệ số thời gian thực là hàng đáng tin cậy.

Các giai đoạn văn bản là 28% thời gian tạo trên card này so với 9% trên một M5 Max, và `abc` chậm hơn nó 4.9×; khoảng cách là hiệu quả kernel, không phải mô hình. Giải mã cũng chậm lại khi ngữ cảnh lớn lên: 109.5 tok/s trên một bài hát 30 giây, 79.8 trên một bài 240 giây, 78.1 trên một bài 300 giây, nơi nó gần như đã phẳng. **Hãy tinh chỉnh và so sánh ở độ dài bạn thực sự tạo** — các cài đặt kernel đáng giá +23% trên một bài hát 30 giây đáng giá +11% trên một bài 240 giây.

<a id="streaming-costs-8"></a>

### Phát trực tuyến tốn 8%

Mọi con số ở trên đều là phát trực tuyến. Cùng bốn bài hát được kết xuất một lần ở cuối, điều `--whole-song` làm, cho ra nhanh hơn trên cả bốn bài:

| BF16, ba bản vá | Phát trực tuyến | Toàn bộ bài hát |
| --- | --- | --- |
| Hệ số thời gian thực, trung vị ↓ | 0.404 | **0.374** |
| Toàn bộ bài hát, trung vị | 76.9 s | **71.3 s** |
| Âm thanh đầu tiên, trung vị | **28.1 s** | 71.3 s |
| `music` | 88.2 tok/s | **118.6** |
| DiT, bốn bài hát | 41.0 s | **9.5 s** |
| Bộ giải mã, bốn bài hát | 46.7 s | **31.1 s** |
| Tốc độ lô | 2.45× thời gian thực | **2.66×** |

Mỗi bài hát là −7.7%, −6.9%, −9.0% và −8.1%, cả bốn theo cùng một hướng, nên đây không phải độ phân tán giữa các lần chạy. Hai chi phí giải thích điều đó, và cả hai đều thấy được trong báo cáo: phát trực tuyến chạy DiT trên các cửa sổ chồng lấp ở 16 lần đánh giá hàm mỗi cửa sổ và do đó làm gấp bốn lần công việc DiT, và nó ngắt mô hình ngôn ngữ tại mỗi cửa sổ, điều tốn của `music` một phần tư tốc độ giải mã của nó. `lm-int4` cư xử theo cùng cách, 0.606 phát trực tuyến so với 0.585 toàn bộ.

Điều phát trực tuyến mua được là âm thanh đầu tiên ở 28 s thay vì 71 s. Đó là toàn bộ sự đánh đổi, và cũng đáng nói theo chiều ngược lại: **nếu không ai đang chờ nhịp đầu tiên, `--whole-song` rẻ hơn 8%.** Dịch vụ thường trú phát trực tuyến và không có công tắc cho điều này.

<a id="10-what-the-code-does-on-this-card"></a>

## 10. Mã làm gì trên card này

- `lm.py` đăng ký kiến trúc AMD bất cứ khi nào `current_platform.is_rocm()`, và lớp đó chỉ được định nghĩa ở nơi `vllm.models.qwen3_5.amd` tồn tại, một gói vLLM lần đầu gửi kèm trong 0.34. Trên một bản build 0.33, kiến trúc không thể phân giải. `rocm_architecture()` quay về kiến trúc native, cái chỉ cần `vllm.model_executor.models.qwen3_5` — hiện diện trong cây đó — và engine khởi động.
- `_rocm_attention_backend()` chỉ yêu cầu attention thống nhất của AITER ở nơi vLLM có thể nhập nó, bằng cách tìm `aiter/ops/triton/unified_attention`. **Đầu dò đó không đủ ở đây.** Trên stack này module hiện diện, nên đầu dò trả về `ROCM_AITER_UNIFIED_ATTN` và engine sau đó thất bại với `TypeError: unified_attention() got an unexpected keyword argument 'shuffled_kv_cache'`: backend AITER ROCm của vLLM truyền đối số đó vô điều kiện, và không bản build `aiter` nào cho PyTorch 2.13 trên chỉ mục này khai báo nó — những bản có khai báo được build cho 2.14 và 2.15 và phá vỡ quy tắc ghép cặp. Đầu dò bảo vệ chống lại việc module di chuyển; đây là chữ ký thay đổi, nên nó cũng phải nhìn vào chữ ký. **Cho tới khi nó làm vậy, các con số trên trang này được lấy với backend bị ép thành `TRITON_ATTN`**, điều không phải thứ mã đã gửi kèm có thể được yêu cầu. AITER là lý do chính vLLM đánh bại runtime captured-graph ở nơi khác, nên điều này tốn khoảng 2%.
- `acemusic profile` không thể chọn `lm-int4` trên đường captured-graph cho tới khi `device.py` học cách kiểm tra `checkpoint_bits()` theo cách nhánh vLLM của nó đã làm; không có điều đó nó lặng lẽ đo các trọng số đóng gói tại runtime thay vào đó.
- Phép đo hiệu năng không thể lấy mẫu bộ nhớ thiết bị trên nền tảng này, nên các báo cáo của nó không hiển thị đỉnh nào. Các trọng số dưới 10 GB so với 64, và bộ nhớ không bao giờ là một ràng buộc trong bất kỳ lần chạy nào.

<a id="11-three-kernel-patches-worth-carrying"></a>

## 11. Ba bản vá kernel đáng mang theo

Cả ba đều dành cho vLLM thay vì dự án này, cả ba đều được kiểm chứng so với kernel chưa vá trên các hình dạng thật, và cùng nhau chúng là điều cột "ba bản vá" ở trên có nghĩa. Mỗi bản được định tuyến thay vì thay thế: kernel nguyên bản vẫn chạy cho mọi hình dạng, độ chính xác và card mà bản vá không được đo trên đó.

**Kích thước khối W4A16.** Kernel Triton W4A16 chung lấy một hàng thang đo cho mỗi khối K, nên nó yêu cầu `BLOCK_K <= group_size`, và kích thước nhóm của checkpoint là 32. Do đó mọi lớp chạy `K/32` lần lặp nối tiếp, và thời gian theo K trong khi bỏ qua N: một lớp 16 KB và một lớp 16 MB đều tốn khoảng 50 us. Đánh chỉ mục nhóm theo mỗi phần tử k thay vì theo khối (`g_idx = offs_k // group_size`, các thang đo và điểm không được lấy dưới dạng `[BLOCK_K, BLOCK_N]`) loại bỏ ràng buộc; `BLOCK_K` khi đó có thể là 256, và `BLOCK_N` giảm xuống 16 để lấp đầy 80 đơn vị tính toán. Kiểm tra trên 144 cấu hình so với kernel gốc với không sai lệch nào: 1.8× trên kernel, **INT4 từ đầu tới cuối từ RTF 0.786 xuống 0.628**.

**GEMM cao-gầy.** rocBLAS chọn một kernel kém cho các hình dạng cao-gầy ở đây — di chuyển cùng 25.2 MB tốn 21.7 us dưới dạng `[2048, 6144]` và 52.3 us dưới dạng `[6144, 2048]`. Một GEMM Triton hai mươi dòng, được định tuyến bằng một bảng các hình dạng đo tại runtime và quay về rocBLAS cho mọi thứ còn lại, khôi phục nó: **BF16 từ đầu tới cuối từ RTF 0.458 xuống 0.426**, với đầu ra (280,896 hàng, đọc mỗi token) là đóng góp đơn lẻ lớn nhất.

Hai cái bẫy đáng lặp lại, vì mỗi cái tạo ra một đáp án sai trước. **Danh sách hình dạng phải đến từ engine, không phải từ checkpoint**: vLLM hợp nhất gate+up thành `[12288, 2048]` và q/k/v thành `[8192, 2048]`, nên các hình dạng `[*, 6144]` trong tiêu đề checkpoint không bao giờ chạy. Và **giải mã không phải một token mỗi bước** — `mtp_num_hidden_layers: 1` có nghĩa dự đoán đa token, nên một cổng trên `n == 1` loại trừ hầu hết các lần gọi thật.

Đừng bật đường GEMM gầy `wvSplitK` của vLLM ở đây. Bài kiểm tra `_ON_GFX9` của nó liệt kê gfx90a, gfx942 và gfx950 và loại trừ gfx936 có chủ ý: ép nó bật tạo ra một khẳng định phía thiết bị trong `skinny_gemms.hip` và rồi `HSA_STATUS_ERROR_EXCEPTION`.

**Lấy mẫu top-k/top-p.** Bộ lấy mẫu Triton đi qua toàn bộ từ vựng 280,896 mục trong một chương trình duy nhất cho mỗi hàng: một lần để tìm giá trị lớn nhất, giá trị nhỏ nhất, số lượng hữu hạn và tập ngoại lai, và một lần nữa ở cuối để áp dụng mặt nạ. Một chương trình là 1 đơn vị tính toán trong 80. Chia hai lượt đó trên 32 chương trình — một lượt song song viết thống kê theo lát và thu thập các ngoại lai của lát đó, một chương trình nhỏ duy nhất kết hợp các thống kê và nén các ngoại lai thành một bộ đệm, và một lượt che mặt nạ song song — đưa kernel từ 595 us xuống 392 us, **1.52×**, và **BF16 từ đầu tới cuối từ RTF 0.426 xuống 0.404**. Tìm kiếm tam phân và phần top-p giữa chúng được để nguyên chính xác như chúng là: phần đó là sáu trăm dòng chi tiết phá vỡ hòa, nên tệp đã vá được tạo bằng phẫu thuật văn bản trên tệp nguyên bản tại các điểm neo đã biết thay vì chép lại. Nó định tuyến trên gfx936 với cả `k` và `p` được đặt và một lô 8 hoặc ít hơn; mọi thứ còn lại đi tới kernel nguyên bản không bị chạm.

Hai chi tiết của việc chia là chịu lực, và mỗi chi tiết tạo ra một đáp án sai trước khi tạo ra một đáp án đúng. **Dung lượng ngoại lai theo lát phải bao phủ lát.** 280,896 trên 32 lát là 8,778, và một dung lượng 8,192 lặng lẽ loại bỏ phần tràn trong việc thu thập trong khi việc nén vẫn tiến theo số lượng thật từ các thống kê — nên nó viết qua cuối bộ đệm, và trên một đầu vào đối kháng ở lô 1 nó làm lỗi thiết bị. **Và bước hàng của bộ đệm đã nén phải là kích thước từ vựng**, vì phần giữa nguyên văn đọc `BUFFER + pid * VOCAB_SIZE`; bước theo các lát × dung lượng đồng ý với điều đó chỉ trên hàng 0, và mọi hàng trên nó đọc từ độ lệch sai. So với kernel nguyên bản trên 120 tổ hợp — sáu hình dạng logit, bốn kích thước lô, năm cặp `(k, p)` — kernel đã sửa khớp trên cả 120; trước khi sửa nó khác trên 75, mỗi cái trong số đó ở lô 2 trở lên. Làm tròn dung lượng lên lũy thừa hai tiếp theo, 16,384, đáng giá thêm 0.15% bằng cách biến một phép nhân địa chỉ trở lại thành một phép dịch, và tốn 8 MB.

Hồ sơ bước giải mã sau hai bản vá đầu đặt GEMM ở 46.5% thời gian GPU, các kernel elementwise và sao chép ở 27.4%, lấy mẫu ở 9.8%, và attention cộng quy tắc delta có cổng chỉ ở 4.5%. 9.8% đó là nơi bản vá bộ lấy mẫu đến từ, và nó lấy lại khoảng một phần ba của nó. Khối elementwise không được hợp nhất vì xương sống ROCm tạo lớp con và ghi đè xương sống `@support_torch_compile`, nên TorchInductor không bao giờ chạy — mục khoảng trống tiếp theo, và nó cần một thay đổi mô hình thay vì một cờ.

<a id="12-troubleshooting"></a>

## 12. Khắc phục sự cố

- **`pip install` không có `--no-deps` lặng lẽ vô hiệu hóa card.** pip quyết định một PyTorch `+dtk`/`+das` không thỏa mãn `torch>=X` và cài một bản build PyPI với runtime `nvidia-*` lên trên nó. Không có gì gây lỗi và `torch.cuda.is_available()` trở thành `False`. Gói đang được cài không phải tín hiệu — DAS cũng build `torchvision` của riêng nó — đoạn phiên bản cục bộ mới là tín hiệu. Kiểm tra `torch.__file__`, `torch.version.hip` và `torch.cuda.is_available()`; để khôi phục, gỡ bỏ mọi `torch*`, `triton` và `nvidia-*` và cài lại các wheel DTK với `--no-deps`.
- **Một wheel được build dựa trên PyTorch sai thất bại không ở gần nơi cài đặt.** `flash_attn-2.8.4+dtk2610.torch2141` cài sạch sẽ, qua `pip check` và nhập trên một nút đăng nhập, rồi thất bại trên một thiết bị thật với `undefined symbol: _ZN3c104cuda19CUDAErrorLogCaptureC1Ev`. Kiểm tra bằng `pip list --format=freeze | grep -E "torch2[0-9]{3}"` sau khi cài bất cứ thứ gì.
- **`HSACOError: ... No such file or directory: '/tmp/tmpXXXX.amdgcn'`.** Không phải một vấn đề `/tmp` — Triton quay về từ `aillvm` sang `llvm`. Hãy build shim trong [mục 3](#the-aillvm-shim).
- **`TypeError: unified_attention() got an unexpected keyword argument 'shuffled_kv_cache'`.** Phiên bản AITER đã cài thiếu một đối số vLLM yêu cầu. Dùng `--lm-backend nanovllm` để bỏ qua vLLM (mục 7 và 10).
- **`ValueError: Failed to find a kernel that can implement the WNA16 linear layer`** trong khi nạp `lm-int8`. Không kernel WNA16 nào trên stack này nhận `uint8b128` ở kích thước nhóm 32; xem [mục 8](#8-precision). Dùng `lm/` hoặc `lm-int4/`.
- **`hipErrorNoBinaryForGpu` từ `causal_conv1d`.** Wheel đã phát hành nhắm tới một `gfx936` trần và card là `gfx936:sramecc+:xnack-`. Gỡ cài đặt gói trên đường vLLM; build nó từ mã nguồn trên đường captured-graph.
- **`TypeError: 'NoneType' object is not callable` trong `lm_plugin.py`.** `is_musa` hiện diện nhưng là `None` trên nền tảng này; bảo vệ bằng `callable()`.
- **numpy phải ở lại 1.x trên DTK 26.04.** PyTorch đó gây lỗi `RuntimeError: Numpy is not available` trên bất kỳ lần gọi `.numpy()` nào với numpy 2 đã cài. Ghim 1.26.4 và kiểm tra lại sau mỗi lần cài.
- **`RuntimeError: No matching libraries found for flash_attn_2_cuda*.so`** với `flash_attn` đã cài. SDPA của PyTorch đó định vị `.so` của chính nó bằng `dladdr` và tìm kiếm thư mục site-packages chứa nó, thư mục này là của image thay vì của môi trường ảo. Đặt `FA_SO_PATH` thành tệp đó.
- **`ModuleNotFoundError: No module named 'pytest'`.** Ba module của `flash_attn` DAS nhập pytest ở cấp cao nhất.
- **`AttributeError: 'Func' object has no attribute '__name__'`** trong khi nạp DiT, trên Transformers 5.27 trở lên, nơi `causal_conv1d_fn` phân giải thành một đối tượng `Func` từ thư viện kernels. Các bản phát hành hiện tại mang một phương án dự phòng tới tên lớp; các bản checkout cũ hơn cần nó. Không liên quan gì tới card này.
- **Bài hát đầu tiên chậm.** Lần chạy đầu tiên biên dịch các kernel Triton cho card này — lần prefill đầu tiên nhất mất 69 giây cho 60 token. Mọi con số trên trang này đều từ một bộ nhớ đệm ấm, và trộn các lần chạy lạnh và ấm tạo ra điều vô nghĩa.

<a id="what-we-measured-and-rejected"></a>

## Những gì chúng tôi đã đo và loại bỏ

Mỗi thứ bị loại bỏ dựa trên một phép đo thay vì bị bỏ dở.

**Giải mã suy đoán DSpark, giai đoạn nhạc.** Chấp nhận là 0.18 — xác suất top-1 của đích trung bình 0.167, và 95% khối lượng cần 75 token — điều cho ra 1.22 token mỗi vòng so với một khối 8. Đó là một tính chất của phân phối, không phải của card. Riêng chi phí của drafter đã vượt quá điều vòng có thể trả lại.

**DSpark, các giai đoạn văn bản.** Chấp nhận trên `abc` là một thế giới khác: xác suất top-1 trung vị của đích là 1.000, drafter đồng ý 79.7% thời gian, và một vòng đáng giá 4.65 token. Nó vẫn thua 4.5×, vì đầu Markov đọc một bảng 280,845 × 256 — 144 MiB — cho mỗi vị trí trong khối.

**Lượng tử hóa đầu ra trên đường captured-graph.** Đầu là 1.07 GiB bfloat16 đọc mỗi token, nên bốn bit lẽ ra đáng giá khoảng 1.5×. Đo được, nó là 1.14× trên `abc` và 1.03× trên `music`, và lật 10.2% lựa chọn top-1 trên `music`. Sự thiếu hụt tự nó là manh mối dẫn tới công việc W4A16 ở trên.

**Nối tiếp mô hình ngôn ngữ và phía âm thanh (`--staged`).** Sự tranh chấp là thật — 115.8 tok/s với card cho riêng nó so với 88.2 trong khi DiT và bộ giải mã chia sẻ nó — nhưng nối tiếp tốn nhiều hơn điều nó trả lại: 129.1 s nối tiếp so với 69.8 s phát trực tuyến trên một bài hát 240 giây. `--staged` giữ mục đích thật của nó, điều là vừa trên một card không thể chứa cả hai cùng lúc. `--whole-song` đạt cùng tốc độ giải mã không tranh chấp bằng một đường rẻ hơn — nó trì hoãn DiT tới cuối thay vì xen kẽ nó, và một lượt trên bài hát đã hoàn thành tốn 9.5 s so với 41 s các cửa sổ chồng lấp — đó là lý do nó thắng ở nơi `--staged` thua.

**AITER, một khi nó được mở khóa.** Hai thay đổi một dòng làm nó nạp, và nó đo được chậm hơn `TRITON_ATTN` 2% ở đây.

**`causal_conv1d` tự build, trên đường vLLM.** Đáng giá 11% trên đường captured-graph và không gì đo được trên đường này: lần chạy kiểm soát với nó đã cài và lần chạy kiểm soát không có nó khác nhau ít hơn độ phân tán giữa các lần chạy.

<a id="reproducing-this"></a>

## Tái tạo điều này

Một card, các bộ nhớ đệm ấm, và cấu hình trong [Chạy](#7-run). `acemusic profile -o report.json` trên card của riêng bạn tạo ra một báo cáo cùng hình dạng, và `acemusic profile --show latest --compare ID` đặt hai báo cáo trong số chúng cạnh nhau.

Chỉ đọc một hệ số thời gian thực so với một hệ số khác được tính theo cùng cách. Số giây tạo chia cho số giây âm thanh, và tổng các đồng hồ thực của giai đoạn chia cho số giây âm thanh, khác nhau 3–4% trên cùng một lần chạy — rộng hơn một số khác biệt trên trang này. Mọi con số ở đây đều là con số đầu tiên trong hai con số đó.
