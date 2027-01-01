import { useLayoutEffect, useRef, type ReactNode } from 'react'
import * as Menu from '@radix-ui/react-dropdown-menu'
import { ArrowLeftRight, Moon, Plus, Settings2, Sun, SunMoon, Workflow } from 'lucide-react'
import { invoke, classic, type Section } from './bridge'

const sections = [
  ['project','我的项目'], ['stars','星标项目'], ['library','风格图集'], ['atlas','动效图集'], ['font','字体库']
] as const

export function Create() {
  return <button className="ad-create" onClick={() => invoke('studio-launch')} aria-label="新建项目"><Plus size={20}/><span>新建项目</span></button>
}

export function Navigation({section, onlyStars, goTo, host, detail, connected, light, switchTheme, children}: {
  section: Section, light:boolean, switchTheme: () => void, children?:ReactNode
  onlyStars: boolean, goTo: (stars:boolean) => void, host?:string, detail?:string, connected?:boolean
}) {
  const nav = useRef<HTMLDivElement>(null)
  const current = section === 'design' ? 'project' : section === 'project' && onlyStars ? 'stars' : section
  const mode = light ? '切换黑蓝深色模式' : '切换白黄浅色模式'
  useLayoutEffect(() => {
    const row = nav.current!
    const active = row.querySelector<HTMLButtonElement>('[aria-current=page]')!
    const align = () => {
      row.style.setProperty('--nav-x', active.offsetLeft + 'px')
      row.style.setProperty('--nav-w', active.offsetWidth + 'px')
    }
    align()
    const observer = new ResizeObserver(align)
    observer.observe(row)
    observer.observe(active)
    return () => observer.disconnect()
  }, [current])
  return <div className="ad-head">
    <div className="ad-bar">
      <button className="ad-brand" onClick={() => goTo(false)} aria-label="Art Director 首页">
        <svg width="45" height="36" viewBox="0 0 45 36" aria-hidden="true">
          <path fill="currentColor" d="M0 35 18 1H28L10 35ZM17 35 21 27H31L24 14 29 4 45 35Z"/>
          <path fill="var(--signal)" d="M24 1h13l-6 11Z"/>
        </svg>
        <span>Art Director</span>
      </button>
      <div ref={nav} role="navigation" aria-label="工作台导航" className="ad-sections">
        {sections.map(([id,label]) =>
          <button key={id} className="ad-nav" aria-current={current===id?'page':undefined}
            onClick={() => id==='stars'||id==='project' ? goTo(id==='stars') : invoke(id+'-tab')} title={label}>{label}</button>)}
        <button className="ad-nav" aria-haspopup="dialog" onClick={() => invoke('asset-tab')}>资源库</button>
        <i aria-hidden="true"/>
      </div>
      <div className="ad-utilities">
        {children || <Create/>}
        <button className="ad-theme ad-icon" aria-label={mode} title={mode} onClick={switchTheme}>
          {light ? <Moon/> : <Sun/>}
        </button>
        <Menu.Root modal={false}>
          <Menu.Trigger className="ad-local" aria-label={(host || '本地模式') + '，本地环境与版本'} title={(host || '本地模式') + ' · 环境与版本'}>
            <Settings2 aria-hidden="true"/><span>环境</span><i data-ready={connected}/>
          </Menu.Trigger>
          <Menu.Portal container={document.getElementById('ad-root')}>
            <Menu.Content className="ad-menu ad-host" side="bottom" align="end" collisionPadding={8} sideOffset={8}>
              <Menu.Label>{host || '本地工作台'}</Menu.Label>
              <p>{detail || '正在连接工作台'}</p>
              <Menu.Separator className="ad-line"/>
              <Menu.Item className="ad-option" onSelect={() => requestAnimationFrame(() => invoke('host-status'))}><Workflow/>宿主与交接</Menu.Item>
              <Menu.Item className="ad-option" onSelect={() => invoke('studio-launch')}><Plus/>新建项目</Menu.Item>
              <Menu.Item className="ad-option" onSelect={switchTheme}><SunMoon/>{mode}</Menu.Item>
              <Menu.Item asChild><a className="ad-option" href={classic}><ArrowLeftRight/>切换到旧版首页</a></Menu.Item>
            </Menu.Content>
          </Menu.Portal>
        </Menu.Root>
      </div>
    </div>
  </div>
}
