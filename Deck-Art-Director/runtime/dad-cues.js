/* Deck Art Director 4.7. All samples are functions of local segment time. */
(() => {
  "use strict";
  const clamp = (x, a=0, b=1) => Math.max(a,Math.min(b,x));
  const num = (x,fallback,a=0,b=120) => Number.isFinite(+x) ? clamp(+x,a,b) : fallback;
  const smooth = x => (x=clamp(x), x*x*(3-2*x));
  const TAU=Math.PI*2;
  const presets = {
    impact:    {strength:14, hz:9,  duration:.38, rotation:.25, zoom:1, decay:3},
    rumble:    {strength:6,  hz:5,  duration:1.8, rotation:.2, zoom:1, decay:1},
    shock:     {strength:23, hz:11, duration:.72, rotation:1, zoom:1.06, decay:2},
    charge:    {strength:32, hz:6.6,duration:1.7, rotation:1.08, zoom:1, decay:1.7},
    cinematic: {strength:17, hz:7,  duration:.85, rotation:.6, zoom:1.21, decay:1.7}
  };
  const names={impact:"瞬间冲击",rumble:"持续震颤",shock:"爆发震荡",charge:"蓄力震动",cinematic:"镜头回撤"};
  const sonar={type:"charge",...presets.charge,delay:1,zoom:1.29,flash:.27,color:"#aaefe6",seed:91};
  const catalog={
    shake:{name:"镜头震动",source:"Chrono Horizon",tags:"镜头 回撤 冲击 震颤 抖动 蓄力 揭晓 锁定 shake impact rumble shock charge cinematic",about:"让指定层震动或拉远，读数可独立保持稳定。"},
    progress:{name:"进度联动",source:"Chrono Horizon",tags:"进度 联动 数字 仪表 路径 遮罩",about:"用同一进度推动读数、图形、路径和效果。"}
  };
  // Optional gain envelope. Do not bake sampled poses into the declaration.
  const preTime={shock:.22,charge:.5,cinematic:.5};
  const hitFraction=p=>Object.hasOwn(preTime,p.type)?p.hit??preTime[p.type]:0;
  const hitTime=p=>hitFraction(p)*p.duration;
  // timing stores [original phase, playback phase] for the points that moved.
  // Playback samples the old pose at a new time. A monotone cubic per side of
  // the hit keeps the motion continuous without reversing or moving the hit.
  const timeMaps=new WeakMap();
  function phaseMap(pairs,start,end){
    if(!pairs.length)return t=>t;
    const keys=[[start,start],...pairs,[end,end]];
    const slope=keys.slice(1).map(([s,t],i)=>(s-keys[i][0])/(t-keys[i][1]));
    // Harmonic means keep both tangents below twice their segment's secant.
    const tangent=keys.map((_,i)=>!i?slope[0]:i===slope.length?slope[i-1]:
      2/(1/slope[i-1]+1/slope[i]));
    return t=>{
      for(let i=0;i<slope.length;i++){
        const [s0,t0]=keys[i],[s1,t1]=keys[i+1];
        if(t>t1)continue;
        const dt=t1-t0,q=clamp((t-t0)/dt);
        return s0+(s1-s0)*smooth(q)+dt*q*(1-q)*((1-q)*tangent[i]-q*tangent[i+1]);
      }
      return end;
    };
  }
  function sourceAt(p,t){
    if(!p.timing||t<=0||t>=1)return t;
    const h=hitFraction(p);
    if(t===h)return t;
    let map=timeMaps.get(p.timing);
    if(!map||map.hit!==h){
      map={hit:h,left:phaseMap(p.timing.filter(([s])=>s<h),0,h),
        right:phaseMap(p.timing.filter(([s])=>s>h),h,1)};
      timeMaps.set(p.timing,map);
    }
    return t<h?map.left(t):map.right(t);
  }
  // The inverse is needed only by the editor to position handles on the graph.
  function timeAt(p,s){
    if(!p.timing||s<=0||s>=1||s===hitFraction(p))return s;
    const key=p.timing.find(([u])=>u===s);
    if(key)return key[1];
    let lo=0,hi=1;
    for(let i=0;i<30;i++){
      const t=(lo+hi)/2;
      if(sourceAt(p,t)<s)lo=t;else hi=t;
    }
    return (lo+hi)/2;
  }
  function gain(p,t){
    if(!p.curve)return 1;
    const points=p.curve;
    for(let i=1;i<points.length;i++){
      const [end,y]=points[i];
      if(t>end)continue;
      const [start,x]=points[i-1],u=clamp((t-start)/(end-start));
      const k=p.curveEase==="linear"?u:p.curveEase==="in"?u*u:p.curveEase==="out"?1-(1-u)**2:smooth(u);
      return x+(y-x)*k;
    }
    return points.at(-1)[1];
  }
  function shake(raw={}) {
    const type=Object.hasOwn(presets,raw.type)?raw.type:"impact", p=presets[type];
    const extra={};
    if(raw.curve!=null||raw.hit!=null||raw.curveEase!=null||raw.timing!=null){
      for(const k of ["curve","curveEase","hit","timing"])if(raw[k]!=null)extra[k]=raw[k];
      decode("dadShake",{type,...extra});
    }
    return {type,...extra, strength:num(raw.strength,p.strength,0,100), hz:num(raw.hz,p.hz,.1,28),
      duration:num(raw.duration,p.duration,.05,30),delay:num(raw.delay,0),
      rotation:num(raw.rotation,p.rotation,0,12), zoom:num(raw.zoom,p.zoom,1,2.5),
      decay:num(raw.decay,p.decay,.1,8),seed:num(raw.seed,type==="charge"?91:42,0,999999),
      direction:raw.direction||"multi",flash:num(raw.flash,0,0,1),
      color:/^#[a-f0-9]{6}$/i.test(raw.color)?raw.color:"#dffaff",cover:raw.cover!==false};
  }
  // Times in cycles. Offsets, pitch and roll change direction at different
  // instants so the camera travels along a curved path through each rebound.
  const kickX=[[0,-.54],[.34,1],[.97,-.48],[1.64,.21],[2.47,-.09],[3.55,.035],[4.8,0]];
  const kickY=[[0,.26],[.45,-.65],[1.12,.32],[1.85,-.15],[2.8,.06],[4.3,0]];
  const roll=[[0,-.46],[.53,1],[1.26,-.46],[2.09,.16],[3.21,-.06],[4.9,0]];
  function path(keys,b){
    for(let i=1;i<keys.length;i++){
      const [end,to]=keys[i];
      if(b>end)continue;
      const [start,from]=keys[i-1],q=(b-start)/(end-start);
      // A hard launch followed by soft extrema. No wait at the hit.
      const k=i===1 ? 1-(1-q)**2 : smooth(q);
      return from+(to-from)*k;
    }
    return 0;
  }
  function rumbleEnvelope(p,u){
    return smooth(u/.26)*Math.pow(1-smooth((u-.32)/.68),p.decay);
  }
  function pose(p,t) {
    const u=sourceAt(p,(t-p.delay)/p.duration);
    if(u<0 || u>=1-1e-8) return {x:0,y:0,r:0,z:1,light:0};
    const phase=TAU*p.hz*p.duration*u, a=p.seed*2.399963;
    let x,y,r,z,light;
    if(p.type==="cinematic"||p.type==="charge"||p.type==="shock"){
      const pre=hitFraction(p);
      const f=u<=pre+1e-8?0:(u-pre)/(1-pre),elapsed=f*p.duration*(1-pre);
      // Accelerate into the push, brake near its apex and hold for a beat.
      const push=smooth((u/(pre*.88))**1.65);
      const b=elapsed*p.hz,tail=Math.pow(1-f*f,p.decay);
      const side=Math.cos(a)<0?-1:1;
      x=side*path(kickX,b)*push*tail;
      y=path(kickY,b*(1+.08*Math.sin(a)))*push*tail;
      r=side*path(roll,b)*push*tail;
      // Focal recoil is independent of vibration frequency. The initial
      // velocity points outwards, then the lens catches and settles twice.
      const q=Math.max(f,elapsed/.85);
      const lens=1-.866*(1-(1-clamp(q/.15))**2.6)
        +.098*smooth((q-.15)/.13)-.21*smooth((q-.28)/.31)
        +.018*smooth((q-.59)/.12)-.04*smooth((q-.71)/.29);
      z=1+(p.zoom-1)*push*Math.max(0,lens);
      light=u<pre-1e-8?0:p.flash*(1-clamp(q/.23))**3;
    }else if(p.type==="rumble"){
      const amp=rumbleEnvelope(p,u),w=phase+.56*Math.sin(phase*.34+a);
      x=amp*(.62*Math.sin(w)+.38*Math.sin(phase*1.73+a));
      y=amp*(.65*Math.cos(w*.73)+.35*Math.sin(phase*1.29+a));
      r=amp*(.73*Math.sin(w*.55+a)+.27*Math.cos(phase*1.38));
      z=1+(p.zoom-1)*amp;
      light=p.flash*amp*(1-clamp(u*2))**3;
    }else{
      const amp=Math.pow(1-u,p.decay);
      x=amp*(.74*Math.cos(phase)+.26*Math.sin(a+phase*1.69));
      y=amp*(.75*Math.sin(phase*1.18-.68)+.25*Math.cos(a+phase*.78));
      r=amp*Math.cos(a+phase*.8);
      z=1+(p.zoom-1)*(1-smooth(u));
      light=p.flash*(1-clamp(u*2))**3;
    }
    if(p.direction==="horizontal")y=0;
    if(p.direction==="vertical")x=0;
    if(p.direction==="diagonal")y=-.65*x;
    const amount=gain(p,u);
    return {x:x*p.strength*amount,y:y*p.strength*amount,r:r*p.rotation*amount,z,light};
  }
  function progress(raw={},step=0) {
    let values=Array.isArray(raw.values)?raw.values.slice(0,101).map(x=>num(x,0,0,100)):[0,100];
    if(values.length<2)values=[0,100];
    const steps=raw.mode==="steps", n=values.length-1;
    const first=Math.floor(num(raw.step,steps?1:0,0,999));
    const i=step-first;
    const delay=num(raw.delay,0),duration=num(raw.duration,3,.05,120);
    const ramp=num(raw.ramp,1,.05,1);
    const active=steps?i>=0&&i<n:i===0;
    const start=steps?clamp(i,0,n):0;
    const last=steps?Math.min(start+1,n):n;
    const span=duration/(last-start||1);
    function value(t) {
      if(i<0)return values[0];
      if(!active||t>=delay+duration-1e-8)return values[last];
      const pos=clamp((t-delay)/span,0,last-start);
      const k=Math.min(last-1,start+Math.floor(pos));
      const q=clamp((pos-(k-start))/ramp);
      return values[k]+(values[k+1]-values[k])*(raw.linear?q:smooth(q));
    }
    // First crossing in this segment. No firing callbacks on seek.
    function crossing(at) {
      if(!active)return Infinity;
      for(let j=start;j<last;j++){
        const from=values[j],to=values[j+1];
        if(from===to)continue;
        let q=(at-from)/(to-from);
        if(q<=0||q>1)continue;
        if(!raw.linear)q=.5-Math.sin(Math.asin(1-2*q)/3);
        return delay+(j-start+q*ramp)*span;
      }
      return Infinity;
    }
    return {duration:active?duration+delay:0, endTime:duration+delay, past:i>=0&&!active, value,crossing,active,steps,first,n};
  }
  // Shared by the CLI, M and the verifier. Keep runtime failures local so old decks can still open.
  const bindTypes=["number","bar","mask","path","scale","x","y","opacity","pulse"];
  const limits={
    step:[0,999],delay:[0,120],at:[0,100],strength:[0,100],hz:[.1,28],duration:[.05,30],
    rotation:[0,12],zoom:[1,2.5],decay:[.1,8],seed:[0,999999],flash:[0,1],ramp:[.05,1],
    start:[0,100],end:[0,100],from:[-1e12,1e12],to:[-1e12,1e12],amount:[0,2],decimals:[0,6]
  };
  const fields={
    dadShake:"type strength hz duration delay rotation zoom decay seed direction flash color cover step at curve curveEase hit timing",
    dadProgress:"mode values step delay duration ramp linear",
    dadBind:"type start end from to decimals prefix suffix axis at duration amount"
  };
  function decode(key,raw){
    let o=raw;
    if(typeof raw==="string"){
      const s=raw.trim();
      if(!s)o={};
      else if((key==="dadShake"&&Object.hasOwn(presets,s))||(key==="dadBind"&&bindTypes.includes(s)))o={type:s};
      else try{o=JSON.parse(s)}catch{throw Error("请检查 JSON 或简写名称："+s.slice(0,48))}
    }
    if(!o||typeof o!=="object"||Array.isArray(o))throw Error("需要参数对象");
    const allowed=fields[key].split(" ");
    for(const [k,v] of Object.entries(o)){
      if(!allowed.includes(k))throw Error("未知参数 "+k);
      if(limits[k]){
        const [lo,hi]=key==="dadProgress"&&k==="duration"?[.05,120]:limits[k];
        if(!Number.isFinite(v)||v<lo||v>hi||(["step","decimals"].includes(k)&&!Number.isInteger(v)))
          throw Error(k+" 应为 "+lo+" 至 "+hi+" 的数字");
      }
      if(["cover","linear"].includes(k)&&typeof v!=="boolean")throw Error(k+" 应为布尔值");
      if(["prefix","suffix"].includes(k)&&typeof v!=="string")throw Error(k+" 应为文字");
    }
    if(key==="dadShake"){
      if("type" in o&&(typeof o.type!=="string"||!Object.hasOwn(presets,o.type)))throw Error("未知震动 "+o.type);
      if("hit" in o&&(!Object.hasOwn(preTime,o.type)||!Number.isFinite(o.hit)||o.hit<.05||o.hit>.95))
        throw Error("冲击点适用于蓄力、爆发或回撤，范围为时长的 5% 至 95%");
      if("timing" in o){
        const a=o.timing,h=hitFraction(o);
        if(!Array.isArray(a)||!a.length||a.length>30||!a.every((pt,i)=>
          Array.isArray(pt)&&pt.length===2&&pt.every((v,j)=>Number.isFinite(v)&&v>0&&v<1&&(!i||v>a[i-1][j]))&&
          (pt[0]-h)*(pt[1]-h)>0))
          throw Error("节奏点需按原时间和播放时间递增，位于动作内部，不能跨过冲击点");
      }
      if("curveEase" in o&&!["smooth","linear","in","out"].includes(o.curveEase))throw Error("未知强度插值");
      if("curve" in o){
        const a=o.curve;
        if(!Array.isArray(a)||a.length<2||a.length>32||!a.every((pt,i)=>Array.isArray(pt)&&pt.length===2&&
          pt.every(Number.isFinite)&&pt[0]>=0&&pt[0]<=1&&pt[1]>=0&&pt[1]<=2&&(!i||pt[0]>a[i-1][0]))||
          a[0][0]!==0||a.at(-1)[0]!==1)throw Error("强度曲线需要 2–32 个按时间递增的点，时间从 0 到 1，强度为 0–2");
      }
      if("direction" in o&&!["multi","horizontal","vertical","diagonal"].includes(o.direction))throw Error("未知震动方向");
      if("color" in o&&(typeof o.color!=="string"||!/^#[a-f0-9]{6}$/i.test(o.color)))throw Error("color 应为六位色值");
    }else if(key==="dadBind"){
      if(!bindTypes.includes(o.type))throw Error("未知联动 "+o.type);
      if("axis" in o&&!["x","y","radial"].includes(o.axis))throw Error("未知遮罩方向");
    }else{
      if("mode" in o&&!["continuous","steps"].includes(o.mode))throw Error("未知推进模式");
      if("values" in o&&(!Array.isArray(o.values)||o.values.length<2||o.values.length>101||
        !o.values.every(v=>Number.isFinite(v)&&v>=0&&v<=100)))throw Error("values 需要 2 至 101 个 0–100 的数字");
    }
    return o;
  }
  const warned=new WeakMap();
  function read(el,key){
    try{return decode(key,el.dataset[key])}
    catch(e){
      if(warned.get(el)!==e.message){console.warn("[Deck] "+key+" "+e.message,el);warned.set(el,e.message)}
      return {};
    }
  }
  const P="[data-dad-progress]", S="[data-dad-shake]", B="[data-dad-bind]";
  const owners=(root,selector)=>[...(root.matches(selector)?[root]:[]),...root.querySelectorAll(selector)];
  const states=new WeakMap();
  function steps(slide) {
    let count=0;
    for(const el of owners(slide,P)){
      const p=progress(read(el,"dadProgress"));
      count=Math.max(count,p.first+(p.steps?p.n-1:0));
    }
    for(const el of owners(slide,S)){
      const p=read(el,"dadShake");
      if(p.at==null)count=Math.max(count,p.step||0);
    }
    return count;
  }
  function create(root,step=0) {
    if(!root)return null;
    const drivers=owners(root,P), targets=owners(root,S);
    if(!drivers.length&&!targets.length)return null;
    clear(root);
    const saved=new Map(),tracks=[],groups=new Map();
    let duration=0,disposed=false;
    function keep(el,key) {
      if(!saved.has(el))saved.set(el,new Map());
      const s=saved.get(el);
      if(!s.has(key))s.set(key,key==="text"?el.textContent:[el.style.getPropertyValue(key),el.style.getPropertyPriority(key)]);
    }
    function restore(el,map) {
      for(const [name,v] of map) {
        if(name==="text")el.textContent=v;
        else if(v[0])el.style.setProperty(name,...v);
        else el.style.removeProperty(name);
      }
    }
    function style(el,k,v){keep(el,k);el.style.setProperty(k,String(v))}
    for (const driver of drivers) {
      const p=progress(read(driver,"dadProgress"),step);
      groups.set(driver,p);duration=Math.max(duration,p.duration);
      const updates=owners(driver,B).filter(el=>el.closest(P)===driver).map(el=>{
        const opt=read(el,"dadBind"), type=opt.type;
        const start=num(opt.start,0,0,100), end=num(opt.end,100,0,100);
        const a=num(opt.from,0,-1e12,1e12),b=num(opt.to,type==="number"?100:1,-1e12,1e12);
        const length=type==="path"&&el.getTotalLength?el.getTotalLength():0;
        return pct=>{
          const k=clamp((pct-start)/(end-start||1)), val=a+(b-a)*k, rest=(1-k)*100;
          switch(type) {
            case "number":
              if(el.children.length)break;
              keep(el,"text");el.textContent=(opt.prefix||"")+val.toFixed(num(opt.decimals,0,0,6))+(opt.suffix||"");break;
            case "bar":case "mask":
              style(el,"clip-path",opt.axis==="radial"?"circle("+(k*71)+"% at center)":opt.axis==="y"?
                "inset("+rest+"% 0 0 0)":"inset(0 "+rest+"% 0 0)");break;
            case "path":
              if(length){style(el,"stroke-dasharray",length);style(el,"stroke-dashoffset",(1-k)*length)}break;
            case "x":case "y":style(el,"translate",type==="x"?val+"px 0":"0 "+val+"px");break;
            case "scale":case "opacity":style(el,type,val);break;
          }
        }
      });
      const pulses=[];
      for(const el of driver.querySelectorAll(B)){
        const opt=read(el,"dadBind");
        if(el.closest(P)!==driver||opt.type!=="pulse")continue;
        const at=p.crossing(num(opt.at,100,0,100)),d=num(opt.duration,.42,.05,30);
        if(Number.isFinite(at))duration=Math.max(duration,at+d);
        pulses.push(t=>{const u=clamp((t-at)/d);style(el,"scale",1+Math.sin(Math.PI*u)*num(opt.amount,.12,0,2))})
      }
      tracks.push(t=>{
        const local=p.active?Math.min(t,p.duration):p.past?p.endTime:0;
        const pct=p.value(local);
        style(driver,"--dad-progress",pct/100);
        for(const fn of updates)fn(pct);
        for(const fn of pulses)fn(t);
        driver.dispatchEvent(new CustomEvent("dad:progress",{detail:{value:pct,step,time:local,duration:p.endTime}}));
      });
    }
    for(const el of targets) {
      const raw=read(el,"dadShake"),p=shake(raw);
      const start=raw.at!=null ? groups.get(el.closest(P))?.crossing(+raw.at) : (+raw.step||0)===step?0:Infinity;
      if(!Number.isFinite(start))continue;
      duration=Math.max(duration,start+p.delay+p.duration);
      const full=el===root||el.hasAttribute("data-dad-cover");
      const w=el.offsetWidth||1920,h=el.offsetHeight||1080;
      const flash=p.flash?document.createElement("i"):null;
      if(flash){
        flash.dataset.dadTransient="";
        flash.style.cssText="position:absolute;inset:0;pointer-events:none;z-index:1000;opacity:0;background:radial-gradient(ellipse,"+p.color+",transparent 78%)";
        el.append(flash);
      }
      tracks.push(t=>{
        const {x,y,z,r,light}=pose(p,t-start);
        const sn=Math.abs(Math.sin(r*Math.PI/180));
        // Reserve a smoothly varying border for rumble so that crossing
        // the center does not cause a tiny zoom on every half cycle.
        let safe=1;
        if(p.cover&&full){
          safe+=Math.max((2*Math.abs(x)+h*sn)/w,(2*Math.abs(y)+w*sn)/h);
          if(p.type==="rumble"){
            const u=sourceAt(p,(t-start-p.delay)/p.duration);
            const amp=rumbleEnvelope(p,u)*gain(p,u);
            safe=Math.max(safe,1+amp*(2*p.strength+Math.max(w,h)*p.rotation*Math.PI/180)/Math.min(w,h));
          }
        }
        style(el,"translate",x+"px "+y+"px");style(el,"rotate",r+"deg");style(el,"scale",Math.max(z,safe));
        if(flash)flash.style.opacity=light;
      });
    }
    const api={duration,finish(){
        if(disposed)return;
        api.seek(duration);
        for(const el of targets) {
          const map=saved.get(el);
          if(map)for(const key of ["translate","scale","rotate"])if(map.has(key))restore(el,[[key,map.get(key)]]);
        }
        root.querySelectorAll("[data-dad-transient]").forEach(el=>el.remove())
      },seek(t){if(!disposed)for(const fn of tracks)fn(t)},
      clean(copy){
        const all=owners(root,P+","+B+","+S),copies=owners(copy,P+","+B+","+S);
        all.forEach((el,i)=>{if(saved.has(el)&&copies[i])restore(copies[i],saved.get(el))});
        copy.querySelectorAll("[data-dad-transient]").forEach(el=>el.remove());
      },
      dispose(){
        if(disposed)return;
        disposed=true;states.delete(root);saved.forEach((map,el)=>restore(el,map));
        root.querySelectorAll("[data-dad-transient]").forEach(el=>el.remove())
      }};
    states.set(root,api);return api;
  }
  function clear(root){states.get(root)?.dispose()}
  function settle(root,step){const c=create(root,step);if(c)c.finish()}
  function clean(root,copy){states.get(root)?.clean(copy)}
  const attr=raw=>JSON.stringify(raw).replaceAll("&","&amp;").replaceAll("'","&#39;").replaceAll("<","&lt;");
  function markup(id,config={},fixed=true) {
    if(id==="shake")return "<div style=\"position:absolute;inset:0\" data-dad-cover data-dad-shake='"+attr(decode("dadShake",{type:"cinematic",...config}))+"'>\n  <!-- "+(fixed?"放入受力层，固定前景放在容器外":"将主体和前景一起放入容器")+" -->\n</div>";
    if(id!=="progress")throw new Error("没有该动作");
    const {effect,...opts}=config;
    decode("dadProgress",opts);
    if(effect)decode("dadShake",effect);
    const effectAttrs=effect?" data-dad-shake='"+attr(effect)+"'":"";
    return "<div style=\"position:relative;width:600px;color:inherit;font:700 64px monospace\" data-dad-progress='"+attr(opts)+"'>\n"+
      "  <span data-dad-bind='{\"type\":\"number\",\"suffix\":\"%\"}'>100%</span>\n"+
      "  <div style=\"position:relative;height:14px;background:#8993a33b\""+effectAttrs+"><div data-dad-bind=\"bar\" style=\"height:100%;background:currentColor\"></div></div>\n</div>";
  }
  const api={catalog,presets,names,sonar,pose,shake,hitFraction,hitTime,sourceAt,timeAt,gain,progress,steps,create,clear,settle,clean,markup,decode};
  if(typeof module!=="undefined")module.exports=api;
  if(typeof window!=="undefined")window.DadCues=api;
})();

/* @author-only */
// Browser-only editing controls shared by the offline M panel and the gallery.
// Nothing is mounted in playback mode or exported as slide content.
if(typeof window!=="undefined")window.DadControls=(()=>{
  "use strict";
  const C=window.DadCues;
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const round=v=>Number(v.toFixed(6));
  const rates={duration:.01,delay:.01,amount:.005,scale:.01,speed:.01,zoom:.005,rotation:.01,
    opacity:.005,flash:.005,hz:.05,decay:.02,ramp:.005,at:.25,start:.25,end:.25,
    x:2,y:2,width:2,height:2,wind:.5,angle:.5,strength:.25,progress:.25};
  let stop=null;
  const emit=(el,type)=>el.dispatchEvent(new Event(type,{bubbles:true}));
  function scrub(input,key,speed=rates[key]??1){
    if(!input||input.type!=="number"||input.hasAttribute("data-scrub"))return;
    const integer=["count","seed","decimals","step"].includes(key);
    const hint="左右拖动调节，按住 Shift 慢调，单击输入，Esc 取消拖动";
    input.dataset.scrub=key;
    input.title=input.title?input.title+" · "+hint:hint;
    input.step=integer?"1":"any";
    const limit=v=>clamp(v,input.min===""?-Infinity:+input.min,input.max===""?Infinity:+input.max);
    function write(v){
      const value=round(limit(integer?Math.round(v):v));
      if(input.valueAsNumber===value)return;
      input.value=value;
      emit(input,"input");
    }
    input.addEventListener("keydown",e=>{
      if(!["ArrowUp","ArrowDown"].includes(e.key))return;
      e.preventDefault();
      const tick=integer?1:(e.shiftKey?.1:1)*speed;
      const old=input.value;
      write((input.valueAsNumber||0)+(e.key==="ArrowUp"?tick:-tick));
      if(input.value!==old)emit(input,"change");
    });
    const start=e=>{
      if(e.target!==input&&e.target.closest("input,button,select"))return;
      if(e.button!==0||!e.isPrimary||input.disabled||input.readOnly)return;
      if(input.getRootNode().activeElement===input&&e.detail>1)return;
      if(stop)stop(false);
      if(e.target!==input)e.preventDefault();
      const x=e.clientX,id=e.pointerId,old=input.value;
      let last=x,drag=false,raw=input.valueAsNumber||0;
      input.setPointerCapture(id);
      const move=ev=>{
        if(ev.pointerId!==id)return;
        if(!drag&&Math.abs(ev.clientX-x)<3)return;
        if(!drag){drag=true;input.dataset.dragging="";input.ownerDocument.getSelection()?.removeAllRanges()}
        ev.preventDefault();
        raw=limit(raw+(ev.clientX-last)*speed*(ev.shiftKey?.1:1));
        last=ev.clientX;
        write(raw);
      };
      function end(ev){
        if(ev.pointerId===id)finish(ev.type!=="pointerup");
      }
      function finish(cancel){
        input.removeEventListener("pointermove",move);
        for(const event of ["pointerup","pointercancel","lostpointercapture"])input.removeEventListener(event,end);
        stop=null;
        delete input.dataset.dragging;
        if(input.hasPointerCapture(id))input.releasePointerCapture(id);
        if(cancel){
          if(input.value!==old){input.value=old;emit(input,"input")}
        }else if(drag){
          if(old!==input.value){
            emit(input,"change");
            emit(input,"dad:scrubend");
          }
        }else if(input.isConnected){
          input.focus({preventScroll:true});input.select();
        }
      }
      stop=finish;
      input.addEventListener("pointermove",move);
      for(const event of ["pointerup","pointercancel","lostpointercapture"])input.addEventListener(event,end);
    };
    input.addEventListener("pointerdown",start);
    // Labels are an additional, wider target. Avoid intercepting an adjacent slider.
    queueMicrotask(()=>{
      const grip=input.closest("label")||input.closest("#dmSliders > div")?.querySelector("span");
      if(!grip)return;
      grip.title=input.title;
      Object.assign(grip.style,{cursor:"ew-resize",touchAction:"pan-y",userSelect:"none"});
      grip.addEventListener("pointerdown",e=>{if(e.target!==input)start(e)});
    });
  }
  window.addEventListener("keydown",e=>{
    if(e.key==="Escape"&&stop){e.stopImmediatePropagation();e.preventDefault();stop(true)}
  },true);
  // Keep range controls for coarse moves; the readout is also an editable number.
  function pair(range,value,key,label,onValue){
    const box=document.createElement("input");
    Object.assign(box,{type:"number",id:"number-"+key,min:range.min,max:range.max,value,required:true});
    box.setAttribute("aria-label",label+"数值");
    range.setAttribute("aria-label",label);
    scrub(box,key);
    const tick=Number(range.step)||1;
    range.step=box.step;
    range.value=value;
    let current=value;
    range.oninput=()=>{
      const n=round(Math.round(+range.value/tick)*tick);
      box.value=clamp(n,+range.min,+range.max);onValue(current=+box.value);
    };
    box.oninput=()=>{
      if(!box.validity.valid)return;
      range.value=box.value;
      onValue(current=box.valueAsNumber);
    };
    box.onblur=()=>{box.value=current};
    return box;
  }
  function curve(container,p,host){
    const root=container.shadowRoot||container.attachShadow({mode:"open"});
    const by=id=>root.getElementById(id);
    root.innerHTML=`
      <style>
        :host{display:block;min-width:0;font:12px/1.4 "Segoe UI","Microsoft YaHei UI",sans-serif;
          --ink:#172c33;--soft:#596469;--border:#c9cfcc;--bg:#fffefa;--pen:#007e78;--peak:#b54822;--wash:#eef5ef}
        :host([dark]){--ink:#edf2fa;--soft:#adbed2;--border:#3d4b5d;--bg:#181e28;--pen:#78e3d4;--peak:#ffc071;--wash:#223644}
        *{box-sizing:border-box}
        section{color:var(--ink);background:var(--bg);border:1px solid var(--border);border-radius:9px;padding:10px}
        .row,.grid{display:flex;gap:6px;align-items:center;justify-content:space-between}
        .grid{display:grid;grid-template-columns:1fr 1fr}
        b{font-size:14px}
        button,input,select{color:inherit;background:transparent;border:1px solid var(--border);border-radius:5px;min-width:0;cursor:pointer;
          font:inherit;line-height:1.3;padding:5px 6px}
        select{max-width:56%;color:var(--pen);font-weight:600}
        option{background:var(--bg);color:var(--ink)}
        button{flex:1;white-space:nowrap}
        button:disabled,input:disabled{opacity:.45;cursor:default}
        button:not(:disabled):hover,button:focus,input:focus,input:hover{border-color:var(--pen);outline:none}
        input{width:100%;text-align:right;cursor:ew-resize;touch-action:pan-y;font:13px/1.2 Consolas,monospace;color:var(--ink);background:var(--wash)}
        input::-webkit-inner-spin-button{display:none}
        input[data-dragging]{color:var(--pen);outline:1px solid var(--pen);user-select:none}
        label{display:flex;align-items:center;color:var(--soft);gap:6px;white-space:nowrap}
        .grid label{display:grid;grid-template-columns:1fr;gap:3px}
        #hitRow{color:var(--peak);margin:5px 0 8px}
        #hit{max-width:74px;color:var(--peak)}
        #hitRow[hidden]{display:none}
        output{font-variant-numeric:tabular-nums}
        svg{width:100%;display:block;overflow:visible;margin:5px 0 3px;touch-action:none;cursor:default;user-select:none}
        svg text{fill:var(--soft);font:11px Consolas,monospace}
        #handles circle{cursor:move;stroke:var(--pen);stroke-width:2;fill:var(--bg)}
        #handles .chosen{fill:var(--pen);stroke:var(--bg)}
        #marker,#grip{cursor:ew-resize}
        #grip{pointer-events:stroke}
        #ghost{stroke:var(--soft);stroke-dasharray:3 3;opacity:.65;fill:none;pointer-events:none}
        #handles circle.edge{cursor:ns-resize}
        #handles circle.time{cursor:ew-resize}
        #buttons{margin-top:9px;gap:5px}
        #try{color:var(--pen);border-color:currentColor}
        #tip{min-height:16px;color:var(--soft);font-size:11px;margin:6px 0 0}
        #now{stroke:var(--ink);opacity:.68;pointer-events:none}
        #name{font-weight:600;color:var(--pen)}
        #meta{font-size:11px;color:var(--soft);margin:5px 0 2px}
        #shape{max-width:48%}
        #view{flex:none;padding:3px 7px;color:var(--pen)}
        #tip{line-height:1.55}
      </style>
      <section>
        <div class="row"><b>震动曲线</b><select aria-label="曲线预设" id="shape"><option value="base">原预设</option><option value="build">前轻后重</option><option value="accent">突出冲击</option><option value="tail">柔和收尾</option><option value="custom" disabled>自定义</option></select></div>
        <div class="row" id="meta"><span id="axis"></span><button type="button" id="view"></button></div>
        <svg id="chart" viewBox="0 0 300 143" role="img" aria-label="横轴为动作时间，纵轴为震幅或倍率。">
          <g fill="none" stroke="var(--border)" stroke-width=".8"><path d="M34 19H290M34 70H290M34 121H290M98 19V121M162 19V121M226 19V121" stroke-dasharray="3 3"/><path d="M34 19V121H290"/></g>
          <text x="0" y="23">200%</text><text x="0" y="74">100%</text><text x="13" y="124">0%</text>
          <text x="31" y="138">0s</text><text id="end" x="292" y="138" text-anchor="end"></text>
          <path id="wave" fill="var(--pen)" opacity=".23"/>
          <path id="ghost"/>
          <path id="line" stroke="var(--pen)" fill="none" stroke-width="2.4"/>
          <path id="grip" fill="none" stroke="transparent" stroke-width="10"/>
          <g id="marker"><path d="M0 14V121" stroke="var(--peak)" stroke-width="1.4" stroke-dasharray="4 2"/><path d="M-7 3H7V9L0 16L-7 9Z" fill="var(--peak)"/><rect x="-7" width="14" height="121" fill="transparent"/></g>
          <path id="now" d="M0 20V121" stroke-width="1.5"/>
          <g id="handles"></g>
        </svg>
        <div class="row" id="hitRow"><label>冲击点 s<input id="hit" type="number"/></label><output id="arrival"></output></div>
        <div class="grid"><label>点时间 s<input type="number" id="pos"/></label><label><span id="ampName">震幅 %</span><input id="amp" type="number" min="0" max="200"/></label></div>
        <div class="row" style="margin-top:8px"><span id="name"></span><select id="ease" title="力度点之间的插值方式" aria-label="力度插值"><option value="smooth">平滑</option><option value="linear">线性</option><option value="in">渐入</option><option value="out">渐出</option></select></div>
        <div class="row" id="buttons"><button id="add">加点</button><button id="remove">删点</button><button id="reset">重置</button><button id="try">试播</button></div>
        <p id="tip">左右调节奏 · 上下调力度</p>
      </section>`;
    const chart=by("chart"),hasHit=!!C.hitFraction(p);
    // Project the editable gains onto the actual, normalized motion. The reference
    // comes from the playback sampler, and stays fixed while a gain is edited.
    let reference,cacheKey,peak,neutral,multiplier=false;
    const steps=384;
    const baseAt=u=>{
      const a=C.pose(reference,u*reference.duration);
      return Math.max(Math.hypot(a.x,a.y)/(reference.strength||1),Math.abs(a.r)/(reference.rotation||1));
    };
    const level=u=>peak?Math.min(1,baseAt(u)/peak):0;
    const scaleAt=u=>multiplier?1:level(u);
    const asGain=(u,y,fallback=1)=>{
      const a=scaleAt(u);
      return a<.0001?fallback:clamp(y/a,0,2);
    };
    function sampleBase(){
      const d=Number.isFinite(p.duration)&&p.duration>0?p.duration:1;
      const sample=C.shake({...p,curve:undefined,curveEase:undefined,timing:undefined,duration:d,delay:0});
      const key=JSON.stringify(sample);
      if(cacheKey===key)return;
      cacheKey=key;reference=sample;
      const profile=Array.from({length:steps+1},(_,i)=>baseAt(i/steps));
      peak=Math.max(...profile);
      const h=C.hitFraction(sample),top=profile.indexOf(peak)/steps;
      const times=[0,...(p.timing||[]).map(([s])=>s),1];
      function anchor(u){
        if(times.length<32&&times.every(t=>Math.abs(u-t)>.053))times.push(round(u));
      }
      anchor(top);
      if(h){
        anchor(h*.87);anchor(h*.61);
        if(times.length<32&&!times.some(s=>s>0&&s<h))times.push(round(h*.61));
        if(times.length<32&&!times.some(s=>s>h&&s<1))times.push(round(h+(1-h)*.28));
      }
      // Neutral guides are created only for editing. Opening or resetting a
      // preset never serializes them, so a second envelope cannot be applied.
      const extrema=[];
      for(let i=1;i<steps;i++){
        if(profile[i]>=profile[i-1]&&profile[i]>profile[i+1]&&profile[i]>.065*peak)extrema.push(i);
      }
      for(const i of extrema.sort((a,b)=>profile[b]-profile[a])){
        if(times.length>=7)break;
        anchor(i/steps);
      }
      if(!h&&times.length<5)for(const u of [.2,.45,.68])anchor(u);
      neutral=times.sort((a,b)=>a-b).map(t=>[t,1]);
    }
    sampleBase();
    const points=()=>p.curve||neutral;
    const placed=s=>C.timeAt(p,s);
    const movable=s=>s>0&&s<1&&s!==C.hitFraction(p);
    function bounds(s){
      if(!movable(s))return [s,s];
      const h=C.hitFraction(p);
      let lo=s<h?0:h,hi=s<h?h:1;
      for(const [source,time] of p.timing||[]){
        if(source<s)lo=Math.max(lo,time);
        if(source>s)hi=Math.min(hi,time);
      }
      const gap=Math.min(.006,(hi-lo)/8);
      return [lo+gap,hi-gap];
    }
    function retime(s,t){
      if(!movable(s))return;
      const [lo,hi]=bounds(s);
      const at=clamp(round(t),lo,hi);
      const next=(p.timing||[]).filter(([u])=>u!==s);
      if(Math.abs(at-s)>.000001)next.push([s,at]);
      if(next.length)p.timing=next.sort((a,b)=>a[0]-b[0]);
      else delete p.timing;
      by("shape").value=p.timing||p.curve?"custom":"base";
    }
    const peakIndex=()=>points().reduce((j,[t],i,a)=>level(t)>level(a[j][0])?i:j,0);
    const x=u=>34+256*u,y=g=>121-51*g;
    const fixed=v=>+v.toFixed(5);
    let index=peakIndex(),drag=null;
    const duration=()=>Number.isFinite(p.duration)&&p.duration>0?p.duration:1;
    const localStart=()=>host.start?.()??(p.delay||0);
    by("hitRow").hidden=!hasHit;by("marker").style.display=hasHit?"":"none";
    by("shape").value=p.curve||p.timing?"custom":"base";
    by("ease").value=p.curveEase||"smooth";
    function playhead(t){
      const u=(t-localStart())/duration();
      by("now").style.display=u>=0&&u<=1?"":"none";
      if(u>=0&&u<=1)by("now").setAttribute("transform","translate("+x(u)+" 0)");
    }
    function refresh(){
      sampleBase();
      const list=points(),d=duration(),hit=C.hitFraction(p);
      index=Math.min(index,list.length-1);
      if(!p.curve&&list[index][0]===1&&index!==0&&drag?.marker)index=peakIndex();
      const [u,v]=list[index];
      let path="",wave="M34 121";
      for(let j=0;j<=steps;j++){
        const k=j/steps,source=C.sourceAt(p,k),g=C.gain(p,source),amp=level(source)*g;
        path+=(j?"L":"M")+fixed(x(k))+" "+fixed(y(multiplier?g:amp));
        wave+="L"+fixed(x(k))+" "+fixed(y(amp));
      }
      by("axis").textContent=multiplier?"倍率 · 100% 保持原样":"震幅 · 原峰值为 100%";
      by("view").textContent=multiplier?"返回震幅":"查看倍率";
      by("ampName").textContent=multiplier?"倍率 %":"震幅 %";
      chart.setAttribute("aria-label","左右拖动调整运动节奏，上下拖动圆点调整力度，橙色标记控制冲击时刻。");
      by("line").setAttribute("d",path);
      by("grip").setAttribute("d",path);
      by("ghost").setAttribute("d",drag?.axis==="x"?drag.line:"");
      by("wave").setAttribute("d",wave+"L290 121Z");
      by("handles").innerHTML=list.map(([t,a],i)=>{
        const cls=(i===index?"chosen ":"")+(!movable(t)?"edge":i===index&&drag?.axis==="x"?"time":"");
        return '<circle data-idx="'+i+'" cx="'+x(placed(t))+'" cy="'+y(scaleAt(t)*a)+'" r="'+(i===index?6.4:4.8)+'" class="'+cls+'"/>';
      }).join("");
      by("marker").setAttribute("transform","translate("+x(hit)+" 0)");
      by("end").textContent=fixed(d)+"s";
      by("name").textContent=drag?.axis==="x"?(drag.time*d).toFixed(3)+" → "+(placed(u)*d).toFixed(3)+" s":"控制点 "+(index+1)+" / "+list.length;
      by("remove").disabled=!index||index===list.length-1;
      by("pos").disabled=!movable(u);
      by("add").disabled=list.length>=32;
      function field(id,value,min,max){
        const node=by(id);
        node.min=min;node.max=max;
        if(root.activeElement!==node||node.hasAttribute("data-dragging")){
          const digits=id==="amp"?2:3;
          node.value=clamp(+value.toFixed(digits),min,max);
        }
      }
      const available=scaleAt(u);
      by("amp").disabled=available<.0001;
      by("amp").title="左右拖动，Shift 慢调。此处可调至 "+(200*available).toFixed(2)+"%";
      by("tip").textContent="横拖曲线调节奏 · 竖拖圆点调力度"+(hasHit?" · 橙标调冲击":"");
      by("pos").title="左右拖动改变动作到达此处的时间，Shift 慢调";
      field("amp",v*100*available,0,Math.floor(available*20000)/100);
      const [minTime,maxTime]=bounds(u);
      field("pos",placed(u)*d,minTime*d,maxTime*d);
      field("hit",d*hit,.05*d,.95*d);
      by("arrival").textContent="段内 "+(localStart()+d*hit).toFixed(3)+" s";
      playhead(host.time());
    }
    function update(fn){
      host.before?.();fn();refresh();host.change?.();
    }
    function setGain(v){
      const list=points().slice();
      list[index]=[list[index][0],round(clamp(v,0,2))];
      p.curve=list;by("shape").value="custom";
    }
    function add(){
      const list=points().slice();
      if(list.length>=32)return;
      let best=0,u;
      for(let i=1;i<list.length;i++){
        const mid=(list[i][0]+list[i-1][0])/2;
        const score=(list[i][0]-list[i-1][0])*(.02+scaleAt(mid));
        if(score>best){best=score;u=mid;index=i}
      }
      list.splice(index,0,[round(u),round(C.gain(p,u))]);
      p.curve=list;by("shape").value="custom";
    }
    function position(ev){
      const pt=new DOMPoint(ev.clientX,ev.clientY).matrixTransform(chart.getScreenCTM().inverse());
      return {u:clamp((pt.x-34)/256,0,1),v:clamp((121-pt.y)/51,0,2)};
    }
    chart.onpointerdown=ev=>{
      if(ev.button!==0||drag||!ev.isPrimary)return;
      const marker=!!ev.target.closest("#marker"),circle=ev.target.closest("[data-idx]");
      const stroke=ev.target===by("grip");
      if(!circle&&!marker&&!stroke)return;
      ev.preventDefault();
      root.activeElement?.blur();
      const origin=position(ev),saved=index,list=points();
      if(circle)index=+circle.dataset.idx;
      else if(stroke){
        // A pull on the line uses the closest guide on this side of the hit.
        // Clicks and drags never create new control points.
        const h=C.hitFraction(p);
        let nearest=Infinity;
        for(let i=0;i<list.length;i++){
          const s=list[i][0],dist=Math.abs(placed(s)-origin.u);
          if(movable(s)&&(s<h)===(origin.u<h)&&dist<nearest){
            nearest=dist;index=i;
          }
        }
        if(!Number.isFinite(nearest))return;
      }
      const [source,gain]=list[index];
      drag={id:ev.pointerId,marker,stroke,source,gain,origin,time:placed(source),hit:C.hitFraction(p),
        saved,shape:by("shape").value,original:{curve:p.curve,timing:p.timing,hit:p.hit},
        line:by("line").getAttribute("d"),changed:false,x:ev.clientX,y:ev.clientY};
      chart.setPointerCapture(ev.pointerId);
      stop=cancel=>end({pointerId:ev.pointerId,type:cancel?"pointercancel":"pointerup"});
      refresh();
    };
    chart.onpointermove=ev=>{
      if(!drag||drag.id!==ev.pointerId)return;
      const dx=ev.clientX-drag.x,dy=ev.clientY-drag.y;
      if(!drag.axis){
        if(Math.hypot(dx,dy)<3||(drag.stroke||drag.marker)&&Math.abs(dx)<3)return;
        drag.axis=drag.marker?"hit":drag.stroke||Math.abs(dx)>Math.abs(dy)?"x":"y";
      }
      const {u,v}=position(ev);
      const {source,origin,axis}=drag;
      if(axis==="x"&&!movable(source)||axis==="y"&&scaleAt(source)<.0001)return;
      update(()=>{
        if(axis==="hit")moveHit(drag.hit+u-origin.u);
        else if(axis==="x")retime(source,drag.time+u-origin.u);
        else setGain(asGain(source,drag.gain*scaleAt(source)+v-origin.v,drag.gain));
      });
      drag.changed=true;
    };
    function end(ev){
      if(!drag||drag.id!==ev.pointerId)return;
      const state=drag;drag=null;stop=null;
      if(chart.hasPointerCapture(state.id))chart.releasePointerCapture(state.id);
      if(!state.changed){refresh();return}
      if(ev.type==="pointerup"){refresh();host.finish?.()}
      else update(()=>{
        for(const [key,v] of Object.entries(state.original)){
          if(v===undefined)delete p[key];else p[key]=v;
        }
        index=state.saved;by("shape").value=state.shape;
      });
    }
    chart.onpointerup=chart.onpointercancel=chart.onlostpointercapture=end;
    for(const id of ["pos","amp","hit"]){
      const node=by(id);
      scrub(node,id,id==="amp"?1:.01);
      node.required=true;
      node.oninput=()=>{
        if(!node.validity.valid)return;
        update(()=>{
          const a=node.valueAsNumber;
          if(id==="hit")moveHit(a/duration());
          else{
            const [u,v]=points()[index];
            if(id==="pos")retime(u,a/duration());
            else setGain(asGain(u,a/100,v));
          }
        });
      };
      node.onchange=()=>{if(node.validity.valid)host.finish?.()};
      node.onblur=()=>refresh();
    }
    function moveHit(u){
      const old=C.hitFraction(p),next=round(clamp(u,.05,.95));
      if(p.timing&&next!==old){
        // Keep existing edits on the same side of a moving impact marker.
        const shift=t=>t<=old?t*next/old:next+(t-old)*(1-next)/(1-old);
        p.timing=p.timing.map(([s,t])=>[shift(s),shift(t)]);
        if(p.curve)p.curve=p.curve.map(([s,v])=>[s===0||s===1?s:shift(s),v]);
      }
      p.hit=next;
      if(!["custom","base"].includes(by("shape").value))shape();
      else if(!p.curve){sampleBase();index=peakIndex()}
    }
    function shape(){
        const h=C.hitFraction(p)||.35;
        const form=by("shape").value;
        if(form==="base")delete p.curve;
        else if(form==="build")p.curve=[[0,.28],[round(h*.8),.68],[h,1.55],[1,.65]];
        else if(form==="accent")p.curve=[[0,.7],[round(h*.85),.68],[h,1.8],[round(h+(1-h)*.28),.9],[1,.3]];
        else if(form==="tail")p.curve=[[0,1],[h,1],[round(h+(1-h)*.57),.3],[1,0]];
        index=form==="accent"||form==="build"?2:form==="tail"?1:peakIndex();
    }
    by("shape").onchange=()=>{
      update(()=>{delete p.timing;cacheKey=null;sampleBase();shape()});
      host.finish?.();
    };
    by("ease").onchange=()=>{update(()=>{p.curveEase=by("ease").value});host.finish?.()};
    by("view").onclick=()=>{multiplier=!multiplier;refresh()};
    by("add").onclick=()=>update(add);
    by("remove").onclick=()=>update(()=>{
      if(!index||index===points().length-1)return;
      p.curve=points().slice();
      const [[s]]=p.curve.splice(index,1);
      if(p.timing){
        p.timing=p.timing.filter(([u])=>u!==s);
        if(!p.timing.length)delete p.timing;
      }
      index--;by("shape").value="custom";
    });
    by("reset").onclick=()=>update(()=>{
      delete p.hit;delete p.curve;delete p.curveEase;delete p.timing;cacheKey=null;
      by("ease").value="smooth";by("shape").value="base";multiplier=false;sampleBase();index=peakIndex();
    });
    by("try").onclick=host.play;
    refresh();
    return {refresh,playhead};
  }
  return {curve,scrub,pair};
})();
/* @end-author */
