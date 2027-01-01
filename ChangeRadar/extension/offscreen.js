chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
  if(msg?.type!=='PARSE_WATCH' || sender.id!==chrome.runtime.id) return;
  try {
    const doc=new DOMParser().parseFromString(msg.html,'text/html');
    const node=doc.querySelector(msg.selector);
    if(!node) return respond({ok:false,error:'Section not found in public page HTML'});
    node.querySelectorAll('script,style,noscript,iframe,svg,canvas,video,audio,input,textarea,select,[hidden],[aria-hidden="true"],[contenteditable]').forEach(x=>x.remove());
    respond({ok:true,text:(node.textContent||'').replace(/\s+/gu,' ').trim().slice(0,3000)});
  } catch { respond({ok:false,error:'Unable to read section'}); }
});
