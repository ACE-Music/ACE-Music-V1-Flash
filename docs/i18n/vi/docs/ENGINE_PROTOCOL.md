<a id="service-and-model-executor-protocol"></a>

# Giao thức dịch vụ và bộ thực thi mô hình

[English](../../../ENGINE_PROTOCOL.md) · [简体中文](../../zh/docs/ENGINE_PROTOCOL.md) · [日本語](../../ja/docs/ENGINE_PROTOCOL.md) · [한국어](../../ko/docs/ENGINE_PROTOCOL.md) · Tiếng Việt

Dịch vụ Rust (`acemusic serve`) sở hữu HTTP, hàng đợi, trạng thái tác vụ công khai và thư viện. Một tiến trình Python thường trú, `acemusic/engine.py`, sở hữu các mô hình, tham số của chúng và các phép tính âm thanh. Chúng nói chuyện qua stdin và stdout của bộ thực thi ở dạng JSON Lines, phiên bản giao thức `1`, tối đa 4 MiB mỗi thông điệp. stdout chỉ mang thông điệp giao thức; nhật ký đi tới stderr. Âm thanh và tensor ở lại trong tệp.

Mọi luồng đều là UTF-8, trên mọi nền tảng: dịch vụ khởi động mỗi tiến trình Python ở chế độ UTF-8 của Python (`PYTHONUTF8=1`, `PYTHONIOENCODING=utf-8`; xem `acemusic/host/encoding.py`), và mỗi tiến trình giao thức cấu hình lại các luồng của chính nó trước thông điệp đầu tiên. Một mô tả, một kế hoạch hoặc một đường dẫn ở bất kỳ hệ chữ nào vì thế đi qua các ống không thay đổi, bất kể bảng mã hệ thống là gì (gbk, cp1252, cp1251).

```mermaid
flowchart LR
    C[CLI / web page] --> H[Rust: HTTP, queue, task state]
    H --> F[JSON / JSONL song records]
    H --> E[Python model executor]
    E --> M[language model, DiT, audio decoder]
    E --> A[audio and computation checkpoint files]
    E -->|progress and results| H
```

<a id="requests"></a>

## Yêu cầu

Một yêu cầu mang `version`, `request`, `op` và `data`; phản hồi mang cùng `request` và hoặc `result` hoặc `error`. Lời gọi mô hình không có thời gian chờ cố định. Nếu bộ thực thi thoát, mọi yêu cầu đang chờ được đánh thức với một lỗi.

| Thao tác | Mục đích |
| --- | --- |
| `hello` | thông tin mô hình và mức sẵn sàng |
| `normalize` / `normalize_next` | xác thực và chuẩn hóa các tùy chọn yêu cầu; các mục sau trong lô giữ quy tắc tăng seed cho trùng lặp |
| `start` | chạy bài hát đơn lẻ hoặc nhóm đồng thời dịch vụ đã chọn; bộ thực thi không giữ hàng đợi của riêng nó |
| `cancel` | yêu cầu một id/lần thử được đưa tạm dừng tại điểm an toàn tiếp theo |
| `encode` | viết một checkpoint với latent và token nhạc của một bài hát tải lên; chạy trong tiến trình riêng của nó trong lúc không có bài hát nào được tính |
| `make_reference` | viết đoạn giọng hoặc phong cách của một bài hát, dưới dạng latent và token nhạc, vào thư mục của nó; chạy như `encode` |
| `retake` | sao chép một bài hát từ một điểm cắt (`Session.fork` / `fork_score`), với một phần được thay thế (`Session.replace`) hoặc để render lại (`Session.rerender`); dịch vụ chỉ hủy nguồn sau khi bản sao thành công |
| `import` | đọc siêu dữ liệu của các bài hát `state.npz` cũ hơn, tối đa 32 mỗi trang |
| `validate` | khi truy cập lần đầu tới một bài hát đã khôi phục, kiểm tra các tệp tính toán và độ dài PCM của nó |
| `initialize` | chuyển độ chính xác của mô hình ngôn ngữ, quay lại độ chính xác trước khi thất bại |
| `upload` / `export` / `pcm` / `cover` / `visuals` / `score` / `cover_check` | công việc âm thanh, hình ảnh và chép lời; các bản ghi thư viện là của dịch vụ |
| `shutdown` | lưu và dừng các worker mô hình |

Mặc định tùy chọn, giới hạn, dung lượng và khóa tương thích để giải mã bài hát cùng nhau đến từ Python. Dịch vụ chọn bài hát nào chạy từ các kết quả này và không nêu lại các quy tắc mô hình.

<a id="progress-reports"></a>

## Báo cáo tiến độ

Báo cáo bài hát mang `job`, `attempt` và `sequence` liên tiếp. Lần chạy mới của cùng bài hát nhận một lần thử mới; dịch vụ bỏ qua báo cáo từ các lần thử cũ hơn và bản trùng, và từ chối khoảng trống. Số sự kiện công khai được dịch vụ gán và lưu trong các tệp sự kiện JSONL của bài hát.

| Báo cáo | Dịch vụ làm gì |
| --- | --- |
| `started` | đánh dấu bài hát đang chạy và giữ seed của nó |
| `progress` | ghi sự kiện tiến độ; một khoảng âm thanh phải tiếp nối từ mẫu đã cam kết cuối cùng |
| `checkpoint` | ghi tệp tính toán, trạng thái đã lưu và số mẫu cho các lần khởi động lại |
| `finished` | biến kết quả hoàn thành hoặc tạm dừng đã lưu thành trạng thái cuối cùng công khai |
| `idle` | toàn bộ nhóm đã kết thúc: áp dụng `stop_after`, giải phóng ô và điều phối nhóm tiếp theo |
| `hardware` | giữ các sự kiện thiết bị và bộ nhớ GPU ở mức hệ điều hành cho cây khởi động; không bao giờ báo RAM máy chủ là VRAM GPU chuyên dụng |
| `model_warmup` | giữ số giây yêu cầu tích lũy và trạng thái theo `component` (`lm`, `dit`, `decoder`); chỉ các yêu cầu khởi động riêng tư bật đo thời gian, và sự kiện worker ở ngoài luồng bài hát |
| `model_load` | sự kiện ở mức dịch vụ không có job: ghi nhật ký và giữ `name`, `path`, `backend`, `status`, `seconds` đo được và `error` tùy chọn của mỗi trình nạp cho `/api/startup`; sự kiện nạp của worker không bao giờ đi vào luồng sự kiện bài hát |
| `capabilities` / `warmup_metrics` | cập nhật thông tin mô hình, mức sẵn sàng và thời gian khởi động làm nóng; với `readiness: failed`, `cause` là dòng nhật ký nói rõ lý do |

Một thành viên của một nhóm có thể tạm dừng trước; nhóm giữ ô của nó cho tới khi mọi thành viên kết thúc. Thành viên được yêu cầu dừng trở thành `stopped` khi nhóm kết thúc. Làm lại giữ căn chỉnh điểm cắt, tiền tố bản nhạc và cờ âm thanh đầu tiên.

<a id="file-ownership-and-restarts"></a>

## Quyền sở hữu tệp và khởi động lại

- Dịch vụ viết `session.json`, `song.json`, `events.jsonl`, `library.json`, `prompts.json`, cài đặt và thời gian trình duyệt. Tệp JSON được viết tới một tệp tạm thời và đổi tên. Thêm một sự kiện và lưu trạng thái là hai lần viết, không phải một giao dịch.
- Bộ thực thi viết `compute-ATTEMPT.npz`, `audio.f32` và các tệp phương tiện. NPZ giữ tùy chọn, con trỏ token, latent, âm thanh đang chờ, latent gói đầu tiên, độ dài đã cam kết, dữ liệu làm lại và cờ âm thanh đầu tiên; nó không giữ trạng thái tác vụ công khai, mà quay lại với mỗi báo cáo checkpoint.
- Bài hát do các phiên bản trước tạo chỉ nhận một `session.json` khi nhập lần đầu; JSON, sự kiện và tệp tính toán của chúng được để nguyên như chúng là, và `state.npz` của chúng được `Session.restore` khôi phục.
- Khởi động lại quên hàng đợi trong bộ nhớ và khôi phục trạng thái đã lưu cuối cùng của mỗi bài hát. Bài hát đã lưu dưới dạng đang chạy được hiển thị là đã tạm dừng khi chi tiết của nó được đọc; lịch sử giữ trạng thái đã lưu cho tới khi nó được nạp. Tệp PCM mà độ dài của nó không khớp được báo cáo và để nguyên không chạm tới.
- Nếu bộ thực thi thoát bất ngờ, dịch vụ ngừng chấp nhận bài hát và đánh dấu các bài đang hoạt động là thất bại; nó không phát lại công việc GPU.
- Dịch vụ lấy cổng và khóa thư viện trước khi nó khởi động các mô hình. Khi tắt nó yêu cầu bộ thực thi lưu, chờ tối đa 30 giây, rồi kết thúc cây tiến trình nó đã tạo: một nhóm tiến trình trên Unix, một Job Object với `KILL_ON_JOB_CLOSE` trên Windows. Trên Windows bộ thực thi chỉ khởi động các mô hình sau khi dịch vụ xác nhận nó ở bên trong Job Object.

Giao thức chỉ dành cho dùng cục bộ. Quyền sở hữu tiến trình Windows làm theo [tài liệu Job Objects](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects).
