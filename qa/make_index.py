"""Generate lossless chapter restart data without duplicating movie samples."""
from pathlib import Path
import base64,zlib,json,subprocess,re,sys,tempfile
def packets(path):
    r=subprocess.check_output(['ffprobe','-v','error','-show_packets','-show_entries','packet=pos,size','-of','json',str(path)])
    return sorted((int(p['pos']),int(p['size'])) for p in json.loads(r)['packets'])
def index(path,chapters):
    src=path.read_bytes()
    loc={src[x:x+length]:x for x,length in packets(path)}
    cuts={}
    with tempfile.TemporaryDirectory() as tmp:
        for t,label in chapters[1:]:
            out=Path(tmp)/'cut.mp4'
            subprocess.run(['ffmpeg','-nostdin','-loglevel','error','-y','-ss',str(t),'-i',str(path),'-c','copy','-movflags','+faststart',str(out)],check=True)
            data=out.read_bytes()
            parts=[];pos=0
            for x,length in packets(out):
                if x>pos:parts.append(base64.b64encode(data[pos:x]).decode())
                assert x>=pos
                y=loc[data[x:x+length]]
                if parts and isinstance(parts[-1],list) and parts[-1][1]==y:parts[-1][1]+=length
                else:parts.append([y,y+length])
                pos=x+length
            if len(data)>pos:parts.append(base64.b64encode(data[pos:]).decode())
            assert b''.join(base64.b64decode(r) if isinstance(r,str) else src[r[0]:r[1]] for r in parts)==data
            cuts[str(t)]=parts
            print(path,t,label,len(parts),flush=True)
    return dict(size=len(src),cuts=cuts)
if __name__=='__main__':
    site=Path(sys.argv[1]) if len(sys.argv)>1 else Path('pro')
    s=(site/'index.html').read_text()
    a=json.loads(re.search('<script id="assets" type="application/json">(.*?)</script>',s,re.S)[1])
    for k in ('owner','trim'):
        for d in [site/'films']+[Path(x) for x in sys.argv[2:]]:
            obj=index(d/(k+'.mp4'),a['films'][k]['chapters'])
            raw=json.dumps(obj,separators=(',',':')).encode()
            (d/(k+'.jump.json')).write_bytes(raw)
            print(len(raw),len(zlib.compress(raw)),flush=True)
