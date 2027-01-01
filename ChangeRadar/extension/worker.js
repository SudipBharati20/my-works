import {normalize, pageUrl, permissionFor, applyReading, MAX_WATCHES, MINUTES} from './core.js';
const KEY='watches', ALARM='changeradar-check';
let queue=Promise.resolve();
function serialize(fn) {const result=queue.then(fn,fn);queue=result.catch(()=>{});return result;}
async function get(){return (await chrome.storage.local.get(KEY))[KEY]||[];}
async function save(items){await chrome.storage.local.set({[KEY]:items});const n=items.filter(w=>w.unread).length;await chrome.action.setBadgeText({text:n?String(n):''});await chrome.action.setBadgeBackgroundColor({color:'#0e766e'});}
async function syncAlarm(items){if(items.some(w=>w.auto)){if(!await chrome.alarms.get(ALARM))await chrome.alarms.create(ALARM,{periodInMinutes:MINUTES});}else await chrome.alarms.clear(ALARM);}
async function init(){await chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'});await syncAlarm(await get());}
chrome.runtime.onInstalled.addListener(()=>init().catch(console.error));
chrome.runtime.onStartup.addListener(()=>init().catch(console.error));
let creating;
async function ensureParser(){
  if(await chrome.offscreen.hasDocument())return;
  if(!creating)creating=chrome.offscreen.createDocument({url:'offscreen.html',reasons:['DOM_PARSER'],justification:'Read a user-selected text section from public HTML without executing page scripts.'}).finally(()=>{creating=null;});
  await creating;
}
async function readPublic(w){
  if(!await chrome.permissions.contains({origins:[permissionFor(w.url)]}))throw Error('Site permission not granted');
  const res=await fetch(w.url,{credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)});
  if(!res.ok)throw Error('Page returned HTTP '+res.status);
  if(!/text\/html|application\/xhtml\+xml/i.test(res.headers.get('content-type')||''))throw Error('Page is not HTML');
  const reader=res.body.getReader();let bytes=0,html='';const decoder=new TextDecoder();
  try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>2000000)throw Error('Page exceeds 2 MB HTML limit');html+=decoder.decode(value,{stream:true});}html+=decoder.decode();}finally{await reader.cancel().catch(()=>{});}
  await ensureParser();
  const out=await chrome.runtime.sendMessage({type:'PARSE_WATCH',html,selector:w.selector});
  if(!out?.ok)throw Error(out?.error||'Unable to parse page');
  return out.text;
}
async function updateReading(id,text,error,publicCheck=false,startedAt=0){
  const items=await get(),i=items.findIndex(w=>w.id===id);
  if(i<0)return;
  const old=items[i];
  if(publicCheck && (old.lastChecked>startedAt || !old.auto))return old;
  if(publicCheck && !old.publicVerified && !error){
    if(normalize(text)!==old.text){
      const blocked={...old,auto:false,publicVerified:false,lastChecked:Date.now(),status:'Public HTML differs from the captured section. Scheduled checks paused.'};
      items[i]=blocked;await save(items);await syncAlarm(items);return blocked;
    }
    const verified={...old,publicVerified:true,lastChecked:Date.now(),status:'Public baseline verified'};
    items[i]=verified;await save(items);return verified;
  }
  const next=error?{...old,lastChecked:Date.now(),status:error}:applyReading(old,text);
  items[i]=next;await save(items);
  if(!error && next.history?.[0]!==old.history?.[0] && next.text!==old.text){
    // Notifications intentionally do not display selected webpage text.
    await chrome.notifications.create('cr-'+id,{type:'basic',iconUrl:'icons/icon128.png',title:'ChangeRadar',message:'A watched section changed. Open ChangeRadar to compare.'}).catch(()=>{});
  }
  return next;
}
async function check(id){
  const startedAt=Date.now();
  const item=(await get()).find(w=>w.id===id);
  if(!item || !item.auto)return;
  let text,error;
  try{text=await readPublic(item);}catch(e){error=e.message||'Check failed';}
  return serialize(()=>updateReading(id,text,error,true,startedAt));
}
chrome.alarms.onAlarm.addListener(async alarm=>{
  if(alarm.name!==ALARM)return;
  const items=await get();
  for(const w of items.filter(w=>w.auto))await check(w.id);
});
chrome.permissions.onRemoved.addListener(()=>serialize(async()=>{
  const items=await get();
  for(const item of items)if(item.auto&&!await chrome.permissions.contains({origins:[permissionFor(item.url)]})){item.auto=false;item.status='Site access removed';}
  await save(items);await syncAlarm(items);
}));
chrome.runtime.onMessage.addListener((m,s,send)=>{
  if(s.id!==chrome.runtime.id || m?.type==='PARSE_WATCH')return;
  const fromPage=!!s.tab && !s.url?.startsWith(chrome.runtime.getURL(''));
  if(fromPage && m.type!=='ADD_WATCH')return;
  const job=async()=>{
    if(m.type==='ADD_WATCH'){
      const url=pageUrl(m.url),text=normalize(m.text);
      if(!url || !text || typeof m.selector!=='string' || m.selector.length>1500 || !m.selector || (fromPage&&pageUrl(s.url)!==url))throw Error('Invalid page selection');
      const items=await get();
      if(items.length>=MAX_WATCHES)throw Error('40-watch limit reached');
      if(items.some(w=>w.url===url&&w.selector===m.selector))throw Error('This section is already watched');
      items.unshift({id:crypto.randomUUID(),url,title:normalize(m.title).slice(0,120)||new URL(url).hostname,selector:m.selector,text,created:Date.now(),lastChecked:Date.now(),status:'Baseline saved',auto:false,unread:false,history:[]});await save(items);return {ok:true};
    }
    if(m.type==='LIST')return {ok:true,watches:await get()};
    if(m.type==='CHECK_PUBLIC'){return {ok:true,watch:await check(m.id)};}
    if(m.type==='READ_LIVE'){return {ok:true,watch:await updateReading(m.id,m.text,m.error)};}
    const items=await get(),i=items.findIndex(w=>w.id===m.id);
    if(i<0)throw Error('Watch not found');
    const origin=permissionFor(items[i].url);
    if(m.type==='DELETE')items.splice(i,1);
    else if(m.type==='SEEN')items[i].unread=false;
    else if(m.type==='AUTO'){
      if(m.enabled&&!await chrome.permissions.contains({origins:[permissionFor(items[i].url)]}))throw Error('Grant site access first');
      items[i].auto=!!m.enabled;items[i].publicVerified=false;items[i].status=m.enabled?'Scheduled checks enabled; verify public baseline':'Scheduled checks off';
    }else throw Error('Unknown action');
    await save(items);await syncAlarm(items);
    if((m.type==='DELETE'||(m.type==='AUTO'&&!m.enabled))&&!items.some(w=>w.auto&&permissionFor(w.url)===origin))await chrome.permissions.remove({origins:[origin]}).catch(()=>{});
    return {ok:true};
  };
  // A network check must not hold the storage write queue across the fetch.
  (m.type==='CHECK_PUBLIC'?job():serialize(job)).then(send,e=>send({ok:false,error:e.message||'Operation failed'}));
  return true;
});
