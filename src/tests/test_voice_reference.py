"""Reference codes survive every Flash stage, and stay separate from generated music."""

from pathlib import Path
import re
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from acemusic.lm import contract
from acemusic.lm.music_codes import export_music_codes
from acemusic.options import validate_options
from tests.test_lm_prompt import Characters, ScoringLM, run_job


class MusicTokenizer(Characters):
    FIRST = 100_000

    def encode(self, text, add_special_tokens=False):
        ids = []
        for part in re.split(r"(<\|\d{5}\|>)", text):
            if re.fullmatch(r"<\|\d{5}\|>", part):
                ids.append(self.FIRST + int(part[2:-2]))
            else:
                ids.extend(super().encode(part))
        return ids

    def decode(self, ids, skip_special_tokens=False):
        return "".join(f"<|{i - self.FIRST:05d}|>" if self.FIRST <= i < self.FIRST + 32768 else chr(i) for i in ids)


def scripted_lm(**kwargs):
    lm = ScoringLM(**kwargs)
    lm.tokenizer = MusicTokenizer()
    lm.last = lm.first + contract.MUSIC_TOKEN_VOCAB - 1
    return lm


class VoiceReferenceTest(unittest.TestCase):
    def test_default_chat_is_byte_stable(self):
        user = contract.prepare_user_prompt("A song", "new lyric")
        for abc in (False, True):
            self.assertEqual(
                contract.reference_chat(user, abc),
                contract.build_chat_prompt(user + f"\n\n# Reference\nnone\nuse_abc: {str(abc).lower()}"),
            )
        self.assertNotIn("reference_tokens", validate_options({"caption": "A song"}))

    def test_every_stage_and_abc_fallback_keep_reference(self):
        codes = [1332, 8665, 0, 32767]
        options = validate_options(
            {
                "caption": "A song",
                "abc": True,
                "reference_tokens": codes,
                "plan_caption": "New prompt",
                "plan_caption_prompt": True,
            }
        )
        for score in ("X:1\nM:4/4\nK:C\nCDEF|\n</abc>", "X:1\nK:C\n"):
            with self.subTest(score=score):
                lm = scripted_lm(score=score)
                events = run_job(lm, options)
                for prompt in lm.prompts:
                    self.assertIn("# Reference\n<|01332|><|08665|><|00000|><|32767|>\nuse_abc: ", prompt)
                self.assertIn("# Caption\nNew prompt", lm.prompts[-1])
                self.assertIn("use_abc: " + ("true" if score.endswith("</abc>") else "false"), lm.prompts[-1])
                summaries = [v for event, v in events if event == "reference_prompt"]
                self.assertEqual([v["stage"] for v in summaries], ["plan", "abc", "music"])
                self.assertTrue(all(v["reference_tokens"] == 4 for v in summaries))
                final = [v["state"] for event, v in events if event == "checkpoint"][-1]
                exported = export_music_codes({"id": "song-id", "state": final, "options": options})
                self.assertEqual(exported["token_ids"], [1, 2, 3])
                self.assertEqual(exported["token_text"], "<|00001|><|00002|><|00003|>")

    def test_resume_reuses_reference(self):
        options = validate_options({"caption": "A song", "abc": True, "reference_tokens": [5, 6]})
        lm = scripted_lm(pause=True)
        events = run_job(lm, options)
        state = [v["state"] for event, v in events if event == "checkpoint"][-1]
        resumed = scripted_lm()
        run_job(resumed, options, state)
        self.assertTrue(all("# Reference\n<|00005|><|00006|>" in prompt for prompt in resumed.prompts))

    def test_automatic_duration_fits_remaining_music_context(self):
        request = {"caption": "A song", "abc": False, "reference_tokens": [13] * 250}
        lm = scripted_lm()
        lm.context = 15000
        with patch.object(lm, "sample", wraps=lm.sample) as sampled:
            events = run_job(lm, validate_options(request))
        music = next(event for name, event in events if name == "reference_prompt" and event["stage"] == "music")
        self.assertEqual(sampled.call_args.kwargs["limit"], lm.context - music["prompt_tokens"])

        lm = scripted_lm()
        lm.context = 15000
        with self.assertRaisesRegex(ValueError, r"Reference music .* exceed context: \d+ > 15000"):
            run_job(lm, validate_options(dict(request, duration=600)))

    def test_reference_validation_ignores_literal_codes_outside_the_slot(self):
        options = validate_options(
            {
                "caption": "An example <|00077|>",
                "lyrics": "A literal <|00009|>",
                "plan_caption": "Another description",
                "plan_caption_prompt": True,
                "abc": True,
                "reference_tokens": [5, 6],
            }
        )
        lm = scripted_lm(score="X:1\nM:4/4\nK:C\nCDEF|\n</abc>")
        events = run_job(lm, options)
        stages = [event["stage"] for name, event in events if name == "reference_prompt"]
        self.assertEqual(stages, ["plan", "abc", "music"])
        self.assertIn("<|00077|>", lm.prompts[0])
        self.assertIn("Another description", lm.prompts[-1])
        self.assertTrue(all("<|00009|>" in prompt for prompt in lm.prompts))

    def test_validation_and_context(self):
        for codes in ([], [True], [1.5], [-1], [32768], "<|01332|>", None):
            with self.subTest(codes=codes), self.assertRaises(ValueError):
                validate_options({"caption": "A song", "reference_tokens": codes})
        options = validate_options({"caption": "A song", "reference_tokens": [5]})
        lm = scripted_lm()
        lm.context = 500
        with self.assertRaisesRegex(ValueError, "exceed context"):
            run_job(lm, options)
        unpatched_tokenizer = ScoringLM()
        with self.assertRaisesRegex(ValueError, "single model IDs"):
            run_job(unpatched_tokenizer, options)

    def test_export_reads_completed_checkpoint(self):
        from acemusic.cover.encoded import encoded_state
        from acemusic.engine import Computation

        with TemporaryDirectory() as folder:
            options = validate_options({"caption": "A song", "seed": 7})
            song = Computation(Path(folder), options, "song-id", "attempt", lambda _: None)
            song.state = dict(
                lm_complete=True, music_tokens=[1, 2], ids=[100001, 100002], music_id_range=[100000, 132767]
            )
            song.status = "complete"
            song.save()
            saved = Computation.saved_metadata(song.checkpoint)
            exported = export_music_codes(saved)
            self.assertEqual(exported["token_ids"], [1, 2])
            self.assertEqual(exported["seed"], 7)
            self.assertEqual(exported["duration_sec"], 0.08)
            encoded_upload = dict(saved, state=encoded_state([17, 22], 100000))
            self.assertEqual(export_music_codes(encoded_upload)["token_ids"], [17, 22])
            with self.assertRaisesRegex(ValueError, "no completed Flash music codes"):
                export_music_codes(dict(saved, state=None))
