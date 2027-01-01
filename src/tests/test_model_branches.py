"""How often the shared code asks which music model it is dealing with. It may only become less.

A model says what it is in one place for each language: its class in Python, its entry in Rust and
on the page. Code that serves all of them reads that and does not ask for a name; a condition with
the name of a model is how one rule came to be written many times, each time a little differently.

When the number of a part has become smaller, write it down with
    PYTHONPATH=src python -m tests.test_model_branches --write
which never makes one larger.
"""

import json
from pathlib import Path
import re
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
RECORDED = Path(__file__).parent / "reference" / "model_branches.json"

# Each part of the program, and what in it belongs to one model alone and may say so.
PARTS = {
    "acemusic": ("*.py", ("backend/yue2/", "backend/step10/", "backend/step15/", "backend/acemusic_api.py")),
    "src/crates/acemusic/src": ("*.rs", ("audio_catalog.rs", "audio_engine.rs", "audio_models.rs")),
    "src/desktop/src-tauri/src": ("*.rs", ()),
    "src/web": ("*.js", ()),
}
MODEL = re.compile(
    r"""audio_?cpp|yue_?2|step_?1[05]|step_(?:dit|lm|vae)\b|api_model|ace-?step|acemusic-api|heartmula|ace_music\b
    |\b(?:STEP|STEP10|API|YUE2)_MODEL\b|(?:flash|online|whole|step|cpp)Model\b|songs_online|["']flash["']""",
    re.IGNORECASE | re.VERBOSE,
)
CONDITION = {
    ".py": re.compile(r"\b(?:if|elif|while|and|or|not|in|assert|case)\b|[=!]="),
    ".rs": re.compile(r"\b(?:if|while|match|matches!|filter|is_some_and|then|then_some)\b|[=!]=|=>|&&|\|\|"),
    ".js": re.compile(r"\b(?:if|while|case|includes)\b|[=!]=|&&|\|\||\?"),
}
COMMENT = {".py": re.compile(r"(?:^|\s)#.*"), ".rs": re.compile(r"(?:^|\s)//.*"), ".js": re.compile(r"(?:^|\s)//.*")}


def branches(path):
    """The lines with a condition in which a model is named."""
    text = path.read_text(encoding="utf-8")
    if path.suffix == ".py":
        text = re.sub(r'"""(?:.|\n)*?"""', "", text)
    elif path.suffix == ".rs":
        text = re.split(r"^#\[cfg\(test\)\]\nmod \w+ \{", text, maxsplit=1, flags=re.MULTILINE)[0]
    lines = (COMMENT[path.suffix].sub("", line) for line in text.splitlines())
    return sum(1 for line in lines if MODEL.search(line) and CONDITION[path.suffix].search(line))


def counted():
    """For each part, the files with such lines and how many."""
    result = {}
    for part, (pattern, own) in PARTS.items():
        files = {path.relative_to(ROOT / part).as_posix(): path for path in (ROOT / part).rglob(pattern)}
        found = {name: branches(path) for name, path in sorted(files.items()) if not name.startswith(own)}
        result[part] = {name: count for name, count in found.items() if count}
    return result


class ModelBranchesTest(unittest.TestCase):
    def test_no_more_conditions_name_a_model(self):
        recorded = json.loads(RECORDED.read_text(encoding="utf-8"))
        found = counted()
        self.assertEqual(list(found), list(recorded))
        for part, files in found.items():
            with self.subTest(part):
                most = sorted(files.items(), key=lambda one: -one[1])
                self.assertLessEqual(
                    sum(files.values()), recorded[part],
                    f"more conditions name a model; let the model say what it can do instead. By file: {most}",
                )
                self.assertEqual(
                    sum(files.values()), recorded[part],
                    "fewer conditions name a model: write it down with python -m tests.test_model_branches --write",
                )


if __name__ == "__main__":
    if "--write" in sys.argv:
        before = json.loads(RECORDED.read_text(encoding="utf-8")) if RECORDED.exists() else {}
        now = {part: sum(files.values()) for part, files in counted().items()}
        RECORDED.write_text(json.dumps({part: min(count, before.get(part, count)) for part, count in now.items()}, indent=1) + "\n")
    else:
        unittest.main()
