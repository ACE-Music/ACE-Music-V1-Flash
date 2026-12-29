"""Weight-free checks for the optional single-sequence split-KV decode."""

import importlib.util
import os
import unittest
from unittest.mock import patch

HAVE_KERNELS = all(importlib.util.find_spec(name) is not None for name in ("torch", "triton"))


@unittest.skipUnless(HAVE_KERNELS, "requires torch and triton")
class SplitKV(unittest.TestCase):
    def test_unsupported_device_and_layout_do_not_allocate(self):
        import torch

        from acemusic.backend.pytorch.nanovllm import split_kv
        from acemusic.backend.pytorch.nanovllm.state import StaticKVCache

        cache = StaticKVCache(1, 33, 2, 256, torch.bfloat16, "cpu")
        self.assertIsNone(split_kv.prepare(cache, 8))
        with patch.object(split_kv, "supported", return_value=True):
            self.assertIsNone(split_kv.prepare(cache, 4))
            cache.v = cache.v.float()
            self.assertIsNone(split_kv.prepare(cache, 8))
            cache.v = cache.k.clone()
            cache.ctx = cache.ctx.long()
            self.assertIsNone(split_kv.prepare(cache, 8))

    def test_absent_workspace_uses_original_kernel(self):
        import torch

        from acemusic.backend.pytorch.nanovllm import attention
        from acemusic.backend.pytorch.nanovllm.state import StaticKVCache

        cache = StaticKVCache(1, 33, 2, 256, torch.bfloat16, "cpu")
        cache.begin_prefill(1)
        query = torch.zeros(8, 256, dtype=torch.bfloat16)
        out = torch.empty_like(query)
        with patch.object(attention, "_decode_kernel") as original:
            self.assertIs(attention.decode_attention(query, cache, 0, 1 / 16, out), out)
            original.__getitem__.return_value.assert_called_once()

    def test_reuse_after_shorter_prefix(self):
        """Run on gfx1151, or with TRITON_INTERPRET=1 for a CPU correctness check."""
        import torch

        from acemusic.backend.pytorch.nanovllm import attention, split_kv
        from acemusic.backend.pytorch.nanovllm.state import StaticKVCache

        interpret = os.getenv("TRITON_INTERPRET") == "1"
        device = torch.device("cpu" if interpret else "cuda:0")
        if not interpret and (not torch.cuda.is_available() or not split_kv.supported(device)):
            self.skipTest("requires Windows HIP gfx1151 or the Triton interpreter")
        cache = StaticKVCache(2, 1025, 2, 256, torch.bfloat16, device)
        with patch.object(split_kv, "supported", return_value=True):
            cache.split_kv = split_kv.prepare(cache, 8)
        self.assertIsNotNone(cache.split_kv)
        generator = torch.Generator().manual_seed(1151)
        for t in (cache.k, cache.v):
            t.copy_(torch.randn(t.shape, generator=generator))
        q = torch.ones(8, 256, dtype=torch.bfloat16, device=device)
        out = torch.empty_like(q)

        def step():
            return attention.decode_attention(q, cache, 1, 1 / 16, out)

        cache.begin_prefill(513)
        if not interpret:
            stream = torch.cuda.Stream(device=device)
            stream.wait_stream(torch.cuda.current_stream())
            with torch.cuda.stream(stream):
                step()
                graph = torch.cuda.CUDAGraph()
                with torch.cuda.graph(graph, stream=stream):
                    step()
            torch.cuda.current_stream().wait_stream(stream)
        keys, values = [t[1].cpu().float().repeat_interleave(4, dim=1).transpose(0, 1) for t in (cache.k, cache.v)]
        for length in (1025, 1, 31, 32, 33, 511, 512, 513, 65):
            cache.begin_prefill(length)
            q.copy_(torch.randn(q.shape, generator=generator))
            out.fill_(float("nan"))
            if interpret:
                step()
            else:
                graph.replay()
            score = torch.bmm(q.cpu().float()[:, None], keys[:, :length].transpose(1, 2)) / 16
            ref = torch.bmm(score.softmax(-1), values[:, :length]).squeeze(1)
            actual = out.cpu().float()
            self.assertTrue(torch.isfinite(actual).all(), length)
            rel = (actual - ref).norm(dim=-1) / ref.norm(dim=-1).clamp_min(1e-8)
            self.assertLess(float(rel.max()), 0.01, length)
            self.assertGreater(float(torch.cosine_similarity(actual, ref).min()), 0.9999, length)
            self.assertTrue(torch.isfinite(cache.split_kv[2]).all(), length)
            self.assertTrue((cache.split_kv[2][:, (length + 31) // 32 :] == 0).all(), length)
