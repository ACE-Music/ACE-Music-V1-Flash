"""Experimental Flash MLX lyric timing from saved music tokens.

The first four heads and thresholds are empirical. No audio or ASR model
is needed. The service runs this module in a separate, short-lived process.
"""

import json
import re
import sys
import unicodedata
from pathlib import Path

import numpy as np

from acemusic.lm.contract import MUSIC_TOKEN_RATE_HZ, validate_music_tokenizer


def lyric_spans(tokenizer, prefix):
    """Use absolute offsets, including when a chorus is repeated."""
    prompt = tokenizer.decode(prefix, skip_special_tokens=False)
    before, sep, tail = prompt.partition("\n# Lyric\n")
    if not sep or "<|im_end|>" not in tail:
        raise ValueError("Missing lyric prompt")
    encoded = tokenizer.backend_tokenizer.encode(prompt, add_special_tokens=False)
    if encoded.ids != prefix:
        raise ValueError("Tokenizer does not reproduce the saved prefix")
    start = len(before + sep)
    lines = []
    for match in re.finditer(r"[^\n]+", tail.split("<|im_end|>", 1)[0]):
        line = match.group().strip()
        if not line or re.fullmatch(r"\[[^]]+\]", line):
            continue
        lo, hi = start + match.start(), start + match.end()
        indexes = [i for i, (a, b) in enumerate(encoded.offsets) if a < hi and b > lo]
        if not indexes:
            raise ValueError(f"Cannot locate {line!r}")
        lines.append((line, indexes[0], indexes[-1] + 1))
    if not lines:
        raise ValueError("No sung lines")
    return lines


def replay(model, prefix, ids, spans):
    """Intercept the first full-attention layer in an isolated offline pass."""
    from unittest.mock import patch

    import mlx.core as mx
    from mlx_lm.models import qwen3_next
    from mlx_lm.models.cache import make_prompt_cache

    class Captured(Exception):
        pass

    blocks = []

    def capture(q, k, v, *, scale, **kwargs):
        # Row before the first music token predicts that token. Grouped query
        # heads 0..3 share a key head in the current Flash checkpoint.
        groups = q.shape[1] // k.shape[1]
        keys = mx.repeat(k[0, : (4 + groups - 1) // groups], groups, axis=0)[:4]
        keys = keys.astype(mx.float32).swapaxes(-2, -1)
        for pos in range(len(prefix) - 1, q.shape[2], 128):
            queries = q[0, :4, pos : pos + 128].astype(mx.float32)
            scores = (queries @ keys) * scale
            causal = mx.arange(keys.shape[-1])[None, :] <= pos + mx.arange(queries.shape[1])[:, None]
            weights = mx.softmax(mx.where(causal, scores, -mx.inf), axis=-1).mean(axis=0)
            blocks.append(np.array(mx.stack([weights[:, a:b].sum(-1) for _, a, b in spans], axis=1)))
        raise Captured

    with patch.object(qwen3_next, "scaled_dot_product_attention", capture):
        try:
            model(mx.array([prefix + ids[:-1]]), cache=make_prompt_cache(model))
        except Captured:
            return np.concatenate(blocks)
    raise RuntimeError("Unsupported MLX attention implementation")


def onsets(weights, floor=0.05, *, leading_edge=False):
    """Maximum score monotone path with unassigned frames before/between lines."""
    n, count = weights.shape
    if n < 9 or not count or not np.isfinite(weights).all():
        raise ValueError("Insufficient or invalid attention data")
    # Individual predictions spike. Smooth over 360 ms before decoding.
    weights = np.stack([np.convolve(col, np.ones(9) / 9, "same") for col in weights.T], axis=1)
    # State 2*i is a gap before line i. Odd states are active lines.
    size = 2 * count + 1
    scores = np.full(size, -np.inf)
    scores[0] = 0
    back = np.zeros((n, size), dtype=np.int8)
    for frame, row in enumerate(weights):
        choices = np.full((3, size), -np.inf)
        choices[0] = scores
        choices[1, 1:] = scores[:-1]
        choices[2, 3::2] = scores[1:-2:2]
        back[frame] = choices.argmax(axis=0)
        scores = choices.max(axis=0)
        scores[1::2] += np.log(np.maximum(row, 1e-8) / floor)
    state = size - 2 + scores[-2:].argmax()
    path = np.zeros(n, dtype=int)
    for frame in reversed(range(n)):
        path[frame] = state
        state -= back[frame, state]
    result = []
    for i in range(count):
        active = np.flatnonzero(path == 2 * i + 1)
        if len(active) < 4 or np.mean(weights[active, i]) < floor:
            raise ValueError(f"Weak attention for line {i + 1}")
        # The LM often looks ahead to the next line before it is sung.
        # Use the center of mass of this line's active region as a proxy.
        frame = active[0] if leading_edge else round(np.average(active, weights=weights[active, i]))
        result.append(float(frame) / MUSIC_TOKEN_RATE_HZ)
    return result


def chinese_only(spans):
    sung = [
        ch for line, _, _ in spans for ch in line if not ch.isspace() and not unicodedata.category(ch).startswith("P")
    ]
    return bool(sung) and all(unicodedata.name(ch, "").startswith("CJK UNIFIED IDEOGRAPH") for ch in sung)


def character_prompt(tokenizer, prefix, spans):
    """Re-encode Han characters separately, retaining the order of repeated lines.

    In Flash the first full layer often attends to the *next* character at
    the current syllable's onset. Use the next line's first character for a
    line ending, or the newline before a section boundary/end of lyrics.
    """
    rebuilt, lines, boundaries, previous = [], [], [], 0
    for line, lo, hi in spans:
        rebuilt.extend(prefix[previous:lo])
        if tokenizer.decode(prefix[lo:hi]) != line:
            raise ValueError(f"Token crosses a line boundary: {line!r}")
        units = []
        punctuation = ""
        for char in line:
            if char.isspace() or unicodedata.category(char).startswith("P"):
                rebuilt.extend(tokenizer.encode(char, add_special_tokens=False))
                if units:
                    units[-1][0] += char
                else:
                    punctuation += char
                continue
            if not unicodedata.name(char, "").startswith("CJK UNIFIED IDEOGRAPH"):
                raise ValueError(f"Character timing supports Chinese lyrics only: {char!r}")
            start = len(rebuilt)
            rebuilt.extend(tokenizer.encode(char, add_special_tokens=False))
            units.append([punctuation + char, start, len(rebuilt)])
            punctuation = ""
        if not units:
            raise ValueError(f"No sung characters in {line!r}")
        lines.append(units)
        boundaries.append(len(rebuilt))
        previous = hi
    rebuilt.extend(prefix[previous:])
    targets = []
    for i, units in enumerate(lines):
        boundary = boundaries[i]
        if boundary >= len(rebuilt):
            raise ValueError("Missing lyric terminator")
        final = ("", boundary, boundary + 1)
        if i + 1 < len(lines) and lines[i + 1][0][1] == boundary + 1:
            final = lines[i + 1][0]
        for unit, (_, start, end) in zip(units, units[1:] + [final]):
            targets.append((unit[0], start, end))
    return rebuilt, targets, [len(line) for line in lines]


def monotone_peaks(weights, minimum=0.055):
    """Maximum-weight ordered matching. Skips are free on either axis.

    Backtracking through prefix maxima avoids assigning the same peak twice
    when the singer omitted a repeated chorus. Prefer earlier lyrics on ties.
    """
    frames, count = weights.shape
    if not frames or not count or not np.isfinite(weights).all():
        raise ValueError("Insufficient or invalid attention data")
    best = np.zeros(frames + 1)
    previous = np.full((count, frames + 1), -1, dtype=np.int32)
    positions = np.arange(frames)
    for i, column in enumerate(weights.T):
        candidates = best[:-1] + column - minimum
        maxima = np.maximum.accumulate(candidates)
        peaks = np.maximum.accumulate(np.where(candidates == maxima, positions, -1))
        improve = maxima > best[1:]
        previous[i, 1:] = np.where(improve, peaks, -1)
        best[1:] = np.maximum(best[1:], maxima)
    selected = np.full(count, -1, dtype=int)
    end = frames
    for i in reversed(range(count)):
        peak = previous[i, end]
        if peak >= 0:
            selected[i] = peak
            end = peak
    return selected


def character_rows(weights, targets, lengths):
    """Return complete rows, rejected line numbers, and interpolated positions."""
    peaks = monotone_peaks(weights)
    rows, omitted, inferred = [], [], []
    offset = 0
    for number, length in enumerate(lengths, 1):
        frames = peaks[offset : offset + length].copy()
        text = [target[0] for target in targets[offset : offset + length]]
        offset += length
        missing = np.flatnonzero(frames < 0)
        # Never fill a whole missing phrase. At most one internal syllable
        # can be estimated, and only between two nearby measured anchors.
        if len(missing) == 1 and 0 < missing[0] < length - 1:
            j = missing[0]
            if 2 <= frames[j + 1] - frames[j - 1] <= MUSIC_TOKEN_RATE_HZ:
                frames[j] = (frames[j - 1] + frames[j + 1]) // 2
                inferred.append((number, int(j + 1)))
        if np.any(frames < 0):
            omitted.append(number)
            continue
        # The query predicts the next music code. Report one frame of lag.
        rows.append((number, list(zip(text, (frames + 1) / MUSIC_TOKEN_RATE_HZ))))
    return rows, omitted, inferred


def stamp(seconds):
    minutes, rest = divmod(round(seconds * 100), 6000)
    return f"{minutes:02}:{rest // 100:02}.{rest % 100:02}"


def character_lrc(rows, enhanced):
    for _, units in rows:
        line = "".join(f"<{stamp(t)}>{ch}" if enhanced else ch for ch, t in units)
        yield f"[{stamp(units[0][1])}]{line}"


def align(model_dir, checkpoint, *, characters, leading_edge=False):
    """Run in a dedicated process. The attention interception is process-global."""
    from mlx_lm import load

    import acemusic.lm

    with np.load(checkpoint, allow_pickle=False) as data:
        state = json.loads(data["metadata"].item()).get("state") or {}
    prefix, codes = state.get("prefix"), state.get("music_tokens")
    if not prefix or not codes or any(type(code) is not int or not 0 <= code < 32768 for code in codes):
        raise ValueError("Expected raw Flash music codes")
    module = Path(acemusic.lm.__file__).with_name("flash_loop.py")
    model, tokenizer = load(
        model_dir,
        trust_remote_code=True,
        model_config={"model_file": str(module), "checkpoint": str(model_dir.resolve())},
    )
    first, _ = validate_music_tokenizer(tokenizer)
    spans = lyric_spans(tokenizer, prefix)
    ids = [first + code for code in codes]
    if characters or (not leading_edge and chinese_only(spans)):
        rebuilt, targets, lengths = character_prompt(tokenizer, prefix, spans)
        weights = replay(model, rebuilt, ids, targets)
        rows, omitted, inferred = character_rows(weights, targets, lengths)
        if not rows:
            raise ValueError("No complete lyric lines could be aligned")
        text = "\n".join(character_lrc(rows, characters)) + "\n"
        return {"text": text, "omitted": omitted, "estimated": inferred}

    weights = replay(model, prefix, ids, spans)
    times = onsets(weights, leading_edge=leading_edge)
    text = "".join(f"[{stamp(t)}]{line}\n" for t, (line, _, _) in zip(times, spans))
    return {"text": text, "omitted": [], "estimated": []}


if __name__ == "__main__":
    from contextlib import redirect_stdout

    try:
        with redirect_stdout(sys.stderr):
            result = align(Path(sys.argv[1]), Path(sys.argv[2]), characters=sys.argv[3] == "elrc")
    except (ValueError, FileNotFoundError) as exc:
        result = {"error": str(exc)}
    print(json.dumps(result, ensure_ascii=False))
