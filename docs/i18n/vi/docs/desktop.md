<a id="desktop-client-and-python-environment"></a>

# Ứng dụng máy tính và môi trường Python

[English](../../../desktop.md) · [简体中文](../../zh/docs/desktop.md) · [日本語](../../ja/docs/desktop.md) · [한국어](../../ko/docs/desktop.md) · Tiếng Việt

ACE Music giữ ứng dụng máy tính, CLI, dịch vụ và mã suy luận của nó trong một kho mã. Ứng dụng Tauri 2 mở trang web hiện có từ dịch vụ Rust cục bộ. Trang, HTTP API, hàng đợi, trạng thái bài hát và tham số mô hình được dùng chung với người dùng trình duyệt và CLI.

Trang này nói về cài đặt, môi trường Python và dựng ứng dụng. Cách dùng ứng dụng được mô tả trong [hướng dẫn ứng dụng](APP.md).

<a id="first-launch"></a>

## Lần khởi động đầu tiên

Cài ứng dụng máy tính gốc hoặc CLI được dựng cho nền tảng của bạn. Ứng dụng máy tính kiểm tra trước xem có dịch vụ cục bộ nào đang chạy không. Nếu có, nó kết nối mà không cài môi trường hay nạp một bộ mô hình khác.

Lần đầu tiên, ứng dụng máy tính hiện các bước thiết lập của nó trước khi khởi động bất cứ thứ gì:

1. **Máy tính này**: card đồ họa, bộ nhớ của nó và bộ nhớ hệ thống, tìm được mà không cần Python.
2. **Cách các mô hình sẽ chạy**: cấu hình được chọn cho card (độ chính xác mô hình ngôn ngữ, phát trực tuyến hay theo giai đoạn, các công tắc bộ nhớ), kèm ghi chú khi nó chưa từng chạy trên card cỡ đó. Trên Apple silicon, lựa chọn duy nhất là phát trực tuyến hay theo giai đoạn. "Tự chọn" mở các lựa chọn; lựa chọn đã đổi được lưu thành của riêng bạn và "Quay lại khuyến nghị" sẽ bỏ nó.
3. **Tệp mô hình**: thư mục chứa `lm` (hoặc `lm-int8`, `lm-int4`, `lm-fp8`, `lm-mxfp8`), `dit` và `decoder`; trên Apple silicon là `lm-mlx-4bit` (hoặc `lm`), `drafter`, `dit` và `decoder`. Trang nói nó tìm thấy gì ở đó và, khi độ chính xác đã chọn chưa được cài, độ chính xác nào sẽ được nạp thay thế. **Tải các mô hình** ở cùng bước đó lấy về những gì cấu hình đã chọn nạp, từ [nguồn trả lời tốt nhất](INSTALL.md#download-sources), vào thư mục đó (hoặc thư mục mặc định khi chưa chọn thư mục nào); nó hiện kích thước khi biết và cho bạn dừng rồi tiếp tục. Một kho mã riêng tư sẽ hỏi mã truy cập, mã này được dùng cho việc tải và không được lưu.

Thiết lập cho bạn cài nhiều mô hình cùng lúc. ACE-Step 1.5 mặc định dùng LM 4B, DiT 4B XL SFT và VAE chính thức. ScragVAE là tùy chọn. SheetSage2 + MERT chép lại các bài hát tham chiếu. Mỗi thẻ liên kết tới giấy phép trọng số của nó.

Nếu một lần tải cứ đứng ở 0% trên macOS, hãy kiểm tra cài đặt **Proxy** của mạng đang hoạt động. Khởi động từ Finder thường không có biến proxy của shell. Trong trường hợp đó, việc tải mô hình dùng proxy hệ thống đã bật cho giao thức của đích đến. Với Hugging Face, hãy kiểm tra **Proxy web an toàn (HTTPS)** và thử lại. Kết nối dịch vụ cục bộ vẫn đi thẳng.

Nếu các mô hình nằm trong **Tải xuống**, **Tài liệu** hoặc **Màn hình nền**, macOS hỏi một lần xem ACE Music có được mở thư mục đó không, và hỏi lại sau một lần cập nhật. Dịch vụ chờ câu trả lời; sau vài giây màn hình tải sẽ nói vậy. Bấm **Cho phép**, hoặc bật thư mục đó trong **Cài đặt hệ thống → Quyền riêng tư & Bảo mật → Tệp và thư mục**.

**Tệp mô hình** là một trang: các mô hình gốc được khuyến nghị ở trên và một thư viện ở dưới, với các mô hình audio.cpp và [các mô hình sd.cpp](SDCPP.md) vẽ [hình bìa](APP.md#artwork) và làm [đoạn video](APP.md#video-clips-made-by-a-model). Lọc nó theo công dụng của mô hình (bài hát, viết lời, giọng nói, rãnh tách, đổi giọng, hình bìa, tạo video và hơn nữa), rồi theo khả năng, ngôn ngữ, kích thước, giấy phép, trạng thái hoặc đã tải hay chưa, hoặc tìm kiếm trong đó. Sắp xếp theo lựa chọn của chúng tôi, mức phổ biến, ngày phát hành hoặc kích thước. Mức phổ biến là số lượt thích trên Hugging Face của mô hình gốc, hoặc sao GitHub, tính tới ngày hiện dưới danh sách. Chọn một biến thể trên thẻ, chẳng hạn Flash Q4 hoặc Q8. Một số gói yêu cầu quyền truy cập từ nhà phát hành. Thẻ ghi **Chỉ tải xuống** có thể lưu tệp cục bộ nhưng không thể bắt đầu một phiên trong trình soạn.

Ứng dụng máy tính gồm sẵn danh mục mô hình để bạn duyệt ngoại tuyến. Thiết lập thêm engine audio.cpp đã ghim vào kế hoạch tải một lần, khi bạn chọn một mô hình dùng nó. Mô hình gốc và gói chỉ tải xuống bỏ qua nó. Thiết lập kiểm chứng tổng kiểm của engine trước khi cài và dùng lại bản dựng đã cài qua các lần cập nhật ứng dụng với cùng engine. Bạn có thể chuyển giữa các bản dựng đã cài tương thích trong cài đặt nâng cao.

Các mô hình ảnh sd.cpp là tùy chọn và hoạt động theo cùng cách: Thiết lập thêm engine stable-diffusion.cpp được khuyến nghị vào kế hoạch một lần, kiểm tra nó và mọi tệp mô hình, và chỉ giữ một lần các tệp mà nhiều mô hình dùng chung, trong `sd.cpp/` ở thư mục mô hình của bạn. Chúng chạy bên cạnh bất kỳ mô hình nhạc nào. Trên máy mà engine không có bản dựng, Thiết lập sẽ nói vậy và chúng không thể được chọn. Các phiên bản engine khác được cài và chọn trong Cài đặt.

Các mô hình [viết lời](APP.md#the-model-that-writes) cũng là tùy chọn. Thiết lập thêm một llama.cpp đã ghim vào kế hoạch một lần, kiểm tra nó và mọi tệp, và giữ các mô hình trong `llama.cpp/` ở thư mục mô hình của bạn.

Khi cài mới, chọn một bộ tạo audio.cpp sẽ thay lựa chọn Flash ban đầu. Chọn lại Flash để cài cả hai. Các lựa chọn vẫn được đánh dấu khi bạn đổi bộ lọc. Dùng **Bắt đầu với** để chọn mô hình nào nạp trước. Thiết lập lưu các gói và công thức tạo trong `audio.cpp/` ở thư mục mô hình của bạn.

Trong trình soạn, chuyển giữa **Bài hát**, **Giọng nói** và **Âm thanh** phía trên trình biên tập. Bạn có thể viết bản nháp trước khi chọn mô hình. Chọn một mô hình đã cài và xác nhận khởi động lại dịch vụ, hoặc mở Thiết lập để thêm một mô hình. Thư viện và trình phát vẫn dùng chung. Các điều khiển giọng, tốc độ, tông và độ dài phụ thuộc vào mô hình đã chọn.

Trang giữ mô tả, lời và seed của bạn. Một mô hình đã ghim trên dòng lệnh vẫn bị khóa.

"Bắt đầu" lưu các lựa chọn vào `settings.json` (`models`, `launch`, `onboarded`) và khởi động dịch vụ với chúng; dịch vụ áp dụng chúng như mô tả trong [hướng dẫn dịch vụ](../../../../skills/acemusic/references/service.md#launch-configuration-chosen-for-the-gpu). Các lần khởi động sau đi thẳng tới dịch vụ. Bước thứ tư, **Bắt đầu**, hiện việc thiết lập môi trường và khởi động dịch vụ kèm thời gian đã dùng và nhật ký.

Sau đó, cùng các lựa chọn ấy được đổi từ **Cài đặt** ở trên cùng trang nhạc, trong ứng dụng máy tính cũng như trong trình duyệt: cách các mô hình chạy cùng thư mục mô hình và âm thanh, lưu cùng nhau; dịch vụ khởi động lại với chúng. **Thiết lập…** trong menu ứng dụng mở lại các bước; áp dụng chúng sẽ dừng dịch vụ đang chạy và khởi động nó với lựa chọn mới. Các bước thiết lập và menu ứng dụng theo ngôn ngữ hệ thống; menu ngôn ngữ ở góc trên bên phải của các bước thiết lập đổi cả hai và được ghi nhớ. Trang nhạc mở bằng ngôn ngữ đã chọn ở đó, và menu ngôn ngữ riêng của nó chỉ đổi trang.

Khi một dịch vụ cục bộ cần khởi động, chương trình gốc chuẩn bị môi trường chạy Python của nó:

1. Tìm uv 0.13.12 hoặc mới hơn trên PATH hoặc trong `~/.local/bin`.
2. Nếu không có uv tương thích, cài uv 0.13.12 riêng tư bằng trình cài của Astral. Việc này giữ nguyên hồ sơ shell, PATH và các bản cài uv hiện có.
3. Dùng uv để cài Python 3.13 được quản lý và các phụ thuộc của nền tảng từ `uv.lock`.
4. Kiểm chứng việc nhập gói, đánh dấu môi trường sẵn sàng, rồi khởi động dịch vụ.

Lần thiết lập đầu tiên tải Python và các phụ thuộc. Các lần khởi động sau dùng lại môi trường đã kiểm chứng. Một lần thiết lập thất bại hiện đầu ra lệnh gốc và có thể thử lại. Hai ứng dụng cùng chuẩn bị một môi trường chạy dùng chung một khóa cài đặt.

Nếu một lần cài đã xong nhưng dấu `ready` của nó chưa được lưu, thiết lập kiểm tra trình thông dịch hiện có trước: trình thực thi và các phụ thuộc cốt lõi của nó nhập được và các gói backend đã được cài. Một môi trường hoạt động được đánh dấu sẵn sàng và dùng lại mà không chạy uv. Một môi trường chưa đầy đủ được sửa bằng lần cài bình thường.

Bước 3 cài bộ phụ thuộc NVIDIA CUDA, trừ trên máy Linux mà GPU là card AMD: ở đó thiết lập cài CPython 3.14, bản dựng ROCm của vLLM mà [INSTALL.md](INSTALL.md) nêu tên (nó mang theo PyTorch ROCm và AITER của nó), rồi các gói đã khóa với `--inexact` để các bản dựng CUDA không thay thế chúng. Không cần ROCm hệ thống; worker mô hình ngôn ngữ trỏ AITER tới ROCm SDK bên trong wheel PyTorch. Trên Windows, một AMD Radeon vẫn dừng thiết lập trước khi bất cứ thứ gì được tải: không có bản dựng vLLM cho Windows và bản phân giải Windows đã khóa không mang PyTorch ROCm cũng không mang Python 3.14. Chuẩn bị môi trường đó một lần bằng tay ([GPU AMD trên Windows](INSTALL.md#amd-gpu-on-windows)), đặt `ACEMUSIC_PYTHON` tới trình thông dịch của nó, và cả hai ứng dụng bỏ qua thiết lập hoàn toàn và dùng nó: `service start` trao biến cho các tiến trình mô hình, và một chương trình máy tính khởi động từ shell đặt biến đó thừa hưởng cùng lựa chọn. Bản thân `acemusic setup` vẫn báo từ chối ở đó, vì nó chỉ chuẩn bị môi trường được quản lý.

Với GPU AMD trên Linux, thiết lập cũng dừng trước khi tải khi không trình biên dịch C nào dựng được một tệp C gồm `<stdlib.h>`: các kernel của mô hình ngôn ngữ là kernel Triton, và Triton biên dịch một trình khởi chạy C nhỏ bằng `CC`, gcc hoặc clang ở lần đầu một kernel chạy. `sudo apt install gcc` (Ubuntu, Debian) cung cấp cả trình biên dịch lẫn tiêu đề thư viện C.

Ứng dụng máy tính hiện đầu ra thiết lập cho tới khi dịch vụ khả dụng, rồi mở trang nhạc bình thường. Trang đó hiện việc nạp mô hình, làm nóng và cài đặt thư mục. Trọng số mô hình không được tải bởi việc thiết lập môi trường; các bước thiết lập và `acemusic download` lấy chúng về. Driver GPU, đủ bộ nhớ và một hệ điều hành được hỗ trợ vẫn là cần thiết.

| Thiết lập tự động | Phụ thuộc |
| --- | --- |
| macOS Apple silicon | Extra MLX |
| Windows x64 với GPU NVIDIA | Extra vLLM, nguồn gói Windows Python 3.13/CUDA 13 |
| Linux x64 với GPU NVIDIA | Extra PyTorch và vLLM |
| Linux x64 với GPU AMD | CPython 3.14, wheel vLLM ROCm (với PyTorch ROCm của nó), rồi các gói đã khóa với `--inexact`; mô hình ngôn ngữ chạy trên `--lm-backend vllm` |
| Windows x64 với GPU AMD | từ chối có chủ ý: chuẩn bị môi trường ROCm và đặt `ACEMUSIC_PYTHON` ([GPU AMD trên Windows](INSTALL.md#amd-gpu-on-windows)); mô hình ngôn ngữ khi đó chạy trên `--lm-backend nanovllm` |

Với ROCm trên Windows, MLX/PyTorch hỗn hợp, hoặc C++, hãy theo [hướng dẫn backend](../../../../acemusic/backend/README.md) và đặt rõ `ACEMUSIC_PYTHON`. Thiết lập tự động giữ nguyên các phiên bản phụ thuộc hiện có và lựa chọn backend mặc định; nó không chuyển đổi trọng số hay chọn mô hình mới. Các bộ chuyển MIDI/MusicXML tùy chọn và SheetSage2 vẫn cần lần cài đã ghi tài liệu của chúng.

<a id="terminal-use"></a>

## Dùng trong terminal

Trình cài ứng dụng máy tính gồm tệp thực thi `acemusic` bên cạnh chương trình máy tính. Nó cũng có thể được cài độc lập bằng `install.sh` hoặc `install.ps1`. Cài ứng dụng máy tính không sửa PATH của shell; hãy gọi tệp thực thi đi kèm bằng đường dẫn đầy đủ của nó, thêm thư mục của nó vào PATH, hoặc cài kho lưu trữ CLI độc lập.

```sh
acemusic setup                         # prepare dependencies; no models are loaded
acemusic setup --json                  # {"ready": true, "python": "..."}
acemusic service start --models /path/to/models
acemusic run "Warm jazz piano" -o piano.flac
acemusic service stop
```

`src/tools/setup_runtime.sh` và `src/tools/setup_runtime.ps1` gọi cùng lệnh thiết lập. Đặt `ACEMUSIC_BIN` khi tệp thực thi không nằm trên PATH. `ps`, các ví dụ đi kèm, tắt dịch vụ, và kết nối tới một dịch vụ đã chạy không chạy thiết lập.

GUI và CLI dùng chung một dịch vụ, mặc định trên cổng 23765; khi chương trình khác giữ cổng đó, cổng trống tiếp theo tới 23784 sẽ được lấy, và cả hai tìm thấy nó qua địa chỉ dịch vụ ghi vào `service.json` bên cạnh `settings.json`. `ACEMUSIC_HOST` chọn một địa chỉ dịch vụ khác; ứng dụng máy tính chỉ chấp nhận một origin HTTP loopback. Kết nối CLI tới dịch vụ từ xa giữ nguyên hành vi hiện có của chúng. Một dịch vụ khởi động từ một trong hai ứng dụng giữ các mô hình giữa các yêu cầu; mỗi bài hát không cài lại phụ thuộc hay nạp lại mô hình đã sẵn sàng.

<a id="desktop-controls"></a>

## Điều khiển ứng dụng máy tính

- Đóng hoặc thu nhỏ cửa sổ sẽ đặt thú cưng máy tính hoặc trình phát mini vào chỗ của nó, như đã chọn trong Cài đặt → Chung (`minimized` trong `settings.json`: `pet`, `player` hoặc `none`). Ứng dụng và dịch vụ vẫn chạy. Đóng ở trang thiết lập, ứng dụng kết thúc, và dịch vụ cùng với nó khi ứng dụng này đã khởi động nó.
- Khi dịch vụ đã chạy đến từ một phiên bản khác, ví dụ một dịch vụ còn chạy từ trước một lần cập nhật, ứng dụng hỏi có khởi động lại nó bằng phiên bản của chính nó không. Nếu không, cửa sổ sẽ hiện trang của phiên bản trước. **Giữ lại** dùng dịch vụ đang chạy. Ứng dụng không hỏi khi `ACEMUSIC_HOST` nêu tên địa chỉ.
- Biểu tượng trong thanh menu hoặc khay hệ thống luôn ở đó. Menu của nó có **Mở ACE Music**, **Cài đặt…**, **Thú cưng máy tính**, **Trình phát mini**, **Kiểm tra cập nhật…** và **Thoát hoàn toàn**. Trên Windows và Linux, một cú bấm hiện cửa sổ.
- Cửa sổ nhỏ là một trang của dịch vụ (`/mini.html`) không có quyền gốc. Nó hỏi ứng dụng bằng cách mở một địa chỉ dưới `/__desktop/`, và nói chuyện với trang nhạc, nơi phát bài hát. Các thú cưng được vẽ trong `src/web/pets.js`; xác suất một con lấp lánh (`SHINY_ONE_IN`) và của mọi dáng vẻ (`LOOKS`) được đặt ở đó, số lần bốc (`PET_DRAWS`) trong `settings.rs`.
- **Đóng ứng dụng (giữ dịch vụ chạy)** đóng ứng dụng trong khi dịch vụ tách rời vẫn khả dụng cho CLI hoặc trình duyệt.
- **Thoát hoàn toàn** (menu của biểu tượng, menu ứng dụng, bấm chuột phải vào cửa sổ nhỏ, Cài đặt → Chung) kết thúc ứng dụng, dịch vụ và các mô hình. Trong lúc một bài hát đang được làm, nó hỏi trước. Một dịch vụ không trả lời sẽ bị kết thúc sau một lúc.
- **Kết nối lại dịch vụ** quay về màn hình thiết lập và kết nối hoặc khởi động lại.
- Tải âm thanh và bản nhạc dùng hộp thoại Lưu thành gốc. **Hiện tệp đã lưu gần nhất** cho thấy lần tải hoàn thành gần nhất. Lần tải thất bại giữ nguyên các tệp hiện có.
- Liên kết web bên ngoài mở trong trình duyệt hệ thống. Trang nhạc được phục vụ không nhận quyền thiết lập gốc.

<a id="updates"></a>

## Cập nhật

Ứng dụng kiểm tra bản phát hành mới hơn vài giây sau khi nó khởi động, mỗi ngày một lần trong lúc nó còn mở, và khi được yêu cầu: **Kiểm tra cập nhật…** trong menu ứng dụng và khay hệ thống, hoặc **Kiểm tra ngay** dưới Cài đặt → Cập nhật trên trang nhạc. Nó đọc `latest.json` từ bản phát hành GitHub mới nhất. Khi một phiên bản mới hơn được công bố, một hộp thoại đề nghị **Cài và khởi động lại**, **Bỏ qua phiên bản này** và **Để sau**. Cài đặt tải trình cài cho nền tảng này, kiểm chứng chữ ký của nó với khóa công khai trong `tauri.conf.json`, dừng dịch vụ mà ứng dụng này đã khởi động (một dịch vụ khởi động ở nơi khác vẫn chạy), cài và mở phiên bản mới, phiên bản này chuẩn bị môi trường Python của nó như mọi lần nâng cấp.

- **Kiểm tra phiên bản mới khi khởi động** (Cài đặt → Cập nhật, `check_updates` trong `settings.json`) tắt kiểm tra lúc khởi động; mục menu vẫn hoạt động.
- **Tải cập nhật tự động** (Cài đặt → Cập nhật trong ứng dụng máy tính, `auto_download_updates`; tắt trừ khi được bật) tải một bản phát hành mà lần kiểm tra tự động tìm thấy và kiểm chứng chữ ký của nó trong nền, rồi đề nghị **Khởi động lại và cài ngay** hoặc **Cài khi tôi thoát**. Trong lúc một bài hát đang được tạo hoặc chờ trong hàng đợi, hộp thoại nói vậy, vì cài đặt dừng dịch vụ; một bản phát hành để lại cho sau được cài khi ứng dụng thoát. Nếu bạn thoát và giữ dịch vụ của chính ứng dụng chạy, việc cài chờ một lần kiểm tra sau.
- Một phiên bản đã bỏ qua (`skipped_update`) không được đề nghị lại lúc khởi động; yêu cầu từ menu sẽ đề nghị nó.
- Yêu cầu là một GET ẩn danh của bản kê khai; không có gì về máy tính được gửi.
- Trong trình duyệt, trang nhạc hỏi dịch vụ một lần mỗi lần khởi động (`/api/update`) và liên kết tới trang phát hành. `acemusic update` làm điều tương tự trong terminal và in lệnh cài; dòng lệnh không tự thay thế chính nó.
- Trên Linux, AppImage tự cập nhật; các bản cài `.deb` và `.rpm` cập nhật qua công cụ gói của hệ thống, chúng hỏi mật khẩu quản trị viên.

<a id="test-an-update-locally"></a>

### Thử một bản cập nhật cục bộ

Dựng ứng dụng mới hơn (với `version` cao hơn trong `tauri.conf.json`, `Cargo.toml` của ứng dụng máy tính và `src/crates/acemusic/Cargo.toml`) bằng khóa ký, phục vụ trình cài và một bản kê khai của nó, và trỏ một ứng dụng gỡ lỗi cũ hơn vào đó:

```sh
export TAURI_SIGNING_PRIVATE_KEY="$(cat ~/.tauri/acemusic-updater.key)" TAURI_SIGNING_PRIVATE_KEY_PASSWORD=""
python src/tools/build_desktop.py --bundles app,dmg           # the newer version
mkdir -p /tmp/update && cp src/desktop/src-tauri/target/release/bundle/*/*.sig /tmp/update/
cp src/desktop/src-tauri/target/release/bundle/macos/*.app.tar.gz /tmp/update/
python src/tools/write_update_manifest.py --packages /tmp/update --tag v0.2.0 --repository local/test
# write_update_manifest.py points at GitHub; point the URLs at the local server instead:
sed -i '' 's#https://github.com/local/test/releases/download/v0.2.0/#http://127.0.0.1:8765/#' /tmp/update/latest.json
(cd /tmp/update && for f in *.app.tar.gz; do mv "$f" "${f// /.}"; done; python3 -m http.server 8765) &
# The older client, as a debug .app bundle (built before raising the version):
#   python src/tools/build_desktop.py --debug --bundles app
ACEMUSIC_UPDATE_URL=http://127.0.0.1:8765/latest.json \
  "src/desktop/src-tauri/target/debug/bundle/macos/ACE Music.app/Contents/MacOS/acemusic-desktop"
```

Bản dựng gỡ lỗi chấp nhận một bản kê khai `http://`; bản dựng phát hành yêu cầu HTTPS.

<a id="environment-locations-and-upgrades"></a>

## Vị trí môi trường và nâng cấp

| Nền tảng | Gốc môi trường chạy |
| --- | --- |
| macOS | `~/Library/Application Support/acemusic/runtime` |
| Windows | `%LOCALAPPDATA%/acemusic/runtime` |
| Linux | `$XDG_DATA_HOME/acemusic/runtime`, mặc định `~/.local/share/acemusic/runtime` |

Thiết lập có thể chọn một thư mục khác; cả hai ứng dụng khi đó dùng nó (`runtime` trong `settings.json`). `ACEMUSIC_RUNTIME_DIR` ghi đè cả hai. `ACEMUSIC_UV` chọn rõ một tệp thực thi uv hiện có; một giá trị không tương thích tạo ra lỗi.

Mỗi bản dựng gốc nhúng mã nguồn Python và tệp khóa tương ứng của nó. Hàm băm nội dung của chúng đặt tên thư mục môi trường. Nâng cấp một ứng dụng chuẩn bị một môi trường mới thay vì đổi gói bên dưới một tiến trình mô hình hiện có. Môi trường cũ ở lại trên đĩa; sau khi dừng các dịch vụ dùng chúng, nhà phát triển có thể xóa các thư mục bản sửa không dùng. Bài hát, mô hình và cài đặt dịch vụ giữ nguyên vị trí hiện có của chúng.

`ACEMUSIC_PYTHON` ghi đè rõ thiết lập được quản lý cho nhà phát triển. Nếu không, một môi trường được quản lý đã kiểm chứng được ưu tiên hơn một môi trường shell đã kích hoạt không liên quan. Các bản cài trước đây với Python bên cạnh tệp thực thi gốc, và các bản sao mã nguồn với `.venv`/một môi trường đã kích hoạt, giữ nguyên cách tìm trình thông dịch hiện có của chúng.

<a id="build-from-source"></a>

## Dựng từ mã nguồn

Cài gói Python không yêu cầu bộ công cụ Rust và không cài CLI. Để phát triển Python, dùng extra nền tảng hiện có, ví dụ:

```sh
uv sync --locked --extra mlx
cargo build --locked
ACEMUSIC_PYTHON="$PWD/.venv/bin/python" ./target/debug/acemusic serve
```

Nhà phát triển ứng dụng máy tính cũng cần các phụ thuộc nền tảng liệt kê trong [điều kiện tiên quyết của Tauri](https://v2.tauri.app/start/prerequisites/). Không cần dựng frontend Node: trang nhạc và màn hình cài đặt nhỏ là HTML/CSS/JavaScript thuần.

```sh
cargo install tauri-cli --version '^2' --locked
python src/tools/build_desktop.py --debug --no-bundle   # compile a local development build
python src/tools/build_desktop.py                     # build native installers
# Local Apple silicon trial with an offline catalog and a separate engine.
python src/tools/build_desktop.py --bundles app,dmg --audiocpp-local \
  --audiocpp-dir "$HOME/.local/share/acemusic/audiocpp/b677fc9b7517"
```

Giữ tệp `audio-metal-arm64-*.gz` đã tạo trong `src/desktop/src-tauri/target/aarch64-apple-darwin/engine/` cho tới lần cài đầu tiên. Bản thử cục bộ tham chiếu tệp đó trên máy dựng. Để có ảnh cục bộ nhỏ hơn, chạy `hdiutil convert -format ULMO -tasks 2 -o trial.dmg "$DMG"` trên DMG ad hoc. Kiểm chứng ảnh thu được trước khi dùng.

Để phân phối, thay `--audiocpp-local` bằng `--audiocpp-url "$HTTPS_RELEASE_DIRECTORY"`. Công bố đúng tệp gzip đã tạo tại URL đó dưới tên tệp gốc của nó trước khi phân phối ứng dụng. Ứng dụng đã ký mang URL, kích thước và SHA-256 của tệp thực thi đã giải nén. Việc tải engine không dùng mã của kho mô hình. Dựng và ký engine riêng, và giữ các tài sản cũ khả dụng cho các phiên bản ứng dụng trước.

Script dựng `acemusic`, dàn xếp sidecar Tauri theo đích, và dựng ứng dụng máy tính từ cùng một bản sao mã nguồn. `--target` chọn một đích Rust. Dựng trình cài trên hệ điều hành đích của chúng; một bản dựng macOS thành công không kiểm chứng Windows hay Linux. Ứng dụng máy tính có workspace Cargo, tệp khóa và thư mục đích riêng. Điều này giữ việc dàn xếp sidecar của Tauri khỏi ghi đè sản phẩm dựng CLI độc lập. Lệnh `cargo build --locked` ở gốc chỉ dựng CLI và không cần phụ thuộc ứng dụng máy tính/WebView.

Bản dựng Windows cục bộ gồm trình cài WebView2 ngoại tuyến. macOS dùng WebView hệ thống của nó; Linux yêu cầu môi trường chạy WebKitGTK tương ứng. Bản phát hành công khai vẫn cần ký/công chứng nền tảng và kiểm tra trên máy sạch. Xem [phân phối Tauri](https://v2.tauri.app/distribute/).

Khi phụ thuộc Python thay đổi, chạy `uv lock` và commit `uv.lock`. Bản phân giải Windows bị giới hạn ở Python 3.13 x64 vì wheel vLLM của nó hỗ trợ đích đó. Khóa đó là khóa NVIDIA: nó không mang PyTorch ROCm cũng không mang bản dựng CPython 3.14 mà các wheel ROCm Windows cần, đó là lý do GPU AMD nằm ngoài môi trường được quản lý và dùng `ACEMUSIC_PYTHON` thay vì một khóa thứ hai. Đổi tuyến AMD Windows (một PyTorch ROCm khác, một Python khác) vì vậy nghĩa là đổi môi trường chuẩn bị bằng tay đó, không phải `pyproject.toml`.

<a id="download-a-ci-build"></a>

## Tải một bản dựng CI

Trong **Actions → Desktop and CLI packages → Run workflow**, chọn nhánh, nền tảng và sản phẩm. Mỗi lần tải chứa một sản phẩm cho một nền tảng.

| Lần tải | Nội dung |
| --- | --- |
| `desktop-<target>` | DMG macOS, EXE cài NSIS Windows, hoặc DEB Linux |
| `cli-<target>` | Kho lưu trữ CLI gốc và tệp SHA-256 khớp của nó cho `install.sh` hoặc `install.ps1` |
| `cli-installer-<target>` | Khi trình dựng kho lưu trữ tạo một trình cài shell một tệp cho macOS hoặc Linux, nó có lần tải riêng. Giải nén ZIP của Actions trước khi chạy script. |

Một trình cài thử Windows tải WebView2 nếu máy cần nó. Chọn **Include the offline WebView2 installer** cho một máy không có quyền truy cập đó. Tên sản phẩm ứng dụng máy tính của nó kết thúc bằng `-offline-webview`. **Full formats** cũng tạo các lần tải MSI, RPM và AppImage riêng trên các nền tảng tương ứng. Một thẻ `v*` dựng và kiểm tra cả ba nền tảng với định dạng đầy đủ và WebView2 ngoại tuyến. Quy trình tải lên các sản phẩm để xem xét; công bố là riêng.

<a id="signed-installers"></a>

### Trình cài đã ký

Các trình cài ứng dụng máy tính được ký khi kho mã chạy quy trình có các bí mật ký; không có chúng, cùng quy trình dựng trình cài chưa ký.

| Nền tảng | Cài đặt kho mã |
| --- | --- |
| Ký macOS | bí mật `APPLE_CERTIFICATE` (chứng chỉ Developer ID Application dạng `.p12` base64), `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY` |
| Công chứng macOS | bí mật `APPLE_API_ISSUER`, `APPLE_API_KEY` và `APPLE_API_PRIVATE_KEY` (nội dung `.p8`) của một khóa API App Store Connect, hoặc `APPLE_ID`, `APPLE_PASSWORD` (mật khẩu riêng của ứng dụng) và `APPLE_TEAM_ID` |
| Ký Windows | biến `WINDOWS_SIGN_COMMAND`, một lệnh ký tệp được cho dưới dạng `%1`, và các bí mật `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, `AZURE_TENANT_ID` mà nó dùng |
| Chữ ký cập nhật | bí mật `TAURI_SIGNING_PRIVATE_KEY` (khóa riêng mà nửa công khai của nó là `plugins.updater.pubkey` trong `tauri.conf.json`) và, nếu nó có, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Không có nó, bản phát hành không có `latest.json` và ứng dụng không được đề nghị nó |

Tauri ký ứng dụng, sidecar `acemusic` của nó và trình cài, và ghim vé công chứng. Kiểm tra một DMG đã tải bằng `spctl -a -vv -t install` và ứng dụng bên trong nó bằng `codesign --verify --deep --strict`; kiểm tra một trình cài Windows bằng `Get-AuthenticodeSignature`.

PR và lần đẩy lên main chạy kiểm tra cho các thành phần đã đổi. Thay đổi chỉ ở trình khởi chạy kiểm tra tích hợp ứng dụng máy tính trên Linux. Thay đổi ở CLI hoặc Python và tài sản web nhúng của nó kiểm tra cả hai bên dùng gốc trên cả ba nền tảng. Thay đổi script trình cài thực thi việc cài kho lưu trữ với một vật cố định. Thay đổi đóng gói ứng dụng máy tính cũng dựng trình cài thử. Job **plan** liệt kê các nhiệm vụ đã chọn. Mỗi nền tảng lưu đệm phụ thuộc Rust và chỉ dùng lại một CLI độc lập khi đầu vào dựng, trình biên dịch, ảnh runner, đích và hồ sơ của nó khớp.

<a id="checks-before-distribution"></a>

## Kiểm tra trước khi phân phối

Chạy các kiểm tra tương thích Rust, Python và HTTP hiện có của kho mã. Các kiểm tra môi trường chạy dùng một uv giả và thư mục tạm cô lập, không tải phụ thuộc hay khởi động mô hình. Kiểm tra Rust của ứng dụng máy tính không mở cửa sổ.

Cũng kiểm chứng mỗi trình cài thật trên một máy sạch được hỗ trợ: thiết lập ban đầu có và không có uv; thử lại thiết lập; chọn mô hình và làm nóng; dùng chung trình duyệt/ứng dụng máy tính/CLI; âm thanh phát trực tuyến; xuất bản nhạc/âm thanh; tắt máy; và nâng cấp giữ nguyên bài hát hiện có. Quy trình ứng dụng máy tính GitHub tạo sản phẩm dựng; các sản phẩm đó không phải là khẳng định kiểm tra chấp nhận GPU hay mô hình thành công.

<a id="publish-a-version"></a>

### Công bố một phiên bản

Đặt cùng một phiên bản trong `src/crates/acemusic/Cargo.toml`, `src/desktop/src-tauri/Cargo.toml` và `src/desktop/src-tauri/tauri.conf.json` (một kiểm tra ứng dụng máy tính kiểm tra chúng khớp nhau; job phát hành từ chối một thẻ khác với `tauri.conf.json`), rồi đẩy một thẻ phiên bản như `v0.1.0` lên commit để phát hành. Với khóa ký cập nhật, bản phát hành cũng chứa `latest.json` và các tệp nó liệt kê, và mọi ứng dụng từ 0.1.1 trở đi đề nghị bản phát hành. Job phát hành cũng thêm mỗi trình cài dưới một tên không có phiên bản (`ACE-Music-macOS-arm64.dmg`, `ACE-Music-Windows-x64-setup.exe`, `ACE-Music-Linux-x86_64.AppImage`, ...), để `releases/latest/download/<name>` luôn là mới nhất. Quy trình thẻ dựng các trình cài ứng dụng máy tính, kho lưu trữ CLI và kho lưu trữ backend C++, rồi tạo một bản phát hành GitHub chứa các tệp đó, tổng kiểm của chúng và cả hai script cài. Nó hoạt động trong kho mã nơi thẻ được đẩy. Kiểm tra tài sản bản phát hành trước khi chia sẻ trình cài một dòng.
