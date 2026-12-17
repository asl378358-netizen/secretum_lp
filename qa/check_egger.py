"""End-to-end EGGER checks. Run with an HTTP(S) URL. See README.md."""
import asyncio, json, os, re, statistics, sys, time, traceback, contextlib, hashlib
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright

OUT=Path(os.environ.get("QA_OUT","qa-output"))
OUT.mkdir(exist_ok=True,parents=True)
BASE=os.environ.get('PRO_URL','http://127.0.0.1:8080').rstrip('/')+'/'
CHROME=os.getenv('CHROMIUM') or None
fail=[]
SIZES={360:800,390:844,768:1024,1440:900}
READY='#studio[open][data-ready=true]'

OPEN='#try-egger'
WOOD='[data-tab=wood]'
DOOR='[data-tab=door]'
ROOM='[data-tab=room]'
TOGGLE='#stoggle'
EDGE='[data-camera=edge]'
FRONT='[data-camera=front]'
ANGLE='[data-camera=angle]'
CLOSE='#sclose'
ADD='#sadd'
def write(name,obj):
    if obj.get('ok') is False:fail.append(name)
    (OUT/f'{name}.json').write_text(json.dumps(obj,ensure_ascii=False,indent=2),encoding='utf-8')
def code(c):
    return '[data-code="'+c+'"]'
def data(name,value):
    return f'[data-{name}="{value}"]'
async def getstate(page):
    return await page.evaluate('()=>({...window.studio.state,shown:window.studio.shown, frame:window.studio.frame,metrics:window.studio.metrics})')
async def wait(page, **expected):
    await page.wait_for_function("""values=>Object.entries(values).every(([k,v])=>String(k==='shown'?window.studio.shown:window.studio.state[k])===String(v)) && !document.querySelector('#sadd').disabled""",arg=expected,timeout=14000)
async def settled(page,d=0,detail=None):
    await page.wait_for_function('''([d,detail])=>{
      let m=window.studio.metrics;
      return !document.querySelector('#sadd').disabled && m && Math.abs(m.angle-1.12*d)<.0001 && (detail===null || Math.abs(m.close-detail)<.0001);
    }''',arg=[d,detail],timeout=8000)
async def click(page,*selectors):
    for selector in selectors:
        await page.locator(selector).first.click(timeout=5500)
async def shot(page,name):
    await page.screenshot(path=str(OUT/(name+'.jpg')),type='jpeg',quality=84,timeout=7000)
async def ready(page):
    await page.locator(READY).wait_for(timeout=36000)
    await page.locator('#sload').wait_for(state='hidden',timeout=2000)
    await page.locator('#sadd:enabled').wait_for(timeout=3000)
async def openpro(page,source=BASE):
    res=await page.goto(source,wait_until='domcontentloaded',timeout=30000)
    assert res.ok
    await page.locator(OPEN).wait_for(timeout=6000)
    if not await page.locator('#studio[open]').count() and await page.locator('[data-no]').is_visible():
        await page.locator('[data-no]').click()
async def entry(page):
    await openpro(page,BASE+'#egger-studio')
    await page.locator(OPEN).scroll_into_view_if_needed()
async def prepare(browser,width,err):
    touch=width<768
    opts=dict(viewport={'width':width,'height':SIZES[width]},device_scale_factor=2 if touch else 1,has_touch=touch,
              locale='ru-RU',is_mobile=touch and browser.browser_type.name!='firefox')
    ctx=await browser.new_context(**opts)
    page=await ctx.new_page()
    page.on('pageerror',lambda e:err.append(str(e)))
    page.on('response',lambda r:err.append(str(r.status)+' '+str(r.url[:200])) if r.status>=400 else None)
    page.set_default_timeout(10000)
    return ctx,page
async def network(page, Mbps=50,latency=40):
    cdp=await page.context.new_cdp_session(page)
    reqs={}
    await cdp.send('Network.enable')
    def send(e):
        path=urlparse(e['request']['url']).path
        if e['request']['url'].startswith('http'):
            reqs[e['requestId']]={'path':path,'ts':e['timestamp'],'bytes':0}
    def recv(e):
        r=reqs.get(e['requestId'])
        if r is not None:r.update(bytes=int(e['encodedDataLength']),end=e['timestamp'])
    cdp.on('Network.requestWillBeSent',send)
    cdp.on('Network.loadingFinished',recv)
    await cdp.send('Network.emulateNetworkConditions',dict(offline=False,latency=latency,downloadThroughput=Mbps*1000000//8,uploadThroughput=2_500_000))
    return cdp,reqs
TRACE=r"""()=>{
  window.__events=[];window.__readyTime=null;
  const ev=window.__events, q=s=>document.querySelector(s), el=q('#studio');
  let first=0,done=false;
  const observe=()=>{
   if(!first||done||!el.open)return;
   let a=q('#sload'), r=a.getBoundingClientRect(), ready=el.dataset.ready==='true' && !q('#sadd').disabled;
   let record={
     ms:+(performance.now()-first).toFixed(1),visible:!!(r.width&&r.height&&getComputedStyle(a).visibility!=='hidden'),
     text:a.innerText.trim().replace(/\s+/g,' ').slice(0,148), progress:a.querySelector('progress')?.value??a.querySelector('[aria-valuenow]')?.getAttribute('aria-valuenow')??a.querySelector('[style*=width]')?.style.width,ready
   };
   let prior=ev[ev.length-1];
   if(!prior||prior.text!==record.text||prior.visible!==record.visible||prior.progress!==record.progress||prior.ready!==ready)ev.push(record);
   if(ready&&!record.visible) { done=true; window.__readyTime=performance.now(); watcher.disconnect(); }
  };
  let watcher=new MutationObserver(observe);
  watcher.observe(el,{attributes:true,childList:true,subtree:true,characterData:true});
  q('#try-egger').addEventListener('click',()=>{window.__clicked=first=performance.now();requestAnimationFrame(observe)},{once:true,capture:true});
}"""
async def startup(browser,width,run,mbps=50,rtt=40):
    err=[]; ctx,page=await prepare(browser,width,err)
    try:
        cdp,reqs=await network(page,mbps,rtt)
        await entry(page)
        await page.wait_for_load_state('networkidle')
        pre=list(reqs.values()); preids=set(reqs)
        await page.evaluate('performance.setResourceTimingBufferSize(800)')
        await page.evaluate(TRACE)
        await click(page,OPEN)
        await ready(page)
        await page.wait_for_function("()=>Number.isFinite(window.__readyTime)")
        timing=await page.evaluate("""()=>({starts:window.__events,ready_ms:+(window.__readyTime-window.__clicked).toFixed(1),renderer:[...document.querySelectorAll('#studio canvas')].map(e=>[e.width,e.height]),pixelRatio:devicePixelRatio,ua:navigator.userAgent})""")
        await page.wait_for_timeout(800)
        test=[r for rid,r in list(reqs.items()) if rid not in preids and '/studio/' in r['path']]
        bg=[r['path'] for r in test if ('/detail/' in r['path'] or re.search('/wood/H(?!1386)',r['path']) or re.search('/rooms/[012]',r['path']))]
        timings=await page.evaluate("""()=>performance.getEntriesByType('resource').filter(x=>x.name.includes('/studio/')&&x.startTime>=window.__clicked).map(x=>[new URL(x.name).pathname,x.responseEnd<=window.__readyTime])""")
        paths={x[0] for x in timings if x[1]}
        timing.update(cdp_complete_before_ready_B=sum(r['bytes'] for r in test if r['path'] in paths),completed_files=len(paths),width=width,run=run,main_B=sum(r['bytes'] for r in pre if '/studio/' not in r['path']),studio_B=sum(r['bytes'] for r in test),
                      eager=[r['path'] for r in pre if '/studio/' in r['path']],shell_B=sum(r['bytes'] for r in pre if '/studio/' in r['path']),unrequested=bg,
                      files=[(r['path'],r['bytes']) for r in test],errors=err,Mbps=mbps,latency_ms=rtt)
        if run==1:
            before=len(reqs)
            await click(page,CLOSE)
            await page.locator('#studio').wait_for(state='hidden')
            await page.evaluate(TRACE)
            await click(page,OPEN)
            await ready(page)
            await page.wait_for_timeout(100)
            timing.update(warm=await page.evaluate("()=>[window.__events,window.__readyTime-window.__clicked]"),
                          warm_studio_bytes=sum(r['bytes'] for r in list(reqs.values())[before:] if '/studio/' in r['path']))
        write(f'load-{width}-{run}',timing)
        print('load',width,run,timing['ready_ms'],timing['studio_B'],timing['main_B'],timing['errors'],len(timing['starts']),flush=True)
        assert not err and not bg and 0<timing['studio_B']<10_000_000, timing
        assert not any(re.search(r'/studio/(?:rooms/|scene\.js|wood/|wall/\d)',x) for x in timing['eager'])
        return timing
    except Exception:
        await shot(page,'load-error')
        raise
    finally:
        await ctx.close()

async def switches(page):
    await click(page,WOOD)
    await page.fill('#ssearch','Галифакс')
    for test in ['H1181','H1180']:
        await click(page,code(test))
        await wait(page,shown=test)
    await page.wait_for_timeout(240)
    t=await page.evaluate("""async()=>{
      const raf=()=>new Promise(requestAnimationFrame),times=[];
      for(let n=0;n<20;n++){
        const c=n%2?'H1180':'H1181';
        const first=window.studio.frame;
        const el=document.querySelector('[data-code="'+c+'"]');
        await raf(); await new Promise(resolve=>setTimeout(resolve,20+(n*7)%17));
        const start=performance.now();
        el.click();
        do {
          await raf();
          if(performance.now()-start>3000)throw Error('Missing draw, '+c+' '+JSON.stringify([window.studio.frame,first,window.studio.shown]));
        } while (window.studio.frame===first||window.studio.shown!==c);
        times.push(+(performance.now()-start).toFixed(1));
      }
      return times;
    }""")
    return dict(raw_ms=t,median_ms=round(statistics.median(t),2),max_ms=max(t))
async def move(page,selector,delay=1300):
    return await page.evaluate("""async({selector,delay})=>{
      const raf=()=>new Promise(requestAnimationFrame),ticks=[],frames=[];
      const btn=document.querySelector(selector);
      let frame=window.studio.frame;
      await raf();
      const start=performance.now();btn.click();
      while(performance.now()-start <delay){
        const now=await raf();
        ticks.push(now-start);
        if(window.studio.frame!==frame){
          frames.push(now-start);frame=window.studio.frame;
        }
      }
      const fps=t=>t.length>=2?+((t.length-1)*1000/(t[t.length-1]-t[0])).toFixed(1):null;
      return {changes:frames.length,fps:fps(frames),raf_fps:fps(ticks),frames:frames.map(f=>+f.toFixed(2))};
    }""",dict(selector=selector,delay=delay))
async def bench(browser,width=1440):
    err=[]; ctx,page=await prepare(browser,width,err)
    try:
        await openpro(page,BASE+'#egger')
        await ready(page)
        await page.wait_for_timeout(600)
        t=await switches(page)
        await page.fill('#ssearch','')
        await page.wait_for_timeout(150)
        out=dict(width=width,browser=browser.browser_type.name+' '+browser.version,swap=t)
        for k,sel in [('open',TOGGLE),('close',TOGGLE),('camera',ANGLE),('front',FRONT)]:
            out[k]=await move(page,sel)
        out.update(errors=err)
        write(('loadstress' if 'stress' in sys.argv else 'bench')+'-'+str(width),out)
        print('bench',width,t,[(k,out[k]['fps']) for k in ['open','close','camera','front']],err,flush=True)
    finally:
        await ctx.close()

async def assertDialog(page):
    v=await page.evaluate("""()=>{let el=document.querySelector('#studio'),r=el.getBoundingClientRect();
     return [el.scrollWidth-el.clientWidth,r.right-innerWidth,r.bottom-innerHeight,
     ...['#sclose','#sadd'].map(s=>{let b=document.querySelector(s).getBoundingClientRect();return b.width&&b.height?Math.max(-b.top,b.bottom-innerHeight,b.right-innerWidth,-b.left):0})]}""")
    assert max(v)<3,v
    return v
async def flow(browser,width):
    name=f'flow-{browser.browser_type.name}-{width}'
    err=[];ctx,page=await prepare(browser,width,err)
    out={'browser':browser.browser_type.name+' '+browser.version,'width':width,'height':SIZES[width],'errors':err}
    try:
        await openpro(page,BASE+'#works')
        await click(page,'[data-group=work][data-value=single]','[data-addphoto]')
        photo=await page.locator('#selected-refs').inner_text()
        assert 'Фото' in photo
        out['photo']=photo
        await page.locator('#finishes').scroll_into_view_if_needed()
        groups=await page.locator('[data-group=finish]').evaluate_all('xs=>xs.map(el=>el.dataset.value)')
        assert len(groups)==6 and "ldsp" not in groups
        assert await page.locator('#egger-studio #try-egger').count()==1
        assert await page.locator('#finishes #try-egger').count()==0
        assert await page.locator("#inside-menu button:first-child").get_attribute("data-value")=="model"
        out['samples']={}
        for g in groups:
            await click(page,'[data-group=finish][data-value="'+g+'"]')
            swatches=await page.locator('[data-group=sample]').count()
            if swatches>1:
                await click(page,'[data-group=sample][data-value="1"]')
            await page.locator('.finish-pic img').evaluate('el=>el.decode()')
            out['samples'][g]=swatches
        await page.locator('#try-egger').scroll_into_view_if_needed()
        oldY=await page.evaluate('scrollY')
        await click(page,'#try-egger')
        await ready(page)
        out['initial']=await getstate(page)
        await wait(page, room=3, shown='H1386', edge=1, open=False, w=800, h=2700, dir=1)
        assert await page.locator(ROOM).get_attribute('aria-pressed') == 'true'
        assert await page.locator('.srooms [data-room]').evaluate_all('xs=>xs.map(el=>el.dataset.room)') == ['3','0','1','2']
        assert await page.locator('.srooms [data-room="3"] .shotflag').is_visible()
        assert await page.locator('#stogether').is_visible() and await page.locator('#spaints').is_hidden()
        await page.locator('.srooms canvas[data-preview="H1386"]').first.wait_for()
        assert await page.locator('.srooms canvas[data-preview="H1386"]').count() == 4
        await page.wait_for_timeout(220)
        out['ctx']=await page.evaluate("""()=>{let canvas=document.querySelector('#sscene');return [window.studio.renderer,canvas.width,canvas.height]}""")
        await shot(page,name+'-start')
        await assertDialog(page)
        out['preview_clearance']=await page.evaluate("innerHeight-document.querySelector('#sadd').getBoundingClientRect().bottom")
        await click(page,'#stogether')
        assert await page.locator('#ssearch').is_visible()
        out['search']={}
        for q in ['1180','Галифакс','H1180']:
            await page.fill('#ssearch',q)
            await page.locator(code('H1180')).first.wait_for()
            matches=await page.locator('[data-code]:visible').evaluate_all('xs=>xs.map(el=>el.dataset.code)')
            assert 'H1180' in matches and (len(matches)==1 if q!='Галифакс' else len(matches)==4),matches
            out['search'][q]=matches
        await click(page,code('H1180'),DOOR)
        await page.select_option('#swidth',value='900')
        await page.select_option('#sheight',value='2900')
        await click(page,data('edge',2),data('dir',-1),ROOM)
        await wait(page,shown='H1180')
        assert 'H1180 ST37' in await page.locator('#smatchcode').inner_text()
        await click(page,data('room',0))
        await wait(page,room=0)
        assert await page.locator('#spaints').is_visible() and await page.locator('#stogether').is_hidden()
        await click(page,data('wall',11))
        await wait(page,wall=11)
        await click(page,data('room',1))
        await wait(page, room=1,wall=11,dir=-1,edge=2,w=900,h=2900,shown='H1180',open=False)
        await click(page,TOGGLE)
        await wait(page,open=True)
        await settled(page,-1)
        await click(page,EDGE)
        await settled(page,-1,1)
        await shot(page,name+'-edge')
        out['edge']=await getstate(page)
        await click(page,'[data-camera=corner]')
        await page.wait_for_function('window.studio.metrics.corner===1')
        await shot(page,name+'-corner')
        out['corner']=await getstate(page)
        assert out['corner']['metrics']['frontInset']==.01 and out['corner']['metrics']['backInset']==0
        await click(page,EDGE)
        await page.wait_for_function('window.studio.metrics.corner===0')
        await click(page,'#sfull')
        await page.wait_for_timeout(300)
        out['full_clearance']=await page.evaluate("innerHeight-document.querySelector('#stoggle').getBoundingClientRect().bottom")
        if width<1000:
            await page.set_viewport_size(dict(width=SIZES[width],height=width))
            await page.wait_for_timeout(200)
            await shot(page,name+'-wide')
            await wait(page,room=1,wall=11,dir=-1,edge=2,w=900,h=2900,shown='H1180',open=True)
        await click(page,'#sfull')
        await page.wait_for_timeout(220)
        await assertDialog(page)
        if width<1000:
            out['landscape_clearance']=await page.evaluate("innerHeight-document.querySelector('#sadd').getBoundingClientRect().bottom")
            await page.set_viewport_size(dict(width=width,height=SIZES[width]))
            await page.wait_for_timeout(220)
        await click(page,FRONT,TOGGLE)
        await wait(page,open=False)
        await settled(page,0,0)
        await click(page,DOOR,data('dir',1),TOGGLE)
        await wait(page,open=True,dir=1)
        await settled(page,1,0)
        await click(page,ROOM,data('room',3))
        await wait(page,room=3,wall=11,dir=1,edge=2,w=900,h=2900,shown='H1180',open=True)
        assert await page.locator('#spaints').is_hidden()
        assert await page.locator('[data-wall][aria-pressed=true]').count() == 0
        await click(page,data('room',2))
        await wait(page,room=2,wall=11)
        assert await page.locator('[data-wall="11"]').get_attribute('aria-pressed') == 'true'
        await click(page,data('room',3))
        await wait(page,room=3,wall=11)
        out['configured']=await getstate(page)
        await shot(page,name+'-chosen')
        await click(page,CLOSE)
        await page.locator('#studio').wait_for(state='hidden')
        await page.wait_for_timeout(150)
        out['scroll']=[oldY,await page.evaluate('scrollY')]
        await click(page,'#try-egger')
        await ready(page)
        await wait(page,room=3,wall=11,dir=1,edge=2,w=900,h=2900,shown='H1180',open=True)
        await click(page,ADD)
        await page.locator('#studio').wait_for(state='hidden')
        await page.wait_for_timeout(160)
        txt=await page.locator('#selected-refs').inner_text()
        out['refs']=txt
        out['url']=page.url
        await shot(page,name+'-form')
        assert all(w in txt.lower() for w in ['h1180','st37','дуб галифакс натуральный','900','2900','шампань','панели egger h1180 st37','на себя','джапанди','фото']),txt
        assert 'мелкий кирпич' not in txt.lower()
        await page.reload(wait_until='domcontentloaded')
        out['custom']=await page.evaluate("JSON.parse(sessionStorage.getItem('secretum-pro-selection')).egger")
        assert out['custom']=={'version':'2026-12-14.1','code':'H1180','structure':'ST37','widthMm':900,'heightMm':2900,'finish':'champagne','opening':'toward','room':3,
                               'wall':None,'wallMode':'match-door','wallCode':'H1180','wallStructure':'ST37','interior':'japandi'},out['custom']
        assert 'Кромка и фурнитура' in txt
        out['refs_after_reload']=await page.locator('#selected-refs').inner_text()
        assert out['refs']==out['refs_after_reload']
        await click(page,OPEN)
        await ready(page)
        await wait(page,room=3,shown='H1180',wall=11)
        await click(page,ROOM,data('room',1))
        await wait(page,room=1,wall=11)
        assert await page.evaluate("JSON.parse(sessionStorage.getItem('secretum-pro-selection')).egger")==out['custom']
        await click(page,ADD)
        plain=await page.evaluate("JSON.parse(sessionStorage.getItem('secretum-pro-selection'))")
        assert plain['photo'] and 'Мелкий кирпич' in plain['finish'] and 'Лофт' in plain['finish']
        assert plain['egger']['wall']==11 and plain['egger']['room']==1
        assert not set(plain['egger']).intersection({'wallMode','wallCode','wallStructure','interior'})
        out['ok']=len(err)==0
    except Exception as e:
        out['exception']=traceback.format_exc()
        out['ok']=False
        try:
            out['debug']=await page.locator('#studio').inner_text(timeout=500)
            await shot(page,name+'-error')
        except Exception:pass
    finally:
        write(name,out)
        print(name,out['ok'],out.get('exception','')[-700:],out['errors'][:3],flush=True)
        await ctx.close()
        return out

async def faults(browser):
    err=[];ctx,page=await prepare(browser,390,err)
    out={'errors':err,'calls':[]}
    stalled=asyncio.Event()
    passed=asyncio.Event()
    async def route(r):
        path=urlparse(r.request.url).path.split('/')[-1]
        track=out['calls']
        track.append(path)
        n=track.count(path)
        with contextlib.suppress(Exception):
            if path=='H1386.webp':
                if n==1:
                    return await r.fulfill(status=503,content_type='text/plain',body='scheduled')
                if n==2:
                    stalled.set()
                    await passed.wait()
                    return await r.abort()
            if path=='H1113.webp':
                if n==1: return await r.fulfill(status=404,content_type='text/plain',body='scheduled')
                await asyncio.sleep(.2)
            if path=='H1142.webp':await asyncio.sleep(.9)
            if path=='H1145.webp':await asyncio.sleep(.5)
            if path=='H1176.webp':await asyncio.sleep(.2)
            await r.continue_()
    try:
        await page.route(re.compile(r'.*/studio/wood/H\d+\.webp(?:\?.*)?$'),route)
        await entry(page)
        await page.evaluate(TRACE)
        await click(page,OPEN)
        await page.locator('#sretry').wait_for(state='visible',timeout=8000)
        out['503']=await page.locator('#sload').inner_text()
        assert await page.is_disabled('#sadd')
        await shot(page,'failure-503')
        await page.evaluate("window.__before=performance.timeOrigin")
        await click(page,'#sretry')
        await asyncio.wait_for(stalled.wait(),5)
        t0=time.monotonic()
        await page.locator('#sretry').wait_for(state='visible',timeout=21000)
        out['elapsed_s']=round(time.monotonic()-t0,2)
        out['stall']=await page.locator('#sload').inner_text()
        await shot(page,'stall-error')
        assert 'задержива' in out['stall'].lower()
        assert 14.5<out['elapsed_s']<20
        passed.set()
        await click(page,'#sretry')
        await ready(page)
        await wait(page,shown='H1386')
        assert await page.evaluate('window.__before===performance.timeOrigin')
        out['trace']=await page.evaluate('window.__events')
        await click(page,WOOD,code('H1113'))
        await page.locator('#sagain').wait_for(state='visible')
        assert await page.is_disabled('#sadd')
        out['404']=await page.locator('#ssmall').inner_text()
        out['pending_state']=await getstate(page)
        assert out['pending_state']['shown']=='H1386'
        await click(page,'#sagain')
        await wait(page,shown='H1113')
        await page.wait_for_timeout(160)
        reference=await page.locator('#sscene').screenshot()
        await page.evaluate("""async()=>{
          for (let c of ['H1142','H1145','H1176']) {
           document.querySelector('[data-code="'+c+'"]').click();
           if(!document.querySelector('#sadd').disabled)throw Error('Project enabled during switch');
           await new Promise(resolve=>setTimeout(resolve,42));
          }
        }""")
        out['race_busy']=await page.locator('#ssmall').inner_text()
        await wait(page,shown='H1176',code='H1176')
        await page.wait_for_timeout(1000)
        out['race_final']=await getstate(page)
        assert out['race_final']['shown']=='H1176'
        out['selected']=await page.locator('#scode').inner_text()
        final=await page.locator('#sscene').screenshot()
        await click(page,code('H1113'))
        await wait(page,shown='H1113')
        await click(page,code('H1176'))
        await wait(page,shown='H1176')
        await page.wait_for_timeout(180)
        expected=await page.locator('#sscene').screenshot()
        out['race_render_matches_single_choice']=final==expected and final!=reference
        assert 'H1176' in out['selected']
        await click(page,ADD)
        out['submitted']=await page.locator('#selected-refs').inner_text()
        assert 'H1176' in out['submitted']
        out['ok']=out['race_render_matches_single_choice']
    except Exception:
        out['exception']=traceback.format_exc()
        out['ok']=False
        await shot(page,'network-error')
    finally:
        passed.set()
        write('faults',out)
        print('faults',out['ok'],out.get('exception','')[-500:],out.get('elapsed_s'),flush=True)
        await ctx.close()

async def slow(browser):
    err=[];ctx,page=await prepare(browser,390,err)
    out={'errors':err,'Mbps':1,'latency_ms':165}
    try:
        cdp,reqs=await network(page,50,40)
        await entry(page)
        await page.wait_for_load_state('networkidle')
        await cdp.send('Network.emulateNetworkConditions',dict(offline=False,latency=165,downloadThroughput=125000,uploadThroughput=125000))
        await page.evaluate(TRACE)
        await click(page,OPEN)
        await page.locator('#sload').wait_for(state='visible')
        await page.wait_for_timeout(200)
        bar=await page.locator('#sprog').bounding_box()
        out['bar_rect']=bar
        assert bar and bar['x']>=0 and bar['x']+bar['width']<=390 and bar['y']+bar['height']<=844
        await shot(page,'slow-start')
        await click(page,'#sloadclose')
        assert not await page.is_visible('#studio')
        out['aborted']=await page.evaluate('window.__events')
        assert out['aborted'] and not any(ev['ready'] for ev in out['aborted'])
        await page.evaluate(TRACE)
        await click(page,OPEN)
        await ready(page)
        await wait(page,shown='H1386')
        out['trace']=await page.evaluate('window.__events')
        pre=[it['progress'] for it in out['trace'] if it['visible'] and not it['ready']]
        assert pre==sorted(pre) and len(pre)>=4 and pre[-1]<100
        assert out['trace'][-1]['ready'] and not out['trace'][-1]['visible']
        out['ok']=not err
    except Exception:
        out['exception']=traceback.format_exc()
        out['ok']=False
        await shot(page,'slow-error')
    finally:
        print('slow',out['ok'],out.get('exception','')[-500:],len(out.get('trace',[])),flush=True)
        write('slow',out)
        await ctx.close()

async def controls(browser):
    err=[];ctx,page=await prepare(browser,1440,err)
    out={'errors':err}
    try:
        await openpro(page,BASE+'#egger')
        await ready(page)
        await click(page,DOOR)
        out['widths']=await page.locator('#swidth option').all_inner_texts()
        out['heights']=await page.locator('#sheight option').all_inner_texts()
        assert out['widths']==['600','700','800','900','1000']
        assert out['heights']==['2200','2400','2700','2900','3200']
        for k in range(4):
            await click(page,ROOM,data('room',k),DOOR)
            await wait(page,room=k)
            for d in [1,-1]:
                await click(page,data('dir',d))
                await wait(page,room=k,dir=d,open=False)
                await settled(page,0,0)
                await shot(page,f'control-{k}-{d}-shut')
                await click(page,TOGGLE)
                await wait(page,room=k,dir=d,open=True)
                await settled(page,d,0)
                await shot(page,f'control-{k}-{d}-open')
                await click(page,TOGGLE)
                await settled(page,0,0)
                await wait(page,room=k,dir=d,open=False)
        await click(page,data('dir',1),TOGGLE)
        await page.wait_for_function("()=>window.studio.metrics.angle>0.02")
        out['at_change']=await page.evaluate('window.studio.metrics.angle')
        await click(page,data('dir',-1))
        await settled(page,-1)
        await wait(page,room=3,dir=-1,open=True)
        await shot(page,'control-race-direction')
        await page.evaluate("""()=>{
          window.__angles=[];let track=()=>{
            window.__angles.push(window.studio.metrics.angle);
            if(window.studio.metrics.angle<1.12 && window.__angles.length<400)requestAnimationFrame(track);
          };track();
        }""")
        await click(page,data('dir',1))
        await settled(page,1)
        out['angles']=await page.evaluate('window.__angles')
        assert 0 in out['angles']
        await wait(page,room=3,dir=1,open=True)
        await shot(page,'control-direction-fully')
        out['flip_state']=await getstate(page)
        await click(page,'#sfull')
        await page.keyboard.press('Escape')
        assert await page.is_visible('#studio')
        await page.keyboard.press('Escape')
        await page.locator('#studio').wait_for(state='hidden')
        await page.wait_for_timeout(150)
        out['location']=page.url
        assert page.url.endswith('#egger-studio')
        out['ok']=len(err)==0
    except Exception:
        out['exception']=traceback.format_exc()
        out['ok']=False
        await shot(page,'controls-error')
    finally:
        write('controls',out)
        print('controls',out['ok'],out.get('exception','')[-500:],flush=True)
        await ctx.close()

async def main():
    args=sys.argv[1:] or ['bench','network','flow','controls','browsers']
    async with async_playwright() as pw:
        browser=await pw.chromium.launch(executable_path=CHROME,args=['--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
        print('Chromium',browser.version,flush=True)
        try:
            if 'load' in args or 'bench' in args:
                for w in [1440,390]:
                    for i in [1,2,3]:
                        await startup(browser,w,i)
            if 'speed' in args or 'bench' in args or 'stress' in args:
                for w in [1440,390]:
                    await bench(browser,w)
            if 'flow' in args or any('flow'+str(x) in args for x in SIZES):
                for w in SIZES:
                    if 'flow' not in args and 'flow'+str(w) not in args:continue
                    await flow(browser,w)
            if 'faults' in args or 'network' in args:await faults(browser)
            if 'slow' in args or 'network' in args:await slow(browser)
            if 'controls' in args:await controls(browser)
            if 'smoke' in args:await flow(browser,390)
        finally:
            await browser.close()
        if {'browsers','webkit','firefox'} & set(args):
            for e in [pw.webkit,pw.firefox]:
                if 'browsers' not in args and e.name not in args:continue
                b=await e.launch()
                print(e.name,b.version,flush=True)
                try:
                    out=await flow(b,1440)
                    if out['ok']:await flow(b,390)
                finally:await b.close()
    if fail:raise SystemExit("Failed: "+", ".join(fail))
if __name__=='__main__':asyncio.run(main())
