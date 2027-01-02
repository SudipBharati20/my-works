// The network is real; Chrome storage, permissions, notifications, and DOMParser
// are represented by a small test harness. It is not a Chrome end-to-end test.
import assert from 'node:assert/strict';
let data={},alarm,listener,notifications=[];
const event=()=>({addListener(fn){this.fn=fn;}});
globalThis.chrome={
 storage:{local:{async get(k){return {[k]:structuredClone(data[k])}},async set(v){Object.assign(data,structuredClone(v))},async setAccessLevel(){}}},
 action:{async setBadgeText(){},async setBadgeBackgroundColor(){}},
 alarms:{async get(){return alarm},async create(n,o){alarm={name:n,...o}},async clear(){alarm=undefined},onAlarm:event()},
 permissions:{async contains(){return true},async remove(){return true},onRemoved:event()},
 runtime:{id:'http-test',getURL:()=> 'chrome-extension://http-test/',onInstalled:event(),onStartup:event(),onMessage:{addListener(fn){listener=fn}},async sendMessage(m){
  assert.equal(m.type,'PARSE_WATCH');assert.equal(m.selector,'h1');
  // Test fixtures intentionally use simple text-only headings; Chrome's real
  // offscreen DOMParser is exercised separately during browser QA.
  const match=m.html.match(/<h1(?:\s[^>]*)?>([^<]*)<\/h1>/i);
  return match?{ok:true,text:match[1]}:{ok:false,error:'Section not found in public page HTML'};
 }},
 offscreen:{async hasDocument(){return true}},
 notifications:{async create(id,opts){notifications.push(opts.message)}}
};
await import('../extension/worker.js');
export function send(m){
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('No worker response')),14000);
  const result=listener(m,{id:'http-test',url:'chrome-extension://http-test/popup.html'},r=>{clearTimeout(timer);resolve(r)});
  if(!result){clearTimeout(timer);reject(Error('No worker handler'))}
 });
}
export async function start(url,text){
 data={};alarm=undefined;notifications=[];
 assert.equal((await send({type:'ADD_WATCH',url,title:'HTTP test',selector:'h1',text})).ok,true);
 const [watch]=(await send({type:'LIST'})).watches;
 assert.equal((await send({type:'AUTO',id:watch.id,enabled:true})).ok,true);
 return watch.id;
}
export const pub=async id=>{const r=await send({type:'CHECK_PUBLIC',id});assert.equal(r.ok,true,r.error);return r.watch};
export const live=async(id,text)=>{const r=await send({type:'READ_LIVE',id,text});assert.equal(r.ok,true,r.error);return r.watch};
export const notificationCount=()=>notifications.length;
