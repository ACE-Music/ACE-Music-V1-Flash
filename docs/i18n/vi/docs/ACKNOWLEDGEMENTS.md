<a id="acknowledgements-and-third-party-code"></a>

# Lời cảm ơn và mã của bên thứ ba

[English](../../../ACKNOWLEDGEMENTS.md) · [简体中文](../../zh/docs/ACKNOWLEDGEMENTS.md) · [日本語](../../ja/docs/ACKNOWLEDGEMENTS.md) · [한국어](../../ko/docs/ACKNOWLEDGEMENTS.md) · Tiếng Việt

<a id="acknowledgements"></a>

## Lời cảm ơn

ACE Music V1 Flash đứng trên công sức của người khác. Xin cảm ơn những người đứng sau:

| Dự án | Mô hình này kế thừa điều gì từ đó |
| --- | --- |
| [Towards Looped Models Done Right](https://arxiv.org/abs/2610.23036), [Part II](https://arxiv.org/abs/2610.06833) và [xLLM-Loop](https://github.com/ifm-ai/xllm-loop) | transformer dạng vòng lặp: một khối prelude, một khối recurrent dùng chung được chạy nhiều hơn một lần với một lần ghi đầu vào trước mỗi lượt, và một khối coda |
| [Qwen3.5](https://huggingface.co/Qwen/Qwen3.5-2B-Base) | kiến trúc mô hình ngôn ngữ 2B mà vòng lặp được dựng vào |
| [DSpark](https://arxiv.org/abs/2607.05147), trong [DeepSpec](https://github.com/deepseek-ai/DeepSpec) | mô hình nháp đề xuất nhiều token cùng lúc |
| [YuE2](https://arxiv.org/abs/2609.33757) ([mã nguồn](https://github.com/multimodal-art-projection/YuE)) | lập kế hoạch bài hát bằng bản nhạc ký hiệu ABC, phương pháp huấn luyện tokenizer âm nhạc của chúng tôi, và WildSongBench |
| [εar-VAE2](https://github.com/Eps-Acoustic-Revolution-Lab/EAR_VAE2) và [εar-VAE](https://github.com/Eps-Acoustic-Revolution-Lab/EAR_VAE) | latent stereo 48 kHz, 128 kênh ở 25 khung hình mỗi giây, mà DiT ghi vào và bộ giải mã audio đọc ra |
| [SheetSage2](https://arxiv.org/abs/2610.05336) và [MERT-v2](https://huggingface.co/m-a-p/MERT-v2-FullSong) | chép lại một bài hát thành bản nhạc mà bản cover đi theo; MERT-v2 là bộ mã hóa âm nhạc nằm dưới nó |
| [ACE-Step 1.5](https://github.com/ace-step/ACE-Step-1.5) | dự án mà dự án này lớn lên từ đó: một bộ lập kế hoạch bằng mô hình ngôn ngữ đặt trước một DiT, chạy cục bộ |
| [flash-linear-attention](https://github.com/fla-org/flash-linear-attention) | các kernel gated delta rule của backend PyTorch |
| [MLX](https://github.com/ml-explore/mlx), [vLLM](https://github.com/vllm-project/vllm), [llama.cpp](https://github.com/ggml-org/llama.cpp) | ba môi trường chạy mà mô hình ngôn ngữ chạy trên đó |

<a id="third-party-code"></a>

## Mã của bên thứ ba

Backend C++ được dựng trên [llama.cpp](https://github.com/ggml-org/llama.cpp) và thư viện ggml của nó (MIT), được tải xuống ở một revision cố định khi bạn build. Một số phần của `src/cpp/src` được chuyển thể từ [acestep.cpp](https://github.com/ServeurpersoCom/acestep.cpp) (MIT, xem `src/cpp/src/acestep.cpp.LICENSE`). Trang web hiển thị bản nhạc bằng [abcjs](https://github.com/paulrosen/abcjs) (MIT). Các bản cover dùng [SheetSage2](https://huggingface.co/m-a-p/SheetSage2) (CC BY-NC 4.0), do bạn tự cài đặt. Ảnh bìa được vẽ bởi [stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp) (MIT), được tải xuống ở một bản phát hành cố định khi bạn cài một mô hình ảnh. Lời bài hát được viết bởi các mô hình chạy trên một bản phát hành cố định của llama.cpp, được tải xuống khi bạn cài một mô hình như vậy. Trình chỉnh sửa đọc các tệp media bằng [Mediabunny](https://github.com/Vanilagy/mediabunny) (MPL-2.0, xem `src/web/vendor/mediabunny.LICENSE`).

<a id="composer-examples"></a>

## Ví dụ trong trình soạn

Bộ sưu tập **Flash** giữ nguyên 200 ví dụ SongBench có đánh số. Các bộ sưu tập bổ sung của trình soạn dùng đầu vào văn bản từ [ACE-Step 1.0](https://github.com/ace-step/ACE-Step/tree/74121a5d8a9af2fd651ba70869e78868442f6329/examples) (Apache 2.0) và [ACE-Step 1.5](https://github.com/ace-step/ACE-Step-1.5/tree/6d467e4b5081ccb0abf1ec1bf4fdf9051a2d34b0/examples) ([thông báo MIT](../../../../src/web/step-examples.LICENSE)). Chúng tôi trích xuất prompt và lời bài hát, thêm nhãn nguồn và suy ra thẻ phong cách từ mô tả. Nhãn ngôn ngữ dùng siêu dữ liệu gốc khi có. Dùng một thẻ chỉ điền phần mô tả và lời bài hát. Nó giữ nguyên mô hình đã chọn và các cài đặt tạo bài hát.

Để đánh giá cục bộ, [WildSongBench](https://huggingface.co/datasets/m-a-p/WildSongBench/tree/e361b85a8d7365d3079fa9647641a87ce3c8c5b5) có thể được nhập từ một bản sao cục bộ của `prompts.jsonl` bằng `python src/tools/import_prompt_examples.py --wsb PATH`. Bản build debug tiếp theo sẽ chứa các prompt này dưới tên **YuE2 · WSB**. Tệp cục bộ này bị Git bỏ qua và bị loại khỏi các bản build phát hành.

<a id="model-logos"></a>

## Logo mô hình

Bộ chọn mô hình ngoại tuyến dùng biểu tượng ứng dụng Flash, [logo dự án ACE-Step](https://github.com/ace-step/ACE-Step-1.5/blob/main/assets/acestep_logo.png) cho cả hai bản phát hành, và [dấu hiệu dự án YuE2](https://map-yue2.github.io/static/brand/yue-mark.svg). Tệp SVG của YuE2 chứa ghi công và giấy phép gốc của nó. Ô ACE-Step 1.0 đảo ngược màu logo để phân biệt hai bản phát hành.
