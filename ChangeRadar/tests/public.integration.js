// Opt-in smoke test: requests the public HTTPBin test page twice, without cookies.
// It requires a network connection, unlike the normal deterministic suite.
import test from 'node:test';
import assert from 'node:assert/strict';
import {start,pub,live,notificationCount} from './http-harness.js';
test('real public HTML: unchanged HTTPBin heading remains independent of simulated live DOM',async()=>{
 const id=await start('https://httpbin.org/html','Herman Melville - Moby-Dick');
 let w=await pub(id);
 assert.equal(w.publicVerified,true,w.publicStatus);
 assert.equal(w.publicText,'Herman Melville - Moby-Dick');
 await live(id,'Client-side simulated variation');
 w=await pub(id);
 assert.equal(w.text,'Client-side simulated variation');assert.equal(w.publicText,'Herman Melville - Moby-Dick');
 assert.equal(w.publicStatus,'No change');assert.equal(notificationCount(),1);
 assert.equal(w.history.length,1);
});
