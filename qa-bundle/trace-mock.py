from pathlib import Path
import runpy,sys
from playwright.sync_api import BrowserContext
real=BrowserContext.new_page
tracer="""(() => {
 const emit=(event, info)=>console.debug('WORKS_QA_TRACE '+JSON.stringify([event,location.hash,Math.round(scrollY),info]));
 for(const method of ['pushState','replaceState']) {
   const original=history[method]; history[method]=function(...args){const result=original.apply(this,args);emit(method,location.href);return result;};
 }
 for(const method of ['showModal','close']){
   const original=HTMLDialogElement.prototype[method];
   HTMLDialogElement.prototype[method]=function(...args){emit(method,(new Error()).stack.split('\\n').slice(0,5).join(' '));return original.apply(this,args);};
 }
 addEventListener('hashchange',e=>emit('hashchange',[e.oldURL,e.newURL]));
 addEventListener('pageshow',()=>emit('pageshow',''));
 document.addEventListener('click',e=>{const el=e.target.closest('button,a,dialog,input,select');if(el)emit('click', [el.id,el.tagName,el.className,el.getAttribute('aria-label'),el.textContent.trim().slice(0,45),e.clientX,e.clientY]);},true);
 document.addEventListener('focusin',e=>emit('focus', [e.target.id,e.target.tagName,e.target.className]),true);
})();"""
def traced(self,*args,**kw):
    self.add_init_script(tracer)
    p=real(self,*args,**kw)
    p.on("console",lambda msg:print(msg.text,flush=True) if msg.text.startswith("WORKS_QA_TRACE ") else None)
    return p
BrowserContext.new_page=traced
entry=Path(sys.argv.pop(1)).resolve()
sys.argv[0]=str(entry)
runpy.run_path(str(entry),run_name="__main__")
