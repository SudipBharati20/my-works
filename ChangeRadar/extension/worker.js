import {normalize, pageUrl, permissionFor, applyReading, MAX_WATCHES, MINUTES} from './core.js';
const KEY='watches', ALARM='changeradar-check';
let queue=Promise.resolve();
function serialize(fn) {const result=queue.then(fn,fn);queue=result.catch(()=>{});return result;}
// v0.1 shared a baseline between live and public checks. Preserve its data,
// but never treat that ambiguous snapshot as a verified baseline after upgrade.
function migrate(w){
  if(w.schemaVersion===2)return w;
  return {...w,schemaVersion:2,liveNeedsBaseline:true,publicText:null,
    publicVerified:false,publicSeed:w.text,publicGeneration:0,
    publicLastChecked:null,publicStatus:w.auto?'Reverify public baseline after upgrade':'Scheduled checks off',
    status:'Saved snapshot; next manual check establishes a fresh baseline'};
}
async function get(){return ((await chrome.storage.local.get(KEY))[KEY]||[]).map(migrate);}
async function save(items){await chrome.storage.local.set({[KEY]:items});const n=items.filter(w=>w.unread).length;await chrome.action.setBadgeText({text:n?String(n):''});await chrome.action.setBadgeBackgroundColor({color:'#0e766e'});}
async function syncAlarm(items){if(items.some(w=>w.auto)){if(!await chrome.alarms.get(ALARM))await chrome.alarms.create(ALARM,{periodInMinutes:MINUTES});}else await chrome.alarms.clear(ALARM);}
async function init(){await chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'});const items=await get();await save(items);await syncAlarm(items);}
chrome.runtime.onInstalled.addListener(()=>serialize(init).catch(console.error));
chrome.runtime.onStartup.addListener(()=>serialize(init).catch(console.error));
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
async function notifyChange(id){
  // Notifications intentionally do not display selected webpage text.
  await chrome.notifications.create('cr-'+id,{type:'basic',iconUrl:'icons/icon128.png',title:'ChangeRadar',message:'A watched section changed. Open ChangeRadar to compare.'}).catch(()=>{});
}
async function revokeUnused(items,url){
  const origin=permissionFor(url);
  if(!items.some(w=>w.auto&&permissionFor(w.url)===origin))
    await chrome.permissions.remove({origins:[origin]}).catch(()=>{});
}
async function updateLive(id,text,error){
  const items=await get(),i=items.findIndex(w=>w.id===id);
  if(i<0)throw Error('Watch not found');
  const old=items[i],at=Date.now(),reading=normalize(text);
  let next;
  if(error)next={...old,lastChecked:at,status:error};
  else if(old.liveNeedsBaseline&&reading)
    next={...old,text:reading,lastChecked:at,status:'Live baseline refreshed',liveNeedsBaseline:false};
  else next=applyReading(old,text,at,'live');
  items[i]=next;await save(items);
  if(!error&&!old.liveNeedsBaseline&&next.text!==old.text)await notifyChange(id);
  return next;
}
async function updatePublic(id,generation,text,error){
  const items=await get(),i=items.findIndex(w=>w.id===id);
  if(i<0)return;
  const old=items[i],at=Date.now(),reading=normalize(text);
  // Ignore an in-flight result from a previous permission or enable cycle.
  if(!old.auto || old.publicGeneration!==generation)return old;
  let next,changed=false;
  if(error)next={...old,publicLastChecked:at,publicStatus:error};
  else if(!reading)next={...old,publicLastChecked:at,publicStatus:'Section missing or empty; public baseline preserved.'};
  else if(!old.publicVerified){
    if(reading!==old.publicSeed){
      next={...old,auto:false,publicVerified:false,publicLastChecked:at,
        publicStatus:'Public HTML differs from the captured section. Scheduled checks paused.',
        publicGeneration:old.publicGeneration+1};
    }else next={...old,publicVerified:true,publicText:reading,
      publicLastChecked:at,publicStatus:'Public baseline verified'};
  }else{
    // Compare only with the last public reading, never with the live DOM.
    const readingResult=applyReading({...old,text:old.publicText},reading,at,'public');
    changed=readingResult.text!==old.publicText;
    next={...old,publicText:readingResult.text,publicLastChecked:at,publicStatus:readingResult.status,
      history:readingResult.history,unread:readingResult.unread};
  }
  items[i]=next;await save(items);
  if(!next.auto){await syncAlarm(items);await revokeUnused(items,next.url);}
  if(changed)await notifyChange(id);
  return next;
}
// An alarm and Check now can coincide. Coalesce checks in the same enable cycle.
const inFlight=new Map();
async function check(id){
  const item=(await get()).find(w=>w.id===id);
  if(!item || !item.auto)return item;
  const key=id+':'+item.publicGeneration;
  if(inFlight.has(key))return inFlight.get(key);
  const pending=(async()=>{
    let text,error;
    try{text=await readPublic(item);}catch(e){error=e.message||'Check failed';}
    return serialize(()=>updatePublic(id,item.publicGeneration,text,error));
  })();
  inFlight.set(key,pending);
  try{return await pending;}finally{inFlight.delete(key);}
}
chrome.alarms.onAlarm.addListener(async alarm=>{
  if(alarm.name!==ALARM)return;
  const items=await get();
  for(const w of items.filter(w=>w.auto))await check(w.id);
});
chrome.permissions.onRemoved.addListener(()=>serialize(async()=>{
  const items=await get();
  for(const item of items)if(item.auto&&!await chrome.permissions.contains({origins:[permissionFor(item.url)]})){item.auto=false;item.publicVerified=false;item.publicGeneration++;item.publicStatus='Site access removed';}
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
      items.unshift({id:crypto.randomUUID(),url,title:normalize(m.title).slice(0,120)||new URL(url).hostname,selector:m.selector,text,created:Date.now(),lastChecked:Date.now(),status:'Baseline saved',schemaVersion:2,liveNeedsBaseline:false,auto:false,publicVerified:false,publicText:null,publicSeed:text,publicGeneration:0,publicLastChecked:null,publicStatus:'Scheduled checks off',unread:false,history:[]});await save(items);return {ok:true};
    }
    if(m.type==='LIST')return {ok:true,watches:await get()};
    if(m.type==='CHECK_PUBLIC'){return {ok:true,watch:await check(m.id)};}
    if(m.type==='READ_LIVE'){return {ok:true,watch:await updateLive(m.id,m.text,m.error)};}
    const items=await get(),i=items.findIndex(w=>w.id===m.id);
    if(i<0)throw Error('Watch not found');
    const origin=permissionFor(items[i].url);
    if(m.type==='DELETE')items.splice(i,1);
    else if(m.type==='SEEN')items[i].unread=false;
    else if(m.type==='AUTO'){
      if(m.enabled&&!await chrome.permissions.contains({origins:[permissionFor(items[i].url)]}))throw Error('Grant site access first');
      const watch=items[i];
      // Repeated requests must not silently discard a working baseline.
      if(watch.auto!==!!m.enabled){
        watch.auto=!!m.enabled;watch.publicVerified=false;watch.publicGeneration++;
        watch.publicStatus=m.enabled?'Scheduled checks enabled; verify public baseline':'Scheduled checks off';
        if(m.enabled){watch.publicSeed=watch.text;watch.publicText=null;watch.publicLastChecked=null;}
      }
    }else throw Error('Unknown action');
    await save(items);await syncAlarm(items);
    if((m.type==='DELETE'||(m.type==='AUTO'&&!m.enabled))&&!items.some(w=>w.auto&&permissionFor(w.url)===origin))await chrome.permissions.remove({origins:[origin]}).catch(()=>{});
    return {ok:true};
  };
  // A network check must not hold the storage write queue across the fetch.
  (m.type==='CHECK_PUBLIC'?job():serialize(job)).then(send,e=>send({ok:false,error:e.message||'Operation failed'}));
  return true;
});
