from playwright.sync_api import sync_playwright
from pathlib import Path
import base64,os
from PIL import Image
pth=Path(os.environ.get('QA_OUT','qa-output'))/'hardware'
pth.mkdir(exist_ok=True,parents=True)
src=Path('public/studio')
def route(r):
 name=r.request.url.replace('http://127.0.0.1:8361/','')
 if name=='':
  return r.fulfill(content_type='text/html',body='<style>body{margin:0}canvas{width:100%;height:100vh;display:block}</style><canvas id="sscene"></canvas>')
 if name=='scene.js':
  return r.fulfill(content_type='application/javascript',path=src/'scene.js')
 if name.endswith('.webp'):
  return r.fulfill(content_type='image/webp',path=src/name)
 return r.abort()
def run(pw,cpu=False):
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']+(['--disable-webgl'] if cpu else []))
 p=b.new_page(viewport={'width':1240,'height':1110},device_scale_factor=1.2,locale='ru-RU')
 p.on('console',lambda msg:print('CONSOLE', msg.type,msg.text[:320]) if msg.type!='log' else None)
 p.on('pageerror',lambda e:print('ERROR',e))
 p.route('**/*',route)
 p.goto('http://127.0.0.1:8361/',wait_until='domcontentloaded')
 p.evaluate("""async ()=>{
 let {default:scene}=await import('./scene.js');
 window.api={frame:0}; window.viewer=scene(sscene,api,()=>{},()=>{},()=>{});
 const get=async s=>{const img=new Image();img.src=s+'.webp';await img.decode();return img};
 window.state={code:'H1181',w:800,h:2700,room:0,wall:3,edge:1,dir:1,open:false};
 window.material={room:await get('rooms/0'),mask:await get('rooms/0mask'),rear:await get('rooms/rear'),tex:await get('wood/detail/H1181'),colors:['#f5f3ed','#e9dfcb','#d7bd99','#d0c6b7','#d6d6d4','#aba39b','#48494c'],material:{st:'ST37'}};
 viewer.set(state,material,'front',true);
 window.photo=([patch,view])=>{
  Object.assign(state,patch);const t=performance.now();viewer.set(state,material,view,true);const elapsed=performance.now()-t;
  return [sscene.toDataURL('image/jpeg',.965),api.metrics,elapsed];
 };
 }""")
 print(p.evaluate('api.renderer'))
 sheet=Image.new('RGB',(3*448,2*402),'#ffffff')
 prefix='cpu-' if cpu else ''
 for i,(side,d) in enumerate([('toward',1),('away',-1)]):
  for e,metal in enumerate(['aluminium','black','champagne']):
   s,m,t=p.evaluate('photo',[{'open':True,'dir':d,'edge':e},'edge'])
   assert m['angle']==d*1.12 and m['rebateWidth']==.0165 and m['rebateDepth']==.01
   out=pth/(prefix+metal+'-'+side+'.jpg')
   out.write_bytes(base64.b64decode(s.split(',')[1]))
   im=Image.open(out).convert('RGB');print(out,im.size,round(t,1),flush=True)
   im.thumbnail((445,399))
   sheet.paste(im,(448*e,402*i))
 sheet.save(pth/(prefix+'sheet.jpg'),quality=94)
 b.close()
with sync_playwright() as pw:
 run(pw)
 run(pw,True)
from PIL import Image,ImageStat
from pathlib import Path
base=pth
probes={'lever':(404,527),'rose':(623,602),'turn':(618,813),'lower rose':(656,909),'edge':(915,519),'plate':(887,500),'latch':(889,670),'screw':(893,324)}
n=0
for cpu in ('','cpu-'):
 for side in ('toward','away'):
  for part,(x,y) in probes.items():
   r=1 if part=='screw' else 4
   for metal in ('aluminium','black','champagne'):
    im=Image.open(base/(cpu+metal+'-'+side+'.jpg'))
    w,h=im.size
    a=round((1488-x if side=='toward' else x)*w/1488)
    b=round(y*h/1332)
    raw=ImageStat.Stat(im.crop((a-r,b-r,a+r+1,b+r+1))).mean
    c=tuple(round(k) for k in raw)
    if metal=='aluminium':ok=min(c)>92 and max(c)-min(c)<18
    elif metal=='champagne':ok=c[0]>92 and c[0]-c[1]>7 and c[1]-c[2]>10
    else:ok=max(c)<85 and max(c)-min(c)<16
    if not ok:print('FAILED',cpu,side,part,metal,c)
    n+=int(ok)
print('Passed',n,'/ 96')
assert n==96
