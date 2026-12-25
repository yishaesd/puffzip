"""Build with Linux x86-64 GCC and GNU binutils (i386pep). No downloads."""
import base64,re,subprocess as sp,struct,tempfile,sys
from pathlib import Path
here=Path(__file__).resolve().parent
dist=here.parent/'dist'
out=Path(sys.argv[1] if len(sys.argv)>1 else 'PuffZip-Setup-x64.exe').resolve()
def read(name):
    return (dist/name).read_text(encoding='utf8')
def pack(fmt,*args):
    return struct.pack('<'+fmt,*args)
def inline():
    s=read('index.html')
    s=re.sub(r'<link rel="(manifest|apple-touch-icon)".*?>','',s)
    s=s.replace('href="icon.svg"','href="data:image/png;base64,'+base64.b64encode((dist/'icon-180.png').read_bytes()).decode()+'"')
    s=s.replace('<link rel="stylesheet" href="style.css">','<style>'+read('style.css')+'</style>')
    s=re.sub('<script defer.*?</script>','',s)
    s=re.sub('<a download href="PuffZip.zip">.*?</a>','',s)
    s=s.replace('</body>','<script>'+read('zip.js')+'\n'+read('app.js')+'</script></body>')
    return s.encode('utf8')
manifest=b'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
<assemblyIdentity type="win32" version="1.0.0.0" name="PuffZip.Setup" processorArchitecture="amd64"/>
<description>PuffZip Setup</description>
<trustInfo xmlns="urn:schemas-microsoft-com:asm.v3"><security><requestedPrivileges>
<requestedExecutionLevel level="asInvoker" uiAccess="false"/>
</requestedPrivileges></security></trustInfo>
<compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1"><application>
<supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}"/>
</application></compatibility>
</assembly>'''
png=(dist/'icon-192.png').read_bytes()
entry=pack('BBBBHHI',192,192,0,0,1,32,len(png))
ico=pack('HHH',0,1,1)+entry+pack('I',22)+png
group=pack('HHH',0,1,1)+entry+pack('H',1)
def resources(rva):
    items=[(3,png),(14,group),(24,manifest)]
    def directory(n):
        return pack('IIHHHH',0,0,0,0,0,n)
    buf=bytearray(directory(3))
    for i,(kind,_) in enumerate(items):
        buf+=pack('II',kind,(40+64*i)|0x80000000)
    body=bytearray()
    for i,(_,data) in enumerate(items):
        pos=40+64*i
        buf+=directory(1)+pack('II',1,(pos+24)|0x80000000)
        buf+=directory(1)+pack('II',1033,pos+48)
        buf+=pack('IIII',rva+232+len(body),len(data),0,0)
        body+=data+bytes(-len(data)%4)
    return buf+body
def array(name,data):
    return 'static const unsigned char '+name+'[]={'+','.join(map(str,data))+'};\n'
def run(*args):
    sp.run(args,cwd=tmp,check=True)
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    (root/'payload.h').write_text(array('page',inline())+array('icon',ico))
    run('gcc','-std=gnu11','-m64','-Os','-mabi=ms','-mno-red-zone','-fshort-wchar','-ffreestanding','-fpie','-fno-stack-protector','-fno-asynchronous-unwind-tables','-fno-ident','-fno-merge-constants','-fno-jump-tables','-Wall','-I.', '-c',here/'setup.c','-o','setup.o')
    (root/'res.S').write_text('.section .rsrc,"a"\n.incbin "res.bin"\n')
    rva=0
    for _ in range(2):
        (root/'res.bin').write_bytes(resources(rva))
        run('gcc','-c','res.S','-o','res.o')
        run('ld','-mi386pep','--subsystem','windows:6.1','--dynamicbase','--nxcompat','--no-insert-timestamp','--image-base=0x140000000','-s','-e','start','-o',out,'setup.o','res.o',here/'imports.def')
        info=sp.check_output(['objdump','-h',str(out)]).decode()
        rva=int(re.search(r'\.rsrc\s+\w+\s+(\w+)',info)[1],16)-0x140000000
    binary=out.read_bytes()
    assert resources(rva) in binary and inline() in binary and ico in binary
    assert binary[:2]==b'MZ' and b'PE\0\0\x64\x86' in binary
    print(out,len(binary))
