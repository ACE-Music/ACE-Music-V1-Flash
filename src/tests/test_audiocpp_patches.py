import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def installer():
    spec = importlib.util.spec_from_file_location("audiocpp_install", ROOT / "src/tools/audiocpp/install.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class PatchesTest(unittest.TestCase):
    def test_every_patch_was_checked_against_the_pinned_revision(self):
        install = installer()
        for patch in install.PATCHES:
            with self.subTest(patch=patch):
                self.assertEqual(
                    install.checked_revision(patch),
                    install.PIN,
                    f"PIN moved: run `python src/tools/audiocpp/install.py --check-patches`, fix {patch} "
                    "if it no longer applies, then set its first line to the new PIN",
                )

    def test_the_patches_are_the_files_in_the_folder(self):
        install = installer()
        self.assertEqual(sorted(install.PATCHES), sorted(p.name for p in (ROOT / "src/tools/audiocpp").glob("*.patch")))


if __name__ == "__main__":
    unittest.main()
