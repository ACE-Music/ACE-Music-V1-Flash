"""The inverse STFT of the Flash audio decoder gives back the sound an STFT was made from, on MLX and PyTorch."""

from importlib.util import find_spec
import unittest

import numpy as np

FFT, HOP = 4096, 480
LATENT = 4 * HOP  # samples per latent frame, which has four spectrum frames
WINDOW = 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(FFT) / FFT)


def metal():
    if not find_spec("mlx"):
        return False
    import mlx.core as mx

    return mx.metal.is_available()


def stft(audio):
    """Centred STFT of [channels, samples] with all 2049 bins: [channels, samples / HOP, bins]."""
    padded = np.pad(audio, [(0, 0), (FFT // 2, FFT // 2)])
    starts = np.arange(audio.shape[1] // HOP) * HOP
    return np.fft.rfft(padded[:, starts[:, None] + np.arange(FFT)] * WINDOW)


class IstftTests:
    def test_the_sound_comes_back(self):
        """Every sample, also at both ends, where fewer frames overlap."""
        rng = np.random.default_rng(127)
        for latents in (1, 2, 6):
            samples = latents * LATENT
            time = np.arange(samples) / 48_000
            edges = np.zeros((2, samples))
            edges[0, 0] = edges[1, -1] = 1
            sounds = {
                "noise": rng.standard_normal((2, samples)),
                "tones": np.sin(2 * np.pi * np.array([[110], [15_000]]) * time),
                "first and last sample": edges,
            }
            for name, audio in sounds.items():
                with self.subTest(sound=name, latents=latents):
                    result = self.istft(stft(audio).astype(np.complex64), samples)
                    np.testing.assert_allclose(result, audio, rtol=0, atol=3e-5 * np.abs(audio).max())

    def test_the_overlapping_windows_are_divided_out(self):
        """Frames that hold the window itself add up to its squares, so every sample is 1."""
        for latents in (1, 2, 6):
            with self.subTest(latents=latents):
                spectrum = np.broadcast_to(np.fft.rfft(WINDOW), (2, 4 * latents, FFT // 2 + 1))
                result = self.istft(spectrum.astype(np.complex64), latents * LATENT)
                np.testing.assert_allclose(result, np.ones((2, latents * LATENT)), rtol=0, atol=1e-5)


@unittest.skipUnless(metal(), "requires MLX with Metal")
class MlxIstftTests(IstftTests, unittest.TestCase):
    @staticmethod
    def istft(spectrum, samples):
        import mlx.core as mx

        from acemusic.backend.mlx.istft import FFT_SIZE, overlap_add

        frames = mx.fft.irfft(mx.array(spectrum), n=FFT_SIZE, stream=mx.gpu)
        return np.asarray(overlap_add(frames, samples))


@unittest.skipUnless(find_spec("torch"), "requires PyTorch")
class PyTorchIstftTests(IstftTests, unittest.TestCase):
    @staticmethod
    def istft(spectrum, samples):
        import torch

        from acemusic.backend.pytorch.audio_decoder_model import istft_center_true

        bins = torch.from_numpy(spectrum).transpose(1, 2)
        return istft_center_true(bins, FFT, HOP, FFT, torch.hann_window(FFT), samples).numpy()


if __name__ == "__main__":
    unittest.main()
