"""Page-level planning and export for static and native PowerPoint slides."""
import json
from pathlib import Path
import time

STRATEGIES = {'static', 'native'}
TYPES = {'static', 'none', 'native_animation'}


def app():
    import app as module
    return module


def project_settings(p):
    """Normalize old metadata in memory. Opening a deck must not rewrite it."""
    p.pop('comfyui_extension', None)
    if 'motion_strategy' in p and p['motion_strategy'] not in STRATEGIES:
        p['motion_strategy'] = 'native'
    return p


def busy(project):
    return any(project.get(key, {}).get('status') in ('running', 'exporting')
               for key in ('motion_export', 'motion_pipeline'))


def plan(pid):
    p = app().project(pid)
    saved = app().read_json(app().PROJECTS / pid / 'motion/plan.json', {})
    strategy = saved.get('strategy', p.get('motion_strategy', 'native'))
    if strategy not in STRATEGIES:
        strategy = 'native'
    result = {k: saved[k] for k in ('updated_at', 'acceptance_source') if k in saved}
    result.update(strategy=strategy, accepted=bool(saved.get('accepted')), pages=[])
    rows = saved.get('pages')
    if rows is None:
        rows = [dict(page_index=i, motion_type='static', purpose='尚待规划', user_override=False)
                for i in range(p.get('pages', 0))]
    for row in rows:
        item = {k: row[k] for k in ('page_index', 'motion_type', 'purpose', 'status', 'user_override') if k in row}
        if item.get('motion_type') not in TYPES:
            # Older plans may require unavailable media. Never mark a substitute approved.
            result.update(needs_review=True, accepted=False, acceptance_source=None)
            item.update(motion_type='none', user_override=False, purpose='旧方案需重新选择动画方式')
        result['pages'].append(item)
    return result


def check_pages(rows, count):
    if (not isinstance(rows, list) or len(rows) != count
            or any(not isinstance(row, dict) or type(row.get('page_index')) is not int for row in rows)
            or {row['page_index'] for row in rows} != set(range(count))):
        raise ValueError('页码必须完整且不重复')


def save_plan(pid, data, from_agent=False):
    with app().project_lock(pid):
        p = app().project(pid)
        if p.get('status') == 'running' and not from_agent:
            raise ValueError('请等待动态规划完成后修改策略')
        if busy(p):
            raise ValueError('请等待当前动态导出完成')
        old = plan(pid)
        if old.get('needs_review') and (from_agent or 'pages' not in data):
            raise ValueError('请先在动态设计中核对旧版逐页方案')
        strategy = data.get('strategy', old['strategy'])
        if strategy not in STRATEGIES:
            raise ValueError('未知动态策略')
        rows = data.get('pages', old['pages'])
        check_pages(rows, p['pages'])
        clean = []
        for row in rows:
            kind = row.get('motion_type')
            if kind not in TYPES:
                raise ValueError('未知页面动画方式')
            if strategy == 'static' and kind == 'native_animation':
                raise ValueError('静态策略不能包含动画')
            clean.append(dict(page_index=row['page_index'], motion_type=kind,
                              purpose=str(row.get('purpose', '')), status='planned',
                              user_override=bool(row.get('user_override'))))
        accepted = bool(data.get('accepted')) and not from_agent
        result = dict(strategy=strategy, pages=clean, accepted=accepted, updated_at=time.time(),
                      acceptance_source=data.get('acceptance_source', 'user_selected_plan') if accepted else None)
        app().write_json(app().PROJECTS / pid / 'motion/plan.json', result)
        p['motion_strategy'] = strategy
        app().save_project(p)
        return result


def accept_draft(pid, relative, only_page=None):
    """A proposal cannot approve itself or overwrite an explicit page choice."""
    draft = app().read_json(app().safe(app().PROJECTS / pid, relative))
    if not isinstance(draft, dict):
        raise ValueError('动态规划没有返回有效 JSON')
    previous = plan(pid)
    proposed = draft.get('pages', [])
    check_pages(proposed, len(previous['pages']))
    old = {r['page_index']: r for r in previous['pages']}
    rows = []
    for candidate in proposed:
        row = dict(candidate)
        prior = old[row['page_index']]
        if only_page is not None and row['page_index'] != only_page:
            rows.append(prior)
            continue
        if prior.get('user_override') and row.get('motion_type') != prior['motion_type']:
            raise ValueError('动态规划改变了用户指定的页面方式，请重新规划')
        row['user_override'] = prior.get('user_override', False)
        rows.append(row)
    return save_plan(pid, {'strategy':previous['strategy'], 'pages':rows}, from_agent=True)


def handoff(pid):
    current = plan(pid)
    return {'strategy':current['strategy'], 'plan':current,
            'instructions':'static 保持静态。native 使用 PowerPoint 原生动画，按内容安排逐页节奏，保留用户指定的页面方式。'}


_SECTION = '\n动态设计策略（与静态美术 Hybrid 无关）：\n'


def task_section(request):
    text = _SECTION + json.dumps(request['motion'], ensure_ascii=False, indent=2)
    if request['stage'] == 'motion':
        text += """
当前只规划 PowerPoint 逐页动画。根据内容选择 static、none 或 native_animation，静态策略不得添加动画。保留用户指定的逐页方式和未要求修改的页面。
写 motion/proposal.json，每页恰好一项，页码从 0 开始。示例 {"pages":[{"page_index":0,"motion_type":"native_animation","purpose":"标题先入场，再展示数据"}]}。
只提交方案，结果 output 填 motion/proposal.json，covers 填 []。不要改动原稿或确认状态，导出由工作台执行。"""
    return text


def execution_brief(pid, request, brief):
    """Retried jobs can carry obsolete instructions in the generated footer."""
    previous = request.get('motion') or {}
    prefix, marker, footer = brief.rpartition(_SECTION)
    if ('extension_enabled' not in previous and '"extension_enabled"' not in footer
            and previous.get('strategy', 'native') in STRATEGIES):
        return brief
    if not marker:
        raise ValueError('旧任务缺少动态策略标记，请按当前设计选项重新创建任务')
    request['motion'] = handoff(pid)
    return prefix + task_section(request)


def begin(pid, instruction='', page_index=None, auto_execute=True):
    p = app().project(pid)
    if busy(p):
        raise ValueError('请等待当前动态导出完成')
    if page_index is not None and page_index not in range(p['pages']):
        raise ValueError('页码无效')
    pl = plan(pid)
    if pl.get('needs_review'):
        raise ValueError('请先在动态设计中核对旧版逐页方案')
    if pl['strategy'] == 'static':
        if not auto_execute:
            return {'status':'planned', 'message':'静态方案已就绪，可逐页检查后制作'}
        save_plan(pid, {**pl, 'accepted':True})
        return execute_plan(pid)
    if page_index is not None:
        instruction = f'仅调整第 {page_index+1} 页的动态设计，其他页的方案全部保留。\n' + instruction
    job = app().create_job(pid, 'motion', instruction=instruction)
    file = Path(job['task_path']).parent / 'request.json'
    request = app().read_json(file)
    request.update(motion_auto_execute=bool(auto_execute), motion_page=page_index,
                   motion_authorization='user_requested_art_director_design')
    app().write_json(file, request)
    import executor
    if not executor.capability()['available']:
        p = app().project(pid)
        p.update(status='execution_blocked', error='后台执行入口不可用，可在当前聊天继续已保存的规划任务。')
        app().save_project(p)
        return {'status':'blocked', 'message':p['error'], 'task_path':job['task_path']}
    executor.start(pid)
    return {'status':'planning', 'message':'Art Director 正在规划逐页动画'}


def execute_plan(pid):
    import motion_export
    return motion_export.start(pid)


def recover():
    """Keep interrupted exports visible without touching inactive project files."""
    for file in app().PROJECTS.glob('*/project.json'):
        project = app().read_json(file)
        if busy(project):
            for field in ('motion_export', 'motion_pipeline'):
                if project.get(field, {}).get('status') in ('running', 'exporting'):
                    project[field].update(status='failed', error='工作台重启中断，已生成文件保留')
            app().write_json(file, project)
