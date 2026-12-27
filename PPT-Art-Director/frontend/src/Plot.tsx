import { memo } from 'react'

// One set of drawing coordinates is shared by the scale, the slide mount and the readouts.
export const Plot = memo(function Plot({light}: {light:boolean}) {
  return <svg className="ad-plot" viewBox="0 0 1440 404" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <pattern id="ad-grid" width="56" height="56" patternUnits="userSpaceOnUse">
        <path d="M56 0H0V56" fill="none" stroke={light?'#999da4':'#478eca'} strokeWidth=".7" opacity=".35"/>
      </pattern>
      <pattern id="ad-bars" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(42)">
        <path d="M0 0V5" stroke="currentColor" strokeWidth="1.4"/>
      </pattern>
      <pattern id="ad-mat" width="5" height="5" patternUnits="userSpaceOnUse">
        <circle cx="2" cy="2" r=".85" fill="currentColor"/>
      </pattern>
      <pattern id="ad-screen" width="4" height="4" patternUnits="userSpaceOnUse">
        <path d="M0 1h4" stroke="#9cbddc" opacity=".06"/>
      </pattern>
    </defs>
    <path fill="url(#ad-grid)" d="M605 0H1440V404H605Z" opacity={light?.45:.75}/>
    {light ? <>
      <text x="-10" y="135" className="ad-watermark" textLength="1090" lengthAdjust="spacingAndGlyphs"
        fontSize="212" fontWeight="900" fill="url(#ad-bars)" opacity=".23">ART DIRECTOR</text>
      <g className="ad-belt">
        <path fill="var(--signal)" d="M0 133H1440V284H0Z"/>
        <path d="M1050 133H1440V284H1050Z" fill="url(#ad-mat)" opacity=".14"/>
        <path d="M0 133H9V284H0Z" fill="currentColor"/>
      </g>
      <path d="M543 404 947 0h72L615 404Z" fill="url(#ad-bars)" opacity=".18"/>
      <path d="M1370 0 966 404H1025L1429 0Z" fill="#f3f4f3" opacity=".45"/>
      <path d="M310 365h590v39H310Z" fill="url(#ad-mat)" opacity=".1"/>
    </> : <>
      <text x="-5" y="160" fontFamily="AD Inter, sans-serif" fontWeight="250" fontSize="177" letterSpacing="-7"
        fill="none" stroke="#6b93b4" strokeWidth=".8" opacity=".17">ART DIRECTOR</text>
      <path d="M0 0H1440V404H0Z" fill="url(#ad-screen)"/>
      <g fill="none">
        <g stroke="#5091cf" opacity=".17" strokeWidth=".56">
          {Array.from({length:35},(_,i)=><path key={i} d={`M-30 ${363+i*8}Q440 ${428-i*6} 804 ${213+i*4}T1470 ${141+i*7}`}/>)}
        </g>
        <g stroke="#53a6ef" opacity=".14" strokeWidth=".65">
          {Array.from({length:55},(_,i)=><path key={i} d={`M962 195L${i*68-935} 429`}/>)}
        </g>
        <path d="M0 126h358l41 41h237M0 325h104l53 -53M350 132H505L587 48h42M331 243H516l84 84h41M1205 62v59M520 17h620"
          stroke="#6fa7c2" strokeWidth=".8" opacity=".38"/>
      </g>
      <path fill="var(--signal)" d="M0 161h8v74H0ZM599 325h6v5h-6Z"/>
    </>}
    <g stroke="var(--plot-ink)" fill="none">
      <path d="M54 0V404M1386 0V404M561 0V54M561 339V404" opacity=".22" strokeWidth=".7"/>
      {Array.from({length:12},(_,i)=><path key={i} d="M-4 0h8M0 -4v8" strokeWidth="1.25"
        transform={`translate(${587+i%4*255} ${35+Math.floor(i/4)*165})`}/>)}
      <g transform="translate(958 223) rotate(-10) scale(1 .48)" opacity=".53">
        <circle r="363" strokeWidth=".8"/><circle r="388"/>
        <circle r="388" strokeWidth="6" strokeDasharray="1.5 16.425"/>
        <circle className="ad-dial" r="391" strokeWidth="15" strokeDasharray="2.6 141.917"/>
      </g>
      <path d="M591 251h41l30 -30M1246 302h65l40 -40h36M575 95H591l31 31h12" strokeDasharray="4 3"/>
      <path d="M591 380H1380" strokeWidth="3" strokeDasharray="1 10" opacity=".45"/>
      <path d="M591 377H1380" strokeWidth="10" strokeDasharray="1 87" opacity=".65"/>
    </g>
    <g fill="var(--plot-ink)">
      <circle cx="591" cy="251" r="3"/><circle cx="634" cy="126" r="3"/><circle cx="1351" cy="262" r="3"/>
      <text transform="translate(1407 174) rotate(90)" fontSize="10" letterSpacing="3.6" fontFamily="monospace">PREVIEW</text>
    </g>
  </svg>
})

const front = 'M-278 -122l17 -17H246l32 32V123l-16 16H-251l-27 -27Z'
const sheet = 'M-270 -126H248L270 -104V126H-248L-270 104Z'

export const Mount = memo(function Mount({index,format}: {index:number, format?:string}) {
  const face = index === 0
  const edge = face ? front : sheet
  return <svg className="ad-housing" viewBox="-278 -139 556 278" aria-hidden="true">
    <path d={edge} className="ad-rim" transform="translate(2 8)"/>
    <path d={edge} className="ad-panel"/>
    <g fill="none" stroke="currentColor">
      {index===2 && <path d="M-214 102H-98l15 15h65M90 100l17 17h136M-248 -114V82l28 28" strokeWidth="1.25"/>}
      {!face && <>
        <path d="M-136 113H164" strokeWidth="7" strokeDasharray="2 3"/>
        <path d="M-136 116H164" strokeWidth="15" strokeDasharray="2 48"/>
      </>}
      <path d="M184 111h45" transform="skewX(-25) translate(52 0)" strokeWidth="12" strokeDasharray="2.6 2.4"/>
      {face && <>
        <path d="M-249 -112H235L249 -98V112H-249Z" fill="#11151b" strokeWidth="3"/>
        <path d="M-187 -128H-119M235 -125l25 25V49M-268 -28V85M-101 126h195" strokeWidth="1.15"/>
        <path d="M-264 -76v36" strokeWidth="7" strokeDasharray="1.4 1.6"/>
        <path d="M114 124h42" strokeWidth="4" strokeDasharray="10 4"/>
        {[-260,260].flatMap(x=>[-105,103].map(y=>
          <g key={x+':'+y} transform={`translate(${x} ${y})`} strokeWidth="1.2">
            <circle r="4.2"/><path d="M-2.5 2.5l5 -5"/>
          </g>))}
      </>}
    </g>
    {face && <g fill="currentColor" fontFamily="monospace" fontSize="11" fontWeight="600" letterSpacing="1.6">
      <path fill="var(--plate-ink)" d="M-88 -134H68v16H-88ZM-256 118h39v12h-39Z"/>
      <path fill="var(--signal)" d="M-86 -132h6v12h-6ZM-211 118h15v12h-15Z"/>
      <text x="-58" y="-122" fill="white">ART DIRECTOR</text>
      <text x="-176" y="130" fontSize="12">{format?.toUpperCase()}</text>
      <text transform="translate(268 32) rotate(90)">16 : 9</text>
    </g>}
  </svg>
})
