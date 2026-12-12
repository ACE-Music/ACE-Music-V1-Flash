"""Music tokens that leak into the plan must not break metadata parsing (issue #28).

The report: on Windows + transformers backend the warm-up plan carried sampled music
tokens (`<|23145|><|23245|>` right before ``duration:``), YAML parsing failed on the
``:``, and the hard warm-up gate died with "CoT is not valid YAML". Warm-up samples
with a fixed seed, so every retry leaked the same way.
"""

import re
import unittest

from acemusic.lm import contract

CLEAN_PLAN = (
    "<think>\nbpm: 120\ncaption: Warm-up piano trio\nduration: 51.2\n"
    "keyscale: C major\nlanguage: en\ntimesignature: 4</think>"
)

# The leak shapes the issue log shows, plus the placements a sampler can reach.
POLLUTED_PLANS = {
    "tokens_glued_before_key": CLEAN_PLAN.replace("duration: 51.2", "<|23145|><|23245|>duration: 51.2"),
    "tokens_alone_on_line": CLEAN_PLAN.replace("duration: 51.2", "<|23145|><|23245|>\nduration: 51.2"),
    "tokens_inside_value": CLEAN_PLAN.replace("duration: 51.2", "duration: <|23145|>51.2"),
    "tokens_inside_caption": CLEAN_PLAN.replace("caption: Warm-up piano trio", "caption: Warm-up<|00000|> piano trio"),
    "tokens_before_think_open": "<|16659|>" + CLEAN_PLAN,
}


class ParseCotMetadataMusicTokenLeak(unittest.TestCase):
    def test_clean_plan_unchanged(self):
        meta = contract.parse_cot_metadata(CLEAN_PLAN)
        self.assertEqual(meta["duration"], 51.2)
        self.assertEqual(meta["caption"], "Warm-up piano trio")
        self.assertEqual(meta["bpm"], 120)
        self.assertEqual(meta["keyscale"], "C major")
        self.assertEqual(meta["timesignature"], "4")

    def test_leaked_music_tokens_do_not_break_parsing(self):
        for name, plan in POLLUTED_PLANS.items():
            with self.subTest(shape=name):
                meta = contract.parse_cot_metadata(plan)
                self.assertEqual(meta["duration"], 51.2, name)
                self.assertEqual(meta["caption"], "Warm-up piano trio", name)
                self.assertEqual(meta["bpm"], 120, name)

    def test_leak_before_key_parses_to_clean_key(self):
        """The polluted key must not survive as `'<|23145|>duration'`; it is dropped."""
        meta = contract.parse_cot_metadata(POLLUTED_PLANS["tokens_glued_before_key"])
        self.assertNotIn("<|23145|><|23245|>duration", meta)
        self.assertIn("duration", meta)


class ReplaceCotDurationMusicTokenLeak(unittest.TestCase):
    def test_replace_on_polluted_plan(self):
        """`replace_cot_field` composes the plan to rewrite the duration; the leaked tokens
        must be stripped so the rewrite lands on the real key with no duplicates left."""
        plan = POLLUTED_PLANS["tokens_glued_before_key"]
        rewritten = contract.replace_cot_duration(plan, 40.0, units_per_second=1)
        self.assertIn("duration: 40", rewritten)
        self.assertNotIn("<|", rewritten)
        self.assertEqual(len(re.findall(r"(?m)^duration:", rewritten)), 1)
        self.assertNotIn("duration: 51.2", rewritten)

    def test_replace_with_tokens_alone_on_line(self):
        """A token line that YAML cannot scan must not crash the duration rewrite."""
        plan = POLLUTED_PLANS["tokens_alone_on_line"]
        rewritten = contract.replace_cot_duration(plan, 40.0, units_per_second=1)
        self.assertIn("duration: 40", rewritten)
        self.assertNotIn("<|", rewritten)
        self.assertEqual(len(re.findall(r"(?m)^duration:", rewritten)), 1)

    def test_replace_on_clean_plan_is_unchanged(self):
        """Clean plans keep their existing rewrite behavior byte for byte."""
        rewritten = contract.replace_cot_duration(CLEAN_PLAN, 40.0, units_per_second=1)
        self.assertEqual(rewritten, CLEAN_PLAN.replace("duration: 51.2", "duration: 40"))


if __name__ == "__main__":
    unittest.main()
