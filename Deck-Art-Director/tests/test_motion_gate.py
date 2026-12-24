"""Fast regression tests for the browser report's publication policy."""
from pathlib import Path
import sys
import tempfile
import unittest
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from verify_deck import assess_motion, matches_sample, peak_pixels


def report(pixels, canvas=False):
    return {
        "ok": True,
        "motion": {"ok": True, "checks": [
            {"page": 1, "step": 0, "changed": False, "canvasChanged": False},
            {"page": 2, "step": 0, "changed": canvas, "canvasChanged": canvas},
        ]},
        "samples": [{"kind": "segment", "sheet": "P2-S0.png", "page": 2, "step": 0,
                      "changedPixels": pixels, "repeatablePixels": True}],
    }


class MotionGateTests(unittest.TestCase):
    def test_online_contact_sheet_scope(self):
        pages = [{"kind":"segment", "page":p} for p in (1,2,3)] + [{"kind":"transition"}]
        for scope, hits in [(["opening","ending"],[0,2]), (["ending"],[2]), (["content"],[1]),
                            (["chapters"],[3]), (None,[0,1,2,3]), ([],[])]:
            self.assertEqual([i for i,s in enumerate(pages) if matches_sample(scope,s,3)],hits)
        self.assertTrue(matches_sample(["ending"],pages[0],1))
        self.assertFalse(matches_sample(["content"],pages[0],1))

    def test_empty_clip_does_not_count_as_motion(self):
        for policy, ok in [("dynamic", False), ("layout", True), ("static", True)]:
            r = report(0)
            assess_motion(r, policy)
            self.assertEqual(r["ok"], ok)
            self.assertFalse(r["motion"]["checks"][1]["changed"])

    def test_loop_and_static_reading_page(self):
        with tempfile.TemporaryDirectory() as tmp:
            frames = []
            for i, color in enumerate(["black", "white", "black"]):
                frames.append({"file": f"{i}.png"})
                Image.new("RGB", (32, 32), color).save(Path(tmp) / frames[-1]["file"])
            r = report(peak_pixels(Path(tmp), frames), canvas=True)
            assess_motion(r, "dynamic", {(2, 0)})
            self.assertTrue(r["ok"])
            self.assertFalse(r["motion"]["checks"][0]["changed"])

    def test_title_cannot_mask_frozen_canvas(self):
        r = report(25000)
        assess_motion(r, "dynamic", {(2, 0)})
        self.assertFalse(r["ok"])
        self.assertIn("Canvas", str(r["motion"]["issues"]))

    def test_rewind_or_autoplay_failure_blocks_publication(self):
        for failure in ["rewind", "playback", "missing"]:
            r = report(32000)
            if failure == "rewind":
                r["samples"][0]["repeatablePixels"] = False
            elif failure == "playback":
                r["playback"] = {"ok": False}
            else:
                r["samples"].clear()
            assess_motion(r, "dynamic")
            self.assertFalse(r["ok"])
            self.assertTrue(r["motion"]["issues"])
