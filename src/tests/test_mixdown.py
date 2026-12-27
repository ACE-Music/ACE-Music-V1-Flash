"""Studio mixdown through the model executor, with local PCM and encoded stems."""

import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import soundfile as sf

from acemusic import stems
from acemusic.engine import Executor


class MixdownTest(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.engine = object.__new__(Executor)
        self.engine.root = self.root
        self.song = self.root / "song"
        self.song.mkdir()
        self.target = self.root / "version"
        self.target.mkdir()
        self.result = self.target / "audio.f32"
        self.rng = np.random.default_rng(42)

    def mix(self, tracks, length):
        return self.engine.media("mixdown", {"id": "song", "target": "version", "samples": length, "tracks": tracks})

    def check_mix(self, tracks, length):
        # Reference the previous whole-track implementation, including float32 rounding.
        expected = np.zeros((length, 2), dtype=np.float32)
        for part in tracks:
            audio = self.engine.track_audio(self.song, part["source"], length)
            expected += audio * np.float32(part["volume"])
        peak = round(float(np.abs(expected).max()), 4) if length else 0.0
        self.assertEqual(self.mix(tracks, length), {"samples": length, "peak": peak})
        self.assertEqual(self.result.read_bytes(), expected.astype("<f4").tobytes())

    def test_original_mix_and_scaled_opus_in_request_order(self):
        n = 48000 * 5 + 37
        pcm = self.rng.uniform(-1.5, 1.5, (n, 2)).astype("<f4")
        pcm.tofile(self.song / "audio.f32")
        _, scale = stems.write({"first": pcm, "second": pcm[::-1]}, self.song)
        self.check_mix([
            {"source": {"file": "song/first.opus", "scale": scale}, "volume": 0.37},
            {"source": {"song": True}, "volume": 2},
            {"source": {"file": "song/second.opus", "scale": scale}, "volume": 1.2},
        ], n)
