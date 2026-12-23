# 用 sd.cpp 运行图像模型

[stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp) 在你的电脑上为歌曲画[封面](APP.md#artwork)和音乐视频的画面。它是可选的，用法和 [audio.cpp 后端](AUDIOCPP.md)一致：模型在同一个模型库里，多个版本可以并存，没有你的操作就不会更新。

## 选择模型

桌面应用里，打开「模型文件」，用途选「画图」。模型库里有 39 个图像模型，共 64 种大小；搜索、能力、许可、体积、热度和发布时间的用法都和 audio.cpp 模型一样。在浏览器里，「换封面」列出的是同一批模型。在终端里：

~~~sh
acemusic picture --list
acemusic picture --install flux2-klein
~~~

下载第一个模型时会一起装好推荐的引擎。每个文件都固定了版本，并校验 SHA-256。几个模型共用的文本编码器和解码器只存一份，放在模型目录的 `sd.cpp/` 里。有些模型的发布者要求在 Hugging Face 上先接受条款，目录里用的是公开副本；原许可仍然有效，每张卡片都会标明图片能否商用。

<a id="update-or-roll-back"></a>

## 更新和回退

ACE Music 推荐一个和这些模型一起测试过的引擎版本。想换别的版本，打开「设置 → 高级 → sd.cpp 版本」，点「检查新版本」，或者在终端里：

~~~sh
acemusic picture --engines                       # installed and newest published versions
acemusic picture --engine master-1288-addada6    # install it if needed, then draw with it
~~~

新版本是 GitHub 上的官方发布，会用 GitHub 公布的 SHA-256 校验。它和其他版本并排装在 `~/.local/share/acemusic/sdcpp/`，选中之后才会使用。想退回去，选原来的版本即可。只有你要求时，应用才会查询新版本。

也可以用自己编译的版本：把带有 `sd-cli` 和依赖库的文件夹放进这个目录，它就会出现在列表里。`ACEMUSIC_SD_CLI=/path/to/sd-cli` 则只用指定的程序，不看列表。

## 添加自己的模型

sd.cpp 能画图的模型都可以加进来。把权重放进模型目录的 `sd.cpp/`，旁边放一个配方：

~~~json
{"name": "My style", "files": {"diffusion-model": "my-flux2.gguf", "llm": "Qwen3-4B-Q4_K_M.gguf", "vae": "flux2-vae.safetensors"}, "steps": 4, "cfg": 1}
~~~

存成 `my-style.json` 后，「换封面」和 `acemusic picture --list` 里就会出现 `my-style`。`files` 用 sd.cpp 对各部分的叫法：单文件模型用 `model`，否则用 `diffusion-model`，再配上 `llm`、`vae`、`clip_l`、`clip_g`、`t5xxl`、`tokenizer` 或 `llm_vision`。可选字段有 `license`、`side`（为小图训练的模型填 512），以及 `options`，里面可以写 `sampling-method`、`scheduler`、`sigmas`、`flow-shift`、`guidance` 或 `extra-sample-args`。

## 模型目录

`src/tools/sdcpp/families.json` 列出各个模型家族、许可和参数。改动之后，或者要换用更新的引擎时，运行：

~~~sh
python3 src/tools/sdcpp/write_catalog.py --engine master-1282-96eeca1
~~~

它会向 Hugging Face 和 GitHub 查询大小、校验值、点赞数和日期，写出编译进程序的目录。
