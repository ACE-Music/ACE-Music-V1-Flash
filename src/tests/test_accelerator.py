"""What every model does alike on a GPU, whichever one it is."""

import sys
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from acemusic.host.accelerator import empty_cache


class EmptyCacheTest(unittest.TestCase):
    def test_the_memory_of_the_gpu_that_is_there_is_given_back(self):
        kinds = ("cuda", "musa", "mps")
        # A MUSA card answers as CUDA too where torchada is installed.
        for present, emptied in ((("cuda",), "cuda"), (("musa",), "musa"), (("cuda", "musa"), "cuda"), (("mps",), "mps"), ((), None)):
            gpu = {kind: SimpleNamespace(is_available=Mock(return_value=kind in present), empty_cache=Mock()) for kind in kinds}
            torch = SimpleNamespace(**gpu, backends=SimpleNamespace(mps=gpu["mps"]))
            with self.subTest(present=present), patch.dict(sys.modules, torch=torch):
                empty_cache()
                self.assertEqual([kind for kind in kinds if gpu[kind].empty_cache.called], [emptied] if emptied else [])

    def test_pytorch_without_musa(self):
        cuda = SimpleNamespace(is_available=lambda: False)
        mps = SimpleNamespace(is_available=lambda: True, empty_cache=Mock())
        with patch.dict(sys.modules, torch=SimpleNamespace(cuda=cuda, mps=mps, backends=SimpleNamespace(mps=mps))):
            empty_cache()
        mps.empty_cache.assert_called_once()


if __name__ == "__main__":
    unittest.main()
