// Run using Node.js 20+ and Python 3, no external packages.
const {build,plan,limit}=require('./dist/zip.js');
const {execFileSync}=require('node:child_process');
const {randomBytes}=require('node:crypto');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'puff-tests-'));
async function test(){
  const cases=[
    [new File([],'空文件.txt')],
    [new File(['x'],'x')],
    [new File([randomBytes(65535)],'照片.jpg'),new File([],'照片.jpg'),new File([randomBytes(65536)],'🎉.bin')],
    [new File([],'空'),new File([randomBytes(1048577)],'data.dat')],
    [new File([randomBytes(1024*1024)],'文件.bin')]
  ];
  for(const files of cases) for(const factor of [2,3,5,10]){
    const planInfo=plan(files,factor);
    const zip=await build(files,factor);
    assert(zip.size>planInfo.input);
    if(planInfo.input>1000)assert.equal(zip.size,planInfo.input*factor);
    fs.writeFileSync(path.join(dir,'test.zip'),new Uint8Array(await zip.arrayBuffer()));
    const names=files.map((f,i)=>i===1&&f.name==='照片.jpg'?'照片 (2).jpg':f.name);
    for(const [i,f] of files.entries()){
      fs.writeFileSync(path.join(dir,String(i)),new Uint8Array(await f.arrayBuffer()));
    }
    execFileSync(process.env.PYTHON||'python3',['-c',`
import sys,json,zipfile
with zipfile.ZipFile('test.zip') as z:
    assert z.namelist()==json.loads(sys.argv[1])
    for i, entry in enumerate(z.infolist()):
        with open(str(i), 'rb') as source:
            assert z.read(entry)==source.read()
`,JSON.stringify(names)],{cwd:dir});
  }
  assert.throws(()=>plan([],2));
  assert.throws(()=>plan(Array(101).fill(cases[0][0]),2));
  await assert.rejects(build([{name:'large',size:limit}],2));
  const cancel=new AbortController();
  cancel.abort();
  await assert.rejects(build(cases[1],2,()=>{},cancel.signal),{name:'AbortError'});
  console.log('OK: 20 round trips, size, names, limits and cancellation.');
}
test().finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
