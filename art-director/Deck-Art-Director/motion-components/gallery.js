(() => {
  const get = (id) => document.getElementById(id);
  const { create, options, markup, ranges } = DadComponents;
  const catalog={...DadComponents.catalog,...DadCues.catalog};
  const special=id=>!!DadCues.catalog[id];
  const ids = Object.keys(catalog),
    reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const saved = new Map(),
    thumbs = new Map();
  let current,
    params,
    scene,
    playing = !reduced.matches,
    time = 0,
    last,
    raf;
  const plate = get("plate"),
    screen = get("screen"),
    bar = get("time");
  const message = "在预览画面点选位置。复制时只带动效。";
  const labels = {
    text: "标题",
    scale: "大小",
    speed: "速度",
    x: "横向",
    y: "纵向",
    angle: "方向",
    count: "数量",
    horizon: "水面",
    width: "宽度",
    height: "高度",
    radius: "半径",
    wind: "风向",
    color: "主色",
    accent: "点缀",
    opacity: "透明度",
    delay: "延迟",
    seed: "随机种子",
  };
  const steps = { speed: 0.05, scale: 0.05, delay: 0.05, opacity: 0.01 };
  function paint() {
    scene.render(time);
    bar.value = time;
    get("stamp").textContent = time.toFixed(2) + " / " + Number(bar.max).toFixed(2) + " s";
  }
  function animate(now) {
    if (!playing) return;
    time += last ? Math.min(100, now - last) / (special(current)&&get("slow").matches("[aria-pressed=true]")?4000:1000) : 0;
    last = now;
    if (time >= +bar.max) {
      if (get("loop").checked && params.mode!=="steps") time = 0;
      else {
        time = +bar.max;
        toggle(false);
      }
    }
    paint();
    if (playing) raf = requestAnimationFrame(animate);
  }
  function toggle(on) {
    cancelAnimationFrame(raf);
    last = 0;
    playing = on;
    get("play").textContent = on ? "Ⅱ" : "▶";
    const text = on ? "暂停" : "播放";
    get("play").title = text;
    get("play").setAttribute("aria-label", text);
    if (on) {
      if (time >= +bar.max) time = 0;
      raf = requestAnimationFrame(animate);
    }
  }
  function rebuild(reset = false) {
    const f = reset ? 0 : time / Number(bar.max);
    scene = special(current)?CueGallery.draw(current,params):create(screen, params);
    bar.max = scene.duration();
    const poster = special(current)?Number(bar.max):params.delay + catalog[current].poster / params.speed;
    time = reset ? (playing ? 0 : poster) : f * Number(bar.max);
    get("transfer").hidden=current==="progress";
    get("copy").textContent=current==="shake"?"复制震动属性":"复制动效代码";
    get("hint").textContent = current==="shake"?
      (params.fixed?"仅震动选中对象，其他内容保持固定。":"整页连同前景一起震动。")+
      (params.type==="charge"?" 蓄力后短停，再反向回弹。倍率 1 时不拉镜。":""):
      current==="progress"?"复制进度容器、读数与条形图。在演示稿按 M → 进度联动可直接绑定其他对象。":message;
    paint();
  }
  function controls() {
    const host = get("params");
    host.replaceChildren();
    for (const [key, name] of Object.entries(labels)) {
      if (!(key in params) || (key === "seed" && current === "ink-trace")) continue;
      const label = document.createElement("label"),
        input = document.createElement("input");
      const value = params[key];
      label.textContent = name;
      input.id = "field-" + key;
      input.setAttribute("aria-label", name);
      if (key === "color" || key === "accent") input.type = "color";
      else if (key === "text") {
        input.type = "text";
        input.maxLength = 12;
        label.className = "wide";
      } else {
        // The numeric readout and the range share a single source of truth.
        input.type = "range";
        input.step = steps[key] || 1;
        input.min = ranges[key][0];
        input.max =
          {
            scale: 2,
            speed: 2.5,
            count: Math.max(160, catalog[current].defaults.count || 0),
            delay: 3,
            seed: 500,
          }[key] || ranges[key][1];
        const output=DadControls.pair(input,value,key,name,v=>{params[key]=v;rebuild()});
        label.append(output);
      }
      input.value = value;
      if (input.type !== "range")
        input.oninput = () => {
          if (input.value.trim()) {
            params[key] = input.value;
            rebuild();
          }
        };
      if (input.type === "text")
        input.onblur = () => {
          input.value = params[key];
        };
      label.append(input);
      host.append(label);
    }
  }
  function select(id) {
    current = id;
    if (!saved.has(id)) saved.set(id, special(id)?CueGallery.config(id):options(id));
    params = saved.get(id);
    for (const [key, b] of thumbs) b.setAttribute("aria-pressed", key === id);
    const meta = catalog[id];
    get("serial").textContent =
      String(ids.indexOf(id) + 1).padStart(2, "0") + "  /  " + String(ids.length).padStart(2, "0");
    get("from").textContent = meta.source;
    get("name").textContent = meta.name;
    get("desc").textContent = meta.about;
    CueGallery.show(id,params,rebuild,()=>select(id));
    if(!special(id)){paintPlate(plate, id);controls()}
    rebuild(true);
    toggle(playing);
  }
  for (const id of ids) {
    const b = document.createElement("button"),
      c = document.createElement("canvas"),
      overlay = document.createElement("canvas");
    c.width = overlay.width = 384;
    c.height = overlay.height = 216;
    if(special(id))CueGallery.thumbnail(c,id);
    else {paintPlate(c, id);create(overlay, id).poster();c.getContext("2d").drawImage(overlay, 0, 0)}
    b.dataset.component=id;
    b.append(c, catalog[id].name);
    b.onclick = () => select(id);
    thumbs.set(id, b);
    get("choices").append(b);
  }
  get("play").onclick = () => toggle(!playing);
  get("replay").onclick = () => {
    time = 0;
    paint();
    toggle(true);
  };
  bar.oninput = () => {
    toggle(false);
    time = Number(bar.value);
    paint();
  };
  get("reset").onclick = () => {
    saved.delete(current);
    select(current);
  };
  get("bg").onchange = () => {
    plate.hidden = special(current)||!get("bg").checked;
    get("cue-view").classList.toggle("plain",!get("bg").checked);
  };
  screen.onclick = (e) => {
    const rect = screen.getBoundingClientRect();
    params.x = Math.round(((e.clientX - rect.left) * 1920) / rect.width);
    params.y = Math.round(((e.clientY - rect.top) * 1080) / rect.height);
    controls();
    rebuild();
  };
  async function copy(text,forM){
    const instruction=forM?"在新版演示按 M → 动效图集 → 从工作台图集载入，粘贴后试播。":
      current==="shake"?(params.fixed?"加在已有受力对象的开始标签内，前景文字留在外面。":"加在当前页 section 的开始标签内，前景一起运动。"):"放入已加载动效组件的 HTML 页面。";
    try{
      await navigator.clipboard.writeText(text);
      get("hint").textContent="已复制。"+instruction;
    }catch{
      const modal=get("code"),field=modal.querySelector("textarea");
      modal.querySelector("h3").textContent=forM?"复制到 M 面板":"复制动效代码";
      modal.querySelector("p").textContent=instruction;
      field.value=text;
      modal.showModal();
      field.select();
    }
  }
  get("to-m").onclick=()=>copy(JSON.stringify({id:current,...params}),true);
  get("copy").onclick=()=>{
    if(current==="shake"){
      const {fixed,...raw}=params;
      return copy("data-dad-shake='"+JSON.stringify(DadCues.decode("dadShake",raw))+"'"+(fixed?"":" data-dad-cover"),false);
    }
    return copy(special(current)?CueGallery.code(current,params):markup(params),false);
  };
  reduced.addEventListener("change", () => {
    if (reduced.matches) {
      toggle(false);
      rebuild(true);
    }
  });
  function openHash(){
    const key=location.hash.slice(1);
    if(Object.hasOwn(DadCues.names,key)){
      saved.set("shake",{...DadCues.shake({type:key,delay:.25}),fixed:true});
      select("shake");
    }else select(ids.includes(key)?key:ids[0]);
  }
  window.addEventListener("hashchange",openHash);
  openHash();
})();
