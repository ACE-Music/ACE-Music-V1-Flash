<a id="optional-audiocpp-backend"></a>

# Backend audio.cpp tùy chọn

[English](../../../AUDIOCPP.md) · [简体中文](../../zh/docs/AUDIOCPP.md) · [日本語](../../ja/docs/AUDIOCPP.md) · [한국어](../../ko/docs/AUDIOCPP.md) · Tiếng Việt

Backend tự động được khuyến nghị vẫn được chọn cho tới khi bạn thay đổi nó. Hãy dùng [audio.cpp](https://github.com/0xShug0/audio.cpp) cho các mô hình text-to-audio chạy cục bộ. Trình soạn nhóm các mô hình đã cài theo tác vụ. Hãy chọn một mô hình và xác nhận khởi động lại khi dịch vụ đang rảnh. Chỉ một mô hình chạy tại một thời điểm.

| Tác vụ | Ví dụ | Trình soạn |
| --- | --- | --- |
| Âm nhạc | Flash Q4 | Mô tả, lời bài hát nếu được hỗ trợ, các điều khiển lấy mẫu và phát trực tuyến |
| Chuyển văn bản thành giọng nói | Supertonic 3 | Văn bản, giọng, tốc độ và số bước |
| Hiệu ứng âm thanh | MOSS-SoundEffect v2 | Mô tả âm thanh, các yếu tố loại trừ, số bước, guidance và độ dài |

Ứng dụng giữ các bản nháp tách riêng theo tác vụ. Thư viện và các định dạng xuất được dùng chung. Bộ chuyển đổi chuyển âm thanh thành stereo 48 kHz. Đối với bản cover, LoRA, bản nhạc có thể chỉnh sửa và các lần thu lại, hãy chuyển lại về mô hình native phù hợp. Phiên âm và nhân bản giọng nói cần đầu vào khác và nằm ngoài bộ chuyển đổi này. [Tách stem](#stem-separation) chạy bên cạnh mô hình đã chọn.

<a id="desktop-setup"></a>

## Cài đặt trên desktop

Phần cài đặt cung cấp Metal trên Apple silicon và một engine CPU portable trên Windows và Linux. Hãy cài một bản build tương thích riêng cho CUDA. Ứng dụng kiểm tra engine theo SHA-256 trong bản phân phối của nó. Engine và trọng số mô hình có giấy phép riêng. [Gói mô hình và giấy phép](../../../catalog/models.md)

Hãy làm theo [hướng dẫn mô hình](MODELS.md#install-and-switch) để cài một mô hình từ thẻ của nó. Phần cài đặt hiển thị tổng kích thước khi biết được. Đối với các kho khác, nó kiểm tra các tệp khi bạn bắt đầu tải xuống. Nếu một lần tra cứu thất bại, hãy kiểm tra quyền truy cập Hugging Face và nhấp **Thử lại**. Bản build từ mã nguồn bên dưới là tùy chọn.

<a id="install-from-the-project-checkout"></a>

## Cài từ bản checkout của dự án

Hãy dùng Python 3.11 trở lên, Git, CMake 3.20 trở lên, Ninja và một bộ công cụ C++ cho GPU của bạn. Trỏ `--models` tới thư mục trong Cài đặt. Đối với NVIDIA, đổi `metal` thành `cuda` và cài các công cụ phát triển CUDA. Mỗi `--add` đều là tùy chọn. Hãy xem giấy phép của mô hình và [kích thước tải xuống](../../../../src/tools/audiocpp/catalog.json) trước.

~~~sh
python3 src/tools/audiocpp/install.py --backend metal --models "$HOME/Downloads/ace_music_weights" --add flash-q4 --add supertonic --add moss-sfx
~~~

Trình cài đặt biên dịch [revision đã ghim](https://github.com/0xShug0/audio.cpp/commit/b677fc9b75177cc4cafb23a0912c0668f74039ee), kiểm tra các mã băm SHA-256 của mô hình và giữ nguyên các công thức hiện có. Flash còn có `flash-q8` và `flash-f16`. Công thức Supertonic đi kèm dùng CPU. Một [bản vá Flash tùy chọn bật](../../../../src/tools/audiocpp/natural-duration.patch) cho phép mô hình lên kế hoạch và kết thúc một bài hát trọn vẹn khi bạn để trống thời lượng. Các bản build không có khả năng này yêu cầu thời lượng Flash rõ ràng. Các họ mô hình khác có mặc định riêng. Một bản vá thứ hai, [tiến trình tác vụ](../../../../src/tools/audiocpp/task-progress.patch), cho phép Studio hiển thị một mô hình tách stem, phiên âm hoặc giọng nói đã hoàn thành bao nhiêu chunk, cửa sổ hoặc đoạn; một bản build không có nó sẽ hiển thị thời gian đã trôi qua mà không có phần trăm.

<a id="update-or-roll-back"></a>

## Cập nhật hoặc quay lại phiên bản cũ

Đặt `COMMIT` thành một commit Git upstream đầy đủ 40 ký tự đáng tin cậy. Build một revision sẽ chạy mã của bên thứ ba. Ứng dụng không bao giờ tự động lấy bản cập nhật cho engine này.

~~~sh
python3 src/tools/audiocpp/install.py --backend metal --revision "$COMMIT"
~~~

Các bản build nằm song song trong `~/.local/share/acemusic/audiocpp/<first 12 characters>`. Trong Cài đặt, mở rộng **Nâng cao · Engine suy luận**, chọn **audio.cpp**, rồi mở rộng **Phiên bản audio.cpp**. Chọn bản build và mô hình, lưu và khởi động lại. Để quay lại, chọn `d6a633d1fdc0`. Dùng `--build-id` cho cấu hình thứ hai của một revision. Một bản build tùy chỉnh phải hỗ trợ mô hình, thiết bị của nó, `/v1/models?include_params=true` và endpoint tác vụ được yêu cầu. Thiếu khả năng có thể giới hạn các điều khiển khả dụng.

<a id="add-a-compatible-model"></a>

## Thêm một mô hình tương thích

Tạo `MODELS/audio.cpp/<id>.json`. Dùng 1–64 chữ cái ASCII, chữ số, dấu gạch nối hoặc dấu gạch dưới cho ID. Đường dẫn tương đối với thư mục công thức hoặc tuyệt đối. Tệp cục bộ có thể trỏ tới một GGUF hoặc một thư mục mô hình. Dùng `--families` tại thời điểm build cho một danh sách tùy chỉnh các ID họ mô hình upstream, phân tách bằng dấu phẩy.

~~~json
{
  "family": "moss_soundeffect",
  "kind": "sfx",
  "backend": "metal",
  "path": "moss-soundeffect-v2-q8_0.gguf"
}
~~~

Dùng `kind` là `music`, `tts`, `sfx`, `sep` ([tách stem](#stem-separation)), hoặc `midi`, `svc`, `svs` hay `asr` ([công cụ Studio](#studio-tools)) và `mode` là `offline` (mặc định) hoặc `streaming`. Đối với một họ mô hình hỗ trợ nhiều tác vụ, hãy tạo một công thức cho mỗi tác vụ. Chỉ các mô hình đầu vào văn bản tương thích với định dạng yêu cầu của máy chủ mới hoạt động. Giao diện người dùng phơi bày một tập con đã được kiểm chứng của các tham số của mô hình. Một họ mô hình mới có thể cần ánh xạ đầu vào riêng.

<a id="stem-separation"></a>

## Tách stem

Một mô hình tách stem chia một bài hát trong thư viện, được tạo ra hoặc được tải lên, thành các stem. Nó không bao giờ thay thế mô hình tạo nhạc: đối với mỗi bài hát, dịch vụ khởi động một máy chủ audio.cpp riêng với công thức tách stem, gửi bài hát cho nó ở tần số đầu vào của mô hình, và dừng nó khi các stem đã quay về. Các stem được lưu cùng bài hát dưới dạng Opus stereo 48 kHz ở khoảng 200 kbit/s; một lần tải xuống sẽ chuyển một stem thành định dạng tải xuống của bài hát. Mở chúng trong [Studio](APP.md#the-studio) của trang, hoặc dùng `acemusic separate SONG -o DIR`.

| `--add` | Họ mô hình | Stem | Tải xuống | Giấy phép |
| --- | --- | --- | --- | --- |
| `htdemucs` | `htdemucs` | trống, bass, phần còn lại, giọng hát | 62 MB | MIT |
| `htdemucs-6s` | `htdemucs_6stems` | bốn stem trên, guitar, piano | 42 MB | MIT |
| `bs-roformer-sw` | `bs_roformer` | bass, trống, phần còn lại, giọng hát, guitar, piano | 188 MB | Không rõ: nhà phát hành checkpoint không nêu |
| `bs-roformer` | `bs_roformer` | giọng hát và phần đệm | 173 MB | Apache-2.0 như kho GGUF liệt kê; nguồn không có tài liệu |
| `mel-roformer` | `mel_band_roformer` | như checkpoint định nghĩa | 252 MB | MIT |
| `dbs` | `dbs` | nhạc, hiệu ứng, lời nói, ở dạng mono (cho nhạc nền phim và video) | 19 MB | Apache-2.0 |
| `deformer` | `deformer` | 12 stem: giọng hát, trống, bass, guitar acoustic và điện, piano, phím, dây, hơi, sitar, bộ gõ có cao độ, hiệu ứng | 610 MB | CC-BY-NC-4.0 (phi thương mại) |
| `deformer-s` | `deformer` | cùng 12 stem, nhỏ hơn | 184 MB | CC-BY-NC-4.0 (phi thương mại) |

Trang và lệnh hiển thị mỗi giấy phép ở nơi mô hình được chọn. Đo với bài hát 172 s và bản build đã ghim, mỗi lần một mô hình; thời gian là riêng việc tách stem, và bộ nhớ là đỉnh của tiến trình mô hình (bộ nhớ thường trú trên Mac, bộ nhớ GPU trên H100):

| Mô hình | Apple M5 Max, Metal | NVIDIA H100 80 GB, CUDA 13.1 |
| --- | --- | --- |
| `htdemucs` | 7.8 s, 2.0 GB | 7.5 s, 1.2 GB |
| `htdemucs-6s` | 12.7 s, 2.7 GB | 9.6 s, 1.2 GB |
| `bs-roformer-sw` | 34.7 s, 4.0 GB | 16.2 s, 2.0 GB |
| `bs-roformer` | 86.1 s, 1.0 GB | 21.7 s, 1.9 GB |
| `mel-roformer` | 19.0 s, 0.8 GB | 8.5 s, 1.8 GB |
| `dbs` | 52.6 s, 1.3 GB | 40.3 s, 1.3 GB |

Trên Mac, một bài hát 240 s mất 10.9 s với HTDemucs và 51.4 s với BS-RoFormer-SW. DeFormer chậm hơn nhiều ở đó: trên 30 s của cùng bài hát với bản build `b677fc9b7517`, DeFormer M (F32) mất 228.5 s và DeFormer S 94.2 s, khoảng tốc độ mà các bài kiểm thử DeFormer của chính audio.cpp báo cáo cho Metal (22.1 s và 5.5 s mỗi cửa sổ), nên một bài hát ba phút mất khoảng 20 phút với M. 12 stem của nó cộng lại thành bản phối ở 23.8 dB SNR. Trên CUDA và ROCm, audio.cpp khuyến nghị các gói F32 được liệt kê ở đây; các gói BF16 chưa được kiểm thử. DBS tách nhạc nền mono: ba track của nó là mono, nên chúng cộng lại thành bản phối mono (26.4 dB SNR trên bài hát này) nhưng không thành bản stereo.

Một công thức tách stem có `kind` là `sep` và một `sample_rate` tùy chọn, tần số mô hình đọc (mặc định 44100). Bất kỳ họ mô hình audio.cpp nào có tác vụ `sep` đều hoạt động theo cách này, kể cả các họ sau này: tạo công thức của nó và nó xuất hiện trong danh sách mô hình của Studio. Một chuỗi `license` tùy chọn được hiển thị bên cạnh mô hình; không có nó, ứng dụng hiển thị giấy phép của họ mô hình khi nó biết. Một công thức tách stem không bao giờ được đề xuất làm mô hình tạo nhạc.

Các stem mà đỉnh sẽ vượt quá toàn thang đều được lưu ở cùng một mức thấp hơn, ghi lại dưới dạng `scale`; nhân với `1 / scale`, chúng cộng lại thành bài hát. Trên bài hát 172 s, tổng các stem khớp với bản phối ở 31.2 dB SNR (HTDemucs) và 31.5 dB (BS-RoFormer-SW) trước khi mã hóa, phần dư của chính các mô hình. Lưu dưới dạng Opus, bốn stem HTDemucs cộng lại thành bản phối ở 22.4 dB SNR: Opus giữ những gì nghe được, không phải dạng sóng chính xác. Các mô hình stereo khác đo được 20.5 đến 22.1 dB theo cùng cách.

Một bản build CUDA từ `install.py` được biên dịch cho GPU trong máy. Danh sách mặc định của bản build audio.cpp chỉ có PTX cho A100 và H100, mà driver biên dịch khi chương trình khởi động, và một driver cũ hơn bộ công cụ CUDA thì không thể: máy chủ khi đó dừng ở thao tác GPU đầu tiên của nó với `the provided PTX was compiled with an unsupported toolchain`. Đặt `CUDAARCHS` để build cho các GPU khác.

<a id="studio-tools"></a>

## Công cụ Studio

Studio chạy thêm bốn loại mô hình audio.cpp trên các track của một bài hát. Giống như tách stem, mỗi mô hình chạy trong một máy chủ audio.cpp riêng cho một tác vụ và không bao giờ thay thế mô hình tạo nhạc, và chỉ một mô hình như vậy chạy tại một thời điểm.

| `--add` | Họ mô hình | Loại | Tải xuống | Giấy phép |
| --- | --- | --- | --- | --- |
| `rosvot` | `rosvot` | `midi`: các nốt một giọng hát | 456 MB | Apache-2.0 (checkpoint), MIT (mã) |
| `muscriptor` | `muscriptor` | `midi`: nhạc cụ và trống | 412 MB | CC-BY-NC-4.0 (phi thương mại) |
| `dettato` | `dettato` | `midi`: nhạc cụ và trống | 75 MB | Apache-2.0 |
| `sheetsage2-cpp` | `sheetsage2` | `midi`: giai điệu giọng hát và một bè nhạc cụ | 2708 MB | CC-BY-NC-4.0 (phi thương mại) |
| `soulx-svc` | `soulx_singer` | `svc`: chuyển đổi giọng | 1594 MB | Apache-2.0 |
| `seed-vc` | `seed_vc` | `svc`: chuyển đổi giọng | 3121 MB | GPL-3.0 |
| `soulx-svs` | `soulx_singer` | `svs`: tổng hợp hát | 1174 MB | Apache-2.0 |
| `qwen3-asr` | `qwen3_asr` | `asr`: lời bài hát kèm thời gian từng từ | 3.6 GB kèm bộ căn chỉnh của nó | Apache-2.0 (Qwen3-ASR và Qwen3-ForcedAligner) |
| `qwen3-asr-small` | `qwen3_asr` | `asr`: lời bài hát kèm thời gian từng từ | 2.3 GB kèm bộ căn chỉnh của nó | Apache-2.0 (Qwen3-ASR và Qwen3-ForcedAligner) |

Một công thức có `kind` là `midi`, `svc`, `svs` hoặc `asr`, một `sample_rate` tùy chọn và một `license` tùy chọn; bất kỳ họ mô hình nào có tác vụ đó đều xuất hiện trong các danh sách của Studio. [Hướng dẫn ứng dụng](APP.md#the-studio) mô tả cách chúng được dùng. Giấy phép áp dụng cho những gì mô hình tạo ra. Tổng hợp hát đọc các nốt bằng ROSVOT, nên nó cần cả hai mô hình, và nó đọc lời bài hát tiếng Quan Thoại bằng gói Python pypinyin. Ứng dụng desktop thêm pypinyin vào các môi trường của nó khi nó tải xuống `soulx-svs`, hoặc tại tác vụ hát đầu tiên; trong một bản checkout, hãy cài `acemusic[singing]`.

- **Phiên âm** viết một tệp MIDI cho mỗi track. ROSVOT đọc tối đa khoảng 160 s một lần, nên các track dài hơn được cắt thành các mảnh tối đa 150 s tại những khoảnh khắc yên lặng và được nối lại. SheetSage2 thay vào đó trả lời bằng các nốt có thời gian thay vì một tệp MIDI; chúng trở thành hai bè, giai điệu giọng hát và bè nhạc cụ.
- **Phiên âm một giọng hát** chỉ giữ lại giọng. Một mô hình nêu tên nhiều nhạc cụ (dettato nêu tên một giọng, trống và các nhạc cụ khác ngay cả trong một stem giọng hát) giữ lại bè giọng của nó, hoặc bè có cao độ bận rộn nhất của nó khi không bè nào được nêu tên là giọng; trống mà nó nghe thấy trong một giọng là các phụ âm. Sau đó các nốt ngoài các đoạn hát bị loại bỏ: một nốt được giữ lại khi ít nhất một nửa của nó rơi vào nơi Silero VAD (MIT, đi kèm bản build engine) nghe thấy một giọng ở ngưỡng 0.15, hoặc nơi track nằm trong vòng 20 dB so với mức lớn của nó. VAD được huấn luyện trên lời nói và bỏ sót nhiều tiếng hát ở ngưỡng mặc định của nó (nó giữ 150 trong 351 nốt ROSVOT trên một giọng hát); bài kiểm tra mức âm giữ lại các nốt ngân dài. Không có VAD, các khung thấp hơn mức lớn hơn 40 dB được tính là im lặng. Trên bài hát 172 s, giọng hát của dettato đi từ 863 nốt trong 4 bè xuống 592; của ROSVOT từ 351 xuống 349.
- **Lời bài hát** đến từ Qwen3-ASR, mô hình nghe được 30 ngôn ngữ và các phương ngữ tiếng Trung, với thời gian từng từ từ Qwen3-ForcedAligner, được tải xuống cùng nó vào cùng một gói (`aligner` trong công thức). Silero VAD cắt các track dài tại các khoảng ngừng; các từ được nhóm thành dòng tại dấu câu của bộ nhận dạng, tại các khoảng ngừng trên 0.8 s, hoặc cứ mỗi 24 ký tự tiếng Trung, tiếng Nhật hoặc tiếng Hàn và 64 ký tự của các hệ chữ khác.
- **Chuyển đổi giọng** lấy 30 s lớn nhất của giọng tham chiếu. Seed-VC chỉ giữ thời gian trong khoảng 25 s, nên nó hoạt động trong các cửa sổ 25 s chồng lấp 10 ms và bỏ qua các cửa sổ im lặng; SoulX-Singer chuyển đổi toàn bộ track trong một lượt. Kết quả được đưa về mức của giọng hát gốc.
- **Tổng hợp hát** đọc các nốt và vị trí từ của giọng hát bằng ROSVOT, trải lời bài hát mới lên chúng theo từng cụm, và hát chúng bằng SoulX-Singer với giọng của một cụm tham chiếu dài 6 đến 16 s. Lời bài hát là tiếng Quan Thoại cộng các từ đệm như oh, yeah hoặc la.

Đo với bài hát 172 s và bản build `d6a633d1fdc0`, mỗi lần một mô hình, qua dịch vụ: thời gian bao gồm nạp mô hình. Bộ nhớ là đỉnh của tiến trình mô hình: bộ nhớ thường trú trên Mac, bộ nhớ GPU trên H100.

| Tác vụ | Mô hình | Track | Apple M5 Max, Metal | NVIDIA H100 80 GB, CUDA |
| --- | --- | --- | --- | --- |
| Phiên âm | ROSVOT | giọng hát | 38.8 s, 1.7 GB | 6.5 s, 3.6 GB |
| Phiên âm | MuScriptor small | phần còn lại | 12.7 s, 1.1 GB | 13.5 s, 1.2 GB |
| Phiên âm | MuScriptor medium | phần còn lại | 26.6 s, 2.4 GB | 27.7 s, 2.1 GB |
| Phiên âm | MuScriptor large | phần còn lại | không chạy | 58.8 s, 6.7 GB |
| Phiên âm | dettato | trống | 17.6 s, 4.1 GB | 8.7 s, 2.9 GB |
| Phiên âm | dettato | toàn bộ bài hát | 17.9 s, 4.2 GB | 7.4 s, 3.0 GB |
| Phiên âm | SheetSage2 | toàn bộ bài hát | 15.0 s, 5.4 GB | 12.0 s, 7.6 GB |
| Chuyển đổi giọng | SoulX-Singer | giọng hát | 171.5 s, 2.6 GB trên một clip 60 s | 42.5 s, 4.4 GB |
| Chuyển đổi giọng | Seed-VC | giọng hát | 437 s | 106 s, 4.7 GB |
| Tổng hợp hát | ROSVOT và SoulX-Singer | giọng hát | 130 đến 169 s, 2.0 GB | 29 đến 47 s, 2.6 đến 3.6 GB |

Với bản build `b677fc9b7517` trên Mac, qua dịch vụ: dettato trên giọng hát với bộ lọc giọng mất 20.4 s và ROSVOT 40.6 s. Lời bài hát với Qwen3-ASR 1.7B mất 11.6 s cho bài hát 172 s; trên một bài hát tiếng Quan Thoại 140 s chúng mất 12.6 s ở tỷ lệ lỗi ký tự 4.6% so với lời bài hát, và 6.2 s ở 7.3% với mô hình 0.6B.

Trên cả hai máy, cùng một track cho ra cùng các nốt chênh lệch trong vài nốt: ROSVOT 387 và 388, dettato 1487 và 1490 trên trống, SheetSage2 326 nốt giai điệu và 181 nốt nhạc cụ trên mỗi máy. Giọng hát đã chuyển đổi và đã hát có độ dài của bản gốc và theo độ lớn của nó theo thời gian (tương quan đường bao 0.91 đến 0.94 đối với chuyển đổi, 0.79 đến 0.83 đối với tổng hợp), và nằm thấp hơn mức hát của chúng 21 đến 39 dB ở nơi bản gốc im lặng (21 dB với lời bài hát mới, lời này di chuyển một số âm tiết).

<a id="cli-and-api"></a>

## CLI và API

~~~sh
acemusic serve --models "$HOME/Downloads/ace_music_weights" --audiocpp flash-q4
~~~

`--audiocpp-version ID` chọn một bản build. Một cờ khởi chạy khóa trình chọn mô hình cho dịch vụ đó. Đối với một bản build bên ngoài đáng tin cậy, đặt `ACEMUSIC_AUDIOCPP_SERVER` thành đường dẫn tuyệt đối tới tệp thực thi của nó. Nó được ưu tiên hơn các phiên bản đã cài. Truy vấn `GET /api/info` để lấy `audio_kind`, `audiocpp_fields` và các khả năng. Đối với một dịch vụ đang chạy `moss-sfx`, gửi nội dung này tới `POST /api/sessions`.

~~~json
{"caption":"Rain on a wooden roof","audiocpp_options":{"num_steps":100,"negative_prompt":"voices"}}
~~~

Dịch vụ sở hữu một tiến trình con riêng. Các công thức phát trực tuyến dùng endpoint sự kiện ngay cả khi phát trực tiếp đang tắt. Tạm dừng loại bỏ tiến trình con. Tiếp tục phát lại seed và kiểm tra các mẫu trước đó trước khi nối thêm. Nếu một bản build hoặc mô hình tạo ra âm thanh khác, hãy bắt đầu một lần tạo mới.
