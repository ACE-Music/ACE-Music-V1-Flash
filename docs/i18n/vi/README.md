<p align="center"><img src="../../images/flash-logo.jpg" alt="ACE Music v1 Flash" width="160"></p>
<h1 align="center">ACE Music V1 Flash</h1>
<h3 align="center">Loop Is All You Need for SOTA Music Generation</h3>
<p align="center">
    <a href="https://acemusic.ai"><img src="https://img.shields.io/badge/ACE%20Music-acemusic.ai-111111" alt="ACE Music"></a>
    <a href="https://arxiv.org/abs/2612.40640"><img src="https://img.shields.io/badge/arXiv-2612.40640-B31B1B?logo=arxiv&logoColor=white" alt="Bài báo"></a>
    <a href="https://huggingface.co/ACE-Music/ACE-Music-V1-Flash"><img src="https://img.shields.io/badge/Hugging%20Face-model-FFD21E?logo=huggingface&logoColor=black" alt="Hugging Face"></a>
    <a href="https://huggingface.co/spaces/ACE-Music/ACE-Music-V1-Flash"><img src="https://img.shields.io/badge/Hugging%20Face-Space-FFD21E?logo=huggingface&logoColor=black" alt="Hugging Face Space"></a>
    <a href="https://modelscope.cn/models/acemusic/ACE-Music-V1-Flash"><img src="https://img.shields.io/badge/ModelScope-model-624AFF?logo=modelscope&logoColor=white" alt="ModelScope"></a>
    <a href="https://acemusic.ai/acemusic-v1-flash/"><img src="https://img.shields.io/badge/Project-page-2EA44F" alt="Trang dự án"></a>
    <a href="https://ace-music.github.io/ACE-Music-V1-Flash/vi/"><img src="https://img.shields.io/badge/Docs-guide-EA580C" alt="Tài liệu"></a>
    <a href="https://discord.gg/PeWDxrkdj7"><img src="https://img.shields.io/badge/Discord-join-5865F2?logo=discord&logoColor=white" alt="Discord"></a>
</p>

[English](../../../README.md) · [简体中文](../zh/README.md) · [日本語](../ja/README.md) · [한국어](../ko/README.md) · Tiếng Việt

**ACE Music v1 Flash** là phiên bản của ACE Music v1 được huấn luyện riêng cho suy luận cục bộ; ACE Music v1 xếp hạng nhất trên [AA](https://artificialanalysis.ai/music/leaderboard/vocals). Flash kết hợp suy luận nhanh với điểm số cao nhất về chất lượng bài hát và mức độ tuân theo prompt trong số các mô hình trọng số mở mà chúng tôi đã so sánh trên [WSB](https://huggingface.co/datasets/m-a-p/WildSongBench) và [ASB](docs/RESULTS.md#ace-song-bench-asb). Nó được dựng trên [Qwen3.5 2B](https://huggingface.co/Qwen/Qwen3.5-2B-Base) được sửa thành một [**transformer dạng vòng lặp**](https://arxiv.org/abs/2610.23036), và nó phát trực tuyến trọn vẹn các bài hát trên máy của chính bạn nhanh hơn thời gian phát của chúng. Mã nguồn mở, miễn phí, ưu tiên chạy cục bộ. Nếu bạn không muốn cài đặt gì, hãy thử trực tuyến tại [acemusic.ai](https://acemusic.ai/acemusic-v1-flash/).

<p align="center">
  <a href="docs/MODELS.md"><b>Mô hình</b></a> ·
  <a href="#install"><b>Cài đặt</b></a> ·
  <a href="#evaluation"><b>Đánh giá</b></a> ·
  <a href="#architecture"><b>Kiến trúc</b></a> ·
  <a href="#docs"><b>Tài liệu</b></a>
</p>

<p align="center">
  <img src="../../images/overview.png" alt="Chỉ số tổng thể WildSongBench so với thời gian đến audio đầu tiên của mười một hệ thống: Flash nhanh nhất, và mọi hệ thống trừ Mureka 9 đều vừa chậm hơn vừa thấp hơn" width="56%">
  <a href="https://artificialanalysis.ai/music/leaderboard/vocals"><img src="../../images/aa-vocal-leaderboard.png" alt="Bảng xếp hạng giọng hát của Artificial Analysis, ngày 3 tháng 12 năm 2026: ACE Music v1 bản lưu trữ đứng đầu với Elo 1158" width="41%"></a>
</p>

<p align="center">
  <img src="../../images/app-page.webp" alt="Viết một mô tả và lời bài hát, nhấn Tạo, nghe trong lúc bài hát vẫn đang được làm và xem bản nhạc của nó" width="100%">
</p>

<p align="center">
  <a href="docs/APP.md#the-studio"><img src="../../images/editor-stems.jpg" alt="Trình chỉnh sửa với một bài hát được tách ra: hình ảnh của nó ở trên, các stem trên những rãnh riêng, và các nốt cùng lời của phần giọng hát ở dưới" width="32%"></a>
  <a href="docs/APP.md#spin-new-songs-one-after-another"><img src="../../images/spin.webp" alt="Spin: bắt đầu từ một đĩa, thêm City Pop và một cây saxophone, và bài hát tiếp theo sẽ nối theo" width="32%"></a>
  <a href="docs/APP.md#music-videos"><img src="../../images/music-video.webp" alt="Các cảnh từ một video âm nhạc, được vẽ từ chính bài hát" width="32%"></a>
</p>

<p align="center">📖 Thêm tính năng và hướng dẫn từng bước: <a href="https://ace-music.github.io/ACE-Music-V1-Flash/vi/"><b>trang tài liệu</b></a></p>

<a id="models"></a>

Ứng dụng desktop hỗ trợ [các mô hình audio cho bài hát, giọng nói và hiệu ứng âm thanh](docs/MODELS.md) trong một không gian làm việc.

<a id="what-flash-can-do"></a>

### Flash có thể làm gì

- 🎤 **Một bài hát trọn vẹn từ một prompt.** Tối đa 10 phút stereo 48 kHz, hát bằng 30 ngôn ngữ hoặc không lời, từ một mô tả và lời bài hát tùy chọn.
- ⚡ **Bạn nghe thấy nó trong lúc nó đang được viết.** Audio đầu tiên sau 4.4 s trên RTX 5090 và 10.7 s trên M5 Max; một bài hát dài 3 min 40 s hoàn thành trong 55 s.
- 💻 **Phần cứng của bạn là đủ.** Apple silicon, NVIDIA, AMD, Vulkan hoặc CPU, xuống tới GPU laptop 8 GB. Nếu không có, hãy tạo bài hát [trực tuyến bằng khóa API](docs/APP.md#songs-made-online).
- 🎼 **Bản nhạc là của bạn để chỉnh sửa.** Flash có thể viết giai điệu và hợp âm theo ký hiệu ABC trước, đi theo các thay đổi của bạn, và cover một bài hát bạn đưa cho nó. Di chuyển phần giọng hát theo một quãng tám hoặc chuyển toàn bộ bản nhạc sang giọng khác cho một giọng hát khác.
- 🎚️ **Stem, MIDI và giọng hát mới.** Tách bất kỳ bài hát nào, của bạn hay được tải lên, thành giọng hát, trống, bass và nhiều hơn nữa bằng các mô hình audio.cpp. Xem [hướng dẫn Studio](docs/APP.md#the-studio).
- 📻 **Spin.** Các bài hát mới nối tiếp nhau. Thay đổi thể loại, nhạc cụ, tâm trạng, giọng hát hoặc lời bài hát trong lúc bạn nghe. Xem [hướng dẫn Spin](docs/APP.md#spin-new-songs-one-after-another).
- 🖼️ **Ảnh bìa.** Vẽ bìa của một bài hát trên máy tính của bạn bằng một trong 39 mô hình ảnh. Xem [Ảnh bìa](docs/APP.md#artwork).
- 🎬 **Video âm nhạc.** 41 chủ đề được vẽ từ chính bài hát, hoặc các clip do một mô hình video trên máy tính của bạn hay một dịch vụ trực tuyến tạo ra, lưu dạng MP4 ở tỉ lệ 16:9, 9:16 hoặc 1:1. Xem [Video âm nhạc](docs/APP.md#music-videos).
- 🎞️ **Một trình chỉnh sửa cho mọi thứ.** Bài hát, stem, giọng nói, âm thanh, video, hình ảnh và văn bản trên bao nhiêu rãnh tùy nhu cầu của bạn, với các mô hình tạo clip ngay trên dòng thời gian, và các agent AI có thể cùng chỉnh sửa. Xem [Trình chỉnh sửa](docs/APP.md#the-editor).
- 🎛️ **Plan · JSON** Xem trước một kế hoạch của Flash trước khi tạo audio. Chỉnh sửa mô tả, ngôn ngữ, nhịp độ, giọng, nhịp và độ dài. Lưu các đầu vào dạng JSON để dùng lại sau.
- 🧰 **Một chương trình cho mọi用途.** `acemusic` là một ứng dụng desktop, một trang web, một dòng lệnh, một dịch vụ nền với HTTP API, và một skill cho agent.

<a id="install"></a>

## Cài đặt

**Tải ứng dụng.** [Bản phát hành mới nhất](https://github.com/ACE-Music/ACE-Music-V1-Flash/releases/latest) có các trình cài đặt: `.dmg` cho macOS, `.exe` cài đặt hoặc `.msi` cho Windows, `.deb`, `.rpm` hoặc `.AppImage` cho Linux. Lần khởi chạy đầu tiên chọn cấu hình cho GPU của bạn và tải xuống các mô hình. Tải trực tiếp phiên bản mới nhất: [macOS (Apple silicon)](https://github.com/ACE-Music/ACE-Music-V1-Flash/releases/latest/download/ACE-Music-macOS-arm64.dmg) · [Windows](https://github.com/ACE-Music/ACE-Music-V1-Flash/releases/latest/download/ACE-Music-Windows-x64-setup.exe) · [Linux AppImage](https://github.com/ACE-Music/ACE-Music-V1-Flash/releases/latest/download/ACE-Music-Linux-x86_64.AppImage). Sau đó ứng dụng tự cập nhật.

**Lần mở đầu tiên trên macOS**

1. Mở `.dmg`, kéo **ACE Music** vào **Applications**, rồi mở nó từ đó.
2. Nếu macOS không thể xác minh ứng dụng và bạn tin tưởng bản tải xuống, hãy vào **Cài đặt hệ thống → Quyền riêng tư & Bảo mật**, cuộn xuống và nhấp **Vẫn mở**. Trên macOS 14, bạn cũng có thể nhấp chuột phải vào **ACE Music** trong Finder và chọn **Mở**.

Nếu macOS nói ứng dụng bị **hỏng**, hãy xóa bản sao đó và tải lại từ bản phát hành chính thức ở trên. [Hướng dẫn của Apple](https://support.apple.com/vi-vn/102445)

**Hoặc cài từ terminal.** Một dòng lệnh cài đặt chương trình, môi trường Python của nó và các mô hình cho GPU của bạn:

```sh
curl -fsSL https://github.com/ACE-Music/ACE-Music-V1-Flash/releases/latest/download/install.sh | sh    # macOS (Apple silicon), Linux (x86-64)
```

```powershell
irm https://github.com/ACE-Music/ACE-Music-V1-Flash/releases/latest/download/install.ps1 | iex         # Windows
```

Sau đó tạo một bài hát từ một trong 200 ví dụ tích hợp (`acemusic examples` liệt kê chúng), hoặc từ mô tả của riêng bạn:

```sh
acemusic run --example 009 -o duet.flac
acemusic run "your description of the song" --lyrics-file lyrics.txt -o song.flac
```

Lần chạy đầu tiên khởi động một dịch vụ nền. Mở http://127.0.0.1:23765 để vào trang: nó phát bài hát khi bài hát đến, hiển thị bản nhạc của nó và giữ mọi phiên bản.

📖 **[Hướng dẫn cài đặt](docs/INSTALL.md)**: mỗi máy cần gì (khoảng 13 GB ổ đĩa, từ 8 GB bộ nhớ GPU), mọi backend và độ chính xác, và cài đặt từ mã nguồn.

Trong **Prompt**, lọc các ví dụ theo nguồn, ngôn ngữ hoặc phong cách. Chọn một ví dụ chỉ thay đổi mô tả và lời bài hát. Điều khiển âm lượng trong thanh phát điều chỉnh việc phát mà không thay đổi audio xuất ra.

<a id="evaluation"></a>

## Đánh giá

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../images/quality-dark.svg">
    <img src="../../images/quality-light.svg" alt="Trung bình SongBench trên WildSongBench cho mười mô hình trọng số mở: Flash cao nhất với 6.582, tiếp theo là YuE2 với 6.494" width="49%">
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../images/control-dark.svg">
    <img src="../../images/control-light.svg" alt="Mức độ tuân theo prompt Q3O trên WildSongBench cho mười mô hình trọng số mở: Flash cao nhất với 4.791, tiếp theo là YuE2 với 4.682" width="49%">
  </picture>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../images/speed-dark.svg">
  <img src="../../images/speed-light.svg" alt="Thời gian đến audio đầu tiên và hệ số thời gian thực trên mười một máy; mọi máy đều nhanh hơn thời gian thực" width="100%">
</picture>

- **Tổng thể.** Trên WildSongBench, Flash có audio đầu tiên nhanh nhất và chỉ số tổng thể cao nhất trong các mô hình trọng số mở: 83.28, là trung bình của các chỉ số chất lượng và mức độ khớp văn bản được tính như trong bài báo YuE2. Chỉ Mureka 9 đạt điểm cao hơn (83.94), và nó mất 16 s để bắt đầu. Các đầu vào nằm trong [Kết quả](docs/RESULTS.md#quality-and-speed-overview).
- **Chất lượng.** Trên WildSongBench, benchmark của bài báo YuE2, Flash có điểm SongBench cao nhất trong các mô hình trọng số mở: 6.582, vượt YuE2 ở mức 6.494.
- **Kiểm soát.** Flash cũng tuân theo prompt của nó sát nhất: 4.791 trên Q3O, nơi Qwen3-Omni đánh giá mỗi bài hát khớp với mô tả của nó đến mức nào. Không hệ thống nào trong các bảng của bài báo YuE2, dù là bản lưu trữ hay bản mở, đạt điểm cao hơn.
- **Tốc độ.** Mọi máy chúng tôi đo đều viết một bài hát nhanh hơn thời gian phát của nó, từ nhanh gấp 8 lần trên RTX 5090 đến gấp 1.2 lần trên một Radeon 16 GB.

[Kết quả](docs/RESULTS.md) có mọi bảng, bao gồm mọi hàng của bài báo YuE2. [Tái lập kết quả](docs/REPRODUCE.md) liệt kê các prompt, seed và công cụ chấm điểm.

<a id="architecture"></a>

## Kiến trúc

**Transformer dạng vòng lặp.** Mô hình ngôn ngữ là Qwen3.5 2B với 24 lớp của nó được dùng như 32 lớp, theo bố cục prelude–recurrent–coda của [Towards Looped Models Done Right](https://arxiv.org/abs/2610.23036). 8 lớp ở giữa, khối recurrent, chạy hai lần cho mỗi token theo mặc định. Cùng các trọng số đó hỗ trợ một, hai hoặc ba lượt. Trước mỗi lượt, một lần ghi đầu vào trộn đầu ra của prelude vào trạng thái được giữ từ lượt trước, nên lượt thứ hai tinh chỉnh lượt đầu tiên. Flash có được độ sâu của một mô hình lớn hơn với trọng số và bộ nhớ của một mô hình nhỏ hơn, đó là điều cho phép nó chạy trên laptop.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../images/loop-dark.svg">
  <img src="../../images/loop-light.svg" alt="Một token đi qua tám lớp prelude, tám lớp recurrent hai lần, và tám lớp coda" width="100%">
</picture>

<p align="center"><sub>Một token (chấm tròn) đi qua 8 lớp prelude, 8 lớp recurrent hai lần (màu cam), và 8 lớp coda.</sub></p>

**Các lượt qua khối recurrent.** Mặc định là hai lượt. Các trọng số được huấn luyện ở cả ba độ sâu. Trung bình WildSongBench là 6.463, 6.484 và 6.509 ở một, hai và ba lượt.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../images/second-pass-dark.svg">
  <img src="../../images/second-pass-light.svg" alt="Kết quả WildSongBench với một, hai và ba lượt: trung bình SongBench 6.463, 6.484 và 6.509; Q3O 4.787, 4.741 và 4.756; tính nhạc SongBench 5.629, 5.658 và 5.677" width="100%">
</picture>

<p align="center"><sub>Cùng trọng số và bộ giải mã, 192 prompt có bản nhạc, hai ứng viên cho mỗi prompt. <a href="docs/RESULTS.md#passes-through-the-core">Mọi chỉ số</a>.</sub></p>

**Từ prompt đến audio.** Ba mô hình chạy nối tiếp, và audio được phát trực tuyến trong lúc bài hát vẫn đang được viết:

- **Mô hình ngôn ngữ dạng vòng lặp** viết một kế hoạch, một bản nhạc tùy chọn theo ký hiệu ABC, rồi 25 token âm nhạc mỗi giây.
- **DSpark**, một mô hình nháp, đề xuất nhiều token cùng lúc; mô hình ngôn ngữ giữ lại những token mà nó cũng sẽ lấy mẫu.
- **Một DiT 2B và một bộ giải mã tích chập** biến token thành audio, mỗi lần một cửa sổ 30.72 s.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../images/pipeline-dark.svg">
  <img src="../../images/pipeline-light.svg" alt="Mô tả và lời bài hát đi qua mô hình ngôn ngữ, DiT và bộ giải mã audio; các cửa sổ phát trực tuyến chồng lên nhau" width="100%">
</picture>

<p align="center"><sub>Màu cam: mô hình ngôn ngữ và những gì nó viết ra. Màu xanh dương: DiT và bộ giải mã audio. Dưới cùng: các cửa sổ phát trực tuyến; màu xanh nhạt được kết xuất lại để mỗi cửa sổ nối tiếp cửa sổ trước.</sub></p>

[Cách nó hoạt động](docs/HOW_IT_WORKS.md) có các chi tiết.

<a id="usage"></a>

## Cách dùng

| Lệnh | Nó làm gì |
| --- | --- |
| `acemusic run DESCRIPTION` | tạo một bài hát; `--lyrics-file`, `--duration`, `--seed`, `--abc` (viết bản nhạc trước), `--cover SONG_OR_FILE`, `-o FILE` |
| `acemusic examples` | 200 prompt ví dụ bằng 30 ngôn ngữ; dùng một ví dụ bằng `run --example ID` |
| `acemusic list` / `show SONG` | thư viện, và kế hoạch, lời bài hát cùng bản nhạc của một bài hát |
| `acemusic retake SONG --at 30` | giữ 30 s đầu và viết lại phần còn lại |
| `acemusic replace SONG --from 28 --to 33` | chỉ viết lại phần đó |
| `acemusic remix SONG "deep house" --bpm 124` | tạo lại nó theo một phong cách khác |
| `acemusic run DESCRIPTION --voice SONG --style SONG` | lấy ca sĩ hoặc phong cách từ một bài hát khác |
| `acemusic export SONG -o song.mp3` | lưu một bài hát dạng FLAC, MP3, WAV, AAC (`.m4a`), Opus hoặc Ogg Vorbis (`.ogg`) |
| `acemusic separate SONG -o stems/` | tách một bài hát thành các stem bằng một mô hình audio.cpp đã cài |
| `acemusic picture SONG` | vẽ ảnh bìa cho một bài hát bằng một mô hình ảnh đã cài |
| `acemusic service start` / `stop` | nạp các mô hình ở nền, hoặc giải phóng chúng |
| `acemusic profile` | đo hiệu năng máy tính này |
| `acemusic update` | kiểm tra xem một bản phát hành mới hơn đã được công bố chưa |

Các coding agent có thể cài đặt và điều khiển `acemusic` thông qua skill đi kèm, [skills/acemusic](skills/acemusic/guide.md):

```sh
npx skills add ACE-Music/ACE-Music-V1-Flash
```

Trong Claude Code: `/plugin marketplace add ACE-Music/ACE-Music-V1-Flash`, rồi `/plugin install acemusic@acemusic`. Đối với Gemini: `gemini skills install https://github.com/ACE-Music/ACE-Music-V1-Flash.git --path skills/acemusic`.

Trong ứng dụng, **Cài đặt** › **Trợ lý AI** làm việc này cho ChatGPT, Claude, Cursor và Gemini CLI chỉ với một cú nhấp. Trang cũng có thể [viết lời bài hát và mô tả](docs/APP.md#write-lyrics-and-descriptions) bằng một mô hình ngôn ngữ trên máy tính của bạn, và trình chỉnh sửa có một trợ lý dùng mô hình đó.

<a id="docs"></a>

## Tài liệu

Cùng các hướng dẫn đó dễ duyệt và tìm kiếm hơn trên [trang tài liệu](https://ace-music.github.io/ACE-Music-V1-Flash/vi/).

| Tài liệu | Nó bao gồm những gì |
| --- | --- |
| [Cài đặt và mô hình](docs/INSTALL.md) | mọi máy và độ chính xác, chế độ 8 GB, cài đặt từ mã nguồn, các mô hình đi đâu |
| [Backend audio.cpp tùy chọn](docs/AUDIOCPP.md) | các mô hình GGUF cục bộ cho âm nhạc, giọng nói và hiệu ứng âm thanh, lựa chọn bản build và khôi phục |
| [Mô hình ảnh với sd.cpp](docs/SDCPP.md) | các mô hình ảnh bìa, trọng số của riêng bạn, phiên bản engine và khôi phục |
| [GPU Moore Threads](docs/MUSA.md) | chuẩn bị môi trường MUSA bằng tay: PyTorch, vLLM và MATE, và các độ chính xác mà card chạy được |
| [Dòng lệnh](docs/CLI.md) và [tham chiếu lệnh](skills/acemusic/references/cli.md) | mọi lệnh theo tác vụ, và mọi tùy chọn |
| [Hướng dẫn ứng dụng](docs/APP.md) và [ứng dụng desktop](docs/desktop.md) | trang và ứng dụng desktop: tạo, chỉnh sửa và cover bài hát, Spin, Studio, ảnh bìa, video âm nhạc, thư viện, cài đặt |
| [HTTP API](docs/API.md) | mọi yêu cầu mà dịch vụ chấp nhận, kèm ví dụ |
| [Bản cover](docs/COVER.md) | đi theo một bản ghi hoặc một bản nhạc ABC |
| [Viết prompt](docs/PROMPTING.md) | cách viết mô tả và lời bài hát, và các cài đặt ghi đè chúng |
| [Cách nó hoạt động](docs/HOW_IT_WORKS.md) | ba mô hình, transformer dạng vòng lặp, phát trực tuyến |
| [Kết quả](docs/RESULTS.md) và [tái lập chúng](docs/REPRODUCE.md) | mọi bảng chất lượng và tốc độ, các hàng của bài báo YuE2, prompt, seed và công cụ chấm điểm |
| [Đo hiệu năng máy của bạn](docs/PROFILE.md) | `acemusic profile` và cách đọc nó |
| [Hygon DCU](docs/HYGON_DCU.md) | chuẩn bị môi trường DTK bằng tay: PyTorch, Triton và vLLM, và các độ chính xác mà card chạy được |
| [Phát triển](docs/DEVELOPMENT.md) | build từ mã nguồn, các thư mục, kiểm thử và các giao diện nội bộ |
| [Lời cảm ơn và mã của bên thứ ba](docs/ACKNOWLEDGEMENTS.md) | công trình mà mô hình này dựng trên, và giấy phép của mã mà nó bao gồm |

<a id="license"></a>

## Giấy phép

Mã nguồn trong kho lưu trữ này được cấp phép theo [Apache License 2.0](../../../LICENSE). Trọng số Flash được phát hành theo [ACE Music v1 Flash Community License Agreement](https://huggingface.co/ACE-Music/ACE-Music-V1-Flash/blob/main/LICENSE). Các thành phần của bên thứ ba giữ giấy phép tương ứng của chúng, được liệt kê trong [Lời cảm ơn và mã của bên thứ ba](docs/ACKNOWLEDGEMENTS.md). [Gói mô hình và giấy phép](../../catalog/models.md)

<a id="citation"></a>

## Trích dẫn

Nếu Flash hữu ích trong công việc của bạn, xin hãy trích dẫn nó:

```BibTeX
@misc{gong2026acemusicv1flash,
	title={ACE Music v1 Flash: Loop Is All You Need for SOTA Music Generation},
	author={Junmin Gong and Junyan Jiang and Shengyuan Xu and Sen Wang and Yulin Song and Wenxiao Zhao and Jing Guo and Ruibin Yuan},
	year={2026},
	eprint={2612.40640},
	archivePrefix={arXiv},
	primaryClass={cs.SD},
	url={https://arxiv.org/abs/2612.40640}
}
```

Flash dựng trên transformer dạng vòng lặp, Qwen3.5, DSpark, YuE2, εar-VAE2, SheetSage2, ACE-Step 1.5 và những thứ khác: xem [Lời cảm ơn và mã của bên thứ ba](docs/ACKNOWLEDGEMENTS.md).

<a id="star-history"></a>

## Lịch sử sao

<a href="https://www.star-history.com/?repos=ace-music%2Face-music-v1-flash&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=ace-music/ace-music-v1-flash&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=ace-music/ace-music-v1-flash&type=date&legend=top-left" />
   <img alt="Biểu đồ lịch sử sao" src="https://api.star-history.com/chart?repos=ace-music/ace-music-v1-flash&type=date&legend=top-left" />
 </picture>
</a>
