//! An MP4 of the cover with one transcribed lyric line at a time.
//!
//! Times come only from a vocal track's recognizer (`lyrics/NAME.json`). A line
//! without a finite start and end is dropped. Nothing here spaces the song's
//! written lyrics across the audio.

use super::{
    App,
    api::Reply,
    new_id,
    stems::{self, read_state},
    store::Job,
};
use anyhow::{Context, Result, bail, ensure};
use serde_json::Value;
#[cfg(windows)]
use std::os::windows::process::CommandExt;
use std::{
    fs, io,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};

const RATE: f64 = 48_000.0;
const FRAME: &str = "1080";

#[derive(Debug, Clone, PartialEq)]
struct Line {
    start: f64,
    end: f64,
    text: String,
}

struct Face {
    path: &'static str,
    family: &'static str,
}

/// Lines the recognizer timed. A row with no finite `start` and `end`, or with
/// no words, is skipped. No time is filled in.
fn timed_lines(value: &Value) -> Vec<Line> {
    let Some(rows) = value.get("lines").and_then(Value::as_array) else {
        return Vec::new();
    };
    let mut lines = Vec::new();
    for row in rows {
        let Some(start) = row
            .get("start")
            .and_then(Value::as_f64)
            .filter(|n| n.is_finite())
        else {
            continue;
        };
        let Some(end) = row
            .get("end")
            .and_then(Value::as_f64)
            .filter(|n| n.is_finite())
        else {
            continue;
        };
        let text = row
            .get("text")
            .and_then(Value::as_str)
            .unwrap_or("")
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ");
        if text.is_empty() || !(start >= 0.0 && end > start) {
            continue;
        }
        lines.push(Line { start, end, text });
    }
    lines.sort_by(|left, right| left.start.total_cmp(&right.start));
    lines
}

/// Keep each line inside the song, and end it when the next line starts so only
/// one line is on screen. A gap between lines stays empty.
fn on_screen(lines: Vec<Line>, seconds: f64) -> Vec<Line> {
    let kept: Vec<Line> = lines
        .into_iter()
        .filter_map(|line| {
            if line.start >= seconds {
                return None;
            }
            let end = line.end.min(seconds);
            (end > line.start).then_some(Line { end, ..line })
        })
        .collect();
    let mut shown = Vec::new();
    for (index, line) in kept.iter().enumerate() {
        let mut end = line.end;
        if let Some(next) = kept.get(index + 1)
            && next.start < end
        {
            end = next.start;
        }
        if end > line.start {
            shown.push(Line {
                start: line.start,
                end,
                text: line.text.clone(),
            });
        }
    }
    shown
}

/// The vocal transcription to burn in, preferring the `vocals` stem.
fn vocal_cues(directory: &Path, record: &Value, seconds: f64) -> Result<Vec<Line>> {
    let mut names = Vec::new();
    if let Some(stems) = record.get("stems").and_then(Value::as_array) {
        for stem in stems {
            if let Some(name) = stem.get("name").and_then(Value::as_str)
                && stems::vocal(record, name)
            {
                names.push(name.to_string());
            }
        }
    }
    names.sort_by_key(|name| name != "vocals");
    for name in &names {
        let Ok(value) = stems::lyrics(directory, name) else {
            continue;
        };
        let shown = on_screen(timed_lines(&value), seconds);
        if !shown.is_empty() {
            return Ok(shown);
        }
    }
    bail!("Transcribe a vocal track first. The video uses those times and does not guess them")
}

/// Whether the song page can offer the video. The button stays off without this.
pub(super) fn ready(directory: &Path, record: &Value) -> bool {
    vocal_cues(directory, record, f64::MAX).is_ok()
}

fn ass_time(seconds: f64) -> String {
    let centiseconds = (seconds.max(0.0) * 100.0).round() as u64;
    let hours = centiseconds / 360_000;
    let minutes = centiseconds / 6_000 % 60;
    let secs = centiseconds / 100 % 60;
    let cs = centiseconds % 100;
    format!("{hours}:{minutes:02}:{secs:02}.{cs:02}")
}

fn ass_text(text: &str) -> String {
    text.replace('\\', r"\\")
        .replace('{', r"\{")
        .replace('}', r"\}")
}

fn ass(lines: &[Line], family: &str) -> String {
    let mut events = String::new();
    for line in lines {
        events.push_str(&format!(
            "Dialogue: 0,{},{},Line,,0,0,0,,{}\n",
            ass_time(line.start),
            ass_time(line.end),
            ass_text(&line.text)
        ));
    }
    format!(
        "\
[Script Info]
ScriptType: v4.00+
PlayResX: {FRAME}
PlayResY: {FRAME}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Line,{family},72,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,4,0,2,80,80,160,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
{events}"
    )
}

fn face() -> Result<Face> {
    const FACES: &[(&str, &str)] = &[
        ("C:/Windows/Fonts/msyh.ttc", "Microsoft YaHei"),
        ("C:/Windows/Fonts/malgun.ttf", "Malgun Gothic"),
        ("C:/Windows/Fonts/arial.ttf", "Arial"),
        (
            "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
            "Arial Unicode MS",
        ),
        ("/Library/Fonts/Arial Unicode.ttf", "Arial Unicode MS"),
        ("/System/Library/Fonts/PingFang.ttc", "PingFang SC"),
        (
            "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
            "Noto Sans CJK SC",
        ),
        (
            "/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc",
            "Noto Sans CJK SC",
        ),
        (
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "DejaVu Sans",
        ),
    ];
    FACES
        .iter()
        .find(|(path, _)| Path::new(path).is_file())
        .map(|(path, family)| Face { path, family })
        .context("Lyrics video needs a system font FFmpeg can draw")
}

fn ffmpeg_program() -> Option<PathBuf> {
    let mut folders: Vec<PathBuf> = std::env::var_os("PATH")
        .map(|path| std::env::split_paths(&path).collect())
        .unwrap_or_default();
    if cfg!(target_os = "macos") {
        folders
            .extend(["/opt/homebrew/bin", "/usr/local/bin", "/opt/local/bin"].map(PathBuf::from));
    }
    let name = if cfg!(windows) {
        "ffmpeg.exe"
    } else {
        "ffmpeg"
    };
    folders
        .into_iter()
        .map(|folder| folder.join(name))
        .find(|path| path.is_file())
}

fn command(program: &Path) -> Command {
    let command = Command::new(program);
    #[cfg(windows)]
    {
        let mut command = command;
        command.creation_flags(0x0800_0000);
        command
    }
    #[cfg(not(windows))]
    command
}

struct Scratch(PathBuf);

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// Write the MP4 next to the song. The caller deletes it after the response is sent.
fn render(directory: &Path, cover: &Path, samples: u64, lines: &[Line]) -> Result<PathBuf> {
    let ffmpeg = ffmpeg_program().context("Lyrics video needs FFmpeg. Install FFmpeg")?;
    let face = face()?;
    let audio = directory.join("audio.f32");
    let bytes = fs::metadata(&audio)
        .context("This version has no audio yet")?
        .len();
    ensure!(
        bytes >= samples.saturating_mul(8),
        "This version has no audio yet"
    );
    ensure!(cover.is_file(), "This song has no cover yet");
    let id = new_id();
    let scratch = Scratch(directory.join(format!("lyrics-video-{id}")));
    let fonts = scratch.0.join("fonts");
    fs::create_dir_all(&fonts)?;
    let font_name = Path::new(face.path)
        .file_name()
        .context("Lyrics video needs a system font FFmpeg can draw")?;
    let font = fonts.join(font_name);
    if fs::hard_link(face.path, &font).is_err() {
        fs::copy(face.path, &font)?;
    }
    fs::write(scratch.0.join("lyrics.ass"), ass(lines, face.family))?;
    let output = directory.join(format!("lyrics-{id}.mp4"));
    let seconds = format!("{:.3}", samples as f64 / RATE);
    let mut child = command(&ffmpeg)
        .current_dir(&scratch.0)
        .args([
            "-nostdin",
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-loop",
            "1",
            "-framerate",
            "24",
            "-i",
        ])
        .arg(cover)
        .args(["-f", "f32le", "-ar", "48000", "-ac", "2", "-i"])
        .arg(&audio)
        .args([
            "-t",
            &seconds,
            "-vf",
            "scale=1080:1080:force_original_aspect_ratio=increase,crop=1080:1080,subtitles=lyrics.ass:fontsdir=fonts",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-preset",
            "veryfast",
            "-tune",
            "stillimage",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-shortest",
            "-movflags",
            "+faststart",
        ])
        .arg(&output)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .context("Lyrics video needs FFmpeg. Install FFmpeg")?;
    let mut stderr = child.stderr.take().context("FFmpeg stderr")?;
    let reader = thread::spawn(move || {
        let mut text = String::new();
        io::Read::read_to_string(&mut stderr, &mut text).ok();
        text
    });
    let started = Instant::now();
    let status = loop {
        if let Some(status) = child.try_wait()? {
            break status;
        }
        if started.elapsed() > Duration::from_secs(15 * 60) {
            let _ = child.kill();
            let _ = child.wait();
            bail!("FFmpeg took too long to write the lyrics video");
        }
        thread::sleep(Duration::from_millis(200));
    };
    let stderr = reader.join().unwrap_or_default();
    if !status.success() {
        let _ = fs::remove_file(&output);
        let detail = stderr.trim();
        let detail = detail.get(..400).unwrap_or(detail);
        bail!("FFmpeg could not write the lyrics video: {detail}");
    }
    ensure!(output.is_file(), "FFmpeg could not write the lyrics video");
    Ok(output)
}

pub(super) fn export(app: &App, id: &str, job: &Job, directory: &Path) -> Result<Reply> {
    if job.samples == 0 {
        bail!("This version has no audio yet");
    }
    if !matches!(job.status.as_str(), "complete" | "stopped") {
        bail!("Wait until the song has finished");
    }
    let seconds = job.samples as f64 / RATE;
    let lines = vocal_cues(directory, &read_state(directory), seconds)?;
    let (cover, _) = super::api::cover_file(app, id, job, directory)?;
    let output = render(directory, &cover, job.samples, &lines)?;
    let mut reply = Reply::file(output, "video/mp4", true);
    let title = job.song["title"].as_str().unwrap_or(&id[..8]);
    let encoded = percent_encoding::utf8_percent_encode(title, percent_encoding::NON_ALPHANUMERIC);
    reply.download = Some(format!(
        "attachment; filename=\"acemusic-{}.mp4\"; filename*=UTF-8''{}.mp4",
        &id[..8],
        encoded
    ));
    Ok(reply)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn root() -> PathBuf {
        let path = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        fs::create_dir_all(path.join("lyrics")).unwrap();
        path
    }

    fn write_lyrics(directory: &Path, name: &str, value: &Value) {
        fs::write(
            directory.join("lyrics").join(format!("{name}.json")),
            value.to_string(),
        )
        .unwrap();
    }

    #[test]
    fn cues_keep_transcription_times_and_leave_gaps_empty() {
        let record = json!({"stems": [{"name": "vocals"}, {"name": "drums"}]});
        let directory = root();
        write_lyrics(
            &directory,
            "vocals",
            &json!({"text": "ignored written lyric\nsecond typed line", "lines": [
                {"text": "no time"},
                {"start": 10.0, "end": 12.5, "text": "  Later "},
                {"start": 1.0, "end": 2.0, "text": "Hello {world}"},
                {"start": 1.5, "end": 4.0, "text": "overlap"},
            ]}),
        );
        write_lyrics(
            &directory,
            "drums",
            &json!({"lines": [{"start": 0.0, "end": 9.0, "text": "not the vocal"}]}),
        );
        let lines = vocal_cues(&directory, &record, 30.0).unwrap();
        assert_eq!(
            lines,
            vec![
                Line {
                    start: 1.0,
                    end: 1.5,
                    text: "Hello {world}".into()
                },
                Line {
                    start: 1.5,
                    end: 4.0,
                    text: "overlap".into()
                },
                Line {
                    start: 10.0,
                    end: 12.5,
                    text: "Later".into()
                },
            ]
        );
        let script = ass(&lines, "Microsoft YaHei");
        assert!(
            script.contains("Dialogue: 0,0:00:01.00,0:00:01.50,Line,,0,0,0,,Hello \\{world\\}")
        );
        assert!(script.contains("Dialogue: 0,0:00:10.00,0:00:12.50,Line,,0,0,0,,Later"));
        assert!(!script.contains("0:00:04.00,0:00:10.00"));
        assert!(!script.contains("ignored written lyric"));
        assert!(!script.contains("not the vocal"));
        let _ = fs::remove_dir_all(directory);
    }

    #[test]
    fn a_sung_voice_is_used_only_when_the_vocal_has_no_times() {
        let record = json!({"stems": [
            {"name": "vocals"},
            {"name": "vocals-sung", "derived": {"from": "vocals"}},
        ]});
        let directory = root();
        write_lyrics(
            &directory,
            "vocals",
            &json!({"lines": [{"text": "typed only"}]}),
        );
        write_lyrics(
            &directory,
            "vocals-sung",
            &json!({"lines": [{"start": 2.0, "end": 3.0, "text": "sung"}]}),
        );
        assert!(ready(&directory, &record));
        let lines = vocal_cues(&directory, &record, 30.0).unwrap();
        assert_eq!(lines[0].text, "sung");
        write_lyrics(
            &directory,
            "vocals",
            &json!({"lines": [{"start": 0.5, "end": 1.0, "text": "lead"}]}),
        );
        assert_eq!(
            vocal_cues(&directory, &record, 30.0).unwrap()[0].text,
            "lead"
        );
        assert!(ready(&directory, &record));
        let _ = fs::remove_dir_all(directory);
    }

    #[test]
    fn missing_times_are_a_refusal() {
        let directory = root();
        let record = json!({"stems": [{"name": "vocals"}]});
        write_lyrics(
            &directory,
            "vocals",
            &json!({"text": "one\ntwo", "lines": []}),
        );
        let error = vocal_cues(&directory, &record, 30.0)
            .unwrap_err()
            .to_string();
        assert!(error.contains("does not guess"));
        assert!(!ready(&directory, &record));
        write_lyrics(
            &directory,
            "vocals",
            &json!({"lines": [{"start": 5.0, "end": 6.0, "text": "late"}]}),
        );
        assert!(vocal_cues(&directory, &record, 0.5).is_err());
        let clamped = vocal_cues(&directory, &record, 5.4).unwrap();
        assert_eq!(clamped[0].end, 5.4);
        let _ = fs::remove_dir_all(directory);
    }

    #[test]
    fn ffmpeg_draws_the_line_only_while_it_is_sung() {
        let Some(ffmpeg) = ffmpeg_program() else {
            eprintln!("ffmpeg is not installed; the render check did not run");
            return;
        };
        if face().is_err() {
            eprintln!("no font; the render check did not run");
            return;
        }
        let directory = root();
        let cover = directory.join("cover.png");
        let made = command(&ffmpeg)
            .args([
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-f",
                "lavfi",
                "-i",
                "color=c=0x2244aa:s=64x64:d=1",
                "-frames:v",
                "1",
            ])
            .arg(&cover)
            .status()
            .unwrap();
        assert!(made.success());
        fs::write(directory.join("audio.f32"), vec![0u8; 48_000 * 8]).unwrap();
        let output = render(
            &directory,
            &cover,
            48_000,
            &[Line {
                start: 0.2,
                end: 0.7,
                text: "Hello".into(),
            }],
        )
        .unwrap();
        let probe = ffmpeg.with_file_name(if cfg!(windows) {
            "ffprobe.exe"
        } else {
            "ffprobe"
        });
        let info = command(&probe)
            .args([
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=nw=1:nk=1",
            ])
            .arg(&output)
            .output()
            .unwrap();
        assert!(
            info.status.success(),
            "{}",
            String::from_utf8_lossy(&info.stderr)
        );
        let duration: f64 = String::from_utf8_lossy(&info.stdout)
            .trim()
            .parse()
            .unwrap();
        assert!((duration - 1.0).abs() < 0.05, "{duration}");
        let gap = directory.join("gap.png");
        let line = directory.join("line.png");
        for (at, path) in [("0.05", &gap), ("0.40", &line)] {
            let status = command(&ffmpeg)
                .args(["-y", "-hide_banner", "-loglevel", "error", "-ss", at, "-i"])
                .arg(&output)
                .args(["-frames:v", "1"])
                .arg(path)
                .status()
                .unwrap();
            assert!(status.success());
        }
        assert_ne!(fs::read(&gap).unwrap(), fs::read(&line).unwrap());
        let _ = fs::remove_dir_all(directory);
    }
}
