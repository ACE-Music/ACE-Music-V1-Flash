import sys
import unittest
from types import SimpleNamespace
from unittest import mock

import numpy as np

from acemusic import lyrics_align


class LyricsAlignTests(unittest.TestCase):
    def test_graceful_degradation_when_optional_deps_missing(self):
        audio = np.zeros((4800, 2), dtype=np.float32)
        with mock.patch("importlib.util.find_spec", return_value=None):
            ok, missing = lyrics_align.alignment_dependencies()
            self.assertFalse(ok)
            self.assertEqual(missing, ["torch", "torchaudio", "pypinyin"])
            with self.assertRaises(RuntimeError) as ctx:
                lyrics_align.align_lyrics_from_audio(audio, "hello world")
            self.assertIn("torchaudio", str(ctx.exception))
            self.assertIn("pypinyin", str(ctx.exception))

    def test_fmt_lrc_time_and_tokenization(self):
        self.assertEqual(lyrics_align._fmt_lrc_time(-1.0), "[00:00.00]")
        self.assertEqual(lyrics_align._fmt_lrc_time(65.25), "[01:05.25]")
        labels = set("abcdefghijklmnopqrstuvwxyz'")
        fake_pinyin = lambda text, style=None: ["ni", "hao"]
        tokens = lyrics_align._text_to_mms_tokens("[00:01.00] 你好 world!", labels, fake_pinyin, "NORMAL")
        self.assertEqual(tokens, ["ni", "hao", "world"])

    def test_align_lyrics_from_audio_with_mocked_pipeline(self):
        audio = np.ones((16000, 2), dtype=np.float32) * 0.25

        class FakeTensor:
            def __init__(self, shape):
                self.shape = shape

            def unsqueeze(self, _dim):
                return self

            def abs(self):
                return self

            def max(self):
                return 1.0

            def __truediv__(self, _other):
                return self

            def to(self, _device):
                return self

            def cpu(self):
                return self

            def __getitem__(self, _key):
                return self

        fake_torch = SimpleNamespace(
            float32="float32",
            device=lambda name: SimpleNamespace(type=name),
            cuda=SimpleNamespace(is_available=lambda: False, empty_cache=lambda: None),
            from_numpy=lambda arr: FakeTensor((1, arr.shape[0])),
            inference_mode=lambda: mock.MagicMock(__enter__=lambda s: None, __exit__=lambda s, *a: None),
            log_softmax=lambda x, dim=-1: x,
            cat=lambda xs, dim=1: FakeTensor((1, 100)),
        )

        class FakeModel:
            def eval(self):
                return self

            def to(self, _d):
                return self

            def __call__(self, wav):
                return FakeTensor((1, 100, 29)), None

        fake_bundle = SimpleNamespace(
            sample_rate=16000,
            get_model=lambda with_star=False: FakeModel(),
            get_tokenizer=lambda: (lambda words: [[1] for _ in words]),
            get_aligner=lambda: (lambda _em, words: [[SimpleNamespace(start=i * 25)] for i in range(len(words))]),
            get_labels=lambda: list("abcdefghijklmnopqrstuvwxyz'"),
        )
        fake_torchaudio = SimpleNamespace(
            pipelines=SimpleNamespace(MMS_FA=fake_bundle),
            functional=SimpleNamespace(
                resample=lambda w, s, t: w,
                highpass_biquad=lambda w, sr, cutoff_freq=150.0: w,
            ),
        )
        fake_pypinyin = SimpleNamespace(Style=SimpleNamespace(NORMAL="normal"), lazy_pinyin=lambda p, style=None: ["ni", "hao"])

        lyrics_align._BUNDLE_CACHE.clear()
        with mock.patch("importlib.util.find_spec", return_value=object()), mock.patch.dict(
            sys.modules, {"torch": fake_torch, "torchaudio": fake_torchaudio, "pypinyin": fake_pypinyin}
        ):
            lrc = lyrics_align.align_lyrics_from_audio(audio, "[Verse]\nhello\n你好", sample_rate=16000)

        lines = lrc.strip().splitlines()
        self.assertEqual(len(lines), 3)
        self.assertTrue(lines[0].endswith("[Verse]"))
        self.assertTrue(lines[1].endswith("hello"))
        self.assertTrue(lines[2].endswith("你好"))


if __name__ == "__main__":
    unittest.main()
