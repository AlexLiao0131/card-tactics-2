from pathlib import Path
import runpy
import unittest
import tempfile

script = Path(__file__).with_name("stamp-pages-entry.py")
entry_tools = runpy.run_path(str(script))
stamp = entry_tools["stamp"]
stamp_public_entries = entry_tools["stamp_public_entries"]
PUBLIC_ENTRIES = entry_tools["PUBLIC_ENTRIES"]

class PagesEntryTests(unittest.TestCase):
    def test_same_release_is_idempotent_and_new_release_changes_only_entry(self):
        original = (script.parent.parent / "index.html").read_bytes()
        one, two = "a"*40, "b"*40
        old = stamp(original, one)
        self.assertEqual(stamp(old, one), old)
        new = stamp(old, two)
        self.assertEqual(new.replace(b"?release=" + two.encode(), b"", 1), original)
        self.assertNotIn(b"?release=" + one.encode(), new)

    def test_every_public_entry_is_stamped_to_same_release(self):
        root = script.parent.parent
        previous, current = "a"*40, "b"*40
        with tempfile.TemporaryDirectory() as td:
            site = Path(td)
            originals = {name: (root / name).read_bytes() for name in PUBLIC_ENTRIES}
            for name, original in originals.items():
                self.assertNotIn(b'?release=', original, name)
                (site / name).write_bytes(stamp(original, previous))
            stamp_public_entries(site, current)
            for name, original in originals.items():
                self.assertEqual((site / name).read_bytes(), stamp(original, current), name)
            (site / PUBLIC_ENTRIES[-1]).write_bytes(b'invalid')
            before = (site / PUBLIC_ENTRIES[0]).read_bytes()
            with self.assertRaises(ValueError):
                stamp_public_entries(site, previous)
            self.assertEqual((site / PUBLIC_ENTRIES[0]).read_bytes(), before)

    def test_missing_duplicate_or_invalid_stamps_refuse_build(self):
        tag = b'<script type="module" src="./js/main.js"></script>'
        for original, release in [(b'', "a"*40), (tag+tag, "a"*40), (tag, "not-a-commit")]:
            with self.assertRaises(ValueError):
                stamp(original, release)

    def test_public_campaign_menu_has_only_story_and_resume(self):
        root=script.parent.parent
        for name in ("index.html","index.zh.playtest.html","index.en.playtest.html","index.ja.playtest.html"):
            page=(root/name).read_text(encoding="utf-8")
            self.assertNotIn('id="campaignPrototype"',page,name)
            self.assertIn('id="campaignPalaceEscape"',page,name)
            self.assertIn('id="campaignResume"',page,name)
            self.assertIn('id="campaignWorldScreen"',page,name)
        self.assertNotIn('$("campaignPrototype")',(root/"js/shell-ui.js").read_text(encoding="utf-8"))

    def test_four_public_entries_link_a_real_scoped_favicon(self):
        root=script.parent.parent
        icon=root/"assets/ui/ct2-favicon.svg"
        self.assertTrue(icon.is_file())
        self.assertIn('viewBox="0 0 64 64"', icon.read_text(encoding="utf-8"))
        for name in ("index.html","index.zh.playtest.html","index.en.playtest.html","index.ja.playtest.html"):
            page=(root/name).read_text(encoding="utf-8")
            self.assertEqual(page.count('rel="icon"'),1,name)
            self.assertIn('href="./assets/ui/ct2-favicon.svg"',page,name)

if __name__ == "__main__":
    unittest.main()
