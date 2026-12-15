"""Experimental MLX line and Chinese character timing from a Flash state.npz (no audio required).

From the repository root in an MLX environment:
PYTHONPATH=. python src/tools/dev/lyrics_attention.py lm-mlx-4bit state.npz -o song.lrc
PYTHONPATH=. python src/tools/dev/lyrics_attention.py lm-mlx-4bit state.npz --characters -o song.elrc

Only for research. The first four heads and threshold are exploratory.
Use --allow-partial to omit weak lines. Estimated characters and omitted
lines are reported on stderr, numbered from one, excluding section tags.
"""

import argparse
import sys
from pathlib import Path

from acemusic.lyrics_attention import align


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", type=Path)
    parser.add_argument("checkpoint", type=Path)
    parser.add_argument("-o", "--output", type=Path, required=True)
    parser.add_argument("--leading-edge", action="store_true", help="Use the first active frame for comparison")
    parser.add_argument("--characters", action="store_true", help="Chinese character timing (Enhanced LRC)")
    parser.add_argument("--allow-partial", action="store_true", help="Omit weak lines and report their numbers")
    args = parser.parse_args()
    if args.output.exists():
        parser.error(f"Output already exists: {args.output}")
    if args.output.suffix.lower() == ".elrc":
        args.characters = True
    if args.characters and args.leading_edge:
        parser.error("--leading-edge is only for line timing")
    result = align(args.model, args.checkpoint, characters=args.characters, leading_edge=args.leading_edge)
    if result["omitted"]:
        message = f"Insufficient evidence for lines: {result['omitted']}"
        if not args.allow_partial:
            parser.error(message)
        print(message, file=sys.stderr)
    if result["estimated"]:
        print(f"Estimated (line, character): {result['estimated']}", file=sys.stderr)
    with args.output.open("x", encoding="utf-8") as out:
        out.write(result["text"])


if __name__ == "__main__":
    try:
        main()
    except ValueError as exc:
        raise SystemExit(str(exc)) from exc
