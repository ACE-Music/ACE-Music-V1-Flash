"""Unit tests for PinnedBudget, contiguous-slab Resident transfers, DiT condition hooks, and step callbacks."""

from collections import OrderedDict
import importlib.util
import os
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

if not importlib.util.find_spec("torch"):
    raise unittest.SkipTest("the PyTorch environment provides torch")

import torch  # noqa: E402
from torch import nn  # noqa: E402

from acemusic.backend.pytorch.dit import AceMusicFlashDiT  # noqa: E402
from acemusic.backend.pytorch.dit_sampling import flow_sample  # noqa: E402
from acemusic.backend.pytorch.residency import GIB, PinnedBudget, Resident  # noqa: E402


class _MultiDtypeModule(nn.Module):
    def __init__(self):
        super().__init__()
        self.proj = nn.Linear(8, 8, bias=True).to(torch.bfloat16)
        self.other = nn.Linear(8, 8, bias=False).to(torch.bfloat16)
        # Shared / aliased weight stays one tensor on device.
        self.other.weight = self.proj.weight
        self.register_buffer("scale_f32", torch.tensor([1.5, 2.5], dtype=torch.float32))
        self.register_buffer("indices_i64", torch.tensor([0, 3, 7], dtype=torch.int64))
        self.register_buffer("empty_buf", torch.empty(0, dtype=torch.float32))


class PinnedBudgetTests(unittest.TestCase):
    def test_auto_budget_leaves_os_headroom_and_enforces_claims(self):
        with patch("acemusic.backend.pytorch.residency.available_host_memory_bytes", return_value=12 * GIB):
            with patch.dict(os.environ, {"ACEMUSIC_PINNED_RAM_GIB": "auto"}, clear=False):
                budget = PinnedBudget()
        # (12 - 4) * 0.6 = 4.8 GiB
        self.assertEqual(budget.limit_bytes, int(4.8 * GIB))
        self.assertTrue(budget.try_claim(2 * GIB))
        self.assertTrue(budget.try_claim(2 * GIB))
        self.assertFalse(budget.try_claim(1 * GIB))
        budget.release(2 * GIB)
        self.assertTrue(budget.try_claim(1 * GIB))
        self.assertEqual(budget.claimed_bytes, 3 * GIB)

    def test_zero_override_disables_pinning(self):
        with patch.dict(os.environ, {"ACEMUSIC_PINNED_RAM_GIB": "0"}, clear=False):
            budget = PinnedBudget()
        self.assertEqual(budget.limit_bytes, 0)
        self.assertFalse(budget.try_claim(1024))
        self.assertTrue(budget.try_claim(0))


class SlabResidentTests(unittest.TestCase):
    def test_slab_resident_preserves_values_and_aliasing_on_cpu(self):
        mod = _MultiDtypeModule()
        expected_w = mod.proj.weight.detach().clone()
        expected_b = mod.proj.bias.detach().clone()
        expected_s = mod.scale_f32.detach().clone()
        expected_i = mod.indices_i64.detach().clone()

        res = Resident(mod, torch.device("cpu"), pin=False, slab=True)
        self.assertTrue(res.on_device)
        self.assertEqual(len(res.slots), 6)
        res.leave()
        self.assertFalse(res.on_device)
        self.assertIs(mod.other.weight, mod.proj.weight)
        self.assertTrue(torch.equal(mod.proj.weight, expected_w))
        self.assertTrue(torch.equal(mod.proj.bias, expected_b))
        self.assertTrue(torch.equal(mod.scale_f32, expected_s))
        self.assertTrue(torch.equal(mod.indices_i64, expected_i))
        res.enter()
        self.assertTrue(res.on_device)
        self.assertIs(mod.other.weight, mod.proj.weight)
        self.assertTrue(torch.equal(mod.proj.weight, expected_w))

    @unittest.skipUnless(torch.cuda.is_available(), "CUDA required for DMA slab test")
    def test_slab_resident_cuda_async_stream_roundtrip_and_budget_fallback(self):
        device = torch.device("cuda")
        mod = _MultiDtypeModule().to(device)
        expected_w = mod.proj.weight.detach().cpu().clone()
        expected_s = mod.scale_f32.detach().cpu().clone()

        budget = PinnedBudget(limit_bytes=64 * 1024 * 1024)
        res = Resident(mod, device, pin=True, budget=budget, slab=True)
        self.assertTrue(res.pinned)
        self.assertGreater(budget.claimed_bytes, 0)

        stream = torch.cuda.Stream(device=device)
        res.leave()
        self.assertEqual(mod.proj.weight.device.type, "cpu")
        res.prefetch(stream)
        res.wait()
        self.assertEqual(mod.proj.weight.device.type, "cuda")
        self.assertIs(mod.other.weight, mod.proj.weight)
        self.assertTrue(torch.equal(mod.proj.weight.detach().cpu(), expected_w))
        self.assertTrue(torch.equal(mod.scale_f32.detach().cpu(), expected_s))
        res.close()
        self.assertEqual(budget.claimed_bytes, 0)

        # Tiny budget triggers graceful unpinned fallback.
        tight = PinnedBudget(limit_bytes=8)
        res2 = Resident(mod, device, pin=True, budget=tight, slab=True)
        self.assertFalse(res2.pinned)
        res2.leave()
        res2.enter()
        self.assertTrue(torch.equal(mod.proj.weight.detach().cpu(), expected_w))

    @unittest.skipUnless(torch.cuda.is_available(), "CUDA required for mixed-device slab test")
    def test_mixed_device_module_parks_all_tensors_and_enters_together(self):
        device = torch.device("cuda")
        mod = _MultiDtypeModule()  # weights on CPU
        mod.scale_f32 = mod.scale_f32.to(device)  # straggler buffer on CUDA (like rotary inv_freq)

        res = Resident(mod, device, pin=False, slab=True)
        self.assertFalse(res.on_device)
        self.assertEqual(mod.scale_f32.device.type, "cpu")
        res.enter()
        self.assertTrue(res.on_device)
        self.assertEqual(mod.proj.weight.device.type, "cuda")
        self.assertEqual(mod.scale_f32.device.type, "cuda")
        res.leave()
        self.assertFalse(res.on_device)
        self.assertEqual(mod.proj.weight.device.type, "cpu")
        self.assertEqual(mod.scale_f32.device.type, "cpu")


class DitResidencyHookTests(unittest.TestCase):
    def test_conditions_uses_residency_callbacks_instead_of_model_to_cpu(self):
        dit = object.__new__(AceMusicFlashDiT)
        dit.device = torch.device("cpu")
        dit.shared = False
        dit.low_vram = True
        dit.park_encoders = False
        dit.tokenizer = lambda text, **kw: SimpleNamespace(input_ids=torch.tensor([[1, 2]], dtype=torch.long))
        dit.text_cache = {"prompt": OrderedDict(), "lyric": OrderedDict()}
        dit.model = nn.Linear(8, 8)
        dit.model.to = Mock(wraps=dit.model.to)

        class _Tower(nn.Module):
            def __init__(self):
                super().__init__()
                self.proj = nn.Linear(8, 8, bias=False)

            def positions(self, length, dtype):
                return torch.arange(length, dtype=dtype)

            def forward(self, tokens, positions):
                return self.proj(tokens)

        dit.encoders = {
            "prompt": (nn.Embedding(8, 8), _Tower()),
            "lyric": (nn.Embedding(8, 8), _Tower()),
        }
        dit._residents = {}
        events = []
        dit._on_before_encode = lambda: (events.append("before"), True)[1]
        dit._on_after_encode = lambda token: events.append(("after", token))

        with torch.inference_mode():
            dit._conditions({"caption": "jazz", "lyrics": "la la", "duration_seconds": 30})
        dit.model.to.assert_not_called()
        self.assertEqual(events, ["before", ("after", True)])


class FlowSampleHookTests(unittest.TestCase):
    def test_on_step_counts_for_all_samplers(self):
        noise = torch.ones((4, 8), dtype=torch.float32)

        def predict(x0, eps, t):
            return torch.zeros_like(x0)

        for sampler, steps, expected in (
            ("midpoint", 6, [(2, 6), (4, 6), (6, 6)]),
            ("euler", 4, [(1, 4), (2, 4), (3, 4), (4, 4)]),
            ("ab3", 4, [(2, 4), (3, 4), (4, 4)]),
        ):
            seen = []
            flow_sample(sampler, predict, noise, steps, 3.0, on_step=lambda d, t: seen.append((d, t)))
            self.assertEqual(seen, expected, sampler)


if __name__ == "__main__":
    unittest.main()
