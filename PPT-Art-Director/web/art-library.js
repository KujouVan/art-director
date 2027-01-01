// Local style cards and the workbench library share one representative per visual direction.
const artLibrary = (() => {
  const $ = selector => document.querySelector(selector);
  const types = {cover:"封面",section:"章节",content:"正文",chart:"图表",comparison:"对比",showcase:"展示",ending:"结尾"};
  const tags = r => [...new Set((r.page_type || []).map(t => types[t] || t))];
  const valid = r => r.kind !== "assets" && r.status !== "invalid";

  let scope, category = "", query = "";
  function sample(s) {
    const refs = s.references.filter(valid);
    const chosen = (s.representative_references || []).map(id => refs.find(r => r.id === id)).filter(Boolean);
    return [...new Set([...chosen,...refs])].slice(0,3);
  }
  function photo(style, ref) {
    const img = new Image();
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    img.onerror = () => {
      img.removeAttribute("src");
      img.classList.add("art-missing");
      img.onerror = null;
    };
    img.src = refURL(ref, style);
    return img;
  }
  function thumbnail(style) {
    const ref = sample(style)[0];
    const thumb = ref ? photo(style,ref) : el("span");
    thumb.className = ref ? "style-preview" : "style-preview art-missing";
    return thumb;
  }
  // Keep user-created styles editable even before their first import.
  function catalog() {
    return state.styles.filter(s => s.references.length || s.path.replaceAll("\\", "/").includes("/styles/custom/"));
  }
  function rail(styles) {
    const box = $("#styles");
    const scroll = [box.scrollLeft, box.scrollTop, document.querySelector("aside").scrollTop];
    const buttons = styles.map(style => {
      const b = el("button",undefined,"style-choice");
      b.dataset.style = style.id;
      b.title = style.name;
      b.append(thumbnail(style),el("span",style.name),el("small",style.references.length));
      b.onclick = () => {
        selected = style.id;
        mark();
        clear();
        window.scrollTo(0,0);
      };
      return b;
    });
    box.replaceChildren(...buttons);
    box.scrollLeft = scroll[0];
    box.scrollTop = scroll[1];
    document.querySelector("aside").scrollTop = scroll[2];
    mark();
  }
  function mark() {
    for (const b of $("#styles").children) {
      const on = b.dataset.style === selected;
      b.classList.toggle("active",on);
      b.setAttribute("aria-pressed",String(on));
    }
  }
  function header(s) {
    const prints = $("#look-prints");
    const refs = sample(s);
    const key = JSON.stringify([s.id,...refs.map(ref => ref.sha256 || ref.file || ref.url)]);
    if (prints.dataset.key !== key) {
      prints.dataset.key = key;
      prints.replaceChildren(...refs.map(ref => photo(s,ref)).reverse());
    }
    $("#look-edit").hidden = !!s.read_only;
    const popup = $("#look-organize");
    if (popup.matches(":popover-open")) popup.hidePopover();
    if (scope !== s.id) {
      scope = s.id;
      category = query = $("#search").value = "";
    }
    const counts = new Map();
    for (const r of s.references) for (const t of tags(r)) counts.set(t, (counts.get(t)||0)+1);
    if (category && !counts.has(category)) category = "";
    const names = new Map([...counts].sort((a,b)=>b[1]-a[1]));
    const all = $("#all-refs");
    all.replaceChildren("全部",el("span",s.references.length));
    all.setAttribute("aria-pressed",String(!category&&!query));
    const featured = [...names.keys()].slice(0,2);
    const choices = featured.map(t => {
      const b = el("button",t);
      b.append(el("span",counts.get(t)));
      b.setAttribute("aria-pressed",String(category===t));
      b.onclick = () => selectType(t);
      return b;
    });
    if (names.size > featured.length) {
      const more = el("select");
      more.setAttribute("aria-label","更多页型");
      more.add(new Option("更多页型",""));
      for (const t of [...names.keys()].slice(2)) more.add(new Option(t+"  "+counts.get(t),t));
      more.value = featured.includes(category) ? "" : category;
      more.classList.toggle("look-current",!!more.value);
      more.onchange = () => selectType(more.value);
      choices.push(more);
    }
    $("#look-types").replaceChildren(...choices);
  }
  function selectType(type) {
    category = type;
    query = $("#search").value = "";
    drawLibrary();
    const active = $("#look-filters [aria-pressed=true]") || $("#look-types select");
    active?.focus({preventScroll:true});
  }
  function clear() {
    category = query = $("#search").value = "";
    drawLibrary();
  }
  function filter(refs) {
    if (category) return refs.filter(r => tags(r).includes(category));
    if (!query) return refs;
    const words = query.toLowerCase().split(/[\s,，]+/).filter(Boolean);
    return refs.filter(r => {
      const text = JSON.stringify([tags(r),r.page_type,r.features,r.composition,r.notes,r.adaptation]).toLowerCase();
      return words.some(word => text.includes(word) || (types[word] && text.includes(types[word])));
    });
  }
  async function find() {
    const value = $("#search").value.trim();
    if (!value) return clear();
    category = "";
    const id = selected;
    query = value;
    try {
      const ranked = await api("/api/retrieve",{style:id,query:value,limit:12});
      if (id !== selected || value !== query || value !== $("#search").value.trim()) return;
      const all = state.styles.find(s => s.id === id).references;
      const ordering = new Map(ranked.map((r,i)=>[r.id,i]));
      drawLibrary([...all].sort((a,b)=>(ordering.get(a.id)??100)-(ordering.get(b.id)??100)));
    } catch(error) { toast(error.message); }
  }
  $(".look-search").onsubmit = e => { e.preventDefault(); find(); };
  $("#search").oninput = () => { if (!$("#search").value && query) clear(); };
  $("#all-refs").onclick = clear;
  const popup = $("#look-organize");
  popup.onclick = () => { if (popup.matches(":popover-open")) popup.hidePopover(); };
  popup.ontoggle = () => {
    if (!popup.matches(":popover-open")) return;
    const r = $("#look-more").getBoundingClientRect();
    popup.style.left = Math.max(8,r.right-popup.offsetWidth)+"px";
    popup.style.top = Math.max(8,r.bottom+popup.offsetHeight+8>innerHeight ? r.top-popup.offsetHeight-5 : r.bottom+5)+"px";
  };
  window.addEventListener("scroll", () => {
    if (popup.matches(":popover-open")) popup.hidePopover();
  },{passive:true});
  return { catalog, rail, header, filter, clear, sample, thumbnail, photo, tags, filtered:()=>!!(query||category) };
})();
