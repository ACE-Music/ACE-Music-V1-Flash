import io
import os
import tempfile
import unittest
from pathlib import Path

import numpy as np

from acemusic.studio.audio_patch import patch_audio_to_file, read_wav_f32, write_wav_i16_atomic


class AudioPatchTest(unittest.TestCase):
    def test_patch_replaces_target_span_and_preserves_head_tail(self) -> None:
        sr = 16000
        dur = 3.0
        t = np.linspace(0.0, dur, int(sr * dur), endpoint=False, dtype=np.float32)
        dst = np.stack([np.full_like(t, 0.2), np.full_like(t, 0.2)], axis=1)
        src = np.stack([np.full_like(t, -0.5), np.full_like(t, -0.5)], axis=1)

        with tempfile.TemporaryDirectory() as tmp:
            tmp_dir = Path(tmp)
            dst_wav = tmp_dir / "dst.wav"
            src_wav = tmp_dir / "src.wav"
            out_wav = tmp_dir / "out.wav"
            write_wav_i16_atomic(dst_wav, dst, sr)
            write_wav_i16_atomic(src_wav, src, sr)

            info = patch_audio_to_file(
                dst_wav,
                src_wav,
                out_wav,
                dst_start=1.0,
                dst_end=2.0,
                src_start=1.0,
                src_end=2.0,
                crossfade_ms=20.0,
            )
            self.assertEqual(info["sample_rate"], sr)
            self.assertAlmostEqual(info["duration"], 3.0, places=2)

            patched, out_sr = read_wav_f32(out_wav)
            self.assertEqual(out_sr, sr)
            # Head (0.2s..0.8s) stays near +0.2; middle (1.2s..1.8s) becomes near -0.5; tail (2.2s..2.8s) stays near +0.2.
            self.assertGreater(float(patched[int(0.5 * sr), 0]), 0.15)
            self.assertLess(float(patched[int(1.5 * sr), 0]), -0.45)
            self.assertGreater(float(patched[int(2.5 * sr), 0]), 0.15)


if __name__ == "__main__":
    unittest.main()
