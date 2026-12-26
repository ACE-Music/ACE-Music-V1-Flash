"""Export the accepted Flash music codes from a checkpoint header."""

from . import contract


def export_music_codes(saved: dict) -> dict:
    state = saved.get("state") or {}
    if not state.get("lm_complete") or not state.get("music_tokens"):
        raise ValueError("This checkpoint has no completed Flash music codes")
    codes = contract.validate_music_codes(state["music_tokens"])
    options = saved["options"]
    return {
        "format_version": 1,
        "token_id_space": "music_code",
        "token_ids": codes,
        "token_text": contract.music_code_text(codes),
        "tokens_per_sec": contract.MUSIC_TOKEN_RATE_HZ,
        "duration_sec": len(codes) / contract.MUSIC_TOKEN_RATE_HZ,
        "song_id": saved["id"],
        "seed": options.get("seed"),
        "caption": options.get("caption"),
        "lyrics": options.get("lyrics"),
        "use_abc": options.get("abc"),
    }
