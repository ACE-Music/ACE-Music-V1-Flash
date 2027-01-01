"""The frame filter inside the Flash audio decoder: what it takes out, what it leaves, MLX against PyTorch."""

from importlib.util import find_spec
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import numpy as np

from acemusic.backend.audio import audio_handler


def noise(frames, *, repeat=0.0, seed=1):
    """A spectrum of ``frames`` latent frames: fresh noise, and ``repeat`` times the same four hops."""
    rng = np.random.default_rng(seed)
    fresh = rng.standard_normal((2, 4 * frames, 2048, 2), dtype=np.float32)
    return fresh + repeat * np.tile(rng.standard_normal((2, 4, 2048, 2), dtype=np.float32), (1, frames, 1, 1))


def energy(x):
    """The energy of every channel, latent frame and bin."""
    return np.square(x.reshape(2, -1, 4, 2048, 2), dtype=np.float64).sum(axis=(2, 4))


class FilterTests:
    def assert_no_bin_gets_louder(self, x, filtered):
        self.assertTrue((energy(filtered) <= energy(x) * (1 + 1e-4) + 1e-30).all())

    def test_only_the_repeating_part_of_the_treble_goes(self):
        rng = np.random.default_rng(111)
        repeated = np.tile(rng.standard_normal((2, 4, 2048, 2), dtype=np.float32), (1, 24, 1, 1))
        fresh = rng.standard_normal(repeated.shape, dtype=np.float32)
        songs = np.stack([repeated, fresh], axis=1).reshape(4, 96, 2048, 2)
        filtered = self.apply(songs)
        np.testing.assert_array_equal(filtered[..., :256, :], songs[..., :256, :])
        np.testing.assert_array_equal(filtered[1::2], fresh)
        # The songs of a batch do not change each other.
        np.testing.assert_allclose(filtered[::2], self.apply(repeated), atol=1e-5)
        inner = np.s_[:, 24:-24, 512:, :]
        self.assertLess(np.linalg.norm(filtered[::2][inner]), np.linalg.norm(repeated[inner]) * 0.4)
        np.testing.assert_array_equal(self.apply(songs, 0), songs)
        np.testing.assert_array_equal(self.apply(repeated * 0.04), repeated * 0.04)  # near silence

    def test_tones_hits_and_the_other_channel_stay(self):
        rng = np.random.default_rng(119)
        x = np.zeros((2, 96, 2048, 2), dtype=np.float32)
        x[0, :, 672, 0] = 10
        x[1, 24:28, 1024:1100] = rng.standard_normal((4, 76, 2))
        np.testing.assert_array_equal(self.apply(x), x)
        x[0, :, 832:1216] = np.tile(rng.standard_normal((4, 384, 2)), (24, 1, 1))
        filtered = self.apply(x)
        np.testing.assert_array_equal(filtered[1], x[1])
        self.assertTrue(np.isfinite(filtered).all())

    def test_a_hit_in_the_repeating_part_does_not_get_louder(self):
        rng = np.random.default_rng(127)
        x = np.tile(rng.standard_normal((2, 4, 2048, 2), dtype=np.float32), (1, 24, 1, 1))
        hit = rng.standard_normal((2, 4, 2048, 2), dtype=np.float32)
        x[:, 48:52] += hit
        filtered = self.apply(x, 1)[:, 48:52]
        for start, end in ((512, 832), (832, 1216), (1216, 1664), (1664, 2048)):
            band = np.s_[:, :, start:end]
            self.assertLess(np.linalg.norm(filtered[band]), np.linalg.norm(x[:, 48:52][band]) * 0.9)
            kept = np.vdot(hit[band], filtered[band]) / np.vdot(hit[band], hit[band])
            # A bin has 8 values in a latent frame. Without the one direction that repeats, 7/8 of a hit is left.
            self.assertGreater(kept, 0.85)
            self.assertLess(kept, 1.01)

    def test_a_bin_or_channel_against_the_repeating_part_does_not_get_louder(self):
        rng = np.random.default_rng(1)
        repeated = np.tile(rng.standard_normal((2, 4, 2048, 2), dtype=np.float32), (1, 24, 1, 1))
        fresh = rng.standard_normal(repeated.shape, dtype=np.float32)
        bin_turned = repeated + 0.3 * fresh
        bin_turned[:, 48:52, 700] *= -1
        # The repeating part is loud on the left. On the right it is quiet, and turned in one frame.
        channel_turned = repeated * np.float32([4, 0.2])[:, None, None, None] + 1e-3 * fresh
        channel_turned[1, 48:52] *= -0.5
        for name, x in (("bin", bin_turned), ("channel", channel_turned)):
            with self.subTest(name):
                filtered = self.apply(x, 1)
                self.assert_no_bin_gets_louder(x, filtered)
                self.assertLess(np.linalg.norm(filtered), np.linalg.norm(x) * 0.8)

    def test_a_turned_bin_does_not_get_louder_at_a_low_strength(self):
        x = np.ones((2, 96, 2048, 2), dtype=np.float32)
        x[:, 48:52, 700] = -0.1
        filtered = self.apply(x, 0.25)
        self.assertLess(filtered[:, 48:52, 600].max(), 0.9)
        self.assert_no_bin_gets_louder(x, filtered)

    def test_a_band_with_equal_channels_does_not_get_louder(self):
        x = np.ones((2, 12, 2048, 2), dtype=np.float32)
        x[:, :, 512:536] = 8
        x[:, 4:8, 536:832] = -1
        for strength in (0.25, 1):
            with self.subTest(strength=strength):
                filtered = self.apply(x, strength)
                before, after = (energy(y)[:, 1, 512:832].sum(axis=-1) for y in (x, filtered))
                self.assertTrue((after <= before * (1 + 1e-6)).all())
                self.assert_no_bin_gets_louder(x, filtered)

    def test_a_tone_in_both_channels_does_not_make_one_louder(self):
        x = np.random.default_rng(0).standard_normal((2, 76, 2048, 2), dtype=np.float64).astype(np.float32)
        x[:, :, 263, 0] += 7
        before, after = (energy(y)[..., 256:512].sum(axis=-1) for y in (x, self.apply(x, 1)))
        self.assertTrue((after <= before * (1 + 1e-6)).all())

    def test_no_bin_gets_louder_in_mixed_spectra(self):
        for seed in range(20):
            rng = np.random.default_rng(seed)
            frames = int(rng.integers(3, 17))
            x = noise(frames, repeat=rng.uniform(0, 3), seed=seed) * np.float32(10 ** rng.uniform(-1, 1.5))
            x[rng.integers(2)] *= np.float32(10 ** rng.uniform(-2, 0))
            for _ in range(3):  # change the level or sign of a channel in one latent frame, or of a few bins
                hop, first = 4 * rng.integers(frames), rng.integers(256, 2040)
                bins = slice(None) if rng.random() < 0.5 else slice(first, first + 8)
                x[rng.integers(2), hop : hop + 4, bins] *= np.float32(rng.uniform(-1.5, 1.5))
            with self.subTest(seed=seed):
                self.assert_no_bin_gets_louder(x, self.apply(x, rng.uniform(0.05, 1)))

    def test_a_frame_needs_six_neighbours_on_each_side(self):
        """Fewer than the 16 that a chunk leaves out at each end, so chunks meet without a seam."""
        x = noise(28, repeat=1, seed=7)
        np.testing.assert_allclose(self.apply(x)[:, 32:-32], self.apply(x[:, 8:-8])[:, 24:-24], atol=1e-5)
        np.testing.assert_array_equal(self.apply(x[:, :8]), x[:, :8])


@unittest.skipUnless(find_spec("mlx"), "requires MLX")
class MlxFilterTests(FilterTests, unittest.TestCase):
    @staticmethod
    def apply(spectrum, strength=0.75):
        import mlx.core as mx

        from acemusic.backend.mlx.frame_filter import reduce_frame_texture

        return np.asarray(reduce_frame_texture(mx.array(spectrum), strength))

    def test_the_decoder_keeps_its_wide_margins_with_the_filter(self):
        """The short margins of the M4 Pro leave too few latent frames for the filter."""
        import mlx.core as mx

        from acemusic.backend.mlx.audio_decoder import AceMusicFlashAudioDecoder

        decoder = object.__new__(AceMusicFlashAudioDecoder)
        decoder.chunk, decoder.overlap, decoder.chunk_batch, decoder.samples_per_latent = 128, 32, 1, 1
        decoder.dtype, decoder.tensor = mx.float16, False
        chunks = []
        decoder._decode_chunks = lambda x, trim=0: chunks.append(trim) or mx.zeros((1, 2, x.shape[1]))
        with (
            patch.object(mx.metal, "is_available", return_value=True),
            patch.object(mx, "device_info", return_value={"device_name": "Apple M4 Pro"}),
            patch.dict("os.environ", {"MLX_CONV_WINOGRAD": "0"}),
        ):
            for strength, expected in ((0, [0, 20, 0]), (1, [0, 0, 0, 0])):
                chunks.clear()
                decoder.frame_filter = strength
                self.assertEqual(decoder.decode(mx.zeros((344, 128))).shape, (344, 2))
                self.assertEqual(chunks, expected)


@unittest.skipUnless(find_spec("torch"), "requires PyTorch")
class PyTorchFilterTests(FilterTests, unittest.TestCase):
    @staticmethod
    def apply(spectrum, strength=0.75):
        import torch

        from acemusic.backend.pytorch.frame_filter import reduce_frame_texture

        return reduce_frame_texture(torch.from_numpy(spectrum), strength).numpy()

    def test_the_decoder_filters_its_spectrum(self):
        import torch

        from acemusic.backend.pytorch.audio_decoder import AceMusicFlashAudioDecoder

        spectrum = noise(24, repeat=1)
        stereo = torch.from_numpy(spectrum).permute(0, 3, 1, 2)  # [channel, real/imaginary, hop, bin]
        decoder = object.__new__(AceMusicFlashAudioDecoder)
        decoder.chunk, decoder.samples_per_latent, decoder.half = 128, 1920, False
        decoder.model = lambda features: (stereo[:1], stereo[1:])
        decoder._istft = lambda bins, length: torch.view_as_real(bins)
        for strength in (0, 0.75):
            decoder.frame_filter = strength
            bins = decoder._decode_chunk(torch.zeros(24, 128)).transpose(0, 1)  # [channel, bin, hop, parts]
            np.testing.assert_array_equal(bins[:, :2048].transpose(1, 2).numpy(), self.apply(spectrum, strength))


@unittest.skipUnless(find_spec("mlx") and find_spec("torch"), "requires MLX and PyTorch")
class ParityTests(unittest.TestCase):
    def test_mlx_and_pytorch_agree(self):
        for repeat in (0.5, 1, 3):
            x = noise(32, repeat=repeat) * np.linspace(0.02, 1, 128, dtype=np.float32)[:, None, None]
            for strength in (0.4, 1):
                with self.subTest(repeat=repeat, strength=strength):
                    mlx, torch = MlxFilterTests.apply(x, strength), PyTorchFilterTests.apply(x, strength)
                    self.assertGreater(np.abs(torch - x).max(), 0.1)
                    np.testing.assert_allclose(mlx, torch, atol=2e-5)


class HandlerTests(unittest.TestCase):
    def test_each_request_sets_its_own_strength(self):
        """A song without the filter must not get the strength of the song before it."""
        given = []
        dit = SimpleNamespace(generate=lambda: None, prepare_condition=lambda: None)
        decoder = SimpleNamespace(decode=lambda latent, *, start_sample: np.zeros((1, 2), dtype=np.float32))

        def handler(**options):
            return audio_handler(dit, decoder, backend="fixture", to_array=np.asarray, to_numpy=np.asarray, **options)

        with TemporaryDirectory() as folder:
            np.save(f"{folder}/latent.npy", np.zeros((1, 128), dtype=np.float32))
            request = {"latent": f"{folder}/latent.npy", "out": f"{folder}/pcm.npy"}
            handle = handler(set_frame_filter=given.append)
            handle({**request, "frame_filter": 0.5})
            handle(request)
            self.assertEqual(given, [0.5, 0.0])
            with self.assertRaisesRegex(ValueError, "no frame filter"):
                handler()({**request, "frame_filter": 0.5})


if __name__ == "__main__":
    unittest.main()
