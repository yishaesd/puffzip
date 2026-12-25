// PuffZip · A ZIP writer with deliberately redundant, valid DEFLATE blocks.
// Works as a classic browser script (including file://) or a Node CommonJS module.
(function () {
  'use strict';
  const limit = 256 * 1024 * 1024;
  const maxFiles = 100;
  const encoder = new TextEncoder();
  const table = Uint32Array.from({length:256}, (_, i) => {
    for (let j=0; j<8; j++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0);
    return i;
  });
  const header = size => new DataView(new ArrayBuffer(size));
  const u16 = (h, i, n) => h.setUint16(i, n, true);
  const u32 = (h, i, n) => h.setUint32(i, n, true);

  function uniqueName(raw, used) {
    const name = raw.split(/[/\\]/).pop().replace(/[\x00-\x1f]/g,'_');
    if (!name || name === '.' || name === '..') throw Error('文件名无效，请重命名后重试。');
    const dot = name.lastIndexOf('.');
    const base = dot>0 ? name.slice(0,dot) : name;
    let result = name, n = 2;
    while (used.has(result.normalize().toLowerCase())) {
      result = base + ' (' + n++ + ')' + name.slice(base.length);
    }
    used.add(result.normalize().toLowerCase());
    const bytes = encoder.encode(result);
    if (bytes.length>65535) throw Error('文件名过长，请缩短后重试。');
    return bytes;
  }

  // ZIP32 overhead is included in the target, even for empty inputs.
  function plan(files, factor) {
    if (!Number.isInteger(factor) || factor<2 || factor>10) throw Error('倍率需为 2 到 10 的整数。');
    if (!files.length || files.length>maxFiles) throw Error('请选择 1 到 100 个文件。');
    const used = new Set();
    let input = 0, minimum = 22;
    const entries = Array.from(files, file => {
      const name = uniqueName(file.name, used);
      const compressed = file.size + 5*Math.max(1,Math.ceil(file.size/65535));
      input += file.size;
      minimum += 76 + 2*name.length + compressed;
      return {file, name, compressed};
    });
    const size = Math.max(minimum, input*factor);
    const extra = size - minimum;
    const padding = extra - extra%5;
    entries[0].compressed += padding;
    return {entries, input, minimum, size, padding, comment:extra%5};
  }

  async function crc32(file, check, tick) {
    let c = 0xffffffff;
    for (let i=0; i<file.size; i+=1048576) {
      check();
      const bytes = new Uint8Array(await file.slice(i,i+1048576).arrayBuffer());
      for (let j=0; j<bytes.length; j++) c = (c>>>8) ^ table[(c^bytes[j])&255];
      tick(bytes.length);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function storedBlock(n, final) {
    const h = header(5);
    h.setUint8(0, final ? 1 : 0);
    u16(h,1,n);
    u16(h,3,65535-n);
    return h;
  }

  // BFINAL=0, BTYPE=00, byte alignment, LEN=0, NLEN=0xffff.
  // Reuse a single Blob across the requested padding to bound allocation.
  function pad(parts, bytes) {
    if (!bytes) return;
    const block = new Uint8Array(Math.min(5*200000,bytes));
    for (let i=3;i<block.length;i+=5) block[i]=block[i+1]=255;
    const unit = new Blob([block]);
    while (bytes >= unit.size) { parts.push(unit); bytes -= unit.size; }
    if (bytes) parts.push(unit.slice(0,bytes));
  }

  async function build(files, factor, onProgress=()=>{}, signal) {
    const p = plan(files, factor);
    if (p.size>limit) throw Error('预计超过 256 MiB，请降低倍率或减少文件。');
    const check = () => {
      if (signal?.aborted) throw new DOMException('已取消','AbortError');
    };
    const parts = [], directory = [];
    let offset = 0, dirSize = 0, read = 0;
    for (const {file,name,compressed} of p.entries) {
      check();
      const crc = await crc32(file, check, n => onProgress((read+=n)/p.input));
      check();
      const d = new Date(file.lastModified ?? Date.now());
      const common = header(26);
      u16(common,0,20);
      u16(common,2,0x0800); // UTF-8
      u16(common,4,8);      // DEFLATE
      u16(common,6,d.getHours()<<11 | d.getMinutes()<<5 | d.getSeconds()>>1);
      u16(common,8,(Math.max(1980,Math.min(2107,d.getFullYear()))-1980)<<9 |
                   (d.getMonth()+1)<<5 | d.getDate());
      u32(common,10,crc);
      u32(common,14,compressed);
      u32(common,18,file.size);
      u16(common,22,name.length);
      const local = header(4);
      u32(local,0,0x04034b50);
      parts.push(local,common,name);
      if (offset===0) pad(parts,p.padding);
      // Each stored block is at most 65535 bytes. Empty files need a final block too.
      for (let i=0; ; i+=65535) {
        const n = Math.min(file.size-i,65535);
        const last = i+n===file.size;
        parts.push(storedBlock(n,last),file.slice(i,i+n));
        if (last) break;
      }
      const head = header(6), tail = header(14);
      u32(head,0,0x02014b50);
      u16(head,4,20);
      u32(tail,10,offset);
      directory.push(head,common,tail,name);
      dirSize += 46+name.length;
      offset += 30+name.length+compressed;
    }
    const end = header(22);
    u32(end,0,0x06054b50);
    u16(end,8,p.entries.length);
    u16(end,10,p.entries.length);
    u32(end,12,dirSize);
    u32(end,16,offset);
    u16(end,20,p.comment);
    const blob = new Blob([...parts,...directory,end,'Puff'.slice(0,p.comment)],{type:'application/zip'});
    if (blob.size!==p.size) throw Error('大小校验失败，请重试。');
    onProgress(1);
    return blob;
  }

  const api = Object.freeze({plan,build,limit,maxFiles});
  if (typeof module!=='undefined' && module.exports) module.exports=api;
  else globalThis.PuffZip=api;
})();
