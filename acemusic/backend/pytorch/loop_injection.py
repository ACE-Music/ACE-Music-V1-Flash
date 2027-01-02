"""What the loop of Flash learned for its boundary, for Transformers and nano-vLLM."""

import math
from pathlib import Path

import torch
from torch import nn

from ...lm.loop_config import ortho_epsilon


class LoopInjection(nn.Module):
    """The learned boundary of the loop: projection, step width, decay and the start table."""

    def __init__(self, directory, width, context, dtype):
        super().__init__()
        directory = Path(directory)
        self.ortho_eps = ortho_epsilon(directory)
        weights = directory / "weights.safetensors"
        if not weights.is_file():
            raise FileNotFoundError(f"the loop's injection weights are missing: {weights}")
        from safetensors.torch import load_file

        saved = load_file(str(weights))
        if set(saved) != {"projection.weight", "log_a", "dt_bias"}:
            raise ValueError(f"unexpected Flash injection names in {weights}: {sorted(saved)}")
        projection, log_a, dt_bias = (saved[name] for name in ("projection.weight", "log_a", "dt_bias"))
        if projection.shape != (width, width) or log_a.shape != (width,) or dt_bias.shape != (width,):
            raise ValueError("the Flash injection dimensions differ from the decoder")
        if not all(torch.isfinite(value).all() for value in saved.values()):
            raise ValueError("the saved Flash injection contains nonfinite weights")
        step = nn.functional.softplus(dt_bias.float())
        self.register_buffer("projection", projection.to(dtype).contiguous(), persistent=False)
        self.register_buffer("scale", step.to(dtype), persistent=False)
        self.register_buffer("decay", torch.exp(-step * log_a.float().exp()).to(dtype), persistent=False)

        table = directory / "initial_state.safetensors"
        if table.is_file():
            from safetensors.torch import load_file as load_state

            initial = load_state(str(table))["initial_state"]
        else:
            # The released checkpoint carries no table. The reference builds it from this seed.
            generator = torch.Generator(device="cpu").manual_seed(42)
            initial = torch.randn(context, width, generator=generator) / math.sqrt(width)
        if initial.shape != (context, width):
            raise ValueError(f"the initial loop state must be ({context}, {width}), not {tuple(initial.shape)}")
        self.register_buffer("initial_state", initial.to(dtype).contiguous(), persistent=False)
        # What the first visit of a step wrote, for the second one.
        self.write = None
