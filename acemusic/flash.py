"""ACE Music V1 Flash as the engine sees it: its requests, its facts and its warm-up.

What it computes is in ``pipeline.py``.
"""

import hashlib
import json
from pathlib import Path

from . import reference
from .backend import worker_commands
from .lm.contract import prepare_user_prompt
from .options import validate_options
from .pipeline import Pipeline
from .song_model import FEATURES, OPERATIONS, SongModel
from .timeline import CONTEXT, FRAME_RATE, HOP, WINDOW_FRAMES

NO_HISSYFILTER = (
    "The Hissyfilter needs the PyTorch or MLX audio backend and its weights: "
    "run acemusic setup --audio-encoder, then restart the service, or turn the filter off"
)
NO_FRAME_FILTER = "The frame filter needs the PyTorch or MLX audio backend: change the backend, or turn the filter off"
NO_FILTER = {"hissyfilter": NO_HISSYFILTER, "frame_filter": NO_FRAME_FILTER}
# The audio workers whose decoder has the frame filter.
FRAME_FILTER_WORKERS = {"acemusic.backend.mlx.worker", "acemusic.backend.pytorch.worker"}


class Flash(Pipeline, SongModel):
    name = "flash"
    accepts = frozenset(FEATURES) - {"recording", "no thinking"}
    operations = frozenset(OPERATIONS) - {"write_words"}

    def __init__(self, args, on_load=None):
        commands = json.loads(args.commands.read_text(encoding="utf-8")) if args.commands else worker_commands(args)
        self.args = args
        self.songs = args.out.resolve() / "versions"
        # What the workers said when they were asked last. Requests are checked against it.
        self.facts = {"max_batch": 1}
        if "--hissyfilter" in commands.get("audio", []):
            self.facts["hissyfilter"] = True
        if FRAME_FILTER_WORKERS.intersection(commands.get("audio", [])):
            self.facts["frame_filter"] = True
        super().__init__(commands, args.out.resolve() / "logs", staged=args.staged, on_load=on_load, quiet=True)

    @classmethod
    def load(cls, args, on_load):
        return cls(args, on_load)

    def warmup_song(self):
        preset = json.loads((Path(__file__).parent / "data" / "warmup.json").read_text())
        frames = WINDOW_FRAMES + HOP if self.args.fixed_window else WINDOW_FRAMES
        return validate_options(
            dict(
                preset,
                abc=False,
                music=True,
                seed=831001,
                duration=frames / FRAME_RATE,
                fixed_window=self.args.fixed_window,
            )
        )

    def check_warmup(self, session):
        """The models are ready only after the warm-up song produced both expected windows."""
        expected = (
            [(0, WINDOW_FRAMES), (HOP, HOP + WINDOW_FRAMES)]
            if self.args.fixed_window
            else [(0, CONTEXT), (0, WINDOW_FRAMES)]
        )
        actual = [(event["start"], event["end"]) for event in session.events if event["event"] == "decoder"]
        same = (
            len(actual) == len(expected)
            and actual[:-1] == expected[:-1]
            and actual[-1][0] == expected[-1][0]
            and actual[-1][0] < actual[-1][1] <= expected[-1][1]
        )
        if session.status != "complete" or not same:
            for event in session.events:
                if event["event"] == "error":
                    raise RuntimeError(event["message"])
            raise RuntimeError(f"warmup {session.status}, expected {expected}, got {actual}")

    def describe(self, info):
        lm = self.workers.get("lm")
        audio = self.workers.get("dit")
        ready = (lm.ready if lm else None) or {}
        ar = (audio.ready if audio else None) or {}
        precision = ready.get("weight_precision")
        if lm is None and self.staged and self.can_initialize:
            # The LM exits during the audio stage. Its selected precision still applies.
            bits = self.args.bits or 4
            precision = "BF16" if bits == 16 else f"{bits}-bit"
        if ready.get("loop_depth") is not None:
            self.facts["loop_depth"] = ready["loop_depth"]
        decoder = self.workers.get("decoder")
        if self.facts.get("frame_filter") and decoder and decoder.ready and not decoder.ready.get("frame_filter"):
            # Only the worker knows whether it took a decoder without the filter (Moore Threads).
            self.facts["frame_filter"] = False
        self.facts.update(
            flash_precision=precision,
            lm_backend=ready.get("backend"),
            audio_backend=ar.get("backend"),
            audio_device=ar.get("device"),
            max_batch=self.max_batch,
            can_initialize=self.can_initialize,
        )
        info.update(self.facts)
        if not self.args.commands:
            dit = json.loads((self.args.dit / "config.json").read_text())
            info.update(dit_patch_size=dit["patch_size"])

    def check(self, values):
        super().check(values)
        for name, missing in NO_FILTER.items():
            filtered, _ = FEATURES[name]
            if filtered(values) and not self.facts.get(name):
                raise ValueError(missing)

    def normalize(self, values):
        normalized = validate_options({**values, "fixed_window": self.args.fixed_window})
        if any(normalized.get(kind) for kind in reference.KINDS):
            self.check_references(normalized)
        # Custom workers can supply the depth they actually loaded in the ready message.
        depth = self.facts.get("loop_depth")
        if depth is None and not self.args.commands:
            from .lm.loop_config import loop_depth

            depth = loop_depth()
        revision = {"precision": self.facts.get("flash_precision")}
        if depth is not None:
            normalized["loop_depth"] = revision["loop_depth"] = depth
        if self.facts.get("flash_precision"):
            normalized["flash_precision"] = self.facts["flash_precision"]
        # This mirrors Pipeline.run_group's compatibility contract in one model-owned place.
        compatible = json.dumps(
            [
                normalized["sampling"],
                normalized["concurrency"],
                normalized.get("flash_precision"),
            ],
            sort_keys=True,
        )
        return dict(
            options=normalized,
            batch_count=int(values.get("batch") or 1),
            schema=1,
            model_revision=revision,
            group_key=hashlib.sha256(compatible.encode()).hexdigest(),
            capacity=min(normalized["concurrency"], self.facts["max_batch"]),
        )

    def check_references(self, options):
        """Refuse a song whose clips are not prepared, or whose words do not fit with them."""
        for kind in reference.KINDS:
            if not options.get(kind):
                continue
            if self.facts.get("audio_backend") == "cpp":
                raise ValueError("Voice and style references need the PyTorch or MLX audio backend")
            clip = reference.load(self.songs / options[kind], kind)
            if clip is None:
                raise ValueError(f"Prepare this song as a {kind} reference first")
            if kind == "voice":
                try:
                    for caption in filter(None, (options["caption"], options.get("plan_caption"))):
                        prepare_user_prompt(
                            caption, reference.voice_lyrics(clip["lyrics"], options["lyrics"]), strict=True
                        )
                except ValueError:
                    raise ValueError(
                        "The description, the lyrics and the words of the voice clip must fit 4096 characters together"
                    ) from None
