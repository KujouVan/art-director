// Optional test driver, evaluated exclusively in the disposable test workspace.
(() => {
  const $ = selector => document.querySelector(selector);
  const nav = name => Array.from(document.querySelectorAll('.ad-nav')).find(b=>b.title===name || b.textContent.trim()===name).click();
  const change = (el, value) => {
    el.value = value;
    el.dispatchEvent(new Event('change', {bubbles:true}));
  };
  const field = key => $('#studio-form').elements.namedItem(key);
  const openForm = format => {
    $('.ad-create').click();
    const select = () => {
      if (!$('#studio-create').open) return requestAnimationFrame(select);
      $('#studio-form [name=output][value='+format+']').click();
    };
    requestAnimationFrame(select);
  };
  function fill() {
    change(field('inputKind'), 'text');
    change(field('method'), 'quick');
    change(field('title'), '步道观察');
    change(field('text'), '早晨的河岸\n新的一天从河岸开始。\n---\n一条林荫路\n从图书馆步行到水岸。');
    field('text').dispatchEvent(new Event('input',{bubbles:true}));
  }
  function search(value){
    const el=$('.ad-search input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value);
    el.dispatchEvent(new Event('input',{bubbles:true}));
  }
  window.testDesk = { nav, openForm, fill, search, $,
    selected:()=>$('.ad-search input').value, created:format=>portfolio.read().items.find(i=>i.title==="步道观察" && i.format===format),
    active: name=>!$('#'+name+'-panel').hidden,
    open: name=>$('#'+name)?.open,
    submit:()=>$('#studio-form [type=submit]').click(),
    failure:()=>[document.querySelector('#studio-error')?.textContent,portfolio.read().items.map(i=>[i.title,i.status])],
    ready:()=>Boolean($('#studio-form [type=submit]') && !$('#studio-form [type=submit]').disabled)
  };
})()
