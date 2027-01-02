import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {start,pub,live,notificationCount} from './http-harness.js';
test('real HTTP fixture: new static content changes only its own baseline',async()=>{
 let heading='Out of stock',status=200,contentType='text/html',requests=0;
 const server=createServer((req,res)=>{
  requests++;
  assert.equal(req.headers.cookie,undefined);
  res.writeHead(status,{'content-type':contentType});
  res.end('<!doctype html><h1>'+heading+'</h1>');
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');
 try{
  const id=await start('http://127.0.0.1:'+server.address().port+'/item','Out of stock');
  let w=await pub(id);assert.equal(w.publicVerified,true);
  await live(id,'In stock');
  w=await pub(id);assert.equal(w.publicText,'Out of stock');assert.equal(w.text,'In stock');assert.equal(notificationCount(),1);
  heading='Restocked';w=await pub(id);assert.equal(w.publicText,'Restocked');assert.equal(w.text,'In stock');assert.equal(notificationCount(),2);
  status=503;w=await pub(id);assert.match(w.publicStatus,/HTTP 503/);assert.equal(w.publicText,'Restocked');
  status=200;contentType='application/json';w=await pub(id);assert.match(w.publicStatus,/not HTML/);assert.equal(w.publicText,'Restocked');
  contentType='text/html';heading=' ';w=await pub(id);assert.match(w.publicStatus,/missing or empty/);assert.equal(w.publicText,'Restocked');
  assert.equal(notificationCount(),2);assert.equal(requests,6);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
});
