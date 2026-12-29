<a id="ace-music-http-api"></a>

# ACE Music HTTP API

[English](../../../../../../skills/acemusic/references/http-api.md) · [简体中文](../../../../zh/skills/acemusic/references/http-api.md) · [日本語](../../../../ja/skills/acemusic/references/http-api.md) · [한국어](../../../../ko/skills/acemusic/references/http-api.md) · Tiếng Việt

Dịch vụ (`acemusic serve`, mặc định `http://127.0.0.1:23765`) là thứ trang web và lệnh `acemusic` sử dụng. Trang này là bảng tóm tắt các yêu cầu; [docs/API.md](../../../docs/API.md) mô tả cùng API đó kèm ví dụ. Yêu cầu và phản hồi là JSON trừ khi có ghi chú khác; phản hồi lỗi là `{"error": "message"}` với trạng thái 400 (yêu cầu không hợp lệ, hoặc bài hát không xác định trong một POST), 404 (bài hát không xác định trong một GET), 409 (SheetSage2 chưa được cài), 502 (SheetSage2 thất bại) hoặc 503 (mô hình vẫn đang tải).

<a id="contents"></a>

## Mục lục

- [Dịch vụ](#service)
- [Bài hát](#songs)
- [Theo dõi một bài hát](#following-a-song)
- [Thư viện](#library)
- [Cover](#covers)
- [Stem](#stems)
- [Dự án](#projects)

<a id="service"></a>

## Dịch vụ

| Yêu cầu | Phản hồi |
| --- | --- |
| `GET /api/info` | `readiness` (`warming`, `ready`, `failed`), `smaller` (`cause`, `kind`, `steps`) khi cấu hình được khuyến nghị không khởi động được và phải dùng cấu hình nhẹ hơn, `failure` (`cause`, `kind`) trong lúc `failed`, `busy`, `current` (id của bài hát đầu tiên đang được tạo), `running` (id của mọi bài hát đang được tạo), `queued` (các id), `lm_backend`, `flash_precision`, `audio_backend`, `audio_device`, `sampling_defaults` |
| `GET /api/identity` | `{"service": "acemusic", "version", "build"}`: phân biệt dịch vụ này với một chương trình khác trên cùng cổng |
| `GET /api/startup` | `models` (trạng thái trình tải mới nhất theo tên/đường dẫn/backend), `models_root`, `warmup` (tổng số giây worker tích lũy theo từng thành phần và trạng thái), `hardware` (thiết bị/nền tảng, các GPU kèm loại bộ nhớ và tổng số byte/số byte khả dụng; các trường null là không khả dụng; bộ nhớ khả dụng trên Apple là ước tính lấy mẫu lúc khởi động), `readiness`, `seconds` (thời lượng tải và khởi động làm nóng được báo cáo; là số cuối cùng khi đã sẵn sàng). Trạng thái mô hình chứa `name`, `path`, `backend`, `status` (`loading`, `loaded`, `failed`), `seconds` đo được khi hoàn tất, và `error` khi thất bại. Danh sách rỗng nghĩa là chưa có số đo nào từ trình tải gửi về. |
| `GET /api/service/config` | Các tùy chọn khởi chạy chỉ đọc (giá trị dạng chuỗi), các thư mục mô hình/âm thanh đã phân giải, và backend/thiết bị/độ chính xác runtime khả dụng. Dùng để kiểm tra các tùy chọn `service start` được chỉ định rõ khi tái sử dụng một dịch vụ; các giá trị bị bỏ qua thì không xác nhận được. |
| `POST /api/shutdown` `{}` | Yêu cầu tắt dịch vụ một cách êm đẹp (202, `{"shutting_down":true}`); ngừng tiếp nhận việc tạo mới và chạy cùng quy trình dọn dẹp executor/worker như Ctrl-C. Việc chấp nhận không phải là đã hoàn tất. Các lần ghi cài đặt sau đó bị từ chối để chúng không thể biến việc tắt thành khởi động lại. |
| `GET /api/models/installed` | Kiểm tra thư mục mô hình đang hoạt động ngay tại máy. Trả về các cờ khả dụng cho `flash`, `step10` và `yue2`. Mỗi mục `step15` là một tổ hợp `[LM, DiT, VAE]` đã cài. |
| `GET /api/settings` | `models`, `audio`: các thư mục đang dùng |
| `POST /api/settings` `{"models": DIR, "audio": DIR, "launch": {...}}` | Lưu các thư mục và khởi động lại dịch vụ trên các thư mục đó (202). `launch` là tùy chọn và không động vào các lựa chọn khởi chạy đã lưu khi vắng mặt: `{"mode": "auto"}` cho cấu hình được chọn cho GPU, hoặc `{"mode": "manual", ...}` với bất kỳ trường nào trong `precision`, `staged`, `low_vram`, `split_vocab`, `decoder_half`. Một trường không xác định hoặc sai kiểu sẽ bị từ chối. `GET /api/launch` báo cáo khuyến nghị và những gì đã được áp dụng. |
| `GET /api/launch` | Phần cứng tìm thấy, cấu hình được khuyến nghị cho nó và những gì lần khởi chạy này đã áp dụng |
| `POST /api/launch` `{"recommended": true}` | Khởi động lại dịch vụ với cấu hình được khuyến nghị (202), sau khi nó đã phải dùng cấu hình nhẹ hơn hoặc đã thất bại |
| `GET /api/logs?errors=1` | `lines` (`text`, `error`): phần cuối nhật ký của dịch vụ, không có tên người dùng, thư mục hay khóa, chỉ có lỗi khi `errors=1`; các thông tin `system`; `available` là false khi nhật ký đi ra terminal |
| `GET /api/logs/export` | Nhật ký dài hơn dưới dạng một tệp văn bản, được làm sạch theo cùng cách |
| `GET /api/downloads`, `POST /api/downloads` `{"source": NAME}` | Nguồn tải xuống: `auto`, `official` hoặc `mirror` |
| `GET /api/desktop` | `minimized`: thứ bản desktop hiển thị khi cửa sổ của nó không hiện (`pet`, `player` hoặc `none`); `pet`: thú cưng của máy tính này, hoặc null |
| `POST /api/desktop` `{"minimized": NAME}` hoặc `{"pet": {"id", "shiny", "look"}}` | Lưu lựa chọn, hoặc một thú cưng đã được vẽ, tối đa ba con; dịch vụ không bị khởi động lại |
| `GET /api/update` | `current` (phiên bản này), `auto` (kiểm tra lúc khởi động), `skipped` (phiên bản người dùng đã bỏ qua, hoặc null), `checked` (dịch vụ này đã hỏi kể từ khi khởi động hay chưa); sau một lần kiểm tra còn có `latest`, `available`, `url` (trang phát hành), `notes` và `error`. Không truy cập mạng |
| `POST /api/update` `{"auto": BOOL, "skip": VERSION \| null, "check": true}` | Lưu `auto` và `skip` vào tệp cài đặt; với `check: true` thì hỏi GitHub bản phát hành mới nhất (`latest.json` của bản phát hành, nếu không thì API bản phát hành mới nhất) và trả về trạng thái mới |
| `POST /api/model/initialize` `{"weight_bits": 4 \| 8 \| 16}` | Tải lại mô hình ngôn ngữ ở độ chính xác khác (chỉ backend MLX; 202); lần khởi động tiếp theo giữ nguyên độ chính xác đó |

<a id="performance-profile"></a>

## Hồ sơ hiệu năng

Dịch vụ cục bộ sở hữu một lần đo benchmark tại một thời điểm. Một lần chạy mới cần hàng đợi bài hát đang rảnh. Một dịch vụ được khởi động chỉ để đo hồ sơ sẽ hoãn việc tải mô hình thông thường cho tới khi client tạo nhạc tiếp theo yêu cầu.

| Yêu cầu | Kết quả |
| --- | --- |
| GET /api/profile/options | Các thiết bị, backend, độ chính xác đã cài khả dụng tại máy, mức đồng thời được hỗ trợ và mười mẫu có thể chọn. `defaults` liệt kê bốn ID mẫu được chọn sẵn. `unavailable` ánh xạ mỗi backend không khởi động được tới lý do nó đưa ra (thiếu tệp trọng số, thiếu gói), để một client không có thiết bị nào để đề xuất có thể nói cần cài gì; `python` và `packages` nêu tên trình thông dịch mà các route đã được kiểm tra trong đó và các phiên bản MLX, PyTorch và vLLM mà nó có. |
| POST /api/profile với {"selection": {...}} | Chạy trên một ID thiết bị trong danh mục bằng các mảng `samples`, `bits`, `modes` và `concurrency` đã chọn. Chỉ các tổ hợp đã được kiểm tra mới được đo. |
| POST /api/profile với {} cho bốn bài hát hoặc {"full":true} cho ma trận cấu hình | HTTP 202 kèm ID báo cáo và một boolean cho biết yêu cầu này có tạo ra lần chạy hay không |
| GET /api/profile | Báo cáo mới nhất, hoặc JSON null trước lần chạy đầu tiên |
| GET /api/profile?id=ID | Một báo cáo cụ thể, bao gồm thời gian theo từng bài hát. Thêm compact=1 để thăm dò tiến độ và compare=ID để xem thay đổi về hệ số thời gian thực, tok/s theo giai đoạn và đỉnh bộ nhớ so với một báo cáo đã lưu |
| GET /api/profile/history | Các ID, ngày, phiên bản và trạng thái cuối, mới nhất trước |
| GET /api/profile?id=reference | Các số đo M5 Max đi kèm cho bảy cấu hình và mười bài hát tham chiếu mỗi cấu hình |
| GET /api/profile/report.md?id=ID | Tải xuống báo cáo Markdown với kết quả theo từng cấu hình và từng bài hát. Chấp nhận `reference` và các ID báo cáo cục bộ |
| POST /api/profile/stop với ID báo cáo trong trường id | Dừng lần chạy khớp tại một điểm an toàn và giữ lại các số đo của nó |
| POST /api/model/wake với một đối tượng JSON trống | Bắt đầu khởi động làm nóng mô hình thông thường khi mức sẵn sàng đang nguội |

Số lượng mẫu phân biệt các lần thử thực tế với công việc đã phân giải, vốn bao gồm các ô không được hỗ trợ hoặc bị bỏ qua. Mỗi cấu hình mặc định dùng bốn bài hát cố định trên backend đã chọn. Bản tham chiếu lưu trữ dùng mười bài. Báo cáo chứa số token theo giai đoạn, các khoảng thời gian đo được, tốc độ tổng hợp, các con số về âm thanh và bộ nhớ, và lý do của mọi lần bỏ qua hoặc thất bại. Các số đo còn thiếu là null. Chỉ các hàng hoàn chỉnh thành công mới đủ điều kiện cho khuyến nghị hoặc so sánh tốc độ lịch sử.

<a id="songs"></a>

## Bài hát

`POST /api/sessions` bắt đầu một bài hát và trả về `{"id", "status", "options", "song", "batch"}`. Một bài hát sẽ chờ khi một bài khác đang được tạo. Các trường (chỉ `caption` là bắt buộc):

| Trường | Ý nghĩa |
| --- | --- |
| `caption` | Mô tả: phong cách, nhạc cụ, tâm trạng, giọng hát, nhịp độ |
| `lyrics` | Lời bài hát với các thẻ đoạn; để trống cho bản không lời |
| `duration`, `max_duration` | Giây, ít nhất 0.08. Các giá trị trên 600 dùng 600. Một `max_duration` ngắn hơn cũng giới hạn `duration`. |
| `seed` | Số nguyên; thiếu hoặc âm thì rút một số |
| `abc` | `true`: viết bản nhạc trước phần nhạc |
| `music` | `false`: chỉ bản nhạc |
| `score` | Đầu vào ABC cho Flash hoặc YuE2. Flash cũng dùng nhịp độ, giọng và nhịp của nó trong kế hoạch |
| `score_instrumental` | `true`: một nhạc cụ chơi giai điệu hát của `score`, và không ai hát |
| `score_bpm`, `score_speed`, `score_chords` | Cho một bản remix trên Flash: nhịp độ mới cho `score`, 30 đến 300, hoặc nó chơi nhanh hơn bao nhiêu lần, 0.5 đến 2 (`duration` khi đó là độ dài gốc và thay đổi theo nó). `score_bpm` giữ giai điệu ở nhịp gần nhất, một nửa hoặc gấp đôi, nên một số lớn hơn có thể làm nó chậm lại; `false` loại bỏ tên hợp âm của nó |
| `voice`, `style` | Chỉ Flash. ID các bài hát mà bài hát mới lấy giọng hoặc phong cách của chúng; hãy tạo các đoạn của chúng bằng `/reference` trước. `voice` cần `lyrics` và từ chối `score` |
| `style_slot`, `style_turn` | Nơi đoạn phong cách đi vào: khe tham chiếu (mặc định `true`), một lượt trò chuyện trước đó (mặc định `false`) |
| `score_octaves` | −2 đến 2: dịch chuyển dòng hát của `score` theo quãng tám trước khi đi theo nó |
| `score_semitones` | −12 đến 12: chuyển toàn bộ `score` sang một giọng khác trước khi đi theo nó |
| `reference_id` | Chỉ ACE-Step 1.5. ID đầy đủ của một bản ghi thư viện đã hoàn tất có âm thanh |
| `bpm`, `keyscale`, `timesignature` | Thay thế các giá trị của kế hoạch (`keyscale` như `B♭ major`, `timesignature` như `3/4`, hoặc số phách mỗi ô nhịp), và trong phần đầu của bản nhạc mô hình viết. Với một `score` cho sẵn, `bpm` chuyển bản nhạc tới nhịp độ đó; giọng và nhịp giữ nguyên như các nốt của nó được viết |
| `language` | Ngôn ngữ hát của kế hoạch, một mã như `en` |
| `plan_caption` | Thay thế mô tả của kế hoạch (tối đa 2048 ký tự); các token nhạc và DiT đi theo nó. Các placeholder (`N/A`) và dấu hiệu của mô hình bị từ chối. |
| `plan_caption_prompt` | `true`: các giai đoạn sau kế hoạch đọc `plan_caption` thay cho `caption`. Cần `plan_caption`; mô tả, lời bài hát và các tiêu đề phải vừa trong 4096 ký tự. Mặc định `false`. |
| `streaming` | `false`: kết xuất âm thanh một lần ở cuối |
| `think` | Chỉ ACE-Step 1.5. `false`: mô hình ngôn ngữ chỉ viết kế hoạch và DiT tạo toàn bộ bài hát từ đó, không có token nhạc, phát trực tuyến hay `reference_id` |
| `batch` | Số bài hát, với các seed `seed`, `seed+1`, … |
| `concurrency` | 1–4: có bao nhiêu bài hát mới trong hàng đợi được tạo cùng lúc (mô hình ngôn ngữ giải mã chúng cùng nhau); mặc định 1, lần lượt từng bài |
| `workspace` | Id không gian làm việc của thư viện |
| `sampler`, `steps`, `cfg_scale`, `redo`, `score_batch` | Cài đặt DiT và hiển thị; các mặc định là công thức đã được đánh giá |
| `sampling` | Lấy mẫu mô hình ngôn ngữ theo từng giai đoạn, ví dụ `{"music": {"temperature": 1.0, "top_k": 100}}` (các giai đoạn `plan`, `abc`, `music`); mặc định trong `/api/info` |

| Yêu cầu | Phản hồi |
| --- | --- |
| `GET /api/sessions/{id}` | `{"id", "status", "options", "song": {"title", "rating", "workspace", "cover"}}` |
| `GET /api/sessions/{id}/flac`, `/mp3`, `/wav`, `/m4a`, `/opus`, `/ogg` | Tệp âm thanh: khớp độ lớn tới −16 LUFS, stereo 48 kHz. `/m4a` (AAC) cần FFmpeg, trừ trên Mac |
| `GET /api/export/formats` | `formats`: `id`, `media`, `available` và, khi một định dạng không khả dụng, `reason` |
| `GET /api/sessions/{id}/pcm?start=S&end=E` | Các mẫu thô từ S đến E (tối đa 32 s), float32 little-endian, stereo xen kẽ |
| `POST /api/sessions/{id}/pause`, `/stop`, `/resume` `{}` | Trạng thái mới của bài hát |
| `POST /api/sessions/{id}/retake` `{"seconds": S, "seed": N}` | Một bài hát mới giữ lại S giây đầu tiên |
| `POST /api/sessions/{id}/retake` `{"rerender": true, "seed": N}` | Một bài hát mới với cùng token nhạc và âm thanh mới. Mọi dạng đều nhận `hissyfilter` (0 đến 1) |
| `POST /api/sessions/{id}/retake` `{"seconds": A, "until": B, "seed": N}` | Một bài hát mới với khoảng từ A đến B giây được viết lại. `length`: số giây nhạc mới (0 cắt bỏ đoạn đó; khi B bằng A thì nó được chèn vào). `lyrics` và `caption` thay đổi văn bản cho đoạn mới. `next_line`: số của dòng lời bài hát được hát ngay sau nó, để mô hình đọc những gì tiếp theo; mặc định: dòng sau các từ đã thay đổi, hoặc 0 (không có) khi chúng bắt đầu một đoạn hát |
| `POST /api/sessions/{id}/encode` `{}` | Các latent và token nhạc cho một bài hát đã tải lên, để nó có thể được làm lại: `{"frames", "seconds", ...}`. `song.encoded` của nó khi đó là `true` |
| `POST /api/sessions/{id}/reference` `{"kind": "voice"}` | Một đoạn của bài hát cho `voice` hoặc `style` trong một bài hát mới; `start` và `lyrics` là tùy chọn. Một giọng hát cần phần hát đã tách và lời của nó. `GET` liệt kê các đoạn |
| `POST /api/sessions/{id}/retake` `{"abc_prefix": TEXT, "seed": N}` | Một bài hát mới giữ lại các ô nhịp mở đầu cho sẵn của bản nhạc |
| `POST /api/sessions/{id}/song` `{"title", "rating", "workspace", "comment"}` | Thay đổi mục trong thư viện; `comment` là ghi chú tối đa 4000 ký tự (để trống sẽ xóa nó); `caption` và `lyrics` cho các bài hát đã tải lên |
| `GET`/`POST /api/sessions/{id}/cover` | Ảnh bìa; POST các byte ảnh để thay thế nó |
| `POST /api/archives` `{"ids", "format"}` | Đóng gói âm thanh của tối đa 200 bài hát vào một ZIP. Trả về `url` của nó, có thể tải trong một giờ, `songs` và `skipped` (không có âm thanh, hoặc không được xuất) |
| `GET /api/archives/{name}` | Tệp ZIP, tại `url` của phản hồi ở trên |
| `GET /api/pictures` | `models` (`id`, `name`, `license`, `size`, `download`: số byte còn phải tải, `installed`), `problems` (các công thức của riêng bạn không dùng được, kèm lý do), `styles`, `model` đã chọn, `install` kèm tiến độ của nó, các `versions` engine đã cài, `version` đang dùng và `recommended_version`, `supported` và, ở nơi không có engine, `reason` |
| `GET /api/pictures/versions` | Các phiên bản engine mới nhất đã phát hành cho máy tính này: `version`, `published`, `size`, `installed`. Hỏi GitHub |
| `POST /api/pictures` `{"install": ID}`, `{"install_version": VERSION}`, `{"cancel": true}`, `{"model": ID}`, `{"version": VERSION}` | Tải xuống một mô hình hoặc một phiên bản engine, dừng việc đó, hoặc chọn một cái đã cài |
| `GET /api/encoder` | Bộ mã hóa âm thanh của các bài hát đã tải lên: `installed`, `download` (số byte còn phải tải) và `install`, lần tải xuống kèm `status` của nó (`running`, `complete`, `cancelled` hoặc `failed`), `error`, `bytes` và `bytes_done` |
| `POST /api/encoder` `{"install": true}`, `{"cancel": true}` | Bắt đầu hoặc dừng lần tải xuống đó. Dịch vụ vẫn tiếp tục làm việc trong lúc đó |
| `GET /api/sessions/{id}/pictures` | `pictures` của bài hát, mới nhất trước, `used`, một `suggestion` (`style`, `scene`) và `status`: `idle`, `waiting` hoặc `drawing`, kèm `done`, `total` và `progress`. `error` cho biết vì sao lần vẽ cuối thất bại. `?turn=N` gợi ý một cảnh khác |
| `POST /api/sessions/{id}/pictures` `{"style", "scene", "count", "shape", "model", "seed"}` | Bắt đầu vẽ. Mọi trường đều tùy chọn; `count` là 1 đến 8, `shape` là `square`, `wide` hoặc `tall` |
| `POST /api/sessions/{id}/pictures/{name}/use`, `/delete` | Biến một bức tranh thành bìa của bài hát, hoặc xóa nó |
| `POST /api/sessions/{id}/pictures/original` | Đưa bìa mà bài hát có lúc đầu trở lại |
| `POST /api/sessions/{id}/pictures/cancel` | Dừng vẽ; các bức tranh đã xong vẫn ở lại |
| `GET /api/sessions/{id}/visuals` | Những gì mô hình đã viết, cho các video âm nhạc của trang: `rate`, `tokens`, `latent` (`rows`, `frames`, `data` base64) hoặc `null`, `abc`, `seconds` |
| `GET /api/sessions/{id}/video` | Video âm nhạc xuất lần cuối từ trang, dạng MP4; `?info=1` trả về `{"video": bytes}` hoặc `null` |
| `POST /api/sessions/{id}/video?at=N`, `?finish=N`, `?cancel=1` | Lưu một đoạn của một bộ phim mới (tối đa 16 MiB) tại byte N, công bố bộ phim N byte, hoặc bỏ một bộ phim chưa xong |
| `GET /api/sessions/{id}/video?info=1&run=RUN` | Thêm `making`, video mà `acemusic video` yêu cầu đã đi được bao xa: `done` từ 0 đến 1, `finished` hoặc `error` |
| `GET /api/sessions/{id}/video/edit` | `{"edit": …}`, các đoạn cắt được thực hiện trên trang, hoặc `null`. `POST` lưu chúng |
| `POST /api/sessions/{id}/video/media?file=NAME&at=N` | Thêm một bức tranh hoặc video để dùng trong phim, theo từng đoạn như chính bộ phim; `finish=N` kết thúc nó, `cancel=1` bỏ nó, `remove=1` xóa nó |
| `GET /api/sessions/{id}/video/media` | Các tệp đã thêm; với `?file=NAME`, một trong số chúng |
| `GET /api/assistants` | Các trợ lý tìm thấy trên máy tính này: `id`, `name`, `connected`. `POST {"id": "claude", "connect": true}` trao cho một trợ lý skill, `false` lấy nó ra |
| `GET /api/language` | Các mô hình ngôn ngữ trên máy tính này: `servers` kèm `models` của chúng, cái `chosen`, `library` các mô hình viết có thể tải xuống và một `pull` đang chạy. `POST {"server", "model"}` chọn, `{"address"}` thêm một máy chủ với giao thức OpenAI, `{"pull"}` tải xuống một mô hình của thư viện theo ID của nó, `{"stop": true}` kết thúc việc đó |
| `GET /api/assistant?place=` | Cuộc trò chuyện với trợ lý của chính trang: `state`, `messages`, `draft`, `error`, `revision`. `place` để trống cho trang, ID của một dự án cho trình biên tập, `write` cho biểu mẫu bài hát; `since=REVISION` chỉ trả về trạng thái trong lúc không có gì mới. `POST {"place", "text"}` nói điều gì đó, `{"agree"}` trả lời một câu hỏi về thanh toán, `{"stop": true}` và `{"clear": true}` kết thúc hoặc làm trống nó. Đối với `write`, `want` là `caption`, `description` (bằng tiếng Anh) hoặc `lyrics`, và không có nó thì câu trả lời là một mô tả, một dòng `---` và lời bài hát; `caption`, `lyrics` và `instrumental` cho biết biểu mẫu đang chứa gì |

`status` của một bài hát là `created`, `queued`, `running`, `pausing`, `paused`, `stopped`, `complete` hoặc `failed`.

<a id="following-a-song"></a>

## Theo dõi một bài hát

Thêm `&progress=1` vào URL sự kiện để có ảnh chụp `progress` trực tiếp. Dùng `current / total` trong mỗi `stage` (`first_window` hoặc `music` cho số token, `dit` cho số bước mỗi lượt). Chỉ hiển thị số đếm khi `total` là null. Ảnh chụp có thể là null và không bao giờ làm tiến con trỏ sự kiện.

`GET /api/sessions/{id}/events?since=N` trả về `{"events": [...], "status"}`, tối đa 256 sự kiện từ số N. Hãy thăm dò với số lượng bạn có. Mỗi sự kiện có `event`, `seq` và `elapsed` (số giây kể từ khi bài hát bắt đầu) và:

| `event` | Các trường |
| --- | --- |
| `status` | `status` |
| `metadata` | `metadata`: kế hoạch (`bpm`, `keyscale`, `timesignature`, `duration`, `caption`, `language`) |
| `abc`, `abc_final` | `text`: bản nhạc tính đến lúc này, hoặc bản nhạc đã hoàn thành |
| `lm_progress` | `stage` (`plan`, `abc`, `music`), `tokens`, `seconds`: tổng tích lũy các ID đầu ra mới tạo và thời gian thực trong lượt lấy mẫu hiện tại; được phát lúc bắt đầu của nó, tối đa hai lần mỗi giây trong lúc token đến, và khi tạm dừng |
| `stage_end` | `stage` (`plan`, `abc`, `music`), `reason`, `seconds`, `tokens`: lượt lấy mẫu đã hoàn tất; các bản nhạc được cung cấp và bản ghi cũ có thể bỏ qua `tokens` |
| `audio` | `start`, `end`: các mẫu mới ở 48 kHz nay đã khả dụng |
| `dit`, `decoder` | Một cửa sổ DiT hoặc bộ giải mã âm thanh đã hoàn tất: `start`, `end` tính theo khung (25 mỗi giây), `seconds` cho cửa sổ đó; thời gian bộ giải mã bao gồm lượt đoạn đầu tiên của nó |
| `first_pcm` | `elapsed`: khi âm thanh mới đầu tiên trở nên khả dụng |
| `warning`, `error` | `message` |

Các sự kiện mang `elapsed`, thời gian engine được các dòng thời gian web và CLI sử dụng. Các trường
thời gian và token là các quan sát; chúng không ảnh hưởng tới việc lấy mẫu hay trạng thái tác vụ. Số token tiến độ
thay thế số đếm trước đó cho lượt đó; đừng cộng các gói `lm_progress` liên tiếp.
Đối với tốc độ tổng thể của một giai đoạn, hãy cộng token và giây từ các lượt đã hoàn tất của nó, chỉ cộng
ảnh chụp mới nhất của bất kỳ lượt đang hoạt động nào. Các tiền tố được giữ lại khi tiếp tục bị loại khỏi số đếm mới.

<a id="library"></a>

## Thư viện

| Yêu cầu | Phản hồi |
| --- | --- |
| `GET /api/sessions?q=&offset=&workspace=&playlist=&sort=newest` | `{"sessions": [20 rows], "more"}` kèm `id`, `title`, `caption`, `status`, `seconds`, `updated`, `seed`, `rating`, `workspace`. Một bài hát trong hàng đợi bị bỏ ngoài hàng đợi sau khi khởi động lại cũng có `"orphaned": true`. Thêm `source=1` để bao gồm một đối tượng `source` trong mỗi hàng. Các bản tải lên trả về `{"upload": true}` không có tên tệp. Các bài hát đã tạo trả về `model` và bất kỳ giá trị `step_lm`, `step_dit` và `step_vae` nào đã ghi. |
| `POST /api/library/upload` (body: tệp âm thanh; các header `X-Filename`, `X-Workspace`, được mã hóa URL) | Một bài hát mới chỉ có âm thanh; tiêu đề, mô tả và lời bài hát đến từ các thẻ của tệp |
| `GET /api/library` | Các không gian làm việc và danh sách phát |
| `POST /api/library` `{"action": …}` | `create_workspace` / `create_playlist` `{name}`, `rename_…` `{id, name}`, `delete_…` `{id}`, `add_song` / `remove_song` `{id, song}` |
| `POST /api/library` `{"action":"delete_song","id":…}` | Xóa vĩnh viễn bài hát, các tệp thư viện của nó và mọi mục trong danh sách phát. Hãy chờ tới khi việc tạo đã xong hoặc đã tạm dừng. Một bài hát mồ côi có thể bị xóa theo ID ngay cả khi không mở được chi tiết của nó. |
| `GET /examples.json` | 200 prompt ví dụ: `id`, `language`, `family`, `style`, `caption`, `lyrics` |
| `GET /api/prompts` | `{"prompts": [...]}`: các prompt đã lưu, mới nhất trước; mỗi cái có `id` (`m…`), `name`, `caption`, `lyrics`, `language`, `style`, `created` |
| `POST /api/prompts` `{"action": …}` | `save` `{caption, lyrics, name, language, style}` (cùng mô tả và lời bài hát sẽ trả về prompt đã lưu), `update` `{id, …fields}`, `delete` `{id}` |

<a id="covers"></a>

## Cover

| Yêu cầu | Phản hồi |
| --- | --- |
| `POST /api/sessions/{id}/score` `{}` | `{"abc", "source", "seconds"}`: bản nhạc của chính bài hát (`source: "song"`), hoặc của SheetSage2 (`"sheetsage2"`, được giữ cùng bài hát). 409 `{"install": true}` khi SheetSage2 chưa được cài |
| `GET /api/cover` | SheetSage2: `ready`, `folder`, `device`, `error` |
| `POST /api/cover/setup` `{"folder": DIR}` | Kiểm tra một thư mục SheetSage2 (`SheetSage2/`, `MERT-v2-FullSong/`, `.venv/`) và lưu nó khi nó hoạt động |

<a id="stems"></a>

## Stem

| Yêu cầu | Phản hồi |
| --- | --- |
| `GET /api/sessions/{id}/stems` | `status` (`none`, `running`, `complete`, `failed`, `cancelled`), `model`, `family`, `license`, `stems` (`name`, `file`, `url`, `export`, `peak`, `rms`, `score`, `notes`, và `derived` (`from`, `kind`, `model`, `family`, `license`, `reference`) cho một rãnh được tạo trong Studio), `scale`, `sections` (`start`, `label`), `seconds`, `error`; `last_attempt` khi một lần chạy sau đó thất bại hoặc bị hủy và các stem hiển thị là các stem trước đó; `job` (tác vụ rãnh cuối cùng: `kind` `midi`, `svc` hoặc `svs`, `track`, `status`, `model`, `output`, `seconds`, `error`); `models` (các mô hình tách đã cài: `family`, `backend`, `license`, `available`); `tools` (tương tự theo từng loại: `midi`, `svc`, `svs`); `transcription` (SheetSage2 đã được cấu hình) |
| `POST /api/sessions/{id}/stems` `{"model": ID}` | Bắt đầu một lần tách và trả về trạng thái đang chạy; có thể bỏ qua `model` khi đúng một mô hình đã được cài. Hãy thăm dò GET cho tới khi `status` không còn là `running` |
| `POST /api/sessions/{id}/stems/cancel` `{}` | `{"cancelled": true}` khi một lần tách hoặc một tác vụ rãnh đang chạy |
| `GET /api/sessions/{id}/stems/{name}.opus` | Một rãnh, Opus stereo 48 kHz được lưu ở `scale` |
| `GET /api/sessions/{id}/stems/{name}/audio.{format}` | Một rãnh ở mức của bài hát dưới dạng `flac`, `mp3`, `wav`, `m4a`, `opus` hoặc `ogg` |
| `POST /api/sessions/{id}/stems/{name}/notes` `{"model": ID}` | Chép rãnh (`mix`: toàn bộ bài hát) thành MIDI bằng một mô hình từ `tools.midi`. Hãy thăm dò GET cho tới khi `job.status` không còn là `running` |
| `GET /api/sessions/{id}/stems/{name}/notes` | `model`, `family`, `license`, `seconds`, `parts` (`name`, `program`, `drums`, `notes` dưới dạng `[start, end, pitch, velocity]` tính bằng giây) |
| `GET /api/sessions/{id}/stems/{name}/notes.mid` | Bản chép dưới dạng một tệp MIDI |
| `POST /api/sessions/{id}/stems/{name}/lyrics` `{"model": ID, "language"}` | Chép lời bài hát của một rãnh hát bằng một mô hình từ `tools.asr`; `language` là tùy chọn. Hãy thăm dò GET cho tới khi `job.status` không còn là `running` |
| `GET /api/sessions/{id}/stems/{name}/lyrics` | Lời bài hát đã giữ: `model`, `family`, `license`, `seconds`, `language`, `text`, `lines` (`start`, `end`, `text`) và `words` (`word`, `start`, `end`) |
| `POST /api/sessions/{id}/stems/{name}/convert` `{"model", "reference", "pitch_shift"}` | Chuyển đổi giọng của một rãnh hát thành rãnh mới `{name}-{family}` (`job.output`). `reference` là `{"song": ID, "track": "vocals"}` hoặc `{"upload": "ref-…"}`; `pitch_shift` tính bằng nửa cung (−24 đến 24) |
| `POST /api/sessions/{id}/stems/{name}/sing` `{"model", "reference", "lyrics", "pitch_shift"}` | Hát `lyrics` (mặc định: của bài hát) trên giai điệu của phần hát bằng giọng tham chiếu, dưới dạng rãnh mới `{name}-sung`. Cần ROSVOT. Tiếng Quan thoại và các âm đệm như oh hoặc la; một tham chiếu đã tải lên nhận `reference.lyrics` |
| `POST /api/sessions/{id}/stems/references` (body: một tệp âm thanh, ≤ 50 MB, < 10 min) | `{"upload": "ref-…"}` |
| `POST /api/sessions/{id}/stems/{name}/delete` `{}` | Xóa một rãnh được tạo trong Studio |
| `POST /api/sessions/{id}/stems/save` `{"tracks": [{"name", "volume"}]}` | Trộn các rãnh (âm lượng 0 đến 2) thành một bài hát thư viện mới và trả về nó |
| `GET /api/sessions/{id}/stems/{name}/score` | `{"abc", "notes", "source", "stem"}` khi stem đã được chép bằng SheetSage2, nếu không thì `{"abc": null}` |
| `POST /api/sessions/{id}/stems/{name}/score` `{}` | Chép stem bằng SheetSage2 và giữ lại kết quả: `abc`, `notes` (`[start, end, MIDI pitch]` tính bằng giây), `transcribe_seconds` |

Hãy kiểm tra `GET /api/info` trước khi POST tới `/api/sessions`. Đối với ACE-Step 1.5, hãy dùng `reference_id` và bỏ qua `score` và `abc`. Máy chủ đọc bản ghi và suy ra độ dài của nó. Đối với Flash hoặc YuE2, hãy gửi `score` và `duration` của nguồn (số giây nguyên tối đa 360 cho YuE2). ACE-Step 1.0 không hỗ trợ cover.

<a id="projects"></a>

## Dự án

Các dự án của [trình biên tập](../../../docs/APP.md#the-editor). Thời gian trong `ops` tính bằng giây; bên trong `project` chúng là các mẫu ở 48 kHz. Mọi người thay đổi một dự án đều đưa ra một tên trong `by`.

| Yêu cầu | Kết quả |
| --- | --- |
| `GET /api/projects` | Các dự án, dự án được thay đổi cuối cùng trước: `id`, `name`, `revision`, `updated`, `width`, `height`, `length` (các mẫu), `clips` (bao nhiêu đoạn), `film` (bài hát mà nó là video âm nhạc của bài đó) |
| `POST /api/projects` `{"project", "film"}` | Tạo một dự án từ toàn bộ nó. Trả về `id`, `revision` và `project` |
| `GET /api/projects/{id}` | `project` kèm các rãnh và đoạn của nó, và `revision` |
| `GET /api/projects/{id}/outline` | Dự án dạng tóm tắt, cho một agent: các rãnh, đoạn và `length` tính bằng giây, `files`, `revision`, các `agents` đang làm việc và `making` |
| `POST /api/projects/{id}/edits` `{"ops", "by", "note", "base", "doing", "dry_run", "request"}` | Thực hiện mọi thao tác hoặc không thao tác nào. `base` là bản sửa đổi mà chúng được quyết định dựa trên; `dry_run` không thay đổi gì; cùng một `request` gửi hai lần chỉ được thực hiện một lần. Trả về `revision`, `changed`, `removed`, `made` và `notes`. 409 kèm `conflicts` và `now` khi người khác đã thay đổi cùng đoạn kể từ đó |
| `POST /api/projects/{id}` `{"base", "by", "note", "set", "tracks", "order", "clips"}` | Những gì trang gửi: các rãnh và đoạn mới và khác theo id của chúng, `null` cho những cái đã mất. 409 kèm `conflicts` như trên |
| `POST /api/projects/{id}/undo` `{"by", "revision"}` | Thu hồi thay đổi cuối cùng của `by`, hoặc thay đổi của `revision` |
| `GET /api/projects/{id}/changes?since=N` | Các `changes` sau bản sửa đổi N, mỗi cái kèm `by` và `note`, và `revision`, `agents`, `making` |
| `POST /api/projects/{id}/agents` `{"by", "doing"}` | Nói ai đang làm việc và làm việc gì; một `doing` trống sẽ rời đi. `GET` liệt kê chúng |
| `GET /api/projects/{id}/make` | Những gì có thể được tạo ở đây (`speech`, `sound`, `music`, `picture`, `video`, kèm các mô hình của chúng) và các `jobs` |
| `POST /api/projects/{id}/make` `{"items", "by", "paid"}` | Tạo 1 đến 40 đoạn và đặt chúng vào vị trí của chúng. Trả về `clips` (các id) ngay lập tức; hãy theo dõi `making`. Không có `paid`, các mô hình trực tuyến bị từ chối. `{"cancel": CLIP}` dừng một đoạn |
| `GET /api/projects/{id}/look?at=1,2.5` | Các khung hình của phim trong một JPEG, tại các thời điểm `at` (tối đa 48), hoặc `count` khung trong số chúng giữa `from` và `to`; `width` là chiều rộng của mỗi khung |
| `POST /api/projects/{id}/export` `{"quality", "from", "to"}` | Ghi bộ phim; `quality` là 720, 1080 hoặc 2160. `GET` cho biết nó đã đi được bao xa: `done` từ 0 đến 1, `finished` (các byte) hoặc `error` |
| `GET /api/projects/{id}/film` | MP4 đã xuất |
| `POST /api/projects/{id}/media?file=NAME&at=N` | Lưu một tệp theo các đoạn tối đa 16 MiB; `finish=N` kết thúc nó. NAME là 32 chữ số thập lục phân và phần đuôi của tệp. `GET` trả về nó |
| `POST /api/projects/{id}/files` `{"file", "name"}` | Làm cho một tệp đã lưu được dự án biết tới, dưới `name` của chính nó. `GET` liệt kê các tệp |
| `POST /api/projects/{id}/delete` `{}` | Xóa dự án và các tệp của nó |

Các thao tác của `edits` và các trường của `make` được mô tả trong [skill của agent](../guide.md#edit-a-film-on-many-tracks). `look`, `export` và việc thêm một video hoặc một âm thanh cần Chrome, Edge, Chromium hoặc Brave trên máy tính của dịch vụ.
