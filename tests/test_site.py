"""The public site must keep the slogan, the film, and a working remote policy."""
import os
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, "..", "docs")
SLOGAN = "Your laptop stays awake, so you don't have to."


class TestSite(unittest.TestCase):
    def read(self, *parts):
        with open(os.path.join(DOCS, *parts), encoding="utf-8") as f:
            return f.read()

    def test_slogan_is_on_the_pages(self):
        for parts in (("index.html",), ("guide", "index.html"), ("writeup", "index.html"), ("remote", "index.html")):
            self.assertIn(SLOGAN, self.read(*parts), parts)

    def test_film_is_on_the_homepage(self):
        page = self.read("index.html")
        self.assertIn('id="film"', page)
        self.assertIn("Real screens", page)
        self.assertNotIn("film/stays-awake.mp4", page)
        self.assertIn("film/mac-awake.jpg", page)

    def test_homepage_keeps_the_illustrated_hero(self):
        page = self.read("index.html")
        self.assertIn('class="art"', page)
        self.assertIn("Watch it work", page)
        self.assertNotIn('id="awakeStage"', page)
        self.assertNotIn('id="awakeGL"', page)
        self.assertNotIn('id="awakeField"', page)
        self.assertIn('id="howPlay"', page)
        self.assertIn('src="awake.js"', page)
        self.assertIn('href="awake.css"', page)
        self.assertTrue(os.path.isfile(os.path.join(DOCS, "awake.js")))
        self.assertTrue(os.path.isfile(os.path.join(DOCS, "awake.css")))

    def test_guard_demos_agree_on_a_home_wipe(self):
        page = self.read("index.html")
        self.assertIn("rm -rf ~", page)
        self.assertNotIn("rm -rf node_modules", page)
        self.assertIn("Deletes home folder or disk", page)
