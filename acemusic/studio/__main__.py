"""CLI entrypoint for Studio LRC alignment helper."""

from __future__ import annotations

import json
import sys
from pathlib import Path


def _write_json(stream, data: dict) -> None:
    stream.write(json.dumps(data, ensure_ascii=False))
    stream.flush()


def main() -> int:
    if len(sys.argv) < 2:
        _write_json(sys.stderr, {"error": "Missing studio operation"})
        return 2
    op = sys.argv[1]
    raw_in = sys.stdin.read()
    payload = json.loads(raw_in or "{}")
    try:
        if op == "align_lyrics":
            from .align_lyrics import align_lyrics_for_session

            vdir = Path(payload["version_dir"])
            lrc = align_lyrics_for_session(vdir, raw_lyrics=payload.get("raw_lyrics") or None)
            (vdir / "lyrics.lrc").write_bytes(lrc.encode("utf-8", errors="replace"))
            result = {"lrc": lrc}
        else:
            raise ValueError(f"Unknown studio op: {op}")
        _write_json(sys.stdout, result)
        return 0
    except Exception as exc:
        _write_json(sys.stderr, {"error": str(exc)})
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
