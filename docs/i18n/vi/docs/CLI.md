<a id="the-acemusic-command"></a>

# Lệnh `acemusic`

[English](../../../CLI.md) · [简体中文](../../zh/docs/CLI.md) · [日本語](../../ja/docs/CLI.md) · [한국어](../../ko/docs/CLI.md) · Tiếng Việt

`acemusic` tạo bài hát từ một terminal. Nó nói chuyện với một dịch vụ trên máy tính này giữ các mô hình trong bộ nhớ, và tự khởi động dịch vụ đó khi nó chưa chạy. Cùng một dịch vụ phục vụ [trang web và ứng dụng máy tính để bàn](APP.md) cùng [HTTP API](API.md), nên một bài hát tạo ở nơi này sẽ hiện ở các nơi còn lại.

Hướng dẫn này đi qua các lệnh theo công việc. Mọi tùy chọn của mọi lệnh nằm trong [tài liệu tham chiếu được tạo tự động](../skills/acemusic/references/cli.md), vốn là đầu ra của `--help`.

- [Trước bài hát đầu tiên](#before-the-first-song)
- [Tạo một bài hát](#make-a-song)
- [Lời bài hát, độ dài và seed](#lyrics-length-and-seed)
- [Chỉnh sửa kế hoạch](#edit-the-plan)
- [Ví dụ và prompt đã lưu](#examples-and-saved-prompts)
- [Thư viện](#the-library)
- [Lưu âm thanh](#save-audio)
- [Nhạc phổ](#scores)
- [Tạm dừng, tiếp tục, dừng, tạo lại](#pause-continue-stop-regenerate)
- [Bản cover](#covers)
- [Stem](#stems)
- [Hình ảnh bìa](#artwork)
- [Video âm nhạc](#music-videos)
- [Dịch vụ](#the-service)
- [Mô hình và máy tính này](#models-and-this-computer)
- [Đo tốc độ](#measure-speed)
- [Script và agent](#scripts-and-agents)
- [Không dùng dịch vụ](#without-the-service)
- [Biến môi trường](#environment-variables)
- [Khi có sự cố](#when-something-fails)

<a id="before-the-first-song"></a>

## Trước bài hát đầu tiên

Trình cài đặt một dòng trong [INSTALL.md](INSTALL.md) cài đặt chương trình, chuẩn bị môi trường Python của nó và tải xuống các mô hình. Làm bằng tay thì đó là ba lệnh:

```sh
acemusic setup       # the Python environment; loads no model
acemusic download    # the model files this computer loads
acemusic run "Warm jazz piano" -o piano.flac
```

`acemusic --help` liệt kê các lệnh và `acemusic COMMAND --help` liệt kê các tùy chọn của một lệnh. `acemusic --version` in phiên bản.

<a id="make-a-song"></a>

## Tạo một bài hát

```sh
acemusic run "warm indie folk, fingerpicked guitar, soft female vocal" -o folk.flac
```

Mô tả nói bài hát nên nghe như thế nào: phong cách, nhạc cụ, tâm trạng, giọng hát, nhịp độ. Lần `run` đầu tiên khởi động dịch vụ và chờ trong khi các mô hình nạp; các lần sau bắt đầu ngay.

Trong khi nó làm việc, terminal hiển thị kế hoạch mô hình đã viết (caption, nhịp độ, giọng, số chỉ nhịp, độ dài, ngôn ngữ), một thanh tiến trình của số giây đã tạo so với số giây đã lên kế hoạch, và thời gian mỗi giai đoạn mất. Khi bài hát hoàn thành, nó được lưu vào tệp đưa bằng `-o`, và lệnh in đường dẫn.

| Âm thanh đi đâu | Lệnh |
| --- | --- |
| Một tệp | `acemusic run "…" -o song.flac` |
| Một định dạng khác | `-o song.mp3`, `-o song.wav`, `-o song.m4a` (AAC), `-o song.opus`, `-o song.ogg` (Vorbis), hoặc `--format mp3` |
| Một pipe hoặc chuyển hướng | `acemusic run "…" > song.flac`, hoặc `-o -` |
| Thư mục hiện tại | trên terminal, `run` không có `-o` lưu bài hát dưới dạng tệp FLAC đặt tên theo tiêu đề của nó |

Mỗi bài hát cũng được giữ trong thư viện. Âm thanh được viết khi bài hát hoàn thành. Để nghe trong khi nó đang được tạo, hãy mở trang web (`acemusic ps` in địa chỉ của nó) và nhấn phát.

Ctrl-C trong lúc `run` dừng bài hát đó và để dịch vụ tiếp tục chạy. Phần đã tạo đến lúc đó vẫn ở trong thư viện.

<a id="lyrics-length-and-seed"></a>

## Lời bài hát, độ dài và seed

```sh
acemusic run "synth pop, bright female vocal, 118 BPM" \
  --lyrics-file lyrics.txt --duration 150 --seed 42 -o pop.flac
```

| Tùy chọn | Ý nghĩa |
| --- | --- |
| `--lyrics TEXT` | Lời bài hát đưa trên dòng lệnh |
| `--lyrics-file FILE` | Lời bài hát từ một tệp UTF-8; `-` đọc chúng từ đầu vào chuẩn, nên `cat lyrics.txt \| acemusic run "…" --lyrics-file -` dùng được |
| `--duration SECONDS` | Độ dài mục tiêu, tối đa 600. Không có nó thì mô hình quyết định. Một bài hát có thể kết thúc trước mục tiêu; kết quả báo độ dài thật. |
| `--seed N` | Seed lấy mẫu. Cùng một seed chỉ cho cùng một bài hát với cùng mô hình, backend, độ chính xác và mức đồng thời. |
| `--whole-song` | Render âm thanh một lần sau tất cả các token âm nhạc, thay vì theo các cửa sổ khi chúng đến |
| `--no-think` | ACE-Step 1.5: mô hình ngôn ngữ chỉ viết kế hoạch, và DiT tạo bài hát từ đó mà không có token âm nhạc |
| `--concurrency N` | 1 đến 4. Cho phép dịch vụ tạo bài hát này cùng với các bài hát khác trong hàng đợi yêu cầu cùng một số. Nó không tạo N bài hát. |

Lời bài hát dùng các thẻ đoạn trên dòng riêng của chúng. Bỏ lời bài hát để có một bài không lời.

```text
[Verse]
Morning light on the kitchen floor
Coffee steam and an open door

[Chorus]
Stay a little longer
```

<a id="edit-the-plan"></a>

## Chỉnh sửa kế hoạch

Trước bất kỳ phần nhạc nào, mô hình viết một kế hoạch: mô tả, nhịp độ, giọng, số chỉ nhịp, độ dài và ngôn ngữ. Các token âm nhạc và DiT bám theo kế hoạch, nên chỉnh sửa nó thay đổi bài hát mà không thay đổi prompt của bạn.

```sh
acemusic plan "warm R&B, female vocal" --lyrics-file words.txt --seed 42 -o song.plan.yaml
# edit song.plan.yaml, then
acemusic run "warm R&B, female vocal" --lyrics-file words.txt --seed 42 --plan song.plan.yaml -o song.flac
```

| Tùy chọn | Ý nghĩa |
| --- | --- |
| `acemusic plan … -o FILE` | Chỉ viết kế hoạch, mỗi dòng một `field: value`. Nó vẫn thêm một mục thư viện không có âm thanh. Với `--score` hoặc `--cover`, nó cũng đọc nhạc phổ đó. |
| `acemusic plan --from ID` | Viết kế hoạch của một bài hát đã tạo; không tạo gì |
| `--plan FILE` | Cố định các trường của tệp. Xóa một dòng để mô hình chọn trường đó; các dòng bắt đầu bằng `#` là bình luận. `--duration` đưa kèm sẽ thắng độ dài trong tệp. |
| `--plan-caption TEXT`, `--plan-caption-file FILE` | Chỉ thay thế mô tả của kế hoạch. Không thể kết hợp với `--plan`, vốn mang mô tả riêng của nó. |
| `--plan-caption-prompt` | Sau kế hoạch, các giai đoạn nhạc phổ và nhạc cũng đọc mô tả đã chỉnh sửa thay cho mô tả bạn đưa cho `run`. Tắt theo mặc định. |

Các trường là `bpm`, `caption`, `duration`, `keyscale` (như `B♭ minor` hay `F# major`), `language` (một mã như `en`) và `timesignature` (số phách mỗi ô nhịp, như `4`). Một mô tả dài có thể lấn át nhịp độ, giọng và độ dài trong đầu vào văn bản 512 token của DiT; hãy giữ nó trong vài câu.

<a id="examples-and-saved-prompts"></a>

## Ví dụ và prompt đã lưu

Chương trình mang 200 prompt ví dụ bằng 30 ngôn ngữ, cộng thêm các bài không lời. Chúng dùng được mà không cần dịch vụ.

```sh
acemusic examples                               # all of them
acemusic examples --language en --style jazz    # filter
acemusic run --example 009 -o duet.flac         # make that one
```

```text
ID    LANGUAGE   STYLE   DESCRIPTION
009   en         Jazz    Jazz with Rock Elements singing a Duet (male + female); …
```

`--language` nhận một mã ngôn ngữ hoặc `instrumental`; `--style` khớp một phần của tên phong cách.

Hãy giữ mô tả và lời bài hát của riêng bạn dưới dạng một prompt. Các prompt đã lưu được chia sẻ với trang web.

```sh
acemusic prompt save "Warm jazz piano" --name "Evening piano" --language instrumental --style jazz
acemusic examples --mine                        # saved prompts; their IDs begin with m
acemusic run --example m66160a -o evening.flac
acemusic prompt rm m66160a
```

Xóa một prompt không xóa các bài hát tạo từ nó.

<a id="the-library"></a>

## Thư viện

Mỗi bài hát được giữ trong thư viện, cùng mô tả, lời bài hát, kế hoạch, seed và nhạc phổ của nó.

```sh
acemusic list                 # the 20 newest songs
acemusic list --limit 0       # all of them
acemusic show 71e7e6b0        # one song's details
```

```text
ID         TITLE           LENGTH   STATUS     MODIFIED
71e7e6b0   Evening piano   0:30     complete   2026-12-02 18:56
```

Một bài hát được gọi tên bằng ID của nó, bằng phần đầu ID của nó như `list` hiển thị, hoặc bằng tiêu đề chính xác của nó. Tiêu đề có thể lặp lại, nên script nên dùng ID.

| Lệnh | Nó làm gì |
| --- | --- |
| `acemusic show SONG` | Tiêu đề, trạng thái, kế hoạch, mô tả và lời bài hát |
| `acemusic show SONG --lyrics` | Chỉ lời bài hát; `--caption` chỉ mô tả, `--score` chỉ nhạc phổ |
| `acemusic edit SONG --title "New title"` | Đổi tên một bài hát |
| `acemusic upload FILE` | Thêm một tệp âm thanh vào thư viện. Tiêu đề, mô tả và lời bài hát đến từ các thẻ của tệp. Tối đa 300 MB. |
| `acemusic edit SONG --description "…" --lyrics-file lyrics.txt` | Thay đổi mô tả và lời bài hát của một bài hát đã tải lên |

<a id="save-audio"></a>

## Lưu âm thanh

```sh
acemusic export 71e7e6b0 -o song.mp3
acemusic export 71e7e6b0 --format wav > song.wav
```

`export` lưu một bài hát từ thư viện dưới dạng FLAC, MP3, WAV, AAC (`.m4a`), Opus hoặc Ogg Vorbis (`.ogg`): stereo 48 kHz, độ lớn âm thanh được khớp tới −16 LUFS. Định dạng bám theo phần mở rộng của tệp trừ khi `--format` nêu một định dạng. AAC cần FFmpeg, trừ trên Mac. Một bài hát đã dừng cũng có thể được xuất; tệp chứa phần đã tạo.

<a id="scores"></a>

## Nhạc phổ

Với `--abc`, mô hình viết một nhạc phổ theo [ký hiệu ABC](https://abcnotation.com/) trước phần nhạc rồi bám theo nó.

```sh
acemusic run "acoustic guitar ballad" --abc -o song.flac     # writes song.flac and song.abc
acemusic score 71e7e6b0                                      # print a saved song's score
acemusic score 71e7e6b0 -o song.mid                          # save it as MIDI
```

| Tùy chọn trên `run`, `resume`, `retake`, `export` | Ý nghĩa |
| --- | --- |
| `--score-format abc\|midi\|musicxml` | Định dạng của nhạc phổ lưu bên cạnh âm thanh; ABC theo mặc định |
| `--score-output FILE` | Nơi lưu nhạc phổ; định dạng bám theo phần mở rộng (`.abc`, `.mid`, `.midi`, `.xml`, `.musicxml`) |

Một bài hát không có nhạc phổ sẽ không có tệp nhạc phổ. `acemusic score SONG` trên một bài hát như vậy sẽ chép nhạc nó, việc này cần [SheetSage2](COVER.md).

ABC không cần công cụ bổ sung. MIDI dùng `abc2midi` và MusicXML dùng `abc2xml`; hãy tự cài đặt chúng và, khi chúng không nằm trên `PATH`, nêu tên chúng bằng `ACEMUSIC_ABC2MIDI` và `ACEMUSIC_ABC2XML`. Chi tiết nằm trong [Xuất nhạc phổ](../skills/acemusic/references/workflows.md#score-exports).

Để tạo một bài hát bám theo nhạc phổ bạn đã có, hãy đưa tệp và một độ dài:

```sh
acemusic run "string quartet, warm hall" --score melody.abc --duration 120 -o quartet.flac
```

<a id="pause-continue-stop-regenerate"></a>

## Tạm dừng, tiếp tục, dừng, tạo lại

`run` giữ terminal của nó cho đến khi bài hát hoàn thành. Các lệnh này dành cho một terminal thứ hai hoặc một script.

```sh
acemusic ps                         # what is being generated
acemusic pause 71e7e6b0             # pause it; the waiting run exits with status 1
acemusic resume 71e7e6b0 -o song.flac
acemusic stop 71e7e6b0              # end it and keep what was generated
```

Không có bài hát nào, `pause`, `stop` và `resume` tác động lên bài hát đang được tạo. `pause` và `stop` giữ các mô hình đã nạp và không bao giờ khởi động một dịch vụ chưa chạy. `stop` kết thúc một bài hát; để tắt dịch vụ, hãy dùng `acemusic service stop`.

`retake` giữ phần đầu của một bài hát và viết lại phần còn lại, dưới dạng một bài hát mới. Bản gốc vẫn còn.

```sh
acemusic retake 71e7e6b0 --at 30 --seed 43 -o variation.flac
```

Điểm cắt được làm tròn xuống thành một token âm nhạc nguyên, 80 ms: `--at 5` cắt ở 4,96 giây.

`retake --lyrics-file` và `--description` thay đổi văn bản cho phần được viết lại.

`replace` viết lại một phần của một bài hát đã hoàn thành và giữ phần còn lại, cũng dưới dạng một bài hát mới:

```sh
acemusic replace 71e7e6b0 --from 28.5 --to 33 --lyrics-file changed.txt -o new-line.flac
acemusic replace 71e7e6b0 --from 46 --to 46 --length 8 -o with-a-break.flac
acemusic replace 71e7e6b0 --from 30 --to 46 --length 0 -o shorter.flac
```

Lệnh đầu tiên thay thế 4,5 giây, lệnh thứ hai chèn 8 giây và lệnh thứ ba cắt bỏ 16 giây. Lưu ý:

- Để thay đổi lời, hãy đưa lời bài hát của toàn bộ bài hát với dòng đó đã thay đổi, và bắt đầu đoạn ở nơi dòng bắt đầu. Một đoạn bắt đầu trong một đoạn nghỉ nhạc không lời có thể vẫn là nhạc không lời.
- Thời gian được làm tròn tới 80 ms. Tối đa 0,64 giây bên cạnh mỗi điểm nối được render lại để hòa trộn các phần. Mọi âm thanh khác là của bản gốc, từng mẫu một.
- Mô hình đọc phần nhạc và lời tiếp theo sau đoạn khi nó biết chúng bắt đầu bằng dòng nào. Nó lấy dòng sau lời bạn đã thay đổi, trừ khi chúng bắt đầu một phiên khúc: ở đó lời mới thường bị bỏ sót khi mô hình đã đọc trước. `--next-line` đưa một dòng khác, dưới dạng số dòng trong lời bài hát, và 0 tắt điều này. Không có dòng nào, phần mới có thể chạy trước vào lời tiếp theo, thường nhất là trên các bài hát đã tải lên.
- Một đoạn không thể bắt đầu ở 0, vì mô hình cần nhạc để tiếp tục từ đó. Chỉ cắt phần đầu mới dùng được ở đó.
- Lời bài hát mới hoặc một mô tả mới bỏ nhạc phổ khỏi bài hát mới, vì nó chứa lời và mô tả cũ.
- Nó cần backend âm thanh PyTorch hoặc MLX. Một bài hát đã tải lên phải được [mã hóa](COVER.md#continue-or-re-render-an-uploaded-song) trước.

`rerender` tạo lại toàn bộ âm thanh từ cùng các token âm nhạc. `--strength` dưới 1 bắt đầu từ latent của chính bài hát, nên các giá trị thấp hơn ở gần nó hơn:

```sh
acemusic rerender 71e7e6b0 --strength 0.3 -o close.flac
```

Trên RTX 3090, thay thế 15 giây của một bài hát 90 giây mất 5,2 giây khi các mô hình đã nạp.

<a id="covers"></a>

## Bản cover

Một bản cover giữ giai điệu và hợp âm của một bài hát và viết một bản phối mới từ mô tả của bạn. Giai điệu đến từ nhạc phổ của bài hát; đối với một bài hát đã tải lên, SheetSage2 chép nhạc nó trước.

```sh
acemusic sheetsage2                                   # is SheetSage2 set up?
acemusic sheetsage2 /path/to/sheetsage2-folder        # check a folder and remember it
acemusic run "jazz trio, brushed drums, gentle vocal" --cover original.flac -o cover.flac
acemusic run "8-bit chiptune" --cover 71e7e6b0 -o chip.flac
```

`--cover` nhận một tệp âm thanh hoặc một bài hát trong thư viện. Bản cover có độ dài của bản gốc và, trừ khi bạn đưa lời bài hát, lời bài hát của nó. Việc cài đặt SheetSage2 được mô tả trong [COVER.md](COVER.md).

<a id="remixes"></a>

## Remix

`remix` tạo lại một bài hát theo một phong cách khác. Nó giữ lời và nhạc phổ, vốn là giai điệu và hợp âm, và viết mọi thứ khác từ mô tả của bạn:

```sh
acemusic remix 71e7e6b0 "Liquid drum and bass, chopped breakbeats, deep reese bass, no guitars" --bpm 174 -o dnb.flac
acemusic remix 71e7e6b0 "Deep house, warm pads, four on the floor kick" --bpm 124 --melody-only -o house.flac
```

- `--bpm` đặt một nhịp độ mới. Giai điệu giữ nhịp gần nhất, nên một bài hát ở 74 BPM trở thành drum and bass ở 174 với một giai điệu hát ở 87, không phải ở hơn gấp đôi tốc độ của nó. Độ dài thay đổi theo nhịp độ.
- `--speed` làm bài hát nhanh hơn bấy nhiêu lần so với hiện tại, 0,5 đến 2, thay cho `--bpm`. `--speed 1.2` nhanh hơn 20%.
- `--melody-only` bỏ hợp âm, nên mô hình có thể chọn hợp âm của riêng nó. Kết quả đi xa hơn khỏi bản gốc.
- `--instrumental` tạo một phiên bản không hát: một nhạc cụ chơi giai điệu đã hát.
- Mô tả được dùng nguyên văn từng chữ. Hãy nêu tên trống, bass và các nhạc cụ chính, và điều nên biến mất. Một phong cách ra tốt đến đâu phụ thuộc vào việc mô hình biết nó tốt đến đâu.
- `--lyrics-file` đưa cho bản remix lời khác. Một bài hát đã tải lên không có lời bài hát cho đến khi bạn thêm chúng, ở đây hoặc bằng `acemusic edit`, và không có chúng thì bản remix được tạo không lời.
- Một bài hát không có nhạc phổ cần SheetSage2, như bản cover. Remix cần Flash.

Trên RTX 3090, các bản remix của bài hát 60 giây mất 14 đến 22 giây khi các mô hình đã nạp.

Để giữ phong cách và chỉ biến đổi âm thanh, hãy dùng `rerender --strength`.

<a id="voice-and-style-references"></a>

## Tham chiếu giọng hát và phong cách

Một bài hát mới có thể lấy ca sĩ của nó từ một bài hát và phong cách của nó từ một bài hát khác. Cả hai đều nhận một bài hát trong thư viện hoặc một tệp âm thanh, và cần Flash với âm thanh PyTorch hoặc MLX cùng [bộ mã hóa âm thanh](COVER.md#continue-or-re-render-an-uploaded-song).

```sh
acemusic run "Synthwave, gated drums, clear male vocal" --lyrics-file words.txt --voice 71e7e6b0 -o same-singer.flac
acemusic run "Mid-tempo indie pop" --lyrics-file words.txt --style mix.flac --style-as both -o same-style.flac
acemusic remix 71e7e6b0 "Synthwave, retro analog synths" --style 0c425714 -o styled.flac
acemusic reference 71e7e6b0 --as voice --start 48           # choose another passage
```

`--voice` dùng tối đa 20 giây giọng hát của bài hát. Mô hình ngôn ngữ và DiT tiếp tục từ đó, nên bài hát mới được hát bằng một giọng tương tự, và chính đoạn clip bị cắt bỏ trước khi bài hát bắt đầu. Không có chuyển đổi giọng nào liên quan.

- Giọng hát được tách bằng một mô hình audio.cpp trước, và lời của nó được đọc bằng một bộ nhận dạng audio.cpp. [Tách stem](AUDIOCPP.md#stem-separation) mô tả cả hai. Kết quả được giữ lại, nên việc này xảy ra một lần cho mỗi bài hát. Không có bộ nhận dạng, hãy đưa lời của đoạn bằng `acemusic reference SONG --as voice --lyrics "..."`.
- Lời phải khớp với đoạn clip. Với lời sai hoặc thiếu, mô hình hát lời của đoạn clip thay vì lời của bạn.
- Bài hát mới cần lời bài hát. Nó không thể bám theo một nhạc phổ đã đưa, nên `--voice` không dùng được với `--score` hoặc `--cover`, và bài hát hoàn thành không có nhạc phổ.
- Sự khớp là một sự giống, không phải bản sao, và nó thay đổi theo seed. Hãy thử một seed khác khi giọng hát hoặc lời không đúng.

`--style` dùng 20 giây lớn nhất của toàn bộ bản mix. `--style-as` đặt cách mô hình ngôn ngữ nhận nó: `slot` đặt nó vào ô tham chiếu của prompt (mặc định), `turn` vào một lượt trò chuyện trước đó, và `both` làm cả hai. Với `both`, mô hình bỏ sót lời bài hát mới thường xuyên hơn. Mô tả vẫn quan trọng, nên hãy mô tả cùng phong cách.

`acemusic reference` chuẩn bị một đoạn clip mà không tạo bài hát. `--start` chọn nơi nó bắt đầu. Một bài hát tạo bằng một trong hai tham chiếu được render toàn bộ, nên nó không phát trong khi đang được tạo.

<a id="stems"></a>

## Stem

`separate` tách một bài hát trong thư viện thành các stem bằng một mô hình tách audio.cpp và giữ chúng cùng bài hát. [Tách stem](AUDIOCPP.md#stem-separation) liệt kê các mô hình và cách cài đặt chúng.

```sh
acemusic separate 71e7e6b0 --list                     # installed separation models and their licenses
acemusic separate 71e7e6b0 -o stems/                  # separate, then save stems/<song>-vocals.flac and the rest
acemusic separate 71e7e6b0 --model bs-roformer-sw --again
```

Với một mô hình đã cài đặt, `--model` không cần thiết. Một bài hát đã tách trước đó trả về các stem của nó ngay; `--again`, hoặc một `--model` khác, tách nó lại. `--cancel` dừng một lần tách đang chạy, và các stem trước đó vẫn còn. `--json` in các stem, các đoạn và thời gian nó mất. [Studio](APP.md#the-studio) của trang web mở cùng các stem đó.

<a id="artwork"></a>

## Hình ảnh bìa

`picture` vẽ hình ảnh bìa cho một bài hát trong thư viện bằng một mô hình hình ảnh trên máy tính này và giữ các hình cùng bài hát. [Hình ảnh bìa](APP.md#artwork) mô tả các mô hình và điều chúng cần.

```sh
acemusic picture --list                                # image models, their licenses and the styles
acemusic picture --install flux2-klein                 # download a model and the engine
acemusic picture --engines                             # installed and newest sd.cpp versions
acemusic picture --engine master-1288-addada6          # switch, installing it if needed
acemusic picture 71e7e6b0 -o covers/ --use             # draw four, save them, use the first as the cover
acemusic picture 71e7e6b0 --style oil --scene "a red boat in fog" --count 2
acemusic picture --install fastwan-5b                  # download a video model
acemusic picture 71e7e6b0 --video --count 4            # make four video clips
```

Không có `--style` và `--scene`, cả hai được chọn từ bài hát. `--shape wide` và `--shape tall` tạo hình cho một video âm nhạc. `--video` tạo [đoạn clip video](APP.md#video-clips-made-by-a-model) bằng một mô hình video thay vào đó, rộng trừ khi bạn nói khác; `--from NAME` làm các hình của bài hát chuyển động. Với `--model`, một [mô hình trực tuyến](APP.md#video-models-of-an-online-service) như `seedance-26-flash` tạo chúng, một khi khóa của nhà cung cấp được nhập trong **Cài đặt** › **Nhà cung cấp** hoặc đặt ở nơi dịch vụ khởi động, và tính phí vào tài khoản của bạn; `--seconds` đặt độ dài của một đoạn clip và `--last NAME` hình nó kết thúc bằng. Một đoạn clip mô tả bằng `--scene` và không có `--style` được tạo chỉ từ lời của bạn. Một hình chờ trong khi một bài hát được tạo. `--cancel` dừng vẽ. `--json` in cảnh, seed và tệp của mỗi hình.

<a id="music-videos"></a>

## Video âm nhạc

`video` tạo một video âm nhạc của một bài hát đã hoàn thành, vẽ từ âm thanh của nó, như trên trang web. [Video âm nhạc](APP.md#music-videos) mô tả các chủ đề.

```sh
acemusic video --list                                  # the themes
acemusic video 71e7e6b0 -o song.mp4                    # the whole song, 1080p
acemusic video 71e7e6b0 --themes aurora,rhythm --ratio 9:16 --length 30
acemusic video 71e7e6b0 --clips                        # filled with the song's video clips
```

Không có `--themes`, nó dùng các đoạn cắt bạn đã tạo trên trang web, hoặc chọn các chủ đề. Chrome, Edge, Chromium hoặc Brave vẽ video mà không có cửa sổ; khi không trình duyệt nào trong số đó được cài đặt, trình duyệt thường dùng của bạn mở ra và phải ở trạng thái mở cho đến khi video xong.

<a id="the-service"></a>

## Dịch vụ

Một dịch vụ giữ các mô hình cho lệnh, trang web và ứng dụng máy tính để bàn. Một lệnh cần nó sẽ khởi động nó trong nền.

```sh
acemusic ps                 # is it running, and what is it doing?
acemusic service start      # start it now and wait until the models are ready
acemusic service stop       # shut it down and free the models' memory
acemusic serve              # run it in this terminal; Ctrl-C shuts it down
```

```text
HOST                     STATE   LANGUAGE MODEL   AUDIO     SHEETSAGE2      NOW
http://127.0.0.1:23765   ready   mlx              mlx gpu   not installed   idle
```

`ps` chỉ nhìn; nó không bao giờ khởi động dịch vụ. `STATE` là `warming` trong khi các mô hình nạp, `ready`, hoặc `failed`.

Có bốn cách dừng dịch vụ, và mỗi cách giải phóng bộ nhớ của các mô hình:

| Từ đâu | Cách nào |
| --- | --- |
| Một terminal | `acemusic service stop` |
| Terminal chạy `acemusic serve` | Ctrl-C |
| Trang web | **Cài đặt**, rồi **Dừng dịch vụ** |
| Ứng dụng máy tính để bàn | **Thoát hoàn toàn** trong menu của biểu tượng của nó trên thanh menu hoặc khay hệ thống, hoặc nhấp chuột phải vào thú cưng máy tính để bàn |

Nếu dịch vụ bị kết thúc từ bên ngoài (tiến trình bị giết, hoặc máy tính tắt), các tiến trình mô hình của nó kết thúc cùng nó.

Dịch vụ chỉ lắng nghe trên máy tính này, tại `http://127.0.0.1:23765`. Khi một chương trình khác giữ cổng đó, nó lấy cổng trống tiếp theo lên tới 23784, và các lệnh tự tìm thấy nó. `--port` nêu một cổng; các lệnh sau đó khi ấy cần `ACEMUSIC_HOST`:

```sh
acemusic service start --port 8776
ACEMUSIC_HOST=http://127.0.0.1:8776 acemusic ps
```

`service start` và `serve` nhận các tùy chọn chọn mô hình và cách chúng chạy: `--models DIR`, `--out DIR` (nơi bài hát được giữ), `--backend`, `--lm-backend`, `--bits`, `--precision`, `--staged` và hơn nữa. Chúng áp dụng cho lần khởi động đó và không được lưu. Một dịch vụ đã đang chạy giữ các tùy chọn nó đã khởi động cùng; hãy dừng nó trước để thay đổi chúng. [Hướng dẫn dịch vụ](../skills/acemusic/references/service.md) giải thích mỗi tùy chọn, các backend và các tệp dịch vụ viết.

Một dịch vụ khởi động trong nền ghi nhật ký vào `~/.config/acemusic/service.log`.

<a id="models-and-this-computer"></a>

## Mô hình và máy tính này

```sh
acemusic hardware             # the GPU and the configuration chosen for it
acemusic download --dry-run   # what would be downloaded, and how much is missing
acemusic download             # download it
```

```text
System    macos aarch64
Memory    48 GiB
GPU 0     Apple M5 Max · 48.0 GiB unified memory

Recommended (Apple Max and Ultra class)
  Language model   4-bit unless --bits or the page asks for another
  Generation       streamed
```

| Tùy chọn trên `download` | Ý nghĩa |
| --- | --- |
| `--models DIR` | Thư mục để tải xuống vào; nó được nhớ là thư mục mô hình |
| `--source huggingface\|modelscope\|auto` | Tải xuống từ đâu. `auto` lấy [nguồn trả lời tốt nhất](INSTALL.md#download-sources), Hugging Face trước. |
| `--precision bf16\|int8\|int4\|fp8\|mxfp8` | Một độ chính xác mô hình ngôn ngữ khác với độ chính xác đã chọn cho GPU này |
| `--model flash\|ace-step-1.5\|yue2\|ace-step-1.0` | Mô hình âm nhạc để tải xuống; `flash` trừ khi được đưa |
| `--sheetsage2` | Cũng tải xuống SheetSage2 và MERT cho [bản cover](COVER.md) (giấy phép phi thương mại) |
| `--dry-run` | Hiển thị điều sẽ được tải xuống và dừng |

Một lần tải xuống bị gián đoạn tiếp tục ở nơi nó đã dừng khi lệnh được chạy lại.

`acemusic setup` chuẩn bị môi trường Python các mô hình chạy trong đó. `--with-drafter` cũng chuẩn bị mô hình nháp tăng tốc mô hình ngôn ngữ trên GPU NVIDIA. Các nhà phát triển quản lý môi trường riêng của họ đặt `ACEMUSIC_PYTHON` thành trình thông dịch của nó thay vào đó.

`acemusic update` hỏi GitHub xem một bản phát hành mới hơn có được xuất bản không và in cách cài đặt nó. Nó không tự cài đặt gì.

<a id="songs-made-online"></a>

### Bài hát tạo trực tuyến

```sh
export ACE_API_KEY=…
acemusic service start --model acemusic-api --api-model acemusic1.1-preview
acemusic run "Upbeat synth pop, bright female vocal, 120 BPM" --lyrics-file words.txt -o song.flac
```

[ACE Music API](APP.md#songs-made-online) tạo các bài hát và tính phí mỗi bài vào khóa của bạn. Không có gì được tải xuống. `--api-model` là `acemusic1.0` (mặc định) hoặc `acemusic1.1-preview`; chỉ mô hình thứ hai bám theo `--score` và `--cover`. Một khóa nhập trong **Cài đặt** › **Nhà cung cấp** được dùng trước `ACE_API_KEY`. `--duration` nhận 30 đến 360 giây. Hãy viết nhịp độ, giọng và số chỉ nhịp trong mô tả. `pause` và `resume` không bao giờ đặt một bài hát hai lần. Một bài hát bạn `stop` vẫn bị tính phí.

<a id="measure-speed"></a>

## Đo tốc độ

```sh
acemusic profile              # four fixed songs on this computer; asks before it starts
acemusic profile --yes -o report.md
acemusic profile --full       # also compare precisions, streaming and concurrency
acemusic profile --list       # saved reports
acemusic profile --show latest
```

Báo cáo đưa ra, cho mỗi bài hát, thời gian của mỗi giai đoạn, số token mỗi giây của mô hình ngôn ngữ, hệ số thời gian thực và đỉnh bộ nhớ. [PROFILE.md](PROFILE.md) giải thích cách đọc nó.

<a id="scripts-and-agents"></a>

## Script và agent

Mỗi lệnh client nhận `--json`, vốn in một kết quả JSON trên đầu ra chuẩn; tiến trình và lỗi đi tới lỗi chuẩn. `--quiet` ẩn tiến trình.

```sh
acemusic run "Acoustic folk, soft female vocal, 96 BPM" \
  --duration 120 --abc --seed 42 -o folk.flac --json --quiet > result.json
```

```json
{
  "id": "cccccccccccccccccccccccccccccccc",
  "title": "Morning light",
  "seconds": 30.0,
  "file": "/home/me/folk.flac",
  "format": "flac",
  "plan": {"bpm": 96, "keyscale": "C major", "timesignature": 4, "duration": 30},
  "seed": 42,
  "score_file": "/home/me/folk.abc",
  "score_format": "abc"
}
```

Hãy giữ `id` và dùng nó trong các lệnh sau. Lưu âm thanh bằng `-o` khi bạn đọc JSON, để cả hai không chia sẻ đầu ra chuẩn.

| Trạng thái thoát | Ý nghĩa |
| --- | --- |
| 0 | Lệnh thành công |
| 1 | Nó thất bại, hoặc bài hát nó chờ đã bị tạm dừng hoặc dừng |
| 2 | Các đối số sai |
| 130 | Bị ngắt bằng Ctrl-C |

Các hợp đồng đầu ra, đầy đủ, nằm trong [Quy trình làm việc CLI](../skills/acemusic/references/workflows.md). Kho mã cũng mang một [skill cho agent](../skills/acemusic/guide.md) dạy một agent viết mã các lệnh này.

Trong **Cài đặt** › **Trợ lý AI**, một cú nhấp đưa skill này cho ChatGPT, Claude, Cursor hoặc Gemini CLI. `acemusic mcp` phục vụ cùng các lệnh dưới dạng công cụ cho các trợ lý hỗ trợ MCP.

<a id="without-the-service"></a>

## Không dùng dịch vụ

`python -m acemusic.generate` tạo một bài hát trong một tiến trình, không có dịch vụ. Nó dành cho phát triển: các mô hình nạp cho bài hát đó và biến mất khi nó kết thúc. Nó nhận các tùy chọn backend của `acemusic serve`.

| Tùy chọn | Ý nghĩa |
| --- | --- |
| `--bits 4\|8\|16` | Độ chính xác mô hình ngôn ngữ |
| `--backend`, `--lm-backend` | Tự chọn backend |
| `--staged` | Chạy mô hình ngôn ngữ đến cuối trước khi các mô hình âm thanh bắt đầu |
| `--quiet` | Giữ nhật ký của các tiến trình mô hình trong thư mục `logs/` của bài hát thay vì cũng in chúng |

<a id="environment-variables"></a>

## Biến môi trường

| Biến | Ý nghĩa |
| --- | --- |
| `ACEMUSIC_HOST` | Địa chỉ của dịch vụ các lệnh nói chuyện với, ví dụ `http://127.0.0.1:8776` |
| `ACEMUSIC_PYTHON` | Trình thông dịch Python của môi trường mô hình riêng của bạn; bỏ qua môi trường được quản lý |
| `ACEMUSIC_RUNTIME_DIR` | Nơi môi trường Python được quản lý nằm |
| `ACEMUSIC_UV` | Chương trình `uv` mà `setup` dùng |
| `ACEMUSIC_MODEL_REPOSITORY` | Một kho mô hình khác cho `download` |
| `ACE_API_KEY` | Khóa cho [bài hát tạo trực tuyến](APP.md#songs-made-online), dùng khi không có khóa nào nhập trong Cài đặt; đọc khi dịch vụ khởi động |
| `HF_TOKEN`, `HF_ENDPOINT`, `MODELSCOPE_API_TOKEN`, `MODELSCOPE_DOMAIN` | Token truy cập và bản sao cho hai hub |
| `ACEMUSIC_ABC2MIDI`, `ACEMUSIC_ABC2XML` | Các bộ chuyển đổi nhạc phổ |
| `ACEMUSIC_AUDIOCPP_SERVER` | Đường dẫn tuyệt đối của chương trình máy chủ [audio.cpp](AUDIOCPP.md) riêng của bạn; dùng thay cho các phiên bản đã cài đặt |
| `ACEMUSIC_SD_CLI` | Đường dẫn của chương trình `sd-cli` riêng của bạn cho [hình ảnh bìa](SDCPP.md); dùng thay cho các phiên bản đã cài đặt |
| `ACEMUSIC_ALLOWED_HOSTS` | Tên máy chủ, cách nhau bằng dấu phẩy, mà dịch vụ cũng trả lời, cho một reverse proxy; đọc khi dịch vụ khởi động |
| `ACEMUSIC_AUDIO_IPC` | `file` truyền âm thanh giữa các tiến trình mô hình trong các tệp thay vì bộ nhớ chia sẻ; cho một máy tính nơi bộ nhớ chia sẻ gây rắc rối |
| `ACEMUSIC_LOG_LEVEL` | Mức độ các tiến trình mô hình ghi nhật ký: `DEBUG`, `INFO` (mặc định), `WARNING` hoặc `ERROR` |
| `ACEMUSIC_UPDATE_URL` | Địa chỉ của một bản kê cập nhật khác, cho một bản sao hoặc một thử nghiệm |
| `ACEMUSIC_INSTALL_DIR`, `ACEMUSIC_RELEASE_BASE_URL` | Cho các [script cài đặt](INSTALL.md): thư mục để cài đặt vào, và địa chỉ để tải xuống các tệp phát hành từ đó |
| `ACEMUSIC_LOW_VRAM`, `ACEMUSIC_SPLIT_VOCAB`, `ACEMUSIC_DECODER_HALF`, `ACEMUSIC_AUDIO_VRAM_GIB`, `ACEMUSIC_AUTO_CONFIG` | Các công tắc bộ nhớ của runtime NVIDIA; xem [hướng dẫn dịch vụ](../skills/acemusic/references/service.md#launch-configuration-chosen-for-the-gpu) |
| `NO_COLOR` | Bất kỳ giá trị nào cũng tắt màu |

Cài đặt được lưu trong `~/.config/acemusic/settings.json` (dưới `XDG_CONFIG_HOME` khi nó được đặt).

<a id="when-something-fails"></a>

## Khi có sự cố

| Điều bạn thấy | Điều cần làm |
| --- | --- |
| `acemusic: command not found` | Thư mục cài đặt, `~/.local/bin` theo mặc định, không nằm trên `PATH`. Hãy thêm nó, hoặc chạy chương trình bằng đường dẫn đầy đủ của nó. |
| `ps` nói dịch vụ không chạy | Bình thường trước bài hát đầu tiên. `acemusic service start` khởi động nó. |
| Trạng thái vẫn là `warming` | Các mô hình đang nạp. Nếu không có gì chuyển động, hãy đọc `~/.config/acemusic/service.log`. |
| Trạng thái là `failed` | `acemusic ps --json` nêu nguyên nhân dưới `failure`. Các cài đặt cần ít bộ nhớ hơn đã được thử. Hãy sửa nguyên nhân, rồi khởi động lại; `service.log` và nhật ký trong thư mục `logs/` của thư mục bài hát nói nhiều hơn. |
| Không tìm thấy các mô hình | `acemusic download`, hoặc `acemusic service start --models DIR` cho một thư mục bạn đã có |
| Một tiến trình bị giết vì bộ nhớ | Dừng các dịch vụ khác giữ mô hình, chọn một độ chính xác nhỏ hơn, hoặc khởi động với `--staged` |
| `score` hoặc `--cover` hỏi SheetSage2 | Cài đặt nó như trong [COVER.md](COVER.md) và kiểm tra bằng `acemusic sheetsage2` |
