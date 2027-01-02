<a id="choose-an-audio-model"></a>

# Chọn một mô hình audio

[English](../../../MODELS.md) · [简体中文](../../zh/docs/MODELS.md) · [日本語](../../ja/docs/MODELS.md) · [한국어](../../ko/docs/MODELS.md) · Tiếng Việt

Cho bài hát đầu tiên, hãy bắt đầu với **Flash**. Để đọc lời dẫn hoặc tạo hiệu ứng âm thanh, hãy chọn một mô hình trong nhóm tương ứng. Mô hình quyết định bạn sẽ thấy những ô nhập nào.

<a id="music"></a>

## Âm nhạc

| Mô hình | Khi nào dùng |
| --- | --- |
| **Flash** | Mặc định cho nhiều thể loại, các prompt chi tiết và âm thanh thử nghiệm. Nghe ngay trong lúc Flash đang tạo. |
| **YuE2** | Thử nhạc pop tiếng Quan thoại với giai điệu và hợp âm, chỉ giai điệu, hoặc không dùng bản nhạc ABC. |
| **ACE-Step 1.5** | Cho bản cover hoặc bản phối mới. Bắt đầu với LM 4B và XL SFT, hoặc chọn Turbo để ít bước hơn. |
| **ACE-Step 1.0** | Tạo trực tiếp từ thẻ và lời bài hát, không cần mô hình ngôn ngữ âm nhạc. |
| **ACE Music V1, V1.1 Preview** | [Tạo trực tuyến](APP.md#songs-made-online) bằng khóa API của riêng bạn và tính phí theo bài hát. Không cần tải xuống hay card đồ họa. |

Cho một [bản cover](COVER.md), hãy chọn **ACE-Step 1.5** để làm việc trực tiếp từ một bản ghi. Chọn **Flash** để chỉnh sửa giai điệu hoặc hợp âm trước khi tạo, hoặc **YuE2** để đi theo giai điệu và để mô hình chọn hợp âm mới. Flash và YuE2 có thể dùng SheetSage2 để chép lại một bản ghi nếu bạn không có bản nhạc ABC. SheetSage2 là một công cụ chép nhạc. ACE-Step 1.0 chỉ tạo nhạc mới.

<a id="optional-audiocpp-models"></a>

## Các mô hình audio.cpp tùy chọn

| Tác vụ | Mô hình và ID cài đặt | Cần nhập gì |
| --- | --- | --- |
| Âm nhạc | Flash GGUF · `flash-q4`, `flash-q8`, `flash-f16` | Mô tả bài hát và thêm lời bài hát nếu muốn có giọng hát. Để trống độ dài trên bản build được khuyến nghị để có một bài hát trọn vẹn. Q4 có dung lượng tải xuống nhỏ nhất. |
| Chuyển văn bản thành giọng nói | Kokoro 82M · Q8_0 GGUF | Để đọc lời dẫn tiếng Anh, thử `af_heart` ở tốc độ 1. Mô hình nặng 181 MiB và có 54 giọng nói. |
| Chuyển văn bản thành giọng nói | Supertonic 3 · `supertonic` | Nhập đúng những từ cần đọc. Chọn một giọng nói và tốc độ. Công thức mặc định dùng CPU. |
| Hiệu ứng âm thanh | MOSS-SoundEffect v2 · `moss-sfx` | Thử “Rain on a train window, distant thunder”. Loại trừ giọng nói bằng prompt phủ định và đặt độ dài theo giây. |

Backend C++ tích hợp chạy Flash. **audio.cpp** dùng engine và trọng số riêng của nó. Để dùng LoRA, bản nhạc chỉnh sửa được, làm lại đoạn cuối hoặc bản cover, hãy dùng một mô hình gốc hỗ trợ tính năng đó. Các họ mô hình chuyển văn bản thành audio khác có thể cần một công thức mới hoặc cách ánh xạ đầu vào mới.

<a id="install-and-switch"></a>

## Cài đặt và chuyển đổi

Tìm kiếm **Thư viện mô hình** trong phần Cài đặt theo tên hoặc ID gói. **Thêm bộ lọc** thu hẹp kết quả theo khả năng, ngôn ngữ, kích thước, giấy phép hoặc trạng thái. Thẻ ngôn ngữ mô tả một họ mô hình. Hãy kiểm tra biến thể đã chọn để biết chính xác giọng nói nào được hỗ trợ. Mở **Giấy phép** bên dưới lựa chọn của bạn hoặc trong menu mô hình đang chạy để xem các điều khoản. Danh mục phân biệt các công thức tạo với các bản tải xuống và đánh dấu các điều khoản chưa rõ ràng. [Gói mô hình và giấy phép](../../../catalog/models.md)

1. Mở **Cài đặt → Tệp mô hình**. Nhóm **ACE Music** ở trên cùng chứa các mô hình gốc. Trong **Thư viện mô hình** bên dưới, chọn mục đích của mô hình, chẳng hạn **Bài hát**, **Giọng nói** hoặc **Hiệu ứng âm thanh**. Các thẻ ghi **Chỉ tải xuống** lưu tệp mà không bật tính năng tạo.
2. Để đọc lời dẫn, chọn **Giọng nói → Kokoro 82M → Q8_0 GGUF** và nhấp **Tải xuống và cài đặt**. Lần cài đặt đầu tiên bao gồm engine dùng chung. Nếu bạn đã chọn nhiều mô hình, hãy chọn **Kokoro 82M** ở mục **Bắt đầu với** và nhấp **Bắt đầu**.
3. Trong trình chỉnh sửa, chọn **Giọng nói**, nhập văn bản, chọn một giọng nói và nhấp **Tạo**. Để chuyển đổi, hãy chọn một mô hình đã cài khi hàng đợi trống và xác nhận khởi động lại. Mỗi tab giữ bản nháp của riêng nó. Cả ba dùng chung thư viện.
4. Nếu thiếu một mô hình, hãy kiểm tra thư mục mô hình, bản build đã cài và khả năng hỗ trợ của thiết bị. Một mô hình được chọn bằng cờ khởi chạy dòng lệnh sẽ bị khóa cho đến khi bạn khởi động lại dịch vụ mà không có cờ đó.

![Kokoro được chọn trong phần Cài đặt, với engine và mô hình sẵn sàng để tải xuống](../../../images/setup-kokoro.png)

![Kokoro trên tab Giọng nói với một đoạn lời dẫn hoàn chỉnh dài 49.2 giây sẵn sàng tải xuống dạng FLAC](../../../images/kokoro-speech.png)

Cùng thư viện đó chứa các mô hình ảnh vẽ ảnh bìa và các mô hình video tạo clip. Xem [Mô hình ảnh với sd.cpp](SDCPP.md).

[audio.cpp](AUDIOCPP.md) · [Cài đặt](INSTALL.md)
