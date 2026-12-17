from verify_seo import local as check_seo
check_seo()
from pathlib import Path
import hashlib,json,re,sys
root=Path('public')
def sha(f):return hashlib.sha256(f.read_bytes()).hexdigest()
files=[f for f in root.rglob('*') if f.is_file()]
refresh=sys.argv[1:]==['--refresh']
# The form loader imports the reminder, so refresh its digest before the page.
for name in ['lead-forms.js','index.html']:
 f=root/name
 original=f.read_bytes().decode('utf8')
 def version(m):
  path=m[1].lstrip('/')
  assert '..' not in Path(path).parts
  return m[1]+'?v='+sha(root/path)[:16]
 current=re.sub(r'''(?<=["'])([./a-zA-Z0-9_-]+\.(?:js|css))(?:\?v=[0-9a-f]+)?(?=["'])''',version,original)
 if refresh and original!=current:f.write_bytes(current.encode('utf8'))
 else:assert original==current,'Run python3 -B verify_release.py --refresh'
manifest=''.join(f'{sha(f)}  {f.as_posix()}\n' for f in sorted(files,key=lambda k:k.as_posix()))
if refresh:Path('SHA256SUMS').write_bytes(manifest.encode('utf8'))
assert Path('SHA256SUMS').read_text('utf8')==manifest
assert len(list((root/'films').glob('*.mp4')))==18
assert len(list((root/'docs').glob('*.pdf')))==3
assert len(list((root/'docs').rglob('*.png')))==8
assert (root/'films/owner.jump.json').exists() and (root/'films/trim.jump.json').exists()
s=(root/'index.html').read_text('utf8')
assert 'https://build.secretum.top/' in s and 'noindex' not in s and s.count('<section ')==8
for f in files:
 assert f.name not in {'desktop.html','390.html','Secretum_Terms_v4.pdf','Secretum_PRO_v4.pdf'}
 if f.suffix in {'.js','.html'}:assert 'SecretumPreview' not in f.read_text('utf8')
docs=json.loads((root/'legal/editions.json').read_text('utf8'))['files']
for name in 'consent privacy seller analytics help access'.split():assert docs[name]['sha256']==sha(root/'legal'/(name+'.html'))
print('Build release OK',len(files))
