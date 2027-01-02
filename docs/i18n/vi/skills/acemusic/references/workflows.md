<a id="cli-workflows-and-output-contracts"></a>

# Quy trình CLI và hợp đồng đầu ra

[English](../../../../../../skills/acemusic/references/workflows.md) · [简体中文](../../../../zh/skills/acemusic/references/workflows.md) · [日本語](../../../../ja/skills/acemusic/references/workflows.md) · [한국어](../../../../ko/skills/acemusic/references/workflows.md) · Tiếng Việt

Hãy dùng `-o` và `--json` rõ ràng cho các quy trình của agent, giữ ID bài hát được trả về, và hướng các chẩn đoán tới stderr. Các lệnh dưới đây mô tả hành vi hiện có.

<a id="generate-and-inspect"></a>

## Tạo và kiểm tra

```sh
acemusic run "Acoustic folk, soft female vocal, 96 BPM" \
  --lyrics-file lyrics.txt --duration 120 --abc --seed 42 \
  -o folk.flac --json > result.json

# Replace SONG_ID with result.json's id; titles can be ambiguous.
acemusic show SONG_ID --json
acemusic show SONG_ID --lyrics
acemusic score SONG_ID -o folk.abc --json
acemusic export SONG_ID -o folk.mp3 --json
```

`run`, `resume` và `retake` trả về siêu dữ liệu của bài hát đã hoàn thành, bao gồm `id`, `title`, `seconds`, `file`, `format`, `plan` và `seed`. Hãy dùng `seconds` thực tế, vì mô hình có thể kết thúc trước thời lượng yêu cầu. Một tiền tố ID tám ký tự hoạt động khi duy nhất. Đừng trình bày một đường dẫn đã lưu như một bài hát đã hoàn thành cho tới khi lệnh thành công.

| Chế độ đầu ra | stdout | stderr |
| --- | --- | --- |
| `run ... -o song.flac --json` | Một kết quả JSON | Tiến độ hoặc lỗi |
| `run ... -o song.flac --json --quiet` | Một kết quả JSON | Lỗi; không có tiến độ |
| `export ID --format flac > song.flac` | Âm thanh nhị phân | Chẩn đoán |
| `show ID --lyrics` / `--score` | Văn bản | Chẩn đoán |

Tránh trộn stdout nhị phân và JSON trong cùng một lệnh. Hãy lưu âm thanh bằng `-o` khi tiêu thụ JSON. `serve` là một tiến trình tiền cảnh chạy dài và không có hợp đồng kết quả `--json`.

<a id="interactive-progress-and-listening"></a>

## Tiến độ tương tác và nghe

Trên một terminal tương tác, `run`, `resume` và `retake` hiển thị kế hoạch dưới dạng các trường có nhãn:
mô tả đầy đủ (được ngắt dòng theo chiều rộng terminal), nhịp độ, giọng, nhịp, thời lượng và ngôn ngữ.
Một khi kế hoạch khả dụng, một thanh tiến độ hiển thị số giây âm thanh đã tạo chia cho số giây
đã lên kế hoạch, ví dụ `41.0 / 149.0 s 28%`. Nó tiến lên khi âm thanh mới đến. Trước kế hoạch,
CLI hiển thị giai đoạn chờ hoặc lập kế hoạch của nó. Thời gian chờ đã trôi qua vẫn hiện trong suốt quá trình.
Một bài hát có thể hoàn thành trước thời lượng đã lên kế hoạch của nó; thanh giữ tỷ lệ thực tế.
Kế hoạch đầy đủ cũng khả dụng qua `acemusic show SONG_ID --json`.

Bảng trực tiếp cũng hiển thị các số đo từ bộ thực thi:

- Kế hoạch, Bản nhạc và Nhạc: thời gian giai đoạn đo được, các token mới tạo và tok/s trung bình.
  Số đếm bao gồm các ID đầu ra đã chấp nhận và loại trừ các token prompt, tiền tố được giữ lại và các đề xuất
  nháp. Thời gian bao gồm prefill và mọi lần chờ bên trong lượt lấy mẫu đó; nó là một
  tốc độ thời gian thực theo từng bài hát, kể cả khi các bài hát dùng chung một lô đồng thời.
- DiT và Bộ giải mã: tổng thời gian đo được, số giây trung bình mỗi cửa sổ đã hoàn tất và số cửa sổ.
  Thời gian đoạn đầu tiên của bộ giải mã đã được bao gồm trong cửa sổ đầu tiên của nó. Các cửa sổ một phần
  hiện đang thực thi được bao gồm một khi sự kiện hoàn tất của chúng đến.
- Các thanh thời gian có màu dùng cùng các khoảng `elapsed - seconds` tới `elapsed` như trang web.
  Kế hoạch/Bản nhạc/Nhạc là các hàng riêng biệt trên một trục thời gian engine. Dấu thời gian âm thanh đầu tiên đến
  từ `first_pcm`; thời gian đã trôi qua của CLI đo lần chờ của lệnh này và có thể khác khi tiếp tục.

Các worker đang chạy cũ hơn và bài hát đã lưu có thể thiếu số token; bảng hiển thị `tok/s --`
cho các bản ghi đó. Hãy khởi động lại dịch vụ với mã đã cập nhật khi nó rảnh để có số đo token
cho các lần chạy mới. Không có cài đặt mô hình hay lấy mẫu nào thay đổi với bản cập nhật hiển thị này.

Với `--abc`, hàng thời gian Bản nhạc báo cáo thời gian tạo và tốc độ token.
Terminal không hiển thị ký hiệu nhạc, bản xem trước bản nhạc hay một liên kết web.
Lưu âm thanh cũng lưu bản nhạc hiện có của nó dưới dạng một tệp `.abc` cùng tên theo mặc định.
Kết quả cuối cùng liệt kê các đường dẫn âm thanh và bản nhạc một lần. Dùng `acemusic score SONG_ID -o song.abc`
để lưu nó riêng. Một bản nhạc cover được cung cấp được gắn nhãn `provided score`,
không có tốc độ tạo bịa đặt.

`NO_COLOR=1` tắt màu trong lúc giữ tiến độ trực tiếp. `--quiet` ẩn tiến độ. `--json`,
đầu ra được chuyển hướng và `TERM=dumb` giữ các chẩn đoán thuần không có chuỗi điều khiển terminal.

Việc tạo phát trực tuyến theo mặc định; `--whole-song` kết xuất âm thanh một lần ở cuối. CLI chờ
hoàn tất trước khi tải xuống `-o song.flac` hoặc ghi âm thanh ra stdout. Mở đường dẫn đó
sớm hoặc dẫn lệnh qua ống vào một trình phát không cung cấp phát trực tiếp. Để nghe trong lúc
tạo, hãy mở bài hát trong trang web của dịch vụ (thường là `http://127.0.0.1:23765`) và nhấn
phát một khi âm thanh khả dụng. Trình phát web tải các đoạn PCM liên tiếp khi chúng đến.
CLI hiện không có lệnh phát hay tùy chọn `--play`.

<a id="score-exports"></a>

## Xuất bản nhạc

```sh
# Default: song.flac and song.abc
acemusic run "acoustic guitar" --abc -o song.flac --json

# Select another score format or path
acemusic run "acoustic guitar" --abc -o song.flac --score-format midi --json
acemusic run "acoustic guitar" --abc -o song.flac --score-output scores/song.musicxml --json

# Convert a saved score without generating the song again
acemusic score SONG_ID -o song.mid --json
acemusic score SONG_ID -o song.musicxml --json
```

`run`, `resume`, `retake` và `export` lưu một bản nhạc hiện có bên cạnh âm thanh.
Mặc định là ABC; `--score-output` suy ra `.abc`, `.mid`/`.midi` hoặc `.xml`/`.musicxml`.
`--score-format abc|midi|musicxml` ghi đè suy luận đó. Các tùy chọn này chỉ ảnh hưởng việc xuất.
Trên Flash, `run --abc`, `--score FILE` hoặc một cover kích hoạt đường tạo bản nhạc.
Xuất âm thanh không bao giờ bắt đầu việc chép. `acemusic score` giữ hành vi hiện có của nó là
chép khi không có bản nhạc nào được lưu, việc này cần SheetSage2.

Kết quả giữ `file` và `format` cho âm thanh và thêm `score_file` và `score_format`
khi một bản nhạc được lưu. Đầu ra thuần gắn nhãn cả hai đường dẫn là `Audio` và `Score`.
Không có bản nhạc nghĩa là không có tệp phụ tự động. Yêu cầu rõ ràng xuất bản nhạc cho một
bài hát không có bản nhạc báo cáo một lỗi. Âm thanh đã tải xuống vẫn khả dụng nếu chuyển đổi bản nhạc thất bại.

Khi âm thanh đi ra stdout, không có tên tệp bản nhạc tự động nào được chọn; hãy dùng `--score-output FILE`.
Điều này giữ âm thanh nhị phân sạch cho các ống. `acemusic score ID` vẫn in văn bản ABC theo mặc định;
`-o FILE` lưu nó và báo cáo đường dẫn tuyệt đối (`file`, `format` với `--json`).
`score --format midi|musicxml` không có `-o` lưu `SHORT_ID.mid` hoặc `SHORT_ID.musicxml`.
Dùng `score -o - --format midi` cho stdout bản nhạc nhị phân, không có `--json`.

Xuất ABC không cần công cụ phụ. Các định dạng khác dùng các bộ chuyển đổi dòng lệnh tùy chọn:

| Định dạng | Bộ chuyển đổi | Thiết lập |
| --- | --- | --- |
| MIDI | [abc2midi (abcMIDI)](https://github.com/sshlien/abcmidi) | macOS: `brew install abcmidi`; Debian/Ubuntu/WSL: `sudo apt install abcmidi`; Windows: tệp thực thi của nhà phát triển gốc |
| MusicXML | [abc2xml](https://github.com/willem179/abc2xml) | Tải xuống `abc2xml.py` của nhà phát triển gốc; đặt `ACEMUSIC_ABC2XML` thành đường dẫn tuyệt đối của nó. Phiên bản 118 chỉ dùng thư viện chuẩn của Python. |

CLI kiểm tra `ACEMUSIC_ABC2MIDI` / `ACEMUSIC_ABC2XML`, rồi các công cụ bên cạnh tệp thực thi
đã cài, rồi `abc2midi` / `abc2xml` trên PATH. Một bộ chuyển đổi `.py` dùng cùng cách phát hiện Python
như trình khởi chạy mô hình, bao gồm `ACEMUSIC_PYTHON`; nó không khởi động bất kỳ mô hình nào.
Trên PowerShell, dùng `$env:ACEMUSIC_ABC2XML = 'C:\\tools\\abc2xml.py'`.
CLI không tự động tải xuống hay cài các bộ chuyển đổi. Không có runtime JavaScript,
trình duyệt hay phụ thuộc music21 nào được thêm. ABC gốc vẫn ở trong thư viện bài hát;
MIDI chứa các sự kiện phát, trong khi ABC và MusicXML giữ ký hiệu nhạc đã viết.
Các tệp `abc-include` bên ngoài không được mở rộng trong lúc xuất.

<a id="pause-resume-and-retake"></a>

## Tạm dừng, tiếp tục và làm lại

Từ một terminal khác, hãy tìm ID bằng `acemusic ps --json`, rồi:

```sh
acemusic pause SONG_ID --json
acemusic resume SONG_ID -o continued.flac --json
acemusic retake SONG_ID --at 30 --seed 43 -o variation.flac --json
```

`run` vẫn gắn với việc tạo cho tới khi nó hoàn thành. `pause` và `stop` là các điều khiển
cho một terminal hoặc script khác; chúng không bao giờ khởi động một dịch vụ còn thiếu. Cả hai đều để các mô hình
đã tải. Để đóng chính dịch vụ và giải phóng các mô hình của nó, hãy dùng `acemusic service stop --json`;
xem [hướng dẫn dịch vụ](service.md) để biết việc chờ, hành vi thoát và các phiên bản cũ hơn.

Tạm dừng kết thúc `run` đang chờ với mã thoát 1 và một gợi ý tiếp tục. `resume` tiếp tục bài hát đó; `retake` tạo một bài hát mới trong lúc giữ nguyên âm thanh thô gốc trước điểm cắt. Dịch vụ làm tròn điểm cắt yêu cầu xuống một khung token nhạc chẵn (80 ms): `--at 5` cắt tại 4.96 s; sự kiện `fork` ghi lại điểm cắt thực tế. Độ khuếch đại xuất toàn rãnh có thể thay đổi, nên các tiền tố đã xuất không cần giống hệt từng byte. `stop ID` giữ những gì đã được tạo; `export ID` có thể lưu âm thanh một phần đó.

Đối với công việc đồng thời, hãy gửi các yêu cầu `run` riêng biệt với `--concurrency 2` khớp nhau (tối đa 4) và các cài đặt lấy mẫu. Bộ lập lịch có thể nhóm các bài hát mới trong hàng đợi tương thích trên MLX và trên mô hình ngôn ngữ vLLM. Cờ này cho phép nhóm; nó không tạo nhiều bài hát. Hãy dùng ID cho tạm dừng/dừng để một yêu cầu khác không bị ảnh hưởng. Các giới hạn tiếp tục/làm lại và chế độ theo giai đoạn phụ thuộc triển khai; đừng suy ra rằng mọi backend đều gom lô từ sự hiện diện của tùy chọn này.

<a id="cover-an-upload-or-follow-an-abc-score"></a>

## Cover một bản tải lên hoặc đi theo một bản nhạc ABC

ACE-Step 1.5 dùng `--cover SONG_OR_FILE` trực tiếp. Nó trích xuất các mã 5 Hz từ bản ghi và bỏ qua LM. Hãy bỏ qua việc chép. ACE-Step 1.0 không hỗ trợ cover.

Flash và YuE2 dùng ABC. Khi nguồn thiếu một bản nhạc, hãy thiết lập SheetSage2 trước. Ví dụ, dùng các lệnh sau với Flash.

```sh
acemusic sheetsage2 --json
acemusic upload original.flac --json
acemusic edit UPLOAD_ID --lyrics-file lyrics.txt --description "Original folk song" --json
acemusic score UPLOAD_ID -o original.abc --json
acemusic run "Jazz trio, brushed drums, gentle vocal" \
  --cover UPLOAD_ID -o cover.flac --json
```

Việc chép cần bản cài SheetSage2 riêng biệt; một bài hát hiện có với bản nhạc đã lưu có thể tái sử dụng nó. Một cover thừa hưởng thời lượng nguồn và, nếu không được cung cấp, lời bài hát. Bạn cũng có thể dùng `--cover original.flac` để tải lên và cover trong một yêu cầu, hoặc `--score original.abc --duration 120` để đi theo một bản nhạc hiện có. Các lỗi chép có thể ảnh hưởng cover; hãy báo cáo rằng một bản nhạc đã được tạo riêng biệt với bất kỳ đánh giá nào về chất lượng âm nhạc.

<a id="save-reusable-prompts"></a>

## Lưu các prompt có thể tái sử dụng

```sh
acemusic prompt save "Warm jazz piano" --name "Evening piano" \
  --language instrumental --style jazz --json
acemusic examples --mine --json
acemusic run --example SAVED_PROMPT_ID -o evening.flac --json
acemusic prompt rm SAVED_PROMPT_ID --json
```

Các ví dụ tích hợp dùng ID số như `042`; các prompt đã lưu dùng ID bắt đầu bằng `m`. Xóa một prompt đã lưu không xóa các bài hát đã tạo.

<a id="exit-status-and-recovery"></a>

## Trạng thái thoát và phục hồi

| Mã | Ý nghĩa | Xử lý |
| --- | --- | --- |
| 0 | Thao tác client yêu cầu đã thành công | Đọc kết quả JSON/văn bản/âm thanh của nó |
| 1 | Lỗi vận hành, hoặc một lần tạo đang chờ đã bị tạm dừng/dừng | Đọc stderr và trạng thái bài hát đã lưu; tiếp tục/xuất nếu phù hợp |
| 2 | Đối số CLI không hợp lệ | Sửa các đối số trước khi thử lại |
| 130 | Client bị gián đoạn | Trong lúc `run`, bài hát của chính nó bị dừng và dịch vụ vẫn thường trú. Trong lúc `resume`/`retake`, chỉ client đang chờ thoát. Trong lúc `service stop`, việc tắt đã chấp nhận tiếp tục. Trong lúc `service start`, dịch vụ nền tiếp tục tải/chạy. |

Tiến độ không phải là một kết quả, và một lệnh thất bại không cần tạo JSON. Khi báo cáo việc xác minh, hãy tách biệt thành công của lệnh, tính toàn vẹn của âm thanh đã lưu, sự khớp số của mô hình và đánh giá nghe. [Hướng dẫn dịch vụ](service.md) bao quát các lỗi khởi động và quản lý bộ nhớ; [HTTP API](http-api.md) đưa ra các trường sự kiện và trạng thái.
