"""The project gallery is a read-only view of original presentations."""
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from PIL import Image

import app
import art_studio
from scripts import project_previews as previews


class ProjectPreviews(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.deck = self.root / "decks" / "本地演示"
        self.deck.mkdir(parents=True)
        self.index = self.deck / "index.html"
        self.index.write_text("<section>one</section>", encoding="utf8")
        data = patch.object(app, "DATA", self.root)
        data.start()
        self.addCleanup(data.stop)
        self.key = next(art_studio.existing())[0]

    def test_missing_and_stale_posters(self):
        with patch.object(previews, "capture") as run:
            self.assertIsNone(art_studio.listing()[0]["poster"])
            run.assert_not_called()
        folder = previews.directory(self.key)
        folder.mkdir(parents=True)
        (folder / "cover.webp").write_bytes(b"still")
        self.assertFalse(art_studio.listing()[0]["poster"]["motion"])
        (folder / "motion.webp").write_bytes(b"frames")
        self.assertTrue(art_studio.listing()[0]["poster"]["motion"])
        later = (folder / "cover.webp").stat().st_mtime + 10
        os.utime(self.index, (later, later))
        self.assertIsNone(art_studio.listing()[0]["poster"])

    def test_asset_replaced_without_html_change_expires_poster(self):
        folder = previews.directory(self.key)
        folder.mkdir(parents=True)
        assets = self.deck / "assets"
        assets.mkdir()
        image = assets / "a.png"
        image.write_bytes(b"previous")
        (folder/"cover.webp").write_bytes(b"still")
        (folder/"inputs.txt").write_text(previews.inputs(self.deck)[0],'ascii')
        self.assertIsNotNone(previews.describe(self.key,self.deck))
        image.write_bytes(b"replaced image")
        self.assertIsNone(previews.describe(self.key,self.deck))
        with self.assertRaisesRegex(ValueError, "过期"):
            art_studio.get(None, "/api/studio/poster/"+self.key+"/cover.webp")

    def test_reject_out_of_scope_files(self):
        for key, name in [(self.key, "../index.html"), ("../project", "cover.webp"),
                          (self.key,"index.html"), (None, "cover.webp")]:
            with self.subTest(key=key, name=name), self.assertRaises(ValueError):
                previews.image(key, name)
        with self.assertRaises(ValueError):
            art_studio.post("/api/studio/render-poster", {"id":"d-1234"})

    def test_sampling_explicit_only_outside_the_deck(self):
        def simulate(cmd, **kwargs):
            work = Path(cmd[4])
            self.assertEqual(Path(cmd[3]), self.deck)
            for i in ["cover", *range(24)]:
                Image.new("RGB", (48, 27), "red").save(work / f"{i}.jpg")
            return previews.subprocess.CompletedProcess(cmd, 0)
        (self.root / "scripts").mkdir()
        (self.root / "scripts/edge.mjs").touch()
        with patch.object(art_studio, "DECK", self.root), patch.object(
            previews.shutil, "which", return_value="node"
        ), patch.object(previews.subprocess, "run", side_effect=simulate):
            result = art_studio.post("/api/studio/render-poster", {"id":self.key})
        self.assertTrue(result["motion"])
        with Image.open(previews.directory(self.key) / "motion.webp") as image:
            self.assertEqual(image.size, (432 * 6, 243 * 4))
        self.assertEqual([f.name for f in self.deck.iterdir()], ["index.html"])
        self.assertEqual(self.index.read_text("utf8"), "<section>one</section>")
        self.assertEqual([name for name, _ in art_studio.files(self.deck)], ["index.html"])
