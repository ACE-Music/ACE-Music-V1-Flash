# sd.cpp で画像モデルを使う

[stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp) は、曲の[アートワーク](APP.md#artwork)とミュージックビデオの絵をこのコンピュータで描きます。導入は任意で、使い方は [audio.cpp バックエンド](AUDIOCPP.md)と同じです。モデルは同じライブラリに並び、複数のバージョンを並べて置けて、勝手に更新されることはありません。

## モデルを選ぶ

デスクトップアプリでは「モデルファイル」を開き、用途で「画像」を選びます。39 種類の画像モデルが 64 通りのサイズであり、検索、機能、ライセンス、サイズ、人気、公開日は audio.cpp のモデルと同じように使えます。ブラウザでは「アートワークを変更」に同じモデルが並びます。ターミナルでは次のとおりです。

~~~sh
acemusic picture --list
acemusic picture --install flux2-klein
~~~

最初のモデルと一緒に推奨のエンジンも入ります。どのファイルもリビジョンを固定し、SHA-256 で検証します。複数のモデルが共有するテキストエンコーダーとデコーダーは、モデルフォルダーの `sd.cpp/` に 1 つだけ保存します。Hugging Face で規約への同意が必要なモデルは公開コピーから取得しますが、元のライセンスは適用されます。画像を商用に使えるかどうかは各カードに表示します。

<a id="update-or-roll-back"></a>

## 更新と巻き戻し

ACE Music は、これらのモデルと一緒に試したエンジンのバージョンを 1 つ推奨しています。別のバージョンを使うには、「設定 → 詳細設定 → sd.cpp のバージョン」で「新しいバージョンを確認」を押すか、ターミナルで次を実行します。

~~~sh
acemusic picture --engines                       # installed and newest published versions
acemusic picture --engine master-1288-addada6    # install it if needed, then draw with it
~~~

新しいバージョンは GitHub の公式リリースで、GitHub が公開する SHA-256 で検証します。`~/.local/share/acemusic/sdcpp/` にほかのバージョンと並べて入り、選ぶまでは使われません。戻すときは前のバージョンを選びます。新しいバージョンを調べるのは、操作したときだけです。

自分でビルドしたものも使えます。`sd-cli` とライブラリが入ったフォルダーをこの場所に置くと、一覧に出ます。`ACEMUSIC_SD_CLI=/path/to/sd-cli` を設定すると、一覧を使わず、そのプログラムだけを使います。

## 自分のモデルを加える

sd.cpp で描けるモデルなら何でも加えられます。重みをモデルフォルダーの `sd.cpp/` に置き、隣にレシピを置きます。

~~~json
{"name": "My style", "files": {"diffusion-model": "my-flux2.gguf", "llm": "Qwen3-4B-Q4_K_M.gguf", "vae": "flux2-vae.safetensors"}, "steps": 4, "cfg": 1}
~~~

`my-style.json` として保存すると、「アートワークを変更」と `acemusic picture --list` に `my-style` が出ます。`files` には sd.cpp での各部分の名前を使います。1 ファイルのモデルは `model`、それ以外は `diffusion-model` に `llm`、`vae`、`clip_l`、`clip_g`、`t5xxl`、`tokenizer`、`llm_vision` を組み合わせます。任意の項目は `license`、`side`（小さな画像向けのモデルは 512）、`options`（`sampling-method`、`scheduler`、`sigmas`、`flow-shift`、`guidance`、`extra-sample-args`）です。

## カタログ

`src/tools/sdcpp/families.json` に、モデルの系列、ライセンス、設定があります。変更したとき、または新しいエンジンに替えるときは次を実行します。

~~~sh
python3 src/tools/sdcpp/write_catalog.py --engine master-1282-96eeca1
~~~

Hugging Face と GitHub にサイズ、チェックサム、いいね数、日付を問い合わせ、プログラムに組み込むカタログを書き出します。
