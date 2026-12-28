import { Component, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { FolderOpen, LayoutGrid, List, PanelTopOpen, Search, Star, Upload, X } from 'lucide-react'
import { collection, readStars } from './model'
import type { Kind, Order } from './model'
import { Navigation, Create } from './Navigation'
import { Tile } from './Projects'
import { LoadingPreview, Spotlight } from './Projection'
import { QuickOpen } from './QuickOpen'
import { SortMenu } from './Menu'
import { shelf, filter, invoke, useActive, useSection, readSetting, writeSetting } from './bridge'
import './home.css'
import './projection.css'
import './continuity.css'
import './collections.css'
import './dialogs.css'

const root = document.getElementById('ad-root')!
const doc = document.documentElement
const formats = [['all', '全部项目'], ['html', 'HTML'], ['pptx', 'PPTX']] as const
const views = [['grid',LayoutGrid,'网格视图'], ['list', List, '列表视图']] as const

function Home() {
  const state = useSyncExternalStore(shelf.subscribe, shelf.read)
  const active = useActive()
  const section = useSection()
  const search = useRef<HTMLInputElement>(null)
  const [theme, setTheme] = useState(() => readSetting('studioTheme') === 'dark' ? 'dark' : 'light')
  const [collapsed, setCollapsed] = useState(() => readSetting('collapsed') === 'yes')
  const [stars, setStars] = useState(() => readStars(readSetting('stars')))
  const [onlyStars, setOnlyStars] = useState(false)
  const [quick, setQuick] = useState(false)
  const [query, setQuery] = useState('')
  const [order, setOrder] = useState<Order>('latest')
  const {items, format, layout, revision, host, detail, connected, studioReady, pptReady} = state
  const {visible, counts, recent} = useMemo(() =>
    collection(items, stars, onlyStars, query, format, order), [items, stars, onlyStars, query, format, order])
  const loading = !studioReady || !pptReady
  const error = state.pptError || state.studioError
  useLayoutEffect(() => {
    doc.classList.add('ad-ready')
    doc.classList.remove('ad-pending')
    return () => doc.classList.remove('ad-ready')
  }, [])
  useLayoutEffect(() => {
    root.dataset.theme = theme
    writeSetting('studioTheme', theme)
    // The two local, same-origin motion labs own their controls. Only pass the UI theme.
    const frames = Array.from(document.querySelectorAll<HTMLIFrameElement>('#atlas-frame,#text-frame'))
    const apply = () => {
      for (const frame of frames) {
        const inner = frame.contentDocument
        if (frame.hasAttribute('src') && inner && inner.URL !== 'about:blank') {
          inner.documentElement.dataset.theme = theme
          // Do not show the iframe's default light canvas during a dark-mode load.
          if (inner.readyState === 'complete') frame.dataset.themed = 'true'
        }
      }
    }
    apply()
    frames.forEach(frame => frame.addEventListener('load', apply))
    return () => {
      frames.forEach(frame => {
        frame.removeEventListener('load', apply)
        delete frame.dataset.themed
        if (frame.contentDocument) delete frame.contentDocument.documentElement.dataset.theme
      })
    }
  }, [theme])
  useEffect(() => {
    if (revision) {
      setQuery('')
      setOrder('latest')
      setOnlyStars(false)
    }
  }, [revision])
  useEffect(() => {
    if (!active) return
    const key = (e: KeyboardEvent) => {
      if (e.isComposing || document.querySelector('dialog[open],[role="menu"]')) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setQuick(true)
      } else if (e.key === 'Escape' && document.activeElement === search.current) {
        if (query) setQuery('')
        else search.current?.blur()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [active,query])
  function toggle(id:string) {
    const next = new Set(stars)
    if (stars.has(id)) next.delete(id)
    else next.add(id)
    setStars(next)
    writeSetting('stars', JSON.stringify([...next]))
  }
  function minimize(value:boolean) {
    setCollapsed(value)
    writeSetting('collapsed', value ? 'yes' : 'no')
  }
  function goTo(favorites:boolean) {
    shelf.close(false)
    if (section !== 'project') invoke('project-tab')
    setQuery('')
    setOnlyStars(favorites)
    changeKind('all')
  }
  function changeKind(kind: Kind) {
    filter(kind)
    window.scrollTo(0,0)
  }
  const light = theme === 'light'
  const emptyStars = onlyStars && !items.some(item => stars.has(item.id))
  const spotlight = recent.length > 0 && !collapsed
  const pendingPreview = loading && !collapsed && !query.trim() && !onlyStars
  return <>
    {quick && active && <QuickOpen items={items} close={() => setQuick(false)}/>}
    <Navigation {...{section, onlyStars, goTo, host, detail, connected, light}} switchTheme={() => setTheme(light ? 'dark' : 'light')}>
      {active &&
        <div className="ad-search" role="search">
          <Search size={16}/>
          <input ref={search} type="search" autoComplete="off" aria-label="搜索项目" placeholder="搜索项目"
            value={query} onChange={e => {setQuery(e.target.value); window.scrollTo(0,0)}}/>
          {query ? <button className="ad-icon" aria-label="清空搜索" onClick={() => {setQuery(''); search.current?.focus()}}><X size={15}/></button> :
            <button className="ad-shortcut" aria-keyshortcuts="Control+k Meta+k" aria-label="Ctrl K 快速打开" title="快速打开项目和操作" onClick={() => setQuick(true)}>Ctrl K</button>}
        </div>
      }
    </Navigation>
    <div hidden={section !== 'project'} className="ad-main" role="main" aria-label="项目工作台">
      {error && <div role="alert" className="ad-warning">{error}<button onClick={() => invoke('project-tab')}>重试</button></div>}
      {pendingPreview && <LoadingPreview light={light} expanded/>}
      {!loading && spotlight && <Spotlight key={recent.map(p => p.id).join(',')} items={recent} light={light} collapse={() => minimize(true)}/>}
      <div className="ad-tools">
        <h1>{onlyStars ? '星标项目' : '项目库'}<span>{loading ? '··' : counts.all}</span></h1>
        <div className="ad-filters" role="group" aria-label="按格式筛选">
          {formats.map(([key, label]) => <button key={key} aria-pressed={format === key} data-kind={key}
            onClick={() => changeKind(key)}>{label}{key!=='all' && <span>{loading ? '··' : counts[key]}</span>}</button>)}
        </div>
        <div className="ad-display">
          {collapsed && recent.length > 0 &&
            <button className="ad-icon" title="展开预览" aria-label="展开预览" onClick={() => minimize(false)}><PanelTopOpen size={17}/></button>}
          <SortMenu order={order} onChange={setOrder}/>
          <div className="ad-views" role="group" aria-label="切换视图">{views.map(([value, Icon, label]) =>
            <button className="ad-icon" aria-label={label} key={value} aria-pressed={layout === value} title={label}
              onClick={() => shelf.changeLayout(value)}><Icon size={16}/></button>)}</div>
        </div>
        <div className="ad-make">
          <button className="ad-import" onClick={() => invoke('upload-ppt')} title="导入已有 PPTX 进行重设计">
            <Upload size={17}/><span>导入 PPTX</span></button>
          <Create/>
        </div>
      </div>
      <div role="status" className="ad-sr">{loading ? '读取项目中' : visible.length + ' 个项目'}</div>
      {loading ? !pendingPreview && <LoadingPreview light={light} expanded={false}/> :
        visible.length > 0 ? <div className={'ad-items ad-' + layout} role="list" aria-label="项目列表">
          {visible.map(item => <Tile key={item.id} item={item} starred={stars.has(item.id)} toggle={() => toggle(item.id)}/>)}
        </div> :
        <div className="ad-empty">
          {emptyStars ? <Star/> : <FolderOpen/>}
          <h2>{emptyStars ? '还没有星标项目' : query ? '没有找到匹配的项目' : '这里还没有项目'}</h2>
          {emptyStars ? <><p>点击封面上的星星，将常用项目放在这里。</p>
            <button onClick={() => goTo(false)}>浏览我的项目</button></> :
            query ? <button onClick={() => {setQuery(''); search.current?.focus()}}>清空搜索</button> :
              <button onClick={() => invoke('studio-launch')}>新建项目</button>}
        </div>}
    </div>
  </>
}

class Fallback extends Component<{children:ReactNode}> {
  state = { failed: false }
  static getDerivedStateFromError() { return {failed: true} }
  componentDidCatch() {
    doc.classList.remove('ad-pending','ad-ready')
    window.toast('已切回旧版项目列表。')
  }
  render() { return this.state.failed ? null : this.props.children }
}

function start() {
  if (!root || !shelf || !window.studio) {
    doc.classList.remove('ad-pending')
    return
  }
  if (!location.hash || location.hash === '#new') window.showPage('project')
  createRoot(root).render(<Fallback><Home/></Fallback>)
}
start()
