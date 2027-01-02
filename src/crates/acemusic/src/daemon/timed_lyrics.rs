//! The lyrics of a song with the time each line is sung, to follow them on the page and as an
//! LRC file.
//!
//! A recognizer hears words and their times in the voice of the song (`lyrics/TRACK.json`, the
//! file the editor's transcription writes too). Here those words are laid on the lyrics the song
//! was made from, which are right where the recognizer misheard. Beside them only the times that
//! somebody entered are kept (`timed-lyrics.json`): lyrics that are changed afterwards, and a song
//! transcribed in the editor, have their times at once.
use super::{App, api::Reply, stems};
use anyhow::{Context, Result, ensure};
use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::ops::Range;
use std::path::Path;
use std::sync::{Arc, Mutex};

/// The lines whose beginning somebody entered, in the folder of the song.
const ENTERED: &str = "timed-lyrics.json";

/// Words further apart than this belong to different places of the song, in seconds.
const APART: f64 = 4.0;
/// A pause after a line that an LRC file shows as an empty line, in seconds.
const PAUSE: f64 = 4.0;

struct Heard {
    text: String,
    start: f64,
    end: f64,
}

/// One line of the lyrics that is sung. `row` counts all lines of the text, tags and empty ones
/// too. An `estimated` line was not heard itself: its time follows from the lines around it. The
/// beginning of an `entered` one is what somebody wrote or marked.
#[derive(Debug, Clone, PartialEq)]
struct Line {
    row: usize,
    text: String,
    start: f64,
    end: f64,
    estimated: bool,
    entered: bool,
    /// Its words as they are written, each with its beginning.
    words: Vec<(f64, String)>,
}

/// A section of the song, such as `[Chorus]`: from its tag to the next one.
#[derive(Debug, Clone, PartialEq)]
struct Section {
    row: usize,
    text: String,
    start: f64,
    end: f64,
    estimated: bool,
}

/// A script written without spaces, or with spaces a recognizer sets elsewhere: each character
/// counts for itself.
fn wide(c: char) -> bool {
    matches!(u32::from(c), 0x0E00..=0x0EFF | 0x1000..=0x109F | 0x1780..=0x17FF | 0x3040..=0x30FF
        | 0x3400..=0x9FFF | 0xAC00..=0xD7AF | 0xF900..=0xFAFF | 0x20000..=0x3FFFF)
}

/// The words of a text as they are compared, small letters without marks, and where each stands.
fn parts(text: &str) -> Vec<(String, Range<usize>)> {
    let mut found: Vec<(String, Range<usize>)> = Vec::new();
    let mut open = false;
    for (at, whole) in text.char_indices() {
        let place = at..at + whole.len_utf8();
        for c in whole.to_lowercase() {
            let c = match u32::from(c) {
                full @ 0xFF01..=0xFF5E => char::from_u32(full - 0xFEE0).unwrap_or(c),
                katakana @ 0x30A1..=0x30F6 => char::from_u32(katakana - 0x60).unwrap_or(c),
                _ => c,
            };
            if matches!(c, '\'' | '’') {
                continue;
            }
            if !c.is_alphanumeric() {
                open = false;
            } else if let Some((word, range)) = found.last_mut().filter(|_| open && !wide(c)) {
                word.push(c);
                range.end = place.end;
            } else {
                found.push((c.to_string(), place.clone()));
                open = !wide(c);
            }
        }
    }
    found
}

/// The words of a text as they are compared.
fn words(text: &str) -> Vec<String> {
    parts(text).into_iter().map(|(word, _)| word).collect()
}

/// What the recognizer heard, in the same words; one it wrote together shares its time out.
fn heard(list: &Value) -> Vec<Heard> {
    let mut found: Vec<Heard> = Vec::new();
    for item in list.as_array().into_iter().flatten() {
        let (Some(start), Some(end)) = (item["start"].as_f64(), item["end"].as_f64()) else {
            continue;
        };
        let parts = words(item["word"].as_str().unwrap_or_default());
        let each = (end - start).max(0.0) / parts.len().max(1) as f64;
        for (index, text) in parts.into_iter().enumerate() {
            let start = start + each * index as f64;
            found.push(Heard {
                text,
                start,
                end: start + each,
            });
        }
    }
    found
}

/// How much a heard word is the written one: 2 when it is, 1 when it sounds as if, else 0.
fn alike(written: &str, heard: &str) -> usize {
    if written == heard {
        return 2;
    }
    let (a, b): (Vec<char>, Vec<char>) = (written.chars().collect(), heard.chars().collect());
    let longest = a.len().max(b.len());
    if longest < 3 {
        return 0;
    }
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for (i, x) in a.iter().enumerate() {
        let mut corner = row[0];
        row[0] = i + 1;
        for (j, y) in b.iter().enumerate() {
            let changed = corner + usize::from(x != y);
            corner = row[j + 1];
            row[j + 1] = changed.min(corner + 1).min(row[j] + 1);
        }
    }
    usize::from(row[b.len()] * 2 <= longest)
}

/// The heard word each written word goes with, in order, and how much they are alike.
///
/// This is the best alignment of the two texts with affine gaps, so that a verse that was not
/// sung, or was sung twice, is left out as a whole and not scattered over the song.
fn pairs(written: &[String], heard: &[Heard]) -> Vec<Option<(usize, usize)>> {
    const OPEN: i32 = -10;
    const MORE: i32 = -1;
    const NEVER: i32 = i32::MIN / 2;
    // The last step: a pair, a written word nobody sang, a heard word nobody wrote.
    const PAIR: usize = 0;
    const UNSUNG: usize = 1;
    const EXTRA: usize = 2;
    let width = heard.len() + 1;
    let best = |cell: [i32; 3]| {
        // Of two places that fit as well the earlier one counts: what is left over comes last.
        let mut at = UNSUNG;
        for step in [EXTRA, PAIR] {
            if cell[step] > cell[at] {
                at = step;
            }
        }
        (cell[at], at)
    };
    let mut from = vec![[0u8; 3]; (written.len() + 1) * width];
    let mut above = vec![[NEVER; 3]; width];
    above[0][PAIR] = 0;
    for j in 1..width {
        above[j][EXTRA] = if j == 1 {
            OPEN
        } else {
            above[j - 1][EXTRA] + MORE
        };
        from[j][EXTRA] = if j == 1 { PAIR } else { EXTRA } as u8;
    }
    for (i, word) in written.iter().enumerate() {
        let mut row = vec![[NEVER; 3]; width];
        for j in 0..width {
            let step = &mut from[(i + 1) * width + j];
            if j > 0 {
                let (score, at) = best(above[j - 1]);
                row[j][PAIR] = score + [-5, 10, 20][alike(word, &heard[j - 1].text)];
                step[PAIR] = at as u8;
                let mut left = row[j - 1].map(|score| score + OPEN);
                left[EXTRA] = row[j - 1][EXTRA] + MORE;
                let (score, at) = best(left);
                row[j][EXTRA] = score;
                step[EXTRA] = at as u8;
            }
            let mut up = above[j].map(|score| score + OPEN);
            up[UNSUNG] = above[j][UNSUNG] + MORE;
            let (score, at) = best(up);
            row[j][UNSUNG] = score;
            step[UNSUNG] = at as u8;
        }
        above = row;
    }
    let mut found = vec![None; written.len()];
    let (mut i, mut j) = (written.len(), heard.len());
    let (_, mut step) = best(above[j]);
    while i > 0 || j > 0 {
        let before = from[i * width + j][step] as usize;
        match step {
            PAIR => {
                (i, j) = (i - 1, j - 1);
                found[i] = Some((j, alike(&written[i], &heard[j].text)));
            }
            UNSUNG => i -= 1,
            _ => j -= 1,
        }
        step = before;
    }
    found
}

/// The lines of the lyrics that are words to sing: (row, stanza, text, in brackets as a whole).
/// A tag such as `[Chorus]` or an empty line begins a new stanza.
fn sung(lyrics: &str) -> Vec<(usize, usize, String, bool)> {
    let mut stanza = 0;
    let mut found = Vec::new();
    for (row, line) in lines_of(lyrics).enumerate() {
        let mut text = String::new();
        let mut depth = 0usize;
        for c in line.chars() {
            match c {
                '[' | '【' | '［' => depth += 1,
                ']' | '】' | '］' => depth = depth.saturating_sub(1),
                _ if depth == 0 => text.push(c),
                _ => {}
            }
        }
        let text = text.trim().to_owned();
        if words(&text).is_empty() {
            stanza += 1;
            continue;
        }
        let aside = text.starts_with(['(', '（']) && text.ends_with([')', '）']);
        found.push((row, stanza, text, aside));
    }
    found
}

/// The rows of the lyrics as the page shows them.
fn lines_of(lyrics: &str) -> impl Iterator<Item = &str> {
    lyrics.trim().split('\n')
}

/// Where a line is sung after what was heard of it: its densest part, for a word of it may also
/// turn up far away. The second value says whether enough of it was heard to be sure.
fn place(
    pairs: &[Option<(usize, usize)>],
    heard: &[Heard],
    after: f64,
) -> Option<(f64, f64, bool)> {
    let found: Vec<(usize, usize, usize)> = pairs
        .iter()
        .enumerate()
        .filter_map(|(at, pair)| pair.map(|(word, alike)| (at, word, alike)))
        .collect();
    let weight = |part: &[(usize, usize, usize)]| part.iter().map(|(.., alike)| alike).sum();
    let part = found
        .chunk_by(|(_, one, _), (_, next, _)| heard[*next].start - heard[*one].end <= APART)
        .rev()
        .max_by_key(|part| (weight(part), part.len()))?;
    let weight: usize = weight(part);
    let sure = weight * 3 >= pairs.len() * 2;
    if !sure && part.len() * 2 < pairs.len() {
        return None;
    }
    let ((first, begin, _), (last, finish, _)) = (part[0], part[part.len() - 1]);
    let (start, end) = (heard[begin].start, heard[finish].end);
    // The first and last words may not have been heard: they take as long as the others.
    let word = ((end - start) / (last - first + 1) as f64).clamp(0.1, 0.6);
    let start = (start - word * first as f64).max(after.min(start));
    Some((start, end + word * (pairs.len() - 1 - last) as f64, sure))
}

/// The lines of the lyrics with their times. Those nobody sang are left out. What somebody
/// `entered` for a row counts, and what was heard elsewhere than between two such lines does not.
fn timed(lyrics: &str, heard: &[Heard], length: f64, entered: &BTreeMap<usize, f64>) -> Vec<Line> {
    let sung = sung(lyrics);
    let written: Vec<Vec<String>> = sung.iter().map(|(_, _, text, _)| words(text)).collect();
    let pairs = pairs(&written.concat(), heard);
    let mut times: Vec<Option<(f64, f64, bool)>> = Vec::with_capacity(sung.len());
    let (mut at, mut after) = (0, 0.0);
    let mut own = Vec::with_capacity(sung.len());
    for line in &written {
        let pairs = &pairs[at..at + line.len()];
        let time = place(pairs, heard, after);
        after = time.map_or(after, |(_, end, _)| end);
        at += line.len();
        times.push(time);
        own.push((pairs, time));
    }
    let by_hand: Vec<Option<f64>> = (sung.iter())
        .map(|(row, ..)| entered.get(row).copied())
        .collect();
    enter(&by_hand, &mut times);
    // Words that were heard, but not as these, count between lines that are sure.
    let sure = |time: &Option<(f64, f64, bool)>| time.is_some_and(|(.., sure)| sure);
    let (first, last) = (times.iter().position(sure), times.iter().rposition(sure));
    for (index, time) in times.iter_mut().enumerate() {
        if !sure(time) && !(first < Some(index) && Some(index) < last) {
            *time = None;
        }
    }
    estimate(&sung, &mut times, length);
    let usual = pace(&sung, &times).unwrap_or(PAUSE);
    let mut lines: Vec<Line> = sung
        .into_iter()
        .zip(times)
        .zip(by_hand)
        .zip(&own)
        .filter_map(|((((row, _, text, _), time), by_hand), (pairs, was))| {
            let (start, end, sure) = time?;
            Some(Line {
                row,
                // A line that was moved by hand takes its words along.
                words: starts(pairs, heard, *was, start)
                    .into_iter()
                    .zip(parts(&text))
                    .map(|(start, (_, place))| (start, text[place].to_owned()))
                    .collect(),
                text,
                start,
                // Nobody heard how long a line is that was entered where there was none.
                end: if end > start { end } else { start + usual },
                estimated: !sure,
                entered: by_hand.is_some(),
            })
        })
        .collect();
    for index in 1..lines.len() {
        let start = lines[index].start.max(lines[index - 1].start);
        lines[index].start = start;
        lines[index].end = lines[index].end.max(start);
        lines[index - 1].end = lines[index - 1].end.min(start);
    }
    for line in &mut lines {
        spread(line);
    }
    lines
}

/// When the words of a line that begins at `start` were heard, NaN for one that was not. `was` is
/// where the line was heard; a word of it may also have turned up far away.
fn starts(
    pairs: &[Option<(usize, usize)>],
    heard: &[Heard],
    was: Option<(f64, f64, bool)>,
    start: f64,
) -> Vec<f64> {
    pairs
        .iter()
        .map(|pair| {
            let (from, to, _) = was?;
            let word = heard[pair.as_ref()?.0].start;
            (from..=to).contains(&word).then_some(word - from + start)
        })
        .map(|word| word.unwrap_or(f64::NAN))
        .collect()
}

/// Give the words of a line that were not heard a time between the others, and keep all in order.
fn spread(line: &mut Line) {
    let count = line.words.len();
    let mut last = (0, line.start);
    for index in 0..count {
        if !line.words[index].0.is_nan() {
            last = (index, line.words[index].0.clamp(last.1, line.end));
            line.words[index].0 = last.1;
            continue;
        }
        if index == 0 {
            line.words[0].0 = line.start;
            continue;
        }
        let (next, until) = (index..count)
            .find(|at| !line.words[*at].0.is_nan())
            .map_or((count, line.end), |at| (at, line.words[at].0));
        let step = (until.clamp(last.1, line.end) - last.1) / (next - last.0) as f64;
        last = (index, last.1 + step);
        line.words[index].0 = last.1;
    }
}

/// What the tags of sections are called, as the beginning of a word. Songs are written in many
/// languages, and a tag often goes on: `[Verse 2 - soft piano]`, `[Final Chorus]`.
const SECTIONS: &[&str] = &[
    "intro",
    "verse",
    "vers",
    "chorus",
    "prechorus",
    "postchorus",
    "refrain",
    "hook",
    "bridge",
    "interlude",
    "instrumental",
    "break",
    "solo",
    "drop",
    "buildup",
    "build",
    "outro",
    "coda",
    "couplet",
    "pont",
    "strophe",
    "brücke",
    "zwischenspiel",
    "zwischenteil",
    "estrofa",
    "estribillo",
    "coro",
    "precoro",
    "puente",
    "interludio",
    "refrão",
    "ponte",
    "strofa",
    "ritornello",
    "bait",
    "reff",
    "nakarat",
    "köprü",
    "kıta",
    "куплет",
    "припев",
    "предприпев",
    "бридж",
    "проигрыш",
    "вступление",
    "интро",
    "аутро",
    "концовка",
    "соло",
    "مقدمة",
    "المقدمة",
    "مقطع",
    "المقطع",
    "لازمة",
    "اللازمة",
    "كورس",
    "الكورس",
    "جسر",
    "الجسر",
    "فاصل",
    "خاتمة",
    "الخاتمة",
    "मुखड़ा",
    "अंतरा",
    "कोरस",
    "điệp",
    "phiên",
    "dạo",
];
/// The same where words are written without spaces or joined to others.
const JOINED: &[&str] = &[
    "前奏",
    "主歌",
    "副歌",
    "导歌",
    "導歌",
    "桥段",
    "橋段",
    "过门",
    "過門",
    "间奏",
    "間奏",
    "尾奏",
    "尾声",
    "尾聲",
    "独奏",
    "獨奏",
    "独唱",
    "イントロ",
    "メロ",
    "サビ",
    "ブリッジ",
    "ソロ",
    "アウトロ",
    "ヴァース",
    "コーラス",
    "인트로",
    "벌스",
    "후렴",
    "코러스",
    "브릿지",
    "브리지",
    "간주",
    "아웃트로",
    "솔로",
    "훅",
];

/// The tag a row begins with, without its brackets.
fn tag(row: &str) -> Option<&str> {
    let row = row.trim_start_matches(|c: char| c.is_whitespace() || unseen(c));
    let inside = row.strip_prefix(['[', '【', '［'])?;
    let inside = inside.split([']', '】', '］']).next()?;
    let text = inside.trim_matches(|c: char| c.is_whitespace() || unseen(c) || "[【［".contains(c));
    (!words(text).is_empty()).then_some(text)
}

/// Characters that are written but not seen.
fn unseen(c: char) -> bool {
    matches!(u32::from(c), 0x200B..=0x200F | 0x202A..=0x202E | 0x2060..=0x2069 | 0xFEFF)
}

/// Whether a tag names a section, and not how it is sung or played: what stands before the
/// first ":" or " - " says it, as in `[Chorus - male & female vocals]` or `[Piano fades out]`.
fn names_section(tag: &str) -> bool {
    let tag: String = (tag.chars().flat_map(char::to_lowercase))
        .filter(|c| !unseen(*c))
        .collect();
    let head = [":", "：", " - ", " – ", " — ", ",", "，", "(", "（", "|"]
        .iter()
        .fold(tag.as_str(), |head, mark| {
            head.split(mark).next().unwrap_or(head)
        });
    JOINED.iter().any(|name| head.contains(name))
        || head
            .split(|c: char| c.is_whitespace() || matches!(c, '-' | '/' | '&' | '+' | '_' | '.'))
            .any(|word| {
                let word = word.trim_end_matches(|c: char| c.is_numeric());
                SECTIONS.contains(&word)
                    || word
                        .strip_suffix('s')
                        .is_some_and(|one| SECTIONS.contains(&one))
            })
}

/// The sections of the lyrics in time, as their order and the times of the lines tell.
///
/// One with words begins with the first of them that is sung. One without, such as an intro or a
/// solo, fills the time between its neighbours. Where there is no such time it was not played.
fn sections(lyrics: &str, lines: &[Line], length: f64) -> Vec<Section> {
    const LEAST: f64 = 1.0;
    if lines.is_empty() {
        return Vec::new();
    }
    let sung = sung(lyrics);
    let tags: Vec<(usize, &str)> = (lines_of(lyrics).enumerate())
        .filter_map(|(row, text)| Some((row, tag(text)?)))
        .collect();
    let within = |from: usize, to: usize| {
        let all = sung
            .iter()
            .filter(move |(row, .., aside)| (from..to).contains(row) && !aside);
        all.count()
    };
    let mut known: Vec<(usize, &str)> = (tags.iter().copied())
        .filter(|(_, text)| names_section(text))
        .collect();
    if known.is_empty() {
        // Names nobody foresaw: a tag with words of its own.
        let after = |at: usize| tags.get(at + 1).map_or(usize::MAX, |(row, _)| *row);
        known = (tags.iter().copied().enumerate())
            .filter(|(at, (row, _))| within(*row, after(*at)) > 0)
            .map(|(_, tag)| tag)
            .collect();
    }
    let usual = {
        let mut long: Vec<f64> = lines.iter().map(|line| line.end - line.start).collect();
        long.sort_by(f64::total_cmp);
        long[long.len() / 2].max(LEAST)
    };
    // (first row, row after the last, lines to sing, its timed lines)
    let parts: Vec<(usize, usize, usize, Range<usize>)> = (0..known.len())
        .map(|at| {
            let from = known[at].0;
            let to = known.get(at + 1).map_or(usize::MAX, |(row, _)| *row);
            let first = lines.partition_point(|line| line.row < from);
            let last = lines.partition_point(|line| line.row < to);
            (from, to, within(from, to), first..last)
        })
        .collect();
    let mut found: Vec<Option<(f64, bool)>> = vec![None; known.len()];
    let mut at = 0;
    while at < known.len() {
        let (from, _, _, ref own) = parts[at];
        if let Some(line) = lines[own.clone()].first() {
            // The first line to sing may not have been heard, and the section begins before it.
            let first = (sung.iter()).find(|(row, .., aside)| *row >= from && !aside);
            let whole = first.is_some_and(|(row, ..)| *row == line.row) && !line.estimated;
            found[at] = Some((line.start, !whole));
            at += 1;
            continue;
        }
        let next = (at..known.len())
            .find(|at| !parts[*at].3.is_empty())
            .unwrap_or(known.len());
        let before = parts[at].3.start.checked_sub(1);
        let begin = before.map_or(0.0, |line| lines[line].end);
        let until = lines
            .get(parts[at].3.start)
            .map_or(length, |line| line.start);
        let room = until - begin;
        // Lines nobody heard take the time of as many others, if there is half as much.
        let needs = |at: usize| parts[at].2 as f64 * usual;
        let mut here: Vec<usize> = (at..next).collect();
        if here.iter().map(|at| needs(*at)).sum::<f64>() / 2.0 > room {
            here.retain(|at| parts[*at].2 == 0);
        }
        let played = here.iter().filter(|at| parts[**at].2 == 0).count();
        let needed: f64 = here.iter().map(|at| needs(*at)).sum();
        // Before the first line there is always something, however short.
        if !here.is_empty() && (room >= LEAST * here.len() as f64 || before.is_none() && room > 0.0)
        {
            let (scale, rest) = if played == 0 {
                (room / needed, 0.0)
            } else {
                let scale = (room * 0.8 / needed).min(1.0);
                (scale, (room - needed * scale) / played as f64)
            };
            let mut start = begin;
            for (count, one) in here.iter().enumerate() {
                found[*one] = Some((start, here.len() > 1 && count > 0 || parts[*one].2 > 0));
                start += if parts[*one].2 == 0 {
                    rest
                } else {
                    needs(*one) * scale
                };
            }
        }
        at = next;
    }
    let mut sections: Vec<Section> = (known.iter().zip(found))
        .filter_map(|((row, text), time)| {
            let (start, estimated) = time?;
            Some(Section {
                row: *row,
                text: (*text).to_owned(),
                start,
                end: length.max(start),
                estimated,
            })
        })
        .collect();
    for index in 1..sections.len() {
        sections[index - 1].end = sections[index].start;
    }
    sections.retain(|section| section.end - section.start >= 0.05);
    sections
}

/// Put the beginnings somebody entered in place of what was heard. A line keeps the length it was
/// heard with, and one that was heard before or after the entered lines around it was not there.
fn enter(by_hand: &[Option<f64>], times: &mut [Option<(f64, f64, bool)>]) {
    let mut from = f64::NEG_INFINITY;
    for (time, entered) in times.iter_mut().zip(by_hand) {
        if let Some(start) = *entered {
            let long = time.map_or(0.0, |(start, end, _)| end - start);
            *time = Some((start, start + long, true));
            from = start;
        } else if time.is_some_and(|(start, ..)| start <= from) {
            *time = None;
        }
    }
    let mut until = f64::INFINITY;
    for (time, entered) in times.iter_mut().zip(by_hand).rev() {
        if let Some(start) = *entered {
            until = start;
        } else if time.is_some_and(|(start, ..)| start >= until) {
            *time = None;
        }
    }
}

/// The usual time from one line of a stanza to the next in this song.
fn pace(sung: &[(usize, usize, String, bool)], times: &[Option<(f64, f64, bool)>]) -> Option<f64> {
    let mut steps: Vec<f64> = (1..times.len())
        .filter(|index| sung[*index].1 == sung[index - 1].1)
        .filter_map(|index| Some(times[index]?.0 - times[index - 1]?.0))
        .filter(|step| *step > 0.0)
        .collect();
    steps.sort_by(f64::total_cmp);
    steps.get(steps.len() / 2).copied()
}

/// Give lines that were not heard the time they most likely have: a step after the line before
/// them in their stanza, or before the one after them. A stanza of which nothing was heard was
/// not sung, and neither was a line there is no room for.
fn estimate(
    sung: &[(usize, usize, String, bool)],
    times: &mut [Option<(f64, f64, bool)>],
    length: f64,
) {
    let Some(pace) = pace(sung, times) else {
        return;
    };
    let mut index = 0;
    while index < times.len() {
        if times[index].is_some() {
            index += 1;
            continue;
        }
        let end = (index..times.len())
            .find(|at| times[*at].is_some())
            .unwrap_or(times.len());
        let before = index.checked_sub(1);
        // Asides such as "(guitar solo)" are often not sung: they take no part.
        let stanza = |near: Option<usize>| -> Vec<usize> {
            (index..end)
                .filter(|at| near.is_some_and(|near| sung[near].1 == sung[*at].1) && !sung[*at].3)
                .collect()
        };
        let follow = stanza(before);
        let mut lead = stanza((end < times.len()).then_some(end));
        lead.retain(|at| !follow.contains(at));
        let from = before.map_or(0.0, |at| times[at].unwrap().0);
        let until = times.get(end).map_or(length, |time| time.unwrap().0);
        let room = (until - from) / (follow.len() + lead.len() + 1) as f64;
        if room >= pace / 2.0 {
            let step = pace.min(room);
            for (count, at) in (1..).zip(follow) {
                let start = from + step * f64::from(count);
                times[at] = Some((start, start + step, false));
            }
            for (count, at) in (1..).zip(lead.into_iter().rev()) {
                let start = until - step * f64::from(count);
                times[at] = Some((start, start + step, false));
            }
        }
        index = end;
    }
}

fn thousandths(seconds: f64) -> f64 {
    (seconds * 1000.0).round() / 1000.0
}

fn stamp(seconds: f64) -> String {
    let hundredths = (seconds.max(0.0) * 100.0).round() as u64;
    format!(
        "[{:02}:{:02}.{:02}]",
        hundredths / 6000,
        hundredths / 100 % 60,
        hundredths % 100
    )
}

/// The lines as an LRC file, which players show while the song plays.
fn lrc(title: &str, lines: &[Line]) -> String {
    let title = title.replace(['\n', '\r', '[', ']'], " ");
    let mut text = format!("[ti:{}]\n", title.trim());
    for (index, line) in lines.iter().enumerate() {
        text += &format!("{}{}\n", stamp(line.start), line.text);
        if lines
            .get(index + 1)
            .is_none_or(|next| next.start - line.end >= PAUSE)
        {
            text += &format!("{}\n", stamp(line.end));
        }
    }
    text
}

/// The beginnings that were entered for lines these lyrics still have, by their row: a line that
/// moved because others were added or removed is found again by its words.
fn entered(directory: &Path, lyrics: &str) -> BTreeMap<usize, f64> {
    let kept: Value = std::fs::read(directory.join(ENTERED))
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default();
    let sung = sung(lyrics);
    let mut found = BTreeMap::new();
    let mut next = 0;
    for line in kept["lines"].as_array().into_iter().flatten() {
        let (Some(row), Some(text), Some(start)) = (
            line["row"].as_u64(),
            line["text"].as_str(),
            line["start"].as_f64(),
        ) else {
            continue;
        };
        let same = |at: &usize| sung[*at].2 == text;
        let at = (next..sung.len())
            .find(|at| sung[*at].0 as u64 == row && same(at))
            .or_else(|| (next..sung.len()).find(same));
        if let Some(at) = at {
            found.insert(sung[at].0, start);
            next = at + 1;
        }
    }
    found
}

/// Write down the beginnings in `data["lines"]` (`row`, `start`); a line without one is where it was
/// heard again. The other lines keep what was entered for them.
fn enter_lines(directory: &Path, lyrics: &str, data: &Value, length: f64) -> Result<()> {
    static WRITING: Mutex<()> = Mutex::new(());
    let _one = WRITING.lock().unwrap();
    let sung = sung(lyrics);
    let mut kept = entered(directory, lyrics);
    for line in data["lines"].as_array().context("Send the lines")? {
        let row = (line["row"].as_u64().map(|row| row as usize))
            .filter(|row| sung.iter().any(|(at, ..)| at == row))
            .context("There is no such line to sing")?;
        if line["start"].is_null() {
            kept.remove(&row);
            continue;
        }
        let start = (line["start"].as_f64())
            .filter(|start| (0.0..=length).contains(start))
            .context("A line must begin within the song")?;
        kept.insert(row, start);
    }
    ensure!(
        kept.values().is_sorted_by(|one, next| one < next),
        "A line must begin after the one before it and before the next one"
    );
    let path = directory.join(ENTERED);
    if kept.is_empty() {
        return match std::fs::remove_file(path) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => Err(error.into()),
            _ => Ok(()),
        };
    }
    let lines: Vec<Value> = (sung.iter())
        .filter_map(|(row, _, text, _)| {
            (kept.get(row)).map(|start| json!({"row": row, "text": text, "start": start}))
        })
        .collect();
    super::store::write_json(&path, &json!({"lines": lines}))
}

pub(super) fn valid_action(action: &str) -> bool {
    matches!(
        action,
        "timed-lyrics" | "timed-lyrics.lrc" | "timed-lyrics/edit"
    )
}

/// `GET /api/sessions/{id}/timed-lyrics` has the lines there are, `.lrc` is the file of them, and
/// `POST` has the song listened to. That runs like the tasks of the editor: one at a time for a
/// song, and `stems/cancel` ends it. `POST .../edit` keeps the times somebody entered.
pub(super) fn route(
    app: &Arc<App>,
    method: &str,
    id: &str,
    action: &str,
    data: &Value,
) -> Result<Reply> {
    let song = app.store.lock().unwrap().get(id)?;
    if method == "POST" {
        let lyrics = song.options["lyrics"].as_str().unwrap_or_default();
        ensure!(!sung(lyrics).is_empty(), "This song has no lyrics to sing");
        if action.ends_with("/edit") {
            enter_lines(
                &app.root.join(id),
                lyrics,
                data,
                song.samples as f64 / 48000.0,
            )?;
        } else {
            stems::listen(app, id, data)?;
        }
    } else {
        ensure!(!action.ends_with("/edit"), "Not found");
    }
    let (state, lines) = now(app, id)?;
    if action.ends_with(".lrc") {
        ensure!(method == "GET", "Not found");
        ensure!(!lines.is_empty(), "These lyrics have no times yet");
        let title = song.public()["song"]["title"].take();
        let mut reply = Reply::json(Value::Null)?;
        reply.media = "text/plain; charset=utf-8".into();
        reply.body = lrc(title.as_str().unwrap_or_default(), &lines).into_bytes();
        reply.download = Some(format!(
            "attachment; filename=\"acemusic-{}.lrc\"",
            id.get(..8).context("Invalid song")?
        ));
        return Ok(reply);
    }
    Reply::json(state)
}

/// The lyrics of a song with their times as they are now, as the page, an agent and the editor of
/// videos read them.
pub(super) fn state(app: &App, id: &str) -> Result<Value> {
    Ok(now(app, id)?.0)
}

fn now(app: &App, id: &str) -> Result<(Value, Vec<Line>)> {
    let song = app.store.lock().unwrap().get(id)?;
    let lyrics = song.options["lyrics"].as_str().unwrap_or_default();
    let words = sung(lyrics);
    let length = song.samples as f64 / 48000.0;
    let found = stems::words(app, id);
    let lines = timed(
        lyrics,
        &heard(&found["heard"]["words"]),
        length,
        &entered(&app.root.join(id), lyrics),
    );
    let state = json!({
        "id": id,
        "lines": lines.iter().map(|line| json!({
            "row": line.row, "text": line.text, "estimated": line.estimated, "entered": line.entered,
            "start": thousandths(line.start), "end": thousandths(line.end),
            "words": line.words.iter().map(|(start, word)| json!([thousandths(*start), word])).collect::<Vec<_>>(),
        })).collect::<Vec<_>>(),
        "sections": sections(lyrics, &lines, length).iter().map(|section| json!({
            "row": section.row, "text": section.text, "estimated": section.estimated,
            "start": thousandths(section.start), "end": thousandths(section.end),
        })).collect::<Vec<_>>(),
        "untimed": words.iter()
            .filter(|(row, ..)| lines.iter().all(|line| line.row != *row))
            .map(|(row, _, text, _)| json!({"row": row, "text": text}))
            .collect::<Vec<_>>(),
        "sung": words.len(),
        "track": found["track"],
        // A song that is only written has nothing to listen to.
        "source": if song.samples > 0 { found["source"].clone() } else { Value::Null },
        "model": found["heard"]["model"],
        "language": found["heard"]["language"],
        "job": found["job"],
    });
    Ok((state, lines))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The lines of a song nobody entered a time for.
    fn timed(lyrics: &str, heard: &[Heard], length: f64) -> Vec<Line> {
        super::timed(lyrics, heard, length, &BTreeMap::new())
    }

    /// Words as a recognizer gives them: "word@start", each ending where the next one begins,
    /// half a second later at most.
    fn said(text: &str) -> Vec<Heard> {
        let list: Vec<(&str, f64)> = text
            .split_whitespace()
            .map(|part| {
                let (word, start) = part.rsplit_once('@').unwrap();
                (word, start.parse().unwrap())
            })
            .collect();
        let items: Vec<Value> = list
            .iter()
            .enumerate()
            .map(|(index, (word, start))| {
                let next = list.get(index + 1).map_or(f64::MAX, |(_, next)| *next);
                json!({"word": word, "start": start, "end": next.min(start + 0.5)})
            })
            .collect();
        heard(&json!(items))
    }

    fn starts(lines: &[Line]) -> Vec<(usize, f64, bool)> {
        lines
            .iter()
            .map(|line| (line.row, (line.start * 10.0).round() / 10.0, line.estimated))
            .collect()
    }

    // A song made with this program and the words Qwen3-ASR 0.6B heard in its separated voice.
    const SONG: &str = "[Verse]
Streetlights hum along the river
Paper boats and borrowed time
Every window holds a story
Every story rhymes with mine

[Chorus]
Hold the night a little longer
Let the city sing us home
We were never meant to wander
We were never meant to roam

[Verse]
Coffee cups and quiet thunder
Footsteps echo down the hall
You said everything is changing
I said nothing changes all

[Chorus]
Hold the night a little longer
Let the city sing us home
We were never meant to wander
We were never meant to roam

[Outro]
Sing us home
";
    const WORDS: &str = "Streetlights@0.3 hum@1.2 along@1.5 the@1.9 river@2.0 Paper@4.4 \
        boats@5.2 in@5.5 borrowed@5.6 time@6.4 Every@8.5 window@9.2 holds@9.8 a@10.2 story@10.3 \
        Every@12.6 story@13.1 rhymes@13.8 with@14.2 mine@14.6 Hold@18.5 the@19.0 night@19.2 \
        a@20.0 little@20.2 longer@21.7 Let@23.0 the@23.3 city@23.4 sing@24.0 us@24.8 home@25.2 \
        We@27.3 were@27.5 Who@28.9 wonder@29.4 Oh@46.4 Coffee@49.1 cups@49.9 and@50.2 \
        quiet@50.4 thunder@51.0 Footsteps@53.2 echo@54.0 down@54.4 the@54.9 hall@55.1 You@57.3 \
        said@57.7 everything@58.1 is@58.9 changing@59.3 I@61.4 said@61.6 nothing@62.0 \
        changes@62.6 Tonight@68.0 The@71.8 city@72.1 sing@72.9 us@73.6 home@74.1 And@77.3 \
        to@78.0 wonder@79.2 We@80.2 were@80.4 never@80.6 meant@82.1 to@82.3 lose@83.6 Ooh@87.0 \
        Ooh@90.6 Ooh@95.2 死@98.8 我@99.3 丑@99.4";

    #[test]
    fn a_real_song_has_its_lines_in_time() {
        let lines = timed(SONG, &said(WORDS), 102.0);
        let found = starts(&lines);
        let start = |row: usize| found.iter().find(|line| line.0 == row).copied();
        for (row, at) in [
            (1, 0.3),
            (2, 4.4),
            (3, 8.5),
            (4, 12.6),
            (7, 18.5),
            (8, 23.0),
            (9, 27.3),
            (13, 49.1),
            (14, 53.2),
            (15, 57.3),
            (16, 61.4),
            (22, 80.2),
        ] {
            assert_eq!(start(row), Some((row, at, false)), "{found:?}");
        }
        // "We were never meant to roam" was not heard: it follows a line later, long before the
        // next verse. Of the second chorus's first line only "Tonight" was.
        let (_, roam, estimated) = start(10).unwrap();
        assert!(estimated && (30.0..33.0).contains(&roam), "{roam}");
        let (_, hold, estimated) = start(19).unwrap();
        assert!(estimated && (66.0..69.0).contains(&hold), "{hold}");
        assert!((70.5..72.0).contains(&start(20).unwrap().1));
        // The outro was not sung.
        assert_eq!(lines.last().unwrap().row, 22);
        for pair in lines.windows(2) {
            assert!(pair[0].start < pair[1].start && pair[0].end <= pair[1].start);
        }
    }
    /// Each word half a second after the one before, from a time on.
    fn steady(text: &str, from: f64) -> String {
        (text.split_whitespace().enumerate())
            .map(|(index, word)| format!("{word}@{} ", from + index as f64 * 0.5))
            .collect()
    }

    #[test]
    fn a_line_that_is_written_twice_and_sung_once_is_the_first_one() {
        let lyrics = "red sun rising\nblue moon falling\n\nred sun rising\nblue moon falling";
        let once = said(&steady("red sun rising blue moon falling", 10.0));
        assert_eq!(
            starts(&timed(lyrics, &once, 60.0)),
            [(0, 10.0, false), (1, 11.5, false)]
        );
    }

    #[test]
    fn a_verse_that_is_sung_again_does_not_move_the_lines_after_it() {
        let lyrics = "red sun rising\nblue moon falling\n\nnobody knows my name";
        let verse = "red sun rising blue moon falling";
        let heard = [
            steady(verse, 10.0),
            steady(verse, 20.0),
            steady("nobody knows my name", 30.0),
        ]
        .concat();
        let lines = timed(lyrics, &said(&heard), 60.0);
        assert_eq!(lines.len(), 3);
        assert!(lines[1].end - lines[0].start < 4.0, "{lines:?}");
        assert_eq!(lines[2].start, 30.0);
    }

    #[test]
    fn chinese_is_followed_character_by_character_past_misheard_ones() {
        let lyrics = "[主歌]\n城市的灯光 慢慢亮起\n我在人海里寻找你\n\n（吉他独奏）\n\n［副歌］ 让风带我走\n去有你的地方";
        // 灯光 and 寻找 are heard as words that sound the same.
        let words = json!([
            {"word": "城市的", "start": 10.0, "end": 11.5},
            {"word": "登光", "start": 11.5, "end": 12.5},
            {"word": "慢慢", "start": 13.0, "end": 14.0},
            {"word": "亮起", "start": 14.0, "end": 15.0},
            {"word": "我在人海里", "start": 16.0, "end": 18.5},
            {"word": "巡找你", "start": 18.5, "end": 20.0},
            {"word": "让风带我走", "start": 40.0, "end": 42.5},
            {"word": "去有你的地方", "start": 43.0, "end": 46.0},
        ]);
        let lines = timed(lyrics, &heard(&words), 60.0);
        assert_eq!(
            starts(&lines),
            [
                (1, 10.0, false),
                (2, 16.0, false),
                (6, 40.0, false),
                (7, 43.0, false)
            ]
        );
        assert_eq!(lines[0].end, 15.0);
        assert_eq!(lines[1].end, 20.0);
    }

    #[test]
    fn marks_and_letter_forms_do_not_matter() {
        assert_eq!(words("Don’t STOP, ｎｏｗ!"), ["dont", "stop", "now"]);
        assert_eq!(words("カフェで 사랑"), ["か", "ふ", "ぇ", "で", "사", "랑"]);
        assert!(words("— … ♪").is_empty());
        assert_eq!(alike("wander", "wonder"), 1);
        assert_eq!(alike("we", "me"), 0);
    }

    /// The sections of a song as "row@start-end", a guessed one with "?".
    fn parted(lyrics: &str, said: &[Heard], length: f64) -> String {
        sections(lyrics, &timed(lyrics, said, length), length)
            .iter()
            .map(|one| {
                let sure = if one.estimated { "?" } else { "" };
                format!("{}@{:.1}-{:.1}{sure}", one.row, one.start, one.end)
            })
            .collect::<Vec<_>>()
            .join(" ")
    }

    #[test]
    fn the_words_of_a_line_have_times_and_go_along_with_it() {
        let lyrics = "[Verse]\nDon't stop, my love\n慢慢 亮起";
        let heard = said("dont@10 stop@10.5 love@12 慢@14 慢@14.5 亮@15 起@15.5");
        let words = |entered: &[(usize, f64)]| -> Vec<String> {
            super::timed(lyrics, &heard, 60.0, &entered.iter().copied().collect())
                .iter()
                .flat_map(|line| {
                    line.words
                        .iter()
                        .map(|(at, word)| format!("{word}@{at:.2}"))
                })
                .collect()
        };
        let chinese = ["慢@14.00", "慢@14.50", "亮@15.00", "起@15.50"];
        // "my" was not heard: it lies between its neighbours.
        let line = ["Don't@10.00", "stop@10.50", "my@11.25", "love@12.00"];
        assert_eq!(words(&[]), [line, chinese].concat());
        let moved = ["Don't@9.00", "stop@9.50", "my@10.25", "love@11.00"];
        assert_eq!(words(&[(1, 9.0)]), [moved, chinese].concat());
        // The words of a line nobody heard share its time.
        let lyrics = "one two\nthree four\nred sun\nfive six";
        let heard = said("one@1 two@1.5 three@4 four@4.5 five@10 six@10.5");
        let line = timed(lyrics, &heard, 20.0).remove(2);
        assert!(line.estimated && line.words[0].0 == line.start, "{line:?}");
        assert!(line.words[1].0 > line.start && line.words[1].0 < line.end);
    }

    #[test]
    fn sections_follow_from_their_lines_and_their_order() {
        // The last "[Outro]" was not sung, but music follows the last line that was.
        assert_eq!(
            parted(SONG, &said(WORDS), 102.0),
            "0@0.3-18.5 6@18.5-49.1 12@49.1-67.1 18@67.1-83.3? 24@83.3-102.0?"
        );
        let verse = "red sun rising blue moon falling";
        let lyrics = "[Intro - guitar riff]\n\n[Verse 1: male vocal]\nred sun rising\nblue moon falling\n[whispered]\nnobody knows my name\n\n[Guitar Solo]\n[Drums fade]\n\n【副歌】 hold me tonight\n\n[Interlude]\n[Bridge]\nred sun rising\n\n[Outro]\n[End]";
        let heard = said(
            &[
                steady(verse, 10.0),
                steady("nobody knows my name", 14.0),
                steady("hold me tonight", 30.0),
                steady("red sun rising", 32.0),
            ]
            .concat(),
        );
        // How something is sung ends no section, and an interlude without room was not played.
        assert_eq!(
            parted(lyrics, &heard, 50.0),
            "0@0.0-10.0 2@10.0-16.0 8@16.0-30.0 11@30.0-32.0 14@32.0-33.5 17@33.5-50.0"
        );
    }

    #[test]
    fn sections_that_follow_each_other_without_words_share_the_time_between() {
        let lyrics = "[Verse]\nred sun rising\n[Solo]\n[Break]\n[Verse]\nblue moon falling\n[Chorus]\nnobody knows\nmy name\n[Verse]\nlast words now";
        let heard = said(
            &[
                steady("red sun rising", 2.0),
                steady("blue moon falling", 23.5),
                steady("last words now", 45.0),
            ]
            .concat(),
        );
        // Nobody heard the chorus; there is time for it, so it is most likely there.
        assert_eq!(
            parted(lyrics, &heard, 50.0),
            "0@2.0-3.5 2@3.5-13.5 3@13.5-23.5? 4@23.5-25.0 6@25.0-45.0? 9@45.0-50.0"
        );
        // Without that time it was not sung.
        let heard = said(
            &[
                steady("red sun rising", 2.0),
                steady("blue moon falling", 23.5),
                steady("last words now", 25.2),
            ]
            .concat(),
        );
        assert!(!parted(lyrics, &heard, 50.0).contains("6@"));
        assert_eq!(parted(lyrics, &[], 50.0), "");
    }

    #[test]
    fn tags_name_sections_in_many_ways() {
        for tag in [
            "Verse",
            "verse 2",
            "Verse1",
            "Pre-Chorus",
            "PRECHORUS",
            "Chorus\u{200B}",
            "Final Chorus",
            "Chorus - male & female vocals",
            "Instrumental break with saxophone",
            "Guitar Solo",
            "副歌",
            "主歌1",
            "第二段主歌",
            "Aメロ",
            "サビ",
            "후렴",
            "Припев",
            "Куплет 2",
            "Estribillo",
            "Refrão",
            "Nakarat",
            "अंतरा",
        ] {
            assert!(names_section(tag), "{tag}");
        }
        for tag in [
            "Male vocal",
            "whispered",
            "Piano fades out - solo piano, gentle decay",
            "Full band enters",
            "End",
            "Warm voice: as in the chorus",
            "女声",
        ] {
            assert!(!names_section(tag), "{tag}");
        }
        assert_eq!(tag(" \u{200f}[[Chorus\u{200b}]] la"), Some("Chorus"));
        assert_eq!(tag("［副歌］ 让风带我走"), Some("副歌"));
        assert_eq!(tag("hold [me] tonight"), None);
        assert_eq!(tag("[…]"), None);
        // Where no tag has a name that is known, those with words of their own count.
        let lyrics = "[Abschnitt A]\nred sun rising\n[leise]\n\n[Abschnitt B]\nblue moon falling";
        let heard = said(&steady("red sun rising blue moon falling", 2.0));
        assert_eq!(parted(lyrics, &heard, 9.0), "0@2.0-3.5 4@3.5-9.0");
    }

    #[test]
    fn only_words_to_sing_are_lines() {
        let found =
            sung("\n[Verse]\r\nFirst line\r\n\r\n[Hook] Second (oh)\n(guitar solo)\n[Outro]\n");
        let rows: Vec<_> = found
            .iter()
            .map(|(row, _, text, aside)| (*row, text.as_str(), *aside))
            .collect();
        assert_eq!(
            rows,
            [
                (1, "First line", false),
                (3, "Second (oh)", false),
                (4, "(guitar solo)", true)
            ]
        );
        assert!(sung("[Instrumental]").is_empty());
        assert!(timed("[Instrumental]", &said("oh@1"), 10.0).is_empty());
        assert!(timed("Words", &[], 10.0).is_empty());
    }

    #[test]
    fn a_line_without_room_or_after_the_end_is_not_estimated() {
        let lyrics = "red sun rising\nblue moon falling\nnever ever heard\ngreen leaves dancing\nnot this either";
        let heard = [
            steady("red sun rising", 10.0),
            steady("blue moon falling", 14.0),
            steady("green leaves dancing", 16.0),
        ]
        .concat();
        let rows = |length| -> Vec<usize> {
            timed(lyrics, &said(&heard), length)
                .iter()
                .map(|line| line.row)
                .collect()
        };
        assert_eq!(rows(18.0), [0, 1, 3]);
    }

    #[test]
    fn an_lrc_file_has_the_title_the_lines_and_the_long_pauses() {
        let line = |row, text: &str, start, end| Line {
            row,
            text: text.into(),
            start,
            end,
            estimated: false,
            entered: false,
            words: Vec::new(),
        };
        let lines = [
            line(1, "First", 0.344, 2.0),
            line(2, "Second", 3.0, 5.0),
            line(5, "Third", 65.996, 70.5),
        ];
        assert_eq!(
            lrc("My [new]\nsong", &lines),
            "[ti:My  new  song]\n[00:00.34]First\n[00:03.00]Second\n[00:05.00]\n[01:06.00]Third\n[01:10.50]\n"
        );
    }

    #[test]
    fn a_time_that_was_entered_counts_and_moves_what_follows_from_it() {
        let lyrics = "red sun rising\nblue moon falling\nnever ever heard\ngreen leaves dancing\n\nlast words sung";
        let heard = said(
            &[
                steady("red sun rising", 10.0),
                steady("blue moon falling", 14.0),
                steady("green leaves dancing", 22.0),
            ]
            .concat(),
        );
        let found = |entered: &[(usize, f64)]| {
            let lines = super::timed(lyrics, &heard, 60.0, &entered.iter().copied().collect());
            (lines.iter())
                .map(|line| (line.row, line.start, line.estimated, line.entered))
                .collect::<Vec<_>>()
        };
        assert_eq!(
            found(&[]),
            [
                (0, 10.0, false, false),
                (1, 14.0, false, false),
                (2, 18.0, true, false),
                (3, 22.0, false, false)
            ]
        );
        // The second line was heard too early: the one after it follows from where it is now.
        assert_eq!(
            found(&[(1, 16.0)])[1..3],
            [(1, 16.0, false, true), (2, 19.0, true, false)]
        );
        // A line nobody heard gets its time by hand, in a stanza of its own too.
        assert_eq!(found(&[(5, 40.0)]).last(), Some(&(5, 40.0, false, true)));
        // What was heard after a line that begins later was another place of the song.
        let lines = found(&[(2, 30.0)]);
        assert_eq!(lines[2], (2, 30.0, false, true));
        assert!(lines[3].1 > 30.0 && lines[3].2, "{lines:?}");
        // Without a recognizer every time can come from somebody.
        let lines = super::timed(lyrics, &[], 60.0, &[(0, 5.0), (1, 8.0)].into());
        assert_eq!((lines[0].start, lines[0].end), (5.0, 8.0));
        assert_eq!((lines[1].start, lines[1].end), (8.0, 11.0));
    }

    #[test]
    fn entered_times_are_kept_with_their_words() {
        let folder = tempfile::tempdir().unwrap();
        let lyrics = "[Verse]\none two\nthree four\n\none two";
        let save = |lines: Value| {
            enter_lines(folder.path(), lyrics, &json!({"lines": lines}), 60.0)
                .map_err(|error| error.to_string())
        };
        assert!(entered(folder.path(), lyrics).is_empty());
        save(json!([{"row": 2, "start": 3.5}, {"row": 4, "start": 9}])).unwrap();
        assert_eq!(entered(folder.path(), lyrics), [(2, 3.5), (4, 9.0)].into());
        // A line above them was added, and a line was changed.
        assert_eq!(
            entered(
                folder.path(),
                "[Verse]\nzero\none two\nthree four\n\none two"
            ),
            [(3, 3.5), (5, 9.0)].into()
        );
        assert_eq!(entered(folder.path(), "one two\nthree"), [(0, 9.0)].into());
        for wrong in [
            json!([{"row": 0, "start": 1}]),
            json!([{"row": 1, "start": 61}]),
            json!([{"row": 1, "start": "5"}]),
            json!([{"row": 1, "start": 3.5}]),
            json!([{"row": 1, "start": 5}, {"row": 2, "start": 5}]),
            json!(null),
        ] {
            assert!(save(wrong.clone()).is_err(), "{wrong}");
        }
        // Each line is written for itself, and one is taken back without the others.
        save(json!([{"row": 1, "start": 1}])).unwrap();
        save(json!([{"row": 2, "start": null}])).unwrap();
        assert_eq!(entered(folder.path(), lyrics), [(1, 1.0), (4, 9.0)].into());
        for _ in 0..2 {
            save(json!([{"row": 1, "start": null}, {"row": 4, "start": null}])).unwrap();
            assert!(entered(folder.path(), lyrics).is_empty());
        }
        assert!(!folder.path().join(ENTERED).exists());
    }
}
