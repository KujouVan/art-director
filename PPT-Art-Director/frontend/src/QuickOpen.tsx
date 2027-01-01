import { useEffect, useRef } from 'react'
import { Command } from 'cmdk'
import { AudioLines, CornerDownLeft, File, FolderOpen, Layers, Plus, Search, Type, Upload, X } from 'lucide-react'
import { invoke, shelf } from './bridge'
import type { Project } from './model'

const links = [
  ['studio-launch', '新建项目', Plus],
  ['upload-ppt', '导入 PPTX', Upload],
  ['library-tab', '风格图集', Layers],
  ['atlas-tab', '动效图集', AudioLines],
  ['font-tab', '字体库', Type],
  ['asset-tab', '资源库', FolderOpen],
] as const

// Native dialog keeps the same focus and Escape behavior as the editor and intake form.
export function QuickOpen({items, close}: {items: Project[], close: () => void}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = dialog.current!
    shelf.stop()
    d.showModal()
    d.querySelector('input')?.focus()
    return () => d.close()
  }, [])
  function choose(fn: () => void) {
    dialog.current?.close()
    close()
    fn()
  }
  return <dialog className="ad-quick" ref={dialog} onClose={close} aria-label="快速打开"
      onClick={e => {if(e.target === dialog.current) close()}}>
    <Command loop label="快速打开">
      <div className="ad-prompt">
        <Search size={20}/><Command.Input placeholder="搜索项目或操作…" autoComplete="off"/>
        <button className="ad-icon" onClick={close} aria-label="关闭"><X size={17}/></button>
      </div>
      <Command.List label="可用项目和操作">
        <Command.Empty>没有匹配的项目或操作</Command.Empty>
        <Command.Group heading="操作">
          {links.map(([id,label,Icon]) => <Command.Item key={id} value={label} onSelect={() => choose(() => invoke(id))}>
            <Icon size={17}/>{label}<CornerDownLeft size={15}/></Command.Item>)}
        </Command.Group>
        <Command.Group heading="项目">
          {items.map(item => <Command.Item key={item.id} value={item.id}
            keywords={[item.title, item.rawName, item.format]} onSelect={() => choose(() => shelf.open(item.id))}>
            {item.cover ? <img src={item.cover} loading="lazy" alt=""/> : <File size={17}/>}
            <span>{item.title}</span><small>{item.format.toUpperCase()}</small><CornerDownLeft size={15}/>
          </Command.Item>)}
        </Command.Group>
      </Command.List>
      <div className="ad-keys"><span>↑ ↓ 选择</span><span>Enter 打开</span><span>Esc 关闭</span></div>
    </Command>
  </dialog>
}
