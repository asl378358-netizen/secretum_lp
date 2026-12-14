from check_egger import *
def css():
 return """()=>{
  let h=innerHeight,w=innerWidth,D=document.querySelector('#studio'),rid=(s)=>document.querySelector(s),box=(s)=>rid(s).getBoundingClientRect(),bx=box('#sstage'),by=box('#spanel'),dock=box('#sdock'),exp=D.classList.contains('sexpand');
  let overlaps=bx.right>by.left+.5&&bx.left+.5<by.right&&bx.top+.5<by.bottom&&bx.bottom>by.top+.5;
  let error=[...D.querySelectorAll('#sdock button, #stabs button, #sadd, #ssearch')].filter(el=>{let b=el.getBoundingClientRect();return b.width && (b.left<0||b.right>w+.1||b.top<0||b.bottom>h+.1||el.scrollWidth>el.clientWidth+1)}).map(b=>b.title||b.innerText||b.id);
  let tooSmall=[...D.querySelectorAll('#scam button span')].filter(x=>x.offsetWidth>0&&x.offsetWidth+3>x.parentElement.offsetWidth).map(b=>b.innerText);
  let labels=[...D.querySelectorAll('#sdock button')].map(b=>b.getAttribute('aria-label')||b.innerText);
  let result={size:[w,h],expanded:exp,stage:[bx.width,bx.height],buttonErrors:error,labelsFit:tooSmall,intersects:overlaps,menuScroll:D.scrollWidth>w||D.scrollHeight>h,cta:exp?null:h-box('#sadd').bottom,list:exp?null:box('#slist').height};
  return result
 }"""
async def main():
 async with async_playwright() as pw:
  x=await pw.chromium.launch(executable_path=CHROME,args=['--disable-dev-shm-usage','--enable-unsafe-swiftshader'])
  err=[]
  ctx,p=await prepare(x,1440,err)
  await p.emulate_media(reduced_motion='reduce')
  await openpro(p,BASE+'#egger')
  await ready(p)
  await p.evaluate('document.fonts.ready')
  await p.wait_for_function('document.querySelectorAll(".srooms canvas[data-preview]").length === 4')
  interiors=[]
  for w,h in [(320,480),(320,568),(360,640),(360,800),(390,844),(568,320),(640,360),(844,390),(1440,900)]:
   await p.set_viewport_size(dict(width=w,height=h))
   hidden=await p.evaluate("""()=>{
    const pane = document.querySelector('#sroomtab'), r = pane.getBoundingClientRect();
    return [...pane.querySelectorAll('.srooms button,#stogether')].filter(el=>{
     const b = el.getBoundingClientRect();
     return !b.width || !b.height || b.left<r.left || b.top<r.top || b.right>r.right || b.bottom>r.bottom ||
            !el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
    }).map(el=>el.getAttribute('aria-label'));
   }""")
   if hidden:interiors.append((w,h,hidden))
  assert not interiors,interiors
  await p.set_viewport_size(dict(width=1440,height=900))
  await click(p,WOOD)
  await p.fill('#ssearch','H1180')
  await click(p,code('H1180'))
  await p.fill('#ssearch','')
  await click(p,'[data-camera=corner]')
  await settled(p,1,1)
  await p.wait_for_function('window.studio.metrics.corner===1')
  await p.locator('#sfull').focus()
  results=[];failed=[]
  for w,h in [(360,640),(320,568),(360,800),(390,844),(430,932),(768,1024),(320,480),(412,600),(568,320),(640,360),(800,360),(844,390),(932,430),(1024,768),(1280,720),(1366,768),(1440,900),(1920,1080),(820,1180),(1024,1366)]:
   await p.set_viewport_size(dict(width=w,height=h))
   for n in range(2):
    if n: await p.locator('#sfull').click()
    await p.wait_for_timeout(70)
    obj=await p.evaluate(css());results.append(obj)
    if obj['intersects'] or obj['buttonErrors'] or obj['menuScroll'] or obj['labelsFit'] or (obj['list'] is not None and obj['list']<60) or ((obj['cta'] or 0)<-1):failed.append(obj);print(obj,flush=True)
    if w in [360,390,320,640,568,800,844,1366,768,1440,1024]:await p.screenshot(path=str(OUT/f'dock{w}-{h}-{n}.jpg'),type='jpeg',quality=84)
   await p.locator('#sfull').click()
  print(len(results),'layouts',err)
  write('layout',{'results':results,'err':err})
  await ctx.close();await x.close()
  assert not err and not failed,(err,failed)
asyncio.run(main())
