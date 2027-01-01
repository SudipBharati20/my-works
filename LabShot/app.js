'use strict';
const $=id=>document.getElementById(id),items=[];let busy=false;
const setStatus=s=>{$('status').textContent=s};
const start=()=>Math.max(1,Math.min(9999,parseInt($('start').value,10)||1));
const safeFilename=s=>(s.trim().replace(/[^a-z0-9_-]+/gi,'-').replace(/^-|-$/g,'').slice(0,70)||'LabShot-appendix');
function download(bytes,name,type){const url=URL.createObjectURL(new Blob([bytes],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)}
function render(){
 const list=$('list');list.replaceChildren();$('count').textContent=items.length;
 for(const id of ['docx','pdf','clear'])$(id).disabled=!items.length||busy;
 $('demo').disabled=busy;
 if(!items.length){const em=document.createElement('div');em.className='empty';em.innerHTML='<div>▧</div><strong>No screenshots added</strong><p>Select screenshots above to get started.</p>';list.append(em);return}
 items.forEach((it,i)=>{
  const card=document.createElement('article');card.className='card';
  const img=document.createElement('img');img.src=it.url;img.className='thumb';img.alt='Screenshot preview '+(start()+i);
  const meta=document.createElement('div'),n=document.createElement('div');n.className='num';n.textContent='FIGURE '+(start()+i);meta.append(n);
  const name=document.createElement('div');name.className='filename';name.textContent=it.name;name.title=it.name;meta.append(name);
  const input=document.createElement('input');input.type='text';input.value=it.caption;input.placeholder='Write a descriptive caption…';input.maxLength=250;input.setAttribute('aria-label','Caption for figure '+(start()+i));input.addEventListener('input',()=>it.caption=input.value);meta.append(input);
  const ctr=document.createElement('div');ctr.className='controls';
  function btn(label,a11y,handler,disabled=false){const b=document.createElement('button');b.textContent=label;b.setAttribute('aria-label',a11y);b.title=a11y;b.disabled=disabled||busy;b.onclick=handler;ctr.append(b);return b}
  btn('↑','Move up',()=>{[items[i-1],items[i]]=[items[i],items[i-1]];render()},i===0);
  btn('↓','Move down',()=>{[items[i+1],items[i]]=[items[i],items[i+1]];render()},i===items.length-1);
  btn('×','Remove screenshot',()=>{URL.revokeObjectURL(it.url);items.splice(i,1);render();setStatus('Screenshot removed.')}).className='remove';
  card.append(img,meta,ctr);list.append(card);
 });
}
async function png(file){
 const temp=URL.createObjectURL(file);try{const image=new Image();image.src=temp;await image.decode();if(image.naturalWidth*image.naturalHeight>50000000)throw new Error('Image is too large');
  const scale=Math.min(1,2400/Math.max(image.naturalWidth,image.naturalHeight)),w=Math.max(1,Math.round(image.naturalWidth*scale)),h=Math.max(1,Math.round(image.naturalHeight*scale));
  const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,w,h);x.drawImage(image,0,0,w,h);
  const b=await new Promise((resolve,reject)=>c.toBlob(v=>v?resolve(v):reject(new Error('Image conversion failed')),'image/png'));
  return {bytes:new Uint8Array(await b.arrayBuffer()),url:URL.createObjectURL(b),width:w,height:h};
 }finally{URL.revokeObjectURL(temp)}
}
async function add(files){
 if(busy)return;busy=true;render();setStatus('Reading images on your device…');let added=0,skipped=0;
 for(const file of files){
  if(items.length>=30||file.size>15*1024*1024||!/^(image\/png|image\/jpeg|image\/webp)$/.test(file.type)){skipped++;continue}
  try{const img=await png(file);items.push({...img,name:file.name,caption:file.name.replace(/\.[^.]+$/,'').replace(/[_-]/g,' ')});added++}catch{skipped++}
 }
 busy=false;render();setStatus(added+' screenshot'+(added===1?'':'s')+' added.'+(skipped?' '+skipped+' skipped (unsupported, too large, or limit).':''));
}
$('files').addEventListener('change',e=>{add([...e.target.files]);e.target.value=''});
$('drop').onclick=()=>$('files').click();$('drop').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('files').click()}};
for(const e of ['dragenter','dragover'])$('drop').addEventListener(e,x=>{x.preventDefault();$('drop').classList.add('over')});
for(const e of ['dragleave','drop'])$('drop').addEventListener(e,x=>{x.preventDefault();$('drop').classList.remove('over')});
$('drop').addEventListener('drop',e=>add([...e.dataTransfer.files]));
$('start').addEventListener('change',()=>{$('start').value=start();render()});
$('clear').onclick=()=>{if(!confirm('Remove all screenshots from this workspace?'))return;items.forEach(i=>URL.revokeObjectURL(i.url));items.length=0;render();setStatus('Workspace cleared.')};
$('demo').onclick=async()=>{
 if(busy)return;const demo=[];
 for(let i=1;i<=3;i++){const c=document.createElement('canvas');c.width=900;c.height=480;const x=c.getContext('2d');x.fillStyle='#f2f2f3';x.fillRect(0,0,900,480);x.fillStyle='#bc3535';x.font='bold 50px system-ui';x.fillText('DEMO IMAGE '+i,60,110);x.fillStyle='#303035';x.font='26px system-ui';x.fillText('Illustration only — not real lab evidence',60,175);x.font='20px monospace';x.fillText('Use your own actual screenshots for submissions.',60,230);const blob=await new Promise(r=>c.toBlob(r,'image/png'));demo.push(new File([blob],'DEMO-'+i+'-not-real-evidence.png',{type:'image/png'}))}
 await add(demo)
};
$('docx').onclick=()=>{try{const bytes=LabShotCore.makeDocx($('title').value,items,start());download(bytes,safeFilename($('title').value)+'.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document');setStatus('Word appendix exported.')}catch(e){setStatus(e.message)}};
$('pdf').onclick=()=>{const p=$('printArea');p.replaceChildren();const h=document.createElement('h1');h.textContent=$('title').value||'Screenshot appendix';p.append(h);items.forEach((it,i)=>{const f=document.createElement('figure');f.className='print-figure';const img=document.createElement('img');img.src=it.url;img.alt='Figure '+(start()+i);const c=document.createElement('figcaption');c.textContent='Figure '+(start()+i)+': '+(it.caption||it.name);f.append(img,c);p.append(f)});window.print()};
render();
