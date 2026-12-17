"""Unit tests for opt-in vLLM APC flag, CPU KV offload guard, and audio-window pause controls."""

from argparse import ArgumentParser
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import threading
import unittest
from unittest.mock import patch

from acemusic import backend
from acemusic.backend import add_model_arguments, worker_commands
from acemusic.pipeline import Pipeline


def _options(folder: Path, *arguments: str):
    parser = ArgumentParser()
    add_model_arguments(parser)
    return parser.parse_args(["--models", str(folder), *arguments])


class VllmWorkerApcTests(unittest.TestCase):
    def test_worker_commands_passes_apc_only_when_enabled(self):
        with TemporaryDirectory() as tmp:
            models = Path(tmp)
            for name in ("lm", "dit", "decoder"):
                (models / name).mkdir()
                (models / name / "config.json").write_text("{}", encoding="utf-8")

            with (
                patch("acemusic.backend.platform.system", return_value="Linux"),
                patch.dict(backend.VLLM_INSTALLED, {worker_commands.__globals__["sys"].executable: True}),
            ):
                with patch.dict(os.environ, {"ACEMUSIC_APC": "0"}, clear=False):
                    off = worker_commands(_options(models, "--backend", "pytorch", "--lm-backend", "vllm"))
                self.assertNotIn("--apc", off["lm"])

                with patch.dict(os.environ, {"ACEMUSIC_APC": "1"}, clear=False):
                    on = worker_commands(_options(models, "--backend", "pytorch", "--lm-backend", "vllm"))
                self.assertIn("--apc", on["lm"])


class PipelinePauseOverrideTests(unittest.TestCase):
    def test_pause_lm_on_audio_overrides_low_vram_default(self):
        with TemporaryDirectory() as tmp:
            logs = Path(tmp) / "logs"
            with patch.object(Pipeline, "start", return_value=None):
                env_default = {
                    k: v for k, v in os.environ.items() if k not in {"ACEMUSIC_LOW_VRAM", "ACEMUSIC_PAUSE_LM_ON_AUDIO"}
                }
                with patch.dict(os.environ, env_default, clear=True):
                    p = Pipeline({"lm": [], "dit": [], "decoder": []}, logs)
                    self.assertFalse(p.pause_lm)

                with patch.dict(os.environ, {**env_default, "ACEMUSIC_PAUSE_LM_ON_AUDIO": "1"}, clear=True):
                    p_on = Pipeline({"lm": [], "dit": [], "decoder": []}, logs)
                    self.assertTrue(p_on.pause_lm)

                with patch.dict(
                    os.environ,
                    {**env_default, "ACEMUSIC_LOW_VRAM": "1", "ACEMUSIC_PAUSE_LM_ON_AUDIO": "0"},
                    clear=True,
                ):
                    p_off = Pipeline({"lm": [], "dit": [], "decoder": []}, logs)
                    self.assertFalse(p_off.pause_lm)


class LmSleepHoldTests(unittest.TestCase):
    def test_hold_sleeps_and_wakes_with_fallback_on_failure(self):
        import importlib.util

        if not importlib.util.find_spec("torch"):
            self.skipTest("torch required")
        from acemusic.backend.pytorch.lm import AceMusicFlashLoopLM

        events = []
        lm = object.__new__(AceMusicFlashLoopLM)
        lm.holding = threading.Lock()
        lm.paused_seconds = 0.0
        lm.sleep_on_audio = True

        lm.controls.hold.set()

        class _Engine:
            def pause_generation(self, **kw):
                events.append(("pause", kw))
                return "pause"

            def sleep(self, level=1):
                events.append(("sleep", level))
                lm.controls.hold.clear()
                return "sleep"

            def wake_up(self):
                events.append(("wake_up",))
                return "wake_up"

            def resume_generation(self):
                events.append(("resume",))
                return "resume"

        lm.engine = _Engine()
        lm.call = lambda val: val

        lm.hold()
        self.assertEqual(
            events,
            [("pause", {"mode": "keep", "clear_cache": False}), ("sleep", 1), ("wake_up",), ("resume",)],
        )

        # If sleep fails, it disables sleep_on_audio cleanly and still resumes.
        events.clear()
        lm.controls.hold.set()

        def failing_sleep(level=1):
            lm.controls.hold.clear()
            raise RuntimeError("cumem unsupported")

        lm.engine.sleep = failing_sleep
        lm.hold()
        self.assertFalse(lm.sleep_on_audio)
        self.assertEqual(events, [("pause", {"mode": "keep", "clear_cache": False}), ("resume",)])


if __name__ == "__main__":
    unittest.main()
