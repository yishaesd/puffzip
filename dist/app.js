'use strict';
const $ = id => document.getElementById(id);
const modes = [...$('modes').children];
let files = [], factor=2, active=null, url=null;
const format = bytes => {
  const unit = bytes<1024 ? 0 : Math.min(4,Math.floor(Math.log(bytes)/Math.log(1024)));
  return Number((bytes/(1024**unit)).toFixed(2))+' '+['B','KiB','MiB','GiB','TiB'][unit];
};
const show = (msg, error=false) => {
  $('msg').textContent=msg;
  $('msg').classList.toggle('error',error);
};
function setValue(id,bytes,prefix='') {
  $(id).textContent=prefix+format(bytes);
  $(id).title=bytes.toLocaleString()+' 字节';
}
function icon(id) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  const use = document.createElementNS(svg.namespaceURI,'use');
  use.setAttribute('href','#'+id);
  svg.append(use);
  return svg;
}
function release() {
  if(url) URL.revokeObjectURL(url);
  url=null;
  $('save').removeAttribute('href');
}
function refresh() {
  if(active) active.abort();
  active=null;
  release();
  $('save').hidden=true;
  $('go').hidden=false;
  $('label').textContent='开始反向压缩';
  $('outTitle').textContent='预计压缩后';
  modes.forEach(b=>b.setAttribute('aria-pressed',parseInt(b.textContent)===factor));
  $('empty').hidden=files.length>0;
  $('selection').hidden=!files.length;
  $('count').textContent='已选 '+files.length+' 个文件';
  $('files').replaceChildren();
  files.forEach((file,i)=>{
    const row=document.createElement('li'), info=document.createElement('div');
    const title=document.createElement('strong'),size=document.createElement('small');
    title.textContent=title.title=file.name;
    size.textContent=format(file.size);
    info.append(title,size);
    const remove=document.createElement('button');
    remove.append(icon('cross'));
    remove.setAttribute('aria-label','移除 '+file.name);
    remove.onclick=()=>{files.splice(i,1);refresh()};
    row.append(icon('file'), info, remove);
    $('files').append(row);
  });
  let p;
  try {p=files.length?PuffZip.plan(files,factor):{size:0,input:0};}
  catch(e){show(e.message,true);$('go').disabled=true;return}
  setValue('before',p.input);
  setValue('after',p.size);
  setValue('gain',p.size-p.input,'+');
  $('bar1').style.width=p.size?(100*p.input/p.size)+'%':'0';
  $('bar2').style.width=p.size?'100%':'0';
  $('go').disabled=p.size>PuffZip.limit;
  if($('go').disabled) show('超过 256 MiB，请降低倍率或减少文件。',true);
  else if(p.size>p.input*factor) show('原文件很小，ZIP 头部使实际体积超过目标。');
  else show('输出格式 ZIP · 最大 256 MiB');
}
function append(list) {
  if(!list.length) return;
  const next=files.concat(Array.from(list));
  try {PuffZip.plan(next,factor)} catch(e){show(e.message,true);return}
  files=next;
  refresh();
  $('files').scrollTop=$('files').scrollHeight;
}
$('empty').onclick=e=>{
  if(!e.target.closest('#demo')) $('input').click();
};
$('add').onclick=()=>$('input').click();
$('input').onchange=e=>{append(e.target.files);e.target.value=''};
$('clear').onclick=()=>{files=[];refresh()};
$('demo').onclick=()=>{
  const data=new Uint8Array(1024*1024);
  data.set(new TextEncoder().encode('PuffZip · 示例文件\n'));
  append([new File([data],'膨膨示例.bin')]);
};
const drop=$('drop');
for(const name of ['dragover','drop']) window.addEventListener(name,e=>e.preventDefault());
drop.ondragover=e=>{e.preventDefault();drop.classList.add('over')};
drop.ondragleave=e=>{if(!drop.contains(e.relatedTarget)) drop.classList.remove('over')};
drop.ondrop=e=>{
  e.preventDefault();
  drop.classList.remove('over');
  if(Array.from(e.dataTransfer.items||[]).some(item=>item.webkitGetAsEntry?.()?.isDirectory)){
    show('请直接拖入文件，暂不支持文件夹。',true);
    return;
  }
  append(e.dataTransfer.files);
};
modes.forEach(b=>b.onclick=()=>{
  factor=parseInt(b.textContent);
  refresh();
});
$('go').onclick=async()=>{
  if(active){refresh();show('已取消，可以重新压缩。');return}
  if(!files.length){$('input').click();show('选好文件后，再点击开始反向压缩。');return}
  const job=active=new AbortController();
  $('label').textContent='取消压缩';
  show('正在读取文件…');
  try {
    const blob=await PuffZip.build(files,factor,f=>show('正在打包 '+Math.floor(f*100)+'%'),job.signal);
    if(job.signal.aborted) return;
    url=URL.createObjectURL(blob);
    $('save').href=url;
    const base=files.length===1?files[0].name.replace(/\.[^.]+$/,''):'PuffZip';
    $('save').download=(base||'PuffZip')+'-膨胀版.zip';
    $('save').hidden=false;
    $('go').hidden=true;
    $('outTitle').textContent='压缩后';
    show('打包完成 · '+format(blob.size)+' · 可重复下载');
    $('save').focus({preventScroll:true});
  } catch(e) {
    if(!job.signal.aborted){
      $('label').textContent='重试';
      show('打包失败，请重新选择本机文件或减少文件大小。',true);
    }
  } finally {if(active===job) active=null}
};
const modal=document.querySelector('dialog');
$('info').onclick=()=>modal.showModal();
$('close').onclick=()=>modal.close();
modal.onclick=e=>{if(e.target===modal && !modal.matches(':hover'))modal.close()};
window.addEventListener('pagehide',e=>{if(!e.persisted)release()});
if(matchMedia('(pointer:coarse)').matches) document.querySelector('#empty h2').textContent='轻触添加文件';
refresh();
if(location.protocol==='https:' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(()=>{ /* Online use still works. */ });
}
if(location.protocol==='file:') document.querySelector('nav a[download]')?.setAttribute('hidden','');
