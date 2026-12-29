<a id="how-ace-music-v1-flash-works"></a>

# ACE Music V1 Flash hoạt động như thế nào

[English](../../../HOW_IT_WORKS.md) · [简体中文](../../zh/docs/HOW_IT_WORKS.md) · [日本語](../../ja/docs/HOW_IT_WORKS.md) · [한국어](../../ko/docs/HOW_IT_WORKS.md) · Tiếng Việt

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../../images/pipeline-dark.svg">
  <img src="../../../images/pipeline-light.svg" alt="Mô tả và lời bài hát đi qua mô hình ngôn ngữ, DiT và bộ giải mã audio; các cửa sổ phát trực tuyến chồng lên nhau" width="100%">
</picture>

*Hình 1. Trên: ba mô hình chạy nối tiếp. Màu cam là mô hình ngôn ngữ và những gì nó viết ra (một kế hoạch, một bản nhạc tùy chọn theo ký hiệu ABC vẽ bằng nét đứt, rồi các token âm nhạc); màu xanh dương là phía audio, gồm DiT và bộ giải mã audio. Dưới: phát trực tuyến trên một trục khung hình, 25 khung hình cho mỗi giây của bài hát. DiT kết xuất cửa sổ đầu tiên ngay khi đã có 768 khung hình token, nên việc phát bắt đầu trong lúc mô hình ngôn ngữ vẫn đang viết. Mỗi cửa sổ tiếp theo kết xuất lại 256 khung hình (xanh nhạt) để nối tiếp phần audio đã nghe, và thêm 512 khung hình mới (xanh dương).*

Bài báo [ACE Music v1 Flash: Loop Is All You Need for SOTA Music Generation](https://arxiv.org/abs/2612.40640) trình bày đầy đủ về mô hình, quá trình huấn luyện và đánh giá. Trang này là bản tóm tắt.

Ba mô hình chạy nối tiếp nhau. Mô hình ngôn ngữ viết bài hát thành một dãy token âm nhạc, DiT biến các token đó thành một latent audio, và bộ giải mã audio biến latent thành âm thanh.

**1. Mô hình ngôn ngữ lập kế hoạch, rồi viết.** Đây là mô hình 2B kiểu Qwen3.5 và tạo ra một văn bản liền mạch qua ba giai đoạn:

- *Kế hoạch*: nhịp độ, giọng, nhịp và độ dài, quyết định từ mô tả của bạn.
- *Bản nhạc* (tùy chọn): giai điệu và hòa âm theo ký hiệu ABC. Bạn có thể đọc, chỉnh sửa, và để audio đi theo bản chỉnh sửa của mình.
- *Token âm nhạc*: 25 token cho mỗi giây audio, từ một vốn từ gồm 32,768 token. Chúng ấn định bài hát là gì: giai điệu, nhịp điệu, giọng hát và cách phối khí của nó.

Mỗi giai đoạn chỉ được tạo ra loại token của riêng nó, nên mô hình không thể trôi từ văn bản sang token âm nhạc hoặc ngược lại.

**2. DiT kết xuất các token.** Một diffusion transformer 2B, được huấn luyện bằng flow matching, biến các token âm nhạc cùng với mô tả và lời bài hát của bạn thành một latent gồm 128 kênh ở 25 khung hình mỗi giây. Nó cần 16 lần đánh giá mô hình cho mỗi cửa sổ.

**3. Bộ giải mã audio tạo ra âm thanh.** Một bộ giải mã tích chập dự đoán một phổ từ latent và một phép STFT nghịch đảo biến nó thành stereo 48 kHz.

**Phát trực tuyến.** DiT không chờ toàn bộ bài hát. Ngay khi đã có 768 khung hình token (30.72 giây), cửa sổ đầu tiên được kết xuất và phát. Mỗi cửa sổ tiếp theo bắt đầu lùi lại 256 khung hình, để nối tiếp phần audio đã nghe thay vì bắt đầu từ đầu, và thêm 512 khung hình mới.

<a id="the-looped-transformer"></a>

## Transformer dạng vòng lặp

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../../images/loop-dark.svg">
  <img src="../../../images/loop-light.svg" alt="Một token đi qua tám lớp prelude, tám lớp recurrent hai lần, và tám lớp coda" width="100%">
</picture>

*Hình 2. Cấu hình mặc định hai lượt, xử lý từng token một (chấm tròn). Mỗi khối gồm tám lớp; thanh tô đặc là lớp dùng attention đầy đủ, thanh viền là lớp dùng gated linear attention. Màu cam đánh dấu khối recurrent, phần duy nhất chạy hai lần. Sau lượt đầu, kết quả quay lại bước ghi đầu vào (+), nơi nó trộn với đầu ra của prelude, và lượt thứ hai tinh chỉnh nó bằng cùng các trọng số. 24 lớp trọng số cho ra 32 lớp tính toán.*

Mô hình ngôn ngữ đi theo bố cục prelude–recurrent–coda của [Towards Looped Models Done Right](https://arxiv.org/abs/2610.23036): tám lớp prelude, tám lớp recurrent dùng chung và tám lớp coda. Chọn một, hai hoặc ba lượt qua khối recurrent cho ra 24, 32 hoặc 40 lần đánh giá lớp cho mỗi token. Mỗi lượt dùng cùng các trọng số và giữ trạng thái attention cùng trạng thái hồi quy riêng của mình.

Mô hình được huấn luyện ở cả ba độ sâu. Trung bình SongBench một lượt của nó là 6.463 và trung bình ba lượt là 6.509 trên WildSongBench với lập kế hoạch bằng bản nhạc. Phần so sánh vòng lặp trong [Kết quả](RESULTS.md#passes-through-the-core) đưa ra cả chín chỉ số.

Ba trong mỗi bốn lớp dùng gated linear attention, vốn giữ một trạng thái kích thước cố định cho mỗi lớp thay vì nhìn lại mọi token trước đó. Mỗi lớp thứ tư dùng attention đầy đủ. Điều này giúp việc viết tiếp một bài hát gồm vài nghìn token vẫn rẻ.

<a id="the-draft-model"></a>

## Mô hình nháp

Viết 25 token cho mỗi giây nhạc, từng token một, là phần chậm. Một mô hình nháp nhỏ, DSpark, đọc trạng thái nội bộ của mô hình ngôn ngữ và đề xuất nhiều token cùng lúc. Mô hình ngôn ngữ kiểm tra chúng trong một lượt duy nhất và giữ lại những token mà chính nó cũng sẽ lấy mẫu, nên kết quả đi theo cùng một phân phối như khi viết từng token một. Trên M5 Max với backend C++, điều này nâng giai đoạn âm nhạc từ 81 lên 166 token mỗi giây.

<a id="processes-and-backends"></a>

## Tiến trình và backend

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../../images/processes-dark.svg">
  <img src="../../../images/processes-light.svg" alt="Các điểm vào trao đổi với dịch vụ Rust, dịch vụ này điều khiển một trình thực thi Python và hai worker mô hình" width="100%">
</picture>

*Hình 3. Các tiến trình. Hộp màu xám không giữ mô hình nào: mọi điểm vào đều trao đổi với dịch vụ Rust, nơi sở hữu HTTP, hàng đợi và thư viện, và dịch vụ điều khiển một trình thực thi Python qua các dòng JSON. Trình thực thi giữ hai worker thường trú, mô hình ngôn ngữ (cam) và DiT cùng bộ giải mã audio (xanh dương). Mỗi worker chạy trên một trong ba backend, được chọn theo phần cứng: MLX trên Apple silicon, vLLM và PyTorch trên GPU NVIDIA và AMD, llama.cpp và ggml ở những nơi còn lại.*

Dịch vụ Rust sở hữu HTTP, hàng đợi, trạng thái bài hát và thư viện. Một trình thực thi Python sở hữu các tùy chọn mô hình, các giai đoạn suy luận, dòng thời gian token âm nhạc, các cửa sổ phát trực tuyến và các điểm kiểm tra tính toán, đồng thời điều khiển các worker mô hình thường trú. [Giao thức trình thực thi](ENGINE_PROTOCOL.md) mô tả các thông điệp giữa chúng và phía nào ghi tệp nào.
