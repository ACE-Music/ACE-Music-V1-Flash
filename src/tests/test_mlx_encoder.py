"""Numerical checks for the MLX side of the audio encoder, without weights."""

import unittest

import numpy as np

try:
    import mlx.core as mx
except ImportError as exc:
    raise unittest.SkipTest(f"MLX runtime required: {exc}") from exc

from acemusic.backend.mlx.spectral import istft, stft


class SpectralTests(unittest.TestCase):
    def setUp(self):
        self.audio = np.random.default_rng(1).normal(size=(2, 9600)).astype(np.float32)

    def test_the_stft_matches_numpy(self):
        for reflect, mode in ((False, "constant"), (True, "reflect")):
            padded = np.pad(self.audio, [(0, 0), (512, 512)], mode=mode)
            window = np.hanning(1025)[:-1]
            expected = np.fft.rfft(padded[:, 3 * 120 : 3 * 120 + 1024] * window)
            actual = np.asarray(stft(mx.array(self.audio), 1024, 120, reflect=reflect))
            self.assertEqual(actual.shape, (2, 81, 513))
            np.testing.assert_allclose(actual[:, 3], expected, atol=1e-3)

    def test_the_inverse_returns_the_audio_and_ignores_an_impossible_edge(self):
        spectrum = stft(mx.array(self.audio), 1024, 120)
        np.testing.assert_allclose(np.asarray(istft(spectrum, 1024, 120, 9600)), self.audio, atol=1e-5)
        edge = np.zeros(spectrum.shape, np.complex64)
        edge[..., 0] = edge[..., -1] = 5j
        same = istft(spectrum + mx.array(edge), 1024, 120, 9600)
        np.testing.assert_allclose(np.asarray(same), self.audio, atol=1e-5)


if __name__ == "__main__":
    unittest.main()
