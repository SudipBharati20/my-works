import {compare,pageUrl,permissionFor} from './core.js';
const $=id=>document.getElementById(id),wrap=$('watches'),notice=$('notice');
let watches=[];
function message(text,error=false){notice.textContent=text;notice.classList.toggle('error',error);}
async function request(m){const r=await chrome.runtime.sendMessage(m);if(!r?.ok)throw Error(r?.error||'Action failed');return r;}
function el(tag,txt,cls){const x=document.createElement(tag);if(txt!==undefined)x.textContent=txt;if(cls)x.className=cls;return x;}
function button(t,fn,cls){const b=el('button',t,cls);b.addEventListener('click',async()=>{b.disabled=true;try{await fn();}catch(e){message(e.message,true);}finally{b.disabled=false;}});return b;}
async function active(){return (await chrome.tabs.query({active:true,currentWindow:true}))[0];}
async function reload(){watches=(await request({type:'LIST'})).watches;render();}
function render(){
  wrap.replaceChildren();$('count').textContent=watches.length;
  if(!watches.length){wrap.append(el('div','Nothing watched yet. Select a heading, price, listing or availability message.','empty'));return;}
  for(const w of watches){
    const card=el('article',undefined,'card'+(w.unread?' unread':''));
    card.append(el('h3',w.title),el('div',new URL(w.url).hostname+' · '+new Date(w.lastChecked).toLocaleString(),'meta'),el('div','Live tab · '+w.status,'badge'),el('div',w.text,'text'));
    if(w.auto||w.publicLastChecked||w.publicStatus!=='Scheduled checks off'){
      const checked=w.publicLastChecked?' · '+new Date(w.publicLastChecked).toLocaleString():'';
      card.append(el('div','Public HTML · '+w.publicStatus+checked,'meta'));
      if(w.publicText!=null)card.append(el('div',w.publicText,'text'));
    }
    const actions=el('div',undefined,'actions');
    actions.append(button('Open page',()=>chrome.tabs.create({url:w.url})));
    actions.append(button('Check current tab',async()=>{
      const tab=await active();if(pageUrl(tab?.url)!==w.url)throw Error('Open this watched page in the active tab first.');
      const [res]=await chrome.scripting.executeScript({target:{tabId:tab.id},args:[w.selector],func:selector=>{
        try{const node=document.querySelector(selector);if(!node)return {error:'Section not found; baseline preserved.'};
        const copy=node.cloneNode(true);copy.querySelectorAll('script,style,noscript,iframe,svg,canvas,video,audio,input,textarea,select,[hidden],[aria-hidden="true"],[contenteditable]').forEach(x=>x.remove());return {text:(copy.textContent||'').replace(/\s+/gu,' ').trim().slice(0,3000)};}catch{return {error:'Cannot read section'};}
      }});
      await request({type:'READ_LIVE',id:w.id,...res.result});await reload();message('Current page checked.');
    }));
    actions.append(button(w.auto?'Pause 15m checks':'Enable 15m checks',async()=>{
      if(!w.auto){
        if(!confirm('Only enable scheduled checks for a public page with no private tokens in its URL. ChangeRadar will fetch the selected page without cookies every 15 minutes while Chrome runs. Continue?'))return;
        const allowed=await chrome.permissions.request({origins:[permissionFor(w.url)]});if(!allowed)throw Error('Site permission declined. Manual checks remain available.');
      }
      await request({type:'AUTO',id:w.id,enabled:!w.auto});await reload();message(w.auto?'Scheduled checks paused.':'Enabled. Click Check now to verify the public baseline.');
    }));
    if(w.auto)actions.append(button('Check now',async()=>{message('Checking public page…');const r=await request({type:'CHECK_PUBLIC',id:w.id});await reload();message(r.watch?.publicStatus||'Check finished');}));
    if(w.unread)actions.append(button('Mark seen',async()=>{await request({type:'SEEN',id:w.id});await reload();}));
    actions.append(button('Remove',async()=>{if(!confirm('Remove this watch and its local history?'))return;await request({type:'DELETE',id:w.id});await reload();},'danger'));
    card.append(actions);
    if(w.history?.length){const details=el('details',undefined,'history');details.append(el('summary','Change history ('+w.history.length+')'));for(const event of w.history){const d=compare(event.before,event.after),block=el('div',undefined,'diff');block.append(el('div',(event.source==='public'?'Public HTML':event.source==='live'?'Live tab':'Earlier version')+' · '+new Date(event.at).toLocaleString(),'meta'),document.createTextNode(d.prefix),el('del',d.removed),el('ins',d.added),document.createTextNode(d.suffix));details.append(block);}card.append(details);}
    wrap.append(card);
  }
}
$('pick').addEventListener('click',async()=>{try{const tab=await active();if(!pageUrl(tab?.url))throw Error('Open a regular HTTP or HTTPS website first.');await chrome.scripting.executeScript({target:{tabId:tab.id},files:['pick.js']});window.close();}catch(e){message(e.message,true);}});
$('refresh').addEventListener('click',()=>reload().catch(e=>message(e.message,true)));
reload().catch(e=>message(e.message,true));
