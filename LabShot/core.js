/* LabShot — dependency-free, offline DOCX export. */
(function(root){
'use strict';
const enc=new TextEncoder();
const utf=s=>enc.encode(s);
const xml=s=>String(s??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const crcTable=Uint32Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=(i&1)?(0xedb88320^(i>>>1)):(i>>>1);return i>>>0});
function crc32(bytes){let crc=0xffffffff;for(const b of bytes)crc=crcTable[(crc^b)&255]^(crc>>>8);return (crc^0xffffffff)>>>0}
function cat(parts){const buf=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let off=0;for(const p of parts){buf.set(p,off);off+=p.length}return buf}
function hdr(n){return new Uint8Array(n)}
function u16(b,o,n){new DataView(b.buffer).setUint16(o,n,true)}
function u32(b,o,n){new DataView(b.buffer).setUint32(o,n>>>0,true)}
function zip(files){
  const parts=[],central=[];let offset=0;
  for(const [name,value] of Object.entries(files)){
    const key=utf(name),data=typeof value==='string'?utf(value):value,crc=crc32(data);
    const h=hdr(30);u32(h,0,0x04034b50);u16(h,4,20);u16(h,6,0x800);u16(h,12,0x21);u32(h,14,crc);u32(h,18,data.length);u32(h,22,data.length);u16(h,26,key.length);
    parts.push(h,key,data);
    const c=hdr(46);u32(c,0,0x02014b50);u16(c,4,20);u16(c,6,20);u16(c,8,0x800);u16(c,14,0x21);u32(c,16,crc);u32(c,20,data.length);u32(c,24,data.length);u16(c,28,key.length);u32(c,42,offset);central.push(c,key);
    offset+=h.length+key.length+data.length;
  }
  const dir=cat(central),e=hdr(22);u32(e,0,0x06054b50);u16(e,8,Object.keys(files).length);u16(e,10,Object.keys(files).length);u32(e,12,dir.length);u32(e,16,offset);
  return cat([...parts,dir,e]);
}
function makeDocx(title, items, start=1){
  if(!Array.isArray(items)||!items.length)throw new Error('Add at least one screenshot.');
  start=Number.isInteger(start)&&start>0?start:1;
  const ns='http://schemas.openxmlformats.org';
  const p=(s,style='')=>'<w:p>'+style+'<w:r><w:t xml:space="preserve">'+xml(s)+'</w:t></w:r></w:p>';
  const center='<w:pPr><w:jc w:val="center"/></w:pPr>';
  const files={
   '[Content_Types].xml':'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="'+ns+'/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
   '_rels/.rels':'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="'+ns+'/package/2006/relationships"><Relationship Id="rId1" Type="'+ns+'/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
  };
  let body=p(title||'Screenshot appendix','<w:pPr><w:spacing w:after="260"/></w:pPr>'), rels='';
  items.forEach((it,i)=>{
    if(!(it.bytes instanceof Uint8Array)||!it.width||!it.height)throw new Error('Invalid image '+(i+1));
    const id=i+1,fn='image'+id+'.png',rId='rId'+id;
    files['word/media/'+fn]=it.bytes;
    rels+='<Relationship Id="'+rId+'" Type="'+ns+'/officeDocument/2006/relationships/image" Target="media/'+fn+'"/>';
    const ratio=Math.min(5800000/it.width,6900000/it.height,9525);
    const cx=Math.max(1,Math.round(it.width*ratio)),cy=Math.max(1,Math.round(it.height*ratio));
    if(i>0)body+='<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
    body+='<w:p><w:pPr><w:jc w:val="center"/><w:keepNext/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="'+cx+'" cy="'+cy+'"/><wp:docPr id="'+id+'" name="Figure '+(start+i)+'"/><a:graphic><a:graphicData uri="'+ns+'/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="'+id+'" name="'+fn+'"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="'+rId+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+cx+'" cy="'+cy+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
    body+=p('Figure '+(start+i)+': '+(it.caption||it.name||'Screenshot'),center);
  });
  files['word/_rels/document.xml.rels']='<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="'+ns+'/package/2006/relationships">'+rels+'</Relationships>';
  files['word/document.xml']='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="'+ns+'/wordprocessingml/2006/main" xmlns:wp="'+ns+'/drawingml/2006/wordprocessingDrawing" xmlns:a="'+ns+'/drawingml/2006/main" xmlns:pic="'+ns+'/drawingml/2006/picture" xmlns:r="'+ns+'/officeDocument/2006/relationships"><w:body>'+body+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="360" w:footer="360"/></w:sectPr></w:body></w:document>';
  return zip(files);
}
const api={crc32,zip,xml,makeDocx};
if(typeof module!=='undefined'&&module.exports) module.exports=api;
else root.LabShotCore=api;
})(globalThis);
