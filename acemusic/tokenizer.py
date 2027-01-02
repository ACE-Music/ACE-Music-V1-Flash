"""The text tokenizer of Flash's language model and DiT, which every backend loads here.

Both learned their words in pieces that end before a combining mark: the vowel signs and tones of Hindi, Thai,
Tamil and other scripts, and the vowels of Arabic where they are written. Their files disagree about it. The
language model's ``tokenizer.json`` has this rule and the DiT's the other one, though in the DiT's table for
lyrics training reached none of the 4,493 pieces of Hindi, Thai and Tamil that join a letter and its mark.
Which rule Transformers applies depends on its version, not on the file, so the rule stands here.
"""

SPLIT = (
    r"(?i:'s|'t|'re|'ve|'m|'ll|'d)|[^\r\n\p{L}\p{N}]?\p{L}+|\p{N}| ?[^\s\p{L}\p{N}]+[\r\n]*|\s*[\r\n]+|\s+(?!\S)|\s+"
)


def split_as_trained(tokenizer):
    """Give a loaded tokenizer, or mlx-lm's wrapper of one, the rule of the training."""
    from tokenizers import Regex, pre_tokenizers

    tokenizer.backend_tokenizer.pre_tokenizer = pre_tokenizers.Sequence(
        [
            pre_tokenizers.Split(Regex(SPLIT), behavior="isolated"),
            pre_tokenizers.ByteLevel(add_prefix_space=False, use_regex=False),
        ]
    )
    return tokenizer


def load_tokenizer(folder, **options):
    """The tokenizer in the folder of one of the two models."""
    from transformers import AutoTokenizer

    return split_as_trained(AutoTokenizer.from_pretrained(folder, local_files_only=True, **options))
