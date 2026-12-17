"""Unit tests for audio worker in-process GPU latent caching and shared-memory window IPC."""

from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import numpy as np

from acemusic.backend.audio import audio_handler
from acemusic.pipeline import _ShmSlots


class AudioCacheAndShmTests(unittest.TestCase):
    def test_in_process_latent_cache_and_shm_ipc_roundtrip(self):
        latents_seen = []
        expected_latent = np.arange(24, dtype=np.float32).reshape(2, 12)
        expected_pcm = np.arange(16, dtype=np.float32).reshape(8, 2)

        class _FakeDit:
            def generate(self, tokens, condition, reference, **kwargs):
                return expected_latent.copy(), {"frames": 2, "steps": 1, "seconds": 0.01}

        class _FakeDecoder:
            def iter_pcm(self, latent, *, start_sample=0):
                latents_seen.append(("iter", latent))
                yield expected_pcm[:4].copy()

            def decode(self, latent, *, start_sample=0):
                latents_seen.append(("decode", latent))
                return expected_pcm.copy()

        handle = audio_handler(
            _FakeDit(),
            _FakeDecoder(),
            backend="pytorch",
            to_array=lambda arr: arr,
            to_numpy=lambda arr: np.asarray(arr),
        )

        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            slots = _ShmSlots(overlap_bytes=4096, latent_bytes=4096, pcm_bytes=4096)
            try:
                ref = np.zeros((1, 12), dtype=np.float32)
                ref_shm = slots.write(slots.overlap, ref)
                latent_path = str(root / "window.npy")
                pcm_path = str(root / "decoded.npy")

                dit_reply = handle(
                    {
                        "music_tokens": [1, 2],
                        "condition": {"caption": "x"},
                        "seed": 42,
                        "redo": 0,
                        "out": latent_path,
                        "reference": str(root / "overlap.npy"),
                        "reference_shm": ref_shm,
                        "out_shm": {"name": slots.latent.name, "max_bytes": slots.latent.size},
                        "persist_out": False,
                    }
                )
                self.assertFalse(Path(latent_path).exists())
                got_latent = slots.read(slots.latent, dit_reply)
                np.testing.assert_array_equal(got_latent, expected_latent)

                # first_piece and full decode both hit in-process latent cache (no disk read).
                first_reply = handle(
                    {
                        "latent": latent_path,
                        "seed": 42,
                        "out": pcm_path,
                        "first_piece": True,
                        "out_shm": {"name": slots.pcm.name, "max_bytes": slots.pcm.size},
                        "persist_out": False,
                    }
                )
                np.testing.assert_array_equal(slots.read(slots.pcm, first_reply), expected_pcm[:4])

                full_reply = handle(
                    {
                        "latent": latent_path,
                        "seed": 42,
                        "out": pcm_path,
                        "pcm_start": 0,
                        "out_shm": {"name": slots.pcm.name, "max_bytes": slots.pcm.size},
                        "persist_out": False,
                    }
                )
                self.assertFalse(Path(pcm_path).exists())
                np.testing.assert_array_equal(slots.read(slots.pcm, full_reply), expected_pcm)
                self.assertEqual([kind for kind, _ in latents_seen], ["iter", "decode"])
            finally:
                slots.close()


if __name__ == "__main__":
    unittest.main()
