const partners=(()=>{
 const api='https://pro.secretum.top/api/partner/index.php';
 const sections={index:'Кабинет партнёра',measure:'Требования к проёмам',spec:'Техническая документация',install:'Инструкции по монтажу',models:'3D-модели',terms:'Условия сотрудничества'};
 const labels={index:'Открыть кабинет',measure:'Открыть замеры',spec:'Открыть документацию',install:'Открыть инструкции',models:'К 3D-моделям',terms:'Открыть условия'};
 const recover='<a class="text-btn" href="'+api+'?mode=recover">Войти по коду с другого устройства</a>';
 const login=document.querySelector('[data-login]'),ask=document.querySelector('#accountActions [data-access]');
 const msg=by('accountStatus'),open=()=>modal.open&&by('partner-wait');
 let cached={state:'guest'},timer=0,version=0,incoming='',jump=false;
 const rpc=async(op,id)=>{
   const claim=['prepare','bind'].includes(op)?await window.secretumClaim(id):{};
   const opts={credentials:'include',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000)};
   if(op)Object.assign(opts,{method:'POST',headers:{'X-Cabinet':'pro-v4','Content-Type':'application/json'},body:JSON.stringify({...claim,op,id})});
   const r=await fetch(api+'?mode=build',opts);if(!r.ok)throw Error();return r.json();
 };
 window.secretumPrepare=id=>rpc('prepare',id);
 function badge(x){
   if(!['guest','error','prepared'].includes(x.state))window.secretumPrivate?.();
   const active=['open','ready'].includes(x.state);
   ask.hidden=x.state!=='guest'&&x.state!=='error';
   msg.hidden=x.state==='guest';msg.textContent=active?'Доступ открыт':x.state==='pending'?'Запрос получен. Ожидаем решения.':x.state==='rejected'?'Доступ пока не открыт.':x.state==='revoked'?'Доступ отозван.':msg.hidden?'':'Не удалось проверить статус.';
   login.textContent=active?labels[x.section]:x.state==='pending'?'Проверить статус':'Войти в кабинет';
   if(active&&!by('partner-ready')&&!open()){
     const a=document.createElement('button');a.id='partner-ready';a.type='button';a.className='text-btn ym-hide-content';a.style.cssText='position:fixed;top:68px;right:14px;background:#1a3028;color:white;border:1px solid #fff9;border-radius:6px;padding:12px 18px;font-size:15px;z-index:10;min-height:44px';a.textContent='Доступ открыт';a.addEventListener('click',()=>enter('login' ,'index'));document.querySelector('header .brand')?.after(a);
   }else if(!active)by('partner-ready')?.remove();
 }
 function screen(x){
   const pending=x.state==='pending',denied=x.state==='rejected'||x.state==='revoked',guest=x.state==='guest';
   const title=pending?'Кабинет партнёра':denied?(x.state==='revoked'?'Доступ отозван':'Доступ пока не открыт'):guest?'Войти в кабинет':'Связь прервалась';
   const t=pending?'Запрос получили. Когда доступ будет открыт, нужный раздел появится здесь. Страницу можно закрыть и вернуться с этого устройства':denied?'Свяжитесь с менеджером, чтобы уточнить решение.':guest?'На этом устройстве нет действующего входа. Если вы уже отправляли запрос, откройте сайт в том же браузере или получите код у менеджера.':incoming?'Заявка принята. Не удалось проверить статус. Повторно отправлять запрос не нужно.':'Не удалось проверить статус. Проверьте подключение к интернету.';
   const html='<div id="partner-wait" class="pro-wait ym-hide-content" data-ym-private><p role="status">'+t+'</p>'+(pending&&x.hours?'<p>'+esc(x.hours)+'</p>':'')+'<div class="actions">'+
      (guest?'<a class="btn prime" href="'+api+'?mode=recover">Войти по коду</a><button type="button" class="btn outline" data-pro-request>Запросить доступ</button>':
      denied?'<a class="btn prime" href="tel:+79581114585">Связаться с Secretum</a>':'<button type="button" class="btn prime" data-pro-check>Проверить статус</button>')+
      (guest?'':recover)+'</div></div>';
   const old=open();
   if(old&&old.dataset.state===x.state&&old.dataset.hours===(x.hours||''))return;
   showDialog(title,html);
   const p=by('partner-wait');p.dataset.state=x.state;p.dataset.hours=x.hours||'';
   p.querySelector('[data-pro-check]')?.addEventListener('click',()=>refresh(true));
   p.querySelector('[data-pro-request]')?.addEventListener('click',()=>enter('access','index'));
   p.querySelectorAll('a[href*="mode=recover"]').forEach(a=>a.addEventListener('click',()=>window.secretumPrivate?.()));
 }
 async function go(x,dest){
   if(jump)return;jump=true;clearTimeout(timer);version++;
   window.secretumPrivate?.();
   try{
     if(x.state==='ready')x=await rpc('exchange');
     if(x.state!=='open')throw Error();
     const target=dest&&dest!=='index'?dest:x.section;
     const page=['measure','install','models'].includes(target)?target:'index';
     location.assign(api+'?mode=view'+(page==='index'?'':'#'+page));
   }catch{jump=false;screen({state:'error'});}
 }
 function plan(){
   clearTimeout(timer);
   if(!document.hidden&&!jump&&(cached.state==='pending'||incoming||cached.state==='error'&&open()))timer=setTimeout(()=>refresh(),cached.state==='error'?7000:2400);
 }
 async function refresh(forced=false,mode='',dest='index'){
   if(document.hidden||jump)return;
   const n=++version;
   try{
     const x=incoming?await rpc('bind',incoming):await rpc();
     if(n!==version||document.hidden)return;
     if(incoming){incoming='';rpc('sync').catch(()=>{});}
     cached=x;badge(x);
     if(!forced&&!open())return;
     if(['open','ready'].includes(x.state))return go(x,dest);
     if(x.state==='guest'&&mode==='access'){
       requestWindow('access',sections[dest],dest);return;
     }
     screen(x);
   }catch{if(n!==version)return;
     if(mode==='access'&&!incoming&&['guest','error'].includes(cached.state)){
       requestWindow('access',sections[dest],dest);return;
     }
     cached={state:'error'};if(forced||open())screen(cached);}
   finally{if(n===version)plan();}
 }
 function enter(mode,dest){return refresh(true,mode,dest);}
 function accepted(id,f){
   incoming=id;const here=by('access').open;by('access').close();
   cached={state:'pending',section:f.dataset.dest};badge(cached);
   if(here)screen(cached);
   refresh();
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden){clearTimeout(timer);version++}else refresh()});
 window.addEventListener('pageshow',e=>{if(e.persisted){jump=false;refresh()}});
 window.addEventListener('focus',()=>{if(cached.state!=='guest')refresh()});
 window.addEventListener('online',()=>refresh());
 refresh();
 return {enter,accepted};
})();


