"""The native designer must work without a local generation service."""
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app
import motion


class MotionContractTests(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        storage = patch.multiple(app, DATA=root, PROJECTS=root/'projects')
        storage.start()
        self.addCleanup(storage.stop)
        self.pid = 'sample'
        self.folder = app.PROJECTS/self.pid
        self.meta = self.folder/'project.json'
        self.rows = [
            dict(page_index=0, motion_type='native_animation', purpose='标题'),
            dict(page_index=1, motion_type='static', purpose='数据', user_override=True),
        ]
        app.save_project(dict(id=self.pid, status='ready', pages=2, motion_strategy='native'))

    def test_only_documented_strategies_and_no_service_controls(self):
        self.assertEqual(motion.STRATEGIES, {'static', 'native'})
        self.assertEqual(motion.TYPES, {'static','none','native_animation'})
        for op in ('start-service','config','start','resume','cancel','cancel-plan','retry'):
            with self.subTest(op=op), self.assertRaisesRegex(ValueError, '不支持的操作'):
                app.Handler.action(None, '/api/motion/'+op, {'project':self.pid})
        for strategy in ('hybrid','retired',''):
            with self.assertRaisesRegex(ValueError, '未知动态策略'):
                motion.save_plan(self.pid, dict(strategy=strategy))
        with self.assertRaisesRegex(ValueError, '静态策略'):
            motion.save_plan(self.pid, dict(strategy='static', pages=self.rows))
        with self.assertRaisesRegex(ValueError, '未知页面'):
            motion.save_plan(self.pid, dict(pages=[dict(self.rows[0], motion_type='old_video'), self.rows[1]]))

    def test_only_native_fields_enter_the_plan_and_handoff(self):
        data = dict(strategy='native', accepted=True, extension_enabled=True,
                    pages=[dict(self.rows[0], first='a', last='b', prompt='old'), self.rows[1]])
        motion.save_plan(self.pid, data)
        handoff = motion.handoff(self.pid)
        self.assertEqual(set(handoff), {'plan', 'strategy', 'instructions'})
        self.assertEqual(handoff['strategy'], 'native')
        self.assertTrue(handoff['plan']['accepted'])
        self.assertEqual(set(handoff['plan']['pages'][0]),
                         {'page_index', 'motion_type', 'purpose', 'status', 'user_override'})
        self.assertFalse((self.folder/'motion/tasks').exists())
        self.assertFalse((app.DATA/'config').exists())

    def test_legacy_project_opens_without_rewriting_and_stale_jobs_do_not_block(self):
        p = app.read_json(self.meta)
        p.update(motion_strategy='hybrid')
        app.write_json(self.meta, p)
        stale = self.folder/'motion/tasks/old/task.json'
        app.write_json(stale, {'status':'unknown'})
        original = [(x.read_bytes(), x.stat().st_mtime_ns) for x in (self.meta,stale)]
        motion.recover()
        self.assertEqual(app.project(self.pid)['motion_strategy'], 'native')
        self.assertEqual(motion.plan(self.pid)['strategy'], 'native')
        self.assertEqual(original, [(x.read_bytes(), x.stat().st_mtime_ns) for x in (self.meta,stale)])
        motion.save_plan(self.pid, dict(strategy='static'))
        self.assertEqual(app.project(self.pid)['motion_strategy'], 'static')

    def test_legacy_unsupported_pages_require_review_and_retain_original_files(self):
        plan_file = self.folder/'motion/plan.json'
        app.write_json(plan_file, dict(strategy='hybrid', accepted=True, pages=[
            dict(self.rows[0], motion_type='old_video', prompt='old'), self.rows[1]]))
        original = plan_file.read_bytes()
        current = motion.plan(self.pid)
        self.assertTrue(current['needs_review'])
        self.assertFalse(current['accepted'])
        self.assertEqual(current['pages'][0]['motion_type'],'none')
        self.assertNotIn('prompt', current['pages'][0])
        with self.assertRaises(ValueError):
            motion.execute_plan(self.pid)
        with self.assertRaises(ValueError):
            motion.save_plan(self.pid, {'accepted':True})
        self.assertEqual(plan_file.read_bytes(),original)
        motion.save_plan(self.pid,dict(strategy='native',pages=self.rows,accepted=True))
        self.assertTrue(motion.plan(self.pid)['accepted'])

    def test_proposals_respect_the_selected_page_and_user_override(self):
        motion.save_plan(self.pid,dict(pages=self.rows))
        rel = 'motion/proposal.json'
        app.write_json(self.folder/rel, dict(accepted=True, pages=[
            dict(self.rows[0],purpose='改标题'),dict(self.rows[1],motion_type='native_animation')]))
        with self.assertRaisesRegex(ValueError,'用户指定'):
            motion.accept_draft(self.pid,rel)
        result = motion.accept_draft(self.pid,rel,only_page=0)
        self.assertFalse(result['accepted'])
        self.assertEqual(result['pages'][1]['motion_type'],'static')
        self.assertTrue(result['pages'][1]['user_override'])
        self.assertEqual(result['pages'][0]['purpose'],'改标题')

    def test_static_preview_and_native_exports_are_independent(self):
        motion.save_plan(self.pid,dict(strategy='static'))
        with patch('motion_export.start') as start:
            self.assertEqual(motion.begin(self.pid, auto_execute=False)['status'],'planned')
            start.assert_not_called()
            motion.begin(self.pid)
            start.assert_called_once_with(self.pid)
        self.assertTrue(motion.plan(self.pid)['accepted'])
        p = app.project(self.pid)
        p['motion_export']={'status':'running'}
        app.save_project(p)
        with self.assertRaisesRegex(ValueError,'等待'):
            motion.save_plan(self.pid,dict(strategy='native'))
        motion.recover()
        self.assertEqual(app.project(self.pid)['motion_export']['status'],'failed')

    def test_retry_replaces_only_obsolete_generated_instructions(self):
        request = dict(stage='deck', motion={'strategy':'hybrid', 'extension_enabled':True})
        header = '项目要求：保留原始文案和布局。'
        original = header + motion._SECTION + 'obsolete instructions'
        refreshed = motion.execution_brief(self.pid, request, original)
        self.assertEqual(refreshed, header + motion.task_section(request))
        self.assertNotIn('obsolete', refreshed)
        self.assertNotIn('extension_enabled', refreshed)
        self.assertEqual(request['motion']['strategy'], 'native')
        self.assertEqual(refreshed, motion.execution_brief(self.pid,request,refreshed))
        # A second retry reads the unchanged archived footer and the refreshed request.
        archived = header + motion._SECTION + '{"extension_enabled":true}'
        self.assertEqual(refreshed, motion.execution_brief(self.pid,request,archived))
