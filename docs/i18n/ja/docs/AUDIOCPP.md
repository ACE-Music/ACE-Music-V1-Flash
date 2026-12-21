# オプションの audio.cpp バックエンド

標準では推奨の自動選択を使います。[audio.cpp](https://github.com/0xShug0/audio.cpp) を導入すると、作成画面のモデル一覧が用途別に分かれます。処理がないときにモデルを選び、サービスの再起動を確認してください。同時に読み込むモデルは一つです。

| 用途 | 例 | 入力と設定 |
| --- | --- | --- |
| 音楽 | Flash Q4 | 説明、対応する場合は歌詞、サンプリング、ストリーミング |
| 読み上げ | Supertonic 3 | 本文、声、速度、ステップ数 |
| 効果音 | MOSS-SoundEffect v2 | 音の説明、除外する音、ステップ数、ガイダンス、長さ |

下書きは用途別に保持し、ライブラリと書き出し機能は共通です。出力は 48 kHz ステレオに変換します。カバー、LoRA、楽譜編集、途中からの再生成には対応する標準モデルを選んでください。文字起こしと声のクローンには対応していません。[ステム分離](#stem-separation)は選択中のモデルとは別に動きます。

## デスクトップの設定

Apple シリコンでは Metal、Windows と Linux では CPU エンジンを用意しています。CUDA 用の互換ビルドは別途インストールできます。アプリ内の SHA-256 でエンジンを検証します。エンジンと重みのライセンスは別々です。 [モデルパッケージとライセンス](../../../catalog/models.md)

[モデルガイド](MODELS.md)に従ってカードから導入できます。容量が分かる場合は合計を表示し、それ以外はダウンロード開始時に確認します。失敗したら Hugging Face へのアクセスを確認し、再試行してください。自分でビルドする場合は次の手順を使います。

## ソースからインストール

Python 3.11 以上、Git、CMake 3.20 以上、Ninja、GPU に対応した C++ 開発環境を用意します。プロジェクトのルートで `--models` を設定画面のモデルフォルダーに合わせます。NVIDIA では CUDA 開発ツールを用意し、`metal` を `cuda` に変更します。モデルのライセンスと[サイズ](../../../../src/tools/audiocpp/catalog.json)を確認し、必要な `--add` だけ残してください。

~~~sh
python3 src/tools/audiocpp/install.py --backend metal --models "$HOME/Downloads/ace_music_weights" --add flash-q4 --add supertonic --add moss-sfx
~~~

[固定のコミット](https://github.com/0xShug0/audio.cpp/commit/b677fc9b75177cc4cafb23a0912c0668f74039ee) をビルドし、モデルの SHA-256 を確認します。既存の設定は保持します。Flash では `flash-q8` と `flash-f16` も選べます。Supertonic は CPU を使います。[Flash 用パッチ](../../../../src/tools/audiocpp/natural-duration.patch)により、長さが空欄ならモデル自身が曲を計画し、終了トークンまで生成します。非対応ビルドでは長さの指定が必要です。他のモデルでは各モデルの既定値を使います。もう一つの[進捗パッチ](../../../../src/tools/audiocpp/task-progress.patch)により、分離・採譜・声質変換モデルが処理し終えたチャンク、ウィンドウ、区間の数をスタジオに表示できます。パッチのないビルドでは経過時間だけを表示し、割合は出しません。

## 更新と復元

信頼できる上流コミットの完全な 40 桁のハッシュを `COMMIT` に設定します。ビルド時には外部のコードを実行します。アプリが自動でこのエンジンを更新することはありません。

~~~sh
python3 src/tools/audiocpp/install.py --backend metal --revision "$COMMIT"
~~~

各版は `~/.local/share/acemusic/audiocpp/<先頭 12 桁>` に共存します。設定の詳細項目で推論バックエンドを **audio.cpp** にして、**audio.cpp のバージョン** を開きます。ビルドとモデルを選び、保存して再起動します。推奨版に戻すには `d6a633d1fdc0` を選びます。同一コミットを別の構成で使うには `--build-id` を指定します。モデル、デバイス、`/v1/models?include_params=true` と生成 API に対応した版が必要です。使える項目は版によって変わります。

## 互換モデルの追加

モデルフォルダーに `audio.cpp/<id>.json` を作成します。ID は英数字、ハイフン、アンダースコアで 1～64 文字です。GGUF ファイルまたはモデルフォルダーを設定ファイルからの相対パスか絶対パスで指定します。ビルド時に `--families` で上流のファミリー名をコンマ区切りで指定できます。

~~~json
{
  "family": "moss_soundeffect",
  "kind": "sfx",
  "backend": "metal",
  "path": "moss-soundeffect-v2-q8_0.gguf"
}
~~~

`kind` は `music`、`tts`、`sfx`、`sep`（[ステム分離](#stem-separation)）、または `midi`、`svc`、`svs`（[スタジオのツール](#studio-tools)）のいずれか、`mode` は `offline`（既定）または `streaming` です。用途ごとに設定ファイルを分けます。テキスト入力による生成に対応するモデルが対象です。画面には検証できる設定だけを表示します。独自の入力を使うモデルには追加の対応が必要です。

<a id="stem-separation"></a>

## ステム分離

分離モデルは、ライブラリの曲（生成した曲またはアップロードした曲）をステムに分けます。生成モデルを置き換えることはありません。サービスは曲ごとに分離用の設定ファイルで専用の audio.cpp サーバーを起動し、モデルの入力サンプルレートで曲を送り、ステムが返ってきたら停止します。ステムは約 200 kbit/s の 48 kHz ステレオ Opus として曲とともに保存され、ダウンロード時には曲のダウンロード形式に変換されます。ページの[スタジオ](APP.md#the-studio)で開くか、`acemusic separate SONG -o DIR` を使います。

| `--add` | ファミリー | ステム | ダウンロード | ライセンス |
| --- | --- | --- | --- | --- |
| `htdemucs` | `htdemucs` | ドラム、ベース、その他、ボーカル | 62 MB | MIT |
| `htdemucs-6s` | `htdemucs_6stems` | 上記の 4 種とギター、ピアノ | 42 MB | MIT |
| `bs-roformer-sw` | `bs_roformer` | ベース、ドラム、その他、ボーカル、ギター、ピアノ | 188 MB | 不明：チェックポイントの公開者が明記していません |
| `bs-roformer` | `bs_roformer` | ボーカルと伴奏 | 173 MB | GGUF リポジトリの記載では Apache-2.0。出典は不明 |
| `mel-roformer` | `mel_band_roformer` | チェックポイントの定義による | 252 MB | MIT |
| `dbs` | `dbs` | 音楽、効果音、音声、モノラル（映画や動画のサウンドトラック向け） | 19 MB | Apache-2.0 |

ページとコマンドは、モデルを選ぶ場所でそれぞれのライセンスを表示します。172 秒の曲と固定ビルドを使い、モデルを 1 つずつ実行して測定しました。時間は分離そのものにかかった時間、メモリはモデルプロセスのピーク（Mac では常駐メモリ、H100 では GPU メモリ）です。

| モデル | Apple M5 Max、Metal | NVIDIA H100 80 GB、CUDA 13.1 |
| --- | --- | --- |
| `htdemucs` | 7.8 秒、2.0 GB | 7.5 秒、1.2 GB |
| `htdemucs-6s` | 12.7 秒、2.7 GB | 9.6 秒、1.2 GB |
| `bs-roformer-sw` | 34.7 秒、4.0 GB | 16.2 秒、2.0 GB |
| `bs-roformer` | 86.1 秒、1.0 GB | 21.7 秒、1.9 GB |
| `mel-roformer` | 19.0 秒、0.8 GB | 8.5 秒、1.8 GB |
| `dbs` | 52.6 秒、1.3 GB | 40.3 秒、1.3 GB |

Mac では、240 秒の曲で HTDemucs が 10.9 秒、BS-RoFormer-SW が 51.4 秒でした。DBS はモノラルのサウンドトラックを分離します。3 つのトラックはモノラルなので、合計はモノラルのミックスとは一致します（この曲では SNR 26.4 dB）が、ステレオのミックスとは一致しません。

分離用の設定ファイルでは `kind` を `sep` にし、任意で `sample_rate`（モデルが読み込むサンプルレート、既定 44100）を指定します。`sep` タスクに対応する audio.cpp のファミリーなら、今後のものも含めて同じ方法で使えます。設定ファイルを作るとスタジオのモデル一覧に表示されます。任意の `license` 文字列はモデルの横に表示されます。指定しない場合、アプリがファミリーのライセンスを把握していればそれを表示します。分離用の設定ファイルが生成モデルとして選択肢に出ることはありません。

ピークがフルスケールを超えるステムは、すべて同じ低いレベルで保存し、その値を `scale` として記録します。`1 / scale` を掛けると、ステムの合計は元の曲に戻ります。172 秒の曲では、エンコード前のステムの合計とミックスの SNR は 31.2 dB（HTDemucs）と 31.5 dB（BS-RoFormer-SW）で、差はモデル自体の残差です。Opus で保存すると、HTDemucs の 4 つのステムの合計とミックスの SNR は 22.4 dB になります。Opus は聞こえる部分を保ち、波形そのものは保たないためです。他のステレオモデルは同じ方法で 20.5〜22.1 dB でした。

`install.py` による CUDA ビルドは、そのマシンの GPU 向けにコンパイルされます。audio.cpp のビルドの既定のリストには A100 と H100 向けの PTX しかなく、これはプログラムの起動時にドライバーがコンパイルします。CUDA ツールキットより古いドライバーではこれができず、サーバーは最初の GPU 演算で `the provided PTX was compiled with an unsupported toolchain` を出して止まります。他の GPU 向けにビルドするには `CUDAARCHS` を設定します。

<a id="studio-tools"></a>

## スタジオのツール

スタジオでは、曲のトラックに対してさらに 3 種類の audio.cpp モデルを実行します。分離と同じく、どれも 1 つのタスクのためだけに専用の audio.cpp サーバーで動き、生成モデルを置き換えることはありません。同時に動くのはこうしたモデル 1 つだけです。

| `--add` | ファミリー | 種類 | ダウンロード | ライセンス |
| --- | --- | --- | --- | --- |
| `rosvot` | `rosvot` | `midi`：声が歌う音符 | 456 MB | Apache-2.0 (checkpoints), MIT (code) |
| `muscriptor` | `muscriptor` | `midi`：楽器とドラム | 412 MB | CC-BY-NC-4.0 (non-commercial) |
| `dettato` | `dettato` | `midi`：楽器とドラム | 75 MB | Apache-2.0 |
| `sheetsage2-cpp` | `sheetsage2` | `midi`：ボーカルのメロディーと楽器のライン 1 本 | 2708 MB | CC-BY-NC-4.0 (non-commercial) |
| `soulx-svc` | `soulx_singer` | `svc`：声質変換 | 1594 MB | Apache-2.0 |
| `seed-vc` | `seed_vc` | `svc`：声質変換 | 3121 MB | GPL-3.0 |
| `soulx-svs` | `soulx_singer` | `svs`：歌声合成 | 1174 MB | Apache-2.0 |

設定ファイルでは `kind` を `midi`、`svc`、`svs` のいずれかにし、任意で `sample_rate` と `license` を指定します。そのタスクに対応するファミリーならスタジオの一覧に表示されます。使い方は[アプリガイド](APP.md#the-studio)にあります。ライセンスはモデルが作るものに適用されます。歌声合成は ROSVOT で音符を読み取るので、両方のモデルが必要です。また中国語の歌詞は Python パッケージ pypinyin で読み取ります。デスクトップアプリは `soulx-svs` をダウンロードしたとき、または最初の歌声合成のときに、自分の環境へ pypinyin を追加します。チェックアウトから使う場合は `acemusic[singing]` をインストールしてください。

- **採譜**はトラックごとに MIDI ファイルを書き出します。ROSVOT が一度に読めるのは約 160 秒までなので、それより長いトラックは静かな箇所で最大 150 秒ずつに切って処理し、つなぎ合わせます。SheetSage2 は MIDI ファイルではなくタイミング付きの音符を返し、それがボーカルのメロディーと楽器のラインの 2 つのパートになります。
- **声質変換**は参考の声の中で最も音の大きい 30 秒を使います。Seed-VC がタイミングを保てるのは約 25 秒以内なので、10 ms ずつ重なる 25 秒の区間ごとに処理し、無音の区間は飛ばします。SoulX-Singer はトラック全体を一度に変換します。結果は元のボーカルのレベルに合わせます。
- **歌声合成**は ROSVOT でボーカルの音符と言葉の位置を読み取り、新しい歌詞をフレーズごとにそこへ割り振り、参考の中の 6〜16 秒のフレーズ 1 つの声で SoulX-Singer に歌わせます。歌詞は中国語と oh、yeah、la などの掛け声です。

172 秒の曲とビルド `d6a633d1fdc0` を使い、サービス経由でモデルを 1 つずつ実行して測定しました。時間にはモデルの読み込みも含まれます。メモリはモデルプロセスのピークで、Mac では常駐メモリ、H100 では GPU メモリです。

| タスク | モデル | トラック | Apple M5 Max、Metal | NVIDIA H100 80 GB、CUDA |
| --- | --- | --- | --- | --- |
| 採譜 | ROSVOT | ボーカル | 38.8 秒、1.7 GB | 6.5 秒、3.6 GB |
| 採譜 | MuScriptor small | その他 | 12.7 秒、1.1 GB | 13.5 秒、1.2 GB |
| 採譜 | MuScriptor medium | その他 | 26.6 秒、2.4 GB | 27.7 秒、2.1 GB |
| 採譜 | MuScriptor large | その他 | 未実行 | 58.8 秒、6.7 GB |
| 採譜 | dettato | ドラム | 17.6 秒、4.1 GB | 8.7 秒、2.9 GB |
| 採譜 | dettato | 曲全体 | 17.9 秒、4.2 GB | 7.4 秒、3.0 GB |
| 採譜 | SheetSage2 | 曲全体 | 15.0 秒、5.4 GB | 12.0 秒、7.6 GB |
| 声質変換 | SoulX-Singer | ボーカル | 171.5 秒、2.6 GB（60 秒のクリップ） | 42.5 秒、4.4 GB |
| 声質変換 | Seed-VC | ボーカル | 437 秒 | 106 秒、4.7 GB |
| 歌声合成 | ROSVOT と SoulX-Singer | ボーカル | 130〜169 秒、2.0 GB | 29〜47 秒、2.6〜3.6 GB |

どちらのマシンでも、同じトラックからは数個の差でほぼ同じ音符が得られました。ROSVOT は 387 と 388、ドラムの dettato は 1487 と 1490、SheetSage2 はどちらもメロディー 326 音と楽器 181 音です。変換した歌声と合成した歌声は元と同じ長さで、音量の時間変化も元に沿っています（エンベロープの相関は変換で 0.91〜0.94、合成で 0.79〜0.83）。元が無音の箇所では、歌っている部分のレベルより 21〜39 dB 低くなります（新しい歌詞では一部の音節が動くため 21 dB）。

## CLI と API

~~~sh
acemusic serve --models "$HOME/Downloads/ace_music_weights" --audiocpp flash-q4
~~~

`--audiocpp-version ID` でビルドを指定します。起動時にモデルを指定すると画面での切り替えは無効です。`ACEMUSIC_AUDIOCPP_SERVER` に信頼できる実行ファイルの絶対パスを設定すると、その版を優先します。`GET /api/info` の `audio_kind` と `audiocpp_fields` で対応機能を確認できます。`moss-sfx` で `POST /api/sessions` に送る例です。

~~~json
{"caption":"Rain on a wooden roof","audiocpp_options":{"num_steps":100,"negative_prompt":"voices"}}
~~~

サービスは専用プロセスを管理します。ストリーミング設定では再生を無効にしても分割受信します。一時停止すると子プロセスが終了します。再開時は同じシードで再計算し、保存済み部分とサンプルが一致した場合のみ追記します。異なる場合は新規生成してください。
