"""CLI entrypoint for Studio external LLM assistant helper."""

from __future__ import annotations

import json
import sys
from pathlib import Path


def _handle_llm(payload: dict) -> dict:
    from . import llm_assistant as llm

    action = payload.get("action", "")
    out_dir = Path(payload["out_dir"])
    body = payload.get("body") or {}

    if action == "config":
        return llm.get_masked_config(out_dir)
    if action == "config/save":
        return llm.save_profile(out_dir, body)
    if action == "config/activate":
        return llm.activate_profile(out_dir, body.get("id", ""))
    if action == "config/delete":
        return llm.delete_profile(out_dir, body.get("id", ""))
    if action == "models":
        return llm.fetch_models(out_dir, body)
    if action == "test":
        return llm.test_profile(out_dir, body)
    if action == "expand":
        return llm.expand_inspiration(
            out_dir,
            body.get("prompt", ""),
            existing_caption=body.get("caption", ""),
            existing_lyrics=body.get("lyrics", ""),
            profile_id=body.get("profile_id"),
        )
    if action == "analyze-audio":
        vdir = Path(body["version_dir"])
        return llm.analyze_audio_style(
            out_dir,
            Path(body["audio_path"]),
            vdir,
            profile_id=body.get("profile_id"),
            force=bool(body.get("force", False)),
        )
    if action == "analyze-media":
        return llm.analyze_media_for_song(
            out_dir,
            images=body.get("images") or [],
            hint=body.get("hint", ""),
            profile_id=body.get("profile_id"),
        )
    raise ValueError(f"Unknown LLM action: {action}")


def main() -> int:
    if len(sys.argv) < 2:
        sys.stderr.write(json.dumps({"error": "Missing studio operation"}))
        return 2
    op = sys.argv[1]
    payload = json.loads(sys.stdin.read() or "{}")
    try:
        if op == "llm":
            result = _handle_llm(payload)
        else:
            raise ValueError(f"Unknown studio op: {op}")
        sys.stdout.write(json.dumps(result, ensure_ascii=False))
        sys.stdout.flush()
        return 0
    except Exception as exc:
        sys.stderr.write(json.dumps({"error": str(exc)}, ensure_ascii=False))
        sys.stderr.flush()
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
