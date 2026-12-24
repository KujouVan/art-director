/* DOM demonstrations use the exact production sampler, including the step clock. */
window.CueGallery=(()=>{
  const $=id=>document.getElementById(id), C=window.DadCues, view=$("cue-view");
  let step=1,editor=null,clock=0;
  function clearCurve(p){
    delete p.hit;delete p.curve;delete p.curveEase;delete p.timing;
  }
  const config=id=>id==="shake"?{...C.shake({type:"cinematic",delay:.25}),fixed:true}:
    {values:[38,52,68,84,100],duration:3.2,ramp:.48,mode:"continuous",flash:0,strength:0,at:84};
  function options(id,p){
    if(id==="shake"){const {fixed,...raw}=p;return raw}
    const {at,strength,flash,...raw}=p;
    if(strength||flash)raw.effect={at,strength,flash,type:"impact",rotation:0};
    return raw;
  }
  function controls(id,p,rebuild,reset){
    const box=$("params");box.replaceChildren();
    function field(key,label,node,wide=false){
      const tag=document.createElement("label");
      node.id="field-"+key;
      if(wide)tag.className="wide";
      tag.append(label,node);box.append(tag);return tag
    }
    function menu(key,label,choices){
      const s=document.createElement("select");
      for(const [value,name] of Object.entries(choices))s.add(new Option(name,value));
      s.value=p[key];field(key,label,s,true);
      s.onchange=()=>{p[key]=s.value;
        if(key==="type"){
          clearCurve(p);Object.assign(p,C.presets[p.type],{seed:p.type==="charge"?91:42});
        }
        if(key==="mode"){step=1;p.duration=p.mode==="steps"?.8:3.2}
        reset()
      }
    }
    function slider(key,label,min,max,tick){
      const s=document.createElement("input");
      Object.assign(s,{type:"range",min,max,step:tick,value:p[key]});
      const parent=field(key,label,s);
      const out=DadControls.pair(s,p[key],key,label,v=>{p[key]=v;editor?.refresh();rebuild()});
      parent.insertBefore(out,s);
    }
    if(id==="shake"){
      menu("type","动作",C.names);
      if(p.type==="charge"){
        const button=document.createElement("button");
        button.id="sonar-preset";button.className="wide";
        button.textContent="套用《深海声呐》参数 · 含回撤";
        button.onclick=()=>{clearCurve(p);Object.assign(p,C.sonar);reset()};
        box.append(button);
      }
      const host=document.createElement("div");
      host.id="galleryCurve";
      box.append(host);
      const replay=()=>$("replay").click();
      editor=DadControls.curve(host,p,{time:()=>clock,change:()=>rebuild(),play:replay,
        finish:()=>{if(!matchMedia("(prefers-reduced-motion: reduce)").matches)replay()}});
      menu("direction","方向",{multi:"双轴",horizontal:"横向",vertical:"纵向",diagonal:"斜向"});
      slider("hz","频率 Hz",1,24,.1);slider("decay","衰减",.1,5,.1);
      slider("rotation","旋转 °",0,5,.01);slider("zoom","倍率",1,1.5,.01);
      slider("seed","种子",0,999,1);slider("delay","延迟 s",0,2,.05);
      const s=document.createElement("input");s.type="checkbox";s.checked=p.fixed;
      field("fixed","固定前景",s);s.onchange=()=>{p.fixed=s.checked;rebuild()};
      const color=document.createElement("input");color.type="color";color.value=p.color;
      field("color","闪光色",color);color.oninput=()=>{p.color=color.value;rebuild()};
    }else{
      menu("mode","播放",{continuous:"连续",steps:"逐次点击"});
      const stops=document.createElement("input");
      stops.type="text";stops.value=p.values.join(", ");
      field("values","节点 %",stops,true);
      stops.onchange=()=>{
        const a=stops.value.trim().split(/[,，\s]+/).map(Number);
        if(a.length<2||a.length>101||a.some(x=>!(x>=0&&x<=100))){stops.value=p.values.join(", ");$("hint").textContent="请输入 2 至 101 个 0–100 的进度值。";return}
        p.values=a;step=1;reset()
      };
      slider("ramp","推进占比",.1,1,.05);slider("at","冲击阈值 %",1,100,1)
    }
    slider("strength","位移 px",0,55,1);slider("duration","时长 s",.1,8,.05);slider("flash","闪光",0,1,.01)
  }
  const ticks=Array.from({length:120},(_,i)=>'<path transform="rotate('+i*3+')" d="M0 -333v'+(i%5?12:34)+'"/>').join("");
  function draw(id,p){
    const raw=options(id,p),shake=id==="shake";
    C.clear(view);
    $("advance").hidden=shake||p.mode!=="steps";$("track").hidden=!shake;
    const fg='<div style="position:absolute;left:86px;top:72px;font:700 34px monospace;letter-spacing:5px">DAD　/　'+(shake?'CAMERA':'SYNC')+'</div>';
    view.innerHTML='<div class="subject" data-dad-cover><svg viewBox="0 0 1920 1080" width="1920" height="1080"><defs><pattern id="grid" width="80" height="80" patternUnits="userSpaceOnUse"><path stroke="#2b474f" stroke-width="2" fill="none" d="M0 80V0H80"/></pattern></defs><rect width="100%" height="100%" fill="url(#grid)"/><g transform="translate(960 505)" fill="none" stroke="#69e5d3" stroke-width="4">'+ticks+'<circle r="354" stroke-width="2"/><circle r="245" stroke="#34484e" stroke-width="16"/><circle r="245" stroke-width="16" transform="rotate(-90)" data-dad-bind="path"/><path stroke="#ff9360" stroke-width="15" d="M-405 -216v-182h182m446 0h182v182m0 432v182h-182m-446 0h-182v-182"/>'+(shake?'<circle r="139" stroke-width="3"/><circle r="46" stroke="#ff9360" stroke-width="18"/>':'')+'</g></svg></div>';
    const subject=view.firstElementChild;
    if(shake){
      subject.dataset.dadShake=JSON.stringify(raw);
      (p.fixed?view:subject).insertAdjacentHTML("beforeend",fg+'<svg width="1920" height="1080" style="position:absolute;inset:0"><path stroke="white" stroke-width="4" d="M770 505h380M960 315v380"/></svg>');
      let d="";
      for(let i=0;i<=180;i++){const pt=C.pose(p,p.delay+i*p.duration/180);d+=(i?"L":"M")+(960+pt.x*6)+" "+(505+pt.y*6)}
      view.insertAdjacentHTML("beforeend",'<svg class="trail" style="position:absolute;inset:0" width="1920" height="1080"><path stroke="#ffd761" stroke-width="6" fill="none" d="'+d+'"/><text x="80" y="990" font-size="34" fill="#ffd761">轨迹 × 6</text></svg>');
      view.querySelector(".trail").style.display=$("track").matches("[aria-pressed=true]")?"block":"none"
    }else{
      const {effect,...driver}=raw;
      view.dataset.dadProgress=JSON.stringify(driver);
      if(effect)subject.dataset.dadShake=JSON.stringify(effect);
      view.insertAdjacentHTML("beforeend",fg+'<div style="position:absolute;top:405px;width:100%;text-align:center;font:bold 148px monospace" data-dad-bind=\'{"type":"number","suffix":"%"}\'>100%</div><div style="position:absolute;left:380px;bottom:70px;width:1160px;background:#39494f"><div data-dad-bind="bar" style="height:20px;background:#69e5d3"></div></div>');
    }
    if(shake)delete view.dataset.dadProgress;
    const clip=C.create(view,p.mode==="steps"?step:0);
    $("advance").textContent="下一步 "+step+"/"+(p.values?.length-1||1);
    return {duration:()=>clip.duration+.5,render:t=>{clock=t;clip.seek(t);editor?.playhead(t)}}
  }
  function thumbnail(canvas,id){
    const c=canvas.getContext("2d");
    c.fillStyle="#0c2128";c.fillRect(0,0,384,216);
    c.translate(192,108);c.strokeStyle="#6bffe2";c.lineWidth=7;c.beginPath();c.arc(0,0,79,-Math.PI/2,id==="shake"?Math.PI*1.5:2.3);c.stroke();
    c.fillStyle="white";c.textAlign="center";c.font="bold 42px monospace";c.fillText(id==="shake"?"⌖":"68%",0,12);
    if(id==="shake"){c.strokeStyle="#ff9056";c.strokeRect(-95,-66,194,130)}
  }
  function show(id,p,rebuild,reset){
    editor=null;
    const visible=!!C.catalog[id];view.hidden=$("cue-tools").hidden=!visible;
    $("screen").hidden=visible;$("plate").hidden=visible||!$("bg").checked;
    if(!visible){C.clear(view);view.replaceChildren();return}
    step=1;controls(id,p,rebuild,reset);
    $("advance").onclick=()=>{step=step%(p.values.length-1)+1;rebuild(true);$("replay").click()};
    $("track").onclick=()=>{const b=$("track");b.setAttribute("aria-pressed",!b.matches("[aria-pressed=true]"));rebuild()};
    $("slow").onclick=()=>{const b=$("slow");b.setAttribute("aria-pressed",!b.matches("[aria-pressed=true]"))};
    view.classList.toggle("plain",!$("bg").checked);
  }
  new ResizeObserver(()=>view.style.transform="scale("+view.parentElement.clientWidth/1920+")").observe(view.parentElement);
  return {config,draw,show,thumbnail,code:(id,p)=>C.markup(id,options(id,p),p.fixed)}
})();
