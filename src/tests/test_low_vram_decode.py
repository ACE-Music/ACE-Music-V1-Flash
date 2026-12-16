"""Low-memory decoding returns allocator blocks at request boundaries."""

from importlib.util import find_spec
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch


@unittest.skipUnless(find_spec("torch"), "PyTorch is optional")
class LowVramDecodeTests(unittest.TestCase):
    def setUp(self):
        import torch
        from acemusic.backend.pytorch.worker import take_turns

        self.cache = Mock()
        api = patch("acemusic.backend.pytorch.worker.gpu_api", return_value=self.cache)
        api.start()
        self.addCleanup(api.stop)
        self.piece = torch.ones(4, 2)
        self.decoder = SimpleNamespace(model=torch.nn.Linear(1, 1), iter_pcm=Mock())
        self.decoder.iter_pcm.return_value = iter([self.piece, self.piece])
        dit = SimpleNamespace(model=torch.nn.Linear(1, 1))
        with patch("acemusic.backend.pytorch.residency.Resident"):
            _, self.wrapper = take_turns(dit, self.decoder, torch.device("cuda"))
        self.cache.reset_mock()

    def test_reuses_cache_between_chunks(self):
        pieces = self.wrapper.iter_pcm(None, start_sample=10)
        next(pieces)
        next(pieces)
        self.decoder.iter_pcm.assert_called_once_with(None, start_sample=10)
        self.cache.empty_cache.assert_called_once()
        self.assertRaises(StopIteration, next, pieces)
        self.assertEqual(self.cache.empty_cache.call_count, 2)

    def test_first_piece_only(self):
        pieces = self.wrapper.iter_pcm(None)
        next(pieces)
        pieces.close()
        self.assertEqual(self.cache.empty_cache.call_count, 2)

    def test_decode_error(self):
        self.decoder.iter_pcm.side_effect = RuntimeError("decode failed")
        with self.assertRaisesRegex(RuntimeError, "decode failed"):
            self.wrapper.decode(None)
        self.assertEqual(self.cache.empty_cache.call_count, 2)
