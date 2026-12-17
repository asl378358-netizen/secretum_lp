"""Smoke test for the LP2 site served over HTTP(S).
Usage: python qa/qa_media.py URL [chromium-path]
Or set CHROMIUM to a browser executable with H.264 and MEDIA_WIDTH to e.g. 390.
"""
from playwright.sync_api import sync_playwright
import os, sys
from urllib.parse import urlparse
url=sys.argv[1]
if urlparse(url).scheme not in ('http','https'):
 raise SystemExit('Pass the HTTP(S) URL of the LP2 homepage')
width=int(os.getenv('MEDIA_WIDTH','1440'))
mobile=width<=768
config=dict(args=['--disable-gpu'])
browser=sys.argv[2] if len(sys.argv)>2 else os.getenv('CHROMIUM')
if browser: config.update(executable_path=browser)
def check(p):
 errs=[];actions=[]
 p.on('pageerror',lambda e: errs.append(str(e)))
 p.on('request',lambda r: actions.append(r.url[:120]) if urlparse(r.url).scheme in ['http','https'] else None)
 p.set_default_timeout(10000)
 p.goto(url,wait_until='load',timeout=30000)
 p.evaluate('document.fonts.ready')
 if p.locator('[data-no]').is_visible():p.locator('[data-no]').click()
 assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
 assert p.locator('#works-menu button').all_text_contents()==['Видео с объектов','Двери','Двери и панели']
 assert p.evaluate('working')=='video'
 assert p.evaluate('S.hero')==['08','01','03','09','20','04']
 assert p.locator('video').count()==0
 assert not any('.mp4' in a for a in actions),actions
 assert p.locator('#materials').count()==0
 assert p.locator('[data-messenger]').count()>=3
 movies=p.evaluate("Object.keys(S.films)");assert len(movies)==18
 works=p.evaluate('S.works')
 assert len(works)==8 and works[:2]==['moscow-installation','moscow-finish']
 def playing(sel):
  p.wait_for_function('s=>{const v=document.querySelector(s);return v&&!v.error&&v.readyState>=2&&v.videoWidth>0&&v.currentTime>0&&!v.paused}',arg=sel)
  return p.locator(sel).element_handle()
 def stopcheck(v):assert v.evaluate("v=>v.paused&&!v.hasAttribute('src')")
 for i,k in enumerate(works):
  assert p.evaluate('workPositions.video')==i
  p.locator('#works-view .movie-screen button').click()
  video=playing('#works-view video')
  print(k,video.evaluate('v=>[v.duration,v.videoWidth,v.videoHeight]'),flush=True)
  p.locator('#works-view .next').click()
  stopcheck(video)
 assert p.evaluate('workPositions.video')==0
 p.locator('#works-view .prev').click()
 assert p.evaluate('workPositions.video')==7
 p.locator('#works-view .next').press('ArrowRight')
 assert p.evaluate('workPositions.video')==0
 for k in movies:
  if k in works:continue
  p.evaluate("key=>showFilm(key)",k)
  video=playing('#movie-body video')
  print(k,video.evaluate('v=>[v.duration,v.videoWidth,v.videoHeight]'),flush=True)
  if k in ('owner','trim'):
   video.evaluate("v=>v.textTracks[0].mode='showing'")
   p.wait_for_function("document.querySelector('#movie-body video').textTracks[0].cues?.length>5")
   for btn in p.locator('.chapters button').all():
    t=float(btn.get_attribute('data-time'))
    btn.click()
    p.wait_for_function("t=>{const v=document.querySelector('#movie-body video');return Math.abs(Number(v.dataset.offset||0)+v.currentTime-t)<1&&!v.seeking&&v.readyState>=2&&!v.paused}",arg=t)
  p.locator('#modal [data-close]').click()
  stopcheck(video)
 for cat in ['single','panels']:
  p.locator(f'#works-menu [data-value={cat}]').click()
  ids=p.evaluate('S.'+cat)
  for n in ids:
   assert p.locator('.photo-id').inner_text()=='Фото '+n
   p.wait_for_function("document.querySelector('.work-picture img').naturalWidth>0")
   p.locator('#works-view .next').click()
  assert p.locator('.photo-id').inner_text()=='Фото '+ids[0]
 # Capture copy actions locally, then exercise the blocked-clipboard fallback.
 def check_copy(scope):
  button=scope.locator('#works-view [data-copyphoto]')
  code=button.get_attribute('data-copyphoto')
  expected=urlparse(p.url)._replace(query='',fragment='foto-'+code).geturl()
  button.evaluate("""b=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
    writeText:async text=>{b.dataset.captured=text}
  }}) && true""")
  button.click()
  assert button.get_attribute('data-captured')==expected
  button.evaluate("()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined})}")
  button.click()
  assert scope.locator('#copy-result a').get_attribute('href')==expected
  button.evaluate("()=>delete navigator.clipboard")
 check_copy(p)
 if not mobile:
  p.locator('.phone-preview').click()
  preview=p.frame_locator('#device-frame iframe')
  preview.locator('#works-menu [data-value=single]').click()
  check_copy(preview)
  p.locator('[data-device-close]').click()
 p.locator('#works-view [data-addphoto]').click()
 assert 'Фото '+ids[0] in p.locator('#selected-refs').inner_text()
 assert p.locator('#egger-studio #try-egger').count()==1
 assert not p.locator('#finishes #try-egger').count()
 finishes=p.locator('#finish-menu [data-group=finish]')
 assert finishes.count()==6
 assert not p.locator('#finish-menu [data-value=ldsp]').count()
 for i in range(finishes.count()):
  finishes.nth(i).click()
  assert finishes.nth(i).get_attribute('aria-pressed')=='true'
  p.wait_for_function("document.querySelector('.finish-pic img').naturalWidth>0")
 p.locator('#add-finish').click()
 for key in ['photo','finish']:
  p.locator(f'#selected-refs [data-remove-ref={key}]').click()
 assert p.locator('#selected-refs .ref-chip').count()==0
 for cat in ['transom','ceiling','plinth']:
  p.locator(f'#open-menu [data-value={cat}]').click()
  for i in range(max(1,p.locator('[data-group=openSub]').count())):
   if i:p.locator('[data-group=openSub]').nth(i).click()
   p.wait_for_function("document.querySelector('.open-photo img').naturalWidth>0")
   assert p.locator('.open-photo img').evaluate("i=>getComputedStyle(i).objectFit==='contain'")
   if cat=='transom' and i==0:assert p.evaluate("document.querySelector('.open-photo img').getAttribute('src')===S.images['transom-height']")
 assert p.locator('#inside-menu button').first.get_attribute('data-value')=='model'
 assert p.locator('#inside-menu [data-value=model]').get_attribute('aria-pressed')=='true'
 p.locator('#inside-menu [data-value=model]').scroll_into_view_if_needed()
 m=p.frame_locator('#inside-view iframe')
 for i in range(5):
  m.locator('#layers .layer').nth(i).click()
  assert m.locator('#layers .layer').nth(i).get_attribute('aria-pressed')=='true'
 for selector in ['#quarter','#shut','#open']:
  m.locator(selector).click()
  assert m.locator(selector).get_attribute('aria-pressed')=='true'
 resources=['measure','spec','install','models','terms']
 assert p.locator('.docs button').evaluate_all('xs=>xs.map(el=>el.dataset.dest)')==resources
 for dest in resources:
  p.locator(f'.docs button[data-dest="{dest}"]').click()
  p.locator('#partner-form').wait_for()
  assert p.locator('#partner-form').get_attribute('data-dest')==dest
  assert p.locator('#partner-form').get_attribute('data-interest')
  p.locator('#modal [data-close]').click()
 assert all(urlparse(a).netloc==urlparse(url).netloc for a in actions),actions
 assert not errs,errs
 print('PASS',len(movies),'films,',len(works),'works, photos, photo links, 6 finishes, project selections, transom, 5 layers, quarter,',len(resources),'resource links, no external requests or JS errors', flush=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(**config)
 p=b.new_page(viewport={'width':width,'height':844 if mobile else 900},locale='ru-RU',is_mobile=mobile,has_touch=mobile,reduced_motion='reduce')
 check(p);b.close()
