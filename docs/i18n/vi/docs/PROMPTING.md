<a id="prompting-ace-music-v1-flash"></a>

# Viết prompt cho ACE Music V1 Flash

[English](../../../PROMPTING.md) · [简体中文](../../zh/docs/PROMPTING.md) · [日本語](../../ja/docs/PROMPTING.md) · [한국어](../../ko/docs/PROMPTING.md) · Tiếng Việt

Một bài hát được tạo từ hai đoạn văn bản: một **mô tả** (caption) về cách nó nên nghe, và **lời bài hát** tùy chọn kèm các thẻ đoạn. Trang này giải thích mô hình đọc gì, cách viết từng phần, và cài đặt nào sẽ quyết định khi lời lẽ chưa đủ.

200 ví dụ tích hợp sẵn (`acemusic examples`, `acemusic/data/examples.json`) là tài liệu tham khảo tốt nhất: chúng bao gồm 30 ngôn ngữ và 40 bài không lời, và chúng là các prompt của ACE Music SongBench trong [Kết quả](RESULTS.md). Hãy bắt đầu từ một ví dụ gần với điều bạn muốn rồi thay đổi nó.

<a id="what-the-model-reads"></a>

## Mô hình đọc gì

Mô hình ngôn ngữ nhận đúng văn bản này (`acemusic/lm/contract.py`):

```text
# Caption
{your description}

# Lyric
{your lyrics, each line stripped of leading and trailing spaces}
```

Sau đó nó viết một **kế hoạch**: nhịp độ, giọng, số chỉ nhịp, độ dài, ngôn ngữ và cách diễn đạt lại caption của chính nó. Sau đó nó viết một nhạc phổ tùy chọn theo ký hiệu ABC rồi đến phần nhạc. Mọi thứ sau kế hoạch đều bám theo kế hoạch, nên bài hát đi theo hướng kế hoạch của nó đi. Trên terminal, `acemusic run` hiển thị kế hoạch ngay khi nó được viết xong. Sau đó nó nằm trong `acemusic show ID --json`.

Hai giới hạn được áp dụng:

- Mô tả là bắt buộc. Mô tả và lời bài hát cộng lại tối đa **4.096 ký tự**.
- Lời bài hát trống, hoặc chỉ chứa các thẻ như `[Intro]` hay `[Guitar Solo]`, sẽ trở thành `[Instrumental]`: bài hát không có lời hát.

<a id="the-description"></a>

## Mô tả

Hãy nói điều người nghe sẽ nghe thấy. Các caption huấn luyện được viết theo cách đó: thể loại, nhạc cụ, giọng hát, tâm trạng, cấu trúc và âm thanh của bản mix. Các mô tả tốt trong các ví dụ dùng một trong hai dạng, và cả hai đều hiệu quả.

**Một đoạn văn**:

```text
Classic barroom country: bright lead, shuffling drums and upright-style bass walking on the 2 and 4.
Fiddle answers the vocal lines, steel guitar swells in the turnarounds. Male vocals, tight stacked
harmonies on the hook. Energy builds from toe-tap to full line-dance by the final chorus.
```

**Một danh sách thẻ**:

```text
Retrowave, punch drums, crunch guitars, female expressive vocal, background voices,
brass orchestra, saxophone solo, electric guitar solo, staccato strings
```

Những điều nên đưa vào, theo thứ tự tác động đại khái:

1. **Thể loại và phong cách.** Hãy cụ thể: "honky tonk", "synthwave", "metalcore" hay "bossa nova" nói được nhiều hơn "rock" hay "electronic". Một sự pha trộn cũng hiệu quả ("ambient with chiptune undertones").
2. **Giọng hát.** Giới tính, âm vực và cách hát: "soft female vocal", "male tenor, belted chorus", "breathy whispered vocal", "gospel choir backing". Đối với một bài không lời, hãy nói "instrumental" và để trống lời bài hát.
3. **Nhạc cụ.** Nêu tên những nhạc cụ dẫn dắt bài hát ("fingerpicked acoustic guitar, upright bass, brushed drums"). Các nhạc cụ lạ cũng hiệu quả nếu được nêu tên rõ ràng ("oud, guzheng, pan flute").
4. **Tâm trạng và năng lượng.** "warm", "melancholic", "confident and forward-moving", và cách nó thay đổi ("builds to a powerful final chorus").
5. **Sản xuất.** "lo-fi", "clean modern drums", "wide, spacious mix", "vinyl crackle".
6. **Nhịp độ.** "96 BPM" hay "slow ballad tempo". Các từ trong mô tả chỉ là gợi ý. Để cố định nhịp độ, hãy dùng cài đặt được mô tả trong [Cài đặt ghi đè văn bản](#settings-that-override-the-text).

Mô tả của các ví dụ dài từ khoảng 30 đến 600 ký tự, với trung vị khoảng 350. Một hai câu chi tiết cụ thể thường là đủ. Một mô tả dài để lại ít chỗ hơn cho lời bài hát trong giới hạn 4.096 ký tự.

Mẹo:

- Hãy mô tả âm thanh thay vì nêu tên một nghệ sĩ tham chiếu. Các caption huấn luyện mô tả điều được nghe thấy, nên những từ cụ thể về âm thanh là điều mô hình đã học để bám theo.
- Tránh mâu thuẫn như "slow, high-energy dance track". Kế hoạch sẽ giải quyết chúng theo một hướng, và không phải lúc nào cũng theo hướng bạn định.
- Mô tả có thể bằng bất kỳ ngôn ngữ nào, nhưng các ví dụ và caption huấn luyện chủ yếu bằng tiếng Anh. Mô tả bằng tiếng Anh kèm lời bài hát bằng ngôn ngữ của bài hát là kết hợp an toàn nhất.

<a id="lyrics"></a>

## Lời bài hát

Viết lời bài hát thành các dòng, gom thành các đoạn, mỗi đoạn bắt đầu bằng một thẻ trong ngoặc vuông:

```text
[Intro - Driving Piano Rhythm, Clean Drums]
Hey hey hey hey

[Verse 1 - Male Lead, Tight Bass, Piano Comping]
今天就要出发
鼓点已经敲响

[Pre-Chorus - Guitar Accents, Snare Build]
不用想太多 也不必解释

[Chorus - Full Band, Confident Male Vocals, Bright Guitars]
今天就要出发 让步伐来回答

[Guitar Solo - Electric Guitar, Punch Drums]

[Outro - Piano Fades Out]
```

<a id="section-tags"></a>

### Thẻ đoạn

Các thẻ được dùng nhiều nhất trong các ví dụ là `[Intro]`, `[Verse 1]`, `[Verse 2]`, `[Pre-Chorus]`, `[Chorus]`, `[Post-Chorus]`, `[Bridge]`, `[Breakdown]`, `[Instrumental Break]`, `[Guitar Solo]`, `[Interlude]`, `[Final Chorus]` và `[Outro]`.

- **Thêm một ghi chú phối khí ngắn sau dấu gạch ngang**: `[Chorus - Full Band, Stacked Harmonies]`, `[Verse 1 - Whispered Female Vocal, Piano Only]`. Đây là cách lời bài hát huấn luyện được gắn thẻ, và là cách trực tiếp nhất để định hình từng phần của bài hát: trống vào ở đâu, ai hát, đoạn solo nằm ở đâu.
- **Các đoạn không có dòng lời là các đoạn nhạc không lời**: `[Guitar Solo - Twangy Telecaster Lick]` trên dòng riêng của nó sẽ cho một đoạn solo ở đó.
- **Đánh số các phiên khúc lặp lại** (`[Verse 1]`, `[Verse 2]`) và lặp lại lời điệp khúc ở nơi điệp khúc trở lại. Mô hình hát điều được viết; nó không lặp lại một điệp khúc bạn chỉ viết một lần.
- **Bài không lời** vẫn có thể có cấu trúc: một danh sách thẻ không có dòng hát, như ví dụ dưới đây, sẽ đặt thứ tự các đoạn.

```text
[Intro - Talkbox Synth Lead over Filtered Beat]

[Groove A - Driving G-Funk Beat, Rolling Bass]

[Hook - Bright Synth Whistle Lead, Claps]

[Breakdown - Bass and Kick Only]

[Outro - Beat Drops Out, Synth Tail]
```

<a id="lines"></a>

### Các dòng lời

- Viết các dòng hát như cách chúng nên được hát: mỗi dòng một cụm, bằng ngôn ngữ của bài hát. Mô hình nhận diện ngôn ngữ từ lời bài hát và viết nó vào kế hoạch; bài hát có thể bằng bất kỳ ngôn ngữ nào trong khoảng 30 ngôn ngữ.
- Giọng bè và ad-lib nằm trong ngoặc đơn: `(Aaaah-ah-ah)`, `(oh yeah)`.
- Các tiếng hát đệm được viết ra đầy đủ: `Whoo-ee!`, `Aaaaah`, `Na na na`.
- Giữ các dòng dễ hát: các dòng có độ dài tương tự trong một đoạn, và không có dòng quá dài. Một dòng quá dài sẽ bị hát vội.
- Bỏ qua các chỉ dẫn sân khấu không phải thẻ, và các ký tự không nhằm để hát, như số thứ tự hay emoji.

<a id="length"></a>

### Độ dài

Lượng lời bài hát và số đoạn quyết định độ dài của bài hát khi không có độ dài nào được đưa ra: kế hoạch chọn một độ dài vừa với điều được viết, tối thiểu 30 giây. Với `--duration`, hãy viết lượng lời bài hát vừa đủ đại khái: một bài pop 3 phút thường có hai phiên khúc, một đoạn tiền điệp khúc, hai hoặc ba điệp khúc và một đoạn bridge. Lời bài hát không vừa với độ dài có thể bị hát vội hoặc không được hát hết; lời bài hát quá ngắn để lại các đoạn nhạc không lời dài.

<a id="settings-that-override-the-text"></a>

## Cài đặt ghi đè văn bản

Các từ trong mô tả là gợi ý cho kế hoạch. Các cài đặt này viết giá trị thẳng vào kế hoạch, và nhịp độ, giọng cùng số chỉ nhịp vào cả phần đầu của nhạc phổ, nên mọi thứ sau đó đều bám theo:

| Điều gì | Dòng lệnh | HTTP API / trang web |
| --- | --- | --- |
| Độ dài | `--duration 180` (giây, tối đa 600) | `duration`, `max_duration` |
| Nhịp độ | | `bpm` |
| Giọng | | `keyscale`, viết là `"B♭ major"` hay `"F# minor"` |
| Số chỉ nhịp | | `timesignature`: `3/4`, `6/8`, hoặc chỉ số phách mỗi ô nhịp (`3`, `4`, `6`) |
| Nhạc phổ trước | `--abc` | `abc: true` |
| Bám theo một nhạc phổ | `--score song.abc` | `score` |
| Seed | `--seed 42` | `seed` |

Trang web có các ô cho tất cả những điều này trong các tùy chọn của nó. [API](API.md) liệt kê mọi trường.

- Hãy cố định nhịp độ, giọng hoặc số chỉ nhịp khi chúng quan trọng, thay vì mô tả chúng bằng lời.
- Mô hình có thể kết thúc một bài hát sớm hơn một chút so với độ dài yêu cầu; kết quả báo độ dài thực tế.
- **`--abc`** viết một nhạc phổ (giai điệu và hợp âm theo ký hiệu ABC) trước phần nhạc. Nhạc phổ có thể được lưu dưới dạng `.abc`, MIDI hoặc MusicXML, và nó có thể được chỉnh sửa rồi đưa lại bằng `--score` để giữ một giai điệu trong khi thay đổi phong cách.
- **Seed.** Mỗi seed là một bài hát khác nhau cho cùng một prompt. Khi một prompt gần đúng, hãy thử vài seed trước khi viết lại nó. Một seed chỉ tái tạo một bài hát với cùng trọng số, backend, độ chính xác và mức đồng thời.
- **Lấy mẫu** (`sampling` trong HTTP API và trang web) được đặt theo từng giai đoạn: kế hoạch, nhạc phổ và nhạc. Các mặc định là các cài đặt đã được đánh giá; chỉ thay đổi chúng để thử nghiệm. Nhiệt độ nhạc thấp hơn cho các bài hát an toàn hơn, lặp lại nhiều hơn; nhiệt độ cao hơn cho nhiều đa dạng hơn và nhiều lỗi hơn.

<a id="covers-and-retakes"></a>

## Bản cover và retake

- **Bản cover** (`--cover song.mp3`): giai điệu và hợp âm của bản gốc được giữ qua nhạc phổ của nó, và mọi thứ khác đến từ mô tả của bạn. Chỉ mô tả phong cách, giọng hát và nhạc cụ mới; bản cover lấy độ dài của bản gốc, và lời bài hát của nó khi bạn không đưa lời nào. Xem [Bản cover](COVER.md).
- **Retake** (`acemusic retake ID --at 30`): giữ bài hát đến điểm đó và viết lại phần còn lại với một seed mới. Dùng nó khi một bài hát bắt đầu tốt rồi đi sai về sau.
- **Replace** (`acemusic replace ID --from 28.5 --to 33`): chỉ viết lại phần đó. Dùng nó cho một dòng lời tệ hoặc một đoạn bridge yếu; `--lyrics-file` thay đổi lời. Xem [hướng dẫn CLI](CLI.md).
- **Remix** (`acemusic remix ID "style" --bpm 124`): giữ giai điệu và lời, thay đổi phong cách. Mô tả được dùng nguyên văn từng chữ, nên hãy nêu tên trống, bass và các nhạc cụ chính. Xem [hướng dẫn CLI](CLI.md#remixes).
- **Giọng hát và phong cách** (`--voice ID`, `--style ID`): lấy ca sĩ hoặc phong cách từ một bài hát khác. Cũng hãy mô tả cùng loại giọng hát và phong cách bằng lời. Xem [hướng dẫn CLI](CLI.md#voice-and-style-references).

<a id="checklist"></a>

## Danh sách kiểm tra

- [ ] Mô tả nêu tên thể loại, giọng hát, các nhạc cụ chính và tâm trạng, không mâu thuẫn.
- [ ] Lời bài hát nằm trong các đoạn có thẻ, và các đoạn chính có ghi chú phối khí ngắn.
- [ ] Các điệp khúc lặp lại được viết ra đầy đủ mỗi lần.
- [ ] Có đủ lời bài hát cho độ dài bạn muốn, hoặc bạn đặt `--duration`.
- [ ] Nhịp độ, giọng hoặc số chỉ nhịp phải chính xác được đặt thành giá trị, không phải lời lẽ.
- [ ] Mô tả và lời bài hát cộng lại dưới 4.096 ký tự.
- [ ] Thử vài seed trước khi viết lại một prompt gần đúng.
