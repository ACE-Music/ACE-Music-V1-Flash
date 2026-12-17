"""Unit tests for batch-safe StageMarker tracking and pinned VocabSplit text heads."""

import importlib.util
from types import SimpleNamespace
import unittest

if not importlib.util.find_spec("torch"):
    raise unittest.SkipTest("the PyTorch environment provides torch")

import numpy as np  # noqa: E402
import torch  # noqa: E402

from acemusic.backend.pytorch import lm_vocab_split  # noqa: E402


class BatchStageMarkerTests(unittest.TestCase):
    @unittest.skipUnless(importlib.util.find_spec("vllm"), "vLLM required for StageMarker test")
    def test_stage_marker_tracks_concurrent_requests_and_masks_mixed_batch(self):
        cfg = SimpleNamespace(model_config=SimpleNamespace(hf_config=SimpleNamespace(ace_vocab_split_limit=10)))
        marker = lm_vocab_split.StageMarker(cfg, None)

        # Slot 0 enters in plan, slot 1 enters in music concurrently.
        self.assertTrue(marker.add_request(0, SimpleNamespace(extra_args={"ace_stage": "plan"})))
        self.assertTrue(lm_vocab_split._current["needs_text"])
        self.assertTrue(marker.add_request(1, SimpleNamespace(extra_args={"ace_stage": "music"})))
        self.assertTrue(lm_vocab_split._current["needs_text"])

        logits = torch.zeros((2, 16), dtype=torch.float32)
        ctx = SimpleNamespace(
            idx_mapping_np=np.array([0, 1], dtype=np.int32),
            expanded_idx_mapping=torch.tensor([0, 1], dtype=torch.int32),
        )
        out = marker.apply(logits, ctx)
        # Slot 0 (plan) keeps text logits; slot 1 (music) has text logits masked to -inf.
        self.assertTrue(torch.all(out[0, :10] == 0))
        self.assertTrue(torch.all(out[1, :10] == float("-inf")))
        self.assertTrue(torch.all(out[1, 10:] == 0))

        # Next step: slot 0 finished; only slot 1 (music) remains active.
        ctx_music_only = SimpleNamespace(
            idx_mapping_np=np.array([1], dtype=np.int32),
            expanded_idx_mapping=torch.tensor([1], dtype=torch.int32),
        )
        marker.apply(torch.zeros((1, 16)), ctx_music_only)
        self.assertFalse(lm_vocab_split._current["needs_text"])
        self.assertEqual(lm_vocab_split.current_stage(), "music")
        self.assertNotIn(0, marker.slot_stage)

        # Finally slot 1 finishes too; slot_stage is completely cleaned up.
        marker.apply(
            torch.zeros((0, 16)),
            SimpleNamespace(
                idx_mapping_np=np.array([], dtype=np.int32), expanded_idx_mapping=torch.tensor([], dtype=torch.int32)
            ),
        )
        self.assertEqual(marker.slot_stage, {})

    @unittest.skipUnless(torch.cuda.is_available(), "CUDA required for pinned VocabSplit test")
    def test_vocab_split_pins_text_host_and_releases_on_close(self):
        weight = torch.randn((32, 8), device="cuda", dtype=torch.bfloat16)
        split = lm_vocab_split.VocabSplit(weight, 20, 32)
        try:
            self.assertTrue(split.pinned)
            self.assertTrue(split.text_host.is_pinned())
        finally:
            split.close()
        self.assertFalse(split.pinned)


if __name__ == "__main__":
    unittest.main()
