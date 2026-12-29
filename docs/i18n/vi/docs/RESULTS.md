<a id="results"></a>

# Kết quả

[English](../../../RESULTS.md) · [简体中文](../../zh/docs/RESULTS.md) · [日本語](../../ja/docs/RESULTS.md) · [한국어](../../ko/docs/RESULTS.md) · Tiếng Việt

Chất lượng và tốc độ, đầy đủ. Chúng tôi đã đo mọi con số trong các bảng của mình, và mỗi con số đều đo lại được: xem [Tái tạo kết quả](REPRODUCE.md). [Trang so sánh](https://acemusic.ai/acemusic-v1-flash/) có mọi thiết bị và độ chính xác.

<a id="quality-and-speed-overview"></a>

## Tổng quan chất lượng và tốc độ

<p align="center">
  <img src="../../../images/overview.png" alt="Chỉ số tổng thể WildSongBench so với thời gian tới âm thanh đầu tiên của mười một hệ thống: Flash nhanh nhất, và mọi hệ thống trừ Mureka 9 đều vừa chậm hơn vừa thấp hơn" width="80%">
</p>

Hình này đặt mười một hệ thống theo chỉ số tổng thể WildSongBench và thời gian tới âm thanh đầu tiên của chúng. Các chỉ số chất lượng và độ khớp được tính đúng như Phụ lục A.4 của YuE2: mỗi chỉ số được chuẩn hóa theo trung bình và độ lệch chuẩn tổng thể của 15 hệ thống trong Bảng 1–2 của bài báo YuE2; chất lượng là 2/3 z(trung bình SongBench) + 1/3 z(trung bình SongEval), độ khớp là trung bình của z(MuQ-MuLan), z(AllMusicCaps) và z(Q3O), và cả hai được ánh xạ về 10–90 trên 15 hệ thống đó cùng với Flash và YuE2. Chỉ số tổng thể là trung bình của hai chỉ số. Flash lấy giá trị tốt nhất trong tám công thức đã đo của nó cho mỗi chỉ số; YuE2 là lần chạy của chúng tôi với VAE mặc định đã phát hành. Thời gian tính cho một yêu cầu bài hát khoảng 180 s, không gồm nạp mô hình; một hệ thống trả về cả bài hát một lần sẽ phát âm thanh đầu tiên khi nó hoàn thành.

| Hệ thống | Chất lượng | Độ khớp | Tổng thể | Âm thanh đầu tiên (s) | Nguồn của thời gian |
|---|---:|---:|---:|---:|---|
| **ACE Music v1 Flash** | 80.26 | **86.30** | 83.28 | **6.06** | H100, đo thật, phát trực tuyến |
| Mureka 9 | 90.00 | 77.88 | 83.94 | 16 | dịch vụ web, đo thật |
| Suno v6 | 80.00 | 85.07 | 82.54 | 7.7 | dịch vụ web, đo thật |
| YuE2 | 77.28 | 85.10 | 81.19 | 54.7 | thẻ mô hình chính thức, H800 |
| Suno v6 Wild | 75.42 | 85.41 | 80.42 | 7.7 | lấy bằng Suno v6 |
| MM Music 2.6 | 71.06 | 70.41 | 70.74 | 102 | báo cáo API của bên thứ ba |
| MM Music 3 | 70.25 | 64.40 | 67.33 | 245 | báo cáo cộng đồng, RTX 4090, FP8, 8 bước |
| ACE-Step 1.5 | 59.71 | 74.07 | 66.89 | 7.1 | H100, đo thật, với bộ lập kế hoạch 1.7B |
| Muse | 59.09 | 62.32 | 60.70 | 42 | ước tính: LM 0.6B ở 25 Hz |
| HeartMuLa | 78.14 | 38.37 | 58.26 | 71 | H100, đo thật |
| LeVo 2 | 69.68 | 41.93 | 55.80 | 148 | hệ số thời gian thực chính thức 0.82 trên H20 |

<a id="quality-and-prompt-adherence"></a>

## Chất lượng và độ bám prompt

Mọi mô hình chỉ nhận mô tả và lời bài hát, không có classifier-free guidance. YuE2 và ACE-Step 1.5 XL là mã chính thức với cài đặt mặc định (YuE2 với bộ giải mã hiện tại của nó, YuE2-Vae).

SongBench và SongEval: tính nhạc và trung bình của mọi trục. PQ: chất lượng sản xuất (AudioBox Aesthetics). MuLan, AllMusicCaps, Q3O: độ khớp với mô tả. PER ↓: tỷ lệ lỗi âm vị của lời bài hát được hát.

**WildSongBench, 192 prompt** (94 tiếng Trung, 98 tiếng Anh). Hai bài hát cho mỗi prompt, và bài hát có PER thấp hơn được chấm, như trong bài báo YuE2.

| Mô hình | Tính nhạc SongBench | Trung bình SongBench | Tính nhạc SongEval | Trung bình SongEval | PQ | MuLan | AllMusicCaps | Q3O | PER ↓ |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Flash | **5.743** | **6.582** | **4.231** | **4.291** | 8.205 | 0.449 | **0.433** | **4.791** | 0.0949 |
| Flash, có bản nhạc | 5.659 | 6.517 | 4.217 | 4.273 | 8.218 | 0.452 | 0.431 | 4.729 | **0.0812** |
| YuE2, có bản nhạc | 5.652 | 6.494 | 4.194 | 4.235 | **8.285** | **0.496** | 0.419 | 4.682 | 0.0830 |

Cả hai hàng Flash đều là bản phát hành Mac (MLX, 4-bit). Theo từng prompt, Flash cao hơn YuE2 0.083 ở trung bình SongBench (khoảng 95% từ 0.043 tới 0.122).

Đánh giá trên máy chủ bao gồm trọng số độ sâu cố định ở hai lượt qua (F2) và trọng số huấn luyện ở một, hai và ba lượt qua (L1–L3). Để so sánh giữa các mô hình trong lần chạy này, Flash lấy giá trị **cấp hệ thống** tốt nhất ở mỗi cột trong bốn cài đặt đó. Mỗi nguồn được nêu tên bên dưới. Kết quả Mac ở trên dùng đường suy luận gốc của chúng.

| Flash trên máy chủ, có bản nhạc | Tính nhạc SongBench | Trung bình SongBench | Tính nhạc SongEval | Trung bình SongEval | PQ | MuLan | AllMusicCaps | Q3O | PER ↓ |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Tốt nhất theo từng chỉ số | 5.6768 (L3) | 6.5085 (L3) | 4.2337 (L2) | 4.2881 (L3) | 8.2163 (L1) | 0.4721 (F2) | 0.4338 (L3) | 4.7868 (L1) | 0.0753 (F2) |

**WildSongBench, tốt nhất trong 8**, chọn theo quy tắc của bài báo YuE2 (phụ lục A.3); trung bình ± độ lệch chuẩn trên 1,000 lần lấy mẫu lại các prompt.

| Mô hình | Tính nhạc SongBench | Trung bình SongBench | Tính nhạc SongEval | Trung bình SongEval | PQ | MuLan | AllMusicCaps | Q3O | PER ↓ |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Flash, có bản nhạc | 6.028 ± 0.031 | 6.744 ± 0.028 | **4.301 ± 0.019** | **4.353 ± 0.019** | 8.208 ± 0.017 | 0.469 ± 0.008 | **0.429 ± 0.010** | **4.778 ± 0.041** | 0.113 ± 0.013 |
| YuE2, có bản nhạc | 6.028 ± 0.024 | 6.744 ± 0.020 | 4.254 ± 0.017 | 4.298 ± 0.015 | **8.294 ± 0.011** | **0.502 ± 0.008** | 0.409 ± 0.010 | 4.699 ± 0.047 | 0.117 ± 0.013 |

<a id="ace-song-bench-asb"></a>

### ACE Song Bench (ASB)

[200 prompt đo hiệu năng](../../../../acemusic/data/examples.json) cũng có qua `acemusic examples`. Chúng gồm 160 bài hát có lời bằng 30 ngôn ngữ và 40 bài không lời. Một bài hát cho mỗi prompt và không chọn lọc. PER bao gồm 64 bài hát tiếng Trung và tiếng Anh, hai ngôn ngữ mà bộ chuyển âm vị của nó hỗ trợ.

| Mô hình | Tính nhạc SongBench | Trung bình SongBench | Tính nhạc SongEval | Trung bình SongEval | PQ | MuLan | AllMusicCaps | PER ↓ |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Flash | **5.934** | **6.782** | **4.124** | **4.181** | 8.112 | 0.402 | **0.428** | **0.0907** |
| Flash, có bản nhạc | 5.820 | 6.700 | 4.103 | 4.166 | 8.143 | **0.408** | 0.424 | 0.0993 |
| YuE2 | 5.776 | 6.632 | 4.071 | 4.115 | 8.191 | 0.398 | 0.400 | 0.0932 |
| YuE2, có bản nhạc | 5.778 | 6.633 | 4.039 | 4.087 | **8.191** | 0.407 | 0.406 | 0.0946 |
| ACE-Step 1.5 XL | 4.984 | 5.899 | 3.470 | 3.513 | 7.924 | 0.358 | 0.383 | 0.1213 |

<a id="the-yue2-papers-wildsongbench-tables"></a>

## Các bảng WildSongBench trong bài báo YuE2

Hai bảng dưới đây được chép từ [bài báo YuE2](https://arxiv.org/abs/2609.33757) (bảng 1 và 2), với các hàng của chính chúng tôi thêm ở cuối mỗi bảng để đọc cạnh nhau. Cùng 192 prompt, cùng chỉ số, và cùng quy tắc: bài hát có PER thấp hơn trong hai bài hát cho mỗi prompt. Chúng tôi không chạy các hàng của bài báo.

**Hệ thống lưu trữ trực tuyến** (bảng 1 của bài báo)

| Mô hình | Tính nhạc SongBench | Trung bình SongBench | Tính nhạc SongEval | Trung bình SongEval | PQ | MuLan | AllMusicCaps | Q3O | PER ↓ |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Suno v5 | 5.9918 | 6.8721 | 4.3051 | 4.3579 | 8.1698 | 0.5428 | 0.4353 | 4.5907 | 0.0810 |
| Suno v4.5 | 5.8317 | 6.6995 | 4.3198 | 4.3666 | 8.2541 | 0.5022 | 0.3873 | 4.4149 | 0.0580 |
| Suno v5.5 | 5.8087 | 6.7150 | 4.1497 | 4.2152 | 8.1955 | 0.5089 | 0.3917 | 4.5914 | 0.0596 |
| Suno v6 | 5.6558 | 6.5562 | 4.2635 | 4.3086 | 8.1296 | 0.4916 | 0.4305 | 4.6258 | 0.0758 |
| Suno v6 Wild | 5.5644 | 6.4195 | 4.1716 | 4.2199 | 8.1785 | 0.4999 | 0.4316 | 4.5898 | 0.0745 |
| MM Music 2.6 | 5.4437 | 6.3222 | 4.0560 | 4.0985 | 8.1711 | 0.4251 | 0.3670 | 4.5688 | 0.2455 |
| Mureka 9 | 6.0488 | 6.9377 | 4.3619 | 4.4111 | 8.0226 | 0.4394 | 0.4102 | 4.6368 | 0.1169 |
| YuE2 (bộ giải mã cũ hơn) | 5.9075 | 6.7316 | 4.2151 | 4.2625 | 8.2598 | 0.5068 | 0.4054 | 4.6819 | 0.0844 |
| YuE2, tốt nhất trong 8 (bộ giải mã cũ hơn) | 6.2666 | 6.9632 | 4.2506 | 4.2960 | 8.2714 | 0.5051 | 0.3980 | 4.7009 | 0.0979 |
| *Của chúng tôi:* YuE2 (bộ giải mã hiện tại) | 5.6515 | 6.4936 | 4.1935 | 4.2348 | 8.2848 | 0.4963 | 0.4194 | 4.6824 | 0.0830 |
| *Của chúng tôi:* **Flash** | 5.7430 | 6.5823 | 4.2306 | 4.2908 | 8.2045 | 0.4486 | 0.4330 | 4.7912 | 0.0949 |
| *Của chúng tôi:* **Flash, có bản nhạc** | 5.6587 | 6.5165 | 4.2165 | 4.2732 | 8.2179 | 0.4523 | 0.4312 | 4.7290 | 0.0812 |

**Hệ thống có trọng số công khai** (bảng 2 của bài báo)

| Mô hình | Tính nhạc SongBench | Trung bình SongBench | Tính nhạc SongEval | Trung bình SongEval | PQ | MuLan | AllMusicCaps | Q3O | PER ↓ |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| YuE1 | 4.0847 | 4.9165 | 3.1524 | 3.2150 | 7.8683 | 0.2623 | 0.2882 | 3.7301 | 0.3638 |
| SongBloom | 3.4493 | 4.2350 | 3.2048 | 3.2051 | 8.1539 | 0.2697 | 0.1926 | 3.0287 | 0.1919 |
| LeVo 2 | 5.4590 | 6.3247 | 3.9819 | 4.0234 | 8.3966 | 0.3542 | 0.2680 | 3.9458 | 0.2612 |
| ACE-Step 1.5 | 5.1588 | 6.0118 | 3.8051 | 3.8465 | 8.0518 | 0.4372 | 0.3869 | 4.5809 | 0.0746 |
| HeartMuLa † | 5.4963 | 6.2483 | 4.5329 | 4.5519 | 8.2933 | 0.3823 | 0.2786 | 3.4907 | 0.1071 |
| DiffRhythm 2 | 4.4775 | 5.2428 | 3.4711 | 3.5245 | 7.9782 | 0.3782 | 0.3255 | 4.0870 | 0.1841 |
| Muse | 5.1692 | 6.0349 | 3.7362 | 3.7887 | 8.0517 | 0.3937 | 0.3466 | 4.4038 | 0.3342 |
| MM Music 3 | 5.3482 | 6.2830 | 4.0431 | 4.0994 | 8.2825 | 0.3928 | 0.3609 | 4.4362 | 0.0627 |
| YuE2 (bộ giải mã cũ hơn) | 5.9075 | 6.7316 | 4.2151 | 4.2625 | 8.2598 | 0.5068 | 0.4054 | 4.6819 | 0.0844 |
| YuE2, tốt nhất trong 8 (bộ giải mã cũ hơn) | 6.2666 | 6.9632 | 4.2506 | 4.2960 | 8.2714 | 0.5051 | 0.3980 | 4.7009 | 0.0979 |
| *Của chúng tôi:* YuE2 (bộ giải mã hiện tại) | 5.6515 | 6.4936 | 4.1935 | 4.2348 | 8.2848 | 0.4963 | 0.4194 | 4.6824 | 0.0830 |
| *Của chúng tôi:* YuE2, tốt nhất trong 8 (bộ giải mã hiện tại) | 6.0275 | 6.7437 | 4.2543 | 4.2982 | 8.2936 | 0.5017 | 0.4087 | 4.6992 | 0.1172 |
| *Của chúng tôi:* **Flash** | 5.7430 | 6.5823 | 4.2306 | 4.2908 | 8.2045 | 0.4486 | 0.4330 | 4.7912 | 0.0949 |
| *Của chúng tôi:* **Flash, có bản nhạc** | 5.6587 | 6.5165 | 4.2165 | 4.2732 | 8.2179 | 0.4523 | 0.4312 | 4.7290 | 0.0812 |
| *Của chúng tôi:* **Flash, có bản nhạc, tốt nhất trong 8** | 6.0284 | 6.7444 | 4.3014 | 4.3533 | 8.208 | 0.4686 | 0.4289 | 4.7777 | 0.1131 |

† Bài báo ghi chú rằng HeartMuLa đã dùng SongEval và AudioBox để lọc và xếp hạng dữ liệu tinh chỉnh của nó. Cả hai hàng YuE2 của bài báo đều viết bản nhạc trước.

<a id="yue2s-two-decoders"></a>

### Hai bộ giải mã của YuE2

YuE2 có hai bộ giải mã âm thanh: YuE2-Vae, mà mã đã phát hành dùng mặc định, và YuE2-Vae-legacy cũ hơn. Thẻ mô hình của nó nói điểm đo hệ thống được làm với bản cũ và bản mới nghe hay hơn. SongBench ưa bộ giải mã cũ: trên cùng các latent YuE2, nó chấm cao hơn khoảng 0.2 (6.862 so với 6.632 trên 200 prompt của chúng tôi, 400 bài hát). Đó khoảng bằng khoảng cách giữa 6.73 của bài báo và 6.49 chúng tôi đo được với mã như đã phát hành. Chúng tôi đã chạy mã YuE2 đã phát hành trong một môi trường sạch và đầu ra của nó khớp tham chiếu chính thức từng bit.

Vì vậy có hai cách đọc công bằng, và Flash được so với bộ giải mã hiện tại trong các bảng của chính chúng tôi:

| YuE2 giải mã bằng | Trung bình SongBench của YuE2 | Trung bình SongBench của Flash |
| --- | --- | --- |
| YuE2-Vae, mặc định hiện tại (chúng tôi đo) | 6.494 | 6.582 |
| YuE2-Vae-legacy (bài báo) | 6.732 | 6.582 |

Cùng các latent trên 200 prompt của chúng tôi, chỉ để tham chiếu:

| Mô hình | Tính nhạc SongBench | Trung bình SongBench | Tính nhạc SongEval | Trung bình SongEval | PQ | MuLan | AllMusicCaps | PER ↓ |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| YuE2, bộ giải mã cũ | 6.020 | 6.862 | 4.073 | 4.121 | 8.173 | 0.395 | 0.398 | 0.0875 |
| YuE2, bộ giải mã cũ, có bản nhạc | 6.001 | 6.848 | 4.038 | 4.092 | 8.174 | 0.402 | 0.401 | 0.0945 |

<a id="passes-through-the-core"></a>

<a id="passes-through-the-recurrent-block"></a>

## Số lượt qua khối hồi quy

Mọi hàng dưới đây dùng cùng 192 prompt WildSongBench, lập kế hoạch bản nhạc và chọn ứng viên.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../../images/second-pass-dark.svg">
  <img src="../../../images/second-pass-light.svg" alt="Trung bình SongBench, Q3O và tính nhạc SongBench cho một, hai và ba lượt qua" width="100%">
</picture>

| Trọng số và số lượt qua | Tính nhạc SongBench | Trung bình SongBench | Tính nhạc SongEval | Trung bình SongEval | PQ | MuLan | AllMusicCaps | Q3O | PER ↓ |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Cố định 2 | 5.5861 | 6.4519 | 4.2141 | 4.2773 | 8.1951 | 0.4721 | 0.4296 | 4.7621 | 0.0753 |
| Vòng 1 | 5.6287 | 6.4633 | 4.1994 | 4.2560 | 8.2163 | 0.4652 | 0.4282 | 4.7868 | 0.0925 |
| Vòng 2 | 5.6584 | 6.4840 | 4.2337 | 4.2859 | 8.2067 | 0.4712 | 0.4309 | 4.7409 | 0.0838 |
| Vòng 3 | 5.6768 | 6.5085 | 4.2291 | 4.2881 | 8.2159 | 0.4703 | 0.4338 | 4.7562 | 0.0831 |

Vòng 3 cao nhất ở cả hai cột SongBench, trung bình SongEval và AllMusicCaps, Vòng 2 ở tính nhạc SongEval, và Vòng 1 ở PQ và Q3O. [Thống kê theo từng cấu hình](../../../data/wsb-loop-depth.json) cho phương sai mẫu cấp prompt của mỗi giá trị và khoảng bootstrap của nó cho cả chín chỉ số. PER trong tệp đó tính theo phần trăm.

<a id="speed"></a>

## Tốc độ

Mười prompt cho mỗi máy (các hàng ghi 4 bài hát đã chạy bốn bài), mỗi lần một bài hát, phát trực tuyến, mô hình đã nạp. Hệ số thời gian thực là thời gian cho cả bài hát chia cho độ dài của nó.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../../images/speed-dark.svg">
  <img src="../../../images/speed-light.svg" alt="Thời gian tới âm thanh đầu tiên và hệ số thời gian thực trên mười một máy; mọi máy đều nhanh hơn thời gian thực" width="100%">
</picture>

<p align="center"><sub>Thanh tô đầy: trung bình không có bản nhạc, râu ± một độ lệch chuẩn. Thanh viền: có bản nhạc viết trước. Bảng có mọi lần chạy.</sub></p>

S5000 (với FP8 DiT MLP + bộ giải mã FP16), H20, A800, M5 Max và RX 9070 XT được chạy có bản nhạc. Thanh tô đầy của chúng là cùng các lần chạy đó với thời gian giai đoạn bản nhạc đã trừ ra (2.98 s, 1.44 s, 2.71 s, 4.57 s và 14.95 s): 2.9 s tới âm thanh đầu tiên và hệ số 0.095 trên S5000, 4.4 s và 0.116 trên H20, 5.3 s và 0.159 trên A800, 6.1 s và 0.232 trên M5 Max, 14.1 s và 0.464 trên RX 9070 XT.

| Máy | Backend và độ chính xác | Bản nhạc | Âm thanh đầu tiên, s | Cả bài hát, s | Độ dài bài hát, s | Hệ số thời gian thực ↓ | Token nhạc/s |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Apple M5 Max, 48 GB | MLX, 4-bit | có | 10.7 ± 1.4 | 55.4 ± 16.4 | 220 | 0.252 ± 0.022 | 122 |
| Apple M5 Max, 48 GB | MLX, 8-bit | có | 13.1 ± 1.8 | 64.5 ± 14.0 | 220 | 0.293 ± 0.022 | 105 |
| Apple M5 Max, 48 GB | MLX, 16-bit | có | 16.9 ± 1.3 | 72.0 ± 14.4 | 217 | 0.332 ± 0.018 | 93 |
| Apple M5 Max, 48 GB | MLX, 4-bit, cả bài hát một lần | có | — | 42.1 ± 11.4 | 220 | 0.192 ± 0.007 | 321 |
| RTX 5090, 32 GB | vLLM, INT4 (4 bài hát) | không | 4.4 ± 0.3 | 24.1 ± 5.6 | 188 | 0.127 ± 0.010 | 212 |
| RTX 5090, 32 GB | vLLM, INT4 (4 bài hát) | có | 7.0 ± 1.0 | 26.2 ± 5.3 | 173 | 0.150 ± 0.013 | 196 |
| RTX 4090, 24 GB | vLLM, INT4 (4 bài hát) | không | 5.9 ± 0.5 | 35.9 ± 8.0 | 202 | 0.177 ± 0.012 | 151 |
| RTX 4090, 24 GB | vLLM, INT4 (4 bài hát) | có | 9.2 ± 1.4 | 38.2 ± 10.5 | 189 | 0.201 ± 0.017 | 145 |
| RTX 3080 Ti, 12 GB | vLLM, INT4 (4 bài hát) | không | 6.9 ± 0.7 | 52.1 ± 8.9 | 185 | 0.280 ± 0.020 | 98 |
| RTX 3080 Ti, 12 GB | vLLM, INT4 (4 bài hát) | có | 18.6 ± 0.6 | 67.9 ± 8.0 | 202 | 0.335 ± 0.020 | 99 |
| RTX 5060 Laptop, 8 GB, Windows | vLLM, INT4, chế độ ít bộ nhớ (4 bài hát) | không | 12.0 ± 1.5 | 103.2 ± 21.8 | 182 | 0.564 ± 0.060 | 49 |
| RTX 5060 Laptop, 8 GB, Windows | vLLM, INT4, chế độ ít bộ nhớ (4 bài hát) | có | 31.5 ± 5.4 | 121.7 ± 22.7 | 181 | 0.668 ± 0.058 | 49 |
| RTX 2080 Ti, 11 GB | C++ với CUDA, INT4 (4 bài hát) | không | 9.4 ± 1.0 | 87.6 ± 11.1 | 186 | 0.469 ± 0.038 | 77 |
| RTX 2080 Ti, 11 GB | C++ với CUDA, INT4 (4 bài hát) | có | 22.7 ± 2.8 | 107.5 ± 17.6 | 200 | 0.535 ± 0.035 | 77 |
| NVIDIA A100, 40 GB | vLLM, INT4 (4 bài hát) | không | 6.9 ± 0.5 | 39.3 ± 8.0 | 198 | 0.198 ± 0.009 | 138 |
| NVIDIA A100, 40 GB | vLLM, INT4 (4 bài hát) | có | 17.3 ± 2.1 | 47.9 ± 7.8 | 191 | 0.251 ± 0.016 | 138 |
| NVIDIA H20 | vLLM, INT4 (4 bài hát) | có | 5.9 ± 0.7 | 22.7 ± 4.8 | 184 | 0.123 ± 0.009 | 324 |
| NVIDIA A800, 80 GB | vLLM, INT4 (4 bài hát) | có | 8.0 ± 1.2 | 33.2 ± 5.8 | 192 | 0.172 ± 0.012 | 167 |
| AMD Radeon RX 9070 XT, 16 GB, Linux | vLLM, INT4, PyTorch trên ROCm (4 bài hát) | có | 29.1 ± 3.7 | 109.3 ± 25.8 | 204 | 0.532 ± 0.056 | 62 |
| MTT S5000, 80 GB, Linux | vLLM, BF16, PyTorch trên MUSA (4 bài hát) | có | 14.2 ± 1.6 | 56.1 ± 11.1 | 186 | 0.301 ± 0.015 | 99 |
| MTT S5000, 80 GB, Linux | vLLM, INT4, MUSA (FP8 DiT MLP + bộ giải mã FP16, 4 bài hát) | có | 5.8 ± 0.9 | 21.4 ± 2.5 | 207 | 0.104 ± 0.004 | 293 |
| MTT S5000, 80 GB, Linux | vLLM, FP8, MUSA (FP8 DiT MLP + bộ giải mã FP16, 4 bài hát) | có | 5.9 ± 0.7 | 21.5 ± 1.8 | 194 | 0.111 ± 0.004 | 276 |
| MTT S5000, 80 GB, Linux | vLLM, BF16, MUSA (FP8 DiT MLP + bộ giải mã FP16, 4 bài hát) | có | 6.0 ± 0.4 | 22.1 ± 3.7 | 187 | 0.118 ± 0.006 | 255 |

Để tham chiếu: ACE-Step 1.5 XL qua acestep.cpp trên cùng M5 Max mất 40.7 ± 11.0 s cho một bài hát trọn vẹn (không phát trực tuyến); thẻ mô hình của YuE2 báo 71.0 s cho một bài hát 215 s trên RTX 4090, điều chúng tôi chưa chạy.
