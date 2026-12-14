"""Visual checks for the 77 finishes. Run from the repository root."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import os,json
addr=os.getenv('PRO_URL','http://127.0.0.1:8080').rstrip('/')+'/'
def browser(pw):
 return pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,headless=True,args=['--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
from PIL import Image,ImageDraw,ImageFont
from io import BytesIO
import base64,hashlib,math,re
import numpy as np
from itertools import product
out=Path(os.environ.get('QA_OUT','qa-output'))/'palette';out.mkdir(exist_ok=True,parents=True)
try:font=ImageFont.truetype(os.getenv('QA_FONT','DejaVuSans.ttf'),14)
except OSError:font=ImageFont.load_default()
def sheet(ims,name,cols):
 w,h=ims[0][1].size
 page=Image.new('RGB',(cols*(w+6)+6,math.ceil(len(ims)/cols)*(h+31)+6),'#f8f8f6')
 draw=ImageDraw.Draw(page)
 for i,(label,img) in enumerate(ims):
  x=6+i%cols*(w+6);y=6+i//cols*(h+31)
  page.paste(img,(x,y));draw.text((x+1,y+h+4),label,fill='#131313',font=font)
 page.save(out/(name+'.jpg'),quality=92,optimize=True)
def main(pw):
 b=browser(pw);ctx=b.new_context(viewport={'width':1260,'height':786},reduced_motion='reduce')
 # Detail views draw the background first and the door in a second pass.
 # Capture after both draws, before the non-preserved GL buffer is released.
 ctx.add_init_script("""for (const C of [WebGLRenderingContext,WebGL2RenderingContext]){
 let original=C.prototype.drawArrays;
 C.prototype.drawArrays=function(...args){
  original.apply(this,args);if(this.canvas.id==='sscene'&&window.capture){
   window.capture=false;
   queueMicrotask(()=>{window.png=this.canvas.toDataURL('image/png')});
  }
 }
 }""")
 p=ctx.new_page()
 errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 p.goto(addr+'#egger',wait_until='domcontentloaded')
 p.wait_for_selector('#studio[data-ready=true]')
 def get(sel,dimensions=None):
  r=p.evaluate("""async ([sels,dimensions])=>{
 const q=x=>document.querySelector(x);
 window.png=null;window.capture=true;
 if(dimensions){
 for(const [i,x] of ['#swidth','#sheight'].entries()){
  const m=q(x);m.value=dimensions[i];window.capture=i===1;m.dispatchEvent(new Event('change'));
 }}
 else for(let j=0;j<sels.length;j++){window.capture=j===sels.length-1;q(sels[j]).click()}
 for(let i=0;i<200;i++){
  if(!q('#sadd').disabled&&window.png&&studio.metrics.close%1===0)break;
  await new Promise(resolve=>setTimeout(resolve,16))
 }
 return [window.png,{...studio.state,...studio.metrics,shown:studio.shown,title:q('#sname').textContent,caption:q('#scode').textContent}]
 }""",[sel,dimensions])
  assert r[0],(sel,dimensions,r[1]);return Image.open(BytesIO(base64.b64decode(r[0].split(',')[1]))).convert('RGB'),r[1]
 def stage(sel):
  p.evaluate('s=>document.querySelector(s).click()',sel)
 def choice(k,v):
  return f'[data-{k}="{v}"]'
 def save(name,data):
  (out/(name+'.json')).write_text(json.dumps(data,ensure_ascii=False,indent=2))
 manifest=json.load(open('public/studio/wood/catalog.json',encoding='utf-8'))
 raw=json.loads(Path('tools/original/index.json').read_text(encoding='utf-8'))
 mat=[(e['code'],e['st'],e['url'],e['name']) for e in raw]
 assert mat==[(e['code'],e['st'],e['url'],e['name']) for e in manifest]
 assert len(mat)==len(set((m[0],m[1]) for m in mat))==77
 thumbs=p.evaluate("async ()=>Promise.all(Array.from(document.querySelectorAll('#slist img')).map(async m=>{await m.decode();return [m.alt,m.naturalWidth,m.naturalHeight]}))")
 assert all(a==[e[3],96,96] for a,e in zip(thumbs,mat)) and len(thumbs)==77
 print('thumbs',len(thumbs),flush=True)
 woods=[];records=[];hashes=set()
 for j,(code,st,url,name) in enumerate(mat):
  im,m=get([choice('code',code)])
  assert m['shown']==m['code']==code and m['title']==name and code+' '+st in m['caption']
  cx=im.width//2;f=im.height/4.32
  patch=im.crop((cx-int(f*.39),int(im.height/2-f),cx+int(f*.39),int(im.height/2+f*1.63)))
  key=hashlib.sha256(patch.tobytes()).hexdigest()
  assert key not in hashes,(j,code)
  hashes.add(key);m['renderHash']=key;records.append(m)
  sample=im.crop((cx-int(f*.49),int(im.height/2-1.11*f),cx+int(f*.49),int(im.height/2+1.74*f))).resize((139,404),Image.Resampling.LANCZOS)
  woods.append((code+' '+st,sample))
  if j%10==0:print(j,code,flush=True)
 sheet(woods,'doors',11);save('wood',records)
 stage('[data-code=H1180]');p.wait_for_function('studio.shown==="H1180"')
 stage('[data-tab=door]');dims=[];records=[];surface=[]
 for w,h in product([600,700,800,900,1000],[2200,2400,2700,2900,3200]):
  im,m=get([], [w,h]);cx=im.width//2;f=im.height/4.32
  assert abs(m['clearance']-3.392+h/1000)<1e-6 and m['width']*1000==w and m['height']*1000==h
  dim=im.crop((cx-round(.73*f),0,cx+round(.73*f),im.height)).resize((175,518),Image.Resampling.LANCZOS)
  dims.append((f'{w} × {h} мм',dim));records.append(m)
  if w==800:
   surface.append(np.asarray(im)[im.height//2:round(im.height*.84),cx-33:cx+33].astype(float))
 maxdist=max(np.mean(abs(a-surface[0])) for a in surface)
 print('25 sizes, fixed crop MAE',maxdist,flush=True);assert maxdist<2
 sheet(dims,'sizes',5);save('sizes',dict(params=records,error=maxdist))
 get([], [900,2900]);stage('[data-tab=room]');get([choice('room',0)]);walls=[]
 for i in range(12):
  im,m=get([choice('wall',i)]);assert m['wall']==i
  label=p.locator(choice('wall',i)).inner_text()
  walls.append((label,im.resize((450,380),Image.Resampling.LANCZOS)))
 sheet(walls,'walls',3);get([choice('wall',3)])
 previews=[];records=[]
 for i in range(4):
  im,m=get([choice('room',i)]);assert m['room']==i
  for d,t in [(1,'на себя'),(-1,'от себя')]:
   for k in [0,1]:
    im,m=get([choice('dir',d)]+(['#stoggle'] if k!=p.evaluate('Number(studio.state.open)') else []))
    assert abs(m['angle']-1.12*d*k)<.001 and m['dir']==d and m['open']==bool(k)
    title=['Минимализм','Лофт','Хай-тек','Единый декор'][i]+' · '+t+' · '+('открыта' if k else 'закрыта')
    previews.append((title,im.resize((445,375),Image.Resampling.LANCZOS)));records.append(m)
 sheet(previews,'spaces',4);save('openings',records)
 print('16 states',flush=True)
 get([choice('room',0)]);get([choice('dir',1)]);get([choice('camera','edge')])
 ed=[]
 for d in [1,-1]:
  get([choice('dir',d)])
  metals=set()
  for i,name in enumerate(['Алюминий','Чёрный','Шампань']):
   im,m=get([choice('edge',i)]);assert m['edge']==i and m['close']==1
   metals.add(hashlib.sha256(im.tobytes()).digest())
   ed.append((name+(' · на себя' if d==1 else ' · от себя'),im.resize((445,375),Image.Resampling.LANCZOS)))
  assert len(metals)==3, ('identical hardware renders',d)
 sheet(ed,'edge',3);get([choice('camera','front')]);get(['#stoggle'])
 ex=[]
 for code,w in [('H3195',0),('H1199',6),('H3195',6),('H1199',0)]:
  get([choice('wall',w)]);im,m=get([choice('code',code)])
  ex.append((code+' · '+p.locator(choice('wall',w)).inner_text(),im.resize((480,405),Image.Resampling.LANCZOS)))
 sheet(ex,'extremes',2)
 save('result',dict(wood=len(woods),unique=len(hashes),thumbs=len(thumbs),dimensions=len(dims),mean_diff=maxdist,walls=len(walls),edges=len(ed),spaces=len(previews),extreme=len(ex)))
 assert not errors,errors;print('OK',flush=True);b.close()
with sync_playwright() as pw:main(pw)
