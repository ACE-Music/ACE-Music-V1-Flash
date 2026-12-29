# HTTP API

[English](../../../API.md) · [简体中文](../../zh/docs/API.md) · [日本語](../../ja/docs/API.md) · [한국어](../../ko/docs/API.md) · Tiếng Việt

Dịch vụ giữ các mô hình trả lời HTTP trên máy này. Trang web, ứng dụng desktop và lệnh `acemusic` đều dùng API được mô tả ở đây, nên bất cứ việc gì chúng làm được, chương trình của bạn cũng làm được.

- [Cơ bản](#basics)
- [Ví dụ đầy đủ](#a-complete-example)
- [Trạng thái dịch vụ](#service-state)
- [Tạo bài hát](#make-a-song)
- [Theo dõi bài hát](#follow-a-song)
- [Lấy âm thanh](#get-the-audio)
- [Điều khiển bài hát](#control-a-song)
- [Bản nhạc và bản cover](#scores-and-covers)
- [Hình ảnh](#pictures)
- [Video âm nhạc](#music-videos)
- [Dự án](#projects)
- [Stem](#stems)
- [Thư viện](#library)
- [Prompt](#prompts)
- [Cài đặt](#settings)
- [Hồ sơ hiệu năng](#performance-profile)
- [Lỗi](#errors)

<a id="basics"></a>

## Cơ bản

| | |
| --- | --- |
| Địa chỉ | `http://127.0.0.1:23765`. Khi một chương trình khác giữ cổng đó, dịch vụ lấy cổng trống tiếp theo, tối đa tới 23784; `acemusic ps` in địa chỉ đang dùng. |
| Phạm vi truy cập | Dịch vụ chỉ lắng nghe trên máy này. Không có đăng nhập và không có khóa. Để dùng từ máy khác, hãy tự chuyển tiếp cổng, ví dụ bằng đường hầm SSH. Trang web phát trực tuyến âm thanh qua AudioWorklet, mà trình duyệt chỉ cung cấp trên trang `https` hoặc `localhost`: đường hầm SSH mở trên `localhost` giữ được phát trực tiếp, còn `http` thường trên địa chỉ khác chỉ phát từ bộ đệm. |
| Host và Origin | Để giữ các trang web trong trình duyệt của bạn tránh xa API, dịch vụ chỉ trả lời các yêu cầu có `Host` là `localhost`, `127.0.0.1` hoặc `[::1]` (bất kỳ cổng nào), và từ chối `POST` có `Origin` là một trang khác. Công cụ dòng lệnh như `curl` và đường hầm SSH (`ssh -L`) không cần gì thêm. Reverse proxy phải gửi `Host` loopback, hoặc liệt kê tên của chính nó trong `ACEMUSIC_ALLOWED_HOSTS` (phân cách bằng dấu phẩy) khi dịch vụ khởi động. |
| Phương thức | `GET` đọc, `POST` thay đổi. Không dùng phương thức nào khác. |
| Nội dung | Yêu cầu và phản hồi là JSON ở dạng UTF-8, trừ âm thanh, hình ảnh và tệp tải lên. `POST` không có trường nào nhận `{}` hoặc nội dung trống. Yêu cầu JSON giới hạn ở 64 kB. |
| Khởi động | API không khởi động dịch vụ. Hãy khởi động bằng `acemusic service start` hoặc bằng cách mở ứng dụng desktop. |

Các ví dụ dưới đây dùng `curl` và [`jq`](https://jqlang.github.io/jq/), với địa chỉ đặt trong một biến:

```sh
ACE=http://127.0.0.1:23765
```

<a id="a-complete-example"></a>

## Ví dụ đầy đủ

Bắt đầu một bài hát, chờ tới khi xong, rồi tải xuống.

```sh
ID=$(curl -s -X POST $ACE/api/sessions \
  -d '{"caption": "Warm jazz piano, brushed drums", "duration": 30, "seed": 7}' | jq -r .id)

until [ "$(curl -s $ACE/api/sessions/$ID | jq -r .status)" = complete ]; do sleep 2; done

curl -s $ACE/api/sessions/$ID/flac -o piano.flac
```

Tương tự trong Python, với tiến độ được in khi nó đến:

```python
import json, time, urllib.request

ACE = "http://127.0.0.1:23765"

def call(path, body=None):
    data = None if body is None else json.dumps(body).encode()
    with urllib.request.urlopen(urllib.request.Request(ACE + path, data=data)) as reply:
        return json.load(reply)

song = call("/api/sessions", {"caption": "Warm jazz piano, brushed drums", "duration": 30})
seen = 0
while True:
    page = call(f"/api/sessions/{song['id']}/events?since={seen}")
    for event in page["events"]:
        seen = event["seq"]
        if event["event"] == "audio":
            print(f"{event['end'] / 48000:.1f} s of audio")
    if page["status"] in ("complete", "stopped", "failed", "paused"):
        break
    time.sleep(1)

with urllib.request.urlopen(f"{ACE}/api/sessions/{song['id']}/flac") as audio:
    open("piano.flac", "wb").write(audio.read())
```

<a id="service-state"></a>

## Trạng thái dịch vụ

### `GET /api/identity`

Phân biệt dịch vụ này với một chương trình khác trên cùng cổng.

```json
{"service": "acemusic", "version": "0.4.0", "build": "3f9c2a7be41d8056"}
```

`build` đặt tên cho mã nguồn mà dịch vụ được dựng từ đó; hai bản dựng của cùng một phiên bản khác nhau.

### `GET /api/info`

Dịch vụ đã nạp gì và đang làm gì.

```json
{
  "readiness": "ready",
  "busy": false,
  "current": null,
  "running": [],
  "queued": [],
  "lm_backend": "mlx",
  "flash_precision": "4-bit",
  "audio_backend": "mlx",
  "audio_device": "gpu",
  "can_initialize": true,
  "warmup_seconds": 8.9,
  "sampling_defaults": {
    "plan":  {"temperature": 1.0, "top_k": 30,  "top_p": 0.9,  "penalty": 1.0,   "window": 0},
    "abc":   {"temperature": 0.7, "top_k": 30,  "top_p": 0.9,  "penalty": 1.005, "window": 100},
    "music": {"temperature": 1.0, "top_k": 100, "top_p": 0.95, "penalty": 1.2,   "window": 50}
  }
}
```

| Trường | Ý nghĩa |
| --- | --- |
| `readiness` | `warming` khi các mô hình đang nạp, `ready`, `failed`, hoặc `cold` khi dịch vụ được khởi động cho một hồ sơ hiệu năng và chưa nạp mô hình |
| `failure` | Chỉ khi `readiness` là `failed`: `cause`, dòng nhật ký nói rõ lý do, và `kind`: `graphics` (bộ nhớ đồ họa), `memory`, `crash` (trình điều khiển đồ họa) hoặc `other` |
| `smaller` | Chỉ khi cấu hình được khuyến nghị không khởi động được ở đây: `cause` và `kind` của nó, các `steps` đã bị bỏ (`no_drafter`, `staged`, `precision`), và `retrying` trong lúc mô hình đang được khởi động lại |
| `busy` | Một bài hát đang được tạo |
| `current`, `running` | ID của bài hát đầu tiên đang được tạo, và ID của tất cả các bài như vậy |
| `queued` | ID của các bài hát đang chờ |
| `lm_backend`, `flash_precision` | Runtime và độ chính xác của mô hình ngôn ngữ |
| `audio_backend`, `audio_device` | Runtime và thiết bị của DiT và bộ giải mã âm thanh |
| `can_initialize` | [`/api/model/initialize`](#post-apimodelinitialize) có hoạt động trên dịch vụ này hay không |
| `sampling_defaults` | Lấy mẫu của mô hình ngôn ngữ theo từng giai đoạn, dùng khi yêu cầu không đưa ra giá trị nào |

Yêu cầu cần mô hình trong lúc `readiness` không phải `ready` sẽ được trả lời với mã trạng thái 503.

### `GET /api/startup`

Việc nạp đã diễn ra thế nào: mỗi mô hình một mục với `name`, `path`, `backend`, `status` (`loading`, `loaded`, `failed`), `seconds` đo được, và `error` khi thất bại; `warmup` tính bằng giây cho mỗi thành phần; `hardware` (thiết bị, GPU, bộ nhớ tổng và khả dụng); `models_root`; `readiness`; và `seconds`, tổng thời gian tính tới lúc này.

### `GET /api/launch`

Phần cứng tìm thấy, cấu hình được khuyến nghị cho nó và những gì lần khởi chạy này đã áp dụng.

Sau một lần chuyển mô hình thất bại, dịch vụ đã khôi phục đưa `model_restored: true` vào phản hồi này. Trường tùy chọn `log` cho đường dẫn nhật ký dịch vụ. Lỗi adapter báo `lora_error` riêng.

```json
{
  "hardware": {"os": "macos", "arch": "aarch64", "ram_bytes": 51539607552, "unified_memory": true,
               "gpus": [{"index": 0, "vendor": "apple", "name": "Apple M5 Max", "total_bytes": 51539607552}]},
  "recommended": {"runtime": "mlx", "tier": "Apple Max and Ultra", "precision": "int4", "staged": false},
  "mode": "auto",
  "applied": {"staged": false},
  "notes": []
}
```

### `POST /api/launch`

`{"recommended": true}` khởi động lại dịch vụ với cấu hình được khuyến nghị sau khi nó phải dùng ít hơn, hoặc sau một lần khởi động thất bại (202, `{"restarting": true}`).

### `GET /api/logs`

Phần cuối nhật ký của dịch vụ, như **Cài đặt** › **Nhật ký và phản hồi** hiển thị. `errors=1` chỉ trả về các dòng báo lỗi. Tên người dùng, thư mục cá nhân, địa chỉ email và khóa bị loại bỏ khỏi mọi dòng.

```json
{
  "available": true,
  "system": [["ACE Music", "0.4.0"], ["System", "macOS 26.3 · arm64"]],
  "lines": [{"text": "13:03:30.439 | SUCCESS | engine | models ready", "error": false}]
}
```

`available` là false khi dịch vụ chạy trong terminal, nơi khi đó hiển thị nhật ký. `GET /api/logs/export` trả về nhật ký dài hơn của dịch vụ, trình cài đặt và các tiến trình mô hình thành một tệp văn bản, được làm sạch theo cùng cách. Dịch vụ khởi động với `--tunnel` không có các route này.

### `GET /api/service/config`

Các tùy chọn dịch vụ này được khởi động cùng, ở dạng chuỗi (`models`, `out`, `staged`, `bits`, `backend`, `lm-backend`, …). `acemusic service start` đọc nó để kiểm tra dịch vụ đang chạy có khớp với các tùy chọn được đưa cho nó hay không.

### `POST /api/model/wake`

Bắt đầu nạp các mô hình khi `readiness` là `cold`. Trả lời `{"accepted": true}`.

<a id="post-apimodelinitialize"></a>

### `POST /api/model/initialize`

`{"weight_bits": 4}` nạp lại mô hình ngôn ngữ ở 4, 8 hoặc 16 bit. Nó hoạt động trên backend MLX, khi không có bài hát nào đang chạy hoặc xếp hàng. Phản hồi có mã trạng thái 202 và nội dung của `/api/info`; hãy đọc `/api/info` cho tới khi `readiness` lại là `ready`. Độ chính xác nạp được lưu thành `mlx_bits` trong tệp cài đặt, và lần khởi động tiếp theo nạp lại nó trừ khi `--bits` được đưa ra.

### `POST /api/shutdown`

Dừng dịch vụ và giải phóng bộ nhớ của các mô hình. Phản hồi, mã trạng thái 202, là `{"shutting_down": true}`. Sau đó dịch vụ ngừng nhận bài hát mới, để bài đang chạy lưu trạng thái của nó, và kết thúc các tiến trình mô hình. Việc yêu cầu được chấp nhận không có nghĩa dịch vụ đã kết thúc: nó đã kết thúc khi cổng từ chối kết nối.

```sh
curl -s -X POST $ACE/api/shutdown
```

<a id="make-a-song"></a>

## Tạo bài hát

### `POST /api/sessions`

Bắt đầu một bài hát. Chỉ `caption` là bắt buộc.

```sh
curl -s -X POST $ACE/api/sessions -d '{
  "caption": "Synth pop, bright female vocal, 118 BPM",
  "lyrics": "[Verse]\nNeon on the water\n\n[Chorus]\nStay a little longer",
  "duration": 150,
  "seed": 42,
  "abc": true
}'
```

```json
{
  "id": "71e7e6b03f0445e683e8959004475084",
  "status": "running",
  "options": {"caption": "Synth pop, bright female vocal, 118 BPM", "duration": 150, "seed": 42, "abc": true},
  "song": {"title": "Synth pop, bright female vocal, 118 BPM", "rating": 0, "workspace": "default",
           "cover": "/api/sessions/71e7e6b03f0445e683e8959004475084/cover?v=draft"},
  "batch": ["71e7e6b03f0445e683e8959004475084"]
}
```

`options` trả về yêu cầu với mọi giá trị mặc định đã điền. `status` là `queued` khi một bài hát khác đang được tạo. `batch` liệt kê ID của mọi bài hát yêu cầu này đã bắt đầu.

| Trường | Kiểu | Ý nghĩa |
| --- | --- | --- |
| `caption` | văn bản | Bài hát nên nghe như thế nào: phong cách, nhạc cụ, tâm trạng, giọng, nhịp độ |
| `lyrics` | văn bản | Lời bài hát với thẻ đoạn như `[Verse]`; để trống cho bài không lời |
| `duration` | giây | Bỏ qua để độ dài tự động. ACE-Step và YuE2 cũng chấp nhận `-1`. Flash chấp nhận 0.08–600 giây, YuE2 chấp nhận 1–360 giây nguyên, ACE-Step 1.5 chấp nhận 10–600 và 1.0 chấp nhận 10–240. |
| `yue2_cot` | văn bản | Chỉ YuE2 gốc. `full` lập kế hoạch giai điệu và hợp âm, `melody` chỉ lập kế hoạch giai điệu, và `off` bỏ qua ABC. Mặc định là `full` cho bài hát mới và `melody` với bản nhạc được cung cấp. Bản nhạc yêu cầu `full` hoặc `melody`. |
| `max_duration` | giây | Giới hạn trên; `max_duration` nhỏ hơn cũng giới hạn `duration` |
| `seed` | số nguyên | Seed lấy mẫu. Thiếu hoặc âm: dịch vụ rút một seed và báo trong `options.seed`. |
| `abc` | boolean | `true`: viết bản nhạc trước phần nhạc |
| `music` | boolean | `false`: chỉ viết bản nhạc, không có âm thanh |
| `score` | văn bản | Bản nhạc ABC để làm theo thay vì viết một bản. Nhịp độ, giọng và nhịp của nó đi vào kế hoạch. |
| `reference_id` | văn bản | Chỉ ACE-Step 1.5. ID đầy đủ của một bài hát trong thư viện đã xong và có âm thanh, để cover trực tiếp từ bản ghi. Bỏ `score` và `abc`. |
| `score_octaves` | -2 đến 2 | Dịch chuyển dòng hát của `score` theo quãng tám nguyên trước khi làm theo, cho bản cover do giọng khác hát: `1` để nữ hát bài của nam, `-1` ngược lại. Bản nhạc đã dịch là bản bài hát giữ. |
| `score_semitones` | -12 đến 12 | Dịch chuyển toàn bộ `score` sang giọng khác theo nửa cung trước khi làm theo: giọng, mọi nốt và tên hợp âm. Bài của nam thường được nữ hát cao hơn một quãng bốn hoặc quãng năm (5 hoặc 7). |
| `score_speed` | 0.5 đến 2 | Phát `score` nhanh hơn bấy nhiêu lần, thay cho `score_bpm`. `duration` thay đổi theo cùng cách. |
| `score_bpm` | 30 đến 300 | Phát `score` ở nhịp độ khác. Giai điệu giữ nhịp gần nhất với nhịp của chính nó: nhịp độ được đưa, một nửa hoặc gấp đôi. `duration` khi đó là độ dài bài gốc và thay đổi theo nhịp độ. |
| `score_chords` | boolean | `false`: lấy tên hợp âm ra khỏi `score`, để mô hình chọn hợp âm |
| `score_instrumental` | boolean | `true`: giao giai điệu hát của `score` cho một nhạc cụ và tạo bài hát không lời, bất kể `lyrics` chứa gì |
| `voice` | ID bài hát | Chỉ Flash. Hát bài hát bằng giọng của bài hát này, mà đoạn giọng của nó phải tồn tại (xem [Đoạn tham chiếu](#post-apisessionsidreference)). Cần `lyrics` và `music`, từ chối `score`, và bật `abc`. |
| `style` | ID bài hát | Chỉ Flash. Làm theo phong cách của bài hát này, mà đoạn phong cách của nó phải tồn tại |
| `style_slot`, `style_turn` | boolean | Đưa đoạn phong cách vào ô tham chiếu của prompt (mặc định `true`), vào một lượt trò chuyện trước đó (mặc định `false`), hoặc cả hai |
| `bpm`, `keyscale`, `timesignature` | số, văn bản, văn bản hoặc số | Thay nhịp độ, giọng (`"B♭ major"`) và nhịp (`"3/4"`, hoặc số phách mỗi ô nhịp; riêng `6` là 6/8) của kế hoạch. Bản nhạc mô hình viết mở đầu bằng cùng các giá trị; `score` được đưa sẽ được dịch tới `bpm` được đưa |
| `language` | văn bản | Ngôn ngữ hát dưới dạng một mã như `en` hoặc `ko`, được viết vào kế hoạch |
| `plan_caption` | văn bản | Mô tả thay thế mô tả mô hình viết trong kế hoạch của nó, tối đa 2048 ký tự. Token nhạc và DiT làm theo nó; `metadata.condition.caption_source` khi đó là `given`. Chỗ giữ chỗ như `N/A` và dấu của mô hình như `</think>` bị từ chối. |
| `plan_caption_prompt` | boolean | `true`: sau kế hoạch, các giai đoạn bản nhạc và nhạc cũng đọc `plan_caption` thay cho `caption`. Cần `plan_caption`; mô tả, lời bài hát và tiêu đề của chúng phải vừa 4096 ký tự. Mặc định `false`. |
| `streaming` | boolean | Flash mặc định là `true`. Với ACE-Step 1.5, đặt `true` để phát trực tuyến. YuE2 và ACE-Step 1.0 luôn render toàn bộ bài hát. |
| `think` | boolean | Chỉ ACE-Step 1.5. `false`: mô hình ngôn ngữ chỉ viết kế hoạch, không có token nhạc, và DiT tạo toàn bộ bài hát từ đó. Không phát trực tuyến, không `reference_id`. Mặc định `true`. |
| `batch` | số nguyên | Số bài hát cần bắt đầu, với seed `seed`, `seed + 1`, … |
| `concurrency` | 1 đến 4 | Bao nhiêu bài hát mới đang xếp hàng có thể được tạo cùng nhau. Mặc định 1. |
| `workspace` | văn bản | ID của không gian làm việc trong thư viện mà bài hát đi vào |
| `sampling` | đối tượng | Lấy mẫu của mô hình ngôn ngữ theo từng giai đoạn (`plan`, `abc`, `music`), ví dụ `{"music": {"temperature": 0.9, "top_k": 80}}`. Các trường: `temperature`, `top_k`, `top_p`, `penalty`, `window`. |
| `hissyfilter` | 0 đến 1 | Độ mạnh của [bộ lọc tùy chọn sau bộ giải mã âm thanh](COVER.md#continue-or-re-render-an-uploaded-song). Mặc định 0, tắt. Mã trạng thái 400 khi `/api/info` không có `hissyfilter: true` |
| `sampler`, `steps`, `cfg_scale`, `redo`, `score_batch` | | Bộ giải DiT (`ab3`, `euler16`), số bước, hướng dẫn, số khung tính lại tại chỗ nối cửa sổ, và số ô nhịp cho mỗi lần cập nhật bản nhạc. Mặc định là công thức đã được đánh giá. |
| `audiocpp_options` | đối tượng | Tùy chọn của mô hình audio.cpp đã chọn; xem [CLI và API](AUDIOCPP.md#cli-and-api) |

`status` của một bài hát là một trong:

| Trạng thái | Ý nghĩa |
| --- | --- |
| `created`, `queued` | Đã chấp nhận và đang chờ |
| `running` | Đang được tạo |
| `pausing`, `paused` | Đã yêu cầu tạm dừng, và đã tạm dừng; `resume` tiếp tục nó |
| `stopped` | Kết thúc sớm; những gì đã tạo được giữ lại |
| `complete` | Đã xong |
| `failed` | Một lỗi đã kết thúc nó; sự kiện `error` cuối cùng nói rõ lý do |

<a id="preview-and-edit-a-flash-plan"></a>

### Xem trước và sửa kế hoạch Flash

Gửi một mô tả với `"abc": false` và `"music": false`, không có bản nhạc.
Việc này tạo một mục trong thư viện không có âm thanh. Đọc sự kiện `metadata` cuối cùng.
Đối với bài hát, gửi yêu cầu mới với `caption` gốc, lời bài hát và seed đã xác định.
Sao chép mô tả của kế hoạch vào `plan_caption` và đặt bất kỳ trường nào trong `language`, `bpm`,
`duration`, `keyscale` và `timesignature`. Bỏ một trường để Flash chọn nó.
Đặt `music` thành true và chọn `abc` độc lập.

Trang web xuất một tệp JSON UTF-8 với `format` đặt thành
`acemusic-generation-inputs`, `version` đặt thành 1, và hai đối tượng.

- `options` giữ các đầu vào Flash trực tiếp cho một bài hát, gồm các trường kế hoạch đã sửa và một seed dạng số. Xuất một bản nháp xác định một seed ngẫu nhiên và hiển thị nó trong biểu mẫu.
- `runtime` ghi lại `model` (`flash`) và độ chính xác, độ sâu vòng lặp và cài đặt cửa sổ khả dụng. Các cài đặt này ở lại máy khi nhập. LoRA đang hoạt động thêm `lora` với `name`, `sha256` và `scale`. LoRA DiT của Flash thêm `dit_lora` với cùng các trường. Trường thiếu hoặc null có nghĩa không có adapter.

Nhập kiểm tra tệp (tối đa 64 KiB) và bản tóm tắt cùng độ mạnh của adapter hiện tại trước khi thay biểu mẫu. Adapter có thể có tên tệp cục bộ khác. Nhập không bao giờ bắt đầu tạo hoặc chuyển adapter. Tệp tải lên, bản cover và yêu cầu với bản nhạc được cung cấp không thể xuất ở định dạng này.

### `GET /api/sessions/{id}`

Cùng đối tượng không có `batch`: `id`, `status`, `options` và `song` (`title`, `rating`, `workspace`, `cover`).

<a id="follow-a-song"></a>

## Theo dõi bài hát

### `GET /api/sessions/{id}/events?since=N`

Thêm `&progress=1` để đọc `progress` mới nhất cùng các sự kiện. Nó là `null` giữa các giai đoạn và sau khi hoàn thành. `stage` là `first_window` (phát trực tuyến token nhạc), `music` (token toàn bài hát) hoặc `dit` (các bước trong lượt hiện tại). Chia `current` cho `total` để được tỉ lệ của giai đoạn. Bài hát YuE2 tự động không có độ dài đầy đủ đã biết cho tới khi mô hình dừng, nên `total` có thể là `null`. Ảnh chụp không làm tiến con trỏ sự kiện.

Trả về các sự kiện sau số N, tối đa 256 mỗi lần, và trạng thái của bài hát.

```json
{
  "events": [
    {"seq": 1, "event": "status", "status": "running", "seed": 42, "elapsed": 0.0},
    {"seq": 10, "event": "metadata", "elapsed": 1.5,
     "metadata": {"bpm": 118, "keyscale": "A major", "timesignature": 4, "duration": 150,
                  "language": "en", "caption": "…"}},
    {"seq": 23, "event": "audio", "start": 0, "end": 215040, "sample_rate": 48000, "elapsed": 9.7}
  ],
  "status": "running"
}
```

Thăm dò với `since` đặt thành `seq` của sự kiện cuối cùng bạn có. Mọi sự kiện mang `seq`, `event`, `id` và, đối với bài hát được tạo, `elapsed`, số giây kể từ khi bài hát bắt đầu.

| `event` | Trường | Ý nghĩa |
| --- | --- | --- |
| `status` | `status` | Bài hát thay đổi trạng thái. Sự kiện đầu tiên mang `seed`; sự kiện cuối cùng mang `samples`. |
| `metadata` | `metadata` | Kế hoạch: `bpm`, `keyscale`, `timesignature`, `duration`, `language`, `caption` |
| `abc` | `text` | Bản nhạc tính tới lúc này |
| `abc_final` | `text` | Bản nhạc đã xong |
| `lm_progress` | `stage`, `tokens`, `seconds` | Token đã viết tính tới lúc này trong giai đoạn hiện tại (`plan`, `abc` hoặc `music`). Mỗi sự kiện thay thế sự kiện trước; đừng cộng chúng lại. |
| `stage_end` | `stage`, `reason`, `seconds`, `tokens` | Một giai đoạn đã xong |
| `dit`, `decoder` | `start`, `end`, `seconds` | Một cửa sổ đã qua DiT hoặc bộ giải mã âm thanh. `start` và `end` là khung, 25 mỗi giây. |
| `audio` | `start`, `end`, `sample_rate` | Mẫu `start` tới `end` giờ có thể lấy được |
| `first_pcm` | `samples` | Âm thanh đầu tiên đã sẵn sàng |
| `fork` | `source`, `seed` | Bài hát này là bản làm lại của `source` |
| `warning`, `error` | `message` | |

Các sự kiện khác có thể xuất hiện; hãy bỏ qua những sự kiện bạn không biết. Độ dài âm thanh tính tới lúc này là `end` của sự kiện `audio` cuối cùng chia cho 48000.

<a id="get-the-audio"></a>

## Lấy âm thanh

### `GET /api/sessions/{id}/flac`, `/mp3`, `/wav`, `/m4a`, `/opus`, `/ogg`

Bài hát dưới dạng tệp: stereo 48 kHz, độ lớn khớp tới −16 LUFS. Nó hoạt động cho bài hát đã xong và cho bài đã tạm dừng hoặc dừng, mà sẽ cho những gì đã tạo. Bài hát chưa có âm thanh trả lời 400. `/m4a` là AAC và cần FFmpeg, trừ trên Mac.

```sh
curl -s $ACE/api/sessions/$ID/mp3 -o song.mp3
```

### `GET /api/export/formats`

Các định dạng tải xuống của máy này: `formats`, một danh sách với `id` (`flac`, `mp3`, `wav`, `m4a`, `opus`, `ogg`), `media` (kiểu nội dung), `available` và `reason`, mà nói rõ thiếu gì khi `available` là `false` và là `null` trong trường hợp còn lại.

<a id="post-apiarchives-and-get-apiarchivesname"></a>

### `POST /api/archives` và `GET /api/archives/{name}`

Đóng gói âm thanh của nhiều bài hát vào một ZIP. `POST` nhận `ids`, tối đa 200 ID bài hát, và `format` (mặc định `flac`). Nó trả lời khi ZIP sẵn sàng với `url`, địa chỉ để lấy nó, `songs`, số bài hát trong đó, và `skipped`, số bài bị bỏ vì không có âm thanh hoặc không thể xuất. ZIP có thể lấy trong một giờ.

### `GET /api/sessions/{id}/pcm?start=S&end=E`

Mẫu thô S tới E, để phát bài hát trong lúc nó đang được tạo. Nội dung là float 32-bit, little-endian, stereo xen kẽ, ở 48 kHz: 8 byte mỗi khung mẫu. Một yêu cầu bao tối đa 32 giây (1 536 000 khung) và không thể đi quá `end` của sự kiện `audio` cuối cùng.

```sh
curl -s "$ACE/api/sessions/$ID/pcm?start=0&end=480000" -o first-10s.f32
ffplay -f f32le -ar 48000 -ch_layout stereo first-10s.f32
```

`mix=preview` (mặc định trong lúc bài hát đang được tạo) trả về âm thanh khi nó đến; `mix=track` (mặc định một khi nó hoàn thành hoặc dừng) trả về nó với độ lớn cuối cùng.

### `GET /api/sessions/{id}/cover`

Hình bìa của bài hát. `POST` các byte của hình PNG, JPEG hoặc WebP, với `Content-Type` khớp, để thay nó.

<a id="control-a-song"></a>

## Điều khiển bài hát

Mỗi yêu cầu trong số này nhận `{}` và trả lời bằng đối tượng của bài hát.

| Yêu cầu | Tác dụng |
| --- | --- |
| `POST /api/sessions/{id}/pause` | Tạm dừng tại điểm an toàn tiếp theo. Trạng thái đi tới `pausing`, rồi `paused`. |
| `POST /api/sessions/{id}/resume` | Tiếp tục bài hát đã tạm dừng |
| `POST /api/sessions/{id}/stop` | Kết thúc bài hát và giữ những gì đã tạo |

### `POST /api/sessions/{id}/retake`

Bắt đầu một bài hát mới giữ phần đầu của bài này và viết lại phần còn lại. Bài gốc ở lại. Hãy tạm dừng hoặc dừng bài đang chạy trước.

| Nội dung | Giữ lại |
| --- | --- |
| `{"seconds": 30, "seed": 43}` | 30 giây âm thanh đầu tiên. Điểm cắt được làm tròn xuống tới một token nhạc nguyên, 80 ms. |
| `{"abc_prefix": "X:1\n…", "seed": 43}` | Các ô nhịp mở đầu được đưa của bản nhạc |
| `{"rerender": true, "seed": 43}` | Các token nhạc; toàn bộ âm thanh được tạo lại. Bài hát phải hoàn thành. `strength` (trên 0, tối đa 1) dưới 1 bắt đầu từ latent của chính bài hát; thấp hơn ở gần nó hơn. |
| `{"seconds": 30, "until": 45, "seed": 43}` | Mọi thứ ngoài 30 tới 45 giây. `length` đặt số giây nhạc mới: không có nó đoạn giữ độ dài của nó, 0 cắt nó ra, và với `until` bằng `seconds` nhạc được chèn vào. `next_line` là số, từ 1, của dòng lời bài hát được hát ngay sau đoạn, mà để mô hình đọc những gì tiếp theo; mặc định là dòng sau các từ đã thay đổi, hoặc 0, mà tắt nó, khi chúng bắt đầu một đoạn hát. Bài hát phải hoàn thành. Thời gian được làm tròn tới 80 ms, và tối đa 0.64 giây cạnh mỗi chỗ nối được render lại. |

Phản hồi là đối tượng của bài hát mới. Sự kiện `fork` của nó đặt tên nguồn và điểm cắt thật. `lyrics` và `caption` thay văn bản của bài hát cho bất cứ thứ gì được tạo lại, trừ với `abc_prefix`; bài hát mới khi đó không có bản nhạc. `until` và `strength` cần backend âm thanh PyTorch hoặc MLX. `hissyfilter` thay đổi độ mạnh của bộ lọc cho bài hát mới; không có nó cài đặt của nguồn ở lại.

Bài hát tải lên cần một mô tả và một lần `encode` trước.

### `POST /api/sessions/{id}/encode`

Tạo latent âm thanh và token nhạc của bài hát tải lên, sau đó đối tượng của nó có `song.encoded: true`. Nội dung là `{}`. Phản hồi đến khi bài hát được mã hóa: `checkpoint`, `frames` (25 mỗi giây), `encoder_seconds`, `tokenizer_seconds` và `seconds`. Bài hát đang chạy kết thúc trước. Mã trạng thái 400 khi [bộ mã hóa âm thanh](COVER.md#continue-or-re-render-an-uploaded-song) chưa được cài đặt.

### `POST /api/sessions/{id}/reference`

Tạo một đoạn của bài hát đã xong cho `voice` hoặc `style` trong bài hát mới. `GET` trên cùng đường dẫn trả về các đoạn tồn tại.

```json
{"kind": "voice", "start": 48, "lyrics": "the words sung in the clip"}
```

`kind` là `voice` hoặc `style`. Không có `start` dịch vụ chọn đoạn. Giọng cần phần hát đã tách của bài hát, và lời của nó: từ `lyrics`, hoặc từ bản chép lời của phần hát ([Stem](#stems)). Phản hồi có `start`, `end` và `seconds`, thời gian mã hóa mất, và đối với giọng là `lyrics`. Mã trạng thái 400 đặt tên những gì còn thiếu.

<a id="scores-and-covers"></a>

## Bản nhạc và bản cover

### `POST /api/sessions/{id}/score`

Trả về bản nhạc của bài hát.

```json
{"abc": "X:1\nM:4/4\nL:1/8\nK:C\nCDEF GABc|", "source": "song", "seconds": 30.0}
```

`source` là `song` khi bài hát được tạo với bản nhạc. Nếu không SheetSage2 chép lại âm thanh, phản hồi có `source: "sheetsage2"`, và bản nhạc được giữ cùng bài hát. Bài hát phải đã xong. Không có SheetSage2 phản hồi là mã trạng thái 409 với `{"error": "Install SheetSage2 first", "install": true}`.

<a id="make-a-cover"></a>

### Tạo bản cover

Bản cover là bài hát mới làm theo bản nhạc của bài hát khác:

```sh
ABC=$(curl -s -X POST $ACE/api/sessions/$ID/score | jq -r .abc)
curl -s -X POST $ACE/api/sessions -d "$(jq -n --arg abc "$ABC" \
  '{caption: "Jazz trio, brushed drums, gentle vocal", score: $abc, duration: 30}')"
```

Đưa độ dài của bài gốc làm `duration`, và lời bài hát của nó làm `lyrics` để giữ chúng.

<a id="get-apicover-and-post-apicoversetup"></a>

### `GET /api/cover` và `POST /api/cover/setup`

`GET /api/cover` nói SheetSage2 đã được thiết lập hay chưa: `ready`, `folder`, `device`, `error`. `POST /api/cover/setup` với `{"folder": "/path/to/folder"}` kiểm tra một thư mục chứa `SheetSage2/`, `MERT-v2-FullSong/` và `.venv/`, và ghi nhớ nó khi nó hoạt động. [COVER.md](COVER.md) mô tả việc cài đặt.

<a id="pictures"></a>

## Hình ảnh

Ảnh bìa và đoạn video do một mô hình tạo bằng stable-diffusion.cpp. Một hình hoặc đoạn được vẽ tại một thời điểm, và không có hình nào trong lúc các mô hình làm việc.

| Yêu cầu | Tác dụng |
| --- | --- |
| `GET /api/pictures` | `models` (`id`, `name`, `license`, `size`, `download`: số byte còn phải lấy, `installed`, và `video` với `width`, `height` và `seconds` cho mô hình video, và `online` (true cho mô hình của [nhà cung cấp trực tuyến](APP.md#video-models-of-an-online-service), với `provider` sẽ chạy nó, `last` khi một đoạn có thể kết thúc bằng một hình, và các `lengths` trong `video`)), `providers` (mỗi nhà với `models` của nó, `key`: có khóa hay không, và `preferred`: được dùng trước; chính khóa không bao giờ được trả về), `problems` (công thức của riêng bạn không thể dùng, kèm lý do), `styles`, `model` và `video_model` đã chọn, `install` với tiến độ của nó, các `versions` engine đã cài đặt, `version` đang dùng và `recommended_version`, `supported` và, ở nơi không có engine, `reason` |
| `GET /api/pictures/versions` | Các phiên bản engine mới nhất đã phát hành cho máy này: `version`, `published`, `size`, `installed`. Hỏi GitHub |
| `POST /api/pictures` `{"install": ID}`, `{"install_version": VERSION}`, `{"cancel": true}`, `{"model": ID}`, `{"version": VERSION}`, `{"provider": ID, "key": KEY}` | Tải xuống một mô hình hoặc một phiên bản engine, dừng việc đó, chọn một cái đã cài đặt, hoặc giữ khóa của một nhà cung cấp (khóa trống loại bỏ nó). `{"provider": ID, "prefer": true}` dùng nhà cung cấp đó trước |
| `GET /api/encoder` | Bộ mã hóa âm thanh của bài hát tải lên: `installed`, `download` (số byte còn phải lấy) và `install`, lần tải xuống với `status` của nó (`running`, `complete`, `cancelled` hoặc `failed`), `error`, `bytes` và `bytes_done` |
| `POST /api/encoder` `{"install": true}`, `{"cancel": true}` | Bắt đầu hoặc dừng lần tải xuống đó. Dịch vụ tiếp tục làm việc trong lúc đó |
| `GET /api/sessions/{id}/pictures` | `pictures` của bài hát, mới nhất trước, `used`, một `suggestion` (`style`, `scene`) và `status`: `idle`, `waiting` hoặc `drawing`, với `done`, `total` và `progress`. `error` nói lý do lần vẽ cuối cùng thất bại. `?turn=N` gợi ý một cảnh khác |
| `POST /api/sessions/{id}/pictures` `{"style", "scene", "count", "shape", "model", "seed", "kind", "from", "last", "seconds", "look"}` | Bắt đầu vẽ. Mọi trường đều tùy chọn; `count` là 1 đến 8, `shape` là `square`, `wide` hoặc `tall`. Với `"kind": "video"` một mô hình video tạo các đoạn: WebM trên máy này, MP4 trực tuyến. `from` liệt kê các hình chúng bắt đầu cùng và `last` là hình chúng kết thúc cùng, mỗi cái là tên của một hình của bài hát hoặc địa chỉ `data:image/jpeg;base64,`. `seconds` là một trong các `lengths` của mô hình. `scene` không có `style` được dùng nguyên trạng; `look` giữ các từ chỉ về phong cách, và các cảnh khi đó đến từ bài hát |
| `POST /api/sessions/{id}/pictures/{name}/use`, `/delete` | Làm một hình thành bìa của bài hát, hoặc xóa nó |
| `POST /api/sessions/{id}/pictures/original` | Mang lại bìa bài hát đi kèm |
| `POST /api/sessions/{id}/pictures/cancel` | Dừng vẽ; các hình đã xong ở lại |

<a id="music-videos"></a>

## Video âm nhạc

Trang web tự vẽ và mã hóa video âm nhạc. Dịch vụ đưa cho nó những gì mô hình viết và giữ tệp.

| Yêu cầu | Kết quả |
| --- | --- |
| `GET /api/sessions/{id}/visuals` | `rate` (25 khung mỗi giây), `tokens` (một token nhạc mỗi khung), `latent` (`rows`, `frames` và `data`: latent dưới dạng giá trị 8-bit ở base64, từng hàng một; các kênh liên quan ở cạnh nhau), `abc` (bản nhạc đã viết) và `seconds` (thời gian bài hát mất để tạo). Đối với tệp tải lên và bài hát của mô hình khác các trường trống và `latent` là `null` |
| `POST /api/sessions/{id}/video?at=N` | Lưu nội dung, tối đa 16 MiB, tại byte N của một phim mới. Một mảnh tại 0 bắt đầu lại; các mảnh sau không được để lại khoảng trống |
| `POST /api/sessions/{id}/video?finish=N` | Phát hành phim khi mọi N byte đã đến, và trả về `{"video": N}` |
| `POST /api/sessions/{id}/video?cancel=1` | Bỏ một phim chưa xong; phim trước đó ở lại |
| `GET /api/sessions/{id}/video` | Tệp MP4 xuất cuối cùng |
| `GET /api/sessions/{id}/video?info=1` | `{"video": bytes}`, hoặc `null` khi không có |
| `GET /api/sessions/{id}/video?info=1&run=RUN` | Thêm `making`, video mà `acemusic video` yêu cầu đã đi được bao xa: `done` từ 0 đến 1, `finished` hoặc `error` |
| `GET /api/sessions/{id}/video/edit` | `{"edit": …}`, các điểm cắt được thực hiện trên trang, hoặc `null`. `POST` lưu chúng |
| `POST /api/sessions/{id}/video/media?file=NAME&at=N` | Thêm một hình hoặc video để dùng trong phim, theo từng mảnh như chính phim; `finish=N` kết thúc nó, `cancel=1` bỏ nó, `remove=1` xóa nó |
| `GET /api/sessions/{id}/video/media` | Các tệp đã thêm; với `?file=NAME`, một trong số chúng |

<a id="projects"></a>

## Dự án

Các dự án của [trình biên tập](APP.md#the-editor). Thời gian trong `ops` là giây; bên trong `project` chúng là mẫu ở 48 kHz. Mọi người thay đổi một dự án đưa tên trong `by`.

| Yêu cầu | Kết quả |
| --- | --- |
| `GET /api/projects` | Các dự án, dự án thay đổi cuối cùng trước: `id`, `name`, `revision`, `updated`, `width`, `height`, `length` (mẫu), `clips` (bao nhiêu), `film` (bài hát mà video âm nhạc của nó là dự án này) |
| `POST /api/projects` `{"project", "film"}` | Tạo một dự án từ toàn bộ nó. Trả về `id`, `revision` và `project` |
| `GET /api/projects/{id}` | `project` với các rãnh và đoạn của nó, và `revision` |
| `GET /api/projects/{id}/outline` | Dự án tóm tắt, cho một agent: các rãnh, đoạn và `length` tính bằng giây, `files`, `revision`, `agents` đang làm việc và `making` |
| `POST /api/projects/{id}/edits` `{"ops", "by", "note", "base", "doing", "dry_run", "request"}` | Thực hiện mọi thao tác hoặc không thao tác nào. `base` là bản sửa đổi chúng được quyết định dựa trên; `dry_run` không thay đổi gì; cùng `request` gửi hai lần được thực hiện một lần. Trả về `revision`, `changed`, `removed`, `made` và `notes`. 409 với `conflicts` và `now` khi người khác đã thay đổi cùng đoạn kể từ đó |
| `POST /api/projects/{id}` `{"base", "by", "note", "set", "tracks", "order", "clips"}` | Những gì trang gửi: các rãnh và đoạn mới và khác nhau theo ID của chúng, `null` cho những cái đã mất. 409 với `conflicts` như trên |
| `POST /api/projects/{id}/undo` `{"by", "revision"}` | Lấy lại thay đổi cuối cùng của `by`, hoặc thay đổi của `revision` |
| `GET /api/projects/{id}/changes?since=N` | `changes` sau bản sửa đổi N, mỗi cái với `by` và `note`, và `revision`, `agents`, `making` |
| `POST /api/projects/{id}/agents` `{"by", "doing"}` | Nói ai đang làm việc và về việc gì; `doing` trống rời đi. `GET` liệt kê chúng |
| `GET /api/projects/{id}/make` | Những gì có thể tạo ở đây (`speech`, `sound`, `music`, `picture`, `video`, với các mô hình của chúng) và các `jobs` |
| `POST /api/projects/{id}/make` `{"items", "by", "paid"}` | Tạo 1 đến 40 đoạn và đặt chúng vào vị trí của chúng. Trả về `clips` (ID) ngay lập tức; theo dõi `making`. Không có `paid`, mô hình trực tuyến bị từ chối. `{"cancel": CLIP}` dừng một đoạn |
| `GET /api/projects/{id}/look?at=1,2.5` | Các khung của phim trong một JPEG, tại các thời gian `at` (tối đa 48), hoặc `count` khung trong số chúng giữa `from` và `to`; `width` là chiều rộng của mỗi khung |
| `POST /api/projects/{id}/export` `{"quality", "from", "to"}` | Viết phim; `quality` là 720, 1080 hoặc 2160. `GET` nói nó đã đi được bao xa: `done` từ 0 đến 1, `finished` (byte) hoặc `error` |
| `GET /api/projects/{id}/film` | MP4 đã xuất |
| `POST /api/projects/{id}/media?file=NAME&at=N` | Lưu một tệp theo từng mảnh tối đa 16 MiB; `finish=N` kết thúc nó. NAME là 32 chữ số thập lục phân và phần đuôi của tệp. `GET` trả về nó |
| `POST /api/projects/{id}/files` `{"file", "name"}` | Làm một tệp đã lưu được dự án biết tới, dưới `name` của chính nó. `GET` liệt kê các tệp |
| `POST /api/projects/{id}/delete` `{}` | Xóa dự án và các tệp của nó |

Các thao tác của `edits` và các trường của `make` được mô tả trong [kỹ năng của agent](../skills/acemusic/guide.md#edit-a-film-on-many-tracks). `look`, `export` và thêm một video hoặc một âm thanh cần Chrome, Edge, Chromium hoặc Brave trên máy của dịch vụ.

<a id="stems"></a>

## Stem

### `GET /api/sessions/{id}/stems`

Các rãnh của bài hát, tác vụ đang chạy trên chúng, và các mô hình audio.cpp đã cài đặt cho mỗi loại công việc:

```json
{"status": "complete", "model": "htdemucs", "family": "htdemucs", "license": "MIT (Meta Demucs)", "scale": 0.904, "seconds": 8.11,
 "stems": [{"name": "vocals", "file": "vocals.opus", "url": "/api/sessions/ID/stems/vocals.opus", "export": "/api/sessions/ID/stems/vocals/audio", "peak": 0.73, "rms": 0.09, "score": false, "notes": true},
           {"name": "vocals-sung", "url": "/api/sessions/ID/stems/vocals-sung.opus", "export": "/api/sessions/ID/stems/vocals-sung/audio", "peak": 0.56, "rms": 0.08, "score": false, "notes": false,
            "derived": {"from": "vocals", "kind": "svs", "model": "soulx-svs", "family": "soulx_singer", "license": "Apache-2.0", "reference": {"song": "ID2", "track": "vocals"}}}],
 "sections": [{"start": 0.0, "label": "A"}, {"start": 16.8, "label": "B"}],
 "job": {"kind": "svs", "track": "vocals", "status": "complete", "model": "soulx-svs", "output": "vocals-sung", "seconds": 169.06},
 "models": {"htdemucs": {"family": "htdemucs", "backend": "metal", "license": "MIT (Meta Demucs)", "available": true}},
 "tools": {"midi": {"rosvot": {"family": "rosvot", "backend": "metal", "license": "Apache-2.0 (checkpoints), MIT (code)", "available": true}},
           "svc": {"soulx-svc": {"family": "soulx_singer", "backend": "metal", "license": "Apache-2.0", "available": true}},
           "svs": {"soulx-svs": {"family": "soulx_singer", "backend": "metal", "license": "Apache-2.0", "available": true}}},
 "transcription": true}
```

`status` là `none`, `running`, `complete`, `failed` hoặc `cancelled`. Stem được lưu dưới dạng Opus ở `scale` để không cái nào bị cắt ngọn; nhân với `1 / scale` chúng cộng lại thành bài hát. Các đoạn có cùng `label` nghe giống nhau. Khi lần tách sau đó thất bại hoặc bị hủy, các stem trước đó ở lại và `last_attempt` nói điều gì đã xảy ra. `transcription` nói SheetSage2 đã được thiết lập hay chưa. `engine` nói engine audio.cpp đã được cài đặt hay chưa. Mỗi mô hình trong `models` và `tools` có `available`, và khi nó là false, `reason`: `engine` (không có engine audio.cpp nào được cài đặt) hoặc `build` (các engine đã cài đặt không gồm họ hoặc thiết bị của nó). Mô hình mà trọng số của nó bị thiếu không được liệt kê. Mô hình tách chậm có `slow: true` và `pace`, số giây công việc mỗi giây âm thanh ở nơi nó được đo (DeFormer trên Apple Metal), hoặc `null`.

Rãnh có `derived` được tạo trong Studio từ rãnh `from`: `kind` `svc` là chuyển đổi giọng, `svs` tổng hợp hát. `notes` nói rãnh có bản chép lời audio.cpp hay không. `job` là tác vụ rãnh cuối cùng trên bài hát này (`kind` `midi`, `svc` hoặc `svs`); trong lúc `status` của nó là `running`, việc tách và các tác vụ khác chờ. `tools` liệt kê các mô hình đã cài đặt theo từng loại tác vụ kèm giấy phép của chúng; mỗi giấy phép áp dụng cho những gì mô hình tạo ra.

### `POST /api/sessions/{id}/stems`

`{"model": "htdemucs"}` bắt đầu tách một bài hát đã xong và trả về trạng thái đang chạy; thăm dò GET cho tới khi `status` thay đổi. Trong lúc tách đang chạy, trạng thái có `progress`, và trong lúc tác vụ rãnh đang chạy, `job.progress`: `{"kind", "steps", "step", "step_index", "stage", "done", "total", "piece", "pieces", "fraction", "started", "step_started", "unit", "advanced", "updated"}`. `done` trong `total` là các khúc, cửa sổ hoặc đoạn mô hình đã xong trong bước hiện tại, như engine audio.cpp đếm chúng; `fraction` là phần của toàn bộ tác vụ đã xong, hoặc `null` trong lúc bước hiện tại không thể đếm công việc của nó. `piece` trong `pieces` được đặt khi một rãnh dài được gửi tới mô hình theo từng mảnh. `unit` là `chunk` khi `done` đếm các mảnh của âm thanh, mà mỗi mảnh mất khoảng cùng thời gian, hoặc `phase` khi nó đếm các giai đoạn cố định của mô hình (ROSVOT), mà từ đó không nên ước lượng thời gian còn lại; `advanced` là khi số đếm di chuyển lần cuối. Thời gian là giây Unix. `model` có thể bỏ qua khi một mô hình được cài đặt. `POST /api/sessions/{id}/stems/cancel` dừng việc tách hoặc tác vụ rãnh.

<a id="tracks"></a>

### Rãnh

| Yêu cầu | Nó làm gì |
| --- | --- |
| `GET …/stems/{name}.opus` | Rãnh đã lưu, Opus ở `scale` |
| `GET …/stems/{name}/audio.{format}` | Rãnh ở mức của bài hát trong định dạng tải xuống: `flac`, `mp3`, `wav`, `m4a` (AAC), `opus` hoặc `ogg` (Vorbis) |
| `POST …/stems/{name}/notes` `{"model": "rosvot"}` | Chép rãnh thành MIDI bằng mô hình audio.cpp từ `tools.midi`. `{name}` `mix` chép toàn bộ bài hát. Trả về trạng thái đang chạy; thăm dò GET cho tới khi `job.status` thay đổi |
| `GET …/stems/{name}/notes` | Bản chép đã giữ: `model`, `family`, `license`, `seconds`, `parts` (`name`, `program`, `drums`, `notes` dưới dạng `[start, end, MIDI pitch, velocity]` tính bằng giây) |
| `GET …/stems/{name}/notes.mid` | Cùng bản chép dưới dạng tệp MIDI tiêu chuẩn |
| `POST …/stems/{name}/lyrics` `{"model": "qwen3-asr"}` | Chép lời bài hát của rãnh hát bằng mô hình audio.cpp từ `tools.asr`; `language` tùy chọn (ví dụ `"Chinese"`) bỏ qua phát hiện ngôn ngữ. Trả về trạng thái đang chạy; thăm dò GET cho tới khi `job.status` thay đổi |
| `GET …/stems/{name}/lyrics` | Lời bài hát đã giữ: `model`, `family`, `license`, `seconds`, `language`, `text`, `lines` (`start`, `end` tính bằng giây, `text`) và `words` (`word`, `start`, `end`) |
| `POST …/stems/{name}/convert` | Cho rãnh hát một giọng khác và giữ giai điệu, lời và thời gian; xem dưới đây. Kết quả là rãnh mới `{name}-{family}` |
| `POST …/stems/{name}/sing` | Hát lại lời bài hát trên giai điệu của phần hát bằng giọng khác; xem dưới đây. Kết quả là rãnh mới `{name}-sung` |
| `POST …/stems/references` | Nội dung là một tệp âm thanh (tối đa 50 MB, ngắn hơn 10 phút). Trả về `{"upload": "ref-…"}` để dùng làm tham chiếu giọng |
| `POST …/stems/{name}/delete` `{}` | Loại bỏ rãnh được tạo trong Studio; stem đã tách được thay bằng cách tách lại |
| `POST …/stems/save` `{"tracks": [{"name": "drums", "volume": 1.0}, …]}` | Trộn các rãnh ở âm lượng của chúng (0 đến 2) thành bài hát mới trong thư viện và trả về nó. `song.studio` đặt tên bài hát nguồn và các rãnh |

`convert` nhận `{"model": "soulx-svc", "reference": {"song": "ID2", "track": "vocals"}, "pitch_shift": 0}`. Tham chiếu là rãnh đã tách của bài hát khác, hoặc `{"upload": "ref-…"}`; `convert` dùng 30 s to nhất của nó. `pitch_shift` tính bằng nửa cung, từ −24 đến 24.

`sing` nhận cùng các trường và `lyrics`, lời cần hát; lời bài hát của chính bài hát được dùng khi nó bị bỏ qua. `reference.lyrics` đưa lời tham chiếu hát; nó bắt buộc với tham chiếu tải lên, và với bài hát trong thư viện nó thay lời bài hát của bài đó hoặc bản chép lời của chúng. Nốt của phần hát và nốt của tham chiếu được đọc bằng ROSVOT, mà phải được cài đặt; một cụm hát 6 đến 16 s từ tham chiếu đặt giọng. Lời bài hát là tiếng Quan Thoại, cộng các âm đệm như oh, yeah hoặc la; các từ tiếng Anh khác bị từ chối kèm danh sách từ cần thay đổi.

### `POST /api/sessions/{id}/stems/{name}/score`

Chép một stem bằng SheetSage2 và giữ kết quả. Phản hồi có `abc` và `notes`, một danh sách `[start, end, MIDI pitch]` với thời gian tính bằng giây. GET trả về kết quả đã giữ, hoặc `{"abc": null}`.

<a id="library"></a>

## Thư viện

### `GET /api/sessions`

Liệt kê thư viện, 20 bài hát mỗi trang.

```sh
curl -s "$ACE/api/sessions?q=jazz&sort=newest&offset=0"
```

```json
{
  "sessions": [
    {"id": "71e7e6b03f0445e683e8959004475084", "title": "Evening piano", "caption": "Warm jazz piano",
     "status": "complete", "seconds": 30.0, "seed": 7, "rating": 1, "workspace": "default",
     "updated": 1796208991.9, "cover": "/api/sessions/71e7e6b03f0445e683e8959004475084/cover?v=final"}
  ],
  "more": false
}
```

| Tham số | Ý nghĩa |
| --- | --- |
| `source` | Thêm `source=1` để gồm một đối tượng `source` trong mỗi hàng. Tệp tải lên trả về `{"upload": true}` không có tên tệp. Bài hát được tạo trả về `model` và bất kỳ giá trị `step_lm`, `step_dit` và `step_vae` nào đã ghi. |
| `q` | Văn bản tìm kiếm |
| `offset` | Số bài hát cần bỏ qua; cộng 20 trong lúc `more` là `true` |
| `sort` | `newest` (mặc định), `oldest`, `liked` |
| `workspace`, `playlist` | Chỉ bài hát của không gian làm việc hoặc danh sách phát đó, theo ID |

### `POST /api/sessions/{id}/song`

Thay đổi mục thư viện của một bài hát: bất kỳ trường nào trong `title`, `rating` (1 thích, −1 không thích, 0 không cái nào), `workspace` và `comment` (ghi chú của người nghe, tối đa 4000 ký tự; chuỗi trống hoặc `null` loại bỏ nó); đối với bài hát tải lên cũng `caption` và `lyrics`. Trả lời bằng mục đó. Bài hát có bình luận mang nó dưới dạng `song.comment` trong `GET /api/sessions/{id}` và dưới dạng `comment` trong các hàng thư viện, và tìm kiếm thư viện (`q`) cũng khớp với nó.

```sh
curl -s -X POST $ACE/api/sessions/$ID/song -d '{"title": "Evening piano", "rating": 1}'
```

### `POST /api/library/upload`

Thêm một tệp âm thanh vào thư viện. Nội dung là chính tệp, tối đa 300 MB. `X-Filename` đưa tên của nó và `X-Workspace` không gian làm việc, cả hai được mã hóa URL. Tiêu đề, mô tả và lời bài hát đến từ thẻ của tệp.

```sh
curl -s -X POST $ACE/api/library/upload -H 'X-Filename: original.flac' --data-binary @original.flac
```

<a id="get-apilibrary-and-post-apilibrary"></a>

### `GET /api/library` và `POST /api/library`

Không gian làm việc tách các dự án; danh sách phát thu thập bài hát.

```json
{"workspaces": [{"id": "default", "name": ""}],
 "playlists": [{"id": "534613cd7703", "name": "Favourites", "songs": []}]}
```

`POST` nhận một `action` và trả lời bằng cùng đối tượng sau thay đổi.

| `action` | Trường khác |
| --- | --- |
| `create_workspace`, `create_playlist` | `name` |
| `rename_workspace`, `rename_playlist` | `id`, `name` |
| `delete_workspace`, `delete_playlist` | `id` |
| `add_song`, `remove_song` | `id` (danh sách phát), `song` |
| `delete_song` | `id` — Xóa vĩnh viễn bài hát, các tệp thư viện của nó và mọi mục danh sách phát. Chờ cho tới khi việc tạo đã xong hoặc tạm dừng. |

<a id="prompts"></a>

## Prompt

### `GET /examples.json`

200 ví dụ tích hợp: `id`, `language`, `family`, `style`, `caption`, `lyrics`.

<a id="get-apiprompts-and-post-apiprompts"></a>

### `GET /api/prompts` và `POST /api/prompts`

`GET` trả về `{"prompts": [...]}`, các prompt bạn đã lưu, mới nhất trước.

```json
{"id": "m66160a", "created": 1796208994.1, "name": "Evening", "caption": "Warm jazz piano",
 "lyrics": "", "language": "", "style": ""}
```

| `action` | Trường khác | Phản hồi |
| --- | --- | --- |
| `save` | `caption`, `lyrics`, `name`, `language`, `style` | Prompt đã lưu. Lưu cùng mô tả và lời bài hát lần nữa trả về cái đã có ở đó. |
| `update` | `id` và các trường cần thay đổi | Prompt |
| `delete` | `id` | |

<a id="settings"></a>

## Cài đặt

### `GET /api/models/installed`

Kiểm tra thư mục mô hình đang hoạt động tại máy. Trả về cờ khả dụng cho `flash`, `step10`, và `yue2`. Mỗi mục `step15` là một tổ hợp `[LM, DiT, VAE]` đã cài đặt.

<a id="get-apisettings-and-post-apisettings"></a>

### `GET /api/settings` và `POST /api/settings`

`GET` trả về các thư mục đang dùng: `{"models": DIR, "audio": DIR}`.

`POST` với `{"models": DIR, "audio": DIR}` lưu các thư mục và khởi động lại dịch vụ trên chúng; phản hồi là mã trạng thái 202 với `{"restarting": true}`. Dịch vụ kiểm tra các tệp mô hình đã chọn yêu cầu. Nó bị từ chối trong lúc một bài hát đang được tạo.

Để chuyển mô hình, giữ các thư mục hiện tại và tinh chỉnh đã lưu. Đặt `launch.model` thành `flash`, `yue2`, `ace-step-1.5` hoặc `ace-step-1.0`. Đối với [ACE Music API](APP.md#songs-made-online) đặt `acemusic-api`, với `launch.api_model` là `acemusic1.0` hoặc `acemusic1.1-preview`; nó cần khóa API trước. Đối với 1.5 sao chép một tổ hợp đã cài đặt vào `step_lm`, `step_dit` và `step_vae` theo thứ tự đó.

Đối tượng `launch` tùy chọn trong cùng yêu cầu lưu cách các mô hình chạy: `{"mode": "auto"}` cho cấu hình được chọn cho GPU, hoặc `{"mode": "manual", …}` với bất kỳ trường nào trong `precision`, `staged`, `low_vram`, `split_vocab`, `decoder_half`.

Đặt `launch.loop_depth` thành 1, 2 hoặc 3 ở cả hai chế độ để chọn số lượt qua khối hồi quy. Mặc định là 2. Ví dụ, `{"mode":"auto","loop_depth":1}` giữ cài đặt phần cứng được khuyến nghị. Lưu khởi động lại các worker để cấp cho mỗi lượt bộ nhớ đệm riêng của nó. `GET /api/launch` báo `loop_depth` hiệu lực và nguồn của nó. Đường hầm báo độ sâu của worker đang chạy trong `GET /api/info`. Cài đặt khởi chạy được quản lý tại máy trên dịch vụ thượng nguồn của nó. Dịch vụ khởi động với `--loop-depth` lấy giá trị đó trước, tiếp theo là `ACEMUSIC_LOOP_DEPTH`, cài đặt đã lưu và mặc định.

<a id="get-apidownloads-and-post-apidownloads"></a>

### `GET /api/downloads` và `POST /api/downloads`

`{"source": "auto"}`: nơi mô hình, engine và gói được tải xuống từ: `auto`, `official` hoặc `mirror`. Xem [Nguồn tải xuống](INSTALL.md#download-sources). Lưu không khởi động lại dịch vụ.

<a id="get-apidesktop-and-post-apidesktop"></a>

### `GET /api/desktop` và `POST /api/desktop`

Những gì ứng dụng desktop hiển thị trong lúc cửa sổ của nó bị thu nhỏ hoặc đóng, và thú cưng của máy này: `{"minimized": "pet", "pet": {"id": "cat", "shiny": false, "look": {"size": "s", "colour": "mint", "pattern": "dots", "wear": "bow"}, "number": "7F3K-92QD", "born": "2026-12-28T04:00:00+00:00", "left": 2}}`. `minimized` là `pet`, `player` hoặc `none`. `pet` là null cho tới khi con đầu tiên nở; `left` nói còn có thể rút một con khác bao nhiêu lần.

`POST` nhận `minimized`, hoặc `pet` với `id`, `shiny` và `look`, mà tính là một lần rút. Dịch vụ đưa cho thú cưng số và ngày sinh của nó và từ chối con thứ tư. Lưu không khởi động lại dịch vụ.

<a id="get-apiupdate-and-post-apiupdate"></a>

### `GET /api/update` và `POST /api/update`

Bản phát hành mới hơn của ACE Music có được phát hành hay không. `GET` báo những gì đã biết mà không chạm tới mạng:

```json
{"current": "0.1.0", "auto": true, "auto_download": false, "skipped": null, "checked": true,
 "latest": "0.2.0", "available": true, "notes": null,
 "url": "https://github.com/ACE-Music/ACE-Music-V1-Flash/releases/tag/v0.2.0", "error": null}
```

`checked` là false cho tới khi dịch vụ này đã hỏi; `latest`, `available`, `notes`, `url` và `error` đến cùng câu trả lời. `POST` lưu `auto` (kiểm tra khi khởi động; `check_updates` trong `settings.json`), `auto_download` (ứng dụng desktop tự tải xuống bản phát hành nó tìm thấy; `auto_download_updates`, tắt trừ khi bật) và `skip` (một phiên bản không đề xuất lại, hoặc `null`; `skipped_update`), và với `"check": true` hỏi ngay: `latest.json` của bản phát hành, hoặc API bản phát hành mới nhất của GitHub cho bản phát hành không có nó. Yêu cầu không mang thông tin về máy. `ACEMUSIC_UPDATE_URL` đặt tên một manifest khác, cho kiểm thử hoặc bản sao.

| Yêu cầu | Kết quả |
| --- | --- |
| `GET /api/assistants` | Các trợ lý tìm thấy trên máy này: `id`, `name`, `connected`. `POST {"id": "claude", "connect": true}` đưa cho một trợ lý kỹ năng, `false` lấy nó ra |
| `GET /api/language` | Mô hình ngôn ngữ trên máy này: `servers` với `models` của chúng, cái `chosen`, `library` các mô hình viết có thể tải xuống và `pull` đang chạy. `POST {"server", "model"}` chọn, `{"address"}` thêm máy chủ với giao thức OpenAI, `{"pull"}` tải xuống một mô hình của thư viện theo ID của nó, `{"stop": true}` kết thúc việc đó |
| `GET /api/assistant?place=` | Cuộc trò chuyện với trợ lý của chính trang: `state`, `messages`, `draft`, `error`, `revision`. `place` trống cho trang, ID của một dự án cho trình biên tập, `write` cho biểu mẫu bài hát; `since=REVISION` trả về chỉ trạng thái trong lúc không có gì mới. `POST {"place", "text"}` nói điều gì đó, `{"agree"}` trả lời câu hỏi về thanh toán, `{"stop": true}` và `{"clear": true}` kết thúc hoặc làm trống nó. Đối với `write`, `want` là `caption`, `description` (bằng tiếng Anh) hoặc `lyrics`, và không có nó câu trả lời là một mô tả, một dòng `---` và lời bài hát; `caption`, `lyrics` và `instrumental` nói biểu mẫu giữ gì |

<a id="performance-profile"></a>

## Hồ sơ hiệu năng

Dịch vụ chạy một lần đo hiệu năng tại một thời điểm, khi không có bài hát nào đang chạy hoặc xếp hàng.

| Yêu cầu | Kết quả |
| --- | --- |
| `GET /api/profile/options` | Thiết bị, backend, độ chính xác đã cài đặt, mức đồng thời và mười bài hát có thể chọn; `defaults` đặt tên bốn bài được chọn trước. `unavailable` ánh xạ mỗi backend không thể khởi động tới lý do nó đưa ra, như tệp trọng số hoặc gói bị thiếu |
| `POST /api/profile` `{}` | Bắt đầu lần chạy bốn bài hát. `{"full": true}` chạy ma trận cấu hình; `{"selection": {...}}` chạy `samples`, `bits`, `modes` và `concurrency` đã chọn trên một thiết bị. Mã trạng thái 202 với ID báo cáo. |
| `GET /api/profile` | Báo cáo mới nhất, hoặc `null` |
| `GET /api/profile?id=ID` | Một báo cáo với thời gian theo từng bài hát của nó. `compact=1` để thăm dò; `compare=ID` thêm các thay đổi so với báo cáo khác; `id=reference` là phép đo M5 Max đi kèm. |
| `GET /api/profile/history` | Các báo cáo đã lưu, mới nhất trước |
| `GET /api/profile/report.md?id=ID` | Báo cáo dưới dạng Markdown |
| `POST /api/profile/stop` `{"id": ID}` | Dừng lần chạy tại điểm an toàn và giữ các phép đo của nó |

[PROFILE.md](PROFILE.md) giải thích các con số.

<a id="errors"></a>

## Lỗi

Phản hồi lỗi là JSON với một trường, và `install` trong trường hợp SheetSage2:

```json
{"error": "caption is required"}
```

| Mã trạng thái | Khi nào |
| --- | --- |
| 400 | Yêu cầu sai, hoặc bài hát được đặt tên trong `POST` không tồn tại |
| 403 | `Host` không phải tên loopback, hoặc `POST` đến từ trang của trang khác (xem [Cơ bản](#basics)) |
| 404 | Bài hát được đặt tên trong `GET` không tồn tại (`{"error": "unknown session or range"}`), hoặc đường dẫn không phải một phần của API (một trang HTML) |
| 409 | SheetSage2 cần thiết và chưa được cài đặt |
| 502 | Một tiến trình mô hình thất bại trong lúc xử lý yêu cầu |
| 503 | Các mô hình vẫn đang nạp, hoặc tiến trình của chúng đã mất |

ID bài hát là 32 ký tự thập lục phân. API nhận ID đầy đủ; các dạng ngắn lệnh chấp nhận được lệnh phân giải.
