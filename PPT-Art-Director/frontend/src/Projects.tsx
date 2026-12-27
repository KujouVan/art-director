import { useEffect, useRef, useState } from 'react'
import { CodeXml, FileX2, Play, Presentation, Star } from 'lucide-react'
import type { Project } from './model'
import { dateLabel } from './model'
import { shelf } from './bridge'
import { ProjectMenu } from './Menu'

function Meta({item}: {item: Project}) {
  return <span className="ad-meta">
    <span className="ad-format">{item.format.toUpperCase()}</span>
    {item.pages > 0 && <span>{item.pages} 页</span>}
    {!!item.updated && <time title={new Date(item.updated * 1000).toLocaleString()}>{dateLabel(item.updated)}</time>}
  </span>
}

function Poster({item}: {item: Project}) {
  const [broken, setBroken] = useState('')
  if (!item.cover || broken === item.cover) {
    const Icon = item.warning ? FileX2 : item.format === 'html' ? CodeXml : Presentation
    return <span className="ad-placeholder" aria-hidden="true"><Icon/>{item.status}</span>
  }
  return <img className="ad-poster" src={item.cover} loading="lazy" alt="" draggable={false}
    onError={() => setBroken(item.cover!)}/>
}

export function Tile({item, starred, toggle}: {item: Project, starred: boolean, toggle: () => void}) {
  const frame = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const host = frame.current?.parentElement
    if (host && item.reel) return shelf.bindReel(host, item.reel)
  }, [item.play, item.reel])
  const inspect = () => shelf.open(item.id)
  const poster = <span ref={frame} className="ad-poster-frame"><Poster item={item}/></span>
  const status = item.warning ? '查看提示' : !item.play && item.cover ? item.status : ''
  return <div className="ad-tile" role="listitem" data-key={item.id} data-kind={item.format}>
    <div className="ad-media">
      {item.play ?
        <a className="ad-view" href={item.play} target="_blank" rel="noopener" aria-label={'放映 ' + item.title + '，' + item.status}
          title="放映，按 E 编辑内容，按 M 调整动效">{poster}<span className="ad-launch"><Play size={15} fill="currentColor"/></span></a> :
        <button className="ad-view" aria-label={'打开项目 ' + item.title + '，' + item.status} onClick={inspect}>{poster}</button>}
      <button className="ad-star" aria-pressed={starred} onClick={toggle} aria-label={(starred ? '取消星标 ' : '添加星标 ') + item.title}
        title={starred ? '取消星标' : '添加星标'}><Star size={16} fill={starred ? 'currentColor' : 'none'}/></button>
      {status && <span className="ad-stage" title={status}>{status}</span>}
    </div>
    <button className="ad-title" id={'ad-open-' + item.id} onClick={inspect}
      title={item.title + (item.rawName !== item.title ? '（' + item.rawName + '）' : '') + '，查看项目详情'}>{item.title}</button>
    <Meta item={item}/>
    <ProjectMenu project={item} starred={starred} toggle={toggle}/>
  </div>
}
