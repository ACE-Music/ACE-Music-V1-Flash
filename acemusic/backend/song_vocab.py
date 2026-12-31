"""The tokens a request of ``song_lm`` may use. Import-light, for vLLM's frontend imports it too."""

from vllm.v1.worker.gpu.sample.logits_processor.interface import LogitsProcessor

# vLLM limits its own lists to 1,024 IDs. The IDs of a model's codes follow each other, so a
# request sends the first one, the one after the last, and the ID that ends the answer.
KEY = "ace_allowed"


class AllowedTokens(LogitsProcessor):
    # One song at a time (max_num_seqs=1), so there is only one request to remember.
    allowed = None

    def add_request(self, req_idx, sampling_params):
        # Every request replaces the limits of the one before it, also with none.
        self.allowed = (sampling_params.extra_args or {}).get(KEY)
        return self.allowed is not None

    def apply(self, logits, ctx):
        if self.allowed is None:
            return logits
        first, stop, end = self.allowed
        kept = None if end is None else logits[:, end].clone()
        logits[:, :first] = -float("inf")
        logits[:, stop:] = -float("inf")
        if end is not None:
            logits[:, end] = kept
        return logits
