"""Unit and CUDA tests for sampler step callbacks, PinnedStaging, and async take_turns swaps."""

import importlib.util
import os
from types import SimpleNamespace
import unittest
from unittest.mock import patch

if not importlib.util.find_spec("torch"):
    raise unittest.SkipTest("the PyTorch environment provides torch")

import torch  # noqa: E402
from torch import nn  # noqa: E402

from acemusic.backend.pytorch.audio_decoder import PinnedStaging  # noqa: E402
from acemusic.backend.pytorch.dit_sampling import flow_sample  # noqa: E402
from acemusic.backend.pytorch.residency import PinnedBudget, Resident  # noqa: E402
from acemusic.backend.pytorch.worker import take_turns  # noqa: E402


class _FakeResident:
    """Recording fake Resident matching the residency API used by take_turns."""

    def __init__(self, module, device, *, pin=True, budget=None, slab=True, log_events=None, oom_prefetch_count=0):
        self.module = module
        self.device = device
        self.pinned = pin
        self.total_bytes = 64 * 1024 * 1024
        self.pinned_bytes = self.total_bytes if pin else 0
        self.on_device = True
        self.closed = False
        self.oom_prefetch_remaining = oom_prefetch_count
        self._pending_event = None
        self._upload_stream = None
        self.events = log_events if log_events is not None else []
        self.events.append(("init", id(module), pin, slab))

    def leave(self):
        self.events.append(("leave", id(self.module), self.on_device))
        self.on_device = False
        self._pending_event = None
        self._upload_stream = None

    def enter(self, stream=None):
        self.events.append(("enter", id(self.module), stream))
        self.on_device = True

    def prefetch(self, stream):
        self.events.append(("prefetch", id(self.module), stream, self.on_device))
        if self.oom_prefetch_remaining > 0:
            self.oom_prefetch_remaining -= 1
            raise torch.cuda.OutOfMemoryError("mock prefetch OOM")
        self._upload_stream = stream
        self._pending_event = object()
        self.on_device = True

    def wait(self, stream=None):
        self.events.append(("wait", id(self.module), stream))
        self._pending_event = None

    def close(self):
        self.events.append(("close", id(self.module)))
        self.closed = True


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
    def test_cpu_passthrough_normalizes_dtype_and_close_idempotent(self):
        staging = PinnedStaging("cpu")
        for dtype in (torch.float32, torch.float16, torch.bfloat16):
            x = torch.tensor([[1.0, 2.0]], dtype=dtype)
            out = staging.copy_to_cpu(x)
            self.assertEqual(out.device.type, "cpu")
            self.assertEqual(out.dtype, torch.float32)
            self.assertTrue(torch.equal(out, x.float()))
        empty = torch.empty((0, 2), dtype=torch.float16)
        empty_out = staging.copy_to_cpu(empty)
        self.assertEqual(empty_out.dtype, torch.float32)
        self.assertEqual(empty_out.shape, (0, 2))
        staging.close()
        staging.close()

    @unittest.skipUnless(torch.cuda.is_available(), "CUDA required for PinnedStaging test")
    def test_cuda_fp16_bf16_capacity_overflow_empty_and_budget_release(self):
        budget = PinnedBudget(limit_bytes=1024 * 1024)
        # 64 bytes => 16 FP32 elements capacity (even though 17 FP16 elements are only 34 bytes).
        staging = PinnedStaging("cuda", max_bytes=64, budget=budget)
        self.assertEqual(budget.claimed_bytes, 0)

        exact_fp16 = torch.arange(16, device="cuda", dtype=torch.float16).reshape(4, 4)
        out_exact = staging.copy_to_cpu(exact_fp16)
        self.assertEqual(out_exact.device.type, "cpu")
        self.assertEqual(out_exact.dtype, torch.float32)
        self.assertTrue(torch.equal(out_exact, exact_fp16.float().cpu()))
        self.assertEqual(budget.claimed_bytes, 64)

        noncontig_bf16 = torch.arange(32, device="cuda", dtype=torch.bfloat16).reshape(4, 8)[:, ::2]
        out_noncontig = staging.copy_to_cpu(noncontig_bf16)
        self.assertEqual(out_noncontig.dtype, torch.float32)
        self.assertTrue(torch.equal(out_noncontig, noncontig_bf16.float().cpu()))

        for dtype in (torch.float16, torch.bfloat16, torch.float32):
            overflow = torch.arange(17, device="cuda", dtype=dtype)
            out_over = staging.copy_to_cpu(overflow)
            self.assertEqual(out_over.device.type, "cpu")
            self.assertEqual(out_over.dtype, torch.float32)
            self.assertTrue(torch.equal(out_over, overflow.float().cpu()))

            empty = torch.empty((0, 2), device="cuda", dtype=dtype)
            out_empty = staging.copy_to_cpu(empty)
            self.assertEqual(out_empty.device.type, "cpu")
            self.assertEqual(out_empty.dtype, torch.float32)
            self.assertEqual(out_empty.shape, (0, 2))

        staging.close()
        self.assertEqual(budget.claimed_bytes, 0)
        staging.close()
        self.assertEqual(budget.claimed_bytes, 0)

    @unittest.skipUnless(torch.cuda.is_available(), "CUDA required for PinnedStaging test")
    def test_cuda_disabled_pinning_and_alloc_failure_keep_fp32_cpu_contract(self):
        with patch.dict(os.environ, {"ACEMUSIC_PINNED_RAM_GIB": "0"}, clear=False):
            zero_budget = PinnedBudget()
        self.assertEqual(zero_budget.limit_bytes, 0)
        staging_zero = PinnedStaging("cuda", max_bytes=1024, budget=zero_budget)
        src_fp16 = torch.arange(8, device="cuda", dtype=torch.float16)
        src_bf16 = torch.arange(8, device="cuda", dtype=torch.bfloat16)
        out_fp16 = staging_zero.copy_to_cpu(src_fp16)
        out_bf16 = staging_zero.copy_to_cpu(src_bf16)
        self.assertEqual(out_fp16.dtype, torch.float32)
        self.assertEqual(out_bf16.dtype, torch.float32)
        self.assertTrue(torch.equal(out_fp16, src_fp16.float().cpu()))
        self.assertTrue(torch.equal(out_bf16, src_bf16.float().cpu()))
        self.assertEqual(zero_budget.claimed_bytes, 0)
        staging_zero.close()

        for exc_cls in (RuntimeError, MemoryError):
            budget = PinnedBudget(limit_bytes=1024 * 1024)
            staging_fail = PinnedStaging("cuda", max_bytes=1024, budget=budget)
            real_empty = torch.empty

            def fail_pinned(*args, **kwargs):
                if kwargs.get("pin_memory"):
                    raise exc_cls("pinned alloc failed")
                return real_empty(*args, **kwargs)

            with patch("acemusic.backend.pytorch.audio_decoder.torch.empty", side_effect=fail_pinned) as mock_empty:
                out1 = staging_fail.copy_to_cpu(src_fp16)
                out2 = staging_fail.copy_to_cpu(src_bf16)
            self.assertEqual(out1.dtype, torch.float32)
            self.assertEqual(out2.dtype, torch.float32)
            self.assertTrue(torch.equal(out1, src_fp16.float().cpu()))
            self.assertTrue(torch.equal(out2, src_bf16.float().cpu()))
            self.assertEqual(budget.claimed_bytes, 0)
            self.assertTrue(staging_fail._pin_failed)
            self.assertEqual(mock_empty.call_count, 1)
            staging_fail.close()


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
        DitW._close()
        self.assertFalse(hasattr(dit, "_on_before_encode"))
        self.assertFalse(hasattr(dit, "_on_after_encode"))

    def test_default_sync_vs_async_prefetch_stream_and_residency_lifecycle(self):
        class _DummyApi:
            def __init__(self):
                self.empty_calls = 0

            def empty_cache(self):
                self.empty_calls += 1

        class _FakeStream:
            pass

        def run_scenario(env, *, steps=4, oom_prefetch=False, fail_generate=False, pinned_dec=True):
            events = []
            residents = []
            api = _DummyApi()
            stream_obj = _FakeStream()
            dit_mod = nn.Linear(4, 4)
            dec_mod = nn.Linear(4, 4)

            def make_resident(module, device, *, pin=True, budget=None, slab=True):
                is_dec = module is dec_mod
                res = _FakeResident(
                    module,
                    device,
                    pin=pinned_dec if is_dec else pin,
                    budget=budget,
                    slab=slab,
                    log_events=events,
                    oom_prefetch_count=1 if (oom_prefetch and is_dec) else 0,
                )
                residents.append(res)
                return res

            orig_before = lambda: "orig-before"  # noqa: E731
            orig_after = lambda tok: None  # noqa: E731

            def fake_generate(*args, on_step=None, **kwargs):
                tok = dit._on_before_encode()
                dit._on_after_encode(tok)
                if on_step is not None:
                    for i in range(1, steps + 1):
                        on_step(i, steps)
                if fail_generate:
                    raise RuntimeError("dit boom")
                return "lat", {"steps": steps}

            dit = SimpleNamespace(
                model=dit_mod,
                _on_before_encode=orig_before,
                _on_after_encode=orig_after,
                prefetch_condition=lambda: "ok",
                prepare_condition=lambda c: {"cond": c},
                generate=fake_generate,
            )
            decoder = SimpleNamespace(
                model=dec_mod,
                iter_pcm=lambda latent, start_sample=0: iter([torch.ones((2, 2))]),
            )

            with (
                patch.dict(os.environ, env, clear=False),
                patch("acemusic.backend.pytorch.residency.Resident", side_effect=make_resident),
                patch("acemusic.backend.pytorch.worker.gpu_api", return_value=api),
                patch("torch.cuda.Stream", return_value=stream_obj) as stream_cls,
                patch("torch.cuda.mem_get_info", return_value=(8 * 2**30, 16 * 2**30)) as mem_info,
                patch("torch.cuda.memory_reserved", return_value=1 * 2**30) as mem_res,
            ):
                DitW, DecW = take_turns(dit, decoder, torch.device("cuda:0"))
                dec_res, dit_res = residents
                # Decoder pinned first, then DiT; both parked initially.
                self.assertIs(dec_res.module, dec_mod)
                self.assertIs(dit_res.module, dit_mod)
                self.assertFalse(dec_res.on_device)
                self.assertFalse(dit_res.on_device)

                DitW.prepare_condition("c")
                self.assertFalse(dec_res.on_device)
                self.assertFalse(dit_res.on_device)

                external_steps = []
                if fail_generate:
                    with self.assertRaises(RuntimeError):
                        DitW.generate("toks", on_step=lambda d, t: external_steps.append((d, t)))
                    self.assertFalse(dec_res.on_device)
                    post_generate_idx = len(events)
                else:
                    DitW.generate("toks", on_step=lambda d, t: external_steps.append((d, t)))
                    post_generate_idx = len(events)
                    list(DecW.iter_pcm("lat"))

                DitW._close()
                DitW._close()
                self.assertIs(dit._on_before_encode, orig_before)
                self.assertIs(dit._on_after_encode, orig_after)
                self.assertTrue(dec_res.closed)
                self.assertTrue(dit_res.closed)
                return events, post_generate_idx, stream_cls, external_steps, dit_mod, dec_mod, stream_obj

        # 1) Unset ACEMUSIC_ASYNC_PREFETCH defaults to synchronous stock path (no stream, enter() only).
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("ACEMUSIC_ASYNC_PREFETCH", None)
            ev_sync, _, stream_cls, ext_sync, dit_id_mod, dec_id_mod, _ = run_scenario({"ACEMUSIC_PINNED_STAGING": "0"})
        self.assertEqual(stream_cls.call_count, 0)
        self.assertEqual(ext_sync, [(1, 4), (2, 4), (3, 4), (4, 4)])
        self.assertNotIn("prefetch", [e[0] for e in ev_sync])
        self.assertIn(("enter", id(dit_id_mod), None), ev_sync)
        self.assertIn(("enter", id(dec_id_mod), None), ev_sync)

        # 2) Opt-in ACEMUSIC_ASYNC_PREFETCH=1 uses prefetch(transfer_stream) + wait() on compute stream.
        ev_async, gen_idx, stream_cls, ext_async, dit_id_mod, dec_id_mod, stream_obj = run_scenario(
            {"ACEMUSIC_ASYNC_PREFETCH": "1", "ACEMUSIC_PINNED_STAGING": "0", "ACEMUSIC_AUDIO_VRAM_GIB": "4"}
        )
        self.assertEqual(stream_cls.call_count, 1)
        self.assertEqual(ext_async, [(1, 4), (2, 4), (3, 4), (4, 4)])
        self.assertEqual(
            [e for e in ev_async[:gen_idx] if e[0] == "prefetch" and e[1] == id(dec_id_mod)],
            [("prefetch", id(dec_id_mod), stream_obj, False)],
        )
        self.assertEqual(
            [e for e in ev_async[gen_idx:] if e[0] == "prefetch" and e[1] == id(dec_id_mod)],
            [("prefetch", id(dec_id_mod), stream_obj, True)],
        )
        # Wait is called with stream=None (active compute stream) after every prefetch entry.
        self.assertIn(("wait", id(dit_id_mod), None), ev_async)
        self.assertIn(("wait", id(dec_id_mod), None), ev_async)
        self.assertNotIn("enter", [e[0] for e in ev_async])

        # 3) Prefetch OOM is attempted at most once per generate().
        ev_oom, gen_idx_oom, _, _, _, dec_id_mod, stream_obj = run_scenario(
            {"ACEMUSIC_ASYNC_PREFETCH": "1", "ACEMUSIC_PINNED_STAGING": "0", "ACEMUSIC_AUDIO_VRAM_GIB": "4"},
            oom_prefetch=True,
        )
        self.assertEqual(
            [e for e in ev_oom[:gen_idx_oom] if e[0] == "prefetch" and e[1] == id(dec_id_mod)],
            [("prefetch", id(dec_id_mod), stream_obj, False)],
        )
        self.assertEqual(
            [e for e in ev_oom[gen_idx_oom:] if e[0] == "prefetch" and e[1] == id(dec_id_mod)],
            [("prefetch", id(dec_id_mod), stream_obj, False)],
        )

        # 4) done == total (steps=1) skips speculative prefetch during generate().
        ev_one, gen_idx_one, _, _, _, dec_id_mod, _ = run_scenario(
            {"ACEMUSIC_ASYNC_PREFETCH": "1", "ACEMUSIC_PINNED_STAGING": "0", "ACEMUSIC_AUDIO_VRAM_GIB": "4"},
            steps=1,
        )
        self.assertEqual(sum(1 for e in ev_one[:gen_idx_one] if e[0] == "prefetch" and e[1] == id(dec_id_mod)), 0)
        self.assertEqual(sum(1 for e in ev_one[gen_idx_one:] if e[0] == "prefetch" and e[1] == id(dec_id_mod)), 1)

        # 5) Unpinned decoder skips speculative prefetch.
        ev_unpinned, gen_idx_unpinned, _, _, _, dec_id_mod, _ = run_scenario(
            {"ACEMUSIC_ASYNC_PREFETCH": "1", "ACEMUSIC_PINNED_STAGING": "0", "ACEMUSIC_AUDIO_VRAM_GIB": "4"},
            pinned_dec=False,
        )
        self.assertEqual(
            sum(1 for e in ev_unpinned[:gen_idx_unpinned] if e[0] == "prefetch" and e[1] == id(dec_id_mod)), 0
        )

        # 6) Per-process VRAM cap blocks speculative prefetch even when global mem_get_info has plenty of free memory.
        ev_cap, gen_idx_cap, _, _, _, dec_id_mod, _ = run_scenario(
            {"ACEMUSIC_ASYNC_PREFETCH": "1", "ACEMUSIC_PINNED_STAGING": "0", "ACEMUSIC_AUDIO_VRAM_GIB": "1.2"},
        )
        self.assertEqual(sum(1 for e in ev_cap[:gen_idx_cap] if e[0] == "prefetch" and e[1] == id(dec_id_mod)), 0)

        # 7) Failure during dit.generate() leaves prefetched decoder.
        ev_fail, _, _, _, _, dec_id_mod, _ = run_scenario(
            {"ACEMUSIC_ASYNC_PREFETCH": "1", "ACEMUSIC_PINNED_STAGING": "0", "ACEMUSIC_AUDIO_VRAM_GIB": "4"},
            fail_generate=True,
        )
        self.assertGreaterEqual(sum(1 for e in ev_fail if e == ("leave", id(dec_id_mod), True)), 1)


@unittest.skipUnless(torch.cuda.is_available(), "CUDA required for cross-stream take_turns test")
class TakeTurnsCudaIntegrationTests(unittest.TestCase):
    def test_cross_stream_delayed_upload_and_repeated_budget_lifecycle(self):
        class _DelayedResident(Resident):
            def prefetch(self, stream):
                if not self.on_device and stream is not None:
                    with torch.cuda.stream(stream):
                        torch.cuda._sleep(25_000_000)
                super().prefetch(stream)

        torch.manual_seed(0)
        dit_mod = nn.Linear(16, 16, bias=False).cuda()
        dec_mod = nn.Linear(16, 16, bias=False).cuda()
        x = torch.randn(4, 16, device="cuda", dtype=torch.float32)
        expected_dit = dit_mod(x).detach().cpu()
        expected_dec = dec_mod(expected_dit.cuda()).detach().cpu()

        budget = PinnedBudget(limit_bytes=64 * 1024 * 1024)
        shared_staging = PinnedStaging("cuda", max_bytes=4096, budget=budget)

        for mode in ("async_prefetch", "async_demand", "sync"):
            env = {
                "ACEMUSIC_ASYNC_PREFETCH": "1" if mode != "sync" else "0",
                "ACEMUSIC_AUDIO_VRAM_GIB": "16",
            }
            steps = 4 if mode == "async_prefetch" else 1

            def make_res(module, device, *, pin=True, budget=budget, slab=True):
                return _DelayedResident(module, device, pin=pin, budget=budget, slab=slab)

            def dit_gen(inp, *, on_step=None):
                out = dit_mod(inp)
                if on_step is not None:
                    for i in range(1, steps + 1):
                        on_step(i, steps)
                return out, {"steps": steps}

            dit = SimpleNamespace(
                model=dit_mod,
                prefetch_condition=lambda: "ok",
                prepare_condition=lambda c: c,
                generate=dit_gen,
            )
            decoder = SimpleNamespace(
                model=dec_mod,
                iter_pcm=lambda latent, start_sample=0: iter([dec_mod(latent)]),
            )

            compute_stream = torch.cuda.Stream(device="cuda")
            with (
                patch.dict(os.environ, env, clear=False),
                patch("acemusic.backend.pytorch.residency.Resident", side_effect=make_res),
            ):
                DitW, DecW = take_turns(dit, decoder, torch.device("cuda:0"), staging=shared_staging, budget=budget)
                with torch.cuda.stream(compute_stream):
                    lat, _ = DitW.generate(x)
                    pcm = DecW.decode(lat)
                compute_stream.synchronize()
                self.assertEqual(pcm.device.type, "cpu")
                self.assertEqual(pcm.dtype, torch.float32)
                self.assertTrue(torch.allclose(pcm, expected_dec, atol=0.0, rtol=0.0), mode)
                DitW._close()
            # Caller-owned staging stays open across take_turns cycles; residents are released.
            self.assertEqual(budget.claimed_bytes, shared_staging._claimed_bytes)

        shared_staging.close()
        self.assertEqual(budget.claimed_bytes, 0)


if __name__ == "__main__":
    unittest.main()
