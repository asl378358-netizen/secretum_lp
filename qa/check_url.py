"""Read-only, same-build checks for the Railway domain or local Caddy."""
import os, json, hashlib, sys, re
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.parse import urlparse
from urllib.error import HTTPError

site = Path(__file__).resolve().parents[1] / 'public'
base = os.environ.get('PRO_URL', '').rstrip('/')
host = urlparse(base)
if not host.netloc or host.path or host.query or host.fragment:
    sys.exit('Set PRO_URL to the LP2 origin')
if host.hostname not in ['localhost','127.0.0.1']:
    assert host.scheme=='https' and host.hostname!='secretum-lp1-demo.up.railway.app'

def get(path, headers=None, status=200):
    req=Request(base+'/'+path,headers={'Accept-Encoding':'identity',**(headers or {})})
    with urlopen(req, timeout=40) as response:
        assert response.status==status and urlparse(response.url).netloc==host.netloc, path
        h=response.headers
        assert 'noindex' in h.get('X-Robots-Tag','').lower(),path
        return h,response.read()

assert get('healthz')[1].strip()==b'ok'
for path,kind in [('', 'text/html'), ('model.html','text/html'), ('studio/ui.css','text/css'),
                  ('studio/ui.js','javascript'), ('studio/scene.js','javascript'),
                  ('studio/wood/catalog.json','application/json'),('studio/wood/H1180.webp','image/webp'),
                  ('studio/wood/detail/H1181.webp','image/webp'), ('studio/rooms/0mask.webp','image/webp'),
                  ('studio/wood/H1386.webp','image/webp'), ('studio/rooms/3.webp','image/webp'),
                  ('studio/rooms/3mask.webp','image/webp'),
                  *[(f'studio/rooms/thumb/{key}.webp','image/webp') for key in ('0','1','2','3','3mask')]]:
    h,body=get(path)
    assert kind in h.get_content_type(),(path,h)
    assert body==(site/(path or 'index.html')).read_bytes(),path
for name in ['trim','owner']:
    path=f'films/{name}.mp4'
    h,body=get(path,{'Range':'bytes=0-1023','Accept-Encoding':'gzip, zstd'},206)
    assert h.get_content_type()=='video/mp4' and h.get('Content-Encoding','identity')=='identity'
    assert h.get('Content-Range')==f'bytes 0-1023/{(site/path).stat().st_size}'
    with (site/path).open('rb') as f:
        assert len(body)==1024 and body==f.read(1024)
    path=f'films/{name}.jump.json'
    h,body=get(path)
    assert h.get_content_type()=='application/json' and body==(site/path).read_bytes()
    print(name,'206, 1024 bytes,',len(json.loads(body)['cuts']),'indexed cuts')
for rel in ['Dockerfile','CODEX.md','SHA256SUMS','qa/test_seek.py','tools/original/index.json','films/missing.mp4','studio/wood/missing.webp']:
    try:
        get(rel)
    except HTTPError as e:
        if e.code!=404:
            raise
    else:
        raise AssertionError(rel+' must be 404')
print('OK',base,'health, build, noindex, MIME, MP4 byte ranges, chapter data and public boundary')
