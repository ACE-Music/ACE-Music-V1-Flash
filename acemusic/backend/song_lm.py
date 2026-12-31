"""The language model of a song, for every model that writes tokens first and audio afterwards.

One paradigm for YuE2 and ACE-Step 1.5, after Flash's: a model says what it is made of
(``Checkpoint``) and how it samples (``Sampling``); everything else is decided here. vLLM writes
the tokens where it runs and there is memory for it, PyTorch otherwise. The card is shared with the
audio models, which PyTorch runs. On smaller cards the weights are INT8 or INT4 (``quantize``).
vLLM has a process of its own. Where the card cannot hold both, it leaves the card between songs:
it sleeps, with its weights in the computer's memory, or it ends where it cannot sleep (Windows,
or too little memory).
"""

from dataclasses import dataclass
import gc
import importlib.util
import json
import math
import os
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory
from typing import Callable
from uuid import uuid4

from .quantize import configuration, packed_size, width
from ..host.logging_setup import get_logger

GIB = 2**30
ARCHITECTURE = "AceSongLanguageModel"
# The weights of a Qwen3. A checkpoint may hold other models too.
WEIGHTS = re.compile(
    r"model\.(embed_tokens|norm)\.weight|lm_head\.weight|model\.layers\.\d+\."
    r"(input_layernorm|post_attention_layernorm|self_attn\.(q|k|v|o)_proj|self_attn\.(q|k)_norm"
    r"|mlp\.(gate|up|down)_proj)\.weight"
)
PROCESSORS = [
    "acemusic.backend.song_vocab:AllowedTokens",
    "acemusic.backend.pytorch.lm_window_penalty:StageWindowPenalty",
]
# What vLLM takes beside the weights and the cache: the CUDA contexts of its two processes, the
# captured graph and the memory of one prefill. Measured with YuE2 and ACE-Step 1.5's 4B model.
OVERHEAD = int(1.25 * GIB)
# What PyTorch keeps on the card beside its models once it has worked.
LEFT_BEHIND = GIB // 2
# The context grows in steps of this many tokens.
STEP = 256
# A prompt is read in pieces of this size, so a long one needs no more memory than a short one.
PREFILL = 2048
# Memory the computer keeps for everything else while the weights of a sleeping engine wait in it.
SPARE_RAM = 6 * GIB
log = get_logger("song-lm")


def available(device=None):
    """Whether vLLM is installed and ``device`` is the GPU that it would use."""
    if importlib.util.find_spec("vllm") is None or str(device or "auto") not in ("auto", "cuda", "cuda:0"):
        return False
    import torch

    return torch.cuda.is_available()


def weight_bytes(files, wanted=lambda name: True, bits=lambda name: 16):
    """What the weights in these safetensors files take, from their headers. ``bits`` tells their width."""
    total = 0
    for path in files:
        with open(path, "rb") as file:
            header = json.loads(file.read(int.from_bytes(file.read(8), "little")))
        for name, tensor in header.items():
            if name != "__metadata__" and wanted(name):
                total += packed_size(math.prod(tensor["shape"]), bits(name))
    return total


@dataclass(frozen=True)
class Checkpoint:
    """What a model says about its language model, which has the architecture of Qwen3."""

    name: str  # As in the settings; a LoRA is chosen for this name.
    path: Path
    longest: int  # The context wanted, and the least that a song can be written with.
    shortest: int
    audio: int  # Bytes that the audio models take on the card while they work.
    careful: int = 0  # The first layers that an INT4 model keeps in INT8.
    pytorch: Callable | None = None  # Loads the model for PyTorch, where the caller does not do it.

    def config(self):
        return json.loads((self.path / "config.json").read_text(encoding="utf-8"))

    def size(self, bits=16):
        files = self.path.glob("*.safetensors")
        return weight_bytes(files, WEIGHTS.fullmatch, lambda name: width(name, bits, self.careful))

    def token(self):
        """The bytes that the key/value cache takes for one token."""
        config = self.config()
        head = config.get("head_dim") or config["hidden_size"] // config["num_attention_heads"]
        return config["num_hidden_layers"] * 2 * config["num_key_value_heads"] * head * 2

    def described(self, bits=16):
        """The configuration of the Qwen3 alone, for vLLM."""
        kept = (
            "hidden_size", "intermediate_size", "num_hidden_layers", "num_attention_heads", "num_key_value_heads",
            "head_dim", "vocab_size", "rms_norm_eps", "rope_theta", "max_position_embeddings",
        )  # fmt: skip
        config = self.config()
        return dict(
            {name: config[name] for name in kept},
            architectures=[ARCHITECTURE],
            model_type="qwen3",
            hidden_act="silu",
            tie_word_embeddings=bool(config.get("tie_word_embeddings")),
            attention_bias=False,
            attention_dropout=0.0,
            use_sliding_window=False,
            torch_dtype="bfloat16",
            ace_model=self.name,
            ace_bits=bits,
            ace_careful=self.careful,
            **({} if bits == 16 else {"quantization_config": configuration(bits, self.careful)}),
        )


@dataclass(frozen=True)
class Sampling:
    """The tokens ``allowed``, and the one that ``end``s the answer, drawn as the model wants it."""

    allowed: range
    max_tokens: int
    seed: int
    end: int | None = None
    min_tokens: int = 0
    temperature: float = 1.0
    top_p: float = 1.0
    top_k: int = 0
    penalty: float = 1.0  # For tokens among the last ``window`` ones, once for each time.
    window: int = 0

    def vllm(self):
        from vllm import SamplingParams

        return SamplingParams(
            temperature=self.temperature,
            top_p=self.top_p,
            top_k=self.top_k or -1,
            min_tokens=self.min_tokens,
            max_tokens=self.max_tokens,
            seed=self.seed,
            ignore_eos=True,
            stop_token_ids=[self.end] if self.end is not None else None,
            detokenize=False,
            extra_args={
                "ace_allowed": [self.allowed.start, self.allowed.stop, self.end],
                "ace_window": self.window if self.penalty != 1 else 0,
                "ace_penalty": self.penalty,
            },
        )


class SongLM:
    """Writes the tokens of one song at a time and leaves the card where the audio needs it.

    ``runtime`` is what the person chose: "vllm", another name for PyTorch, or None for vLLM
    where it runs. ``bits`` is the width of the weights, ``cache`` and ``share`` are vLLM's memory
    where somebody set them by hand.
    """

    def __init__(self, checkpoint, device, *, runtime=None, bits=None, leaves=False, cache=None, share=None):
        self.checkpoint = checkpoint
        self.device = device
        self.demanded = runtime == "vllm"
        if self.demanded and not available(device):
            raise ValueError("vLLM is not installed here or cannot use this device")
        self.fast = self.demanded or (runtime is None and available(device))
        self.cache, self.share = cache, share
        self.context = 0
        self.engine = self.folder = self.model = None
        self.sleeps = self.asleep = False
        self.chosen = bits
        self.bits, together = self.width(bits)
        self.leaves = leaves or not together

    @property
    def backend(self):
        return "vllm" if self.fast else "transformers"

    def width(self, chosen=None):
        """The bits of a weight, and whether the card then holds the audio models at work as well.

        The most precise width that lets both stay on the card. Where none does, INT8: it writes
        almost the same tokens as BF16 and is moved to and from the card in half the time. INT4
        is for cards that INT8 does not fit on.
        """
        if not self.fast:
            return 16, self.fits(16, self.checkpoint.audio)
        for bits in (chosen,) if chosen else (16, 8):
            if self.fits(bits, self.checkpoint.audio):
                return bits, True
        return chosen or (8 if self.fits(8) else 4), False

    def fits(self, bits, audio=0):
        """Whether the card has the memory for the language model, beside ``audio`` bytes."""
        import torch

        device = torch.device("cuda" if self.device in (None, "auto") else self.device)
        if device.type != "cuda" or not torch.cuda.is_available():
            return True
        total = torch.cuda.get_device_properties(device).total_memory
        cache = self.checkpoint.longest * self.checkpoint.token()
        need = self.checkpoint.size(bits) + cache + OVERHEAD + (audio or LEFT_BEHIND)
        # The desktop and other programs use the card as well.
        return need <= 0.95 * total

    def plan(self, free, total):
        """vLLM's context, the cache for it in bytes and its share of the card.

        Where other programs left too little room, the weights get narrower, unless somebody
        chose their width.
        """
        size, token = self.checkpoint.size(self.bits), self.checkpoint.token()
        # vLLM divides the cache into blocks and keeps some for itself, so it gets more than the
        # context needs, which is a whole number of steps.
        spare = STEP * token
        room = (self.cache or free - size - OVERHEAD) - spare
        context = min(self.checkpoint.longest, int(room) // token // STEP * STEP)
        if context < self.checkpoint.shortest:
            if self.bits > 4 and not self.chosen:
                self.bits //= 2
                return self.plan(free, total)
            need = size + OVERHEAD + spare + self.checkpoint.shortest * token
            raise RuntimeError(f"vLLM needs {need / GIB:.1f} GiB of graphics memory; {free / GIB:.1f} GiB are free")
        if self.leaves and not self.cache:
            # The audio models leave something behind on the card after the first song.
            context = max(self.checkpoint.shortest, min(context, int(room - LEFT_BEHIND) // token // STEP * STEP))
        cache = self.cache or context * token + spare
        # vLLM only checks that this share is free, after its processes took their own part.
        return context, cache, self.share or min(0.98, (size + cache) / total)

    def start(self):
        # Importing these also prepares the library path for ROCm.
        from .pytorch.lm import compute_dtype
        from .pytorch.lm_plugin import enable_plugin, register
        from ..host.windows_cache import configure_vllm_cache
        from ..host.worker_startup import configure_flashinfer_sampler

        configure_vllm_cache()
        configure_flashinfer_sampler()
        if sys.platform == "win32":
            # The Windows build of vLLM has no FlashInfer sampler.
            os.environ.setdefault("VLLM_USE_FLASHINFER_SAMPLER", "0")
        os.environ.setdefault("VLLM_USE_V2_MODEL_RUNNER", "1")
        enable_plugin()
        import torch
        from vllm import EngineArgs, LLMEngine
        from vllm.platforms import current_platform

        register()
        torch.cuda.empty_cache()
        self.context, cache, share = self.plan(*torch.cuda.mem_get_info(0))

        def engine(**options):
            # Not vllm.LLM: it warms up a chat template, which these models do not have, and the
            # error it logs would be taken for the reason of a later one (host/failure.py).
            return LLMEngine.from_engine_args(EngineArgs(**options))

        self.folder = TemporaryDirectory(prefix="acemusic-lm-")
        description = json.dumps(self.checkpoint.described(self.bits))
        Path(self.folder.name, "config.json").write_text(description, encoding="utf-8")
        options = dict(
            model=str(self.checkpoint.path),
            hf_config_path=self.folder.name,
            skip_tokenizer_init=True,
            generation_config="vllm",
            dtype=compute_dtype(current_platform),
            max_model_len=self.context,
            max_num_seqs=1,
            max_num_batched_tokens=min(PREFILL, self.context),
            enable_prefix_caching=False,
            kv_cache_memory_bytes=int(cache),
            gpu_memory_utilization=share,
            logits_processors=PROCESSORS,
            # CUDA graphs alone write as fast as with torch.compile, and the engine starts in half
            # the time (YuE2 on an H100: 333 against 349 tokens/s, 21 against 42 seconds).
            compilation_config={"mode": 0},
            disable_log_stats=True,
        )
        self.sleeps = self.leaves and self.can_sleep()
        try:
            self.engine = engine(**options, enable_sleep_mode=self.sleeps)
        except Exception as error:
            if not self.sleeps:
                raise
            log.warning("vLLM did not start with its sleep mode ({}). It ends after every song instead", error)
            self.sleeps = False
            self.engine = engine(**options, enable_sleep_mode=False)
        log.info("{} in vLLM with {}-bit weights, for {} tokens", self.checkpoint.name, self.bits, self.context)

    def can_sleep(self):
        try:
            import psutil
            from vllm.device_allocator.cumem import cumem_available
        except (ImportError, OSError, AssertionError):
            return False
        return cumem_available and psutil.virtual_memory().available > self.checkpoint.size(self.bits) + SPARE_RAM

    def wake(self):
        """Have vLLM ready on the card. Whether it is; where it cannot run, PyTorch takes over."""
        if not self.fast:
            return False
        try:
            if self.asleep:
                try:
                    self.engine.wake_up()
                    self.asleep = False
                except Exception as error:
                    # Something else took its place on the card. A new engine fits into what is left.
                    log.info("vLLM starts again, for it could not wake up: {}", error)
                    self.close()
            if self.engine is None:
                self.start()
            return True
        except Exception as error:
            self.close()
            if self.demanded:
                raise
            self.fast = False
            # PyTorch has the weights in 16 bits: there may be no room for them beside the audio.
            self.bits, together = self.width()
            self.leaves = self.leaves or not together
            log.opt(exception=error).warning(
                "vLLM cannot run {} here, so PyTorch writes its songs, more slowly: {}", self.checkpoint.name, error
            )
            return False

    @property
    def away(self):
        """Whether nothing is on the card, so that the next song has to load the model first."""
        return (self.engine is None or self.asleep) and self.model is None

    def load(self):
        """Load what will write the songs before the first one."""
        if not self.wake() and self.checkpoint.pytorch:
            self.pytorch()

    def write(self, prompt, sampling, on_tokens=None, cancelled=None):
        """The tokens after ``prompt``, or None where PyTorch has to write them.

        ``on_tokens`` gets them as they come.
        """
        if not self.wake():
            return None
        if len(prompt) + sampling.max_tokens > self.context:
            log.info("this song needs a longer context than vLLM has room for here; PyTorch writes it")
            self.rest()
            return None
        try:
            request = {"prompt_token_ids": list(prompt)}
            return follow(self.engine, request, sampling.vllm(), on_tokens, cancelled)
        except Exception as error:
            if type(error).__name__ == "EngineDeadError":
                # The next song starts a new engine rather than asking a dead one.
                self.close()
            raise

    def pytorch(self):
        """The model for PyTorch, loaded when it is needed."""
        if self.model is None:
            self.model = self.checkpoint.pytorch()
        return self.model

    def rest(self):
        """Leave the card to the audio models until the next song."""
        if not self.leaves:
            return
        if self.engine is not None and self.sleeps:
            if not self.asleep:
                self.engine.sleep(level=1)
                self.asleep = True
        else:
            self.close()

    def close(self):
        engine, self.engine, self.model, self.asleep = self.engine, None, None, False
        if engine is not None:
            engine.engine_core.shutdown()
        if self.folder is not None:
            self.folder.cleanup()
            self.folder = None
        gc.collect()


def follow(engine, prompt, params, on_tokens=None, cancelled=None):
    """Read cumulative IDs with the same synchronous engine API as Flash's vLLM worker."""
    request_id = uuid4().hex
    tokens = []
    engine.add_request(request_id, prompt, params)
    try:
        while engine.has_unfinished_requests():
            if cancelled is not None and cancelled():
                raise InterruptedError
            for result in engine.step():
                if result.request_id != request_id or not result.outputs:
                    continue
                ids = list(result.outputs[0].token_ids)
                if ids[: len(tokens)] != tokens:
                    raise ValueError("vLLM changed the published music prefix")
                if len(ids) > len(tokens):
                    if on_tokens is not None:
                        on_tokens(ids[len(tokens) :])
                    tokens = ids
        return tokens
    finally:
        if engine.has_unfinished_requests():
            # vLLM iterates request IDs. A bare string would cancel one character at a time.
            engine.abort_request([request_id])
