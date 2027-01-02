"""Words are split as in training: a piece ends before a combining mark, whatever file or Transformers version."""

from importlib.util import find_spec
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

ROOT = Path(__file__).parents[2]
# Hindi "ki" and Thai "thi": a letter, and a vowel sign or tone written on it.
WORDS = ("\u0915\u0940", "\u0e17\u0e35\u0e48")
JOINS_MARKS = r"[^\r\n\p{L}\p{N}]?[\p{L}\p{M}]+|\p{N}| ?[^\s\p{L}\p{M}\p{N}]+[\r\n]*|\s*[\r\n]+|\s+(?!\S)|\s+"


def write_tokenizer(folder, config):
    """A tokenizer of bytes that knows both words whole, and the letter and its marks apart."""
    from tokenizers import Regex, Tokenizer, decoders, models, pre_tokenizers

    split = pre_tokenizers.Sequence(
        [
            pre_tokenizers.Split(Regex(JOINS_MARKS), behavior="isolated"),
            pre_tokenizers.ByteLevel(add_prefix_space=False, use_regex=False),
        ]
    )
    vocab = {letter: index for index, letter in enumerate(sorted(pre_tokenizers.ByteLevel.alphabet()))}
    merges = []

    def learn(pieces):
        whole = pieces[0]
        for piece in pieces[1:]:
            if (whole, piece) not in merges:
                merges.append((whole, piece))
            whole += piece
            vocab.setdefault(whole, len(vocab))
        return whole

    for word in WORDS:
        spelled = pre_tokenizers.ByteLevel(add_prefix_space=False, use_regex=False).pre_tokenize_str(word)[0][0]
        learn([learn(list(spelled[at : at + 3])) for at in range(0, len(spelled), 3)])
    tokenizer = Tokenizer(models.BPE(vocab, merges))
    tokenizer.pre_tokenizer, tokenizer.decoder = split, decoders.ByteLevel()
    tokenizer.save(str(folder / "tokenizer.json"))
    (folder / "tokenizer_config.json").write_text(json.dumps({"tokenizer_class": "Qwen2Tokenizer"}))
    if config:
        (folder / "config.json").write_text(json.dumps(config))


@unittest.skipUnless(find_spec("transformers"), "needs Transformers")
class Splitting(unittest.TestCase):
    def test_a_piece_ends_before_a_combining_mark(self):
        from transformers import AutoTokenizer

        from acemusic.tokenizer import load_tokenizer, split_as_trained

        # The DiT's folder holds a tokenizer alone; the language model's also says what model it is, by which
        # Transformers chooses a class with a rule of its own.
        for config in (None, {"model_type": "qwen3_5"}):
            with self.subTest(config=config), TemporaryDirectory() as folder:
                folder = Path(folder)
                write_tokenizer(folder, config)
                plain = AutoTokenizer.from_pretrained(folder, local_files_only=True)
                for tokenizer in (load_tokenizer(folder), split_as_trained(plain)):
                    for word in WORDS:
                        ids = tokenizer.encode(word, add_special_tokens=False)
                        self.assertEqual([tokenizer.decode([one]) for one in ids], list(word))
                        self.assertEqual(tokenizer.decode(ids), word)

    def test_every_backend_of_flash_loads_it_the_same_way(self):
        for backend in ("pytorch", "mlx"):
            for path in (ROOT / "acemusic/backend" / backend).rglob("*.py"):
                with self.subTest(path=path.name):
                    source = path.read_text(encoding="utf-8")
                    self.assertFalse("AutoTokenizer" in source, "load it with acemusic.tokenizer")
                    if "from mlx_lm import load" in source:
                        self.assertTrue("split_as_trained(" in source, "mlx-lm loads it with Transformers' rule")


if __name__ == "__main__":
    unittest.main()
