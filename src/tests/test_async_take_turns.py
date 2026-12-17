"""Unit tests for sampler step callbacks, PinnedStaging, and async take_turns swaps."""

import importlib.util
from types import SimpleNamespace
import unittest

if not importlib.util.find_spec("torch"):
    raise unittest.SkipTest("the PyTorch environment provides torch")

import torch  # noqa: E402
from torch import nn  # noqa: E402

from acemusic.backend.pytorch.audio_decoder import PinnedStaging  # noqa: E402
from acemusic.backend.pytorch.dit_sampling import flow_sample  # noqa: E402
from acemusic.backend.pytorch.worker import take_turns  # noqa: E402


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


class PinnedStagingTests(unittest.TestCase):
    def test_cpu_passthrough_and_close_idempotent(self):
        staging = PinnedStaging("cpu")
        x = torch.tensor([[1.0, 2.0]], dtype=torch.float32)
        out = staging.copy_to_cpu(x)
        self.assertTrue(torch.equal(out, x))
        staging.close()
        staging.close()

    @unittest.skipUnless(torch.cuda.is_available(), "CUDA required for PinnedStaging test")
    def test_cuda_pinned_staging_roundtrip_and_budget_release(self):
        staging = PinnedStaging("cuda", max_bytes=1024 * 1024)
        src = torch.arange(16, device="cuda", dtype=torch.float16).reshape(4, 4)
        out = staging.copy_to_cpu(src)
        self.assertEqual(out.device.type, "cpu")
        self.assertEqual(out.dtype, torch.float32)
        self.assertTrue(torch.equal(out, src.float().cpu()))
        staging.close()


class TakeTurnsTests(unittest.TestCase):
    def test_take_turns_parks_both_and_cycles_on_cpu(self):
        dit = SimpleNamespace(
            model=nn.Linear(4, 4),
            prefetch_condition=lambda: "prefetched",
            prepare_condition=lambda c: {"cond": c},
            generate=lambda *a, **kw: ("latent", {"steps": 4}),
        )
        decoder = SimpleNamespace(
            model=nn.Linear(4, 4),
            iter_pcm=lambda latent, start_sample=0: iter([torch.ones((2, 2))]),
        )
        DitW, DecW = take_turns(dit, decoder, torch.device("cpu"))
        self.assertEqual(DitW.prefetch_condition(), "prefetched")
        self.assertEqual(DitW.prepare_condition("x"), {"cond": "x"})
        lat, meta = DitW.generate("toks")
        self.assertEqual(lat, "latent")
        self.assertEqual(meta, {"steps": 4})
        self.assertTrue(torch.equal(DecW.decode(lat), torch.ones((2, 2))))
        self.assertTrue(callable(dit._on_before_encode))
        self.assertTrue(callable(dit._on_after_encode))


if __name__ == "__main__":
    unittest.main()
