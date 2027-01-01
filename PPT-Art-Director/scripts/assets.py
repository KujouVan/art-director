"""Local resource commands. No workbench service or model required."""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from asset_catalog import Library, TYPES
from resource_store import ROOT_TYPES, inventory


def register(sub):
    inspect = sub.add_parser('inventory', help='按输入顺序匿名统计本地目录，不登记或读取文件内容')
    inspect.add_argument('folders', nargs='+')
    sub.add_parser('sources', help='列出本机来源与可用状态')
    search = sub.add_parser('search', help='查询工作台资源')
    search.add_argument('--query', default='')
    search.add_argument('--source', default='')
    search.add_argument('--type', dest='kind', default='', choices=TYPES)
    search.add_argument('--text', default='', help='逐字核对本次文案的字体覆盖')
    search.add_argument('--offset', type=int, default=0)
    search.add_argument('--limit', type=int, default=40)

    add = sub.add_parser('add', help='只读登记本机目录，不导入文件')
    add.add_argument('path')
    add.add_argument('--name', default='')
    add.add_argument('--type', dest='kind', default='auto', choices=ROOT_TYPES)
    for verb, help_text in [('refresh','检查来源变动'),('remove','仅解除登记'),('relocate','重新定位原目录'),
                            ('label','修改本地标签或使用许可'),('copy','将已授权文件放入独立演示副本')]:
        action = sub.add_parser(verb, help=help_text)
        action.add_argument('source')
        if verb in ('label','copy'):
            action.add_argument('id')
        if verb == 'relocate':
            action.add_argument('path')
        if verb == 'label':
            action.add_argument('--tags', nargs='*')
            action.add_argument('--note')
            action.add_argument('--approved', action=argparse.BooleanOptionalAction, default=None,
                                help='仅在用户已明确确认该文件允许随稿交付后使用')
        if verb == 'copy':
            action.add_argument('--deck', required=True, help='已有 index.html 的独立工作副本')


def execute(options):
    cmd = options.pop('cmd')
    if cmd == 'inventory':
        return inventory(options['folders'])
    lib = Library()
    return getattr(lib,cmd)(**options)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    register(parser.add_subparsers(dest='cmd', required=True))
    try:
        print(json.dumps(execute(vars(parser.parse_args())), ensure_ascii=False, indent=2))
    except (ValueError, OSError) as exc:
        parser.error(str(exc) if isinstance(exc, ValueError) else '目录暂不可读，请核对权限')


if __name__ == '__main__':
    main()
