<a id="the-desktop-app-and-the-page"></a>

# Ứng dụng máy tính và trang

[English](../../../APP.md) · [简体中文](../../zh/docs/APP.md) · [日本語](../../ja/docs/APP.md) · [한국어](../../ko/docs/APP.md) · Tiếng Việt

ACE Music V1 Flash có một màn hình để làm bài hát. Ứng dụng máy tính hiển thị màn hình đó trong cửa sổ riêng; trình duyệt hiển thị cùng trang tại `http://127.0.0.1:23765`. Cả hai đều nói chuyện với dịch vụ trên máy tính này, nơi giữ các mô hình, và [lệnh `acemusic`](CLI.md) cũng vậy: bài hát làm ở một nơi sẽ xuất hiện ở các nơi còn lại.

Các bản demo không tiếng dùng dữ liệu mẫu trong giao diện tiếng Anh và rút ngắn thời gian chờ tạo. Mở GIF dưới bất kỳ mục nào bên dưới.

- [Mở trang](#open-it)
- [Lần khởi động đầu tiên của ứng dụng máy tính](#the-first-start-of-the-desktop-app)
- [Màn hình](#the-screen)
- [Làm một bài hát](#make-a-song)
- [Viết lời bài hát và mô tả](#write-lyrics-and-descriptions)
- [Spin: bài hát mới nối tiếp nhau](#spin-new-songs-one-after-another)
- [Bắt đầu từ một ví dụ](#start-from-an-example)
- [Nghe và tải xuống](#listen-and-download)
- [Tạm dừng, dừng và tạo lại](#pause-stop-and-regenerate)
- [Bản nhạc](#the-score)
- [Làm bản cover của một bài hát](#cover-a-song)
- [Studio](#the-studio)
- [Đổi hoặc nhân bản giọng](#change-or-clone-a-voice)
- [Hình bìa](#artwork)
- [Trình chỉnh sửa](#the-editor)
- [Video âm nhạc](#music-videos)
- [Thư viện](#the-library)
- [Cài đặt](#settings)
- [Trợ lý AI](#ai-assistants)
- [Thú cưng trên màn hình](#the-desktop-pet)
- [Dừng ACE Music](#stop-ace-music)
- [Cửa sổ máy tính và khay hệ thống](#the-desktop-window-and-the-tray)
- [Khi có sự cố](#when-something-is-wrong)

<a id="open-it"></a>

## Mở trang

Dùng ứng dụng máy tính, hoặc mở cùng trang trong trình duyệt trên máy tính này.

| Bạn có | Làm thế này |
| --- | --- |
| Ứng dụng máy tính | Mở **ACE Music**. Ứng dụng khởi động dịch vụ và hiển thị trang khi các mô hình đã sẵn sàng. |
| Chỉ có lệnh | Chạy `acemusic service start`, rồi mở `http://127.0.0.1:23765` trong trình duyệt. `acemusic ps` in ra địa chỉ nếu đó là một địa chỉ khác. |

Trang có sẵn bằng tiếng Anh, tiếng Đức, tiếng Trung, tiếng Nhật, tiếng Hàn, tiếng Tây Ban Nha, tiếng Pháp, tiếng Bồ Đào Nha Brazil, tiếng Nga, tiếng Ả Rập (bố cục từ phải sang trái), tiếng Hindi và tiếng Thổ Nhĩ Kỳ. Trang theo ngôn ngữ ưu tiên của trình duyệt. Đổi ngôn ngữ trong **Cài đặt** › **Chung**. Trình duyệt nhớ lựa chọn đó. Một liên kết cũng có thể đặt ngôn ngữ: `?lang=ja` mở trang bằng tiếng Nhật và lưu lựa chọn đó.

<a id="the-first-start-of-the-desktop-app"></a>

## Lần khởi động đầu tiên của ứng dụng máy tính

Thiết lập kiểm tra máy tính của bạn, tải xuống các mô hình bạn chọn và khởi động dịch vụ.

Lần đầu tiên, ứng dụng đi qua bốn bước:

1. **Máy tính này.** Card đồ họa, bộ nhớ của nó và bộ nhớ hệ thống.
2. **Cách các mô hình sẽ chạy.** Cấu hình được chọn cho card đó. **Tự chọn** mở các lựa chọn; **Quay lại khuyến nghị** bỏ lựa chọn của bạn.
3. **Tệp mô hình.** Chọn một thư mục và [chọn các mô hình](MODELS.md). Thiết lập hiển thị dung lượng tải xuống khi có. Bạn có thể dừng và tiếp tục tải xuống. **Môi trường Python** cho biết các gói Python của chương trình, vài gigabyte, sẽ nằm ở đâu; **Thay đổi** đặt chúng lên một ổ đĩa khác. Để làm bài hát mà không cần mô hình, nhấn **Dùng trực tuyến** ở trên cùng, nút này xuất hiện khi thư mục chưa có mô hình âm nhạc nào: Thiết lập đi tiếp tới bước khởi động, và trang yêu cầu [khóa API ACE Music](#songs-made-online) của bạn.
4. **Khởi động.** Ứng dụng chuẩn bị môi trường Python và khởi động dịch vụ, hiển thị thời gian đã dùng và nhật ký. Nếu một bước thất bại, thông báo cho biết lý do và **Thử lại** chạy lại bước đó.

Trên trang, chọn **Bài hát**, **Giọng nói** hoặc **Âm thanh** phía trên trình chỉnh sửa. Mỗi tác vụ giữ bản nháp riêng. Mở menu mô hình để xem các liên kết giấy phép. Trong **Cài đặt**, bật **Giảm chuyển động và tắt cuộn mượt** để cuộn ngay lập tức và tắt hiệu ứng phát sáng của trình phát.

Lần khởi động đầu tiên tải xuống các gói Python và các mô hình, nên mất một lúc. Các lần khởi động sau đi thẳng tới trang. **Thiết lập…** trong menu ứng dụng mở lại các bước này.

<a id="the-screen"></a>

## Màn hình

Mọi thứ nằm trên một trang: trình chỉnh sửa, thư viện, bài hát hiện tại và trình phát. Trên điện thoại hoặc trong cửa sổ hẹp, các phần xếp chồng dưới nhau.

<details>
<summary>GIF · Chuyển giữa Bài hát, Giọng nói và Âm thanh (16 giây)</summary>

<p align="center"><img src="../../../images/switch-tasks.gif" alt="Chuyển giữa Bài hát, Giọng nói và Âm thanh" width="100%"></p>

</details>

<p align="center"><img src="../../../images/app-page.png" width="900" alt="Trang: Bài hát, Giọng nói và Âm thanh ở bên trái, Thư viện ở giữa, Bài hát hiện tại ở bên phải, trình phát dọc theo phía dưới"></p>

<p align="center">Chọn <b>Bài hát</b>, <b>Giọng nói</b> hoặc <b>Âm thanh</b> ở bên trái. Mô hình đang hoạt động quyết định các ô nhập. Thư viện, chi tiết và trình phát dùng chung.</p>

Thanh trên cùng hiển thị trạng thái của các mô hình và của bài hát hiện tại:

| Thanh trên cùng | Ý nghĩa |
| --- | --- |
| Chấm xanh, **Sẵn sàng** | Các mô hình đã được nạp. Trong lúc nạp, thanh hiển thị **Đang khởi động** và **Tạo** bị tắt. |
| **4-bit**, **8-bit**, **BF16** | Độ chính xác của mô hình ngôn ngữ, trong menu mở ra khi bạn nhấp vào trạng thái. Trên Mac, chọn một độ chính xác khác ở đó và nhấn **Nạp lại mô hình**. |
| **Cài đặt** | Ngôn ngữ, mô hình, thư mục, bản cập nhật, nhật ký và dừng dịch vụ: [Cài đặt](#settings) |

Bài hát đang xếp hàng, đang được làm hay đang tạm dừng được ghi dưới tiêu đề của nó trong trình phát.

<a id="make-a-song"></a>

## Làm một bài hát

Mô tả một bài hát, thêm lời bài hát nếu bạn có, và Flash sẽ viết và hát bài đó.

<details>
<summary>GIF · Viết mô tả và lời bài hát, nhấn Tạo, nghe trong khi bài hát vẫn đang được làm và xem bản nhạc của nó (19 giây)</summary>

<p align="center"><img src="../../../images/app-page.webp" alt="Viết mô tả và lời bài hát, nhấn Tạo, nghe trong khi bài hát vẫn đang được làm và xem bản nhạc của nó" width="100%"></p>

</details>

1. Trong **Mô tả**, nói bài hát nên nghe như thế nào: phong cách, nhạc cụ, tâm trạng, giọng hát, nhịp độ.
2. Trong **Lời bài hát**, viết lời. Đặt các thẻ đoạn như `[Verse]` và `[Chorus]` trên dòng riêng. Để trống nếu muốn nhạc không lời.
3. Nhấn **Tạo**.

Để xem kế hoạch trước, mở **Cài đặt tạo** trong Flash và chọn **Bản nhạc + âm thanh** dưới **Đầu ra**. Dưới **Kế hoạch**, nhấp **Xem trước kế hoạch**. Kế hoạch xuất hiện bên dưới lời bài hát: kiểm tra giọng và độ dài, đổi **BPM** rồi nhấp **Tạo**.

Bài hát xuất hiện trong thư viện và trở thành bài hát hiện tại. Mô hình trước tiên viết một kế hoạch (nhịp độ, giọng, nhịp, độ dài, ngôn ngữ), hiển thị ở đầu **Bài hát hiện tại**, rồi mới viết nhạc. Khi **Phát trong khi tạo** đang bật, trình phát có thể bắt đầu ngay khi phần âm thanh đầu tiên sẵn sàng, trong khi phần còn lại vẫn đang được viết.

| Dưới lời bài hát | Ý nghĩa |
| --- | --- |
| **Cài đặt tạo** | Mọi thứ khác có thể dặn mô hình. Dòng này nêu những gì bạn đã thay đổi. |
| **−** 1 **+** | Số bài hát cần làm từ mô tả này, mỗi bài với một hạt giống khác |

**Cài đặt tạo** mở một cửa sổ với những gì mô hình đã nạp cung cấp, nên cửa sổ ngắn hơn với một số mô hình. Các trường trống do mô hình quyết định, và **Đặt lại về mặc định** hoàn tác các thay đổi của bạn.

<p align="center"><img src="../../../images/app-options.jpg" width="760" alt="Cài đặt tạo, với nội dung cần tạo, độ dài mục tiêu và phát trong khi tạo"></p>

| Nhóm | Cài đặt | Ý nghĩa |
| --- | --- | --- |
| **Đầu ra** | **Âm thanh** / **Bản nhạc + âm thanh** / **Bản nhạc** | **Bản nhạc + âm thanh** viết một bản nhạc trước rồi viết nhạc theo bản nhạc đó; **Bản nhạc** chỉ viết bản nhạc. YuE2 chọn ở đây xem bản nhạc của nó có hợp âm hay không. |
| | **Độ dài mục tiêu (giây)** | Số giây, tối đa 600 |
| | **Phát trong khi tạo** | Bật: nghe bài hát trong khi nó được làm. Tắt: âm thanh được kết xuất một lần ở cuối. |
| **Kế hoạch** | **Xem trước kế hoạch** | Chỉ viết kế hoạch. Sửa nó bên dưới lời bài hát, rồi tạo. |
| | **BPM**, **Giọng**, **Nhịp**, **Ngôn ngữ** | Cố định nhịp độ, giọng (`A minor`), nhịp (`4/4`) hoặc ngôn ngữ (`en`) |
| | **Suy nghĩ** | Chỉ ACE-Step 1.5. Tắt: mô hình ngôn ngữ chỉ viết kế hoạch. |
| **Âm thanh** | **Bộ giải DiT**, **Số bước DiT**, **Hướng dẫn DiT**, **Tính lại phần đuôi** | Cách mô hình âm thanh kết xuất. Các mặc định là những giá trị đã được kiểm thử. |
| **Nâng cao** | **Hạt giống (-1 cho ngẫu nhiên)** | −1 rút một hạt giống ngẫu nhiên. Cùng hạt giống với cùng cài đặt cho ra cùng một bài hát. |
| | **Đồng thời (số bài hát cùng lúc)** | Số bài hát có thể được tạo cùng lúc, từ 1 đến 4 |
| | **Độ dài tối đa (giây)** | Bài hát kết thúc muộn nhất tại đó |
| | **Làm mới bản nhạc** | Tần suất bản nhạc được vẽ lại trong khi nó đang được viết |
| | **Lấy mẫu mô hình ngôn ngữ** | Nhiệt độ, top-k, top-p và mức phạt lặp lại cho kế hoạch, bản nhạc và nhạc |

Các mô hình cho giọng nói và hiệu ứng âm thanh có giọng, tông và tốc độ của chúng trong biểu mẫu, và phần còn lại trong cùng cửa sổ.

<a id="write-lyrics-and-descriptions"></a>

## Viết lời bài hát và mô tả

Một mô hình ngôn ngữ trên máy tính của bạn biến một câu thành cả một bài hát, mở rộng một mô tả, và viết hoặc sửa lời bài hát, mà không cần internet.

<p align="center"><img src="../../../images/app-write.jpg" width="900" alt="Biểu mẫu bài hát ở chế độ Đơn giản, với một câu, và ở chế độ Nâng cao, với các thẻ dưới mô tả và gợi ý dưới lời bài hát"></p>

Công tắc phía trên biểu mẫu bài hát quyết định bạn tự viết bao nhiêu:

| Công tắc | Bạn điền gì |
| --- | --- |
| **Đơn giản** | Một câu trong **Mô tả bài hát**, chẳng hạn *một bài dân ca cho bà của tôi, giọng nam*. **Tạo** viết mô tả và lời bài hát, rồi làm bài hát. **Không lời** làm nhạc không có lời và không cần mô hình ngôn ngữ. |
| **Nâng cao** | Mọi trường, như trong [Làm một bài hát](#make-a-song). Trang bắt đầu ở đây, và cũng hiển thị những gì **Đơn giản** đã viết. |

Trong **Nâng cao**, một mô hình ngôn ngữ giúp ở từng trường:

- **Mở rộng** viết mô tả ra đầy đủ. Các thẻ bên dưới nó đi theo những gì đã có: nhấp một thẻ để thêm nó, hoặc các mũi tên để xem thẻ khác.
- **Viết lời bài hát** hỏi bài hát nói về điều gì; để trống, nó dựa theo mô tả. Khi đã có lời bài hát, nút thành **Sửa lời bài hát**: nói điều cần thay đổi, hoặc nhấp một gợi ý như **Điệp khúc ngắn hơn**.
- **Hoàn tác** đưa lại những gì đã có trước đó.

<a id="the-model-that-writes"></a>

### Mô hình viết lời

Nhấp **Chọn một mô hình** rồi **Tải xuống và thiết lập các mô hình**: ứng dụng máy tính mở Thiết lập tại **Viết lời bài hát**. Trong trình duyệt, tải xuống một mô hình trong **Cài đặt** › **Trợ lý AI**.

| Mô hình | Tải xuống | Dành cho |
| --- | --- | --- |
| Qwen3.5 4B | 2.7 GB | Máy tính ít bộ nhớ |
| Qwen3.5 9B | 5.7 GB | Được khuyến nghị |
| Qwen3.8 27B | 16.6 GB | Lời bài hát chi tiết hơn, cho máy tính nhiều bộ nhớ hơn |
| Qwen4 35B-A3B | 35.2 GB | Lời bài hát hay nhất trong các thử nghiệm của chúng tôi, cho máy tính rất nhiều bộ nhớ |

ACE Music chạy chúng bằng [llama.cpp](https://github.com/ggml-org/llama.cpp), chương trình được tải xuống cùng mô hình đầu tiên. Mô hình được nạp khi có việc cần viết và rời khỏi bộ nhớ trước khi một bài hát được làm; bài hát chờ câu trả lời đang được viết. Trong khi card đồ họa không còn chỗ, mô hình viết trên bộ xử lý. Trên máy tính không có bản dựng llama.cpp, `ACEMUSIC_LLAMA_SERVER` nêu một `llama-server` của riêng bạn.

Bạn cũng có thể viết bằng một mô hình bạn đã có:

- **ACE-Step 1.5** tự viết lời cho các bài hát của nó trong khi nó là mô hình bài hát được chọn. Nó không thể sửa lời bài hát đã có.
- Các mô hình của [Ollama](https://ollama.com) và [LM Studio](https://lmstudio.ai) được liệt kê trong khi các chương trình đó đang chạy. Các mô hình của Ollama chạy trên đám mây của nó thì không.
- llama.cpp, vLLM và các chương trình khác dùng giao thức OpenAI được nhập trong **Cài đặt** › **Trợ lý AI** › **Một địa chỉ khác**. Nếu địa chỉ đó là một máy tính khác, những gì bạn viết sẽ đi tới đó.

<a id="spin-new-songs-one-after-another"></a>

## Spin: bài hát mới nối tiếp nhau

**Spin**, thẻ ngay dưới **Bài hát**, liên tục viết và phát các bài hát mới, và bạn thay đổi nguyên liệu làm nên chúng trong khi nghe. Nó cần mô hình Flash hoặc một [mô hình trực tuyến](#songs-made-online).

<p align="center"><img src="../../../images/spin-page.jpg" width="900" alt="Một bài hát đang phát trong Spin: các nguyên liệu ở giữa, các bài hát đã phát ở bên trái, mọi thứ có thể thêm ở bên phải"></p>

1. Chọn một đĩa để bắt đầu, hoặc **Spin mới** để tự chọn nguyên liệu. Để bắt đầu từ một bài hát bạn đã có, nhấn **Spin** trên bài hát đó.
2. Các nguyên liệu nằm ở giữa trình phát. Chạm vào một nguyên liệu để thay đổi nó, hoặc trượt dọc theo nó để tăng hoặc giảm lượng của nó. **Thêm** đưa vào thể loại, nhạc cụ, lời bài hát và nhạc từ thư viện của bạn; gõ bất cứ thứ gì không có trong danh sách.
3. Một thay đổi không bao giờ chạm tới bài hát đang phát. Bài hát tiếp theo được viết từ hỗn hợp mới ngay lập tức, và **Bài hát tiếp theo** đưa bạn tới nó. Bài hát sau bài hiện tại được viết trước, nên thường bắt đầu ngay. Nếu nó chưa sẵn sàng khi bạn nhấn **Bài hát tiếp theo**, nhạc vẫn phát tiếp, nút hiển thị thời gian cần chờ, và bài hát mới tự tiếp quản.

| Nguyên liệu | Bạn có thể thay đổi gì |
| --- | --- |
| Thể loại, nhạc cụ | Độ mạnh của nó. Thể loại mạnh nhất dẫn dắt |
| Không khí | Một điểm giữa tối và sáng, yên tĩnh và tràn đầy năng lượng |
| Giọng hát | Nữ, nam, song ca hoặc không lời; ngôn ngữ của lời bài hát, cao độ và âm sắc |
| Tốc độ | Một mặt số từ 50 đến 200 BPM: kéo kim, hoặc chọn một trong năm mức và để thể loại quyết định |
| Giọng | Trưởng, thứ, hoặc một trong 24 giọng |
| Nhịp điệu | Đều, bốn phách đều, swing, đảo phách, nửa nhịp, valse hoặc 6/8 |
| Thẻ | Từ của riêng bạn, chẳng hạn *tape warmth*. Tab **Của tôi** giữ tối đa 300 thẻ; **Quản lý thẻ** đổi tên và xóa chúng |
| Lời bài hát | Một chủ đề, hoặc một dòng của riêng bạn mở đầu mọi điệp khúc |
| Nhạc | Một bài hát hoặc danh sách phát từ thư viện của bạn. Thấp: **Lấy cảm hứng từ**, chỉ phong cách của nó. Trung bình: **Bản cover lỏng**, lời bài hát của nó với giai điệu mới. Cao: **Bản cover**, giai điệu và lời bài hát của nó trong phong cách mới |

Trong cửa sổ rộng, các bài hát bạn đã nghe đứng ở bên trái và mọi thứ bạn có thể thêm ở bên phải, nơi một cú nhấp là đủ. Thanh dọc phía dưới di chuyển trong bài hát và đặt âm lượng; phím cách tạm dừng.

Một bản cover cần một bản nhạc. Bài hát không có bản nhạc sẽ được SheetSage2 chép lại; nếu chương trình đó chưa được cài, trang sẽ đề nghị cài và bài hát trở thành một bản cover lỏng.

Đồng hồ mở các bài hát bạn đã nghe, nơi bạn cũng có thể quay lại một hỗn hợp trước đó. Dấu trang ở trên cùng lưu hỗn hợp thành một đĩa, trong trình duyệt này. Mặt trăng dừng Spin sau một lúc. Sau 30 giây không chạm, mọi thứ trừ hình ảnh mờ dần, và bất kỳ chuyển động nào cũng đưa nó trở lại. Khung bên cạnh mặt trăng làm điều này ngay lập tức và chỉ để lại **hình ảnh và nhạc**, trên toàn màn hình khi có thể: di chuyển con trỏ hoặc chạm để xem các điều khiển phát trong giây lát, và nhấn Esc hoặc khung lần nữa để đưa mọi thứ trở lại. Mũi tên ở trên cùng bên trái quay lại trang, và Spin vẫn phát tiếp; **Kết thúc Spin này** nằm dưới **Thêm**. Phát một bài hát không do Spin làm cũng kết thúc nó.

**Thêm** cũng lưu 15 giây hay nhất của bài hát thành một video dọc, trong các [chủ đề](#music-videos) phù hợp với nó, và việc nghe vẫn tiếp diễn trong lúc đó.

Nút phim bên cạnh thích và không thích, và **Video** trên mọi bài hát bạn đã nghe, mở bài hát đó thành một [video âm nhạc](#music-videos), với các chủ đề phù hợp với nó. Mũi tên đưa bạn trở lại Spin, nơi bài hát tiếp tục từ cùng vị trí.

Lời bài hát được ghép từ các dòng đã viết sẵn bằng tiếng Trung hoặc tiếng Anh, không phải bởi một mô hình ngôn ngữ, nên các dòng quay lại sau một lúc.

Các bài hát được giữ trong một không gian làm việc tên là **Spin** và thường chiếm 50 đến 150 MB mỗi bài, tùy độ dài. Bài hát đã viết trước và bị thay thế trước khi bạn nghe sẽ bị xóa. Với **Chỉ giữ các bài hát đã thích**, bài hát không có lượt thích và không nằm trong danh sách phát nào sẽ bị xóa sau khi hai bài nữa đã phát. Tính năng này tắt lúc đầu. Khi bạn quay lại trang, thư viện hiển thị không gian làm việc này, với một nút quay lại không gian làm việc bạn có trước đó. Các bài hát bạn làm bằng **Tạo** vẫn đi vào không gian làm việc đó.

<a id="songs-made-online"></a>

## Bài hát làm trực tuyến

**API ACE Music** làm bài hát bằng **ACE Music V1** và **V1.1 Preview** trên máy chủ riêng của nó. Bạn không cần mô hình và không cần card đồ họa, chỉ cần một khóa API. Mỗi bài hát được tính phí vào khóa đó theo [giá hiện tại](https://acemusic.ai/api-docs/pricing/).

1. Lấy một khóa trên [trang nhà phát triển ACE Music](https://acemusic.ai/developer/keys/).
2. Mở menu mô hình bên cạnh **ACE Music** và chọn **V1** hoặc **V1.1 Preview**. Lần đầu tiên, trang yêu cầu khóa. Khóa chỉ được giữ trên máy tính này và có thể thay đổi trong **Cài đặt** › **Nhà cung cấp**.
3. Xác nhận khởi động lại. Rồi viết mô tả và lời bài hát và nhấn **Tạo**, như với bất kỳ bài hát nào. Khi **Phát trong khi tạo** đang bật, nó phát trong khi đang được làm.

Các mô hình trên máy tính này không bao giờ cần khóa. Để quay lại một mô hình như vậy, chọn nó trong cùng menu. Khi không có khóa, trang cũng đề nghị **Dùng một mô hình trên máy tính này**.

| | V1 | V1.1 Preview |
| --- | --- | --- |
| Mô tả, lời bài hát | Có | Có |
| Độ dài | 30 đến 360 giây, hoặc để mô hình quyết định | 30 đến 360 giây, hoặc để mô hình quyết định |
| Theo một [bản nhạc](#cover-a-song) | Không | Có |

Đặt nhịp độ, giọng và nhịp vào mô tả: API không có trường cho chúng. Nó cũng không có hạt giống, nên cùng yêu cầu cho ra một bài hát khác. LoRA, sửa kế hoạch, làm lại và sửa một phần của bài hát cần một mô hình trên máy tính này.

Độ dài là một mục tiêu: bài hát ít lời bài hát có thể kết thúc sớm hơn. Một bản nhạc ABC thông thường với một giai điệu được gửi làm dòng giọng hát. Bản nhạc có nhiều bè cần các tên `Vocal` và `Ins`, như bản nhạc của các bản cover và của V1 Flash. Bản nhạc không đọc được sẽ bị từ chối kèm dòng liên quan và không bị tính phí.

**Những gì được gửi.** Mô tả, lời bài hát và, đối với một bản cover, bản nhạc đi tới API ACE Music, nơi [điều khoản](https://acemusic.ai/api-terms/) của nó áp dụng. Các bản ghi đã tải lên và phần còn lại của thư viện của bạn ở lại trên máy tính này: đối với một bản cover, bản ghi được biến thành bản nhạc tại đây.

**Những gì bị tính phí.** Một bài hát được đặt một lần. **Tạm dừng**, mất kết nối hoặc khởi động lại dịch vụ không bao giờ đặt lại nó: tiếp tục bài hát, và bài đã hoàn thành sẽ được lấy về. **Dừng** không thể rút lại một đơn đặt, nên bài hát bạn dừng vẫn bị tính phí. Bài hát thất bại trên máy chủ thì không. Một loạt bốn bài bị tính phí như bốn bài hát.

**Trong Spin**, mỗi bài hát bạn nghe là một đơn đặt. Spin chỉ yêu cầu bài tiếp theo khi gần cuối bài hiện tại, hoặc khi bạn nhấn **Bài hát tiếp theo**. Bài hát tiếp theo đã được đặt sẽ được phát ngay cả khi bạn thay đổi hỗn hợp; thay đổi được nghe trong bài hát sau đó. Nếu bạn đóng màn hình Spin, bài hát hiện tại vẫn phát tiếp, và Spin kết thúc cùng nó hoặc cùng bài đã được đặt: không có gì được đặt ngoài tầm nhìn. Sau một giờ Spin tự dừng. Dùng mặt trăng để chọn thời gian khác.

<a id="start-from-an-example"></a>

## Bắt đầu từ một ví dụ

Thư viện prompt có 200 mô tả sẵn sàng, hầu hết kèm lời bài hát, và nó cũng giữ các prompt của riêng bạn.

<details>
<summary>GIF · Tìm trong thư viện prompt và dùng một ví dụ (9 giây)</summary>

<p align="center"><img src="../../../images/flash-prompts.gif" alt="Tìm trong thư viện prompt và dùng một ví dụ" width="100%"></p>

</details>

<p align="center"><b>Thư viện prompt.</b> 200 ví dụ bằng 30 ngôn ngữ, được lọc theo văn bản, ngôn ngữ và phong cách. <b>Dùng</b> điền mô tả và lời bài hát; nhấp vào văn bản sẽ hiển thị lời bài hát trước.</p>

Ba nút ở đầu **Bài hát**:

| Nút | Nó làm gì |
| --- | --- |
| Xúc xắc | Điền một ví dụ ngẫu nhiên |
| Sách | Mở thư viện prompt: **Ví dụ** đi kèm ACE Music, và **Của tôi**, những prompt bạn đã lưu |
| Dấu trang | Lưu mô tả và lời bài hát bạn đã gõ thành một prompt của riêng bạn |

Các prompt đã lưu có thể được đổi tên, sửa và xóa dưới **Của tôi**. Lệnh dùng chung chúng: `acemusic examples --mine`.

<a id="listen-and-download"></a>

## Nghe và tải xuống

Phát một bài hát trong khi nó đang được làm, lưu nó thành tệp âm thanh, hoặc dùng lại các đầu vào của nó cho bài tiếp theo.

<details>
<summary>GIF · Lưu đầu vào thành JSON và thử một phong cách mới với cùng lời bài hát (11 giây)</summary>

<p align="center"><img src="../../../images/flash-reuse.gif" alt="Lưu đầu vào thành JSON và thử một phong cách mới với cùng lời bài hát" width="100%"></p>

</details>

Để thử một bản phối khác, chọn **Dùng lại đầu vào** và thay đổi mô tả. **Xuất đầu vào JSON** lưu các đầu vào vào một tệp. Để khôi phục chúng sau này, dùng **Nhập đầu vào JSON** hoặc thả tệp lên trang.

Trình phát ở phía dưới phát bài hát hiện tại: phát và tạm dừng, bài hát trước và tiếp theo, lùi 10 giây, từ đầu, và thích hoặc không thích. Trong khi một bài hát đang được tạo, trang hiển thị số giây đã sẵn sàng để phát.

Trong **Bài hát hiện tại**:

| Điều khiển | Nó làm gì |
| --- | --- |
| Tiêu đề | Sửa nó để đổi tên bài hát |
| **Tải xuống** | Lưu bài hát ở định dạng bạn đã chọn lần trước: FLAC (không mất dữ liệu), MP3 (320 kbps), WAV (24-bit), M4A (AAC), Opus hoặc Ogg Vorbis. Mũi tên ở góc của nó chọn một định dạng khác. M4A cần FFmpeg, trừ trên Mac. |
| **Làm bản cover** | Mở bản nhạc của bài hát, để [làm bản cover](#cover-a-song) |
| **Video** | Làm một [video âm nhạc](#music-videos) |
| **Stem** | Mở bài hát trong [Studio](#the-studio) |
| **Sao chép** | Sao chép mô tả hoặc lời bài hát |
| **Thêm** › **Dùng lại đầu vào** | Đưa mô tả, lời bài hát và cài đặt của bài hát này trở lại **Bài hát** |
| **Thêm** › **Spin** | Bắt đầu [Spin](#spin-new-songs-one-after-another) từ bài hát này |
| **Thêm** › **Lưu mô tả và lời bài hát của bài hát này thành một prompt** | Lưu mô tả và lời bài hát của bài hát này thành một prompt |
| **Thêm** › **Đổi hình bìa** | Thay ảnh bìa bằng một hình của bạn, hoặc [vẽ những hình mới](#artwork) trên máy tính này |
| **Thời gian các giai đoạn** | Mô hình ngôn ngữ, DiT và bộ giải mã mất bao lâu, và nhật ký |

<a id="pause-stop-and-regenerate"></a>

## Tạm dừng, dừng và tạo lại

Tạm dừng hoặc kết thúc một bài hát đang được làm, hoặc giữ phần đầu của một bài hát và viết lại phần còn lại.

<details>
<summary>GIF · Giữ 45 giây đầu và tạo lại phần còn lại (11 giây)</summary>

<p align="center"><img src="../../../images/flash-retake.gif" alt="Giữ 45 giây đầu và tạo lại phần còn lại" width="100%"></p>

</details>

Bên cạnh **Tạo**, nút tạm dừng tạm dừng bài hát đang được làm và biến thành **Tiếp tục**; nút dừng kết thúc nó. Bài hát đã dừng giữ phần âm thanh nó có và có thể được phát và tải xuống.

**Sửa bài hát này** trong **Bài hát hiện tại** thay đổi một bài hát trên dạng sóng của nó. Mỗi lần sửa tạo một bài hát mới trong thư viện; bản gốc vẫn ở lại.

| Chế độ | Chỉ vào đâu | Nó làm gì |
| --- | --- | --- |
| **Viết lại** | Kéo qua một đoạn | Viết lại đoạn đó và giữ phần còn lại |
| **Tiếp tục** | Nhấp một điểm | Giữ bài hát tới đó và viết lại mọi thứ sau nó. Cũng hoạt động trên bài hát đã dừng |
| **Chèn** | Nhấp một điểm | Thêm nhạc mới tại đó, dài bằng **Độ dài của đoạn mới** |
| **Cắt** | Kéo qua một đoạn | Lấy nó ra và nối các đầu lại |
| **Biến đổi** | Không gì | Làm lại toàn bộ âm thanh với cùng giai điệu và lời. Hạ **Độ mạnh biến đổi** để ở gần bài hát hơn |

- Kéo một cạnh của vùng chọn để điều chỉnh nó, hoặc kéo phần giữa của nó để di chuyển nó. Nút phát bên dưới dạng sóng phát vùng chọn, hoặc bốn giây trước và sau một điểm.
- Để thay đổi lời, sửa dòng đó trong **Lời bài hát cho phiên bản mới** và bắt đầu đoạn tại nơi dòng bắt đầu.
- **Thời gian chính xác và tùy chọn** có các thời gian tính bằng giây, độ dài của một đoạn được viết lại và **Hạt giống mới**. **Bài hát tiếp tục với** là dòng được hát ngay sau đoạn: mô hình khi đó đọc những gì theo sau, nên đoạn mới kết thúc tại nơi lời tiếp theo bắt đầu. Nó được đặt khi bạn thay đổi lời bên trong một khổ; nếu không, tự chọn dòng. Điều này quan trọng nhất trên các bài hát đã tải lên.
- Một đoạn không thể được viết lại từ khoảnh khắc đầu tiên của một bài hát, vì mô hình cần nhạc để tiếp tục từ đó.
- Bài hát đã tải lên cần một mô tả và bộ mã hóa âm thanh, thứ trang đề nghị tải xuống với lần sửa đầu tiên. Bài hát được phân tích trước lần sửa đó.

Hai nút dưới **Sửa bài hát này** so sánh chúng một khi bài hát mới là bài hiện tại:

| Nút | Nó làm gì |
| --- | --- |
| **Bản này** / **Bản gốc** | Hiển thị phiên bản bạn nghe; nhấn nó để chuyển sang phiên bản kia |
| **Lặp đoạn cắt** | Lặp lại các giây quanh điểm cắt |

[Hướng dẫn CLI](CLI.md) liệt kê các giới hạn.

<a id="remix-a-song"></a>

## Remix một bài hát

**Remix**, dưới **Thêm** trong **Bài hát hiện tại**, làm lại một bài hát theo một phong cách khác. Bài hát đi vào **Bài hát tham chiếu** cùng bản nhạc của nó, và lời của nó điền vào lời bài hát nếu trường đó trống. Viết phong cách mới trong mô tả và nhấn **Tạo**.

- **Tốc độ** phát bài hát từ 50% đến 150% nhịp độ của chính nó. Bên cạnh thanh trượt là nhịp độ đọc từ bản nhạc và nhịp độ mới. Một nhịp độ trong mô tả, chẳng hạn "124 BPM", hoặc trong trường **BPM** của kế hoạch, cũng được tính trong khi thanh trượt ở 100%: giai điệu khi đó giữ nhịp gần nhất, nên bài hát ở 74 BPM trở thành bài ở 148 mà không bị hát nhanh gấp đôi.
- **Giữ** là giai điệu và hợp âm, hoặc chỉ giai điệu, điều này để hợp âm cho mô hình.
- **Không lời: một nhạc cụ chơi giai điệu** làm một phiên bản không có tiếng hát. Trong **Đơn giản**, công tắc **Không lời** làm điều tương tự.
- **Theo mô tả của tôi từng chữ** đang bật cho một bản remix. Không có nó, mô hình viết phiên bản mô tả của riêng nó, điều này có thể trôi sang một phong cách khác.

[Hướng dẫn CLI](CLI.md) có thêm về những gì cần mong đợi.

<a id="voice-and-style-from-other-songs"></a>

## Giọng và phong cách từ các bài hát khác

**Ca sĩ** và **Phong cách** trong Tạo lấy giọng và phong cách của một bài hát mới từ các bài hát khác. Nhấp một mục để chọn một bài hát trong thư viện hoặc một tệp âm thanh, hoặc thả nó vào đó; menu trên thẻ của bài hát thay đổi mục đích sử dụng của nó. **Cùng ca sĩ** và **Cùng phong cách**, dưới **Thêm** trong **Bài hát hiện tại**, điền chúng bằng bài hát hiện tại.

- **Ca sĩ** cần lời bài hát cho bài hát mới. Lần đầu tiên một bài hát được chọn, giọng hát của nó được tách ra và lời của nó được đọc, việc này mất một phút hoặc hơn nếu không có bản dựng GPU của audio.cpp. Nếu không có bộ nhận dạng nào được cài, trang yêu cầu lời của đoạn. Nó tắt trong khi một bài hát tham chiếu được đặt, vì một giọng không thể theo một bản nhạc cho sẵn.
- **Phong cách** có hai công tắc, **Trong ô tham chiếu** và **Như một lượt trò chuyện trước đó**. Dùng một trong hai hoặc cả hai.
- **Đoạn** hiển thị 20 giây nào được lấy: lựa chọn của chương trình cho tới khi bạn mở nó và kéo cửa sổ qua dạng sóng. Nhấn phát để nghe chúng. Một giọng kết thúc tại nơi tiếng hát tạm dừng, nên nó có thể ngắn hơn một chút. **Chọn tự động** quay lại.

Cả hai đều cần Flash và bộ mã hóa âm thanh. [Hướng dẫn CLI](CLI.md) có thêm về những gì cần mong đợi.

<a id="the-score"></a>

## Bản nhạc

Đọc, sửa và xuất giai điệu và hợp âm của một bài hát, và làm một bài hát mới từ các thay đổi của bạn.

<details>
<summary>GIF · Đổi A thành Amaj7 trong ABC và kiểm tra hợp âm trên khuông nhạc (16 giây)</summary>

<p align="center"><img src="../../../images/flash-score.gif" alt="Đổi A thành Amaj7 trong ABC và kiểm tra hợp âm trên khuông nhạc" width="100%"></p>

</details>

Bài hát làm bằng **Bản nhạc + âm thanh** hoặc **Bản nhạc** có một bản nhạc, hiển thị trong **Bản nhạc** ở ba chế độ xem:

| Chế độ xem | Hiển thị |
| --- | --- |
| **Cuộn** | Một piano roll. Kéo một nốt để di chuyển nó, nhấn Delete để xóa nó, nhấp đúp để thêm một nốt. |
| **Khuông nhạc** | Bản nhạc viết trên khuông |
| **ABC** | Bản nhạc dưới dạng văn bản, bằng [ký hiệu ABC](https://abcnotation.com/). Sửa nó và nhấn **Áp dụng thay đổi**. |

Nút phát dưới bản nhạc phát riêng các nốt, không có bài hát.

| Nút | Nó làm gì |
| --- | --- |
| **Tạo âm thanh** | Làm một bài hát mới theo bản nhạc như hiện tại, với các sửa đổi của bạn |
| **Làm lại từ ô nhịp này** | Giữ bản nhạc tới ô nhịp tại vị trí phát và viết lại phần còn lại |
| **Nhập** | Nạp một bản nhạc từ tệp `.abc` |
| **Xuất ABC** / **Xuất SVG khuông nhạc** | Lưu bản nhạc thành văn bản ABC, hoặc bản nhạc khuông thành một hình |

<a id="cover-a-song"></a>

## Làm bản cover của một bài hát

Một bản cover giữ giai điệu và hợp âm của một bài hát và cho nó một bản phối mới.

<details>
<summary>GIF · Thêm một bài hát tham chiếu và nâng giọng hát lên một quãng tám (13 giây)</summary>

<p align="center"><img src="../../../images/flash-cover.gif" alt="Thêm một bài hát tham chiếu và nâng giọng hát lên một quãng tám" width="100%"></p>

</details>

1. Khi Flash được chọn, nhấp **Bài hát tham chiếu** và chọn **Chọn từ thư viện…**, hoặc kéo một bài hát từ thư viện vào đó. Để kiểm tra hoặc sửa bản nhạc của nó trước, nhấp **Làm bản cover** trong **Bài hát hiện tại**. Để làm bản cover của một bản nhạc bạn đã có, chọn **Dán ABC** trong cùng menu và dán ký hiệu ABC với một dòng `K:` và các ô nhịp đầy đủ, hoặc thả một tệp `.abc` vào đó; bản cover kéo dài bằng thời gian bản nhạc phát. Tham chiếu vẫn ở lại khi trang được nạp lại.
2. Mô tả bản phối mới và kiểm tra lời bài hát. Flash điền vào ô lời bài hát trống nếu bài hát có lời bài hát. Điều chỉnh quãng giọng hát nếu cần.
3. Nhấn **Tạo**.

Để làm bản cover của một bản ghi của riêng bạn, chọn **Chọn một tệp âm thanh** trong cùng menu.

Bài hát đã được tạo kèm một bản nhạc sẽ được làm bản cover trực tiếp. Mọi bài hát khác phải được biến thành bản nhạc trước, việc này cần SheetSage2, một bản tải xuống riêng. Lần đầu tiên, trang hiển thị các bước để cài nó; [COVER.md](COVER.md) cũng có chúng.

<a id="the-studio"></a>

## Studio

Studio là phần của [trình chỉnh sửa](#the-editor) làm việc trên các stem của một bài hát (giọng hát, trống, bass và các stem khác): nghe chúng, chép chúng thành MIDI, hát phần giọng hát bằng một giọng khác hoặc với lời mới, và lưu kết quả thành một bài hát mới. Nó hoạt động cho mọi bài hát trong thư viện, đã tạo hay đã tải lên, một khi bài hát đã hoàn thành.

<p align="center"><img src="../../../images/editor-stems.jpg" width="900" alt="Trình chỉnh sửa với một bài hát đã tháo rời: hình của nó ở trên, các stem trên các rãnh riêng, và các nốt cùng lời của giọng hát ở dưới"></p>

1. Cài một mô hình tách: trong Thiết lập của ứng dụng máy tính, chọn **Stem** trong **Thư viện mô hình** (**Thành MIDI**, **Đổi giọng**, **Tổng hợp tiếng hát** và **Giọng nói thành văn bản** liệt kê các mô hình Studio khác); từ một bản sao mã nguồn, xem [Tách stem](AUDIOCPP.md#stem-separation) và [Công cụ Studio](AUDIOCPP.md#studio-tools). Mỗi mô hình hiển thị giấy phép của nó, và giấy phép áp dụng cho những gì nó làm ra.
2. Trong **Bài hát hiện tại**, nhấp **Stem**. Chọn một **Mô hình tách** và nhấp **Tách**. HTDemucs được chọn trước, rồi BS-RoFormer. HTDemucs mất khoảng 8 giây cho một bài hát ba phút trên M5 Max. DeFormer cho 12 stem (guitar, phím, dây, hơi và nhiều hơn) nhưng chậm trên Mac: trên cùng M5 Max nó xử lý khoảng một giây âm thanh mỗi 7.3 giây, khoảng 22 phút cho bài hát đó, và DeFormer-S khoảng 9 phút (3.1 giây mỗi giây). Nó dành cho GPU, và danh sách mô hình đánh dấu nó là chậm kèm ước tính của nó cho bài hát. Các stem được giữ cùng bài hát dưới dạng Opus, nên lần thăm tiếp theo mở chúng ngay lập tức. Trong khi một mô hình làm việc, một thanh ở phía dưới đếm các đoạn nó đã hoàn thành và, sau vài đoạn, ước tính thời gian còn lại. Ước tính chỉ đếm ngược; một bước mô hình không thể đếm, hoặc một bước mà số đếm đã ngừng di chuyển, hiển thị thời gian tới nay thay vào đó.
3. Các stem khi đó nằm trên các rãnh riêng của chúng dưới bài hát, bài hát vẫn ở đó trong trạng thái tắt. Công việc của bạn được giữ thành một dự án: **Stem** mở cùng dự án vào lần tiếp theo.

Chọn bài hát hoặc một stem để xem ở bên phải những gì có thể làm với nó.

| Điều khiển | Nó làm gì |
| --- | --- |
| **Nghe**: **Bản gốc** / **Hỗn hợp stem** | Phát chính bài hát, hoặc các stem của nó như bạn đã trộn chúng, từ cùng vị trí |
| **S** / **M** và thanh trượt | Solo, tắt tiếng và âm lượng, bên cạnh tên của mỗi rãnh |
| Nút bộ trộn trên dòng thời gian | Mở một dải cho mỗi rãnh âm thanh, với fader, pan và mức, và một dải cho toàn bộ hỗn hợp |
| **Sửa nốt** | Mở piano roll dưới dòng thời gian (xem bên dưới) |
| **Chép lời bài hát** | Mở lời của giọng hát bên cạnh các nốt của nó |
| **Đổi giọng…** / **Thay bằng tiếng hát tổng hợp…** | Xem [Đổi hoặc nhân bản giọng](#change-or-clone-a-voice) |
| **Tải xuống** | Lưu stem ở định dạng tải xuống của bài hát (FLAC, MP3, WAV, AAC, Opus hoặc Ogg Vorbis) |
| **Xuất** | **WAV** lưu hỗn hợp thành một tệp, **Bài hát mới** đưa nó vào thư viện của bạn |

Các stem được cắt, di chuyển, làm mờ dần và thay đổi như mọi clip khác.

<a id="the-piano-roll"></a>

### Piano roll

**Sửa nốt** mở các nốt của một stem trong một piano roll dưới dòng thời gian; kéo cạnh trên của nó để làm nó cao hơn. Trống có một hàng cho mỗi trống (kick, snare, hi-hat và vân vân) thay vì một bàn phím. Khi một lần chép tìm thấy nhiều nhạc cụ, các nút bên tiêu đề chọn nhạc cụ cần sửa.

| Làm thế này | Để |
| --- | --- |
| Kéo một nốt | Di chuyển nó theo thời gian và cao độ; thời gian bám vào lưới **Bám** |
| Kéo cạnh phải của một nốt | Thay đổi độ dài của nó |
| Nhấp đúp | Thêm một nốt, hoặc xóa nốt dưới con trỏ |
| Công cụ bút chì | Vẽ nốt bằng cách nhấp |
| Kéo trên không gian trống | Chọn các nốt bên trong; Shift-nhấp thêm hoặc loại bỏ một nốt |
| Delete / ↑ ↓ / ← → / ⌘Z | Xóa, chuyển giọng, đẩy nhẹ và hoàn tác |
| Nhấp một phím | Nghe nốt đó |
| Con lăn / ⌘ + con lăn | Cuộn / phóng to; dải ở trên cùng hiển thị toàn bộ bài hát và vị trí của bạn |
| Nhấp thước | Di chuyển vị trí phát; **Theo dõi** giữ piano roll trên nó |

**Lưu nốt** giữ các sửa đổi của bạn cùng rãnh; các nốt riêng của bộ chép cũng được giữ, và **Hoàn lại** quay về chúng. **Chép thành MIDI** bắt đầu lại từ bản ghi. **Xuất MIDI** và **Xuất ABC** lưu các nốt như hiện tại.

**Âm thanh** / **MIDI** phát bản ghi hoặc các nốt như hiện tại, trên nhạc cụ được chọn bên cạnh nó. **Đặt lên một rãnh** biến các nốt thành âm thanh trên một rãnh riêng và tắt bản ghi; khi bạn lưu các nốt đã thay đổi, rãnh đó cũng thay đổi.

**Tách lại** bằng một mô hình khác thay thế các stem; nếu việc đó thất bại hoặc bạn hủy nó, các stem trước đó vẫn ở lại.

<a id="transcribe-to-midi"></a>

### Chép thành MIDI

**Bộ chép** liệt kê các mô hình chép đã được cài ([Công cụ Studio](AUDIOCPP.md#studio-tools)), cộng thêm một bản nhạc SheetSage2 khi [SheetSage2](COVER.md) đã được thiết lập. Mỗi rãnh bắt đầu với mô hình phù hợp với nó, và bạn có thể chọn một mô hình khác:

| Rãnh | Lựa chọn đầu tiên | Sau đó |
| --- | --- | --- |
| Giọng hát | ROSVOT | MuScriptor, dettato |
| Trống | dettato | MuScriptor |
| Toàn bộ bài hát | Bản nhạc SheetSage2 | dettato, MuScriptor |
| Các nhạc cụ khác | MuScriptor | dettato, SheetSage2 |

Các nốt được giữ cùng rãnh. **Xuất MIDI** lưu mọi nhạc cụ mô hình tìm thấy; trống đi vào kênh trống General MIDI.

Trên rãnh giọng hát chỉ giọng được giữ: khi mô hình nêu nhiều nhạc cụ, phần giọng của nó ở lại, và các nốt ngoài các đoạn hát bị loại bỏ. Ghi chú bên tiêu đề cho biết bao nhiêu nốt được giữ, chẳng hạn 592 trong 599. [Công cụ Studio](AUDIOCPP.md#studio-tools) mô tả cách các đoạn hát được tìm thấy.

<a id="lyrics"></a>

### Lời bài hát

Piano roll của một rãnh giọng hát có một bảng **Lời bài hát** bên cạnh nó. Chọn một mô hình lời bài hát và nhấp **Chép lời bài hát**: lời trở lại thành các dòng có thời gian, dòng đang được hát được đánh dấu trong khi bài hát phát, và nhấp một dòng di chuyển tới đó. Qwen3-ASR nghe 30 ngôn ngữ và các phương ngữ tiếng Trung; trên M5 Max nó mất khoảng 12 giây cho một bài hát ba phút. **Hát lời bài hát này bằng một giọng mới** mở **Thay bằng tiếng hát tổng hợp** với các dòng này làm lời, và một bài hát không có lời bài hát riêng cũng bắt đầu từ chúng.

<a id="a-new-voice-or-new-words"></a>
<a id="change-or-clone-a-voice"></a>

## Đổi hoặc nhân bản giọng

Cho giọng hát của bất kỳ bài hát nào một giọng khác, hoặc để nó hát lời mới. Một bản ghi ngắn là đủ để nhân bản một giọng: không có gì được huấn luyện, và mọi thứ chạy trên máy tính này.

<p align="center"><img src="../../../images/editor-voice.jpg" width="900" alt="Đổi giọng của một phần giọng hát trong trình chỉnh sửa: mô hình, bản ghi tham chiếu và cao độ"></p>

1. Trong **Bài hát hiện tại**, nhấp **Stem** và tách bài hát, để giọng hát của nó là một rãnh riêng.
2. Chọn giọng hát và chọn **Đổi giọng…** hoặc **Thay bằng tiếng hát tổng hợp…** ở bên phải.
3. Dưới **Giọng tham chiếu**, chọn một bài hát khác bạn đã tách, hoặc **Tải lên một bản ghi**, và nhấn **Bắt đầu**.
4. Giọng mới có một rãnh riêng và giọng trước đó bị tắt. So sánh chúng bằng cách bật và tắt các clip (V), rồi chọn **Xuất** và **Bài hát mới**.

Cả hai đều giữ phần đệm.

- **Đổi giọng** giữ giai điệu, lời và thời gian và cho giọng hát giọng của một tham chiếu. SoulX-Singer SVC là mặc định; Seed-VC là lựa chọn còn lại.
- **Thay bằng tiếng hát tổng hợp** hát lại lời bài hát trên giai điệu của giọng hát bằng SoulX-Singer SVS, bằng giọng của tham chiếu. Lời bài hát bắt đầu là lời của bài hát và có thể sửa. Hiện tại nó hát tiếng Quan thoại và các âm hát như oh, yeah hoặc la; các từ tiếng Anh khác được liệt kê để bạn có thể thay đổi chúng. Nó cũng cần ROSVOT, chương trình đọc các nốt.

Cả hai đều nhân bản một giọng zero-shot, chỉ từ tham chiếu, không huấn luyện. Giọng tham chiếu là giọng hát của một bài hát khác bạn đã tách, hoặc một bản ghi bạn tải lên. Đối với một bản ghi đã tải lên, tổng hợp tiếng hát cũng yêu cầu lời nó hát. **Dịch cao độ** di chuyển giọng mới theo nửa cung. Trên M5 Max, cho một bài hát 172 giây, một giọng mới mất khoảng 170 giây với SoulX-Singer và 437 giây với Seed-VC, và tiếng hát mới khoảng 165 giây. Trang hiển thị từng bước trong khi nó chạy, và **Hủy** dừng nó.

Các mô hình nằm trong **Thư viện mô hình** của ứng dụng máy tính dưới **Đổi giọng** và **Tổng hợp tiếng hát**; từ một bản sao mã nguồn, xem [Công cụ Studio](AUDIOCPP.md#studio-tools). Chỉ dùng một giọng khi người sở hữu nó đã đồng ý.

<a id="artwork"></a>

## Hình bìa

Mọi bài hát đều đi kèm một ảnh bìa vẽ từ chính âm thanh của nó. **Đổi hình bìa** trong **Bài hát hiện tại** thay nó bằng một hình của bạn, hoặc bằng những hình mới do một mô hình hình ảnh trên máy tính này vẽ; không có gì được gửi đi đâu. Tab **Hình ảnh**, bên cạnh **Bài hát**, **Giọng nói** và **Âm thanh**, cũng bắt đầu từ đó: chọn một bài hát và **Hình** hoặc **Video**.

<p align="center"><img src="../../../images/artwork-window.jpg" width="900" alt="Cửa sổ hình bìa: mười hai phong cách, cảnh cần vẽ và bốn hình đã vẽ cho bài hát"></p>

1. Lần đầu tiên, chọn một mô hình hình ảnh và tải nó xuống. Công cụ vẽ, [stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp), đi kèm nó. Trong ứng dụng máy tính, thư viện mô hình trong Thiết lập có thể cài cả hai trước: chọn mục đích sử dụng **Hình bìa**.
2. Chọn một phong cách. Một phong cách phù hợp với thể loại của bài hát đã được chọn sẵn.
3. **Hình** nói cần vẽ gì. Nó được gợi ý từ tiêu đề, mô tả và lời bài hát; **Ý tưởng khác** gợi ý một ý tưởng khác, và bạn có thể tự viết. Để nguyên, mỗi hình trong bốn hình hiển thị một cảnh khác.
4. **Vẽ 4** vẽ chúng nối tiếp nhau. Nhấp một hình để dùng nó làm ảnh bìa. Tất cả chúng ở lại cùng bài hát, và **Khôi phục bản gốc** đưa ảnh bìa đầu tiên trở lại.

| Mô hình | Tải xuống | Bước | Giấy phép |
| --- | --- | --- | --- |
| **FLUX.2 klein 4B** (được khuyến nghị) | 5.3 GB | 4 | Apache-2.0 |
| **FLUX.3 Image Klein** | 6.3 GB | 16 | FLUX Kommunity License: sử dụng thương mại miễn phí có giới hạn doanh thu |
| **Z-Image-Turbo** | 6.7 GB | 8 | Apache-2.0 |

Đây là ba trong số 39 mô hình hình ảnh được cung cấp. [Mô hình hình ảnh với sd.cpp](SDCPP.md) bao quát các mô hình còn lại, các mô hình của riêng bạn, và cách cập nhật công cụ hoặc quay lại.

Bài hát được ưu tiên. Trong khi một bài hát đang được làm, các hình chờ; một hình đang được vẽ khi bạn bắt đầu một bài hát sẽ được vẽ lại sau đó. Các mô hình nhạc vẫn được nạp. Với FLUX.2 klein một hình 1024 × 1024 mất 5.4 giây trên NVIDIA H100 với công cụ chúng tôi cài và dùng tối đa 3.4 GB bộ nhớ của nó; giới hạn ở 2.2 GB, nó mất chừng đó thời gian. Công cụ đó chạy trên PC Windows và Linux với trình điều khiển GPU hỗ trợ Vulkan, và trên Apple silicon với macOS 26 hoặc mới hơn. Linux cần glibc 2.38 hoặc mới hơn (Ubuntu 24.04, Debian 13) và các gói `libvulkan1` và `libgomp1`, thứ một máy tính để bàn thường có. Trên một máy tính khác, tự dựng `sd-cli` và đặt `ACEMUSIC_SD_CLI` trỏ tới nó.

<a id="the-editor"></a>

## Trình chỉnh sửa

**Trình chỉnh sửa** trong **Bài hát hiện tại**, hoặc nút dòng thời gian ở đầu trang, mở một dòng thời gian với bao nhiêu rãnh bạn cần: bài hát và các stem của chúng, giọng nói và âm thanh, video, hình, văn bản và [chủ đề](#music-videos). Nó tự lưu.

<p align="center"><img src="../../../images/editor.jpg" width="900" alt="Trình chỉnh sửa: một tiêu đề trên một chủ đề, với giọng hát và phần nhạc đệm của bài hát trên các rãnh riêng"></p>

1. Đặt mọi thứ lên dòng thời gian. Ở bên trái, **Phương tiện** nhận video, hình và âm thanh của riêng bạn, **Âm thanh** có thư viện của bạn, **Văn bản** có các phong cách cho tiêu đề và lời bài hát, và **Chủ đề** có các hình vẽ từ âm thanh. Một cú nhấp phát một thứ trong trình phát. Kéo nó tới vị trí của nó, hoặc nhấn **+** trên nó để đặt nó tại đầu phát.
2. Sắp xếp chúng. Rãnh video đầu tiên là rãnh chính: các clip của nó nằm nối tiếp nhau không khoảng trống, và một clip được kéo đi nơi khác làm các clip khác dịch chuyển. Kéo các đầu của một clip để cắt ngắn nó. Các clip bám vào nhau, vào các dấu mốc và vào các phách; giữ ⌘ hoặc Ctrl để tắt điều đó.
3. Chọn một clip để thay đổi nó ở bên phải, dưới **Video**, **Âm thanh**, **Tốc độ**, **Hoạt ảnh** và **Điều chỉnh**. Một video giữ âm thanh của nó; **Trích xuất âm thanh** trong menu nhấp chuột phải của nó biến âm thanh thành một clip riêng.
4. Không chọn gì để đặt hình dạng của hình (16:9, 9:16, 1:1, 4:5, 3:4, 4:3 hoặc 21:9), màu nền của nó, số khung hình mỗi giây và âm lượng chính. Chọn tên của một rãnh để xem âm lượng, pan, tông, nén và vang của nó.
5. **Xuất** viết một MP4 ở 720p, 1080p hoặc 4K, một WAV chỉ có âm thanh, hoặc đưa âm thanh vào thư viện của bạn thành một **Bài hát mới**. Với một khoảng được chọn (I và O), nó có thể chỉ viết đoạn đó.

| Phím | Nó làm gì |
| --- | --- |
| Phím cách | Phát hoặc tạm dừng |
| ⌘B hoặc Ctrl+B | Tách tại đầu phát; với Shift, trên mọi rãnh |
| Q / W | Xóa những gì ở bên trái hoặc bên phải của đầu phát |
| Delete | Loại bỏ; trên rãnh chính khoảng trống khép lại |
| A / B | Chế độ chọn / tách |
| ← → | Một khung hình; với Shift, một bước lớn |
| ↑ ↓ | Tới điểm cắt trước hoặc sau |
| J / K / L | Phát ngược, dừng, phát xuôi |
| ⌘C, ⌘X, ⌘V | Sao chép, cắt, dán; với Shift, ⌘C và ⌘V sao chép một diện mạo |
| ⌘G | Nhóm; với Shift, bỏ nhóm |
| ⌘⇧S | Trích xuất hoặc khôi phục âm thanh |
| V | Tắt hoặc bật một clip |
| M | Dấu mốc |
| I / O | Bắt đầu và kết thúc của một khoảng |
| P / N / S | Nam châm rãnh chính / bám / trục xem trước |
| ⌘Z hoặc Ctrl+Z | Hoàn tác |

Đây là các phím tắt của CapCut. Nút bàn phím ở trên cùng hiển thị tất cả chúng và chuyển sang bộ được đặt tên theo Premiere Pro. Nhấp một phím tắt và nhấn các phím khác để thay đổi nó. Trên Windows và Linux, Ctrl thay vị trí của ⌘.

<a id="transitions"></a>

### Chuyển cảnh

1. Đặt hai clip cạnh nhau trên cùng một rãnh, hoặc tách một clip bằng ⌘B.
2. Mở **Chuyển cảnh** ở bên trái. Đặt con trỏ trên một chuyển cảnh để xem nó, rồi kéo nó lên điểm cắt, hoặc nhấn **+** để đặt nó lên điểm cắt gần đầu phát nhất.
3. Một huy hiệu trên điểm cắt hiển thị nó. Kéo các cạnh của nó để thay đổi thời gian nó kéo dài, hoặc chọn nó để đặt **Thời lượng** ở bên phải, nhấn **Áp dụng cho tất cả** hoặc xóa nó.

Có 19 chuyển cảnh: hòa tan và mờ dần, chuyển động máy quay, trượt và quét, và glitch. Cách một clip đơn lẻ xuất hiện, biến mất và di chuyển ở giữa nằm dưới **Hoạt ảnh**. Trong một chuyển cảnh, âm thanh của hai video cũng mờ dần chuyển qua.

<a id="cut-and-arrange"></a>

### Cắt và sắp xếp

- **Nam châm rãnh chính** giữ rãnh chính không có khoảng trống, và **Liên kết** di chuyển văn bản và âm thanh cùng clip chúng nằm trên. Cả hai đều là công tắc ở bên phải của thanh công cụ.
- **Đảo ngược**, **Phản chiếu**, **Xoay**, **Cắt cúp** và **Đóng băng** nằm trong thanh công cụ. Một khung hình đóng băng kéo dài ba giây.
- Nhấp chuột phải vào một clip để **Thay thế** tệp của nó, nhóm nó, trích xuất âm thanh của nó, tắt nó mà không loại bỏ nó, hoặc sao chép diện mạo của nó sang các clip khác.
- **Tốc độ** đi từ 0.1 đến 100 lần, hoặc thay đổi dọc theo một **Đường cong** với sáu đường cong sẵn có. Một giọng giữ cao độ của nó tới bốn lần tốc độ, trừ khi bạn bật **Cao độ theo tốc độ**.
- **Phách tự động** trong thanh công cụ đánh dấu các phách của một âm thanh hoặc video, và các clip bám vào chúng. **M** thêm hoặc loại bỏ một dấu trên âm thanh được chọn.
- **Clip hợp mới** (⌥G, hoặc Alt+G) làm một clip từ các clip được chọn, với hình và âm thanh của chúng. Nhấp đúp nó để sửa những gì bên trong; các tên phía trên dòng thời gian dẫn trở ra ngoài. Các bản sao của nó thay đổi cùng nhau. ⌥⇧G tháo nó ra.
- Micrô trong thanh công cụ ghi giọng của bạn tại đầu phát, sau khi đếm ngược ba.
- **Dấu mốc** giữ một vị trí trên thước. Kéo nó, đặt tên nó ở bên phải, và các clip bám vào nó.
- Kéo đường trên một âm thanh được chọn để thay đổi âm lượng của nó; nhấp đúp thêm một điểm vào nó.
- Kéo các hình thoi của một clip để di chuyển các khung hình khóa của nó. Nhấp chuột phải vào một hình thoi để chọn cách giá trị tiếp diễn: mượt, đều, bắt đầu chậm, kết thúc chậm hoặc giữ.
- Văn bản có kích thước, khoảng cách, chiều cao dòng, đậm, nghiêng, gạch chân, viền, nền và bóng.

<a id="captions"></a>

### Phụ đề

**Phụ đề tự động** ở đầu **Văn bản** viết ra những gì được nói trên dòng thời gian, hoặc những gì được hát trong một bài hát, và đặt mỗi dòng tại thời gian của nó. Một mô hình nhận dạng chạy trên máy tính này cho việc đó; không có gì được gửi đi đâu.

1. Mở **Văn bản** và nhấn **Bắt đầu** dưới **Nhận dạng giọng nói** hoặc **Nhận dạng lời bài hát**. Lần đầu tiên, lấy một mô hình nhận dạng ở đó.
2. Các phụ đề nằm trên một rãnh riêng. Chọn một phụ đề để sửa lời của nó hoặc thay đổi phong cách của nó; **Áp dụng cho mọi phụ đề** cho các phụ đề còn lại cùng diện mạo.

Để nghe riêng một clip, nhấp chuột phải vào nó và chọn **Nhận dạng giọng nói**.

<a id="tracks-masks-and-effects"></a>

### Rãnh, mặt nạ và hiệu ứng

Một rãnh cao hơn nằm trên một rãnh thấp hơn: hình, video, văn bản và hiệu ứng theo bất kỳ thứ tự nào bạn thích, với các âm thanh bên dưới chúng.

- **Thêm rãnh** phía trên tên của các rãnh thêm một rãnh cho video hoặc hình, văn bản, hiệu ứng hoặc âm thanh. Một clip thả giữa hai rãnh có một rãnh mới tại đó. Nhấp chuột phải vào một rãnh hoặc một clip cho mọi thứ còn lại.
- Kéo một rãnh theo tên của nó để di chuyển nó lên hoặc xuống, hoặc nhấn Alt và ↑ hoặc ↓ trên tên của nó.
- **Hiệu ứng** ở bên trái có 21 hiệu ứng, chẳng hạn mờ, phát sáng, phim cũ và glitch. Một hiệu ứng thay đổi mọi thứ bên dưới nó trong suốt thời gian clip của nó kéo dài. **Lắc**, **Xung phóng to** và **Chớp** di chuyển theo phách của bài hát.
- Mọi clip và mọi hiệu ứng đều có thể có một **Mặt nạ**: tuyến tính, dải, tròn, chữ nhật, trái tim, ngôi sao hoặc một hình dạng bạn vẽ bằng **Bút**, với cạnh mềm, hoặc đảo ngược. Kéo các tay cầm của nó trên hình. Với bút, nhấp để đặt các điểm và kéo để uốn cong đường; nhấp vào điểm đầu tiên khép kín hình dạng.
- Trên hình, kéo một góc của clip được chọn để thay đổi tỉ lệ của nó và tay cầm tròn để xoay nó. Bên phải cũng có **Chế độ hòa trộn**, **Lật** và **Cắt cúp**.
- Hình thoi bên cạnh một giá trị thêm một khung hình khóa tại đầu phát. Di chuyển đầu phát, thay đổi giá trị, và nó di chuyển từ giá trị này sang giá trị kia. Mặt nạ chưa có khung hình khóa.

<a id="make-clips-on-the-timeline"></a>

### Làm clip trên dòng thời gian

Tab **AI** yêu cầu một mô hình làm giọng nói, một âm thanh, nhạc, một hình hoặc một video, và đặt kết quả lên dòng thời gian. Chọn **Mô hình** ở trên cùng: những mô hình trên máy tính này, hoặc một mô hình trực tuyến với khóa API của riêng bạn.

- **Thêm một đoạn** làm nhiều đoạn cùng lúc. Một video có thể **Tiếp tục từ đoạn cuối**, để con người và địa điểm vẫn giống nhau.
- Bạn có thể tiếp tục sửa trong khi nó làm việc. Clip đã có vị trí của nó.
- **Làm lại** làm một phiên bản khác. Mọi phiên bản ở lại dưới **Các bản**.

<a id="songs-stems-and-lyrics"></a>

### Bài hát, stem và lời bài hát

- Chọn một bài hát và chọn **Tách** ở bên phải để có mọi stem trên rãnh riêng của nó. Nốt, giọng mới và bộ trộn được mô tả trong [Studio](#the-studio).
- **Thêm lời bài hát** đặt lời lên dòng thời gian, từng dòng một. Chúng cần thời gian của chúng trước: chọn giọng hát và chọn **Chép lời bài hát**.

<a id="work-with-agents"></a>

### Làm việc với các tác nhân

[Trợ lý AI](#ai-assistants) có thể sửa cùng dự án trong khi bạn mở nó. Bạn thấy ai đang làm việc và mỗi tác nhân đã thay đổi gì, và bạn có thể tự tiếp tục. Các thay đổi cho các clip khác nhau đều được giữ; khi hai tác nhân thay đổi cùng một clip, tác nhân thứ hai được thông báo. **Vẽ bằng mã** thêm một hình do một chương trình ngắn làm ra, chương trình một tác nhân có thể viết cho bạn. Các lệnh nằm trong [kỹ năng tác nhân](../skills/acemusic/guide.md#edit-a-film-on-many-tracks).

Vẽ và xuất diễn ra trong trình duyệt, nên bạn cần một Chrome, Edge hoặc Safari gần đây, hoặc ứng dụng máy tính, và trang phải được mở tại `localhost` hoặc qua https.

<a id="music-videos"></a>

## Video âm nhạc

**Video**, bên cạnh **Stem** trong **Bài hát hiện tại**, biến bất kỳ bài hát đã hoàn thành nào trong thư viện thành một video âm nhạc. Nó hoạt động cho các bài hát đã tạo và đã tải lên. Có hai cách, và một phim có thể dùng cả hai:

- **Vẽ từ âm thanh.** Card đồ họa của bạn vẽ các phách, các nốt và âm thanh của bài hát trong khi nó phát. Không có gì được tải xuống và bạn thấy nó ngay lập tức. Phần còn lại của mục này mô tả cách đó.
- **[Do một mô hình làm](#video-clips-made-by-a-model).** Một mô hình video, trên máy tính này hoặc của một dịch vụ trực tuyến, làm các clip vài giây từ một hình bạn mô tả, và chúng được cắt theo bài hát.

Tab **Hình ảnh**, bên cạnh **Bài hát**, **Giọng nói** và **Âm thanh**, cũng bắt đầu từ đó: chọn một bài hát, **Video**, và một trong hai cách.

<p align="center"><img src="../../../images/music-video-page.jpg" width="900" alt="Một video âm nhạc trong trình chỉnh sửa: các chủ đề ở bên trái, và màu sắc cùng bộ lọc của clip được chọn ở bên phải"></p>

1. **Video** mở bài hát trong [trình chỉnh sửa](#the-editor), với các chủ đề phù hợp với nó đã được bố trí trên các đoạn và phách của nó. Các điểm cắt bạn đã làm trong một phiên bản trước được mang sang.
2. Để tự chọn thêm, bắt đầu trong **Hình ảnh** › **Video** › **Vẽ từ âm thanh**: chọn các chủ đề theo thứ tự bạn muốn, hoặc **Hỗn hợp ngẫu nhiên** cho năm chủ đề, hình dạng, và toàn bộ bài hát hoặc 15, 30 hay 60 giây hay nhất của nó. Có 41 chủ đề, từ một cây thông Noel và một chuyến tàu đêm tới một bộ tổng hợp và diện mạo của phim ra mắt Flash.
3. Nhấn phát để xem nó cùng bài hát. Để hiển thị một chủ đề khác, loại bỏ một clip và đặt một chủ đề từ **Chủ đề** vào vị trí của nó.
4. Chọn một clip để thay đổi **Màu sắc** của nó, hoặc để vẽ lại nó bằng một **Bộ lọc** thành các ký tự ASCII, các điểm ảnh một bit hoặc một ống hình cũ.
5. **Xuất** lưu phim. Không cần FFmpeg.

Các chủ đề dưới **Hình của bài hát** được làm từ các hình đã vẽ cho bài hát, hoặc từ ảnh bìa của nó khi không có hình nào:

| Chủ đề | Bạn thấy gì |
| --- | --- |
| **Bên trong hình** | Một máy quay trôi vào mỗi hình; các phần gần và xa của nó tách ra và ánh sáng của nó đáp lại trống |
| **Phòng trưng bày** | Mọi hình trên tường của một sảnh tối, phản chiếu trong một sàn ướt |
| **Thành phố ánh sáng** | Hình thành hàng nghìn khối dâng lên theo các dải của âm thanh |

Để có nhiều hơn một ảnh bìa, vẽ một số hình bằng [Hình bìa](#artwork) theo hình dạng của phim, hoặc bằng **Làm** › **Hình** trong trình chỉnh sửa.

Các chủ đề dưới **Dữ liệu thật** chỉ hiển thị các con số của bài hát:

| Chủ đề | Bạn thấy gì |
| --- | --- |
| **Bóng nốt** | Một quả bóng đáp xuống một tấm ván tại mỗi nốt khi nó được hát; vị trí của tấm ván là cao độ |
| **Bài hát dưới dạng số** | Mọi token nhạc mô hình đã viết, sáng lên khi nó vang |
| **Đường đi của bài hát** | Không gian tiềm ẩn được rút gọn thành ba hướng mạnh nhất của nó, vẽ thành một đường |
| **Tự tương tự** | Mọi hai khoảnh khắc của bài hát giống nhau tới mức nào; những gì lặp lại là một sống núi bên cạnh đường chéo |
| **Không gian pha** | Dạng sóng được vẽ chống lại chính nó khoảng hai và bốn mili giây sau |
| **Thiết bị đầu cuối** | Yêu cầu, bản nhạc, các token, không gian tiềm ẩn và phổ của khoảnh khắc |

Trong các chủ đề này và trong **Flash viết một bài hát**, các nốt, token và không gian tiềm ẩn là những gì mô hình đã viết. Bản nhạc được khớp với bản ghi trước, vì một mô hình có thể hát nó sớm hoặc muộn hơn vài giây so với bản viết. Đối với các bản tải lên và bài hát của các mô hình khác, và nơi bản ghi không theo bản nhạc, chúng được tính ra từ âm thanh.

<a id="video-clips-made-by-a-model"></a>

### Clip video do một mô hình làm

Trong **Hình ảnh** › **Video** › **Do một mô hình làm**, cho toàn bộ một bài hát cùng lúc. Trong [trình chỉnh sửa](#the-editor), **Làm** › **Video** làm một clip tại nơi bạn muốn.

1. Chọn một **Mô hình video**. Danh sách có các [mô hình trực tuyến](#video-models-of-an-online-service), cần khóa API của riêng bạn, và các mô hình chạy trên máy tính này, với một nút để tải xuống những mô hình chưa có ở đây. Trong ứng dụng máy tính, Thiết lập có thể tải xuống một mô hình trước: chọn mục đích sử dụng **Tạo video**.
2. Mô tả những gì cần thấy và những gì di chuyển. Lời của bạn được gửi tới mô hình nguyên văn. Để trống, mỗi clip hiển thị một cảnh khác phù hợp với bài hát.
3. Mở **Hướng dẫn phong cách** để lấy ý tưởng: 48 hình ví dụ về phong cách, không khí, máy quay và chuyển động. Chọn một hình viết câu của nó vào mô tả, nơi bạn có thể thay đổi nó; chọn nó lần nữa lấy nó ra. Chỉ với các câu từ hướng dẫn, các cảnh vẫn đến từ bài hát.
4. Để làm một hình chuyển động, chọn nó làm **Khung hình bắt đầu**. Lấy một hình đã vẽ bằng [Hình bìa](#artwork) hoặc một tệp của riêng bạn. Một mô hình trực tuyến cũng có thể kết thúc một clip bằng một **Khung hình kết thúc**.
5. Dưới **Thêm tùy chọn** chọn số clip và hình dạng, và đối với một mô hình trực tuyến, độ dài của một clip.
6. **Làm một video âm nhạc** bố trí các clip trên các đoạn và phách của bài hát và mở [trình chỉnh sửa](#the-editor), nơi bạn có thể cắt chúng hoặc đặt các chủ đề giữa chúng.

| Mô hình | Tải xuống | Một clip | Đo trên H100 | Giấy phép |
| --- | --- | --- | --- | --- |
| **FastWan 2.2 5B** (được khuyến nghị) | 10.5 GB | 5 giây, 832 × 480 | 29 giây, 5.3 GB | Apache-2.0 |
| **FastWan 2.2 5B 720p** | cùng các tệp | 5 giây, 1280 × 704 | 93 giây, 7.4 GB | Apache-2.0 |
| **LTX-2.3 distilled** | 25.6 GB | 5 giây, 1280 × 704 | 98 giây, 11.6 GB | LTX-2 Community License: sử dụng thương mại miễn phí có giới hạn doanh thu |
| **MiniMax H3 Flash** | 33.1 GB | 5 giây, 864 × 480, có âm thanh | 96 giây, 11.8 GB | [MiniMax H3 Community License](https://huggingface.co/MiniMaxAI/MiniMax-H3/blob/main/LICENSE) |
| **MiniMax H3 Flash 768p** | cùng các tệp | 5 giây, 1344 × 768, có âm thanh | 426 giây, 23.7 GB | như trên |
| **MiniMax H3** | 35.5 GB | 5 giây, 864 × 480, có âm thanh | 268 giây, 11.6 GB | như trên |

Các con số là cho một clip với công cụ chúng tôi cài, với một giới hạn bộ nhớ được đặt. Một card chậm hơn mất nhiều thời gian hơn, tới nhiều phút một clip, và chúng tôi chưa đo các máy tính khác. LTX-2.3 là chi tiết nhất và ở gần nhất với một hình nó bắt đầu cùng, nhưng nó di chuyển ít hơn. Các clip chờ trong khi một bài hát được làm, ở lại cùng bài hát, và được liệt kê trong thư viện dưới **Video**. MiniMax H3 làm âm thanh cùng hình và giữ nó trong tệp của clip; một video âm nhạc chỉ dùng hình. Các mô hình còn lại không làm âm thanh.

**MiniMax H3** có trọng số mở và chạy trên máy tính này; nó cũng được cung cấp trực tuyến bên dưới. **MiniMax H3 Flash** là một phiên bản nhỏ hơn của Video Rebirth cần sáu bước.

<a id="video-models-of-an-online-service"></a>

#### Mô hình video của một dịch vụ trực tuyến

Không có card đồ họa mạnh, một nhà cung cấp có thể làm các clip bằng khóa API của riêng bạn. Nhập nó trong **Cài đặt** › **Nhà cung cấp**. Nếu bạn chọn **Làm clip video** mà không có khóa, trang đưa bạn tới đó và trở lại. Một khóa là đủ. Trên Mac các mô hình trực tuyến đứng trước, vì một clip trên GPU riêng của Mac có thể mất hơn nửa giờ.

| Nhà cung cấp | Mô hình | Khóa của nó |
| --- | --- | --- |
| **fal.ai** (được khuyến nghị) | Seedance 2.6 Flash, Seedance 2.6, Kling 4.0, Wan 3.0, MiniMax H3, MiniMax H3 Max, Veo 3.1 Fast | [fal.ai](https://fal.ai/dashboard/keys), hoặc `FAL_KEY` |
| **OpenRouter** | Seedance 2.6 Flash, Seedance 2.6, Wan 3.0, MiniMax H3, MiniMax H3 Max, Veo 3.1 Fast | [OpenRouter](https://openrouter.ai/settings/keys), hoặc `OPENROUTER_API_KEY` |
| **Replicate** | Seedance 2.6 Flash, Seedance 2.6, Kling 4.0, MiniMax H3, Veo 3.1 Fast | [Replicate](https://replicate.com/account/api-tokens), hoặc `REPLICATE_API_TOKEN` |
| **WaveSpeedAI** | Seedance 2.6 Flash, Seedance 2.6, Kling 4.0, Wan 3.0, MiniMax H3, Veo 3.1 Fast | [WaveSpeedAI](https://wavespeed.ai/accesskey), hoặc `WAVESPEED_API_KEY` |
| **火山方舟 Volcengine** (Trung Quốc) | Seedance 2.6 Flash, Seedance 2.6 | [Volcengine](https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey), hoặc `ARK_API_KEY` |
| **BytePlus ModelArk** | Seedance 2.6 Flash, Seedance 2.6 | [BytePlus](https://ai.byteplus.com/ark/region:ap-southeast-1/apiKey), hoặc `BYTEPLUS_ARK_API_KEY` |

- **Nhiều khóa.** Nhà cung cấp được đánh dấu **Dùng trước** làm các clip; **Dùng trước** chọn một nhà cung cấp khác. Một mô hình nhà cung cấp đó không có sẽ đi tới nhà cung cấp tiếp theo có khóa.
- **Chi phí.** Nhà cung cấp tính phí vào tài khoản của bạn cho mỗi clip theo giá riêng của nó; **Xem giá** dẫn tới đó. Các clip được làm nối tiếp nhau, nên dừng lại tiết kiệm những clip chưa bắt đầu. Một clip đã bắt đầu vẫn có thể bị tính phí, và tại OpenRouter và WaveSpeedAI nó luôn chạy tới cuối.
- **Những gì được gửi.** Mô tả của bạn, hoặc cảnh được chọn cho bài hát, và các khung hình bắt đầu và kết thúc. Bài hát và lời bài hát của nó không bao giờ được gửi.
- **Khóa của bạn** được giữ trong `keys.json` bên cạnh các cài đặt, chỉ tài khoản người dùng của bạn đọc được, và chỉ được gửi tới nhà cung cấp riêng của nó. Nó không bao giờ được hiển thị lại và không nằm trong nhật ký. **Loại bỏ khóa** xóa nó.

Các clip là 720p. Seedance, Kling và Wan làm tối đa 15 giây tại đây; Veo làm 4, 6 hoặc 8 và không có clip vuông. Chúng tôi viết điều này từ tài liệu của các nhà cung cấp và kiểm thử nó chống lại các bản thay thế, chưa thử với một tài khoản trả phí.

<a id="the-library"></a>

## Thư viện

Mọi bài hát bạn làm hoặc tải lên đều được giữ tại đây. Tìm, sắp xếp và nhóm chúng, hoặc tải xuống nhiều bài cùng lúc.

<details>
<summary>GIF · Duyệt ảnh bìa và tìm theo tiêu đề (11 giây)</summary>

<p align="center"><img src="../../../images/flash-library.gif" alt="Duyệt ảnh bìa và tìm theo tiêu đề" width="100%"></p>

</details>

| Điều khiển | Nó làm gì |
| --- | --- |
| **Tất cả**, **Bài hát**, **Giọng nói**, **Âm thanh**, **Hình**, **Video** | Hiển thị một loại kết quả. Các hình vẽ cùng nhau là một mục; một cú nhấp mở chúng, hoặc phát video |
| **Mọi mô hình** | Hiển thị những gì một mô hình đã làm. Menu xuất hiện một khi có kết quả của hai mô hình |
| Tìm | Tìm bài hát theo tiêu đề, mô tả, lời bài hát hoặc hạt giống |
| **Tải lên âm thanh** | Thêm một tệp âm thanh của bạn, tối đa 300 MB |
| Menu không gian làm việc | Hiển thị một không gian làm việc. Các không gian làm việc giữ các dự án tách riêng. |
| **⋯** | Tạo, đổi tên và xóa các không gian làm việc và danh sách phát |
| **Mọi bài hát** | Hiển thị một danh sách phát |
| **Mới nhất** / **Cũ nhất** / **Được thích nhất** | Thứ tự |
| **Danh sách** / **Ảnh bìa** | Các hàng, hoặc một lưới hình bìa |
| **Chọn** | Đánh dấu nhiều bài hát: nhấp chúng, Shift-nhấp cho một khoảng, hoặc nhấn **Chọn tất cả**. **Tải xuống N** lưu tối đa 200 bài trong chúng thành một ZIP ở định dạng tải xuống đã chọn, và **Xóa N** loại bỏ chúng; N là số bài hát đã đánh dấu. |

Một cú nhấp vào một bài hát biến nó thành bài hát hiện tại. Trong **Bài hát hiện tại**, **Không gian làm việc** di chuyển bài hát tới một không gian làm việc khác và **Danh sách phát** thêm nó vào các danh sách phát hoặc loại bỏ nó. **Bình luận**, dưới lời bài hát, giữ một ghi chú về bài hát cho riêng bạn: nó được lưu khi bạn gõ, hiển thị dưới bài hát trong thư viện, và được tìm thấy bởi tìm kiếm thư viện.

Trong **Bài hát hiện tại**, chọn **Xóa bài hát**, hoặc nhấn thùng rác trên hàng của bài hát trong thư viện, và xác nhận để loại bỏ vĩnh viễn bài hát, các tệp thư viện của nó và mọi mục danh sách phát. Các bản sao bạn đã tải xuống vẫn ở trên đĩa. Một bài hát vẫn đang được làm có thể bị xóa một khi nó đã dừng hoặc hoàn thành.

Các bài hát là các tệp trong thư mục âm thanh hiển thị trong **Cài đặt**. Chúng ở lại đó khi ACE Music được cập nhật hoặc loại bỏ.

<a id="settings"></a>

## Cài đặt

Mở **Cài đặt** ở trên cùng bên phải. Các nhóm ở bên trái mỗi nhóm giữ một chủ đề.

<p align="center"><img src="../../../images/app-settings.png" width="900" alt="Cửa sổ Cài đặt: chín nhóm ở bên trái, Mô hình mở ở bên phải"></p>

<p align="center"><b>Cài đặt.</b> Các thay đổi dưới <b>Mô hình</b> và <b>Lưu trữ</b> có hiệu lực với <b>Lưu và khởi động lại dịch vụ</b>. Mọi thứ còn lại áp dụng ngay lập tức.</p>

| Nhóm | Nó chứa gì |
| --- | --- |
| **Chung** | Ngôn ngữ; **Giảm chuyển động và tắt cuộn mượt**, cuộn ngay lập tức và tắt hiệu ứng phát sáng của trình phát; [nguồn tải xuống](INSTALL.md#download-sources); trong ứng dụng máy tính, **Hiển thị sau khi thu nhỏ hoặc đóng**, [thú cưng trên màn hình](#the-desktop-pet) của bạn và **Thoát hoàn toàn** |
| **Mô hình** | **Dùng cấu hình được khuyến nghị** theo những gì đã được chọn cho card đồ họa của máy tính này. **Tự chọn** cho bạn chọn tạo theo luồng hoặc theo giai đoạn và, với một card NVIDIA, độ chính xác của mô hình ngôn ngữ và các công tắc tiết kiệm bộ nhớ. Tạo theo giai đoạn viết toàn bộ bài hát trước khi kết xuất bất kỳ âm thanh nào: nó cần ít bộ nhớ hơn, và bạn không nghe gì cho tới cuối. **Tắt cấu hình tự động** khởi động dịch vụ với các mặc định riêng của nó. |
| **Mô hình** · **Số lần qua lõi** | Tần suất mỗi token đi qua các lớp dùng chung của mô hình ngôn ngữ của Flash: 1, 2 hoặc 3. Mặc định là 2. |
| **Mô hình** · **Nâng cao · Công cụ suy luận** | Công cụ suy luận, [phiên bản audio.cpp](AUDIOCPP.md#update-or-roll-back) và [phiên bản sd.cpp](SDCPP.md#update-or-roll-back) |
| **Nhà cung cấp** | Các khóa API của [API ACE Music](#songs-made-online) và của các [mô hình video trực tuyến](#video-models-of-an-online-service), và nhà cung cấp nào được dùng trước |
| **Lưu trữ** | Nơi các tệp mô hình nằm, và nơi các bài hát được giữ |
| **Bản cập nhật** | **Kiểm tra phiên bản mới khi khởi động**, **Kiểm tra ngay** và, trong ứng dụng máy tính, **Tải xuống bản cập nhật tự động** |
| **Trợ lý AI** | [Kết nối ChatGPT, Claude](#ai-assistants) và các trợ lý khác |
| **Nhật ký và phản hồi** | [Báo cáo một sự cố](#report-a-problem); đọc, sao chép và xuất nhật ký |
| **Nâng cao** | **Hồ sơ hiệu năng** đo tốc độ máy tính này làm bài hát ([PROFILE.md](PROFILE.md)). **Thời gian chạy & phần cứng** hiển thị card đồ họa, bộ nhớ của nó, phần hậu trường, độ chính xác và thời gian khởi động. Trong trình duyệt, **Dừng dịch vụ** nằm tại đây. |
| **Giới thiệu** | Phiên bản, và các liên kết tới trang web, hướng dẫn, GitHub, Hugging Face và Discord |

Trong ứng dụng máy tính, **Mô hình** cũng mở Thiết lập, để thêm, thay đổi hoặc sửa chữa các mô hình.

Lưu khởi động lại dịch vụ, dịch vụ nạp lại các mô hình. Nó bị từ chối trong khi một bài hát đang được tạo.

<a id="ai-assistants"></a>

## Trợ lý AI

ChatGPT, Claude, Cursor và Gemini CLI có thể dùng ACE Music cho bạn: chúng viết bài hát, vẽ ảnh bìa và làm video âm nhạc trên máy tính này khi bạn yêu cầu chúng trong cửa sổ riêng của chúng.

1. Mở **Cài đặt** › **Trợ lý AI**. Các trợ lý tìm thấy trên máy tính này được liệt kê. Lần đầu tiên, một dòng phía trên biểu mẫu bài hát cũng đề nghị điều đó.
2. Nhấn **Kết nối**. Điều này đặt [kỹ năng](../skills/acemusic/guide.md) ACE Music vào thư mục kỹ năng của trợ lý và không thay đổi cài đặt nào của nó.
3. Bắt đầu một cuộc trò chuyện mới và yêu cầu, chẳng hạn, *Dùng ACE Music để viết một bài dân ca về việc về nhà vào mùa đông, rồi làm một video âm nhạc cho nó*.

Trong ứng dụng Claude điều này hoạt động trong **Code**, nơi Claude có thể chạy các chương trình trên máy tính của bạn. Một trợ lý có thể hỏi trước khi nó chạy một lệnh. **Ngắt kết nối** lấy kỹ năng ra lại. Đối với một trợ lý hỗ trợ MCP thay vào đó, trang hiển thị lệnh cần nhập.

<a id="with-the-ace-music-api-or-the-online-mcp"></a>

### Trên máy tính này, không cần internet

[Trình chỉnh sửa](#the-editor) có một trợ lý riêng làm việc trên dự án bạn đang mở, với cùng mô hình ngôn ngữ [viết lời bài hát](#the-model-that-writes).

Nhấn **Trợ lý** trong trình chỉnh sửa và nói những gì bạn muốn, chẳng hạn *Thêm một tiêu đề 3 giây ở đầu*. Mọi bước đều được hiển thị và có thể hoàn tác như các thay đổi của riêng bạn. Trước một clip bị tính phí vào tài khoản của bạn, trợ lý hỏi bạn.

Một số mô hình của các chương trình khác có thể viết nhưng không thể sửa; danh sách nói vậy. Các mô hình nhỏ mắc lỗi, nên hãy xem những gì chúng đã làm.

### Với API ACE Music hoặc MCP trực tuyến

Có hai cách để một trợ lý làm bài hát bằng ACE Music V1 và V1.1 Preview:

| | Chương trình này với [API ACE Music](#songs-made-online) | [MCP ACE Music](https://acemusic.ai/mcp/) |
| --- | --- | --- |
| Thiết lập | Chọn mô hình trực tuyến tại đây, rồi **Kết nối** hoặc `acemusic mcp` | Thêm `https://acemusic.ai/mcp` trong trợ lý và đăng nhập |
| Chạy trong | Các trợ lý trên máy tính này | Cả các cuộc trò chuyện trên web và trên điện thoại |
| Trả bằng | Khóa API của bạn, theo bài hát | Tín dụng của gói acemusic.ai của bạn |
| Bài hát được giữ | Trên máy tính này, với hình bìa, Studio và video âm nhạc | Trong thư viện của bạn trên acemusic.ai |

Trong khi một mô hình trực tuyến được chọn, `acemusic mcp` không đặt gì cho tới khi trợ lý xác nhận rằng bạn đã đồng ý trả cho bài hát. Một bài hát đã tạm dừng được lấy về, không được đặt lại.

<a id="the-desktop-pet"></a>

## Thú cưng trên màn hình

Thu nhỏ hoặc đóng cửa sổ của ứng dụng máy tính và một thú cưng thay vị trí của nó trên màn hình. Nó nhảy theo phách của các bài hát của bạn trong khi ACE Music vẫn chạy.

<p align="center"><img src="../../../images/desktop-pets.jpg" width="900" alt="24 thú cưng với tên và nhạc của chúng"></p>

Lần đầu tiên, nó nở từ một quả trứng, và một thẻ cho bạn biết nó là ai: số riêng của nó, ngày sinh của nó, nhạc của nó và độ hiếm của nó. Có 24 loại. Thú cưng của bạn phù hợp với các bài hát trong thư viện của bạn; trong khi thư viện trống, cơ hội quyết định. Kích thước, màu sắc, hoa văn và những gì nó mặc được rút cùng nó, nên hai thú cưng cùng loại hiếm khi trông giống nhau. Một quả trứng trong 64 quả chứa một thú cưng lấp lánh.

<p align="center"><img src="../../../images/desktop-pet-cards.jpg" width="900" alt="Ba thẻ hồ sơ: một Mochi, một Vixa lấp lánh và một Momo, mỗi thẻ có số, ngày sinh, kích thước, màu sắc, hoa văn và quần áo"></p>

Bạn có một thú cưng tại một thời điểm. Nó được hiển thị dưới **Cài đặt** › **Chung**; nhấp nó để xem thẻ của nó. **Rút lại** thay nó bằng một loại khác. Điều đó hoạt động hai lần, rồi thú cưng ở lại.

| Bạn | Thú cưng |
| --- | --- |
| Phát một bài hát | Nhảy theo phách, và phấn khích khi nhạc phấn khích |
| Làm một bài hát | Chờ cùng bạn, và cổ vũ khi bài hát sẵn sàng |
| Để nó yên ba phút | Ngủ thiếp đi |
| Nhấp, vuốt, bế hoặc lắc nó | Cho bạn biết những gì đang phát, thích nó, lủng lẳng, chóng mặt |
| Chỉ vào nó | Hiển thị các nút: trước, phát, tiếp, trình phát mini và cửa sổ |
| Nhấp đúp nó | Nhường chỗ cho cửa sổ |
| Nhấp chuột phải vào nó | Đề nghị thẻ của nó, trình phát mini, **Ẩn** và **Thoát Hoàn Toàn** |

Nó lớn lên cùng nhạc bạn nghe cùng nhau và với mỗi bài hát bạn làm: sau nửa giờ, hai giờ và sáu giờ nó mặc một thứ mới trên đầu. Mỗi loại cũng có một khoảnh khắc riêng, với một chuyển động và lời không thú cưng nào khác có. Đó là khoảnh khắc nào, bạn tìm ra bằng cách sống cùng nó.

**Hiển thị sau khi thu nhỏ hoặc đóng** trong **Cài đặt** › **Chung** đề nghị **Trình phát mini** thay vào đó, một thanh phát nhỏ ở trên cùng, hoặc không gì cả.

<a id="stop-ace-music"></a>

## Dừng ACE Music

Trong khi ACE Music chạy, các mô hình ở lại trong bộ nhớ để bài hát tiếp theo bắt đầu ngay lập tức. Dừng nó trả lại bộ nhớ đó.

| Bạn dùng | Để dừng |
| --- | --- |
| Ứng dụng máy tính | **Thoát Hoàn Toàn**: trong menu của biểu tượng của nó trong thanh menu hoặc khay hệ thống, trong menu của [thú cưng trên màn hình](#the-desktop-pet) (nhấp chuột phải), dưới **Cài đặt** › **Chung**, hoặc ⌘Q trên Mac. Đóng cửa sổ không dừng nó. |
| Trang trong trình duyệt | **Cài đặt**, **Nâng cao**, rồi **Dừng dịch vụ**, và xác nhận. Trang khi đó nói **Dịch vụ đã dừng** và có thể đóng. |
| Một thiết bị đầu cuối | `acemusic service stop`, hoặc Ctrl-C trong thiết bị đầu cuối chạy `acemusic serve` |

Một bài hát đang được tạo khi dịch vụ dừng kết thúc tại nơi nó đang ở; những gì nó có được giữ.

Nếu không cách nào trong số này hoạt động, kết thúc tiến trình `acemusic` bằng công cụ riêng của hệ thống (Activity Monitor trên Mac, Task Manager trên Windows, `kill` trên Linux). Các tiến trình mô hình nó đã khởi động kết thúc cùng nó.

Để dùng ACE Music lại, mở ứng dụng máy tính, hoặc chạy `acemusic service start` và nạp lại trang.

<a id="the-desktop-window-and-the-tray"></a>

## Cửa sổ máy tính và khay hệ thống

Biểu tượng trong thanh menu trên Mac, hoặc trong khay hệ thống trên Windows và Linux, ở đó chừng nào ACE Music còn chạy. Đóng cửa sổ không kết thúc nó.

| Hành động | Kết quả |
| --- | --- |
| Đóng hoặc thu nhỏ cửa sổ | [Thú cưng trên màn hình](#the-desktop-pet) hoặc trình phát mini thay vị trí của nó; ứng dụng và dịch vụ vẫn chạy |
| Nhấp biểu tượng | Hiển thị menu của nó trên Mac, cửa sổ ở nơi khác |
| Menu biểu tượng, **Mở ACE Music** hoặc **Cài đặt…** | Đưa cửa sổ trở lại |
| Menu biểu tượng, **Thú Cưng Trên Màn Hình** hoặc **Trình Phát Mini** | Đặt cái này hoặc cái kia lên màn hình, cả sau **Ẩn** |
| Menu biểu tượng, **Kiểm Tra Bản Cập Nhật…** | Tìm một phiên bản mới |
| Menu biểu tượng, **Thoát Hoàn Toàn** | Kết thúc ứng dụng, dịch vụ và các mô hình |
| Menu ứng dụng, **Đóng ứng dụng khách (giữ dịch vụ chạy)** | Đóng ứng dụng; trang trong trình duyệt và lệnh vẫn hoạt động |
| Menu ứng dụng, **Kết nối lại tới dịch vụ** | Quay lại màn hình bắt đầu và kết nối hoặc khởi động lại |
| Menu ứng dụng, **Hiển thị tệp đã lưu cuối cùng** | Hiển thị bài hát hoặc bản nhạc đã tải xuống cuối cùng trong trình quản lý tệp |

Các bản tải xuống mở hộp thoại Lưu của hệ thống. Các liên kết tới các trang web khác mở trong trình duyệt của bạn.

Nơi ứng dụng giữ môi trường Python của nó, cách các bản nâng cấp hoạt động và cách dựng ứng dụng nằm trong [desktop.md](desktop.md).

<a id="when-something-is-wrong"></a>

## Khi có sự cố

Tìm thông báo hoặc triệu chứng ở bên trái và những gì cần làm ở bên phải.

| Những gì bạn thấy | Những gì cần làm |
| --- | --- |
| **Đang khởi động** trong một thời gian dài | Các mô hình đang nạp; lần nạp đầu tiên sau một bản tải xuống là chậm nhất. Nếu nó không hoàn thành, đọc `~/.config/acemusic/service.log`. |
| **Khởi động thất bại** | Nhấp trạng thái để đọc nguyên nhân. ACE Music đã thử các cài đặt cần ít bộ nhớ hơn. Đóng các chương trình khác dùng card đồ họa và nhấn **Thử lại**, hoặc kiểm tra dưới **Lưu trữ** rằng thư mục mô hình là thư mục đúng. |
| **Tạo** bị làm xám | Các mô hình chưa sẵn sàng; chờ **Sẵn sàng** trong thanh trên cùng |
| "Dịch vụ cục bộ đã được cập nhật; trang này vẫn là phiên bản cũ hơn" | Nhấn **Nạp lại trang** |
| Trình duyệt không thể mở trang | Dịch vụ không chạy. Mở ứng dụng máy tính hoặc chạy `acemusic service start`. `acemusic ps` in ra địa chỉ. |
| Máy tính hết bộ nhớ | Dưới **Cài đặt** › **Mô hình**, chọn tạo theo giai đoạn hoặc một mô hình ngôn ngữ nhỏ hơn, hoặc đóng các chương trình khác dùng card đồ họa |
| **Cài SheetSage2 trước** | Các bản cover của bài hát không có bản nhạc cần nó; theo các bước trên trang hoặc trong [COVER.md](COVER.md) |

<a id="report-a-problem"></a>

### Báo cáo một sự cố

Khi một bài hát, hình, video hoặc lần tách thất bại, một thông báo cho biết lý do. Nhấn **Báo cáo một sự cố…** trên nó, hoặc mở **Cài đặt** › **Nhật ký và phản hồi** bất cứ lúc nào.

Cửa sổ mở ra đã được điền sẵn lỗi, phiên bản, hệ thống của bạn và phần cuối của nhật ký. Thêm những gì bạn đang làm và thay đổi hoặc xóa bất cứ thứ gì bạn thích. **Mở GitHub** mở một vấn đề mới với văn bản này, và không có gì công khai cho tới khi bạn gửi nó tại đó. **Sao chép** lấy toàn bộ văn bản, chẳng hạn cho Discord.

Tên người dùng, các thư mục cá nhân, địa chỉ email và khóa của bạn được loại bỏ trước khi nhật ký được hiển thị, sao chép hoặc xuất. Khi dịch vụ chạy trong một thiết bị đầu cuối, nhật ký của nó nằm trong cửa sổ đó thay vào đó.
