"""Unit tests for opt-in vLLM APC flag, CPU KV offload validation, and audio-window pause controls."""

from argparse import ArgumentParser
from contextlib import contextmanager
from dataclasses import dataclass
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from threading import Barrier, Event, Thread
from types import ModuleType
from typing import Any
import unittest
from unittest.mock import Mock, patch

from loguru import logger

from acemusic.backend import add_model_arguments, worker_commands
from acemusic.backend.pytorch import lm as vllm_lm
from acemusic.options import validate_options
from acemusic.pipeline import Pipeline
from acemusic.session import Session


def _options(folder: Path, *arguments: str):
    parser = ArgumentParser()
    add_model_arguments(parser)
    return parser.parse_args(["--models", str(folder), *arguments])


@contextmanager
def _capture_warnings():
    messages = []
    sink_id = logger.add(lambda message: messages.append(message.record["message"]), level="WARNING")
    try:
        yield messages
    finally:
        logger.remove(sink_id)


def _clean_env(**overrides):
    excluded = {"ACEMUSIC_APC", "ACEMUSIC_CPU_KV_CACHE_GIB", "ACEMUSIC_LOW_VRAM", "ACEMUSIC_PAUSE_LM_ON_AUDIO"}
    env = {k: v for k, v in os.environ.items() if k not in excluded}
    env.update(overrides)
    return env


class VllmWorkerApcTests(unittest.TestCase):
    def test_worker_commands_passes_apc_only_for_vllm_when_enabled(self):
        with TemporaryDirectory() as tmp:
            models = Path(tmp)
            for name in ("lm", "dit", "decoder"):
                (models / name).mkdir()
                (models / name / "config.json").write_text("{}", encoding="utf-8")

            with patch("acemusic.backend.platform.system", return_value="Linux"):
                with patch.dict(os.environ, _clean_env(), clear=True):
                    unset = worker_commands(_options(models, "--backend", "pytorch", "--lm-backend", "vllm"))
                self.assertNotIn("--apc", unset["lm"])

                with patch.dict(os.environ, _clean_env(ACEMUSIC_APC="0"), clear=True):
                    off = worker_commands(_options(models, "--backend", "pytorch", "--lm-backend", "vllm"))
                self.assertNotIn("--apc", off["lm"])

                with patch.dict(os.environ, _clean_env(ACEMUSIC_APC="1"), clear=True):
                    on = worker_commands(_options(models, "--backend", "pytorch", "--lm-backend", "vllm"))
                    transformers = worker_commands(
                        _options(models, "--backend", "pytorch", "--lm-backend", "transformers")
                    )
                    nanovllm = worker_commands(_options(models, "--backend", "pytorch", "--lm-backend", "nanovllm"))
                self.assertIn("--apc", on["lm"])
                self.assertNotIn("--apc", transformers["lm"])
                self.assertNotIn("--apc", nanovllm["lm"])


class CpuKvOffloadTests(unittest.TestCase):
    FULL_FIELDS = {"kv_offloading_size": object(), "kv_offloading_backend": object()}

    def test_valid_positive_value_sets_size_and_default_backend(self):
        options = {}
        with patch.dict(os.environ, _clean_env(ACEMUSIC_CPU_KV_CACHE_GIB="4.5"), clear=True):
            enabled = vllm_lm._apply_cpu_kv_offload(options, self.FULL_FIELDS, apc=True)
        self.assertTrue(enabled)
        self.assertEqual(options, {"kv_offloading_size": 4.5, "kv_offloading_backend": "native"})

    def test_unset_empty_or_zero_disables_without_warning(self):
        for raw in (None, "", "0", "0.0"):
            options = {}
            overrides = {} if raw is None else {"ACEMUSIC_CPU_KV_CACHE_GIB": raw}
            with (
                patch.dict(os.environ, _clean_env(**overrides), clear=True),
                _capture_warnings() as warnings,
            ):
                enabled = vllm_lm._apply_cpu_kv_offload(options, self.FULL_FIELDS, apc=True)
            self.assertFalse(enabled)
            self.assertEqual(options, {})
            self.assertEqual(warnings, [])

    def test_invalid_or_non_finite_values_warn_and_are_ignored(self):
        for raw in ("-1", "-0.5", "nan", "inf", "-inf", "1e999", "garbage"):
            options = {}
            with (
                patch.dict(os.environ, _clean_env(ACEMUSIC_CPU_KV_CACHE_GIB=raw), clear=True),
                _capture_warnings() as warnings,
            ):
                enabled = vllm_lm._apply_cpu_kv_offload(options, self.FULL_FIELDS, apc=True)
            self.assertFalse(enabled, msg=f"expected False for {raw!r}")
            self.assertEqual(options, {})
            self.assertTrue(warnings, msg=f"expected warning for {raw!r}")

    def test_requires_apc_and_supported_engine_field(self):
        options = {}
        with (
            patch.dict(os.environ, _clean_env(ACEMUSIC_CPU_KV_CACHE_GIB="4"), clear=True),
            _capture_warnings() as warnings,
        ):
            enabled = vllm_lm._apply_cpu_kv_offload(options, self.FULL_FIELDS, apc=False)
        self.assertFalse(enabled)
        self.assertEqual(options, {})
        self.assertTrue(any("ACEMUSIC_APC=1" in w for w in warnings))

        options = {}
        with (
            patch.dict(os.environ, _clean_env(ACEMUSIC_CPU_KV_CACHE_GIB="4"), clear=True),
            _capture_warnings() as warnings,
        ):
            enabled = vllm_lm._apply_cpu_kv_offload(options, {}, apc=True)
        self.assertFalse(enabled)
        self.assertEqual(options, {})
        self.assertTrue(any("kv_offloading_size" in w for w in warnings))

    def _vllm_sys_modules(self, fake_engine_args_cls, fake_async_llm_cls, platform):
        vllm_mod = ModuleType("vllm")
        vllm_mod.LLM = Mock()
        vllm_mod.SamplingParams = dict

        platforms_mod = ModuleType("vllm.platforms")
        platforms_mod.current_platform = platform
        vllm_mod.platforms = platforms_mod

        engine_mod = ModuleType("vllm.engine")
        arg_utils_mod = ModuleType("vllm.engine.arg_utils")
        arg_utils_mod.AsyncEngineArgs = fake_engine_args_cls
        engine_mod.arg_utils = arg_utils_mod
        vllm_mod.engine = engine_mod

        v1_mod = ModuleType("vllm.v1")
        v1_engine_mod = ModuleType("vllm.v1.engine")
        async_llm_mod = ModuleType("vllm.v1.engine.async_llm")
        async_llm_mod.AsyncLLM = fake_async_llm_cls
        v1_engine_mod.async_llm = async_llm_mod
        v1_mod.engine = v1_engine_mod

        worker_mod = ModuleType("vllm.v1.worker")
        gpu_mod = ModuleType("vllm.v1.worker.gpu")
        sample_mod = ModuleType("vllm.v1.worker.gpu.sample")
        lp_mod = ModuleType("vllm.v1.worker.gpu.sample.logits_processor")
        iface_mod = ModuleType("vllm.v1.worker.gpu.sample.logits_processor.interface")
        iface_mod.LogitsProcessor = object
        lp_mod.interface = iface_mod
        sample_mod.logits_processor = lp_mod
        gpu_mod.sample = sample_mod
        worker_mod.gpu = gpu_mod
        v1_mod.worker = worker_mod
        vllm_mod.v1 = v1_mod

        return {
            "vllm": vllm_mod,
            "vllm.platforms": platforms_mod,
            "vllm.engine": engine_mod,
            "vllm.engine.arg_utils": arg_utils_mod,
            "vllm.v1": v1_mod,
            "vllm.v1.engine": v1_engine_mod,
            "vllm.v1.engine.async_llm": async_llm_mod,
            "vllm.v1.worker": worker_mod,
            "vllm.v1.worker.gpu": gpu_mod,
            "vllm.v1.worker.gpu.sample": sample_mod,
            "vllm.v1.worker.gpu.sample.logits_processor": lp_mod,
            "vllm.v1.worker.gpu.sample.logits_processor.interface": iface_mod,
        }

    def _init_lm(self, tmp_dir: Path, fake_engine_args_cls, fake_async_llm_cls, *, env):
        tokenizer = Mock()
        tokenizer.convert_tokens_to_ids.side_effect = {"</think>": 1, "<|endoftext|>": 2}.get
        platform = Mock()
        platform.is_rocm.return_value = False
        platform.is_cuda.return_value = True
        platform.is_musa.return_value = False
        platform.get_device_capability.return_value = (8, 9)
        draft = Mock()
        draft.path = None
        transformers_mod = ModuleType("transformers")
        transformers_mod.AutoTokenizer = Mock()
        transformers_mod.AutoTokenizer.from_pretrained.return_value = tokenizer

        stub_modules = self._vllm_sys_modules(fake_engine_args_cls, fake_async_llm_cls, platform)
        stub_modules["transformers"] = transformers_mod

        with (
            patch.dict(os.environ, _clean_env(**env), clear=True),
            patch.dict(sys.modules, stub_modules),
            patch("acemusic.backend.pytorch.lm.enable_plugin"),
            patch("acemusic.backend.pytorch.lm.checkpoint_scheme", return_value="bf16"),
            patch("acemusic.backend.pytorch.lm.DraftCheckpoint", return_value=draft),
            patch("acemusic.backend.pytorch.lm.contract.validate_music_tokenizer", return_value=(1000, 1999)),
            patch("acemusic.backend.pytorch.lm_plugin.register"),
        ):
            model = vllm_lm.AceMusicFlashLoopLM(
                tmp_dir,
                apc=True,
                async_stream=True,
                enforce_eager=True,
                kv_cache_memory_bytes=1024,
                gpu_memory_utilization=0.5,
            )
            return model, draft

    def test_engine_args_value_error_falls_back_without_cpu_offload(self):
        seen_args = []
        built_engines = []

        class _FakeAsyncEngineArgs:
            __dataclass_fields__ = {"kv_offloading_size": object(), "kv_offloading_backend": object()}

            def __init__(self, **kwargs):
                seen_args.append(dict(kwargs))
                if "kv_offloading_size" in kwargs:
                    raise ValueError("kv offloading incompatible")
                self.kwargs = kwargs

        class _FakeAsyncLLM:
            @classmethod
            def from_engine_args(cls, args):
                engine = Mock()
                built_engines.append((args, engine))
                return engine

        with TemporaryDirectory() as tmp, _capture_warnings() as warnings:
            model, _ = self._init_lm(
                Path(tmp),
                _FakeAsyncEngineArgs,
                _FakeAsyncLLM,
                env={"ACEMUSIC_CPU_KV_CACHE_GIB": "4"},
            )
            self.addCleanup(model.close)

        self.assertEqual(len(seen_args), 2)
        self.assertIn("kv_offloading_size", seen_args[0])
        self.assertNotIn("kv_offloading_size", seen_args[1])
        self.assertNotIn("kv_offloading_backend", seen_args[1])
        self.assertEqual(len(built_engines), 1)
        self.assertTrue(any("CPU KV-cache offload arguments rejected" in w for w in warnings))

    def test_runtime_error_propagates_without_retry_and_cleans_up(self):
        seen_args = []
        from_engine_calls = 0

        class _FakeAsyncEngineArgs:
            __dataclass_fields__ = {"kv_offloading_size": object(), "kv_offloading_backend": object()}

            def __init__(self, **kwargs):
                seen_args.append(dict(kwargs))
                self.kwargs = kwargs

        class _FakeAsyncLLM:
            @classmethod
            def from_engine_args(cls, args):
                nonlocal from_engine_calls
                from_engine_calls += 1
                raise RuntimeError("CUDA out of memory")

        with TemporaryDirectory() as tmp:
            with (
                patch.object(
                    vllm_lm.AceMusicFlashLoopLM,
                    "_stop_loop",
                    autospec=True,
                    wraps=vllm_lm.AceMusicFlashLoopLM._stop_loop,
                ) as stop_loop,
                self.assertRaisesRegex(RuntimeError, "CUDA out of memory"),
            ):
                self._init_lm(
                    Path(tmp),
                    _FakeAsyncEngineArgs,
                    _FakeAsyncLLM,
                    env={"ACEMUSIC_CPU_KV_CACHE_GIB": "4"},
                )

        self.assertEqual(len(seen_args), 1)
        self.assertEqual(from_engine_calls, 1)
        stop_loop.assert_called_once()
        # _init_lm returns early on exception, so inspect the draft mock via the _stop_loop call arg.
        failed_instance = stop_loop.call_args.args[0]
        self.assertIsNone(failed_instance.loop)
        failed_instance._draft_checkpoint.close.assert_called_once()

    def test_apc_omits_mamba_cache_mode_when_engine_args_lacks_field(self):
        @dataclass
        class _StrictV035AsyncEngineArgs:
            kv_cache_memory_bytes: int
            gpu_memory_utilization: float
            mamba_ssm_cache_dtype: str
            model: str
            dtype: str
            tensor_parallel_size: int
            language_model_only: bool
            max_model_len: int
            max_num_seqs: int
            max_num_batched_tokens: int
            enable_prefix_caching: bool
            enforce_eager: bool
            hf_overrides: Any
            logits_processors: list
            additional_config: dict | None = None

        @dataclass
        class _StrictV034AsyncEngineArgs(_StrictV035AsyncEngineArgs):
            mamba_cache_mode: str | None = None

        class _FakeAsyncLLM:
            built_args = []

            @classmethod
            def from_engine_args(cls, args):
                cls.built_args.append(args)
                return Mock()

        with TemporaryDirectory() as tmp:
            model_v035, _ = self._init_lm(Path(tmp), _StrictV035AsyncEngineArgs, _FakeAsyncLLM, env={})
            self.addCleanup(model_v035.close)
            self.assertFalse(model_v035.musa)

            model_v034, _ = self._init_lm(Path(tmp), _StrictV034AsyncEngineArgs, _FakeAsyncLLM, env={})
            self.addCleanup(model_v034.close)
            self.assertFalse(model_v034.musa)

        self.assertEqual(len(_FakeAsyncLLM.built_args), 2)
        v035_args, v034_args = _FakeAsyncLLM.built_args
        self.assertTrue(v035_args.enable_prefix_caching)
        self.assertFalse(hasattr(v035_args, "mamba_cache_mode"))
        self.assertTrue(v034_args.enable_prefix_caching)
        self.assertEqual(v034_args.mamba_cache_mode, "align")


class PipelinePauseOverrideTests(unittest.TestCase):
    def test_pause_lm_on_audio_parsing_and_fallback(self):
        with TemporaryDirectory() as tmp:
            logs = Path(tmp) / "logs"
            with patch.object(Pipeline, "start", return_value=None):
                with patch.dict(os.environ, _clean_env(), clear=True):
                    self.assertFalse(Pipeline({"lm": [], "dit": [], "decoder": []}, logs).pause_lm)

                with patch.dict(os.environ, _clean_env(ACEMUSIC_LOW_VRAM="1"), clear=True):
                    self.assertTrue(Pipeline({"lm": [], "dit": [], "decoder": []}, logs).pause_lm)

                with patch.dict(os.environ, _clean_env(ACEMUSIC_PAUSE_LM_ON_AUDIO="1"), clear=True):
                    self.assertTrue(Pipeline({"lm": [], "dit": [], "decoder": []}, logs).pause_lm)

                with patch.dict(
                    os.environ,
                    _clean_env(ACEMUSIC_LOW_VRAM="1", ACEMUSIC_PAUSE_LM_ON_AUDIO="0"),
                    clear=True,
                ):
                    self.assertFalse(Pipeline({"lm": [], "dit": [], "decoder": []}, logs).pause_lm)

                with (
                    patch.dict(
                        os.environ,
                        _clean_env(ACEMUSIC_LOW_VRAM="1", ACEMUSIC_PAUSE_LM_ON_AUDIO=""),
                        clear=True,
                    ),
                    _capture_warnings() as warnings,
                ):
                    self.assertTrue(Pipeline({"lm": [], "dit": [], "decoder": []}, logs).pause_lm)
                    self.assertEqual(warnings, [])

                for low_vram, expected in (("0", False), ("1", True)):
                    with (
                        patch.dict(
                            os.environ,
                            _clean_env(ACEMUSIC_LOW_VRAM=low_vram, ACEMUSIC_PAUSE_LM_ON_AUDIO="true"),
                            clear=True,
                        ),
                        _capture_warnings() as warnings,
                    ):
                        self.assertIs(Pipeline({"lm": [], "dit": [], "decoder": []}, logs).pause_lm, expected)
                        self.assertTrue(any("ACEMUSIC_PAUSE_LM_ON_AUDIO" in w for w in warnings))


class PipelineGroupedPauseRefcountTests(unittest.TestCase):
    def _session(self, root: Path) -> Session:
        root.mkdir(parents=True, exist_ok=True)
        session = Session(root, validate_options({"caption": "piano", "fixed_window": True}))
        length = 2000
        session.state = {
            "stage": "music",
            "music_tokens": [1] * length,
            "ids": [2001] * length,
            "music_id_range": [2000, 34767],
            "condition": {"caption": "piano"},
        }
        return session

    def test_overlapping_windows_pause_once_and_resume_on_last_exit(self):
        with (
            TemporaryDirectory() as tmp,
            patch.dict(os.environ, _clean_env(ACEMUSIC_PAUSE_LM_ON_AUDIO="1"), clear=True),
        ):
            root = Path(tmp)
            pipeline = Pipeline({}, root / "logs")
            lm = Mock()
            sent = []
            lm.send.side_effect = sent.append
            pipeline.workers = {"lm": lm}

            sessions = [self._session(root / "a"), self._session(root / "b")]
            overlap = Barrier(2, timeout=5)
            first_exited = Event()
            errors = []

            def fake_render_window(session, window):
                overlap.wait()
                if session is sessions[0]:
                    # Keep the first thread's window finite after one render.
                    session.cancelled.set()
                    return
                self.assertTrue(first_exited.wait(timeout=5))
                # No resume should have occurred while this second window is still active.
                self.assertEqual(sent, [{"control": "pause"}])
                session.cancelled.set()

            pipeline.render_window = fake_render_window

            def run_song(session):
                try:
                    pipeline.render_ready(session, closed=False)
                except Exception as exc:
                    errors.append(exc)
                finally:
                    if session is sessions[0]:
                        first_exited.set()

            threads = [Thread(target=run_song, args=(s,)) for s in sessions]
            for t in threads:
                t.start()
            for t in threads:
                t.join(timeout=5)

            self.assertEqual(errors, [])
            self.assertEqual(sent, [{"control": "pause"}, {"control": "resume"}])
            self.assertEqual(pipeline._lm_pause_count, 0)

    def test_exception_in_one_window_does_not_resume_active_sibling(self):
        with (
            TemporaryDirectory() as tmp,
            patch.dict(os.environ, _clean_env(ACEMUSIC_PAUSE_LM_ON_AUDIO="1"), clear=True),
        ):
            root = Path(tmp)
            pipeline = Pipeline({}, root / "logs")
            lm = Mock()
            sent = []
            lm.send.side_effect = sent.append
            pipeline.workers = {"lm": lm}

            sessions = [self._session(root / "a"), self._session(root / "b")]
            overlap = Barrier(2, timeout=5)
            first_failed = Event()
            other_errors = []

            def fake_render_window(session, window):
                overlap.wait()
                if session is sessions[0]:
                    raise RuntimeError("boom")
                self.assertTrue(first_failed.wait(timeout=5))
                self.assertEqual(sent, [{"control": "pause"}])
                session.cancelled.set()

            pipeline.render_window = fake_render_window

            def run_first():
                try:
                    with self.assertRaisesRegex(RuntimeError, "boom"):
                        pipeline.render_ready(sessions[0], closed=False)
                except Exception as exc:
                    other_errors.append(exc)
                finally:
                    first_failed.set()

            def run_second():
                try:
                    pipeline.render_ready(sessions[1], closed=False)
                except Exception as exc:
                    other_errors.append(exc)

            t1 = Thread(target=run_first)
            t2 = Thread(target=run_second)
            t1.start()
            t2.start()
            t1.join(timeout=5)
            t2.join(timeout=5)

            self.assertEqual(other_errors, [])
            self.assertEqual(sent, [{"control": "pause"}, {"control": "resume"}])
            self.assertEqual(pipeline._lm_pause_count, 0)


if __name__ == "__main__":
    unittest.main()
