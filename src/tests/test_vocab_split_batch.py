"""Unit tests for batch-safe StageMarker tracking and pinned VocabSplit text heads."""

import gc
import importlib.util
import unittest
from types import SimpleNamespace
from unittest.mock import patch

if not importlib.util.find_spec("torch"):
    raise unittest.SkipTest("torch is required")
if not importlib.util.find_spec("vllm"):
    raise unittest.SkipTest("vLLM is required")

import numpy as np
import torch
import torch.nn.functional as F

from acemusic.backend.pytorch import lm_vocab_split
from acemusic.backend.pytorch.residency import PinnedBudget


def _marker(limit=10, *, max_num_reqs=8, device=None):
    cfg = SimpleNamespace(model_config=SimpleNamespace(hf_config=SimpleNamespace(ace_vocab_split_limit=limit)))
    req_states = None if device is None else SimpleNamespace(device=device, max_num_reqs=max_num_reqs)
    return lm_vocab_split.StageMarker(cfg, req_states)


class BatchStageMarkerTests(unittest.TestCase):
    def test_stage_marker_masks_mixed_batch_and_transition_step(self):
        marker = _marker(limit=10)

        # Slot 0 enters in plan, slot 1 enters in music concurrently.
        self.assertTrue(marker.add_request(0, SimpleNamespace(extra_args={"ace_stage": "plan"})))
        self.assertTrue(lm_vocab_split._current["needs_text"])
        self.assertTrue(marker.add_request(1, SimpleNamespace(extra_args={"ace_stage": "music"})))
        self.assertTrue(lm_vocab_split._current["needs_text"])

        ctx_mixed = SimpleNamespace(
            idx_mapping_np=np.array([0, 1], dtype=np.int32),
            expanded_idx_mapping=torch.tensor([0, 1], dtype=torch.int32),
        )
        out = marker.apply(torch.zeros((2, 16), dtype=torch.float32), ctx_mixed)
        # Slot 0 (plan) keeps text logits; slot 1 (music) has text logits masked to -inf.
        self.assertTrue(torch.all(out[0, :10] == 0))
        self.assertTrue(torch.isneginf(out[1, :10]).all())
        self.assertTrue(torch.all(out[1, 10:] == 0))

        # Transition step: slot 0 is recycled as music (or omitted while text_slots drains),
        # and full-vocab logits computed before apply() must still be masked for music rows.
        marker.text_slots.clear()
        lm_vocab_split._current["needs_text"] = False
        ctx_music_only = SimpleNamespace(
            idx_mapping_np=np.array([1], dtype=np.int32),
            expanded_idx_mapping=torch.tensor([1], dtype=torch.int32),
        )
        out_transition = marker.apply(torch.zeros((1, 16), dtype=torch.float32), ctx_music_only)
        self.assertTrue(torch.isneginf(out_transition[0, :10]).all())
        self.assertTrue((out_transition[0, 10:] == 0).all())

    def test_unscheduled_abc_slot_preserves_residency_and_recycled_slot_replaces_stage(self):
        marker = _marker(limit=10)

        marker.add_request(0, SimpleNamespace(extra_args={"ace_stage": "abc"}))
        self.assertEqual(lm_vocab_split.current_stage(), "abc")
        self.assertTrue(lm_vocab_split._current["needs_text"])

        # Single ABC apply() must preserve current_stage() == "abc".
        marker.apply(
            torch.zeros((1, 16), dtype=torch.float32),
            SimpleNamespace(
                idx_mapping_np=np.array([0], dtype=np.int32),
                expanded_idx_mapping=torch.tensor([0], dtype=torch.int32),
            ),
        )
        self.assertEqual(lm_vocab_split.current_stage(), "abc")

        marker.add_request(1, SimpleNamespace(extra_args={"ace_stage": "music"}))
        ctx_mixed = SimpleNamespace(
            idx_mapping_np=np.array([0, 1], dtype=np.int32),
            expanded_idx_mapping=torch.tensor([0, 1], dtype=torch.int32),
        )
        out_mixed = marker.apply(torch.zeros((2, 16), dtype=torch.float32), ctx_mixed)
        self.assertTrue((out_mixed[0, :10] == 0).all())
        self.assertTrue(torch.isneginf(out_mixed[1, :10]).all())

        # Temporarily unschedule slot 0 (ABC): only slot 1 runs this step.
        ctx_music_only = SimpleNamespace(
            idx_mapping_np=np.array([1], dtype=np.int32),
            expanded_idx_mapping=torch.tensor([1], dtype=torch.int32),
        )
        out_unscheduled = marker.apply(torch.zeros((1, 16), dtype=torch.float32), ctx_music_only)
        self.assertTrue(torch.isneginf(out_unscheduled[0, :10]).all())
        self.assertTrue((out_unscheduled[0, 10:] == 0).all())
        self.assertEqual(marker.slot_stage[0], "abc")
        self.assertIn(0, marker.text_slots)
        self.assertTrue(lm_vocab_split._current["needs_text"])

        # Slot 0 returns without a new add_request and keeps its text logits.
        out_resumed = marker.apply(torch.zeros((2, 16), dtype=torch.float32), ctx_mixed)
        self.assertTrue((out_resumed[0, :10] == 0).all())
        self.assertTrue(torch.isneginf(out_resumed[1, :10]).all())

        # Slot 0 finishes ABC and is recycled for music -> text residency drops.
        marker.add_request(0, SimpleNamespace(extra_args={"ace_stage": "music"}))
        self.assertEqual(marker.slot_stage[0], "music")
        self.assertEqual(marker.text_slots, set())
        self.assertFalse(lm_vocab_split._current["needs_text"])
        self.assertEqual(lm_vocab_split.current_stage(), "music")

    def test_speculative_expanded_rows_masked_by_slot(self):
        marker = _marker(limit=10)
        marker.add_request(3, SimpleNamespace(extra_args={"ace_stage": "music"}))
        marker.add_request(1, SimpleNamespace(extra_args={"ace_stage": "plan"}))

        logits = torch.zeros((5, 16), dtype=torch.float32)
        ctx = SimpleNamespace(
            idx_mapping_np=np.array([3, 1], dtype=np.int32),
            expanded_idx_mapping=torch.tensor([3, 3, 3, 1, 1], dtype=torch.int32),
        )
        out = marker.apply(logits, ctx)
        self.assertTrue(torch.isneginf(out[:3, :10]).all())
        self.assertTrue((out[:3, 10:] == 0).all())
        self.assertTrue((out[3:, :] == 0).all())

    def test_vocab_split_and_stage_marker_combined_sequence(self):
        torch.manual_seed(0)
        limit, vocab_size, dim = 10, 16, 8
        weight = torch.randn((vocab_size, dim), dtype=torch.float32)
        hidden = torch.randn((2, dim), dtype=torch.float32)
        ref_logits = F.linear(hidden, weight)

        marker = _marker(limit=limit)
        split = lm_vocab_split.VocabSplit(weight, limit, vocab_size)
        try:
            # Mixed batch: slot 0 in plan, slot 1 in music.
            marker.add_request(0, SimpleNamespace(extra_args={"ace_stage": "plan"}))
            marker.add_request(1, SimpleNamespace(extra_args={"ace_stage": "music"}))
            logits = split.logits(hidden)
            self.assertIsNotNone(split.text_gpu)

            ctx = SimpleNamespace(
                idx_mapping_np=np.array([0, 1], dtype=np.int32),
                expanded_idx_mapping=torch.tensor([0, 1], dtype=torch.int32),
            )
            out = marker.apply(logits, ctx)
            self.assertTrue(torch.allclose(out[0], ref_logits[0]))
            self.assertTrue(torch.isneginf(out[1, :limit]).all())
            self.assertTrue(torch.allclose(out[1, limit:], ref_logits[1, limit:]))

            # Recycle slot 0 into music: text_gpu leaves and head scores tail only.
            marker.add_request(0, SimpleNamespace(extra_args={"ace_stage": "music"}))
            out_music = marker.apply(split.logits(hidden), ctx)
            self.assertIsNone(split.text_gpu)
            self.assertTrue(torch.isneginf(out_music[:, :limit]).all())
            self.assertTrue(torch.allclose(out_music[:, limit:], ref_logits[:, limit:]))

            # embed() matches weight rows both when text_gpu is unloaded and loaded.
            token_ids = torch.tensor([2, 12, 5, 15], dtype=torch.long)
            self.assertTrue(torch.allclose(split.embed(token_ids), weight[token_ids]))
        finally:
            split.close()

    @unittest.skipUnless(torch.cuda.is_available(), "CUDA required for pinned VocabSplit test")
    def test_vocab_split_pins_text_host_and_releases_on_close_and_gc(self):
        weight = torch.randn((32, 8), device="cuda", dtype=torch.bfloat16)
        budget = PinnedBudget(limit_bytes=1024 * 1024)
        expected_bytes = 20 * 8 * weight.element_size()

        split = lm_vocab_split.VocabSplit(weight, 20, 32, budget=budget)
        try:
            self.assertTrue(split.pinned)
            self.assertTrue(split.text_host.is_pinned())
            self.assertEqual(budget.claimed_bytes, expected_bytes)
            embedded = split.embed(torch.tensor([0, 25], device="cuda"))
            self.assertTrue(torch.allclose(embedded, weight[[0, 25]]))
        finally:
            split.close()
        # Idempotent second close and full budget release.
        split.close()
        self.assertFalse(split.pinned)
        self.assertEqual(budget.claimed_bytes, 0)
        with self.assertRaises(RuntimeError):
            split.embed(torch.tensor([0], device="cuda"))
        with self.assertRaises(RuntimeError):
            split.logits(torch.randn((1, 8), device="cuda", dtype=torch.bfloat16))

        # Garbage collection without close() must also release the budget once.
        split_gc = lm_vocab_split.VocabSplit(weight, 20, 32, budget=budget)
        self.assertTrue(split_gc.pinned)
        self.assertEqual(budget.claimed_bytes, expected_bytes)
        del split_gc
        gc.collect()
        self.assertEqual(budget.claimed_bytes, 0)

    @unittest.skipUnless(torch.cuda.is_available(), "CUDA required for pinned VocabSplit failure test")
    def test_vocab_split_pin_failure_and_budget_denied_release_accounting(self):
        weight = torch.randn((32, 8), device="cuda", dtype=torch.bfloat16)

        tiny_budget = PinnedBudget(limit_bytes=8)
        split_denied = lm_vocab_split.VocabSplit(weight, 20, 32, budget=tiny_budget)
        try:
            self.assertFalse(split_denied.pinned)
            self.assertEqual(tiny_budget.claimed_bytes, 0)
            embedded = split_denied.embed(torch.tensor([1, 24], device="cuda"))
            self.assertTrue(torch.allclose(embedded, weight[[1, 24]]))
        finally:
            split_denied.close()

        for exc_type in (RuntimeError, MemoryError):
            budget = PinnedBudget(limit_bytes=1024 * 1024)
            with patch.object(torch.Tensor, "pin_memory", side_effect=exc_type("pin failed")):
                split_err = lm_vocab_split.VocabSplit(weight, 20, 32, budget=budget)
            try:
                self.assertFalse(split_err.pinned)
                self.assertEqual(budget.claimed_bytes, 0)
                embedded = split_err.embed(torch.tensor([2, 26], device="cuda"))
                self.assertTrue(torch.allclose(embedded, weight[[2, 26]]))
            finally:
                split_err.close()


if __name__ == "__main__":
    unittest.main()
