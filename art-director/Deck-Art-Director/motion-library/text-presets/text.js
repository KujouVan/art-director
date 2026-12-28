(() => {
 const get=id=>document.getElementById(id), ui=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node};
 const {textPresets,options,makeClip}=DeckMotion;
 const ids=Object.keys(textPresets);
 const advice={
  split:["粗黑或有力度的宋体短主标。把第一个字落下的时刻对准镜头切点。","细笔画遇到模糊会丢失。已经在快速推镜时，先试静止标题。"],
  "type-wave":["圆体、柔和手写体和轻快的小标题。看清基线上的先后起落。","严肃声明或多行正文会被连续起跳打断。"],
  "type-flip":["窄黑体、短英文或数字。适合翻牌、轮次和榜单揭晓。","检查侧转时的细横线。数字只需表达增量时优先试 count。"],
  "type-mask":["书法、楷体和高反差宋体。让整组字顺着画面向上揭开。","遮罩按字框揭开，不能模拟真实笔顺。检查长撇和末笔。"],
  "type-focus":["宋体、衬线体的安静主标题。让视线从中轴向两侧走。","左对齐的说明句通常无需聚焦。先给左右字留出空间。"],
  scramble:["技术副标、短代号和等宽英文。保留原文揭晓前的一小段等待。","此效果暂时用半角字符代替原文。中文和比例字体要检查行宽跳变。"],
  "type-terminal":["等宽体日志、呼号和短命令。用光标逐位交代顺序。","光标需有字形支持。出现方框时先换字体，长文按行显示。"],
  "type-glitch":["粗窄黑体的警示词或信号中断。用一次短促的故障强调异常。","避免反复闪断。真实风险提示、姓名、金额和结论要能直接读清。"],
  "type-digits":["等宽数字和仪表读数。适合翻新编号或揭晓终值。","只有目标数字有意义时再用。趋势和累计量请考虑 count 或直接显示。"],
  "type-hybrid":["粗黑短词、机械片名或单个口号。翻入和解码共同完成一次揭晓。","与复杂主视觉同时抢眼时，先保留一个动作。细字不宜再叠模糊。"]
 };
 function sample(box,id){
  box.className="samples";box.replaceChildren();
  const lines=[["cn","潮起之前"],["en","TIDE RISING"],["num","2026.08"]];
  const clips=lines.map(([kind,text])=>{
    const node=ui("div",text);node.className=kind;node.dataset.fx=id;box.append(node);
    return makeClip([{el:node,p:options(node)}])
  });
  return {duration:Math.max(...clips.map(c=>c.duration)),lengths:clips.map(c=>c.duration),
   seek(seconds){for(const c of clips)c.seek(Math.min(seconds,c.duration))},
   dispose(){clips.forEach(c=>c.dispose())}}
 }
 const pad=n=>String(n).padStart(2,"0");
 const fps=60, last=d=>Math.ceil(d*fps-1e-7);
 const spec=id=>{const n=ui("div","");n.dataset.fx=id;return options(n)};
 const lengths=clip=>clip.lengths.map(t=>t.toFixed(3)).join(" / ")+" s";
 // Render twelve independent paused clips on one sheet. Edge captures the actual styled DOM.
 if(location.search==="?capture"){
  get("lab").hidden=true;
  const sheet=get("capture");sheet.hidden=false;
  let clips=[];
  window.captureCard=async id=>{
   clips.forEach(c=>c.dispose());clips=[];sheet.replaceChildren();
   const params=spec(id);
   sheet.append(ui("h1",pad(ids.indexOf(id)+1)+"   "+textPresets[id][0]+"    /    "+id));
   const desc=ui("p",""),grid=ui("div","");grid.id="sheet-grid";sheet.append(desc,grid);
   const frames=[];
   for(let i=0;i<12;i++){
     const cell=ui("article",""),box=ui("div","");cell.className="proof-cell";cell.append(box);grid.append(cell);
     const clip=sample(box,id);clips.push(clip);
     const frame=Math.round(last(clip.duration)*i/11);
     clip.seek(frame/fps);
     cell.append(ui("small","F"+pad(frame)+"   ·   "+(frame/fps).toFixed(3)+"s"));frames.push(frame)
   }
   const first=clips[0];
   desc.textContent="基础 "+params.duration+"s    缓动 "+params.ease+"    位移 "+params.distance+"px    模糊 "+params.blur+"px    中 / 英 / 数总时长 "+lengths(first)+"    60 fps";
   await document.fonts.ready;
   return {id,params,frames,seconds:first.lengths,fontFamilies:[...sheet.querySelector(".samples").children].map(e=>getComputedStyle(e).fontFamily),final:[...grid.lastElementChild.querySelector(".samples").children].map(e=>e.textContent)};
  };
  return;
 }
 const media=matchMedia("(prefers-reduced-motion: reduce)");
 const range=get("clock"),buttons=[];
 let clip,active,frame=0,raf=0,playing=false,start,hold;
 function seek(f){
  frame=Math.max(0,Math.min(Number(range.max),f));range.value=frame;
  get("position").value="F"+pad(frame)+" / "+range.max+" · "+(frame/fps).toFixed(2)+" s";
  clip.seek(frame/fps)
 }
 function tick(t){
  if(!playing)return;
  if(t<hold){raf=requestAnimationFrame(tick);return}
  if(hold){hold=0;start=t}
  seek(Math.floor((t-start)*fps/1000));
  if(frame===+range.max){
    if(!get("loop").checked)return play(false);
    hold=t+840
  }
  raf=requestAnimationFrame(tick)
 }
 function play(on){
  playing=on;hold=0;cancelAnimationFrame(raf);
  const b=get("play");b.title=on?"暂停":"播放";b.textContent=on?"Ⅱ":"▶";b.setAttribute("aria-label",b.title);
  if(on){if(frame===+range.max)seek(0);start=performance.now()-frame*1000/fps;raf=requestAnimationFrame(tick)}
 }
 function choose(id){
   play(false);clip?.dispose();active=id;get("attrs").hidden=true;get("copy").textContent="复制动效属性";
   buttons.forEach(b=>b.setAttribute("aria-pressed",b.dataset.id===id));
   const [name,,,,,about]=textPresets[id],p=spec(id);
   get("fx").textContent=id;get("label").textContent=name;get("about").textContent=about;
   [get("use").textContent,get("avoid").textContent]=advice[id];
   get("index").textContent=pad(ids.indexOf(id)+1)+"  /  "+ids.length;
   get("card").src=get("large").href=id+".png";get("card").alt=name+" · 同一组文字的十二个时刻";
   clip=sample(get("live"),id);range.max=last(clip.duration);
   const meta=get("meta");meta.replaceChildren();
   for(const [key,v] of [["基础时长",p.duration+" s"],["中 / 英 / 数",lengths(clip)],["缓动",p.ease],["位移 / 模糊",p.distance+" / "+p.blur+" px"]])meta.append(ui("dt",key),ui("dd",v));
   seek(media.matches?+range.max:0);play(!media.matches)
 }
 ids.forEach((id,i)=>{
  const b=ui("button",textPresets[id][0]);b.prepend(ui("span",pad(i+1)));b.dataset.id=id;
  b.onclick=()=>choose(id);buttons.push(b);get(i<5?"form-presets":"code-presets").append(b)
 });
 get("play").onclick=()=>play(!playing);
 get("restart").onclick=()=>{seek(0);play(true)};
 range.oninput=()=>{play(false);seek(+range.value)};
 get("copy").onclick=async()=>{
  const attrs='data-fx="'+active+'"';
  try{await navigator.clipboard.writeText(attrs);get("copy").textContent="已复制 "+active}
  catch{const input=get("attrs");input.value=attrs;input.hidden=false;input.select()}
 };
 media.addEventListener("change",()=>{if(media.matches){play(false);seek(+range.max)}});
 choose(ids.includes(location.hash.slice(1))?location.hash.slice(1):ids[0])
})();
