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


class SingingTest(unittest.TestCase):
    def setUp(self):
        try:
            import pypinyin  # noqa: F401
        except ImportError:
            self.skipTest("pypinyin is not installed")
        from acemusic import singing

        self.singing = singing

    def test_lyrics_become_known_tokens(self):
        lines = self.singing.syllables("[Verse]\n不要说谁的错\nWoah-oh-oh\n(和声)\n女儿")
        tokens = [token for line in lines for _, token in line]
        self.assertEqual(tokens[:2], ["zh_bu4", "zh_yao4"])  # 不 bu2 is not in the phone set
        self.assertIn("zh_shei2", tokens)
        self.assertEqual(tokens[6:9], ["en_W-OW1", "en_OW1", "en_OW1"])
        self.assertEqual(tokens[-2], "zh_nu:3")
        self.assertEqual(len(lines), 3)

    def test_other_english_words_are_named(self):
        with self.assertRaisesRegex(ValueError, "hello, world"):
            self.singing.syllables("hello world 你好")

    def notes(self, *words):
        out, t = [], 0.0
        for index, count in enumerate(words, 1):
            for _ in range(count):
                out.append({"pitch": 60, "start": t, "end": t + 0.4, "word_index": index})
                t += 0.4
        return out

    def test_syllables_land_on_words(self):
        lines = [[("一", "zh_yi1"), ("二", "zh_er4")]]
        placed = self.singing.align(self.notes(1, 2), lines)
        self.assertEqual([(p[3], p[4]) for p in placed], [("zh_yi1", 2), ("zh_er4", 2), ("zh_er4", 3)])
        # More syllables than words: the longest note is split so every syllable is sung.
        three = [[("一", "zh_yi1"), ("二", "zh_er4"), ("三", "zh_san1")]]
        placed = self.singing.align(self.notes(2), three)
        self.assertEqual([p[3] for p in placed], ["zh_yi1", "zh_er4", "zh_san1"])
        # Fewer: the extra word holds the previous syllable.
        placed = self.singing.align(self.notes(1, 1, 1), lines)
        self.assertEqual([p[4] for p in placed], [2, 2, 3])

    def test_segments_cover_the_song_timeline(self):
        lines = [[("一", "zh_yi1"), ("二", "zh_er4")]]
        notes = self.notes(1, 1) + [{"pitch": 62, "start": 20.0, "end": 20.5, "word_index": 3}]
        placed = self.singing.align(notes, [[("一", "zh_yi1"), ("二", "zh_er4"), ("三", "zh_san1")]])
        segments = self.singing.segments(placed, 30.0)
        self.assertEqual(len(segments), 2)
        for segment in segments:
            durations = [float(d) for d in segment["duration"].split()]
            self.assertEqual(len(durations), len(segment["phoneme"].split()))
            self.assertAlmostEqual(sum(durations), (segment["time"][1] - segment["time"][0]) / 1000, places=2)
            self.assertTrue(all(d >= 0.02 for d in durations))
        self.assertEqual(segments[0]["phoneme"].split()[0], "<SP>")
        self.assertLess(segments[0]["time"][1], segments[1]["time"][0] + 1)

    def test_short_notes_are_folded_into_neighbours(self):
        tokens, pitches, types, durations = self.singing._settle(
            ["<SP>", "zh_a1", "zh_a1", "zh_b1"], [0, 60, 62, 64], [1, 2, 3, 2], [0.1, 0.01, 0.3, 0.2]
        )
        self.assertEqual(tokens, ["<SP>", "zh_a1", "zh_b1"])
        self.assertAlmostEqual(sum(durations), 0.61)
        self.assertTrue(all(d >= 0.04 for d in durations))

    def test_reference_is_a_sung_segment_starting_at_zero(self):
        lines = [[("一", "zh_yi1"), ("二", "zh_er4")]]
        notes = [{"pitch": 60, "start": 10 + i * 0.5, "end": 10.4 + i * 0.5, "word_index": i + 1} for i in range(16)]
        segments = self.singing.segments(self.singing.align(notes, lines), 40.0)
        prompt, start, end = self.singing.reference(segments)
        self.assertEqual(prompt["time"][0], 0)
        self.assertAlmostEqual(prompt["time"][1] / 1000, end - start, places=2)
        self.assertGreater(start, 9)
