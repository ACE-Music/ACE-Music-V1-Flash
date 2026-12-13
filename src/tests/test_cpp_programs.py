"""Resolve the C++ worker pair without loading models or using a developer's checkout."""

from argparse import ArgumentParser
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from acemusic.backend import add_model_arguments, worker_commands
from acemusic.backend.cpp import engine


class CppPrograms(unittest.TestCase):
    def test_selects_a_complete_pair_and_respects_explicit_directory(self):
        with TemporaryDirectory() as temporary:
            root = Path(temporary).resolve()
            source = root / "repo" / "src" / "cpp" / "build"
            installed = root / "data" / "cpp"
            source.mkdir(parents=True)
            installed.mkdir(parents=True)
            for program in (engine.LM_PROGRAM, engine.AUDIO_PROGRAM):
                (installed / program).touch()
            (source / engine.LM_PROGRAM).touch()

            with (
                patch.object(engine, "REPOSITORY", root / "repo"),
                patch.object(engine, "DATA", root / "data"),
                patch.dict(os.environ, {"ACEMUSIC_CPP_DIR": ""}),
            ):
                self.assertEqual(engine.program_directory(), installed)
                (source / engine.AUDIO_PROGRAM).touch()
                self.assertEqual(engine.program_directory(), source)
                os.environ["ACEMUSIC_CPP_DIR"] = str(installed)
                self.assertEqual(engine.program_directory(), installed)
                (installed / engine.LM_PROGRAM).unlink()
                with self.assertRaisesRegex(FileNotFoundError, "ACEMUSIC_CPP_DIR"):
                    engine.program_directory()

    def test_cpp_lm_device_requires_explicit_cpp_configuration(self):
        with TemporaryDirectory() as temporary:
            models = Path(temporary)
            (models / "lm").mkdir()
            (models / "lm" / "config.json").write_text("{}")
            (models / "gguf").mkdir()
            for name in ("lm.gguf", "dit.gguf", "decoder.gguf"):
                (models / "gguf" / name).touch()

            parser = ArgumentParser()
            add_model_arguments(parser)
            flags = ["--models", str(models), "--backend", "cpp", "--lm-device", "cuda"]
            with patch.dict(os.environ, {"ACEMUSIC_CPP_LM_DEVICE": ""}):
                default_workers = worker_commands(parser.parse_args(flags))
                self.assertNotIn("--device", default_workers["lm"])

                os.environ["ACEMUSIC_CPP_LM_DEVICE"] = "HTP0"
                explicit_workers = worker_commands(parser.parse_args(flags))
                device_index = explicit_workers["lm"].index("--device")
                self.assertEqual(explicit_workers["lm"][device_index + 1], "HTP0")
                self.assertEqual(
                    explicit_workers["lm"][:device_index] + explicit_workers["lm"][device_index + 2 :],
                    default_workers["lm"],
                )
                self.assertEqual(explicit_workers["audio"], default_workers["audio"])
