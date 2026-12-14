"""Playback ranges of a finished song, as the page reads them."""

import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock, Thread
from unittest.mock import patch

import numpy as np

from acemusic import audio_output
from acemusic.engine import Executor


def executor(root):
    """An executor with no models: only what the media operations use."""
    executor = Executor.__new__(Executor)
    executor.root = Path(root)
    executor.whole_song = False
    executor.media_lock, executor.gain_lock, executor.gains = Lock(), Lock(), {}
    return executor


class PlaybackRanges(unittest.TestCase):
    def test_ranges_measure_the_song_once_and_do_not_wait_for_the_media_lock(self):
        with TemporaryDirectory() as root:
            media = executor(root)
            folder = Path(root) / "song"
            folder.mkdir()
            audio = (np.random.default_rng(0).standard_normal((4 * 48000, 2)) * 0.1).astype("<f4")
            audio.tofile(folder / "audio.f32")
            measured = []
            real = audio_output.track_gain

            def counted(samples):
                measured.append(len(samples))
                return real(samples)

            def read(start):
                media.handle(
                    "pcm",
                    {
                        "id": "song",
                        "samples": len(audio),
                        "start": start,
                        "end": start + 48000,
                        "track": True,
                        "file": f"range-{start}.f32",
                    },
                )

            with patch.object(audio_output, "track_gain", counted):
                # A transcription or an export holds the lock for as long as it runs.
                with media.media_lock:
                    for start in (0, 48000, 96000):
                        reader = Thread(target=read, args=(start,))
                        reader.start()
                        reader.join(10)
                        self.assertFalse(reader.is_alive(), "a playback range waited for the media lock")
            self.assertEqual(measured, [len(audio)])
            range_file = np.fromfile(folder / "range-48000.f32", dtype="<f4").reshape(-1, 2)
            expected = audio_output.processed_range(audio, 48000, 96000, real(audio))
            np.testing.assert_array_equal(range_file, expected)


if __name__ == "__main__":
    unittest.main()
