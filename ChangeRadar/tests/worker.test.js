import test from 'node:test';
import assert from 'node:assert/strict';
let data={},alarm,permitted=false,notices=[],htmlText='Out of stock',fetchOptions,listener;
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
globalThis.fetch=async (url,opts)=>{fetchOptions=opts;assert.equal(url,'https://example.com/item');return new Response('<html><p>Test</p></html>',{headers:{'content-type':'text/html'}})};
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
 assert.equal(result.watch.text,'In stock');assert.equal(result.watch.history.length,1);assert.equal(result.watch.unread,true);assert.equal(notices.length,1);assert.ok(!notices[0].includes('In stock'));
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
 assert.equal(result.watch.auto,false);assert.equal(result.watch.text,'Client-side version');assert.equal(result.watch.history.length,0);
});
