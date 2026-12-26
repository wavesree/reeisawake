"""The public site must keep the old homepage and a working remote policy."""
import os
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, "..", "docs")


class TestSite(unittest.TestCase):
    def read(self, *parts):
        with open(os.path.join(DOCS, *parts), encoding="utf-8") as f:
            return f.read()

    def test_homepage_is_the_old_design(self):
        page = self.read("index.html")
        self.assertIn('class="art"', page)
        self.assertIn("Watch it work", page)
        self.assertNotIn("awake.js", page)
        self.assertNotIn("awake.css", page)
        self.assertNotIn("next.css", page)
        self.assertNotIn('id="film"', page)
        self.assertNotIn("film/stays-awake.mp4", page)
        self.assertFalse(os.path.isfile(os.path.join(DOCS, "awake.js")))
        self.assertFalse(os.path.isfile(os.path.join(DOCS, "awake.css")))
        self.assertFalse(os.path.isfile(os.path.join(DOCS, "next.css")))

    def test_guard_demos_agree_on_a_home_wipe(self):
        page = self.read("index.html")
        self.assertIn("rm -rf ~", page)
        self.assertNotIn("rm -rf node_modules", page)
        self.assertIn("Deletes home folder or disk", page)

    def test_remote_policy_allows_its_scripts(self):
        page = self.read("remote", "index.html")
        self.assertIn("sha256-6I6KfeFQSarWlz+L1Cjzcp+0ciJiifuzxb0Wzmvqppw=", page)
        self.assertIn("sha256-gkIJaVI9p+VS3DDwwCJGjYhq2aUMter32YbF3D3Q9rI=", page)
