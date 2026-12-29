<a id="image-models-with-sdcpp"></a>

# Mô hình ảnh với sd.cpp

[English](../../../SDCPP.md) · [简体中文](../../zh/docs/SDCPP.md) · [日本語](../../ja/docs/SDCPP.md) · [한국어](../../ko/docs/SDCPP.md) · Tiếng Việt

[stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp) vẽ [ảnh bìa](APP.md#artwork) của bài hát, các hình ảnh của video âm nhạc và [clip video](APP.md#video-clips-made-by-a-model) ngay trên máy của bạn. Đây là tính năng tùy chọn và hoạt động giống [backend audio.cpp](AUDIOCPP.md): các mô hình của nó nằm trong cùng thư viện, các phiên bản của nó tồn tại song song, và không có gì được cập nhật khi chưa có bạn.

<a id="choose-a-model"></a>

## Chọn một mô hình

Trong ứng dụng desktop, mở **Tệp mô hình** và chọn mục đích sử dụng **Ảnh bìa** hoặc **Tạo video**. Thư viện có 39 mô hình ảnh với 64 kích thước và ba mô hình video; tìm kiếm, khả năng, giấy phép, kích thước, độ phổ biến và ngày phát hành hoạt động như với audio.cpp. Trong trình duyệt, **Đổi ảnh bìa** và **Hình ảnh** › **Video** hiển thị cùng các mô hình đó. Trong terminal:

~~~sh
acemusic picture --list
acemusic picture --install flux2-klein
acemusic picture --install fastwan-5b    # a video model
~~~

Mô hình đầu tiên sẽ kéo theo engine được khuyến nghị. Mọi tệp đều có một revision cố định và được kiểm tra theo SHA-256 của nó. Các bộ mã hóa văn bản và bộ giải mã mà nhiều mô hình dùng chung chỉ được giữ một bản, trong `sd.cpp/` ở thư mục mô hình. Các mô hình mà nhà phát hành yêu cầu bạn chấp nhận điều khoản trên Hugging Face được liệt kê từ các bản sao công khai; giấy phép của chúng vẫn áp dụng, và mỗi thẻ cho biết hình ảnh có được dùng cho mục đích thương mại hay không.

<a id="update-or-roll-back"></a>

## Cập nhật hoặc quay lại phiên bản cũ

ACE Music khuyến nghị một phiên bản engine đã được kiểm thử với các mô hình này. Để dùng phiên bản khác, mở **Cài đặt → Nâng cao · Engine suy luận → Phiên bản sd.cpp** và nhấn **Kiểm tra phiên bản mới hơn**, hoặc trong terminal:

~~~sh
acemusic picture --engines                       # installed and newest published versions
acemusic picture --engine master-1288-addada6    # install it if needed, then draw with it
~~~

Một phiên bản mới là bản phát hành chính thức từ GitHub, được kiểm tra theo SHA-256 mà GitHub công bố cho nó. Nó được cài bên cạnh các phiên bản khác, trong `~/.local/share/acemusic/sdcpp/`, và chỉ được dùng khi bạn chọn nó. Để quay lại, hãy chọn phiên bản trước đó. Ứng dụng chỉ tìm phiên bản khi bạn yêu cầu.

Bản build của chính bạn cũng dùng được: đặt thư mục của nó, kèm `sd-cli` và các thư viện của nó, vào thư mục đó, và nó sẽ xuất hiện trong danh sách. `ACEMUSIC_SD_CLI=/path/to/sd-cli` dùng một chương trình duy nhất và bỏ qua danh sách.

<a id="add-your-own-model"></a>

## Thêm mô hình của riêng bạn

Bất kỳ mô hình nào mà sd.cpp vẽ được đều có thể thêm vào. Đặt trọng số vào `sd.cpp/` trong thư mục mô hình, kèm một công thức bên cạnh chúng:

~~~json
{"name": "My style", "like": "flux2-klein", "files": {"diffusion-model": "my-flux2.gguf"}}
~~~

Lưu dưới tên `my-style.json`, nó được liệt kê là `my-style` trong **Đổi ảnh bìa** và trong `acemusic picture --list`. `like` nêu tên mô hình trong thư viện mà mô hình của bạn được tạo từ đó: số bước, guidance, sampler, bộ mã hóa văn bản và bộ giải mã của nó được dùng, nên chỉ cần nêu tên tệp của riêng bạn. Hãy tải mô hình đó trước. Bất cứ thứ gì bạn viết trong công thức sẽ thay thế giá trị thừa hưởng.

Một mô hình không giống bất kỳ mô hình nào trong thư viện phải tự khai báo mọi thứ:

~~~json
{"name": "My style", "files": {"diffusion-model": "my-flux2.gguf", "llm": "Qwen3-4B-Q4_K_M.gguf", "vae": "flux2-vae.safetensors"}, "steps": 4, "cfg": 1}
~~~

`files` nhận tên các thành phần của sd.cpp: `model` cho một tệp duy nhất, hoặc `diffusion-model` cùng với `llm`, `vae`, `clip_l`, `clip_g`, `t5xxl`, `tokenizer` hoặc `llm_vision`. `steps` và `cfg` là bắt buộc khi không có `like`; hãy lấy chúng từ trang của mô hình. Các trường tùy chọn là `license`, `side` (512 cho các mô hình làm cho hình ảnh nhỏ) và `options` với `sampling-method`, `scheduler`, `sigmas`, `flow-shift`, `guidance`, `extra-sample-args`, `linear-scale` hoặc `attn-scale`. Một công thức không dùng được sẽ được báo kèm lý do ở cùng những nơi đó.

Một số GPU bị tràn với trọng số đã lượng tử hóa và vẽ ra hình ảnh đen hoặc trắng. ACE Music nhận ra hình ảnh trống và vẽ lại với `linear-scale` và `attn-scale` ở `"0.0078125"`. Nếu thay vào đó mô hình của bạn vẽ màu bị hỏng, hãy đặt cả hai trong `options` của nó.

<a id="the-catalog"></a>

## Danh mục

`src/tools/sdcpp/families.json` liệt kê các họ mô hình, giấy phép và cài đặt của chúng. Sau khi thay đổi nó, hoặc để lấy một engine mới hơn, hãy chạy:

~~~sh
python3 src/tools/sdcpp/write_catalog.py --engine master-1282-96eeca1
~~~

Nó hỏi Hugging Face và GitHub về kích thước, checksum, lượt thích và ngày tháng, rồi viết danh mục được biên dịch vào chương trình. Sau đó mọi mô hình mà tệp, cài đặt hoặc engine của nó đã thay đổi đều phải vẽ một hình ảnh để ai đó nhìn vào; một mô hình video thì tạo một clip:

~~~sh
python3 src/tools/sdcpp/check_models.py draw WORK --engine /path/to/sd-cli
python3 src/tools/sdcpp/check_models.py accept WORK --device "NVIDIA H100, Vulkan"
~~~

`checks.json` giữ lại bản ghi, và một bài kiểm thử sẽ thất bại trong khi một mô hình chưa có bản ghi nào cho tệp, cài đặt và engine hiện tại của nó. Hãy lấy cài đặt từ trang của chính engine cho mô hình đó, và đừng bao giờ để một cài đặt nào theo mặc định.
