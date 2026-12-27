import { useState } from 'react'
import * as Menu from '@radix-ui/react-dropdown-menu'
import { ArrowDownWideNarrow, ChevronDown, Check, Copy, Download, FilePenLine,
  FolderOpen, Info, MoreHorizontal, RefreshCw, Star, Trash2 } from 'lucide-react'
import type { Project, Order, Command } from './model'
import { shelf } from './bridge'

const orders = {latest:'最近更新', oldest:'最早更新', name:'项目名称'}
const popup = { className: 'ad-menu', sideOffset: 6, collisionPadding: 10, align: 'end' } as const

export function SortMenu({order, onChange}: { order: Order, onChange: (value: Order) => void }) {
  return <Menu.Root modal={false} onOpenChange={open => { if (open) shelf.stop() }}>
    <Menu.Trigger className="ad-sort" title={orders[order]} aria-label={'排序方式，' + orders[order]}>
      <ArrowDownWideNarrow size={16}/><span>{orders[order]}</span><ChevronDown size={14}/>
    </Menu.Trigger>
    <Menu.Portal container={document.getElementById('ad-root')}>
      <Menu.Content {...popup} className="ad-menu ad-small">
        <Menu.RadioGroup value={order} onValueChange={value => onChange(value as Order)}>
          {Object.entries(orders).map(([value, label]) =>
            <Menu.RadioItem className="ad-option" key={value} value={value}>
              {label}<Menu.ItemIndicator><Check size={15}/></Menu.ItemIndicator>
            </Menu.RadioItem>)}
        </Menu.RadioGroup>
      </Menu.Content>
    </Menu.Portal>
  </Menu.Root>
}

function actionIcon(item: Command) {
  if (item.danger) return Trash2
  if (/下载|导出/.test(item.label)) return Download
  if (item.label.includes('复制')) return Copy
  if (/预览|重试/.test(item.label)) return RefreshCw
  if (/编辑|设计/.test(item.label)) return FilePenLine
  return FolderOpen
}

export function ProjectMenu({project, starred, toggle}: {
  project: Project, starred: boolean, toggle: () => void
}) {
  // Read command availability again on each open, including long-running background jobs.
  const [open, setOpen] = useState(false)
  return <Menu.Root modal={false} open={open} onOpenChange={on => {
    if (on) shelf.stop()
    setOpen(on)
  }}>
    <Menu.Trigger className="ad-menu-trigger ad-icon" aria-label={project.title + '，更多操作'} title="更多操作">
      <MoreHorizontal size={19}/>
    </Menu.Trigger>
    <Menu.Portal container={document.getElementById('ad-root')}>
      <Menu.Content {...popup} aria-label={project.title + '的操作'} onCloseAutoFocus={e => {
        if (document.querySelector('dialog[open]') || document.getElementById('project-panel')?.classList.contains('inspecting')) e.preventDefault()
      }}>
        <Menu.Item className="ad-option" onSelect={() => shelf.open(project.id)}><Info/>项目详情</Menu.Item>
        <Menu.Item className="ad-option" onSelect={toggle}><Star/>{starred ? '取消星标' : '添加星标'}</Menu.Item>
        {project.commands.length > 0 && <Menu.Separator className="ad-line"/>}
        {project.commands.map((command, index) => {
          const Icon = actionIcon(command)
          return <Menu.Item key={index} className={'ad-option' + (command.danger ? ' ad-danger' : '')}
            disabled={command.disabled} title={command.hint} onSelect={command.run}>
            <Icon/>{command.label}
          </Menu.Item>
        })}
      </Menu.Content>
    </Menu.Portal>
  </Menu.Root>
}
