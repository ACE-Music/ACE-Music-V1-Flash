"""What a music model says about itself, and what the engine asks of every one of them.

The engine knows no model by its name. ``chosen`` finds the class of the model it was started
with; what that can do stands in its class, where it can be read before anything is loaded, and
``load`` loads it. A new model is a class like these and one line in ``MODELS``.
"""

import hashlib
from importlib import import_module
import json
from typing import NamedTuple

from . import reference
from .options import validate_options


class Entry(NamedTuple):
    argument: str | None  # the option of the engine that chooses it
    where: str  # its class, imported only when it is chosen
    takes: dict = {}  # how argparse reads that option
    others: dict = {}  # further options of the model, each in the same way
    # Whether a song is kept with the latent of its audio. It stands here because a song can be
    # opened while another model is loaded.
    keeps_latent: bool = False


FLAG = dict(action="store_true")

# By the name that is saved with a song. Flash's songs have none, and no option chooses it.
MODELS = {
    "acemusic-api": Entry("api_model", "acemusic.backend.acemusic_api:Pipeline"),
    "audiocpp": Entry("audiocpp", "acemusic.backend.audiocpp:Pipeline"),
    "ace-step-1.0": Entry("step10", "acemusic.backend.step10.pipeline:Step10", FLAG),
    "yue2": Entry("yue2", "acemusic.backend.yue2.native:YuE2", FLAG),
    "ace-step-1.5": Entry(
        "step_dit",
        "acemusic.backend.step15.pipeline:Step15",
        dict(choices=("turbo", "sft", "xl-turbo", "xl-sft")),
        {
            "step_lm": dict(choices=("4B", "0.6B"), default="4B"),
            "step_vae": dict(choices=("official", "scragvae"), default="official"),
        },
    ),
    "flash": Entry(None, "acemusic.flash:Flash", keeps_latent=True),
}


def add_arguments(parser):
    """The options that choose a model, of which one can be given, and what else a model takes."""
    choice = parser.add_mutually_exclusive_group()
    for entry in MODELS.values():
        if entry.argument:
            choice.add_argument(f"--{entry.argument.replace('_', '-')}", **entry.takes)
        for name, takes in entry.others.items():
            parser.add_argument(f"--{name.replace('_', '-')}", **takes)


def chosen(args):
    """The class of the model these launch arguments name."""
    entry = next(one for one in MODELS.values() if one.argument is None or getattr(args, one.argument, None))
    module, name = entry.where.split(":")
    return getattr(import_module(module), name)


def keeps_latent(options):
    """Whether the song with these options is kept with the latent of its audio."""
    entry = MODELS.get(options.get("model") or "flash")
    return entry is None or entry.keeps_latent


def on_metal(args):
    return getattr(args, "backend", None) == "mlx"


def _takes_dit_lora(args):
    return getattr(args, "backend", None) != "cpp"


def _without_plan(values):
    # A plan-only request must never start an expensive whole-song generation.
    plan_only = values.get("music") is False and values.get("abc") is False
    return plan_only or values.get("plan_caption") or values.get("plan_caption_prompt")


def _filtered(values, name):
    strength = values.get(name)
    if strength in (None, "", False):
        return False
    try:
        # What is no strength at all is refused with the other options.
        return 0 < float(strength) <= 1
    except (TypeError, ValueError):
        return False


# What only some models can do: whether a request asks for it, and what the others answer.
FEATURES = {
    "plan": (_without_plan, "Plan editing requires Flash"),
    "references": (
        lambda values: any(values.get(kind) for kind in reference.KINDS),
        "Voice and style references require Flash",
    ),
    "recording": (
        lambda values: "reference_id" in values,
        "Direct source audio requires ACE-Step 1.5. Use a score for Flash or YuE2",
    ),
    "no thinking": (
        lambda values: values.get("think") is False,
        "Generation without thinking requires ACE-Step 1.5",
    ),
    "hissyfilter": (
        lambda values: _filtered(values, "hissyfilter"),
        "The Hissyfilter runs only on Flash, after its audio decoder",
    ),
    "frame_filter": (
        lambda values: _filtered(values, "frame_filter"),
        "The frame filter runs only on Flash, inside its audio decoder",
    ),
}
# The same for what the engine does with a model beside making songs.
OPERATIONS = {
    **dict.fromkeys(
        ("initialize", "retake", "encode", "make_reference", "profile", "profile_options", "profile_validate"),
        "This operation requires Flash",
    ),
    "write_words": "Only ACE-Step 1.5 writes the words of a song by itself",
}


def cover_score(values):
    """The score a cover follows, moved for another voice, for a model that only follows it."""
    from .cover.transpose import for_voice
    from .lm.stages import completed_abc_prefix

    score = values["score"]
    if not isinstance(score, str) or not completed_abc_prefix(score):
        raise ValueError("The musical score needs a K: header and at least one complete bar")
    if (
        any(values.get(name) not in (None, "") for name in ("score_bpm", "score_speed"))
        or values.get("score_chords", True) in (False, "false")
        or values.get("score_instrumental") in (True, "true")
    ):
        raise ValueError("A score at another tempo, without its chords or without a singer requires Flash")
    return for_voice(score.strip(), values)


def audio_options(values, minimum, maximum, *, streaming=False):
    if values.get("score") or values.get("abc") or not values.get("music", True):
        raise ValueError("Select Flash for ABC output or use a supported reference song")
    duration = values.get("duration")
    if duration not in (None, "") and float(duration) == -1:
        duration = None
    options = validate_options(
        {
            **values,
            "abc": False,
            "concurrency": 1,
            "streaming": streaming,
            "duration": duration,
            "sampler": "midpoint",
            "steps": 16,
            "cfg_scale": 1,
        }
    )
    for key in ("duration", "max_duration"):
        seconds = options[key]
        if seconds is None:
            continue
        if not seconds.is_integer() or not minimum <= seconds <= maximum:
            raise ValueError(f"Choose a {key} of {minimum}–{maximum} whole seconds")
        options[key] = int(seconds)
    if options["seed"] >= 2**63:
        raise ValueError("Seed must be less than 2^63")
    return options


def assignment(options, batch, **revision):
    options.update(revision)
    return dict(
        options=options,
        batch_count=int(batch or 1),
        schema=1,
        model_revision=revision,
        group_key=hashlib.sha256(json.dumps(revision, sort_keys=True).encode()).hexdigest(),
        capacity=1,
    )


class SongModel:
    """One music model. Its class describes it; an instance has it loaded.

    Most models hand over a song as a whole: ``render`` makes it, and ``run`` here does what is
    the same for all of them. A checkpoint then contains model-specific intermediate data until
    all audio is ready.
    """

    name = None  # as in MODELS
    accepts = frozenset()  # of FEATURES
    operations = frozenset()  # of OPERATIONS
    seconds = None  # the shortest and the longest song
    no_lora = "This model does not take LoRA adapters"  # said at the start, unless lora.TARGETS has it

    streaming = False  # plays a song while it is made
    staged = False  # its networks take turns in the memory
    can_initialize = False  # the precision can be changed while it is loaded
    warmup = False

    device = None
    audio_backend = "pytorch"
    # What runs its language model and how many bits the weights have there, where it has one.
    backend = bits = None

    @classmethod
    def variant(cls, args):
        """Which of its forms was chosen, where it has several. Told before it is loaded."""
        return {}

    @classmethod
    def chosen_dit(cls, args):
        """Which of its DiTs was chosen, where it has several. An adapter fits only one."""
        return None

    @classmethod
    def adapters(cls, args):
        """Check the chosen adapters before anything is loaded: what is told of each, by its slot."""
        from . import lora

        given = {slot: getattr(args, slot, None) for slot in ("lora", "dit_lora")}
        slots = lora.slots(cls.name)
        if not slots and any(given.values()):
            raise ValueError(cls.no_lora)
        found = {}
        for slot, target in slots.items():
            if slot == "dit_lora" and given[slot] and not _takes_dit_lora(args):
                raise ValueError(lora.NO_DIT_LORA)
            found[slot] = lora.configure(given[slot], getattr(args, f"{slot}_scale", 1.0), target, cls.chosen_dit(args))
        if given["dit_lora"] and "dit_lora" not in slots:
            raise ValueError("A separate DiT LoRA requires Flash")
        return {slot: info for slot, info in found.items() if info}

    @classmethod
    def examine_lora(cls, args, header, config):
        """The slot for an adapter of which only the header was read, or why it cannot be used."""
        from . import lora

        if not lora.slots(cls.name):
            raise ValueError("This model does not take LoRA adapters")
        dit = cls.chosen_dit(args)
        return lora.examine(
            header,
            config,
            cls.name,
            dit,
            weights=lora.weights(cls.name, args.models, dit),
            takes_dit=_takes_dit_lora(args),
        )

    @classmethod
    def load(cls, args, on_load):
        """Load it. ``on_load`` hears how far that is."""
        return cls(args)

    def warmup_song(self):
        """The options of a song to make before it is called ready, where loading alone does not show that it runs."""
        return None

    def check_warmup(self, session):
        """Refuse to be called ready where that song did not become what it has to be."""

    def describe(self, info):
        """Write into ``info`` what the service, the page and the command line read about it."""
        info.update(
            model=self.name,
            lm_backend=self.backend,
            audio_backend=self.audio_backend,
            audio_device=self.device,
            streaming=self.streaming,
            staged=self.staged,
            dit_window_frames=None,
        )
        if self.bits is not None:
            info["lm_precision"] = "BF16" if self.bits == 16 and self.backend == "mlx" else f"{self.bits}-bit"

    def check(self, values):
        """Refuse what this model cannot do, before its own rules are asked."""
        for feature, (wanted, refusal) in FEATURES.items():
            if feature not in self.accepts and wanted(values):
                raise ValueError(refusal)

    def normalize(self, values):
        """The checked options of a request, with what has to stay the same for a song to go on."""
        raise NotImplementedError

    def render(self, session):
        """The audio of a song, or None where it was published as it was made."""
        raise NotImplementedError

    def run(self, session):
        session.status = "running"
        session.emit("status", status="running", seed=session.options["seed"])
        try:
            pcm = self.render(session)
            if session.cancelled.is_set():
                raise InterruptedError
            if pcm is not None:
                session.append(0, pcm)
                session.timeline.committed = len(pcm)
            elif not session.timeline.committed:
                raise ValueError("Empty audio stream")
            session.status = "complete"
        except Exception as error:
            if not (isinstance(error, InterruptedError) and session.cancelled.is_set()):
                # What was heard stays part of the song. The engine says why it ended.
                session.save(status="failed")
                raise
            session.status = "paused"
        finally:
            self.rest()
        session.save()

    def rest(self):
        """Between songs: models that take turns on the card leave it."""
        if self.staged:
            self.close()

    def leave(self):
        """Nothing is made now, and a clip needs the card. Only for a model that the next song brings back."""

    def close(self):
        raise NotImplementedError


class MetalOwner:
    """MLX streams belong to the thread that loaded the model, across assignments.

    What computes nothing is answered at once: a request is checked while a song is made.
    """

    warmup = False

    def __init__(self, factory, *args):
        from concurrent.futures import ThreadPoolExecutor

        self.worker = ThreadPoolExecutor(max_workers=1, thread_name_prefix="metal")
        try:
            self.pipeline = self.worker.submit(factory, *args).result()
        except BaseException:
            self.worker.shutdown()
            raise

    def warmup_song(self):
        return self.pipeline.warmup_song()

    def describe(self, info):
        self.pipeline.describe(info)

    def check(self, values):
        self.pipeline.check(values)

    def normalize(self, values):
        return self.pipeline.normalize(values)

    def run(self, session):
        self.worker.submit(self.pipeline.run, session).result()

    def write_words(self, request, cancelled):
        return self.worker.submit(self.pipeline.write_words, request, cancelled).result()

    def leave(self):
        self.worker.submit(self.pipeline.leave).result()

    def close(self):
        try:
            self.worker.submit(self.pipeline.close).result()
        finally:
            self.worker.shutdown()
