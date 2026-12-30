"""Keep the text rows of the tied embedding off the GPU while music tokens are generated.

The embedding table doubles as the output head: 280,845 rows of 2,048 BF16 values,
1.07 GiB. Rows below ``<|endoftext|>`` are text tokens (0.95 GiB); the rest are the
control tokens and the 32,768 music tokens (0.13 GiB). The music stage reads text rows
only once, for its prompt, and never needs them as outputs. This module therefore keeps

* the control and music rows on the GPU all the time;
* the text rows in host memory, with a GPU copy only while a text stage (plan, ABC) runs.

In the music stage the head scores the control and music rows and reports minus infinity
for every text token, so a text token can no longer be sampled there. The MLX runtime
restricts that stage in the same way. The text stages score the whole vocabulary.

Enabled by ``ACEMUSIC_SPLIT_VOCAB=1`` in the vLLM worker. The split needs the input
embeddings computed outside the compiled backbone, which vLLM does when
``enable_prompt_embeds`` is set.

A DSpark drafter embeds its inputs inside its own compiled graph, where rows cannot come
from host memory. The target therefore leaves ``tail_embedding`` in place of its
embedding module: a drafter without an embedding of its own (lm_reduce_drafter.py)
shares it and reads the control and music rows from the GPU. Text ids map to an
arbitrary row there, which only costs draft quality in the text stages, where a reduced
drafter's proposals are rejected anyway.

Import-light at module level: the V2 logits processor below is also imported by the
frontend process.
"""

from __future__ import annotations

import weakref

from vllm.v1.worker.gpu.sample.logits_processor.interface import LogitsProcessor

KEY = "ace_stage"
TEXT_STAGES = ("plan", "abc")
_current = {"stage": None, "needs_text": None}


def current_stage():
    return _current["stage"]


def _release_claim(claim: dict) -> None:
    budget = claim.get("budget")
    nbytes = claim.get("claimed", 0)
    if budget is not None and nbytes:
        claim["claimed"] = 0
        budget.release(nbytes)


class StageMarker(LogitsProcessor):
    """Track per-slot stage state so split-vocab residency stays batch-safe across concurrency."""

    def __init__(self, vllm_config, req_states):
        import numpy as np

        hf_cfg = getattr(getattr(vllm_config, "model_config", None), "hf_config", None)
        self.text_limit = getattr(hf_cfg, "ace_vocab_split_limit", None)
        self._device = getattr(req_states, "device", None)
        max_reqs = getattr(req_states, "max_num_reqs", None) or 16
        self.slot_stage: dict[int, str | None] = {}
        self.text_slots: set[int] = set()
        self.is_music_np = np.zeros(max_reqs, dtype=bool)
        self._is_music_gpu = None
        self._dirty = False
        _current["stage"] = None
        _current["needs_text"] = None

    def _set_music_slot(self, req_idx: int, is_music: bool) -> None:
        import numpy as np

        if req_idx >= len(self.is_music_np):
            grown = np.zeros(max(req_idx + 1, len(self.is_music_np) * 2), dtype=bool)
            grown[: len(self.is_music_np)] = self.is_music_np
            self.is_music_np = grown
            self._is_music_gpu = None
        self.is_music_np[req_idx] = is_music
        self._dirty = True

    def _sync_device(self, device) -> None:
        import torch

        if (
            self._is_music_gpu is None
            or self._is_music_gpu.device != device
            or len(self._is_music_gpu) != len(self.is_music_np)
        ):
            self._is_music_gpu = torch.from_numpy(self.is_music_np.copy()).to(device)
            self._dirty = False
        elif self._dirty:
            self._is_music_gpu.copy_(torch.from_numpy(self.is_music_np), non_blocking=False)
            self._dirty = False

    def add_request(self, req_idx: int, sampling_params) -> bool:
        stage = (sampling_params.extra_args or {}).get(KEY)
        self.slot_stage[req_idx] = stage
        if stage != "music":
            self.text_slots.add(req_idx)
            self._set_music_slot(req_idx, False)
        else:
            self.text_slots.discard(req_idx)
            self._set_music_slot(req_idx, True)
        _current["stage"] = stage
        _current["needs_text"] = bool(self.text_slots)
        return True

    def apply_staged_writes(self) -> None:
        if self._dirty and self._device is not None:
            self._sync_device(self._device)

    def apply(self, logits, ctx):
        if (
            self.text_limit
            and logits.shape[-1] >= self.text_limit
            and len(ctx.idx_mapping_np) > 0
            and self.is_music_np[ctx.idx_mapping_np].any()
        ):
            self._sync_device(logits.device)
            music_rows = self._is_music_gpu[ctx.expanded_idx_mapping.long()]
            logits[:, : self.text_limit].masked_fill_(music_rows[:, None], float("-inf"))
        return logits


def tail_embedding(weight, limit):
    """An embedding over the rows from ``limit`` up, addressed by full token ids."""
    import torch
    import torch.nn.functional as F

    class TailEmbedding(torch.nn.Module):
        def __init__(self):
            super().__init__()
            self.weight = weight
            self.limit = limit

        def forward(self, input_ids):
            return F.embedding((input_ids - self.limit).clamp_min(0), self.weight)

    return TailEmbedding()


class VocabSplit:
    """The two halves of the embedding table and the input and output paths over them."""

    def __init__(self, weight, limit, vocab_size, *, budget=None):
        self.limit = limit
        self.vocab_size = vocab_size
        self.device = weight.device
        # Clones, so the original 1.07 GiB parameter can be released.
        self.tail = weight[limit:vocab_size].clone()
        self.tail.requires_grad_(False)
        text_cpu = weight[:limit].detach()
        self.text_host = text_cpu.clone() if text_cpu.device.type == "cpu" else text_cpu.to("cpu")
        self.pinned = False
        self._closed = False
        self._claim = {"budget": None, "claimed": 0}
        self._finalizer = None
        if self.device.type == "cuda":
            from .residency import default_budget

            active_budget = budget if budget is not None else default_budget()
            text_bytes = self.text_host.numel() * self.text_host.element_size()
            if active_budget.try_claim(text_bytes):
                self._claim["budget"] = active_budget
                self._claim["claimed"] = text_bytes
                try:
                    self.text_host = self.text_host.pin_memory()
                    self.pinned = True
                    self._finalizer = weakref.finalize(self, _release_claim, self._claim)
                except (RuntimeError, MemoryError):
                    _release_claim(self._claim)
                except BaseException:
                    _release_claim(self._claim)
                    raise
        self.text_gpu = None
        self.moves = 0
        self.settled = False

    def close(self):
        if self._closed:
            return
        self._closed = True
        self.text_gpu = None
        self.text_host = self.text_host.new_empty(0)
        self.pinned = False
        if self._finalizer is not None:
            self._finalizer()
        else:
            _release_claim(self._claim)

    def _ensure_open(self):
        if self._closed:
            raise RuntimeError("VocabSplit has been closed")

    def _text_on_gpu(self, wanted):
        import torch

        if wanted and self.text_gpu is None:
            self.text_gpu = self.text_host.to(self.device, non_blocking=self.pinned)
            self.moves += 1
        elif not wanted and self.text_gpu is not None:
            self.text_gpu = None
            if self.device.type == "cuda":
                torch.cuda.empty_cache()

    def embed(self, input_ids):
        """Rows for ``input_ids``; text rows come from the GPU copy or from host memory."""
        import torch

        self._ensure_open()
        in_tail = input_ids >= self.limit
        tail_rows = self.tail[(input_ids - self.limit).clamp_min(0)]
        if self.text_gpu is not None:
            text_rows = self.text_gpu[input_ids.clamp_max(self.limit - 1)]
            return torch.where(in_tail[:, None], tail_rows, text_rows)
        if bool(in_tail.all()):
            return tail_rows
        text = (~in_tail).nonzero().squeeze(1)
        rows = self.text_host[input_ids[text].cpu()]
        tail_rows[text] = rows.to(self.device, non_blocking=rows.is_pinned())
        return tail_rows

    def logits(self, hidden):
        """Full-vocabulary logits; text tokens are minus infinity in the music stage."""
        import gc

        import torch
        import torch.nn.functional as F

        self._ensure_open()
        if not self.settled:
            # Hand back what loading left behind, such as the table a drafter allocates and
            # then discards when it shares this model's embedding.
            self.settled = True
            gc.collect()
            if self.device.type == "cuda":
                torch.cuda.empty_cache()
        tail = F.linear(hidden, self.tail)
        needs_text = _current.get("needs_text")
        music_only = (not needs_text) if needs_text is not None else (current_stage() == "music")
        if music_only:
            # The music stage's prompt has been embedded by now; its text rows can leave.
            self._text_on_gpu(False)
            logits = hidden.new_full((*hidden.shape[:-1], self.vocab_size), float("-inf"))
            logits[..., self.limit :] = tail
            return logits
        self._text_on_gpu(True)
        return torch.cat((F.linear(hidden, self.text_gpu), tail), dim=-1)
