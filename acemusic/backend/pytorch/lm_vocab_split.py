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

from vllm.v1.worker.gpu.sample.logits_processor.interface import LogitsProcessor

KEY = "ace_stage"
TEXT_STAGES = ("plan", "abc")
_current = {"stage": None, "needs_text": None}


def current_stage():
    return _current["stage"]


class StageMarker(LogitsProcessor):
    """Track per-slot stage state so split-vocab residency stays batch-safe across concurrency."""

    def __init__(self, vllm_config, req_states):
        hf_cfg = getattr(getattr(vllm_config, "model_config", None), "hf_config", None)
        self.text_limit = getattr(hf_cfg, "ace_vocab_split_limit", None)
        self.slot_stage: dict[int, str | None] = {}
        self.text_slots: set[int] = set()
        self.pending_slots: set[int] = set()

    def _sync_global(self, latest_stage=None):
        _current["needs_text"] = bool(self.text_slots)
        if not self.text_slots:
            _current["stage"] = "music"
        elif latest_stage is not None:
            _current["stage"] = latest_stage
        else:
            _current["stage"] = "plan"

    def add_request(self, req_idx: int, sampling_params) -> bool:
        stage = (sampling_params.extra_args or {}).get(KEY)
        self.slot_stage[req_idx] = stage
        self.pending_slots.add(req_idx)
        if stage != "music":
            self.text_slots.add(req_idx)
        else:
            self.text_slots.discard(req_idx)
        self._sync_global(stage)
        return True

    def apply(self, logits, ctx):
        import torch

        active = {int(slot) for slot in ctx.idx_mapping_np}
        self.pending_slots.difference_update(active)
        stale = set(self.slot_stage) - active - self.pending_slots
        if stale:
            self.text_slots.difference_update(stale)
            for slot in stale:
                self.slot_stage.pop(slot, None)
        self._sync_global()

        if self.text_limit and self.text_slots:
            music_slots = [slot for slot in active if self.slot_stage.get(slot) == "music"]
            if music_slots:
                mask_slots = torch.tensor(music_slots, device=logits.device, dtype=ctx.expanded_idx_mapping.dtype)
                row_mask = torch.isin(ctx.expanded_idx_mapping, mask_slots)
                if bool(row_mask.any()):
                    logits[row_mask, : self.text_limit] = float("-inf")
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

    def __init__(self, weight, limit, vocab_size):
        self.limit = limit
        self.vocab_size = vocab_size
        self.device = weight.device
        # Clones, so the original 1.07 GiB parameter can be released.
        self.tail = weight[limit:vocab_size].clone()
        self.tail.requires_grad_(False)
        self.text_host = weight[:limit].to("cpu").clone()
        self.pinned = False
        self._claimed_bytes = 0
        self._budget = None
        if self.device.type == "cuda":
            from .residency import default_budget

            budget = default_budget()
            text_bytes = self.text_host.numel() * self.text_host.element_size()
            if budget.try_claim(text_bytes):
                try:
                    self.text_host = self.text_host.pin_memory()
                    self.pinned = True
                    self._claimed_bytes = text_bytes
                    self._budget = budget
                except RuntimeError:
                    budget.release(text_bytes)
        self.text_gpu = None
        self.moves = 0
        self.settled = False

    def close(self):
        self.text_gpu = None
        self.text_host = self.text_host.new_empty(0) if self.pinned else self.text_host
        self.pinned = False
        if self._budget is not None and self._claimed_bytes:
            self._budget.release(self._claimed_bytes)
            self._claimed_bytes = 0

    def _text_on_gpu(self, wanted):
        import torch

        if wanted and self.text_gpu is None:
            self.text_gpu = self.text_host.to(self.device, non_blocking=self.pinned)
            self.moves += 1
        elif not wanted and self.text_gpu is not None:
            self.text_gpu = None
            torch.cuda.empty_cache()

    def embed(self, input_ids):
        """Rows for ``input_ids``; text rows come from the GPU copy or from host memory."""
        import torch

        in_tail = input_ids >= self.limit
        tail_rows = self.tail[(input_ids - self.limit).clamp_min(0)]
        if self.text_gpu is not None:
            text_rows = self.text_gpu[input_ids.clamp_max(self.limit - 1)]
            return torch.where(in_tail[:, None], tail_rows, text_rows)
        if bool(in_tail.all()):
            return tail_rows
        text = (~in_tail).nonzero().squeeze(1)
        tail_rows[text] = self.text_host[input_ids[text].cpu()].to(self.device, non_blocking=self.pinned)
        return tail_rows

    def logits(self, hidden):
        """Full-vocabulary logits; text tokens are minus infinity in the music stage."""
        import gc

        import torch
        import torch.nn.functional as F

        if not self.settled:
            # Hand back what loading left behind, such as the table a drafter allocates and
            # then discards when it shares this model's embedding.
            self.settled = True
            gc.collect()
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
