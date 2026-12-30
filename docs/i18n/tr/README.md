<p align="center"><img src="../../images/flash-logo.jpg" alt="ACE Music v1 Flash" width="160"></p>
<h1 align="center">ACE Music V1 Flash</h1>
<h3 align="center">Loop Is All You Need for SOTA Music Generation</h3>
<p align="center">
    <a href="https://acemusic.ai"><img src="https://img.shields.io/badge/ACE%20Music-acemusic.ai-111111" alt="ACE Music"></a>
    <a href="https://arxiv.org/abs/2612.40640"><img src="https://img.shields.io/badge/arXiv-2612.40640-B31B1B?logo=arxiv&logoColor=white" alt="Makale"></a>
    <a href="https://huggingface.co/ACE-Music/ACE-Music-V1-Flash"><img src="https://img.shields.io/badge/Hugging%20Face-model-FFD21E?logo=huggingface&logoColor=black" alt="Hugging Face"></a>
    <a href="https://huggingface.co/spaces/ACE-Music/ACE-Music-V1-Flash"><img src="https://img.shields.io/badge/Hugging%20Face-Space-FFD21E?logo=huggingface&logoColor=black" alt="Hugging Face Space"></a>
    <a href="https://modelscope.cn/models/acemusic/ACE-Music-V1-Flash"><img src="https://img.shields.io/badge/ModelScope-model-624AFF?logo=modelscope&logoColor=white" alt="ModelScope"></a>
    <a href="https://acemusic.ai/acemusic-v1-flash/"><img src="https://img.shields.io/badge/Project-page-2EA44F" alt="Proje sayfası"></a>
    <a href="https://ace-music.github.io/ACE-Music-V1-Flash/"><img src="https://img.shields.io/badge/Docs-guide-EA580C" alt="Belgeler"></a>
    <a href="https://discord.gg/PeWDxrkdj7"><img src="https://img.shields.io/badge/Discord-join-5865F2?logo=discord&logoColor=white" alt="Discord"></a>
</p>

[English](../../../README.md) · [简体中文](../zh/README.md) · [日本語](../ja/README.md) · [한국어](../ko/README.md) · Türkçe

**ACE Music v1 Flash**, ACE Music v1'in özellikle yerel çıkarım için eğitilmiş sürümüdür; ACE Music v1, [AA](https://artificialanalysis.ai/music/leaderboard/vocals) sıralamasında birinci sıradadır. Flash, hızlı çıkarımı [WSB](https://huggingface.co/datasets/m-a-p/WildSongBench) ve [ASB](../../RESULTS.md#ace-song-bench-asb) üzerinde karşılaştırdığımız açık ağırlıklı modeller arasında şarkı kalitesi ve prompt uyumunda en yüksek puanlarla bir araya getirir. [Qwen3.5 2B](https://huggingface.co/Qwen/Qwen3.5-2B-Base) üzerine kuruludur ve [**döngülü transformer**](https://arxiv.org/abs/2610.23036) olacak şekilde değiştirilmiştir; kendi makinenizde şarkıların tamamını, çalma sürelerinden daha hızlı akış halinde üretir. Açık kaynak, ücretsiz, önce yerel. Hiçbir şey kurmak istemezseniz [acemusic.ai](https://acemusic.ai/acemusic-v1-flash/) adresinden çevrimiçi deneyin.

<p align="center">
  <a href="../../MODELS.md"><b>Modeller</b></a> ·
  <a href="#kurulum"><b>Kurulum</b></a> ·
  <a href="#değerlendirme"><b>Değerlendirme</b></a> ·
  <a href="#mimari"><b>Mimari</b></a> ·
  <a href="#belgeler"><b>Belgeler</b></a>
</p>

<p align="center">
  <img src="../../images/overview.png" alt="On bir sistem için WildSongBench genel endeksi ve ilk sese kadar geçen süre: Flash en hızlıdır ve Mureka 9 dışındaki her sistem hem daha yavaş hem de daha düşük puanlıdır" width="56%">
  <a href="https://artificialanalysis.ai/music/leaderboard/vocals"><img src="../../images/aa-vocal-leaderboard.png" alt="Artificial Analysis vokal sıralaması, 3 Aralık 2026: barındırılan ACE Music v1, Elo 1158 ile birinci" width="41%"></a>
</p>

<p align="center">
  <img src="../../images/app-page.webp" alt="Bir açıklama ve söz yazın, Oluştur'a basın, şarkı hâlâ yapılırken dinleyin ve partisyonunu görün" width="100%">
</p>

<p align="center">
  <a href="../../APP.md#the-studio"><img src="../../images/editor-stems.jpg" alt="Bir şarkının parçalarına ayrıldığı düzenleyici: üstte görseli, kendi kanallarında stem'ler ve altta vokalin notaları ile sözleri" width="32%"></a>
  <a href="../../APP.md#spin-new-songs-one-after-another"><img src="../../images/spin.webp" alt="Spin: bir diskten başlayın, City Pop ve bir saksafon ekleyin; sonraki şarkı onu izler" width="32%"></a>
  <a href="../../APP.md#music-videos"><img src="../../images/music-video.webp" alt="Şarkının kendisinden çizilmiş, tek bir müzik videosundan sahneler" width="32%"></a>
</p>

<p align="center">📖 Daha fazla özellik ve adım adım kılavuzlar: <a href="https://ace-music.github.io/ACE-Music-V1-Flash/"><b>belge sitesi</b></a></p>

<a id="models"></a>

Masaüstü uygulaması, [şarkı, konuşma ve ses efektleri için ses modellerini](../../MODELS.md) tek bir çalışma alanında destekler.

### Flash neler yapabilir

- 🎤 **Tek bir prompt'tan bütün bir şarkı.** 10 dakikaya kadar 48 kHz stereo, 30 dilde söylenen veya enstrümantal; bir açıklama ve isteğe bağlı sözlerden.
- ⚡ **Yazılırken duyarsınız.** 4.4 s sonra RTX 5090'da ve 10.7 s sonra M5 Max'te ilk ses; 3 dk 40 s'lik bir şarkı 55 s'de biter.
- 💻 **Donanımınız yeter.** Apple silicon, NVIDIA, AMD, Vulkan veya CPU; 8 GB'lık bir dizüstü GPU'suna kadar. GPU yoksa şarkıları [bir API anahtarıyla çevrimiçi](../../APP.md#songs-made-online) yapın.
- 🎼 **Partisyon sizin düzenlemeniz için.** Flash önce ABC notasyonuyla melodi ve akor yazabilir, değişikliklerinizi izleyebilir ve verdiğiniz bir şarkıyı cover'layabilir. Farklı bir ses için vokali bir oktav kaydırın veya tüm partisyonu transpoze edin.
- 🎚️ **Stem'ler, MIDI ve yeni sesler.** Sizin veya yüklediğiniz herhangi bir şarkıyı audio.cpp modelleriyle vokal, davul, bas ve daha fazlasına ayırın. [Stüdyo kılavuzuna](../../APP.md#the-studio) bakın.
- 📻 **Spin.** Birbiri ardına yeni şarkılar. Dinlerken türü, enstrümanları, ruh halini, sesi veya sözleri değiştirin. [Spin kılavuzuna](../../APP.md#spin-new-songs-one-after-another) bakın.
- 🖼️ **Kapak görseli.** 39 görüntü modelinden biriyle şarkının kapağını bilgisayarınızda çizin. [Kapak görseli](../../APP.md#artwork) bölümüne bakın.
- 🎬 **Müzik videoları.** Şarkının kendisinden çizilen 41 tema veya bilgisayarınızdaki ya da çevrimiçi bir hizmetteki bir video modelinin ürettiği klipler; MP4 olarak 16:9, 9:16 veya 1:1 kaydedilir. [Müzik videoları](../../APP.md#music-videos) bölümüne bakın.
- 🎞️ **Her şey için tek düzenleyici.** Şarkılar, stem'ler, konuşma, sesler, videolar, resimler ve metinler, ihtiyacınız kadar kanalda; klipleri doğrudan zaman çizelgesinde üreten modeller ve birlikte düzenleyebilen yapay zekâ ajanları. [Düzenleyici](../../APP.md#the-editor) bölümüne bakın.
- 🎛️ **Plan · JSON** Ses üretmeden önce bir Flash planını önizleyin. Açıklamayı, dili, tempoyu, tonu, ölçüyü ve süreyi düzenleyin. Girdileri daha sonra yeniden kullanmak için JSON olarak kaydedin.
- 🧰 **Her kullanım için tek program.** `acemusic` bir masaüstü uygulaması, bir web sayfası, bir komut satırı, HTTP API'li bir arka plan hizmeti ve bir ajan becerisidir.

## Kurulum

**Uygulamayı indirin.** [En son sürümde](https://github.com/ACE-Music/ACE-Music-V1-Flash/releases/latest) kurulum dosyaları vardır: macOS için `.dmg`, Windows için kurulum `.exe` veya `.msi`, Linux için `.deb`, `.rpm` veya `.AppImage`. İlk açılış GPU'nuz için yapılandırmayı seçer ve modelleri indirir. En yeni sürümün doğrudan indirmeleri: [macOS (Apple silicon)](https://github.com/ACE-Music/ACE-Music-V1-Flash/releases/latest/download/ACE-Music-macOS-arm64.dmg) · [Windows](https://github.com/ACE-Music/ACE-Music-V1-Flash/releases/latest/download/ACE-Music-Windows-x64-setup.exe) · [Linux AppImage](https://github.com/ACE-Music/ACE-Music-V1-Flash/releases/latest/download/ACE-Music-Linux-x86_64.AppImage). Uygulama ardından kendini günceller.

**macOS'te ilk açılış**

1. `.dmg` dosyasını açın, **ACE Music**'i **Uygulamalar** klasörüne sürükleyin, sonra oradan açın.
2. macOS uygulamayı doğrulayamazsa ve indirmeye güveniyorsanız **Sistem Ayarları → Gizlilik ve Güvenlik** bölümüne gidin, aşağı kaydırın ve **Yine de Aç**'a tıklayın. macOS 14'te Finder'da **ACE Music**'e sağ tıklayıp **Aç**'ı da seçebilirsiniz.

macOS uygulamanın **hasarlı** olduğunu söylerse o kopyayı silin ve yukarıdaki resmi sürümden yeniden indirin. [Apple'ın kılavuzu](https://support.apple.com/en-us/102445)

**Veya bir terminalden kurun.** Tek satır, programı, Python ortamını ve GPU'nuz için modelleri kurar:

```sh
curl -fsSL https://github.com/ACE-Music/ACE-Music-V1-Flash/releases/latest/download/install.sh | sh    # macOS (Apple silicon), Linux (x86-64)
```

```powershell
irm https://github.com/ACE-Music/ACE-Music-V1-Flash/releases/latest/download/install.ps1 | iex         # Windows
```

Ardından 200 yerleşik örnekten biriyle (`acemusic examples` bunları listeler) veya kendi açıklamanızla bir şarkı yapın:

```sh
acemusic run --example 009 -o duet.flac
acemusic run "your description of the song" --lyrics-file lyrics.txt -o song.flac
```

İlk çalıştırma bir arka plan hizmeti başlatır. Sayfa için http://127.0.0.1:23765 adresini açın: şarkıyı geldikçe çalar, partisyonunu gösterir ve her sürümü saklar.

📖 **[Kurulum kılavuzu](../../INSTALL.md)**: her makinenin neye ihtiyaç duyduğu (yaklaşık 13 GB disk, 8 GB GPU belleğinden itibaren), her arka uç ve hassasiyet ile kaynaktan kurulum.

**Promptlar** bölümünde örnekleri kaynağa, dile veya stile göre süzün. Bir örneği seçmek yalnızca açıklamayı ve sözleri değiştirir. Çalma çubuğundaki ses denetimi, dışa aktarılan sesi değiştirmeden çalmayı ayarlar.

## Değerlendirme

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../images/quality-dark.svg">
    <img src="../../images/quality-light.svg" alt="On açık ağırlıklı model için WildSongBench üzerinde SongBench ortalaması: Flash 6.582 ile en yüksek, ardından YuE2 6.494 ile gelir" width="49%">
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../images/control-dark.svg">
    <img src="../../images/control-light.svg" alt="On açık ağırlıklı model için WildSongBench üzerinde Q3O prompt uyumu: Flash 4.791 ile en yüksek, ardından YuE2 4.682 ile gelir" width="49%">
  </picture>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../images/speed-dark.svg">
  <img src="../../images/speed-light.svg" alt="On bir makinede ilk sese kadar geçen süre ve gerçek zaman katsayısı; her biri gerçek zamandan daha hızlıdır" width="100%">
</picture>

- **Genel.** WildSongBench üzerinde Flash, açık ağırlıklı modeller arasında en hızlı ilk sese ve en yüksek genel endekse sahiptir: 83.28; YuE2 makalesindeki gibi hesaplanan kalite ve metin hizalama endekslerinin ortalamasıdır. Yalnızca Mureka 9 daha yüksek puan alır (83.94) ve başlaması 16 s sürer. Girdiler [Sonuçlar](../../RESULTS.md#quality-and-speed-overview) bölümündedir.
- **Kalite.** YuE2 makalesinin kıyaslaması olan WildSongBench üzerinde Flash, açık ağırlıklı modeller arasında en yüksek SongBench puanına sahiptir: 6.582; YuE2'nin 6.494 puanının önündedir.
- **Denetim.** Flash prompt'unu da en yakından izler: 4.791, Q3O üzerinde; burada Qwen3-Omni her şarkının açıklamasına ne kadar uyduğunu puanlar. YuE2 makalesinin tablolarındaki barındırılan veya açık hiçbir sistem daha yüksek puan almaz.
- **Hız.** Ölçtüğümüz her makine bir şarkıyı çalma süresinden daha hızlı yazar: 8 kat daha hızlı (RTX 5090) ile 1.2 kat (16 GB Radeon) arasında.

[Sonuçlar](../../RESULTS.md) YuE2 makalesinin tüm satırları dahil her tabloyu içerir. [Sonuçları yeniden üretme](../../REPRODUCE.md) prompt'ları, tohumları ve puanlayıcıları listeler.

## Mimari

**Döngülü transformer.** Dil modeli Qwen3.5 2B'dir; 24 katmanı 32 olarak kullanılır ve düzen [Towards Looped Models Done Right](https://arxiv.org/abs/2610.23036) çalışmasındaki prelude–recurrent block–coda düzenidir. Ortadaki 8 katman, yani recurrent block, varsayılan olarak token başına iki kez çalışır. Aynı ağırlıklar bir, iki veya üç geçişi destekler. Her geçişten önce bir girdi yazımı, prelude çıktısını önceki geçişten tutulan duruma karıştırır; böylece ikinci geçiş birinciyi iyileştirir. Flash, daha küçük bir modelin ağırlıkları ve belleğiyle daha büyük bir modelin derinliğini elde eder; dizüstü bilgisayarda çalışabilmesi bundandır.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../images/loop-dark.svg">
  <img src="../../images/loop-light.svg" alt="Bir token sekiz prelude katmanından, sekiz recurrent-block katmanından iki kez ve sekiz coda katmanından geçer" width="100%">
</picture>

<p align="center"><sub>Bir token (nokta) 8 prelude katmanından, 8 recurrent-block katmanından iki kez (turuncu) ve 8 coda katmanından geçer.</sub></p>

**Recurrent block üzerinden geçişler.** Varsayılan iki geçiştir. Ağırlıklar üç derinlikte de eğitildi. WildSongBench ortalaması bir, iki ve üç geçişte 6.463, 6.484 ve 6.509'dur.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../images/second-pass-dark.svg">
  <img src="../../images/second-pass-light.svg" alt="Bir, iki ve üç geçişle WildSongBench sonuçları: SongBench ortalaması 6.463, 6.484 ve 6.509; Q3O 4.787, 4.741 ve 4.756; SongBench müzikalite 5.629, 5.658 ve 5.677" width="100%">
</picture>

<p align="center"><sub>Aynı ağırlıklar ve kod çözücü, partisyonlu 192 prompt, prompt başına iki aday. <a href="../../RESULTS.md#passes-through-the-core">Her metrik</a>.</sub></p>

**Prompt'tan sese.** Üç model zincir halinde çalışır ve şarkı hâlâ yazılırken ses akış halinde verilir:

- **Döngülü dil modeli** bir plan, isteğe bağlı ABC notasyonunda bir partisyon, ardından saniyede 25 müzik token'ı yazar.
- **DSpark**, bir taslak model, aynı anda birkaç token önerir; dil modeli kendi örnekleyeceği olanları tutar.
- **2B bir DiT ve bir evrişimli kod çözücü** token'ları her seferinde 30.72 s'lik bir pencereyle sese dönüştürür.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../images/pipeline-dark.svg">
  <img src="../../images/pipeline-light.svg" alt="Açıklama ve sözler dil modelinden, DiT'den ve ses kod çözücüsünden geçer; akış pencereleri örtüşür" width="100%">
</picture>

<p align="center"><sub>Turuncu: dil modeli ve yazdıkları. Mavi: DiT ve ses kod çözücüsü. Alt: akış pencereleri; açık mavi, her pencerenin bir öncekini sürdürmesi için yeniden işlenir.</sub></p>

[Nasıl çalışır](../../HOW_IT_WORKS.md) ayrıntıları içerir.

## Kullanım

| Komut | Ne yapar |
| --- | --- |
| `acemusic run DESCRIPTION` | bir şarkı yapar; `--lyrics-file`, `--duration`, `--seed`, `--abc` (önce bir partisyon yazar), `--cover SONG_OR_FILE`, `-o FILE` |
| `acemusic examples` | 200 örnek prompt, 30 dilde; birini `run --example ID` ile kullanın |
| `acemusic list` / `show SONG` | kitaplık ve bir şarkının planı, sözleri ve partisyonu |
| `acemusic retake SONG --at 30` | ilk 30 s'yi tutar ve geri kalanını yeniden yazar |
| `acemusic replace SONG --from 28 --to 33` | yalnızca o bölümü yeniden yazar |
| `acemusic remix SONG "deep house" --bpm 124` | başka bir stilde yeniden yapar |
| `acemusic run DESCRIPTION --voice SONG --style SONG` | şarkıcıyı veya stili başka bir şarkıdan alır |
| `acemusic export SONG -o song.mp3` | bir şarkıyı FLAC, MP3, WAV, AAC (`.m4a`), Opus veya Ogg Vorbis (`.ogg`) olarak kaydeder |
| `acemusic separate SONG -o stems/` | kurulu bir audio.cpp modeliyle bir şarkıyı stem'lere ayırır |
| `acemusic picture SONG` | kurulu bir görüntü modeliyle bir şarkı için kapak görseli çizer |
| `acemusic service start` / `stop` | modelleri arka planda yükler veya serbest bırakır |
| `acemusic profile` | bu bilgisayarı kıyaslar |
| `acemusic update` | daha yeni bir sürüm yayımlanıp yayımlanmadığını denetler |

Kodlama ajanları, birlikte gelen [skills/acemusic](../../../skills/acemusic/SKILL.md) becerisiyle `acemusic` kurup kullanabilir:

```sh
npx skills add ACE-Music/ACE-Music-V1-Flash
```

Claude Code'da: `/plugin marketplace add ACE-Music/ACE-Music-V1-Flash`, ardından `/plugin install acemusic@acemusic`. Gemini için: `gemini skills install https://github.com/ACE-Music/ACE-Music-V1-Flash.git --path skills/acemusic`.

Uygulamada **Ayarlar** › **Yapay zekâ asistanları** bunu ChatGPT, Claude, Cursor ve Gemini CLI için tek tıkla yapar. Sayfa ayrıca bilgisayarınızdaki bir dil modeliyle [söz ve açıklama yazabilir](../../APP.md#write-lyrics-and-descriptions); düzenleyicide de bunu kullanan bir asistan vardır.

## Belgeler

Aynı kılavuzlara [belge sitesinde](https://ace-music.github.io/ACE-Music-V1-Flash/) göz atmak ve aramak daha kolaydır.

| Belge | Kapsamı |
| --- | --- |
| [Kurulum ve modeller](../../INSTALL.md) | her makine ve hassasiyet, 8 GB kipi, kaynaktan kurulum, modellerin nereye gittiği |
| [İsteğe bağlı audio.cpp arka ucu](../../AUDIOCPP.md) | müzik, konuşma ve ses efektleri için yerel GGUF modelleri, derleme seçimi ve geri alma |
| [sd.cpp ile görüntü modelleri](../../SDCPP.md) | kapak görseli modelleri, kendi ağırlıklarınız, motor sürümleri ve geri alma |
| [Moore Threads GPU'ları](../../MUSA.md) | bir MUSA ortamını elle hazırlama: PyTorch, vLLM ve MATE ile kartın çalıştırdığı hassasiyetler |
| [Komut satırı](../../CLI.md) ve [komut başvurusu](../../../skills/acemusic/references/cli.md) | göreve göre her komut ve her seçenek |
| [Uygulama kılavuzu](../../APP.md) ve [masaüstü istemcisi](../../desktop.md) | sayfa ve masaüstü uygulaması: şarkı yapma, düzenleme ve cover'lama, Spin, Stüdyo, kapak görseli, müzik videoları, kitaplık, ayarlar |
| [HTTP API](../../API.md) | hizmetin kabul ettiği her istek, örneklerle |
| [Cover'lar](../../COVER.md) | bir kaydı veya bir ABC partisyonunu izleme |
| [Prompt yazma](../../PROMPTING.md) | açıklama ve sözlerin nasıl yazılacağı ve bunları geçersiz kılan ayarlar |
| [Nasıl çalışır](../../HOW_IT_WORKS.md) | üç model, döngülü transformer, akış |
| [Sonuçlar](../../RESULTS.md) ve [bunları yeniden üretme](../../REPRODUCE.md) | her kalite ve hız tablosu, YuE2 makalesinin satırları, prompt'lar, tohumlar ve puanlayıcılar |
| [Makinenizi kıyaslayın](../../PROFILE.md) | `acemusic profile` ve nasıl okunacağı |
| [Hygon DCU](../../HYGON_DCU.md) | bir DTK ortamını elle hazırlama: PyTorch, Triton ve vLLM ile kartın çalıştırdığı hassasiyetler |
| [Geliştirme](../../DEVELOPMENT.md) | kaynaktan derleme, klasörler, testler ve iç arayüzler |
| [Teşekkürler ve üçüncü taraf kod](../../ACKNOWLEDGEMENTS.md) | bu modelin üzerine kurulduğu çalışmalar ve içerdiği kodun lisansları |

## Lisans

Bu depodaki kaynak kod [Apache License 2.0](../../../LICENSE) ile lisanslanmıştır. Flash ağırlıkları [ACE Music v1 Flash Community License Agreement](https://huggingface.co/ACE-Music/ACE-Music-V1-Flash/blob/main/LICENSE) altında yayımlanır. Üçüncü taraf bileşenler kendi lisanslarını korur; bunlar [Teşekkürler ve üçüncü taraf kod](../../ACKNOWLEDGEMENTS.md) içinde listelenir. [Model paketleri ve lisanslar](../../catalog/models.md)

## Atıf

Flash çalışmanızda yararlı olursa lütfen şöyle atıf yapın:

```BibTeX
@misc{gong2026acemusicv1flash,
	title={ACE Music v1 Flash: Loop Is All You Need for SOTA Music Generation},
	author={Junmin Gong and Junyan Jiang and Shengyuan Xu and Sen Wang and Yulin Song and Wenxiao Zhao and Jing Guo and Ruibin Yuan},
	year={2026},
	eprint={2612.40640},
	archivePrefix={arXiv},
	primaryClass={cs.SD},
	url={https://arxiv.org/abs/2612.40640}
}
```

Flash; döngülü transformer'lar, Qwen3.5, DSpark, YuE2, εar-VAE2, SheetSage2, ACE-Step 1.5 ve diğerlerinin üzerine kuruludur: [Teşekkürler ve üçüncü taraf kod](../../ACKNOWLEDGEMENTS.md) bölümüne bakın.

## Yıldız geçmişi

<a href="https://www.star-history.com/?repos=ace-music%2Face-music-v1-flash&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=ace-music/ace-music-v1-flash&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=ace-music/ace-music-v1-flash&type=date&legend=top-left" />
   <img alt="Yıldız geçmişi grafiği" src="https://api.star-history.com/chart?repos=ace-music/ace-music-v1-flash&type=date&legend=top-left" />
 </picture>
</a>
