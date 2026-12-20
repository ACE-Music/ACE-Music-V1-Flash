"""CLI entrypoint for Studio partial audio patch helper."""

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
    payload = json.loads(sys.stdin.read() or "{}")
    try:
        if op == "audio_patch":
            from .audio_patch import patch_audio_to_file

            result = patch_audio_to_file(
                Path(payload["dst_wav"]),
                Path(payload["src_wav"]),
                Path(payload["out_wav"]),
                dst_start=float(payload.get("dst_start", 0.0)),
                dst_end=float(payload.get("dst_end", 0.0)),
                src_start=float(payload.get("src_start", 0.0)),
                src_end=float(payload["src_end"]) if payload.get("src_end") is not None else None,
                offset_ms=float(payload.get("offset_ms", 0.0)),
                crossfade_ms=float(payload.get("crossfade_ms", 30.0)),
                gain_db=float(payload.get("gain_db", 0.0)),
                match_loudness=bool(payload.get("match_loudness", False)),
            )
        else:
            raise ValueError(f"Unknown studio op: {op}")
        _write_json(sys.stdout, result)
        return 0
    except Exception as exc:
        _write_json(sys.stderr, {"error": str(exc)})
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
