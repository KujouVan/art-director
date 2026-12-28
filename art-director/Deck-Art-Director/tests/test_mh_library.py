"""Offline tests for the shared reference picker and agent handoff."""
import json
import io
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from scripts import mh_library as hub


class HubTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        p = patch.object(hub, "CACHE", self.root / "cache")
        p.start()
        self.addCleanup(p.stop)

    def test_selections_and_fixed_versions(self):
        ref = hub.BASE + "abc?version=123"
        choice = hub.options(dict(mode="pick", local=["one"], templates=[ref, ref]), ["one"])
        self.assertEqual(choice["templates"], [ref])
        self.assertEqual(choice["local"], ["one"])
        self.assertEqual(hub.normalize("abc"), hub.BASE + "abc")
        for bad in ("file:///abc", "https://example.org/templates/t/abc", "foo?x=y", "--help",
                    "abc?version=x&version=y", "abc/../abc", "hello;exit"):
            with self.assertRaises(ValueError):
                hub.parse_link(bad)
        for invalid in (dict(mode="pick"), dict(mode="auto", online=False, useLocal=False),
                        dict(mode="link", templates=["x"] * 4), dict(mode="pick", local=["missing"])):
            with self.assertRaises(ValueError):
                hub.options(invalid, [])

    def test_automatic_selection_never_sends_private_content(self):
        with patch.object(hub, "browse", return_value={"items": []}) as search:
            hub.auto_candidates({"title":"秘密的新品","notes":"科技 蓝色 Q7","text":"private@email"})
        first = search.call_args_list[0].kwargs
        self.assertEqual(first["purpose"], "product")
        self.assertEqual(first["styles"], "tech")
        self.assertNotRegex(str(search.call_args_list), "秘密|Q7|private")

    def test_no_network_in_local_and_free_modes(self):
        with patch.object(hub, "browse", side_effect=AssertionError), patch.object(hub, "asset", side_effect=AssertionError):
            result = hub.prepare(self.root / "free", {"motion_refs": {"mode":"free"}})
            self.assertFalse(result["local"] or result["sampled"])
            local = hub.prepare(self.root / "local", {"motion_refs": {"mode":"auto","online":False}})
            self.assertFalse(local["sampled"])
            self.assertTrue(local["local"])

    def test_default_and_legacy_automatic_briefs_cannot_call_mh(self):
        with patch.object(hub, "cli", side_effect=AssertionError), patch.object(hub, "browse", side_effect=AssertionError), \
                patch.object(hub, "asset", side_effect=AssertionError), patch.object(hub, "resolve", side_effect=AssertionError):
            for n, brief in enumerate([{},
                                      {"id":"w-prev", "motion_refs":{"mode":"link","templates":["abc"]}},
                                      {"id":"w-back", "motion_refs":{"mode":"auto","online":True,"scope":["ending"]}},
                                      {"id":"w-pick", "motion_refs":{"mode":"pick","templates":["abc"],"online":True}}, {"motion_refs": {"scope":["ending"]}},
                                      {"id":"w-old", "motion_refs":{"mode":"auto","online":True,"useLocal":True}},
                                      {"motion_refs":{"online":False,"scope":["opening"],"templates":["abc"]}}]):
                result = hub.prepare(self.root / str(n), brief)
                self.assertFalse(result["online"] or result["scope"] or result["candidates"])
                self.assertTrue(result["local"])
            with patch.object(sys,"argv",["mh_library.py","prepare","--out",str(self.root / "default")]), \
                    patch("sys.stdout",new_callable=io.StringIO) as handle:
                hub.main()
                self.assertFalse(json.loads(handle.getvalue())["online"])

    def test_scoped_opt_in_and_cli(self):
        self.assertEqual(hub.options({"online":True}, [])["scope"], ["opening"])
        self.assertEqual(hub.options({"mode":"link","templates":["abc"]}, [])["scope"], ["opening"])
        for bad in ([], "opening", ["opening","unknown"], [None], [{}]):
            with self.assertRaises(ValueError):
                hub.options({"online":True,"scope":bad}, [])
        with self.assertRaises(ValueError):
            hub.options({"mode":"link","online":False,"templates":["abc"]}, [])
        with patch.object(sys,"argv",["mh_library.py","prepare","--out",str(self.root / "on"),
                                      "--online","--scope","ending,opening,ending"]), \
                patch.object(hub, "browse", return_value={"items":[]}) as search, \
                patch("sys.stdout",new_callable=io.StringIO) as handle:
            hub.main()
            self.assertEqual(json.loads(handle.getvalue())["scope"],["opening","ending"])
            self.assertEqual(search.call_args_list[0].kwargs["purpose"],"packaging")

    def test_explicit_choice_skips_automatic_search(self):
        link = hub.BASE + "one?version=two"
        refs = dict(mode="link", templates=[link], online=True, scope=["ending"])
        with patch.object(hub, "auto_candidates", side_effect=AssertionError), \
                patch.object(hub, "asset", side_effect=OSError), patch.object(hub, "cached_row", return_value=None), \
                patch("scripts.style_ref.collect", return_value={"references":[{"link":link}],"errors":[]}) as collect:
            result = hub.prepare(self.root / "link", {"motion_refs":refs})
            self.assertEqual(result["sampled"], [link])
            self.assertEqual(collect.call_args.args[0].mh_scope, ["ending"])

    def test_cli_unavailable(self):
        with patch.object(hub, "cli", side_effect=OSError):
            choice = hub.prepare(self.root / "offline", {"motion_refs":{"online":True}})
        self.assertTrue(choice["warning"])
        self.assertEqual(choice["sampled"], [])
        self.assertTrue((self.root / "offline/selection.json").is_file())

    def test_cached_catalog_and_content(self):
        row = dict(id="t", versionId="v", title="Demo", coverUrl="not-trusted", previewVideoUrl="not-trusted")
        with patch.object(hub, "cli", return_value=["mh"]), patch.object(hub.subprocess,"run") as proc:
            proc.return_value.stdout=json.dumps({"items":[row]})
            item=hub.browse()["items"][0]
            self.assertEqual(item["video"], "/api/studio/mh-video/v")
            self.assertEqual(item["fixedLink"], hub.BASE+"t?version=v")
            hub.browse()
            proc.assert_called_once()
            proc.side_effect=OSError
            self.assertTrue(hub.browse(refresh=True)["warning"])
            self.assertTrue(hub.browse()["items"])
        with self.assertRaises(ValueError):
            hub.asset("../../somewhere")
        with self.assertRaises(ValueError):
            hub.MediaRedirect().redirect_request(None,None,None,None,None,"https://example.org/file")
