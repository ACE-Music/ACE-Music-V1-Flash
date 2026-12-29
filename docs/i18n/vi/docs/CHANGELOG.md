<a id="changelog"></a>

# Nhật ký thay đổi

[English](../../../CHANGELOG.md) · [简体中文](../../zh/docs/CHANGELOG.md) · [日本語](../../ja/docs/CHANGELOG.md) · [한국어](../../ko/docs/CHANGELOG.md) · Tiếng Việt

Những thay đổi đáng chú ý của ACE Music V1 Flash. Phiên bản theo [Semantic Versioning](https://semver.org).

<a id="unreleased"></a>

## Chưa phát hành

- **Mô hình không vừa được khởi động với ít hơn.** Khi các mô hình hết bộ nhớ hoặc driver đồ họa hỏng lúc bắt đầu, ACE Music tự thử lại với cài đặt cần ít hơn, giữ những gì hoạt động, và cho bạn thử lại các cài đặt được khuyến nghị. Xem [Nếu Flash không làm nóng được](INSTALL.md#if-flash-fails-to-warm-up).
- **Nguyên nhân của một lần khởi động thất bại được hiện** trên trang, trong terminal và trong một báo cáo sự cố. Trước đây, nó chỉ nằm trong nhật ký.
- **Mô hình viết và các mô hình nhạc không còn tranh bộ nhớ đồ họa.** Việc viết chờ tới khi các mô hình nhạc đã nạp, và một bài hát chờ tới khi mô hình viết, kể cả mô hình trong Ollama, đã rời card.
- **Chọn thứ mà một ca sĩ hay một phong cách được lấy từ.** **Đoạn** trên thẻ của bài hát đã chọn hiện 20 giây được dùng trên dạng sóng của nó. Di chuyển chúng và nghe, hoặc để chương trình chọn. Xem [Giọng và phong cách từ bài hát khác](APP.md#voice-and-style-from-other-songs).
- **Bản cover theo nhịp bạn viết.** "124 BPM" trong mô tả nay đặt nhịp của một bản cover, và thẻ nói vậy trước khi bạn bấm **Tạo**. Giai điệu giữ tốc độ gần nhất với tốc độ của chính nó, kể cả với trường **BPM** của kế hoạch, nên một bài hát ở 74 BPM trở thành bài ở 148 mà không bị hát nhanh gấp đôi.
- **Cover không lời.** Một công tắc trao giai điệu đã hát cho một nhạc cụ. Trong terminal: `acemusic remix --instrumental`. Xem [Phối lại một bài hát](APP.md#remix-a-song).
- **Gói Python trên ổ khác.** Thiết lập hiện môi trường Python đi đâu, vài gigabyte, và có thể đặt nó ở nơi khác. Trước đây, chỉ một biến môi trường mới làm được.
- Viết lời trên Windows và Linux: khi một driver đồ họa làm mô hình viết sập lúc nó khởi động, ACE Music thử lại mà không có các phần driver gây ra nó, rồi không có card đồ họa. Trước đây, nó kết thúc với một mã thoát và không viết gì.
- Giải mã một bài hát đã xong mất ít thời gian hơn trên Mac với M4 Pro, với cùng kết quả. Cảm ơn [@luca-labarbera](https://github.com/luca-labarbera).
- Trang, ứng dụng máy tính và Thiết lập có tiếng Thổ Nhĩ Kỳ. Cảm ơn [@buzisuzi07-bot](https://github.com/buzisuzi07-bot).
- Trình biên tập không còn hiện 1:60 cho một độ dài vừa dưới hai phút. Cảm ơn [@Elifanny](https://github.com/Elifanny).
- Hướng dẫn cài đặt nói cách đặt môi trường Python lên ổ khác trong Windows. Cảm ơn [@sep-zxy](https://github.com/sep-zxy).

## 0.4.3

- **Một thú cưng trên máy tính của bạn.** Thu nhỏ hoặc đóng cửa sổ và một thú cưng thế chỗ nó: nó nhảy theo nhịp, ngủ thiếp đi, lớn lên cùng nhạc bạn nghe, và mỗi loại trong 24 loại có khoảnh khắc riêng. Thú cưng của bạn nở từ một quả trứng, với số, màu sắc và quần áo mà hầu như không ai khác có. Một trình phát mini làm cùng việc mà không có lông. Xem [Thú cưng máy tính](APP.md#the-desktop-pet).
- **Thoát hoàn toàn, và một menu trong thanh menu.** Đóng cửa sổ của ứng dụng máy tính không còn kết thúc nó. **Thoát hoàn toàn** kết thúc ứng dụng, dịch vụ và các mô hình cùng lúc; nó nằm trong menu của biểu tượng trong thanh menu hoặc khay hệ thống, cạnh **Mở**, **Cài đặt** và **Kiểm tra cập nhật**. Xem [Cửa sổ ứng dụng máy tính và khay hệ thống](APP.md#the-desktop-window-and-the-tray).
- **Lần tải tìm được đường.** Khi không tới được Hugging Face, GitHub hoặc PyPI hoặc chúng bò chậm, ACE Music tự lấy một máy nhân bản, đi tiếp từ nơi lần tải đã dừng, và kiểm tra mọi tệp. Nó bao gồm mô hình, engine, gói Python và cập nhật; tự chọn nguồn trong Thiết lập hoặc Cài đặt. Xem [Nguồn tải](INSTALL.md#download-sources).
- **Windows với card NVIDIA: mô hình ngôn ngữ khởi động lại sau một lần cập nhật.** Sau lần cập nhật từ 0.4.1 lên 0.4.2, việc làm nóng có thể dừng với "Failed to find C compiler". Trình biên dịch đi cùng các gói đã cài, và nay nó được tìm thấy khi chúng thuộc về một phiên bản trước.
- **Lời và mô tả viết trên máy tính của bạn.** **Đơn giản** làm một bài hát trọn vẹn từ một câu. Trong **Nâng cao**, **Mở rộng** viết một mô tả ra, thẻ chỉ cách một cú bấm, và **Viết lời** hoặc **Đổi lời** làm việc trên các từ. Nó chạy ngoại tuyến với một mô hình từ Thiết lập, với chính ACE-Step 1.5, hoặc với Ollama và LM Studio. Xem [Viết lời và mô tả](APP.md#write-lyrics-and-descriptions).
- **Một thanh cho bài hát tham chiếu.** Bài hát tham chiếu, ca sĩ và phong cách được chọn ở một nơi, mỗi thứ nói nó làm gì, và một bài hát đã chọn được hiện dưới dạng thẻ ghi **Cover**, **Ca sĩ** hoặc **Phong cách**.
- **Cài đặt tạo trong một cửa sổ.** Thứ sẽ tạo, kế hoạch, âm thanh và các giá trị nâng cao đứng theo nhóm, mỗi mô hình chỉ hiện những gì nó có, và dòng trong biểu mẫu nêu tên những gì bạn đã đổi. Xem [Làm một bài hát](APP.md#make-a-song).
- **Một trợ lý trong trình biên tập chạy trên máy tính của bạn.** Nói thứ cần đổi trong dự án của bạn; nó làm việc với cùng các mô hình ngôn ngữ, không cần internet. Xem [Trợ lý AI](APP.md#ai-assistants).
- **Rãnh như trong trình biên tập video.** Dòng thời gian của trình biên tập có nút **Thêm rãnh** cho video, văn bản, hiệu ứng và âm thanh. Rãnh được kéo lên xuống bằng tên của chúng, văn bản, hình ảnh và hiệu ứng nằm theo bất kỳ thứ tự nào, và một đoạn phim thả giữa hai rãnh sẽ có rãnh riêng. Xem [Rãnh, mặt nạ và hiệu ứng](APP.md#tracks-masks-and-effects).
- **Hiệu ứng, mặt nạ và khung khóa.** 21 hiệu ứng trên rãnh riêng của chúng, sáu hình mặt nạ cho mọi đoạn phim, chín chế độ hòa trộn, lật và cắt, và khung khóa cho vị trí, kích thước, xoay, độ mờ, âm lượng, màu sắc và cường độ của một hiệu ứng. Đoạn phim và mặt nạ được phóng và xoay bằng tay cầm trên hình. Agent có thể dùng mọi thứ qua `acemusic project edit`.
- **Rãnh tách, nốt và giọng trong trình biên tập.** Studio không còn là một trang riêng. Tách một bài hát, biên tập nốt của một rãnh tách, chép lời của nó và đổi giọng của nó dưới cùng dòng thời gian với video và văn bản của bạn, với một bộ trộn, và lưu bản trộn thành một bài hát mới. Xem [Studio](APP.md#the-studio).
- **Những điều cơ bản của cắt dựng.** Ripple, dấu mốc, đóng băng khung, thay một tệp, tắt đoạn phim, sao chép một diện mạo, âm lượng vẽ trên đoạn phim, năm cách đi từ khóa tới khóa, đường dẫn trên hình, bốn hình nữa, màu nền, toàn màn hình, và viền, khoảng cách cùng nhiều thứ nữa cho văn bản. Xem [Cắt và sắp xếp](APP.md#cut-and-arrange).
- **Trình biên tập hoạt động như CapCut.** Chuyển cảnh nằm trên vết cắt và được kéo ở đó; rãnh chính đóng các khoảng trống của nó; video mang âm thanh riêng; đảo ngược, gương, xoay, hoạt ảnh, nhóm, khoảng, chế độ chia và trục xem trước là mới; menu, bảng và phím tắt ở nơi CapCut có chúng, với bộ Final Cut Pro X và Premiere Pro của nó. Xem [Chuyển cảnh](APP.md#transitions).
- **Đoạn phim ghép, phụ đề và nhiều thứ nữa từ CapCut.** Làm một đoạn phim từ nhiều đoạn và mở nó bằng bấm đúp. Giọng nói và lời trở thành phụ đề với một mô hình trên máy tính này. Cũng mới: tốc độ từ 0.1 tới 100 lần và theo một đường cong, nhịp tự động, mặt nạ vẽ bằng bút, ghi giọng của bạn, và phím tắt của riêng bạn. Một đoạn phim phát nhanh hơn hoặc chậm hơn nay giữ cao độ của nó; **Cao độ theo tốc độ** mang âm thanh cũ trở lại. Xem [Cắt và sắp xếp](APP.md#cut-and-arrange) và [Phụ đề](APP.md#captions).
- `acemusic remix` và **Phối lại** dưới **Thêm** làm lại một bài hát theo phong cách khác, với giai điệu và lời của nó, một nhịp mới và, nếu bạn thích, hợp âm mới. Xem [hướng dẫn CLI](CLI.md#remixes).
- Một bài hát mới có thể lấy ca sĩ từ một bài hát và phong cách từ một bài hát khác: `acemusic run --voice` và `--style`, hoặc **Ca sĩ** và **Phong cách** trong Tạo. `acemusic reference` chọn đoạn. Xem [hướng dẫn CLI](CLI.md#voice-and-style-references).
- Với nạp theo giai đoạn trên vLLM, tiến trình của mô hình ngôn ngữ có thể ở lại sau một bài hát và giữ bộ nhớ đồ họa, cho tới khi bài hát tiếp theo hết bộ nhớ. Nay nó bị kết thúc cùng worker của nó. Cảm ơn [@GootGame](https://github.com/GootGame) và [@hexwander](https://github.com/hexwander).
- Thiết lập trên Windows đi tiếp khi thư mục tải của uv là một liên kết hỏng, hoặc khi PowerShell không nằm trong `PATH`. Với `ACEMUSIC_RUNTIME_DIR`, các lần tải cũng đi tới thư mục đó, không tới ổ hệ thống. Cảm ơn [@ychph](https://github.com/ychph).
- Một mô tả bị thiếu, hoặc một mô tả quá dài cùng với lời, được hiện cạnh **Tạo** và không còn là một thất bại phải báo cáo. Cảm ơn [@sep-zxy](https://github.com/sep-zxy).
- **Báo cáo sự cố** không còn mở một trang lỗi của GitHub khi nhật ký dài.
- Dịch vụ không còn giữ một lõi xử lý bận trong lúc nó chờ việc để làm. Một lần khởi động ứng dụng máy tính mất lâu không còn kết thúc với "the service did not start" trong lúc dịch vụ vẫn đang khởi động.

## 0.4.2

- **Một trình biên tập cho âm thanh và hình ảnh.** **Trình biên tập** mở một dòng thời gian với bao nhiêu rãnh tùy bạn cần: bài hát, rãnh tách, giọng nói, âm thanh, video, hình ảnh, văn bản và 41 chủ đề. Cắt, di chuyển, mờ dần, đổi tốc độ và màu sắc, trộn với tông, nén và vang, và xuất MP4 hoặc WAV. Video nhạc và bản trộn của Studio cũng mở ở đó, và các bản cắt trước được mang qua. Xem [Trình biên tập](APP.md#the-editor).
- **Làm đoạn phim trên dòng thời gian.** Giọng nói, âm thanh, nhạc, hình ảnh và video được làm ở nơi bạn cần chúng, với mô hình bạn chọn. Một video có thể đi tiếp từ video cuối.
- **Agent có thể biên tập cùng bạn.** `acemusic project` cho nhiều agent làm việc trên một dự án cùng lúc trong lúc bạn xem và biên tập theo. Chúng thấy hình ảnh, vẽ bằng mã và chỉ rút lại thay đổi của chính chúng. Các lệnh nằm trong [skill cho agent](../../../../skills/acemusic/SKILL.md#edit-a-film-on-many-tracks).
- **MiniMax H3**, một mô hình video mở làm âm thanh cùng với hình ảnh, chạy trên máy tính này ở ba cỡ công việc: H3 Flash ở 480p hoặc 768p, và mô hình đầy đủ. Nó cũng được đề nghị trực tuyến qua fal, OpenRouter, Replicate và WaveSpeed, với H3 Max ở hai nơi đầu.
- Bài hát đã tải lên: lần biên tập đầu tiên trên trang đề nghị tải bộ mã hóa âm thanh và đi tiếp khi nó ở đó. Trước đây, một trình duyệt chỉ nêu tên một lệnh.
- Mô hình có thể được thêm trong Thiết lập trong lúc dịch vụ chạy. Trước đây, mọi tệp mới chờ dịch vụ dừng, và bộ mã hóa âm thanh không thể được cài trên Windows (lỗi 33). Dịch vụ chỉ bị dừng khi một tệp nó dùng bị thay thế, và không bao giờ trong lúc nó làm một bài hát.
- Không có khóa cho ACE Music API, Spin, bản cover và bản biên tập dẫn tới nơi nhập khóa thay vì hiện một lỗi phải báo cáo. Với một mô hình nhạc trên máy tính, cùng nơi đó dẫn trở lại nó, và Thiết lập không còn đề nghị **Dùng trực tuyến**, thứ chuyển sang mô hình trực tuyến mà không hỏi. Mô hình trên máy tính này không bao giờ cần khóa.
- Một mô tả và lời quá dài cùng nhau không còn bị gọi là mô tả bị thiếu. Một giai điệu không có dòng khóa có thể được gửi tới ACE Music API.
- YuE2 vừa trên card đồ họa 8 GB. Mô hình ngôn ngữ và mô hình âm học của nó nay thay phiên nhau trên card dưới 12 GB, với cùng kết quả. Trước đây, cả hai được nạp cùng lúc và một card 8 GB hết bộ nhớ ở bài hát đầu tiên. Card nhỏ hơn được báo vậy trước khi bất cứ thứ gì được nạp.
- Trên Linux, FFmpeg và các chương trình khác của hệ thống không còn nạp một thư viện của AppImage sau một lần cập nhật, hoặc khi ACE Music được khởi động từ một AppImage khác. Bản cover có thể hỏng ở đó với một ký hiệu không xác định trong `libcurl`.
- Trang, ứng dụng máy tính và Thiết lập có tiếng Đức, do [@bapcules](https://github.com/bapcules) dịch.
- Khi một hình ảnh hoặc một đoạn video không thể được vẽ, trang nói vì sao, ví dụ một bộ đệm không vừa trong bộ nhớ. Trước đây, nó chỉ hiện `exit status: 1`.
- Một lần tải bắt đầu ngay sau một lần tải khác hoặc ngay sau khi dịch vụ kết thúc không còn thỉnh thoảng nói thư mục mô hình đang được dùng.
- Cập nhật giữ những gì đã được cài. Engine audio.cpp và các gói Python được dùng lại khi phiên bản mới cần cùng những thứ đó, nên một lần cập nhật mất vài giây và hoạt động ngoại tuyến. Trước đây, mọi phiên bản cài cả hai lại.
- Thay thế hoặc chèn một phần không còn hỏng với "The language model keeps ending the song inside this section". Khi các lần thử mới cứ kết thúc sớm hết lần này tới lần khác, phần đó vẫn được viết tới độ dài đầy đủ của nó.
- Một bản cover theo nhịp bạn nhập. Bản nhạc nó hát theo được di chuyển tới nhịp đó, và độ dài của nó cùng theo. Trước đây, chỉ kế hoạch có nhịp mới và nhạc giữ nhịp gốc.
- Một mô hình hình ảnh hoặc video cần nhiều bộ nhớ hơn một Mac có bị từ chối trước lần tải, với cả hai con số.
- Một bài hát đã bị xóa ở nơi khác được đóng với một thông điệp rõ ràng, thay vì "unknown session or range". Bản cover tìm phần bổ sung SheetSage2 trong thư mục mô hình mà không cần thiết lập nữa. Đóng chương trình trong lúc làm nóng không còn bị ghi là thất bại.

## 0.4.1

- **Bài hát làm trực tuyến bởi ACE Music V1 và V1.1 Preview.** [ACE Music API](APP.md#songs-made-online) chạy cả hai với khóa API của chính bạn, không cần mô hình hay card đồ họa trên máy tính của bạn. Nhập khóa trong **Cài đặt** › **Nhà cung cấp** và chọn mô hình trong menu mô hình. Bài hát phát trong lúc chúng được làm và được giữ trong thư viện như mọi bài hát khác. Spin cũng hoạt động với chúng, và cẩn thận với những gì nó đặt. Từ terminal: `acemusic service start --model acemusic-api`. Không có mô hình trên máy tính, trang và Thiết lập nay hiện đường vào này, và trợ lý kết nối qua `acemusic mcp` hỏi trước khi chúng đặt một bài hát. Mỗi bài hát được tính tiền vào khóa của bạn.
- Tải xuống và `acemusic export` có thể lưu một bài hát, hoặc một rãnh tách, dưới dạng Ogg Vorbis (`.ogg`). Nó là stereo 48 kHz, như FLAC, MP3, WAV, M4A và Opus.
- Bài hát đã tải lên có thể được tiếp tục và kết xuất lại. Bộ mã hóa âm thanh tùy chọn (`acemusic setup --audio-encoder`) biến một lần tải lên thành latent và token nhạc bằng `acemusic encode` hoặc ở lần biên tập đầu tiên của nó trên trang. `acemusic rerender` làm lại âm thanh của một bài hát đã xong từ token của nó. Bộ mã hóa chạy trên PyTorch và trên MLX. Xem [Cover](COVER.md).
- Một phần của một bài hát đã xong có thể được thay thế, với lời mới nếu bạn thích. Nhạc cũng có thể được chèn, hoặc một phần bị cắt bỏ. Dùng `acemusic replace` hoặc **Biên tập bài hát này**, nơi bạn chọn phần trên dạng sóng. Mọi âm thanh ngoài các mối nối vẫn là của bản gốc. `acemusic rerender --strength` và **Cường độ biến thể** đặt một lần kết xuất mới đi xa khỏi bài hát bao nhiêu, và `retake` lấy lời mới. Chỉ âm thanh PyTorch và MLX. Xem [hướng dẫn CLI](CLI.md).
- Hissyfilter là một bộ lọc tùy chọn sau bộ giải mã âm thanh, mặc định tắt, cho mọi bài hát Flash. `acemusic setup --audio-encoder` cài nó. Dùng công tắc cạnh cài đặt DiT, hoặc `--hissyfilter`. Chỉ âm thanh PyTorch và MLX. Xem [Cover](COVER.md).
- ACE-Step, YuE2 và audio.cpp từ chối `--hissyfilter`. Bộ lọc chỉ chạy sau bộ giải mã âm thanh Flash.
- Bài hát ACE-Step 1.5 không còn bị kẹt lặp lại một âm thanh hoặc một đoạn ngắn thường xuyên như trước. Trước nhạc, mô hình ngôn ngữ của nó nay viết một kế hoạch đầy đủ: một mô tả của riêng nó, nhịp, khóa, nhịp điệu, ngôn ngữ và độ dài, như trong ACE-Step 1.5 gốc. Giá trị bạn nhập được giữ. Một bài hát làm không phát trực tuyến mà vẫn bị kẹt được viết lại từ một điểm trước đó hoặc từ đầu. Nó cũng bốc mã nhạc theo cách bản gốc làm trong thực tế, không có giới hạn top-p: giới hạn đó là thứ làm nhiều bài hát bị kẹt.
- ACE-Step 1.5 có thể làm bài hát mà không suy nghĩ: tắt **Suy nghĩ** trên trang, hoặc dùng `--no-think` hoặc `"think": false`. Mô hình ngôn ngữ khi đó chỉ viết kế hoạch, và DiT làm cả bài hát từ đó.
- Bài hát ACE-Step 1.5 phát trực tuyến hát lời của chúng theo thứ tự. DiT từng chỉ nhận mã nhạc của cửa sổ hiện tại cùng với mọi lời, và hát các dòng sau quá sớm. Mọi cửa sổ nay được làm như một phần của cả bài hát.
- ACE-Step 1.5 trên Mac dùng trọng số 4-bit (mô hình ngôn ngữ 4B, dưới 24 GB bộ nhớ) lại theo mô tả và lời: sáu lớp đầu tiên của mô hình ngôn ngữ ở lại 8 bit, tốn thêm 0.3 GB bộ nhớ.
- Với một bản nhạc, Flash giữ nhịp điệu, nhịp và khóa bạn nhập. Nay chúng đứng trong tiêu đề của bản nhạc cũng như trong kế hoạch. Trước đây, chỉ kế hoạch có chúng, và bản nhạc vẫn có thể được viết ở nhịp điệu, nhịp hoặc khóa thường dùng cho phong cách.
- Sửa nhỏ hơn. Một tệp `.opus` đã xuất thả lên trang được lấy làm âm thanh. Ứng dụng máy tính hỏi nơi lưu tệp M4A, Opus và Ogg trước khi nó làm chúng, như nó làm cho các định dạng khác. Nghe bản gốc quanh một vết cắt theo âm lượng và tắt tiếng của trình phát. Nút xuất đầu vào của một bài hát bị tắt, và nói vì sao, cho các phiên bản mà đầu vào không thể xuất. Studio tìm các phần của bài hát dài với ít bộ nhớ hơn nhiều.

## 0.4.0

- **Hình bìa vẽ trên máy tính này.** **Đổi hình bìa** vẽ bìa mới cho một bài hát với một trong 39 mô hình ảnh, từ FLUX.2 klein và Z-Image-Turbo tới Stable Diffusion, ở mười hai phong cách, với một cảnh được gợi ý từ tiêu đề, mô tả và lời của nó. Các mô hình nằm trong cùng thư viện với các mô hình audio.cpp, với cùng tìm kiếm và bộ lọc; chúng chạy qua stable-diffusion.cpp, không cần Python, và nhường chỗ cho bài hát. [Phiên bản engine](SDCPP.md#update-or-roll-back) ở cạnh nhau, nên bạn có thể cập nhật và quay lại, và bạn có thể thêm mô hình của riêng mình. Trong [video nhạc](APP.md#music-videos), ba chủ đề được làm từ hình ảnh, và một nút vẽ một bộ theo lời. `acemusic picture` làm điều tương tự từ terminal. Xem [Hình bìa](APP.md#artwork).
- **Video nhạc.** **Video** trong **Bài hát hiện tại** biến mọi bài hát đã xong thành một phim vẽ từ chính bài hát, với 41 chủ đề, ba bộ lọc, ba hình dạng và lựa chọn màu của bạn, và lưu cả bài hát hoặc 15 tới 60 giây hay nhất của nó dưới dạng MP4. Trong các chủ đề **Dữ liệu thật**, mọi thứ trên màn hình là nốt, token và latent của chính bài hát. Trong **Flash viết một bài hát**, nốt, số token và dạng sóng là thật. Chủ đề không cần mô hình video, lần tải hay FFmpeg. Xem [Video nhạc](APP.md#music-videos).
- **Đoạn video làm bởi một mô hình.** **Hình ảnh** › **Video** nay có hai cách tách bạch rõ ràng: **Làm bởi một mô hình** và **Vẽ từ âm thanh**. Với cách đầu, FastWan 2.2 hoặc LTX-2.3 làm đoạn phim năm giây trên máy tính của bạn, từ từ ngữ hoặc từ một hình ảnh, và chúng được cắt theo các phần và nhịp của bài hát. Chọn mô hình tại chỗ: Seedance, Kling, Wan hoặc Veo trực tuyến, hoặc một mô hình của máy tính này với lần tải của nó. Khóa API của sáu nhà cung cấp, fal.ai trước, được nhập trong **Cài đặt** › **Nhà cung cấp**. Một **Hướng dẫn phong cách** với 48 hình ảnh ví dụ giúp viết mô tả, và một đoạn phim có thể bắt đầu và kết thúc với một hình ảnh của bạn. `acemusic picture --video` và `acemusic video --clips` làm điều tương tự từ terminal. Xem [Đoạn video làm bởi một mô hình](APP.md#video-clips-made-by-a-model).
- **Spin.** Bài hát mới nối tiếp nhau, đổi trong lúc bạn nghe. Bắt đầu từ một đĩa hoặc một bài hát bạn có; các thành phần đứng ở giữa trình phát: thể loại và nhạc cụ với một mức, một cảm xúc giữa tối và sáng, bình tĩnh và sôi động, giọng, tốc độ, lời, và bài hát trong thư viện của bạn từ cảm hứng tới cover. Bài hát tiếp theo được viết từ hỗn hợp mới ngay lập tức. Hỗn hợp có thể được lưu và quay lại, một bộ hẹn giờ dừng nó, và một nút lưu 15 giây hay nhất của một bài hát thành một đoạn phim cao. Lời đến từ các dòng đã viết bằng tiếng Trung hoặc tiếng Anh, nên không cần mô hình khác. Bài hát tiếp theo luôn được viết trước, và bấm **Bài hát tiếp theo** sớm không bao giờ dừng nhạc. Một núm đặt tốc độ; khóa, nhịp và thẻ của riêng bạn có thể được chọn; hình ảnh phía sau di chuyển cùng trống, và một nút chỉ để lại hình ảnh đó và nhạc.
- **Video nhạc bạn có thể tự cắt.** Một dòng thời gian với video và âm thanh: chia, kéo, sắp xếp lại và hoàn tác, đưa hình ảnh và video của riêng bạn vào, và xuất tới 4K. Chọn chủ đề theo thứ tự vẫn tự sắp xếp phim. Một bài hát đang phát trong Spin trở thành video nhạc với một cú bấm, và `acemusic video` làm một video từ terminal.
- **Trợ lý AI.** **Cài đặt** tìm ChatGPT, Claude, Cursor và Gemini CLI trên máy tính này và kết nối chúng với một cú bấm, để chúng có thể viết bài hát và làm video nhạc cho bạn. Xem [Trợ lý AI](APP.md#ai-assistants).
- **Thẻ Hình ảnh và một thư viện của mọi thứ.** **Hình ảnh**, cạnh **Bài hát**, **Giọng nói** và **Âm thanh**, làm hình bìa và video nhạc cho mọi bài hát. Hình ảnh và video nay đứng trong thư viện cạnh các bài hát, có thể lọc theo loại và theo mô hình.
- **Tải nhiều bài hát cùng lúc.** **Chọn** trong thư viện nay cũng tải các bài hát đã chọn thành một ZIP, ở định dạng bạn tải bài hát.
- **Cài đặt trong chín nhóm, và sự cố báo cáo trong một bước.** **Cài đặt** › **Nhật ký và phản hồi** hiện nhật ký. Khi thứ gì đó hỏng, **Báo cáo sự cố…** mở một issue GitHub đã điền sẵn lỗi, hệ thống của bạn và nhật ký. Bạn tự đọc và gửi; tên, thư mục và khóa của bạn bị xóa trước.
- **Dễ dùng hơn.** Trang vừa với điện thoại ở mọi ngôn ngữ, tiếng Ả Rập đọc từ phải sang trái xuyên suốt, và bàn phím ở lại trong các trang toàn màn hình. Khi dịch vụ cục bộ dừng, trang nói vậy và tự kết nối lại.
- Flash có thể nạp một LoRA cho DiT của nó, một mình hoặc cạnh một LoRA mô hình ngôn ngữ. Chọn một trong hai trong hộp thoại **LoRA**, hoặc khởi động với `--dit-lora` và `--dit-lora-scale`. Chỉ âm thanh PyTorch và MLX.
- Studio lại tìm thấy bộ căn lời cho việc chép lời.
- Trên Windows với hai GPU AMD, GPU lớn hơn được chọn, và độ chính xác mô hình ngôn ngữ bạn chọn được dùng.
- Trên PyTorch ở chế độ ít VRAM, mô tả và lời mới được mã hóa nhanh hơn khi máy tính có khoảng 13 GB bộ nhớ trống. Với ít hơn, không gì thay đổi.
- Dạng sóng của một bài hát giữ một thang trong lúc nó tải hoặc đang được làm, thay vì co lại với mỗi mảnh đến.
- Ứng dụng máy tính nhận thấy khi dịch vụ của một phiên bản trước vẫn đang chạy và đề nghị khởi động lại nó, thay vì hiện trang trước.
- Trong Thiết lập, nút ở dưới tải các mô hình đã chọn, với kích thước của chúng, và trở thành **Bắt đầu** khi chúng ở đây; dòng cạnh nó nêu tên thứ còn thiếu. Trước đây, **Bắt đầu** ở lại màu xám và lần tải nằm dưới cả thư viện. Các liên kết từ hình bìa và video mở Thiết lập ở các mô hình đó. Nơi **Giọng nói** và **Cài đặt** không có nút tải, chúng nói nơi mở Thiết lập.

## 0.3.4

- Sau một lần cập nhật, ứng dụng máy tính hiện một lần những gì mới trước khi nó khởi động.
- Chọn nhiều bài hát trong thư viện, với Shift+bấm cho một khoảng, và xóa chúng cùng nhau.
- Sau khi tạo lại từ một điểm, lặp các giây quanh vết cắt và chuyển giữa bản thu mới và bản gốc. Một lần thu lại không có bản nhạc cũng có thể dùng độ dài ở bên trái.
- Trên iPhone và iPad, bài hát phát trong Safari khi công tắc chuông/im lặng được đặt im lặng.
- Khi chuẩn bị môi trường của một mô hình thất bại, Thiết lập hiện các dòng cuối trình cài đã in thay vì nói lần tải không xong, và giữ chúng trong `setup.log`.
- ACE-Step 1.5 trên PyTorch giải mã bài hát dài trong các ô 10 giây. Ở chế độ theo giai đoạn, nó giải phóng DiT trước, và CUDA nay tôn trọng chế độ đó khi chế độ ít VRAM tắt.
- Văn bản gõ về một bài hát được lưu vào bài hát đó, kể cả khi bạn mở một bài hát khác trong lúc gõ.
- **Lưu thành phiên bản mới** trong Studio giữ các nốt bạn nghe khi một rãnh phát MIDI của nó.
- Tệp MIDI bắt đầu nhanh hơn 120 BPM giữ nhịp của chúng, và bản cover đọc bản nhạc viết `K:D minor` hoặc `Q:60`.
- Trên Linux và macOS, phát trực tuyến truyền âm thanh giữa các tiến trình của ACE Music trong bộ nhớ dùng chung thay vì tệp tạm. Đặt `ACEMUSIC_AUDIO_IPC=file` để quay lại tệp.
- Flash chạy nhanh hơn trên Moore Threads MTT S5000, và [hướng dẫn thiết lập](MUSA.md) cùng các số đo được cập nhật.
- Các bước SheetSage2 thủ công nêu tên các bản sửa hoạt động cùng nhau, và kiểm tra nói cách sửa một thư mục có bản sửa khác.

## 0.3.3

- **Studio** chia mọi bài hát đã xong trong thư viện thành rãnh tách và cho bạn làm việc trên chúng. Chọn từ HTDemucs (4 hoặc 6 rãnh tách), BS-RoFormer, Mel-Band RoFormer, DBS (nhạc, giọng nói và hiệu ứng) và DeFormer (12 rãnh tách). Rồi chép một rãnh thành MIDI và biên tập nó trong piano roll, chép lời của giọng hát, đổi giọng của giọng hát, hoặc thay nó bằng tiếng hát tổng hợp trên lời mới. Xuất một rãnh, bản trộn hoặc nốt, hoặc lưu kết quả thành một bài hát mới. Các mô hình chạy qua audio.cpp; cài chúng từ Thiết lập, nơi mỗi mô hình hiện giấy phép của nó. Xem [Studio](APP.md#the-studio).
- Nhiệm vụ Studio dài hiện một thanh tiến độ đếm các đoạn của mô hình và ước tính thời gian còn lại, và **Hủy** dừng chúng trong một giây. Rãnh tách được giữ cùng bài hát dưới dạng Opus.
- Trên macOS, ứng dụng đã tải không còn bị báo là hỏng. macOS hỏi một lần để xác nhận mở nó (**Vẫn mở** trong Quyền riêng tư & Bảo mật). Nếu macOS đang hỏi quyền truy cập một thư mục mô hình trong Tải xuống, Tài liệu hoặc Màn hình nền, màn hình tải nay nói vậy.
- Cửa sổ ứng dụng máy tính mở lại ở kích thước và vị trí cuối của nó.
- Bài hát tham chiếu nhận một nút tải lên, tệp WAV và âm thanh khác đã thả, và một bản nhạc ABC đã dán hoặc thả, được giữ qua các lần tải lại.
- Xuất bản nhạc dưới dạng văn bản ABC hoặc khuông nhạc đã vẽ. Bản nhạc ở 6/8 và nhịp cắt phát ở nhịp chúng nêu, và piano roll vẽ vạch nhịp của nó theo nhịp điệu của bản nhạc.
- Khi mô hình chọn chúng, nhịp, khóa và nhịp điệu của kế hoạch theo bản nhạc của chính nó. Di chuyển một bản nhạc sang khóa khác giữ cách viết hợp âm, dấu sửa khóa, vạch lặp và giọng nội tuyến hợp lệ.
- Mỗi bài hát trong thư viện có thể có một bình luận, mà tìm kiếm thư viện cũng tìm thấy.
- Khi engine của vLLM dừng, bài hát kết thúc với một lỗi thay vì chờ mãi. Một tinytag bị thiếu được báo theo tên. Một bản cài gốc kiểm tra một Python tìm thấy cạnh nó có thể chạy ACE Music trước khi bỏ qua thiết lập môi trường chạy.

## 0.3.2

- Phát lại và xuất WAV, FLAC và MP3 nội suy các đoạn hỏng tới 100 ms mỗi kênh. Khoảng trống dài hơn báo vị trí của chúng. Bản ghi gốc ở nguyên vẹn.
- Xuất ứng dụng máy tính nay cho phép tới 30 phút để dịch vụ chuẩn bị tệp trước khi việc truyền bắt đầu.
- Biên tập một nốt piano roll giữ cao độ của các nốt sau bị ảnh hưởng bởi dấu biến của nó. Thả một tệp JSON đầu vào đã xuất lên trang để dùng lại cài đặt.
- Trên Linux, Flash dùng lấy mẫu vLLM gốc khi trình biên dịch CUDA đã nhận diện thiếu `--compress-mode`. Windows yêu cầu hệ thống trả lỗi nạp DLL cho worker mà không có hộp thoại chặn.
- Khi một lần chuyển mô hình thất bại và lựa chọn trước được khôi phục, trang hiện một thông báo và đường dẫn nhật ký dịch vụ khi khả dụng.
- Trên ROCm, Flash dự phòng về bộ điều hợp Qwen3.5 gốc khi vLLM thiếu bản triển khai AMD. Điều này cho Flash khởi động trên các bản dựng như vLLM 0.33 cho Hygon DCU.
- [Hướng dẫn Hygon DCU](HYGON_DCU.md) mới bao gồm thiết lập thủ công và tạo bài hát trên Linux với DTK 26.10 hoặc 26.04.

## 0.3.1

- Phát lại xử lý âm thanh đã xong trong các khối bốn giây để giữ bộ nhớ tạm thấp. Trên GPU NVIDIA, chế độ ít VRAM dùng lại bộ đệm bộ giải mã trong mỗi yêu cầu và giải phóng các khối không dùng khi yêu cầu kết thúc.
- Trình phát bỏ qua các cập nhật dạng sóng và thư viện thừa. Thanh phát lại nay phát sáng đều trong lúc một bài hát phát.
- Trình duyệt từ chối đầu ra 48 kHz hoặc không thể nạp audio worklet có thể dự phòng về tần số lấy mẫu thiết bị hoặc phát lại có đệm. Tìm kiếm trong chế độ đệm dùng lại âm thanh đã nhận. Chờ quyền phát lại không còn làm đình trệ cập nhật bài hát.
- Khi một lô trả kết quả không đầy đủ, các bài hát bị ảnh hưởng nay báo một lỗi thay vì để hàng đợi chờ. Audio Retake chỉ đọc tiền tố và phần chồng lấp nó cần.
- Flash tính tới card NVIDIA đã chọn khi chọn một kế hoạch. NanoVLLM nay làm tròn hình phạt cửa sổ như PyTorch trên CUDA.
- Phát lại không còn xếp hàng sau xuất tệp hoặc chép bản nhạc. Nếu Web Audio im lặng, mở trình phát hệ thống trên một bài hát đã hoàn thành hoặc đã dừng để nghe một MP3.
- Màn hình cảm ứng hẹp giữ điều khiển phát lại trong tầm nhìn. Điều khiển dùng ngôn ngữ đã chọn trong lúc trình kết xuất bản nhạc nạp. Bài hát đã tải lên hiện độ dài của chúng và mọi nhịp, nhịp điệu và khóa khả dụng trong bản nhạc.

## 0.3.0

- Tạo bài hát, giọng nói và hiệu ứng âm thanh trong một không gian làm việc. Duyệt danh mục audio.cpp tùy chọn theo họ, ngôn ngữ và kích thước. Xem lại giấy phép trước khi tải và trong menu mô hình.
- Phân giải các lần tải thường gặp ngoại tuyến và dùng proxy hệ thống macOS. Giữ các bản dựng tùy chỉnh tương thích khi mở lại Thiết lập. Chuyển ngôn ngữ giao diện giữ bản nháp và lựa chọn giọng.
- Giảm chuyển động trong Cài đặt. Hủy Flash hoặc ACE-Step 1.5 nay gửi ID yêu cầu đầy đủ tới vLLM.
- Khi cập nhật, chờ cổng dịch vụ cục bộ đóng kể cả khi mô hình ngừng trả lời trong lúc tắt. Nếu tắt thất bại, hộp thoại hiện lỗi lệnh.
- Windows chờ tiến trình dịch vụ thoát trước khi thay tệp thực thi của nó. Nếu cài đặt thất bại, chọn **Kiểm tra cập nhật** trước khi thoát để thử lại mà không tải lại.

**Nâng cấp trên Windows** — Nếu một phiên bản cũ dừng ở 100%, thoát ACE Music và chạy [trình cài 0.3.0](https://github.com/ACE-Music/ACE-Music-V1-Flash/releases/download/v0.3.0/ACE-Music-Windows-x64-setup.exe) trên bản cài hiện có của bạn. Trình cập nhật mới có hiệu lực sau khi bạn cài 0.3.0.

## 0.2.2

- Đổi quãng tám giọng hát của một bản cover trong lúc giữ phần đệm tại chỗ, hoặc chuyển giọng cả bản nhạc. SheetSage2 giải phóng bộ đệm Metal không dùng trong lúc chép dài trên Apple silicon.
- Chọn nơi lưu âm thanh ứng dụng máy tính trước khi mã hóa bắt đầu. Hủy bỏ qua lần xuất. Ứng dụng máy tính lưu đầu vào JSON trực tiếp, sửa một lỗi địa chỉ HTTP không hợp lệ trên Windows. Nút xóa ở lại hiển thị trong thư viện gọn.
- Nâng cấp CLI giữ mô hình và cài đặt. Khởi động gốc kiểm tra một bản cài Python gần đó thực sự chứa ACE Music.
- Lần tải dùng mô hình và thư mục đã lưu, dùng lại trọng số MLX cục bộ tương thích và báo tệp bị thiếu. Độ chính xác MLX thủ công hoạt động với điều chỉnh tự động tắt.
- Trên Windows, worker Flash kiểm tra đường dẫn đệm vLLM dài trước khi làm nóng. Nếu chỉ lần đổi tên dài thất bại, nó dùng biên dịch thường mà không có vLLM AOT.
- Cập nhật ứng dụng máy tính có thể tải tự động sau khi bạn chọn tham gia. Thoát với dịch vụ vẫn chạy hoãn việc cài đặt.

## 0.2.1

- Nạp một bộ điều hợp LoRA cục bộ cho Flash, YuE2 hoặc ACE-Step 1.0 / 1.5. Điều chỉnh cường độ của nó hoặc gỡ nó khỏi Soạn.
- Xem trước một kế hoạch Flash mà không tạo âm thanh. Biên tập sáu trường của nó trong Soạn, hoặc dùng `acemusic plan` và `acemusic run --plan`.
- Lưu và nhập đầu vào JSON cho bài hát Flash gốc. Nhập kiểm tra LoRA đang hoạt động và điền biểu mẫu mà không khởi động một bài hát.
- Thử lại việc tạo nhạc Flash bị đình trệ từ các token tốt cuối cùng. Chia phép tích chập bộ giải mã PyTorch cuối thành các khối nhỏ hơn trên ROCm để giới hạn bộ nhớ tạm của nó.
- Cải thiện xóa bài hát Windows, chọn nhiều GPU, khởi động trên GPU Turing 8 GB, chọn độ chính xác bộ giải mã và tìm kiếm trong lúc phát lại. Lần thu lại giữ độ sâu vòng gốc.

## 0.2.0

- Cài YuE2, ACE-Step 1.5 và ACE-Step 1.0 bên cạnh Flash. Chuyển mô hình đã cài từ Soạn và cấu hình chúng trong Cài đặt.
- Lọc prompt theo nguồn, kiểm tra tiến độ tạo và xem mô hình nào làm mỗi bài hát. Rãnh đã tải lên có nhãn riêng của chúng. Điều chỉnh âm lượng phát lại độc lập với lần xuất.
- Giảm dùng bộ nhớ trên Apple silicon và GPU Intel và dùng lại công việc trong lúc tạo âm thanh PyTorch.
- Cải thiện khôi phục dịch vụ, tìm FFmpeg trên macOS và khởi động từ AppImage Linux. API cục bộ nay từ chối yêu cầu từ trang khác.

## 0.1.2

- Cài đặt hiện backend đang hoạt động, phần cứng và giới hạn bộ nhớ. Bạn có thể điều chỉnh ngân sách âm thanh và đệm vLLM, và xem khi đối số khởi chạy ghi đè giới hạn đã lưu. Biên tập biểu mẫu giữ lựa chọn drafter và biên dịch âm thanh thủ công.
- Dùng `acemusic profile --save report.json` để lưu một bài đo với cài đặt khởi chạy của nó. Số đọc bộ nhớ CUDA nay hoạt động khi PyTorch báo một UUID GPU không có tiền tố của nó.
- Tạo một bản cover từ bản nhạc đã chép của một bài hát đã tải lên. Điều khiển phát lại theo bài hát đã chọn trong lúc phát lại, chuyển và dừng. Mục hàng đợi mắc kẹt có thể bị xóa sau một lần khởi động lại.
- GPU Turing như T4 và dòng RTX 20 dùng FP16 mặc định. Transformers nay nhận đối số đệm được hỗ trợ bởi phiên bản đã cài.
- Giai đoạn lập kế hoạch loại trừ token nhạc trên vLLM, nano-vLLM và Transformers. Thất bại nạp trước âm thanh báo lỗi gốc và hủy yêu cầu mô hình ngôn ngữ đang chờ.

## 0.1.1

- Thêm cập nhật ứng dụng máy tính và một kiểm tra cập nhật CLI. Apple silicon tải mô hình ngôn ngữ lượng tử MLX. Bộ giải mã âm thanh chuyển sang FP16 trước khi truyền tới GPU.

## 0.1.0

- Chương trình `acemusic`: dòng lệnh, dịch vụ nền, trang web, thư viện và HTTP API.
- Cài một dòng cho macOS, Linux và Windows (`install.sh`, `install.ps1`).
- Ba backend: MLX trên Apple silicon, vLLM và PyTorch trên GPU NVIDIA và AMD, C++ trên llama.cpp và ggml cho thiết bị khác.
- Tạo phát trực tuyến, bản nhạc ở ký hiệu ABC, cover từ một bản nhạc đã chép, thu lại, và xuất FLAC, MP3 và WAV.
- `acemusic profile` để đo một máy tính, và một skill cho agent trong `skills/acemusic`.
