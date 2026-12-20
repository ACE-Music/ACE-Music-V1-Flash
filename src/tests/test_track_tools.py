"""Track tools without models: MIDI files, windows, voice references and levels."""
import unittest

import numpy as np

from acemusic import midi, stems
from acemusic.backend import audiocpp


class MidiTest(unittest.TestCase):
    def test_written_parts_read_back_in_seconds(self):
        parts = [
            {"name": "Singing", "program": 0, "drums": False, "notes": [[0.5, 1.0, 60, 90], [1.25, 2.0, 64, 100]]},
            {"name": "Drums", "program": 0, "drums": True, "notes": [[0.0, 0.1, 36, 120]]},
        ]
        result = midi.read(midi.write(parts))
        self.assertEqual([p["name"] for p in result["parts"]], ["Singing", "Drums"])
        self.assertTrue(result["parts"][1]["drums"])
        for want, got in zip(parts[0]["notes"], result["parts"][0]["notes"]):
            self.assertAlmostEqual(want[0], got[0], places=2)
            self.assertAlmostEqual(want[1], got[1], places=2)
            self.assertEqual(want[2:], got[2:])
        self.assertAlmostEqual(result["duration"], 2.0, places=2)

    def test_tempo_changes_move_later_notes(self):
        # One quarter at 120 BPM (0.5 s), then a tempo change to 60 BPM: the next quarter lasts 1 s.
        track = bytes([0, 0xFF, 0x51, 3, 0x07, 0xA1, 0x20, 0, 0x90, 60, 100])
        track += bytes([0x83, 0x60, 0x80, 60, 0, 0, 0xFF, 0x51, 3, 0x0F, 0x42, 0x40])
        track += bytes([0, 0x90, 62, 100, 0x83, 0x60, 0x80, 62, 0, 0, 0xFF, 0x2F, 0])
        data = b"MThd" + (6).to_bytes(4, "big") + bytes([0, 0, 0, 1, 1, 0xE0])
        data += b"MTrk" + len(track).to_bytes(4, "big") + track
        notes = midi.read(data)["parts"][0]["notes"]
        self.assertEqual(notes, [[0.0, 0.5, 60, 100], [0.5, 1.5, 62, 100]])

    def test_rejects_other_files(self):
        with self.assertRaises(ValueError):
            midi.read(b"RIFF....WAVE")

    def test_windows_are_merged_with_their_offsets(self):
        first = {"parts": [{"name": "Singing", "program": 0, "drums": False, "notes": [[1.0, 2.0, 60, 100]]}]}
        second = {"parts": [{"name": "Singing", "program": 0, "drums": False, "notes": [[0.5, 1.0, 62, 100]]}]}
        merged = midi.merge([(0.0, first), (150.0, second)])
        self.assertEqual(merged["parts"][0]["notes"], [[1.0, 2.0, 60, 100], [150.5, 151.0, 62, 100]])


class WindowTest(unittest.TestCase):
    def test_cuts_fall_in_quiet_moments_within_the_limit(self):
        rate = 1000
        pcm = np.full((rate * 400, 2), 0.5, dtype="float32")
        pcm[rate * 145 : rate * 146] = 0
        cuts = audiocpp.windows(pcm, 150, rate)
        self.assertEqual(cuts[0], 0)
        self.assertEqual(cuts[-1], len(pcm))
        self.assertTrue(rate * 145 <= cuts[1] < rate * 146)
        self.assertTrue(all(b - a <= 150 * rate for a, b in zip(cuts, cuts[1:])))

    def test_short_tracks_are_one_window(self):
        self.assertEqual(audiocpp.windows(np.zeros((100, 2), "float32"), 150, 10), [0, 100])


class ReferenceTest(unittest.TestCase):
    def test_takes_the_loudest_stretch(self):
        rate = 1000
        pcm = np.zeros((rate * 120, 2), dtype="float32")
        pcm[rate * 70 : rate * 100] = 0.3
        chosen = stems.reference(pcm, 30, rate)
        self.assertEqual(len(chosen), rate * 30)
        self.assertGreater(float(np.abs(chosen).mean()), 0.25)

    def test_short_references_stay_whole(self):
        pcm = np.ones((500, 2), dtype="float32")
        self.assertEqual(len(stems.reference(pcm, 30, 100)), 500)


class LevelTest(unittest.TestCase):
    def test_converted_vocal_sits_where_the_original_did(self):
        rate = 1000
        t = np.arange(rate * 10) / rate
        source = np.repeat((0.4 * np.sin(2 * np.pi * 5 * t))[:, None], 2, axis=1).astype("float32")
        voice = source * 0.5
        matched = stems.match_level(voice, source, rate)
        self.assertAlmostEqual(float(np.sqrt(np.mean(matched**2))), float(np.sqrt(np.mean(source**2))), places=3)

    def test_gain_is_bounded(self):
        rate = 1000
        source = np.full((rate * 2, 2), 0.5, dtype="float32")
        quiet = source * 0.001
        self.assertAlmostEqual(float(np.abs(stems.match_level(quiet, source, rate)).max()), 0.002, places=5)


if __name__ == "__main__":
    unittest.main()
