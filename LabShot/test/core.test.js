const {test}=require('node:test');
const assert=require('node:assert/strict');
const {crc32,xml,zip,makeDocx}=require('../core.js');
const png=Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nAAAAABJRU5ErkJggg==','base64'));
test('CRC32 standard vector',()=>assert.equal(crc32(new TextEncoder().encode('123456789')),0xcbf43926));
test('XML escaping',()=>assert.equal(xml('a & <b> "x"'), 'a &amp; &lt;b&gt; &quot;x&quot;'));
test('ZIP contains correct start/end records',()=>{const b=zip({'x.txt':'abc'});const v=new DataView(b.buffer);assert.equal(v.getUint32(0,true),0x04034b50);assert.equal(v.getUint32(b.length-22,true),0x06054b50)});
test('DOCX image and caption order',()=>{const b=makeDocx('A & B',[{name:'one',caption:'First <caption>',bytes:png,width:1,height:1},{name:'two',caption:'Second',bytes:png,width:1,height:1}],5);const s=Buffer.from(b).toString();assert.match(s,/Figure 5: First &lt;caption&gt;/);assert.match(s,/Figure 6: Second/);assert.match(s,/word\/media\/image1.png/);assert.match(s,/word\/media\/image2.png/);assert.match(s,/A &amp; B/)});
test('Rejects empty list',()=>assert.throws(()=>makeDocx('x',[])));
