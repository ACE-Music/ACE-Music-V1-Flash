"""Offline line timing does not need model weights for these checks."""

import unittest
from types import SimpleNamespace

import numpy as np

from acemusic.lyrics_attention import (
    character_lrc,
    character_prompt,
    character_rows,
    chinese_only,
    lyric_spans,
    monotone_peaks,
    onsets,
    stamp,
)


class LyricsAttentionTests(unittest.TestCase):
    def test_intro_gap_outro(self):
        weights = np.zeros((150, 2))
        weights[25:55, 0] = 0.1
        weights[100:125, 1] = 0.1
        self.assertEqual(onsets(weights, leading_edge=True), [1, 4])
        np.testing.assert_allclose(onsets(weights), [1.58, 4.48], atol=0.021)

    def test_missing_line(self):
        weights = np.zeros((100, 3))
        weights[:30, 0] = weights[70:, 2] = 0.25
        with self.assertRaisesRegex(ValueError, "line 2"):
            onsets(weights)

    def test_repeat(self):
        prompt = "春天\n# Lyric\n[Verse]\n春天\n[Chorus]\n春天\n<|im_end|>"
        prefix = list(range(len(prompt)))
        encoded = SimpleNamespace(ids=prefix, offsets=[(i, i + 1) for i in prefix])
        tokenizer = SimpleNamespace(
            decode=lambda *a, **kw: prompt,
            backend_tokenizer=SimpleNamespace(encode=lambda *a, **kw: encoded),
        )
        spans = lyric_spans(tokenizer, prefix)
        self.assertEqual([line for line, _, _ in spans], ["春天", "春天"])
        self.assertEqual([start for _, start, _ in spans], [prompt.index("春天", 1), prompt.rindex("春天")])


class CharacterTimingTests(unittest.TestCase):
    def test_merged_token_and_punctuation(self):
        # Test splitting a two-Han token without splitting a rare character's bytes.
        tokenizer = SimpleNamespace(
            decode=lambda ids: {10: "春天，", 11: "你好"}[ids[0]],
            encode=lambda ch, **kw: {"春": [1], "天": [2, 3], "，": [6], "你": [4], "好": [5]}[ch],
        )
        prefix, targets, lengths = character_prompt(tokenizer, [99, 10, 8, 11, 8], [("春天，", 1, 2), ("你好", 3, 4)])
        self.assertEqual(prefix, [99, 1, 2, 3, 6, 8, 4, 5, 8])
        self.assertEqual(targets, [("春", 2, 4), ("天，", 6, 7), ("你", 7, 8), ("好", 8, 9)])
        self.assertEqual(lengths, [2, 2])

    def test_missing_repeated_chorus(self):
        weights = np.zeros((100, 4))
        weights[20, [0, 2]] = weights[40, [1, 3]] = 0.5
        rows, omitted, inferred = character_rows(weights, [(c, 0, 1) for c in "你好你好"], [2, 2])
        self.assertEqual(omitted, [2])
        self.assertFalse(inferred)
        self.assertEqual(list(character_lrc(rows, True)), ["[00:00.84]<00:00.84>你<00:01.64>好"])

        self.assertEqual(list(character_lrc(rows, False)), ["[00:00.84]你好"])

    def test_mixed_lyrics_use_line_timing(self):
        self.assertTrue(chinese_only([("你好，春天！", 1, 4)]))
        self.assertFalse(chinese_only([("你好 world", 1, 4)]))
        self.assertFalse(chinese_only([("...", 1, 2)]))

    def test_estimation_is_local_and_reported(self):
        weights = np.zeros((100, 6))
        weights[[2, 10, 30, 98], [0, 2, 3, 5]] = 0.4
        rows, omitted, inferred = character_rows(weights, [(c, 0, 1) for c in "一二三四五六"], [3, 3])
        self.assertEqual(omitted, [2])
        self.assertEqual(inferred, [(1, 2)])
        self.assertEqual(rows[0][1][1], ("二", 0.28))

    def test_global_path_beats_greedy_peaks(self):
        weights = np.zeros((40, 3))
        weights[[3, 14, 26], [0, 1, 2]] = 0.5
        weights[36, 0] = 0.8
        self.assertEqual(monotone_peaks(weights).tolist(), [3, 14, 26])
        self.assertEqual(stamp(119.999), "02:00.00")
