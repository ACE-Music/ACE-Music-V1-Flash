"""The shared language-model layer of YuE2 and ACE-Step 1.5, without vLLM, weights or a GPU."""

import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

import numpy as np

from acemusic.backend import song_lm
from acemusic.backend.song_lm import GIB, Checkpoint, Sampling, SongLM, follow

CONFIG = dict(
    hidden_size=2048,
    intermediate_size=6144,
    num_hidden_layers=28,
    num_attention_heads=16,
    num_key_value_heads=8,
    head_dim=128,
    vocab_size=184704,
    rms_norm_eps=1e-6,
    rope_theta=1000000,
    max_position_embeddings=32768,
    architectures=["Other"],
)


def fake_torch(*, cuda=True, total=24 * GIB):
    torch = Mock()
    torch.device = lambda name: SimpleNamespace(type=str(name).split(":")[0])
    torch.cuda.is_available.return_value = cuda
    torch.cuda.get_device_properties.return_value = SimpleNamespace(total_memory=total)
    return torch


class SongLMTest(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name)
        (self.path / "config.json").write_text(json.dumps(CONFIG))
        # Only the header is read: 2 GiB of language model beside 1 GiB of something else.
        header = {
            "__metadata__": {},
            "model.norm.weight": dict(dtype="F32", shape=[GIB]),
            "model.layers.0.nar_mlp.up_proj.weight": dict(dtype="F32", shape=[GIB // 2]),
        }
        text = json.dumps(header).encode()
        (self.path / "model.safetensors").write_bytes(len(text).to_bytes(8, "little") + text)

    def checkpoint(self, **values):
        given = dict(longest=16384, shortest=8192, audio=8 * GIB, pytorch=Mock())
        return Checkpoint("yue2", self.path, **{**given, **values})

    def language(self, *, installed=True, torch=None, checkpoint=None, **options):
        self.torch = torch or fake_torch()
        modules = patch.dict(sys.modules, torch=self.torch)
        modules.start()
        self.addCleanup(modules.stop)
        with patch.object(song_lm.importlib.util, "find_spec", return_value=installed or None):
            return SongLM(checkpoint or self.checkpoint(), "cuda", **options)

    def test_a_checkpoint_counts_its_own_weights_and_describes_them_to_vllm(self):
        checkpoint = self.checkpoint()
        self.assertEqual(checkpoint.size(), 2 * GIB)
        self.assertEqual(song_lm.weight_bytes(self.path.glob("*.safetensors")), 3 * GIB)
        self.assertEqual(checkpoint.token(), 28 * 2 * 8 * 128 * 2)
        config = checkpoint.described()
        self.assertEqual(config["architectures"], [song_lm.ARCHITECTURE])
        self.assertEqual((config["ace_model"], config["vocab_size"]), ("yue2", 184704))
        self.assertNotIn("quantization_config", config)
        self.assertEqual(checkpoint.described(8)["quantization_config"]["format"], "pack-quantized")

    def test_vllm_is_the_choice_where_it_runs(self):
        self.assertEqual(self.language().backend, "vllm")
        self.assertEqual(self.language(runtime="transformers").backend, "transformers")
        self.assertEqual(self.language(installed=False).backend, "transformers")
        self.assertEqual(self.language(torch=fake_torch(cuda=False)).backend, "transformers")
        with self.assertRaisesRegex(ValueError, "not installed"):
            self.language(installed=False, runtime="vllm")

    def test_the_width_follows_the_card(self):
        # 2 GiB of weights, 1.75 GiB of cache, 1.25 GiB of overhead and 8 GiB of audio models.
        checkpoint, sizes = self.checkpoint(), {16: 2 * GIB, 8: int(1.1 * GIB), 4: int(0.6 * GIB)}
        with patch.object(Checkpoint, "size", lambda self, bits=16: sizes[bits]):
            for gib, options, bits, leaves in (
                (16, {}, 16, False),
                (13, {}, 8, False),
                (12, {}, 8, True),
                # INT4 where the language model alone does not fit in INT8.
                (4.5, {}, 4, True),
                (16, dict(leaves=True), 16, True),
                (16, dict(bits=4), 4, False),
                (12, dict(bits=16), 16, True),
                # PyTorch has nothing but the released weights.
                (13, dict(runtime="transformers"), 16, True),
            ):
                language = self.language(torch=fake_torch(total=gib * GIB), checkpoint=checkpoint, **options)
                with self.subTest(gib=gib, options=options):
                    self.assertEqual((language.bits, language.leaves), (bits, leaves))

    def test_the_context_follows_the_free_memory(self):
        token = self.checkpoint().token()
        language = self.language(leaves=True)
        context, cache, share = language.plan(20 * GIB, 24 * GIB)
        self.assertEqual(context, 16384)
        # vLLM gets more than the context needs, for it keeps blocks for itself.
        self.assertGreater(cache, context * token)
        self.assertAlmostEqual(share, (2 * GIB + cache) / (24 * GIB))
        # Less memory gives a shorter context in whole steps, with room for what PyTorch keeps.
        free = 2 * GIB + song_lm.OVERHEAD + song_lm.LEFT_BEHIND + 10_000 * token
        context, cache, _ = language.plan(free, 24 * GIB)
        self.assertEqual(context % song_lm.STEP, 0)
        self.assertTrue(9_000 < context < 10_000, context)
        self.assertLessEqual(2 * GIB + song_lm.OVERHEAD + cache, free)
        # Then with narrower weights, unless somebody chose their width.
        with patch.object(Checkpoint, "size", lambda self, bits=16: 2 * GIB * bits // 16):
            self.assertGreaterEqual(language.plan(4 * GIB, 24 * GIB)[0], 8192)
            self.assertEqual(language.bits, 8)
            with self.assertRaisesRegex(RuntimeError, r"needs 2\.7 GiB of graphics memory; 2\.0 GiB are free"):
                language.plan(2 * GIB, 24 * GIB)
            with self.assertRaisesRegex(RuntimeError, r"needs 4\.2 GiB of graphics memory; 4\.0 GiB are free"):
                self.language(leaves=True, bits=16).plan(4 * GIB, 24 * GIB)
        # A cache and a share set by hand are used as they are.
        language = self.language(cache=9_000 * token, share=0.5)
        self.assertEqual(language.plan(20 * GIB, 24 * GIB), (8704, 9_000 * token, 0.5))

    def started(self, language, engines, sleeps=True):
        """``start`` without vLLM: takes the next of ``engines``, or raises it."""

        def start():
            engine = engines.pop(0)
            if isinstance(engine, Exception):
                raise engine
            language.engine, language.context, language.sleeps = engine, 8192, sleeps and language.leaves

        language.start = Mock(side_effect=start)

    def test_a_sleeping_engine_wakes_and_one_that_cannot_sleep_starts_again(self):
        language, engine = self.language(leaves=True), Mock()
        self.started(language, [engine])
        self.assertTrue(language.away)
        self.assertTrue(language.wake())
        self.assertFalse(language.away)
        language.rest()
        language.rest()
        engine.sleep.assert_called_once_with(level=1)
        self.assertTrue(language.away)
        self.assertTrue(language.wake())
        engine.wake_up.assert_called_once_with()
        language.start.assert_called_once()

        engines = [Mock(), Mock()]
        language = self.language(leaves=True)
        self.started(language, list(engines), sleeps=False)
        language.wake()
        language.rest()
        engines[0].engine_core.shutdown.assert_called_once_with()
        language.wake()
        self.assertIs(language.engine, engines[1])

    def test_an_engine_beside_the_audio_models_stays(self):
        language, engine = self.language(), Mock()
        self.started(language, [engine])
        language.load()
        language.rest()
        engine.sleep.assert_not_called()
        self.assertIs(language.engine, engine)

    def test_an_engine_that_cannot_wake_up_is_replaced_by_a_smaller_one(self):
        language, first, second = self.language(leaves=True), Mock(), Mock()
        first.wake_up.side_effect = RuntimeError("out of memory")
        self.started(language, [first, second])
        language.wake()
        language.rest()
        self.assertTrue(language.wake())
        first.engine_core.shutdown.assert_called_once_with()
        self.assertIs(language.engine, second)
        self.assertEqual(language.backend, "vllm")

    def test_pytorch_takes_over_when_vllm_does_not_start(self):
        language = self.language()
        self.started(language, [RuntimeError("no kernel for this card")])
        language.load()
        self.assertEqual(language.backend, "transformers")
        self.assertIs(language.model, language.checkpoint.pytorch.return_value)
        self.assertIsNone(language.write([1], Sampling(range(5), 10, 1)))
        # It is not tried again for every song.
        language.start.assert_called_once()
        # Somebody who asked for vLLM hears that it does not run.
        language = self.language(runtime="vllm")
        self.started(language, [RuntimeError("no kernel for this card")])
        with self.assertRaisesRegex(RuntimeError, "no kernel"):
            language.load()

    def test_a_song_that_does_not_fit_into_the_context_is_left_to_pytorch(self):
        language, engine = self.language(leaves=True), Mock()
        self.started(language, [engine])
        self.assertIsNone(language.write([1] * 200, Sampling(range(5), 8000, 1)))
        # The card is free for PyTorch, and the next song is vLLM's again.
        engine.sleep.assert_called_once_with(level=1)
        self.assertEqual(language.backend, "vllm")

    def test_a_dead_engine_is_not_asked_again(self):
        EngineDeadError = type("EngineDeadError", (Exception,), {})
        for error, kept in ((EngineDeadError(), False), (InterruptedError(), True)):
            language, engine = self.language(), Mock()
            self.started(language, [engine])
            with (
                patch.object(song_lm, "follow", side_effect=error),
                patch.object(Sampling, "vllm"),
                self.assertRaises(type(error)),
            ):
                language.write([1], Sampling(range(5), 10, 1))
            self.assertEqual(language.engine is engine, kept)

    def test_sampling_names_the_tokens_the_end_and_the_penalty(self):
        vllm = SimpleNamespace(SamplingParams=dict)
        with patch.dict(sys.modules, vllm=vllm):
            asked = Sampling(range(3, 7), 20, 5, end=9, min_tokens=2, top_k=40, penalty=1.2, window=50).vllm()
            plain = Sampling(range(3, 7), 20, 5, window=50).vllm()
        self.assertEqual((asked["stop_token_ids"], asked["min_tokens"], asked["top_k"]), ([9], 2, 40))
        self.assertEqual(asked["extra_args"], {"ace_allowed": [3, 7, 9], "ace_window": 50, "ace_penalty": 1.2})
        # Without a penalty nothing has to look back.
        self.assertEqual((plain["stop_token_ids"], plain["top_k"]), (None, -1))
        self.assertEqual(plain["extra_args"], {"ace_allowed": [3, 7, None], "ace_window": 0, "ace_penalty": 1.0})


class FollowTest(unittest.TestCase):
    def engine(self, outputs):
        engine, outputs = Mock(), iter(outputs)

        def step():
            request_id = engine.add_request.call_args.args[0]
            other = SimpleNamespace(request_id="somebody else", outputs=[SimpleNamespace(token_ids=[1])])
            answer = SimpleNamespace(token_ids=next(outputs))
            return [other, SimpleNamespace(request_id=request_id, outputs=[answer])]

        engine.step.side_effect = step
        engine.has_unfinished_requests.return_value = True
        return engine

    def test_every_new_token_is_handed_on_once(self):
        engine, seen = self.engine([[101], [101], [101, 102, 100]]), []
        engine.has_unfinished_requests.side_effect = [True, True, True, False, False]
        self.assertEqual(follow(engine, {"prompt_token_ids": [42]}, "params", seen.append), [101, 102, 100])
        self.assertEqual(seen, [[101], [102, 100]])
        self.assertEqual(engine.add_request.call_args.args[1:], ({"prompt_token_ids": [42]}, "params"))
        engine.abort_request.assert_not_called()

    def test_a_rewritten_prefix_and_a_cancelled_song_end_the_request(self):
        engine = self.engine([[100], [101, 102]])
        with self.assertRaisesRegex(ValueError, "prefix"):
            follow(engine, {}, Mock())
        engine.abort_request.assert_called_once_with([engine.add_request.call_args.args[0]])
        engine = self.engine([])
        with self.assertRaises(InterruptedError):
            follow(engine, {}, Mock(), cancelled=lambda: True)
        engine.step.assert_not_called()
        engine.abort_request.assert_called_once_with([engine.add_request.call_args.args[0]])


class AllowedTokensTest(unittest.TestCase):
    def test_only_the_named_tokens_are_left_and_nothing_stays_for_the_next_request(self):
        interface = "vllm.v1.worker.gpu.sample.logits_processor.interface"
        with patch.dict(sys.modules, {interface: SimpleNamespace(LogitsProcessor=object)}):
            sys.modules.pop("acemusic.backend.song_vocab", None)
            from acemusic.backend.song_vocab import AllowedTokens
        self.addCleanup(sys.modules.pop, "acemusic.backend.song_vocab", None)

        class Scores(np.ndarray):
            clone = np.ndarray.copy

        def left(allowed):
            asked = processor.add_request(0, SimpleNamespace(extra_args=allowed and {"ace_allowed": allowed}))
            self.assertEqual(asked, allowed is not None)
            return np.flatnonzero(np.isfinite(processor.apply(np.zeros((1, 12)).view(Scores), None)[0])).tolist()

        processor = AllowedTokens()
        self.assertEqual(left([3, 7, None]), [3, 4, 5, 6])
        self.assertEqual(left([3, 7, 9]), [3, 4, 5, 6, 9])
        self.assertEqual(left([3, 7, 1]), [1, 3, 4, 5, 6])
        self.assertEqual(left(None), list(range(12)))


class OwnWeightsTest(unittest.TestCase):
    def test_other_models_are_left_out_and_the_adapter_is_merged(self):
        class Qwen3ForCausalLM:
            pass

        qwen3 = SimpleNamespace(Qwen3ForCausalLM=Qwen3ForCausalLM)
        with patch.dict(sys.modules, {"vllm.model_executor.models.qwen3": qwen3}):
            sys.modules.pop("acemusic.backend.song_qwen", None)
            from acemusic.backend import song_qwen
        self.addCleanup(sys.modules.pop, "acemusic.backend.song_qwen", None)
        head, norm, acoustic = "lm_head.weight", "model.norm.weight", "model.layers.3.nar_mlp.up_proj.weight"
        pair = Mock(torch_weight=lambda name, weight: (name, weight))
        # The adapter also changes the acoustic model, which PyTorch takes care of.
        plain = lambda value: Mock(to=lambda device: value)  # noqa: E731
        weights = lambda *names: [(name, plain(i)) for i, name in enumerate(names, 1)]  # noqa: E731
        with patch.object(song_qwen, "read", return_value={head: pair, acoustic: pair}) as read:
            merged = list(song_qwen.own_weights(weights(norm, acoustic, head), "yue2"))
            self.assertEqual(merged, [(norm, 1), (head, (head, 3))])
            read.assert_called_once_with("yue2", "pt")
            with self.assertRaisesRegex(ValueError, "no LoRA target lm_head.weight"):
                list(song_qwen.own_weights(weights(norm), "yue2"))
        first, last = (f"model.layers.{i}.mlp.up_proj.weight" for i in (0, 9))
        with (
            patch.object(song_qwen, "read", return_value={}),
            patch.object(song_qwen, "pack", lambda weight, bits: {"weight_packed": (weight, bits)}),
        ):
            packed = list(song_qwen.own_weights(weights(head, first, last), "ace-step-1.5", 4, 6))
        self.assertEqual(
            packed,
            [
                (head, 1),
                (first.replace("weight", "weight_packed"), (2, 8)),
                (last.replace("weight", "weight_packed"), (3, 4)),
            ],
        )


if __name__ == "__main__":
    unittest.main()
