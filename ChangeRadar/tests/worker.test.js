import test from 'node:test';
import assert from 'node:assert/strict';
let data={},alarm,permitted=false,notices=[],htmlText='Out of stock',fetchOptions,listener,fetchGate=null,fetchCalls=0;
const event=()=>({addListener(fn){this.fn=fn;}});
globalThis.chrome={
 storage:{local:{async get(k){return {[k]:structuredClone(data[k])}},async set(v){Object.assign(data,structuredClone(v))},async setAccessLevel(){}}},
 action:{async setBadgeText(){},async setBadgeBackgroundColor(){}},
 alarms:{async get(){return alarm},async create(n,o){alarm={name:n,...o}},async clear(){alarm=undefined},onAlarm:event()},
 permissions:{async contains(){return permitted},async remove(){permitted=false;return true},onRemoved:event()},
 runtime:{id:'test',getURL:()=> 'chrome-extension://test/',onInstalled:event(),onStartup:event(),onMessage:{addListener(fn){listener=fn}},async sendMessage(m){assert.equal(m.type,'PARSE_WATCH');return {ok:true,text:htmlText}}},
 offscreen:{async hasDocument(){return true}},
 notifications:{async create(id,opts){notices.push(opts.message)}}
};
globalThis.fetch=async (url,opts)=>{fetchOptions=opts;fetchCalls++;assert.equal(url,'https://example.com/item');if(fetchGate)await fetchGate;return new Response('<html><p>Test</p></html>',{headers:{'content-type':'text/html'}})};
await import('../extension/worker.js');
function send(m,s={id:'test',url:'chrome-extension://test/popup.html'}){return new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('No response')),1000);const result=listener(m,s,r=>{clearTimeout(timer);resolve(r)});if(!result){clearTimeout(timer);resolve(null)}})}
test('capture, duplicate rejection, permission grant, baseline verification, changed text notification and deletion',async()=>{
 const add={type:'ADD_WATCH',url:'https://example.com/item',title:'Example',selector:'#status',text:'Out of stock'};
 const page={id:'test',tab:{id:1},url:add.url};
 assert.equal((await send(add,page)).ok,true);
 assert.equal((await send(add,page)).ok,false);
 let [w]=(await send({type:'LIST'})).watches;
 assert.equal(w.auto,false);assert.equal(w.text,'Out of stock');
 assert.equal(await send({type:'LIST'},page),null);
 assert.equal((await send({type:'AUTO',id:w.id,enabled:true})).ok,false);
 permitted=true;
 assert.equal((await send({type:'AUTO',id:w.id,enabled:true})).ok,true);
 assert.equal(alarm.periodInMinutes,15);
 let result=await send({type:'CHECK_PUBLIC',id:w.id});
 assert.equal(result.watch.publicVerified,true);
 assert.equal(fetchOptions.credentials,'omit');assert.equal(fetchOptions.redirect,'error');
 htmlText='In stock';
 result=await send({type:'CHECK_PUBLIC',id:w.id});
 assert.equal(result.watch.text,'Out of stock');assert.equal(result.watch.publicText,'In stock');assert.equal(result.watch.history[0].source,'public');assert.equal(result.watch.history.length,1);assert.equal(result.watch.unread,true);assert.equal(notices.length,1);assert.ok(!notices[0].includes('In stock'));
 result=await send({type:'CHECK_PUBLIC',id:w.id});
 assert.equal(result.watch.history.length,1);assert.equal(notices.length,1);
 assert.equal((await send({type:'SEEN',id:w.id})).ok,true);
 assert.equal((await send({type:'LIST'})).watches[0].unread,false);
 assert.equal((await send({type:'DELETE',id:w.id})).ok,true);assert.equal((await send({type:'LIST'})).watches.length,0);assert.equal(alarm,undefined);assert.equal(permitted,false);
});
test('mismatched public baseline pauses without false change',async()=>{
 await send({type:'ADD_WATCH',url:'https://example.com/item',title:'Example',selector:'#status',text:'Client-side version'});
 const [w]=(await send({type:'LIST'})).watches;permitted=true;
 await send({type:'AUTO',id:w.id,enabled:true});htmlText='Different static version';
 const result=await send({type:'CHECK_PUBLIC',id:w.id});
 assert.equal(result.watch.auto,false);assert.equal(result.watch.text,'Client-side version');assert.equal(result.watch.history.length,0);assert.equal(permitted,false);
 await send({type:'DELETE',id:w.id});
});

async function startWatch(text='Out of stock'){
 data={};alarm=undefined;permitted=true;notices=[];htmlText=text;fetchGate=null;fetchCalls=0;
 assert.equal((await send({type:'ADD_WATCH',url:'https://example.com/item',title:'Example',selector:'#status',text})).ok,true);
 const [w]=(await send({type:'LIST'})).watches;
 await send({type:'AUTO',id:w.id,enabled:true});
 return w.id;
}
const listWatch=async()=> (await send({type:'LIST'})).watches[0];
const live=(id,text)=>send({type:'READ_LIVE',id,text});
const pub=id=>send({type:'CHECK_PUBLIC',id});
test('regression: live change does not rewrite a verified public baseline',async()=>{
 const id=await startWatch();
 assert.equal((await pub(id)).watch.publicVerified,true);
 let w=(await live(id,'In stock')).watch;
 assert.equal(w.text,'In stock');assert.equal(w.publicText,'Out of stock');
 assert.equal(w.history[0].source,'live');assert.equal(notices.length,1);
 w=(await pub(id)).watch;
 assert.equal(w.publicStatus,'No change');assert.equal(w.text,'In stock');assert.equal(w.publicText,'Out of stock');
 assert.equal(w.history.length,1);assert.equal(notices.length,1);
 // A genuinely changed public page still gives its own diff.
 htmlText='Sold out';
 w=(await pub(id)).watch;
 assert.equal(w.publicText,'Sold out');assert.equal(w.text,'In stock');
 assert.deepEqual(w.history.map(h=>[h.source,h.before,h.after]),[['public','Out of stock','Sold out'],['live','Out of stock','In stock']]);
 assert.equal(notices.length,2);
 assert.equal((await live(id,'In stock')).watch.history.length,2);
 assert.equal((await pub(id)).watch.history.length,2);
 assert.equal(notices.length,2);
});
test('enabling captures the live seed; later live edits do not affect first public verification',async()=>{
 const id=await startWatch();
 await live(id,'Live only');
 const w=(await pub(id)).watch;
 assert.equal(w.publicVerified,true);assert.equal(w.publicText,'Out of stock');
 assert.equal(w.text,'Live only');assert.equal(notices.length,1);
});
test('concurrent Check now and alarm coalesce; stale results after re-enable are ignored',async()=>{
 const id=await startWatch();await pub(id);htmlText='Changed';
 let release;fetchGate=new Promise(resolve=>release=resolve);
 const count=fetchCalls;
 const a=pub(id),b=pub(id);
 // Yield to both request handlers.
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(fetchCalls,count+1);
 await send({type:'AUTO',id,enabled:false});permitted=true;await send({type:'AUTO',id,enabled:true});
 release();await Promise.all([a,b]);fetchGate=null;
 let w=await listWatch();assert.equal(w.publicVerified,false);assert.equal(w.publicText,null);assert.equal(w.history.length,0);assert.equal(notices.length,0);
 htmlText='Out of stock';w=(await pub(id)).watch;assert.equal(w.publicVerified,true);
});
test('empty public text preserves both baselines and histories; permission revoke pauses automatic checks',async()=>{
 const id=await startWatch();await pub(id);await live(id,'Live update');
 htmlText='   ';let w=(await pub(id)).watch;
 assert.equal(w.publicText,'Out of stock');assert.equal(w.text,'Live update');assert.equal(w.history.length,1);
 assert.match(w.publicStatus,/missing or empty/);assert.equal(notices.length,1);
 permitted=false;await chrome.permissions.onRemoved.fn();
 w=await listWatch();assert.equal(w.auto,false);assert.equal(w.publicVerified,false);assert.equal(w.publicStatus,'Site access removed');assert.equal(alarm,undefined);
});
test('old shared-baseline watches migrate without false alerts or losing history',async()=>{
 data={watches:[{id:'legacy',url:'https://example.com/item',selector:'#status',title:'Old',text:'Original',created:1,lastChecked:2,auto:true,publicVerified:true,history:[{at:2,before:'Earlier',after:'Original'}],unread:true}]};
 alarm=undefined;permitted=true;notices=[];htmlText='Original';fetchGate=null;
 let w=await listWatch();assert.equal(w.schemaVersion,2);assert.equal(w.publicVerified,false);assert.equal(w.history.length,1);assert.equal(w.unread,true);
 w=(await live('legacy','Different live')).watch;
 assert.equal(w.text,'Different live');assert.equal(w.history.length,1);assert.equal(notices.length,0);
 w=(await pub('legacy')).watch;assert.equal(w.publicVerified,true);assert.equal(w.publicText,'Original');assert.equal(w.text,'Different live');
 assert.equal(w.history.length,1);assert.equal(notices.length,0);
});
test('15-minute alarm checks the public baseline independently',async()=>{
 const id=await startWatch();await pub(id);await live(id,'Different live');htmlText='Public change';
 await chrome.alarms.onAlarm.fn({name:'changeradar-check'});
 const w=await listWatch();assert.equal(w.publicText,'Public change');assert.equal(w.text,'Different live');
 assert.equal(w.history.length,2);assert.equal(w.history[0].source,'public');assert.equal(notices.length,2);
});
