"""Local LoRAs: one per engine, plus one for the Flash DiT. Match physical layers before the Flash loop expands."""

from collections.abc import Callable
from dataclasses import dataclass, field
import hashlib
import json
import math
import os
from pathlib import Path
import re

from safetensors import safe_open

# Child LM processes (including vLLM workers) must see the same bytes on every reload.
ENV = "ACEMUSIC_ENGINE_LORA"
# Flash runs its language model and its DiT in separate processes, and each takes its own adapter.
DIT_ENV = "ACEMUSIC_ENGINE_DIT_LORA"
FLASH_DIT = "flash-dit"
DIT_LAYERS = "model.transformer."
FILES = ("adapter_model.safetensors", "pytorch_lora_weights.safetensors")


NO_DIT_LORA = "The C++ audio backend cannot load a DiT LoRA. Use the PyTorch or MLX backend"


@dataclass(frozen=True)
class Target:
    """A network that an adapter can change: what its layers are called in adapters and in its own files."""

    model: str  # the music model it is a part of
    # The name of a layer in the original checkpoint, from the name an adapter has for it.
    layer: Callable
    # For the folder of all models and the chosen DiT: where the weights are, and what an
    # adapter calls one of them (None for a weight that no adapter changes).
    files: Callable
    slot: str = "lora"
    # The name of a weight in the files and in the loaded network, where that is another one.
    parameter: Callable = str
    base: str | None = None  # what the name of its model contains, as adapters write it down
    others: dict = field(default_factory=dict)  # what an adapter for the other part of this model is told
    numbered: bool = False  # its own trainer writes 3/gate_proj/A


LAYER = r"layers\.\d+\.(?:mlp|linear_attn|self_attn)\.\w+"


def _flash_lm_layer(name):
    name = re.sub(r"^(?:model\.language_model|language_model\.model|model)\.", "", name)
    if not re.fullmatch(LAYER, name):
        raise ValueError(f"Unsupported Flash LM LoRA layer {name}")
    return name


def _flash_dit_layer(name):
    name = re.sub(r"^(?:model\.)?(?:transformer\.)?", "", name)
    if not re.fullmatch(LAYER, name):
        raise ValueError(f"Unsupported Flash DiT LoRA layer {name}")
    return DIT_LAYERS + name


def _step15_layer(name):
    from .backend.step15.weights import PROJECTIONS

    name = name.removeprefix("decoder.").removeprefix("transformer.")
    for src, dst in PROJECTIONS.items():
        if name.endswith("." + dst):
            name = name.removesuffix(dst) + src
            break
    return "decoder." + name


def _step15_parameter(name):
    from .backend.step15.weights import parameter

    return parameter(name)[1]


def _flash_files(models, dit):
    # Its language model may be quantized on disk. The layers of its DiT are the same.
    return models / "dit", lambda name: name.removeprefix(DIT_LAYERS) if name.startswith(DIT_LAYERS) else None


def _step15_files(models, dit):
    from .backend.step15.audio import audio_path
    from .backend.step15.weights import parameter

    folder = audio_path(models / "step15", dit)
    if (folder / "transformer").is_dir():
        return folder / "transformer", str

    def own(name):
        group, name = parameter(name)
        return name if group == "decoder" else None

    return folder, own


# By the name that is handed to the processes of a model. Of two parts of one model the
# language model stands first.
TARGETS = {
    "yue2": Target(
        "yue2",
        layer=lambda name: "model." + name if name.startswith("layers.") else name,
        files=lambda models, dit: (models / "yue2", str),
        base="yue2",
    ),
    "ace-step-1.5": Target(
        "ace-step-1.5", layer=_step15_layer, files=_step15_files, parameter=_step15_parameter, base="acestep-v15"
    ),
    "ace-step-1.0": Target(
        "ace-step-1.0",
        layer=lambda name: name.removeprefix("transformer.").removeprefix("ace_step_transformer."),
        files=lambda models, dit: (models / "step10" / "ace_step_transformer", str),
    ),
    "flash": Target(
        "flash",
        layer=_flash_lm_layer,
        files=_flash_files,
        base="v1-flash",
        others={"dit": "This is a DiT LoRA. Load it as the DiT adapter (--dit-lora)"},
        numbered=True,
    ),
    FLASH_DIT: Target(
        "flash",
        layer=_flash_dit_layer,
        files=_flash_files,
        slot="dit_lora",
        base="v1-flash",
        others={"lm": "This is an LM LoRA. Load it as the language model adapter (--lora)"},
    ),
}


def slots(model):
    """Which adapters a music model takes: the target of each, by its slot."""
    return {target.slot: name for name, target in TARGETS.items() if target.model == model}


def _env(target):
    return DIT_ENV if TARGETS[target].slot == "dit_lora" else ENV


def resolve(path):
    path = Path(path).expanduser().resolve(strict=True)
    if path.is_dir():
        candidates = list(path.glob("*.safetensors"))
        standard = [p for p in candidates if p.name in FILES]
        if len(standard or candidates) != 1:
            raise ValueError("Choose a single LoRA .safetensors file in this folder")
        path = (standard or candidates)[0]
    if path.suffix != ".safetensors" or not path.is_file():
        raise ValueError("LoRA requires a local .safetensors file or adapter folder")
    return path


def identity(path):
    config = path.with_name("adapter_config.json")
    raw = config.read_bytes() if path.name == FILES[0] and config.is_file() else b""
    with path.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256")
    # A change in alpha affects the sound even when the weight bytes stay the same.
    digest.update(raw)
    return digest.hexdigest(), json.loads(raw) if raw else {}


def _accept(config, metadata, tensors, model, dit=None):
    """Refuse an adapter of another kind, or one for another model. ``tensors`` maps each name to its format and shape."""
    if config.get("peft_type", "LORA") != "LORA" or any(
        config.get(k) for k in ("use_dora", "alpha_pattern", "fan_in_fan_out", "modules_to_save")
    ):
        raise ValueError("Only standard linear LoRA adapters are supported")
    if not tensors:
        raise ValueError("Empty LoRA file")
    for key, (dtype, shape) in tensors.items():
        if dtype not in {"BF16", "F16", "F32"} or 0 in shape:
            raise ValueError(f"Expected a nonempty floating-point LoRA matrix for {key}")
    base = str(config.get("base_model_name_or_path") or metadata.get("base_model") or "").lower()
    if dit:
        variant = re.search(r"acestep-v15-((?:xl-)?(?:turbo|sft))", base)
        if variant and variant[1] != dit:
            raise ValueError(f"LoRA is for {variant[1]}, selected DiT is {dit}")
    if refusal := TARGETS[model].others.get(metadata.get("target", "").lower()):
        raise ValueError(refusal)
    for other in TARGETS.values():
        if other.base and other.base in base and other.model != TARGETS[model].model:
            raise ValueError(f"LoRA requires {other.model}, selected {model}")


def configure(path, scale, model, dit=None):
    """Called once in the executor, before spawning any model processes."""
    os.environ.pop(_env(model), None)
    if path is None:
        return None
    if not 0 < scale <= 2:
        raise ValueError("LoRA strength must be above 0 and at most 2")
    path = resolve(path)
    digest, config = identity(path)
    with safe_open(str(path), framework="np") as file:
        metadata = file.metadata() or {}
        slices = {key: file.get_slice(key) for key in file.keys()}
        _accept(config, metadata, {k: (v.get_dtype(), v.get_shape()) for k, v in slices.items()}, model, dit)
    name = path.parent.name if path.name in FILES else path.stem
    info = dict(name=name, scale=scale, sha256=digest)
    os.environ[_env(model)] = json.dumps(dict(path=str(path), model=model, **info))
    return info


def _target(name, model):
    """Canonical names in the original checkpoint, relative to the selected component."""
    # An adapter that was wrapped again to train it further has the prefix once more.
    name = re.sub(r"^(?:base_model\.model\.)+", "", name)
    target = TARGETS[model]
    # ComfyUI's name for a DiT.
    if name.startswith("diffusion_model.") and "dit" in target.others:
        raise ValueError(target.others["dit"])
    return target.layer(name.removeprefix("diffusion_model.")) + ".weight"


def _key(key, model):
    match = re.fullmatch(r"(.+)\.lora_([AB])(?:\.default)?(?:\.weight)?", key)
    if match:
        return _target(match[1], model), match[2]
    # ComfyUI and kohya trainers write down/up pairs and one alpha per module.
    match = re.fullmatch(r"(.+)\.(?:lora_(down|up)\.weight|(alpha))", key)
    if match:
        return _target(match[1], model), {"down": "A", "up": "B"}.get(match[2], "alpha")
    if TARGETS[model].numbered:
        match = re.fullmatch(r"(?:layers/)?(\d+)/(.+)/([AB])", key)
        if match:
            module = match[2].replace("/", ".")
            if "." not in module:
                if module in ("gate_proj", "up_proj", "down_proj"):
                    module = "mlp." + module
                elif module.startswith("in_proj") or module == "out_proj":
                    module = "linear_attn." + module
                else:
                    module = "self_attn." + module
            return _target(f"layers.{match[1]}.{module}", model), match[3]
    raise ValueError(f"Unsupported LoRA tensor {key}")


def _pairs(shapes, model):
    """The names of the matrices of each weight: ``{weight: {"A": name, "B": name, "alpha": name}}``."""
    parts = {}
    for key, shape in shapes.items():
        name, side = _key(key, model)
        group = parts.setdefault(name, {})
        # Per-module alphas are scalars, stored with zero or one dimension.
        valid = math.prod(shape) == 1 if side == "alpha" else len(shape) == 2
        if side in group or not valid:
            raise ValueError(f"Invalid LoRA matrix {key}")
        group[side] = key
    for name, group in parts.items():
        if group.keys() - {"alpha"} != {"A", "B"}:
            raise ValueError(f"Incomplete LoRA pair for {name}")
        rank = shapes[group["A"]][0]
        if not rank or rank != shapes[group["B"]][1]:
            raise ValueError(f"Invalid LoRA rank for {name}")
    return parts


def weights(model, models, dit=None):
    """The shapes of the weights an adapter can change, from the files of the model, or nothing without them."""
    folder, own = TARGETS[model].files(models, dit)
    found = {}
    for path in folder.glob("*.safetensors"):
        with safe_open(str(path), framework="np") as file:
            found.update((own(key), tuple(file.get_slice(key).get_shape())) for key in file.keys())
    found.pop(None, None)
    return found or None


def examine(header, config, model, dit=None, *, weights=None, takes_dit=True):
    """The slot an adapter belongs in, from the header of its file, or why it cannot be used:
    asked before it is downloaded. ``weights`` are the shapes of the weights of the model."""
    metadata = header.get("__metadata__") or {}
    tensors = {k: (v["dtype"], v["shape"]) for k, v in header.items() if k != "__metadata__"}
    parts = list(slots(model).items())
    # The two models of Flash have layers of the same names and shapes. ComfyUI's name for a DiT counts.
    if any(key.startswith("diffusion_model.") for key in tensors):
        parts.reverse()
    failure = None
    for slot, target in parts:
        try:
            _accept(config, metadata, tensors, target, dit)
            pairs = _pairs({key: shape for key, (_, shape) in tensors.items()}, target)
        except ValueError as error:
            # What is wrong with the language model's is told, unless it is one for the DiT.
            failure = failure or error
            continue
        if slot == "dit_lora" and not takes_dit:
            raise ValueError(NO_DIT_LORA)
        for name, pair in pairs.items() if weights is not None else ():
            name = TARGETS[target].parameter(name.removeprefix(DIT_LAYERS))
            if name not in weights:
                raise ValueError(f"{target} has no LoRA target {name}")
            needed = (tensors[pair["B"]][1][0], tensors[pair["A"]][1][1])
            if tuple(weights[name]) != needed:
                raise ValueError(f"LoRA {name} needs {needed}, model has {tuple(weights[name])}")
        return slot
    raise failure


@dataclass
class Pair:
    a: object
    b: object
    factor: float

    def check(self, name, shape):
        expected = (self.b.shape[0], self.a.shape[1])
        if tuple(shape) != expected:
            raise ValueError(f"LoRA {name} needs {expected}, model has {tuple(shape)}")

    def torch_weight(self, name, weight):
        import torch

        self.check(name, weight.shape)
        if weight.dtype not in (torch.bfloat16, torch.float16, torch.float32):
            raise ValueError(f"Cannot merge LoRA into packed {name} ({weight.dtype})")
        with torch.no_grad():
            return torch.addmm(
                weight.float(), self.b.float().to(weight.device), self.a.float().to(weight.device), alpha=self.factor
            ).to(weight.dtype)


def _numpy_tensors(path):
    # NumPy alone does not provide BF16. Decode only validated safetensors
    # payloads so that the C++ runtime does not need PyTorch.
    import numpy as np
    from safetensors import deserialize

    result = {}
    for key, tensor in deserialize(path.read_bytes()):
        dtype = tensor["dtype"]
        if dtype == "BF16":
            bits = np.frombuffer(tensor["data"], "<u2").astype("<u4")
            array = (bits << 16).view("<f4")
        elif dtype in ("F16", "F32"):
            array = np.frombuffer(tensor["data"], "<f2" if dtype == "F16" else "<f4")
        else:
            raise ValueError(f"Unsupported LoRA dtype {dtype}")
        result[key] = array.reshape(tensor["shape"])
    return result


def read(model, framework):
    """Return A/B matrices keyed by physical weight. Reject partial and ambiguous adapters."""
    if _env(model) not in os.environ:
        return {}
    spec = json.loads(os.environ[_env(model)])
    if spec["model"] != model:
        raise ValueError(f"Expected a {model} LoRA")
    path = Path(spec["path"])
    digest, config = identity(path)
    if spec["sha256"] != digest:
        raise ValueError("LoRA changed on disk. Reload the adapter before generating.")
    if framework == "mlx":
        import mlx.core as mx

        tensors, meta = mx.load(str(path), return_metadata=True)
    elif framework == "np":
        with safe_open(str(path), framework="np") as file:
            meta = file.metadata() or {}
        tensors = _numpy_tensors(path)
    else:
        with safe_open(str(path), framework=framework) as file:
            meta = file.metadata() or {}
            tensors = {k: file.get_tensor(k) for k in file.keys()}
    # Reject corrupt weights during loading, before they can poison a song.
    if framework == "mlx":
        finite = mx.all(mx.stack([mx.all(mx.isfinite(v)) for v in tensors.values()]))
    elif framework == "np":
        import numpy as np

        finite = all(np.isfinite(v).all() for v in tensors.values())
    else:
        import torch

        finite = all(torch.isfinite(v).all() for v in tensors.values())
    if not finite:
        raise ValueError("LoRA contains non-finite weights")

    result = {}
    for name, group in _pairs({key: tuple(value.shape) for key, value in tensors.items()}, model).items():
        a, b = tensors[group["A"]], tensors[group["B"]]
        rank = a.shape[0]
        alpha = config.get("lora_alpha", meta.get("alpha", meta.get("lora_alpha")))
        if "alpha" in group:
            alpha = tensors[group["alpha"]].item()
        divisor = math.sqrt(rank) if config.get("use_rslora") else rank
        factor = float(alpha) / divisor if alpha is not None else float(meta.get("lora_scale", 1))
        if not math.isfinite(factor) or factor <= 0:
            raise ValueError(f"Invalid LoRA multiplier for {name}")
        result[name] = Pair(a, b, factor * spec["scale"])
    if not result:
        raise ValueError("No LoRA weights found")
    return result


def merge_torch(model, module):
    """Apply to the fresh component only, before compilation or device offload."""
    pairs = read(model, "pt")
    if not pairs:
        return
    import torch

    parameters = dict(module.named_parameters())
    # Layers of the release that only its training reads are not loaded, and a LoRA may have them.
    unread = getattr(module, "_keys_to_ignore_on_load_unexpected", None) or ()
    for name, pair in pairs.items():
        name = TARGETS[model].parameter(name)
        if any(re.search(pattern, name) for pattern in unread):
            continue
        if name not in parameters:
            raise ValueError(f"{model} has no LoRA target {name}")
        weight = parameters[name]
        # Transfer storage rather than writing through a possibly memory-mapped tensor.
        with torch.no_grad():
            weight.set_(pair.torch_weight(name, weight))


def merge_flash_dit(tensors):
    """Merge the DiT adapter into the checkpoint tensors before any backend builds, packs or offloads them."""
    pairs = read(FLASH_DIT, "pt")
    for name, pair in pairs.items():
        if name not in tensors:
            raise ValueError(f"Flash DiT has no LoRA target {name}")
        tensors[name] = pair.torch_weight(name, tensors[name])
    return len(pairs)


def flash_weights(weights):
    """Transform the checkpoint stream shared by Transformers, nano-vLLM and vLLM."""
    pairs = read("flash", "pt")
    if not pairs:
        yield from weights
        return
    import torch

    # Weight scales and zero points can precede or follow the packed matrix.
    # Only buffer quantized projections changed by this adapter.
    packed = {}
    for name, weight in weights:
        prefix, _, part = name.rpartition(".")
        key = prefix.removeprefix("model.language_model.") + ".weight"
        if key not in pairs:
            yield name, weight
        elif part == "weight" and weight.dtype in (torch.bfloat16, torch.float16, torch.float32):
            yield name, pairs.pop(key).torch_weight(name, weight)
        else:
            packed.setdefault(prefix, {})[part] = weight

    for prefix in list(packed):
        from .backend.pytorch.lora import merge_packed

        pair = pairs.pop(prefix.removeprefix("model.language_model.") + ".weight")
        values = packed.pop(prefix)
        merge_packed(prefix, values, pair)
        for part, value in values.items():
            yield f"{prefix}.{part}", value
    if pairs:
        raise ValueError(f"Flash has no LoRA target {next(iter(pairs))}")
