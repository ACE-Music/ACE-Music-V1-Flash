"""A music model that does not exist, added to a copy of this repository with an entry in each of the
three tables (`MODELS` in song_model.py, `ALL` in music.rs, `MODELS` in song-options.js) and its class.
The copy is built, and its service lists the model, changes to it, checks requests and makes a song.

What fails here has to be fixed in the code that serves every model, not with a fourth place to
write a model down. Building takes a minute, so it runs only when asked for:
    ACEMUSIC_TEST_NEW_MODEL=1 python -m unittest discover -s src/tests -t src -p "test_new_model.py"
"""

import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
import urllib.request

import numpy as np
import soundfile

from tests import assistant_service
from tests.assistant_service import ROOT, ServiceTest

CLASS = """
import numpy as np

from .song_model import SongModel, assignment, audio_options


class Tone(SongModel):
    name = "tone-1"
    seconds = (2, 20)

    def __init__(self, args):
        pass

    def normalize(self, values):
        options = audio_options(values, *self.seconds)
        options["duration"] = options["duration"] or 3
        return assignment(options, values.get("batch"), model=self.name)

    def render(self, session):
        time = np.arange(session.options["duration"] * 48000) / 48000
        return np.stack([np.sin(2 * np.pi * 440 * time)] * 2, axis=1).astype("float32") / 4

    def close(self):
        pass
"""
PYTHON = '    "tone-1": Entry("tone", "acemusic.tone:Tone", FLAG),\n'
RUST = """pub static TONE: Music = Music {
    id: "tone-1",
    name: "Tone 1",
    source: Source::Parts {
        of: |_| Ok(Default::default()),
        check: |root, _, _| {
            anyhow::ensure!(root.join("tone").is_dir(), "Tone 1 is not here");
            Ok(())
        },
    },
    profile: Profile::Flash,
    choices: &[],
    flag: Some("tone"),
    alone: None,
    loras: Err("Tone 1 takes no LoRA"),
    without: &[],
    language_model: false,
    holds_memory: false,
    skills: &[],
    cover: |_| Cover::None("Tone 1 makes no covers"),
    summary: Some(|_| "Tone 1".into()),
    told: |_, _| ("Tone 1".into(), "one note".into()),
    card: Card {
        about: "One note.",
        license: "MIT",
        commercial: "yes",
        page: "https://example.com/tone",
    },
};

"""
PAGE = """  "tone-1": {
    name: () => ({label: "Tone 1"}),
    options: whole(2, 20),
    installed: (found) => found.tone ? [{}] : [],
    cover: () => ({}),
    whole: true,
    recipe: () => ({}),
    setup: () => null,
  },
"""
# What the page shows of a model, asked as app.js asks it.
SHOWN = """
const {page} = require(process.argv[1] + "/src/tests/web/modules.cjs");
page()("song-options.js").then(({installedChoices, modelName, modelOptions}) => {
  const [found, info] = JSON.parse(process.argv[2]);
  const choices = installedChoices(found, {}).map(({model}) => model);
  console.log(JSON.stringify([choices, modelName(info, (key) => key).label, Object.keys(modelOptions(info)).sort()]));
});
"""


@unittest.skipUnless(
    os.environ.get("ACEMUSIC_TEST_NEW_MODEL"), "it builds the program; ACEMUSIC_TEST_NEW_MODEL=1 runs it"
)
class NewModelTest(ServiceTest):
    @classmethod
    def setUpClass(cls):
        folder = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        cls.addClassCleanup(folder.cleanup)
        cls.copy = Path(folder.name).resolve() / "copy"
        for name in subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT, text=True).split("\0")[:-1]:
            if (ROOT / name).is_file():
                (cls.copy / name).parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(ROOT / name, cls.copy / name)
        (cls.copy / "acemusic/tone.py").write_text(CLASS, encoding="utf-8")
        cls.insert("acemusic/song_model.py", '    "flash": Entry(', PYTHON)
        cls.insert("src/crates/acemusic/src/music.rs", "/// In the order they are offered.", RUST)
        cls.insert("src/crates/acemusic/src/music.rs", "&AUDIO_CPP];", "&TONE, ")
        cls.replace("src/crates/acemusic/src/music.rs", "[&Music; 6]", "[&Music; 7]")
        cls.insert("src/web/song-options.js", "  // One of the models of audio.cpp.", PAGE)
        # Beside the program of this repository, so that its libraries need not be built again.
        cls.insert(
            "src/crates/acemusic/Cargo.toml", "[dependencies]", '[[bin]]\nname = "new-model"\npath = "src/main.rs"\n\n'
        )
        subprocess.run(
            ["cargo", "build", "--locked", "--bin", "new-model"],
            cwd=cls.copy,
            env=dict(os.environ, CARGO_TARGET_DIR=str(ROOT / "target")),
            check=True,
        )
        for name, value in (("ROOT", cls.copy), ("BINARY", assistant_service.BINARY.with_stem("new-model"))):
            before = getattr(assistant_service, name)
            setattr(assistant_service, name, value)
            cls.addClassCleanup(setattr, assistant_service, name, before)

    @classmethod
    def replace(cls, name, old, new):
        text = (cls.copy / name).read_text(encoding="utf-8")
        assert text.count(old) == 1, (name, old)
        (cls.copy / name).write_text(text.replace(old, new), encoding="utf-8")

    @classmethod
    def insert(cls, name, before, text):
        cls.replace(name, before, text + before)

    def listed(self):
        return next(one for one in self.call("/api/models")["models"] if one["id"] == "tone-1")

    def test_three_entries_are_all_that_a_new_model_needs(self):
        self.prepare()
        # Flash stays the script that the tests of the service have; the new model gets the real engine.
        script = assistant_service.ENGINE.replace("--api-model", "--tone")
        (self.root / "engine/sitecustomize.py").write_text(script, encoding="utf-8")
        self.serve("--models", str(self.models))

        # It is in the list, and can be chosen once its weights are there.
        self.assertEqual([self.listed()[key] for key in ("name", "installed", "used")], ["Tone 1", False, False])
        launch = dict(mode="auto", model="tone-1")
        change = dict(models=str(self.models), audio=str(self.root / "audio"), launch=launch)
        self.assertEqual(self.call("/api/settings", change)["error"], "Tone 1 is not here")
        (self.models / "tone").mkdir()
        self.assertTrue(self.listed()["installed"])
        self.assertNotIn("error", self.call("/api/settings", change))
        info = self.wait(
            lambda: (now := self.info()) and now.get("model") == "tone-1" and now["readiness"] == "ready" and now
        )
        self.assertTrue(self.listed()["used"])

        # The page knows it by what the service tells.
        found = self.call("/api/models/installed")
        shown = subprocess.check_output(["node", "-e", SHOWN, str(self.copy), json.dumps([found, info])], text=True)
        choices, *told = json.loads(shown)
        self.assertIn("tone-1", choices)
        self.assertEqual(told, ["Tone 1", ["duration", "max_duration", "seed"]])

        # It refuses by its own limits, and what it does not say it can do.
        song = dict(caption="One note", lyrics="", seed=1)
        for wish, answer in (
            (dict(duration=60), "Choose a duration of 2–20 whole seconds"),
            (dict(think=False), "Generation without thinking requires ACE-Step 1.5"),
        ):
            self.assertEqual(self.call("/api/sessions", song | wish)["error"], answer)

        song = self.call("/api/sessions", song | dict(duration=4))["id"]
        made = self.wait(lambda: (one := self.call(f"/api/sessions/{song}"))["status"] == "complete" and one)
        self.assertEqual(made["options"]["model"], "tone-1")
        with urllib.request.urlopen(f"http://127.0.0.1:{self.port}/api/sessions/{song}/wav") as file:
            sound, rate = soundfile.read(io.BytesIO(file.read()))
        self.assertEqual((sound.shape, rate), ((4 * 48000, 2), 48000))
        # The loudest of its frequencies, a quarter of a hertz apart.
        self.assertEqual(np.abs(np.fft.rfft(sound[:, 0])).argmax() / 4, 440)


if __name__ == "__main__":
    unittest.main()
