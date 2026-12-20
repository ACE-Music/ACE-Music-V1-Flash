"""Optional cross-platform forced lyrics alignment (torchaudio MMS_FA + pypinyin)."""

from __future__ import annotations

import importlib.util
import re
import threading
from typing import Any

import numpy as np

SAMPLE_RATE_DEFAULT = 48000
CHUNK_SECONDS = 30
MIN_CUDA_FREE_BYTES = int(1.8 * 1024**3)
TAG_LINE_RE = re.compile(r"^\[[^\]]+\]$")
LRC_PREFIX_RE = re.compile(r"^(?:\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]\s*)+")

_BUNDLE_CACHE: dict[str, Any] = {}
_ALIGN_LOCK = threading.Lock()


def alignment_dependencies() -> tuple[bool, list[str]]:
    """Return (available, missing_packages) without importing heavy optional deps."""
    missing = [name for name in ("torch", "torchaudio", "pypinyin") if importlib.util.find_spec(name) is None]
    return (not missing, missing)


def _require_deps():
    ok, missing = alignment_dependencies()
    if not ok:
        raise RuntimeError(
            f"Forced lyrics alignment requires optional packages: {', '.join(missing)}"
        )
    import torch
    import torchaudio
    from pypinyin import Style, lazy_pinyin

    return torch, torchaudio, Style, lazy_pinyin


def _get_mms_fa(torchaudio):
    if "cpu" not in _BUNDLE_CACHE:
        bundle = torchaudio.pipelines.MMS_FA
        model = bundle.get_model(with_star=False).eval()
        tokenizer = bundle.get_tokenizer()
        aligner = bundle.get_aligner()
        _BUNDLE_CACHE["cpu"] = (bundle, model, tokenizer, aligner)
    return _BUNDLE_CACHE["cpu"]


def _pick_device(torch):
    if not torch.cuda.is_available():
        return torch.device("cpu")
    try:
        free_bytes, _ = torch.cuda.mem_get_info()
        if free_bytes >= MIN_CUDA_FREE_BYTES:
            return torch.device("cuda")
    except Exception:
        pass
    return torch.device("cpu")


def _infer_emission(torch, model, wav, sample_rate: int, device):
    chunk_len = CHUNK_SECONDS * sample_rate
    ems = []
    model.to(device)
    try:
        with torch.inference_mode():
            for start in range(0, wav.shape[1], chunk_len):
                end = min(wav.shape[1], start + chunk_len)
                em, _ = model(wav[:, start:end].to(device))
                ems.append(torch.log_softmax(em, dim=-1).cpu())
        return torch.cat(ems, dim=1)
    finally:
        if device.type == "cuda":
            model.to("cpu")
            torch.cuda.empty_cache()


def _prepare_audio_tensor(torch, torchaudio, audio: np.ndarray, src_sr: int, target_sr: int):
    mono = audio.mean(axis=1) if audio.ndim == 2 else audio
    wav = torch.from_numpy(np.ascontiguousarray(mono, dtype=np.float32)).unsqueeze(0)
    if src_sr != target_sr:
        wav = torchaudio.functional.resample(wav, src_sr, target_sr)
    # High-pass >150Hz attenuates kick/sub-bass while preserving vocal fundamentals.
    wav = torchaudio.functional.highpass_biquad(wav, target_sr, cutoff_freq=150.0)
    peak = wav.abs().max()
    if peak > 0:
        wav = wav / peak
    return wav


def _text_to_mms_tokens(line: str, valid_labels: set[str], lazy_pinyin, style_normal) -> list[str]:
    clean = LRC_PREFIX_RE.sub("", line).strip()
    parts = re.findall(r"[\u4e00-\u9fff]+|[A-Za-z0-9']+", clean)
    words: list[str] = []
    for part in parts:
        if re.match(r"^[A-Za-z0-9']+$", part):
            w = "".join(ch for ch in part.lower() if ch in valid_labels)
            if w:
                words.append(w)
        else:
            for py in lazy_pinyin(part, style=style_normal):
                w = "".join(ch for ch in py.lower() if ch in valid_labels)
                if w:
                    words.append(w)
    return words


def _fmt_lrc_time(sec: float) -> str:
    sec = max(0.0, sec)
    m = int(sec // 60)
    s = sec - m * 60
    return f"[{m:02d}:{s:05.2f}]"


def align_lyrics_from_audio(
    audio: np.ndarray,
    raw_lyrics: str,
    sample_rate: int = SAMPLE_RATE_DEFAULT,
) -> str:
    """Run MMS_FA forced alignment on 48kHz audio and return LRC text."""
    lines = [ln.strip() for ln in str(raw_lyrics or "").splitlines() if ln.strip()]
    if not lines:
        raise ValueError("Lyrics are empty")

    torch, torchaudio, Style, lazy_pinyin = _require_deps()

    with _ALIGN_LOCK:
        bundle, model, tokenizer, aligner = _get_mms_fa(torchaudio)
        valid_labels = set(bundle.get_labels())
        wav = _prepare_audio_tensor(torch, torchaudio, audio, sample_rate, bundle.sample_rate)
        duration_sec = wav.shape[1] / bundle.sample_rate
        device = _pick_device(torch)
        try:
            emission = _infer_emission(torch, model, wav, bundle.sample_rate, device)
        except RuntimeError as exc:
            if device.type == "cuda" and "out of memory" in str(exc).lower():
                emission = _infer_emission(torch, model, wav, bundle.sample_rate, torch.device("cpu"))
            else:
                raise

    num_frames = emission.shape[1]
    frame_dur = duration_sec / num_frames

    transcript_words: list[str] = []
    line_word_ranges: list[tuple[int, int] | None] = []
    clean_lines: list[str] = []

    for ln in lines:
        stripped = LRC_PREFIX_RE.sub("", ln).strip()
        if not stripped:
            continue
        clean_lines.append(stripped)
        if TAG_LINE_RE.match(stripped):
            line_word_ranges.append(None)
            continue
        words = _text_to_mms_tokens(stripped, valid_labels, lazy_pinyin, Style.NORMAL)
        if not words:
            line_word_ranges.append(None)
            continue
        start_idx = len(transcript_words)
        transcript_words.extend(words)
        line_word_ranges.append((start_idx, len(transcript_words)))

    if not transcript_words:
        raise ValueError("No alignable lyric words found")

    tokens = tokenizer(transcript_words)
    word_spans = aligner(emission[0].cpu(), tokens)

    line_times: list[float | None] = []
    for rng in line_word_ranges:
        if rng is None:
            line_times.append(None)
            continue
        line_times.append(word_spans[rng[0]][0].start * frame_dur)

    last_t = 0.0
    for i in range(len(line_times)):
        if line_times[i] is None:
            nxt = next((line_times[j] for j in range(i + 1, len(line_times)) if line_times[j] is not None), None)
            line_times[i] = max(0.0, nxt - 0.1) if nxt is not None else last_t
        last_t = line_times[i] or last_t

    return "\n".join(f"{_fmt_lrc_time(t or 0.0)}{text}" for t, text in zip(line_times, clean_lines)) + "\n"
