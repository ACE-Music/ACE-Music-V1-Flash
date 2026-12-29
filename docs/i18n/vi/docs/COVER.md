<a id="make-a-cover"></a>

# Tạo một bản cover

[English](../../../COVER.md) · [简体中文](../../zh/docs/COVER.md) · [日本語](../../ja/docs/COVER.md) · [한국어](../../ko/docs/COVER.md) · Tiếng Việt

Kéo một bài hát trong thư viện vào **Bài hát tham chiếu** và mô tả cách phối bạn muốn. Bạn cũng có thể chạy `acemusic run "Jazz trio" --cover song.wav -o cover.flac`. Mô hình đang dùng sẽ quyết định cách bản cover bám theo bài hát gốc.

- **ACE-Step 1.5 và XL** dùng cả mã âm nhạc 5 Hz lẫn các đặc trưng âm thanh liên tục lấy từ bản ghi. Với một bài hát gốc của 1.5 có checkpoint tương thích, dịch vụ dùng lại các mã đã lưu. Không cần cài đặt SheetSage2. Độ dài được làm tròn lên thành giây nguyên, tối thiểu 10 giây và tối đa 600 giây. Độ dài ngắn hơn sẽ lấy phần đầu của bản ghi.
- **YuE2** dùng nhạc phổ ABC của bài hát, và dùng SheetSage2 để chép nhạc nếu cần. Chế độ chỉ giai điệu để mô hình tự chọn hợp âm mới. Hãy chọn giai điệu kèm hợp âm để giữ các ký hiệu hợp âm trong nhạc phổ. Độ dài mặc định của bản cover được làm tròn lên thành giây nguyên, tối đa 360 giây. Nhập `-1` để mô hình tự chọn điểm kết thúc.
- **Flash** bám theo một nhạc phổ ABC có thể chỉnh sửa. **ACE-Step 1.0** không hỗ trợ bản cover.

<a id="cover-from-a-score-with-flash"></a>

## Tạo bản cover từ nhạc phổ bằng Flash

Một bản cover giữ lại giai điệu và hợp âm của bài hát, còn mọi thứ khác đều thay đổi: phong cách, nhạc cụ, giọng hát, lời bài hát. Mô hình lập kế hoạch cho bài hát mới từ mô tả của bạn, rồi bám theo nhạc phổ bạn đưa cho nó thay vì tự viết nhạc phổ, và viết phần nhạc từ đó. Nhịp độ, giọng và số chỉ nhịp của nhạc phổ được đưa vào kế hoạch. Nhập một giá trị BPM để hát ở nhịp độ khác.

**Trên trang web**: tải bài hát lên bằng **Tải âm thanh lên** trong thư viện (hoặc chọn một bài hát bạn đã tạo), mở bài hát đó và nhấn **Tạo bản cover**. Một bài hát được tải lên sẽ lấy tiêu đề, lời bài hát và mô tả (bình luận) từ các thẻ của tệp nếu tệp có các thẻ đó; nếu không, chúng sẽ để trống, và bạn có thể viết chúng trong màn hình bài hát. Lần đầu tiên, trang web hiển thị cách cài đặt SheetSage2 (ở dưới) và hỏi thư mục của nó; **Kiểm tra** sẽ chạy nó một lần để xác nhận. Sau đó SheetSage2 biến bài hát thành một nhạc phổ, nhạc phổ này được lưu cùng bài hát và mở trong bảng nhạc phổ, nơi bạn có thể phát và chỉnh sửa nó. Một bài hát do mô hình này tạo kèm nhạc phổ sẽ dùng nhạc phổ của chính nó. Sau đó kéo bài hát từ thư viện vào **Bài hát tham chiếu** trong màn hình Tạo (lời bài hát của nó sẽ điền vào ô lời bài hát đang trống), viết một mô tả, rồi nhấn **Tạo**: bản cover bám theo nhạc phổ và có độ dài bằng bài hát gốc. Một bài hát chỉ được chép nhạc một lần: kéo nó vào lại, hoặc tạo lại, sẽ dùng lại nhạc phổ của nó, và bài hát tham chiếu vẫn còn khi tải lại trang. Một nhạc phổ từ nơi khác có thể được dán bằng **Dán ABC** trên **Bài hát tham chiếu**, hoặc thả vào đó dưới dạng tệp `.abc`.

Phần còn lại của mục này thực hiện việc tương tự từ dòng lệnh.

**1. Cài đặt SheetSage2 và biến bài hát thành nhạc phổ.** [SheetSage2](https://huggingface.co/m-a-p/SheetSage2) do bạn tự tải xuống và chạy; kho mã này không bao gồm nó. Nó cần quyền truy cập vào kho mã của nó và vào bộ mã hóa [MERT-v2-FullSong](https://huggingface.co/m-a-p/MERT-v2-FullSong) trên Hugging Face (tổng cộng khoảng 2,7 GB), Python 3.10 hoặc 3.11 và FFmpeg. Trọng số của nó theo giấy phép CC BY-NC 4.0 (phi thương mại). Hãy giữ nó trong một thư mục riêng, bố trí như trang web mong đợi:

```sh
mkdir sheetsage2 && cd sheetsage2
hf download m-a-p/SheetSage2 --revision fc5537d158e6045d5f45b3410c831fce638ca4c1 --local-dir SheetSage2
hf download m-a-p/MERT-v2-FullSong --revision ef3b0e441d17b9f6ecd3b031d8d6d2d8f25fc683 --local-dir MERT-v2-FullSong
python3.11 -m venv .venv
.venv/bin/pip install torch==2.8.0 torchaudio==2.8.0 -r SheetSage2/requirements.txt
.venv/bin/python SheetSage2/infer.py song.mp3 --output cover-score
```

Cả hai lần tải xuống đều nêu rõ một revision. SheetSage2 kiểm tra SHA-256 của mã và trọng số của MERT-v2 so với revision mà `config.json` của nó nêu (`base_model_revision`) và từ chối bất kỳ revision nào khác với thông báo "MERT-v2 parent integrity check failed"; nhánh chính của MERT-v2 đã tiến lên kể từ đó (`modeling_mert2.py` thay đổi vào 2026-12-20). `acemusic sheetsage2 FOLDER` sẽ báo một bộ mã hóa thuộc revision khác cùng lệnh thay thế nó. Đó là các revision mà `acemusic setup --sheetsage2` cài đặt (`acemusic/data/addons.json`).

Trên Windows, các bước tương tự là `py -3.11 -m venv .venv`, `.venv\Scripts\pip install ...` và `.venv\Scripts\python SheetSage2\infer.py ...`.

Dịch vụ chạy SheetSage2 trong môi trường đó, mỗi bài hát một tiến trình (`acemusic/cover/sheetsage2_runner.py`), nên các phụ thuộc của nó không bao giờ trộn lẫn với phụ thuộc của gói này. Trên GPU, nó cần bộ nhớ bên cạnh các mô hình âm nhạc: khoảng 6 GB ở mức đỉnh trên H100 theo phép đo của chính SheetSage2.

Trên NVIDIA, hãy cài PyTorch từ chỉ mục CUDA của nó như thẻ SheetSage2 chỉ dẫn. Trên Mac, PyTorch từ PyPI dùng được và `--device mps` dùng GPU: trên M5 Max, một bài hát 60 giây mất 9 đến 11 giây trên Metal và 23 giây trên CPU, sau 3 đến 23 giây nạp, và cả hai cho cùng một nhạc phổ (FFmpeg 7.0 từ Homebrew).

Chế độ đầy đủ, như trên, viết bố cục nhạc phổ mà mô hình đã được huấn luyện: một bè giọng hát và một bè nhạc cụ, kèm tên hợp âm. Chép nhạc một bài hát do mô hình này tạo đã trả lại nhạc phổ của chính nó ở 30 trong 31 ô nhịp có giọng hát. `--melody-only` bỏ hợp âm ra, giúp phần đệm có thêm tự do. Hãy nghe bài hát trong khi xem qua nhạc phổ: lỗi chép nhạc sẽ mang sang bản cover.

**2. Tạo bản cover** từ `cover-score/score.abc`:

```sh
acemusic run "Acoustic folk, fingerpicked guitar, soft female vocal" \
  --score cover-score/score.abc --duration 185 --lyrics-file lyrics.txt -o cover.flac
```

`acemusic run "…" --cover song.mp3` thực hiện cả hai bước cùng lúc: nó tải bài hát lên, để SheetSage2 chép nhạc (sau khi `acemusic sheetsage2 FOLDER` đã cài đặt nó), và tạo bản cover dài bằng bản gốc.

Hãy đưa cho `--duration` độ dài của bài hát gốc. Một bản cover tạo theo cách này rồi chép nhạc lại đã giữ cao độ giọng hát ở 30 trong 31 ô nhịp và hợp âm ở tất cả các ô nhịp. Trên trang web, một nhạc phổ đã nhập hoặc đã chỉnh sửa cũng có thể bắt đầu một bản cover: **Tạo âm thanh** khi đó tạo một bài hát mới từ biểu mẫu. Qua HTTP, `POST /api/library/upload` nhận một tệp âm thanh làm nội dung và thêm nó vào thư viện, `POST /api/sessions/{id}/score` trả về nhạc phổ của một bài hát (chép nhạc bằng SheetSage2 khi nó chưa có nhạc phổ), và ABC đó được gửi dưới dạng `score` cùng các trường khác của `/api/sessions`.

<a id="continue-or-re-render-an-uploaded-song"></a>

## Tiếp tục hoặc render lại một bài hát đã tải lên

Một tệp tải lên chỉ là âm thanh. Bộ mã hóa âm thanh tùy chọn biến nó thành thứ Flash làm việc được, một latent âm thanh và các token âm nhạc, để **Chỉnh sửa bài hát này** dùng được trên nó:

Lần chỉnh sửa đầu tiên trên trang web đề nghị tải nó xuống (4,4 GB) và tiếp tục khi nó đã có mặt. Nó cũng có thể được chọn làm **Bộ mã hóa âm thanh** trên màn hình cài đặt của ứng dụng máy tính để bàn. Trên dòng lệnh:

```sh
acemusic setup --audio-encoder
acemusic upload song.mp3
acemusic edit SONG_ID --description "Folk, male vocal, acoustic guitar" --lyrics-file words.txt
acemusic encode SONG_ID
acemusic retake SONG_ID --at 30 -o continued.flac
acemusic rerender SONG_ID --hissyfilter 1 -o again.flac
```

Trên trang web, mở bài hát đã tải lên và dùng **Chỉnh sửa bài hát này**: lần chỉnh sửa đầu tiên sẽ mã hóa nó. Hãy điền mô tả trước: không có mô tả thì không tạo được phiên bản mới. Mô tả và lời bài hát cũng giúp bộ tokenizer. Chúng có thể thay đổi sau khi mã hóa, và các phiên bản mới dùng văn bản hiện tại.

- `retake` giữ bản ghi đến điểm cắt và tạo phần còn lại. `rerender` giữ các token âm nhạc và tạo lại toàn bộ âm thanh. Nó cũng dùng được trên các bài hát đã tạo.
- Các token là một ước lượng của bản ghi. Một bản render lại bám theo giai điệu, hòa âm và thời gian của nó nhưng không phải là bản sao, và giọng hát cùng các chi tiết sẽ thay đổi. Nhịp độ và giọng của nó không được đo, nên kế hoạch bỏ qua chúng.
- Các bài hát dài tới 600 giây có thể được mã hóa. Việc mã hóa chờ một bài hát đang chạy. Nếu GPU không còn chỗ cho nó bên cạnh các mô hình đã nạp, dịch vụ gỡ các mô hình đó ra và nạp lại sau.
- Trên RTX 3090, một bài hát 60 giây mất 10,4 giây để mã hóa khi các mô hình đã nạp. Tokenize một latent 60 giây đạt đỉnh 4,7 GiB bộ nhớ GPU, và một latent 224 giây đạt 6,1 GiB.
- Bộ mã hóa chạy bằng MLX trên Apple silicon và bằng PyTorch ở nơi khác. Trên một bài hát 60 giây, cả hai cho cùng một token ở 96,1% số khung. Trên MacBook Air M1 với 16 GB, mã hóa một bài hát 61,4 giây mất 86,0 giây. Một máy Mac có ít hơn 24 GiB bộ nhớ sẽ gỡ các mô hình ra trước khi mã hóa.
- Bộ tokenizer thích ứng mô hình ngôn ngữ BF16, nên quá trình cài đặt tải xuống `lm/` (3,9 GB) khi nó còn thiếu.

**Hissyfilter** đi kèm cùng quá trình cài đặt đó. Nó là một bộ lọc tùy chọn nằm sau bộ giải mã âm thanh, tắt theo mặc định, dùng cho bất kỳ bài hát Flash nào: dùng công tắc bên cạnh các cài đặt DiT, hoặc `--hissyfilter` với cường độ từ 0 đến 1. Nó cần backend âm thanh PyTorch hoặc MLX. Hãy khởi động lại dịch vụ sau khi cài đặt nó.

Các trọng số là [bộ mã hóa latent MS2](https://huggingface.co/mcnameface/ACE-Music-v1-Flash-MS2-Latent-Encoder), [bộ tokenizer âm thanh LM](https://huggingface.co/HoppouAI/ACE-Music-v1-Flash-LM-Audio-Tokenizer) và [Hissyfilter](https://huggingface.co/mcnameface/ACE-Music-v1-Flash-hissyfilter), theo ACE Music v1 Flash Community License. Các trang của chúng nói thêm rằng cả ba chỉ dành cho nghiên cứu, học tập và sử dụng cá nhân.
