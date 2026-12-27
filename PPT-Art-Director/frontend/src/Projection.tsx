import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { animate } from 'motion/mini'
import useEmblaCarousel from 'embla-carousel-react'
import Fade from 'embla-carousel-fade'
import { ArrowUpRight, ChevronLeft, ChevronRight, PanelTopClose, Play } from 'lucide-react'
import { dateLabel, type Project } from './model'
import { shelf } from './bridge'
import { Plot, Mount } from './Plot'

const reduce = matchMedia('(prefers-reduced-motion: reduce)')
const two = (n:number) => String(n).padStart(2,'0')

// The speaker's title is never replaced by a generated translation.
function Caption({item}: {item:Project}) {
  const pair = /^(.+?[\u3400-\u9fff])\s*[·｜|]\s*([A-Za-z][^\u3400-\u9fff]{0,25})$/.exec(item.title)
  const label = pair ? pair[1] : item.title
  const english = pair ? pair[2] : item.format==='pptx' ? 'PowerPoint' : item.reel ? 'Motion Deck' : 'HTML Deck'
  // Wide Latin capitals can take a full em in the display face. Reserve a
  // second line only at the small title size, clear of the date and buttons.
  const width = Array.from(label).reduce((n, c) => {
    if (!/[ -~]/.test(c) || /[MWmw@%]/.test(c)) return n + 1
    if (/[A-Z0-9]/.test(c)) return n + .76
    return n + .59
  }, 0)
  const scale = width<=2.05 ? 'short' : width<=4.2 ? 'normal' : width<=8.3 ? 'wide' : 'long'
  return <div className="ad-info" data-length={scale} aria-live="polite" aria-atomic="true">
    <h2 title={item.title}>{label}</h2>
    <span className="ad-secondary" title={english}>{english}</span>
    <span className="ad-rule" aria-hidden="true"/>
    <div className="ad-meta">
      <b>{item.format.toUpperCase()}</b>
      {item.pages>0 && <span>{item.pages} 页</span>}
      {!!item.updated && <time>{dateLabel(item.updated)}</time>}
    </div>
  </div>
}

// A few local films are already matted inside a 16:9 poster. Only expand into
// the wider aperture when both outer strips are blank. Never crop normal slides.
function hasLetterbox(img:HTMLImageElement) {
  const sample=document.createElement('canvas')
  sample.width=96
  sample.height=56
  const ctx=sample.getContext('2d',{willReadFrequently:true})
  if(!ctx || new URL(img.src).origin!==location.origin) return false
  ctx.drawImage(img,0,0,sample.width,sample.height)
  const {data}=ctx.getImageData(0,0,96,56)
  for (let row=0;row<5;row++) {
    for (const y of [row,55-row]) {
      for (let i=y*384;i<(y+1)*384;i+=4) {
        if (Math.max(data[i],data[i+1],data[i+2])>13) return false
      }
    }
  }
  return true
}

function Still({item,selected}: {item:Project,selected:boolean}) {
  const [failed,setFailed] = useState(false)
  const [wide,setWide] = useState(false)
  return <div className="ad-shot" data-wide={wide && selected}>
    {failed ? <span>{item.title}</span> :
      <img src={item.cover} alt="" draggable={false} fetchPriority={selected?'high':'auto'}
        onLoad={event=>setWide(item.format==='html' && hasLetterbox(event.currentTarget))}
        onError={()=>setFailed(true)}/>}
  </div>
}

function useProjection(scene:RefObject<HTMLDivElement|null>, light:boolean, id:string) {
  const lastTheme=useRef<boolean>(undefined)
  useLayoutEffect(()=>{
    const root=scene.current!
    const entering=lastTheme.current!==light
    lastTheme.current=light
    if(reduce.matches || !root.offsetWidth) return
    // Entrance starts with the sheets apart. A change starts from rest, lifts
    // the front sheet, then seats it with a short counter-movement.
    const tracks=Array.from(root.querySelectorAll<HTMLElement>('.ad-travel'),(panel,n)=>{
      const depth=1-n
      const scale=Math.min(1,root.clientWidth/1100)
      if(light) {
        const x=depth*(entering?58:19)*scale
        const y=(depth*(entering?94:42)-(entering?22:9))*scale
        const pose=(fraction:number)=>`translate(${x*fraction}px,${y*fraction}px) rotate(${-depth*fraction*1.8}deg)`
        const frames=entering?[1,-.056,0]:[0,1,-.068,0]
        return animate(panel,{transform:frames.map(pose)},{
          duration:entering?.72:.56, delay:n*(entering?.055:.018),
          times:entering?[0,.68,1]:[0,.29,.72,1],
          ease:entering?[.22,.68,.23,1]:[.34,.04,.25,1]
        })
      }
      const lift=(entering?46+n*12:12+n*4)*scale
      const elevated=`translateY(${lift}px) scale(${entering?.92:.976})`
      const rest='translateY(0px) scale(1)'
      return animate(panel,{transform:entering?[elevated,rest]:[rest,elevated,rest]},{
        duration:entering?.72:.53,delay:n*(entering?.052:.018),
        times:entering?[0,1]:[0,.21,1],ease:[.21,.75,.32,1]
      })
    })
    const cancel=()=>tracks.forEach(t=>t.cancel())
    reduce.addEventListener('change',cancel)
    return ()=>{cancel();reduce.removeEventListener('change',cancel)}
  },[id,light,scene])
  useEffect(()=>{
    const root=scene.current!
    const target=root.querySelector<HTMLElement>('.ad-pivot')!
    let raf=0, x=0, y=0
    const paint=()=>{
      raf=0
      const rect=root.getBoundingClientRect()
      if(!rect.width||!rect.height)return
      const nx=Math.max(-1,Math.min(1,((x-rect.left)/rect.width-.68)*3))
      const ny=Math.max(-1,Math.min(1,((y-rect.top)/rect.height-.5)*2))
      target.style.transform='rotateX('+(-ny*8)+'deg) rotateY('+(nx*9)+'deg)'
    }
    const move=(e:PointerEvent)=>{
      if (reduce.matches || e.pointerType!=='mouse' || e.buttons) return
      x=e.clientX
      y=e.clientY
      if(!raf)raf=requestAnimationFrame(paint)
    }
    const clear=()=>{
      cancelAnimationFrame(raf)
      raf=0
      target.style.removeProperty('transform')
    }
    const visibility=new IntersectionObserver(([entry])=>root.classList.toggle('ad-paused',!entry.isIntersecting))
    visibility.observe(root)
    root.addEventListener('pointermove',move)
    root.addEventListener('pointerleave',clear)
    reduce.addEventListener('change',clear)
    return ()=>{
      clear()
      visibility.disconnect()
      root.removeEventListener('pointermove',move)
      root.removeEventListener('pointerleave',clear)
      reduce.removeEventListener('change',clear)
    }
  },[scene])
}

export function LoadingPreview({light, expanded}: {light:boolean, expanded:boolean}) {
  const progress = <div className="ad-loading" aria-hidden="true">
    {light ? <i/> : <svg width="168" height="30" viewBox="0 0 168 30" fill="none">
      <defs><path id="ad-signal-wave" d="M0 15H35l4-4 5 10 5-12 4 6h20l6-13 7 26 7-20 4 7h16l5-8 6 16 5-8h39"/></defs>
      <use href="#ad-signal-wave" stroke="#478abf" strokeWidth="1.4"/>
      <use href="#ad-signal-wave" stroke="#a9ecff" strokeWidth="2.2" strokeDasharray="66 240"/>
    </svg>}
    正在读取项目…
  </div>
  return expanded ? <div className="ad-spot ad-preload" aria-hidden="true">
    <Plot light={light}/>{progress}
  </div> : progress
}

export function Spotlight({items, light, collapse}: {items:Project[],light:boolean,collapse:()=>void}) {
  const [viewport,api]=useEmblaCarousel({loop:true,duration:22,
    breakpoints:{'(prefers-reduced-motion: reduce)':{duration:0}}},[Fade()])
  const [current,setCurrent]=useState(0)
  const scene=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    if(!api)return
    const sync=()=>setCurrent(api.selectedScrollSnap())
    sync()
    api.on('select',sync).on('reInit',sync)
    return ()=>{api.off('select',sync).off('reInit',sync)}
  },[api])
  const item=items[current]||items[0]
  const inspect=()=>shelf.open(item.id)
  useProjection(scene,light,item.id)
  return <div ref={scene} className="ad-spot" role="region" aria-label="最近更新的项目" aria-roledescription="轮播"
    onKeyDown={e=>{
      if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
        e.preventDefault()
        if (e.key==='ArrowRight') api?.scrollNext()
        else api?.scrollPrev()
      }
    }}>
    <Plot light={light}/>
    <div className="ad-optics" aria-hidden="true">
      <div className="ad-pivot">
        <div className="ad-stack">
          <div className="ad-shadow"/>
          {[2,1,0].map(i=><div className={'ad-layer ad-layer-'+i} key={i}>
            <div className="ad-travel">
              <Mount index={i} format={i===0?item.format:undefined}/>
              {i===0&&<div className="ad-glass">
                <div className="ad-viewport" ref={viewport}>
                  <div className="ad-track">
                    {items.map((p,j)=><Still key={p.id+(p.cover??"")} item={p} selected={current===j}/>)}
                  </div>
                </div>
                <div key={item.id+light} className="ad-scan"/>
              </div>}
            </div>
          </div>)}
        </div>
      </div>
    </div>
    <span aria-hidden="true" className="ad-ratio">16 : 9</span>
    <div className="ad-feature">
      <div className="ad-frames">
        <span className="ad-recent">最近更新</span>
        <span className="ad-num"><b>{two(current+1)}</b> / {two(items.length)}</span>
        {items.length>1&&<>
          <button className="ad-arrow" aria-label="上一个项目" onClick={()=>api?.scrollPrev()}><ChevronLeft/></button>
          <button className="ad-arrow" aria-label="下一个项目" onClick={()=>api?.scrollNext()}><ChevronRight/></button>
        </>}
      </div>
      <Caption key={item.id} item={item}/>
      <div className="ad-hero-actions">
        {item.play?<><a className="ad-play" href={item.play} target="_blank" rel="noopener"><Play size={16} fill="currentColor"/>放映</a>
          <button className="ad-details" onClick={inspect}>项目详情<ArrowUpRight size={16}/></button></>:
          <button className="ad-play" onClick={inspect}>打开项目<ArrowUpRight size={16}/></button>}
      </div>
    </div>
    <button className="ad-minimize" title="收起预览" aria-label="收起预览" onClick={collapse}><PanelTopClose size={17}/></button>
    {items.length>1&&<div className="ad-strips" role="group" aria-label="切换最近项目">
      {items.map((p,i)=><button key={p.id} className="ad-slide" aria-label={'预览 '+p.title} title={p.title}
        aria-pressed={i===current} onClick={()=>api?.scrollTo(i)}/>)}
    </div>}
  </div>
}
