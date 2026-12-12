"""Regression test for real decoded frames and controls of Secretum PRO.
Requires Python 3.10+, playwright, numpy, ffmpeg and Chromium with H.264 support.
Examples from the project root:
  python qa/test_seek.py --site public
  python qa/test_seek.py --site public --mode no-range --width 390
  python qa/test_seek.py --site public --drop-all-seeks --width 390 --assert-active
  python qa/test_seek.py --site public --url http://127.0.0.1:8080/
Pass --source PATH if the source trim.mp4 and owner.mp4 live elsewhere.
"""
import argparse, base64, functools, os, re, subprocess, threading, time
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from contextlib import contextmanager, nullcontext
import numpy as np
from playwright.sync_api import sync_playwright

SIZE=48
RATE=30
NAMES={
 'trim':['Образцы','Прямое открывание','Стык с полотном','Добор','Наличник','Обратное открывание'],
 'owner':['Обзор','Европритвор','Каркас и МДФ','Отделка','Короб','Монтажный шов','Звукоизоляция','Плинтус и автопорог','Открывание'],
}
TIMES={'trim':[0,12.09,26.2,30.58,39.42,57.33], 'owner':[0,6.95,13.79,34.02,43.03,62.38,77.21,93.16,112.52]}

@contextmanager
def serve(directory, ranges=True):
 allowed_roots=[(directory/folder).resolve() for folder in ('','films','media')]
 class Handler(SimpleHTTPRequestHandler):
  def list_directory(self,path): return self.send_error(404)
  def log_message(self,*a):pass
  def do_HEAD(self): self.respond(False)
  def do_GET(self): self.respond(True)
  def respond(self,body):
   path=Path(self.translate_path(self.path)).resolve()
   if not any(path.is_relative_to(root) for root in allowed_roots):return self.send_error(404)
   if path.suffix!='.mp4': return super().do_GET() if body else super().do_HEAD()
   if not path.is_file():return self.send_error(404)
   length=path.stat().st_size
   match=re.fullmatch(r'bytes=(\d+)-(\d*)',self.headers.get('Range','')) if ranges else None
   start=int(match[1]) if match else 0
   end=min(int(match[2]),length-1) if match and match[2] else length-1
   if not 0<=start<=end<length:return self.send_error(416)
   self.send_response(206 if match else 200)
   if ranges:self.send_header('Accept-Ranges','bytes')
   if match:self.send_header('Content-Range',f'bytes {start}-{end}/{length}')
   self.send_header('Content-Type','video/mp4')
   self.send_header('Content-Length',str(end-start+1))
   self.end_headers()
   if not body:return
   try:
    with path.open('rb') as src:
     src.seek(start)
     while start<=end:
      data=src.read(min(131072,end-start+1))
      if not data:break
      self.wfile.write(data);start+=len(data)
      if not ranges:time.sleep(.013)
   except (ConnectionResetError,BrokenPipeError):pass
 http=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(directory)))
 threading.Thread(target=http.serve_forever,daemon=True).start()
 try:yield f'http://127.0.0.1:{http.server_port}/index.html'
 finally:http.shutdown();http.server_close()

def extract(path):
 cmd=['ffmpeg','-nostdin','-v','error','-threads','3','-i',str(path),'-vf',f'fps={RATE},scale={SIZE}:{SIZE}:flags=area','-an','-f','rawvideo','-pix_fmt','rgb24','-']
 return np.frombuffer(subprocess.check_output(cmd),np.uint8).reshape((-1,SIZE,SIZE,3))
def media_clock(which, full_duration, duration, current_time, target, require_tail=False):
 # A real tail cut runs from its bookmarked frame through the end of the source.
 # Infer the offset independently from its duration. Never simply add the requested
 # time: that would count playback of the original from zero as a valid jump.
 if not duration or not 0 < duration <= full_duration + .4:
  return None,None,False
 difference=full_duration-duration
 offset=min(TIMES[which],key=lambda t:abs(t-difference))
 absolute=offset+current_time
 ok=abs(offset-difference)<.4 and 0<=current_time<=duration and target-.3<absolute<target+1.6
 if require_tail and target>0:
  ok=ok and offset>0 and abs(offset-target)<.3 and current_time<1.6
 return offset,absolute,ok

seek_guard="""(all=>{
 const p=HTMLMediaElement.prototype,d=Object.getOwnPropertyDescriptor(p,'currentTime');
 const seen=new WeakSet();
 window.__blockedVideoSeeks=0;
 Object.defineProperty(p,'currentTime',{...d,set(value){
  if(this instanceof HTMLVideoElement && Number(value)!==0 && (all || !seen.has(this))){
    seen.add(this);window.__blockedVideoSeeks++;return;
  }
  return d.set.call(this,value);
 }});
})(DROP_ALL)"""

# Use a decoded frame after playback, never the poster and never only currentTime.
read_frame="""({size,tail})=>new Promise((resolve,reject)=>{
 const end=performance.now()+8000;
 const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
 const c=canvas.getContext('2d',{alpha:false});c.imageSmoothingQuality='high';
 const v=()=>document.querySelector('#modal video');
 let previous=-1,first=0,source=null,element=null;
 function step(){
   const x=v(),now=performance.now();
   if(now>end){reject(Error('Playback timeout '+JSON.stringify([x?.paused,x?.currentTime,x?.readyState,x?.error?.message])));return}
   if(x!==element||x?.currentSrc!==source){
     element=x;source=x?.currentSrc;previous=-1;first=0;
   }
   // A struggling player may run briefly from zero before installing its fallback.
   // Allow it to swap sources, but reject a full-length movie in forced-cut mode.
   const awaitingCut=tail!==null && !(Math.abs(x?.duration-tail)<.4);
   if(!x||x.paused||x.readyState<2||x.seeking||x.currentTime<previous||awaitingCut){
      previous=-1;first=0;
   } else if(!first){previous=x.currentTime;first=now}
   else if(now-first>315 && x.currentTime-previous>.23){
    c.drawImage(x,0,0,size,size);
    const raw=c.getImageData(0,0,size,size).data;
    const frame=btoa(String.fromCharCode(...raw));
    resolve({frame,time:x.currentTime,duration:x.duration,blocked:window.__blockedVideoSeeks||0,seekable:x.seekable.length?x.seekable.end(0):0,active:document.querySelector('.chapters [aria-current=true]')?.innerText});return
   }
   requestAnimationFrame(step);
 }
 step();
})"""
def run(browser,location,width,refs,tag,options):
 mobile=width<=768
 page=browser.new_page(viewport={'width':width,'height':844 if mobile else 900},locale='ru-RU',has_touch=mobile,is_mobile=mobile,reduced_motion='reduce')
 parent=page
 errors=[];n=0
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_default_timeout(10000)
 if options.drop_first_seek or options.drop_all_seeks:
  page.add_init_script(seek_guard.replace('DROP_ALL',str(options.drop_all_seeks).lower()))
 if options.block_blob:
  page.add_init_script("""(() => {
    const make=URL.createObjectURL.bind(URL);
    URL.createObjectURL=file=>file.type==='video/mp4'?'blob:null/broken':make(file);
  })()""")
 page.goto(location,wait_until='domcontentloaded',timeout=30000)
 if options.preview:
  page.locator('.phone-preview').click()
  page.wait_for_function("document.querySelector('#device-frame iframe')?.contentDocument?.querySelector('#inside-menu button')")
  page=page.locator('#device-frame iframe').element_handle().content_frame()
 def press(node):
  node.tap() if mobile else node.click()
 def sample(which,target,desc,active=None):
  nonlocal n
  n+=1
  full_duration=len(refs[which])/RATE
  tail=full_duration-target if options.drop_all_seeks and target>0 else None
  data=page.evaluate(read_frame,{'size':SIZE,'tail':tail})
  pix=np.frombuffer(base64.b64decode(data.pop('frame')),np.uint8).reshape(SIZE,SIZE,4)[:,:,:3].astype(np.int16)
  source=refs[which]
  start=max(0,round(RATE*(target-.15)));stop=min(len(source),round(RATE*(target+1.55)))
  delta=np.abs(source[start:stop]-pix[None]).mean(axis=(1,2,3))
  closest=(start+int(delta.argmin()))/RATE;err=delta.min()
  zero=np.abs(source[:RATE*2]-pix[None]).mean(axis=(1,2,3)).min()
  ok=err<10 and (target<2 or err+1.5<zero)
  offset,absolute,on_time=media_clock(which,full_duration,data['duration'],data['time'],target,options.drop_all_seeks)
  ok=ok and on_time
  note=f"{tag} {width} {which} {desc}: target={target:.2f} time={data['time']:.2f}, offset={offset}, absolute={absolute}, blocked={data['blocked']}, nearest={closest:.2f} RGB_MAE={err:.1f}, MAE_start={zero:.1f} seekEnd={data['seekable']:.2f}"
  if options.assert_active and active and active not in (data['active'] or ''):
   ok=False
   note+=f" expected highlight {active} got {data['active']}"
  print(('OK ' if ok else 'FAIL ')+note,flush=True)
  if not ok:errors.append(note)
 def close():
  el=page.locator('#modal video').element_handle()
  press(page.locator('#modal [data-close]'))
  page.wait_for_function("v=>v.paused&&!v.isConnected",arg=el)
  assert page.locator('#modal video').count()==0
 def chapter(which,idx):
  el=page.locator('.chapters button').nth(idx)
  label=NAMES[which][idx]
  assert label in el.inner_text(),el.inner_text()
  t=float(el.get_attribute('data-time') or TIMES[which][idx])
  assert abs(t-TIMES[which][idx])<=2,(which,label,t)
  if idx%2==0:page.locator('#modal video').evaluate('v=>v.pause()')
  press(el);sample(which,t,label,label)
 def opening(i):
  el=page.locator('#inside-view .actions button[data-film=trim]').filter(has_text=NAMES['trim'][i])
  t=float(el.get_attribute('data-time') or TIMES['trim'][i])
  assert abs(t-TIMES['trim'][i])<3
  press(el);sample('trim',t,'external '+NAMES['trim'][i],NAMES['trim'][i])
 press(page.locator('#inside-menu [data-value=trim]'))
 opening(5)
 for j in [1,5,0,4,2,3,1]:chapter('trim',j)
 close()
 opening(1);close()
 press(page.locator('#inside-view .actions button').filter(has_text='Смотреть с начала'))
 sample('trim',0,'from start')
 # Last intent should win even when several bookmarks are selected in a burst.
 page.locator('.chapters button').evaluate_all("bs=>[2,5,0,3,1,5].forEach(i=>bs[i].click())")
 sample('trim',TIMES['trim'][5],'rapid')
 close()
 opening(5);close()
 finish=page.locator('#finish-clip')
 t=float(finish.get_attribute('data-time') or TIMES['owner'][3])
 assert abs(t-TIMES['owner'][3])<.3
 press(finish);sample('owner',t,'external finishes',NAMES['owner'][3])
 for i in [8,2,5,1,6,0,4,7,3]:chapter('owner',i)
 close()
 parent.close()
 print(tag,width,'checks',n,'errors',len(errors),flush=True)
 return errors

if __name__=='__main__':
 parser=argparse.ArgumentParser(description=__doc__)
 parser.add_argument('--site',type=Path,default=Path('public'))
 parser.add_argument('--url')
 parser.add_argument('--source',type=Path)
 parser.add_argument('--mode',choices=('range','no-range'),default='range')
 parser.add_argument('--width',type=int,nargs='+',default=[390,1440])
 parser.add_argument('--assert-active',action='store_true',help='Also require the selected chapter to be highlighted')
 seek_group=parser.add_mutually_exclusive_group()
 seek_group.add_argument('--drop-first-seek',action='store_true',help='Silently ignore the first nonzero currentTime assignment per video')
 seek_group.add_argument('--drop-all-seeks',action='store_true',help='Ignore every nonzero video.currentTime assignment and require a physical cut at every nonzero chapter')
 parser.add_argument('--block-blob',action='store_true',help='Simulate unavailable Blob video URLs in an offline preview')
 parser.add_argument('--preview',action='store_true',help='Exercise the embedded 390px mobile preview, use with --width 1440')
 parser.add_argument('--browser',default=os.getenv('CHROMIUM') or None,help='Path to Chromium with H.264 (default: CHROMIUM or Playwright Chromium)')
 args=parser.parse_args()
 if args.url and args.mode=='no-range':parser.error('--mode no-range only applies to the local test server')
 refs={k:extract((args.source or args.site/'films')/(k+'.mp4')) for k in TIMES}
 errors=[]
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=args.browser,args=['--disable-gpu'])
  with (nullcontext(args.url) if args.url else serve(args.site,args.mode=='range')) as url:
   for width in args.width:
    errors+=run(browser,url,width,refs,('external' if args.url else args.mode),args)
  browser.close()
 if errors:print('FIRST ERROR',errors[0]);raise SystemExit(1)
