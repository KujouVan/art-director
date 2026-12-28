/* M panel • edit a progress controller without reparenting slide elements. */
(() => {
  "use strict";
  const C=window.DadCues, P="[data-dad-progress]";
  const roles={none:"不联动",number:"数字",bar:"条形填充",path:"路径绘制",mask:"遮罩",
    x:"横向位移",y:"纵向位移",scale:"缩放",opacity:"透明度",pulse:"阈值脉冲"};
  const titleStep=n=>n?"第 "+n+" 步":"开场";
  function timing(config,raw){
    const g=C.progress(config);
    for(let step=g.first;step<g.first+(g.steps?g.n:1);step++){
      const start=C.progress(config,step).crossing(raw.at);
      if(!Number.isFinite(start))continue;
      const p=C.shake(raw),offset=C.hitTime(p);
      return {step,start:start+p.delay,hit:start+p.delay+offset};
    }
    return null;
  }
  function create(box,slide,driver,chosen,host){
    const all=[slide,...slide.querySelectorAll("*")].filter(el=>!el.closest("[data-dad-transient],[data-html-deck-editor-ui]"));
    const isNew=!driver;
    const containers=driver?[driver]:[slide,...all.filter(el=>el!==slide&&el.matches("div,figure,article,section,main,header,footer")&&el.firstElementChild&&!el.closest(P))].filter(el=>!el.matches(P));
    if(!containers.length)throw Error("本页已设置进度，请在本页动效中选择它。");
    let root=containers[0],config=C.decode("dadProgress",root.dataset.dadProgress||"{}");
    let selected, members=[], state=new Map(), removed=false, previewPart;
    const label=n=>{
      const b=state.get(n)?.bind;
      if(!n.id&&!n.getAttribute("aria-label")&&b?.type==="number")return (b.prefix||"")+(b.from??0)+" → "+(b.to??100)+(b.suffix||"");
      if(!n.id&&!n.classList.length&&!n.textContent.trim()&&!n.getAttribute("aria-label")&&n.parentElement?.classList[0])return n.parentElement.classList[0]+" / "+n.localName;
      return host.name(n);
    };
    const el=(name,text,cls)=>{
      const tag=document.createElement(name);
      if(text!=null)tag.textContent=text;
      if(cls)tag.className=cls;
      return tag;
    };
    const group=(label,field,parent)=>{
      const row=el("label",label);row.append(field);parent.append(row);return field;
    };
    function menu(parent,id,label,choices,current,onchange){
      const node=el("select");node.id="dm"+id;
      for(const [v,name] of Object.entries(choices))node.append(new Option(name,v));
      node.value=current;
      node.onchange=()=>{host.cancelPreview();onchange(node.value)};
      return group(label,node,parent);
    }
    function field(parent,id,label,obj,key,def,lo,hi){
      const input=el("input");input.id="dm"+id;
      const numeric=lo!==undefined;
      input.type=numeric?"number":"text";
      if(numeric)Object.assign(input,{min:lo,max:hi,step:["step","decimals"].includes(key)?1:"any",required:true});
      input.value=obj[key]??def;
      if(numeric)window.DadControls?.scrub(input,key==="ramp"?"progress":key,["from","to"].includes(key)&&["scale","opacity"].includes(obj.type)?.01:undefined);
      input.oninput=()=>{
        host.cancelPreview();obj[key]=numeric?input.valueAsNumber:input.value;
        updateInfo();
      };
      return group(label,input,parent);
    }
    const mapChoices=items=>Object.fromEntries(items.map((n,i)=>[i,(i+1)+" · "+label(n)]));
    const controls=el("div"), list=el("div",null,"dm-members"), fields=el("div"), info=el("p"), parts=el("div"), picking=el("div");
    list.id="dmMembers";info.id="dmTiming";
    box.replaceChildren(controls,parts,el("b","联动对象"),list,picking,fields,info);
    const button=(parent,name,fn)=>{
      const b=el("button",name);b.type="button";b.onclick=fn;parent.append(b);return b;
    };
    function init(){
      members=all.filter(n=>n!==root&&root.contains(n)&&(!n.closest(P)||n.closest(P)===root)&&
        !n.closest("script,style,button,textarea,input,select,[hidden],defs,clipPath,mask")&&
        (!n.closest("svg")||n.matches("svg")||typeof n.getTotalLength==="function")&&
        (!n.closest("canvas")||n.matches("canvas[data-dad-scene]")));
      // Whole-page threshold shakes can live on the driver itself.
      members.unshift(root);
      state.clear();
      for(const n of members){
        const d=n.dataset;
        const bind=d.dadBind!=null?C.decode("dadBind",d.dadBind):null;
        const old=d.dadShake!=null?C.decode("dadShake",d.dadShake):null;
        state.set(n,{bind,shake:old?.at!=null?old:null,old,sync:d.dadSync!=null,dirty:false});
      }
      selected=members.find(n=>state.get(n).bind||state.get(n).shake||state.get(n).sync)||
        (members.includes(chosen)?chosen:members[1]||root);
      drawControls();drawList();drawMember();
    }
    function drawControls(){
      controls.replaceChildren();
      if(isNew&&containers.length>1)menu(controls,"Driver","容器",mapChoices(containers),containers.indexOf(root),v=>{
        if([...state.values()].some(x=>x.dirty)){
          host.hint("已编辑绑定。请先应用或取消，再切换容器。");drawControls();return
        }
        root=containers[+v];init();
      });
      else controls.append(el("p","作用范围 · "+host.name(root)));
      const steps=config.mode==="steps";
      menu(controls,"Mode","播放",{continuous:"连续播放",steps:"点击推进"},config.mode||"continuous",mode=>{
        config.mode=mode;config.step=mode==="steps"?1:0;
        drawControls();updateInfo();
      });
      const stops=el("input");
      stops.id="dmStops";stops.type="text";stops.value=(config.values||[0,100]).join(", ");
      stops.oninput=()=>{
        host.cancelPreview();
        config.values=stops.value.trim().split(/[,，、\s]+/).map(s=>s===""?NaN:Number(s));
        updateInfo();
      };
      group("节点 %",stops,controls);
      field(controls,"First","起始步",config,"step",steps?1:0,steps?1:0,999);
      field(controls,"RunTime",steps?"每步 s":"总时长 s",config,"duration",3,.05,120);
      field(controls,"Wait","延迟 s",config,"delay",0,0,120);
      const ramp=field(controls,"Ramp","推进 %",config,"ramp",1,.05,1);
      ramp.value=+((config.ramp??1)*100).toFixed(8);ramp.min=5;ramp.max=100;
      ramp.title="每个节点间用于推进的时间百分比，其余时间保持 · 左右拖动，Shift 慢调";
      ramp.oninput=()=>{host.cancelPreview();config.ramp=ramp.valueAsNumber/100;updateInfo()};
      menu(controls,"Linear","插值",{smooth:"平滑",linear:"匀速"},config.linear?"linear":"smooth",v=>{config.linear=v==="linear";updateInfo()});
      updateInfo();
    }
    function drawList(){
      list.replaceChildren();
      for(const [node,m] of state){
        const tags=[m.bind?roles[m.bind.type]:"",m.shake?"震动":"",m.sync?"画布同步":""].filter(Boolean);
        if(!tags.length)continue;
        const b=button(list,label(node),()=>{selected=node;drawList();drawMember()});
        b.append(el("span",tags.join(" + ")));b.setAttribute("aria-pressed",String(node===selected));
      }
      if(!list.childElementCount)list.append(el("p","在画面点选对象，或从下方列表选择。"));
    }
    function drawMember(){
      picking.replaceChildren();fields.replaceChildren();
      if(!selected){host.hint("容器没有可用对象。请选择另一容器。");return}
      menu(picking,"Member","对象",mapChoices(members),members.indexOf(selected),v=>{selected=members[+v];drawList();drawMember()});
      const m=state.get(selected);
      const options=selected===root&&!m.bind?{none:"仅可触发震动"}:{...roles};
      host.focus(selected);
      if(typeof selected.getTotalLength!=="function")delete options.path;
      if(selected.children.length||selected.matches("svg *,svg,canvas,video,img")||
         selected.closest("[data-fx=count]")||Object.hasOwn(DeckMotion.textPresets,selected.closest("[data-fx]")?.dataset.fx))
        delete options.number;
      if(m.bind)options[m.bind.type]=roles[m.bind.type];
      menu(fields,"Role","进度映射",options,m.bind?.type||"none",type=>{
        m.bind=type==="none"?null:{type};
        if(type==="number"){
          const match=selected.textContent.trim().match(/^([^\d.+-]*)([+-]?\d+(?:\.\d+)?)(.*)$/);
          if(match)Object.assign(m.bind,{prefix:match[1],suffix:match[3],to:Number(match[2]),decimals:Math.min(6,match[2].split(".")[1]?.length||0)});
        }
        if(type==="pulse")m.bind.at=80;
        m.dirty=true;drawList();drawMember();
      });
      const b=m.bind;
      const holder=el("div",null,"dm-pairs");fields.append(holder);
      function number(k,text,def,lo=0,hi=100){field(holder,"Bind-"+k,text,b,k,def,lo,hi)}
      if(b){
        if(b.type==="pulse"){
          number("at","阈值 %",100);number("amount","幅度",.12,0,2);number("duration","时长 s",.42,.05,30);
        }else{
          number("start","起点 %",0);number("end","终点 %",100);
          if(["number","opacity","x","y","scale"].includes(b.type)){
            number("from","起始值",0,-1e12,1e12);number("to","结束值",b.type==="number"?100:1,-1e12,1e12);
          }
          if(b.type==="number"){
            number("decimals","小数位",0,0,6);
            field(holder,"Prefix","前缀",b,"prefix","");
            field(holder,"Suffix","后缀",b,"suffix","");
          }
          if(["bar","mask"].includes(b.type))menu(fields,"BindAxis","方向",{x:"横向",y:"纵向",radial:"径向"},b.axis||"x",v=>{b.axis=v;m.dirty=true});
        }
      }
      if(selected.matches("canvas[data-dad-scene]"))menu(fields,"Sync","画布",{free:"独立计时",sync:"按进度同步"},m.sync?"sync":"free",v=>{m.sync=v==="sync";m.dirty=true;drawList()});
      if(m.old&&m.old.at==null&&!m.shake)fields.append(el("p","此对象已有定时震动。选择阈值后将改由进度触发。"));
      menu(fields,"Trigger","阈值震动",{none:m.old&&m.old.at==null?"保留定时震动":"无",...C.names},m.shake?.type||(m.shake?"impact":"none"),v=>{
        const at=m.shake?.at??84;
        m.shake=v==="none"?null:{...(m.shake||m.old||{}),type:v,at};
        if(m.shake){
          delete m.shake.step;
          if((m.old?.type||"impact")!==v)delete m.shake.timing;
          if(!C.hitFraction({type:v}))delete m.shake.hit;
        }
        m.dirty=true;drawList();drawMember();
      });
      if(m.shake){
        field(fields,"Threshold","阈值 %",m.shake,"at",84,0,100);
        field(fields,"HitDelay","延迟 s",m.shake,"delay",0,0,120);
      }
      fields.oninput=()=>{m.dirty=true};
      updateInfo();
    }
    function updateInfo(){
      parts.replaceChildren();
      try{
        C.decode("dadProgress",config);
        const g=C.progress(config);
        if(g.steps){
          if(!(previewPart>=g.first&&previewPart<g.first+g.n))previewPart=g.first;
          const choice=menu(parts,"PreviewStep","试播段",Object.fromEntries(config.values?.slice(1).map((v,i)=>[g.first+i,titleStep(g.first+i)+" · "+config.values[i]+" → "+v])||[[g.first,titleStep(g.first)]]),previewPart,()=>{});
          choice.onchange=()=>{previewPart=+choice.value;host.tryPart(previewPart)};
        }
        const m=state.get(selected);
        info.textContent="";
        if(m?.bind?.type==="pulse"&&!m.shake){
          const t=timing(config,{at:m.bind.at??100});
          info.textContent=t?titleStep(t.step)+" · 脉冲 "+t.start.toFixed(3)+" s":"本段不会越过该阈值。";
        }
        if(m?.shake){
          C.decode("dadShake",m.shake);
          const t=timing(config,m.shake);
          const pct=t?C.progress(config,t.step).value(t.hit).toFixed(2):"";
          info.textContent=t?titleStep(t.step)+" · 开始 "+t.start.toFixed(3)+" s · "+(m.shake.type==="rumble"?"持续震颤":"冲击 "+t.hit.toFixed(3)+" s（"+pct+"%）"):"本段不会越过该阈值。";
        }
      }catch(e){info.textContent=e.message}
    }
    function plan(){
      if(!root.isConnected)throw Error("容器已改变，请重新打开。");
      if(!removed){
        C.decode("dadProgress",config);
        if(config.mode==="steps"&&config.step===0)throw Error("点击推进从第 1 步或以后开始。");
      }
      const changes=[];
      function change(n,key,v){
        const old=n.getAttribute(key),value=v==null?null:typeof v==="string"?v:JSON.stringify(v);
        if(value!==old)changes.push({n,key,value,old});
      }
      change(root,"data-dad-progress",removed?null:config);
      for(const [node,m] of state){
        if(!m.dirty&&!m.old&&!m.bind&&!m.sync)continue;
        if(!node.isConnected||!root.contains(node))throw Error("对象已改变，请重新打开。");
        if(!removed){
          if(m.bind){
            C.decode("dadBind",m.bind);
            if(m.bind.type!=="pulse"&&(m.bind.start??0)===(m.bind.end??100))throw Error("起点和终点需要不同。");
            if(m.bind.type==="number"&&(node.children.length||DeckMotion.conflictsWithNumber(node,node.dataset.fx)||Object.hasOwn(DeckMotion.textPresets,node.dataset.fx)||node.dataset.fx==="count"))throw Error("数字联动需要独立文字节点，请先移除逐字效果。");
            if(m.bind.type==="pulse"&&!timing(config,{at:m.bind.at??100}))throw Error("脉冲阈值不在推进区间内");
          }
          if(m.shake){
            C.decode("dadShake",m.shake);
            if(m.shake.flash&&node.matches("img,video,canvas,svg,svg *"))throw Error("该目标无法承载闪光，请使用外层容器。");
            if(!timing(config,m.shake))throw Error(host.name(node)+" 的震动阈值不在推进区间内。");
          }
          if((m.shake||m.old&&m.old.at==null)&&["scale","x","y","pulse"].includes(m.bind?.type))throw Error("震动和位姿联动请分配到不同对象。");
          if(!m.dirty)continue;
        }
        change(node,"data-dad-bind",removed?null:m.bind);
        change(node,"data-dad-sync",!removed&&m.sync?"":null);
        if(m.old?.at!=null||(!removed&&m.shake))change(node,"data-dad-shake",removed?null:m.shake);
      }
      if(!removed&&isNew&&![...state.values()].some(m=>m.bind||m.shake||m.sync))throw Error("请至少绑定一个对象");
      const part=removed?0:Number(parts.querySelector("select")?.value??C.progress(config).first);
      const write=key=>{for(const v of changes)if(v[key]==null)v.n.removeAttribute(v.key);else v.n.setAttribute(v.key,v[key])};
      return {part,apply(){write("value");return ()=>write("old")}};
    }
    if(!isNew){
      const drop=button(box,"解除整组联动",()=>{
        host.cancelPreview();removed=!removed;
        drop.textContent=removed?"保留整组联动":"解除整组联动";
        host.hint(removed?"应用后将解除该组的读数、图形与阈值动作，保留页面对象。":"已取消解除联动。");
      });drop.id="dmUnlink";
    }
    function pick(pt,bounds){
      const found=members.filter(n=>n!==root).map(n=>({n,r:bounds(n)})).filter(({r})=>r.w>0&&r.h>0&&pt.x>=r.x&&pt.x<=r.x+r.w&&pt.y>=r.y&&pt.y<=r.y+r.h);
      found.sort((a,b)=>a.r.w*a.r.h-b.r.w*b.r.h);
      if(found.length){selected=found[0].n;drawList();drawMember();picking.scrollIntoView({block:"nearest"})}
      else host.hint("这里没有同一容器内的可绑定对象。");
    }
    init();
    host.hint("先选对象，再选绑定方式。多个对象共享这组进度。");
    return {plan,pick};
  }
  window.DadLinks={create,timing};
})();

