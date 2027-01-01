"""What every music model answers to the same requests, compared with what was recorded.

A change of the code that the models share has to leave these answers as they are, down to the
words of a refusal (the page translates them by their English text) and the keys that a paused
song is found again with. The harness below may follow the code; the recorded file may not,
unless an answer changes on purpose, and then the commit says why.

No weights, no GPU and no audio.cpp are needed. Write the answers anew with
    PYTHONPATH=src python -m tests.test_model_reference --write
"""

from contextlib import ExitStack
from importlib import import_module
import itertools
import json
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from threading import Event
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

import numpy as np

from acemusic.engine import Computation, Executor
from acemusic.flash import Flash

REFERENCE = Path(__file__).parent / "reference"
RECORDED = REFERENCE / "requests.json"
# What the server of audio.cpp b677fc9b7517 declares for a request to these families.
AUDIOCPP = json.loads((REFERENCE / "audiocpp_options.json").read_text(encoding="utf-8"))
SONG, MISSING = "a" * 32, "b" * 32
SCORE = 'X:1\nL:1/8\nM:3/4\nQ:1/4=90\nK:Am\n"Am"A2 c2 e2|"G"B2 d2 g2|'
VERSE = "[Verse]\nA river runs\nBelow the hill"
PLAIN = dict(caption="Folk song, acoustic guitar", lyrics=VERSE, seed=7)

# Each is added to PLAIN.
REQUESTS = {
    "lyrics": dict(lyrics=VERSE),
    "instrumental": dict(lyrics=""),
    "instrumental tag": dict(lyrics="[Instrumental]"),
    "no caption": dict(caption=" "),
    "long caption": dict(caption="a" * 2001),
    "too long": dict(caption="a" * 2000, lyrics="b" * 2097),
    "duration 0": dict(duration=0),
    "duration 5": dict(duration=5),
    "duration 12.5": dict(duration=12.5),
    "duration 20": dict(duration=20),
    "duration 90": dict(duration="90"),
    "duration 300": dict(duration=300),
    "duration 700": dict(duration=700),
    "duration auto": dict(duration=-1),
    "duration empty": dict(duration=""),
    "duration word": dict(duration="long"),
    "maximum 115": dict(max_duration=115),
    "maximum 12.5": dict(max_duration=12.5),
    "maximum 700": dict(max_duration=700),
    "maximum below duration": dict(duration=100, max_duration=60),
    "bpm": dict(bpm=120),
    "bpm 400": dict(bpm=400),
    "key": dict(keyscale="F# minor"),
    "key of two lines": dict(keyscale="C\nD"),
    "metre": dict(timesignature="3/4"),
    "metre 33": dict(timesignature="33/4"),
    "language": dict(language="EN"),
    "language word": dict(language="english"),
    "seed text": dict(seed="12"),
    "seed 32 bits": dict(seed=2**32),
    "seed 63 bits": dict(seed=2**63),
    "batch": dict(batch=3),
    "concurrency": dict(concurrency=3),
    "concurrency 5": dict(concurrency=5),
    "streaming": dict(streaming=True),
    "no streaming": dict(streaming=False),
    "no streaming in words": dict(streaming="false"),
    "score only": dict(abc=True, music=False),
    "score and music": dict(abc=True),
    "no score": dict(abc=False),
    "plan only": dict(abc=False, music=False),
    "cover": dict(score=SCORE),
    "cover without notes": dict(score="la la la"),
    "cover in another voice": dict(score=SCORE, score_semitones=2, score_octaves=1),
    "cover too high": dict(score=SCORE, score_octaves=3),
    "cover faster": dict(score=SCORE, score_speed=1.25, duration=100),
    "cover at a tempo": dict(score=SCORE, score_bpm=120, duration=100),
    "cover at two tempos": dict(score=SCORE, score_bpm=120, score_speed=1.25),
    "cover without chords": dict(score=SCORE, score_chords=False),
    "cover without voice": dict(score=SCORE, score_instrumental=True),
    "cover with a plan": dict(score=SCORE, yue2_cot="full"),
    "cover without a plan": dict(score=SCORE, yue2_cot="off"),
    "cover of a recording": dict(reference_id=SONG),
    "cover of a part": dict(reference_id=SONG, duration=30),
    "cover beyond the recording": dict(reference_id=SONG, duration=60),
    "cover of a missing recording": dict(reference_id=MISSING),
    "cover without thinking": dict(reference_id=SONG, think=False),
    "melody plan": dict(yue2_cot="melody"),
    "no plan": dict(yue2_cot="off"),
    "unknown plan": dict(yue2_cot="some"),
    "no thinking": dict(think=False),
    "no thinking in words": dict(think="false"),
    "no thinking, streaming": dict(think=False, streaming=True),
    "description of the plan": dict(plan_caption="Slow folk ballad"),
    "description of the plan in the prompt": dict(plan_caption="Slow folk ballad", plan_caption_prompt=True),
    "prompt without description": dict(plan_caption_prompt=True),
    "voice": dict(voice=SONG),
    "style": dict(style=SONG),
    "voice by name": dict(voice="me"),
    "filter": dict(hissyfilter=0.5),
    "filter off": dict(hissyfilter=0),
    "filter 2": dict(hissyfilter=2),
    "filter word": dict(hissyfilter="strong"),
    "solver": dict(sampler="ab3", steps=8, cfg_scale=2.5),
    "unknown solver": dict(sampler="heun"),
    "steps 0.5": dict(steps=0.5),
    "redo 13": dict(redo=13),
    "score batch 5": dict(score_batch=5),
    "sampling": {"sampling.music.top_k": "50", "sampling": {"abc": {"temperature": 0.5}}},
    "sampling out of range": {"sampling.music.top_p": 2},
    "adapter of a client": dict(lora=dict(name="x"), dit_lora=dict(name="y")),
    "audio.cpp option unknown": dict(audiocpp_options={"path": "/etc/passwd"}),
    "audio.cpp options as text": dict(audiocpp_options="fast"),
    "audio.cpp steps": dict(audiocpp_options={"num_inference_steps": 12}),
    "audio.cpp steps 1000": dict(audiocpp_options={"num_inference_steps": 1000}),
    "audio.cpp steps as they are called elsewhere": dict(audiocpp_options={"num_steps": 20}),
    "audio.cpp guidance": dict(audiocpp_options={"guidance_scale": 3.5}),
    "audio.cpp solver": dict(audiocpp_options={"sampler_mode": "euler"}),
    "audio.cpp tone": dict(audiocpp_options={"instruct": "female, whisper"}),
    "audio.cpp tone of other words": dict(audiocpp_options={"instruct": "a pirate"}),
    "audio.cpp voice": dict(audiocpp_options={"voice_id": "af_bella"}),
}
# What the page and the command line never send to a model that makes whole songs.
OPERATIONS = ("initialize", "retake", "encode", "make_reference", "profile", "profile_options", "profile_validate", "write_words")


def said(action):
    """The answer, or the refusal as it is told."""
    try:
        return action()
    except Exception as error:
        return f"{type(error).__name__}: {error}"


def without_loading(loaded, **facts):
    """The class that loads a model, but for the loading: ``facts`` is what it has then."""
    (described,) = loaded.__bases__
    begin = described.__init__ if "__init__" in vars(described) else lambda self, args: None
    return type(loaded.__name__, (loaded,), dict(facts, __init__=lambda self, args, on_load=None: begin(self, args)))


class Models:
    """An executor for every model, begun as the service begins it but without anything that loads."""

    def __init__(self, folder):
        self.folder = Path(folder)
        self.stack = ExitStack()
        keys = self.folder / "keys.json"
        keys.write_text('{"acemusic": "a key"}', encoding="utf-8")
        environment = {name: value for name, value in os.environ.items() if not name.startswith(("ACEMUSIC_", "ACE_"))}
        environment |= {"ACEMUSIC_KEYS": str(keys), "ACEMUSIC_AUDIOCPP_VERSION": "b677fc9b7517"}
        self.stack.enter_context(patch.dict(os.environ, environment, clear=True))
        self.stack.enter_context(patch.object(Executor, "report_hardware"))

    def arguments(self, name, **values):
        out = self.folder / name.replace("/", "-").replace(" ", "-")
        song = out / "versions" / SONG
        song.mkdir(parents=True)
        # Forty seconds to cover.
        with (song / "audio.f32").open("wb") as audio:
            audio.truncate(40 * 48000 * 8)
        return SimpleNamespace(**dict(
            dict(out=out, models=self.folder / "models", fixed_window=True, commands=None, backend=None, bits=None,
                 staged=False, step_lm="4B", step_dit=None, lora=None, dit_lora=None),
            **values,
        ))

    def begun(self, name, *replaced, **values):
        """An executor after its start, in which the model itself is replaced."""
        executor = Executor(self.arguments(name, **values), Mock())
        with ExitStack() as stack:
            for target, stand_in in replaced:
                stack.enter_context(patch(target, stand_in))
            executor.bootstrap()
        assert executor.info["readiness"] == "ready", executor.info
        return executor

    def flash(self, name, *, adapter=None, filtered=False, **ready):
        """Flash tells its precision and depth when its workers are ready, and warms up before that."""
        commands = self.folder / "commands.json"
        commands.write_text(json.dumps(dict(audio=["--hissyfilter"] if filtered else [])), encoding="utf-8")
        executor = Executor(self.arguments(name, commands=commands), Mock())
        with patch.object(Flash, "start"):
            executor.pipeline = executor.model.load(executor.args, None)
        lm = dict(dict(backend="vllm", weight_precision="4-bit", loop_depth=2, max_batch=2), **ready)
        executor.pipeline.workers = dict(
            lm=SimpleNamespace(ready=lm), dit=SimpleNamespace(ready=dict(backend="pytorch", device="cuda"))
        )
        executor.pipeline.can_initialize = True
        executor.info["readiness"] = "ready"
        if adapter:
            executor.info.update(lora=adapter, dit_lora=adapter)
        executor.refresh_info()
        return executor

    def whole_song(self, name, target, *, backend="vllm", bits=8, staged=False, **values):
        module, _, loaded = target.rpartition(".")
        loaded = getattr(import_module(module), loaded)
        loaded = without_loading(loaded, backend=backend, bits=bits, staged=staged, device="cuda")
        return self.begun(name, (target, loaded), **values)

    def step15(self, name, lm="4B", dit="xl-sft", vae="official", **values):
        target = "acemusic.backend.step15.pipeline.StepPipeline"
        return self.whole_song(name, target, step_lm=lm, step_dit=dit, step_vae=vae, **values)

    def audiocpp(self, family, kind, mode="offline", **recipe):
        folder = self.folder / "models" / "audio.cpp"
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "weights.gguf").touch()
        config = dict(family=family, kind=kind, path="weights.gguf", backend="cpu", mode=mode, **recipe)
        name = f"{family}-{kind}"
        (folder / f"{name}.json").write_text(json.dumps(config), encoding="utf-8")
        # The recipe holds the path of the weights, which is another one in every test.
        from acemusic.backend import audiocpp

        read = audiocpp.recipe
        fixed = lambda *given: dict(read(*given), path="/models/weights.gguf")  # noqa: E731
        server = Mock(device="cpu", **{"start.return_value": {option["name"]: option for option in AUDIOCPP[family]}})
        return self.begun(
            f"audiocpp {name}",
            ("acemusic.backend.audiocpp.Server", Mock(return_value=server)),
            ("acemusic.backend.audiocpp.recipe", fixed),
            audiocpp=name,
        )

    def all(self):
        """Every model with what it is called in the recorded file."""
        adapter = dict(name="warm", scale=0.75, sha256="abc")
        yield "flash", self.flash("flash")
        yield "flash with adapters and filter", self.flash("flash 2", adapter=adapter, filtered=True, weight_precision="BF16")
        yield "ace-step-1.5", self.step15("step15")
        yield "ace-step-1.5 turbo", self.step15("step15 turbo", "0.6B", "turbo", "scragvae")
        yield "ace-step-1.0", self.whole_song("step10", "acemusic.backend.step10.pipeline.Step10Pipeline", backend=None, bits=None, step10=True)
        yield "yue2", self.whole_song("yue2", "acemusic.backend.yue2.native.NativePipeline", yue2=True)
        for version in ("acemusic1.0", "acemusic1.1-preview"):
            yield f"acemusic-api {version}", self.begun(version, api_model=version)
        for family, kind, mode, recipe in (
            ("ace_music", "music", "streaming", {}),
            ("ace_step", "music", "offline", {}),
            ("heartmula", "music", "offline", {}),
            ("yue2", "music", "offline", {}),
            ("stable_audio", "music", "offline", {}),
            ("minimax_h3", "sfx", "offline", {}),
            ("minimax_music3", "music", "offline", {}),
            ("moss_soundeffect", "sfx", "offline", {}),
            ("qwen3_tts", "tts", "streaming", {}),
            ("omnivoice", "tts", "offline", {}),
            ("pocket_tts", "tts", "offline", dict(voices=["alba", "lola"])),
            ("kokoro_tts", "tts", "offline", {}),
        ):
            yield f"audiocpp {family}", self.audiocpp(family, kind, mode, **recipe)


def asked(executor, options):
    """What a program or service outside is sent for these options, where the model is one."""
    told = getattr(executor.pipeline, "request", None) or getattr(executor.pipeline, "body", None)
    return told and told(options)


def short(value):
    """Long texts by their length: which one it was is known from the request."""
    if isinstance(value, dict):
        return {name: short(one) for name, one in value.items()}
    return f"{value[:8]}… ({len(value)} characters)" if isinstance(value, str) and len(value) > 1000 else value


def answer(executor, changes):
    def ask():
        # Speech, sounds and some music have no lyrics, and are not asked for any.
        silent = executor.info.get("supports_lyrics") is False
        values = {**PLAIN, **(dict(lyrics="") if silent else {}), **changes}
        result = executor.handle("normalize", values)
        sent = asked(executor, result["options"])
        # As the service reads it.
        return short(json.loads(json.dumps(result | (dict(sent=sent) if sent else {}))))

    return said(ask)


def differences(first, second):
    """The fields of ``second`` that are not as in ``first``, by their path; None for one that is gone."""
    found = {}
    for name in [*first, *(name for name in second if name not in first)]:
        one, other = first.get(name), second.get(name)
        if isinstance(one, dict) and isinstance(other, dict):
            found.update({f"{name}.{path}": value for path, value in differences(one, other).items()})
        elif one != other or (name in first) != (name in second):
            found[name] = other if name in second else "(none)"
    return found


def resumes(executor, options):
    """Whether a song that was heard for a second goes on without a latent of Flash."""
    def go_on():
        song = Computation(executor.root, options, "c" * 32, 1, Mock())
        song.append(0, np.full((48000, 2), 0.1, dtype="<f4"))
        song.timeline.committed = 48000
        song.save(status="paused")
        again = Computation(executor.root, options, "c" * 32, 1, Mock())
        again.load(song.checkpoint.name)
        return again.timeline.committed

    return said(go_on)


def recorded(name, executor):
    plain = answer(executor, {})
    answers, same = {}, []
    for request, changes in REQUESTS.items():
        got = answer(executor, changes)
        if isinstance(got, dict):
            got = differences(plain, got)
        if got == {}:
            same.append(request)
        else:
            answers[request] = got
    info = executor.capabilities()
    info.pop("warmup_seconds")
    info.pop("sampling_defaults")
    result = dict(info=info, plain=plain, same=same, answers=answers, resumes=resumes(executor, plain["options"]))
    if executor.model is not Flash:
        result["operations"] = {
            op: said(lambda: executor.handle(op, {"cancelled": Event(), "id": SONG, "caption": "x"})) for op in OPERATIONS
            # ACE-Step 1.5 would write.
            if op != "write_words" or op not in executor.model.operations
        }
    return json.loads(json.dumps(result))


def answers():
    with TemporaryDirectory() as folder:
        models = Models(folder)
        with models.stack:
            result = {name: recorded(name, executor) for name, executor in models.all()}
            # The recipes of ACE-Step 1.5 differ in what they are called and how they are sampled.
            recipes = itertools.product(("0.6B", "4B"), ("turbo", "sft", "xl-turbo", "xl-sft"), ("official", "scragvae"))
            plain = result["ace-step-1.5"]["plain"]
            result["recipes of ace-step-1.5"] = {
                " ".join(recipe): differences(plain, answer(models.step15(" ".join(recipe), *recipe), {})) for recipe in recipes
            }
            return result


class ModelReferenceTest(unittest.TestCase):
    maxDiff = 4000

    def test_every_model_answers_as_recorded(self):
        expected = json.loads(RECORDED.read_text(encoding="utf-8"))
        found = answers()
        self.assertEqual(list(found), list(expected))
        for model, parts in expected.items():
            for part, one in parts.items():
                with self.subTest(model=model, part=part):
                    if isinstance(one, dict):
                        self.assertEqual(found[model][part].keys(), one.keys())
                        for name, value in one.items():
                            with self.subTest(name=name):
                                self.assertEqual(found[model][part][name], value)
                    else:
                        self.assertEqual(found[model][part], one)


def write():
    """One line for each answer, so that a change of one is a change of one line."""
    def block(value, depth):
        if depth and isinstance(value, dict) and value:
            space = " " * (4 - depth)
            rows = ",\n".join(f"{space}{json.dumps(name, ensure_ascii=False)}: {block(one, depth - 1)}" for name, one in value.items())
            return f"{{\n{rows}\n{space[1:]}}}"
        return json.dumps(value, ensure_ascii=False)

    RECORDED.write_text(block(answers(), 3) + "\n", encoding="utf-8")


if __name__ == "__main__" and "--write" in sys.argv:
    write()
elif __name__ == "__main__":
    unittest.main()
