<a id="benchmark-this-computer-acemusic-profile"></a>

# Đo hiệu năng máy này: `acemusic profile`

[English](../../../PROFILE.md) · [简体中文](../../zh/docs/PROFILE.md) · [日本語](../../ja/docs/PROFILE.md) · [한국어](../../ko/docs/PROFILE.md) · Tiếng Việt

Mặc định, bài đo tạo trọn vẹn bốn bài hát. Chạy `acemusic profile`, hoặc mở **Hồ sơ hiệu năng** trên trang và bấm **Bắt đầu đo**. Trong terminal tương tác, CLI hiện trước thiết bị, backend, độ chính xác và các bài hát sẽ dùng; bấm Enter để bắt đầu hoặc q để thoát. Script thì truyền `--yes`. CLI và trang cùng gắn vào một job.

<a id="run-it"></a>

## Cách chạy

Chạy `acemusic profile` hoặc mở **Hồ sơ hiệu năng** trong bàn làm việc. Mặc định chạy bốn bài hát cố định, mỗi bài một lần, trên backend đã chọn, dùng độ chính xác LM thấp nhất đã cài và phát trực tuyến từng yêu cầu một. Trong terminal tương tác, xem lại thiết bị và công thức đã nhận diện rồi bấm Enter để chạy. Trong bàn làm việc, mục **Tùy chỉnh bài đo** cho chọn riêng từng bài hát, thiết bị và công thức. Dùng `acemusic profile --full` để so sánh các độ chính xác, phát trực tuyến với tạo cả bài hát một lần, và mức chạy đồng thời AR 1, 2 và 4 trên backend đó. Giới hạn bộ nhớ LM đã xác nhận sẽ bỏ qua các cấu hình lớn hơn. Trọng số còn thiếu và kiểu chạy theo lô không được hỗ trợ đều hiện trong báo cáo.

```sh
acemusic profile -o report.json
acemusic profile --show latest -o report.md
acemusic profile --show reference
acemusic profile --list
acemusic profile --show latest --compare PREVIOUS_REPORT_ID
```

[Bàn làm việc cục bộ](http://127.0.0.1:23765/#profile) hiện tiến độ, thời gian tới âm thanh đầu tiên và tới khi hoàn thành, thời gian của LM/DiT/bộ giải mã, RTF, đỉnh bộ nhớ, kết quả từng bài hát và so sánh với các lần đo trước. Prompt và seed tham chiếu cố định gồm mười bài hát bằng tám ngôn ngữ cùng các bài không lời; mỗi mô hình tự chọn độ dài bài hát. Dịch vụ lưu `report.json` và `report.md` trong `AUDIO_DIR/profiles/ID/`. Đóng trang thì bài đo vẫn chạy tiếp. Nút Dừng hoặc Ctrl-C trong CLI đã khởi động bài đo sẽ giữ lại báo cáo một phần. `acemusic profile --show reference` hiện số đo tham chiếu M5 Max đi kèm; xem [kế hoạch đo và định nghĩa chỉ số](PROFILE.md).

<a id="default-run"></a>

## Lần chạy mặc định

1. Nhận diện máy và các trọng số đã cài, rồi chọn một backend: MLX trên Apple silicon, âm thanh PyTorch với vLLM trên CUDA và trên GPU AMD dưới Linux, âm thanh PyTorch với mô hình ngôn ngữ dùng đồ thị đã bắt sẵn (`nanovllm`) trên GPU AMD dưới Windows, backend C++ trên các thiết bị còn lại. Backend mà dịch vụ đã khởi động cùng sẽ được ưu tiên. Khi máy cũng có tệp GGUF, chỉ backend đã chọn được đo. Khi không backend nào khởi động được, lệnh nêu lý do từng backend đưa ra — thiếu tệp trọng số, hay thiếu gói trong trình thông dịch — thay vì chỉ nói không có gì khớp.
2. Lấy độ chính xác mô hình ngôn ngữ thấp nhất đã cài, tính từ INT4, và khởi động làm nóng một lần riêng cho nó. Sau đó chạy bốn bài hát cố định lần lượt, phát trực tuyến, mỗi lần một yêu cầu, và ghi lại các giai đoạn kế hoạch, bản nhạc (ABC) và token nhạc, cùng DiT, bộ giải mã, âm thanh đầu tiên, lúc hoàn thành và bộ nhớ.
3. Bốn bài hát lấy từ mười bài hát tham chiếu: 01 (tiếng Anh), 03 (tiếng Trung), 07 (tiếng Pháp) và 10 (không lời), với lời và seed của chúng. Mỗi mô hình tự chọn độ dài bài hát.

<a id="full-comparison"></a>

## So sánh toàn bộ

`acemusic profile --full` chạy toàn bộ ma trận. Trên trang, **Tùy chỉnh bài đo** chọn được mọi thiết bị và backend khả dụng, độ chính xác mô hình ngôn ngữ, phát trực tuyến hay tạo cả bài hát một lần, mức đồng thời, và bất kỳ bài nào trong mười bài hát tham chiếu. Một lần so sánh dùng lại các bài hát đã chọn trên một backend. Nó đo INT4, INT8, rồi BF16 (F16 trên backend C++), phát trực tuyến rồi cả bài hát một lần, và mức đồng thời 1, 2 và 4 ở mỗi chế độ, bỏ qua những gì backend không hỗ trợ. Với bốn bài hát mặc định trên một backend hỗ trợ mọi thứ, đó là 18 nhóm và 72 bài hát.

<a id="failures-and-skipped-configurations"></a>

## Thất bại và cấu hình bị bỏ qua

- Lỗi cấp phát thật được ghi là hết bộ nhớ, kèm bài hát, giai đoạn, thông tin chẩn đoán và mọi số đo tính tới lúc đó. Một tiến trình thoát hay dung lượng bộ nhớ của thiết bị tự nó không tính là hết bộ nhớ.
- Khi một độ chính xác đã hết bộ nhớ lúc nạp mô hình ngôn ngữ hoặc với một yêu cầu đơn, các độ chính xác cao hơn trên cùng tuyến sẽ bị bỏ qua. Nếu INT8 hỏng ở đó, BF16 hiện "bỏ qua" kèm lý do của INT8.
- Khi nhiều yêu cầu đồng thời hết bộ nhớ ở một độ chính xác và chế độ, mức đồng thời cao hơn sẽ bị bỏ qua; yêu cầu đơn ở độ chính xác cao hơn vẫn được thử. Kết quả hết bộ nhớ của âm thanh, cả bài hát một lần hay bài hát dài chỉ nằm ở kết quả đó, các bài hát và chế độ khác vẫn chạy tiếp.
- Thiếu trọng số, thiếu môi trường, tính năng backend không hỗ trợ, lỗi chạy và việc người dùng dừng đều được đánh dấu riêng. Một cấu hình chuyển sang phương án dự phòng giữa chừng là một cấu hình khác và được đo như vậy.

<a id="what-the-report-measures"></a>

## Báo cáo đo những gì

| Hạng mục | Cách đo và so sánh |
| --- | --- |
| Khởi động | Nạp mô hình và làm nóng được tính giờ riêng cho mỗi bộ trọng số; bài hát làm nóng không nằm trong các bài hát được đo |
| Mô hình ngôn ngữ | Với mỗi giai đoạn trong ba giai đoạn: số token đầu ra, thời gian, thời gian chờ token đầu tiên, số token mỗi giây cho một yêu cầu. Thông lượng tổng lấy mọi token chia cho thời gian thực mà giai đoạn đó thực sự chạy, phần chồng lấp chỉ tính một lần |
| Âm thanh | Âm thanh đầu tiên phát được, lúc hoàn thành, độ dài âm thanh thật, các cửa sổ phát trực tuyến và thời gian chờ phát ước tính, thời gian DiT và bộ giải mã; xuất tệp được tính giờ riêng |
| Đồng thời | Bốn bài hát mất bao lâu để xong token và âm thanh, mức tăng thông lượng so với một yêu cầu trong cùng cấu hình, và kích thước nhóm thật |
| Tài nguyên | Bộ nhớ GPU, hoặc bộ nhớ hợp nhất của Mac. Bộ nhớ thiết bị được lấy mẫu trước khi mô hình của mỗi độ chính xác khởi động; mẫu cao nhất trong lúc nạp, làm nóng và tạo trừ đi mốc nền đó là mức tăng đỉnh. Thay đổi do chương trình khác trên thiết bị cũng được tính vào. Báo cáo cũ không có mốc nền chỉ hiện đỉnh của toàn thiết bị. RSS của tiến trình mô hình và nguồn lấy mẫu cũng được liệt kê. Trên Mac, tổng đỉnh bộ nhớ vật lý trọn đời của mỗi tiến trình mô hình (gồm cả Metal) hiện bên cạnh đỉnh bộ nhớ vật lý lấy mẫu tại một thời điểm |
| Tóm tắt | Trung bình ± độ lệch chuẩn mẫu trên các bài hát của độ dài thật, âm thanh đầu tiên, lúc hoàn thành và RTF. Tốc độ một bài hát là 1 ÷ RTF trung bình; tốc độ theo lô là tổng độ dài âm thanh chia cho thời gian thực của nhóm. Chỉ các kết quả hoàn chỉnh, thành công trong cùng điều kiện mới được xếp hạng |

Dịch vụ Rust chạy một bài đo độc quyền khi nó rảnh và giải phóng các mô hình thường trú của nó cho bài đo. Bài đo dùng đúng quy trình tạo thật và xóa các bài hát nó đã tạo sau đó. Báo cáo JSON cập nhật trong lúc chạy, và một bản Markdown được lưu ở cuối. Trang hiện tiến độ, dòng thời gian từ âm thanh đầu tiên tới lúc hoàn thành, phần chia thời gian mô hình ngôn ngữ, DiT và bộ giải mã của một bài hát trọn vẹn, các cấu hình đặt cạnh nhau và mọi bài hát. CLI hiện cùng báo cáo đó với tiến độ dạng văn bản và bảng gọn.

Trong lúc một bài hát đang chạy, trang đọc số token kế hoạch, bản nhạc và nhạc của nó và tính số token mỗi giây từ các lần đọc liên tiếp; mỗi giai đoạn giữ mức trung bình của mình khi nó kết thúc. Khi âm thanh đầu tiên phát được, một vạch trắng hiện trên thanh của bài hát và trên ba rãnh giai đoạn. Thanh của từng bài hát chạy từ yêu cầu tới cửa sổ đầu tiên phát được. Bấm vào một bài hát sẽ mở cùng dòng thời gian như trang bài hát, nơi di chuột, bấm hoặc tập trung vào một cửa sổ sẽ hiện khung và thời gian của nó. Các giai đoạn kế hoạch, bản nhạc và nhạc mỗi giai đoạn có một màu cố định. Chế độ xem tốc độ vẽ trung bình theo bài hát của mỗi giai đoạn, ± một độ lệch chuẩn mẫu và trung bình giai đoạn của yêu cầu đang chạy trên cùng một thang. Dấu × đóng bảng; mở lại sẽ gắn lại vào job đang chạy.

<a id="running-and-repeating"></a>

## Chạy và chạy lại

- Chạy `acemusic profile`, hoặc mở **Hồ sơ hiệu năng** trong [trang cục bộ](http://127.0.0.1:23765/#profile). Cả hai đều gắn vào job đang chạy, và dừng lại vẫn giữ những gì đã đo.
- Dịch vụ lưu `report.json` và `report.md` trong `profiles/<ID>/` ở thư mục bài hát. Trang tải cả hai xuống; `acemusic profile --show latest -o report.md` (hoặc `-o report.json`) lưu một bản sao. **So sánh với**, hoặc `acemusic profile --show latest --compare PREVIOUS_ID`, so sánh tốc độ theo lô, số token mỗi giây của ba giai đoạn và đỉnh bộ nhớ cho cùng các cấu hình. So sánh bộ nhớ thiết bị cần cùng GPU và cùng cách lấy mẫu.
- Danh tính, số gốc và seed của các bài hát nằm trong [suite-v3.json](../../../../acemusic/profile/suite-v3.json). Trước một lần chạy, một hàm băm nội dung kiểm tra toàn bộ lời, mô tả và thứ tự. Số token mỗi giây cho yêu cầu đơn của mỗi giai đoạn gồm cả thời gian chờ token đầu tiên; tốc độ giải mã sau đó nằm trong chi tiết mẫu.
- Trên một backend, mỗi lần đổi độ chính xác đều nạp lại mô hình và làm nóng trong 8 giây. Sáu nhóm của một lần so sánh toàn bộ dùng chung các mô hình đã nạp đó. Phần chuẩn bị thêm ở lần đầu dùng một mức đồng thời hay dạng cả bài hát một lần nằm trong nhóm đó. Thời gian token của bốn bài hát chạy từ lúc nhóm bắt đầu tới cuối giai đoạn token nhạc cuối cùng, gồm cả thời gian chờ giữa các nhóm. Số token mỗi giây tổng của mỗi giai đoạn chỉ dùng thời gian giai đoạn đó hoạt động.
- RSS của tiến trình mô hình gồm worker và các tiến trình con của nó. Đường cong bộ nhớ thiết bị lấy mẫu toàn thiết bị, gồm cả chương trình khác; Mac dùng bộ nhớ hợp nhất. Giá trị thiếu hiện dấu gạch ngang. Thời gian chờ phát trực tuyến được ước tính từ lúc âm thanh được công bố.
- Nếu dịch vụ đã nạp mô hình, bài đo giải phóng chúng trước và khôi phục cấu hình trước đó sau khi xong. Khi CLI khởi động dịch vụ cho một bài đo, mô hình nạp theo nhu cầu như thường. Bài hát tạm bị xóa theo từng cấu hình; báo cáo đầy đủ giữ các phiên bản, đầu vào, cấu hình, mẫu và kết quả.
