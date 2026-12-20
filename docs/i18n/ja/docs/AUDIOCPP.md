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

[固定のコミット](https://github.com/0xShug0/audio.cpp/commit/97ec89001d49c9b51e4f15d659e5175195c04af7) をビルドし、モデルの SHA-256 を確認します。既存の設定は保持します。Flash では `flash-q8` と `flash-f16` も選べます。Supertonic は CPU を使います。[Flash 用パッチ](../../../../src/tools/audiocpp/natural-duration.patch)により、長さが空欄ならモデル自身が曲を計画し、終了トークンまで生成します。非対応ビルドでは長さの指定が必要です。他のモデルでは各モデルの既定値を使います。

## 更新と復元

信頼できる上流コミットの完全な 40 桁のハッシュを `COMMIT` に設定します。ビルド時には外部のコードを実行します。アプリが自動でこのエンジンを更新することはありません。

~~~sh
python3 src/tools/audiocpp/install.py --backend metal --revision "$COMMIT"
~~~

各版は `~/.local/share/acemusic/audiocpp/<先頭 12 桁>` に共存します。設定の詳細項目で推論バックエンドを **audio.cpp** にして、**audio.cpp のバージョン** を開きます。ビルドとモデルを選び、保存して再起動します。推奨版に戻すには `97ec89001d49` を選びます。同一コミットを別の構成で使うには `--build-id` を指定します。モデル、デバイス、`/v1/models?include_params=true` と生成 API に対応した版が必要です。使える項目は版によって変わります。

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

`kind` は `music`、`tts`、`sfx`、`sep`（[ステム分離](#stem-separation)）のいずれか、`mode` は `offline`（既定）または `streaming` です。用途ごとに設定ファイルを分けます。テキスト入力による生成に対応するモデルが対象です。画面には検証できる設定だけを表示します。独自の入力を使うモデルには追加の対応が必要です。

<a id="stem-separation"></a>

## ステム分離

分離モデルは、ライブラリの曲（生成した曲またはアップロードした曲）をステムに分けます。生成モデルを置き換えることはありません。サービスは曲ごとに分離用の設定ファイルで専用の audio.cpp サーバーを起動し、モデルの入力サンプルレートで曲を送り、ステムが返ってきたら停止します。ステムは 48 kHz ステレオ 24-bit FLAC として曲とともに保存されます。ページの[スタジオ](APP.md#the-studio)で開くか、`acemusic separate SONG -o DIR` を使います。

| `--add` | ファミリー | ステム | ダウンロード | ライセンス |
| --- | --- | --- | --- | --- |
| `htdemucs` | `htdemucs` | ドラム、ベース、その他、ボーカル | 62 MB | MIT |
| `htdemucs-6s` | `htdemucs_6stems` | 上記の 4 種とギター、ピアノ | 42 MB | MIT |
| `bs-roformer-sw` | `bs_roformer` | ベース、ドラム、その他、ボーカル、ギター、ピアノ | 188 MB | 不明：チェックポイントの公開者が明記していません |
| `bs-roformer` | `bs_roformer` | ボーカルと伴奏 | 173 MB | GGUF リポジトリの記載では Apache-2.0。出典は不明 |
| `mel-roformer` | `mel_band_roformer` | チェックポイントの定義による | 252 MB | MIT |
| `dbs` | `dbs` | 音楽、効果音、音声（映画や動画のサウンドトラック向け） | 19 MB | Apache-2.0 |

ページとコマンドは、モデルを選ぶ場所でそれぞれのライセンスを表示します。Apple M5 Max（48 GB、Metal、固定ビルド、Q8 重み）で 172 秒の曲を使って測定したところ、HTDemucs は 7.8 秒でピークメモリ 2.0 GB、BS-RoFormer-SW は 34.7 秒で 4.0 GB でした。240 秒の曲ではそれぞれ 10.9 秒と 51.4 秒でした。実行したのはこの 2 つだけで、他のモデルはパッケージの情報を載せています。

分離用の設定ファイルでは `kind` を `sep` にし、任意で `sample_rate`（モデルが読み込むサンプルレート、既定 44100）を指定します。`sep` タスクに対応する audio.cpp のファミリーなら、今後のものも含めて同じ方法で使えます。設定ファイルを作るとスタジオのモデル一覧に表示されます。任意の `license` 文字列はモデルの横に表示されます。指定しない場合、アプリがファミリーのライセンスを把握していればそれを表示します。分離用の設定ファイルが生成モデルとして選択肢に出ることはありません。

ピークがフルスケールを超えるステムは、すべて同じ低いレベルで保存し、その値を `scale` として記録します。`1 / scale` を掛けると、ステムの合計は元の曲に戻ります。172 秒の曲では、ステムの合計とミックスの SNR は 31.2 dB（HTDemucs）と 31.5 dB（BS-RoFormer-SW）でした。差はモデル自体の残差です。

## CLI と API

~~~sh
acemusic serve --models "$HOME/Downloads/ace_music_weights" --audiocpp flash-q4
~~~

`--audiocpp-version ID` でビルドを指定します。起動時にモデルを指定すると画面での切り替えは無効です。`ACEMUSIC_AUDIOCPP_SERVER` に信頼できる実行ファイルの絶対パスを設定すると、その版を優先します。`GET /api/info` の `audio_kind` と `audiocpp_fields` で対応機能を確認できます。`moss-sfx` で `POST /api/sessions` に送る例です。

~~~json
{"caption":"Rain on a wooden roof","audiocpp_options":{"num_steps":100,"negative_prompt":"voices"}}
~~~

サービスは専用プロセスを管理します。ストリーミング設定では再生を無効にしても分割受信します。一時停止すると子プロセスが終了します。再開時は同じシードで再計算し、保存済み部分とサンプルが一致した場合のみ追記します。異なる場合は新規生成してください。
