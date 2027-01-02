"""Resolve the C++ worker pair without loading models or using a developer's checkout."""

from io import StringIO
import json
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from acemusic.backend.audio import serve_requests
from acemusic.backend.cpp import engine
from acemusic.backend.cpp.lm import AceMusicFlashLoopLM
from acemusic.backend.cpp.worker import Audio
from acemusic.host.failure import FOLLOWS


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


@unittest.skipIf(os.name == "nt", "the stand-in programs are scripts")
class EndedPrograms(unittest.TestCase):
    """A program that the system ended, for example because memory ran out."""

    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        for name in (engine.LM_PROGRAM, engine.AUDIO_PROGRAM):
            path = Path(temporary.name) / name
            path.write_text(
                f"#!{sys.executable}\n"
                "import os, sys\n"
                "print('ready CPU', flush=True)\n"
                "for line in sys.stdin:\n"
                "    if line.startswith(('condition', 'sample')): os.kill(os.getpid(), 9)\n"
                "    if line.startswith('tokenize'): sys.stdin.readline(); print('ok 1 7', flush=True)\n"
            )
            path.chmod(0o755)
        change = patch.dict(os.environ, {"ACEMUSIC_CPP_DIR": temporary.name})
        change.start()
        self.addCleanup(change.stop)

    def program(self, name):
        program = engine.Program([name])
        self.addCleanup(program.close)
        return program

    def test_the_audio_worker_ends_with_its_program_so_that_the_next_song_starts_both(self):
        program, vocab = self.program(engine.AUDIO_PROGRAM), self.program(engine.LM_PROGRAM)
        with TemporaryDirectory() as folder:
            audio = Audio(program, engine.Tokenizer(vocab), folder)

            def handle(request):
                return audio.prepare_condition(dict(caption="folk", lyrics="", duration_seconds=10))

            handle.dead = lambda: program.dead or vocab.dead
            output = StringIO()
            request = json.dumps(dict(prepare_condition={})) + "\n"
            with patch("sys.stdin", StringIO(request * 2)), self.assertRaises(SystemExit) as end:
                serve_requests(output, {"ready": "audio", "backend": "cpp"}, handle)
        self.assertEqual(end.exception.code, 1)
        # No answer, and nothing of the second request, which is for the next worker.
        self.assertEqual([list(json.loads(line))[-1] for line in output.getvalue().splitlines()], ["backend"])

    def test_the_language_model_says_that_its_program_has_ended(self):
        model = AceMusicFlashLoopLM.__new__(AceMusicFlashLoopLM)
        model.program = self.program(engine.LM_PROGRAM)
        self.assertIs(model.dead, False)
        with self.assertRaisesRegex(RuntimeError, f"{engine.LM_PROGRAM} ended") as error:
            model.program.ask("sample")
        self.assertRegex(str(error.exception), FOLLOWS)  # the reason is in the log
        self.assertIs(model.dead, True)
