---
name: acemusic
description: Tạo bài hát trọn vẹn (stereo 48 kHz, tối đa 10 phút) ngay trên máy cục bộ bằng ACE Music V1 Flash, từ mô tả bằng văn bản và lời bài hát tùy chọn, qua dòng lệnh `acemusic`. Cũng cover một bài hát có sẵn (giữ giai điệu và hợp âm, đổi phong cách và giọng hát), tạo lại bài hát từ một điểm, tách bài hát thành các stem (giọng hát, trống, bass và các stem khác), đổi giọng ca sĩ hoặc nhân bản giọng từ bản ghi, vẽ ảnh bìa cho bài hát, làm video âm nhạc (MP4) cho bài hát, dựng phim trên nhiều rãnh (bài hát, stem, video, hình ảnh, văn bản, âm thanh và hình vẽ bằng code; lời nói, âm thanh, hình ảnh và video được tạo ngay trên dòng thời gian), một mình hoặc cùng nhiều agent một lúc, và quản lý thư viện bài hát cục bộ (tải lên, liệt kê, xem, xuất, sửa). Dùng khi người dùng yêu cầu làm, sáng tác, tạo hoặc cover một bài hát hay bản nhạc không lời, làm video âm nhạc, dựng hay cắt một video hoặc dự án phim, đổi hoặc nhân bản giọng trong bài hát, hoặc quản lý các bài hát ACE Music. Không dùng cho chuyển văn bản thành lời nói.
metadata:
  version: "0.4.3"
  repository: https://github.com/ACE-Music/ACE-Music-V1-Flash
---

<a id="ace-music-make-songs-with-the-acemusic-command"></a>

# ACE Music: làm bài hát bằng lệnh `acemusic`

[English](../../../../../skills/acemusic/SKILL.md) · [简体中文](../../../zh/skills/acemusic/guide.md) · [日本語](../../../ja/skills/acemusic/guide.md) · [한국어](../../../ko/skills/acemusic/guide.md) · Tiếng Việt

`acemusic` là chương trình khách của một dịch vụ cục bộ luôn giữ các mô hình âm nhạc đã nạp sẵn, giống như `ollama`. `service start` khởi động rõ ràng ở nền và chờ mô hình sẵn sàng. `run` và `resume` có thể tự khởi động dịch vụ cục bộ; `ps`, `pause`, `stop` và `service stop` không bao giờ khởi động nó. Các ví dụ tích hợp sẵn dùng được ngoại tuyến. Lần khởi động đầu tiên nạp các mô hình (vài chục giây đến vài phút). Kết quả đi ra đầu ra chuẩn, tiến trình đi ra lỗi chuẩn, và `--json` in một kết quả JSON duy nhất. Lỗi vận hành thoát với mã 1 và in `Error: …` ra lỗi chuẩn; lỗi đối số thoát với mã 2.

Một bài hát hoặc một video mất từ dưới một phút đến vài phút: hãy cho lệnh thời gian chờ dài hoặc chạy ở nền, và chờ kết quả của nó. Nó nói chuyện với 127.0.0.1 và có thể khởi động dịch vụ, nên trong hộp cát chặn một trong hai việc đó, hãy xin chạy bên ngoài. Không cần điều khiển màn hình hay chuột.

<a id="before-the-first-song"></a>

## Trước bài hát đầu tiên

Python 3.12+. Mac Apple silicon (MLX), Linux có GPU NVIDIA hoặc AMD, Windows có GPU NVIDIA (PyTorch và vLLM) hoặc có GPU AMD (runtime đồ thị đã chụp với PyTorch ROCm), backend C++, hoặc bản nền Transformers di động (`--lm-backend transformers`) trên bất kỳ thiết bị nào Transformers hỗ trợ. Khoảng 13 GB file mô hình. Cover còn cần SheetSage2, cài riêng.

1. Kiểm tra lệnh: `acemusic --version`. Nếu thiếu, cài CLI gốc hoặc bản phân phối cho máy tính để bàn; chỉ cài gói Python thì không cài lệnh. Nhà phát triển có thể build bằng `cargo build --release --locked`. Xem README của kho mã và [thiết lập dịch vụ](references/service.md).
2. Kiểm tra dịch vụ và mô hình: `acemusic ps --json`. `"readiness": "ready"` nghĩa là có thể bắt đầu bài hát; `"running": false` nghĩa là lần tạo tiếp theo sẽ khởi động dịch vụ cục bộ. Nếu nạp thất bại, đọc `~/.config/acemusic/service.log`.
3. Thư mục mô hình và âm thanh theo thứ tự: tùy chọn dòng lệnh (`service start --models DIR --out DIR`, hoặc `serve` ở tiền cảnh), thiết lập đã lưu, rồi mặc định. Bản sao mã nguồn mặc định dùng `models/` và `outputs/`; bản cài dạng gói dùng `~/.local/share/acemusic/`. Không có trọng số thì dịch vụ không tạo được: `acemusic download` tải về những trọng số máy này nạp (`--dry-run` cho thấy tải gì và bao nhiêu). Trình cài một dòng trong README của kho mã tự chạy `setup` và `download`.

Về chọn mô hình, độ chính xác, cổng, lỗi khởi động hoặc mức dùng bộ nhớ, đọc [Hướng dẫn dịch vụ](references/service.md). `serve` nhận các đường dẫn riêng `--target`, `--drafter`, `--dit` và `--decoder`; `run` dùng mô hình của dịch vụ đã chạy. Kiểm tra dịch vụ hiện có trước khi khởi động dịch vụ khác: các dịch vụ riêng nạp các bản sao mô hình riêng. Cài skill này chỉ cung cấp hướng dẫn, không phải CLI hay trọng số.

File thực thi `acemusic` đã cài và lệnh `serve` của nó là Rust. Python vẫn phụ trách mô hình, siêu tham số và tính toán âm thanh. Dịch vụ lưu bản ghi trong file JSON/JSONL; nó không cần cơ sở dữ liệu. Đọc [thiết lập dịch vụ](references/service.md) để biết chọn mô hình, tìm trình thông dịch và khôi phục. Cài skill này cung cấp hướng dẫn; hãy cài chương trình riêng, rồi chạy `acemusic setup` và `acemusic download`. Build chương trình gốc cần Rust; người dùng chương trình khách dựng sẵn thì không cần. `acemusic setup` dùng uv tương thích có sẵn hoặc cài một bản riêng, rồi chuẩn bị môi trường Python dùng chung mà không nạp mô hình. Bản máy tính để bàn dùng cùng code thiết lập. Lần thiết lập đầu cần mạng. Với GPU NVIDIA nó cài môi trường CUDA, và trên Linux có GPU AMD là bản build ROCm của vLLM. Trên Windows có GPU AMD nó dừng lại và nêu tên `ACEMUSIC_PYTHON`: máy đó cần môi trường ROCm làm bằng tay (*AMD GPU on Windows* trong `docs/INSTALL.md` của kho mã).

<a id="make-a-song"></a>

## Làm một bài hát

```sh
acemusic run "warm indie folk, fingerpicked acoustic guitar, soft female vocal, 96 BPM" \
  --lyrics-file lyrics.txt --duration 180 -o folk.flac --json
```

- Mô tả là phong cách, nhạc cụ, tâm trạng, giọng hát và nhịp độ. Lời bài hát dùng thẻ đoạn như `[Verse]`, `[Chorus]`, `[Bridge]`; bỏ qua chúng cho bản không lời.
- `--duration` đặt mục tiêu theo giây. Giá trị trên 600 dùng 600. Không có nó, mô hình tự chọn. Mô hình có thể kết thúc bài hát sớm hơn yêu cầu một chút.
- `-o` đặt file và định dạng của nó (`.flac`, `.mp3`, `.wav`, `.m4a` cho AAC, `.opus`, `.ogg` cho Vorbis). Không có `-o`, đầu ra chuẩn được chuyển hướng sẽ nhận chính âm thanh (`acemusic run "…" > song.flac`); trên terminal, file được đặt tên theo bài hát.
- Bí ý tưởng, hoặc người dùng muốn bản demo: `acemusic examples` liệt kê 200 prompt ví dụ (`--language ja`, `--style jazz`), và `acemusic run --example 042 -o demo.flac` dùng một prompt; mô tả hoặc lời bài hát đưa thêm sẽ thay thế phần của ví dụ.
- Prompt người dùng giữ lại: `acemusic prompt save "description" --lyrics-file words.txt --name "…"` lưu một prompt (thư viện prompt của trang cũng hiện nó), `acemusic examples --mine` liệt kê chúng, `acemusic run --example m1a2b3c` dùng một prompt, `acemusic prompt rm m1a2b3c` xóa nó.
- `--seed N` đặt hạt giống lấy mẫu. Việc tái tạo còn phụ thuộc trọng số mô hình, backend, độ chính xác và tính đồng thời; một nhóm chạy đồng thời không tái tạo chuỗi token độc lập của từng bài hát. `--abc` viết một bản nhạc (ký hiệu ABC) trước phần nhạc.
- Khi bài hát có bản nhạc, lưu âm thanh cũng lưu một file `.abc` cùng tên. Dùng `--score-format midi` hoặc `--score-format musicxml` cho định dạng khác, hoặc `--score-output FILE` cho đường dẫn riêng. Các tùy chọn này chọn định dạng xuất; giữ `--abc` khi yêu cầu tạo bản nhạc. MIDI/MusicXML cần bộ chuyển đổi tùy chọn; xem [Xuất bản nhạc](references/workflows.md#score-exports).
- Kết quả `--json` có `id`, `title`, `seconds`, `file`, `format`, `plan` (nhịp độ, giọng, nhịp và thời lượng mô hình đã lên kế hoạch) và `seed`. Giữ `id` cho các lệnh tiếp theo; tiền tố id 8 ký tự hoặc tiêu đề chính xác của bài hát cũng dùng được.
- Để đổi kế hoạch trước phần nhạc: `acemusic plan "description" --lyrics-file words.txt --seed N -o song.plan.yaml` viết nó ra (và để lại một mục thư viện không có âm thanh), người dùng sửa nó, và `acemusic run "description" --lyrics-file words.txt --seed N --plan song.plan.yaml` làm theo nó. `--plan-caption "…"` chỉ thay mô tả của kế hoạch; thêm `--plan-caption-prompt` để các giai đoạn bản nhạc và nhạc cũng đọc nó thay cho mô tả gốc.
- Khi một file bản nhạc được lưu, kết quả còn có `score_file` và `score_format`. Đưa cho người dùng cả hai đường dẫn. Không trường bản nhạc nào được thêm khi bài hát không có bản nhạc.

Thời gian tạo phụ thuộc thiết bị, độ chính xác, bản nhạc và chế độ kết xuất. Dùng các cấu hình đã đo trong hướng dẫn backend của kho mã khi ước lượng thời gian chờ.

<a id="make-a-song-online"></a>

## Làm bài hát trực tuyến

Không có GPU phù hợp, hoặc với ACE Music V1 và V1.1 Preview, dịch vụ có thể dùng API ACE Music. **Mỗi bài hát tốn tiền của người dùng**, nên hãy hỏi trước khi chuyển sang nó và trước khi làm nhiều bài hát, và không bao giờ lặp lại một đơn để thử lại: `acemusic resume ID` lấy một bài hát đã đặt rồi. Bài hát đã dừng vẫn bị tính tiền.

```sh
acemusic service stop
acemusic service start --model acemusic-api --api-model acemusic1.1-preview
```

Người dùng nhập khóa trong **Settings** › **Providers** hoặc đặt `ACE_API_KEY`; không bao giờ hỏi khóa trong cuộc trò chuyện. Sau đó dùng `acemusic run` như trên, với các giới hạn này: độ dài 30 đến 360 giây; nhịp độ, giọng và nhịp đưa vào mô tả; `--score` và `--cover` chỉ với `acemusic1.1-preview`; không kế hoạch, làm lại đoạn, LoRA hay hạt giống.

<a id="cover-a-song"></a>

## Cover một bài hát

Một bản cover giữ giai điệu và hợp âm của bài hát và làm mới mọi thứ còn lại. Nó cần SheetSage2, thứ biến âm thanh thành bản nhạc. Kiểm tra bằng `acemusic sheetsage2`; khi chưa cài, lệnh in các bước cài đặt. Người dùng phải xin quyền truy cập hai mô hình Hugging Face và chấp nhận giấy phép phi thương mại của chúng, nên hãy để bước đó cho họ.

```sh
acemusic run "jazz trio, upright bass, brushed drums, smoky male vocal" --cover original.mp3 -o jazz.flac --json
```

`--cover` nhận một file âm thanh (nó được tải lên thư viện trước) hoặc một bài hát trong thư viện. Bản cover dài bằng bản gốc và lấy lời bài hát của bản gốc khi không đưa lời bài hát. Để làm theo một bản nhạc bạn đã có, dùng `--score song.abc` thay vào đó.

<a id="separate-a-song-into-stems"></a>

## Tách bài hát thành các stem

`acemusic separate ID -o stems/ --json` tách một bài hát trong thư viện (được tạo hoặc tải lên) thành các stem bằng một mô hình tách của audio.cpp và giữ chúng cùng bài hát. Cài một mô hình trước bằng `src/tools/audiocpp/install.py --backend metal --models MODELS --add htdemucs` của kho mã (hoặc `htdemucs-6s`, `bs-roformer-sw`, `bs-roformer`, `mel-roformer`, `dbs`, `deformer`, `deformer-s`); `acemusic separate ID --list` hiện các mô hình đã cài cùng giấy phép của chúng. Với một mô hình đã cài, không cần `--model`. Bài hát đã tách trước đó trả stem của nó ngay; `--again` hoặc một `--model` khác tách lại. `--cancel` dừng lần tách đang chạy và giữ các stem trước đó.

JSON có `stems` (`name`, `file` hoặc `url`, `peak`, `rms`), `scale`, `sections` (`start` theo giây và một `label`; các đoạn cùng chữ cái nghe giống nhau), `seconds` và `model`. Stem được lưu ở `scale` để không stem nào bị cắt ngọn: nhân với `1 / scale` chúng cộng lại thành bài hát. Studio của trang web phát, tắt tiếng và xuất chúng.

Các tác vụ Studio khác chỉ qua HTTP (xem [HTTP API](references/http-api.md#stems)): chép một rãnh thành MIDI (`POST …/stems/{name}/notes`, các mô hình `rosvot`, `muscriptor`, `dettato`), cho giọng hát một giọng khác (`…/convert`, `soulx-svc` hoặc `seed-vc`), chép lời bài hát của nó (`…/lyrics`, `qwen3-asr` hoặc `qwen3-asr-small`) và hát lời mới trên giai điệu của nó (`…/sing`, `soulx-svs` với `rosvot`). Cài chúng bằng `install.py --backend metal --models MODELS --add NAME`. Mỗi tác vụ chạy như một công việc của bài hát: hỏi vòng `GET …/stems` đến khi `job.status` không còn là `running`. `POST …/stems/save` làm một bài hát thư viện mới từ các rãnh đã chọn. Giấy phép của mọi mô hình nằm trong `tools` và áp dụng cho đầu ra của nó.

<a id="change-or-clone-a-voice"></a>

## Đổi hoặc nhân bản giọng

Cho giọng hát của một bài hát trong thư viện giọng của một bản ghi tham chiếu và giữ giai điệu, lời và phần đệm. Chưa có lệnh; dùng dịch vụ, thứ `acemusic service start` khởi động. Trước khi nhân bản một giọng, hãy chắc chắn người dùng có quyền dùng nó. Các mô hình được cài một lần bằng `src/tools/audiocpp/install.py --backend metal --models MODELS --add htdemucs --add soulx-svc` của kho mã (`--backend cuda` với GPU NVIDIA; nó build engine lần đầu); `tools.svc` trong phản hồi cuối liệt kê các mô hình đã cài cùng giấy phép của chúng.

```sh
api=http://127.0.0.1:23765
acemusic separate ID --json
curl -fsS --data-binary @voice.wav $api/api/sessions/ID/stems/references
curl -fsS -H 'Content-Type: application/json' -d '{"model": "soulx-svc", "reference": {"upload": "ref-…"}, "pitch_shift": 0}' $api/api/sessions/ID/stems/vocals/convert
curl -fsS $api/api/sessions/ID/stems
```

`references` trả `ref-…` cho lần gọi tiếp theo; với giọng của một bài hát đã tách khác, truyền `{"song": "ID2", "track": "vocals"}` thay vào đó. Lặp lại lần gọi cuối đến khi `job.status` không còn là `running`. `job.output` nêu tên rãnh mới, ở đây là `vocals-soulx-singer`. Sau đó lưu nó cùng các rãnh khác, không có `vocals`, thành một bài hát thư viện mới:

```sh
curl -fsS -H 'Content-Type: application/json' -d '{"tracks": [{"name": "vocals-soulx-singer", "volume": 1}, {"name": "drums", "volume": 1}, {"name": "bass", "volume": 1}, {"name": "other", "volume": 1}]}' $api/api/sessions/ID/stems/save
```

Để hát lời mới trên cùng giai điệu, gửi `{"model": "soulx-svs", "reference": …, "lyrics": "…"}` tới `…/stems/vocals/sing` (cài `soulx-svs` và `rosvot`). Nó hát tiếng Quan thoại và các âm không lời như oh hay la; một tham chiếu tải lên còn cần `reference.lyrics`, lời nó hát. Rãnh mới là `vocals-sung`. Các tuyến nằm trong [HTTP API](references/http-api.md#stems).

<a id="draw-artwork-for-a-song"></a>

## Vẽ hình cho bài hát

`acemusic picture ID -o covers/ --use --json` vẽ bốn hình bằng một mô hình hình ảnh trên máy này, lưu chúng và biến hình đầu tiên thành bìa của bài hát. `acemusic picture --list` hiện khoảng sáu mươi mô hình hình ảnh, giấy phép và phong cách của chúng; `acemusic picture --install flux2-klein` tải một mô hình về (5.3 GB), nên hãy hỏi người dùng trước. Phong cách và cảnh được chọn từ bài hát; để tự quyết, xem lời bài hát và truyền `--style` cùng `--scene "what to draw, in English"`. Mô tả một chủ thể rõ ràng và bỏ qua chữ sẽ viết lên hình, thứ thường ra sai chính tả. `--shape wide` hoặc `tall` là cho video âm nhạc. Hình phải chờ trong lúc bài hát được làm.

<a id="make-a-music-video"></a>

## Làm video âm nhạc

```sh
acemusic video ID --themes aurora,rhythm --ratio 9:16 --length 30 -o video.mp4 --json
```

Hình được vẽ từ chính âm thanh của bài hát; nó không cần mô hình. `acemusic video --list` in các chủ đề. Chúng xuất hiện theo thứ tự đưa vào và đổi ở chỗ các đoạn của bài hát đổi; chọn hai đến năm chủ đề hợp bài hát. Không có `--themes`, các đoạn cắt người dùng đã làm trên trang được dùng, hoặc chủ đề được chọn sẵn. `still`, `gallery` và `blocks` hiện hình của chính bài hát: vẽ vài hình trước bằng `acemusic picture ID --shape wide` (`tall` cho 9:16).

Thay vào đó, cho một phim gồm các cảnh được tạo, một mô hình video làm các đoạn năm giây: `acemusic picture ID --video --count 4 --scene "what to see and what moves, in English"`, rồi `acemusic video ID --clips`. `--from NAME` đưa một hình của bài hát vào chuyển động. Nó cần một mô hình video: `acemusic picture --install fastwan-5b` tải 10.5 GB, nên hãy hỏi người dùng trước. Mô hình mà `--list` hiện là trực tuyến cần khóa API của người dùng, nhập trong Settings › Providers, và tính tiền vào tài khoản của họ cho mỗi đoạn: chỉ dùng khi họ đã đồng ý, và không bao giờ bảo họ dán khóa vào cuộc trò chuyện. `--seconds N` đặt độ dài các đoạn của nó. Một đoạn mất khoảng nửa phút trên GPU trung tâm dữ liệu và nhiều phút trên GPU nhỏ.

- `--ratio` là `16:9`, `9:16` hoặc `1:1`; `--length` 15, 30 hoặc 60 lấy phần hay nhất của bài hát, 0 lấy toàn bộ bài hát; `--quality` là 720, 1080 hoặc 2160 dòng; `--fps` 30 hoặc 60.
- Chrome, Edge, Chromium hoặc Brave vẽ nó mà không có cửa sổ. Khi không trình duyệt nào được cài, trình duyệt thường mở ra và phải giữ mở đến khi video xong.
- JSON có `file` và `bytes`. Phim cũng ở lại cùng bài hát trong thư viện. Để tự cắt bằng tay, người dùng mở video âm nhạc của bài hát trên trang.

Spin (các bài hát mới nối tiếp nhau) chạy trong trang web; không có lệnh cho nó.

<a id="edit-a-film-on-many-tracks"></a>

## Dựng phim trên nhiều rãnh

Một dự án giữ các rãnh hình, âm thanh và văn bản. Người dùng có thể mở nó trên trang trong lúc bạn làm: họ thấy mỗi thay đổi ngay khi nó được làm, kèm tên của bạn, và cũng có thể thay đổi mọi thứ. Không cần màn hình hay chuột.

```sh
acemusic project new --name "Trailer" --song ID --json      # begin with a library song; the id is in the result
acemusic project add PROJECT clip.mp4                       # a video, picture or sound file
acemusic project edit PROJECT changes.json --by Cutter --note "Rough cut" --json
acemusic project make PROJECT "The harbour wakes before the town." --kind speech --start 2 --by Voice
acemusic project look PROJECT --by Cutter -o look.jpg       # frames of the film side by side, each with its time
acemusic project show PROJECT --json                        # tracks, clips, files, revision, who is at work
acemusic project export PROJECT -o film.mp4
```

`changes.json` là một danh sách. Tất cả được làm, hoặc không cái nào và lỗi nói vì sao:

```json
[{"op": "place", "source": {"kind": "video", "file": "clip.mp4"}, "start": 0, "length": 6, "as": "a"},
 {"op": "place", "source": {"kind": "theme", "id": "ocean"}, "start": "after:$a", "length": 4, "join": {"id": "dissolve", "length": 0.5}},
 {"op": "place", "source": {"kind": "text", "text": "First light", "style": "title"}, "start": 1, "length": 3},
 {"op": "split", "clip": "$a", "at": 3.2, "as": "b"},
 {"op": "set", "clip": "$b", "scale": 1.2, "contrast": 1.1}]
```

- Thời gian là giây, hoặc `"end"`, `"after:CLIP"`, `"before:CLIP"`. Một đoạn được gọi bằng id của nó, hoặc bằng `$name` khi một thay đổi trước đó trong cùng danh sách đã làm nó thành `as` tên đó.
- `place` cần một `source`: `song` hoặc `stem` (`id`, `stem`), `video`, `image` hoặc `audio` (`file`), `theme` (`id`; `acemusic video --list` in chúng), `effect` (`id`), `text` (`text`, `style`: title, caption, outline, sing, neon, serif, type) hoặc `code`. Không có `track`, nó đi tới chỗ còn trống.
- `swap` (`source`), `split`, `move` (`to` hoặc `by`, `track`), `trim` (`start`, `end`), `remove` (`ripple` khép khoảng trống), `gap` (mở hoặc khép thời gian), `track` (`add`: text, effect, picture hoặc sound; `above` hoặc `below` một rãnh khác; hoặc đổi `volume`, `pan`, `mute`, `solo`, `hidden`, `eq`, `squeeze`, `space`), `project` (`name`, `shape`, `fps`, `volume`).
- Các rãnh được liệt kê từ lớp trên cùng xuống. Một đoạn `effect` thay đổi mọi lớp dưới rãnh của nó trong lúc nó còn đó: grade, blur, mosaic, glow, sharpen, vignette, mono, negative, film, vhs, leak, halftone, split, glitch, shake, pulse, flash, radial, wave, mirror, kaleido. `amount` (0 đến 1) là cường độ của nó; shake, pulse và flash theo bài hát trừ khi `beat` là false.
- Mọi đoạn hoặc hiệu ứng nhận một `mask`: `{"shape": "circle", "x": 0, "y": 0, "w": 0.7, "h": 0.7, "feather": 0.1, "invert": false}`. Hình dạng: linear, band, circle, box, heart, star; `x` và `y` là phần của đoạn tính từ giữa của nó, `w` và `h` là phần của cạnh ngắn hơn. `blend` là một trong screen, add, lighten, multiply, darken, overlay, soft, difference. `flipX` và `flipY` lật gương một hình.
- `set` thay đổi diện mạo và âm thanh: `volume`, `fadeIn`, `fadeOut`, `speed`, `x`, `y`, `scale`, `angle`, `opacity`, `fit`, `crop`, `bright`, `contrast`, `color`, `enter` và `leave` (cách một đoạn đến và đi trong thời gian của `fadeIn` và `fadeOut`: fade, soft, grow, shrink, toleft, toright, toup, todown, spin, pop), `loop` (`id`: sway, breathe, shake, turn, float, blink; `length`), `keys` cho chuyển động (`{"scale": [[0, 1], [4, 1.3]]}`).
- `speed` từ 0.1 đến 100. `curve` là tốc độ thay đổi: montage, hero, bullet, jump, flashin, flashout, hoặc các điểm `[[0, 1], [0.5, 4], [1, 1]]` gồm [phần của đoạn, tốc độ từ 0.1 đến 10]. Âm thanh giữ cao độ tới 4 lần; `pitch: true` để nó đi theo. `beats` là danh sách các giây của phim trên một bài hát, âm thanh hoặc video; `show` đưa ra những cái đã đánh dấu.
- Một mặt nạ hình `pen` có `points`: 3 đến 40 điểm `[x, y]`, hoặc `[x, y, in x, in y, out x, out y]` cho một chỗ cong, theo phần của cạnh ngắn hơn của đoạn tính từ giữa của nó.
- `compound` (`clips`, `name`) làm một đoạn từ vài đoạn, với các rãnh của riêng nó; nó nhận cùng diện mạo như một video. `inside` (`clip`, `ops`) thay đổi thứ bên trong nó, với thời gian bắt đầu từ điểm bắt đầu của chính đoạn gộp; mọi bản sao thay đổi theo. `dissolve` (`clip`) đặt nó trở lại các rãnh. `show` liệt kê thứ bên trong nó dưới `inside`.
- `acemusic project captions PROJECT --by NAME` viết xuống điều được nói, với `--lyrics` là điều được hát, thành văn bản trên một rãnh riêng (`--clip`, `--language`, `--clear`).
- `join` là chuyển cảnh từ đoạn kết thúc ở chỗ đoạn này bắt đầu: `{"id": "dissolve", "length": 0.5}`. Một nửa của nó nằm trên mỗi đoạn và không đoạn nào ngắn lại. Các id: dissolve, black, white, blur, near, far, left, right, up, down, spin, cover, coverup, wipe, wipeleft, circle, blinds, tear, cells. Ở chỗ có khoảng trống thì không có chuyển cảnh.
- Xem sau mỗi nhóm thay đổi, tại các thời điểm chúng chạm tới (`--at 3.1,3.3,6`). `--dry-run` nói điều sẽ xảy ra. `undo --by NAME` rút lại thay đổi cuối của chính bạn và để nguyên công việc của người khác.

<a id="speech-sounds-music-pictures-and-videos-made-on-the-timeline"></a>

### Lời nói, âm thanh, nhạc, hình ảnh và video được tạo trên dòng thời gian

`make` yêu cầu một mô hình của máy này, hoặc một mô hình trực tuyến, làm một đoạn và đặt nó vào chỗ cần. Chỗ của nó được giữ ngay, để người khác có thể tiếp tục xung quanh nó; khi sẵn sàng, nó ở đó.

```sh
acemusic project make PROJECT                               # which models are here: speech, sound, picture, video, music
acemusic project make PROJECT storyboard.json --by Visuals --no-wait --json
acemusic project make PROJECT --clip CLIP "Other words"     # make a clip again; without words, another try
```

```json
[{"kind": "picture", "text": "A red boat in a harbour at dawn, wide shot", "start": 0, "as": "boat"},
 {"kind": "video", "text": "The boat leaves the harbour, slow push in", "from": "$boat", "as": "leaves"},
 {"kind": "video", "text": "The boat reaches open water", "from": "$leaves"},
 {"kind": "speech", "text": "Every morning the harbour wakes before the town.", "start": 1},
 {"kind": "sound", "text": "gulls and water against wood", "seconds": 8, "start": 0}]
```

- Các đoạn của một danh sách nối tiếp nhau trên một rãnh trừ khi chúng có `start`. Lời nói dài bằng lời của nó; các dòng sau nó dịch theo. `seconds` là cho các loại còn lại.
- `from` đặt thứ một video bắt đầu bằng: một thời điểm của phim, một file hình của dự án, hoặc `$name` của một đoạn trước đó trong danh sách, kể cả đoạn còn đang được làm. Sau một video, nó tiếp tục từ khung hình cuối của video đó, điều giữ người và nơi chốn giống nhau từ cảnh này sang cảnh khác. `last` là thứ nó kết thúc bằng, cho các mô hình làm được.
- `make` chờ đến khi tất cả xong; với `--no-wait` nó trả về ngay, và `show` liệt kê thứ đang được làm và thứ đã thất bại. `--cancel CLIP` dừng một đoạn.
- Mọi lần thử ở lại trong các file. `{"op": "swap", "clip": ID, "source": {"kind": "video", "file": "name (2)"}}` đặt một đoạn khác vào chỗ của nó và giữ diện mạo của nó.
- Các mô hình chạy trực tuyến tính tiền cho người dùng. Không có `--paid`, chúng bị từ chối: hãy nói cho người dùng biết sẽ làm gì, và chỉ dùng sau một lời đồng ý rõ ràng.

<a id="pictures-drawn-by-code"></a>

### Hình vẽ bằng code

Một đoạn `code` là JavaScript vẽ khung hình của bất kỳ khoảnh khắc nào, nên nó có thể bị cắt, di chuyển và thay đổi như một video:

```json
{"op": "place", "source": {"kind": "code", "name": "pulse", "code": "function draw(canvas, at) { const page = canvas.getContext('2d'); page.fillStyle = '#0b0d14'; page.fillRect(0, 0, at.width, at.height); page.fillStyle = '#ff8f3f'; page.beginPath(); page.arc(at.width / 2, at.height / 2, at.height * (0.1 + 0.2 * at.sound.bass), 0, 7); page.fill(); }"}, "start": 0, "length": 8}
```

- `at` có `time` và `seconds` (của đoạn), `progress` (0 đến 1), `frame`, `fps`, `width`, `height` và `sound` (`level`, `bass`, `mid`, `high`, `beat`, mỗi cái khoảng 0 đến 1, của bài hát dưới đoạn). `setup(canvas, at)` chạy một lần trước. `clamp`, `lerp`, `ease` và `random(n)` có sẵn ở đó. Canvas cũng cho `webgl2` cho shader.
- Vẽ chỉ từ `at`, không bao giờ từ khung hình trước: các khung hình được yêu cầu theo bất kỳ thứ tự nào. `Math.random()` cho cùng các số cho cùng một khung hình. Dùng kích thước tương đối với `at.width` và `at.height`.
- Nó chạy tách khỏi mọi thứ: không mạng, file hay trang. Đặt hình ảnh và video trên các rãnh riêng của chúng. Lỗi trong chương trình quay lại từ `look`.
- Với một phim được kết xuất bởi chương trình khác (Blender, Python, Three.js), kết xuất một MP4 và `add` nó.

<a id="several-agents-on-one-film"></a>

### Nhiều agent trên một phim

Cho mỗi agent một phần, tên `--by` riêng của nó, và các rãnh hoặc một khoảng thời gian riêng; chúng làm việc cùng lúc trên cùng một dự án.

1. Một agent làm dự án, viết kế hoạch (các đoạn, tâm trạng, ai làm gì) và thêm các file. Những agent còn lại `join PROJECT --by NAME --doing "Titles"`.
2. Các phần thường gặp: **Cutter** (hình nào lúc nào, theo nhịp), **Titles** (văn bản và lời bài hát), **Visuals** (đoạn code, chủ đề, hình được tạo), **Sound** (giọng, hiệu ứng, mức, mờ dần, stem), **Reviewer** (chỉ xem, và bảo những người còn lại thay đổi gì, kèm thời điểm).
3. Mọi người đọc `show` trước và truyền `revision` của nó làm `--base`. Thay đổi trên các đoạn khác nhau đều được giữ. Khi người khác đã thay đổi cùng một đoạn kể từ đó, thay đổi bị từ chối và phản hồi hiện đoạn như nó đang là: hãy quyết lại, đừng lặp lại mù quáng.
4. `look` được chia sẻ: các agent hỏi cùng thời điểm nhận cùng một hình ngay lập tức. `changes PROJECT --since N` nói ai đã làm gì.
5. Reviewer xem toàn bộ phim trước `export`.

<a id="change-or-reuse-songs"></a>

## Thay đổi hoặc dùng lại bài hát

| Tác vụ | Lệnh |
| --- | --- |
| Liệt kê thư viện | `acemusic list --json` (`--limit 0` cho tất cả) |
| Chi tiết, kế hoạch, lời bài hát, bản nhạc | `acemusic show ID --json`, hoặc `--lyrics`, `--score`, `--caption` |
| Bản nhạc của một bài hát (được chép lại khi nó không có) | `acemusic score ID -o song.abc` |
| Xuất MIDI hoặc MusicXML | `acemusic score ID -o song.mid`, hoặc `-o song.musicxml` |
| Giữ 30 giây đầu, viết lại phần còn lại | `acemusic retake ID --at 30 -o new.flac` |
| Viết lại từ 28 đến 33 giây, với lời đã đổi | `acemusic replace ID --from 28 --to 33 --lyrics-file words.txt -o new.flac` |
| Chèn 8 giây nhạc, hoặc cắt bỏ một phần | `acemusic replace ID --from 46 --to 46 --length 8`, `acemusic replace ID --from 30 --to 46 --length 0` |
| Cùng bài hát ở phong cách khác | `acemusic remix ID "drum and bass, chopped breakbeats, reese bass, no guitars" --bpm 174 -o new.flac`; `--melody-only` giải phóng hợp âm, `--instrumental` trao giai điệu cho một nhạc cụ |
| Một bài hát mới với ca sĩ hoặc phong cách của bài khác | `acemusic run "…" --lyrics-file words.txt --voice ID -o new.flac`; `--style ID`, với `--style-as slot`, `turn` hoặc `both`. Cả hai cũng nhận một file |
| Lưu lại âm thanh, định dạng khác | `acemusic export ID -o song.mp3` |
| Thêm một file âm thanh vào thư viện | `acemusic upload song.mp3 --json` (tiêu đề và lời bài hát đến từ thẻ của nó) |
| Viết mô tả hoặc lời bài hát của một bài hát đã tải lên | `acemusic edit ID --description "…" --lyrics-file words.txt` |
| Tạm dừng, tiếp tục, dừng bài hát hiện tại | `acemusic pause`, `acemusic resume ID -o song.flac`, `acemusic stop` |
| Dịch vụ đang làm gì | `acemusic ps --json` |
| Liệu một bản phát hành mới hơn đã được công bố | `acemusic update --json` |
| Đo hiệu năng bốn bài hát trên backend đã chọn | `acemusic profile --json -o report.json` |
| So sánh độ chính xác, phát trực tuyến và đồng thời AR trên backend đã chọn | `acemusic profile --full --json` |
| Lấy hoặc so sánh các báo cáo đo hiệu năng | `acemusic profile --list` hoặc `acemusic profile --show latest --compare ID --json` |
| Đọc bản tham chiếu M5 Max đã đo hoặc xuất một báo cáo đầy đủ | `acemusic profile --show reference` hoặc `acemusic profile --show latest -o report.md` |
| Tắt dịch vụ và giải phóng mô hình của nó | `acemusic service stop --json` |

Các bài hát được tạo từng bài một trừ khi chúng yêu cầu `--concurrency N` (2–4): các bài hát mới đang xếp hàng với cùng tính đồng thời và thiết lập lấy mẫu khi đó có thể được tạo cùng nhau (trên Apple silicon và với mô hình ngôn ngữ vLLM trên GPU Linux). Tùy chọn này cho phép gom nhóm với các yêu cầu khác; nó không tạo N bài hát. Nếu không, một `run` chờ lượt của nó. Đưa id bài hát để tạm dừng hoặc dừng một bài hát đồng thời cụ thể. Các bài hát ở lại trong thư viện, cũng được hiện bởi trang web tại địa chỉ của dịch vụ (mặc định http://127.0.0.1:23765).

`stop` dừng một bài hát; nó để dịch vụ và các mô hình đã nạp. Dùng `service stop` khi người dùng muốn đóng dịch vụ hoặc giải phóng bộ nhớ mô hình; nó nhắm tới dịch vụ được chọn bởi `ACEMUSIC_HOST`. Nó yêu cầu dọn dẹp nhẹ nhàng và chờ dịch vụ ngừng trả lời. Trong lúc `run` chiếm một terminal, dùng `pause ID` / `stop ID` từ terminal khác hoặc một agent/script. Các nút web dùng cùng các điểm cuối HTTP cho từng bài hát. Ctrl-C trong lúc `run` thoát chương trình khách với 130 và dừng bài hát của nó. Đọc [Hướng dẫn dịch vụ](references/service.md) về tắt dịch vụ và thời gian chờ.

Cho đầu ra bằng script, dùng một đường dẫn âm thanh rõ ràng với `--json`; đừng trộn âm thanh nhị phân và JSON trên đầu ra chuẩn. Đọc [Quy trình](references/workflows.md) về xử lý kết quả, xuất một phần, tiếp tục và làm lại đoạn.

<a id="when-something-fails"></a>

## Khi có gì đó thất bại

- `Error: could not reach the ACE Music service`: `ACEMUSIC_HOST` trỏ tới một máy khác không chạy `acemusic serve`.
- `The service could not load its models`: đọc `~/.config/acemusic/service.log`; thường là thiếu thư mục `models/` hoặc không đủ bộ nhớ.
- `A cover needs SheetSage2`: làm theo các bước đã in; người dùng cài nó.
- Một bài hát bị người khác tạm dừng kết thúc `run` với mã thoát 1 và một gợi ý `resume`. Một bài hát đã dừng kết thúc nó với gợi ý `export` cho âm thanh một phần.

<a id="more"></a>

## Thêm nữa

- Chọn mô hình, vòng đời dịch vụ, thiết lập và khắc phục sự cố: [references/service.md](references/service.md)
- Tạo, cover, điều khiển và hợp đồng đầu ra script: [references/workflows.md](references/workflows.md)
- Mọi lệnh và tùy chọn: [references/cli.md](references/cli.md)
- HTTP API mà lệnh dùng, cho các chương trình nói chuyện trực tiếp với dịch vụ: [references/http-api.md](references/http-api.md)
