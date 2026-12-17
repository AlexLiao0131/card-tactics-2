from pathlib import Path
import runpy
import unittest

script = Path(__file__).with_name("stamp-pages-entry.py")
stamp = runpy.run_path(str(script))["stamp"]

class PagesEntryTests(unittest.TestCase):
    def test_same_release_is_idempotent_and_new_release_changes_only_entry(self):
        original = (script.parent.parent / "index.html").read_bytes()
        one, two = "a"*40, "b"*40
        old = stamp(original, one)
        self.assertEqual(stamp(old, one), old)
        new = stamp(old, two)
        self.assertEqual(new.replace(b"?release=" + two.encode(), b"", 1), original)
        self.assertNotIn(b"?release=" + one.encode(), new)

    def test_missing_duplicate_or_invalid_stamps_refuse_build(self):
        tag = b'<script type="module" src="./js/main.js"></script>'
        for original, release in [(b'', "a"*40), (tag+tag, "a"*40), (tag, "not-a-commit")]:
            with self.assertRaises(ValueError):
                stamp(original, release)

if __name__ == "__main__":
    unittest.main()
