<a id="reproduce-the-results"></a>

# Tái lập kết quả

[English](../../../REPRODUCE.md) · [简体中文](../../zh/docs/REPRODUCE.md) · [日本語](../../ja/docs/REPRODUCE.md) · [한국어](../../ko/docs/REPRODUCE.md) · Tiếng Việt

Mọi thứ trong [Kết quả](RESULTS.md) đều có thể đo lại bằng các prompt công khai và các công cụ chấm điểm công khai.

| Nội dung | Ở đâu |
| --- | --- |
| WildSongBench: prompt, đầu vào chính xác, seed và công cụ chấm điểm cho SongBench, PER, MuLan, AllMusicCaps và Q3O | [m-a-p/WildSongBench](https://huggingface.co/datasets/m-a-p/WildSongBench), mục [Reproduce](https://huggingface.co/datasets/m-a-p/WildSongBench#reproduce-standard-yue2) |
| Prompt SongBench của ACE Music | `acemusic examples --json`, 200 ví dụ đi kèm trong [`acemusic/data/examples.json`](../../../../acemusic/data/examples.json) |
| SongEval | [ASLP-lab/SongEval](https://github.com/ASLP-lab/SongEval) |
| AudioBox Aesthetics (PQ) | [facebookresearch/audiobox-aesthetics](https://github.com/facebookresearch/audiobox-aesthetics) |
| Tốc độ trên máy của bạn | `acemusic profile`, xem [Đo hiệu năng máy của bạn](PROFILE.md) |

Với WildSongBench, hãy làm theo hướng dẫn của bộ dữ liệu và thay bước tạo bài hát của nó bằng `acemusic run`: hai bài hát cho mỗi hàng prompt `i`, với seed `831001 + i` và `831019 + i`.

<a id="how-much-the-numbers-move"></a>

## Các con số dao động đến mức nào

- Cùng một seed cho ra bài hát khác nhau trên MLX, vLLM và C++; hãy so sánh giá trị trung bình trên toàn bộ tập.
- Khi lấy mẫu lại các prompt, trung bình SongBench có độ lệch chuẩn khoảng 0.03 và PER khoảng 0.013. Chênh lệch ở mức đó coi như ngang nhau.
- Bài báo YuE2 giải mã bằng bộ giải mã cũ hơn của YuE2, bộ này được SongBench chấm cao hơn khoảng 0.2 trên cùng các latent; xem [Hai bộ giải mã của YuE2](RESULTS.md#yue2s-two-decoders).

<a id="wsb192-loop-comparison"></a>

### So sánh vòng lặp WSB192

Chạy mô hình ở độ sâu 1, 2 và 3. Bật lập kế hoạch bằng bản nhạc cho mọi lần chạy. Với mỗi prompt, chọn ứng viên có PER thấp hơn trong hai ứng viên, hòa thì xét số lần chỉnh sửa rồi đến chỉ số ứng viên. Chấm cùng một bản audio đã chọn trên mọi chỉ số. Tính PER bằng tổng số lần chỉnh sửa chia cho tổng số âm vị tham chiếu. Để đánh giá độ không chắc chắn, lấy mẫu lại có hoàn lại 10,000 lần các chỉ số của 192 prompt (seed 20261208), dùng cùng một lần rút cho mỗi cấu hình và tính lại tỉ lệ PER ở mỗi lần rút. Báo cáo phân vị thứ 2.5 và 97.5. Phương sai mẫu giữa các prompt dùng 191 bậc tự do.
