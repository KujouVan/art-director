// Learning is deliberately isolated from studio creation and the production form.
window.motionAtlas = (() => {
  const host = $("#atlas-panel"), frames = {gallery:$("#atlas-frame"),text:$("#text-frame")};
  const search = $("#atlas-search"), form = search.elements, results = $("#atlas-results");
  const status = $("#atlas-status"), detail = $("#study-detail");
  const base = "/api/studio/atlas/";
  const names = {
    product:"产品展示",brand:"品牌",data:"数据",explainer:"讲解",report:"报告",animation:"动画",
    music:"音乐",typography:"文字",art:"艺术",packaging:"包装与转场",interface:"界面",
    celebration:"庆典",other:"其他",bright:"明亮",dark:"暗色",glow:"辉光",tech:"科技",
    geometric:"几何",realistic:"写实",illustrated:"插画",retro:"复古",pop:"流行",
    oriental:"东方",pixel:"像素",editorial:"杂志",cinematic:"电影感"
  };
  let view="gallery", visible=false, serial=0, timer;
  let saved=new Set();
  const button=(text,fn,cls)=>{
    const b=el("button",text,cls);
    b.type="button";b.onclick=async()=>{b.disabled=true;try{await fn(b)}catch(e){toast(e.message)}finally{b.disabled=false}};
    return b;
  };
  function overlay(node){
    detail.querySelector("div").replaceChildren(node);
    detail.showModal();
  }
  function pause(){
    clearTimeout(timer);
    for(const v of results.querySelectorAll("video"))v.pause();
    for(const frame of Object.values(frames)){
      const play=frame.contentDocument?.getElementById("play");
      if(play?.title==="暂停"){
        frame.dataset.resume="1";play.click()
      }
    }
  }
  function gallery(kind){
    const frame=frames[kind];
    if(!frame.hasAttribute("src")){
      frame.onload=()=>{
        const doc=frame.contentDocument;
        if(!doc?.getElementById("play")){
          toast("动效组件未能加载，请检查 Deck Art Director 安装。");return
        }
        const observer=new ResizeObserver(()=>{
          const height=doc.body.offsetHeight;
          if(height)frame.height=String(height+6);
        });
        observer.observe(doc.body);
        if(!visible||view!==kind){
          const play=doc.getElementById("play");
          if(play.title==="暂停"){frame.dataset.resume="1";play.click()}
        }
      };
      frame.src=base+(kind==="gallery"?"gallery/index.html":"motion-library/text-presets/index.html");
    }else if(frame.dataset.resume){
      delete frame.dataset.resume;
      const play=frame.contentDocument?.getElementById("play");
      if(play?.title==="播放"&&!matchMedia("(prefers-reduced-motion: reduce)").matches)play.click()
    }
  }
  async function add(link){
    if(!link)throw Error("先粘贴 MotionHarness 官方链接或模板 ID");
    const item=await api(base+"save",{link});
    saved.add(item.link);
    for(const b of results.querySelectorAll("[data-link]")){
      if(b.dataset.link===item.link)b.textContent="查看学习记录"
    }
    toast("已加入学习记录。可在那里抽帧和复制学习任务。")
  }
  function card(row){
    const item=el("article"), media=el("div",undefined,"atlas-media"), img=el("img");
    if(row.cover){
      img.alt=row.title;img.loading="lazy";
      img.onerror=()=>img.replaceWith(el("span","暂无封面"));
      img.src=row.cover;media.append(img)
    }
    if(row.video){
      const play=button("▶",()=>{
        const v=el("video");v.controls=true;v.muted=true;v.playsInline=true;
        v.onplay=()=>results.querySelectorAll("video").forEach(other=>{if(other!==v)other.pause()});
        v.onerror=()=>media.replaceChildren(el("span","暂时无法播放预览"));
        media.replaceChildren(v);v.src=row.video;v.play().catch(()=>{});
      },"atlas-play");
      play.setAttribute("aria-label","播放 "+row.title);media.append(play)
    }
    const action=button(saved.has(row.fixedLink)?"查看学习记录":"加入学习记录",async()=>{
      if(saved.has(row.fixedLink))select("studies");
      else await add(row.fixedLink);
    });
    action.dataset.link=row.fixedLink;
    const tags=[row.purpose,...(row.styles||[])].filter(Boolean).map(k=>names[k]||k);
    const p=el("p",row.summary);p.title=row.summary;
    item.append(media,el("h3",row.title),el("small",tags.slice(0,4).join(" · ")),p,action);
    return item
  }
  function fill(select,values){
    for(const k of values||[])if(![...select.options].some(o=>o.value===k))select.add(new Option(names[k]||k,k))
  }
  async function browse(){
    if(!visible||view!=="online")return;
    const n=++serial, term=form.query.value.trim();
    if(/^https?:/i.test(term)){await add(term);select("studies");return}
    if(term&&form.sort.value==="recommended")form.sort.value="hot";
    const q=new URLSearchParams({query:term,sort:form.sort.value,purpose:form.purpose.value,styles:form.styles.value});
    results.replaceChildren();status.textContent="正在获取在线灵感…";
    try{
      const [catalog,studies]=await Promise.all([api("/api/studio/mh?"+q),api(base+"studies")]);
      if(n!==serial)return;
      saved=new Set(studies.items.map(row=>row.link));
      fill(form.purpose,catalog.purposes);fill(form.styles,catalog.styles);
      results.replaceChildren(...catalog.items.map(card));
      status.textContent=catalog.warning||(catalog.items.length?"共 "+catalog.items.length+" 个参考":"没有找到相符的模板。");
    }catch(e){if(n===serial)status.textContent="暂时无法访问在线模板。"+e.message}
  }
  function study(row){
    const item=el("article"), blurb=el("div"), actions=el("div",undefined,"atlas-actions");
    const label={queued:"待抽帧",sampling:"抽帧中…",failed:"暂未取得预览，可重试",ready:row.analyzed?"已有分析":"待分析"};
    blurb.append(el("strong",row.title),el("small",row.link));
    actions.append(el("span",label[row.state]));
    if(row.state==="ready"){
      actions.append(button("查看 "+row.count+" 帧",()=>{
        const img=el("img");img.src=base+"sheet/"+row.id;img.alt=row.title+" 的关键帧";overlay(img)
      }),button("复制学习任务",async()=>{
        const msg="请读取并执行本地学习任务文件 "+row.task+" 。仅分析动效，将观察与推测分开，分析后给我看结果。";
        try{await navigator.clipboard.writeText(msg);toast("已复制学习任务，粘贴到当前聊天即可。")}
        catch{const area=el("textarea");area.value=msg;area.readOnly=true;overlay(area);area.select()}
      },"primary"));
    }else if(row.state!=="sampling")actions.append(button(row.state==="failed"?"重试抽帧":"抽取 12 帧",async()=>{
      await api(base+"sample",{id:row.id});if(visible&&view==="studies")refresh()
    },"primary"));
    if(row.analyzed)actions.append(button("阅读分析",async()=>{
      const note=el("div",(await api(base+"notes/"+row.id)).text);
      note.style.cssText="white-space:pre-wrap;line-height:1.85;padding:1em;text-align:left"; overlay(note)
    }));
    if(row.report)actions.append(button("复制逐帧拆解路径",async()=>{
      try{await navigator.clipboard.writeText(row.report);toast("已复制本机拆解页路径，在浏览器地址栏粘贴即可打开。")}
      catch{const box=el("textarea");box.readOnly=true;box.value=row.report;overlay(box);box.select()}
    }));
    if(row.example==="deep-sonar"){
      const link=el("a","放映《深海声呐》");link.href=base+"sonar";link.target="_blank";link.rel="noopener";actions.append(link);
      for(const [id,label] of [["shake","镜头震动"],["progress","进度联动"]]){
        actions.append(button(label,()=>{
          select("gallery");
          const pick=frames.gallery.contentDocument?.querySelector('[data-component="'+id+'"]');
          if(pick)pick.click();else frames.gallery.src=base+"gallery/index.html#"+id
        }))
      }
    }
    item.append(blurb,actions);return item
  }
  async function refresh(){
    clearTimeout(timer);const n=++serial, list=$("#study-list");
    try{
      const {items}=await api(base+"studies");
      if(n!==serial)return;
      saved=new Set(items.map(row=>row.link));
      list.replaceChildren(...items.map(study));
      if(!items.length)list.append(el("p","可导入本地视频，或从「在线灵感」加入参考。"));
      if(items.some(r=>r.state==="sampling"))timer=setTimeout(refresh,1300)
    }catch(e){if(n===serial)list.textContent=e.message}
  }
  const upload=$("#local-study-file"), importer=$("#local-study");
  importer.onclick=()=>upload.click();
  upload.onchange=async()=>{
    const file=upload.files[0]; upload.value="";
    if(!file)return;
    if(file.size>100*1024*1024)return toast("请选择 100 MB 以内的 MP4");
    importer.disabled=true; importer.textContent="本机导入中…";
    try{
      const data=await new Promise((yes,no)=>{
        const reader=new FileReader();
        reader.onload=()=>yes(reader.result.split(",")[1]);reader.onerror=()=>no(reader.error);reader.readAsDataURL(file)
      });
      await api(base+"local",{name:file.name,data});
      if(view==="studies"&&visible)await refresh()
    }catch(e){toast(e.message)}finally{importer.disabled=false;importer.textContent="导入本地视频"}
  };
  function select(next){
    pause();serial++;view=next;
    host.querySelectorAll(".atlas-page").forEach(p=>p.hidden=p.id!=="atlas-"+view);
    host.querySelectorAll("[data-view]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.view===view));
    $("#atlas-demo").hidden=view!=="gallery";
    history.replaceState(null,"",view==="text"?"#motion-text":"#motion");
    if(frames[view])gallery(view);
    if(view==="studies")refresh();
    if(view==="online")browse().catch(e=>toast(e.message))
  }
  $("#atlas-modes").onclick=e=>{const b=e.target.closest("button[data-view]");if(b)select(b.dataset.view)};
  search.onsubmit=e=>{e.preventDefault();browse().catch(e=>toast(e.message))};
  for(const menu of [form.purpose,form.styles,form.sort])menu.onchange=()=>browse().catch(e=>toast(e.message));
  $("#atlas-by-id").onclick=async()=>{try{await add(form.query.value.trim());select("studies")}catch(e){toast(e.message)}};
  function visibility(on){
    visible=on;
    if(!on){serial++;pause();return}
    select(location.hash==="#motion-text"?"text":"gallery")
  }
  $("#atlas-tab").onclick=()=>showPage("atlas");
  if(["#motion","#motion-text"].includes(location.hash))window.addEventListener("load",()=>showPage("atlas"),{once:true});
  window.addEventListener("hashchange",()=>{if(["#motion","#motion-text"].includes(location.hash))showPage("atlas")});
  return {visibility};
})();
