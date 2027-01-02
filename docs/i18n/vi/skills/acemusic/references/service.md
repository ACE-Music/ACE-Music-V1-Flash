<a id="models-and-the-resident-service"></a>

# Mô hình và dịch vụ thường trú

[English](../../../../../../skills/acemusic/references/service.md) · [简体中文](../../../../zh/skills/acemusic/references/service.md) · [日本語](../../../../ja/skills/acemusic/references/service.md) · [한국어](../../../../ko/skills/acemusic/references/service.md) · Tiếng Việt

Hãy dùng hướng dẫn này khi chọn trọng số, thay đổi độ chính xác hoặc backend, khởi động hoặc dừng dịch vụ, hoặc chẩn đoán việc khởi động. Tệp thực thi gốc chạy một dịch vụ Rust cho HTTP, hàng đợi, trạng thái tác vụ, thư viện và giám sát tiến trình. Python giữ việc thực thi mô hình, siêu tham số và các điểm kiểm tra tính toán. Hãy cài tệp thực thi gốc riêng; gói Python chứa mã suy luận và không có phụ thuộc build Rust. Apple silicon mặc định dùng MLX; các backend suy luận vẫn không đổi.

<a id="start-with-a-specific-model-set"></a>

## Bắt đầu với một bộ mô hình cụ thể

Đối với bản cài gốc, hãy chạy `acemusic setup` để chuẩn bị môi trường Python của nó. Các nhà phát triển mã nguồn có thể kích hoạt môi trường suy luận của họ hoặc chọn Python của nó một cách rõ ràng. Chỉ cài skill của agent thì không cài tệp thực thi, các phụ thuộc hay trọng số.

Tệp thực thi `acemusic` đã cài cung cấp dịch vụ Rust. Hãy đặt `ACEMUSIC_PYTHON` thành trình thông dịch của môi trường suy luận hiện có khi khởi động một dịch vụ. Nếu không, một runtime do uv quản lý đã được xác minh sẽ được ưu tiên hơn các môi trường shell. Các bản cài wheel trước đây và các bản checkout mã nguồn giữ nguyên cách phát hiện trình thông dịch của chúng; một bản cài độc lập tự động chuẩn bị môi trường được quản lý của nó trước khi khởi động một dịch vụ cục bộ. Việc thiết lập tái sử dụng uv 0.13.12 hoặc mới hơn khi khả dụng, nếu không thì cài một bản sao riêng, rồi cài Python 3.13 được quản lý và các phụ thuộc trong `uv.lock`. Trình thông dịch đã chọn phải import được `acemusic`. Việc thiết lập không bao giờ tải mô hình. Xem [thiết lập desktop và môi trường](../../../docs/desktop.md) để biết các thư mục, nền tảng được hỗ trợ và cách khắc phục sự cố.

```sh
acemusic service start --models /path/to/models --out /path/to/songs --backend mlx --bits 4
```

Lệnh này khởi động dịch vụ ở nền và trả về sau khi các mô hình đã sẵn sàng.
Tiếp tục trong cùng terminal:

```sh
acemusic ps --json
acemusic run "Warm instrumental piano" --duration 30 -o piano.flac --json
```

`ps` là chỉ đọc và không khởi động dịch vụ. Các lệnh như `run`, `list` và `show` gọi dịch vụ và có thể khởi động nó khi nó vắng mặt, ngay cả khi yêu cầu cụ thể đó chỉ đọc thư viện. Một dịch vụ được khởi động thủ công cung cấp các mô hình cho mọi client của nó; `run` không có cờ chọn mô hình.

| Thư mục dưới `--models` | Nội dung |
| --- | --- |
| `lm/` | Mô hình ngôn ngữ, tokenizer, `loop/config.json` và `loop/weights.safetensors` |
| `drafter/` | Trọng số và cấu hình mô hình nháp DSpark tương thích |
| `dit/` | Trọng số DiT, cấu hình và tokenizer văn bản |
| `decoder/` | Trọng số và cấu hình bộ giải mã âm thanh |
| `gguf/` | Các mô hình đã chuyển đổi chỉ cho backend C++ |

Hãy chọn các thư mục thành phần tương thích một cách độc lập với MLX hoặc PyTorch/vLLM:

```sh
acemusic service start \
  --models /path/to/models \
  --target /path/to/lm \
  --drafter /path/to/drafter \
  --dit /path/to/dit \
  --decoder /path/to/decoder \
  --backend mlx --bits 8
```

Các đường dẫn này phải chứa trọng số tương thích với mô hình ngôn ngữ dạng vòng lặp, từ vựng token và pipeline âm thanh của dự án này. Một checkpoint mô hình ngôn ngữ tùy ý sẽ không hoạt động. Không có sổ đăng ký tên mô hình; [`acemusic download`](#downloading-the-models) tải các trọng số đã công bố.

<a id="backend-and-precision"></a>

## Backend và độ chính xác

| Lựa chọn | Nó kiểm soát điều gì | Giới hạn quan trọng |
| --- | --- | --- |
| `--backend mlx` | DiT và bộ giải mã MLX; LM mặc định dùng MLX | Apple silicon; dùng DSpark khi trọng số của nó khả dụng |
| `--backend pytorch --lm-backend vllm` | Âm thanh PyTorch và mô hình ngôn ngữ vLLM | Cài các phụ thuộc cho GPU/nền tảng thực tế; chọn tham gia bằng `acemusic setup --with-drafter` hoặc truyền `--drafter PATH` |
| `--backend pytorch --audio-device mps --lm-backend mlx` | Âm thanh PyTorch trên Mac, mô hình ngôn ngữ MLX | Cả hai framework dùng bộ nhớ của cùng một máy |
| `--backend pytorch --lm-backend transformers` | Âm thanh PyTorch và mô hình ngôn ngữ trong Transformers gốc | Đường cơ sở di động trên bất kỳ thiết bị nào Transformers hỗ trợ (`--lm-device cuda`, `mps` hoặc `cpu`); chỉ BF16, không có mô hình nháp, một yêu cầu tại một thời điểm |
| `--lm-backend nanovllm` | Âm thanh PyTorch và backbone Qwen3.5 viết tay với đồ thị giải mã đã chụp | GPU AMD dưới ROCm, nơi nó là lựa chọn nhanh nhất: 1.2x llama.cpp ở cùng độ rộng trọng số và 2x đường cơ sở di động; một chuỗi, không có mô hình nháp; `--bits` chọn độ rộng đã đóng gói, `--lm-device` và các công tắc `ACEMUSIC_NANOVLLM_*` được áp dụng |
| `--backend cpp` | LM, DiT và bộ giải mã C++ | Cài [gói C++](../../../acemusic/backend/README.md#run-the-c-backend) tương ứng và chuẩn bị trọng số GGUF trước |
| `--backend pytorch --lm-backend cpp` | DiT và bộ giải mã PyTorch, `acemusic-lm` cho các token nhạc | Cài `acemusic-lm` và chuyển đổi các tệp GGUF (mặc định `lm-Q4_K_M.gguf` 4-bit, cộng `drafter.gguf` cho suy đoán); phía âm thanh giữ các trọng số PyTorch đã phát hành, nên cần cả hai bộ |
| `--bits 4`, `8`, `16` | Độ chính xác mô hình ngôn ngữ và drafter MLX | Mặc định 4; không lượng tử hóa DiT hay bộ giải mã. Một mô hình ngôn ngữ đã được MLX lượng tử hóa (`src/tools/quantize_lm_mlx.py`) tải ở độ rộng nó được ghi, và một `--bits` khác sẽ bị từ chối |
| `--bits 4`, `8`, `16` với C++ | `lm-Q4_K_M.gguf`, `lm-Q8_0.gguf`, `lm.gguf` | Mặc định 4; dự phòng về tệp đã chuyển đổi nhỏ nhất đã cài, vì mô hình ngôn ngữ dùng chung card với các mô hình âm thanh |
| `--bits 4`, `8`, `16` với vLLM | `lm-int4`, `lm-int8`, `lm` | vLLM không lượng tử hóa khi tải: một độ rộng chọn thư mục. Nếu không đặt, cấu hình khởi chạy sẽ chọn. FP8 và MXFP8 được chọn bằng `--precision` hoặc `--target` |
| `--bits` với đường cơ sở Transformers | Không đặt hoặc 16 được chấp nhận | Đường cơ sở chạy checkpoint BF16; lượng tử hóa là một tùy chọn MLX |
| `--bits` với runtime nanovllm | 4, 8, 16 | Đóng gói các lớp tuyến tính cho bước giải mã: mặc định 4, nhanh nhất và nhỏ nhất, dịch chuyển các logit theo cosine 0.992 so với BF16; 8 dịch chuyển chúng 0.9998 và chậm hơn một phần ba; 16 giữ BF16 |
| `--draft-text N`, `--draft-music N` | Các đề xuất mỗi vòng từ mô hình nháp, cho văn bản (kế hoạch và bản nhạc) và token nhạc | 0 đến 8; 0 tắt các đề xuất cho giai đoạn đó. Với cả hai giá trị ở 0, MLX và C++ bỏ qua việc tải mô hình nháp. Các mặc định là của chính backend; hãy đo của bạn |
| `--staged` | Hoàn tất và gỡ tải LM trước khi tải các mô hình âm thanh | Giảm bộ nhớ mô hình đồng thời; âm thanh bắt đầu sau mọi token, và tính đồng thời bị tắt |

C++ tải trọng số suy luận từ `MODELS/gguf/`. Các ghi đè `--target`, `--dit` và `--decoder` của nó không thay thế các đường dẫn GGUF đó; các thư mục gốc cũng cung cấp siêu dữ liệu tokenizer/cấu hình. Để biết hướng dẫn build, kết quả đo được và phạm vi nền tảng, xem [hướng dẫn backend](https://github.com/ACE-Music/ACE-Music-V1-Flash/blob/main/acemusic/backend/README.md) của kho lưu trữ. Đừng coi một đối số được hỗ trợ là bằng chứng rằng một thiết bị đã được kiểm tra.

Các tùy chọn nâng cao bao gồm `--ar-python`, `--audio-python`, `--lm-device`, `--kv-cache-memory-bytes` và `--gpu-memory-utilization`. `acemusic service start --help` và [tham chiếu lệnh](cli.md#service-start) được tạo tự động hiển thị mọi tùy chọn. `ACEMUSIC_PYTHON` chọn trình thông dịch của bộ thực thi mô hình; `--ar-python` và `--audio-python` chọn các trình thông dịch model-worker của nó.

<a id="downloading-the-models"></a>

## Tải xuống các mô hình

`acemusic download` tải các thư mục mà cấu hình của máy tính này tải vào thư mục mô hình và lưu thư mục đó làm thư mục sẽ dùng. Nó không cần môi trường Python.

```sh
acemusic download --dry-run            # what would be fetched, and how much is missing
acemusic download                      # into the saved models folder, or the default one
acemusic download --models /path/to/models --source modelscope --precision int4
```

| Điều được chọn | Cách chọn |
| --- | --- |
| Các thư mục | Với GPU NVIDIA: mô hình ngôn ngữ ở độ chính xác của cấu hình khởi chạy (`lm`, `lm-int8` hoặc `lm-int4`; một độ chính xác kho lưu trữ không có sẽ được thay thế như dịch vụ thay thế nó), `dit` và `decoder`. Trên Apple silicon: mô hình ngôn ngữ MLX đã lượng tử hóa trước, `lm-mlx-4bit` (`lm-mlx-8bit` với `--precision int8`; `lm` với `--precision bf16`, hoặc khi kho lưu trữ không có thư mục như vậy), rồi `drafter`, `dit` và `decoder`. Trên GPU AMD: `lm`, `dit` và `decoder` — bản build vLLM ROCm đọc `lm` trên Linux, và runtime đồ thị đã chụp tự đóng gói nó thành 4 bit trên Windows. `--precision` yêu cầu một mô hình ngôn ngữ khác. |
| Hub | `--source huggingface`, `modelscope`, hoặc `auto` (mặc định): Hugging Face khi nó phản hồi tốt, nếu không thì ModelScope hoặc hf-mirror.com. Một lần tải xuống dừng lại hoặc bò chậm sẽ tiếp tục từ một trong số chúng khác. `ACEMUSIC_DOWNLOAD_SOURCE=auto\|official\|mirror`, hoặc `POST /api/downloads`, quyết định việc có dùng mirror hay không, cho cả engine và gói. `HF_ENDPOINT` và `MODELSCOPE_DOMAIN` nêu tên các hub khác. |
| Kho lưu trữ | `ACE-Music/ACE-Music-V1-Flash` trên Hugging Face và `ACEMusic/ACE-Music-V1-Flash` trên ModelScope; `ACEMUSIC_MODEL_REPOSITORY` nêu tên một kho khác. |
| Token | `HF_TOKEN`, hoặc token một lần đăng nhập Hugging Face đã lưu; `MODELSCOPE_API_TOKEN`. Một kho lưu trữ riêng tư từ chối yêu cầu không có token. |
| Thư mục | `--models`, nếu không thì thư mục mô hình đã lưu, nếu không thì `$XDG_DATA_HOME/acemusic/models` (mặc định `~/.local/share/acemusic/models`). |

Một tệp được ghi dưới dạng `NAME.part` và đổi tên một khi kích thước của nó và, đối với các tệp lớn, SHA-256 của nó khớp với những gì hub liệt kê. Một lần tải xuống bị gián đoạn tiếp tục từ những gì đã đến khi lệnh được chạy lại; một tệp đã ở đó với kích thước được liệt kê sẽ không được tải lại. Lệnh dừng trước khi tải xuống khi đĩa có ít dung lượng trống hơn mức vẫn cần. Một kết nối không mang lại gì trong 45 giây sẽ bị bỏ và mở lại; sau bốn lần thử liên tiếp không có dữ liệu, lệnh dừng với những gì đã đến được giữ lại. Các lần tải xuống đi qua proxy được nêu tên bởi `HTTPS_PROXY`, nếu không, trên Windows, proxy được đặt trong cài đặt hệ thống. `--json` in `models`, `source`, `repository`, `folders`, `bytes`, `remaining_bytes` và `downloaded`.

<a id="launch-configuration-chosen-for-the-gpu"></a>

## Cấu hình khởi chạy được chọn cho GPU

Trên một máy tính có GPU NVIDIA, dịch vụ chọn độ chính xác mô hình ngôn ngữ, việc tạo dạng phát trực tuyến hoặc theo giai đoạn và các công tắc bộ nhớ từ bộ nhớ của GPU khi nó khởi động; trên Apple silicon, nó chọn phát trực tuyến hoặc theo giai đoạn từ chip. `acemusic hardware` hiển thị những gì đã tìm thấy và những gì được khuyến nghị, mà không khởi động bất cứ thứ gì (`--json` cho cùng nội dung dưới dạng dữ liệu); `GET /api/launch` trên một dịch vụ đang chạy cộng thêm những gì lần khởi chạy đó đã áp dụng. Các dòng đầu tiên của nhật ký dịch vụ nói điều tương tự.

Với nhiều card NVIDIA, card được lên kế hoạch được liệt kê trước, giữ số GPU gốc của nó. Việc lựa chọn tự động ưu tiên tổng bộ nhớ lớn nhất khi mọi card đều có UUID; các trường hợp hòa và driver cũ hơn giữ thứ tự gốc. Để chọn một card, hãy đặt `CUDA_VISIBLE_DEVICES` trước khi khởi động ứng dụng. Chỉ số đầu tiên, UUID GPU hoặc tiền tố UUID GPU duy nhất quyết định kế hoạch. Một bộ chọn trống hoặc không hợp lệ cho ra không khuyến nghị NVIDIA nào. Các bộ chọn instance MIG và UUID trên các driver không báo cáo UUID giữ thứ tự thiết bị trước đó. Dịch vụ không thay thế mặt nạ của bạn hay viết lại các lựa chọn thủ công đã lưu; hãy chuyển lại sang cấu hình tự động để dùng một khuyến nghị mới.

| Bộ nhớ GPU | Mô hình ngôn ngữ | Việc tạo | Các công tắc | Biết từ |
| --- | --- | --- | --- | --- |
| 4 GB | INT4 | staged | low VRAM, tách từ vựng, bộ giải mã float16 | ước tính |
| 6 GB | INT4 | staged | như trên | RTX 3080 với bộ nhớ bị chiếm |
| 8 GB | INT4; FP8 trên RTX 40, MXFP8 trên RTX 50 | streamed | như trên | RTX 3080 với bộ nhớ bị chiếm (INT4) |
| 10 GB | INT8 | streamed | như trên | RTX 3080 |
| 12 GB | INT8 | streamed | low VRAM, bộ giải mã float16 | ước tính |
| 16 đến 20 GB | INT8 | streamed | không có | ước tính |
| 24 GB trở lên | BF16 | streamed | không có | ước tính |

Độ chính xác được tra trong thư mục mô hình: `lm` (BF16), `lm-int8`, `lm-int4`, `lm-fp8`, `lm-mxfp8`. Khi cái được chọn chưa được cài, cái gần nhất không cần nhiều bộ nhớ hơn sẽ được tải, rồi `lm`, và nhật ký nói vậy. FP8 và MXFP8 được chọn từ tên GPU; chưa có gì kiểm tra rằng vLLM đã cài chạy được chúng. Hãy chạy `acemusic setup --with-drafter` để chuẩn bị drafter vLLM tùy chọn. Dùng `--models DIR` để chọn một bản cài hiện có. Nếu LM hoặc drafter còn thiếu, việc thiết lập tải các checkpoint cần thiết qua trình tải mô hình. Dùng `acemusic download` cho các mô hình âm thanh trên một máy mới. Một khi môi trường Python và cả hai checkpoint nguồn đều hiện diện, việc thiết lập có thể chuẩn bị bộ nhớ đệm ngoại tuyến. Lần khởi động dịch vụ tự động tiếp theo dùng nó với LM tương ứng. Một `--drafter PATH` rõ ràng ghi đè bộ nhớ đệm.

Khi một lần khởi động thất bại vì thiếu bộ nhớ hoặc trong driver đồ họa, dịch vụ tự bắt đầu lại: không có drafter, rồi theo giai đoạn với các công tắc bộ nhớ của một card 6 GB, rồi với một mô hình ngôn ngữ nhẹ hơn đã được cài. `readiness` vẫn là `warming` trong lúc đó, và `service start` chờ và in nguyên nhân. Những gì đã hoạt động được dùng ở lần khởi động tiếp theo cho tới khi driver, các tùy chọn, các lựa chọn đã lưu hoặc phiên bản thay đổi, hoặc nhiều bộ nhớ đồ họa hơn được giải phóng. `GET /api/info` báo cáo nó dưới dạng `smaller`; `POST /api/launch` `{"recommended": true}` thử lại cấu hình được khuyến nghị.

Trên Apple silicon, chỉ phát trực tuyến hoặc theo giai đoạn được chọn, từ tên chip. Độ rộng đến từ `--bits` hoặc công tắc độ chính xác trên trang. MLX tải `lm-mlx-4bit` hoặc `lm-mlx-8bit` cho độ rộng đó khi nó đã được cài (được ghi bởi `src/tools/quantize_lm_mlx.py`), và nếu không thì lượng tử hóa `lm` khi tải nó; một `--target` được tải nguyên trạng. Các công tắc bộ nhớ thuộc về runtime NVIDIA.

| Chip | Việc tạo | Biết từ |
| --- | --- | --- |
| M-series Max và Ultra | streamed | M5 Max (các số đo tham chiếu đi kèm); các chip còn lại là ước tính |
| Mọi chip M-series khác | staged | M2; các chip còn lại là ước tính |

Phát trực tuyến cần DiT và bộ giải mã âm thanh hoàn tất một cửa sổ trước khi cửa sổ trước đã phát xong, 20.48 s âm thanh mới mỗi lần. Trên một M2, trong lúc mô hình ngôn ngữ viết, một cửa sổ 768 khung mất 41 đến 68 s trong DiT và 18 đến 33 s trong bộ giải mã, và âm thanh đầu tiên sẵn sàng sau 71 s. Theo giai đoạn, mô hình ngôn ngữ tự viết toàn bộ bài hát và rời đi trước khi các mô hình âm thanh tải. Bản thân cấu hình theo giai đoạn chưa được đo thời gian trên một M2.

Mỗi cài đặt đi theo, theo thứ tự này: một cờ của lần khởi chạy này (`--precision bf16|int8|int4|fp8|mxfp8`, `--target`, `--staged`, `--kv-cache-memory-bytes`, `--gpu-memory-utilization`), một biến môi trường bạn đặt (`ACEMUSIC_LOW_VRAM`, `ACEMUSIC_SPLIT_VOCAB`, `ACEMUSIC_DECODER_HALF`, `ACEMUSIC_AUDIO_VRAM_GIB`; bất kỳ giá trị nào, kể cả `0`, đều được giữ), lựa chọn thủ công đã lưu, khuyến nghị. Không có gì được chọn với `--commands`, cho một backend khác với backend thông thường của máy tính (MLX trên Apple silicon; ở nơi khác vLLM với các mô hình âm thanh PyTorch, và không với `--bits`), hoặc trên một máy tính không có GPU NVIDIA, Apple silicon hay GPU AMD. Một GPU AMD trên ROCm được khởi chạy dưới dạng `--backend pytorch` với mô hình ngôn ngữ dịch vụ ghim cho nó: `--lm-backend vllm` trên Linux, từ wheel vLLM ROCm, và `--lm-backend nanovllm` trên Windows, nơi các trọng số đã phát hành chạy trong PyTorch được đóng gói thành 4 bit khi chúng tải (không build C++ và không chuyển đổi GGUF). Cả hai runtime vẫn chạy trên nền tảng còn lại. DiT và bộ giải mã ở lại trên bản build ROCm của PyTorch. Trên Linux, `acemusic setup` cài môi trường đó; trên Windows, nó dừng trên một card AMD: hãy chuẩn bị môi trường bằng tay ([Cài đặt](../../../docs/INSTALL.md#amd-gpu-on-windows)) và trỏ `ACEMUSIC_PYTHON` tới nó.

Để giữ các lựa chọn của riêng bạn, hãy thêm một đối tượng `launch` vào `settings.json`:

```json
{"launch": {"mode": "manual", "precision": "int4", "staged": true, "split_vocab": false}}
```

`mode` là `auto` (mặc định), `manual` (các trường cho sẵn thay thế các trường của khuyến nghị; các trường còn lại vẫn được khuyến nghị) hoặc `off` (dịch vụ khởi động như trước đây, với các mặc định của riêng nó). Các trường là `precision`, `staged`, `low_vram`, `split_vocab`, `decoder_half`, `audio_vram_gib`, `kv_cache_memory_bytes` và `gpu_memory_utilization`; trên Apple silicon chỉ `staged` được dùng. `ACEMUSIC_AUTO_CONFIG=0` tắt lựa chọn cho một lần khởi chạy. `ACEMUSIC_SIMULATE_VRAM_GIB=8` hiển thị và áp dụng lựa chọn cho một GPU kích thước đó; nó không giới hạn những gì các mô hình cấp phát.

<a id="service-address-and-lifecycle"></a>

## Địa chỉ và vòng đời dịch vụ

Các kết nối tới `localhost`, `127.0.0.1` và `::1` tự động bỏ qua các proxy HTTP của shell; không cần thiết lập `NO_PROXY`. Các kết nối dịch vụ từ xa vẫn dùng proxy đã cấu hình.

Máy chủ gắn vào loopback. `--port` thay đổi cổng của nó; `ACEMUSIC_HOST` cho các client biết nơi kết nối. Nó không phơi bày máy chủ trên một giao diện mạng.

Không có `--port` và `ACEMUSIC_HOST`, dịch vụ lấy cổng 23765, hoặc cổng trống tiếp theo tối đa 23784 khi một chương trình khác giữ nó, và ghi địa chỉ của nó vào `service.json` bên cạnh `settings.json`. Các client đọc tệp đó, nên `acemusic run`, `acemusic ps` và ứng dụng desktop tới được dịch vụ bất kể nó trở thành cổng nào; `acemusic ps` in địa chỉ. Một cổng được nêu tên được lấy nguyên như vậy: khi nó đang được dùng, lần khởi động thất bại và nói vậy, và một client được một chương trình khác trả lời ở đó báo cáo cổng của chương trình đó thay vì phản hồi của nó. `GET /api/identity` trả lời `{"service": "acemusic", "version": ...}`; đó là cách một client phân biệt dịch vụ này với một chương trình khác.

```sh
# Start in the background
acemusic service start --models /path/to/models --port 8776

# Use this address for subsequent commands in this shell
export ACEMUSIC_HOST=http://127.0.0.1:8776
acemusic ps --json
acemusic run "Instrumental jazz trio" -o jazz.flac --json
```

- Đóng một client để lại dịch vụ và các mô hình đã tải của nó thường trú. Ctrl-C trong lúc `run` dừng bài hát của client đó và thoát với 130.
- `acemusic stop ID` dừng một bài hát và giữ âm thanh đã hoàn tất. Nó không tắt dịch vụ hay giải phóng mọi bộ nhớ mô hình.
- `pause` và `stop` kiểm soát một dịch vụ hiện có từ một terminal hoặc script khác; cả hai đều không khởi động một dịch vụ còn thiếu. `resume` có thể khởi động lại dịch vụ để tiếp tục một bài hát đã lưu.
- `acemusic service stop` tắt dịch vụ được chọn bởi `ACEMUSIC_HOST` và giải phóng các mô hình của nó. Nó hoạt động cho các dịch vụ tiền cảnh và dịch vụ nền được khởi động tự động. Nó gửi yêu cầu tắt trực tiếp, không chờ mô hình sẵn sàng, và chờ cho tới khi cổng dịch vụ từ chối kết nối; việc tắt không bao giờ khởi động một dịch vụ còn thiếu. `--json` trả về `{"running":false,"host":"…"}` khi thành công, kể cả khi cổng đã từ chối kết nối. Hết thời gian mạng và lỗi phân giải địa chỉ được báo cáo là lỗi, không bao giờ là tắt thành công. `--quiet` ẩn tiến độ, giữ lại kết quả và lỗi.
- Trang web cũng dừng dịch vụ: **Cài đặt**, rồi **Dừng dịch vụ**. Nó gửi cùng yêu cầu tắt và rồi hiển thị rằng dịch vụ đã dừng. Client desktop có **Thoát hoàn toàn** trong menu biểu tượng của nó.
- Sau khi việc tắt được chấp nhận, CLI thăm dò tối đa khoảng 45 giây. Nếu dịch vụ vẫn tiếp tục trả lời, lệnh thoát với 1 và báo cáo hết thời gian. Ctrl-C trong lúc chờ thoát với 130; nó không hủy yêu cầu tắt. Việc dọn dẹp hiện có của executor chờ tối đa 30 giây trước khi kết thúc các tiến trình thuộc sở hữu còn lại.
- Ctrl-C trong terminal `serve` đóng dịch vụ tiền cảnh. Proxy web `--upstream-port` bị giới hạn không chuyển tiếp việc tắt.
- Để thay đổi các mô hình/backend khởi động, hãy hoàn tất hoặc dừng các bài hát đang hoạt động, tắt dịch vụ đó, rồi khởi động nó với các đối số mới. Khởi động một máy chủ khác trên cùng cổng không cấu hình lại máy chủ cũ.
- Nhiều cổng nghĩa là các dịch vụ riêng biệt và có thể trùng lặp bộ nhớ mô hình. Hãy ưu tiên một dịch vụ khi thay đổi một cài đặt trên một máy Mac.
- Một `ACEMUSIC_HOST` không cục bộ được liên hệ mà không tự động khởi động một dịch vụ từ xa. Truy cập một dịch vụ loopback từ xa thường dùng một đường hầm; chỉ đặt biến này không cấu hình một đường hầm.

Web/API có thể tải lại độ chính xác LM MLX và lưu các thư mục mô hình/âm thanh. Đây là các thao tác riêng biệt với việc khởi động `serve`; xem [HTTP API](http-api.md#service). Các ghi đè thành phần khởi động rõ ràng vẫn còn liên quan sau một lần khởi động lại do cài đặt.

<a id="settings-and-files"></a>

## Cài đặt và tệp

Thứ tự ưu tiên thư mục là các đối số `service start` / `serve` rõ ràng, cài đặt đã lưu, rồi các mặc định. Các cờ khởi động áp dụng cho lần gọi đó; chúng không tự động được lưu làm mặc định tương lai. Các cờ độ chính xác và backend cũng không được lưu trong `settings.json`.

| Tệp hoặc vị trí | Mục đích |
| --- | --- |
| `$XDG_CONFIG_HOME/acemusic/settings.json` | Các vị trí mô hình, âm thanh và SheetSage2 đã lưu; `XDG_CONFIG_HOME` mặc định là `~/.config` |
| `$XDG_CONFIG_HOME/acemusic/service.log` | stdout/stderr của dịch vụ được khởi động tự động |
| `AUDIO_DIR/logs/` | Chẩn đoán worker, bao gồm lỗi tải LM/âm thanh |
| `AUDIO_DIR/versions/ID/session.json`, `song.json`, `events.jsonl` | Siêu dữ liệu tác vụ do Rust sở hữu, các trường bài hát và sự kiện có thứ tự |
| `AUDIO_DIR/versions/library.json`, `prompts.json` | Các định dạng tệp thư viện và prompt gốc |
| `AUDIO_DIR/versions/` | Âm thanh thô, các điểm kiểm tra tính toán mô hình và phương tiện; các tệp cũ vẫn đọc được |
| `AUDIO_DIR/service.lock`, `engine.lock` | Ngăn hai dịch vụ hoặc bộ thực thi mô hình sở hữu một thư mục đầu ra |
| `models/`, `outputs/` của bản checkout | Các mặc định khi chạy bản checkout mã nguồn |
| `$XDG_DATA_HOME/acemusic/models/`, `outputs/` | Các mặc định cài gói; `XDG_DATA_HOME` mặc định là `~/.local/share` |

<a id="diagnose-a-failure"></a>

## Chẩn đoán một lỗi

| Quan sát | Kiểm tra hoặc hành động tiếp theo |
| --- | --- |
| Không tìm thấy `acemusic` | Cài chương trình gốc hoặc build `target/release/acemusic`; chỉ cài Python/skill không cung cấp nó |
| `ps` báo cáo `running: false` | Không có dịch vụ nào trả lời; điều này có thể bình thường trước yêu cầu đầu tiên |
| `readiness: warming` | Chờ dịch vụ đó; kiểm tra nhật ký của nó nếu việc tải ngừng tiến triển |
| Dịch vụ thoát trước khi khởi động | Đọc `service.log`; kiểm tra các import phụ thuộc, đường dẫn mô hình và cổng có bị chiếm hay không |
| `readiness: failed` | Đọc `failure.cause` trong `acemusic ps --json`; các cấu hình nhẹ hơn đã được thử. Rồi đọc nhật ký dịch vụ và worker trước khi thử lại |
| Worker bị giết / hết bộ nhớ | Kiểm tra các dịch vụ thường trú khác; dừng các dịch vụ thuộc sở hữu không cần thiết, giảm độ chính xác LM, hoặc cân nhắc chế độ theo giai đoạn |
| Kết quả khác với cùng seed | Ghi lại trọng số mô hình, backend, độ chính xác, lấy mẫu và tính đồng thời; một mình seed không đảm bảo âm thanh giống hệt |
| SheetSage2 không khả dụng | `acemusic sheetsage2` kiểm tra việc thiết lập; việc chép có môi trường và nhu cầu bộ nhớ riêng của nó |

Đừng khởi động lại mô hình nhiều lần sau cùng một lỗi. Hãy giữ lại lỗi và sửa nguyên nhân đã xác định trước.

<a id="recovery-and-compatibility"></a>

## Phục hồi và tương thích

Dịch vụ đọc các header `state.npz` gốc theo trang và thêm siêu dữ liệu `session.json` bên cạnh chúng. `song.json`, `events.jsonl`, âm thanh và các tệp mô hình hiện có được giữ nguyên. Nó tiếp tục dùng `library.json` và `prompts.json`. Các ảnh chụp mô hình mới là `compute-ATTEMPT.npz`; các phiên bản trước chương trình `acemusic` không mở được các bài hát dịch vụ này đã tiếp tục, nên hãy giữ một bản sao của thư mục bài hát nếu bạn có thể quay lại.

Khởi động lại không gửi lại các công việc cũ trong hàng đợi. Lịch sử đọc trạng thái đã lưu; lần truy cập đầu tiên khôi phục một phiên đang chạy đã lưu thành đã tạm dừng, theo quy tắc Session.restore gốc. Các tệp tính toán còn thiếu và độ dài âm thanh không khớp tạo ra lỗi; dịch vụ không cắt ngắn âm thanh để che giấu sự không khớp. Việc tiếp tục dùng ảnh chụp tính toán hợp lệ cuối cùng.

Trong lúc vận hành, một bộ thực thi mô hình bị ngắt kết nối làm dịch vụ không khả dụng và đánh dấu các công việc đang hoạt động của nó là thất bại; khởi động lại là thủ công. Việc tắt dịch vụ thông thường yêu cầu tạm dừng, chờ tối đa 30 giây rồi dọn dẹp cây tiến trình thuộc sở hữu. Unix dùng một nhóm tiến trình chuyên dụng, Windows dùng một Job Object; các dịch vụ không liên quan không bị nhắm tới. Một khóa thư mục ngăn việc sở hữu đồng thời một thư viện bài hát.

<a id="background-and-foreground-operation"></a>

## Vận hành nền và tiền cảnh

`acemusic service start` luôn khởi chạy ở nền. Nó hiển thị tiến độ tải
trên stderr, chờ `readiness: "ready"`, rồi trả lại terminal.
Một terminal tương tác hiển thị một cây mô hình trực tiếp với một đường dẫn gốc mô hình, các thời gian
tải/khởi động làm nóng riêng biệt, và một tổng khởi động cuối cùng. Mô hình thiết bị, OS/kiến trúc, kiểm kê GPU
và tổng bộ nhớ GPU/bộ nhớ GPU khả dụng xuất hiện phía trên cây. Bộ nhớ được lấy mẫu
lúc khởi động. Apple Silicon được gắn nhãn `Unified memory`; giá trị khả dụng của nó là một
ước tính từ các trang OS trống, không hoạt động và suy đoán, không phải đảm bảo
cấp phát Metal. Thông tin thiết bị còn thiếu là `Unavailable`.

Thời gian khởi động làm nóng được tích lũy bên trong các yêu cầu khởi động riêng của mỗi worker, loại trừ
việc tải mô hình và chờ điều phối viên. Nó bao gồm tính toán yêu cầu và I/O tệp.
LM và DSpark chạy suy luận suy đoán cùng nhau, nên drafter được gắn nhãn `shared
with LM`. DiT bao gồm điều kiện văn bản và khử nhiễu; bộ giải mã bao gồm mọi lần gọi giải mã
khởi động làm nóng. Công việc đồng thời nghĩa là các thời gian này không cần cộng thành thời gian thực.
Các trình tải gốc tải các thành phần cùng nhau báo cáo rõ ràng một thời lượng kết hợp.
Các đường dẫn trình tải và sự kiện chi tiết vẫn ở trong `service.log`.

Đầu ra được chuyển hướng nhận một cây cuối cùng dạng thuần. `NO_COLOR` tắt màu; `TERM=dumb`
tắt cập nhật con trỏ. `--quiet` ẩn tiến độ; `--json` giữ tiến độ trên stderr.

`--json` trả về `{"running":true,"readiness":"ready","host":"…"}`. Một dịch vụ hiện có
được tái sử dụng; một lần khởi động làm nóng hiện có được chờ. Các tùy chọn mô hình/thư mục rõ ràng
phải khớp cấu hình đang chạy. Một sự không khớp hoặc một tùy chọn một dịch vụ cũ hơn
không thể xác nhận là một lỗi: hãy dừng dịch vụ, rồi khởi động với các tùy chọn mong muốn.
Các tùy chọn áp dụng cho lần khởi chạy này và không được lưu làm mặc định.

`--port` chọn một dịch vụ loopback cục bộ cho lệnh khởi động này. Các lệnh sau
phải dùng `ACEMUSIC_HOST` tương ứng; ví dụ, sau khi khởi động trên 8776,
hãy dùng `ACEMUSIC_HOST=http://127.0.0.1:8776 acemusic service stop`. Không có `--port`,
biến môi trường máy chủ thông thường và cổng mặc định được áp dụng. Một client không thể khởi động
một dịch vụ còn thiếu trên một máy khác.

Ctrl-C trong lúc chờ `service start` thoát client với 130; dịch vụ tách rời
tiếp tục tải/chạy. Để hủy cả dịch vụ đó, hãy dùng `service stop`.
Các lần khởi động cục bộ đồng thời dùng chung một khóa khởi chạy và tái sử dụng cùng dịch vụ.

`acemusic serve` vẫn là điểm vào tiền cảnh: nó giữ terminal và
ghi nhật ký ở đó; Ctrl-C đóng dịch vụ và các tiến trình mô hình của nó. Tùy chọn proxy
`--upstream-port` của nó dành riêng cho điểm vào tiền cảnh này. Cả hai chế độ
dùng cùng triển khai dịch vụ và có thể được đóng bằng `service stop`.
