(() => {
  if (globalThis.__changeRadarCancel) globalThis.__changeRadarCancel();
  const overlay = document.createElement('div');
  overlay.style.cssText='position:fixed;inset:auto 16px 16px 16px;z-index:2147483647;padding:14px 18px;background:#0f172a;color:white;border-radius:10px;font:600 14px system-ui;box-shadow:0 4px 24px #0004;pointer-events:none;text-align:center;';
  overlay.textContent='ChangeRadar • Click the text area you want to monitor. Esc to cancel.';
  const outline = document.createElement('div');
  outline.style.cssText='position:fixed;z-index:2147483646;background:#0d948820;border:2px solid #0d9488;pointer-events:none;display:none;box-sizing:border-box;';
  document.documentElement.append(outline,overlay);
  const ignored = 'script,style,noscript,iframe,svg,canvas,video,audio,input,textarea,select,button,[contenteditable],html,body';
  function target(e) {const el=e.target;return el instanceof Element && !el.matches(ignored) && !el.closest('form,[contenteditable]') && !el.querySelector('input,textarea,select,[contenteditable]') ? el : null;}
  function move(e) {
    const el=target(e);
    if(!el){outline.style.display='none';return;}
    const r=el.getBoundingClientRect();
    Object.assign(outline.style,{display:'block',top:r.top+'px',left:r.left+'px',width:r.width+'px',height:r.height+'px'});
  }
  function selector(el) {
    const parts=[];
    while(el && el !== document.documentElement) {
      if(el.id){const id='#'+CSS.escape(el.id);if(document.querySelectorAll(id).length===1){parts.unshift(id);break;}}
      const tag=CSS.escape(el.localName),p=el.parentElement;
      if(!p){parts.unshift(tag);break;}
      const sib=[...p.children].filter(n=>n.localName===el.localName);
      parts.unshift(tag+(sib.length>1?':nth-of-type('+(sib.indexOf(el)+1)+')':''));
      el=p;
    }
    return parts.join(' > ');
  }
  function read(el) {
    const copy=el.cloneNode(true);
    copy.querySelectorAll('script,style,noscript,iframe,svg,canvas,video,audio,input,textarea,select,[hidden],[aria-hidden="true"],[contenteditable]').forEach(x=>x.remove());
    return (copy.textContent||'').replace(/\s+/gu,' ').trim().slice(0,3000);
  }
  function cleanup(){
    document.removeEventListener('mousemove',move,true);
    document.removeEventListener('click',click,true);
    document.removeEventListener('keydown',key,true);
    overlay.remove();outline.remove();delete globalThis.__changeRadarCancel;
  }
  function key(e){if(e.key==='Escape'){e.preventDefault();cleanup();}}
  function click(e){
    e.preventDefault(); e.stopImmediatePropagation();
    const el=target(e);
    if(!el)return;
    const text=read(el);
    if(!text){overlay.textContent='This area has no text. Select a different area.';return;}
    const data={type:'ADD_WATCH',url:location.href,title:document.title,selector:selector(el),text};
    cleanup();
    chrome.runtime.sendMessage(data).then(r=>{
      const toast=document.createElement('div');toast.style.cssText='position:fixed;bottom:20px;right:20px;z-index:2147483647;padding:14px 20px;background:#0f172a;color:white;border-radius:10px;font:600 14px system-ui;box-shadow:0 4px 20px #0004;pointer-events:none;';
      toast.textContent=r?.ok?'Watch captured! Open ChangeRadar to manage it.':('Unable to save: '+(r?.error||'unknown error'));
      document.documentElement.append(toast);setTimeout(()=>toast.remove(),3500);
    }).catch(()=>{});
  }
  globalThis.__changeRadarCancel=cleanup;
  document.addEventListener('mousemove',move,true);
  document.addEventListener('click',click,true);
  document.addEventListener('keydown',key,true);
})();
